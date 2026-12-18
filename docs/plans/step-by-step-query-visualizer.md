# Implementation Plan: Step-by-Step Query Execution Visualizer

> **Status:** Unbuilt (`0%`) — No logical SQL execution pipeline stepper exists anywhere in `src/`.  
> **Target File:** `docs/plans/step-by-step-query-visualizer.md`  
> **DO NOT WRITE CODE YET.**

---

## 1. Goal, User Stories & Measurable Success Criteria

### Goal
Build an interactive **Logical SQL Execution Visualizer** that replays a query in true SQL evaluation order — **`FROM` -> `JOIN` -> `WHERE` -> `GROUP BY` -> `HAVING` -> `WINDOW` -> `SELECT` -> `DISTINCT` -> `ORDER BY` -> `LIMIT`** — rendering the intermediate table after each stage, highlighting surviving/dropped/grouped rows, and offering **Play / Pause / Step / Back** controls both inside the Studio IDE and as a **"Learn"** walkthrough inside the Challenge Arena.

### User Stories
- As a student confused why `WHERE` runs before `SELECT` aliases or why `INNER JOIN` dropped rows, I click **Visualize Steps** and step forward clause by clause watching rows get joined, filtered out (crossed/faded), collapsed into groups, and sorted.
- As a user solving a Challenge Arena problem, I toggle **Step-by-Step Mode** to watch how the canonical (or my) query transforms the input tables stage by stage.

### Measurable Success Criteria
1. **Stage Fidelity:** Supports single-table `SELECT`, multi-table `INNER/LEFT` joins, `WHERE`, `GROUP BY + aggregates`, `HAVING`, `ORDER BY`, and `LIMIT`, matching final query output (`100%` row parity with `SQLExecutor`).
2. **Row Safety & Responsiveness:** Caps rendered preview rows per stage at `50` rows and evaluates all stages on an isolated ephemeral SQLite snapshot in `< 120ms` total.
3. **Graceful Degradation:** Unsupported constructs (recursive CTEs, DDL/DML mutations) display a clear explanatory banner and fall back to AST stage outline rather than crashing.
4. **Zero Regressions:** Existing `50` Vitest files (`351` tests) stay green.

---

## 2. Assumptions & Unverified Items

- **Verified:** `sql.js` v1.14.2 (SQLite 3.49.1) runs in Web Worker (`src/engine/worker/sql.worker.ts`) and directly in `SQLExecutor` (`src/engine/executor.ts`) for Challenge Arena isolated sandboxes.
- **Verified:** `node-sql-parser` parses full AST structures (`from`, `where`, `groupby`, `having`, `columns`, `orderby`, `limit`, `with`).
- **Assumed:** Step-by-step decomposition runs against a read-only copy or non-mutating `SELECT` queries only (max 50 rows per stage snapshot via `LIMIT 51` truncation sentinel so browser memory stays tiny).

---

## 3. Current-State Analysis

| Existing Module | Current Role | Reused / Modified |
|---|---|---|
| `src/engine/parser.ts` & `node-sql-parser` | Produces SQL AST across dialects | Reused to slice progressive AST/SQL per logical clause |
| `src/engine/executor.ts` & `SQLWorkerClient.ts` | Executes SQL & populates shadow synthesized tables in SQLite WASM | Reused: executes synthesized stage SQL array in one worker RPC round-trip (`SIMULATE_STAGES`) |
| `src/components/IDE/ExplainPlanViewer.tsx` | Modal UI showing physical SQLite `EXPLAIN QUERY PLAN` | Extended (or sibling **"Execution Visualizer"** button right next to Explain in `Toolbar.tsx`) |
| `src/components/Win95/ChallengeWindow.tsx` | Interactive Challenge IDE with problem schema & seed SQL | Embeds **"Watch Steps"** Learn tab using the same stage engine |

---

## 4. Architecture & Design Decisions

### 4.1 Decomposing AST into Staged SQL Queries vs Engine Instrumentation
- **Chosen Approach: Progressive AST Stage Synthesis run on `sql.js`**
  - Take parsed AST `ast` (after dialect transpilation to SQLite):
    1. **Stage 1 (`FROM`):** `SELECT * FROM <base_table> LIMIT 50` (with stable synthetic `__step_row_id` or row index tracking).
    2. **Stage 2 (`JOIN`):** Progressively materialize each `JOIN` clause (`SELECT * FROM <t1> JOIN <t2> ON ... LIMIT 50`). Also compute unmatched row flags for `LEFT`/`INNER` visual badges (`kept` vs `dropped` in join!).
    3. **Stage 3 (`WHERE`):** Evaluate `SELECT *, CASE WHEN (<where_expr>) THEN 1 ELSE 0 END AS __kept FROM ...` so UI can visibly mark dropped rows in red/strikethrough instead of making them vanish silently!
    4. **Stage 4 (`GROUP BY`):** Render grouped buckets (`SELECT <group_keys>, COUNT(*) AS __group_rows, ... FROM ... WHERE ... GROUP BY ...`) showing which input rows collapsed into each group.
    5. **Stage 5 (`HAVING`):** Evaluate `HAVING` predicate with `__kept` flag on each group!
    6. **Stage 6 (`WINDOW` / `SELECT` / `DISTINCT`):** Project expressions, aliases, window values, and highlight deduplicated rows on `DISTINCT`.
    7. **Stage 7 (`ORDER BY`) & Stage 8 (`LIMIT`):** Final ordered result + cutoff line highlighting truncated rows!
- **Alternative Considered:** Instrumenting SQLite C internals / VDBE bytecode (`EXPLAIN` opcode stepping) -> **Rejected:** VDBE bytecode operates on low-level registers/cursors (`OpenRead`, `SeekRowid`) which obscures relational concepts (`WHERE` before `SELECT`) for learners and requires custom WASM builds.

### 4.2 Handling Subqueries, CTEs & Unsupported Constructs
- **CTEs (`WITH cte AS (...)`):** Pre-step "Stage 0: Materialize CTEs" showing each CTE table snapshot before main query steps begin.
- **Simple Scalar/IN Subqueries in `WHERE`:** Run inside `sql.js` intact inside the `__kept` predicate `CASE WHEN ...`.
- **Unsupported Queries (`INSERT/UPDATE/DELETE/CREATE`, `UNION`, Recursive CTE):** Detect early (`ast.type !== 'select'` or `ast.set_op`), disable stepper animation cleanly, and display plain reason banner (`"Visual stepper supports single SELECT queries; use Explain Plan for UNION / DDL."`).

---

## 5. Data Models, TypeScript Interfaces & State Shape

```typescript
export type ExecutionStageKind =
  | 'CTE'
  | 'FROM'
  | 'JOIN'
  | 'WHERE'
  | 'GROUP_BY'
  | 'HAVING'
  | 'SELECT'
  | 'DISTINCT'
  | 'ORDER_BY'
  | 'LIMIT';

export interface ExecutionStageSnapshot {
  stepIndex: number;
  kind: ExecutionStageKind;
  title: string;              // e.g. "Step 3: Filter Rows (WHERE)"
  clauseSql: string;          // Highlighted SQL clause active in this stage
  narration: string;          // Accessible text narration ("Filtered 20 rows down to 7 matching rows")
  columns: string[];
  rows: unknown[][];
  rowStates: Array<'kept' | 'dropped' | 'grouped' | 'truncated' | 'new'>;
  totalBefore: number;
  totalAfter: number;
  truncatedAtCap: boolean;    // True if > 50 rows capped for preview
}

export interface ExecutionTraceResult {
  supported: boolean;
  unsupportedReason?: string;
  stages: ExecutionStageSnapshot[];
  executionTimeMs: number;
}
```

---

## 6. File-by-File Change List

| File Path | Action | Purpose |
|---|---|---|
| `src/engine/stepVisualizer.ts` | Create | Decomposes SQL AST into progressive stage queries with `__kept` row survival tagging + accessible narration text |
| `src/engine/worker/protocol.ts` & `sql.worker.ts` & `SQLWorkerClient.ts` | Modify | Add `VISUALIZE_STEPS` worker RPC running stages cleanly against current catalog tables in background thread |
| `src/components/IDE/ExecutionVisualizerModal.tsx` | Create | Retro & Glass interactive playback console (Stage Rail, SQL clause highlight, Diff Table highlighting kept/dropped/truncated rows, Play/Pause/Prev/Next, accessible narration bar) |
| `src/components/IDE/Toolbar.tsx` & `IDEShell.tsx` | Modify | Add **"Steps"** toolbar button + `CommandPalette` action (`Ctrl+Shift+V`) |
| `src/components/Win95/ChallengeWindow.tsx` | Modify | Add **"Step Walkthrough"** tab in Challenge Arena running `stepVisualizer` against challenge schema & solution/user SQL |
| `src/tests/engine/step_visualizer.test.ts` | Create | Unit tests verifying stage count, kept/dropped tags on `WHERE`/`JOIN`/`HAVING`/`LIMIT`, unsupported DDL handling, and 50-row cap |

---

## 7. Phased Roadmap

### Phase 1 — AST Stage Decomposer (`src/engine/stepVisualizer.ts`)
- **Goal:** Generate valid SQLite stage queries + `__kept` diff tags + plain-English stage narrations.
- **Tasks:** Implement `decomposeQueryToStages(sql, dialect)` -> handle CTEs, `FROM`, multiple `JOIN`s, `WHERE`, `GROUP BY`, `HAVING`, `SELECT`, `DISTINCT`, `ORDER BY`, `LIMIT` -> verify final stage rows equal direct query execution.
- **Dependencies:** `src/engine/parser.ts`, `src/engine/executor.ts`.
- **Estimated Effort:** ~3 days.
- **Deliverable:** Tested pure engine function running in Node/Vitest & WASM.
- **Definition of Done:** All tricky SQL patterns (`LEFT JOIN` unmatched `NULL`s, `GROUP BY` + `HAVING`, `DISTINCT` duplicates, `ORDER BY` + `LIMIT` truncation) produce exact intermediate tables.

### Phase 2 — Worker Integration & Interactive Visualizer Modal
- **Goal:** Execute trace asynchronously in SQL Worker and build Play/Step/Back UI.
- **Tasks:** Add `VISUALIZE_STEPS` worker action -> build `ExecutionVisualizerModal.tsx` with horizontal Stage Pipeline pills, SQL clause highlighter, row color/icon badges (`✓ Kept`, `✕ Dropped`, `… Limit Cutoff`), and 900ms Auto-Play timer -> style across all 6 themes.
- **Dependencies:** Phase 1 + `SQLWorkerClient.ts`.
- **Estimated Effort:** ~2.5 days.
- **Deliverable:** Interactive modal reachable from IDE Toolbar & Command Palette.
- **Definition of Done:** Works in all 6 themes, `prefers-reduced-motion` pauses auto-scroll/slide transitions cleanly, keyboard Left/Right arrows step stages.

### Phase 3 — Challenge Arena "Learn" Integration
- **Goal:** Allow learners to step through Challenge schemas interactively.
- **Tasks:** Mount embedded visualizer tab inside `ChallengeWindow.tsx` comparing user's current draft or canonical `solutionSql` on demand.
- **Dependencies:** Phase 2.
- **Estimated Effort:** ~1 day.
- **Deliverable:** Live **Step Walkthrough** learn view inside Challenge Arena.
- **Definition of Done:** Works offline on any Challenge problem without modifying user saved progress.

---

## 8. Testing Strategy
- **Vitest (`src/tests/engine/step_visualizer.test.ts`):**
  - Tricky queries: `LEFT JOIN` with `WHERE right.col IS NULL`, `HAVING COUNT(*) >= 2`, `DISTINCT` duplicates, `LIMIT 3` on 10 rows, multi-CTE `WITH a AS (...), b AS (...)`, and unsupported `DROP TABLE` returning `{ supported: false }`.
  - Verify `50`-row safety cap prevents huge cartesian intermediate tables from hanging browser UI.
- **Playwright E2E:** Open IDE -> enter `SELECT country, COUNT(*) FROM customers GROUP BY country HAVING COUNT(*) >= 2 ORDER BY COUNT(*) DESC LIMIT 5;` -> click **Steps** -> verify Stage stepper navigates `FROM` -> `WHERE`/`GROUP BY` -> `HAVING` -> `LIMIT`.
- **Regression Gate:** `npm run typecheck && npm run lint && npm test`.

---

## 9. Performance, Security & Privacy Considerations
- **Cartesian Explosion Guard:** Never materialize unconstrained `CROSS JOIN` above `500` rows during intermediate evaluation (`LIMIT 200` inner guard for `JOIN`/`FROM` preview + `50`-row UI display cap).
- **Worker Isolation:** Runs in Web Worker so main UI thread remains responsive even on slow joins.
- **Read-Only Safety:** Rejects non-`SELECT` / `WITH ... SELECT` statements before execution.

---

## 10. Accessibility & Theme Compatibility
- Accessible stage narration region (`aria-live="polite"`): reads `"Stage 3 of 6, WHERE filter: 7 rows kept, 13 rows excluded."`
- Dropped/kept states use text/icon indicators (`Included` / `Filtered out`) alongside soft red/green tints — never relying on color alone — verified across all **6 themes**.
- Keyboard support: `ArrowLeft` (Back), `ArrowRight` (Next), `Space` (Play/Pause), `Escape` (Close).

---

## 11. Risks, Unknowns & Fallback Options
- **Risk:** Aliased columns selected in `SELECT` referenced in `ORDER BY` might fail if intermediate stages run raw expressions differently. **Mitigation:** Ensure `ORDER BY` stage wraps or runs on the post-`SELECT` projection!
- **Risk:** Missing auto-synthesized tables if user visualizes before executing once. **Mitigation:** Ensure `VISUALIZE_STEPS` calls `exec.ensureTablesSynthesized(sql)` first.

---

## 12. Rollout Plan
- Feature flag: `exnihilo_ff_step_visualizer` (default `true`).
- Docs update: Add **Step-by-Step Logical Execution Visualizer** to `FEATURE_CHECKLIST.md` and `README.md`.
- Changelog entry: `v2.2.0 — Interactive SQL Logical Execution Visualizer`.

---

## 13. Final Implementation Checklist
- [ ] Implement `src/engine/stepVisualizer.ts` with staged SQL synthesis + `__kept` flagging
- [ ] Enforce 50-row preview cap & `non-SELECT` guard
- [ ] Add `VISUALIZE_STEPS` to worker protocol & client
- [ ] Build `ExecutionVisualizerModal.tsx` with Play/Step/Back + keyboard navigation across 6 themes
- [ ] Hook into `Toolbar.tsx`, `CommandPalette.tsx`, and `ChallengeWindow.tsx`
- [ ] Add Vitest unit suite + Playwright E2E spec and pass full regression

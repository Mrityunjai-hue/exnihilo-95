# Implementation Plan: Query Explainer & Result Storyteller

> **Status:** Unbuilt (`0%`) — `ExplainPlanViewer.tsx` currently shows SQLite bytecode `EXPLAIN QUERY PLAN`; neither AST plain-English SQL clause explanation nor result narrative summarization exists yet.  
> **Target File:** `docs/plans/query-explainer-and-storyteller.md`  
> **DO NOT WRITE CODE YET.**

---

## 1. Goal, User Stories & Measurable Success Criteria

### Goal
Give every SQL execution (Desktop & Mobile) two plain-English comprehension layers:
1. **Clause-by-Clause Query Explainer:** Parses the query AST (`node-sql-parser`) offline and narrates step-by-step what the SQL does (`SELECT`, `FROM`, `JOIN`, `WHERE`, `GROUP BY`, `HAVING`, `WINDOW`, `CTE`, `ORDER BY`, `LIMIT`).
2. **Result Storyteller:** Analyzes the returned rows/columns offline using deterministic numeric/categorical profiling to produce concise insights (e.g., *"Returned 20 rows across 4 categories; top 3 customers account for 41.2% of `total_amount`"*), with optional Gemini AI polish when the user clicks **Enhance with AI**.

### User Stories
- As a SQL learner, I click **Explain Query** in Results or Editor and immediately read plain English breaking down each clause and join condition without needing an internet connection or API key.
- As an analyst, I look at the **Result Story** strip above/beside my data grid and instantly spot totals, top contributors, averages, `NULL` spikes, or empty-result causes.

### Measurable Success Criteria
1. **100% Offline Coverage:** Deterministic explainer produces structured clause narration for `SELECT`, `INNER/LEFT/RIGHT/FULL JOIN`, `WHERE`, `GROUP BY/HAVING`, `WITH` CTEs, `ORDER BY/LIMIT`, and `OVER (...)` window functions without network calls.
2. **Latency:** Deterministic AST explanation + result summary compute in `< 15ms` for up to `10,000` result rows (measured in Vitest).
3. **Golden Accuracy:** `20+` golden-fixture SQL + dataset tests match expected clause descriptions and percentage math (`1e-1` tolerance).
4. **Zero Regressions:** All `50` Vitest files (`351` tests) remain green.

---

## 2. Assumptions & Unverified Items

- **Verified:** `node-sql-parser` v5.4.0 (`Parser` in `src/engine/parser.ts`) supports `MySQL`, `PostgreSQL`, `SQLite`, and `TransactSQL` AST parsing.
- **Verified:** `src/components/IDE/ResultsGrid.tsx` currently switches between `Data` and `Visual` tabs (`viewMode`) and receives `{ columns, rows, rowCount }` plus `sql` context via `IDEShell.tsx`.
- **Verified:** `src/components/IDE/ResultsGrid.tsx` already computes `columnProfiles` (`fillRate`, `nullCount`, `distinctCount`, `min`, `max`, `avg`) in `useMemo`.
- **Verified:** `src/utils/chartColumnPicker.ts` picks categorical/numeric axis columns cleanly.

---

## 3. Current-State Analysis

| Existing Module | Current Role | Reused / Modified |
|---|---|---|
| `src/engine/parser.ts` | Dialected AST parser via `node-sql-parser` | Reused to extract normalized AST nodes for clause narration |
| `src/components/IDE/ResultsGrid.tsx` | Virtualized data table (`Data` + `Visual` modes) + `columnProfiles` | Modified to add compact **Story** summary banner & **Insights / Explain** view tab |
| `src/components/IDE/ExplainPlanViewer.tsx` | Physical SQLite `EXPLAIN QUERY PLAN` opcode viewer | Cross-linked from Query Explainer (Physical Plan vs Plain-English Explanation) |
| `src/app/api/copilot/route.ts` | Optional BYOK Gemini endpoint | Reused ONLY for explicit opt-in **"Polish narrative with AI"** button (respecting quota/BYOK rules) |

---

## 4. Architecture & Design Decisions

### 4.1 Deterministic Offline Hybrid vs Pure LLM
- **Chosen Architecture (Hybrid, Offline-First Default):**
  - **Tier 1 (Default, Offline, Instant `<15ms`):** AST-walker (`queryExplainer.ts`) + statistical narrative engine (`resultStoryteller.ts`) backed by clean localized templates (`en` i18n dictionary keys so Spanish/Hindi/Japanese translations drop in later).
  - **Tier 2 (Opt-In AI Polish):** Optional button invoking `/api/copilot` using strict BYOK/5-call shared quota, sending schema + anonymized summary aggregates (never overflowing row payloads).
- **Alternative Considered:** Pure LLM explanation on every query execution -> **Rejected:** burns quota, breaks offline mode, and adds 1–5s latency on simple queries.

### 4.2 Unsupported / Complex Syntax Strategy
- Multi-statement batches: explain the active/primary statement and list additional statements as bullet summaries.
- Exotic vendor syntax that `node-sql-parser` rejects: gracefully run regex clause scanner fallback + SQLite error hint rather than throwing an uncaught error.

---

## 5. Data Models, TypeScript Interfaces & State Shape

```typescript
export interface ExplainedClause {
  stepOrder: number;
  clause: 'CTE' | 'FROM' | 'JOIN' | 'WHERE' | 'GROUP BY' | 'HAVING' | 'WINDOW' | 'SELECT' | 'DISTINCT' | 'ORDER BY' | 'LIMIT';
  sqlFragment: string;
  plainEnglish: string;
  severity?: 'info' | 'filter' | 'aggregate';
}

export interface QueryExplanationResult {
  summarySentence: string;
  clauses: ExplainedClause[];
  involvedTables: string[];
  hasAggregation: boolean;
  hasWindowFunction: boolean;
  usedFallbackScanner: boolean;
}

export interface ResultStory {
  headline: string;          // e.g. "12 rows across 3 departments; Sales holds 54.2% of revenue."
  bullets: string[];         // Top-K concentration, range, NULL rate alerts, or empty-set diagnosis
  highlightedMetrics: Array<{ label: string; value: string }>;
  emptyReasonHint?: string;  // Explains possible causes when rows.length === 0
}
```

---

## 6. File-by-File Change List

| File Path | Action | Purpose |
|---|---|---|
| `src/engine/queryExplainer.ts` | Create | Deterministic AST walker (`explainSqlQuery(sql, dialect, locale?)`) covering SELECT, JOINs, WHERE, GROUP BY, HAVING, CTEs, Window functions, plus i18n template strings |
| `src/engine/resultStoryteller.ts` | Create | Deterministic row/column storyteller (`summarizeQueryResult(columns, rows, sql?)`) calculating top-N concentration share, min/max/avg, NULL density, and empty-set hints |
| `src/components/IDE/QueryStoryPanel.tsx` | Create | Theme-aware UI component displaying clause-by-clause cards + Result Storyteller KPI strip + optional AI Polish trigger |
| `src/components/IDE/ResultsGrid.tsx` | Modify | Pass current `sql` prop if available; add compact 1-line **Story** callout bar + **Story / Explain** tab alongside `Data` & `Visual` |
| `src/components/Mobile/PocketSQLChat.tsx` | Modify | Add compact 1-tap **"Explain"** chip inside Kernel Result cards (reuse `summarizeQueryResult`) |
| `src/tests/engine/explainer_and_storyteller.test.ts` | Create | Golden fixture tests for complex CTE/Window/JOIN SQL + numeric/empty/large result summaries |

---

## 7. Phased Roadmap

### Phase 1 — Deterministic AST Query Explainer & i18n Templates
- **Goal:** Build offline plain-English SQL clause explainer supporting all 4 dialects.
- **Tasks:** Author template catalog with named placeholders -> implement recursive AST visitor for CTEs, subqueries, joins, predicates, aggregates, window frames -> add regex fallback scanner -> write 12+ golden SQL fixture tests.
- **Dependencies:** `src/engine/parser.ts`.
- **Estimated Effort:** ~2 days.
- **Deliverable:** `explainSqlQuery()` returning ordered clauses & summary sentence.
- **Definition of Done:** 100% pass across golden SELECT, JOIN, GROUP BY + HAVING, CTE, and `ROW_NUMBER() OVER (...)` fixtures in `< 5ms`.

### Phase 2 — Statistical Result Storyteller
- **Goal:** Summarize tabular output into human-readable takeaways offline.
- **Tasks:** Implement `summarizeQueryResult()` handling empty sets, 1-row KPIs, categorical+numeric concentration ("Top 3 share %"), date trends, and `NULL` warnings -> cap sampling cleanly for >10k rows (`O(n)` single pass).
- **Dependencies:** None (pure TypeScript utility).
- **Estimated Effort:** ~1 day.
- **Deliverable:** `summarizeQueryResult()` + benchmark test (`10,000` rows in `< 15ms`).
- **Definition of Done:** Zero NaN outputs, clean formatting on strings/booleans/NULLs, deterministic narratives.

### Phase 3 — Desktop & Mobile UI Integration + Opt-In AI Polish
- **Goal:** Surface Story & Clause Explanations naturally inside ResultsGrid and PocketSQLChat.
- **Tasks:** Build `QueryStoryPanel.tsx` -> wire third tab (`Story`) + dismissible 1-line headline strip in `ResultsGrid.tsx` -> wire mobile inspect chip -> connect optional AI Polish button to `/api/copilot`.
- **Dependencies:** Phases 1 & 2.
- **Estimated Effort:** ~1.5 days.
- **Deliverable:** Full UX working in Desktop IDE & Mobile PocketSQL across all 6 themes.
- **Definition of Done:** Works offline end-to-end; empty results show helpful diagnosis instead of blank banner.

---

## 8. Testing Strategy
- **Vitest (`src/tests/engine/explainer_and_storyteller.test.ts`):**
  - Golden AST snapshots for `INNER JOIN`, `LEFT JOIN`, `GROUP BY + HAVING`, `WITH` CTE, `ROW_NUMBER() OVER (PARTITION BY ...)` across MySQL/PostgreSQL/SQLite/SSMS.
  - Empty row result + single-row count + multi-category revenue Pareto math (`38%` share check) + all-NULL column edge case.
  - Perf assert: `10,000` synthetic rows summarized in `< 15ms`.
- **Playwright E2E:** Run query in IDE -> open **Story** tab -> verify clause narration & result headline match rendered data grid.
- **Regression Gate:** `npm run typecheck && npm run lint && npm test`.

---

## 9. Performance, Security & Privacy Considerations
- **Zero Network Required:** Default computation runs 100% on-device.
- **Single-Pass `O(N)` Summary:** Never clones `rawRows` when summarizing `10,000+` rows; scans numeric/categorical columns once.
- **AI Privacy:** Optional AI Polish sends only aggregated summary metrics (`top 3 sums`), never raw PII rows unless explicitly permitted.

---

## 10. Accessibility & Theme Compatibility
- `QueryStoryPanel.tsx` uses semantic `<ol>` / `<li>` lists and theme CSS variables compatible with all **6 themes** (`macos-glass`, `win95-classic`, `win7-aero`, `win95-noir`, `winxp-luna`, `win2000`).
- Story headline banner uses accessible contrast (`>= 4.5:1`) and icon + text labels (never color-only meaning).

---

## 11. Risks, Unknowns & Fallback Options
- **Risk:** Deeply nested correlated subqueries produce awkward nested English. **Mitigation:** Limit inline subquery recursion to 2 levels and summarize deeper nesting as `"a nested subquery reading from <table>"`.
- **Fallback:** If `node-sql-parser` throws on dialect-specific sugar, fall back to regex clause extraction (`SELECT ... FROM ... WHERE ...`) with a subtle `"Partial syntax parse"` badge.

---

## 12. Rollout Plan
- Feature flag: `exnihilo_ff_query_storyteller` (default `true`).
- Docs update: Check off `"Explain This Query"` and `"Schema/Result Story Narrative"` in `FEATURE_CHECKLIST.md` and document in `README.md`.
- Changelog entry: `v2.2.0 — Offline AST Query Explainer & Statistical Result Storyteller`.

---

## 13. Final Implementation Checklist
- [ ] Implement `src/engine/queryExplainer.ts` with multi-dialect AST visitor & i18n template keys
- [ ] Implement `src/engine/resultStoryteller.ts` with single-pass `O(N)` summary & concentration metrics
- [ ] Build `QueryStoryPanel.tsx` and wire into `ResultsGrid.tsx` + `PocketSQLChat.tsx`
- [ ] Pass `queryText` to `ResultsGrid` cleanly from `IDEShell.tsx`
- [ ] Add 20+ golden fixture tests & `10k`-row perf test
- [ ] Run full regression (`typecheck`, `lint`, `vitest`, `build`, `test:e2e`)

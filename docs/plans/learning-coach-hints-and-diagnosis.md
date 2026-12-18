# Implementation Plan: Learning Coach — Tiered Hints & Mistake Explainer

> **Status:** Partial (`~30%`) — `ChallengeWindow.tsx` has an ungraded flat `hints: string[]` accordion with zero point scoring/penalties, and `challengeEvaluator.ts` returns raw `mismatches[]` without explaining *why* a `WRONG_ANSWER` happened.  
> **Target File:** `docs/plans/learning-coach-hints-and-diagnosis.md`  
> **DO NOT WRITE CODE YET.**

---

## 1. Goal, User Stories & Measurable Success Criteria

### Goal
Upgrade ExNihilo 95's Challenge Arena into a genuine **SQL Learning Coach** with two offline, educational feedback systems:
1. **3-Tier Point-Costing Hints:** Every challenge surfaces progressive coaching tiers — **Tier 1: Concept Nudge** (`-10%` score), **Tier 2: Query Structure Hint** (`-25%`), and **Tier 3: Near-Solution Blueprint** (`-45%`) — paired with fair problem scoring (`100` pts base, `0` penalty until solved without Solution Reveal).
2. **Automated `WRONG_ANSWER` Mistake Explainer:** Compares `(userResult, expectedOutput)` multiset signatures AND `(userAst, canonicalSolutionAst)` differences to diagnose the exact mistake offline (e.g., *"Your `INNER JOIN` dropped rows that have no match — try `LEFT JOIN`"*, *"Duplicate rows detected — missing `DISTINCT` or overly broad `JOIN` key"*, *"Sorting mismatch — `ORDER BY` direction or missing tie-breaker"*).

### User Stories
- As a stuck student, I click **Tier 1 Nudge (-10 pts)** to get a conceptual push without spoiling the entire answer, saving Tier 3 Blueprint only if truly blocked.
- As a learner getting `WRONG_ANSWER` where everything *looks* similar, the Mistake Coach pinpoints `"Expected 12 rows, got 9: rows with NULL department were excluded by WHERE d.name != 'Sales' — wrap with OR d.name IS NULL or COALESCE"` right above the diff table.

### Measurable Success Criteria
1. **100% Problem Coverage:** All problems across `shard_easy.ts`, `shard_medium.ts`, `shard_hard.ts`, `shard_expert.ts` carry structured 3-tier hints (verified by automated lint/schema test ensuring `tiers.length === 3` and non-empty strings!).
2. **Diagnosis Precision:** Offline analyzer accurately classifies >= `9` common SQL mistake archetypes in `< 5ms` (`INNER vs LEFT JOIN`, missing `DISTINCT`, missing `GROUP BY`/`HAVING`, `NULL` comparison/exclusion, wrong `ORDER BY`, column alias/order mismatch, boundary `>=` vs `>`, `LIMIT` cutoff).
3. **Zero Regressions:** All `50` Vitest files (`351` tests) remain green.

---

## 2. Assumptions & Unverified Items

- **Verified:** Challenges are split across 4 shards in `src/data/challenges/` (`shard_easy.ts`, `shard_medium.ts`, `shard_hard.ts`, `shard_expert.ts`) implementing `SQLChallenge` (`hints: string[]`, `solutionSql`, `expectedOutput`, `requireOrder`).
- **Verified:** `challengeEvaluator.ts` already captures both `userResult: { columns, rows }` and `expectedOutput: { columns, rows }` on every evaluation.
- **Unverified / Note:** Existing flat `hints: string[]` count varies per challenge in the 4 shards; Phase 1 must inspect shard hint lengths and support normalizing/enriching shards cleanly without breaking `SQLChallenge` type compatibility.

---

## 3. Current-State Analysis

| Existing Module | Current Role | Reused / Modified |
|---|---|---|
| `src/data/challenges/types.ts` & shards | Stores `hints: string[]` & `solutionSql` | Extended cleanly with optional `structuredHints?: [TieredHint, TieredHint, TieredHint]` (backward compatible with `hints[]` fallback) |
| `src/utils/challengeEvaluator.ts` | Evaluates SQL in `sql.js`, builds cell-by-cell `mismatches` | Modified to attach optional `diagnosis?: MistakeDiagnosis[]` on non-`ACCEPTED` submissions |
| `src/components/Win95/ChallengeWindow.tsx` | Renders flat hints accordion & mismatch table | Modified to show 3-tier progressive point-costing buttons, live score badge (`Max 100 pts`), and Diagnosis Coach card |

---

## 4. Architecture & Design Decisions

### 4.1 Hint Content Authoring Workflow for 126+ Challenges
- **Schema Design:** Support structured 3 tiers cleanly (`conceptNudge`, `structureHint`, `nearSolutionBlueprint`), while deriving automatic fallback tiers from existing `hints[]` + `solutionSql` AST skeleton (`SELECT __ FROM __ JOIN __ ON __ WHERE __`) if any problem lacks hand-edited `structuredHints`!
- **Authoring & Review Pipeline for All 126+ Problems:**
  1. Write a deterministic script (`scripts/draft-tiered-hints.ts`, run offline during authoring) generating AST-derived Tier 2 structure skeletons + optional LLM draft polish for Tier 1 concept nudges across all shards.
  2. Enforce a **Quality Checklist** in CI tests: (a) Tier 1 never leaks exact SQL table/column answers, (b) Tier 2 reveals clause pattern without literal filter values, (c) Tier 3 omits only 1–2 key expressions (`___`), (d) total characters bounded (`<= 240` chars per tier).

### 4.2 Deterministic Mistake Diagnosis Engine (`mistakeExplainer.ts`)
Combines **Output Diff Heuristics** + **Canonical AST Diff**:
1. **Row-Set Cardinality + Null Pattern Rules:**
   - Same distinct tuples, extra duplicates -> `"Duplicate rows found: add DISTINCT or tighten JOIN ON condition."`
   - User rows `⊂` Expected rows & canonical AST uses `LEFT JOIN` while user AST uses `INNER JOIN` -> `"INNER JOIN dropped unmatched left-table rows (e.g. customers with zero orders). Switch to LEFT JOIN."`
   - User rows miss rows containing `NULL` & user SQL uses `!=` / `NOT IN` -> `"Three-valued NULL logic excluded rows with NULL; add IS NOT NULL / COALESCE() or use LEFT JOIN + IS NULL."`
   - `userRows.length === expectedRows.length`, same multiset when sorted, different index order & `requireOrder` -> `"Values match, but row order differs — check ORDER BY ASC/DESC or secondary tie-breaker column."`
   - Off-by-1 boundary mismatch (all user values shifted around threshold literal) -> `"Boundary mismatch detected (> vs >= or < vs <=) or off-by-1 LIMIT."`
   - Column count match, header alias difference -> `"Column values are accurate, but column names/order differ from expected headers."`

---

## 5. Data Models, TypeScript Interfaces & State Shape

```typescript
export interface TieredHint {
  tier: 1 | 2 | 3;
  label: 'Concept Nudge' | 'Structure Hint' | 'Near-Solution Blueprint';
  costPercent: 10 | 25 | 45;
  text: string;
}

export type MistakeCategory =
  | 'INNER_VS_LEFT_JOIN'
  | 'MISSING_DISTINCT'
  | 'NULL_TRAP'
  | 'SORT_ORDER_MISMATCH'
  | 'GROUP_BY_OR_HAVING'
  | 'BOUNDARY_OPERATOR'
  | 'COLUMN_ALIAS_OR_ORDER'
  | 'AGGREGATION_MISSING'
  | 'GENERIC_ROW_DIFF';

export interface MistakeDiagnosis {
  category: MistakeCategory;
  headline: string;
  actionableTip: string;
  affectedRowCount?: number;
  confidence: number; // 0..1
}
```

### Scoring & Hint-Penalty Rules
- Challenge Base Score: `100` pts (`score = 100 - cumulativePenalty`).
- Progressive Tier Reveal: revealing Tier 2 unlocks/auto-counts Tier 1 + Tier 2 cleanly (`-10 - 25 = -35` pts total, `65` pts max); revealing Tier 3 leaves `20` pts minimum (`10 + 25 + 45 = -80` max hint penalty -> floor `20` pts); clicking **Reveal Canonical Solution** sets attempt score to `0` ("Practiced / Guided") cleanly!

---

## 6. File-by-File Change List

| File Path | Action | Purpose |
|---|---|---|
| `src/utils/mistakeExplainer.ts` | Create | Pure offline evaluator comparing `(userSql, solutionSql, userResult, expectedOutput)` -> ordered `MistakeDiagnosis[]` |
| `src/utils/hintCoach.ts` | Create | Resolves 3 progressive `TieredHint` items per challenge (preferring curated hints, deriving clean AST blueprint fallback if needed) + calculates cumulative point deduction |
| `src/data/challenges/types.ts` & shards | Modify | Add optional `structuredHints` support & audit/enrich tiered hints across shards |
| `src/utils/challengeEvaluator.ts` | Modify | Run `diagnoseChallengeMistake()` on `WRONG_ANSWER` / `ROW_COUNT_MISMATCH` / `COLUMN_MISMATCH` and return `diagnoses` array |
| `src/components/Win95/ChallengeWindow.tsx` | Modify | Render **Point Potential Meter** (`100 pts` -> `90` -> `65` -> `20`), progressive **Tier 1/2/3 Unlock** buttons, and **Mistake Coach** callout above diff grid |
| `src/tests/engine/learning_coach.test.ts` | Create | Representative wrong submissions across all 8+ mistake archetypes + 3-tier hint validation across every challenge ID in shards |

---

## 7. Phased Roadmap

### Phase 1 — Mistake Diagnosis Engine (`mistakeExplainer.ts`)
- **Goal:** Build high-signal AST + output diff analyzer for `WRONG_ANSWER` states.
- **Tasks:** Parse `userSql` & `solutionSql` safely via `node-sql-parser` -> detect `INNER/LEFT JOIN`, `DISTINCT`, `GROUP BY/HAVING`, `WHERE` `!=`/`NOT IN`, `ORDER BY` direction, `LIMIT`, and boundary comparison diffs -> integrate into `evaluateChallengeSubmission()`.
- **Dependencies:** `src/utils/challengeEvaluator.ts`, `src/engine/parser.ts`.
- **Estimated Effort:** ~2 days.
- **Deliverable:** Automatic human diagnosis on every wrong Challenge submission.
- **Definition of Done:** Passes `12+` representative wrong-submission unit test cases with `>= 90%` classification accuracy in `< 5ms`.

### Phase 2 — Tiered Hint Coach & Shard Audit
- **Goal:** Author/validate 3-tier point-costing hints across all 126+ problems.
- **Tasks:** Implement `hintCoach.ts` score & progressive unlock state -> run authoring pass enriching challenges into 3 distinct progressive tiers -> enforce hint quality rules in Vitest (no solution leakage in Tier 1/2).
- **Dependencies:** `src/data/challenges/`.
- **Estimated Effort:** ~2 days.
- **Deliverable:** Verified 3-tier hints for every challenge problem + point calculation logic.
- **Definition of Done:** Every challenge in Easy/Medium/Hard/Expert resolves 3 distinct progressive tiers; unit test validates score math cleanly (`100 -> 90 -> 65 -> 20 -> 0`).

### Phase 3 — Challenge Arena UI Integration & Persistence
- **Goal:** Present Coach cards inside `ChallengeWindow.tsx` cleanly across all 6 themes.
- **Tasks:** Replace flat hints accordion with progressive locked-tier buttons showing exact point cost -> render Mistake Coach callout card above mismatch diff grid -> persist per-challenge earned score into `exnihilo_challenge_stats_v2` (syncing cleanly with Plan 2.10 if built!).
- **Dependencies:** Phases 1 & 2.
- **Estimated Effort:** ~1.5 days.
- **Deliverable:** Full Coach UX live inside Challenge Arena.
- **Definition of Done:** Playwright verifies Tier 1 unlock reduces available score, and wrong submission displays diagnostic tip cleanly without breaking existing Arena controls.

---

## 8. Testing Strategy
- **Vitest (`src/tests/engine/learning_coach.test.ts`):**
  - Wrong-submission fixtures: (1) `INNER JOIN` instead of `LEFT JOIN`, (2) missing `DISTINCT`, (3) `WHERE col != 'X'` dropping `NULL`s, (4) `GROUP BY` missing `HAVING`, (5) wrong `ORDER BY ASC` vs `DESC`, (6) `>` vs `>=`, (7) aliased header mismatch, (8) syntax error fallback.
  - All challenges check: iterate `CHALLENGE_INDEX` loading shards and verify 3 valid tiers exist without copying raw `solutionSql`.
- **Playwright E2E:** Open Challenge -> submit `INNER JOIN` solution on Left Join puzzle -> verify Mistake Coach identifies `LEFT JOIN` hint -> unlock Tier 1 Hint -> verify point preview updates from `100` to `90`.
- **Regression Gate:** `npm run typecheck && npm run lint && npm test`.

---

## 9. Performance, Security & Privacy Considerations
- **100% Offline & Client-Side:** Zero LLM calls needed at runtime for diagnosis or tiered hints.
- **Safe AST Failures:** If user SQL doesn't parse cleanly into AST, fall back cleanly to result-set heuristics (`rowCount`, duplicates, `NULL` count) without throwing.

---

## 10. Accessibility & Theme Compatibility
- Coach alerts use `role="status"` polite live announcements and clear text prefixes (`Diagnosis: ...`, `Hint Tier 1 (-10 pts)`) in high-contrast CSS variables across all **6 themes**.

---

## 11. Risks, Unknowns & Fallback Options
- **Risk:** A user writes a valid alternative pattern (`NOT EXISTS` instead of `LEFT JOIN ... IS NULL`) that produces a `WRONG_ANSWER` due to `WHERE` filter logic rather than `JOIN` type. **Mitigation:** Phrase diagnostics cleanly as actionable possibilities (*"Check join type or NULL filter..."*) rather than rigid assertions.

---

## 12. Rollout Plan
- Feature flag: `exnihilo_ff_learning_coach` (default `true`).
- Docs update: Update Challenge Arena section in `FEATURE_CHECKLIST.md` & `README.md`.
- Changelog entry: `v2.2.0 — Tiered Challenge Hint System & Automated Wrong-Answer Mistake Coach`.

---

## 13. Final Implementation Checklist
- [ ] Implement `src/utils/mistakeExplainer.ts` (AST + multiset + NULL diff analyzer)
- [ ] Implement `src/utils/hintCoach.ts` (3-tier progressive unlock + score deduction rules)
- [ ] Audit/populate structured 3-tier hints across all 4 challenge shards
- [ ] Hook diagnoses & tiered hint UI into `challengeEvaluator.ts` and `ChallengeWindow.tsx`
- [ ] Pass Vitest unit suite across all shards + Playwright E2E Coach tests

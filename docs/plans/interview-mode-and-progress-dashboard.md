# Implementation Plan: Interview Mode & Progress Dashboard

> **Status:** Unbuilt (`0%`) — `AdminDashboard.tsx` only logs IDE query metrics; zero challenge radar charts, timed interview runner, weak-area nudges, or shareable PNG scorecard exist.  
> **Target File:** `docs/plans/interview-mode-and-progress-dashboard.md`  
> **DO NOT WRITE CODE YET.**

---

## 1. Goal, User Stories & Measurable Success Criteria

### Goal
Turn the ExNihilo 95 Challenge Arena (`ChallengeWindow.tsx`) into a career-ready practice suite with:
1. **Timed Mock Interview Mode:** Selects a balanced, difficulty-escalating set of problems (e.g., 3–5 rounds over 30 or 45 minutes) from `CHALLENGE_INDEX`, tracks solve time and accuracy, persists active session state across refreshes, and outputs an Interview Score Report.
2. **Progress Dashboard & Shareable Card:** Visualizes accuracy, solved distribution across all 10 `ChallengeDomain` categories (SVG radar chart), average time-to-solve, weak-area recommendations, JSON stats export/import, and a client-side generated PNG results card retaining ExNihilo attribution.

### User Stories
- As a job candidate, I start a **45-min Senior SQL Interview**, solve 4 problems across Joins, Aggregations, CTEs, and Window Functions under a real countdown timer, survive an accidental tab refresh cleanly, and get a graded debrief report.
- As a learner, I open my **Progress Dashboard** to inspect my SVG domain radar chart, spot weak areas (`Recursive CTEs & Graphs — 20%`), import/export my stats backup, and download a retro-modern PNG scorecard to share on LinkedIn.

### Measurable Success Criteria
1. **Balanced Selection:** A 4-question Interview session picks distinct `ChallengeDomain` values (`>= 3` unique domains when pool allows) matching target difficulty ratios (`Easy/Medium/Hard/Expert`).
2. **Refresh Persistence:** Reloading the browser mid-interview restores remaining timer duration, current question index, per-question SQL drafts, and completed round scores (`0%` data loss).
3. **100% Client-Side Image Card:** PNG scorecard (`1200×630` or `900×520`) renders synchronously via native Canvas 2D with zero external HTML-to-image dependency (`0 kB` bundle growth) and embeds `github.com/Mrityunjai-hue` / `exnihilo-95` attribution.
4. **Zero Regressions:** Existing `50` Vitest files (`351` tests) remain green.

---

## 2. Assumptions & Unverified Items

- **Verified:** `src/data/challenges/types.ts` defines 10 `ChallengeDomain` categories and 4 `ChallengeDifficulty` levels (`Easy`, `Medium`, `Hard`, `Expert`).
- **Verified:** `ChallengeWindow.tsx` currently persists only `exnihilo_challenge_progress` (an array of solved numeric IDs) in `localStorage`.
- **Verified:** `AdminDashboard.tsx` already uses crisp pure SVG charts for IDE telemetry without Chart.js bloat.

---

## 3. Current-State Analysis

| Existing Module | Current Role | Reused / Modified |
|---|---|---|
| `src/data/challenges/index.ts` & `types.ts` | Metadata index of 126+ problems + domain/difficulty/company filters | Reused by balanced/adaptive interview question picker |
| `src/utils/challengeEvaluator.ts` | Client WASM grading & runtime latency measurement | Reused to grade each interview round automatically |
| `src/components/Win95/ChallengeWindow.tsx` | Single-player Challenge runner window | Extended with top-level **Practice | Mock Interview | Progress** mode tabs |
| `src/components/Win95/AdminDashboard.tsx` | User account stats (`queriesRun`, `rowsGenerated`) | Cross-linked summary tile opening Challenge Progress Dashboard |

---

## 4. Architecture & Design Decisions

### 4.1 Client Stats Schema & Migration Strategy
- Keep `exnihilo_challenge_progress` backward-compatible! When `challengeStatsStore.ts` initializes `v2` stats (`exnihilo_challenge_stats_v2`), automatically seed `solvedById` from any legacy IDs already stored in `exnihilo_challenge_progress`.
- Store per-problem telemetry: `{ attempts, acceptedCount, bestSolveMs, hintsUsed, lastAttemptAt, domain, difficulty }`.

### 4.2 PNG Share Card: Native Canvas 2D vs `html-to-image`
- **Chosen Approach: Native HTML5 Canvas 2D Renderer (`scorecardCanvas.ts`)**
  - Draws crisp gradients, radar polygon preview, stat badges, theme accent border, and clean attribution text (`Built by Mrityunjai · ExNihilo 95`) in `< 30ms` with **0 external dependencies**, zero CORS font-tainting bugs, and guaranteed crisp output in dark/classic palettes.
- **Alternative Considered:** `html-to-image` / `html2canvas` -> **Rejected:** adds 40–150 kB bundle weight and breaks frequently on CSS `backdrop-filter` glass themes.

---

## 5. Data Models, TypeScript Interfaces & State Shape

```typescript
export interface ChallengeProblemStats {
  challengeId: number;
  domain: ChallengeDomain;
  difficulty: ChallengeDifficulty;
  attempts: number;
  solved: boolean;
  bestSolveMs: number | null;
  lastAttemptMs: number | null;
  hintsUsed: number;
  lastAttemptAtIso: string;
}

export interface ChallengeStatsProfileV2 {
  version: 2;
  problems: Record<number, ChallengeProblemStats>;
  interviews: InterviewCompletedSummary[];
  updatedAtIso: string;
}

export interface InterviewPreset {
  id: 'junior-30' | 'senior-45' | 'staff-60' | 'custom';
  label: string;
  questionCount: number;
  durationSec: number;
  targetWeights: Record<ChallengeDifficulty, number>;
  companyTag?: string;
}

export interface InterviewSessionState {
  sessionId: string;
  preset: InterviewPreset;
  startedAtEpochMs: number;
  endsAtEpochMs: number;
  questionIds: number[];
  activeIdx: number;
  draftSqlById: Record<number, string>;
  resultsById: Record<number, { solved: boolean; attempts: number; elapsedMs: number; status: string }>;
  isCompleted: boolean;
}
```

---

## 6. File-by-File Change List

| File Path | Action | Purpose |
|---|---|---|
| `src/utils/challengeStatsStore.ts` | Create | Versioned `v2` progress persistence, legacy migration from `exnihilo_challenge_progress`, domain accuracy aggregation, weak-area recommender, JSON export/import validation |
| `src/utils/interviewEngine.ts` | Create | Balanced/adaptive problem picker, timer drift-safe `sessionStorage` + `localStorage` persistence, final score & hiring-bar debrief calculator |
| `src/utils/scorecardCanvas.ts` | Create | Zero-dependency Canvas 2D generator outputting shareable `.png` Blob / DataURL with radar mini-chart + attribution footer |
| `src/components/Win95/ProgressDashboardPanel.tsx` | Create | Pure SVG 10-axis Radar Chart, accuracy & solve-speed KPIs, weak-area actionable links, JSON backup Export/Import, and Download PNG Card button |
| `src/components/Win95/InterviewRunnerPanel.tsx` | Create | Setup screen (preset/company filter), live top countdown bar, question stepper (`1 of 4`), and post-interview Score Report |
| `src/components/Win95/ChallengeWindow.tsx` | Modify | Wire **Practice | Mock Interview | Progress** top tabs and record every submission attempt into `challengeStatsStore.ts` |
| `src/tests/engine/interview_and_stats.test.ts` | Create | Tests for legacy migration, domain balancing, adaptive difficulty prioritization, refresh persistence, JSON import validation, and SVG/stats math |

---

## 7. Phased Roadmap

### Phase 1 — Versioned Stats Store & Legacy Migration
- **Goal:** Track per-problem attempts, solve durations, and categories safely without losing existing user progress.
- **Tasks:** Build `challengeStatsStore.ts` -> auto-migrate `exnihilo_challenge_progress` -> compute per-domain accuracy, average speed, and weakest 2 domains -> implement strict schema validation on JSON Import/Export.
- **Dependencies:** `CHALLENGE_INDEX`, `ChallengeWindow.tsx`.
- **Estimated Effort:** ~1.5 days.
- **Deliverable:** Persistent `v2` telemetry recorded on every Challenge submission.
- **Definition of Done:** Existing users keep 100% solved checkmarks; malformed JSON imports show clear error without wiping existing stats.

### Phase 2 — Progress Dashboard (SVG Radar) & PNG Scorecard
- **Goal:** Rich analytics tab + client-side shareable scorecard.
- **Tasks:** Implement responsive accessible SVG Radar Chart across top challenge categories -> list weak-area quick-launch chips -> implement `scorecardCanvas.ts` -> wire Download PNG & Copy Stats buttons.
- **Dependencies:** Phase 1.
- **Estimated Effort:** ~2 days.
- **Deliverable:** Interactive Dashboard tab + downloadable PNG card.
- **Definition of Done:** SVG radar renders cleanly in all 6 themes; PNG downloads cleanly with zero external network requests.

### Phase 3 — Timed Mock Interview Runner
- **Goal:** End-to-end timed interview simulator with refresh durability.
- **Tasks:** Build `interviewEngine.ts` (preset selector + adaptive weak-domain bias + wall-clock deadline timestamp `endsAtEpochMs`) -> build `InterviewRunnerPanel.tsx` -> auto-finish on timer expiry and record interview history.
- **Dependencies:** Phases 1 & 2.
- **Estimated Effort:** ~2 days.
- **Deliverable:** Refresh-safe Mock Interview workflow integrated inside `ChallengeWindow.tsx`.
- **Definition of Done:** Reloading browser preserves countdown & all SQL drafts; score report shows breakdown by domain & time spent.

---

## 8. Testing Strategy
- **Vitest (`src/tests/engine/interview_and_stats.test.ts`):**
  - Picker uniqueness & domain spread across repeated draws (`>= 3` unique domains in a 4-question session).
  - Adaptive weighting selects weak unsolved domains over already-mastered domains.
  - Refresh recovery math (`endsAtEpochMs - Date.now()`).
  - Corrupt JSON import rejection leaving existing profile untouched.
- **Playwright E2E:** Start Junior 30-min Interview -> verify problem 1 loads -> reload page -> verify active interview resumes with draft intact.
- **Regression Gate:** `npm run typecheck && npm run lint && npm test`.

---

## 9. Performance, Security & Privacy Considerations
- **100% Local Data:** Profile telemetry and interview records never leave the browser unless the user explicitly clicks JSON Export or PNG Download.
- **Import Validation:** Validate uploaded JSON schema types/ranges strictly (reject prototype-pollution keys like `__proto__` / oversized payloads `> 1MB`).

---

## 10. Accessibility & Theme Compatibility
- SVG Radar Chart pairs `<svg role="img" aria-label="...">` with a hidden/toggleable semantic HTML data table (`Domain | Accuracy | Solved`) for screen readers!
- Timer urgency warning switches label + icon (`< 5m remaining`) cleanly without frantic flashing; styled via tokens across all **6 themes**.

---

## 11. Risks, Unknowns & Fallback Options
- **Risk:** Small company tag filters (e.g. filtering by a specific company that only has 2 problems) cannot fill 5 questions. **Mitigation:** Fill remaining slots from closest matching `domain`/`difficulty` pool and notify user clearly (`"Expanded pool beyond tag filter for question 3–5"`).

---

## 12. Rollout Plan
- Feature flag: `exnihilo_ff_interview_mode` (default `true`).
- Docs update: Add **Interview Mode & Progress Dashboard** to `FEATURE_CHECKLIST.md` & `README.md`.
- Changelog entry: `v2.2.0 — Timed Mock SQL Interviews, SVG Radar Dashboard & PNG Scorecard`.

---

## 13. Final Implementation Checklist
- [ ] Create `src/utils/challengeStatsStore.ts` with `v1 -> v2` migration & safe JSON import/export
- [ ] Create `src/utils/interviewEngine.ts` with balanced/adaptive picker & refresh persistence
- [ ] Create `src/utils/scorecardCanvas.ts` (zero-dependency Canvas PNG generator)
- [ ] Build `ProgressDashboardPanel.tsx` & `InterviewRunnerPanel.tsx` for all 6 themes
- [ ] Wire into `ChallengeWindow.tsx` & add link in `AdminDashboard.tsx`
- [ ] Add unit tests & Playwright E2E interview persistence spec

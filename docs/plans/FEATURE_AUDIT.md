# ExNihilo 95 — 11-Feature Prompt Pack Audit Matrix

**Verified Date:** 2026-12-15
**Verified Repo Baseline:** `v2.1.0` · **6 Active Themes** (`macos-glass`, `win95-classic`, `win7-aero`, `win95-noir`, `winxp-luna`, `win2000`) · **50 Vitest Files / 351 Tests** (note: older docs reference `155` tests and `5` themes).

> This audit inspects `src/`, `e2e/`, `package.json`, `ARCHITECTURE.md`, `FEATURE_CHECKLIST.md`, `FEATURE_IMPLEMENTATION_ANALYSIS.md`, and `implementation_plan.md` to separate already-shipped features from unbuilt and partially built roadmap items.

---

## Status Summary (All 11 Features)

| # | Prompt Pack Feature | Status | Existing Implementation in `src/` | Remaining Gaps | Plan File |
|---|---|---|---|---|---|
| **2.1** | Natural Language to SQL ("The Oracle") | **Built (~90%)** | `src/components/IDE/CopilotDialog.tsx`, `src/components/Mobile/PocketSQLChat.tsx`, `src/app/api/copilot/route.ts`, `src/app/api/validate-key/route.ts`, `src/utils/copilotHelper.ts`, `src/utils/copilotClientVerify.ts`, `src/engine/semantic_query_parser.ts`, `src/utils/apiQuota.ts` | Optional Clippy/Oracle mascot chrome, explicit read-only SQL toggle on AI output | *Skipped (Built)* |
| **2.2** | Retro Sound & Boot Experience | **Partial (~55%)** | `src/components/Win95/BootAnimation.tsx` (DOS BIOS POST + Mac/Win95 Web Audio chord), `src/components/Win95/ShutDownDialog.tsx`, `src/hooks/useMessageAudio.ts`, `src/hooks/useDetectiveAudio.ts` | Global UI sound event bus (click/error/success), persistent master mute + volume slider in `SettingsDialog.tsx`, distinct per-theme packs (`xp`, `win2000`, `aero`, `noir`), skip-after-first-visit option, `prefers-reduced-motion` guard | [retro-sound-and-boot.md](./retro-sound-and-boot.md) |
| **2.3** | Query Battle Mode & Daily Challenge | **Unbuilt (0%)** | Challenge Arena (`ChallengeWindow.tsx`, `challengeEvaluator.ts`, 126+ problems in `src/data/challenges/`) exists without daily mode or PvP | Date-seeded "SQL of the Day", daily streak tracker, 1v1 Query Battle (room code, WebRTC / BroadcastChannel + optional relay, timer, scoring, anti-cheat bounds, disconnects/ties) | [query-battle-and-daily-challenge.md](./query-battle-and-daily-challenge.md) |
| **2.4** | Themed Data Worlds | **Partial (~45%)** | Zero-config taxonomy & synthesis (`omni_domain_catalog.ts`, `omni_domain_classifier.ts`, `domain_catalog_data.ts`, `relationships.ts`, `generator.ts`) | Selectable World Picker UI (Hospital, Space Station, Fantasy RPG, Airline, School, E-commerce), JSON world schemas with FK templates/distributions, user-authored custom worlds, world-scoped seeding & 500-row coherence benchmarks | [themed-data-worlds.md](./themed-data-worlds.md) |
| **2.5** | Query Explainer & Result Storyteller | **Unbuilt (0%)** | `ExplainPlanViewer.tsx` only inspects SQLite `EXPLAIN QUERY PLAN`; `ResultsGrid.tsx` only renders `Data` + `Visual` charts | Deterministic clause-by-clause plain-English AST explainer, offline result narrative storyteller (`"Top 5 account for 38%"`), optional Gemini AI polish, golden-fixture tests | [query-explainer-and-storyteller.md](./query-explainer-and-storyteller.md) |
| **2.6** | Step-by-Step Query Execution Visualizer | **Unbuilt (0%)** | `ExplainPlanViewer.tsx` & `ChallengeWindow.tsx` exist separately | Logical SQL stage stepper (`FROM -> JOIN -> WHERE -> GROUP BY -> HAVING -> SELECT -> DISTINCT -> ORDER BY -> LIMIT`) executing staged AST queries on `sql.js`, row-highlight diffs, play/step/back, Challenge Arena Learn hook | [step-by-step-query-visualizer.md](./step-by-step-query-visualizer.md) |
| **2.7** | Learning Coach: Hints & Mistake Explainer | **Partial (~30%)** | Basic flat `hints: string[]` accordion & row mismatch highlight in `ChallengeWindow.tsx` and `challengeEvaluator.ts` | 3-tier hints (`nudge -> structure -> near-solution`) with point deduction, automatic `WRONG_ANSWER` diagnosis (`INNER JOIN` drops, `GROUP BY` / `NULL` / sort traps) + AST diff against `solutionSql`, 130-problem hint audit pipeline | [learning-coach-hints-and-diagnosis.md](./learning-coach-hints-and-diagnosis.md) |
| **2.8** | CSV / JSON Data Import | **Built (~95%)** | `src/components/IDE/TableImportModal.tsx`, `src/utils/tabularImporter.ts`, `src/tests/utils/tabular_importer.test.ts` (drag/drop CSV, TSV, JSON, `.sqlite`/`.db`, schema preview & type editing, WASM load, export) | Only optional scale upgrades remain (chunked Web Worker streaming >10k rows, multi-file auto-FK inference into ERD) | *Skipped (Built)* |
| **2.9** | Dialect Translator | **Built (~95%)** | `src/components/IDE/DialectTranslateDialog.tsx`, `src/engine/dialect_translator.ts`, `src/engine/transpiler.ts`, `src/tests/engine/sql_formatter_and_translator.test.ts` | Only minor DX polish remains (inline token diff highlighting, round-trip matrix doc) | *Skipped (Built)* |
| **2.10** | Interview Mode & Progress Dashboard | **Unbuilt (0%)** | `AdminDashboard.tsx` only logs SQL Studio query latency & rows generated; `ChallengeWindow.tsx` only saves `exnihilo_challenge_progress` IDs | Timed balanced/adaptive Mock Interview runner persisted across refresh, Challenge Progress Dashboard (SVG category radar chart, accuracy, solve-time stats, weak-area nudges), client Canvas/PNG share card with repo attribution, stats export/import | [interview-mode-and-progress-dashboard.md](./interview-mode-and-progress-dashboard.md) |
| **2.11** | PWA & Accessibility Pass | **Partial (~50%)** | PWA precaching & offline WASM cache (`src/app/sw.ts`, `@serwist/next`, `manifest.ts`, `PWAInstallButton.tsx`, `usePWAInstall.ts`) + mobile offline indicator | Keyboard desktop window switching & dialog focus traps, ARIA grid/tree roles (`ResultsGrid.tsx`, `SchemaTree.tsx`), WCAG contrast audit across all 6 themes + High-Contrast mode, CRT/motion `prefers-reduced-motion`, `@axe-core/playwright` E2E audit | [pwa-and-accessibility-pass.md](./pwa-and-accessibility-pass.md) |

---

## Cross-Cutting Notes Verified During Inspection

1. **Architecture Note vs `ARCHITECTURE.md`:** `ARCHITECTURE.md` was locked on `2026-08-22` stating "zero backend"; since then, opt-in Next.js API routes (`src/app/api/copilot/route.ts`, `/api/validate-key`, `/api/synthesize-data`, `/api/execute`) were added with BYOK + local offline fallback (`semantic_query_parser.ts`). New plans preserve offline-first client execution for all core features and gate optional network enhancements gracefully.
2. **Baseline Counts:** Existing automated suite is **50 Vitest files / 351 passing tests** (`npm test`) plus **5 Playwright specs** in `e2e/` (`npm run test:e2e`). All new plans target zero regressions against this baseline.
3. **Recommended Build Priority (Remaining 8 Plans):**
   1. `step-by-step-query-visualizer.md` + `query-explainer-and-storyteller.md` (highest immediate learning & SQL clarity impact on top of existing AST + `sql.js`)
   2. `learning-coach-hints-and-diagnosis.md` + `interview-mode-and-progress-dashboard.md` (turns existing Challenge Arena into an end-to-end preparation suite)
   3. `retro-sound-and-boot.md` + `themed-data-worlds.md` (completes existing partial audio & omni-domain foundations)
   4. `pwa-and-accessibility-pass.md` (cross-app WCAG AA compliance & keyboard UX verification)
   5. `query-battle-and-daily-challenge.md` (daily streak zero-backend + P2P / optional realtime battle mode)

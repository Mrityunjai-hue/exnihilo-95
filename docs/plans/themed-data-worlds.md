# Implementation Plan: Themed Data Worlds

> **Status:** Partial (`~45%`) — Backend zero-config synthesis (`omni_domain_catalog.ts`, `omni_domain_classifier.ts`, `domain_catalog_data.ts`, `relationships.ts`, `generator.ts`) exists cleanly, but there is **no user-selectable World Picker UI**, no declarative JSON World pack schema with FK templates/distributions, no custom user-world authoring, and no world-scoped seeding.  
> **Target File:** `docs/plans/themed-data-worlds.md`  
> **DO NOT WRITE CODE YET.**

---

## 1. Goal, User Stories & Measurable Success Criteria

### Goal
Expose ExNihilo 95's relational synthesis engine through selectable, cohesive **Themed Data Worlds** (**Hospital**, **Space Station**, **Fantasy RPG**, **Airline**, **University Campus**, **E-Commerce**) so that:
1. Picking a World biases table inference, FK links (`doctors -> patients -> appointments`), value constraints (ordered timestamps, positive prices), and ambient starter tables into one coherent universe — even for newly invented table names!
2. Power users can author or import custom **World JSON** manifests directly in the browser.

### User Stories
- As an instructor or presenter, I select **Space Station** in the Studio toolbar/settings, optionally click **"Load World Starter Tables"**, and every ad-hoc `SELECT * FROM crew;` or `SELECT * FROM pods JOIN airlocks...` query generates consistent sci-fi habitat telemetry, IDs, and linked foreign keys.
- As a dungeon master or game dev, I import a tiny JSON **Custom World** (`quests`, `guilds`, `loot_drops`) and query across interconnected RPG tables offline.

### Measurable Success Criteria
1. **Determinism:** Running synthesis twice under the same `{ worldId, seed, tableName, rowsPerTable }` produces byte-identical rows (`100%` match in Vitest).
2. **Coherence & Constraints:** Built-in World schemas guarantee valid FKs (`0` orphan `parent_id` rows), positive prices/durations, and chronological dates (`discharge_date >= admit_date`, `arrival_at >= departure_at`).
3. **500-Row Performance:** Synthesizing a full 4-table World at `500` rows per table (`2,000` total rows) finishes in `< 250ms` in `SQLExecutor`.
4. **Clean Fallback:** Selecting **`Auto (Universal Engine)`** or querying an unrecognized table falls back seamlessly to `resolveOmniDomainSchema()` + `inferSchema()`.

---

## 2. Assumptions & Unverified Items

- **Verified:** `src/engine/omni_domain_classifier.ts` & `domain_catalog_data.ts` handle single-table domain mapping; `src/engine/relationships.ts` infers `t1.t2_id = t2.id` DAG generation order; `src/engine/generator.ts` seeds Faker deterministically via table hash.
- **Verified:** `sql.js` Web Worker holds catalog tables via `SessionCatalog` (`src/engine/catalog.ts`) + `useCatalog.ts`.

---

## 3. Current-State Analysis

| Existing Module | Current Role | Reused / Modified |
|---|---|---|
| `src/engine/omni_domain_classifier.ts` | Keyword + morphology classifier for arbitrary table names | Modified to check active `worldId` priority packs BEFORE global fallback |
| `src/engine/domain_catalog_data.ts` | Shared column/alias map (`users`, `patients`, `flights`, etc.) | Reused as default world (`auto`) baseline |
| `src/engine/generator.ts` | Synthesizes rows respecting topological DAG order & Faker seed | Modified to mix `worldSeed` into PRNG seed and enforce row-level date/numeric constraints (`afterCol`, `min`, `max`) |
| `src/engine/inference.ts` | Orchestrates AST schema extraction + domain inference | Accepts optional `{ activeWorldId }` from session/worker config |
| `src/components/IDE/Toolbar.tsx` & `SettingsDialog.tsx` | Dialect selector, Rows selector (`20/50/100/500`), Settings | Extended with compact **World Picker** badge/selector & **Custom Worlds** manager |

---

## 4. Architecture & Design Decisions

### 4.1 Declarative JSON World Manifest vs Hardcoded TypeScript Switch Cases
- **Chosen Architecture: Declarative `DataWorldDefinition` JSON Schema + Built-In Registry (`src/engine/worlds/`)**
  - Each World JSON lists `{ id, name, icon, description, seedSalt, vocabulary, entities[] }` where each entity specifies columns, semantic generator tags (referencing safe built-in generator keys like `person.fullName`, `enum:[...]`, `range:[min,max]`, `dateAfter:admit_date`, never `eval()`!), and FK relationships!
  - Why declarative? Enables **Custom User Worlds** (paste/import/export JSON) cleanly with zero `eval()` security risks!
- **Alternative Considered:** Hardcoding giant TS generator functions per world -> **Rejected:** impossible for users to create custom JSON worlds safely.

### 4.2 Seeding & Chronological Constraint Strategy
- Combine `(world.seedSalt ^ hash(tableName) ^ sessionSeed)` cleanly before each table generation pass.
- Add post-column `constraint` pass inside `generator.ts`:
  - `dateAfter: "<col>"`: ensures `colDate = colDateA + deltaHours` (`discharge_at >= admitted_at`).
  - `min: 0.01`: enforces strictly positive financials/quantities.
  - Categorical weights (`distribution: [{ value, weight }]`) so Hospital triage statuses or RPG rarities reflect realistic skews (`Common 60%`, `Rare 10%`, `Legendary 2%`).

---

## 5. Data Models, TypeScript Interfaces & State Shape

```typescript
export interface WorldColumnDistribution {
  value: string | number;
  weight: number;
}

export interface WorldColumnSpec {
  name: string;
  logicalType: 'INTEGER' | 'NUMERIC' | 'VARCHAR' | 'TIMESTAMP' | 'DATE' | 'BOOLEAN';
  isPrimaryKey?: boolean;
  references?: { table: string; column: string }; // Explicit FK pattern
  generatorKind: 'faker_name' | 'faker_city' | 'code_prefix' | 'int_range' | 'float_range' | 'weighted_enum' | 'date_recent' | 'date_after' | 'boolean_prob';
  params?: {
    prefix?: string;
    min?: number;
    max?: number;
    decimals?: number;
    afterColumn?: string;
    minOffsetHours?: number;
    maxOffsetHours?: number;
    choices?: WorldColumnDistribution[];
    trueProb?: number;
  };
}

export interface DataWorldEntity {
  tableName: string;
  aliases: string[];
  columns: WorldColumnSpec[];
}

export interface DataWorldDefinition {
  id: string;                 // 'auto' | 'hospital' | 'space-station' | 'fantasy-rpg' | 'airline' | 'university' | 'ecommerce' | custom UUID
  name: string;
  description: string;
  isBuiltin: boolean;
  seedOffset: number;
  entities: DataWorldEntity[];
  starterQueries: string[];
}
```

---

## 6. File-by-File Change List

| File Path | Action | Purpose |
|---|---|---|
| `src/engine/worlds/types.ts` | Create | Safe declarative `DataWorldDefinition`, `WorldColumnSpec`, and validation guard (`validateWorldJson`) |
| `src/engine/worlds/builtinWorlds.ts` | Create | 6 rich worlds (`Hospital`, `Space Station`, `Fantasy RPG`, `Airline`, `University`, `E-Commerce`) with FK patterns, weighted distributions & ordered date constraints |
| `src/engine/worlds/worldRegistry.ts` | Create | World lookup, active world resolution, custom world `localStorage` persistence, and safe declarative generator compiler (no `eval`) |
| `src/engine/omni_domain_classifier.ts` & `generator.ts` | Modify | Resolve active world entities first; enforce `date_after` ordering & weighted distributions safely |
| `src/engine/worker/protocol.ts`, `sql.worker.ts`, `SQLWorkerClient.ts` | Modify | Add `SET_ACTIVE_WORLD` & `LOAD_WORLD_STARTER` RPCs so changing World updates active worker session cleanly |
| `src/components/IDE/WorldPickerModal.tsx` | Create | World gallery picker (6 themes styled), **Seed** input control, **"Materialize World Tables"**, and **Custom World JSON Import/Export** |
| `src/components/IDE/Toolbar.tsx` & `src/components/Mobile/PocketSQLChat.tsx` | Modify | Compact active-world pill/chip opening World Picker cleanly on Desktop & Mobile |
| `src/tests/engine/themed_worlds.test.ts` | Create | FK integrity, ordered dates, determinism under fixed seed, custom JSON validation/rejection, `500`-row benchmark (`< 250ms`) |

---

## 7. Phased Roadmap

### Phase 1 — Declarative World Schema & Built-In Worlds
- **Goal:** Define safe JSON schema and implement all 6 curated relational worlds with real FKs and chronological constraints.
- **Tasks:** Author `worlds/types.ts` + strict JSON validator -> build `builtinWorlds.ts` (`Hospital`, `Space Station`, `Fantasy RPG`, `Airline`, `University`, `E-Commerce`) -> implement weighted enum & `date_after` constraint evaluators in `worldRegistry.ts`.
- **Dependencies:** `omni_domain_classifier.ts`, `generator.ts`.
- **Estimated Effort:** ~2.5 days.
- **Deliverable:** Deterministic multi-table world generator engine.
- **Definition of Done:** `500`-row multi-table synthesis runs in `< 250ms`; zero orphan FKs; all temporal constraints verified (`end >= start`).

### Phase 2 — Engine & Worker Pipeline Integration
- **Goal:** Bias `SQLExecutor` + Web Worker catalog toward the active World while falling back cleanly for unmapped tables.
- **Tasks:** Propagate `activeWorldId` + optional user seed into `SQLExecutor` & `sql.worker.ts` -> support `"Materialize Starter Schema"` (pre-creates linked world tables for immediate ERD exploration).
- **Dependencies:** Phase 1 + `SQLWorkerClient.ts`.
- **Estimated Effort:** ~1.5 days.
- **Deliverable:** Live world switching in Web Worker without losing dialect or custom tables.
- **Definition of Done:** Querying ambiguous table `pods` generates marine/space pods depending on whether active World is `Auto` vs `Space Station`.

### Phase 3 — World Picker UI & Custom Worlds Authoring
- **Goal:** Let users pick/seed Worlds and upload/edit custom JSON worlds cleanly on Desktop & Mobile.
- **Tasks:** Build `WorldPickerModal.tsx` with preview cards & starter query buttons -> add JSON Custom World form/validator -> wire toolbar badge & mobile quick-menu trigger -> update `ERDViewer` refresh.
- **Dependencies:** Phase 2.
- **Estimated Effort:** ~2 days.
- **Deliverable:** Full interactive World UI across all 6 themes.
- **Definition of Done:** Invalid custom JSON displays explicit field errors; valid custom world materializes queryable tables immediately.

---

## 8. Testing Strategy
- **Vitest (`src/tests/engine/themed_worlds.test.ts`):**
  - Determinism: fixed seed generates exact same SHA/JSON rows across resets.
  - Constraint invariants across all 6 worlds: `0` orphan FKs (`patients -> appointments`), positive prices/amounts, `discharge_at >= admitted_at`.
  - Unmatched table fallback preserves `resolveOmniDomainSchema()` behavior.
  - Benchmark: `500` rows × 4 connected tables `< 250ms`.
- **Playwright E2E:** Switch World -> `Fantasy RPG` -> click **Materialize World** -> verify `guilds` / `quests` / `loot_drops` appear in Schema Tree & `SELECT` returns themed RPG rows.
- **Regression Gate:** `npm run typecheck && npm run lint && npm test`.

---

## 9. Performance, Security & Privacy Considerations
- **No Code Execution in Custom Worlds:** Custom World JSON specifies only declarative generator enum keys (`int_range`, `weighted_enum`, `date_after`) — NEVER raw JavaScript strings or `new Function()`.
- **Offline Storage:** Custom worlds stored in `localStorage` (`exnihilo_custom_worlds_v1`, max `500 kB`).

---

## 10. Accessibility & Theme Compatibility
- World cards in `WorldPickerModal.tsx` use crisp custom vector `ExIcons` badges (replacing generic OS emojis), full keyboard radio-group selection, and contrast-checked CSS tokens across all **6 themes**.

---

## 11. Risks, Unknowns & Fallback Options
- **Risk:** Switching Worlds while user already queried an inferred table with the same name (`users` in Shop vs `users` in Hospital) creates confusion. **Mitigation:** Prompt cleanly with `"Reset inferred session tables for new World?"` checkbox (default checked, preserving explicit user-created/imported tables!).

---

## 12. Rollout Plan
- Feature flag: `exnihilo_ff_data_worlds` (default `true`).
- Docs update: Add **Themed Data Worlds & Custom JSON Packs** to `FEATURE_CHECKLIST.md` & `README.md`.
- Changelog entry: `v2.2.0 — Selectable Themed Data Worlds, Custom JSON Worlds & Seeded Constraints`.

---

## 13. Final Implementation Checklist
- [ ] Create `src/engine/worlds/types.ts`, `builtinWorlds.ts`, `worldRegistry.ts`
- [ ] Enforce weighted distributions & `date_after` / positive value constraints
- [ ] Wire `activeWorldId` + custom seed into `SQLExecutor`, `omni_domain_classifier.ts`, and Web Worker
- [ ] Build `WorldPickerModal.tsx` with Custom JSON validator across 6 themes
- [ ] Write coherence, determinism, custom-world, and `500`-row perf tests

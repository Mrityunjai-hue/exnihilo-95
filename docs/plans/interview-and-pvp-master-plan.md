# ExNihilo 95 — Mock Interview Mode & Friend PvP Arena Plan (Red-Teamed)

> **Audited PC-Only Product & Architecture Blueprint (No Code Edits Yet)**  
> Covers exclusively **PC Timed Mock Interviews** and **PC Custom Friend PvP** across all **6 desktop visual themes** (`< 1024px` mobile Pocket SQL stays clean and untouched).

---

## 1. Critical Audit Findings Discovered During Inspection

1. **48 Placeholder Challenges Excluded (`#3001–#3048`):** Inspecting `shard_easy.ts` (24) and `shard_medium.ts` (24) showed `#3001–#3048` only state generic *"calculate metric aggregate #1"* descriptions while hiding filter conditions inside Hints. Competitive Interview & PvP randomizers pull **strictly from the 83 verified real LeetCode/HackerRank challenges (`id < 3000`)** so 100% of questions are solvable cleanly.
2. **DML Prompt Grading Fixed (`#196`, `#627`):** `challengeEvaluator.ts` currently returns empty-set failures if a student writes `DELETE` or `UPDATE` literally matching `#196` (*Delete Duplicate Emails*) or `#627` (*Swap Salary*). Upgrading the evaluator to handle DML state verification cleanly prevents unfair failures.
3. **Zero `Expert` Rows in `CHALLENGE_INDEX`:** High-tier requests spill cleanly to `Hard` without failing presets.
4. **Desktop Discovery Added:** Exposes a clean **`Challenge · PvP`** entry trigger in the IDE toolbar alongside Desktop icons so users actually discover Mock Interviews and Friend PvP right away.

---

## 2. Architecture Strategy & Non-Repeating Randomizer

```mermaid
flowchart TB
  Entry["IDE Toolbar Badge · Desktop Icon · ?pvp= Invite Link"] --> Arena["Spacious 4-Tab PC Arena (Practice | Interview | PvP | Stats)"]
  Arena --> Picker["Shuffle-Bag Randomizer (83 Verified Real Qs · Last-40 Exclusion)"]
  Arena --> Card["Column-Info & Output Contract Extractor (Zero Row Bloat)"]
  Arena --> Judge["Isolated sql.js 3.49.1 Evaluator (Dialect Transpiler + DML Support)"]
  Arena --> Sync["WebRTC Star P2P (2-6 Friends) + Rival Bot + Ghost Link (?ghost=)"]
```

- **Truly Random & Non-Repeating:** Sliding `Last-40` history exclusion across Practice/Interviews/Rematches + fresh match seeds that explicitly lock out all IDs from the current session on **Rematch** + domain stratification across distinct SQL categories.

---

## 3. Part 1 — Timed Mock Interview Mode

- **Tracks:** *Fast SQL Screen (25m)*, *Senior Engineer (40m)*, *Company Focus (45m)*, and *Custom Drill (15–90m)* with **Strict Mode**.
- **Uncluttered Workspace:** Problem browsers stay tucked away; round stepper (`R1 ✓`, `R2 ●`, `R3 ⚑`), penalty-free **Test Query** vs official **Submit Answer**, and tab-refresh clock recovery (`end time - now`).
- **Debrief & Retention Loop:** Weighted grading (`70%` correctness, `15%` precision, `15%` pacing) -> **Strong Hire / Hire / Lean / Keep Practicing**, progression trend line, SVG Topic Radar, **1-Click "Drill Weakest Topic"**, JSON backup Export/Import, and browser-generated Canvas PNG Scorecard.

---

## 4. Part 2 — Custom Friend PvP Mode (`2–6` Players on PC)

- **Custom Identities:** Every player chooses a custom display name (`<= 24` sanitized chars) and one of **8 custom vector avatars** + frame accent (zero raw emojis).
- **Breathable 3-Band Match Screen:**
  1. **Band 1 (Top All-Player Scoreboard):** Single clean row showing every player's **Avatar**, **Choice Name**, **Live Score**, and **Round Dots** beside the synced clock & round counter.
  2. **Band 2 (Question & Column Info Card):** Shows Scenario Prompt, exact **Table/Column Names, SQL Types & PK/FK Keys**, inline format hints ONLY for ambiguous enum casing (e.g. `sex: "m", "f"`), and **Required Output Column Contract** — without giant sample table dumps!
  3. **Band 3 (Code & Submit Console):** Tall CodeMirror 6 SQL editor, free **Test Query** (highlights column mismatches cleanly), **Submit Answer (`Ctrl+Enter`, 1.5s fail cooldown)**, and live grade feedback.
- **No Empty-Room Bounce:** Features **1-Click Quick Play vs Rival Bot** (*Junior / Senior / Speedrunner*) + async **`?ghost=` Challenge Links** right alongside friend invites.
- **3-2-1 Countdown WASM Warmup:** Preloads `sql.js` during the 3-2-1 countdown so Round 1 grades in `< 15ms`.
- **Zero-Server Sync (`WebRTC Star`):** Host PC acts as Referee across `2–6` friends via **Zero-Server Compressed Invite/Reply Links** (1v1 friendly) OR optional free **Upstash Redis 3-Message Signaling** (`/api/pvp/signal` for 1-click `EX-842` group rooms), plus `BroadcastChannel` for same-PC multi-tab sync.
- **Post-Match Showdown:** Final podium, **Side-by-Side All-Player Winning SQL + Runtime Compare** (SQL stays masked during live play), **1-Click Rematch (Non-Repeating Qs)**, and PNG Match Card.

---

## 5. Red-Team Downsides & Explicit Mitigations

| Risk / Downside | Mitigation Locked In |
|---|---|
| Vague `#3001–#3048` placeholders | Excluded cleanly from Interview & PvP pools (`83` verified problems only). |
| `#196` / `#627` DML wording vs `SELECT` | Evaluator grades DML state changes (`UPDATE`/`DELETE`) & `SELECT` cleanly. |
| Host disconnects mid-game | Peers checkpoint continuously & drop cleanly to local finish + Ghost export after `15s` drop. |
| Strict Enterprise NAT (~10–15%) | 4s Lobby NAT self-check surfaces warning & offers instant Ghost Link / Optional Relay fallback. |
| Manual Reply friction on 3–6 players | Guide users toward free 3-message Upstash relay for group rooms; keep Offer/Reply great for 1v1 serverless. |
| Client DevTools cheating ceiling | Framed clearly as trust-based practice/friend battles; hides UI hints/solutions + 1.5s retry throttle + optional `[External Paste]` indicator. |
| Tab-switch clock drift & SQLite division quirks | Real deadline timestamps (`deadlineEpochMs - Date.now()`) + pre-execution dialect transpiler + inline SQLite division note. |

---

## 6. Phased Implementation Roadmap

1. **Phase 1 — Verified Pool, DML Evaluator Fix, Randomizer & Stats `v2`:** Curate `83`-problem filter, fix DML/dialect evaluation in `challengeEvaluator.ts`, build Shuffle-Bag (`Last-40` + Rematch exclusion), `v1->v2` stats store, hiring math, and PNG Scorecard.
2. **Phase 2 — Spacious PC Interview Workspace & Stats Radar:** Build Setup cards, uncluttered Round Workspace (`12px–16px` padding), Strict Mode, Hiring Debrief + Drill Weakest Domain, SVG Radar across 6 themes, and IDE toolbar badge.
3. **Phase 3 — WebRTC Star Engine, Identities & Column Schema Extractor:** Build Name/Avatar store (`8` avatars), Column/Format Card builder, Invite/Reply & Ghost codecs, Star P2P engine + Rival Bot + optional `/api/pvp/signal`.
4. **Phase 4 — Band 1/2/3 PvP Match Screen, Showdown & E2E Tests:** Build Lobby, Top All-Player Scoreboard -> Question & Columns Card -> Code & Submit + WASM warmup, All-Player SQL Showdown, desktop `?pvp=` auto-launch (`< 1024px` polite PC notice), and Vitest + Playwright verification.

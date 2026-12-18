# Implementation Plan: Query Battle Mode & Daily Challenge ("SQL of the Day")

> **Status:** Unbuilt (`0%`) — Builds cleanly on `ChallengeWindow.tsx`, `challengeEvaluator.ts`, and `src/data/challenges/`.  
> **Target File:** `docs/plans/query-battle-and-daily-challenge.md`  
> **DO NOT WRITE CODE YET.**

---

## 1. Goal, User Stories & Measurable Success Criteria

### Goal
Add two competitive, replayable SQL practice modes inside ExNihilo 95's Challenge Arena:
1. **SQL of the Day:** A deterministic, zero-backend daily challenge paired with a persistent local streak counter and grace-day visibility.
2. **Query Battle Mode:** A timed 1v1 (same-problem) head-to-head race scored by correctness and solve speed, supporting local multi-tab/LAN peer-to-peer WebRTC without requiring a dedicated always-on game server (with an optional stateless signaling/relay upgrade path).

### User Stories
- As a daily learner, I open ExNihilo 95 and see today's identical **SQL of the Day** puzzle (matching what my friends see on the same calendar date), solve it, and watch my streak increment.
- As a peer learner, I click **Challenge -> Query Battle**, generate a 6-character room code (`EX-7K2M`), share a join link with a friend, ready up, and race on the same SQL problem with live progress status (`Writing...`, `Submitted`, `ACCEPTED in 42s`).
- As a player who refreshes mid-match or loses connection momentarily, I can rejoin the active match room without corrupting my score or locking the UI.

### Measurable Success Criteria
1. **Determinism:** Given the same YYYY-MM-DD UTC date string and challenge index length, `selectDailyChallengeId()` returns the exact same challenge ID across any browser/device (`100%` match in Vitest).
2. **Streak Integrity:** Completing SQL of the Day once increments `currentStreak` cleanly; submitting twice on the same UTC date is idempotent (`streak` does not double-count).
3. **Zero-Backend Fallback Latency:** Local `BroadcastChannel` battles (same browser / demo mode / AI ghost bot) connect in `< 50ms`; WebRTC DataChannel connections over public STUN negotiate in `< 4s` on standard networks.
4. **Zero Regressions:** All `50` Vitest files (`351` tests) remain green.

---

## 2. Assumptions & Unverified Items

- **Verified:** Challenge metadata resides in `src/data/challenges/index.ts` (`CHALLENGE_INDEX`, `ChallengeMetadata`) and shards load asynchronously via `loadChallengeById()`.
- **Verified:** Grading runs completely in-browser via `evaluateChallengeSubmission()` in `src/utils/challengeEvaluator.ts` returning `{ isCorrect, status, runtimeMs, mismatches }`.
- **Assumed:** For cross-network WebRTC connections, Vercel serverless functions alone cannot hold long-lived WebSocket rooms; therefore cross-device signaling requires either a lightweight ephemeral signaling API (e.g. Cloudflare/Supabase Realtime or a tiny SDP paste fallback / polling mailbox) or opting into serverless signaling KV.

---

## 3. Current-State Analysis

| Existing Module | Current Role | Reused / Modified |
|---|---|---|
| `src/components/Win95/ChallengeWindow.tsx` | Single-player 126+ puzzle browser, editor, hints & evaluator UI | Extended with **Daily Challenge** banner tab and **Battle Arena** modal/pane |
| `src/utils/challengeEvaluator.ts` | Client WASM `sql.js` grading (`evaluateChallengeSubmission`) + mismatch diffing | Reused verbatim by both Daily & Battle submissions |
| `src/data/challenges/index.ts` | Lightweight metadata index (`CHALLENGE_INDEX`) | Reused for deterministic date-seeded daily challenge picking & battle matching |
| `src/components/IDE/QueryEditor.tsx` | CodeMirror 6 SQL editor | Reused inside Battle split-screen editor |
| `src/hooks/useTheme.ts` & `src/styles/themes.css` | All 6 active UI themes (`macos-glass`, `win95-classic`, `win7-aero`, `win95-noir`, `winxp-luna`, `win2000`) | Inherited automatically via semantic tokens & `.win95-*` / `isMac` styles |

---

## 4. Architecture & Design Decisions

### 4.1 Daily Challenge Selection (Zero Server)
- **Algorithm:** Hash the UTC calendar date string (`YYYY-MM-DD`) via FNV-1a 32-bit hash modulo `CHALLENGE_INDEX.length`, skipping `Expert`-only IDs on Mondays or cycling difficulty smoothly across weekdays (deterministic per date).
- **Alternative Considered:** Fetching a `/api/daily-challenge` endpoint -> **Rejected:** violates offline-first invariant and requires centralized state synchronization when zero-config deterministic math solves it identically everywhere.

### 4.2 Query Battle Transport Options

| Option | Pros | Cons | Recommendation |
|---|---|---|---|
| **A. WebRTC DataChannel + Copy/Paste or Lightweight SDP Signaling + `BroadcastChannel` local/demo** | Truly zero persistent server, lowest latency P2P, works offline via `BroadcastChannel` & Ghost Bot | Strict symmetric NATs (~10% corporate networks) fail without TURN; needs signaling exchange | **Recommended Default (Phase 2)** |
| **B. Supabase Realtime Broadcast (Free Tier)** | Instant 6-char room code without NAT/SDP issues; optional hosted leaderboard | Introduces external vendor key/config | **Recommended Optional Upgrade** behind feature flag |
| **C. Custom Vercel WebSockets** | N/A | Unsupported natively on Vercel Serverless Functions | **Rejected** |

### 4.3 Realistic Client-Side Anti-Cheat Bounds
Because SQL execution runs client-side in WASM, determined users with DevTools can inspect `solutionSql`. Realistic guardrails:
1. Do not import `solutionSql` or unlock the "Reveal Solution" button until the Battle state is `FINISHED` or player forfeits.
2. Disable pasting from `solutionSql` cache keys and track monotonic wall-clock elapsed duration from synchronized `battleStartedAt` plus periodic heartbeat validation.
3. Frame **Query Battle** honestly as a **Friendly Practice Race & Ghost Speedrun** unless paired with a future backend judge.

---

## 5. Data Models, TypeScript Interfaces & State Shape

```typescript
export interface DailyProgressState {
  currentStreak: number;
  bestStreak: number;
  lastCompletedUtcDate: string | null; // "YYYY-MM-DD"
  historyDates: string[];             // recent solved UTC dates
}

export type BattleTransportMode = 'local-bot' | 'broadcast-tab' | 'webrtc-p2p' | 'supabase-realtime';
export type BattlePhase = 'lobby' | 'countdown' | 'racing' | 'finished';

export interface BattleParticipant {
  peerId: string;
  displayName: string;
  isHost: boolean;
  ready: boolean;
  status: 'idle' | 'writing' | 'submitted_wrong' | 'solved' | 'disconnected';
  attempts: number;
  solveTimeMs: number | null;
  score: number;
}

export interface BattleMatchState {
  roomCode: string;
  transport: BattleTransportMode;
  phase: BattlePhase;
  challengeId: number;
  timeLimitSec: number;
  startedAtEpochMs: number | null;
  participants: [BattleParticipant, BattleParticipant?];
  winnerPeerId: string | null;
}
```

### Battle Scoring Formula
- Base completion points: `1000` (if `evaluation.status === 'ACCEPTED'`), `0` otherwise.
- Speed bonus: `Math.max(0, Math.round((timeLimitMs - solveTimeMs) / 1000) * 5)`
- Wrong submission penalty: `-50` per wrong submission (floor `300` points for accepted).
- Tiebreaker: Earliest `solveTimeMs`, then fewest `attempts`, else declared **Draw**.

---

## 6. File-by-File Change List

| File Path | Action | Purpose |
|---|---|---|
| `src/utils/dailyChallenge.ts` | Create | Deterministic UTC date hash picker, `DailyProgressState` loader/updater, streak continuity checks |
| `src/utils/battleTransport.ts` | Create | Transport abstraction supporting `BroadcastChannel`, simulated timed AI/Ghost opponent (`local-bot`), WebRTC DataChannel, and optional Realtime plugin |
| `src/utils/battleScoring.ts` | Create | Pure score calculation, tie resolution, and rematch challenge selector |
| `src/components/Win95/DailyChallengeBanner.tsx` | Create | Compact retro card inside Challenge Arena showing today's date, difficulty, live countdown to midnight UTC, and streak flame counter |
| `src/components/Win95/QueryBattleArena.tsx` | Create | Lobby (Create Room / Join Code / Race Bot), synchronized 3-2-1 countdown, opponent status HUD, result scoreboard, Rematch CTA |
| `src/components/Win95/ChallengeWindow.tsx` | Modify | Integrate **SQL of the Day** tab/banner and **Query Battle** mode switcher; suppress `Show Solution` during active match |
| `src/tests/engine/daily_and_battle.test.ts` | Create | Determinism, streak rollover/timezone, scoring ties, disconnect state recovery, and `BroadcastChannel` mocked race tests |

---

## 7. Phased Roadmap

### Phase 1 — SQL of the Day & Streak Engine
- **Goal:** Deterministic daily challenge + local streak persistence.
- **Tasks:** Implement `src/utils/dailyChallenge.ts` -> build `DailyChallengeBanner.tsx` -> wire into `ChallengeWindow.tsx` -> write unit tests for leap days, midnight rollover, and repeat solves.
- **Dependencies:** Existing `CHALLENGE_INDEX` & `evaluateChallengeSubmission()`.
- **Estimated Effort:** ~1 day.
- **Deliverable:** Working Daily Challenge card with persistent streak counter in `localStorage`.
- **Definition of Done:** Same challenge ID across repeated calls for identical UTC date; streak increments strictly once per day; misses reset `currentStreak` while keeping `bestStreak`.

### Phase 2 — Local & Ghost Bot Battle Engine
- **Goal:** Complete match lifecycle, scoring, and 1v1 Ghost/Bot & `BroadcastChannel` two-tab battles (100% offline capable).
- **Tasks:** Implement `battleScoring.ts` & `battleTransport.ts` (`local-bot` + `broadcast-tab`) -> build `QueryBattleArena.tsx` -> enforce anti-cheat UI locks (`solutionSql` hidden until `finished`).
- **Dependencies:** Phase 1 + `ChallengeWindow.tsx` host state.
- **Estimated Effort:** ~2 days.
- **Deliverable:** Playable 1v1 SQL race in two browser windows or solo vs calibrated Ghost Bot.
- **Definition of Done:** Countdown syncs, timer accuracy <=150ms skew, wrong attempts show mismatch diff and `-50` penalty, winner & tie states resolve deterministically.

### Phase 3 — WebRTC P2P Room Sync & Optional Realtime Relay
- **Goal:** Cross-device peer races using room codes and graceful disconnect recovery.
- **Tasks:** Add WebRTC `RTCPeerConnection` DataChannel adapter to `battleTransport.ts` -> add heartbeat ping & 15s reconnect grace window -> persist active match snapshot to `sessionStorage` for refresh recovery -> document optional Supabase Realtime env flag.
- **Dependencies:** Phase 2.
- **Estimated Effort:** ~2 days.
- **Deliverable:** Cross-machine room-code battle over P2P with reconnect handling.
- **Definition of Done:** Disconnect marks opponent `disconnected` instead of freezing; refresh resumes active timer & SQL draft cleanly.

---

## 8. Testing Strategy

- **Vitest (`src/tests/engine/daily_and_battle.test.ts`):**
  - `selectDailyChallengeId('2026-12-15')` invariance across 100 calls + distinct consecutive-day distribution.
  - Streak transition cases: consecutive UTC days (`streak + 1`), same-day double solve (no-op), skipped day (`currentStreak = 1`, `bestStreak` preserved).
  - Battle scoring ties, exact simultaneous finish (`Math.abs(a - b) < 50ms`), disconnect/forfeit, and empty-result edge cases.
- **Playwright E2E (`e2e/battle-and-daily.spec.ts`):**
  - Open Challenge Arena -> solve SQL of the Day -> reload -> confirm streak persists `1`.
  - Launch Ghost Bot Battle -> run failing SQL (verify attempt increment) -> run canonical SQL (verify winner modal).
- **Regression Gate:** Re-run full `npm test` (`50` files / `351` tests) + `npm run typecheck` + `npm run build`.

---

## 9. Performance, Security & Privacy Considerations
- **Zero Data Leakage:** Daily progress and battle stats remain in `localStorage` / `sessionStorage`. P2P battle messages exchange only challenge ID, peer handle, attempt counts, and elapsed ms (never user SQL until after match end if opted in).
- **Offline First:** Daily Challenge and Ghost/Broadcast battles require zero network calls.
- **XSS Safety:** Opponent display names are plain text strings rendered through React text nodes (never `dangerouslySetInnerHTML`).

---

## 10. Accessibility & Theme Compatibility
- All new UI panels (`DailyChallengeBanner`, `QueryBattleArena`) use CSS variables (`--w95-gray`, `--w95-sunken-bg`, `--w95-text-color`) + `[data-theme="macos-glass"]` tokens across all **6 themes**.
- Battle countdown and opponent status updates announce politely via `aria-live="polite"`.
- Keyboard users can Tab across Ready / Run / Forfeit buttons (`Enter` / `Ctrl+Enter` submits SQL).

---

## 11. Risks, Unknowns & Fallback Options
- **Risk:** Symmetric corporate NATs block WebRTC DataChannel. **Fallback:** Automatic banner offering single-click switch to `Ghost Bot` or copyable invite/relay if configured.
- **Risk:** Clock skew between two clients shifts perceived finish time. **Mitigation:** Each client reports elapsed `solveTimeMs = performance.now() - localStartPerfMs` measured locally from synced start trigger rather than raw wall-clock difference.

---

## 12. Rollout Plan
- Feature flag: `exnihilo_ff_battle_arena` in `localStorage` / config (default `true` for Daily Challenge, opt-in beta badge on P2P Battle).
- Docs update: Mark `SQL of the Day` & `Query Battle Mode` in `FEATURE_CHECKLIST.md` and `README.md`.
- Changelog entry: `v2.2.0 — Added Deterministic SQL of the Day Streaks & Query Battle Arena`.

---

## 13. Final Implementation Checklist
- [ ] Create `src/utils/dailyChallenge.ts` with UTC FNV-1a picker & streak reducer
- [ ] Create `src/utils/battleScoring.ts` and `src/utils/battleTransport.ts`
- [ ] Build `DailyChallengeBanner.tsx` and `QueryBattleArena.tsx` styled across all 6 themes
- [ ] Wire into `ChallengeWindow.tsx` with `solutionSql` locked during live matches
- [ ] Add `sessionStorage` reconnect snapshot on page refresh
- [ ] Write Vitest unit tests + Playwright E2E spec
- [ ] Run `npm run typecheck && npm run lint && npm test && npm run build`

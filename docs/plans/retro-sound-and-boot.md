# Implementation Plan: Retro Sound & Boot Experience

> **Status:** Partial (`~55%`) — `BootAnimation.tsx`, `ShutDownDialog.tsx`, `useMessageAudio.ts`, and `useDetectiveAudio.ts` exist, but there is no unified UI sound bus, master volume control in Settings, distinct per-theme sound packs (`winxp-luna`, `win2000`, `win7-aero`, `win95-noir`), skip-boot-after-first-visit toggle, or `prefers-reduced-motion` boot bypass.  
> **Target File:** `docs/plans/retro-sound-and-boot.md`  
> **DO NOT WRITE CODE YET.**

---

## 1. Goal, User Stories & Measurable Success Criteria

### Goal
Unify ExNihilo 95's scattered Web Audio synthesizers into a copyright-safe, zero-asset **Sound Event Bus** with persistent master mute/volume settings, distinct **per-theme acoustic signatures** across all 6 themes, a **skip-boot-after-first-visit** preference + instant `prefers-reduced-motion` compliance, and polished click/error/success feedback across Desktop, Toolbar, Query Editor, and Shut Down workflows.

### User Stories
- As a returning developer, after seeing the BIOS POST & Boot screen once, ExNihilo loads straight into the IDE (`< 100ms`), while still letting me replay the full boot animation anytime from **Start -> Shut Down -> Restart**.
- As an audio-sensitive or screen-reader user (`prefers-reduced-motion: reduce`), the animated boot sequence and CRT flicker respect my OS preferences automatically, and I can mute or adjust volume cleanly inside **Options & Control Panel**.
- As a theme enthusiast switching between Win95 Classic, WinXP Luna, Win2000, Win7 Aero, Win95 Noir, and Nihilo Glass, each OS skin plays its authentic synthesized chord and UI micro-sounds.

### Measurable Success Criteria
1. **Zero Copyright & Bundle Bloat:** `100%` Web Audio API procedural synthesis (`0 kB` MP3/WAV binary asset downloads; first-paint TTI untouched via lazy AudioContext init).
2. **Per-Theme Distinctness:** All `6` `ThemeId` presets map cleanly to distinct chord voicing/envelope profiles (`win95-classic`, `macos-glass`, `winxp-luna`, `win2000`, `win7-aero`, `win95-noir`).
3. **Autoplay Compliance:** Calling `soundBus.emit(...)` before a user gesture never throws uncaught `DOMException` errors; AudioContext resumes lazily on first click/keydown.
4. **Zero Regressions:** All `50` Vitest files (`351` tests) remain green.

---

## 2. Assumptions & Unverified Items

- **Verified:** `BootAnimation.tsx` already implements DOS BIOS POST -> splash marquee + `playMacStartupSound` and `playRetroStartupSound` via Web Audio API, plus click/keypress skip.
- **Verified:** `useMessageAudio.ts` uses `exnihilo_pocket_sql_muted` and `ctx.currentTime` hardware collision scheduling.
- **Verified:** `ShutDownDialog.tsx` supports `restart`, `clear`, and `closeAll`, rendered via `Desktop.tsx`.

---

## 3. Current-State Analysis

| Existing Module | Current Role | Reused / Modified |
|---|---|---|
| `src/components/Win95/BootAnimation.tsx` | Always plays BIOS POST + Splash on mount; only differentiates `macos-glass` vs retro | Modified to check skip-boot flag + `prefers-reduced-motion`, trigger theme pack via `soundBus` |
| `src/hooks/useMessageAudio.ts` | Mobile chat swoosh/chime synthesizer with `exnihilo_pocket_sql_muted` | Reused/delegated to shared `soundBus` master mute + volume scalar |
| `src/hooks/useDetectiveAudio.ts` | Noir Case Files procedural audio | Connected to shared master mute/volume store |
| `src/components/Win95/SettingsDialog.tsx` | General / Display & Themes / Engine / About tabs | Modified to add **Audio & Startup** settings (Mute, Volume slider, Skip Boot after first visit) |
| `src/components/Win95/Desktop.tsx` | Controls `showBoot` state and `ShutDownDialog` callbacks | Modified to skip boot automatically on repeat visits unless triggered via Restart |

---

## 4. Architecture & Design Decisions

### 4.1 Copyright-Safe Audio Sourcing: Procedural Web Audio Synthesis vs CC0 Files
- **Chosen Architecture: Pure Web Audio API Sound Synthesizer + Event Bus (`soundBus.ts`)**
  - Original synthesized waveforms (`sine`, `triangle`, `square` low-pass filtered clicks, warm polyphonic startup chords) completely avoid Microsoft/Apple trademark/recording copyrights, require zero network fetches offline, and add `< 4 kB` TypeScript!
- **Alternative Considered:** Downloading/bundling `.wav` / `.mp3` retro samples -> **Rejected:** licensing ambiguity on iconic OS sounds + slows initial cache/PWA precache manifest.

### 4.2 Decoupled Event Bus Architecture
- Event types: `'boot:startup' | 'boot:shutdown' | 'ui:click' | 'ui:window-open' | 'sql:success' | 'sql:error' | 'challenge:accepted'`.
- Components (`Toolbar.tsx`, `ErrorDialog.tsx`, `ChallengeWindow.tsx`, `BootAnimation.tsx`, `ShutDownDialog.tsx`) emit lightweight events (`soundBus.play('sql:error')`) without holding `AudioContext` refs or prop-drilling callbacks.
- Lazy loading: Web Audio synthesis module is initialized on first `play()` *after* user gesture (so `BootAnimation` respects browser autoplay policy, resuming cleanly on first click or keypress).

---

## 5. Data Models, TypeScript Interfaces & State Shape

```typescript
export type SoundEventName =
  | 'boot:startup'
  | 'boot:shutdown'
  | 'ui:click'
  | 'ui:window-open'
  | 'sql:success'
  | 'sql:error'
  | 'challenge:accepted';

export interface SoundAndBootSettings {
  muted: boolean;
  volume: number;              // 0.0 to 1.0 (default 0.65)
  skipBootAfterFirstVisit: boolean; // default true after 1st completed boot
  hasBootedOnce: boolean;
}
```

### Per-Theme Sound Packs (Web Audio Intervals)
- `macos-glass`: Warm crystal `F# maj9` pad (`sine`) + soft marimba feedback.
- `win95-classic`: Warm analog `Eb maj7` swirl (`sine + triangle`) + crisp 90s micro-clicks.
- `winxp-luna`: Bright pentatonic upward 4-note chime (`Eb5 -> Bb5 -> Ab5 -> Eb6`) + bubble error tone.
- `win2000`: Crisp corporate brass-like major chord (`triangle` low-pass) + subtle metallic click.
- `win7-aero`: Airy glass bell harmonic arpeggio (`C5 -> G5 -> B5 -> E6`).
- `win95-noir`: Synthwave dark minor-9th drone (`sawtooth` heavily low-passed) + cyan laser chime.

---

## 6. File-by-File Change List

| File Path | Action | Purpose |
|---|---|---|
| `src/utils/soundSettings.ts` | Create | LocalStorage persistence (`exnihilo_sound_settings_v1`), migration from `exnihilo_pocket_sql_muted`, `shouldShowBoot()` helper |
| `src/utils/soundBus.ts` | Create | Singleton decoupled Sound Event Bus + lazy Web Audio synth + per-theme chord/SFX map + autoplay safe guard |
| `src/components/Win95/BootAnimation.tsx` | Modify | Read active `ThemeId` pack via `soundBus`, add BIOS `reduced-motion` instant skip/static card + bottom `"Skip future boots"` checkbox |
| `src/components/Win95/ShutDownDialog.tsx` | Modify | Play subtle `boot:shutdown` descending chord on confirm & pass `forceBoot: true` on Restart |
| `src/components/Win95/SettingsDialog.tsx` | Modify | Add **Audio & Startup** controls (Master Mute, Volume `0-100%` slider + Test button, Skip Boot toggle) |
| `src/components/Win95/Desktop.tsx` | Modify | Gate initial `showBoot` via `shouldShowBoot()` unless forced by Restart; bind `ui:window-open` / `sql:success` / `sql:error` |
| `src/hooks/useMessageAudio.ts` & `useDetectiveAudio.ts` | Modify | Respect global `soundSettings.muted` and `volume` scalar |
| `src/tests/components/sound_and_boot.test.ts` | Create | Tests for soundBus mute/volume scaling, 6-theme pack mapping, autoplay exception safety, first-visit boot gating |

---

## 7. Phased Roadmap

### Phase 1 — Sound Settings Store & Decoupled Event Bus
- **Goal:** Centralize mute/volume state and synthesize 6 theme sound packs with lazy AudioContext init.
- **Tasks:** Create `soundSettings.ts` + `soundBus.ts` -> verify migration from existing mobile mute key -> hook `useMessageAudio.ts` & `useDetectiveAudio.ts`.
- **Dependencies:** `useTheme.ts` (`ThemeId`).
- **Estimated Effort:** ~1.5 days.
- **Deliverable:** `soundBus.play(event, themeId)` safely callable anywhere.
- **Definition of Done:** 0 runtime exceptions when `window.AudioContext` is absent or suspended; volume `0` / `muted: true` performs zero audio node creation.

### Phase 2 — First-Visit Boot Gating, Reduced Motion & Settings UI
- **Goal:** Skip redundant boot delays for repeat visitors and give full Settings control.
- **Tasks:** Update `Desktop.tsx` startup gate -> enhance `BootAnimation.tsx` for `prefers-reduced-motion` + 6-theme visuals -> add **Audio & Startup** controls in `SettingsDialog.tsx` -> wire `ShutDownDialog.tsx` shutdown SFX & Restart override.
- **Dependencies:** Phase 1.
- **Estimated Effort:** ~1.5 days.
- **Deliverable:** Complete user-configurable boot & audio preferences.
- **Definition of Done:** First visit runs boot & marks `hasBootedOnce: true`; second load enters IDE immediately when `skipBootAfterFirstVisit` is enabled; Restart always plays full boot.

### Phase 3 — IDE Event Wiring & Tests
- **Goal:** Connect subtle SQL success/error/dialog cues across Studio IDE and validate in Vitest + Playwright.
- **Tasks:** Emit `sql:success` / `sql:error` in `IDEShell.tsx` + `ChallengeWindow.tsx` -> write `sound_and_boot.test.ts`.
- **Dependencies:** Phase 2.
- **Estimated Effort:** ~1 day.
- **Deliverable:** End-to-end audio-visual polish + test coverage.
- **Definition of Done:** All tests pass, zero audio overlap spikes, verified in all 6 themes.

---

## 8. Testing Strategy
- **Vitest (`src/tests/components/sound_and_boot.test.ts`):**
  - Verify all 6 `ThemeId` entries return distinct chord arrays & gain curves.
  - Mock `AudioContext` and verify `muted = true` prevents oscillator creation; verify suspended `AudioContext` catches cleanly without throwing.
  - Verify `shouldShowBoot()` returns `true` on first visit, `false` after `markBootCompleted()` when `skipBootAfterFirstVisit` is true, and `true` when `forceBoot` is passed.
- **Playwright E2E:** Toggle Mute in Settings -> trigger Restart in ShutDownDialog -> confirm boot completes cleanly -> reload -> verify boot skipped cleanly.
- **Regression Gate:** `npm run typecheck && npm run lint && npm test`.

---

## 9. Performance, Security & Privacy Considerations
- **No Blocking on Boot/Audio:** `AudioContext` is created lazily inside `soundBus.play()`, never during module import or SSR.
- **Rate Throttling:** Minimum `60ms` cooldown on `ui:click` prevents oscillator stacking if a user holds Enter.

---

## 10. Accessibility & Theme Compatibility
- Respects `window.matchMedia('(prefers-reduced-motion: reduce)')` in `BootAnimation.tsx`: switches BIOS/splash immediately or fades in `100ms` without fast scrolling marquees.
- Master mute slider uses semantic `<input type="range" aria-label="Master sound volume" min="0" max="100" />`.
- Distinct visual themes supported cleanly across all **6 themes**.

---

## 11. Risks, Unknowns & Fallback Options
- **Risk:** Chrome/Safari blocks `AudioContext` playback on automated initial load without click. **Fallback:** Queue `boot:startup` gently only if user has interacted (or trigger softer short resume chime on first click without jarring delay).

---

## 12. Rollout Plan
- Feature flag: `exnihilo_ff_sound_packs` (default `true`).
- Docs update: Update `BootAnimation` / Audio entries in `FEATURE_CHECKLIST.md` & `README.md`.
- Changelog entry: `v2.2.0 — Theme-Matched Web Audio Sound Bus & Smart Skip-Boot Preferences`.

---

## 13. Final Implementation Checklist
- [ ] Create `src/utils/soundSettings.ts` and `src/utils/soundBus.ts`
- [ ] Unify mute/volume across `useMessageAudio.ts` & `useDetectiveAudio.ts`
- [ ] Implement 6 theme sound packs + autoplay error guard
- [ ] Add `skipBootAfterFirstVisit` & `prefers-reduced-motion` handling in `BootAnimation.tsx` & `Desktop.tsx`
- [ ] Expose Audio & Startup settings inside `SettingsDialog.tsx`
- [ ] Wire `ShutDownDialog.tsx` restart + IDE execution cues and pass Vitest/Playwright suites

# Implementation Plan: PWA & Full Accessibility (WCAG AA) Pass

> **Status:** Partial (`~50%`) — PWA Serwist service worker (`src/app/sw.ts` caching `.wasm` + runtime routes), `manifest.ts`, `PWAInstallButton.tsx`, `usePWAInstall.ts`, and mobile offline pill already ship cleanly; **Accessibility** (keyboard multi-window navigation, focus trapping inside floating dialogs, ARIA roles on grids/trees/windows, High-Contrast theme, CRT/motion `prefers-reduced-motion` guard, and automated `axe` CI audit) is largely missing.  
> **Target File:** `docs/plans/pwa-and-accessibility-pass.md`  
> **DO NOT WRITE CODE YET.**

---

## 1. Goal, User Stories & Measurable Success Criteria

### Goal
Turn ExNihilo 95 into an installable offline-first desktop/mobile PWA with full **WCAG 2.1 Level AA** compliance across all **6 active themes** (plus a dedicated **High-Contrast** theme option): full keyboard-only operability of the floating Desktop window manager, modal focus trapping, proper semantic ARIA grid/tree/dialog roles, universal `prefers-reduced-motion` safety (including disabling `crt-flicker`), and automated Playwright + `@axe-core/playwright` regression checks.

### User Stories
- As a keyboard-only user or screen-reader user, I can switch open Retro Windows (`Alt+Tab` / Taskbar arrow keys), open the Start Menu with a shortcut, cycle Editor/Sidebar/Grid panes, Trap `Tab` inside modals, and press `Escape` to return focus cleanly to the button that opened the modal.
- As a user with low vision or vestibular sensitivity, I can switch to **High-Contrast Mode** in Settings and toggle CRT/Animations safely (with `prefers-reduced-motion: reduce` automatically halting `crt-flicker` and pop/scale transitions).
- As an offline mobile/desktop user who installed ExNihilo 95 via PWA, reopening the app offline loads `/sql-wasm.wasm`, fonts, and cached pages cleanly with a helpful offline status banner.

### Measurable Success Criteria
1. **Zero Critical/Serious Axe Violations:** `@axe-core/playwright` audit passes with `0` `critical` or `serious` violations across Desktop IDE (`macos-glass` & `win95-classic`), Mobile `PocketSQLChat`, Settings, Challenge Arena, and High-Contrast mode.
2. **Lighthouse Scores:** Mobile & Desktop PWA installability checks pass (`manifest`, `sw.js`, icons, offline start fallback) and Lighthouse Accessibility score >= `95`.
3. **100% Contrast Compliance:** Text/background pairs across all `6` themes + High-Contrast mode pass WCAG AA (`>= 4.5:1` body text, `>= 3:1` UI chrome).
4. **Motion Safety:** When `prefers-reduced-motion: reduce` is enabled, `.win95-crt-overlay` disables `crt-flicker` animation (`animation: none !important`) and modal/pill animations degrade gracefully.

---

## 2. Assumptions & Unverified Items

- **Verified:** PWA precaching & `.wasm` `CacheFirst` runtime rule live in `src/app/sw.ts` (`@serwist/next` 9.5.15), generating `public/sw.js` on build; `manifest.ts` & `PWAInstallButton.tsx` exist.
- **Verified:** `src/styles/crt.css` runs `@keyframes crt-flicker 0.15s infinite` (~6.7 Hz flicker!) WITHOUT a `@media (prefers-reduced-motion: reduce)` rule — photosensitive/motion-sensitive risk!
- **Verified:** `@axe-core/playwright` is NOT currently in `package.json` `devDependencies` (recommended dev-only install `~400 kB` in `devDependencies`, `0 kB` production bundle impact!).

---

## 3. Current-State Analysis

| Existing Module | Current Role | Reused / Modified |
|---|---|---|
| `src/app/sw.ts` & `src/app/manifest.ts` | Precaches Next.js build manifest + `.wasm` `CacheFirst` | Audited for offline route fallback (`/offline` or cached `/`) + versioned cache cleanup |
| `src/styles/crt.css` | Flickering CRT vignette overlay | Modified immediately to add `@media (prefers-reduced-motion: reduce)` & static scanline fallback |
| `src/components/Win95/Desktop.tsx` & `Taskbar.tsx` | Multi-window Z-index manager & taskbar launcher | Modified to add keyboard window switcher (`Alt+W` / Taskbar arrow navigation), skip-to-workspace landmark, ARIA window labels |
| `src/components/IDE/ResultsGrid.tsx` & `SchemaTree.tsx` | Virtualized results table (`24px` rows) & collapsible catalog tree | Modified to add semantic `role="grid"`, `aria-rowcount`, `aria-colcount`, `role="tree"`, `aria-expanded`, keyboard arrow focus |
| Dialogs (`SettingsDialog`, `CopilotDialog`, `ChallengeWindow`, `ShareDialog`, etc.) | Custom modal `div` overlays | Wrapped/enhanced with reusable `useFocusTrap` hook restoring focus on `Escape`/Close |
| `src/hooks/useTheme.ts` & `src/styles/themes.css` | 6 themes (`macos-glass`, `win95-classic`, `win7-aero`, `win95-noir`, `winxp-luna`, `win2000`) | Audited for AA contrast + add 7th **`high-contrast`** accessibility preset |

---

## 4. Architecture & Design Decisions

### 4.1 Zero-Runtime-Bloat Focus Trap (`useFocusTrap`)
- Implement a lightweight ~60-line React hook (`src/hooks/useFocusTrap.ts`) handling:
  - Capturing `document.activeElement` on modal mount and restoring focus on unmount.
  - Wrapping `Tab` / `Shift+Tab` inside focusable descendants (`a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])`).
  - Applying `role="dialog"`, `aria-modal="true"`, and `aria-labelledby` cleanly to window/modal containers.
- **Alternative Considered:** Installing `focus-trap-react` -> **Rejected:** unnecessary external runtime dependency for 60 lines of clean platform-native DOM code (per `AGENTS.md`).

### 4.2 High-Contrast Theme & Contrast Guardrails
- Add `'high-contrast'` (`High Contrast Accessible`) as a first-class preset in `THEME_PRESETS` (`#000000` canvas, `#ffffff` crisp foreground, `#ffff00` focus ring, `#00ffff` hyperlinks, `2px` high-visibility borders) + run automated WCAG AA luminance checks on `--w95-*` / `--mg-*` CSS tokens for all existing 6 themes (fixing muted gray `#64748b`/`#666` labels where contrast dips below `4.5:1` on silver `#c0c0c0` or slate!).

### 4.3 Service Worker Versioning & Offline Font/WASM Resilience
- Verify Next.js `serwist` precache includes `/sql-wasm.wasm`, CodeMirror styles, and self-hosted/fallback system fonts (noting classic/Mac stacks gracefully degrade offline without blocked Google Font requests hanging paint). Add explicit Offline Banner + Network Recovery prompt in `Desktop.tsx` matching Mobile's `Offline · WASM` pill!

---

## 5. Data Models, TypeScript Interfaces & State Shape

```typescript
export interface AccessibilityPreferences {
  reducedMotionOverride: 'system' | 'reduce' | 'no-preference';
  crtFlickerEnabled: boolean; // default false when system prefers-reduced-motion
  highContrastMode: boolean;
  focusRingSize: 'standard' | 'enhanced';
}
```

### Extended `ThemeId`
```typescript
export type ThemeId =
  | 'macos-glass'
  | 'win95-classic'
  | 'win7-aero'
  | 'win95-noir'
  | 'winxp-luna'
  | 'win2000'
  | 'high-contrast';
```

---

## 6. File-by-File Change List

| File Path | Action | Purpose |
|---|---|---|
| `src/hooks/useFocusTrap.ts` | Create | Focus trap + restore-focus-on-close hook (`role="dialog"`, `aria-modal="true"`) |
| `src/hooks/useAccessibility.ts` | Create | Reads `prefers-reduced-motion`, persists `AccessibilityPreferences` (`exnihilo_a11y_prefs_v1`), sets `data-reduced-motion` attribute on `<html>` |
| `src/styles/crt.css` & `src/styles/themes.css` & `src/styles/win95.css` | Modify | Stop `crt-flicker` under `prefers-reduced-motion` / `data-reduced-motion="true"`; fix muted silver/dark contrast ratios (`>= 4.5:1`); add `[data-theme="high-contrast"]` palette & universal `*:focus-visible` outline |
| `src/hooks/useTheme.ts` | Modify | Register `high-contrast` theme preset cleanly (updating theme preset tests accordingly) |
| `src/components/Win95/Desktop.tsx` & `Taskbar.tsx` | Modify | Keyboard window switching (`Alt+W` / arrow navigation on Taskbar buttons), Skip-to-IDE landmark link, Offline WASM Desktop badge |
| `src/components/IDE/ResultsGrid.tsx` & `SchemaTree.tsx` | Modify | Add ARIA `role="grid"` / `aria-rowcount` / `aria-colcount` / `aria-sort` + `role="tree"` / `role="treeitem"` / `aria-expanded` + keyboard navigation |
| `src/components/Win95/*Dialog.tsx` & `IDE/*Dialog.tsx` | Modify | Apply `useFocusTrap`, accessible button `aria-label`s for WindowControls (`Minimize`, `Maximize`, `Close`), and `<label>` associations |
| `src/app/sw.ts` & `src/components/PWA/ServiceWorkerRegistration.tsx` | Modify | Surface non-intrusive `"New version ready — Reload"` update toast when Service Worker updates + guarantee offline `/` navigation fallback |
| `package.json` & `e2e/accessibility.spec.ts` | Create / Modify | Add `@axe-core/playwright` (`devDependencies`) and run automated WCAG AA + keyboard navigation E2E checks across Desktop & Mobile |

---

## 7. Phased Roadmap

### Phase 1 — Motion Safety, Focus Traps & Semantic Controls
- **Goal:** Eliminate vestibular flicker hazard and establish reusable modal/window focus management.
- **Tasks:** Patch `crt.css` + `themes.css` `prefers-reduced-motion` rules -> implement `useFocusTrap.ts` & `useAccessibility.ts` -> add ARIA labels & keyboard activation on `WindowControls.tsx` and major dialogs (`SettingsDialog`, `CopilotDialog`, `ChallengeWindow`, `ShareDialog`, `ShutDownDialog`).
- **Dependencies:** None.
- **Estimated Effort:** ~2 days.
- **Deliverable:** Photosensitive-safe CRT toggle & keyboard-trapped modals.
- **Definition of Done:** Opening any dialog with keyboard moves focus inside, `Tab` stays inside modal, `Escape` closes and restores focus to trigger button cleanly.

### Phase 2 — Grid/Tree Screen-Reader Semantics, Desktop Keyboard Navigation & High-Contrast Theme
- **Goal:** Full keyboard navigation across Workspace panes + WCAG AA contrast across all themes + High-Contrast mode.
- **Tasks:** Audit contrast across all 6 existing themes (bump dim label hex codes `#64748b`/`#777` -> AA compliant tones) -> add `high-contrast` preset -> implement ARIA `grid` + `tree` + `Alt+W` window cycle in `Desktop.tsx`, `Taskbar.tsx`, `ResultsGrid.tsx`, `SchemaTree.tsx`.
- **Dependencies:** Phase 1.
- **Estimated Effort:** ~2.5 days.
- **Deliverable:** Screen-reader-friendly IDE & High-Contrast preset.
- **Definition of Done:** Virtualized `ResultsGrid` announces total row/column counts & header sort directions; `SchemaTree` navigates nodes via `ArrowUp`/`ArrowDown`/`Enter`.

### Phase 3 — PWA Offline Hardening & Automated Axe CI Audit
- **Goal:** Verify offline installability and add CI accessibility regression gate.
- **Tasks:** Verify offline `/` + `/sql-wasm.wasm` caching & SW update toast -> install `@axe-core/playwright` (`devDependencies`) -> write `e2e/accessibility.spec.ts` covering desktop (`3` themes including `high-contrast`) + mobile `390×844` -> wire into `.github/workflows/ci.yml` optional/E2E job.
- **Dependencies:** Phases 1 & 2.
- **Estimated Effort:** ~1.5 days.
- **Deliverable:** Zero critical/serious Axe failures in CI + verified offline reload.
- **Definition of Done:** Playwright `accessibility.spec.ts` passes cleanly; `themes.test.ts` updated and passing alongside all `50+` Vitest files.

---

## 8. Testing Strategy
- **Vitest (`src/tests/components/accessibility_and_a11y.test.ts` & updated `themes.test.ts`):**
  - Focus trap focus-cycling and restore-on-unmount unit tests.
  - Contrast ratio programmatic check helper (`contrastRatio(fg, bg) >= 4.5`) validating core tokens across all 7 themes.
  - `AccessibilityPreferences` reduced-motion override & persistence tests.
- **Playwright + Axe (`e2e/accessibility.spec.ts`):**
  - Run `new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()` on Desktop (`macos-glass`, `win95-classic`, `high-contrast`), Open Settings modal, Challenge Arena, and Mobile (`390×844`).
  - Test keyboard-only flow: `Tab` into Editor -> open Settings via Start menu keyboard -> cycle tabs with Arrow keys -> `Escape` returns focus cleanly.
- **Regression Gate:** `npm run typecheck && npm run lint && npm test && npm run build`.

---

## 9. Performance, Security & Privacy Considerations
- **Zero Production JS Bloat:** `@axe-core/playwright` stays strictly inside `devDependencies` (`0` bytes shipped to browser).
- **Offline Integrity:** `sw.ts` caches static WASM (`maxAgeSeconds: 30d`) cleanly without intercepting `/api/copilot` or `/api/validate-key` POST requests with stale data.

---

## 10. Accessibility & Theme Compatibility
- Core focus of this entire plan: targets WCAG 2.1 AA across all **6 active themes + High-Contrast mode**, covering desktop (`1280×800`) and mobile (`390×844`).

---

## 11. Risks, Unknowns & Fallback Options
- **Risk:** CodeMirror 6 internal focus handling traps `Tab` when indenting SQL (`Ctrl+M` escapes tab-focus in CM6). **Mitigation:** Document `Esc` then `Tab` (native CodeMirror `indentWithTab` toggle or accessible help tip above editor) so keyboard users never get stuck inside the SQL textarea!
- **Risk:** Switching from 6 to 7 `THEME_PRESETS` will fail any strict count assertion in `themes.test.ts`. **Mitigation:** Update `themes.test.ts` explicitly in Phase 2 when adding `high-contrast`.

---

## 12. Rollout Plan
- Feature flag: `high-contrast` visible immediately in Themes selector; reduced-motion guard always active.
- Docs update: Add WCAG AA Accessibility & Keyboard Shortcuts guide to `FEATURE_CHECKLIST.md` & `README.md`.
- Changelog entry: `v2.2.0 — WCAG 2.1 AA Accessibility Pass, High-Contrast Mode, Keyboard Window Manager & Offline PWA Polish`.

---

## 13. Final Implementation Checklist
- [ ] Add `@media (prefers-reduced-motion: reduce)` stop to `src/styles/crt.css` & `themes.css`
- [ ] Create `src/hooks/useFocusTrap.ts` and `src/hooks/useAccessibility.ts`
- [ ] Add `high-contrast` theme & audit text/background AA contrast across all themes
- [ ] Add keyboard window switching & ARIA `grid`/`tree`/`dialog` semantics across Desktop, ResultsGrid, SchemaTree & Dialogs
- [ ] Add PWA SW update prompt & verify offline `/sql-wasm.wasm` boot
- [ ] Add `@axe-core/playwright` E2E audit + Vitest contrast checks and pass full regression

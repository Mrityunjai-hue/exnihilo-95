# ExNihilo Studio Design System Kit

Every component in `src/components/Studio/` MUST follow this single token and component contract — **no raw hex codes, no `.win95-*` classes, and no one-off inline button/input/border styles**.

## 1. Visual Identity
- **Default Theme (`data-studio-theme="dark"`):** Calm Neutral Dark (`#0E0F11` canvas, `#111215` sidebar, `#1F2227` hairline borders, `#10B981` emerald primary Run action, `#38BDF8` sky info accent).
- **Light Theme (`data-studio-theme="light"`):** Clean Light Precision (`#FFFFFF` canvas, `#F6F7F9` sidebar, `#E5E7EB` hairline borders, `#111827` dark-ink primary Run action, `#0284C7` sky info accent).
- **Classic Mode Escape Hatch:** Clicking **Classic Win95 Mode** in the bottom-right footer switches `localStorage['exnihilo_shell_mode']` to `'classic'`, loading the full untouched Windows 95 / XP / 2000 / macOS nostalgia desktop.

## 2. Structural Layout Contract
| Zone | Height / Width | Rule |
| --- | --- | --- |
| Top Bar (`.ex-topbar`) | `44px` fixed | Logo + Workspace breadcrumb + Dialect pill left; `⌘K`, `Copilot`, `Run` right. **Never** add a second toolbar or File/Edit/View bar. |
| Sidebar (`.ex-sidebar`) | `240px` collapsible | Search field + `TABLES` list (hover actions only) + bottom utility links (`Visual ERD`, `Starter Worlds`, `Import CSV`). |
| Divider (`.ex-splitter`) | `1px` visual / `5px` hit area | Silent hairline drag handle. **No** text buttons (`75% / 50/50 / 75%`) on the divider. |
| Tabs (`.ex-tabs`) | `36px` | Underline tabs only (`Query 1.sql`, `+` for editor; `Data`, `Chart`, `Steps`, `Explain` for results). |
| Status Bar (`.ex-statusbar`) | `26px` | Engine dot + latency + table count left; `Light/Dark` + `Classic Win95 Mode` right. |

## 3. Typography & Spacing Scale
- **UI font:** `Inter` (`--ex-font-sans`), body `13px`, controls `12.5px`, micro-labels `10.5px` uppercase (`0.06em` tracking).
- **Code & Numbers:** `JetBrains Mono` (`--ex-font-mono`), `tabular-nums` on every numeric cell and row counter.
- **Spacing grid:** `4 / 8 / 12 / 16 / 20 / 24px`.
- **Border radii:** `5px` (`sm`), `7px` (`md` controls), `10px` (`lg` modals/popovers), `9999px` (pills).
- **Motion:** `140ms cubic-bezier(0.2, 0, 0, 1)` on hover/active/focus transitions only. No blank `opacity: 0` mount flashes.

## 4. Reusable Primitives (`src/components/Studio/ui.tsx`)
- `StudioButton` — variants: `'primary' | 'secondary' | 'ghost' | 'danger'`; sizes: `'sm' | 'md'`.
- `StudioPill` — tones: `'neutral' | 'info' | 'success' | 'danger'`.
- `StudioInput`, `StudioSelect` — hairline inputs with unified focus ring.
- `StudioTabs` — calm underline tabs.
- `StudioEmptyState` — centered icon, title, concise description, optional primary action.
- `StudioModal` — keyboard `Esc`-dismissible modal with backdrop blur.

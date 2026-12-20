# ExNihilo SQL Studio: VS Code Workbench & Extensions Marketplace Plan

**Status:** Proposal ready for review (no code changes made yet)  
**Goal:** Make ExNihilo SQL Studio feel as crisp, familiar, and customizable as VS Code or Cursor — with a built-in Extensions Store where users can browse, preview, and install themes and optional add-ons without any paid server or bloated startup.

---

## 1. The Vision

ExNihilo already has a clean modern design, a strong SQL engine, and unique modes like Challenge Arena, PvP Friends, and SQL Noir. This upgrade brings the **everyday editing feel** up to the standard developers expect from VS Code and Cursor, while giving users full control over what lives in their workspace.

Instead of shipping every extra theme and add-on permanently turned on, the app splits cleanly into:
- **A lean, ultra-fast core editor** that opens instantly with calm Dark and Light themes.
- **An in-app Extensions Marketplace** where users can install extra color themes, nostalgic retro OS packs, new data worlds, snippet libraries, export tools, and optional features on demand.

---

## 2. What Users Will Experience

### A. A True VS Code-Style Workbench

- **Flush Top Tab Strip:** Tabs sit flat along the top of the editor instead of floating like rounded pills. Each tab shows a small SQL file icon, a crisp top accent bar on the active tab, subtle dividers, a small dot when a query has unsaved edits, drag-to-reorder, pinning, middle-click to close, and a custom right-click menu (Pin, Duplicate, Rename, Split Right, Close Others, Close to the Right).
- **Consistent Column Details in Every Theme:** Expanded tables in the left sidebar show clean, subtle column type labels (such as `int`, `num`, `varchar`, `ts`, and `bool`) along with primary/foreign key markers in **both** Dark Mode and Light Mode — and automatically in every Marketplace theme.
- **Upgraded Bottom Status Bar:**
  - Left side: a compact button to toggle the sidebar, a live error/warning count you can click to jump straight to problems, and the query execution status with timing.
  - Right side: cursor line and column (`Ln X, Col Y`), spacing/encoding info (`Spaces: 2`, `UTF-8`), a clickable SQL dialect switcher that opens upward, the results panel toggle, a quick Theme & Extensions shortcut, and the Classic Win95 switch.
- **Side-by-Side Split Editor:** Users can split the workspace into two independent SQL editors side by side, drag the divider to resize them, drag or open different tabs in each pane, and run queries from either side while sharing the same database and schema. Closing the last tab in a pane smoothly collapses back to a single editor.
- **Richer Explorer Sidebar:** Instead of only showing tables, the sidebar gains collapsible sections:
  - **Tables:** live schema browser with search and type tags.
  - **Query History:** your last 50 executed queries with time, dialect, row count, search, pin, and one-click re-open.
  - **Saved Snippets:** quick access to reusable templates and saved queries.

### B. Extra VS Code & Cursor Touches

- **Unified Quick Open & Command Palette:** Pressing `Ctrl+P` searches open tabs, tables, history queries, and snippets. Typing `>` (or pressing `Ctrl+Shift+P` / `Cmd+K`) switches smoothly into commands.
- **Live Problems & Diagnostics Tab:** As you type, syntax mistakes are gently underlined in the editor and listed inside a dedicated **Problems** tab beside Data, Chart, Steps, and Explain. Clicking any issue jumps the cursor right to that line.
- **Format Document & Zoom:** One shortcut (`Shift+Alt+F`) tidies messy SQL. Users can also comfortably zoom the editor font size up or down.
- **Zen Mode:** Hide the sidebar, activity rail, results panel, and status bar for distraction-free query writing — press `Escape` twice to exit.
- **Remembered Workspace:** Open tabs, sidebar width, split layout, panel visibility, selected dialect, font size, and query history stay exactly how you left them when you return.

---

## 3. The Built-In Extensions Store & Theme Marketplace

Just like VS Code, the left activity rail gets a dedicated **Extensions** puzzle-piece icon (`Ctrl+Shift+X`). Clicking it opens a clean two-pane store:

- **Left pane:** search box, category filter (All, Themes, Tools, Learning, Data Worlds, Editor), quick tabs (**All**, **Installed**, **Themes**), and compact extension cards showing an icon or color swatch, short tagline, version, verified badge, and a clear **Install** button.
- **Main detail pane:** full overview, live interactive preview (especially for themes), a list of everything the extension adds (commands, shortcuts, panels, themes), privacy badge, and version history.

### How Themes Work in the Store

Every theme is a lightweight, safe color package — never arbitrary code — so switching feels instant and themes can even be **temporarily previewed** before you install them.

- **Always Built In (Core):**
  - Calm Neutral Dark *(default)*
  - Clean Light Precision
- **Modern Developer Theme Pack (install individually or together):**
  - Tokyo Night
  - Catppuccin Mocha (Dark) & Catppuccin Latte (Light)
  - One Dark Pro
  - GitHub Dark Default
  - Nord Arctic
  - Dracula
  - Solarized Light
  - Gruvbox Material
  - Linear Graphite
- **Retro OS Nostalgia Theme Pack:**
  - Windows 95 Classic
  - Windows XP Luna
  - Windows 2000 Corporate
  - Windows 7 Aero Glass
  - Win95 Noir
  - macOS Refractive Glass
- **Custom Theme Import:** Users can drop or upload their own theme file to install personal colors. The app checks readability and contrast automatically and warns if text looks hard to read.

### Feature Extensions & Add-Ons

Existing features stay **pre-installed** for returning users so nothing suddenly disappears — while still being completely optional to turn off or uninstall for a minimal setup.

**Pre-installed (can be toggled or removed anytime):**
- Schema Diagram (ERD)
- Challenge Arena (130+ drills, Mock Interview, PvP Friends, Stats)
- SQL Noir Case Files
- SQL Dictionary & Reference
- Starter Data Worlds & Snapshots
- AI Copilot (Bring-Your-Own-Key Gemini)
- Dialect Translator
- Step-by-Step Logical Visualizer

**New Optional Add-Ons (install from the Marketplace when wanted):**
- **Export Studio Pro:** export results as Markdown tables, SQL insert statements, JSON Lines, or styled HTML reports.
- **Expanded Data Worlds:** Space Station, Fantasy RPG, E-Commerce, and University relational datasets.
- **SQL Power Snippets Pack:** 25 curated analytics, cohort, funnel, and window-function templates.
- **Editor Power Pack:** SQL minimap toggle, bracket-pair coloring, and sticky scope headers.
- **Retro Audio & Boot Chimes:** optional nostalgic startup and interaction sounds (pairs with the existing sound plan).

If a user tries a shortcut for a feature they previously disabled, the app shows a friendly prompt with a one-click **Enable** button instead of failing silently.

---

## 4. Why This Works With Zero Server & Zero Cost

- **No paid backend required:** The Marketplace catalog, theme switching, history, diagnostics, and installed add-ons run completely inside the user's browser or desktop app.
- **Fast initial load:** Optional feature add-ons are downloaded only when a user clicks **Install**, then cached so they continue working offline afterward.
- **Safe by design:** Custom themes are limited to verified colors only — no risky third-party scripts can ever run inside the app, and nothing touches your queries or data.
- **Classic Mode stays untouched:** Anyone switching to Classic Windows 95 Mode keeps their full nostalgic desktop experience.

---

## 5. Step-by-Step Build Roadmap

1. **Stage 1 — Crisp Workbench Chrome (about 1 day)**  
   Flatten the tab strip to a flush VS Code bar with icons, accent line, and unsaved dot. Show column types evenly in Dark and Light Mode. Upgrade the bottom status bar with the sidebar toggle, encoding/indent readout, upward dialect picker, and theme shortcut.

2. **Stage 2 — Everyday Productivity Tools (about 1.5–2 days)**  
   Add collapsible Tables, Query History, and Saved Snippets sections to the sidebar. Ship the unified Quick Open & Command Palette, live Problems & Diagnostics tab with inline underlines, Format Document, font zoom, and remembered workspace layout.

3. **Stage 3 — Split Editor & Tab Power Controls (about 1.5 days)**  
   Add side-by-side split editing with a draggable divider, tab drag-to-reorder, pinning, middle-click close, the custom right-click tab menu, and Zen Mode.

4. **Stage 4 — Extensions Engine & Theme System (about 1.5–2 days)**  
   Build the safe local extension manager, theme loader with instant editor syntax updates, contrast checking, custom theme import, and migration so existing users keep every tool they already have.

5. **Stage 5 — Marketplace UI, Themes & Add-On Packs (about 2 days)**  
   Build the Extensions view on the left rail with search, filters, live theme previews, install/enable/disable/uninstall actions, all 16 installable themes, and the first batch of optional feature packs (Export Pro, Expanded Worlds, Power Snippets).

6. **Stage 6 — Quality, Accessibility & Release (about 1 day)**  
   Test keyboard navigation, contrast across every theme, narrow desktop window behavior, and the Windows curved glass desktop shell. Run full automated and visual checks, update the guide and README, and ship the new release.

---

## 6. Potential Challenges & How We Protect Against Them

- **Keeping the main workspace clean in code:** Break the Explorer, Editor Group, Status Bar, and Quick Open into separate pieces before adding split editing so the app stays easy to maintain and bug-free.
- **Preventing old theme styles from bleeding into new themes:** Keep every Marketplace theme isolated so Dark, Light, and colorful community themes never inherit stray backgrounds or unreadable inputs.
- **Avoid surprising returning users:** Keep current features switched on by default while introducing the Marketplace for new themes and add-ons — users decide what to turn off.
- **Smaller laptop or desktop windows (1024px wide):** Automatically keep split panes comfortably wide and tuck away the sidebar if space gets tight so nothing overlaps or feels cramped.
- **Uninstalling a theme currently in use:** Gracefully fall back to Calm Neutral Dark with a clear notice so the screen never flashes broken.
- **Storage limits:** Save query SQL text and layout preferences only (never huge result tables), keeping browser storage light and fast.

---

## 7. How We Will Know It's Ready

- Every tab, menu, modal, sidebar section, and Marketplace card looks native across Dark Mode, Light Mode, modern Marketplace themes, and the desktop glass slab window.
- Installing, previewing, switching, disabling, and uninstalling themes and add-ons works smoothly with zero crashes and survives page refreshes and offline use.
- Split editing, history search, Quick Open, and the Problems panel all work smoothly by both mouse and keyboard.
- All existing automated tests continue passing alongside new checks for themes, extensions, storage, diagnostics, and end-to-end user flows.

---

## 8. Two Quick Decisions Before Building

1. **Pre-installed tools:** Keep existing tools (ERD, Challenge Arena, SQL Noir, Dictionary, Data Worlds, Copilot, Translator) switched on by default for everyone, or start fresh with only the bare SQL editor and let users install them from the Store? *(Recommended: keep them pre-installed so no returning user feels anything vanished.)*
2. **Release style:** Ship Stages 1–3 first as a quick workbench polish update (`v2.2.2`), or wait and release everything including the full Extensions Marketplace together (`v2.3.0`)?

---

## 9. Final Checklist

- [ ] Flush VS Code tab strip with icons, accent line, dirty dot, pin, reorder & context menu
- [ ] Consistent column type badges in Dark, Light, and all Marketplace themes
- [ ] Upgraded status bar (sidebar button, errors, `Ln/Col`, dialect picker, encoding, panel toggle, theme shortcut)
- [ ] Explorer accordion with Tables, Query History, and Saved Snippets
- [ ] Unified Quick Open (`Ctrl+P`) & Command Palette
- [ ] Live Problems & Diagnostics tab with clickable editor jump
- [ ] Split Editor (`Ctrl+\`), Format Document, font zoom & Zen Mode
- [ ] Remembered workspace layout & history
- [ ] Safe Extensions Store engine & live theme switcher (with custom theme import & contrast checks)
- [ ] Extensions Marketplace view with search, filters, live preview & 16+ installable themes
- [ ] Optional add-on packs (Export Studio Pro, Expanded Data Worlds, Power Snippets)
- [ ] Full accessibility, contrast, desktop app preview, tests & README updated

/**
 * registry.ts — Master first-party ExNihilo Extensions Marketplace Catalog
 *
 * Includes:
 * - Core built-in Studio themes (locked)
 * - 10 modern IDE color themes (Tokyo Night, Catppuccin, One Dark Pro, etc.)
 * - 6 retro OS nostalgia themes (Win95, WinXP, Win2000, Win7 Aero, Noir, macOS Glass)
 * - Pre-installed existing Studio features (toggleable/uninstallable for minimal setups)
 * - Optional lazy add-on packs & Cursor/Antigravity polish extensions
 */

import type { ExExtensionManifest, ExThemeContribution } from './types';
import { CORE_THEMES, MODERN_THEMES, RETRO_OS_THEMES } from './themeCatalog';

function themeToManifest(
  theme: ExThemeContribution,
  opts: {
    coreLocked?: boolean;
    defaultInstalled?: boolean;
    badge?: string;
    tagline: string;
    description: string;
  }
): ExExtensionManifest {
  return {
    id: theme.id,
    name: theme.label,
    publisher: theme.publisher || 'ExNihilo',
    version: '1.0.0',
    category: 'themes',
    tagline: opts.tagline,
    description: opts.description,
    sizeLabel: '2 KB JSON',
    verified: true,
    coreLocked: opts.coreLocked,
    defaultInstalled: opts.defaultInstalled,
    badge: opts.badge,
    changelog: [
      { version: '1.0.0', date: '2026-12-20', notes: ['Initial declarative token release with full CodeMirror SQL syntax parity.'] },
    ],
    contributes: {
      themes: [theme],
    },
  };
}

const THEME_TAGLINES: Record<string, string> = {
  'exnihilo.theme-calm-dark': 'Balanced neutral obsidian dark surface engineered for long SQL sessions.',
  'exnihilo.theme-clean-light': 'Crisp daylight white canvas with high-clarity syntax and hairline borders.',
  'exnihilo.theme-obsidian-champagne': 'Warm dark editorial canvas with champagne gold accents and muted sage syntax.',
  'exnihilo.theme-paper-cobalt': 'Warm sunlit ivory canvas with refined cobalt and deep teal editorial accents.',
  'exnihilo.theme-tokyo-night': 'Cool indigo midnight palette with soft lavender and sky-blue SQL highlights.',
  'exnihilo.theme-catppuccin-mocha': 'Warm pastel dark theme with gentle contrast and soothing pastel tokens.',
  'exnihilo.theme-catppuccin-latte': 'Airy pastel daylight theme with calm blue and sage accents.',
  'exnihilo.theme-one-dark-pro': 'The iconic balanced charcoal IDE theme loved across VS Code.',
  'exnihilo.theme-github-dark': 'High-legibility GitHub Dark canvas with crisp coral, blue, and lavender syntax.',
  'exnihilo.theme-nord': 'Arctic slate-blue minimalism tuned for quiet focus.',
  'exnihilo.theme-dracula': 'Rich violet-charcoal dark theme with vibrant magenta and mint tokens.',
  'exnihilo.theme-solarized-light': 'Classic warm parchment daylight palette engineered to reduce glare.',
  'exnihilo.theme-gruvbox-dark': 'Warm earthy retro groove palette with amber and sage highlights.',
  'exnihilo.theme-linear-graphite': 'Ultra-sharp deep graphite minimalism with subtle electric indigo accents.',
  'exnihilo.theme-win95-classic': 'Nostalgic teal & classic gray skin — unlocks Windows 95 Classic in Mode Switch.',
  'exnihilo.theme-winxp-luna': 'Classic Bliss green & royal blue Windows XP palette.',
  'exnihilo.theme-win2000': 'Corporate steel blue & slate Windows 2000 workstation theme.',
  'exnihilo.theme-win7-aero': 'Sky-blue translucent Windows 7 Aero Glass inspired palette.',
  'exnihilo.theme-win95-noir': 'Midnight & electric cyan dark nostalgia skin.',
  'exnihilo.theme-macos-glass': 'Obsidian frosted glass palette inspired by macOS spatial windows.',
};

export const EXTENSION_CATALOG: ExExtensionManifest[] = [
  // Core themes (locked)
  ...CORE_THEMES.map((t) =>
    themeToManifest(t, {
      coreLocked: true,
      defaultInstalled: true,
      badge: 'Core',
      tagline: THEME_TAGLINES[t.id] || t.label,
      description: `${THEME_TAGLINES[t.id] || t.label} Built directly into ExNihilo SQL Studio so fallback rendering is always instantaneous and reliable.`,
    })
  ),

  // Modern IDE themes (Marketplace installable)
  ...MODERN_THEMES.map((t) =>
    themeToManifest(t, {
      defaultInstalled: false,
      badge: t.scheme === 'dark' ? 'Dark Theme' : 'Light Theme',
      tagline: THEME_TAGLINES[t.id] || t.label,
      description: `${THEME_TAGLINES[t.id] || t.label} Pure color-only package: zero scripts, live previewable, and cached offline immediately on install.`,
    })
  ),

  // Retro OS nostalgia themes (Marketplace installable)
  ...RETRO_OS_THEMES.map((t) =>
    themeToManifest(t, {
      defaultInstalled: false,
      badge: 'Retro Pack',
      tagline: THEME_TAGLINES[t.id] || t.label,
      description: `${THEME_TAGLINES[t.id] || t.label} Brings ExNihilo's heritage aesthetic right into the modern workbench using isolated color tokens.`,
    })
  ),

  // Pre-installed Studio capability modules (toggleable/uninstallable for minimalists)
  {
    id: 'exnihilo.erd',
    name: 'Schema Diagram (ERD)',
    publisher: 'ExNihilo',
    version: '2.2.1',
    category: 'tools',
    tagline: 'Interactive visual entity-relationship graph extracted directly from SQLite WASM.',
    description: 'Inspect tables, primary/foreign keys, and live inferred relationships across your workspace with one-click query generation.',
    sizeLabel: '18 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'Pre-installed',
    changelog: [{ version: '2.2.1', date: '2026-12-20', notes: ['Studio kit redesign with theme parity.'] }],
    contributes: { railViews: [{ id: 'erd', label: 'Schema Diagram (ERD)' }] },
  },
  {
    id: 'exnihilo.arena',
    name: 'Challenge Arena & PvP',
    publisher: 'ExNihilo',
    version: '2.2.1',
    category: 'learning',
    tagline: '130+ SQL drills, timed Mock Interview mode, and live head-to-head PvP Friends.',
    description: 'Practice SQL from beginner SELECTs to window functions, simulate timed technical interviews, or race friends in custom P2P rooms.',
    sizeLabel: '64 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'Pre-installed',
    changelog: [{ version: '2.2.1', date: '2026-12-20', notes: ['Duotone vector avatars and polished PvP match screen.'] }],
    contributes: { railViews: [{ id: 'challenges', label: 'Challenge Arena · Interview · PvP' }] },
  },
  {
    id: 'exnihilo.noir',
    name: 'SQL Noir Case Files',
    publisher: 'ExNihilo',
    version: '2.2.1',
    category: 'learning',
    tagline: 'Story-driven forensic SQL detective investigations solved with real queries.',
    description: 'Interrogate logs, correlate timestamps, and build evidence chains inside a refined Studio Noir workstation.',
    sizeLabel: '42 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'Pre-installed',
    changelog: [{ version: '2.2.1', date: '2026-12-20', notes: ['Monochrome Studio icons & Light Mode parity.'] }],
    contributes: { railViews: [{ id: 'detective', label: 'SQL Noir Case Files' }] },
  },
  {
    id: 'exnihilo.dictionary',
    name: 'SQL Dictionary & Reference',
    publisher: 'ExNihilo',
    version: '2.2.1',
    category: 'learning',
    tagline: 'Searchable multi-dialect SQL syntax guide with try-in-editor examples.',
    description: 'Browse clauses, aggregates, window functions, and engine differences across PostgreSQL, MySQL, SQLite, and T-SQL.',
    sizeLabel: '22 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'Pre-installed',
    changelog: [{ version: '2.2.1', date: '2026-12-20', notes: ['One-click load into active Studio tab.'] }],
    contributes: { railViews: [{ id: 'dictionary', label: 'SQL Dictionary' }] },
  },
  {
    id: 'exnihilo.data-worlds',
    name: 'Starter Worlds & Data Manager',
    publisher: 'ExNihilo',
    version: '2.2.1',
    category: 'data-worlds',
    tagline: 'Hospital, SaaS & Flights relational worlds plus local CSV/SQLite import.',
    description: 'Load curated multi-table databases instantly or drop CSV, TSV, JSON, and SQLite files directly into memory.',
    sizeLabel: '16 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'Pre-installed',
    changelog: [{ version: '2.2.1', date: '2026-12-20', notes: ['100% browser-local ingestion with zero uploads.'] }],
    contributes: { railViews: [{ id: 'data', label: 'Data & Starter Worlds' }], starterWorldsCount: 3 },
  },
  {
    id: 'exnihilo.copilot',
    name: 'AI Copilot (BYOK Gemini)',
    publisher: 'ExNihilo',
    version: '2.2.1',
    category: 'tools',
    tagline: 'Schema-aware SQL assistant drawer using your own Gemini API key.',
    description: 'Generate, debug, and refine SQL with live workspace table context directly inside a sleek right slide-over drawer.',
    sizeLabel: '19 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'Pre-installed',
    changelog: [{ version: '2.2.1', date: '2026-12-20', notes: ['Strict BYOK verification and context injection.'] }],
    contributes: { commands: [{ id: 'copilot', label: 'Open AI Copilot Drawer', shortcut: 'Ctrl+I' }] },
  },
  {
    id: 'exnihilo.translator',
    name: 'Dialect Translator',
    publisher: 'ExNihilo',
    version: '2.2.1',
    category: 'tools',
    tagline: 'Offline AST SQL transpiler across PostgreSQL, MySQL, SQLite, T-SQL & Oracle.',
    description: 'Convert queries cleanly between engines side by side without leaving the browser.',
    sizeLabel: '14 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'Pre-installed',
    changelog: [{ version: '2.2.1', date: '2026-12-20', notes: ['Custom Studio dropdown pickers and diff view.'] }],
    contributes: { commands: [{ id: 'translate', label: 'Open Dialect Translator' }] },
  },
  {
    id: 'exnihilo.notebook',
    name: 'SQL Notebooks (Jupyter Mode)',
    publisher: 'ExNihilo Labs',
    version: '1.0.0',
    category: 'tools',
    inspiredBy: 'Jupyter / VS Code Notebooks',
    tagline: 'Interactive Jupyter-style .sqlnb notebooks with sequential SQL + Markdown cells, In [n] / Out [n] runs, and .ipynb export.',
    description: 'Write rich multi-cell SQL investigations with XSS-safe Markdown notes, single-flight FIFO cell execution over the shared WASM kernel, inline tables and charts, and lossless .sqlnb / Jupyter .ipynb import & export.',
    sizeLabel: '24 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'New',
    changelog: [{ version: '1.0.0', date: '2026-12-23', notes: ['Initial launch with FIFO kernel queue, In [n]/Out [n] cells, and .sqlnb/.ipynb portability.'] }],
    contributes: {
      railViews: [{ id: 'notebook', label: 'SQL Notebooks' }],
      commands: [{ id: 'notebook', label: 'Open SQL Notebooks (.sqlnb)' }],
    },
  },
  {
    id: 'exnihilo.stepper',
    name: 'Logical Step Visualizer',
    publisher: 'ExNihilo',
    version: '2.2.1',
    category: 'learning',
    tagline: 'Inspect intermediate tables across FROM, JOIN, WHERE, GROUP BY & ORDER BY.',
    description: 'Step through how SQL logically executes stage by stage directly inside the Results panel.',
    sizeLabel: '12 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'Pre-installed',
    changelog: [{ version: '2.2.1', date: '2026-12-20', notes: ['Integrated Steps tab in Studio Results.'] }],
    contributes: { resultTabs: [{ id: 'steps', label: 'Steps' }] },
  },

  // New optional Marketplace add-ons (lazy-loaded on install!)
  {
    id: 'exnihilo.export-pack',
    name: 'Export Studio Pro',
    publisher: 'ExNihilo',
    version: '1.0.0',
    category: 'tools',
    tagline: 'Export query results as Markdown tables, SQL INSERTs, JSONL, or HTML reports.',
    description: 'Adds one-click Markdown, SQL INSERT script, JSON Lines, and standalone styled HTML export buttons right in the Studio Results toolbar.',
    sizeLabel: '6 KB',
    verified: true,
    badge: 'Add-On',
    changelog: [{ version: '1.0.0', date: '2026-12-20', notes: ['Initial launch with 4 offline export formats.'] }],
    contributes: { commands: [{ id: 'export-md', label: 'Export Results as Markdown Table' }, { id: 'export-sql', label: 'Export Results as SQL INSERTs' }] },
  },
  {
    id: 'exnihilo.world-pack-plus',
    name: 'Expanded Data Worlds',
    publisher: 'ExNihilo',
    version: '1.0.0',
    category: 'data-worlds',
    tagline: 'Adds Space Station, Fantasy RPG, E-Commerce & University relational worlds.',
    description: 'Four rich multi-table datasets with realistic relationships and sample analytics queries ready to explore offline.',
    sizeLabel: '11 KB',
    verified: true,
    badge: 'Add-On',
    changelog: [{ version: '1.0.0', date: '2026-12-20', notes: ['4 new multi-table worlds with starter JOIN queries.'] }],
    contributes: { starterWorldsCount: 4 },
  },
  {
    id: 'exnihilo.snippets-pro',
    name: 'SQL Power Snippets Pack',
    publisher: 'ExNihilo',
    version: '1.0.0',
    category: 'editor',
    tagline: '12 curated analytics, cohort, funnel, gap-and-island & window templates.',
    description: 'Instantly populates your Explorer Snippets rail and Quick Open with battle-tested SQL templates across dialects.',
    sizeLabel: '7 KB',
    verified: true,
    badge: 'Add-On',
    changelog: [{ version: '1.0.0', date: '2026-12-20', notes: ['12 production-style analytics templates.'] }],
    contributes: { snippetsCount: 12 },
  },

  // Cursor / Antigravity / VS Code Polish Add-Ons (lightweight declarative flags)
  {
    id: 'exnihilo.polish-command-center',
    name: 'Centered Command Bar',
    publisher: 'ExNihilo Labs',
    version: '1.0.0',
    category: 'polish',
    inspiredBy: 'Cursor / Antigravity',
    tagline: 'Adds a centered search pill in the titlebar to launch Quick Open in one click.',
    description: 'Replaces empty titlebar space with a refined Cursor/Antigravity-style command bar showing active workspace context and Ctrl+P shortcut hint.',
    sizeLabel: '1 KB',
    verified: true,
    badge: 'Polish',
    changelog: [{ version: '1.0.0', date: '2026-12-20', notes: ['Minimal centered titlebar search pill.'] }],
    contributes: { settingsFlags: ['commandCenter'] },
  },
  {
    id: 'exnihilo.polish-sparklines',
    name: 'Inline Data Sparklines',
    publisher: 'ExNihilo Labs',
    version: '1.0.0',
    category: 'polish',
    inspiredBy: 'Observable / Linear',
    tagline: 'Renders calm horizontal distribution bars behind numeric result columns.',
    description: 'Spot outliers and top contributors instantly inside the Results table without switching to the Chart tab.',
    sizeLabel: '2 KB',
    verified: true,
    badge: 'Polish',
    changelog: [{ version: '1.0.0', date: '2026-12-20', notes: ['Subtle proportional bars for numeric columns.'] }],
    contributes: { settingsFlags: ['inlineSparklines'] },
  },
  {
    id: 'exnihilo.polish-glass',
    name: 'Glass Surface Pack',
    publisher: 'ExNihilo Labs',
    version: '1.0.0',
    category: 'polish',
    inspiredBy: 'Antigravity / macOS',
    tagline: 'Adds subtle frosted glass blur and crisp specular depth to modals & drawers.',
    description: 'Pure CSS enhancement layer giving Quick Open, Copilot Drawer, Dropdowns, and Modals a refined translucent polish.',
    sizeLabel: '1 KB',
    verified: true,
    badge: 'Polish',
    changelog: [{ version: '1.0.0', date: '2026-12-20', notes: ['Zero-runtime frosted backdrop refinement.'] }],
    contributes: { settingsFlags: ['glassSurfaces'] },
  },
  {
    id: 'exnihilo.polish-focus-dimmer',
    name: 'Focus Dimmer',
    publisher: 'ExNihilo Labs',
    version: '1.0.0',
    category: 'polish',
    inspiredBy: 'Antigravity / iA Writer',
    tagline: 'Gently dims non-active lines in the SQL editor to sharpen focus.',
    description: 'Softens surrounding lines slightly while keeping your active cursor line crisp — ideal for long analytical scripts.',
    sizeLabel: '1 KB',
    verified: true,
    badge: 'Polish',
    changelog: [{ version: '1.0.0', date: '2026-12-20', notes: ['Toggleable line focus dimming.'] }],
    contributes: { settingsFlags: ['focusDimmer'] },
  },
  {
    id: 'exnihilo.polish-codelens',
    name: 'Inline Run & Timing Hints',
    publisher: 'ExNihilo Labs',
    version: '1.0.0',
    category: 'polish',
    inspiredBy: 'VS Code CodeLens',
    tagline: 'Shows a subtle inline action strip above the editor: Run · Rows · Timing.',
    description: 'Gives quick status awareness and one-click execution right inside the editor canvas without cluttering the toolbar.',
    sizeLabel: '1 KB',
    verified: true,
    badge: 'Polish',
    changelog: [{ version: '1.0.0', date: '2026-12-20', notes: ['Hairline inline run & execution timing bar.'] }],
    contributes: { settingsFlags: ['codeLens'] },
  },
  {
    id: 'exnihilo.polish-snowfall',
    name: 'Interactive Snowfall',
    publisher: 'ExNihilo Labs',
    version: '1.0.0',
    category: 'polish',
    inspiredBy: 'Calm Ambient Workspace',
    tagline: 'Soft ambient snow falls over the studio, settles on ledges, and sweeps away with your cursor.',
    description: 'Adds a soothing, click-through canvas snowfall toggle in the status bar. Snow gently accumulates along top edges of toolbars, panes, and cards — move your cursor or finger across drifts to brush them off interactively.',
    sizeLabel: '4 KB',
    verified: true,
    defaultInstalled: true,
    badge: 'Ambient',
    changelog: [{ version: '1.0.0', date: '2026-12-23', notes: ['Interactive ledge accumulation, cursor brush clearing, and dark/light frost palettes.'] }],
    contributes: { settingsFlags: ['interactiveSnowfall'] },
  },
];

export function getExtensionById(id: string): ExExtensionManifest | undefined {
  return EXTENSION_CATALOG.find((e) => e.id === id);
}

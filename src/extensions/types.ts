/**
 * types.ts — Declarative types for ExNihilo Extensions Marketplace & Theme Engine
 *
 * Strictly declarative manifests — zero arbitrary remote JS execution.
 */

import type { Dialect } from '../engine/parser';

export type ExtensionCategory =
  | 'themes'
  | 'tools'
  | 'learning'
  | 'data-worlds'
  | 'editor'
  | 'polish';

export type StudioColorScheme = 'dark' | 'light';

export interface StudioThemeTokens {
  bgCanvas: string;
  bgTopbar: string;
  bgSidebar: string;
  bgElevated: string;
  bgInput: string;
  bgHover: string;
  bgActive: string;
  bgSelected: string;
  bgSummary: string;
  borderSubtle: string;
  borderStrong: string;
  borderSummary: string;
  borderFocus: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  accent: string;
  accentHover: string;
  accentInk: string;
  info: string;
  warn: string;
  danger: string;
  dangerBg: string;
  synKeyword: string;
  synFn: string;
  synString: string;
  synNumber: string;
  synOperator: string;
  synComment: string;
}

export type LegacyClassicThemeId =
  | 'macos-glass'
  | 'win95-classic'
  | 'win7-aero'
  | 'win95-noir'
  | 'winxp-luna'
  | 'win2000';

export interface ExThemeContribution {
  id: string;
  label: string;
  scheme: StudioColorScheme;
  tokens: StudioThemeTokens;
  legacyClassicThemeId?: LegacyClassicThemeId;
  publisher?: string;
}

export interface ExExtensionManifest {
  id: string;
  name: string;
  publisher: string;
  version: string;
  category: ExtensionCategory;
  tagline: string;
  description: string;
  sizeLabel: string;
  verified: boolean;
  coreLocked?: boolean;
  defaultInstalled?: boolean;
  badge?: string;
  inspiredBy?: string;
  changelog: Array<{ version: string; date: string; notes: string[] }>;
  contributes: {
    themes?: ExThemeContribution[];
    railViews?: Array<{ id: string; label: string }>;
    commands?: Array<{ id: string; label: string; shortcut?: string }>;
    resultTabs?: Array<{ id: string; label: string }>;
    snippetsCount?: number;
    starterWorldsCount?: number;
    settingsFlags?: string[];
  };
}

export interface InstalledExtensionRecord {
  id: string;
  version: string;
  enabled: boolean;
  installedAt: string;
  source: 'builtin' | 'registry' | 'local-json';
}

export interface ExExtensionsStoreState {
  schemaVersion: 1;
  installed: Record<string, InstalledExtensionRecord>;
  activeThemeId: string;
  customThemes: ExThemeContribution[];
}

export interface QueryHistoryEntry {
  id: string;
  sql: string;
  dialect: Dialect;
  executedAt: string;
  execMs: number;
  rowCount: number;
  ok: boolean;
  pinned?: boolean;
}

export interface StudioQueryTabMeta {
  id: string;
  title: string;
  sql: string;
  lastRunSql?: string;
  pinned?: boolean;
}

export interface EditorGroupState {
  id: 'left' | 'right';
  tabs: StudioQueryTabMeta[];
  activeTabId: string;
}

export interface StudioWorkbenchStateV2 {
  schemaVersion: 2;
  dialect: Dialect;
  rowsPerTable: number;
  fontSize: number;
  wrapLines: boolean;
  sidebarOpen: boolean;
  sidebarWidth: number;
  panelOpen: boolean;
  editorPct: number;
  splitPct: number;
  activeGroupId: 'left' | 'right';
  groups: EditorGroupState[];
  queryHistory: QueryHistoryEntry[];
}

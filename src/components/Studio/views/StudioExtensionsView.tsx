/**
 * StudioExtensionsView.tsx — ExNihilo Extensions Store & Theme Marketplace
 *
 * - Search (with clear), All / Installed toggle, category chips with live counts, ↑/↓ keyboard nav
 * - Distinct per-extension vector glyphs (reusing DuckAvatar for CDO Debug Duck)
 * - Mini-IDE live theme preview, clickable color token swatches, WCAG AAA/AA grade & JSON export
 * - 1-click Open launcher for installed extensions + Related discovery strip
 */

'use client';

import React, { useMemo, useRef, useState } from 'react';
import type { ExExtensionManifest, ExThemeContribution, ExtensionCategory } from '../../../extensions/types';
import { EXTENSION_CATALOG } from '../../../extensions/registry';
import { computeContrastRatio, validateCustomThemeJson } from '../../../extensions/themeEngine';
import { DuckAvatar } from '../cdo/DuckAvatar';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioInput,
  StudioModal,
  StudioSegmented,
  StudioTextarea,
} from '../ui';

type FilterTab = 'all' | 'installed' | 'themes';
type DetailTab = 'overview' | 'contributions' | 'changelog';

const CATEGORY_CHIPS: Array<{ id: 'all' | ExtensionCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'themes', label: 'Themes' },
  { id: 'tools', label: 'Tools' },
  { id: 'learning', label: 'Learning' },
  { id: 'polish', label: 'Polish' },
  { id: 'data-worlds', label: 'Data' },
  { id: 'editor', label: 'Editor' },
];

const CATEGORY_LABELS: Record<ExtensionCategory, string> = {
  themes: 'Theme',
  tools: 'Tool',
  learning: 'Learning',
  'data-worlds': 'Data',
  editor: 'Editor',
  polish: 'Polish',
};

const OPENABLE_IDS = new Set([
  'exnihilo.ml-studio',
  'exnihilo.notebook',
  'exnihilo.erd',
  'exnihilo.arena',
  'exnihilo.noir',
  'exnihilo.dictionary',
  'exnihilo.data-worlds',
  'exnihilo.copilot',
  'exnihilo.translator',
  'exnihilo.cdo-duck',
  'exnihilo.stepper',
]);

export function getContrastGrade(ratio: number): { label: 'AAA' | 'AA' | 'Low'; tone: 'success' | 'info' | 'danger' } {
  if (ratio >= 7) return { label: 'AAA', tone: 'success' };
  if (ratio >= 4.5) return { label: 'AA', tone: 'info' };
  return { label: 'Low', tone: 'danger' };
}

export function serializeThemeForExport(theme: ExThemeContribution): string {
  return JSON.stringify(
    {
      label: theme.label,
      scheme: theme.scheme,
      publisher: theme.publisher || 'Local User',
      tokens: theme.tokens,
    },
    null,
    2
  );
}

export function getCategoryCounts(manifests: ExExtensionManifest[]): Record<'all' | ExtensionCategory, number> {
  const counts: Record<'all' | ExtensionCategory, number> = {
    all: manifests.length,
    themes: 0,
    tools: 0,
    learning: 0,
    'data-worlds': 0,
    editor: 0,
    polish: 0,
  };
  for (const m of manifests) counts[m.category] = (counts[m.category] ?? 0) + 1;
  return counts;
}

export interface StudioExtensionsViewProps {
  installedMap: Record<string, { enabled: boolean; version: string }>;
  activeThemeId: string;
  previewThemeId: string | null;
  customThemes: ExThemeContribution[];
  initialFilter?: FilterTab;
  onPreviewTheme: (themeId: string | null) => void;
  onActivateTheme: (themeId: string) => void;
  onInstall: (id: string) => void;
  onUninstall: (id: string) => void;
  onToggleEnabled: (id: string, enabled: boolean) => void;
  onImportCustomTheme: (theme: ExThemeContribution) => void;
  onOpenExtension?: (id: string) => void;
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

function ThemeSwatchTile({ theme, size = 'sm' }: { theme: ExThemeContribution; size?: 'sm' | 'lg' }) {
  return (
    <div
      className={`ex-ext-swatch ${size === 'lg' ? 'is-lg' : ''}`.trim()}
      style={{ background: theme.tokens.bgCanvas, borderColor: theme.tokens.borderStrong }}
      aria-hidden="true"
    >
      <span style={{ background: theme.tokens.synKeyword }} />
      <span style={{ background: theme.tokens.synFn }} />
      <span style={{ background: theme.tokens.accent }} />
      <span style={{ background: theme.tokens.synString }} />
    </div>
  );
}

function ExtensionGlyph({
  id,
  category,
  size = 'sm',
  activeScheme = 'dark',
}: {
  id: string;
  category: ExtensionCategory;
  size?: 'sm' | 'lg';
  activeScheme?: 'dark' | 'light';
}) {
  const iconPx = size === 'lg' ? 28 : 17;
  const cls = `ex-ext-glyph cat-${category} ${size === 'lg' ? 'is-lg' : ''}`.trim();

  if (id === 'exnihilo.cdo-duck') {
    return (
      <div className={`${cls} is-duck`} aria-hidden="true">
        <DuckAvatar mood="calm" size={size === 'lg' ? 36 : 21} scheme={activeScheme} strokeWidth={2.2} />
      </div>
    );
  }

  let svg: React.ReactNode;
  if (id === 'exnihilo.ml-studio') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="5" cy="6" r="2.2" /><circle cx="5" cy="18" r="2.2" />
        <circle cx="12" cy="12" r="2.4" /><circle cx="19" cy="6" r="2.2" /><circle cx="19" cy="18" r="2.2" />
        <path d="M7 7l3.3 3.3M7 17l3.3-3.3M13.7 10.3L17 7M13.7 13.7L17 17" />
      </svg>
    );
  } else if (id === 'exnihilo.notebook') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="3" width="16" height="18" rx="2.5" />
        <path d="M8 8h8M8 12h5M8 16h8" />
        <circle cx="15.5" cy="12" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  } else if (id === 'exnihilo.erd') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2.5" y="4" width="7" height="6" rx="1.5" />
        <rect x="14.5" y="14" width="7" height="6" rx="1.5" />
        <path d="M9.5 7h3a2 2 0 0 1 2 2v5" />
      </svg>
    );
  } else if (id === 'exnihilo.copilot') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m12 3 1.9 5.3L19 10l-5.1 1.8L12 17l-1.9-5.2L5 10l5.1-1.7Z" />
        <path d="M19 17l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7Z" />
      </svg>
    );
  } else if (id === 'exnihilo.translator') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 8h13l-3-3M20 16H7l3 3" />
      </svg>
    );
  } else if (id === 'exnihilo.stepper') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7h6v4h5v4h5" /><circle cx="4" cy="7" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="20" cy="15" r="1.4" fill="currentColor" stroke="none" />
      </svg>
    );
  } else if (id === 'exnihilo.arena') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" /><path d="M12 14v5M8 19h8M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" />
      </svg>
    );
  } else if (id === 'exnihilo.noir') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" />
      </svg>
    );
  } else if (id === 'exnihilo.dictionary') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5V5.5Z" />
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      </svg>
    );
  } else if (id === 'exnihilo.polish-snowfall') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" />
      </svg>
    );
  } else if (category === 'polish') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z" />
      </svg>
    );
  } else if (category === 'data-worlds') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="12" cy="5.5" rx="8.5" ry="2.8" />
        <path d="M3.5 5.5v13a8.5 2.8 0 0 0 17 0v-13" />
        <path d="M3.5 12a8.5 2.8 0 0 0 17 0" />
      </svg>
    );
  } else if (category === 'editor') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="8 7 3 12 8 17" /><polyline points="16 7 21 12 16 17" /><line x1="13" y1="5" x2="11" y2="19" />
      </svg>
    );
  } else if (category === 'learning') {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 10v6M2 10l10-5 10 5-10 5z" /><path d="M6 12v5c3 3 9 3 12 0v-5" />
      </svg>
    );
  } else {
    svg = (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" />
        <rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" />
      </svg>
    );
  }

  return <div className={cls} aria-hidden="true">{svg}</div>;
}

export const StudioExtensionsView: React.FC<StudioExtensionsViewProps> = ({
  installedMap,
  activeThemeId,
  previewThemeId,
  customThemes,
  initialFilter = 'all',
  onPreviewTheme,
  onActivateTheme,
  onInstall,
  onUninstall,
  onToggleEnabled,
  onImportCustomTheme,
  onOpenExtension,
  onNotice,
}) => {
  const [installScope, setInstallScope] = useState<'all' | 'installed'>(
    initialFilter === 'installed' ? 'installed' : 'all'
  );
  const [category, setCategory] = useState<'all' | ExtensionCategory>(
    initialFilter === 'themes' ? 'themes' : 'all'
  );
  const [query, setQuery] = useState('');
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [selectedId, setSelectedId] = useState<string>('exnihilo.theme-tokyo-night');
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importErr, setImportErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const allManifests = useMemo<ExExtensionManifest[]>(() => {
    const customManifests: ExExtensionManifest[] = customThemes.map((t) => ({
      id: t.id,
      name: t.label,
      publisher: 'Local User',
      version: '1.0.0',
      category: 'themes',
      tagline: 'Imported local declarative theme package.',
      description: 'Custom JSON color theme stored locally inside your browser with automatic WCAG contrast validation.',
      sizeLabel: '2 KB JSON',
      verified: false,
      badge: 'Custom',
      changelog: [{ version: '1.0.0', date: 'Local', notes: ['Imported by user.'] }],
      contributes: { themes: [t] },
    }));
    return [...customManifests, ...EXTENSION_CATALOG];
  }, [customThemes]);

  const activeThemeScheme = useMemo<'dark' | 'light'>(() => {
    const match = allManifests.find((m) => m.contributes.themes?.[0]?.id === activeThemeId);
    return match?.contributes.themes?.[0]?.scheme === 'light' ? 'light' : 'dark';
  }, [allManifests, activeThemeId]);

  const scopedManifests = useMemo(
    () => (installScope === 'installed' ? allManifests.filter((m) => Boolean(installedMap[m.id])) : allManifests),
    [allManifests, installScope, installedMap]
  );

  const categoryCounts = useMemo(() => getCategoryCounts(scopedManifests), [scopedManifests]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedManifests.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.tagline.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.inspiredBy && m.inspiredBy.toLowerCase().includes(q))
      );
    });
  }, [scopedManifests, category, query]);

  const selected = useMemo(
    () => allManifests.find((m) => m.id === selectedId) || filtered[0] || allManifests[0],
    [allManifests, selectedId, filtered]
  );

  const selRec = selected ? installedMap[selected.id] : undefined;
  const selTheme = selected?.contributes.themes?.[0];
  const isCurrentTheme = Boolean(selTheme && activeThemeId === selTheme.id);
  const isPreviewing = Boolean(selTheme && previewThemeId === selTheme.id);
  const canQuickOpen = Boolean(selected && !selTheme && selRec?.enabled && OPENABLE_IDS.has(selected.id) && onOpenExtension);

  // Clean description without repeating tagline verbatim
  const detailDescription = useMemo(() => {
    if (!selected) return '';
    const desc = selected.description.trim();
    const tag = selected.tagline.trim();
    if (desc.startsWith(tag)) {
      const rest = desc.slice(tag.length).trim();
      return rest || desc;
    }
    return desc;
  }, [selected]);

  const contrastRatio = selTheme ? computeContrastRatio(selTheme.tokens.textPrimary, selTheme.tokens.bgCanvas) : 0;
  const contrastGrade = getContrastGrade(contrastRatio);

  const related = useMemo(() => {
    if (!selected) return [];
    if (selTheme) {
      return allManifests
        .filter((m) => m.id !== selected.id && m.contributes.themes?.[0]?.scheme === selTheme.scheme)
        .slice(0, 4);
    }
    const sameCat = allManifests.filter((m) => m.id !== selected.id && m.category === selected.category);
    const others = allManifests.filter((m) => m.id !== selected.id && m.category !== selected.category && m.category !== 'themes');
    return [...sameCat, ...others].slice(0, 4);
  }, [allManifests, selected, selTheme]);

  const handleCopyHex = (label: string, hex: string) => {
    void navigator.clipboard?.writeText(hex).catch(() => {});
    onNotice(`Copied ${label} (${hex})`, 'success');
  };

  const handleExportTheme = (theme: ExThemeContribution) => {
    const json = serializeThemeForExport(theme);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${theme.id.replace(/[^a-z0-9-_]+/gi, '-')}.exnihilo-theme.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotice(`Exported "${theme.label}" JSON`, 'success');
  };

  const handleImportSubmit = () => {
    const res = validateCustomThemeJson(importJson);
    if (!res.ok || !res.theme) {
      setImportErr(res.error || 'Could not validate theme JSON.');
      return;
    }
    onImportCustomTheme(res.theme);
    setSelectedId(res.theme.id);
    setImportOpen(false);
    setImportJson('');
    setImportErr(null);
    onNotice(
      res.lowContrastWarning
        ? `Imported "${res.theme.label}" (${res.lowContrastWarning})`
        : `Imported & activated "${res.theme.label}"`,
      res.lowContrastWarning ? 'neutral' : 'success'
    );
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (filtered.length === 0) return;
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const idx = filtered.findIndex((m) => m.id === selected?.id);
    const nextIdx =
      e.key === 'ArrowDown'
        ? (idx + 1) % filtered.length
        : (idx - 1 + filtered.length) % filtered.length;
    const nextId = filtered[nextIdx].id;
    setSelectedId(nextId);
    setDetailTab('overview');
    rowRefs.current[nextId]?.scrollIntoView?.({ block: 'nearest' });
  };

  const primaryShortcut = selected?.contributes.commands?.find((c) => c.shortcut)?.shortcut;

  return (
    <div className="ex-market-layout">
      {/* Left Browse Sidebar */}
      <aside className="ex-market-sidebar" aria-label="Extensions Marketplace catalog">
        <div className="ex-market-sidebar-head">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span className="ex-section-title">Extensions</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {activeThemeId !== 'exnihilo.theme-calm-dark' && (
                <StudioButton
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    onActivateTheme('exnihilo.theme-calm-dark');
                    onNotice('Restored default Calm Neutral Dark theme', 'success');
                  }}
                  title="Restore original default theme"
                >
                  Reset
                </StudioButton>
              )}
              <StudioButton size="sm" variant="ghost" onClick={() => { setImportErr(null); setImportOpen(true); }}>
                + Import
              </StudioButton>
            </div>
          </div>

          <div className="ex-market-search-wrap">
            <StudioInput
              placeholder="Search themes & add-ons…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search Marketplace"
            />
            {query && (
              <button
                type="button"
                className="ex-market-search-clear"
                aria-label="Clear search"
                onClick={() => setQuery('')}
              >
                ×
              </button>
            )}
          </div>

          <StudioSegmented<'all' | 'installed'>
            activeId={installScope}
            onChange={(next) => { setInstallScope(next); }}
            items={[
              { id: 'all', label: `All (${allManifests.length})` },
              { id: 'installed', label: `Installed (${Object.keys(installedMap).length})` },
            ]}
          />

          <div className="ex-market-chips" role="tablist" aria-label="Filter by category">
            {CATEGORY_CHIPS.map((c) => {
              const cnt = categoryCounts[c.id] ?? 0;
              if (c.id !== 'all' && cnt === 0) return null;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={category === c.id}
                  className={`ex-market-chip ${category === c.id ? 'is-on' : ''}`.trim()}
                  onClick={() => setCategory(c.id)}
                >
                  <span>{c.label}</span>
                  <em>{cnt}</em>
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="ex-market-list"
          role="listbox"
          tabIndex={0}
          aria-label="Extensions list"
          onKeyDown={handleListKeyDown}
        >
          {filtered.length === 0 ? (
            <div className="ex-sidebar-empty" style={{ padding: 18 }}>
              No matching extensions or themes.
            </div>
          ) : (
            filtered.map((ext) => {
              const rec = installedMap[ext.id];
              const theme = ext.contributes.themes?.[0];
              const active = selected?.id === ext.id;
              return (
                <button
                  key={ext.id}
                  ref={(el) => { rowRefs.current[ext.id] = el; }}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`ex-ext-row ${active ? 'is-active' : ''}`.trim()}
                  onClick={() => { setSelectedId(ext.id); setDetailTab('overview'); }}
                >
                  {theme ? (
                    <ThemeSwatchTile theme={theme} />
                  ) : (
                    <ExtensionGlyph id={ext.id} category={ext.category} activeScheme={activeThemeScheme} />
                  )}
                  <span className="ex-ext-row-body">
                    <span className="ex-ext-row-top">
                      <span className="ex-ext-row-name">{ext.name}</span>
                      <span className="ex-ext-row-ver">v{ext.version}</span>
                    </span>
                    <span className="ex-ext-row-tag">{ext.tagline}</span>
                    <span className="ex-ext-row-foot">
                      <span className="ex-ext-row-meta">
                        <span className="ex-ext-cat-tag">{CATEGORY_LABELS[ext.category]}</span>
                        <span>{ext.publisher}</span>
                      </span>
                      {theme && activeThemeId === theme.id ? (
                        <span className="ex-ext-status is-active">Active</span>
                      ) : rec ? (
                        <span className="ex-ext-status">{rec.enabled ? 'Installed' : 'Disabled'}</span>
                      ) : (
                        <span className="ex-ext-status is-avail">Install</span>
                      )}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Rich Detail Pane */}
      <div className="ex-market-detail">
        {previewThemeId && (
          <div className="ex-preview-banner">
            <span>Live preview active — unsaved changes revert automatically when you cancel.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <StudioButton size="sm" variant="secondary" onClick={() => onPreviewTheme(null)}>
                Revert Preview
              </StudioButton>
              <StudioButton size="sm" variant="primary" onClick={() => onActivateTheme(previewThemeId)}>
                Keep &amp; Activate
              </StudioButton>
            </div>
          </div>
        )}

        {selected && (
          <div className="ex-market-detail-scroll">
            <div className="ex-market-hero">
              <div className="ex-market-hero-left">
                {selTheme ? (
                  <ThemeSwatchTile theme={selTheme} size="lg" />
                ) : (
                  <ExtensionGlyph id={selected.id} category={selected.category} size="lg" activeScheme={activeThemeScheme} />
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 className="ex-market-title">{selected.name}</h2>
                    {selected.badge && <StudioBadge tone="info">{selected.badge}</StudioBadge>}
                    {selected.inspiredBy && <StudioBadge>{selected.inspiredBy}</StudioBadge>}
                  </div>
                  <div className="ex-market-meta-line">
                    <span>{selected.publisher}</span>
                    {selected.verified && <span className="ex-market-verified">✓ Verified</span>}
                    <span>v{selected.version}</span>
                    <span>{selected.sizeLabel}</span>
                    <span>Offline local</span>
                  </div>
                  <div style={{ fontSize: 13.5, color: 'var(--ex-text-secondary)', maxWidth: 660, lineHeight: 1.5 }}>
                    {selected.tagline}
                  </div>

                  <div className="ex-market-cta-row">
                    {selTheme ? (
                      <>
                        {isCurrentTheme ? (
                          <StudioBadge tone="success">Active Theme</StudioBadge>
                        ) : (
                          <StudioButton
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              onActivateTheme(selTheme.id);
                              onNotice(`Activated "${selTheme.label}"`, 'success');
                            }}
                          >
                            {selRec ? 'Set Color Theme' : 'Install & Activate'}
                          </StudioButton>
                        )}
                        {!isCurrentTheme && (
                          <StudioButton
                            variant="secondary"
                            size="sm"
                            onClick={() => onPreviewTheme(isPreviewing ? null : selTheme.id)}
                          >
                            {isPreviewing ? 'Revert Preview' : 'Preview Live'}
                          </StudioButton>
                        )}
                        <StudioButton
                          variant="ghost"
                          size="sm"
                          onClick={() => handleExportTheme(selTheme)}
                        >
                          Export JSON
                        </StudioButton>
                        {selRec && !selected.coreLocked && (
                          <StudioButton
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              onUninstall(selected.id);
                              onNotice(`Uninstalled "${selected.name}"`, 'neutral');
                            }}
                          >
                            Uninstall
                          </StudioButton>
                        )}
                      </>
                    ) : !selRec ? (
                      <StudioButton
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          onInstall(selected.id);
                          onNotice(`Installed "${selected.name}"`, 'success');
                        }}
                      >
                        Install
                      </StudioButton>
                    ) : (
                      <>
                        {canQuickOpen && (
                          <StudioButton
                            variant="primary"
                            size="sm"
                            onClick={() => onOpenExtension!(selected.id)}
                          >
                            Open →
                          </StudioButton>
                        )}
                        <StudioButton
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            onToggleEnabled(selected.id, !selRec.enabled);
                            onNotice(
                              selRec.enabled ? `Disabled "${selected.name}"` : `Enabled "${selected.name}"`,
                              'neutral'
                            );
                          }}
                        >
                          {selRec.enabled ? 'Disable' : 'Enable'}
                        </StudioButton>
                        {!selected.coreLocked && (
                          <StudioButton
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              onUninstall(selected.id);
                              onNotice(`Uninstalled "${selected.name}"`, 'neutral');
                            }}
                          >
                            Uninstall
                          </StudioButton>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <StudioSegmented<DetailTab>
              activeId={detailTab}
              onChange={setDetailTab}
              items={[
                { id: 'overview', label: 'Overview' },
                { id: 'contributions', label: 'Contributions' },
                { id: 'changelog', label: 'Changelog' },
              ]}
            />

            {detailTab === 'overview' && (
              <div className="ex-market-overview">
                <StudioCard style={{ padding: 16 }}>
                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, color: 'var(--ex-text-secondary)' }}>
                    {detailDescription}
                  </p>
                </StudioCard>

                {selTheme ? (
                  <>
                    {/* Mini-IDE Full Chrome Preview */}
                    <div
                      className="ex-theme-mini-ide"
                      style={{
                        background: selTheme.tokens.bgCanvas,
                        borderColor: selTheme.tokens.borderStrong,
                        color: selTheme.tokens.textPrimary,
                      }}
                    >
                      <div
                        className="ex-mini-topbar"
                        style={{ background: selTheme.tokens.bgTopbar, borderBottomColor: selTheme.tokens.borderSubtle }}
                      >
                        <span className="ex-mini-dots" aria-hidden="true">
                          <i style={{ background: selTheme.tokens.danger }} />
                          <i style={{ background: selTheme.tokens.warn }} />
                          <i style={{ background: selTheme.tokens.accent }} />
                        </span>
                        <span style={{ color: selTheme.tokens.textMuted, fontSize: 11 }}>
                          ExNihilo Studio — {selTheme.label}
                        </span>
                        <StudioBadge tone={contrastGrade.tone}>
                          {contrastRatio}:1 · {contrastGrade.label}
                        </StudioBadge>
                      </div>

                      <div className="ex-mini-body">
                        <div
                          className="ex-mini-side"
                          style={{ background: selTheme.tokens.bgSidebar, borderRightColor: selTheme.tokens.borderSubtle }}
                        >
                          <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.07em', color: selTheme.tokens.textMuted, marginBottom: 6 }}>
                            TABLES
                          </div>
                          <div className="ex-mini-tree-row" style={{ background: selTheme.tokens.bgSelected, color: selTheme.tokens.textPrimary }}>
                            customers
                          </div>
                          <div className="ex-mini-tree-row" style={{ color: selTheme.tokens.textSecondary }}>
                            orders
                          </div>
                          <div className="ex-mini-tree-row" style={{ color: selTheme.tokens.textSecondary }}>
                            products
                          </div>
                        </div>

                        <div className="ex-mini-main">
                          <div
                            className="ex-mini-tabs"
                            style={{ background: selTheme.tokens.bgSidebar, borderBottomColor: selTheme.tokens.borderSubtle }}
                          >
                            <span
                              style={{
                                color: selTheme.tokens.textPrimary,
                                borderBottom: `2px solid ${selTheme.tokens.accent}`,
                                background: selTheme.tokens.bgCanvas,
                              }}
                            >
                              revenue_report.sql
                            </span>
                            <span style={{ color: selTheme.tokens.textMuted }}>cohort.sql</span>
                          </div>

                          <pre
                            className="ex-theme-preview-sql"
                            style={{
                              ['--ex-preview-bg' as string]: selTheme.tokens.bgCanvas,
                              ['--ex-preview-fg' as string]: selTheme.tokens.textPrimary,
                              background: selTheme.tokens.bgCanvas,
                              color: selTheme.tokens.textPrimary,
                            }}
                          >
                            <span style={{ color: selTheme.tokens.synKeyword }}>SELECT</span> c.name,{' '}
                            <span style={{ color: selTheme.tokens.synFn }}>SUM</span>(o.total_usd){' '}
                            <span style={{ color: selTheme.tokens.synKeyword }}>AS</span> revenue{'\n'}
                            <span style={{ color: selTheme.tokens.synKeyword }}>FROM</span> customers c{' '}
                            <span style={{ color: selTheme.tokens.synKeyword }}>JOIN</span> orders o{' '}
                            <span style={{ color: selTheme.tokens.synKeyword }}>ON</span> c.id{' '}
                            <span style={{ color: selTheme.tokens.synOperator }}>=</span> o.customer_id{'\n'}
                            <span style={{ color: selTheme.tokens.synKeyword }}>WHERE</span> o.status{' '}
                            <span style={{ color: selTheme.tokens.synOperator }}>=</span>{' '}
                            <span style={{ color: selTheme.tokens.synString }}>&apos;paid&apos;</span>{' '}
                            <span style={{ color: selTheme.tokens.synKeyword }}>LIMIT</span>{' '}
                            <span style={{ color: selTheme.tokens.synNumber }}>5</span>;{' '}
                            <span style={{ color: selTheme.tokens.synComment }}>-- Live preview</span>
                          </pre>

                          <div
                            className="ex-mini-grid"
                            style={{ borderTopColor: selTheme.tokens.borderSubtle, background: selTheme.tokens.bgElevated }}
                          >
                            <div className="ex-mini-grid-row is-head" style={{ color: selTheme.tokens.textMuted, borderBottomColor: selTheme.tokens.borderSubtle }}>
                              <span>name</span><span>revenue</span>
                            </div>
                            <div className="ex-mini-grid-row" style={{ color: selTheme.tokens.textPrimary, borderBottomColor: selTheme.tokens.borderSubtle }}>
                              <span>Acme Corp</span><span style={{ color: selTheme.tokens.synNumber }}>14,820.50</span>
                            </div>
                            <div className="ex-mini-grid-row" style={{ color: selTheme.tokens.textPrimary }}>
                              <span>Northwind</span><span style={{ color: selTheme.tokens.synNumber }}>9,340.00</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div
                        className="ex-mini-status"
                        style={{ background: selTheme.tokens.bgTopbar, borderTopColor: selTheme.tokens.borderSubtle, color: selTheme.tokens.textMuted }}
                      >
                        <span style={{ color: selTheme.tokens.accent }}>● Ready · 12 ms</span>
                        <span>PostgreSQL · UTF-8</span>
                      </div>
                    </div>

                    {/* Clickable Token Swatch Strip */}
                    <div className="ex-market-sec">
                      <div className="ex-market-sec-title">Color Tokens · Click to copy</div>
                      <div className="ex-swatch-grid">
                        {([
                          ['Canvas', selTheme.tokens.bgCanvas],
                          ['Sidebar', selTheme.tokens.bgSidebar],
                          ['Accent', selTheme.tokens.accent],
                          ['Keyword', selTheme.tokens.synKeyword],
                          ['Function', selTheme.tokens.synFn],
                          ['String', selTheme.tokens.synString],
                          ['Number', selTheme.tokens.synNumber],
                          ['Error', selTheme.tokens.danger],
                        ] as Array<[string, string]>).map(([label, hex]) => (
                          <button
                            key={label}
                            type="button"
                            className="ex-swatch-tile"
                            onClick={() => handleCopyHex(label, hex)}
                            title={`Copy ${hex}`}
                          >
                            <i style={{ background: hex }} />
                            <span>
                              <strong>{label}</strong>
                              <em>{hex}</em>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  /* At-a-Glance Specs Grid for Feature Extensions */
                  <div className="ex-market-specs">
                    <div className="ex-market-spec">
                      <span>Status</span>
                      <strong style={{ color: selRec?.enabled ? 'var(--ex-accent)' : 'var(--ex-text-primary)' }}>
                        {selRec ? (selRec.enabled ? 'Enabled' : 'Disabled') : 'Not installed'}
                      </strong>
                    </div>
                    <div className="ex-market-spec">
                      <span>Package Size</span>
                      <strong>{selected.sizeLabel}</strong>
                    </div>
                    <div className="ex-market-spec">
                      <span>Category</span>
                      <strong>{CATEGORY_LABELS[selected.category]}</strong>
                    </div>
                    <div className="ex-market-spec">
                      <span>Shortcut / Access</span>
                      <strong>{primaryShortcut || (selected.coreLocked ? 'Core built-in' : 'Activity Rail')}</strong>
                    </div>
                  </div>
                )}

                {/* Sibling Themes / Related Extensions Discovery Strip */}
                {related.length > 0 && (
                  <div className="ex-market-sec">
                    <div className="ex-market-sec-title">
                      {selTheme ? `More ${selTheme.scheme === 'dark' ? 'Dark' : 'Light'} Themes` : 'Related Extensions'}
                    </div>
                    <div className="ex-market-related-grid">
                      {related.map((item) => {
                        const rTheme = item.contributes.themes?.[0];
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className="ex-related-card"
                            onClick={() => { setSelectedId(item.id); setDetailTab('overview'); }}
                          >
                            {rTheme ? (
                              <ThemeSwatchTile theme={rTheme} />
                            ) : (
                              <ExtensionGlyph id={item.id} category={item.category} activeScheme={activeThemeScheme} />
                            )}
                            <span>
                              <strong>{item.name}</strong>
                              <em>{rTheme ? (activeThemeId === rTheme.id ? 'Active' : rTheme.scheme) : CATEGORY_LABELS[item.category]}</em>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {detailTab === 'contributions' && (
              <StudioCard style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {selected.contributes.themes && (
                  <div className="ex-contrib-row">
                    <strong>Color Theme</strong>
                    <span>{selected.contributes.themes.map((t) => `${t.label} (${t.scheme})`).join(', ')}</span>
                  </div>
                )}
                {selected.contributes.railViews && (
                  <div className="ex-contrib-row">
                    <strong>Activity Rail View</strong>
                    <span>{selected.contributes.railViews.map((v) => v.label).join(', ')}</span>
                  </div>
                )}
                {selected.contributes.commands && (
                  <div className="ex-contrib-row">
                    <strong>Commands</strong>
                    <span>{selected.contributes.commands.map((c) => c.label + (c.shortcut ? ` (${c.shortcut})` : '')).join(', ')}</span>
                  </div>
                )}
                {selected.contributes.resultTabs && (
                  <div className="ex-contrib-row">
                    <strong>Results Tabs</strong>
                    <span>{selected.contributes.resultTabs.map((t) => t.label).join(', ')}</span>
                  </div>
                )}
                {selected.contributes.settingsFlags && (
                  <div className="ex-contrib-row">
                    <strong>Workbench Enhancement</strong>
                    <span>{selected.contributes.settingsFlags.join(', ')}</span>
                  </div>
                )}
                {selected.contributes.starterWorldsCount && (
                  <div className="ex-contrib-row">
                    <strong>Starter Worlds</strong>
                    <span>{selected.contributes.starterWorldsCount} offline relational worlds</span>
                  </div>
                )}
                {selected.contributes.snippetsCount && (
                  <div className="ex-contrib-row">
                    <strong>SQL Snippets</strong>
                    <span>{selected.contributes.snippetsCount} reusable analytics templates</span>
                  </div>
                )}
              </StudioCard>
            )}

            {detailTab === 'changelog' && (
              <StudioCard style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                {selected.changelog.map((c) => (
                  <div key={c.version} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <strong style={{ color: 'var(--ex-text-primary)' }}>v{c.version}</strong>
                      <span style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>{c.date}</span>
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--ex-text-secondary)', fontSize: 13, lineHeight: 1.6 }}>
                      {c.notes.map((n, i) => <li key={i}>{n}</li>)}
                    </ul>
                  </div>
                ))}
              </StudioCard>
            )}
          </div>
        )}
      </div>

      {/* Custom JSON Theme Import Modal */}
      <StudioModal
        isOpen={importOpen}
        title="Import Custom Theme (.json)"
        subtitle="Safe declarative color tokens only — contrast is checked automatically"
        onClose={() => setImportOpen(false)}
        width={560}
        footer={
          <>
            <StudioButton variant="secondary" onClick={() => setImportOpen(false)}>Cancel</StudioButton>
            <StudioButton variant="primary" onClick={handleImportSubmit}>Validate &amp; Install</StudioButton>
          </>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept=".json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setImportJson(await f.text());
            setImportErr(null);
            e.target.value = '';
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--ex-text-muted)' }}>Paste JSON or pick a local `.exnihilo-theme.json` file</span>
          <StudioButton size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>Choose File…</StudioButton>
        </div>
        <StudioTextarea
          value={importJson}
          onChange={(e) => { setImportJson(e.target.value); setImportErr(null); }}
          placeholder='{"label":"My Midnight","scheme":"dark","tokens":{...}}'
          style={{ minHeight: 200, fontFamily: 'var(--ex-font-mono)' }}
        />
        {importErr && <div style={{ fontSize: 12, color: 'var(--ex-danger)' }}>{importErr}</div>}
      </StudioModal>
    </div>
  );
};

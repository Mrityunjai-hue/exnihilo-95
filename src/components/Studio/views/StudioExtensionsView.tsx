/**
 * StudioExtensionsView.tsx — VS Code-style Extensions Store & Theme Marketplace
 *
 * - Search, category filter, All / Installed / Themes tabs
 * - Live non-destructive Theme Preview swatch card (Cancel reverts immediately)
 * - 1-click Install / Enable / Disable / Uninstall for themes, features, & polish add-ons
 * - Safe custom `.exnihilo-theme.json` import with WCAG contrast check
 */

'use client';

import React, { useMemo, useRef, useState } from 'react';
import type { ExExtensionManifest, ExThemeContribution, ExtensionCategory } from '../../../extensions/types';
import { EXTENSION_CATALOG } from '../../../extensions/registry';
import { computeContrastRatio, validateCustomThemeJson } from '../../../extensions/themeEngine';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioDropdown,
  StudioInput,
  StudioModal,
  StudioSegmented,
  StudioTextarea,
} from '../ui';

type FilterTab = 'all' | 'installed' | 'themes';
type DetailTab = 'overview' | 'contributions' | 'changelog';

const CATEGORY_OPTIONS: { value: 'all' | ExtensionCategory; label: string }[] = [
  { value: 'all', label: 'All Categories' },
  { value: 'themes', label: 'Color Themes' },
  { value: 'polish', label: 'Cursor & Antigravity' },
  { value: 'tools', label: 'Tools' },
  { value: 'learning', label: 'Learning' },
  { value: 'data-worlds', label: 'Data Worlds' },
  { value: 'editor', label: 'Editor Packs' },
];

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
  onNotice: (msg: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

function ThemeSwatchTile({ theme }: { theme: ExThemeContribution }) {
  return (
    <div
      className="ex-ext-swatch"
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

function ExtensionGlyph({ category }: { category: ExtensionCategory }) {
  return (
    <div className="ex-ext-glyph" aria-hidden="true">
      {category === 'polish' ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
        </svg>
      ) : category === 'data-worlds' ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M3 5v14a9 3 0 0 0 18 0V5" />
          <path d="M3 12a9 3 0 0 0 18 0" />
        </svg>
      ) : category === 'learning' ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 1.998c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z" />
        </svg>
      )}
    </div>
  );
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
  onNotice,
}) => {
  const [filterTab, setFilterTab] = useState<FilterTab>(initialFilter);
  const [category, setCategory] = useState<'all' | ExtensionCategory>('all');
  const [query, setQuery] = useState('');
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [selectedId, setSelectedId] = useState<string>('exnihilo.theme-tokyo-night');
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importErr, setImportErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const allManifests = useMemo<ExExtensionManifest[]>(() => {
    const customManifests: ExExtensionManifest[] = customThemes.map((t) => ({
      id: t.id,
      name: t.label,
      publisher: 'Local User',
      version: '1.0.0',
      category: 'themes',
      tagline: 'Imported local declarative theme package.',
      description: 'Custom JSON color theme imported locally into your browser storage.',
      sizeLabel: '2 KB JSON',
      verified: false,
      badge: 'Custom',
      changelog: [{ version: '1.0.0', date: 'Local', notes: ['Imported by user.'] }],
      contributes: { themes: [t] },
    }));
    return [...customManifests, ...EXTENSION_CATALOG];
  }, [customThemes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allManifests.filter((m) => {
      if (filterTab === 'installed' && !installedMap[m.id]) return false;
      if (filterTab === 'themes' && m.category !== 'themes') return false;
      if (category !== 'all' && m.category !== category) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.tagline.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        (m.inspiredBy && m.inspiredBy.toLowerCase().includes(q))
      );
    });
  }, [allManifests, filterTab, category, query, installedMap]);

  const selected = useMemo(
    () => allManifests.find((m) => m.id === selectedId) || filtered[0] || allManifests[0],
    [allManifests, selectedId, filtered]
  );

  const selRec = selected ? installedMap[selected.id] : undefined;
  const selTheme = selected?.contributes.themes?.[0];
  const isCurrentTheme = Boolean(selTheme && activeThemeId === selTheme.id);
  const isPreviewing = Boolean(selTheme && previewThemeId === selTheme.id);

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
                  Reset Theme
                </StudioButton>
              )}
              <StudioButton size="sm" variant="ghost" onClick={() => { setImportErr(null); setImportOpen(true); }}>
                + Import
              </StudioButton>
            </div>
          </div>
          <StudioInput
            placeholder="Search themes & add-ons…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search Marketplace"
          />
          <StudioSegmented<FilterTab>
            activeId={filterTab}
            onChange={setFilterTab}
            items={[
              { id: 'all', label: 'All' },
              { id: 'themes', label: 'Themes' },
              { id: 'installed', label: 'Installed' },
            ]}
          />
          <StudioDropdown<'all' | ExtensionCategory>
            value={category}
            options={CATEGORY_OPTIONS}
            onChange={setCategory}
            compact
            ariaLabel="Filter by category"
          />
        </div>

        <div className="ex-market-list" role="listbox" aria-label="Extensions list">
          {filtered.length === 0 ? (
            <div className="ex-sidebar-empty" style={{ padding: 16 }}>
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
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`ex-ext-row ${active ? 'is-active' : ''}`.trim()}
                  onClick={() => { setSelectedId(ext.id); setDetailTab('overview'); }}
                >
                  {theme ? <ThemeSwatchTile theme={theme} /> : <ExtensionGlyph category={ext.category} />}
                  <span className="ex-ext-row-body">
                    <span className="ex-ext-row-top">
                      <span className="ex-ext-row-name">{ext.name}</span>
                      <span className="ex-ext-row-ver">v{ext.version}</span>
                    </span>
                    <span className="ex-ext-row-tag">{ext.tagline}</span>
                    <span className="ex-ext-row-foot">
                      <span>{ext.publisher}</span>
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
                Keep & Activate
              </StudioButton>
            </div>
          </div>
        )}

        {selected && (
          <div className="ex-market-detail-scroll">
            <div className="ex-market-hero">
              <div className="ex-market-hero-left">
                {selTheme ? (
                  <div className="ex-ext-swatch is-lg" style={{ background: selTheme.tokens.bgCanvas, borderColor: selTheme.tokens.borderStrong }}>
                    <span style={{ background: selTheme.tokens.synKeyword }} />
                    <span style={{ background: selTheme.tokens.synFn }} />
                    <span style={{ background: selTheme.tokens.accent }} />
                    <span style={{ background: selTheme.tokens.synString }} />
                  </div>
                ) : (
                  <div className="ex-ext-glyph is-lg">
                    <ExtensionGlyph category={selected.category} />
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <h2 className="ex-market-title">{selected.name}</h2>
                    {selected.badge && <StudioBadge tone="info">{selected.badge}</StudioBadge>}
                    {selected.inspiredBy && <StudioBadge>{selected.inspiredBy}</StudioBadge>}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ex-text-muted)' }}>
                    {selected.publisher} {selected.verified ? '· Verified' : ''} · v{selected.version} · {selected.sizeLabel}
                  </div>
                  <div style={{ fontSize: 13.5, color: 'var(--ex-text-secondary)', maxWidth: 640 }}>
                    {selected.tagline}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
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
                    <StudioBadge tone="success">100% Local · Offline Cached</StudioBadge>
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <StudioCard style={{ padding: 18 }}>
                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, color: 'var(--ex-text-secondary)' }}>
                    {selected.description}
                  </p>
                </StudioCard>

                {selTheme && (
                  <div
                    className="ex-theme-preview-card"
                    style={{
                      background: selTheme.tokens.bgCanvas,
                      borderColor: selTheme.tokens.borderStrong,
                      color: selTheme.tokens.textPrimary,
                      ['--ex-preview-bg' as string]: selTheme.tokens.bgCanvas,
                      ['--ex-preview-fg' as string]: selTheme.tokens.textPrimary,
                    }}
                  >
                    <div
                      className="ex-theme-preview-bar"
                      style={{ background: selTheme.tokens.bgSidebar, borderBottomColor: selTheme.tokens.borderSubtle }}
                    >
                      <span style={{ color: selTheme.tokens.textPrimary, fontWeight: 600, fontSize: 12 }}>
                        revenue_report.sql
                      </span>
                      <span style={{ color: selTheme.tokens.textMuted, fontSize: 11 }}>
                        Contrast {computeContrastRatio(selTheme.tokens.textPrimary, selTheme.tokens.bgCanvas)}:1
                      </span>
                    </div>
                    <pre
                      className="ex-theme-preview-sql"
                      style={{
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
            <StudioButton variant="primary" onClick={handleImportSubmit}>Validate & Install</StudioButton>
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

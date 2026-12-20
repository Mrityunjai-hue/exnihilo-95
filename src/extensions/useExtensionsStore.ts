/**
 * useExtensionsStore.ts — Persistent zero-backend Marketplace store & migration
 *
 * - Stores installed state, active theme ID, and custom JSON themes in `localStorage`.
 * - Pre-installs existing Studio modules on first load so returning users lose nothing.
 * - Guards core-locked themes from removal and falls back cleanly to Calm Neutral Dark.
 */

'use client';

import { useCallback, useMemo, useState } from 'react';
import type {
  ExExtensionsStoreState,
  ExThemeContribution,
  InstalledExtensionRecord,
} from './types';
import { EXTENSION_CATALOG, getExtensionById } from './registry';
import { findThemeById } from './themeCatalog';

export const EXTENSIONS_STORAGE_KEY = 'exnihilo_extensions_v1';
const STUDIO_THEME_KEY = 'exnihilo_studio_theme';
const MAX_CUSTOM_THEMES = 10;

export function buildDefaultExtensionsState(): ExExtensionsStoreState {
  const installed: Record<string, InstalledExtensionRecord> = {};
  const now = new Date().toISOString();

  for (const ext of EXTENSION_CATALOG) {
    if (ext.defaultInstalled || ext.coreLocked) {
      installed[ext.id] = {
        id: ext.id,
        version: ext.version,
        enabled: true,
        installedAt: now,
        source: 'builtin',
      };
    }
  }

  let initialThemeId = 'exnihilo.theme-calm-dark';
  if (typeof window !== 'undefined') {
    try {
      if (localStorage.getItem(STUDIO_THEME_KEY) === 'light') {
        initialThemeId = 'exnihilo.theme-clean-light';
      }
    } catch {}
  }

  return {
    schemaVersion: 1,
    installed,
    activeThemeId: initialThemeId,
    customThemes: [],
  };
}

export function loadExtensionsState(): ExExtensionsStoreState {
  const defaults = buildDefaultExtensionsState();
  if (typeof window === 'undefined' || !window.localStorage) return defaults;
  try {
    const raw = localStorage.getItem(EXTENSIONS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ExExtensionsStoreState>;
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1) return defaults;

    const mergedInstalled: Record<string, InstalledExtensionRecord> = { ...defaults.installed };
    if (parsed.installed && typeof parsed.installed === 'object') {
      for (const [id, rec] of Object.entries(parsed.installed)) {
        if (rec && typeof rec === 'object' && typeof rec.enabled === 'boolean') {
          mergedInstalled[id] = {
            id,
            version: typeof rec.version === 'string' ? rec.version : '1.0.0',
            enabled: rec.enabled,
            installedAt: typeof rec.installedAt === 'string' ? rec.installedAt : new Date().toISOString(),
            source: rec.source === 'local-json' || rec.source === 'registry' ? rec.source : 'builtin',
          };
        }
      }
    }

    // Ensure core-locked themes can never be missing or disabled
    for (const ext of EXTENSION_CATALOG) {
      if (ext.coreLocked) {
        mergedInstalled[ext.id] = {
          id: ext.id,
          version: ext.version,
          enabled: true,
          installedAt: mergedInstalled[ext.id]?.installedAt || new Date().toISOString(),
          source: 'builtin',
        };
      }
    }

    const customThemes = Array.isArray(parsed.customThemes)
      ? parsed.customThemes.slice(0, MAX_CUSTOM_THEMES)
      : [];

    const activeThemeId =
      typeof parsed.activeThemeId === 'string' && parsed.activeThemeId
        ? parsed.activeThemeId
        : defaults.activeThemeId;

    return {
      schemaVersion: 1,
      installed: mergedInstalled,
      activeThemeId,
      customThemes,
    };
  } catch {
    return defaults;
  }
}

function persistExtensionsState(state: ExExtensionsStoreState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(EXTENSIONS_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export function useExtensionsStore() {
  const [state, setState] = useState<ExExtensionsStoreState>(loadExtensionsState);
  const [previewThemeId, setPreviewThemeId] = useState<string | null>(null);

  const commit = useCallback((updater: (prev: ExExtensionsStoreState) => ExExtensionsStoreState) => {
    setState((prev) => {
      const next = updater(prev);
      persistExtensionsState(next);
      return next;
    });
  }, []);

  const isInstalled = useCallback(
    (id: string) => Boolean(state.installed[id]),
    [state.installed]
  );

  const isEnabled = useCallback(
    (id: string) => Boolean(state.installed[id]?.enabled),
    [state.installed]
  );

  const installExtension = useCallback(
    (id: string) => {
      const manifest = getExtensionById(id);
      if (!manifest) return;
      commit((prev) => ({
        ...prev,
        installed: {
          ...prev.installed,
          [id]: {
            id,
            version: manifest.version,
            enabled: true,
            installedAt: new Date().toISOString(),
            source: manifest.defaultInstalled ? 'builtin' : 'registry',
          },
        },
      }));
    },
    [commit]
  );

  const uninstallExtension = useCallback(
    (id: string) => {
      const manifest = getExtensionById(id);
      if (manifest?.coreLocked) return false;
      commit((prev) => {
        const nextInstalled = { ...prev.installed };
        delete nextInstalled[id];
        const nextCustom = prev.customThemes.filter((t) => t.id !== id);
        const fallbackTheme =
          prev.activeThemeId === id ? 'exnihilo.theme-calm-dark' : prev.activeThemeId;
        return {
          ...prev,
          installed: nextInstalled,
          customThemes: nextCustom,
          activeThemeId: fallbackTheme,
        };
      });
      setPreviewThemeId((curr) => (curr === id ? null : curr));
      return true;
    },
    [commit]
  );

  const setExtensionEnabled = useCallback(
    (id: string, enabled: boolean) => {
      const manifest = getExtensionById(id);
      if (manifest?.coreLocked && !enabled) return;
      commit((prev) => {
        const existing = prev.installed[id];
        if (!existing) return prev;
        const fallbackTheme =
          !enabled && prev.activeThemeId === id ? 'exnihilo.theme-calm-dark' : prev.activeThemeId;
        return {
          ...prev,
          activeThemeId: fallbackTheme,
          installed: {
            ...prev.installed,
            [id]: { ...existing, enabled },
          },
        };
      });
    },
    [commit]
  );

  const setActiveThemeId = useCallback(
    (themeId: string) => {
      const resolved = findThemeById(themeId, state.customThemes);
      setPreviewThemeId(null);
      try {
        localStorage.setItem(STUDIO_THEME_KEY, resolved.scheme);
      } catch {}
      commit((prev) => {
        const manifest = getExtensionById(resolved.id);
        const nextInstalled = { ...prev.installed };
        if (manifest && !nextInstalled[resolved.id]) {
          nextInstalled[resolved.id] = {
            id: resolved.id,
            version: manifest.version,
            enabled: true,
            installedAt: new Date().toISOString(),
            source: manifest.defaultInstalled ? 'builtin' : 'registry',
          };
        } else if (nextInstalled[resolved.id] && !nextInstalled[resolved.id].enabled) {
          nextInstalled[resolved.id] = { ...nextInstalled[resolved.id], enabled: true };
        }
        return { ...prev, installed: nextInstalled, activeThemeId: resolved.id };
      });
    },
    [commit, state.customThemes]
  );

  const installCustomTheme = useCallback(
    (theme: ExThemeContribution) => {
      try {
        localStorage.setItem(STUDIO_THEME_KEY, theme.scheme);
      } catch {}
      commit((prev) => {
        const deduped = prev.customThemes.filter((t) => t.id !== theme.id);
        return {
          ...prev,
          customThemes: [theme, ...deduped].slice(0, MAX_CUSTOM_THEMES),
          activeThemeId: theme.id,
          installed: {
            ...prev.installed,
            [theme.id]: {
              id: theme.id,
              version: '1.0.0',
              enabled: true,
              installedAt: new Date().toISOString(),
              source: 'local-json',
            },
          },
        };
      });
    },
    [commit]
  );

  const effectiveTheme = useMemo(
    () => findThemeById(previewThemeId || state.activeThemeId, state.customThemes),
    [previewThemeId, state.activeThemeId, state.customThemes]
  );

  const installedThemes = useMemo(() => {
    const builtInInstalled = EXTENSION_CATALOG
      .filter((m) => m.category === 'themes' && state.installed[m.id]?.enabled)
      .flatMap((m) => m.contributes.themes || []);
    return [...builtInInstalled, ...state.customThemes];
  }, [state.installed, state.customThemes]);

  const installedCount = useMemo(
    () => Object.values(state.installed).filter((r) => r.enabled).length,
    [state.installed]
  );

  return {
    state,
    effectiveTheme,
    installedThemes,
    installedCount,
    previewThemeId,
    setPreviewThemeId,
    isInstalled,
    isEnabled,
    installExtension,
    uninstallExtension,
    setExtensionEnabled,
    setActiveThemeId,
    installCustomTheme,
  };
}

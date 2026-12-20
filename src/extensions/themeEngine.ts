/**
 * themeEngine.ts — Safe whitelisted `--ex-*` token injector & JSON theme validator
 *
 * Security invariants:
 * - Never injects raw CSS strings or <style> tags.
 * - Rejects non-color values (`url(...)`, `expression(...)`, `;`, `{`, `}`).
 * - Rejects prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
 */

import type { ExThemeContribution, StudioThemeTokens } from './types';

export const TOKEN_TO_CSS_VAR: Record<keyof StudioThemeTokens, string> = {
  bgCanvas: '--ex-bg-canvas',
  bgTopbar: '--ex-bg-topbar',
  bgSidebar: '--ex-bg-sidebar',
  bgElevated: '--ex-bg-elevated',
  bgInput: '--ex-bg-input',
  bgHover: '--ex-bg-hover',
  bgActive: '--ex-bg-active',
  bgSelected: '--ex-bg-selected',
  bgSummary: '--ex-bg-summary',
  borderSubtle: '--ex-border-subtle',
  borderStrong: '--ex-border-strong',
  borderSummary: '--ex-border-summary',
  borderFocus: '--ex-border-focus',
  textPrimary: '--ex-text-primary',
  textSecondary: '--ex-text-secondary',
  textMuted: '--ex-text-muted',
  textInverse: '--ex-text-inverse',
  accent: '--ex-accent',
  accentHover: '--ex-accent-hover',
  accentInk: '--ex-accent-ink',
  info: '--ex-info',
  warn: '--ex-warn',
  danger: '--ex-danger',
  dangerBg: '--ex-danger-bg',
  synKeyword: '--ex-syn-keyword',
  synFn: '--ex-syn-fn',
  synString: '--ex-syn-string',
  synNumber: '--ex-syn-number',
  synOperator: '--ex-syn-operator',
  synComment: '--ex-syn-comment',
};

const REQUIRED_TOKEN_KEYS = Object.keys(TOKEN_TO_CSS_VAR) as Array<keyof StudioThemeTokens>;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_COLOR_RE = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/;

export function isSafeColorValue(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) return false;
  if (/[;{}<>]/.test(trimmed) || /url\(|expression\(/i.test(trimmed)) return false;
  return HEX_COLOR_RE.test(trimmed) || RGB_COLOR_RE.test(trimmed);
}

function parseHexToRgb(color: string): [number, number, number] | null {
  const c = color.trim();
  if (HEX_COLOR_RE.test(c)) {
    const raw = c.slice(1);
    const hex = raw.length === 3 ? raw.split('').map((ch) => ch + ch).join('') : raw.slice(0, 6);
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  const m = c.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}

function relativeLuminance(rgb: [number, number, number]): number {
  const lin = rgb.map((v) => {
    const s = Math.max(0, Math.min(255, v)) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function computeContrastRatio(fg: string, bg: string): number {
  const rgbFg = parseHexToRgb(fg);
  const rgbBg = parseHexToRgb(bg);
  if (!rgbFg || !rgbBg) return 21;
  const l1 = relativeLuminance(rgbFg);
  const l2 = relativeLuminance(rgbBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function themeTokensToStyle(tokens: StudioThemeTokens): Record<string, string> {
  const style: Record<string, string> = {};
  for (const key of REQUIRED_TOKEN_KEYS) {
    const val = tokens[key];
    if (isSafeColorValue(val)) {
      style[TOKEN_TO_CSS_VAR[key]] = val.trim();
    }
  }
  return style;
}

export interface ThemeValidationResult {
  ok: boolean;
  theme?: ExThemeContribution;
  error?: string;
  contrastRatio?: number;
  lowContrastWarning?: string;
}

export function validateCustomThemeJson(rawJson: string): ThemeValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Theme file must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  for (const k of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(k)) {
      return { ok: false, error: `Forbidden key "${k}" detected.` };
    }
  }

  const label = typeof obj.label === 'string' ? obj.label.trim() : '';
  if (!label || label.length > 48) {
    return { ok: false, error: 'Theme requires a "label" string (1–48 characters).' };
  }

  const scheme = obj.scheme === 'light' ? 'light' : obj.scheme === 'dark' ? 'dark' : null;
  if (!scheme) {
    return { ok: false, error: 'Theme "scheme" must be "dark" or "light".' };
  }

  if (!obj.tokens || typeof obj.tokens !== 'object' || Array.isArray(obj.tokens)) {
    return { ok: false, error: 'Theme requires a "tokens" object.' };
  }

  const rawTokens = obj.tokens as Record<string, unknown>;
  for (const k of Object.keys(rawTokens)) {
    if (FORBIDDEN_KEYS.has(k)) {
      return { ok: false, error: `Forbidden token key "${k}" detected.` };
    }
  }

  const cleanTokens = {} as StudioThemeTokens;
  for (const key of REQUIRED_TOKEN_KEYS) {
    const val = rawTokens[key];
    if (!isSafeColorValue(val)) {
      return { ok: false, error: `Token "${key}" must be a valid hex, rgb(), or rgba() color.` };
    }
    cleanTokens[key] = val.trim();
  }

  const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
  const slug = (rawId || label)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const safeId = slug.startsWith('custom.') ? slug : `custom.${slug || Date.now()}`;

  const contrastRatio = computeContrastRatio(cleanTokens.textPrimary, cleanTokens.bgCanvas);
  const lowContrastWarning =
    contrastRatio < 4.5
      ? `Primary text contrast is ${contrastRatio}:1 (recommended >= 4.5:1).`
      : undefined;

  return {
    ok: true,
    contrastRatio,
    lowContrastWarning,
    theme: {
      id: safeId,
      label,
      scheme,
      publisher: 'Local User',
      tokens: cleanTokens,
    },
  };
}

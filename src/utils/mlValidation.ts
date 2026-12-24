/**
 * src/utils/mlValidation.ts — Security, Sanitization & Integrity Guards for ML Studio
 *
 * Mitigates prototype pollution, external weight URL SSRF, oversized payloads,
 * unsafe identifier injection in exported Python/Jupyter code, and bad file types.
 */

import { ML_LIMITS } from '../types/ml';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Recursively removes prototype-pollution keys from any parsed untrusted JSON. */
export function sanitizeUntrustedJson<T>(value: T, maxDepth = 18): T {
  if (maxDepth <= 0 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeUntrustedJson(item, maxDepth - 1)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    clean[k] = sanitizeUntrustedJson(v, maxDepth - 1);
  }
  return clean as T;
}

/** Validates an imported TF.js-style model.json to reject remote URLs & customObjects. */
export function validateModelJsonTopology(raw: unknown): { ok: boolean; error?: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Model JSON must be an object.' };
  const obj = raw as Record<string, unknown>;
  if ('customObjects' in obj && obj.customObjects) {
    return { ok: false, error: 'Refused: customObjects are disabled for safety.' };
  }
  const serialized = JSON.stringify(obj);
  if (/https?:\/\//i.test(serialized)) {
    return { ok: false, error: 'Refused: external http(s) references inside model.json are blocked.' };
  }
  return { ok: true };
}

/** Checks binary magic bytes for PNG / JPEG / WebP / WAV uploads. */
export function verifyMagicBytes(bytes: Uint8Array): 'png' | 'jpeg' | 'webp' | 'wav' | 'unknown' {
  if (bytes.length < 12) return 'unknown';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    const tag = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (tag === 'WEBP') return 'webp';
    if (tag === 'WAVE') return 'wav';
  }
  return 'unknown';
}

/** Sanitizes SQL table or identifier slug for write-back tables. */
export function sanitizeSqlIdentifier(raw: string, fallback = 'ml_dataset'): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `t_${cleaned}` : cleaned;
}

/** Safely embeds any arbitrary JSON payload inside a Python raw triple-single/double json.loads literal. */
export function toSafePythonJsonLiteral(data: unknown): string {
  // JSON.stringify already escapes quotes/backslashes/newlines; escaping single quotes + backslashes makes it safe in Python `json.loads(...)`.
  const json = JSON.stringify(data);
  return `json.loads(${JSON.stringify(json)})`;
}

export async function sha256Hex(input: string | ArrayBuffer | Uint8Array): Promise<string> {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Lightweight deterministic fallback for constrained non-subtle test contexts
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function clampRowCount(n: number, highMem = false): number {
  const max = highMem ? ML_LIMITS.MAX_ROWS_HIGH_MEM : ML_LIMITS.MAX_ROWS_DEFAULT;
  if (!Number.isFinite(n)) return 1000;
  return Math.max(20, Math.min(max, Math.round(n)));
}

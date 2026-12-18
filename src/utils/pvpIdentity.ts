/**
 * pvpIdentity.ts — Player Custom Name, SVG Vector Avatar & Accent Persistence
 */

export const PVP_IDENTITY_STORAGE_KEY = 'exnihilo_pvp_identity_v1';

export const VALID_AVATAR_IDS = [
  'cipher-fox',
  'kernel-bot',
  'query-knight',
  'retro-wizard',
  'data-ninja',
  'dba-owl',
  'neon-duck',
  'cyber-cat',
] as const;

export const VALID_ACCENT_COLORS = [
  '#2563eb',
  '#7c3aed',
  '#059669',
  '#d97706',
  '#e11d48',
  '#0891b2',
] as const;

export interface PvpPlayerIdentity {
  playerId: string;
  displayName: string;
  avatarId: string;
  accentColor: string;
}

export function sanitizePlayerName(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned || 'SQL Challenger';
}

export function sanitizeAvatarId(raw: string): string {
  return (VALID_AVATAR_IDS as readonly string[]).includes(raw) ? raw : VALID_AVATAR_IDS[0];
}

export function sanitizeAccentColor(raw: string): string {
  return (VALID_ACCENT_COLORS as readonly string[]).includes(raw) ? raw : VALID_ACCENT_COLORS[0];
}

function createStablePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `p-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadPvpIdentity(): PvpPlayerIdentity {
  if (typeof window === 'undefined') {
    return {
      playerId: createStablePlayerId(),
      displayName: 'SQL Challenger',
      avatarId: VALID_AVATAR_IDS[0],
      accentColor: VALID_ACCENT_COLORS[0],
    };
  }

  try {
    const raw = localStorage.getItem(PVP_IDENTITY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.playerId === 'string') {
        return {
          playerId: parsed.playerId,
          displayName: sanitizePlayerName(parsed.displayName),
          avatarId: sanitizeAvatarId(parsed.avatarId),
          accentColor: sanitizeAccentColor(parsed.accentColor),
        };
      }
    }
  } catch {}

  const fresh: PvpPlayerIdentity = {
    playerId: createStablePlayerId(),
    displayName: 'SQL Challenger',
    avatarId: VALID_AVATAR_IDS[0],
    accentColor: VALID_ACCENT_COLORS[0],
  };
  savePvpIdentity(fresh);
  return fresh;
}

export function savePvpIdentity(identity: PvpPlayerIdentity): PvpPlayerIdentity {
  const normalized: PvpPlayerIdentity = {
    playerId: identity.playerId || createStablePlayerId(),
    displayName: sanitizePlayerName(identity.displayName),
    avatarId: sanitizeAvatarId(identity.avatarId),
    accentColor: sanitizeAccentColor(identity.accentColor),
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PVP_IDENTITY_STORAGE_KEY, JSON.stringify(normalized));
    } catch {}
  }
  return normalized;
}

/**
 * apiQuota.ts — Client-Side BYOK & Shared Courtesy Quota Guard
 *
 * Security & Privacy Invariants:
 * - User API keys live ONLY in browser localStorage ('exnihilo_gemini_api_key').
 * - Never logged, never synced across devices, removable anytime.
 * - Users without their own key get 5 courtesy shared AI calls per local calendar day.
 */

const SHARED_CALLS_KEY = 'exnihilo_shared_calls';
const QUOTA_DATE_KEY = 'exnihilo_quota_date';
export const USER_API_KEY_STORAGE = 'exnihilo_gemini_api_key';
export const SHARED_DAILY_LIMIT = 5;

export const API_KEY_PRIVACY_DISCLOSURE =
  'Your API key is stored only in your browser\'s local storage on this device. It is never sent to our servers except to forward your request directly to Google. We do not log, store, or access your key. Remove it anytime with the button below.';

export function isValidGeminiKeyFormat(key: string): boolean {
  const trimmed = (key || '').trim();
  return /^AIza[0-9A-Za-z_-]{25,}$/.test(trimmed);
}

export function getUserApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = (localStorage.getItem(USER_API_KEY_STORAGE) || '').trim();
    if (!raw) return '';
    // Purge legacy/arbitrary non-Gemini strings so they can never bypass courtesy quota
    if (!isValidGeminiKeyFormat(raw)) {
      localStorage.removeItem(USER_API_KEY_STORAGE);
      return '';
    }
    return raw;
  } catch {
    return '';
  }
}

export function setUserApiKey(key: string): { ok: boolean; error?: string } {
  if (typeof window === 'undefined') return { ok: false, error: 'Browser storage unavailable' };
  try {
    const trimmed = key.trim();
    if (!trimmed) {
      localStorage.removeItem(USER_API_KEY_STORAGE);
      return { ok: true };
    }
    if (!isValidGeminiKeyFormat(trimmed)) {
      return {
        ok: false,
        error: 'Invalid format. Gemini API keys start with "AIza" (at least 29 characters).',
      };
    }
    localStorage.setItem(USER_API_KEY_STORAGE, trimmed);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to save key in local storage' };
  }
}

export async function verifyAndSaveUserApiKey(
  rawKey: string,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = (rawKey || '').trim();
  if (!trimmed) {
    removeUserApiKey();
    return { ok: true };
  }
  if (!isValidGeminiKeyFormat(trimmed)) {
    return {
      ok: false,
      error: 'Invalid format. Gemini API keys must start with "AIza" (at least 29 characters).',
    };
  }
  try {
    const res = await fetchFn('/api/validate-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userApiKey: trimmed }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.valid) {
      return {
        ok: false,
        error: data?.message || 'Google AI Studio rejected this key. Please verify and try again.',
      };
    }
    return setUserApiKey(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Could not reach key verification service while offline.',
    };
  }
}

export function removeUserApiKey(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(USER_API_KEY_STORAGE);
  } catch {
    // ignore
  }
}

export function hasUserApiKey(): boolean {
  return getUserApiKey().length > 0;
}

export function getMaskedApiKey(rawKey?: string): string {
  const key = (rawKey ?? getUserApiKey()).trim();
  if (!key) return '';
  if (key.length <= 4) return '•'.repeat(key.length);
  return '•'.repeat(Math.min(key.length - 4, 24)) + key.slice(-4);
}

// shortcut: localStorage-based courtesy quota, resets at midnight local time
export function getSharedCallsToday(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const today = new Date().toDateString();
    if (localStorage.getItem(QUOTA_DATE_KEY) !== today) {
      localStorage.setItem(QUOTA_DATE_KEY, today);
      localStorage.setItem(SHARED_CALLS_KEY, '0');
      return 0;
    }
    const parsed = parseInt(localStorage.getItem(SHARED_CALLS_KEY) || '0', 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function incrementSharedCalls(): void {
  if (typeof window === 'undefined') return;
  try {
    const today = new Date().toDateString();
    const current = getSharedCallsToday();
    localStorage.setItem(QUOTA_DATE_KEY, today);
    localStorage.setItem(SHARED_CALLS_KEY, String(current + 1));
  } catch {
    // ignore
  }
}

export function hasSharedCallsRemaining(): boolean {
  if (hasUserApiKey()) return true;
  return getSharedCallsToday() < SHARED_DAILY_LIMIT;
}

export function remainingSharedCalls(): number {
  if (hasUserApiKey()) return Infinity;
  return Math.max(0, SHARED_DAILY_LIMIT - getSharedCallsToday());
}

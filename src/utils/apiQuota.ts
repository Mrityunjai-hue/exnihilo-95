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

export function getUserApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (localStorage.getItem(USER_API_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setUserApiKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(USER_API_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(USER_API_KEY_STORAGE);
    }
  } catch {
    // ignore storage errors in restricted contexts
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

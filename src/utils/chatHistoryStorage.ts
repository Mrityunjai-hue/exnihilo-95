/**
 * chatHistoryStorage.ts — IndexedDB Persistence for Mobile PocketSQLChat
 * Seamlessly migrates existing localStorage('exnihilo_pocket_chat_history') data
 * while preserving the localStorage backup for zero-loss transition.
 */

const IDB_NAME = 'exnihilo-chat-v1';
const IDB_VERSION = 1;
const STORE_NAME = 'messages';
const RECORD_KEY = 'pocket_history';
const LEGACY_LS_KEY = 'exnihilo_pocket_chat_history';
const MAX_STORED_MESSAGES = 40;

function trimMessagesForStorage<T extends { result?: any }>(msgs: T[]): T[] {
  return msgs.slice(-MAX_STORED_MESSAGES).map((m) => ({
    ...m,
    result: m.result
      ? {
          columns: m.result.columns,
          rows: (m.result.rows || []).slice(0, 50),
          rowCount: m.result.rowCount,
          executionTimeMs: m.result.executionTimeMs,
          inferredTables: m.result.inferredTables,
          allResults: Array.isArray(m.result.allResults)
            ? m.result.allResults.map((r: any) => ({
                ...r,
                rows: (r.rows || []).slice(0, 50),
              }))
            : undefined,
        }
      : undefined,
  }));
}

export function readLegacyLocalStorageHistory<T>(): T[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = localStorage.getItem(LEGACY_LS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed as T[];
    }
  } catch {
    // ignore
  }
  return null;
}

function openChatDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open chat DB'));
  });
}

export async function loadChatHistory<T>(): Promise<T[] | null> {
  try {
    const db = await openChatDB();
    const idbData = await new Promise<T[] | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(RECORD_KEY);
      getReq.onsuccess = () => {
        const val = getReq.result;
        resolve(Array.isArray(val) && val.length > 0 ? (val as T[]) : null);
      };
      getReq.onerror = () => resolve(null);
    });
    db.close();
    if (idbData) return idbData;
  } catch {
    // fall through to localStorage backup
  }

  return readLegacyLocalStorageHistory<T>();
}

export async function saveChatHistory<T extends { result?: any }>(msgs: T[]): Promise<void> {
  if (typeof window === 'undefined') return;
  const trimmed = trimMessagesForStorage(msgs);

  // Keep localStorage backup updated as safety net during transition
  try {
    localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore 5MB quota exceeded cleanly — IndexedDB handles larger payloads
  }

  try {
    const db = await openChatDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(trimmed, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IDB errors gracefully
  }
}

export async function clearAllChatHistory(): Promise<void> {
  try {
    localStorage.removeItem(LEGACY_LS_KEY);
  } catch {
    // ignore
  }
  try {
    const db = await openChatDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

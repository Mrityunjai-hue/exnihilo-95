/**
 * src/engine/ml/core/modelWeightsCache.ts — Opt-In SHA-256 Verified IndexedDB Weight Cache
 *
 * Strictly downloads external model artifacts ONLY on explicit user action, verifies
 * pinned SHA-256 checksum via Web Crypto before caching, and keeps offline reuse clean.
 */

const DB_NAME = 'exnihilo_ml_weights_v1';
const STORE_NAME = 'blobs';

function bufToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto SHA-256 unavailable in this environment.');
  }
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bufToHex(digest);
}

function openWeightsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open weights cache DB.'));
  });
}

export async function getCachedWeightBlob(key: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openWeightsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as ArrayBuffer | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function putCachedWeightBlob(key: string, data: ArrayBuffer): Promise<void> {
  const db = await openWeightsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).put(data, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllCachedWeights(): Promise<void> {
  try {
    const db = await openWeightsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore when IndexedDB unavailable
  }
}

/** Downloads a binary model shard, verifies its exact SHA-256 hash, and caches in IndexedDB. */
export async function fetchVerifiedWeightBlob(opts: {
  cacheKey: string;
  url: string;
  expectedSha256: string;
  onProgress?: (loadedBytes: number, totalBytes: number) => void;
}): Promise<ArrayBuffer> {
  const cached = await getCachedWeightBlob(opts.cacheKey);
  if (cached) {
    const hash = await sha256Hex(cached);
    if (hash === opts.expectedSha256.toLowerCase()) return cached;
  }

  const res = await fetch(opts.url);
  if (!res.ok) throw new Error(`Failed to fetch model (${res.status}).`);
  const total = Number(res.headers.get('content-length') ?? 0);
  const reader = res.body?.getReader();
  let buf: ArrayBuffer;
  if (reader) {
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      opts.onProgress?.(loaded, total);
    }
    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    buf = merged.buffer;
  } else {
    buf = await res.arrayBuffer();
  }

  const hash = await sha256Hex(buf);
  if (hash !== opts.expectedSha256.toLowerCase()) {
    throw new Error(`SHA-256 mismatch for ${opts.cacheKey} — aborted for safety.`);
  }
  await putCachedWeightBlob(opts.cacheKey, buf);
  return buf;
}

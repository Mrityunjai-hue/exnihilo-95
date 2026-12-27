/**
 * workspaceFs.ts — Dynamic Virtual File System for ExNihilo Studio
 *
 * IndexedDB-backed in browsers (`exnihilo_vfs_v1`) with an automatic in-memory
 * fallback for SSR / Vitest / private browsing. Zero hardcoded mock files.
 */

export interface WorkspaceFsEntry {
  path: string; // normalized POSIX path starting with "/", e.g. "/queries/revenue.sql"
  name: string;
  kind: 'file' | 'folder';
  size?: number;
  updatedAt: string;
  ext?: string;
}

interface StoredVfsRecord extends WorkspaceFsEntry {
  content?: string | Uint8Array;
}

export interface WorkspaceFsAdapter {
  list(): Promise<WorkspaceFsEntry[]>;
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
  write(path: string, content: string | Uint8Array): Promise<WorkspaceFsEntry>;
  mkdir(path: string): Promise<WorkspaceFsEntry>;
  rename(oldPath: string, newPath: string): Promise<void>;
  remove(path: string): Promise<void>;
  duplicate(path: string): Promise<WorkspaceFsEntry>;
}

const DB_NAME = 'exnihilo_vfs_v1';
const STORE_NAME = 'entries';
const DB_VERSION = 1;
const MAX_BROWSER_FILE_BYTES = 25 * 1024 * 1024;

function notifyStorageChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('exnihilo-storage-changed'));
  }
}

export function normalizeVfsPath(raw: string): string {
  const cleaned = raw.replace(/\\/g, '/').replace(/\/+/g, '/').trim();
  const segments = cleaned.split('/').filter(Boolean);
  const safe: string[] = [];
  for (const seg of segments) {
    if (seg === '.') continue;
    if (seg === '..') throw new Error('Invalid path: parent traversal ("..") is not allowed.');
    safe.push(seg);
  }
  return safe.length === 0 ? '/' : `/${safe.join('/')}`;
}

export function getVfsBaseName(path: string): string {
  const norm = normalizeVfsPath(path);
  if (norm === '/') return '/';
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

export function getVfsParentDir(path: string): string {
  const norm = normalizeVfsPath(path);
  if (norm === '/') return '/';
  const idx = norm.lastIndexOf('/');
  return idx <= 0 ? '/' : norm.slice(0, idx);
}

export function getVfsExt(name: string): string | undefined {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return undefined;
  return name.slice(dot + 1).toLowerCase();
}

function byteSizeOf(content: string | Uint8Array): number {
  return typeof content === 'string' ? new TextEncoder().encode(content).byteLength : content.byteLength;
}

function stripContent(rec: StoredVfsRecord): WorkspaceFsEntry {
  return {
    path: rec.path,
    name: rec.name,
    kind: rec.kind,
    size: rec.size,
    updatedAt: rec.updatedAt,
    ext: rec.ext,
  };
}

function nextCopyPath(path: string, existingPaths: Set<string>): string {
  const dir = getVfsParentDir(path);
  const base = getVfsBaseName(path);
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const suffix = dot > 0 ? base.slice(dot) : '';
  for (let i = 1; i <= 99; i++) {
    const candidateName = i === 1 ? `${stem}_copy${suffix}` : `${stem}_copy_${i}${suffix}`;
    const candidate = dir === '/' ? `/${candidateName}` : `${dir}/${candidateName}`;
    if (!existingPaths.has(candidate)) return candidate;
  }
  return dir === '/' ? `/${stem}_${Date.now()}${suffix}` : `${dir}/${stem}_${Date.now()}${suffix}`;
}

export function createMemoryFsAdapter(): WorkspaceFsAdapter {
  const map = new Map<string, StoredVfsRecord>();

  const ensureParents = (path: string) => {
    const parts = normalizeVfsPath(path).split('/').filter(Boolean);
    let cur = '';
    for (let i = 0; i < parts.length - 1; i++) {
      cur = `${cur}/${parts[i]}`;
      if (!map.has(cur)) {
        map.set(cur, { path: cur, name: parts[i], kind: 'folder', updatedAt: new Date().toISOString() });
      }
    }
  };

  return {
    async list() {
      return Array.from(map.values()).map(stripContent);
    },
    async readText(path) {
      const rec = map.get(normalizeVfsPath(path));
      if (!rec || rec.kind !== 'file') throw new Error(`File not found: ${path}`);
      if (typeof rec.content === 'string') return rec.content;
      return new TextDecoder().decode(rec.content ?? new Uint8Array());
    },
    async readBytes(path) {
      const rec = map.get(normalizeVfsPath(path));
      if (!rec || rec.kind !== 'file') throw new Error(`File not found: ${path}`);
      if (rec.content instanceof Uint8Array) return rec.content;
      return new TextEncoder().encode(rec.content ?? '');
    },
    async write(path, content) {
      const norm = normalizeVfsPath(path);
      if (norm === '/') throw new Error('Cannot write file at root path "/".');
      const size = byteSizeOf(content);
      if (size > MAX_BROWSER_FILE_BYTES) {
        throw new Error(`File exceeds browser limit (${Math.round(MAX_BROWSER_FILE_BYTES / (1024 * 1024))} MB).`);
      }
      ensureParents(norm);
      const name = getVfsBaseName(norm);
      const rec: StoredVfsRecord = {
        path: norm,
        name,
        kind: 'file',
        size,
        ext: getVfsExt(name),
        updatedAt: new Date().toISOString(),
        content,
      };
      map.set(norm, rec);
      return stripContent(rec);
    },
    async mkdir(path) {
      const norm = normalizeVfsPath(path);
      if (norm === '/') throw new Error('Root folder already exists.');
      ensureParents(norm);
      const existing = map.get(norm);
      if (existing) return stripContent(existing);
      const rec: StoredVfsRecord = {
        path: norm,
        name: getVfsBaseName(norm),
        kind: 'folder',
        updatedAt: new Date().toISOString(),
      };
      map.set(norm, rec);
      return stripContent(rec);
    },
    async rename(oldPath, newPath) {
      const from = normalizeVfsPath(oldPath);
      const to = normalizeVfsPath(newPath);
      if (from === '/' || to === '/') throw new Error('Cannot rename root directory.');
      if (from === to) return;
      if (to.startsWith(`${from}/`)) throw new Error('Cannot move a folder into itself.');
      const source = map.get(from);
      if (!source) throw new Error(`Path not found: ${oldPath}`);
      if (map.has(to)) throw new Error(`Target already exists: ${newPath}`);
      ensureParents(to);
      const updates: Array<[string, StoredVfsRecord]> = [];
      for (const [k, v] of Array.from(map.entries())) {
        if (k === from || (source.kind === 'folder' && k.startsWith(`${from}/`))) {
          const nextKey = k === from ? to : `${to}${k.slice(from.length)}`;
          const nextName = getVfsBaseName(nextKey);
          map.delete(k);
          updates.push([
            nextKey,
            {
              ...v,
              path: nextKey,
              name: nextName,
              ext: v.kind === 'file' ? getVfsExt(nextName) : undefined,
              updatedAt: new Date().toISOString(),
            },
          ]);
        }
      }
      for (const [k, v] of updates) map.set(k, v);
    },
    async remove(path) {
      const norm = normalizeVfsPath(path);
      for (const k of Array.from(map.keys())) {
        if (k === norm || k.startsWith(`${norm}/`)) map.delete(k);
      }
    },
    async duplicate(path) {
      const norm = normalizeVfsPath(path);
      const rec = map.get(norm);
      if (!rec || rec.kind !== 'file') throw new Error(`File not found: ${path}`);
      const copyPath = nextCopyPath(norm, new Set(map.keys()));
      return this.write(copyPath, rec.content ?? '');
    },
  };
}

function openVfsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'path' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open workspace IndexedDB'));
  });
}

function txPromise<T>(tx: IDBTransaction, req?: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    if (req) {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
    } else {
      tx.oncomplete = () => resolve(undefined as T);
    }
  });
}

function createIndexedDbFsAdapter(): WorkspaceFsAdapter {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const fallback = createMemoryFsAdapter();
  const hasIndexedDb = () => typeof indexedDB !== 'undefined';
  const getDb = () => {
    if (!dbPromise) dbPromise = openVfsDb();
    return dbPromise;
  };

  const getAllRecords = async (): Promise<StoredVfsRecord[]> => {
    const db = await getDb();
    const tx = db.transaction(STORE_NAME, 'readonly');
    return txPromise(tx, tx.objectStore(STORE_NAME).getAll() as IDBRequest<StoredVfsRecord[]>);
  };

  const ensureParentFolders = async (path: string, store: IDBObjectStore, existing: Set<string>) => {
    const parts = normalizeVfsPath(path).split('/').filter(Boolean);
    let cur = '';
    for (let i = 0; i < parts.length - 1; i++) {
      cur = `${cur}/${parts[i]}`;
      if (!existing.has(cur)) {
        existing.add(cur);
        store.put({
          path: cur,
          name: parts[i],
          kind: 'folder',
          updatedAt: new Date().toISOString(),
        } satisfies StoredVfsRecord);
      }
    }
  };

  return {
    async list() {
      if (!hasIndexedDb()) return fallback.list();
      try {
        return (await getAllRecords()).map(stripContent);
      } catch {
        return fallback.list();
      }
    },
    async readText(path) {
      if (!hasIndexedDb()) return fallback.readText(path);
      const norm = normalizeVfsPath(path);
      const db = await getDb();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const rec = await txPromise(tx, tx.objectStore(STORE_NAME).get(norm) as IDBRequest<StoredVfsRecord | undefined>);
      if (!rec || rec.kind !== 'file') throw new Error(`File not found: ${path}`);
      if (typeof rec.content === 'string') return rec.content;
      return new TextDecoder().decode(rec.content ?? new Uint8Array());
    },
    async readBytes(path) {
      if (!hasIndexedDb()) return fallback.readBytes(path);
      const norm = normalizeVfsPath(path);
      const db = await getDb();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const rec = await txPromise(tx, tx.objectStore(STORE_NAME).get(norm) as IDBRequest<StoredVfsRecord | undefined>);
      if (!rec || rec.kind !== 'file') throw new Error(`File not found: ${path}`);
      if (rec.content instanceof Uint8Array) return rec.content;
      return new TextEncoder().encode(rec.content ?? '');
    },
    async write(path, content) {
      if (!hasIndexedDb()) return fallback.write(path, content);
      const norm = normalizeVfsPath(path);
      if (norm === '/') throw new Error('Cannot write file at root path "/".');
      const size = byteSizeOf(content);
      if (size > MAX_BROWSER_FILE_BYTES) {
        throw new Error(`File exceeds browser limit (${Math.round(MAX_BROWSER_FILE_BYTES / (1024 * 1024))} MB).`);
      }
      const all = await getAllRecords();
      const existing = new Set(all.map((r) => r.path));
      const name = getVfsBaseName(norm);
      const rec: StoredVfsRecord = {
        path: norm,
        name,
        kind: 'file',
        size,
        ext: getVfsExt(name),
        updatedAt: new Date().toISOString(),
        content,
      };
      const db = await getDb();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      await ensureParentFolders(norm, store, existing);
      store.put(rec);
      await txPromise(tx);
      notifyStorageChanged();
      return stripContent(rec);
    },
    async mkdir(path) {
      if (!hasIndexedDb()) return fallback.mkdir(path);
      const norm = normalizeVfsPath(path);
      if (norm === '/') throw new Error('Root folder already exists.');
      const all = await getAllRecords();
      const existing = new Set(all.map((r) => r.path));
      const prev = all.find((r) => r.path === norm);
      if (prev) return stripContent(prev);
      const rec: StoredVfsRecord = {
        path: norm,
        name: getVfsBaseName(norm),
        kind: 'folder',
        updatedAt: new Date().toISOString(),
      };
      const db = await getDb();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      await ensureParentFolders(norm, store, existing);
      store.put(rec);
      await txPromise(tx);
      notifyStorageChanged();
      return stripContent(rec);
    },
    async rename(oldPath, newPath) {
      if (!hasIndexedDb()) return fallback.rename(oldPath, newPath);
      const from = normalizeVfsPath(oldPath);
      const to = normalizeVfsPath(newPath);
      if (from === '/' || to === '/') throw new Error('Cannot rename root directory.');
      if (from === to) return;
      if (to.startsWith(`${from}/`)) throw new Error('Cannot move a folder into itself.');
      const all = await getAllRecords();
      const source = all.find((r) => r.path === from);
      if (!source) throw new Error(`Path not found: ${oldPath}`);
      if (all.some((r) => r.path === to)) throw new Error(`Target already exists: ${newPath}`);
      const existing = new Set(all.map((r) => r.path));
      const db = await getDb();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      await ensureParentFolders(to, store, existing);
      for (const rec of all) {
        if (rec.path === from || (source.kind === 'folder' && rec.path.startsWith(`${from}/`))) {
          const nextPath = rec.path === from ? to : `${to}${rec.path.slice(from.length)}`;
          const nextName = getVfsBaseName(nextPath);
          store.delete(rec.path);
          store.put({
            ...rec,
            path: nextPath,
            name: nextName,
            ext: rec.kind === 'file' ? getVfsExt(nextName) : undefined,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      await txPromise(tx);
      notifyStorageChanged();
    },
    async remove(path) {
      if (!hasIndexedDb()) return fallback.remove(path);
      const norm = normalizeVfsPath(path);
      const all = await getAllRecords();
      const db = await getDb();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const rec of all) {
        if (rec.path === norm || rec.path.startsWith(`${norm}/`)) store.delete(rec.path);
      }
      await txPromise(tx);
      notifyStorageChanged();
    },
    async duplicate(path) {
      if (!hasIndexedDb()) return fallback.duplicate(path);
      const norm = normalizeVfsPath(path);
      const all = await getAllRecords();
      const rec = all.find((r) => r.path === norm);
      if (!rec || rec.kind !== 'file') throw new Error(`File not found: ${path}`);
      const copyPath = nextCopyPath(norm, new Set(all.map((r) => r.path)));
      return this.write(copyPath, rec.content ?? '');
    },
  };
}

let singleton: WorkspaceFsAdapter | null = null;
export function getWorkspaceFs(): WorkspaceFsAdapter {
  if (!singleton) singleton = createIndexedDbFsAdapter();
  return singleton;
}

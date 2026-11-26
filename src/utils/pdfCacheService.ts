import { isCloudFileUrl, resolveCloudFileToObjectUrl } from './cloudFileStorage';
import { extractDriveFileId, extractGoogleDriveResourceKey } from './driveUtils';

const IDB_NAME = 'sapro_pdf_cache_v1';
const IDB_STORE = 'pdfs';
const MAX_IDB_ITEM_BYTES = 25 * 1024 * 1024; // Cache PDFs up to 25 MB on device
const MAX_IDB_TOTAL_BYTES = 120 * 1024 * 1024; // 120 MB LRU device disk quota
const MAX_RAM_TOTAL_BYTES = 64 * 1024 * 1024; // 64 MB RAM Blob-URL LRU cap

interface CachedPdfRecord {
  key: string;
  blob: Blob;
  byteSize: number;
  updatedAt: number;
  lastAccess: number;
}

interface RamPdfEntry {
  objectUrl: string;
  byteSize: number;
  lastAccess: number;
}

const ramObjectUrls = new Map<string, RamPdfEntry>();
let ramTotalBytes = 0;

const inflightCacheDownloads = new Map<
  string,
  Promise<{ ok: boolean; objectUrl?: string; status?: number }>
>();
const prefetchedKeys = new Set<string>();
let activePrefetchCount = 0;
const MAX_CONCURRENT_PREFETCHES = 2;
const prefetchQueue: Array<() => Promise<void>> = [];

// Remember whether the host provides the /api/pdf/stream proxy (static Netlify serves index.html)
let backendPdfProxyState: boolean | null = null;

export function isBackendPdfProxyAvailable(): boolean | null {
  return backendPdfProxyState;
}

export function extractGoogleDocKind(
  url: string | undefined | null
): 'file' | 'document' | 'spreadsheets' | 'presentation' {
  if (!url) return 'file';
  const m = url.match(/docs\.google\.com\/(document|spreadsheets|presentation)\//i);
  const kind = m?.[1]?.toLowerCase();
  if (kind === 'document' || kind === 'spreadsheets' || kind === 'presentation') {
    return kind;
  }
  return 'file';
}

function isLikelyExternalPdfUrl(clean: string): boolean {
  if (!/^https?:\/\//i.test(clean)) return false;
  if (/\/folders\//i.test(clean)) return false;
  if (/\.pdf(?:$|[?#&%])/i.test(clean) || /%2f[^?]*\.pdf/i.test(clean)) return true;
  return false;
}

export function buildPdfCacheKey(rawUrl: string | undefined | null): string {
  const clean = (rawUrl || '').trim();
  if (!clean || /\/folders\//i.test(clean)) return '';
  if (isCloudFileUrl(clean)) {
    const withoutScheme = clean.replace(/^cloudfile:\/\//i, '');
    const [rawFileId] = withoutScheme.split('?');
    return `cloud:${rawFileId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  }
  const driveId = extractDriveFileId(clean);
  if (driveId) {
    const docType = extractGoogleDocKind(clean);
    return `drive:${driveId}:${docType}`;
  }
  if (isLikelyExternalPdfUrl(clean)) {
    return `url:${clean}`;
  }
  return '';
}

export function buildPdfStreamProxyUrl(
  rawUrl: string | undefined | null,
  options?: {
    fileId?: string;
    resourceKey?: string;
    ticket?: string;
  }
): string {
  if (backendPdfProxyState === false) return '';
  const clean = (rawUrl || '').trim();
  if (!clean || isCloudFileUrl(clean) || /\/folders\//i.test(clean)) return '';

  const driveId = (options?.fileId || extractDriveFileId(clean) || '').trim();
  if (driveId) {
    const docType = extractGoogleDocKind(clean);
    const rk = (options?.resourceKey || extractGoogleDriveResourceKey(clean) || '').trim();
    const params = new URLSearchParams({ id: driveId, docType });
    if (rk) params.set('rk', rk);
    if (options?.ticket?.trim()) params.set('ticket', options.ticket.trim());
    return `/api/pdf/stream?${params.toString()}`;
  }

  if (/^https?:\/\//i.test(clean)) {
    const params = new URLSearchParams({ url: clean });
    return `/api/pdf/stream?${params.toString()}`;
  }

  return '';
}

function storeRamObjectUrl(cacheKey: string, blob: Blob): string {
  const existing = ramObjectUrls.get(cacheKey);
  if (existing) {
    existing.lastAccess = Date.now();
    ramObjectUrls.delete(cacheKey);
    ramObjectUrls.set(cacheKey, existing);
    return existing.objectUrl;
  }

  while (ramTotalBytes + blob.size > MAX_RAM_TOTAL_BYTES && ramObjectUrls.size > 0) {
    const oldestKey = ramObjectUrls.keys().next().value;
    if (!oldestKey) break;
    const oldEntry = ramObjectUrls.get(oldestKey);
    if (oldEntry) {
      ramTotalBytes -= oldEntry.byteSize;
      try {
        URL.revokeObjectURL(oldEntry.objectUrl);
      } catch {}
    }
    ramObjectUrls.delete(oldestKey);
  }

  const objectUrl = URL.createObjectURL(blob);
  ramObjectUrls.set(cacheKey, {
    objectUrl,
    byteSize: blob.size,
    lastAccess: Date.now()
  });
  ramTotalBytes += blob.size;
  return objectUrl;
}

export function getCachedPdfObjectUrlSync(cacheKey: string): string {
  if (!cacheKey) return '';
  const entry = ramObjectUrls.get(cacheKey);
  if (!entry) return '';
  entry.lastAccess = Date.now();
  ramObjectUrls.delete(cacheKey);
  ramObjectUrls.set(cacheKey, entry);
  return entry.objectUrl;
}

function openPdfIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getPdfRecordFromIdb(cacheKey: string): Promise<CachedPdfRecord | null> {
  const db = await openPdfIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(cacheKey);
      req.onsuccess = () => {
        const res = req.result as CachedPdfRecord | undefined;
        resolve(res && res.blob instanceof Blob ? res : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function touchPdfIdbAccess(record: CachedPdfRecord): Promise<void> {
  const db = await openPdfIdb();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put({ ...record, lastAccess: Date.now() });
  } catch {
    // Ignore non-critical touch failure
  }
}

async function savePdfBlobToIdb(cacheKey: string, blob: Blob): Promise<void> {
  if (!cacheKey || blob.size <= 0 || blob.size > MAX_IDB_ITEM_BYTES) return;
  const db = await openPdfIdb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const now = Date.now();
      store.put({
        key: cacheKey,
        blob,
        byteSize: blob.size,
        updatedAt: now,
        lastAccess: now
      } satisfies CachedPdfRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  // Enforce bounded LRU quota asynchronously
  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const getAllReq = store.getAll();
    getAllReq.onsuccess = () => {
      const records = (getAllReq.result as CachedPdfRecord[]) || [];
      let total = records.reduce((acc, r) => acc + (r.byteSize || 0), 0);
      if (total <= MAX_IDB_TOTAL_BYTES) return;
      records.sort((a, b) => (a.lastAccess || 0) - (b.lastAccess || 0));
      for (const rec of records) {
        if (total <= MAX_IDB_TOTAL_BYTES) break;
        if (rec.key === cacheKey) continue;
        store.delete(rec.key);
        total -= rec.byteSize || 0;
      }
    };
  } catch {
    // Ignore eviction error cleanly
  }
}

export async function getCachedPdfObjectUrl(cacheKey: string): Promise<string> {
  if (!cacheKey) return '';
  const syncUrl = getCachedPdfObjectUrlSync(cacheKey);
  if (syncUrl) return syncUrl;

  const rec = await getPdfRecordFromIdb(cacheKey);
  if (!rec) return '';

  void touchPdfIdbAccess(rec);
  return storeRamObjectUrl(cacheKey, rec.blob);
}

async function isValidPdfBlob(blob: Blob): Promise<boolean> {
  if (!blob || blob.size < 64 || blob.size > MAX_IDB_ITEM_BYTES) return false;
  const head = await blob.slice(0, 16).text().catch(() => '');
  return head.includes('%PDF-');
}

export async function cachePdfFromUrl(
  cacheKey: string,
  fetchUrl: string,
  timeoutMs = 18000
): Promise<{ ok: boolean; objectUrl?: string; status?: number }> {
  if (!cacheKey || !fetchUrl) return { ok: false };

  const syncCached = getCachedPdfObjectUrlSync(cacheKey);
  if (syncCached) return { ok: true, objectUrl: syncCached, status: 200 };

  const existing = inflightCacheDownloads.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<{ ok: boolean; objectUrl?: string; status?: number }> => {
    const idbExisting = await getCachedPdfObjectUrl(cacheKey);
    if (idbExisting) return { ok: true, objectUrl: idbExisting, status: 200 };

    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);

    try {
      const resp = await fetch(fetchUrl, {
        method: 'GET',
        credentials: 'same-origin',
        signal: ctrl.signal
      });

      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (fetchUrl.startsWith('/api/pdf/stream') && ct.includes('text/html')) {
        backendPdfProxyState = false;
        return { ok: false, status: resp.status };
      }
      if (fetchUrl.startsWith('/api/pdf/stream') && (resp.ok || resp.status === 403 || resp.status === 422)) {
        backendPdfProxyState = true;
      }

      if (!resp.ok) {
        return { ok: false, status: resp.status };
      }

      if (ct && !ct.includes('pdf') && !ct.includes('octet-stream')) {
        return { ok: false, status: resp.status };
      }

      const contentLen = Number(resp.headers.get('content-length') || 0);
      if (contentLen > MAX_IDB_ITEM_BYTES) {
        return { ok: false, status: resp.status };
      }

      const rawBlob = await resp.blob();
      const valid = await isValidPdfBlob(rawBlob);
      if (!valid) {
        return { ok: false, status: resp.status };
      }

      const pdfBlob =
        rawBlob.type === 'application/pdf'
          ? rawBlob
          : new Blob([rawBlob], { type: 'application/pdf' });

      const objectUrl = storeRamObjectUrl(cacheKey, pdfBlob);
      void savePdfBlobToIdb(cacheKey, pdfBlob);
      return { ok: true, objectUrl, status: resp.status };
    } catch {
      return { ok: false };
    } finally {
      window.clearTimeout(timer);
      inflightCacheDownloads.delete(cacheKey);
    }
  })();

  inflightCacheDownloads.set(cacheKey, task);
  return task;
}

function runNextPrefetch() {
  while (activePrefetchCount < MAX_CONCURRENT_PREFETCHES && prefetchQueue.length > 0) {
    const job = prefetchQueue.shift();
    if (!job) break;
    activePrefetchCount++;
    void job().finally(() => {
      activePrefetchCount = Math.max(0, activePrefetchCount - 1);
      runNextPrefetch();
    });
  }
}

export function prefetchPdfMaterial(
  rawUrl: string | undefined | null,
  priority: 'hover' | 'idle' = 'idle'
): void {
  const clean = (rawUrl || '').trim();
  if (!clean) return;

  if (priority === 'idle' && typeof navigator !== 'undefined') {
    const conn = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
      return;
    }
  }

  const cacheKey = buildPdfCacheKey(clean);
  if (!cacheKey || getCachedPdfObjectUrlSync(cacheKey)) return;
  if (prefetchedKeys.has(cacheKey)) return;
  prefetchedKeys.add(cacheKey);

  prefetchQueue.push(async () => {
    try {
      if (isCloudFileUrl(clean)) {
        await resolveCloudFileToObjectUrl(clean);
        return;
      }

      const existing = await getCachedPdfObjectUrl(cacheKey);
      if (existing) return;

      if (backendPdfProxyState === false) return;
      const proxyUrl = buildPdfStreamProxyUrl(clean);
      if (!proxyUrl) return;

      await cachePdfFromUrl(cacheKey, proxyUrl, priority === 'hover' ? 15000 : 12000);
    } catch {
      // Never surface background prefetch errors
    }
  });

  runNextPrefetch();
}

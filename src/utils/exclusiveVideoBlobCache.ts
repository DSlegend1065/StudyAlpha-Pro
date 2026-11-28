import {
  buildDirectDriveDownloadUrl,
  buildDriveProxyStreamUrl,
  buildWorkerStreamUrl,
  extractDriveFileId,
  resolveMediaUrl
} from './driveUtils';
import {
  getCloudFileObjectUrlSync,
  isCloudFileUrl,
  resolveCloudFileToObjectUrl
} from './cloudFileStorage';
import {
  getCachedWorkerHealthSync,
  getStoredWorkerBaseUrl,
  probeWorkerHealth
} from '../services/streamingConfigService';
import {
  getAccessTokenSync,
  getCachedBackendDriveStreamTicketSync,
  isSameOriginDriveBackendLikelyAvailable
} from '../services/googleWorkspaceService';
import { isSlowConnection } from './networkAdaptation';

const CACHE_STORAGE_NAME = 'sapro-exclusive-video-blobs-v1';
const IDB_NAME = 'sapro_exclusive_video_idb_v1';
const IDB_STORE = 'video_blobs';
const CACHE_URL_ORIGIN = 'https://sapro-exclusive-cache.local/v1/';

const MAX_SINGLE_BLOB_BYTES = 95 * 1024 * 1024; // 95 MB cap per cached exclusive video
const MAX_CACHE_ENTRIES = 10; // Keep up to 10 exclusive videos in persistent browser cache
const MAX_MEMORY_ENTRIES = 14;
const FAILED_COOLDOWN_MS = 2 * 60 * 1000;

export interface CachedExclusiveVideoEntry {
  objectUrl: string;
  mimeType: string;
  size: number;
  cachedAt: number;
  source: 'memory' | 'cache-storage' | 'idb' | 'network' | 'cloudfile';
}

const MEMORY_CACHE = new Map<string, CachedExclusiveVideoEntry>();
const INFLIGHT_PREWARMS = new Map<string, Promise<CachedExclusiveVideoEntry | null>>();
const FAILED_ATTEMPTS = new Map<string, number>();

export function normalizeExclusiveVideoCacheKey(rawUrl: string): string {
  const clean = (rawUrl || '').trim();
  if (!clean) return '';

  if (isCloudFileUrl(clean)) {
    const withoutScheme = clean.replace(/^cloudfile:\/\//i, '');
    const [fileId] = withoutScheme.split('?');
    return `cloudfile:${(fileId || '').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  }

  const driveId = extractDriveFileId(clean);
  if (driveId) {
    return `gdrive:${driveId}`;
  }

  return `url:${clean}`;
}

function buildSyntheticCacheUrl(cacheKey: string): string {
  return `${CACHE_URL_ORIGIN}${encodeURIComponent(cacheKey)}`;
}

let isExclusivePrewarmPaused = false;
let batchPrewarmAbort: AbortController | null = null;

export function pauseExclusiveBackgroundPrewarm(): void {
  isExclusivePrewarmPaused = true;
  if (batchPrewarmAbort) {
    try {
      batchPrewarmAbort.abort();
    } catch {}
    batchPrewarmAbort = null;
  }
}

export function resumeExclusiveBackgroundPrewarm(): void {
  isExclusivePrewarmPaused = false;
}

function isDataSaverActive(): boolean {
  try {
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    return Boolean(nav?.connection?.saveData) || isSlowConnection();
  } catch {
    return false;
  }
}

function isCacheApiAvailable(): boolean {
  return typeof window !== 'undefined' && 'caches' in window && typeof window.caches?.open === 'function';
}

function setMemoryEntry(cacheKey: string, entry: CachedExclusiveVideoEntry): void {
  if (MEMORY_CACHE.has(cacheKey)) {
    MEMORY_CACHE.delete(cacheKey);
  }
  MEMORY_CACHE.set(cacheKey, entry);

  while (MEMORY_CACHE.size > MAX_MEMORY_ENTRIES) {
    const oldestKey = MEMORY_CACHE.keys().next().value;
    if (!oldestKey) break;
    MEMORY_CACHE.delete(oldestKey);
  }
}

function openExclusiveIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readBlobFromIdb(cacheKey: string): Promise<{ blob: Blob; mimeType: string } | null> {
  const database = await openExclusiveIdb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(cacheKey);
      req.onsuccess = () => {
        const val = req.result as { blob?: Blob; mimeType?: string } | Blob | undefined;
        if (val instanceof Blob && val.size > 4096) {
          resolve({ blob: val, mimeType: val.type || 'video/mp4' });
        } else if (val && typeof val === 'object' && 'blob' in val && val.blob instanceof Blob && val.blob.size > 4096) {
          resolve({ blob: val.blob, mimeType: val.mimeType || val.blob.type || 'video/mp4' });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeBlobToIdb(cacheKey: string, blob: Blob, mimeType: string): Promise<void> {
  const database = await openExclusiveIdb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put({ blob, mimeType, cachedAt: Date.now() }, cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function readBlobFromCacheStorage(
  cacheKey: string
): Promise<{ blob: Blob; mimeType: string } | null> {
  if (!isCacheApiAvailable()) return null;
  try {
    const cache = await window.caches.open(CACHE_STORAGE_NAME);
    const match = await cache.match(buildSyntheticCacheUrl(cacheKey));
    if (!match) return null;
    const blob = await match.blob();
    if (!blob || blob.size < 4096) return null;
    const mimeType =
      match.headers.get('Content-Type') || blob.type || 'video/mp4';
    return { blob, mimeType };
  } catch {
    return null;
  }
}

async function writeBlobToCacheStorage(
  cacheKey: string,
  blob: Blob,
  mimeType: string
): Promise<boolean> {
  if (!isCacheApiAvailable()) return false;
  try {
    const cache = await window.caches.open(CACHE_STORAGE_NAME);
    const reqUrl = buildSyntheticCacheUrl(cacheKey);
    const response = new Response(blob, {
      status: 200,
      headers: {
        'Content-Type': mimeType || 'video/mp4',
        'Content-Length': String(blob.size),
        'X-Cached-At': String(Date.now())
      }
    });
    await cache.put(reqUrl, response);

    // LRU prune older entries beyond MAX_CACHE_ENTRIES
    const keys = await cache.keys();
    if (keys.length > MAX_CACHE_ENTRIES) {
      const toRemoveCount = keys.length - MAX_CACHE_ENTRIES;
      for (let i = 0; i < toRemoveCount; i++) {
        if (keys[i].url !== reqUrl) {
          await cache.delete(keys[i]).catch(() => {});
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

function isLikelyHtmlOrTextBytes(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 4) return true;
  let offset = 0;
  while (offset < Math.min(bytes.length, 32) && (bytes[offset] === 0x20 || bytes[offset] === 0x09 || bytes[offset] === 0x0a || bytes[offset] === 0x0d)) {
    offset++;
  }
  const slice = bytes.subarray(offset, offset + 16);
  let ascii = '';
  for (let i = 0; i < slice.length; i++) {
    ascii += String.fromCharCode(slice[i]);
  }
  const lower = ascii.toLowerCase();
  return (
    lower.startsWith('<!doc') ||
    lower.startsWith('<html') ||
    lower.startsWith('<head') ||
    lower.startsWith('<script') ||
    lower.startsWith('{"error') ||
    lower.startsWith('{"ok":false')
  );
}

function isValidVideoContentType(ct: string): boolean {
  const lower = (ct || '').toLowerCase();
  if (!lower) return true; // Rely on magic bytes if header omitted
  if (
    lower.includes('text/html') ||
    lower.includes('application/json') ||
    lower.includes('text/plain') ||
    lower.includes('application/xml') ||
    lower.includes('text/xml')
  ) {
    return false;
  }
  return (
    lower.startsWith('video/') ||
    lower.startsWith('audio/') ||
    lower.includes('octet-stream') ||
    lower.includes('mp4') ||
    lower.includes('webm') ||
    lower.includes('matroska') ||
    lower.includes('quicktime') ||
    lower.includes('mp2t')
  );
}

/**
 * Tier 1: Synchronous 0ms lookup for already pre-warmed Exclusive Content video blobs in RAM.
 */
export function getPrewarmedExclusiveVideoUrlSync(
  rawUrl?: string | null
): CachedExclusiveVideoEntry | null {
  if (!rawUrl || !rawUrl.trim()) return null;

  if (isCloudFileUrl(rawUrl)) {
    const cloudHit = getCloudFileObjectUrlSync(rawUrl);
    if (cloudHit?.objectUrl) {
      return {
        objectUrl: cloudHit.objectUrl,
        mimeType: cloudHit.mimeType || 'video/mp4',
        size: 0,
        cachedAt: Date.now(),
        source: 'cloudfile'
      };
    }
  }

  const key = normalizeExclusiveVideoCacheKey(rawUrl);
  if (!key) return null;
  const hit = MEMORY_CACHE.get(key);
  if (!hit) return null;

  // Refresh LRU recency
  MEMORY_CACHE.delete(key);
  MEMORY_CACHE.set(key, hit);
  return hit;
}

/**
 * Tier 1 + Tier 2: Browser cache-first lookup (Memory -> Cache Storage -> IndexedDB).
 * Returns a ready-to-play `blob:` URL without touching the network if already cached.
 */
export async function getCachedExclusiveVideoBlob(
  rawUrl?: string | null
): Promise<CachedExclusiveVideoEntry | null> {
  if (!rawUrl || !rawUrl.trim()) return null;

  const syncHit = getPrewarmedExclusiveVideoUrlSync(rawUrl);
  if (syncHit) return syncHit;

  const key = normalizeExclusiveVideoCacheKey(rawUrl);
  if (!key) return null;

  // Check persistent Cache Storage first
  const cacheHit = await readBlobFromCacheStorage(key);
  if (cacheHit) {
    const objectUrl = URL.createObjectURL(cacheHit.blob);
    const entry: CachedExclusiveVideoEntry = {
      objectUrl,
      mimeType: cacheHit.mimeType,
      size: cacheHit.blob.size,
      cachedAt: Date.now(),
      source: 'cache-storage'
    };
    setMemoryEntry(key, entry);
    return entry;
  }

  // Fallback to IndexedDB store
  const idbHit = await readBlobFromIdb(key);
  if (idbHit) {
    const objectUrl = URL.createObjectURL(idbHit.blob);
    const entry: CachedExclusiveVideoEntry = {
      objectUrl,
      mimeType: idbHit.mimeType,
      size: idbHit.blob.size,
      cachedAt: Date.now(),
      source: 'idb'
    };
    setMemoryEntry(key, entry);
    return entry;
  }

  return null;
}

async function buildCandidateFetchTargets(
  rawUrl: string,
  workerBaseUrl?: string
): Promise<Array<{ url: string; headers?: Record<string, string> }>> {
  const clean = rawUrl.trim();
  const targets: Array<{ url: string; headers?: Record<string, string> }> = [];
  const media = resolveMediaUrl(clean);

  if (media.type === 'youtube') {
    return targets;
  }

  if (media.type === 'gdrive' && media.fileId) {
    const fileId = media.fileId;
    const rk = media.resourceKey;

    // 1. Prefer verified Cloudflare Worker with raw=1 (full binary stream with CORS)
    const configuredWorker = (workerBaseUrl || getStoredWorkerBaseUrl() || '').trim();
    if (configuredWorker) {
      let workerOk = false;
      const syncHealth = getCachedWorkerHealthSync(configuredWorker);
      if (syncHealth.checked) {
        workerOk = syncHealth.ok;
      } else {
        const probe = await probeWorkerHealth(configuredWorker).catch(() => ({ ok: false }));
        workerOk = probe.ok;
      }
      if (workerOk) {
        const workerUrl = buildWorkerStreamUrl(configuredWorker, fileId, rk);
        if (workerUrl) {
          targets.push({
            url: `${workerUrl}${workerUrl.includes('?') ? '&' : '?'}raw=1`
          });
        }
      }
    }

    // 2. Same-origin backend Drive range proxy (if running on full-stack server)
    if (isSameOriginDriveBackendLikelyAvailable()) {
      const ticket = getCachedBackendDriveStreamTicketSync();
      const proxyUrl = buildDriveProxyStreamUrl(fileId, rk, ticket || undefined);
      if (proxyUrl) {
        targets.push({ url: proxyUrl });
      }
    }

    // 3. Authenticated Google Drive API media download if OAuth token exists
    const token = getAccessTokenSync();
    if (token) {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`
      };
      if (rk) {
        headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${rk}`;
      }
      targets.push({
        url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        headers
      });
    }

    // 4. Direct Drive download URL fallback (if CORS is permitted by browser/proxy)
    targets.push({ url: buildDirectDriveDownloadUrl(fileId, rk) });
    return targets;
  }

  // Direct MP4/WebM or external CDN video link
  if (/^https?:\/\//i.test(clean)) {
    targets.push({ url: media.directStreamUrl || clean });
  }

  return targets;
}

async function fetchVideoBlobSafely(
  target: { url: string; headers?: Record<string, string> },
  options?: {
    signal?: AbortSignal;
    onProgress?: (pct: number) => void;
    maxBytes?: number;
  }
): Promise<{ blob: Blob; mimeType: string } | null> {
  const maxBytes = options?.maxBytes || MAX_SINGLE_BLOB_BYTES;
  const ctrl = new AbortController();
  const timeoutId = window.setTimeout(() => ctrl.abort(), 35000);

  const onExternalAbort = () => ctrl.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      window.clearTimeout(timeoutId);
      return null;
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const resp = await fetch(target.url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      headers: target.headers,
      signal: ctrl.signal
    });

    if (!resp.ok) {
      try {
        await resp.body?.cancel();
      } catch {}
      return null;
    }

    const contentType = (resp.headers.get('content-type') || '').trim();
    if (!isValidVideoContentType(contentType)) {
      try {
        await resp.body?.cancel();
      } catch {}
      return null;
    }

    const clHeader = resp.headers.get('content-length');
    const expectedBytes = clHeader ? Number(clHeader) : 0;
    if (Number.isFinite(expectedBytes) && expectedBytes > maxBytes) {
      // Too large for full-blob browser caching; let native range streamer handle it cleanly
      try {
        await resp.body?.cancel();
      } catch {}
      return null;
    }

    if (!resp.body) {
      const blob = await resp.blob();
      if (blob.size < 4096 || blob.size > maxBytes) return null;
      const headBytes = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
      if (isLikelyHtmlOrTextBytes(headBytes)) return null;
      const finalMime =
        contentType && !contentType.includes('octet-stream') ? contentType : 'video/mp4';
      return {
        blob: blob.type ? blob : new Blob([blob], { type: finalMime }),
        mimeType: finalMime
      };
    }

    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalReceived = 0;
    let verifiedHeader = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      if (!verifiedHeader) {
        verifiedHeader = true;
        if (isLikelyHtmlOrTextBytes(value)) {
          try {
            await reader.cancel();
          } catch {}
          return null;
        }
      }

      totalReceived += value.byteLength;
      if (totalReceived > maxBytes) {
        try {
          await reader.cancel();
        } catch {}
        return null;
      }

      chunks.push(value);
      if (options?.onProgress && expectedBytes > 0) {
        options.onProgress(Math.min(99, Math.round((totalReceived / expectedBytes) * 100)));
      }
    }

    if (totalReceived < 4096) return null;

    const finalMime =
      contentType && !contentType.includes('octet-stream') ? contentType : 'video/mp4';
    const blob = new Blob(chunks as BlobPart[], { type: finalMime });
    options?.onProgress?.(100);
    return { blob, mimeType: finalMime };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    if (options?.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Pre-warms an Exclusive Content video into browser Cache Storage + Memory LRU so opening it
 * hits a ready `blob:` URL at ~0ms with zero network stall.
 */
export async function prewarmExclusiveVideoBlob(
  rawUrl?: string | null,
  options?: {
    workerBaseUrl?: string;
    signal?: AbortSignal;
    onProgress?: (pct: number) => void;
    force?: boolean;
  }
): Promise<CachedExclusiveVideoEntry | null> {
  const clean = (rawUrl || '').trim();
  if (!clean) return null;

  // 1. Check Tier 1 (RAM) & Tier 2 (Cache API / IDB) first
  const cached = await getCachedExclusiveVideoBlob(clean);
  if (cached) {
    options?.onProgress?.(100);
    return cached;
  }

  // Respect Save-Data, slow connections, or active lecture playback unless explicitly forced
  if (!options?.force && (isExclusivePrewarmPaused || isDataSaverActive())) {
    return null;
  }

  // 2. cloudfile:// videos delegate directly to cloudFileStorage (already IDB + RAM cached)
  if (isCloudFileUrl(clean)) {
    const key = normalizeExclusiveVideoCacheKey(clean);
    const existing = INFLIGHT_PREWARMS.get(key);
    if (existing) return existing;

    const task = (async (): Promise<CachedExclusiveVideoEntry | null> => {
      try {
        const res = await resolveCloudFileToObjectUrl(clean, options?.onProgress);
        if (!res?.objectUrl) return null;
        const entry: CachedExclusiveVideoEntry = {
          objectUrl: res.objectUrl,
          mimeType: res.mimeType || 'video/mp4',
          size: 0,
          cachedAt: Date.now(),
          source: 'cloudfile'
        };
        setMemoryEntry(key, entry);
        return entry;
      } catch {
        return null;
      } finally {
        INFLIGHT_PREWARMS.delete(key);
      }
    })();

    INFLIGHT_PREWARMS.set(key, task);
    return task;
  }

  const key = normalizeExclusiveVideoCacheKey(clean);
  if (!key) return null;

  // Cooldown after a recent failure unless forced
  const lastFailed = FAILED_ATTEMPTS.get(key);
  if (!options?.force && lastFailed && Date.now() - lastFailed < FAILED_COOLDOWN_MS) {
    return null;
  }

  const inflight = INFLIGHT_PREWARMS.get(key);
  if (inflight) {
    return inflight;
  }

  const task = (async (): Promise<CachedExclusiveVideoEntry | null> => {
    try {
      const targets = await buildCandidateFetchTargets(clean, options?.workerBaseUrl);
      if (targets.length === 0) return null;

      for (const target of targets) {
        if (options?.signal?.aborted) return null;
        const fetched = await fetchVideoBlobSafely(target, {
          signal: options?.signal,
          onProgress: options?.onProgress
        });
        if (!fetched) continue;

        const savedToCache = await writeBlobToCacheStorage(key, fetched.blob, fetched.mimeType);
        if (!savedToCache) {
          await writeBlobToIdb(key, fetched.blob, fetched.mimeType);
        }

        const objectUrl = URL.createObjectURL(fetched.blob);
        const entry: CachedExclusiveVideoEntry = {
          objectUrl,
          mimeType: fetched.mimeType,
          size: fetched.blob.size,
          cachedAt: Date.now(),
          source: 'network'
        };
        setMemoryEntry(key, entry);
        FAILED_ATTEMPTS.delete(key);
        return entry;
      }

      FAILED_ATTEMPTS.set(key, Date.now());
      return null;
    } finally {
      INFLIGHT_PREWARMS.delete(key);
    }
  })();

  INFLIGHT_PREWARMS.set(key, task);
  return task;
}

/**
 * Sequentially pre-warms a small batch of top Exclusive Content videos in the background
 * (e.g., first 2-3 videos when entering Exclusive Content) so clicking feels instant.
 */
export function prewarmExclusiveVideosBatch(
  rawUrls: string[],
  options?: { maxCount?: number; workerBaseUrl?: string; signal?: AbortSignal }
): void {
  if (isExclusivePrewarmPaused || isDataSaverActive()) return;
  const maxCount = Math.max(1, Math.min(4, options?.maxCount ?? 2));
  const uniqueUrls = Array.from(
    new Set(rawUrls.map((u) => (u || '').trim()).filter(Boolean))
  ).slice(0, maxCount);

  if (uniqueUrls.length === 0) return;

  if (batchPrewarmAbort) {
    try {
      batchPrewarmAbort.abort();
    } catch {}
  }
  const internalCtrl = new AbortController();
  batchPrewarmAbort = internalCtrl;

  void (async () => {
    for (const url of uniqueUrls) {
      if (isExclusivePrewarmPaused || options?.signal?.aborted || internalCtrl.signal.aborted) return;
      await prewarmExclusiveVideoBlob(url, {
        workerBaseUrl: options?.workerBaseUrl,
        signal: options?.signal || internalCtrl.signal
      }).catch(() => null);
    }
  })();
}

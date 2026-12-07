import {
  EXCLUSIVE_VAULT_DPS,
  MODERN_BATCH_SUBFOLDER_DPS,
  MPS_GLASS_SOURCES,
  UI_PROFILE_DPS,
  resolveOptimizedImageSources
} from '../assets/mpsGlassAssets';
import { EXTRA_BATCH_DPS } from '../data/initialData';
import { isSlowConnection } from './networkAdaptation';

const FOLDER_DP_IDB_NAME = 'sapro_folder_dp_cache_v1';
const FOLDER_DP_IDB_STORE = 'images';
const FOLDER_DP_CACHE_VERSION = 'v5';
const FOLDER_DP_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const FOLDER_DP_MAX_ENTRIES = 80;
const FOLDER_DP_MAX_BLOB_BYTES = 2 * 1024 * 1024; // 2 MB cap per DP

interface CachedFolderDpRecord {
  key: string;
  variantUrl: string;
  blob: Blob;
  mimeType: string;
  size: number;
  cachedAt: number;
  version: string;
}

// Tier 0: Root home-screen main folder DPs (warmed immediately on frame 0 with fetchPriority=high)
const ROOT_MAIN_FOLDER_DPS = [
  '/a_polished_high_contrast_futuristic_neon_gaming.png',
  EXTRA_BATCH_DPS.aarambh,
  '/mps-poster.jpg',
  '/exclusive-content-dp.jpg',
  EXTRA_BATCH_DPS.next_toppers,
  EXTRA_BATCH_DPS.pw,
  EXTRA_BATCH_DPS.science_and_fun,
  EXTRA_BATCH_DPS.abhay_26,
  EXTRA_BATCH_DPS.udaan_10,
  EXTRA_BATCH_DPS.project_45
];

// Tier 1: High-traffic subject DPs, video/lectures folder DPs, MPS & Exclusive vault DPs
const TOP_SUBFOLDER_AND_VIDEO_DPS = [
  '/lecture-dp.jpg',
  '/liquid-glass-videos-dp.jpg',
  '/liquid-glass-photos-dp.jpg',
  '/IMG_20261013_231018.jpg',
  '/IMG_20261013_231032.jpg',
  '/IMG_20261013_231046.jpg',
  '/IMG_20261013_231056.jpg',
  MPS_GLASS_SOURCES.notes.fallback,
  MPS_GLASS_SOURCES.lecture.fallback,
  MPS_GLASS_SOURCES.qna.fallback,
  MPS_GLASS_SOURCES.sample_papers.fallback,
  MODERN_BATCH_SUBFOLDER_DPS.lecture,
  MODERN_BATCH_SUBFOLDER_DPS.notes,
  MODERN_BATCH_SUBFOLDER_DPS.qna,
  EXCLUSIVE_VAULT_DPS.corn,
  EXCLUSIVE_VAULT_DPS.leaks,
  UI_PROFILE_DPS.varom,
  UI_PROFILE_DPS.old
];

// Tier 2: Remaining subject & study material subfolder DPs
const REMAINING_SUBFOLDER_DPS = [
  '/IMG_20261013_231121.jpg',
  '/IMG_20261013_231153.jpg',
  '/IMG_20261013_231204.jpg',
  '/IMG_20261013_231215.jpg',
  '/1792097294962.png',
  '/notes-dp.jpg',
  '/dpp-dp.jpg',
  '/test-dp.jpg',
  '/module-dp.jpg',
  '/acp-dp.jpg'
];

let didPreload = false;
let preferredFormat: 'avif' | 'webp' | 'fallback' | null = null;
let dpIdbPromise: Promise<IDBDatabase | null> | null = null;
let idbHydrationPromise: Promise<void> | null = null;

// Keep strong references to decoded Image objects in RAM so the browser never evicts folder DP bitmaps
const PINNED_IMAGES = new Map<string, HTMLImageElement>();
const WARM_IMAGE_SOURCES = new Set<string>();
const CACHED_OBJECT_URLS = new Map<string, string>();
const CACHED_VARIANT_BY_KEY = new Map<string, string>();
const INFLIGHT_CACHE_FETCHES = new Map<string, Promise<string | null>>();
const CACHE_READY_LISTENERS = new Map<string, Set<(blobUrl: string) => void>>();

function normalizeKey(src: string): string {
  return (src || '').split('?')[0].trim();
}

function getAllAliasKeys(src: string): string[] {
  if (!src) return [];
  const keys = new Set<string>();
  const clean = normalizeKey(src);
  keys.add(src);
  if (clean) keys.add(clean);
  const resolved = resolveOptimizedImageSources(src);
  if (resolved.fallback) keys.add(normalizeKey(resolved.fallback));
  if (resolved.webp) keys.add(normalizeKey(resolved.webp));
  if (resolved.avif) keys.add(normalizeKey(resolved.avif));
  return Array.from(keys).filter(Boolean);
}

function isInlineOrBlobUrl(url: string): boolean {
  return !url || url.startsWith('data:') || url.startsWith('blob:');
}

function isCacheableDpUrl(url: string): boolean {
  if (isInlineOrBlobUrl(url)) return false;
  if (url.startsWith('/')) return true;
  if (typeof window !== 'undefined') {
    try {
      const parsed = new URL(url, window.location.origin);
      return parsed.origin === window.location.origin;
    } catch {
      return false;
    }
  }
  return false;
}

export function markImageWarmInMemory(src: string): void {
  if (!src) return;
  for (const key of getAllAliasKeys(src)) {
    WARM_IMAGE_SOURCES.add(key);
  }
}

export function isImageWarmInMemory(src: string): boolean {
  if (!src) return false;
  for (const key of getAllAliasKeys(src)) {
    if (WARM_IMAGE_SOURCES.has(key) || CACHED_OBJECT_URLS.has(key)) {
      return true;
    }
  }
  return false;
}

function notifyCachedFolderDpListeners(aliases: string[], blobUrl: string): void {
  const notified = new Set<(blobUrl: string) => void>();
  for (const key of aliases) {
    const set = CACHE_READY_LISTENERS.get(key);
    if (!set) continue;
    set.forEach((cb) => {
      if (!notified.has(cb)) {
        notified.add(cb);
        try {
          cb(blobUrl);
        } catch {}
      }
    });
  }
}

function registerCachedBlobUrl(rawSrc: string, variantUrl: string, blobUrl: string): void {
  const aliases = Array.from(new Set([...getAllAliasKeys(rawSrc), ...getAllAliasKeys(variantUrl)]));
  for (const key of aliases) {
    CACHED_OBJECT_URLS.set(key, blobUrl);
    CACHED_VARIANT_BY_KEY.set(key, variantUrl);
    WARM_IMAGE_SOURCES.add(key);
  }
  notifyCachedFolderDpListeners(aliases, blobUrl);
}

export function getCachedFolderDpUrlSync(src?: string | null): string | null {
  if (!src) return null;
  const resolved = resolveOptimizedImageSources(src);
  const validVariants = new Set(
    [resolved.avif, resolved.webp, resolved.fallback, src]
      .filter((u): u is string => Boolean(u))
      .map(normalizeKey)
  );

  for (const key of getAllAliasKeys(src)) {
    const blobUrl = CACHED_OBJECT_URLS.get(key);
    if (!blobUrl) continue;
    const storedVariant = CACHED_VARIANT_BY_KEY.get(key);
    if (!storedVariant || validVariants.has(normalizeKey(storedVariant))) {
      return blobUrl;
    }
  }
  return null;
}

export function invalidateCachedFolderDpUrl(src: string): void {
  if (!src) return;
  const aliases = getAllAliasKeys(src);
  const removedUrls = new Set<string>();
  for (const key of aliases) {
    const existing = CACHED_OBJECT_URLS.get(key);
    if (existing) removedUrls.add(existing);
    CACHED_OBJECT_URLS.delete(key);
    CACHED_VARIANT_BY_KEY.delete(key);
  }
  removedUrls.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  });
}

export function subscribeCachedFolderDp(
  src: string | undefined | null,
  callback: (blobUrl: string) => void
): () => void {
  if (!src) return () => {};
  const existing = getCachedFolderDpUrlSync(src);
  if (existing) {
    callback(existing);
    return () => {};
  }

  const aliases = getAllAliasKeys(src);
  for (const key of aliases) {
    let set = CACHE_READY_LISTENERS.get(key);
    if (!set) {
      set = new Set();
      CACHE_READY_LISTENERS.set(key, set);
    }
    set.add(callback);
  }

  return () => {
    for (const key of aliases) {
      const set = CACHE_READY_LISTENERS.get(key);
      if (!set) continue;
      set.delete(callback);
      if (set.size === 0) {
        CACHE_READY_LISTENERS.delete(key);
      }
    }
  };
}

function openFolderDpIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dpIdbPromise) return dpIdbPromise;

  dpIdbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(FOLDER_DP_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FOLDER_DP_IDB_STORE)) {
          db.createObjectStore(FOLDER_DP_IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          dpIdbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {}
          dpIdbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dpIdbPromise = null;
        resolve(null);
      };
    } catch {
      dpIdbPromise = null;
      resolve(null);
    }
  });

  return dpIdbPromise;
}

async function writeFolderDpRecordToIdb(record: CachedFolderDpRecord): Promise<void> {
  const db = await openFolderDpIdb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(FOLDER_DP_IDB_STORE, 'readwrite');
      tx.objectStore(FOLDER_DP_IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });

  // Periodically prune oldest records if cache grows past FOLDER_DP_MAX_ENTRIES
  try {
    const pruneTx = db.transaction(FOLDER_DP_IDB_STORE, 'readwrite');
    const store = pruneTx.objectStore(FOLDER_DP_IDB_STORE);
    const countReq = store.count();
    countReq.onsuccess = () => {
      if (countReq.result <= FOLDER_DP_MAX_ENTRIES) return;
      const entries: Array<{ key: string; cachedAt: number }> = [];
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          const val = cursor.value as CachedFolderDpRecord | undefined;
          if (val?.key) {
            entries.push({ key: val.key, cachedAt: val.cachedAt || 0 });
          }
          cursor.continue();
        } else if (entries.length > FOLDER_DP_MAX_ENTRIES) {
          entries.sort((a, b) => a.cachedAt - b.cachedAt);
          const excess = entries.slice(0, entries.length - FOLDER_DP_MAX_ENTRIES);
          for (const item of excess) {
            try {
              store.delete(item.key);
            } catch {}
          }
        }
      };
    };
  } catch {
    // Ignore background prune errors
  }
}

function pinAndDecodeImage(srcUrl: string, rawSrc: string, highPriority: boolean): void {
  if (typeof Image === 'undefined' || !srcUrl || PINNED_IMAGES.has(srcUrl)) return;
  const img = new Image();
  img.decoding = highPriority ? 'sync' : 'async';
  (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = highPriority
    ? 'high'
    : 'low';
  img.onload = () => {
    markImageWarmInMemory(rawSrc);
    markImageWarmInMemory(srcUrl);
  };
  img.src = srcUrl;
  PINNED_IMAGES.set(srcUrl, img);

  if (img.complete && img.naturalWidth > 0) {
    markImageWarmInMemory(rawSrc);
    markImageWarmInMemory(srcUrl);
  } else if (typeof img.decode === 'function') {
    img
      .decode()
      .then(() => {
        markImageWarmInMemory(rawSrc);
        markImageWarmInMemory(srcUrl);
      })
      .catch(() => {});
  }
}

/**
 * Bulk-hydrates all cached folder display pictures from IndexedDB into in-memory blob URLs
 * and decoded Image bitmaps in a single readonly transaction so revisits paint instantly.
 */
export function hydrateFolderDpsFromIndexedDb(): Promise<void> {
  if (idbHydrationPromise) return idbHydrationPromise;
  if (typeof window === 'undefined' || !('indexedDB' in window) || typeof URL === 'undefined') {
    idbHydrationPromise = Promise.resolve();
    return idbHydrationPromise;
  }

  idbHydrationPromise = (async () => {
    const db = await openFolderDpIdb();
    if (!db) return;

    const now = Date.now();
    const expiredKeys: string[] = [];

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(FOLDER_DP_IDB_STORE, 'readonly');
        const store = tx.objectStore(FOLDER_DP_IDB_STORE);
        const cursorReq = store.openCursor();

        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            resolve();
            return;
          }

          const record = cursor.value as CachedFolderDpRecord | undefined;
          if (
            record &&
            record.key &&
            record.version === FOLDER_DP_CACHE_VERSION &&
            record.blob instanceof Blob &&
            record.blob.size > 0 &&
            now - (record.cachedAt || 0) < FOLDER_DP_TTL_MS
          ) {
            try {
              const existing = CACHED_OBJECT_URLS.get(record.key);
              if (!existing) {
                const blobUrl = URL.createObjectURL(record.blob);
                registerCachedBlobUrl(record.key, record.variantUrl || record.key, blobUrl);
                const isRoot = ROOT_MAIN_FOLDER_DPS.some(
                  (rootSrc) => normalizeKey(rootSrc) === normalizeKey(record.key)
                );
                pinAndDecodeImage(blobUrl, record.key, isRoot);
              }
            } catch {
              // Ignore object URL creation errors
            }
          } else if (record?.key) {
            expiredKeys.push(record.key);
          }

          cursor.continue();
        };

        cursorReq.onerror = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });

    if (expiredKeys.length > 0) {
      try {
        const cleanupTx = db.transaction(FOLDER_DP_IDB_STORE, 'readwrite');
        const store = cleanupTx.objectStore(FOLDER_DP_IDB_STORE);
        for (const k of expiredKeys) {
          store.delete(k);
        }
      } catch {}
    }
  })();

  return idbHydrationPromise;
}

export async function clearFolderDpIndexedDbCache(): Promise<void> {
  const uniqueUrls = new Set(CACHED_OBJECT_URLS.values());
  CACHED_OBJECT_URLS.clear();
  CACHED_VARIANT_BY_KEY.clear();
  uniqueUrls.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  });

  const db = await openFolderDpIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(FOLDER_DP_IDB_STORE, 'readwrite');
      tx.objectStore(FOLDER_DP_IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Synchronous 0ms format probe so DP warming matches the exact AVIF variant
 * preloaded in index.html and selected by <picture><source type="image/avif">.
 * Note: canvas.toDataURL('image/avif') is unimplemented in browsers even when AVIF decoding IS supported,
 * so we detect modern AVIF-capable engines synchronously to avoid double-downloading WebP + AVIF.
 */
function detectSupportedModernFormatSync(): 'avif' | 'webp' | 'fallback' {
  if (preferredFormat) return preferredFormat;
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return 'fallback';

  try {
    const ua = navigator.userAgent || '';
    const chromeMatch = ua.match(/(?:Chrome|CriOS|Edg|EdgA|OPR)\/(\d+)/i);
    if (chromeMatch && parseInt(chromeMatch[1], 10) >= 85) {
      preferredFormat = 'avif';
      return 'avif';
    }
    const firefoxMatch = ua.match(/(?:Firefox|FxiOS)\/(\d+)/i);
    if (firefoxMatch && parseInt(firefoxMatch[1], 10) >= 93) {
      preferredFormat = 'avif';
      return 'avif';
    }
    const safariMatch = ua.match(/Version\/(\d+)(?:\.(\d+))?.*Safari/i);
    if (safariMatch) {
      const major = parseInt(safariMatch[1], 10);
      const minor = parseInt(safariMatch[2] || '0', 10);
      if (major > 16 || (major === 16 && minor >= 4)) {
        preferredFormat = 'avif';
        return 'avif';
      }
    }
    const iosMatch = ua.match(/OS (\d+)_(\d+)/i);
    if (iosMatch) {
      const major = parseInt(iosMatch[1], 10);
      const minor = parseInt(iosMatch[2] || '0', 10);
      if (major > 16 || (major === 16 && minor >= 4)) {
        preferredFormat = 'avif';
        return 'avif';
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    if (canvas.toDataURL('image/avif').startsWith('data:image/avif')) {
      preferredFormat = 'avif';
      return 'avif';
    }
    if (canvas.toDataURL('image/webp').startsWith('data:image/webp')) {
      preferredFormat = 'webp';
      return 'webp';
    }
  } catch {
    // Ignore probe failures
  }
  return 'webp';
}

function verifyAvifSupportInBackground(): void {
  if (typeof document === 'undefined') return;
  const AVIF_PROBE =
    'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8Wf8B8=';
  const probeImg = new Image();
  probeImg.onload = () => {
    if (probeImg.width > 0 && probeImg.height > 0) {
      preferredFormat = 'avif';
    }
  };
  probeImg.onerror = () => {
    if (preferredFormat === 'avif') {
      preferredFormat = 'webp';
    }
  };
  probeImg.src = AVIF_PROBE;
}

function getOrderedCandidateUrls(src: string, format: 'avif' | 'webp' | 'fallback'): string[] {
  const sources = resolveOptimizedImageSources(src);
  const ordered: string[] = [];
  if (format === 'avif' && sources.avif) ordered.push(sources.avif);
  if (format === 'webp' && sources.webp) ordered.push(sources.webp);
  if (sources.webp && !ordered.includes(sources.webp)) ordered.push(sources.webp);
  if (sources.fallback && !ordered.includes(sources.fallback)) ordered.push(sources.fallback);
  return ordered.filter(Boolean);
}

/**
 * Fetches the optimal variant for a folder DP, persists its binary Blob in IndexedDB,
 * creates an instant blob: URL, and decodes/pins the bitmap in RAM.
 */
export function ensureFolderDpCached(
  rawSrc: string,
  highPriority = false
): Promise<string | null> {
  if (!rawSrc || typeof window === 'undefined') return Promise.resolve(null);

  const alreadyCached = getCachedFolderDpUrlSync(rawSrc);
  if (alreadyCached) {
    pinAndDecodeImage(alreadyCached, rawSrc, highPriority);
    return Promise.resolve(alreadyCached);
  }

  const canonicalKey = normalizeKey(rawSrc);
  const inflight = INFLIGHT_CACHE_FETCHES.get(canonicalKey);
  if (inflight) return inflight;

  const format = preferredFormat || detectSupportedModernFormatSync();
  const candidates = getOrderedCandidateUrls(rawSrc, format);
  if (candidates.length === 0) return Promise.resolve(null);

  // If the best candidate is already an inline Vite data: URI, just pin/decode in RAM (0ms, no IDB needed)
  if (isInlineOrBlobUrl(candidates[0])) {
    pinAndDecodeImage(candidates[0], rawSrc, highPriority);
    markImageWarmInMemory(rawSrc);
    return Promise.resolve(null);
  }

  // Only fetch-and-persist same-origin assets into IndexedDB
  const cacheableCandidates = candidates.filter(isCacheableDpUrl);
  if (cacheableCandidates.length === 0) {
    pinAndDecodeImage(candidates[0], rawSrc, highPriority);
    return Promise.resolve(null);
  }

  const task = (async (): Promise<string | null> => {
    for (const candidateUrl of cacheableCandidates) {
      try {
        const resp = await fetch(candidateUrl, {
          credentials: 'same-origin',
          cache: 'force-cache'
        });
        if (!resp.ok) continue;

        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (!contentType.startsWith('image/')) continue;

        const blob = await resp.blob();
        if (!blob || blob.size === 0 || blob.size > FOLDER_DP_MAX_BLOB_BYTES) {
          continue;
        }

        const blobUrl = URL.createObjectURL(blob);
        registerCachedBlobUrl(rawSrc, candidateUrl, blobUrl);
        pinAndDecodeImage(blobUrl, rawSrc, highPriority);

        void writeFolderDpRecordToIdb({
          key: canonicalKey,
          variantUrl: candidateUrl,
          blob,
          mimeType: blob.type || contentType,
          size: blob.size,
          cachedAt: Date.now(),
          version: FOLDER_DP_CACHE_VERSION
        });

        return blobUrl;
      } catch {
        // Try next fallback variant (e.g. AVIF -> WebP -> JPG)
      }
    }

    // Fallback to standard Image element warming if fetch failed
    pinAndDecodeImage(candidates[0], rawSrc, highPriority);
    return null;
  })().finally(() => {
    INFLIGHT_CACHE_FETCHES.delete(canonicalKey);
  });

  INFLIGHT_CACHE_FETCHES.set(canonicalKey, task);
  return task;
}

function warmBatch(urls: string[], highPriority = false): void {
  urls.forEach((rawSrc) => {
    void ensureFolderDpCached(rawSrc, highPriority);
  });
}

export function warmUpAllFolderDps(): void {
  if (didPreload || typeof window === 'undefined') return;
  didPreload = true;

  detectSupportedModernFormatSync();
  verifyAvifSupportInBackground();

  // First hydrate all previously cached folder DPs from IndexedDB (~2–8ms on revisits).
  // Race with a short 90ms guard so first-time visitors never wait if IndexedDB is slow.
  const hydration = hydrateFolderDpsFromIndexedDb();
  const raceGuard = new Promise<void>((resolve) => {
    window.setTimeout(resolve, 90);
  });

  void Promise.race([hydration, raceGuard]).then(() => {
    // Tier 0: Ensure the 4 root main folder DPs + header logo are ready immediately
    // (0 network calls on revisits where IndexedDB already hydrated them!)
    warmBatch(ROOT_MAIN_FOLDER_DPS, true);

    const slowNet = isSlowConnection();

    // Tier 1: Warm video/lectures folder DPs & top subject DPs shortly after first paint
    window.setTimeout(() => {
      warmBatch(TOP_SUBFOLDER_AND_VIDEO_DPS, false);
    }, slowNet ? 260 : 80);

    // Tier 2: Warm remaining subfolder DPs in background
    window.setTimeout(() => {
      warmBatch(REMAINING_SUBFOLDER_DPS, false);
    }, slowNet ? 580 : 220);
  });
}

// Kick off IndexedDB hydration & warmup as soon as this module loads so folder DPs paint on frame 0
if (typeof window !== 'undefined') {
  void hydrateFolderDpsFromIndexedDb();
  warmUpAllFolderDps();
}

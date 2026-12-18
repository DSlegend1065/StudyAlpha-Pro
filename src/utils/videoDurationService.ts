import { useEffect, useState } from 'react';
import {
  extractDriveFileId,
  extractGoogleDriveId,
  extractGoogleDriveResourceKey,
  extractYouTubeId
} from './driveUtils';
import { getCachedCloudFileObjectUrl, isCloudFileUrl } from './cloudFileStorage';
import { normalizeExclusiveVideoCacheKey } from './exclusiveVideoBlobCache';
import {
  getCachedBackendDriveStreamTicketSync,
  isSameOriginDriveBackendLikelyAvailable
} from '../services/googleWorkspaceService';
import { isSlowConnection } from './networkAdaptation';

const DURATION_IDB_NAME = 'sapro_video_durations_v1';
const DURATION_IDB_STORE = 'durations';
const DURATION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_CONCURRENT_DURATION_PROBES = 5;
const FAILED_RETRY_COOLDOWN_MS = 30_000;

interface StoredDurationRecord {
  key: string;
  durationSec: number;
  cachedAt: number;
}

const DURATION_MEM_CACHE = new Map<string, number>();
const DURATION_INFLIGHT = new Map<string, Promise<number | null>>();
const DURATION_FAILED_AT = new Map<string, number>();
const DURATION_LISTENERS = new Map<string, Set<(durationSec: number) => void>>();

let durationIdbPromise: Promise<IDBDatabase | null> | null = null;
let didStartHydration = false;

interface QueuedDurationTask {
  priority: boolean;
  run: () => void;
}

function createDurationPool(baseLimit: number) {
  let active = 0;
  const queue: QueuedDurationTask[] = [];

  const pump = () => {
    const limit = isSlowConnection() ? Math.min(2, baseLimit) : baseLimit;
    while (active < limit && queue.length > 0) {
      const next = queue.shift();
      if (next) next.run();
    }
  };

  return function runLimited<T>(priority: boolean, fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        active++;
        fn()
          .then(resolve, reject)
          .finally(() => {
            active = Math.max(0, active - 1);
            pump();
          });
      };

      const limit = isSlowConnection() ? Math.min(2, baseLimit) : baseLimit;
      if (active < limit) {
        start();
      } else if (priority) {
        queue.unshift({ priority: true, run: start });
      } else {
        queue.push({ priority: false, run: start });
      }
    });
  };
}

const runDurationProbeLimited = createDurationPool(MAX_CONCURRENT_DURATION_PROBES);

/**
 * Formats seconds into the clean lecture duration style shown on lecture cards:
 * e.g. "1h 9 min", "1h", "59 min", "47 min", "45 sec".
 */
export function formatVideoDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const safe = Math.max(1, Math.round(seconds));
  if (safe < 60) {
    return `${safe} sec`;
  }
  const totalMins = Math.round(safe / 60);
  if (totalMins < 60) {
    return `${totalMins} min`;
  }
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins} min`;
}

/**
 * Checks whether an existing material `size` string is already a real duration
 * (e.g., "1h 9 min", "59 min", "45m", "1:09:20") rather than a file size ("140 MB")
 * or placeholder label ("HD Video", "Google Drive").
 */
export function parseExistingDurationLabel(rawSize?: string | null): string | null {
  const clean = (rawSize || '').trim();
  if (!clean) return null;

  // Reject file sizes & generic placeholders
  if (/(?:google drive|hd\s*video|pdf|photo|image|\b\d+(?:\.\d+)?\s*(?:kb|mb|gb|bytes?)\b)/i.test(clean)) {
    return null;
  }

  // Match HH:MM:SS or MM:SS
  const colonMatch = clean.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (colonMatch) {
    const a = parseInt(colonMatch[1], 10);
    const b = parseInt(colonMatch[2], 10);
    const c = colonMatch[3] ? parseInt(colonMatch[3], 10) : null;
    const totalSec = c !== null ? a * 3600 + b * 60 + c : a * 60 + b;
    return totalSec > 0 ? formatVideoDuration(totalSec) : null;
  }

  // Match human durations like "1h 9 min", "1 hr 24 mins", "59 min", "1h", "45 sec"
  const humanMatch = clean.match(
    /^(?:(\d+)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+)\s*(?:m|min|mins|minute|minutes))?\s*(?:(\d+)\s*(?:s|sec|secs|second|seconds))?$/i
  );
  if (humanMatch && (humanMatch[1] || humanMatch[2] || humanMatch[3])) {
    const h = parseInt(humanMatch[1] || '0', 10);
    const m = parseInt(humanMatch[2] || '0', 10);
    const s = parseInt(humanMatch[3] || '0', 10);
    const totalSec = h * 3600 + m * 60 + s;
    return totalSec > 0 ? formatVideoDuration(totalSec) : null;
  }

  return null;
}

export function buildVideoDurationCacheKey(rawUrl?: string | null): string {
  const clean = (rawUrl || '').trim();
  if (!clean) return '';
  const ytId = extractYouTubeId(clean);
  if (ytId) return `dur::yt::${ytId}`;
  const driveId = extractDriveFileId(clean) || extractGoogleDriveId(clean);
  if (driveId) return `dur::drive::${driveId}`;
  const normalized = normalizeExclusiveVideoCacheKey(clean) || clean;
  return `dur::url::${normalized}`;
}

export function getCachedVideoDurationSync(rawUrl?: string | null): number | null {
  const key = buildVideoDurationCacheKey(rawUrl);
  if (!key) return null;
  const hit = DURATION_MEM_CACHE.get(key);
  return typeof hit === 'number' && Number.isFinite(hit) && hit > 0.5 ? hit : null;
}

export function getCachedVideoDurationLabelSync(
  rawUrl?: string | null,
  existingSize?: string | null
): string | null {
  const cachedSec = getCachedVideoDurationSync(rawUrl);
  if (cachedSec) return formatVideoDuration(cachedSec);
  return parseExistingDurationLabel(existingSize);
}

function notifyDurationListeners(cacheKey: string, durationSec: number): void {
  const set = DURATION_LISTENERS.get(cacheKey);
  if (!set || set.size === 0) return;
  set.forEach((cb) => {
    try {
      cb(durationSec);
    } catch {}
  });
}

export function subscribeVideoDuration(
  rawUrl: string | undefined | null,
  callback: (durationSec: number) => void
): () => void {
  const key = buildVideoDurationCacheKey(rawUrl);
  if (!key) return () => {};

  let set = DURATION_LISTENERS.get(key);
  if (!set) {
    set = new Set();
    DURATION_LISTENERS.set(key, set);
  }
  set.add(callback);

  return () => {
    const existing = DURATION_LISTENERS.get(key);
    if (!existing) return;
    existing.delete(callback);
    if (existing.size === 0) {
      DURATION_LISTENERS.delete(key);
    }
  };
}

function openDurationIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (durationIdbPromise) return durationIdbPromise;

  durationIdbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DURATION_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DURATION_IDB_STORE)) {
          db.createObjectStore(DURATION_IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          durationIdbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {}
          durationIdbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        durationIdbPromise = null;
        resolve(null);
      };
    } catch {
      durationIdbPromise = null;
      resolve(null);
    }
  });

  return durationIdbPromise;
}

async function writeDurationToIdb(cacheKey: string, durationSec: number): Promise<void> {
  const db = await openDurationIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(DURATION_IDB_STORE, 'readwrite');
      const record: StoredDurationRecord = {
        key: cacheKey,
        durationSec,
        cachedAt: Date.now()
      };
      tx.objectStore(DURATION_IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function hydrateVideoDurationsFromIdb(): void {
  if (didStartHydration || typeof window === 'undefined' || !('indexedDB' in window)) return;
  didStartHydration = true;

  void openDurationIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(DURATION_IDB_STORE, 'readonly');
      const store = tx.objectStore(DURATION_IDB_STORE);
      const cursorReq = store.openCursor();
      const now = Date.now();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const rec = cursor.value as StoredDurationRecord | undefined;
        if (
          rec &&
          rec.key &&
          Number.isFinite(rec.durationSec) &&
          rec.durationSec > 0.5 &&
          now - (rec.cachedAt || 0) < DURATION_TTL_MS
        ) {
          if (!DURATION_MEM_CACHE.has(rec.key)) {
            DURATION_MEM_CACHE.set(rec.key, rec.durationSec);
            notifyDurationListeners(rec.key, rec.durationSec);
          }
        }
        cursor.continue();
      };
    } catch {}
  });
}

if (typeof window !== 'undefined') {
  hydrateVideoDurationsFromIdb();
}

function persistDuration(cacheKey: string, durationSec: number): void {
  if (!cacheKey || !Number.isFinite(durationSec) || durationSec <= 0.5) return;
  const existing = DURATION_MEM_CACHE.get(cacheKey);
  if (existing && Math.abs(existing - durationSec) < 0.8) {
    return;
  }
  DURATION_MEM_CACHE.set(cacheKey, durationSec);
  DURATION_FAILED_AT.delete(cacheKey);
  void writeDurationToIdb(cacheKey, durationSec);
  notifyDurationListeners(cacheKey, durationSec);
}

/**
 * Reports a real duration observed directly by the HTML5 video player or file upload,
 * immediately persisting it in RAM + IndexedDB and updating all matching cards live.
 */
export function reportDetectedVideoDuration(
  rawUrl: string | undefined | null,
  durationSec: number
): void {
  if (!rawUrl || !Number.isFinite(durationSec) || durationSec <= 0.5) return;
  const key = buildVideoDurationCacheKey(rawUrl);
  if (!key) return;
  persistDuration(key, durationSec);
}

/**
 * Lightweight client-side metadata-only probe using `<video preload="metadata">`
 * (used for local Files, cloudfile:// blobs, blob: URLs, or direct MP4 fallback).
 */
export function probeLocalVideoMetadataDuration(
  src: string,
  timeoutMs = 8000
): Promise<number | null> {
  if (typeof document === 'undefined' || !src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (val: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.ondurationchange = null;
      video.onerror = null;
      try {
        video.removeAttribute('src');
        video.load();
      } catch {}
      resolve(val);
    };

    const checkDur = () => {
      if (Number.isFinite(video.duration) && video.duration > 0.5) {
        finish(video.duration);
      }
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);
    video.onloadedmetadata = checkDur;
    video.ondurationchange = checkDur;
    video.onerror = () => finish(null);
    video.src = src;
  });
}

export async function probeFileVideoDuration(file: File): Promise<number | null> {
  if (typeof URL === 'undefined' || !file) return null;
  const objUrl = URL.createObjectURL(file);
  try {
    return await probeLocalVideoMetadataDuration(objUrl, 7000);
  } finally {
    try {
      URL.revokeObjectURL(objUrl);
    } catch {}
  }
}

async function fetchBackendVideoDuration(params: URLSearchParams): Promise<number | null> {
  if (!isSameOriginDriveBackendLikelyAvailable()) return null;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 11000);
  try {
    const resp = await fetch(`/api/video/duration?${params.toString()}`, {
      method: 'GET',
      credentials: 'same-origin',
      signal: ctrl.signal
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { ok?: boolean; durationSec?: number };
    if (data?.ok && typeof data.durationSec === 'number' && Number.isFinite(data.durationSec) && data.durationSec > 0.5) {
      return data.durationSec;
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Automatically detects the real duration (in seconds) of any video URL
 * (YouTube, Google Drive, cloudfile://, local blob, or direct external video URL),
 * persists it in RAM + IndexedDB, and broadcasts updates to subscribed cards.
 */
export function detectVideoDuration(
  rawUrl: string,
  options?: { priority?: boolean }
): Promise<number | null> {
  const clean = (rawUrl || '').trim();
  if (!clean || typeof window === 'undefined') return Promise.resolve(null);

  const cacheKey = buildVideoDurationCacheKey(clean);
  if (!cacheKey) return Promise.resolve(null);

  const memHit = DURATION_MEM_CACHE.get(cacheKey);
  if (memHit && memHit > 0.5) return Promise.resolve(memHit);

  const failedAt = DURATION_FAILED_AT.get(cacheKey);
  if (failedAt && Date.now() - failedAt < FAILED_RETRY_COOLDOWN_MS) {
    return Promise.resolve(null);
  }

  const inflight = DURATION_INFLIGHT.get(cacheKey);
  if (inflight) return inflight;

  const priority = Boolean(options?.priority);

  const task = runDurationProbeLimited(priority, async (): Promise<number | null> => {
    // Re-check RAM in case hydration finished while queued
    const lateHit = DURATION_MEM_CACHE.get(cacheKey);
    if (lateHit && lateHit > 0.5) return lateHit;

    // 1. Local blob / data video URLs
    if (clean.startsWith('blob:') || clean.startsWith('data:video/')) {
      const sec = await probeLocalVideoMetadataDuration(clean, 8000);
      if (sec && sec > 0.5) {
        persistDuration(cacheKey, sec);
        return sec;
      }
      DURATION_FAILED_AT.set(cacheKey, Date.now());
      return null;
    }

    // 2. Firestore cloudfile:// videos (check local cache only — never burn Firestore reads for card durations)
    if (isCloudFileUrl(clean)) {
      const resolved = await getCachedCloudFileObjectUrl(clean).catch(() => null);
      if (resolved?.objectUrl && (!resolved.mimeType || resolved.mimeType.startsWith('video/'))) {
        const sec = await probeLocalVideoMetadataDuration(resolved.objectUrl, 9000);
        if (sec && sec > 0.5) {
          persistDuration(cacheKey, sec);
          return sec;
        }
      }
      DURATION_FAILED_AT.set(cacheKey, Date.now());
      return null;
    }

    // 3. YouTube videos
    const ytId = extractYouTubeId(clean);
    if (ytId) {
      const params = new URLSearchParams({ yt: ytId });
      const sec = await fetchBackendVideoDuration(params);
      if (sec && sec > 0.5) {
        persistDuration(cacheKey, sec);
        return sec;
      }
      DURATION_FAILED_AT.set(cacheKey, Date.now());
      return null;
    }

    // 4. Google Drive videos
    const driveId = extractDriveFileId(clean) || extractGoogleDriveId(clean);
    if (driveId) {
      const params = new URLSearchParams({ id: driveId });
      const rk = extractGoogleDriveResourceKey(clean);
      if (rk) params.set('rk', rk);
      const ticket = getCachedBackendDriveStreamTicketSync();
      if (ticket) params.set('ticket', ticket);
      const sec = await fetchBackendVideoDuration(params);
      if (sec && sec > 0.5) {
        persistDuration(cacheKey, sec);
        return sec;
      }
      DURATION_FAILED_AT.set(cacheKey, Date.now());
      return null;
    }

    // 5. Direct external HTTP(S) video URLs (server ffprobe first, client metadata fallback)
    if (/^https?:\/\//i.test(clean)) {
      const params = new URLSearchParams({ url: clean });
      const serverSec = await fetchBackendVideoDuration(params);
      if (serverSec && serverSec > 0.5) {
        persistDuration(cacheKey, serverSec);
        return serverSec;
      }

      const clientSec = await probeLocalVideoMetadataDuration(clean, 7000);
      if (clientSec && clientSec > 0.5) {
        persistDuration(cacheKey, clientSec);
        return clientSec;
      }
    }

    DURATION_FAILED_AT.set(cacheKey, Date.now());
    return null;
  }).finally(() => {
    DURATION_INFLIGHT.delete(cacheKey);
  });

  DURATION_INFLIGHT.set(cacheKey, task);
  return task;
}

/**
 * Quietly pre-warms video duration detection for the top videos in a subject or lecture folder
 * so durations appear immediately inside the lecture preview boxes.
 */
export function prewarmVideoDurations(urls: string[], maxCount = 12): void {
  if (typeof window === 'undefined' || !urls.length) return;
  let queued = 0;
  for (const rawUrl of urls) {
    if (queued >= maxCount) break;
    const clean = (rawUrl || '').trim();
    if (!clean) continue;
    const key = buildVideoDurationCacheKey(clean);
    if (!key || DURATION_MEM_CACHE.has(key) || DURATION_INFLIGHT.has(key)) continue;
    queued++;
    void detectVideoDuration(clean, { priority: false });
  }
}

/**
 * React hook that returns the automatically detected video duration (both seconds and
 * formatted string like "1h 9 min") and keeps cards live-synced via pub-sub + IndexedDB.
 */
export function useVideoDuration(
  rawUrl?: string | null,
  existingSize?: string | null,
  options?: { priority?: boolean; enabled?: boolean }
): { durationSec: number | null; formattedDuration: string | null } {
  const cleanUrl = (rawUrl || '').trim();
  const enabled = options?.enabled ?? true;
  const priority = Boolean(options?.priority);
  const existingParsed = parseExistingDurationLabel(existingSize);

  const [detectedSec, setDetectedSec] = useState<number | null>(() =>
    getCachedVideoDurationSync(cleanUrl)
  );

  useEffect(() => {
    setDetectedSec(getCachedVideoDurationSync(cleanUrl));
  }, [cleanUrl]);

  useEffect(() => {
    if (!cleanUrl) return;
    return subscribeVideoDuration(cleanUrl, (sec) => {
      setDetectedSec(sec);
    });
  }, [cleanUrl]);

  useEffect(() => {
    if (!enabled || !cleanUrl || detectedSec || existingParsed) return;
    let cancelled = false;
    void detectVideoDuration(cleanUrl, { priority }).then((sec) => {
      if (!cancelled && sec && sec > 0.5) {
        setDetectedSec(sec);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, cleanUrl, detectedSec, existingParsed, priority]);

  const formattedDuration = detectedSec ? formatVideoDuration(detectedSec) : existingParsed;
  return { durationSec: detectedSec, formattedDuration };
}

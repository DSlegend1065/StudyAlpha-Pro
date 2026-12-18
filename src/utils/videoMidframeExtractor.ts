import {
  buildDriveProxyStreamUrl,
  buildWorkerStreamUrl,
  extractDriveFileId,
  extractGoogleDriveId,
  extractGoogleDriveResourceKey,
  isDirectVideoFileUrl
} from './driveUtils';
import { getCachedCloudFileObjectUrl, isCloudFileUrl } from './cloudFileStorage';
import {
  getCachedExclusiveVideoBlob,
  getPrewarmedExclusiveVideoUrlSync,
  normalizeExclusiveVideoCacheKey
} from './exclusiveVideoBlobCache';
import {
  getCachedWorkerHealthSync,
  getStoredWorkerBaseUrl,
  probeWorkerHealth
} from '../services/streamingConfigService';
import {
  getCachedBackendDriveStreamTicketSync,
  isSameOriginDriveBackendLikelyAvailable
} from '../services/googleWorkspaceService';

import { isSlowConnection, isVerySlowConnection } from './networkAdaptation';

const MIDFRAME_IDB_NAME = 'sapro_video_midframes_v4';
const MIDFRAME_IDB_STORE = 'frames';
const MAX_CONCURRENT_SERVER_EXTRACTIONS = 6;
const MAX_CONCURRENT_VIDEO_DECODERS = 2;
const FAILED_RETRY_COOLDOWN_MS = 12_000;

const EXTRACTED_FRAME_CACHE = new Map<string, string>();
const INFLIGHT_EXTRACTIONS = new Map<string, Promise<string | null>>();
const FAILED_EXTRACTION_TIMESTAMPS = new Map<string, number>();
const MIDFRAME_LISTENERS = new Map<string, Set<(dataUrl: string) => void>>();
const CORS_READABILITY_CACHE = new Map<string, { readable: boolean; checkedAt: number }>();
const CORS_CACHE_TTL_MS = 5 * 60 * 1000;

let midframeExtractionPaused = false;
const PAUSE_RESUME_LISTENERS = new Set<() => void>();

export function pauseBackgroundMidframes(): void {
  midframeExtractionPaused = true;
}

export function resumeBackgroundMidframes(): void {
  midframeExtractionPaused = false;
  PAUSE_RESUME_LISTENERS.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

interface QueuedTask {
  priority: boolean;
  run: () => void;
}

function createConcurrencyPool(baseLimit: number) {
  let active = 0;
  const queue: QueuedTask[] = [];

  const pump = () => {
    const effectiveLimit = isSlowConnection() ? Math.min(1, baseLimit) : baseLimit;
    while (active < effectiveLimit && queue.length > 0) {
      if (midframeExtractionPaused && !queue[0].priority) {
        break;
      }
      const next = queue.shift();
      if (next) next.run();
    }
  };

  PAUSE_RESUME_LISTENERS.add(pump);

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

      const effectiveLimit = isSlowConnection() ? Math.min(1, baseLimit) : baseLimit;
      const canRunNow = active < effectiveLimit && (!midframeExtractionPaused || priority);

      if (canRunNow) {
        start();
      } else if (priority) {
        queue.unshift({ priority: true, run: start });
      } else {
        queue.push({ priority: false, run: start });
      }
    });
  };
}

const runServerMidframeLimited = createConcurrencyPool(MAX_CONCURRENT_SERVER_EXTRACTIONS);
const runVideoDecoderLimited = createConcurrencyPool(MAX_CONCURRENT_VIDEO_DECODERS);

/**
 * Unified cache key for exact 50% middle frames across all videos (Exclusive & standard lectures).
 */
export function buildVideoFrameCacheKey(rawUrl: string, _isExclusive: boolean = true): string {
  const clean = (rawUrl || '').trim();
  if (!clean) return '';
  const normalized = normalizeExclusiveVideoCacheKey(clean) || clean;
  return `mid50v4::${normalized}`;
}

export function getCachedVideoFrameSync(
  rawUrl?: string | null,
  isExclusive: boolean = false
): string | null {
  if (!rawUrl) return null;
  const key = buildVideoFrameCacheKey(rawUrl, isExclusive);
  return key ? EXTRACTED_FRAME_CACHE.get(key) || null : null;
}

function notifyMidframeListeners(cacheKey: string, dataUrl: string): void {
  const listeners = MIDFRAME_LISTENERS.get(cacheKey);
  if (!listeners || listeners.size === 0) return;
  listeners.forEach((cb) => {
    try {
      cb(dataUrl);
    } catch {}
  });
}

export function subscribeMidframeReady(
  rawUrl: string | undefined | null,
  isExclusive: boolean,
  callback: (dataUrl: string) => void
): () => void {
  if (!rawUrl) return () => {};
  const cacheKey = buildVideoFrameCacheKey(rawUrl, isExclusive);
  if (!cacheKey) return () => {};

  let set = MIDFRAME_LISTENERS.get(cacheKey);
  if (!set) {
    set = new Set();
    MIDFRAME_LISTENERS.set(cacheKey, set);
  }
  set.add(callback);

  return () => {
    const existing = MIDFRAME_LISTENERS.get(cacheKey);
    if (!existing) return;
    existing.delete(callback);
    if (existing.size === 0) {
      MIDFRAME_LISTENERS.delete(cacheKey);
    }
  };
}

let cachedIdbPromise: Promise<IDBDatabase | null> | null = null;
let didStartIdbHydration = false;

function openMidframeIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (cachedIdbPromise) return cachedIdbPromise;

  cachedIdbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(MIDFRAME_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MIDFRAME_IDB_STORE)) {
          db.createObjectStore(MIDFRAME_IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          cachedIdbPromise = null;
        };
        db.onversionchange = () => {
          try {
            db.close();
          } catch {}
          cachedIdbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedIdbPromise = null;
        resolve(null);
      };
    } catch {
      cachedIdbPromise = null;
      resolve(null);
    }
  });

  return cachedIdbPromise;
}

/**
 * Bulk-hydrates all cached video midframes from IndexedDB into RAM once on startup
 * so revisiting any video/lectures folder renders thumbnails synchronously on frame 0.
 */
export function hydrateMidframeMemoryCacheFromIdb(): void {
  if (didStartIdbHydration || typeof window === 'undefined' || !('indexedDB' in window)) {
    return;
  }
  didStartIdbHydration = true;

  void openMidframeIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(MIDFRAME_IDB_STORE, 'readonly');
      const store = tx.objectStore(MIDFRAME_IDB_STORE);
      const cursorReq = store.openCursor();
      let count = 0;
      const MAX_HYDRATE = 240;

      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor || count >= MAX_HYDRATE) return;
        const key = typeof cursor.key === 'string' ? cursor.key : '';
        const val = cursor.value;
        if (key && typeof val === 'string' && val.startsWith('data:image/') && val.length > 400) {
          if (!EXTRACTED_FRAME_CACHE.has(key)) {
            EXTRACTED_FRAME_CACHE.set(key, val);
            notifyMidframeListeners(key, val);
          }
          count++;
        }
        cursor.continue();
      };
    } catch {
      // Ignore IDB cursor hydration errors
    }
  });
}

if (typeof window !== 'undefined') {
  hydrateMidframeMemoryCacheFromIdb();
}

async function readMidframeFromIdb(cacheKey: string): Promise<string | null> {
  const db = await openMidframeIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MIDFRAME_IDB_STORE, 'readonly');
      const req = tx.objectStore(MIDFRAME_IDB_STORE).get(cacheKey);
      req.onsuccess = () => {
        const res = req.result;
        resolve(
          typeof res === 'string' && res.startsWith('data:image/') && res.length > 400 ? res : null
        );
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeMidframeToIdb(cacheKey: string, dataUrl: string): Promise<void> {
  const db = await openMidframeIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(MIDFRAME_IDB_STORE, 'readwrite');
      tx.objectStore(MIDFRAME_IDB_STORE).put(dataUrl, cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function persistFrame(cacheKey: string, dataUrl: string): void {
  EXTRACTED_FRAME_CACHE.set(cacheKey, dataUrl);
  FAILED_EXTRACTION_TIMESTAMPS.delete(cacheKey);
  void writeMidframeToIdb(cacheKey, dataUrl);
  notifyMidframeListeners(cacheKey, dataUrl);
}

/**
 * Returns true if `src` is a cross-origin HTTP(S) URL relative to the current browser origin.
 */
export function isCrossOriginVideoUrl(src: string): boolean {
  const clean = (src || '').trim();
  if (!clean || clean.startsWith('blob:') || clean.startsWith('data:') || clean.startsWith('/')) {
    return false;
  }
  if (typeof window === 'undefined' || !window.location?.origin) {
    return /^https?:\/\//i.test(clean);
  }
  try {
    const parsed = new URL(clean, window.location.origin);
    return parsed.origin !== window.location.origin;
  } catch {
    return true;
  }
}

/**
 * Verifies whether a cross-origin video URL allows anonymous CORS reads required for
 * `canvas.drawImage(video)` + `canvas.toDataURL()` without throwing a SecurityError.
 * Same-origin, `blob:`, and `data:` URLs are immediately readable.
 */
async function checkCrossOriginCanvasReadability(src: string): Promise<boolean> {
  if (!isCrossOriginVideoUrl(src)) {
    return true;
  }

  let cacheKey = src;
  try {
    const parsed = new URL(src);
    cacheKey = `${parsed.origin}${parsed.pathname}`;
  } catch {}

  const cached = CORS_READABILITY_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.checkedAt < CORS_CACHE_TTL_MS) {
    return cached.readable;
  }

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 3500);
  try {
    // Lightweight CORS range probe (1 byte) verifies both CORS headers and reachability
    const resp = await fetch(src, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      headers: { Range: 'bytes=0-0' },
      signal: ctrl.signal
    });
    try {
      await resp.body?.cancel();
    } catch {}
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const isHtmlOrJson =
      ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain');
    const readable = (resp.ok || resp.status === 206) && !isHtmlOrJson;
    CORS_READABILITY_CACHE.set(cacheKey, { readable, checkedAt: Date.now() });
    return readable;
  } catch {
    // TypeError on CORS failure or network abort -> mark non-CORS-readable so server/blob fallback runs immediately
    CORS_READABILITY_CACHE.set(cacheKey, { readable: false, checkedAt: Date.now() });
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Explicitly validates video metadata readiness before seeking:
 * 1. `readyState >= HAVE_METADATA` (>= 1)
 * 2. Finite positive `duration > 0.1`
 * 3. Decoded video dimensions (`videoWidth > 0 && videoHeight > 0`)
 * 4. Clamps the exact 50% middle timestamp strictly within the media's `seekable` range (when reported).
 */
function resolveReadyMiddleSeekTimestamp(
  video: HTMLVideoElement
): { ready: boolean; targetTime: number; duration: number } {
  const readyState = video.readyState;
  const dur = video.duration;
  const hasDimensions = video.videoWidth > 0 && video.videoHeight > 0;

  if (
    readyState < HTMLMediaElement.HAVE_METADATA ||
    !Number.isFinite(dur) ||
    dur <= 0.1 ||
    !hasDimensions
  ) {
    return { ready: false, targetTime: 0, duration: 0 };
  }

  let exactMiddle = Math.max(0.05, Math.min(dur - 0.05, dur * 0.5));

  try {
    if (video.seekable && video.seekable.length > 0) {
      const seekStart = video.seekable.start(0);
      const seekEnd = video.seekable.end(video.seekable.length - 1);
      if (Number.isFinite(seekStart) && Number.isFinite(seekEnd) && seekEnd - seekStart > 0.05) {
        const clampedMin = seekStart + 0.04;
        const clampedMax = Math.max(clampedMin, seekEnd - 0.04);
        exactMiddle = Math.max(clampedMin, Math.min(clampedMax, exactMiddle));
      }
    }
  } catch {}

  return { ready: true, targetTime: exactMiddle, duration: dur };
}

/**
 * Inspects rendered canvas pixels so we only reject truly uninitialized/pure-black (#000000) buffers
 * while preserving authentic dim/low-light video scenes.
 */
function measureFrameLuma(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): { maxBrightness: number; hasPixels: boolean } {
  try {
    const sampleSize = 14;
    const stepX = Math.max(1, Math.floor(width / sampleSize));
    const stepY = Math.max(1, Math.floor(height / sampleSize));
    const imageData = ctx.getImageData(0, 0, width, height).data;

    let maxBrightness = 0;
    let nonZeroAlpha = 0;

    for (let y = Math.floor(stepY / 2); y < height; y += stepY) {
      for (let x = Math.floor(stepX / 2); x < width; x += stepX) {
        const idx = (y * width + x) * 4;
        const r = imageData[idx] ?? 0;
        const g = imageData[idx + 1] ?? 0;
        const b = imageData[idx + 2] ?? 0;
        const a = imageData[idx + 3] ?? 0;
        if (a > 10) nonZeroAlpha++;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luma > maxBrightness) maxBrightness = luma;
      }
    }

    return { maxBrightness, hasPixels: nonZeroAlpha > 0 };
  } catch {
    return { maxBrightness: 128, hasPixels: true };
  }
}

/**
 * Captures the exact 50% middle frame from a single video `src`.
 * Explicitly verifies:
 * - Cross-origin anonymous CORS configuration BEFORE assigning `video.src`
 * - Video metadata readiness (`readyState >= HAVE_METADATA`, finite `duration`, valid `videoWidth/Height`, and `seekable` range) BEFORE seeking
 * - Decoded current frame availability (`readyState >= HAVE_CURRENT_DATA` + paint callback) BEFORE drawing onto canvas
 * - Multi-offset nudge around 50% if exact midpoint lands on pure #000000 fade-to-black
 */
export async function captureVideoFrameFromSrc(
  src: string,
  options?: { isExclusive?: boolean; timeoutMs?: number; skipCorsPrecheck?: boolean }
): Promise<string | null> {
  if (typeof document === 'undefined' || !src) return null;

  const isCrossOrigin = isCrossOriginVideoUrl(src);
  if (isCrossOrigin && !options?.skipCorsPrecheck) {
    const corsReadable = await checkCrossOriginCanvasReadability(src);
    if (!corsReadable) {
      // Cross-origin host blocks anonymous canvas reads; let server FFmpeg or blob fallback handle it immediately
      return null;
    }
  }

  const timeoutMs = options?.timeoutMs ?? 22000;

  return new Promise<string | null>((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');

    // CRITICAL: set crossOrigin BEFORE assigning video.src so CORS headers are requested
    if (isCrossOrigin) {
      video.crossOrigin = 'anonymous';
    }

    // Attach 1x1 invisible element to DOM so iOS Safari & Android Chrome allocate a hardware decoder
    video.style.position = 'fixed';
    video.style.left = '-9999px';
    video.style.top = '-9999px';
    video.style.width = '2px';
    video.style.height = '2px';
    video.style.opacity = '0.001';
    video.style.pointerEvents = 'none';
    video.setAttribute('aria-hidden', 'true');

    let attachedToDom = false;
    try {
      if (document.body) {
        document.body.appendChild(video);
        attachedToDom = true;
      }
    } catch {}

    let settled = false;
    let seekIssued = false;
    let nudgeStep = 0;
    let triedDecoderKick = false;
    let bestFallbackDataUrl: string | null = null;
    let baseMidTimestamp = 0;

    const cleanup = (result: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (decoderKickTimer) window.clearTimeout(decoderKickTimer);
      video.onloadedmetadata = null;
      video.ondurationchange = null;
      video.onloadeddata = null;
      video.oncanplay = null;
      video.onseeked = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {}
      if (attachedToDom && video.parentNode) {
        try {
          video.parentNode.removeChild(video);
        } catch {}
      }
      resolve(result);
    };

    const drawAndMeasureFrame = (): {
      ok: boolean;
      tainted: boolean;
      pureBlack: boolean;
      dataUrl: string | null;
    } => {
      try {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
          return { ok: false, tainted: false, pureBlack: true, dataUrl: null };
        }
        const targetW = Math.min(vw, 480);
        const targetH = Math.max(1, Math.round((vh / vw) * targetW));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          return { ok: false, tainted: false, pureBlack: true, dataUrl: null };
        }
        ctx.drawImage(video, 0, 0, targetW, targetH);
        const { maxBrightness, hasPixels } = measureFrameLuma(ctx, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        if (!dataUrl || dataUrl.length < 300) {
          return { ok: false, tainted: false, pureBlack: true, dataUrl: null };
        }
        const pureBlack = !hasPixels || maxBrightness <= 3;
        return { ok: true, tainted: false, pureBlack, dataUrl };
      } catch {
        // SecurityError from cross-origin tainted canvas
        return { ok: false, tainted: true, pureBlack: false, dataUrl: null };
      }
    };

    const waitForDecodedFrameAndCapture = () => {
      if (settled) return;

      const executeCapture = () => {
        if (settled) return;
        const attempt = drawAndMeasureFrame();

        // Cross-origin tainted canvas -> fail immediately so fallback runs
        if (attempt.tainted) {
          cleanup(null);
          return;
        }

        if (attempt.ok && attempt.dataUrl && !attempt.pureBlack) {
          cleanup(attempt.dataUrl);
          return;
        }

        if (attempt.ok && attempt.dataUrl) {
          bestFallbackDataUrl = attempt.dataUrl;
        }

        // If exact 50% landed on pure #000000 fade-to-black or unflushed frame, nudge slightly around 50%
        if (nudgeStep < 3) {
          const meta = resolveReadyMiddleSeekTimestamp(video);
          if (meta.ready && meta.duration > 0.5) {
            const offsets = [0.02, -0.02, 0.05];
            const deltaRatio = offsets[nudgeStep] ?? 0.03;
            nudgeStep++;
            const nudgedTime = Math.max(
              0.05,
              Math.min(meta.duration - 0.05, baseMidTimestamp + meta.duration * deltaRatio)
            );
            try {
              video.currentTime = nudgedTime;
              return;
            } catch {}
          }
        }

        cleanup(bestFallbackDataUrl);
      };

      const schedulePaintWait = () => {
        if (settled) return;
        const vAny = video as HTMLVideoElement & {
          requestVideoFrameCallback?: (cb: () => void) => number;
        };
        if (typeof vAny.requestVideoFrameCallback === 'function') {
          let fired = false;
          const fallbackTimer = window.setTimeout(() => {
            if (!fired) {
              fired = true;
              executeCapture();
            }
          }, 220);
          try {
            vAny.requestVideoFrameCallback(() => {
              if (!fired) {
                fired = true;
                window.clearTimeout(fallbackTimer);
                executeCapture();
              }
            });
            return;
          } catch {
            window.clearTimeout(fallbackTimer);
          }
        }
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            executeCapture();
          });
        });
      };

      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
        schedulePaintWait();
      } else {
        const onReady = () => {
          video.removeEventListener('canplay', onReady);
          video.removeEventListener('loadeddata', onReady);
          schedulePaintWait();
        };
        video.addEventListener('canplay', onReady, { once: true });
        video.addEventListener('loadeddata', onReady, { once: true });
      }
    };

    const trySeekWhenMetadataReady = () => {
      if (settled || seekIssued) return;
      const meta = resolveReadyMiddleSeekTimestamp(video);
      if (!meta.ready) return;

      seekIssued = true;
      baseMidTimestamp = meta.targetTime;
      try {
        // If already positioned at the target timestamp and frame is decoded, capture immediately
        if (
          Math.abs(video.currentTime - baseMidTimestamp) < 0.03 &&
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
        ) {
          waitForDecodedFrameAndCapture();
        } else {
          video.currentTime = baseMidTimestamp;
        }
      } catch {
        cleanup(null);
      }
    };

    // Wake mobile Safari / Android Chrome decoder if metadata/seek stalls
    const decoderKickTimer = window.setTimeout(() => {
      if (settled || triedDecoderKick) return;
      triedDecoderKick = true;
      try {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (settled) return;
              try {
                video.pause();
              } catch {}
              const meta = resolveReadyMiddleSeekTimestamp(video);
              if (meta.ready && (!seekIssued || Math.abs(video.currentTime - meta.targetTime) > 0.5)) {
                seekIssued = true;
                baseMidTimestamp = meta.targetTime;
                video.currentTime = meta.targetTime;
              }
            })
            .catch(() => {});
        }
      } catch {}
    }, 1600);

    const timeoutId = window.setTimeout(() => cleanup(bestFallbackDataUrl), timeoutMs);

    video.onloadedmetadata = trySeekWhenMetadataReady;
    video.ondurationchange = trySeekWhenMetadataReady;
    video.onloadeddata = trySeekWhenMetadataReady;
    video.oncanplay = trySeekWhenMetadataReady;

    video.onseeked = () => {
      if (!seekIssued) return;
      waitForDecodedFrameAndCapture();
    };

    video.onerror = () => {
      cleanup(bestFallbackDataUrl);
    };

    video.src = src;
    try {
      video.load();
    } catch {
      cleanup(null);
    }
  });
}

/**
 * Extracts the exact 50% middle frame directly from a local File (used in ExclusiveVideoUploadModal).
 */
export async function extractMidframeFromFile(file: File): Promise<string | null> {
  if (typeof URL === 'undefined' || !file) return null;
  const objectUrl = URL.createObjectURL(file);
  try {
    return await captureVideoFrameFromSrc(objectUrl, {
      isExclusive: true,
      timeoutMs: 14000,
      skipCorsPrecheck: true
    });
  } finally {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {}
  }
}

async function fetchJpegAsDataUrl(endpointUrl: string, timeoutMs = 26000): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(endpointUrl, {
      method: 'GET',
      credentials: 'same-origin',
      signal: ctrl.signal
    });
    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) return null;
    const blob = await resp.blob();
    if (!blob || blob.size < 350) return null;

    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : null;
        resolve(res && res.startsWith('data:image/') ? res : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchServerDriveMidframe(
  fileId: string,
  resourceKey?: string
): Promise<string | null> {
  if (!isSameOriginDriveBackendLikelyAvailable()) return null;
  const params = new URLSearchParams({ id: fileId });
  if (resourceKey) params.set('rk', resourceKey);
  const ticket = getCachedBackendDriveStreamTicketSync();
  if (ticket) params.set('ticket', ticket);
  return fetchJpegAsDataUrl(`/api/drive/midframe?${params.toString()}`, 28000);
}

async function fetchServerExternalVideoMidframe(rawUrl: string): Promise<string | null> {
  if (!isSameOriginDriveBackendLikelyAvailable()) return null;
  if (!/^https?:\/\//i.test(rawUrl)) return null;
  const params = new URLSearchParams({ url: rawUrl });
  return fetchJpegAsDataUrl(`/api/video/midframe?${params.toString()}`, 28000);
}

/**
 * Builds an ordered list of verified playable URLs for client-side HTML5 `<video>` middle-frame extraction.
 */
async function buildVerifiedClientVideoCandidates(
  rawUrl: string,
  isExclusive: boolean,
  preloadedSrc?: string
): Promise<string[]> {
  const clean = rawUrl.trim();
  if (!clean) return [];

  const candidates: string[] = [];
  const pushUnique = (u?: string | null) => {
    const val = (u || '').trim();
    if (val && !candidates.includes(val)) {
      candidates.push(val);
    }
  };

  if (preloadedSrc) {
    pushUnique(preloadedSrc);
  }

  // 1. Pre-warmed local browser blob cache (same-origin blob: -> zero CORS issues)
  const syncBlob = getPrewarmedExclusiveVideoUrlSync(clean);
  if (syncBlob?.objectUrl) {
    pushUnique(syncBlob.objectUrl);
  } else {
    const diskBlob = await getCachedExclusiveVideoBlob(clean).catch(() => null);
    if (diskBlob?.objectUrl) {
      pushUnique(diskBlob.objectUrl);
    }
  }

  // 2. Local Firestore-backed cloudfile:// videos (use local cache only — never burn Firestore reads for card thumbnails)
  if (isCloudFileUrl(clean)) {
    const resolved = await getCachedCloudFileObjectUrl(clean).catch(() => null);
    if (resolved?.objectUrl && (!resolved.mimeType || resolved.mimeType.startsWith('video/'))) {
      pushUnique(resolved.objectUrl);
    }
    return candidates;
  }

  // 3. Local blob/data video URLs
  if (clean.startsWith('blob:') || clean.startsWith('data:video/')) {
    pushUnique(clean);
    return candidates;
  }

  // 4. Google Drive videos: verified same-origin proxy first (same-origin, zero CORS) then verified Worker
  const driveId = extractDriveFileId(clean) || extractGoogleDriveId(clean);
  if (driveId) {
    const rk = extractGoogleDriveResourceKey(clean) || undefined;

    if (isSameOriginDriveBackendLikelyAvailable()) {
      const ticket = getCachedBackendDriveStreamTicketSync();
      const proxyBase = buildDriveProxyStreamUrl(driveId, rk, ticket || undefined);
      if (proxyBase) {
        pushUnique(`${proxyBase}${proxyBase.includes('?') ? '&' : '?'}raw=1`);
      }
    }

    const configuredWorker = (getStoredWorkerBaseUrl() || '').trim();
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
        const workerUrl = buildWorkerStreamUrl(configuredWorker, driveId, rk);
        if (workerUrl) {
          pushUnique(`${workerUrl}${workerUrl.includes('?') ? '&' : '?'}raw=1`);
        }
      }
    }

    return candidates;
  }

  // 5. Direct MP4/WebM/CDN URLs (will undergo explicit cross-origin CORS pre-check before mounting <video>)
  if (isDirectVideoFileUrl(clean) || (isExclusive && /^https?:\/\//i.test(clean))) {
    pushUnique(clean);
  }

  return candidates;
}

/**
 * Extracts the exact 50% middle frame for ALL videos (Drive MP4/MKV/HEVC/MPEG-TS, cloudfile://,
 * external CDN, or local blob), checking cross-origin readability and video metadata readiness
 * before seeking, with server FFmpeg & pre-warmed blob fallbacks and persistent IndexedDB caching.
 */
export function extractVideoFrameThumbnail(
  rawUrl: string,
  isExclusive: boolean = false,
  options?: { priority?: boolean; preloadedSrc?: string; forceRetry?: boolean }
): Promise<string | null> {
  const clean = (rawUrl || '').trim();
  if (!clean) return Promise.resolve(null);

  const cacheKey = buildVideoFrameCacheKey(clean, isExclusive);
  const memCached = EXTRACTED_FRAME_CACHE.get(cacheKey);
  if (memCached) return Promise.resolve(memCached);

  if (!options?.forceRetry && !options?.preloadedSrc) {
    const failedAt = FAILED_EXTRACTION_TIMESTAMPS.get(cacheKey);
    if (failedAt && Date.now() - failedAt < FAILED_RETRY_COOLDOWN_MS) {
      return Promise.resolve(null);
    }
  }

  const inflight = INFLIGHT_EXTRACTIONS.get(cacheKey);
  if (inflight) return inflight;

  const priority = Boolean(options?.priority);

  const task = (async (): Promise<string | null> => {
    if (typeof document === 'undefined') return null;

    // Step 1: Persistent IndexedDB check (~2ms on revisits)
    const persisted = await readMidframeFromIdb(cacheKey).catch(() => null);
    if (persisted) {
      EXTRACTED_FRAME_CACHE.set(cacheKey, persisted);
      notifyMidframeListeners(cacheKey, persisted);
      return persisted;
    }

    // On 2G / Save-Data devices, avoid heavy remote video fetches purely for card thumbnails unless priority
    if (!priority && !options?.preloadedSrc && isVerySlowConnection()) {
      return null;
    }

    // Step 2: If video is ALREADY a local blob / data URI / pre-warmed RAM blob,
    // extract exact 50% middle frame directly in client `<video>` at ~80ms (same-origin, zero CORS)!
    const localPreloadedSrc =
      options?.preloadedSrc ||
      (clean.startsWith('blob:') || clean.startsWith('data:video/') ? clean : '') ||
      getPrewarmedExclusiveVideoUrlSync(clean)?.objectUrl ||
      '';

    if (localPreloadedSrc) {
      const fastLocalFrame = await runVideoDecoderLimited(priority, () =>
        captureVideoFrameFromSrc(localPreloadedSrc, {
          isExclusive,
          timeoutMs: 14000,
          skipCorsPrecheck: true
        })
      );
      if (fastLocalFrame) {
        persistFrame(cacheKey, fastLocalFrame);
        return fastLocalFrame;
      }
    }

    // Step 3: Local cloudfile:// blob extraction (local cache only; avoid background Firestore chunk reads)
    if (isCloudFileUrl(clean)) {
      const cloudFrame = await runVideoDecoderLimited(priority, async () => {
        const resolved = await getCachedCloudFileObjectUrl(clean).catch(() => null);
        if (!resolved?.objectUrl || (resolved.mimeType && !resolved.mimeType.startsWith('video/'))) {
          return null;
        }
        return captureVideoFrameFromSrc(resolved.objectUrl, {
          isExclusive,
          timeoutMs: 16000,
          skipCorsPrecheck: true
        });
      });
      if (cloudFrame) {
        persistFrame(cacheKey, cloudFrame);
        return cloudFrame;
      }
      FAILED_EXTRACTION_TIMESTAMPS.set(cacheKey, Date.now());
      return null;
    }

    const driveId = extractDriveFileId(clean) || extractGoogleDriveId(clean);
    const rk = driveId ? extractGoogleDriveResourceKey(clean) || undefined : undefined;
    const backendAvailable = isSameOriginDriveBackendLikelyAvailable();

    // Step 4: When full-stack backend is available, use our tiny (~18 KB JPEG) FFmpeg
    // `/api/drive/midframe` or `/api/video/midframe` endpoint FIRST for ALL remote videos!
    // Guarantees exact 50% middle frame across MP4, MKV, HEVC, MPEG-TS, MOV, WebM & CORS-restricted hosts.
    if (backendAvailable) {
      const serverFrame = await runServerMidframeLimited(priority, async () => {
        if (driveId) {
          return fetchServerDriveMidframe(driveId, rk).catch(() => null);
        }
        if (/^https?:\/\//i.test(clean)) {
          return fetchServerExternalVideoMidframe(clean).catch(() => null);
        }
        return null;
      });
      if (serverFrame) {
        persistFrame(cacheKey, serverFrame);
        return serverFrame;
      }
    }

    // Step 5: Client-side HTML5 `<video>` exact 50% extraction (with explicit CORS & metadata readiness checks)
    const clientFrame = await runVideoDecoderLimited(priority, async () => {
      const candidates = await buildVerifiedClientVideoCandidates(
        clean,
        isExclusive,
        options?.preloadedSrc
      ).catch(() => [] as string[]);

      for (const candidateSrc of candidates) {
        const frame = await captureVideoFrameFromSrc(candidateSrc, {
          isExclusive,
          timeoutMs: candidateSrc.startsWith('blob:') ? 14000 : 22000
        });
        if (frame) return frame;
      }

      return null;
    });

    if (clientFrame) {
      persistFrame(cacheKey, clientFrame);
      return clientFrame;
    }

    FAILED_EXTRACTION_TIMESTAMPS.set(cacheKey, Date.now());
    return null;
  })().finally(() => {
    INFLIGHT_EXTRACTIONS.delete(cacheKey);
  });

  INFLIGHT_EXTRACTIONS.set(cacheKey, task);
  return task;
}

/**
 * Quietly pre-warms thumbnails for the top videos in a subject or video folder
 * so cards paint immediately when the user enters the Lectures/Videos view.
 */
export function prewarmFolderVideoMidframes(
  urls: string[],
  isExclusive: boolean = false,
  maxCount: number = 6
): void {
  if (typeof window === 'undefined' || !urls.length || isVerySlowConnection()) return;
  let queued = 0;
  for (const rawUrl of urls) {
    if (queued >= maxCount) break;
    const clean = (rawUrl || '').trim();
    if (!clean) continue;
    // Skip YouTube (uses instant img.youtube.com thumbnails)
    if (/(?:youtube\.com|youtu\.be)/i.test(clean)) continue;
    const key = buildVideoFrameCacheKey(clean, isExclusive);
    if (!key || EXTRACTED_FRAME_CACHE.has(key) || INFLIGHT_EXTRACTIONS.has(key)) {
      continue;
    }
    queued++;
    void extractVideoFrameThumbnail(clean, isExclusive, { priority: false });
  }
}

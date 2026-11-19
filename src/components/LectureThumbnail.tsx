import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  extractYouTubeId,
  extractGoogleDriveId,
  extractGoogleDriveResourceKey,
  getGoogleDriveThumbnail,
  getGoogleDriveAltThumbnail,
  normalizeMeshOrProxyUrl
} from '../utils/driveUtils';
import { getRuntimeOptimizationState } from '../services/backgroundOptimizerService';
import { isCloudFileUrl, resolveCloudFileToObjectUrl } from '../utils/cloudFileStorage';

interface LectureThumbnailProps {
  url?: string;
  thumbnailUrl?: string;
  title: string;
  chapter?: string;
  isExclusive?: boolean;
  priority?: boolean;
  className?: string;
}

const EXTRACTED_FRAME_CACHE = new Map<string, string>();
const WARM_IMAGE_URL_CACHE = new Set<string>();
const SESSION_CACHE_PREFIX = 'sapro_midframe50_v1:';

// Shared singleton IntersectionObserver pool keyed by rootMargin so grids with dozens of
// lecture cards share a single browser observer with minimal memory overhead.
interface ObserverPoolEntry {
  observer: IntersectionObserver;
  callbacks: WeakMap<Element, () => void>;
}
const SHARED_OBSERVERS = new Map<string, ObserverPoolEntry>();

function observeThumbnailVisibility(
  el: Element,
  rootMargin: string,
  onVisible: () => void
): () => void {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
    onVisible();
    return () => {};
  }

  let pool = SHARED_OBSERVERS.get(rootMargin);
  if (!pool) {
    const callbacks = new WeakMap<Element, () => void>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.intersectionRatio > 0) {
            const cb = callbacks.get(entry.target);
            callbacks.delete(entry.target);
            observer.unobserve(entry.target);
            if (cb) cb();
          }
        }
      },
      { rootMargin, threshold: 0.01 }
    );
    pool = { observer, callbacks };
    SHARED_OBSERVERS.set(rootMargin, pool);
  }

  pool.callbacks.set(el, onVisible);
  pool.observer.observe(el);

  return () => {
    pool?.callbacks.delete(el);
    pool?.observer.unobserve(el);
  };
}

function readCachedMidFrame(cacheKey: string): string | null {
  const mem = EXTRACTED_FRAME_CACHE.get(cacheKey);
  if (mem) return mem;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const saved = sessionStorage.getItem(`${SESSION_CACHE_PREFIX}${cacheKey}`);
      if (saved && saved.startsWith('data:image/')) {
        EXTRACTED_FRAME_CACHE.set(cacheKey, saved);
        return saved;
      }
    }
  } catch {}
  return null;
}

function writeCachedMidFrame(cacheKey: string, dataUrl: string): void {
  EXTRACTED_FRAME_CACHE.set(cacheKey, dataUrl);
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(`${SESSION_CACHE_PREFIX}${cacheKey}`, dataUrl);
    }
  } catch {
    // Ignore sessionStorage quota overflow; in-memory Map still retains it
  }
}

// Concurrency limiter (max 2 simultaneous video frame decoders) so visible grids
// extract exact 50% middle frames smoothly without saturating mobile/PC bandwidth or RAM
const MAX_CONCURRENT_EXTRACTORS = 2;
let activeExtractors = 0;
const extractorQueue: Array<() => void> = [];

function acquireExtractorSlot(): Promise<void> {
  if (activeExtractors < MAX_CONCURRENT_EXTRACTORS) {
    activeExtractors += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    extractorQueue.push(() => {
      activeExtractors += 1;
      resolve();
    });
  });
}

function releaseExtractorSlot(): void {
  activeExtractors = Math.max(0, activeExtractors - 1);
  const next = extractorQueue.shift();
  if (next) next();
}

/**
 * Rejects any AI-generated or placeholder stock graphics so lectures
 * render ONLY authentic user-provided thumbnails or genuine exact-50% video frames.
 */
function isAuthenticUserThumbnail(src: string | undefined | null): boolean {
  if (!src || !src.trim()) return false;
  const clean = src.trim().toLowerCase();
  if (
    clean.includes('liquid-glass-videos-dp') ||
    clean.includes('liquid-glass-photos-dp') ||
    clean.includes('unsplash.com') ||
    clean.includes('picsum.photos') ||
    clean.includes('placeholder') ||
    clean.includes('drive.google.com/thumbnail') ||
    clean.includes('lh3.googleusercontent.com/d/')
  ) {
    return false;
  }
  return true;
}

export const LectureThumbnail: React.FC<LectureThumbnailProps> = ({
  url,
  thumbnailUrl,
  title,
  chapter,
  priority = false,
  className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-500'
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const cacheKey = `mid50:${url || ''}`;
  const hasAuthenticCustomThumb = useMemo(
    () => isAuthenticUserThumbnail(thumbnailUrl),
    [thumbnailUrl]
  );

  // Fast low-bandwidth progressive preview placeholder (only fetched after entering viewport)
  const lowResPreviewUrl = useMemo(() => {
    const ytId = extractYouTubeId(url);
    if (ytId) return `https://img.youtube.com/vi/${ytId}/mqdefault.jpg`;
    const driveId = extractGoogleDriveId(url);
    if (driveId) return getGoogleDriveThumbnail(url, 'w320');
    return null;
  }, [url]);

  const candidates = useMemo(() => {
    const list: string[] = [];
    if (thumbnailUrl && thumbnailUrl.trim() && isAuthenticUserThumbnail(thumbnailUrl)) {
      list.push(thumbnailUrl.trim());
    } else if (thumbnailUrl && /drive\.google\.com\/thumbnail|lh3\.googleusercontent\.com\/d\//i.test(thumbnailUrl)) {
      list.push(thumbnailUrl.trim());
    }
    const ytId = extractYouTubeId(url);
    if (ytId) {
      list.push(`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`);
      list.push(`https://img.youtube.com/vi/${ytId}/maxresdefault.jpg`);
      list.push(`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`);
    }
    const driveId = extractGoogleDriveId(url);
    if (driveId) {
      const primaryDriveThumb = getGoogleDriveThumbnail(url, 'w800');
      const altDriveThumb = getGoogleDriveAltThumbnail(url);
      const compactDriveThumb = getGoogleDriveThumbnail(url, 'w480');
      if (primaryDriveThumb) list.push(primaryDriveThumb);
      if (altDriveThumb) list.push(altDriveThumb);
      if (compactDriveThumb) list.push(compactDriveThumb);
    }
    return Array.from(new Set(list));
  }, [url, thumbnailUrl, hasAuthenticCustomThumb]);

  // Strictly start false when IntersectionObserver is available so off-screen lecture thumbnails
  // NEVER initiate image fetches or video decoders until entering the viewport
  const [inViewport, setInViewport] = useState<boolean>(
    () => typeof window !== 'undefined' && typeof IntersectionObserver === 'undefined'
  );
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [extractedFrame, setExtractedFrame] = useState<string | null>(
    () => (url ? readCachedMidFrame(cacheKey) : null)
  );
  const [hasError, setHasError] = useState(false);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [primaryLoaded, setPrimaryLoaded] = useState(false);

  const activeSrc =
    extractedFrame || (candidateIdx < candidates.length ? candidates[candidateIdx] : null);

  // Observe viewport entry via shared IntersectionObserver before triggering any network loads
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const { viewportRootMargin } = getRuntimeOptimizationState();
    const rootMargin = viewportRootMargin || '120px 0px';

    return observeThumbnailVisibility(el, rootMargin, () => {
      setInViewport(true);
    });
  }, [url, thumbnailUrl]);

  // Reset states cleanly on URL change and mark warm cache hits immediately once visible
  useEffect(() => {
    setCandidateIdx(0);
    setHasError(false);
    setPreviewLoaded(false);
    const cachedFrame = url ? readCachedMidFrame(cacheKey) : null;
    setExtractedFrame(cachedFrame);
    const firstSrc = cachedFrame || (candidates.length > 0 ? candidates[0] : null);
    setPrimaryLoaded(Boolean(firstSrc && WARM_IMAGE_URL_CACHE.has(firstSrc)));
  }, [url, thumbnailUrl, cacheKey, candidates]);

  // Exact 50% Middle-Frame Video DP Extraction (strictly gated behind inViewport === true)
  // NEVER extracts start/end/random frames; waits until card enters viewport.
  useEffect(() => {
    if (!url || !inViewport || hasAuthenticCustomThumb || extractedFrame) return;

    const cachedNow = readCachedMidFrame(cacheKey);
    if (cachedNow) {
      setExtractedFrame(cachedNow);
      setPrimaryLoaded(true);
      return;
    }

    const ytId = extractYouTubeId(url);
    if (ytId) return;

    const isDirectVideo =
      /\.(mp4|webm|m4v|mov)(\?.*)?$/i.test(url) ||
      url.startsWith('blob:') ||
      url.startsWith('data:video/') ||
      /^mesh:\/\//i.test(url) ||
      url.includes('/api/media/mesh-stream/') ||
      url.includes('/api/media/cloud-stream/') ||
      url.startsWith('/api/media/gdrive-stream/');
    const isCloudStream = isCloudFileUrl(url);
    const driveId = extractGoogleDriveId(url);

    if (!isDirectVideo && !isCloudStream && !driveId) {
      return;
    }

    let cancelled = false;
    let slotAcquired = false;
    let video: HTMLVideoElement | null = null;
    let decoderSafetyTimeout: number | null = null;

    const releaseVideoDecoder = () => {
      if (decoderSafetyTimeout !== null) {
        window.clearTimeout(decoderSafetyTimeout);
        decoderSafetyTimeout = null;
      }
      if (video) {
        try {
          video.onloadedmetadata = null;
          video.onseeked = null;
          video.onerror = null;
          video.pause();
          video.removeAttribute('src');
          video.srcObject = null;
          video.load();
        } catch {}
        video = null;
      }
      if (slotAcquired) {
        slotAcquired = false;
        releaseExtractorSlot();
      }
    };

    const runExtraction = async () => {
      await acquireExtractorSlot();
      if (cancelled) {
        releaseExtractorSlot();
        return;
      }
      slotAcquired = true;

      video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.preload = 'metadata';

      decoderSafetyTimeout = window.setTimeout(() => {
        cancelled = true;
        releaseVideoDecoder();
      }, driveId ? 14000 : 9000);

      video.onerror = () => {
        cancelled = true;
        releaseVideoDecoder();
      };

      video.onloadedmetadata = () => {
        if (cancelled || !video) {
          releaseVideoDecoder();
          return;
        }
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        if (dur <= 0) {
          releaseVideoDecoder();
          return;
        }
        // Permanently locked to the EXACT 50% middle frame of the video
        const exactMiddleTime = Number((dur * 0.5).toFixed(2));
        try {
          video.currentTime = exactMiddleTime;
        } catch {
          releaseVideoDecoder();
        }
      };

      video.onseeked = () => {
        if (cancelled || !video) {
          releaseVideoDecoder();
          return;
        }
        try {
          const vw = video.videoWidth || 480;
          const vh = video.videoHeight || 270;
          const maxDim = 480;
          let targetW = vw;
          let targetH = vh;
          if (targetW > maxDim || targetH > maxDim) {
            if (targetW >= targetH) {
              targetH = Math.max(1, Math.round((vh * maxDim) / vw));
              targetW = maxDim;
            } else {
              targetW = Math.max(1, Math.round((vw * maxDim) / vh));
              targetH = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, targetW, targetH);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
            if (dataUrl && dataUrl.length > 120) {
              writeCachedMidFrame(cacheKey, dataUrl);
              setExtractedFrame(dataUrl);
              setHasError(false);
              setPrimaryLoaded(true);
            }
          }
        } catch {
          // Cross-origin tainted canvas or decode error — fall back cleanly to candidate thumbnail
        } finally {
          releaseVideoDecoder();
        }
      };

      if (isCloudStream) {
        try {
          const resolved = await resolveCloudFileToObjectUrl(url);
          if (cancelled || !resolved || !video) {
            releaseVideoDecoder();
            return;
          }
          if (resolved.mimeType.startsWith('video/') || resolved.fileType === 'video') {
            video.src = resolved.objectUrl;
          } else {
            releaseVideoDecoder();
          }
        } catch {
          releaseVideoDecoder();
        }
      } else if (driveId && !url.startsWith('/api/media/gdrive-stream/')) {
        const rk = extractGoogleDriveResourceKey(url);
        const rkParam = rk ? `&rk=${encodeURIComponent(rk)}` : '';
        video.src = `/api/media/gdrive-stream/${encodeURIComponent(driveId)}?kind=video&mode=transcode&q=360p${rkParam}`;
      } else {
        video.src = normalizeMeshOrProxyUrl(url);
      }
    };

    void runExtraction();

    return () => {
      cancelled = true;
      releaseVideoDecoder();
    };
  }, [url, inViewport, hasAuthenticCustomThumb, extractedFrame, cacheKey]);

  if (activeSrc && !hasError) {
    const showLowResStage =
      inViewport &&
      !primaryLoaded &&
      Boolean(lowResPreviewUrl) &&
      lowResPreviewUrl !== activeSrc;

    return (
      <div
        ref={containerRef}
        data-thumbnail-in-viewport={inViewport ? 'true' : 'false'}
        data-thumbnail-loaded={primaryLoaded ? 'true' : 'false'}
        className="relative w-full h-full overflow-hidden bg-slate-900"
      >
        {/* Stage 0: Zero-network shimmer skeleton before viewport entry & until first pixel decodes */}
        {(!inViewport || (!primaryLoaded && !previewLoaded)) && (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-black animate-pulse"
          />
        )}

        {/* Stage 1: Instant low-resolution progressive preview (only fetched once inside viewport) */}
        {showLowResStage && lowResPreviewUrl && (
          <img
            src={lowResPreviewUrl}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setPreviewLoaded(true)}
            className={`${className} absolute inset-0 blur-[6px] scale-[1.03] transition-opacity duration-200 ${
              previewLoaded ? 'opacity-90' : 'opacity-0'
            }`}
          />
        )}

        {/* Stage 2: High-resolution / exact-50% thumbnail with smooth blur-up decode reveal */}
        {inViewport && (
          <img
            src={activeSrc}
            alt={title}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            {...({
              fetchpriority: priority ? 'high' : 'low'
            } as React.ImgHTMLAttributes<HTMLImageElement>)}
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              const imgEl = e.currentTarget;
              const markReady = () => {
                WARM_IMAGE_URL_CACHE.add(activeSrc);
                setPrimaryLoaded(true);
              };
              if (typeof imgEl.decode === 'function') {
                imgEl.decode().then(markReady).catch(markReady);
              } else {
                markReady();
              }
            }}
            onError={() => {
              if (!extractedFrame && candidateIdx + 1 < candidates.length) {
                setCandidateIdx((idx) => idx + 1);
              } else {
                setHasError(true);
              }
            }}
            className={`${className} transition-all duration-300 ease-out ${
              primaryLoaded ? 'opacity-100 blur-0 scale-100' : 'opacity-0 blur-[8px] scale-[1.03]'
            }`}
          />
        )}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-thumbnail-in-viewport={inViewport ? 'true' : 'false'}
      className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-black flex items-center justify-center p-3 select-none"
    >
      <div className="relative z-10 text-left w-full pl-2">
        {chapter && chapter.trim().toLowerCase() !== 'general' && (
          <span className="block text-[11px] font-black text-amber-300/90 tracking-wide uppercase line-clamp-1">
            {chapter}
          </span>
        )}
        <span className="block text-xs sm:text-sm font-black text-white/90 tracking-tight mt-0.5 line-clamp-1">
          {title}
        </span>
      </div>
    </div>
  );
};

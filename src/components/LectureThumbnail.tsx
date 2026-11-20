import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  extractYouTubeId,
  extractGoogleDriveId,
  extractGoogleDriveResourceKey,
  getGoogleDriveThumbnail,
  getGoogleDriveAltThumbnail,
  getDirectGoogleDriveStreamUrl,
  getFreeRangeProbeUrl,
  isDirectVideoFileUrl
} from '../utils/driveUtils';
import { isCloudFileUrl, resolveCloudFileToObjectUrl } from '../utils/cloudFileStorage';
import { getRuntimeOptimizationState } from '../services/backgroundOptimizerService';

interface LectureThumbnailProps {
  url?: string;
  thumbnailUrl?: string;
  title: string;
  chapter?: string;
  isExclusive?: boolean;
  priority?: boolean;
  className?: string;
}

const WARM_IMAGE_URL_CACHE = new Set<string>();
const EXTRACTED_FRAME_CACHE = new Map<string, string>();
const INFLIGHT_EXTRACTIONS = new Map<string, Promise<string | null>>();
const DRIVE_STREAMABLE_PROBE_CACHE = new Map<string, boolean>();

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

/**
 * Rejects any AI-generated, stock, or generic folder placeholder images so Aarambh Batch
 * and lecture cards display ONLY authentic user-provided thumbnails or real video frames.
 */
function isUsableCustomThumbnail(src: string | undefined | null): boolean {
  if (!src || !src.trim()) return false;
  const clean = src.trim().toLowerCase();
  if (
    clean.includes('liquid-glass-videos-dp') ||
    clean.includes('liquid-glass-photos-dp') ||
    clean.includes('unsplash.com') ||
    clean.includes('picsum.photos') ||
    clean.includes('placeholder') ||
    clean.includes('ai-generated') ||
    clean.includes('mps_glass_') ||
    clean.endsWith('/lecture-dp.jpg') ||
    clean.endsWith('/lecture-dp.webp') ||
    clean.endsWith('/lecture-dp.avif') ||
    clean.endsWith('/notes-dp.jpg') ||
    clean.endsWith('/dpp-dp.jpg') ||
    clean.endsWith('/acp-dp.jpg') ||
    clean.endsWith('/module-dp.jpg') ||
    clean.endsWith('/test-dp.jpg')
  ) {
    return false;
  }
  return true;
}

/**
 * Resolves a playable video source URL for client-side frame extraction.
 */
async function resolveExtractableVideoSource(rawUrl: string): Promise<{ src: string; revoke: boolean } | null> {
  const clean = rawUrl.trim();
  if (!clean) return null;

  if (isCloudFileUrl(clean)) {
    const resolved = await resolveCloudFileToObjectUrl(clean);
    if (!resolved) return null;
    if (resolved.mimeType && !resolved.mimeType.startsWith('video/')) {
      return null;
    }
    return { src: resolved.objectUrl, revoke: false };
  }

  if (isDirectVideoFileUrl(clean) || clean.startsWith('blob:') || clean.startsWith('data:video/')) {
    return { src: clean, revoke: false };
  }

  const driveId = extractGoogleDriveId(clean);
  if (driveId) {
    let streamable = DRIVE_STREAMABLE_PROBE_CACHE.get(driveId);
    if (streamable === undefined) {
      try {
        const rk = extractGoogleDriveResourceKey(clean) || undefined;
        const probeResp = await fetch(getFreeRangeProbeUrl(driveId, rk));
        const data = (await probeResp.json().catch(() => null)) as { streamable?: boolean } | null;
        streamable = Boolean(probeResp.ok && data?.streamable === true);
      } catch {
        streamable = false;
      }
      DRIVE_STREAMABLE_PROBE_CACHE.set(driveId, streamable);
    }
    if (streamable) {
      const driveStream = getDirectGoogleDriveStreamUrl(clean);
      if (driveStream) {
        return { src: driveStream, revoke: false };
      }
    }
  }

  return null;
}

/**
 * Extracts a real frame from an HTML5 <video> element onto an offscreen canvas.
 * - Standard lectures (`!isExclusive`): captures frame at `currentTime = 0`.
 * - Exclusive content (`isExclusive`): seeks randomly strictly between 25% and 75%
 *   of `video.duration` on `loadedmetadata`, then captures the frame on `seeked`.
 */
function extractVideoFrameThumbnail(rawUrl: string, isExclusive: boolean): Promise<string | null> {
  const cacheKey = `${isExclusive ? 'excl' : 'std'}::${rawUrl}`;
  const cached = EXTRACTED_FRAME_CACHE.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const existing = INFLIGHT_EXTRACTIONS.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    if (typeof document === 'undefined') return null;

    const resolved = await resolveExtractableVideoSource(rawUrl).catch(() => null);
    if (!resolved) return null;

    return new Promise<string | null>((resolve) => {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'metadata';
      if (!resolved.src.startsWith('blob:') && !resolved.src.startsWith('data:')) {
        video.crossOrigin = 'anonymous';
      }

      let settled = false;
      const cleanup = (result: string | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        video.onloadedmetadata = null;
        video.onloadeddata = null;
        video.onseeked = null;
        video.onerror = null;
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {}
        if (result) {
          EXTRACTED_FRAME_CACHE.set(cacheKey, result);
        }
        resolve(result);
      };

      const captureFrame = () => {
        try {
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          if (!vw || !vh) {
            cleanup(null);
            return;
          }
          const targetW = Math.min(vw, 480);
          const targetH = Math.max(1, Math.round((vh / vw) * targetW));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            cleanup(null);
            return;
          }
          ctx.drawImage(video, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.76);
          cleanup(dataUrl && dataUrl.length > 100 ? dataUrl : null);
        } catch {
          // Cross-origin tainted canvas or unsupported codec -> fail silently
          cleanup(null);
        }
      };

      const timeoutId = window.setTimeout(() => cleanup(null), 7000);

      video.onloadedmetadata = () => {
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        if (isExclusive && dur > 0.5) {
          // Strictly seek randomly between 25% and 75% of total duration
          const randomFraction = 0.25 + Math.random() * 0.5;
          const targetTime = Math.max(0.1, Math.min(dur - 0.1, dur * randomFraction));
          try {
            video.currentTime = targetTime;
          } catch {
            captureFrame();
          }
        } else {
          // Standard lecture: capture at currentTime = 0
          try {
            if (video.currentTime !== 0) {
              video.currentTime = 0;
            } else if (video.readyState >= 2) {
              captureFrame();
            }
          } catch {
            if (video.readyState >= 2) captureFrame();
          }
        }
      };

      video.onloadeddata = () => {
        if (!isExclusive && video.currentTime === 0) {
          captureFrame();
        }
      };

      video.onseeked = () => {
        captureFrame();
      };

      video.onerror = () => {
        cleanup(null);
      };

      video.src = resolved.src;
      try {
        video.load();
      } catch {
        cleanup(null);
      }
    });
  })().finally(() => {
    INFLIGHT_EXTRACTIONS.delete(cacheKey);
  });

  INFLIGHT_EXTRACTIONS.set(cacheKey, task);
  return task;
}

const LectureThumbnailInner: React.FC<LectureThumbnailProps> = ({
  url,
  thumbnailUrl,
  title,
  chapter,
  isExclusive = false,
  priority = false,
  className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-300'
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const hasCustomThumb = isUsableCustomThumbnail(thumbnailUrl);
  const canExtractVideoFrame = Boolean(
    url &&
      (isDirectVideoFileUrl(url) ||
        isCloudFileUrl(url) ||
        url.startsWith('blob:') ||
        url.startsWith('data:video/') ||
        Boolean(extractGoogleDriveId(url)))
  );

  const frameCacheKey = url ? `${isExclusive ? 'excl' : 'std'}::${url}` : '';
  const [extractedFrame, setExtractedFrame] = useState<string | null>(() =>
    frameCacheKey ? EXTRACTED_FRAME_CACHE.get(frameCacheKey) || null : null
  );

  const candidates = useMemo(() => {
    const list: string[] = [];
    if (hasCustomThumb) {
      list.push(thumbnailUrl!.trim());
    }
    // For exclusive videos without a custom thumbnail, prioritize the randomized 25%–75% video frame
    if (isExclusive && extractedFrame) {
      list.push(extractedFrame);
    }
    const ytId = extractYouTubeId(url);
    if (ytId) {
      list.push(`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`);
      list.push(`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`);
    }
    const driveId = extractGoogleDriveId(url);
    if (driveId) {
      const primaryDriveThumb = getGoogleDriveThumbnail(url, 'w640');
      const altDriveThumb = getGoogleDriveAltThumbnail(url);
      const compactDriveThumb = getGoogleDriveThumbnail(url, 'w480');
      if (primaryDriveThumb) list.push(primaryDriveThumb);
      if (altDriveThumb) list.push(altDriveThumb);
      if (compactDriveThumb) list.push(compactDriveThumb);
    }
    if (!isExclusive && extractedFrame) {
      list.push(extractedFrame);
    }
    return Array.from(new Set(list));
  }, [url, thumbnailUrl, hasCustomThumb, isExclusive, extractedFrame]);

  const [inViewport, setInViewport] = useState<boolean>(
    () =>
      priority ||
      (typeof window !== 'undefined' && typeof IntersectionObserver === 'undefined')
  );
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [primaryLoaded, setPrimaryLoaded] = useState<boolean>(() => {
    const first = candidates[0];
    return Boolean(first && (first.startsWith('data:') || WARM_IMAGE_URL_CACHE.has(first)));
  });

  const activeSrc = candidateIdx < candidates.length ? candidates[candidateIdx] : null;

  useEffect(() => {
    if (inViewport) return;
    const el = containerRef.current;
    if (!el) return;

    const { viewportRootMargin } = getRuntimeOptimizationState();
    const rootMargin = viewportRootMargin || '220px 0px';

    return observeThumbnailVisibility(el, rootMargin, () => {
      setInViewport(true);
    });
  }, [inViewport, url, thumbnailUrl]);

  useEffect(() => {
    setCandidateIdx(0);
    setHasError(false);
    const firstSrc = candidates[0] || null;
    setPrimaryLoaded(
      Boolean(firstSrc && (firstSrc.startsWith('data:') || WARM_IMAGE_URL_CACHE.has(firstSrc)))
    );
  }, [url, thumbnailUrl, candidates]);

  // Trigger HTML5 video frame extraction when visible and no custom thumbnail is supplied
  // (for exclusive content, always extract 25%–75% frame; for standard lectures, extract 0s frame when no Drive/image candidate exists or when image candidates fail)
  useEffect(() => {
    if (!inViewport || !url || hasCustomThumb || extractedFrame || !canExtractVideoFrame) return;

    const shouldExtractImmediately =
      isExclusive ||
      isDirectVideoFileUrl(url) ||
      isCloudFileUrl(url) ||
      url.startsWith('blob:') ||
      url.startsWith('data:video/') ||
      hasError ||
      candidates.length === 0;

    if (!shouldExtractImmediately) return;

    let cancelled = false;
    extractVideoFrameThumbnail(url, isExclusive).then((frame) => {
      if (!cancelled && frame) {
        setExtractedFrame(frame);
        setHasError(false);
        setCandidateIdx(0);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [inViewport, url, hasCustomThumb, extractedFrame, canExtractVideoFrame, isExclusive, hasError, candidates.length]);

  if (activeSrc && !hasError) {
    return (
      <div
        ref={containerRef}
        data-thumbnail-in-viewport={inViewport ? 'true' : 'false'}
        data-thumbnail-loaded={primaryLoaded ? 'true' : 'false'}
        className="relative w-full h-full overflow-hidden bg-slate-900"
      >
        {!primaryLoaded && (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-black"
          />
        )}

        {inViewport && (
          <img
            src={activeSrc}
            alt={title}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            {...({
              fetchpriority: priority ? 'high' : 'auto'
            } as React.ImgHTMLAttributes<HTMLImageElement>)}
            referrerPolicy="no-referrer"
            onLoad={() => {
              if (!activeSrc.startsWith('data:')) {
                WARM_IMAGE_URL_CACHE.add(activeSrc);
              }
              setPrimaryLoaded(true);
            }}
            onError={() => {
              if (candidateIdx + 1 < candidates.length) {
                setCandidateIdx((idx) => idx + 1);
              } else {
                setHasError(true);
              }
            }}
            className={`${className} transition-opacity duration-150 ease-out ${
              primaryLoaded ? 'opacity-100' : 'opacity-0'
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

export const LectureThumbnail = React.memo(LectureThumbnailInner);

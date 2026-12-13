import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  extractYouTubeId,
  extractGoogleDriveId,
  getGoogleDriveThumbnail,
  getGoogleDriveAltThumbnail,
  isDirectVideoFileUrl
} from '../utils/driveUtils';
import { isCloudFileUrl } from '../utils/cloudFileStorage';
import { getRuntimeOptimizationState } from '../services/backgroundOptimizerService';
import {
  buildVideoFrameCacheKey,
  extractVideoFrameThumbnail,
  getCachedVideoFrameSync,
  subscribeMidframeReady
} from '../utils/videoMidframeExtractor';
import { isSlowConnection, isVerySlowConnection } from '../utils/networkAdaptation';
import exclusiveFallbackFrame from '../assets/images/exclusive_video_fallback_1795818901219.jpg';
import lectureFallbackFrame from '../assets/images/lecture_video_fallback_1795818901550.jpg';

interface LectureThumbnailProps {
  url?: string;
  thumbnailUrl?: string;
  fallbackImageUrl?: string;
  showFallbackOverlayText?: boolean;
  title: string;
  chapter?: string;
  isExclusive?: boolean;
  priority?: boolean;
  className?: string;
}

const WARM_IMAGE_URL_CACHE = new Set<string>();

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
 * Rejects generic folder placeholder images or stock URLs so video cards prioritize
 * real extracted middle frames or authentic user-provided thumbnails.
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
 * Checks whether a saved thumbnailUrl is an already-captured local/uploaded data URL
 * (such as the exact 50% middle frame captured during device video upload).
 */
function isUploadedDataThumbnail(src: string | undefined | null): boolean {
  return Boolean(src && src.trim().startsWith('data:image/'));
}

/**
 * Checks whether a saved thumbnailUrl is just Google Drive's auto-generated 0s preview image
 * (so we still replace it with the true 50% middle frame).
 */
function isAutoDriveThumbnailUrl(src: string | undefined | null): boolean {
  if (!src) return false;
  const lower = src.trim().toLowerCase();
  return (
    lower.includes('drive.google.com/thumbnail') ||
    lower.includes('lh3.googleusercontent.com/d/')
  );
}

const LectureThumbnailInner: React.FC<LectureThumbnailProps> = ({
  url,
  thumbnailUrl,
  fallbackImageUrl,
  showFallbackOverlayText = true,
  title,
  chapter,
  isExclusive = false,
  priority = false,
  className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-300'
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const hasCustomThumb = isUsableCustomThumbnail(thumbnailUrl);
  const hasUploadedDataThumb = isUploadedDataThumbnail(thumbnailUrl);
  const hasAuthenticNonDriveCustomThumb =
    hasCustomThumb && !isAutoDriveThumbnailUrl(thumbnailUrl);
  const ytId = extractYouTubeId(url);

  const isExtractableUrl = Boolean(
    url &&
      !ytId &&
      (isDirectVideoFileUrl(url) ||
        isCloudFileUrl(url) ||
        url.startsWith('blob:') ||
        url.startsWith('data:video/') ||
        Boolean(extractGoogleDriveId(url)) ||
        /^https?:\/\//i.test(url))
  );

  const frameCacheKey = url ? buildVideoFrameCacheKey(url, isExclusive) : '';
  const [extractedFrame, setExtractedFrame] = useState<string | null>(() =>
    getCachedVideoFrameSync(url, isExclusive)
  );
  const [midframeSeekFailed, setMidframeSeekFailed] = useState<boolean>(false);

  const aiPlaceholderSrc =
    (fallbackImageUrl && fallbackImageUrl.trim()) ||
    (isExclusive ? exclusiveFallbackFrame : lectureFallbackFrame);

  // Keep extractedFrame & failure state strictly in sync whenever url or isExclusive changes
  useEffect(() => {
    const syncHit = getCachedVideoFrameSync(url, isExclusive);
    setExtractedFrame(syncHit);
    setMidframeSeekFailed(false);
  }, [frameCacheKey, url, isExclusive]);

  // Live pub-sub: if another card or LecturePlayerModal finishes extracting the 50% middle frame,
  // immediately apply it to this card without waiting for a reload.
  useEffect(() => {
    if (!url || !isExtractableUrl) return;
    return subscribeMidframeReady(url, isExclusive, (dataUrl) => {
      setExtractedFrame(dataUrl);
      setMidframeSeekFailed(false);
      setHasError(false);
      setCandidateIdx(0);
    });
  }, [url, isExclusive, isExtractableUrl]);

  const candidates = useMemo(() => {
    const list: string[] = [];
    // If an actual custom/uploaded Lecture DP is present on the lecture, prioritize it first
    if (hasAuthenticNonDriveCustomThumb && thumbnailUrl) {
      list.push(thumbnailUrl.trim());
    }
    if (extractedFrame) {
      list.push(extractedFrame);
    }
    if (hasCustomThumb && thumbnailUrl) {
      list.push(thumbnailUrl.trim());
    }
    if (ytId) {
      list.push(`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`);
      list.push(`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`);
    }
    const driveId = extractGoogleDriveId(url);
    if (driveId) {
      const slowNet = isSlowConnection();
      // Direct zero-redirect lh3 CDN URL loads 2-3x faster than drive.google.com/thumbnail (which 302-redirects)
      const directFastDriveThumb = `https://lh3.googleusercontent.com/d/${driveId}=${slowNet ? 'w320' : 'w480'}`;
      const altDriveThumb = getGoogleDriveAltThumbnail(url);
      const compactDriveThumb = getGoogleDriveThumbnail(url, slowNet ? 'w320' : 'w480');
      const primaryDriveThumb = getGoogleDriveThumbnail(url, 'w640');
      list.push(directFastDriveThumb);
      if (altDriveThumb && altDriveThumb !== directFastDriveThumb) list.push(altDriveThumb);
      if (compactDriveThumb) list.push(compactDriveThumb);
      if (!slowNet && primaryDriveThumb) list.push(primaryDriveThumb);
    }
    return Array.from(new Set(list));
  }, [url, thumbnailUrl, hasCustomThumb, hasAuthenticNonDriveCustomThumb, ytId, extractedFrame]);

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
    const parsedPx = parseInt((viewportRootMargin || '').split('px')[0] || '0', 10);
    const rootMargin = Number.isFinite(parsedPx) && parsedPx >= 450 ? viewportRootMargin : '450px 0px';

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

  // Trigger accurate 50% middle-frame extraction for ALL extractable videos when visible:
  // - Checks cross-origin readability + video metadata readiness before seeking
  // - Automatically retries once if initial attempt misses
  // - Activates AI-generated placeholder fallback if middle-frame seek fails completely
  useEffect(() => {
    if (!inViewport || !url || extractedFrame || !isExtractableUrl) return;
    if (hasUploadedDataThumb) return;
    if (!isExclusive && hasAuthenticNonDriveCustomThumb) return;
    // On 2G / Save-Data devices, avoid heavy remote midframe fetches unless explicitly priority;
    // compact Drive/YouTube thumbnails load ~10x faster and still use IDB cache if previously saved.
    if (!priority && isVerySlowConnection() && (extractGoogleDriveId(url) || ytId)) {
      return;
    }

    let cancelled = false;
    let retryTimer: number | null = null;

    const runExtraction = (isRetry: boolean) => {
      extractVideoFrameThumbnail(url, isExclusive, {
        priority: priority && !isRetry,
        forceRetry: isRetry
      }).then((frame) => {
        if (cancelled) return;
        if (frame) {
          setExtractedFrame(frame);
          setMidframeSeekFailed(false);
          setHasError(false);
          setCandidateIdx(0);
        } else if (!isRetry) {
          // One automatic retry after 3s in case initial burst hit transient rate limit/timeout
          retryTimer = window.setTimeout(() => {
            if (!cancelled) runExtraction(true);
          }, 3000);
        } else {
          // Middle-frame seek failed after retry -> engage AI-generated placeholder frame fallback
          setMidframeSeekFailed(true);
        }
      });
    };

    runExtraction(false);

    return () => {
      cancelled = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [
    inViewport,
    url,
    hasAuthenticNonDriveCustomThumb,
    hasUploadedDataThumb,
    extractedFrame,
    isExtractableUrl,
    isExclusive,
    priority
  ]);

  // Show authentic candidate image (extracted 50% middle frame, custom thumb, YouTube thumb, or fast Drive preview).
  // Never discard an already-valid activeSrc just because background 50% midframe extraction timed out.
  const shouldUseAiPlaceholder = !activeSrc || hasError;

  if (!shouldUseAiPlaceholder && activeSrc) {
    const isInstantDataFrame = activeSrc.startsWith('data:');
    return (
      <div
        ref={containerRef}
        data-thumbnail-in-viewport={inViewport ? 'true' : 'false'}
        data-thumbnail-loaded={primaryLoaded ? 'true' : 'false'}
        data-midframe-ready={extractedFrame ? 'true' : 'false'}
        data-midframe-failed={midframeSeekFailed ? 'true' : 'false'}
        className="relative w-full h-full overflow-hidden bg-black"
      >
        {!primaryLoaded && (
          <img
            src={aiPlaceholderSrc}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`absolute inset-0 w-full h-full object-cover ${
              fallbackImageUrl ? 'opacity-95' : 'opacity-55'
            }`}
          />
        )}

        {inViewport && (
          <img
            key={isInstantDataFrame ? `midframe-${frameCacheKey}` : activeSrc}
            src={activeSrc}
            alt={title}
            loading={priority || isInstantDataFrame ? 'eager' : 'lazy'}
            decoding={priority || primaryLoaded || isInstantDataFrame ? 'sync' : 'async'}
            {...({
              fetchpriority: priority ? 'high' : 'auto'
            } as React.ImgHTMLAttributes<HTMLImageElement>)}
            referrerPolicy="no-referrer"
            onLoad={() => {
              if (!isInstantDataFrame) {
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
            className={`${className} ${
              primaryLoaded || isInstantDataFrame
                ? 'opacity-100'
                : 'opacity-0 transition-opacity duration-150 ease-out'
            }`}
          />
        )}
      </div>
    );
  }

  // AI-Generated Placeholder Frame Fallback (shown when middle-frame seek fails or media has no valid preview)
  return (
    <div
      ref={containerRef}
      data-thumbnail-in-viewport={inViewport ? 'true' : 'false'}
      data-thumbnail-fallback="ai-placeholder"
      className="relative w-full h-full overflow-hidden bg-black select-none"
    >
      <img
        src={aiPlaceholderSrc}
        alt={title}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        className={className}
      />
      {showFallbackOverlayText && (
        <>
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
          />
          <div className="absolute inset-x-0 bottom-0 z-10 p-1.5 sm:p-2.5 text-left pointer-events-none">
            {chapter && chapter.trim().toLowerCase() !== 'general' && (
              <span
                className={`hidden sm:block text-[9px] font-black tracking-wide uppercase line-clamp-1 ${
                  isExclusive ? 'text-pink-300/95' : 'text-sky-300/95'
                }`}
              >
                {chapter}
              </span>
            )}
            <span className="block text-[9px] sm:text-xs font-extrabold text-white/95 tracking-tight line-clamp-1 drop-shadow">
              {title}
            </span>
          </div>
        </>
      )}
    </div>
  );
};

export const LectureThumbnail = React.memo(LectureThumbnailInner);

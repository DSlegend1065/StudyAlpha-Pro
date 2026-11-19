import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  extractYouTubeId,
  extractGoogleDriveId,
  getGoogleDriveThumbnail,
  getGoogleDriveAltThumbnail
} from '../utils/driveUtils';
import { getRuntimeOptimizationState } from '../services/backgroundOptimizerService';
import { isCloudFileUrl, resolveCloudFileToObjectUrl } from '../utils/cloudFileStorage';

interface LectureThumbnailProps {
  url?: string;
  thumbnailUrl?: string;
  title: string;
  chapter?: string;
  isExclusive?: boolean;
  className?: string;
}

const EXTRACTED_FRAME_CACHE = new Map<string, string>();

/**
 * Rejects any AI-generated or placeholder stock graphics so Aarambh Batch lectures
 * render ONLY authentic user-provided thumbnails or genuine video frames.
 */
function isAuthenticUserThumbnail(src: string | undefined | null): boolean {
  if (!src || !src.trim()) return false;
  const clean = src.trim().toLowerCase();
  if (
    clean.includes('liquid-glass-videos-dp') ||
    clean.includes('liquid-glass-photos-dp') ||
    clean.includes('unsplash.com') ||
    clean.includes('picsum.photos') ||
    clean.includes('placeholder')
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
  isExclusive = false,
  className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-500'
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const cacheKey = `${isExclusive ? 'excl' : 'std'}:${url || ''}`;

  const candidates = useMemo(() => {
    const list: string[] = [];
    if (isAuthenticUserThumbnail(thumbnailUrl)) {
      list.push(thumbnailUrl!.trim());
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
    if (url && EXTRACTED_FRAME_CACHE.has(cacheKey)) {
      list.push(EXTRACTED_FRAME_CACHE.get(cacheKey)!);
    }
    return Array.from(new Set(list));
  }, [url, thumbnailUrl, cacheKey]);

  const [candidateIdx, setCandidateIdx] = useState(0);
  const [extractedFrame, setExtractedFrame] = useState<string | null>(
    () => (url && EXTRACTED_FRAME_CACHE.get(cacheKey)) || null
  );
  const [hasError, setHasError] = useState(false);
  const [shouldLoad, setShouldLoad] = useState(true);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setCandidateIdx(0);
    setHasError(false);
    setLoaded(false);
    setExtractedFrame((url && EXTRACTED_FRAME_CACHE.get(cacheKey)) || null);
  }, [url, thumbnailUrl, cacheKey]);

  // Video Frame Thumbnail Extraction:
  // - Standard Lectures (without custom uploaded image): Capture from the start (currentTime = 0.5s or 0s)
  // - Exclusive Content & Exclusive Folders: Capture from a random timestamp strictly within the middle section (25% to 75% of video.duration)
  useEffect(() => {
    if (!url || candidates.length > 0 || extractedFrame) return;
    const isDirectVideo =
      /\.(mp4|webm|m4v|mov)(\?.*)?$/i.test(url) ||
      url.startsWith('blob:') ||
      url.startsWith('data:video/');
    const isCloudStream = isCloudFileUrl(url);
    if (!isDirectVideo && !isCloudStream) {
      return;
    }

    let cancelled = false;
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    const releaseVideoDecoder = () => {
      try {
        video.onloadedmetadata = null;
        video.onseeked = null;
        video.onerror = null;
        video.pause();
        video.removeAttribute('src');
        video.srcObject = null;
        video.load();
      } catch {}
    };

    const decoderSafetyTimeout = window.setTimeout(() => {
      cancelled = true;
      releaseVideoDecoder();
    }, 7500);

    video.onerror = () => {
      cancelled = true;
      window.clearTimeout(decoderSafetyTimeout);
      releaseVideoDecoder();
    };

    video.onloadedmetadata = () => {
      if (cancelled) {
        releaseVideoDecoder();
        return;
      }
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
      if (isExclusive) {
        // Exclusive Content: random timestamp strictly within 25% to 75% of duration (never 0%-10% or 90%-100%)
        const randomMidTime = dur * (0.25 + Math.random() * 0.5);
        video.currentTime = Math.max(0.25 * dur, Math.min(0.75 * dur, Number(randomMidTime.toFixed(2))));
      } else {
        // Standard Lecture: capture from the start of the video (0s or 0.5s)
        video.currentTime = dur >= 1 ? 0.5 : 0;
      }
    };

    video.onseeked = () => {
      if (cancelled) {
        releaseVideoDecoder();
        return;
      }
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = 270;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          if (dataUrl && dataUrl.length > 100) {
            EXTRACTED_FRAME_CACHE.set(cacheKey, dataUrl);
            setExtractedFrame(dataUrl);
            setLoaded(true);
          }
        }
      } catch {} finally {
        window.clearTimeout(decoderSafetyTimeout);
        releaseVideoDecoder();
      }
    };

    if (isCloudStream) {
      resolveCloudFileToObjectUrl(url)
        .then((resolved) => {
          if (cancelled || !resolved) {
            releaseVideoDecoder();
            return;
          }
          if (resolved.mimeType.startsWith('video/') || resolved.fileType === 'video') {
            video.src = resolved.objectUrl;
          } else {
            releaseVideoDecoder();
          }
        })
        .catch(() => {
          releaseVideoDecoder();
        });
    } else {
      video.src = url;
    }

    return () => {
      cancelled = true;
      window.clearTimeout(decoderSafetyTimeout);
      releaseVideoDecoder();
    };
  }, [url, candidates.length, extractedFrame, isExclusive, cacheKey]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    if (rect.top < vh * 1.4 && rect.bottom > -120) {
      setShouldLoad(true);
      return;
    }

    const { viewportRootMargin } = getRuntimeOptimizationState();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.intersectionRatio > 0) {
            setShouldLoad(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: viewportRootMargin || '240px 0px', threshold: 0.01 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [url]);

  const activeSrc = extractedFrame || (candidateIdx < candidates.length ? candidates[candidateIdx] : null);

  if (activeSrc && !hasError) {
    return (
      <div ref={containerRef} className="relative w-full h-full">
        {!loaded && (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-black"
          />
        )}
        {shouldLoad && (
          <img
            src={activeSrc}
            alt={title}
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={() => {
              if (!extractedFrame && candidateIdx + 1 < candidates.length) {
                setCandidateIdx((idx) => idx + 1);
              } else {
                setHasError(true);
              }
            }}
            className={`${className} transition-opacity duration-150 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          />
        )}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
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

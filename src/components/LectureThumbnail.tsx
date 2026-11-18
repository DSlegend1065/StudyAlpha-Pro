import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  extractYouTubeId,
  extractGoogleDriveId,
  getGoogleDriveThumbnail,
  getGoogleDriveAltThumbnail
} from '../utils/driveUtils';
import { getRuntimeOptimizationState } from '../services/backgroundOptimizerService';

interface LectureThumbnailProps {
  url?: string;
  thumbnailUrl?: string;
  title: string;
  chapter?: string;
  className?: string;
}

const EXTRACTED_FRAME_CACHE = new Map<string, string>();

export const LectureThumbnail: React.FC<LectureThumbnailProps> = ({
  url,
  thumbnailUrl,
  title,
  chapter,
  className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-500'
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const candidates = useMemo(() => {
    const list: string[] = [];
    if (thumbnailUrl && thumbnailUrl.trim()) {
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
    if (url && EXTRACTED_FRAME_CACHE.has(url)) {
      list.push(EXTRACTED_FRAME_CACHE.get(url)!);
    }
    return Array.from(new Set(list));
  }, [url, thumbnailUrl]);

  const [candidateIdx, setCandidateIdx] = useState(0);
  const [extractedFrame, setExtractedFrame] = useState<string | null>(
    () => (url && EXTRACTED_FRAME_CACHE.get(url)) || null
  );
  const [hasError, setHasError] = useState(false);
  const [shouldLoad, setShouldLoad] = useState(true);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setCandidateIdx(0);
    setHasError(false);
    setLoaded(false);
    setExtractedFrame((url && EXTRACTED_FRAME_CACHE.get(url)) || null);
  }, [url, thumbnailUrl]);

  // If URL is a direct video stream (.mp4/.webm) and no thumbnail exists yet, extract a real video frame
  useEffect(() => {
    if (!url || candidates.length > 0 || extractedFrame) return;
    if (!/\.(mp4|webm|m4v)(\?.*)?$/i.test(url) && !url.startsWith('blob:') && !url.startsWith('data:video/')) {
      return;
    }

    let cancelled = false;
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = url;

    video.onloadedmetadata = () => {
      if (cancelled) return;
      video.currentTime = Math.min(1.5, (video.duration || 6) * 0.15);
    };

    video.onseeked = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = 270;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          if (dataUrl && dataUrl.length > 100) {
            EXTRACTED_FRAME_CACHE.set(url, dataUrl);
            setExtractedFrame(dataUrl);
            setLoaded(true);
          }
        }
      } catch {}
    };

    return () => {
      cancelled = true;
      video.src = '';
    };
  }, [url, candidates.length, extractedFrame]);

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

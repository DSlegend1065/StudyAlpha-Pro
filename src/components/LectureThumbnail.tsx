import React, { useState, useEffect, useRef } from 'react';
import { extractYouTubeId } from '../utils/driveUtils';
import { getRuntimeOptimizationState } from '../services/backgroundOptimizerService';

interface LectureThumbnailProps {
  url?: string;
  thumbnailUrl?: string;
  title: string;
  chapter?: string;
  className?: string;
}

export const LectureThumbnail: React.FC<LectureThumbnailProps> = ({
  url,
  thumbnailUrl,
  title,
  chapter,
  className = 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-500'
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const ytId = extractYouTubeId(url);
  const hq = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;
  const maxres = ytId ? `https://img.youtube.com/vi/${ytId}/maxresdefault.jpg` : null;
  const [src, setSrc] = useState<string | null>(thumbnailUrl || hq || maxres);
  const [hasError, setHasError] = useState(false);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setSrc(thumbnailUrl || hq || maxres);
    setHasError(false);
    setLoaded(false);
  }, [thumbnailUrl, hq, maxres]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') {
      setShouldLoad(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    if (rect.top < vh * 1.15 && rect.bottom > -80) {
      setShouldLoad(true);
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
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
      { rootMargin: viewportRootMargin || '160px 0px', threshold: 0.01 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [src]);

  if (src && !hasError) {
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
            src={src}
            alt={title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={() => {
              if (src === maxres && hq) setSrc(hq);
              else setHasError(true);
            }}
            className={`${className} transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { resolveOptimizedImageSources } from '../assets/mpsGlassAssets';
import { getRuntimeOptimizationState } from '../services/backgroundOptimizerService';

interface ProgressiveFolderImageProps {
  src: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  fallbackSrc?: string;
  /**
   * 'auto' uses initial viewport check + IntersectionObserver (eager for visible viewport, lazy for off-screen).
   * 'high' forces immediate eager load with fetchPriority="high".
   * 'low' defers strictly via IntersectionObserver.
   */
  priority?: 'auto' | 'high' | 'low';
  objectFit?: 'cover' | 'contain';
  onAllFailed?: () => void;
}

export const ProgressiveFolderImage: React.FC<ProgressiveFolderImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover object-center',
  wrapperClassName = 'relative w-full h-full overflow-hidden',
  fallbackSrc,
  priority = 'auto',
  onAllFailed
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [inViewportOrTriggered, setInViewportOrTriggered] = useState<boolean>(
    () => priority === 'high'
  );
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [activeSrc, setActiveSrc] = useState<string>(src);
  const [fallbackTried, setFallbackTried] = useState<boolean>(false);
  const [failedCompletely, setFailedCompletely] = useState<boolean>(false);

  useEffect(() => {
    setActiveSrc(src);
    setFallbackTried(false);
    setFailedCompletely(false);
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setIsLoaded(true);
    } else {
      setIsLoaded(false);
    }
  }, [src]);

  useEffect(() => {
    if (priority === 'high') {
      setInViewportOrTriggered(true);
      return;
    }

    const el = containerRef.current;
    if (!el || typeof window === 'undefined') {
      setInViewportOrTriggered(true);
      return;
    }

    // Immediate synchronous check: prioritize folder assets currently inside or near the viewport
    if (priority === 'auto') {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      if (rect.top < vh * 1.15 && rect.bottom > -80) {
        setInViewportOrTriggered(true);
        return;
      }
    }

    if (typeof IntersectionObserver === 'undefined') {
      setInViewportOrTriggered(true);
      return;
    }

    const { viewportRootMargin } = getRuntimeOptimizationState();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.intersectionRatio > 0) {
            setInViewportOrTriggered(true);
            observer.disconnect();
            break;
          }
        }
      },
      {
        rootMargin: viewportRootMargin || '160px 0px',
        threshold: 0.01
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [priority, activeSrc]);

  const sources = useMemo(() => resolveOptimizedImageSources(activeSrc), [activeSrc]);

  const isHighPriority = priority === 'high' || (priority === 'auto' && inViewportOrTriggered);

  const handleImageError = () => {
    if (!fallbackTried && fallbackSrc && fallbackSrc !== activeSrc) {
      setFallbackTried(true);
      setActiveSrc(fallbackSrc);
      return;
    }
    setFailedCompletely(true);
    if (onAllFailed) onAllFailed();
  };

  const handleImageLoad = () => {
    setIsLoaded(true);
  };

  if (failedCompletely) {
    return (
      <div
        ref={containerRef}
        className={`${wrapperClassName} flex items-center justify-center bg-gradient-to-br from-slate-200 to-slate-300 dark:from-slate-800 dark:to-slate-900`}
        aria-label={alt}
      >
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 px-2 text-center truncate">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className={wrapperClassName}>
      {!isLoaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-slate-200/80 via-slate-100/60 to-slate-200/80 dark:from-slate-800/80 dark:via-slate-900/60 dark:to-slate-800/80"
        />
      )}

      {inViewportOrTriggered && (
        <picture className="block w-full h-full">
          {sources.avif && <source type="image/avif" srcSet={sources.avif} />}
          {sources.webp && <source type="image/webp" srcSet={sources.webp} />}
          <img
            ref={imgRef}
            src={sources.fallback}
            alt={alt}
            loading={isHighPriority ? 'eager' : 'lazy'}
            decoding={isHighPriority ? 'sync' : 'async'}
            {...({ fetchpriority: isHighPriority ? 'high' : 'auto' } as React.ImgHTMLAttributes<HTMLImageElement>)}
            referrerPolicy="no-referrer"
            onLoad={handleImageLoad}
            onError={handleImageError}
            className={`${className} transition-opacity duration-200 ${
              isLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </picture>
      )}
    </div>
  );
};

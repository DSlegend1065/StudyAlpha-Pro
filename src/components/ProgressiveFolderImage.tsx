import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveOptimizedImageSources } from '../assets/mpsGlassAssets';
import { getRuntimeOptimizationState } from '../services/backgroundOptimizerService';
import { isImageWarmInMemory, markImageWarmInMemory } from '../utils/imagePreloader';

interface ProgressiveFolderImageProps {
  src: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  fallbackSrc?: string;
  /**
   * 'auto' mounts immediately for folder cards and uses IntersectionObserver for priority tuning.
   * 'high' forces immediate eager load with fetchpriority="high" and synchronous decoding.
   * 'low' defers strictly via IntersectionObserver until scrolled near viewport.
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
  const imgRef = useRef<HTMLImageElement | null>(null);

  const initiallyWarm = isImageWarmInMemory(src);

  const [inViewportOrTriggered, setInViewportOrTriggered] = useState<boolean>(
    () => priority !== 'low' || initiallyWarm
  );
  const [isLoaded, setIsLoaded] = useState<boolean>(() => initiallyWarm);
  const [skipFadeTransition, setSkipFadeTransition] = useState<boolean>(() => initiallyWarm);
  const [activeSrc, setActiveSrc] = useState<string>(src);
  const [fallbackTried, setFallbackTried] = useState<boolean>(false);
  const [failedCompletely, setFailedCompletely] = useState<boolean>(false);

  const handleImgRef = useCallback(
    (node: HTMLImageElement | null) => {
      imgRef.current = node;
      if (node && node.complete && node.naturalWidth > 0) {
        markImageWarmInMemory(activeSrc);
        setSkipFadeTransition(true);
        setIsLoaded(true);
      }
    },
    [activeSrc]
  );

  useEffect(() => {
    setActiveSrc(src);
    setFallbackTried(false);
    setFailedCompletely(false);
    if (isImageWarmInMemory(src)) {
      setSkipFadeTransition(true);
      setIsLoaded(true);
      setInViewportOrTriggered(true);
    } else if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      markImageWarmInMemory(src);
      setSkipFadeTransition(true);
      setIsLoaded(true);
    } else {
      setSkipFadeTransition(false);
      setIsLoaded(false);
    }
  }, [src]);

  useEffect(() => {
    if (inViewportOrTriggered) {
      return;
    }

    const el = containerRef.current;
    if (!el || typeof window === 'undefined') {
      setInViewportOrTriggered(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    if (rect.top < vh * 1.35 && rect.bottom > -120) {
      setInViewportOrTriggered(true);
      return;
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
        rootMargin: viewportRootMargin || '240px 0px',
        threshold: 0.01
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [inViewportOrTriggered, activeSrc]);

  const sources = useMemo(() => resolveOptimizedImageSources(activeSrc), [activeSrc]);

  const isHighPriority = priority === 'high' || priority === 'auto' || initiallyWarm;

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
    markImageWarmInMemory(activeSrc);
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
            ref={handleImgRef}
            src={sources.fallback}
            alt={alt}
            loading={isHighPriority ? 'eager' : 'lazy'}
            decoding={isHighPriority ? 'sync' : 'async'}
            {...({ fetchpriority: isHighPriority ? 'high' : 'auto' } as React.ImgHTMLAttributes<HTMLImageElement>)}
            referrerPolicy="no-referrer"
            onLoad={handleImageLoad}
            onError={handleImageError}
            className={`${className} ${
              skipFadeTransition
                ? 'opacity-100'
                : `transition-opacity duration-100 ${isLoaded ? 'opacity-100' : 'opacity-0'}`
            }`}
          />
        </picture>
      )}
    </div>
  );
};

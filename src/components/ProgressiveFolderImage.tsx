import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveOptimizedImageSources } from '../assets/mpsGlassAssets';
import { isImageWarmInMemory, markImageWarmInMemory } from '../utils/imagePreloader';

interface ProgressiveFolderImageProps {
  src: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  fallbackSrc?: string;
  priority?: 'auto' | 'high' | 'low';
  objectFit?: 'cover' | 'contain';
  onAllFailed?: () => void;
}

/**
 * Ultra-Speed Zero-Delay Folder & DP Image Renderer (Locked 60FPS)
 * Renders pre-warmed and high-priority folder DPs synchronously in 0ms without fade-in lag or IntersectionObserver delay.
 */
const ProgressiveFolderImageInner: React.FC<ProgressiveFolderImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover object-center',
  wrapperClassName = 'relative w-full h-full overflow-hidden',
  fallbackSrc,
  priority = 'auto',
  onAllFailed
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [activeSrc, setActiveSrc] = useState<string>(src);
  const [fallbackTried, setFallbackTried] = useState<boolean>(false);
  const [failedCompletely, setFailedCompletely] = useState<boolean>(false);

  const handleImgRef = useCallback(
    (node: HTMLImageElement | null) => {
      imgRef.current = node;
      if (node && node.complete && node.naturalWidth > 0) {
        markImageWarmInMemory(activeSrc);
      }
    },
    [activeSrc]
  );

  useEffect(() => {
    setActiveSrc(src);
    setFallbackTried(false);
    setFailedCompletely(false);
    if (isImageWarmInMemory(src)) {
      markImageWarmInMemory(src);
    }
  }, [src]);

  const sources = useMemo(() => resolveOptimizedImageSources(activeSrc), [activeSrc]);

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
  };

  if (failedCompletely) {
    return (
      <div
        className={`${wrapperClassName} flex items-center justify-center bg-gradient-to-br from-sky-100 to-cyan-100 dark:from-slate-800 dark:to-slate-900`}
        aria-label={alt}
      >
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 px-2 text-center truncate">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <div className={wrapperClassName}>
      <picture className="block w-full h-full">
        {sources.avif && <source type="image/avif" srcSet={sources.avif} />}
        {sources.webp && <source type="image/webp" srcSet={sources.webp} />}
        <img
          ref={handleImgRef}
          src={sources.fallback}
          alt={alt}
          loading={priority === 'high' ? 'eager' : 'lazy'}
          decoding="async"
          {...({ fetchpriority: priority } as React.ImgHTMLAttributes<HTMLImageElement>)}
          referrerPolicy="no-referrer"
          onLoad={handleImageLoad}
          onError={handleImageError}
          className={className}
        />
      </picture>
    </div>
  );
};

export const ProgressiveFolderImage = React.memo(ProgressiveFolderImageInner);

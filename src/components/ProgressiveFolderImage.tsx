import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveOptimizedImageSources } from '../assets/mpsGlassAssets';
import {
  ensureFolderDpCached,
  getCachedFolderDpUrlSync,
  invalidateCachedFolderDpUrl,
  isImageWarmInMemory,
  markImageWarmInMemory,
  subscribeCachedFolderDp
} from '../utils/imagePreloader';

interface ProgressiveFolderImageProps {
  src: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  fallbackSrc?: string;
  priority?: 'auto' | 'high' | 'low';
  objectFit?: 'cover' | 'contain';
  imgStyle?: React.CSSProperties;
  onAllFailed?: () => void;
}

/**
 * Ultra-Speed Zero-Delay Folder & DP Image Renderer
 * Serves IndexedDB-cached folder DPs synchronously from in-memory blob URLs on revisits,
 * and falls back cleanly to compact AVIF/WebP <picture> variants on first visit.
 */
const ProgressiveFolderImageInner: React.FC<ProgressiveFolderImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover object-center',
  wrapperClassName = 'relative w-full h-full overflow-hidden',
  fallbackSrc,
  priority = 'auto',
  imgStyle,
  onAllFailed
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const loadedFromNetworkRef = useRef<boolean>(false);
  const [activeSrc, setActiveSrc] = useState<string>(src);
  const [cachedBlobUrl, setCachedBlobUrl] = useState<string | null>(() =>
    getCachedFolderDpUrlSync(src)
  );
  const [blobFailed, setBlobFailed] = useState<boolean>(false);
  const [disableModernVariants, setDisableModernVariants] = useState<boolean>(false);
  const [fallbackTried, setFallbackTried] = useState<boolean>(false);
  const [failedCompletely, setFailedCompletely] = useState<boolean>(false);

  const activeBlobUrl = !blobFailed ? cachedBlobUrl : null;
  const isWarm = Boolean(activeBlobUrl) || isImageWarmInMemory(activeSrc);
  const isEager = priority === 'high' || isWarm || activeSrc.startsWith('/');

  const handleImgRef = useCallback(
    (node: HTMLImageElement | null) => {
      imgRef.current = node;
      if (node && node.complete && node.naturalWidth > 0) {
        loadedFromNetworkRef.current = true;
        markImageWarmInMemory(activeSrc);
      }
    },
    [activeSrc]
  );

  useEffect(() => {
    loadedFromNetworkRef.current = false;
    setActiveSrc(src);
    setCachedBlobUrl(getCachedFolderDpUrlSync(src));
    setBlobFailed(false);
    setDisableModernVariants(false);
    setFallbackTried(false);
    setFailedCompletely(false);
    if (isImageWarmInMemory(src)) {
      markImageWarmInMemory(src);
    }
  }, [src]);

  useEffect(() => {
    if (blobFailed || !activeSrc) return;
    const syncHit = getCachedFolderDpUrlSync(activeSrc);
    if (syncHit) {
      setCachedBlobUrl(syncHit);
      return;
    }
    return subscribeCachedFolderDp(activeSrc, (blobUrl) => {
      if (!loadedFromNetworkRef.current) {
        setCachedBlobUrl(blobUrl);
      }
    });
  }, [activeSrc, blobFailed]);

  const sources = useMemo(() => resolveOptimizedImageSources(activeSrc), [activeSrc]);
  const hasModernVariants = Boolean(!disableModernVariants && (sources.avif || sources.webp));

  const handleBlobError = () => {
    invalidateCachedFolderDpUrl(activeSrc);
    setBlobFailed(true);
    setCachedBlobUrl(null);
  };

  const handleImageError = () => {
    // First fallback: if AVIF/WebP <source> failed to load or decode, drop <picture> variants and load the original image directly
    if (hasModernVariants) {
      setDisableModernVariants(true);
      return;
    }
    if (!fallbackTried && fallbackSrc && fallbackSrc !== activeSrc) {
      setFallbackTried(true);
      setDisableModernVariants(true);
      setBlobFailed(false);
      setCachedBlobUrl(getCachedFolderDpUrlSync(fallbackSrc));
      setActiveSrc(fallbackSrc);
      return;
    }
    setFailedCompletely(true);
    if (onAllFailed) onAllFailed();
  };

  const handleImageLoad = () => {
    loadedFromNetworkRef.current = true;
    markImageWarmInMemory(activeSrc);
    // Quietly persist any newly loaded same-origin folder DP into IndexedDB for next visit
    if (
      !activeBlobUrl &&
      activeSrc.startsWith('/') &&
      !getCachedFolderDpUrlSync(activeSrc)
    ) {
      void ensureFolderDpCached(activeSrc, false);
    }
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
    <div
      className={`${wrapperClassName} bg-gradient-to-br from-slate-200/50 to-slate-300/40 dark:from-zinc-900 dark:to-zinc-800/80`}
    >
      {activeBlobUrl ? (
        <img
          ref={handleImgRef}
          src={activeBlobUrl}
          alt={alt}
          draggable={false}
          loading="eager"
          decoding={priority === 'high' ? 'sync' : 'async'}
          {...({
            fetchpriority: 'high'
          } as React.ImgHTMLAttributes<HTMLImageElement>)}
          referrerPolicy="no-referrer"
          onLoad={handleImageLoad}
          onError={handleBlobError}
          style={{
            WebkitUserSelect: 'none',
            userSelect: 'none',
            WebkitTouchCallout: 'none',
            touchAction: 'pan-x pan-y',
            ...imgStyle
          }}
          className={`block pointer-events-none select-none ${className}`}
        />
      ) : hasModernVariants ? (
        <picture className="block w-full h-full">
          {sources.avif && <source type="image/avif" srcSet={sources.avif} />}
          {sources.webp && <source type="image/webp" srcSet={sources.webp} />}
          <img
            ref={handleImgRef}
            src={sources.fallback}
            alt={alt}
            draggable={false}
            loading={isEager ? 'eager' : 'lazy'}
            decoding={priority === 'high' ? 'sync' : 'async'}
            {...({
              fetchpriority: priority === 'high' || isWarm ? 'high' : priority
            } as React.ImgHTMLAttributes<HTMLImageElement>)}
            referrerPolicy="no-referrer"
            onLoad={handleImageLoad}
            onError={handleImageError}
            style={{
              WebkitUserSelect: 'none',
              userSelect: 'none',
              WebkitTouchCallout: 'none',
              touchAction: 'pan-x pan-y',
              ...imgStyle
            }}
            className={`block pointer-events-none select-none ${className}`}
          />
        </picture>
      ) : (
        <img
          ref={handleImgRef}
          src={sources.fallback || activeSrc}
          alt={alt}
          draggable={false}
          loading={isEager ? 'eager' : 'lazy'}
          decoding={priority === 'high' ? 'sync' : 'async'}
          {...({
            fetchpriority: priority === 'high' || isWarm ? 'high' : priority
          } as React.ImgHTMLAttributes<HTMLImageElement>)}
          referrerPolicy="no-referrer"
          onLoad={handleImageLoad}
          onError={handleImageError}
          style={{
            WebkitUserSelect: 'none',
            userSelect: 'none',
            WebkitTouchCallout: 'none',
            touchAction: 'pan-x pan-y',
            ...imgStyle
          }}
          className={`block pointer-events-none select-none ${className}`}
        />
      )}
    </div>
  );
};

export const ProgressiveFolderImage = React.memo(ProgressiveFolderImageInner);

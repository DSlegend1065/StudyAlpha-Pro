import React, { useEffect, useRef, useState } from 'react';
import {
  getCachedFolderDpUrlSync,
  invalidateCachedFolderDpUrl,
  subscribeCachedFolderDp
} from '../utils/imagePreloader';

interface MpsDpVideoProps {
  alt?: string;
  className?: string;
  poster?: string;
}

let mpsVideoAlreadyWarmed = false;

/**
 * Reliable looping MP4/WebM video DP player for the MPS Works folder.
 * Paints the IndexedDB-cached (or preloaded 3.8 KB AVIF) poster on frame 0 and mounts
 * the looping MP4 immediately after initial paint so it never competes with main folder DP images.
 */
export const MpsDpVideo: React.FC<MpsDpVideoProps> = ({
  alt = 'MPS Works',
  className = 'w-full h-full object-cover object-center',
  poster = '/mps-poster.jpg'
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cachedPosterUrl, setCachedPosterUrl] = useState<string | null>(() =>
    getCachedFolderDpUrlSync(poster)
  );
  const [posterBlobFailed, setPosterBlobFailed] = useState<boolean>(false);
  const [mountVideo, setMountVideo] = useState<boolean>(mpsVideoAlreadyWarmed);
  const [videoReady, setVideoReady] = useState<boolean>(false);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    setPosterBlobFailed(false);
    const syncHit = getCachedFolderDpUrlSync(poster);
    if (syncHit) {
      setCachedPosterUrl(syncHit);
      return;
    }
    return subscribeCachedFolderDp(poster, (blobUrl) => {
      setCachedPosterUrl(blobUrl);
    });
  }, [poster]);

  useEffect(() => {
    if (mountVideo) return;
    let rafId = 0;
    const timer = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(() => {
        setMountVideo(true);
      });
    }, 110);
    return () => {
      window.clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [mountVideo]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !mountVideo || hasFailed) return;

    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.loop = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');

    let cancelled = false;

    const attemptPlay = () => {
      if (cancelled || !video) return;
      if (video.readyState >= 2) {
        mpsVideoAlreadyWarmed = true;
        setVideoReady(true);
      }
      if (video.paused) {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
      }
    };

    const handleCanPlay = () => {
      mpsVideoAlreadyWarmed = true;
      setVideoReady(true);
      attemptPlay();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        attemptPlay();
      }
    };
    const handleFirstGesture = () => {
      attemptPlay();
    };

    video.addEventListener('loadeddata', handleCanPlay);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('playing', handleCanPlay);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true, once: true });
    window.addEventListener('touchstart', handleFirstGesture, { passive: true, once: true });

    attemptPlay();

    return () => {
      cancelled = true;
      video.removeEventListener('loadeddata', handleCanPlay);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('playing', handleCanPlay);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
    };
  }, [mountVideo, hasFailed]);

  const activePosterBlob = !posterBlobFailed ? cachedPosterUrl : null;
  const useOptimizedPoster = poster === '/mps-poster.jpg';

  return (
    <div className="absolute inset-0 w-full h-full overflow-hidden bg-black">
      {activePosterBlob ? (
        <img
          src={activePosterBlob}
          alt={alt}
          className={`absolute inset-0 block ${className}`}
          loading="eager"
          decoding="sync"
          onError={() => {
            invalidateCachedFolderDpUrl(poster);
            setPosterBlobFailed(true);
            setCachedPosterUrl(null);
          }}
          {...({ fetchpriority: 'high' } as React.ImgHTMLAttributes<HTMLImageElement>)}
        />
      ) : useOptimizedPoster ? (
        <picture className="absolute inset-0 block w-full h-full">
          <source type="image/avif" srcSet="/mps-poster.avif" />
          <source type="image/webp" srcSet="/mps-poster.webp" />
          <img
            src={poster}
            alt={alt}
            className={`absolute inset-0 block ${className}`}
            loading="eager"
            decoding="sync"
            {...({ fetchpriority: 'high' } as React.ImgHTMLAttributes<HTMLImageElement>)}
          />
        </picture>
      ) : (
        <img
          src={poster}
          alt={alt}
          className={`absolute inset-0 block ${className}`}
          loading="eager"
          decoding="sync"
          {...({ fetchpriority: 'high' } as React.ImgHTMLAttributes<HTMLImageElement>)}
        />
      )}
      {mountVideo && !hasFailed && (
        <video
          ref={videoRef}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          controlsList="nodownload nofullscreen noremoteplayback"
          aria-label={alt}
          onError={() => setHasFailed(true)}
          className={`absolute inset-0 z-10 block transition-opacity duration-200 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          } ${className}`}
        >
          <source src="/mps-works-dp.mp4" type="video/mp4" />
          <source src="/mps-video-h264.mp4" type="video/mp4" />
          <source src="/mps-video.webm" type="video/webm" onError={() => setHasFailed(true)} />
        </video>
      )}
    </div>
  );
};

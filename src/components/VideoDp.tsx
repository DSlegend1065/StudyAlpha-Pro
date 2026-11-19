import React, { useRef, useEffect } from 'react';

interface VideoDpProps {
  src?: string;
  poster?: string;
  className?: string;
}

export const VideoDp: React.FC<VideoDpProps> = ({
  src = '/assets/aistudio/VID-20261106-WA0016_1__3ea47156.mp4',
  poster = '/mps-poster.webp',
  className = 'w-full h-full object-cover object-center'
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const primarySrc = src || '/assets/aistudio/VID-20261106-WA0016_1__3ea47156.mp4';
  const fallbackSrc = '/mps-works-dp.mp4';

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let isDestroyed = false;

    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.loop = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');

    const shouldPauseBackgroundVideo = () => {
      if (typeof document === 'undefined') return false;
      return (
        document.visibilityState === 'hidden' ||
        document.hidden ||
        document.body.classList.contains('modal-open')
      );
    };

    const safePlay = () => {
      if (!video || isDestroyed || shouldPauseBackgroundVideo()) return;
      video.muted = true;
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          const unlockGesture = () => {
            if (video && !isDestroyed && !shouldPauseBackgroundVideo()) {
              video.muted = true;
              video.play().catch(() => {});
            }
          };
          window.addEventListener('pointerdown', unlockGesture, { once: true });
          window.addEventListener('touchstart', unlockGesture, { once: true, passive: true });
        });
      }
    };

    const safePause = () => {
      if (!video) return;
      try {
        if (!video.paused) video.pause();
      } catch {}
    };

    if (video.readyState >= 2) {
      safePlay();
    } else {
      const handleCanPlay = () => safePlay();
      video.addEventListener('canplay', handleCanPlay, { once: true });
      safePlay();
    }

    let isIntersectingViewport = true;
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            isIntersectingViewport = entry.isIntersecting;
            if (entry.isIntersecting && video && video.paused && !shouldPauseBackgroundVideo()) {
              safePlay();
            } else if (!entry.isIntersecting && video && !video.paused) {
              safePause();
            }
          });
        },
        { threshold: 0.1 }
      );
      observer.observe(video);
    }

    const syncPlaybackWithVisibility = () => {
      if (shouldPauseBackgroundVideo()) {
        safePause();
      } else if (isIntersectingViewport && video && video.paused) {
        safePlay();
      }
    };

    document.addEventListener('visibilitychange', syncPlaybackWithVisibility);
    window.addEventListener('pagehide', safePause);

    let bodyAttrObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined' && document.body) {
      bodyAttrObserver = new MutationObserver(syncPlaybackWithVisibility);
      bodyAttrObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    return () => {
      isDestroyed = true;
      if (observer) observer.disconnect();
      if (bodyAttrObserver) bodyAttrObserver.disconnect();
      document.removeEventListener('visibilitychange', syncPlaybackWithVisibility);
      window.removeEventListener('pagehide', safePause);
      safePause();
    };
  }, [primarySrc]);

  return (
    <video
      ref={videoRef}
      poster={poster}
      autoPlay
      loop
      muted
      playsInline
      preload="auto"
      className={className}
      style={{ pointerEvents: 'none' }}
    >
      <source src={primarySrc} type="video/mp4" />
      {primarySrc !== fallbackSrc && <source src={fallbackSrc} type="video/mp4" />}
      <source src="/mps-video.webm" type="video/webm" />
    </video>
  );
};

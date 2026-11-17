import React, { useRef, useEffect } from 'react';

interface VideoDpProps {
  src?: string;
  poster?: string;
  className?: string;
}

export const VideoDp: React.FC<VideoDpProps> = ({
  src = '/assets/aistudio/VID-20261106-WA0016_1__3ea47156.mp4',
  poster = '/mps-poster.jpg',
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

    const safePlay = () => {
      if (!video || isDestroyed) return;
      video.muted = true;
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          const unlockGesture = () => {
            if (video && !isDestroyed) {
              video.muted = true;
              video.play().catch(() => {});
            }
          };
          window.addEventListener('pointerdown', unlockGesture, { once: true });
          window.addEventListener('touchstart', unlockGesture, { once: true, passive: true });
        });
      }
    };

    if (video.readyState >= 2) {
      safePlay();
    } else {
      const handleCanPlay = () => safePlay();
      video.addEventListener('canplay', handleCanPlay, { once: true });
      safePlay();
    }

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting && video && video.paused) {
              safePlay();
            } else if (!entry.isIntersecting && video && !video.paused) {
              video.pause();
            }
          });
        },
        { threshold: 0.1 }
      );
      observer.observe(video);
    }

    return () => {
      isDestroyed = true;
      if (observer) observer.disconnect();
    };
  }, [primarySrc]);

  return (
    <video
      ref={videoRef}
      src={primarySrc}
      poster={poster}
      autoPlay
      loop
      muted
      playsInline
      preload="metadata"
      className={className}
      style={{ pointerEvents: 'none' }}
    >
      <source src={primarySrc} type="video/mp4" />
      {primarySrc !== fallbackSrc && <source src={fallbackSrc} type="video/mp4" />}
      <source src="/mps-video-h264.mp4" type="video/mp4" />
      <source src="/mps-video.webm" type="video/webm" />
    </video>
  );
};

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

    // Strict muted & inline attributes required for unconditional autoplay on mobile/desktop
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
          // Automatic unlock on first user gesture anywhere on screen
          const unlockGesture = () => {
            if (video && !isDestroyed) {
              video.muted = true;
              video.play().catch(() => {});
            }
          };
          window.addEventListener('pointerdown', unlockGesture, { once: true });
          window.addEventListener('touchstart', unlockGesture, { once: true, passive: true });
          window.addEventListener('click', unlockGesture, { once: true });
          window.addEventListener('scroll', unlockGesture, { once: true, passive: true });
        });
      }
    };

    // Kick off playback
    video.load();
    safePlay();

    const handleLoadedData = () => safePlay();
    const handleCanPlay = () => safePlay();
    const handleEnded = () => {
      if (!video || isDestroyed) return;
      video.currentTime = 0;
      safePlay();
    };

    video.addEventListener('loadeddata', handleLoadedData);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('ended', handleEnded);

    // Viewport intersection observer: resume video playback when user scrolls into view
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting && video && video.paused) {
              safePlay();
            }
          });
        },
        { threshold: 0.1 }
      );
      observer.observe(video);
    }

    return () => {
      isDestroyed = true;
      video.removeEventListener('loadeddata', handleLoadedData);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('ended', handleEnded);
      if (observer) {
        observer.disconnect();
      }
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
      preload="auto"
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

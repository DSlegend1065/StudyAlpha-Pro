import React, { useEffect, useRef, useState } from 'react';

interface MpsDpVideoProps {
  alt?: string;
  className?: string;
  poster?: string;
}

/**
 * Reliable looping MP4/WebM video DP player for the MPS Works folder.
 * Uses absolute inset-0 sizing so it never collapses inside aspect-ratio containers,
 * keeps /mps-poster.jpg visible underneath until video frames paint, and retries
 * muted autoplay across iOS Safari, Android WebView, and desktop browsers.
 */
export const MpsDpVideo: React.FC<MpsDpVideoProps> = ({
  alt = 'MPS Works',
  className = 'w-full h-full object-cover object-center',
  poster = '/mps-poster.jpg'
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || hasFailed) return;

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
      if (video.paused) {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
      }
    };

    const handleCanPlay = () => attemptPlay();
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
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true, once: true });
    window.addEventListener('touchstart', handleFirstGesture, { passive: true, once: true });

    attemptPlay();

    return () => {
      cancelled = true;
      video.removeEventListener('loadeddata', handleCanPlay);
      video.removeEventListener('canplay', handleCanPlay);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
    };
  }, [hasFailed]);

  return (
    <div className="absolute inset-0 w-full h-full overflow-hidden bg-black">
      <img
        src={poster}
        alt={alt}
        className={`absolute inset-0 block ${className}`}
        loading="eager"
        decoding="async"
      />
      {!hasFailed && (
        <video
          ref={videoRef}
          poster={poster}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          controlsList="nodownload nofullscreen noremoteplayback"
          aria-label={alt}
          onError={() => setHasFailed(true)}
          className={`absolute inset-0 z-10 block ${className}`}
        >
          <source src="/mps-works-dp.mp4" type="video/mp4" />
          <source src="/mps-video-h264.mp4" type="video/mp4" />
          <source src="/mps-video.webm" type="video/webm" onError={() => setHasFailed(true)} />
        </video>
      )}
    </div>
  );
};

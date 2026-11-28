import React, { useEffect, useRef, useState } from 'react';
import { useStudy } from '../context/StudyContext';

interface AmbientSmokeBackgroundProps {
  subjectId?: string | null;
}

/**
 * Immersive "Gemini-Style Color Dust" Shifting Background Layer (Clean — Zero Dots)
 * - Varom UI: Fluid GPU-composited sapphire blue, galactic purple, electric indigo, magenta & cyan
 *   color dust mesh gradients (opacity 0.15 - 0.23) with zero background dots/particles.
 * - Automatically pauses all GPU drift animations whenever a video player modal is open or playing.
 * - Old UI: Classic calm deep obsidian backdrop (#050811) with zero color-dust overhead.
 */
export const AmbientSmokeBackground: React.FC<AmbientSmokeBackgroundProps> = () => {
  const { uiMode, theme, activePreviewMaterial } = useStudy();
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const isOldUi = uiMode === 'old';
  const isMediaActive = Boolean(activePreviewMaterial) || isVideoPlaying;
  const isDarkVarom = !isOldUi && (theme === 'dark' || theme === 'amoled');
  const parallaxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onVideoPlaying = (e: Event) => {
      const detail = (e as CustomEvent<{ playing?: boolean }>).detail;
      setIsVideoPlaying(Boolean(detail?.playing));
    };
    window.addEventListener('sapro:video-playing', onVideoPlaying);
    return () => window.removeEventListener('sapro:video-playing', onVideoPlaying);
  }, []);

  useEffect(() => {
    if (isOldUi || isMediaActive || typeof window === 'undefined') return;
    let rafId: number | null = null;
    let scrollY = 0;

    const applyParallax = () => {
      rafId = null;
      const el = parallaxRef.current;
      if (!el) return;
      const offsetY = Math.max(-42, Math.min(42, -(scrollY * 0.045)));
      el.style.transform = `translate3d(0, ${offsetY.toFixed(1)}px, 0)`;
    };

    const onScroll = () => {
      scrollY = window.scrollY || 0;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyParallax);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
    };
  }, [isOldUi, isMediaActive]);

  if (isOldUi) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none"
        style={{
          contain: 'strict',
          background:
            'radial-gradient(circle at 50% 0%, rgba(16, 185, 129, 0.12) 0%, transparent 50%), radial-gradient(circle at 80% 80%, rgba(16, 185, 129, 0.05) 0%, transparent 50%), #020504'
        }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      data-animations-paused={isMediaActive ? 'true' : 'false'}
      className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none ${
        isDarkVarom ? 'bg-[#090D18]' : 'bg-[#ECF4FC]'
      } ${isMediaActive ? 'gemini-dust-paused' : ''}`}
      style={{ contain: 'strict' }}
    >
      {/* Subtle scroll-reactive GPU layer (paused automatically during video playback) */}
      <div
        ref={parallaxRef}
        className="absolute -inset-12"
        style={{
          transform: 'translate3d(0, 0, 0)',
          willChange: isMediaActive ? 'auto' : 'transform'
        }}
      >
        {/* Sapphire Blue & Cyan Cloud */}
        <div
          className="gemini-dust-a absolute -top-24 -left-24 w-[62vw] max-w-[780px] h-[62vw] max-h-[780px] rounded-full"
          style={{
            opacity: isDarkVarom ? 0.22 : 0.18,
            background:
              'radial-gradient(circle at 38% 38%, rgba(29, 78, 216, 0.85) 0%, rgba(6, 182, 212, 0.55) 45%, transparent 72%)'
          }}
        />

        {/* Galactic Purple & Electric Indigo Cloud */}
        <div
          className="gemini-dust-b absolute top-[18%] -right-28 w-[64vw] max-w-[820px] h-[64vw] max-h-[820px] rounded-full"
          style={{
            opacity: isDarkVarom ? 0.23 : 0.17,
            background:
              'radial-gradient(circle at 55% 45%, rgba(124, 58, 237, 0.82) 0%, rgba(79, 70, 229, 0.54) 44%, transparent 72%)'
          }}
        />

        {/* Magenta & Cyan Nebula Wash */}
        <div
          className="gemini-dust-c absolute -bottom-32 left-[16%] w-[68vw] max-w-[880px] h-[54vw] max-h-[680px] rounded-full"
          style={{
            opacity: isDarkVarom ? 0.20 : 0.15,
            background:
              'radial-gradient(circle at 48% 52%, rgba(217, 70, 239, 0.72) 0%, rgba(6, 182, 212, 0.50) 48%, transparent 74%)'
          }}
        />
      </div>
    </div>
  );
};

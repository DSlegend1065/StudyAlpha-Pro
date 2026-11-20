import React, { useEffect, useRef } from 'react';
import { useStudy } from '../context/StudyContext';

interface AmbientSmokeBackgroundProps {
  subjectId?: string | null;
}

const STARDUST_PARTICLES = [
  { id: 1, x: '8%', y: '14%', size: 3, color: '#38bdf8', delay: '0s', dur: '8.5s' },
  { id: 2, x: '22%', y: '28%', size: 2.5, color: '#818cf8', delay: '1.2s', dur: '10s' },
  { id: 3, x: '37%', y: '12%', size: 3.5, color: '#c084fc', delay: '2.4s', dur: '9.2s' },
  { id: 4, x: '54%', y: '22%', size: 2.5, color: '#22d3ee', delay: '0.6s', dur: '11s' },
  { id: 5, x: '71%', y: '16%', size: 3, color: '#e879f9', delay: '3.1s', dur: '8.8s' },
  { id: 6, x: '88%', y: '26%', size: 2.5, color: '#60a5fa', delay: '1.7s', dur: '9.8s' },
  { id: 7, x: '14%', y: '52%', size: 3, color: '#a78bfa', delay: '2.8s', dur: '10.5s' },
  { id: 8, x: '31%', y: '64%', size: 2.5, color: '#06b6d4', delay: '0.9s', dur: '8.2s' },
  { id: 9, x: '48%', y: '48%', size: 3.5, color: '#6366f1', delay: '3.8s', dur: '11.4s' },
  { id: 10, x: '66%', y: '58%', size: 2.5, color: '#d946ef', delay: '1.5s', dur: '9.5s' },
  { id: 11, x: '83%', y: '50%', size: 3, color: '#38bdf8', delay: '2.1s', dur: '10.2s' },
  { id: 12, x: '19%', y: '84%', size: 2.5, color: '#818cf8', delay: '0.4s', dur: '9.1s' },
  { id: 13, x: '43%', y: '80%', size: 3, color: '#22d3ee', delay: '2.9s', dur: '8.9s' },
  { id: 14, x: '62%', y: '86%', size: 2.5, color: '#c084fc', delay: '1.1s', dur: '10.8s' },
  { id: 15, x: '79%', y: '78%', size: 3.5, color: '#3b82f6', delay: '3.4s', dur: '9.6s' },
  { id: 16, x: '92%', y: '72%', size: 2.5, color: '#e879f9', delay: '0.7s', dur: '8.4s' }
];

/**
 * Immersive "Gemini-Style Color Dust" Shifting Background Layer
 * - Varom UI: Fluid GPU-composited sapphire blue, galactic purple, electric indigo, magenta & cyan
 *   color dust mesh gradients (opacity 0.12 - 0.24) + subtle organic stardust reacting to scroll.
 * - Old UI: Classic calm deep obsidian backdrop (#050811) with zero color-dust overhead.
 */
export const AmbientSmokeBackground: React.FC<AmbientSmokeBackgroundProps> = () => {
  const { uiMode, theme, activePreviewMaterial } = useStudy();
  const isOldUi = uiMode === 'old';
  const isMediaActive = Boolean(activePreviewMaterial);
  const isDarkVarom = !isOldUi && (theme === 'dark' || theme === 'amoled');
  const parallaxRef = useRef<HTMLDivElement>(null);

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
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none bg-[#050811]"
        style={{ contain: 'strict' }}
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

        {/* Organic Drifting Stardust Particles */}
        {STARDUST_PARTICLES.map((p) => (
          <span
            key={p.id}
            className="gemini-stardust-dot absolute rounded-full"
            style={{
              left: p.x,
              top: p.y,
              width: `${p.size}px`,
              height: `${p.size}px`,
              backgroundColor: p.color,
              animationDelay: p.delay,
              animationDuration: p.dur,
              boxShadow: `0 0 ${p.size * 3}px ${p.color}`
            }}
          />
        ))}
      </div>
    </div>
  );
};

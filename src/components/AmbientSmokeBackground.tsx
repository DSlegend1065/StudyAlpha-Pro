import React, { useEffect, useRef, useState } from 'react';
import { useStudy } from '../context/StudyContext';

interface AmbientSmokeBackgroundProps {
  subjectId?: string | null;
}

/**
 * Adaptive Ambient Background Layer:
 * - Varom UI (Clean Light Liquid Glass): Airy #ECF4FC canvas with subtle pastel Gemini color-dust
 *   radial washes matching studyalphapro.netlify.app.
 * - Sudharshan UI (Obsidian & Gold): Deep #050507 canvas with warm amber/gold top & bottom aura.
 * - Old UI: Classic calm deep obsidian & emerald backdrop (#020504).
 */
export const AmbientSmokeBackground: React.FC<AmbientSmokeBackgroundProps> = () => {
  const { uiMode, activePreviewMaterial } = useStudy();
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const isOldUi = uiMode === 'old';
  const isSudharshanUi = uiMode === 'sudharshan';
  const isMediaActive = Boolean(activePreviewMaterial) || isVideoPlaying;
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

  if (isSudharshanUi) {
    return (
      <div
        aria-hidden="true"
        data-animations-paused={isMediaActive ? 'true' : 'false'}
        className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none bg-[#050507] ${
          isMediaActive ? 'gemini-dust-paused' : ''
        }`}
        style={{ contain: 'strict' }}
      >
        {/* Subtle top warm gold atmosphere (Sudharshan UI Group) */}
        <div
          ref={parallaxRef}
          className="absolute -inset-12"
          style={{
            transform: 'translate3d(0, 0, 0)',
            willChange: isMediaActive ? 'auto' : 'transform'
          }}
        >
          <div
            className="absolute -top-24 left-1/2 -translate-x-1/2 w-[92vw] max-w-[980px] h-[460px] rounded-full"
            style={{
              opacity: 0.85,
              background:
                'radial-gradient(ellipse at 50% 25%, rgba(234, 179, 8, 0.16) 0%, rgba(245, 158, 11, 0.06) 44%, transparent 72%)'
            }}
          />
          <div
            className="absolute -bottom-36 left-[12%] w-[68vw] max-w-[760px] h-[420px] rounded-full"
            style={{
              opacity: 0.45,
              background:
                'radial-gradient(circle at 50% 50%, rgba(217, 119, 6, 0.10) 0%, transparent 72%)'
            }}
          />
        </div>
      </div>
    );
  }

  // Clean Light Liquid Glass (Varom UI — matching studyalphapro.netlify.app)
  return (
    <div
      aria-hidden="true"
      data-animations-paused={isMediaActive ? 'true' : 'false'}
      className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none bg-[#ECF4FC] ${
        isMediaActive ? 'gemini-dust-paused' : ''
      }`}
      style={{ contain: 'strict' }}
    >
      <div
        ref={parallaxRef}
        className="absolute -inset-12"
        style={{
          transform: 'translate3d(0, 0, 0)',
          willChange: isMediaActive ? 'auto' : 'transform'
        }}
      >
        {/* Top-left Sapphire & Cyan Color Dust */}
        <div
          className="gemini-dust-a absolute -top-28 -left-24 w-[72vw] max-w-[820px] h-[62vh] max-h-[640px] rounded-full blur-3xl"
          style={{
            opacity: 0.18,
            background:
              'radial-gradient(circle at 38% 40%, rgba(29, 78, 216, 0.82) 0%, rgba(6, 182, 212, 0.52) 48%, transparent 75%)'
          }}
        />
        {/* Mid-right Violet & Indigo Color Dust */}
        <div
          className="gemini-dust-b absolute top-[18%] -right-24 w-[66vw] max-w-[760px] h-[58vh] max-h-[600px] rounded-full blur-3xl"
          style={{
            opacity: 0.15,
            background:
              'radial-gradient(circle at 55% 45%, rgba(99, 102, 241, 0.72) 0%, rgba(168, 85, 247, 0.45) 50%, transparent 76%)'
          }}
        />
        {/* Lower Soft Cyan & Sky Wash */}
        <div
          className="gemini-dust-c absolute -bottom-32 left-[22%] w-[64vw] max-w-[740px] h-[52vh] max-h-[540px] rounded-full blur-3xl"
          style={{
            opacity: 0.14,
            background:
              'radial-gradient(circle at 50% 50%, rgba(14, 165, 233, 0.68) 0%, rgba(56, 189, 248, 0.35) 52%, transparent 76%)'
          }}
        />
      </div>
    </div>
  );
};

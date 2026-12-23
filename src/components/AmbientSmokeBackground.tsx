import React, { useEffect, useState } from 'react';
import { useStudy } from '../context/StudyContext';

interface AmbientSmokeBackgroundProps {
  subjectId?: string | null;
  isNextToppersActive?: boolean;
}

/**
 * Adaptive Ambient Background Layer:
 * - Varom UI (Clean Light Liquid Glass): Airy #ECF4FC canvas with subtle pastel Gemini color-dust
 *   radial washes matching studyalphapro.netlify.app.
 * - Next Toppers Active: Neo-Brutalist lavender #EDE9FE canvas with crisp 22px dot-like structures.
 * - Sudharshan UI (Obsidian & Gold): Deep #050507 canvas with warm amber/gold top & bottom aura.
 * - Old UI: Classic calm deep obsidian & emerald backdrop (#020504).
 */
export const AmbientSmokeBackground: React.FC<AmbientSmokeBackgroundProps> = ({
  isNextToppersActive = false
}) => {
  const { uiMode, activePreviewMaterial } = useStudy();
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const isOldUi = uiMode === 'old';
  const isSudharshanUi = uiMode === 'sudharshan';
  const isMediaActive = Boolean(activePreviewMaterial) || isVideoPlaying;

  useEffect(() => {
    const onVideoPlaying = (e: Event) => {
      const detail = (e as CustomEvent<{ playing?: boolean }>).detail;
      setIsVideoPlaying(Boolean(detail?.playing));
    };
    window.addEventListener('sapro:video-playing', onVideoPlaying);
    return () => window.removeEventListener('sapro:video-playing', onVideoPlaying);
  }, []);

  if (isOldUi) {
    if (isNextToppersActive) {
      return (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none bg-[#0B0F17]"
          style={{ contain: 'strict' }}
        />
      );
    }

    return (
      <div
        aria-hidden="true"
        data-animations-paused={isMediaActive ? 'true' : 'false'}
        className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none ${
          isMediaActive ? 'gemini-dust-paused' : ''
        }`}
        style={{
          contain: 'strict',
          background: 'linear-gradient(180deg, #090D16 0%, #0B0F17 52%, #0D131F 100%)'
        }}
      >
        <div className="absolute inset-0">
          <div
            className="gemini-dust-a absolute -top-[22vmax] -left-[20vmax] w-[78vmax] h-[78vmax]"
            style={{
              background:
                'radial-gradient(closest-side at 50% 50%, rgba(56, 189, 248, 0.14) 0%, rgba(37, 99, 235, 0.06) 46%, rgba(37, 99, 235, 0) 100%)'
            }}
          />
          <div
            className="gemini-dust-b absolute top-[4vmax] -right-[24vmax] w-[74vmax] h-[74vmax]"
            style={{
              background:
                'radial-gradient(closest-side at 50% 50%, rgba(99, 102, 241, 0.11) 0%, rgba(139, 92, 246, 0.05) 48%, rgba(99, 102, 241, 0) 100%)'
            }}
          />
          <div
            className="gemini-dust-c absolute -bottom-[24vmax] left-[8vmax] w-[76vmax] h-[76vmax]"
            style={{
              background:
                'radial-gradient(closest-side at 50% 50%, rgba(14, 165, 233, 0.1) 0%, rgba(56, 189, 248, 0.04) 50%, rgba(14, 165, 233, 0) 100%)'
            }}
          />
        </div>
      </div>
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
        {/* Seamless obsidian & warm gold atmosphere (closest-side guarantees zero box seams) */}
        <div className="absolute inset-0">
          <div
            className="absolute -top-[22vmax] left-1/2 -translate-x-1/2 w-[110vmax] h-[68vmax]"
            style={{
              background:
                'radial-gradient(closest-side at 50% 50%, rgba(245, 158, 11, 0.16) 0%, rgba(234, 179, 8, 0.07) 48%, rgba(245, 158, 11, 0) 100%)'
            }}
          />
          <div
            className="absolute -bottom-[24vmax] -left-[12vmax] w-[84vmax] h-[72vmax]"
            style={{
              background:
                'radial-gradient(closest-side at 50% 50%, rgba(217, 119, 6, 0.11) 0%, rgba(217, 119, 6, 0.04) 52%, rgba(217, 119, 6, 0) 100%)'
            }}
          />
        </div>
      </div>
    );
  }

  if (isNextToppersActive) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none bg-[#F4F6F9]"
        style={{ contain: 'strict' }}
      />
    );
  }

  // Clean Light Liquid Glass (Varom UI — seamless, balanced pastel sky/indigo/aqua wash with zero hard seams)
  return (
    <div
      aria-hidden="true"
      data-animations-paused={isMediaActive ? 'true' : 'false'}
      className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none ${
        isMediaActive ? 'gemini-dust-paused' : ''
      }`}
      style={{
        contain: 'strict',
        background:
          'linear-gradient(180deg, #E8F2FC 0%, #EFF5FC 48%, #F4F8FD 100%)'
      }}
    >
      <div className="absolute inset-0">
        {/* Top-left Sky & Sapphire Glow — closest-side centered so gradient reaches 0% alpha before any box edge */}
        <div
          className="gemini-dust-a absolute -top-[22vmax] -left-[20vmax] w-[78vmax] h-[78vmax]"
          style={{
            background:
              'radial-gradient(closest-side at 50% 50%, rgba(56, 189, 248, 0.24) 0%, rgba(59, 130, 246, 0.11) 46%, rgba(59, 130, 246, 0) 100%)'
          }}
        />
        {/* Upper-right Soft Indigo & Lavender Glow */}
        <div
          className="gemini-dust-b absolute top-[4vmax] -right-[24vmax] w-[74vmax] h-[74vmax]"
          style={{
            background:
              'radial-gradient(closest-side at 50% 50%, rgba(99, 102, 241, 0.16) 0%, rgba(139, 92, 246, 0.07) 48%, rgba(99, 102, 241, 0) 100%)'
          }}
        />
        {/* Bottom-left Soft Cyan & Ice Glow */}
        <div
          className="gemini-dust-c absolute -bottom-[24vmax] left-[8vmax] w-[76vmax] h-[76vmax]"
          style={{
            background:
              'radial-gradient(closest-side at 50% 50%, rgba(14, 165, 233, 0.16) 0%, rgba(56, 189, 248, 0.07) 50%, rgba(14, 165, 233, 0) 100%)'
          }}
        />
      </div>
    </div>
  );
};

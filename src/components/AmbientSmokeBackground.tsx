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
  const { activePreviewMaterial } = useStudy();
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const isMediaActive = Boolean(activePreviewMaterial) || isVideoPlaying;

  useEffect(() => {
    const onVideoPlaying = (e: Event) => {
      const detail = (e as CustomEvent<{ playing?: boolean }>).detail;
      setIsVideoPlaying(Boolean(detail?.playing));
    };
    window.addEventListener('sapro:video-playing', onVideoPlaying);
    return () => window.removeEventListener('sapro:video-playing', onVideoPlaying);
  }, []);

  if (isNextToppersActive) {
    // Sparse, graceful, ultra-slow falling leaves & cherry blossom petals (no tree branches)
    const FALLING_LEAVES: Array<{
      id: number;
      left: string;
      size: number;
      delay: string;
      duration: string;
      sway: number;
      kind: 'green' | 'pink' | 'mint' | 'rose' | 'blossom';
      rotateStart: number;
      opacity: number;
    }> = [
      { id: 1, left: '7%', size: 12, delay: '-2s', duration: '28s', sway: 24, kind: 'blossom', rotateStart: 25, opacity: 0.46 },
      { id: 2, left: '19%', size: 11, delay: '-15s', duration: '31s', sway: -22, kind: 'green', rotateStart: 130, opacity: 0.42 },
      { id: 3, left: '33%', size: 12, delay: '-7s', duration: '26.5s', sway: 20, kind: 'pink', rotateStart: 65, opacity: 0.44 },
      { id: 4, left: '47%', size: 11, delay: '-21s', duration: '33s', sway: -24, kind: 'mint', rotateStart: 195, opacity: 0.38 },
      { id: 5, left: '61%', size: 13, delay: '-10s', duration: '29s', sway: 26, kind: 'blossom', rotateStart: 105, opacity: 0.45 },
      { id: 6, left: '74%', size: 11, delay: '-24s', duration: '30.5s', sway: -20, kind: 'green', rotateStart: 225, opacity: 0.42 },
      { id: 7, left: '85%', size: 12, delay: '-5s', duration: '27.5s', sway: -22, kind: 'rose', rotateStart: 50, opacity: 0.42 },
      { id: 8, left: '93%', size: 11, delay: '-18s', duration: '34s', sway: -18, kind: 'mint', rotateStart: 170, opacity: 0.38 }
    ];

    const LEAF_FILL: Record<'green' | 'pink' | 'mint' | 'rose' | 'blossom', string> = {
      green: '#10B981',
      mint: '#34D399',
      pink: '#F472B6',
      rose: '#FB7185',
      blossom: '#F9A8D4'
    };

    const renderLeafGlyph = (kind: 'green' | 'pink' | 'mint' | 'rose' | 'blossom') => {
      if (kind === 'blossom') {
        return (
          <svg viewBox="0 0 24 24" className="w-full h-full block">
            <g transform="translate(12,12)">
              {[0, 72, 144, 216, 288].map((deg) => (
                <ellipse
                  key={deg}
                  cx="0"
                  cy="-5.2"
                  rx="3.3"
                  ry="5"
                  fill={deg % 144 === 0 ? '#F9A8D4' : '#FBCFE8'}
                  transform={`rotate(${deg})`}
                />
              ))}
              <circle cx="0" cy="0" r="2" fill="#FDE68A" />
            </g>
          </svg>
        );
      }
      if (kind === 'pink' || kind === 'rose') {
        return (
          <svg viewBox="0 0 24 24" className="w-full h-full block" fill={LEAF_FILL[kind]}>
            <path d="M12 2.2C8.2 5.4 5.2 9.8 6.8 15C7.9 18.6 10.2 20.8 12 21.6C13.8 20.8 16.1 18.6 17.2 15C18.8 9.8 15.8 5.4 12 2.2Z" />
            <path d="M12 3.5C12.3 8 12.1 14 12 20.2" stroke="rgba(255,255,255,0.4)" strokeWidth="1" strokeLinecap="round" />
          </svg>
        );
      }
      return (
        <svg viewBox="0 0 24 24" className="w-full h-full block" fill={LEAF_FILL[kind]}>
          <path d="M20.5 3.5C12.8 3.2 5.2 7.5 3.6 15.1C3.2 17.1 3.7 19.2 4.7 20.6C6.1 21.6 8.2 22 10.2 21.6C17.8 20 22.1 12.4 20.5 3.5Z" />
          <path
            d="M5.2 18.8C9.2 14.8 13.8 10.2 18.8 5.2"
            stroke="rgba(255,255,255,0.48)"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </svg>
      );
    };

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
            'linear-gradient(160deg, #E2F5EB 0%, #EAF8F0 42%, #F1FBF5 76%, #F6FCF8 100%)'
        }}
      >
        {/* Soft Mint & Subtle Sakura Ambient Wash */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(62% 48% at 10% 8%, rgba(16, 185, 129, 0.14) 0%, transparent 66%), radial-gradient(50% 42% at 90% 12%, rgba(244, 114, 182, 0.08) 0%, transparent 68%), radial-gradient(58% 46% at 84% 88%, rgba(5, 150, 105, 0.11) 0%, transparent 68%), radial-gradient(56% 44% at 14% 92%, rgba(52, 211, 153, 0.12) 0%, transparent 66%)'
          }}
        />

        {/* Sparse, Slow, Gentle Falling Leaves & Petals */}
        {FALLING_LEAVES.map((leaf) => (
          <span
            key={leaf.id}
            className="nt-falling-leaf"
            style={
              {
                left: leaf.left,
                width: `${leaf.size}px`,
                height: `${leaf.size}px`,
                animationDuration: leaf.duration,
                animationDelay: leaf.delay,
                opacity: leaf.opacity,
                '--nt-sway': `${leaf.sway}px`,
                '--nt-rot': `${leaf.rotateStart}deg`
              } as React.CSSProperties
            }
          >
            {renderLeafGlyph(leaf.kind)}
          </span>
        ))}
      </div>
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

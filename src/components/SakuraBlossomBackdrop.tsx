import React, { useMemo } from 'react';
import sakuraKyotoHero from '../assets/images/sakura_kyoto_hero.jpg';

interface FallingPiece {
  id: number;
  kind: 'petal' | 'petal-soft' | 'leaf';
  leftPct: number;
  sizePx: number;
  fallDurationSec: number;
  swayDurationSec: number;
  delaySec: number;
  swayDistancePx: number;
  initialRotateDeg: number;
  opacity: number;
}

const FALLING_PIECES: FallingPiece[] = [
  { id: 1, kind: 'petal', leftPct: 4, sizePx: 14, fallDurationSec: 17, swayDurationSec: 5.5, delaySec: -2, swayDistancePx: 38, initialRotateDeg: 18, opacity: 0.78 },
  { id: 2, kind: 'petal-soft', leftPct: 11, sizePx: 11, fallDurationSec: 21, swayDurationSec: 6.4, delaySec: -11, swayDistancePx: 44, initialRotateDeg: 64, opacity: 0.65 },
  { id: 3, kind: 'leaf', leftPct: 18, sizePx: 16, fallDurationSec: 23, swayDurationSec: 7.2, delaySec: -6, swayDistancePx: 50, initialRotateDeg: -22, opacity: 0.56 },
  { id: 4, kind: 'petal', leftPct: 26, sizePx: 15, fallDurationSec: 18, swayDurationSec: 5.9, delaySec: -14, swayDistancePx: 34, initialRotateDeg: 110, opacity: 0.72 },
  { id: 5, kind: 'petal-soft', leftPct: 33, sizePx: 10, fallDurationSec: 24, swayDurationSec: 6.8, delaySec: -4, swayDistancePx: 42, initialRotateDeg: 35, opacity: 0.6 },
  { id: 6, kind: 'petal', leftPct: 41, sizePx: 13, fallDurationSec: 19, swayDurationSec: 5.3, delaySec: -16, swayDistancePx: 46, initialRotateDeg: 145, opacity: 0.7 },
  { id: 7, kind: 'leaf', leftPct: 49, sizePx: 15, fallDurationSec: 26, swayDurationSec: 7.6, delaySec: -9, swayDistancePx: 52, initialRotateDeg: -48, opacity: 0.48 },
  { id: 8, kind: 'petal-soft', leftPct: 57, sizePx: 12, fallDurationSec: 20, swayDurationSec: 6.2, delaySec: -1, swayDistancePx: 36, initialRotateDeg: 82, opacity: 0.68 },
  { id: 9, kind: 'petal', leftPct: 64, sizePx: 16, fallDurationSec: 16.5, swayDurationSec: 5.6, delaySec: -12, swayDistancePx: 40, initialRotateDeg: 210, opacity: 0.76 },
  { id: 10, kind: 'petal-soft', leftPct: 72, sizePx: 11, fallDurationSec: 22.5, swayDurationSec: 6.7, delaySec: -7, swayDistancePx: 48, initialRotateDeg: 40, opacity: 0.62 },
  { id: 11, kind: 'leaf', leftPct: 79, sizePx: 17, fallDurationSec: 25, swayDurationSec: 7.4, delaySec: -19, swayDistancePx: 44, initialRotateDeg: -30, opacity: 0.54 },
  { id: 12, kind: 'petal', leftPct: 86, sizePx: 13, fallDurationSec: 18.5, swayDurationSec: 5.8, delaySec: -5, swayDistancePx: 38, initialRotateDeg: 130, opacity: 0.74 },
  { id: 13, kind: 'petal-soft', leftPct: 92, sizePx: 14, fallDurationSec: 21.5, swayDurationSec: 6.5, delaySec: -15, swayDistancePx: 45, initialRotateDeg: 95, opacity: 0.66 },
  { id: 14, kind: 'petal', leftPct: 14, sizePx: 12, fallDurationSec: 20.5, swayDurationSec: 6.0, delaySec: -18, swayDistancePx: 32, initialRotateDeg: 250, opacity: 0.6 },
  { id: 15, kind: 'petal-soft', leftPct: 46, sizePx: 10, fallDurationSec: 23.5, swayDurationSec: 6.9, delaySec: -10, swayDistancePx: 39, initialRotateDeg: 15, opacity: 0.58 },
  { id: 16, kind: 'petal', leftPct: 68, sizePx: 15, fallDurationSec: 19.5, swayDurationSec: 5.7, delaySec: -8, swayDistancePx: 42, initialRotateDeg: 175, opacity: 0.7 },
  { id: 17, kind: 'leaf', leftPct: 95, sizePx: 14, fallDurationSec: 24.5, swayDurationSec: 7.1, delaySec: -13, swayDistancePx: 36, initialRotateDeg: -60, opacity: 0.48 },
  { id: 18, kind: 'petal', leftPct: 37, sizePx: 13, fallDurationSec: 22, swayDurationSec: 6.3, delaySec: -3, swayDistancePx: 47, initialRotateDeg: 72, opacity: 0.64 }
];

const PetalSvg: React.FC<{ variant: 'petal' | 'petal-soft' | 'leaf'; size: number }> = ({
  variant,
  size
}) => {
  if (variant === 'leaf') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M19.5 4.5C13 4.5 6.5 8 4.5 19.5C16 17.5 19.5 11 19.5 4.5Z"
          fill="url(#sakuraLeafGrad)"
        />
        <path
          d="M6.2 17.8C9.8 14 13.4 10.6 18 6"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        <defs>
          <linearGradient id="sakuraLeafGrad" x1="4" y1="19" x2="19" y2="4" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8DB892" />
            <stop offset="55%" stopColor="#B1D1AE" />
            <stop offset="100%" stopColor="#DCE8D4" />
          </linearGradient>
        </defs>
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size * 1.1}
      viewBox="0 0 24 26"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 24.2C6.8 20.6 2.5 14.5 3.1 8.4C3.5 4.4 6.5 2.1 9.5 2.8C10.8 3.1 11.4 4.2 12 5.4C12.6 4.2 13.2 3.1 14.5 2.8C17.5 2.1 20.5 4.4 20.9 8.4C21.5 14.5 17.2 20.6 12 24.2Z"
        fill={variant === 'petal' ? 'url(#sakuraPetalA)' : 'url(#sakuraPetalB)'}
      />
      <defs>
        <linearGradient id="sakuraPetalA" x1="12" y1="2" x2="12" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFDDE7" />
          <stop offset="62%" stopColor="#F9B8CB" />
          <stop offset="100%" stopColor="#F294B2" />
        </linearGradient>
        <linearGradient id="sakuraPetalB" x1="12" y1="2" x2="12" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF5F8" />
          <stop offset="55%" stopColor="#FDD3DF" />
          <stop offset="100%" stopColor="#F6B2C6" />
        </linearGradient>
      </defs>
    </svg>
  );
};

export const SakuraBlossomBackdrop: React.FC = () => {
  const pieces = useMemo(() => FALLING_PIECES, []);

  return (
    <div
      className="sakura-backdrop-root pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Pure calm Japanese spring sky wash */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 60% at 15% 0%, rgba(255, 224, 234, 0.55) 0%, rgba(255, 255, 255, 0) 62%), radial-gradient(ellipse 80% 55% at 88% 4%, rgba(255, 232, 238, 0.58) 0%, rgba(255, 255, 255, 0) 60%), linear-gradient(180deg, #FFFFFF 0%, #FFF9FB 48%, #FFFFFF 100%)'
        }}
      />

      {/* Kyoto cherry blossom branches softly framing top edges */}
      <div
        className="absolute inset-x-0 top-0 h-[56vh] min-h-[340px] max-h-[560px] opacity-[0.68] bg-no-repeat bg-top bg-cover"
        style={{
          backgroundImage: `url(${sakuraKyotoHero})`,
          maskImage:
            'linear-gradient(180deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.55) 56%, rgba(0,0,0,0) 100%)',
          WebkitMaskImage:
            'linear-gradient(180deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.55) 56%, rgba(0,0,0,0) 100%)'
        }}
      />

      {/* Subtle warm sunlight mist orb near center */}
      <div className="absolute top-[18%] left-1/2 -translate-x-1/2 w-[62vw] max-w-[780px] h-[340px] rounded-full bg-[#FFF0F4]/50 blur-3xl" />

      {/* Slow drifting cherry blossom petals & delicate sakura leaves */}
      <div className="sakura-petals-layer absolute inset-0 overflow-hidden">
        {pieces.map((p) => (
          <span
            key={p.id}
            className="sakura-fall-track"
            style={
              {
                left: `${p.leftPct}%`,
                animationDuration: `${p.fallDurationSec}s`,
                animationDelay: `${p.delaySec}s`,
                opacity: p.opacity
              } as React.CSSProperties
            }
          >
            <span
              className="sakura-sway-leaf"
              style={
                {
                  '--sakura-sway': `${p.swayDistancePx}px`,
                  '--sakura-rot': `${p.initialRotateDeg}deg`,
                  animationDuration: `${p.swayDurationSec}s`,
                  animationDelay: `${p.delaySec * 0.4}s`
                } as React.CSSProperties
              }
            >
              <PetalSvg variant={p.kind} size={p.sizePx} />
            </span>
          </span>
        ))}
      </div>
    </div>
  );
};

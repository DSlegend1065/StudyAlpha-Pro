import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import ruuhhhhiiiiDpImg from '../assets/images/ruuhhhhiiii_dp.jpg';

export const YUKI_DP_URL = ruuhhhhiiiiDpImg;

export type YukiAvatarState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type YukiEmotion = 'calm' | 'romantic' | 'happy' | 'sad' | 'angry';

interface YukiLiveAvatarProps {
  state: YukiAvatarState;
  emotion?: YukiEmotion;
  audioLevel?: number;
  size?: 'live' | 'compact';
  showOnlineDot?: boolean;
  className?: string;
}

const EMOTION_RING: Record<YukiEmotion, string> = {
  calm: 'ring-sky-400/70',
  romantic: 'ring-rose-400/80',
  happy: 'ring-emerald-400/80',
  sad: 'ring-blue-400/75',
  angry: 'ring-orange-500/85'
};

export const YukiLiveAvatar: React.FC<YukiLiveAvatarProps> = ({
  state,
  emotion = 'calm',
  audioLevel = 0,
  size = 'compact',
  showOnlineDot = false,
  className = ''
}) => {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (size !== 'live') return;
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      setTilt({
        x: Math.max(-1, Math.min(1, nx)) * 5,
        y: Math.max(-1, Math.min(1, ny)) * 4
      });
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [size]);

  const clampedAudio = Math.max(0, Math.min(1, audioLevel));

  if (size === 'compact') {
    const ringCls =
      state === 'listening'
        ? 'ring-sky-500'
        : state === 'speaking'
        ? EMOTION_RING[emotion]
        : 'ring-slate-200';

    return (
      <div
        aria-label="Ruuhhhhiiii"
        className={`relative w-9 h-9 shrink-0 pointer-events-none ${className}`}
      >
        <div
          className={`w-full h-full rounded-full overflow-hidden ring-2 transition-all duration-300 bg-[#F4F6FA] ${ringCls}`}
        >
          <img
            src={YUKI_DP_URL}
            alt="Ruuhhhhiiii"
            className="w-full h-full object-cover object-[50%_24%] transition-opacity duration-300"
            draggable={false}
          />
        </div>
        {showOnlineDot && (
          <span
            aria-hidden="true"
            className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white"
          />
        )}
      </div>
    );
  }

  const liveScale =
    state === 'speaking'
      ? 1 + clampedAudio * 0.042
      : state === 'listening'
      ? 1 + clampedAudio * 0.03
      : 1;

  const emotionBorder =
    emotion === 'romantic'
      ? 'border-rose-300/90 shadow-[0_24px_60px_-14px_rgba(244,114,182,0.34)]'
      : emotion === 'happy'
      ? 'border-emerald-300/90 shadow-[0_24px_60px_-14px_rgba(16,185,129,0.28)]'
      : emotion === 'sad'
      ? 'border-blue-300/90 shadow-[0_24px_60px_-14px_rgba(96,165,250,0.30)]'
      : emotion === 'angry'
      ? 'border-rose-400/90 shadow-[0_24px_60px_-14px_rgba(244,63,94,0.32)]'
      : 'border-white shadow-[0_24px_60px_-14px_rgba(37,99,235,0.22)]';

  return (
    <div className={`relative flex flex-col items-center justify-center select-none pointer-events-none ${className}`}>
      <motion.div
        animate={{
          y: state === 'speaking' ? [0, -3, 0] : [0, -5, 0],
          rotateZ:
            emotion === 'romantic'
              ? -1.6
              : emotion === 'angry'
              ? 1.5
              : state === 'listening'
              ? -1.2
              : 0,
          scale: liveScale
        }}
        transition={{
          y: { duration: state === 'speaking' ? 1.7 : 4.2, repeat: Infinity, ease: 'easeInOut' },
          rotateZ: { duration: 0.5, ease: 'easeOut' },
          scale: { duration: 0.12, ease: 'easeOut' }
        }}
        style={{
          transform: `perspective(900px) rotateY(${tilt.x}deg) rotateX(${-tilt.y}deg)`
        }}
        className={`relative w-52 h-60 sm:w-60 sm:h-72 rounded-[48px] overflow-hidden border-[3px] bg-[#F4F6FA] transition-[border-color,box-shadow] duration-500 ${emotionBorder}`}
      >
        <img
          src={YUKI_DP_URL}
          alt="Ruuhhhhiiii"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover object-[50%_24%] transition-all duration-300 ease-out"
          style={{
            transform: `scale(${1.02 + (state === 'speaking' ? clampedAudio * 0.025 : 0)})`
          }}
        />
      </motion.div>
    </div>
  );
};

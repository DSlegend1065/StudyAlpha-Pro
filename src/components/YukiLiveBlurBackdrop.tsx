import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type { YukiAvatarState, YukiEmotion } from './YukiLiveAvatar';

interface YukiLiveBlurBackdropProps {
  emotion: YukiEmotion;
  state: YukiAvatarState;
  voiceLevel: number;
}

const EMOTION_PALETTES: Record<
  YukiEmotion,
  { base: string; orb1: string; orb2: string; orb3: string; orb4: string }
> = {
  calm: {
    base: '#F6F9FF',
    orb1: 'rgba(96, 165, 250, 0.52)',
    orb2: 'rgba(129, 140, 248, 0.44)',
    orb3: 'rgba(56, 189, 248, 0.46)',
    orb4: 'rgba(167, 139, 250, 0.38)'
  },
  romantic: {
    base: '#FFF7FA',
    orb1: 'rgba(251, 113, 133, 0.46)',
    orb2: 'rgba(244, 114, 182, 0.44)',
    orb3: 'rgba(253, 186, 116, 0.42)',
    orb4: 'rgba(196, 181, 253, 0.38)'
  },
  happy: {
    base: '#F7FBF9',
    orb1: 'rgba(56, 189, 248, 0.46)',
    orb2: 'rgba(52, 211, 153, 0.44)',
    orb3: 'rgba(251, 191, 36, 0.40)',
    orb4: 'rgba(147, 197, 253, 0.42)'
  },
  sad: {
    base: '#F4F7FC',
    orb1: 'rgba(147, 197, 253, 0.50)',
    orb2: 'rgba(165, 180, 252, 0.46)',
    orb3: 'rgba(186, 230, 253, 0.46)',
    orb4: 'rgba(203, 213, 225, 0.50)'
  },
  angry: {
    base: '#FFF8F6',
    orb1: 'rgba(244, 63, 94, 0.44)',
    orb2: 'rgba(251, 146, 60, 0.45)',
    orb3: 'rgba(251, 113, 133, 0.42)',
    orb4: 'rgba(250, 204, 21, 0.34)'
  }
};

/**
 * Gemini-Live-inspired dreamy soft-blur interactive aurora backdrop in Light Mode.
 * Drifts organically, responds smoothly to touch/pointer movement, voice volume, and Yuki's emotion.
 */
export const YukiLiveBlurBackdrop: React.FC<YukiLiveBlurBackdropProps> = ({
  emotion,
  state,
  voiceLevel
}) => {
  const [pointerOffset, setPointerOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      setPointerOffset({
        x: Math.max(-1, Math.min(1, nx)) * 28,
        y: Math.max(-1, Math.min(1, ny)) * 24
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  const palette = EMOTION_PALETTES[emotion] || EMOTION_PALETTES.calm;
  const clamped = Math.max(0, Math.min(1, voiceLevel));
  const boostScale = state === 'listening' || state === 'speaking' ? 1 + clamped * 0.24 : 1;

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden pointer-events-none transition-colors duration-700"
      style={{ backgroundColor: palette.base }}
    >
      {/* Top-left silky diffused orb */}
      <motion.div
        className="absolute -top-24 -left-20 w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full"
        animate={{
          x: [0, 32, -16, 0],
          y: [0, 22, -12, 0],
          scale: boostScale
        }}
        transition={{
          x: { duration: 11, repeat: Infinity, ease: 'easeInOut' },
          y: { duration: 13, repeat: Infinity, ease: 'easeInOut' },
          scale: { duration: 0.16, ease: 'easeOut' }
        }}
        style={{
          background: `radial-gradient(circle, ${palette.orb1} 0%, rgba(255,255,255,0) 70%)`,
          filter: 'blur(68px)',
          transform: `translate3d(${pointerOffset.x * 0.8}px, ${pointerOffset.y * 0.8}px, 0)`
        }}
      />

      {/* Top-right dreamy diffused orb */}
      <motion.div
        className="absolute -top-16 -right-24 w-[320px] h-[320px] sm:w-[440px] sm:h-[440px] rounded-full"
        animate={{
          x: [0, -28, 18, 0],
          y: [0, 26, -18, 0],
          scale: 1 + clamped * 0.2
        }}
        transition={{
          x: { duration: 12, repeat: Infinity, ease: 'easeInOut' },
          y: { duration: 10, repeat: Infinity, ease: 'easeInOut' },
          scale: { duration: 0.16, ease: 'easeOut' }
        }}
        style={{
          background: `radial-gradient(circle, ${palette.orb2} 0%, rgba(255,255,255,0) 70%)`,
          filter: 'blur(72px)',
          transform: `translate3d(${-pointerOffset.x * 0.65}px, ${pointerOffset.y * 0.65}px, 0)`
        }}
      />

      {/* Center-bottom interactive Gemini-Live glow horizon */}
      <motion.div
        className="absolute bottom-[-90px] left-1/2 -translate-x-1/2 w-[480px] h-[320px] sm:w-[680px] sm:h-[380px] rounded-full"
        animate={{
          scaleX: 1 + clamped * 0.28,
          scaleY: 1 + clamped * 0.34,
          opacity: state === 'listening' || state === 'speaking' ? 0.92 : 0.72
        }}
        transition={{ duration: 0.14, ease: 'easeOut' }}
        style={{
          background: `radial-gradient(ellipse at 50% 60%, ${palette.orb3} 0%, ${palette.orb4} 45%, rgba(255,255,255,0) 74%)`,
          filter: 'blur(62px)'
        }}
      />

      {/* Soft translucent pearl veil for ultra-clean light polish */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.12) 65%, rgba(255,255,255,0.34) 100%)'
        }}
      />
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import yukiLightIdleImg from '../assets/images/yuki_v2_light_idle_1796620198955.jpg';
import yukiRomanticImg from '../assets/images/yuki_v2_romantic_1796620179624.jpg';
import yukiHappyImg from '../assets/images/yuki_v2_happy_1796620179782.jpg';
import yukiSadImg from '../assets/images/yuki_v2_sad_1796620181644.jpg';
import yukiAngryImg from '../assets/images/yuki_v2_angry_1796620182060.jpg';

export type YukiAvatarState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type YukiEmotion = 'calm' | 'romantic' | 'happy' | 'sad' | 'angry';

interface YukiLiveAvatarProps {
  state: YukiAvatarState;
  emotion?: YukiEmotion;
  audioLevel?: number;
  size?: 'live' | 'compact';
  className?: string;
}

const PORTRAIT_MAP: Record<YukiEmotion, string> = {
  calm: yukiLightIdleImg,
  romantic: yukiRomanticImg,
  happy: yukiHappyImg,
  sad: yukiSadImg,
  angry: yukiAngryImg
};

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
  className = ''
}) => {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [isBlinking, setIsBlinking] = useState(false);

  // Natural subtle eye-blink cadence
  useEffect(() => {
    let blinkTimeout: number;
    let openTimeout: number;
    const scheduleBlink = () => {
      const nextDelay = 3400 + Math.random() * 3400;
      blinkTimeout = window.setTimeout(() => {
        setIsBlinking(true);
        openTimeout = window.setTimeout(() => {
          setIsBlinking(false);
          scheduleBlink();
        }, 115);
      }, nextDelay);
    };
    scheduleBlink();
    return () => {
      window.clearTimeout(blinkTimeout);
      window.clearTimeout(openTimeout);
    };
  }, []);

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
        aria-label="Yuki"
        className={`relative w-9 h-9 rounded-full overflow-hidden ring-2 transition-all duration-300 shrink-0 pointer-events-none bg-[#F4F6FA] ${ringCls} ${className}`}
      >
        <img
          src={PORTRAIT_MAP[emotion]}
          alt="Yuki"
          className="w-full h-full object-cover object-top scale-[1.06] transition-opacity duration-300"
          draggable={false}
        />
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

  const emotionLayers: YukiEmotion[] = ['calm', 'romantic', 'happy', 'sad', 'angry'];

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
        {emotionLayers.map((emoKey) => {
          const isVisible = emotion === emoKey;
          return (
            <img
              key={emoKey}
              src={PORTRAIT_MAP[emoKey]}
              alt={isVisible ? 'Yuki' : ''}
              aria-hidden={!isVisible}
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover object-top transition-all duration-350 ease-out"
              style={{
                opacity: isVisible ? 1 : 0,
                transform: isVisible
                  ? `scale(${1.04 + (state === 'speaking' ? clampedAudio * 0.025 : 0)}) translateY(${
                      isBlinking ? 1 : 0
                    }px)`
                  : 'scale(1.07)',
                filter: isBlinking && isVisible ? 'brightness(0.96)' : 'brightness(1)'
              }}
            />
          );
        })}
      </motion.div>
    </div>
  );
};

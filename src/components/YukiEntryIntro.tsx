import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { YUKI_DP_URL } from './YukiLiveAvatar';

interface YukiEntryIntroProps {
  onComplete: () => void;
}

const NAME_LETTERS = ['R', 'u', 'u', 'h', 'h', 'h', 'h', 'i', 'i', 'i', 'i'];

const STAR_SPARKS = [
  { id: 1, x: -78, y: -56, size: 12, delay: 0.22, color: '#38BDF8' },
  { id: 2, x: 84, y: -44, size: 10, delay: 0.32, color: '#F472B6' },
  { id: 3, x: -90, y: 28, size: 8, delay: 0.4, color: '#818CF8' },
  { id: 4, x: 74, y: 46, size: 13, delay: 0.28, color: '#34D399' },
  { id: 5, x: 6, y: -92, size: 9, delay: 0.36, color: '#60A5FA' }
];

export const YukiEntryIntro: React.FC<YukiEntryIntroProps> = ({ onComplete }) => {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const durationMs = prefersReduced ? 520 : 1520;
    const timer = window.setTimeout(onComplete, durationMs);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      role="presentation"
      onClick={onComplete}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{
        opacity: 0,
        scale: 1.035,
        filter: 'blur(8px)',
        transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] }
      }}
      transition={{ duration: 0.24, ease: 'easeOut' }}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#F5F7FA] overflow-hidden select-none cursor-pointer"
    >
      {/* Luminous Soft Pastel Aurora Bloom (Light Solid Mode) */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <motion.div
          initial={{ opacity: 0, scale: 0.55 }}
          animate={{ opacity: [0, 0.72, 0.52], scale: [0.55, 1.08, 1.18] }}
          transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[34rem] h-[34rem] rounded-full blur-[90px]"
          style={{
            background:
              'radial-gradient(circle at 38% 36%, rgba(56,189,248,0.34), rgba(129,140,248,0.24) 45%, rgba(244,114,182,0.18) 72%, rgba(245,247,250,0) 100%)'
          }}
        />
        <motion.div
          initial={{ opacity: 0, x: -40, y: 30, scale: 0.7 }}
          animate={{ opacity: [0, 0.55, 0.35], x: 24, y: -18, scale: 1.15 }}
          transition={{ duration: 1.45, ease: 'easeOut' }}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full blur-[72px]"
          style={{
            background:
              'radial-gradient(circle, rgba(251,113,133,0.24) 0%, rgba(196,181,253,0.16) 55%, transparent 100%)'
          }}
        />
      </div>

      {/* Concentric Expanding Light Rings */}
      <div className="relative flex flex-col items-center justify-center">
        <motion.div
          initial={{ opacity: 0.7, scale: 0.65 }}
          animate={{ opacity: 0, scale: 2.1 }}
          transition={{ duration: 1.15, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="absolute w-36 h-36 rounded-full border border-sky-400/50 pointer-events-none"
        />
        <motion.div
          initial={{ opacity: 0.55, scale: 0.72 }}
          animate={{ opacity: 0, scale: 2.55 }}
          transition={{ duration: 1.3, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="absolute w-36 h-36 rounded-full border border-rose-300/50 pointer-events-none"
        />

        {/* Delicate 4-Point Starlight Glints */}
        {STAR_SPARKS.map((spark) => (
          <motion.svg
            key={spark.id}
            width={spark.size}
            height={spark.size}
            viewBox="0 0 24 24"
            fill="none"
            initial={{ opacity: 0, scale: 0, x: spark.x * 0.55, y: spark.y * 0.55 + 10, rotate: -25 }}
            animate={{
              opacity: [0, 0.95, 0.75, 0],
              scale: [0.2, 1.15, 0.9, 0.4],
              x: spark.x,
              y: spark.y - 10,
              rotate: 20
            }}
            transition={{
              duration: 1.15,
              delay: spark.delay,
              ease: [0.22, 1, 0.36, 1]
            }}
            className="absolute pointer-events-none"
          >
            <path
              d="M12 1.5L14.4 9.6L22.5 12L14.4 14.4L12 22.5L9.6 14.4L1.5 12L9.6 9.6L12 1.5Z"
              fill={spark.color}
            />
          </motion.svg>
        ))}

        {/* Yuki Portrait Medallion */}
        <motion.div
          initial={{ opacity: 0, scale: 0.68, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{
            duration: 0.62,
            delay: 0.06,
            ease: [0.22, 1, 0.36, 1]
          }}
          className="relative p-1.5 rounded-full bg-white shadow-[0_22px_55px_-14px_rgba(37,99,235,0.26)] ring-1 ring-slate-200/90"
        >
          {/* Rotating Soft Gradient Rim */}
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
            className="absolute -inset-[2px] rounded-full opacity-85 pointer-events-none"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(56,189,248,0.85), rgba(129,140,248,0.75), rgba(244,114,182,0.85), rgba(52,211,153,0.7), rgba(56,189,248,0.85))'
            }}
          />
          <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden bg-[#F4F6FA] ring-[3px] ring-white">
            <motion.img
              src={YUKI_DP_URL}
              alt="Ruuhhhhiiii"
              draggable={false}
              initial={{ scale: 1.12 }}
              animate={{ scale: 1.02 }}
              transition={{ duration: 1.25, ease: [0.22, 1, 0.36, 1] }}
              className="w-full h-full object-cover object-[50%_24%]"
            />
          </div>
        </motion.div>

        {/* Staggered Name Reveal */}
        <div className="mt-6 flex items-center justify-center gap-0.5 overflow-hidden px-3">
          {NAME_LETTERS.map((char, idx) => (
            <motion.span
              key={`${char}-${idx}`}
              initial={{ opacity: 0, y: 20, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{
                duration: 0.44,
                delay: 0.24 + idx * 0.04,
                ease: [0.22, 1, 0.36, 1]
              }}
              className="text-[30px] sm:text-[40px] font-semibold tracking-tight text-slate-900 leading-none"
            >
              {char}
            </motion.span>
          ))}
        </div>

        {/* Soft Shimmer Divider + Gentle Subtitle */}
        <motion.div
          initial={{ scaleX: 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{ duration: 0.55, delay: 0.54, ease: [0.22, 1, 0.36, 1] }}
          className="mt-3 h-[2px] w-16 rounded-full origin-center"
          style={{
            background: 'linear-gradient(90deg, #38BDF8, #818CF8, #F472B6)'
          }}
        />

        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.62, ease: [0.22, 1, 0.36, 1] }}
          className="mt-2.5 text-[13px] font-medium tracking-wide text-slate-500"
        >
          Always here with you
        </motion.p>
      </div>
    </motion.div>
  );
};

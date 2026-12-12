import React, { useEffect, useState } from 'react';
import { useStudy } from '../context/StudyContext';

const ANONYMOUS_LIGHT_COLORS = [
  'text-red-600',
  'text-emerald-600',
  'text-orange-500',
  'text-blue-600'
] as const;

const ANONYMOUS_DARK_COLORS = [
  'text-red-400',
  'text-emerald-400',
  'text-orange-400',
  'text-blue-400'
] as const;

const GlowingPinkHeart: React.FC = () => (
  <span
    aria-label="pink heart"
    className="inline-flex items-center justify-center align-middle ml-1 -mt-0.5"
  >
    <svg
      viewBox="0 0 24 24"
      className="w-3.5 h-3.5 text-pink-500 drop-shadow-[0_0_6px_rgba(236,72,153,0.9)] drop-shadow-[0_0_14px_rgba(244,114,182,0.65)]"
      fill="url(#ruhiPinkHeartGrad)"
    >
      <defs>
        <linearGradient id="ruhiPinkHeartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FF85C0" />
          <stop offset="50%" stopColor="#F43F8E" />
          <stop offset="100%" stopColor="#EC4899" />
        </linearGradient>
      </defs>
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  </span>
);

export const Footer: React.FC = () => {
  const { uiMode } = useStudy();
  const isDarkCanvas = uiMode === 'old' || uiMode === 'sudharshan';
  const [colorIndex, setColorIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setColorIndex((prev) => (prev + 1) % 4);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const anonymousColorClass = isDarkCanvas
    ? ANONYMOUS_DARK_COLORS[colorIndex]
    : ANONYMOUS_LIGHT_COLORS[colorIndex];

  const primaryText = isDarkCanvas ? 'text-zinc-300/90' : 'text-[#4B5568]';
  const secondaryText = isDarkCanvas ? 'text-zinc-400/80' : 'text-[#6B7488]';
  const subtleText = isDarkCanvas ? 'text-zinc-500/85' : 'text-[#818A9E]';
  const ruhiHighlight = isDarkCanvas
    ? 'text-pink-300 font-semibold drop-shadow-[0_0_10px_rgba(244,114,182,0.55)]'
    : 'text-pink-600 font-semibold drop-shadow-[0_0_10px_rgba(244,114,182,0.4)]';
  const copyrightTone =
    uiMode === 'old'
      ? 'text-emerald-400/90 drop-shadow-[0_0_10px_rgba(16,185,129,0.3)]'
      : uiMode === 'sudharshan'
        ? 'text-amber-400/90'
        : 'text-[#1A73E8]';

  return (
    <footer
      style={{
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2.75rem)',
        paddingLeft: 'max(1.25rem, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(1.25rem, env(safe-area-inset-right, 0px))'
      }}
      className="relative z-10 w-full mt-12 sm:mt-16 pt-6 px-4 text-center bg-transparent select-none pointer-events-auto"
    >
      <div className="max-w-4xl mx-auto flex flex-col items-center justify-center gap-2 leading-relaxed">
        <p className={`text-xs sm:text-[13px] font-medium tracking-wide ${primaryText}`}>
          All rights reserved · Designed and Developed by{' '}
          <span className={`font-bold transition-colors duration-300 ${anonymousColorClass}`}>
            Anonymous
          </span>{' '}
          and{' '}
          <span className="inline-flex items-center whitespace-nowrap">
            <span className={ruhiHighlight}>ruuhhhiii</span>
            <GlowingPinkHeart />
          </span>
        </p>

        <p className={`hidden lg:block text-xs font-normal tracking-wide ${secondaryText}`}>
          Engineered with React, TypeScript, Tailwind CSS &amp; Vite · Powered by Node.js, Express &amp; Edge Cloud Delivery
        </p>

        <p className={`hidden lg:block text-[11.5px] font-normal tracking-wide ${subtleText}`}>
          Handcrafted for Class 10th Board Learners · Notes, Video Lectures, DPPs &amp; Chapter Practice · Independent Student Education Project · 100% Free Open Access
        </p>

        <p className={`text-[11px] font-bold tracking-wider pt-0.5 ${copyrightTone}`}>
          Copyright © 2026 Study Alpha Pro
          <span className="hidden lg:inline"> · Crafted with Dedication in India</span>
        </p>
      </div>
    </footer>
  );
};

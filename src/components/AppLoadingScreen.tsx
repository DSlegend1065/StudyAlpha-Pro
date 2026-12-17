import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';

interface AppLoadingScreenProps {
  onComplete: () => void;
  onSkip: () => void;
  isReady?: boolean;
}

const SMOOTH_EASE = [0.16, 1, 0.3, 1] as const;

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({
  onComplete,
  onSkip,
  isReady = true
}) => {
  const { uiMode } = useStudy();
  const isGriffinOs = uiMode === 'old';
  const [minDelayDone, setMinDelayDone] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);
  const completedRef = useRef(false);
  const skipTimerRef = useRef<number | null>(null);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onSkipRef = useRef(onSkip);
  onSkipRef.current = onSkip;

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const minTimer = window.setTimeout(() => setMinDelayDone(true), 680);

    return () => {
      window.clearTimeout(minTimer);
      if (skipTimerRef.current !== null) {
        window.clearTimeout(skipTimerRef.current);
        skipTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!minDelayDone || !isReady || completedRef.current) return;
    setIsDismissing(true);
    emitCrispBlurTransition('home');
    const doneTimer = window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    }, 340);

    return () => window.clearTimeout(doneTimer);
  }, [minDelayDone, isReady]);

  const handleInstantEnter = () => {
    if (!isReady || completedRef.current) return;
    try {
      triggerHaptic('light', true);
    } catch {}
    setIsDismissing(true);
    emitCrispBlurTransition('home');
    if (skipTimerRef.current !== null) window.clearTimeout(skipTimerRef.current);
    skipTimerRef.current = window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onSkipRef.current();
    }, 180);
  };

  const splashContent = (
    <motion.div
      onClick={handleInstantEnter}
      initial={{ opacity: 1 }}
      animate={{
        opacity: isDismissing ? 0 : 1,
        filter: isDismissing ? 'blur(26px)' : 'blur(0px)'
      }}
      transition={{ duration: 0.34, ease: SMOOTH_EASE }}
      style={{
        backdropFilter: 'blur(42px) saturate(180%)',
        WebkitBackdropFilter: 'blur(42px) saturate(180%)',
        pointerEvents: isDismissing ? 'none' : 'auto'
      }}
      className={`sapro-intro-backdrop fixed inset-0 z-[2147483646] flex flex-col items-center justify-center p-6 select-none cursor-pointer overflow-hidden ${
        isGriffinOs
          ? 'bg-[#020504]/58 text-white'
          : 'bg-[#E5F1FC]/56 text-slate-900'
      }`}
    >
      {/* Subtle Ambient Mist */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[60vmax] h-[60vmax] rounded-full blur-[96px] opacity-90"
          style={{
            background: isGriffinOs
              ? 'radial-gradient(closest-side at 50% 50%, rgba(16, 185, 129, 0.34) 0%, rgba(5, 150, 105, 0.1) 55%, rgba(2, 5, 4, 0) 100%)'
              : 'radial-gradient(closest-side at 50% 50%, rgba(56, 189, 248, 0.38) 0%, rgba(99, 102, 241, 0.16) 52%, rgba(229, 241, 252, 0) 100%)'
          }}
        />
      </div>

      {/* Minimal Stylish Blurred Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, filter: 'blur(16px)', y: 12 }}
        animate={{
          opacity: isDismissing ? 0 : 1,
          scale: isDismissing ? 1.03 : 1,
          filter: isDismissing ? 'blur(14px)' : 'blur(0px)',
          y: isDismissing ? -6 : 0
        }}
        transition={{ duration: 0.42, ease: SMOOTH_EASE }}
        className={`sapro-intro-glass relative z-10 flex flex-col items-center justify-center text-center space-y-5 max-w-xs w-full rounded-[32px] px-7 py-9 backdrop-blur-3xl backdrop-saturate-150 ${
          isGriffinOs
            ? 'bg-[#09120f]/64 border border-emerald-500/26 shadow-[0_26px_68px_rgba(0,0,0,0.68)]'
            : 'bg-white/60 border border-white/88 shadow-[0_26px_68px_-14px_rgba(14,165,233,0.26)]'
        }`}
      >
        <div className="relative">
          <div
            className={`absolute -inset-3 rounded-full blur-2xl pointer-events-none ${
              isGriffinOs ? 'bg-emerald-500/30' : 'bg-sky-400/28'
            }`}
          />
          <div
            className={`relative w-20 h-20 rounded-[24px] overflow-hidden p-1.5 backdrop-blur-xl ${
              isGriffinOs
                ? 'bg-[#090F0D]/85 border border-emerald-500/40 shadow-[0_14px_38px_rgba(16,185,129,0.28)]'
                : 'bg-white/90 border border-white shadow-[0_16px_40px_-8px_rgba(14,165,233,0.3)]'
            }`}
          >
            <ProgressiveFolderImage
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha pro"
              priority="high"
              wrapperClassName="w-full h-full rounded-[18px] overflow-hidden"
              className="w-full h-full object-cover rounded-[18px]"
            />
          </div>
        </div>

        <div className="space-y-1">
          <h1
            className={`text-2xl font-extrabold tracking-tight ${
              isGriffinOs ? 'text-white' : 'text-slate-900'
            }`}
          >
            Study Alpha{' '}
            <span className={isGriffinOs ? 'text-emerald-400' : 'text-blue-600'}>pro</span>
          </h1>
          <p className={`text-xs font-medium ${isGriffinOs ? 'text-zinc-400' : 'text-slate-500'}`}>
            Study is the key to success
          </p>
        </div>

        <div
          className={`w-36 h-1 rounded-full overflow-hidden ${
            isGriffinOs ? 'bg-white/10' : 'bg-slate-900/10'
          }`}
        >
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '0%' }}
            transition={{ duration: 0.62, ease: SMOOTH_EASE }}
            className={`h-full w-full rounded-full ${
              isGriffinOs
                ? 'bg-gradient-to-r from-emerald-400 to-teal-400 shadow-[0_0_12px_rgba(16,185,129,0.65)]'
                : 'bg-gradient-to-r from-sky-500 to-blue-600'
            }`}
          />
        </div>
      </motion.div>
    </motion.div>
  );

  return typeof document !== 'undefined' ? createPortal(splashContent, document.body) : splashContent;
};

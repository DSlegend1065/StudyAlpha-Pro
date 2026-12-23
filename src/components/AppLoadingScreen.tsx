import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition, useMotionBlur } from '../context/MotionBlurContext';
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
  const { isLowEndDevice } = useMotionBlur();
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
    }, isLowEndDevice ? 180 : 340);

    return () => window.clearTimeout(doneTimer);
  }, [minDelayDone, isReady, isLowEndDevice]);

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
    }, 150);
  };

  const splashContent = (
    <motion.div
      onClick={handleInstantEnter}
      initial={{ opacity: 1 }}
      animate={
        isLowEndDevice
          ? { opacity: isDismissing ? 0 : 1 }
          : { opacity: isDismissing ? 0 : 1, filter: isDismissing ? 'blur(26px)' : 'blur(0px)' }
      }
      transition={{ duration: isLowEndDevice ? 0.18 : 0.34, ease: SMOOTH_EASE }}
      style={
        isLowEndDevice
          ? { pointerEvents: isDismissing ? 'none' : 'auto' }
          : {
              WebkitBackdropFilter: 'blur(42px) saturate(180%)',
              backdropFilter: 'blur(42px) saturate(180%)',
              pointerEvents: isDismissing ? 'none' : 'auto'
            }
      }
      className={`sapro-intro-backdrop fixed inset-0 z-[2147483646] flex flex-col items-center justify-center p-6 select-none cursor-pointer overflow-hidden ${
        isGriffinOs
          ? isLowEndDevice
            ? 'bg-[#0B0F17]/96 text-white'
            : 'bg-[#0B0F17]/74 text-white'
          : isLowEndDevice
          ? 'bg-[#EEF4FA]/96 text-slate-900'
          : 'bg-[#E5F1FC]/56 text-slate-900'
      }`}
    >
      {/* Subtle Ambient Mist */}
      {!isLowEndDevice && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
          <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[60vmax] h-[60vmax] rounded-full blur-[96px] opacity-90"
            style={{
              background: isGriffinOs
                ? 'radial-gradient(closest-side at 50% 50%, rgba(56, 189, 248, 0.34) 0%, rgba(99, 102, 241, 0.14) 54%, rgba(11, 15, 23, 0) 100%)'
                : 'radial-gradient(closest-side at 50% 50%, rgba(56, 189, 248, 0.38) 0%, rgba(99, 102, 241, 0.16) 52%, rgba(229, 241, 252, 0) 100%)'
            }}
          />
        </div>
      )}

      {/* Minimal Clean Card */}
      <motion.div
        initial={isLowEndDevice ? { opacity: 0, scale: 0.96, y: 8 } : { opacity: 0, scale: 0.94, filter: 'blur(16px)', y: 12 }}
        animate={
          isLowEndDevice
            ? { opacity: isDismissing ? 0 : 1, scale: 1, y: 0 }
            : {
                opacity: isDismissing ? 0 : 1,
                scale: isDismissing ? 1.03 : 1,
                filter: isDismissing ? 'blur(14px)' : 'blur(0px)',
                y: isDismissing ? -6 : 0
              }
        }
        transition={{ duration: isLowEndDevice ? 0.2 : 0.42, ease: SMOOTH_EASE }}
        className={`sapro-intro-glass relative z-10 flex flex-col items-center justify-center text-center space-y-5 max-w-xs w-full rounded-[32px] px-7 py-9 ${
          isLowEndDevice ? '' : 'backdrop-blur-3xl backdrop-saturate-150'
        } ${
          isGriffinOs
            ? 'bg-[#121927]/90 border border-sky-400/24 shadow-[0_26px_68px_rgba(0,0,0,0.68)]'
            : 'bg-white/60 border border-white/88 shadow-[0_26px_68px_-14px_rgba(14,165,233,0.26)]'
        }`}
      >
        <div className="relative">
          {!isLowEndDevice && (
            <div className="absolute -inset-3 rounded-full blur-2xl pointer-events-none bg-sky-400/28" />
          )}
          <div
            className={`relative w-20 h-20 rounded-[24px] overflow-hidden p-1.5 ${
              isLowEndDevice ? '' : 'backdrop-blur-xl'
            } ${
              isGriffinOs
                ? 'bg-[#0F1623]/92 border border-sky-400/35 shadow-[0_14px_38px_rgba(56,189,248,0.22)]'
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
            <span className={isGriffinOs ? 'text-sky-400' : 'text-blue-600'}>pro</span>
          </h1>
          <p className={`text-xs font-medium ${isGriffinOs ? 'text-slate-400' : 'text-slate-500'}`}>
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
                ? 'bg-gradient-to-r from-sky-400 to-blue-500 shadow-[0_0_12px_rgba(56,189,248,0.55)]'
                : 'bg-gradient-to-r from-sky-500 to-blue-600'
            }`}
          />
        </div>
      </motion.div>
    </motion.div>
  );

  return typeof document !== 'undefined' ? createPortal(splashContent, document.body) : splashContent;
};

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';

interface AppLoadingScreenProps {
  onComplete: () => void;
  onSkip: () => void;
  isReady?: boolean;
}

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({
  onComplete,
  onSkip,
  isReady = true
}) => {
  const { uiMode } = useStudy();
  const isVaromUi = uiMode === 'sudharshan';
  const isGriffinOs = uiMode === 'old';
  const [progress, setProgress] = useState(32);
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
    const p1 = window.setTimeout(() => setProgress(78), 140);
    const p2 = window.setTimeout(() => setProgress(100), 320);
    const minTimer = window.setTimeout(() => setMinDelayDone(true), 420);

    return () => {
      window.clearTimeout(p1);
      window.clearTimeout(p2);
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
    const doneTimer = window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    }, 150);

    return () => window.clearTimeout(doneTimer);
  }, [minDelayDone, isReady]);

  const handleInstantEnter = () => {
    if (!isReady || completedRef.current) return;
    try {
      triggerHaptic('light', true);
    } catch {}
    setIsDismissing(true);
    if (skipTimerRef.current !== null) window.clearTimeout(skipTimerRef.current);
    skipTimerRef.current = window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onSkipRef.current();
    }, 80);
  };

  const outerContainerStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 2147483647,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    boxSizing: 'border-box',
    overflow: 'hidden',
    backgroundColor: isGriffinOs ? '#020504' : isVaromUi ? '#050507' : '#ECF4FC',
    color: isGriffinOs || isVaromUi ? '#FAFAFA' : '#14171F',
    opacity: isDismissing ? 0 : 1,
    transition: 'opacity 0.14s cubic-bezier(0.2, 0, 0, 1)',
    pointerEvents: isDismissing ? 'none' : 'auto'
  };

  const spinnerColorClass = isGriffinOs
    ? 'border-emerald-400 border-t-transparent'
    : isVaromUi
    ? 'border-amber-400 border-t-transparent'
    : 'border-sky-600 border-t-transparent';

  const splashContent = (
    <div
      onClick={handleInstantEnter}
      style={outerContainerStyle}
      className="select-none cursor-pointer"
    >
      <div className="flex flex-col items-center justify-center text-center space-y-5 max-w-xs w-full">
        <div
          className={`w-16 h-16 rounded-2xl overflow-hidden p-1 ${
            isGriffinOs
              ? 'bg-[#090F0D] border border-emerald-500/35'
              : isVaromUi
              ? 'bg-[#0E1015] border border-amber-500/30'
              : 'bg-white border border-slate-200/90 shadow-sm'
          }`}
        >
          <ProgressiveFolderImage
            src="/a_polished_high_contrast_futuristic_neon_gaming.png"
            alt="Study Alpha pro"
            priority="high"
            wrapperClassName="w-full h-full rounded-xl overflow-hidden"
            className="w-full h-full object-cover rounded-xl"
          />
        </div>

        <div className="space-y-1.5 w-full">
          <h1
            className={`text-xl font-extrabold tracking-tight ${
              isGriffinOs || isVaromUi ? 'text-white' : 'text-[#14171F]'
            }`}
          >
            Study Alpha{' '}
            <span
              className={
                isGriffinOs
                  ? 'text-emerald-400'
                  : isVaromUi
                  ? 'text-amber-400'
                  : 'text-[#1A73E8]'
              }
            >
              pro
            </span>
          </h1>
          <div className="flex items-center justify-center gap-2 pt-0.5">
            <span
              className={`inline-block w-3.5 h-3.5 rounded-full border-2 animate-spin ${spinnerColorClass}`}
            />
            <span
              className={`text-xs font-medium ${
                isGriffinOs || isVaromUi ? 'text-zinc-400' : 'text-slate-500'
              }`}
            >
              Loading...
            </span>
          </div>
        </div>

        <div
          className={`w-40 mx-auto h-1 rounded-full overflow-hidden ${
            isGriffinOs || isVaromUi ? 'bg-white/10' : 'bg-slate-200/90'
          }`}
        >
          <div
            style={{
              width: `${progress}%`,
              transition: 'width 0.18s cubic-bezier(0.2, 0, 0, 1)'
            }}
            className={`h-full rounded-full ${
              isGriffinOs
                ? 'bg-emerald-400'
                : isVaromUi
                ? 'bg-amber-400'
                : 'bg-[#1A73E8]'
            }`}
          />
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(splashContent, document.body) : splashContent;
};

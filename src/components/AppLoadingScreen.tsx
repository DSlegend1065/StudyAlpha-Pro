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

const ORBIT_MINI_CIRCLES_VAROM = [
  { color: '#FBBF24', glow: 'rgba(251, 191, 36, 0.75)', angleDeg: 0, delay: '0s' },
  { color: '#F59E0B', glow: 'rgba(245, 158, 11, 0.70)', angleDeg: 60, delay: '0.25s' },
  { color: '#FDE68A', glow: 'rgba(253, 230, 138, 0.65)', angleDeg: 120, delay: '0.5s' },
  { color: '#D97706', glow: 'rgba(217, 119, 6, 0.70)', angleDeg: 180, delay: '0.75s' },
  { color: '#FBBF24', glow: 'rgba(251, 191, 36, 0.75)', angleDeg: 240, delay: '1s' },
  { color: '#F59E0B', glow: 'rgba(245, 158, 11, 0.70)', angleDeg: 300, delay: '1.25s' }
];

const ORBIT_MINI_CIRCLES_CLEAN = [
  { color: '#0EA5E9', glow: 'rgba(14, 165, 233, 0.65)', angleDeg: 0, delay: '0s' },
  { color: '#2563EB', glow: 'rgba(37, 99, 235, 0.60)', angleDeg: 60, delay: '0.25s' },
  { color: '#38BDF8', glow: 'rgba(56, 189, 248, 0.60)', angleDeg: 120, delay: '0.5s' },
  { color: '#6366F1', glow: 'rgba(99, 102, 241, 0.60)', angleDeg: 180, delay: '0.75s' },
  { color: '#0EA5E9', glow: 'rgba(14, 165, 233, 0.65)', angleDeg: 240, delay: '1s' },
  { color: '#2563EB', glow: 'rgba(37, 99, 235, 0.60)', angleDeg: 300, delay: '1.25s' }
];

const ORBIT_MINI_CIRCLES_GRIFFIN = [
  { color: '#10B981', glow: 'rgba(16, 185, 129, 0.75)', angleDeg: 0, delay: '0s' },
  { color: '#34D399', glow: 'rgba(52, 211, 153, 0.70)', angleDeg: 60, delay: '0.25s' },
  { color: '#059669', glow: 'rgba(5, 150, 105, 0.65)', angleDeg: 120, delay: '0.5s' },
  { color: '#6EE7B7', glow: 'rgba(110, 231, 183, 0.70)', angleDeg: 180, delay: '0.75s' },
  { color: '#10B981', glow: 'rgba(16, 185, 129, 0.75)', angleDeg: 240, delay: '1s' },
  { color: '#34D399', glow: 'rgba(52, 211, 153, 0.70)', angleDeg: 300, delay: '1.25s' }
];

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({
  onComplete,
  onSkip,
  isReady = true
}) => {
  const { uiMode } = useStudy();
  const isVaromUi = uiMode === 'sudharshan';
  const isGriffinOs = uiMode === 'old';
  const [isVisible, setIsVisible] = useState(false);
  const [progress, setProgress] = useState(18);
  const [minDelayDone, setMinDelayDone] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);
  const completedRef = useRef(false);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onSkipRef = useRef(onSkip);
  onSkipRef.current = onSkip;

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const enterTimer = window.setTimeout(() => setIsVisible(true), 20);
    const p1 = window.setTimeout(() => setProgress(68), 350);
    const p2 = window.setTimeout(() => setProgress(100), 820);
    const minTimer = window.setTimeout(() => setMinDelayDone(true), 1150);

    return () => {
      window.clearTimeout(enterTimer);
      window.clearTimeout(p1);
      window.clearTimeout(p2);
      window.clearTimeout(minTimer);
    };
  }, []);

  useEffect(() => {
    if (!minDelayDone || !isReady || completedRef.current) return;
    setIsDismissing(true);
    const doneTimer = window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
      onSkipRef.current();
    }, 260);

    return () => window.clearTimeout(doneTimer);
  }, [minDelayDone, isReady]);

  const handleInstantEnter = () => {
    if (!isReady || completedRef.current) return;
    try {
      triggerHaptic('light', true);
    } catch {}
    setIsDismissing(true);
    window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
      onSkipRef.current();
    }, 120);
  };

  const orbitDots = isGriffinOs
    ? ORBIT_MINI_CIRCLES_GRIFFIN
    : isVaromUi
    ? ORBIT_MINI_CIRCLES_VAROM
    : ORBIT_MINI_CIRCLES_CLEAN;

  const outerContainerStyle: React.CSSProperties = {
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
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
    opacity: isDismissing ? 0 : isVisible ? 1 : 0,
    transition: 'opacity 0.26s cubic-bezier(0.22, 1, 0.36, 1)',
    pointerEvents: isDismissing ? 'none' : 'auto'
  };

  const innerAnimStyle: React.CSSProperties = {
    transform: isDismissing ? 'scale(1.04)' : isVisible ? 'scale(1)' : 'scale(0.92)',
    transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)'
  };

  const splashContent = (
    <div
      onClick={handleInstantEnter}
      style={outerContainerStyle}
      className="select-none cursor-pointer"
    >
      <div
        style={innerAnimStyle}
        className="flex flex-col items-center justify-center text-center space-y-6 max-w-xs w-full"
      >
        {/* Multi-Colored Rotating Mini Circles Orbit + Glowing Logo */}
        <div className="relative flex items-center justify-center w-36 h-36">
          <div className="absolute inset-0 animate-varom-orbit">
            {orbitDots.map((dot) => (
              <div
                key={dot.angleDeg}
                style={{
                  position: 'absolute',
                  inset: 0,
                  transform: `rotate(${dot.angleDeg}deg)`
                }}
              >
                <span
                  className="block mx-auto w-3 h-3 rounded-full animate-varom-dot"
                  style={{
                    backgroundColor: dot.color,
                    boxShadow: `0 0 14px ${dot.glow}`,
                    animationDelay: dot.delay
                  }}
                />
              </div>
            ))}
          </div>

          <div
            className={`relative z-10 w-20 h-20 rounded-[22px] overflow-hidden p-1.5 ${
              isGriffinOs
                ? 'bg-[#090F0D] border border-emerald-500/50 shadow-[0_0_28px_rgba(16,185,129,0.28)]'
                : isVaromUi
                ? 'bg-[#0E1015] border border-amber-500/45 shadow-[0_0_28px_rgba(245,158,11,0.28)]'
                : 'bg-white border border-sky-500/25 shadow-[0_14px_32px_rgba(26,115,232,0.18)]'
            }`}
          >
            <ProgressiveFolderImage
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha pro"
              priority="high"
              wrapperClassName="w-full h-full rounded-2xl overflow-hidden"
              className="w-full h-full object-cover rounded-2xl"
            />
          </div>
        </div>

        <div className="space-y-2 w-full">
          <h1
            className={`text-2xl font-extrabold tracking-tight ${
              isGriffinOs || isVaromUi ? 'text-white' : 'text-[#14171F]'
            }`}
          >
            Study Alpha{' '}
            <span
              className={
                isGriffinOs
                  ? 'bg-gradient-to-r from-emerald-300 to-emerald-500 bg-clip-text text-transparent'
                  : isVaromUi
                  ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 bg-clip-text text-transparent'
                  : 'bg-gradient-to-r from-sky-500 to-blue-600 bg-clip-text text-transparent'
              }
            >
              pro
            </span>
          </h1>
          <p
            className={`text-xs font-semibold ${
              isGriffinOs
                ? 'text-emerald-400/90'
                : isVaromUi
                ? 'text-amber-400/90'
                : 'text-[#1A73E8]'
            }`}
          >
            Study is the Key to success.
          </p>

          <div
            className={`w-48 mx-auto h-1.5 rounded-full overflow-hidden mt-3 ${
              isGriffinOs || isVaromUi ? 'bg-white/10' : 'bg-slate-200'
            }`}
          >
            <div
              style={{
                width: `${progress}%`,
                transition: 'width 0.4s cubic-bezier(0.22, 1, 0.36, 1)'
              }}
              className={`h-full rounded-full ${
                isGriffinOs
                  ? 'bg-gradient-to-r from-emerald-400 to-teal-500'
                  : isVaromUi
                  ? 'bg-gradient-to-r from-amber-400 to-yellow-500'
                  : 'bg-gradient-to-r from-sky-500 to-blue-600'
              }`}
            />
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(splashContent, document.body) : splashContent;
};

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

const ORBIT_MINI_CIRCLES = [
  { color: '#38BDF8', glow: 'rgba(56, 189, 248, 0.55)', angleDeg: 0, delay: '0s' },
  { color: '#34D399', glow: 'rgba(52, 211, 153, 0.55)', angleDeg: 60, delay: '0.25s' },
  { color: '#FBBF24', glow: 'rgba(251, 191, 36, 0.55)', angleDeg: 120, delay: '0.5s' },
  { color: '#FB7185', glow: 'rgba(251, 113, 133, 0.55)', angleDeg: 180, delay: '0.75s' },
  { color: '#A78BFA', glow: 'rgba(167, 139, 250, 0.55)', angleDeg: 240, delay: '1s' },
  { color: '#22D3EE', glow: 'rgba(34, 211, 238, 0.55)', angleDeg: 300, delay: '1.25s' }
];

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({
  onComplete,
  onSkip,
  isReady = true
}) => {
  const { theme, uiMode } = useStudy();
  const [isVisible, setIsVisible] = useState(false);
  const [minDelayDone, setMinDelayDone] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);
  const completedRef = useRef(false);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onSkipRef = useRef(onSkip);
  onSkipRef.current = onSkip;

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const enterTimer = window.setTimeout(() => setIsVisible(true), 10);
    const minTimer = window.setTimeout(() => setMinDelayDone(true), 90);

    return () => {
      window.clearTimeout(enterTimer);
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
    }, 120);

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
    }, 80);
  };

  if (uiMode === 'old') {
    const oldSplash = (
      <div
        onClick={handleInstantEnter}
        className="fixed inset-0 z-[2147483647] flex items-center justify-center p-6 bg-black text-slate-100 font-sans select-none cursor-pointer"
      >
        <div className="rounded-2xl border border-blue-900/60 bg-[#080D15] px-7 py-6 text-center space-y-2 max-w-sm w-full">
          <div className="text-lg font-extrabold tracking-tight text-white">
            Study Alpha <span className="text-emerald-400">pro</span>
          </div>
          <div className="text-xs font-medium text-blue-400">Opening workspace...</div>
        </div>
      </div>
    );
    return typeof document !== 'undefined' ? createPortal(oldSplash, document.body) : oldSplash;
  }

  const isDark = theme === 'dark' || theme === 'amoled';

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
    backgroundColor: isDark ? '#0D1017' : '#F6F7FA',
    color: isDark ? '#F2F4F8' : '#14171F',
    opacity: isDismissing ? 0 : isVisible ? 1 : 0,
    transition: 'opacity 0.14s cubic-bezier(0.22, 1, 0.36, 1)',
    pointerEvents: isDismissing ? 'none' : 'auto'
  };

  const innerAnimStyle: React.CSSProperties = {
    transform: isDismissing ? 'scale(1.02)' : isVisible ? 'scale(1)' : 'scale(0.98)',
    transition: 'transform 0.14s cubic-bezier(0.22, 1, 0.36, 1)'
  };

  const splashContent = (
    <div
      onClick={handleInstantEnter}
      style={outerContainerStyle}
      className="select-none cursor-pointer"
    >
      <div
        style={innerAnimStyle}
        className="flex flex-col items-center justify-center text-center space-y-6"
      >
        {/* Unique & Simple Multi-Colored Rotating Mini Circles Orbit */}
        <div className="relative flex items-center justify-center w-28 h-28">
          <div className="absolute inset-0 animate-varom-orbit">
            {ORBIT_MINI_CIRCLES.map((dot) => (
              <div
                key={dot.angleDeg}
                style={{
                  position: 'absolute',
                  inset: 0,
                  transform: `rotate(${dot.angleDeg}deg)`
                }}
              >
                <span
                  className="block mx-auto w-2.5 h-2.5 rounded-full animate-varom-dot"
                  style={{
                    backgroundColor: dot.color,
                    boxShadow: `0 0 12px ${dot.glow}`,
                    animationDelay: dot.delay
                  }}
                />
              </div>
            ))}
          </div>

          <div className="relative z-10 w-14 h-14 rounded-2xl overflow-hidden liquid-acrylic-card p-1 shadow-lg">
            <ProgressiveFolderImage
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha pro"
              priority="high"
              wrapperClassName="w-full h-full rounded-xl overflow-hidden"
              className="w-full h-full object-cover rounded-xl"
            />
          </div>
        </div>

        <h1
          className={`text-lg font-bold tracking-tight ${
            isDark ? 'text-[#F2F4F8]' : 'text-[#14171F]'
          }`}
        >
          Study{' '}
          <span className={isDark ? 'text-sky-400' : 'text-sky-600'}>Alpha</span>{' '}
          <span className={isDark ? 'text-amber-400' : 'text-amber-600'}>pro</span>
        </h1>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(splashContent, document.body) : splashContent;
};

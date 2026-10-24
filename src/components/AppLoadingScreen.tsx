import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { triggerHaptic } from '../utils/soundAndHaptics';

interface AppLoadingScreenProps {
  onComplete: () => void;
  onSkip: () => void;
}

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({ onComplete, onSkip }) => {
  const [progress, setProgress] = useState(0);
  const [isDismissing, setIsDismissing] = useState(false);
  const [rotation, setRotation] = useState(0);
  const animRef = useRef<number | null>(null);

  useEffect(() => {
    // Lock body overflow & force scroll to top on splash screen open
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

    const savedBodyOverflow = document.body.style.overflow;
    const savedBodyHeight = document.body.style.height;
    const savedDocOverflow = document.documentElement.style.overflow;
    const savedDocHeight = document.documentElement.style.height;

    document.body.style.overflow = 'hidden';
    document.body.style.height = '100dvh';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.height = '100dvh';

    const startTime = performance.now();
    const duration = 400; // Fast 400ms loading for zero-lag instant entry

    const update = (now: number) => {
      const elapsed = now - startTime;
      const current = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(current);
      setRotation((r) => (r + 8) % 360);

      if (current >= 100) {
        setIsDismissing(true);
        const timer = setTimeout(() => {
          onComplete();
          onSkip();
        }, 150);
        return () => clearTimeout(timer);
      } else {
        animRef.current = requestAnimationFrame(update);
      }
    };

    animRef.current = requestAnimationFrame(update);

    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      document.body.style.overflow = savedBodyOverflow;
      document.body.style.height = savedBodyHeight;
      document.documentElement.style.overflow = savedDocOverflow;
      document.documentElement.style.height = savedDocHeight;
    };
  }, [onComplete, onSkip]);

  const handleInstantEnter = () => {
    try {
      triggerHaptic('light', true);
    } catch {}
    setIsDismissing(true);
    onComplete();
    onSkip();
  };

  const outerContainerStyle: React.CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100vw',
    height: '100dvh',
    minHeight: '-webkit-fill-available',
    zIndex: 2147483647,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    margin: 0,
    padding: '24px',
    boxSizing: 'border-box',
    overflow: 'hidden',
    backgroundColor: '#040814',
    backgroundImage: 'radial-gradient(circle at 50% 50%, rgba(0, 242, 254, 0.18) 0%, rgba(4, 8, 20, 0.98) 70%)',
    opacity: isDismissing ? 0 : 1,
    transition: 'opacity 0.2s ease-out',
    pointerEvents: isDismissing ? 'none' : 'auto',
  };

  const innerWrapperStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    width: '100%',
    maxWidth: '340px',
    margin: 'auto',
    transform: 'translate3d(0, 0, 0)',
  };

  const splashContent = (
    <div
      onClick={handleInstantEnter}
      style={outerContainerStyle}
      className="select-none font-bold cursor-pointer"
    >
      <div style={innerWrapperStyle} className="space-y-5">
        {/* Rotating Spinner */}
        <div className="relative flex items-center justify-center">
          <div
            className="w-20 h-20 rounded-full border-3 border-transparent border-t-cyan-400 border-r-blue-500 shadow-sm"
            style={{ transform: `rotate(${rotation}deg)` }}
          />
          <div className="absolute w-14 h-14 rounded-full overflow-hidden bg-black p-0.5 border border-white/20">
            <img
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha Pro"
              loading="eager"
              decoding="async"
              className="w-full h-full object-cover rounded-full"
            />
          </div>
        </div>

        {/* Title */}
        <div className="space-y-1">
          <h1 className="text-lg font-black tracking-wider text-white uppercase font-sans">
            STUDY ALPHA <span className="text-cyan-400">PRO</span>
          </h1>
          <p className="text-xs font-mono font-bold text-cyan-400 tracking-wider">
            {progress}%
          </p>
        </div>

        {/* Progress Bar */}
        <div className="w-40 h-1 bg-slate-900 rounded-full overflow-hidden border border-white/10">
          <div
            className="h-full bg-cyan-400 rounded-full transition-all duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(splashContent, document.body) : splashContent;
};

import React, { useState, useEffect, useRef } from 'react';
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

  return (
    <div
      onClick={handleInstantEnter}
      className={`fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-[#050811] select-none font-bold transition-opacity duration-200 cursor-pointer ${
        isDismissing ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="relative z-10 flex flex-col items-center justify-center p-6 space-y-5 text-center">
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
};

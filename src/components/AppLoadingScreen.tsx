import React, { useState, useEffect } from 'react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AppLoadingScreenProps {
  onComplete?: () => void;
  onSkip?: () => void;
}

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({ onComplete, onSkip }) => {
  const [progress, setProgress] = useState(0);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [speedBoost, setSpeedBoost] = useState(false);
  const [rotationDegree, setRotationDegree] = useState(0);

  // Smooth rotation animation loop & progress counter
  useEffect(() => {
    let currentProgress = 0;
    const duration = speedBoost ? 400 : 1800; // Accelerated on tap/interaction
    const startTime = Date.now();

    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      currentProgress = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(currentProgress);

      if (currentProgress >= 100) {
        clearInterval(interval);
        setIsFadingOut(true);
        const exitTimer = setTimeout(() => {
          if (onComplete) onComplete();
          if (onSkip) onSkip();
        }, 300);
        return () => clearTimeout(exitTimer);
      }
    }, 16);

    return () => clearInterval(interval);
  }, [speedBoost, onComplete, onSkip]);

  // Gentle continuous rotation effect
  useEffect(() => {
    const rotInterval = setInterval(() => {
      setRotationDegree((prev) => (prev + (speedBoost ? 12 : 4)) % 360);
    }, 16);
    return () => clearInterval(rotInterval);
  }, [speedBoost]);

  // Interactive tap / click anywhere to boost loading speed
  const handleInteraction = () => {
    try {
      playSound('tap');
      triggerHaptic('light');
    } catch {}
    setSpeedBoost(true);
  };

  return (
    <div
      onClick={handleInteraction}
      className={`fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-[#050811] select-none font-sans overflow-hidden transition-all duration-300 ease-out cursor-pointer ${
        isFadingOut ? 'opacity-0 scale-95 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Background Subtle Ambient Glow */}
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_50%,#0f223d_0%,#050811_70%)]" />

      {/* Main Interactive Rotating Loading Container */}
      <div className="relative z-10 flex flex-col items-center justify-center p-6 space-y-6 text-center">
        
        {/* Simple & Interactive Rotating Spinner Ring */}
        <div className="relative flex items-center justify-center group">
          {/* Outer Rotating Gradient Arc */}
          <div
            className="w-28 h-28 sm:w-32 sm:h-32 rounded-full border-4 border-transparent border-t-cyan-400 border-r-blue-500 border-b-cyan-500/30 transition-transform duration-75"
            style={{ transform: `rotate(${rotationDegree}deg)` }}
          />

          {/* Inner Counter-Rotating Ring */}
          <div
            className="absolute w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 border-transparent border-t-blue-400/80 border-l-cyan-300/60"
            style={{ transform: `rotate(-${rotationDegree * 1.5}deg)` }}
          />

          {/* Center App Icon Badge */}
          <div className="absolute w-20 h-20 sm:w-22 sm:h-22 rounded-full overflow-hidden bg-black p-1 shadow-2xl border border-white/20 group-hover:scale-105 transition-transform">
            <img
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha Pro"
              loading="eager"
              decoding="async"
              className="w-full h-full object-cover rounded-full"
            />
          </div>
        </div>

        {/* Clean Title & Percentage */}
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-black tracking-wider text-white uppercase">
            STUDY ALPHA <span className="text-cyan-400">PRO</span>
          </h1>
          <p className="text-xs font-mono font-bold text-cyan-400 tracking-widest">
            {progress}%
          </p>
        </div>

        {/* Minimal Progress Line */}
        <div className="w-48 sm:w-56 h-1 bg-slate-900 rounded-full overflow-hidden border border-white/10">
          <div
            className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full transition-all duration-150 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Interactive Hint */}
        <p className="text-[11px] font-medium text-slate-400 hover:text-white transition">
          {speedBoost ? '⚡ Fast loading...' : 'Tap anywhere to jump in →'}
        </p>

      </div>
    </div>
  );
};


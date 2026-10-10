import React, { useState, useEffect } from 'react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AppLoadingScreenProps {
  onComplete?: () => void;
  onSkip?: () => void;
}

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({ onComplete, onSkip }) => {
  const [progress, setProgress] = useState(0);
  const [speedMultiplier, setSpeedMultiplier] = useState(1);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    const interval = setInterval(() => {
      setProgress((prev) => {
        const increment = (Math.random() * 4 + 3) * speedMultiplier;
        const next = prev + increment;
        if (next >= 100) {
          clearInterval(interval);
          setIsDone(true);
          setTimeout(() => {
            if (onComplete) onComplete();
          }, 350);
          return 100;
        }
        return next;
      });
    }, 60);

    return () => clearInterval(interval);
  }, [speedMultiplier, onComplete]);

  const handleTap = () => {
    triggerHaptic('medium');
    playSound('pop');
    setSpeedMultiplier(4);
    if (onSkip && progress > 20) {
      setProgress(100);
      setIsDone(true);
      setTimeout(() => {
        onSkip();
      }, 150);
    }
  };

  return (
    <div
      onClick={handleTap}
      className={`fixed inset-0 z-[10000] flex flex-col items-center justify-center bg-slate-950 text-white cursor-pointer select-none transition-opacity duration-500 ${
        isDone ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Background radial glow */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-indigo-900/30 via-slate-950 to-slate-950" />

      <div className="relative z-10 flex flex-col items-center max-w-sm px-6 text-center">
        {/* Rotating Spinner Ring Container */}
        <div className="relative w-32 h-32 mb-8 flex items-center justify-center">
          {/* Outer Rotating Arc */}
          <div
            className="absolute inset-0 rounded-full border-4 border-transparent border-t-indigo-500 border-r-cyan-400 animate-spin"
            style={{ animationDuration: `${1.8 / speedMultiplier}s` }}
          />

          {/* Inner Counter-Rotating Arc */}
          <div
            className="absolute inset-2 rounded-full border-4 border-transparent border-b-purple-500 border-l-pink-500 animate-spin"
            style={{
              animationDuration: `${2.4 / speedMultiplier}s`,
              animationDirection: 'reverse'
            }}
          />

          {/* Inner Glowing Badge */}
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-pink-500 p-0.5 shadow-xl shadow-indigo-500/20 flex items-center justify-center">
            <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
              <span className="text-2xl font-black tracking-wider bg-gradient-to-r from-indigo-400 via-cyan-300 to-emerald-400 bg-clip-text text-transparent">
                α
              </span>
            </div>
          </div>
        </div>

        {/* Title */}
        <h1 className="text-xl font-bold tracking-wider text-slate-100 uppercase mb-1">
          STUDY<span className="text-indigo-400">PULSE</span> ALPHA PRO
        </h1>
        <p className="text-xs text-slate-400 mb-6 font-medium">
          Loading Live Study Materials & Notes...
        </p>

        {/* Minimal Progress Bar */}
        <div className="w-full bg-slate-800/80 rounded-full h-1.5 overflow-hidden mb-3 p-0.5 border border-slate-700/50">
          <div
            className="bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 h-full rounded-full transition-all duration-100 ease-out shadow-lg shadow-cyan-500/50"
            style={{ width: `${Math.min(100, Math.round(progress))}%` }}
          />
        </div>

        {/* Percentage Counter */}
        <div className="flex items-center justify-between w-full text-xs font-mono text-slate-400">
          <span>SYNCING CLOUD</span>
          <span className="font-bold text-cyan-400">{Math.min(100, Math.round(progress))}%</span>
        </div>

        {/* Tap to skip prompt */}
        <div className="mt-8 text-[11px] text-slate-500 tracking-wide uppercase font-semibold animate-pulse">
          Tap anywhere to enter fast ⚡
        </div>
      </div>
    </div>
  );
};

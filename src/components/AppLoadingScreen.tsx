import React, { useState, useEffect } from 'react';

interface AppLoadingScreenProps {
  onSkip?: () => void;
}

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({ onSkip }) => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const startTime = Date.now();
    const duration = 4000; // 4 seconds total duration
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(pct);
      if (pct >= 100) {
        clearInterval(interval);
      }
    }, 30);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000] select-none font-sans overflow-hidden">
      {/* Background Ambient Glow & Starfield Effect */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[30rem] h-[30rem] rounded-full bg-blue-600/15 blur-[120px] animate-pulse" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-cyan-500/10 blur-[90px]" />
      </div>

      {/* Main Card Container */}
      <div className="relative flex flex-col items-center justify-center text-center p-8 space-y-6 animate-fadeIn">
        
        {/* Animated Rotating Orbit Ring around Logo */}
        <div className="relative flex items-center justify-center">
          {/* Outer Rotating Dash Ring */}
          <div className="absolute -inset-4 rounded-full border-2 border-dashed border-cyan-400/30 animate-[spin_8s_linear_infinite]" />
          
          {/* Glowing Aura Ring */}
          <div className="absolute -inset-2 rounded-full border border-blue-500/40 shadow-[0_0_30px_rgba(59,130,246,0.35)] animate-pulse" />

          {/* Center Logo Container */}
          <div className="relative h-20 w-20 sm:h-24 sm:w-24 rounded-3xl overflow-hidden bg-black p-1 shadow-2xl border border-white/20">
            <img
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha Pro Logo"
              className="h-full w-full object-cover rounded-2xl"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>

        {/* Brand Text */}
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white font-sans flex items-center justify-center gap-1.5">
            <span>Study<span className="text-blue-500">Alpha</span></span>
            <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-black tracking-widest text-white uppercase shadow-sm">
              PRO
            </span>
          </h1>
          <p className="text-xs text-slate-400 font-bold tracking-wide">
            Aarambh 2.0 &bull; Class 10th Study Portal
          </p>
        </div>

        {/* 4-Second Animated Progress Bar */}
        <div className="w-56 sm:w-64 space-y-2">
          <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-white/10 relative">
            <div 
              className="h-full bg-gradient-to-r from-blue-600 via-cyan-400 to-emerald-400 rounded-full transition-all duration-75 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 px-1">
            <span>Starting App...</span>
            <span className="text-cyan-400 font-bold">{progress}%</span>
          </div>
        </div>

        {/* Pulsing Loading Status */}
        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span>Synchronizing learning modules...</span>
        </div>

        {onSkip && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSkip();
            }}
            className="mt-2 px-5 py-2 rounded-full bg-blue-600/20 hover:bg-blue-600/40 active:scale-95 text-xs text-cyan-300 font-bold border border-cyan-500/40 transition cursor-pointer z-50 pointer-events-auto flex items-center gap-1.5 shadow-lg shadow-blue-500/20"
          >
            <span>Skip Intro</span>
            <span className="text-sm font-black">&rarr;</span>
          </button>
        )}

      </div>
    </div>
  );
};


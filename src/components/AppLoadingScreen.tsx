import React, { useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';

interface AppLoadingScreenProps {
  onSkip?: () => void;
}

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({ onSkip }) => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const startTime = Date.now();
    const duration = 2500; // Fast and snappy 2.5s duration
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(pct);
      if (pct >= 100) {
        clearInterval(interval);
      }
    }, 25);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050811] select-none font-sans overflow-hidden">
      {/* Background Deep Space Ambient Nebula */}
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_35%,#0d1d36_0%,#070d1a_45%,#04070e_100%)]" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-cyan-500/10 rounded-full blur-[90px] pointer-events-none" />

      {/* Main Content matching Video */}
      <div className="relative flex flex-col items-center justify-center text-center p-6 space-y-5 animate-fadeIn z-10">
        
        {/* Animated Double Concentric Ring Circular Logo from Video */}
        <div className="relative flex items-center justify-center">
          {/* Outer Cyan Ring */}
          <div className="absolute -inset-3 rounded-full border border-cyan-400/30 animate-[spin_10s_linear_infinite]" />
          
          {/* Glowing Aura Ring */}
          <div className="absolute -inset-1.5 rounded-full border border-cyan-400/60 shadow-[0_0_25px_rgba(0,210,255,0.4)] animate-pulse" />

          {/* Center Circular Logo */}
          <div className="relative h-20 w-20 sm:h-24 sm:w-24 rounded-full overflow-hidden bg-black p-0.5 shadow-2xl border border-white/20">
            <img
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha"
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="h-full w-full object-cover rounded-full"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>

        {/* Brand Text from Video */}
        <div className="space-y-2">
          <h1 className="text-xl sm:text-2xl font-black tracking-wider text-white uppercase font-sans">
            STUDY ALPHA <span className="text-yellow-400 font-black drop-shadow-[0_0_14px_rgba(250,204,21,0.7)]">PRO</span>
          </h1>
          
          {/* Exclusive Content Pill from Video */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/80 border border-slate-700/60 text-[10px] font-black uppercase tracking-wider text-cyan-300 shadow-sm">
            <Sparkles className="w-3 h-3 text-cyan-400" />
            <span>EXCLUSIVE CONTENT</span>
          </div>
        </div>

        {/* Sleek Cyan Progress Bar from Video */}
        <div className="w-56 sm:w-64 space-y-1.5">
          <div className="w-full h-1.5 bg-slate-900/90 rounded-full overflow-hidden border border-slate-800 relative">
            <div 
              className="h-full bg-gradient-to-r from-blue-600 via-cyan-400 to-[#00d2ff] rounded-full transition-all duration-75 ease-out shadow-[0_0_10px_#00d2ff]"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {onSkip && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSkip();
            }}
            className="mt-2 text-xs text-slate-400 hover:text-cyan-300 font-bold transition cursor-pointer"
          >
            Skip Intro &rarr;
          </button>
        )}

      </div>
    </div>
  );
};

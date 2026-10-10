import React, { useState, useEffect } from 'react';
import { Sparkles } from 'lucide-react';

interface AppLoadingScreenProps {
  onComplete?: () => void;
  onSkip?: () => void;
}

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({ onComplete, onSkip }) => {
  const [progress, setProgress] = useState(0);
  const [isFadingOut, setIsFadingOut] = useState(false);

  useEffect(() => {
    const startTime = Date.now();
    const duration = 2400; // 2.4s smooth animation duration matching video

    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(pct);

      if (pct >= 100) {
        clearInterval(interval);
        // Begin smooth fade out
        setIsFadingOut(true);
        const exitTimer = setTimeout(() => {
          if (onComplete) onComplete();
          if (onSkip) onSkip();
        }, 400);
        return () => clearTimeout(exitTimer);
      }
    }, 20);

    return () => clearInterval(interval);
  }, [onComplete, onSkip]);

  const handleSkip = () => {
    setIsFadingOut(true);
    setTimeout(() => {
      if (onComplete) onComplete();
      if (onSkip) onSkip();
    }, 150);
  };

  return (
    <div className={`fixed inset-0 z-[99999] flex items-center justify-center bg-[#050811] select-none font-sans overflow-hidden transition-all duration-500 ease-out ${
      isFadingOut ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
    }`}>
      {/* Background Deep Space Ambient Nebula */}
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_40%,#0e2242_0%,#07101f_45%,#03050a_100%)]" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-cyan-500/15 rounded-full blur-[110px] pointer-events-none" />

      {/* Main Content matching Intro Video */}
      <div className="relative flex flex-col items-center justify-center text-center p-6 space-y-6 animate-fadeIn z-10">
        
        {/* Animated Double Concentric Ring Circular Logo from Video */}
        <div className="relative flex items-center justify-center">
          {/* Outer Rotating Cyan Ring */}
          <div className="absolute -inset-4 rounded-full border border-cyan-400/40 animate-[spin_8s_linear_infinite]" />
          
          {/* Glowing Aura Ring */}
          <div className="absolute -inset-2 rounded-full border border-cyan-400/70 shadow-[0_0_30px_rgba(0,210,255,0.5)] animate-pulse" />

          {/* Center Circular Logo Badge */}
          <div className="relative h-24 w-24 sm:h-28 sm:w-28 rounded-full overflow-hidden bg-black p-0.5 shadow-2xl border-2 border-white/20">
            <img
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha Pro"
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
          <h1 className="text-2xl sm:text-3xl font-black tracking-widest text-white uppercase font-sans">
            STUDY ALPHA <span className="text-amber-400 font-black drop-shadow-[0_0_16px_rgba(245,158,11,0.8)]">PRO</span>
          </h1>
          
          {/* Exclusive Content Pill from Video */}
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-slate-900/90 border border-cyan-500/40 text-[10px] font-black uppercase tracking-widest text-cyan-300 shadow-[0_0_15px_rgba(0,210,255,0.2)]">
            <Sparkles className="w-3 h-3 text-cyan-400" />
            <span>EXCLUSIVE CONTENT</span>
          </div>
        </div>

        {/* Sleek Cyan Progress Bar from Video */}
        <div className="w-60 sm:w-72 space-y-2">
          <div className="w-full h-1.5 bg-slate-900/90 rounded-full overflow-hidden border border-slate-800 relative shadow-inner">
            <div 
              className="h-full bg-gradient-to-r from-blue-600 via-cyan-400 to-[#00d2ff] rounded-full transition-all duration-100 ease-out shadow-[0_0_12px_#00d2ff]"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {/* Skip Button Option */}
        <button
          type="button"
          onClick={handleSkip}
          className="mt-1 text-xs text-slate-400 hover:text-cyan-300 font-bold transition cursor-pointer"
        >
          Skip Intro &rarr;
        </button>

      </div>
    </div>
  );
};

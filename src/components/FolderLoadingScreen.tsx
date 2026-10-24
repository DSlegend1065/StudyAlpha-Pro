import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';

interface FolderLoadingScreenProps {
  isLoading: boolean;
  onFinish?: () => void;
  durationMs?: number; // defaults to 27000ms (27 seconds max)
}

export const FolderLoadingScreen: React.FC<FolderLoadingScreenProps> = ({
  isLoading,
  onFinish,
  durationMs = 27000
}) => {
  const [shouldRender, setShouldRender] = useState(isLoading);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(Math.ceil(durationMs / 1000));

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const handleDismiss = () => {
    setIsFadingOut(true);
    setTimeout(() => {
      setShouldRender(false);
      if (onFinishRef.current) onFinishRef.current();
    }, 250);
  };

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    let fadeOutTimeoutId: NodeJS.Timeout;
    let intervalId: NodeJS.Timeout;

    if (isLoading) {
      setShouldRender(true);
      setIsFadingOut(false);
      setProgressPercent(0);
      const totalSec = Math.ceil(durationMs / 1000);
      setRemainingSeconds(totalSec);

      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

      const startTime = Date.now();

      intervalId = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
        const rem = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
        setProgressPercent(pct);
        setRemainingSeconds(rem);
      }, 100);

      timeoutId = setTimeout(() => {
        setIsFadingOut(true);
        fadeOutTimeoutId = setTimeout(() => {
          setShouldRender(false);
          if (onFinishRef.current) onFinishRef.current();
        }, 250);
      }, durationMs);
    } else {
      setIsFadingOut(true);
      fadeOutTimeoutId = setTimeout(() => {
        setShouldRender(false);
      }, 200);
    }

    return () => {
      clearTimeout(timeoutId);
      clearTimeout(fadeOutTimeoutId);
      clearInterval(intervalId);
    };
  }, [isLoading, durationMs]);

  if (!shouldRender) return null;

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
    opacity: isFadingOut ? 0 : 1,
    transform: isFadingOut ? 'scale(0.98)' : 'scale(1)',
    transition: 'all 0.25s ease-out',
    pointerEvents: isFadingOut ? 'none' : 'auto',
    touchAction: 'none',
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

  const content = (
    <div
      onClick={handleDismiss}
      style={outerContainerStyle}
      className="select-none"
    >
      <div style={innerWrapperStyle}>
        {/* Ambient background energy glows */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[34rem] h-[34rem] rounded-full bg-cyan-500/15 blur-[120px] animate-pulse" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[24rem] h-[24rem] rounded-full bg-blue-600/20 blur-[90px]" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[16rem] h-[16rem] rounded-full bg-indigo-500/20 blur-[60px]" />
        </div>

        {/* Unique Square With Curved Corners (Squircle) Loading Element */}
        <div className="relative flex items-center justify-center w-52 h-52">
          {/* Layer 1: Outermost Pulsing Ambient Curved-Square Halo */}
          <div className="absolute w-44 h-44 rounded-[42px] border border-cyan-400/20 bg-gradient-to-tr from-cyan-500/5 via-blue-500/10 to-indigo-500/5 shadow-[0_0_60px_rgba(6,182,212,0.25)] animate-squircle-breath" />

          {/* Layer 2: Rotating Curved-Corner Square with Neon Edge Gradient */}
          <div className="absolute w-36 h-36 rounded-[34px] p-[2px] bg-gradient-to-r from-cyan-400 via-blue-500 to-indigo-500 shadow-[0_0_35px_rgba(59,130,246,0.45)] animate-squircle-spin">
            <div className="w-full h-full rounded-[32px] bg-[#05091a]/90 backdrop-blur-md" />
          </div>

          {/* Layer 3: Counter-Rotating Intersecting Curved-Corner Square */}
          <div className="absolute w-28 h-28 rounded-[28px] border-2 border-dashed border-cyan-300/70 shadow-[0_0_25px_rgba(6,182,212,0.5)] animate-squircle-spin-reverse" />

          {/* Layer 4: Center Core Glossy Liquid Glass Squircle */}
          <div className="relative z-10 flex flex-col items-center justify-center w-20 h-20 rounded-[22px] bg-gradient-to-tr from-cyan-500/40 via-blue-600/30 to-purple-600/40 border-2 border-white/40 shadow-[0_0_30px_rgba(6,182,212,0.6),inset_0_1px_15px_rgba(255,255,255,0.4)] backdrop-blur-xl animate-squircle-pulse">
            <span className="text-xs font-mono font-black text-cyan-200">{progressPercent}%</span>
            {/* Diagonal Glass Reflection Highlight */}
            <div className="absolute inset-0 rounded-[22px] bg-gradient-to-br from-white/35 via-transparent to-transparent pointer-events-none" />
          </div>

          {/* Orbiting Luminous Quantum Corner Particles */}
          <div className="absolute w-48 h-48 pointer-events-none animate-squircle-spin-slow">
            <span className="absolute top-1 left-1 w-2.5 h-2.5 rounded-full bg-cyan-300 shadow-[0_0_12px_#22d3ee] animate-ping" />
            <span className="absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full bg-blue-400 shadow-[0_0_12px_#60a5fa]" />
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-sky-200 shadow-[0_0_10px_#7dd3fc]" />
            <span className="absolute bottom-1 left-1 w-2 h-2 rounded-full bg-indigo-300 shadow-[0_0_10px_#a5b4fc]" />
          </div>
        </div>

        {/* Progress & Skip Button */}
        <div className="relative z-10 flex flex-col items-center space-y-3 mt-4 max-w-xs text-center px-4">
          <p className="text-xs font-mono font-bold text-slate-300 tracking-wider uppercase">
            Opening Folder ({remainingSeconds}s max)
          </p>

          <div className="w-48 h-1.5 rounded-full bg-slate-800 border border-white/10 overflow-hidden shadow-inner">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all duration-150 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleDismiss();
            }}
            className="mt-2 px-4 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-400/40 text-xs font-black tracking-wider uppercase transition active:scale-95 cursor-pointer backdrop-blur-md shadow-md"
          >
            Skip / Open Now
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

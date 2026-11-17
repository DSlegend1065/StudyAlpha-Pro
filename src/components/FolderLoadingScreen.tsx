import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useStudy } from '../context/StudyContext';

interface FolderLoadingScreenProps {
  isLoading: boolean;
  onFinish?: () => void;
  durationMs?: number;
}

export const FolderLoadingScreen: React.FC<FolderLoadingScreenProps> = ({
  isLoading,
  onFinish,
  durationMs = 260
}) => {
  const { theme } = useStudy();
  const [shouldRender, setShouldRender] = useState(isLoading);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const handleDismiss = () => {
    setIsFadingOut(true);
    setTimeout(() => {
      setShouldRender(false);
      if (onFinishRef.current) onFinishRef.current();
    }, 180);
  };

  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    let fadeOutTimeoutId: NodeJS.Timeout;
    let intervalId: NodeJS.Timeout;

    if (isLoading) {
      setShouldRender(true);
      setIsFadingOut(false);
      setProgressPercent(0);

      const startTime = Date.now();
      intervalId = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
        setProgressPercent(pct);
      }, 60);

      timeoutId = setTimeout(() => {
        setIsFadingOut(true);
        fadeOutTimeoutId = setTimeout(() => {
          setShouldRender(false);
          if (onFinishRef.current) onFinishRef.current();
        }, 180);
      }, durationMs);
    } else {
      setIsFadingOut(true);
      fadeOutTimeoutId = setTimeout(() => {
        setShouldRender(false);
      }, 160);
    }

    return () => {
      clearTimeout(timeoutId);
      clearTimeout(fadeOutTimeoutId);
      clearInterval(intervalId);
    };
  }, [isLoading, durationMs]);

  if (!shouldRender) return null;

  const isDark = theme === 'dark';

  const outerContainerStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    width: '100vw',
    height: '100dvh',
    zIndex: 2147483647,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    boxSizing: 'border-box',
    overflow: 'hidden',
    backgroundColor: isDark ? 'rgba(13, 16, 23, 0.92)' : 'rgba(246, 247, 250, 0.92)',
    backdropFilter: 'blur(24px) saturate(165%)',
    WebkitBackdropFilter: 'blur(24px) saturate(165%)',
    opacity: isFadingOut ? 0 : 1,
    transform: isFadingOut ? 'scale(0.98)' : 'scale(1)',
    transition: 'all 0.22s ease-out',
    pointerEvents: isFadingOut ? 'none' : 'auto',
    touchAction: 'none'
  };

  const content = (
    <div onClick={handleDismiss} style={outerContainerStyle} className="select-none cursor-pointer">
      <div className="relative flex flex-col items-center justify-center text-center space-y-5 max-w-xs w-full">
        <div className="relative flex items-center justify-center w-36 h-36">
          <div className="absolute w-32 h-32 rounded-[32px] border border-sky-400/35 bg-gradient-to-tr from-sky-500/15 via-cyan-400/10 to-emerald-400/15 animate-squircle-breath" />
          <div className="absolute w-24 h-24 rounded-[26px] border-2 border-dashed border-sky-400/60 animate-squircle-spin-reverse" />
          <div className="relative z-10 flex flex-col items-center justify-center w-16 h-16 rounded-[20px] liquid-acrylic-card shadow-lg">
            <span className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
              {progressPercent}%
            </span>
          </div>
        </div>

        <div className="flex flex-col items-center space-y-2.5 w-full">
          <p className="text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8]">
            Opening Folder
          </p>
          <div className="w-40 h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-sky-500 to-cyan-500 transition-all duration-100"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleDismiss();
            }}
            className="liquid-btn mt-1 px-4 py-1.5 rounded-full liquid-acrylic-tile text-sky-600 dark:text-sky-400 text-xs font-semibold cursor-pointer"
          >
            Open Now
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

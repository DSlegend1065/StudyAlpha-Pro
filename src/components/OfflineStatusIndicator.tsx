import React, { useState, useEffect, useRef } from 'react';
import { WifiOff, Wifi } from 'lucide-react';
import { useStudy } from '../context/StudyContext';

export const OfflineStatusIndicator: React.FC = () => {
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';
  const [isOffline, setIsOffline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? !navigator.onLine : false;
  });
  const [showReconnected, setShowReconnected] = useState<boolean>(false);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setShowReconnected(true);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      reconnectTimerRef.current = window.setTimeout(() => {
        setShowReconnected(false);
        reconnectTimerRef.current = null;
      }, 2800);
    };

    const handleOffline = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      setShowReconnected(false);
      setIsOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (!isOffline && !showReconnected) {
    return null;
  }

  return (
    <div
      style={{
        top: 'calc(env(safe-area-inset-top, 0px) + 0.85rem)'
      }}
      className="fixed left-1/2 -translate-x-1/2 z-[2147483635] w-[calc(100%-1.5rem)] max-w-xs pointer-events-none transition-[opacity,transform] duration-200 ease-out animate-fadeIn"
      role="status"
      aria-live="polite"
    >
      {isOffline ? (
        <div
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border backdrop-blur-2xl select-none ${
            isOldUi
              ? 'bg-[#101413]/95 border-amber-500/45 text-zinc-100 shadow-[0_18px_42px_rgba(0,0,0,0.85)]'
              : 'bg-white/94 dark:bg-[#0F172A]/94 border-amber-500/35 text-slate-900 dark:text-slate-100 shadow-[0_16px_40px_-10px_rgba(15,23,42,0.22)]'
          }`}
        >
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
            <WifiOff className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 leading-none">
              Offline Mode
            </div>
            <div className={`text-xs font-medium mt-0.5 truncate ${isOldUi ? 'text-zinc-300' : 'text-slate-600 dark:text-slate-300'}`}>
              Using saved offline library
            </div>
          </div>
        </div>
      ) : showReconnected ? (
        <div
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border backdrop-blur-2xl select-none ${
            isOldUi
              ? 'bg-[#101413]/95 border-emerald-500/45 text-zinc-100 shadow-[0_18px_42px_rgba(0,0,0,0.85)]'
              : 'bg-white/94 dark:bg-[#0F172A]/94 border-emerald-500/35 text-slate-900 dark:text-slate-100 shadow-[0_16px_40px_-10px_rgba(15,23,42,0.22)]'
          }`}
        >
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center shrink-0">
            <Wifi className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 leading-none">
              Back Online
            </div>
            <div className={`text-xs font-medium mt-0.5 truncate ${isOldUi ? 'text-zinc-300' : 'text-slate-600 dark:text-slate-300'}`}>
              Cloud library synced
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

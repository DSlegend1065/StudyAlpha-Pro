import React, { useState, useEffect, useRef } from 'react';
import { WifiOff, Check } from 'lucide-react';

export const OfflineStatusIndicator: React.FC = () => {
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
      }, 2500);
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
        top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)'
      }}
      className="fixed left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-[opacity,transform] duration-200 ease-out animate-fadeIn"
      role="status"
      aria-live="polite"
    >
      {isOffline ? (
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-[#0F172A] border border-amber-500/60 shadow-xl text-amber-700 dark:text-amber-300 text-[11px] font-mono font-bold select-none">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline Mode · Cached Vault Active</span>
        </div>
      ) : showReconnected ? (
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-[#0F172A] border border-emerald-500/60 shadow-xl text-emerald-700 dark:text-emerald-300 text-[11px] font-mono font-bold select-none">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>Back Online · Cloud Synced</span>
        </div>
      ) : null}
    </div>
  );
};

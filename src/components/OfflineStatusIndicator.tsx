import React, { useState, useEffect } from 'react';
import { WifiOff, Check } from 'lucide-react';

export const OfflineStatusIndicator: React.FC = () => {
  const [isOffline, setIsOffline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? !navigator.onLine : false;
  });
  const [showReconnected, setShowReconnected] = useState<boolean>(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setShowReconnected(true);
      const timer = setTimeout(() => {
        setShowReconnected(false);
      }, 2500);
      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setShowReconnected(false);
      setIsOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // When fully online and not showing reconnect toast, render nothing (100% clean interface)
  if (!isOffline && !showReconnected) {
    return null;
  }

  return (
    <div
      style={{
        top: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)'
      }}
      className="fixed left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-all duration-300 animate-fadeIn"
      role="status"
      aria-live="polite"
    >
      {isOffline ? (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950/90 text-amber-300 border border-amber-500/40 shadow-[0_0_20px_rgba(245,158,11,0.25)] backdrop-blur-md text-[11px] font-mono font-bold select-none">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shadow-[0_0_8px_#f59e0b]" />
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Offline Mode &bull; Cached Vault Active</span>
        </div>
      ) : showReconnected ? (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950/90 text-emerald-300 border border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.25)] backdrop-blur-md text-[11px] font-mono font-bold select-none">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]" />
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Back Online &bull; Cloud Synced</span>
        </div>
      ) : null}
    </div>
  );
};

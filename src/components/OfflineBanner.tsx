import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineBanner: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed top-14 left-0 right-0 z-40 flex items-center justify-center gap-2 bg-amber-500/90 backdrop-blur-md px-4 py-1.5 text-xs font-semibold text-slate-950 shadow-md animate-pulse">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Displaying cached flashcards and notes</span>
    </div>
  );
};

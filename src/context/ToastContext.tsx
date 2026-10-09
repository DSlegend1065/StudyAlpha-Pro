import React, { createContext, useContext, useState, useCallback } from 'react';
import { Download, Moon, Sun, CheckCircle, Info, Sparkles } from 'lucide-react';

export interface ToastNotification {
  id: string;
  message: string;
  type?: 'download' | 'theme' | 'action' | 'info' | 'success';
}

interface ToastContextType {
  showToast: (message: string, type?: ToastNotification['type']) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastNotification[]>([]);

  const showToast = useCallback((message: string, type: ToastNotification['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newToast: ToastNotification = { id, message, type };

    setToasts((prev) => [...prev, newToast]);

    // Small little sized notification will pop up strictly for 3 seconds on the bottom
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const getIcon = (type?: ToastNotification['type']) => {
    switch (type) {
      case 'download':
        return <Download className="w-3.5 h-3.5 text-sky-400 shrink-0 animate-bounce" />;
      case 'theme':
        return <Moon className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
      case 'success':
        return <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
      case 'action':
        return <Sparkles className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
      default:
        return <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0" />;
    }
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}

      {/* Floating Bottom Notification Stack - small little sized, 3 seconds */}
      <div
        aria-live="polite"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[9999] flex flex-col items-center gap-2 pointer-events-none px-3 w-full max-w-sm sm:max-w-md select-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/95 dark:bg-black/95 text-white border border-white/20 dark:border-white/15 shadow-2xl backdrop-blur-md text-[11px] sm:text-xs font-black tracking-tight animate-slideUp transition-all duration-300"
          >
            {getIcon(toast.type)}
            <span className="truncate max-w-[280px] sm:max-w-xs">{toast.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: () => {}
    };
  }
  return ctx;
};

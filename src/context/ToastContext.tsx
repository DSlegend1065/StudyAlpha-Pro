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

    // Popup notification stays for 2.6 seconds in the center of the smartphone screen
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  const getIcon = (type?: ToastNotification['type']) => {
    switch (type) {
      case 'download':
        return <Download className="w-4 h-4 text-sky-400 shrink-0" />;
      case 'theme':
        return <Moon className="w-4 h-4 text-amber-400 shrink-0" />;
      case 'success':
        return <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />;
      case 'action':
        return <Sparkles className="w-4 h-4 text-blue-400 shrink-0" />;
      default:
        return <Info className="w-4 h-4 text-cyan-400 shrink-0" />;
    }
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}

      {/* Floating Center Notification - Pop Up in the exact middle of the smartphone / screen */}
      <div
        aria-live="polite"
        className="fixed inset-0 z-[9999] pointer-events-none flex items-center justify-center p-4 select-none"
      >
        <div className="flex flex-col items-center gap-2.5 w-full max-w-[300px] pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto flex items-center justify-center gap-2.5 px-4 py-3 rounded-2xl bg-[#090e1a]/95 text-white border border-cyan-500/30 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_30px_rgba(0,210,255,0.25)] backdrop-blur-2xl text-xs sm:text-sm font-bold tracking-tight animate-toastCenterPop text-center"
            >
              {getIcon(toast.type)}
              <span className="truncate max-w-[220px] sm:max-w-[240px]">{toast.message}</span>
            </div>
          ))}
        </div>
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

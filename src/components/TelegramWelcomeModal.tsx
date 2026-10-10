import React, { useEffect } from 'react';
import { Send, X, Sparkles, ArrowRight } from 'lucide-react';

interface TelegramWelcomeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TelegramWelcomeModal: React.FC<TelegramWelcomeModalProps> = ({ isOpen, onClose }) => {
  // Listen for Escape key to close popup
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleJoinNow = (e: React.MouseEvent) => {
    e.stopPropagation();
    window.open('https://t.me/Studyalphapro', '_blank', 'noopener,noreferrer');
    onClose();
  };

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClose();
  };

  return (
    <div
      onClick={(e) => {
        // Clicking backdrop closes popup immediately
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5 select-none animate-fadeIn overflow-y-auto cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg rounded-3xl border-2 border-sky-400/50 bg-[#080c14] shadow-2xl text-white overflow-hidden my-auto cursor-default"
      >
        
        {/* Ambient Glows */}
        <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-sky-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-blue-600/25 blur-3xl" />

        {/* ULTRA-PROMINENT TOP RIGHT CROSS KEY BUTTON (Cut off / Close popup) */}
        <button
          onClick={handleDismiss}
          type="button"
          aria-label="Close Pop Up"
          className="absolute top-3.5 right-3.5 z-50 flex items-center gap-1.5 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white px-3 py-1.5 text-xs font-black shadow-2xl transition-all duration-150 active:scale-90 border border-white/30 cursor-pointer"
        >
          <X className="w-4 h-4 stroke-[3]" />
          <span className="text-[11px] uppercase tracking-wider font-black">Close ✕</span>
        </button>

        {/* Main Content Card */}
        <div className="relative z-10 flex flex-col">
          
          {/* Full-width Picture Framing from Top to Belly (object-cover object-top) */}
          <div className="relative w-full h-80 sm:h-[400px] overflow-hidden bg-slate-950">
            <img
              src="/Girl.jpg"
              alt="Study Alpha Pro Official Community"
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="w-full h-full object-cover object-top scale-100"
            />
            
            {/* Subtle bottom gradient overlay into content */}
            <div className="absolute inset-0 bg-gradient-to-t from-[#080c14] via-[#080c14]/30 to-transparent" />

            {/* Top Left Badge */}
            <div className="absolute top-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-slate-950/85 backdrop-blur-md px-3.5 py-1.5 text-xs font-black text-sky-300 border border-sky-400/40 shadow-lg">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
              <span>OFFICIAL COMMUNITY</span>
            </div>
          </div>

          {/* Bottom Card Body */}
          <div className="p-6 sm:p-7 space-y-4 -mt-6 relative z-20">
            
            {/* Heading & Exact Required Text */}
            <div className="space-y-2 text-center">
              <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Welcome to <span className="text-sky-400">Study Alpha Pro</span>
              </h3>
              
              <p className="text-xs sm:text-sm font-medium text-slate-200 leading-relaxed max-w-md mx-auto">
                Join our telegram for the latest updates of free keys and batches and lectures or new add one inside the web.
              </p>
            </div>

            {/* Highlights Grid */}
            <div className="grid grid-cols-2 gap-2.5 text-xs font-bold pt-1">
              <div className="flex items-center gap-2 rounded-2xl bg-white/5 border border-white/10 p-3 text-slate-200 backdrop-blur-xs">
                <span className="text-base">🔑</span>
                <div>
                  <span className="block font-black text-white">Daily Free Keys</span>
                  <span className="text-[10px] text-slate-400 font-medium">Instant 24h &amp; VIP passes</span>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-2xl bg-white/5 border border-white/10 p-3 text-slate-200 backdrop-blur-xs">
                <span className="text-base">📚</span>
                <div>
                  <span className="block font-black text-white">Class 10th Batches</span>
                  <span className="text-[10px] text-slate-400 font-medium">Lectures, notes &amp; tests</span>
                </div>
              </div>
            </div>

            {/* Action Buttons: Join Now & Maybe Later */}
            <div className="space-y-2.5 pt-2">
              <button
                onClick={handleJoinNow}
                type="button"
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white py-4 text-xs font-black uppercase tracking-wider shadow-xl shadow-sky-500/25 transition active:scale-95 cursor-pointer"
              >
                <Send className="w-4 h-4 fill-current" />
                <span>Join Official Telegram Channel</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                onClick={handleDismiss}
                type="button"
                className="w-full py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-white/5 transition active:scale-95 cursor-pointer"
              >
                Maybe Later
              </button>
            </div>

          </div>

        </div>

      </div>
    </div>
  );
};

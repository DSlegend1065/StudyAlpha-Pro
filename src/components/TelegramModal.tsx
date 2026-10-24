import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Send, X } from 'lucide-react';

interface TelegramModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TelegramModal: React.FC<TelegramModalProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleJoin = (e: React.MouseEvent) => {
    e.stopPropagation();
    window.open('https://t.me/Studyalphapro', '_blank', 'noopener,noreferrer');
    onClose();
  };

  const modalContent = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 animate-fadeIn select-none font-bold"
    >
      <div className="relative w-full max-w-sm rounded-2xl border border-sky-500/30 bg-[#070d1e] p-6 shadow-xl space-y-4 text-center">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-3 right-3 p-1.5 rounded-xl text-slate-400 hover:text-white transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Telegram Icon */}
        <div className="mx-auto w-12 h-12 rounded-2xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-400 shadow-md">
          <Send className="w-6 h-6" />
        </div>

        {/* Content */}
        <div className="space-y-1">
          <h3 className="text-base font-black text-white tracking-tight uppercase">
            Join Official Telegram
          </h3>
          <p className="text-xs text-slate-400">
            Get daily DPP solutions, notes, and live batch updates.
          </p>
        </div>

        {/* Actions */}
        <div className="space-y-2 pt-1">
          <button
            onClick={handleJoin}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white py-2.5 text-xs font-black uppercase tracking-wider shadow-md transition active:scale-95 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Join Channel</span>
          </button>
          <button
            onClick={onClose}
            className="w-full py-1 text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

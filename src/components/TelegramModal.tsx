import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Send, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';

interface TelegramModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TelegramModal: React.FC<TelegramModalProps> = ({ isOpen, onClose }) => {
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const modalContent = isOldUi ? (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black font-mono text-[#00FF00] select-none overflow-y-auto"
    >
      <div className="relative z-10 my-auto w-full max-w-sm bg-black border-2 border-[#00FF00] p-5 space-y-4">
        <div className="flex items-start justify-between gap-2 border-b-2 border-[#00FF00] pb-3">
          <div>
            <div className="text-[11px] font-bold uppercase">[ CHANNEL // TELEGRAM ]</div>
            <h3 className="text-base font-bold uppercase mt-0.5">OFFICIAL TELEGRAM</h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="bg-black text-[#00FF00] border-2 border-[#00FF00] px-2.5 py-1 text-xs font-bold uppercase cursor-pointer"
          >
            [ X ]
          </button>
        </div>

        <p className="text-xs">
          Get daily DPP solutions, notes, and live batch updates on our official channel.
        </p>

        <div className="space-y-2 pt-1">
          <a
            href="https://t.me/Studyalphapro"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="old-ui-inverted block w-full text-center bg-[#00FF00] border-2 border-[#00FF00] text-black py-2.5 text-xs font-bold uppercase cursor-pointer"
          >
            [ JOIN CHANNEL ]
          </a>
          <button
            onClick={onClose}
            className="w-full py-2 bg-black border-2 border-[#00FF00] text-[#00FF00] text-xs font-bold uppercase cursor-pointer"
          >
            [ CLOSE ]
          </button>
        </div>
      </div>
    </div>
  ) : (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 select-none overflow-y-auto"
    >
      <div aria-hidden="true" className="liquid-glass-backdrop animate-backdropFade" />
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28, mass: 0.85 }}
        className="relative z-10 my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-[28px] liquid-glass-modal p-6 space-y-4 text-center text-[#14171F] dark:text-[#F2F4F8]"
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="liquid-btn absolute top-4 right-4 w-9 h-9 rounded-full liquid-acrylic-tile flex items-center justify-center text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="mx-auto w-12 h-12 rounded-[18px] bg-gradient-to-br from-sky-500 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
          <Send className="w-5 h-5" />
        </div>

        <div className="space-y-1">
          <h3 className="text-base font-extrabold tracking-tight">
            Join Official Telegram
          </h3>
          <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
            Get daily DPP solutions, notes, and live batch updates.
          </p>
        </div>

        <div className="space-y-2 pt-1">
          <a
            href="https://t.me/Studyalphapro"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="liquid-btn w-full flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white py-3 text-xs font-bold tracking-wide shadow-md shadow-sky-500/20 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Join Channel</span>
          </a>
          <button
            onClick={onClose}
            className="liquid-btn w-full py-2.5 rounded-full liquid-acrylic-tile text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white cursor-pointer"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

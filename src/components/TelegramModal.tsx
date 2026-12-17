import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Send, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { useModalScrollLock } from '../utils/useModalScrollLock';

interface TelegramModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TelegramModal: React.FC<TelegramModalProps> = ({ isOpen, onClose }) => {
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';

  useModalScrollLock(isOpen);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const telegramGroupUrl = 'https://t.me/+7ZRui0Iw2aRiZDZl';

  const modalContent = (
    <AnimatePresence>
      {isOpen &&
        (isOldUi ? (
          <motion.div
            key="telegram-old"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            data-modal-root="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
            className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 font-sans text-zinc-100 select-none overflow-hidden overscroll-none"
          >
            <div aria-hidden="true" className="liquid-glass-backdrop" />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 14, filter: 'blur(16px)' }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.96, y: 10, filter: 'blur(12px)' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              data-modal-card="true"
              className="relative z-10 my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none rounded-[24px] liquid-glass-modal p-6 space-y-4 text-center"
            >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="no-liquid absolute top-3.5 right-3.5 w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center">
          <Send className="w-5 h-5" />
        </div>

        <div className="space-y-1">
          <div className="text-[11px] font-black uppercase tracking-widest text-emerald-400">
            Official Study Group
          </div>
          <h3 className="text-lg font-black text-white">Join Telegram Group</h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Get daily DPP solutions, notes, and live batch updates in our official Telegram group.
          </p>
        </div>

        <div className="space-y-2 pt-1">
          <a
            href={telegramGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.stopPropagation();
              try {
                localStorage.setItem('study_alpha_telegram_welcomed', 'true');
              } catch {}
              window.setTimeout(onClose, 50);
            }}
            className="no-liquid flex items-center justify-center gap-2 w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black py-2.5 text-xs font-bold uppercase tracking-wide cursor-pointer transition-colors shadow-[0_4px_14px_rgba(16,185,129,0.28)]"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Join Group</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="no-liquid w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-bold uppercase tracking-wide cursor-pointer transition-colors"
          >
            Continue to App
          </button>
        </div>
          </motion.div>
        </motion.div>
      ) : (
        <motion.div
          key="telegram-light"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          data-modal-root="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 select-none overflow-hidden overscroll-none"
        >
          <div aria-hidden="true" className="liquid-glass-backdrop" />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14, filter: 'blur(16px)' }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96, y: 10, filter: 'blur(12px)' }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            data-modal-card="true"
            className="relative z-10 my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none rounded-[28px] liquid-glass-modal p-6 space-y-4 text-center text-[#14171F] dark:text-[#F2F4F8]"
          >
        <button
          onClick={onClose}
          aria-label="Close"
          className="liquid-btn absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="mx-auto w-12 h-12 rounded-[18px] bg-gradient-to-br from-sky-500 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
          <Send className="w-5 h-5" />
        </div>

        <div className="space-y-1">
          <h3 className="text-base font-extrabold tracking-tight">
            Join Telegram Group
          </h3>
          <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
            Get daily DPP solutions, notes, and live batch updates in our official group.
          </p>
        </div>

        <div className="space-y-2 pt-1">
          <a
            href={telegramGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.stopPropagation();
              try {
                localStorage.setItem('study_alpha_telegram_welcomed', 'true');
              } catch {}
              window.setTimeout(onClose, 50);
            }}
            className="liquid-btn w-full flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white py-3 text-xs font-bold tracking-wide shadow-md shadow-sky-500/20 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Join Group</span>
          </a>
          <button
            onClick={onClose}
            className="liquid-btn w-full py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] hover:text-[#14171F] dark:hover:text-white cursor-pointer"
          >
            Close
          </button>
        </div>
      </motion.div>
    </motion.div>
      ))}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

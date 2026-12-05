import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { Lock, X, ShieldCheck, KeyRound, AlertTriangle } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useModalScrollLock } from '../utils/useModalScrollLock';

interface AdminPinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { unlockAdminWithPin, soundEnabled, hapticsEnabled, uiMode } = useStudy();
  const isOldUi = uiMode === 'old';
  const isSudharshanUi = uiMode === 'sudharshan';
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useModalScrollLock(isOpen);

  const triggerShake = () => {
    setIsShaking(true);
    if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => {
      setIsShaking(false);
      shakeTimerRef.current = null;
    }, 450);
  };

  React.useEffect(() => {
    if (!isOpen) return;
    setPin('');
    setError(null);
    setIsShaking(false);

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
        shakeTimerRef.current = null;
      }
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pin.trim();
    if (!clean) {
      setError('Please enter passcode PIN.');
      triggerShake();
      playSound('error', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      return;
    }

    setIsVerifying(true);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const res = await unlockAdminWithPin(clean);
      if (res.success) {
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        setError(null);
        setPin('');
        onSuccess();
        onClose();
      } else {
        playSound('error', soundEnabled);
        triggerHaptic('error', hapticsEnabled);
        const msg = res.message || 'Wrong verification code. Access denied.';
        setError(msg);
        triggerShake();
      }
    } catch {
      setError('Could not check code. Please try again.');
      triggerShake();
      playSound('error', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setIsVerifying(false);
    }
  };

  const modalContent = isOldUi ? (
    <div
      data-modal-root="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isVerifying) onClose();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 font-sans text-zinc-100 overflow-hidden overscroll-none"
    >
      <div
        aria-hidden="true"
        data-accent="admin"
        className="premium-keycode-backdrop animate-backdropFade"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.36, 1] }}
        data-accent="admin"
        data-modal-card="true"
        className="relative z-10 my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none rounded-[22px] bg-[#111111] border border-emerald-500/40 shadow-[0_24px_64px_rgba(0,0,0,0.94)] p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                Admin Portal
              </div>
              <h3 className="text-base font-extrabold text-white mt-0.5">Admin Verification</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin verification"
            className="no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <input
            ref={inputRef}
            type="password"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Enter verification code"
            className={`w-full rounded-xl bg-[#09090B] border px-3.5 py-2.5 text-center text-sm font-semibold text-white placeholder:text-zinc-500 focus:outline-none transition-colors ${
              error
                ? 'border-rose-500 text-rose-200 focus:border-rose-400'
                : 'border-zinc-800 focus:border-emerald-500'
            } ${isShaking ? 'animate-shake' : ''}`}
          />

          {error && (
            <div
              className={`rounded-xl border border-rose-500/45 bg-rose-950/40 p-2.5 text-xs font-medium text-rose-300 text-center ${
                isShaking ? 'animate-shake' : ''
              }`}
              role="alert"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="no-liquid w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold uppercase tracking-wide cursor-pointer disabled:opacity-50 transition-colors shadow-[0_4px_14px_rgba(16,185,129,0.28)]"
          >
            {isVerifying ? 'Checking code...' : 'Verify & Open'}
          </button>
        </form>
      </motion.div>
    </div>
  ) : (
    <div
      data-modal-root="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isVerifying) onClose();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 font-bold overflow-hidden overscroll-none"
    >
      <div
        aria-hidden="true"
        data-accent="admin"
        className="premium-keycode-backdrop animate-backdropFade"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28, mass: 0.85 }}
        data-accent="admin"
        data-modal-card="true"
        className={`relative z-10 my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto overscroll-contain rounded-[28px] p-6 space-y-4 scrollbar-none select-text ${
          isSudharshanUi
            ? 'bg-[#0E1015] border border-amber-500/35 shadow-[0_24px_64px_rgba(0,0,0,0.92)] text-white'
            : 'premium-keycode-modal text-[#14171F]'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          className={`liquid-btn absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center cursor-pointer z-20 ${
            isSudharshanUi
              ? 'bg-[#171A24] border border-amber-500/30 text-zinc-300 hover:text-white'
              : 'premium-keycode-btn-secondary text-[#5A6275] hover:text-[#14171F]'
          }`}
          title="Close (Esc)"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header Icon */}
        <div className="flex flex-col items-center text-center space-y-1.5 pt-1 shrink-0">
          <div
            className={`w-12 h-12 rounded-[18px] flex items-center justify-center shadow-md ${
              isSudharshanUi
                ? 'bg-gradient-to-br from-amber-400 to-yellow-500 text-[#09090B] shadow-amber-500/25'
                : 'bg-gradient-to-br from-sky-500 to-cyan-500 text-white shadow-sky-500/25'
            }`}
          >
            <Lock className="w-5 h-5" />
          </div>
          <h3 className={`text-base sm:text-lg font-extrabold tracking-tight ${isSudharshanUi ? 'text-white' : 'text-[#14171F]'}`}>
            Admin Verification
          </h3>
          <p className={`text-xs font-medium ${isSudharshanUi ? 'text-zinc-400' : 'text-[#5A6275]'}`}>
            Enter verification code to open Admin Panel
          </p>
        </div>

        {/* Verification Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <div className="relative">
            <KeyRound className={`absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${isSudharshanUi ? 'text-amber-400' : 'text-[#5A6275]'}`} />
            <input
              ref={inputRef}
              type="password"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Enter verification code"
              className={`w-full rounded-full pl-10 pr-4 py-3 text-center text-sm font-mono tracking-wider focus:outline-none transition uppercase font-bold ${
                isSudharshanUi
                  ? error
                    ? 'bg-[#141720] border border-rose-500 text-rose-300 ring-2 ring-rose-500/35'
                    : 'bg-[#141720] border border-amber-500/30 text-white placeholder-zinc-500 focus:border-amber-400 focus:ring-2 focus:ring-amber-500/30'
                  : error
                  ? 'premium-keycode-input !border-rose-500 text-rose-600 ring-2 ring-rose-500/35'
                  : 'premium-keycode-input text-[#14171F] placeholder-[#5A6275] focus:ring-2 focus:ring-sky-500/35'
              } ${isShaking ? 'animate-shake' : ''}`}
            />
          </div>

          {error && (
            <div
              className={`rounded-[18px] border border-rose-500/50 bg-rose-500/12 p-3 text-center space-y-1 ${
                isShaking ? 'animate-shake' : ''
              }`}
              role="alert"
            >
              <div className={`flex items-center justify-center gap-2 font-bold text-xs sm:text-sm ${isSudharshanUi ? 'text-rose-300' : 'text-rose-600'}`}>
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Wrong verification code</span>
              </div>
              <p className={`text-xs font-medium leading-relaxed ${isSudharshanUi ? 'text-rose-200' : 'text-rose-600/90'}`}>
                {error}
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className={`liquid-btn w-full min-h-[46px] rounded-full py-3 text-xs font-bold tracking-wide disabled:opacity-40 cursor-pointer flex items-center justify-center gap-2 shadow-lg ${
              isSudharshanUi
                ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-[#09090B] shadow-amber-500/25'
                : 'bg-gradient-to-r from-sky-500 to-cyan-500 text-white shadow-sky-500/25'
            }`}
          >
            {isVerifying ? (
              <span>Checking code...</span>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify &amp; Open</span>
              </>
            )}
          </button>
        </form>
      </motion.div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

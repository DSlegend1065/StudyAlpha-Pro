import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { Lock, X, ShieldCheck, KeyRound, AlertTriangle } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AdminPinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { unlockAdminWithPin, soundEnabled, hapticsEnabled } = useStudy();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    if (!isOpen) return;
    setPin('');
    setError(null);
    setIsShaking(false);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pin.trim();
    if (!clean) {
      setError('Please enter passcode PIN.');
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 450);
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
        setIsShaking(true);
        setTimeout(() => setIsShaking(false), 450);
      }
    } catch {
      setError('Could not check code. Please try again.');
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 450);
      playSound('error', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setIsVerifying(false);
    }
  };

  const modalContent = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isVerifying) onClose();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/55 backdrop-blur-md p-4 animate-fadeIn font-bold"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100dvh'
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28, mass: 0.85 }}
        className="relative w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-[28px] liquid-acrylic-card p-6 shadow-2xl space-y-4 scrollbar-none select-text text-[#14171F] dark:text-[#F2F4F8]"
      >
        <button
          type="button"
          onClick={onClose}
          className="liquid-btn absolute top-4 right-4 w-9 h-9 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white flex items-center justify-center cursor-pointer z-20"
          title="Close (Esc)"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header Icon */}
        <div className="flex flex-col items-center text-center space-y-1.5 pt-1 shrink-0">
          <div className="w-12 h-12 rounded-[18px] bg-gradient-to-br from-sky-500 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-base sm:text-lg font-extrabold tracking-tight">
            Admin Verification
          </h3>
          <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
            Enter verification code to open Admin Panel
          </p>
        </div>

        {/* Verification Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <div className="relative">
            <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8] pointer-events-none" />
            <input
              ref={inputRef}
              type="password"
              autoFocus
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Enter verification code"
              className={`w-full rounded-full liquid-acrylic-input pl-10 pr-4 py-3 text-center text-sm font-mono tracking-wider focus:outline-none transition uppercase font-bold ${
                error
                  ? 'border-rose-500 text-rose-600 dark:text-rose-300 ring-2 ring-rose-500/35'
                  : 'text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35'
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
              <div className="flex items-center justify-center gap-2 text-rose-600 dark:text-rose-300 font-bold text-xs sm:text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Wrong verification code</span>
              </div>
              <p className="text-xs text-rose-600/90 dark:text-rose-200 font-medium leading-relaxed">
                {error}
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="liquid-btn w-full min-h-[46px] rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white py-3 text-xs font-bold tracking-wide disabled:opacity-40 cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20"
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

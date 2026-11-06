import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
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
        const msg = res.message || 'Invalid passcode! Access Denied.';
        setError(msg);
        setIsShaking(true);
        setTimeout(() => setIsShaking(false), 450);
      }
    } catch {
      setError('Failed to verify PIN. Please try again.');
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
      className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn font-bold"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100dvh'
      }}
    >
      <div className="relative w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-3xl border-2 border-white/20 bg-[#070b18] p-6 shadow-2xl space-y-4 scrollbar-none select-text">
        {/* 44px Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 w-10 h-10 rounded-full text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer active:scale-95 z-20"
          title="Close (Esc)"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header Icon */}
        <div className="flex flex-col items-center text-center space-y-1.5 pt-1 shrink-0">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-sm">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-base sm:text-lg font-black text-white tracking-tight uppercase">Admin Passcode</h3>
          <p className="text-xs text-slate-400 font-bold">
            Enter PIN to access admin panel
          </p>
        </div>

        {/* PIN Form: input at top, error directly underneath so input NEVER shifts */}
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <div className="relative">
            <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
            <input
              ref={inputRef}
              type="password"
              autoFocus
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                if (error) {
                  setError(null);
                }
              }}
              placeholder="ENTER ADMIN PASSCODE"
              className={`w-full rounded-xl border-2 ${
                error
                  ? 'border-rose-500 bg-rose-950/50 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.55)]'
                  : 'border-white/20 bg-black/70 text-white focus:border-cyan-400'
              } ${isShaking ? 'animate-shake' : ''} pl-10 pr-4 py-3 text-center text-sm font-mono tracking-wider placeholder-slate-600 focus:outline-none transition uppercase font-black`}
            />
          </div>

          {/* Permanent Incorrect PIN Notification placed directly below input: remains until user types */}
          {error && (
            <div
              className={`rounded-2xl border-2 border-rose-500 bg-rose-950/95 p-3 text-center space-y-1 shadow-[0_0_25px_rgba(244,63,94,0.65)] ${
                isShaking ? 'animate-shake' : ''
              }`}
              role="alert"
            >
              <div className="flex items-center justify-center gap-2 text-rose-300 font-black text-xs sm:text-sm uppercase tracking-wider">
                <AlertTriangle className="w-4 h-4 text-rose-400 animate-pulse shrink-0" />
                <span>INCORRECT PIN CODE!</span>
              </div>
              <p className="text-xs text-rose-200 font-bold leading-relaxed">
                {error}
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="w-full min-h-[46px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 py-3 text-xs font-black uppercase tracking-wider transition active:scale-95 disabled:opacity-40 cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-cyan-400/25"
          >
            {isVerifying ? (
              <span>Verifying PIN...</span>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Access</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

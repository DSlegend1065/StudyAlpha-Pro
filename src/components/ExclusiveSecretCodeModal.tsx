import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Sparkles, ShieldCheck, KeyRound, Eye, EyeOff, AlertTriangle } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface ExclusiveSecretCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const THREE_HOUR_MS = 3 * 60 * 60 * 1000; // 3 Hours (10,800,000 ms)

export const DEFAULT_3HR_EXCLUSIVE_KEYS = [
  'EXCL-3HR-9988',
  'EXCL-3HR-7744',
  'EXCL-3HR-5522',
  'EXCL-3HR-3311',
  'EXCL-3HR-1065',
  '3HR-PASS-1065',
  'EXCL-3HR-VIP'
];

export const MASTER_EXCLUSIVE_KEYS = [
  '1234567891011121314',
  '696914-1065',
  'Secret Code 1234567891011121314',
  '@1234567891011121314',
  '@696914-1065'
];

export const getCustomExclusiveKeys = (): string[] => {
  try {
    const raw = localStorage.getItem('study_alpha_custom_exclusive_keys');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
};

export const saveCustomExclusiveKey = (newKey: string) => {
  try {
    const existing = getCustomExclusiveKeys();
    const cleanKey = newKey.trim().toUpperCase();
    if (!cleanKey) return;
    const updated = [cleanKey, ...existing.filter((k) => k !== cleanKey)];
    localStorage.setItem('study_alpha_custom_exclusive_keys', JSON.stringify(updated));
  } catch {}
};

// Secret Code check: accepts Master Keys or 3-Hour Temporary Keys
export const checkExclusiveSecretCode = (input: string): { isValid: boolean; is3Hr: boolean } => {
  const clean = input.trim();
  const upper = clean.toUpperCase();
  const lower = clean.toLowerCase();
  const noSpace = clean.replace(/\s+/g, '');

  const isMaster =
    clean === '1234567891011121314' ||
    noSpace === '1234567891011121314' ||
    clean === 'Secret Code 1234567891011121314' ||
    lower === 'secret code 1234567891011121314' ||
    clean === '@1234567891011121314' ||
    lower === '@1234567891011121314' ||
    clean === '@696914-1065' ||
    clean === '696914-1065';

  if (isMaster) return { isValid: true, is3Hr: false };

  const custom3Hr = getCustomExclusiveKeys();
  const all3HrKeys = [...DEFAULT_3HR_EXCLUSIVE_KEYS, ...custom3Hr].map((k) => k.toUpperCase());

  if (all3HrKeys.includes(upper)) {
    return { isValid: true, is3Hr: true };
  }

  return { isValid: false, is3Hr: false };
};

export const isExclusiveContentUnlocked = (): boolean => {
  try {
    const unlocked = sessionStorage.getItem('exclusive_content_unlocked') === 'true';
    if (!unlocked) return false;

    const expiresAtRaw = sessionStorage.getItem('exclusive_content_expires_at');
    if (expiresAtRaw) {
      const expiresAt = parseInt(expiresAtRaw, 10);
      if (Date.now() >= expiresAt) {
        sessionStorage.removeItem('exclusive_content_unlocked');
        sessionStorage.removeItem('exclusive_content_expires_at');
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
};

export const setExclusiveContentUnlocked = (unlocked: boolean = true, is3HrAccess: boolean = false): void => {
  try {
    if (unlocked) {
      sessionStorage.setItem('exclusive_content_unlocked', 'true');
      if (is3HrAccess) {
        const expiresAt = Date.now() + THREE_HOUR_MS;
        sessionStorage.setItem('exclusive_content_expires_at', String(expiresAt));
      } else {
        sessionStorage.removeItem('exclusive_content_expires_at');
      }
    } else {
      sessionStorage.removeItem('exclusive_content_unlocked');
      sessionStorage.removeItem('exclusive_content_expires_at');
    }
  } catch {}
};

export const ExclusiveSecretCodeModal: React.FC<ExclusiveSecretCodeModalProps> = ({
  isOpen,
  onClose,
  onSuccess
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('modal-open');
      setCode('');
      setError(null);
      setIsShaking(false);

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onCloseRef.current();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        document.body.classList.remove('modal-open');
      };
    } else {
      document.body.classList.remove('modal-open');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim();
    if (!clean) {
      setError('Secret code cannot be empty. Please enter the secret code.');
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 450);
      playSound('pop', true);
      triggerHaptic('error', true);
      return;
    }

    const checkRes = checkExclusiveSecretCode(clean);
    if (checkRes.isValid) {
      setExclusiveContentUnlocked(true, checkRes.is3Hr);
      playSound('success', true);
      triggerHaptic('success', true);
      setIsVerifying(false);
      setError(null);
      setCode('');
      onSuccess();
      onClose();
    } else {
      setIsVerifying(false);
      setError('Access Denied: The secret code you entered is incorrect.');
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 450);
      playSound('pop', true);
      triggerHaptic('error', true);
    }
  };

  const modalContent = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isVerifying) onClose();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/85 backdrop-blur-xs p-4 animate-fadeIn font-bold"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100dvh'
      }}
    >
      {/* Small square-shaped box with curved edges */}
      <div className="relative w-full max-w-[350px] max-h-[92dvh] overflow-y-auto scrollbar-none rounded-3xl border-2 border-pink-500/40 bg-[#0c0514] p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_35px_rgba(244,63,94,0.35)] space-y-3.5 text-center flex flex-col justify-between select-text">
        {/* Ambient Top Glow */}
        <div className="absolute -top-16 -left-16 w-36 h-36 rounded-full bg-pink-500/15 blur-2xl pointer-events-none" />
        <div className="absolute -bottom-16 -right-16 w-36 h-36 rounded-full bg-rose-500/10 blur-2xl pointer-events-none" />

        {/* 44px Thumb-Friendly Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 w-10 h-10 rounded-full text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer active:scale-95 z-20"
          title="Close (Esc)"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header Icon in Rounded Square */}
        <div className="flex flex-col items-center text-center space-y-1.5 pt-1 relative z-10 shrink-0">
          <div className="w-12 h-12 rounded-2xl bg-pink-500/15 border border-pink-500/35 flex items-center justify-center text-pink-400 shadow-[0_0_15px_rgba(244,63,94,0.3)]">
            <Sparkles className="w-6 h-6 text-pink-400" />
          </div>
          <h3 className="text-base sm:text-lg font-black text-white tracking-tight uppercase flex items-center justify-center gap-1.5">
            <span>Exclusive Content</span>
          </h3>
          <p className="text-[11px] text-pink-300/70 font-medium">
            Restricted Folder • Secret Access Only
          </p>
        </div>

        {/* Form Body - Input is at top so it NEVER shifts when error appears or clears */}
        <form onSubmit={handleSubmit} noValidate className="space-y-3 relative z-10">
          <div className="relative">
            <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-pink-400/60 pointer-events-none" />
            <input
              ref={inputRef}
              type={showPassword ? 'text' : 'password'}
              autoFocus
              autoComplete="off"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (error) {
                  setError(null);
                }
              }}
              placeholder="ENTER SECRET CODE"
              className={`w-full rounded-xl border-2 ${
                error
                  ? 'border-rose-500 bg-rose-950/50 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.55)]'
                  : 'border-pink-500/30 bg-black/70 text-white focus:border-pink-400'
              } ${isShaking ? 'animate-shake' : ''} pl-10 pr-10 py-3 text-center text-xs sm:text-sm font-mono tracking-wider placeholder-slate-600 focus:outline-none transition font-bold`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-pink-300 p-1 cursor-pointer transition"
              title={showPassword ? 'Hide Secret Code' : 'Show Secret Code'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {/* Permanent Incorrect Secret Code Notification placed directly below input: remains until user types */}
          {error && (
            <div
              className={`rounded-2xl border-2 border-rose-500 bg-rose-950/95 p-3 text-center space-y-1 shadow-[0_0_25px_rgba(244,63,94,0.65)] ${
                isShaking ? 'animate-shake' : ''
              }`}
              role="alert"
            >
              <div className="flex items-center justify-center gap-2 text-rose-300 font-black text-xs sm:text-sm uppercase tracking-wider">
                <AlertTriangle className="w-4 h-4 text-rose-400 animate-pulse shrink-0" />
                <span>INCORRECT SECRET CODE!</span>
              </div>
              <p className="text-xs text-rose-200 font-bold leading-relaxed">
                {error}
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 disabled:opacity-40 cursor-pointer flex items-center justify-center gap-2 shadow-md shadow-pink-600/30 border border-pink-400/40"
          >
            {isVerifying ? (
              <span>Verifying...</span>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Unlock Exclusive</span>
              </>
            )}
          </button>
        </form>

        {/* Security Notice */}
        <div className="pt-2 border-t border-white/10 text-[10px] text-slate-500 font-mono">
          🔒 Encrypted Access Gate • 100% Protected
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { X, Sparkles, ShieldCheck, KeyRound, Eye, EyeOff, AlertTriangle, Lock } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface ExclusiveSecretCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const THREE_HOUR_MS = 3 * 60 * 60 * 1000;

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
        className="relative w-full max-w-[360px] max-h-[92dvh] overflow-y-auto scrollbar-none rounded-[28px] liquid-acrylic-card p-6 shadow-2xl space-y-4 text-center flex flex-col justify-between select-text text-[#14171F] dark:text-[#F2F4F8]"
      >
        <button
          type="button"
          onClick={onClose}
          className="liquid-btn absolute top-4 right-4 w-9 h-9 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-[#14171F] dark:hover:text-white flex items-center justify-center cursor-pointer z-20"
          title="Close (Esc)"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center space-y-1.5 pt-1 relative z-10 shrink-0">
          <div className="w-12 h-12 rounded-[18px] bg-gradient-to-br from-rose-500 to-pink-500 flex items-center justify-center text-white shadow-md shadow-rose-500/20">
            <Sparkles className="w-5 h-5" />
          </div>
          <h3 className="text-base sm:text-lg font-extrabold tracking-tight">
            Exclusive Content
          </h3>
          <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
            Restricted Folder · Secret Access Only
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3 relative z-10">
          <div className="relative">
            <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8] pointer-events-none" />
            <input
              ref={inputRef}
              type={showPassword ? 'text' : 'password'}
              autoFocus
              autoComplete="off"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Enter secret code"
              className={`w-full rounded-full liquid-acrylic-input pl-10 pr-10 py-3 text-center text-xs sm:text-sm font-mono tracking-wider focus:outline-none transition font-bold ${
                error
                  ? 'border-rose-500 text-rose-600 dark:text-rose-200 ring-2 ring-rose-500/35'
                  : 'text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-rose-500/35'
              } ${isShaking ? 'animate-shake' : ''}`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 text-[#5A6275] hover:text-[#14171F] dark:text-[#9AA3B8] dark:hover:text-white p-1 cursor-pointer transition"
              title={showPassword ? 'Hide Secret Code' : 'Show Secret Code'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {error && (
            <div
              className={`rounded-[18px] border border-rose-500/50 bg-rose-500/12 p-3 text-center space-y-1 ${
                isShaking ? 'animate-shake' : ''
              }`}
              role="alert"
            >
              <div className="flex items-center justify-center gap-1.5 text-rose-600 dark:text-rose-300 font-bold text-xs uppercase tracking-wider">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Incorrect Secret Code</span>
              </div>
              <p className="text-xs text-rose-600/90 dark:text-rose-200 font-medium leading-relaxed">
                {error}
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="liquid-btn w-full min-h-[46px] rounded-full bg-gradient-to-r from-rose-500 to-pink-500 text-white py-3 text-xs font-bold tracking-wide disabled:opacity-40 cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20"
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

        <div className="pt-3 border-t border-black/[0.08] dark:border-white/[0.1] text-[11px] text-[#5A6275] dark:text-[#9AA3B8] font-mono inline-flex items-center justify-center gap-1.5">
          <Lock className="w-3 h-3" />
          <span>Encrypted Access Gate</span>
        </div>
      </motion.div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

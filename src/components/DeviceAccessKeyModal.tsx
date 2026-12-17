import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X, ShieldCheck, KeyRound, AlertCircle } from 'lucide-react';
import {
  detectUserDeviceName,
  getDetectedDeviceNameSync,
  verifyAndLockKeyOnline
} from '../utils/deviceKeyVerification';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';
import { useModalScrollLock } from '../utils/useModalScrollLock';


interface DeviceAccessKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  targetTitle?: string;
}

export const DeviceAccessKeyModal: React.FC<DeviceAccessKeyModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  targetTitle
}) => {
  const { uiMode } = useStudy();
  const isOldUi = uiMode === 'old';
  const isVerifiedGoogleUser = true;
  const [deviceName, setDeviceName] = useState<string>(getDetectedDeviceNameSync);
  const [keyCode, setKeyCode] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [needsGoogleSignIn, setNeedsGoogleSignIn] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string>('');
  const [isShaking, setIsShaking] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isVerifyingRef = useRef(isVerifying);
  isVerifyingRef.current = isVerifying;

  useModalScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    setKeyCode('');
    setErrorMessage('');
    setNeedsGoogleSignIn(!isVerifiedGoogleUser);
    setIsSuccess(false);
    setSuccessMessage('');
    setIsShaking(false);

    detectUserDeviceName().then((detected) => {
      setDeviceName(detected);
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isVerifyingRef.current) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isVerifiedGoogleUser]);

  useEffect(() => {
    if (isVerifiedGoogleUser && needsGoogleSignIn) {
      setNeedsGoogleSignIn(false);
      if (errorMessage.toLowerCase().includes('sign in with google')) {
        setErrorMessage('');
      }
    }
  }, [isVerifiedGoogleUser, needsGoogleSignIn, errorMessage]);

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanKey = keyCode.trim();
    if (!cleanKey) {
      setErrorMessage('Key code cannot be empty. Please enter your SA-PRO key code.');
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 450);
      playSound('pop', true);
      triggerHaptic('error', true);
      inputRef.current?.focus();
      return;
    }

    setIsVerifying(true);

    try {
      const result = await verifyAndLockKeyOnline(cleanKey, deviceName);

      if (result.success) {
        setErrorMessage('');
        setIsSuccess(true);
        setSuccessMessage(
          result.verification?.durationType === 'LIFETIME'
            ? result.message ||
              'Lifetime VIP unlocked! Aarambh Batch & MPS Works are unlocked forever.'
            : 'Verified! Unlocking content...'
        );
        playSound('success', true);
        triggerHaptic('success', true);
        setIsVerifying(false);
        onSuccess();
      } else {
        setIsVerifying(false);
        if (result.requiresAuth) {
          setNeedsGoogleSignIn(true);
        }
        const msg =
          result.message === 'code expired'
            ? 'This key code has expired. Please request a fresh SA-PRO access key.'
            : result.message || 'The key code you entered is invalid. Please check and try again.';
        setErrorMessage(msg);
        setIsShaking(true);
        setTimeout(() => setIsShaking(false), 450);
        playSound('pop', true);
        triggerHaptic('error', true);
      }
    } catch {
      setIsVerifying(false);
      setErrorMessage('The key code you entered is invalid. Please check and try again.');
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 450);
      playSound('pop', true);
      triggerHaptic('error', true);
    }
  };

  const whatsappMessage = encodeURIComponent(
    'Hello, I need an SA-PRO access key for Study Alpha pro.'
  );
  const whatsappUrl = `https://wa.me/918249953796?text=${whatsappMessage}`;

  const modalContent = (
    <AnimatePresence>
      {isOpen &&
        (isOldUi ? (
          <motion.div
            key="device-key-old"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            data-modal-root="true"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isVerifying) {
                onClose();
              }
            }}
            className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 font-sans text-zinc-100 overflow-hidden overscroll-none"
          >
            <div
              aria-hidden="true"
              data-accent="sapro"
              className="premium-keycode-backdrop"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 14, filter: 'blur(16px)' }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.96, y: 10, filter: 'blur(12px)' }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              data-accent="sapro"
              data-modal-card="true"
              className="relative z-10 my-auto w-full max-w-[376px] max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none rounded-[24px] premium-keycode-modal p-5 sm:p-6 space-y-4 select-text"
            >
        <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                1-Key-Per-Device Protected
              </div>
              <h3 className="text-base font-extrabold text-white leading-tight truncate">
                Access Key Code
              </h3>
              {targetTitle && (
                <p className="text-[11px] text-zinc-400 font-mono truncate mt-0.5">
                  {targetTitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
            title="Close (Esc)"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>



        <form onSubmit={handleVerify} noValidate className="space-y-3">
          <div className="relative">
            <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={keyCode}
              onChange={(e) => {
                setKeyCode(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
              placeholder="ENTER SA-PRO KEY"
              className={`w-full rounded-xl bg-[#09090B] border pl-10 pr-4 py-2.5 text-center text-sm font-mono tracking-wider uppercase font-bold text-white placeholder:text-zinc-500 focus:outline-none transition-colors ${
                errorMessage
                  ? 'border-rose-500 text-rose-200 focus:border-rose-400'
                  : 'border-zinc-800 focus:border-emerald-500'
              } ${isShaking ? 'animate-shake' : ''}`}
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className={`rounded-xl border border-rose-500/45 bg-rose-950/40 p-3 text-center space-y-1 ${
                isShaking ? 'animate-shake' : ''
              }`}
            >
              <div className="flex items-center justify-center gap-1.5 text-rose-300 font-bold text-xs uppercase tracking-wider">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Incorrect Key Code</span>
              </div>
              <p className="text-xs text-rose-200/90 font-medium leading-relaxed">
                {errorMessage}
              </p>
            </div>
          )}

          {isSuccess && (
            <div className="rounded-xl bg-emerald-950/45 border border-emerald-500/40 p-2.5 text-center text-xs text-emerald-300 font-bold">
              {successMessage || 'Verified! Unlocking content...'}
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying || isSuccess}
            className="no-liquid w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black py-2.5 text-xs font-bold uppercase tracking-wide disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 transition-colors shadow-[0_4px_14px_rgba(16,185,129,0.28)]"
          >
            {isVerifying ? (
              <span>Verifying...</span>
            ) : isSuccess ? (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Unlocked</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Access</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-3 border-t border-zinc-800 text-[11px] text-amber-300/90 font-medium leading-relaxed text-center">
          <span>! If you dont have keys contact :- </span>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-emerald-400 underline font-bold transition"
          >
            8249953796
          </a>
          <span> whatsapp only .</span>
        </div>
          </motion.div>
        </motion.div>
      ) : (
        <motion.div
          key="device-key-light"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          data-modal-root="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isVerifying) {
              onClose();
            }
          }}
          className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 font-bold overflow-hidden overscroll-none"
        >
          <div
            aria-hidden="true"
            data-accent="sapro"
            className="premium-keycode-backdrop"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14, filter: 'blur(16px)' }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96, y: 10, filter: 'blur(12px)' }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            data-accent="sapro"
            data-modal-card="true"
            className="relative z-10 my-auto w-full max-w-[368px] max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none rounded-[28px] premium-keycode-modal p-6 space-y-4 text-center flex flex-col justify-between select-text text-[#14171F] dark:text-[#F2F4F8]"
          >
        <button
          type="button"
          onClick={onClose}
          className="liquid-btn absolute top-4 right-4 w-9 h-9 rounded-full premium-keycode-btn-secondary text-[#5A6275] dark:text-slate-300 hover:text-[#14171F] dark:hover:text-white flex items-center justify-center cursor-pointer z-20"
          title="Close (Esc)"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center space-y-1.5 pt-1 relative z-10 shrink-0">
          <div className="w-12 h-12 rounded-[18px] bg-gradient-to-br from-sky-500 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-sky-500/25">
            <KeyRound className="w-5 h-5" />
          </div>

          <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-[#14171F] dark:text-[#F2F4F8]">
            Access Key Code
          </h3>

          <p className="text-[11px] font-mono font-bold tracking-wide text-sky-600 dark:text-sky-400">
            1-Key-Per-Device Protected
          </p>

          {targetTitle && (
            <p className="text-[11px] text-[#5A6275] dark:text-slate-400 font-mono truncate max-w-[240px]">
              {targetTitle}
            </p>
          )}
        </div>



        <form onSubmit={handleVerify} noValidate className="space-y-3 relative z-10">
          <div className="relative">
            <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A6275] dark:text-slate-400 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={keyCode}
              onChange={(e) => {
                setKeyCode(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
              placeholder="ENTER SA-PRO KEY"
              className={`w-full rounded-full premium-keycode-input pl-10 pr-4 py-3 text-center text-xs sm:text-sm font-mono tracking-wider focus:outline-none transition uppercase font-bold ${
                errorMessage
                  ? '!border-rose-500 text-rose-600 dark:text-rose-200 ring-2 ring-rose-500/35'
                  : 'text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-slate-400 focus:ring-2 focus:ring-sky-500/35'
              } ${isShaking ? 'animate-shake' : ''}`}
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className={`rounded-[18px] border border-rose-500/50 bg-rose-500/12 p-3 text-center space-y-1 ${
                isShaking ? 'animate-shake' : ''
              }`}
            >
              <div className="flex items-center justify-center gap-1.5 text-rose-600 dark:text-rose-300 font-bold text-xs uppercase tracking-wider">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Incorrect Key Code</span>
              </div>
              <p className="text-xs text-rose-600/90 dark:text-rose-200 font-medium leading-relaxed">
                {errorMessage}
              </p>
            </div>
          )}

          {isSuccess && (
            <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 p-2.5 text-center text-xs text-emerald-700 dark:text-emerald-300 font-bold">
              {successMessage || 'Verified! Unlocking content...'}
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying || isSuccess}
            className="liquid-btn w-full min-h-[46px] rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white py-3 text-xs font-bold tracking-wide disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-sky-500/25"
          >
            {isVerifying ? (
              <span>Verifying...</span>
            ) : isSuccess ? (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Unlocked</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Access</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-3 border-t border-black/[0.08] dark:border-white/[0.1] text-[11px] text-amber-700 dark:text-amber-300 font-semibold leading-tight relative z-10">
          <span>! If you dont have keys contact :- </span>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-emerald-600 dark:text-emerald-400 underline font-bold transition"
          >
            8249953796
          </a>
          <span> whatsapp only .</span>
        </div>
      </motion.div>
    </motion.div>
      ))}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

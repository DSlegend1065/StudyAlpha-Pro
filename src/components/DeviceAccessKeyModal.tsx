import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { X, ShieldCheck, KeyRound, AlertCircle } from 'lucide-react';
import {
  detectUserDeviceName,
  getDetectedDeviceNameSync,
  verifyAndLockKeyOnline
} from '../utils/deviceKeyVerification';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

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
  const [deviceName, setDeviceName] = useState<string>(getDetectedDeviceNameSync);
  const [keyCode, setKeyCode] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [isShaking, setIsShaking] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isVerifyingRef = useRef(isVerifying);
  isVerifyingRef.current = isVerifying;

  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('modal-open');
      setKeyCode('');
      setErrorMessage('');
      setIsSuccess(false);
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
        document.body.classList.remove('modal-open');
      };
    } else {
      document.body.classList.remove('modal-open');
    }
  }, [isOpen]);

  if (!isOpen) return null;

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
        playSound('success', true);
        triggerHaptic('success', true);
        setIsVerifying(false);
        onSuccess();
      } else {
        setIsVerifying(false);
        const msg =
          result.message === 'code expired'
            ? 'This key code has expired or is bound to another device.'
            : 'The key code you entered is invalid. Please check and try again.';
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
    `Hello, I need an SA-PRO key for my device: ${deviceName}`
  );
  const whatsappUrl = `https://wa.me/918249953796?text=${whatsappMessage}`;

  const modalContent = (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isVerifying) {
          onClose();
        }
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
          <div className="w-12 h-12 rounded-[18px] bg-gradient-to-br from-sky-500 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
            <KeyRound className="w-5 h-5" />
          </div>

          <h3 className="text-base font-extrabold tracking-tight">
            Access Key Code
          </h3>

          <div className="inline-block mx-auto max-w-full">
            <span className="text-[10px] font-mono font-bold text-sky-700 dark:text-sky-300 liquid-acrylic-tile px-3 py-1 rounded-full truncate max-w-[240px] inline-block">
              Device: {deviceName}
            </span>
          </div>

          {targetTitle && (
            <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] font-mono truncate max-w-[240px]">
              {targetTitle}
            </p>
          )}
        </div>

        <form onSubmit={handleVerify} noValidate className="space-y-3 relative z-10">
          <div className="relative">
            <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8] pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              autoFocus
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={keyCode}
              onChange={(e) => {
                setKeyCode(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
              placeholder="ENTER SA-PRO KEY"
              className={`w-full rounded-full liquid-acrylic-input pl-10 pr-4 py-3 text-center text-xs sm:text-sm font-mono tracking-wider focus:outline-none transition uppercase font-bold ${
                errorMessage
                  ? 'border-rose-500 text-rose-600 dark:text-rose-200 ring-2 ring-rose-500/35'
                  : 'text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35'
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
            <div className="rounded-full bg-emerald-500/15 border border-emerald-500/35 p-2.5 text-center text-xs text-emerald-700 dark:text-emerald-300 font-bold">
              Verified! Unlocking content...
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying || isSuccess}
            className="liquid-btn w-full min-h-[46px] rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white py-3 text-xs font-bold tracking-wide disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20"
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
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

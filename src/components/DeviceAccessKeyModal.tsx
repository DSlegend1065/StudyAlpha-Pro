import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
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

      // Silent Background Device Name Detection (Strictly Device Name Only)
      detectUserDeviceName().then((detected) => {
        setDeviceName(detected);
      });

      // PC Keyboard Listener: Escape key to dismiss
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
      className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/85 backdrop-blur-xs p-4 animate-fadeIn font-bold"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100dvh'
      }}
    >
      {/* Small, Square-Shaped Box with Curved Edges */}
      <div className="relative w-full max-w-[350px] max-h-[92dvh] overflow-y-auto scrollbar-none rounded-3xl border border-white/20 bg-[#070b18] p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.85),0_0_35px_rgba(0,242,254,0.2)] space-y-3.5 text-center flex flex-col justify-between select-text">
        {/* Ambient Top Glow */}
        <div className="absolute -top-16 -left-16 w-36 h-36 rounded-full bg-cyan-500/15 blur-2xl pointer-events-none" />
        <div className="absolute -bottom-16 -right-16 w-36 h-36 rounded-full bg-blue-500/10 blur-2xl pointer-events-none" />

        {/* 44px Thumb-Friendly Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 w-10 h-10 rounded-full text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer active:scale-95 z-20"
          title="Close (Esc)"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header Icon in Rounded Square (Matching Admin Box Style) */}
        <div className="flex flex-col items-center text-center space-y-1.5 pt-1 relative z-10 shrink-0">
          <div className="w-11 h-11 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-sm">
            <KeyRound className="w-5 h-5" />
          </div>

          <h3 className="text-sm sm:text-base font-black text-white tracking-tight uppercase">
            Access Key Code
          </h3>

          {/* Detected Device Name Pill */}
          <div className="inline-block mx-auto max-w-full">
            <span className="text-[10px] font-mono font-bold text-cyan-400 bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-cyan-500/25 truncate max-w-[240px] inline-block">
              Device: {deviceName}
            </span>
          </div>

          {targetTitle && (
            <p className="text-[10px] text-slate-400 font-mono truncate max-w-[240px]">
              {targetTitle}
            </p>
          )}
        </div>

        {/* Key Form (Input at top so it NEVER shifts when errors appear/clear) */}
        <form onSubmit={handleVerify} noValidate className="space-y-3 relative z-10">
          <div className="relative">
            <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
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
                if (errorMessage) {
                  setErrorMessage('');
                }
              }}
              placeholder="ENTER SA-PRO KEY"
              className={`w-full rounded-xl border-2 ${
                errorMessage
                  ? 'border-rose-500 bg-rose-950/60 text-rose-100 shadow-[0_0_22px_rgba(244,63,94,0.6)] ring-2 ring-rose-500/40'
                  : 'border-white/15 bg-black/60 text-white focus:border-cyan-400'
              } ${isShaking ? 'animate-shake' : ''} pl-10 pr-4 py-2.5 text-center text-xs sm:text-sm font-mono tracking-wider placeholder-slate-600 focus:outline-none transition uppercase font-bold`}
            />
          </div>

          {/* Permanent Incorrect Key Code Reminder Alert: remains permanently until user types */}
          {errorMessage && (
            <div
              role="alert"
              className={`rounded-2xl border-2 border-rose-500 bg-gradient-to-b from-rose-950 to-[#20050e] p-3.5 text-center space-y-1.5 shadow-[0_0_30px_rgba(244,63,94,0.7)] ${
                isShaking ? 'animate-shake' : ''
              }`}
            >
              <div className="flex items-center justify-center gap-2 text-rose-300 font-black text-xs sm:text-sm uppercase tracking-wider">
                <span className="text-base leading-none">⚠️</span>
                <span>INCORRECT KEY CODE!</span>
              </div>
              <p className="text-xs text-rose-100 font-bold leading-relaxed">
                {errorMessage}
              </p>
            </div>
          )}

          {isSuccess && (
            <div className="rounded-xl bg-emerald-500/20 border border-emerald-500/30 p-2 text-center text-xs text-emerald-300 font-bold animate-bounce">
              Verified! Unlocking content...
            </div>
          )}

          <button
            type="submit"
            onClick={handleVerify}
            disabled={isVerifying || isSuccess}
            className="w-full min-h-[46px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 shadow-md shadow-cyan-400/20"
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

        {/* Mandatory Contact Footer (Exact required text & WhatsApp link) */}
        <div className="pt-2.5 border-t border-white/10 text-[11px] text-amber-400 font-bold leading-tight relative z-10">
          <span>! If you dont have keys contact :- </span>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-emerald-400 underline hover:text-emerald-300 transition"
          >
            8249953796
          </a>
          <span> whatsapp only .</span>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

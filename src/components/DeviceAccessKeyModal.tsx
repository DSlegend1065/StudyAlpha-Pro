import React, { useState, useEffect } from 'react';
import { Lock, X, ArrowRight, ShieldCheck, AlertCircle } from 'lucide-react';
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

  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('modal-open');
      setKeyCode('');
      setErrorMessage('');
      setIsSuccess(false);

      // Silent Background Device Name Detection (Strictly Device Name Only)
      detectUserDeviceName().then((detected) => {
        setDeviceName(detected);
      });

      // PC Keyboard Listener: Escape key to dismiss
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isVerifying) {
          onClose();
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
  }, [isOpen, isVerifying, onClose]);

  if (!isOpen) return null;

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanKey = keyCode.trim();
    if (!cleanKey) {
      setErrorMessage('incorrect key code');
      playSound('pop', true);
      triggerHaptic('error', true);
      return;
    }

    setErrorMessage('');
    setIsVerifying(true);

    try {
      const result = await verifyAndLockKeyOnline(cleanKey, deviceName);

      if (result.success) {
        setIsSuccess(true);
        playSound('success', true);
        triggerHaptic('success', true);

        setTimeout(() => {
          setIsVerifying(false);
          onSuccess();
        }, 400);
      } else {
        setIsVerifying(false);
        setErrorMessage(result.message || 'incorrect key code');
        playSound('pop', true);
        triggerHaptic('error', true);
      }
    } catch {
      setIsVerifying(false);
      setErrorMessage('incorrect key code');
      playSound('pop', true);
      triggerHaptic('error', true);
    }
  };

  const whatsappMessage = encodeURIComponent(
    `Hello, I need an SA-PRO key for my device: ${deviceName}`
  );
  const whatsappUrl = `https://wa.me/918249953796?text=${whatsappMessage}`;

  return (
    <div
      data-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isVerifying) {
          onClose();
        }
      }}
      className="study-modal-overlay fixed inset-0 w-screen h-[100dvh] z-[2147483647] flex items-center justify-center p-3 sm:p-4 select-none"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100dvh',
        backgroundColor: 'rgba(9, 13, 22, 0.88)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        zIndex: 2147483647
      }}
    >
      {/* Centered Glassmorphic Modal Box with Mobile Safe Max-Height & Scrolling */}
      <div
        className="study-modal-box relative w-full max-w-[420px] max-h-[92dvh] overflow-y-auto rounded-3xl border border-white/12 bg-[#141b2d]/95 text-slate-100 p-5 sm:p-8 text-center flex flex-col shadow-[0_25px_60px_rgba(0,0,0,0.85),0_0_35px_rgba(59,130,246,0.25)] animate-scaleUp scrollbar-none"
      >
        {/* Ambient Top Glow */}
        <div className="absolute -top-20 -left-20 w-56 h-56 rounded-full bg-blue-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-20 -right-20 w-56 h-56 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />

        {/* 44px Mobile Thumb-Friendly Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 z-20 w-11 h-11 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-400 hover:text-white transition cursor-pointer active:scale-95"
          title="Close (Esc)"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="space-y-4 relative z-10 pt-1">
          {/* Detected Device Name Pill */}
          <div className="inline-block mx-auto max-w-full">
            <div className="px-3.5 py-1 rounded-full bg-blue-500/15 border border-blue-500/35 text-blue-400 text-xs font-semibold truncate max-w-[280px]">
              Device: {deviceName}
            </div>
          </div>

          {/* Modal Header */}
          <div className="space-y-1">
            <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Enter Access Key Code
            </h3>
            <p className="text-xs text-slate-400 font-medium">
              1 Key = 1 Device Only (No Proxy)
            </p>
          </div>

          {targetTitle && (
            <div className="text-[11px] text-blue-300 font-mono bg-blue-950/40 border border-blue-500/25 px-2.5 py-1 rounded-lg truncate">
              {targetTitle}
            </div>
          )}

          {/* Key Form */}
          <form onSubmit={handleVerify} className="space-y-3 pt-1">
            <div className="relative">
              <input
                type="text"
                required
                autoFocus
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                placeholder="SA-PRO-XXXXXX"
                value={keyCode}
                onChange={(e) => {
                  setKeyCode(e.target.value.trim());
                  setErrorMessage('');
                }}
                className="w-full text-center tracking-[1.5px] font-mono font-bold uppercase rounded-xl border border-white/15 bg-[#0f172a] px-4 py-3.5 text-sm sm:text-base text-white placeholder-slate-500 focus:border-blue-400 focus:outline-none transition-colors shadow-inner"
              />
            </div>

            {/* Error Message Area (Exact Messages: "incorrect key code" / "code expired") */}
            <div className="min-h-[22px] flex items-center justify-center">
              {errorMessage && (
                <div className="flex items-center gap-1.5 text-xs text-rose-500 font-bold animate-shake">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}
              {isSuccess && (
                <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-bold animate-bounce">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Verified! Unlocking content...</span>
                </div>
              )}
            </div>

            {/* Verify Button - min 48px height for thumb tap */}
            <button
              type="submit"
              disabled={isVerifying || isSuccess}
              className="w-full min-h-[48px] py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-bold text-sm tracking-wide shadow-lg shadow-emerald-500/25 transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95 disabled:opacity-60"
            >
              <span>{isVerifying ? 'Verifying...' : isSuccess ? 'Unlocked' : 'Verify & Open'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Mandatory Contact Footer (Exact required text & WhatsApp link) */}
          <div className="pt-3.5 border-t border-white/12 text-xs sm:text-[13px] text-amber-400 font-medium leading-relaxed">
            <span>! If you dont have keys contact :- </span>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-emerald-400 font-bold underline hover:text-emerald-300 transition px-1 py-0.5 rounded active:bg-emerald-500/10"
            >
              8249953796
            </a>
            <span> whatsapp only .</span>
          </div>
        </div>
      </div>
    </div>
  );
};

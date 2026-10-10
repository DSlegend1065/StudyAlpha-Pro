import React, { useState } from 'react';
import {
  Key,
  Shield,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  X,
  Tv,
  Mail,
  LogOut
} from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import { TelegramIcon } from './TelegramIcon';
import { useAuth } from '../context/AuthContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';


interface ActivationKeyModalProps {
  isOpen: boolean;
  onClose?: () => void;
  onComplete?: () => void;
  onOpenAdModal?: () => void;
  onOpenAdminPortal?: () => void;
  isGate?: boolean;
}

export const ActivationKeyModal: React.FC<ActivationKeyModalProps> = ({
  isOpen,
  onClose,
  onComplete,
  onOpenAdModal,
  onOpenAdminPortal,
  isGate = false
}) => {
  const {
    redeemActivationKey,
    unlockAdminWithCode,
    soundEnabled,
    hapticsEnabled,
    openSignInBox,
    logout
  } = useAuth();

  // 'key' = unified key code card, 'admin' = new dedicated admin verification page area
  const [viewMode, setViewMode] = useState<'key' | 'admin'>('key');

  const [keyCode, setKeyCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Admin verification state
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  if (!isOpen) return null;

  // Handle standard key code verification
  const handleKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = keyCode.trim().toUpperCase();

    if (!cleanKey) {
      setErrorMsg('Please enter an activation key code.');
      triggerHaptic('error', hapticsEnabled);
      playSound('wrong', soundEnabled);
      return;
    }

    // Direct Admin code entry inside key box
    if (cleanKey === '8249953796' || cleanKey === 'ADMIN-SUPER-ACCESS-8249953796') {
      playSound('complete', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      setLoading(true);
      await unlockAdminWithCode(cleanKey);
      setLoading(false);
      setSuccessMsg('Admin Access Unlocked!');
      setTimeout(() => {
        if (onOpenAdminPortal) onOpenAdminPortal();
        if (onClose) onClose();
      }, 400);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const res = await redeemActivationKey(cleanKey);
      if (res.success) {
        playSound('complete', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        setSuccessMsg(res.message);
        setKeyCode('');
        setTimeout(() => {
          if (onComplete) onComplete();
          if (onClose) onClose();
        }, 800);
      } else {
        playSound('wrong', soundEnabled);
        triggerHaptic('error', hapticsEnabled);
        setErrorMsg(res.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error verifying activation key code.';
      setErrorMsg(msg);
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setLoading(false);
    }
  };

  // Handle Admin Passcode verification from the dedicated clean admin page area
  const handleAdminVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = adminPasscode.trim();

    if (!cleanCode) {
      setAdminError('Please enter passcode.');
      triggerHaptic('error', hapticsEnabled);
      playSound('wrong', soundEnabled);
      return;
    }

    if (cleanCode !== '8249953796' && cleanCode !== 'ADMIN-SUPER-ACCESS-8249953796' && cleanCode !== '691469') {
      setAdminError('Invalid passcode! Access denied.');
      triggerHaptic('error', hapticsEnabled);
      playSound('wrong', soundEnabled);
      return;
    }

    setAdminLoading(true);
    setAdminError(null);
    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const res = await unlockAdminWithCode(cleanCode);
      if (res.success) {
        sessionStorage.setItem('study_alpha_admin_pin_unlocked', 'true');
        playSound('complete', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        setAdminPasscode('');
        setTimeout(() => {
          if (onOpenAdminPortal) onOpenAdminPortal();
          if (onClose) onClose();
        }, 300);
      } else {
        playSound('wrong', soundEnabled);
        triggerHaptic('error', hapticsEnabled);
        setAdminError(res.message);
      }
    } catch {
      setAdminError('Failed to verify.');
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/85 backdrop-blur-2xl p-3.5 sm:p-4 overflow-y-auto select-none font-sans">
      
      {/* VIEW 1: ONE COMPLETE COMPACT BOX GROUPING ALL KEY CODE ELEMENTS */}
      {viewMode === 'key' ? (
        <div className="relative w-full max-w-[350px] sm:max-w-[370px] max-h-[92vh] overflow-y-auto rounded-[26px] border border-slate-700/60 bg-[#0c1322]/98 backdrop-blur-2xl p-5 sm:p-6 shadow-[0_25px_60px_rgba(0,0,0,0.95),0_0_40px_rgba(0,210,255,0.22)] text-slate-100 flex flex-col my-auto transition-all duration-200">
          
          {/* Specular Refraction Top Line */}
          <div className="pointer-events-none absolute -top-px left-8 right-8 h-[1.5px] bg-gradient-to-r from-transparent via-cyan-400/80 to-transparent shadow-[0_0_12px_#00d2ff]" />

          {/* Optional Close Button */}
          {!isGate && onClose && (
            <button
              onClick={onClose}
              className="absolute top-3.5 right-3.5 rounded-full p-1 text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer z-20"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* 1. Header (Compact) */}
          <div className="flex flex-col items-center text-center mb-3 relative z-10">
            <div className="relative mb-1.5 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 shadow-md border border-cyan-300/40">
              <Key className="w-5 h-5 text-white" />
            </div>

            <h2 className="text-sm font-black tracking-wide text-white font-sans">
              Activation Key Code
            </h2>
            <p className="text-[10.5px] text-slate-400 font-medium">
              Enter key to unlock access
            </p>
          </div>

          {/* Error Message */}
          {errorMsg && (
            <div className="mb-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 p-2 text-[11px] text-rose-300 flex items-start justify-between gap-1.5 z-10">
              <div className="flex items-start gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-snug break-words">{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-rose-400 hover:text-white p-0.5 rounded transition shrink-0 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Success Message */}
          {successMsg && (
            <div className="mb-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-2 text-[11px] text-emerald-300 flex items-start gap-1.5 z-10">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span className="leading-snug break-words">{successMsg}</span>
            </div>
          )}

          {/* 2. Key Code Form (Clean & Compact) */}
          <form onSubmit={handleKeySubmit} className="space-y-2.5 relative z-10">
            <div className="relative">
              <Key className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={keyCode}
                onChange={(e) => {
                  setKeyCode(e.target.value.toUpperCase());
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Enter Key Code"
                className="w-full rounded-xl border border-slate-700/80 bg-[#0f172a] pl-9 pr-3 py-2 text-xs font-mono font-bold tracking-wider text-white placeholder-slate-500 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/50 focus:outline-none transition"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#00d2ff] hover:bg-[#2fe0ff] text-slate-950 py-2 px-3 text-xs font-black tracking-wide shadow-[0_0_15px_rgba(0,210,255,0.35)] transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {loading ? (
                <span>Verifying Key...</span>
              ) : (
                <>
                  <span>Verify &amp; Unlock</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>

          {/* Watch Ad to Generate Key Button */}
          {onOpenAdModal && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                playSound('tap', soundEnabled);
                triggerHaptic('medium', hapticsEnabled);
                if (onClose) onClose();
                onOpenAdModal();
              }}
              className="mt-2 w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 py-2 px-3 text-xs font-black tracking-wide shadow-[0_0_15px_rgba(245,158,11,0.35)] transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Tv className="w-3.5 h-3.5 fill-current" />
              <span>Generate Key Pass (Watch Ads)</span>
            </button>
          )}

          {/* Subtle Separator */}
          <div className="h-px bg-white/10 my-2.5" />

          {/* 3. Contact Help (Nested Inside The Single Box) */}
          <div className="space-y-1.5">
            {/* WhatsApp */}
            <a
              href="https://wa.me/918018222106?text=Hello%2C%20I%20need%20an%20activation%20key%20for%20Study%20Alpha%20Pro"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/30 hover:bg-emerald-900/40 p-2 transition cursor-pointer group"
            >
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                <WhatsAppIcon className="w-3.5 h-3.5" />
              </div>
              <span className="text-[10.5px] font-bold text-slate-200 group-hover:text-emerald-300 transition leading-snug">
                If you don't have keys contact 8018222106 whatsapp only !
              </span>
            </a>

            {/* Telegram */}
            <a
              href="https://t.me/ItsDSlegend1065"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-xl border border-sky-500/25 bg-sky-950/30 hover:bg-sky-900/40 p-2 transition cursor-pointer group"
            >
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 border border-sky-500/30 p-0.5">
                <TelegramIcon className="w-full h-full" />
              </div>
              <span className="text-[10.5px] font-bold text-slate-200 group-hover:text-sky-300 transition leading-snug">
                If you don't have whatsapp contact me in telegram - @ItsDSlegend1065 .
              </span>
            </a>
          </div>

          {/* Subtle Separator */}
          <div className="h-px bg-white/10 my-2.5" />

          {/* 4. Admin Portal Entry Trigger (Nested Inside The Single Box) */}
          <button
            type="button"
            onClick={() => {
              setViewMode('admin');
              setAdminError(null);
              setAdminPasscode('');
              playSound('tap', soundEnabled);
              triggerHaptic('medium', hapticsEnabled);
            }}
            className="w-full flex items-center justify-center gap-1.5 py-1 text-[11px] font-bold text-cyan-400 hover:text-cyan-300 transition cursor-pointer"
          >
            <Shield className="w-3 h-3" />
            <span>If you are admin click here</span>
          </button>

          {/* Subtle Separator */}
          <div className="h-px bg-white/10 my-2" />

          {/* 5. Direct Sign In Box Opener & Account Switcher */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => {
                playSound('tap', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
                openSignInBox();
              }}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-[11px] font-black text-cyan-300 transition cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-cyan-400" />
              <span>Sign In with Gmail / Password</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                playSound('tap', soundEnabled);
                triggerHaptic('medium', hapticsEnabled);
                await logout();
              }}
              className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-bold text-rose-300 transition cursor-pointer shrink-0"
              title="Log Out & Switch User"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          </div>

        </div>
      ) : (
        /* VIEW 2: NEW DEDICATED ADMIN PAGE AREA - CONTAINS JUST ONLY THE EMPTY BOX AND VERIFY IT */
        <div className="relative w-full max-w-[320px] rounded-[26px] border border-slate-700/60 bg-[#0c1322]/98 backdrop-blur-2xl p-5 sm:p-6 shadow-[0_25px_60px_rgba(0,0,0,0.95),0_0_35px_rgba(0,210,255,0.2)] text-white flex flex-col items-center overflow-hidden my-auto">
          
          {/* Specular Refraction Top Line */}
          <div className="pointer-events-none absolute -top-px left-8 right-8 h-[1.5px] bg-gradient-to-r from-transparent via-cyan-400/80 to-transparent shadow-[0_0_12px_#00d2ff]" />

          {/* Header Bar with Back Button */}
          <div className="w-full flex items-center justify-between mb-3 text-slate-400">
            <button
              type="button"
              onClick={() => {
                setViewMode('key');
                setAdminError(null);
                setAdminPasscode('');
              }}
              className="flex items-center gap-1 text-[11px] font-bold hover:text-white transition cursor-pointer p-1 rounded-lg hover:bg-white/10"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>

            {!isGate && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1 text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Error Message */}
          {adminError && (
            <div className="mb-3 w-full rounded-xl bg-rose-500/20 border border-rose-500/30 p-2 text-center text-xs text-rose-300 font-medium">
              {adminError}
            </div>
          )}

          {/* Dedicated Clean Admin Area: JUST ONLY THE EMPTY BOX AND VERIFY IT BUTTON */}
          <form onSubmit={handleAdminVerify} className="w-full space-y-3">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              autoFocus
              required
              value={adminPasscode}
              onChange={(e) => {
                setAdminPasscode(e.target.value);
                if (adminError) setAdminError(null);
              }}
              placeholder=""
              className="w-full rounded-2xl border border-white/20 bg-black/60 px-4 py-3 text-center text-sm font-mono tracking-widest text-white placeholder-transparent focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/40 focus:outline-none transition"
            />

            <button
              type="submit"
              disabled={adminLoading || !adminPasscode}
              className="w-full rounded-2xl bg-[#00d2ff] hover:bg-[#2fe0ff] text-slate-950 py-2.5 text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(0,210,255,0.35)] transition active:scale-95 disabled:opacity-40 cursor-pointer"
            >
              {adminLoading ? 'Verifying...' : 'Verify It'}
            </button>
          </form>

        </div>
      )}

    </div>
  );
};

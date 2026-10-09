import React, { useState } from 'react';
import {
  Key,
  Shield,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Lock,
  Eye,
  EyeOff,
  X,
  Tv,
  ExternalLink,
  Laptop
} from 'lucide-react';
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
    profile,
    isAdmin,
    soundEnabled,
    hapticsEnabled
  } = useAuth();

  const [keyCode, setKeyCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Admin Passcode inline state
  const [showAdminSection, setShowAdminSection] = useState(false);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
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
      setSuccessMsg('⚡ Secret Admin Code Accepted! Launching Admin Portal...');
      setTimeout(() => {
        if (onOpenAdminPortal) onOpenAdminPortal();
        if (onClose) onClose();
      }, 500);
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

  // Handle Admin Passcode unlock (Admin code: 8249953796)
  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = adminPasscode.trim();

    if (!cleanCode) {
      setAdminError('Please enter the admin passcode.');
      triggerHaptic('error', hapticsEnabled);
      playSound('wrong', soundEnabled);
      return;
    }

    if (cleanCode !== '8249953796' && cleanCode !== 'ADMIN-SUPER-ACCESS-8249953796' && cleanCode !== '691469') {
      setAdminError('Invalid admin passcode! Access denied.');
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
        playSound('complete', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        setSuccessMsg('Admin unlocked successfully! Entering Admin Portal...');
        setAdminPasscode('');
        setTimeout(() => {
          if (onOpenAdminPortal) onOpenAdminPortal();
          if (onClose) onClose();
        }, 500);
      } else {
        playSound('wrong', soundEnabled);
        triggerHaptic('error', hapticsEnabled);
        setAdminError(res.message);
      }
    } catch {
      setAdminError('Failed to verify admin code.');
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn select-none">
      
      {/* Outer Glow & Pop-up Hover Wrapper */}
      <div className="relative group/keybox transition-all duration-300 hover:-translate-y-1 hover:scale-[1.005] w-full max-w-md">
        
        {/* Background Ambient Refraction Glow */}
        <div className="absolute -inset-1 rounded-[32px] bg-gradient-to-r from-blue-600/30 via-cyan-500/30 to-indigo-600/30 blur-xl opacity-75 group-hover/keybox:opacity-100 group-hover/keybox:blur-2xl transition duration-500 pointer-events-none" />

        {/* Frosted Glass Box Container */}
        <div className="relative rounded-[28px] border border-white/20 dark:border-cyan-400/30 bg-slate-900/60 dark:bg-black/60 backdrop-blur-2xl p-6 sm:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.7),0_0_40px_rgba(59,130,246,0.3),inset_0_1px_1px_rgba(255,255,255,0.4)] group-hover/keybox:shadow-[0_25px_60px_rgba(0,0,0,0.85),0_0_50px_rgba(56,189,248,0.5),inset_0_1px_2px_rgba(255,255,255,0.6)] group-hover/keybox:border-cyan-400/50 transition-all duration-300 overflow-hidden text-slate-100 flex flex-col">
          
          {/* Specular Refraction Top Border Line */}
          <div className="pointer-events-none absolute -top-px left-8 right-8 h-[2px] bg-gradient-to-r from-transparent via-cyan-300 to-transparent shadow-[0_0_15px_#38bdf8]" />

          {/* Corner Refraction Arc */}
          <div className="pointer-events-none absolute top-0 left-0 w-32 h-32 bg-gradient-to-br from-white/20 via-white/5 to-transparent rounded-tl-[28px] opacity-70" />

          {/* Diagonal Refraction Prism Sheen */}
          <div className="pointer-events-none absolute -inset-full bg-gradient-to-tr from-transparent via-white/5 to-transparent rotate-45 transform opacity-40 group-hover/keybox:opacity-75 transition duration-700" />

          {/* Optional Close Button (if not forced gate) */}
          {!isGate && onClose && (
            <button
              onClick={onClose}
              className="absolute top-4 right-4 rounded-full p-2 text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer z-20"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Header */}
          <div className="flex flex-col items-center text-center mb-5 relative z-10">
            <div className="relative mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-cyan-500 via-blue-600 to-indigo-600 shadow-lg shadow-cyan-500/30 border border-cyan-300/40 group-hover/keybox:rotate-6 transition-transform">
              <Key className="w-7 h-7 text-white" />
              <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[10px] font-black text-black">
                ✨
              </span>
            </div>

            <h2 className="text-xl font-black tracking-wide text-white font-sans flex items-center gap-1.5">
              <span>Enter Activation Key Code</span>
            </h2>
            <p className="text-xs text-slate-300/90 mt-1 font-medium max-w-xs">
              Enter your single-device activation key to unlock lectures &amp; study materials
            </p>

            {/* Direct Connection & No Proxy Badge */}
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3 py-1 text-[11px] font-black text-emerald-400 shadow-2xs">
              <Laptop className="w-3.5 h-3.5 text-emerald-400" />
              <span>Single-Device Lock Active • No Proxy (Direct Secure Connection)</span>
            </div>
          </div>

          {/* Error Message */}
          {errorMsg && (
            <div className="mb-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300 flex items-start justify-between gap-2 z-10">
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed break-words">{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-rose-400 hover:text-white p-0.5 rounded transition shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Success Message */}
          {successMsg && (
            <div className="mb-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300 flex items-start gap-2 z-10">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed break-words">{successMsg}</span>
            </div>
          )}

          {/* KEY CODE FORM */}
          <form onSubmit={handleKeySubmit} className="space-y-3.5 relative z-10">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Key Code</span>
                <span className="text-[10px] text-cyan-400 font-mono">e.g. NORM-XXXX-XXXX-XXXX or VIP-XXXX</span>
              </label>

              <div className="relative">
                <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={keyCode}
                  onChange={(e) => {
                    setKeyCode(e.target.value.toUpperCase());
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Paste or type Key Code here..."
                  className="w-full rounded-2xl border border-white/15 bg-black/40 backdrop-blur-md pl-10 pr-4 py-3 text-xs font-mono font-bold tracking-wider text-white placeholder-slate-400/80 transition-all duration-200 hover:-translate-y-0.5 hover:border-cyan-400/50 hover:shadow-[0_0_15px_rgba(56,189,248,0.25)] focus:-translate-y-0.5 focus:border-cyan-400 focus:shadow-[0_0_20px_rgba(56,189,248,0.45)] focus:outline-none"
                />
              </div>
            </div>

            {/* Verify & Unlock Button with glowing hover effect */}
            <button
              type="submit"
              disabled={loading}
              className="relative overflow-hidden w-full rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 text-white py-3 px-5 text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(37,99,235,0.4)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_0_35px_rgba(56,189,248,0.8),0_10px_25px_rgba(37,99,235,0.5)] hover:brightness-110 active:translate-y-0 active:scale-95 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent" />
              {loading ? (
                <span>Verifying Secure Key...</span>
              ) : (
                <>
                  <span>Verify &amp; Unlock Key</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* BETWEEN THE KEY CODE: "If you are admin click here" */}
          <div className="relative my-4 pt-4 border-t border-white/10 z-10 flex flex-col items-center">
            {!showAdminSection ? (
              <button
                type="button"
                onClick={() => {
                  setShowAdminSection(true);
                  playSound('tap', soundEnabled);
                  triggerHaptic('medium', hapticsEnabled);
                }}
                className="group/admin flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/5 hover:bg-blue-600/20 border border-white/10 hover:border-cyan-400/50 text-xs font-bold text-cyan-300 hover:text-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_20px_rgba(56,189,248,0.4)] cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5 text-cyan-400 group-hover/admin:rotate-12 transition-transform" />
                <span>If you are admin, click here</span>
                <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
              </button>
            ) : (
              <form onSubmit={handleAdminSubmit} className="w-full space-y-3 animate-fadeIn">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-black uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    <span>Admin Security Passcode</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminSection(false);
                      setAdminError(null);
                    }}
                    className="text-[10px] text-slate-400 hover:text-white transition cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showAdminPass ? 'text' : 'password'}
                    value={adminPasscode}
                    onChange={(e) => {
                      setAdminPasscode(e.target.value);
                      if (adminError) setAdminError(null);
                    }}
                    placeholder="Enter admin code (8249953796)..."
                    autoFocus
                    className="w-full rounded-2xl border border-cyan-400/40 bg-black/50 pl-10 pr-10 py-2.5 text-xs text-white placeholder-slate-500 font-mono tracking-widest focus:border-cyan-400 focus:shadow-[0_0_20px_rgba(56,189,248,0.5)] focus:outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPass(!showAdminPass)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {adminError && (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>{adminError}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={adminLoading}
                  className="relative overflow-hidden w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white py-2.5 px-4 text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(56,189,248,0.5)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_30px_rgba(56,189,248,0.8)] cursor-pointer flex items-center justify-center gap-2"
                >
                  <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent" />
                  <ShieldCheck className="w-4 h-4" />
                  <span>{adminLoading ? 'Verifying Admin...' : 'Enter Admin Portal ⚡'}</span>
                </button>
              </form>
            )}
          </div>

          {/* Extra options: Free 25-Hour Key & Telegram Help */}
          <div className="mt-2 space-y-2 relative z-10 pt-2 border-t border-white/5">
            {onOpenAdModal && (
              <button
                type="button"
                onClick={() => {
                  if (onClose) onClose();
                  onOpenAdModal();
                }}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 py-2.5 px-4 text-xs font-black transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_20px_rgba(245,158,11,0.3)] cursor-pointer"
              >
                <Tv className="w-3.5 h-3.5 text-amber-400" />
                <span>Watch Short Video (Free 25-Hour Key) 🎁</span>
              </button>
            )}

            <div className="flex items-center justify-center text-center">
              <a
                href="https://t.me/STUDY_ALPHA_ADMIN_BOT"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-cyan-300 transition"
              >
                <span>Don't have a 28-day key? Contact Telegram Support</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

        </div>
      </div>

    </div>
  );
};

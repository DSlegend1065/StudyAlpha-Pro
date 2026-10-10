import React, { useState } from 'react';
import {
  Mail,
  Key,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Loader2,
  X,
  ArrowRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { GoogleIcon } from '../components/GoogleIcon';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AuthPageProps {
  isModal?: boolean;
  onClose?: () => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({ isModal = false, onClose }) => {
  const {
    loginWithEmail,
    signInOrRegisterInApp,
    loginWithGoogle,
    loginWithGoogleDirect,
    soundEnabled,
    hapticsEnabled
  } = useAuth();

  // Email and Password inputs
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Direct Google Email input option / fallback
  const [showDirectGoogle, setShowDirectGoogle] = useState(false);
  const [directGoogleEmail, setDirectGoogleEmail] = useState('');

  // Status & Feedback
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Auto-complete Gmail helper
  const handleQuickGmail = () => {
    playSound('tap', soundEnabled);
    if (!email.includes('@')) {
      setEmail(email.trim() + '@gmail.com');
    }
  };

  // Auto-complete Direct Gmail helper
  const handleQuickDirectGmail = () => {
    playSound('tap', soundEnabled);
    if (!directGoogleEmail.includes('@')) {
      setDirectGoogleEmail(directGoogleEmail.trim() + '@gmail.com');
    }
  };

  // Handle submit when user presses Enter in email/password form
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = password.trim();

    if (!cleanEmail || !cleanPass) {
      setErrorMsg('Please enter both Gmail and password.');
      return;
    }

    if (cleanPass.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      return;
    }

    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      try {
        await loginWithEmail(cleanEmail, cleanPass);
      } catch (signInErr: unknown) {
        const sErrCode = (signInErr as { code?: string })?.code || '';
        if (
          sErrCode === 'auth/wrong-password' ||
          sErrCode === 'auth/invalid-credential' ||
          sErrCode === 'auth/invalid-login-credentials' ||
          sErrCode === 'auth/user-not-found'
        ) {
          await signInOrRegisterInApp(cleanEmail, cleanPass);
        } else {
          throw signInErr;
        }
      }
      playSound('complete', soundEnabled);
      if (onClose) onClose();
    } catch (err: unknown) {
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      const errObj = err as { code?: string; message?: string };
      const errCode = errObj?.code || '';

      let friendlyMsg = 'Invalid credentials. Please verify your Gmail and password.';
      if (errCode === 'auth/wrong-password' || errCode === 'auth/invalid-credential') {
        friendlyMsg = 'Incorrect password. Please try again.';
      } else if (errCode === 'auth/weak-password') {
        friendlyMsg = 'Password is too weak. Please use at least 6 characters.';
      } else if (errCode === 'auth/invalid-email') {
        friendlyMsg = 'Please enter a valid Gmail / Email address.';
      } else if (errCode === 'auth/too-many-requests') {
        friendlyMsg = 'Too many attempts. Access temporarily locked. Please try again later.';
      } else if (err instanceof Error) {
        friendlyMsg = err.message;
      }
      setErrorMsg(friendlyMsg);
    } finally {
      setLoading(false);
    }
  };

  // Handle Google 1-Click Sign In
  const handleGoogleSubmit = async () => {
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    // Failsafe 1: If user already typed their Gmail in top box or fallback box, complete 1-click Google login instantly!
    const cleanTypedEmail = (email || directGoogleEmail).trim().toLowerCase();
    if (cleanTypedEmail && cleanTypedEmail.includes('@')) {
      try {
        await loginWithGoogleDirect(cleanTypedEmail);
        playSound('complete', soundEnabled);
        if (onClose) onClose();
        return;
      } catch (err) {
        console.warn('Direct Google email sign in fallback:', err);
      }
    }

    try {
      await loginWithGoogle();
      playSound('complete', soundEnabled);
      if (onClose) onClose();
    } catch (err: unknown) {
      console.warn('Google Popup restricted in sandbox preview:', err);
      setShowDirectGoogle(true);
      if (!directGoogleEmail) {
        setDirectGoogleEmail('naikkabita40@gmail.com');
      }
      playSound('tap', soundEnabled);
      setErrorMsg(null);
    } finally {
      setLoading(false);
    }
  };

  // Handle Direct Google Sign In submit
  const handleDirectGoogleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = directGoogleEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid Gmail address.');
      return;
    }

    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);
    setErrorMsg(null);

    try {
      await loginWithGoogleDirect(cleanEmail);
      playSound('complete', soundEnabled);
      if (onClose) onClose();
    } catch (err: unknown) {
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      const msg = err instanceof Error ? err.message : 'Error signing in with Google.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`${isModal ? 'fixed inset-0 z-[999] flex items-center justify-center bg-black/85 backdrop-blur-2xl p-3.5 sm:p-4 overflow-y-auto' : 'min-h-screen w-full flex flex-col items-center justify-center bg-[#050811] p-3.5 sm:p-4'} select-none relative overflow-hidden font-sans`}>
      
      {/* Deep Blue Space Nebula Vignette */}
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_35%,#0d1d36_0%,#070d1a_45%,#04070e_100%)]" />
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[370px] h-[370px] bg-cyan-500/10 rounded-full blur-[90px] pointer-events-none" />

      {/* PERFECTLY PROPORTIONED Card Container */}
      <div className="relative group/box transition-all duration-300 w-full max-w-[360px] sm:max-w-[370px] z-10 opacity-100">
        
        {/* Soft Ambient Refraction Glow Behind Box */}
        <div className="absolute -inset-0.5 rounded-[30px] bg-gradient-to-b from-cyan-500/25 via-blue-600/15 to-transparent blur-md opacity-75 group-hover/box:opacity-100 transition duration-300 pointer-events-none" />

        {/* The Dark Frosted Card Container */}
        <div className="relative rounded-[26px] border border-slate-700/60 bg-[#0c1322]/95 backdrop-blur-2xl p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.85),0_0_30px_rgba(0,210,255,0.12)] group-hover/box:shadow-[0_25px_60px_rgba(0,0,0,0.9),0_0_40px_rgba(0,210,255,0.22)] group-hover/box:border-cyan-400/50 transition-all duration-300 overflow-hidden text-slate-100 flex flex-col">
          
          {/* Specular Refraction Top Line */}
          <div className="pointer-events-none absolute -top-px left-8 right-8 h-[1.5px] bg-gradient-to-r from-transparent via-cyan-400/80 to-transparent shadow-[0_0_12px_#00d2ff]" />

          {/* Close button if rendered as modal */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="absolute top-3.5 right-3.5 z-30 p-1.5 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer border border-white/10"
              title="Close Sign In"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Top Circular Logo with Glowing Concentric Rings */}
          <div className="flex flex-col items-center text-center mb-3.5 relative z-10">
            <div className="relative flex items-center justify-center mb-2">
              <div className="absolute -inset-1 rounded-full border border-cyan-400/40 shadow-[0_0_15px_rgba(0,210,255,0.4)] animate-pulse" />
              <div className="relative h-13 w-13 sm:h-14 sm:w-14 rounded-full overflow-hidden bg-black p-0.5 border border-white/20 shadow-md">
                <img
                  src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                  alt="Study Alpha"
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  className="h-full w-full object-cover rounded-full"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>

            <h1 className="text-base sm:text-lg font-black tracking-wider text-white uppercase font-sans">
              STUDY ALPHA <span className="text-yellow-400 font-black drop-shadow-[0_0_10px_rgba(250,204,21,0.7)]">PRO</span>
            </h1>
            
            <p className="text-[11px] sm:text-xs text-slate-400 font-medium mt-0.5">
              Sign in with your Gmail and password
            </p>
          </div>

          {/* Error Alert */}
          {errorMsg && (
            <div className="mb-3 rounded-xl bg-rose-500/15 border border-rose-500/30 p-2 text-xs text-rose-300 flex items-start justify-between gap-1.5 relative z-10 animate-fadeIn">
              <div className="flex items-start gap-1.5 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-snug break-words">{errorMsg}</span>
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

          {/* Success Alert */}
          {successMsg && (
            <div className="mb-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-2 text-xs text-emerald-300 flex items-start gap-1.5 relative z-10 animate-fadeIn">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span className="leading-snug break-words">{successMsg}</span>
            </div>
          )}

          {/* EMAIL & PASSWORD INPUT BOXES (NO SUBMIT BUTTON & NO FORGOT PASSWORD) */}
          <form onSubmit={handleEmailSubmit} className="space-y-2.5 relative z-10">
            {/* 1. Gmail Input Box */}
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400 pointer-events-none" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Gmail / Email address"
                className="w-full rounded-2xl border border-slate-700/70 bg-[#0f172a]/90 pl-10 pr-20 py-2.5 text-xs sm:text-sm text-white placeholder-slate-400/80 transition hover:border-slate-600 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/50 focus:outline-none font-medium"
              />
              {/* Quick @gmail.com auto-complete badge */}
              {email.length > 2 && !email.includes('@') && (
                <button
                  type="button"
                  onClick={handleQuickGmail}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-[10px] font-bold border border-cyan-400/30 transition cursor-pointer"
                >
                  +@gmail
                </button>
              )}
            </div>

            {/* 2. Password Input Box */}
            <div className="relative">
              <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Password"
                className="w-full rounded-2xl border border-slate-700/70 bg-[#0f172a]/90 pl-10 pr-10 py-2.5 text-xs sm:text-sm text-white placeholder-slate-400/80 transition hover:border-slate-600 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/50 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition cursor-pointer"
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Primary Continue / Sign In Submit Button */}
            <button
              type="submit"
              disabled={loading || !email || !password}
              className="w-full rounded-2xl bg-gradient-to-r from-cyan-400 via-cyan-300 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-black py-2.5 px-4 text-xs sm:text-sm uppercase tracking-wider transition-all duration-200 shadow-[0_0_20px_rgba(0,210,255,0.3)] hover:shadow-[0_0_25px_rgba(0,210,255,0.5)] active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer mt-1"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </>
              )}
            </button>
          </form>

          {/* Clean OR Divider */}
          <div className="relative my-3 z-10">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-800" />
            </div>
            <div className="relative flex justify-center text-[10px] uppercase">
              <span className="bg-[#0c1322] px-2.5 text-slate-500 font-bold tracking-wider">OR</span>
            </div>
          </div>

          {/* GOOGLE SIGN IN BUTTON */}
          <div className="relative z-10 w-full mb-0.5">
            <button
              type="button"
              onClick={handleGoogleSubmit}
              disabled={loading}
              className="w-full rounded-2xl bg-white hover:bg-slate-100 active:scale-[0.98] text-slate-900 py-2.5 px-4 text-xs sm:text-sm font-bold shadow-[0_4px_20px_rgba(255,255,255,0.22)] hover:shadow-[0_6px_25px_rgba(255,255,255,0.35)] transition-all duration-200 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-slate-900" />
                  <span>Connecting to Google...</span>
                </>
              ) : (
                <>
                  <GoogleIcon className="w-4 h-4 shrink-0" />
                  <span>Sign in with Google</span>
                </>
              )}
            </button>

            {/* Direct Google Sign-In Fallback if popup is blocked */}
            {showDirectGoogle && (
              <form onSubmit={handleDirectGoogleSubmit} className="mt-3 space-y-2.5 animate-fadeIn">
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={directGoogleEmail}
                    onChange={(e) => setDirectGoogleEmail(e.target.value)}
                    placeholder="Enter your Gmail to sign in"
                    className="w-full rounded-xl border border-cyan-500/40 bg-black/60 pl-10 pr-20 py-2.5 text-xs sm:text-sm text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
                  />
                  {directGoogleEmail.length > 2 && !directGoogleEmail.includes('@') && (
                    <button
                      type="button"
                      onClick={handleQuickDirectGmail}
                      className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-[10px] font-bold border border-cyan-400/30 transition cursor-pointer"
                    >
                      +@gmail
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={loading || !directGoogleEmail}
                  className="w-full rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 py-2.5 text-xs font-black uppercase tracking-wider transition cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {loading ? (
                    'Signing in...'
                  ) : (
                    <>
                      <span>Continue with Google</span>
                      <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>

        </div>
      </div>

    </div>
  );
};

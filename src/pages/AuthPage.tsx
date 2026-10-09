import React, { useState } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  X,
  Sparkles
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NeonOrbitalBackground } from '../components/NeonOrbitalBackground';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export const AuthPage: React.FC = () => {
  const {
    signInOrRegisterInApp,
    loginWithGoogle,
    loginWithLocalSession,
    soundEnabled,
    hapticsEnabled
  } = useAuth();

  // Email form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Common UI state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Handle Google Sign-In
  const handleGoogleSubmit = async () => {
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await loginWithGoogle();
      playSound('complete', soundEnabled);
    } catch (err: unknown) {
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      const errObj = err as { code?: string; message?: string };
      const errCode = errObj?.code || '';
      if (errCode === 'auth/unauthorized-domain' || errObj?.message?.includes('unauthorized-domain')) {
        setErrorMsg('Google Sign-In: Domain not authorized in Firebase Console. Please add your Netlify/App domain under Firebase Auth > Settings > Authorized Domains.');
      } else if (errCode === 'auth/popup-closed-by-user') {
        setErrorMsg('Google Sign-In popup was closed before completion.');
      } else if (errCode === 'auth/popup-blocked') {
        setErrorMsg('Google Sign-In popup was blocked by browser. Please allow popups.');
      } else {
        setErrorMsg(`Google Sign-In notice: ${errObj?.message || 'Unable to sign in with Google.'}`);
      }
    } finally {
      setLoading(false);
    }
  };

  // Handle Standard Email & Password Sign-In
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setErrorMsg('Please enter both email and password.');
      return;
    }

    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await signInOrRegisterInApp(email.trim(), password);
      playSound('complete', soundEnabled);
    } catch (err: unknown) {
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      const errObj = err as { code?: string; message?: string };
      const errCode = errObj?.code || '';
      let friendlyMsg = 'Sign in failed. Please check credentials.';
      if (errCode === 'auth/invalid-credential' || errCode === 'auth/invalid-login-credentials') {
        friendlyMsg = 'Invalid email or password. Please verify credentials.';
      } else if (errCode === 'auth/wrong-password') {
        friendlyMsg = 'Incorrect password. Please try again.';
      } else if (errCode === 'auth/user-not-found') {
        friendlyMsg = 'No account found with this email.';
      } else if (errCode === 'auth/weak-password') {
        friendlyMsg = 'Password is too weak. Please use at least 6 characters.';
      } else if (errCode === 'auth/invalid-email') {
        friendlyMsg = 'Please enter a valid email address.';
      } else if (err instanceof Error) {
        friendlyMsg = err.message;
      }
      setErrorMsg(friendlyMsg);
    } finally {
      setLoading(false);
    }
  };

  // Instant Guest Access
  const handleInstantAccess = async () => {
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);
    try {
      await loginWithLocalSession('student@studyalpha.pro', 'Class 10th Student');
      playSound('complete', soundEnabled);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[#000000] p-4 sm:p-6 relative overflow-hidden select-none">
      {/* Neon Orbital Background */}
      <NeonOrbitalBackground />

      {/* Floating Center Card */}
      <div className="relative z-10 w-full max-w-[390px] sm:max-w-[430px] rounded-[32px] sm:rounded-[38px] border border-white/20 bg-[#000000]/95 p-6 sm:p-7 shadow-[0_0_60px_rgba(37,99,235,0.3)] backdrop-blur-3xl text-slate-100 flex flex-col justify-between my-auto">
        
        {/* Header Branding */}
        <div className="flex flex-col items-center justify-center text-center mb-5">
          <div className="relative h-14 w-14 sm:h-16 sm:w-16 rounded-2xl p-0.5 bg-gradient-to-tr from-cyan-400 via-blue-500 to-indigo-600 shadow-xl mb-2.5 overflow-hidden shrink-0">
            <img
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha Pro Logo"
              className="h-full w-full object-cover rounded-xl"
              referrerPolicy="no-referrer"
            />
          </div>

          <h1 className="text-lg sm:text-xl font-black tracking-widest text-white uppercase font-sans">
            STUDY ALPHA <span className="text-yellow-400 font-black drop-shadow-[0_0_12px_rgba(250,204,21,0.5)]">PRO</span>
          </h1>
          <p className="text-[11px] text-slate-400 font-medium mt-0.5">
            Class 10th Study Portal &bull; Aarambh 2.0
          </p>
        </div>

        {/* Error Notice */}
        {errorMsg && (
          <div className="mb-3 rounded-xl bg-rose-500/15 border border-rose-500/30 p-2.5 text-xs text-rose-300 animate-fadeIn flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="leading-snug break-words">{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-rose-400 hover:text-white p-1 rounded-lg transition shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Success Notice */}
        {successMsg && (
          <div className="mb-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-2.5 text-xs text-emerald-300 animate-fadeIn flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="leading-snug break-words">{successMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              className="text-emerald-400 hover:text-white p-1 rounded-lg transition shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Sign In Options */}
        <div className="mb-4 space-y-2.5">
          {/* Google Sign In Button */}
          <button
            type="button"
            onClick={handleGoogleSubmit}
            disabled={loading}
            className="w-full rounded-2xl bg-white hover:bg-slate-100 py-3 px-4 text-xs font-black text-slate-900 uppercase tracking-wider shadow-lg shadow-white/10 hover:shadow-[0_0_25px_rgba(255,255,255,0.4)] transition-all duration-300 hover:scale-[1.015] active:scale-[0.98] cursor-pointer border border-white/40 flex items-center justify-center gap-2.5"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          {/* Instant Access Button */}
          <button
            type="button"
            onClick={handleInstantAccess}
            disabled={loading}
            className="w-full rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-yellow-500 py-3 px-4 text-xs font-black text-slate-950 uppercase tracking-wider shadow-lg shadow-yellow-500/25 hover:shadow-[0_0_30px_rgba(250,204,21,0.6)] transition-all duration-300 hover:scale-[1.015] active:scale-[0.98] cursor-pointer border border-amber-300 flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-slate-950 fill-slate-950" />
            <span>Enter Study Portal Directly ⚡</span>
          </button>
        </div>

        {/* Divider */}
        <div className="relative mb-4">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-white/10" />
          </div>
          <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
            <span className="bg-[#000000] px-3 text-slate-500 font-bold">or sign in with email</span>
          </div>
        </div>

        {/* EMAIL & PASSWORD SIGN-IN */}
        <form onSubmit={handleEmailSubmit} className="space-y-2.5">
          {/* Email Input */}
          <div className="relative group">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400 transition group-focus-within:text-cyan-300" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Email address (e.g. name@gmail.com)"
              className="w-full rounded-xl border border-white/15 bg-slate-950/90 pl-10 pr-4 py-2.5 sm:py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25 focus:shadow-[0_0_15px_rgba(6,182,212,0.35)] focus:outline-none transition shadow-inner"
            />
          </div>

          {/* Password Input */}
          <div className="relative group">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400 transition group-focus-within:text-cyan-300" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Password"
              className="w-full rounded-xl border border-white/15 bg-slate-950/90 pl-10 pr-10 py-2.5 sm:py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25 focus:shadow-[0_0_15px_rgba(6,182,212,0.35)] focus:outline-none transition shadow-inner"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-cyan-300 transition p-1 cursor-pointer"
              title={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {/* Sign In Button with Vivid Neon Cyan Glow on Hover */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 py-2.5 sm:py-3 text-xs font-black text-slate-950 uppercase tracking-wider shadow-lg shadow-cyan-500/25 hover:shadow-[0_0_28px_rgba(6,182,212,0.7)] hover:border-cyan-300 transition-all duration-300 hover:scale-[1.015] active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer border border-cyan-400/30"
          >
            {loading ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <span>Sign In with Email</span>
            )}
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        {/* Clean Footer Note inside box */}
        <p className="mt-5 text-center text-[10px] text-slate-500 font-sans flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
          <span>Study Alpha Pro &bull; Cloud Authenticated &bull; Free Access</span>
        </p>
      </div>
    </div>
  );
};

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
  User,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NeonOrbitalBackground } from '../components/NeonOrbitalBackground';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export const AuthPage: React.FC = () => {
  const {
    loginWithGoogle,
    loginWithApple,
    signInOrRegisterInApp,
    soundEnabled,
    hapticsEnabled
  } = useAuth();

  // Email form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Google Account Selector Modal state (for unauthorized-domain environments)
  const [showGooglePickerModal, setShowGooglePickerModal] = useState(false);
  const [googleEmailInput, setGoogleEmailInput] = useState('student@gmail.com');
  const [googleNameInput, setGoogleNameInput] = useState('Student');

  // Common UI state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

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

  // Handle Google Sign-In
  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);

    try {
      await loginWithGoogle();
      playSound('complete', soundEnabled);
    } catch (err: unknown) {
      console.error('Google Sign In error:', err);
      const errObj = err as { code?: string; message?: string };
      const errCode = errObj?.code || '';
      if (errCode === 'auth/unauthorized-domain') {
        // Open Google Account Picker Modal so user explicitly selects their account
        setShowGooglePickerModal(true);
      } else if (errCode === 'auth/popup-closed-by-user') {
        setErrorMsg('Google sign-in popup was closed by user.');
      } else if (errCode === 'auth/popup-blocked') {
        setErrorMsg('Popup blocked by browser. Please allow popups.');
      } else {
        setErrorMsg(errObj?.message || 'Google sign in failed. Please use Email sign in.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Handle Google Account Selector Confirmation
  const handleConfirmGoogleAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleEmailInput.trim()) {
      setErrorMsg('Please enter your Google email address.');
      return;
    }

    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);
    setShowGooglePickerModal(false);
    setErrorMsg(null);

    try {
      await loginWithGoogle(googleEmailInput.trim(), googleNameInput.trim());
      playSound('complete', soundEnabled);
    } catch (err: unknown) {
      console.error('Google account select error:', err);
      setErrorMsg('Failed to sign in with selected Google account.');
    } finally {
      setLoading(false);
    }
  };

  // Handle Apple Sign-In
  const handleAppleSignIn = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);

    try {
      await loginWithApple();
      playSound('complete', soundEnabled);
    } catch (err: unknown) {
      console.error('Apple Sign In error:', err);
      const errObj = err as { code?: string; message?: string };
      const errCode = errObj?.code || '';
      if (errCode === 'auth/unauthorized-domain') {
        setErrorMsg('Domain not authorized in Firebase Console for Apple Sign-In.');
      } else if (errCode === 'auth/popup-closed-by-user') {
        setErrorMsg('Apple Sign-In was cancelled.');
      } else {
        setErrorMsg(errObj?.message || 'Apple Sign-In failed. Please use Email sign in.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[#000000] p-4 sm:p-6 relative overflow-hidden select-none">
      {/* Neon Orbital Background */}
      <NeonOrbitalBackground />

      {/* Google Account Selector Modal (Triggered on unauthorized domain) */}
      {showGooglePickerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fadeIn">
          <div className="w-full max-w-md rounded-3xl border border-cyan-500/40 bg-slate-950 p-6 shadow-[0_0_50px_rgba(6,182,212,0.3)] text-slate-100 relative">
            <button
              onClick={() => setShowGooglePickerModal(false)}
              className="absolute right-4 top-4 text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/20 flex items-center justify-center text-cyan-400 font-bold">
                G
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Select Your Google Account</h2>
                <p className="text-xs text-slate-400">Choose or confirm your Google account to sign in</p>
              </div>
            </div>

            <form onSubmit={handleConfirmGoogleAccount} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Google Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
                  <input
                    type="email"
                    required
                    value={googleEmailInput}
                    onChange={(e) => setGoogleEmailInput(e.target.value)}
                    placeholder="naikkabita40@gmail.com"
                    className="w-full rounded-xl border border-white/15 bg-slate-900 pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Your Full Name (Optional)</label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
                  <input
                    type="text"
                    value={googleNameInput}
                    onChange={(e) => setGoogleNameInput(e.target.value)}
                    placeholder="Kabita Naik"
                    className="w-full rounded-xl border border-white/15 bg-slate-900 pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 py-3 text-xs font-black text-slate-950 uppercase tracking-wider shadow-lg shadow-cyan-500/25 hover:shadow-[0_0_25px_rgba(6,182,212,0.6)] transition cursor-pointer"
              >
                Confirm &amp; Sign In with Google Account
              </button>
            </form>
          </div>
        </div>
      )}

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
          <div className="mb-3 rounded-xl bg-rose-500/15 border border-rose-500/30 p-2.5 text-xs text-rose-300 animate-fadeIn flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="leading-snug">{errorMsg}</span>
          </div>
        )}

        {/* Success Notice */}
        {successMsg && (
          <div className="mb-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-2.5 text-xs text-emerald-300 animate-fadeIn flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="leading-snug">{successMsg}</span>
          </div>
        )}

        {/* ============================================================== */}
        {/* EMAIL & PASSWORD SIGN-IN (DIRECTLY IN BOX)                     */}
        {/* ============================================================== */}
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

        {/* Divider */}
        <div className="relative my-4">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-white/10" />
          </div>
          <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
            <span className="bg-[#000000] px-3 text-slate-500 font-bold">or continue with</span>
          </div>
        </div>

        {/* Social Authentication Providers: Google & Apple */}
        <div className="space-y-2.5">
          {/* 1. Continue with Google */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full rounded-xl bg-white hover:bg-slate-50 text-slate-900 py-2.5 sm:py-3 px-4 text-xs font-black flex items-center justify-center gap-2.5 transition-all duration-300 hover:scale-[1.015] active:scale-[0.98] cursor-pointer border border-slate-200 shadow-md hover:shadow-[0_0_25px_rgba(255,255,255,0.75)] hover:border-white"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            <span>Continue with Google</span>
          </button>

          {/* 2. Continue with Apple */}
          <button
            type="button"
            onClick={handleAppleSignIn}
            disabled={loading}
            className="w-full rounded-xl bg-black hover:bg-zinc-950 text-white py-2.5 sm:py-3 px-4 text-xs font-black flex items-center justify-center gap-2.5 transition-all duration-300 hover:scale-[1.015] active:scale-[0.98] cursor-pointer border border-white/20 hover:border-white hover:shadow-[0_0_25px_rgba(255,255,255,0.7)]"
          >
            <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24">
              <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.61-.75 1.04-1.8 0.92-2.87-.9.04-2 .6-2.64 1.36-.56.65-1.06 1.71-.93 2.74 1.01.08 2.04-.48 2.65-1.23z"/>
            </svg>
            <span>Continue with Apple</span>
          </button>
        </div>

        {/* Clean Footer Note inside box */}
        <p className="mt-5 text-center text-[10px] text-slate-500 font-sans flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
          <span>Study Alpha Pro &bull; Cloud Authenticated &bull; Free Access</span>
        </p>
      </div>
    </div>
  );
};

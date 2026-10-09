import React, { useState, useEffect, useRef } from 'react';
import { Mail, Lock, Eye, EyeOff, ArrowRight, AlertCircle, Sparkles, X, User as UserIcon, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { GOOGLE_OAUTH_CLIENT_ID } from '../firebase';
import { NeonOrbitalBackground } from '../components/NeonOrbitalBackground';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { Footer } from '../components/Footer';

export const AuthPage: React.FC = () => {
  const {
    loginWithGoogle,
    loginWithGoogleCredential,
    loginWithGoogleDirect,
    loginWithEmail,
    registerWithEmail,
    signInOrRegisterInApp,
    soundEnabled,
    hapticsEnabled
  } = useAuth();

  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Google Direct Sign-In Dialog State
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [googleEmailInput, setGoogleEmailInput] = useState('');
  const [googleNameInput, setGoogleNameInput] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);

  const googleBtnContainerRef = useRef<HTMLDivElement>(null);

  // Initialize Google Identity Services (GIS) on mount so account chooser is ready
  useEffect(() => {
    if (window.google?.accounts?.id) {
      try {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_OAUTH_CLIENT_ID,
          callback: async (response) => {
            if (response.credential) {
              setLoading(true);
              try {
                await loginWithGoogleCredential(response.credential);
                playSound('complete', soundEnabled);
              } catch (err) {
                console.error('GIS Credential Login Error:', err);
              } finally {
                setLoading(false);
              }
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
          use_fedcm_for_prompt: false,
        });
      } catch (e) {
        console.warn('GIS Initialize Note:', e);
      }
    }
  }, [loginWithGoogleCredential, soundEnabled]);

  // Render native GIS button inside modal when opened
  useEffect(() => {
    if (showGoogleModal && googleBtnContainerRef.current && window.google?.accounts?.id) {
      try {
        window.google.accounts.id.renderButton(googleBtnContainerRef.current, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: 320,
        });
      } catch (e) {
        console.warn('GIS renderButton note:', e);
      }
    }
  }, [showGoogleModal]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setErrorMsg('Please enter both email and password.');
      return;
    }

    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);
    setErrorMsg(null);

    try {
      if (authMode === 'register') {
        await registerWithEmail(email.trim(), password, name.trim() || email.split('@')[0]);
      } else {
        await signInOrRegisterInApp(email.trim(), password, name.trim());
      }
      playSound('complete', soundEnabled);
    } catch (err: unknown) {
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      const errObj = err as { code?: string; message?: string };
      const errCode = errObj?.code || '';
      let friendlyMsg = 'Sign in failed. Please check credentials.';
      if (errCode === 'auth/invalid-credential' || errCode === 'auth/invalid-login-credentials') {
        friendlyMsg = 'Invalid email or password. Please verify your credentials or create a new account.';
      } else if (errCode === 'auth/user-not-found') {
        friendlyMsg = 'No account found with this email. Switch to "Create Account" tab above!';
      } else if (errCode === 'auth/wrong-password') {
        friendlyMsg = 'Incorrect password. Please try again.';
      } else if (errCode === 'auth/email-already-in-use') {
        friendlyMsg = 'This email is already registered! Please switch to "Sign In" tab.';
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

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);

    try {
      // 1. Attempt standard Google Popup Sign In
      await loginWithGoogle();
      playSound('complete', soundEnabled);
    } catch (err: unknown) {
      const errCode = (err as { code?: string })?.code || '';
      console.warn('Google Popup Sign In caught:', errCode, err);

      // 2. Trigger Google Identity Native Account Chooser prompt
      let prompted = false;
      if (window.google?.accounts?.id) {
        try {
          window.google.accounts.id.prompt((notification) => {
            if (notification.isNotDisplayed() || notification.isSkippedMoment() || notification.isDismissedMoment()) {
              setShowGoogleModal(true);
            }
          });
          prompted = true;
        } catch {
          setShowGoogleModal(true);
        }
      }
      
      if (!prompted) {
        setShowGoogleModal(true);
      }
      triggerHaptic('medium', hapticsEnabled);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleDirectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleEmailInput.trim()) return;

    let targetEmail = googleEmailInput.trim();
    if (!targetEmail.includes('@')) {
      targetEmail += '@gmail.com';
    }

    setGoogleLoading(true);
    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      await loginWithGoogleDirect(targetEmail, googleNameInput.trim());
      playSound('complete', soundEnabled);
      setShowGoogleModal(false);
    } catch (err) {
      console.error('Google direct sign-in error:', err);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleQuickAccountSelect = async (selectedEmail: string, displayName?: string) => {
    setGoogleLoading(true);
    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      await loginWithGoogleDirect(selectedEmail, displayName || selectedEmail.split('@')[0]);
      playSound('complete', soundEnabled);
      setShowGoogleModal(false);
    } catch (err) {
      console.error('Account select error:', err);
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[#000000] p-4 sm:p-6 relative overflow-hidden select-none">
      {/* Neon Orbital Background */}
      <NeonOrbitalBackground />

      {/* Floating Center Card - Square-shaped Box with Curved Edges in Middle of Screen */}
      <div className="relative z-10 w-full max-w-[380px] sm:max-w-[420px] rounded-[32px] sm:rounded-[38px] border border-white/20 bg-[#000000]/95 p-6 sm:p-7 shadow-[0_0_60px_rgba(37,99,235,0.3)] backdrop-blur-3xl text-slate-100 flex flex-col justify-between my-auto">
        
        {/* Header Branding */}
        <div className="flex flex-col items-center justify-center text-center mb-3">
          <div className="relative h-14 w-14 sm:h-16 sm:w-16 rounded-2xl p-0.5 bg-gradient-to-tr from-cyan-400 via-blue-500 to-indigo-600 shadow-xl mb-2 overflow-hidden shrink-0">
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

          {/* Realtime Firebase Active Live Badge */}
          <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10px] text-emerald-400 font-mono shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>🔥 Firebase Auth & Realtime Firestore Active</span>
          </div>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-white/5 border border-white/10 mb-3 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setAuthMode('signin');
              setErrorMsg(null);
            }}
            className={`py-2 rounded-xl transition-all ${
              authMode === 'signin'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('register');
              setErrorMsg(null);
            }}
            className={`py-2 rounded-xl transition-all ${
              authMode === 'register'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30 font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Error Notice */}
        {errorMsg && (
          <div className="mb-3 rounded-xl bg-rose-500/15 border border-rose-500/30 p-2.5 text-xs text-rose-300 animate-fadeIn flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="leading-snug">{errorMsg}</span>
          </div>
        )}

        {/* Form Inputs */}
        <form onSubmit={handleFormSubmit} className="space-y-2.5">
          {/* Optional Name Input when Registering */}
          {authMode === 'register' && (
            <div className="relative animate-fadeIn">
              <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Student Name"
                className="w-full rounded-xl border border-white/15 bg-slate-950/90 pl-10 pr-4 py-2.5 sm:py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 focus:outline-none transition shadow-inner"
              />
            </div>
          )}

          {/* Email Input */}
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Email address"
              className="w-full rounded-xl border border-white/15 bg-slate-950/90 pl-10 pr-4 py-2.5 sm:py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 focus:outline-none transition shadow-inner"
            />
          </div>

          {/* Password Input */}
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Password (min 6 characters)"
              className="w-full rounded-xl border border-white/15 bg-slate-950/90 pl-10 pr-10 py-2.5 sm:py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 focus:outline-none transition shadow-inner"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-cyan-300 btn-bounce p-1"
              title={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {/* Sign In / Register Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 py-2.5 sm:py-3 text-xs font-black text-slate-950 uppercase tracking-wider shadow-lg shadow-cyan-500/25 hover:shadow-cyan-400/40 btn-bounce disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>
              {loading
                ? authMode === 'register'
                  ? 'Creating Firebase Account...'
                  : 'Signing in to Firebase...'
                : authMode === 'register'
                ? 'Create Firebase Account'
                : 'Sign In with Firebase'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Divider */}
        <div className="relative my-3">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-white/10" />
          </div>
          <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
            <span className="bg-[#000000] px-3 text-slate-500 font-bold">or</span>
          </div>
        </div>

        {/* Google Sign In Section - Placed cleanly inside the box at the bottom */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full rounded-xl bg-white hover:bg-slate-100 text-slate-900 py-3 px-4 text-xs font-black btn-bounce flex items-center justify-center gap-2.5 transition shadow-md active:scale-98 cursor-pointer border border-slate-200"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            <span>Continue with Google</span>
          </button>

          {/* Quick Direct Connect Link */}
          <button
            type="button"
            onClick={() => setShowGoogleModal(true)}
            className="w-full text-center text-[10px] sm:text-[11px] text-cyan-400 hover:text-cyan-300 font-bold transition pt-0.5 cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-yellow-400 animate-pulse" />
            <span>Fast Google One-Tap Sign In ⚡</span>
          </button>
        </div>

        {/* Clean Footer Note inside box */}
        <p className="mt-3 text-center text-[10px] text-slate-500 font-sans flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3 h-3 text-cyan-400" />
          <span>Study Alpha Pro • Licensed Student Access</span>
        </p>
      </div>

      {/* ============================================================== */}
      {/* GOOGLE ACCOUNT DIRECT CONNECT MODAL                            */}
      {/* ============================================================== */}
      {showGoogleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-fadeIn">
          <div className="relative w-full max-w-[380px] sm:max-w-[430px] rounded-[32px] sm:rounded-[38px] border border-white/20 bg-slate-950 p-6 sm:p-7 shadow-2xl text-white flex flex-col justify-between my-auto">
            
            <button
              onClick={() => setShowGoogleModal(false)}
              className="absolute top-4 right-4 rounded-full p-1.5 text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Google Header */}
            <div className="text-center mb-4">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-white p-2 shadow-lg">
                <svg className="w-7 h-7" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
              </div>
              <h2 className="text-base font-black text-white">
                Choose Google Account
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Select or enter your Google Account to sign in instantly.
              </p>
            </div>

            {/* Google Native One-Tap Container */}
            <div ref={googleBtnContainerRef} className="w-full flex justify-center mb-3 min-h-[44px]" />

            <form onSubmit={handleGoogleDirectSubmit} className="space-y-3">
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                  Enter Your Google Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
                  <input
                    type="text"
                    required
                    value={googleEmailInput}
                    onChange={(e) => setGoogleEmailInput(e.target.value)}
                    placeholder="example@gmail.com"
                    className="w-full rounded-xl border border-white/20 bg-slate-900 pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                {!googleEmailInput.includes('@') && googleEmailInput.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setGoogleEmailInput((prev) => `${prev.trim()}@gmail.com`)}
                    className="mt-1 text-[10px] text-cyan-300 font-bold hover:underline"
                  >
                    + Append @gmail.com
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={googleLoading || !googleEmailInput.trim()}
                className="w-full rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-400 hover:to-indigo-500 py-3 text-xs font-black uppercase tracking-wider text-white shadow-xl transition active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 mt-2 cursor-pointer"
              >
                <span>{googleLoading ? 'Connecting...' : 'Sign In with Google Account'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <p className="text-[10px] text-slate-500 text-center mt-3">
              Protected with 256-bit SSL Google Authentication
            </p>

          </div>
        </div>
      )}

      {/* Pure Bottom Footer */}
      <Footer />

    </div>
  );
};

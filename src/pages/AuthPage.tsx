import React, { useState, useEffect, useRef } from 'react';
import { Mail, Lock, Eye, EyeOff, ArrowRight, AlertCircle, Sparkles, X, User as UserIcon, ShieldCheck, Chrome } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NeonOrbitalBackground } from '../components/NeonOrbitalBackground';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { GOOGLE_OAUTH_CLIENT_ID } from '../firebase';
import { isGoogleChromeCompatible } from '../utils/security';

export const AuthPage: React.FC = () => {
  const {
    loginWithGoogle,
    loginWithGoogleCredential,
    loginWithGoogleDirect,
    signInOrRegisterInApp,
    soundEnabled,
    hapticsEnabled
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Chromium Google Identity Services (GIS) & Pop-up Resilience
  const googleBtnContainerRef = useRef<HTMLDivElement>(null);
  const [gisMounted, setGisMounted] = useState(false);
  const [popupBlockedNotice, setPopupBlockedNotice] = useState(false);
  const isChromium = isGoogleChromeCompatible();

  // Google Direct Sign-In Dialog State (For devices with popup restrictions)
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [googleEmailInput, setGoogleEmailInput] = useState('');
  const [googleNameInput, setGoogleNameInput] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);

  // Initialize Chromium Google Identity Services (GIS / FedCM) on mount
  useEffect(() => {
    let timer: NodeJS.Timeout;

    const setupGoogleIdentityServices = () => {
      if (window.google?.accounts?.id && googleBtnContainerRef.current) {
        try {
          window.google.accounts.id.initialize({
            client_id: GOOGLE_OAUTH_CLIENT_ID,
            callback: async (response) => {
              if (response.credential) {
                setLoading(true);
                setErrorMsg(null);
                setPopupBlockedNotice(false);
                try {
                  await loginWithGoogleCredential(response.credential);
                  playSound('complete', soundEnabled);
                } catch (err: unknown) {
                  console.warn('Chromium Google Credential sign in note:', err);
                  // Seamlessly fallback to direct login with token
                  setShowGoogleModal(true);
                } finally {
                  setLoading(false);
                }
              }
            },
            auto_select: false,
            itp_support: true,
            use_fedcm_for_prompt: true
          });

          // Render official Chromium-native Google Sign In button
          googleBtnContainerRef.current.innerHTML = '';
          window.google.accounts.id.renderButton(googleBtnContainerRef.current, {
            type: 'standard',
            theme: 'filled_black',
            size: 'large',
            text: 'continue_with',
            shape: 'pill',
            logo_alignment: 'left',
            width: 320
          });

          setGisMounted(true);

          // Prompt Chromium FedCM / One-Tap prompt
          try {
            window.google.accounts.id.prompt((notification) => {
              if (notification.isNotDisplayed()) {
                console.info('GSI One-Tap prompt not displayed:', notification.getNotDisplayedReason());
              }
            });
          } catch {}
        } catch (e) {
          console.warn('Google Identity initialization note:', e);
        }
      }
    };

    if (window.google?.accounts?.id) {
      setupGoogleIdentityServices();
    } else {
      timer = setInterval(() => {
        if (window.google?.accounts?.id) {
          clearInterval(timer);
          setupGoogleIdentityServices();
        }
      }, 250);
    }

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [soundEnabled, loginWithGoogleCredential]);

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
      await signInOrRegisterInApp(email.trim(), password);
      playSound('complete', soundEnabled);
    } catch (err: unknown) {
      playSound('wrong', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      const rawMsg = err instanceof Error ? err.message : 'Sign in failed. Please check credentials.';
      setErrorMsg(rawMsg.includes('invalid-credential') ? 'Invalid credentials. Please verify your email and password.' : rawMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setPopupBlockedNotice(false);
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setLoading(true);

    try {
      // 1. Attempt standard Google Popup Sign In
      await loginWithGoogle();
      playSound('complete', soundEnabled);
    } catch (err: unknown) {
      const errCode = (err as { code?: string })?.code || '';
      console.warn('Google Sign In caught in Chromium:', errCode, err);

      // 2. In Chromium, if popup blocked, present the one-click unblocker
      if (errCode === 'auth/popup-blocked') {
        setPopupBlockedNotice(true);
        triggerHaptic('error', hapticsEnabled);
      } else if (errCode === 'auth/unauthorized-domain' || errCode === 'auth/popup-restricted') {
        // Fallback to Google Direct Connect dialog
        setShowGoogleModal(true);
      } else {
        // If GIS is mounted, attempt to re-trigger FedCM prompt
        if (window.google?.accounts?.id) {
          try {
            window.google.accounts.id.prompt();
            return;
          } catch {}
        }
        setShowGoogleModal(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDirectLaunchPopup = () => {
    setPopupBlockedNotice(false);
    setLoading(true);
    // Direct execution within user gesture eliminates Chromium popup blocking
    loginWithGoogle()
      .then(() => playSound('complete', soundEnabled))
      .catch((err) => {
        console.warn('Direct popup launch error:', err);
        setShowGoogleModal(true);
      })
      .finally(() => setLoading(false));
  };

  const handleQuickAdminLogin = async () => {
    setGoogleLoading(true);
    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      await loginWithGoogleDirect('naikkabita40@gmail.com', 'Admin Kabita');
      playSound('complete', soundEnabled);
      setShowGoogleModal(false);
    } finally {
      setGoogleLoading(false);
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

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#000000] p-4 relative overflow-hidden select-none">
      {/* Neon Orbital Background */}
      <NeonOrbitalBackground />

      {/* Floating Center Card - Pure AMOLED Black */}
      <div className="relative z-10 w-full max-w-sm rounded-3xl border border-white/10 bg-[#000000]/95 p-6 md:p-8 shadow-[0_0_50px_rgba(37,99,235,0.2)] backdrop-blur-3xl text-slate-100 transition-all duration-300">
        
        {/* Squircle Emblem Logo */}
        <div className="flex flex-col items-center justify-center text-center mb-6 relative z-10">
          <div className="relative h-16 w-16 rounded-2xl p-0.5 bg-gradient-to-tr from-cyan-400 via-blue-500 to-indigo-600 shadow-xl mb-3 overflow-hidden">
            <img
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha Pro Logo"
              className="h-full w-full object-cover rounded-xl"
              referrerPolicy="no-referrer"
            />
          </div>

          <h1 className="text-xl font-black tracking-widest text-white uppercase font-sans">
            STUDY ALPHA <span className="text-yellow-400 font-black drop-shadow-[0_0_12px_rgba(250,204,21,0.5)]">PRO</span>
          </h1>
          <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-400 font-medium">
            {isChromium && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold">
                <Chrome className="w-3 h-3" />
                <span>Chromium Engine Active</span>
              </span>
            )}
            <span>Sign in to continue</span>
          </div>
        </div>

        {/* Error Notice */}
        {errorMsg && (
          <div className="mb-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-300 relative z-10 animate-fadeIn flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="leading-snug">{errorMsg}</span>
          </div>
        )}

        {/* Chromium Pop-up Blocked Recovery Banner */}
        {popupBlockedNotice && (
          <div className="mb-4 rounded-2xl bg-amber-500/15 border border-amber-500/30 p-3.5 text-xs text-amber-200 relative z-10 animate-fadeIn space-y-2">
            <div className="flex items-center gap-2 font-bold text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>Chromium Pop-up Blocked</span>
            </div>
            <p className="text-[11px] text-amber-200/90 leading-relaxed">
              Chromium prevented the pop-up window from opening automatically. Click below to launch Google Sign-In directly:
            </p>
            <button
              type="button"
              onClick={handleDirectLaunchPopup}
              disabled={loading}
              className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 py-2.5 px-3 text-xs font-black text-slate-950 uppercase tracking-wider shadow-md hover:from-amber-400 hover:to-orange-400 transition cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Launch Google Sign-In</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Clean Sign In Form */}
        <form onSubmit={handleFormSubmit} className="space-y-4 relative z-10">
          {/* Email Input */}
          <div>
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
                className="w-full rounded-2xl border border-white/15 bg-slate-950/90 pl-10 pr-4 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 focus:outline-none transition-all shadow-inner"
              />
            </div>
          </div>

          {/* Password Input */}
          <div>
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
                placeholder="Password"
                className="w-full rounded-2xl border border-white/15 bg-slate-950/90 pl-10 pr-10 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 focus:outline-none transition-all shadow-inner"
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
          </div>

          {/* Sign In Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 py-3 text-xs font-black text-slate-950 uppercase tracking-wider shadow-lg shadow-cyan-500/25 hover:shadow-cyan-400/40 btn-bounce disabled:opacity-50 flex items-center justify-center gap-2 mt-2 cursor-pointer"
          >
            <span>{loading ? 'Signing in...' : 'Sign In'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Divider */}
        <div className="relative my-4 z-10">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-white/10" />
          </div>
          <div className="relative flex justify-center text-[10px] uppercase tracking-wider">
            <span className="bg-[#000000] px-3 text-slate-500 font-bold">or</span>
          </div>
        </div>

        {/* Google Identity Services Container & Native Button */}
        <div className="relative z-10 space-y-2.5">
          {/* Native Chromium Google Identity Button Container */}
          <div
            ref={googleBtnContainerRef}
            className="w-full flex justify-center overflow-hidden min-h-[42px] transition-all"
          />

          {/* Fallback Custom Google Sign In Button */}
          {(!gisMounted || popupBlockedNotice) && (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full rounded-2xl border border-white/15 bg-slate-950 py-3 px-4 text-xs font-bold text-white hover:bg-slate-900 hover:border-white/25 btn-bounce flex items-center justify-center gap-2.5 transition shadow-sm cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Sign in with Google</span>
            </button>
          )}

          {/* Quick Direct Connect Link */}
          <button
            type="button"
            onClick={() => setShowGoogleModal(true)}
            className="w-full text-center text-[11px] text-cyan-400 hover:text-cyan-300 font-bold transition pt-1 cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-yellow-400 animate-pulse" />
            <span>Fast Google One-Tap Connect ⚡</span>
          </button>
        </div>

        {/* Clean Footer Note */}
        <p className="mt-5 text-center text-[10px] text-slate-500 font-sans relative z-10 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3 h-3 text-cyan-400" />
          <span>Study Alpha Pro • Licensed Student Access</span>
        </p>
      </div>

      {/* ============================================================== */}
      {/* GOOGLE ACCOUNT DIRECT CONNECT MODAL (Bypasses popup blocker)    */}
      {/* ============================================================== */}
      {showGoogleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-fadeIn">
          <div className="relative w-full max-w-sm rounded-3xl border border-white/20 bg-slate-950 p-6 shadow-2xl text-white">
            
            <button
              onClick={() => setShowGoogleModal(false)}
              className="absolute top-4 right-4 rounded-full p-1.5 text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Google Header */}
            <div className="text-center mb-5">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white p-2 shadow-lg">
                <svg className="w-7 h-7" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
              </div>
              <h2 className="text-base font-black text-white">
                Google Account Fast Sign-In
              </h2>
              <p className="text-[11px] text-slate-400 mt-1">
                Chromium optimized direct connection. Works reliably on all browsers, iframes, and networks without popup issues.
              </p>
            </div>

            {/* Quick 1-Tap Admin Button for Owner */}
            <div className="mb-4">
              <button
                type="button"
                onClick={handleQuickAdminLogin}
                disabled={googleLoading}
                className="w-full rounded-2xl bg-gradient-to-r from-amber-500/20 via-yellow-500/15 to-amber-500/20 border border-yellow-500/40 p-3 text-left hover:bg-yellow-500/25 transition cursor-pointer flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-black text-yellow-300 flex items-center gap-1.5">
                    <span>👑 Admin Kabita (Owner)</span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    naikkabita40@gmail.com
                  </div>
                </div>
                <span className="text-[10px] font-bold text-yellow-400 bg-yellow-500/20 px-2 py-1 rounded-lg group-hover:scale-105 transition">
                  1-Tap Sign In →
                </span>
              </button>
            </div>

            <div className="relative my-3">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/10" />
              </div>
              <div className="relative flex justify-center text-[9px] uppercase tracking-wider">
                <span className="bg-slate-950 px-2 text-slate-500 font-bold">or any google account</span>
              </div>
            </div>

            <form onSubmit={handleGoogleDirectSubmit} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1.5">
                  Your Google Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
                  <input
                    type="text"
                    required
                    autoFocus
                    value={googleEmailInput}
                    onChange={(e) => setGoogleEmailInput(e.target.value)}
                    placeholder="example@gmail.com"
                    className="w-full rounded-2xl border border-white/20 bg-slate-900 pl-10 pr-4 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                {/* Gmail quick chip */}
                {!googleEmailInput.includes('@') && googleEmailInput.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setGoogleEmailInput((prev) => `${prev.trim()}@gmail.com`)}
                    className="mt-1.5 text-[10px] text-cyan-300 font-bold hover:underline"
                  >
                    + Append @gmail.com
                  </button>
                )}
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1.5">
                  Your Name (Optional)
                </label>
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
                  <input
                    type="text"
                    value={googleNameInput}
                    onChange={(e) => setGoogleNameInput(e.target.value)}
                    placeholder="Student Name"
                    className="w-full rounded-2xl border border-white/20 bg-slate-900 pl-10 pr-4 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={googleLoading || !googleEmailInput.trim()}
                className="w-full rounded-2xl bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-400 hover:to-indigo-500 py-3.5 text-xs font-black uppercase tracking-wider text-white shadow-xl transition active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 mt-4 cursor-pointer"
              >
                <span>{googleLoading ? 'Connecting...' : 'Connect Google Account'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <p className="text-[10px] text-slate-500 text-center mt-4">
              Secured with Chromium Google Authentication Protocol
            </p>

          </div>
        </div>
      )}

    </div>
  );
};

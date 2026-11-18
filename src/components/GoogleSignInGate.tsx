import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import {
  warmGapiIframeLibrary,
  maskUniqueDeviceKey
} from '../services/authAndDeviceService';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';
import {
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Laptop,
  LogOut,
  AlertCircle,
  Loader2,
  ExternalLink
} from 'lucide-react';

export const GoogleSignInGate: React.FC = () => {
  const {
    signInWithGoogle,
    signOutUser,
    deferSignIn,
    authUser,
    authLoading,
    deviceDecisionLoading,
    authError,
    recognizedDeviceName,
    uniqueDeviceKey,
    deviceKeyMismatch
  } = useStudy();
  const isResolvingPostSignIn = Boolean(authUser) && deviceDecisionLoading;
  const isBusy = authLoading || isResolvingPostSignIn;

  useEffect(() => {
    warmGapiIframeLibrary().catch(() => {});
  }, []);

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const isNetworkAuthError = Boolean(authError && authError.includes('network'));

  return (
    <div className="min-h-screen w-full relative flex items-center justify-center px-4 py-10 overflow-hidden bg-[#F6F7FA] dark:bg-[#0D1017] text-[#14171F] dark:text-[#F2F4F8] select-none">
      {/* Calm Luminous Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-24 -left-20 h-[420px] w-[420px] rounded-full animate-smoke-1"
        style={{
          background:
            'radial-gradient(circle, rgba(14,165,233,0.22) 0%, rgba(16,185,129,0.08) 50%, transparent 72%)'
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-24 -right-20 h-[420px] w-[420px] rounded-full animate-smoke-2"
        style={{
          background:
            'radial-gradient(circle, rgba(245,158,11,0.18) 0%, rgba(14,165,233,0.06) 50%, transparent 72%)'
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className="relative z-10 w-full max-w-md rounded-[28px] liquid-acrylic-card p-7 sm:p-9 space-y-6"
      >
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="relative flex h-20 w-20 items-center justify-center rounded-[24px] liquid-acrylic-tile p-1.5 shadow-lg">
            <ProgressiveFolderImage
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha pro"
              priority="high"
              wrapperClassName="h-full w-full rounded-[18px] overflow-hidden"
              className="h-full w-full rounded-[18px] object-cover"
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-sky-600 dark:text-sky-400 tracking-wide">
              2026 – 27 Academic Portal
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#14171F] dark:text-[#F2F4F8]">
              Study <span className="text-sky-600 dark:text-sky-400">Alpha</span>{' '}
              <span className="text-amber-600 dark:text-amber-400">pro</span>
            </h1>
            <p className="text-sm text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed max-w-xs mx-auto">
              {deviceKeyMismatch
                ? 'Concurrent login blocked by Firestore Unique Device Key protection.'
                : 'Sign in with your Google account to sync your notes, lectures, live classes, and device setup.'}
            </p>
          </div>
        </div>

        {deviceKeyMismatch ? (
          /* CONCURRENT LOGIN BLOCKED — UNIQUE DEVICE KEY MISMATCH SCREEN */
          <div className="space-y-4">
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-600 dark:text-rose-400">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-rose-700 dark:text-rose-300">
                    Concurrent Login Blocked
                  </h2>
                  <p className="text-xs text-rose-700/90 dark:text-rose-200/90 mt-0.5 leading-relaxed">
                    Account <strong className="font-semibold">{deviceKeyMismatch.email}</strong> is already bound to another primary device in Firestore.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-black/[0.04] dark:bg-black/30 p-3 space-y-2 text-xs border border-rose-500/20">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#5A6275] dark:text-[#9AA3B8]">Authorized Device:</span>
                  <span className="font-semibold text-[#14171F] dark:text-white truncate max-w-[180px]">
                    {deviceKeyMismatch.authorizedDeviceName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#5A6275] dark:text-[#9AA3B8]">Authorized Key:</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {deviceKeyMismatch.authorizedKeyPreview}
                  </span>
                </div>
                <div className="border-t border-black/[0.06] dark:border-white/[0.08] pt-2 flex items-center justify-between gap-2">
                  <span className="text-[#5A6275] dark:text-[#9AA3B8]">Incoming Device Key:</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                    {deviceKeyMismatch.incomingKeyPreview}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed">
                Please sign in from your authorized device, or switch to a different Google account on this device.
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={signOutUser}
                className="w-full flex items-center justify-center gap-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white py-3.5 px-6 text-sm font-bold shadow-lg cursor-pointer transition"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out &amp; Switch Account</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Device Recognition & Unique Device Key Status Card */}
            <div className="rounded-2xl liquid-acrylic-tile px-4 py-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Laptop className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="block text-[11px] text-[#5A6275] dark:text-[#9AA3B8]">
                      Detected Device
                    </span>
                    <span className="block font-semibold text-[#14171F] dark:text-[#F2F4F8] truncate">
                      {recognizedDeviceName}
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Firebase
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.08] text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#5A6275] dark:text-[#9AA3B8]">
                  <KeyRound className="w-3.5 h-3.5 text-sky-500" />
                  <span>Unique Device Key</span>
                </span>
                <span className="font-mono font-bold text-[#14171F] dark:text-[#F2F4F8]">
                  {maskUniqueDeviceKey(uniqueDeviceKey)}
                </span>
              </div>
            </div>

            {/* Inline Error Message if Sign-In fails */}
            {authError && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 space-y-2 text-xs text-rose-700 dark:text-rose-300">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
                {isInIframe && isNetworkAuthError && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-300 underline underline-offset-2 pl-6"
                  >
                    <span>Open directly in a new browser tab</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            {/* Real Google Sign-In + Later CTA */}
            <div className="space-y-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={signInWithGoogle}
                className="w-full flex items-center justify-center gap-3 rounded-full bg-[#14171F] dark:bg-white text-white dark:text-[#14171F] py-3.5 px-6 text-sm font-bold shadow-[0_12px_28px_-8px_rgba(20,23,31,0.35)] hover:opacity-95 disabled:opacity-60 cursor-pointer transition"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isResolvingPostSignIn ? 'Verifying device key...' : 'Connecting to Google...'}</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.1-1.7.4-2.5L1.6 7C.6 8.9 0 10.9 0 12.3s.6 3.4 1.6 5.3l3.7-2.8z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={deferSignIn}
                className="w-full flex items-center justify-center rounded-full liquid-acrylic-tile py-3 px-6 text-sm font-semibold text-[#14171F] dark:text-[#F2F4F8] hover:opacity-90 disabled:opacity-50 cursor-pointer transition"
              >
                Later
              </button>
            </div>

            <p className="text-center text-[11px] text-[#5A6275] dark:text-[#9AA3B8]">
              Secured by Firebase Authentication &amp; 1-Device Key Lock
            </p>
          </>
        )}
      </motion.div>
    </div>
  );
};

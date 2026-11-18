import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { UiExperienceMode } from '../services/authAndDeviceService';
import {
  ArrowRight,
  Check,
  ShieldCheck,
  Moon,
  Sparkles,
  Lock,
  Loader2,
  AlertCircle
} from 'lucide-react';

const BOOT_MINI_CIRCLES = [
  { color: '#38BDF8', glow: 'rgba(56, 189, 248, 0.65)', angleDeg: 0, delay: '0s' },
  { color: '#34D399', glow: 'rgba(52, 211, 153, 0.65)', angleDeg: 60, delay: '0.22s' },
  { color: '#FBBF24', glow: 'rgba(251, 191, 36, 0.65)', angleDeg: 120, delay: '0.44s' },
  { color: '#FB7185', glow: 'rgba(251, 113, 133, 0.65)', angleDeg: 180, delay: '0.66s' },
  { color: '#A78BFA', glow: 'rgba(167, 139, 250, 0.65)', angleDeg: 240, delay: '0.88s' },
  { color: '#22D3EE', glow: 'rgba(34, 211, 238, 0.65)', angleDeg: 300, delay: '1.1s' }
];

const SLOW_BLUR_EASE = [0.22, 1, 0.36, 1] as const;

export const WelcomeBootOnboarding: React.FC = () => {
  const { authUser, recognizedDeviceName, completeOnboardingChoice } = useStudy();
  const [step, setStep] = useState<'booting' | 'welcome' | 'select' | 'mode_welcome'>('booting');
  const [bootCaptionIndex, setBootCaptionIndex] = useState<number>(0);
  const [selectedChoice, setSelectedChoice] = useState<UiExperienceMode | null>(null);
  const [isLocking, setIsLocking] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const userName = authUser?.displayName || authUser?.email?.split('@')[0] || 'Student';

  // Booting Sequence -> slow smooth blur transition into Welcome screen
  useEffect(() => {
    if (step !== 'booting') return;

    const t1 = window.setTimeout(() => setBootCaptionIndex(1), 1150);
    const doneTimer = window.setTimeout(() => {
      setStep('welcome');
    }, 2500);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(doneTimer);
    };
  }, [step]);

  const handleConfirmSelection = async () => {
    if (!selectedChoice || isLocking) return;
    setIsLocking(true);
    setErrorMsg(null);
    setStep('mode_welcome');
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 1850));
      await completeOnboardingChoice(selectedChoice);
    } catch (err: any) {
      setStep('select');
      setErrorMsg(err?.message || 'Could not save your device selection. Please try again.');
      setIsLocking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] w-screen h-[100dvh] overflow-hidden select-none bg-[#050811]">
      <AnimatePresence mode="wait">
        {step === 'booting' ? (
          /* STAGE 0: Simple & Attractive Multi-Colored Mini Circles Booting Animation */
          <motion.div
            key="boot-sequence"
            initial={{ opacity: 0, filter: 'blur(14px)', scale: 0.96 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(22px)', scale: 1.05 }}
            transition={{ duration: 0.78, ease: SLOW_BLUR_EASE }}
            className="absolute inset-0 overflow-y-auto flex flex-col justify-between px-4 sm:px-8 py-8 sm:py-10 bg-[#050811] text-white"
          >
            {/* Ambient Orbs */}
            <div
              aria-hidden="true"
              className="pointer-events-none fixed -top-28 left-1/4 h-[520px] w-[520px] -translate-x-1/2 rounded-full animate-smoke-1"
              style={{
                background:
                  'radial-gradient(circle, rgba(14,165,233,0.22) 0%, rgba(16,185,129,0.08) 48%, transparent 72%)'
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none fixed -bottom-28 right-1/4 h-[520px] w-[520px] translate-x-1/2 rounded-full animate-smoke-2"
              style={{
                background:
                  'radial-gradient(circle, rgba(167,139,250,0.16) 0%, rgba(245,158,11,0.08) 50%, transparent 72%)'
              }}
            />

            <div className="relative z-10 flex-1 flex flex-col items-center justify-between max-w-xl w-full mx-auto py-6">
              <div className="h-4" aria-hidden="true" />

              <div className="flex flex-col items-center text-center space-y-8 my-auto">
                {/* Multi-Colored Mini Circles Rotating Orbit (Samsung-inspired clean boot) */}
                <div className="relative flex items-center justify-center w-40 h-40">
                  <div className="absolute inset-0 animate-varom-orbit">
                    {BOOT_MINI_CIRCLES.map((dot) => (
                      <div
                        key={dot.angleDeg}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          transform: `rotate(${dot.angleDeg}deg)`
                        }}
                      >
                        <span
                          className="block mx-auto w-3.5 h-3.5 rounded-full animate-varom-dot"
                          style={{
                            backgroundColor: dot.color,
                            boxShadow: `0 0 16px ${dot.glow}`,
                            animationDelay: dot.delay
                          }}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Soft Optical Aura */}
                  <div className="absolute inset-8 rounded-full bg-sky-500/20 blur-2xl pointer-events-none" />

                  {/* Clean Study Alpha pro Crest */}
                  <div className="relative z-10 w-20 h-20 rounded-[24px] bg-white/10 backdrop-blur-xl border border-white/20 p-1.5 shadow-[0_0_32px_rgba(56,189,248,0.28)] overflow-hidden">
                    <img
                      src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                      alt="Study Alpha pro"
                      className="w-full h-full rounded-[18px] object-cover"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    Study{' '}
                    <span className="bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400 bg-clip-text text-transparent">
                      Alpha pro
                    </span>
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300/90 transition-opacity duration-500">
                    {bootCaptionIndex === 0 ? 'Starting Study Alpha pro...' : 'Preparing your workspace...'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep('welcome')}
                className="text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                Skip
              </button>
            </div>
          </motion.div>
        ) : step === 'welcome' ? (
          /* STAGE 1: Slow Smooth Blur Transition into "Welcome to Study Alpha pro" */
          <motion.div
            key="welcome-reveal"
            initial={{ opacity: 0, filter: 'blur(20px)', scale: 0.96 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(16px)', scale: 1.03 }}
            transition={{ duration: 0.85, ease: SLOW_BLUR_EASE }}
            className="absolute inset-0 overflow-y-auto flex flex-col justify-between px-4 sm:px-8 py-8 sm:py-10 bg-[#F6F7FA] dark:bg-[#0D1017] text-[#14171F] dark:text-[#F2F4F8]"
          >
            {/* Ambient Orbs */}
            <div
              aria-hidden="true"
              className="pointer-events-none fixed -top-28 left-1/4 h-[520px] w-[520px] -translate-x-1/2 rounded-full animate-smoke-1"
              style={{
                background:
                  'radial-gradient(circle, rgba(14,165,233,0.24) 0%, rgba(16,185,129,0.1) 48%, transparent 72%)'
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none fixed -bottom-28 right-1/4 h-[520px] w-[520px] translate-x-1/2 rounded-full animate-smoke-2"
              style={{
                background:
                  'radial-gradient(circle, rgba(245,158,11,0.18) 0%, rgba(56,189,248,0.08) 50%, transparent 72%)'
              }}
            />

            <div className="relative z-10 flex-1 flex flex-col items-center justify-between max-w-3xl w-full mx-auto py-4">
              {/* Top Quiet Device Bar */}
              <motion.div
                initial={{ opacity: 0, y: -8, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: 0.15, duration: 0.6, ease: SLOW_BLUR_EASE }}
                className="flex items-center gap-2 text-xs font-medium text-[#5A6275] dark:text-[#9AA3B8]"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{authUser ? `Signed in as ${userName}` : 'Device Ready'}</span>
                <span aria-hidden="true">·</span>
                <span>{recognizedDeviceName}</span>
              </motion.div>

              {/* Center Welcome Hero */}
              <div className="flex flex-col items-center text-center space-y-8 my-auto py-8">
                <motion.div
                  initial={{ opacity: 0, scale: 0.88, filter: 'blur(12px)' }}
                  animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                  transition={{ delay: 0.12, duration: 0.75, ease: SLOW_BLUR_EASE }}
                  className="relative flex items-center justify-center w-36 h-36"
                >
                  <motion.div
                    animate={{ scale: [1, 1.08, 1], opacity: [0.42, 0.72, 0.42] }}
                    transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute inset-0 rounded-full bg-gradient-to-tr from-sky-400/30 via-emerald-400/20 to-amber-300/30 blur-2xl"
                  />
                  <div className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-[28px] liquid-acrylic-card p-2 shadow-2xl">
                    <img
                      src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                      alt="Study Alpha pro"
                      className="w-full h-full rounded-[20px] object-cover"
                    />
                  </div>
                </motion.div>

                <div className="space-y-3 max-w-xl">
                  <motion.p
                    initial={{ opacity: 0, y: 10, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{ delay: 0.22, duration: 0.65, ease: SLOW_BLUR_EASE }}
                    className="text-xs sm:text-sm font-semibold tracking-widest uppercase text-sky-600 dark:text-sky-400"
                  >
                    2026 – 27 Portal
                  </motion.p>

                  <motion.h1
                    initial={{ opacity: 0, y: 14, filter: 'blur(12px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{ delay: 0.34, duration: 0.75, ease: SLOW_BLUR_EASE }}
                    className="text-3xl sm:text-5xl font-bold tracking-tight text-[#14171F] dark:text-[#F2F4F8] leading-tight text-balance"
                  >
                    Welcome to{' '}
                    <span className="bg-gradient-to-r from-sky-600 via-cyan-500 to-emerald-500 dark:from-sky-400 dark:via-cyan-300 dark:to-emerald-400 bg-clip-text text-transparent">
                      Study Alpha pro
                    </span>
                  </motion.h1>

                  <motion.p
                    initial={{ opacity: 0, y: 10, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{ delay: 0.48, duration: 0.65, ease: SLOW_BLUR_EASE }}
                    className="text-sm sm:text-base text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed"
                  >
                    {authUser
                      ? 'Everything is synced and ready for your device. Tap continue to choose your permanent interface experience.'
                      : 'Your Study Alpha pro workspace is ready for this device. Tap continue to choose your permanent interface experience.'}
                  </motion.p>
                </div>
              </div>

              {/* Bottom Continue Pill Button */}
              <motion.div
                initial={{ opacity: 0, y: 14, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: 0.6, duration: 0.65, ease: SLOW_BLUR_EASE }}
                className="w-full max-w-xs pb-2"
              >
                <button
                  type="button"
                  onClick={() => setStep('select')}
                  className="w-full flex items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white py-3.5 px-8 text-sm sm:text-base font-bold shadow-[0_14px_32px_-8px_rgba(14,165,233,0.48)] cursor-pointer"
                >
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </motion.div>
            </div>
          </motion.div>
        ) : step === 'select' ? (
          /* STAGE 2: One-Time Permanent UI Selector — Old UI (dark) vs Varom UI (beta) */
          <motion.div
            key="ui-selector-stage"
            initial={{ opacity: 0, filter: 'blur(16px)', scale: 0.97 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(14px)' }}
            transition={{ duration: 0.72, ease: SLOW_BLUR_EASE }}
            className="absolute inset-0 overflow-y-auto flex flex-col justify-between px-4 sm:px-8 py-8 sm:py-10 bg-[#F6F7FA] dark:bg-[#0D1017] text-[#14171F] dark:text-[#F2F4F8]"
          >
            {/* Ambient Orbs */}
            <div
              aria-hidden="true"
              className="pointer-events-none fixed -top-28 left-1/4 h-[520px] w-[520px] -translate-x-1/2 rounded-full animate-smoke-1"
              style={{
                background:
                  'radial-gradient(circle, rgba(14,165,233,0.24) 0%, rgba(16,185,129,0.1) 48%, transparent 72%)'
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none fixed -bottom-28 right-1/4 h-[520px] w-[520px] translate-x-1/2 rounded-full animate-smoke-2"
              style={{
                background:
                  'radial-gradient(circle, rgba(245,158,11,0.18) 0%, rgba(56,189,248,0.08) 50%, transparent 72%)'
              }}
            />

            <div className="relative z-10 flex-1 flex flex-col justify-between max-w-4xl w-full mx-auto py-2 sm:py-4 gap-6">
              <div className="text-center space-y-2 pt-2">
                <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#14171F] dark:text-[#F2F4F8]">
                  Choose Your Study Alpha pro Interface
                </h2>
                <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] max-w-xl mx-auto">
                  Our system recognizes <strong className="text-[#14171F] dark:text-[#F2F4F8]">{recognizedDeviceName}</strong>. Select carefully — this setup appears only once for your device.
                </p>
              </div>

              {/* Two Big Choice Buttons / Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 my-auto">
                {/* Option 1: Old UI (dark) */}
                <button
                  type="button"
                  onClick={() => setSelectedChoice('old')}
                  disabled={isLocking}
                  className={`group text-left rounded-[26px] p-5 sm:p-6 transition cursor-pointer flex flex-col justify-between gap-5 border-2 ${
                    selectedChoice === 'old'
                      ? 'border-amber-500 bg-[#0B1120] text-white shadow-[0_20px_48px_-12px_rgba(245,158,11,0.38)]'
                      : 'border-white/10 bg-[#070B16] text-slate-100 hover:border-amber-400/50 shadow-xl'
                  }`}
                >
                  {/* Miniature Authentic Preview of Old UI (dark) */}
                  <div className="w-full rounded-2xl bg-[#040711] border border-white/10 p-3.5 space-y-2.5 overflow-hidden">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-[11px] font-bold text-amber-400">Study Alpha pro</span>
                      <div className="flex gap-1.5">
                        <span className="h-2 w-8 rounded bg-amber-500/80" />
                        <span className="h-2 w-6 rounded bg-white/15" />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="h-12 rounded-xl bg-slate-900 border border-amber-500/30 p-2 flex flex-col justify-end">
                        <span className="h-1.5 w-8 rounded bg-amber-400/70" />
                      </div>
                      <div className="h-12 rounded-xl bg-slate-900 border border-sky-500/30 p-2 flex flex-col justify-end">
                        <span className="h-1.5 w-8 rounded bg-sky-400/70" />
                      </div>
                      <div className="h-12 rounded-xl bg-slate-900 border border-white/10 p-2 flex flex-col justify-end">
                        <span className="h-1.5 w-8 rounded bg-emerald-400/70" />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Moon className="w-5 h-5 text-amber-400" />
                        <span className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                          Old UI (dark)
                        </span>
                      </div>
                      {selectedChoice === 'old' && (
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500 text-slate-950">
                          <Check className="w-4 h-4 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      The previous classic dark interface — deep obsidian workspace, classic top header bar, and bold dark folder cards.
                    </p>
                  </div>
                </button>

                {/* Option 2: Varom UI (beta) */}
                <button
                  type="button"
                  onClick={() => setSelectedChoice('varom')}
                  disabled={isLocking}
                  className={`group text-left rounded-[26px] p-5 sm:p-6 transition cursor-pointer flex flex-col justify-between gap-5 border-2 ${
                    selectedChoice === 'varom'
                      ? 'border-sky-500 liquid-acrylic-card shadow-[0_20px_48px_-12px_rgba(14,165,233,0.35)]'
                      : 'border-black/[0.08] dark:border-white/[0.12] liquid-acrylic-card hover:border-sky-500/50'
                  }`}
                >
                  {/* Miniature Authentic Preview of Varom UI (beta) */}
                  <div className="w-full rounded-2xl bg-gradient-to-br from-[#F6F7FA] to-[#E9EEF7] dark:from-[#101624] dark:to-[#0D1017] border border-black/[0.06] dark:border-white/[0.1] p-3.5 space-y-2.5 overflow-hidden">
                    <div className="flex items-center justify-between rounded-full bg-white/85 dark:bg-white/10 px-3 py-1.5 shadow-sm">
                      <span className="text-[11px] font-bold text-[#14171F] dark:text-white">Study Alpha pro</span>
                      <div className="flex gap-1">
                        <span className="h-2.5 w-9 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500" />
                        <span className="h-2.5 w-6 rounded-full bg-black/10 dark:bg-white/15" />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="h-12 rounded-2xl bg-white/85 dark:bg-white/10 border border-white/60 dark:border-white/10 p-2 flex flex-col justify-end shadow-sm">
                        <span className="h-1.5 w-8 rounded-full bg-sky-500" />
                      </div>
                      <div className="h-12 rounded-2xl bg-white/85 dark:bg-white/10 border border-white/60 dark:border-white/10 p-2 flex flex-col justify-end shadow-sm">
                        <span className="h-1.5 w-8 rounded-full bg-emerald-500" />
                      </div>
                      <div className="h-12 rounded-2xl bg-white/85 dark:bg-white/10 border border-white/60 dark:border-white/10 p-2 flex flex-col justify-end shadow-sm">
                        <span className="h-1.5 w-8 rounded-full bg-amber-500" />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                        <span className="text-xl sm:text-2xl font-bold tracking-tight text-[#14171F] dark:text-[#F2F4F8]">
                          Varom UI (beta)
                        </span>
                      </div>
                      {selectedChoice === 'varom' && (
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-500 text-white">
                          <Check className="w-4 h-4 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed">
                      Next-generation Living Flow experience — Liquid Acrylic cards, Global Floating Island dock, Bento layout, and Light/Dark modes.
                    </p>
                  </div>
                </button>
              </div>

              {/* Error Notice */}
              {errorMsg && (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 flex items-center justify-center gap-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Bottom Confirmation Footer */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 pb-2">
                <button
                  type="button"
                  disabled={isLocking}
                  onClick={() => setStep('welcome')}
                  className="rounded-full px-5 py-2.5 text-xs font-semibold liquid-acrylic-bar text-[#5A6275] dark:text-[#9AA3B8] cursor-pointer"
                >
                  Back
                </button>

                <button
                  type="button"
                  disabled={!selectedChoice || isLocking}
                  onClick={handleConfirmSelection}
                  className={`w-full sm:w-auto flex items-center justify-center gap-2.5 rounded-full px-8 py-3.5 text-sm font-bold text-white shadow-lg transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    selectedChoice === 'old'
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-[0_12px_28px_-8px_rgba(245,158,11,0.45)]'
                      : 'bg-gradient-to-r from-sky-500 to-cyan-500 shadow-[0_12px_28px_-8px_rgba(14,165,233,0.45)]'
                  }`}
                >
                  {isLocking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Launching Workspace...</span>
                    </>
                  ) : selectedChoice === 'old' ? (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Lock Old UI (dark) &amp; Enter</span>
                    </>
                  ) : selectedChoice === 'varom' ? (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Lock Varom UI (beta) &amp; Enter</span>
                    </>
                  ) : (
                    <span>Select an Interface Above</span>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        ) : (
          /* STAGE 3: Distinct Mode-Switch "Booting / Welcome" Liquid Glass Transition (Varom UI vs. Old UI) */
          <motion.div
            key={`mode-welcome-${selectedChoice || 'varom'}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 flex items-center justify-center px-6 bg-[#050811] text-white overflow-hidden"
            style={{
              backdropFilter: 'blur(24px) saturate(180%)',
              WebkitBackdropFilter: 'blur(24px) saturate(180%)',
              willChange: 'transform, opacity'
            }}
          >
            {selectedChoice === 'varom' ? (
              /* VAROM UI: Sleek liquid-glass capsule/card with glowing accent sweep & fluid spring entrance */
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[420px] h-[420px] rounded-full opacity-55"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(14,165,233,0.34) 0%, rgba(34,211,238,0.16) 45%, transparent 72%)'
                  }}
                />
                <motion.div
                  initial={{ opacity: 0, scale: 0.88, y: 18 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 1.04, y: -10 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 24, mass: 0.85 }}
                  style={{
                    backdropFilter: 'blur(24px) saturate(180%)',
                    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
                    willChange: 'transform, opacity'
                  }}
                  className="relative max-w-md w-full rounded-[34px] border border-white/20 bg-white/[0.06] px-8 py-9 text-center shadow-[0_24px_64px_-12px_rgba(14,165,233,0.42),inset_0_1px_1px_rgba(255,255,255,0.38)] overflow-hidden"
                >
                  {/* Specular light refraction & glowing accent sweep */}
                  <motion.div
                    initial={{ x: '-120%', opacity: 0.2 }}
                    animate={{ x: '120%', opacity: 0.75 }}
                    transition={{ duration: 1.45, ease: 'easeInOut' }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-cyan-300/25 to-transparent"
                  />
                  <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 via-cyan-400 to-teal-400 text-slate-950 shadow-[0_10px_28px_rgba(14,165,233,0.5)]">
                    <Sparkles className="w-7 h-7" />
                  </div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-cyan-300/90 mb-2">
                    Liquid Glass Workspace Ready
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                    Welcome to{' '}
                    <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-teal-300 bg-clip-text text-transparent">
                      Varom UI
                    </span>
                  </h2>
                  <p className="mt-2.5 text-xs sm:text-sm text-slate-300/85">
                    Initializing Living Flow optics &amp; responsive layout...
                  </p>
                </motion.div>
              </>
            ) : (
              /* OLD UI: Distinct, cleaner classic frosted-glass transition with steady fade/scale curve (no neon glow) */
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.99 }}
                transition={{ duration: 0.48, ease: [0.25, 0.8, 0.25, 1] }}
                style={{
                  backdropFilter: 'blur(24px) saturate(180%)',
                  WebkitBackdropFilter: 'blur(24px) saturate(180%)',
                  willChange: 'transform, opacity'
                }}
                className="relative max-w-md w-full rounded-[28px] border border-white/14 bg-slate-900/75 px-8 py-9 text-center shadow-[0_20px_50px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.16)]"
              >
                <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] text-slate-200">
                  <Moon className="w-6 h-6" />
                </div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400 mb-2">
                  Classic Dark Workspace
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  Welcome to Old UI
                </h2>
                <p className="mt-2.5 text-xs sm:text-sm text-slate-400">
                  Loading classic AMOLED study interface...
                </p>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

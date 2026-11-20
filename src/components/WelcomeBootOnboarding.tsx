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

/**
 * Custom Bespoke Logo for Varom UI:
 * Liquid Glass Prism & Living Flow Orbital Crest
 */
const VaromUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const dim = size === 'lg' ? 'w-24 h-24 sm:w-28 sm:h-28' : 'w-14 h-14';
  return (
    <div
      className={`relative ${dim} rounded-[28px] p-1.5 bg-gradient-to-br from-sky-400/30 via-cyan-400/20 to-teal-400/30 border border-white/35 shadow-[0_18px_44px_-6px_rgba(14,165,233,0.58),inset_0_2px_2px_rgba(255,255,255,0.65)] flex items-center justify-center overflow-hidden`}
    >
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-[0_6px_16px_rgba(56,189,248,0.55)]"
      >
        <defs>
          <linearGradient id="varomPrismGrad" x1="12" y1="10" x2="108" y2="110" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#2DD4BF" />
          </linearGradient>
          <linearGradient id="varomInnerWing" x1="30" y1="24" x2="90" y2="96" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#BAE6FD" stopOpacity="0.75" />
          </linearGradient>
        </defs>
        <rect x="10" y="10" width="100" height="100" rx="28" fill="url(#varomPrismGrad)" fillOpacity="0.22" />
        <circle cx="60" cy="60" r="38" stroke="url(#varomPrismGrad)" strokeWidth="2.5" strokeDasharray="8 6" />
        {/* Stylized 'V' Liquid Prism Emblem */}
        <path
          d="M32 36L54.5 84C56.8 88.8 63.2 88.8 65.5 84L88 36"
          stroke="url(#varomPrismGrad)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M42 36L60 74L78 36"
          stroke="url(#varomInnerWing)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="60" cy="28" r="5" fill="#FFFFFF" />
      </svg>
    </div>
  );
};

/**
 * Custom Bespoke Logo for Old UI:
 * Classic Dark Obsidian & Gold Academic Shield Emblem
 */
const OldUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const dim = size === 'lg' ? 'w-24 h-24 sm:w-28 sm:h-28' : 'w-14 h-14';
  return (
    <div
      className={`relative ${dim} rounded-[26px] p-1.5 bg-[#0B1120] border-2 border-amber-400/45 shadow-[0_16px_40px_rgba(245,158,11,0.32)] flex items-center justify-center overflow-hidden`}
    >
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
      >
        <defs>
          <linearGradient id="oldGoldGrad" x1="20" y1="16" x2="100" y2="104" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FBBF24" />
            <stop offset="55%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#EA580C" />
          </linearGradient>
        </defs>
        {/* Classic Shield Frame */}
        <path
          d="M60 16L94 30V58C94 80.5 79.4 97.8 60 104C40.6 97.8 26 80.5 26 58V30L60 16Z"
          fill="#0F172A"
          stroke="url(#oldGoldGrad)"
          strokeWidth="4"
        />
        {/* Classic Crowned Crescent & Star */}
        <path
          d="M68 42C61.5 42 56.2 47.3 56.2 53.8C56.2 60.3 61.5 65.6 68 65.6C70.6 65.6 73 64.7 74.9 63.3C72.4 69.2 66.5 73.4 59.6 73.4C50.4 73.4 43 66 43 56.8C43 47.6 50.4 40.2 59.6 40.2C62.7 40.2 65.5 41 68 42Z"
          fill="url(#oldGoldGrad)"
        />
        <circle cx="71" cy="49" r="3.5" fill="#FDE68A" />
      </svg>
    </div>
  );
};

export const WelcomeBootOnboarding: React.FC = () => {
  const { authUser, completeOnboardingChoice, uiMode } = useStudy();
  const [step, setStep] = useState<'booting' | 'welcome' | 'select' | 'mode_welcome'>('booting');
  const [bootCaptionIndex, setBootCaptionIndex] = useState<number>(0);
  const [selectedChoice, setSelectedChoice] = useState<UiExperienceMode | null>(null);
  const [flashCardChoice, setFlashCardChoice] = useState<UiExperienceMode | null>(null);
  const [isLocking, setIsLocking] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const userName = authUser?.displayName || authUser?.email?.split('@')[0] || 'Student';

  // Booting Sequence -> slow smooth blur transition into Welcome screen
  useEffect(() => {
    if (step !== 'booting') return;

    const t1 = window.setTimeout(() => setBootCaptionIndex(1), 200);
    const doneTimer = window.setTimeout(() => {
      setStep('welcome');
    }, 450);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(doneTimer);
    };
  }, [step]);

  // Step 1: User selects Varom UI or Old UI -> show the bouncy blur welcome animation with custom logo
  const handleProceedToModeWelcome = () => {
    if (!selectedChoice || isLocking) return;
    setErrorMsg(null);
    setStep('mode_welcome');
  };

  // Step 2: User clicks "Continue" or auto-completes (~1.75s) inside the selected UI's welcome animation -> lock & enter that UI
  const handleEnterSelectedUi = async () => {
    if (!selectedChoice || isLocking) return;
    setIsLocking(true);
    setErrorMsg(null);
    try {
      await completeOnboardingChoice(selectedChoice);
    } catch (err: any) {
      setStep('select');
      setErrorMsg(err?.message || 'Could not save your device selection. Please try again.');
      setIsLocking(false);
    }
  };

  // Auto-advance the cinematic 2-second Varom UI booting animation (or 1.2s grounded fade for Old UI)
  useEffect(() => {
    if (step !== 'mode_welcome' || !selectedChoice || isLocking) return;
    const delayMs = selectedChoice === 'varom' ? 2000 : 1200;
    const autoTimer = window.setTimeout(() => {
      handleEnterSelectedUi();
    }, delayMs);
    return () => window.clearTimeout(autoTimer);
  }, [step, selectedChoice, isLocking]);

  return (
    <div className="fixed inset-0 z-[100] overflow-hidden select-none bg-[#050811]">
      <AnimatePresence mode="wait">
        {step === 'booting' ? (
          /* STAGE 0: Multi-Colored Mini Circles Booting Animation */
          <motion.div
            key="boot-sequence"
            initial={{ opacity: 0, filter: 'blur(14px)', scale: 0.96 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(22px)', scale: 1.05 }}
            transition={{ duration: 0.78, ease: SLOW_BLUR_EASE }}
            className="absolute inset-0 overflow-y-auto flex flex-col justify-between px-4 sm:px-8 py-8 sm:py-10 bg-[#050811] text-white"
          >
            <div className="relative z-10 flex-1 flex flex-col items-center justify-between max-w-xl w-full mx-auto py-6">
              <div className="h-4" aria-hidden="true" />

              <div className="flex flex-col items-center text-center space-y-8 my-auto">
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

                  <div className="absolute inset-8 rounded-full bg-sky-500/20 blur-2xl pointer-events-none" />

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
            <div className="relative z-10 flex-1 flex flex-col items-center justify-between max-w-3xl w-full mx-auto py-4">
              <motion.div
                initial={{ opacity: 0, y: -8, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: 0.15, duration: 0.6, ease: SLOW_BLUR_EASE }}
                className="flex items-center gap-2 text-xs font-medium text-[#5A6275] dark:text-[#9AA3B8]"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{authUser ? `Signed in as ${userName}` : 'Workspace Ready'}</span>
              </motion.div>

              <div className="flex flex-col items-center text-center space-y-8 my-auto py-8">
                <motion.div
                  initial={{ opacity: 0, scale: 0.88, filter: 'blur(12px)' }}
                  animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                  transition={{ delay: 0.12, duration: 0.75, ease: SLOW_BLUR_EASE }}
                  className="relative flex items-center justify-center w-36 h-36"
                >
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
                    Your Study Alpha pro workspace is ready for this device. Tap continue to choose your interface experience.
                  </motion.p>
                </div>
              </div>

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
            <div className="relative z-10 flex-1 flex flex-col justify-between max-w-4xl w-full mx-auto py-2 sm:py-4 gap-6">
              <div className="text-center space-y-2 pt-2">
                <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#14171F] dark:text-[#F2F4F8]">
                  Choose Your Study Alpha pro Interface
                </h2>
                <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] max-w-xl mx-auto">
                  Select your preferred interface experience below to continue.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 my-auto">
                {/* Option 1: Old UI (dark) */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChoice('old');
                    setFlashCardChoice('old');
                    window.setTimeout(() => setFlashCardChoice((c) => (c === 'old' ? null : c)), 520);
                  }}
                  disabled={isLocking}
                  className={`no-liquid relative overflow-hidden group text-left rounded-[28px] p-6 sm:p-7 transition-all duration-300 cursor-pointer flex flex-col justify-between gap-6 border-2 ${
                    selectedChoice === 'old'
                      ? 'border-amber-400 bg-[#0B1120] text-white shadow-[0_0_0_2px_rgba(251,191,36,0.55),0_20px_48px_-10px_rgba(245,158,11,0.48),inset_0_0_24px_rgba(245,158,11,0.22)]'
                      : 'border-white/10 bg-[#070B16] text-slate-100 hover:border-amber-400/50 shadow-xl'
                  }`}
                >
                  {flashCardChoice === 'old' && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[26px] border-2 border-amber-300 shadow-[0_0_32px_rgba(251,191,36,0.75),inset_0_0_28px_rgba(251,191,36,0.45)] animate-ping"
                    />
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <OldUiCustomLogo size="sm" />
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                        selectedChoice === 'old'
                          ? 'bg-amber-500 text-slate-950 shadow-sm'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {selectedChoice === 'old' ? (
                        <>
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          <span>Selected</span>
                        </>
                      ) : (
                        <span>Classic Mode</span>
                      )}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Moon className="w-5 h-5 text-amber-400" />
                      <span className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                        Old UI (dark)
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      Simple classic dark interface — fast flat transitions, simple backflow, and zero extra blur overhead.
                    </p>
                  </div>
                </button>

                {/* Option 2: Varom UI (beta) */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChoice('varom');
                    setFlashCardChoice('varom');
                    window.setTimeout(() => setFlashCardChoice((c) => (c === 'varom' ? null : c)), 520);
                  }}
                  disabled={isLocking}
                  className={`no-liquid relative overflow-hidden group text-left rounded-[28px] p-6 sm:p-7 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-6 border-2 ${
                    selectedChoice === 'varom'
                      ? 'border-[#1A73E8] bg-white text-[#14171F] shadow-[0_20px_48px_-12px_rgba(26,115,232,0.28)]'
                      : 'border-black/10 dark:border-white/10 bg-white text-[#14171F] hover:border-[#1A73E8]/50 shadow-xl'
                  }`}
                >
                  {flashCardChoice === 'varom' && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[26px] border-2 border-[#1A73E8] animate-ping"
                    />
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <VaromUiCustomLogo size="sm" />
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                        selectedChoice === 'varom'
                          ? 'bg-[#1A73E8] text-white shadow-sm'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {selectedChoice === 'varom' ? (
                        <>
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          <span>Selected</span>
                        </>
                      ) : (
                        <span>Varom OS</span>
                      )}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-[#1A73E8]" />
                      <span className="text-xl sm:text-2xl font-bold tracking-tight text-[#14171F]">
                        Varom UI (beta)
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#5A6275] leading-relaxed">
                      Liquid Glass Varom OS interface — water-like refraction, Gemini Color Dust backdrop, and 60fps spring physics.
                    </p>
                  </div>
                </button>
              </div>

              {errorMsg && (
                <div className="rounded-full border border-rose-500/30 bg-rose-500/10 px-4 py-3 flex items-center justify-center gap-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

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
                  onClick={handleProceedToModeWelcome}
                  className={`w-full sm:w-auto flex items-center justify-center gap-2.5 rounded-full px-8 py-3.5 text-sm font-bold text-white shadow-lg transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    selectedChoice === 'old'
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-[0_12px_28px_-8px_rgba(245,158,11,0.45)]'
                      : 'bg-gradient-to-r from-sky-500 to-cyan-500 shadow-[0_12px_28px_-8px_rgba(14,165,233,0.45)]'
                  }`}
                >
                  {selectedChoice === 'old' ? (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Launch Old UI</span>
                    </>
                  ) : selectedChoice === 'varom' ? (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Launch Varom UI</span>
                    </>
                  ) : (
                    <span>Select an Interface Above</span>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        ) : (
          /* STAGE 3: Distinct Fullscreen Booting Animation (Varom Gemini Color Dust vs Old UI Classic Fade) */
          <motion.div
            key={`mode-welcome-${selectedChoice || 'varom'}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 flex items-center justify-center px-4 sm:px-5 py-5 bg-[#050814] text-white overflow-hidden"
          >
            {selectedChoice === 'varom' ? (
              /* VAROM UI LAUNCH: 2s Swirling Gemini Color Dust + Stardust Sparks + blur(28px) saturate(200%) Liquid Glass Card */
              <>
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                  <div
                    className="gemini-dust-a absolute -top-24 -left-24 w-[70vw] h-[70vw] rounded-full opacity-55"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(29,78,216,0.92) 0%, rgba(6,182,212,0.55) 45%, transparent 72%)'
                    }}
                  />
                  <div
                    className="gemini-dust-b absolute top-[10%] -right-24 w-[72vw] h-[72vw] rounded-full opacity-55"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(124,58,237,0.92) 0%, rgba(79,70,229,0.55) 45%, transparent 72%)'
                    }}
                  />
                  <div
                    className="gemini-dust-c absolute -bottom-28 left-[15%] w-[74vw] h-[60vw] rounded-full opacity-50"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(217,70,239,0.85) 0%, rgba(34,211,238,0.52) 48%, transparent 72%)'
                    }}
                  />
                  {BOOT_MINI_CIRCLES.map((spark, idx) => (
                    <span
                      key={spark.angleDeg}
                      className="gemini-stardust-dot absolute rounded-full"
                      style={{
                        left: `${14 + idx * 14}%`,
                        top: `${18 + ((idx * 23) % 64)}%`,
                        width: '4px',
                        height: '4px',
                        backgroundColor: spark.color,
                        boxShadow: `0 0 14px ${spark.glow}`,
                        animationDelay: spark.delay
                      }}
                    />
                  ))}
                </div>

                <motion.div
                  initial={{ opacity: 0, scale: 0.84, y: 28 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 22, mass: 0.85 }}
                  style={{
                    backdropFilter: 'blur(28px) saturate(200%)',
                    WebkitBackdropFilter: 'blur(28px) saturate(200%)',
                    transform: 'translate3d(0, 0, 0)'
                  }}
                  className="relative z-10 my-auto max-w-md w-full rounded-[34px] border border-white/25 bg-white/[0.09] px-6 sm:px-9 py-7 sm:py-10 text-center shadow-[0_28px_80px_-10px_rgba(79,70,229,0.58),inset_0_1.5px_2px_rgba(255,255,255,0.48)] overflow-hidden"
                >
                  <motion.div
                    initial={{ x: '-130%', opacity: 0.25 }}
                    animate={{ x: '130%', opacity: 0.8 }}
                    transition={{ duration: 1.4, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1.2 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-cyan-300/25 to-transparent"
                  />

                  <motion.div
                    initial={{ scale: 0.5, y: -12 }}
                    animate={{ scale: 1, y: 0 }}
                    transition={{ type: 'spring', stiffness: 340, damping: 18 }}
                    className="mx-auto mb-6 flex justify-center"
                  >
                    <VaromUiCustomLogo size="lg" />
                  </motion.div>

                  <p className="text-[11px] font-extrabold uppercase tracking-[0.26em] text-cyan-300 mb-2">
                    Varom OS Liquid Glass
                  </p>
                  <h2
                    className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
                    style={{ textShadow: '0 0 24px rgba(56, 189, 248, 0.55)' }}
                  >
                    Welcome to{' '}
                    <span className="bg-gradient-to-r from-cyan-200 via-sky-300 to-fuchsia-300 bg-clip-text text-transparent">
                      Varom UI
                    </span>
                  </h2>
                  <p className="mt-2.5 text-xs sm:text-sm font-medium text-slate-200/90 leading-relaxed">
                    Initializing liquid glass refraction &amp; Gemini Color Dust...
                  </p>

                  <div className="mt-7 flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isLocking}
                      onClick={() => setStep('select')}
                      className="px-5 py-3.5 rounded-full border border-white/20 bg-white/10 hover:bg-white/15 text-xs font-extrabold text-slate-200 transition cursor-pointer"
                    >
                      Change
                    </button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03, y: -2 }}
                      whileTap={{ scale: 0.95 }}
                      disabled={isLocking}
                      onClick={handleEnterSelectedUi}
                      className="flex-1 flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-sky-500 via-indigo-500 to-fuchsia-500 py-3.5 px-6 text-sm sm:text-base font-extrabold text-white shadow-[0_14px_32px_-6px_rgba(99,102,241,0.58)] cursor-pointer disabled:opacity-50"
                    >
                      {isLocking ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Entering...</span>
                        </>
                      ) : (
                        <>
                          <span>Continue</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </motion.button>
                  </div>
                </motion.div>
              </>
            ) : (
              /* OLD UI LAUNCH: Simple Grounded Classic Frosted Card — Zero Color Dust / Zero Neon Glow */
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.35, ease: [0.2, 0, 0, 1] }}
                style={{
                  backdropFilter: 'blur(16px)',
                  WebkitBackdropFilter: 'blur(16px)'
                }}
                className="relative my-auto max-w-md w-full rounded-[24px] border border-white/15 bg-[#0B1120]/95 px-6 sm:px-9 py-6 sm:py-9 text-center shadow-[0_20px_50px_rgba(0,0,0,0.8)]"
              >
                <div className="mx-auto mb-6 flex justify-center">
                  <OldUiCustomLogo size="lg" />
                </div>

                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400/90 mb-2">
                  Classic Dark Mode
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  Welcome to <span className="text-amber-400">Old UI</span>
                </h2>
                <p className="mt-2.5 text-xs sm:text-sm font-medium text-slate-300 leading-relaxed">
                  Clean classic dark design with grounded transitions is ready for your device.
                </p>

                <div className="mt-7 flex items-center gap-3">
                  <button
                    type="button"
                    disabled={isLocking}
                    onClick={() => setStep('select')}
                    className="px-5 py-3.5 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-extrabold text-slate-300 transition cursor-pointer"
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    disabled={isLocking}
                    onClick={handleEnterSelectedUi}
                    className="flex-1 flex items-center justify-center gap-2 rounded-full bg-amber-500 hover:bg-amber-400 py-3.5 px-6 text-sm sm:text-base font-extrabold text-slate-950 shadow-md cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {isLocking ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Entering...</span>
                      </>
                    ) : (
                      <>
                        <span>Continue</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

/**
 * Full-Screen Mode-Switch "Booting / Welcome" Transition Overlay
 * - Varom UI: 2-second swirling Gemini Color Dust + stardust sparks + blur(28px) saturate(200%) card
 * - Old UI: Simple, grounded classical frosted-glass fade
 */
export const ModeSwitchWelcomeOverlay: React.FC<{ mode: UiExperienceMode | null }> = ({ mode }) => {
  return (
    <AnimatePresence>
      {mode && (
        <motion.div
          key={`live-mode-switch-${mode}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[2147483646] flex items-center justify-center px-4 sm:px-5 py-5 bg-[#050814]/94 text-white select-none overflow-hidden"
        >
          {mode === 'varom' ? (
            <>
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                <div
                  className="gemini-dust-a absolute -top-24 -left-24 w-[70vw] h-[70vw] rounded-full opacity-55"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(29,78,216,0.92) 0%, rgba(6,182,212,0.55) 45%, transparent 72%)'
                  }}
                />
                <div
                  className="gemini-dust-b absolute top-[12%] -right-24 w-[72vw] h-[72vw] rounded-full opacity-55"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(124,58,237,0.92) 0%, rgba(79,70,229,0.55) 45%, transparent 72%)'
                  }}
                />
                <div
                  className="gemini-dust-c absolute -bottom-28 left-[15%] w-[74vw] h-[60vw] rounded-full opacity-50"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(217,70,239,0.85) 0%, rgba(34,211,238,0.52) 48%, transparent 72%)'
                  }}
                />
                {BOOT_MINI_CIRCLES.map((spark, idx) => (
                  <span
                    key={spark.angleDeg}
                    className="gemini-stardust-dot absolute rounded-full"
                    style={{
                      left: `${12 + idx * 14}%`,
                      top: `${16 + ((idx * 25) % 66)}%`,
                      width: '4px',
                      height: '4px',
                      backgroundColor: spark.color,
                      boxShadow: `0 0 14px ${spark.glow}`,
                      animationDelay: spark.delay
                    }}
                  />
                ))}
              </div>

              <motion.div
                initial={{ opacity: 0, scale: 0.84, y: 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -10 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22, mass: 0.85 }}
                style={{
                  backdropFilter: 'blur(28px) saturate(200%)',
                  WebkitBackdropFilter: 'blur(28px) saturate(200%)',
                  transform: 'translate3d(0, 0, 0)'
                }}
                className="relative z-10 my-auto max-w-md w-full rounded-[34px] border border-white/25 bg-white/[0.09] px-6 sm:px-8 py-7 sm:py-10 text-center shadow-[0_28px_80px_-10px_rgba(79,70,229,0.58),inset_0_1.5px_2px_rgba(255,255,255,0.48)] overflow-hidden"
              >
                <motion.div
                  initial={{ x: '-130%', opacity: 0.3 }}
                  animate={{ x: '130%', opacity: 0.85 }}
                  transition={{ duration: 1.35, ease: 'easeInOut' }}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-cyan-300/30 to-transparent"
                />
                <div className="mx-auto mb-5 flex justify-center">
                  <VaromUiCustomLogo size="lg" />
                </div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.26em] text-cyan-300 mb-2">
                  Varom OS Liquid Glass
                </p>
                <h2
                  className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
                  style={{ textShadow: '0 0 24px rgba(56, 189, 248, 0.55)' }}
                >
                  Welcome to{' '}
                  <span className="bg-gradient-to-r from-cyan-200 via-sky-300 to-fuchsia-300 bg-clip-text text-transparent">
                    Varom UI
                  </span>
                </h2>
                <p className="mt-2 text-xs sm:text-sm font-medium text-slate-200/90">
                  Launching Varom UI Workspace...
                </p>
              </motion.div>
            </>
          ) : (
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.32, ease: [0.2, 0, 0, 1] }}
              style={{
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)'
              }}
              className="relative my-auto max-w-md w-full rounded-[24px] border border-white/15 bg-[#0B1120]/95 px-6 sm:px-8 py-6 sm:py-9 text-center shadow-[0_20px_50px_rgba(0,0,0,0.82)]"
            >
              <div className="mx-auto mb-5 flex justify-center">
                <OldUiCustomLogo size="lg" />
              </div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400/90 mb-2">
                Classic Dark Mode
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Welcome to <span className="text-amber-400">Old UI</span>
              </h2>
              <p className="mt-2 text-xs sm:text-sm font-medium text-slate-300">
                Switching to Classic Dark Workspace...
              </p>
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};


import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { UiExperienceMode } from '../services/authAndDeviceService';
import {
  ArrowRight,
  Check,
  ShieldCheck,
  Sparkles,
  Loader2,
  AlertCircle
} from 'lucide-react';
import varomUiProfileImg from '../assets/images/varom_ui_profile_1795856918096.jpg';
import oldUiProfileImg from '../assets/images/old_ui_profile_1795856917417.jpg';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';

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
 * Custom Profile Picture for Varom UI:
 * Luminous translucent crystal glass prism emblem
 */
export const VaromUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const [imgError, setImgError] = useState(false);
  const dim = size === 'lg' ? 'w-24 h-24 sm:w-28 sm:h-28 rounded-[26px]' : 'w-14 h-14 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-sky-400/50 via-cyan-300/40 to-teal-300/50 border border-white/60 shadow-[0_12px_30px_-6px_rgba(14,165,233,0.42)] flex items-center justify-center overflow-hidden shrink-0`}
    >
      {!imgError ? (
        <ProgressiveFolderImage
          src={varomUiProfileImg}
          alt="Varom UI Profile"
          priority="high"
          wrapperClassName="w-full h-full rounded-[inherit] overflow-hidden"
          className="w-full h-full object-cover rounded-[inherit]"
          onAllFailed={() => setImgError(true)}
        />
      ) : (
        <div className="w-full h-full rounded-[inherit] bg-gradient-to-br from-sky-500 to-cyan-400 flex items-center justify-center text-white font-black text-lg">
          V
        </div>
      )}
    </div>
  );
};

/**
 * Custom Profile Picture for Old UI:
 * Matte obsidian & glowing emerald (#10B981) crest matching StudyPanda aesthetic
 */
export const OldUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const [imgError, setImgError] = useState(false);
  const dim = size === 'lg' ? 'w-24 h-24 sm:w-28 sm:h-28 rounded-[26px]' : 'w-14 h-14 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-emerald-400/60 via-emerald-600/30 to-zinc-800 border border-emerald-500/45 shadow-[0_12px_30px_-6px_rgba(16,185,129,0.42)] flex items-center justify-center overflow-hidden shrink-0`}
    >
      {!imgError ? (
        <ProgressiveFolderImage
          src={oldUiProfileImg}
          alt="Old UI Profile"
          priority="high"
          wrapperClassName="w-full h-full rounded-[inherit] overflow-hidden"
          className="w-full h-full object-cover rounded-[inherit]"
          onAllFailed={() => setImgError(true)}
        />
      ) : (
        <div className="w-full h-full rounded-[inherit] bg-[#020504] flex items-center justify-center text-emerald-400 font-black text-lg">
          SP
        </div>
      )}
    </div>
  );
};

export const WelcomeBootOnboarding: React.FC = () => {
  const { authUser, completeOnboardingChoice } = useStudy();
  const [step, setStep] = useState<'booting' | 'welcome' | 'select'>('booting');
  const [bootCaptionIndex, setBootCaptionIndex] = useState<number>(0);
  const [selectedChoice, setSelectedChoice] = useState<UiExperienceMode | null>(null);
  const [isLocking, setIsLocking] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectModeCard = (choice: UiExperienceMode) => {
    setSelectedChoice(choice);
    setErrorMsg(null);
  };

  const userName = authUser?.displayName || authUser?.email?.split('@')[0] || 'Student';

  // Booting Sequence -> smooth reveal into Welcome screen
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

  // Instant entry directly into the chosen UI — no "Welcome to Varom UI / Old UI" transition screen
  const handleEnterSelectedUi = async () => {
    if (!selectedChoice || isLocking) return;
    setIsLocking(true);
    setErrorMsg(null);
    try {
      await completeOnboardingChoice(selectedChoice);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save your device selection. Please try again.');
      setIsLocking(false);
    }
  };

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
                    <ProgressiveFolderImage
                      src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                      alt="Study Alpha pro"
                      priority="high"
                      wrapperClassName="w-full h-full rounded-[18px] overflow-hidden"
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
          /* STAGE 1: Welcome to Study Alpha pro */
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
                    <ProgressiveFolderImage
                      src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                      alt="Study Alpha pro"
                      priority="high"
                      wrapperClassName="w-full h-full rounded-[20px] overflow-hidden"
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
        ) : (
          /* STAGE 2: Interface Selector — Old UI (StudyPanda Emerald Dark) vs Varom UI (Liquid Glass) */
          <motion.div
            key="ui-selector-stage"
            initial={{ opacity: 0, filter: 'blur(16px)', scale: 0.97 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(14px)' }}
            transition={{ duration: 0.55, ease: SLOW_BLUR_EASE }}
            className="absolute inset-0 overflow-y-auto flex flex-col justify-between px-4 sm:px-8 py-8 sm:py-10 bg-[#020504] text-white"
            style={{
              background:
                'radial-gradient(circle at 50% 0%, rgba(16, 185, 129, 0.14) 0%, transparent 50%), radial-gradient(circle at 80% 80%, rgba(14, 165, 233, 0.08) 0%, transparent 50%), #020504'
            }}
          >
            <div className="relative z-10 flex-1 flex flex-col justify-between max-w-4xl w-full mx-auto py-2 sm:py-4 gap-6">
              <div className="text-center space-y-2 pt-2">
                <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
                  Choose Your{' '}
                  <span className="text-transparent bg-clip-text bg-gradient-to-br from-emerald-300 to-emerald-500 drop-shadow-[0_0_16px_rgba(16,185,129,0.45)]">
                    Interface
                  </span>
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 max-w-xl mx-auto">
                  Select your preferred interface experience below to enter instantly.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 my-auto">
                {/* Option 1: Old UI (StudyPanda Emerald Dark) */}
                <motion.button
                  type="button"
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => handleSelectModeCard('old')}
                  disabled={isLocking}
                  className={`no-liquid relative overflow-hidden group text-left rounded-[24px] p-6 sm:p-7 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-6 border bg-[#111111] ${
                    selectedChoice === 'old'
                      ? 'border-emerald-500 shadow-[0_14px_38px_rgba(16,185,129,0.22)] ring-1 ring-emerald-500/40'
                      : 'border-zinc-800/80 hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.12)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <OldUiCustomLogo size="sm" />
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                        selectedChoice === 'old'
                          ? 'bg-emerald-500 text-black shadow-[0_0_16px_rgba(16,185,129,0.45)]'
                          : 'bg-zinc-900 border border-emerald-500/30 text-emerald-400'
                      }`}
                    >
                      {selectedChoice === 'old' ? (
                        <>
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          <span>Selected</span>
                        </>
                      ) : (
                        <span>Free Classic</span>
                      )}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xl sm:text-2xl font-black tracking-tight text-white group-hover:text-emerald-400 transition-colors">
                      Old UI
                    </div>
                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                      Obsidian dark workspace with emerald glow accents, crisp fast cards, smooth animations, and instant free access to all regular batches.
                    </p>
                  </div>
                </motion.button>

                {/* Option 2: Varom UI (beta) */}
                <motion.button
                  type="button"
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => handleSelectModeCard('varom')}
                  disabled={isLocking}
                  className={`no-liquid relative overflow-hidden group text-left rounded-[24px] p-6 sm:p-7 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-6 border ${
                    selectedChoice === 'varom'
                      ? 'border-sky-400 bg-white text-[#14171F] shadow-[0_18px_42px_-8px_rgba(14,165,233,0.42)] ring-1 ring-sky-400/50'
                      : 'border-white/15 bg-white/95 text-[#14171F] hover:border-sky-400/60 shadow-xl'
                  }`}
                >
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
                      <span className="text-xl sm:text-2xl font-black tracking-tight text-[#14171F]">
                        Varom UI (beta)
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#5A6275] leading-relaxed">
                      Liquid Glass Varom OS interface — translucent refraction cards, soft daylight canvas, and 60fps spring motion.
                    </p>
                  </div>
                </motion.button>
              </div>

              {errorMsg && (
                <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 flex items-center justify-center gap-2 text-xs text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 pb-2">
                <button
                  type="button"
                  disabled={isLocking}
                  onClick={() => setStep('welcome')}
                  className="no-liquid rounded-xl px-5 py-2.5 text-xs font-bold bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700 transition cursor-pointer"
                >
                  Back
                </button>

                <button
                  type="button"
                  disabled={!selectedChoice || isLocking}
                  onClick={handleEnterSelectedUi}
                  className={`no-liquid w-full sm:w-auto flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl text-sm font-black uppercase tracking-wide cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-all ${
                    selectedChoice === 'old'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_6px_22px_rgba(16,185,129,0.35)]'
                      : selectedChoice === 'varom'
                      ? 'bg-gradient-to-r from-sky-500 to-cyan-500 text-white shadow-[0_12px_28px_-8px_rgba(14,165,233,0.5)]'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-500'
                  }`}
                >
                  {isLocking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Entering...</span>
                    </>
                  ) : selectedChoice === 'old' ? (
                    <>
                      <span>Enter Old UI</span>
                      <ArrowRight className="w-4 h-4 stroke-[3]" />
                    </>
                  ) : selectedChoice === 'varom' ? (
                    <>
                      <span>Enter Varom UI</span>
                      <ArrowRight className="w-4 h-4 stroke-[3]" />
                    </>
                  ) : (
                    <span>Select an Interface Above</span>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

/**
 * Welcome transition overlay intentionally removed per user request for instant UI switching.
 */
export const ModeSwitchWelcomeOverlay: React.FC<{ mode: UiExperienceMode | null }> = () => null;

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { UiExperienceMode } from '../services/authAndDeviceService';
import {
  ArrowRight,
  Check,
  ShieldCheck,
  Sparkles,
  Crown,
  Loader2,
  AlertCircle,
  Lock,
  Terminal
} from 'lucide-react';
import varomUiProfileImg from '../assets/images/varom_ui_profile_1795856918096.jpg';
import oldUiProfileImg from '../assets/images/old_ui_profile_1795856917417.jpg';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';

const BOOT_MINI_CIRCLES = [
  { color: '#38BDF8', glow: 'rgba(56, 189, 248, 0.75)', angleDeg: 0, delay: '0s' },
  { color: '#34D399', glow: 'rgba(52, 211, 153, 0.75)', angleDeg: 60, delay: '0.22s' },
  { color: '#FBBF24', glow: 'rgba(251, 191, 36, 0.75)', angleDeg: 120, delay: '0.44s' },
  { color: '#FB7185', glow: 'rgba(251, 113, 133, 0.75)', angleDeg: 180, delay: '0.66s' },
  { color: '#A78BFA', glow: 'rgba(167, 139, 250, 0.75)', angleDeg: 240, delay: '0.88s' },
  { color: '#22D3EE', glow: 'rgba(34, 211, 238, 0.75)', angleDeg: 300, delay: '1.1s' }
];

const SLOW_BLUR_EASE = [0.22, 1, 0.36, 1] as const;

export const VaromUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const [imgError, setImgError] = useState(false);
  const dim = size === 'lg' ? 'w-24 h-24 sm:w-28 sm:h-28 rounded-[26px]' : 'w-14 h-14 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-sky-400/50 via-cyan-300/40 to-blue-400/50 border border-white/80 shadow-[0_12px_30px_-6px_rgba(14,165,233,0.35)] flex items-center justify-center overflow-hidden shrink-0`}
    >
      {!imgError ? (
        <ProgressiveFolderImage
          src={varomUiProfileImg}
          alt="Clean UI Profile"
          priority="high"
          wrapperClassName="w-full h-full rounded-[inherit] overflow-hidden"
          className="w-full h-full object-cover rounded-[inherit]"
          onAllFailed={() => setImgError(true)}
        />
      ) : (
        <div className="w-full h-full rounded-[inherit] bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center text-white font-black text-lg">
          C
        </div>
      )}
    </div>
  );
};

export const SudharshanUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const dim = size === 'lg' ? 'w-24 h-24 sm:w-28 sm:h-28 rounded-[26px]' : 'w-14 h-14 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-600 border border-amber-400/60 shadow-[0_12px_30px_-6px_rgba(245,158,11,0.42)] flex items-center justify-center overflow-hidden shrink-0`}
    >
      <div className="w-full h-full rounded-[inherit] bg-[#0E1015] flex items-center justify-center text-amber-400">
        <Crown className={size === 'lg' ? 'w-11 h-11' : 'w-6 h-6'} />
      </div>
    </div>
  );
};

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
          alt="Griffin OS Profile"
          priority="high"
          wrapperClassName="w-full h-full rounded-[inherit] overflow-hidden"
          className="w-full h-full object-cover rounded-[inherit]"
          onAllFailed={() => setImgError(true)}
        />
      ) : (
        <div className="w-full h-full rounded-[inherit] bg-[#020504] flex items-center justify-center text-emerald-400 font-black text-lg">
          G
        </div>
      )}
    </div>
  );
};

const BOOT_STAGES = [
  'Initializing Study Alpha pro Engine...',
  'Loading Study Batches & Cloud Vault...',
  'Study is the Key to success.'
];

export const WelcomeBootOnboarding: React.FC = () => {
  const { authUser, completeOnboardingChoice } = useStudy();
  const [step, setStep] = useState<'booting' | 'welcome' | 'select'>('booting');
  const [bootCaptionIndex, setBootCaptionIndex] = useState<number>(0);
  const [bootProgress, setBootProgress] = useState<number>(12);
  const [selectedChoice, setSelectedChoice] = useState<UiExperienceMode | null>('varom');
  const [isLocking, setIsLocking] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectModeCard = (choice: UiExperienceMode) => {
    setSelectedChoice(choice);
    setErrorMsg(null);
  };

  const userName = authUser?.displayName || authUser?.email?.split('@')[0] || 'Student';

  useEffect(() => {
    if (step !== 'booting') return;

    const p1 = window.setTimeout(() => {
      setBootCaptionIndex(1);
      setBootProgress(58);
    }, 650);
    const p2 = window.setTimeout(() => {
      setBootCaptionIndex(2);
      setBootProgress(100);
    }, 1350);
    const doneTimer = window.setTimeout(() => {
      setStep('welcome');
    }, 2150);

    return () => {
      window.clearTimeout(p1);
      window.clearTimeout(p2);
      window.clearTimeout(doneTimer);
    };
  }, [step]);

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
    <div className="fixed inset-0 z-[100] overflow-hidden select-none bg-[#ECF4FC]">
      <AnimatePresence mode="wait">
        {step === 'booting' ? (
          <motion.div
            key="boot-sequence"
            initial={{ opacity: 0, filter: 'blur(14px)', scale: 0.96 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(22px)', scale: 1.05 }}
            transition={{ duration: 0.65, ease: SLOW_BLUR_EASE }}
            className="absolute inset-0 overflow-y-auto flex flex-col justify-between px-4 sm:px-8 py-8 sm:py-10 bg-[#ECF4FC] text-[#14171F]"
          >
            <div className="relative z-10 flex-1 flex flex-col items-center justify-between max-w-xl w-full mx-auto py-6">
              <div className="h-4" aria-hidden="true" />

              <div className="flex flex-col items-center text-center space-y-8 my-auto w-full">
                <motion.div
                  initial={{ scale: 0.78, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 22 }}
                  className="relative flex items-center justify-center w-44 h-44"
                >
                  {/* Outer Pulsing Halo Ring */}
                  <motion.div
                    animate={{ scale: [1, 1.12, 1], opacity: [0.35, 0.7, 0.35] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute inset-2 rounded-full border-2 border-sky-400/35 pointer-events-none"
                  />

                  {/* Rotating Multi-Colored Mini Circles Orbit */}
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

                  <div className="absolute inset-8 rounded-full bg-sky-400/25 blur-2xl pointer-events-none" />

                  <motion.div
                    animate={{ y: [0, -4, 0] }}
                    transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                    className="relative z-10 w-24 h-24 rounded-[26px] bg-white/95 border border-slate-200/90 p-1.5 shadow-[0_18px_40px_rgba(15,23,42,0.16)] overflow-hidden"
                  >
                    <ProgressiveFolderImage
                      src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                      alt="Study Alpha pro"
                      priority="high"
                      wrapperClassName="w-full h-full rounded-[20px] overflow-hidden"
                      className="w-full h-full rounded-[20px] object-cover"
                    />
                  </motion.div>
                </motion.div>

                <div className="space-y-3 w-full max-w-xs mx-auto">
                  <motion.h1
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.15, duration: 0.5 }}
                    className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#14171F]"
                  >
                    Study{' '}
                    <span className="bg-gradient-to-r from-sky-500 to-blue-600 bg-clip-text text-transparent">
                      Alpha pro
                    </span>
                  </motion.h1>

                  <AnimatePresence mode="wait">
                    <motion.p
                      key={bootCaptionIndex}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.25 }}
                      className="text-xs sm:text-sm font-semibold text-[#5A6275] min-h-[20px]"
                    >
                      {BOOT_STAGES[bootCaptionIndex]}
                    </motion.p>
                  </AnimatePresence>

                  {/* Animated Smooth Progress Bar */}
                  <div className="w-full h-1.5 rounded-full bg-slate-200/90 overflow-hidden p-0.5">
                    <motion.div
                      initial={{ width: '10%' }}
                      animate={{ width: `${bootProgress}%` }}
                      transition={{ duration: 0.55, ease: 'easeOut' }}
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 via-blue-600 to-cyan-500"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep('welcome')}
                className="text-xs font-semibold text-[#5A6275] hover:text-[#14171F] transition-colors cursor-pointer"
              >
                Skip Intro
              </button>
            </div>
          </motion.div>
        ) : step === 'welcome' ? (
          <motion.div
            key="welcome-reveal"
            initial={{ opacity: 0, filter: 'blur(20px)', scale: 0.96 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(16px)', scale: 1.03 }}
            transition={{ duration: 0.7, ease: SLOW_BLUR_EASE }}
            className="absolute inset-0 overflow-y-auto flex flex-col justify-between px-4 sm:px-8 py-8 sm:py-10 bg-[#ECF4FC] text-[#14171F]"
          >
            <div className="relative z-10 flex-1 flex flex-col items-center justify-between max-w-3xl w-full mx-auto py-4">
              <motion.div
                initial={{ opacity: 0, y: -8, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: 0.12, duration: 0.5, ease: SLOW_BLUR_EASE }}
                className="flex items-center gap-2 text-xs font-semibold text-[#5A6275]"
              >
                <ShieldCheck className="w-4 h-4 text-[#1A73E8]" />
                <span>{authUser ? `Signed in as ${userName}` : 'Workspace Ready'}</span>
              </motion.div>

              <div className="flex flex-col items-center text-center space-y-7 my-auto py-8">
                <motion.div
                  initial={{ opacity: 0, scale: 0.85, filter: 'blur(12px)' }}
                  animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                  transition={{ delay: 0.1, duration: 0.65, ease: SLOW_BLUR_EASE }}
                  className="relative flex items-center justify-center w-36 h-36"
                >
                  <div className="absolute inset-0 rounded-full bg-sky-400/20 blur-2xl animate-pulse pointer-events-none" />
                  <div className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-[28px] bg-white border border-slate-200/90 p-2 shadow-[0_18px_40px_-10px_rgba(15,23,42,0.14)]">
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
                  <motion.h1
                    initial={{ opacity: 0, y: 14, filter: 'blur(12px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{ delay: 0.22, duration: 0.65, ease: SLOW_BLUR_EASE }}
                    className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#14171F] leading-tight text-balance"
                  >
                    Welcome to{' '}
                    <span className="bg-gradient-to-r from-sky-500 to-blue-600 bg-clip-text text-transparent">
                      Study Alpha pro
                    </span>
                  </motion.h1>

                  <motion.p
                    initial={{ opacity: 0, y: 10, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{ delay: 0.36, duration: 0.6, ease: SLOW_BLUR_EASE }}
                    className="text-base sm:text-lg font-bold text-[#1A73E8] leading-relaxed"
                  >
                    Study is the Key to success.
                  </motion.p>
                </div>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 14, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: 0.48, duration: 0.6, ease: SLOW_BLUR_EASE }}
                className="w-full max-w-xs pb-2"
              >
                <button
                  type="button"
                  onClick={() => setStep('select')}
                  className="w-full flex items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 text-white py-3.5 px-8 text-sm sm:text-base font-bold shadow-[0_14px_30px_-8px_rgba(26,115,232,0.45)] cursor-pointer"
                >
                  <span>Choose Your UI</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </motion.div>
            </div>
          </motion.div>
        ) : (
          /* STAGE 3: Single-Time Intro Directory UI Selector — (1) Clean UI, (2) Griffin OS */
          <motion.div
            key="ui-selector-stage"
            initial={{ opacity: 0, filter: 'blur(16px)', scale: 0.97 }}
            animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
            exit={{ opacity: 0, filter: 'blur(14px)' }}
            transition={{ duration: 0.55, ease: SLOW_BLUR_EASE }}
            className="absolute inset-0 overflow-y-auto flex flex-col justify-between px-4 sm:px-8 py-8 sm:py-10 bg-[#ECF4FC] text-[#14171F]"
          >
            <div className="relative z-10 flex-1 flex flex-col justify-between max-w-4xl w-full mx-auto py-2 sm:py-4 gap-6">
              <div className="text-center space-y-2 pt-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-800 text-xs font-bold">
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Single-Time OS Selection</span>
                </div>
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#14171F]">
                  Choose Your{' '}
                  <span className="bg-gradient-to-r from-sky-500 to-blue-600 bg-clip-text text-transparent">
                    UI Experience
                  </span>
                </h2>
                <p className="text-xs sm:text-sm text-[#5A6275] max-w-xl mx-auto font-medium">
                  This is a one-time choice for your device. You cannot change the OS again from the main page or dashboard.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 my-auto max-w-3xl w-full mx-auto">
                {/* Option (1): Clean UI */}
                <motion.button
                  type="button"
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => handleSelectModeCard('varom')}
                  disabled={isLocking}
                  className={`no-liquid relative overflow-hidden group text-left rounded-[24px] p-5 sm:p-6 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-5 border bg-white/90 text-[#14171F] ${
                    selectedChoice === 'varom'
                      ? 'border-sky-500 shadow-[0_16px_38px_-10px_rgba(14,165,233,0.32)] ring-2 ring-sky-400/40'
                      : 'border-slate-200/90 hover:border-sky-400/70 shadow-sm'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <VaromUiCustomLogo size="sm" />
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                        selectedChoice === 'varom'
                          ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm'
                          : 'bg-sky-50 border border-sky-200 text-sky-700'
                      }`}
                    >
                      {selectedChoice === 'varom' ? (
                        <>
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          <span>Selected</span>
                        </>
                      ) : (
                        <span>Option 1</span>
                      )}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#1A73E8]" />
                      <span className="text-lg font-extrabold tracking-tight text-[#14171F]">
                        Clean UI
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#5A6275] leading-relaxed">
                      Light frosted workspace with crisp readability and direct study batch access.
                    </p>
                  </div>
                </motion.button>

                {/* Option (2): Griffin OS */}
                <motion.button
                  type="button"
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => handleSelectModeCard('old')}
                  disabled={isLocking}
                  className={`no-liquid relative overflow-hidden group text-left rounded-[24px] p-5 sm:p-6 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-5 border bg-[#111111] text-white ${
                    selectedChoice === 'old'
                      ? 'border-emerald-500 shadow-[0_14px_38px_rgba(16,185,129,0.28)] ring-2 ring-emerald-500/40'
                      : 'border-zinc-800/80 hover:border-emerald-500/55 shadow-lg'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <OldUiCustomLogo size="sm" />
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider transition-colors ${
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
                        <span>Option 2</span>
                      )}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-emerald-400" />
                      <span className="text-lg font-extrabold tracking-tight text-white group-hover:text-emerald-400 transition-colors">
                        Griffin OS
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                      Obsidian dark workspace with emerald glow accents and fast performance cards.
                    </p>
                  </div>
                </motion.button>
              </div>

              {errorMsg && (
                <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 flex items-center justify-center gap-2 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 pb-2">
                <button
                  type="button"
                  disabled={isLocking}
                  onClick={() => setStep('welcome')}
                  className="no-liquid rounded-xl px-5 py-2.5 text-xs font-bold bg-white border border-slate-200 text-[#14171F] hover:border-slate-300 transition cursor-pointer"
                >
                  Back
                </button>

                <button
                  type="button"
                  disabled={!selectedChoice || isLocking}
                  onClick={handleEnterSelectedUi}
                  className={`no-liquid w-full sm:w-auto flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-all ${
                    selectedChoice === 'old'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_6px_22px_rgba(16,185,129,0.35)]'
                      : selectedChoice === 'varom'
                      ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-[0_12px_28px_-8px_rgba(26,115,232,0.45)]'
                      : 'bg-slate-200 text-slate-500'
                  }`}
                >
                  {isLocking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Locking Choice...</span>
                    </>
                  ) : selectedChoice === 'old' ? (
                    <>
                      <span>Lock &amp; Enter Griffin OS</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : selectedChoice === 'varom' ? (
                    <>
                      <span>Lock &amp; Enter Clean UI</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <span>Select a UI Above</span>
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

export const ModeSwitchWelcomeOverlay: React.FC<{ mode: UiExperienceMode | null }> = () => null;

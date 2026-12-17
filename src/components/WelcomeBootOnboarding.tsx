import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
import { UiExperienceMode } from '../services/authAndDeviceService';
import {
  ArrowRight,
  Check,
  Sparkles,
  Crown,
  Loader2,
  AlertCircle,
  Terminal
} from 'lucide-react';
import varomUiProfileImg from '../assets/images/varom_ui_profile_1795856918096.jpg';
import oldUiProfileImg from '../assets/images/old_ui_profile_1795856917417.jpg';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';

const SMOOTH_EASE = [0.16, 1, 0.3, 1] as const;

const BLUR_STAGE_TRANSITION = {
  initial: { opacity: 0, scale: 0.955, filter: 'blur(24px)', y: 14 },
  animate: { opacity: 1, scale: 1, filter: 'blur(0px)', y: 0 },
  exit: { opacity: 0, scale: 1.025, filter: 'blur(20px)', y: -8 },
  transition: { duration: 0.38, ease: SMOOTH_EASE }
};

export const VaromUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const [imgError, setImgError] = useState(false);
  const dim = size === 'lg' ? 'w-20 h-20 sm:w-24 sm:h-24 rounded-[24px]' : 'w-12 h-12 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-sky-400/55 via-cyan-300/45 to-blue-400/55 border border-white/85 shadow-[0_14px_34px_-6px_rgba(14,165,233,0.34)] flex items-center justify-center overflow-hidden shrink-0`}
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
  const dim = size === 'lg' ? 'w-20 h-20 sm:w-24 sm:h-24 rounded-[24px]' : 'w-12 h-12 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-600 border border-amber-400/60 shadow-[0_12px_30px_-6px_rgba(245,158,11,0.4)] flex items-center justify-center overflow-hidden shrink-0`}
    >
      <div className="w-full h-full rounded-[inherit] bg-[#0E1015] flex items-center justify-center text-amber-400">
        <Crown className={size === 'lg' ? 'w-10 h-10' : 'w-5 h-5'} />
      </div>
    </div>
  );
};

export const OldUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const [imgError, setImgError] = useState(false);
  const dim = size === 'lg' ? 'w-20 h-20 sm:w-24 sm:h-24 rounded-[24px]' : 'w-12 h-12 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-emerald-400/65 via-emerald-600/35 to-zinc-800 border border-emerald-500/50 shadow-[0_14px_34px_-6px_rgba(16,185,129,0.42)] flex items-center justify-center overflow-hidden shrink-0`}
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

const AmbientBlurMist: React.FC<{ dark?: boolean }> = ({ dark = false }) => (
  <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
    {dark ? (
      <>
        <motion.div
          animate={{ scale: [1, 1.08, 1], opacity: [0.55, 0.8, 0.55] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-[18vmax] -left-[12vmax] w-[66vmax] h-[66vmax] rounded-full blur-[96px]"
          style={{
            background:
              'radial-gradient(closest-side at 50% 50%, rgba(16, 185, 129, 0.32) 0%, rgba(5, 150, 105, 0.1) 54%, rgba(2, 5, 4, 0) 100%)'
          }}
        />
        <motion.div
          animate={{ scale: [1.05, 0.96, 1.05], opacity: [0.45, 0.72, 0.45] }}
          transition={{ duration: 7.2, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -bottom-[20vmax] -right-[14vmax] w-[64vmax] h-[64vmax] rounded-full blur-[96px]"
          style={{
            background:
              'radial-gradient(closest-side at 50% 50%, rgba(52, 211, 153, 0.24) 0%, rgba(16, 185, 129, 0.08) 54%, rgba(2, 5, 4, 0) 100%)'
          }}
        />
      </>
    ) : (
      <>
        <motion.div
          animate={{ scale: [1, 1.08, 1], opacity: [0.7, 0.95, 0.7] }}
          transition={{ duration: 6.4, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-[18vmax] -left-[14vmax] w-[70vmax] h-[70vmax] rounded-full blur-[96px]"
          style={{
            background:
              'radial-gradient(closest-side at 50% 50%, rgba(56, 189, 248, 0.4) 0%, rgba(59, 130, 246, 0.16) 52%, rgba(226, 240, 253, 0) 100%)'
          }}
        />
        <motion.div
          animate={{ scale: [1.05, 0.95, 1.05], opacity: [0.6, 0.85, 0.6] }}
          transition={{ duration: 7.4, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -bottom-[18vmax] -right-[14vmax] w-[66vmax] h-[66vmax] rounded-full blur-[96px]"
          style={{
            background:
              'radial-gradient(closest-side at 50% 50%, rgba(99, 102, 241, 0.28) 0%, rgba(56, 189, 248, 0.14) 52%, rgba(226, 240, 253, 0) 100%)'
          }}
        />
      </>
    )}
  </div>
);

export const WelcomeBootOnboarding: React.FC = () => {
  const { completeOnboardingChoice } = useStudy();
  const [step, setStep] = useState<'intro' | 'select'>('intro');
  const [selectedChoice, setSelectedChoice] = useState<UiExperienceMode>('varom');
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (step !== 'intro') return;
    const timer = window.setTimeout(() => {
      setStep('select');
    }, 1450);
    return () => window.clearTimeout(timer);
  }, [step]);

  const handleEnterSelectedUi = async () => {
    if (!selectedChoice || isApplying) return;
    setIsApplying(true);
    setErrorMsg(null);
    try {
      await completeOnboardingChoice(selectedChoice);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not apply your interface. Please try again.';
      setErrorMsg(msg);
      setIsApplying(false);
    }
  };

  return (
    <div className="sapro-intro-backdrop fixed inset-0 z-[100] overflow-hidden select-none bg-gradient-to-br from-[#DCEBFB] via-[#ECF4FD] to-[#E1EEFB]">
      <AmbientBlurMist dark={false} />

      <AnimatePresence mode="wait">
        {step === 'intro' ? (
          <motion.div
            key="minimal-blur-intro"
            {...BLUR_STAGE_TRANSITION}
            onClick={() => setStep('select')}
            className="absolute inset-0 flex flex-col items-center justify-center px-5 py-8 backdrop-blur-2xl cursor-pointer"
          >
            <div className="sapro-intro-glass relative w-full max-w-sm rounded-[34px] bg-white/56 backdrop-blur-3xl backdrop-saturate-150 border border-white/85 px-8 py-11 shadow-[0_28px_72px_-16px_rgba(14,165,233,0.28)] flex flex-col items-center text-center space-y-6">
              <motion.div
                initial={{ opacity: 0, scale: 0.84, filter: 'blur(12px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                transition={{ duration: 0.55, ease: SMOOTH_EASE }}
                className="relative"
              >
                <div className="absolute -inset-4 rounded-full bg-sky-400/25 blur-2xl pointer-events-none" />
                <div className="relative w-20 h-20 rounded-[24px] bg-white/90 border border-white p-1.5 shadow-[0_18px_42px_-8px_rgba(14,165,233,0.3)] overflow-hidden">
                  <ProgressiveFolderImage
                    src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                    alt="Study Alpha pro"
                    priority="high"
                    wrapperClassName="w-full h-full rounded-[18px] overflow-hidden"
                    className="w-full h-full rounded-[18px] object-cover"
                  />
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: 0.14, duration: 0.48, ease: SMOOTH_EASE }}
                className="space-y-1.5"
              >
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                  Study Alpha{' '}
                  <span className="bg-gradient-to-r from-sky-500 to-blue-600 bg-clip-text text-transparent">
                    pro
                  </span>
                </h1>
                <p className="text-xs sm:text-sm font-medium text-slate-500">
                  Study is the key to success
                </p>
              </motion.div>

              <div className="w-36 h-1 rounded-full bg-slate-900/10 overflow-hidden">
                <motion.div
                  initial={{ x: '-100%' }}
                  animate={{ x: '0%' }}
                  transition={{ duration: 1.3, ease: SMOOTH_EASE }}
                  className="h-full w-full rounded-full bg-gradient-to-r from-sky-500 to-blue-600"
                />
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="minimal-ui-picker"
            {...BLUR_STAGE_TRANSITION}
            className="absolute inset-0 overflow-y-auto flex flex-col items-center justify-center px-4 sm:px-8 py-8 backdrop-blur-2xl"
          >
            <div className="relative z-10 w-full max-w-2xl mx-auto space-y-6">
              <div className="text-center space-y-1.5">
                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
                  Choose Your{' '}
                  <span className="bg-gradient-to-r from-sky-500 to-blue-600 bg-clip-text text-transparent">
                    Interface
                  </span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 font-medium">
                  Pick the look you love, then continue into your workspace.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Clean UI */}
                <motion.button
                  type="button"
                  whileHover={{ y: -3, scale: 1.01 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => {
                    setSelectedChoice('varom');
                    setErrorMsg(null);
                  }}
                  disabled={isApplying}
                  className={`sapro-intro-glass no-liquid relative overflow-hidden text-left rounded-[26px] p-5 sm:p-6 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-5 border backdrop-blur-3xl ${
                    selectedChoice === 'varom'
                      ? 'bg-white/82 border-sky-400 shadow-[0_22px_48px_-12px_rgba(14,165,233,0.34)] ring-2 ring-sky-400/40'
                      : 'bg-white/58 border-white/85 hover:bg-white/72 shadow-[0_14px_34px_-12px_rgba(15,23,42,0.12)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <VaromUiCustomLogo size="sm" />
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                        selectedChoice === 'varom'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-slate-200/80 text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-sky-600" />
                      <span className="text-lg font-extrabold tracking-tight text-slate-900">
                        Clean UI
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Airy frosted glass light theme with crisp contrast and gentle motion.
                    </p>
                  </div>
                </motion.button>

                {/* Griffin OS */}
                <motion.button
                  type="button"
                  whileHover={{ y: -3, scale: 1.01 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => {
                    setSelectedChoice('old');
                    setErrorMsg(null);
                  }}
                  disabled={isApplying}
                  className={`sapro-intro-glass no-liquid relative overflow-hidden text-left rounded-[26px] p-5 sm:p-6 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-5 border backdrop-blur-3xl ${
                    selectedChoice === 'old'
                      ? 'bg-[#0b1210]/88 border-emerald-400 shadow-[0_22px_48px_-10px_rgba(16,185,129,0.38)] ring-2 ring-emerald-500/40'
                      : 'bg-[#101514]/76 border-zinc-800/85 hover:border-emerald-500/45 shadow-[0_14px_34px_rgba(0,0,0,0.42)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <OldUiCustomLogo size="sm" />
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                        selectedChoice === 'old'
                          ? 'bg-emerald-500 text-black shadow-[0_0_16px_rgba(16,185,129,0.45)]'
                          : 'bg-zinc-800 text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-emerald-400" />
                      <span className="text-lg font-extrabold tracking-tight text-white">
                        Griffin OS
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Obsidian frosted dark workspace with emerald highlights and fluid glass.
                    </p>
                  </div>
                </motion.button>
              </div>

              {errorMsg && (
                <div className="rounded-2xl border border-rose-300 bg-rose-50/90 backdrop-blur-md px-4 py-3 flex items-center justify-center gap-2 text-xs font-semibold text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  disabled={!selectedChoice || isApplying}
                  onClick={handleEnterSelectedUi}
                  className={`no-liquid w-full sm:w-auto min-w-[230px] flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-2xl text-sm font-bold cursor-pointer disabled:opacity-50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap ${
                    selectedChoice === 'old'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_10px_28px_rgba(16,185,129,0.36)]'
                      : 'bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 text-white shadow-[0_14px_32px_-8px_rgba(26,115,232,0.44)]'
                  }`}
                >
                  {isApplying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Preparing...</span>
                    </>
                  ) : selectedChoice === 'old' ? (
                    <>
                      <span>Continue with Griffin OS</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <span>Continue with Clean UI</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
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

interface ModeSwitchWelcomeOverlayProps {
  mode: UiExperienceMode | null;
  requireContinue?: boolean;
  onDismiss?: () => void;
}

export const ModeSwitchWelcomeOverlay: React.FC<ModeSwitchWelcomeOverlayProps> = ({
  mode,
  requireContinue = false,
  onDismiss
}) => {
  useEffect(() => {
    if (!mode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || (requireContinue && e.key === 'Enter')) {
        onDismiss?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, requireContinue, onDismiss]);

  const isGriffin = mode === 'old';

  const content = (
    <AnimatePresence>
      {mode && (
        <motion.div
          key={`intro-blur-${mode}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, filter: 'blur(26px)' }}
          transition={{ duration: 0.34, ease: SMOOTH_EASE }}
          onClick={() => {
            if (!requireContinue) {
              emitCrispBlurTransition('home');
              onDismiss?.();
            }
          }}
          role="dialog"
          aria-modal="true"
          aria-label={isGriffin ? 'Entering Griffin OS' : 'Entering Clean UI'}
          className={`sapro-intro-backdrop fixed inset-0 z-[2147483647] flex flex-col items-center justify-center p-5 select-none overflow-hidden backdrop-blur-3xl backdrop-saturate-150 ${
            !requireContinue ? 'cursor-pointer' : ''
          } ${
            isGriffin
              ? 'bg-[#020504]/55 text-white'
              : 'bg-[#E5F1FC]/52 text-slate-900'
          }`}
        >
          <AmbientBlurMist dark={isGriffin} />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, filter: 'blur(18px)', y: 14 }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)', y: 0 }}
            exit={{ opacity: 0, scale: 1.03, filter: 'blur(14px)', y: -6 }}
            transition={{ duration: 0.44, ease: SMOOTH_EASE }}
            onClick={(e) => e.stopPropagation()}
            className={`sapro-intro-glass relative z-10 flex flex-col items-center text-center space-y-6 max-w-sm w-full rounded-[34px] px-7 py-9 sm:px-9 sm:py-10 backdrop-blur-3xl backdrop-saturate-150 ${
              isGriffin
                ? 'bg-[#09120f]/66 border border-emerald-400/25 shadow-[0_28px_72px_rgba(0,0,0,0.68)]'
                : 'bg-white/62 border border-white/88 shadow-[0_28px_72px_-12px_rgba(14,165,233,0.26)]'
            }`}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.86, filter: 'blur(10px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              transition={{ delay: 0.06, duration: 0.42, ease: SMOOTH_EASE }}
              className="relative"
            >
              <div
                className={`absolute -inset-4 rounded-full blur-2xl pointer-events-none ${
                  isGriffin ? 'bg-emerald-500/30' : 'bg-sky-400/28'
                }`}
              />
              <div className="relative z-10">
                {isGriffin ? <OldUiCustomLogo size="lg" /> : <VaromUiCustomLogo size="lg" />}
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10, filter: 'blur(8px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ delay: 0.14, duration: 0.4, ease: SMOOTH_EASE }}
              className="space-y-1.5"
            >
              <h2
                className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                  isGriffin ? 'text-white' : 'text-slate-900'
                }`}
              >
                {isGriffin ? (
                  <>
                    Welcome to{' '}
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 to-emerald-500">
                      Griffin OS
                    </span>
                  </>
                ) : (
                  <>
                    Welcome to{' '}
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-500 to-blue-600">
                      Clean UI
                    </span>
                  </>
                )}
              </h2>
              <p
                className={`text-xs sm:text-sm font-medium ${
                  isGriffin ? 'text-zinc-300' : 'text-slate-600'
                }`}
              >
                {isGriffin
                  ? 'Your frosted dark workspace is ready.'
                  : 'Your frosted light workspace is ready.'}
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.22, duration: 0.34, ease: SMOOTH_EASE }}
              className="w-full pt-1"
            >
              <button
                type="button"
                onClick={() => {
                  emitCrispBlurTransition('home');
                  onDismiss?.();
                }}
                className={`no-liquid w-full flex items-center justify-center gap-2 rounded-2xl py-3.5 px-6 text-sm font-bold cursor-pointer active:scale-[0.98] transition-all duration-150 whitespace-nowrap ${
                  isGriffin
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_10px_28px_rgba(16,185,129,0.4)]'
                    : 'bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 text-white shadow-[0_14px_32px_-8px_rgba(26,115,232,0.44)]'
                }`}
              >
                <span>{requireContinue ? 'Continue to Home' : 'Continue'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

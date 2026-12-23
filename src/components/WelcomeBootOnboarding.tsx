import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
import { UiExperienceMode } from '../services/authAndDeviceService';
import {
  DEVICE_PROFILE_EVENT,
  DeviceProfile,
  getCachedDeviceProfile
} from '../utils/deviceAdapter';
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

// Pure compositor-only (transform + opacity) transitions for locked 120fps across all devices
const FAST_STAGE_TRANSITION = {
  initial: { opacity: 0, scale: 0.96, y: 14 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 1.02, y: -10 },
  transition: { duration: 0.32, ease: SMOOTH_EASE }
};

export const VaromUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const [imgError, setImgError] = useState(false);
  const dim = size === 'lg' ? 'w-22 h-22 sm:w-26 sm:h-26 rounded-[28px]' : 'w-12 h-12 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-[2px] bg-gradient-to-br from-white via-sky-300/75 to-blue-500/65 border border-white/95 shadow-[0_18px_38px_-10px_rgba(14,165,233,0.42),inset_0_1px_0_rgba(255,255,255,0.95)] flex items-center justify-center overflow-hidden shrink-0`}
    >
      {!imgError ? (
        <ProgressiveFolderImage
          src={varomUiProfileImg}
          alt="Clean UI Profile"
          priority="high"
          wrapperClassName="w-full h-full rounded-[inherit] overflow-hidden bg-[#eef3f8]"
          className="w-full h-full object-cover object-center scale-[1.24] rounded-[inherit]"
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
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-600 border border-amber-400/60 shadow-[0_12px_28px_-6px_rgba(245,158,11,0.36)] flex items-center justify-center overflow-hidden shrink-0`}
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
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-sky-400/75 via-blue-500/45 to-slate-800 border border-sky-400/50 shadow-[0_12px_28px_-6px_rgba(56,189,248,0.36)] flex items-center justify-center overflow-hidden shrink-0`}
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
        <div className="w-full h-full rounded-[inherit] bg-[#0B0F17] flex items-center justify-center text-sky-400 font-black text-lg">
          G
        </div>
      )}
    </div>
  );
};

// Pure zero-GPU-blur animated radial ambient washes (GPU transform only, locked 120fps)
const AmbientRadialWash: React.FC<{ dark?: boolean }> = ({ dark = false }) => (
  <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
    <div
      className="sapro-intro-aurora-a absolute -inset-[12%]"
      style={{
        background: dark
          ? 'radial-gradient(52vw 48vh at 24% 22%, rgba(56, 189, 248, 0.28) 0%, rgba(11, 15, 23, 0) 68%), radial-gradient(46vw 42vh at 74% 72%, rgba(99, 102, 241, 0.22) 0%, rgba(11, 15, 23, 0) 68%)'
          : 'radial-gradient(56vw 50vh at 22% 18%, rgba(56, 189, 248, 0.42) 0%, rgba(226, 240, 253, 0) 68%), radial-gradient(48vw 46vh at 76% 78%, rgba(99, 102, 241, 0.28) 0%, rgba(226, 240, 253, 0) 68%)'
      }}
    />
    <div
      className="sapro-intro-aurora-b absolute -inset-[10%]"
      style={{
        background: dark
          ? 'radial-gradient(44vw 42vh at 78% 24%, rgba(59, 130, 246, 0.22) 0%, rgba(11, 15, 23, 0) 68%), radial-gradient(40vw 36vh at 50% 50%, rgba(14, 165, 233, 0.14) 0%, rgba(11, 15, 23, 0) 70%)'
          : 'radial-gradient(48vw 44vh at 80% 24%, rgba(14, 165, 233, 0.30) 0%, rgba(226, 240, 253, 0) 68%), radial-gradient(46vw 44vh at 50% 48%, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0) 72%)'
      }}
    />
  </div>
);

function useLiveDeviceProfile(): DeviceProfile {
  const [profile, setProfile] = useState<DeviceProfile>(() => getCachedDeviceProfile());

  useEffect(() => {
    const onUpdate = (ev: Event) => {
      const custom = ev as CustomEvent<DeviceProfile>;
      if (custom.detail) {
        setProfile(custom.detail);
      } else {
        setProfile(getCachedDeviceProfile());
      }
    };
    window.addEventListener(DEVICE_PROFILE_EVENT, onUpdate);
    return () => window.removeEventListener(DEVICE_PROFILE_EVENT, onUpdate);
  }, []);

  return profile;
}

interface WelcomeBootOnboardingProps {
  onComplete?: () => void;
}

export const WelcomeBootOnboarding: React.FC<WelcomeBootOnboardingProps> = ({ onComplete }) => {
  const { completeOnboardingChoice, uiMode } = useStudy();
  const deviceProfile = useLiveDeviceProfile();

  const [step, setStep] = useState<'intro' | 'select'>('intro');
  const [selectedChoice, setSelectedChoice] = useState<UiExperienceMode>(() =>
    uiMode === 'old' ? 'old' : 'varom'
  );
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const goToSelect = useCallback(() => {
    emitCrispBlurTransition('micro');
    setStep('select');
  }, []);

  const handleEnterSelectedUi = async () => {
    if (!selectedChoice || isApplying) return;
    setIsApplying(true);
    setErrorMsg(null);
    try {
      await completeOnboardingChoice(selectedChoice);
      onComplete?.();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Could not apply your interface. Please try again.';
      setErrorMsg(msg);
      setIsApplying(false);
    }
  };

  return (
    <div className="sapro-intro-backdrop fixed inset-0 z-[100] overflow-hidden select-none bg-gradient-to-br from-[#E4F1FE] via-[#F2F7FE] to-[#E6F4F1]">
      <AmbientRadialWash dark={false} />

      <AnimatePresence mode="wait">
        {step === 'intro' ? (
          <motion.div
            key="welcome-simple-intro"
            {...FAST_STAGE_TRANSITION}
            className="absolute inset-0 flex flex-col items-center justify-center px-5 py-8"
          >
            <div className="sapro-intro-glass relative w-full max-w-[360px] rounded-[30px] bg-white/78 border border-white/95 px-7 py-10 sm:px-9 sm:py-11 shadow-[0_24px_60px_-18px_rgba(14,165,233,0.28),inset_0_1px_0_rgba(255,255,255,0.95)] flex flex-col items-center text-center gap-6">
              {/* Simple floating emblem with soft breathing glow */}
              <motion.div
                initial={{ opacity: 0, scale: 0.88, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.42, ease: SMOOTH_EASE }}
                className="relative flex items-center justify-center"
              >
                <div
                  aria-hidden="true"
                  className="sapro-boot-glow absolute -inset-5 rounded-full pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(closest-side, rgba(56, 189, 248, 0.32) 0%, rgba(56, 189, 248, 0) 100%)'
                  }}
                />
                <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-[24px] bg-white border border-white p-1.5 shadow-[0_16px_34px_-10px_rgba(14,165,233,0.34)] overflow-hidden">
                  <ProgressiveFolderImage
                    src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                    alt="Study Alpha pro"
                    priority="high"
                    wrapperClassName="w-full h-full rounded-[19px] overflow-hidden"
                    className="w-full h-full rounded-[19px] object-cover"
                  />
                </div>
              </motion.div>

              {/* Clean Title & Subtitle */}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08, duration: 0.36, ease: SMOOTH_EASE }}
                className="space-y-1.5"
              >
                <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
                  Study Alpha{' '}
                  <span className="bg-gradient-to-r from-sky-500 to-blue-600 bg-clip-text text-transparent">
                    pro
                  </span>
                </h1>
                <p className="text-xs sm:text-sm font-medium text-slate-500">
                  Study is the key to success
                </p>
              </motion.div>

              {/* Smooth GPU scaleX accent bar */}
              <div className="w-28 h-1 rounded-full bg-slate-900/10 overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: 0.14, duration: 0.55, ease: SMOOTH_EASE }}
                  style={{ transformOrigin: 'left center' }}
                  className="h-full w-full rounded-full bg-gradient-to-r from-sky-400 to-blue-600"
                />
              </div>

              {/* Simple Continue Button */}
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.18, duration: 0.34, ease: SMOOTH_EASE }}
                whileTap={{ scale: 0.97 }}
                onClick={goToSelect}
                className="no-liquid w-full flex items-center justify-center gap-2 rounded-2xl h-12 px-6 text-sm font-bold text-white bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 cursor-pointer shadow-[0_14px_28px_-10px_rgba(26,115,232,0.48),inset_0_1px_0_rgba(255,255,255,0.4)] transition-transform duration-150 whitespace-nowrap"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </motion.button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="minimal-ui-picker"
            {...FAST_STAGE_TRANSITION}
            className="absolute inset-0 overflow-y-auto flex flex-col items-center justify-center px-4 sm:px-8 py-8"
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
                  whileHover={deviceProfile.enable3dEffects ? { y: -4, scale: 1.012 } : undefined}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => {
                    setSelectedChoice('varom');
                    setErrorMsg(null);
                  }}
                  disabled={isApplying}
                  className={`ui-choice-3d-card no-liquid relative overflow-hidden text-left rounded-[26px] p-5 sm:p-6 transition-colors duration-200 cursor-pointer flex flex-col justify-between gap-5 border ${
                    selectedChoice === 'varom'
                      ? 'bg-white/95 border-sky-400 shadow-[0_18px_40px_-14px_rgba(14,165,233,0.34)] ring-2 ring-sky-400/35'
                      : 'bg-white/82 border-white/90 hover:bg-white/92 shadow-[0_12px_28px_-14px_rgba(15,23,42,0.12)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <VaromUiCustomLogo size="sm" />
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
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
                      Airy frosted glass light theme tuned for crisp clarity and fluid motion.
                    </p>
                  </div>
                </motion.button>

                {/* Griffin OS */}
                <motion.button
                  type="button"
                  whileHover={deviceProfile.enable3dEffects ? { y: -4, scale: 1.012 } : undefined}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => {
                    setSelectedChoice('old');
                    setErrorMsg(null);
                  }}
                  disabled={isApplying}
                  className={`ui-choice-3d-card no-liquid relative overflow-hidden text-left rounded-[26px] p-5 sm:p-6 transition-colors duration-200 cursor-pointer flex flex-col justify-between gap-5 border ${
                    selectedChoice === 'old'
                      ? 'bg-[#0F172A]/95 border-sky-400 shadow-[0_18px_40px_-12px_rgba(56,189,248,0.36)] ring-2 ring-sky-400/35'
                      : 'bg-[#0B111E]/90 border-slate-700/80 hover:border-sky-400/45 shadow-[0_12px_28px_rgba(0,0,0,0.4)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <OldUiCustomLogo size="sm" />
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                        selectedChoice === 'old'
                          ? 'bg-sky-500 text-white shadow-sm'
                          : 'bg-slate-800 text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-sky-400" />
                      <span className="text-lg font-extrabold tracking-tight text-white">
                        Griffin OS
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Clean frosted dark theme matching Clean UI structure in deep obsidian slate.
                    </p>
                  </div>
                </motion.button>
              </div>

              {errorMsg && (
                <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 flex items-center justify-center gap-2 text-xs font-semibold text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  disabled={!selectedChoice || isApplying}
                  onClick={handleEnterSelectedUi}
                  className={`no-liquid w-full sm:w-auto min-w-[230px] flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-2xl text-sm font-bold cursor-pointer disabled:opacity-50 transition-transform duration-150 active:scale-[0.98] whitespace-nowrap ${
                    selectedChoice === 'old'
                      ? 'bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 text-white shadow-[0_12px_28px_rgba(56,189,248,0.34)]'
                      : 'bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 text-white shadow-[0_14px_30px_-10px_rgba(26,115,232,0.44)]'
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
  const deviceProfile = useLiveDeviceProfile();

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
  const useOpticalBlur = !deviceProfile.isLowEnd && !deviceProfile.hasReducedMotion;

  const content = (
    <AnimatePresence>
      {mode && (
        <motion.div
          key={`intro-switch-${mode}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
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
          style={{
            width: '100vw',
            height: '100dvh'
          }}
          className={`sapro-intro-backdrop fixed top-0 left-0 right-0 bottom-0 z-[2147483647] flex flex-col items-center justify-center p-5 select-none overflow-hidden ${
            !requireContinue ? 'cursor-pointer' : ''
          } ${
            isGriffin
              ? 'bg-[#0B0F17]/72 text-white'
              : 'bg-[#E2EFFB]/54 text-slate-900'
          }`}
        >
          <AmbientRadialWash dark={isGriffin} />

          <motion.div
            initial={{
              opacity: 0,
              scale: 0.88,
              y: 18,
              ...(useOpticalBlur ? { filter: 'blur(18px)' } : {})
            }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              ...(useOpticalBlur ? { filter: 'blur(0px)' } : {})
            }}
            exit={{
              opacity: 0,
              scale: 1.04,
              y: -8,
              ...(useOpticalBlur ? { filter: 'blur(14px)' } : {})
            }}
            transition={{ duration: 0.44, ease: SMOOTH_EASE }}
            onClick={(e) => e.stopPropagation()}
            className={`sapro-intro-glass sapro-intro-sheen ${
              isGriffin ? 'sapro-intro-sheen-dark' : ''
            } relative z-10 overflow-hidden flex flex-col items-center text-center space-y-6 max-w-[340px] w-full rounded-[34px] px-7 py-10 sm:px-9 sm:py-11 border ${
              isGriffin
                ? 'bg-gradient-to-br from-[#131C2E]/88 via-[#0D1322]/82 to-[#090D16]/88 border-sky-400/28 shadow-[0_30px_76px_rgba(0,0,0,0.76),inset_0_1px_0_rgba(186,230,253,0.2)]'
                : 'bg-gradient-to-br from-white/74 via-white/56 to-sky-50/66 border-white/90 shadow-[0_30px_76px_-18px_rgba(14,165,233,0.34),0_8px_24px_-8px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.96)]'
            }`}
          >
            {/* Floating Emblem with Radiant Halo & Expanding Entrance Rings */}
            <motion.div
              initial={{ opacity: 0, scale: 0.72, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ delay: 0.08, duration: 0.5, ease: SMOOTH_EASE }}
              className="relative z-10 flex items-center justify-center"
            >
              <div
                aria-hidden="true"
                className="sapro-intro-halo absolute -inset-6 rounded-full pointer-events-none"
                style={{
                  background: isGriffin
                    ? 'radial-gradient(closest-side, rgba(56, 189, 248, 0.42) 0%, rgba(56, 189, 248, 0) 100%)'
                    : 'radial-gradient(closest-side, rgba(56, 189, 248, 0.48) 0%, rgba(56, 189, 248, 0) 100%)'
                }}
              />
              <span
                aria-hidden="true"
                className="sapro-intro-ring absolute inset-0 rounded-[28px] border pointer-events-none border-sky-400/65"
              />
              <span
                aria-hidden="true"
                className="sapro-intro-ring-delayed absolute inset-0 rounded-[28px] border pointer-events-none border-blue-400/45"
              />
              {isGriffin ? <OldUiCustomLogo size="lg" /> : <VaromUiCustomLogo size="lg" />}
            </motion.div>

            {/* Staggered Title & Subtitle */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.16, duration: 0.42, ease: SMOOTH_EASE }}
              className="relative z-10 space-y-1.5"
            >
              <h2
                className={`text-[26px] sm:text-[30px] font-extrabold tracking-tight leading-tight ${
                  isGriffin ? 'text-white' : 'text-slate-900'
                }`}
              >
                {isGriffin ? (
                  <>
                    Welcome to{' '}
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-300 to-blue-400">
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
                  isGriffin ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {isGriffin
                  ? 'Your obsidian dark workspace is ready.'
                  : 'Your crisp light workspace is ready.'}
              </p>
            </motion.div>

            {/* Sleek Luminous Progress Sweep */}
            <div
              className={`relative z-10 w-32 h-1 rounded-full overflow-hidden ${
                isGriffin ? 'bg-white/12' : 'bg-slate-900/10'
              }`}
            >
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '0%' }}
                transition={{ delay: 0.14, duration: 0.62, ease: SMOOTH_EASE }}
                className="h-full w-full rounded-full bg-gradient-to-r from-sky-400 via-sky-500 to-blue-600"
              />
            </div>

            {/* Luminous Primary Action Button with Shimmer Sweep */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.24, duration: 0.38, ease: SMOOTH_EASE }}
              className="relative z-10 w-full pt-0.5"
            >
              <button
                type="button"
                onClick={() => {
                  emitCrispBlurTransition('home');
                  onDismiss?.();
                }}
                className="sapro-intro-btn-sheen no-liquid w-full flex items-center justify-center gap-2 rounded-2xl py-3.5 px-6 text-sm font-bold cursor-pointer active:scale-[0.97] transition-transform duration-150 whitespace-nowrap bg-gradient-to-r from-sky-500 via-blue-500 to-blue-600 hover:brightness-105 text-white shadow-[0_16px_34px_-10px_rgba(26,115,232,0.56),inset_0_1px_0_rgba(255,255,255,0.45)]"
              >
                <span className="relative z-10">
                  {requireContinue ? 'Continue to Home' : 'Continue'}
                </span>
                <ArrowRight className="relative z-10 w-4 h-4" />
              </button>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

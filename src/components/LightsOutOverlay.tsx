import React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { PowerOff, ShieldCheck, Wrench, Clock, Lock } from 'lucide-react';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LightsOutOverlayProps {
  onOpenAdminPin: () => void;
}

export const LightsOutOverlay: React.FC<LightsOutOverlayProps> = ({ onOpenAdminPin }) => {
  const { soundEnabled, hapticsEnabled } = useStudy();
  useModalScrollLock(true);

  if (typeof document === 'undefined') return null;

  const handleAdminAccessClick = () => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    onOpenAdminPin();
  };

  return createPortal(
    <div
      data-modal="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lights-out-title"
      className="fixed inset-0 z-[2147483640] flex items-center justify-center p-4 sm:p-6 bg-[#050811]/72 backdrop-blur-2xl backdrop-saturate-150 overflow-y-auto select-none"
    >
      {/* Subtle atmospheric glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[340px] rounded-full bg-rose-500/22 blur-[120px]" />
        <div className="absolute -bottom-24 left-1/2 -translate-x-1/2 w-[520px] h-[320px] rounded-full bg-amber-500/16 blur-[120px]" />
      </div>

      {/* ~70% screen ratio maintenance pop-up with frosted solid liquid glass */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-[92vw] sm:w-[78vw] md:w-[70vw] max-w-5xl min-h-[70vh] max-h-[88vh] overflow-y-auto rounded-[28px] sm:rounded-[34px] border border-white/[0.16] bg-gradient-to-br from-white/[0.10] via-[#111522]/78 to-[#090C14]/82 backdrop-blur-2xl backdrop-saturate-160 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_32px_100px_rgba(0,0,0,0.82)] flex flex-col items-center justify-between text-center px-6 py-8 sm:px-12 sm:py-12"
      >
        {/* Top indicator & icon */}
        <div className="flex flex-col items-center gap-4 sm:gap-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-rose-400/35 bg-rose-500/14 text-rose-200 text-[11px] sm:text-xs font-bold tracking-[0.14em] uppercase">
            <Wrench className="w-3.5 h-3.5" />
            <span>Scheduled Maintenance</span>
          </div>

          <div className="relative flex items-center justify-center">
            <div className="absolute inset-0 rounded-3xl bg-rose-500/25 blur-2xl" />
            <div className="relative w-18 h-18 sm:w-22 sm:h-22 rounded-[24px] border border-rose-400/35 bg-gradient-to-br from-rose-500/25 via-rose-600/20 to-amber-500/15 flex items-center justify-center shadow-[0_14px_38px_rgba(225,29,72,0.28)]">
              <PowerOff className="w-9 h-9 sm:w-11 sm:h-11 text-rose-300" strokeWidth={2} />
            </div>
          </div>
        </div>

        {/* Core Maintenance Message */}
        <div className="my-6 sm:my-8 max-w-2xl space-y-4 sm:space-y-5">
          <h1
            id="lights-out-title"
            className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-white leading-tight text-balance"
          >
            The website is temporarily switched off and shut down for maintenance purpose.
          </h1>

          <p className="text-sm sm:text-base md:text-lg text-zinc-200 font-medium leading-relaxed">
            Access to all batches, video lectures, study notes, and live classes is currently paused while our team carries out essential upgrades and maintenance work.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-left">
            <div className="rounded-2xl border border-white/[0.14] bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] px-4 py-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0 mt-0.5">
                <Clock className="w-4 h-4 text-amber-300" />
              </div>
              <div>
                <p className="text-xs sm:text-sm font-bold text-white">We will be back shortly</p>
                <p className="text-[11px] sm:text-xs text-zinc-300 mt-0.5 leading-relaxed">
                  Please check back soon. The platform will automatically reopen as soon as maintenance finishes.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.14] bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] px-4 py-3.5 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0 mt-0.5">
                <Lock className="w-4 h-4 text-sky-300" />
              </div>
              <div>
                <p className="text-xs sm:text-sm font-bold text-white">Restricted Access</p>
                <p className="text-[11px] sm:text-xs text-zinc-300 mt-0.5 leading-relaxed">
                  Your saved progress and materials are completely safe. Only authorized administrators can access the site right now.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Admin Access CTA */}
        <div className="w-full max-w-md pt-4 border-t border-white/[0.12] flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={handleAdminAccessClick}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 active:scale-[0.98] text-[#0A0C12] font-extrabold text-sm sm:text-base shadow-[0_12px_32px_rgba(245,158,11,0.3)] transition-all cursor-pointer min-h-[48px]"
          >
            <ShieldCheck className="w-5 h-5" />
            <span>If you are admin</span>
          </button>
          <p className="text-[11px] sm:text-xs text-zinc-400 font-medium">
            Authorized developers &amp; administrators can sign in with the Admin Keycode.
          </p>
        </div>
      </motion.div>
    </div>,
    document.body
  );
};

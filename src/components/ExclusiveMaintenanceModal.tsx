import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Construction, Wrench, ShieldAlert, Clock, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export interface ExclusiveMaintenanceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ExclusiveMaintenanceModal: React.FC<ExclusiveMaintenanceModalProps> = ({
  isOpen,
  onClose
}) => {
  const { uiMode, soundEnabled, hapticsEnabled } = useStudy();
  const isOldUi = uiMode === 'old';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleDismiss = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    onClose();
  };

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.14 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleDismiss();
      }}
      className={`fixed inset-0 z-[2147483647] flex items-center justify-center p-4 overflow-y-auto ${
        isOldUi ? 'bg-black/82' : 'bg-slate-900/55 backdrop-blur-sm'
      }`}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 620, damping: 36, mass: 0.52 }}
        className={`relative w-full max-w-md my-auto overflow-hidden ${
          isOldUi
            ? 'rounded-2xl bg-[#0B1120] border border-amber-500/35 p-5 sm:p-6 text-white shadow-2xl'
            : 'rounded-[28px] bg-white border border-amber-200/90 p-5 sm:p-7 text-[#14171F] shadow-[0_24px_60px_-14px_rgba(15,23,42,0.28)]'
        }`}
      >
        {/* Top Row: Icon + Heading + Close X */}
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                isOldUi
                  ? 'bg-amber-500/15 border border-amber-500/35 text-amber-400'
                  : 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-[0_12px_28px_-6px_rgba(245,158,11,0.55)]'
              }`}
            >
              <Construction className="w-6 h-6" />
            </div>
            <div>
              <h2
                className={`text-lg sm:text-xl font-extrabold tracking-tight ${
                  isOldUi ? 'text-white' : 'text-[#14171F]'
                }`}
              >
                Folder Under Construction
              </h2>
              <p
                className={`text-xs font-semibold mt-0.5 ${
                  isOldUi ? 'text-amber-300/90' : 'text-amber-700'
                }`}
              >
                Temporarily Closed for Repair &amp; Upgrade
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Close maintenance notice"
            className={`no-liquid flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
              isOldUi
                ? 'bg-white/10 text-slate-300 hover:bg-rose-500/80 hover:text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-rose-500 hover:text-white'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Notice Message */}
        <p
          className={`text-sm leading-relaxed font-medium mb-4 ${
            isOldUi ? 'text-slate-300' : 'text-[#475569]'
          }`}
        >
          The <span className="font-bold">Exclusive Content</span> folder has been temporarily removed from access while we perform essential system repairs, storage rebuilding, and content security upgrades.
        </p>

        {/* Detailed Repair / Maintenance Breakdown */}
        <div
          className={`rounded-2xl p-4 space-y-2.5 mb-5 border ${
            isOldUi
              ? 'bg-[#070B16] border-amber-500/25'
              : 'bg-amber-50/80 border-amber-200/80'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Wrench
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isOldUi ? 'text-amber-400' : 'text-amber-600'
              }`}
            />
            <p className={`text-xs leading-relaxed ${isOldUi ? 'text-slate-300' : 'text-slate-700'}`}>
              <span className="font-bold">Repair Notice:</span> Server media indexing, vault storage optimization, and file verification checks are actively underway.
            </p>
          </div>

          <div className="flex items-start gap-2.5">
            <ShieldAlert
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isOldUi ? 'text-rose-400' : 'text-rose-600'
              }`}
            />
            <p className={`text-xs leading-relaxed ${isOldUi ? 'text-slate-300' : 'text-slate-700'}`}>
              <span className="font-bold">Access Restricted:</span> Entry is paused for all users during maintenance to prevent broken links or corrupted downloads.
            </p>
          </div>

          <div className="flex items-start gap-2.5">
            <Clock
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                isOldUi ? 'text-sky-400' : 'text-sky-600'
              }`}
            />
            <p className={`text-xs leading-relaxed ${isOldUi ? 'text-slate-300' : 'text-slate-700'}`}>
              <span className="font-bold">Coming Back Soon:</span> Once construction and quality testing are complete, this folder will reopen automatically.
            </p>
          </div>
        </div>

        {/* Dismiss CTA */}
        <button
          type="button"
          onClick={handleDismiss}
          className={`w-full py-3.5 px-6 rounded-full text-sm font-extrabold transition cursor-pointer active:scale-[0.98] ${
            isOldUi
              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              : 'liquid-btn varom-os-liquid-cta bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white'
          }`}
        >
          Understood, Go Back
        </button>
      </motion.div>
    </motion.div>,
    document.body
  );
};

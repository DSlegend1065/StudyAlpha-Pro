import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, Palette, X } from 'lucide-react';
import { ToastMessage } from '../context/StudyContext';

interface AppToastStackProps {
  toasts: ToastMessage[];
  isOldUi: boolean;
  onDismiss: (id: string) => void;
}

const TOAST_SPRING = { type: 'spring' as const, stiffness: 500, damping: 34, mass: 0.72 };

function getToastMeta(type: ToastMessage['type'], isOldUi: boolean) {
  switch (type) {
    case 'success':
      return {
        defaultTitle: 'Done',
        Icon: CheckCircle2,
        iconBg: isOldUi
          ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-400'
          : 'bg-emerald-500/12 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400',
        titleColor: isOldUi ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-300',
        barColor: 'bg-emerald-500',
        accentBorder: isOldUi
          ? 'border-emerald-500/40'
          : 'border-emerald-500/20 dark:border-emerald-500/30'
      };
    case 'error':
      return {
        defaultTitle: 'Action Alert',
        Icon: AlertCircle,
        iconBg: isOldUi
          ? 'bg-rose-500/15 border border-rose-500/40 text-rose-400'
          : 'bg-rose-500/12 border border-rose-500/20 text-rose-600 dark:text-rose-400',
        titleColor: isOldUi ? 'text-rose-300' : 'text-rose-700 dark:text-rose-300',
        barColor: 'bg-rose-500',
        accentBorder: isOldUi
          ? 'border-rose-500/45'
          : 'border-rose-500/25 dark:border-rose-500/35'
      };
    case 'theme':
      return {
        defaultTitle: 'Appearance',
        Icon: Palette,
        iconBg: isOldUi
          ? 'bg-amber-500/15 border border-amber-500/35 text-amber-400'
          : 'bg-amber-500/12 border border-amber-500/20 text-amber-600 dark:text-amber-400',
        titleColor: isOldUi ? 'text-amber-300' : 'text-amber-700 dark:text-amber-300',
        barColor: 'bg-amber-500',
        accentBorder: isOldUi
          ? 'border-amber-500/40'
          : 'border-amber-500/25 dark:border-amber-500/35'
      };
    case 'info':
    default:
      return {
        defaultTitle: 'Update',
        Icon: Info,
        iconBg: isOldUi
          ? 'bg-sky-500/15 border border-sky-500/35 text-sky-400'
          : 'bg-sky-500/12 border border-sky-500/20 text-sky-600 dark:text-sky-400',
        titleColor: isOldUi ? 'text-sky-300' : 'text-sky-700 dark:text-sky-300',
        barColor: 'bg-sky-500',
        accentBorder: isOldUi
          ? 'border-sky-500/40'
          : 'border-sky-500/20 dark:border-sky-500/30'
      };
  }
}

export const AppToastStack: React.FC<AppToastStackProps> = ({
  toasts,
  isOldUi,
  onDismiss
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (toasts.length === 0) {
    return null;
  }

  const stack = (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="fixed top-[calc(env(safe-area-inset-top,0px)+0.85rem)] left-3 right-3 sm:left-auto sm:right-5 sm:w-[375px] z-[2147483640] flex flex-col gap-2.5 pointer-events-none"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {toasts.map((t) => {
          const meta = getToastMeta(t.type, isOldUi);
          const IconComponent = meta.Icon;
          const durationSec = Math.max(1.5, (t.durationMs || 3800) / 1000);

          return (
            <motion.div
              key={t.id}
              layout
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: -14, scale: 0.96, filter: 'blur(6px)' }
              }
              animate={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
              }
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, x: 24, scale: 0.95, filter: 'blur(4px)' }
              }
              transition={prefersReducedMotion ? { duration: 0.14 } : TOAST_SPRING}
              className={`pointer-events-auto relative overflow-hidden border backdrop-blur-2xl select-none ${
                isOldUi
                  ? `rounded-2xl bg-[#101413]/95 ${meta.accentBorder} text-zinc-100 shadow-[0_20px_52px_rgba(0,0,0,0.88)]`
                  : `rounded-[20px] bg-white/94 dark:bg-[#0F172A]/94 ${meta.accentBorder} ring-1 ring-slate-900/[0.04] dark:ring-white/[0.06] text-slate-900 dark:text-slate-100 shadow-[0_18px_48px_-12px_rgba(15,23,42,0.22)]`
              }`}
            >
              <div className="flex items-start gap-3 px-3.5 py-3">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${meta.iconBg}`}
                >
                  <IconComponent className="w-[18px] h-[18px]" />
                </div>

                <div className="flex-1 min-w-0 pt-0.5 pr-1">
                  <div className={`text-[11px] font-extrabold uppercase tracking-wider leading-none ${meta.titleColor}`}>
                    {t.title || meta.defaultTitle}
                  </div>
                  <p
                    className={`mt-1 text-[13px] font-medium leading-snug break-words ${
                      isOldUi ? 'text-zinc-200' : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {t.message}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDismiss(t.id)}
                  aria-label="Dismiss notification"
                  className={`no-liquid w-8 h-8 -mr-1 -mt-0.5 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    isOldUi
                      ? 'text-zinc-400 hover:text-white hover:bg-white/10'
                      : 'text-slate-400 hover:text-slate-800 hover:bg-slate-900/[0.06] dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Slim auto-dismiss countdown track */}
              <div
                className={`h-[2px] w-full ${
                  isOldUi ? 'bg-white/[0.06]' : 'bg-slate-900/[0.06] dark:bg-white/[0.08]'
                }`}
              >
                {prefersReducedMotion ? (
                  <div className={`h-full w-full opacity-75 ${meta.barColor}`} />
                ) : (
                  <motion.div
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{ duration: durationSec, ease: 'linear' }}
                    style={{ transformOrigin: 'left center' }}
                    className={`h-full w-full ${meta.barColor}`}
                  />
                )}
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(stack, document.body) : stack;
};

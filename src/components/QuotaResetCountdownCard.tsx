import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clock, Loader2, RefreshCw } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  formatCountdownHms,
  formatResetTimeLabels,
  getNextPacificMidnightMs
} from '../utils/quotaResetTimer';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface QuotaResetCountdownCardProps {
  isOldUi?: boolean;
  compact?: boolean;
}

export const QuotaResetCountdownCard: React.FC<QuotaResetCountdownCardProps> = ({
  isOldUi: propIsOldUi,
  compact = false
}) => {
  const {
    uiMode,
    isQuotaExceeded,
    isFirebaseConnected,
    refreshCloudConnection,
    soundEnabled,
    hapticsEnabled
  } = useStudy();

  const isOldUi = propIsOldUi ?? uiMode === 'old';
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const autoTriggeredTargetRef = useRef<number | null>(null);
  const initialTargetRef = useRef<number>(getNextPacificMidnightMs(Date.now()));

  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return;
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setIsRefreshing(true);
    try {
      await refreshCloudConnection();
    } finally {
      setIsRefreshing(false);
    }
  }, [hapticsEnabled, isRefreshing, refreshCloudConnection, soundEnabled]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      const trackedTarget = initialTargetRef.current;
      if (current >= trackedTarget && autoTriggeredTargetRef.current !== trackedTarget) {
        autoTriggeredTargetRef.current = trackedTarget;
        initialTargetRef.current = getNextPacificMidnightMs(current + 1000);
        void refreshCloudConnection();
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [refreshCloudConnection]);

  const targetMs = useMemo(() => getNextPacificMidnightMs(nowMs), [nowMs]);
  const remainingMs = Math.max(0, targetMs - nowMs);
  const countdown = useMemo(() => formatCountdownHms(remainingMs), [remainingMs]);
  const resetLabels = useMemo(() => formatResetTimeLabels(targetMs), [targetMs]);

  const isWaitingForReset = isQuotaExceeded || !isFirebaseConnected;

  const containerClasses = isOldUi
    ? 'solid-liquid-glass-surface text-zinc-100 rounded-[22px]'
    : 'solid-liquid-glass-surface text-slate-900 rounded-[22px]';

  const subtitleTextClass = isOldUi ? 'text-zinc-400' : 'text-slate-600';
  const metaTextClass = isOldUi ? 'text-zinc-300' : 'text-slate-700';
  const timerDigitClass = isWaitingForReset
    ? isOldUi
      ? 'text-amber-300'
      : 'text-amber-700'
    : isOldUi
      ? 'text-emerald-300'
      : 'text-slate-900';

  const iconBoxClasses = isWaitingForReset
    ? isOldUi
      ? 'bg-amber-500/18 text-amber-300 border border-amber-400/30'
      : 'bg-amber-500/12 text-amber-700 border border-amber-400/35'
    : isOldUi
      ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-400/30'
      : 'bg-sky-500/12 text-sky-700 border border-sky-400/30';

  const buttonClasses = isOldUi
    ? 'bg-white/12 hover:bg-white/20 text-white border border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
    : 'bg-slate-900/95 hover:bg-slate-800 text-white border border-slate-900 shadow-sm';

  return (
    <section
      aria-label="Daily Cloud Reset Timer"
      className={`${containerClasses} ${compact ? 'px-4 py-3.5' : 'px-4 py-4 sm:px-6 sm:py-4'} transition-colors`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconBoxClasses}`}
            aria-hidden="true"
          >
            {isWaitingForReset ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <Clock className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0 space-y-0.5">
            <h3 className="text-sm font-bold tracking-tight truncate">
              {isWaitingForReset
                ? 'Waiting for Daily Reset'
                : 'Daily Cloud Refresh Timer'}
            </h3>
            <p className={`text-xs font-medium leading-relaxed ${subtitleTextClass}`}>
              {isWaitingForReset
                ? 'Cloud read limit reached. Auto-refreshes when the timer hits zero.'
                : 'Next daily quota refresh cycle & automatic cloud sync check.'}
            </p>
            <p className={`text-xs font-semibold pt-0.5 ${metaTextClass}`}>
              Wait until {resetLabels.localTimeLabel} ({resetLabels.localDateLabel}) · {resetLabels.pacificTimeLabel}
            </p>
          </div>
        </div>

        <div
          className={`flex items-center justify-between sm:justify-end gap-3.5 shrink-0 pt-2.5 sm:pt-0 border-t sm:border-t-0 ${
            isOldUi ? 'border-white/10' : 'border-slate-200/70'
          }`}
        >
          <div className="text-left sm:text-right">
            <div className={`text-[11px] font-semibold uppercase tracking-wider ${subtitleTextClass}`}>
              Resets in
            </div>
            <div
              className={`text-2xl sm:text-[28px] leading-none font-mono font-bold tabular-nums tracking-tight mt-0.5 ${timerDigitClass}`}
            >
              {countdown.formatted}
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap ${buttonClasses}`}
          >
            {isRefreshing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{isRefreshing ? 'Checking...' : 'Refresh Now'}</span>
          </button>
        </div>
      </div>
    </section>
  );
};

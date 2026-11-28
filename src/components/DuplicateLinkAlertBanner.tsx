import React from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  Sparkles,
  X
} from 'lucide-react';
import { DuplicateMaterialMatch, LinkAnalysisResult } from '../utils/linkIntelligence';

interface DuplicateLinkAlertBannerProps {
  analysis: LinkAnalysisResult;
  variant?: 'adaptive' | 'dark' | 'old';
  compact?: boolean;
  allowDuplicateOverride?: boolean;
  onToggleAllowDuplicate?: (allowed: boolean) => void;
  onClearLink?: () => void;
  onInspectMatch?: (match: DuplicateMaterialMatch) => void;
  inspectButtonLabel?: string;
  showFreshConfirmation?: boolean;
}

export const DuplicateLinkAlertBanner: React.FC<DuplicateLinkAlertBannerProps> = ({
  analysis,
  variant = 'adaptive',
  compact = false,
  allowDuplicateOverride = false,
  onToggleAllowDuplicate,
  onClearLink,
  onInspectMatch,
  inspectButtonLabel = 'View Existing',
  showFreshConfirmation = true
}) => {
  const { fingerprint, isDuplicate, matches } = analysis;

  if (!fingerprint.isLikelyLink) return null;

  // Fresh, non-duplicate link confirmation
  if (!isDuplicate) {
    if (!showFreshConfirmation) return null;

    const freshClass =
      variant === 'dark'
        ? 'border-emerald-500/45 bg-[#062319] text-emerald-300'
        : variant === 'old'
        ? 'border-emerald-500/45 bg-[#071510] text-emerald-300'
        : 'border-emerald-500/45 bg-emerald-50 dark:bg-[#062319] text-emerald-800 dark:text-emerald-300';

    return (
      <motion.div
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-xs font-semibold ${freshClass}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
          <span className="truncate">
            Link recognized ({fingerprint.providerLabel}) · New content — not added yet
          </span>
        </div>
        {fingerprint.extractedId && (
          <span className="text-[10px] font-mono opacity-75 truncate max-w-[140px]">
            ID: {fingerprint.extractedId}
          </span>
        )}
      </motion.div>
    );
  }

  const primaryMatch = matches[0];
  const extraCount = Math.max(0, matches.length - 1);

  const containerClass =
    variant === 'dark'
      ? 'border-amber-400/50 bg-[#1c1306] text-amber-50 shadow-[0_14px_32px_-12px_rgba(245,158,11,0.35)]'
      : variant === 'old'
      ? 'border-amber-500/50 bg-[#141008] text-amber-50 shadow-lg'
      : 'border-amber-500/45 bg-amber-50 dark:bg-[#191308] text-amber-950 dark:text-amber-50 shadow-[0_12px_28px_-12px_rgba(245,158,11,0.28)]';

  const cardRowClass =
    variant === 'dark' || variant === 'old'
      ? 'bg-[#100b04] border-amber-400/35'
      : 'bg-white dark:bg-[#100b04] border-amber-500/35';

  const mutedTextClass =
    variant === 'dark' || variant === 'old'
      ? 'text-amber-200/80'
      : 'text-amber-800/85 dark:text-amber-200/80';

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.985, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.8 }}
      role="alert"
      className={`rounded-2xl border ${compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'} ${containerClass}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-500 dark:text-amber-400">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="text-xs sm:text-sm font-extrabold tracking-tight">
                This content is already added
              </p>
              <span className={`text-[11px] font-mono font-bold ${mutedTextClass}`}>
                · {primaryMatch.matchReason}
              </span>
            </div>
            <p className={`text-xs font-medium mt-0.5 leading-snug ${mutedTextClass}`}>
              Recognized {fingerprint.providerLabel} link already exists in your library
              {extraCount > 0 ? ` (${matches.length} matching entries found)` : ''}.
            </p>
          </div>
        </div>

        {onClearLink && (
          <button
            type="button"
            onClick={onClearLink}
            aria-label="Clear duplicate link"
            title="Clear link"
            className="no-liquid shrink-0 p-1.5 rounded-lg border border-amber-500/30 hover:bg-amber-500/15 text-amber-600 dark:text-amber-300 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Matched Existing Entries */}
      <div className="space-y-2">
        {matches.slice(0, compact ? 2 : 3).map((match) => (
          <div
            key={match.material.id}
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border p-2.5 ${cardRowClass}`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {match.material.thumbnailUrl ? (
                <img
                  src={match.material.thumbnailUrl}
                  alt={match.material.title}
                  className="w-10 h-10 rounded-lg object-cover border border-amber-500/25 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
              )}

              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold truncate">
                  {match.material.title}
                </p>
                <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium ${mutedTextClass}`}>
                  <span className="inline-flex items-center gap-1 truncate">
                    <FolderOpen className="w-3 h-3 shrink-0" />
                    <span>{match.locationLabel}</span>
                  </span>
                  {match.material.chapter && (
                    <span className="truncate opacity-85">· {match.material.chapter}</span>
                  )}
                </div>
              </div>
            </div>

            {onInspectMatch && (
              <button
                type="button"
                onClick={() => onInspectMatch(match)}
                className="no-liquid shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition cursor-pointer min-h-[34px]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{inspectButtonLabel}</span>
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Footer Actions: Override toggle or Smart recognition hint */}
      {(onToggleAllowDuplicate || onClearLink) && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-500/20">
          {onToggleAllowDuplicate ? (
            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-semibold">
              <input
                type="checkbox"
                checked={allowDuplicateOverride}
                onChange={(e) => onToggleAllowDuplicate(e.target.checked)}
                className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
              />
              <span className={mutedTextClass}>
                Add duplicate anyway (I intentionally want another copy)
              </span>
            </label>
          ) : (
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-mono ${mutedTextClass}`}>
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Smart Link Recognition</span>
            </span>
          )}

          {onClearLink && (
            <button
              type="button"
              onClick={onClearLink}
              className="no-liquid inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Clear Link</span>
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StudyMaterial } from '../types';
import {
  clearCachedProtonSession,
  createProtonDownloadSession,
  ProtonSessionResult,
  triggerSameOriginFileDownload
} from '../utils/protonDownloadClient';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  KeyRound,
  Loader2,
  RefreshCw,
  X
} from 'lucide-react';

interface ProtonDriveDirectPanelProps {
  material: StudyMaterial;
  protonUrl: string;
  onClose: () => void;
  onShowToast?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ProtonDriveDirectPanel: React.FC<ProtonDriveDirectPanelProps> = ({
  material,
  protonUrl,
  onClose,
  onShowToast
}) => {
  const [phase, setPhase] = useState<'connecting' | 'started' | 'password' | 'error'>('connecting');
  const [session, setSession] = useState<ProtonSessionResult | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [submittingPassword, setSubmittingPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const autoTriggeredKeyRef = useRef<string>('');

  const startDownloadFlow = useCallback(
    async (options: { password?: string; bypassCache?: boolean } = {}) => {
      if (!protonUrl) {
        setPhase('error');
        setErrorMessage('Invalid or missing Proton Drive link.');
        return;
      }

      if (options.password) {
        setSubmittingPassword(true);
      } else {
        setPhase('connecting');
        setErrorMessage('');
      }

      if (options.bypassCache) {
        clearCachedProtonSession(protonUrl, options.password || '');
      }

      const result = await createProtonDownloadSession(protonUrl, {
        filename: material.title,
        password: options.password,
        bypassCache: options.bypassCache
      });

      setSubmittingPassword(false);

      if (result.ok && result.downloadUrl) {
        const resolvedName = result.filename || material.title || 'Study-Material.pdf';
        setSession(result);
        setPhase('started');
        setErrorMessage('');
        triggerSameOriginFileDownload(result.downloadUrl, resolvedName);
        const sizeStr = result.sizeBytes ? ` (${formatBytesHuman(result.sizeBytes)})` : '';
        onShowToast?.(`Downloading "${resolvedName}"${sizeStr}...`, 'success');
        return;
      }

      if (result.passwordRequired) {
        setPhase('password');
        setErrorMessage(result.error || 'Enter the link password to download this file.');
        return;
      }

      setPhase('error');
      setErrorMessage(
        result.error || 'Could not start the direct download from Proton Drive.'
      );
      onShowToast?.(result.error || 'Direct download failed.', 'error');
    },
    [material.title, onShowToast, protonUrl]
  );

  // Automatically start direct decrypted download the moment the user clicks View PDF / opens the file
  useEffect(() => {
    const key = `${material.id}::${protonUrl}`;
    if (autoTriggeredKeyRef.current === key) return;
    autoTriggeredKeyRef.current = key;
    void startDownloadFlow();
  }, [material.id, protonUrl, startDownloadFlow]);

  const handleDownloadAgain = () => {
    if (session?.ok && session.downloadUrl) {
      const resolvedName = session.filename || material.title || 'Study-Material.pdf';
      triggerSameOriginFileDownload(session.downloadUrl, resolvedName);
      onShowToast?.(`Downloading "${resolvedName}" again...`, 'success');
      return;
    }
    void startDownloadFlow({ bypassCache: true });
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput.trim()) return;
    void startDownloadFlow({ password: passwordInput.trim(), bypassCache: true });
  };

  const handleCopyLink = () => {
    if (!protonUrl || !navigator.clipboard?.writeText) return;
    navigator.clipboard
      .writeText(protonUrl)
      .then(() => {
        setCopied(true);
        onShowToast?.('Link copied to clipboard', 'success');
        window.setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => onShowToast?.('Could not copy link', 'error'));
  };

  const displayName = session?.filename || material.title;
  const sizeLabel = session?.sizeBytes ? formatBytesHuman(session.sizeBytes) : '';

  return (
    <div className="relative flex-1 min-h-0 w-full h-full bg-[#F4F7FC] dark:bg-[#0D111B] flex flex-col items-center justify-center p-6 text-center">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="no-liquid absolute top-3.5 right-3.5 z-30 w-9 h-9 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-rose-500 text-[#14171F] dark:text-white hover:text-white flex items-center justify-center cursor-pointer transition"
      >
        <X className="w-4 h-4" />
      </button>

      <div className="max-w-md w-full space-y-5">
        <div
          className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center border ${
            phase === 'started'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
              : phase === 'error'
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-400'
              : phase === 'password'
              ? 'bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400'
              : 'bg-sky-500/15 border-sky-500/30 text-sky-600 dark:text-sky-400'
          }`}
        >
          {phase === 'connecting' ? (
            <Loader2 className="w-7 h-7 animate-spin" />
          ) : phase === 'started' ? (
            <CheckCircle2 className="w-7 h-7" />
          ) : phase === 'password' ? (
            <KeyRound className="w-7 h-7" />
          ) : phase === 'error' ? (
            <AlertCircle className="w-7 h-7" />
          ) : (
            <FileText className="w-7 h-7" />
          )}
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base sm:text-lg font-bold text-[#14171F] dark:text-white break-words">
            {displayName}
          </h3>
          {sizeLabel && (
            <p className="text-[11px] font-semibold text-[#5A6275] dark:text-slate-400">
              {sizeLabel}
            </p>
          )}
          <p className="text-xs text-[#5A6275] dark:text-slate-300 leading-relaxed pt-0.5">
            {phase === 'connecting' &&
              'Starting direct download straight to your device...'}
            {phase === 'started' &&
              'Download started! Your file is saving directly to your device without opening any external link.'}
            {phase === 'password' && errorMessage}
            {phase === 'error' && errorMessage}
          </p>
        </div>

        {phase === 'password' && (
          <form onSubmit={handlePasswordSubmit} className="space-y-3 pt-1">
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Enter file password"
              autoFocus
              className="w-full h-11 px-4 rounded-xl bg-white dark:bg-white/[0.06] border border-black/[0.12] dark:border-white/15 text-sm text-[#14171F] dark:text-white placeholder:text-[#5A6275]/70 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              disabled={submittingPassword || !passwordInput.trim()}
              className="no-liquid w-full h-11 rounded-full bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-sm"
            >
              {submittingPassword ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{submittingPassword ? 'Unlocking...' : 'Unlock & Download'}</span>
            </button>
          </form>
        )}

        {phase !== 'password' && (
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {phase === 'started' && (
              <button
                type="button"
                onClick={handleDownloadAgain}
                className="no-liquid inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs cursor-pointer transition shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>Download Again</span>
              </button>
            )}
            {phase === 'error' && (
              <button
                type="button"
                onClick={() => void startDownloadFlow({ bypassCache: true })}
                className="no-liquid inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs cursor-pointer transition shadow-sm"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Download</span>
              </button>
            )}
            {protonUrl && (
              <button
                type="button"
                onClick={handleCopyLink}
                className="no-liquid inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-black/[0.06] dark:bg-white/10 hover:bg-black/[0.1] dark:hover:bg-white/15 text-[#14171F] dark:text-slate-200 font-semibold text-xs cursor-pointer transition"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

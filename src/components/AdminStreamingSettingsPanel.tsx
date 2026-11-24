import React, { useState, useEffect } from 'react';
import { useStudy } from '../context/StudyContext';
import {
  CLOUDFLARE_WORKER_SOURCE,
  DEFAULT_WORKER_EXAMPLE_URL,
  normalizeAndValidateWorkerUrl
} from '../services/streamingConfigService';
import {
  DEFAULT_DRIVE_GMAIL,
  GoogleDriveVideoFile,
  listGoogleDriveVideos,
  formatDriveFileSize
} from '../services/googleWorkspaceService';
import { ONLINE_PLAYER_CLOUD_URL } from '../utils/driveUtils';
import { GoogleSignInButton } from './GoogleSignInButton';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  CloudLightning,
  Check,
  Copy,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Code2,
  Trash2,
  Globe,
  HardDrive,
  Play,
  LogOut
} from 'lucide-react';

export const AdminStreamingSettingsPanel: React.FC = () => {
  const {
    streamWorkerBaseUrl,
    updateStreamWorkerBaseUrl,
    showToast,
    soundEnabled,
    hapticsEnabled,
    isFirebaseConnected,
    driveAccessToken,
    driveConnectedEmail,
    isDriveSigningIn,
    connectGoogleDriveAccount,
    disconnectGoogleDriveAccount,
    setActivePreviewMaterial
  } = useStudy();

  const [workerInput, setWorkerInput] = useState<string>(streamWorkerBaseUrl);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [copiedScript, setCopiedScript] = useState<boolean>(false);
  const [showScriptCode, setShowScriptCode] = useState<boolean>(true);
  const [driveVideos, setDriveVideos] = useState<GoogleDriveVideoFile[]>([]);
  const [isLoadingDriveVideos, setIsLoadingDriveVideos] = useState<boolean>(false);
  const [driveVideosError, setDriveVideosError] = useState<string>('');

  const handleLoadDriveVideos = async () => {
    setIsLoadingDriveVideos(true);
    setDriveVideosError('');
    try {
      const files = await listGoogleDriveVideos();
      setDriveVideos(files);
      if (files.length === 0) {
        showToast('No video files found in this Google Drive account.', 'info');
      } else {
        showToast(`Loaded ${files.length} video(s) from Google Drive`, 'success');
      }
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Failed to read Google Drive videos.';
      setDriveVideosError(msg);
      showToast(msg, 'error');
    } finally {
      setIsLoadingDriveVideos(false);
    }
  };

  useEffect(() => {
    setWorkerInput(streamWorkerBaseUrl);
  }, [streamWorkerBaseUrl]);

  const handleSaveWorkerUrl = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setTestResult(null);
    const check = normalizeAndValidateWorkerUrl(workerInput);
    if (!check.valid) {
      showToast(check.error || 'Enter a valid HTTPS Cloudflare Worker URL.', 'error');
      return;
    }

    setIsSaving(true);
    playSound('click', soundEnabled);
    try {
      const res = await updateStreamWorkerBaseUrl(check.normalized);
      if (!res.ok) {
        showToast(res.error || 'Could not save Worker URL.', 'error');
        return;
      }
      setWorkerInput(res.normalized);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast(
        res.normalized
          ? res.syncedCloud
            ? 'Cloudflare Worker URL saved & synced live to all devices!'
            : 'Cloudflare Worker URL saved locally.'
          : 'Cloudflare Worker URL cleared.',
        'success'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearWorkerUrl = async () => {
    setIsSaving(true);
    setTestResult(null);
    try {
      await updateStreamWorkerBaseUrl('');
      setWorkerInput('');
      playSound('click', soundEnabled);
      showToast('Streaming Worker URL cleared.', 'info');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async () => {
    const check = normalizeAndValidateWorkerUrl(workerInput || streamWorkerBaseUrl);
    if (!check.valid || !check.normalized) {
      setTestResult({
        ok: false,
        message: check.error || 'Enter a valid HTTPS Worker URL first.'
      });
      return;
    }

    setIsTesting(true);
    setTestResult(null);
    playSound('click', soundEnabled);
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 6000);
    try {
      const resp = await fetch(check.normalized, {
        method: 'GET',
        signal: ctrl.signal
      });
      window.clearTimeout(timer);
      if (resp.ok) {
        setTestResult({
          ok: true,
          message: `Worker responded HTTP ${resp.status} — Ready for zero-limit 206 Range video streaming!`
        });
        playSound('success', soundEnabled);
      } else {
        setTestResult({
          ok: false,
          message: `Worker responded HTTP ${resp.status}. Make sure cloudflare-worker/worker.js is deployed.`
        });
      }
    } catch {
      window.clearTimeout(timer);
      setTestResult({
        ok: false,
        message: 'Could not reach Worker URL. Verify it is deployed on Cloudflare Workers and allows CORS.'
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleCopyWorkerScript = async () => {
    try {
      await navigator.clipboard.writeText(CLOUDFLARE_WORKER_SOURCE);
      setCopiedScript(true);
      playSound('success', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      showToast('cloudflare-worker/worker.js copied to clipboard!', 'success');
      window.setTimeout(() => setCopiedScript(false), 2400);
    } catch {
      showToast('Select and copy the script code manually below.', 'info');
    }
  };

  return (
    <div className="space-y-5">
      {/* 0. OnlinePlayer Cloud Video Player & Google Drive Account Card */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-md">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                OnlinePlayer Cloud Video Player &amp; Google Drive Access
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                All Google Drive video lectures now integrate{' '}
                <a
                  href={ONLINE_PLAYER_CLOUD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-600 dark:text-sky-400 underline underline-offset-2 font-semibold"
                >
                  onlineplayer.app/en/cloud-player
                </a>{' '}
                alongside direct Google Drive sign-in for{' '}
                <span className="font-mono font-semibold">{DEFAULT_DRIVE_GMAIL}</span>.
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold self-start sm:self-center ${
              driveAccessToken
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                driveAccessToken ? 'bg-emerald-500' : 'bg-sky-500'
              }`}
            />
            {driveAccessToken ? `Connected: ${driveConnectedEmail || DEFAULT_DRIVE_GMAIL}` : 'Not Signed In'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!driveAccessToken ? (
            <GoogleSignInButton
              variant="light"
              loading={isDriveSigningIn}
              label={`Sign in with Google (${DEFAULT_DRIVE_GMAIL})`}
              loadingLabel="Signing in to Google Drive..."
              onClick={() => {
                void connectGoogleDriveAccount(DEFAULT_DRIVE_GMAIL);
              }}
            />
          ) : (
            <>
              <button
                type="button"
                onClick={handleLoadDriveVideos}
                disabled={isLoadingDriveVideos}
                className="liquid-btn px-4 py-2 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[40px] shadow-md disabled:opacity-60"
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>{isLoadingDriveVideos ? 'Loading Drive Videos...' : 'Load My Google Drive Videos'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void disconnectGoogleDriveAccount();
                  setDriveVideos([]);
                }}
                className="liquid-btn px-3.5 py-2 rounded-full liquid-acrylic-tile text-xs font-bold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 cursor-pointer min-h-[40px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out Drive</span>
              </button>
            </>
          )}

          <a
            href={ONLINE_PLAYER_CLOUD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="liquid-btn px-4 py-2 rounded-full liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] inline-flex items-center gap-1.5 cursor-pointer min-h-[40px]"
          >
            <Globe className="w-3.5 h-3.5 text-sky-500" />
            <span>Open OnlinePlayer Cloud</span>
            <ExternalLink className="w-3.5 h-3.5 text-sky-500" />
          </a>
        </div>

        {driveVideosError && (
          <div className="rounded-2xl p-3 border bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{driveVideosError}</span>
          </div>
        )}

        {driveVideos.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
            <p className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
              Recent Google Drive Videos ({driveVideos.length})
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {driveVideos.map((file) => (
                <div
                  key={file.id}
                  className="rounded-2xl liquid-acrylic-tile p-3 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                      {file.name}
                    </p>
                    <p className="text-[10px] text-[#5A6275] dark:text-[#9AA3B8] font-mono">
                      {formatDriveFileSize(file.size) || file.mimeType}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePreviewMaterial({
                        id: `gdrive_${file.id}`,
                        title: file.name,
                        subjectId: 'physics',
                        subFolderId: 'lecture',
                        type: 'video',
                        driveUrl: `https://drive.google.com/file/d/${file.id}/view`,
                        thumbnailUrl: file.thumbnailLink,
                        createdAt: file.modifiedTime || new Date().toISOString()
                      });
                    }}
                    className="no-liquid shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-sky-500 hover:bg-sky-400 text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-white" />
                    <span>Stream</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 1. Live Cloudflare Worker URL Card */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-sky-500 to-cyan-500 text-white flex items-center justify-center shrink-0 shadow-md">
              <CloudLightning className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Streaming Engine (Cloudflare Worker)
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                Zero-limit 206 Partial Content streaming for 1GB+ Google Drive lectures. Syncs live via{' '}
                {isFirebaseConnected ? 'Firebase + localStorage' : 'localStorage'} with zero `.env` setup.
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold self-start sm:self-center ${
              streamWorkerBaseUrl
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                streamWorkerBaseUrl ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {streamWorkerBaseUrl ? 'Worker Active' : 'Not Configured'}
          </span>
        </div>

        <form onSubmit={handleSaveWorkerUrl} className="space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="cf-worker-base-url"
              className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] block"
            >
              Cloudflare Worker Base URL
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="cf-worker-base-url"
                type="url"
                value={workerInput}
                onChange={(e) => setWorkerInput(e.target.value)}
                placeholder={DEFAULT_WORKER_EXAMPLE_URL}
                className="flex-1 rounded-full liquid-acrylic-input px-4 py-2.5 text-xs sm:text-sm font-mono text-[#14171F] dark:text-[#F2F4F8] focus:outline-none min-h-[44px]"
              />
              <button
                type="submit"
                disabled={isSaving}
                className="liquid-btn px-5 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px] shadow-md disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'Saving...' : 'Save & Sync Live'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting}
              className="liquid-btn px-4 py-2 rounded-full liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-500 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? 'Testing Worker...' : 'Test Worker Health'}</span>
            </button>

            {streamWorkerBaseUrl && (
              <button
                type="button"
                onClick={handleClearWorkerUrl}
                disabled={isSaving}
                className="liquid-btn px-3.5 py-2 rounded-full liquid-acrylic-tile text-xs font-bold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear URL</span>
              </button>
            )}
          </div>

          {testResult && (
            <div
              className={`rounded-2xl p-3 border text-xs font-semibold flex items-start gap-2 ${
                testResult.ok
                  ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
        </form>
      </div>

      {/* 2. Quick 3-Step Free Setup Guide + Copyable Worker Script */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8] flex items-center gap-2">
              <Code2 className="w-4 h-4 text-sky-500" />
              <span>Zero-Cost Setup Guide (cloudflare-worker/worker.js)</span>
            </h3>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
              Deploy in 60 seconds on Cloudflare Workers Free Plan (100,000 requests/day, unlimited video size).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyWorkerScript}
              className="liquid-btn px-4 py-2 rounded-full bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[38px] shadow-sm"
            >
              {copiedScript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedScript ? 'Copied Script!' : 'Copy Worker Script'}</span>
            </button>

            <a
              href="https://dash.cloudflare.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="liquid-btn px-3.5 py-2 rounded-full liquid-acrylic-tile text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] inline-flex items-center gap-1.5 cursor-pointer min-h-[38px]"
            >
              <span>Cloudflare Dashboard</span>
              <ExternalLink className="w-3.5 h-3.5 text-sky-500" />
            </a>
          </div>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <li className="rounded-2xl liquid-acrylic-tile p-3.5 space-y-1">
            <span className="inline-block font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              Step 1
            </span>
            <p className="font-bold text-[#14171F] dark:text-[#F2F4F8]">Create a Free Worker</p>
            <p className="text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed">
              Open Cloudflare Dashboard → Workers &amp; Pages → Create Worker (e.g.{' '}
              <code className="font-mono">studyalpha-stream</code>).
            </p>
          </li>
          <li className="rounded-2xl liquid-acrylic-tile p-3.5 space-y-1">
            <span className="inline-block font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              Step 2
            </span>
            <p className="font-bold text-[#14171F] dark:text-[#F2F4F8]">Paste &amp; Deploy Script</p>
            <p className="text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed">
              Click <strong>Copy Worker Script</strong> above, replace the default code in the Cloudflare editor, and hit <strong>Deploy</strong>.
            </p>
          </li>
          <li className="rounded-2xl liquid-acrylic-tile p-3.5 space-y-1">
            <span className="inline-block font-mono text-[10px] font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              Step 3
            </span>
            <p className="font-bold text-[#14171F] dark:text-[#F2F4F8]">Paste Worker URL Above</p>
            <p className="text-[#5A6275] dark:text-[#9AA3B8] leading-relaxed">
              Copy your <code className="font-mono">https://*.workers.dev</code> URL, paste it above, and tap <strong>Save &amp; Sync Live</strong>.
            </p>
          </li>
        </ol>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowScriptCode((prev) => !prev)}
            className="no-liquid text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
          >
            {showScriptCode ? 'Hide cloudflare-worker/worker.js preview' : 'Show cloudflare-worker/worker.js preview'}
          </button>

          {showScriptCode && (
            <pre className="w-full max-h-72 overflow-auto rounded-2xl bg-[#070B14] text-slate-200 border border-white/10 p-4 text-[11px] font-mono leading-relaxed select-text">
              <code>{CLOUDFLARE_WORKER_SOURCE}</code>
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  MonitorSmartphone,
  RotateCcw,
  RefreshCw,
  Users,
  Laptop,
  Smartphone,
  ShieldAlert,
  Sparkles,
  Moon,
  KeyRound,
  Trash2,
  X
} from 'lucide-react';
import {
  LiveClientSessionRecord,
  subscribeToAllLiveSessions,
  sendRemoteResetToSession,
  sendRemoteResetToAllSessions,
  removeAndRestartAllDevices,
  maskUniqueDeviceKey
} from '../services/authAndDeviceService';
import {
  LiveDeviceRecord,
  subscribeToAllLiveDevices,
  removeLiveDeviceRecord,
  clearOfflineLiveDeviceRecords
} from '../services/liveDeviceService';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

const LIVE_THRESHOLD_MS = 150_000;

function formatRelativeSeen(ts: number): string {
  if (!ts) return 'Unknown';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'Active now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export const AdminLiveSessionsPanel: React.FC = () => {
  const { showToast, soundEnabled, hapticsEnabled, authUser } = useStudy();
  const [devices, setDevices] = useState<LiveDeviceRecord[]>([]);
  const [sessions, setSessions] = useState<LiveClientSessionRecord[]>([]);
  const [loadingDevices, setLoadingDevices] = useState<boolean>(true);
  const [clearingOffline, setClearingOffline] = useState<boolean>(false);
  const [removingDeviceId, setRemovingDeviceId] = useState<string | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [bulkResetting, setBulkResetting] = useState<boolean>(false);
  const [confirmBulk, setConfirmBulk] = useState<boolean>(false);
  const [clearingAll, setClearingAll] = useState<boolean>(false);
  const [, setClockTick] = useState<number>(0);

  useEffect(() => {
    const unsubDevices = subscribeToAllLiveDevices(
      (list) => {
        setDevices(list);
        setLoadingDevices(false);
      },
      () => {
        setLoadingDevices(false);
      }
    );

    const unsubSessions = subscribeToAllLiveSessions(
      (list) => {
        setSessions(list);
      },
      () => {
        // Signed-out admin-code viewers may not have read access to signed-in liveSessions
      }
    );

    const ticker = window.setInterval(() => setClockTick((c) => c + 1), 15000);
    return () => {
      unsubDevices();
      unsubSessions();
      window.clearInterval(ticker);
    };
  }, []);

  const now = Date.now();
  const isDeviceLive = (d: LiveDeviceRecord) =>
    Boolean(d.isActive && now - d.lastSeenAt < LIVE_THRESHOLD_MS);
  const isSessionLive = (s: LiveClientSessionRecord) =>
    Boolean(s.isActive && now - s.lastSeenAt < LIVE_THRESHOLD_MS);

  const liveDeviceCount = devices.filter(isDeviceLive).length;
  const offlineDeviceCount = Math.max(0, devices.length - liveDeviceCount);
  const varomCount = devices.filter((d) => d.uiMode === 'varom' || d.uiMode === 'sudharshan').length;
  const oldUiCount = devices.filter((d) => d.uiMode === 'old').length;

  const adminLabel = authUser?.displayName || authUser?.email || 'Admin';

  const handleClearOffline = async () => {
    setClearingOffline(true);
    playSound('click', soundEnabled);
    try {
      const removed = await clearOfflineLiveDeviceRecords(devices, LIVE_THRESHOLD_MS);
      if (removed > 0) {
        showToast(`Cleared ${removed} offline device record(s)`, 'success');
      } else {
        showToast('No offline devices to clear', 'info');
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not clear offline devices', 'error');
    } finally {
      setClearingOffline(false);
    }
  };

  const handleRemoveOneDevice = async (dev: LiveDeviceRecord) => {
    setRemovingDeviceId(dev.deviceId);
    playSound('click', soundEnabled);
    try {
      await removeLiveDeviceRecord(dev.deviceId);
      showToast(`Removed ${dev.deviceName}`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not remove device', 'error');
    } finally {
      setRemovingDeviceId(null);
    }
  };

  const handleResetOne = async (session: LiveClientSessionRecord) => {
    setResettingId(session.sessionId);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      await sendRemoteResetToSession(session.sessionId, adminLabel, session.uid);
      playSound('success', soundEnabled);
      showToast(`Reset sent to ${session.deviceName}`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not reset client session', 'error');
    } finally {
      setResettingId(null);
    }
  };

  const handleBulkReset = async () => {
    if (!confirmBulk) {
      setConfirmBulk(true);
      window.setTimeout(() => setConfirmBulk(false), 3500);
      return;
    }
    setConfirmBulk(false);
    setBulkResetting(true);
    playSound('click', soundEnabled);
    try {
      const count = await sendRemoteResetToAllSessions(sessions, adminLabel);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast(`Sent Reset-to-Start to ${count} device sessions`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Bulk reset encountered an error', 'error');
    } finally {
      setBulkResetting(false);
    }
  };

  const handleClearAllDevices = async () => {
    setClearingAll(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      const { removedSessions, resetKeys } = await removeAndRestartAllDevices(adminLabel);
      setSessions([]);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast(
        `Restarted ${removedSessions} device(s) & reset ${resetKeys} key(s) cleanly — all study data preserved!`,
        'success'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not remove & restart devices', 'error');
    } finally {
      setClearingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Devices Monitor */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              <MonitorSmartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                  Live Devices
                </h2>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span>Live Sync</span>
                </span>
              </div>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1">
                Real devices visiting the website right now, with detected device model, OS, browser, and live online status.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {offlineDeviceCount > 0 && (
              <button
                type="button"
                onClick={handleClearOffline}
                disabled={clearingOffline}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border border-black/[0.1] dark:border-white/15 bg-black/[0.04] dark:bg-white/[0.06] text-[#14171F] dark:text-slate-200 hover:bg-black/[0.08] dark:hover:bg-white/[0.12] transition cursor-pointer min-h-[38px] disabled:opacity-50"
              >
                {clearingOffline ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Clear Offline ({offlineDeviceCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Real Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl liquid-acrylic-tile p-3.5">
            <span className="text-[11px] font-semibold text-[#5A6275] dark:text-[#9AA3B8] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-500" />
              <span>Live Now</span>
            </span>
            <p className="text-xl sm:text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
              {liveDeviceCount}
              <span className="text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8] ml-1.5">
                / {devices.length} total
              </span>
            </p>
          </div>

          <div className="rounded-2xl liquid-acrylic-tile p-3.5">
            <span className="text-[11px] font-semibold text-[#5A6275] dark:text-[#9AA3B8] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-sky-500" />
              <span>Clean UI</span>
            </span>
            <p className="text-xl sm:text-2xl font-extrabold font-mono text-sky-600 dark:text-sky-400 mt-1">
              {varomCount}
            </p>
          </div>

          <div className="rounded-2xl liquid-acrylic-tile p-3.5">
            <span className="text-[11px] font-semibold text-[#5A6275] dark:text-[#9AA3B8] flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 text-emerald-500" />
              <span>Griffin OS</span>
            </span>
            <p className="text-xl sm:text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
              {oldUiCount}
            </p>
          </div>
        </div>

        {/* Device List */}
        {loadingDevices ? (
          <div className="space-y-3">
            {[1, 2].map((idx) => (
              <div
                key={idx}
                className="h-20 rounded-2xl liquid-acrylic-tile animate-pulse"
              />
            ))}
          </div>
        ) : devices.length === 0 ? (
          <div className="rounded-2xl liquid-acrylic-tile p-8 text-center space-y-2">
            <MonitorSmartphone className="w-8 h-8 mx-auto text-[#5A6275] dark:text-[#9AA3B8]" />
            <p className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8]">
              No Devices Detected Yet
            </p>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
              Real devices visiting the website will appear here automatically with their live status.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {devices.map((dev) => {
              const online = isDeviceLive(dev);
              const isMobileDevice = /Android|iPhone|iPad|Vivo|Samsung|Xiaomi|Redmi|OnePlus|Realme|Oppo|Poco|iQOO|Pixel|Motorola|Nothing|Nokia|Infinix|TECNO|Huawei|Honor/i.test(
                `${dev.deviceName} ${dev.os}`
              );
              const shortId = dev.deviceId.slice(-6).toUpperCase();
              const isRemoving = removingDeviceId === dev.deviceId;

              return (
                <div
                  key={dev.deviceId}
                  className="rounded-2xl liquid-acrylic-tile p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.12]">
                      {isMobileDevice ? (
                        <Smartphone className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      ) : (
                        <Laptop className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      )}
                      <span
                        className="absolute -top-1 -right-1 flex h-3 w-3"
                        title={online ? 'Live Now' : 'Offline'}
                      >
                        {online && (
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        )}
                        <span
                          className={`relative inline-flex rounded-full h-3 w-3 border-2 border-white dark:border-slate-900 ${
                            online ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                      </span>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                          {dev.customName ? dev.customName : dev.deviceName}
                        </span>
                        {dev.customName && (
                          <span className="text-[11px] font-medium text-[#5A6275] dark:text-[#9AA3B8] truncate max-w-[200px]">
                            ({dev.deviceName})
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            online
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-500/12 border-slate-500/25 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              online ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                          <span>{online ? 'Live' : 'Offline'}</span>
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            dev.uiMode === 'old'
                              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : dev.uiMode === 'pending'
                              ? 'bg-slate-500/15 border-slate-500/30 text-slate-600 dark:text-slate-300'
                              : 'bg-sky-500/12 border-sky-500/30 text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          {dev.uiMode === 'old'
                            ? 'Griffin OS'
                            : dev.uiMode === 'pending'
                            ? 'Welcome'
                            : 'Clean UI'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                        <span>{dev.os}</span>
                        <span aria-hidden="true">·</span>
                        <span>{dev.browser}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">#{shortId}</span>
                        <span aria-hidden="true">·</span>
                        <span className={online ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                          {formatRelativeSeen(dev.lastSeenAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {!online && (
                    <button
                      type="button"
                      onClick={() => handleRemoveOneDevice(dev)}
                      disabled={isRemoving}
                      aria-label={`Remove ${dev.deviceName}`}
                      title="Remove offline device"
                      className="no-liquid self-end sm:self-center inline-flex items-center justify-center w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/[0.08] hover:bg-rose-500/20 text-[#5A6275] dark:text-slate-400 hover:text-rose-500 transition cursor-pointer disabled:opacity-50"
                    >
                      {isRemoving ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <X className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Signed-in Session Controls (shown when signed-in Google sessions exist) */}
      {sessions.length > 0 && (
        <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08] pb-3.5">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Remote Session Controls
              </h3>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                Send Reset-to-Start commands to connected signed-in sessions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleClearAllDevices}
                disabled={clearingAll}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold border border-rose-500/30 bg-rose-500/12 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition cursor-pointer min-h-[36px]"
              >
                {clearingAll ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{clearingAll ? 'Restarting...' : 'Restart All Sessions'}</span>
              </button>
              <button
                type="button"
                onClick={handleBulkReset}
                disabled={bulkResetting}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold border transition cursor-pointer min-h-[36px] ${
                  confirmBulk
                    ? 'bg-rose-600 text-white border-rose-500'
                    : 'bg-amber-500/12 border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                }`}
              >
                {bulkResetting ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
                <span>{confirmBulk ? 'Confirm Reset All?' : 'Reset All to Start'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {sessions.map((sess) => {
              const online = isSessionLive(sess);
              const isResetting = resettingId === sess.sessionId;
              return (
                <div
                  key={sess.sessionId}
                  className="rounded-2xl liquid-acrylic-tile p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                        {sess.deviceName}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          online
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-500/12 border-slate-500/25 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {online ? 'Live' : 'Idle'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                      <span className="truncate max-w-[200px]">{sess.identityLabel}</span>
                      {sess.uniqueDeviceKey && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-sky-600 dark:text-sky-400">
                            <KeyRound className="w-3 h-3" />
                            <span>{maskUniqueDeviceKey(sess.uniqueDeviceKey)}</span>
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeSeen(sess.lastSeenAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResetOne(sess)}
                    disabled={isResetting}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 transition cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {isResetting ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    <span>{isResetting ? 'Resetting...' : 'Reset to Start'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

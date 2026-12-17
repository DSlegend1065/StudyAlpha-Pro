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
  Crown,
  Moon,
  KeyRound,
  Trash2
} from 'lucide-react';
import {
  LiveClientSessionRecord,
  subscribeToAllLiveSessions,
  sendRemoteResetToSession,
  sendRemoteResetToAllSessions,
  removeAndRestartAllDevices,
  maskUniqueDeviceKey
} from '../services/authAndDeviceService';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

function formatRelativeSeen(ts: number): string {
  if (!ts) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 12) return 'Active now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

export const AdminLiveSessionsPanel: React.FC = () => {
  const { showToast, soundEnabled, hapticsEnabled, authUser } = useStudy();
  const [sessions, setSessions] = useState<LiveClientSessionRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [bulkResetting, setBulkResetting] = useState<boolean>(false);
  const [confirmBulk, setConfirmBulk] = useState<boolean>(false);
  const [clearingAll, setClearingAll] = useState<boolean>(false);
  const [, setClockTick] = useState<number>(0);

  useEffect(() => {
    const unsub = subscribeToAllLiveSessions(
      (list) => {
        setSessions(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );

    const ticker = window.setInterval(() => setClockTick((c) => c + 1), 15000);
    return () => {
      unsub();
      window.clearInterval(ticker);
    };
  }, []);

  const now = Date.now();
  const isLiveSession = (s: LiveClientSessionRecord) =>
    Boolean(s.isActive && now - s.lastSeenAt < 90000);

  const liveCount = sessions.filter(isLiveSession).length;
  const varomCount = sessions.filter((s) => s.uiMode === 'varom' || s.uiMode === 'sudharshan').length;
  const oldUiCount = sessions.filter((s) => s.uiMode === 'old').length;

  const adminLabel = authUser?.displayName || authUser?.email || 'Admin';

  const handleResetOne = async (session: LiveClientSessionRecord) => {

    setResettingId(session.sessionId);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      await sendRemoteResetToSession(session.sessionId, adminLabel, session.uid);
      playSound('success', soundEnabled);
      showToast(`Reset sent to ${session.deviceName}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not reset client session', 'error');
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
    } catch (err: any) {
      showToast(err?.message || 'Bulk reset encountered an error', 'error');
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
    } catch (err: any) {
      showToast(err?.message || 'Could not remove & restart devices', 'error');
    } finally {
      setClearingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Summary Card */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              <MonitorSmartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                  Live Device &amp; UI Mode Monitor
                </h2>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span>Real-Time Sync</span>
                </span>
              </div>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-1">
                Live Firestore feed of active users, parsed device hardware &amp; OS/browser, selected UI Group (Clean UI or Griffin OS), and remote Reset to Start controls.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleClearAllDevices}
              disabled={clearingAll}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-bold border border-rose-500/30 bg-rose-500/12 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition cursor-pointer min-h-[40px]"
            >
              {clearingAll ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>{clearingAll ? 'Restarting Devices & Keys...' : 'Restart All Devices & Keys'}</span>
            </button>

            {sessions.length > 0 && (
              <button
                type="button"
                onClick={handleBulkReset}
                disabled={bulkResetting}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold border transition cursor-pointer shrink-0 min-h-[40px] ${
                  confirmBulk
                    ? 'bg-rose-600 text-white border-rose-500 shadow-lg'
                    : 'bg-amber-500/12 border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                }`}
              >
                {bulkResetting ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
                <span>
                  {bulkResetting
                    ? 'Resetting All...'
                    : confirmBulk
                    ? 'Confirm Reset All?'
                    : 'Reset All to Start'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl liquid-acrylic-tile p-3.5">
            <span className="text-[11px] font-semibold text-[#5A6275] dark:text-[#9AA3B8] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-500" />
              <span>Active Now</span>
            </span>
            <p className="text-xl sm:text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
              {liveCount}
              <span className="text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8] ml-1.5">
                / {sessions.length}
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

        {/* Live Sessions List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((idx) => (
              <div
                key={idx}
                className="h-20 rounded-2xl liquid-acrylic-tile animate-pulse"
              />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="rounded-2xl liquid-acrylic-tile p-8 text-center space-y-2">
            <MonitorSmartphone className="w-8 h-8 mx-auto text-[#5A6275] dark:text-[#9AA3B8]" />
            <p className="text-sm font-bold text-[#14171F] dark:text-[#F2F4F8]">
              Waiting for Live Sessions
            </p>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8]">
              Active users and devices will appear here automatically in real time.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((sess) => {
              const online = isLiveSession(sess);
              const isMobileDevice = /Android|iPhone|iPad|Vivo|Samsung|Xiaomi|Redmi|OnePlus|Realme|Oppo|Poco/i.test(
                sess.deviceName
              );
              const isResetting = resettingId === sess.sessionId;
              const shortSession = sess.sessionId.slice(-8).toUpperCase();

              return (
                <div
                  key={sess.sessionId}
                  className="rounded-2xl liquid-acrylic-tile p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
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
                        title={online ? 'Active Online Session' : 'Idle / Offline'}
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
                          {sess.deviceName}
                        </span>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            sess.uiMode === 'old'
                              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : sess.uiMode === 'sudharshan'
                              ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300'
                              : sess.uiMode === 'pending'
                              ? 'bg-slate-500/15 border-slate-500/30 text-slate-600 dark:text-slate-300'
                              : 'bg-sky-500/12 border-sky-500/30 text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          {sess.uiMode === 'old'
                            ? 'Griffin OS'
                            : sess.uiMode === 'sudharshan'
                            ? 'Varom UI'
                            : sess.uiMode === 'pending'
                            ? 'Reset / Pending'
                            : 'Clean UI'}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            online
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-500/12 border-slate-500/25 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                          <span>{online ? 'Live' : 'Idle'}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5A6275] dark:text-[#9AA3B8]">
                        <span className="font-semibold text-[#14171F]/80 dark:text-slate-200 truncate max-w-[230px]">
                          {sess.identityLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">ID #{shortSession}</span>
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
                        <span className={online ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                          {formatRelativeSeen(sess.lastSeenAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleResetOne(sess)}
                    disabled={isResetting}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 transition cursor-pointer shrink-0 min-h-[38px] disabled:opacity-50"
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
        )}
      </div>
    </div>
  );
};

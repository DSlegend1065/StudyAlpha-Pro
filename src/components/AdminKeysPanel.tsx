import React, { useState, useEffect, useMemo } from 'react';
import {
  Key,
  Copy,
  Check,
  Search,
  X,
  Download,
  FileText,
  Database,
  Cloud,
  RefreshCw,
  Clock,
  Lock,
  Plus
} from 'lucide-react';
import {
  KeyRecordData,
  SPECIAL_1HR_KEYS,
  seedAllKeysToFirebase,
  resetSingleKeyInFirebase
} from '../utils/deviceKeyVerification';
import {
  LIFETIME_MULTI_DEVICE_KEYS,
  generate20000KeyCollection,
  subscribeToCloudKeyUpdates,
  regenerateNew20000KeyBatch,
  downloadKeysAsTxt,
  downloadKeysAsCsv,
  downloadKeysAsJson,
  copyUnusedKeysToClipboard
} from '../utils/twentyThousandKeys';
import {
  DEFAULT_3HR_EXCLUSIVE_KEYS,
  MASTER_EXCLUSIVE_KEYS,
  getCustomExclusiveKeys,
  saveCustomExclusiveKey
} from './ExclusiveSecretCodeModal';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';

interface AdminKeysPanelProps {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  showToast: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

function buildCanonicalKeysMap(): Record<string, KeyRecordData> {
  const { list } = generate20000KeyCollection();
  const out: Record<string, KeyRecordData> = {};
  for (const item of list) {
    out[item.key] = item;
  }
  return out;
}

export const AdminKeysPanel: React.FC<AdminKeysPanelProps> = ({
  soundEnabled,
  hapticsEnabled,
  showToast
}) => {
  const { saProKeyCodeRequired, saProKeyCodeConfig, setSaProKeyCodeRequired } = useStudy();
  const [isTogglingSaProKey, setIsTogglingSaProKey] = useState(false);

  const [allAdminKeysCache, setAllAdminKeysCache] = useState<Record<string, KeyRecordData>>(
    () => buildCanonicalKeysMap()
  );
  const [isGeneratingKeys, setIsGeneratingKeys] = useState(false);
  const [genProgress, setGenProgress] = useState('');
  const [searchKey, setSearchKey] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'UNUSED' | 'USED' | 'EXPIRED' | 'SPECIAL'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newExclusiveKeyInput, setNewExclusiveKeyInput] = useState('');
  const [customExclusiveKeysList, setCustomExclusiveKeysList] = useState<string[]>(() =>
    getCustomExclusiveKeys()
  );
  const [confirmUploadAll, setConfirmUploadAll] = useState(false);
  const [confirmNewBatch, setConfirmNewBatch] = useState(false);

  const handleToggleSaProKeyRequirement = async () => {
    if (isTogglingSaProKey) return;
    const nextValue = !saProKeyCodeRequired;
    setIsTogglingSaProKey(true);
    playSound('click', soundEnabled);
    try {
      const res = await setSaProKeyCodeRequired(nextValue);
      if (res.ok) {
        playSound('success', soundEnabled);
        triggerHaptic('medium', hapticsEnabled);
        showToast(
          nextValue
            ? res.syncedCloud
              ? 'Live SA-PRO keycode requirement turned ON for all users.'
              : 'SA-PRO keycode turned ON locally (will sync when online).'
            : res.syncedCloud
            ? 'Live SA-PRO keycode requirement turned OFF — students can open SA-PRO materials without a keycode.'
            : 'SA-PRO keycode turned OFF locally (will sync when online).',
          'success'
        );
      } else {
        showToast(res.error || 'Could not update SA-PRO keycode setting.', 'error');
      }
    } catch {
      showToast('Could not update SA-PRO keycode setting.', 'error');
    } finally {
      setIsTogglingSaProKey(false);
    }
  };

  useEffect(() => {
    setAllAdminKeysCache(buildCanonicalKeysMap());
    const unsub = subscribeToCloudKeyUpdates(() => {
      setAllAdminKeysCache(buildCanonicalKeysMap());
    });
    return () => unsub();
  }, []);

  const handleBulkGenerate = async () => {
    setConfirmUploadAll(false);
    setIsGeneratingKeys(true);
    setGenProgress('Syncing active device key locks to Cloud Firestore...');
    playSound('click', soundEnabled);
    try {
      const result = await seedAllKeysToFirebase();
      if (result.success) {
        setAllAdminKeysCache(buildCanonicalKeysMap());
        showToast(
          `Synced ${result.totalCount.toLocaleString()} access codes & device locks to Cloud Firestore.`,
          'success'
        );
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      } else {
        showToast(result.error || 'Could not sync keys', 'error');
      }
    } catch (e: any) {
      showToast('Could not save codes online: ' + (e?.message || 'Unknown error'), 'error');
    } finally {
      setIsGeneratingKeys(false);
      setGenProgress('');
    }
  };

  const handleRegenerateNewBatch = () => {
    setConfirmNewBatch(false);
    playSound('click', soundEnabled);
    regenerateNew20000KeyBatch();
    setAllAdminKeysCache(buildCanonicalKeysMap());
    showToast('Created 20,000 fresh access codes.', 'success');
    playSound('success', soundEnabled);
    triggerHaptic('success', hapticsEnabled);
  };

  const handleCopyKey = (keyCode: string) => {
    try {
      navigator.clipboard.writeText(keyCode);
      setCopiedKey(keyCode);
      showToast(`Copied ${keyCode}`, 'info');
      playSound('pop', soundEnabled);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {}
  };

  const handleResetKey = async (keyCode: string) => {
    try {
      await resetSingleKeyInFirebase(keyCode);
      setAllAdminKeysCache(buildCanonicalKeysMap());
      showToast(`Code "${keyCode}" unlocked & ready for 1 new device.`, 'success');
      playSound('pop', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    } catch {
      showToast('Could not reset code', 'error');
    }
  };

  const {
    totalKeysCount,
    unusedKeysCount,
    usedKeysCount,
    expiredKeysCount,
    filteredKeyEntries,
    nowSnapshot
  } = useMemo(() => {
    const entries = Object.entries(allAdminKeysCache);
    const now = Date.now();
    let unused = 0;
    let used = 0;
    let expired = 0;
    const q = searchKey.trim().toLowerCase();

    const filtered: [string, KeyRecordData][] = [];
    for (let i = 0; i < entries.length; i++) {
      const [code, info] = entries[i];
      let status: 'UNUSED' | 'USED' | 'EXPIRED' = 'UNUSED';
      if (!info.isUsed) {
        unused++;
      } else if (info.type !== 'LIFETIME' && now >= info.expiresAt) {
        expired++;
        status = 'EXPIRED';
      } else {
        used++;
        status = 'USED';
      }

      if (
        filterStatus === 'SPECIAL' &&
        !SPECIAL_1HR_KEYS.includes(code) &&
        info.type !== 'LIFETIME'
      ) {
        continue;
      }
      if (filterStatus !== 'ALL' && filterStatus !== 'SPECIAL' && status !== filterStatus) continue;
      if (q && !code.toLowerCase().includes(q) && !(info.boundDevice || '').toLowerCase().includes(q)) {
        continue;
      }
      filtered.push([code, info]);
    }

    return {
      totalKeysCount: entries.length,
      unusedKeysCount: unused,
      usedKeysCount: used,
      expiredKeysCount: expired,
      filteredKeyEntries: filtered,
      nowSnapshot: now
    };
  }, [allAdminKeysCache, searchKey, filterStatus]);

  const pageSize = 50;
  const totalPages = Math.max(1, Math.ceil(filteredKeyEntries.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const displayedEntries = filteredKeyEntries.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      {/* 0. Live SA-PRO Keycode Requirement Toggle (SA-PRO Only) */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] text-white shadow-sm transition-colors ${
                saProKeyCodeRequired
                  ? 'bg-gradient-to-br from-emerald-500 to-teal-600'
                  : 'bg-gradient-to-br from-amber-500 to-orange-500'
              }`}
            >
              <Key className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                  Live SA-PRO Keycode Requirement
                </h2>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    saProKeyCodeRequired
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {saProKeyCodeRequired ? 'ON · Key Required' : 'OFF · Open Access'}
                </span>
              </div>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-1 leading-relaxed">
                {saProKeyCodeRequired
                  ? 'Students must verify an SA-PRO keycode before opening Study Alpha Pro materials. Turn OFF to let students access SA-PRO content directly.'
                  : 'SA-PRO keycode verification is currently paused live. Students can open Study Alpha Pro materials without entering a keycode.'}
              </p>
              <p className="text-[11px] text-[#5A6275]/90 dark:text-[#9AA3B8]/90 font-semibold mt-1.5">
                Only SA-PRO keycodes are affected — Exclusive Content &amp; Admin Portal codes remain unchanged.
                {saProKeyCodeConfig.updatedAtMs > 0 && (
                  <>
                    {' · '}Updated {new Date(saProKeyCodeConfig.updatedAtMs).toLocaleString()}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-center shrink-0">
            <span className="text-xs font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
              {isTogglingSaProKey ? 'Saving...' : saProKeyCodeRequired ? 'ON' : 'OFF'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={saProKeyCodeRequired}
              aria-label="Toggle live SA-PRO keycode requirement"
              disabled={isTogglingSaProKey}
              onClick={handleToggleSaProKeyRequirement}
              className={`no-liquid relative inline-flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors duration-200 cursor-pointer disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                saProKeyCodeRequired
                  ? 'bg-emerald-500 shadow-[0_0_16px_rgba(16,185,129,0.35)]'
                  : 'bg-slate-400/70 dark:bg-slate-600'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-md transition-transform duration-200 ${
                  saProKeyCodeRequired ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* 1. Clear Overview Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-[24px] liquid-acrylic-card p-4">
          <p className="text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8]">Total Codes</p>
          <p className="text-2xl font-extrabold text-[#14171F] dark:text-[#F2F4F8] font-mono tabular-nums mt-1">
            {totalKeysCount.toLocaleString()}
          </p>
        </div>

        <div className="rounded-[24px] liquid-acrylic-card p-4">
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Ready to Use</p>
          <p className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums mt-1">
            {unusedKeysCount.toLocaleString()}
          </p>
        </div>

        <div className="rounded-[24px] liquid-acrylic-card p-4">
          <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">Active on Devices</p>
          <p className="text-2xl font-extrabold text-sky-700 dark:text-sky-300 font-mono tabular-nums mt-1">
            {usedKeysCount.toLocaleString()}
          </p>
        </div>

        <div className="rounded-[24px] liquid-acrylic-card p-4">
          <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">Expired</p>
          <p className="text-2xl font-extrabold text-rose-700 dark:text-rose-300 font-mono tabular-nums mt-1">
            {expiredKeysCount.toLocaleString()}
          </p>
        </div>
      </div>

      {/* 2. 3-Hour Temporary Folder Passcodes */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-rose-500 to-pink-500 text-white shadow-sm">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Temporary 3-Hour Folder Codes
              </h2>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                These codes unlock the private folder for 3 hours on 1 device only (anti-proxy locked).
              </p>
            </div>
          </div>
          <span className="text-xs text-rose-600 dark:text-rose-300 font-semibold whitespace-nowrap">
            {DEFAULT_3HR_EXCLUSIVE_KEYS.length + customExclusiveKeysList.length} active codes
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={newExclusiveKeyInput}
            onChange={(e) => setNewExclusiveKeyInput(e.target.value)}
            placeholder="Type a new 3-hour code (example: PASS-3HR-101)"
            className="flex-1 rounded-full liquid-acrylic-input px-4 py-2.5 text-sm font-mono text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:outline-none focus:ring-2 focus:ring-rose-500/35 min-h-[44px]"
          />
          <button
            type="button"
            onClick={() => {
              if (!newExclusiveKeyInput.trim()) {
                showToast('Please enter a code name first', 'error');
                return;
              }
              saveCustomExclusiveKey(newExclusiveKeyInput);
              setCustomExclusiveKeysList(getCustomExclusiveKeys());
              setNewExclusiveKeyInput('');
              showToast('New 3-hour code added & synced to cloud.', 'success');
              playSound('success', soundEnabled);
              triggerHaptic('success', hapticsEnabled);
            }}
            className="liquid-btn px-5 py-2.5 rounded-full bg-gradient-to-r from-rose-500 to-pink-500 text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>Create Code</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {[...DEFAULT_3HR_EXCLUSIVE_KEYS, ...customExclusiveKeysList].map((code) => {
            const info = allAdminKeysCache[code] || allAdminKeysCache[code.toUpperCase()];
            const isUsed = Boolean(info?.isUsed);
            const isExpired = isUsed && nowSnapshot >= (info?.expiresAt || 0);
            const statusText = !isUsed
              ? '3-Hour Pass • Unused'
              : isExpired
              ? 'Expired'
              : `Locked: ${info?.boundDevice || '1 Device'}`;

            return (
              <div
                key={code}
                className="p-3 rounded-[16px] liquid-acrylic-tile flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-mono font-bold text-rose-700 dark:text-rose-300 text-xs sm:text-sm truncate">
                    {code}
                  </p>
                  <p
                    className={`text-[11px] font-medium mt-0.5 truncate ${
                      !isUsed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : isExpired
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-sky-600 dark:text-sky-400'
                    }`}
                  >
                    {statusText}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyKey(code)}
                    className="liquid-btn px-3 py-1.5 rounded-full liquid-acrylic-card text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer flex items-center gap-1.5 shrink-0 min-h-[36px]"
                  >
                    {copiedKey === code ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === code ? 'Copied' : 'Copy'}</span>
                  </button>
                  {isUsed && (
                    <button
                      type="button"
                      onClick={() => handleResetKey(code)}
                      className="liquid-btn px-2.5 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer min-h-[36px]"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
          <p className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8]">
            Unlimited Master Codes
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {MASTER_EXCLUSIVE_KEYS.map((code) => (
              <div
                key={code}
                className="p-3 rounded-[16px] liquid-acrylic-tile flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-mono font-bold text-indigo-700 dark:text-indigo-300 text-xs truncate">
                    {code}
                  </p>
                  <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
                    No time limit
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyKey(code)}
                  className="liquid-btn px-3 py-1.5 rounded-full liquid-acrylic-card text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] cursor-pointer flex items-center gap-1.5 shrink-0 min-h-[36px]"
                >
                  {copiedKey === code ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === code ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 2.5. Lifetime Multi-Device VIP Keys (Exclusive + Aarambh Batch + MPS Works) */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] pb-3">
          <div className="flex items-center gap-2.5">
            <Key className="w-4 h-4 text-emerald-500" />
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Lifetime All-Access VIP Keys
              </h3>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                Unlocks Exclusive Content, Aarambh Batch &amp; MPS Works forever with strict device slot caps.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {Object.values(LIFETIME_MULTI_DEVICE_KEYS).map((cfg) => {
            const info = allAdminKeysCache[cfg.key] || allAdminKeysCache[cfg.key.toUpperCase()];
            const boundIds = Array.isArray(info?.boundDeviceIds)
              ? info!.boundDeviceIds
              : info?.boundDeviceId
              ? [info.boundDeviceId]
              : [];
            const boundDevices = Array.isArray(info?.boundDevices) ? info!.boundDevices : [];
            const usedCount = boundIds.length;
            const isFull = usedCount >= cfg.maxDevices;

            return (
              <div
                key={cfg.key}
                className="p-4 rounded-[18px] liquid-acrylic-tile flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-300 text-sm sm:text-base">
                      {cfg.key}
                    </span>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                      Lifetime · {usedCount}/{cfg.maxDevices} Devices
                    </span>
                    {isFull && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300">
                        Max Limit Reached
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-[#5A6275] dark:text-[#9AA3B8]">
                    Unlocks: {cfg.scopeLabel}
                  </p>
                  {boundDevices.length > 0 && (
                    <p className="text-[11px] font-mono text-[#5A6275] dark:text-[#9AA3B8] break-words">
                      Active Devices: {boundDevices.join(' · ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyKey(cfg.key)}
                    className="liquid-btn px-3 py-1.5 rounded-full liquid-acrylic-card text-[#14171F] dark:text-[#F2F4F8] text-xs font-bold cursor-pointer flex items-center gap-1 min-h-[36px]"
                  >
                    {copiedKey === cfg.key ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy</span>
                  </button>
                  {usedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => handleResetKey(cfg.key)}
                      className="liquid-btn px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer min-h-[36px]"
                    >
                      Reset Slots
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Quick 1-Hour Codes */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] pb-3">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-amber-500" />
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                1-Hour Trial Codes
              </h3>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                Lasts 1 hour from the moment a student enters it.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {SPECIAL_1HR_KEYS.map((code) => {
            const info = allAdminKeysCache[code];
            const isUsed = info?.isUsed;
            const isExpired = isUsed && nowSnapshot >= (info?.expiresAt || 0);
            const statusText = !isUsed ? 'Unused' : isExpired ? 'Expired' : 'Active';

            return (
              <div
                key={code}
                className="p-3.5 rounded-[16px] liquid-acrylic-tile flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-mono font-bold text-amber-700 dark:text-amber-300 text-xs sm:text-sm truncate">
                    {code}
                  </p>
                  <p
                    className={`text-[11px] font-semibold mt-0.5 ${
                      !isUsed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : isExpired
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-sky-600 dark:text-sky-400'
                    }`}
                  >
                    {statusText}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyKey(code)}
                    className="liquid-btn px-2.5 py-1.5 rounded-full liquid-acrylic-card text-[#14171F] dark:text-[#F2F4F8] text-xs font-bold cursor-pointer flex items-center gap-1 min-h-[36px]"
                  >
                    {copiedKey === code ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy</span>
                  </button>
                  {isUsed && (
                    <button
                      type="button"
                      onClick={() => handleResetKey(code)}
                      className="liquid-btn px-2.5 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer min-h-[36px]"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Export, Save Online & Create Fresh Batch */}
      <div className="rounded-[26px] liquid-acrylic-card p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
            Download &amp; Manage 20,000 Codes
          </h3>
          <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-0.5">
            Download codes to share with students, or save changes online. Each code locks to one device.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            onClick={() => {
              playSound('click', soundEnabled);
              downloadKeysAsTxt();
              showToast('Downloaded TXT file with 20,000 codes.', 'success');
            }}
            className="liquid-btn px-4 py-3 rounded-full liquid-acrylic-tile text-left cursor-pointer flex items-center gap-2.5 min-h-[48px]"
          >
            <Download className="w-4 h-4 text-emerald-500 shrink-0" />
            <div className="min-w-0">
              <span className="block text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">Save .TXT</span>
              <span className="block text-[10px] text-[#5A6275] dark:text-[#9AA3B8] truncate">Plain list</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              playSound('click', soundEnabled);
              downloadKeysAsCsv();
              showToast('Downloaded CSV spreadsheet.', 'success');
            }}
            className="liquid-btn px-4 py-3 rounded-full liquid-acrylic-tile text-left cursor-pointer flex items-center gap-2.5 min-h-[48px]"
          >
            <FileText className="w-4 h-4 text-sky-500 shrink-0" />
            <div className="min-w-0">
              <span className="block text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">Save .CSV</span>
              <span className="block text-[10px] text-[#5A6275] dark:text-[#9AA3B8] truncate">Spreadsheet</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              playSound('click', soundEnabled);
              downloadKeysAsJson();
              showToast('Downloaded JSON backup.', 'success');
            }}
            className="liquid-btn px-4 py-3 rounded-full liquid-acrylic-tile text-left cursor-pointer flex items-center gap-2.5 min-h-[48px]"
          >
            <Database className="w-4 h-4 text-indigo-500 shrink-0" />
            <div className="min-w-0">
              <span className="block text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">Save .JSON</span>
              <span className="block text-[10px] text-[#5A6275] dark:text-[#9AA3B8] truncate">Full backup</span>
            </div>
          </button>

          <button
            type="button"
            onClick={async () => {
              playSound('click', soundEnabled);
              const res = await copyUnusedKeysToClipboard(50);
              showToast(`Copied ${res.copied} unused codes.`, 'success');
            }}
            className="liquid-btn px-4 py-3 rounded-full liquid-acrylic-tile text-left cursor-pointer flex items-center gap-2.5 min-h-[48px]"
          >
            <Copy className="w-4 h-4 text-amber-500 shrink-0" />
            <div className="min-w-0">
              <span className="block text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">Copy 50</span>
              <span className="block text-[10px] text-[#5A6275] dark:text-[#9AA3B8] truncate">Unused codes</span>
            </div>
          </button>

          {!confirmUploadAll ? (
            <button
              type="button"
              onClick={() => setConfirmUploadAll(true)}
              disabled={isGeneratingKeys}
              className="liquid-btn px-4 py-3 rounded-full liquid-acrylic-tile text-left cursor-pointer disabled:opacity-50 flex items-center gap-2.5 min-h-[48px]"
            >
              <Cloud className={`w-4 h-4 text-sky-500 shrink-0 ${isGeneratingKeys ? 'animate-spin' : ''}`} />
              <div className="min-w-0">
                <span className="block text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">
                  {isGeneratingKeys ? 'Saving...' : 'Save Online'}
                </span>
                <span className="block text-[10px] text-[#5A6275] dark:text-[#9AA3B8] truncate">
                  Sync to cloud
                </span>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleBulkGenerate}
              className="liquid-btn px-4 py-3 rounded-full border border-sky-500 bg-sky-500/18 text-left cursor-pointer flex items-center gap-2.5 min-h-[48px]"
            >
              <Check className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
              <div className="min-w-0">
                <span className="block text-xs font-bold text-sky-700 dark:text-sky-200 truncate">Confirm Save?</span>
                <span className="block text-[10px] text-sky-600 dark:text-sky-300 truncate">Tap to start</span>
              </div>
            </button>
          )}

          {!confirmNewBatch ? (
            <button
              type="button"
              onClick={() => setConfirmNewBatch(true)}
              className="liquid-btn px-4 py-3 rounded-full liquid-acrylic-tile text-left cursor-pointer flex items-center gap-2.5 min-h-[48px]"
            >
              <RefreshCw className="w-4 h-4 text-rose-500 shrink-0" />
              <div className="min-w-0">
                <span className="block text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] truncate">Make New Set</span>
                <span className="block text-[10px] text-[#5A6275] dark:text-[#9AA3B8] truncate">
                  20,000 fresh
                </span>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRegenerateNewBatch}
              className="liquid-btn px-4 py-3 rounded-full border border-rose-500 bg-rose-500/18 text-left cursor-pointer flex items-center gap-2.5 min-h-[48px]"
            >
              <Check className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0" />
              <div className="min-w-0">
                <span className="block text-xs font-bold text-rose-700 dark:text-rose-200 truncate">Confirm New?</span>
                <span className="block text-[10px] text-rose-600 dark:text-rose-300 truncate">Tap to confirm</span>
              </div>
            </button>
          )}
        </div>

        {genProgress && (
          <div className="p-3 rounded-[16px] bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-amber-500 shrink-0" />
            <span>{genProgress}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between pt-2">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#5A6275] dark:text-[#9AA3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchKey}
              onChange={(e) => {
                setSearchKey(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search code or device name..."
              className="w-full rounded-full liquid-acrylic-input pl-10 pr-8 py-2.5 text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[44px]"
            />
            {searchKey && (
              <button
                type="button"
                onClick={() => setSearchKey('')}
                className="no-liquid absolute right-3 top-1/2 -translate-y-1/2 text-[#5A6275] dark:text-[#9AA3B8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value as any);
                setCurrentPage(1);
              }}
              className="rounded-full liquid-acrylic-input px-4 py-2.5 text-xs text-[#14171F] dark:text-[#F2F4F8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none font-bold min-h-[44px] cursor-pointer"
            >
              <option value="ALL" className="bg-white dark:bg-slate-900">
                All Codes ({totalKeysCount.toLocaleString()})
              </option>
              <option value="UNUSED" className="bg-white dark:bg-slate-900">Unused Only</option>
              <option value="USED" className="bg-white dark:bg-slate-900">Active on Device</option>
              <option value="EXPIRED" className="bg-white dark:bg-slate-900">Expired</option>
              <option value="SPECIAL" className="bg-white dark:bg-slate-900">1-Hour Trial Codes</option>
            </select>
            <span className="text-xs font-mono tabular-nums text-[#5A6275] dark:text-[#9AA3B8] whitespace-nowrap">
              {filteredKeyEntries.length.toLocaleString()} shown
            </span>
          </div>
        </div>

        <div className="overflow-x-auto rounded-[18px] liquid-acrylic-tile">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.04] text-[#5A6275] dark:text-[#9AA3B8] font-semibold">
                <th className="p-3.5">Code</th>
                <th className="p-3.5">Length</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Device</th>
                <th className="p-3.5">Ends On</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {displayedEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#5A6275] dark:text-[#9AA3B8]">
                    No codes match your search.
                  </td>
                </tr>
              ) : (
                displayedEntries.map(([keyCode, info]) => {
                  let status: 'UNUSED' | 'USED' | 'EXPIRED' = 'UNUSED';
                  if (info.isUsed) {
                    status =
                      info.type !== 'LIFETIME' && nowSnapshot >= info.expiresAt
                        ? 'EXPIRED'
                        : 'USED';
                  }
                  const statusLabel =
                    status === 'UNUSED'
                      ? 'Unused'
                      : info.type === 'LIFETIME'
                      ? `${info.boundDeviceIds?.length || 1}/${info.maxDevices || 5} Active`
                      : status === 'USED'
                      ? 'Active'
                      : 'Expired';
                  const statusColor =
                    status === 'UNUSED'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : status === 'USED'
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-rose-600 dark:text-rose-400';
                  const isSpecial = SPECIAL_1HR_KEYS.includes(keyCode) || info.type === 'LIFETIME';

                  return (
                    <tr
                      key={keyCode}
                      className="hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="p-3.5 font-mono font-bold whitespace-nowrap">
                        <span
                          className={
                            info.type === 'LIFETIME'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : isSpecial
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-[#14171F] dark:text-[#F2F4F8]'
                          }
                        >
                          {keyCode}
                        </span>
                      </td>
                      <td className="p-3.5 text-[#5A6275] dark:text-[#9AA3B8] whitespace-nowrap">
                        {info.type === 'LIFETIME'
                          ? `Lifetime (${info.maxDevices || 5} Dev)`
                          : info.type === '1_HOUR'
                          ? '1 Hour'
                          : '28 Days'}
                      </td>
                      <td className={`p-3.5 font-semibold whitespace-nowrap ${statusColor}`}>
                        {statusLabel}
                      </td>
                      <td className="p-3.5 font-mono text-[#5A6275] dark:text-[#9AA3B8] max-w-[180px] truncate">
                        {info.boundDevice || <span className="opacity-50">None</span>}
                      </td>
                      <td className="p-3.5 font-mono text-[#5A6275] dark:text-[#9AA3B8] tabular-nums whitespace-nowrap">
                        {info.type === 'LIFETIME'
                          ? 'Lifetime'
                          : info.expiresAt && info.expiresAt > 0
                          ? new Date(info.expiresAt).toLocaleDateString()
                          : 'Not started'}
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyKey(keyCode)}
                            className="liquid-btn px-2.5 py-1.5 rounded-full liquid-acrylic-card text-[#14171F] dark:text-[#F2F4F8] cursor-pointer"
                            title="Copy code"
                          >
                            {copiedKey === keyCode ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {info.isUsed && (
                            <button
                              type="button"
                              onClick={() => handleResetKey(keyCode)}
                              className="liquid-btn px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredKeyEntries.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-mono text-[#5A6275] dark:text-[#9AA3B8]">
            <span className="tabular-nums">
              Showing {Math.min((safePage - 1) * pageSize + 1, filteredKeyEntries.length)} -{' '}
              {Math.min(safePage * pageSize, filteredKeyEntries.length)} of{' '}
              {filteredKeyEntries.length.toLocaleString()}
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="liquid-btn px-4 py-2 rounded-full liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8] disabled:opacity-40 cursor-pointer font-sans font-bold min-h-[38px]"
              >
                Previous
              </button>
              <span className="px-3 tabular-nums">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="liquid-btn px-4 py-2 rounded-full liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8] disabled:opacity-40 cursor-pointer font-sans font-bold min-h-[38px]"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

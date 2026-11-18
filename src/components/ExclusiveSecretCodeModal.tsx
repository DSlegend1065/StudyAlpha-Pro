import React, { useState, useEffect } from 'react';
import { Lock, KeyRound, ShieldAlert, Sparkles, ArrowLeft, CheckCircle2, Clock } from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';
import { db } from '../firebase/config';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  setDoc
} from 'firebase/firestore';
import { getOrCreateRecognizedDeviceId } from '../services/authAndDeviceService';
import { detectUserDeviceName, getDeviceBadge } from '../utils/deviceKeyVerification';
import { toFirestoreKeyDocId } from '../utils/twentyThousandKeys';

// Unlimited Master Secret Keys for Exclusive Content Folder (Developer / Admin)
export const MASTER_EXCLUSIVE_KEYS = [
  'EXCL-ALPHA-992025',
  'STUDY-VIP-ACCESS-01',
  'VAROM-EXCL-MASTER',
  'ADMIN1065'
];

// Built-in 3-Hour Temporary Exclusive Keys (1 Key = 1 Device Only via Cloud Firestore)
export const DEFAULT_3HR_EXCLUSIVE_KEYS = [
  'EXCL-3HR-7741',
  'EXCL-3HR-8829',
  'EXCL-3HR-9910',
  'EXCL-3HR-4452',
  'EXCL-3HR-1065',
  'EXCL-3HR-3099',
  'EXCL-3HR-5581',
  'EXCL-3HR-6624',
  'EXCL-3HR-2218',
  'EXCL-3HR-9004'
];

export const THREE_HOURS_MS = 3 * 60 * 60 * 1000; // 3 hours in milliseconds
const EXCLUSIVE_UNLOCK_STORAGE_KEY = 'sapro_exclusive_3hr_unlock_v1';
const CUSTOM_3HR_KEYS_STORAGE = 'sapro_custom_3hr_exclusive_keys_v1';

// Keep custom 3-hour keys synced across all devices via Firestore `exclusiveCustomKeys`
let customKeysListenerStarted = false;
function startCustomExclusiveKeysSync() {
  if (customKeysListenerStarted || typeof window === 'undefined') return;
  customKeysListenerStarted = true;
  try {
    onSnapshot(
      collection(db, 'exclusiveCustomKeys'),
      (snap) => {
        const codes: string[] = [];
        snap.forEach((d) => {
          const code = (d.data() as any)?.code || d.id;
          if (typeof code === 'string' && code.trim()) {
            codes.push(code.trim().toUpperCase());
          }
        });
        if (codes.length > 0) {
          const existing = getCustomExclusiveKeys();
          const merged = Array.from(new Set([...existing, ...codes]));
          try {
            localStorage.setItem(CUSTOM_3HR_KEYS_STORAGE, JSON.stringify(merged));
          } catch {}
        }
      },
      () => {}
    );
  } catch {}
}

if (typeof window !== 'undefined') {
  startCustomExclusiveKeysSync();
}

export interface ExclusiveUnlockRecord {
  unlocked: boolean;
  keyUsed: string;
  deviceId?: string;
  activatedAt: number;
  expiresAt: number; // 0 = unlimited master key, > 0 = timestamp in ms
}

export function getCustomExclusiveKeys(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_3HR_KEYS_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveCustomExclusiveKey(newKey: string): string[] {
  const clean = newKey.trim().toUpperCase();
  if (!clean) return getCustomExclusiveKeys();
  const existing = getCustomExclusiveKeys();
  if (!existing.includes(clean)) {
    const updated = [clean, ...existing];
    try {
      localStorage.setItem(CUSTOM_3HR_KEYS_STORAGE, JSON.stringify(updated));
    } catch {
      // ignore
    }
    const docId = toFirestoreKeyDocId(clean);
    setDoc(
      doc(db, 'exclusiveCustomKeys', docId),
      {
        code: clean,
        createdAt: new Date().toISOString()
      },
      { merge: true }
    ).catch(() => {});
    return updated;
  }
  return existing;
}

/**
 * Checks whether Exclusive Content is currently unlocked on this device and not expired
 */
export function getExclusiveUnlockStatus(): {
  isUnlocked: boolean;
  isExpired: boolean;
  record: ExclusiveUnlockRecord | null;
} {
  try {
    const currentDeviceId = getOrCreateRecognizedDeviceId();
    const raw = localStorage.getItem(EXCLUSIVE_UNLOCK_STORAGE_KEY);
    if (!raw) return { isUnlocked: false, isExpired: false, record: null };
    const record: ExclusiveUnlockRecord = JSON.parse(raw);
    if (!record || !record.unlocked) {
      return { isUnlocked: false, isExpired: false, record: null };
    }
    if (record.deviceId && record.deviceId !== currentDeviceId) {
      localStorage.removeItem(EXCLUSIVE_UNLOCK_STORAGE_KEY);
      return { isUnlocked: false, isExpired: false, record: null };
    }
    // Unlimited master key
    if (record.expiresAt === 0) {
      return { isUnlocked: true, isExpired: false, record };
    }
    // 3-hour timed key
    if (Date.now() >= record.expiresAt) {
      return { isUnlocked: false, isExpired: true, record };
    }
    return { isUnlocked: true, isExpired: false, record };
  } catch {
    return { isUnlocked: false, isExpired: false, record: null };
  }
}

export function saveExclusiveUnlockStatus(keyUsed: string, isMaster: boolean): ExclusiveUnlockRecord {
  const now = Date.now();
  const currentDeviceId = getOrCreateRecognizedDeviceId();
  const record: ExclusiveUnlockRecord = {
    unlocked: true,
    keyUsed,
    deviceId: currentDeviceId,
    activatedAt: now,
    expiresAt: isMaster ? 0 : now + THREE_HOURS_MS
  };
  try {
    localStorage.setItem(EXCLUSIVE_UNLOCK_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // ignore
  }
  return record;
}

export function isExclusiveContentUnlocked(): boolean {
  return getExclusiveUnlockStatus().isUnlocked;
}

interface ExclusiveSecretCodeModalProps {
  isOpen?: boolean;
  onSuccess: () => void;
  onCancel?: () => void;
  onClose?: () => void;
}

export const ExclusiveSecretCodeModal: React.FC<ExclusiveSecretCodeModalProps> = ({
  isOpen = true,
  onSuccess,
  onCancel,
  onClose
}) => {
  const handleClose = onClose || onCancel || (() => {});
  const { soundEnabled, hapticsEnabled, showToast } = useStudy();
  const [code, setCode] = useState('');
  const [error, setError] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const unlockState = getExclusiveUnlockStatus();

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    startCustomExclusiveKeysSync();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !unlocked && !verifying) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, unlocked, verifying, handleClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || verifying) return;

    const isMaster = MASTER_EXCLUSIVE_KEYS.some((k) => k.toUpperCase() === cleanCode);
    const all3HrKeys = [...DEFAULT_3HR_EXCLUSIVE_KEYS, ...getCustomExclusiveKeys()];
    const is3HrKey = all3HrKeys.some((k) => k.toUpperCase() === cleanCode);

    if (!isMaster && !is3HrKey) {
      setError(true);
      setErrorMsg('Invalid Secret Code! Access to Exclusive Content Denied.');
      playSound('error', soundEnabled);
      triggerHaptic('error', hapticsEnabled);
      showToast('Invalid Secret Key! Please contact the Admin.', 'error');
      setTimeout(() => setError(false), 600);
      return;
    }

    // Master developer keys unlock directly
    if (isMaster) {
      setError(false);
      setErrorMsg('');
      setUnlocked(true);
      saveExclusiveUnlockStatus(cleanCode, true);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Master Key Verified! Exclusive Content Unlocked.', 'success');
      setTimeout(() => {
        onSuccess();
      }, 650);
      return;
    }

    // 3-Hour Key: Enforce 1-Key-Per-Device Anti-Proxy Lock in Cloud Firestore (`accessKeys`)
    setVerifying(true);
    setError(false);
    setErrorMsg('');

    try {
      const now = Date.now();
      const currentDeviceId = getOrCreateRecognizedDeviceId();
      const rawDeviceName = await detectUserDeviceName().catch(() => 'Smart Device');
      const deviceBadge = getDeviceBadge(rawDeviceName, currentDeviceId);
      const docId = toFirestoreKeyDocId(cleanCode);
      const keyDocRef = doc(db, 'accessKeys', docId);

      const snap = await Promise.race([
        getDocFromServer(keyDocRef).catch(() => getDoc(keyDocRef)),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000))
      ]);

      if (snap && snap.exists()) {
        const remote = snap.data() as any;
        if (remote && remote.isUsed) {
          const expiresAt = Number(remote.expiresAt || 0);
          const boundDeviceId = remote.boundDeviceId || '';
          const boundDevice = remote.boundDevice || 'Another Device';

          if (expiresAt > 0 && now >= expiresAt) {
            setError(true);
            setErrorMsg('Code Expired! This 3-hour Exclusive Code has already expired.');
            playSound('error', soundEnabled);
            triggerHaptic('error', hapticsEnabled);
            showToast('This 3-hour Exclusive Code has expired.', 'error');
            setVerifying(false);
            return;
          }

          const isSameDevice = boundDeviceId
            ? boundDeviceId === currentDeviceId
            : boundDevice === deviceBadge || boundDevice === rawDeviceName;

          if (!isSameDevice) {
            setError(true);
            setErrorMsg(
              `Anti-Proxy Block: This 3-hour code is already locked to another device (${boundDevice}). Each code works on 1 device only!`
            );
            playSound('error', soundEnabled);
            triggerHaptic('error', hapticsEnabled);
            showToast('Code already used on another device! (1 code = 1 device)', 'error');
            setVerifying(false);
            return;
          }
        }
      }

      // Lock the 3-hour key to this device in Cloud Firestore
      const expiresAt = now + THREE_HOURS_MS;
      await Promise.race([
        setDoc(
          keyDocRef,
          {
            key: cleanCode,
            type: '3_HOURS',
            durationHours: 3,
            durationDays: 0.125,
            isUsed: true,
            boundDevice: deviceBadge,
            boundDeviceId: currentDeviceId,
            activatedAt: now,
            expiresAt,
            updatedAt: new Date(now).toISOString()
          },
          { merge: true }
        ),
        new Promise((resolve) => setTimeout(resolve, 4000))
      ]);

      setUnlocked(true);
      saveExclusiveUnlockStatus(cleanCode, false);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('3-Hour Exclusive Key Verified! Locked to this device for 3 hours.', 'success');

      setTimeout(() => {
        onSuccess();
      }, 650);
    } catch (err) {
      console.warn('Exclusive key cloud check note:', err);
      setUnlocked(true);
      saveExclusiveUnlockStatus(cleanCode, false);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('3-Hour Exclusive Key Verified!', 'success');
      setTimeout(() => {
        onSuccess();
      }, 650);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      data-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !unlocked && !verifying) handleClose();
      }}
      className="fixed inset-0 w-screen h-[100dvh] z-[2147483647] flex items-center justify-center p-4 select-none overflow-y-auto"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100dvh',
        backgroundColor: 'rgba(18, 5, 27, 0.90)',
        backdropFilter: 'blur(22px)',
        WebkitBackdropFilter: 'blur(22px)',
        zIndex: 2147483647
      }}
    >
      <div
        className={`relative w-full max-w-md rounded-3xl border border-pink-500/40 bg-[#170624]/95 p-6 sm:p-8 text-slate-100 shadow-[0_25px_70px_rgba(0,0,0,0.85),0_0_40px_rgba(244,63,94,0.3)] overflow-hidden transition-transform duration-300 ${
          error ? 'animate-shake border-rose-500' : ''
        }`}
      >
        {/* Ambient Glow Orbs */}
        <div className="absolute -top-24 -right-24 w-56 h-56 rounded-full bg-pink-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-56 h-56 rounded-full bg-rose-500/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center text-center space-y-5">
          {/* Top Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-pink-950/80 border border-pink-500/40 text-pink-300 text-[11px] font-mono font-bold uppercase tracking-widest shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-pink-400 animate-pulse" />
            <span>VIP Restricted Vault • 3-Hour Key</span>
          </div>

          {/* Expired Banner if previously unlocked and expired */}
          {unlockState.isExpired && (
            <div className="w-full p-3 rounded-2xl bg-rose-950/80 border border-rose-500/50 flex items-center gap-2.5 text-left">
              <Clock className="w-5 h-5 text-rose-400 shrink-0" />
              <div>
                <p className="text-xs font-black text-rose-200 uppercase">
                  3-Hour Session Expired!
                </p>
                <p className="text-[11px] text-rose-300/80">
                  Your 3-hour Exclusive access key ({unlockState.record?.keyUsed}) has expired. Enter a new key to continue.
                </p>
              </div>
            </div>
          )}

          {/* Lock / Unlock Icon */}
          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center border-2 transition-all duration-300 shadow-xl ${
              unlocked
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-emerald-500/30 scale-110'
                : error
                ? 'bg-rose-500/20 border-rose-400 text-rose-300 shadow-rose-500/30'
                : 'bg-pink-500/15 border-pink-400/50 text-pink-300 shadow-pink-500/25'
            }`}
          >
            {unlocked ? (
              <CheckCircle2 className="w-9 h-9 animate-bounce" />
            ) : error ? (
              <ShieldAlert className="w-9 h-9" />
            ) : (
              <Lock className="w-8 h-8" />
            )}
          </div>

          {/* Title & Subtitle */}
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              {unlocked ? 'Access Granted!' : 'Exclusive Content Locked'}
            </h2>
            <p className="text-xs sm:text-sm text-pink-100/75 font-medium max-w-xs mx-auto leading-relaxed">
              Enter your <span className="text-pink-300 font-bold">3-Hour Secret Key</span> to unlock Exclusive Corn &amp; Photos (1 key = 1 device only).
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="w-full space-y-4 pt-1">
            <div className="relative">
              <KeyRound className="w-4 h-4 text-pink-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Enter 3-Hour Secret Key (e.g. EXCL-3HR-...)"
                autoFocus
                disabled={unlocked || verifying}
                className="w-full rounded-2xl border border-pink-500/40 bg-slate-950/90 pl-11 pr-4 py-3.5 text-sm font-mono font-bold text-white placeholder-slate-500 focus:border-pink-400 focus:outline-none focus:ring-2 focus:ring-pink-500/30 transition uppercase tracking-wider text-center"
              />
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs font-bold text-rose-300">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleClose}
                disabled={verifying}
                className="flex-1 py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-black uppercase tracking-wider border border-white/10 transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              <button
                type="submit"
                disabled={!code.trim() || unlocked || verifying}
                className="flex-[1.5] py-3 px-5 rounded-xl bg-gradient-to-r from-pink-600 via-rose-500 to-purple-600 hover:from-pink-500 hover:to-purple-500 text-white text-xs font-black uppercase tracking-wider shadow-[0_0_25px_rgba(244,63,94,0.45)] transition cursor-pointer active:scale-95 disabled:opacity-50"
              >
                {unlocked ? 'Unlocked ✓' : verifying ? 'Checking Cloud...' : 'Unlock for 3 Hours →'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

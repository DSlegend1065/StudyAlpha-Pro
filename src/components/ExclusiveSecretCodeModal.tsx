import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Lock, Unlock, X, AlertCircle, CheckCircle2, ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { db } from '../firebase/config';
import { doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  verifyAndLockKeyOnline,
  detectUserDeviceName,
  getDetectedDeviceNameSync,
  getDeviceBadge
} from '../utils/deviceKeyVerification';
import { getOrCreateRecognizedDeviceId } from '../services/authAndDeviceService';

const EXCLUSIVE_UNLOCK_STORAGE_KEY = 'study_alpha_exclusive_unlocked_v2';
const CUSTOM_EXCLUSIVE_KEYS_STORAGE = 'study_alpha_custom_exclusive_keys_v1';
const THREE_HOURS_MS = 3 * 60 * 60 * 1000;

export const DEFAULT_3HR_EXCLUSIVE_KEYS: string[] = [
  'EXCL-3HR-9041',
  'EXCL-3HR-7728',
  'EXCL-3HR-5519',
  'EXCL-3HR-3382',
  'EXCL-3HR-1190',
  'EXCL-3HR-6405',
  'EXCL-3HR-8274',
  'EXCL-3HR-4916',
  'EXCL-3HR-2053',
  'EXCL-3HR-7168',
  'EXCL-3HR-3849',
  'EXCL-3HR-9620'
];

export const MASTER_EXCLUSIVE_KEYS: string[] = [
  'ADMIN1065',
  'DSLEGEND1065',
  '8249953796',
  '691469',
  'EXCLUSIVE-MASTER-2026',
  'ALPHA-VIP-FOREVER'
];

export function getCustomExclusiveKeys(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_EXCLUSIVE_KEYS_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((k) => typeof k === 'string' && k.trim().length > 0);
      }
    }
  } catch {}
  return [];
}

export async function saveCustomExclusiveKey(rawCode: string): Promise<string> {
  const clean = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!clean) throw new Error('Invalid code');
  const existing = getCustomExclusiveKeys();
  if (!existing.includes(clean)) {
    const updated = [clean, ...existing];
    try {
      localStorage.setItem(CUSTOM_EXCLUSIVE_KEYS_STORAGE, JSON.stringify(updated));
    } catch {}
  }
  try {
    await setDoc(
      doc(db, 'exclusiveCustomKeys', clean),
      {
        code: clean,
        durationHours: 3,
        createdAt: new Date().toISOString()
      },
      { merge: true }
    );
  } catch {}
  return clean;
}

export const EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED = false;

export function isExclusiveContentUnlocked(): boolean {
  if (EXCLUSIVE_FOLDER_TEMPORARILY_BLOCKED) {
    return false;
  }
  try {
    const claimedAdminDevice = localStorage.getItem('study_alpha_admin_device_claimed_v1');
    if (claimedAdminDevice && claimedAdminDevice.trim().length > 0) {
      return true;
    }
    const raw = localStorage.getItem(EXCLUSIVE_UNLOCK_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (parsed?.permanent === true) return true;
    if (typeof parsed?.expiresAt === 'number') {
      if (Date.now() < parsed.expiresAt) {
        return true;
      }
      localStorage.removeItem(EXCLUSIVE_UNLOCK_STORAGE_KEY);
      return false;
    }
  } catch {}
  return false;
}

function saveExclusiveUnlockState(code: string, isPermanent: boolean): void {
  try {
    const now = Date.now();
    const payload = {
      code,
      unlockedAt: now,
      permanent: isPermanent,
      expiresAt: isPermanent ? now + 365 * 24 * 60 * 60 * 1000 : now + THREE_HOURS_MS
    };
    localStorage.setItem(EXCLUSIVE_UNLOCK_STORAGE_KEY, JSON.stringify(payload));
  } catch {}
}

export interface ExclusiveSecretCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  onUnlockSuccess?: () => void;
}

export const ExclusiveSecretCodeModal: React.FC<ExclusiveSecretCodeModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onUnlockSuccess
}) => {
  const { uiMode, soundEnabled, hapticsEnabled, showToast } = useStudy();
  const isOldUi = uiMode === 'old';

  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const successTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCode('');
      setError('');
      setIsVerifying(false);
      setIsSuccess(false);
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
        successTimerRef.current = null;
      }
    };
  }, []);

  if (!isOpen) return null;

  const scheduleSuccessCallback = () => {
    if (successTimerRef.current !== null) {
      window.clearTimeout(successTimerRef.current);
    }
    successTimerRef.current = window.setTimeout(() => {
      successTimerRef.current = null;
      if (onSuccess) onSuccess();
      if (onUnlockSuccess) onUnlockSuccess();
    }, 380);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean) {
      setError('Please enter your password or access code.');
      return;
    }

    setError('');
    setIsVerifying(true);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);

    try {
      // 1. Check Unlimited Master Codes
      if (MASTER_EXCLUSIVE_KEYS.includes(clean)) {
        saveExclusiveUnlockState(clean, true);
        setIsVerifying(false);
        setIsSuccess(true);
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        showToast('Exclusive Content unlocked!', 'success');
        scheduleSuccessCallback();
        return;
      }

      // 2. Check 3-Hour Default & Custom Exclusive Codes (Strict 1-Device Lock in Firestore)
      let customCloudKeys: string[] = [];
      try {
        const snap = await getDocs(collection(db, 'exclusiveCustomKeys'));
        snap.forEach((d) => {
          const c = d.data()?.code || d.id;
          if (typeof c === 'string') customCloudKeys.push(c.toUpperCase());
        });
      } catch {}

      const all3HrPool = new Set<string>([
        ...DEFAULT_3HR_EXCLUSIVE_KEYS,
        ...getCustomExclusiveKeys(),
        ...customCloudKeys
      ]);

      if (all3HrPool.has(clean)) {
        const deviceToken = getOrCreateRecognizedDeviceId();
        const keyDocId = clean.replace(/[^a-zA-Z0-9_-]/g, '_');
        try {
          const existingSnap = await getDoc(doc(db, 'accessKeys', keyDocId));
          if (existingSnap.exists()) {
            const kData = existingSnap.data();
            if (kData?.isUsed && kData?.usedByDevice && kData.usedByDevice !== deviceToken) {
              setIsVerifying(false);
              setError('This code has already been used on another device.');
              playSound('error', soundEnabled);
              return;
            }
          }
          const detectedName = await detectUserDeviceName().catch(() => getDetectedDeviceNameSync());
          const deviceBadge = getDeviceBadge(detectedName, deviceToken);
          await setDoc(
            doc(db, 'accessKeys', keyDocId),
            {
              key: clean,
              isUsed: true,
              usedByDevice: deviceToken,
              boundDeviceId: deviceToken,
              boundDevice: deviceBadge,
              usedAt: new Date().toISOString(),
              durationHours: 3
            },
            { merge: true }
          );
        } catch {}

        saveExclusiveUnlockState(clean, false);
        setIsVerifying(false);
        setIsSuccess(true);
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        showToast('Exclusive Content unlocked for 3 hours!', 'success');
        scheduleSuccessCallback();
        return;
      }

      // 3. Fallback: Check 20,000 SA-XXXX / 1-Hour Special Keys
      const saResult = await verifyAndLockKeyOnline(clean, getDetectedDeviceNameSync());
      if (saResult.success) {
        saveExclusiveUnlockState(clean, false);
        setIsVerifying(false);
        setIsSuccess(true);
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        showToast('Exclusive Content unlocked!', 'success');
        scheduleSuccessCallback();
        return;
      }

      setIsVerifying(false);
      setError(saResult.message || 'Incorrect or already used password. Please try another code.');
      playSound('error', soundEnabled);
    } catch {
      setIsVerifying(false);
      setError('Could not verify password right now. Please try again.');
    }
  };

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isVerifying) onClose();
      }}
      className={`fixed inset-0 z-[2147483647] flex items-center justify-center p-4 overflow-y-auto ${
        isOldUi ? 'bg-black/80' : 'bg-slate-900/50 backdrop-blur-sm'
      }`}
    >
      <motion.div
        initial={isOldUi ? { opacity: 0, scale: 0.96 } : { opacity: 0, scale: 0.96, y: 10, filter: 'blur(8px)' }}
        animate={isOldUi ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        className={`relative w-full max-w-md my-auto max-h-[92dvh] overflow-y-auto ${
          isOldUi
            ? 'rounded-2xl bg-[#0B1120] border border-white/15 p-5 sm:p-6 text-white shadow-xl'
            : 'rounded-[28px] bg-white border border-slate-200/90 p-5 sm:p-7 text-[#14171F] shadow-[0_20px_50px_-12px_rgba(15,23,42,0.22)]'
        }`}
      >
        {/* Top Row: Simple Icon + Title + Close Button */}
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                isSuccess
                  ? 'bg-emerald-500 text-white shadow-[0_10px_24px_rgba(16,185,129,0.4)]'
                  : isOldUi
                  ? 'bg-amber-500/15 border border-amber-500/35 text-amber-400'
                  : 'bg-gradient-to-br from-sky-500 to-cyan-500 text-white shadow-[0_12px_28px_-4px_rgba(14,165,233,0.55)]'
              }`}
            >
              {isSuccess ? <Unlock className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
            </div>
            <div>
              <h2
                className={`text-lg sm:text-xl font-extrabold tracking-tight ${
                  isOldUi ? 'text-white' : 'text-[#14171F]'
                }`}
              >
                {isSuccess ? 'Folder Unlocked' : 'Exclusive Folder Password'}
              </h2>
              <p
                className={`text-xs sm:text-sm font-semibold mt-0.5 ${
                  isOldUi ? 'text-slate-400' : 'text-[#5A6275]'
                }`}
              >
                Enter your access code below to open this folder.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isVerifying}
            aria-label="Close password box"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition cursor-pointer ${
              isOldUi
                ? 'bg-white/10 text-slate-300 hover:bg-white/15 hover:text-white'
                : 'liquid-btn liquid-acrylic-tile text-[#5A6275]'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Clean, Simple Password Input Field */}
          <div>
            <label
              htmlFor="exclusive-password-input"
              className={`block text-xs font-extrabold uppercase tracking-wider mb-2 ${
                isOldUi ? 'text-slate-300' : 'text-[#14171F]'
              }`}
            >
              Password / Access Code
            </label>
            <div className="relative flex items-center">
              <input
                id="exclusive-password-input"
                ref={inputRef}
                type={showPassword ? 'text' : 'password'}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  if (error) setError('');
                }}
                disabled={isVerifying || isSuccess}
                placeholder="enter code"
                autoComplete="off"
                spellCheck={false}
                className={`w-full rounded-full px-5 py-3.5 pr-12 text-base sm:text-lg font-extrabold tracking-wide focus:outline-none transition ${
                  isOldUi
                    ? 'bg-[#050811] border border-white/20 text-white placeholder-slate-500 focus:border-amber-400'
                    : 'liquid-acrylic-input text-[#14171F] placeholder-[#5A6275]/60 focus:ring-2 focus:ring-sky-500/45 shadow-inner'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                tabIndex={-1}
                aria-label={showPassword ? 'Hide code' : 'Show code'}
                className={`absolute right-3 p-2 rounded-full cursor-pointer ${
                  isOldUi
                    ? 'text-slate-400 hover:text-white'
                    : 'text-[#5A6275] hover:text-[#14171F]'
                }`}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Clear Error or Success Feedback */}
          {error && (
            <div
              className={`flex items-start gap-2.5 rounded-2xl px-3.5 py-3 text-xs sm:text-sm font-bold ${
                isOldUi
                  ? 'bg-rose-950/70 border border-rose-500/40 text-rose-200'
                  : 'bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-200'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <span>{error}</span>
            </div>
          )}

          {isSuccess && (
            <div
              className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-3 text-xs sm:text-sm font-extrabold ${
                isOldUi
                  ? 'bg-emerald-950/70 border border-emerald-500/40 text-emerald-200'
                  : 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
              <span>Password accepted! Opening folder...</span>
            </div>
          )}

          {/* Pill-Shaped Liquid Touch Action Buttons */}
          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isVerifying}
              className={`flex-1 py-3.5 px-5 rounded-full text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                isOldUi
                  ? 'bg-white/10 hover:bg-white/15 text-slate-200 border border-white/10'
                  : 'liquid-btn liquid-acrylic-tile text-[#14171F] dark:text-slate-200'
              }`}
            >
              Back
            </button>

            <button
              type="submit"
              disabled={!code.trim() || isVerifying || isSuccess}
              className={`flex-[1.5] py-3.5 px-6 rounded-full text-xs sm:text-sm font-extrabold text-white flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isOldUi
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  : 'liquid-btn varom-os-liquid-cta bg-gradient-to-r from-sky-500 via-cyan-500 to-teal-500'
              }`}
            >
              {isVerifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Checking...</span>
                </>
              ) : isSuccess ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Unlocked</span>
                </>
              ) : (
                <>
                  <span>Unlock Folder</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>,
    document.body
  );
};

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
  getLocalDeviceVerification,
  detectUserDeviceName,
  getDetectedDeviceNameSync,
  getDeviceBadge
} from '../utils/deviceKeyVerification';
import {
  getLifetimeMultiDeviceKeyConfig,
  getSyncedLocalActivation
} from '../utils/twentyThousandKeys';
import { getOrCreateRecognizedDeviceId } from '../services/authAndDeviceService';
import { useModalScrollLock } from '../utils/useModalScrollLock';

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
    // Check if device has an active lifetime all-access verification (e.g. 'dinu')
    const localVer = getLocalDeviceVerification();
    if (localVer?.verified && localVer?.unlocksAll) {
      return true;
    }

    const raw = localStorage.getItem(EXCLUSIVE_UNLOCK_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);

    // If unlocked via a multi-device lifetime key (e.g. 'dinu'), verify this device is still in live slots
    if (parsed?.code && getLifetimeMultiDeviceKeyConfig(parsed.code)) {
      const currentDeviceId = getOrCreateRecognizedDeviceId();
      const liveRec = getSyncedLocalActivation(parsed.code);
      if (
        liveRec &&
        liveRec.isUsed &&
        Array.isArray(liveRec.boundDeviceIds) &&
        liveRec.boundDeviceIds.length > 0 &&
        !liveRec.boundDeviceIds.includes(currentDeviceId)
      ) {
        localStorage.removeItem(EXCLUSIVE_UNLOCK_STORAGE_KEY);
        return false;
      }
      return true;
    }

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

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isVerifyingRef = useRef(isVerifying);
  isVerifyingRef.current = isVerifying;

  useModalScrollLock(isOpen);

  useEffect(() => {
    if (isOpen) {
      setCode('');
      setError('');
      setIsVerifying(false);
      setIsSuccess(false);
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isVerifyingRef.current) {
          onCloseRef.current();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('keydown', handleKeyDown);
      };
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
      // 0. Check Lifetime 5-Device All-Access Keys (e.g. 'dinu' -> unlocks Exclusive + Aarambh Batch + MPS Works forever)
      if (getLifetimeMultiDeviceKeyConfig(clean)) {
        const detectedName = await detectUserDeviceName().catch(() => getDetectedDeviceNameSync());
        const vipResult = await verifyAndLockKeyOnline(clean, detectedName);
        if (vipResult.success) {
          setIsVerifying(false);
          setIsSuccess(true);
          playSound('success', soundEnabled);
          triggerHaptic('success', hapticsEnabled);
          showToast(
            vipResult.message ||
              'Lifetime VIP unlocked: Exclusive Content, Aarambh Batch & MPS Works!',
            'success'
          );
          scheduleSuccessCallback();
          return;
        }
        setIsVerifying(false);
        setError(vipResult.message || 'Device limit reached for this key.');
        playSound('error', soundEnabled);
        return;
      }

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

  if (isOldUi) {
    return createPortal(
      <div
        data-modal-root="true"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isVerifying) onClose();
        }}
        className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 overflow-hidden overscroll-none font-sans text-zinc-100"
      >
        <div
          aria-hidden="true"
          data-accent="exclusive"
          className="fixed inset-0 pointer-events-none bg-black/80 backdrop-blur-md animate-backdropFade"
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.36, 1] }}
          data-accent="exclusive"
          data-modal-card="true"
          className="relative z-10 w-full max-w-md my-auto max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none rounded-[22px] bg-[#111111] border border-purple-500/40 shadow-[0_24px_64px_rgba(0,0,0,0.88)] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3.5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/35 text-purple-400 flex items-center justify-center shrink-0">
                {isSuccess ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-purple-400">
                  Exclusive Vault
                </div>
                <h2 className="text-lg font-extrabold text-white mt-0.5">
                  {isSuccess ? 'Folder Unlocked' : 'Enter Access Code'}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isVerifying}
              aria-label="Close password box"
              className="no-liquid w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Regular notes and lectures are free in Old UI. Exclusive Content still requires a valid access code.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="exclusive-password-input"
                className="block text-xs font-semibold text-zinc-300 mb-1.5"
              >
                Access Code
              </label>
              <div className="flex items-stretch gap-2">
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
                  placeholder="Enter access code"
                  autoComplete="off"
                  spellCheck={false}
                  className={`flex-1 rounded-xl bg-[#09090B] border px-3.5 py-2.5 text-sm font-semibold uppercase text-white placeholder:text-zinc-500 focus:outline-none transition-colors ${
                    error
                      ? 'border-rose-500 text-rose-200 focus:border-rose-400'
                      : 'border-zinc-800 focus:border-purple-500'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Hide code' : 'Show code'}
                  className="no-liquid rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer transition-colors"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-500/45 bg-rose-950/40 p-3 text-xs font-medium text-rose-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            {isSuccess && (
              <div className="rounded-xl border border-emerald-500/50 bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-300">
                Code accepted. Opening folder...
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={isVerifying}
                className="no-liquid flex-1 py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={!code.trim() || isVerifying || isSuccess}
                className="no-liquid flex-[1.5] py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-violet-500 hover:from-purple-500 hover:to-violet-400 text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors shadow-[0_4px_14px_rgba(168,85,247,0.3)]"
              >
                {isVerifying
                  ? 'Checking...'
                  : isSuccess
                  ? 'Unlocked'
                  : 'Unlock Folder'}
              </button>
            </div>
          </form>
        </motion.div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      data-modal-root="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isVerifying) onClose();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 overflow-hidden overscroll-none"
    >
      <div
        aria-hidden="true"
        data-accent="exclusive"
        className="premium-keycode-backdrop animate-backdropFade"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28, mass: 0.85 }}
        data-accent="exclusive"
        data-modal-card="true"
        className="relative z-10 w-full max-w-md my-auto max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none rounded-[28px] premium-keycode-modal p-5 sm:p-7 text-[#14171F] dark:text-[#F2F4F8]"
      >
        {/* Top Row: Simple Icon + Title + Close Button */}
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                isSuccess
                  ? 'bg-emerald-500 text-white shadow-[0_10px_24px_rgba(16,185,129,0.35)]'
                  : 'bg-gradient-to-br from-purple-600 to-violet-500 text-white shadow-[0_10px_24px_-4px_rgba(147,51,234,0.45)]'
              }`}
            >
              {isSuccess ? <Unlock className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#14171F] dark:text-[#F2F4F8]">
                {isSuccess ? 'Folder Unlocked' : 'Exclusive Folder Password'}
              </h2>
              <p className="text-xs sm:text-sm font-semibold mt-0.5 text-[#5A6275] dark:text-slate-400">
                Enter your access code below to open this folder.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isVerifying}
            aria-label="Close password box"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition cursor-pointer liquid-btn premium-keycode-btn-secondary text-[#5A6275] dark:text-slate-300 hover:text-[#14171F] dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Clean, Simple Password Input Field */}
          <div>
            <label
              htmlFor="exclusive-password-input"
              className="block text-xs font-extrabold uppercase tracking-wider mb-2 text-[#14171F] dark:text-slate-200"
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
                className="w-full rounded-full px-5 py-3.5 pr-12 text-base sm:text-lg font-extrabold tracking-wide focus:outline-none transition premium-keycode-input text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275]/70 dark:placeholder-slate-400/70 focus:ring-2 focus:ring-sky-500/45"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                tabIndex={-1}
                aria-label={showPassword ? 'Hide code' : 'Show code'}
                className="absolute right-3 p-2 rounded-full cursor-pointer text-[#5A6275] dark:text-slate-400 hover:text-[#14171F] dark:hover:text-white transition-colors"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Clear Error or Success Feedback */}
          {error && (
            <div className="flex items-start gap-2.5 rounded-2xl px-3.5 py-3 text-xs sm:text-sm font-bold bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <span>{error}</span>
            </div>
          )}

          {isSuccess && (
            <div className="flex items-center gap-2.5 rounded-2xl px-3.5 py-3 text-xs sm:text-sm font-extrabold bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
              <span>Password accepted! Opening folder...</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isVerifying}
              className="flex-1 py-3.5 px-5 rounded-full text-xs sm:text-sm font-extrabold transition cursor-pointer liquid-btn premium-keycode-btn-secondary text-[#14171F] dark:text-slate-100"
            >
              Back
            </button>

            <button
              type="submit"
              disabled={!code.trim() || isVerifying || isSuccess}
              className="flex-[1.5] py-3.5 px-6 rounded-full text-xs sm:text-sm font-extrabold text-white flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed liquid-btn varom-os-liquid-cta bg-gradient-to-r from-purple-600 via-violet-500 to-fuchsia-500"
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
    </div>,
    document.body
  );
};

/**
 * Key Generation & Anti-Abuse Lock System - Study Alpha Pro
 * 
 * Enforces strict single-key-per-device-until-expiry policy:
 * - Once a user/device generates or activates a key, they CANNOT generate/re-create any key
 *   until their current key completely expires.
 * - Synced across Device Fingerprint, LocalStorage, and Firestore database.
 */

import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { getDeviceFingerprint } from './security';
import { UserProfile } from '../types';

export interface KeyLockRecord {
  key: string;
  generatedAt: string;
  expiresAt: string;
  expiresAtMs: number;
  validityHours: number;
  deviceId: string;
  userId?: string;
  status: 'active' | 'expired';
  isRedeemed: boolean;
}

const STORAGE_LOCK_KEY = 'study_alpha_device_key_lock_v2';

/**
 * Check if the device or user currently has an active unexpired key lock.
 */
export function checkDeviceKeyLock(profile?: UserProfile | null): {
  isLocked: boolean;
  remainingMs: number;
  lockRecord: KeyLockRecord | null;
  formattedRemaining: string;
} {
  const now = Date.now();
  const deviceId = getDeviceFingerprint();

  // 1. Check local storage key lock
  let localRecord: KeyLockRecord | null = null;
  try {
    const raw = localStorage.getItem(`${STORAGE_LOCK_KEY}_${deviceId}`) || localStorage.getItem(STORAGE_LOCK_KEY);
    if (raw) {
      localRecord = JSON.parse(raw) as KeyLockRecord;
    }
  } catch (e) {
    console.warn('Error reading local key lock:', e);
  }

  // 2. Check user profile active expiration
  let profileExpiryMs = 0;
  if (profile && profile.tier !== 'admin' && profile.expiresAt) {
    const exp = new Date(profile.expiresAt).getTime();
    if (!isNaN(exp) && exp > now) {
      profileExpiryMs = exp;
    }
  }

  // 3. Determine latest active lock time
  let activeExpiryMs = 0;
  let activeRecord = localRecord;

  if (localRecord && localRecord.expiresAtMs > now) {
    activeExpiryMs = localRecord.expiresAtMs;
  }

  if (profileExpiryMs > activeExpiryMs) {
    activeExpiryMs = profileExpiryMs;
    // synthesize or update record
    if (!activeRecord || profileExpiryMs > activeRecord.expiresAtMs) {
      activeRecord = {
        key: profile?.licenseKey || localRecord?.key || 'ACTIVE-KEY',
        generatedAt: profile?.activatedAt || new Date().toISOString(),
        expiresAt: profile?.expiresAt || new Date(profileExpiryMs).toISOString(),
        expiresAtMs: profileExpiryMs,
        validityHours: Math.ceil((profileExpiryMs - now) / (1000 * 60 * 60)),
        deviceId: deviceId,
        userId: profile?.uid,
        status: 'active',
        isRedeemed: true
      };
    }
  }

  if (activeExpiryMs > now) {
    const remainingMs = activeExpiryMs - now;
    return {
      isLocked: true,
      remainingMs,
      lockRecord: activeRecord,
      formattedRemaining: formatLockTimeRemaining(remainingMs)
    };
  }

  // If expired, clear stale lock
  if (localRecord && localRecord.expiresAtMs <= now) {
    try {
      localStorage.removeItem(`${STORAGE_LOCK_KEY}_${deviceId}`);
      localStorage.removeItem(STORAGE_LOCK_KEY);
    } catch {}
  }

  return {
    isLocked: false,
    remainingMs: 0,
    lockRecord: null,
    formattedRemaining: '0m'
  };
}

/**
 * Register a newly generated or redeemed key lock to prevent re-creation.
 */
export async function saveKeyGenerationLock(
  key: string,
  validityHours: number,
  userId?: string,
  isRedeemed: boolean = false
): Promise<KeyLockRecord> {
  const deviceId = getDeviceFingerprint();
  const now = Date.now();
  const durationMs = validityHours * 60 * 60 * 1000;
  const expiresAtMs = now + durationMs;
  const expiresAt = new Date(expiresAtMs).toISOString();
  const generatedAt = new Date(now).toISOString();

  const lockRecord: KeyLockRecord = {
    key,
    generatedAt,
    expiresAt,
    expiresAtMs,
    validityHours,
    deviceId,
    userId,
    status: 'active',
    isRedeemed
  };

  // 1. Save locally for instant offline enforcement
  try {
    localStorage.setItem(`${STORAGE_LOCK_KEY}_${deviceId}`, JSON.stringify(lockRecord));
    localStorage.setItem(STORAGE_LOCK_KEY, JSON.stringify(lockRecord));
    localStorage.setItem('study_alpha_last_generated_key', key);
  } catch (e) {
    console.warn('Error saving local key lock:', e);
  }

  // 2. Persist to Firestore to prevent clearing localStorage to bypass
  try {
    const lockRef = doc(db, 'deviceKeyLocks', deviceId);
    await setDoc(lockRef, {
      ...lockRecord,
      updatedAt: new Date().toISOString()
    }, { merge: true });
  } catch (e) {
    console.warn('Firestore device key lock save note:', e);
  }

  return lockRecord;
}

/**
 * Sync device lock from Firestore on app load
 */
export async function syncDeviceKeyLockFromCloud(): Promise<KeyLockRecord | null> {
  const deviceId = getDeviceFingerprint();
  const now = Date.now();

  try {
    // 1. Check primary deviceKeyLocks
    const lockRef = doc(db, 'deviceKeyLocks', deviceId);
    const snap = await getDoc(lockRef);
    if (snap.exists()) {
      const data = snap.data() as KeyLockRecord;
      if (data && data.expiresAtMs > now) {
        localStorage.setItem(`${STORAGE_LOCK_KEY}_${deviceId}`, JSON.stringify(data));
        localStorage.setItem(STORAGE_LOCK_KEY, JSON.stringify(data));
        localStorage.setItem('study_alpha_device_bound_key', data.key);
        return data;
      }
    }

    // 2. Check secondary hardware deviceLocks registry
    const secRef = doc(db, 'deviceLocks', deviceId);
    const secSnap = await getDoc(secRef);
    if (secSnap.exists()) {
      const sData = secSnap.data();
      const expMs = sData.expiresAt ? new Date(sData.expiresAt).getTime() : 0;
      if (!sData.expiresAt || expMs > now) {
        const record: KeyLockRecord = {
          key: sData.key,
          generatedAt: sData.activatedAt || new Date().toISOString(),
          expiresAt: sData.expiresAt || new Date(now + 30 * 86400000).toISOString(),
          expiresAtMs: expMs || (now + 30 * 86400000),
          validityHours: 720,
          deviceId: deviceId,
          status: 'active',
          isRedeemed: true
        };
        localStorage.setItem(`${STORAGE_LOCK_KEY}_${deviceId}`, JSON.stringify(record));
        localStorage.setItem(STORAGE_LOCK_KEY, JSON.stringify(record));
        localStorage.setItem('study_alpha_device_bound_key', sData.key);
        return record;
      }
    }
  } catch (e) {
    console.warn('Firestore device lock sync note:', e);
  }
  return null;
}

/**
 * Format remaining lock duration in readable text (e.g. "24h 45m" or "27d 12h")
 */
export function formatLockTimeRemaining(ms: number): string {
  if (ms <= 0) return '0s';
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  return `${minutes}m ${seconds}s`;
}

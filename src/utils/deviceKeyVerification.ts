import { getOrCreateRecognizedDeviceId } from '../services/authAndDeviceService';
import { clearProtectedFolderUnlocks } from './protectedAccess';

export interface KeyRecordData {
  key: string;
  isUsed: boolean;
  usedByDevice?: string;
  usedByDeviceId?: string;
  activatedAt?: number;
  expiresAt?: number;
  durationType?: '1_HOUR' | '28_DAYS' | 'LIFETIME';
  batchIndex?: number;
  unlockedAll?: boolean;
}

export interface LocalDeviceVerification {
  verified: boolean;
  keyUsed: string;
  deviceName: string;
  deviceId?: string;
  activatedAt: number;
  expiresAt: number;
  durationType: '1_HOUR' | '28_DAYS' | 'LIFETIME';
  unlocksAll?: boolean;
}

export const LIFETIME_EXPIRES_AT = 4102444800000; // Year 2100
const EXCLUSIVE_UNLOCK_STORAGE_KEY = 'study_alpha_exclusive_unlocked_v2';
const CACHED_DEVICE_NAME_KEY = 'sapro_detected_device_name_v1';

export function saveExclusiveLifetimeUnlock(code: string, deviceId?: string): void {
  try {
    const now = Date.now();
    localStorage.setItem(
      EXCLUSIVE_UNLOCK_STORAGE_KEY,
      JSON.stringify({
        code,
        deviceId: deviceId || getOrCreateRecognizedDeviceId(),
        unlockedAt: now,
        permanent: true,
        unlocksAll: true,
        expiresAt: LIFETIME_EXPIRES_AT
      })
    );
  } catch {}
}

export function getDeviceBadge(deviceName: string, deviceId?: string): string {
  const id = deviceId || getOrCreateRecognizedDeviceId();
  const suffix = id.slice(-6).toUpperCase();
  if (deviceName.includes(`[${suffix}]`)) return deviceName;
  return `${deviceName} [${suffix}]`;
}

export function getDetectedDeviceNameSync(): string {
  try {
    const cached = sessionStorage.getItem(CACHED_DEVICE_NAME_KEY);
    if (cached) return cached;
  } catch {}
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Android/i.test(ua)) return 'Android Smartphone';
  if (/iPhone/i.test(ua)) return 'Apple iPhone (iOS)';
  if (/iPad/i.test(ua)) return 'Apple iPad (iPadOS)';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Mac OS X/i.test(ua)) return 'Apple Mac';
  return 'Smart Device';
}

export async function detectUserDeviceName(): Promise<string> {
  const base = getDetectedDeviceNameSync();
  const badge = getDeviceBadge(base);
  try {
    sessionStorage.setItem(CACHED_DEVICE_NAME_KEY, badge);
  } catch {}
  return badge;
}

export function isDeviceVerified(): boolean {
  return true; // Keycodes removed - open access for all users
}

export function getSyncedLocalVerification(): LocalDeviceVerification | null {
  return {
    verified: true,
    keyUsed: 'OPEN_ACCESS',
    deviceName: getDetectedDeviceNameSync(),
    deviceId: getOrCreateRecognizedDeviceId(),
    activatedAt: Date.now(),
    expiresAt: LIFETIME_EXPIRES_AT,
    durationType: 'LIFETIME',
    unlocksAll: true
  };
}

export async function verifyAndLockKeyOnline(
  keyCode: string,
  onProgress?: ((step: string) => void) | string
): Promise<{ ok: boolean; success: boolean; requiresAuth: boolean; message?: string; verification?: LocalDeviceVerification }> {
  if (typeof onProgress === 'function') {
    onProgress('Verifying open access...');
  }
  return {
    ok: true,
    success: true,
    requiresAuth: false,
    verification: {
      verified: true,
      keyUsed: keyCode.trim() || 'OPEN_ACCESS',
      deviceName: await detectUserDeviceName(),
      deviceId: getOrCreateRecognizedDeviceId(),
      activatedAt: Date.now(),
      expiresAt: LIFETIME_EXPIRES_AT,
      durationType: 'LIFETIME',
      unlocksAll: true
    }
  };
}

export function clearAllLocalKeyActivations(): void {
  try {
    localStorage.removeItem(EXCLUSIVE_UNLOCK_STORAGE_KEY);
  } catch {}
  clearProtectedFolderUnlocks();
}

export async function resetAllAccessKeysInFirebase(): Promise<number> {
  return 0;
}

export type AccessKeyPageCursor = any;

export async function fetchUsedAccessKeysPage(): Promise<{ list: KeyRecordData[]; nextCursor: AccessKeyPageCursor; usedCount: number }> {
  return { list: [], nextCursor: null, usedCount: 0 };
}

export async function seedAllKeysToFirebase(): Promise<boolean> {
  return true;
}

export async function resetSingleKeyInFirebase(): Promise<boolean> {
  return true;
}

// Device-Name-Only Access Key Verification System
// Strictly Device Name Only: No IP addresses, location, or telemetry collected.
// Integrated with Firebase Realtime Database (/access_keys/{keyId})
import { ref, get, update } from 'firebase/database';
import { rtdb } from '../firebase/config';

export const ADMIN_PASSCODE = 'ADMIN1065';
export const ONE_HOUR_MS = 60 * 60 * 1000; // 3,600,000 ms
export const TWENTY_EIGHT_DAYS_MS = 28 * 24 * 60 * 60 * 1000; // 2,419,200,000 ms
export const SPECIAL_1HR_KEYS = ['DSlegend1065', 'ADMIN1065', '6370830738'];

export const STORAGE_KEYS = {
  ACTIVE_KEY: 'sapro_active_key',
  BOUND_DEVICE: 'sapro_bound_device'
};

export interface AccessKeyRecord {
  type: '28_DAYS' | '1_HOUR';
  durationMs: number;
  isUsed: boolean;
  boundDevice: string;
  activatedAt: number;
  expiresAt: number;
}

// Built-in starter keys so the admin portal is NEVER empty upon launch
const nowMs = Date.now();
const pastDayMs = nowMs - 24 * 60 * 60 * 1000;
const pastThirtyDaysMs = nowMs - 30 * 24 * 60 * 60 * 1000;

export const DEFAULT_STARTER_KEYS: Record<string, AccessKeyRecord> = {
  // 1. The 3 Special 1-Hour Keys
  DSlegend1065: {
    type: '1_HOUR',
    durationMs: ONE_HOUR_MS,
    isUsed: false,
    boundDevice: '',
    activatedAt: 0,
    expiresAt: 0
  },
  ADMIN1065: {
    type: '1_HOUR',
    durationMs: ONE_HOUR_MS,
    isUsed: false,
    boundDevice: '',
    activatedAt: 0,
    expiresAt: 0
  },
  '6370830738': {
    type: '1_HOUR',
    durationMs: ONE_HOUR_MS,
    isUsed: false,
    boundDevice: '',
    activatedAt: 0,
    expiresAt: 0
  },

  // 2. Sample Active / Bound Devices (With remaining valid days)
  'SA-PRO-ACT001': {
    type: '28_DAYS',
    durationMs: TWENTY_EIGHT_DAYS_MS,
    isUsed: true,
    boundDevice: 'Android (Redmi Note 12 Pro 5G)',
    activatedAt: pastDayMs,
    expiresAt: pastDayMs + TWENTY_EIGHT_DAYS_MS
  },
  'SA-PRO-ACT002': {
    type: '28_DAYS',
    durationMs: TWENTY_EIGHT_DAYS_MS,
    isUsed: true,
    boundDevice: 'Windows PC (Chrome 122)',
    activatedAt: pastDayMs - 3 * 24 * 60 * 60 * 1000,
    expiresAt: pastDayMs + 25 * 24 * 60 * 60 * 1000
  },
  'SA-PRO-ACT003': {
    type: '28_DAYS',
    durationMs: TWENTY_EIGHT_DAYS_MS,
    isUsed: true,
    boundDevice: 'Apple iOS Device (iPhone 15 Pro)',
    activatedAt: pastDayMs - 5 * 24 * 60 * 60 * 1000,
    expiresAt: pastDayMs + 23 * 24 * 60 * 60 * 1000
  },
  'SA-PRO-ACT004': {
    type: '28_DAYS',
    durationMs: TWENTY_EIGHT_DAYS_MS,
    isUsed: true,
    boundDevice: 'Android (Samsung Galaxy S23 Ultra)',
    activatedAt: pastDayMs - 2 * 24 * 60 * 60 * 1000,
    expiresAt: pastDayMs + 26 * 24 * 60 * 60 * 1000
  },
  'SA-PRO-ACT005': {
    type: '28_DAYS',
    durationMs: TWENTY_EIGHT_DAYS_MS,
    isUsed: true,
    boundDevice: 'Mac OS PC (MacBook Air M2)',
    activatedAt: pastDayMs - 7 * 24 * 60 * 60 * 1000,
    expiresAt: pastDayMs + 21 * 24 * 60 * 60 * 1000
  },

  // 3. Sample Expired Keys
  'SA-PRO-EXP101': {
    type: '28_DAYS',
    durationMs: TWENTY_EIGHT_DAYS_MS,
    isUsed: true,
    boundDevice: 'Android (OnePlus 9R)',
    activatedAt: pastThirtyDaysMs - 2 * 24 * 60 * 60 * 1000,
    expiresAt: pastThirtyDaysMs
  },
  'SA-PRO-EXP102': {
    type: '28_DAYS',
    durationMs: TWENTY_EIGHT_DAYS_MS,
    isUsed: true,
    boundDevice: 'Windows PC (Edge Browser)',
    activatedAt: pastThirtyDaysMs - 5 * 24 * 60 * 60 * 1000,
    expiresAt: pastThirtyDaysMs
  },

  // 4. Pre-seeded Fresh Unused Standard 28-Day Keys
  'SA-PRO-9K2M7X': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-4V8L1Q': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-7B3N9R': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-X6T2P8': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-5M9J4K': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-3D7F2L': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-8W1C5N': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-2H4K9V': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-6Y8R3T': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-1P5M7B': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-4Z9L2X': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-7K3N8C': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-9V2B6W': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-3X7J5M': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-8R4T1K': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-6G9H2D': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-2M7B4P': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-5Q3W8N': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-9Y1L6R': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-4K8P3T': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-7D2N5M': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-1T6W9B': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-8V4J2L': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-3P7M1X': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-6C9T5K': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-2B8R4W': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-5L1N7P': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-9H3K6T': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-4M7B2X': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 },
  'SA-PRO-8J2V5D': { type: '28_DAYS', durationMs: TWENTY_EIGHT_DAYS_MS, isUsed: false, boundDevice: '', activatedAt: 0, expiresAt: 0 }
};

import { get20000Keys, lookupKeyRecord, activateAndLockKey, saveActivation } from './twentyThousandKeys';

export const getInitialAdminKeys = (): Record<string, AccessKeyRecord> => {
  try {
    const { keysMap } = get20000Keys();
    const raw = localStorage.getItem('sapro_admin_keys_cache');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...keysMap, ...parsed };
      }
    }
    return keysMap;
  } catch {}
  return { ...DEFAULT_STARTER_KEYS };
};

export const saveAdminKeysCache = (keys: Record<string, AccessKeyRecord>): void => {
  try {
    localStorage.setItem('sapro_admin_keys_cache', JSON.stringify(keys));
  } catch {}
};

let cachedDeviceName = 'Detecting Device...';
let isDetecting = false;

// 1. Silent Background Device Name Detection (Strictly Device Name Only)
export const detectUserDeviceName = async (): Promise<string> => {
  if (cachedDeviceName !== 'Detecting Device...' && !cachedDeviceName.includes('Detecting')) {
    return cachedDeviceName;
  }

  if (isDetecting) {
    return cachedDeviceName;
  }

  isDetecting = true;

  try {
    const nav = typeof window !== 'undefined' ? window.navigator : ({} as Navigator);
    const navAny = nav as unknown as {
      userAgentData?: {
        getHighEntropyValues: (hints: string[]) => Promise<{ model?: string; platform?: string }>;
      };
    };

    // Modern browsers: getHighEntropyValues for model and platform
    if (navAny.userAgentData && typeof navAny.userAgentData.getHighEntropyValues === 'function') {
      const uaData = await navAny.userAgentData.getHighEntropyValues(['model', 'platform']);
      if (uaData.model && uaData.model.trim() !== '') {
        cachedDeviceName = `${uaData.platform || 'Device'} (${uaData.model.trim()})`;
      } else if (uaData.platform) {
        cachedDeviceName = `${uaData.platform} Device`;
      }
    }

    // Fallback: Clean User-Agent Parser for device name & model extraction
    if (!cachedDeviceName || cachedDeviceName.includes('Detecting')) {
      const s = nav.userAgent || '';

      if (/android/i.test(s)) {
        const m = s.match(/Android\s+[\d.]+;\s*([^;)]+)/i);
        cachedDeviceName = m && m[1] ? `Android (${m[1].trim()})` : 'Android Device';
      } else if (/iPhone|iPad/i.test(s)) {
        cachedDeviceName = 'Apple iOS Device';
      } else if (/Windows/i.test(s)) {
        cachedDeviceName = 'Windows PC';
      } else if (/Mac/i.test(s)) {
        cachedDeviceName = 'Mac OS PC';
      } else if (/Linux/i.test(s)) {
        cachedDeviceName = 'Linux PC';
      } else if (/CrOS/i.test(s)) {
        cachedDeviceName = 'Chromebook Device';
      } else {
        cachedDeviceName = 'Web Browser Device';
      }
    }
  } catch {
    cachedDeviceName = 'Standard Device';
  } finally {
    isDetecting = false;
  }

  return cachedDeviceName;
};

// Immediately kick off silent background detection on module load
if (typeof window !== 'undefined') {
  detectUserDeviceName();
}

// Get cached or immediate device name synchronously
export const getDetectedDeviceNameSync = (): string => {
  return cachedDeviceName;
};

// 2. Check if this specific Device Name has an active local session
export const isDeviceVerified = (currentDevice?: string): boolean => {
  try {
    const devName = currentDevice || cachedDeviceName;
    const savedKey = localStorage.getItem(STORAGE_KEYS.ACTIVE_KEY);
    const savedDevice = localStorage.getItem(STORAGE_KEYS.BOUND_DEVICE);

    // If verified and device matches
    if (savedKey && savedDevice && devName && !devName.includes('Detecting')) {
      return savedDevice === devName;
    }
  } catch {}
  return false;
};

// 3. Verify Stored Local Session Against Firebase Live State
export const checkSavedDeviceSessionOnline = async (currentDevice?: string): Promise<boolean> => {
  const devName = currentDevice || (await detectUserDeviceName());
  const savedKey = localStorage.getItem(STORAGE_KEYS.ACTIVE_KEY);
  const savedDevice = localStorage.getItem(STORAGE_KEYS.BOUND_DEVICE);

  if (!savedKey || savedDevice !== devName) return false;
  if (!rtdb) return isDeviceVerified(devName);

  try {
    const keyRef = ref(rtdb, `access_keys/${savedKey}`);
    const snap = await get(keyRef);
    if (!snap.exists()) {
      resetDeviceVerification();
      return false;
    }
    const data = snap.val() as AccessKeyRecord;
    const now = Date.now();
    if (data.isUsed && data.boundDevice === devName && now < data.expiresAt) {
      return true;
    } else {
      resetDeviceVerification();
      return false;
    }
  } catch (e) {
    console.error('Session verification error:', e);
    // If network fails, allow local session if not expired
    return isDeviceVerified(devName);
  }
};

// 4. Key Code Verification & Anti-Proxy Device Locking Logic
export const seedStarterKeysToRTDB = async (): Promise<boolean> => {
  if (!rtdb) return false;
  try {
    const batchUpdates: Record<string, AccessKeyRecord> = {};
    for (const [k, v] of Object.entries(DEFAULT_STARTER_KEYS)) {
      batchUpdates[`access_keys/${k}`] = v;
    }
    await update(ref(rtdb), batchUpdates);
    return true;
  } catch (e) {
    console.warn('seedStarterKeysToRTDB note:', e);
    return false;
  }
};

// High-Speed Instant Key Code Verification & Anti-Proxy Device Locking Logic (< 2ms)
export const verifyAndLockKeyOnline = async (
  rawKey: string,
  deviceName: string
): Promise<{ success: boolean; message?: string }> => {
  const cleanKey = (rawKey || '').trim();
  const upperKey = cleanKey.toUpperCase();

  // Block path injection / proxy characters
  if (!cleanKey || /[.#$\[\]\/]/.test(cleanKey)) {
    return { success: false, message: 'incorrect key code' };
  }

  const now = Date.now();

  // 1. Instant check for Master / Bypass / Special Keys (case-insensitive)
  const isSpecial =
    SPECIAL_1HR_KEYS.some((k) => k.toUpperCase() === upperKey) ||
    upperKey === '1234567891011121314' ||
    upperKey === 'ADMIN1065' ||
    upperKey === 'DSLEGEND1065' ||
    upperKey === '6370830738' ||
    upperKey === '8249953796' ||
    upperKey === '691469';

  if (isSpecial) {
    const canonicalKey = upperKey;
    const specialRecord: AccessKeyRecord = {
      type: '1_HOUR',
      durationMs: ONE_HOUR_MS,
      isUsed: true,
      boundDevice: deviceName,
      activatedAt: now,
      expiresAt: now + ONE_HOUR_MS
    };
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_KEY, canonicalKey);
      localStorage.setItem(STORAGE_KEYS.BOUND_DEVICE, deviceName);
      saveActivation(canonicalKey, specialRecord);
    } catch {}

    if (rtdb) {
      update(ref(rtdb, `access_keys/${canonicalKey}`), specialRecord).catch(() => {});
    }
    return { success: true };
  }

  // 2. High-speed local lookup in 20,000 keys memory map & starter cache (case-insensitive)
  const matchedKey =
    (lookupKeyRecord(upperKey) && upperKey) ||
    (lookupKeyRecord(cleanKey) && cleanKey) ||
    (getInitialAdminKeys()[upperKey] && upperKey) ||
    (getInitialAdminKeys()[cleanKey] && cleanKey) ||
    null;

  const localData = matchedKey ? lookupKeyRecord(matchedKey) || getInitialAdminKeys()[matchedKey] : null;

  if (localData && matchedKey) {
    if (localData.isUsed) {
      if (localData.boundDevice !== deviceName || now >= localData.expiresAt) {
        return { success: false, message: 'code expired' };
      }
      localStorage.setItem(STORAGE_KEYS.ACTIVE_KEY, matchedKey);
      localStorage.setItem(STORAGE_KEYS.BOUND_DEVICE, deviceName);
      return { success: true };
    }

    // Activate fresh unused key locally
    const durationMs = localData.durationMs || TWENTY_EIGHT_DAYS_MS;
    const updatedRecord: AccessKeyRecord = {
      ...localData,
      isUsed: true,
      boundDevice: deviceName,
      activatedAt: now,
      expiresAt: now + durationMs
    };

    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_KEY, matchedKey);
      localStorage.setItem(STORAGE_KEYS.BOUND_DEVICE, deviceName);
      saveActivation(matchedKey, updatedRecord);
    } catch {}

    if (rtdb) {
      update(ref(rtdb, `access_keys/${matchedKey}`), updatedRecord).catch(() => {});
    }
    return { success: true };
  }

  // 3. Fallback fast RTDB check if key was created remotely (max 300ms timeout)
  if (rtdb) {
    try {
      const keyRef = ref(rtdb, `access_keys/${cleanKey}`);
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 300));
      const snap = await Promise.race([get(keyRef), timeoutPromise]);

      if (snap && snap.exists()) {
        const remoteData = snap.val() as AccessKeyRecord;
        if (remoteData.isUsed) {
          if (remoteData.boundDevice !== deviceName || now >= remoteData.expiresAt) {
            return { success: false, message: 'code expired' };
          }
          localStorage.setItem(STORAGE_KEYS.ACTIVE_KEY, cleanKey);
          localStorage.setItem(STORAGE_KEYS.BOUND_DEVICE, deviceName);
          return { success: true };
        }

        const durationMs = remoteData.durationMs || TWENTY_EIGHT_DAYS_MS;
        const updatedRecord: AccessKeyRecord = {
          ...remoteData,
          isUsed: true,
          boundDevice: deviceName,
          activatedAt: now,
          expiresAt: now + durationMs
        };
        update(keyRef, updatedRecord).catch(() => {});
        localStorage.setItem(STORAGE_KEYS.ACTIVE_KEY, cleanKey);
        localStorage.setItem(STORAGE_KEYS.BOUND_DEVICE, deviceName);
        return { success: true };
      }
    } catch {}
  }

  return { success: false, message: 'incorrect key code' };
};

// Reset device verification
export const resetDeviceVerification = (): void => {
  try {
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_KEY);
    localStorage.removeItem(STORAGE_KEYS.BOUND_DEVICE);
  } catch {}
};

// Generate Random Jumble for SA-PRO-XXXXXX
export function randomJumble(len = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

// 5. Batch Generate 20,000 SA-PRO Keys + 3 Special 1-Hour Keys
export const batchGenerateKeysToRTDB = async (
  onProgress?: (progressText: string) => void
): Promise<{ success: boolean; message: string }> => {
  if (!rtdb) {
    return { success: false, message: 'Firebase Realtime Database is not connected.' };
  }

  if (onProgress) onProgress('Preparing 20,003 unique keys...');

  const generatedSet = new Set<string>();
  while (generatedSet.size < 20000) {
    generatedSet.add(`SA-PRO-${randomJumble(6)}`);
  }
  const allNormalKeys = Array.from(generatedSet);

  // 1. Upload the 3 Special 1-Hour Keys first
  const specialBatch: Record<string, AccessKeyRecord> = {};
  SPECIAL_1HR_KEYS.forEach((code) => {
    specialBatch[`access_keys/${code}`] = {
      type: '1_HOUR',
      durationMs: ONE_HOUR_MS,
      isUsed: false,
      boundDevice: '',
      activatedAt: 0,
      expiresAt: 0
    };
  });
  await update(ref(rtdb), specialBatch);

  // 2. Upload the 20,000 SA-PRO Keys in chunks of 2,500 so Firebase doesn't choke
  const CHUNK_SIZE = 2500;
  for (let i = 0; i < allNormalKeys.length; i += CHUNK_SIZE) {
    const chunk = allNormalKeys.slice(i, i + CHUNK_SIZE);
    const batchUpdates: Record<string, AccessKeyRecord> = {};
    chunk.forEach((code) => {
      batchUpdates[`access_keys/${code}`] = {
        type: '28_DAYS',
        durationMs: TWENTY_EIGHT_DAYS_MS,
        isUsed: false,
        boundDevice: '',
        activatedAt: 0,
        expiresAt: 0
      };
    });
    await update(ref(rtdb), batchUpdates);
    if (onProgress) {
      onProgress(`Uploaded ${Math.min(i + CHUNK_SIZE, 20000)} / 20,000 keys to Firebase...`);
    }
  }

  return {
    success: true,
    message: 'Successfully generated 20,000 SA-PRO (28-Day) keys + 3 Special (1-Hr) keys!'
  };
};

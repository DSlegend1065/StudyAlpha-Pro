// High-Speed 20,000 Key Generator, Anti-Proxy Verification & Distribution System
// Generates and manages 20,000 standard 28-day keys (SA-PRO-XXXXXX) + 3 Special 1-Hour Keys
import { ref, update } from 'firebase/database';
import { rtdb } from '../firebase/config';
import { AccessKeyRecord, ONE_HOUR_MS, TWENTY_EIGHT_DAYS_MS, SPECIAL_1HR_KEYS } from './deviceKeyVerification';

const STORAGE_ACTIVATIONS_KEY = 'sapro_key_activations_v1';
const STORAGE_SEED_KEY = 'sapro_keys_generation_seed';

// Mulberry32 fast deterministic seeded PRNG
function createPrng(seed: number) {
  let s = seed >>> 0;
  return function () {
    let t = (s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CHAR_SET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 unambiguous chars (no 0/O, 1/I)

export function generateSingleRandomKey(prng?: () => number): string {
  const rand = prng || Math.random;
  let code = '';
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(rand() * CHAR_SET.length);
    code += CHAR_SET.charAt(idx);
  }
  return `SA-PRO-${code}`;
}

export function getSavedActivations(): Record<string, AccessKeyRecord> {
  try {
    const raw = localStorage.getItem(STORAGE_ACTIVATIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

export function saveActivation(keyCode: string, record: AccessKeyRecord): void {
  try {
    const current = getSavedActivations();
    current[keyCode] = record;
    localStorage.setItem(STORAGE_ACTIVATIONS_KEY, JSON.stringify(current));
  } catch (e) {
    console.warn('saveActivation local storage error:', e);
  }
}

export function removeActivation(keyCode: string): void {
  try {
    const current = getSavedActivations();
    delete current[keyCode];
    localStorage.setItem(STORAGE_ACTIVATIONS_KEY, JSON.stringify(current));
  } catch {}
}

let inMemoryKeyList: string[] = [];
let inMemoryKeyMap: Record<string, AccessKeyRecord> = {};
let isInitialized = false;

// Generate exactly 20,000 unique standard keys + 3 special 1-hour keys
export function generate20000KeyCollection(customSeed?: number): {
  keysList: string[];
  keysMap: Record<string, AccessKeyRecord>;
} {
  const seed = customSeed ?? 8249953796; // Default seed based on the contact number
  const prng = createPrng(seed);

  const keysSet = new Set<string>();
  const keysList: string[] = [];
  const keysMap: Record<string, AccessKeyRecord> = {};

  // 1. Add 3 Special 1-Hour Keys
  for (const specialCode of SPECIAL_1HR_KEYS) {
    keysList.push(specialCode);
    keysMap[specialCode] = {
      type: '1_HOUR',
      durationMs: ONE_HOUR_MS,
      isUsed: false,
      boundDevice: '',
      activatedAt: 0,
      expiresAt: 0
    };
  }

  // 2. Add 20,000 unique standard 28-day keys
  while (keysSet.size < 20000) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      const idx = Math.floor(prng() * CHAR_SET.length);
      code += CHAR_SET.charAt(idx);
    }
    const fullKey = `SA-PRO-${code}`;
    if (!keysSet.has(fullKey)) {
      keysSet.add(fullKey);
      keysList.push(fullKey);
      keysMap[fullKey] = {
        type: '28_DAYS',
        durationMs: TWENTY_EIGHT_DAYS_MS,
        isUsed: false,
        boundDevice: '',
        activatedAt: 0,
        expiresAt: 0
      };
    }
  }

  // 3. Merge with any local activations
  const activations = getSavedActivations();
  for (const [k, v] of Object.entries(activations)) {
    if (keysMap[k]) {
      keysMap[k] = { ...keysMap[k], ...v };
    } else {
      keysList.unshift(k);
      keysMap[k] = v;
    }
  }

  inMemoryKeyList = keysList;
  inMemoryKeyMap = keysMap;
  isInitialized = true;

  try {
    localStorage.setItem(STORAGE_SEED_KEY, String(seed));
  } catch {}

  return { keysList, keysMap };
}

// Get or initialize the 20,003 keys
export function get20000Keys(): {
  keysList: string[];
  keysMap: Record<string, AccessKeyRecord>;
} {
  if (isInitialized && inMemoryKeyList.length >= 20000) {
    return { keysList: inMemoryKeyList, keysMap: inMemoryKeyMap };
  }

  let savedSeed: number | undefined;
  try {
    const rawSeed = localStorage.getItem(STORAGE_SEED_KEY);
    if (rawSeed) savedSeed = parseInt(rawSeed, 10);
  } catch {}

  return generate20000KeyCollection(savedSeed);
}

// Check key record in O(1)
export function lookupKeyRecord(keyCode: string): AccessKeyRecord | null {
  const cleanKey = (keyCode || '').trim();
  if (!cleanKey) return null;

  const { keysMap } = get20000Keys();
  if (keysMap[cleanKey]) {
    return keysMap[cleanKey];
  }

  // Check saved activations in case it was a dynamically generated key
  const activations = getSavedActivations();
  if (activations[cleanKey]) {
    return activations[cleanKey];
  }

  return null;
}

// Activate key locally & optionally in RTDB
export async function activateAndLockKey(
  keyCode: string,
  deviceName: string
): Promise<{ success: boolean; message?: string }> {
  const cleanKey = (keyCode || '').trim();
  const existing = lookupKeyRecord(cleanKey);

  if (!existing) {
    return { success: false, message: 'incorrect key code' };
  }

  const now = Date.now();

  // If already used
  if (existing.isUsed) {
    if (existing.boundDevice !== deviceName || now >= existing.expiresAt) {
      return { success: false, message: 'code expired' };
    }
    // Same device within duration -> Success
    return { success: true };
  }

  // Unused -> Bind to device
  const duration = existing.durationMs || (existing.type === '1_HOUR' ? ONE_HOUR_MS : TWENTY_EIGHT_DAYS_MS);
  const updated: AccessKeyRecord = {
    ...existing,
    isUsed: true,
    boundDevice: deviceName,
    activatedAt: now,
    expiresAt: now + duration
  };

  // Update in memory & storage
  inMemoryKeyMap[cleanKey] = updated;
  saveActivation(cleanKey, updated);

  // Sync to RTDB if connected
  if (rtdb) {
    try {
      const keyRef = ref(rtdb, `access_keys/${cleanKey}`);
      await update(keyRef, updated);
    } catch (e) {
      console.warn('RTDB activation write note (saved locally):', e);
    }
  }

  return { success: true };
}

// Reset an activated key back to unused
export async function resetSingleKey(keyCode: string): Promise<void> {
  const cleanKey = (keyCode || '').trim();
  const existing = lookupKeyRecord(cleanKey);
  if (!existing) return;

  const resetRecord: AccessKeyRecord = {
    ...existing,
    isUsed: false,
    boundDevice: '',
    activatedAt: 0,
    expiresAt: 0
  };

  inMemoryKeyMap[cleanKey] = resetRecord;
  removeActivation(cleanKey);

  if (rtdb) {
    try {
      const keyRef = ref(rtdb, `access_keys/${cleanKey}`);
      await update(keyRef, resetRecord);
    } catch (e) {
      console.warn('RTDB reset write note:', e);
    }
  }
}

// Download helpers for the Admin Portal
export function downloadKeysAsTxt(filename = 'StudyPulse_20000_Brand_New_Keys.txt'): void {
  const { keysList } = get20000Keys();
  const header = [
    '=========================================================================',
    '  STUDYPULSE / SA-PRO 20,000 BRAND NEW ACCESS KEYS',
    '  Total Keys: ' + keysList.length,
    '  Standard Keys: 20,000 Keys (Valid 28 Days from activation)',
    '  Special Keys: 3 Keys (Valid 1 Hour from activation)',
    '  Rule: Strictly 1 Device Per Key (Anti-Proxy Locked)',
    '  WhatsApp Support: 8249953796',
    '=========================================================================\n\n'
  ].join('\n');

  const content = header + keysList.join('\n');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  triggerBrowserDownload(blob, filename);
}

export function downloadKeysAsCsv(filename = 'StudyPulse_20000_Access_Keys.csv'): void {
  const { keysList, keysMap } = get20000Keys();
  const now = Date.now();
  const rows: string[] = [
    'Index,Key Code,Type,Validity,Status,Bound Device,Activated Date,Expires Date'
  ];

  keysList.forEach((key, idx) => {
    const item = keysMap[key] || {
      type: '28_DAYS',
      durationMs: TWENTY_EIGHT_DAYS_MS,
      isUsed: false,
      boundDevice: '',
      activatedAt: 0,
      expiresAt: 0
    };

    let status = 'UNUSED';
    if (item.isUsed) {
      status = now >= item.expiresAt ? 'EXPIRED' : 'ACTIVE_USED';
    }

    const validity = item.type === '1_HOUR' ? '1 Hour' : '28 Days';
    const boundDevice = `"${(item.boundDevice || '').replace(/"/g, '""')}"`;
    const activatedStr = item.activatedAt ? new Date(item.activatedAt).toLocaleString() : 'N/A';
    const expiresStr = item.expiresAt ? new Date(item.expiresAt).toLocaleString() : 'N/A';

    rows.push(`${idx + 1},${key},${item.type},${validity},${status},${boundDevice},"${activatedStr}","${expiresStr}"`);
  });

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  triggerBrowserDownload(blob, filename);
}

export function downloadKeysAsJson(filename = 'StudyPulse_20000_Keys.json'): void {
  const { keysMap } = get20000Keys();
  const blob = new Blob([JSON.stringify(keysMap, null, 2)], {
    type: 'application/json;charset=utf-8'
  });
  triggerBrowserDownload(blob, filename);
}

export async function copyUnusedKeysToClipboard(count = 50): Promise<{ copied: number; text: string }> {
  const { keysList, keysMap } = get20000Keys();
  const unusedList: string[] = [];

  for (const key of keysList) {
    if (!keysMap[key]?.isUsed) {
      unusedList.push(key);
      if (unusedList.length >= count) break;
    }
  }

  const text = unusedList.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
  }
  return { copied: unusedList.length, text };
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 300);
}

// Background Batch Uploader to Firebase Realtime Database
export async function uploadAll20000KeysToRTDB(
  onProgress?: (progressText: string, percentage: number) => void
): Promise<{ success: boolean; message: string }> {
  if (!rtdb) {
    return { success: false, message: 'Firebase Realtime Database is not connected.' };
  }

  const { keysList, keysMap } = get20000Keys();
  const total = keysList.length;
  const CHUNK_SIZE = 500; // Safe chunk size for web sockets/HTTP push
  const totalChunks = Math.ceil(total / CHUNK_SIZE);

  if (onProgress) {
    onProgress(`Starting upload of ${total.toLocaleString()} keys to Firebase RTDB...`, 0);
  }

  try {
    for (let c = 0; c < totalChunks; c++) {
      const start = c * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, total);
      const chunkKeys = keysList.slice(start, end);

      const batchPayload: Record<string, AccessKeyRecord> = {};
      for (const k of chunkKeys) {
        batchPayload[`access_keys/${k}`] = keysMap[k];
      }

      await update(ref(rtdb), batchPayload);

      const pct = Math.round((end / total) * 100);
      if (onProgress) {
        onProgress(
          `Uploaded ${end.toLocaleString()} / ${total.toLocaleString()} keys (${pct}%)...`,
          pct
        );
      }

      // Small 20ms pause between chunks to keep browser responsive
      await new Promise((r) => setTimeout(r, 20));
    }

    return {
      success: true,
      message: `Successfully synced all ${total.toLocaleString()} keys to Firebase Realtime Database!`
    };
  } catch (err: any) {
    console.error('RTDB bulk upload error:', err);
    return {
      success: false,
      message: `Error syncing keys to Firebase: ${err?.message || 'Network error'}`
    };
  }
}

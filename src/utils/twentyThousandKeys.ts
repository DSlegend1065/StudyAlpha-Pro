import { db } from '../firebase/config';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc
} from 'firebase/firestore';

export interface KeyRecordData {
  key: string;
  type: '1_HOUR' | '28_DAYS' | '3_HOURS' | 'LIFETIME';
  durationHours: number;
  durationDays: number;
  isUsed: boolean;
  boundDevice: string;
  boundDeviceId?: string;
  boundDeviceIds?: string[];
  boundDevices?: string[];
  maxDevices?: number;
  unlocksAll?: boolean;
  activatedAt: number;
  expiresAt: number;
}

export const LIFETIME_EXPIRES_AT = Date.UTC(2099, 11, 31, 23, 59, 59);

export interface LifetimeMultiDeviceKeyConfig {
  key: string;
  maxDevices: number;
  unlocksAll: boolean;
  scopeLabel: string;
}

export const LIFETIME_MULTI_DEVICE_KEYS: Record<string, LifetimeMultiDeviceKeyConfig> = {
  DINU: {
    key: 'dinu',
    maxDevices: 5,
    unlocksAll: true,
    scopeLabel: 'Exclusive Content, Aarambh Batch & MPS Works'
  }
};

export function getLifetimeMultiDeviceKeyConfig(
  rawKey?: string | null
): LifetimeMultiDeviceKeyConfig | null {
  if (!rawKey) return null;
  const upper = rawKey.trim().toUpperCase();
  return LIFETIME_MULTI_DEVICE_KEYS[upper] || null;
}

const KEY_COUNT = 20000;
const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LOCAL_ACTIVATIONS_STORAGE_KEY = 'sapro_key_activations_v1';
const KEY_BATCH_SALT_STORAGE_KEY = 'sapro_key_batch_salt_v1';

// Deterministic PRNG (Mulberry32) so all 20,000 keys are identical across every session/device
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedKeysList: KeyRecordData[] | null = null;
let cachedKeysMap: Record<string, KeyRecordData> | null = null;
let firestoreUnsubscribe: (() => void) | null = null;
const keyUpdateListeners = new Set<(map: Record<string, KeyRecordData>) => void>();

export function toFirestoreKeyDocId(rawKey: string): string {
  return rawKey
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .slice(0, 120);
}

export function getKeyBatchSalt(): number {
  try {
    const raw = localStorage.getItem(KEY_BATCH_SALT_STORAGE_KEY);
    if (raw) {
      const parsed = parseInt(raw, 10);
      if (!isNaN(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return 0;
}

function getLocalActivations(): Record<string, Partial<KeyRecordData>> {
  try {
    const raw = localStorage.getItem(LOCAL_ACTIVATIONS_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) || {};
    }
  } catch {
    // ignore
  }
  return {};
}

export function getSyncedLocalActivation(rawKey: string): Partial<KeyRecordData> | null {
  const clean = rawKey.trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  const upper = clean.toUpperCase();
  if (cachedKeysMap) {
    const cachedRec = cachedKeysMap[clean] || cachedKeysMap[lower] || cachedKeysMap[upper];
    if (cachedRec) return cachedRec;
  }
  const activations = getLocalActivations();
  return activations[clean] || activations[lower] || activations[upper] || null;
}

function saveLocalActivation(key: string, data: Partial<KeyRecordData>) {
  try {
    const current = getLocalActivations();
    current[key] = { ...(current[key] || {}), ...data };
    localStorage.setItem(LOCAL_ACTIVATIONS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

/**
 * Generates and returns the deterministic 20,000 SA-PRO-* keys + special lifetime & 1-hour keys,
 * hydrated with local and Cloud Firestore activation status.
 */
export function generate20000KeyCollection(): {
  list: KeyRecordData[];
  map: Record<string, KeyRecordData>;
} {
  const activations = getLocalActivations();

  if (cachedKeysList && cachedKeysMap) {
    // Refresh activation states in place
    for (const item of cachedKeysList) {
      const act =
        activations[item.key] ||
        activations[item.key.toLowerCase()] ||
        activations[item.key.toUpperCase()];
      if (act) {
        item.isUsed = Boolean(act.isUsed);
        item.boundDevice = act.boundDevice ?? item.boundDevice;
        item.boundDeviceId = act.boundDeviceId ?? item.boundDeviceId;
        if (Array.isArray(act.boundDeviceIds)) {
          item.boundDeviceIds = act.boundDeviceIds;
        }
        if (Array.isArray(act.boundDevices)) {
          item.boundDevices = act.boundDevices;
        }
        item.activatedAt = act.activatedAt ?? item.activatedAt;
        item.expiresAt = act.expiresAt ?? item.expiresAt;
      }
    }
    return { list: cachedKeysList, map: cachedKeysMap };
  }

  const salt = getKeyBatchSalt();
  const rand = mulberry32(20251065 + salt);
  const list: KeyRecordData[] = [];
  const map: Record<string, KeyRecordData> = {};

  // 0. Add Lifetime Multi-Device VIP Keys (e.g. 'dinu' — 5 devices max, unlocks Exclusive + Aarambh + MPS Works)
  for (const cfg of Object.values(LIFETIME_MULTI_DEVICE_KEYS)) {
    const act =
      activations[cfg.key] ||
      activations[cfg.key.toLowerCase()] ||
      activations[cfg.key.toUpperCase()];
    const boundDeviceIds = Array.isArray(act?.boundDeviceIds) ? act!.boundDeviceIds : [];
    const boundDevices = Array.isArray(act?.boundDevices) ? act!.boundDevices : [];
    const record: KeyRecordData = {
      key: cfg.key,
      type: 'LIFETIME',
      durationHours: 0,
      durationDays: 0,
      maxDevices: cfg.maxDevices,
      unlocksAll: cfg.unlocksAll,
      isUsed: Boolean(act?.isUsed || boundDeviceIds.length > 0),
      boundDevice: act?.boundDevice || '',
      boundDeviceId: act?.boundDeviceId || boundDeviceIds[0] || '',
      boundDeviceIds,
      boundDevices,
      activatedAt: act?.activatedAt || 0,
      expiresAt: act?.expiresAt || (boundDeviceIds.length > 0 ? LIFETIME_EXPIRES_AT : 0)
    };
    list.push(record);
    map[cfg.key] = record;
  }

  // 1. Add the 3 Special 1-Hour Keys first
  const special1HrKeys = ['DSlegend1065', 'ADMIN1065', '6370830738'];
  for (const k of special1HrKeys) {
    const act = activations[k] || activations[k.toUpperCase()];
    const record: KeyRecordData = {
      key: k,
      type: '1_HOUR',
      durationHours: 1,
      durationDays: 0.04,
      isUsed: Boolean(act?.isUsed),
      boundDevice: act?.boundDevice || '',
      boundDeviceId: act?.boundDeviceId || '',
      activatedAt: act?.activatedAt || 0,
      expiresAt: act?.expiresAt || 0
    };
    list.push(record);
    map[k] = record;
    map[k.toUpperCase()] = record;
  }

  // 2. Generate 20,000 Unique 28-Day Keys
  const usedSet = new Set<string>([
    ...special1HrKeys.map((k) => k.toUpperCase()),
    ...Object.keys(LIFETIME_MULTI_DEVICE_KEYS)
  ]);
  let generatedCount = 0;

  while (generatedCount < KEY_COUNT) {
    let seg1 = '';
    let seg2 = '';
    for (let j = 0; j < 4; j++) {
      seg1 += CHARSET[Math.floor(rand() * CHARSET.length)];
      seg2 += CHARSET[Math.floor(rand() * CHARSET.length)];
    }
    const keyCode = `SA-PRO-${seg1}-${seg2}`;
    if (usedSet.has(keyCode)) continue;
    usedSet.add(keyCode);

    const act = activations[keyCode];
    const record: KeyRecordData = {
      key: keyCode,
      type: '28_DAYS',
      durationHours: 672,
      durationDays: 28,
      isUsed: Boolean(act?.isUsed),
      boundDevice: act?.boundDevice || '',
      boundDeviceId: act?.boundDeviceId || '',
      activatedAt: act?.activatedAt || 0,
      expiresAt: act?.expiresAt || 0
    };

    list.push(record);
    map[keyCode] = record;
    generatedCount++;
  }

  cachedKeysList = list;
  cachedKeysMap = map;

  return { list, map };
}

/**
 * Starts a real-time Firestore listener on `accessKeys` so every device and the Admin Panel
 * immediately sees when any keycode is locked to a device or reset by Admin.
 */
export function ensureFirestoreKeySyncStarted(): void {
  if (firestoreUnsubscribe || typeof window === 'undefined') return;

  try {
    firestoreUnsubscribe = onSnapshot(
      collection(db, 'accessKeys'),
      (snap) => {
        const currentActivations = getLocalActivations();
        let changed = false;

        snap.docChanges().forEach((change) => {
          const data = change.doc.data() as Partial<KeyRecordData> & { key?: string };
          const rawKey = data?.key || change.doc.id;
          const lowerKey = rawKey.toLowerCase();
          const upperKey = rawKey.toUpperCase();
          const targetRec =
            cachedKeysMap?.[rawKey] || cachedKeysMap?.[lowerKey] || cachedKeysMap?.[upperKey];

          if (change.type === 'removed') {
            if (targetRec) {
              targetRec.isUsed = false;
              targetRec.boundDevice = '';
              targetRec.boundDeviceId = '';
              targetRec.boundDeviceIds = [];
              targetRec.boundDevices = [];
              targetRec.activatedAt = 0;
              targetRec.expiresAt = 0;
            }
            delete currentActivations[rawKey];
            delete currentActivations[lowerKey];
            delete currentActivations[upperKey];
            changed = true;
          } else {
            const isUsed = Boolean(data.isUsed);
            const boundDevice = data.boundDevice || '';
            const boundDeviceId = data.boundDeviceId || '';
            const boundDeviceIds = Array.isArray(data.boundDeviceIds)
              ? data.boundDeviceIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
              : undefined;
            const boundDevices = Array.isArray(data.boundDevices)
              ? data.boundDevices.filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
              : undefined;
            const activatedAt = Number(data.activatedAt || 0);
            const expiresAt = Number(data.expiresAt || 0);

            if (targetRec) {
              targetRec.isUsed = isUsed;
              targetRec.boundDevice = boundDevice;
              targetRec.boundDeviceId = boundDeviceId;
              if (boundDeviceIds) targetRec.boundDeviceIds = boundDeviceIds;
              if (boundDevices) targetRec.boundDevices = boundDevices;
              if (typeof data.maxDevices === 'number') targetRec.maxDevices = data.maxDevices;
              if (typeof data.unlocksAll === 'boolean') targetRec.unlocksAll = data.unlocksAll;
              targetRec.activatedAt = activatedAt;
              targetRec.expiresAt = expiresAt;
            } else if (cachedKeysMap && rawKey) {
              const dynamicRec: KeyRecordData = {
                key: rawKey,
                type: data.type || '28_DAYS',
                durationHours: Number(data.durationHours || 672),
                durationDays: Number(data.durationDays || 28),
                maxDevices: typeof data.maxDevices === 'number' ? data.maxDevices : undefined,
                unlocksAll: typeof data.unlocksAll === 'boolean' ? data.unlocksAll : undefined,
                isUsed,
                boundDevice,
                boundDeviceId,
                boundDeviceIds,
                boundDevices,
                activatedAt,
                expiresAt
              };
              cachedKeysMap[rawKey] = dynamicRec;
              cachedKeysMap[upperKey] = dynamicRec;
              cachedKeysList?.push(dynamicRec);
            }

            currentActivations[rawKey] = {
              isUsed,
              boundDevice,
              boundDeviceId,
              ...(boundDeviceIds ? { boundDeviceIds } : {}),
              ...(boundDevices ? { boundDevices } : {}),
              activatedAt,
              expiresAt
            };
            if (targetRec) {
              currentActivations[targetRec.key] = currentActivations[rawKey];
            }
            changed = true;
          }
        });

        if (changed) {
          try {
            localStorage.setItem(LOCAL_ACTIVATIONS_STORAGE_KEY, JSON.stringify(currentActivations));
          } catch {}
        }

        if (cachedKeysMap) {
          keyUpdateListeners.forEach((cb) => {
            try {
              cb({ ...cachedKeysMap! });
            } catch {}
          });
        }
      },
      (err) => {
        console.debug('Firestore accessKeys listener note:', err?.message || err);
      }
    );
  } catch (err) {
    console.debug('Could not start Firestore accessKeys listener:', err);
  }
}

export function subscribeToCloudKeyUpdates(
  listener: (map: Record<string, KeyRecordData>) => void
): () => void {
  ensureFirestoreKeySyncStarted();
  keyUpdateListeners.add(listener);
  const { map } = generate20000KeyCollection();
  listener({ ...map });
  return () => {
    keyUpdateListeners.delete(listener);
  };
}

/**
 * Looks up a key in the 20,000-key collection (case-insensitive)
 */
export function lookupKeyRecord(rawKey: string): KeyRecordData | null {
  const { map } = generate20000KeyCollection();
  const clean = rawKey.trim();
  if (map[clean]) return map[clean];
  const lower = clean.toLowerCase();
  if (map[lower]) return map[lower];
  const upper = clean.toUpperCase();
  if (map[upper]) return map[upper];
  return null;
}

/**
 * Marks a key as activated locally and in memory cache, supporting both 1-device
 * and multi-device (e.g. 5-device lifetime) records.
 */
export function activateLocalKeyRecord(
  rawKey: string,
  deviceName: string,
  durationMs: number,
  boundDeviceId?: string,
  multiDevice?: {
    boundDeviceIds: string[];
    boundDevices: string[];
    maxDevices: number;
    unlocksAll?: boolean;
    fixedExpiresAt?: number;
  }
): KeyRecordData | null {
  const record = lookupKeyRecord(rawKey);
  const now = Date.now();
  const expiresAt = multiDevice?.fixedExpiresAt ?? now + durationMs;

  if (record) {
    record.isUsed = true;
    record.boundDevice = deviceName;
    if (boundDeviceId) {
      record.boundDeviceId = boundDeviceId;
    }
    if (multiDevice) {
      record.boundDeviceIds = multiDevice.boundDeviceIds;
      record.boundDevices = multiDevice.boundDevices;
      record.maxDevices = multiDevice.maxDevices;
      if (typeof multiDevice.unlocksAll === 'boolean') {
        record.unlocksAll = multiDevice.unlocksAll;
      }
    }
    record.activatedAt = record.activatedAt || now;
    record.expiresAt = expiresAt;
    saveLocalActivation(record.key, {
      isUsed: true,
      boundDevice: deviceName,
      boundDeviceId: boundDeviceId || record.boundDeviceId || '',
      ...(multiDevice
        ? {
            boundDeviceIds: multiDevice.boundDeviceIds,
            boundDevices: multiDevice.boundDevices
          }
        : {}),
      activatedAt: record.activatedAt,
      expiresAt
    });
    return record;
  }
  return null;
}

/**
 * Resets a key locally and in Cloud Firestore so it becomes UNUSED again.
 */
export function resetLocalKeyRecord(rawKey: string): KeyRecordData | null {
  const record = lookupKeyRecord(rawKey);
  const docId = toFirestoreKeyDocId(rawKey);

  // Also remove/reset in Cloud Firestore so all devices see it as unused
  deleteDoc(doc(db, 'accessKeys', docId)).catch(() => {
    setDoc(
      doc(db, 'accessKeys', docId),
      {
        key: record?.key || rawKey.trim().toUpperCase(),
        isUsed: false,
        boundDevice: '',
        boundDeviceId: '',
        boundDeviceIds: [],
        boundDevices: [],
        activatedAt: 0,
        expiresAt: 0
      },
      { merge: true }
    ).catch(() => {});
  });

  if (record) {
    record.isUsed = false;
    record.boundDevice = '';
    record.boundDeviceId = '';
    record.boundDeviceIds = [];
    record.boundDevices = [];
    record.activatedAt = 0;
    record.expiresAt = 0;
    saveLocalActivation(record.key, {
      isUsed: false,
      boundDevice: '',
      boundDeviceId: '',
      boundDeviceIds: [],
      boundDevices: [],
      activatedAt: 0,
      expiresAt: 0
    });
    return record;
  }
  return null;
}

/**
 * Regenerates a brand new batch of 20,000 keys and clears previous activations.
 */
export function regenerateNew20000KeyBatch(): {
  list: KeyRecordData[];
  map: Record<string, KeyRecordData>;
} {
  try {
    const nextSalt = getKeyBatchSalt() + 1;
    localStorage.setItem(KEY_BATCH_SALT_STORAGE_KEY, String(nextSalt));
    localStorage.removeItem(LOCAL_ACTIVATIONS_STORAGE_KEY);
  } catch {
    // ignore
  }
  cachedKeysList = null;
  cachedKeysMap = null;
  return generate20000KeyCollection();
}

/**
 * Triggers a browser download of all 20,000+ keys in clean .TXT format
 */
export function downloadKeysAsTxt(): void {
  const { list } = generate20000KeyCollection();
  const lines: string[] = [
    '====================================================================',
    '        STUDY ALPHA PRO — MASTER 20,000 ACCESS KEYS LIST            ',
    '====================================================================',
    'Policy: 1 Key = 1 Device Only (Cloud Firestore Anti-Proxy Locked)   ',
    'Validity: 28 Days (672 Hours) from first activation on a device     ',
    'Special 1-Hour Keys: DSlegend1065 | ADMIN1065 | 6370830738          ',
    '====================================================================',
    ''
  ];

  list.forEach((item, index) => {
    const status = item.isUsed
      ? `[USED by ${item.boundDevice || 'Device'}]`
      : '[UNUSED - READY]';
    const typeLabel =
      item.type === 'LIFETIME'
        ? `LIFETIME (${item.maxDevices || 5} DEVICES)`
        : item.type === '1_HOUR'
        ? '1-HOUR'
        : '28-DAYS';
    lines.push(
      `${String(index + 1).padStart(5, '0')}. ${item.key.padEnd(20, ' ')} | ${typeLabel} | ${status}`
    );
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `StudyAlphaPro_20000_Keys_${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Triggers a browser download of all 20,000+ keys in .CSV format (for Excel / Google Sheets)
 */
export function downloadKeysAsCsv(): void {
  const { list } = generate20000KeyCollection();
  const header = 'Index,KeyCode,ValidityType,DurationHours,Status,BoundDevice,ActivatedAt,ExpiresAt\n';
  const rows = list.map((item, idx) => {
    const status = item.isUsed ? 'USED' : 'UNUSED';
    const actDate = item.activatedAt ? new Date(item.activatedAt).toISOString() : '';
    const expDate = item.expiresAt ? new Date(item.expiresAt).toISOString() : '';
    const safeDevice = (item.boundDevice || '').replace(/,/g, ' ');
    return `${idx + 1},${item.key},${item.type},${item.durationHours},${status},"${safeDevice}",${actDate},${expDate}`;
  });

  const blob = new Blob([header + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `StudyAlphaPro_20000_Keys_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Triggers a browser download of all 20,000+ keys in .JSON format
 */
export function downloadKeysAsJson(): void {
  const { list } = generate20000KeyCollection();
  const blob = new Blob([JSON.stringify(list, null, 2)], {
    type: 'application/json;charset=utf-8'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `StudyAlphaPro_20000_Keys_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Copies a batch of N unused keys to the clipboard for quick sharing on WhatsApp/Telegram
 */
export async function copyUnusedKeysToClipboard(count: number = 100): Promise<{
  copied: number;
  sample: string[];
}> {
  const { list } = generate20000KeyCollection();
  const unused = list
    .filter((k) => k.type === '28_DAYS' && !k.isUsed)
    .slice(0, count)
    .map((k) => k.key);

  await navigator.clipboard.writeText(unused.join('\n'));
  return { copied: unused.length, sample: unused.slice(0, 5) };
}

/**
 * Clears all locally cached key activations and resets in-memory 20,000+ key records to UNUSED
 * without touching any study materials or app content.
 */
export function clearAllLocalKeyActivations(): void {
  try {
    localStorage.removeItem(LOCAL_ACTIVATIONS_STORAGE_KEY);
  } catch {
    // ignore
  }

  if (cachedKeysList && cachedKeysMap) {
    for (const item of cachedKeysList) {
      item.isUsed = false;
      item.boundDevice = '';
      item.boundDeviceId = '';
      item.boundDeviceIds = [];
      item.boundDevices = [];
      item.activatedAt = 0;
      item.expiresAt = 0;
    }
    const snapshot = { ...cachedKeysMap };
    keyUpdateListeners.forEach((cb) => {
      try {
        cb(snapshot);
      } catch {}
    });
  }
}


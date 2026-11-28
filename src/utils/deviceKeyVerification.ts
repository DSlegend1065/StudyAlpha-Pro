import { db } from '../firebase/config';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  deleteDoc,
  runTransaction
} from 'firebase/firestore';
import { getOrCreateRecognizedDeviceId } from '../services/authAndDeviceService';
import {
  KeyRecordData,
  LIFETIME_EXPIRES_AT,
  getLifetimeMultiDeviceKeyConfig,
  generate20000KeyCollection,
  lookupKeyRecord,
  getSyncedLocalActivation,
  activateLocalKeyRecord,
  resetLocalKeyRecord,
  clearAllLocalKeyActivations,
  toFirestoreKeyDocId,
  ensureFirestoreKeySyncStarted
} from './twentyThousandKeys';

export type { KeyRecordData };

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

const LOCAL_VERIFICATION_STORAGE_KEY = 'sapro_device_key_verification_v1';
const EXCLUSIVE_UNLOCK_STORAGE_KEY = 'study_alpha_exclusive_unlocked_v2';
const CACHED_DEVICE_NAME_KEY = 'sapro_detected_device_name_v1';

export const SPECIAL_1HR_KEYS = ['DSlegend1065', 'ADMIN1065', '6370830738'];

export const ONE_HOUR_MS = 1 * 60 * 60 * 1000; // 1 hour
export const TWENTY_EIGHT_DAYS_MS = 28 * 24 * 60 * 60 * 1000; // 28 days (672 hours)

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
  } catch {
    // ignore
  }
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
  } catch {
    // ignore
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Android/i.test(ua)) return 'Android Smartphone';
  if (/iPhone/i.test(ua)) return 'Apple iPhone (iOS)';
  if (/iPad/i.test(ua)) return 'Apple iPad (iPadOS)';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Mac OS X/i.test(ua)) return 'Apple Mac';
  return 'Smart Device';
}

/**
 * Automatically recognizes and returns the exact user's device model, OS, and browser
 * using Client Hints (navigator.userAgentData) + User-Agent parsing.
 */
export async function detectUserDeviceName(): Promise<string> {
  try {
    const cached = sessionStorage.getItem(CACHED_DEVICE_NAME_KEY);
    if (cached) return cached;
  } catch {
    // ignore
  }

  let brandModel = '';
  let osName = '';
  let browserName = '';

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';

  // 1. Try modern User-Agent Client Hints API for exact Android/Windows/Mac hardware model
  try {
    const navAny = navigator as any;
    if (navAny?.userAgentData && typeof navAny.userAgentData.getHighEntropyValues === 'function') {
      const hints = await navAny.userAgentData.getHighEntropyValues([
        'model',
        'platform',
        'platformVersion',
        'brands'
      ]);
      if (hints?.model) {
        brandModel = String(hints.model).trim();
      }
      if (hints?.platform) {
        const plat = String(hints.platform).trim();
        if (plat === 'Windows' && hints.platformVersion) {
          const majorVer = parseInt(String(hints.platformVersion).split('.')[0] || '0', 10);
          osName = majorVer >= 13 ? 'Windows 11 PC' : 'Windows 10 PC';
        } else {
          osName = plat;
        }
      }
    }
  } catch {
    // Fallback to standard UA parsing
  }

  // 2. Parse OS and Device Model from User-Agent if needed
  if (!osName) {
    if (/Windows NT 10\.0/i.test(ua)) osName = 'Windows 10/11 PC';
    else if (/Windows NT/i.test(ua)) osName = 'Windows PC';
    else if (/Mac OS X/i.test(ua) && !/iPhone|iPad/i.test(ua)) osName = 'macOS';
    else if (/Android/i.test(ua)) {
      const androidVerMatch = ua.match(/Android\s([0-9.]+)/i);
      osName = androidVerMatch ? `Android ${androidVerMatch[1]}` : 'Android';
    } else if (/iPhone/i.test(ua)) osName = 'iPhone (iOS)';
    else if (/iPad/i.test(ua)) osName = 'iPad (iPadOS)';
    else if (/CrOS/i.test(ua)) osName = 'ChromeOS';
    else if (/Linux/i.test(ua)) osName = 'Linux PC';
    else osName = 'Smart Device';
  }

  if (!brandModel && /Android/i.test(ua)) {
    const modelMatch = ua.match(/Android\s[0-9.]+;\s*([^;)]+?)(?:\sBuild\/|\))/i);
    if (modelMatch && modelMatch[1]) {
      const rawModel = modelMatch[1].trim();
      if (rawModel && rawModel !== 'K' && rawModel.length >= 2) {
        brandModel = rawModel;
      }
    }
  }

  // 3. Parse Browser Name
  if (/Edg\//i.test(ua)) browserName = 'Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browserName = 'Opera';
  else if (/Brave/i.test(ua)) browserName = 'Brave';
  else if (/SamsungBrowser/i.test(ua)) browserName = 'Samsung Internet';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browserName = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browserName = 'Safari';
  else if (/Firefox\//i.test(ua)) browserName = 'Firefox';
  else browserName = 'Browser';

  const deviceCore = brandModel ? `${brandModel} - ${osName}` : osName;
  const finalDeviceName = browserName ? `${deviceCore} - ${browserName}` : deviceCore;

  try {
    sessionStorage.setItem(CACHED_DEVICE_NAME_KEY, finalDeviceName);
  } catch {
    // ignore
  }

  return finalDeviceName;
}

/**
 * Checks local storage AND live Firestore key state to see if the current device is verified
 * and its key hasn't expired or been bound to a different device.
 */
export function getLocalDeviceVerification(): LocalDeviceVerification | null {
  try {
    const raw = localStorage.getItem(LOCAL_VERIFICATION_STORAGE_KEY);
    if (!raw) return null;
    const data: LocalDeviceVerification = JSON.parse(raw);
    if (!data || !data.verified || !data.expiresAt) return null;

    const now = Date.now();
    if (data.durationType !== 'LIFETIME' && now >= data.expiresAt) {
      return null;
    }

    const currentDeviceId = getOrCreateRecognizedDeviceId();

    // Verify that if a deviceId was stored, it matches this exact hardware device ID
    if (data.deviceId && data.deviceId !== currentDeviceId) {
      clearLocalVerification();
      return null;
    }

    // Cross-check with O(1) locally synced Firestore activation cache
    if (data.keyUsed) {
      const liveRec = getSyncedLocalActivation(data.keyUsed);
      const multiConfig = getLifetimeMultiDeviceKeyConfig(data.keyUsed);
      if (multiConfig) {
        if (liveRec && liveRec.isUsed && Array.isArray(liveRec.boundDeviceIds) && liveRec.boundDeviceIds.length > 0) {
          if (!liveRec.boundDeviceIds.includes(currentDeviceId)) {
            // Admin reset or slot no longer contains this device
            clearLocalVerification();
            try {
              localStorage.removeItem(EXCLUSIVE_UNLOCK_STORAGE_KEY);
            } catch {}
            return null;
          }
        }
      } else if (
        liveRec &&
        liveRec.isUsed &&
        liveRec.boundDeviceId &&
        liveRec.boundDeviceId !== currentDeviceId
      ) {
        // Another device owns this 1-device key in Firestore; revoke local proxy copy immediately
        clearLocalVerification();
        return null;
      }
    }

    return data;
  } catch {
    return null;
  }
}

/**
 * Checks if there is an EXPIRED verification record stored on this device
 */
export function getExpiredLocalVerification(): LocalDeviceVerification | null {
  try {
    const raw = localStorage.getItem(LOCAL_VERIFICATION_STORAGE_KEY);
    if (!raw) return null;
    const data: LocalDeviceVerification = JSON.parse(raw);
    if (!data || !data.expiresAt) return null;
    if (Date.now() >= data.expiresAt) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export function isAdminDeviceClaimed(): boolean {
  try {
    const claimed = localStorage.getItem('study_alpha_admin_device_claimed_v1');
    return Boolean(claimed && claimed.trim().length > 0);
  } catch {
    return false;
  }
}

export function isDeviceVerified(): boolean {
  if (isAdminDeviceClaimed()) {
    return true;
  }
  return getLocalDeviceVerification() !== null;
}

export function saveLocalVerification(data: LocalDeviceVerification): void {
  try {
    const currentDeviceId = getOrCreateRecognizedDeviceId();
    localStorage.setItem(
      LOCAL_VERIFICATION_STORAGE_KEY,
      JSON.stringify({
        ...data,
        deviceId: data.deviceId || currentDeviceId
      })
    );
  } catch {
    // ignore
  }
}

export function clearLocalVerification(): void {
  try {
    localStorage.removeItem(LOCAL_VERIFICATION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Formats remaining milliseconds into a clean human-readable countdown string
 */
export function formatRemainingDuration(expiresAt: number): string {
  if (expiresAt >= LIFETIME_EXPIRES_AT - 86400000) {
    return 'Lifetime access';
  }
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'code expired';

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

  if (days > 0) {
    return `${days}d ${hours}h remaining`;
  }
  if (hours > 0) {
    return `${hours}h ${mins}m remaining`;
  }
  return `${mins}m remaining`;
}

/**
 * Verifies a keycode against Cloud Firestore (`accessKeys` collection) FIRST,
 * enforcing strict 1-Key-Per-Device Anti-Proxy protection across all devices.
 *
 * Rules:
 * - Each keycode can ONLY be activated on ONE unique device (`boundDeviceId`).
 * - Once activated on Device A, Firestore stores `isUsed: true` and `boundDeviceId: DeviceA_ID`.
 * - If Device B (or any proxy browser/device) enters the same keycode, Firestore check sees
 *   `remoteData.isUsed === true` and `remoteData.boundDeviceId !== DeviceB_ID` and immediately blocks it!
 */
export async function verifyAndLockKeyOnline(
  rawKey: string,
  deviceName: string
): Promise<{
  success: boolean;
  message?: string;
  verification?: LocalDeviceVerification;
}> {
  ensureFirestoreKeySyncStarted();
  const cleanKey = rawKey.trim();
  if (!cleanKey) {
    return { success: false, message: 'Please enter a valid access key.' };
  }

  const now = Date.now();
  const currentDeviceId = getOrCreateRecognizedDeviceId();
  const deviceBadge = getDeviceBadge(deviceName, currentDeviceId);

  // 0. Check Lifetime Multi-Device VIP Keys (e.g. 'dinu' -> max 5 devices, unlocks Exclusive + Aarambh + MPS Works for lifetime)
  const lifetimeMultiConfig = getLifetimeMultiDeviceKeyConfig(cleanKey);
  if (lifetimeMultiConfig) {
    const canonicalKey = lifetimeMultiConfig.key;
    const maxDevices = lifetimeMultiConfig.maxDevices;
    const docId = toFirestoreKeyDocId(canonicalKey);
    const keyDocRef = doc(db, 'accessKeys', docId);

    let finalDeviceIds: string[] = [];
    let finalDeviceBadges: string[] = [];
    let slotNumber = 1;
    let activatedAtTs = now;

    try {
      const txResult = await Promise.race([
        runTransaction(db, async (tx) => {
          const snap = await tx.get(keyDocRef);
          const existing = snap.exists()
            ? (snap.data() as Partial<KeyRecordData> & { key?: string })
            : null;

          const existingIds: string[] = Array.isArray(existing?.boundDeviceIds)
            ? existing!.boundDeviceIds.filter(
                (id): id is string => typeof id === 'string' && id.trim().length > 0
              )
            : existing?.boundDeviceId
            ? [existing.boundDeviceId]
            : [];

          const existingBadges: string[] = Array.isArray(existing?.boundDevices)
            ? existing!.boundDevices.filter(
                (b): b is string => typeof b === 'string' && b.trim().length > 0
              )
            : existing?.boundDevice && existingIds.length > 0
            ? [existing.boundDevice]
            : [];

          const existingIdx = existingIds.indexOf(currentDeviceId);
          if (existingIdx !== -1) {
            const nextBadges = [...existingBadges];
            if (existingIdx < nextBadges.length) {
              nextBadges[existingIdx] = deviceBadge;
            } else {
              nextBadges.push(deviceBadge);
            }
            const actTs = Number(existing?.activatedAt || now);
            const summary = `${existingIds.length}/${maxDevices} Devices (${nextBadges.join(', ')})`.slice(
              0,
              260
            );
            tx.set(
              keyDocRef,
              {
                key: canonicalKey,
                type: 'LIFETIME',
                durationHours: 0,
                durationDays: 0,
                maxDevices,
                unlocksAll: lifetimeMultiConfig.unlocksAll,
                isUsed: true,
                boundDevice: summary,
                boundDeviceId: existingIds[0] || currentDeviceId,
                boundDeviceIds: existingIds,
                boundDevices: nextBadges,
                activatedAt: actTs,
                expiresAt: LIFETIME_EXPIRES_AT,
                updatedAt: new Date(now).toISOString()
              },
              { merge: true }
            );
            return {
              allowed: true as const,
              deviceIds: existingIds,
              deviceBadges: nextBadges,
              slot: existingIdx + 1,
              activatedAt: actTs
            };
          }

          if (existingIds.length >= maxDevices) {
            return {
              allowed: false as const,
              deviceIds: existingIds,
              deviceBadges: existingBadges,
              slot: existingIds.length,
              activatedAt: Number(existing?.activatedAt || now)
            };
          }

          const nextIds = [...existingIds, currentDeviceId];
          const nextBadges = [...existingBadges, deviceBadge];
          const actTs = Number(existing?.activatedAt || now);
          const summary = `${nextIds.length}/${maxDevices} Devices (${nextBadges.join(', ')})`.slice(
            0,
            260
          );

          tx.set(
            keyDocRef,
            {
              key: canonicalKey,
              type: 'LIFETIME',
              durationHours: 0,
              durationDays: 0,
              maxDevices,
              unlocksAll: lifetimeMultiConfig.unlocksAll,
              isUsed: true,
              boundDevice: summary,
              boundDeviceId: nextIds[0] || currentDeviceId,
              boundDeviceIds: nextIds,
              boundDevices: nextBadges,
              activatedAt: actTs,
              expiresAt: LIFETIME_EXPIRES_AT,
              updatedAt: new Date(now).toISOString()
            },
            { merge: true }
          );

          return {
            allowed: true as const,
            deviceIds: nextIds,
            deviceBadges: nextBadges,
            slot: nextIds.length,
            activatedAt: actTs
          };
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500))
      ]);

      if (txResult) {
        if (!txResult.allowed) {
          const summary = `${txResult.deviceIds.length}/${maxDevices} Devices (${txResult.deviceBadges.join(', ')})`.slice(
            0,
            260
          );
          activateLocalKeyRecord(
            canonicalKey,
            summary,
            LIFETIME_EXPIRES_AT - now,
            txResult.deviceIds[0],
            {
              boundDeviceIds: txResult.deviceIds,
              boundDevices: txResult.deviceBadges,
              maxDevices,
              unlocksAll: true,
              fixedExpiresAt: LIFETIME_EXPIRES_AT
            }
          );
          return {
            success: false,
            message: `Device limit reached: Key "${canonicalKey}" can only be used on ${maxDevices} devices (${txResult.deviceIds.length}/${maxDevices} slots used).`
          };
        }
        finalDeviceIds = txResult.deviceIds;
        finalDeviceBadges = txResult.deviceBadges;
        slotNumber = txResult.slot;
        activatedAtTs = txResult.activatedAt;
      } else {
        throw new Error('Transaction timeout');
      }
    } catch {
      // Network fallback: enforce 5-device cap against synced local cache cleanly
      const synced = getSyncedLocalActivation(canonicalKey);
      const cachedIds = Array.isArray(synced?.boundDeviceIds)
        ? [...synced!.boundDeviceIds]
        : synced?.boundDeviceId
        ? [synced.boundDeviceId]
        : [];
      const cachedBadges = Array.isArray(synced?.boundDevices) ? [...synced!.boundDevices] : [];
      const existingIdx = cachedIds.indexOf(currentDeviceId);
      if (existingIdx === -1 && cachedIds.length >= maxDevices) {
        return {
          success: false,
          message: `Device limit reached: Key "${canonicalKey}" can only be used on ${maxDevices} devices (${cachedIds.length}/${maxDevices} slots used).`
        };
      }
      if (existingIdx !== -1) {
        finalDeviceIds = cachedIds;
        finalDeviceBadges = cachedBadges.length ? cachedBadges : [deviceBadge];
        slotNumber = existingIdx + 1;
      } else {
        finalDeviceIds = [...cachedIds, currentDeviceId];
        finalDeviceBadges = [...cachedBadges, deviceBadge];
        slotNumber = finalDeviceIds.length;
      }
      activatedAtTs = Number(synced?.activatedAt || now);
      const fallbackSummary = `${finalDeviceIds.length}/${maxDevices} Devices (${finalDeviceBadges.join(', ')})`.slice(
        0,
        260
      );
      setDoc(
        keyDocRef,
        {
          key: canonicalKey,
          type: 'LIFETIME',
          durationHours: 0,
          durationDays: 0,
          maxDevices,
          unlocksAll: lifetimeMultiConfig.unlocksAll,
          isUsed: true,
          boundDevice: fallbackSummary,
          boundDeviceId: finalDeviceIds[0] || currentDeviceId,
          boundDeviceIds: finalDeviceIds,
          boundDevices: finalDeviceBadges,
          activatedAt: activatedAtTs,
          expiresAt: LIFETIME_EXPIRES_AT,
          updatedAt: new Date(now).toISOString()
        },
        { merge: true }
      ).catch(() => {});
    }

    const summaryLabel = `${finalDeviceIds.length}/${maxDevices} Devices (${finalDeviceBadges.join(', ')})`.slice(
      0,
      260
    );

    activateLocalKeyRecord(
      canonicalKey,
      summaryLabel,
      LIFETIME_EXPIRES_AT - now,
      finalDeviceIds[0] || currentDeviceId,
      {
        boundDeviceIds: finalDeviceIds,
        boundDevices: finalDeviceBadges,
        maxDevices,
        unlocksAll: true,
        fixedExpiresAt: LIFETIME_EXPIRES_AT
      }
    );

    const verification: LocalDeviceVerification = {
      verified: true,
      keyUsed: canonicalKey,
      deviceName: deviceBadge,
      deviceId: currentDeviceId,
      activatedAt: activatedAtTs,
      expiresAt: LIFETIME_EXPIRES_AT,
      durationType: 'LIFETIME',
      unlocksAll: true
    };
    saveLocalVerification(verification);
    saveExclusiveLifetimeUnlock(canonicalKey, currentDeviceId);

    return {
      success: true,
      message: `Lifetime VIP Unlocked (Device ${slotNumber}/${maxDevices}) — Exclusive Content, Aarambh Batch & MPS Works unlocked forever!`,
      verification
    };
  }

  // 1. Identify whether the key is a Special 1-Hour Key or one of the 20,000 28-Day Keys
  const matchedSpecial1Hr = SPECIAL_1HR_KEYS.find(
    (k) => k.toLowerCase() === cleanKey.toLowerCase()
  );
  const localRecord = lookupKeyRecord(cleanKey);

  const canonicalKey = matchedSpecial1Hr || localRecord?.key || cleanKey.toUpperCase();
  const isSpecial1Hr = Boolean(matchedSpecial1Hr) || localRecord?.type === '1_HOUR';
  const durationType: '1_HOUR' | '28_DAYS' = isSpecial1Hr ? '1_HOUR' : '28_DAYS';
  const defaultDurationMs = isSpecial1Hr ? ONE_HOUR_MS : TWENTY_EIGHT_DAYS_MS;
  const docId = toFirestoreKeyDocId(canonicalKey);
  const keyDocRef = doc(db, 'accessKeys', docId);

  // 2. CLOUD-FIRST CHECK IN FIRESTORE (`accessKeys/{docId}`)
  let remoteData: (Partial<KeyRecordData> & { key?: string }) | null = null;
  try {
    const snap = await Promise.race([
      getDocFromServer(keyDocRef).catch(() => getDoc(keyDocRef)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800))
    ]);
    if (snap && snap.exists()) {
      remoteData = snap.data() as Partial<KeyRecordData> & { key?: string };
    }
  } catch (err) {
    console.warn('Firestore key lookup notice:', err);
  }

  // If the key is not in our 20,000 collection, not a 1-hour key, and not in Firestore, reject as invalid
  if (!matchedSpecial1Hr && !localRecord && !remoteData) {
    return {
      success: false,
      message: 'Invalid access key. Please check your key and try again.'
    };
  }

  // Also check if our live Firestore-synced local record already knows the key is used
  const effectiveUsedState =
    remoteData && typeof remoteData.isUsed === 'boolean'
      ? remoteData
      : localRecord && localRecord.isUsed
      ? localRecord
      : null;

  if (effectiveUsedState && effectiveUsedState.isUsed) {
    const expiresAt = Number(effectiveUsedState.expiresAt || 0);
    const boundDeviceId = effectiveUsedState.boundDeviceId || '';
    const boundDevice = effectiveUsedState.boundDevice || 'Another Device';

    // Sync cloud state into local cache immediately
    if (expiresAt > now) {
      activateLocalKeyRecord(canonicalKey, boundDevice, expiresAt - now, boundDeviceId);
    }

    // Check if the key has expired
    if (expiresAt > 0 && now >= expiresAt) {
      return {
        success: false,
        message: 'code expired'
      };
    }

    // STRICT 1-KEY-PER-DEVICE ANTI-PROXY CHECK:
    // Does this key belong to THIS exact hardware device ID?
    const isSameDevice = boundDeviceId
      ? boundDeviceId === currentDeviceId
      : boundDevice === deviceBadge || boundDevice === deviceName;

    if (!isSameDevice) {
      return {
        success: false,
        message: 'Anti-Proxy Block: This keycode has already been used on another device. Each keycode can only be used once!'
      };
    }

    // Same device re-verifying before expiration: restore its remaining session!
    const validExpiresAt = expiresAt > now ? expiresAt : now + defaultDurationMs;
    const verification: LocalDeviceVerification = {
      verified: true,
      keyUsed: canonicalKey,
      deviceName: deviceBadge,
      deviceId: currentDeviceId,
      activatedAt: Number(effectiveUsedState.activatedAt || now),
      expiresAt: validExpiresAt,
      durationType
    };
    saveLocalVerification(verification);
    return { success: true, verification };
  }

  // 3. FIRST-TIME ACTIVATION: Lock key to THIS device in Cloud Firestore (`accessKeys/{docId}`)
  const expiresAt = now + defaultDurationMs;
  const lockPayload: KeyRecordData & { updatedAt: string } = {
    key: canonicalKey,
    type: durationType,
    durationHours: isSpecial1Hr ? 1 : 672,
    durationDays: isSpecial1Hr ? 0.04 : 28,
    isUsed: true,
    boundDevice: deviceBadge,
    boundDeviceId: currentDeviceId,
    activatedAt: now,
    expiresAt,
    updatedAt: new Date(now).toISOString()
  };

  try {
    await Promise.race([
      setDoc(keyDocRef, lockPayload, { merge: true }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Firestore lock timeout')), 1800))
    ]);
  } catch (err) {
    console.warn('Firestore key lock write warning (cached locally, will sync):', err);
    // Queue non-blocking write in case of slow network
    setDoc(keyDocRef, lockPayload, { merge: true }).catch(() => {});
  }

  activateLocalKeyRecord(canonicalKey, deviceBadge, defaultDurationMs, currentDeviceId);

  const verification: LocalDeviceVerification = {
    verified: true,
    keyUsed: canonicalKey,
    deviceName: deviceBadge,
    deviceId: currentDeviceId,
    activatedAt: now,
    expiresAt,
    durationType
  };
  saveLocalVerification(verification);

  return { success: true, verification };
}

/**
 * Syncs all locally used/activated keys to Cloud Firestore (`accessKeys` collection)
 * and returns the complete 20,003 key dictionary for the Admin Panel.
 */
export async function seedAllKeysToFirebase(): Promise<{
  success: boolean;
  totalCount: number;
  error?: string;
}> {
  try {
    const { list } = generate20000KeyCollection();
    const usedItems = list.filter((item) => item.isUsed);

    await Promise.all(
      usedItems.map((item) => {
        const docId = toFirestoreKeyDocId(item.key);
        return setDoc(
          doc(db, 'accessKeys', docId),
          {
            ...item,
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      })
    );

    return { success: true, totalCount: list.length };
  } catch (err: any) {
    console.warn('Firestore key sync note:', err);
    const { list } = generate20000KeyCollection();
    return {
      success: true,
      totalCount: list.length
    };
  }
}

/**
 * Fetches all 20,000+ keys for the Admin Portal, merged with live Cloud Firestore activations.
 */
export async function fetchAllAdminKeysFromFirebase(): Promise<Record<string, KeyRecordData>> {
  ensureFirestoreKeySyncStarted();
  const { map } = generate20000KeyCollection();

  try {
    const snap = await Promise.race([
      getDocs(collection(db, 'accessKeys')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))
    ]);

    if (snap) {
      snap.forEach((docSnap) => {
        const data = docSnap.data() as Partial<KeyRecordData> & { key?: string };
        const rawKey = data?.key || docSnap.id;
        const target = map[rawKey] || map[rawKey.toLowerCase()] || map[rawKey.toUpperCase()];
        if (target && data) {
          target.isUsed = Boolean(data.isUsed);
          target.boundDevice = data.boundDevice || '';
          target.boundDeviceId = data.boundDeviceId || '';
          if (Array.isArray(data.boundDeviceIds)) {
            target.boundDeviceIds = data.boundDeviceIds;
          }
          if (Array.isArray(data.boundDevices)) {
            target.boundDevices = data.boundDevices;
          }
          target.activatedAt = Number(data.activatedAt || 0);
          target.expiresAt = Number(data.expiresAt || 0);
        }
      });
    }
  } catch {
    // Fallback to live snapshot cache
  }

  return { ...map };
}

/**
 * Resets a specific key in Cloud Firestore (`accessKeys`) and local cache so it can be used again.
 */
export async function resetSingleKeyInFirebase(keyCode: string): Promise<boolean> {
  resetLocalKeyRecord(keyCode);
  const docId = toFirestoreKeyDocId(keyCode);
  try {
    await deleteDoc(doc(db, 'accessKeys', docId));
  } catch {
    try {
      await setDoc(
        doc(db, 'accessKeys', docId),
        {
          key: keyCode.trim().toUpperCase(),
          isUsed: false,
          boundDevice: '',
          boundDeviceId: '',
          activatedAt: 0,
          expiresAt: 0,
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      );
    } catch {
      // ignore
    }
  }
  return true;
}

/**
 * Resets activated access keys in Cloud Firestore (`accessKeys` collection) and clears
 * local device verification/activation caches so users start fresh with unused keys.
 * When `olderThanMs` is provided, only keys activated before that epoch timestamp are reset.
 * Never touches `studyMaterials`, `permanentCloudVault`, `live_classes`, or `cloudFiles`.
 */
export async function resetAllAccessKeysInFirebase(olderThanMs?: number): Promise<number> {
  if (typeof olderThanMs !== 'number') {
    try {
      localStorage.removeItem(LOCAL_VERIFICATION_STORAGE_KEY);
    } catch {
      // ignore
    }
    clearAllLocalKeyActivations();
  }

  let resetCount = 0;
  try {
    const snap = await getDocs(collection(db, 'accessKeys'));
    if (!snap.empty) {
      const deletions: Promise<void>[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as Partial<KeyRecordData> | undefined;
        const activatedAt = typeof data?.activatedAt === 'number' ? data.activatedAt : 0;
        const shouldReset =
          typeof olderThanMs === 'number'
            ? activatedAt === 0 || activatedAt < olderThanMs
            : true;

        if (shouldReset) {
          const rawKey = data?.key || docSnap.id;
          resetLocalKeyRecord(rawKey);
          deletions.push(
            deleteDoc(doc(db, 'accessKeys', docSnap.id))
              .then(() => {
                resetCount++;
              })
              .catch(() => {})
          );
        }
      });
      if (deletions.length > 0) {
        await Promise.all(deletions);
      }
    }
  } catch (err) {
    console.debug('Reset accessKeys notice:', err);
  }

  return resetCount;
}


import { doc, getDoc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase/config';
import { getOrCreateRecognizedDeviceId } from './authAndDeviceService';
import { detectDeviceMetadata, getPublicDeviceName } from '../utils/deviceKeyVerification';

export interface DeviceProfile {
  deviceId: string;
  displayName: string;
  realDeviceName: string;
  photoDataUrl?: string;
  gmail?: string;
  age?: number;
  uiChoice?: 'pending' | 'varom' | 'old';
  uiLocked: boolean;
  createdAt: number;
  updatedAt: number;
}

const DEVICE_PROFILE_STORAGE_KEY = 'sapro_device_profile_v1';

function sanitizeDocId(raw: string): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120);
  return cleaned || 'device_unknown';
}

export function getProfileDeviceId(): string {
  return sanitizeDocId(getOrCreateRecognizedDeviceId());
}

export function getCachedDeviceProfile(): DeviceProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DEVICE_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeviceProfile>;
    if (!parsed || typeof parsed.displayName !== 'string' || !parsed.displayName.trim()) {
      return null;
    }
    return {
      deviceId: sanitizeDocId(parsed.deviceId || getProfileDeviceId()),
      displayName: parsed.displayName.trim().slice(0, 60),
      realDeviceName: String(parsed.realDeviceName || getPublicDeviceName()).slice(0, 160),
      photoDataUrl:
        typeof parsed.photoDataUrl === 'string' && parsed.photoDataUrl.startsWith('data:image/')
          ? parsed.photoDataUrl.slice(0, 250000)
          : undefined,
      gmail:
        typeof parsed.gmail === 'string' && parsed.gmail.trim()
          ? parsed.gmail.trim().slice(0, 254)
          : undefined,
      age:
        typeof parsed.age === 'number' && Number.isInteger(parsed.age) && parsed.age >= 1 && parsed.age <= 120
          ? parsed.age
          : undefined,
      uiChoice:
        parsed.uiChoice === 'old' || parsed.uiChoice === 'varom' || parsed.uiChoice === 'pending'
          ? parsed.uiChoice
          : undefined,
      uiLocked: Boolean(parsed.uiLocked),
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now()
    };
  } catch {
    return null;
  }
}

function writeCachedDeviceProfile(profile: DeviceProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEVICE_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Returns the public display identity for lecture comments & live devices.
 * NEVER includes private optional Gmail or Age.
 */
export function getPublicDeviceProfileIdentity(): {
  name: string;
  customName: string | null;
  avatarDataUrl: string | null;
} {
  const cached = getCachedDeviceProfile();
  const realFallback = getPublicDeviceName().slice(0, 60);
  const custom = cached?.displayName?.trim() || '';
  return {
    name: custom || realFallback,
    customName: custom && custom !== realFallback ? custom.slice(0, 60) : null,
    avatarDataUrl:
      cached?.photoDataUrl && cached.photoDataUrl.startsWith('data:image/')
        ? cached.photoDataUrl.slice(0, 250000)
        : null
  };
}

/**
 * Compresses any cropped image data URL down to a crisp small square JPEG avatar (max 192px)
 * so it uploads fast and fits cleanly inside Firestore docs.
 */
export async function compressAvatarDataUrl(
  sourceDataUrl: string,
  targetSize = 192,
  quality = 0.8
): Promise<string> {
  if (typeof document === 'undefined') return sourceDataUrl.slice(0, 240000);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(sourceDataUrl.slice(0, 240000));
          return;
        }
        // Center-crop square fallback if non-square
        const s = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - s) / 2);
        const sy = Math.max(0, (img.height - s) / 2);
        ctx.drawImage(img, sx, sy, s, s, 0, 0, targetSize, targetSize);
        let out = canvas.toDataURL('image/jpeg', quality);
        if (out.length > 220000) {
          out = canvas.toDataURL('image/jpeg', 0.6);
        }
        resolve(out);
      } catch {
        resolve(sourceDataUrl.slice(0, 240000));
      }
    };
    img.onerror = () => resolve(sourceDataUrl.slice(0, 240000));
    img.src = sourceDataUrl;
  });
}

export async function fetchDeviceProfileFromCloud(): Promise<DeviceProfile | null> {
  if (typeof window === 'undefined') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return getCachedDeviceProfile();
  }
  const deviceId = getProfileDeviceId();
  try {
    const snap = await getDoc(doc(db, 'deviceProfiles', deviceId));
    if (!snap.exists()) return getCachedDeviceProfile();
    const d = snap.data() as Partial<DeviceProfile>;
    const profile: DeviceProfile = {
      deviceId,
      displayName: String(d.displayName || getPublicDeviceName()).trim().slice(0, 60),
      realDeviceName: String(d.realDeviceName || getPublicDeviceName()).trim().slice(0, 160),
      photoDataUrl:
        typeof d.photoDataUrl === 'string' && d.photoDataUrl.startsWith('data:image/')
          ? d.photoDataUrl.slice(0, 250000)
          : undefined,
      gmail: typeof d.gmail === 'string' && d.gmail.trim() ? d.gmail.trim().slice(0, 254) : undefined,
      age:
        typeof d.age === 'number' && Number.isInteger(d.age) && d.age >= 1 && d.age <= 120
          ? d.age
          : undefined,
      uiChoice:
        d.uiChoice === 'old' || d.uiChoice === 'varom' || d.uiChoice === 'pending'
          ? d.uiChoice
          : undefined,
      uiLocked: Boolean(d.uiLocked),
      createdAt: typeof d.createdAt === 'number' ? d.createdAt : Date.now(),
      updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : Date.now()
    };
    writeCachedDeviceProfile(profile);
    return profile;
  } catch {
    return getCachedDeviceProfile();
  }
}

/**
 * Permanently locks a device's UI choice ('varom' | 'old') in Firestore `deviceProfiles/{deviceId}`.
 * Once locked, this can NEVER be reversed on this device — returns the existing locked choice if already set.
 */
export async function lockDeviceUiPermanently(
  requestedChoice: 'varom' | 'old'
): Promise<'varom' | 'old'> {
  const safeChoice: 'varom' | 'old' = requestedChoice === 'old' ? 'old' : 'varom';
  const cached = getCachedDeviceProfile();
  if (cached?.uiLocked && (cached.uiChoice === 'old' || cached.uiChoice === 'varom')) {
    return cached.uiChoice;
  }

  const deviceId = getProfileDeviceId();
  const meta = await detectDeviceMetadata().catch(() => null);
  const realDeviceName = (meta?.deviceName || getPublicDeviceName()).slice(0, 160);
  const defaultDisplayName = (cached?.displayName || meta?.publicDeviceName || getPublicDeviceName())
    .trim()
    .slice(0, 60);

  const profileRef = doc(db, 'deviceProfiles', deviceId);
  let lockedChoice: 'varom' | 'old' = safeChoice;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(profileRef);
      const now = Date.now();

      if (snap.exists()) {
        const existing = snap.data() as Partial<DeviceProfile>;
        if (existing.uiLocked && (existing.uiChoice === 'old' || existing.uiChoice === 'varom')) {
          lockedChoice = existing.uiChoice;
          const synced: DeviceProfile = {
            deviceId,
            displayName: String(existing.displayName || defaultDisplayName).slice(0, 60),
            realDeviceName: String(existing.realDeviceName || realDeviceName).slice(0, 160),
            photoDataUrl:
              typeof existing.photoDataUrl === 'string' ? existing.photoDataUrl : undefined,
            gmail: typeof existing.gmail === 'string' ? existing.gmail : undefined,
            age: typeof existing.age === 'number' ? existing.age : undefined,
            uiChoice: lockedChoice,
            uiLocked: true,
            createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now,
            updatedAt: typeof existing.updatedAt === 'number' ? existing.updatedAt : now
          };
          writeCachedDeviceProfile(synced);
          return;
        }

        const updated: Record<string, unknown> = {
          deviceId,
          displayName: String(existing.displayName || defaultDisplayName).slice(0, 60),
          realDeviceName: String(existing.realDeviceName || realDeviceName).slice(0, 160),
          uiChoice: safeChoice,
          uiLocked: true,
          createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now,
          updatedAt: now
        };
        if (typeof existing.photoDataUrl === 'string' && existing.photoDataUrl) {
          updated.photoDataUrl = existing.photoDataUrl.slice(0, 250000);
        }
        if (typeof existing.gmail === 'string' && existing.gmail.trim()) {
          updated.gmail = existing.gmail.trim().slice(0, 254);
        }
        if (typeof existing.age === 'number' && Number.isInteger(existing.age)) {
          updated.age = existing.age;
        }
        tx.set(profileRef, updated);
        writeCachedDeviceProfile(updated as unknown as DeviceProfile);
        return;
      }

      const fresh: Record<string, unknown> = {
        deviceId,
        displayName: defaultDisplayName || 'Smart Device',
        realDeviceName: realDeviceName || 'Smart Device',
        uiChoice: safeChoice,
        uiLocked: true,
        createdAt: now,
        updatedAt: now
      };
      if (cached?.photoDataUrl) fresh.photoDataUrl = cached.photoDataUrl.slice(0, 250000);
      if (cached?.gmail) fresh.gmail = cached.gmail.slice(0, 254);
      if (cached?.age) fresh.age = cached.age;
      tx.set(profileRef, fresh);
      writeCachedDeviceProfile(fresh as unknown as DeviceProfile);
    });
  } catch {
    // Fallback local lock if offline
    const now = Date.now();
    writeCachedDeviceProfile({
      deviceId,
      displayName: defaultDisplayName || 'Smart Device',
      realDeviceName: realDeviceName || 'Smart Device',
      photoDataUrl: cached?.photoDataUrl,
      gmail: cached?.gmail,
      age: cached?.age,
      uiChoice: safeChoice,
      uiLocked: true,
      createdAt: cached?.createdAt || now,
      updatedAt: now
    });
  }

  return lockedChoice;
}

/**
 * Saves custom device name, cropped DP, and optional private Gmail/Age permanently to Firestore
 * without ever unlocking or changing an already-locked UI mode.
 */
export async function saveDeviceProfile(input: {
  displayName: string;
  photoDataUrl?: string | null;
  gmail?: string;
  age?: number | null;
}): Promise<DeviceProfile> {
  const deviceId = getProfileDeviceId();
  const meta = await detectDeviceMetadata().catch(() => null);
  const realDeviceName = (meta?.deviceName || getPublicDeviceName()).slice(0, 160);
  const cleanName = (input.displayName || '').trim().slice(0, 60) || getPublicDeviceName().slice(0, 60);
  const cleanGmail = (input.gmail || '').trim().slice(0, 254);
  const cleanAge =
    typeof input.age === 'number' && Number.isInteger(input.age) && input.age >= 1 && input.age <= 120
      ? input.age
      : undefined;

  let compressedPhoto: string | undefined;
  if (input.photoDataUrl && input.photoDataUrl.startsWith('data:image/')) {
    compressedPhoto = await compressAvatarDataUrl(input.photoDataUrl, 192, 0.8);
  }

  const cached = getCachedDeviceProfile();
  const now = Date.now();
  const profileRef = doc(db, 'deviceProfiles', deviceId);

  let savedProfile: DeviceProfile = {
    deviceId,
    displayName: cleanName,
    realDeviceName,
    photoDataUrl: compressedPhoto,
    gmail: cleanGmail || undefined,
    age: cleanAge,
    uiChoice: cached?.uiChoice,
    uiLocked: Boolean(cached?.uiLocked),
    createdAt: cached?.createdAt || now,
    updatedAt: now
  };

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(profileRef);
      const existing = snap.exists() ? (snap.data() as Partial<DeviceProfile>) : null;
      const locked = Boolean(existing?.uiLocked || cached?.uiLocked);
      const uiChoice =
        existing?.uiLocked && (existing.uiChoice === 'old' || existing.uiChoice === 'varom')
          ? existing.uiChoice
          : cached?.uiChoice;

      const payload: Record<string, unknown> = {
        deviceId,
        displayName: cleanName,
        realDeviceName,
        uiLocked: Boolean(locked && (uiChoice === 'old' || uiChoice === 'varom')),
        createdAt: typeof existing?.createdAt === 'number' ? existing.createdAt : now,
        updatedAt: now
      };

      if (uiChoice === 'old' || uiChoice === 'varom') {
        payload.uiChoice = uiChoice;
      }
      if (compressedPhoto) {
        payload.photoDataUrl = compressedPhoto;
      }
      if (cleanGmail) {
        payload.gmail = cleanGmail;
      }
      if (cleanAge !== undefined) {
        payload.age = cleanAge;
      }

      tx.set(profileRef, payload);
      savedProfile = {
        deviceId,
        displayName: cleanName,
        realDeviceName,
        photoDataUrl: compressedPhoto,
        gmail: cleanGmail || undefined,
        age: cleanAge,
        uiChoice: (payload.uiChoice as DeviceProfile['uiChoice']) || undefined,
        uiLocked: Boolean(payload.uiLocked),
        createdAt: Number(payload.createdAt),
        updatedAt: now
      };
    });
  } catch (err) {
    console.debug('Device profile cloud save notice:', err);
  }

  writeCachedDeviceProfile(savedProfile);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sapro-device-profile-updated', { detail: savedProfile }));
  }
  return savedProfile;
}

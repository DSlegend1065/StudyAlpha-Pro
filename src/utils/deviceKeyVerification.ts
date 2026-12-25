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

export interface DetectedDeviceMetadata {
  deviceName: string;
  publicDeviceName: string;
  os: string;
  browser: string;
}

const CACHED_DEVICE_META_KEY = 'sapro_detected_device_meta_v2';

function parseBrowserFromUa(ua: string): string {
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/EdgA|EdgiOS|Edg\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/Brave/i.test(ua)) return 'Brave';
  if (/UCBrowser/i.test(ua)) return 'UC Browser';
  if (/Firefox|FxiOS/i.test(ua)) return 'Firefox';
  if (/CriOS|Chrome/i.test(ua)) return 'Chrome';
  if (/Safari/i.test(ua)) return 'Safari';
  return 'Browser';
}

function parseOsFromUa(ua: string): string {
  const androidMatch = ua.match(/Android\s+([0-9.]+)/i);
  if (androidMatch) return `Android ${androidMatch[1]}`;
  if (/Android/i.test(ua)) return 'Android';
  const iosMatch = ua.match(/(?:iPhone|iPad|iPod).*OS\s+([0-9_]+)/i);
  if (iosMatch) return `iOS ${iosMatch[1].replace(/_/g, '.')}`;
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Windows NT 10\.0/i.test(ua)) return 'Windows';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/CrOS/i.test(ua)) return 'ChromeOS';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'OS';
}

function prettifyAndroidModel(rawModel: string): string {
  const model = rawModel.trim().replace(/\s+Build\/.*$/i, '').replace(/;\s*wv$/i, '').trim();
  if (!model || model.length <= 1 || /^K$/i.test(model) || /^Android/i.test(model)) {
    return '';
  }
  const upper = model.toUpperCase();
  if (upper.startsWith('SM-')) return `Samsung ${model}`;
  if (/^(RMX|CPH)/i.test(model)) return upper.startsWith('RMX') ? `Realme ${model}` : `Oppo ${model}`;
  if (/^(V2\d{3}|I2\d{3})/i.test(model)) return upper.startsWith('I2') ? `iQOO ${model}` : `Vivo ${model}`;
  if (/^(M2\d|2[1-5]\d{2}|220|230|231|240|241)/i.test(model) && /[A-Z]/.test(model)) return `Xiaomi/Redmi ${model}`;
  if (/^(IN2\d|KB2\d|LE2\d|NE2\d|PGP|CPH24|CPH25)/i.test(model)) return `OnePlus ${model}`;
  if (/^Pixel/i.test(model)) return `Google ${model}`;
  return model;
}

function parseDeviceModelFromUa(ua: string): string {
  if (/iPhone/i.test(ua)) return 'Apple iPhone';
  if (/iPad/i.test(ua)) return 'Apple iPad';
  if (/iPod/i.test(ua)) return 'Apple iPod';
  if (/Android/i.test(ua)) {
    const match = ua.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
    if (match?.[1]) {
      const pretty = prettifyAndroidModel(match[1]);
      if (pretty) return pretty;
    }
    if (/Samsung/i.test(ua)) return 'Samsung Phone';
    if (/Redmi/i.test(ua)) return 'Redmi Phone';
    if (/POCO/i.test(ua)) return 'POCO Phone';
    if (/Xiaomi|Mi\s/i.test(ua)) return 'Xiaomi Phone';
    if (/Vivo/i.test(ua)) return 'Vivo Phone';
    if (/iQOO/i.test(ua)) return 'iQOO Phone';
    if (/OPPO/i.test(ua)) return 'OPPO Phone';
    if (/Realme/i.test(ua)) return 'Realme Phone';
    if (/OnePlus/i.test(ua)) return 'OnePlus Phone';
    if (/Motorola|moto/i.test(ua)) return 'Motorola Phone';
    if (/Pixel/i.test(ua)) return 'Google Pixel';
    if (/Nothing/i.test(ua)) return 'Nothing Phone';
    if (/Infinix/i.test(ua)) return 'Infinix Phone';
    if (/TECNO/i.test(ua)) return 'TECNO Phone';
    if (/Nokia/i.test(ua)) return 'Nokia Phone';
    if (/Huawei/i.test(ua)) return 'Huawei Phone';
    if (/Honor/i.test(ua)) return 'Honor Phone';
    return 'Android Smartphone';
  }
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/CrOS/i.test(ua)) return 'Chromebook';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Apple Mac';
  if (/Linux/i.test(ua)) return 'Linux PC';
  return 'Smart Device';
}

export function getDetectedDeviceNameSync(): string {
  try {
    const cached = sessionStorage.getItem(CACHED_DEVICE_NAME_KEY);
    if (cached && cached.trim()) return cached.trim();
  } catch {}
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const model = parseDeviceModelFromUa(ua);
  const browser = parseBrowserFromUa(ua);
  return `${model} · ${browser}`.slice(0, 120);
}

/**
 * Clean real device label for public lecture comments (NEVER Gmail, email, or personal name).
 */
export function getPublicDeviceName(): string {
  try {
    const rawMeta = sessionStorage.getItem(CACHED_DEVICE_META_KEY);
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta) as Partial<DetectedDeviceMetadata>;
      if (parsed.publicDeviceName && parsed.publicDeviceName.trim()) {
        return parsed.publicDeviceName.trim().slice(0, 100);
      }
    }
  } catch {}
  return getDetectedDeviceNameSync()
    .replace(/\s*\[[A-Z0-9_-]{4,12}\]\s*$/i, '')
    .trim()
    .slice(0, 100) || 'Smart Device';
}

export async function detectDeviceMetadata(): Promise<DetectedDeviceMetadata> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  let model = parseDeviceModelFromUa(ua);
  let os = parseOsFromUa(ua);
  const browser = parseBrowserFromUa(ua);

  const navAny = (typeof navigator !== 'undefined' ? navigator : null) as
    | (Navigator & {
        userAgentData?: {
          platform?: string;
          getHighEntropyValues?: (hints: string[]) => Promise<{
            model?: string;
            platform?: string;
            platformVersion?: string;
          }>;
        };
      })
    | null;

  if (navAny?.userAgentData?.getHighEntropyValues) {
    try {
      const hints = await navAny.userAgentData.getHighEntropyValues([
        'model',
        'platform',
        'platformVersion'
      ]);
      if (hints.model && hints.model.trim()) {
        const pretty = prettifyAndroidModel(hints.model);
        if (pretty) model = pretty;
      }
      if (hints.platform && hints.platform.trim()) {
        const ver = (hints.platformVersion || '').split('.')[0];
        if (/android/i.test(hints.platform)) {
          os = ver && ver !== '0' ? `Android ${ver}` : 'Android';
        } else if (/windows/i.test(hints.platform)) {
          const major = Number(ver);
          os = Number.isFinite(major) && major >= 13 ? 'Windows 11' : 'Windows 10/11';
        } else {
          os = hints.platform.trim();
        }
      }
    } catch {
      // Keep UA fallback silently
    }
  }

  const publicDeviceName = `${model} · ${browser}`.replace(/\s+/g, ' ').trim().slice(0, 100);
  const fullBadgeName = getDeviceBadge(`${model} (${os} · ${browser})`).slice(0, 160);

  const meta: DetectedDeviceMetadata = {
    deviceName: fullBadgeName,
    publicDeviceName,
    os: os.slice(0, 48),
    browser: browser.slice(0, 48)
  };

  try {
    sessionStorage.setItem(CACHED_DEVICE_NAME_KEY, meta.deviceName);
    sessionStorage.setItem(CACHED_DEVICE_META_KEY, JSON.stringify(meta));
  } catch {}

  return meta;
}

export async function detectUserDeviceName(): Promise<string> {
  const meta = await detectDeviceMetadata();
  return meta.deviceName;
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

import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  collection,
  query,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp
} from 'firebase/firestore';
import {
  auth,
  db,
  defaultAuthDomain,
  sameOriginAuthProxyVerified,
  handleFirestoreError,
  OperationType
} from '../firebase/config';
import {
  detectUserDeviceName,
  resetAllAccessKeysInFirebase
} from '../utils/deviceKeyVerification';
import { clearAllLocalKeyActivations } from '../utils/twentyThousandKeys';
import { setInMemoryAccessToken } from './googleWorkspaceService';

export type UiExperienceMode = 'old' | 'varom' | 'sudharshan';

export function isValidUiMode(val: unknown): val is UiExperienceMode {
  return val === 'old' || val === 'varom' || val === 'sudharshan';
}

function normalizeStoredUiMode(val: unknown): UiExperienceMode | null {
  if (val === 'old' || val === 'varom') return val;
  if (val === 'sudharshan') return 'varom';
  if (typeof val === 'string' && val.trim().toLowerCase() === 'studyos') {
    return 'varom';
  }
  return null;
}

export interface DeviceDecisionRecord {
  deviceId: string;
  deviceName: string;
  hardwareSignature: string;
  uid: string;
  email: string;
  uiChoice: UiExperienceMode;
  locked: boolean;
  selectedAt?: unknown;
  setupEpoch?: number;
}

export interface DeviceKeyMismatchDetails {
  uid: string;
  email: string;
  authorizedDeviceName: string;
  authorizedKeyPreview: string;
  incomingDeviceName: string;
  incomingKeyPreview: string;
}

export interface UserOnboardingResolution {
  status: 'locked' | 'needs_onboarding' | 'device_key_mismatch';
  uiMode: UiExperienceMode;
  deviceId: string;
  uniqueDeviceKey: string;
  deviceName: string;
  hardwareSignature: string;
  recognizedBy?: 'backend_device' | 'backend_user' | 'local_lock';
  mismatchDetails?: DeviceKeyMismatchDetails;
}

export const CURRENT_SETUP_EPOCH = 8;
export const EPOCH_4_DEPLOY_MS = Date.UTC(2026, 11, 4, 14, 46, 0);
export const PRIMARY_ADMIN_EMAIL = 'naikkabita40@gmail.com';

export function isPrimaryAdminAuthenticated(): boolean {
  const currentUser = auth.currentUser;
  return Boolean(
    currentUser &&
      currentUser.emailVerified &&
      currentUser.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL
  );
}

const LEGACY_STORAGE_KEYS = [
  'sapro_epoch_reset_v2_done',
  'sapro_epoch_reset_v3_done',
  'sapro_epoch_reset_v4_done',
  'sapro_epoch_reset_v5_done',
  'sapro_epoch_reset_v6_done',
  'sapro_epoch_reset_v7_done',
  'sapro_recognized_device_id_v1',
  'sapro_recognized_device_id_v2',
  'sapro_recognized_device_id_v3',
  'sapro_recognized_device_id_v4',
  'sapro_recognized_device_id_v5',
  'sapro_recognized_device_id_v6',
  'sapro_recognized_device_id_v7',
  'sapro_permanent_ui_mode_v1',
  'sapro_permanent_ui_mode_v2',
  'sapro_permanent_ui_mode_v3',
  'sapro_permanent_ui_mode_v4',
  'sapro_permanent_ui_mode_v5',
  'sapro_permanent_ui_mode_v6',
  'sapro_permanent_ui_mode_v7',
  'sapro_permanent_ui_uid_v1',
  'sapro_permanent_ui_uid_v2',
  'sapro_permanent_ui_uid_v3',
  'sapro_permanent_ui_uid_v4',
  'sapro_permanent_ui_uid_v5',
  'sapro_permanent_ui_uid_v6',
  'sapro_permanent_ui_uid_v7',
  'sapro_active_ui_override_v1',
  'sapro_active_ui_override_v5',
  'sapro_active_ui_override_v6',
  'sapro_active_ui_override_v7',
  'sapro_signin_deferred_v1',
  'sapro_signin_deferred_v2',
  'sapro_signin_deferred_v3',
  'sapro_signin_deferred_v4',
  'sapro_signin_deferred_v5',
  'sapro_signin_deferred_v6',
  'sapro_signin_deferred_v7',
  'sapro_unique_device_key_v1',
  'sapro_unique_device_key_v2',
  'sapro_unique_device_key_v3',
  'sapro_device_key_verification_v1',
  'sapro_key_activations_v1',
  'sapro_last_remote_reset_ts_v1',
  'sapro_last_global_restart_ts_v1',
  'sapro_last_global_restart_ts_v2',
  'sapro_last_global_restart_ts_v3',
  'sapro_enrolled_batches_v1',
  'study_alpha_exclusive_unlocked_v2',
  'study_alpha_telegram_welcomed',
  'study_alpha_admin_pin_unlocked',
  'study_alpha_admin_device_claimed_v1',
  'study_alpha_theme',
  'study_alpha_sound_enabled',
  'study_alpha_haptics_enabled'
];

const EPOCH_RESET_DONE_KEY = 'sapro_epoch_reset_v8_done';
const DEVICE_ID_STORAGE_KEY = 'sapro_recognized_device_id_v8';
const UNIQUE_DEVICE_KEY_STORAGE_KEY = 'sapro_unique_device_key_v4';
const UNIQUE_DEVICE_KEY_UID_PREFIX = 'sapro_unique_device_key_uid_v4_';
const LEGACY_UNIQUE_DEVICE_KEY_UID_PREFIX = 'sapro_unique_device_key_uid_';
const LOCKED_UI_STORAGE_KEY = 'sapro_permanent_ui_mode_v8';
const LOCKED_UID_STORAGE_KEY = 'sapro_permanent_ui_uid_v8';
const ACTIVE_UI_OVERRIDE_KEY = 'sapro_active_ui_override_v8';
const DEFERRED_SIGNIN_KEY = 'sapro_signin_deferred_v8';
const GLOBAL_RESTART_ACK_KEY = 'sapro_last_global_restart_ts_v4';

let pendingLegacyDeviceIdsToRemove: string[] = [];

function removeAllPerUidDeviceKeysFromLocalStorage(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith(LEGACY_UNIQUE_DEVICE_KEY_UID_PREFIX) ||
          k.startsWith(UNIQUE_DEVICE_KEY_UID_PREFIX))
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}

/**
 * Clears ALL pre-Epoch-8 local user device IDs, unique device keys, access key verifications,
 * UI locks, deferred sign-in flags, enrolled caches, and exclusive unlock states once per browser
 * so every user restarts freshly from the beginning for Epoch 8 — WITHOUT deleting any study
 * materials, folders, videos, PDFs, or app content.
 * Returns true on the first run of this reset epoch.
 */
export function runFreshEpochResetIfNeeded(): boolean {
  try {
    if (localStorage.getItem(EPOCH_RESET_DONE_KEY) === 'true') {
      return false;
    }

    const oldIds: string[] = [];
    for (const oldKey of [
      'sapro_recognized_device_id_v7',
      'sapro_recognized_device_id_v6',
      'sapro_recognized_device_id_v5',
      'sapro_recognized_device_id_v4',
      'sapro_recognized_device_id_v3',
      'sapro_recognized_device_id_v2',
      'sapro_recognized_device_id_v1'
    ]) {
      const val = localStorage.getItem(oldKey);
      if (val && /^[a-zA-Z0-9_-]{8,120}$/.test(val)) {
        oldIds.push(val);
      }
    }
    pendingLegacyDeviceIdsToRemove = oldIds;

    for (const k of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(k);
    }
    removeAllPerUidDeviceKeysFromLocalStorage();
    localStorage.removeItem(UNIQUE_DEVICE_KEY_STORAGE_KEY);
    localStorage.removeItem(LOCKED_UI_STORAGE_KEY);
    localStorage.removeItem(LOCKED_UID_STORAGE_KEY);
    localStorage.removeItem(ACTIVE_UI_OVERRIDE_KEY);
    localStorage.removeItem(DEVICE_ID_STORAGE_KEY);
    localStorage.removeItem(DEFERRED_SIGNIN_KEY);
    clearAllLocalKeyActivations();

    // Clear any stale cached Udaan batch DP override so the updated official DP displays immediately
    try {
      const rawDpOverrides = localStorage.getItem('study_alpha_folder_dp_overrides_v1');
      if (rawDpOverrides) {
        const parsed = JSON.parse(rawDpOverrides) as Record<string, string>;
        if (parsed && typeof parsed === 'object' && 'udaan_10' in parsed) {
          delete parsed.udaan_10;
          localStorage.setItem('study_alpha_folder_dp_overrides_v1', JSON.stringify(parsed));
        }
      }
    } catch {}

    try {
      sessionStorage.removeItem('sapro_meta_cache_v1');
      sessionStorage.removeItem('sapro_detected_device_name_v1');
      sessionStorage.removeItem('sapro_nav_tree_state_v1');
      sessionStorage.removeItem('sapro_nav_scroll_positions_v1');
      sessionStorage.removeItem('sapro_dir_tree_v1');
    } catch {}

    localStorage.setItem(EPOCH_RESET_DONE_KEY, 'true');
    return true;
  } catch {
    return false;
  }
}

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/drive.readonly');
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

let gapiWarmPromise: Promise<void> | null = null;

/**
 * Pre-loads Google APIs `gapi.iframes` before the user taps "Continue with Google"
 * so mobile Chrome does not hit Firebase's 5s iframe ping timeout or popup blockers.
 */
export function warmGapiIframeLibrary(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const win = window as any;
  if (win.gapi?.iframes?.Iframe) return Promise.resolve();
  if (gapiWarmPromise) return gapiWarmPromise;

  gapiWarmPromise = new Promise<void>((resolve) => {
    const finish = () => resolve();
    const timer = window.setTimeout(finish, 6000);

    const loadIframes = () => {
      try {
        if (win.gapi?.load) {
          win.gapi.load('gapi.iframes', {
            callback: () => {
              window.clearTimeout(timer);
              resolve();
            },
            timeout: 5500,
            ontimeout: () => {
              window.clearTimeout(timer);
              resolve();
            }
          });
          return;
        }
      } catch {}
      window.clearTimeout(timer);
      resolve();
    };

    if (win.gapi?.load) {
      loadIframes();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src^="https://apis.google.com/js/api.js"]'
    );
    if (existingScript) {
      existingScript.addEventListener('load', loadIframes, { once: true });
      existingScript.addEventListener('error', finish, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = loadIframes;
    script.onerror = () => {
      window.clearTimeout(timer);
      resolve();
    };
    (document.head || document.documentElement).appendChild(script);
  });

  return gapiWarmPromise;
}

function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.slice(0, 120) || 'dev_standard_browser';
}

/**
 * Generates an anonymized deterministic hardware + browser capability signature
 */
export function buildHardwareSignature(): string {
  if (typeof window === 'undefined') return 'ssr-server';
  const nav = window.navigator;
  const scr = window.screen;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const uaCore = (nav.userAgent || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  const traits = [
    nav.platform || 'web',
    `${Math.min(scr?.width || 0, scr?.height || 0)}x${Math.max(scr?.width || 0, scr?.height || 0)}x${scr?.colorDepth || 24}`,
    `c${nav.hardwareConcurrency || 4}`,
    `t${nav.maxTouchPoints || 0}`,
    tz,
    uaCore
  ].join('|');
  return traits.slice(0, 240);
}

function hashStringToId(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const combined = (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  return combined.toUpperCase();
}

/**
 * Deterministic Device ID backed by hardware + browser signature so a single physical device
 * always maps to ONE canonical deviceId (even if localStorage is cleared or refreshed).
 */
export function getOrCreateRecognizedDeviceId(): string {
  const hw = buildHardwareSignature();
  const canonicalId = sanitizeFirestoreId(`sapro_dev_${hashStringToId(hw)}`);

  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing !== canonicalId && /^[a-zA-Z0-9_-]{8,120}$/.test(existing)) {
      if (!pendingLegacyDeviceIdsToRemove.includes(existing)) {
        pendingLegacyDeviceIdsToRemove.push(existing);
      }
    }
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, canonicalId);
  } catch {}
  return canonicalId;
}

/**
 * Generates a unique, cryptographically random string ID for the user's device upon their
 * first login and persists it locally so subsequent logins from this authorized device match
 * the `uniqueDeviceKey` stored under `users/{uid}` in Firestore.
 */
export function getOrCreateUniqueDeviceKey(uid?: string | null): string {
  const cleanUid = uid ? sanitizeFirestoreId(uid) : '';
  const uidScopedKey = cleanUid ? `${UNIQUE_DEVICE_KEY_UID_PREFIX}${cleanUid}` : '';

  try {
    if (uidScopedKey) {
      const existingForUid = localStorage.getItem(uidScopedKey);
      if (existingForUid && /^[a-zA-Z0-9_-]{12,120}$/.test(existingForUid)) {
        return existingForUid;
      }
    }
    const existingDeviceKey = localStorage.getItem(UNIQUE_DEVICE_KEY_STORAGE_KEY);
    if (existingDeviceKey && /^[a-zA-Z0-9_-]{12,120}$/.test(existingDeviceKey)) {
      if (uidScopedKey) {
        localStorage.setItem(uidScopedKey, existingDeviceKey);
      }
      return existingDeviceKey;
    }
  } catch {}

  let randomPart = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    for (let i = 0; i < bytes.length; i++) {
      randomPart += alphabet[bytes[i] % alphabet.length];
    }
  } else if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    randomPart = crypto.randomUUID().replace(/-/g, '');
  } else {
    randomPart = `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  }

  const generatedKey = sanitizeFirestoreId(`udk_${randomPart}`);

  try {
    localStorage.setItem(UNIQUE_DEVICE_KEY_STORAGE_KEY, generatedKey);
    if (uidScopedKey) {
      localStorage.setItem(uidScopedKey, generatedKey);
    }
  } catch {}

  return generatedKey;
}

export function maskUniqueDeviceKey(key?: string | null): string {
  if (!key) return 'Unbound';
  if (key.length <= 10) return key;
  return `${key.slice(0, 4)}••••••${key.slice(-6).toUpperCase()}`;
}

export function getActiveUiOverride(): UiExperienceMode | null {
  try {
    const raw = localStorage.getItem(ACTIVE_UI_OVERRIDE_KEY);
    const mode = normalizeStoredUiMode(raw);
    if (mode) {
      if (raw !== mode) localStorage.setItem(ACTIVE_UI_OVERRIDE_KEY, mode);
      return mode;
    }
  } catch {}
  return null;
}

export function saveActiveUiOverride(mode: UiExperienceMode, uid?: string | null): void {
  try {
    localStorage.setItem(ACTIVE_UI_OVERRIDE_KEY, mode);
    localStorage.setItem(LOCKED_UI_STORAGE_KEY, mode);
    if (uid) {
      localStorage.setItem(LOCKED_UID_STORAGE_KEY, uid);
    }
  } catch {}
}

export function getCachedLockedUiMode(): UiExperienceMode | null {
  try {
    const rawOverride = localStorage.getItem(ACTIVE_UI_OVERRIDE_KEY);
    const override = normalizeStoredUiMode(rawOverride);
    if (override) {
      if (rawOverride !== override) localStorage.setItem(ACTIVE_UI_OVERRIDE_KEY, override);
      return override;
    }
    const rawMode = localStorage.getItem(LOCKED_UI_STORAGE_KEY);
    const mode = normalizeStoredUiMode(rawMode);
    if (mode) {
      if (rawMode !== mode) localStorage.setItem(LOCKED_UI_STORAGE_KEY, mode);
      return mode;
    }
  } catch {}
  return null;
}

export function getCachedLockedUiModeForUid(uid: string): UiExperienceMode | null {
  try {
    const rawOverride = localStorage.getItem(ACTIVE_UI_OVERRIDE_KEY);
    const override = normalizeStoredUiMode(rawOverride);
    if (override) {
      if (rawOverride !== override) localStorage.setItem(ACTIVE_UI_OVERRIDE_KEY, override);
      return override;
    }
    const storedUid = localStorage.getItem(LOCKED_UID_STORAGE_KEY);
    const rawMode = localStorage.getItem(LOCKED_UI_STORAGE_KEY);
    const mode = normalizeStoredUiMode(rawMode);
    if (storedUid === uid && mode) {
      if (rawMode !== mode) localStorage.setItem(LOCKED_UI_STORAGE_KEY, mode);
      return mode;
    }
  } catch {}
  return null;
}

function saveLocalUiLock(mode: UiExperienceMode, uid: string): void {
  try {
    localStorage.setItem(LOCKED_UI_STORAGE_KEY, mode);
    localStorage.setItem(LOCKED_UID_STORAGE_KEY, uid);
    localStorage.setItem(ACTIVE_UI_OVERRIDE_KEY, mode);
  } catch {}
}

/**
 * Instant local device lock when the user chooses "Later" on Sign-In.
 * Persists deviceId & permanent UI selection locally so onboarding stays strictly one-time
 * and syncs automatically to Firestore if/when the user signs in with Google later.
 */
export function lockLocalUiDecisionDeferred(
  uiChoice: UiExperienceMode,
  deviceName = 'Recognized Device'
): UserOnboardingResolution {
  const deviceId = getOrCreateRecognizedDeviceId();
  const uniqueDeviceKey = getOrCreateUniqueDeviceKey();
  const hardwareSignature = buildHardwareSignature();
  saveLocalUiLock(uiChoice, 'deferred_guest');
  return {
    status: 'locked',
    uiMode: uiChoice,
    deviceId,
    uniqueDeviceKey,
    deviceName: (deviceName || 'Recognized Device').slice(0, 155),
    hardwareSignature,
    recognizedBy: 'local_lock'
  };
}

/**
 * Real-life Firebase Google Sign-In using popup with automatic fallback across
 * same-origin proxy authDomain and firebaseapp.com authDomain on network-request-failed.
 */
export async function signInWithGoogleAccount(): Promise<User> {
  // Call signInWithPopup immediately inside click gesture so mobile browsers never block the popup
  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (!result.user) {
      throw new Error('Google Sign-In did not return a user account.');
    }
    const cred = GoogleAuthProvider.credentialFromResult(result);
    if (cred?.accessToken) {
      setInMemoryAccessToken(cred.accessToken, result.user);
    }
    return result.user;
  } catch (err: any) {
    if (err?.code === 'auth/network-request-failed') {
      await warmGapiIframeLibrary().catch(() => {});

      const authCfg = auth.config as { authDomain?: string };
      const currentDomain = authCfg.authDomain;
      const hostDomain = typeof window !== 'undefined' ? window.location.host : defaultAuthDomain;
      const alternateDomain =
        currentDomain === defaultAuthDomain && sameOriginAuthProxyVerified
          ? hostDomain
          : defaultAuthDomain;

      if (alternateDomain && alternateDomain !== currentDomain) {
        authCfg.authDomain = alternateDomain;
        try {
          const retryResult = await signInWithPopup(auth, googleProvider);
          if (retryResult.user) {
            const cred = GoogleAuthProvider.credentialFromResult(retryResult);
            if (cred?.accessToken) {
              setInMemoryAccessToken(cred.accessToken, retryResult.user);
            }
            return retryResult.user;
          }
        } catch (retryErr) {
          throw retryErr;
        }
      }
    }
    throw err;
  }
}

export async function signOutGoogleAccount(): Promise<void> {
  await signOut(auth);
}

export async function waitForInitialAuthState(): Promise<User | null> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
    return auth.currentUser;
  }
  return auth.currentUser;
}

export function subscribeToAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

function isTransientFirestoreError(err: unknown): boolean {
  const code = String((err as any)?.code || '').toLowerCase();
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    msg.includes('offline') ||
    msg.includes('network')
  );
}

/**
 * Backend Device Intelligence, Unique Device Key Verification & Recognition Resolver:
 * 1. Generates a unique random string ID (`uniqueDeviceKey`) for the user's device upon first login.
 * 2. Stores it in Firestore under `users/{uid}`.
 * 3. Blocks concurrent logins if the incoming `uniqueDeviceKey` does not match the authorized key
 *    stored in `users/{uid}`.
 */
export async function resolveDeviceAndUserUiDecision(
  user: User
): Promise<UserOnboardingResolution> {
  const deviceId = getOrCreateRecognizedDeviceId();
  const uniqueDeviceKey = getOrCreateUniqueDeviceKey(user.uid);
  const hardwareSignature = buildHardwareSignature();
  const email = (user.email || 'student@studyalphapro.app').slice(0, 250);
  const displayName = (user.displayName || email.split('@')[0] || 'Student').slice(0, 115);
  const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : null;

  const devicePath = `deviceDecisions/${deviceId}`;
  const userPath = `users/${user.uid}`;

  // If Firebase Auth state changed or signed out before resolution ran, skip protected Firestore reads cleanly
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
    const localChoice = getCachedLockedUiMode();
    const detected = await detectUserDeviceName().catch(() => 'Recognized Device');
    const safeName = (detected || 'Recognized Device').slice(0, 155);
    if (localChoice) {
      return {
        status: 'locked',
        uiMode: localChoice,
        deviceId,
        uniqueDeviceKey,
        deviceName: safeName,
        hardwareSignature,
        recognizedBy: 'local_lock'
      };
    }
    return {
      status: 'needs_onboarding',
      uiMode: 'varom',
      deviceId,
      uniqueDeviceKey,
      deviceName: safeName,
      hardwareSignature
    };
  }

  // Check device name + Firestore device & user records in parallel for minimum latency
  const [detectedName, devResult, userResult] = await Promise.all([
    detectUserDeviceName().catch(() => 'Recognized Device'),
    getDoc(doc(db, 'deviceDecisions', deviceId)).then(
      (snap) => ({ ok: true as const, snap }),
      (error) => ({ ok: false as const, error })
    ),
    getDoc(doc(db, 'users', user.uid)).then(
      (snap) => ({ ok: true as const, snap }),
      (error) => ({ ok: false as const, error })
    )
  ]);

  const deviceName = (detectedName || 'Recognized Device').slice(0, 155);

  let deviceChoice: UiExperienceMode | null = null;
  let userChoice: UiExperienceMode | null = null;
  let userDocExists = false;
  let storedUniqueDeviceKey: string | null = null;
  let storedDeviceName: string | null = null;

  if (devResult.ok) {
    if (devResult.snap.exists()) {
      const data = devResult.snap.data() as Partial<DeviceDecisionRecord>;
      const recordEpoch = typeof data.setupEpoch === 'number' ? data.setupEpoch : 1;
      const normalizedDeviceChoice = normalizeStoredUiMode(data.uiChoice);
      if (
        recordEpoch >= CURRENT_SETUP_EPOCH &&
        data.locked &&
        normalizedDeviceChoice
      ) {
        deviceChoice = normalizedDeviceChoice;
      }
    }
  } else if (!isTransientFirestoreError(devResult.error)) {
    const localFallback = getCachedLockedUiMode();
    if (!localFallback) {
      handleFirestoreError(devResult.error, OperationType.GET, devicePath);
    }
  }

  if (userResult.ok) {
    if (userResult.snap.exists()) {
      userDocExists = true;
      const uData = userResult.snap.data() as {
        uiLocked?: boolean;
        uiChoice?: string;
        setupEpoch?: number;
        uniqueDeviceKey?: string | null;
        deviceId?: string;
        deviceName?: string;
      };
      const recordEpoch = typeof uData.setupEpoch === 'number' ? uData.setupEpoch : 1;
      storedUniqueDeviceKey =
        recordEpoch >= CURRENT_SETUP_EPOCH &&
        typeof uData.uniqueDeviceKey === 'string' &&
        uData.uniqueDeviceKey.trim().length > 0
          ? uData.uniqueDeviceKey.trim()
          : null;
      storedDeviceName = uData.deviceName || null;

      // UNIQUE DEVICE KEY VERIFICATION GUARD (Epoch-aware):
      // Block concurrent login only if the user's document in Firestore already has an authorized
      // uniqueDeviceKey for the current setup epoch that does not match this incoming device's key.
      if (storedUniqueDeviceKey && storedUniqueDeviceKey !== uniqueDeviceKey) {
        return {
          status: 'device_key_mismatch',
          uiMode: 'varom',
          deviceId,
          uniqueDeviceKey,
          deviceName,
          hardwareSignature,
          mismatchDetails: {
            uid: user.uid,
            email,
            authorizedDeviceName: storedDeviceName || 'Authorized Primary Device',
            authorizedKeyPreview: maskUniqueDeviceKey(storedUniqueDeviceKey),
            incomingDeviceName: deviceName,
            incomingKeyPreview: maskUniqueDeviceKey(uniqueDeviceKey)
          }
        };
      }

      const normalizedUserChoice = normalizeStoredUiMode(uData.uiChoice);
      if (
        recordEpoch >= CURRENT_SETUP_EPOCH &&
        uData.uiLocked &&
        normalizedUserChoice
      ) {
        userChoice = normalizedUserChoice;
      }
    }
  } else if (!isTransientFirestoreError(userResult.error)) {
    const localFallback = getCachedLockedUiMode();
    if (!localFallback) {
      handleFirestoreError(userResult.error, OperationType.GET, userPath);
    }
  }

  const localChoice = getCachedLockedUiMode();
  const resolvedChoice = deviceChoice || userChoice || localChoice;

  // Sync user/device telemetry & bind uniqueDeviceKey on first login in background
  const syncProfileInBackground = async () => {
    try {
      if (!userDocExists) {
        await setDoc(doc(db, 'users', user.uid), {
          uid: user.uid,
          email,
          displayName,
          photoURL,
          role: 'student',
          deviceId,
          uniqueDeviceKey,
          deviceName,
          uiChoice: resolvedChoice || 'pending',
          uiLocked: Boolean(resolvedChoice),
          setupEpoch: CURRENT_SETUP_EPOCH,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp()
        });
      } else {
        await setDoc(
          doc(db, 'users', user.uid),
          {
            displayName,
            photoURL,
            deviceId,
            uniqueDeviceKey: storedUniqueDeviceKey || uniqueDeviceKey,
            deviceName,
            uiChoice: resolvedChoice || 'pending',
            uiLocked: Boolean(resolvedChoice),
            setupEpoch: CURRENT_SETUP_EPOCH,
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
      }
    } catch (error) {
      if (!resolvedChoice && !isTransientFirestoreError(error)) {
        console.warn('Firestore user profile sync note:', userPath, error);
      }
    }

    if (resolvedChoice && !deviceChoice) {
      try {
        await setDoc(doc(db, 'deviceDecisions', deviceId), {
          deviceId,
          deviceName,
          hardwareSignature,
          uid: user.uid,
          email,
          uiChoice: resolvedChoice,
          locked: true,
          setupEpoch: CURRENT_SETUP_EPOCH,
          selectedAt: serverTimestamp()
        });
      } catch {
        // Keep existing device lock if concurrently created
      }
    }
  };

  void syncProfileInBackground();

  if (resolvedChoice) {
    saveLocalUiLock(resolvedChoice, user.uid);
    return {
      status: 'locked',
      uiMode: resolvedChoice,
      deviceId,
      uniqueDeviceKey,
      deviceName,
      hardwareSignature,
      recognizedBy: deviceChoice
        ? 'backend_device'
        : userChoice
        ? 'backend_user'
        : 'local_lock'
    };
  }

  return {
    status: 'needs_onboarding',
    uiMode: 'varom',
    deviceId,
    uniqueDeviceKey,
    deviceName,
    hardwareSignature
  };
}

/**
 * Permanently locks the user's one-time UI choice ('old' | 'varom') for both device & user in Firestore
 * and ensures the user's authorized `uniqueDeviceKey` is persisted under `users/{uid}`.
 */
export async function lockPermanentUiDecision(
  user: User,
  uiChoice: UiExperienceMode
): Promise<UserOnboardingResolution> {
  const deviceId = getOrCreateRecognizedDeviceId();
  const uniqueDeviceKey = getOrCreateUniqueDeviceKey(user.uid);
  const hardwareSignature = buildHardwareSignature();
  const detectedName = await detectUserDeviceName().catch(() => 'Recognized Device');
  const deviceName = (detectedName || 'Recognized Device').slice(0, 155);
  const email = (user.email || 'student@studyalphapro.app').slice(0, 250);
  const displayName = (user.displayName || email.split('@')[0] || 'Student').slice(0, 115);
  const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : null;

  // Persist local lock immediately so UI switch cannot be bypassed or delayed by slow network
  saveLocalUiLock(uiChoice, user.uid);

  const syncToFirestore = async () => {
    const devicePath = `deviceDecisions/${deviceId}`;
    try {
      await setDoc(
        doc(db, 'deviceDecisions', deviceId),
        {
          deviceId,
          deviceName,
          hardwareSignature,
          uid: user.uid,
          email,
          uiChoice,
          locked: true,
          setupEpoch: CURRENT_SETUP_EPOCH,
          selectedAt: serverTimestamp()
        },
        { merge: true }
      );
    } catch (error) {
      console.warn('Firestore device decision write note:', devicePath, error);
    }

    const userPath = `users/${user.uid}`;
    try {
      const existingUser = await getDoc(doc(db, 'users', user.uid));
      if (!existingUser.exists()) {
        await setDoc(doc(db, 'users', user.uid), {
          uid: user.uid,
          email,
          displayName,
          photoURL,
          role: 'student',
          deviceId,
          uniqueDeviceKey,
          deviceName,
          uiChoice,
          uiLocked: true,
          setupEpoch: CURRENT_SETUP_EPOCH,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp()
        });
      } else {
        const uData = existingUser.data() as {
          uniqueDeviceKey?: string | null;
          setupEpoch?: number;
        };
        const existingEpoch = typeof uData?.setupEpoch === 'number' ? uData.setupEpoch : 1;
        const existingKey =
          existingEpoch >= CURRENT_SETUP_EPOCH &&
          typeof uData?.uniqueDeviceKey === 'string' &&
          uData.uniqueDeviceKey.trim().length > 0
            ? uData.uniqueDeviceKey.trim()
            : null;
        await setDoc(
          doc(db, 'users', user.uid),
          {
            displayName,
            photoURL,
            deviceId,
            uniqueDeviceKey: existingKey || uniqueDeviceKey,
            deviceName,
            uiChoice,
            uiLocked: true,
            setupEpoch: CURRENT_SETUP_EPOCH,
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          },
          { merge: true }
        );
      }
    } catch (error) {
      console.warn('Firestore user decision write note:', userPath, error);
    }
  };

  // Race Firestore persistence against a short timeout so slow servers never block entry
  await Promise.race([
    syncToFirestore(),
    new Promise<void>((resolve) => setTimeout(resolve, 2500))
  ]);

  return {
    status: 'locked',
    uiMode: uiChoice,
    deviceId,
    uniqueDeviceKey,
    deviceName,
    hardwareSignature,
    recognizedBy: 'backend_device'
  };
}

/**
 * Real-time Firestore listener on `users/{uid}` that monitors the user's authorized
 * `uniqueDeviceKey` and immediately blocks concurrent sessions if the incoming device key
 * does not match the authorized key stored in the database.
 */
export function subscribeToUserDeviceKeyGuard(
  user: User,
  currentDeviceName: string | (() => string),
  onMismatch: (details: DeviceKeyMismatchDetails) => void
): () => void {
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
    return () => {};
  }
  const incomingKey = getOrCreateUniqueDeviceKey(user.uid);
  const userRef = doc(db, 'users', user.uid);

  return onSnapshot(
    userRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as {
        uniqueDeviceKey?: string | null;
        setupEpoch?: number;
        deviceName?: string;
        email?: string;
      };
      const recordEpoch = typeof data?.setupEpoch === 'number' ? data.setupEpoch : 1;
      if (recordEpoch < CURRENT_SETUP_EPOCH) return;

      const authorizedKey =
        typeof data?.uniqueDeviceKey === 'string' && data.uniqueDeviceKey.trim().length > 0
          ? data.uniqueDeviceKey.trim()
          : null;

      if (authorizedKey && authorizedKey !== incomingKey) {
        const resolvedName =
          typeof currentDeviceName === 'function' ? currentDeviceName() : currentDeviceName;
        onMismatch({
          uid: user.uid,
          email: data?.email || user.email || 'student@studyalphapro.app',
          authorizedDeviceName: data?.deviceName || 'Authorized Primary Device',
          authorizedKeyPreview: maskUniqueDeviceKey(authorizedKey),
          incomingDeviceName: resolvedName || 'Current Device',
          incomingKeyPreview: maskUniqueDeviceKey(incomingKey)
        });
      }
    },
    (error) => {
      if (!isTransientFirestoreError(error)) {
        console.debug('User device key guard listener notice:', error);
      }
    }
  );
}

/**
 * Admin helper to clear/reset a user's bound `uniqueDeviceKey` in `users/{uid}` so they can
 * authorize a new device on their next login.
 */
export async function resetUserAuthorizedDeviceKey(uid: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const currentUid = auth.currentUser?.uid;
  const canModifyUserDoc =
    isPrimaryAdminAuthenticated() || (Boolean(currentUid) && currentUid === safeUid);
  if (!canModifyUserDoc) {
    return;
  }

  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    if (!snap.exists()) return;
    await setDoc(
      doc(db, 'users', safeUid),
      {
        uniqueDeviceKey: null,
        uiLocked: false,
        uiChoice: 'pending',
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function toJsDate(ts: unknown): Date | null {
  if (!ts) return null;
  if (ts instanceof Timestamp) return ts.toDate();
  if (typeof (ts as any)?.toDate === 'function') return (ts as any).toDate();
  if (typeof (ts as any)?.seconds === 'number') return new Date((ts as any).seconds * 1000);
  if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function isSameCalendarDay(d: Date | null, ref: Date): boolean {
  if (!d) return false;
  const sameLocal =
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate();
  const sameUtc =
    d.getUTCFullYear() === ref.getUTCFullYear() &&
    d.getUTCMonth() === ref.getUTCMonth() &&
    d.getUTCDate() === ref.getUTCDate();
  return sameLocal || sameUtc;
}

export interface TodayFirebaseManagementRecord {
  id: string;
  label: string;
  uiChoice?: string;
}

export async function fetchTodayAuthAndUiRecords(): Promise<{
  todayUsers: TodayFirebaseManagementRecord[];
  todayDecisions: TodayFirebaseManagementRecord[];
  requiresAdminGoogleAuth?: boolean;
}> {
  if (!isPrimaryAdminAuthenticated()) {
    return { todayUsers: [], todayDecisions: [], requiresAdminGoogleAuth: true };
  }

  const now = new Date();
  const todayUsers: TodayFirebaseManagementRecord[] = [];
  const todayDecisions: TodayFirebaseManagementRecord[] = [];

  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    usersSnap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, any>;
      const matchToday =
        isSameCalendarDay(toJsDate(data.lastLoginAt), now) ||
        isSameCalendarDay(toJsDate(data.createdAt), now) ||
        isSameCalendarDay(toJsDate(data.updatedAt), now);
      if (matchToday) {
        todayUsers.push({
          id: docSnap.id,
          label: data.email || data.displayName || docSnap.id,
          uiChoice: data.uiChoice
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }

  try {
    const decisionsSnap = await getDocs(collection(db, 'deviceDecisions'));
    decisionsSnap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, any>;
      if (isSameCalendarDay(toJsDate(data.selectedAt), now)) {
        todayDecisions.push({
          id: docSnap.id,
          label: `${data.deviceName || docSnap.id} (${data.email || 'device'})`,
          uiChoice: data.uiChoice
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'deviceDecisions');
  }

  return { todayUsers, todayDecisions, requiresAdminGoogleAuth: false };
}

/**
 * Deletes ONLY today's signed-in user docs (`users`) and UI selection docs (`deviceDecisions`)
 * from Firebase Firestore without touching Study Materials, Live Classes, or prior-day records.
 */
export async function deleteTodayAuthAndUiRecords(): Promise<{
  deletedUsers: number;
  deletedDecisions: number;
  requiresAdminGoogleAuth?: boolean;
}> {
  if (!isPrimaryAdminAuthenticated()) {
    return { deletedUsers: 0, deletedDecisions: 0, requiresAdminGoogleAuth: true };
  }

  const { todayUsers, todayDecisions } = await fetchTodayAuthAndUiRecords();
  let deletedUsers = 0;
  let deletedDecisions = 0;

  for (const u of todayUsers) {
    try {
      await deleteDoc(doc(db, 'users', u.id));
      deletedUsers++;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${u.id}`);
    }
  }

  for (const d of todayDecisions) {
    try {
      await deleteDoc(doc(db, 'deviceDecisions', d.id));
      deletedDecisions++;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `deviceDecisions/${d.id}`);
    }
  }

  return { deletedUsers, deletedDecisions, requiresAdminGoogleAuth: false };
}

// =========================================================================
// LIVE REAL-TIME USER SESSIONS, DEVICE MONITOR & ADMIN RESET-TO-START
// =========================================================================
export interface LiveClientSessionRecord {
  sessionId: string;
  deviceId: string;
  uniqueDeviceKey?: string | null;
  uid: string | null;
  identityLabel: string;
  email: string | null;
  deviceName: string;
  uiMode: 'varom' | 'sudharshan' | 'old' | 'pending';
  isActive: boolean;
  lastSeenAt: number;
  resetRequestedAt?: number;
  resetBy?: string;
  updatedAt?: string;
}

const REMOTE_RESET_ACK_KEY = 'sapro_last_remote_reset_ts_v1';
const CLIENT_BOOT_TIMESTAMP_MS = Date.now();

export function getLastAcknowledgedRemoteResetTs(): number {
  try {
    const raw = localStorage.getItem(REMOTE_RESET_ACK_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

export function setLastAcknowledgedRemoteResetTs(ts: number): void {
  try {
    localStorage.setItem(REMOTE_RESET_ACK_KEY, String(ts));
  } catch {}
}

/**
 * Clears local UI selection lock and temporary session UI caches when Admin triggers
 * a remote "Reset to Start" command, while preserving hardware device recognition.
 */
export function clearLocalUiAndTempStateOnRemoteReset(resetTs: number): void {
  setLastAcknowledgedRemoteResetTs(resetTs);
  try {
    localStorage.removeItem(ACTIVE_UI_OVERRIDE_KEY);
    localStorage.removeItem(LOCKED_UI_STORAGE_KEY);
    localStorage.removeItem(LOCKED_UID_STORAGE_KEY);
    localStorage.removeItem(DEFERRED_SIGNIN_KEY);
    localStorage.removeItem('sapro_device_key_verification_v1');
    localStorage.removeItem('study_alpha_exclusive_unlocked_v2');
    localStorage.removeItem('study_alpha_telegram_welcomed');
  } catch {}

  try {
    sessionStorage.removeItem('sapro_meta_cache_v1');
    sessionStorage.removeItem('sapro_detected_device_name_v1');
  } catch {}
}

/**
 * Clears local device ID, unique device keys, access key activations, UI locks,
 * verification state, and session caches when a Global Remove & Restart All Devices
 * command is broadcast. Preserves 100% of study materials and app data.
 */
export function clearLocalStateForFullDeviceRestart(restartTs: number): void {
  try {
    localStorage.setItem(GLOBAL_RESTART_ACK_KEY, String(restartTs));
    for (const k of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(k);
    }
    removeAllPerUidDeviceKeysFromLocalStorage();
    localStorage.removeItem(UNIQUE_DEVICE_KEY_STORAGE_KEY);
    localStorage.removeItem(DEVICE_ID_STORAGE_KEY);
    localStorage.removeItem(ACTIVE_UI_OVERRIDE_KEY);
    localStorage.removeItem(LOCKED_UI_STORAGE_KEY);
    localStorage.removeItem(LOCKED_UID_STORAGE_KEY);
    localStorage.removeItem(DEFERRED_SIGNIN_KEY);
    clearAllLocalKeyActivations();
  } catch {}

  try {
    sessionStorage.removeItem('sapro_meta_cache_v1');
    sessionStorage.removeItem('sapro_detected_device_name_v1');
  } catch {}
}

/**
 * Removes this browser's pre-Epoch-4 liveSessions doc plus any stale pre-Epoch-4
 * device records and pre-Epoch-4 activated access keys in Firestore so all old user
 * logins, devices, and keys start fresh — WITHOUT deleting any study materials or app data.
 */
export async function purgeLegacyAndPreEpochDevicesOnBoot(): Promise<void> {
  const legacyIds = [...pendingLegacyDeviceIdsToRemove];
  pendingLegacyDeviceIdsToRemove = [];

  for (const oldId of legacyIds) {
    try {
      await deleteDoc(doc(db, 'liveSessions', sanitizeFirestoreId(oldId)));
    } catch {}
  }

  try {
    const snap = await getDocs(query(collection(db, 'liveSessions'), limit(150)));
    const staleDeletes: Promise<void>[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<LiveClientSessionRecord> | undefined;
      const seen = typeof data?.lastSeenAt === 'number' ? data.lastSeenAt : 0;
      if (seen < EPOCH_4_DEPLOY_MS) {
        staleDeletes.push(deleteDoc(doc(db, 'liveSessions', docSnap.id)).catch(() => {}));
      }
    });
    if (staleDeletes.length > 0) {
      await Promise.all(staleDeletes);
    }
  } catch {}

  // Reset all pre-Epoch-4 activated access keys in Firestore so every user key starts unused again
  await resetAllAccessKeysInFirebase(EPOCH_4_DEPLOY_MS).catch(() => 0);

  // If primary admin is signed in, also purge stale pre-Epoch-4 user/device lock docs (never app content)
  if (isPrimaryAdminAuthenticated()) {
    try {
      const uSnap = await getDocs(collection(db, 'users'));
      const userDeletes: Promise<void>[] = [];
      uSnap.forEach((d) => {
        const epoch = Number((d.data() as { setupEpoch?: number })?.setupEpoch || 0);
        if (epoch < CURRENT_SETUP_EPOCH) {
          userDeletes.push(deleteDoc(doc(db, 'users', d.id)).catch(() => {}));
        }
      });
      if (userDeletes.length > 0) await Promise.all(userDeletes);
    } catch {}

    try {
      const dSnap = await getDocs(collection(db, 'deviceDecisions'));
      const devDeletes: Promise<void>[] = [];
      dSnap.forEach((d) => {
        const epoch = Number((d.data() as { setupEpoch?: number })?.setupEpoch || 0);
        if (epoch < CURRENT_SETUP_EPOCH) {
          devDeletes.push(deleteDoc(doc(db, 'deviceDecisions', d.id)).catch(() => {}));
        }
      });
      if (devDeletes.length > 0) await Promise.all(devDeletes);
    } catch {}
  }
}

/**
 * Real-time listener on `liveMaterialsConfig/globalDeviceRestart`.
 * Whenever Admin triggers "Remove & Restart All Devices", every open device
 * removes its own session, signs out, clears local state, and reloads cleanly.
 */
export function subscribeToGlobalDeviceRestart(
  onGlobalRestart: (triggeredAt: number, triggeredBy?: string) => void
): () => void {
  const ref = doc(db, 'liveMaterialsConfig', 'globalDeviceRestart');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as { triggeredAt?: number; triggeredBy?: string } | undefined;
      const ts = typeof data?.triggeredAt === 'number' ? data.triggeredAt : 0;
      if (!ts) return;

      let lastAck = 0;
      try {
        const raw = localStorage.getItem(GLOBAL_RESTART_ACK_KEY);
        const parsed = raw ? Number(raw) : 0;
        lastAck = Number.isFinite(parsed) ? parsed : 0;
      } catch {}

      const isFreshUnseen =
        lastAck > 0 ? ts > lastAck : ts > CLIENT_BOOT_TIMESTAMP_MS - 10000;

      if (isFreshUnseen && ts > lastAck) {
        onGlobalRestart(ts, data?.triggeredBy);
      }
    },
    () => {}
  );
}

export async function removeOwnLiveSessionDoc(): Promise<void> {
  try {
    const deviceId = sanitizeFirestoreId(getOrCreateRecognizedDeviceId());
    await deleteDoc(doc(db, 'liveSessions', deviceId));
  } catch {}
}

/**
 * Publishes or refreshes the active client session heartbeat into Firestore `liveSessions/{deviceId}`.
 * Silently records the user's real device name for the Admin Portal without displaying it on the user's screen.
 */
export async function upsertLiveSessionHeartbeat(params: {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
  deviceName: string;
  uiMode: 'varom' | 'sudharshan' | 'old' | 'pending';
  isActive: boolean;
}): Promise<void> {
  const cleanDeviceName = (params.deviceName || '').trim();
  if (
    !cleanDeviceName ||
    cleanDeviceName === 'Recognizing Device...' ||
    cleanDeviceName.toLowerCase().includes('headless')
  ) {
    return;
  }

  const deviceId = getOrCreateRecognizedDeviceId();
  const uniqueDeviceKey = getOrCreateUniqueDeviceKey(params.uid);
  const safeId = sanitizeFirestoreId(deviceId);
  const rawIdentity =
    params.displayName?.trim() ||
    params.email?.trim() ||
    'Active Student';

  const payload: LiveClientSessionRecord = {
    sessionId: safeId,
    deviceId: safeId,
    uniqueDeviceKey,
    uid: params.uid ? String(params.uid).slice(0, 120) : null,
    identityLabel: rawIdentity.slice(0, 175) || 'Active Student',
    email: params.email ? String(params.email).slice(0, 250) : null,
    deviceName: cleanDeviceName.slice(0, 175),
    uiMode: params.uiMode,
    isActive: Boolean(params.isActive),
    lastSeenAt: Date.now(),
    updatedAt: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, 'liveSessions', safeId), payload, { merge: true });
  } catch (err) {
    if (!isTransientFirestoreError(err)) {
      console.debug('Live session heartbeat notice:', err);
    }
  }
}

/**
 * Listens in real time to this device's own `liveSessions/{deviceId}` document for
 * Admin-initiated "Reset to Start" commands.
 */
export function subscribeToOwnLiveSessionReset(
  onResetTriggered: (resetRequestedAt: number, resetBy?: string) => void
): () => void {
  const deviceId = sanitizeFirestoreId(getOrCreateRecognizedDeviceId());
  const sessionRef = doc(db, 'liveSessions', deviceId);

  return onSnapshot(
    sessionRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Partial<LiveClientSessionRecord> | undefined;
      const resetTs = typeof data?.resetRequestedAt === 'number' ? data.resetRequestedAt : 0;
      if (!resetTs) return;

      const lastAck = getLastAcknowledgedRemoteResetTs();
      // Ignore very stale resets (> 10 mins before this page boot) on wiped storage
      const isFreshUnseen =
        lastAck > 0 ? resetTs > lastAck : resetTs > CLIENT_BOOT_TIMESTAMP_MS - 15000;

      if (isFreshUnseen && resetTs > lastAck) {
        onResetTriggered(resetTs, data?.resetBy);
      }
    },
    () => {}
  );
}

/**
 * Admin Portal real-time listener for all active and recent client sessions.
 * Automatically purges any headless/bot device documents from Firestore.
 */
export function subscribeToAllLiveSessions(
  onUpdate: (sessions: LiveClientSessionRecord[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const sessionsQuery = query(collection(db, 'liveSessions'), limit(150));

  return onSnapshot(
    sessionsQuery,
    (snap) => {
      const rawList: LiveClientSessionRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Partial<LiveClientSessionRecord>;
        if (!d || !d.deviceName) return;
        const isHeadlessOrPlaceholder =
          d.deviceName === 'Recognizing Device...' ||
          d.deviceName.toLowerCase().includes('headless');

        if (isHeadlessOrPlaceholder) {
          deleteDoc(doc(db, 'liveSessions', docSnap.id)).catch(() => {});
          return;
        }

        rawList.push({
          sessionId: docSnap.id,
          deviceId: d.deviceId || docSnap.id,
          uniqueDeviceKey: d.uniqueDeviceKey ?? null,
          uid: d.uid ?? null,
          identityLabel: (d.identityLabel || d.email || 'Active Student').trim(),
          email: d.email ? d.email.trim().toLowerCase() : null,
          deviceName: d.deviceName.trim() || 'Smart Device',
          uiMode:
            d.uiMode === 'old' || d.uiMode === 'sudharshan' || d.uiMode === 'pending'
              ? d.uiMode
              : 'varom',
          isActive: Boolean(d.isActive),
          lastSeenAt: typeof d.lastSeenAt === 'number' ? d.lastSeenAt : 0,
          resetRequestedAt: typeof d.resetRequestedAt === 'number' ? d.resetRequestedAt : undefined,
          resetBy: d.resetBy,
          updatedAt: d.updatedAt
        });
      });

      // Sort newest heartbeat first so the first entry encountered for any device/user is the authoritative freshest session
      rawList.sort((a, b) => b.lastSeenAt - a.lastSeenAt);

      const seenUids = new Set<string>();
      const seenEmails = new Set<string>();
      const seenDeviceKeys = new Set<string>();
      const seenDeviceAndNamePairs = new Set<string>();
      const seenHardwarePrefixes = new Set<string>();

      const deduplicatedList: LiveClientSessionRecord[] = [];
      const duplicateIdsToDelete: string[] = [];

      for (const sess of rawList) {
        const normUid = (sess.uid || '').trim();
        const normEmail = (sess.email || '').trim().toLowerCase();
        const normKey = (sess.uniqueDeviceKey || '').trim();
        const normDevName = sess.deviceName.toLowerCase().replace(/\s+/g, ' ').trim();
        const normIdentity = sess.identityLabel.toLowerCase().replace(/\s+/g, ' ').trim();
        const namePairKey = `${normDevName}__${normIdentity}`;

        // Extract hardware hash prefix from legacy sapro_<HW_HASH>_<RANDOM> or canonical sapro_dev_<HW_HASH>
        let hwHashPrefix = '';
        const idParts = (sess.deviceId || sess.sessionId).split('_');
        if (idParts[0] === 'sapro' && idParts[1] === 'dev' && idParts[2]) {
          hwHashPrefix = `${normDevName}__${idParts[2]}`;
        } else if (idParts[0] === 'sapro' && idParts[1] && idParts.length >= 3) {
          hwHashPrefix = `${normDevName}__${idParts[1]}`;
        }

        const isDuplicate =
          (normUid && seenUids.has(normUid)) ||
          (normEmail && seenEmails.has(normEmail)) ||
          (normKey && seenDeviceKeys.has(normKey)) ||
          seenDeviceAndNamePairs.has(namePairKey) ||
          (hwHashPrefix && seenHardwarePrefixes.has(hwHashPrefix));

        if (isDuplicate) {
          duplicateIdsToDelete.push(sess.sessionId);
          continue;
        }

        if (normUid) seenUids.add(normUid);
        if (normEmail) seenEmails.add(normEmail);
        if (normKey) seenDeviceKeys.add(normKey);
        seenDeviceAndNamePairs.add(namePairKey);
        if (hwHashPrefix) seenHardwarePrefixes.add(hwHashPrefix);

        deduplicatedList.push(sess);
      }

      // Automatically delete any duplicate session documents from Firestore so 1 device = strictly 1 record
      if (duplicateIdsToDelete.length > 0) {
        for (const dupId of duplicateIdsToDelete) {
          deleteDoc(doc(db, 'liveSessions', dupId)).catch(() => {});
        }
      }

      const now = Date.now();
      deduplicatedList.sort((a, b) => {
        const aOnline = a.isActive && now - a.lastSeenAt < 120000;
        const bOnline = b.isActive && now - b.lastSeenAt < 120000;
        if (aOnline !== bOnline) return aOnline ? -1 : 1;
        return b.lastSeenAt - a.lastSeenAt;
      });

      onUpdate(deduplicatedList);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/**
 * Deletes all documents from `liveSessions` (and attempts to clear `users` / `deviceDecisions`
 * if signed in as Admin) so the Admin Portal device list is completely empty and clean.
 */
export async function clearAllLiveSessionsAndFalseDevices(): Promise<number> {
  let deletedCount = 0;
  try {
    const snap = await getDocs(collection(db, 'liveSessions'));
    const deletions: Promise<void>[] = [];
    snap.forEach((docSnap) => {
      deletions.push(
        deleteDoc(doc(db, 'liveSessions', docSnap.id))
          .then(() => {
            deletedCount++;
          })
          .catch(() => {})
      );
    });
    await Promise.all(deletions);
  } catch (err) {
    console.debug('Clear liveSessions note:', err);
  }

  if (isPrimaryAdminAuthenticated()) {
    try {
      const uSnap = await getDocs(collection(db, 'users'));
      await Promise.all(
        uSnap.docs.map((d) => deleteDoc(doc(db, 'users', d.id)).catch(() => {}))
      );
    } catch {}

    try {
      const dSnap = await getDocs(collection(db, 'deviceDecisions'));
      await Promise.all(
        dSnap.docs.map((d) => deleteDoc(doc(db, 'deviceDecisions', d.id)).catch(() => {}))
      );
    } catch {}
  }

  return deletedCount;
}

/**
 * Pushes an immediate remote "Reset to Start" command to a target client session
 * and optionally clears the user's bound `uniqueDeviceKey` if an Admin is resetting their device lock.
 */
export async function sendRemoteResetToSession(
  sessionId: string,
  adminLabel = 'Admin Portal',
  uid?: string | null
): Promise<void> {
  const safeId = sanitizeFirestoreId(sessionId);
  const path = `liveSessions/${safeId}`;
  try {
    await setDoc(
      doc(db, 'liveSessions', safeId),
      {
        sessionId: safeId,
        resetRequestedAt: Date.now(),
        resetBy: adminLabel.slice(0, 110),
        uiMode: 'pending',
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  if (uid) {
    await resetUserAuthorizedDeviceKey(uid).catch(() => {});
  }
}

/**
 * Pushes remote "Reset to Start" command to all listed sessions in bulk.
 */
export async function sendRemoteResetToAllSessions(
  sessions: LiveClientSessionRecord[],
  adminLabel = 'Admin Portal'
): Promise<number> {
  const now = Date.now();
  const iso = new Date().toISOString();
  let count = 0;

  await Promise.all(
    sessions.map(async (sess) => {
      const safeId = sanitizeFirestoreId(sess.sessionId);
      try {
        await setDoc(
          doc(db, 'liveSessions', safeId),
          {
            sessionId: safeId,
            resetRequestedAt: now,
            resetBy: adminLabel.slice(0, 110),
            uiMode: 'pending',
            updatedAt: iso
          },
          { merge: true }
        );
        if (sess.uid) {
          await resetUserAuthorizedDeviceKey(sess.uid).catch(() => {});
        }
        count++;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `liveSessions/${safeId}`);
      }
    })
  );

  return count;
}

/**
 * Broadcasts a global restart signal to ALL connected devices, deletes all
 * registered device session records, and resets all activated user access keys
 * from Firestore for a clean fresh launch — while preserving 100% of app data.
 */
export async function removeAndRestartAllDevices(
  adminLabel = 'Admin Portal'
): Promise<{ removedSessions: number; resetKeys: number }> {
  const now = Date.now();
  const iso = new Date().toISOString();

  // 1. Broadcast global restart signal for all connected clients
  try {
    await setDoc(
      doc(db, 'liveMaterialsConfig', 'globalDeviceRestart'),
      {
        restartEpoch: CURRENT_SETUP_EPOCH,
        triggeredAt: now,
        triggeredBy: adminLabel.slice(0, 110),
        updatedAt: iso
      },
      { merge: true }
    );
  } catch (err) {
    console.debug('Global device restart broadcast notice:', err);
  }

  // 2. Push resetRequestedAt to any older liveSessions so open legacy tabs reset immediately
  try {
    const existingSnap = await getDocs(collection(db, 'liveSessions'));
    if (!existingSnap.empty) {
      await Promise.all(
        existingSnap.docs.map((docSnap) =>
          setDoc(
            doc(db, 'liveSessions', docSnap.id),
            {
              sessionId: docSnap.id,
              resetRequestedAt: now,
              resetBy: adminLabel.slice(0, 110),
              uiMode: 'pending',
              updatedAt: iso
            },
            { merge: true }
          ).catch(() => {})
        )
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  } catch {}

  // 3. Delete all liveSessions docs (and users/deviceDecisions if primary admin is authenticated)
  //    AND reset all activated access keys in Firestore — never touches studyMaterials or app data!
  const [removedSessions, resetKeys] = await Promise.all([
    clearAllLiveSessionsAndFalseDevices(),
    resetAllAccessKeysInFirebase()
  ]);
  return { removedSessions, resetKeys };
}

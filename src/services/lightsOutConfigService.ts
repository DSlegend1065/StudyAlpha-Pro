import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { syncAdminSiteStateRequest } from './adminServerSync';

export interface LightsOutConfig {
  enabled: boolean;
  updatedAt: string;
  updatedBy: string;
  updatedAtMs: number;
}

export const LIGHTS_OUT_STORAGE_KEY = 'sapro_lights_out_config_v1';
const LIGHTS_OUT_DOC_ID = 'lightsOutConfig';
const LIGHTS_OUT_EVENT = 'sapro-lights-out-updated';

const DEFAULT_CONFIG: LightsOutConfig = {
  enabled: false,
  updatedAt: '',
  updatedBy: 'Default',
  updatedAtMs: 0
};

function sanitizeConfig(raw: unknown): LightsOutConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.enabled !== 'boolean') return null;

  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim().length <= 64
      ? obj.updatedAt.trim()
      : '';
  const updatedBy =
    typeof obj.updatedBy === 'string' && obj.updatedBy.trim().length > 0
      ? obj.updatedBy.trim().slice(0, 120)
      : 'Admin';
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs) && obj.updatedAtMs >= 0
      ? obj.updatedAtMs
      : 0;

  return {
    enabled: obj.enabled,
    updatedAt,
    updatedBy,
    updatedAtMs
  };
}

let inMemoryConfig: LightsOutConfig | null = null;

/**
 * Synchronous read of the last synced Lights Out website shutdown state.
 * Defaults to `false` (website live) until an admin switches Lights Out ON.
 */
export function getCachedLightsOutConfig(): LightsOutConfig {
  if (inMemoryConfig) return inMemoryConfig;
  try {
    const raw = localStorage.getItem(LIGHTS_OUT_STORAGE_KEY);
    if (raw) {
      const parsed = sanitizeConfig(JSON.parse(raw));
      if (parsed) {
        inMemoryConfig = parsed;
        return parsed;
      }
    }
  } catch {
    // Ignore storage read issues
  }
  return DEFAULT_CONFIG;
}

export function cacheLightsOutConfigLocally(config: LightsOutConfig): void {
  inMemoryConfig = config;
  try {
    localStorage.setItem(LIGHTS_OUT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(LIGHTS_OUT_EVENT, { detail: config }));
    } catch {}
  }
}

/**
 * Real-time Firestore + cross-tab listener on `liveMaterialsConfig/lightsOutConfig`
 * so toggling Lights Out in the Admin Portal shuts down or restores all user sessions live.
 */
export function subscribeToLightsOutConfig(
  onUpdate: (config: LightsOutConfig) => void
): () => void {
  const ref = doc(db, 'liveMaterialsConfig', LIGHTS_OUT_DOC_ID);

  const unsubSnapshot = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        return;
      }
      const parsed = sanitizeConfig(snap.data());
      if (!parsed) return;
      const current = getCachedLightsOutConfig();
      if (current.updatedAtMs > 0 && parsed.updatedAtMs > 0 && parsed.updatedAtMs < current.updatedAtMs) {
        return;
      }
      inMemoryConfig = parsed;
      try {
        localStorage.setItem(LIGHTS_OUT_STORAGE_KEY, JSON.stringify(parsed));
      } catch {}
      onUpdate(parsed);
    },
    () => {
      // Preserve local & server-synced state without raising errors
    }
  );

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== LIGHTS_OUT_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = sanitizeConfig(JSON.parse(e.newValue));
      if (parsed) {
        inMemoryConfig = parsed;
        onUpdate(parsed);
      }
    } catch {
      // Ignore malformed cross-tab value
    }
  };

  const handleCustomEvent = (e: Event) => {
    const detail = (e as CustomEvent<LightsOutConfig>).detail;
    const parsed = sanitizeConfig(detail);
    if (parsed) {
      inMemoryConfig = parsed;
      onUpdate(parsed);
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
    window.addEventListener(LIGHTS_OUT_EVENT, handleCustomEvent);
  }

  return () => {
    unsubSnapshot();
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(LIGHTS_OUT_EVENT, handleCustomEvent);
    }
  };
}

/**
 * Persists the live Lights Out maintenance shutdown state to the Cloud Server (Admin Bearer auth)
 * and Firestore (when signed in via Google), plus localStorage fallback — zero permission errors.
 */
export async function saveLightsOutState(
  enabled: boolean,
  updatedBy: string = 'Admin'
): Promise<{
  ok: boolean;
  syncedCloud: boolean;
  requiresAdminGoogleAuth?: boolean;
  config: LightsOutConfig;
  error?: string;
}> {
  const nowMs = Date.now();
  const cleanUpdater = (updatedBy || 'Admin').trim().slice(0, 120) || 'Admin';
  const payload: LightsOutConfig = {
    enabled: Boolean(enabled),
    updatedAt: new Date(nowMs).toISOString(),
    updatedBy: cleanUpdater,
    updatedAtMs: nowMs
  };

  cacheLightsOutConfigLocally(payload);

  void syncAdminSiteStateRequest('/api/site-state/lights-out', {
    enabled: payload.enabled,
    updatedBy: cleanUpdater
  }).catch(() => {});

  let firestoreSynced = false;
  let firestoreError: string | undefined;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const ref = doc(db, 'liveMaterialsConfig', LIGHTS_OUT_DOC_ID);
    await Promise.race([
      setDoc(ref, payload),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Cloud sync timeout')), 8000);
      })
    ]);
    firestoreSynced = true;
  } catch (err: any) {
    firestoreSynced = false;
    firestoreError = err?.message || 'Cloud sync failed. Check internet connection.';
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }

  return {
    ok: firestoreSynced,
    syncedCloud: firestoreSynced,
    config: payload,
    error: firestoreError
  };
}

import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  db,
  OperationType,
  handleFirestoreError
} from '../firebase/config';

export interface LightsOutConfig {
  enabled: boolean;
  updatedAt: string;
  updatedBy: string;
  updatedAtMs: number;
}

export const LIGHTS_OUT_STORAGE_KEY = 'sapro_lights_out_config_v1';
const LIGHTS_OUT_DOC_ID = 'lightsOutConfig';
const LIGHTS_OUT_PATH = `liveMaterialsConfig/${LIGHTS_OUT_DOC_ID}`;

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
      if (parsed) {
        cacheLightsOutConfigLocally(parsed);
        onUpdate(parsed);
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message : String(error);
      if (/permission|insufficient/i.test(msg)) {
        try {
          handleFirestoreError(error, OperationType.GET, LIGHTS_OUT_PATH);
        } catch {
          // Structured error logged; keep cached config so UI stays responsive
        }
      }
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

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    unsubSnapshot();
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

/**
 * Persists the live Lights Out maintenance shutdown state in Cloud Firestore (`liveMaterialsConfig/lightsOutConfig`).
 * Requires Admin Google Auth so Firestore confirms the change across all live devices without fake local toggles.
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


  const prev = getCachedLightsOutConfig();
  const nowMs = Date.now();
  const cleanUpdater = (updatedBy || 'Admin').trim().slice(0, 120) || 'Admin';
  const payload: LightsOutConfig = {
    enabled: Boolean(enabled),
    updatedAt: new Date(nowMs).toISOString(),
    updatedBy: cleanUpdater,
    updatedAtMs: nowMs
  };

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const ref = doc(db, 'liveMaterialsConfig', LIGHTS_OUT_DOC_ID);
    await Promise.race([
      setDoc(ref, payload),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Cloud sync timeout')), 15000);
      })
    ]);
    cacheLightsOutConfigLocally(payload);
    return { ok: true, syncedCloud: true, config: payload };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (/permission|insufficient/i.test(msg)) {
      try {
        handleFirestoreError(error, OperationType.WRITE, LIGHTS_OUT_PATH);
      } catch {
        // Logged structured FirestoreErrorInfo
      }
      return {
        ok: false,
        syncedCloud: false,
        config: prev,
        error: 'Cloud permission denied.'
      };
    }
    return {
      ok: false,
      syncedCloud: false,
      config: prev,
      error: 'Could not reach Cloud database to update Lights Out. Check internet and try again.'
    };
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

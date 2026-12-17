import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  db,
  OperationType,
  handleFirestoreError
} from '../firebase/config';

export interface SaProKeyCodeConfig {
  requireSaProKeyCode: boolean;
  updatedAt: string;
  updatedBy: string;
  updatedAtMs: number;
}

export const SA_PRO_KEYCODE_STORAGE_KEY = 'sapro_keycode_requirement_v1';
const SA_PRO_KEYCODE_DOC_ID = 'saProKeyCodeConfig';
const SA_PRO_KEYCODE_PATH = `liveMaterialsConfig/${SA_PRO_KEYCODE_DOC_ID}`;

const DEFAULT_CONFIG: SaProKeyCodeConfig = {
  requireSaProKeyCode: true,
  updatedAt: '',
  updatedBy: 'Default',
  updatedAtMs: 0
};

function sanitizeConfig(raw: unknown): SaProKeyCodeConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.requireSaProKeyCode !== 'boolean') return null;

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
    requireSaProKeyCode: obj.requireSaProKeyCode,
    updatedAt,
    updatedBy,
    updatedAtMs
  };
}

let inMemoryConfig: SaProKeyCodeConfig | null = null;

/**
 * Synchronous read of the last synced SA-PRO keycode requirement state.
 * Defaults to `true` (SA-PRO keycode required) until an admin turns it off.
 */
export function getCachedSaProKeyCodeConfig(): SaProKeyCodeConfig {
  if (inMemoryConfig) return inMemoryConfig;
  try {
    const raw = localStorage.getItem(SA_PRO_KEYCODE_STORAGE_KEY);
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

export function cacheSaProKeyCodeConfigLocally(config: SaProKeyCodeConfig): void {
  inMemoryConfig = config;
  try {
    localStorage.setItem(SA_PRO_KEYCODE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * Real-time Firestore + cross-tab listener on `liveMaterialsConfig/saProKeyCodeConfig`
 * so toggling the SA-PRO keycode requirement in the Admin Portal updates every live device instantly.
 */
export function subscribeToSaProKeyCodeConfig(
  onUpdate: (config: SaProKeyCodeConfig) => void
): () => void {
  const ref = doc(db, 'liveMaterialsConfig', SA_PRO_KEYCODE_DOC_ID);

  const unsubSnapshot = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        // Document not yet created: keep default (SA-PRO keycode ON)
        return;
      }
      const parsed = sanitizeConfig(snap.data());
      if (parsed) {
        cacheSaProKeyCodeConfigLocally(parsed);
        onUpdate(parsed);
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message : String(error);
      if (/permission|insufficient/i.test(msg)) {
        try {
          handleFirestoreError(error, OperationType.GET, SA_PRO_KEYCODE_PATH);
        } catch {
          // Structured error logged; keep cached config so UI stays responsive
        }
      }
    }
  );

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== SA_PRO_KEYCODE_STORAGE_KEY || !e.newValue) return;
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
 * Updates the live SA-PRO keycode requirement in Cloud Firestore (`liveMaterialsConfig/saProKeyCodeConfig`).
 * Only controls the SA-PRO access key prompt — Exclusive Content codes are completely separate.
 */
export async function saveSaProKeyCodeRequirement(
  requireSaProKeyCode: boolean,
  updatedBy: string = 'Admin'
): Promise<{
  ok: boolean;
  syncedCloud: boolean;
  requiresAdminGoogleAuth?: boolean;
  config: SaProKeyCodeConfig;
  error?: string;
}> {


  const prev = getCachedSaProKeyCodeConfig();
  const nowMs = Date.now();
  const cleanUpdater = (updatedBy || 'Admin').trim().slice(0, 120) || 'Admin';
  const payload: SaProKeyCodeConfig = {
    requireSaProKeyCode: Boolean(requireSaProKeyCode),
    updatedAt: new Date(nowMs).toISOString(),
    updatedBy: cleanUpdater,
    updatedAtMs: nowMs
  };

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const ref = doc(db, 'liveMaterialsConfig', SA_PRO_KEYCODE_DOC_ID);
    await Promise.race([
      setDoc(ref, payload),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Cloud sync timeout')), 15000);
      })
    ]);
    cacheSaProKeyCodeConfigLocally(payload);
    return { ok: true, syncedCloud: true, config: payload };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (/permission|insufficient/i.test(msg)) {
      try {
        handleFirestoreError(error, OperationType.WRITE, SA_PRO_KEYCODE_PATH);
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
      error: 'Could not reach Cloud database to update SA-PRO keycode setting. Check internet and try again.'
    };
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

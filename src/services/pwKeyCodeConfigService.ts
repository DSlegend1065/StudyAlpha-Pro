import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  db,
  OperationType,
  handleFirestoreError
} from '../firebase/config';

export interface PwKeyCodeConfig {
  requirePwKeyCode: boolean;
  updatedAt: string;
  updatedBy: string;
  updatedAtMs: number;
}

export const PW_KEYCODE_STORAGE_KEY = 'pw_keycode_requirement_v1';
const PW_KEYCODE_DOC_ID = 'pwKeyCodeConfig';
const PW_KEYCODE_PATH = `liveMaterialsConfig/${PW_KEYCODE_DOC_ID}`;

const DEFAULT_CONFIG: PwKeyCodeConfig = {
  requirePwKeyCode: true,
  updatedAt: '',
  updatedBy: 'Default',
  updatedAtMs: 0
};

function sanitizeConfig(raw: unknown): PwKeyCodeConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.requirePwKeyCode !== 'boolean') return null;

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
    requirePwKeyCode: obj.requirePwKeyCode,
    updatedAt,
    updatedBy,
    updatedAtMs
  };
}

let inMemoryConfig: PwKeyCodeConfig | null = null;

/**
 * Synchronous read of the last synced PW (Physics Wallah) keycode requirement state.
 * Defaults to `true` (PW keycode required on Project 45 / PW batches) until an admin turns it off.
 */
export function getCachedPwKeyCodeConfig(): PwKeyCodeConfig {
  if (inMemoryConfig) return inMemoryConfig;
  try {
    const raw = localStorage.getItem(PW_KEYCODE_STORAGE_KEY);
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

export function cachePwKeyCodeConfigLocally(config: PwKeyCodeConfig): void {
  inMemoryConfig = config;
  try {
    localStorage.setItem(PW_KEYCODE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * Real-time Firestore + cross-tab listener on `liveMaterialsConfig/pwKeyCodeConfig`
 * so toggling the PW keycode requirement in the Admin Portal updates every live device instantly.
 */
export function subscribeToPwKeyCodeConfig(
  onUpdate: (config: PwKeyCodeConfig) => void
): () => void {
  const ref = doc(db, 'liveMaterialsConfig', PW_KEYCODE_DOC_ID);

  const unsubSnapshot = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        // Document not yet created: keep default (PW keycode ON)
        return;
      }
      const parsed = sanitizeConfig(snap.data());
      if (parsed) {
        cachePwKeyCodeConfigLocally(parsed);
        onUpdate(parsed);
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message : String(error);
      if (/permission|insufficient/i.test(msg)) {
        try {
          handleFirestoreError(error, OperationType.GET, PW_KEYCODE_PATH);
        } catch {
          // Keep cached config so UI stays responsive
        }
      }
    }
  );

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== PW_KEYCODE_STORAGE_KEY || !e.newValue) return;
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
 * Updates the live PW (Physics Wallah) keycode requirement in Cloud Firestore (`liveMaterialsConfig/pwKeyCodeConfig`).
 * Independent from Next Toppers (`saProKeyCodeConfig`) while sharing the exact same 20,000 SA-PRO keycodes.
 */
export async function savePwKeyCodeRequirement(
  requirePwKeyCode: boolean,
  updatedBy: string = 'Admin'
): Promise<{
  ok: boolean;
  syncedCloud: boolean;
  requiresAdminGoogleAuth?: boolean;
  config: PwKeyCodeConfig;
  error?: string;
}> {


  const prev = getCachedPwKeyCodeConfig();
  const nowMs = Date.now();
  const cleanUpdater = (updatedBy || 'Admin').trim().slice(0, 120) || 'Admin';
  const payload: PwKeyCodeConfig = {
    requirePwKeyCode: Boolean(requirePwKeyCode),
    updatedAt: new Date(nowMs).toISOString(),
    updatedBy: cleanUpdater,
    updatedAtMs: nowMs
  };

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const ref = doc(db, 'liveMaterialsConfig', PW_KEYCODE_DOC_ID);
    await Promise.race([
      setDoc(ref, payload),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Cloud sync timeout')), 15000);
      })
    ]);
    cachePwKeyCodeConfigLocally(payload);
    return { ok: true, syncedCloud: true, config: payload };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (/permission|insufficient/i.test(msg)) {
      try {
        handleFirestoreError(error, OperationType.WRITE, PW_KEYCODE_PATH);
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
      error: 'Could not reach Cloud database to update PW keycode setting. Check internet and try again.'
    };
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

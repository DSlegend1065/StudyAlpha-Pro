import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  db,
  OperationType,
  handleFirestoreError
} from '../firebase/config';

export interface UserEntryRestartConfig {
  enabled: boolean;
  restartEpoch: number;
  triggeredAt: number;
  updatedAt: string;
  updatedBy: string;
  updatedAtMs: number;
}

export const USER_ENTRY_RESTART_STORAGE_KEY = 'sapro_user_entry_restart_config_v1';
export const ENTRY_RESTART_ACK_STORAGE_KEY = 'sapro_entry_restart_ack_ts_v1';
const USER_ENTRY_RESTART_DOC_ID = 'userEntryRestartConfig';
const USER_ENTRY_RESTART_PATH = `liveMaterialsConfig/${USER_ENTRY_RESTART_DOC_ID}`;

const DEFAULT_CONFIG: UserEntryRestartConfig = {
  enabled: false,
  restartEpoch: 0,
  triggeredAt: 0,
  updatedAt: '',
  updatedBy: 'Default',
  updatedAtMs: 0
};

function sanitizeConfig(raw: unknown): UserEntryRestartConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.enabled !== 'boolean') return null;

  const restartEpoch =
    typeof obj.restartEpoch === 'number' && Number.isFinite(obj.restartEpoch) && obj.restartEpoch >= 0
      ? Math.floor(obj.restartEpoch)
      : 0;
  const triggeredAt =
    typeof obj.triggeredAt === 'number' && Number.isFinite(obj.triggeredAt) && obj.triggeredAt >= 0
      ? obj.triggeredAt
      : 0;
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
    restartEpoch,
    triggeredAt,
    updatedAt,
    updatedBy,
    updatedAtMs
  };
}

let inMemoryConfig: UserEntryRestartConfig | null = null;
let lastLocalMutationAtMs = 0;

export function getEntryRestartAckTs(): number {
  try {
    const raw = localStorage.getItem(ENTRY_RESTART_ACK_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function setEntryRestartAckTs(ts: number): void {
  if (!Number.isFinite(ts) || ts <= 0) return;
  try {
    const prev = getEntryRestartAckTs();
    if (ts > prev) {
      localStorage.setItem(ENTRY_RESTART_ACK_STORAGE_KEY, String(ts));
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function getCachedUserEntryRestartConfig(): UserEntryRestartConfig {
  if (inMemoryConfig) return inMemoryConfig;
  try {
    const raw = localStorage.getItem(USER_ENTRY_RESTART_STORAGE_KEY);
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

export function cacheUserEntryRestartConfigLocally(config: UserEntryRestartConfig): void {
  inMemoryConfig = config;
  try {
    localStorage.setItem(USER_ENTRY_RESTART_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * Real-time Firestore + cross-tab listener on `liveMaterialsConfig/userEntryRestartConfig`.
 * Guards against stale snapshot rollbacks when the admin just toggled the switch locally.
 */
export function subscribeToUserEntryRestartConfig(
  onUpdate: (config: UserEntryRestartConfig) => void
): () => void {
  const ref = doc(db, 'liveMaterialsConfig', USER_ENTRY_RESTART_DOC_ID);

  const unsubSnapshot = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        return;
      }
      const parsed = sanitizeConfig(snap.data());
      if (!parsed) return;

      // Never let a stale cached snapshot revert a fresher local admin toggle
      if (
        inMemoryConfig &&
        lastLocalMutationAtMs > 0 &&
        parsed.updatedAtMs > 0 &&
        parsed.updatedAtMs < lastLocalMutationAtMs
      ) {
        return;
      }

      cacheUserEntryRestartConfigLocally(parsed);
      onUpdate(parsed);
    },
    (error) => {
      const msg = error instanceof Error ? error.message : String(error);
      if (/permission|insufficient/i.test(msg)) {
        try {
          handleFirestoreError(error, OperationType.GET, USER_ENTRY_RESTART_PATH);
        } catch {
          // Keep cached config so UI remains responsive
        }
      }
    }
  );

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== USER_ENTRY_RESTART_STORAGE_KEY || !e.newValue) return;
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
 * Persists the Admin Portal "Restart All Users Entry" toggle in Cloud Firestore and local cache.
 * Requires Admin Google Auth so Firestore confirms the change across all live devices.
 */
export async function saveUserEntryRestartState(
  enabled: boolean,
  updatedBy: string = 'Admin'
): Promise<{
  ok: boolean;
  syncedCloud: boolean;
  requiresAdminGoogleAuth?: boolean;
  config: UserEntryRestartConfig;
  error?: string;
}> {


  const prev = getCachedUserEntryRestartConfig();
  const nowMs = Date.now();
  const cleanUpdater = (updatedBy || 'Admin').trim().slice(0, 120) || 'Admin';

  const payload: UserEntryRestartConfig = {
    enabled: Boolean(enabled),
    restartEpoch: enabled ? Math.max(1, prev.restartEpoch + 1) : prev.restartEpoch,
    triggeredAt: enabled ? nowMs : prev.triggeredAt,
    updatedAt: new Date(nowMs).toISOString(),
    updatedBy: cleanUpdater,
    updatedAtMs: nowMs
  };

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    if (enabled) {
      // Acknowledge on this Admin device first so Admin never resets its own session on snapshot
      setEntryRestartAckTs(payload.triggeredAt);
    }
    const ref = doc(db, 'liveMaterialsConfig', USER_ENTRY_RESTART_DOC_ID);
    await Promise.race([
      setDoc(ref, payload),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Cloud sync timeout')), 15000);
      })
    ]);
    lastLocalMutationAtMs = nowMs;
    cacheUserEntryRestartConfigLocally(payload);
    return { ok: true, syncedCloud: true, config: payload };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (/permission|insufficient/i.test(msg)) {
      try {
        handleFirestoreError(error, OperationType.WRITE, USER_ENTRY_RESTART_PATH);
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
      error: 'Could not reach Cloud database to update entry restart mode. Check internet and try again.'
    };
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { getOrCreateRecognizedDeviceId } from './authAndDeviceService';
import { detectDeviceMetadata } from '../utils/deviceKeyVerification';
import { getPublicDeviceProfileIdentity } from './deviceProfileService';

export interface LiveDeviceRecord {
  deviceId: string;
  deviceName: string;
  os: string;
  browser: string;
  uiMode: 'varom' | 'old' | 'sudharshan' | 'pending';
  isActive: boolean;
  firstSeenAt: number;
  lastSeenAt: number;
  currentPage?: string;
  customName?: string;
}

const FIRST_SEEN_KEY = 'sapro_live_device_first_seen_v1';
const HEARTBEAT_DEDUPE_MS = 50_000;

let lastDeviceHeartbeatSig = '';
let lastDeviceHeartbeatAt = 0;

function sanitizeDocId(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 120);
  return cleaned || 'device_unknown';
}

function getOrSaveFirstSeenAt(now: number): number {
  try {
    const raw = localStorage.getItem(FIRST_SEEN_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= now) {
      return Math.floor(parsed);
    }
    localStorage.setItem(FIRST_SEEN_KEY, String(Math.floor(now)));
  } catch {
    // Ignore storage errors
  }
  return Math.floor(now);
}

/**
 * Publishes a genuine real-time heartbeat for this physical device into `liveDevices/{deviceId}`.
 * Stores hardware/OS/browser only — NEVER email, Gmail, or personal name.
 */
export async function upsertLiveDeviceHeartbeat(params: {
  uiMode: 'varom' | 'old' | 'sudharshan' | 'pending';
  isActive: boolean;
  currentPage?: string;
  force?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const meta = await detectDeviceMetadata().catch(() => null);
  if (!meta) return;

  const cleanName = (meta.deviceName || '').trim();
  if (!cleanName || cleanName.toLowerCase().includes('headless')) {
    return;
  }

  const deviceId = sanitizeDocId(getOrCreateRecognizedDeviceId());
  const normalizedUiMode: 'varom' | 'old' | 'sudharshan' | 'pending' =
    params.uiMode === 'old' || params.uiMode === 'sudharshan' || params.uiMode === 'pending'
      ? params.uiMode
      : 'varom';
  const cleanPage = (params.currentPage || 'Home').trim().slice(0, 80);
  const publicIdentity = getPublicDeviceProfileIdentity();
  const customName = publicIdentity.customName ? publicIdentity.customName.slice(0, 60) : '';

  const now = Date.now();
  const sig = `${deviceId}|${cleanName}|${customName}|${normalizedUiMode}|${params.isActive}|${cleanPage}`;
  if (!params.force && sig === lastDeviceHeartbeatSig && now - lastDeviceHeartbeatAt < HEARTBEAT_DEDUPE_MS) {
    return;
  }

  const payload: LiveDeviceRecord = {
    deviceId,
    deviceName: cleanName.slice(0, 160),
    os: (meta.os || 'OS').slice(0, 64),
    browser: (meta.browser || 'Browser').slice(0, 64),
    uiMode: normalizedUiMode,
    isActive: Boolean(params.isActive),
    firstSeenAt: getOrSaveFirstSeenAt(now),
    lastSeenAt: now,
    currentPage: cleanPage,
    ...(customName ? { customName } : {})
  };

  try {
    await setDoc(doc(db, 'liveDevices', deviceId), payload, { merge: true });
    lastDeviceHeartbeatSig = sig;
    lastDeviceHeartbeatAt = now;
  } catch (err) {
    console.debug('Live device heartbeat notice:', err);
  }
}

export function subscribeToAllLiveDevices(
  onUpdate: (devices: LiveDeviceRecord[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(
    collection(db, 'liveDevices'),
    orderBy('lastSeenAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: LiveDeviceRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Partial<LiveDeviceRecord>;
        if (!d || !d.deviceName) return;
        if (d.deviceName.toLowerCase().includes('headless')) return;
        list.push({
          deviceId: docSnap.id,
          deviceName: String(d.deviceName).trim().slice(0, 160),
          os: String(d.os || 'OS').trim().slice(0, 64),
          browser: String(d.browser || 'Browser').trim().slice(0, 64),
          uiMode:
            d.uiMode === 'old' || d.uiMode === 'sudharshan' || d.uiMode === 'pending'
              ? d.uiMode
              : 'varom',
          isActive: Boolean(d.isActive),
          firstSeenAt: typeof d.firstSeenAt === 'number' ? d.firstSeenAt : 0,
          lastSeenAt: typeof d.lastSeenAt === 'number' ? d.lastSeenAt : 0,
          currentPage: d.currentPage ? String(d.currentPage).slice(0, 80) : 'Home',
          customName: d.customName ? String(d.customName).trim().slice(0, 60) : undefined
        });
      });
      list.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
      onUpdate(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function removeLiveDeviceRecord(deviceId: string): Promise<void> {
  const safeId = sanitizeDocId(deviceId);
  await deleteDoc(doc(db, 'liveDevices', safeId));
}

export async function clearOfflineLiveDeviceRecords(
  devices: LiveDeviceRecord[],
  activeThresholdMs = 150_000
): Promise<number> {
  const now = Date.now();
  const offline = devices.filter((d) => !d.isActive || now - d.lastSeenAt >= activeThresholdMs);
  if (offline.length === 0) return 0;

  const batch = writeBatch(db);
  for (const dev of offline.slice(0, 400)) {
    batch.delete(doc(db, 'liveDevices', sanitizeDocId(dev.deviceId)));
  }
  await batch.commit();
  return Math.min(offline.length, 400);
}

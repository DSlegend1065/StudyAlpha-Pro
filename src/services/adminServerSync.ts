import type { CustomFolderRecord, StudyMaterial } from '../types';
import {
  fetchApiWithFallback,
  isStaticOnlyHostingOrigin,
  resolveLiveVoiceApiBase
} from '../utils/liveVoiceClient';

export interface ServerSiteStatePayload {
  ok?: boolean;
  unchanged?: boolean;
  revision: number;
  lightsOutConfig?: {
    enabled: boolean;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  streamWorkerConfig?: {
    workerBaseUrl: string;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  adminPasswordStatus?: {
    isCustomActive: boolean;
    passwordHint: string;
    updatedAt: string;
    updatedAtMs: number;
    updatedBy: string;
  };
  saProKeyCodeConfig?: {
    requireSaProKeyCode: boolean;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  pwKeyCodeConfig?: {
    requirePwKeyCode: boolean;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  userEntryRestartConfig?: {
    enabled: boolean;
    restartEpoch: number;
    triggeredAt: number;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  customFolders?: CustomFolderRecord[];
  folderDpOverrides?: Record<string, string>;
  customFoldersUpdatedAtMs?: number;
  overlayMaterials?: StudyMaterial[];
  deletedIds?: string[];
}

// Keep admin session token strictly in JS memory (never localStorage/sessionStorage)
let inMemoryAdminToken: string | null = null;
let inMemoryTokenExpiresAtMs = 0;

export function getAdminBearerToken(): string | null {
  if (!inMemoryAdminToken) return null;
  if (inMemoryTokenExpiresAtMs > 0 && Date.now() >= inMemoryTokenExpiresAtMs) {
    inMemoryAdminToken = null;
    inMemoryTokenExpiresAtMs = 0;
    return null;
  }
  return inMemoryAdminToken;
}

export function clearAdminBearerToken(): void {
  inMemoryAdminToken = null;
  inMemoryTokenExpiresAtMs = 0;
}

export async function unlockAdminSessionOnServer(
  pin: string,
  options?: { storeAdminToken?: boolean }
): Promise<{
  reachedServer: boolean;
  ok: boolean;
  message?: string;
}> {
  const storeAdminToken = options?.storeAdminToken !== false;
  if (typeof window === 'undefined' || isStaticOnlyHostingOrigin()) {
    return { reachedServer: false, ok: false };
  }

  try {
    const resp = await fetchApiWithFallback(
      '/api/admin/unlock',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin })
      },
      { perOriginTimeoutMs: 5000 }
    );

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) {
      return { reachedServer: false, ok: false };
    }

    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      expiresAtMs?: number;
      message?: string;
    };

    if (resp.ok && data.ok && typeof data.token === 'string' && data.token) {
      if (storeAdminToken) {
        inMemoryAdminToken = data.token;
        inMemoryTokenExpiresAtMs =
          typeof data.expiresAtMs === 'number'
            ? data.expiresAtMs
            : Date.now() + 23 * 60 * 60 * 1000;
      }
      return { reachedServer: true, ok: true };
    }

    return {
      reachedServer: true,
      ok: false,
      message: data.message || 'Invalid verification code.'
    };
  } catch {
    return { reachedServer: false, ok: false };
  }
}

export async function syncAdminSiteStateRequest<T = Record<string, unknown>>(
  path: string,
  body: unknown
): Promise<{ ok: boolean; syncedServer: boolean; data?: T }> {
  if (typeof window === 'undefined' || isStaticOnlyHostingOrigin()) {
    return { ok: false, syncedServer: false };
  }

  const token = getAdminBearerToken();
  if (!token) {
    return { ok: false, syncedServer: false };
  }

  try {
    const resp = await fetchApiWithFallback(
      path,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body)
      },
      { perOriginTimeoutMs: 7000 }
    );

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !ct.includes('application/json')) {
      return { ok: false, syncedServer: false };
    }

    const data = (await resp.json().catch(() => ({}))) as T;
    return { ok: true, syncedServer: true, data };
  } catch {
    return { ok: false, syncedServer: false };
  }
}

export async function uploadDeviceFileToServer(params: {
  fileId: string;
  fileName: string;
  mimeType: string;
  fileType: 'video' | 'photo' | 'pdf';
  dataBase64: string;
}): Promise<{ ok: boolean; cloudUrl?: string }> {
  const res = await syncAdminSiteStateRequest<{ ok?: boolean; cloudUrl?: string }>(
    '/api/site-state/files',
    params
  );
  if (res.ok && res.data?.cloudUrl) {
    return { ok: true, cloudUrl: res.data.cloudUrl };
  }
  return { ok: false };
}

export async function fetchServerSiteState(
  sinceRevision?: number
): Promise<ServerSiteStatePayload | null> {
  if (typeof window === 'undefined' || isStaticOnlyHostingOrigin()) {
    return null;
  }

  const qs =
    typeof sinceRevision === 'number' && sinceRevision > 0 ? `?since=${sinceRevision}` : '';
  try {
    const resp = await fetchApiWithFallback(
      `/api/site-state${qs}`,
      { method: 'GET', cache: 'no-store' },
      { perOriginTimeoutMs: 5000 }
    );
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !ct.includes('application/json')) return null;
    const payload = (await resp.json().catch(() => null)) as ServerSiteStatePayload | null;
    return payload && payload.ok ? payload : null;
  } catch {
    return null;
  }
}

export function subscribeServerSiteState(
  onUpdate: (state: ServerSiteStatePayload) => void
): () => void {
  if (typeof window === 'undefined' || isStaticOnlyHostingOrigin()) {
    return () => {};
  }

  let active = true;
  let lastRevision = 0;
  let sse: EventSource | null = null;
  let sseConnected = false;

  const handlePayload = (payload: ServerSiteStatePayload | null) => {
    if (!active || !payload || !payload.ok || payload.unchanged) return;
    if (typeof payload.revision === 'number' && payload.revision > lastRevision) {
      lastRevision = payload.revision;
      onUpdate(payload);
    } else if (lastRevision === 0) {
      lastRevision = payload.revision || 1;
      onUpdate(payload);
    }
  };

  void fetchServerSiteState().then(handlePayload);

  try {
    const base = resolveLiveVoiceApiBase();
    sse = new EventSource(`${base}/api/site-state/events`);
    sse.addEventListener('site-state', (ev) => {
      sseConnected = true;
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as ServerSiteStatePayload;
        handlePayload(parsed);
      } catch {}
    });
    sse.onerror = () => {
      sseConnected = false;
    };
  } catch {
    sse = null;
  }

  const pollIfNeeded = () => {
    if (!active) return;
    if (sseConnected && sse?.readyState === EventSource.OPEN) return;
    void fetchServerSiteState(lastRevision).then(handlePayload);
  };

  const pollTimer = window.setInterval(pollIfNeeded, 8000);
  const onFocusOrVisible = () => {
    if (document.visibilityState === 'hidden') return;
    void fetchServerSiteState(lastRevision).then(handlePayload);
  };

  window.addEventListener('focus', onFocusOrVisible);
  document.addEventListener('visibilitychange', onFocusOrVisible);

  return () => {
    active = false;
    window.clearInterval(pollTimer);
    window.removeEventListener('focus', onFocusOrVisible);
    document.removeEventListener('visibilitychange', onFocusOrVisible);
    if (sse) {
      try {
        sse.close();
      } catch {}
    }
  };
}

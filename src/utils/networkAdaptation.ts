export type AdaptiveQualityTarget = 'auto' | '360p' | '480p';

export interface NetworkAdaptationState {
  isSlowNetwork: boolean;
  isVerySlowNetwork: boolean;
  saveData: boolean;
  effectiveType: string;
  downlinkMbps: number;
  rttMs: number;
  recommendedQuality: AdaptiveQualityTarget;
}

interface NetworkInfoLike {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

let runtimeSlowSignalUntil = 0;

function getConnectionObject(): NetworkInfoLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NetworkInfoLike;
    mozConnection?: NetworkInfoLike;
    webkitConnection?: NetworkInfoLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

export function markRuntimeSlowConnection(durationMs = 5 * 60 * 1000): void {
  runtimeSlowSignalUntil = Math.max(runtimeSlowSignalUntil, Date.now() + durationMs);
}

export function getNetworkAdaptationState(): NetworkAdaptationState {
  const conn = getConnectionObject();
  const saveData = Boolean(conn?.saveData);
  const effectiveType = String(conn?.effectiveType || '').toLowerCase();
  const downlinkMbps = Number(conn?.downlink || 0);
  const rttMs = Number(conn?.rtt || 0);
  const hasRuntimeSlow = Date.now() < runtimeSlowSignalUntil;

  const isVerySlowNetwork =
    saveData ||
    effectiveType === 'slow-2g' ||
    effectiveType === '2g' ||
    (downlinkMbps > 0 && downlinkMbps < 0.85) ||
    rttMs >= 750;

  const isSlowNetwork =
    isVerySlowNetwork ||
    hasRuntimeSlow ||
    effectiveType === '3g' ||
    (downlinkMbps > 0 && downlinkMbps < 2.4) ||
    rttMs >= 360;

  const recommendedQuality: AdaptiveQualityTarget = isVerySlowNetwork
    ? '360p'
    : isSlowNetwork
    ? '480p'
    : 'auto';

  return {
    isSlowNetwork,
    isVerySlowNetwork,
    saveData,
    effectiveType,
    downlinkMbps,
    rttMs,
    recommendedQuality
  };
}

export function isSlowConnection(): boolean {
  return getNetworkAdaptationState().isSlowNetwork;
}

export function isVerySlowConnection(): boolean {
  return getNetworkAdaptationState().isVerySlowNetwork;
}

export function subscribeNetworkAdaptation(
  listener: (state: NetworkAdaptationState) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const conn = getConnectionObject();
  const notify = () => listener(getNetworkAdaptationState());

  conn?.addEventListener?.('change', notify);
  window.addEventListener('online', notify);
  return () => {
    conn?.removeEventListener?.('change', notify);
    window.removeEventListener('online', notify);
  };
}

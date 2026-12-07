import {
  AnimationTier,
  applyAdaptiveDeviceMode,
  detectAndApplyDeviceOptimizations,
  getCachedDeviceProfile
} from '../utils/deviceAdapter';
import { isAnyModalScrollLocked } from '../utils/useModalScrollLock';
import { resolveLiveVoiceApiBase } from '../utils/liveVoiceClient';

export interface RuntimeOptimizationState {
  animationTier: AnimationTier;
  enableBackdropBlur: boolean;
  enableAmbientOrbs: boolean;
  viewportRootMargin: string;
  prefetchBatchSize: number;
  notesSyncDebounceMs: number;
}

type Subscriber = (state: RuntimeOptimizationState) => void;

const subscribers = new Set<Subscriber>();
const recentErrorBuffer: string[] = [];
const diagnosedSignatures = new Map<string, number>();

let initialized = false;
let bgApiBackoffUntil = 0;
let lastOptimizeKey = '';
let state: RuntimeOptimizationState = buildInitialState();

function isBgApiCoolingDown(): boolean {
  return Date.now() < bgApiBackoffUntil;
}

function triggerBgApiBackoff(): void {
  bgApiBackoffUntil = Date.now() + 30_000;
}

function buildInitialState(): RuntimeOptimizationState {
  const profile = getCachedDeviceProfile();
  return {
    animationTier: profile.animationTier,
    enableBackdropBlur: profile.enableBackdropBlur,
    enableAmbientOrbs: profile.enableAmbientOrbs,
    viewportRootMargin: profile.isLowEnd ? '80px 0px' : '160px 0px',
    prefetchBatchSize: profile.isLowEnd || profile.saveData ? 2 : profile.animationTier === 'full' ? 5 : 3,
    notesSyncDebounceMs: profile.isLowEnd ? 280 : 160
  };
}

function notifySubscribers() {
  subscribers.forEach((cb) => {
    try {
      cb(state);
    } catch {}
  });
}

export function getRuntimeOptimizationState(): RuntimeOptimizationState {
  return state;
}

export function subscribeRuntimeOptimization(cb: Subscriber): () => void {
  subscribers.add(cb);
  cb(state);
  return () => {
    subscribers.delete(cb);
  };
}

function applySilentHealingDirectives(
  directives: Array<{ target: string; action: string }> = []
) {
  for (const dir of directives) {
    const action = (dir.action || '').toLowerCase();
    if (action.includes('downgrade') || action.includes('calm')) {
      applyAdaptiveDeviceMode({
        animationTier: 'calm',
        enableBackdropBlur: false,
        enableAmbientOrbs: false
      });
    } else if (action.includes('reset_scroll')) {
      try {
        if (!isAnyModalScrollLocked()) {
          document.documentElement.classList.remove('modal-open');
          document.body.classList.remove('modal-open');
          document.body.style.overflow = '';
          document.documentElement.style.overflow = '';
        }
      } catch {}
    } else if (action.includes('compact') || action.includes('clear_stale')) {
      try {
        // Safely prune obsolete legacy storage keys if storage is crowded
        ['study_alpha_legacy_tmp', 'study_alpha_old_cache'].forEach((k) => {
          localStorage.removeItem(k);
        });
      } catch {}
    }
  }
}

export async function runSilentRuntimeOptimization(context?: {
  uiMode?: string;
  activeMaterialType?: string | null;
  notesCount?: number;
}): Promise<void> {
  if (typeof window === 'undefined' || isBgApiCoolingDown()) return;

  const profile = getCachedDeviceProfile();
  const key = JSON.stringify({
    tier: profile.animationTier,
    conn: profile.effectiveType,
    save: profile.saveData,
    ui: context?.uiMode || 'varom',
    mat: context?.activeMaterialType || 'none',
    errs: recentErrorBuffer.length
  });

  if (key === lastOptimizeKey && recentErrorBuffer.length === 0) return;
  lastOptimizeKey = key;

  let timeoutId: number | null = null;
  try {
    const controller = new AbortController();
    timeoutId = window.setTimeout(() => controller.abort(), 5500);
    const apiBase = resolveLiveVoiceApiBase();

    const res = await fetch(`${apiBase}/api/bg/optimize-runtime`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        device: {
          deviceMemoryGb: profile.deviceMemoryGb,
          hardwareConcurrency: profile.hardwareConcurrency,
          dpr: profile.devicePixelRatio,
          effectiveType: profile.effectiveType,
          saveData: profile.saveData,
          isTouchDevice: profile.isTouchDevice,
          prefersReducedMotion: profile.hasReducedMotion
        },
        context: {
          uiMode: context?.uiMode || 'varom',
          activeMaterialType: context?.activeMaterialType || null,
          notesCount: context?.notesCount || 0
        },
        errors: recentErrorBuffer.splice(0, 6)
      })
    });

    if (timeoutId !== null) window.clearTimeout(timeoutId);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('application/json')) {
      triggerBgApiBackoff();
      return;
    }

    const data = await res.json();
    if (!data || typeof data !== 'object') return;

    const nextTier: AnimationTier =
      data.animationTier === 'full' || data.animationTier === 'balanced' || data.animationTier === 'calm'
        ? data.animationTier
        : state.animationTier;

    const nextBlur =
      typeof data.enableBackdropBlur === 'boolean' ? data.enableBackdropBlur : state.enableBackdropBlur;
    const nextOrbs =
      typeof data.enableAmbientOrbs === 'boolean' ? data.enableAmbientOrbs : state.enableAmbientOrbs;

    applyAdaptiveDeviceMode({
      animationTier: nextTier,
      enableBackdropBlur: nextBlur,
      enableAmbientOrbs: nextOrbs
    });

    state = {
      animationTier: nextTier,
      enableBackdropBlur: nextBlur,
      enableAmbientOrbs: nextOrbs,
      viewportRootMargin:
        typeof data.viewportRootMargin === 'string' && data.viewportRootMargin.includes('px')
          ? data.viewportRootMargin
          : state.viewportRootMargin,
      prefetchBatchSize:
        typeof data.prefetchBatchSize === 'number'
          ? Math.max(1, Math.min(6, Math.round(data.prefetchBatchSize)))
          : state.prefetchBatchSize,
      notesSyncDebounceMs:
        typeof data.notesSyncDebounceMs === 'number'
          ? Math.max(120, Math.min(600, Math.round(data.notesSyncDebounceMs)))
          : state.notesSyncDebounceMs
    };

    if (Array.isArray(data.healingDirectives)) {
      applySilentHealingDirectives(data.healingDirectives);
    }

    notifySubscribers();
  } catch {
    // Completely silent in background — never surface background optimization network errors to UI
  }
}

export async function reportSilentGlitch(
  category: 'runtime' | 'media' | 'notes' | 'images',
  message: string,
  metadata?: Record<string, unknown>
): Promise<{
  recoveryAction?: string;
  shouldDowngradeEffects?: boolean;
  retryDelayMs?: number;
} | null> {
  if (typeof window === 'undefined' || !message || isBgApiCoolingDown()) return null;

  const signature = `${category}:${message.slice(0, 120)}`;
  const lastSeen = diagnosedSignatures.get(signature) || 0;
  if (Date.now() - lastSeen < 5 * 60 * 1000) {
    return null;
  }
  diagnosedSignatures.set(signature, Date.now());
  recentErrorBuffer.push(signature);
  if (recentErrorBuffer.length > 10) recentErrorBuffer.shift();

  let timeoutId: number | null = null;
  try {
    const controller = new AbortController();
    timeoutId = window.setTimeout(() => controller.abort(), 6000);
    const apiBase = resolveLiveVoiceApiBase();
    const res = await fetch(`${apiBase}/api/bg/diagnose-glitch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ category, message: message.slice(0, 400), metadata: metadata || {} })
    });
    if (timeoutId !== null) window.clearTimeout(timeoutId);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('application/json')) {
      triggerBgApiBackoff();
      return null;
    }
    const diagnosis = await res.json();
    if (diagnosis?.shouldDowngradeEffects) {
      applyAdaptiveDeviceMode({
        animationTier: 'calm',
        enableBackdropBlur: false,
        enableAmbientOrbs: false
      });
      state = {
        ...state,
        animationTier: 'calm',
        enableBackdropBlur: false,
        enableAmbientOrbs: false
      };
      notifySubscribers();
    }
    if (diagnosis?.recoveryAction) {
      applySilentHealingDirectives([{ target: category, action: diagnosis.recoveryAction }]);
    }
    return diagnosis;
  } catch {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
    return null;
  }
}

export function initSilentBackgroundOptimizer(uiMode: string = 'varom'): () => void {
  if (typeof window === 'undefined') return () => {};

  detectAndApplyDeviceOptimizations();
  state = buildInitialState();
  notifySubscribers();

  if (initialized) return () => {};
  initialized = true;

  const onWindowError = (ev: ErrorEvent) => {
    const msg = ev?.message || 'Unhandled script error';
    if (msg.includes('ResizeObserver') || msg.includes('WebSocket')) return;
    reportSilentGlitch('runtime', msg, {
      source: ev.filename ? ev.filename.split('/').pop() : undefined
    }).catch(() => {});
  };

  const onUnhandledRejection = (ev: PromiseRejectionEvent) => {
    const reason = (ev?.reason as { message?: string })?.message || String(ev?.reason || '');
    if (!reason || reason.includes('AbortError') || reason.includes('WebSocket')) return;
    reportSilentGlitch('runtime', reason).catch(() => {});
  };

  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  const scheduleRun = () => {
    runSilentRuntimeOptimization({ uiMode }).catch(() => {});
  };

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(scheduleRun, { timeout: 1400 });
  } else {
    window.setTimeout(scheduleRun, 450);
  }

  return () => {
    initialized = false;
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
  };
}

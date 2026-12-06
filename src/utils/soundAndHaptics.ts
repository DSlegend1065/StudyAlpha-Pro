export type HapticType = 'tick' | 'light' | 'medium' | 'heavy' | 'rubberband' | 'success' | 'error';

export function triggerHaptic(type: HapticType = 'light', enabled = true) {
  if (!enabled || typeof window === 'undefined' || !('vibrate' in navigator)) return;
  try {
    if (type === 'tick') navigator.vibrate(4);
    else if (type === 'light') navigator.vibrate(8);
    else if (type === 'medium') navigator.vibrate(18);
    else if (type === 'rubberband') navigator.vibrate([6, 12, 6]);
    else if (type === 'heavy') navigator.vibrate(32);
    else if (type === 'success') navigator.vibrate([12, 24, 18]);
    else if (type === 'error') navigator.vibrate([25, 35, 25, 35]);
  } catch {
    // Ignore vibration failures on unsupported permissions or devices
  }
}

let sharedAudioCtx: AudioContext | null = null;
let lastWaterDropAt = 0;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  }
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  sharedAudioCtx = new AudioContextClass();
  return sharedAudioCtx;
}

/**
 * Synthesizes a soothing, realistic liquid water droplet sound (pure sine upward pitch inflection + harmonic resonance)
 * with zero external audio file latency.
 */
function playSoftWaterDrop(ctx: AudioContext, now: number, variant: 'click' | 'pop' = 'click') {
  const oscMain = ctx.createOscillator();
  const oscHarmonic = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gainMain = ctx.createGain();
  const gainHarmonic = ctx.createGain();

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2400, now);

  oscMain.type = 'sine';
  oscHarmonic.type = 'sine';

  if (variant === 'pop') {
    // Slightly fuller water bloop for folder/modal opens
    oscMain.frequency.setValueAtTime(340, now);
    oscMain.frequency.exponentialRampToValueAtTime(1180, now + 0.072);

    oscHarmonic.frequency.setValueAtTime(680, now + 0.01);
    oscHarmonic.frequency.exponentialRampToValueAtTime(1640, now + 0.078);

    gainMain.gain.setValueAtTime(0.001, now);
    gainMain.gain.linearRampToValueAtTime(0.085, now + 0.008);
    gainMain.gain.exponentialRampToValueAtTime(0.0008, now + 0.082);

    gainHarmonic.gain.setValueAtTime(0.001, now + 0.01);
    gainHarmonic.gain.linearRampToValueAtTime(0.032, now + 0.018);
    gainHarmonic.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

    oscMain.connect(gainMain);
    oscHarmonic.connect(gainHarmonic);
    gainMain.connect(filter);
    gainHarmonic.connect(filter);
    filter.connect(ctx.destination);

    oscMain.start(now);
    oscMain.stop(now + 0.085);
    oscHarmonic.start(now + 0.01);
    oscHarmonic.stop(now + 0.088);
  } else {
    // Crisp, soft water droplet for button/card taps
    oscMain.frequency.setValueAtTime(420, now);
    oscMain.frequency.exponentialRampToValueAtTime(1260, now + 0.058);

    oscHarmonic.frequency.setValueAtTime(840, now + 0.008);
    oscHarmonic.frequency.exponentialRampToValueAtTime(1780, now + 0.064);

    gainMain.gain.setValueAtTime(0.001, now);
    gainMain.gain.linearRampToValueAtTime(0.072, now + 0.006);
    gainMain.gain.exponentialRampToValueAtTime(0.0008, now + 0.066);

    gainHarmonic.gain.setValueAtTime(0.001, now + 0.008);
    gainHarmonic.gain.linearRampToValueAtTime(0.025, now + 0.014);
    gainHarmonic.gain.exponentialRampToValueAtTime(0.0008, now + 0.068);

    oscMain.connect(gainMain);
    oscHarmonic.connect(gainHarmonic);
    gainMain.connect(filter);
    gainHarmonic.connect(filter);
    filter.connect(ctx.destination);

    oscMain.start(now);
    oscMain.stop(now + 0.068);
    oscHarmonic.start(now + 0.008);
    oscHarmonic.stop(now + 0.07);
  }
}

export function playSound(
  type: 'click' | 'pop' | 'water' | 'success' | 'error' | 'delete' = 'click',
  enabled = true
) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const perfNow = performance.now();
    if ((type === 'click' || type === 'pop' || type === 'water') && perfNow - lastWaterDropAt < 75) {
      return;
    }
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'click' || type === 'water') {
      lastWaterDropAt = perfNow;
      playSoftWaterDrop(ctx, now, 'click');
      return;
    }
    if (type === 'pop') {
      lastWaterDropAt = perfNow;
      playSoftWaterDrop(ctx, now, 'pop');
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'success') {
      playSoftWaterDrop(ctx, now, 'pop');
      osc.frequency.setValueAtTime(587.33, now + 0.04);
      osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.16);
      gain.gain.setValueAtTime(0.055, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.start(now + 0.04);
      osc.stop(now + 0.17);
    } else if (type === 'error') {
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.setValueAtTime(180, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (type === 'delete') {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.1);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  } catch {
    // Audio Context might require user interaction gesture
  }
}

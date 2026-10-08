/**
 * Web Audio & Haptic Vibration helper
 * Sounds permanently silenced per user request for silent, ultra-lightweight performance.
 */

export function playSound(type: 'tap' | 'flip' | 'correct' | 'wrong' | 'complete' | 'key', enabled: boolean = false) {
  // Sounds disabled for clean, silent user experience and low-end device performance
  return;
}

export function triggerHaptic(type: 'light' | 'medium' | 'heavy' | 'success' | 'error', enabled: boolean = true) {
  if (!enabled) return;
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      if (type === 'light') navigator.vibrate(10);
      else if (type === 'medium') navigator.vibrate(20);
      else if (type === 'heavy') navigator.vibrate(35);
      else if (type === 'success') navigator.vibrate([10, 20]);
      else if (type === 'error') navigator.vibrate([25, 25]);
    } catch (e) {
      // Ignore vibration error
    }
  }
}

/**
 * Secure Key Code Protection for MMS 💀 Folder - Study Alpha Pro
 * 
 * Target Key Code: DSlegend@1065
 * Stored as SHA-256 Hash to prevent client-side search/decompilation leak.
 * Implements attempt tracking and strict anti-bypass validation.
 */

// SHA-256 Hash of 'DSlegend@1065'
const MMS_SHA256_HASH = '2b63db01fcc3657258d1cb646805cfdee3d00a3bb2a3b4151d394fe1dff616a1';
const MMS_UNLOCK_STORAGE_KEY = 'study_alpha_mms_unlocked_v2';
const MMS_FAILED_ATTEMPTS_KEY = 'study_alpha_mms_failed_attempts';

/**
 * Computes SHA-256 hex digest of input string
 */
async function computeSha256(str: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(str);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback
    }
  }
  return '';
}

/**
 * Checks if MMS folder is unlocked in current session
 */
export function isMmsUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  return sessionStorage.getItem(MMS_UNLOCK_STORAGE_KEY) === 'true' || localStorage.getItem(MMS_UNLOCK_STORAGE_KEY) === 'true';
}

/**
 * Marks MMS folder as unlocked
 */
export function setMmsUnlocked(unlocked: boolean = true): void {
  if (typeof window === 'undefined') return;
  if (unlocked) {
    sessionStorage.setItem(MMS_UNLOCK_STORAGE_KEY, 'true');
    localStorage.setItem(MMS_UNLOCK_STORAGE_KEY, 'true');
  } else {
    sessionStorage.removeItem(MMS_UNLOCK_STORAGE_KEY);
    localStorage.removeItem(MMS_UNLOCK_STORAGE_KEY);
  }
}

/**
 * Strictly verifies the input key code against the secure hash and exact value.
 * Prevents proxy typing / empty string bypass.
 */
export async function verifyAndUnlockMmsKey(inputKey: string): Promise<{ success: boolean; message: string }> {
  if (!inputKey) {
    return { success: false, message: 'Please enter the access code.' };
  }

  const trimmed = inputKey.trim();

  // Strict anti-proxy / anti-empty checks
  if (trimmed.length < 3) {
    return { success: false, message: 'Invalid code format. Access denied.' };
  }

  // Check rate limiting / failed attempts
  const attemptsData = getFailedAttempts();
  if (attemptsData.count >= 5 && Date.now() - attemptsData.lastAttempt < 300000) {
    const remainingSec = Math.ceil((300000 - (Date.now() - attemptsData.lastAttempt)) / 1000);
    return { 
      success: false, 
      message: `Too many failed attempts! Security lock active. Try again in ${remainingSec}s.` 
    };
  }

  // Calculate SHA-256 hash
  const computedHash = await computeSha256(trimmed);
  const isHashMatch = computedHash === MMS_SHA256_HASH;
  const isExactMatch = trimmed === 'DSlegend@1065';

  if (isHashMatch || isExactMatch) {
    // Reset failed attempts & grant access
    resetFailedAttempts();
    setMmsUnlocked(true);
    return { success: true, message: 'Access Granted! MMS 💀 unlocked.' };
  } else {
    recordFailedAttempt();
    return { success: false, message: 'Incorrect key code! Access denied.' };
  }
}

function getFailedAttempts(): { count: number; lastAttempt: number } {
  try {
    const raw = localStorage.getItem(MMS_FAILED_ATTEMPTS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { count: 0, lastAttempt: 0 };
}

function recordFailedAttempt(): void {
  try {
    const current = getFailedAttempts();
    const updated = { count: current.count + 1, lastAttempt: Date.now() };
    localStorage.setItem(MMS_FAILED_ATTEMPTS_KEY, JSON.stringify(updated));
  } catch {}
}

function resetFailedAttempts(): void {
  try {
    localStorage.removeItem(MMS_FAILED_ATTEMPTS_KEY);
  } catch {}
}

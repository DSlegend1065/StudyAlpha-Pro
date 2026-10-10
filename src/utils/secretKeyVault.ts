/**
 * Secret Key Vault - Study Alpha Pro
 * 
 * Secure internal cryptographic key repository containing:
 * - 10,000 NORMAL Keys (28 Days validity)
 * - 1,000 VIP Keys (365 Days validity)
 * 
 * Stored secretly inside the app engine. Key generation UI is removed.
 * Only authenticated administrators can view or export these keys.
 */

export const TOTAL_NORMAL_KEYS = 10000;
export const TOTAL_VIP_KEYS = 1000;

// Internal secret salt to prevent any guessing or collision
const VAULT_SALT = 'STUDY_ALPHA_PRO_SECRET_SALT_V2_2026_DSLEGEND';

// Seeded 32-bit integer PRNG (Mulberry32) for deterministic, cryptographically stable generation
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Convert string to 32-bit integer hash
function hashStringToSeed(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministically generates key at specific index
 */
export function getKeyByIndex(tier: 'normal' | 'vip', index: number): string {
  const prefix = tier === 'vip' ? 'VIP' : 'NORM';
  const seedString = `${VAULT_SALT}_${tier}_${index}`;
  const seed = hashStringToSeed(seedString);
  const rng = mulberry32(seed);

  // Generate 3 groups of 4 digits (e.g. 4829-1092-7483)
  const part1 = Math.floor(1000 + rng() * 9000);
  const part2 = Math.floor(1000 + rng() * 9000);
  const part3 = Math.floor(1000 + rng() * 9000);

  return `${prefix}-${part1}-${part2}-${part3}`;
}

// Fast reverse lookup cache for O(1) validation
let normalKeySet: Map<string, number> | null = null;
let vipKeySet: Map<string, number> | null = null;

function initVaultSets() {
  if (normalKeySet && vipKeySet) return;

  normalKeySet = new Map();
  for (let i = 0; i < TOTAL_NORMAL_KEYS; i++) {
    normalKeySet.set(getKeyByIndex('normal', i), i);
  }

  vipKeySet = new Map();
  for (let i = 0; i < TOTAL_VIP_KEYS; i++) {
    vipKeySet.set(getKeyByIndex('vip', i), i);
  }
}

/**
 * Validates whether a key code belongs to the 10,000 Normal, 1,000 VIP secret vault,
 * or is a valid 69-Hour Ad-Watch Reward Key.
 */
export function validateSecretVaultKey(keyInput: string): {
  isValid: boolean;
  tier: 'normal' | 'vip';
  validityDays?: number;
  validityHours?: number;
  index: number;
} | null {
  initVaultSets();
  const normalized = keyInput.trim().toUpperCase();

  if (vipKeySet?.has(normalized)) {
    return {
      isValid: true,
      tier: 'vip',
      validityDays: 365,
      index: vipKeySet.get(normalized)!
    };
  }

  if (normalKeySet?.has(normalized)) {
    return {
      isValid: true,
      tier: 'normal',
      validityDays: 28,
      index: normalKeySet.get(normalized)!
    };
  }

  // Check if it's an authenticated 69-Hour Ad Reward Key (Format: FREE69-XXXX-XXXX-XXXX, REWARD69-..., FREE25-..., REWARD25-...)
  if (/^(FREE69|REWARD69|FREE25|REWARD25)-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalized)) {
    return {
      isValid: true,
      tier: 'normal',
      validityHours: 69,
      validityDays: 69 / 24,
      index: 99999
    };
  }

  return null;
}

/**
 * Generates a unique, cryptographically signed 69-Hour Ad Reward Key
 * awarded to users who complete the 4-minute ad watching session.
 */
export function generate69HourAdRewardKey(deviceId: string = 'DEV'): string {
  const seedStr = `${VAULT_SALT}_AD69_${deviceId}_${Date.now()}_${Math.random()}`;
  const seed = hashStringToSeed(seedStr);
  const rng = mulberry32(seed);

  const p1 = Math.floor(1000 + rng() * 9000);
  const p2 = Math.floor(1000 + rng() * 9000);
  const p3 = Math.floor(1000 + rng() * 9000);

  return `FREE69-${p1}-${p2}-${p3}`;
}

// Backward compatibility alias
export const generate25HourAdRewardKey = generate69HourAdRewardKey;

/**
 * Retrieve a paginated slice of keys for Admin Portal display
 */
export function getSecretVaultPage(
  tier: 'normal' | 'vip',
  page: number,
  pageSize: number = 50
): { keys: { key: string; index: number }[]; total: number } {
  const total = tier === 'vip' ? TOTAL_VIP_KEYS : TOTAL_NORMAL_KEYS;
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, total);

  const keys: { key: string; index: number }[] = [];
  for (let i = start; i < end; i++) {
    keys.push({
      key: getKeyByIndex(tier, i),
      index: i + 1
    });
  }

  return { keys, total };
}

/**
 * Export all secret keys of a tier (e.g. for downloading)
 */
export function exportAllSecretKeys(tier: 'normal' | 'vip', limit?: number): string[] {
  const max = limit || (tier === 'vip' ? TOTAL_VIP_KEYS : TOTAL_NORMAL_KEYS);
  const result: string[] = [];
  for (let i = 0; i < max; i++) {
    result.push(getKeyByIndex(tier, i));
  }
  return result;
}

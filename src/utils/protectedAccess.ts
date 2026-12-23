import { CustomFolderRecord } from '../types';

const MISSION_JEET_UNLOCK_KEY = 'sapro_mission_jeet_unlocked_v1';
const ONLINE_MCQ_UNLOCK_KEY = 'sapro_online_mcq_unlocked_v1';

let memMissionJeetUnlocked = false;
let memOnlineMcqUnlocked = false;

export function isMissionJeetFolderMatch(raw?: string | null): boolean {
  if (!raw) return false;
  const compact = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
  return compact.includes('missionjeet');
}

export function isMissionJeetTarget(
  targetId: string | null | undefined,
  customFolders: CustomFolderRecord[],
  fallbackTitle?: string
): boolean {
  if (isMissionJeetFolderMatch(targetId) || isMissionJeetFolderMatch(fallbackTitle)) {
    return true;
  }
  const cleanId = (targetId || '').trim().toLowerCase();
  if (!cleanId || cleanId === 'root') return false;

  const visited = new Set<string>();
  let cursor = cleanId;
  let depth = 0;

  while (cursor && !visited.has(cursor) && depth < 8) {
    visited.add(cursor);
    depth += 1;
    const folder = customFolders.find((f) => f.id.trim().toLowerCase() === cursor);
    if (!folder) break;
    if (isMissionJeetFolderMatch(folder.id) || isMissionJeetFolderMatch(folder.title)) {
      return true;
    }
    const parent = (folder.parentId || '').trim().toLowerCase();
    if (!parent || parent === 'root') break;
    if (isMissionJeetFolderMatch(parent)) return true;
    cursor = parent;
  }

  return false;
}

export function isMissionJeetUnlocked(): boolean {
  if (memMissionJeetUnlocked) return true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const val = window.sessionStorage.getItem(MISSION_JEET_UNLOCK_KEY) === 'true';
      if (val) memMissionJeetUnlocked = true;
      return val;
    }
  } catch {}
  return false;
}

export function unlockMissionJeetSession(): void {
  memMissionJeetUnlocked = true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(MISSION_JEET_UNLOCK_KEY, 'true');
    }
  } catch {}
}

export function isOnlineMcqUnlocked(): boolean {
  if (memOnlineMcqUnlocked) return true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const val = window.sessionStorage.getItem(ONLINE_MCQ_UNLOCK_KEY) === 'true';
      if (val) memOnlineMcqUnlocked = true;
      return val;
    }
  } catch {}
  return false;
}

export function unlockOnlineMcqSession(): void {
  memOnlineMcqUnlocked = true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(ONLINE_MCQ_UNLOCK_KEY, 'true');
    }
  } catch {}
}

export function clearProtectedFolderUnlocks(): void {
  memMissionJeetUnlocked = false;
  memOnlineMcqUnlocked = false;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(MISSION_JEET_UNLOCK_KEY);
      window.sessionStorage.removeItem(ONLINE_MCQ_UNLOCK_KEY);
    }
  } catch {}
}

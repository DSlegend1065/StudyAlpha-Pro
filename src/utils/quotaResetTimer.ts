const QUOTA_EXCEEDED_STORAGE_KEY = 'sapro_quota_exceeded_pacific_day_v1';

interface PacificDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const pacificPartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
});

function getPacificDateParts(ms: number): PacificDateParts {
  const parts = pacificPartsFormatter.formatToParts(new Date(ms));
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  return {
    year: map.year || 2026,
    month: map.month || 1,
    day: map.day || 1,
    hour: (map.hour ?? 0) % 24,
    minute: map.minute ?? 0,
    second: map.second ?? 0
  };
}

export function getPacificDateKey(nowMs: number = Date.now()): string {
  const p = getPacificDateParts(nowMs);
  const mm = String(p.month).padStart(2, '0');
  const dd = String(p.day).padStart(2, '0');
  return `${p.year}-${mm}-${dd}`;
}

/**
 * Returns the exact UTC epoch timestamp (ms) of the next 00:00:00 midnight
 * in America/Los_Angeles (handles both PST and PDT automatically).
 */
export function getNextPacificMidnightMs(nowMs: number = Date.now()): number {
  const p = getPacificDateParts(nowMs);
  // Desired Pacific wall-clock target: next calendar day at 00:00:00
  const targetWallUtcApprox = Date.UTC(p.year, p.month - 1, p.day + 1, 0, 0, 0);

  // Compute the America/Los_Angeles offset at a given UTC instant
  const getPacificOffsetMs = (utcMs: number): number => {
    const wp = getPacificDateParts(utcMs);
    const wallAsUtc = Date.UTC(wp.year, wp.month - 1, wp.day, wp.hour, wp.minute, wp.second);
    return wallAsUtc - utcMs;
  };

  // Two-pass fixed-point adjustment handles DST transition boundaries accurately
  const offset1 = getPacificOffsetMs(targetWallUtcApprox);
  const pass1 = targetWallUtcApprox - offset1;
  const offset2 = getPacificOffsetMs(pass1);
  return targetWallUtcApprox - offset2;
}

export function formatCountdownHms(remainingMs: number): {
  hours: string;
  minutes: string;
  seconds: string;
  formatted: string;
  totalSeconds: number;
} {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  const hours = String(hrs).padStart(2, '0');
  const minutes = String(mins).padStart(2, '0');
  const seconds = String(secs).padStart(2, '0');

  return {
    hours,
    minutes,
    seconds,
    formatted: `${hours}:${minutes}:${seconds}`,
    totalSeconds
  };
}

export function formatResetTimeLabels(targetMs: number): {
  localTimeLabel: string;
  localDateLabel: string;
  pacificTimeLabel: string;
} {
  const targetDate = new Date(targetMs);
  const localTimeLabel = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit'
  }).format(targetDate);

  const localDateLabel = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric'
  }).format(targetDate);

  const pacificTimeLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short'
  }).format(targetDate);

  return {
    localTimeLabel,
    localDateLabel,
    pacificTimeLabel
  };
}

export function markQuotaExceededForToday(nowMs: number = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUOTA_EXCEEDED_STORAGE_KEY, getPacificDateKey(nowMs));
  } catch {}
}

export function clearQuotaExceededMark(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(QUOTA_EXCEEDED_STORAGE_KEY);
  } catch {}
}

export function wasQuotaExceededToday(nowMs: number = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = window.localStorage.getItem(QUOTA_EXCEEDED_STORAGE_KEY);
    if (!saved) return false;
    const todayKey = getPacificDateKey(nowMs);
    if (saved === todayKey) return true;
    window.localStorage.removeItem(QUOTA_EXCEEDED_STORAGE_KEY);
    return false;
  } catch {
    return false;
  }
}

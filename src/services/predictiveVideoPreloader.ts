import { StudyMaterial } from '../types';
import { resolveDriveVideoViaBackend } from './googleWorkspaceService';
import { getStoredWorkerBaseUrl } from './streamingConfigService';
import { isDirectVideoFileUrl } from '../utils/driveUtils';
import { isCloudFileUrl, resolveCloudFileToObjectUrl } from '../utils/cloudFileStorage';
import { isSlowConnection } from '../utils/networkAdaptation';

const COURSE_PROGRESS_STORAGE_KEY = 'sapro_course_progress_v1';
const LEGACY_PLAYBACK_PREFIX = 'studypulse_video_playback_time:';
const PRELOAD_WINDOW_SECONDS = 60;
const PRELOAD_FRESH_TTL_MS = 12 * 60 * 1000;
const MAX_PROGRESS_RECORDS = 240;

export interface CourseVideoProgressRecord {
  materialId: string;
  subjectId: string;
  subFolderId?: string;
  chapter?: string;
  lastTimeSec: number;
  durationSec: number;
  progressRatio: number;
  completed: boolean;
  lastWatchedAt: number;
  watchCount: number;
}

export interface CourseProgressState {
  records: Record<string, CourseVideoProgressRecord>;
  lastSubjectId?: string;
  lastMaterialId?: string;
  lastChapter?: string;
  updatedAt: number;
}

export interface PredictiveVideoCandidate {
  material: StudyMaterial;
  rawUrl: string;
  probability: number;
  startSec: number;
  windowSec: number;
  reason:
    | 'next-in-sequence'
    | 'resume-in-progress'
    | 'next-unwatched'
    | 'lookahead'
    | 'first-in-folder';
}

export interface PredictNextVideosContext {
  allMaterials: StudyMaterial[];
  currentMaterial?: StudyMaterial | null;
  currentTimeSec?: number;
  currentDurationSec?: number;
  selectedSubjectId?: string | null;
  selectedSubFolderId?: string | null;
  selectedCategoryFolderId?: string | null;
  selectedChapter?: string | null;
  maxCandidates?: number;
}

let inMemoryProgressState: CourseProgressState | null = null;
let legacySynced = false;

function normalizeSubjectKey(rawId?: string | null): string {
  const clean = (rawId || '').trim().toLowerCase().replace(/^aarambh[_-]/, '');
  if (clean === 'maths' || clean === 'mathematics') return 'math';
  if (clean === 'social' || clean === 'social_science' || clean === 'social_studies') return 'sst';
  if (clean === 'mps') return 'mps_works';
  return clean;
}

function isPreloadableVideoMaterial(mat: StudyMaterial): boolean {
  const rawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
  if (!rawUrl) return false;
  if (/\/folders\//i.test(rawUrl)) return false;
  if (/(youtube\.com|youtu\.be|youtube-nocookie\.com)/i.test(rawUrl)) return false;

  const sub = (mat.subFolderId || '').trim().toLowerCase();
  if (mat.type === 'photo' || sub === 'photos') return false;
  if (isCloudFileUrl(rawUrl)) {
    const isCloudPhotoOrPdf =
      /[?&]type=(photo|pdf)/i.test(rawUrl) || /[?&]mime=(image|application\/pdf)/i.test(rawUrl);
    if (isCloudPhotoOrPdf) return false;
    return (
      mat.type === 'video' ||
      sub === 'lecture' ||
      sub === 'corn' ||
      sub === 'leaks' ||
      /[?&]type=video/i.test(rawUrl) ||
      /[?&]mime=video/i.test(rawUrl)
    );
  }
  if (
    ['notes', 'dpp', 'acp', 'module', 'test', 'qna', 'sample_papers', 'sheet', 'worksheet', 'revision'].includes(
      sub
    ) &&
    mat.type !== 'video' &&
    !isDirectVideoFileUrl(rawUrl)
  ) {
    return false;
  }

  return (
    mat.type === 'video' ||
    sub === 'lecture' ||
    sub === 'corn' ||
    sub === 'leaks' ||
    normalizeSubjectKey(mat.subjectId) === 'marathon' ||
    isDirectVideoFileUrl(rawUrl)
  );
}

function isDriveUrl(rawUrl: string): boolean {
  return /(?:drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com)/i.test(rawUrl);
}

function loadCourseProgressState(): CourseProgressState {
  if (inMemoryProgressState) return inMemoryProgressState;
  const fallback: CourseProgressState = { records: {}, updatedAt: 0 };
  if (typeof window === 'undefined') {
    inMemoryProgressState = fallback;
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(COURSE_PROGRESS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CourseProgressState>;
      if (parsed && typeof parsed === 'object' && parsed.records && typeof parsed.records === 'object') {
        inMemoryProgressState = {
          records: parsed.records,
          lastSubjectId: parsed.lastSubjectId,
          lastMaterialId: parsed.lastMaterialId,
          lastChapter: parsed.lastChapter,
          updatedAt: Number(parsed.updatedAt || 0)
        };
        return inMemoryProgressState;
      }
    }
  } catch {
    // Ignore corrupt localStorage cleanly
  }
  inMemoryProgressState = fallback;
  return fallback;
}

function saveCourseProgressState(state: CourseProgressState): void {
  inMemoryProgressState = state;
  if (typeof window === 'undefined') return;
  try {
    // Bound stored records so localStorage stays compact
    const entries = Object.entries(state.records);
    if (entries.length > MAX_PROGRESS_RECORDS) {
      entries.sort((a, b) => (b[1].lastWatchedAt || 0) - (a[1].lastWatchedAt || 0));
      state.records = Object.fromEntries(entries.slice(0, MAX_PROGRESS_RECORDS));
    }
    window.localStorage.setItem(COURSE_PROGRESS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/**
 * Hydrates any pre-existing per-video resume timestamps (`studypulse_video_playback_time:*`)
 * into the course progress ledger so predictions immediately reflect past viewing history.
 */
function syncLegacyPlaybackTimestamps(allMaterials: StudyMaterial[]): CourseProgressState {
  const state = loadCourseProgressState();
  if (legacySynced || typeof window === 'undefined') return state;
  legacySynced = true;

  let changed = false;
  try {
    const byId = new Map<string, StudyMaterial>();
    for (const mat of allMaterials) {
      if (mat.id) byId.set(mat.id, mat);
    }

    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(LEGACY_PLAYBACK_PREFIX)) continue;
      const matId = key.slice(LEGACY_PLAYBACK_PREFIX.length);
      if (!matId || state.records[matId]) continue;
      const mat = byId.get(matId);
      if (!mat) continue;

      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { time?: number; duration?: number; updatedAt?: number } | number;
      const time = typeof parsed === 'number' ? parsed : Number(parsed?.time || 0);
      const duration = typeof parsed === 'object' && parsed !== null ? Number(parsed.duration || 0) : 0;
      const updatedAt =
        typeof parsed === 'object' && parsed !== null && parsed.updatedAt
          ? Number(parsed.updatedAt)
          : Date.now() - 60_000;

      if (!Number.isFinite(time) || time <= 1) continue;
      const ratio = duration > 0 ? Math.max(0, Math.min(1, time / duration)) : 0.15;
      state.records[matId] = {
        materialId: matId,
        subjectId: normalizeSubjectKey(mat.subjectId),
        subFolderId: (mat.subFolderId || 'lecture').toLowerCase(),
        chapter: mat.chapter?.trim() || undefined,
        lastTimeSec: Math.floor(time * 10) / 10,
        durationSec: Number.isFinite(duration) && duration > 0 ? duration : 0,
        progressRatio: ratio,
        completed: ratio >= 0.92,
        lastWatchedAt: updatedAt,
        watchCount: 1
      };
      changed = true;
    }
  } catch {
    // Ignore localStorage scan failures cleanly
  }

  if (changed) {
    state.updatedAt = Date.now();
    saveCourseProgressState(state);
  }
  return state;
}

/**
 * Records playback progress for a lecture so the predictive engine continuously adapts to course progress.
 */
export function recordCourseVideoProgress(input: {
  material: StudyMaterial;
  currentTimeSec: number;
  durationSec?: number;
  completed?: boolean;
}): void {
  const mat = input.material;
  if (!mat?.id) return;
  const state = loadCourseProgressState();
  const prev = state.records[mat.id];

  const safeTime = Number.isFinite(input.currentTimeSec) && input.currentTimeSec >= 0 ? input.currentTimeSec : 0;
  const safeDuration =
    input.durationSec && Number.isFinite(input.durationSec) && input.durationSec > 0
      ? input.durationSec
      : prev?.durationSec || 0;
  const rawRatio = safeDuration > 0 ? Math.max(0, Math.min(1, safeTime / safeDuration)) : prev?.progressRatio || 0;
  const isCompleted =
    Boolean(input.completed) ||
    Boolean(prev?.completed && rawRatio >= 0.85) ||
    (safeDuration > 15 && rawRatio >= 0.92);

  const now = Date.now();
  const normSubj = normalizeSubjectKey(mat.subjectId);
  const cleanChapter = mat.chapter?.trim() || undefined;

  state.records[mat.id] = {
    materialId: mat.id,
    subjectId: normSubj,
    subFolderId: (mat.subFolderId || 'lecture').toLowerCase(),
    chapter: cleanChapter,
    lastTimeSec: isCompleted ? 0 : Math.floor(safeTime * 10) / 10,
    durationSec: safeDuration,
    progressRatio: isCompleted ? 1 : Math.max(rawRatio, prev?.progressRatio ? Math.min(prev.progressRatio, 0.91) : 0),
    completed: isCompleted,
    lastWatchedAt: now,
    watchCount: prev ? prev.watchCount + (now - prev.lastWatchedAt > 120_000 ? 1 : 0) : 1
  };
  state.lastSubjectId = normSubj;
  state.lastMaterialId = mat.id;
  state.lastChapter = cleanChapter;
  state.updatedAt = now;

  saveCourseProgressState(state);
}

/**
 * Returns true if the user has recorded course progress or saved resume timestamps.
 */
export function hasCourseProgressHistory(allMaterials: StudyMaterial[]): boolean {
  const state = syncLegacyPlaybackTimestamps(allMaterials);
  return Object.keys(state.records).length > 0;
}

function sortCourseLectures(items: StudyMaterial[]): StudyMaterial[] {
  return [...items].sort((a, b) => {
    const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
    const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
    if (orderA !== orderB) return orderA - orderB;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
}

/**
 * Returns the immediate next playable video lecture in the same chapter/category/subject sequence.
 */
export function getNextLectureInSequence(
  allMaterials: StudyMaterial[],
  currentMaterial: StudyMaterial | null | undefined
): StudyMaterial | null {
  if (!allMaterials || allMaterials.length === 0 || !currentMaterial?.id) return null;
  const targetSubjectNorm = normalizeSubjectKey(currentMaterial.subjectId);
  const activeCategory = (currentMaterial.categoryFolderId || '').trim().toLowerCase();

  const subjectLectures = sortCourseLectures(
    allMaterials.filter((m) => {
      if (!isPreloadableVideoMaterial(m)) return false;
      if (targetSubjectNorm && normalizeSubjectKey(m.subjectId) !== targetSubjectNorm) {
        return false;
      }
      if (targetSubjectNorm.startsWith('exclusive_') && activeCategory) {
        const itemCat = (m.categoryFolderId || (m.subFolderId === 'leaks' ? 'leaks' : 'corn'))
          .trim()
          .toLowerCase();
        if (itemCat !== activeCategory) return false;
      }
      return true;
    })
  );

  if (subjectLectures.length < 2) return null;

  const activeChapter = (currentMaterial.chapter || '').trim().toLowerCase();
  if (activeChapter && activeChapter !== 'general') {
    const chapterLectures = subjectLectures.filter(
      (m) => (m.chapter || '').trim().toLowerCase() === activeChapter
    );
    const chapIdx = chapterLectures.findIndex((m) => m.id === currentMaterial.id);
    if (chapIdx >= 0 && chapIdx + 1 < chapterLectures.length) {
      return chapterLectures[chapIdx + 1];
    }
  }

  const subjIdx = subjectLectures.findIndex((m) => m.id === currentMaterial.id);
  if (subjIdx >= 0 && subjIdx + 1 < subjectLectures.length) {
    return subjectLectures[subjIdx + 1];
  }
  return null;
}

/**
 * Predicts the highest-probability next videos (and exact start second) based on the user's current course progress.
 */
export function predictNextHighProbabilityVideos(
  ctx: PredictNextVideosContext
): PredictiveVideoCandidate[] {
  const {
    allMaterials,
    currentMaterial,
    currentTimeSec = 0,
    currentDurationSec = 0,
    selectedSubjectId,
    selectedSubFolderId,
    selectedCategoryFolderId,
    selectedChapter,
    maxCandidates = 2
  } = ctx;

  if (!allMaterials || allMaterials.length === 0) return [];

  const progress = syncLegacyPlaybackTimestamps(allMaterials);
  const targetSubjectNorm = normalizeSubjectKey(
    currentMaterial?.subjectId || selectedSubjectId || progress.lastSubjectId || ''
  );
  const activeCategory = (
    currentMaterial?.categoryFolderId ||
    selectedCategoryFolderId ||
    ''
  )
    .trim()
    .toLowerCase();

  // Filter to preloadable video lectures in the active/predicted subject (falling back to all if no subject active)
  const subjectLectures = sortCourseLectures(
    allMaterials.filter((m) => {
      if (!isPreloadableVideoMaterial(m)) return false;
      if (targetSubjectNorm && normalizeSubjectKey(m.subjectId) !== targetSubjectNorm) {
        return false;
      }
      if (targetSubjectNorm.startsWith('exclusive_') && activeCategory) {
        const itemCat = (m.categoryFolderId || (m.subFolderId === 'leaks' ? 'leaks' : 'corn'))
          .trim()
          .toLowerCase();
        if (itemCat !== activeCategory) return false;
      }
      if (selectedSubFolderId && selectedSubFolderId !== 'lecture' && !currentMaterial) {
        const sub = (m.subFolderId || '').trim().toLowerCase();
        if (sub && sub !== selectedSubFolderId.toLowerCase()) return false;
      }
      return true;
    })
  );

  if (subjectLectures.length === 0) return [];

  const activeChapter = (
    currentMaterial?.chapter ||
    (selectedChapter && selectedChapter !== 'all' ? selectedChapter : '') ||
    ''
  )
    .trim()
    .toLowerCase();

  // Prefer chapter-scoped sequence when chapter filter is active or current lecture belongs to a chapter
  const chapterLectures =
    activeChapter && activeChapter !== 'general'
      ? subjectLectures.filter((m) => (m.chapter || '').trim().toLowerCase() === activeChapter)
      : [];
  const orderedScope = chapterLectures.length >= 2 ? chapterLectures : subjectLectures;

  const candidates = new Map<string, PredictiveVideoCandidate>();
  const addCandidate = (
    mat: StudyMaterial,
    probability: number,
    startSec: number,
    reason: PredictiveVideoCandidate['reason']
  ) => {
    if (!mat?.id) return;
    if (currentMaterial && mat.id === currentMaterial.id) return;
    const rawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
    if (!rawUrl) return;
    const clampedProb = Math.max(0, Math.min(0.99, probability));
    const existing = candidates.get(mat.id);
    if (!existing || clampedProb > existing.probability) {
      candidates.set(mat.id, {
        material: mat,
        rawUrl,
        probability: clampedProb,
        startSec: Math.max(0, Math.floor(startSec)),
        windowSec: PRELOAD_WINDOW_SECONDS,
        reason
      });
    }
  };

  // Signal 1: User is actively watching a lecture -> predict Lecture N+1 (and N+2 lookahead)
  if (currentMaterial) {
    const curIdx = orderedScope.findIndex((m) => m.id === currentMaterial.id);
    const curRatio =
      currentDurationSec > 0
        ? Math.max(0, Math.min(1, currentTimeSec / currentDurationSec))
        : currentTimeSec >= 60
        ? 0.25
        : 0.05;
    const nearEndBoost =
      curRatio >= 0.7 || (currentDurationSec > 120 && currentDurationSec - currentTimeSec <= 180)
        ? 0.08
        : 0;

    if (curIdx >= 0) {
      const nextOne = orderedScope[curIdx + 1];
      if (nextOne) {
        const nextRec = progress.records[nextOne.id];
        const resumeAt = nextRec && !nextRec.completed && nextRec.lastTimeSec > 2 ? nextRec.lastTimeSec : 0;
        addCandidate(nextOne, 0.9 + nearEndBoost, resumeAt, 'next-in-sequence');
      }
      const nextTwo = orderedScope[curIdx + 2];
      if (nextTwo) {
        const nextTwoRec = progress.records[nextTwo.id];
        const resumeAt =
          nextTwoRec && !nextTwoRec.completed && nextTwoRec.lastTimeSec > 2 ? nextTwoRec.lastTimeSec : 0;
        addCandidate(nextTwo, 0.56 + nearEndBoost * 0.5, resumeAt, 'lookahead');
      }
    }
  } else {
    // Signal 2: Browsing a subject/chapter -> highest probability is resuming an in-progress lecture
    const now = Date.now();
    let latestInProgress: { mat: StudyMaterial; rec: CourseVideoProgressRecord } | null = null;
    let highestCompletedIdx = -1;

    orderedScope.forEach((mat, idx) => {
      const rec = progress.records[mat.id];
      if (!rec) return;
      if (rec.completed) {
        if (idx > highestCompletedIdx) highestCompletedIdx = idx;
      } else if (rec.lastTimeSec > 2 && rec.progressRatio < 0.92) {
        if (!latestInProgress || rec.lastWatchedAt > latestInProgress.rec.lastWatchedAt) {
          latestInProgress = { mat, rec };
        }
      }
    });

    if (latestInProgress) {
      const { mat, rec } = latestInProgress as { mat: StudyMaterial; rec: CourseVideoProgressRecord };
      const recencyBonus = now - rec.lastWatchedAt < 48 * 3600 * 1000 ? 0.05 : 0;
      addCandidate(mat, 0.89 + recencyBonus, rec.lastTimeSec, 'resume-in-progress');

      // Also predict the lecture immediately after the in-progress lecture
      const inProgIdx = orderedScope.findIndex((m) => m.id === mat.id);
      if (inProgIdx >= 0 && orderedScope[inProgIdx + 1]) {
        const afterInProg = orderedScope[inProgIdx + 1];
        const afterRec = progress.records[afterInProg.id];
        if (!afterRec?.completed) {
          addCandidate(afterInProg, 0.68, afterRec?.lastTimeSec || 0, 'next-in-sequence');
        }
      }
    }

    // Signal 3: Next unwatched lecture immediately after highest completed lecture
    if (highestCompletedIdx >= 0) {
      for (let i = highestCompletedIdx + 1; i < orderedScope.length; i++) {
        const cand = orderedScope[i];
        const rec = progress.records[cand.id];
        if (!rec || !rec.completed) {
          addCandidate(cand, 0.84, rec?.lastTimeSec || 0, 'next-unwatched');
          if (orderedScope[i + 1] && !progress.records[orderedScope[i + 1].id]?.completed) {
            addCandidate(orderedScope[i + 1], 0.58, 0, 'lookahead');
          }
          break;
        }
      }
    }

    // Signal 4: Fresh subject/folder with no watch history yet -> first unwatched lecture(s)
    if (candidates.size === 0) {
      const firstUnwatched = orderedScope.find((m) => !progress.records[m.id]?.completed) || orderedScope[0];
      if (firstUnwatched) {
        addCandidate(firstUnwatched, 0.52, 0, 'first-in-folder');
        const firstIdx = orderedScope.indexOf(firstUnwatched);
        if (firstIdx >= 0 && orderedScope[firstIdx + 1]) {
          addCandidate(orderedScope[firstIdx + 1], 0.44, 0, 'lookahead');
        }
      }
    }
  }

  return Array.from(candidates.values())
    .filter((c) => c.probability >= 0.4)
    .sort((a, b) => b.probability - a.probability)
    .slice(0, Math.max(1, maxCandidates));
}

// ============================================================================
// BANDWIDTH-AWARE 60-SECOND PREDICTIVE & ACTIVE ROLLING PRE-BUFFER ENGINE
// ============================================================================

const PRELOADED_SEGMENTS = new Map<string, number>(); // key -> expiresAt
let activePreloadAbort: AbortController | null = null;
let activePreloadKey = '';
let activeAheadAbort: AbortController | null = null;
let activeAheadKey = '';
let pendingQueue: PredictiveVideoCandidate[] = [];
let isQueueRunning = false;
let isPausedForActivePlayback = false;
let scheduledTimer: number | null = null;

function isNetworkSuitableForPredictivePreload(): boolean {
  if (typeof navigator === 'undefined') return true;
  if (isSlowConnection()) return false;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!conn) return true;
  if (conn.saveData) return false;
  const eff = (conn.effectiveType || '').toLowerCase();
  if (eff === 'slow-2g' || eff === '2g' || eff === '3g') return false;
  return true;
}

function buildPreloadSegmentKey(rawUrl: string, startSec: number): string {
  // Bucket resume timestamps in 10-second windows so minor progress drifts reuse warm buffers
  const bucketSec = startSec <= 1.5 ? 0 : Math.floor(startSec / 10) * 10;
  return `${rawUrl.trim()}|s:${bucketSec}`;
}

function isSegmentAlreadyPreloaded(key: string): boolean {
  const exp = PRELOADED_SEGMENTS.get(key);
  if (!exp) return false;
  if (exp <= Date.now()) {
    PRELOADED_SEGMENTS.delete(key);
    return false;
  }
  return true;
}

function markSegmentPreloaded(key: string): void {
  const now = Date.now();
  for (const [k, exp] of PRELOADED_SEGMENTS.entries()) {
    if (exp <= now) PRELOADED_SEGMENTS.delete(k);
  }
  while (PRELOADED_SEGMENTS.size >= 40) {
    const oldest = PRELOADED_SEGMENTS.keys().next().value;
    if (!oldest) break;
    PRELOADED_SEGMENTS.delete(oldest);
  }
  PRELOADED_SEGMENTS.set(key, now + PRELOAD_FRESH_TTL_MS);
}

async function prebufferSingleCandidate(
  candidate: PredictiveVideoCandidate,
  signal: AbortSignal
): Promise<boolean> {
  const { rawUrl, startSec, windowSec, material } = candidate;
  if (signal.aborted) return false;

  const isExclusiveCandidate =
    normalizeSubjectKey(material.subjectId).startsWith('exclusive_') ||
    Boolean(material.categoryFolderId);

  // Exclusive cloudfile:// uploads warm directly into IndexedDB + RAM for instant playback.
  // Exclusive Drive/external videos use lightweight /api/drive/resolve + 30s RAM prebuffer below
  // instead of downloading multi-dozen-MB full blobs that starve mobile connections.
  if (isExclusiveCandidate && isCloudFileUrl(rawUrl)) {
    const resolved = await resolveCloudFileToObjectUrl(rawUrl, undefined, false, 'low').catch(() => null);
    if (resolved?.objectUrl) {
      return true;
    }
  }

  if (isDriveUrl(rawUrl)) {
    const workerBaseUrl = getStoredWorkerBaseUrl() || undefined;
    // Step 1: Warm resolve cache + direct CDN URL + 256 KB container probe
    const resolved = await resolveDriveVideoViaBackend(rawUrl, { workerBaseUrl }).catch(() => null);
    if (signal.aborted || !resolved?.ok || !resolved.fileId) return false;

    // Never push private authenticated videos into the shared server RAM prebuffer cache
    if (resolved.authenticated) {
      return true;
    }

    // Step 2: Pull the exact next 30 seconds into the backend RAM prebuffer cache (0ms hit on open!)
    const resp = await fetch('/api/drive/prebuffer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileId: resolved.fileId,
        resourceKey: resolved.resourceKey || undefined,
        startSec,
        windowSec
      }),
      signal,
      // Keep priority low so active video playback always wins network bandwidth
      priority: 'low' as RequestPriority
    } as RequestInit);

    if (!resp.ok) return false;
    const data = (await resp.json().catch(() => null)) as { ok?: boolean; skipped?: string } | null;
    return Boolean(data?.ok && !data.skipped);
  }

  // Firestore-uploaded cloudfile:// videos (commonly used in Exclusive Content): warm RAM + IndexedDB cache!
  if (isCloudFileUrl(rawUrl)) {
    const resolved = await resolveCloudFileToObjectUrl(rawUrl, undefined, false, 'low').catch(() => null);
    return Boolean(resolved?.objectUrl);
  }

  // Non-Drive direct MP4/WebM URL: warm browser HTTP cache with ~60 seconds (~6 MB) low-priority Range fetch
  if (isDirectVideoFileUrl(rawUrl)) {
    const resp = await fetch(rawUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-6291455' },
      signal,
      priority: 'low' as RequestPriority
    } as RequestInit).catch(() => null);
    if (resp && resp.ok) {
      // Drain body cleanly so the browser HTTP cache commits the 60-second segment
      await resp.arrayBuffer().catch(() => {});
      return true;
    }
  }

  return false;
}

async function drainPredictiveQueue(): Promise<void> {
  if (isQueueRunning || isPausedForActivePlayback) return;
  if (!isNetworkSuitableForPredictivePreload()) {
    pendingQueue = [];
    return;
  }

  isQueueRunning = true;
  try {
    while (pendingQueue.length > 0 && !isPausedForActivePlayback) {
      const next = pendingQueue.shift();
      if (!next) break;
      const segKey = buildPreloadSegmentKey(next.rawUrl, next.startSec);
      if (isSegmentAlreadyPreloaded(segKey)) continue;

      const ctrl = new AbortController();
      activePreloadAbort = ctrl;
      activePreloadKey = segKey;
      const timeoutId = window.setTimeout(() => ctrl.abort(), 22_000);

      try {
        const ok = await prebufferSingleCandidate(next, ctrl.signal);
        if (ok && !ctrl.signal.aborted) {
          markSegmentPreloaded(segKey);
        }
      } catch {
        // Silent background fail — never impacts active UI or playback
      } finally {
        window.clearTimeout(timeoutId);
        if (activePreloadAbort === ctrl) {
          activePreloadAbort = null;
          activePreloadKey = '';
        }
      }

      // Brief yield between consecutive predictive preloads to keep main thread & network silky smooth
      if (pendingQueue.length > 0 && !isPausedForActivePlayback) {
        await new Promise((r) => window.setTimeout(r, 250));
      }
    }
  } finally {
    isQueueRunning = false;
  }
}

/**
 * Cancels any in-flight rolling +60s ahead pre-fetch for the currently playing video.
 */
export function cancelActiveAheadPrefetch(): void {
  if (activeAheadAbort) {
    try {
      activeAheadAbort.abort();
    } catch {}
    activeAheadAbort = null;
    activeAheadKey = '';
  }
}

/**
 * Intelligent Rolling +60s Active-Video Pre-Fetcher:
 * While the current lecture plays smoothly, warms the next 60 seconds ahead of the playhead
 * in the server's 0ms RAM prebuffer cache (without starving active playback or slow networks).
 */
export function prefetchActiveVideoAhead(input: {
  rawUrl: string;
  currentTimeSec: number;
  durationSec: number;
  bufferedAheadSec: number;
  isMpegTs?: boolean;
  isAuthenticated?: boolean;
}): void {
  if (typeof window === 'undefined') return;
  const rawUrl = (input.rawUrl || '').trim();
  if (!rawUrl || input.isAuthenticated || isPausedForActivePlayback) return;
  if (!isNetworkSuitableForPredictivePreload()) return;

  const { currentTimeSec, durationSec, bufferedAheadSec, isMpegTs } = input;
  if (!Number.isFinite(currentTimeSec) || !Number.isFinite(durationSec) || durationSec <= 0) return;
  // MPEG-TS streams sequentially through mpegts.js with a 95s forward lazyLoad window; avoid duplicate upstream reads
  if (isMpegTs) return;
  // Wait until active playback has >= 4s buffered, skip if >= 55s already buffered or < 12s left
  if (bufferedAheadSec < 4 || bufferedAheadSec >= 55) return;
  const remainingSec = durationSec - currentTimeSec;
  if (remainingSec < 12) return;
  if (!isDriveUrl(rawUrl)) return;

  const targetStartSec = Math.min(
    Math.max(0, currentTimeSec + Math.max(0, bufferedAheadSec - 2)),
    Math.max(0, durationSec - 10)
  );
  // Slide in 30-second buckets so each 60-second RAM window overlaps smoothly with the next
  const bucketSec = Math.floor(targetStartSec / 30) * 30;
  const aheadKey = `ahead:${rawUrl}|b:${bucketSec}`;

  if (aheadKey === activeAheadKey || isSegmentAlreadyPreloaded(aheadKey)) {
    return;
  }

  cancelActiveAheadPrefetch();

  const ctrl = new AbortController();
  activeAheadAbort = ctrl;
  activeAheadKey = aheadKey;
  const timeoutId = window.setTimeout(() => ctrl.abort(), 18_000);

  void (async () => {
    try {
      const resp = await fetch('/api/drive/prebuffer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: rawUrl,
          startSec: bucketSec,
          windowSec: PRELOAD_WINDOW_SECONDS
        }),
        signal: ctrl.signal,
        priority: 'low' as RequestPriority
      } as RequestInit);

      if (!resp.ok || ctrl.signal.aborted) return;
      const data = (await resp.json().catch(() => null)) as { ok?: boolean; skipped?: string } | null;
      if (data?.ok && !data.skipped && !ctrl.signal.aborted) {
        markSegmentPreloaded(aheadKey);
      }
    } catch {
      // Silent background fail — never impacts active playback
    } finally {
      window.clearTimeout(timeoutId);
      if (activeAheadAbort === ctrl) {
        activeAheadAbort = null;
        activeAheadKey = '';
      }
    }
  })();
}

/**
 * Pause predictive preloading immediately while an active video is buffering or seeking
 * so the active stream receives 100% of available bandwidth.
 */
export function pausePredictivePreloading(): void {
  isPausedForActivePlayback = true;
  if (scheduledTimer !== null) {
    window.clearTimeout(scheduledTimer);
    scheduledTimer = null;
  }
  if (activePreloadAbort) {
    try {
      activePreloadAbort.abort();
    } catch {}
    activePreloadAbort = null;
    activePreloadKey = '';
  }
  cancelActiveAheadPrefetch();
}

/**
 * Resume background predictive preloading once active playback is stable.
 */
export function resumePredictivePreloading(): void {
  isPausedForActivePlayback = false;
  if (pendingQueue.length > 0 && !isQueueRunning) {
    void drainPredictiveQueue();
  }
}

/**
 * Evaluates course progress, selects the highest-probability next videos, and schedules
 * background 60-second pre-loading after a gentle debounce delay.
 */
export function schedulePredictiveVideoPreload(
  ctx: PredictNextVideosContext,
  delayMs = 350
): PredictiveVideoCandidate[] {
  if (typeof window === 'undefined' || !isNetworkSuitableForPredictivePreload()) {
    return [];
  }

  const predictions = predictNextHighProbabilityVideos(ctx);
  if (predictions.length === 0) return [];

  const freshPredictions = predictions.filter((p) => {
    const key = buildPreloadSegmentKey(p.rawUrl, p.startSec);
    return !isSegmentAlreadyPreloaded(key) && key !== activePreloadKey;
  });

  if (freshPredictions.length === 0) return predictions;

  pendingQueue = freshPredictions;

  if (scheduledTimer !== null) {
    window.clearTimeout(scheduledTimer);
    scheduledTimer = null;
  }

  if (!isPausedForActivePlayback) {
    scheduledTimer = window.setTimeout(() => {
      scheduledTimer = null;
      void drainPredictiveQueue();
    }, Math.max(0, delayMs));
  }

  return predictions;
}

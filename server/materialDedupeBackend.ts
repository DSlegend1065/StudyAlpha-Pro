import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  getMaterialCanonicalKeys,
  findDuplicateMatch,
  extractCanonicalYouTubeId,
  type DedupeCandidateLike
} from '../src/utils/materialDedupe.ts';

export interface ServerMaterialRecord extends DedupeCandidateLike {
  id: string;
  title: string;
  subjectId: string;
  categoryFolderId?: string;
  subFolderId?: string;
  driveUrl?: string;
  pdfUrl?: string;
  type?: string;
  updatedAt?: string;
}

const BLOCKED_DUMMY_YOUTUBE_IDS = new Set([
  'dqw4w9wgxcq',
  'aqz-ke-bpkq',
  'jnqxac9ivrw',
  'scmzivxbsi4'
]);

const BLOCKED_DUMMY_TOKENS = [
  '1bximvs0xra5nfmdkvbdbzjgmllqptlbs',
  '1bximvs0xra5nfmdkvbdbzjgmuuqptlbs',
  '1xlj77jjon81nu5oxejpoilqri6wjq1nr',
  '1samplehindinotes01',
  '1samplehindivyakaranpdf',
  '1samplephysicsnotes01',
  'example_video_id',
  'example_note_id',
  'paste_your_',
  'paste_real_'
];

function isBlockedServerUrl(rawUrl?: string | null): boolean {
  const url = String(rawUrl || '').trim();
  if (!url) return false;
  const lower = url.toLowerCase();
  if (BLOCKED_DUMMY_TOKENS.some((tok) => lower.includes(tok))) return true;
  const yt = extractCanonicalYouTubeId(url);
  if (yt && BLOCKED_DUMMY_YOUTUBE_IDS.has(yt.toLowerCase())) return true;
  if (/^javascript:|^vbscript:/i.test(lower)) return true;
  return false;
}

function isValidCandidateContent(mat: DedupeCandidateLike): { ok: boolean; error?: string } {
  const title = String(mat?.title || '').trim();
  const subjectId = String(mat?.subjectId || '').trim();
  const primaryUrl = String(mat?.driveUrl || mat?.pdfUrl || '').trim();

  if (!title) return { ok: false, error: 'Title is required.' };
  if (!subjectId) return { ok: false, error: 'Subject ID is required.' };
  if (!primaryUrl) return { ok: false, error: 'A valid lecture/note URL or uploaded file is required.' };

  if (isBlockedServerUrl(mat.driveUrl) || isBlockedServerUrl(mat.pdfUrl)) {
    return {
      ok: false,
      error: 'Blocked placeholder or invalid URL. Only genuine study links can be uploaded.'
    };
  }

  return { ok: true };
}

interface InFlightLockEntry {
  reservationId: string;
  bucketMediaKey: string;
  bucketTitleKey: string;
  title: string;
  expiresAt: number;
}

const IN_FLIGHT_LOCK_TTL_MS = 12_000;

export function registerMaterialValidationRoutes(
  app: express.Express,
  projectRoot: string
): void {
  const dataDir = path.join(projectRoot, '.data');
  const primaryIndexFile = path.join(dataDir, 'materials-dedupe-index.json');
  const fallbackIndexFile = '/tmp/studyalpha-materials-dedupe-index.json';
  let activeIndexFile = primaryIndexFile;

  const indexMap = new Map<string, ServerMaterialRecord>();
  const inFlightLocks = new Map<string, InFlightLockEntry>();

  const pruneExpiredLocks = () => {
    const now = Date.now();
    for (const [key, entry] of inFlightLocks.entries()) {
      if (entry.expiresAt <= now) {
        inFlightLocks.delete(key);
      }
    }
  };

  const loadPersistedIndex = () => {
    const filesToTry = [primaryIndexFile, fallbackIndexFile];
    for (const fp of filesToTry) {
      try {
        if (!fs.existsSync(fp)) continue;
        const raw = fs.readFileSync(fp, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item.id === 'string' && item.id.trim()) {
              indexMap.set(item.id, item as ServerMaterialRecord);
            }
          }
          activeIndexFile = fp;
          return;
        }
      } catch {
        // Ignore corrupt/unreadable index file and try next
      }
    }
  };

  let persistTimer: ReturnType<typeof setTimeout> | null = null;
  const schedulePersistIndex = () => {
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      const snapshot = JSON.stringify(Array.from(indexMap.values()));
      try {
        fs.mkdirSync(path.dirname(activeIndexFile), { recursive: true });
        fs.writeFileSync(activeIndexFile, snapshot, 'utf8');
      } catch {
        try {
          activeIndexFile = fallbackIndexFile;
          fs.writeFileSync(fallbackIndexFile, snapshot, 'utf8');
        } catch {
          // Keep operating strictly in memory if filesystem is read-only
        }
      }
    }, 150);
  };

  loadPersistedIndex();

  const compactRecord = (item: DedupeCandidateLike, fallbackId?: string): ServerMaterialRecord => ({
    id: String(item.id || fallbackId || `tmp_${Date.now()}`).trim(),
    title: String(item.title || '').trim(),
    subjectId: String(item.subjectId || '').trim(),
    categoryFolderId: item.categoryFolderId ? String(item.categoryFolderId).trim().toLowerCase() : undefined,
    subFolderId: item.subFolderId ? String(item.subFolderId).trim().toLowerCase() : undefined,
    driveUrl: item.driveUrl ? String(item.driveUrl).trim().slice(0, 2000) : undefined,
    pdfUrl: item.pdfUrl ? String(item.pdfUrl).trim().slice(0, 2000) : undefined,
    type: item.type ? String(item.type).trim().toLowerCase() : undefined,
    createdAt: item.createdAt ? String(item.createdAt) : undefined,
    updatedAt: item.updatedAt ? String(item.updatedAt) : new Date().toISOString()
  });

  const mergeIntoServerIndex = (items: unknown[], replace = false) => {
    if (replace) {
      indexMap.clear();
    }
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as DedupeCandidateLike;
      if (!item.id || !item.title || !item.subjectId) continue;
      if (isBlockedServerUrl(item.driveUrl) || isBlockedServerUrl(item.pdfUrl)) continue;
      indexMap.set(String(item.id).trim(), compactRecord(item));
    }
    if (items.length > 0 || replace) {
      schedulePersistIndex();
    }
  };

  const checkInFlightConflict = (
    keys: ReturnType<typeof getMaterialCanonicalKeys>,
    title: string
  ): { conflict: boolean; reason?: string; matchType?: 'in_flight' } => {
    pruneExpiredLocks();
    for (const entry of inFlightLocks.values()) {
      if (keys.bucketMediaKey && entry.bucketMediaKey === keys.bucketMediaKey) {
        return {
          conflict: true,
          matchType: 'in_flight',
          reason: `Upload already in progress for "${entry.title || title}" (concurrent duplicate blocked).`
        };
      }
      if (keys.bucketTitleKey && entry.bucketTitleKey === keys.bucketTitleKey) {
        return {
          conflict: true,
          matchType: 'in_flight',
          reason: `Upload already in progress for title "${entry.title || title}" (concurrent duplicate blocked).`
        };
      }
    }
    return { conflict: false };
  };

  // Real-time Single Material Server-Side Duplicate Validation + Concurrent Reservation
  app.post('/api/materials/validate', express.json({ limit: '16mb' }), (req, res) => {
    try {
      const body = (req.body || {}) as {
        candidate?: DedupeCandidateLike;
        existingItems?: DedupeCandidateLike[];
        reserve?: boolean;
      };
      const candidate = body.candidate;
      if (!candidate || typeof candidate !== 'object') {
        res.status(400).json({ ok: false, error: 'INVALID_CANDIDATE', reason: 'Missing material payload.' });
        return;
      }

      const contentCheck = isValidCandidateContent(candidate);
      if (!contentCheck.ok) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_MATERIAL_CONTENT',
          reason: contentCheck.error
        });
        return;
      }

      if (Array.isArray(body.existingItems) && body.existingItems.length > 0) {
        mergeIntoServerIndex(body.existingItems, false);
      }

      const keys = getMaterialCanonicalKeys(candidate);
      const flightConflict = checkInFlightConflict(keys, String(candidate.title || ''));
      if (flightConflict.conflict) {
        res.status(409).json({
          ok: false,
          duplicate: true,
          code: 'DUPLICATE_LECTURE_IN_FLIGHT',
          matchType: 'in_flight',
          reason: flightConflict.reason
        });
        return;
      }

      const combinedExisting: DedupeCandidateLike[] = Array.from(indexMap.values());
      if (Array.isArray(body.existingItems)) {
        for (const ext of body.existingItems) {
          if (ext && typeof ext === 'object' && (!ext.id || !indexMap.has(String(ext.id)))) {
            combinedExisting.push(ext);
          }
        }
      }

      const dupCheck = findDuplicateMatch(candidate, combinedExisting);
      if (dupCheck.isDuplicate) {
        res.status(409).json({
          ok: false,
          duplicate: true,
          code: 'DUPLICATE_LECTURE',
          matchType: dupCheck.matchType,
          reason: dupCheck.reason,
          existingItem: dupCheck.matchedItem
            ? {
                id: dupCheck.matchedItem.id,
                title: dupCheck.matchedItem.title,
                subjectId: dupCheck.matchedItem.subjectId,
                subFolderId: dupCheck.matchedItem.subFolderId
              }
            : undefined
        });
        return;
      }

      let reservationId: string | undefined;
      if (body.reserve !== false) {
        reservationId = crypto.randomUUID();
        inFlightLocks.set(reservationId, {
          reservationId,
          bucketMediaKey: keys.bucketMediaKey,
          bucketTitleKey: keys.bucketTitleKey,
          title: String(candidate.title || '').trim(),
          expiresAt: Date.now() + IN_FLIGHT_LOCK_TTL_MS
        });
      }

      res.status(200).json({
        ok: true,
        duplicate: false,
        reservationId,
        normalizedKeys: keys
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'VALIDATION_ERROR',
        reason: err instanceof Error ? err.message : 'Server duplicate validation failed.'
      });
    }
  });

  // Bulk / Batch Server-Side Duplicate Validation
  app.post('/api/materials/validate-batch', express.json({ limit: '16mb' }), (req, res) => {
    try {
      const body = (req.body || {}) as {
        candidates?: DedupeCandidateLike[];
        existingItems?: DedupeCandidateLike[];
        reserve?: boolean;
      };
      const candidates = Array.isArray(body.candidates) ? body.candidates : [];
      if (candidates.length === 0) {
        res.status(400).json({ ok: false, error: 'EMPTY_BATCH', reason: 'No materials provided.' });
        return;
      }

      if (Array.isArray(body.existingItems) && body.existingItems.length > 0) {
        mergeIntoServerIndex(body.existingItems, false);
      }

      pruneExpiredLocks();

      const workingExisting: DedupeCandidateLike[] = Array.from(indexMap.values());
      if (Array.isArray(body.existingItems)) {
        for (const ext of body.existingItems) {
          if (ext && typeof ext === 'object' && (!ext.id || !indexMap.has(String(ext.id)))) {
            workingExisting.push(ext);
          }
        }
      }

      const validItems: Array<DedupeCandidateLike & { __batchIndex: number }> = [];
      const skippedDuplicates: Array<{
        index: number;
        title: string;
        matchType: string;
        reason: string;
      }> = [];
      const blockedItems: Array<{ index: number; title: string; reason: string }> = [];
      const reservationIds: string[] = [];

      candidates.forEach((candidate, index) => {
        const title = String(candidate?.title || `Item #${index + 1}`).trim();
        const check = isValidCandidateContent(candidate);
        if (!check.ok) {
          blockedItems.push({ index, title, reason: check.error || 'Invalid material.' });
          return;
        }

        const keys = getMaterialCanonicalKeys(candidate);
        const flight = checkInFlightConflict(keys, title);
        if (flight.conflict) {
          skippedDuplicates.push({
            index,
            title,
            matchType: 'in_flight',
            reason: flight.reason || 'Concurrent duplicate upload blocked.'
          });
          return;
        }

        const dup = findDuplicateMatch(candidate, workingExisting);
        if (dup.isDuplicate) {
          skippedDuplicates.push({
            index,
            title,
            matchType: dup.matchType || 'duplicate',
            reason: dup.reason || 'Duplicate material skipped.'
          });
          return;
        }

        if (body.reserve !== false) {
          const rid = crypto.randomUUID();
          reservationIds.push(rid);
          inFlightLocks.set(rid, {
            reservationId: rid,
            bucketMediaKey: keys.bucketMediaKey,
            bucketTitleKey: keys.bucketTitleKey,
            title,
            expiresAt: Date.now() + IN_FLIGHT_LOCK_TTL_MS
          });
        }

        workingExisting.push(candidate);
        validItems.push({ ...candidate, __batchIndex: index });
      });

      res.status(200).json({
        ok: true,
        validCount: validItems.length,
        duplicateCount: skippedDuplicates.length,
        blockedCount: blockedItems.length,
        validItems,
        skippedDuplicates,
        blockedItems,
        reservationIds
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'BATCH_VALIDATION_ERROR',
        reason: err instanceof Error ? err.message : 'Batch validation failed.'
      });
    }
  });

  // Release concurrent reservation & record committed item in server index
  app.post('/api/materials/commit', express.json({ limit: '4mb' }), (req, res) => {
    try {
      const body = (req.body || {}) as {
        item?: DedupeCandidateLike;
        items?: DedupeCandidateLike[];
        reservationId?: string;
        reservationIds?: string[];
      };

      if (body.reservationId) {
        inFlightLocks.delete(body.reservationId);
      }
      if (Array.isArray(body.reservationIds)) {
        for (const rid of body.reservationIds) {
          inFlightLocks.delete(rid);
        }
      }

      if (body.item && body.item.id) {
        mergeIntoServerIndex([body.item], false);
      }
      if (Array.isArray(body.items) && body.items.length > 0) {
        mergeIntoServerIndex(body.items, false);
      }

      res.status(200).json({ ok: true, indexedCount: indexMap.size });
    } catch {
      res.status(200).json({ ok: true, indexedCount: indexMap.size });
    }
  });

  // Sync authoritative catalog snapshot from Firestore so server index stays accurate
  app.post('/api/materials/sync-index', express.json({ limit: '16mb' }), (req, res) => {
    try {
      const body = (req.body || {}) as { items?: unknown[]; replace?: boolean };
      const items = Array.isArray(body.items) ? body.items : [];
      mergeIntoServerIndex(items, Boolean(body.replace));
      res.status(200).json({ ok: true, indexedCount: indexMap.size });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: 'INDEX_SYNC_FAILED',
        reason: err instanceof Error ? err.message : 'Failed to sync server index.'
      });
    }
  });

  // Remove deleted item from server index so intentional re-upload succeeds
  app.delete('/api/materials/index/:id', (req, res) => {
    const targetId = String(req.params.id || '').trim();
    if (targetId && indexMap.has(targetId)) {
      indexMap.delete(targetId);
      schedulePersistIndex();
    }
    res.status(200).json({ ok: true, deletedId: targetId, indexedCount: indexMap.size });
  });

  app.get('/api/materials/index/stats', (_req, res) => {
    pruneExpiredLocks();
    res.status(200).json({
      ok: true,
      indexedCount: indexMap.size,
      activeInFlightLocks: inFlightLocks.size
    });
  });
}

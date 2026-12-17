import { ThinkingLevel, Type } from '@google/genai';
import {
  GEMINI_BALANCED_MODEL,
  GEMINI_DEEP_MODEL,
  GEMINI_FAST_MODEL,
  getGeminiClient,
  resolveGeminiApiKey
} from './geminiConfig.ts';
import { getMaterialCanonicalKeys } from '../src/utils/materialDedupe.ts';

const MODEL_NOTEPAD_PRIMARY = GEMINI_FAST_MODEL;
const MODEL_NOTEPAD_BALANCED = GEMINI_BALANCED_MODEL;
const MODEL_NOTEPAD_FALLBACK = GEMINI_DEEP_MODEL;

function withNotepadTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export interface NotepadCatalogTarget {
  id: string;
  batchKey: string;
  batchLabel: string;
  cleanTitle: string;
}

export interface NotepadSubFolderOption {
  id: string;
  title: string;
}

export interface ParsedNotepadUploadRow {
  rowNumber: number;
  title: string;
  url: string;
  noteUrl?: string;
  batchKey: string;
  batchLabel: string;
  subjectId: string;
  subjectLabel: string;
  subFolderId: string;
  subFolderLabel: string;
  topic: string;
  mediaKind: 'video' | 'pdf' | 'notes' | 'questions' | 'photo';
  confidence: number;
  aiReason: string;
}

export interface ParseNotepadResult {
  ok: boolean;
  model: string;
  detectedSummary: string;
  rows: ParsedNotepadUploadRow[];
  skippedLinesCount: number;
}

export class NotepadAiError extends Error {
  statusCode: number;
  code: string;
  model: string;

  constructor(code: string, message: string, statusCode = 502, model = MODEL_NOTEPAD_PRIMARY) {
    super(message);
    this.name = 'NotepadAiError';
    this.code = code;
    this.statusCode = statusCode;
    this.model = model;
  }
}

function getSanitizedGeminiApiKey(): string {
  return resolveGeminiApiKey();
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

function extractYouTubeIdServer(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return id.length >= 6 ? id : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const v = parsed.searchParams.get('v');
      if (v && v.length >= 6) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => ['embed', 'shorts', 'live', 'v'].includes(p));
      if (markerIdx !== -1 && parts[markerIdx + 1]) return parts[markerIdx + 1];
    }
  } catch {}
  return null;
}

function extractDriveIdServer(raw: string): string | null {
  const m1 = raw.match(/\/(?:d|folders)\/([a-zA-Z0-9_-]{10,})/);
  if (m1?.[1]) return m1[1];
  try {
    const parsed = new URL(raw);
    const id = parsed.searchParams.get('id');
    if (id && id.length >= 10) return id;
  } catch {}
  return null;
}

function isBlockedDummyUrlServer(raw: string): boolean {
  const lower = raw.toLowerCase();
  if (BLOCKED_DUMMY_TOKENS.some((tok) => lower.includes(tok))) {
    return true;
  }
  const ytId = extractYouTubeIdServer(raw);
  if (ytId && BLOCKED_DUMMY_YOUTUBE_IDS.has(ytId.toLowerCase())) {
    return true;
  }
  return false;
}

function normalizeUrlForMatch(raw: string): string {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${host}${path}${parsed.search}`.toLowerCase();
  } catch {
    return raw.trim().toLowerCase();
  }
}

function buildSourceUrlIndex(rawText: string) {
  const rawMatches = rawText.match(/https?:\/\/[^\s"'<>|)\]]+/gi) || [];
  const normalizedSet = new Set<string>();
  const youtubeIds = new Set<string>();
  const driveIds = new Set<string>();

  for (const m of rawMatches) {
    const safe = isSafeHttpUrl(m);
    if (!safe) continue;
    normalizedSet.add(normalizeUrlForMatch(safe));
    const yt = extractYouTubeIdServer(safe);
    if (yt) youtubeIds.add(yt.toLowerCase());
    const drv = extractDriveIdServer(safe);
    if (drv) driveIds.add(drv.toLowerCase());
  }

  return { rawMatches, normalizedSet, youtubeIds, driveIds };
}

function isUrlPresentInSource(
  candidateUrl: string,
  index: ReturnType<typeof buildSourceUrlIndex>
): boolean {
  if (!candidateUrl || isBlockedDummyUrlServer(candidateUrl)) return false;
  if (index.normalizedSet.has(normalizeUrlForMatch(candidateUrl))) return true;
  const yt = extractYouTubeIdServer(candidateUrl);
  if (yt && index.youtubeIds.has(yt.toLowerCase())) return true;
  const drv = extractDriveIdServer(candidateUrl);
  if (drv && index.driveIds.has(drv.toLowerCase())) return true;
  return false;
}

function isSafeHttpUrl(raw: string): string {
  const trimmed = String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^["'<(\s]+|["'>)\s,.;]+$/g, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function inferMediaKind(
  subFolderId: string,
  url: string,
  aiHint?: string
): 'video' | 'pdf' | 'notes' | 'questions' | 'photo' {
  const hint = (aiHint || '').toLowerCase().trim();
  const sub = (subFolderId || '').toLowerCase().trim();
  const lowerUrl = (url || '').toLowerCase();

  if (sub === 'photos' || hint === 'photo' || /\.(jpg|jpeg|png|webp|gif|avif)(?:$|[?#])/i.test(lowerUrl)) {
    return 'photo';
  }
  if (
    sub === 'lecture' ||
    hint === 'video' ||
    /(youtube\.com|youtu\.be|vimeo\.com|\.m3u8|\.mp4|\.webm|\.mkv)/i.test(lowerUrl)
  ) {
    return 'video';
  }
  if (['dpp', 'test', 'qna', 'sample_papers'].includes(sub) || hint === 'questions') {
    return 'questions';
  }
  if (hint === 'pdf' || /\.pdf(?:$|[?#&%])/i.test(lowerUrl)) {
    return sub === 'notes' || sub === 'module' || sub === 'acp' ? 'notes' : 'pdf';
  }
  return 'notes';
}

function extractRetryErrorDetails(err: unknown): { status: number; code: string; message: string } {
  const msg = err instanceof Error ? err.message : String(err || 'Gemini AI request failed.');
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|403/i.test(msg)) {
    return {
      status: 403,
      code: 'GEMINI_AUTH_ERROR',
      message: 'Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.'
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
    return {
      status: 429,
      code: 'GEMINI_QUOTA_EXCEEDED',
      message: 'Gemini API rate limit reached. Please retry in a few seconds.'
    };
  }
  return {
    status: 502,
    code: 'GEMINI_PARSE_FAILED',
    message: msg
  };
}

export async function parseNotepadWithGemini(params: {
  text: string;
  targets: NotepadCatalogTarget[];
  subFolders: NotepadSubFolderOption[];
  defaultSubjectId?: string;
  defaultSubFolderId?: string;
}): Promise<ParseNotepadResult> {
  const apiKey = getSanitizedGeminiApiKey();
  if (!apiKey) {
    throw new NotepadAiError(
      'GEMINI_NOT_CONFIGURED',
      'Gemini AI is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.',
      503
    );
  }

  const rawText = String(params.text || '').trim();
  if (!rawText) {
    throw new NotepadAiError('EMPTY_NOTEPAD', 'Please enter or upload notepad (.txt) content first.', 400);
  }
  if (rawText.length > 120_000) {
    throw new NotepadAiError(
      'NOTEPAD_TOO_LARGE',
      'Notepad text exceeds 120,000 characters. Split into smaller .txt files.',
      400
    );
  }

  const targets = (Array.isArray(params.targets) ? params.targets : [])
    .filter((t) => t && typeof t.id === 'string' && t.id.trim())
    .slice(0, 300)
    .map((t) => ({
      id: String(t.id).trim(),
      batchKey: String(t.batchKey || 'aarambh').trim(),
      batchLabel: String(t.batchLabel || 'Batch').trim(),
      cleanTitle: String(t.cleanTitle || t.id).trim()
    }));

  const subFolders = (Array.isArray(params.subFolders) ? params.subFolders : [])
    .filter((sf) => sf && typeof sf.id === 'string' && sf.id.trim())
    .slice(0, 60)
    .map((sf) => ({
      id: String(sf.id).trim(),
      title: String(sf.title || sf.id).trim()
    }));

  if (targets.length === 0) {
    throw new NotepadAiError('MISSING_CATALOG', 'No batch/subject targets provided.', 400);
  }

  const targetById = new Map(targets.map((t) => [t.id.toLowerCase(), t]));
  const subFolderById = new Map(subFolders.map((sf) => [sf.id.toLowerCase(), sf]));
  const fallbackTarget =
    (params.defaultSubjectId && targetById.get(params.defaultSubjectId.toLowerCase())) || targets[0];
  const fallbackSubFolder =
    (params.defaultSubFolderId && subFolderById.get(params.defaultSubFolderId.toLowerCase())) ||
    subFolderById.get('lecture') ||
    subFolders[0] || { id: 'lecture', title: 'Lectures' };

  const sourceUrlIndex = buildSourceUrlIndex(rawText);
  if (sourceUrlIndex.normalizedSet.size === 0) {
    const nonEmptyLines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
    return {
      ok: true,
      model: 'strict-url-validator',
      detectedSummary: 'No valid http/https links were found in your notepad. Add real links to prepare uploads.',
      rows: [],
      skippedLinesCount: nonEmptyLines
    };
  }

  const catalogLines = targets
    .map((t) => `- subjectId="${t.id}" | batch="${t.batchLabel}" (batchKey="${t.batchKey}") | subject="${t.cleanTitle}"`)
    .join('\n');

  const folderLines = subFolders
    .map((sf) => `- subFolderId="${sf.id}" | name="${sf.title}"`)
    .join('\n');

  const systemInstruction = [
    'You are the Study Alpha Pro Smart Notepad Parser Engine.',
    'The admin uploads a raw .txt notepad file or pasted lines describing educational study materials (lectures, notes, PDFs, DPPs, modules, tests, books, etc.) with real URLs provided by the admin.',
    'Your job is to extract ONLY rows that explicitly contain an http/https URL verbatim from the raw notepad, in the EXACT top-to-bottom order it appears.',
    '',
    'CRITICAL RULES:',
    '1. CONTEXT CARRY-FORWARD: Section headers like "Batch: Aarambh", "Udaan - Hindi - Lectures", "# Project 45 Maths Notes", or "Format: Lecture" apply to ALL subsequent URL rows underneath them until another header overrides batch, subject, or format.',
    '2. EXACT CATALOG MATCHING: You MUST pick subjectId strictly from the ALLOWED TARGETS list and subFolderId strictly from the ALLOWED FOLDERS list.',
    '3. DEFAULT FALLBACK: If a row has no explicit batch/subject in the notepad or preceding headers, use the DEFAULT target and DEFAULT folder.',
    '4. SMART TITLE & TOPIC: Extract a clean, human-readable title (never leave URL as title if a name/label is on the line; if only a URL is given, derive a concise title like "Lecture 1" or filename). Extract chapter/topic if mentioned.',
    '5. PAIRED NOTE URL: If a single row/entry has BOTH a video lecture URL and a note/PDF URL on the same row or labeled right beside it (e.g. "Video: ... | Note: ..."), set url to the video URL, subFolderId="lecture", and put the PDF link in noteUrl.',
    '6. ZERO FABRICATION (STRICT): NEVER invent, guess, search, autocomplete, or insert any YouTube, Google Drive, or external URL that does not literally appear character-for-character inside RAW NOTEPAD (.TXT) CONTENT TO PARSE. Skip any line that does not contain a verbatim http/https URL.',
    '7. OUTPUT FORMAT: Return valid JSON matching the exact schema.'
  ].join('\n');

  const prompt = [
    `ALLOWED TARGETS (pick exact subjectId):`,
    catalogLines,
    '',
    `ALLOWED FOLDERS / FORMATS (pick exact subFolderId):`,
    folderLines,
    '',
    `DEFAULT FALLBACK if unspecified: subjectId="${fallbackTarget.id}" (${fallbackTarget.batchLabel} > ${fallbackTarget.cleanTitle}), subFolderId="${fallbackSubFolder.id}" (${fallbackSubFolder.title}).`,
    '',
    'RAW NOTEPAD (.TXT) CONTENT TO PARSE:',
    '---START_NOTEPAD---',
    rawText,
    '---END_NOTEPAD---'
  ].join('\n');

  const ai = getGeminiClient(apiKey);

  const schemaConfig = {
    type: Type.OBJECT,
    properties: {
      detectedSummary: {
        type: Type.STRING,
        description: 'Short 1-sentence summary of what batches, subjects, and row count were detected.'
      },
      rows: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            url: { type: Type.STRING },
            noteUrl: { type: Type.STRING },
            subjectId: { type: Type.STRING },
            subFolderId: { type: Type.STRING },
            topic: { type: Type.STRING },
            mediaKind: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
            aiReason: { type: Type.STRING }
          },
          required: ['title', 'url', 'subjectId', 'subFolderId']
        }
      }
    },
    required: ['detectedSummary', 'rows']
  };

  let responseText = '';
  let modelUsed = MODEL_NOTEPAD_PRIMARY;
  let lastErr: unknown = null;

  const modelAttempts: Array<{ model: string; level: ThinkingLevel; timeoutMs: number }> = [
    { model: MODEL_NOTEPAD_PRIMARY, level: ThinkingLevel.LOW, timeoutMs: 14_000 },
    { model: MODEL_NOTEPAD_BALANCED, level: ThinkingLevel.LOW, timeoutMs: 15_000 },
    { model: MODEL_NOTEPAD_FALLBACK, level: ThinkingLevel.LOW, timeoutMs: 16_000 }
  ];

  for (const attempt of modelAttempts) {
    try {
      const response = await withNotepadTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: attempt.level },
            responseMimeType: 'application/json',
            responseSchema: schemaConfig
          }
        }),
        attempt.timeoutMs,
        `notepad-parse:${attempt.model}`
      );
      const text = (response.text || '').trim();
      if (!text) {
        throw new Error('Gemini returned empty notepad output.');
      }
      responseText = text;
      modelUsed = attempt.model;
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (lastErr || !responseText) {
    const details = extractRetryErrorDetails(lastErr);
    throw new NotepadAiError(details.code, details.message, details.status, modelUsed);
  }

  let parsedPayload: {
    detectedSummary?: string;
    rows?: Array<Record<string, unknown>>;
  };
  try {
    parsedPayload = JSON.parse(responseText || '{}');
  } catch {
    throw new NotepadAiError(
      'INVALID_AI_JSON',
      'Gemini returned an unreadable response. Please try analyzing your notepad again.',
      502,
      modelUsed
    );
  }

  const rawRows = Array.isArray(parsedPayload.rows) ? parsedPayload.rows : [];
  const validatedRows: ParsedNotepadUploadRow[] = [];
  const seenBucketMediaKeys = new Set<string>();
  const seenBucketTitleKeys = new Set<string>();
  let skippedLinesCount = 0;

  for (const item of rawRows.slice(0, 300)) {
    const safeUrl = isSafeHttpUrl(String(item?.url || ''));
    if (!safeUrl || !isUrlPresentInSource(safeUrl, sourceUrlIndex)) {
      skippedLinesCount += 1;
      continue;
    }

    const rawNoteUrl = item?.noteUrl ? isSafeHttpUrl(String(item.noteUrl)) : '';
    const safeNoteUrl = rawNoteUrl && isUrlPresentInSource(rawNoteUrl, sourceUrlIndex) ? rawNoteUrl : '';
    const requestedSubjectId = String(item?.subjectId || '').trim().toLowerCase();
    const matchedTarget = targetById.get(requestedSubjectId) || fallbackTarget;

    const requestedSubFolderId = String(item?.subFolderId || '').trim().toLowerCase();
    const matchedSubFolder = subFolderById.get(requestedSubFolderId) || fallbackSubFolder;

    const cleanTitle =
      String(item?.title || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180) || `Item ${validatedRows.length + 1}`;
    const cleanTopic = String(item?.topic || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    const mediaKind = inferMediaKind(
      matchedSubFolder.id,
      safeUrl,
      typeof item?.mediaKind === 'string' ? item.mediaKind : undefined
    );

    const canonical = getMaterialCanonicalKeys({
      title: cleanTitle,
      subjectId: matchedTarget.id,
      subFolderId: matchedSubFolder.id,
      driveUrl: safeUrl,
      pdfUrl: safeNoteUrl || undefined,
      type: mediaKind
    });
    if (
      (canonical.bucketMediaKey && seenBucketMediaKeys.has(canonical.bucketMediaKey)) ||
      (canonical.bucketTitleKey && seenBucketTitleKeys.has(canonical.bucketTitleKey))
    ) {
      skippedLinesCount += 1;
      continue;
    }
    if (canonical.bucketMediaKey) seenBucketMediaKeys.add(canonical.bucketMediaKey);
    if (canonical.bucketTitleKey) seenBucketTitleKeys.add(canonical.bucketTitleKey);

    const rawConf = Number(item?.confidence);
    const confidence = Number.isFinite(rawConf) ? Math.max(0.1, Math.min(1, rawConf)) : 0.92;

    validatedRows.push({
      rowNumber: validatedRows.length + 1,
      title: cleanTitle,
      url: safeUrl,
      noteUrl: safeNoteUrl || undefined,
      batchKey: matchedTarget.batchKey,
      batchLabel: matchedTarget.batchLabel,
      subjectId: matchedTarget.id,
      subjectLabel: matchedTarget.cleanTitle,
      subFolderId: matchedSubFolder.id,
      subFolderLabel: matchedSubFolder.title,
      topic: cleanTopic,
      mediaKind,
      confidence,
      aiReason: String(item?.aiReason || `${matchedTarget.batchLabel} › ${matchedTarget.cleanTitle} › ${matchedSubFolder.title}`).slice(0, 160)
    });
  }

  return {
    ok: true,
    model: modelUsed,
    detectedSummary:
      String(parsedPayload.detectedSummary || '').trim() ||
      `Detected ${validatedRows.length} uploadable row${validatedRows.length === 1 ? '' : 's'} ready for real-time upload.`,
    rows: validatedRows,
    skippedLinesCount
  };
}

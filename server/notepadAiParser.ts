import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const MODEL_NOTEPAD_PARSER = 'gemini-4-hydrogen';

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
  exclusiveCategory?: 'corn' | 'leaks';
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

  constructor(code: string, message: string, statusCode = 502, model = MODEL_NOTEPAD_PARSER) {
    super(message);
    this.name = 'NotepadAiError';
    this.code = code;
    this.statusCode = statusCode;
    this.model = model;
  }
}

function getSanitizedGeminiApiKey(): string {
  const raw = String(process.env.GEMINI_API_KEY || '').trim();
  if (!raw) return '';
  const cleaned = raw.replace(/^["'`\s]+|["'`\s]+$/g, '');
  if (!cleaned || cleaned.toLowerCase().includes('placeholder')) return '';
  return cleaned;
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
    sub === 'corn' ||
    sub === 'leaks' ||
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

  const targetById = new Map(targets.map((t) => [t.id, t]));
  const subFolderById = new Map(subFolders.map((sf) => [sf.id, sf]));
  const fallbackTarget =
    (params.defaultSubjectId && targetById.get(params.defaultSubjectId)) || targets[0];
  const fallbackSubFolder =
    (params.defaultSubFolderId && subFolderById.get(params.defaultSubFolderId)) ||
    subFolderById.get('lecture') ||
    subFolders[0] || { id: 'lecture', title: 'Lectures' };

  const catalogLines = targets
    .map((t) => `- subjectId="${t.id}" | batch="${t.batchLabel}" (batchKey="${t.batchKey}") | subject="${t.cleanTitle}"`)
    .join('\n');

  const folderLines = subFolders
    .map((sf) => `- subFolderId="${sf.id}" | name="${sf.title}"`)
    .join('\n');

  const systemInstruction = [
    'You are the Study Alpha Pro Smart AI Notepad Auto-Uploader Engine.',
    'The admin uploads a raw .txt notepad file or pasted lines describing educational study materials (lectures, notes, PDFs, DPPs, modules, tests, books, etc.) with URLs.',
    'Your job is to extract EVERY uploadable row that contains a valid http/https URL, in the EXACT top-to-bottom order it appears in the notepad.',
    '',
    'CRITICAL RULES:',
    '1. CONTEXT CARRY-FORWARD: Section headers like "Batch: Aarambh", "Udaan - Hindi - Lectures", "# Project 45 Maths Notes", or "Format: Lecture" apply to ALL subsequent URL rows underneath them until another header overrides batch, subject, or format.',
    '2. EXACT CATALOG MATCHING: You MUST pick subjectId strictly from the ALLOWED TARGETS list and subFolderId strictly from the ALLOWED FOLDERS list. Match Hindi / Hindi A / Hindi B / Maths / Physics / Chemistry / Biology / SST / English / Sanskrit / IT / Marathon and batches Aarambh / Udaan / Project 45 (P45) / Abhay / Partner / MPS / Exclusive / Custom accurately.',
    '3. DEFAULT FALLBACK: If a row has no explicit batch/subject in the notepad or preceding headers, use the DEFAULT target and DEFAULT folder.',
    '4. SMART TITLE & TOPIC: Extract a clean, human-readable title (never leave URL as title if a name/label is on the line; if only a URL is given, derive a concise title like "Lecture 1" or filename). Extract chapter/topic if mentioned.',
    '5. PAIRED NOTE URL: If a single row/entry has BOTH a video lecture URL and a note/PDF URL on the same row or labeled right beside it (e.g. "Video: ... | Note: ..."), set url to the video URL, subFolderId="lecture", and put the PDF link in noteUrl.',
    '6. PRESERVE URLS EXACTLY: Never alter, shorten, or invent URLs. Skip decorative headers, blank lines, or comment lines that contain no URL.',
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

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  let responseText = '';
  try {
    const response = await ai.models.generateContent({
      model: MODEL_NOTEPAD_PARSER,
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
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
                  exclusiveCategory: { type: Type.STRING },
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
        }
      }
    });
    responseText = (response.text || '').trim();
  } catch (err) {
    const details = extractRetryErrorDetails(err);
    throw new NotepadAiError(details.code, details.message, details.status, MODEL_NOTEPAD_PARSER);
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
      MODEL_NOTEPAD_PARSER
    );
  }

  const rawRows = Array.isArray(parsedPayload.rows) ? parsedPayload.rows : [];
  const validatedRows: ParsedNotepadUploadRow[] = [];
  let skippedLinesCount = 0;

  for (const item of rawRows.slice(0, 300)) {
    const safeUrl = isSafeHttpUrl(String(item?.url || ''));
    if (!safeUrl) {
      skippedLinesCount += 1;
      continue;
    }

    const safeNoteUrl = item?.noteUrl ? isSafeHttpUrl(String(item.noteUrl)) : '';
    const requestedSubjectId = String(item?.subjectId || '').trim();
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
    const rawExcl = String(item?.exclusiveCategory || '').trim().toLowerCase();
    const exclusiveCategory: 'corn' | 'leaks' | undefined =
      matchedTarget.id === 'exclusive_content'
        ? rawExcl === 'leaks'
          ? 'leaks'
          : 'corn'
        : undefined;

    const mediaKind = inferMediaKind(
      matchedSubFolder.id,
      safeUrl,
      typeof item?.mediaKind === 'string' ? item.mediaKind : undefined
    );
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
      exclusiveCategory,
      topic: cleanTopic,
      mediaKind,
      confidence,
      aiReason: String(item?.aiReason || `${matchedTarget.batchLabel} › ${matchedTarget.cleanTitle} › ${matchedSubFolder.title}`).slice(0, 160)
    });
  }

  return {
    ok: true,
    model: MODEL_NOTEPAD_PARSER,
    detectedSummary:
      String(parsedPayload.detectedSummary || '').trim() ||
      `Detected ${validatedRows.length} uploadable row${validatedRows.length === 1 ? '' : 's'} ready for real-time upload.`,
    rows: validatedRows,
    skippedLinesCount
  };
}

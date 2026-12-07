export type LiveVoiceStatus = 'idle' | 'connecting' | 'live' | 'error';

export type LiveVoiceName = 'hana' | 'yuki' | 'ananya' | 'aarav' | 'rhea';

export interface LiveVoiceOptionItem {
  id: LiveVoiceName;
  label: string;
  tone: string;
  defaultLanguage?: string;
}

export interface LiveVoiceStartContext {
  targets: Array<{
    id: string;
    title: string;
    batchKey: string;
    batchLabel: string;
    allowedSubFolders?: string[];
  }>;
  subFolders: Array<{
    id: string;
    title: string;
  }>;
}

export interface LiveVoiceAutoSelection {
  transcript: string;
  targetAction: 'material' | 'live_class' | 'folder';
  batchKey: string;
  subjectId: string;
  subFolderId: string;
  exclusiveCategory: 'corn' | 'leaks' | '';
  suggestedTitle: string;
  liveTeacherName: string;
  liveScheduledTime: string;
  summary: string;
  confidence: 'high' | 'medium' | 'low';
  modelsUsed: string[];
}

export interface LiveVoiceCallbacks {
  onStatusChange?: (status: LiveVoiceStatus) => void;
  onInputTranscript?: (text: string, finished: boolean) => void;
  onOutputTranscript?: (text: string, finished: boolean) => void;
  onAutoSelection?: (selection: LiveVoiceAutoSelection) => void;
  onTurnComplete?: () => void;
  onInterrupted?: () => void;
  onSpeakingChange?: (isAssistantSpeaking: boolean) => void;
  onMicLevel?: (level: number) => void;
  onError?: (message: string) => void;
}

const TARGET_INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const HTTP_VAD_PRE_ROLL_FRAMES = 8; // ~170ms pre-roll so first syllable is never clipped
const HTTP_VAD_SPEECH_RMS = 0.013;
const HTTP_VAD_BARGE_IN_RMS = 0.04;
const HTTP_VAD_MIN_SPEECH_MS = 180;
const HTTP_VAD_SILENCE_END_MS = 650;
const HTTP_VAD_MAX_UTTERANCE_MS = 9500;

const DEFAULT_FALLBACK_API_ORIGINS = [
  'https://studyalphapro.netlify.app',
  'https://studyalphapro1065.netlify.app',
  'https://ais-pre-jcm5j7yfiwqrbp37btgim3-484179140346.asia-southeast1.run.app'
];

let cachedWorkingApiOrigin: string | null = null;
let sameOriginApiUnavailableUntil = 0;

function getExplicitConfiguredApiBase(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const raw = (env?.VITE_LIVE_VOICE_BACKEND_URL || env?.VITE_API_BASE_URL || '').trim();
  return raw.replace(/\/+$/, '');
}

/**
 * Returns true when running on a static-only host (like Wasmer static site, GitHub Pages, Firebase Hosting)
 * that serves GET/HEAD static files only and returns HTTP 405/404/HTML for POST /api/* routes.
 */
export function isStaticOnlyHostingOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const host = (window.location.hostname || '').toLowerCase();
  return (
    host.endsWith('.wasmer.app') ||
    host.endsWith('.wasmer.io') ||
    host.endsWith('.github.io') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.web.app') ||
    host.endsWith('.firebaseapp.com')
  );
}

export function markSameOriginApiUnavailable(durationMs = 10 * 60 * 1000): void {
  sameOriginApiUnavailableUntil = Date.now() + durationMs;
  if (cachedWorkingApiOrigin === '') {
    cachedWorkingApiOrigin = null;
  }
}

export function getFallbackApiOrigins(): string[] {
  const currentOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin.replace(/\/+$/, '').toLowerCase()
      : '';
  const explicit = getExplicitConfiguredApiBase();
  const seen = new Set<string>();
  const out: string[] = [];

  const addOrigin = (raw: string) => {
    const clean = raw.trim().replace(/\/+$/, '');
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (lower === currentOrigin || seen.has(lower)) return;
    seen.add(lower);
    out.push(clean);
  };

  if (explicit) addOrigin(explicit);
  for (const fallback of DEFAULT_FALLBACK_API_ORIGINS) {
    addOrigin(fallback);
  }
  return out;
}

export function getApiOriginCandidates(): string[] {
  const explicit = getExplicitConfiguredApiBase();
  const currentOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin.replace(/\/+$/, '').toLowerCase()
      : '';
  const candidates: string[] = [];
  const seen = new Set<string>();

  const pushCandidate = (origin: string) => {
    const normalized = origin.trim().replace(/\/+$/, '');
    const key = normalized ? normalized.toLowerCase() : '__same_origin__';
    if (normalized && normalized.toLowerCase() === currentOrigin) return;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(normalized);
  };

  if (explicit) {
    pushCandidate(explicit);
  }
  if (cachedWorkingApiOrigin !== null) {
    if (cachedWorkingApiOrigin !== '' || Date.now() >= sameOriginApiUnavailableUntil) {
      pushCandidate(cachedWorkingApiOrigin);
    }
  }
  if (!isStaticOnlyHostingOrigin() && Date.now() >= sameOriginApiUnavailableUntil) {
    pushCandidate('');
  }
  for (const fallback of DEFAULT_FALLBACK_API_ORIGINS) {
    pushCandidate(fallback);
  }
  // Last-resort same-origin fallback if somehow all external candidates are unreachable
  if (!seen.has('__same_origin__')) {
    candidates.push('');
  }

  return candidates;
}

/**
 * Resolves the active API base URL for Live Voice & AI command routing.
 * Uses explicit VITE_LIVE_VOICE_BACKEND_URL / VITE_API_BASE_URL if set,
 * caches the last verified working backend origin, uses same-origin ('') on live backends,
 * and automatically routes static hosts (such as Wasmer) to a CORS-enabled Study Alpha Pro API origin.
 */
export function resolveLiveVoiceApiBase(): string {
  const explicit = getExplicitConfiguredApiBase();
  if (explicit) return explicit;
  if (cachedWorkingApiOrigin !== null) {
    if (cachedWorkingApiOrigin !== '' || Date.now() >= sameOriginApiUnavailableUntil) {
      return cachedWorkingApiOrigin;
    }
  }
  if (isStaticOnlyHostingOrigin() || Date.now() < sameOriginApiUnavailableUntil) {
    return getFallbackApiOrigins()[0] || '';
  }
  return '';
}

/**
 * Resilient API fetch helper that automatically recovers from HTTP 405 Method Not Allowed,
 * HTTP 404, SPA text/html rewrites, and gateway errors on static hosts (e.g. Wasmer)
 * by failing over across configured CORS-enabled API backends.
 */
export async function fetchApiWithFallback(
  path: string,
  init?: RequestInit,
  options?: {
    perOriginTimeoutMs?: number;
  }
): Promise<Response> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const candidates = getApiOriginCandidates();
  const callerSignal = init?.signal;
  const perOriginTimeoutMs = options?.perOriginTimeoutMs ?? 0;

  let bestFallbackResponse: Response | null = null;
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i += 1) {
    if (callerSignal?.aborted) {
      throw new DOMException('The operation was aborted.', 'AbortError');
    }

    const origin = candidates[i];
    const url = origin ? `${origin}${normalizedPath}` : normalizedPath;
    const isLast = i === candidates.length - 1;

    let attemptCtrl: AbortController | null = null;
    let attemptTimer: number | null = null;
    let onCallerAbort: (() => void) | null = null;
    let signalToUse: AbortSignal | undefined = callerSignal ?? undefined;

    if (perOriginTimeoutMs > 0 && !isLast) {
      attemptCtrl = new AbortController();
      if (callerSignal) {
        onCallerAbort = () => attemptCtrl?.abort();
        callerSignal.addEventListener('abort', onCallerAbort, { once: true });
      }
      if (typeof window !== 'undefined') {
        attemptTimer = window.setTimeout(() => attemptCtrl?.abort(), perOriginTimeoutMs);
      }
      signalToUse = attemptCtrl.signal;
    }

    try {
      const resp = await fetch(url, {
        ...init,
        mode: origin ? 'cors' : init?.mode,
        signal: signalToUse
      });

      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const isHtmlRewrite = ct.includes('text/html');
      const isStaticHostRejection =
        resp.status === 405 || resp.status === 404 || isHtmlRewrite;
      const isRetryableBackendDown =
        resp.status === 502 || resp.status === 503 || resp.status === 504;

      if (origin === '' && isStaticHostRejection) {
        markSameOriginApiUnavailable();
      }

      if (resp.ok && !isHtmlRewrite) {
        cachedWorkingApiOrigin = origin;
        return resp;
      }

      // A real non-retryable JSON API response (e.g. 400 validation or 429 rate-limit)
      if (!isStaticHostRejection && !isRetryableBackendDown && !isHtmlRewrite) {
        cachedWorkingApiOrigin = origin;
        return resp;
      }

      // Preserve the most informative response (prefer JSON 503/500 over raw 405/404/HTML)
      if (
        !bestFallbackResponse ||
        ((bestFallbackResponse.status === 405 ||
          bestFallbackResponse.status === 404 ||
          (bestFallbackResponse.headers.get('content-type') || '').toLowerCase().includes('text/html')) &&
          !isStaticHostRejection)
      ) {
        bestFallbackResponse = resp;
      }

      if (isLast) {
        return bestFallbackResponse || resp;
      }
    } catch (err) {
      if (callerSignal?.aborted) {
        throw err;
      }
      lastError = err;
      if (isLast) {
        if (bestFallbackResponse) return bestFallbackResponse;
        throw err;
      }
    } finally {
      if (attemptTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(attemptTimer);
      }
      if (callerSignal && onCallerAbort) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    }
  }

  if (bestFallbackResponse) return bestFallbackResponse;
  throw lastError instanceof Error ? lastError : new Error('AI backend is currently unreachable.');
}

function buildWebSocketUrl(apiBase: string, wsPath: string): string {
  const normalizedPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    const parsed = new URL(apiBase);
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProtocol}//${parsed.host}${normalizedPath}`;
  }
  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProtocol}//${window.location.host}${normalizedPath}`;
}

function sanitizeField(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function normalizeClientHindiTerms(text: string): string {
  return text
    .toLowerCase()
    .replace(/(आरंभ|आरम्भ|arambh)/g, ' aarambh ')
    .replace(/(उड़ान|उडान)/g, ' udaan ')
    .replace(/(अभय)/g, ' abhay ')
    .replace(/(प्रोजेक्ट\s*45|प्रोजेक्ट\s*पैंतालीस)/g, ' project 45 p45 ')
    .replace(/(फिजिक्स|भौतिक\s*विज्ञान|भौतिकी)/g, ' physics ')
    .replace(/(केमिस्ट्री|रसायन\s*विज्ञान|रसायन)/g, ' chemistry ')
    .replace(/(मैथ्स|मैथ|गणित)/g, ' maths mathematics ')
    .replace(/(बायोलॉजी|बायो|जीव\s*विज्ञान)/g, ' biology ')
    .replace(/(सोशल\s*साइंस|सामाजिक\s*विज्ञान|एसएसटी)/g, ' sst social science ')
    .replace(/(अंग्रेजी|अंग्रेज़ी|इंग्लिश)/g, ' english ')
    .replace(/(हिंदी|हिन्दी)/g, ' hindi ')
    .replace(/(संस्कृत)/g, ' sanskrit ')
    .replace(/(कंप्यूटर|आईटी)/g, ' it computer ')
    .replace(/(नोट्स|नोट|पीडीएफ)/g, ' notes pdf ')
    .replace(/(लेक्चर|लेक्चर्स|क्लास|वीडियो)/g, ' lecture video ')
    .replace(/(डीपीपी|प्रैक्टिस\s*शीट|वर्कशीट)/g, ' dpp ')
    .replace(/(सैंपल\s*पेपर|सैम्पल\s*पेपर)/g, ' sample paper ')
    .replace(/(टेस्ट|एग्जाम|परीक्षा)/g, ' test ')
    .replace(/(फोटो|फोटोज|इमेज|तस्वीर)/g, ' photos ')
    .replace(/(मॉड्यूल|मॉड्यूल्स)/g, ' modules ')
    .replace(/(एसीपी)/g, ' acp ')
    .replace(/(प्रश्न|सवाल|क्यू\s*एंड\s*ए)/g, ' qna ');
}

function detectClientBatchHint(text: string): string {
  const lower = text.toLowerCase();
  if (/(udaan|उड़ान|उडान)/i.test(lower)) return 'udaan';
  if (/(abhay|अभय)/i.test(lower)) return 'abhay';
  if (/(project\s*45|p45|प्रोजेक्ट\s*45)/i.test(lower)) return 'p45';
  if (/(aarambh|arambh|आरंभ|आरम्भ)/i.test(lower)) return 'aarambh';
  if (/(exclusive|एक्सक्लूसिव)/i.test(lower)) return 'exclusive';
  if (/(science\s*(and|&)\s*fun|साइंस\s*एंड\s*फन)/i.test(lower)) return 'scienceandfun';
  if (/(marathon|मैराथन)/i.test(lower)) return 'marathon';
  if (/(mps|एमपीएस)/i.test(lower)) return 'mps';
  return '';
}

function detectClientSubFolderFromText(
  rawText: string,
  allowedIds: string[],
  subFolders: Array<{ id: string; title: string }>
): string | null {
  const normalized = normalizeClientHindiTerms(rawText).trim();
  if (!normalized) return null;

  const exact = allowedIds.find((id) => id.toLowerCase() === normalized);
  if (exact) return exact;

  const findAllowed = (pattern: RegExp): string | null => {
    const byId = allowedIds.find((id) => pattern.test(id));
    if (byId) return byId;
    const byMeta = subFolders.find(
      (f) => allowedIds.includes(f.id) && (pattern.test(f.id) || pattern.test(f.title))
    );
    return byMeta ? byMeta.id : null;
  };

  if (/\b(sample\s*paper|sample\s*papers|sample)\b/i.test(normalized)) {
    const hit = findAllowed(/sample/i);
    if (hit) return hit;
  }
  if (/\b(dpp|dpps|daily\s*practice|practice\s*sheet|worksheet)\b/i.test(normalized)) {
    const hit = findAllowed(/dpp/i);
    if (hit) return hit;
  }
  if (/\b(acp)\b/i.test(normalized)) {
    const hit = findAllowed(/acp/i);
    if (hit) return hit;
  }
  if (/\b(module|modules)\b/i.test(normalized)) {
    const hit = findAllowed(/module/i);
    if (hit) return hit;
  }
  if (/\b(q&a|qna|question\s*answer|important\s*question|questions)\b/i.test(normalized)) {
    const hit = findAllowed(/qna|q&a|question/i);
    if (hit) return hit;
  }
  if (/\b(test|tests|exam|paper|mock|quiz)\b/i.test(normalized)) {
    const hit = findAllowed(/test|exam/i);
    if (hit) return hit;
  }
  if (/\b(photo|photos|pic|pics|image|images|img)\b/i.test(normalized)) {
    const hit = findAllowed(/photo|img|pic/i);
    if (hit) return hit;
  }
  if (/\b(notes|note|pdf|pdfs|slide|slides|handwritten|summary)\b/i.test(normalized)) {
    const hit = findAllowed(/note/i);
    if (hit) return hit;
  }
  if (/\b(lecture|lectures|video|videos|class|classes|lec|recording)\b/i.test(normalized)) {
    const hit = findAllowed(/lecture|video/i);
    if (hit) return hit;
  }

  const fuzzy = subFolders.find(
    (f) =>
      allowedIds.includes(f.id) &&
      (normalized.includes(f.id.toLowerCase()) ||
        (f.title.length >= 3 && normalized.includes(f.title.toLowerCase())))
  );
  return fuzzy ? fuzzy.id : null;
}

function normalizeClientToolSelection(
  rawArgs: Record<string, unknown>,
  context: LiveVoiceStartContext | undefined,
  fallbackTranscript: string,
  modelLabel: string
): LiveVoiceAutoSelection | null {
  const targets = context?.targets || [];
  const subFolders = context?.subFolders || [];
  if (targets.length === 0) return null;

  const rawSubjectId = sanitizeField(rawArgs.subjectId, 80).toLowerCase();
  const rawBatchKey = sanitizeField(rawArgs.batchKey, 60).toLowerCase();
  const rawSubFolderId = sanitizeField(rawArgs.subFolderId, 60).toLowerCase();
  const rawAction = sanitizeField(rawArgs.targetAction, 30).toLowerCase();
  const rawExclusive = sanitizeField(rawArgs.exclusiveCategory, 20).toLowerCase();
  const suggestedTitle = sanitizeField(rawArgs.suggestedTitle, 140);
  const liveTeacherName = sanitizeField(rawArgs.liveTeacherName, 80);
  const liveScheduledTime = sanitizeField(rawArgs.liveScheduledTime, 60);
  const transcript =
    sanitizeField(rawArgs.spokenTranscript, 240) || sanitizeField(fallbackTranscript, 240);

  const normalizedTranscript = normalizeClientHindiTerms(transcript);
  const explicitBatchHint =
    detectClientBatchHint(rawBatchKey) || detectClientBatchHint(transcript) || rawBatchKey;

  let matchedTarget: (typeof targets)[number] | undefined;

  if (explicitBatchHint) {
    const batchTargets = targets.filter((t) => {
      const cleanBatch = `${t.batchKey} ${t.batchLabel}`.toLowerCase();
      return cleanBatch.includes(explicitBatchHint) || t.id.toLowerCase().startsWith(`${explicitBatchHint}_`);
    });
    if (batchTargets.length > 0) {
      if (rawSubjectId) {
        matchedTarget =
          batchTargets.find((t) => t.id.toLowerCase() === rawSubjectId) ||
          batchTargets.find(
            (t) =>
              t.id.toLowerCase().endsWith(`_${rawSubjectId}`) ||
              t.id.toLowerCase().includes(rawSubjectId) ||
              t.title.toLowerCase() === rawSubjectId ||
              t.title.toLowerCase().includes(rawSubjectId)
          );
      }
      if (!matchedTarget) {
        const batchQuery = `${rawSubjectId} ${normalizedTranscript}`.toLowerCase();
        let bestBatchScore = 0;
        for (const t of batchTargets) {
          let score = 0;
          const cleanTitle = t.title.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
          for (const word of cleanTitle.split(/\s+/).filter((w) => w.length >= 3)) {
            if (batchQuery.includes(word)) score += 5;
          }
          if (score > bestBatchScore) {
            bestBatchScore = score;
            matchedTarget = t;
          }
        }
        if (bestBatchScore < 4) matchedTarget = undefined;
      }
    }
  }

  if (!matchedTarget && rawSubjectId) {
    matchedTarget =
      targets.find((t) => t.id.toLowerCase() === rawSubjectId) ||
      targets.find(
        (t) =>
          t.id.toLowerCase().includes(rawSubjectId) ||
          t.title.toLowerCase() === rawSubjectId ||
          `${t.batchKey} ${t.title}`.toLowerCase().includes(rawSubjectId)
      );
  }

  if (!matchedTarget && (explicitBatchHint || normalizedTranscript)) {
    const combinedQuery = `${explicitBatchHint} ${rawSubjectId} ${normalizedTranscript}`.toLowerCase();
    let bestScore = 0;
    for (const t of targets) {
      let score = 0;
      const cleanTitle = t.title.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
      const cleanBatch = `${t.batchKey} ${t.batchLabel}`.toLowerCase();
      if (explicitBatchHint && cleanBatch.includes(explicitBatchHint)) score += 4;
      for (const word of cleanTitle.split(/\s+/).filter((w) => w.length >= 3)) {
        if (combinedQuery.includes(word)) score += 5;
      }
      if (t.batchKey && combinedQuery.includes(t.batchKey.toLowerCase())) score += 3;
      if (score > bestScore) {
        bestScore = score;
        matchedTarget = t;
      }
    }
    if (bestScore < 4) matchedTarget = undefined;
  }

  if (!matchedTarget) return null;

  const allowedIds =
    matchedTarget.allowedSubFolders && matchedTarget.allowedSubFolders.length > 0
      ? matchedTarget.allowedSubFolders
      : subFolders.map((f) => f.id);

  const fromRawSubFolder = rawSubFolderId
    ? detectClientSubFolderFromText(rawSubFolderId, allowedIds, subFolders)
    : null;
  const fromTranscript = transcript
    ? detectClientSubFolderFromText(transcript, allowedIds, subFolders)
    : null;

  const subFolderId =
    (fromTranscript && (!fromRawSubFolder || fromRawSubFolder === 'lecture')
      ? fromTranscript
      : fromRawSubFolder || fromTranscript) ||
    allowedIds[0] ||
    'lecture';

  const targetAction: LiveVoiceAutoSelection['targetAction'] =
    rawAction === 'live_class' ||
    rawAction === 'folder' ||
    /\b(live\s*class|schedule\s*live|लाइव\s*क्लास)\b/i.test(normalizedTranscript)
      ? rawAction === 'folder'
        ? 'folder'
        : 'live_class'
      : 'material';

  const exclusiveCategory: LiveVoiceAutoSelection['exclusiveCategory'] =
    matchedTarget.id === 'exclusive_content'
      ? rawExclusive === 'leaks' || /\bleak/i.test(normalizedTranscript)
        ? 'leaks'
        : rawExclusive === 'corn' || rawExclusive === 'porn' || /\b(corn|porn)\b/i.test(normalizedTranscript)
        ? 'corn'
        : ''
      : '';

  const folderLabel = subFolders.find((f) => f.id === subFolderId)?.title || subFolderId;
  const cleanBatchLabel = (matchedTarget.batchLabel || matchedTarget.batchKey || '').replace(
    /\s*Batch$/i,
    ''
  );
  const summary =
    targetAction === 'live_class'
      ? `Auto-selected Live Class: ${cleanBatchLabel} › ${matchedTarget.title}${
          liveScheduledTime ? ` (${liveScheduledTime})` : ''
        }`
      : `Auto-selected: ${cleanBatchLabel} › ${matchedTarget.title} › ${folderLabel}`;

  return {
    transcript: transcript || summary,
    targetAction,
    batchKey: matchedTarget.batchKey,
    subjectId: matchedTarget.id,
    subFolderId,
    exclusiveCategory,
    suggestedTitle,
    liveTeacherName,
    liveScheduledTime,
    summary,
    confidence: 'high',
    modelsUsed: [modelLabel]
  };
}

function downsampleFloat32ToInt16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number
): Int16Array {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outputLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < outputLength) {
    const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += input[i];
      count++;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }

  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function int16ToBase64(pcm: Int16Array): string {
  return bytesToBase64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const byteLen = binary.length;
  const sampleCount = Math.floor(byteLen / 2);
  const bytes = new Uint8Array(sampleCount * 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const floats = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    floats[i] = view.getInt16(i * 2, true) / 32768;
  }
  return floats;
}

function encodeInt16ChunksToWavBase64(chunks: Int16Array[], sampleRate: number): string {
  let totalSamples = 0;
  for (const chunk of chunks) {
    totalSamples += chunk.length;
  }
  const dataBytes = totalSamples * 2;
  const wavBuffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(wavBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      view.setInt16(offset, chunk[i], true);
      offset += 2;
    }
  }

  return bytesToBase64(new Uint8Array(wavBuffer));
}

interface LiveVoiceStatusProbe {
  ok: boolean;
  configured: boolean;
  transport: 'ws' | 'direct-live' | 'http-turn';
  wsPath: string;
  tokenPath: string;
  httpTurnPath: string;
  isJsonBackend: boolean;
}

interface DirectLiveTokenResponse {
  ok: boolean;
  token?: string;
  wsUrl?: string;
  model?: string;
  prebuiltVoiceName?: string;
  playbackRate?: number;
  supportsThinkingLevel?: boolean;
  supportsNonBlockingTool?: boolean;
  systemInstruction?: string;
  error?: string;
  message?: string;
}

export class LiveVoiceClient {
  private static activeInstances = new Set<LiveVoiceClient>();

  /**
   * Hard privacy kill-switch: immediately terminates EVERY active LiveVoiceClient
   * instance, stops all microphone tracks, aborts in-flight HTTP turns, closes audio contexts, and closes sockets.
   */
  public static stopAllActive(): void {
    const snapshot = Array.from(LiveVoiceClient.activeInstances);
    for (const instance of snapshot) {
      try {
        instance.disconnect();
      } catch {
        // ignore cleanup errors
      }
    }
    LiveVoiceClient.activeInstances.clear();
  }

  private ws: WebSocket | null = null;
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private playbackOutputNode: AudioNode | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;
  private scheduledSources = new Set<AudioBufferSourceNode>();
  private nextPlaybackTime = 0;
  private playbackRate = 1.0;
  private muted = false;
  private ready = false;
  private closedManually = false;
  private connectSeq = 0;
  private status: LiveVoiceStatus = 'idle';
  private callbacks: LiveVoiceCallbacks;

  // Multi-transport state:
  // - 'ws': Node/Express backend WebSocket proxy (/ws/live-voice)
  // - 'direct-live': Real-time bidirectional Gemini Live WebSocket via Netlify Edge Ephemeral Auth Token (~300–700ms!)
  // - 'http-turn': Ultra-fast single-pass HTTPS fallback (/api/ai/live-voice/turn)
  private transportMode: 'ws' | 'direct-live' | 'http-turn' = 'ws';
  private activeVoiceName: LiveVoiceName = 'yuki';
  private activeContext?: LiveVoiceStartContext;
  private apiBase = '';
  private tokenPath = '/api/ai/live-voice/token';
  private httpTurnPath = '/api/ai/live-voice/turn';
  private activeFetchAbort: AbortController | null = null;
  private httpTurnInFlight = false;
  private lastDirectUserTranscript = '';

  constructor(callbacks: LiveVoiceCallbacks = {}) {
    this.callbacks = callbacks;
  }

  private setStatus(next: LiveVoiceStatus): void {
    this.status = next;
    this.callbacks.onStatusChange?.(next);
  }

  public getStatus(): LiveVoiceStatus {
    return this.status;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.mediaStream) {
      this.mediaStream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    }
    if (muted) {
      if (this.ws?.readyState === WebSocket.OPEN && this.ready) {
        try {
          if (this.transportMode === 'ws') {
            this.ws.send(JSON.stringify({ type: 'audio_end' }));
          } else if (this.transportMode === 'direct-live') {
            this.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
          }
        } catch {
          // ignore
        }
      }
      this.callbacks.onMicLevel?.(0);
    }
  }

  public sendText(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed || !this.ready || this.closedManually) {
      return false;
    }
    if (this.transportMode === 'http-turn') {
      this.clearPlaybackQueue();
      void this.sendHttpVoiceTurn({ text: trimmed }, this.connectSeq);
      return true;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.clearPlaybackQueue();
    if (this.transportMode === 'direct-live') {
      this.lastDirectUserTranscript = trimmed;
      this.ws.send(
        JSON.stringify({
          clientContent: {
            turns: [{ role: 'user', parts: [{ text: trimmed }] }],
            turnComplete: true
          }
        })
      );
      return true;
    }
    this.ws.send(JSON.stringify({ type: 'text', text: trimmed }));
    return true;
  }

  private clearPlaybackQueue(): void {
    for (const src of this.scheduledSources) {
      try {
        src.stop();
      } catch {
        // ignore
      }
      try {
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.scheduledSources.clear();
    if (this.playbackCtx) {
      this.nextPlaybackTime = this.playbackCtx.currentTime;
    } else {
      this.nextPlaybackTime = 0;
    }
    this.callbacks.onSpeakingChange?.(false);
  }

  private enqueueOutputAudio(base64Pcm: string): void {
    if (!this.playbackCtx) return;
    if (this.playbackCtx.state === 'suspended') {
      void this.playbackCtx.resume().catch(() => {});
    }

    const floats = base64Pcm16ToFloat32(base64Pcm);
    if (floats.length === 0) return;

    const buffer = this.playbackCtx.createBuffer(1, floats.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(floats, 0);

    const source = this.playbackCtx.createBufferSource();
    source.buffer = buffer;
    const rate = Math.max(0.85, Math.min(1.25, this.playbackRate || 1.0));
    source.playbackRate.value = rate;
    source.connect(this.playbackOutputNode || this.playbackCtx.destination);

    const now = this.playbackCtx.currentTime;
    const isNewBurst = this.scheduledSources.size === 0 || this.nextPlaybackTime < now;
    const startAt = isNewBurst ? now + 0.015 : Math.max(now, this.nextPlaybackTime);
    this.nextPlaybackTime = startAt + buffer.duration / rate;

    this.scheduledSources.add(source);
    this.callbacks.onSpeakingChange?.(true);

    source.onended = () => {
      this.scheduledSources.delete(source);
      if (this.scheduledSources.size === 0) {
        this.callbacks.onSpeakingChange?.(false);
      }
    };

    try {
      source.start(startAt);
    } catch {
      this.scheduledSources.delete(source);
    }
  }

  private async playOutputWavBase64(base64Wav: string, seq: number): Promise<void> {
    if (this.closedManually || seq !== this.connectSeq || !this.playbackCtx || !base64Wav) return;
    if (this.playbackCtx.state === 'suspended') {
      await this.playbackCtx.resume().catch(() => {});
    }
    if (this.closedManually || seq !== this.connectSeq || !this.playbackCtx) return;

    try {
      const arrayBuf = base64ToArrayBuffer(base64Wav);
      const audioBuffer = await this.playbackCtx.decodeAudioData(arrayBuf.slice(0));
      if (this.closedManually || seq !== this.connectSeq || !this.playbackCtx) return;

      this.clearPlaybackQueue();
      const source = this.playbackCtx.createBufferSource();
      source.buffer = audioBuffer;
      const rate = Math.max(0.85, Math.min(1.25, this.playbackRate || 1.0));
      source.playbackRate.value = rate;
      source.connect(this.playbackOutputNode || this.playbackCtx.destination);

      this.scheduledSources.add(source);
      this.callbacks.onSpeakingChange?.(true);

      source.onended = () => {
        this.scheduledSources.delete(source);
        if (this.scheduledSources.size === 0) {
          this.callbacks.onSpeakingChange?.(false);
          this.callbacks.onTurnComplete?.();
        }
      };

      source.start(this.playbackCtx.currentTime + 0.01);
    } catch {
      this.callbacks.onSpeakingChange?.(false);
      this.callbacks.onTurnComplete?.();
    }
  }

  private async probeLiveVoiceStatusOnce(
    apiBase: string,
    timeoutMs: number
  ): Promise<LiveVoiceStatusProbe> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(`${apiBase}/api/ai/live-voice/status`, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store'
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.ok || !ct.includes('application/json')) {
        return {
          ok: false,
          configured: false,
          transport: 'ws',
          wsPath: '/ws/live-voice',
          tokenPath: '/api/ai/live-voice/token',
          httpTurnPath: '/api/ai/live-voice/turn',
          isJsonBackend: false
        };
      }
      const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      const rawTransport = String(data.transport || '');
      const transport: LiveVoiceStatusProbe['transport'] =
        rawTransport === 'direct-live'
          ? 'direct-live'
          : rawTransport === 'http-turn'
          ? 'http-turn'
          : 'ws';
      return {
        ok: Boolean(data.ok),
        configured: data.configured !== false,
        transport,
        wsPath: typeof data.wsPath === 'string' && data.wsPath ? data.wsPath : '/ws/live-voice',
        tokenPath:
          typeof data.tokenPath === 'string' && data.tokenPath
            ? data.tokenPath
            : '/api/ai/live-voice/token',
        httpTurnPath:
          typeof data.httpTurnPath === 'string' && data.httpTurnPath
            ? data.httpTurnPath
            : '/api/ai/live-voice/turn',
        isJsonBackend: true
      };
    } catch {
      return {
        ok: false,
        configured: false,
        transport: 'ws',
        wsPath: '/ws/live-voice',
        tokenPath: '/api/ai/live-voice/token',
        httpTurnPath: '/api/ai/live-voice/turn',
        isJsonBackend: false
      };
    } finally {
      window.clearTimeout(timer);
    }
  }

  private async probeLiveVoiceStatus(apiBase: string): Promise<LiveVoiceStatusProbe> {
    const first = await this.probeLiveVoiceStatusOnce(apiBase, 4500);
    if (first.isJsonBackend) {
      cachedWorkingApiOrigin = apiBase;
      return first;
    }
    if (apiBase === '') {
      markSameOriginApiUnavailable();
    }
    for (const fallbackOrigin of getFallbackApiOrigins()) {
      if (fallbackOrigin === apiBase) continue;
      const probe = await this.probeLiveVoiceStatusOnce(fallbackOrigin, 4000);
      if (probe.isJsonBackend) {
        cachedWorkingApiOrigin = fallbackOrigin;
        return probe;
      }
    }
    return this.probeLiveVoiceStatusOnce(apiBase, 3500);
  }

  private detachMicCaptureNodes(): void {
    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // ignore
      }
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // ignore
      }
      this.silentGainNode = null;
    }
  }

  public async connect(options: {
    voiceName: LiveVoiceName;
    context?: LiveVoiceStartContext;
  }): Promise<void> {
    LiveVoiceClient.stopAllActive();
    this.disconnect();

    const seq = ++this.connectSeq;
    this.closedManually = false;
    this.ready = false;
    this.muted = false;
    this.lastDirectUserTranscript = '';
    this.activeVoiceName = options.voiceName;
    this.activeContext = options.context;
    this.apiBase = resolveLiveVoiceApiBase();
    LiveVoiceClient.activeInstances.add(this);
    this.setStatus('connecting');

    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      LiveVoiceClient.activeInstances.delete(this);
      this.setStatus('error');
      this.callbacks.onError?.('Live voice requires microphone support in this browser.');
      return;
    }

    const isCancelled = () => this.closedManually || seq !== this.connectSeq;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        throw new Error('Web Audio API is not supported in this browser.');
      }

      const statusPromise = this.probeLiveVoiceStatus(this.apiBase);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      // CRITICAL PRIVACY GUARD #1
      if (isCancelled()) {
        stream.getTracks().forEach((track) => {
          track.enabled = false;
          try {
            track.stop();
          } catch {
            // ignore
          }
        });
        return;
      }

      this.mediaStream = stream;

      const captureCtx = new AudioCtx({ latencyHint: 'interactive' });
      let playbackCtx: AudioContext;
      try {
        playbackCtx = new AudioCtx({
          sampleRate: OUTPUT_SAMPLE_RATE,
          latencyHint: 'interactive'
        });
      } catch {
        playbackCtx = new AudioCtx({ latencyHint: 'interactive' });
      }
      this.captureCtx = captureCtx;
      this.playbackCtx = playbackCtx;

      const isSweetAnimeVoice = options.voiceName === 'yuki' || options.voiceName === 'hana';
      this.playbackRate =
        options.voiceName === 'hana' ? 1.09 : options.voiceName === 'yuki' ? 1.06 : 1.0;

      // Silky vocal clarity chain
      const highpass = playbackCtx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = isSweetAnimeVoice ? 115 : 85;

      const presence = playbackCtx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = isSweetAnimeVoice ? 3100 : 3200;
      presence.Q.value = 0.85;
      presence.gain.value = isSweetAnimeVoice ? 1.8 : 2.2;

      const airShelf = playbackCtx.createBiquadFilter();
      airShelf.type = 'highshelf';
      airShelf.frequency.value = 7800;
      airShelf.gain.value = isSweetAnimeVoice ? 1.6 : 1.0;

      const compressor = playbackCtx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.12;

      const makeupGain = playbackCtx.createGain();
      makeupGain.gain.value = 1.15;

      highpass.connect(presence);
      presence.connect(airShelf);
      airShelf.connect(compressor);
      compressor.connect(makeupGain);
      makeupGain.connect(playbackCtx.destination);
      this.playbackOutputNode = highpass;

      const [probe] = await Promise.all([
        statusPromise,
        captureCtx.state === 'suspended' ? captureCtx.resume() : Promise.resolve(),
        playbackCtx.state === 'suspended' ? playbackCtx.resume() : Promise.resolve()
      ]);

      // CRITICAL PRIVACY GUARD #2
      if (isCancelled()) {
        this.cleanupResources();
        return;
      }

      this.tokenPath = probe.tokenPath || '/api/ai/live-voice/token';
      this.httpTurnPath = probe.httpTurnPath || '/api/ai/live-voice/turn';

      if (probe.isJsonBackend && !probe.configured) {
        this.callbacks.onError?.(
          'AI voice is not configured yet — set GEMINI_API_KEY in Netlify / server Environment Variables and redeploy.'
        );
        this.cleanupResources();
        this.setStatus('error');
        return;
      }

      if (!probe.isJsonBackend) {
        this.callbacks.onError?.(
          'Live voice server endpoint was not found on this deployment. Redeploy with the updated Netlify Edge Functions and set GEMINI_API_KEY in Netlify Environment Variables.'
        );
        this.cleanupResources();
        this.setStatus('error');
        return;
      }

      // Netlify Edge: TRUE real-time bidirectional Gemini Live WebSocket via single-use Ephemeral Token!
      if (probe.transport === 'direct-live') {
        await this.startDirectGeminiLiveSession(seq);
        return;
      }

      if (probe.transport === 'http-turn') {
        this.startHttpTurnSession(seq);
        return;
      }

      // Full-stack Node / Cloud Run / AI Studio: connect via backend WebSocket with automatic failover
      this.startWebSocketSession(seq, probe.wsPath, true);
    } catch (err: unknown) {
      if (isCancelled()) {
        this.cleanupResources();
        return;
      }
      const errorObj = err as { name?: string; message?: string };
      const isDenied =
        errorObj?.name === 'NotAllowedError' || errorObj?.name === 'PermissionDeniedError';
      const message = isDenied
        ? 'Microphone permission was blocked. Allow mic access to start Live Voice.'
        : errorObj?.message || 'Could not initialize live voice audio.';
      this.callbacks.onError?.(message);
      this.cleanupResources();
      this.setStatus('error');
    }
  }

  /**
   * Connects directly to Google's real-time bidirectional Gemini Live WebSocket
   * using a server-minted single-use Ephemeral Auth Token (~300–700ms audio latency on Netlify!).
   */
  private async startDirectGeminiLiveSession(seq: number): Promise<void> {
    const isCancelled = () => this.closedManually || seq !== this.connectSeq;
    if (isCancelled()) return;

    const controller = new AbortController();
    this.activeFetchAbort = controller;
    const tokenTimer = window.setTimeout(() => controller.abort(), 10000);

    let tokenData: DirectLiveTokenResponse | null = null;
    let tokenStatus = 0;
    try {
      const resp = await fetch(`${this.apiBase}${this.tokenPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          voiceName: this.activeVoiceName,
          context: this.activeContext
        })
      });
      tokenStatus = resp.status;
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('application/json')) {
        tokenData = (await resp.json().catch(() => null)) as DirectLiveTokenResponse | null;
      }
    } catch {
      tokenData = null;
    } finally {
      window.clearTimeout(tokenTimer);
      if (this.activeFetchAbort === controller) {
        this.activeFetchAbort = null;
      }
    }

    if (isCancelled()) return;

    if (
      tokenStatus === 401 ||
      tokenStatus === 503 ||
      tokenData?.error === 'GEMINI_KEY_INVALID' ||
      tokenData?.error === 'GEMINI_KEY_MISSING'
    ) {
      this.callbacks.onError?.(
        tokenData?.message ||
          'GEMINI_API_KEY is missing or invalid in Netlify Environment Variables.'
      );
      this.cleanupResources();
      this.setStatus('error');
      return;
    }

    if (!tokenData?.ok || !tokenData.wsUrl || !tokenData.model) {
      // Fallback smoothly to our fast single-pass HTTP-Turn engine if ephemeral token isn't available
      this.startHttpTurnSession(seq);
      return;
    }

    if (typeof tokenData.playbackRate === 'number' && Number.isFinite(tokenData.playbackRate)) {
      this.playbackRate = Math.max(0.85, Math.min(1.25, tokenData.playbackRate));
    }

    this.transportMode = 'direct-live';
    let ws: WebSocket;
    try {
      ws = new WebSocket(tokenData.wsUrl);
    } catch {
      this.startHttpTurnSession(seq);
      return;
    }

    this.ws = ws;
    let fallbackTriggered = false;
    let readyTimer: number | null = window.setTimeout(() => {
      readyTimer = null;
      if (!this.ready && !isCancelled() && this.ws === ws) {
        triggerFallback();
      }
    }, 8000);

    const clearReadyTimer = () => {
      if (readyTimer !== null) {
        window.clearTimeout(readyTimer);
        readyTimer = null;
      }
    };

    const triggerFallback = () => {
      if (fallbackTriggered || isCancelled()) return false;
      fallbackTriggered = true;
      clearReadyTimer();
      this.detachMicCaptureNodes();
      if (this.ws === ws) {
        this.ws = null;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      this.startHttpTurnSession(seq);
      return true;
    };

    const modelName = tokenData.model;
    const prebuiltVoiceName = tokenData.prebuiltVoiceName || 'Leda';
    const systemInstruction = tokenData.systemInstruction || '';
    const supportsThinkingLevel = Boolean(tokenData.supportsThinkingLevel);
    const supportsNonBlockingTool = Boolean(tokenData.supportsNonBlockingTool);

    ws.onopen = () => {
      if (isCancelled() || this.ws !== ws) {
        clearReadyTimer();
        try {
          ws.close(1000, 'Cancelled');
        } catch {
          // ignore
        }
        return;
      }

      const generationConfig: Record<string, unknown> = {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: prebuiltVoiceName
            }
          }
        }
      };
      if (supportsThinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
      }

      const toolDeclaration: Record<string, unknown> = {
        name: 'select_admin_target',
        description:
          'Automatically selects the exact batch, subject, folder type, exclusive category, lecture/material title, or live class details in the Study Alpha pro Admin form immediately when the user mentions any batch, subject, folder, title, or live class.',
        parameters: {
          type: 'OBJECT',
          properties: {
            targetAction: { type: 'STRING', description: '"material", "live_class", or "folder".' },
            batchKey: { type: 'STRING', description: 'Batch key from catalog (e.g. aarambh, udaan).' },
            subjectId: { type: 'STRING', description: 'Exact subjectId from catalog.' },
            subFolderId: { type: 'STRING', description: 'Folder ID: lecture, notes, dpp, qna, test, photos.' },
            exclusiveCategory: { type: 'STRING', description: '"corn", "leaks", or "".' },
            suggestedTitle: { type: 'STRING', description: 'Optional lecture/material/live class title.' },
            liveTeacherName: { type: 'STRING', description: 'Optional teacher name.' },
            liveScheduledTime: { type: 'STRING', description: 'Optional live class time.' },
            spokenTranscript: { type: 'STRING', description: 'Short summary of what the user asked.' }
          },
          required: ['subjectId']
        }
      };
      if (supportsNonBlockingTool) {
        toolDeclaration.behavior = 'NON_BLOCKING';
      }

      const setupPayload: Record<string, unknown> = {
        model: modelName,
        generationConfig,
        realtimeInputConfig: {
          automaticActivityDetection: {
            disabled: false,
            startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
            endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
            prefixPaddingMs: 60,
            silenceDurationMs: 180
          }
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [{ functionDeclarations: [toolDeclaration] }]
      };
      if (systemInstruction) {
        setupPayload.systemInstruction = { parts: [{ text: systemInstruction }] };
      }

      try {
        ws.send(JSON.stringify({ setup: setupPayload }));
      } catch {
        triggerFallback();
      }
    };

    ws.onmessage = async (event) => {
      if (isCancelled() || this.ws !== ws) return;
      let rawText = '';
      try {
        if (typeof event.data === 'string') {
          rawText = event.data;
        } else if (event.data instanceof Blob) {
          rawText = await event.data.text();
        } else if (event.data instanceof ArrayBuffer) {
          rawText = new TextDecoder().decode(event.data);
        }
      } catch {
        return;
      }
      if (!rawText || isCancelled() || this.ws !== ws) return;

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.setupComplete) {
        clearReadyTimer();
        this.ready = true;
        this.startDirectLiveMicStreaming(seq);
        this.setStatus('live');
        return;
      }

      // Real-time function calls from Gemini Live -> apply immediately in Admin form!
      const toolCall = msg.toolCall as
        | { functionCalls?: Array<{ id?: string; name?: string; args?: Record<string, unknown> }> }
        | undefined;
      if (Array.isArray(toolCall?.functionCalls) && toolCall.functionCalls.length > 0) {
        const functionResponses: Array<Record<string, unknown>> = [];
        for (const call of toolCall.functionCalls) {
          if (call.name === 'select_admin_target') {
            const validated = normalizeClientToolSelection(
              call.args || {},
              this.activeContext,
              this.lastDirectUserTranscript,
              modelName.replace(/^models\//, '')
            );
            if (validated) {
              this.callbacks.onAutoSelection?.(validated);
              functionResponses.push({
                id: call.id,
                name: call.name,
                response: {
                  ok: true,
                  selected: true,
                  summary: validated.summary,
                  suggestedTitle: validated.suggestedTitle
                }
              });
            } else {
              functionResponses.push({
                id: call.id,
                name: call.name,
                response: { ok: false, message: 'Could not match that batch or subject.' }
              });
            }
          } else {
            functionResponses.push({
              id: call.id,
              name: call.name,
              response: { ok: false, message: 'Unknown tool' }
            });
          }
        }
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
          }
        } catch {
          // ignore
        }
      }

      const serverContent = msg.serverContent as
        | {
            interrupted?: boolean;
            turnComplete?: boolean;
            inputTranscription?: { text?: string; finished?: boolean };
            outputTranscription?: { text?: string; finished?: boolean };
            modelTurn?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
          }
        | undefined;
      if (!serverContent) return;

      if (serverContent.interrupted) {
        this.clearPlaybackQueue();
        this.callbacks.onInterrupted?.();
      }

      if (serverContent.inputTranscription?.text) {
        const chunkText = serverContent.inputTranscription.text;
        const finished = Boolean(serverContent.inputTranscription.finished);
        this.lastDirectUserTranscript = finished
          ? chunkText.trim() || this.lastDirectUserTranscript
          : `${this.lastDirectUserTranscript}${chunkText}`.trimStart();
        this.callbacks.onInputTranscript?.(chunkText, finished);
      }

      if (serverContent.outputTranscription?.text) {
        this.callbacks.onOutputTranscript?.(
          serverContent.outputTranscription.text,
          Boolean(serverContent.outputTranscription.finished)
        );
      }

      if (Array.isArray(serverContent.modelTurn?.parts)) {
        for (const part of serverContent.modelTurn.parts) {
          if (part.inlineData?.data) {
            this.enqueueOutputAudio(part.inlineData.data);
          }
        }
      }

      if (serverContent.turnComplete) {
        this.lastDirectUserTranscript = '';
        this.callbacks.onTurnComplete?.();
      }
    };

    ws.onerror = () => {
      if (isCancelled() || this.ws !== ws) return;
      clearReadyTimer();
      triggerFallback();
    };

    ws.onclose = (event) => {
      clearReadyTimer();
      if (this.ws !== ws) return;
      if (!isCancelled() && (!this.ready || event.code !== 1000) && triggerFallback()) {
        return;
      }
      this.cleanupResources();
      if (!isCancelled() && this.status !== 'error') {
        this.setStatus('idle');
      }
    };
  }

  private startDirectLiveMicStreaming(seq: number): void {
    if (
      this.closedManually ||
      seq !== this.connectSeq ||
      !this.captureCtx ||
      !this.mediaStream ||
      this.processorNode
    ) {
      return;
    }

    const source = this.captureCtx.createMediaStreamSource(this.mediaStream);
    const processor = this.captureCtx.createScriptProcessor(1024, 1, 1);
    const silentGain = this.captureCtx.createGain();
    silentGain.gain.value = 0;

    const inputRate = this.captureCtx.sampleRate;

    processor.onaudioprocess = (event) => {
      if (
        this.closedManually ||
        seq !== this.connectSeq ||
        this.muted ||
        !this.ready ||
        !this.ws ||
        this.ws.readyState !== WebSocket.OPEN
      ) {
        return;
      }
      const channelData = event.inputBuffer.getChannelData(0);
      let sumSquares = 0;
      for (let i = 0; i < channelData.length; i++) {
        sumSquares += channelData[i] * channelData[i];
      }
      const rms = Math.sqrt(sumSquares / Math.max(1, channelData.length));
      this.callbacks.onMicLevel?.(Math.min(1, rms * 5));

      const pcm16 = downsampleFloat32ToInt16(channelData, inputRate, TARGET_INPUT_SAMPLE_RATE);
      const b64 = int16ToBase64(pcm16);

      try {
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              audio: {
                data: b64,
                mimeType: 'audio/pcm;rate=16000'
              }
            }
          })
        );
      } catch {
        // ignore transient send errors
      }
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.captureCtx.destination);

    this.sourceNode = source;
    this.processorNode = processor;
    this.silentGainNode = silentGain;
  }

  private startWebSocketSession(seq: number, wsPath: string, allowHttpFallback: boolean): void {
    const isCancelled = () => this.closedManually || seq !== this.connectSeq;
    if (isCancelled()) return;

    this.transportMode = 'ws';
    let ws: WebSocket;
    try {
      const wsUrl = buildWebSocketUrl(this.apiBase, wsPath);
      ws = new WebSocket(wsUrl);
    } catch {
      if (allowHttpFallback) {
        this.startHttpTurnSession(seq);
        return;
      }
      this.callbacks.onError?.('Live voice connection failed. Please try again.');
      this.setStatus('error');
      this.cleanupResources();
      return;
    }

    this.ws = ws;
    let fallbackTriggered = false;
    let readyTimer: number | null = window.setTimeout(() => {
      readyTimer = null;
      if (!this.ready && !isCancelled() && this.ws === ws) {
        triggerFallback();
      }
    }, 8000);

    const clearReadyTimer = () => {
      if (readyTimer !== null) {
        window.clearTimeout(readyTimer);
        readyTimer = null;
      }
    };

    const triggerFallback = () => {
      if (fallbackTriggered || isCancelled() || !allowHttpFallback) return false;
      fallbackTriggered = true;
      clearReadyTimer();
      this.detachMicCaptureNodes();
      if (this.ws === ws) {
        this.ws = null;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      this.startHttpTurnSession(seq);
      return true;
    };

    ws.onopen = () => {
      if (isCancelled() || this.ws !== ws) {
        clearReadyTimer();
        try {
          ws.close(1000, 'Cancelled');
        } catch {
          // ignore
        }
        return;
      }
      ws.send(
        JSON.stringify({
          type: 'start',
          voiceName: this.activeVoiceName,
          context: this.activeContext
        })
      );
    };

    ws.onmessage = (event) => {
      if (isCancelled() || this.ws !== ws) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data || '{}')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      if (type === 'ready') {
        if (isCancelled()) return;
        clearReadyTimer();
        if (typeof msg.playbackRate === 'number' && Number.isFinite(msg.playbackRate)) {
          this.playbackRate = Math.max(0.85, Math.min(1.25, msg.playbackRate));
        }
        this.ready = true;
        this.startWsMicStreaming(seq);
        this.setStatus('live');
      } else if (type === 'audio' && typeof msg.data === 'string') {
        this.enqueueOutputAudio(msg.data);
      } else if (type === 'selection' && msg.selection && typeof msg.selection === 'object') {
        this.callbacks.onAutoSelection?.(msg.selection as LiveVoiceAutoSelection);
      } else if (type === 'input_transcript' && typeof msg.text === 'string') {
        this.callbacks.onInputTranscript?.(msg.text, Boolean(msg.finished));
      } else if (type === 'output_transcript' && typeof msg.text === 'string') {
        this.callbacks.onOutputTranscript?.(msg.text, Boolean(msg.finished));
      } else if (type === 'interrupted') {
        this.clearPlaybackQueue();
        this.callbacks.onInterrupted?.();
      } else if (type === 'turn_complete') {
        this.callbacks.onTurnComplete?.();
      } else if (type === 'error') {
        const code = typeof msg.code === 'string' ? msg.code : '';
        if (allowHttpFallback && code !== 'VOICE_NOT_CONFIGURED' && triggerFallback()) {
          return;
        }
        clearReadyTimer();
        const errText =
          typeof msg.message === 'string' && msg.message.trim()
            ? msg.message
            : 'Live voice session encountered an error.';
        this.callbacks.onError?.(errText);
        if (!this.ready) {
          this.setStatus('error');
          this.cleanupResources();
        }
      } else if (type === 'closed') {
        clearReadyTimer();
        if (!isCancelled()) {
          this.cleanupResources();
          this.setStatus('idle');
        }
      }
    };

    ws.onerror = () => {
      if (isCancelled() || this.ws !== ws) return;
      clearReadyTimer();
      if (triggerFallback()) {
        return;
      }
      this.callbacks.onError?.('Live voice connection interrupted. Please tap Start Live Voice again.');
      this.setStatus('error');
      this.cleanupResources();
    };

    ws.onclose = (event) => {
      clearReadyTimer();
      if (this.ws !== ws) return;
      if (!isCancelled() && (!this.ready || event.code !== 1000) && triggerFallback()) {
        return;
      }
      this.cleanupResources();
      if (!isCancelled() && this.status !== 'error') {
        this.setStatus('idle');
      }
    };
  }

  private startHttpTurnSession(seq: number): void {
    if (this.closedManually || seq !== this.connectSeq) return;
    this.detachMicCaptureNodes();
    this.transportMode = 'http-turn';
    this.ready = true;
    this.startHttpVadStreaming(seq);
    this.setStatus('live');
  }

  private startWsMicStreaming(seq: number): void {
    if (
      this.closedManually ||
      seq !== this.connectSeq ||
      !this.captureCtx ||
      !this.mediaStream ||
      this.processorNode
    ) {
      return;
    }

    const source = this.captureCtx.createMediaStreamSource(this.mediaStream);
    const processor = this.captureCtx.createScriptProcessor(1024, 1, 1);
    const silentGain = this.captureCtx.createGain();
    silentGain.gain.value = 0;

    const inputRate = this.captureCtx.sampleRate;

    processor.onaudioprocess = (event) => {
      if (
        this.closedManually ||
        seq !== this.connectSeq ||
        this.muted ||
        !this.ready ||
        !this.ws ||
        this.ws.readyState !== WebSocket.OPEN
      ) {
        return;
      }
      const channelData = event.inputBuffer.getChannelData(0);
      let sumSquares = 0;
      for (let i = 0; i < channelData.length; i++) {
        sumSquares += channelData[i] * channelData[i];
      }
      const rms = Math.sqrt(sumSquares / Math.max(1, channelData.length));
      this.callbacks.onMicLevel?.(Math.min(1, rms * 5));

      const pcm16 = downsampleFloat32ToInt16(channelData, inputRate, TARGET_INPUT_SAMPLE_RATE);
      const b64 = int16ToBase64(pcm16);

      try {
        this.ws.send(
          JSON.stringify({
            type: 'audio',
            data: b64,
            mimeType: 'audio/pcm;rate=16000'
          })
        );
      } catch {
        // ignore transient send errors
      }
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.captureCtx.destination);

    this.sourceNode = source;
    this.processorNode = processor;
    this.silentGainNode = silentGain;
  }

  /**
   * Snappy hands-free client-side VAD streaming fallback (~380ms end-of-speech detection).
   */
  private startHttpVadStreaming(seq: number): void {
    if (
      this.closedManually ||
      seq !== this.connectSeq ||
      !this.captureCtx ||
      !this.mediaStream ||
      this.processorNode
    ) {
      return;
    }

    const source = this.captureCtx.createMediaStreamSource(this.mediaStream);
    const processor = this.captureCtx.createScriptProcessor(1024, 1, 1);
    const silentGain = this.captureCtx.createGain();
    silentGain.gain.value = 0;

    const inputRate = this.captureCtx.sampleRate;
    const preRoll: Int16Array[] = [];
    let speechChunks: Int16Array[] = [];
    let isCapturingSpeech = false;
    let speechStartAt = 0;
    let lastSpeechAt = 0;
    let bargeInFrames = 0;

    processor.onaudioprocess = (event) => {
      if (this.closedManually || seq !== this.connectSeq || this.muted || !this.ready) {
        return;
      }

      const channelData = event.inputBuffer.getChannelData(0);
      let sumSquares = 0;
      for (let i = 0; i < channelData.length; i++) {
        sumSquares += channelData[i] * channelData[i];
      }
      const rms = Math.sqrt(sumSquares / Math.max(1, channelData.length));
      this.callbacks.onMicLevel?.(Math.min(1, rms * 5));

      const pcm16 = downsampleFloat32ToInt16(channelData, inputRate, TARGET_INPUT_SAMPLE_RATE);
      const now = performance.now();
      const assistantTalking = this.scheduledSources.size > 0;

      if (assistantTalking) {
        if (rms >= HTTP_VAD_BARGE_IN_RMS) {
          bargeInFrames += 1;
          if (bargeInFrames >= 3) {
            bargeInFrames = 0;
            this.clearPlaybackQueue();
            this.callbacks.onInterrupted?.();
          }
        } else {
          bargeInFrames = 0;
        }
      } else {
        bargeInFrames = 0;
      }

      const speechThreshold = assistantTalking ? HTTP_VAD_BARGE_IN_RMS : HTTP_VAD_SPEECH_RMS;

      if (!isCapturingSpeech) {
        preRoll.push(pcm16);
        if (preRoll.length > HTTP_VAD_PRE_ROLL_FRAMES) {
          preRoll.shift();
        }
        if (rms >= speechThreshold && !this.httpTurnInFlight) {
          isCapturingSpeech = true;
          speechStartAt = now;
          lastSpeechAt = now;
          speechChunks = [...preRoll];
          preRoll.length = 0;
        }
        return;
      }

      speechChunks.push(pcm16);
      if (rms >= HTTP_VAD_SPEECH_RMS * 0.85) {
        lastSpeechAt = now;
      }

      const elapsedMs = now - speechStartAt;
      const silenceMs = now - lastSpeechAt;

      if (silenceMs >= HTTP_VAD_SILENCE_END_MS || elapsedMs >= HTTP_VAD_MAX_UTTERANCE_MS) {
        const captured = speechChunks;
        speechChunks = [];
        isCapturingSpeech = false;

        if (elapsedMs >= HTTP_VAD_MIN_SPEECH_MS && captured.length > 0) {
          const wavBase64 = encodeInt16ChunksToWavBase64(captured, TARGET_INPUT_SAMPLE_RATE);
          void this.sendHttpVoiceTurn({ audioBase64: wavBase64, mimeType: 'audio/wav' }, seq);
        }
      }
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.captureCtx.destination);

    this.sourceNode = source;
    this.processorNode = processor;
    this.silentGainNode = silentGain;
  }

  private async sendHttpVoiceTurn(
    payload: { audioBase64?: string; mimeType?: string; text?: string },
    seq: number
  ): Promise<void> {
    const isCancelled = () => this.closedManually || seq !== this.connectSeq;
    if (isCancelled()) return;

    if (this.activeFetchAbort) {
      try {
        this.activeFetchAbort.abort();
      } catch {
        // ignore
      }
    }

    const controller = new AbortController();
    this.activeFetchAbort = controller;
    this.httpTurnInFlight = true;
    let turnTimedOut = false;
    const fetchTimeoutId = window.setTimeout(() => {
      turnTimedOut = true;
      controller.abort();
    }, 14000);

    try {
      const resp = await fetch(`${this.apiBase}${this.httpTurnPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          ...payload,
          voiceName: this.activeVoiceName,
          context: this.activeContext
        })
      });
      window.clearTimeout(fetchTimeoutId);

      if (isCancelled()) return;

      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const data = ct.includes('application/json')
        ? ((await resp.json().catch(() => null)) as Record<string, unknown> | null)
        : null;

      if (!resp.ok || !data) {
        const errCode = data && typeof data.error === 'string' ? data.error : '';
        const errMsg =
          (data && typeof data.message === 'string' && data.message) ||
          `Voice request failed (HTTP ${resp.status}).`;
        this.callbacks.onError?.(errMsg);
        if (
          errCode === 'GEMINI_KEY_INVALID' ||
          errCode === 'GEMINI_KEY_MISSING' ||
          resp.status === 401 ||
          resp.status === 503
        ) {
          this.cleanupResources();
          this.setStatus('error');
        }
        return;
      }

      if (isCancelled() || data.empty) {
        return;
      }

      if (typeof data.playbackRate === 'number' && Number.isFinite(data.playbackRate)) {
        this.playbackRate = Math.max(0.85, Math.min(1.25, data.playbackRate));
      }

      if (typeof data.inputTranscript === 'string' && data.inputTranscript.trim()) {
        this.callbacks.onInputTranscript?.(data.inputTranscript.trim(), true);
      }

      if (data.selection && typeof data.selection === 'object') {
        this.callbacks.onAutoSelection?.(data.selection as LiveVoiceAutoSelection);
      }

      if (typeof data.outputTranscript === 'string' && data.outputTranscript.trim()) {
        this.callbacks.onOutputTranscript?.(data.outputTranscript.trim(), true);
      }

      if (typeof data.audioWavBase64 === 'string' && data.audioWavBase64.length > 0) {
        await this.playOutputWavBase64(data.audioWavBase64, seq);
      } else {
        this.callbacks.onTurnComplete?.();
      }
    } catch (err: unknown) {
      window.clearTimeout(fetchTimeoutId);
      if (isCancelled()) return;
      const errObj = err as { name?: string; message?: string };
      if (errObj?.name === 'AbortError' && !turnTimedOut) return;
      this.callbacks.onError?.(
        turnTimedOut
          ? 'Voice response timed out. Please speak again.'
          : errObj?.message || 'Voice turn failed. Please speak again.'
      );
    } finally {
      window.clearTimeout(fetchTimeoutId);
      if (this.activeFetchAbort === controller) {
        this.activeFetchAbort = null;
      }
      this.httpTurnInFlight = false;
    }
  }

  private cleanupResources(): void {
    this.ready = false;
    this.muted = true;
    this.httpTurnInFlight = false;
    this.lastDirectUserTranscript = '';
    LiveVoiceClient.activeInstances.delete(this);

    if (this.activeFetchAbort) {
      try {
        this.activeFetchAbort.abort();
      } catch {
        // ignore
      }
      this.activeFetchAbort = null;
    }

    this.clearPlaybackQueue();
    this.detachMicCaptureNodes();

    if (this.mediaStream) {
      const stream = this.mediaStream;
      this.mediaStream = null;
      stream.getTracks().forEach((track) => {
        track.enabled = false;
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
    }

    if (this.captureCtx) {
      const ctx = this.captureCtx;
      this.captureCtx = null;
      void ctx.close().catch(() => {});
    }

    if (this.playbackOutputNode) {
      try {
        this.playbackOutputNode.disconnect();
      } catch {
        // ignore
      }
      this.playbackOutputNode = null;
    }

    if (this.playbackCtx) {
      const ctx = this.playbackCtx;
      this.playbackCtx = null;
      void ctx.close().catch(() => {});
    }

    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (this.transportMode === 'ws' && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'stop' }));
        }
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, 'Client closed');
        }
      } catch {
        // ignore
      }
    }

    this.callbacks.onMicLevel?.(0);
    this.callbacks.onSpeakingChange?.(false);
  }

  public disconnect(): void {
    this.closedManually = true;
    this.connectSeq += 1;
    this.cleanupResources();
    this.setStatus('idle');
  }
}

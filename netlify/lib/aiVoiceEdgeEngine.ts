/**
 * Web-Standard Real-Time AI Live Voice & Admin Auto-Select Engine for Netlify Edge Functions.
 * Runs natively on Deno / Netlify Edge with zero Node-only dependencies.
 * Keeps GEMINI_API_KEY strictly server-side using Netlify.env / Deno.env.
 *
 * Primary transport: Server-minted single-use Ephemeral Auth Tokens (/api/ai/live-voice/token)
 * for direct, sub-second, real-time bidirectional Gemini Live WebSocket streaming from the browser.
 * Secondary fallback: Single-pass multimodal HTTP-Turn (/api/ai/live-voice/turn) with cached
 * model discovery and zero-thinking config for fast ~2s turns when direct Live WS is unavailable.
 */

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_ALPHA_BASE = 'https://generativelanguage.googleapis.com/v1alpha';
const GEMINI_DIRECT_LIVE_WS_BASE =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained';

const MODEL_TRIAGE = 'gemini-3.1-flash-lite';
const MODEL_ORCHESTRATOR = 'gemini-4-hydrogen';
const MODEL_TTS = 'gemini-3.8-flash-lite-tts';

export type EdgeVoiceId = 'hana' | 'yuki' | 'ananya' | 'aarav' | 'rhea';

interface EdgeVoiceProfile {
  id: EdgeVoiceId;
  label: string;
  tone: string;
  defaultLanguage: string;
  prebuiltVoiceName: string;
  publicFallbackVoiceName: string;
  playbackRate: number;
  ttsStyle: string;
  personaDirective: string;
}

const EDGE_VOICE_PROFILES: readonly EdgeVoiceProfile[] = [
  {
    id: 'yuki',
    label: 'Yuki (Polite & Romantic Sweet Voice)',
    tone: 'Soft, sweet, cute high-pitched polite & romantic voice in pure Hindi',
    defaultLanguage: 'Hindi',
    prebuiltVoiceName: 'ja-jp-csagent-8',
    publicFallbackVoiceName: 'Leda',
    playbackRate: 1.06,
    ttsStyle:
      'Very soft, sweet, cute, high-pitched, airy young female voice speaking smooth, gentle, polite, and warmly romantic pure Hindi without any exclamation opener or foreign accent.',
    personaDirective: [
      'Your name is Yuki. You speak in pure, smooth, natural everyday Hindi (with normal study terms like Physics, Lecture, Notes, Chapter, Batch, DPP).',
      'Always address the user politely and tenderly with "aap" and gentle romantic warmth.',
      'STRICT NO-STARTER & NO-JAPANESE-ACCENT RULE: NEVER start your sentence with any opener, filler, or exclamation word (NO "Haaai", NO "Yosh", NO "Haan ji", NO "Done", NO "Okay", NO "Ji", NO "Arre", NO "Ehh", NO "Ohayo"). Start DIRECTLY with the core Hindi phrase. NEVER add any Japanese words, particles ("desu", "ne", "yatta", "sugoi"), or Japanese accent at the end — finish softly in clean Hindi (e.g. "Aarambh Physics Lectures aapke liye select kar diya hai.").',
      'Keep every reply to 1 short, soft, polite, romantic sentence (5 to 11 words).'
    ].join(' ')
  },
  {
    id: 'hana',
    label: 'Hana (Cute Polite & Romantic Voice)',
    tone: 'Cute, sparkling, high-pitched polite & romantic young girl voice in pure Hindi',
    defaultLanguage: 'Hindi',
    prebuiltVoiceName: 'ja-jp-assistant-7',
    publicFallbackVoiceName: 'Zephyr',
    playbackRate: 1.09,
    ttsStyle:
      'Cute, bright, sweet, high-pitched youthful female voice speaking gentle, polite, affectionate, romantic pure Hindi smoothly without any filler starter or Japanese accent.',
    personaDirective: [
      'Your name is Hana. You speak in pure, natural, clear Hindi (with normal study terms like Physics, Lecture, Notes, Chapter, Batch, DPP).',
      'Always use sweet, polite, romantic phrasing with respectful warmth ("aap", "aapke liye").',
      'STRICT NO-STARTER & NO-JAPANESE-ACCENT RULE: NEVER start with any exclamation or filler word (NO "Haaai!", NO "Yosh!", NO "Haan ji!", NO "Done!", NO "Okay!", NO "Ehh!"). Begin DIRECTLY with the sentence. NEVER use Japanese words, catchphrases ("yatta", "sugoi", "desu", "ne"), or Japanese accent at the end — end softly in pure Hindi (e.g. "Aarambh Physics Lectures aapke liye select ho gaya hai.").',
      'Keep every reply to 1 short, soft, polite, romantic sentence (5 to 11 words).'
    ].join(' ')
  },
  {
    id: 'ananya',
    label: 'Ananya (Upbeat Hindi Female)',
    tone: 'Clear, lively, natural Hindi female voice',
    defaultLanguage: 'Hindi',
    prebuiltVoiceName: 'Laomedeia',
    publicFallbackVoiceName: 'Laomedeia',
    playbackRate: 1.0,
    ttsStyle: 'Clear, lively, upbeat, natural Indian Hindi female voice, warm and friendly.',
    personaDirective:
      'Your name is Ananya. Speak in clear, upbeat, lively natural Indian Hindi/Hinglish in 1 snappy sentence (5 to 11 words).'
  },
  {
    id: 'aarav',
    label: 'Aarav (Upbeat Hindi Male)',
    tone: 'Crisp, energetic, friendly Hindi male voice',
    defaultLanguage: 'Hindi',
    prebuiltVoiceName: 'Puck',
    publicFallbackVoiceName: 'Puck',
    playbackRate: 1.0,
    ttsStyle: 'Crisp, energetic, friendly young Indian male voice speaking natural Hindi.',
    personaDirective:
      'Your name is Aarav. Speak in a crisp, upbeat, energetic young Indian male voice using natural Hindi/Hinglish in 1 snappy sentence (5 to 11 words).'
  },
  {
    id: 'rhea',
    label: 'Rhea (Bright Hinglish & English)',
    tone: 'Bright, positive, fast Hinglish voice',
    defaultLanguage: 'Hinglish',
    prebuiltVoiceName: 'Autonoe',
    publicFallbackVoiceName: 'Autonoe',
    playbackRate: 1.0,
    ttsStyle: 'Bright, positive, enthusiastic crystal-clear Indian Hinglish/English voice.',
    personaDirective:
      'Your name is Rhea. Speak in a bright, positive, fast Hinglish/English voice in 1 short upbeat sentence (5 to 11 words).'
  }
];

const DEFAULT_VOICE_ID: EdgeVoiceId = 'yuki';

const PUBLIC_VOICES = EDGE_VOICE_PROFILES.map(({ id, label, tone, defaultLanguage }) => ({
  id,
  label,
  tone,
  defaultLanguage
}));

interface DiscoveredModelSet {
  keySig: string;
  expiresAt: number;
  liveModel: string;
  liveSupportsExtendedVoices: boolean;
  liveSupportsThinkingLevel: boolean;
  liveSupportsNonBlockingTool: boolean;
  fastGenModel: string;
  fastGenStyle: 'level-minimal' | 'budget-zero' | 'none';
  ttsModel: string;
  ttsSupportsExtendedVoices: boolean;
}

let cachedModels: DiscoveredModelSet | null = null;

function sanitizeApiKeyCandidate(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw.replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '').trim();
  cleaned = cleaned.replace(
    /^(?:export\s+)?(?:GEMINI_API_KEY|GOOGLE_GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY)\s*=\s*/i,
    ''
  );
  cleaned = cleaned.replace(/^Bearer\s+/i, '');
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('`') && cleaned.endsWith('`'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  cleaned = cleaned.replace(/\s+/g, '');
  if (!cleaned || cleaned.length < 16) return '';
  if (/^(my_|your_|replace_|enter_|paste_|test_|placeholder|example|<)/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function readEnvVar(name: string): string {
  const g = globalThis as unknown as {
    Netlify?: { env?: { get?: (key: string) => string | undefined } };
    Deno?: { env?: { get?: (key: string) => string | undefined } };
    process?: { env?: Record<string, string | undefined> };
  };
  return (
    g.Netlify?.env?.get?.(name) ||
    g.Deno?.env?.get?.(name) ||
    g.process?.env?.[name] ||
    ''
  );
}

function getGeminiApiKey(): string {
  const candidates = [
    readEnvVar('GEMINI_API_KEY'),
    readEnvVar('GOOGLE_GEMINI_API_KEY'),
    readEnvVar('GOOGLE_API_KEY'),
    readEnvVar('API_KEY')
  ];
  for (const raw of candidates) {
    const cleaned = sanitizeApiKeyCandidate(raw);
    if (cleaned) return cleaned;
  }
  return '';
}

function isInvalidApiKeyError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /API key not valid|API_KEY_INVALID|invalid api key|API key expired|PERMISSION_DENIED.*API key/i.test(
    msg
  );
}

const INVALID_KEY_HELP_MESSAGE =
  'Your GEMINI_API_KEY in Netlify is invalid or not a Gemini API key. Create a free Gemini API key at aistudio.google.com/apikey, set it in Netlify → Site configuration → Environment variables → GEMINI_API_KEY (without quotes, enabled for Functions), and click Trigger deploy.';

function buildCorsHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-store',
    ...extra
  };
}

function jsonResp(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildCorsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
  });
}

function sanitizeString(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function resolveVoiceProfile(raw: unknown): EdgeVoiceProfile {
  const key = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return (
    EDGE_VOICE_PROFILES.find((p) => p.id === key) ||
    EDGE_VOICE_PROFILES.find((p) => p.id === DEFAULT_VOICE_ID) ||
    EDGE_VOICE_PROFILES[0]
  );
}

interface CatalogTarget {
  id: string;
  title: string;
  batchKey: string;
  batchLabel: string;
  allowedSubFolders: string[];
}

interface CatalogSubFolder {
  id: string;
  title: string;
}

function sanitizeTargets(raw: unknown): CatalogTarget[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 120)
    .map((t) => {
      const rec = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
      return {
        id: sanitizeString(rec.id, 80),
        title: sanitizeString(rec.title, 120),
        batchKey: sanitizeString(rec.batchKey, 60),
        batchLabel: sanitizeString(rec.batchLabel, 100),
        allowedSubFolders: Array.isArray(rec.allowedSubFolders)
          ? rec.allowedSubFolders.slice(0, 20).map((f) => sanitizeString(f, 40)).filter(Boolean)
          : ['lecture', 'notes', 'dpp', 'qna', 'test']
      };
    })
    .filter((t) => t.id.length > 0);
}

function sanitizeSubFolders(raw: unknown): CatalogSubFolder[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 30)
    .map((f) => {
      const rec = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>;
      return {
        id: sanitizeString(rec.id, 60),
        title: sanitizeString(rec.title, 80)
      };
    })
    .filter((f) => f.id.length > 0);
}

async function discoverAvailableModels(apiKey: string): Promise<DiscoveredModelSet> {
  const keySig = `${apiKey.slice(0, 6)}:${apiKey.slice(-6)}:${apiKey.length}`;
  if (cachedModels && cachedModels.keySig === keySig && cachedModels.expiresAt > Date.now()) {
    return cachedModels;
  }

  const defaults: DiscoveredModelSet = {
    keySig,
    expiresAt: Date.now() + 20 * 60 * 1000,
    liveModel: 'models/gemini-2.5-flash-native-audio-preview-12-2025',
    liveSupportsExtendedVoices: false,
    liveSupportsThinkingLevel: false,
    liveSupportsNonBlockingTool: false,
    fastGenModel: 'gemini-2.5-flash',
    fastGenStyle: 'budget-zero',
    ttsModel: 'gemini-2.5-flash-preview-tts',
    ttsSupportsExtendedVoices: false
  };

  try {
    const res = await fetch(`${GEMINI_API_BASE}/models?pageSize=200`, {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build'
      }
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const errObj = (data.error && typeof data.error === 'object' ? data.error : {}) as Record<string, unknown>;
      const msg = typeof errObj.message === 'string' ? errObj.message : `Model list failed (${res.status})`;
      throw new Error(msg);
    }

    const list = Array.isArray(data.models) ? data.models : [];
    const bidiNames = new Set<string>();
    const genNames = new Set<string>();

    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const name = typeof rec.name === 'string' ? rec.name.trim() : '';
      if (!name) continue;
      const shortName = name.replace(/^models\//, '');
      const methods = Array.isArray(rec.supportedGenerationMethods)
        ? rec.supportedGenerationMethods.map((m) => String(m))
        : [];
      if (methods.includes('bidiGenerateContent')) {
        bidiNames.add(name);
      }
      if (methods.includes('generateContent')) {
        genNames.add(shortName);
      }
    }

    // 1) Best Live API model for this exact API key
    const livePriority: Array<{
      name: string;
      extendedVoices: boolean;
      thinkingLevel: boolean;
      nonBlocking: boolean;
    }> = [
      { name: 'models/gemini-4-live', extendedVoices: true, thinkingLevel: true, nonBlocking: true },
      { name: 'models/gemini-3.8-live', extendedVoices: true, thinkingLevel: true, nonBlocking: true },
      {
        name: 'models/gemini-3.1-flash-live-preview',
        extendedVoices: false,
        thinkingLevel: true,
        nonBlocking: false
      },
      {
        name: 'models/gemini-2.5-flash-native-audio-preview-12-2025',
        extendedVoices: false,
        thinkingLevel: false,
        nonBlocking: false
      },
      {
        name: 'models/gemini-2.5-flash-native-audio-latest',
        extendedVoices: false,
        thinkingLevel: false,
        nonBlocking: false
      },
      {
        name: 'models/gemini-2.5-flash-native-audio-preview-09-2025',
        extendedVoices: false,
        thinkingLevel: false,
        nonBlocking: false
      }
    ];

    let chosenLive = livePriority.find((entry) => bidiNames.has(entry.name));
    if (!chosenLive) {
      const anyNativeAudio = Array.from(bidiNames).find(
        (n) => /native-audio|flash-live/i.test(n) && !/translate|transcribe/i.test(n)
      );
      if (anyNativeAudio) {
        chosenLive = {
          name: anyNativeAudio,
          extendedVoices: /gemini-4-live|gemini-3\.8-live/i.test(anyNativeAudio),
          thinkingLevel: /gemini-4-live|gemini-3\./i.test(anyNativeAudio),
          nonBlocking: /gemini-4-live|gemini-3\.8-live/i.test(anyNativeAudio)
        };
      }
    }

    if (chosenLive) {
      defaults.liveModel = chosenLive.name;
      defaults.liveSupportsExtendedVoices = chosenLive.extendedVoices;
      defaults.liveSupportsThinkingLevel = chosenLive.thinkingLevel;
      defaults.liveSupportsNonBlockingTool = chosenLive.nonBlocking;
    }

    // 2) Best ultra-fast multimodal JSON model for fallback & typed commands
    const fastGenPriority: Array<{ name: string; style: 'level-minimal' | 'budget-zero' | 'none' }> = [
      { name: MODEL_TRIAGE, style: 'level-minimal' },
      { name: 'gemini-3.1-flash-lite-preview', style: 'level-minimal' },
      { name: 'gemini-3-flash-preview', style: 'level-minimal' },
      { name: 'gemini-2.5-flash-lite', style: 'budget-zero' },
      { name: 'gemini-2.5-flash', style: 'budget-zero' },
      { name: 'gemini-flash-latest', style: 'none' }
    ];
    const chosenFast = fastGenPriority.find((entry) => genNames.has(entry.name));
    if (chosenFast) {
      defaults.fastGenModel = chosenFast.name;
      defaults.fastGenStyle = chosenFast.style;
    }

    // 3) Best TTS model for HTTP-Turn fallback
    const ttsPriority: Array<{ name: string; extendedVoices: boolean }> = [
      { name: MODEL_TTS, extendedVoices: true },
      { name: 'gemini-3.8-flash-tts', extendedVoices: true },
      { name: 'gemini-3.1-flash-tts-preview', extendedVoices: false },
      { name: 'gemini-2.5-flash-preview-tts', extendedVoices: false }
    ];
    const chosenTts = ttsPriority.find((entry) => genNames.has(entry.name));
    if (chosenTts) {
      defaults.ttsModel = chosenTts.name;
      defaults.ttsSupportsExtendedVoices = chosenTts.extendedVoices;
    }

    cachedModels = defaults;
    return defaults;
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      throw err;
    }
    return defaults;
  }
}

async function callGeminiGenerateContent(
  apiKey: string,
  model: string,
  body: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
      'User-Agent': 'aistudio-build'
    },
    body: JSON.stringify(body)
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errObj = (data.error && typeof data.error === 'object' ? data.error : {}) as Record<string, unknown>;
    const msg =
      typeof errObj.message === 'string' && errObj.message.trim()
        ? errObj.message.trim()
        : `Gemini API failed (HTTP ${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

function wrapPcmBase64ToWavBase64(pcmBase64: string, sampleRate = 24000): string {
  const binary = atob(pcmBase64);
  const pcmLen = binary.length;
  const wavBytes = new Uint8Array(44 + pcmLen);
  const view = new DataView(wavBytes.buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmLen, true);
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
  view.setUint32(40, pcmLen, true);
  for (let i = 0; i < pcmLen; i++) {
    wavBytes[44 + i] = binary.charCodeAt(i);
  }
  let out = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < wavBytes.length; i += chunkSize) {
    const slice = wavBytes.subarray(i, Math.min(wavBytes.length, i + chunkSize));
    out += String.fromCharCode(...slice);
  }
  return btoa(out);
}

function extractResponseText(data: Record<string, unknown>): string {
  const candidates = Array.isArray(data.candidates) ? data.candidates : [];
  const first = (candidates[0] && typeof candidates[0] === 'object' ? candidates[0] : {}) as Record<string, unknown>;
  const content = (first.content && typeof first.content === 'object' ? first.content : {}) as Record<string, unknown>;
  const parts = Array.isArray(content.parts) ? content.parts : [];
  return parts
    .map((p) => {
      const rec = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
      return typeof rec.text === 'string' ? rec.text : '';
    })
    .join('')
    .trim();
}

function extractResponseInlineAudio(data: Record<string, unknown>): { data: string; mimeType: string } | null {
  const candidates = Array.isArray(data.candidates) ? data.candidates : [];
  const first = (candidates[0] && typeof candidates[0] === 'object' ? candidates[0] : {}) as Record<string, unknown>;
  const content = (first.content && typeof first.content === 'object' ? first.content : {}) as Record<string, unknown>;
  const parts = Array.isArray(content.parts) ? content.parts : [];
  for (const p of parts) {
    const rec = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    const inlineData = (rec.inlineData && typeof rec.inlineData === 'object' ? rec.inlineData : null) as Record<
      string,
      unknown
    > | null;
    if (inlineData && typeof inlineData.data === 'string' && inlineData.data.length > 0) {
      const mimeType = typeof inlineData.mimeType === 'string' ? inlineData.mimeType : 'audio/wav';
      if (/audio\/(?:L16|pcm)/i.test(mimeType)) {
        const rateMatch = mimeType.match(/rate=(\d{4,5})/i);
        const rate = rateMatch ? Number(rateMatch[1]) : 24000;
        return {
          data: wrapPcmBase64ToWavBase64(inlineData.data, Number.isFinite(rate) ? rate : 24000),
          mimeType: 'audio/wav'
        };
      }
      return {
        data: inlineData.data,
        mimeType
      };
    }
  }
  return null;
}

function buildDirectLiveSystemInstruction(
  profile: EdgeVoiceProfile,
  targets: CatalogTarget[],
  subFolders: CatalogSubFolder[]
): string {
  const catalogLines = targets.length
    ? targets
        .slice(0, 75)
        .map(
          (t) =>
            `${t.id} (${t.batchLabel || t.batchKey} > ${t.title}${
              t.allowedSubFolders.length ? `; folders: ${t.allowedSubFolders.join(',')}` : ''
            })`
        )
        .join(' | ')
    : 'Aarambh, Abhay, Udaan, Project 45, and Exclusive study batches';

  const folderLines = subFolders.length
    ? subFolders.map((f) => `${f.id}=${f.title}`).join(', ')
    : 'lecture=Lectures, notes=Notes, dpp=DPP, qna=Q&A, test=Test, photos=Photos';

  return [
    profile.personaDirective,
    'HUMAN VOICE DELIVERY RULES: Respond immediately with clear, natural, warm human voice intonation — zero robotic AI cadence, zero sleepy dragging. Keep every reply ultra-concise (1 short natural sentence, 5 to 11 words max). Never read raw IDs, underscores, or symbols aloud. NEVER begin replies with filler/opener words ("Done!", "Haaai!", "Yosh!", "Okay!", "Haan ji!") and NEVER add Japanese words or a Japanese accent at the end.',
    'INSTANT AUTO-SELECTION RULE: You have the tool "select_admin_target". The moment the user mentions ANY batch, subject, folder (lecture, notes, DPP, Q&A, test, photo, live class, exclusive), or title — IMMEDIATELY call select_admin_target with the exact matching subjectId, batchKey, subFolderId, and suggestedTitle WITHOUT asking first, and confirm warmly and directly in 1 short polite Hindi sentence starting straight with the selection (e.g. "Aarambh Physics Lectures aapke liye select kar diya hai.").',
    'If the user just greets or chats, reply warmly, politely, and briefly in 1 natural Hindi sentence without calling the tool.',
    `CATALOG TARGETS: ${catalogLines}.`,
    `FOLDER IDS: ${folderLines}.`
  ].join(' ');
}

function normalizeSelection(
  parsed: Record<string, unknown>,
  transcript: string,
  targets: CatalogTarget[],
  subFolders: CatalogSubFolder[],
  modelUsed: string
) {
  const rawAction = sanitizeString(parsed.targetAction, 30);
  const targetAction: 'material' | 'live_class' | 'folder' =
    rawAction === 'live_class' || rawAction === 'folder' ? rawAction : 'material';

  const reqSubjectId = sanitizeString(parsed.subjectId, 80);
  const reqBatchKey = sanitizeString(parsed.batchKey, 60);
  const matchedTarget =
    targets.find((t) => t.id.toLowerCase() === reqSubjectId.toLowerCase()) ||
    targets.find((t) => t.batchKey.toLowerCase() === reqBatchKey.toLowerCase()) ||
    targets[0] ||
    null;

  const allowedSub = matchedTarget?.allowedSubFolders || subFolders.map((f) => f.id);
  const reqSub = sanitizeString(parsed.subFolderId, 60).toLowerCase();
  const resolvedSubFolderId =
    allowedSub.find((f) => f.toLowerCase() === reqSub) ||
    (allowedSub.includes('lecture') ? 'lecture' : allowedSub[0] || 'lecture');

  const rawExclusive = sanitizeString(parsed.exclusiveCategory, 20).toLowerCase();
  const exclusiveCategory: 'corn' | 'leaks' | '' =
    matchedTarget?.id === 'exclusive_content'
      ? rawExclusive === 'leaks'
        ? 'leaks'
        : 'corn'
      : '';

  const subTitle =
    subFolders.find((f) => f.id.toLowerCase() === resolvedSubFolderId.toLowerCase())?.title ||
    resolvedSubFolderId;
  const fallbackSummary = matchedTarget
    ? `Selected ${matchedTarget.batchLabel} → ${matchedTarget.title} → ${subTitle}`
    : 'Selection updated';

  const rawConf = sanitizeString(parsed.confidence, 16).toLowerCase();
  const confidence: 'high' | 'medium' | 'low' =
    rawConf === 'high' || rawConf === 'low' ? rawConf : 'medium';

  return {
    transcript,
    targetAction,
    batchKey: matchedTarget?.batchKey || reqBatchKey || 'aarambh',
    subjectId: matchedTarget?.id || reqSubjectId,
    subFolderId: resolvedSubFolderId,
    exclusiveCategory,
    suggestedTitle: sanitizeString(parsed.suggestedTitle, 140),
    liveTeacherName: sanitizeString(parsed.liveTeacherName, 80),
    liveScheduledTime: sanitizeString(parsed.liveScheduledTime, 60),
    summary: sanitizeString(parsed.summary, 180) || fallbackSummary,
    confidence,
    modelsUsed: [modelUsed]
  };
}

export async function handleEdgeLiveVoices(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders() });
  }
  return jsonResp(200, {
    ok: true,
    defaultVoice: DEFAULT_VOICE_ID,
    voices: PUBLIC_VOICES
  });
}

export async function handleEdgeLiveVoiceStatus(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders() });
  }
  const apiKey = getGeminiApiKey();
  return jsonResp(200, {
    ok: true,
    configured: Boolean(apiKey),
    transport: 'direct-live',
    tokenPath: '/api/ai/live-voice/token',
    httpTurnPath: '/api/ai/live-voice/turn',
    defaultVoice: DEFAULT_VOICE_ID,
    voices: PUBLIC_VOICES
  });
}

/**
 * Mints a single-use, short-lived Gemini Live Ephemeral Auth Token server-side
 * so Netlify deployments connect directly to Google's real-time bidirectional
 * Live Audio WebSocket (~300–700ms latency) without ever exposing GEMINI_API_KEY.
 */
export async function handleEdgeLiveVoiceToken(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders() });
  }
  if (request.method !== 'POST') {
    return jsonResp(405, { ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' });
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return jsonResp(503, {
      ok: false,
      error: 'GEMINI_KEY_MISSING',
      message: 'GEMINI_API_KEY is not configured in Netlify Environment Variables.'
    });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const profile = resolveVoiceProfile(body.voiceName);
  const rawCtx = (body.context && typeof body.context === 'object' ? body.context : {}) as Record<string, unknown>;
  const targets = sanitizeTargets(rawCtx.targets);
  const subFolders = sanitizeSubFolders(rawCtx.subFolders);

  try {
    const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    const [models, tokRes] = await Promise.all([
      discoverAvailableModels(apiKey),
      fetch(`${GEMINI_ALPHA_BASE}/auth_tokens`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build'
        },
        body: JSON.stringify({
          uses: 1,
          expireTime,
          newSessionExpireTime
        })
      })
    ]);

    const tokData = (await tokRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!tokRes.ok || typeof tokData.name !== 'string' || !tokData.name) {
      const errObj = (tokData.error && typeof tokData.error === 'object' ? tokData.error : {}) as Record<
        string,
        unknown
      >;
      const errMsg =
        typeof errObj.message === 'string' && errObj.message.trim()
          ? errObj.message.trim()
          : `Could not mint live voice token (HTTP ${tokRes.status}).`;
      if (isInvalidApiKeyError(errMsg)) {
        return jsonResp(401, {
          ok: false,
          error: 'GEMINI_KEY_INVALID',
          message: INVALID_KEY_HELP_MESSAGE
        });
      }
      return jsonResp(502, {
        ok: false,
        error: 'TOKEN_MINT_FAILED',
        message: errMsg
      });
    }

    const tokenName = tokData.name;
    const prebuiltVoiceName = models.liveSupportsExtendedVoices
      ? profile.prebuiltVoiceName
      : profile.publicFallbackVoiceName;

    return jsonResp(200, {
      ok: true,
      token: tokenName,
      wsUrl: `${GEMINI_DIRECT_LIVE_WS_BASE}?access_token=${encodeURIComponent(tokenName)}`,
      model: models.liveModel,
      voiceId: profile.id,
      voiceLabel: profile.label,
      prebuiltVoiceName,
      playbackRate: profile.playbackRate,
      supportsThinkingLevel: models.liveSupportsThinkingLevel,
      supportsNonBlockingTool: models.liveSupportsNonBlockingTool,
      systemInstruction: buildDirectLiveSystemInstruction(profile, targets, subFolders)
    });
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      return jsonResp(401, {
        ok: false,
        error: 'GEMINI_KEY_INVALID',
        message: INVALID_KEY_HELP_MESSAGE
      });
    }
    const msg = err instanceof Error ? err.message : 'Could not initialize real-time live voice.';
    return jsonResp(502, { ok: false, error: 'TOKEN_MINT_FAILED', message: msg });
  }
}

export async function handleEdgeAdminVoiceSelect(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders() });
  }
  if (request.method !== 'POST') {
    return jsonResp(405, { ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' });
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return jsonResp(503, {
      ok: false,
      error: 'GEMINI_KEY_MISSING',
      message: 'GEMINI_API_KEY is not configured in Netlify Environment Variables.'
    });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResp(400, { ok: false, error: 'INVALID_JSON', message: 'Invalid JSON request body.' });
  }

  const targets = sanitizeTargets(body.targets);
  const subFolders = sanitizeSubFolders(body.subFolders);
  const textCommand = sanitizeString(body.textCommand || body.text || body.transcript, 600);
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const mimeType = sanitizeString(body.mimeType, 60) || 'audio/wav';

  if (!textCommand && !audioBase64) {
    return jsonResp(400, { ok: false, error: 'EMPTY_COMMAND', message: 'No voice or text command detected.' });
  }

  let models: DiscoveredModelSet;
  try {
    models = await discoverAvailableModels(apiKey);
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      return jsonResp(401, { ok: false, error: 'GEMINI_KEY_INVALID', message: INVALID_KEY_HELP_MESSAGE });
    }
    return jsonResp(502, { ok: false, error: 'ROUTE_FAILED', message: 'Could not initialize Gemini.' });
  }

  const systemInstruction = [
    'You are the Study Alpha pro Admin Portal voice-selection router.',
    'Given an admin command (spoken audio or text in English, Hindi, or Hinglish) and availableTargets/availableSubFolders, return exact JSON matching the schema.',
    '1. transcript: Exact clean transcription of the spoken or typed command.',
    '2. targetAction: "live_class" ONLY if explicitly asking for live class/session; "folder" ONLY if explicitly creating a new folder/batch; else "material".',
    '3. subjectId: MUST exactly match an id in availableTargets. Default to Aarambh batch (batchKey === "aarambh") when no batch is named.',
    '4. batchKey: MUST match the selected target batchKey.',
    '5. subFolderId: MUST be in the selected target allowedSubFolders ("video"/"class"/"lec"->"lecture", "pdf"/"note"->"notes", "dpp"->"dpp", "qna"/"question"->"qna", "test"/"exam"->"test", "sample"->"sample_papers", "photo"/"diagram"->"photos", "module"->"module", "acp"->"acp").',
    '6. exclusiveCategory: "leaks" or "corn" only when subjectId === "exclusive_content"; else "none".',
    '7. suggestedTitle: Extract clean title if mentioned; else "".',
    '8. summary: Short 1-line summary like "Selected Aarambh Batch → Physics → Lecture".'
  ].join('\n');

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      transcript: { type: 'STRING' },
      targetAction: { type: 'STRING', enum: ['material', 'live_class', 'folder'] },
      batchKey: { type: 'STRING' },
      subjectId: { type: 'STRING' },
      subFolderId: { type: 'STRING' },
      exclusiveCategory: { type: 'STRING', enum: ['corn', 'leaks', 'none'] },
      suggestedTitle: { type: 'STRING' },
      liveTeacherName: { type: 'STRING' },
      liveScheduledTime: { type: 'STRING' },
      summary: { type: 'STRING' },
      confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] }
    },
    required: [
      'transcript',
      'targetAction',
      'batchKey',
      'subjectId',
      'subFolderId',
      'exclusiveCategory',
      'suggestedTitle',
      'liveTeacherName',
      'liveScheduledTime',
      'summary',
      'confidence'
    ]
  };

  const parts: Array<Record<string, unknown>> = [];
  if (audioBase64 && !textCommand) {
    parts.push({ inlineData: { mimeType, data: audioBase64 } });
  }
  parts.push({
    text: JSON.stringify({
      command: textCommand || '(listen to attached audio)',
      availableTargets: targets,
      availableSubFolders: subFolders
    })
  });

  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    responseSchema
  };
  if (models.fastGenStyle === 'level-minimal') {
    generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
  } else if (models.fastGenStyle === 'budget-zero') {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  try {
    const resp = await callGeminiGenerateContent(apiKey, models.fastGenModel, {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts }],
      generationConfig
    });
    const rawJson = extractResponseText(resp);
    const parsed = JSON.parse(rawJson || '{}') as Record<string, unknown>;
    const resolvedTranscript = textCommand || sanitizeString(parsed.transcript, 600);
    return jsonResp(200, normalizeSelection(parsed, resolvedTranscript, targets, subFolders, models.fastGenModel));
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      return jsonResp(401, { ok: false, error: 'GEMINI_KEY_INVALID', message: INVALID_KEY_HELP_MESSAGE });
    }
    const msg = err instanceof Error ? err.message : 'Could not route voice command.';
    return jsonResp(502, { ok: false, error: 'ROUTE_FAILED', message: msg });
  }
}

/**
 * Single-pass multimodal HTTP-Turn fallback (~2s total with zero-thinking & cached model discovery).
 */
export async function handleEdgeLiveVoiceTurn(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders() });
  }
  if (request.method !== 'POST') {
    return jsonResp(405, { ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' });
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return jsonResp(503, {
      ok: false,
      error: 'GEMINI_KEY_MISSING',
      message: 'GEMINI_API_KEY is not configured in Netlify Environment Variables.'
    });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResp(400, { ok: false, error: 'INVALID_JSON', message: 'Invalid JSON request body.' });
  }

  const profile = resolveVoiceProfile(body.voiceName);
  const rawCtx = (body.context && typeof body.context === 'object' ? body.context : {}) as Record<string, unknown>;
  const targets = sanitizeTargets(rawCtx.targets);
  const subFolders = sanitizeSubFolders(rawCtx.subFolders);

  const textInput = sanitizeString(body.text, 600);
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const mimeType = sanitizeString(body.mimeType, 60) || 'audio/wav';

  if (!textInput && !audioBase64) {
    return jsonResp(200, {
      ok: true,
      empty: true,
      inputTranscript: '',
      outputTranscript: '',
      playbackRate: profile.playbackRate
    });
  }

  let models: DiscoveredModelSet;
  try {
    models = await discoverAvailableModels(apiKey);
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      return jsonResp(401, { ok: false, error: 'GEMINI_KEY_INVALID', message: INVALID_KEY_HELP_MESSAGE });
    }
    const msg = err instanceof Error ? err.message : 'Could not initialize Gemini.';
    return jsonResp(502, { ok: false, error: 'VOICE_TURN_FAILED', message: msg });
  }

  const catalogLines = targets
    .slice(0, 60)
    .map(
      (t) =>
        `- subjectId="${t.id}" | title="${t.title}" | batchKey="${t.batchKey}" (${t.batchLabel}) | folders=[${t.allowedSubFolders.join(',')}]`
    )
    .join('\n');

  const systemInstruction = [
    profile.personaDirective,
    'You are also the hands-free Study Alpha pro Admin Portal assistant.',
    'Listen to the user audio (or read the user text) and return JSON in ONE fast pass:',
    '1) inputTranscript: Accurate transcription of the user speech in Hindi/Hinglish/English. If the audio is ONLY silence or background noise with no intelligible speech, set isEmpty=true and inputTranscript="".',
    '2) If the user asks to open/select/add/upload/schedule any batch, subject, lecture, notes, DPP, Q&A, test, photo, folder, or live class, set shouldSelect=true and fill exact targetAction, batchKey, subjectId, subFolderId, exclusiveCategory, suggestedTitle, liveTeacherName, liveScheduledTime, summary from the catalog below.',
    '3) If it is just casual greeting or conversation without a catalog selection, set shouldSelect=false.',
    '4) ALWAYS write replyText following your exact voice persona rules above (1 short natural sentence, 5 to 11 words, NO starter/filler words, NO Japanese ending particles or accent).',
    catalogLines ? `ADMIN CATALOG:\n${catalogLines}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  const turnSchema = {
    type: 'OBJECT',
    properties: {
      isEmpty: { type: 'BOOLEAN' },
      inputTranscript: { type: 'STRING' },
      shouldSelect: { type: 'BOOLEAN' },
      targetAction: { type: 'STRING', enum: ['material', 'live_class', 'folder'] },
      batchKey: { type: 'STRING' },
      subjectId: { type: 'STRING' },
      subFolderId: { type: 'STRING' },
      exclusiveCategory: { type: 'STRING', enum: ['corn', 'leaks', 'none'] },
      suggestedTitle: { type: 'STRING' },
      liveTeacherName: { type: 'STRING' },
      liveScheduledTime: { type: 'STRING' },
      summary: { type: 'STRING' },
      confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
      replyText: { type: 'STRING' }
    },
    required: ['isEmpty', 'inputTranscript', 'shouldSelect', 'replyText']
  };

  const userParts: Array<Record<string, unknown>> = [];
  if (audioBase64 && !textInput) {
    userParts.push({ inlineData: { mimeType, data: audioBase64 } });
    userParts.push({ text: 'Transcribe this audio and respond with the required JSON.' });
  } else {
    userParts.push({ text: textInput });
  }

  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    responseSchema: turnSchema
  };
  if (models.fastGenStyle === 'level-minimal') {
    generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
  } else if (models.fastGenStyle === 'budget-zero') {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  let parsedTurn: Record<string, unknown> = {};
  try {
    const resp = await callGeminiGenerateContent(apiKey, models.fastGenModel, {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: userParts }],
      generationConfig
    });
    parsedTurn = JSON.parse(extractResponseText(resp) || '{}') as Record<string, unknown>;
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      return jsonResp(401, { ok: false, error: 'GEMINI_KEY_INVALID', message: INVALID_KEY_HELP_MESSAGE });
    }
    // Single fallback to orchestrator if fastGenModel transiently errored
    try {
      const resp = await callGeminiGenerateContent(apiKey, MODEL_ORCHESTRATOR, {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: userParts }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: turnSchema,
          thinkingConfig: { thinkingLevel: 'LOW' }
        }
      });
      parsedTurn = JSON.parse(extractResponseText(resp) || '{}') as Record<string, unknown>;
    } catch (fallbackErr: unknown) {
      if (isInvalidApiKeyError(fallbackErr)) {
        return jsonResp(401, { ok: false, error: 'GEMINI_KEY_INVALID', message: INVALID_KEY_HELP_MESSAGE });
      }
      const msg = fallbackErr instanceof Error ? fallbackErr.message : 'Could not process live voice turn.';
      return jsonResp(502, { ok: false, error: 'VOICE_TURN_FAILED', message: msg });
    }
  }

  const userTranscript = textInput || sanitizeString(parsedTurn.inputTranscript, 600);
  if (
    parsedTurn.isEmpty === true ||
    !userTranscript ||
    /^(\[silence\]|\(silence\)|silence|none|\.+)$/i.test(userTranscript)
  ) {
    return jsonResp(200, {
      ok: true,
      empty: true,
      inputTranscript: '',
      outputTranscript: '',
      playbackRate: profile.playbackRate
    });
  }

  const selection =
    parsedTurn.shouldSelect && targets.length > 0
      ? normalizeSelection(parsedTurn, userTranscript, targets, subFolders, models.fastGenModel)
      : null;

  let replyText = sanitizeString(parsedTurn.replyText, 240);
  if (!replyText) {
    replyText = selection
      ? `${selection.summary.replace(/^Selected\s+/i, '')} aapke liye select kar diya hai.`
      : 'Aap bataiye, aapke liye kya open kar doon?';
  }

  let audioWavBase64 = '';
  let audioMimeType = 'audio/wav';
  const ttsVoice = models.ttsSupportsExtendedVoices
    ? profile.prebuiltVoiceName
    : profile.publicFallbackVoiceName;

  try {
    const ttsPart: Record<string, unknown> = models.ttsSupportsExtendedVoices
      ? {
          text: replyText,
          speechMetadata: { style: profile.ttsStyle }
        }
      : {
          text: `Speak softly, politely, warmly, and sweetly in pure Hindi without any exclamation starter: ${replyText}`
        };

    const ttsResp = await callGeminiGenerateContent(apiKey, models.ttsModel, {
      contents: [{ role: 'user', parts: [ttsPart] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: ttsVoice
            }
          }
        }
      }
    });
    const audio = extractResponseInlineAudio(ttsResp);
    if (audio) {
      audioWavBase64 = audio.data;
      audioMimeType = audio.mimeType;
    }
  } catch {
    // Still return selection + reply transcript cleanly if TTS transiently fails
  }

  return jsonResp(200, {
    ok: true,
    empty: false,
    inputTranscript: userTranscript,
    outputTranscript: replyText,
    selection,
    audioWavBase64,
    audioMimeType,
    playbackRate: profile.playbackRate
  });
}

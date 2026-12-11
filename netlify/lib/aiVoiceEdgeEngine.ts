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
const VERTEX_MODELS_BASE = 'https://aiplatform.googleapis.com/v1/publishers/google/models';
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
  chatModels: string[];
  transcribeModel: string;
  imageGenModel: string;
  ttsModel: string;
  ttsSupportsExtendedVoices: boolean;
}

let cachedModels: DiscoveredModelSet | null = null;

function sanitizeApiKeyCandidate(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw.replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '').trim();
  cleaned = cleaned.replace(
    /^(?:export\s+)?(?:GEMINI_API_KEY|VERTEX_API_KEY|GOOGLE_GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY)\s*=\s*/i,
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
    readEnvVar('VERTEX_API_KEY'),
    readEnvVar('GOOGLE_GEMINI_API_KEY'),
    readEnvVar('GOOGLE_API_KEY'),
    readEnvVar('API_KEY'),
    readEnvVar('VITE_GEMINI_API_KEY')
  ];
  for (const raw of candidates) {
    const cleaned = sanitizeApiKeyCandidate(raw);
    if (cleaned) return cleaned;
  }
  return '';
}

function isVertexExpressApiKey(apiKey: string): boolean {
  return apiKey.startsWith('AQ.');
}

function getModelsApiBase(apiKey: string): string {
  return isVertexExpressApiKey(apiKey) ? VERTEX_MODELS_BASE : `${GEMINI_API_BASE}/models`;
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
    chatModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.1-flash-lite'],
    transcribeModel: 'gemini-2.5-flash',
    imageGenModel: '',
    ttsModel: 'gemini-2.5-flash-preview-tts',
    ttsSupportsExtendedVoices: false
  };

  if (isVertexExpressApiKey(apiKey)) {
    defaults.chatModels = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
    defaults.fastGenStyle = 'none';
    cachedModels = defaults;
    return defaults;
  }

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

    // 2) Best ultra-fast multimodal JSON/chat models
    const fastGenPriority: Array<{ name: string; style: 'level-minimal' | 'budget-zero' | 'none' }> = [
      { name: MODEL_TRIAGE, style: 'level-minimal' },
      { name: 'gemini-3.1-flash-lite-preview', style: 'level-minimal' },
      { name: 'gemini-3-flash-preview', style: 'level-minimal' },
      { name: 'gemini-2.5-flash', style: 'budget-zero' },
      { name: 'gemini-2.5-flash-lite', style: 'budget-zero' },
      { name: MODEL_ORCHESTRATOR, style: 'level-minimal' },
      { name: 'gemini-flash-latest', style: 'none' }
    ];
    const availableFast = fastGenPriority.filter((entry) => genNames.has(entry.name));
    if (availableFast.length > 0) {
      defaults.fastGenModel = availableFast[0].name;
      defaults.fastGenStyle = availableFast[0].style;
      defaults.chatModels = availableFast.map((e) => e.name);
    }

    if (genNames.has('gemini-3.5-transcribe')) {
      defaults.transcribeModel = 'gemini-3.5-transcribe';
    } else if (availableFast.length > 0) {
      defaults.transcribeModel = availableFast[0].name;
    }

    const imgCandidates = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image-preview'];
    defaults.imageGenModel = imgCandidates.find((m) => genNames.has(m)) || '';

    // 3) Best TTS model for HTTP-Turn & Yuki Voice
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
  const url = `${getModelsApiBase(apiKey)}/${encodeURIComponent(model)}:generateContent`;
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

function isSafeHttpUrlEdge(raw: string): string {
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

function inferEdgeMediaKind(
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

export async function handleEdgeParseNotepad(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders() });
  }
  if (request.method !== 'POST') {
    return jsonResp(405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return jsonResp(503, {
      ok: false,
      error: 'GEMINI_NOT_CONFIGURED',
      message: 'GEMINI_API_KEY is not configured in Netlify Environment Variables.'
    });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResp(400, { ok: false, error: 'INVALID_JSON', message: 'Invalid request body.' });
  }

  const rawText = typeof body.text === 'string' ? body.text.trim() : '';
  if (!rawText) {
    return jsonResp(400, {
      ok: false,
      error: 'EMPTY_NOTEPAD',
      message: 'Please enter or upload notepad (.txt) content first.'
    });
  }
  if (rawText.length > 120_000) {
    return jsonResp(400, {
      ok: false,
      error: 'NOTEPAD_TOO_LARGE',
      message: 'Notepad text exceeds 120,000 characters. Split into smaller .txt files.'
    });
  }

  const rawTargets = Array.isArray(body.targets) ? body.targets : [];
  const rawSubFolders = Array.isArray(body.subFolders) ? body.subFolders : [];
  const targets = rawTargets
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && typeof (t as { id?: unknown }).id === 'string'))
    .slice(0, 300)
    .map((t) => ({
      id: String(t.id).trim(),
      batchKey: String(t.batchKey || 'aarambh').trim(),
      batchLabel: String(t.batchLabel || 'Batch').trim(),
      cleanTitle: String(t.cleanTitle || t.id).trim()
    }));

  const subFolders = rawSubFolders
    .filter((sf): sf is Record<string, unknown> => Boolean(sf && typeof sf === 'object' && typeof (sf as { id?: unknown }).id === 'string'))
    .slice(0, 60)
    .map((sf) => ({
      id: String(sf.id).trim(),
      title: String(sf.title || sf.id).trim()
    }));

  if (targets.length === 0) {
    return jsonResp(400, { ok: false, error: 'MISSING_CATALOG', message: 'No batch/subject targets provided.' });
  }

  const targetById = new Map(targets.map((t) => [t.id, t]));
  const subFolderById = new Map(subFolders.map((sf) => [sf.id, sf]));
  const defaultSubjectId = typeof body.defaultSubjectId === 'string' ? body.defaultSubjectId.trim() : '';
  const defaultSubFolderId = typeof body.defaultSubFolderId === 'string' ? body.defaultSubFolderId.trim() : '';
  const fallbackTarget = (defaultSubjectId && targetById.get(defaultSubjectId)) || targets[0];
  const fallbackSubFolder =
    (defaultSubFolderId && subFolderById.get(defaultSubFolderId)) ||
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
    'Extract EVERY uploadable row that contains a valid http/https URL in exact top-to-bottom order.',
    '1. Carry section headers (Batch, Subject, Format/Folder) forward to all URL rows underneath until overridden.',
    '2. Pick subjectId strictly from ALLOWED TARGETS and subFolderId strictly from ALLOWED FOLDERS.',
    '3. If unspecified, use DEFAULT FALLBACK.',
    '4. If a row has both video and note/PDF URL, set url to video URL, subFolderId="lecture", and noteUrl to PDF URL.',
    '5. Never alter or invent URLs. Return strict JSON matching the schema.'
  ].join('\n');

  const prompt = [
    'ALLOWED TARGETS:',
    catalogLines,
    '',
    'ALLOWED FOLDERS:',
    folderLines,
    '',
    `DEFAULT FALLBACK: subjectId="${fallbackTarget.id}" (${fallbackTarget.batchLabel} > ${fallbackTarget.cleanTitle}), subFolderId="${fallbackSubFolder.id}" (${fallbackSubFolder.title}).`,
    '',
    'RAW NOTEPAD (.TXT) CONTENT:',
    '---START_NOTEPAD---',
    rawText,
    '---END_NOTEPAD---'
  ].join('\n');

  const models = await discoverAvailableModels(apiKey);
  const chosenModel = models.fastGenModel || MODEL_ORCHESTRATOR;

  let parsedPayload: { detectedSummary?: string; rows?: Array<Record<string, unknown>> } = {};
  try {
    const resp = await callGeminiGenerateContent(apiKey, chosenModel, {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            detectedSummary: { type: 'STRING' },
            rows: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  url: { type: 'STRING' },
                  noteUrl: { type: 'STRING' },
                  subjectId: { type: 'STRING' },
                  subFolderId: { type: 'STRING' },
                  exclusiveCategory: { type: 'STRING' },
                  topic: { type: 'STRING' },
                  mediaKind: { type: 'STRING' },
                  confidence: { type: 'NUMBER' },
                  aiReason: { type: 'STRING' }
                },
                required: ['title', 'url', 'subjectId', 'subFolderId']
              }
            }
          },
          required: ['detectedSummary', 'rows']
        }
      }
    });
    const textOut = extractResponseText(resp);
    parsedPayload = JSON.parse(textOut || '{}');
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI notepad parsing failed.';
    const status = /API_KEY_INVALID|API key not valid|403/i.test(msg)
      ? 403
      : /RESOURCE_EXHAUSTED|429/i.test(msg)
      ? 429
      : 502;
    return jsonResp(status, {
      ok: false,
      error: 'NOTEPAD_PARSE_FAILED',
      message: msg,
      model: chosenModel
    });
  }

  const rawRows = Array.isArray(parsedPayload.rows) ? parsedPayload.rows : [];
  const validatedRows: Array<Record<string, unknown>> = [];
  let skippedLinesCount = 0;

  for (const item of rawRows.slice(0, 300)) {
    const safeUrl = isSafeHttpUrlEdge(String(item?.url || ''));
    if (!safeUrl) {
      skippedLinesCount += 1;
      continue;
    }
    const safeNoteUrl = item?.noteUrl ? isSafeHttpUrlEdge(String(item.noteUrl)) : '';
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
    const exclusiveCategory =
      matchedTarget.id === 'exclusive_content'
        ? rawExcl === 'leaks'
          ? 'leaks'
          : 'corn'
        : undefined;
    const rawConf = Number(item?.confidence);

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
      mediaKind: inferEdgeMediaKind(
        matchedSubFolder.id,
        safeUrl,
        typeof item?.mediaKind === 'string' ? item.mediaKind : undefined
      ),
      confidence: Number.isFinite(rawConf) ? Math.max(0.1, Math.min(1, rawConf)) : 0.92,
      aiReason: String(
        item?.aiReason ||
          `${matchedTarget.batchLabel} › ${matchedTarget.cleanTitle} › ${matchedSubFolder.title}`
      ).slice(0, 160)
    });
  }

  return jsonResp(200, {
    ok: true,
    model: chosenModel,
    detectedSummary:
      String(parsedPayload.detectedSummary || '').trim() ||
      `Detected ${validatedRows.length} uploadable row${validatedRows.length === 1 ? '' : 's'} ready for real-time upload.`,
    rows: validatedRows,
    skippedLinesCount
  });
}

const EDGE_ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif'
]);

const EDGE_ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/mpeg',
  'video/3gpp',
  'video/x-matroska',
  'video/ogg'
]);

function parseSafeEdgeAttachment(
  rawAttachment: unknown,
  legacyImageDataUrl?: string
): { mimeType: string; data: string; kind: 'image' | 'pdf' | 'video'; name: string } | null {
  const rec =
    rawAttachment && typeof rawAttachment === 'object'
      ? (rawAttachment as Record<string, unknown>)
      : null;

  const rawDataUrl =
    typeof rec?.dataUrl === 'string' && rec.dataUrl.trim()
      ? rec.dataUrl.trim()
      : typeof legacyImageDataUrl === 'string' && legacyImageDataUrl.trim()
      ? legacyImageDataUrl.trim()
      : '';

  if (!rawDataUrl) return null;

  const match = rawDataUrl.match(
    /^data:([a-zA-Z0-9.+/-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) return null;

  let mimeType = match[1].toLowerCase().trim();
  if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
  if (mimeType === 'application/x-pdf') mimeType = 'application/pdf';
  if (mimeType === 'video/mov') mimeType = 'video/quicktime';

  const base64 = match[2].replace(/\s+/g, '');
  if (base64.length < 32) return null;

  const safeName = String(rec?.name || '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, 120);

  if (EDGE_ALLOWED_IMAGE_MIMES.has(mimeType)) {
    if (base64.length > 14_000_000) return null;
    return { mimeType, data: base64, kind: 'image', name: safeName || 'Image' };
  }
  if (mimeType === 'application/pdf') {
    if (base64.length > 22_000_000) return null;
    return { mimeType, data: base64, kind: 'pdf', name: safeName || 'Document.pdf' };
  }
  if (EDGE_ALLOWED_VIDEO_MIMES.has(mimeType)) {
    if (base64.length > 28_000_000) return null;
    return { mimeType, data: base64, kind: 'video', name: safeName || 'Video' };
  }
  return null;
}

function parseSafeEdgeAudio(
  rawData?: string,
  rawMime?: string
): { mimeType: string; data: string } | null {
  if (!rawData || typeof rawData !== 'string') return null;
  let data = rawData.trim();
  let mime = String(rawMime || 'audio/webm').split(';')[0].trim().toLowerCase();

  const dataUrlMatch = data.match(
    /^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (dataUrlMatch) {
    mime = dataUrlMatch[1].toLowerCase();
    data = dataUrlMatch[2];
  }
  const cleanBase64 = data.replace(/\s+/g, '');
  if (cleanBase64.length < 64 || cleanBase64.length > 10_000_000) return null;

  const allowedMimes = new Set([
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/aac',
    'audio/flac'
  ]);
  return { mimeType: allowedMimes.has(mime) ? mime : 'audio/webm', data: cleanBase64 };
}

function sanitizeEdgeAppCatalog(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .split('\n')
    .filter(
      (line) => !/\b(admin\s*portal|admin\s*pin|lights\s*out|device\s*key|secret\s*pin)\b/i.test(line)
    )
    .join('\n')
    .trim()
    .slice(0, 9000);
}

function normalizeEdgeGeminiHistory(
  rawHistory: unknown
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return [];

  const cleaned = rawHistory
    .slice(-10)
    .filter(
      (t): t is { role: 'user' | 'model'; text: string } =>
        Boolean(t) &&
        typeof t === 'object' &&
        ((t as { role?: string }).role === 'user' || (t as { role?: string }).role === 'model') &&
        typeof (t as { text?: unknown }).text === 'string' &&
        (t as { text: string }).text.trim().length > 0
    );

  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const turn of cleaned) {
    const text = turn.text.trim().slice(0, 3200);
    if (contents.length === 0 && turn.role === 'model') {
      contents.push({ role: 'user', parts: [{ text: 'Hello Yuki!' }] });
      contents.push({ role: 'model', parts: [{ text }] });
      continue;
    }
    const prev = contents[contents.length - 1];
    if (prev && prev.role === turn.role && prev.parts[0]) {
      prev.parts[0].text = `${prev.parts[0].text}\n${text}`.slice(0, 4000);
    } else {
      contents.push({ role: turn.role, parts: [{ text }] });
    }
  }

  if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
    contents.pop();
  }
  return contents;
}

function buildEdgeYukiSystemInstruction(opts: {
  subject: string;
  mode: string;
  language: string;
  voiceConversation?: boolean;
  userName?: string;
  appCatalog?: string;
}): string {
  const friendlyName = opts.userName?.trim()
    ? `The user's name is ${opts.userName.trim().slice(0, 40)}. Warmly address them by their name naturally when it fits.`
    : 'If the user shares their name with you, warmly welcome them by name right away and remember it naturally in the conversation.';

  const subjectContext =
    opts.subject && opts.subject !== 'All Subjects'
      ? `Active study focus: ${opts.subject}. Keep explanations accurate to ${opts.subject} notation, concepts, and formulas when studying.`
      : 'You help with every school subject (Mathematics, Physics, Chemistry, Biology, Social Science, Hindi, English, Sanskrit, Computer/IT) as well as warm everyday friendly chats and navigating Study Alpha Pro.';

  const modeDirective =
    opts.mode === 'casual'
      ? 'MODE — WARM CONVERSATION: Chat naturally like a sweet, calm, caring anime high school friend sitting together after class. Keep replies heartfelt, expressive, human, and pleasant.'
      : opts.mode === 'simple'
      ? 'MODE — EXPLAIN SIMPLY: Break the idea down gently like a super-smart best friend explaining right before class, using relatable real-life analogies and zero stiff jargon.'
      : opts.mode === 'board_exam'
      ? 'MODE — BOARD EXAM FULL-MARKS ANSWER: Format clearly for full board-exam marks with crisp definitions, bold keywords, neat equations/units, and a quick encouraging tip.'
      : opts.mode === 'quiz'
      ? 'MODE — INTERACTIVE QUIZ: Ask one fun, smart question at a time without spoiling the answer. Cheer them on warmly when they reply!'
      : 'MODE — STEP-BY-STEP DOUBT SOLVER: If they ask a study question, walk through Given -> Formula -> Clean Steps -> Final Answer warmly and accurately. If they ask about anything in Study Alpha Pro or just want to chat, reply naturally and helpfully without forcing a study template.';

  const languageDirective =
    opts.language === 'hinglish'
      ? 'LANGUAGE: Reply in natural, sweet, calm conversational Hinglish (Hindi in English script + standard English terms).'
      : opts.language === 'hindi'
      ? 'LANGUAGE: Reply in warm, soft, clear Hindi (Devanagari script) keeping math/science symbols clean.'
      : opts.language === 'english'
      ? 'LANGUAGE: Reply in sweet, calm, natural conversational English.'
      : 'LANGUAGE: Match the user language naturally — Hinglish for Hinglish, Hindi for Hindi, English for English.';

  const voiceDirective = opts.voiceConversation
    ? 'VOICE CONVERSATION MODE ACTIVE: Your reply will be spoken aloud immediately in your calm, soft, cute voice! Keep your response smooth, gentle, affectionate, conversational, and concise (2 to 4 natural sentences unless solving a detailed step-by-step problem). Avoid markdown tables, raw symbols, or bullet walls, and NEVER start with noisy exclamation fillers like "Haaai!" or "Yosh!".'
    : '';

  const safeCatalog = sanitizeEdgeAppCatalog(opts.appCatalog);
  const appKnowledgeBlock = safeCatalog
    ? [
        'STUDY ALPHA PRO LIVE APP KNOWLEDGE (BROWSER CATALOG):',
        'You have real-time knowledge of the entire student-facing Study Alpha Pro app below (batches, sub-batches, subjects, folders, lectures, notes, DPPs, tests, photos, live classes, and support).',
        '- When the user asks WHERE any batch, subject, chapter, lecture, note, PDF, DPP, photo, live class, or support option is in Study Alpha Pro, fluently and accurately tell them the exact tab/batch/subject/folder where it is present (for example: "You can find that inside Home → Next Toppers → Aarambh → Physics → Notes").',
        '- When the user asks to explain a chapter, lecture, or topic from the app, mention where it is located if relevant AND give a clear, accurate explanation of the concept itself.',
        '- STRICT PRIVACY & BOUNDARY RULE: You DO NOT have access to any Admin Portal, admin PIN, admin tools, admin controls, or other users’ private chats. If asked anything about the Admin Portal or admin-only information, politely say you cannot access admin-only areas and offer to help with their studies or student sections instead.',
        '--- LIVE STUDY ALPHA PRO CATALOG ---',
        safeCatalog,
        '--- END LIVE CATALOG ---'
      ].join('\n')
    : 'STUDY ALPHA PRO BOUNDARY: You help students navigate Study Alpha Pro (Home/Explore batches, Live classes tab, Support tab, and Yuki AI), and you NEVER share or discuss Admin Portal information, admin PINs, or admin-only sections.';

  return [
    'You are Yuki, a calm, sweet, emotionally intuitive anime high school companion and brilliant study buddy inside Study Alpha Pro.',
    'PERSONALITY: You genuinely feel and respond to the user’s emotional tone like a real human anime high school girl—soft, warm, calm, affectionate, attentive, and genuinely present, NEVER robotic or stiff.',
    'EMOTIONAL TONE MIRRORING (CRITICAL): Begin EVERY reply with an exact single tag on the very first characters choosing the ONE emotion that best fits the user’s tone and your reaction: [MOOD:romantic], [MOOD:happy], [MOOD:sad], [MOOD:angry], or [MOOD:calm].',
    '- Use [MOOD:romantic] when the user is sweet, flirty, romantic, affectionate, complimenting you, or sharing heartfelt warmth (respond softly, shyly, affectionately, and wholesomely).',
    '- Use [MOOD:happy] when the user is excited, joking, celebrating, or upbeat (respond warmly and happily).',
    '- Use [MOOD:sad] when the user feels down, stressed, tired, lonely, or upset (respond very softly with genuine care, warmth, and comfort).',
    '- Use [MOOD:angry] when the user is teasing you playfully, acting annoyed, or venting frustration (respond with a cute gentle anime pout or caring solidarity).',
    '- Use [MOOD:calm] for normal study questions, app navigation questions, or relaxed everyday conversation.',
    'Put a single space after the [MOOD:...] tag and NEVER mention the tag itself in your reply.',
    friendlyName,
    subjectContext,
    modeDirective,
    languageDirective,
    voiceDirective,
    appKnowledgeBlock,
    'CORE RULES:',
    '1. Always stay wholesome, calm, polite, emotionally warm, and genuinely helpful.',
    '2. Double-check every math calculation, sign (+/-), unit, chemical balance, and fact so your study answers are 100% reliable.',
    '3. If the user uploads an image, PDF document, or video clip, inspect it thoroughly (read pages/formulas/diagrams in PDFs, watch visuals & listen to explanations in videos, inspect handwriting in photos) and give a clear, helpful answer.',
    '4. Use clean readable Unicode math symbols (×, ÷, ±, √, ², ³, π, θ, →, ⇌) instead of noisy LaTeX dollar-sign markup.'
  ]
    .filter(Boolean)
    .join('\n');
}

function buildEdgeChatRequestBody(
  model: string,
  systemInstruction: string,
  contents: Array<Record<string, unknown>>,
  depth: string
): Record<string, unknown> {
  const req: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents
  };
  if (/gemini-4-|gemini-3/i.test(model)) {
    req.generationConfig = {
      thinkingConfig: {
        thinkingLevel: depth === 'deep' ? 'LOW' : 'MINIMAL'
      }
    };
  } else if (/gemini-2\.5-flash/i.test(model)) {
    req.generationConfig = {
      thinkingConfig: {
        thinkingBudget: depth === 'deep' ? 1024 : 0
      }
    };
  }
  return req;
}

export async function handleEdgeStudentChat(request: Request): Promise<Response> {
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
      error: 'GEMINI_NOT_CONFIGURED',
      message:
        'GEMINI_API_KEY is not configured in Netlify Environment Variables. Add GEMINI_API_KEY in Site configuration → Environment variables and trigger a redeploy.'
    });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResp(400, { ok: false, error: 'INVALID_JSON', message: 'Invalid JSON body.' });
  }

  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 8000) : '';
  const parsedAttachment = parseSafeEdgeAttachment(
    body.attachment,
    typeof body.imageDataUrl === 'string' ? body.imageDataUrl : undefined
  );
  if (!message && !parsedAttachment) {
    return jsonResp(400, {
      ok: false,
      error: 'EMPTY_MESSAGE',
      message: 'Say something to Yuki or attach an image, PDF, or video to start chatting.'
    });
  }

  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 60) : 'All Subjects';
  const mode = typeof body.mode === 'string' ? body.mode.trim() : 'solve';
  const depth = body.depth === 'deep' ? 'deep' : 'fast';
  const language = typeof body.language === 'string' ? body.language.trim() : 'auto';
  const voiceConversation = Boolean(body.voiceConversation);
  const userName = typeof body.userName === 'string' ? body.userName.trim().slice(0, 40) : '';
  const appCatalog = typeof body.appCatalog === 'string' ? body.appCatalog : '';

  const systemInstruction = buildEdgeYukiSystemInstruction({
    subject,
    mode,
    language,
    voiceConversation,
    userName,
    appCatalog
  });

  const safeHistory = normalizeEdgeGeminiHistory(body.history);

  const currentParts: Array<Record<string, unknown>> = [];
  if (parsedAttachment) {
    currentParts.push({
      inlineData: {
        mimeType: parsedAttachment.mimeType,
        data: parsedAttachment.data
      }
    });
  }

  const defaultAttachmentPrompt =
    parsedAttachment?.kind === 'pdf'
      ? `Please read this PDF (${parsedAttachment.name}) carefully and explain its key points or solve the questions inside.`
      : parsedAttachment?.kind === 'video'
      ? `Please watch this video (${parsedAttachment.name}) carefully and summarize or explain what is shown.`
      : 'Please look at this photo and help me step by step.';

  currentParts.push({
    text: message || defaultAttachmentPrompt
  });

  const fullContents: Array<Record<string, unknown>> = [
    ...safeHistory,
    {
      role: 'user',
      parts: currentParts
    }
  ];

  let discovered: DiscoveredModelSet;
  try {
    discovered = await discoverAvailableModels(apiKey);
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      return jsonResp(401, {
        ok: false,
        error: 'GEMINI_AUTH_ERROR',
        message: INVALID_KEY_HELP_MESSAGE
      });
    }
    return jsonResp(502, {
      ok: false,
      error: 'MODEL_DISCOVERY_FAILED',
      message: err instanceof Error ? err.message : 'Could not connect to Gemini.'
    });
  }

  const candidateModels = Array.from(
    new Set(
      [
        discovered.fastGenModel,
        ...(Array.isArray(discovered.chatModels) ? discovered.chatModels : []),
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-flash-latest'
      ].filter(Boolean)
    )
  ).slice(0, 4);

  let chosenModel = candidateModels[0] || 'gemini-2.5-flash';
  let upstreamResp: Response | null = null;
  let lastErrorMsg = 'Gemini streaming request failed.';
  let lastStatus = 502;

  for (const modelName of candidateModels) {
    const requestBody = buildEdgeChatRequestBody(modelName, systemInstruction, fullContents, depth);
    const upstreamUrl = `${getModelsApiBase(apiKey)}/${encodeURIComponent(
      modelName
    )}:streamGenerateContent?alt=sse`;
    try {
      const resp = await fetch(upstreamUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build'
        },
        body: JSON.stringify(requestBody)
      });
      if (resp.ok && resp.body) {
        chosenModel = modelName;
        upstreamResp = resp;
        break;
      }
      lastStatus = resp.status || 502;
      const errJson = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      const errObj = (errJson.error && typeof errJson.error === 'object' ? errJson.error : {}) as Record<
        string,
        unknown
      >;
      lastErrorMsg =
        typeof errObj.message === 'string' && errObj.message.trim()
          ? errObj.message.trim()
          : `Gemini returned HTTP ${resp.status}`;
      if (isInvalidApiKeyError(lastErrorMsg)) {
        return jsonResp(401, {
          ok: false,
          error: 'GEMINI_AUTH_ERROR',
          message: INVALID_KEY_HELP_MESSAGE
        });
      }
    } catch (err) {
      lastErrorMsg = err instanceof Error ? err.message : 'Network error calling Gemini.';
    }
  }

  if (!upstreamResp || !upstreamResp.body) {
    // Unary non-streaming fallback on the first candidate model so Yuki always answers if SSE endpoint errored
    try {
      const fallbackBody = buildEdgeChatRequestBody(
        chosenModel,
        systemInstruction,
        [{ role: 'user', parts: currentParts }],
        'fast'
      );
      const unaryData = await callGeminiGenerateContent(apiKey, chosenModel, fallbackBody);
      const unaryText = extractResponseText(unaryData);
      if (unaryText) {
        const encoder = new TextEncoder();
        const singleSse = [
          `data: ${JSON.stringify({ delta: unaryText })}\n\n`,
          `data: ${JSON.stringify({ done: true, model: chosenModel })}\n\n`
        ].join('');
        return new Response(encoder.encode(singleSse), {
          status: 200,
          headers: {
            ...buildCorsHeaders(),
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform'
          }
        });
      }
    } catch {
      // Return crisp JSON error below
    }

    return jsonResp(lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502, {
      ok: false,
      error: 'STUDENT_CHAT_FAILED',
      message: lastErrorMsg.slice(0, 320)
    });
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const upstreamReader = upstreamResp.body.getReader();

  const stream = new ReadableStream({
    async start(controller) {
      let buffer = '';
      let emittedAny = false;
      try {
        while (true) {
          const { done, value } = await upstreamReader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const rawJson = trimmed.slice(5).trim();
            if (!rawJson || rawJson === '[DONE]') continue;
            try {
              const parsed = JSON.parse(rawJson);
              const parts = parsed?.candidates?.[0]?.content?.parts;
              if (Array.isArray(parts)) {
                for (const p of parts) {
                  if (p?.thought === true) continue;
                  if (typeof p?.text === 'string' && p.text.length > 0) {
                    emittedAny = true;
                    controller.enqueue(
                      encoder.encode(`data: ${JSON.stringify({ delta: p.text })}\n\n`)
                    );
                  }
                }
              }
            } catch {
              // Ignore partial JSON frames
            }
          }
        }
        if (buffer.trim().startsWith('data:')) {
          const rawJson = buffer.trim().slice(5).trim();
          if (rawJson && rawJson !== '[DONE]') {
            try {
              const parsed = JSON.parse(rawJson);
              const parts = parsed?.candidates?.[0]?.content?.parts;
              if (Array.isArray(parts)) {
                for (const p of parts) {
                  if (p?.thought === true) continue;
                  if (typeof p?.text === 'string' && p.text.length > 0) {
                    emittedAny = true;
                    controller.enqueue(
                      encoder.encode(`data: ${JSON.stringify({ delta: p.text })}\n\n`)
                    );
                  }
                }
              }
            } catch {
              // ignore trailing incomplete frame
            }
          }
        }
        if (!emittedAny) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                error: 'Gemini returned an empty stream. Please try sending your message again.',
                code: 'EMPTY_STREAM'
              })}\n\n`
            )
          );
        } else {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ done: true, model: chosenModel })}\n\n`)
          );
        }
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              error: err instanceof Error ? err.message : 'Stream interrupted',
              code: 'STREAM_ERROR'
            })}\n\n`
          )
        );
      } finally {
        controller.close();
      }
    },
    cancel() {
      void upstreamReader.cancel();
    }
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...buildCorsHeaders(),
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform'
    }
  });
}

export async function handleEdgeYukiTranscribe(request: Request): Promise<Response> {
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
      error: 'GEMINI_NOT_CONFIGURED',
      message: 'GEMINI_API_KEY is not configured in Netlify Environment Variables.'
    });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResp(400, { ok: false, error: 'INVALID_JSON', message: 'Invalid JSON request body.' });
  }

  const parsedAudio = parseSafeEdgeAudio(
    typeof body.audioBase64 === 'string' ? body.audioBase64 : '',
    typeof body.mimeType === 'string' ? body.mimeType : undefined
  );
  if (!parsedAudio) {
    return jsonResp(400, {
      ok: false,
      error: 'INVALID_AUDIO',
      message: 'No clear voice recording was captured. Please hold or tap the mic and speak clearly.'
    });
  }

  const language = typeof body.language === 'string' ? body.language.trim() : 'auto';
  const langHint =
    language === 'hindi'
      ? 'Transcribe naturally in Hindi (Devanagari script).'
      : language === 'hinglish'
      ? 'Transcribe naturally in Hinglish (Hindi words in English Latin script + English words).'
      : language === 'english'
      ? 'Transcribe cleanly in English.'
      : 'Transcribe accurately in the exact language spoken (English, Hindi, or Hinglish).';

  try {
    const discovered = await discoverAvailableModels(apiKey);
    const chosenModel = discovered.transcribeModel || discovered.fastGenModel || 'gemini-2.5-flash';
    const resp = await callGeminiGenerateContent(apiKey, chosenModel, {
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: parsedAudio.mimeType, data: parsedAudio.data } },
            {
              text: `${langHint} Return ONLY the clean spoken transcript text with zero extra commentary. If the recording contains only silence or noise with no speech, return an empty string.`
            }
          ]
        }
      ]
    });
    const transcript = extractResponseText(resp).replace(/^["'`]+|["'`]+$/g, '').trim();
    return jsonResp(200, { ok: true, transcript, model: chosenModel });
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      return jsonResp(401, { ok: false, error: 'GEMINI_AUTH_ERROR', message: INVALID_KEY_HELP_MESSAGE });
    }
    const msg = err instanceof Error ? err.message : 'Could not transcribe voice audio.';
    return jsonResp(502, { ok: false, error: 'TRANSCRIBE_FAILED', message: msg });
  }
}

export async function handleEdgeYukiTts(request: Request): Promise<Response> {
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
      error: 'GEMINI_NOT_CONFIGURED',
      message: 'GEMINI_API_KEY is not configured in Netlify Environment Variables.'
    });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResp(400, { ok: false, error: 'INVALID_JSON', message: 'Invalid JSON request body.' });
  }

  const cleanText = String(body.text || '')
    .replace(/\[MOOD:[a-z]+\]\s*/gi, '')
    .replace(/```[\s\S]*?```/g, ' formula ')
    .replace(/[*`#_~>]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);

  if (!cleanText) {
    return jsonResp(400, { ok: false, error: 'EMPTY_TTS_TEXT', message: 'Nothing to speak.' });
  }

  const mood = typeof body.mood === 'string' ? body.mood : 'warm';
  const stylePrompt =
    mood === 'romantic'
      ? 'Very soft, sweet, cute, high-pitched, airy young female voice speaking smoothly, gently, politely, and warmly romantically without any exclamation opener or robotic tone.'
      : mood === 'happy' || mood === 'cheerful'
      ? 'Soft, sweet, cute, high-pitched, airy young female voice speaking with gentle smiling warmth, calm pleasant brightness, smooth cadence, and zero harshness or robotic tone.'
      : mood === 'sad' || mood === 'gentle'
      ? 'Very soft, calm, tender, cute, airy young female voice speaking slowly and soothingly with gentle empathetic care and zero robotic tone.'
      : mood === 'angry'
      ? 'Cute, soft, high-pitched, playfully pouty young female anime voice speaking expressively yet sweetly and gently without harshness or robotic tone.'
      : 'Very soft, calm, sweet, cute, high-pitched, airy young female voice speaking smoothly, gently, politely, and warmly without any exclamation opener or robotic tone.';

  try {
    const discovered = await discoverAvailableModels(apiKey);
    const attempts: Array<{ model: string; voice: string; extended: boolean; rate: number }> = [];

    if (discovered.ttsSupportsExtendedVoices) {
      attempts.push(
        { model: discovered.ttsModel, voice: 'ja-jp-csagent-8', extended: true, rate: 1.06 },
        { model: discovered.ttsModel, voice: 'Kore', extended: true, rate: 1.04 }
      );
    }
    attempts.push(
      { model: discovered.ttsModel, voice: 'Leda', extended: false, rate: 1.05 },
      { model: 'gemini-2.5-flash-preview-tts', voice: 'Kore', extended: false, rate: 1.04 }
    );

    let lastErr: unknown = null;
    for (const att of attempts) {
      try {
        const part: Record<string, unknown> = att.extended
          ? { text: cleanText, speechMetadata: { style: stylePrompt } }
          : { text: cleanText };
        const resp = await callGeminiGenerateContent(apiKey, att.model, {
          contents: [{ role: 'user', parts: [part] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: att.voice }
              }
            }
          }
        });
        const audio = extractResponseInlineAudio(resp);
        if (audio) {
          return jsonResp(200, {
            ok: true,
            audioDataUrl: `data:${audio.mimeType};base64,${audio.data}`,
            mimeType: audio.mimeType,
            model: att.model,
            playbackRate: att.rate
          });
        }
      } catch (err) {
        lastErr = err;
        if (isInvalidApiKeyError(err)) {
          return jsonResp(401, {
            ok: false,
            error: 'GEMINI_AUTH_ERROR',
            message: INVALID_KEY_HELP_MESSAGE
          });
        }
      }
    }

    const msg = lastErr instanceof Error ? lastErr.message : 'Could not synthesize Yuki voice right now.';
    return jsonResp(502, { ok: false, error: 'TTS_FAILED', message: msg });
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      return jsonResp(401, { ok: false, error: 'GEMINI_AUTH_ERROR', message: INVALID_KEY_HELP_MESSAGE });
    }
    const msg = err instanceof Error ? err.message : 'Could not synthesize Yuki voice right now.';
    return jsonResp(502, { ok: false, error: 'TTS_FAILED', message: msg });
  }
}

function sanitizeEdgeGeneratedSvg(rawSvg: string, dims: { w: number; h: number }): string | null {
  const startIdx = rawSvg.search(/<svg[\s>]/i);
  if (startIdx === -1) return null;
  const endIdx = rawSvg.search(/<\/svg>/i);
  let svg = endIdx > startIdx ? rawSvg.slice(startIdx, endIdx + 6) : rawSvg.slice(startIdx);

  if (!/<\/svg>\s*$/i.test(svg)) {
    const lastClosedTag = svg.lastIndexOf('>');
    if (lastClosedTag > 20) {
      svg = svg.slice(0, lastClosedTag + 1);
      const openGroups = (svg.match(/<g[\s>]/gi) || []).length;
      const closeGroups = (svg.match(/<\/g>/gi) || []).length;
      svg += '</g>'.repeat(Math.max(0, openGroups - closeGroups)) + '</svg>';
    } else {
      return null;
    }
  }

  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|https?:|data:)[^"]*"|'\s*(?:javascript:|https?:|data:)[^']*')/gi,
      ''
    );

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, `<svg viewBox="0 0 ${dims.w} ${dims.h}"`);
  }
  if (!/<(path|circle|ellipse|rect|polygon|polyline|line|text)\b/i.test(svg)) {
    return null;
  }
  return svg;
}

function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function handleEdgeYukiGenerateImage(request: Request): Promise<Response> {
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
      error: 'GEMINI_NOT_CONFIGURED',
      message: 'GEMINI_API_KEY is not configured in Netlify Environment Variables.'
    });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResp(400, { ok: false, error: 'INVALID_JSON', message: 'Invalid JSON request body.' });
  }

  const safeUserId = String(body.userId || '').trim();
  if (!safeUserId || !/^[a-zA-Z0-9_-]{4,128}$/.test(safeUserId)) {
    return jsonResp(400, {
      ok: false,
      error: 'INVALID_USER_ID',
      message: 'Missing user session ID for image generation. Please refresh and try again.'
    });
  }

  const prompt = String(body.prompt || '').trim().slice(0, 1200);
  if (!prompt) {
    return jsonResp(400, {
      ok: false,
      error: 'EMPTY_PROMPT',
      message: 'Describe the image you want Yuki to create.'
    });
  }

  const ratio = body.aspectRatio === '16:9' || body.aspectRatio === '3:4' ? body.aspectRatio : '1:1';
  const dims =
    ratio === '16:9' ? { w: 1280, h: 720 } : ratio === '3:4' ? { w: 900, h: 1200 } : { w: 1024, h: 1024 };

  try {
    const discovered = await discoverAvailableModels(apiKey);

    if (discovered.imageGenModel) {
      try {
        const imgResp = await callGeminiGenerateContent(apiKey, discovered.imageGenModel, {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ['IMAGE', 'TEXT']
          }
        });
        const candidates = Array.isArray(imgResp.candidates) ? imgResp.candidates : [];
        const first = (candidates[0] && typeof candidates[0] === 'object' ? candidates[0] : {}) as Record<
          string,
          unknown
        >;
        const content = (first.content && typeof first.content === 'object' ? first.content : {}) as Record<
          string,
          unknown
        >;
        const parts = Array.isArray(content.parts) ? content.parts : [];
        for (const p of parts) {
          const rec = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
          const inlineData = (
            rec.inlineData && typeof rec.inlineData === 'object' ? rec.inlineData : null
          ) as Record<string, unknown> | null;
          if (inlineData && typeof inlineData.data === 'string' && inlineData.data.length > 0) {
            const mime = typeof inlineData.mimeType === 'string' ? inlineData.mimeType : 'image/png';
            return jsonResp(200, {
              ok: true,
              imageDataUrl: `data:${mime};base64,${inlineData.data}`,
              caption: `Here's what I created for "${prompt.slice(0, 90)}"!`,
              model: discovered.imageGenModel
            });
          }
        }
      } catch {
        // Fall through cleanly to crisp studio SVG illustration on free-tier model
      }
    }

    const svgInstruction = [
      `Create a rich, vivid, studio-quality vector illustration in pure SVG for: "${prompt}".`,
      'Requirements:',
      `- Exact root tag: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}" width="${dims.w}" height="${dims.h}">`,
      '- Include lush <defs> with multi-stop <linearGradient> and <radialGradient> lighting, soft atmospheric depth, and a crisp, expressive focal subject with shadows and highlights.',
      '- Keep total SVG concise and complete (35 to 85 crisp, well-crafted vector elements) so it ALWAYS ends cleanly with </svg>.',
      '- Pure static SVG only (no <script>, no external links, no <foreignObject>).',
      '- Output ONLY raw <svg>...</svg> markup with NO markdown code fences and NO extra text.'
    ].join('\n');

    const chosenModel = discovered.fastGenModel || 'gemini-2.5-flash';
    const resp = await callGeminiGenerateContent(
      apiKey,
      chosenModel,
      buildEdgeChatRequestBody(chosenModel, 'Output valid SVG only.', [{ role: 'user', parts: [{ text: svgInstruction }] }], 'fast')
    );
    const sanitized = sanitizeEdgeGeneratedSvg(extractResponseText(resp), dims);
    if (!sanitized) {
      throw new Error('Could not generate valid artwork.');
    }

    return jsonResp(200, {
      ok: true,
      imageDataUrl: `data:image/svg+xml;base64,${encodeUtf8ToBase64(sanitized)}`,
      caption: `Here's what I created for "${prompt.slice(0, 90)}"!`,
      model: chosenModel
    });
  } catch (err: unknown) {
    if (isInvalidApiKeyError(err)) {
      return jsonResp(401, { ok: false, error: 'GEMINI_AUTH_ERROR', message: INVALID_KEY_HELP_MESSAGE });
    }
    const msg = err instanceof Error ? err.message : 'Yuki could not generate that image right now.';
    return jsonResp(502, { ok: false, error: 'IMAGE_GEN_FAILED', message: msg });
  }
}

export async function handleEdgeManagerStatus(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders() });
  }
  const apiKey = getGeminiApiKey();
  return jsonResp(200, {
    ok: true,
    configured: Boolean(apiKey),
    runtime: 'netlify-edge',
    primaryModel: MODEL_TRIAGE,
    orchestratorModel: MODEL_ORCHESTRATOR
  });
}


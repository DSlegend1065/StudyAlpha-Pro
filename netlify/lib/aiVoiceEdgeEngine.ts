/**
 * Web-Standard AI Live Voice & Admin Auto-Select Engine for Netlify Edge Functions.
 * Runs natively on Deno / Netlify Edge with zero Node-only dependencies.
 * Keeps GEMINI_API_KEY strictly server-side using Netlify.env / Deno.env.
 */

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL_TRIAGE = 'gemini-3.1-flash-lite';
const MODEL_ORCHESTRATOR = 'gemini-4-hydrogen';
const MODEL_TRANSCRIBE = 'gemini-3.5-transcribe';
const MODEL_TTS = 'gemini-3.8-flash-lite-tts';

export type EdgeVoiceId = 'hana' | 'yuki' | 'ananya' | 'aarav' | 'rhea';

interface EdgeVoiceProfile {
  id: EdgeVoiceId;
  label: string;
  tone: string;
  defaultLanguage: string;
  prebuiltVoiceName: string;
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

function sanitizeApiKeyCandidate(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  let cleaned = raw
    .replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '')
    .trim();
  // Strip accidental "GEMINI_API_KEY=" or "Bearer " prefixes pasted by users
  cleaned = cleaned.replace(/^(?:export\s+)?(?:GEMINI_API_KEY|GOOGLE_GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY)\s*=\s*/i, '');
  cleaned = cleaned.replace(/^Bearer\s+/i, '');
  // Strip accidental surrounding quotes
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('`') && cleaned.endsWith('`'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  // Remove any remaining stray whitespace inside the key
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
    transport: 'http-turn',
    httpTurnPath: '/api/ai/live-voice/turn',
    defaultVoice: DEFAULT_VOICE_ID,
    voices: PUBLIC_VOICES
  });
}

export async function handleEdgeAdminVoiceSelect(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders() });
  }
  if (request.method !== 'POST') {
    return jsonResp(405, { error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' });
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return jsonResp(503, {
      error: 'GEMINI_KEY_MISSING',
      message: 'GEMINI_API_KEY is not configured in Netlify Environment Variables.'
    });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResp(400, { error: 'INVALID_JSON', message: 'Invalid JSON request body.' });
  }

  const targets = sanitizeTargets(body.targets);
  const subFolders = sanitizeSubFolders(body.subFolders);
  let transcript = sanitizeString(body.textCommand, 600);

  if (!transcript && typeof body.audioBase64 === 'string' && body.audioBase64.trim()) {
    const mimeType = sanitizeString(body.mimeType, 60) || 'audio/wav';
    const transcribeModels = [MODEL_TRANSCRIBE, MODEL_TRIAGE, 'gemini-2.5-flash'];
    let lastTxErr: unknown = null;
    for (const txModel of transcribeModels) {
      try {
        const txResp = await callGeminiGenerateContent(apiKey, txModel, {
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data: body.audioBase64.trim() } },
                {
                  text: 'Transcribe this spoken admin command accurately in Hindi, Hinglish, or English. Return ONLY the clean transcription text.'
                }
              ]
            }
          ]
        });
        transcript = extractResponseText(txResp);
        lastTxErr = null;
        break;
      } catch (err: unknown) {
        if (isInvalidApiKeyError(err)) {
          return jsonResp(401, {
            ok: false,
            error: 'GEMINI_KEY_INVALID',
            message: INVALID_KEY_HELP_MESSAGE
          });
        }
        lastTxErr = err;
      }
    }
    if (lastTxErr && !transcript) {
      const msg = lastTxErr instanceof Error ? lastTxErr.message : 'Audio transcription failed.';
      return jsonResp(502, { ok: false, error: 'TRANSCRIBE_FAILED', message: msg });
    }
  }

  if (!transcript) {
    return jsonResp(400, { error: 'EMPTY_COMMAND', message: 'No voice or text command detected.' });
  }

  const systemInstruction = [
    'You are the Study Alpha pro Admin Portal voice-selection router.',
    'Given an admin command (in English, Hindi, or Hinglish) and availableTargets/availableSubFolders, return exact JSON matching the schema.',
    '1. targetAction: "live_class" ONLY if explicitly asking for live class/session; "folder" ONLY if explicitly creating a new folder/batch; else "material".',
    '2. subjectId: MUST exactly match an id in availableTargets. Default to Aarambh batch (batchKey === "aarambh") when no batch is named.',
    '3. batchKey: MUST match the selected target batchKey.',
    '4. subFolderId: MUST be in the selected target allowedSubFolders ("video"/"class"/"lec"->"lecture", "pdf"/"note"->"notes", "dpp"->"dpp", "qna"/"question"->"qna", "test"/"exam"->"test", "sample"->"sample_papers", "photo"/"diagram"->"photos", "module"->"module", "acp"->"acp").',
    '5. exclusiveCategory: "leaks" or "corn" only when subjectId === "exclusive_content"; else "none".',
    '6. suggestedTitle: Extract clean title if mentioned; else "".',
    '7. summary: Short 1-line summary like "Selected Aarambh Batch → Physics → Lecture".'
  ].join('\n');

  const responseSchema = {
    type: 'OBJECT',
    properties: {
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

  const routeModels: Array<{ model: string; thinkingLevel?: 'MINIMAL' | 'LOW' }> = [
    { model: MODEL_TRIAGE, thinkingLevel: 'MINIMAL' },
    { model: MODEL_ORCHESTRATOR, thinkingLevel: 'LOW' },
    { model: 'gemini-2.5-flash' }
  ];
  let lastError = 'Could not route voice command.';
  for (const { model, thinkingLevel } of routeModels) {
    try {
      const generationConfig: Record<string, unknown> = {
        responseMimeType: 'application/json',
        responseSchema
      };
      if (thinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel };
      }
      const resp = await callGeminiGenerateContent(apiKey, model, {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: JSON.stringify({
                  command: transcript,
                  availableTargets: targets,
                  availableSubFolders: subFolders
                })
              }
            ]
          }
        ],
        generationConfig
      });
      const rawJson = extractResponseText(resp);
      const parsed = JSON.parse(rawJson || '{}') as Record<string, unknown>;
      return jsonResp(200, normalizeSelection(parsed, transcript, targets, subFolders, model));
    } catch (err: unknown) {
      if (isInvalidApiKeyError(err)) {
        return jsonResp(401, {
          ok: false,
          error: 'GEMINI_KEY_INVALID',
          message: INVALID_KEY_HELP_MESSAGE
        });
      }
      lastError = err instanceof Error ? err.message : lastError;
    }
  }

  return jsonResp(502, { ok: false, error: 'ROUTE_FAILED', message: lastError });
}

export async function handleEdgeLiveVoiceTurn(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders() });
  }
  if (request.method !== 'POST') {
    return jsonResp(405, { error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' });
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

  let userTranscript = sanitizeString(body.text, 600);
  if (!userTranscript && typeof body.audioBase64 === 'string' && body.audioBase64.trim()) {
    const mimeType = sanitizeString(body.mimeType, 60) || 'audio/wav';
    const transcribeModels = [MODEL_TRANSCRIBE, MODEL_TRIAGE, 'gemini-2.5-flash'];
    let lastTxErr: unknown = null;
    for (const txModel of transcribeModels) {
      try {
        const txResp = await callGeminiGenerateContent(apiKey, txModel, {
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data: body.audioBase64.trim() } },
                {
                  text: 'Transcribe the user speech accurately in Hindi, Hinglish, or English. If there is only silence or background noise with no speech, return an empty string.'
                }
              ]
            }
          ]
        });
        userTranscript = extractResponseText(txResp).replace(/^["']|["']$/g, '').trim();
        lastTxErr = null;
        break;
      } catch (err: unknown) {
        if (isInvalidApiKeyError(err)) {
          return jsonResp(401, {
            ok: false,
            error: 'GEMINI_KEY_INVALID',
            message: INVALID_KEY_HELP_MESSAGE
          });
        }
        lastTxErr = err;
      }
    }
    if (lastTxErr && !userTranscript) {
      const msg = lastTxErr instanceof Error ? lastTxErr.message : 'Could not transcribe voice audio.';
      return jsonResp(502, { ok: false, error: 'TRANSCRIBE_FAILED', message: msg });
    }
  }

  if (!userTranscript || /^(\[silence\]|\(silence\)|silence|none|\.+)$/i.test(userTranscript)) {
    return jsonResp(200, {
      ok: true,
      empty: true,
      inputTranscript: '',
      outputTranscript: '',
      playbackRate: profile.playbackRate
    });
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
    'Analyze the user message and decide:',
    '1) If the user asks to open/select/add/upload/schedule any batch, subject, lecture, notes, DPP, Q&A, test, photo, folder, or live class, set shouldSelect=true and fill exact targetAction, batchKey, subjectId, subFolderId, exclusiveCategory, suggestedTitle, liveTeacherName, liveScheduledTime, summary from the catalog below.',
    '2) If it is just casual greeting or conversation without a catalog selection, set shouldSelect=false.',
    '3) ALWAYS write replyText following your exact voice persona rules above (1 short natural sentence, 5 to 11 words, NO starter/filler words, NO Japanese ending particles or accent).',
    catalogLines ? `ADMIN CATALOG:\n${catalogLines}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  const turnSchema = {
    type: 'OBJECT',
    properties: {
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
    required: ['shouldSelect', 'replyText']
  };

  let parsedTurn: Record<string, unknown> = {};
  let modelUsed = MODEL_TRIAGE;
  const turnModels: Array<{ model: string; thinkingLevel?: 'MINIMAL' | 'LOW' }> = [
    { model: MODEL_TRIAGE, thinkingLevel: 'MINIMAL' },
    { model: MODEL_ORCHESTRATOR, thinkingLevel: 'LOW' },
    { model: 'gemini-2.5-flash' }
  ];
  let lastTurnErr: unknown = null;
  for (const { model, thinkingLevel } of turnModels) {
    try {
      modelUsed = model;
      const generationConfig: Record<string, unknown> = {
        responseMimeType: 'application/json',
        responseSchema: turnSchema
      };
      if (thinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel };
      }
      const resp = await callGeminiGenerateContent(apiKey, model, {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userTranscript }] }],
        generationConfig
      });
      parsedTurn = JSON.parse(extractResponseText(resp) || '{}') as Record<string, unknown>;
      lastTurnErr = null;
      break;
    } catch (err: unknown) {
      if (isInvalidApiKeyError(err)) {
        return jsonResp(401, {
          ok: false,
          error: 'GEMINI_KEY_INVALID',
          message: INVALID_KEY_HELP_MESSAGE
        });
      }
      lastTurnErr = err;
    }
  }
  if (lastTurnErr) {
    const msg = lastTurnErr instanceof Error ? lastTurnErr.message : 'Could not process live voice turn.';
    return jsonResp(502, { ok: false, error: 'VOICE_TURN_FAILED', message: msg });
  }

  const selection =
    parsedTurn.shouldSelect && targets.length > 0
      ? normalizeSelection(parsedTurn, userTranscript, targets, subFolders, modelUsed)
      : null;

  let replyText = sanitizeString(parsedTurn.replyText, 240);
  if (!replyText) {
    replyText = selection
      ? `${selection.summary.replace(/^Selected\s+/i, '')} aapke liye select kar diya hai.`
      : 'Aap bataiye, aapke liye kya open kar doon?';
  }

  let audioWavBase64 = '';
  let audioMimeType = 'audio/wav';
  const publicFallbackVoice =
    profile.id === 'yuki'
      ? 'Leda'
      : profile.id === 'hana'
      ? 'Zephyr'
      : profile.prebuiltVoiceName;

  try {
    const ttsResp = await callGeminiGenerateContent(apiKey, MODEL_TTS, {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: replyText,
              speechMetadata: {
                style: profile.ttsStyle
              }
            }
          ]
        }
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: profile.prebuiltVoiceName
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
  } catch (ttsErr: unknown) {
    if (!isInvalidApiKeyError(ttsErr)) {
      // Fallback for standard public Google AI Studio API keys (aistudio.google.com/apikey)
      try {
        const fallbackTtsResp = await callGeminiGenerateContent(apiKey, 'gemini-2.5-flash-preview-tts', {
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Speak softly, politely, warmly, and sweetly in pure Hindi without any exclamation starter: ${replyText}`
                }
              ]
            }
          ],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: publicFallbackVoice
                }
              }
            }
          }
        });
        const fallbackAudio = extractResponseInlineAudio(fallbackTtsResp);
        if (fallbackAudio) {
          audioWavBase64 = fallbackAudio.data;
          audioMimeType = fallbackAudio.mimeType;
        }
      } catch {
        // Still return selection + reply transcript cleanly if TTS transiently fails
      }
    }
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

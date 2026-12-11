import { GoogleGenAI, ThinkingLevel, type Content, type Part } from '@google/genai';

const MODEL_YUKI_FAST = 'gemini-3.1-flash-lite';
const MODEL_YUKI_CHAT = 'gemini-4-hydrogen';
const MODEL_YUKI_TRANSCRIBE = 'gemini-3.5-transcribe';
const MODEL_YUKI_TTS_PRIMARY = 'gemini-3.8-flash-lite-tts';
const MODEL_YUKI_TTS_FALLBACK = 'gemini-3.8-flash-tts';

// Matches Admin Portal's signature calm, sweet, cute, airy Yuki voice profile
const ADMIN_YUKI_PREBUILT_VOICE = 'ja-jp-csagent-8';
const ADMIN_YUKI_FALLBACK_VOICE = 'Kore';
const ADMIN_YUKI_PLAYBACK_RATE = 1.06;

export type StudentStudyMode = 'solve' | 'simple' | 'board_exam' | 'quiz' | 'casual';
export type StudentReasoningDepth = 'fast' | 'deep';
export type StudentLanguagePref = 'auto' | 'hinglish' | 'english' | 'hindi';

export interface StudentChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface StudentChatAttachment {
  dataUrl: string;
  mimeType?: string;
  name?: string;
  kind?: 'image' | 'pdf' | 'video';
}

export interface StudentChatRequestPayload {
  message: string;
  history?: StudentChatHistoryTurn[];
  subject?: string;
  mode?: StudentStudyMode;
  depth?: StudentReasoningDepth;
  language?: StudentLanguagePref;
  imageDataUrl?: string;
  attachment?: StudentChatAttachment;
  appCatalog?: string;
  voiceConversation?: boolean;
  userName?: string;
}

export class StudentChatAiError extends Error {
  statusCode: number;
  code: string;
  model: string;

  constructor(code: string, message: string, statusCode = 502, model = MODEL_YUKI_FAST) {
    super(message);
    this.name = 'StudentChatAiError';
    this.code = code;
    this.statusCode = statusCode;
    this.model = model;
  }
}

function getSanitizedGeminiApiKey(): string {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.VERTEX_API_KEY,
    process.env.GOOGLE_GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  for (const rawVal of candidates) {
    if (typeof rawVal !== 'string') continue;
    let cleaned = rawVal.replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '').trim();
    cleaned = cleaned.replace(
      /^(?:export\s+)?(?:GEMINI_API_KEY|VERTEX_API_KEY|GOOGLE_GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY)\s*=\s*/i,
      ''
    );
    cleaned = cleaned.replace(/^Bearer\s+/i, '');
    cleaned = cleaned.replace(/^["'`\s]+|["'`\s]+$/g, '').replace(/\s+/g, '');
    if (!cleaned || cleaned.length < 16) continue;
    if (/^(my_|your_|replace_|enter_|paste_|test_|placeholder|example|<)/i.test(cleaned)) continue;
    if (cleaned.toLowerCase().includes('placeholder')) continue;
    return cleaned;
  }
  return '';
}

function isVertexExpressApiKey(apiKey: string): boolean {
  return apiKey.startsWith('AQ.');
}

function isGeminiAuthError(err: unknown): boolean {
  const status = typeof (err as { status?: unknown })?.status === 'number'
    ? (err as { status: number }).status
    : 0;
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|API key expired|UNAUTHENTICATED|ACCESS_TOKEN_TYPE_UNSUPPORTED|PERMISSION_DENIED|\b401\b|\b403\b/i.test(
      msg
    )
  );
}

function isGeminiModelNotFoundError(err: unknown): boolean {
  const status = typeof (err as { status?: unknown })?.status === 'number'
    ? (err as { status: number }).status
    : 0;
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    status === 404 ||
    /NOT_FOUND|is not found for API version|not supported for generateContent|model.*not found/i.test(msg)
  );
}

let cachedDiscoveredExternalModels: {
  keySig: string;
  expiresAt: number;
  textModels: string[];
  ttsModels: string[];
} | null = null;

async function discoverExternalFallbackModels(
  ai: GoogleGenAI,
  apiKey: string
): Promise<{ textModels: string[]; ttsModels: string[] }> {
  const keySig = `${apiKey.slice(0, 4)}:${apiKey.slice(-4)}:${apiKey.length}`;
  if (
    cachedDiscoveredExternalModels &&
    cachedDiscoveredExternalModels.keySig === keySig &&
    cachedDiscoveredExternalModels.expiresAt > Date.now()
  ) {
    return {
      textModels: cachedDiscoveredExternalModels.textModels,
      ttsModels: cachedDiscoveredExternalModels.ttsModels
    };
  }

  if (isVertexExpressApiKey(apiKey)) {
    const vertexResult = {
      textModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite'],
      ttsModels: ['gemini-2.5-flash-preview-tts']
    };
    cachedDiscoveredExternalModels = {
      keySig,
      expiresAt: Date.now() + 20 * 60 * 1000,
      ...vertexResult
    };
    return vertexResult;
  }

  const textModels: string[] = [];
  const ttsModels: string[] = [];
  try {
    const pager = await withTimeout(ai.models.list({ config: { pageSize: 100 } }), 7000, 'models.list');
    const available = new Set<string>();
    for await (const m of pager) {
      const shortName = String(m.name || '').replace(/^models\//, '').trim();
      const actions = Array.isArray(m.supportedActions) ? m.supportedActions : [];
      if (shortName && (actions.length === 0 || actions.includes('generateContent'))) {
        available.add(shortName);
      }
    }

    const banned = /gemini-1\.5|gemini-2\.0|gemini-pro$/i;
    const preferredText = [
      MODEL_YUKI_FAST,
      MODEL_YUKI_CHAT,
      'gemini-3.1-flash-lite-preview',
      'gemini-3-flash-preview',
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
      'gemini-flash-latest'
    ];
    for (const candidate of preferredText) {
      if (available.has(candidate) && !banned.test(candidate)) {
        textModels.push(candidate);
      }
    }
    if (textModels.length === 0) {
      for (const name of available) {
        if (
          /^gemini-/i.test(name) &&
          /flash|hydrogen/i.test(name) &&
          !banned.test(name) &&
          !/image|tts|live|audio|embed|transcribe|translate|robotics/i.test(name)
        ) {
          textModels.push(name);
          if (textModels.length >= 3) break;
        }
      }
    }

    const preferredTts = [
      MODEL_YUKI_TTS_PRIMARY,
      MODEL_YUKI_TTS_FALLBACK,
      'gemini-3.1-flash-tts-preview',
      'gemini-2.5-flash-preview-tts'
    ];
    for (const candidate of preferredTts) {
      if (available.has(candidate)) {
        ttsModels.push(candidate);
      }
    }
  } catch {
    // Non-fatal: keep empty discovery list
  }

  cachedDiscoveredExternalModels = {
    keySig,
    expiresAt: Date.now() + 20 * 60 * 1000,
    textModels,
    ttsModels
  };
  return { textModels, ttsModels };
}

function wrapPcmBase64ToWav(pcmBase64: string, sampleRate = 24000): string {
  const pcmBuf = Buffer.from(pcmBase64, 'base64');
  const wavHeader = Buffer.alloc(44);
  wavHeader.write('RIFF', 0, 'ascii');
  wavHeader.writeUInt32LE(36 + pcmBuf.length, 4);
  wavHeader.write('WAVE', 8, 'ascii');
  wavHeader.write('fmt ', 12, 'ascii');
  wavHeader.writeUInt32LE(16, 16);
  wavHeader.writeUInt16LE(1, 20);
  wavHeader.writeUInt16LE(1, 22);
  wavHeader.writeUInt32LE(sampleRate, 24);
  wavHeader.writeUInt32LE(sampleRate * 2, 28);
  wavHeader.writeUInt16LE(2, 32);
  wavHeader.writeUInt16LE(16, 34);
  wavHeader.write('data', 36, 'ascii');
  wavHeader.writeUInt32LE(pcmBuf.length, 40);
  return Buffer.concat([wavHeader, pcmBuf]).toString('base64');
}

let cachedDefaultAiKey = '';
let cachedDefaultAi: GoogleGenAI | null = null;
let cachedTtsAiKey = '';
let cachedTtsAi: GoogleGenAI | null = null;

function getDefaultAiClient(apiKey: string): GoogleGenAI {
  if (!cachedDefaultAi || cachedDefaultAiKey !== apiKey) {
    cachedDefaultAiKey = apiKey;
    cachedDefaultAi = new GoogleGenAI({
      apiKey,
      ...(isVertexExpressApiKey(apiKey) ? { vertexai: true } : {}),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return cachedDefaultAi;
}

// speechMetadata and speechConfig require v1beta on Gemini Developer API (Vertex AI Express uses v1)
function getTtsAiClient(apiKey: string): GoogleGenAI {
  if (!cachedTtsAi || cachedTtsAiKey !== apiKey) {
    cachedTtsAiKey = apiKey;
    const isVertex = isVertexExpressApiKey(apiKey);
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      ...(isVertex ? { vertexai: true } : { apiVersion: 'v1beta' }),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return cachedTtsAi;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

interface ParsedAttachment {
  mimeType: string;
  data: string;
  kind: 'image' | 'pdf' | 'video';
  name: string;
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif'
]);

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/mpeg',
  'video/3gpp',
  'video/x-matroska',
  'video/ogg'
]);

function parseSafeAttachment(
  attachment?: StudentChatAttachment,
  legacyImageDataUrl?: string
): ParsedAttachment | null {
  const rawDataUrl =
    typeof attachment?.dataUrl === 'string' && attachment.dataUrl.trim()
      ? attachment.dataUrl.trim()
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

  const safeName = String(attachment?.name || '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, 120);

  if (ALLOWED_IMAGE_MIMES.has(mimeType)) {
    if (base64.length > 14_000_000) return null;
    return { mimeType, data: base64, kind: 'image', name: safeName || 'Image' };
  }

  if (mimeType === 'application/pdf') {
    if (base64.length > 22_000_000) return null;
    return { mimeType, data: base64, kind: 'pdf', name: safeName || 'Document.pdf' };
  }

  if (ALLOWED_VIDEO_MIMES.has(mimeType)) {
    if (base64.length > 28_000_000) return null;
    return { mimeType, data: base64, kind: 'video', name: safeName || 'Video' };
  }

  return null;
}

function parseSafeAudioBase64(
  rawData?: string,
  rawMime?: string
): { mimeType: string; data: string } | null {
  if (!rawData || typeof rawData !== 'string') return null;
  let data = rawData.trim();
  let mime = String(rawMime || 'audio/webm').split(';')[0].trim().toLowerCase();

  const dataUrlMatch = data.match(/^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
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
  const safeMime = allowedMimes.has(mime) ? mime : 'audio/webm';
  return { mimeType: safeMime, data: cleanBase64 };
}

function sanitizeAppCatalog(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  // Defense-in-depth: strip any line referencing admin portal / admin pin / admin credentials
  const safeLines = raw
    .split('\n')
    .filter((line) => !/\b(admin\s*portal|admin\s*pin|lights\s*out|device\s*key|secret\s*pin)\b/i.test(line))
    .join('\n')
    .trim();
  return safeLines.slice(0, 9000);
}

/**
 * Ensures multi-turn conversation history strictly starts with 'user' and alternates user/model,
 * preventing Gemini 400 INVALID_ARGUMENT errors when Yuki initiates the first greeting turn.
 */
function normalizeGeminiHistory(rawHistory?: StudentChatHistoryTurn[]): Content[] {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return [];

  const cleaned = rawHistory
    .slice(-10)
    .filter(
      (t): t is StudentChatHistoryTurn =>
        Boolean(t) &&
        (t.role === 'user' || t.role === 'model') &&
        typeof t.text === 'string' &&
        t.text.trim().length > 0
    );

  if (cleaned.length === 0) return [];

  const contents: Content[] = [];
  for (const turn of cleaned) {
    const text = turn.text.trim().slice(0, 3200);
    if (contents.length === 0 && turn.role === 'model') {
      // Pair Yuki's automatic opening greeting with a neutral opener so role alternation stays valid
      contents.push({ role: 'user', parts: [{ text: 'Hello Yuki!' }] });
      contents.push({ role: 'model', parts: [{ text }] });
      continue;
    }
    const prev = contents[contents.length - 1];
    if (prev && prev.role === turn.role && prev.parts?.[0] && 'text' in prev.parts[0]) {
      prev.parts[0].text = `${prev.parts[0].text}\n${text}`.slice(0, 4000);
    } else {
      contents.push({ role: turn.role, parts: [{ text }] });
    }
  }

  // Ensure the history ends with 'model' so the upcoming new 'user' turn alternates cleanly
  if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
    contents.pop();
  }
  return contents;
}

export function buildYukiSystemInstruction(opts: {
  subject: string;
  mode: StudentStudyMode;
  language: StudentLanguagePref;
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

  const safeCatalog = sanitizeAppCatalog(opts.appCatalog);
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

function mapGeminiError(err: unknown, model = MODEL_YUKI_FAST): StudentChatAiError {
  if (err instanceof StudentChatAiError) return err;
  const msg = err instanceof Error ? err.message : String(err || 'AI request failed.');
  if (isGeminiAuthError(err)) {
    return new StudentChatAiError(
      'GEMINI_AUTH_ERROR',
      'Gemini API key was rejected (invalid or unauthorized). Set a valid GEMINI_API_KEY in Settings > Secrets (or your hosting Environment Variables) and redeploy.',
      403,
      model
    );
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
    return new StudentChatAiError(
      'GEMINI_QUOTA_EXCEEDED',
      'Yuki is catching her breath (quota limit reached). Please wait a moment and try again.',
      429,
      model
    );
  }
  if (/timed out/i.test(msg)) {
    return new StudentChatAiError(
      'GEMINI_TIMEOUT',
      'Yuki took a bit too long to respond. Please tap send to try again.',
      504,
      model
    );
  }
  return new StudentChatAiError('YUKI_AI_FAILED', msg, 502, model);
}

export async function streamStudentBuddyChat(
  payload: StudentChatRequestPayload,
  callbacks: {
    onDelta: (chunkText: string) => void;
    onDone: (meta: { model: string }) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const message = String(payload.message || '').trim().slice(0, 8000);
  const parsedAttachment = parseSafeAttachment(payload.attachment, payload.imageDataUrl);

  if (!message && !parsedAttachment) {
    throw new StudentChatAiError(
      'EMPTY_MESSAGE',
      'Say something to Yuki or attach an image, PDF, or video to start chatting.',
      400
    );
  }

  const apiKey = getSanitizedGeminiApiKey();
  if (!apiKey) {
    throw new StudentChatAiError(
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to chat with Yuki.',
      503
    );
  }

  const subject = String(payload.subject || 'All Subjects').trim().slice(0, 60);
  const mode: StudentStudyMode =
    payload.mode === 'simple' ||
    payload.mode === 'board_exam' ||
    payload.mode === 'quiz' ||
    payload.mode === 'casual'
      ? payload.mode
      : 'solve';
  const depth: StudentReasoningDepth = payload.depth === 'deep' ? 'deep' : 'fast';
  const language: StudentLanguagePref =
    payload.language === 'hinglish' ||
    payload.language === 'english' ||
    payload.language === 'hindi'
      ? payload.language
      : 'auto';

  const systemInstruction = buildYukiSystemInstruction({
    subject,
    mode,
    language,
    voiceConversation: Boolean(payload.voiceConversation),
    userName: payload.userName,
    appCatalog: payload.appCatalog
  });

  const safeHistory = normalizeGeminiHistory(payload.history);

  const currentParts: Part[] = [];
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

  const contents: Content[] = [
    ...safeHistory,
    {
      role: 'user',
      parts: currentParts
    }
  ];

  const ai = getDefaultAiClient(apiKey);
  const isVertexKey = isVertexExpressApiKey(apiKey);

  // Fast, never-hang model ladder:
  // On Vertex AI Express Mode (AQ. keys), route directly to Vertex GA Flash publisher models;
  // on Gemini Developer API keys, use gemini-3.1-flash-lite first and gemini-4-hydrogen second.
  const candidates: Array<{ model: string; thinkingLevel?: ThinkingLevel; startTimeoutMs: number }> =
    isVertexKey
      ? [
          { model: 'gemini-2.5-flash', startTimeoutMs: 12000 },
          { model: 'gemini-2.5-flash-lite', startTimeoutMs: 12000 }
        ]
      : depth === 'deep'
      ? [
          { model: MODEL_YUKI_CHAT, thinkingLevel: ThinkingLevel.LOW, startTimeoutMs: 14000 },
          { model: MODEL_YUKI_FAST, thinkingLevel: ThinkingLevel.LOW, startTimeoutMs: 11000 }
        ]
      : [
          { model: MODEL_YUKI_FAST, thinkingLevel: ThinkingLevel.MINIMAL, startTimeoutMs: 10000 },
          { model: MODEL_YUKI_CHAT, thinkingLevel: ThinkingLevel.MINIMAL, startTimeoutMs: 13000 }
        ];

  let lastErr: unknown = null;
  let sawModelNotFound = false;

  const tryStreamCandidate = async (candidate: {
    model: string;
    thinkingLevel?: ThinkingLevel;
    startTimeoutMs: number;
  }): Promise<boolean> => {
    if (signal?.aborted) return true;
    let emittedAny = false;
    let accumulatedRaw = '';
    try {
      const config: Record<string, unknown> = {
        systemInstruction
      };
      if (candidate.thinkingLevel) {
        config.thinkingConfig = { thinkingLevel: candidate.thinkingLevel };
      }

      const stream = await withTimeout(
        ai.models.generateContentStream({
          model: candidate.model,
          contents,
          config
        }),
        candidate.startTimeoutMs,
        candidate.model
      );

      const iterator = stream[Symbol.asyncIterator]();
      while (true) {
        if (signal?.aborted) break;
        const nextStep = await withTimeout(
          iterator.next(),
          emittedAny ? 18000 : candidate.startTimeoutMs,
          `${candidate.model} stream chunk`
        );
        if (nextStep.done) break;
        const text = nextStep.value?.text;
        if (text) {
          accumulatedRaw += text;
          const visibleSoFar = accumulatedRaw.replace(/\[MOOD:[a-z]+\]\s*/gi, '').trim();
          if (visibleSoFar.length > 0) {
            emittedAny = true;
          }
          callbacks.onDelta(text);
        }
      }

      if (signal?.aborted) return true;
      const visibleFinal = accumulatedRaw.replace(/\[MOOD:[a-z]+\]\s*/gi, '').trim();
      if (visibleFinal.length > 0) {
        callbacks.onDone({ model: candidate.model });
        return true;
      }
      lastErr = new Error(`${candidate.model} returned empty stream.`);
      return false;
    } catch (err) {
      if (signal?.aborted) return true;
      lastErr = err;
      if (emittedAny) {
        callbacks.onDone({ model: candidate.model });
        return true;
      }
      if (isGeminiAuthError(err)) {
        throw mapGeminiError(err, candidate.model);
      }
      if (isGeminiModelNotFoundError(err)) {
        sawModelNotFound = true;
      }
      return false;
    }
  };

  for (const candidate of candidates) {
    if (await tryStreamCandidate(candidate)) {
      return;
    }
  }

  // If deployed externally (e.g. Wasmer) with a public Gemini key where primary aliases returned 404,
  // dynamically discover the key's supported non-deprecated Gemini Flash models via @google/genai.
  const externalFallbackModels: string[] = [];
  if (sawModelNotFound) {
    const discovered = await discoverExternalFallbackModels(ai, apiKey);
    for (const m of discovered.textModels) {
      if (m !== MODEL_YUKI_FAST && m !== MODEL_YUKI_CHAT) {
        externalFallbackModels.push(m);
      }
    }
    for (const extModel of externalFallbackModels.slice(0, 2)) {
      if (
        await tryStreamCandidate({
          model: extModel,
          startTimeoutMs: 12000
        })
      ) {
        return;
      }
    }
  }

  // Final non-streaming unary safety fallback (no thinkingConfig) so Yuki responds cleanly even if streaming errored
  const unaryFallbackModels = Array.from(
    new Set(
      (isVertexKey
        ? ['gemini-2.5-flash', 'gemini-2.5-flash-lite']
        : [MODEL_YUKI_FAST, MODEL_YUKI_CHAT, ...externalFallbackModels]
      ).filter(Boolean)
    )
  ).slice(0, 3);

  for (const fallbackModel of unaryFallbackModels) {
    try {
      if (signal?.aborted) return;
      const unaryResp = await withTimeout(
        ai.models.generateContent({
          model: fallbackModel,
          contents: [{ role: 'user', parts: currentParts }],
          config: {
            systemInstruction
          }
        }),
        12000,
        `${fallbackModel} unary fallback`
      );
      const unaryText = (unaryResp.text || '').trim();
      if (unaryText) {
        callbacks.onDelta(unaryText);
        callbacks.onDone({ model: fallbackModel });
        return;
      }
    } catch (fallbackErr) {
      if (isGeminiAuthError(fallbackErr)) {
        throw mapGeminiError(fallbackErr, fallbackModel);
      }
      lastErr = fallbackErr;
    }
  }

  throw mapGeminiError(lastErr, MODEL_YUKI_FAST);
}

/**
 * Reliable server-side voice transcription via gemini-3.5-transcribe.
 * Eliminates mobile/iframe SpeechRecognition blocks completely.
 */
export async function transcribeYukiVoiceAudio(params: {
  audioBase64: string;
  mimeType?: string;
  language?: StudentLanguagePref;
}): Promise<{ transcript: string; model: string }> {
  const apiKey = getSanitizedGeminiApiKey();
  if (!apiKey) {
    throw new StudentChatAiError(
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured on the server.',
      503,
      MODEL_YUKI_TRANSCRIBE
    );
  }

  const parsed = parseSafeAudioBase64(params.audioBase64, params.mimeType);
  if (!parsed) {
    throw new StudentChatAiError(
      'INVALID_AUDIO',
      'No clear voice recording was captured. Please hold or tap the mic and speak clearly.',
      400,
      MODEL_YUKI_TRANSCRIBE
    );
  }

  const langHint =
    params.language === 'hindi'
      ? 'Transcribe naturally in Hindi (Devanagari script).'
      : params.language === 'hinglish'
      ? 'Transcribe naturally in Hinglish (Hindi words in English Latin script + English words).'
      : params.language === 'english'
      ? 'Transcribe cleanly in English.'
      : 'Transcribe accurately in the exact language spoken (English, Hindi, or Hinglish).';

  const ai = getDefaultAiClient(apiKey);
  const runTranscribe = async (modelName: string) => {
    const response = await withTimeout(
      ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: parsed.mimeType,
                data: parsed.data
              }
            },
            {
              text: `${langHint} Return ONLY the clean spoken transcript text with zero extra commentary. If the recording contains only silence or noise with no speech, return an empty string.`
            }
          ]
        }
      }),
      12000,
      modelName
    );
    const transcript = (response.text || '')
      .replace(/^["'`]+|["'`]+$/g, '')
      .trim();
    return { transcript, model: modelName };
  };

  const primaryTranscribeModel = isVertexExpressApiKey(apiKey) ? 'gemini-2.5-flash' : MODEL_YUKI_TRANSCRIBE;
  try {
    return await runTranscribe(primaryTranscribeModel);
  } catch (err) {
    if (isGeminiAuthError(err)) {
      throw mapGeminiError(err, primaryTranscribeModel);
    }
    const fallbacks = isVertexExpressApiKey(apiKey) ? ['gemini-2.5-flash-lite'] : [MODEL_YUKI_FAST];
    if (isGeminiModelNotFoundError(err)) {
      const discovered = await discoverExternalFallbackModels(ai, apiKey);
      for (const m of discovered.textModels) {
        if (!fallbacks.includes(m)) fallbacks.push(m);
      }
    }
    for (const modelName of fallbacks.slice(0, 2)) {
      try {
        return await runTranscribe(modelName);
      } catch (fallbackErr) {
        if (isGeminiAuthError(fallbackErr)) {
          throw mapGeminiError(fallbackErr, modelName);
        }
      }
    }
    throw mapGeminiError(err, primaryTranscribeModel);
  }
}

/**
 * Synthesizes Yuki's calm, soft, sweet, cute, airy voice matching Admin Portal's Yuki profile
 * (`ja-jp-csagent-8` @ `playbackRate: 1.06`) via Gemini 3.8 Flash TTS (v1beta unary WAV).
 */
export type YukiVoiceMood = 'warm' | 'cheerful' | 'gentle' | 'romantic' | 'happy' | 'sad' | 'angry' | 'calm';

export async function synthesizeYukiSpeech(params: {
  text: string;
  mood?: YukiVoiceMood;
}): Promise<{ audioDataUrl: string; mimeType: string; model: string; playbackRate: number }> {
  const apiKey = getSanitizedGeminiApiKey();
  if (!apiKey) {
    throw new StudentChatAiError(
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured on the server.',
      503,
      MODEL_YUKI_TTS_PRIMARY
    );
  }

  const cleanText = String(params.text || '')
    .replace(/\[MOOD:[a-z]+\]\s*/gi, '')
    .replace(/```[\s\S]*?```/g, ' formula ')
    .replace(/[*`#_~>]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);

  if (!cleanText) {
    throw new StudentChatAiError('EMPTY_TTS_TEXT', 'Nothing to speak.', 400, MODEL_YUKI_TTS_PRIMARY);
  }

  const stylePrompt =
    params.mood === 'romantic'
      ? 'Very soft, sweet, cute, high-pitched, airy young female voice speaking smoothly, gently, politely, and warmly romantically without any exclamation opener or robotic tone.'
      : params.mood === 'happy' || params.mood === 'cheerful'
      ? 'Soft, sweet, cute, high-pitched, airy young female voice speaking with gentle smiling warmth, calm pleasant brightness, smooth cadence, and zero harshness or robotic tone.'
      : params.mood === 'sad' || params.mood === 'gentle'
      ? 'Very soft, calm, tender, cute, airy young female voice speaking slowly and soothingly with gentle empathetic care and zero robotic tone.'
      : params.mood === 'angry'
      ? 'Cute, soft, high-pitched, playfully pouty young female anime voice speaking expressively yet sweetly and gently without harshness or robotic tone.'
      : 'Very soft, calm, sweet, cute, high-pitched, airy young female voice speaking smoothly, gently, politely, and warmly without any exclamation opener or robotic tone.';

  const ttsAi = getTtsAiClient(apiKey);

  const attemptSynthesis = async (model: string, voiceName: string, playbackRate: number) => {
    const response = await withTimeout(
      ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: stylePrompt
                }
              } as unknown as Part
            ]
          }
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName }
            }
          }
        }
      }),
      11000,
      model
    );

    const audioPart = response.candidates?.[0]?.content?.parts?.find(
      (p) => p.inlineData?.data
    );
    const rawBase64Audio = audioPart?.inlineData?.data;
    if (!rawBase64Audio) {
      throw new Error('TTS returned empty audio payload.');
    }
    const rawMime = audioPart?.inlineData?.mimeType || 'audio/wav';
    if (/audio\/(?:L16|pcm)/i.test(rawMime)) {
      const rateMatch = rawMime.match(/rate=(\d{4,5})/i);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
      const wavBase64 = wrapPcmBase64ToWav(
        rawBase64Audio,
        Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 24000
      );
      return {
        audioDataUrl: `data:audio/wav;base64,${wavBase64}`,
        mimeType: 'audio/wav',
        model,
        playbackRate
      };
    }
    return {
      audioDataUrl: `data:${rawMime};base64,${rawBase64Audio}`,
      mimeType: rawMime,
      model,
      playbackRate
    };
  };

  // Try exact Admin Portal Yuki voice first (`ja-jp-csagent-8` @ 1.06x), with clean fallbacks
  const attempts: Array<{ model: string; voice: string; rate: number }> = [
    { model: MODEL_YUKI_TTS_PRIMARY, voice: ADMIN_YUKI_PREBUILT_VOICE, rate: ADMIN_YUKI_PLAYBACK_RATE },
    { model: MODEL_YUKI_TTS_FALLBACK, voice: ADMIN_YUKI_PREBUILT_VOICE, rate: ADMIN_YUKI_PLAYBACK_RATE },
    { model: MODEL_YUKI_TTS_PRIMARY, voice: ADMIN_YUKI_FALLBACK_VOICE, rate: 1.04 }
  ];

  let lastErr: unknown = null;
  let sawModelNotFound = false;
  for (const att of attempts) {
    try {
      return await attemptSynthesis(att.model, att.voice, att.rate);
    } catch (err) {
      lastErr = err;
      if (isGeminiAuthError(err)) {
        throw mapGeminiError(err, att.model);
      }
      if (isGeminiModelNotFoundError(err)) {
        sawModelNotFound = true;
      }
    }
  }

  if (sawModelNotFound) {
    const discovered = await discoverExternalFallbackModels(getDefaultAiClient(apiKey), apiKey);
    for (const extTtsModel of discovered.ttsModels) {
      if (extTtsModel === MODEL_YUKI_TTS_PRIMARY || extTtsModel === MODEL_YUKI_TTS_FALLBACK) continue;
      try {
        return await attemptSynthesis(extTtsModel, ADMIN_YUKI_FALLBACK_VOICE, 1.04);
      } catch (err) {
        lastErr = err;
        if (isGeminiAuthError(err)) {
          throw mapGeminiError(err, extTtsModel);
        }
      }
    }
  }

  throw mapGeminiError(lastErr, MODEL_YUKI_TTS_PRIMARY);
}

function sanitizeGeneratedSvg(rawSvg: string, dims: { w: number; h: number }): string | null {
  const startIdx = rawSvg.search(/<svg[\s>]/i);
  if (startIdx === -1) return null;

  const endIdx = rawSvg.search(/<\/svg>/i);
  let svg = endIdx > startIdx ? rawSvg.slice(startIdx, endIdx + 6) : rawSvg.slice(startIdx);

  // If truncated right before closing tags, trim incomplete trailing tag & safely close open <g>/<svg>
  if (!/<\/svg>\s*$/i.test(svg)) {
    const lastClosedTag = svg.lastIndexOf('>');
    if (lastClosedTag > 20) {
      svg = svg.slice(0, lastClosedTag + 1);
      const openGroups = (svg.match(/<g[\s>]/gi) || []).length;
      const closeGroups = (svg.match(/<\/g>/gi) || []).length;
      const missingGroups = Math.max(0, openGroups - closeGroups);
      svg += '</g>'.repeat(missingGroups) + '</svg>';
    } else {
      return null;
    }
  }

  // Strip any active/external constructs so SVG is 100% static safe artwork
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|https?:|data:)[^"]*"|'\s*(?:javascript:|https?:|data:)[^']*')/gi, '');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, `<svg viewBox="0 0 ${dims.w} ${dims.h}"`);
  }
  // Must contain at least one visible drawable primitive
  if (!/<(path|circle|ellipse|rect|polygon|polyline|line|text)\b/i.test(svg)) {
    return null;
  }
  return svg;
}

/**
 * Generates vivid studio-grade visual artwork using fast free-tier Gemini models
 * with timeout guards so image generation responds quickly and reliably.
 */
export async function generateYukiArtwork(params: {
  prompt: string;
  userId: string;
  aspectRatio?: '1:1' | '16:9' | '3:4';
}): Promise<{ imageDataUrl: string; caption: string; model: string }> {
  const safeUserId = String(params.userId || '').trim();
  if (!safeUserId || !/^[a-zA-Z0-9_-]{4,128}$/.test(safeUserId)) {
    throw new StudentChatAiError(
      'INVALID_USER_ID',
      'Missing user session ID for image generation. Please refresh and try again.',
      400,
      MODEL_YUKI_FAST
    );
  }

  const prompt = String(params.prompt || '').trim().slice(0, 1200);
  if (!prompt) {
    throw new StudentChatAiError(
      'EMPTY_PROMPT',
      'Describe the image you want Yuki to create.',
      400,
      MODEL_YUKI_FAST
    );
  }

  const apiKey = getSanitizedGeminiApiKey();
  if (!apiKey) {
    throw new StudentChatAiError(
      'GEMINI_NOT_CONFIGURED',
      'GEMINI_API_KEY is not configured on the server.',
      503,
      MODEL_YUKI_FAST
    );
  }

  const dims =
    params.aspectRatio === '16:9'
      ? { w: 1280, h: 720 }
      : params.aspectRatio === '3:4'
      ? { w: 900, h: 1200 }
      : { w: 1024, h: 1024 };

  const svgInstruction = [
    `Create a rich, vivid, studio-quality vector illustration in pure SVG for: "${prompt}".`,
    `Requirements:`,
    `- Exact root tag: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}" width="${dims.w}" height="${dims.h}">`,
    `- Include lush <defs> with multi-stop <linearGradient> and <radialGradient> lighting, soft atmospheric depth, and a crisp, expressive focal subject with shadows and highlights.`,
    `- Keep total SVG concise and complete (35 to 85 crisp, well-crafted vector elements) so it ALWAYS ends cleanly with </svg>.`,
    `- Pure static SVG only (no <script>, no external links, no <foreignObject>).`,
    `- Output ONLY raw <svg>...</svg> markup with NO markdown code fences and NO extra text.`
  ].join('\n');

  const ai = getDefaultAiClient(apiKey);

  const tryModel = async (model: string, thinkingLevel?: ThinkingLevel, timeoutMs = 15000) => {
    const config: Record<string, unknown> = {};
    if (thinkingLevel) {
      config.thinkingConfig = { thinkingLevel };
    }
    const response = await withTimeout(
      ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [{ text: svgInstruction }]
          }
        ],
        ...(Object.keys(config).length > 0 ? { config } : {})
      }),
      timeoutMs,
      model
    );
    const sanitized = sanitizeGeneratedSvg(response.text || '', dims);
    if (!sanitized) {
      throw new Error(`Model ${model} did not return valid SVG.`);
    }
    const encoded = Buffer.from(sanitized, 'utf8').toString('base64');
    return {
      imageDataUrl: `data:image/svg+xml;base64,${encoded}`,
      caption: `Here's what I created for "${prompt.slice(0, 90)}"!`,
      model
    };
  };

  if (isVertexExpressApiKey(apiKey)) {
    let lastVertexErr: unknown = null;
    for (const vertexModel of ['gemini-2.5-flash', 'gemini-2.5-flash-lite']) {
      try {
        return await tryModel(vertexModel, undefined, 16000);
      } catch (err) {
        lastVertexErr = err;
        if (isGeminiAuthError(err)) {
          throw mapGeminiError(err, vertexModel);
        }
      }
    }
    throw mapGeminiError(lastVertexErr, 'gemini-2.5-flash');
  }

  try {
    return await tryModel(MODEL_YUKI_FAST, ThinkingLevel.MINIMAL, 14000);
  } catch (primaryErr) {
    if (isGeminiAuthError(primaryErr)) {
      throw mapGeminiError(primaryErr, MODEL_YUKI_FAST);
    }
    try {
      return await tryModel(MODEL_YUKI_CHAT, ThinkingLevel.LOW, 16000);
    } catch (secondErr) {
      if (isGeminiAuthError(secondErr)) {
        throw mapGeminiError(secondErr, MODEL_YUKI_CHAT);
      }
      if (isGeminiModelNotFoundError(primaryErr) || isGeminiModelNotFoundError(secondErr)) {
        const discovered = await discoverExternalFallbackModels(ai, apiKey);
        for (const extModel of discovered.textModels) {
          if (extModel === MODEL_YUKI_FAST || extModel === MODEL_YUKI_CHAT) continue;
          try {
            return await tryModel(extModel, undefined, 16000);
          } catch {
            // Try next discovered model
          }
        }
      }
      throw mapGeminiError(primaryErr, MODEL_YUKI_FAST);
    }
  }
}

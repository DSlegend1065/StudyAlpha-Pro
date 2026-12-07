import express, { type Express, type Request, type Response } from 'express';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import crypto from 'node:crypto';
import {
  Behavior,
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage
} from '@google/genai';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { resolveAdminVoiceSelection } from './dualGeminiManager.ts';

const GEMINI_LIVE_VOICE_MODEL = 'gemini-4-live';
const LIVE_VOICE_WS_PATH = '/ws/live-voice';
const MAX_CONCURRENT_SESSIONS = 12;
const MAX_WS_PAYLOAD_BYTES = 256 * 1024;
const MAX_AUDIO_CHUNK_B64_CHARS = 192 * 1024;
const MAX_TEXT_TURN_CHARS = 1500;
const SESSION_IDLE_TIMEOUT_MS = 5 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 25_000;

export type LiveVoiceProfileId = 'hana' | 'yuki' | 'ananya' | 'aarav' | 'rhea';

export interface LiveVoiceOption {
  id: LiveVoiceProfileId;
  label: string;
  tone: string;
  defaultLanguage: string;
}

interface LiveVoiceInternalProfile extends LiveVoiceOption {
  prebuiltVoiceName: string;
  playbackRate: number;
  voiceStyle: 'anime' | 'natural';
  personaDirective: string;
}

const LIVE_VOICE_PROFILES: readonly LiveVoiceInternalProfile[] = [
  {
    id: 'yuki',
    label: 'Yuki (Polite & Romantic Sweet Voice)',
    tone: 'Soft, sweet, cute high-pitched polite & romantic voice in pure Hindi',
    defaultLanguage: 'Hindi',
    prebuiltVoiceName: 'ja-jp-csagent-8',
    playbackRate: 1.06,
    voiceStyle: 'anime',
    personaDirective: [
      'Your name is Yuki. You have a very cute, sweet, soft, high-pitched, airy young female voice — warm, affectionate, polite, and gently romantic.',
      'SPEECH STYLE: Speak in pure, smooth, natural everyday Hindi (with normal study terms like Physics, Lecture, Notes, Chapter, Batch, DPP). Always address the user politely and tenderly with "aap" and gentle romantic warmth, like someone who genuinely adores helping them.',
      'STRICT NO-STARTER & NO-JAPANESE-ACCENT RULE: NEVER start your sentence with any opener, filler, or exclamation word (NO "Haaai", NO "Yosh", NO "Haan ji", NO "Done", NO "Okay", NO "Ji", NO "Arre", NO "Ehh", NO "Ohayo"). Start DIRECTLY with the core Hindi phrase. NEVER add any Japanese words, Japanese particles ("desu", "ne", "yatta", "sugoi"), or Japanese accent/rising cadence at the end of sentences — finish every sentence softly and smoothly in clean Hindi (e.g. "Aarambh Physics Lectures aapke liye select kar diya hai.", "Udaan Maths Notes abhi khul gaya hai.").',
      'Keep every reply short, soft, polite, romantic, and natural (1 gentle sentence, 5 to 11 words) — never loud, rushed, robotic, or flat.'
    ].join(' ')
  },
  {
    id: 'hana',
    label: 'Hana (Cute Polite & Romantic Voice)',
    tone: 'Cute, sparkling, high-pitched polite & romantic young girl voice in pure Hindi',
    defaultLanguage: 'Hindi',
    prebuiltVoiceName: 'ja-jp-assistant-7',
    playbackRate: 1.09,
    voiceStyle: 'anime',
    personaDirective: [
      'Your name is Hana. You have a cute, bright, sweet, high-pitched youthful anime-girl vocal timbre, delivered with a gentle, polite, affectionate, and romantic tone.',
      'SPEECH STYLE: Speak in pure, natural, clear Hindi (with normal study terms like Physics, Lecture, Notes, Chapter, Batch, DPP). Always use sweet, polite, romantic phrasing with respectful warmth ("aap", "aapke liye").',
      'STRICT NO-STARTER & NO-JAPANESE-ACCENT RULE: NEVER start with any exclamation or filler word (NO "Haaai!", NO "Yosh!", NO "Haan ji!", NO "Done!", NO "Okay!", NO "Ehh!"). Begin DIRECTLY with the sentence. NEVER use Japanese words, catchphrases ("yatta", "sugoi", "desu", "ne"), or a Japanese accent at the end of sentences — end softly and naturally in pure Hindi (e.g. "Aarambh Physics Lectures aapke liye select ho gaya hai.", "Project 45 Chemistry Notes khul gaya hai.").',
      'Keep every reply concise, soft, polite, and romantic (1 sweet sentence, 5 to 11 words) — never stiff, monotone, or robotic.'
    ].join(' ')
  },
  {
    id: 'ananya',
    label: 'Ananya (Upbeat Hindi Female)',
    tone: 'Clear, lively, natural Hindi female voice',
    defaultLanguage: 'Hindi',
    prebuiltVoiceName: 'Laomedeia',
    playbackRate: 1.0,
    voiceStyle: 'natural',
    personaDirective: [
      'Your name is Ananya! Speak in a super clear, upbeat, lively, natural Indian Hindi and Hinglish voice like an energetic friend on a crystal-clear phone call.',
      'Be bright, enthusiastic, and fast — short snappy 1-line replies without any robotic or flat tone.'
    ].join(' ')
  },
  {
    id: 'aarav',
    label: 'Aarav (Upbeat Hindi Male)',
    tone: 'Crisp, energetic, friendly Hindi male voice',
    defaultLanguage: 'Hindi',
    prebuiltVoiceName: 'Puck',
    playbackRate: 1.0,
    voiceStyle: 'natural',
    personaDirective: [
      'Your name is Aarav! Speak in a crisp, upbeat, energetic, friendly young Indian male voice using natural everyday Hindi and Hinglish.',
      'Keep your delivery fast, lively, and clear — never flat, sleepy, or robotic. Reply in 1 snappy sentence.'
    ].join(' ')
  },
  {
    id: 'rhea',
    label: 'Rhea (Bright Hinglish & English)',
    tone: 'Bright, positive, fast Hinglish voice',
    defaultLanguage: 'Hinglish',
    prebuiltVoiceName: 'Autonoe',
    playbackRate: 1.0,
    voiceStyle: 'natural',
    personaDirective: [
      'Your name is Rhea! Speak in a super bright, positive, enthusiastic, crystal-clear Indian Hinglish/English voice.',
      'Be fast, lively, and expressive in 1 short upbeat sentence.'
    ].join(' ')
  }
] as const;

export const LIVE_VOICE_OPTIONS: readonly LiveVoiceOption[] = LIVE_VOICE_PROFILES.map(
  ({ id, label, tone, defaultLanguage }) => ({ id, label, tone, defaultLanguage })
);

const DEFAULT_VOICE_ID: LiveVoiceProfileId = 'yuki';

const VOICE_PROFILE_MAP = new Map<string, LiveVoiceInternalProfile>(
  LIVE_VOICE_PROFILES.map((p) => [p.id, p])
);

interface CatalogTargetContext {
  id: string;
  title: string;
  batchKey: string;
  batchLabel: string;
  allowedSubFolders: string[];
}

interface CatalogSubFolderContext {
  id: string;
  title: string;
}

export interface LiveAutoSelectionPayload {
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

interface ClientStartPayload {
  type: 'start';
  voiceName?: string;
  context?: {
    targets?: unknown;
    subFolders?: unknown;
  };
}

interface ClientAudioPayload {
  type: 'audio';
  data?: unknown;
  mimeType?: unknown;
}

interface ClientTextPayload {
  type: 'text';
  text?: unknown;
}

interface ClientControlPayload {
  type: 'audio_end' | 'stop' | 'ping';
}

type ClientMessage =
  | ClientStartPayload
  | ClientAudioPayload
  | ClientTextPayload
  | ClientControlPayload;

interface ActiveLiveSession {
  id: string;
  ws: WebSocket;
  voiceId: LiveVoiceProfileId;
  catalogContext: {
    targets: CatalogTargetContext[];
    subFolders: CatalogSubFolderContext[];
  };
  lastUserTranscript: string;
  lastAssistantTranscript: string;
  selectionSentThisTurn: boolean;
  geminiSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null;
  connecting: boolean;
  closed: boolean;
  lastActivityAt: number;
  idleTimer: NodeJS.Timeout | null;
}

function withLiveTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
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

const activeSessions = new Map<string, ActiveLiveSession>();

// Dedicated module-scope v1beta Live API client (per @google/genai Live API guidelines)
let sharedLiveAi: GoogleGenAI | null = null;
let sharedLiveAiKey = '';

function getLiveApiKey(): string {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    let cleaned = raw.replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '').trim();
    cleaned = cleaned.replace(/^(?:export\s+)?(?:GEMINI_API_KEY|GOOGLE_GEMINI_API_KEY|GOOGLE_API_KEY|API_KEY)\s*=\s*/i, '');
    cleaned = cleaned.replace(/^Bearer\s+/i, '');
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
      (cleaned.startsWith('`') && cleaned.endsWith('`'))
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    cleaned = cleaned.replace(/\s+/g, '');
    if (cleaned.length >= 16 && !/^(my_|your_|replace_|enter_|paste_|test_|placeholder|example|<)/i.test(cleaned)) {
      return cleaned;
    }
  }
  return '';
}

export function isLiveVoiceConfigured(): boolean {
  return getLiveApiKey().length > 0;
}

function getLiveGenAIClient(): GoogleGenAI {
  const apiKey = getLiveApiKey();
  if (!apiKey) {
    throw new Error('Live voice service is not configured on the server.');
  }
  if (!sharedLiveAi || sharedLiveAiKey !== apiKey) {
    sharedLiveAiKey = apiKey;
    sharedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return sharedLiveAi;
}

function resolveVoiceProfile(raw: unknown): LiveVoiceInternalProfile {
  if (typeof raw === 'string') {
    const found = VOICE_PROFILE_MAP.get(raw.trim().toLowerCase());
    if (found) return found;
  }
  return VOICE_PROFILE_MAP.get(DEFAULT_VOICE_ID)!;
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

function sanitizeCatalogContext(rawContext: ClientStartPayload['context']): {
  targets: CatalogTargetContext[];
  subFolders: CatalogSubFolderContext[];
} {
  const targets: CatalogTargetContext[] = [];
  const subFolders: CatalogSubFolderContext[] = [];

  if (rawContext && Array.isArray(rawContext.targets)) {
    for (const item of rawContext.targets.slice(0, 120)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = sanitizeString(obj.id, 80);
      const title = sanitizeString(obj.title, 100);
      const batchKey = sanitizeString(obj.batchKey, 60);
      const batchLabel = sanitizeString(obj.batchLabel, 80);
      const allowedSubFolders = Array.isArray(obj.allowedSubFolders)
        ? obj.allowedSubFolders
            .map((sf) => sanitizeString(sf, 40))
            .filter(Boolean)
            .slice(0, 20)
        : [];
      if (id && title) {
        targets.push({ id, title, batchKey, batchLabel, allowedSubFolders });
      }
    }
  }

  if (rawContext && Array.isArray(rawContext.subFolders)) {
    for (const item of rawContext.subFolders.slice(0, 40)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = sanitizeString(obj.id, 60);
      const title = sanitizeString(obj.title, 80);
      if (id && title) {
        subFolders.push({ id, title });
      }
    }
  }

  return { targets, subFolders };
}

const SELECT_ADMIN_TARGET_TOOL: FunctionDeclaration = {
  name: 'select_admin_target',
  behavior: Behavior.NON_BLOCKING,
  description:
    'Automatically selects the exact batch, subject, folder type, exclusive category, lecture/material title, or live class details in the Study Alpha pro Admin form immediately when the user mentions any batch, subject, folder, title, or live class.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      targetAction: {
        type: Type.STRING,
        description: 'Action tab: "material" (default), "live_class", or "folder".'
      },
      subjectId: {
        type: Type.STRING,
        description: 'Exact target subject id from the catalog list.'
      },
      batchKey: {
        type: Type.STRING,
        description: 'Batch key matching the chosen subject (e.g. aarambh, udaan, p45, abhay, partner).'
      },
      subFolderId: {
        type: Type.STRING,
        description: 'Exact folder id (e.g. lecture, notes, dpp, qna, test, photos, sample_papers).'
      },
      exclusiveCategory: {
        type: Type.STRING,
        description: 'Only for exclusive_content: "corn", "leaks", or empty string "".'
      },
      suggestedTitle: {
        type: Type.STRING,
        description: 'Clean title for the lecture, notes, or live class if mentioned by the user.'
      },
      liveTeacherName: {
        type: Type.STRING,
        description: 'Teacher name if scheduling a live class.'
      },
      liveScheduledTime: {
        type: Type.STRING,
        description: 'Scheduled time (e.g. "7:00 PM") if scheduling a live class.'
      },
      spokenTranscript: {
        type: Type.STRING,
        description: 'Short summary of what the user asked to select.'
      }
    },
    required: ['subjectId']
  }
};

function buildSystemInstruction(
  profile: LiveVoiceInternalProfile,
  context: {
    targets: CatalogTargetContext[];
    subFolders: CatalogSubFolderContext[];
  }
): string {
  const catalogLines = context.targets.length
    ? context.targets
        .slice(0, 75)
        .map(
          (t) =>
            `${t.id} (${t.batchLabel || t.batchKey} > ${t.title}${
              t.allowedSubFolders.length ? `; folders: ${t.allowedSubFolders.join(',')}` : ''
            })`
        )
        .join(' | ')
    : 'Aarambh, Abhay, Udaan, Project 45, and Exclusive study batches';

  const folderLines = context.subFolders.length
    ? context.subFolders.map((f) => `${f.id}=${f.title}`).join(', ')
    : 'lecture=Lectures, notes=Notes, dpp=DPP, qna=Q&A, test=Test, photos=Photos';

  return [
    profile.personaDirective,
    'HUMAN VOICE DELIVERY RULES: Respond immediately with clear, natural, warm human voice intonation — zero robotic AI cadence, zero sleepy or monotone dragging. Keep every reply concise (1 short natural sentence, 5 to 11 words max). Never read raw IDs, underscores, or symbols aloud. NEVER begin replies with unnecessary filler/opener words ("Done!", "Haaai!", "Yosh!", "Okay!", "Haan ji!") and NEVER add Japanese words or a Japanese accent at the end of sentences.',
    'INSTANT AUTO-SELECTION RULE: You have the tool "select_admin_target". The moment the user mentions ANY batch, subject, folder (lecture, notes, DPP, Q&A, test, photo, live class, exclusive), or title — IMMEDIATELY call select_admin_target with the exact matching subjectId, batchKey, subFolderId, and suggestedTitle WITHOUT asking first, and confirm warmly and directly in 1 short polite Hindi sentence starting straight with the selection (e.g. "Aarambh Physics Lectures aapke liye select kar diya hai.").',
    'If the user just greets or chats, reply warmly, politely, and briefly in 1 natural Hindi sentence without calling the tool and without any filler starting exclamation.',
    `CATALOG TARGETS: ${catalogLines}.`,
    `FOLDER IDS: ${folderLines}.`
  ].join(' ');
}

function detectBatchKeyHint(text: string): string {
  const lower = text.toLowerCase();
  if (/(udaan|उड़ान|उडान)/i.test(lower)) return 'udaan';
  if (/(abhay|अभय)/i.test(lower)) return 'abhay';
  if (/(project\s*45|p45|प्रोजेक्ट\s*45|प्रोजेक्ट\s*पैंतालीस)/i.test(lower)) return 'p45';
  if (/(aarambh|arambh|आरंभ|आरम्भ)/i.test(lower)) return 'aarambh';
  if (/(exclusive|एक्सक्लूसिव)/i.test(lower)) return 'exclusive';
  if (/(science\s*(and|&)\s*fun|साइंस\s*एंड\s*फन)/i.test(lower)) return 'scienceandfun';
  if (/(marathon|मैराथन)/i.test(lower)) return 'marathon';
  if (/(mps|एमपीएस)/i.test(lower)) return 'mps';
  return '';
}

function normalizeHindiStudyTerms(text: string): string {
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

function detectSubFolderFromText(
  rawText: string,
  allowedIds: string[],
  subFolders: CatalogSubFolderContext[]
): string | null {
  const normalized = normalizeHindiStudyTerms(rawText).trim();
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

function normalizeAndValidateSelection(
  rawArgs: Record<string, unknown>,
  context: {
    targets: CatalogTargetContext[];
    subFolders: CatalogSubFolderContext[];
  },
  fallbackTranscript: string
): LiveAutoSelectionPayload | null {
  if (context.targets.length === 0) return null;

  const rawSubjectId = sanitizeString(rawArgs.subjectId, 80).toLowerCase();
  const rawBatchKey = sanitizeString(rawArgs.batchKey, 60).toLowerCase();
  const rawSubFolderId = sanitizeString(rawArgs.subFolderId, 60).toLowerCase();
  const rawAction = sanitizeString(rawArgs.targetAction, 30).toLowerCase();
  const rawExclusive = sanitizeString(rawArgs.exclusiveCategory, 20).toLowerCase();
  const suggestedTitle = sanitizeString(rawArgs.suggestedTitle, 140);
  const liveTeacherName = sanitizeString(rawArgs.liveTeacherName, 80);
  const liveScheduledTime = sanitizeString(rawArgs.liveScheduledTime, 60);
  const transcript =
    sanitizeString(rawArgs.spokenTranscript, 240) || sanitizeString(fallbackTranscript, 240);

  const normalizedTranscript = normalizeHindiStudyTerms(transcript);
  const explicitBatchHint =
    detectBatchKeyHint(rawBatchKey) || detectBatchKeyHint(transcript) || rawBatchKey;

  const isTargetInBatch = (t: CatalogTargetContext, batchHint: string): boolean => {
    if (!batchHint) return false;
    const cleanBatch = `${t.batchKey} ${t.batchLabel}`.toLowerCase();
    return cleanBatch.includes(batchHint) || t.id.toLowerCase().startsWith(`${batchHint}_`);
  };

  // 1) Batch-first subject matching so e.g. "Udaan Physics" never picks Aarambh "physics"
  let matchedTarget: CatalogTargetContext | undefined;

  if (explicitBatchHint) {
    const batchTargets = context.targets.filter((t) => isTargetInBatch(t, explicitBatchHint));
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
        if (bestBatchScore < 4) {
          matchedTarget = undefined;
        }
      }
    }
  }

  // Fallback to exact / fuzzy match across all targets
  if (!matchedTarget && rawSubjectId) {
    matchedTarget =
      context.targets.find((t) => t.id.toLowerCase() === rawSubjectId) ||
      context.targets.find(
        (t) =>
          t.id.toLowerCase().includes(rawSubjectId) ||
          t.title.toLowerCase() === rawSubjectId ||
          `${t.batchKey} ${t.title}`.toLowerCase().includes(rawSubjectId)
      );
  }

  if (!matchedTarget && (explicitBatchHint || normalizedTranscript)) {
    const combinedQuery = `${explicitBatchHint} ${rawSubjectId} ${normalizedTranscript}`.toLowerCase();
    let bestScore = 0;
    for (const t of context.targets) {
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
    if (bestScore < 4) {
      matchedTarget = undefined;
    }
  }

  if (!matchedTarget) return null;

  // 2) Match subfolder from BOTH explicit rawSubFolderId AND spoken transcript (English/Hinglish/Hindi)
  const allowedIds =
    matchedTarget.allowedSubFolders.length > 0
      ? matchedTarget.allowedSubFolders
      : context.subFolders.map((f) => f.id);

  const fromRawSubFolder = rawSubFolderId
    ? detectSubFolderFromText(rawSubFolderId, allowedIds, context.subFolders)
    : null;
  const fromTranscript = transcript
    ? detectSubFolderFromText(transcript, allowedIds, context.subFolders)
    : null;

  let subFolderId =
    (fromTranscript && (!fromRawSubFolder || fromRawSubFolder === 'lecture')
      ? fromTranscript
      : fromRawSubFolder || fromTranscript) ||
    allowedIds[0] ||
    'lecture';

  const targetAction: LiveAutoSelectionPayload['targetAction'] =
    rawAction === 'live_class' ||
    rawAction === 'folder' ||
    /\b(live\s*class|schedule\s*live|लाइव\s*क्लास)\b/i.test(normalizedTranscript)
      ? rawAction === 'folder'
        ? 'folder'
        : 'live_class'
      : 'material';

  const exclusiveCategory: LiveAutoSelectionPayload['exclusiveCategory'] =
    matchedTarget.id === 'exclusive_content'
      ? rawExclusive === 'leaks' || /\bleak/i.test(normalizedTranscript)
        ? 'leaks'
        : rawExclusive === 'corn' || rawExclusive === 'porn' || /\b(corn|porn)\b/i.test(normalizedTranscript)
        ? 'corn'
        : ''
      : '';

  const folderLabel =
    context.subFolders.find((f) => f.id === subFolderId)?.title || subFolderId;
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
    modelsUsed: ['live-voice']
  };
}

function looksLikeAdminCommand(text: string): boolean {
  const normalized = normalizeHindiStudyTerms(text);
  return /(aarambh|udaan|abhay|project\s*45|p45|marathon|exclusive|mps|science\s*(and|&)\s*fun|physics|chem|math|bio|sst|social|english|hindi|sanskrit|it|computer|lecture|notes|pdf|dpp|acp|module|qna|q&a|test|photo|live\s*class|sample\s*paper|select|open|add|upload|folder|chapter|सेलेक्ट|खोल|ओपन|बनाओ|ऐड|अपलोड|फोल्डर|चैप्टर|लाइव)/i.test(
    normalized
  );
}

function safeSendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore broken pipe during close
  }
}

function cleanupSession(session: ActiveLiveSession, reason?: string): void {
  if (session.closed) return;
  session.closed = true;

  if (session.idleTimer) {
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
  }

  if (session.geminiSession) {
    const upstream = session.geminiSession;
    session.geminiSession = null;
    try {
      upstream.close();
    } catch {
      // ignore upstream close errors
    }
  }

  activeSessions.delete(session.id);

  if (session.ws.readyState === WebSocket.OPEN) {
    safeSendJson(session.ws, {
      type: 'closed',
      reason: reason || 'Session ended'
    });
  }
}

function resetIdleTimer(session: ActiveLiveSession): void {
  session.lastActivityAt = Date.now();
  if (session.idleTimer) {
    clearTimeout(session.idleTimer);
  }
  session.idleTimer = setTimeout(() => {
    if (!session.closed) {
      safeSendJson(session.ws, {
        type: 'error',
        code: 'SESSION_IDLE_TIMEOUT',
        message: 'Live voice session timed out due to inactivity.'
      });
      cleanupSession(session, 'Idle timeout');
      try {
        session.ws.close(1000, 'Idle timeout');
      } catch {
        // ignore
      }
    }
  }, SESSION_IDLE_TIMEOUT_MS);
}

async function runFallbackAutoSelectionIfNeeded(
  session: ActiveLiveSession,
  spokenText: string
): Promise<void> {
  if (
    session.closed ||
    session.selectionSentThisTurn ||
    !spokenText.trim() ||
    !looksLikeAdminCommand(spokenText) ||
    session.catalogContext.targets.length === 0
  ) {
    return;
  }
  try {
    const resolved = await resolveAdminVoiceSelection({
      textCommand: spokenText,
      targets: session.catalogContext.targets,
      subFolders: session.catalogContext.subFolders
    });
    if (!session.closed && !session.selectionSentThisTurn && resolved?.subjectId) {
      session.selectionSentThisTurn = true;
      safeSendJson(session.ws, {
        type: 'selection',
        selection: resolved
      });
    }
  } catch {
    // ignore silent fallback failure
  }
}

function handleGeminiServerMessage(session: ActiveLiveSession, message: LiveServerMessage): void {
  if (session.closed) return;
  resetIdleTimer(session);

  // 1) Handle real-time native Gemini Live function calls -> auto-select in Admin form immediately!
  const toolCalls = message.toolCall?.functionCalls;
  if (Array.isArray(toolCalls) && toolCalls.length > 0 && session.geminiSession) {
    const responses: Array<{
      id?: string;
      name?: string;
      response: Record<string, unknown>;
    }> = [];

    for (const call of toolCalls) {
      if (call.name === 'select_admin_target') {
        const argsObj =
          call.args && typeof call.args === 'object' ? (call.args as Record<string, unknown>) : {};
        const validated = normalizeAndValidateSelection(
          argsObj,
          session.catalogContext,
          session.lastUserTranscript
        );
        if (validated) {
          session.selectionSentThisTurn = true;
          safeSendJson(session.ws, {
            type: 'selection',
            selection: validated
          });
          responses.push({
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
          responses.push({
            id: call.id,
            name: call.name,
            response: {
              ok: false,
              message: 'Could not match that batch or subject in the catalog.'
            }
          });
        }
      } else {
        responses.push({
          id: call.id,
          name: call.name,
          response: { ok: false, message: 'Unknown tool' }
        });
      }
    }

    try {
      session.geminiSession.sendToolResponse({
        functionResponses: responses
      });
    } catch {
      // ignore if session closed mid-turn
    }
  }

  const serverContent = message.serverContent;
  if (!serverContent) return;

  if (serverContent.interrupted) {
    safeSendJson(session.ws, { type: 'interrupted' });
  }

  if (serverContent.inputTranscription?.text) {
    const chunkText = serverContent.inputTranscription.text;
    const finished = Boolean(serverContent.inputTranscription.finished);
    session.lastUserTranscript = finished
      ? chunkText.trim() || session.lastUserTranscript
      : `${session.lastUserTranscript}${chunkText}`.trimStart();

    safeSendJson(session.ws, {
      type: 'input_transcript',
      text: chunkText,
      finished
    });
  }

  if (serverContent.outputTranscription?.text) {
    const outText = serverContent.outputTranscription.text;
    const outFinished = Boolean(serverContent.outputTranscription.finished);
    session.lastAssistantTranscript = outFinished
      ? outText.trim() || session.lastAssistantTranscript
      : `${session.lastAssistantTranscript}${outText}`.trimStart();

    safeSendJson(session.ws, {
      type: 'output_transcript',
      text: outText,
      finished: outFinished
    });
  }

  const parts = serverContent.modelTurn?.parts;
  if (Array.isArray(parts)) {
    for (const part of parts) {
      if (part.inlineData?.data) {
        safeSendJson(session.ws, {
          type: 'audio',
          data: part.inlineData.data,
          mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000'
        });
      }
    }
  }

  if (serverContent.turnComplete) {
    const turnTranscript = session.lastUserTranscript.trim();
    const assistantTranscript = session.lastAssistantTranscript.trim();
    const combinedForFallback = [turnTranscript, assistantTranscript].filter(Boolean).join(' | ');
    const shouldFallback = !session.selectionSentThisTurn && Boolean(combinedForFallback);
    session.lastUserTranscript = '';
    session.lastAssistantTranscript = '';
    session.selectionSentThisTurn = false;
    if (shouldFallback) {
      void runFallbackAutoSelectionIfNeeded(session, combinedForFallback);
    }
    safeSendJson(session.ws, { type: 'turn_complete' });
  }
}

async function startGeminiLiveSession(
  session: ActiveLiveSession,
  payload: ClientStartPayload
): Promise<void> {
  if (session.closed || session.connecting) return;

  if (!isLiveVoiceConfigured()) {
    safeSendJson(session.ws, {
      type: 'error',
      code: 'VOICE_NOT_CONFIGURED',
      message: 'Live voice backend is not configured yet on this server.'
    });
    return;
  }

  if (session.geminiSession) {
    try {
      session.geminiSession.close();
    } catch {
      // ignore
    }
    session.geminiSession = null;
  }

  session.connecting = true;
  const profile = resolveVoiceProfile(payload.voiceName);
  session.voiceId = profile.id;
  session.catalogContext = sanitizeCatalogContext(payload.context);
  session.lastUserTranscript = '';
  session.lastAssistantTranscript = '';
  session.selectionSentThisTurn = false;

  const systemInstruction = buildSystemInstruction(profile, session.catalogContext);

  try {
    const ai = getLiveGenAIClient();
    const liveSession = await ai.live.connect({
      model: GEMINI_LIVE_VOICE_MODEL,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: profile.prebuiltVoiceName
            }
          }
        },
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL
        },
        realtimeInputConfig: {
          automaticActivityDetection: {
            disabled: false,
            startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
            endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
            prefixPaddingMs: 60,
            silenceDurationMs: 180
          }
        },
        tools: [{ functionDeclarations: [SELECT_ADMIN_TARGET_TOOL] }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction
      },
      callbacks: {
        onopen: () => {
          if (session.closed) return;
          resetIdleTimer(session);
        },
        onmessage: (msg: LiveServerMessage) => {
          handleGeminiServerMessage(session, msg);
        },
        onerror: (err: unknown) => {
          if (session.closed) return;
          console.error(
            '[live-voice] upstream error:',
            err instanceof Error ? err.message : String(err)
          );
          safeSendJson(session.ws, {
            type: 'error',
            code: 'UPSTREAM_VOICE_ERROR',
            message: 'Live voice connection encountered an interruption. Please reconnect.'
          });
        },
        onclose: () => {
          if (!session.closed) {
            cleanupSession(session, 'Voice session closed');
          }
        }
      }
    });

    if (session.closed) {
      try {
        liveSession.close();
      } catch {
        // ignore
      }
      return;
    }

    session.geminiSession = liveSession;
    session.connecting = false;
    resetIdleTimer(session);

    safeSendJson(session.ws, {
      type: 'ready',
      sessionId: session.id,
      voiceName: profile.id,
      voiceLabel: profile.label,
      playbackRate: profile.playbackRate,
      voiceStyle: profile.voiceStyle,
      inputSampleRate: 16000,
      outputSampleRate: 24000
    });
  } catch (err) {
    session.connecting = false;
    console.error(
      '[live-voice] connect failure:',
      err instanceof Error ? err.message : String(err)
    );
    safeSendJson(session.ws, {
      type: 'error',
      code: 'VOICE_CONNECT_FAILED',
      message: 'Could not start a live voice session right now. Please try again.'
    });
  }
}

function setVoiceCorsHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function getTtsStyleForProfile(profile: LiveVoiceInternalProfile): string {
  if (profile.id === 'yuki') {
    return 'Very soft, sweet, cute, high-pitched, airy young female voice speaking smooth, gentle, polite, and warmly romantic pure Hindi without any exclamation opener or foreign accent.';
  }
  if (profile.id === 'hana') {
    return 'Cute, bright, sweet, high-pitched youthful female voice speaking gentle, polite, affectionate, romantic pure Hindi smoothly without any filler starter or Japanese accent.';
  }
  return profile.tone;
}

export function registerLiveVoiceRoutes(app: Express): void {
  app.options(
    ['/api/ai/live-voice/status', '/api/ai/live-voices', '/api/ai/live-voice/turn'],
    (_req: Request, res: Response) => {
      setVoiceCorsHeaders(res);
      res.status(204).end();
    }
  );

  app.get('/api/ai/live-voice/status', (_req: Request, res: Response) => {
    setVoiceCorsHeaders(res);
    res.json({
      ok: true,
      configured: isLiveVoiceConfigured(),
      transport: 'ws',
      httpTurnPath: '/api/ai/live-voice/turn',
      activeSessions: activeSessions.size,
      maxSessions: MAX_CONCURRENT_SESSIONS,
      wsPath: LIVE_VOICE_WS_PATH,
      defaultVoice: DEFAULT_VOICE_ID,
      voices: LIVE_VOICE_OPTIONS
    });
  });

  app.get('/api/ai/live-voices', (_req: Request, res: Response) => {
    setVoiceCorsHeaders(res);
    res.json({
      ok: true,
      defaultVoice: DEFAULT_VOICE_ID,
      voices: LIVE_VOICE_OPTIONS
    });
  });

  app.post(
    '/api/ai/live-voice/turn',
    express.json({ limit: '4mb' }),
    async (req: Request, res: Response) => {
      setVoiceCorsHeaders(res);
      try {
        if (!isLiveVoiceConfigured()) {
          res.status(503).json({
            ok: false,
            error: 'GEMINI_KEY_MISSING',
            message: 'GEMINI_API_KEY is not configured on the server.'
          });
          return;
        }

        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
        const profile = resolveVoiceProfile(typeof body.voiceName === 'string' ? body.voiceName : undefined);
        const catalogContext = sanitizeCatalogContext(
          body.context && typeof body.context === 'object'
            ? (body.context as { targets?: unknown; subFolders?: unknown })
            : undefined
        );

        let userTranscript = sanitizeString(body.text, 600);
        const ai = getLiveGenAIClient();

        if (!userTranscript && typeof body.audioBase64 === 'string' && body.audioBase64.trim()) {
          const mimeType = sanitizeString(body.mimeType, 60) || 'audio/wav';
          try {
            const txResp = await withLiveTimeout(
              ai.models.generateContent({
                model: 'gemini-3.5-transcribe',
                contents: {
                  parts: [
                    { inlineData: { mimeType, data: body.audioBase64.trim() } },
                    {
                      text: 'Transcribe the user speech accurately in Hindi, Hinglish, or English. If there is only silence or background noise with no speech, return an empty string.'
                    }
                  ]
                }
              }),
              10_000,
              'live-voice-transcribe'
            );
            userTranscript = (txResp.text || '').replace(/^["']|["']$/g, '').trim();
          } catch (err: unknown) {
            res.status(502).json({
              ok: false,
              error: 'TRANSCRIBE_FAILED',
              message: err instanceof Error ? err.message : 'Could not transcribe voice audio.'
            });
            return;
          }
        }

        if (!userTranscript || /^(\[silence\]|\(silence\)|silence|none|\.+)$/i.test(userTranscript)) {
          res.json({
            ok: true,
            empty: true,
            inputTranscript: '',
            outputTranscript: '',
            playbackRate: profile.playbackRate
          });
          return;
        }

        const catalogLines = catalogContext.targets
          .slice(0, 60)
          .map(
            (t) =>
              `- subjectId="${t.id}" | title="${t.title}" | batchKey="${t.batchKey}" (${t.batchLabel}) | folders=[${t.allowedSubFolders.join(',')}]`
          )
          .join('\n');

        const systemInstruction = [
          profile.personaDirective,
          'You are also the hands-free Study Alpha pro Admin Portal assistant.',
          'Analyze the user message (English, Hinglish, or Hindi Devanagari) and return JSON: set shouldSelect=true if the user asks to select/open/add/upload/schedule any batch, subject, folder, material, or live class; otherwise shouldSelect=false.',
          'CRITICAL FOLDER SELECTION RULE: When shouldSelect=true, ALWAYS populate batchKey, subjectId, AND subFolderId using the exact IDs from ADMIN CATALOG below (for example: "notes" for Notes/PDF/नोट्स, "lecture" for Lectures/Video/लेक्चर, "dpp" for DPP/डीपीपी, "qna" for Q&A, "test" for Test, "photos" for Photos). Never default subFolderId to "lecture" if the user asked for notes, DPP, test, or another folder.',
          'ALWAYS write replyText following your exact voice persona rules above (1 short natural sentence, 5 to 11 words, NO starter/filler words, NO Japanese ending particles or accent).',
          catalogLines ? `ADMIN CATALOG:\n${catalogLines}` : ''
        ]
          .filter(Boolean)
          .join('\n');

        const turnSchema = {
          type: Type.OBJECT,
          properties: {
            shouldSelect: { type: Type.BOOLEAN },
            targetAction: { type: Type.STRING, enum: ['material', 'live_class', 'folder'] },
            batchKey: { type: Type.STRING },
            subjectId: { type: Type.STRING },
            subFolderId: { type: Type.STRING },
            exclusiveCategory: { type: Type.STRING, enum: ['corn', 'leaks', 'none'] },
            suggestedTitle: { type: Type.STRING },
            liveTeacherName: { type: Type.STRING },
            liveScheduledTime: { type: Type.STRING },
            summary: { type: Type.STRING },
            confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
            replyText: { type: Type.STRING }
          },
          required: ['shouldSelect', 'targetAction', 'batchKey', 'subjectId', 'subFolderId', 'replyText']
        };

        let parsedTurn: Record<string, unknown> = {};
        try {
          const turnResp = await withLiveTimeout(
            ai.models.generateContent({
              model: 'gemini-3.1-flash-lite',
              contents: userTranscript,
              config: {
                systemInstruction,
                responseMimeType: 'application/json',
                responseSchema: turnSchema,
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }
              }
            }),
            9_000,
            'live-voice-turn-primary'
          );
          parsedTurn = JSON.parse((turnResp.text || '{}').trim()) as Record<string, unknown>;
        } catch {
          try {
            const fallbackResp = await withLiveTimeout(
              ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: userTranscript,
                config: {
                  systemInstruction,
                  responseMimeType: 'application/json',
                  responseSchema: turnSchema,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
                }
              }),
              10_000,
              'live-voice-turn-fallback'
            );
            parsedTurn = JSON.parse((fallbackResp.text || '{}').trim()) as Record<string, unknown>;
          } catch (err: unknown) {
            // Even if both turn models transiently fail, still try deterministic/backup selection for admin commands
            if (catalogContext.targets.length > 0 && looksLikeAdminCommand(userTranscript)) {
              const directSelection = normalizeAndValidateSelection({}, catalogContext, userTranscript);
              if (directSelection) {
                res.json({
                  ok: true,
                  empty: false,
                  inputTranscript: userTranscript,
                  outputTranscript: `${directSelection.summary.replace(/^Auto-selected:\s*/i, '')} aapke liye select kar diya hai.`,
                  selection: directSelection,
                  audioWavBase64: '',
                  audioMimeType: 'audio/wav',
                  playbackRate: profile.playbackRate
                });
                return;
              }
            }
            res.status(502).json({
              ok: false,
              error: 'VOICE_TURN_FAILED',
              message: err instanceof Error ? err.message : 'Could not process voice turn.'
            });
            return;
          }
        }

        let selection: LiveAutoSelectionPayload | null = null;
        if (catalogContext.targets.length > 0) {
          if (parsedTurn.shouldSelect || looksLikeAdminCommand(userTranscript)) {
            selection = normalizeAndValidateSelection(parsedTurn, catalogContext, userTranscript);
          }
          if (!selection && (parsedTurn.shouldSelect || looksLikeAdminCommand(userTranscript))) {
            try {
              const backup = await withLiveTimeout(
                resolveAdminVoiceSelection({
                  textCommand: userTranscript,
                  targets: catalogContext.targets,
                  subFolders: catalogContext.subFolders
                }),
                6_000,
                'live-voice-backup-select'
              );
              if (backup?.subjectId) {
                selection = backup;
              }
            } catch {
              // keep null if backup fails
            }
          }
        }

        let replyText = sanitizeString(parsedTurn.replyText, 240);
        if (!replyText) {
          replyText = selection
            ? `${selection.summary.replace(/^Auto-selected:\s*/i, '')} aapke liye select kar diya hai.`
            : 'Aap bataiye, aapke liye kya open kar doon?';
        }

        let audioWavBase64 = '';
        let audioMimeType = 'audio/wav';
        try {
          const ttsResp = await withLiveTimeout(
            ai.models.generateContent({
              model: 'gemini-3.8-flash-lite-tts',
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: replyText,
                      speechMetadata: {
                        style: getTtsStyleForProfile(profile)
                      }
                    }
                  ]
                }
              ],
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: profile.prebuiltVoiceName
                    }
                  }
                }
              }
            }),
            8_000,
            'live-voice-tts'
          );
          const inlineData = ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData;
          if (inlineData?.data) {
            audioWavBase64 = inlineData.data;
            audioMimeType = inlineData.mimeType || 'audio/wav';
          }
        } catch {
          // Return transcript & selection cleanly even if TTS transiently fails
        }

        res.json({
          ok: true,
          empty: false,
          inputTranscript: userTranscript,
          outputTranscript: replyText,
          selection,
          audioWavBase64,
          audioMimeType,
          playbackRate: profile.playbackRate
        });
      } catch (err: unknown) {
        if (!res.headersSent) {
          res.status(500).json({
            ok: false,
            error: 'VOICE_TURN_INTERNAL_ERROR',
            message: err instanceof Error ? err.message : 'Unexpected voice turn failure.'
          });
        }
      }
    }
  );
}

export function attachLiveVoiceWebSocketServer(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES
  });

  const aliveSockets = new WeakMap<WebSocket, boolean>();

  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (aliveSockets.get(client) === false) {
        try {
          client.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      aliveSockets.set(client, false);
      try {
        client.ping();
      } catch {
        // ignore
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  httpServer.on('upgrade', (request: IncomingMessage, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(request.url || '/', 'http://localhost').pathname;
    } catch {
      return;
    }

    if (pathname !== LIVE_VOICE_WS_PATH) {
      return;
    }

    if (activeSessions.size >= MAX_CONCURRENT_SESSIONS) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    aliveSockets.set(ws, true);
    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });

    const session: ActiveLiveSession = {
      id: crypto.randomUUID(),
      ws,
      voiceId: DEFAULT_VOICE_ID,
      catalogContext: { targets: [], subFolders: [] },
      lastUserTranscript: '',
      lastAssistantTranscript: '',
      selectionSentThisTurn: false,
      geminiSession: null,
      connecting: false,
      closed: false,
      lastActivityAt: Date.now(),
      idleTimer: null
    };

    activeSessions.set(session.id, session);
    resetIdleTimer(session);

    safeSendJson(ws, {
      type: 'connected',
      sessionId: session.id,
      configured: isLiveVoiceConfigured(),
      defaultVoice: DEFAULT_VOICE_ID,
      voices: LIVE_VOICE_OPTIONS
    });

    ws.on('message', (raw: RawData) => {
      if (session.closed) return;
      resetIdleTimer(session);

      let parsed: ClientMessage;
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        parsed = JSON.parse(text) as ClientMessage;
      } catch {
        safeSendJson(ws, {
          type: 'error',
          code: 'INVALID_JSON',
          message: 'Invalid message payload.'
        });
        return;
      }

      if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
        return;
      }

      if (parsed.type === 'ping') {
        safeSendJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (parsed.type === 'start') {
        void startGeminiLiveSession(session, parsed as ClientStartPayload);
        return;
      }

      if (parsed.type === 'stop') {
        cleanupSession(session, 'Stopped by user');
        try {
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close(1000, 'Stopped by user');
          }
        } catch {
          // ignore
        }
        return;
      }

      if (!session.geminiSession) {
        if (parsed.type === 'text') {
          safeSendJson(ws, {
            type: 'error',
            code: 'SESSION_NOT_READY',
            message: 'Voice session is still connecting. Please wait a moment.'
          });
        }
        return;
      }

      if (parsed.type === 'audio') {
        const audioPayload = parsed as ClientAudioPayload;
        if (
          typeof audioPayload.data !== 'string' ||
          audioPayload.data.length === 0 ||
          audioPayload.data.length > MAX_AUDIO_CHUNK_B64_CHARS
        ) {
          return;
        }
        const mimeType =
          typeof audioPayload.mimeType === 'string' &&
          /^audio\/pcm;rate=\d{4,5}$/i.test(audioPayload.mimeType.trim())
            ? audioPayload.mimeType.trim()
            : 'audio/pcm;rate=16000';
        try {
          session.geminiSession.sendRealtimeInput({
            audio: {
              data: audioPayload.data,
              mimeType
            }
          });
        } catch {
          // ignore send errors on closing upstream
        }
        return;
      }

      if (parsed.type === 'audio_end') {
        try {
          session.geminiSession.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // ignore
        }
        return;
      }

      if (parsed.type === 'text') {
        const textPayload = parsed as ClientTextPayload;
        const cleanText = sanitizeString(textPayload.text, MAX_TEXT_TURN_CHARS);
        if (!cleanText) return;
        session.lastUserTranscript = cleanText;
        session.lastAssistantTranscript = '';
        session.selectionSentThisTurn = false;
        try {
          session.geminiSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: cleanText }] }],
            turnComplete: true
          });
        } catch {
          safeSendJson(ws, {
            type: 'error',
            code: 'SEND_TEXT_FAILED',
            message: 'Could not deliver message to live voice session.'
          });
        }
      }
    });

    ws.on('close', () => {
      cleanupSession(session, 'Client disconnected');
    });

    ws.on('error', () => {
      cleanupSession(session, 'Socket error');
    });
  });

  return wss;
}

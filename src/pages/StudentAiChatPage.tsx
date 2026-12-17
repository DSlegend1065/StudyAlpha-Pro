import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUp,
  AudioLines,
  Check,
  Copy,
  Download,
  FileText,
  Film,
  ImagePlus,
  Loader2,
  Menu,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  SlidersHorizontal,
  Square,
  SquarePen,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
import { buildYukiStudyAlphaProCatalog } from '../utils/yukiAppContextBuilder';
import { fetchApiWithFallback } from '../utils/liveVoiceClient';
import { YukiLiveAvatar, type YukiAvatarState, type YukiEmotion } from '../components/YukiLiveAvatar';
import { YukiLiveBlurBackdrop } from '../components/YukiLiveBlurBackdrop';
import { YukiBottomVoiceWave } from '../components/YukiBottomVoiceWave';
import { YukiEntryIntro } from '../components/YukiEntryIntro';
import {
  appendYukiChatMessage,
  createYukiChatId,
  createYukiMessageId,
  deleteYukiChatAndMessages,
  ensureYukiChatSession,
  fetchUserOwnYukiChatsPage,
  fetchYukiChatMessagesPage,
  purgeLegacyLocalAiChats,
  type FirestorePageCursor,
  type YukiChatMode,
  type YukiChatRecord
} from '../services/yukiChatService';

type ReasoningDepth = 'fast' | 'deep';
type LanguagePref = 'auto' | 'hinglish' | 'english' | 'hindi';

interface YukiAttachment {
  dataUrl: string;
  mimeType: string;
  name: string;
  kind: 'image' | 'pdf' | 'video';
  sizeBytes: number;
}

interface LocalYukiMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  emotion?: YukiEmotion;
  imagePreview?: string;
  attachment?: YukiAttachment;
  generatedImageUrl?: string;
  generatedImagePrompt?: string;
  createdAt: number;
  isError?: boolean;
}

const YUKI_LOCAL_UID_KEY = 'study_alpha_yuki_device_uid_v1';
const YUKI_USER_NAME_KEY = 'study_alpha_yuki_user_name_v1';
const YUKI_LIVE_TEMPORARILY_DISABLED = true;

function readStoredYukiUserName(): string {
  try {
    return (localStorage.getItem(YUKI_USER_NAME_KEY) || '').trim().slice(0, 40);
  } catch {
    return '';
  }
}

function saveStoredYukiUserName(name: string): void {
  const clean = name.trim().slice(0, 40);
  if (!clean) return;
  try {
    localStorage.setItem(YUKI_USER_NAME_KEY, clean);
  } catch {
    // ignore storage errors
  }
}

function extractUserNameFromReply(raw: string): string | null {
  const cleaned = raw.trim().replace(/[.!?]+$/g, '').trim();
  if (!cleaned || cleaned.length > 60) return null;
  // Don't mistake a study question or app query for a person's name
  if (/[?=+\/*]|^(what|where|how|why|when|who|explain|solve|tell|show|find|create|generate|draw|make|open|can you)\b/i.test(cleaned)) {
    return null;
  }

  const patterns = [
    /^(?:hi|hello|hey|hii|heyy)?[,\s]*(?:my name is|i am|i'm|im|call me|it's|its|this is|you can call me)\s+([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F\s'-]{0,28})$/i,
    /^(?:mera naam|mera name|mai|main)\s+([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F\s'-]{0,26}?)(?:\s+(?:hai|hu|hoon))?$/i
  ];

  for (const pat of patterns) {
    const m = cleaned.match(pat);
    if (m?.[1]) {
      const candidate = m[1].trim().replace(/\s+/g, ' ');
      if (candidate.length >= 2 && candidate.split(' ').length <= 3) {
        return candidate.charAt(0).toUpperCase() + candidate.slice(1);
      }
    }
  }

  // Plain 1-to-2-word name reply like "Aarav" or "Kabita Naik"
  if (/^[A-Za-z\u0900-\u097F]{2,20}(?:\s+[A-Za-z\u0900-\u097F]{2,20})?$/.test(cleaned)) {
    const blockedWords = new Set(['hi', 'hello', 'hey', 'hii', 'ok', 'okay', 'yes', 'no', 'skip', 'thanks', 'thank', 'yuki', 'ruhi', 'ruuhhhiii', 'ruuhhhhiiii', 'help', 'start', 'live']);
    if (!blockedWords.has(cleaned.toLowerCase())) {
      return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    }
  }
  return null;
}

function formatFileSizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getOrCreateYukiUserId(authUid?: string | null): string {
  if (authUid && /^[a-zA-Z0-9_-]{4,128}$/.test(authUid)) return authUid;
  try {
    const existing = localStorage.getItem(YUKI_LOCAL_UID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) return existing;
    const generated = `yuki_user_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(YUKI_LOCAL_UID_KEY, generated);
    return generated;
  } catch {
    return `yuki_user_${Date.now().toString(36)}`;
  }
}

const SUBJECT_OPTIONS = [
  'All Subjects',
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Social Science',
  'English',
  'Hindi',
  'Computer / IT'
];

const MODE_OPTIONS: { id: YukiChatMode; label: string }[] = [
  { id: 'solve', label: 'Smart Companion' },
  { id: 'casual', label: 'Casual Chat' },
  { id: 'simple', label: 'Explain Simply' },
  { id: 'board_exam', label: 'Board Exam' },
  { id: 'quiz', label: 'Quiz Me' }
];

const LANGUAGE_OPTIONS: { id: LanguagePref; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'english', label: 'English' },
  { id: 'hindi', label: 'Hindi' }
];

const EMOTION_BADGE_META: Record<YukiEmotion, { label: string; cls: string }> = {
  calm: { label: 'Live with Ruuhhhhiiii', cls: 'bg-white text-slate-700 border-slate-200' },
  romantic: { label: 'Romantic', cls: 'bg-rose-50 text-rose-600 border-rose-200' },
  happy: { label: 'Smiling', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  sad: { label: 'Caring', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  angry: { label: 'Feisty', cls: 'bg-orange-50 text-orange-700 border-orange-200' }
};

/**
 * Instant client-side tone pre-detector so Yuki reacts immediately to the user's message
 * while the model's exact [MOOD:...] tag streams in.
 */
function detectImmediateUserEmotion(text: string): YukiEmotion | null {
  const t = text.toLowerCase();
  if (
    /\b(love you|i love|miss you|cute|beautiful|pretty|sweetheart|darling|crush|date me|marry|jaan|pyaar|pyar|romantic|heart|hug|kiss|handsome|gorgeous|my favorite|adore)\b|❤️|💕|💖|🥰|😍|😘/.test(
      t
    )
  ) {
    return 'romantic';
  }
  if (
    /\b(angry|mad|hate|annoying|stupid|shut up|idiot|irritating|frustrated|furious|ugh|gussa|pagal|bakwas|worst)\b|😡|🤬|😤/.test(
      t
    )
  ) {
    return 'angry';
  }
  if (
    /\b(sad|cry|crying|depressed|lonely|tired|stressed|failed|fail|hurt|upset|heartbroken|scared|anxious|dukhi|udaas|ro raha|ro rahi|sorry)\b|😢|😭|😔|💔/.test(
      t
    )
  ) {
    return 'sad';
  }
  if (
    /\b(haha|hehe|lol|yay|awesome|amazing|passed|won|happy|excited|great news|party|funny|khush|mast|super)\b|😄|😁|🥳|🎉|😂/.test(
      t
    )
  ) {
    return 'happy';
  }
  return null;
}

/**
 * Parses leading [MOOD:romantic|happy|sad|angry|calm] tag from streamed text
 * and returns clean visible text (hiding partial prefix like "[MOOD:rom" while streaming).
 */
function parseMoodAndCleanText(raw: string): { emotion: YukiEmotion | null; cleanText: string } {
  const fullMatch = raw.match(/^\s*\[MOOD:(romantic|happy|sad|angry|calm)\]\s*/i);
  if (fullMatch) {
    const mood = fullMatch[1].toLowerCase() as YukiEmotion;
    return {
      emotion: mood,
      cleanText: raw.slice(fullMatch[0].length)
    };
  }
  // If we are mid-tag on the first chunk (e.g., "[" or "[MOOD:ro"), hold display cleanly
  if (/^\s*\[(?:M(?:O(?:O(?:D(?::[a-z]*)?)?)?)?)?$/i.test(raw)) {
    return { emotion: null, cleanText: '' };
  }
  return {
    emotion: null,
    cleanText: raw.replace(/\[MOOD:[a-z]+\]\s*/gi, '')
  };
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-blue-700 font-mono text-[0.88em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function YukiTypingDots({
  size = 'md',
  tone = 'slate'
}: {
  size?: 'xs' | 'md';
  tone?: 'slate' | 'emerald' | 'indigo';
}) {
  const dotClass =
    size === 'xs'
      ? 'w-1 h-1 rounded-full'
      : 'w-2 h-2 rounded-full';
  const toneClass =
    tone === 'emerald'
      ? 'bg-emerald-600'
      : tone === 'indigo'
      ? 'bg-indigo-500'
      : 'bg-slate-400';
  const gapClass = size === 'xs' ? 'gap-[3px]' : 'gap-1.5';
  const peakY = size === 'xs' ? -2.5 : -4.5;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center ${gapClass} ${size === 'md' ? 'h-5 px-0.5' : 'h-3'}`}
    >
      {[0, 1, 2].map((idx) => (
        <motion.span
          key={idx}
          animate={{
            y: [0, peakY, 0],
            opacity: [0.42, 1, 0.42],
            scale: [0.9, 1.14, 0.9]
          }}
          transition={{
            duration: 0.88,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: idx * 0.15
          }}
          className={`${dotClass} ${toneClass} block will-change-transform`}
        />
      ))}
    </span>
  );
}

function FormattedYukiText({ text }: { text: string }) {
  const blocks = useMemo(() => text.split(/(```[\s\S]*?```)/g), [text]);
  return (
    <div className="space-y-2.5 text-[15px] leading-[1.68] text-slate-800">
      {blocks.map((block, bIdx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
          return (
            <pre
              key={bIdx}
              className="overflow-x-auto rounded-2xl bg-slate-900 border border-slate-800 p-3.5 text-xs font-mono text-sky-100 leading-relaxed"
            >
              <code>{inner.trim()}</code>
            </pre>
          );
        }
        const lines = block.split('\n');
        return (
          <div key={bIdx} className="space-y-1.5">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lIdx} className="h-1" />;
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lIdx} className="text-sm font-semibold text-blue-700 pt-1">
                    {renderInlineFormatting(trimmed.slice(4))}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={lIdx} className="text-base font-semibold text-slate-900 pt-1.5">
                    {renderInlineFormatting(trimmed.slice(3))}
                  </h3>
                );
              }
              if (/^[-*•]\s+/.test(trimmed)) {
                return (
                  <div key={lIdx} className="flex items-start gap-2.5 pl-1">
                    <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                    <span className="flex-1">
                      {renderInlineFormatting(trimmed.replace(/^[-*•]\s+/, ''))}
                    </span>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const match = trimmed.match(/^(\d+\.)\s+(.*)$/);
                if (match) {
                  return (
                    <div key={lIdx} className="flex items-start gap-2 pl-0.5">
                      <span className="font-semibold text-blue-700 shrink-0">{match[1]}</span>
                      <span className="flex-1">{renderInlineFormatting(match[2])}</span>
                    </div>
                  );
                }
              }
              return <p key={lIdx}>{renderInlineFormatting(trimmed)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg'
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // continue
    }
  }
  return '';
}

function blobToBase64DataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

function detectImageIntent(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\/(?:image|img|draw|paint)\s+/i.test(trimmed)) {
    return trimmed.replace(/^\/(?:image|img|draw|paint)\s+/i, '').trim();
  }
  const naturalMatch = trimmed.match(
    /^(?:please\s+)?(?:generate|create|make|draw|paint|sketch|design)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|illustration|art|artwork|wallpaper|drawing|poster)\s+(?:of\s+)?(.+)$/i
  );
  if (naturalMatch && naturalMatch[1]?.trim().length >= 2) {
    return naturalMatch[1].trim();
  }
  return null;
}

async function downloadArtworkAsPng(svgDataUrl: string, title = 'yuki-artwork'): Promise<void> {
  const safeName =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 42) || 'yuki-artwork';

  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('load failed'));
      img.src = svgDataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 1024;
    canvas.height = img.naturalHeight || 1024;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${safeName}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
  } catch {
    // Fallback to direct SVG download
  }
  const a = document.createElement('a');
  a.href = svgDataUrl;
  a.download = `${safeName}.svg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

type BrowserSpeechRecognitionCtor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getBrowserSpeechRecognitionCtor(): BrowserSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: BrowserSpeechRecognitionCtor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

async function acquireCleanMicStream(): Promise<MediaStream> {
  const md = navigator.mediaDevices;
  const attempts: MediaStreamConstraints[] = [
    { audio: true },
    {
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      }
    }
  ];

  let lastErr: unknown = null;

  for (let i = 0; i < attempts.length; i++) {
    try {
      return await md.getUserMedia(attempts[i]);
    } catch (err) {
      lastErr = err;
      const name = (err as DOMException)?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'NotFoundError') {
        throw err;
      }
      await waitMs(260);
    }
  }

  if (typeof md.enumerateDevices === 'function') {
    try {
      const devices = await md.enumerateDevices();
      const audioInputs = devices.filter((d) => d.kind === 'audioinput' && d.deviceId);
      const ordered = [
        ...audioInputs.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications'),
        ...audioInputs.filter((d) => d.deviceId === 'default' || d.deviceId === 'communications')
      ];
      for (const dev of ordered.slice(0, 4)) {
        try {
          return await md.getUserMedia({ audio: { deviceId: { exact: dev.deviceId } } });
        } catch (err) {
          lastErr = err;
          await waitMs(150);
        }
      }
    } catch {
      // Ignore enumerateDevices errors
    }
  }

  throw lastErr || new Error('Could not access microphone.');
}

interface StudentAiChatPageProps {
  onExitAiMode?: () => void;
}

export const StudentAiChatPage: React.FC<StudentAiChatPageProps> = ({ onExitAiMode }) => {
  const { authUser, showToast, subjects, subFolders, studyMaterials, customFolders } = useStudy();

  // Private per-user chats (cursor-paginated)
  const [userChats, setUserChats] = useState<YukiChatRecord[]>([]);
  const [chatsCursor, setChatsCursor] = useState<FirestorePageCursor>(null);
  const [hasMoreChats, setHasMoreChats] = useState(false);
  const [loadingMoreChats, setLoadingMoreChats] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<LocalYukiMessage[]>([]);
  const [messagesCursor, setMessagesCursor] = useState<FirestorePageCursor>(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingMoreMessages, setLoadingMoreMessages] = useState(false);
  const skipNextAutoScrollRef = useRef(false);

  // Composer & preferences
  const [inputText, setInputText] = useState('');
  const [subject, setSubject] = useState('All Subjects');
  const [mode, setMode] = useState<YukiChatMode>('solve');
  const [depth, setDepth] = useState<ReasoningDepth>('fast');
  const [language, setLanguage] = useState<LanguagePref>('auto');
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(false);
  const [imageGenMode, setImageGenMode] = useState(false);
  const [attachedFile, setAttachedFile] = useState<YukiAttachment | null>(null);

  // Yuki live emotional reaction state, entry intro & first-time user name greeting
  const [yukiEmotion, setYukiEmotion] = useState<YukiEmotion>('calm');
  const [showEntryIntro, setShowEntryIntro] = useState(true);
  const handleIntroComplete = useCallback(() => setShowEntryIntro(false), []);
  const [yukiUserName, setYukiUserName] = useState<string>(() => readStoredYukiUserName());
  const [awaitingNameReply, setAwaitingNameReply] = useState<boolean>(false);
  const greetedThisMountRef = useRef(false);
  const [liveCaption, setLiveCaption] = useState<string>('');

  // First-time user greeting: right after the opening intro finishes, Yuki greets & asks their name
  useEffect(() => {
    if (showEntryIntro || greetedThisMountRef.current) return;
    if (yukiUserName || messages.length > 0) return;
    greetedThisMountRef.current = true;
    setAwaitingNameReply(true);
    setYukiEmotion('happy');
    setMessages([
      {
        id: createYukiMessageId('y'),
        role: 'model',
        text: "Hi! I'm Ruuhhhhiiii, your study companion in Study Alpha Pro. It's so lovely to meet you — before we begin, what's your name?",
        emotion: 'happy',
        createdAt: Date.now()
      }
    ]);
  }, [messages.length, showEntryIntro, yukiUserName]);

  // Streaming, image gen & UI overlays
  const [isStreaming, setIsStreaming] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; prompt: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Microphone + Gemini Live Voice Conversation with Yuki
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceCallActive, setVoiceCallActive] = useState(false);
  const [isYukiSpeaking, setIsYukiSpeaking] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [voiceStatusText, setVoiceStatusText] = useState<string>('');

  // Refs
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<InstanceType<BrowserSpeechRecognitionCtor> | null>(null);
  const speechFallbackTimerRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);
  const cancelRecordingFlagRef = useRef(false);
  const voiceCallActiveRef = useRef(false);
  const activeChatPersistedRef = useRef(false);

  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAudioCtxRef = useRef<AudioContext | null>(null);
  const ttsRafRef = useRef<number | null>(null);

  useEffect(() => {
    voiceCallActiveRef.current = voiceCallActive;
  }, [voiceCallActive]);

  useEffect(() => {
    purgeLegacyLocalAiChats();
  }, []);

  const loadMyChats = useCallback(async (uid: string) => {
    setLoadingHistory(true);
    try {
      const page = await fetchUserOwnYukiChatsPage(uid, 15, null);
      setUserChats(page.items);
      setChatsCursor(page.nextCursor);
      setHasMoreChats(page.hasMore);
    } catch {
      setUserChats([]);
      setChatsCursor(null);
      setHasMoreChats(false);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const handleLoadMoreChats = useCallback(async () => {
    if (!authUser?.uid || !chatsCursor || loadingMoreChats) return;
    setLoadingMoreChats(true);
    try {
      const page = await fetchUserOwnYukiChatsPage(authUser.uid, 15, chatsCursor);
      setUserChats((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const next = page.items.filter((c) => !seen.has(c.id));
        return [...prev, ...next];
      });
      setChatsCursor(page.nextCursor);
      setHasMoreChats(page.hasMore);
    } catch {
      showToast('Could not load older chats right now.', 'error');
    } finally {
      setLoadingMoreChats(false);
    }
  }, [authUser?.uid, chatsCursor, loadingMoreChats, showToast]);

  useEffect(() => {
    if (authUser?.uid) {
      void loadMyChats(authUser.uid);
    } else {
      setUserChats([]);
      setChatsCursor(null);
      setHasMoreChats(false);
      setActiveChatId(null);
      setMessages([]);
      setMessagesCursor(null);
      setHasMoreMessages(false);
      activeChatPersistedRef.current = false;
    }
  }, [authUser?.uid, loadMyChats]);

  useEffect(() => {
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false;
      return;
    }
    if (scrollRef.current && messages.length > 0) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  }, [messages, isStreaming, isGeneratingImage]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [inputText]);

  const stopMicResources = useCallback(() => {
    if (micRafRef.current) {
      window.cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (speechFallbackTimerRef.current) {
      window.clearInterval(speechFallbackTimerRef.current);
      speechFallbackTimerRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onend = null;
        speechRecRef.current.onerror = null;
        speechRecRef.current.onresult = null;
        speechRecRef.current.abort();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
    if (micAudioCtxRef.current) {
      try {
        void micAudioCtxRef.current.close();
      } catch {
        // ignore
      }
      micAudioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setVoiceLevel(0);
  }, []);

  const stopYukiSpeaking = useCallback(() => {
    if (ttsRafRef.current) {
      window.cancelAnimationFrame(ttsRafRef.current);
      ttsRafRef.current = null;
    }
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.src = '';
      } catch {
        // ignore
      }
      ttsAudioRef.current = null;
    }
    if (ttsAudioCtxRef.current) {
      try {
        void ttsAudioCtxRef.current.close();
      } catch {
        // ignore
      }
      ttsAudioCtxRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setIsYukiSpeaking(false);
    setVoiceLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      stopMicResources();
      stopYukiSpeaking();
    };
  }, [stopMicResources, stopYukiSpeaking]);

  const speakWithBrowserFallback = useCallback((text: string, mood: YukiEmotion = 'calm'): Promise<void> => {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const clean = text
          .replace(/\[MOOD:[a-z]+\]\s*/gi, '')
          .replace(/```[\s\S]*?```/g, '')
          .replace(/[*`#_~>]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 750);
        if (!clean) {
          resolve();
          return;
        }
        const utter = new SpeechSynthesisUtterance(clean);
        const voices = window.speechSynthesis.getVoices();
        const sweetFemale =
          voices.find((v) =>
            /google.*female|samantha|victoria|karen|zira|aria|jenny|nanami|haruka/i.test(v.name)
          ) || voices.find((v) => /^en/i.test(v.lang));
        if (sweetFemale) utter.voice = sweetFemale;
        utter.pitch = mood === 'sad' ? 1.06 : mood === 'angry' ? 1.18 : 1.14;
        utter.rate = mood === 'romantic' || mood === 'sad' ? 0.94 : 0.98;

        let pulseInterval: number | null = null;
        utter.onstart = () => {
          setIsYukiSpeaking(true);
          pulseInterval = window.setInterval(() => {
            setVoiceLevel(0.24 + Math.random() * 0.45);
          }, 95);
        };
        const finish = () => {
          if (pulseInterval) window.clearInterval(pulseInterval);
          setIsYukiSpeaking(false);
          setVoiceLevel(0);
          resolve();
        };
        utter.onend = finish;
        utter.onerror = finish;
        window.speechSynthesis.speak(utter);
      } catch {
        setIsYukiSpeaking(false);
        setVoiceLevel(0);
        resolve();
      }
    });
  }, []);

  const speakAsYuki = useCallback(
    async (text: string, mood: YukiEmotion = 'calm'): Promise<void> => {
      const cleaned = text.replace(/\[MOOD:[a-z]+\]\s*/gi, '').trim();
      if (!cleaned) return;
      stopYukiSpeaking();
      setIsYukiSpeaking(true);
      setVoiceStatusText('Ruuhhhhiiii is speaking...');
      setLiveCaption(cleaned.slice(0, 160));

      let ttsTimer: number | null = null;
      try {
        const ttsController = new AbortController();
        ttsTimer = window.setTimeout(() => ttsController.abort(), 10000);
        const res = await fetchApiWithFallback('/api/ai/yuki-tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ttsController.signal,
          body: JSON.stringify({ text: cleaned, mood })
        }, { perOriginTimeoutMs: 7000 });
        window.clearTimeout(ttsTimer);
        ttsTimer = null;
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.ok || typeof data.audioDataUrl !== 'string') {
          throw new Error(data?.message || 'TTS unavailable');
        }

        await new Promise<void>((resolve, reject) => {
          const audio = new Audio(data.audioDataUrl);
          audio.preload = 'auto';
          audio.playbackRate = typeof data.playbackRate === 'number' ? data.playbackRate : 1.06;
          ttsAudioRef.current = audio;

          try {
            const AudioCtxCtor =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (AudioCtxCtor) {
              const ctx = new AudioCtxCtor();
              ttsAudioCtxRef.current = ctx;
              if (ctx.state === 'suspended') {
                void ctx.resume();
              }
              const source = ctx.createMediaElementSource(audio);
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 256;
              analyser.smoothingTimeConstant = 0.72;
              source.connect(analyser);
              analyser.connect(ctx.destination);

              const freqData = new Uint8Array(analyser.frequencyBinCount);
              const pump = () => {
                if (!ttsAudioRef.current || ttsAudioRef.current.paused || ttsAudioRef.current.ended) {
                  return;
                }
                analyser.getByteFrequencyData(freqData);
                let sum = 0;
                for (let i = 2; i < Math.min(48, freqData.length); i++) {
                  sum += freqData[i];
                }
                const avg = sum / Math.max(1, Math.min(46, freqData.length) * 255);
                setVoiceLevel(Math.min(1, avg * 2.4));
                ttsRafRef.current = window.requestAnimationFrame(pump);
              };
              audio.addEventListener('play', () => {
                ttsRafRef.current = window.requestAnimationFrame(pump);
              });
            }
          } catch {
            // Audio still plays cleanly
          }

          audio.onended = () => {
            stopYukiSpeaking();
            resolve();
          };
          audio.onerror = () => {
            stopYukiSpeaking();
            reject(new Error('Audio playback failed'));
          };

          audio.play().catch((playErr) => {
            stopYukiSpeaking();
            reject(playErr);
          });
        });
      } catch {
        if (ttsTimer !== null) window.clearTimeout(ttsTimer);
        await speakWithBrowserFallback(cleaned, mood);
      } finally {
        if (ttsTimer !== null) window.clearTimeout(ttsTimer);
        setVoiceStatusText('');
      }
    },
    [speakWithBrowserFallback, stopYukiSpeaking]
  );

  const persistMessagesToFirestore = useCallback(
    async (
      chatId: string,
      titleSeed: string,
      userMsg: LocalYukiMessage,
      yukiMsg: LocalYukiMessage,
      totalCount: number
    ) => {
      if (!authUser?.uid) return;
      const isNew = !activeChatPersistedRef.current;
      try {
        await ensureYukiChatSession({
          chatId,
          user: authUser,
          title: titleSeed.slice(0, 72) || 'Chat with Ruuhhhhiiii',
          subject,
          mode,
          messageCount: totalCount,
          lastMessagePreview: (yukiMsg.text || userMsg.text).slice(0, 180),
          isNew
        });
        activeChatPersistedRef.current = true;
        await appendYukiChatMessage({
          chatId,
          messageId: userMsg.id,
          userId: authUser.uid,
          role: 'user',
          text: userMsg.text
        });
        await appendYukiChatMessage({
          chatId,
          messageId: yukiMsg.id,
          userId: authUser.uid,
          role: 'model',
          text: yukiMsg.text,
          generatedImageUrl: yukiMsg.generatedImageUrl || null,
          generatedImagePrompt: yukiMsg.generatedImagePrompt || null
        });
        void loadMyChats(authUser.uid);
      } catch {
        // Non-fatal
      }
    },
    [authUser, loadMyChats, mode, subject]
  );

  const runImageGeneration = useCallback(
    async (promptText: string) => {
      const cleanPrompt = promptText.trim();
      if (!cleanPrompt) return;

      const effectiveUserId = getOrCreateYukiUserId(authUser?.uid);
      const chatId = activeChatId || createYukiChatId(effectiveUserId);
      if (!activeChatId) setActiveChatId(chatId);

      const userMsg: LocalYukiMessage = {
        id: createYukiMessageId('u'),
        role: 'user',
        text: `Create image: ${cleanPrompt}`,
        createdAt: Date.now()
      };
      const placeholderId = createYukiMessageId('y');
      const placeholderMsg: LocalYukiMessage = {
        id: placeholderId,
        role: 'model',
        text: 'Creating your image...',
        createdAt: Date.now() + 1
      };

      const nextCount = messages.length + 2;
      const titleSeed =
        messages.length === 0
          ? cleanPrompt
          : userChats.find((c) => c.id === chatId)?.title || cleanPrompt;
      setMessages((prev) => [...prev, userMsg, placeholderMsg]);
      setInputText('');
      setImageGenMode(false);
      setIsGeneratingImage(true);
      setYukiEmotion('happy');

      let imgTimer: number | null = null;
      try {
        const imgController = new AbortController();
        imgTimer = window.setTimeout(() => imgController.abort(), 25000);
        const res = await fetchApiWithFallback('/api/ai/yuki-generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: imgController.signal,
          body: JSON.stringify({
            prompt: cleanPrompt,
            userId: effectiveUserId,
            aspectRatio: '1:1'
          })
        }, { perOriginTimeoutMs: 14000 });
        window.clearTimeout(imgTimer);
        imgTimer = null;
        const resCt = (res.headers.get('content-type') || '').toLowerCase();
        const data = resCt.includes('application/json') ? await res.json().catch(() => ({})) : {};
        if (!res.ok || !data?.ok || typeof data.imageDataUrl !== 'string') {
          throw new Error(
            data?.message ||
              (res.status === 405
                ? 'Backend API returned HTTP 405 (static-only mode). Redeploy with the Node.js Express server enabled.'
                : res.status === 503
                ? 'GEMINI_API_KEY is not configured on the server.'
                : 'Could not generate that image right now.')
          );
        }

        const completedYukiMsg: LocalYukiMessage = {
          id: placeholderId,
          role: 'model',
          text: data.caption || `Here is your artwork for "${cleanPrompt}"!`,
          emotion: 'happy',
          generatedImageUrl: data.imageDataUrl,
          generatedImagePrompt: cleanPrompt,
          createdAt: Date.now()
        };

        setMessages((prev) =>
          prev.map((m) => (m.id === placeholderId ? completedYukiMsg : m))
        );
        void persistMessagesToFirestore(chatId, titleSeed, userMsg, completedYukiMsg, nextCount);

        if (autoSpeakReplies || voiceCallActiveRef.current) {
          void speakAsYuki(`Here is ${cleanPrompt.slice(0, 60)} for you!`, 'happy');
        }
      } catch (err) {
        if (imgTimer !== null) window.clearTimeout(imgTimer);
        const errMsg =
          (err as Error)?.name === 'AbortError'
            ? 'Image generation timed out. Please try again with a shorter prompt.'
            : (err as Error)?.message || 'Ruuhhhhiiii could not create that image.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === placeholderId ? { ...m, text: errMsg, isError: true } : m
          )
        );
      } finally {
        if (imgTimer !== null) window.clearTimeout(imgTimer);
        setIsGeneratingImage(false);
      }
    },
    [
      activeChatId,
      authUser?.uid,
      autoSpeakReplies,
      messages.length,
      persistMessagesToFirestore,
      speakAsYuki,
      userChats
    ]
  );

  const startRecordingRef = useRef<((forVoiceCall: boolean) => Promise<void>) | null>(null);

  // Instant SSE streaming chat + live emotion tone mirroring + PDF/video/image + full Study Alpha Pro awareness
  const sendMessage = useCallback(
    async (overrideText?: string, opts?: { fromVoiceCall?: boolean }) => {
      const rawText = (overrideText !== undefined ? overrideText : inputText).trim();
      if (!rawText && !attachedFile) return;
      if (isStreaming || isGeneratingImage) return;

      if (!attachedFile) {
        const detectedPrompt = imageGenMode ? rawText : detectImageIntent(rawText);
        if (detectedPrompt) {
          await runImageGeneration(detectedPrompt);
          return;
        }
      }

      stopYukiSpeaking();

      // First-time user name capture when Yuki greeted them and asked their name
      let activeUserName = yukiUserName;
      if (awaitingNameReply) {
        const extracted = extractUserNameFromReply(rawText);
        if (extracted) {
          activeUserName = extracted;
          setYukiUserName(extracted);
          saveStoredYukiUserName(extracted);
        }
        setAwaitingNameReply(false);
      }

      // Immediate tone reaction before the very first streamed token arrives
      const immediateEmotion = detectImmediateUserEmotion(rawText);
      if (immediateEmotion) {
        setYukiEmotion(immediateEmotion);
      }

      const effectiveUserId = getOrCreateYukiUserId(authUser?.uid);
      const chatId = activeChatId || createYukiChatId(effectiveUserId);
      if (!activeChatId) setActiveChatId(chatId);

      const defaultAttachmentLabel =
        attachedFile?.kind === 'pdf'
          ? `Please read this PDF (${attachedFile.name}) and help me with it.`
          : attachedFile?.kind === 'video'
          ? `Please watch this video (${attachedFile.name}) and explain it clearly.`
          : 'Please help me solve this photo.';

      const userMsg: LocalYukiMessage = {
        id: createYukiMessageId('u'),
        role: 'user',
        text: rawText || defaultAttachmentLabel,
        imagePreview: attachedFile?.kind === 'image' ? attachedFile.dataUrl : undefined,
        attachment: attachedFile || undefined,
        createdAt: Date.now()
      };
      const yukiMsgId = createYukiMessageId('y');
      const placeholderYuki: LocalYukiMessage = {
        id: yukiMsgId,
        role: 'model',
        text: '',
        createdAt: Date.now() + 1
      };

      const priorHistory = messages
        .filter((m) => !m.isError && typeof m.text === 'string' && m.text.trim().length > 0)
        .slice(-10)
        .map((m) => ({
          role: m.role,
          text: m.text
        }));
      const nextCount = messages.length + 2;
      const titleSeed =
        messages.length === 0
          ? userMsg.text
          : userChats.find((c) => c.id === chatId)?.title || userMsg.text;

      const sentFile = attachedFile;
      setMessages((prev) => [...prev, userMsg, placeholderYuki]);
      setInputText('');
      setAttachedFile(null);
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;
      let stalledOut = false;
      let stallTimer: number | null = null;
      const resetStallWatchdog = () => {
        if (stallTimer !== null) {
          window.clearTimeout(stallTimer);
        }
        stallTimer = window.setTimeout(() => {
          stalledOut = true;
          controller.abort();
        }, 26000);
      };
      const clearStallWatchdog = () => {
        if (stallTimer !== null) {
          window.clearTimeout(stallTimer);
          stallTimer = null;
        }
      };
      resetStallWatchdog();

      let rawAccumulated = '';
      let resolvedEmotion: YukiEmotion = immediateEmotion || 'calm';
      const isVoiceTurn = Boolean(opts?.fromVoiceCall || voiceCallActiveRef.current);

      const appCatalog = buildYukiStudyAlphaProCatalog({
        subjects,
        subFolders,
        studyMaterials,
        customFolders,
        liveClasses: [],
        userQuery: userMsg.text
      });

      const applyParsedPayload = (parsed: Record<string, unknown>) => {
        const chunkText =
          typeof parsed.delta === 'string'
            ? parsed.delta
            : typeof parsed.text === 'string'
            ? parsed.text
            : '';

        if (chunkText) {
          rawAccumulated += chunkText;
          const { emotion: parsedEmo, cleanText } = parseMoodAndCleanText(rawAccumulated);
          if (parsedEmo) {
            resolvedEmotion = parsedEmo;
            setYukiEmotion(parsedEmo);
          }
          if (isVoiceTurn && cleanText) {
            setLiveCaption(cleanText.slice(0, 160));
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === yukiMsgId ? { ...m, text: cleanText, emotion: resolvedEmotion } : m
            )
          );
        } else if (typeof parsed.error === 'string' && parsed.error) {
          throw new Error(parsed.error);
        }
      };

      const processSseFrame = (frame: string) => {
        const lines = frame.split(/\r?\n/);
        const dataLines: string[] = [];
        for (const ln of lines) {
          if (ln.startsWith('data:')) {
            dataLines.push(ln.slice(5).trim());
          }
        }
        if (dataLines.length === 0) return;

        // Parse JSON inside try/catch, then invoke applyParsedPayload OUTSIDE try/catch
        // so server-sent { error: "..." } frames ALWAYS propagate instead of being swallowed.
        const joined = dataLines.join('\n').trim();
        if (!joined || joined === '[DONE]') return;

        let parsedJoined: Record<string, unknown> | null = null;
        try {
          parsedJoined = JSON.parse(joined) as Record<string, unknown>;
        } catch {
          parsedJoined = null;
        }
        if (parsedJoined) {
          applyParsedPayload(parsedJoined);
          return;
        }

        for (const item of dataLines) {
          if (!item || item === '[DONE]') continue;
          let parsedItem: Record<string, unknown> | null = null;
          try {
            parsedItem = JSON.parse(item) as Record<string, unknown>;
          } catch {
            parsedItem = null;
          }
          if (parsedItem) {
            applyParsedPayload(parsedItem);
          }
        }
      };

      try {
        const response = await fetchApiWithFallback('/api/ai/student-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: userMsg.text,
            history: priorHistory,
            subject,
            mode: isVoiceTurn && mode === 'solve' ? 'casual' : mode,
            depth: isVoiceTurn ? 'fast' : depth,
            language,
            attachment: sentFile
              ? {
                  dataUrl: sentFile.dataUrl,
                  mimeType: sentFile.mimeType,
                  name: sentFile.name,
                  kind: sentFile.kind
                }
              : undefined,
            appCatalog,
            voiceConversation: isVoiceTurn,
            userName: activeUserName || authUser?.displayName?.split(' ')[0] || undefined
          })
        }, { perOriginTimeoutMs: 12000 });

        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (!response.ok || !response.body) {
          const errJson = contentType.includes('application/json')
            ? await response.json().catch(() => ({}))
            : {};
          throw new Error(
            (errJson as { message?: string; error?: string })?.message ||
              (errJson as { error?: string })?.error ||
              (response.status === 503
                ? 'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in your Wasmer app environment variables and redeploy.'
                : response.status === 405
                ? 'This site is still running in static-only mode (POST /api/ai/student-chat returned HTTP 405). Push the latest Anybuild config and redeploy on Wasmer so the Node.js server runs.'
                : `Ruuhhhhiiii could not respond right now (HTTP ${response.status}).`)
          );
        }

        if (contentType.includes('text/html')) {
          throw new Error(
            'AI chat API route returned HTML instead of a live AI stream. Please retry in a moment.'
          );
        }

        if (contentType.includes('application/json')) {
          const jsonPayload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
          clearStallWatchdog();
          if (typeof jsonPayload.error === 'string' && jsonPayload.error) {
            throw new Error(
              typeof jsonPayload.message === 'string' && jsonPayload.message
                ? jsonPayload.message
                : jsonPayload.error
            );
          }
          applyParsedPayload(jsonPayload);
        } else {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            resetStallWatchdog();
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() || '';

            for (const frame of frames) {
              processSseFrame(frame);
            }
          }

          // Flush any remaining buffered SSE bytes when stream ends without trailing blank line
          buffer += decoder.decode();
          if (buffer.trim()) {
            for (const frame of buffer.split(/\r?\n\r?\n/)) {
              if (frame.trim()) {
                processSseFrame(frame);
              }
            }
          }
          clearStallWatchdog();
        }

        const { emotion: finalEmo, cleanText } = parseMoodAndCleanText(rawAccumulated);
        if (finalEmo) {
          resolvedEmotion = finalEmo;
          setYukiEmotion(finalEmo);
        }

        const finalText = cleanText.trim();
        if (!finalText) {
          throw new Error('Ruuhhhhiiii did not receive a reply right now. Please try sending again.');
        }
        const finalYukiMsg: LocalYukiMessage = {
          id: yukiMsgId,
          role: 'model',
          text: finalText,
          emotion: resolvedEmotion,
          createdAt: Date.now()
        };
        setMessages((prev) =>
          prev.map((m) => (m.id === yukiMsgId ? finalYukiMsg : m))
        );

        void persistMessagesToFirestore(chatId, titleSeed, userMsg, finalYukiMsg, nextCount);

        if (isVoiceTurn || autoSpeakReplies) {
          setIsStreaming(false);
          await speakAsYuki(finalText, resolvedEmotion);
          if (voiceCallActiveRef.current) {
            window.setTimeout(() => {
              if (voiceCallActiveRef.current) {
                void startRecordingRef.current?.(true);
              }
            }, 460);
          }
          return;
        }
      } catch (err) {
        clearStallWatchdog();
        if ((err as Error)?.name === 'AbortError' && !stalledOut) {
          if (!rawAccumulated.trim()) {
            setMessages((prev) => prev.filter((m) => m.id !== yukiMsgId));
          }
        } else {
          const msg = stalledOut
            ? 'Yuki took too long to answer. Please tap send to try again.'
            : (err as Error)?.message || 'Yuki could not connect right now.';
          setMessages((prev) =>
            prev.map((m) =>
              m.id === yukiMsgId ? { ...m, text: msg, isError: true } : m
            )
          );
        }
      } finally {
        clearStallWatchdog();
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [
      activeChatId,
      attachedFile,
      authUser,
      autoSpeakReplies,
      awaitingNameReply,
      customFolders,
      depth,
      imageGenMode,
      inputText,
      isGeneratingImage,
      isStreaming,
      language,
      messages,
      mode,
      persistMessagesToFirestore,
      runImageGeneration,
      speakAsYuki,
      stopYukiSpeaking,
      studyMaterials,
      subFolders,
      subject,
      subjects,
      userChats,
      yukiUserName
    ]
  );

  // Fallback to native OS SpeechRecognition ONLY if hardware getUserMedia hits NotReadableError
  const startBrowserSpeechFallback = useCallback(
    (forVoiceCall: boolean): boolean => {
      const Ctor = getBrowserSpeechRecognitionCtor();
      if (!Ctor) return false;

      try {
        const rec = new Ctor();
        rec.lang = language === 'hindi' ? 'hi-IN' : 'en-IN';
        rec.continuous = false;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        speechRecRef.current = rec;
        cancelRecordingFlagRef.current = false;

        let latestTranscript = '';

        rec.onstart = () => {
          setIsRecording(true);
          setVoiceStatusText(forVoiceCall ? 'Listening...' : 'Listening — tap done to finish');
          if (speechFallbackTimerRef.current) window.clearInterval(speechFallbackTimerRef.current);
          speechFallbackTimerRef.current = window.setInterval(() => {
            setVoiceLevel(0.18 + Math.random() * 0.36);
          }, 120);
        };

        rec.onresult = (ev) => {
          let built = '';
          for (let i = 0; i < ev.results.length; i++) {
            built += ev.results[i]?.[0]?.transcript || '';
          }
          latestTranscript = built.trim();
          setVoiceLevel(0.55 + Math.random() * 0.38);
          if (forVoiceCall && latestTranscript) {
            setLiveCaption(latestTranscript);
          } else if (!forVoiceCall && latestTranscript) {
            setInputText(latestTranscript);
          }
        };

        rec.onerror = (ev) => {
          const code = ev?.error || '';
          stopMicResources();
          setVoiceStatusText('');
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setMicError('Microphone permission is blocked in browser settings.');
            setVoiceCallActive(false);
          } else if (code === 'no-speech') {
            if (forVoiceCall && voiceCallActiveRef.current) {
              window.setTimeout(() => {
                if (voiceCallActiveRef.current) void startRecordingRef.current?.(true);
              }, 600);
            }
          } else {
            setMicError('Could not capture voice right now. Please tap Mic to retry.');
            setVoiceCallActive(false);
          }
        };

        rec.onend = () => {
          const wasCancelled = cancelRecordingFlagRef.current;
          const captured = latestTranscript.trim();
          stopMicResources();
          setVoiceStatusText('');

          if (wasCancelled) return;
          if (!captured) {
            if (forVoiceCall && voiceCallActiveRef.current) {
              window.setTimeout(() => {
                if (voiceCallActiveRef.current) void startRecordingRef.current?.(true);
              }, 650);
            }
            return;
          }
          if (forVoiceCall || voiceCallActiveRef.current) {
            void sendMessage(captured, { fromVoiceCall: true });
          } else {
            setInputText(captured);
            textareaRef.current?.focus();
          }
        };

        rec.start();
        return true;
      } catch {
        stopMicResources();
        return false;
      }
    },
    [language, sendMessage, stopMicResources]
  );

  // Single-stream microphone recorder + resilient NotReadableError recovery + Gemini transcription
  const startRecording = useCallback(
    async (forVoiceCall: boolean) => {
      setMicError(null);
      const hadActiveAudio = Boolean(
        mediaStreamRef.current || ttsAudioRef.current || micAudioCtxRef.current || ttsAudioCtxRef.current
      );
      stopYukiSpeaking();
      stopMicResources();

      if (hadActiveAudio) {
        await waitMs(180);
      }

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        if (!startBrowserSpeechFallback(forVoiceCall)) {
          setMicError('Microphone API is unavailable in this browser context.');
          setVoiceCallActive(false);
        }
        return;
      }

      try {
        const stream = await acquireCleanMicStream();

        mediaStreamRef.current = stream;
        audioChunksRef.current = [];
        cancelRecordingFlagRef.current = false;

        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

        let speechDetected = false;
        let lastLoudTs = performance.now();
        const startedAt = performance.now();

        if (AudioCtxCtor) {
          try {
            const audioCtx = new AudioCtxCtor();
            micAudioCtxRef.current = audioCtx;
            if (audioCtx.state === 'suspended') {
              await audioCtx.resume();
            }
            const source = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.72;
            source.connect(analyser);

            const timeData = new Uint8Array(analyser.fftSize);
            const tick = () => {
              if (!mediaStreamRef.current) return;
              analyser.getByteTimeDomainData(timeData);
              let sumSq = 0;
              for (let i = 0; i < timeData.length; i++) {
                const norm = (timeData[i] - 128) / 128;
                sumSq += norm * norm;
              }
              const rms = Math.sqrt(sumSq / timeData.length);
              const scaled = Math.min(1, rms * 5.6);
              setVoiceLevel(scaled);

              const now = performance.now();
              if (scaled > 0.085) {
                speechDetected = true;
                lastLoudTs = now;
              }

              if (
                forVoiceCall &&
                voiceCallActiveRef.current &&
                speechDetected &&
                now - startedAt > 1000 &&
                now - lastLoudTs > 1400
              ) {
                const rec = mediaRecorderRef.current;
                if (rec && rec.state === 'recording') {
                  rec.stop();
                  return;
                }
              }

              micRafRef.current = window.requestAnimationFrame(tick);
            };
            micRafRef.current = window.requestAnimationFrame(tick);
          } catch {
            // Continue recording cleanly
          }
        }

        const chosenMime = pickSupportedAudioMime();
        const recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          const wasCancelled = cancelRecordingFlagRef.current;
          const chunks = audioChunksRef.current.slice();
          const mimeType = recorder.mimeType || chosenMime || 'audio/webm';
          stopMicResources();

          if (wasCancelled || chunks.length === 0) {
            setVoiceStatusText('');
            return;
          }

          const audioBlob = new Blob(chunks, { type: mimeType });
          if (audioBlob.size < 600) {
            setVoiceStatusText('');
            if (forVoiceCall && voiceCallActiveRef.current) {
              void startRecordingRef.current?.(true);
            }
            return;
          }

          setIsTranscribing(true);
          setVoiceStatusText('Ruuhhhhiiii is typing');

          let transcribeTimer: number | null = null;
          try {
            const base64DataUrl = await blobToBase64DataUrl(audioBlob);
            const transcribeController = new AbortController();
            transcribeTimer = window.setTimeout(() => transcribeController.abort(), 14000);
            const res = await fetchApiWithFallback('/api/ai/yuki-transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: transcribeController.signal,
              body: JSON.stringify({
                audioBase64: base64DataUrl,
                mimeType,
                language
              })
            }, { perOriginTimeoutMs: 9000 });
            window.clearTimeout(transcribeTimer);
            transcribeTimer = null;
            const resCt = (res.headers.get('content-type') || '').toLowerCase();
            const data = resCt.includes('application/json') ? await res.json().catch(() => ({})) : {};
            if (!res.ok || !data?.ok) {
              throw new Error(
                data?.message ||
                  (res.status === 405
                    ? 'Voice API returned HTTP 405 (static-only mode). Redeploy with the Node.js Express server enabled.'
                    : res.status === 503
                    ? 'GEMINI_API_KEY is not configured on the server.'
                    : 'Could not understand that recording.')
              );
            }
            const transcript = String(data.transcript || '').trim();
            setIsTranscribing(false);
            setVoiceStatusText('');

            if (!transcript) {
              if (forVoiceCall && voiceCallActiveRef.current) {
                setVoiceStatusText('Listening...');
                window.setTimeout(() => {
                  if (voiceCallActiveRef.current) void startRecordingRef.current?.(true);
                }, 650);
              } else {
                showToast('No speech detected. Tap Mic and speak clearly.', 'info');
              }
              return;
            }

            if (forVoiceCall || voiceCallActiveRef.current) {
              setLiveCaption(transcript);
              await sendMessage(transcript, { fromVoiceCall: true });
            } else {
              setInputText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
              textareaRef.current?.focus();
            }
          } catch (err) {
            if (transcribeTimer !== null) window.clearTimeout(transcribeTimer);
            setIsTranscribing(false);
            setVoiceStatusText('');
            const message =
              (err as Error)?.name === 'AbortError'
                ? 'Voice transcription timed out. Tap Mic and try again.'
                : (err as Error)?.message || 'Voice transcription failed.';
            setMicError(message);
            if (forVoiceCall) setVoiceCallActive(false);
          }
        };

        recorder.start(220);
        setIsRecording(true);
        setVoiceStatusText(forVoiceCall ? 'Listening...' : 'Listening — tap done to finish');
      } catch (err) {
        stopMicResources();
        const name = (err as DOMException)?.name || '';

        if (
          name !== 'NotAllowedError' &&
          name !== 'PermissionDeniedError' &&
          startBrowserSpeechFallback(forVoiceCall)
        ) {
          return;
        }

        setVoiceCallActive(false);
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setMicError(
            'Browser blocked microphone access. Allow Microphone for this site in browser settings, then tap Mic again.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setMicError('No microphone was found on this device.');
        } else if (name === 'NotReadableError') {
          setMicError(
            'Microphone hardware is temporarily busy. Pause any active call/recorder or reconnect Bluetooth mic and tap Mic again.'
          );
        } else {
          setMicError((err as Error)?.message || 'Could not open microphone.');
        }
      }
    },
    [language, sendMessage, showToast, startBrowserSpeechFallback, stopMicResources, stopYukiSpeaking]
  );

  useEffect(() => {
    startRecordingRef.current = startRecording;
  }, [startRecording]);

  const finishRecordingNow = () => {
    cancelRecordingFlagRef.current = false;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'recording') {
      rec.stop();
    } else if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        stopMicResources();
      }
    } else {
      stopMicResources();
    }
  };

  const cancelRecordingNow = () => {
    cancelRecordingFlagRef.current = true;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'recording') {
      rec.stop();
    } else if (speechRecRef.current) {
      try {
        speechRecRef.current.abort();
      } catch {
        // ignore
      }
      stopMicResources();
    } else {
      stopMicResources();
    }
    setVoiceStatusText('');
  };

  const toggleMicDictation = () => {
    if (voiceCallActive) {
      setVoiceCallActive(false);
      cancelRecordingNow();
      stopYukiSpeaking();
      return;
    }
    if (isRecording) {
      finishRecordingNow();
    } else {
      void startRecording(false);
    }
  };

  const toggleVoiceCallMode = () => {
    if (YUKI_LIVE_TEMPORARILY_DISABLED) {
      showToast('Ruuhhhhiiii Live is temporarily disabled.', 'info');
      return;
    }
    if (voiceCallActive) {
      emitCrispBlurTransition('crisp');
      setVoiceCallActive(false);
      cancelRecordingNow();
      stopYukiSpeaking();
      setVoiceStatusText('');
      setLiveCaption('');
    } else {
      emitCrispBlurTransition('crisp');
      setVoiceCallActive(true);
      setImageGenMode(false);
      setLiveCaption('');
      void startRecording(true);
    }
  };

  const handleOpenChat = async (chat: YukiChatRecord) => {
    if (!authUser?.uid) return;
    emitCrispBlurTransition('micro');
    setIsDrawerOpen(false);
    setActiveChatId(chat.id);
    setSubject(chat.subject || 'All Subjects');
    setMode(chat.mode || 'solve');
    setMessagesCursor(null);
    setHasMoreMessages(false);
    activeChatPersistedRef.current = true;
    try {
      const page = await fetchYukiChatMessagesPage(chat.id, authUser.uid, 30, null);
      setMessages(
        page.items.map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text.replace(/\[MOOD:[a-z]+\]\s*/gi, ''),
          generatedImageUrl: m.generatedImageUrl || undefined,
          generatedImagePrompt: m.generatedImagePrompt || undefined,
          createdAt: m.createdAtMs
        }))
      );
      setMessagesCursor(page.nextCursor);
      setHasMoreMessages(page.hasMore);
    } catch {
      showToast('Could not open that chat.', 'error');
    }
  };

  const handleLoadOlderMessages = async () => {
    if (!authUser?.uid || !activeChatId || !messagesCursor || loadingMoreMessages) return;
    setLoadingMoreMessages(true);
    try {
      const page = await fetchYukiChatMessagesPage(activeChatId, authUser.uid, 30, messagesCursor);
      const older: LocalYukiMessage[] = page.items.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text.replace(/\[MOOD:[a-z]+\]\s*/gi, ''),
        generatedImageUrl: m.generatedImageUrl || undefined,
        generatedImagePrompt: m.generatedImagePrompt || undefined,
        createdAt: m.createdAtMs
      }));
      skipNextAutoScrollRef.current = true;
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const uniqueOlder = older.filter((m) => !seen.has(m.id));
        return [...uniqueOlder, ...prev];
      });
      setMessagesCursor(page.nextCursor);
      setHasMoreMessages(page.hasMore);
    } catch {
      showToast('Could not load older messages.', 'error');
    } finally {
      setLoadingMoreMessages(false);
    }
  };

  const handleDeleteOwnChat = async (chatId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!authUser?.uid) return;
    try {
      await deleteYukiChatAndMessages(chatId, authUser.uid);
      setUserChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeChatId === chatId) {
        emitCrispBlurTransition('micro');
        setActiveChatId(null);
        setMessages([]);
        setMessagesCursor(null);
        setHasMoreMessages(false);
        activeChatPersistedRef.current = false;
      }
      showToast('Chat deleted.', 'success');
    } catch {
      showToast('Could not delete chat.', 'error');
    }
  };

  const handleStartNewChat = () => {
    emitCrispBlurTransition('micro');
    abortRef.current?.abort();
    stopYukiSpeaking();
    setActiveChatId(null);
    setMessages([]);
    setMessagesCursor(null);
    setHasMoreMessages(false);
    setInputText('');
    setAttachedFile(null);
    setImageGenMode(false);
    setYukiEmotion('calm');
    setLiveCaption('');
    activeChatPersistedRef.current = false;
    setIsDrawerOpen(false);
  };

  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(lowerName);
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|3gp|mkv|ogg)$/i.test(lowerName);

    if (!isImage && !isPdf && !isVideo) {
      showToast('Please select an image, PDF, or video file.', 'error');
      return;
    }

    const maxBytes = isVideo ? 18 * 1024 * 1024 : isPdf ? 14 * 1024 * 1024 : 8 * 1024 * 1024;
    if (file.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      showToast(`Please pick a ${isVideo ? 'video' : isPdf ? 'PDF' : 'photo'} smaller than ${maxMb} MB.`, 'error');
      return;
    }

    const kind: 'image' | 'pdf' | 'video' = isPdf ? 'pdf' : isVideo ? 'video' : 'image';
    const fallbackMime = isPdf ? 'application/pdf' : isVideo ? 'video/mp4' : 'image/jpeg';

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedFile({
          dataUrl: reader.result,
          mimeType: file.type || fallbackMime,
          name: file.name,
          kind,
          sizeBytes: file.size
        });
        setImageGenMode(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCopyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  const avatarState: YukiAvatarState = isYukiSpeaking
    ? 'speaking'
    : isRecording
    ? 'listening'
    : isStreaming || isTranscribing || isGeneratingImage
    ? 'thinking'
    : 'idle';

  const canSubmit = Boolean(inputText.trim() || attachedFile) && !isStreaming && !isGeneratingImage;
  const badgeMeta = EMOTION_BADGE_META[yukiEmotion];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.99 }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-50 h-[100dvh] w-full bg-[#F5F7FA] text-slate-900 flex flex-col overflow-hidden select-none"
    >
      {/* Beautiful Opening Intro Animation when shifting into Yuki */}
      <AnimatePresence>
        {showEntryIntro && <YukiEntryIntro onComplete={handleIntroComplete} />}
      </AnimatePresence>

      {/* Gemini Live Soft-Blur Pretty Interactive Animation (ONLY in Live Mode with Yuki) */}
      <AnimatePresence>
        {voiceCallActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45 }}
            className="absolute inset-0 z-0"
          >
            <YukiLiveBlurBackdrop
              emotion={yukiEmotion}
              state={avatarState}
              voiceLevel={voiceLevel}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clean Light Solid Top Header (Yuki Portrait Beside Name) */}
      <motion.header
        initial={false}
        animate={{
          opacity: showEntryIntro ? 0 : 1,
          y: showEntryIntro ? -12 : 0
        }}
        transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
        className={`relative z-20 flex items-center justify-between px-3 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 shrink-0 ${
          voiceCallActive ? 'bg-transparent' : 'bg-white border-b border-slate-200/80'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (voiceCallActive) {
                toggleVoiceCallMode();
                return;
              }
              abortRef.current?.abort();
              stopMicResources();
              stopYukiSpeaking();
              emitCrispBlurTransition('crisp');
              onExitAiMode?.();
            }}
            aria-label={voiceCallActive ? 'Exit Live mode' : 'Back to Home'}
            className="w-10 h-10 rounded-full flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          {!voiceCallActive && (
            <button
              type="button"
              onClick={() => {
                emitCrispBlurTransition('micro');
                setIsDrawerOpen(true);
              }}
              aria-label="Chats"
              className="w-10 h-10 rounded-full flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          <div className="flex items-center gap-2.5 pl-1">
            <YukiLiveAvatar
              state={avatarState}
              emotion={yukiEmotion}
              audioLevel={voiceLevel}
              size="compact"
              showOnlineDot
            />
            <div className="flex flex-col justify-center">
              <span className="text-[16px] sm:text-[17px] font-semibold tracking-tight text-slate-900 leading-tight">
                Ruuhhhhiiii
              </span>
              {!voiceCallActive && (
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 leading-tight mt-0.5">
                  {isStreaming || isGeneratingImage || isTranscribing ? (
                    <>
                      <span>typing</span>
                      <YukiTypingDots size="xs" tone="emerald" />
                    </>
                  ) : (
                    <>
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                      />
                      <span>online</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {voiceCallActive ? (
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors duration-300 ${badgeMeta.cls}`}
            >
              {badgeMeta.label}
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setIsSettingsOpen((prev) => !prev)}
                aria-label="Ruuhhhhiiii preferences"
                className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                  isSettingsOpen
                    ? 'bg-slate-200 text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleStartNewChat}
                  aria-label="New chat"
                  title="New chat"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                >
                  <SquarePen className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>
      </motion.header>

      {/* Light Solid Preferences Popover */}
      <AnimatePresence>
        {isSettingsOpen && !voiceCallActive && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98, filter: 'blur(12px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -8, scale: 0.98, filter: 'blur(10px)' }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-30 mx-3 sm:mx-auto sm:w-full sm:max-w-xl mt-2 rounded-2xl bg-white/92 backdrop-blur-2xl border border-slate-200/90 p-4 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.2)] space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">Ruuhhhhiiii Preferences</span>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500">Mode</span>
                <select
                  value={mode}
                  onChange={(e) => {
                    emitCrispBlurTransition('micro');
                    setMode(e.target.value as YukiChatMode);
                  }}
                  className="w-full rounded-xl bg-[#F5F7FA] border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                >
                  {MODE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500">Subject</span>
                <select
                  value={subject}
                  onChange={(e) => {
                    emitCrispBlurTransition('micro');
                    setSubject(e.target.value);
                  }}
                  className="w-full rounded-xl bg-[#F5F7FA] border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                >
                  {SUBJECT_OPTIONS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500">Language</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguagePref)}
                  className="w-full rounded-xl bg-[#F5F7FA] border border-slate-200 px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDepth((d) => (d === 'fast' ? 'deep' : 'fast'))}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  depth === 'deep'
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                    : 'bg-[#F5F7FA] border-slate-200 text-slate-700'
                }`}
              >
                Speed: {depth === 'deep' ? 'Deep Think' : 'Instant'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeakReplies;
                  setAutoSpeakReplies(next);
                  if (!next) stopYukiSpeaking();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  autoSpeakReplies
                    ? 'bg-rose-50 border-rose-300 text-rose-700'
                    : 'bg-[#F5F7FA] border-slate-200 text-slate-700'
                }`}
              >
                {autoSpeakReplies ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                Auto-speak Ruuhhhhiiii voice
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area: Gemini Live Mode OR Clean Empty Light Starting Screen OR Messages */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col">
        {voiceCallActive ? (
          /* Interactive Gemini-Live Mode with Yuki */
          <div className="flex-1 flex flex-col items-center justify-between px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex-1 flex flex-col items-center justify-center gap-5 w-full max-w-md">
              <YukiLiveAvatar
                state={avatarState}
                emotion={yukiEmotion}
                audioLevel={voiceLevel}
                size="live"
              />

              {/* Live status & subtle real-time caption */}
              <div className="min-h-[56px] flex flex-col items-center justify-center text-center gap-1.5 px-4">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-700 shadow-xs">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isYukiSpeaking
                        ? 'bg-emerald-500 animate-pulse'
                        : isRecording
                        ? 'bg-blue-500 animate-pulse'
                        : 'bg-indigo-500 animate-pulse'
                    }`}
                  />
                  {voiceStatusText && voiceStatusText !== 'Ruuhhhhiiii is typing' ? (
                    <span>{voiceStatusText}</span>
                  ) : isYukiSpeaking ? (
                    <span>Ruuhhhhiiii is speaking</span>
                  ) : isRecording ? (
                    <span>Listening to you</span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-slate-700">
                      <span>Ruuhhhhiiii is typing</span>
                      <YukiTypingDots size="xs" tone="indigo" />
                    </span>
                  )}
                </div>

                {liveCaption && (
                  <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 max-w-sm leading-relaxed">
                    {liveCaption}
                  </p>
                )}
              </div>
            </div>

            {/* Bottom Gemini-Live Little Interactive Voice Wave + Controls */}
            <div className="w-full max-w-md flex flex-col items-center gap-4">
              {micError && (
                <div className="w-full rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-700 text-center">
                  {micError}
                </div>
              )}

              <YukiBottomVoiceWave
                mode={avatarState}
                emotion={yukiEmotion}
                voiceLevel={voiceLevel}
              />

              <div className="flex items-center justify-center gap-4">
                {isRecording ? (
                  <button
                    type="button"
                    onClick={finishRecordingNow}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                    Send now
                  </button>
                ) : isYukiSpeaking ? (
                  <button
                    type="button"
                    onClick={() => {
                      stopYukiSpeaking();
                      void startRecording(true);
                    }}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold shadow-sm transition cursor-pointer"
                  >
                    <Mic className="w-4 h-4 text-blue-600" />
                    Speak now
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startRecording(true)}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold shadow-sm transition cursor-pointer"
                  >
                    <Mic className="w-4 h-4 text-blue-600" />
                    Tap to speak
                  </button>
                )}

                <button
                  type="button"
                  onClick={toggleVoiceCallMode}
                  aria-label="End live conversation"
                  className="w-13 h-13 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-md transition cursor-pointer"
                >
                  <PhoneOff className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        ) : messages.length === 0 ? (
          /* Completely Clean Empty Light Starting Screen (No Center Portrait, No Center Wave) */
          <div className="flex-1" />
        ) : (
          /* Clean Light Solid Conversation Stream */
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-4 sm:px-6 pt-4 pb-6 select-text"
          >
            <div className="max-w-2xl mx-auto space-y-6">
              {hasMoreMessages && activeChatId && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => void handleLoadOlderMessages()}
                    disabled={loadingMoreMessages}
                    className="inline-flex items-center gap-2 rounded-full bg-white border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-xs transition cursor-pointer disabled:opacity-60"
                  >
                    {loadingMoreMessages && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{loadingMoreMessages ? 'Loading older messages...' : 'Load older messages'}</span>
                  </button>
                </div>
              )}
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isTypingPlaceholder =
                  !isUser && !msg.text && !msg.generatedImageUrl && !msg.isError;
                const isCreatingImagePlaceholder =
                  !isUser &&
                  isGeneratingImage &&
                  msg.text === 'Creating your image...' &&
                  !msg.generatedImageUrl;
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start items-start gap-3'}`}
                  >
                    {!isUser && (
                      <div className="pt-0.5 shrink-0">
                        <YukiLiveAvatar
                          state={
                            isStreaming && msg.id === messages[messages.length - 1]?.id
                              ? 'thinking'
                              : isYukiSpeaking
                              ? 'speaking'
                              : 'idle'
                          }
                          emotion={msg.emotion || yukiEmotion}
                          audioLevel={voiceLevel}
                          size="compact"
                        />
                      </div>
                    )}

                    <div
                      className={
                        isUser
                          ? 'max-w-[85%] rounded-[24px] rounded-br-md bg-blue-600 text-white px-4 py-3 text-[15px] leading-relaxed shadow-xs'
                          : isTypingPlaceholder || isCreatingImagePlaceholder
                          ? 'w-fit rounded-[22px] rounded-tl-md bg-white border border-slate-200/90 px-4 py-3 shadow-[0_2px_10px_rgba(15,23,42,0.04)]'
                          : 'flex-1 min-w-0 space-y-2.5 bg-white border border-slate-200/90 rounded-[24px] rounded-tl-md px-4 py-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)]'
                      }
                    >
                      {msg.attachment?.kind === 'pdf' ? (
                        <div className="mb-2 flex items-center gap-2.5 rounded-2xl bg-white/15 border border-white/25 px-3 py-2">
                          <FileText className="w-5 h-5 text-white shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">
                              {msg.attachment.name}
                            </p>
                            <p className="text-[10px] text-white/80">
                              PDF · {formatFileSizeLabel(msg.attachment.sizeBytes)}
                            </p>
                          </div>
                        </div>
                      ) : msg.attachment?.kind === 'video' ? (
                        <div className="mb-2 space-y-1.5">
                          <video
                            src={msg.attachment.dataUrl}
                            controls
                            playsInline
                            className="max-h-52 w-full rounded-2xl border border-white/20 bg-black/20"
                          />
                          <p className="text-[11px] text-white/85 truncate">
                            {msg.attachment.name} · {formatFileSizeLabel(msg.attachment.sizeBytes)}
                          </p>
                        </div>
                      ) : msg.imagePreview ? (
                        <img
                          src={msg.imagePreview}
                          alt="Uploaded attachment"
                          className="mb-2 max-h-56 rounded-2xl object-contain border border-white/20"
                        />
                      ) : null}

                      {isUser ? (
                        <p className="whitespace-pre-wrap">{msg.text}</p>
                      ) : isCreatingImagePlaceholder ? (
                        <div
                          role="status"
                          aria-label="Yuki is creating an image"
                          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600"
                        >
                          <span>Creating image</span>
                          <YukiTypingDots size="md" tone="indigo" />
                        </div>
                      ) : msg.text ? (
                        <div className={msg.isError ? 'text-rose-600 text-sm' : ''}>
                          <FormattedYukiText text={msg.text} />
                        </div>
                      ) : (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.18, ease: 'easeOut' }}
                          role="status"
                          aria-label="Yuki is typing"
                          className="inline-flex items-center"
                        >
                          <YukiTypingDots size="md" tone="slate" />
                        </motion.div>
                      )}

                      {msg.generatedImageUrl && (
                        <div className="mt-2.5 rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 max-w-sm">
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: msg.generatedImageUrl!,
                                prompt: msg.generatedImagePrompt || 'Yuki Artwork'
                              })
                            }
                            className="block w-full cursor-pointer"
                          >
                            <img
                              src={msg.generatedImageUrl}
                              alt={msg.generatedImagePrompt || 'Generated by Yuki'}
                              className="w-full h-auto block"
                            />
                          </button>
                          <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-200 bg-white">
                            <span className="text-[11px] text-slate-500 truncate">
                              {msg.generatedImagePrompt || 'Created by Yuki'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void downloadArtworkAsPng(
                                  msg.generatedImageUrl!,
                                  msg.generatedImagePrompt || 'yuki-art'
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-white shrink-0 transition cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              PNG
                            </button>
                          </div>
                        </div>
                      )}

                      {!isUser &&
                        msg.text &&
                        !msg.isError &&
                        !(isStreaming && msg.id === messages[messages.length - 1]?.id) && (
                          <div className="flex items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (isYukiSpeaking) stopYukiSpeaking();
                                else void speakAsYuki(msg.text, msg.emotion || yukiEmotion);
                              }}
                              aria-label="Listen to Ruuhhhhiiii"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                            >
                              {isYukiSpeaking ? (
                                <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5" />
                              )}
                              <span>{isYukiSpeaking ? 'Stop' : 'Listen'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopyText(msg.id, msg.text)}
                              aria-label="Copy reply"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Clean Light Solid Bottom Composer Box */}
      {!voiceCallActive && (
        <motion.footer
          initial={false}
          animate={{
            opacity: showEntryIntro ? 0 : 1,
            y: showEntryIntro ? 18 : 0
          }}
          transition={{ duration: 0.46, delay: showEntryIntro ? 0 : 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-20 shrink-0 px-3 sm:px-5 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-2"
        >
          <div className="max-w-2xl mx-auto space-y-2">
            <AnimatePresence>
              {micError && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-700"
                >
                  <span>{micError}</span>
                  <button
                    type="button"
                    onClick={() => setMicError(null)}
                    className="p-1 text-rose-500 hover:text-rose-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {(isRecording || isTranscribing) && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white border border-blue-200 px-3.5 py-2.5 shadow-sm"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isTranscribing ? (
                      <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                    ) : (
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse shrink-0" />
                    )}
                    <span className="text-xs font-medium text-slate-800 truncate">
                      {isTranscribing ? 'Transcribing...' : 'Ruuhhhhiiii hears you'}
                    </span>
                    {isRecording && (
                      <div className="w-20 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all duration-75"
                          style={{ width: `${Math.max(10, Math.round(voiceLevel * 100))}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {isRecording && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={cancelRecordingNow}
                        className="px-2.5 py-1 rounded-full text-xs text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={finishRecordingNow}
                        className="px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {attachedFile && (
              <div className="flex items-center gap-2 px-1">
                {attachedFile.kind === 'image' ? (
                  <div className="relative inline-block">
                    <img
                      src={attachedFile.dataUrl}
                      alt={attachedFile.name}
                      className="h-14 w-14 rounded-xl object-cover border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => setAttachedFile(null)}
                      aria-label="Remove attachment"
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 flex items-center justify-center text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div className="relative inline-flex items-center gap-2.5 rounded-2xl bg-white border border-slate-200 pl-3 pr-8 py-2 shadow-xs max-w-xs">
                    {attachedFile.kind === 'pdf' ? (
                      <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center shrink-0">
                        <Film className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {attachedFile.name}
                      </p>
                      <p className="text-[11px] text-slate-500 uppercase">
                        {attachedFile.kind} · {formatFileSizeLabel(attachedFile.sizeBytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttachedFile(null)}
                      aria-label="Remove attachment"
                      className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-slate-900 flex items-center justify-center text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <div
              className={`rounded-[28px] bg-white border transition-colors px-3 py-2 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.12)] ${
                imageGenMode
                  ? 'border-indigo-400'
                  : 'border-slate-200 focus-within:border-blue-400'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf,.pdf,video/mp4,video/webm,video/quicktime,video/*"
                onChange={handleAttachFile}
                className="hidden"
              />

              <textarea
                ref={textareaRef}
                rows={1}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={
                  imageGenMode
                    ? 'Describe an image for Ruuhhhhiiii...'
                    : awaitingNameReply
                    ? 'Type your name...'
                    : 'Message Ruuhhhhiiii'
                }
                className="w-full bg-transparent resize-none px-2.5 pt-1 pb-2 text-[15px] text-slate-900 placeholder-slate-400 focus:outline-none max-h-32 leading-relaxed"
              />

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Attach image, PDF, or video"
                    title="Attach image, PDF, or video"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
                  >
                    <Plus className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setImageGenMode((prev) => !prev);
                      setAttachedFile(null);
                    }}
                    aria-label="Create image with Ruuhhhhiiii"
                    title="Create image"
                    className={`h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium transition cursor-pointer ${
                      imageGenMode
                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    {imageGenMode ? <Wand2 className="w-4 h-4" /> : <ImagePlus className="w-4 h-4" />}
                    <span>Image</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleMicDictation}
                    aria-label={isRecording ? 'Stop microphone' : 'Speak to Ruuhhhhiiii'}
                    title={isRecording ? 'Stop listening' : 'Voice input'}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                      isRecording
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-5 h-5" />}
                  </button>

                  {isStreaming || isGeneratingImage ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      aria-label="Stop response"
                      className="w-10 h-10 rounded-full bg-slate-900 text-white flex items-center justify-center hover:bg-slate-800 transition cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                    </button>
                  ) : canSubmit ? (
                    <button
                      type="button"
                      onClick={() => void sendMessage()}
                      aria-label="Send message"
                      className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 transition cursor-pointer"
                    >
                      <ArrowUp className="w-5 h-5" />
                    </button>
                  ) : YUKI_LIVE_TEMPORARILY_DISABLED ? (
                    <button
                      type="button"
                      onClick={() => showToast('Ruuhhhhiiii Live is temporarily disabled.', 'info')}
                      aria-disabled="true"
                      aria-label="Ruuhhhhiiii Live temporarily disabled"
                      title="Ruuhhhhiiii Live is temporarily disabled"
                      className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center opacity-70 cursor-not-allowed"
                    >
                      <AudioLines className="w-5 h-5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={toggleVoiceCallMode}
                      aria-label="Live with Ruuhhhhiiii"
                      title="Live with Ruuhhhhiiii"
                      className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 via-indigo-500 to-sky-500 text-white flex items-center justify-center shadow-[0_4px_14px_rgba(37,99,235,0.35)] hover:brightness-105 transition cursor-pointer"
                    >
                      <AudioLines className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.footer>
      )}

      {/* Clean Light Solid Slide-Over Drawer */}
      <AnimatePresence>
        {isDrawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDrawerOpen(false)}
              className="sapro-modal-backdrop-blur fixed inset-0 z-40 bg-slate-900/42"
            />
            <motion.aside
              initial={{ x: '-100%', filter: 'blur(12px)' }}
              animate={{ x: 0, filter: 'blur(0px)' }}
              exit={{ x: '-100%', filter: 'blur(10px)' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="fixed inset-y-0 left-0 z-50 w-[82%] max-w-xs bg-white/94 backdrop-blur-2xl border-r border-slate-200 flex flex-col pt-[max(1rem,env(safe-area-inset-top))] pb-6 px-4 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4">
                <div className="flex items-center gap-2.5">
                  <YukiLiveAvatar state="idle" emotion={yukiEmotion} size="compact" showOnlineDot />
                  <div className="flex flex-col">
                    <span className="text-base font-semibold text-slate-900 leading-tight">
                      Ruuhhhhiiii
                    </span>
                    <span className="text-[11px] font-medium text-emerald-600 leading-tight">
                      online
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleStartNewChat}
                className="w-full flex items-center gap-2.5 rounded-full bg-[#F1F5F9] hover:bg-slate-200 px-4 py-2.5 text-sm font-medium text-slate-900 transition cursor-pointer"
              >
                <SquarePen className="w-4 h-4 text-blue-600" />
                <span>New chat</span>
              </button>

              <div className="mt-5 flex-1 min-h-0 overflow-y-auto space-y-1.5">
                {loadingHistory ? (
                  <div className="flex items-center justify-center py-8 text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin" />
                  </div>
                ) : userChats.length === 0 ? (
                  <p className="px-2 py-4 text-xs text-slate-500">
                    Start a fresh conversation with Ruuhhhhiiii.
                  </p>
                ) : (
                  userChats.map((chat) => {
                    const isCurrent = chat.id === activeChatId;
                    return (
                      <div
                        key={chat.id}
                        onClick={() => void handleOpenChat(chat)}
                        className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm cursor-pointer transition ${
                          isCurrent
                            ? 'bg-blue-50 text-blue-700 font-medium'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <span className="truncate flex-1 text-[13px]">{chat.title}</span>
                        <button
                          type="button"
                          onClick={(e) => void handleDeleteOwnChat(chat.id, e)}
                          aria-label="Delete chat"
                          className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
                {hasMoreChats && !loadingHistory && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => void handleLoadMoreChats()}
                      disabled={loadingMoreChats}
                      className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition cursor-pointer disabled:opacity-60"
                    >
                      {loadingMoreChats && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{loadingMoreChats ? 'Loading...' : 'Load older chats'}</span>
                    </button>
                  </div>
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Lightbox */}
      <AnimatePresence>
        {lightboxImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxImage(null)}
            className="sapro-modal-backdrop-blur fixed inset-0 z-50 bg-slate-950/78 flex flex-col items-center justify-center p-4 gap-4"
          >
            <img
              src={lightboxImage.url}
              alt={lightboxImage.prompt}
              onClick={(e) => e.stopPropagation()}
              className="sapro-modal-blur-enter max-w-full max-h-[78vh] rounded-2xl border border-white/15 shadow-2xl"
            />
            <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => void downloadArtworkAsPng(lightboxImage.url, lightboxImage.prompt)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG
              </button>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 text-white text-xs font-medium hover:bg-white/25 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

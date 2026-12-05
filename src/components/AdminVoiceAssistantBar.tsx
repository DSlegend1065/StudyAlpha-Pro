import React, { useState, useRef, useEffect } from 'react';
import {
  Mic,
  Square,
  Sparkles,
  Loader2,
  X,
  CheckCircle2,
  Send,
  Keyboard
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export interface AdminVoiceCatalogTarget {
  id: string;
  title: string;
  batchKey: string;
  batchLabel: string;
  allowedSubFolders: string[];
}

export interface AdminVoiceCatalogSubFolder {
  id: string;
  title: string;
}

export interface AdminVoiceSelectionResult {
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

interface AdminVoiceAssistantBarProps {
  targets: AdminVoiceCatalogTarget[];
  subFolders: AdminVoiceCatalogSubFolder[];
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  onApplySelection: (result: AdminVoiceSelectionResult) => void;
  showToast: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

const EXAMPLE_COMMANDS = [
  'Aarambh Physics Lecture 5 Light',
  'Udaan Maths Notes Chapter 2',
  'Project 45 Chemistry Q&A',
  'Live class Abhay Biology 7 PM'
];

const MAX_RECORDING_SECONDS = 20;

function pickSupportedAudioMimeType(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return 'audio/webm';
  }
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
      // ignore unsupported check
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('Recorded audio buffer was empty.'));
        return;
      }
      resolve(base64);
    };
    reader.readAsDataURL(blob);
  });
}

export const AdminVoiceAssistantBar: React.FC<AdminVoiceAssistantBarProps> = ({
  targets,
  subFolders,
  soundEnabled,
  hapticsEnabled,
  onApplySelection,
  showToast
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showTextBox, setShowTextBox] = useState(false);
  const [textCommand, setTextCommand] = useState('');
  const [lastResult, setLastResult] = useState<AdminVoiceSelectionResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  const cleanupRecordingResources = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      cleanupRecordingResources();
    };
  }, []);

  const sendToAiRouter = async (payload: {
    audioBase64?: string;
    mimeType?: string;
    textCommand?: string;
  }) => {
    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const resp = await fetch('/api/ai/admin-voice-select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          targets,
          subFolders
        })
      });
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const data = ct.includes('application/json') ? await resp.json().catch(() => null) : null;
      if (!resp.ok || !data) {
        const msg =
          data?.message ||
          (!ct.includes('application/json')
            ? 'AI voice assistant requires the live backend server.'
            : `AI voice selection failed (HTTP ${resp.status}).`);
        setErrorMessage(msg);
        showToast(msg, 'error');
        return;
      }

      const result = data as AdminVoiceSelectionResult;
      setLastResult(result);
      onApplySelection(result);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
    } catch (err: any) {
      const msg = err?.message || 'Could not reach AI voice assistant.';
      setErrorMessage(msg);
      showToast(msg, 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const stopRecording = (cancel = false) => {
    cancelledRef.current = cancel;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupRecordingResources();
        setIsRecording(false);
      }
    } else {
      cleanupRecordingResources();
      setIsRecording(false);
    }
  };

  const startRecording = async () => {
    if (isProcessing) return;
    setErrorMessage(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setShowTextBox(true);
      const msg = 'Microphone recording is not supported in this browser. Type your command below instead.';
      setErrorMessage(msg);
      showToast(msg, 'info');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelledRef.current;
        const recordedMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: recordedMime });
        chunksRef.current = [];
        cleanupRecordingResources();
        setIsRecording(false);
        setRecordingSeconds(0);

        if (wasCancelled) return;
        if (blob.size < 400) {
          const msg = 'Recording was too short. Tap the mic and speak clearly.';
          setErrorMessage(msg);
          showToast(msg, 'info');
          return;
        }

        try {
          const audioBase64 = await blobToBase64(blob);
          await sendToAiRouter({ audioBase64, mimeType: recordedMime });
        } catch (err: any) {
          const msg = err?.message || 'Failed to encode voice recording.';
          setErrorMessage(msg);
          showToast(msg, 'error');
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      playSound('pop', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);

      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setRecordingSeconds(elapsed);
        if (elapsed >= MAX_RECORDING_SECONDS) {
          stopRecording(false);
        }
      }, 250);
    } catch (err: any) {
      cleanupRecordingResources();
      setIsRecording(false);
      setShowTextBox(true);
      const isDenied =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      const msg = isDenied
        ? 'Microphone permission was blocked. Allow mic access or type what you want to add below.'
        : 'Could not access microphone. You can type your command below instead.';
      setErrorMessage(msg);
      showToast(msg, 'error');
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textCommand.trim();
    if (!trimmed || isProcessing) return;
    playSound('click', soundEnabled);
    await sendToAiRouter({ textCommand: trimmed });
  };

  const formatTimer = (sec: number) => `00:${String(sec).padStart(2, '0')}`;

  return (
    <div className="rounded-[22px] border border-sky-500/30 bg-gradient-to-br from-sky-500/[0.09] via-indigo-500/[0.06] to-amber-500/[0.07] p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-11 h-11 rounded-[15px] flex items-center justify-center shrink-0 transition ${
              isRecording
                ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/35 animate-pulse'
                : 'bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-md shadow-sky-500/25'
            }`}
          >
            {isProcessing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Mic className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                AI Voice Quick-Select
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-[10px] font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                <Sparkles className="w-3 h-3" />
                English / Hindi / Hinglish
              </span>
            </div>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
              {isRecording
                ? 'Listening... Say the batch, subject, folder type & title (e.g. "Aarambh Physics Lecture 5").'
                : isProcessing
                ? 'Understanding your voice command and selecting the exact batch & folder...'
                : 'Tap the mic and say what you want to add — AI automatically picks the batch, subject, folder & title.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isRecording ? (
            <>
              <button
                type="button"
                disabled={isProcessing}
                onClick={startRecording}
                className="liquid-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-extrabold shadow-md shadow-sky-500/25 cursor-pointer disabled:opacity-50 min-h-[42px]"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Selecting...</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>Speak to Select</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowTextBox((v) => !v)}
                className={`liquid-btn inline-flex items-center gap-1.5 px-3 py-2.5 rounded-full text-xs font-bold cursor-pointer min-h-[42px] ${
                  showTextBox
                    ? 'bg-sky-500/15 border border-sky-500/40 text-sky-700 dark:text-sky-300'
                    : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                }`}
                title="Type a quick AI command"
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Type</span>
              </button>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-rose-500/15 border border-rose-500/35 text-xs font-mono font-extrabold text-rose-600 dark:text-rose-300">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                {formatTimer(recordingSeconds)}
              </span>
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-rose-600 text-white text-xs font-extrabold shadow-md shadow-rose-500/30 cursor-pointer min-h-[42px]"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Done</span>
              </button>
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="liquid-btn p-2.5 rounded-full liquid-acrylic-tile text-[#5A6275] dark:text-[#9AA3B8] hover:text-rose-500 cursor-pointer min-h-[42px]"
                title="Cancel recording"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Optional quick-type command bar */}
      {showTextBox && (
        <form onSubmit={handleTextSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={textCommand}
            onChange={(e) => setTextCommand(e.target.value)}
            disabled={isProcessing}
            placeholder='Try: "Udaan batch Physics Lecture 4 Electricity" or "Abhay Maths Notes"'
            className="flex-1 rounded-full liquid-acrylic-input px-4 py-2.5 text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[40px]"
          />
          <button
            type="submit"
            disabled={isProcessing || !textCommand.trim()}
            className="liquid-btn inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-sky-500 text-white text-xs font-extrabold cursor-pointer disabled:opacity-45 min-h-[40px]"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Auto-Select</span>
          </button>
        </form>
      )}

      {/* Tappable quick examples when idle */}
      {!isRecording && !lastResult && !errorMessage && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-bold text-[#5A6275] dark:text-[#9AA3B8] mr-1">
            Try saying:
          </span>
          {EXAMPLE_COMMANDS.map((example) => (
            <button
              key={example}
              type="button"
              disabled={isProcessing}
              onClick={() => {
                setTextCommand(example);
                void sendToAiRouter({ textCommand: example });
              }}
              className="no-liquid px-2.5 py-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] hover:bg-sky-500/15 border border-black/[0.06] dark:border-white/[0.08] text-[11px] font-semibold text-[#14171F] dark:text-[#E2E8F0] transition cursor-pointer disabled:opacity-50"
            >
              “{example}”
            </button>
          ))}
        </div>
      )}

      {/* AI Confirmation Banner */}
      {lastResult && (
        <div className="flex items-start justify-between gap-3 rounded-[16px] bg-emerald-500/12 border border-emerald-500/35 px-3.5 py-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                {lastResult.summary}
              </p>
              <p className="text-[11px] text-[#5A6275] dark:text-[#9AA3B8] truncate">
                Heard: “{lastResult.transcript}”
                {lastResult.suggestedTitle ? ` • Title set: “${lastResult.suggestedTitle}”` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastResult(null)}
            className="no-liquid p-1 text-[#5A6275] hover:text-[#14171F] dark:text-[#9AA3B8] dark:hover:text-white cursor-pointer shrink-0"
            aria-label="Dismiss AI confirmation"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Error feedback */}
      {errorMessage && (
        <div className="flex items-center justify-between gap-3 rounded-[14px] bg-rose-500/12 border border-rose-500/35 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="no-liquid p-1 cursor-pointer shrink-0"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

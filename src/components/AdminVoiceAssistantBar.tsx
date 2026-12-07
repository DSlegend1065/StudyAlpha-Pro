import React, { useState, useRef, useEffect } from 'react';
import {
  Mic,
  MicOff,
  Square,
  Sparkles,
  Loader2,
  X,
  CheckCircle2,
  Send,
  Keyboard,
  Radio,
  Volume2
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  LiveVoiceClient,
  resolveLiveVoiceApiBase,
  type LiveVoiceName,
  type LiveVoiceOptionItem,
  type LiveVoiceStatus
} from '../utils/liveVoiceClient';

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

const DEFAULT_LIVE_VOICES: LiveVoiceOptionItem[] = [
  {
    id: 'yuki',
    label: 'Yuki (Polite & Romantic Sweet Voice)',
    tone: 'Soft, sweet, cute high-pitched polite & romantic voice in pure Hindi',
    defaultLanguage: 'Hindi'
  },
  {
    id: 'hana',
    label: 'Hana (Cute Polite & Romantic Voice)',
    tone: 'Cute, sparkling, high-pitched polite & romantic young girl voice in pure Hindi',
    defaultLanguage: 'Hindi'
  },
  {
    id: 'ananya',
    label: 'Ananya (Upbeat Hindi Female)',
    tone: 'Clear, lively, natural Hindi female voice',
    defaultLanguage: 'Hindi'
  },
  {
    id: 'aarav',
    label: 'Aarav (Upbeat Hindi Male)',
    tone: 'Crisp, energetic, friendly Hindi male voice',
    defaultLanguage: 'Hindi'
  },
  {
    id: 'rhea',
    label: 'Rhea (Bright Hinglish & English)',
    tone: 'Bright, positive, fast Hinglish voice',
    defaultLanguage: 'Hinglish'
  }
];

export const AdminVoiceAssistantBar: React.FC<AdminVoiceAssistantBarProps> = ({
  targets,
  subFolders,
  soundEnabled,
  hapticsEnabled,
  onApplySelection,
  showToast
}) => {
  const [isProcessingText, setIsProcessingText] = useState(false);
  const [showTextBox, setShowTextBox] = useState(false);
  const [textCommand, setTextCommand] = useState('');
  const [lastResult, setLastResult] = useState<AdminVoiceSelectionResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Real-time hands-free Live Voice state
  const [liveStatus, setLiveStatus] = useState<LiveVoiceStatus>('idle');
  const [liveVoices, setLiveVoices] = useState<LiveVoiceOptionItem[]>(DEFAULT_LIVE_VOICES);
  const [selectedVoice, setSelectedVoice] = useState<LiveVoiceName>('yuki');
  const [isLiveMuted, setIsLiveMuted] = useState(false);
  const [isAssistantSpeaking, setIsAssistantSpeaking] = useState(false);
  const [liveMicLevel, setLiveMicLevel] = useState(0);
  const [liveUserTranscript, setLiveUserTranscript] = useState('');
  const [liveAssistantTranscript, setLiveAssistantTranscript] = useState('');

  const liveClientRef = useRef<LiveVoiceClient | null>(null);
  const onApplySelectionRef = useRef(onApplySelection);
  onApplySelectionRef.current = onApplySelection;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const hapticsEnabledRef = useRef(hapticsEnabled);
  hapticsEnabledRef.current = hapticsEnabled;

  const isLiveActive = liveStatus === 'connecting' || liveStatus === 'live';
  const activeVoiceOption =
    liveVoices.find((v) => v.id === selectedVoice) || DEFAULT_LIVE_VOICES[0];
  const activeVoiceShortName = activeVoiceOption.label.split(' ')[0] || 'Hana';

  useEffect(() => {
    let active = true;
    const apiBase = resolveLiveVoiceApiBase();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    fetch(`${apiBase}/api/ai/live-voices`, { signal: controller.signal })
      .then((r) => {
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        return r.ok && ct.includes('application/json') ? r.json() : null;
      })
      .then((data) => {
        if (!active || !data || !Array.isArray(data.voices) || data.voices.length === 0) return;
        setLiveVoices(data.voices as LiveVoiceOptionItem[]);
      })
      .catch(() => {
        // fallback to default catalog
      })
      .finally(() => {
        window.clearTimeout(timer);
      });
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const handlePageHide = () => {
      LiveVoiceClient.stopAllActive();
      liveClientRef.current = null;
    };
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      LiveVoiceClient.stopAllActive();
      liveClientRef.current = null;
    };
  }, []);

  const sendTypedCommandToRouter = async (commandText: string) => {
    setIsProcessingText(true);
    setErrorMessage(null);
    let timer: number | null = null;
    try {
      const apiBase = resolveLiveVoiceApiBase();
      const controller = new AbortController();
      timer = window.setTimeout(() => controller.abort(), 14000);
      const resp = await fetch(`${apiBase}/api/ai/admin-voice-select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          textCommand: commandText,
          targets,
          subFolders
        })
      });
      window.clearTimeout(timer);
      timer = null;
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const data = ct.includes('application/json') ? await resp.json().catch(() => null) : null;
      if (!resp.ok || !data) {
        const msg =
          data?.message ||
          (!ct.includes('application/json')
            ? 'AI voice assistant requires the live backend server.'
            : `Auto-selection failed (HTTP ${resp.status}).`);
        setErrorMessage(msg);
        showToast(msg, 'error');
        return;
      }

      const result = data as AdminVoiceSelectionResult;
      setLastResult(result);
      onApplySelectionRef.current(result);
      playSound('success', soundEnabledRef.current);
      triggerHaptic('success', hapticsEnabledRef.current);
    } catch (err: any) {
      if (timer !== null) window.clearTimeout(timer);
      const msg =
        err?.name === 'AbortError'
          ? 'AI folder selection timed out. Please try your command again.'
          : err?.message || 'Could not reach AI voice assistant.';
      setErrorMessage(msg);
      showToast(msg, 'error');
    } finally {
      if (timer !== null) window.clearTimeout(timer);
      setIsProcessingText(false);
    }
  };

  const stopLiveVoice = () => {
    // Hard privacy stop: terminate active client AND any lingering mic streams across all instances
    if (liveClientRef.current) {
      liveClientRef.current.disconnect();
      liveClientRef.current = null;
    }
    LiveVoiceClient.stopAllActive();
    setLiveStatus('idle');
    setIsLiveMuted(false);
    setIsAssistantSpeaking(false);
    setLiveMicLevel(0);
    setLiveUserTranscript('');
    setLiveAssistantTranscript('');
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const startLiveVoice = async (voiceOverride?: LiveVoiceName) => {
    // CRITICAL PRIVACY FIX: Always tear down any existing live client & microphone BEFORE starting a new one
    // (prevents zombie background microphones when switching voices or restarting)
    if (liveClientRef.current) {
      liveClientRef.current.disconnect();
      liveClientRef.current = null;
    }
    LiveVoiceClient.stopAllActive();

    const voiceToUse = voiceOverride || selectedVoice;
    setErrorMessage(null);
    setLiveUserTranscript('');
    setLiveAssistantTranscript('');
    setIsLiveMuted(false);
    setIsAssistantSpeaking(false);
    setLiveMicLevel(0);

    let client: LiveVoiceClient;
    client = new LiveVoiceClient({
      onStatusChange: (nextStatus) => {
        if (liveClientRef.current !== client) return;
        setLiveStatus(nextStatus);
        if (nextStatus === 'live') {
          playSound('success', soundEnabledRef.current);
          triggerHaptic('medium', hapticsEnabledRef.current);
        }
      },
      onAutoSelection: (selection) => {
        if (liveClientRef.current !== client) return;
        // Directly & automatically apply selection into Admin form with zero manual clicks
        setLastResult(selection);
        onApplySelectionRef.current(selection);
        playSound('success', soundEnabledRef.current);
        triggerHaptic('success', hapticsEnabledRef.current);
      },
      onInputTranscript: (text, finished) => {
        if (liveClientRef.current !== client) return;
        setLiveUserTranscript((prev) => {
          if (finished) return text.trim() || prev;
          return `${prev}${text}`.trimStart();
        });
      },
      onOutputTranscript: (text, finished) => {
        if (liveClientRef.current !== client) return;
        setLiveAssistantTranscript((prev) => {
          if (finished) return text.trim() || prev;
          return `${prev}${text}`.trimStart();
        });
      },
      onTurnComplete: () => {
        if (liveClientRef.current !== client) return;
        setIsAssistantSpeaking(false);
      },
      onInterrupted: () => {
        if (liveClientRef.current !== client) return;
        setIsAssistantSpeaking(false);
      },
      onSpeakingChange: (speaking) => {
        if (liveClientRef.current !== client) return;
        setIsAssistantSpeaking(speaking);
      },
      onMicLevel: (level) => {
        if (liveClientRef.current !== client) return;
        setLiveMicLevel(level);
      },
      onError: (msg) => {
        if (liveClientRef.current !== client) return;
        setErrorMessage(msg);
        showToast(msg, 'error');
      }
    });

    liveClientRef.current = client;
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);

    await client.connect({
      voiceName: voiceToUse,
      context: {
        targets: targets.map((t) => ({
          id: t.id,
          title: t.title,
          batchKey: t.batchKey,
          batchLabel: t.batchLabel,
          allowedSubFolders: t.allowedSubFolders
        })),
        subFolders: subFolders.map((f) => ({
          id: f.id,
          title: f.title
        }))
      }
    });
  };

  const handleVoiceChange = (nextVoice: LiveVoiceName) => {
    setSelectedVoice(nextVoice);
    if (isLiveActive) {
      void startLiveVoice(nextVoice);
    }
  };

  const toggleLiveMute = () => {
    const nextMuted = !isLiveMuted;
    setIsLiveMuted(nextMuted);
    liveClientRef.current?.setMuted(nextMuted);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textCommand.trim();
    if (!trimmed || isProcessingText) return;
    playSound('click', soundEnabled);

    if (liveStatus === 'live' && liveClientRef.current) {
      setLiveUserTranscript(trimmed);
      setLiveAssistantTranscript('');
      liveClientRef.current.sendText(trimmed);
      setTextCommand('');
      return;
    }

    await sendTypedCommandToRouter(trimmed);
    setTextCommand('');
  };

  return (
    <div className="rounded-[22px] border border-sky-500/30 bg-gradient-to-br from-sky-500/[0.09] via-indigo-500/[0.06] to-amber-500/[0.07] p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-11 h-11 rounded-[15px] flex items-center justify-center shrink-0 transition ${
              liveStatus === 'live'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/35'
                : 'bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-md shadow-sky-500/25'
            }`}
          >
            {isProcessingText || liveStatus === 'connecting' ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : liveStatus === 'live' ? (
              <Radio className="w-5 h-5 animate-pulse" />
            ) : (
              <Mic className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                AI Live Voice Assistant
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-[10px] font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                <Sparkles className="w-3 h-3" />
                Auto-Selects Hands-Free
              </span>
              {liveStatus === 'live' && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                  {activeVoiceShortName} Live
                </span>
              )}
            </div>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] mt-0.5">
              {liveStatus === 'connecting'
                ? `Connecting ${activeVoiceShortName}...`
                : liveStatus === 'live'
                ? isAssistantSpeaking
                  ? `${activeVoiceShortName} is speaking — talk anytime to interrupt or give the next command.`
                  : isLiveMuted
                  ? 'Live session active (microphone muted).'
                  : 'Just speak naturally in Hindi, Hinglish, or English — batch, subject, folder & title select automatically.'
                : 'Start Live Voice and speak naturally — AI recognizes and selects your batch, subject, folder & title automatically.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={selectedVoice}
            onChange={(e) => handleVoiceChange(e.target.value as LiveVoiceName)}
            aria-label="Live assistant voice"
            title={activeVoiceOption.tone}
            className="rounded-full liquid-acrylic-input px-3 py-2 text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] min-h-[42px] cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          >
            {liveVoices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>

          {!isLiveActive ? (
            <>
              <button
                type="button"
                disabled={isProcessingText}
                onClick={() => {
                  void startLiveVoice();
                }}
                className="liquid-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white text-xs font-extrabold shadow-md shadow-emerald-600/25 cursor-pointer disabled:opacity-50 min-h-[42px]"
              >
                <Radio className="w-4 h-4" />
                <span>Start Live Voice</span>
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
              <button
                type="button"
                onClick={toggleLiveMute}
                disabled={liveStatus !== 'live'}
                className={`liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full text-xs font-extrabold cursor-pointer min-h-[42px] disabled:opacity-50 ${
                  isLiveMuted
                    ? 'bg-amber-500/20 border border-amber-500/40 text-amber-700 dark:text-amber-300'
                    : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                }`}
              >
                {isLiveMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{isLiveMuted ? 'Unmute' : 'Mute'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowTextBox((v) => !v)}
                className={`liquid-btn inline-flex items-center gap-1.5 px-3 py-2.5 rounded-full text-xs font-bold cursor-pointer min-h-[42px] ${
                  showTextBox
                    ? 'bg-sky-500/15 border border-sky-500/40 text-sky-700 dark:text-sky-300'
                    : 'liquid-acrylic-tile text-[#14171F] dark:text-[#F2F4F8]'
                }`}
                title="Send text to live session"
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Type</span>
              </button>

              <button
                type="button"
                onClick={stopLiveVoice}
                className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-rose-600 text-white text-xs font-extrabold shadow-md shadow-rose-500/30 cursor-pointer min-h-[42px]"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>End Live</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Voice Real-Time Activity Panel (Fully Hands-Free Auto-Select) */}
      {isLiveActive && (
        <div className="rounded-[16px] border border-emerald-500/30 bg-white/75 dark:bg-black/30 px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="flex items-end gap-0.5 h-4" aria-hidden="true">
                {[0.35, 0.7, 1, 0.65, 0.4].map((scale, idx) => {
                  const activeBoost = isAssistantSpeaking
                    ? 0.75
                    : isLiveMuted
                    ? 0.1
                    : Math.max(0.18, liveMicLevel);
                  const heightPx = Math.max(4, Math.min(16, Math.round(16 * scale * activeBoost)));
                  return (
                    <span
                      key={idx}
                      style={{ height: `${heightPx}px` }}
                      className={`w-1 rounded-full transition-all duration-100 ${
                        isAssistantSpeaking
                          ? 'bg-sky-500'
                          : isLiveMuted
                          ? 'bg-slate-400 dark:bg-zinc-600'
                          : 'bg-emerald-500'
                      }`}
                    />
                  );
                })}
              </div>
              <span className="text-xs font-bold text-[#14171F] dark:text-[#F2F4F8] inline-flex items-center gap-1.5">
                {isAssistantSpeaking ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>{activeVoiceShortName} speaking</span>
                  </>
                ) : liveStatus === 'connecting' ? (
                  <span>Connecting natural voice stream...</span>
                ) : isLiveMuted ? (
                  <span>Mic muted</span>
                ) : (
                  <span>Listening live — auto-select enabled ({activeVoiceShortName})</span>
                )}
              </span>
            </div>
          </div>

          {(liveUserTranscript || liveAssistantTranscript) && (
            <div className="space-y-1.5 text-xs border-t border-black/[0.06] dark:border-white/[0.08] pt-2">
              {liveUserTranscript && (
                <p className="text-[#14171F] dark:text-[#E2E8F0]">
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-300 mr-1.5">
                    You:
                  </span>
                  <span>{liveUserTranscript}</span>
                </p>
              )}
              {liveAssistantTranscript && (
                <p className="text-[#374151] dark:text-slate-300">
                  <span className="font-extrabold text-sky-700 dark:text-sky-300 mr-1.5">
                    {activeVoiceShortName}:
                  </span>
                  <span>{liveAssistantTranscript}</span>
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Optional quick-type command bar */}
      {showTextBox && (
        <form onSubmit={handleTextSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={textCommand}
            onChange={(e) => setTextCommand(e.target.value)}
            disabled={isProcessingText}
            placeholder={
              liveStatus === 'live'
                ? `Message ${activeVoiceShortName} live (auto-selects automatically)...`
                : 'Try: "Udaan batch Physics Lecture 4 Electricity" or "Abhay Maths Notes"'
            }
            className="flex-1 rounded-full liquid-acrylic-input px-4 py-2.5 text-xs text-[#14171F] dark:text-[#F2F4F8] placeholder-[#5A6275] dark:placeholder-[#9AA3B8] focus:ring-2 focus:ring-sky-500/35 focus:outline-none min-h-[40px]"
          />
          <button
            type="submit"
            disabled={isProcessingText || !textCommand.trim()}
            className="liquid-btn inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-sky-500 text-white text-xs font-extrabold cursor-pointer disabled:opacity-45 min-h-[40px]"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{liveStatus === 'live' ? 'Send Live' : 'Auto-Select'}</span>
          </button>
        </form>
      )}

      {/* Tappable quick examples when idle */}
      {!isLiveActive && !lastResult && !errorMessage && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-bold text-[#5A6275] dark:text-[#9AA3B8] mr-1">
            Try saying:
          </span>
          {EXAMPLE_COMMANDS.map((example) => (
            <button
              key={example}
              type="button"
              disabled={isProcessingText}
              onClick={() => {
                setTextCommand(example);
                void sendTypedCommandToRouter(example);
              }}
              className="no-liquid px-2.5 py-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] hover:bg-sky-500/15 border border-black/[0.06] dark:border-white/[0.08] text-[11px] font-semibold text-[#14171F] dark:text-[#E2E8F0] transition cursor-pointer disabled:opacity-50"
            >
              “{example}”
            </button>
          ))}
        </div>
      )}

      {/* AI Automatic Confirmation Banner */}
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

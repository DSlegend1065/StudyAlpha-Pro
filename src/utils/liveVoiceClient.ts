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

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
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

export class LiveVoiceClient {
  private static activeInstances = new Set<LiveVoiceClient>();

  /**
   * Hard privacy kill-switch: immediately terminates EVERY active LiveVoiceClient
   * instance, stops all microphone tracks, closes audio contexts, and closes sockets.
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
    // Also toggle hardware MediaStreamTrack.enabled so browser audio capture is silenced at the track level
    if (this.mediaStream) {
      this.mediaStream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    }
    if (muted && this.ws?.readyState === WebSocket.OPEN && this.ready) {
      try {
        this.ws.send(JSON.stringify({ type: 'audio_end' }));
      } catch {
        // ignore
      }
      this.callbacks.onMicLevel?.(0);
    }
  }

  public sendText(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed || !this.ws || this.ws.readyState !== WebSocket.OPEN || !this.ready) {
      return false;
    }
    this.clearPlaybackQueue();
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
    // Snappy 15ms burst lead with mathematically exact duration/rate chunk stitching (zero clicks/gaps)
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

  public async connect(options: {
    voiceName: LiveVoiceName;
    context?: LiveVoiceStartContext;
  }): Promise<void> {
    // Guarantee zero zombie/orphan microphones from any previous session before opening a new one
    LiveVoiceClient.stopAllActive();
    this.disconnect();

    const seq = ++this.connectSeq;
    this.closedManually = false;
    this.ready = false;
    this.muted = false;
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

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      // CRITICAL PRIVACY GUARD: if user clicked End Live while permission prompt / getUserMedia was pending,
      // immediately stop every hardware audio track and abort without ever opening WebSocket or AudioContext!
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
      const playbackCtx = new AudioCtx({
        sampleRate: OUTPUT_SAMPLE_RATE,
        latencyHint: 'interactive'
      });
      this.captureCtx = captureCtx;
      this.playbackCtx = playbackCtx;

      const isSweetAnimeVoice = options.voiceName === 'yuki' || options.voiceName === 'hana';
      this.playbackRate =
        options.voiceName === 'hana' ? 1.09 : options.voiceName === 'yuki' ? 1.06 : 1.0;

      // Silky vocal clarity chain: soft airy sparkle with smooth warmth for polite romantic tone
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

      await Promise.all([
        captureCtx.state === 'suspended' ? captureCtx.resume() : Promise.resolve(),
        playbackCtx.state === 'suspended' ? playbackCtx.resume() : Promise.resolve()
      ]);

      // CRITICAL PRIVACY GUARD #2: re-check cancellation after AudioContext resume await
      if (isCancelled()) {
        this.cleanupResources();
        return;
      }

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/ws/live-voice`;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (isCancelled() || this.ws !== ws) {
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
            voiceName: options.voiceName,
            context: options.context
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
          if (typeof msg.playbackRate === 'number' && Number.isFinite(msg.playbackRate)) {
            this.playbackRate = Math.max(0.85, Math.min(1.25, msg.playbackRate));
          }
          this.ready = true;
          this.startMicStreaming(seq);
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
          if (!isCancelled()) {
            this.cleanupResources();
            this.setStatus('idle');
          }
        }
      };

      ws.onerror = () => {
        if (isCancelled() || this.ws !== ws) return;
        this.callbacks.onError?.('Could not connect to the live voice server.');
        this.setStatus('error');
        this.cleanupResources();
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.cleanupResources();
        if (!isCancelled() && this.status !== 'error') {
          this.setStatus('idle');
        }
      };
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

  private startMicStreaming(seq: number): void {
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
    // 1024-sample buffer (~21ms at 48kHz) sends speech chunks 4x faster for instant server VAD trigger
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

  private cleanupResources(): void {
    this.ready = false;
    this.muted = true;
    LiveVoiceClient.activeInstances.delete(this);
    this.clearPlaybackQueue();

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
        if (ws.readyState === WebSocket.OPEN) {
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

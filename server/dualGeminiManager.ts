import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export const GEMINI_TRIAGE_MODEL = 'gemini-3.1-flash-lite';
export const GEMINI_ORCHESTRATOR_MODEL = 'gemini-4-hydrogen';
export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

export class GeminiManagerError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly model?: string;

  constructor(message: string, statusCode = 502, code = 'GEMINI_UPSTREAM_ERROR', model?: string) {
    super(message);
    this.name = 'GeminiManagerError';
    this.statusCode = statusCode;
    this.code = code;
    this.model = model;
  }
}

export interface DualRuntimeOptimizationResult {
  animationTier: 'full' | 'balanced' | 'calm';
  enableBackdropBlur: boolean;
  enableAmbientOrbs: boolean;
  viewportRootMargin: '60px 0px' | '140px 0px' | '240px 0px';
  prefetchBatchSize: number;
  notesSyncDebounceMs: number;
  healingDirectives: Array<{
    target: 'media' | 'notes' | 'images' | 'cache' | 'ui';
    action: string;
    reason: string;
  }>;
  aiPowered: true;
  modelsUsed: string[];
  triageNote: string;
}

export interface DualGlitchDiagnosisResult {
  recoveryAction: string;
  shouldDowngradeEffects: boolean;
  retryDelayMs: number;
  rootCause: string;
  aiPowered: true;
  modelsUsed: [typeof GEMINI_TRIAGE_MODEL, typeof GEMINI_ORCHESTRATOR_MODEL];
}

export interface AdminSystemAuditResult {
  overallHealth: 'optimal' | 'degraded' | 'attention_required';
  triageModelSummary: string;
  orchestratorModelAnalysis: string;
  recommendedActions: string[];
  driveBypassReadiness: string;
  modelsUsed: [typeof GEMINI_TRIAGE_MODEL, typeof GEMINI_ORCHESTRATOR_MODEL];
  generatedAt: number;
}

export interface DualGeminiTelemetry {
  configured: boolean;
  models: {
    triage: { id: string; role: string; calls: number; avgLatencyMs: number };
    orchestrator: { id: string; role: string; calls: number; avgLatencyMs: number };
  };
  cacheHits: number;
  totalFailures: number;
  lastSuccessAt: number | null;
  lastError: { code: string; message: string; statusCode: number; at: number } | null;
  recentEvents: Array<{
    at: number;
    pipeline: string;
    detail: string;
    ok: boolean;
  }>;
}

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const AI_CACHE_TTL_MS = 5 * 60 * 1000;
const ADMIN_AUDIT_CACHE_TTL_MS = 45 * 1000;
const RUNTIME_OPT_CACHE = new Map<string, CacheEntry<DualRuntimeOptimizationResult>>();
const RUNTIME_OPT_INFLIGHT = new Map<string, Promise<DualRuntimeOptimizationResult>>();
const ADMIN_AUDIT_CACHE = new Map<string, CacheEntry<AdminSystemAuditResult>>();
const ADMIN_AUDIT_INFLIGHT = new Map<string, Promise<AdminSystemAuditResult>>();

const stats = {
  triageCalls: 0,
  triageTotalMs: 0,
  orchestratorCalls: 0,
  orchestratorTotalMs: 0,
  cacheHits: 0,
  totalFailures: 0,
  lastSuccessAt: null as number | null,
  lastError: null as { code: string; message: string; statusCode: number; at: number } | null,
  recentEvents: [] as DualGeminiTelemetry['recentEvents'],
};

function recordEvent(pipeline: string, detail: string, ok: boolean): void {
  stats.recentEvents.unshift({
    at: Date.now(),
    pipeline,
    detail: detail.slice(0, 220),
    ok,
  });
  if (stats.recentEvents.length > 20) {
    stats.recentEvents.length = 20;
  }
}

function resolveConfiguredGeminiKey(): string {
  const raw = String(
    process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      process.env.API_KEY ||
      ''
  ).trim();
  const cleaned = raw.replace(/^["'`\s]+|["'`\s]+$/g, '');
  if (!cleaned || cleaned.toLowerCase().includes('placeholder')) return '';
  return cleaned;
}

export function isGeminiConfigured(): boolean {
  return Boolean(resolveConfiguredGeminiKey());
}

let cachedGenAIClient: GoogleGenAI | null = null;
let cachedGenAIApiKey = '';

function createGenAIClient(): GoogleGenAI {
  const apiKey = resolveConfiguredGeminiKey();
  if (!apiKey) {
    throw new GeminiManagerError(
      'GEMINI_API_KEY is not configured. Add a valid key in Settings > Secrets.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }
  if (cachedGenAIClient && cachedGenAIApiKey === apiKey) {
    return cachedGenAIClient;
  }
  cachedGenAIApiKey = apiKey;
  cachedGenAIClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedGenAIClient;
}

function classifyGeminiUpstreamError(err: unknown, model: string): GeminiManagerError {
  if (err instanceof GeminiManagerError) return err;
  const rawMsg =
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'Gemini API call failed';
  const lower = rawMsg.toLowerCase();

  let statusCode = 502;
  let code = 'GEMINI_UPSTREAM_ERROR';

  const statusMatch = rawMsg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  if (statusMatch?.[1]) {
    statusCode = Number(statusMatch[1]);
  }

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || statusCode === 400) {
    statusCode = 400;
    code = 'API_KEY_INVALID';
  } else if (lower.includes('permission_denied') || statusCode === 403) {
    statusCode = 403;
    code = 'PERMISSION_DENIED';
  } else if (lower.includes('not_found') || statusCode === 404) {
    statusCode = 404;
    code = 'NOT_FOUND';
  } else if (lower.includes('resource_exhausted') || lower.includes('quota') || statusCode === 429) {
    statusCode = 429;
    code = 'RESOURCE_EXHAUSTED';
  }

  return new GeminiManagerError(
    rawMsg.slice(0, 320),
    statusCode,
    code,
    model
  );
}

async function callWithRetry<T>(
  model: string,
  fn: () => Promise<T>,
  maxRetries = 2
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const classified = classifyGeminiUpstreamError(err, model);
      const isRetryable =
        classified.statusCode === 429 ||
        classified.statusCode === 500 ||
        classified.statusCode === 502 ||
        classified.statusCode === 503 ||
        classified.statusCode === 504;

      if (!isRetryable || attempt >= maxRetries) {
        stats.totalFailures += 1;
        stats.lastError = {
          code: classified.code,
          message: classified.message,
          statusCode: classified.statusCode,
          at: Date.now(),
        };
        throw classified;
      }

      const delayMs = 350 * Math.pow(2, attempt) + Math.floor(Math.random() * 150);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
}

function withGeminiTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new GeminiManagerError(`${label} timed out after ${ms}ms`, 504, 'GEMINI_TIMEOUT'));
    }, ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function runTriageModel<T>(
  pipelineName: string,
  systemInstruction: string,
  prompt: string,
  responseSchema: Record<string, unknown>
): Promise<T> {
  const ai = createGenAIClient();
  const started = Date.now();
  const res = await callWithRetry(
    GEMINI_TRIAGE_MODEL,
    () =>
      withGeminiTimeout(
        ai.models.generateContent({
          model: GEMINI_TRIAGE_MODEL,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        }),
        9_000,
        `triage:${pipelineName}`
      ),
    1
  );
  const elapsed = Date.now() - started;
  stats.triageCalls += 1;
  stats.triageTotalMs += elapsed;
  stats.lastSuccessAt = Date.now();
  const text = (res.text ?? '').trim();
  if (!text) {
    throw new GeminiManagerError('Triage model returned empty JSON.', 502, 'EMPTY_RESPONSE', GEMINI_TRIAGE_MODEL);
  }
  recordEvent(pipelineName, `Triage (${GEMINI_TRIAGE_MODEL}) completed in ${elapsed}ms`, true);
  return JSON.parse(text) as T;
}

async function runOrchestratorModel<T>(
  pipelineName: string,
  systemInstruction: string,
  prompt: string,
  responseSchema: Record<string, unknown>
): Promise<T> {
  const ai = createGenAIClient();
  const started = Date.now();
  // Try fast flash-lite first on tight deadline, or hydrogen with clean automatic failover so no admin/background pipeline ever hangs
  const candidates: Array<{ model: string; level: ThinkingLevel; timeoutMs: number }> = [
    { model: GEMINI_TRIAGE_MODEL, level: ThinkingLevel.LOW, timeoutMs: 9_000 },
    { model: GEMINI_ORCHESTRATOR_MODEL, level: ThinkingLevel.LOW, timeoutMs: 11_000 },
  ];

  let lastErr: unknown = null;
  for (const cand of candidates) {
    try {
      const res = await withGeminiTimeout(
        ai.models.generateContent({
          model: cand.model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
            thinkingConfig: { thinkingLevel: cand.level },
          },
        }),
        cand.timeoutMs,
        `orchestrator:${pipelineName}:${cand.model}`
      );
      const elapsed = Date.now() - started;
      stats.orchestratorCalls += 1;
      stats.orchestratorTotalMs += elapsed;
      stats.lastSuccessAt = Date.now();
      const text = (res.text ?? '').trim();
      if (!text) {
        throw new GeminiManagerError('Orchestrator model returned empty JSON.', 502, 'EMPTY_RESPONSE', cand.model);
      }
      recordEvent(pipelineName, `Orchestrator (${cand.model}) completed in ${elapsed}ms`, true);
      return JSON.parse(text) as T;
    } catch (err) {
      lastErr = err;
    }
  }

  const classified = classifyGeminiUpstreamError(lastErr, GEMINI_ORCHESTRATOR_MODEL);
  stats.totalFailures += 1;
  stats.lastError = {
    code: classified.code,
    message: classified.message,
    statusCode: classified.statusCode,
    at: Date.now(),
  };
  throw classified;
}

export function getDualGeminiManagerStatus(): DualGeminiTelemetry {
  return {
    configured: isGeminiConfigured(),
    models: {
      triage: {
        id: GEMINI_TRIAGE_MODEL,
        role: 'Fast Device Triage, Telemetry Classification & Anomaly Detection',
        calls: stats.triageCalls,
        avgLatencyMs: stats.triageCalls > 0 ? Math.round(stats.triageTotalMs / stats.triageCalls) : 0,
      },
      orchestrator: {
        id: GEMINI_ORCHESTRATOR_MODEL,
        role: 'Glitch Remediation, Library Diagnostics & System Health Planning',
        calls: stats.orchestratorCalls,
        avgLatencyMs:
          stats.orchestratorCalls > 0 ? Math.round(stats.orchestratorTotalMs / stats.orchestratorCalls) : 0,
      },
    },
    cacheHits: stats.cacheHits,
    totalFailures: stats.totalFailures,
    lastSuccessAt: stats.lastSuccessAt,
    lastError: stats.lastError,
    recentEvents: stats.recentEvents,
  };
}

/**
 * Dual-Gemini Runtime Optimizer (replaces pure heuristic when GEMINI_API_KEY is present):
 * Model A classifies hardware/network load. Model B produces tuned animation, buffer & healing directives.
 */
export async function optimizeRuntimeDualGemini(
  device: Record<string, unknown>,
  context: Record<string, unknown>,
  errors: unknown[]
): Promise<DualRuntimeOptimizationResult> {
  const optKey = JSON.stringify({
    mem: device.deviceMemoryGb ?? 'u',
    cores: device.hardwareConcurrency ?? 'u',
    conn: device.effectiveType ?? 'u',
    save: Boolean(device.saveData),
    touch: Boolean(device.isTouchDevice),
    reduced: Boolean(device.prefersReducedMotion),
    ui: context.uiMode ?? 'varom',
    hasErrors: errors.length > 0
  });

  if (errors.length === 0) {
    const cached = RUNTIME_OPT_CACHE.get(optKey);
    if (cached && cached.expiresAt > Date.now()) {
      stats.cacheHits += 1;
      return cached.value;
    }
  }

  const inflight = RUNTIME_OPT_INFLIGHT.get(optKey);
  if (inflight) {
    return inflight;
  }

  const task = (async (): Promise<DualRuntimeOptimizationResult> => {
    const triage = await runTriageModel<{
      hardwareClass: 'low_end' | 'mid_range' | 'high_end';
      networkClass: 'constrained' | 'standard' | 'fast';
      hasStorageOrUiPressure: boolean;
      triageNote: string;
    }>(
      'optimize-runtime',
      'Classify device RAM, CPU, network, and recent errors concisely as JSON.',
      JSON.stringify({ device, context, errors }),
      {
        type: Type.OBJECT,
        properties: {
          hardwareClass: { type: Type.STRING, enum: ['low_end', 'mid_range', 'high_end'] },
          networkClass: { type: Type.STRING, enum: ['constrained', 'standard', 'fast'] },
          hasStorageOrUiPressure: { type: Type.BOOLEAN },
          triageNote: { type: Type.STRING },
        },
        required: ['hardwareClass', 'networkClass', 'hasStorageOrUiPressure', 'triageNote'],
      }
    );

    // Reserve Stage-2 Orchestrator quota for devices under pressure or with active runtime errors;
    // healthy zero-error sessions get tuned immediately from Stage-1 Triage classification.
    if (errors.length === 0 && !triage.hasStorageOrUiPressure) {
      const animationTier: 'full' | 'balanced' | 'calm' =
        triage.hardwareClass === 'low_end' || Boolean(device.prefersReducedMotion)
          ? 'calm'
          : triage.hardwareClass === 'mid_range' || triage.networkClass === 'constrained'
          ? 'balanced'
          : 'full';
      const result: DualRuntimeOptimizationResult = {
        animationTier,
        enableBackdropBlur: animationTier !== 'calm',
        enableAmbientOrbs: animationTier === 'full',
        viewportRootMargin:
          triage.networkClass === 'constrained'
            ? '60px 0px'
            : triage.hardwareClass === 'high_end'
            ? '240px 0px'
            : '140px 0px',
        prefetchBatchSize: triage.networkClass === 'constrained' ? 2 : triage.hardwareClass === 'high_end' ? 5 : 3,
        notesSyncDebounceMs: triage.hardwareClass === 'low_end' ? 320 : 180,
        healingDirectives: [],
        aiPowered: true,
        modelsUsed: [GEMINI_TRIAGE_MODEL],
        triageNote: triage.triageNote,
      };
      RUNTIME_OPT_CACHE.set(optKey, {
        expiresAt: Date.now() + AI_CACHE_TTL_MS,
        value: result,
      });
      return result;
    }

    const plan = await runOrchestratorModel<
      Omit<DualRuntimeOptimizationResult, 'aiPowered' | 'modelsUsed' | 'triageNote'>
    >(
      'optimize-runtime',
      'Tune runtime parameters for StudyPulse Alpha Pro across mobile/desktop based on Stage-1 triage and device telemetry. Keep notes concise.',
      JSON.stringify({ device, context, errors, triage }),
      {
        type: Type.OBJECT,
        properties: {
          animationTier: { type: Type.STRING, enum: ['full', 'balanced', 'calm'] },
          enableBackdropBlur: { type: Type.BOOLEAN },
          enableAmbientOrbs: { type: Type.BOOLEAN },
          viewportRootMargin: {
            type: Type.STRING,
            enum: ['60px 0px', '140px 0px', '240px 0px'],
          },
          prefetchBatchSize: { type: Type.INTEGER },
          notesSyncDebounceMs: { type: Type.INTEGER },
          healingDirectives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                target: { type: Type.STRING, enum: ['media', 'notes', 'images', 'cache', 'ui'] },
                action: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['target', 'action', 'reason'],
            },
          },
        },
        required: [
          'animationTier',
          'enableBackdropBlur',
          'enableAmbientOrbs',
          'viewportRootMargin',
          'prefetchBatchSize',
          'notesSyncDebounceMs',
          'healingDirectives',
        ],
      }
    );

    const result: DualRuntimeOptimizationResult = {
      ...plan,
      prefetchBatchSize: Math.max(1, Math.min(6, Number(plan.prefetchBatchSize) || 3)),
      notesSyncDebounceMs: Math.max(120, Math.min(600, Number(plan.notesSyncDebounceMs) || 200)),
      aiPowered: true,
      modelsUsed: [GEMINI_TRIAGE_MODEL, GEMINI_ORCHESTRATOR_MODEL],
      triageNote: triage.triageNote,
    };
    if (errors.length === 0) {
      RUNTIME_OPT_CACHE.set(optKey, {
        expiresAt: Date.now() + AI_CACHE_TTL_MS,
        value: result,
      });
    }
    return result;
  })().finally(() => {
    RUNTIME_OPT_INFLIGHT.delete(optKey);
  });

  RUNTIME_OPT_INFLIGHT.set(optKey, task);
  return task;
}

/**
 * Dual-Gemini Glitch Diagnosis Engine
 */
export async function diagnoseGlitchDualGemini(
  category: string,
  message: string,
  metadata?: Record<string, unknown>
): Promise<DualGlitchDiagnosisResult> {
  const triage = await runTriageModel<{
    impactLevel: 'minor' | 'moderate' | 'critical';
    subsystem: string;
    isGraphicsPressure: boolean;
  }>(
    'diagnose-glitch',
    'Classify the client glitch category and severity cleanly.',
    JSON.stringify({ category, message, metadata }),
    {
      type: Type.OBJECT,
      properties: {
        impactLevel: { type: Type.STRING, enum: ['minor', 'moderate', 'critical'] },
        subsystem: { type: Type.STRING },
        isGraphicsPressure: { type: Type.BOOLEAN },
      },
      required: ['impactLevel', 'subsystem', 'isGraphicsPressure'],
    }
  );

  const plan = await runOrchestratorModel<
    Omit<DualGlitchDiagnosisResult, 'aiPowered' | 'modelsUsed'>
  >(
    'diagnose-glitch',
    'Provide a safe client recovery action (choose from: compact_notes_storage, switch_direct_viewer, reload_image_fallback, downgrade_animations, reset_scroll_lock, noop) and concise root cause.',
    JSON.stringify({ category, message, metadata, triage }),
    {
      type: Type.OBJECT,
      properties: {
        recoveryAction: { type: Type.STRING },
        shouldDowngradeEffects: { type: Type.BOOLEAN },
        retryDelayMs: { type: Type.INTEGER },
        rootCause: { type: Type.STRING },
      },
      required: ['recoveryAction', 'shouldDowngradeEffects', 'retryDelayMs', 'rootCause'],
    }
  );

  return {
    ...plan,
    retryDelayMs: Math.max(250, Math.min(5000, Number(plan.retryDelayMs) || 800)),
    aiPowered: true,
    modelsUsed: [GEMINI_TRIAGE_MODEL, GEMINI_ORCHESTRATOR_MODEL],
  };
}

/**
 * Dual-Gemini Admin Live Health Audit (runs live diagnostics across library catalog & runtime health)
 */
export async function runAdminSystemAuditDualGemini(snapshot: {
  totalMaterials: number;
  driveMaterialsCount: number;
  nonDriveMaterialsCount: number;
  telemetry: DualGeminiTelemetry;
}): Promise<AdminSystemAuditResult> {
  const auditKey = JSON.stringify({
    t: snapshot.totalMaterials,
    d: snapshot.driveMaterialsCount,
    n: snapshot.nonDriveMaterialsCount,
    err: snapshot.telemetry.lastError?.at || 0
  });

  const cached = ADMIN_AUDIT_CACHE.get(auditKey);
  if (cached && cached.expiresAt > Date.now()) {
    stats.cacheHits += 1;
    return cached.value;
  }

  const inflight = ADMIN_AUDIT_INFLIGHT.get(auditKey);
  if (inflight) {
    return inflight;
  }

  const task = (async (): Promise<AdminSystemAuditResult> => {
    const triage = await runTriageModel<{
      riskFlags: string[];
      triageModelSummary: string;
    }>(
      'admin-audit',
      'Inspect study library distribution and document catalog health concisely.',
      JSON.stringify(snapshot),
      {
        type: Type.OBJECT,
        properties: {
          riskFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
          triageModelSummary: { type: Type.STRING },
        },
        required: ['riskFlags', 'triageModelSummary'],
      }
    );

    const plan = await runOrchestratorModel<{
      overallHealth: 'optimal' | 'degraded' | 'attention_required';
      orchestratorModelAnalysis: string;
      recommendedActions: string[];
      driveBypassReadiness: string;
    }>(
      'admin-audit',
      'Act as Senior Study Library Architect for an educational app (documents, PDFs, notes, photos; streaming servers are permanently removed). Summarize catalog health, document readiness, and concrete admin actions.',
      JSON.stringify({ snapshot, triage }),
      {
        type: Type.OBJECT,
        properties: {
          overallHealth: {
            type: Type.STRING,
            enum: ['optimal', 'degraded', 'attention_required'],
          },
          orchestratorModelAnalysis: { type: Type.STRING },
          recommendedActions: { type: Type.ARRAY, items: { type: Type.STRING } },
          driveBypassReadiness: { type: Type.STRING },
        },
        required: [
          'overallHealth',
          'orchestratorModelAnalysis',
          'recommendedActions',
          'driveBypassReadiness',
        ],
      }
    );

    const finalResult: AdminSystemAuditResult = {
      overallHealth: plan.overallHealth,
      triageModelSummary: triage.triageModelSummary,
      orchestratorModelAnalysis: plan.orchestratorModelAnalysis,
      recommendedActions: plan.recommendedActions,
      driveBypassReadiness: plan.driveBypassReadiness,
      modelsUsed: [GEMINI_TRIAGE_MODEL, GEMINI_ORCHESTRATOR_MODEL],
      generatedAt: Date.now(),
    };

    ADMIN_AUDIT_CACHE.set(auditKey, {
      expiresAt: Date.now() + ADMIN_AUDIT_CACHE_TTL_MS,
      value: finalResult,
    });
    return finalResult;
  })().finally(() => {
    ADMIN_AUDIT_INFLIGHT.delete(auditKey);
  });

  ADMIN_AUDIT_INFLIGHT.set(auditKey, task);
  return task;
}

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

export interface AdminVoiceSelectInput {
  audioBase64?: string;
  mimeType?: string;
  textCommand?: string;
  targets: AdminVoiceCatalogTarget[];
  subFolders: AdminVoiceCatalogSubFolder[];
}

export interface AdminVoiceSelectResult {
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

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/aac',
  'audio/flac',
  'audio/x-m4a',
  'audio/m4a',
]);

function normalizeAudioMimeType(rawMime: string): string {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (ALLOWED_AUDIO_MIME_TYPES.has(base)) {
    if (base === 'audio/mp3') return 'audio/mpeg';
    if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
    return base;
  }
  return 'audio/webm';
}

/**
 * Admin Portal Voice-to-Selection Pipeline:
 * 1. Transcribes admin voice audio via gemini-3.5-transcribe (English / Hindi / Hinglish).
 * 2. Classifies and maps intent to exact batch, subject, subfolder, and title via gemini-4-hydrogen.
 */
export async function resolveAdminVoiceSelection(
  input: AdminVoiceSelectInput
): Promise<AdminVoiceSelectResult> {
  const ai = createGenAIClient();
  const modelsUsed: string[] = [];

  const cleanTargets = (Array.isArray(input.targets) ? input.targets : [])
    .slice(0, 120)
    .map((t) => ({
      id: String(t.id || '').trim().slice(0, 80),
      title: String(t.title || '').trim().slice(0, 80),
      batchKey: String(t.batchKey || '').trim().slice(0, 40),
      batchLabel: String(t.batchLabel || '').trim().slice(0, 60),
      allowedSubFolders: Array.isArray(t.allowedSubFolders)
        ? t.allowedSubFolders.slice(0, 20).map((s) => String(s || '').trim().slice(0, 40))
        : [],
    }))
    .filter((t) => t.id.length > 0);

  const cleanSubFolders = (Array.isArray(input.subFolders) ? input.subFolders : [])
    .slice(0, 40)
    .map((sf) => ({
      id: String(sf.id || '').trim().slice(0, 40),
      title: String(sf.title || '').trim().slice(0, 60),
    }))
    .filter((sf) => sf.id.length > 0);

  if (cleanTargets.length === 0) {
    throw new GeminiManagerError(
      'Catalog targets are required for AI selection.',
      400,
      'INVALID_CATALOG'
    );
  }

  let transcript = typeof input.textCommand === 'string' ? input.textCommand.trim().slice(0, 500) : '';

  if (input.audioBase64 && typeof input.audioBase64 === 'string') {
    const cleanBase64 = input.audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanBase64) {
      throw new GeminiManagerError('Recorded audio was empty. Please try again.', 400, 'EMPTY_AUDIO');
    }
    if (cleanBase64.length > 6_500_000) {
      throw new GeminiManagerError(
        'Voice recording is too long. Please keep commands under 20 seconds.',
        413,
        'AUDIO_TOO_LARGE'
      );
    }

    const mimeType = normalizeAudioMimeType(input.mimeType || 'audio/webm');
    const transcribeStart = Date.now();
    try {
      const transcribeResp = await withGeminiTimeout(
        ai.models.generateContent({
          model: GEMINI_TRANSCRIBE_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanBase64,
                },
              },
              {
                text: [
                  'Transcribe this spoken admin command accurately in English, Hindi, or Hinglish.',
                  'Preserve batch names (Aarambh, Udaan, Project 45, Abhay, Next Toppers, PW, Science and Fun, MPS works, Exclusive),',
                  'subject names (Mathematics/Maths, Physics, Chemistry, Biology, English, Hindi A, Hindi B, Sanskrit, SST, IT, Marathon),',
                  'folder types (Lecture, Notes, DPP, Module, ACP, Test, Q&A, Sample papers, Photos, Live Class),',
                  'and any chapter, lecture number, teacher name, or schedule time mentioned.',
                  'Return ONLY the plain transcript text with no extra commentary.',
                ].join(' '),
              },
            ],
          },
        }),
        11_000,
        'admin-voice-transcribe'
      );
      const heard = (transcribeResp.text || '').trim();
      modelsUsed.push(GEMINI_TRANSCRIBE_MODEL);
      recordEvent(
        'admin-voice-transcribe',
        `${GEMINI_TRANSCRIBE_MODEL} ok (${Date.now() - transcribeStart}ms)`,
        true
      );
      if (!heard) {
        throw new GeminiManagerError(
          'No clear speech detected in the recording. Please speak closer to the mic and try again.',
          422,
          'EMPTY_TRANSCRIPT',
          GEMINI_TRANSCRIBE_MODEL
        );
      }
      transcript = heard.slice(0, 500);
    } catch (err) {
      if (err instanceof GeminiManagerError) throw err;
      const mapped = classifyGeminiUpstreamError(err, GEMINI_TRANSCRIBE_MODEL);
      stats.totalFailures += 1;
      stats.lastError = {
        code: mapped.code,
        message: mapped.message,
        statusCode: mapped.statusCode,
        at: Date.now(),
      };
      recordEvent('admin-voice-transcribe', `${mapped.code}: ${mapped.message}`, false);
      throw mapped;
    }
  }

  if (!transcript) {
    throw new GeminiManagerError(
      'Please record a voice command or enter text for AI selection.',
      400,
      'MISSING_COMMAND'
    );
  }

  const intentStart = Date.now();
  const intentModelsToTry = [GEMINI_TRIAGE_MODEL, GEMINI_ORCHESTRATOR_MODEL];
  const intentContents = JSON.stringify({
    command: transcript,
    availableTargets: cleanTargets,
    availableSubFolders: cleanSubFolders,
  });
  const intentConfig = {
    systemInstruction: [
      'You are the StudyPulse Admin Portal voice-selection router.',
      'Given an admin command (in English, Hindi, or Hinglish) and the exact list of availableTargets and availableSubFolders, choose the exact destination the admin wants to add content to.',
      'Rules:',
      '1. targetAction: Use "live_class" ONLY if the admin explicitly asks to add/schedule/start/host a live class or live session. Use "folder" ONLY if they explicitly ask to create a new folder/batch. Otherwise use "material".',
      '2. subjectId: MUST exactly match an id from availableTargets. If the admin names a subject (e.g. "Physics", "Maths", "Chemistry", "SST", "Bio", "Hindi") without naming a batch, default to the Aarambh batch target (batchKey === "aarambh"). Match Hinglish/abbreviations smartly ("maths"->"math", "bio"->"biology", "chem"->"chemistry", "phy"->"physics", "social"->"sst", "p45"/"project 45"->batchKey "p45", "udaan"->batchKey "udaan", "abhay"->batchKey "abhay", "nt"/"next toppers"->"next_toppers", "physics wallah"/"pw"->"pw", "science and fun"/"snf"->"science_and_fun", "mps"->"mps_works", "exclusive"->"exclusive_content").',
      '3. batchKey: MUST match the batchKey of the selected target from availableTargets.',
      '4. subFolderId: MUST be one of the selected target\'s allowedSubFolders. Map "video"/"class"/"lec"/"recorded" -> "lecture", "pdf"/"handwritten"/"sheet"/"note" -> "notes", "practice"/"worksheet"/"dpp" -> "dpp", "question"/"qna"/"q and a" -> "qna", "exam"/"paper"/"test" -> "test", "sample" -> "sample_papers", "photo"/"image"/"diagram" -> "photos", "module" -> "module", "acp" -> "acp". If unclear and targetAction is "material", prefer "lecture" if allowed, else the first allowedSubFolder.',
      '5. exclusiveCategory: Only when subjectId === "exclusive_content", return "leaks" if leaks/paper is mentioned, otherwise "corn". For all other subjects return "none".',
      '6. suggestedTitle: Extract a clean, concise title for the lesson/material/live class if mentioned (e.g. "Electrostatics Lecture 5", "Chapter 2 Polynomials Notes"). Remove filler words like "add karo", "upload", "in aarambh batch", "please". If no specific topic/chapter/number was spoken, return "".',
      '7. liveTeacherName and liveScheduledTime: Only populate if targetAction === "live_class" and mentioned in the command; otherwise "".',
      '8. summary: A short, friendly 1-line summary like "Selected Aarambh Batch → Physics → Lecture" (or "Switched to Live Classes for Physics").',
    ].join('\n'),
    responseMimeType: 'application/json',
    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    responseSchema: {
      type: Type.OBJECT,
      properties: {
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
        'confidence',
      ],
    },
  };

  let rawText = '';
  let activeModelUsed = intentModelsToTry[0];
  let lastMappedError: GeminiManagerError | null = null;

  for (let i = 0; i < intentModelsToTry.length; i++) {
    const candidateModel = intentModelsToTry[i];
    const perModelThinkingLevel =
      candidateModel === GEMINI_TRIAGE_MODEL ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
    const perModelTimeoutMs = candidateModel === GEMINI_TRIAGE_MODEL ? 9_000 : 11_000;
    try {
      const response = await withGeminiTimeout(
        ai.models.generateContent({
          model: candidateModel,
          contents: intentContents,
          config: {
            ...intentConfig,
            thinkingConfig: { thinkingLevel: perModelThinkingLevel },
          },
        }),
        perModelTimeoutMs,
        `admin-voice-select:${candidateModel}`
      );
      rawText = (response.text || '').trim();
      if (!rawText) {
        throw new GeminiManagerError('Empty response from voice router.', 502, 'EMPTY_RESPONSE', candidateModel);
      }
      activeModelUsed = candidateModel;
      lastMappedError = null;
      break;
    } catch (err) {
      const mapped = classifyGeminiUpstreamError(err, candidateModel);
      lastMappedError = mapped;
      const isRetryableOnFallback =
        mapped.statusCode === 429 ||
        mapped.statusCode === 500 ||
        mapped.statusCode === 502 ||
        mapped.statusCode === 503 ||
        mapped.statusCode === 504 ||
        mapped.code === 'GEMINI_TIMEOUT' ||
        mapped.code === 'EMPTY_RESPONSE';
      if (!isRetryableOnFallback || i === intentModelsToTry.length - 1) {
        stats.totalFailures += 1;
        stats.lastError = {
          code: mapped.code,
          message: mapped.message,
          statusCode: mapped.statusCode,
          at: Date.now(),
        };
        recordEvent('admin-voice-select', `${mapped.code}: ${mapped.message}`, false);
        throw mapped;
      }
    }
  }

  if (lastMappedError || !rawText) {
    throw (
      lastMappedError ||
      new GeminiManagerError('AI returned an empty selection response.', 502, 'EMPTY_AI_RESPONSE')
    );
  }

  try {
    const elapsed = Date.now() - intentStart;
    if (activeModelUsed === GEMINI_TRIAGE_MODEL) {
      stats.triageCalls += 1;
      stats.triageTotalMs += elapsed;
    } else {
      stats.orchestratorCalls += 1;
      stats.orchestratorTotalMs += elapsed;
    }
    stats.lastSuccessAt = Date.now();
    modelsUsed.push(activeModelUsed);

    const parsed = JSON.parse(rawText) as Omit<AdminVoiceSelectResult, 'transcript' | 'modelsUsed'>;

    // Strictly snap returned IDs to valid catalog entries with batch-aware & case-insensitive matching
    const rawSubLower = String(parsed.subjectId || '').trim().toLowerCase();
    const rawBatchLower = String(parsed.batchKey || '').trim().toLowerCase();
    const batchScopedTargets = rawBatchLower
      ? cleanTargets.filter(
          (t) =>
            t.batchKey.toLowerCase() === rawBatchLower ||
            t.batchLabel.toLowerCase().includes(rawBatchLower)
        )
      : [];

    const matchedTarget =
      (batchScopedTargets.length > 0
        ? batchScopedTargets.find((t) => t.id.toLowerCase() === rawSubLower) ||
          batchScopedTargets.find(
            (t) =>
              rawSubLower &&
              (t.id.toLowerCase().endsWith(`_${rawSubLower}`) ||
                t.id.toLowerCase().includes(rawSubLower) ||
                t.title.toLowerCase().includes(rawSubLower))
          )
        : undefined) ||
      cleanTargets.find((t) => t.id === parsed.subjectId) ||
      cleanTargets.find((t) => t.id.toLowerCase() === rawSubLower) ||
      batchScopedTargets[0] ||
      cleanTargets[0];

    const allowed = matchedTarget.allowedSubFolders;
    const rawSubFolderLower = String(parsed.subFolderId || '').trim().toLowerCase();
    const transcriptLower = transcript.toLowerCase();
    let resolvedSubFolder =
      allowed.find((id) => id.toLowerCase() === rawSubFolderLower) || rawSubFolderLower;
    if (!resolvedSubFolder || (allowed.length > 0 && !allowed.includes(resolvedSubFolder))) {
      if (/(notes|note|pdf|नोट्स)/i.test(transcriptLower) && allowed.includes('notes')) {
        resolvedSubFolder = 'notes';
      } else if (/(dpp|डीपीपी|practice)/i.test(transcriptLower) && allowed.includes('dpp')) {
        resolvedSubFolder = 'dpp';
      } else if (/(test|exam|टेस्ट)/i.test(transcriptLower) && allowed.includes('test')) {
        resolvedSubFolder = 'test';
      } else if (/(qna|q&a|question|प्रश्न)/i.test(transcriptLower) && allowed.includes('qna')) {
        resolvedSubFolder = 'qna';
      } else if (/(photo|image|फोटो)/i.test(transcriptLower) && allowed.includes('photos')) {
        resolvedSubFolder = 'photos';
      } else if (allowed.length > 0) {
        resolvedSubFolder = allowed.includes('lecture') ? 'lecture' : allowed[0];
      }
    }

    const resolvedAction: 'material' | 'live_class' | 'folder' =
      parsed.targetAction === 'live_class' || parsed.targetAction === 'folder'
        ? parsed.targetAction
        : 'material';

    const resolvedExclusive: 'corn' | 'leaks' | '' =
      matchedTarget.id === 'exclusive_content'
        ? parsed.exclusiveCategory === 'leaks'
          ? 'leaks'
          : 'corn'
        : '';

    const subFolderTitle =
      cleanSubFolders.find((sf) => sf.id === resolvedSubFolder)?.title || resolvedSubFolder;

    const cleanSummary =
      (parsed.summary || '').trim() ||
      (resolvedAction === 'live_class'
        ? `Ready to schedule Live Class for ${matchedTarget.batchLabel} → ${matchedTarget.title}`
        : resolvedAction === 'folder'
        ? 'Switched to Custom Folder Creator'
        : `Selected ${matchedTarget.batchLabel} → ${matchedTarget.title} → ${subFolderTitle}`);

    recordEvent(
      'admin-voice-select',
      `${GEMINI_ORCHESTRATOR_MODEL} ok (${elapsed}ms): ${matchedTarget.id}/${resolvedSubFolder}`,
      true
    );

    return {
      transcript,
      targetAction: resolvedAction,
      batchKey: matchedTarget.batchKey,
      subjectId: matchedTarget.id,
      subFolderId: resolvedSubFolder,
      exclusiveCategory: resolvedExclusive,
      suggestedTitle: String(parsed.suggestedTitle || '').trim().slice(0, 140),
      liveTeacherName: String(parsed.liveTeacherName || '').trim().slice(0, 60),
      liveScheduledTime: String(parsed.liveScheduledTime || '').trim().slice(0, 60),
      summary: cleanSummary.slice(0, 200),
      confidence:
        parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
          ? parsed.confidence
          : 'medium',
      modelsUsed,
    };
  } catch (err) {
    const mapped = classifyGeminiUpstreamError(err, GEMINI_ORCHESTRATOR_MODEL);
    stats.totalFailures += 1;
    stats.lastError = {
      code: mapped.code,
      message: mapped.message,
      statusCode: mapped.statusCode,
      at: Date.now(),
    };
    recordEvent('admin-voice-select', `${mapped.code}: ${mapped.message}`, false);
    throw mapped;
  }
}




import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export const GEMINI_TRIAGE_MODEL = 'gemini-3.1-flash-lite';
export const GEMINI_ORCHESTRATOR_MODEL = 'gemini-4-hydrogen';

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

export function isGeminiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

function createGenAIClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiManagerError(
      'GEMINI_API_KEY is not configured. Add a valid key in Settings > Secrets.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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

async function runTriageModel<T>(
  pipelineName: string,
  systemInstruction: string,
  prompt: string,
  responseSchema: Record<string, unknown>
): Promise<T> {
  const ai = createGenAIClient();
  const started = Date.now();
  const res = await callWithRetry(GEMINI_TRIAGE_MODEL, () =>
    ai.models.generateContent({
      model: GEMINI_TRIAGE_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    })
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
  const res = await callWithRetry(GEMINI_ORCHESTRATOR_MODEL, () =>
    ai.models.generateContent({
      model: GEMINI_ORCHESTRATOR_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );
  const elapsed = Date.now() - started;
  stats.orchestratorCalls += 1;
  stats.orchestratorTotalMs += elapsed;
  stats.lastSuccessAt = Date.now();
  const text = (res.text ?? '').trim();
  if (!text) {
    throw new GeminiManagerError('Orchestrator model returned empty JSON.', 502, 'EMPTY_RESPONSE', GEMINI_ORCHESTRATOR_MODEL);
  }
  recordEvent(pipelineName, `Orchestrator (${GEMINI_ORCHESTRATOR_MODEL}) completed in ${elapsed}ms`, true);
  return JSON.parse(text) as T;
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



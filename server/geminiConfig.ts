import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

export const GEMINI_FAST_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_BALANCED_MODEL = 'gemini-3.5-flash';
export const GEMINI_DEEP_MODEL = 'gemini-4-hydrogen';
export const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
export const GEMINI_TTS_PRIMARY_MODEL = 'gemini-3.8-flash-lite-tts';
export const GEMINI_TTS_FALLBACK_MODEL = 'gemini-3.8-flash-tts';

const PRIMARY_KEY_ENV_NAMES = [
  'GEMINI_API_KEY',
  'GOOGLE_GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'VERTEX_API_KEY',
  'VERTEX_AI_API_KEY',
  'GOOGLE_VERTEX_API_KEY',
  'GOOGLE_GENAI_API_KEY',
  'GENAI_API_KEY',
  'GEMINI_KEY',
  'YUKI_API_KEY',
  'AI_API_KEY',
  'VITE_GEMINI_API_KEY',
  'NEXT_PUBLIC_GEMINI_API_KEY',
  'API_KEY'
] as const;

const EXCLUDED_DYNAMIC_ENV_NAME =
  /(firebase|drive|maps|recaptcha|oauth|stripe|supabase|postgres|mysql|mongo|jwt|session|admin|pin|secret_key|private_key)/i;

const DYNAMIC_GEMINI_ENV_NAME =
  /(?:^|_)(?:gemini|vertex|genai|google_ai|yuki)(?:_|$)|^google_api_key$/i;

let envFilesLoaded = false;

/**
 * Safely loads local .env / .env.local files into process.env on startup without
 * overriding variables already injected by the host (e.g. Wasmer Edge / AI Studio).
 */
export function loadServerEnvFiles(projectRoot: string): void {
  if (envFilesLoaded) return;
  envFilesLoaded = true;

  for (const filename of ['.env.local', '.env']) {
    const filePath = path.join(projectRoot, filename);
    try {
      if (!fs.existsSync(filePath)) continue;
      const content = fs.readFileSync(filePath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).replace(/^export\s+/i, '').trim();
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
        if (process.env[key] && String(process.env[key]).trim().length > 0) continue;
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'")) ||
          (val.startsWith('`') && val.endsWith('`'))
        ) {
          val = val.slice(1, -1);
        }
        process.env[key] = val.trim();
      }
    } catch {
      // Ignore unreadable env files
    }
  }
}

export function sanitizeGeminiApiKey(rawVal: unknown): string {
  if (typeof rawVal !== 'string') return '';
  let cleaned = rawVal.replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '').trim();
  cleaned = cleaned.replace(/^(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=\s*/i, '');
  cleaned = cleaned.replace(/^Bearer\s+/i, '');
  cleaned = cleaned.replace(/^["'`\s]+|["'`\s]+$/g, '').replace(/\s+/g, '');
  if (!cleaned || cleaned.length < 16) return '';
  if (/^(my_|your_|replace_|enter_|paste_|test_|placeholder|example|<)/i.test(cleaned)) {
    return '';
  }
  if (cleaned.toLowerCase().includes('placeholder')) return '';
  return cleaned;
}

/**
 * Resolves the active Gemini API key from environment variables.
 * Checks all common Gemini/Vertex/Wasmer variable names first, then safely inspects
 * Gemini-named or AQ./AIza-formatted environment variables if needed.
 */
export function resolveGeminiApiKey(): string {
  for (const envName of PRIMARY_KEY_ENV_NAMES) {
    const candidate = sanitizeGeminiApiKey(process.env[envName]);
    if (candidate) return candidate;
  }

  for (const [envName, rawVal] of Object.entries(process.env)) {
    if (EXCLUDED_DYNAMIC_ENV_NAME.test(envName)) continue;
    if (!DYNAMIC_GEMINI_ENV_NAME.test(envName)) continue;
    const candidate = sanitizeGeminiApiKey(rawVal);
    if (candidate) return candidate;
  }

  for (const [envName, rawVal] of Object.entries(process.env)) {
    if (EXCLUDED_DYNAMIC_ENV_NAME.test(envName)) continue;
    const candidate = sanitizeGeminiApiKey(rawVal);
    if (candidate && /^(?:AQ\.|AIza)[A-Za-z0-9._-]{20,}$/.test(candidate)) {
      return candidate;
    }
  }

  return '';
}

export function isGeminiApiKeyAuthError(err: unknown): boolean {
  const status =
    typeof (err as { status?: unknown })?.status === 'number'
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

const cachedClients = new Map<string, GoogleGenAI>();
const vertexPreferenceByKeySig = new Map<string, boolean>();

function getKeySignature(apiKey: string): string {
  return `${apiKey.slice(0, 6)}:${apiKey.slice(-6)}:${apiKey.length}`;
}

export function prefersVertexMode(apiKey: string): boolean {
  return vertexPreferenceByKeySig.get(getKeySignature(apiKey)) === true;
}

export function setVertexModePreference(apiKey: string, useVertex: boolean): void {
  vertexPreferenceByKeySig.set(getKeySignature(apiKey), useVertex);
}

/**
 * Creates/reuses a @google/genai client.
 * Defaults to the standard Gemini Developer API for BOTH `AIza...` and Google AI `AQ...` keys
 * (forcing `vertexai: true` on `AQ.` keys breaks standard Google AI keys with HTTP 403).
 * Pass `forceVertex: true` only when falling back for a Vertex AI Express key.
 */
export function getGeminiClient(
  apiKey: string,
  options?: { apiVersion?: 'v1beta'; forceVertex?: boolean }
): GoogleGenAI {
  const useVertex = options?.forceVertex ?? prefersVertexMode(apiKey);
  const apiVersion = !useVertex && options?.apiVersion ? options.apiVersion : undefined;
  const cacheKey = `${getKeySignature(apiKey)}|v=${useVertex ? '1' : '0'}|ver=${apiVersion || 'default'}`;

  const existing = cachedClients.get(cacheKey);
  if (existing) return existing;

  const client = new GoogleGenAI({
    apiKey,
    ...(useVertex ? { vertexai: true } : {}),
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  if (cachedClients.size > 16) {
    cachedClients.clear();
  }
  cachedClients.set(cacheKey, client);
  return client;
}

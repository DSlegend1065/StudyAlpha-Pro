import { handleEdgeParseNotepad } from '../lib/aiVoiceEdgeEngine.ts';

export const config = { path: '/api/ai/parse-notepad' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgeParseNotepad(request);
}

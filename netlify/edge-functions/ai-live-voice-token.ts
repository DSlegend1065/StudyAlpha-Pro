import { handleEdgeLiveVoiceToken } from '../lib/aiVoiceEdgeEngine.ts';

export const config = { path: '/api/ai/live-voice/token' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgeLiveVoiceToken(request);
}

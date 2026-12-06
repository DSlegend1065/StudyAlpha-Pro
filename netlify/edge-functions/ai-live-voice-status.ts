import { handleEdgeLiveVoiceStatus } from '../lib/aiVoiceEdgeEngine.ts';

export const config = { path: '/api/ai/live-voice/status' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgeLiveVoiceStatus(request);
}

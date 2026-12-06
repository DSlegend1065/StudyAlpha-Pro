import { handleEdgeLiveVoiceTurn } from '../lib/aiVoiceEdgeEngine.ts';

export const config = { path: '/api/ai/live-voice/turn' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgeLiveVoiceTurn(request);
}

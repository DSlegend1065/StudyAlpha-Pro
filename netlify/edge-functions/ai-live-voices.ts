import { handleEdgeLiveVoices } from '../lib/aiVoiceEdgeEngine.ts';

export const config = { path: '/api/ai/live-voices' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgeLiveVoices(request);
}

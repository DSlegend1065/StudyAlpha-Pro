import { handleEdgeYukiTts } from '../lib/aiVoiceEdgeEngine.ts';

export const config = {
  path: '/api/ai/yuki-tts'
};

export default async (request: Request): Promise<Response> => {
  return handleEdgeYukiTts(request);
};

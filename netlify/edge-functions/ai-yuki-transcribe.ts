import { handleEdgeYukiTranscribe } from '../lib/aiVoiceEdgeEngine.ts';

export const config = {
  path: '/api/ai/yuki-transcribe'
};

export default async (request: Request): Promise<Response> => {
  return handleEdgeYukiTranscribe(request);
};

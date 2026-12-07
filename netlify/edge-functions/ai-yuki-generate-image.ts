import { handleEdgeYukiGenerateImage } from '../lib/aiVoiceEdgeEngine.ts';

export const config = {
  path: '/api/ai/yuki-generate-image'
};

export default async (request: Request): Promise<Response> => {
  return handleEdgeYukiGenerateImage(request);
};

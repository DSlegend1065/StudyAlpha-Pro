import { handleEdgeManagerStatus } from '../lib/aiVoiceEdgeEngine.ts';

export const config = {
  path: '/api/ai/manager-status'
};

export default async (request: Request): Promise<Response> => {
  return handleEdgeManagerStatus(request);
};

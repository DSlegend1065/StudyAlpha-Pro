import { handleEdgeAdminVoiceSelect } from '../lib/aiVoiceEdgeEngine.ts';

export const config = { path: '/api/ai/admin-voice-select' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgeAdminVoiceSelect(request);
}

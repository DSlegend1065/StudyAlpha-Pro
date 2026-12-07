import { handleEdgeStudentChat } from '../lib/aiVoiceEdgeEngine.ts';

export default async (request: Request): Promise<Response> => {
  return handleEdgeStudentChat(request);
};

export const config = {
  path: '/api/ai/student-chat'
};

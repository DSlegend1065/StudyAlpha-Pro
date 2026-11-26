import { handleEdgePdfStream } from '../lib/driveEdgeEngine.ts';

export const config = { path: '/api/pdf/stream' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgePdfStream(request);
}

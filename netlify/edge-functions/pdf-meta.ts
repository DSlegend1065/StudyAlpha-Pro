import { handleEdgePdfMeta } from '../lib/driveEdgeEngine.ts';

export const config = { path: '/api/pdf/meta' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgePdfMeta(request);
}

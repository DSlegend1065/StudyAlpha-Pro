import { handleEdgeDriveResolve } from '../lib/driveEdgeEngine.ts';

export const config = { path: '/api/drive/resolve' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgeDriveResolve(request);
}

import { handleEdgeDriveStream } from '../lib/driveEdgeEngine.ts';

export const config = { path: '/api/drive/stream' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgeDriveStream(request);
}

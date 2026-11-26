import { handleEdgeDriveTsSeek } from '../lib/driveEdgeEngine.ts';

export const config = { path: '/api/drive/ts-seek' };

export default async function handler(request: Request): Promise<Response> {
  return handleEdgeDriveTsSeek(request);
}

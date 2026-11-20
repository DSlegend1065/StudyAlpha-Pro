/**
 * Zero-Cost Netlify Edge Function for HTTP Range (`bytes=0-`) Google Drive Streaming
 * Deployed automatically on Netlify Free Tier (`studyalphapro.netlify.app/api/stream/drive/:fileId`).
 * Pipes byte-range chunks directly from Google Drive without loading large 900MB-1GB videos into memory.
 * Supports `?probe=1` returning HTTP 200 JSON so clients probe streamability with zero red console errors.
 */
export default async (request: Request): Promise<Response> => {
  const url = new URL(request.url);
  const segments = url.pathname.split('/').filter(Boolean);
  const fileId = segments[segments.length - 1] || '';
  const resourceKey = url.searchParams.get('rk') || '';
  const isProbe = url.searchParams.get('probe') === '1' || url.searchParams.get('probe') === 'true';

  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    return new Response(
      JSON.stringify(
        isProbe
          ? { streamable: false, fallback: 'embed', reason: 'INVALID_FILE_ID' }
          : { error: 'INVALID_FILE_ID', fallback: 'embed' }
      ),
      {
        status: isProbe ? 200 : 400,
        headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }
      }
    );
  }

  const rkQuery = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : '';
  const targetUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
    fileId
  )}&export=download&confirm=t${rkQuery}`;

  const rangeHeader = isProbe ? 'bytes=0-1' : request.headers.get('range') || 'bytes=0-';

  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Range: rangeHeader,
        'User-Agent': 'Mozilla/5.0 (compatible; StudyAlphaPro-EdgeStream/2.0)'
      }
    });

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const isBinaryMedia =
      upstream.ok &&
      (contentType.startsWith('video/') ||
        contentType.includes('octet-stream') ||
        contentType.startsWith('audio/'));

    if (isProbe) {
      try {
        await upstream.body?.cancel();
      } catch {}
      return new Response(
        JSON.stringify({
          streamable: Boolean(isBinaryMedia),
          contentType: isBinaryMedia
            ? contentType.includes('octet-stream')
              ? 'video/mp4'
              : contentType
            : undefined,
          fallback: isBinaryMedia ? undefined : 'embed'
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'cache-control': 'public, max-age=300',
            'access-control-allow-origin': '*'
          }
        }
      );
    }

    if (!isBinaryMedia || !upstream.body) {
      try {
        await upstream.body?.cancel();
      } catch {}
      return new Response(
        JSON.stringify({
          error: 'DRIVE_NON_MEDIA_RESPONSE',
          fallback: 'embed',
          upstreamStatus: upstream.status
        }),
        {
          status: 422,
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
        }
      );
    }

    const headers = new Headers();
    headers.set('content-type', contentType.includes('octet-stream') ? 'video/mp4' : contentType);
    headers.set('accept-ranges', 'bytes');
    headers.set('cache-control', 'public, max-age=3600');
    headers.set('access-control-allow-origin', '*');

    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    if (contentLength) headers.set('content-length', contentLength);
    if (contentRange) headers.set('content-range', contentRange);

    return new Response(upstream.body, {
      status: upstream.status === 206 ? 206 : 200,
      headers
    });
  } catch {
    return new Response(
      JSON.stringify(
        isProbe
          ? { streamable: false, fallback: 'embed' }
          : { error: 'STREAM_UNAVAILABLE', fallback: 'embed' }
      ),
      {
        status: isProbe ? 200 : 422,
        headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }
      }
    );
  }
};

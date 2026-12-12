import type { Express, Request, Response } from 'express';

const INSTAGRAM_USERNAME = 'study_alpha_pro';
const INSTAGRAM_PROFILE_URL = 'https://www.instagram.com/study_alpha_pro?gwpx=NzIwamphcTF5ejAz';
const INSTAGRAM_API_URL = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${INSTAGRAM_USERNAME}`;

const CACHE_TTL_MS = 45_000; // 45s live freshness window to stay under Instagram's public rate limit
const RATE_LIMIT_BACKOFF_MS = 60_000;
const UPSTREAM_TIMEOUT_MS = 8_000;

export interface InstagramLiveStats {
  username: string;
  displayName: string;
  profileUrl: string;
  followersCount: number;
  followersText: string;
  followingCount: number | null;
  postsCount: number | null;
  updatedAt: string;
  fetchedAtMs: number;
  source: 'instagram_graph' | 'instagram_live';
}

let cachedStats: InstagramLiveStats | null = null;
let rateLimitedUntilMs = 0;
let inflightFetch: Promise<InstagramLiveStats> | null = null;

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCompactNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim().toUpperCase();
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d+(?:\.\d+)?)([KMB])?$/);
  if (!match) return null;
  const base = Number(match[1]);
  if (!Number.isFinite(base)) return null;
  const suffix = match[2];
  if (suffix === 'K') return Math.round(base * 1_000);
  if (suffix === 'M') return Math.round(base * 1_000_000);
  if (suffix === 'B') return Math.round(base * 1_000_000_000);
  return Math.round(base);
}

function formatFollowersDisplay(count: number, rawToken?: string): string {
  if (rawToken && /[KMB]/i.test(rawToken)) {
    return rawToken.trim().toUpperCase();
  }
  return count.toLocaleString('en-US');
}

async function fetchWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = UPSTREAM_TIMEOUT_MS
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromOfficialGraphApi(): Promise<InstagramLiveStats | null> {
  const accessToken = String(process.env.INSTAGRAM_ACCESS_TOKEN || '').trim();
  const businessId = String(process.env.INSTAGRAM_BUSINESS_ID || '').trim();
  if (!accessToken || !businessId) return null;

  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(businessId)}?fields=username,name,followers_count,follows_count,media_count&access_token=${encodeURIComponent(accessToken)}`;
  const resp = await fetchWithTimeout(url, {
    Accept: 'application/json',
    'Cache-Control': 'no-cache'
  });
  if (!resp.ok) return null;
  const data = (await resp.json().catch(() => null)) as {
    username?: string;
    name?: string;
    followers_count?: number;
    follows_count?: number;
    media_count?: number;
  } | null;

  if (typeof data?.followers_count !== 'number' || !Number.isFinite(data.followers_count)) {
    return null;
  }

  const now = Date.now();
  return {
    username: data.username || INSTAGRAM_USERNAME,
    displayName: (data.name || 'STUDY ALPHA PRO').replace(/\s+/g, ' ').trim(),
    profileUrl: INSTAGRAM_PROFILE_URL,
    followersCount: data.followers_count,
    followersText: formatFollowersDisplay(data.followers_count),
    followingCount: typeof data.follows_count === 'number' ? data.follows_count : null,
    postsCount: typeof data.media_count === 'number' ? data.media_count : null,
    updatedAt: new Date(now).toISOString(),
    fetchedAtMs: now,
    source: 'instagram_graph'
  };
}

async function fetchFromInstagramProfileHtml(): Promise<{
  stats: InstagramLiveStats | null;
  rateLimited: boolean;
}> {
  const candidateUrls = [
    `https://www.instagram.com/${INSTAGRAM_USERNAME}/`,
    `https://www.instagram.com/${INSTAGRAM_USERNAME}/?hl=en`
  ];
  let hitRateLimit = false;

  for (const liveUrl of candidateUrls) {
    const resp = await fetchWithTimeout(liveUrl, {
      'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
      Accept: 'text/html'
    });

    if (resp.status === 429) {
      hitRateLimit = true;
      continue;
    }
    if (!resp.ok) continue;

    const html = await resp.text();
    if (!html || html.length < 200) continue;

    const metaDescRaw =
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i)?.[1] ||
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)?.[1] ||
      '';

    const metaTitleRaw =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1] ||
      '';

    const metaDesc = decodeHtmlEntities(metaDescRaw);
    const metaTitle = decodeHtmlEntities(metaTitleRaw);

    const edgeFollowedMatch = html.match(/"edge_followed_by"\s*:\s*\{\s*"count"\s*:\s*(\d+)\s*\}/);
    const jsonFollowerMatch = html.match(/"follower_count"\s*:\s*(\d+)/);
    const descFollowersMatch = metaDesc.match(/([\d.,]+[KMB]?)\s+Followers/i);
    const descFollowingMatch = metaDesc.match(/([\d.,]+[KMB]?)\s+Following/i);
    const descPostsMatch = metaDesc.match(/([\d.,]+[KMB]?)\s+Posts/i);

    let followersCount: number | null = null;
    let followersToken: string | undefined;

    if (edgeFollowedMatch?.[1]) {
      followersCount = Number(edgeFollowedMatch[1]);
    } else if (jsonFollowerMatch?.[1]) {
      followersCount = Number(jsonFollowerMatch[1]);
    } else if (descFollowersMatch?.[1]) {
      followersToken = descFollowersMatch[1];
      followersCount = parseCompactNumber(descFollowersMatch[1]);
    }

    if (followersCount === null || !Number.isFinite(followersCount)) {
      continue;
    }

    const followingCount = descFollowingMatch?.[1]
      ? parseCompactNumber(descFollowingMatch[1])
      : null;
    const postsCount = descPostsMatch?.[1] ? parseCompactNumber(descPostsMatch[1]) : null;

    let displayName = 'STUDY ALPHA PRO';
    const titleNameMatch = metaTitle.match(/^(.+?)\s*\(@study_alpha_pro\)/i);
    if (titleNameMatch?.[1]) {
      displayName = titleNameMatch[1].replace(/\s+/g, ' ').trim();
    }

    const now = Date.now();
    return {
      rateLimited: false,
      stats: {
        username: INSTAGRAM_USERNAME,
        displayName,
        profileUrl: INSTAGRAM_PROFILE_URL,
        followersCount,
        followersText: formatFollowersDisplay(followersCount, followersToken),
        followingCount,
        postsCount,
        updatedAt: new Date(now).toISOString(),
        fetchedAtMs: now,
        source: 'instagram_live'
      }
    };
  }

  return { stats: null, rateLimited: hitRateLimit };
}

async function fetchFromInstagramWebApi(): Promise<{
  stats: InstagramLiveStats | null;
  rateLimited: boolean;
}> {
  const resp = await fetchWithTimeout(INSTAGRAM_API_URL, {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'X-IG-App-ID': '936619743392459',
    Accept: 'application/json',
    'Cache-Control': 'no-cache'
  });

  if (resp.status === 429) {
    return { stats: null, rateLimited: true };
  }
  if (!resp.ok) return { stats: null, rateLimited: false };

  const json = (await resp.json().catch(() => null)) as {
    data?: {
      user?: {
        full_name?: string;
        edge_followed_by?: { count?: number };
        edge_follow?: { count?: number };
        edge_owner_to_timeline_media?: { count?: number };
      };
    };
  } | null;

  const user = json?.data?.user;
  const count = user?.edge_followed_by?.count;
  if (typeof count !== 'number' || !Number.isFinite(count)) {
    return { stats: null, rateLimited: false };
  }

  const now = Date.now();
  return {
    rateLimited: false,
    stats: {
      username: INSTAGRAM_USERNAME,
      displayName: (user?.full_name || 'STUDY ALPHA PRO').replace(/\s+/g, ' ').trim(),
      profileUrl: INSTAGRAM_PROFILE_URL,
      followersCount: count,
      followersText: formatFollowersDisplay(count),
      followingCount:
        typeof user?.edge_follow?.count === 'number' ? user.edge_follow.count : null,
      postsCount:
        typeof user?.edge_owner_to_timeline_media?.count === 'number'
          ? user.edge_owner_to_timeline_media.count
          : null,
      updatedAt: new Date(now).toISOString(),
      fetchedAtMs: now,
      source: 'instagram_live'
    }
  };
}

async function fetchLiveInstagramStats(): Promise<InstagramLiveStats> {
  if (inflightFetch) {
    return inflightFetch;
  }

  inflightFetch = (async () => {
    try {
      const fromGraph = await fetchFromOfficialGraphApi();
      if (fromGraph) {
        cachedStats = fromGraph;
        return fromGraph;
      }
    } catch {
      // Ignore graph errors and proceed to direct live Instagram fetch
    }

    const now = Date.now();
    if (now < rateLimitedUntilMs && cachedStats) {
      return cachedStats;
    }

    let hitRateLimit = false;

    try {
      const htmlRes = await fetchFromInstagramProfileHtml();
      if (htmlRes.stats) {
        cachedStats = htmlRes.stats;
        return htmlRes.stats;
      }
      if (htmlRes.rateLimited) hitRateLimit = true;
    } catch {
      // Fall through to secondary live endpoint
    }

    try {
      const apiRes = await fetchFromInstagramWebApi();
      if (apiRes.stats) {
        cachedStats = apiRes.stats;
        return apiRes.stats;
      }
      if (apiRes.rateLimited) hitRateLimit = true;
    } catch {
      // Fall through
    }

    if (hitRateLimit) {
      rateLimitedUntilMs = Date.now() + RATE_LIMIT_BACKOFF_MS;
    }

    if (cachedStats) {
      return cachedStats;
    }

    throw new Error('Waiting for Instagram live count.');
  })().finally(() => {
    inflightFetch = null;
  });

  return inflightFetch;
}

export function registerInstagramLiveRoutes(app: Express): void {
  app.options('/api/instagram/live-followers', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  });

  app.get('/api/instagram/live-followers', async (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    const now = Date.now();
    if (cachedStats && now - cachedStats.fetchedAtMs < CACHE_TTL_MS) {
      res.json({
        ok: true,
        live: true,
        ...cachedStats
      });
      return;
    }

    try {
      const stats = await fetchLiveInstagramStats();
      res.json({
        ok: true,
        live: true,
        ...stats
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        live: false,
        error: 'INSTAGRAM_LIVE_SYNCING',
        message:
          err instanceof Error ? err.message : 'Unable to reach Instagram right now.',
        username: INSTAGRAM_USERNAME,
        profileUrl: INSTAGRAM_PROFILE_URL
      });
    }
  });
}

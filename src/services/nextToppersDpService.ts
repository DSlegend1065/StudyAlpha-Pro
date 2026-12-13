import { useEffect, useMemo, useState } from 'react';
import { extractYouTubeId } from '../utils/driveUtils';

export interface ResolvedNextToppersLectureDp {
  thumbnailUrl: string;
  fallbackDpUrl: string;
  courseBannerUrl: string;
  teacher: string;
  subjectLabel: string;
  batchLabel: string;
  lectureBadge: string | null;
  accent: string;
  source: 'live_catalog' | 'youtube' | 'batch_dp';
}

export interface ResolveNextToppersLectureDpParams {
  title: string;
  subjectId?: string;
  subjectTitle?: string;
  batchId?: string | null;
  batchTitle?: string | null;
  chapter?: string;
  videoUrl?: string;
}

interface SubjectDpProfile {
  dpUrl: string;
  teacher: string;
  subjectLabel: string;
  accent: string;
}

const NT_ABHAY_2027_COURSE_BANNER =
  'https://dylnd2lqy6eys.cloudfront.net/1770981347/admin_v2/uploads/courses/thumbnail/2653919_125_abhay%2010th%20banner%20app%20without%20brahmastra.png';

const SUBJECT_DP_PROFILES: Record<string, SubjectDpProfile> = {
  abhay_math: {
    dpUrl: '/covers/nt/abhay_math.jpg',
    teacher: 'Shobhit Nirwan',
    subjectLabel: 'Maths',
    accent: '#3b82f6'
  },
  abhay_science: {
    dpUrl: '/covers/nt/abhay_science.jpg',
    teacher: 'Prashant Kirad',
    subjectLabel: 'Science',
    accent: '#10b981'
  },
  abhay_sst: {
    dpUrl: '/covers/nt/abhay_sst.jpg',
    teacher: 'Digraj Singh Rajput',
    subjectLabel: 'Social Science',
    accent: '#f59e0b'
  },
  abhay_english: {
    dpUrl: '/covers/nt/abhay_english.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'English',
    accent: '#a855f7'
  },
  abhay_hindi: {
    dpUrl: '/covers/nt/abhay_hindi.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Hindi',
    accent: '#f43f5e'
  },
  abhay_it: {
    dpUrl: '/covers/nt/abhay_it.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Information Technology',
    accent: '#06b6d4'
  },
  abhay_ai: {
    dpUrl: '/covers/nt/abhay_ai.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Artificial Intelligence',
    accent: '#6366f1'
  },
  abhay_sanskrit: {
    dpUrl: '/covers/nt/aarambh_sanskrit.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Sanskrit',
    accent: '#eab308'
  },
  math: {
    dpUrl: '/covers/nt/aarambh_math.jpg',
    teacher: 'Shobhit Nirwan',
    subjectLabel: 'Maths',
    accent: '#3b82f6'
  },
  science: {
    dpUrl: '/covers/nt/aarambh_science.jpg',
    teacher: 'Prashant Kirad',
    subjectLabel: 'Science',
    accent: '#10b981'
  },
  sst: {
    dpUrl: '/covers/nt/aarambh_sst.jpg',
    teacher: 'Digraj Singh Rajput',
    subjectLabel: 'Social Science',
    accent: '#f59e0b'
  },
  english: {
    dpUrl: '/covers/nt/aarambh_english.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'English',
    accent: '#a855f7'
  },
  hindi: {
    dpUrl: '/covers/nt/aarambh_hindi.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Hindi',
    accent: '#f43f5e'
  },
  sanskrit: {
    dpUrl: '/covers/nt/aarambh_sanskrit.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Sanskrit',
    accent: '#eab308'
  },
  it: {
    dpUrl: '/covers/nt/aarambh_it.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'IT',
    accent: '#06b6d4'
  },
  ai: {
    dpUrl: '/covers/nt/aarambh_ai.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'AI',
    accent: '#6366f1'
  },
  marathon: {
    dpUrl: '/covers/nt/aarambh_marathon.png',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'Marathon',
    accent: '#f59e0b'
  },
  next_chapter_talks: {
    dpUrl: '/covers/nt/aarambh_next_chapter_talks.png',
    teacher: 'Next Toppers Mentors',
    subjectLabel: 'Next Chapter Talks',
    accent: '#8b5cf6'
  },
  it_ai_doubt_test: {
    dpUrl: '/covers/nt/aarambh_it_ai_doubt_test.jpg',
    teacher: 'Next Toppers Faculty',
    subjectLabel: 'IT & AI',
    accent: '#f97316'
  }
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 400;

interface CacheRecord {
  fetchedAt: number;
  data: ResolvedNextToppersLectureDp;
}

const DP_CACHE = new Map<string, CacheRecord>();
const INFLIGHT_REQUESTS = new Map<string, Promise<ResolvedNextToppersLectureDp | null>>();

function extractLectureBadgeLocal(title: string): string | null {
  const clean = title.trim();
  if (!clean) return null;
  const lecMatch = clean.match(/\b(?:lec(?:ture)?|l)\s*[-#:.]?\s*0*(\d{1,3})\b/i);
  if (lecMatch?.[1]) {
    return `L-${lecMatch[1].padStart(2, '0')}`;
  }
  const partMatch = clean.match(/\b(?:part|ep|episode|class)\s*[-#:.]?\s*0*(\d{1,3})\b/i);
  if (partMatch?.[1]) {
    return `P-${partMatch[1].padStart(2, '0')}`;
  }
  if (/\bone\s*shot\b/i.test(clean)) return 'One Shot';
  if (/\bmarathon\b/i.test(clean)) return 'Marathon';
  if (/\bdoubt\b/i.test(clean)) return 'Doubt';
  if (/\bstrategy|orientation\b/i.test(clean)) return 'Session';
  return null;
}

function resolveProfileLocal(
  subjectId: string,
  subjectTitle: string,
  batchId: string,
  batchTitle: string
): { profile: SubjectDpProfile; isAbhay: boolean } {
  const idLower = subjectId.toLowerCase().trim();
  const batchLower = `${batchId} ${batchTitle}`.toLowerCase();
  const combined = `${idLower} ${subjectTitle.toLowerCase()}`;
  const isAbhay =
    batchLower.includes('abhay') || idLower.startsWith('abhay_') || combined.includes('abhay');

  if (SUBJECT_DP_PROFILES[idLower]) {
    return { profile: SUBJECT_DP_PROFILES[idLower], isAbhay };
  }

  const prefix = isAbhay ? 'abhay_' : '';

  if (/\bmath|maths|mathematics\b/.test(combined)) {
    return {
      profile: SUBJECT_DP_PROFILES[`${prefix}math`] || SUBJECT_DP_PROFILES.abhay_math,
      isAbhay
    };
  }
  if (/\bscience|physics|chemistry|biology|sci\b/.test(combined)) {
    return {
      profile: SUBJECT_DP_PROFILES[`${prefix}science`] || SUBJECT_DP_PROFILES.abhay_science,
      isAbhay
    };
  }
  if (/\bsst|social\s*science|history|geography|civics|economics\b/.test(combined)) {
    return {
      profile: SUBJECT_DP_PROFILES[`${prefix}sst`] || SUBJECT_DP_PROFILES.abhay_sst,
      isAbhay
    };
  }
  if (/\benglish|eng\b/.test(combined)) {
    return {
      profile: SUBJECT_DP_PROFILES[`${prefix}english`] || SUBJECT_DP_PROFILES.abhay_english,
      isAbhay
    };
  }
  if (/\bhindi|hin\b/.test(combined)) {
    return {
      profile: SUBJECT_DP_PROFILES[`${prefix}hindi`] || SUBJECT_DP_PROFILES.abhay_hindi,
      isAbhay
    };
  }
  if (/\bsanskrit\b/.test(combined)) {
    return { profile: SUBJECT_DP_PROFILES.abhay_sanskrit, isAbhay };
  }
  if (/\b(artificial\s*intelligence|ai)\b/.test(combined)) {
    return {
      profile: SUBJECT_DP_PROFILES[`${prefix}ai`] || SUBJECT_DP_PROFILES.abhay_ai,
      isAbhay
    };
  }
  if (/\b(information\s*technology|it)\b/.test(combined)) {
    return {
      profile: SUBJECT_DP_PROFILES[`${prefix}it`] || SUBJECT_DP_PROFILES.abhay_it,
      isAbhay
    };
  }
  if (/\bmarathon\b/.test(combined)) {
    return { profile: SUBJECT_DP_PROFILES.marathon, isAbhay };
  }

  return {
    profile: {
      dpUrl: isAbhay ? '/abhay-2027-without-brahmastra.jpg' : '/aarambh-2-batch-hd.jpg',
      teacher: 'Next Toppers Faculty',
      subjectLabel: subjectTitle || 'Lecture',
      accent: '#00C896'
    },
    isAbhay
  };
}

export function resolveNextToppersDpSync(
  params: ResolveNextToppersLectureDpParams
): ResolvedNextToppersLectureDp {
  const title = (params.title || '').trim();
  const subjectId = (params.subjectId || '').trim();
  const subjectTitle = (params.subjectTitle || '').trim();
  const batchId = (params.batchId || '').trim();
  const batchTitle = (params.batchTitle || '').trim();
  const videoUrl = (params.videoUrl || '').trim();

  const { profile, isAbhay } = resolveProfileLocal(subjectId, subjectTitle, batchId, batchTitle);
  const ytId = extractYouTubeId(videoUrl);
  const ytThumb = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;

  const batchLabel = isAbhay
    ? 'Abhay Batch 2027'
    : batchTitle ||
      (batchId.toLowerCase().includes('udaan')
        ? 'Udaan Class 10'
        : batchId.toLowerCase().includes('project_45')
        ? 'Project 45'
        : 'Next Toppers');

  return {
    thumbnailUrl: ytThumb || profile.dpUrl,
    fallbackDpUrl: profile.dpUrl,
    courseBannerUrl: isAbhay ? NT_ABHAY_2027_COURSE_BANNER : '/aarambh-2-batch-hd.jpg',
    teacher: profile.teacher,
    subjectLabel: profile.subjectLabel,
    batchLabel,
    lectureBadge: extractLectureBadgeLocal(title),
    accent: profile.accent,
    source: ytThumb ? 'youtube' : 'batch_dp'
  };
}

function buildCacheKey(params: ResolveNextToppersLectureDpParams): string {
  return [
    (params.batchId || '').trim().toLowerCase(),
    (params.subjectId || '').trim().toLowerCase(),
    (params.subjectTitle || '').trim().toLowerCase(),
    (params.title || '').trim().toLowerCase(),
    (params.videoUrl || '').trim().slice(0, 120)
  ].join('|');
}

function isSafeResolvedUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const clean = raw.trim();
  if (!clean) return false;
  if (clean.startsWith('/')) return !clean.startsWith('//') && !clean.includes('..');
  return clean.startsWith('https://');
}

export async function fetchNextToppersLectureDp(
  params: ResolveNextToppersLectureDpParams
): Promise<ResolvedNextToppersLectureDp | null> {
  const key = buildCacheKey(params);
  const cached = DP_CACHE.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.data;
  }

  const inflight = INFLIGHT_REQUESTS.get(key);
  if (inflight) return inflight;

  const query = new URLSearchParams();
  if (params.title) query.set('title', params.title.slice(0, 220));
  if (params.subjectId) query.set('subjectId', params.subjectId.slice(0, 80));
  if (params.subjectTitle) query.set('subjectTitle', params.subjectTitle.slice(0, 100));
  if (params.batchId) query.set('batchId', params.batchId.slice(0, 60));
  if (params.chapter) query.set('chapter', params.chapter.slice(0, 120));
  if (params.videoUrl) query.set('videoUrl', params.videoUrl.slice(0, 600));

  const promise = (async (): Promise<ResolvedNextToppersLectureDp | null> => {
    try {
      const resp = await fetch(`/api/nexttoppers/lecture-dp?${query.toString()}`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });
      if (!resp.ok) return null;
      const json = await resp.json();
      if (!json || json.ok !== true) return null;

      const local = resolveNextToppersDpSync(params);
      const resolved: ResolvedNextToppersLectureDp = {
        thumbnailUrl: isSafeResolvedUrl(json.thumbnailUrl) ? json.thumbnailUrl : local.thumbnailUrl,
        fallbackDpUrl: isSafeResolvedUrl(json.fallbackDpUrl) ? json.fallbackDpUrl : local.fallbackDpUrl,
        courseBannerUrl: isSafeResolvedUrl(json.courseBannerUrl)
          ? json.courseBannerUrl
          : local.courseBannerUrl,
        teacher: typeof json.teacher === 'string' && json.teacher.trim() ? json.teacher.trim() : local.teacher,
        subjectLabel:
          typeof json.subjectLabel === 'string' && json.subjectLabel.trim()
            ? json.subjectLabel.trim()
            : local.subjectLabel,
        batchLabel:
          typeof json.batchLabel === 'string' && json.batchLabel.trim()
            ? json.batchLabel.trim()
            : local.batchLabel,
        lectureBadge:
          typeof json.lectureBadge === 'string' && json.lectureBadge.trim()
            ? json.lectureBadge.trim()
            : local.lectureBadge,
        accent: typeof json.accent === 'string' && json.accent.trim() ? json.accent.trim() : local.accent,
        source:
          json.source === 'live_catalog' || json.source === 'youtube' || json.source === 'batch_dp'
            ? json.source
            : local.source
      };

      if (DP_CACHE.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = DP_CACHE.keys().next().value;
        if (oldestKey) DP_CACHE.delete(oldestKey);
      }
      DP_CACHE.set(key, { fetchedAt: Date.now(), data: resolved });
      return resolved;
    } catch {
      return null;
    }
  })().finally(() => {
    INFLIGHT_REQUESTS.delete(key);
  });

  INFLIGHT_REQUESTS.set(key, promise);
  return promise;
}

export function useNextToppersLectureDp(
  params: ResolveNextToppersLectureDpParams
): ResolvedNextToppersLectureDp {
  const cacheKey = useMemo(
    () => buildCacheKey(params),
    [params.title, params.subjectId, params.subjectTitle, params.batchId, params.videoUrl]
  );

  const initialSync = useMemo(() => {
    const cached = DP_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      return cached.data;
    }
    return resolveNextToppersDpSync(params);
  }, [cacheKey, params.batchTitle, params.chapter]);

  const [resolved, setResolved] = useState<ResolvedNextToppersLectureDp>(initialSync);

  useEffect(() => {
    setResolved(initialSync);
    let cancelled = false;
    fetchNextToppersLectureDp(params).then((remote) => {
      if (!cancelled && remote) {
        setResolved(remote);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cacheKey, initialSync]);

  return resolved;
}

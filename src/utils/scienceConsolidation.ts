export interface CustomFolderParentHint {
  id: string;
  title?: string;
  kind?: string;
  parentId?: string;
}

const BATCH_SCIENCE_TARGET_BY_PARENT: Record<string, string> = {
  aarambh: 'science',
  next_toppers: 'science',
  abhay_26: 'abhay_science',
  udaan_10: 'udaan_science',
  project_45: 'p45_science'
};

function stripKnownPrefix(value: string): { prefix: string; rest: string } {
  const lower = (value || '').trim().toLowerCase();
  if (lower.startsWith('udaan_')) return { prefix: 'udaan_', rest: lower.slice(6) };
  if (lower.startsWith('p45_')) return { prefix: 'p45_', rest: lower.slice(4) };
  if (lower.startsWith('abhay_')) return { prefix: 'abhay_', rest: lower.slice(6) };
  if (lower.startsWith('aarambh_')) return { prefix: '', rest: lower.slice(8) };
  if (lower.startsWith('ar27_')) return { prefix: '', rest: lower.slice(5) };
  if (lower.startsWith('snf_')) return { prefix: '', rest: lower.slice(4) };
  return { prefix: '', rest: lower };
}

/**
 * Matches standalone Physics / Chemistry / Biology folders or any combination of them
 * (e.g., "physics", "chemistry", "biology", "pcb", "Physics + Chemistry", "Phy & Chem"),
 * while deliberately NOT matching "Science", "Social Science", or "Science and Fun".
 */
export function isSeparateScienceBranch(rawValue: string | undefined | null): boolean {
  const raw = (rawValue || '').trim().toLowerCase();
  if (!raw) return false;

  // Preserve root/other batch names that contain "science"
  if (raw === 'science' || raw === 'social science' || raw === 'sst' || raw.includes('science and fun') || raw.includes('science_and_fun')) {
    return false;
  }

  const { rest } = stripKnownPrefix(raw);
  if (!rest || rest === 'science') return false;

  // Strip generated custom folder prefix/suffix like `subject_physics_a1b2`
  const unwrapped = rest
    .replace(/^subject_/, '')
    .replace(/_[a-z0-9]{4}$/, '')
    .trim();

  const normalizedPhrase = unwrapped
    .replace(/[+&/,|-]+/g, ' ')
    .replace(/\band\b/g, ' ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalizedPhrase) return false;

  // Common PCB shorthand tokens
  if (normalizedPhrase === 'pcb' || normalizedPhrase === 'phy chem bio' || normalizedPhrase === 'phy chem' || normalizedPhrase === 'chem bio' || normalizedPhrase === 'phy bio') {
    return true;
  }

  const tokens = normalizedPhrase.split(' ').filter(Boolean);
  if (tokens.length === 0) return false;

  const scienceSubTokens = new Set([
    'physics',
    'chemistry',
    'biology',
    'phy',
    'chem',
    'bio',
    'pcb',
    'science'
  ]);

  const hasSubDiscipline = tokens.some(
    (t) =>
      t === 'physics' ||
      t === 'chemistry' ||
      t === 'biology' ||
      t === 'phy' ||
      t === 'chem' ||
      t === 'bio' ||
      t === 'pcb'
  );

  return hasSubDiscipline && tokens.every((t) => scienceSubTokens.has(t));
}

const BATCH_LANGUAGE_TARGET_BY_PARENT: Record<string, Record<'hindi' | 'english', string>> = {
  aarambh: { hindi: 'hindi', english: 'english' },
  next_toppers: { hindi: 'hindi', english: 'english' },
  abhay_26: { hindi: 'abhay_hindi', english: 'abhay_english' },
  udaan_10: { hindi: 'udaan_hindi', english: 'udaan_english' },
  project_45: { hindi: 'p45_hindi', english: 'p45_english' }
};

export type LanguageCourseTrackId = 'hindi_a' | 'hindi_b' | 'english_a' | 'english_b';

export interface LanguageCourseTrackMeta {
  id: LanguageCourseTrackId;
  parentBaseKey: 'hindi' | 'english';
  title: string;
  code: string;
  subtitle: string;
}

const LANGUAGE_TRACKS_BY_PARENT: Record<'hindi' | 'english', LanguageCourseTrackMeta[]> = {
  hindi: [
    {
      id: 'hindi_a',
      parentBaseKey: 'hindi',
      title: 'Hindi A',
      code: 'HIN-A',
      subtitle: 'Course A · क्षितिज, कृतिका, व्याकरण & प्रश्नोत्तर'
    },
    {
      id: 'hindi_b',
      parentBaseKey: 'hindi',
      title: 'Hindi B',
      code: 'HIN-B',
      subtitle: 'Course B · स्पर्श, संचयन, व्याकरण & प्रश्नोत्तर'
    }
  ],
  english: [
    {
      id: 'english_a',
      parentBaseKey: 'english',
      title: 'English A',
      code: 'ENG-A',
      subtitle: 'Course A · First Flight, Literature & Grammar'
    },
    {
      id: 'english_b',
      parentBaseKey: 'english',
      title: 'English B',
      code: 'ENG-B',
      subtitle: 'Course B · Footprints, Writing Skills & Practice'
    }
  ]
};

function normalizePhraseForLanguageCheck(rawValue: string | undefined | null): string {
  const raw = (rawValue || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/(?:हिन्दी|हिंदी)/g, 'hindi')
    .trim()
    .toLowerCase();
  if (!raw) return '';
  let unwrapped = stripKnownPrefix(raw).rest
    .replace(
      /(?:^|[\s_\-+&/,|()[\]{}:.])(?:courc(?:e|es)?|corse|cours)(?=$|[\s_\-+&/,|()[\]{}:.ab])/g,
      (match) => match.replace(/(?:courc(?:e|es)?|corse|cours)/, 'course')
    )
    .replace(/hindi(?:course|cource|corse|cours)/g, 'hindi course ')
    .replace(/english(?:course|cource|corse|cours)/g, 'english course ')
    .replace(/(?:course|cource|corse|cours)a(?=$|[\s_\-+&/,|()[\]{}:.])/g, 'course a')
    .replace(/(?:course|cource|corse|cours)b(?=$|[\s_\-+&/,|()[\]{}:.])/g, 'course b');
  // Iteratively strip any custom folder kind/batch prefixes & trailing timestamp/hash IDs
  for (let i = 0; i < 4; i++) {
    unwrapped = unwrapped
      .replace(/^(?:subject|sub_batch|batch|custom|folder|nt|class10|class_10|10th|class_10th)[_-]/, '')
      .trim();
  }
  if (!/_(?:course|hindi|english|batch|notes|a|b)$/i.test(unwrapped)) {
    unwrapped = unwrapped
      .replace(/_[a-z0-9]{4,}$/, '')
      .trim();
  }
  return unwrapped
    .replace(/[+&/,|\-()[\]{}:._]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LANGUAGE_TRACK_PATTERNS = {
  hindiA:
    /\bhindi\s+(?:(?:class\s*)?(?:10|10th|2026|2027|cbse|new|old)\s+)*(?:course\s+a|a\s+course|a)\b|\bcourse\s+a\s+hindi\b/,
  hindiB:
    /\bhindi\s+(?:(?:class\s*)?(?:10|10th|2026|2027|cbse|new|old)\s+)*(?:course\s+b|b\s+course|b)\b|\bcourse\s+b\s+hindi\b/,
  hindiCourseGeneric:
    /\bhindi\s+(?:[a-z0-9]+\s+){0,3}course\b|\bcourse\s+(?:a|b)\b.*\bhindi\b/,
  englishA:
    /\benglish\s+(?:(?:class\s*)?(?:10|10th|2026|2027|cbse|new|old)\s+)*(?:course\s+a|a\s+course|a)\b|\bcourse\s+a\s+english\b/,
  englishB:
    /\benglish\s+(?:(?:class\s*)?(?:10|10th|2026|2027|cbse|new|old)\s+)*(?:course\s+b|b\s+course|b)\b|\bcourse\s+b\s+english\b/,
  englishCourseGeneric:
    /\benglish\s+(?:[a-z0-9]+\s+){0,3}course\b|\bcourse\s+(?:a|b)\b.*\benglish\b/
};

/**
 * Matches standalone separated language course folders such as
 * "Hindi Course A", "Hindi Course A (Class 10)", "Hindi A", "Hindi B", "Hindi Course B",
 * "English A", "English Course A", etc.
 * Deliberately returns false for the unified "Hindi" and "English" parent folders.
 */
export function isSeparateLanguageCourseFolder(rawValue: string | undefined | null): boolean {
  const normalized = normalizePhraseForLanguageCheck(rawValue);
  if (!normalized || normalized === 'hindi' || normalized === 'english' || normalized === 'hinglish') {
    return false;
  }
  return (
    LANGUAGE_TRACK_PATTERNS.hindiA.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.hindiB.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.hindiCourseGeneric.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishA.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishB.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishCourseGeneric.test(normalized)
  );
}

export function getLanguageCourseParentSubjectKey(
  rawValue: string | undefined | null
): 'hindi' | 'english' | null {
  const normalized = normalizePhraseForLanguageCheck(rawValue);
  if (!normalized) return null;
  if (
    normalized === 'hindi' ||
    LANGUAGE_TRACK_PATTERNS.hindiA.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.hindiB.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.hindiCourseGeneric.test(normalized)
  ) {
    return 'hindi';
  }
  if (
    normalized === 'english' ||
    LANGUAGE_TRACK_PATTERNS.englishA.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishB.test(normalized) ||
    LANGUAGE_TRACK_PATTERNS.englishCourseGeneric.test(normalized)
  ) {
    return 'english';
  }
  return null;
}

export function detectExplicitLanguageCourseTrack(
  rawValue: string | undefined | null
): LanguageCourseTrackId | null {
  const normalized = normalizePhraseForLanguageCheck(rawValue);
  if (!normalized) return null;

  if (
    LANGUAGE_TRACK_PATTERNS.hindiB.test(normalized) ||
    /\b(sparsh|sanchayan)\b/.test(normalized)
  ) {
    return 'hindi_b';
  }
  if (
    LANGUAGE_TRACK_PATTERNS.hindiA.test(normalized) ||
    /\b(kshitij|kritika)\b/.test(normalized)
  ) {
    return 'hindi_a';
  }
  if (LANGUAGE_TRACK_PATTERNS.englishB.test(normalized)) {
    return 'english_b';
  }
  if (LANGUAGE_TRACK_PATTERNS.englishA.test(normalized)) {
    return 'english_a';
  }
  return null;
}

export function getLanguageCourseTracksForSubject(
  rawSubjectId: string | undefined | null
): LanguageCourseTrackMeta[] {
  const base = getNormalizedSubjectBase(rawSubjectId);
  if (base === 'hindi') return LANGUAGE_TRACKS_BY_PARENT.hindi;
  if (base === 'english') return LANGUAGE_TRACKS_BY_PARENT.english;
  return [];
}

export function getLanguageCourseTrackMeta(
  trackId: string | undefined | null
): LanguageCourseTrackMeta | null {
  const clean = (trackId || '').trim().toLowerCase();
  if (!clean) return null;
  for (const list of Object.values(LANGUAGE_TRACKS_BY_PARENT)) {
    const found = list.find((t) => t.id === clean);
    if (found) return found;
  }
  return null;
}

export function resolveMaterialLanguageCourseTrack(
  mat: {
    subjectId?: string | null;
    categoryFolderId?: string | null;
    title?: string | null;
    chapter?: string | null;
    description?: string | null;
  },
  customFolders: CustomFolderParentHint[] = []
): LanguageCourseTrackId | null {
  const subjLower = (mat.subjectId || '').trim().toLowerCase();
  const matchingCustom = customFolders.find(
    (f) => f && f.id && f.id.toLowerCase() === subjLower
  );
  const parentKey =
    getLanguageCourseParentSubjectKey(subjLower) ||
    getLanguageCourseParentSubjectKey(matchingCustom?.title);

  if (!parentKey) return null;

  const explicitCat = (mat.categoryFolderId || '').trim().toLowerCase();
  if (parentKey === 'hindi' && (explicitCat === 'hindi_a' || explicitCat === 'hindi_b')) {
    return explicitCat;
  }
  if (parentKey === 'english' && (explicitCat === 'english_a' || explicitCat === 'english_b')) {
    return explicitCat;
  }

  const fromSubjectId = detectExplicitLanguageCourseTrack(subjLower);
  if (fromSubjectId && fromSubjectId.startsWith(parentKey)) {
    return fromSubjectId;
  }

  const fromCustomTitle = detectExplicitLanguageCourseTrack(matchingCustom?.title);
  if (fromCustomTitle && fromCustomTitle.startsWith(parentKey)) {
    return fromCustomTitle;
  }

  const combinedText = `${mat.title || ''} ${mat.chapter || ''} ${mat.description || ''}`;
  const fromText = detectExplicitLanguageCourseTrack(combinedText);
  if (fromText && fromText.startsWith(parentKey)) {
    return fromText;
  }

  return parentKey === 'hindi' ? 'hindi_a' : 'english_a';
}

export function resolveConsolidatedScienceSubjectId(
  rawSubjectId: string | undefined | null,
  customFolders: CustomFolderParentHint[] = []
): string {
  const clean = (rawSubjectId || '').trim();
  if (!clean) return 'science';
  const lower = clean.toLowerCase();

  // Check if a custom subject folder points to a separate Physics/Chemistry/Biology/combo folder
  const matchingCustom = customFolders.find(
    (f) => f && f.id && f.id.toLowerCase() === lower
  );
  if (
    matchingCustom &&
    (isSeparateScienceBranch(matchingCustom.id) || isSeparateScienceBranch(matchingCustom.title))
  ) {
    const parent = (matchingCustom.parentId || '').trim().toLowerCase();
    return BATCH_SCIENCE_TARGET_BY_PARENT[parent] || 'science';
  }

  // Consolidate separated language course custom folders (e.g. "Hindi Course A") into the batch's Hindi/English
  if (
    matchingCustom &&
    (isSeparateLanguageCourseFolder(matchingCustom.id) || isSeparateLanguageCourseFolder(matchingCustom.title))
  ) {
    const langParent =
      getLanguageCourseParentSubjectKey(matchingCustom.title) ||
      getLanguageCourseParentSubjectKey(matchingCustom.id);
    if (langParent) {
      const parentBatch = (matchingCustom.parentId || '').trim().toLowerCase();
      return BATCH_LANGUAGE_TARGET_BY_PARENT[parentBatch]?.[langParent] || langParent;
    }
  }

  // Consolidate legacy built-in hindi_b (udaan_hindi_b, p45_hindi_b, etc.) or direct custom IDs into parent batch's hindi/english
  if (isSeparateLanguageCourseFolder(lower)) {
    const langParent = getLanguageCourseParentSubjectKey(lower);
    if (langParent) {
      const { prefix } = stripKnownPrefix(lower);
      if (prefix === 'udaan_') return `udaan_${langParent}`;
      if (prefix === 'p45_') return `p45_${langParent}`;
      if (prefix === 'abhay_') return `abhay_${langParent}`;
      return langParent;
    }
  }

  if (!isSeparateScienceBranch(lower)) {
    return clean;
  }

  const { prefix } = stripKnownPrefix(lower);
  if (prefix === 'udaan_') return 'udaan_science';
  if (prefix === 'p45_') return 'p45_science';
  if (prefix === 'abhay_') return 'abhay_science';
  return 'science';
}

export function getBatchScopeForSubjectId(
  rawSubjectId: string | undefined | null,
  customFolders: CustomFolderParentHint[] = []
): string {
  const clean = (rawSubjectId || '').trim().toLowerCase();
  if (!clean) return 'aarambh';

  if (clean.startsWith('abhay_')) return 'abhay';
  if (clean.startsWith('udaan_')) return 'udaan';
  if (clean.startsWith('p45_')) return 'p45';
  if (clean === 'mps_works' || clean === 'mps') return 'mps';

  const matchingCustom = customFolders.find(
    (f) => f && f.id && f.id.toLowerCase() === clean
  );
  if (matchingCustom?.parentId) {
    const parent = matchingCustom.parentId.trim().toLowerCase();
    if (parent === 'abhay_26') return 'abhay';
    if (parent === 'udaan_10') return 'udaan';
    if (parent === 'project_45') return 'p45';
    if (parent === 'aarambh') return 'aarambh';
    if (parent && parent !== 'root') return `custom:${parent}`;
  }

  return 'aarambh';
}

export function getNormalizedSubjectBase(rawSubjectId: string | undefined | null): string {
  const { rest } = stripKnownPrefix(rawSubjectId || '');
  if (rest === 'maths' || rest === 'mathematics') return 'math';
  if (rest === 'social' || rest === 'social_science' || rest === 'social_studies') return 'sst';
  if (rest === 'mps') return 'mps_works';
  if (isSeparateScienceBranch(rest)) return 'science';
  const langParent = getLanguageCourseParentSubjectKey(rest);
  if (langParent) return langParent;
  return rest;
}

/**
 * Strictly isolates materials per batch (e.g., Aarambh vs Abhay vs Udaan vs Project 45)
 * while consolidating Physics/Chemistry/Biology into `science` within that SAME batch
 * and Hindi A/B or English A/B into `hindi` / `english` within that SAME batch.
 */
export function doesMaterialBelongToSubject(
  materialSubjectId: string | undefined | null,
  targetSubjectId: string | undefined | null,
  customFolders: CustomFolderParentHint[] = []
): boolean {
  const matExact = (materialSubjectId || '').trim().toLowerCase();
  const targetExact = (targetSubjectId || '').trim().toLowerCase();
  if (!matExact || !targetExact) return false;

  const matScope = getBatchScopeForSubjectId(matExact, customFolders);
  const targetScope = getBatchScopeForSubjectId(targetExact, customFolders);
  if (matScope !== targetScope) return false;

  if (matExact === targetExact) return true;

  const matchingCustom = customFolders.find(
    (f) => f && f.id && f.id.toLowerCase() === matExact
  );
  const matLangParent = matchingCustom?.title
    ? getLanguageCourseParentSubjectKey(matchingCustom.title)
    : null;

  const matBase = matLangParent || getNormalizedSubjectBase(matExact);
  const targetBase = getNormalizedSubjectBase(targetExact);

  if (targetBase === 'science') {
    return matBase === 'science';
  }
  if (targetBase === 'hindi') {
    return matBase === 'hindi';
  }
  if (targetBase === 'english') {
    return matBase === 'english';
  }

  return matBase === targetBase;
}

/**
 * Deterministic single-bucket subfolder resolver so every study item belongs to
 * exactly ONE primary subfolder (zero double-counting across folders).
 */
export function resolveMaterialPrimarySubFolderId(mat: {
  subFolderId?: string | null;
  type?: string | null;
  subjectId?: string | null;
}): string {
  const rawSub = (mat.subFolderId || '').trim().toLowerCase();
  const rawType = (mat.type || '').trim().toLowerCase();

  if (rawSub === 'photos' || rawType === 'photo') {
    return 'photos';
  }

  if (rawSub === 'test') {
    return 'qna';
  }

  if (rawSub && rawSub !== 'notes') {
    return rawSub;
  }

  if (!rawSub && rawType === 'video') {
    return 'lecture';
  }

  if (!rawSub && rawType === 'link') {
    return 'online_mcq';
  }

  const base = getNormalizedSubjectBase(mat.subjectId);
  if (!rawSub && base === 'marathon' && rawType !== 'pdf' && rawType !== 'notes' && rawType !== 'link') {
    return 'lecture';
  }

  return rawSub || 'notes';
}

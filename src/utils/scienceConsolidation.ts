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
  return rest;
}

/**
 * Strictly isolates materials per batch (e.g., Aarambh vs Abhay vs Udaan vs Project 45)
 * while consolidating Physics/Chemistry/Biology into `science` within that SAME batch
 * and Hindi A/B into `hindi` within that SAME batch.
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

  const matBase = getNormalizedSubjectBase(matExact);
  const targetBase = getNormalizedSubjectBase(targetExact);

  if (targetBase === 'science') {
    return matBase === 'science';
  }
  if (targetBase === 'hindi') {
    return matBase === 'hindi' || matBase === 'hindi_b';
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

  if (rawSub && rawSub !== 'notes') {
    return rawSub;
  }

  if (!rawSub && rawType === 'video') {
    return 'lecture';
  }

  const base = getNormalizedSubjectBase(mat.subjectId);
  if (!rawSub && base === 'marathon' && rawType !== 'pdf' && rawType !== 'notes') {
    return 'lecture';
  }

  return rawSub || 'notes';
}

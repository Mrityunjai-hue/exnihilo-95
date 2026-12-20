/**
 * challengePool.ts — Verified Competitive Question Pool, Non-Repeating Shuffle-Bag Randomizer
 * & Clean Column-Schema Card Extractor.
 *
 * Filters out vague synthetic placeholders (#3001..#3048 whose descriptions omit thresholds)
 * so 100% of Mock Interview and PvP rounds contain unambiguous, real SQL challenges.
 */

import { CHALLENGE_INDEX, type ChallengeMetadata, type ChallengeDifficulty, type SQLChallenge } from '../data/challenges';

export function getVerifiedCompetitivePool(): ChallengeMetadata[] {
  return CHALLENGE_INDEX.filter((c) => c.id < 3000);
}

/**
 * Deterministic date-seeded "SQL of the Day" selector (zero server required).
 * Every user on the same YYYY-MM-DD UTC date receives the exact same challenge.
 */
export function getDailyChallengeMeta(dateKey?: string): { challenge: ChallengeMetadata; dateKey: string } {
  const key = dateKey || new Date().toISOString().slice(0, 10);
  const pool = getVerifiedCompetitivePool();
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % Math.max(1, pool.length);
  return { challenge: pool[idx] || CHALLENGE_INDEX[0], dateKey: key };
}

/** Deterministic seeded PRNG (Mulberry32) */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateCryptoSeed(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] || Date.now();
  }
  return Math.floor(Math.random() * 0xffffffff);
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export interface PickChallengesOptions {
  count: number;
  difficulties?: ChallengeDifficulty[];
  domains?: string[];
  companyTag?: string;
  recentIds?: number[];
  excludeIds?: number[];
  explicitIds?: number[];
  seed?: number;
}

/**
 * Picks fresh, non-repeating challenges using a Shuffle-Bag strategy:
 * - Never includes #3001..#3048 vague placeholders
 * - Never repeats excludeIds (current session / rematch lockout) when alternatives exist
 * - Prefers items NOT in recentIds (last ~40 played) before recycling
 * - Spills Expert -> Hard -> Medium gracefully and stratifies across distinct domains
 */
export function pickNonRepeatingChallenges(opts: PickChallengesOptions): ChallengeMetadata[] {
  if (Array.isArray(opts.explicitIds) && opts.explicitIds.length > 0) {
    const poolById = new Map(CHALLENGE_INDEX.map((c) => [c.id, c]));
    const picked = opts.explicitIds.map((id) => poolById.get(id)).filter((c): c is ChallengeMetadata => Boolean(c));
    if (picked.length > 0) return picked.slice(0, Math.max(1, opts.count));
  }

  const verified = getVerifiedCompetitivePool();
  const rng = createSeededRng(opts.seed ?? generateCryptoSeed());
  const excludeSet = new Set(opts.excludeIds || []);
  const recentSet = new Set(opts.recentIds || []);

  // Build eligible base pool by company & domain
  let candidates = verified.filter((c) => !excludeSet.has(c.id));
  if (candidates.length < opts.count) {
    candidates = verified;
  }

  if (opts.domains && opts.domains.length > 0 && !opts.domains.includes('All')) {
    const domSet = new Set(opts.domains);
    const domainFiltered = candidates.filter((c) => domSet.has(c.domain));
    if (domainFiltered.length >= Math.min(opts.count, 1)) {
      candidates = domainFiltered;
    }
  }

  if (opts.companyTag && opts.companyTag !== 'All') {
    const companyFiltered = candidates.filter((c) => c.companyTags.includes(opts.companyTag!));
    if (companyFiltered.length >= opts.count) {
      candidates = companyFiltered;
    } else if (companyFiltered.length > 0) {
      // Combine company-tagged picks first + fill remaining cleanly from non-excluded pool
      const remainingPool = candidates.filter((c) => !companyFiltered.some((cf) => cf.id === c.id));
      candidates = [...companyFiltered, ...shuffleWithRng(remainingPool, rng)];
    }
  }

  const targetDiffs: ChallengeDifficulty[] =
    opts.difficulties && opts.difficulties.length > 0
      ? opts.difficulties
      : Array.from({ length: opts.count }, () => 'Medium' as ChallengeDifficulty);

  const selected: ChallengeMetadata[] = [];
  const usedIds = new Set<number>();
  const usedDomains = new Set<string>();

  const spillOrder = (d: ChallengeDifficulty): ChallengeDifficulty[] => {
    if (d === 'Expert') return ['Expert', 'Hard', 'Medium', 'Easy'];
    if (d === 'Hard') return ['Hard', 'Medium', 'Easy'];
    if (d === 'Medium') return ['Medium', 'Easy', 'Hard'];
    return ['Easy', 'Medium', 'Hard'];
  };

  for (let i = 0; i < opts.count; i++) {
    const desired = targetDiffs[i % targetDiffs.length];
    let chosen: ChallengeMetadata | undefined;

    for (const tier of spillOrder(desired)) {
      const tierPool = candidates.filter((c) => c.difficulty === tier && !usedIds.has(c.id));
      if (tierPool.length === 0) continue;

      // Prefer unseen recently + unseen domain in current draw
      const freshAndDistinct = tierPool.filter((c) => !recentSet.has(c.id) && !usedDomains.has(c.domain));
      const freshAnyDomain = tierPool.filter((c) => !recentSet.has(c.id));
      const distinctAnyAge = tierPool.filter((c) => !usedDomains.has(c.domain));

      const bucket =
        freshAndDistinct.length > 0
          ? freshAndDistinct
          : freshAnyDomain.length > 0
          ? freshAnyDomain
          : distinctAnyAge.length > 0
          ? distinctAnyAge
          : tierPool;

      const shuffled = shuffleWithRng(bucket, rng);
      chosen = shuffled[0];
      break;
    }

    if (chosen) {
      selected.push(chosen);
      usedIds.add(chosen.id);
      usedDomains.add(chosen.domain);
    }
  }

  // Fill any shortfall safely from remaining verified pool
  if (selected.length < opts.count) {
    const rest = shuffleWithRng(
      verified.filter((c) => !usedIds.has(c.id)),
      rng
    );
    for (const item of rest) {
      if (selected.length >= opts.count) break;
      selected.push(item);
      usedIds.add(item.id);
    }
  }

  return selected;
}

export interface ColumnSchemaBadge {
  name: string;
  type: string;
  constraints: string[]; // e.g. ['PK', 'FK']
  formatExamples: string[]; // Concise format/enum samples without dumping full table rows
}

export interface ChallengeColumnCardInfo {
  tables: Array<{
    tableName: string;
    columns: ColumnSchemaBadge[];
  }>;
  outputColumns: string[];
  requireOrder: boolean;
}

/**
 * Extracts crisp Table/Column/Type/Key info + minimal string/enum format hints
 * so PvP Band 2 shows Question + Columns Info Only cleanly without sample table clutter.
 */
export function extractColumnSchemaInfo(challenge: SQLChallenge): ChallengeColumnCardInfo {
  const ddl = challenge.inputSchemaSql || '';

  const tables = (challenge.inputTables || []).map((tbl) => {
    const cols: ColumnSchemaBadge[] = (tbl.columns || []).map((col, colIdx) => {
      const constraints: string[] = [];
      const colEsc = col.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${colEsc}\\b[^,;)]*\\bPRIMARY\\s+KEY\\b|PRIMARY\\s+KEY\\s*\\([^)]*\\b${colEsc}\\b`, 'i').test(ddl)) {
        constraints.push('PK');
      }
      if (new RegExp(`FOREIGN\\s+KEY\\s*\\([^)]*\\b${colEsc}\\b|\\b${colEsc}\\b[^,;)]*\\bREFERENCES\\b`, 'i').test(ddl)) {
        constraints.push('FK');
      } else if (/id$/i.test(col.name) && colIdx > 0 && /int/i.test(col.type)) {
        constraints.push('KEY');
      }

      // Extract up to 2 short distinct string/enum examples so learners know exact casing ('m'/'f', 'Active')
      const formatExamples: string[] = [];
      const isStringOrDate = /char|varchar|text|enum|date|timestamp/i.test(col.type);
      if (isStringOrDate && Array.isArray(tbl.rows)) {
        const seen = new Set<string>();
        for (const r of tbl.rows) {
          const val = Array.isArray(r) ? r[colIdx] : undefined;
          if (typeof val === 'string' && val.trim().length > 0 && val.trim().length <= 20) {
            if (!seen.has(val)) {
              seen.add(val);
              formatExamples.push(val);
              if (formatExamples.length >= 2) break;
            }
          }
        }
      }

      return {
        name: col.name,
        type: col.type,
        constraints,
        formatExamples,
      };
    });

    return {
      tableName: tbl.tableName,
      columns: cols,
    };
  });

  return {
    tables,
    outputColumns: challenge.expectedOutput?.columns || [],
    requireOrder: Boolean(challenge.requireOrder || challenge.ordered),
  };
}

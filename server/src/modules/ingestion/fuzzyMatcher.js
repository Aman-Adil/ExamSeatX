const STOP_WORDS = new Set(['of', 'and', 'the', 'to', 'in', 'for', 'engineering', 'fundamentals', 'introduction', 'basic', 'principles']);

function normalizeTokens(str = '') {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function stringSimilarity(a, b) {
  const s1 = (a || '').toLowerCase().trim();
  const s2 = (b || '').toLowerCase().trim();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  return 1 - levenshtein(s1, s2) / Math.max(s1.length, s2.length);
}

/**
 * Compares two subject records and returns { score, reason }.
 */
export function compareSubjects(a, b) {
  const nameTokensA = normalizeTokens(a.name);
  const nameTokensB = normalizeTokens(b.name);
  const setA = new Set(nameTokensA);
  const setB = new Set(nameTokensB);

  const shared = nameTokensA.filter((t) => setB.has(t));
  const unionSize = new Set([...nameTokensA, ...nameTokensB]).size || 1;
  const tokenJaccard = shared.length / unionSize;

  const shortSim = stringSimilarity(a.short_name || a.shortName, b.short_name || b.shortName);
  const nameSim = stringSimilarity(a.name, b.name);

  // Boost when >=2 content words match (e.g., "System Design" in DSD & LSD)
  const sharedBoost = shared.length >= 2 ? 0.25 : shared.length === 1 ? 0.1 : 0;
  const score = Math.min(0.99, Number((tokenJaccard * 0.5 + nameSim * 0.25 + shortSim * 0.25 + sharedBoost).toFixed(4)));

  const reasons = [];
  if (shared.length > 0) reasons.push(`Shared keywords: "${[...new Set(shared)].join(', ')}"`);
  if (shortSim >= 0.6) reasons.push(`Similar abbreviation (${a.short_name} / ${b.short_name})`);
  if (reasons.length === 0) reasons.push('Textual similarity across subject titles');

  return { score, reason: reasons.join(' · ') };
}

export function findSimilarPairs(subjects, threshold = 0.4) {
  const pairs = [];
  for (let i = 0; i < subjects.length; i++) {
    for (let j = i + 1; j < subjects.length; j++) {
      const a = subjects[i];
      const b = subjects[j];
      const { score, reason } = compareSubjects(a, b);
      if (score >= threshold) {
        const [first, second] = a.id < b.id ? [a, b] : [b, a];
        pairs.push({ subjectAId: first.id, subjectBId: second.id, score, reason });
      }
    }
  }
  return pairs.sort((x, y) => y.score - x.score);
}

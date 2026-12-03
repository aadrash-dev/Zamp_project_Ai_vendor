const LEGAL_SUFFIXES = [
  'private limited',
  'pvt ltd',
  'pvt. ltd.',
  'ltd',
  'limited',
  'inc',
  'incorporated',
  'llc',
  'llp',
  'corp',
  'corporation',
  'gmbh',
  'plc',
  'pte ltd',
  'co',
  'company',
];

/**
 * Normalize company names for duplicate detection & comparison:
 * - lowercase & trim
 * - strip punctuation
 * - normalize whitespace
 * - carefully remove trailing legal entity suffixes
 */
export function normalizeCompanyName(name = '') {
  let normalized = String(name)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Iteratively strip known legal suffixes from the end
  let changed = true;
  while (changed && normalized.length > 0) {
    changed = false;
    for (const suffix of LEGAL_SUFFIXES) {
      const cleanSuffix = suffix.replace(/[^a-z0-9\s]/g, '').trim();
      const pattern = new RegExp(`(?:^|\\s)${cleanSuffix}$`);
      if (pattern.test(normalized)) {
        const candidate = normalized.replace(pattern, '').trim();
        if (candidate.length >= 2) {
          normalized = candidate;
          changed = true;
          break;
        }
      }
    }
  }

  return normalized;
}

/**
 * Compare two company or account-holder names with normalization.
 * Returns { exactNormalizedMatch, tokenSimilarity, matched }.
 */
export function compareEntityNames(nameA = '', nameB = '') {
  const normA = normalizeCompanyName(nameA);
  const normB = normalizeCompanyName(nameB);

  if (!normA || !normB) {
    return { exactNormalizedMatch: false, tokenSimilarity: 0, matched: false };
  }

  if (normA === normB) {
    return { exactNormalizedMatch: true, tokenSimilarity: 1, matched: true };
  }

  const tokensA = new Set(normA.split(' ').filter(Boolean));
  const tokensB = new Set(normB.split(' ').filter(Boolean));
  const intersection = [...tokensA].filter((t) => tokensB.has(t));
  const union = new Set([...tokensA, ...tokensB]);
  const jaccard = union.size > 0 ? intersection.length / union.size : 0;

  // Allow minor word-order or minor descriptor variance only when high similarity (>= 0.8)
  return {
    exactNormalizedMatch: false,
    tokenSimilarity: Number(jaccard.toFixed(2)),
    matched: jaccard >= 0.8,
  };
}

export function normalizeIdentifier(value = '') {
  return String(value).trim().toUpperCase().replace(/\s+/g, '');
}

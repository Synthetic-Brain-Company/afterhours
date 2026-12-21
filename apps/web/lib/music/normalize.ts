export type VersionTag =
  | 'original'
  | 'acoustic'
  | 'live'
  | 'remix'
  | 'remaster'
  | 'cover'
  | 'instrumental'
  | 'unknown';

export interface NormalizedTrackTitle {
  canonical: string;
  normalized: string;
  versionTag: VersionTag;
}

export function normalizeText(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const VERSION_PATTERNS: Array<[VersionTag, RegExp]> = [
  ['live', /\b(live(\s+at\b|\s+in\b|\s+from\b|\s+version|\s+session)?)\b/i],
  ['remix', /\b(remix|rework|edit|club\s+mix|dub\s+mix)\b/i],
  ['acoustic', /\b(acoustic|stripped|unplugged)\b/i],
  ['instrumental', /\b(instrumental|karaoke)\b/i],
  ['cover', /\b(cover|tribute)\b/i],
  ['remaster', /\b(remaster(ed)?|anniversary\s+edition|\d{4}\s+mix|bonus\s+track)\b/i],
];

export function parseTrackTitle(rawTitle: string): NormalizedTrackTitle {
  const canonical = rawTitle.trim().replace(/\s+/g, ' ');
  let versionTag: VersionTag = 'original';

  // Inspect parenthetical, bracketed, and trailing hyphen suffixes first.
  const suffixParts = canonical.match(/\(([^)]+)\)|\[([^\]]+)\]|\s+-\s+(.+)$/g) ?? [];
  const suffixText = suffixParts.join(' ');

  for (const [tag, regex] of VERSION_PATTERNS) {
    if (regex.test(suffixText)) {
      versionTag = tag;
      break;
    }
  }

  // Strip known edition/variant suffixes so "Sparks (Live)" and "Sparks" share normalizedTitle.
  const stripped = canonical
    .replace(/\s*\([^)]*(remaster|live|acoustic|remix|edit|bonus|version|session|instrumental|cover|mono|stereo)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*(remaster|live|acoustic|remix|edit|bonus|version|session|instrumental|cover|mono|stereo)[^\]]*\]/gi, '')
    .replace(/\s+-\s+.*(remaster|live|acoustic|remix|edit|bonus|version|session|instrumental|cover).*$/gi, '')
    .trim();

  return {
    canonical,
    normalized: normalizeText(stripped || canonical),
    versionTag,
  };
}

export function tokenSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const setA = new Set(na.split(' '));
  const setB = new Set(nb.split(' '));
  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

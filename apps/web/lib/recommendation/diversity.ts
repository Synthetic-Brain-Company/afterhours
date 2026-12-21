import type { ScoredCandidate } from './rank';

/**
 * Enforces artist diversity, duplicate/version deduplication, and near-duplicate spacing.
 */
export function diversifyCandidates(
  ranked: ScoredCandidate[],
  opts?: {
    targetCount?: number;
    maxPerArtist?: number;
    minVectorGap?: number;
    keepReferenceId?: string | null;
  }
): ScoredCandidate[] {
  const targetCount = opts?.targetCount ?? 8;
  const maxPerArtist = opts?.maxPerArtist ?? 1;
  const minVectorGap = opts?.minVectorGap ?? 0.015;

  const selected: ScoredCandidate[] = [];
  const artistCounts = new Map<string, number>();
  const seenKeys = new Set<string>();
  const seenIsrcs = new Set<string>();

  const trackKey = (c: ScoredCandidate) => `${c.track.artistId}::${c.track.normalizedTitle}`;

  // Reserve the anchor reference track first when it survived constraints.
  if (opts?.keepReferenceId) {
    const anchor = ranked.find((r) => r.track.id === opts.keepReferenceId);
    if (anchor) {
      selected.push(anchor);
      artistCounts.set(anchor.track.artistId, 1);
      seenKeys.add(trackKey(anchor));
      if (anchor.track.isrc) seenIsrcs.add(anchor.track.isrc);
    }
  }

  const pass = (strictArtist: boolean, strictGap: boolean) => {
    for (const candidate of ranked) {
      if (selected.length >= targetCount) break;
      const key = trackKey(candidate);
      if (seenKeys.has(key)) continue;
      if (candidate.track.isrc && seenIsrcs.has(candidate.track.isrc)) continue;

      const count = artistCounts.get(candidate.track.artistId) ?? 0;
      if (strictArtist && count >= maxPerArtist) continue;

      if (strictGap && selected.length > 0) {
        const tooClose = selected.some((existing) => {
          const dVal = existing.track.valence - candidate.track.valence;
          const dAro = existing.track.arousal - candidate.track.arousal;
          const dTem = (existing.track.tempoBpm - candidate.track.tempoBpm) / 160;
          return Math.sqrt(dVal * dVal + dAro * dAro + dTem * dTem) < minVectorGap;
        });
        if (tooClose) continue;
      }

      selected.push(candidate);
      artistCounts.set(candidate.track.artistId, count + 1);
      seenKeys.add(key);
      if (candidate.track.isrc) seenIsrcs.add(candidate.track.isrc);
    }
  };

  // Pass 1: strict artist cap + spacing; Pass 2: relax spacing only; Pass 3: relax artist cap if pool is tiny.
  pass(true, true);
  if (selected.length < targetCount) pass(true, false);
  if (selected.length < targetCount) pass(false, false);

  return selected;
}

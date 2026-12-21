import { parseTrackTitle, tokenSimilarity, type VersionTag } from './normalize';
import type { MusicBrainzCandidate, MusicBrainzClient } from './musicbrainz';

export interface ResolvedCandidate {
  source: 'catalogue' | 'musicbrainz';
  id: string;
  title: string;
  artist: string;
  album?: string;
  releaseYear?: number;
  versionTag: VersionTag;
  isrc?: string;
  durationMs?: number;
  tags?: string[];
  confidence: number;
}

export type TrackResolutionResult =
  | { status: 'matched'; match: ResolvedCandidate; candidates: ResolvedCandidate[] }
  | { status: 'ambiguous'; candidates: ResolvedCandidate[]; reason: string }
  | { status: 'not_found'; candidates: [] };

export interface LocalTrackLookup {
  id: string;
  title: string;
  artist: string;
  album?: string | null;
  releaseYear?: number | null;
  versionTag: VersionTag;
  isrc?: string | null;
  durationMs?: number | null;
}

function scoreCandidate(
  queryTitle: string,
  queryArtist: string | null | undefined,
  candidate: {
    title: string;
    artist: string;
    versionTag: VersionTag;
    mbScore?: number;
  }
): number {
  const parsedQuery = parseTrackTitle(queryTitle);
  const titleScore = tokenSimilarity(parsedQuery.normalized, parseTrackTitle(candidate.title).normalized);
  const artistScore = queryArtist ? tokenSimilarity(queryArtist, candidate.artist) : 0.7;

  // Prefer studio originals unless the listener asked for a live/remix/acoustic/cover version.
  const wantsSpecificVersion = parsedQuery.versionTag !== 'original';
  let versionPenalty = 0;
  if (!wantsSpecificVersion && candidate.versionTag !== 'original') {
    versionPenalty = candidate.versionTag === 'remaster' ? 0.04 : 0.14;
  } else if (wantsSpecificVersion && candidate.versionTag !== parsedQuery.versionTag) {
    versionPenalty = 0.12;
  }

  const base = queryArtist
    ? 0.55 * titleScore + 0.45 * artistScore
    : 0.85 * titleScore + 0.15 * (candidate.mbScore ?? 0.5);

  return Math.max(0, Math.min(1, Number((base - versionPenalty).toFixed(4))));
}

export function resolveFromCandidates(
  query: { title: string; artist?: string | null },
  candidates: ResolvedCandidate[],
  opts?: { minConfidence?: number; ambiguityGap?: number }
): TrackResolutionResult {
  const minConfidence = opts?.minConfidence ?? 0.78;
  const ambiguityGap = opts?.ambiguityGap ?? 0.06;

  if (candidates.length === 0) {
    return { status: 'not_found', candidates: [] };
  }

  const sorted = [...candidates].sort((a, b) => b.confidence - a.confidence);
  const top = sorted[0];
  const second = sorted[1];

  if (top.confidence < minConfidence) {
    return {
      status: 'ambiguous',
      candidates: sorted.slice(0, 5),
      reason: `Top match confidence (${top.confidence.toFixed(2)}) is below threshold (${minConfidence.toFixed(2)}).`,
    };
  }

  if (
    second &&
    second.confidence >= minConfidence - 0.05 &&
    Math.abs(top.confidence - second.confidence) < ambiguityGap &&
    (top.title.toLowerCase() !== second.title.toLowerCase() ||
      top.artist.toLowerCase() !== second.artist.toLowerCase() ||
      top.versionTag !== second.versionTag)
  ) {
    return {
      status: 'ambiguous',
      candidates: sorted.slice(0, 5),
      reason: 'Multiple recordings matched with nearly equal confidence.',
    };
  }

  return {
    status: 'matched',
    match: top,
    candidates: sorted.slice(0, 5),
  };
}

export async function resolveReferenceTrack(opts: {
  title: string;
  artist?: string | null;
  localSearch?: (normalizedTitle: string) => Promise<LocalTrackLookup[]>;
  musicBrainz?: MusicBrainzClient;
}): Promise<TrackResolutionResult> {
  const parsed = parseTrackTitle(opts.title);

  if (opts.localSearch) {
    const localRows = await opts.localSearch(parsed.normalized);
    if (localRows.length > 0) {
      const scoredLocal: ResolvedCandidate[] = localRows.map((row) => ({
        source: 'catalogue',
        id: row.id,
        title: row.title,
        artist: row.artist,
        album: row.album ?? undefined,
        releaseYear: row.releaseYear ?? undefined,
        versionTag: row.versionTag,
        isrc: row.isrc ?? undefined,
        durationMs: row.durationMs ?? undefined,
        confidence: scoreCandidate(opts.title, opts.artist, row),
      }));

      const localResult = resolveFromCandidates(opts, scoredLocal);
      if (localResult.status === 'matched') {
        return localResult;
      }
      // If ambiguous locally and no external client, return local ambiguity honestly.
      if (!opts.musicBrainz) {
        return localResult;
      }
    }
  }

  if (!opts.musicBrainz) {
    return { status: 'not_found', candidates: [] };
  }

  const mbRows: MusicBrainzCandidate[] = await opts.musicBrainz.searchRecording({
    title: opts.title,
    artist: opts.artist,
    limit: 8,
  });

  const scoredMb: ResolvedCandidate[] = mbRows.map((row) => ({
    source: 'musicbrainz',
    id: row.recordingId,
    title: row.title,
    artist: row.artist,
    album: row.album,
    releaseYear: row.releaseYear,
    versionTag: row.versionTag,
    isrc: row.isrc,
    durationMs: row.durationMs,
    tags: row.tags,
    confidence: scoreCandidate(opts.title, opts.artist, row),
  }));

  return resolveFromCandidates(opts, scoredMb);
}

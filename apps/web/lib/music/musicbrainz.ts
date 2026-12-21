import { parseTrackTitle, type VersionTag } from './normalize';

export interface MusicBrainzCandidate {
  recordingId: string;
  title: string;
  normalizedTitle: string;
  versionTag: VersionTag;
  artist: string;
  artistId?: string;
  album?: string;
  releaseYear?: number;
  durationMs?: number;
  isrc?: string;
  mbScore: number;
}

interface MBRecording {
  id: string;
  score?: number;
  title: string;
  length?: number;
  disambiguation?: string;
  isrcs?: string[];
  'artist-credit'?: Array<{
    name?: string;
    artist?: { id?: string; name?: string };
  }>;
  releases?: Array<{
    title?: string;
    date?: string;
  }>;
}

interface MBSearchResponse {
  recordings?: MBRecording[];
}

function escapeLucene(value: string): string {
  return value.replace(/([+\-!(){}[\]^"~*?:\\/]|&&|\|\|)/g, '\\$1').trim();
}

export class MusicBrainzClient {
  private readonly userAgent: string;
  private readonly minIntervalMs: number;
  private readonly fetchImpl: typeof fetch;
  private lastRequestAt = 0;

  constructor(opts?: {
    userAgent?: string;
    minIntervalMs?: number;
    fetchImpl?: typeof fetch;
  }) {
    this.userAgent =
      opts?.userAgent ||
      process.env.MUSICBRAINZ_USER_AGENT ||
      'Afterhours/0.1.0 (https://github.com/Synthetic-Brain-Company/afterhours)';
    // MusicBrainz strictly enforces 1 request per second per IP.
    this.minIntervalMs = opts?.minIntervalMs ?? 1_050;
    this.fetchImpl = opts?.fetchImpl ?? fetch;
  }

  private async throttle(): Promise<void> {
    const elapsed = Date.now() - this.lastRequestAt;
    if (elapsed < this.minIntervalMs) {
      await new Promise((resolve) => setTimeout(resolve, this.minIntervalMs - elapsed));
    }
    this.lastRequestAt = Date.now();
  }

  async searchRecording(query: {
    title: string;
    artist?: string | null;
    limit?: number;
  }): Promise<MusicBrainzCandidate[]> {
    const cleanTitle = escapeLucene(query.title);
    if (!cleanTitle) return [];

    const parts = [`recording:"${cleanTitle}"`];
    if (query.artist?.trim()) {
      parts.push(`artist:"${escapeLucene(query.artist.trim())}"`);
    }

    const limit = Math.min(Math.max(query.limit ?? 8, 1), 15);
    const url = new URL('https://musicbrainz.org/ws/2/recording/');
    url.searchParams.set('query', parts.join(' AND '));
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('limit', String(limit));

    await this.throttle();

    const response = await this.fetchImpl(url.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': this.userAgent,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(8_000),
    });

    if (!response.ok) {
      throw new Error(`MusicBrainz search failed with HTTP ${response.status}`);
    }

    const data = (await response.json()) as MBSearchResponse;
    return (data.recordings ?? []).map((rec) => {
      const parsed = parseTrackTitle(
        rec.disambiguation ? `${rec.title} (${rec.disambiguation})` : rec.title
      );
      const firstCredit = rec['artist-credit']?.[0];
      const firstRelease = rec.releases?.[0];
      const yearMatch = firstRelease?.date?.match(/^(\d{4})/);

      return {
        recordingId: rec.id,
        title: rec.title,
        normalizedTitle: parsed.normalized,
        versionTag: parsed.versionTag,
        artist: firstCredit?.name ?? firstCredit?.artist?.name ?? 'Unknown artist',
        artistId: firstCredit?.artist?.id,
        album: firstRelease?.title,
        releaseYear: yearMatch ? Number(yearMatch[1]) : undefined,
        durationMs: typeof rec.length === 'number' ? rec.length : undefined,
        isrc: rec.isrcs?.[0],
        mbScore: typeof rec.score === 'number' ? rec.score / 100 : 0,
      };
    });
  }
}

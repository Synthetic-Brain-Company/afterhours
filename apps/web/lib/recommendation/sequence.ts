import type { MoodRegulationMode } from '@afterhours/shared';
import type { ScoredCandidate } from './rank';

export interface SequencedItem extends ScoredCandidate {
  position: number;
  transitionNote: string;
  sequencingDecision: string;
}

export interface SequenceMetrics {
  avgValenceJump: number;
  avgArousalJump: number;
  avgTempoJumpBpm: number;
  artistDiversityRatio: number;
  coherenceScore: number; // 0..1 higher = smoother transitions
}

function transitionCost(
  prev: ScoredCandidate,
  next: ScoredCandidate,
  mode: MoodRegulationMode,
  stepRatio: number
): number {
  const a = prev.track;
  const b = next.track;
  const dVal = Math.abs(b.valence - a.valence);
  const dAro = Math.abs(b.arousal - a.arousal);
  const dTempo = Math.abs(b.tempoBpm - a.tempoBpm) / 80;
  const dAcoust = Math.abs(b.acousticness - a.acousticness);
  const dVocal = Math.abs(b.vocalIntimacy - a.vocalIntimacy) * 0.4;
  const sameArtistPenalty = a.artistId === b.artistId ? 0.35 : 0;

  let arcBias = 0;
  if (mode === 'change') {
    // Gently reward upward valence shift across the arc.
    const desiredShift = 0.04 * (1 + stepRatio);
    arcBias = b.valence < a.valence ? 0.25 : Math.abs(b.valence - a.valence - desiredShift) * 0.5;
  } else if (mode === 'process') {
    // Allow gradual easing of tension/sadness as playlist moves forward.
    arcBias = b.gems.sadness > a.gems.sadness + 0.08 ? 0.22 : 0;
  }

  return 0.3 * dVal + 0.25 * dAro + 0.2 * dTempo + 0.15 * dAcoust + 0.1 * dVocal + sameArtistPenalty + arcBias;
}

function describeTransition(prev: ScoredCandidate | null, curr: ScoredCandidate, isLast: boolean): string {
  if (!prev) {
    return 'Anchor opening track for the sequence.';
  }
  const bpmDelta = Math.round(curr.track.tempoBpm - prev.track.tempoBpm);
  const valDelta = curr.track.valence - prev.track.valence;
  const bpmPart =
    bpmDelta === 0
      ? 'Same tempo'
      : bpmDelta > 0
      ? `+${bpmDelta} BPM`
      : `${bpmDelta} BPM`;
  const valPart =
    Math.abs(valDelta) < 0.03
      ? 'holds valence steady'
      : valDelta > 0
      ? `lifts valence (+${valDelta.toFixed(2)})`
      : `softens valence (${valDelta.toFixed(2)})`;

  return isLast
    ? `${bpmPart}; ${valPart} to close the listening arc.`
    : `${bpmPart}; ${valPart}.`;
}

export function sequencePlaylist(
  items: ScoredCandidate[],
  mode: MoodRegulationMode,
  anchorTrackId?: string | null
): { sequenced: SequencedItem[]; metrics: SequenceMetrics } {
  if (items.length === 0) {
    return {
      sequenced: [],
      metrics: {
        avgValenceJump: 0,
        avgArousalJump: 0,
        avgTempoJumpBpm: 0,
        artistDiversityRatio: 1,
        coherenceScore: 1,
      },
    };
  }

  const remaining = [...items];

  // Choose opening track cleanly by regulation mode.
  let startIndex = 0;
  if (anchorTrackId) {
    const idx = remaining.findIndex((x) => x.track.id === anchorTrackId);
    if (idx !== -1) startIndex = idx;
  } else if (mode === 'change') {
    startIndex = remaining.reduce(
      (best, cur, idx, arr) => (cur.track.valence < arr[best].track.valence ? idx : best),
      0
    );
  } else if (mode === 'process') {
    startIndex = remaining.reduce(
      (best, cur, idx, arr) => (cur.track.gems.sadness > arr[best].track.gems.sadness ? idx : best),
      0
    );
  }

  const ordered: Array<{ candidate: ScoredCandidate; decision: string }> = [
    {
      candidate: remaining.splice(startIndex, 1)[0],
      decision: anchorTrackId ? `open_anchor:${mode}` : `open_lowest_start:${mode}`,
    },
  ];

  while (remaining.length > 0) {
    const prev = ordered[ordered.length - 1].candidate;
    const stepRatio = ordered.length / Math.max(items.length - 1, 1);
    let bestIdx = 0;
    let bestCost = Number.POSITIVE_INFINITY;

    for (let i = 0; i < remaining.length; i++) {
      const cost = transitionCost(prev, remaining[i], mode, stepRatio);
      if (cost < bestCost) {
        bestCost = cost;
        bestIdx = i;
      }
    }

    ordered.push({
      candidate: remaining.splice(bestIdx, 1)[0],
      decision: `greedy_min_transition:cost=${bestCost.toFixed(3)}`,
    });
  }

  const sequenced: SequencedItem[] = ordered.map((entry, idx) => ({
    ...entry.candidate,
    position: idx + 1,
    sequencingDecision: entry.decision,
    transitionNote: describeTransition(
      idx > 0 ? ordered[idx - 1].candidate : null,
      entry.candidate,
      idx === ordered.length - 1
    ),
  }));

  let sumVal = 0;
  let sumAro = 0;
  let sumTempo = 0;
  const pairs = Math.max(sequenced.length - 1, 1);
  for (let i = 1; i < sequenced.length; i++) {
    sumVal += Math.abs(sequenced[i].track.valence - sequenced[i - 1].track.valence);
    sumAro += Math.abs(sequenced[i].track.arousal - sequenced[i - 1].track.arousal);
    sumTempo += Math.abs(sequenced[i].track.tempoBpm - sequenced[i - 1].track.tempoBpm);
  }

  const avgVal = sequenced.length > 1 ? sumVal / pairs : 0;
  const avgAro = sequenced.length > 1 ? sumAro / pairs : 0;
  const avgTempo = sequenced.length > 1 ? sumTempo / pairs : 0;
  const uniqueArtists = new Set(sequenced.map((s) => s.track.artistId)).size;
  const diversityRatio = uniqueArtists / sequenced.length;
  const coherence = Math.max(
    0,
    Math.min(1, 1 - (0.4 * avgVal + 0.35 * avgAro + 0.25 * Math.min(avgTempo / 60, 1)))
  );

  return {
    sequenced,
    metrics: {
      avgValenceJump: Number(avgVal.toFixed(3)),
      avgArousalJump: Number(avgAro.toFixed(3)),
      avgTempoJumpBpm: Number(avgTempo.toFixed(1)),
      artistDiversityRatio: Number(diversityRatio.toFixed(3)),
      coherenceScore: Number(coherence.toFixed(3)),
    },
  };
}

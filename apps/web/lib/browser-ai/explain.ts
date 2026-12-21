import type { MoodRegulationMode } from '@afterhours/shared';

export interface TrackExplanationInput {
  prompt: string;
  moodTags: string[];
  regulationMode: MoodRegulationMode;
  avoidExcessiveSadness: boolean;
  referenceTrack: { title: string; artist?: string | null } | null;
  track: {
    title: string;
    artist: string;
    position: number;
    totalTracks: number;
    tempoBpm: number;
    valence: number;
    arousal: number;
    nostalgia: number;
    sadness: number;
    acousticness: number;
    matchReason: string;
    transitionNote: string;
  };
}

export interface TrackExplanationResult {
  text: string;
  usedNeuralModel: boolean;
}

interface TrackFact {
  bucket: 'mood' | 'texture' | 'pace';
  cue: string;
  clause: string;
  priority: number;
}

function dot(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += a[i] * b[i];
  return sum;
}

function buildTrackFacts(input: TrackExplanationInput): TrackFact[] {
  const { track, avoidExcessiveSadness } = input;
  const facts: TrackFact[] = [];

  // 1. Emotional tone & warmth facts (plain English — zero valence/arousal numbers)
  if (track.valence <= 0.38 && track.arousal <= 0.42) {
    facts.push({
      bucket: 'mood',
      cue: 'quiet moody dark reflective calm late night atmosphere',
      clause: 'carries a quiet, moody depth that lingers softly instead of rushing',
      priority: 0.9,
    });
  } else if (track.valence <= 0.38 && track.arousal > 0.42) {
    facts.push({
      bucket: 'mood',
      cue: 'intense dark powerful heavy emotional drive weight',
      clause: 'leans into darker, weighty emotion with steady forward drive',
      priority: 0.9,
    });
  } else if (track.valence >= 0.58 && track.arousal >= 0.55) {
    facts.push({
      bucket: 'mood',
      cue: 'upbeat bright joyful uplifting warm energetic happy',
      clause: 'brings a warm, lively lift that keeps the energy open and bright',
      priority: 0.9,
    });
  } else if (track.valence >= 0.58 && track.arousal < 0.55) {
    facts.push({
      bucket: 'mood',
      cue: 'warm comforting gentle uplifting peaceful tender hopeful',
      clause: 'offers a gentle, comforting warmth rather than heavy gloom',
      priority: 0.88,
    });
  } else {
    facts.push({
      bucket: 'mood',
      cue: 'bittersweet melancholic reflective wistful atmospheric balanced mood',
      clause: 'sits in a bittersweet, reflective middle ground without turning bleak',
      priority: 0.85,
    });
  }

  if (track.nostalgia >= 0.65) {
    facts.push({
      bucket: 'mood',
      cue: 'nostalgic wistful memory dreamy longing sentimental warm past',
      clause: 'holds a wistful, nostalgic warmth that lingers after the chorus fades',
      priority: 0.86,
    });
  }

  if (avoidExcessiveSadness && track.sadness <= 0.46) {
    facts.push({
      bucket: 'mood',
      cue: 'not too depressing avoid sadness comforting restraint hopeful balance',
      clause: 'stays thoughtful while stopping well short of feeling depressing',
      priority: 0.84,
    });
  }

  // 2. Production & instrumentation facts
  if (track.acousticness >= 0.7) {
    facts.push({
      bucket: 'texture',
      cue: 'acoustic guitar piano organic intimate unplugged natural instruments folk',
      clause: 'relies on natural, acoustic textures instead of heavy studio gloss',
      priority: 0.88,
    });
  } else if (track.acousticness >= 0.42) {
    facts.push({
      bucket: 'texture',
      cue: 'warm blend organic instruments subtle atmospheric dream pop indie',
      clause: 'blends organic instruments with soft atmospheric layers',
      priority: 0.8,
    });
  } else if (track.arousal >= 0.55) {
    facts.push({
      bucket: 'texture',
      cue: 'electronic synth drums electric rock dance high energy punch',
      clause: 'leans on fuller electric and rhythmic production with clear momentum',
      priority: 0.86,
    });
  } else {
    facts.push({
      bucket: 'texture',
      cue: 'ambient synth electronic hazy trip hop dreamy nocturnal texture',
      clause: 'uses soft synth and layered electronic textures to build quiet space',
      priority: 0.82,
    });
  }

  // 3. Pacing & sequence placement facts
  const bpm = Math.round(track.tempoBpm);
  if (bpm < 84) {
    facts.push({
      bucket: 'pace',
      cue: 'slow unhurried relaxed calm quiet gentle steady tempo',
      clause: `keeps an unhurried, steady pace around ${bpm} BPM that leaves room to breathe`,
      priority: 0.78,
    });
  } else if (bpm > 122) {
    facts.push({
      bucket: 'pace',
      cue: 'fast driving energetic upbeat workout running pulse',
      clause: `moves with an energetic pulse around ${bpm} BPM`,
      priority: 0.78,
    });
  } else {
    facts.push({
      bucket: 'pace',
      cue: 'mid tempo easy groove flowing transition smooth momentum',
      clause: `holds a comfortable ${bpm} BPM groove that transitions smoothly here`,
      priority: 0.76,
    });
  }

  return facts;
}

function buildContextLine(input: TrackExplanationInput): string {
  const cleanPrompt = input.prompt.trim().replace(/\s+/g, ' ');
  const parts = [cleanPrompt];
  if (input.moodTags.length > 0) {
    parts.push(`moods: ${input.moodTags.join(', ')}`);
  }
  if (input.referenceTrack?.title) {
    parts.push(
      `similar to ${input.referenceTrack.title}${
        input.referenceTrack.artist ? ` by ${input.referenceTrack.artist}` : ''
      }`
    );
  }
  return parts.filter(Boolean).join(' · ').slice(0, 320);
}

function formatWriteup(
  input: TrackExplanationInput,
  selected: TrackFact[]
): string {
  const moodFact = selected.find((f) => f.bucket === 'mood') ?? selected[0];
  const textureFact = selected.find((f) => f.bucket === 'texture');
  const paceFact = selected.find((f) => f.bucket === 'pace');

  const refAnchor = input.referenceTrack?.title
    ? `Echoing ${input.referenceTrack.title}, `
    : input.moodTags.length > 0
    ? `Fitting the ${input.moodTags.slice(0, 2).join(' and ').replace(/_/g, ' ')} mood you asked for, `
    : 'Matching what you described, ';

  const firstSentence = `${refAnchor}${input.track.title} ${moodFact.clause}.`;

  let secondSentence = '';
  if (textureFact && paceFact) {
    secondSentence = `Its arrangement ${textureFact.clause} and ${paceFact.clause}`;
  } else if (textureFact) {
    secondSentence = `Its arrangement ${textureFact.clause}`;
  } else if (paceFact) {
    secondSentence = `It ${paceFact.clause}`;
  }

  const flowTail =
    input.track.position === 1
      ? ', opening the sequence right in that pocket.'
      : input.track.position === input.track.totalTracks
      ? ', bringing the playlist to a natural close.'
      : input.regulationMode === 'change'
      ? ', nudging the mood gently brighter from the track before it.'
      : input.regulationMode === 'process'
      ? ', holding a steady, low-tension room alongside the neighboring songs.'
      : ', sitting smoothly beside the tracks around it.';

  return secondSentence ? `${firstSentence} ${secondSentence}${flowTail}` : firstSentence;
}

export async function generateGroundedTrackExplanation(
  input: TrackExplanationInput,
  embedTexts?: (texts: string[]) => Promise<number[][]>
): Promise<TrackExplanationResult> {
  const facts = buildTrackFacts(input);
  const queryLine = buildContextLine(input);

  if (embedTexts && queryLine.length > 0) {
    try {
      const vecs = await embedTexts([queryLine, ...facts.map((f) => f.cue)]);
      if (vecs.length === facts.length + 1) {
        const queryVec = vecs[0];
        const scored = facts.map((fact, idx) => ({
          fact,
          score: dot(queryVec, vecs[idx + 1]) + fact.priority * 0.15,
        }));

        const bestByBucket = new Map<TrackFact['bucket'], TrackFact>();
        for (const bucket of ['mood', 'texture', 'pace'] as const) {
          const top = scored
            .filter((s) => s.fact.bucket === bucket)
            .sort((a, b) => b.score - a.score)[0];
          if (top) bestByBucket.set(bucket, top.fact);
        }

        const chosen = [...bestByBucket.values()];
        if (chosen.length > 0) {
          return {
            text: formatWriteup(input, chosen),
            usedNeuralModel: true,
          };
        }
      }
    } catch {
      // Fall through cleanly to deterministic grounded selection below.
    }
  }

  const fallbackByBucket = new Map<TrackFact['bucket'], TrackFact>();
  for (const bucket of ['mood', 'texture', 'pace'] as const) {
    const top = facts
      .filter((f) => f.bucket === bucket)
      .sort((a, b) => b.priority - a.priority)[0];
    if (top) fallbackByBucket.set(bucket, top);
  }
  return {
    text: formatWriteup(input, [...fallbackByBucket.values()]),
    usedNeuralModel: false,
  };
}

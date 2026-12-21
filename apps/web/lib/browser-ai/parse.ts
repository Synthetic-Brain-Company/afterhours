import { MAX_PROMPT_LENGTH, type MoodRegulationMode } from '@afterhours/shared';

export interface ParsedClauses {
  cleanText: string;
  referenceSong: { title: string; artist: string | null } | null;
  referenceArtists: string[];
  genreHints: string[];
  languageHints: string[];
  countryHints: string[];
  eraDecade: number | null;
  positiveText: string;
  negativeText: string;
  desiredEmotionLabels: string[];
  avoidEmotionLabels: string[];
  energyHint: 'low' | 'medium' | 'high' | null;
  avoidExcessiveSadness: boolean;
  avoidHighTempoPeaks: boolean;
  avoidAggressiveVocals: boolean;
  instrumentalFriendly: boolean;
  regulationModeHint: MoodRegulationMode | null;
  emotionKeywords: Record<string, number>;
  musicalKeywords: Record<string, number>;
}

const EMOTION_TERMS: Array<{ key: string; label: string; patterns: RegExp[] }> = [
  {
    key: 'nostalgia',
    label: 'nostalgic',
    patterns: [/\bnostalg\w*\b/i, /\bwistf\w*\b/i, /\bbittersweet\b/i, /\breminisc\w*\b/i, /\bmemor(y|ies)\b/i, /\blonging\b/i, /\bvintage\b/i],
  },
  {
    key: 'wonder',
    label: 'dreamy',
    patterns: [/\bdream(y|ier|iest|scape)?\b/i, /\bdreemy\b/i, /\bwonder\w*\b/i, /\bmagi(c|cal)\b/i, /\bawes?\b/i, /\bcinemat\w*\b/i, /\bspaciou?s\b/i, /\bhazy\b/i],
  },
  {
    key: 'transcendence',
    label: 'ethereal',
    patterns: [/\bethereal\b/i, /\btranscend\w*\b/i, /\bfloat(y|ing)?\b/i, /\bcelestial\b/i, /\botherworld\w*\b/i, /\bambient\b/i],
  },
  {
    key: 'tenderness',
    label: 'tender',
    patterns: [/\btend(er|erness)\b/i, /\bintimat\w*\b/i, /\bgentl(e|y)\b/i, /\bwarm(th)?\b/i, /\bsoft\b/i, /\bdelicat\w*\b/i, /\bheartfelt\b/i, /\bromant\w*\b/i, /\blove\b/i],
  },
  {
    key: 'peacefulness',
    label: 'peaceful',
    patterns: [/\bpeace\w*\b/i, /\bcalm\w*\b/i, /\bseren\w*\b/i, /\btranquil\b/i, /\bquiet\b/i, /\bsooth\w*\b/i, /\brelax\w*\b/i, /\bchill\w*\b/i, /\bmellow\b/i, /\bambient\b/i],
  },
  {
    key: 'sadness',
    label: 'melancholic',
    patterns: [/\bmelanchol\w*\b/i, /\bsad(ness|der)?\b/i, /\bdepress\w*\b/i, /\bsomber\b/i, /\bbleak\b/i, /\bsorrow\w*\b/i, /\bgrief\b/i, /\bheartbreak\w*\b/i, /\blonely\b/i, /\bblue\b/i, /\bheavy\b/i, /\bdark\b/i],
  },
  {
    key: 'joyful_activation',
    label: 'uplifting',
    patterns: [/\buplift\w*\b/i, /\bhappy\b/i, /\bjoy\w*\b/i, /\bcheer\w*\b/i, /\bbright\w*\b/i, /\bupbeat\b/i, /\bdanc\w*\b/i, /\blift(s|ing)?\b/i, /\bhope\w*\b/i, /\benerget\w*\b/i],
  },
  {
    key: 'power',
    label: 'powerful',
    patterns: [/\bpower\w*\b/i, /\bepic\b/i, /\banthem\w*\b/i, /\bbold\b/i, /\bdriv(e|ing)\b/i, /\btriumph\w*\b/i, /\bmetal\b/i, /\bworkout\b/i, /\bgym\b/i, /\bintense\b/i, /\bheavy\b/i, /\bfast\b/i, /\benerget\w*\b/i],
  },
  {
    key: 'tension',
    label: 'restless',
    patterns: [/\btens(e|ion)\b/i, /\brestless\b/i, /\banxiou?s\b/i, /\bdark\b/i, /\bedgy\b/i, /\bmoody\b/i, /\bintense\b/i, /\baggress\w*\b/i, /\bmetal\b/i],
  },
];

const MUSICAL_TERMS: Array<{ key: string; patterns: RegExp[] }> = [
  { key: 'acoustic', patterns: [/\bacousti\w*\b/i, /\bguitar\b/i, /\bpiano\b/i, /\bfolk\b/i, /\bunplugged\b/i, /\borgan\b/i] },
  { key: 'intimate_vocals', patterns: [/\bintimat\w*\b/i, /\bclose[- ]mic\b/i, /\bbreathy\b/i, /\bwhisper\w*\b/i, /\bvocals?\b/i, /\bvoic(e|es)\b/i] },
  { key: 'dreamy', patterns: [/\bdream(y|ier)?\b/i, /\bdreemy\b/i, /\breverb\b/i, /\bhazy\b/i, /\bshoegaze\b/i, /\blush\b/i, /\bpad(s)?\b/i] },
  { key: 'instrumental', patterns: [/\binstrumental\b/i, /\bno vocals?\b/i, /\bwordless\b/i, /\bsoundscape\b/i, /\bambient\b/i, /\bclassical\b/i, /\bsolo piano\b/i] },
  { key: 'slow_tempo', patterns: [/\bslow\w*\b/i, /\bunhurried\b/i, /\bballad\b/i, /\bdowntempo\b/i, /\blate[- ]night\b/i, /\brainy?\b/i, /\bquiet morning\b/i, /\bambient\b/i] },
  { key: 'fast_tempo', patterns: [/\bfast\b/i, /\bupbeat\b/i, /\bworkout\b/i, /\bgym\b/i, /\bsprint\b/i, /\brunning\b/i, /\bhigh[- ]bpm\b/i, /\bfrantic\b/i, /\bmetal\b/i] },
  { key: 'warm_timbre', patterns: [/\bwarm\w*\b/i, /\banalog\b/i, /\bmellow\b/i, /\bsoft keys\b/i, /\btape\b/i, /\bvinyl\b/i, /\bromant\w*\b/i] },
  { key: 'sparse_arrangement', patterns: [/\bsparse\b/i, /\bminimal\b/i, /\bstripped\b/i, /\bsimple\b/i, /\bquiet\b/i] },
  { key: 'electronic', patterns: [/\belectron\w*\b/i, /\bsynth\w*\b/i, /\bedm\b/i, /\btechno\b/i, /\bhouse\b/i, /\bclub\b/i, /\bdance\b/i, /\btrip[- ]hop\b/i] },
  { key: 'intense', patterns: [/\bmetal\b/i, /\bintense\b/i, /\baggress\w*\b/i, /\bheavy\b/i, /\bhard rock\b/i, /\bpunk\b/i, /\bloud\b/i, /\bworkout\b/i] },
  { key: 'danceable', patterns: [/\bdanc\w*\b/i, /\bgroov\w*\b/i, /\bclub\b/i, /\bupbeat\b/i, /\belectron\w*\b/i, /\bfunk\b/i, /\bdisco\b/i] },
  { key: 'energy', patterns: [/\benerget\w*\b/i, /\bhigh[- ]energy\b/i, /\bworkout\b/i, /\bfast\b/i, /\bupbeat\b/i, /\bmetal\b/i, /\bintense\b/i, /\bparty\b/i] },
];

const GENRE_TERM_MAP: Array<{ pattern: RegExp; genres: string[] }> = [
  { pattern: /\b(metal|heavy metal|hard rock)\b/i, genres: ['metal', 'heavy metal', 'hard rock', 'rock'] },
  { pattern: /\bindie rock\b/i, genres: ['indie rock', 'rock'] },
  { pattern: /\b(skate punk|punk)\b/i, genres: ['punk', 'rock'] },
  { pattern: /\brock\b/i, genres: ['rock'] },
  { pattern: /\b(shoegaze)\b/i, genres: ['shoegaze', 'dream pop'] },
  { pattern: /\b(acid house|techno)\b/i, genres: ['techno', 'acid house', 'electronic', 'dance'] },
  { pattern: /\b(house)\b/i, genres: ['house', 'dance', 'electronic'] },
  { pattern: /\bsynthpop\b/i, genres: ['synthpop', 'electronic', 'pop'] },
  { pattern: /\b(electronic|edm|synth)\b/i, genres: ['electronic', 'dance'] },
  { pattern: /\bdance\b/i, genres: ['dance', 'electronic'] },
  { pattern: /\btrip[- ]hop\b/i, genres: ['trip hop', 'downtempo', 'electronic'] },
  { pattern: /\bambient\b/i, genres: ['ambient', 'chillout', 'downtempo'] },
  { pattern: /\bdowntempo\b/i, genres: ['downtempo', 'chillout'] },
  { pattern: /\b(lo-fi|lofi|chillhop)\b/i, genres: ['lo-fi', 'hip hop', 'chillout'] },
  { pattern: /\b(indie folk)\b/i, genres: ['indie folk', 'folk'] },
  { pattern: /\bfolk\b/i, genres: ['folk', 'indie folk', 'singer-songwriter'] },
  { pattern: /\bdream pop\b/i, genres: ['dream pop', 'shoegaze'] },
  { pattern: /\bpiano\b/i, genres: ['piano', 'classical'] },
  { pattern: /\b(chamber|cello|strings|classical|neo[- ]classical|modern classical)\b/i, genres: ['classical', 'modern classical', 'piano'] },
  { pattern: /\bcity pop\b/i, genres: ['city pop', 'pop', 'synthpop'] },
  { pattern: /\b(y[eé][- ]y[eé])\b/i, genres: ['yé-yé', 'pop'] },
  { pattern: /\b(qawwali|sufi)\b/i, genres: ['qawwali', 'sufi', 'folk'] },
  { pattern: /\bjazz\b/i, genres: ['jazz'] },
  { pattern: /\bbossa\b/i, genres: ['bossa nova', 'jazz'] },
  { pattern: /\b(neo[- ]soul|soul|r&b|rnb)\b/i, genres: ['soul', 'r&b'] },
  { pattern: /\b(delta blues|blues)\b/i, genres: ['blues', 'acoustic'] },
  { pattern: /\b(phonk|memphis phonk|southern hip[- ]hop|hip[- ]hop|rap)\b/i, genres: ['phonk', 'hip hop'] },
  { pattern: /\b(romantic|love song)\b/i, genres: ['r&b', 'bossa nova', 'soul', 'jazz'] },
];

const LANGUAGE_COUNTRY_MAP: Array<{ pattern: RegExp; languages?: string[]; countries?: string[] }> = [
  { pattern: /\b(japanese|japan|tokyo|city pop|j-pop)\b/i, languages: ['ja'], countries: ['JP'] },
  { pattern: /\b(french|france|paris|y[eé][- ]y[eé]|chanson)\b/i, languages: ['fr'], countries: ['FR'] },
  { pattern: /\b(hindi|indian|qawwali|sufi|pakistani|pakistan|hindustani)\b/i, languages: ['hi', 'ur'], countries: ['IN', 'PK'] },
  { pattern: /\b(brazil|brazilian|bossa nova|mpb|portuguese)\b/i, languages: ['pt'], countries: ['BR'] },
  { pattern: /\b(spanish|latin|mexico|argentina)\b/i, languages: ['es'], countries: ['ES', 'MX', 'AR'] },
  { pattern: /\b(german|krautrock|berlin)\b/i, languages: ['de'], countries: ['DE'] },
  { pattern: /\b(korean|korea|k-pop)\b/i, languages: ['ko'], countries: ['KR'] },
];

const EXCESSIVE_SAD_AVOID_RE =
  /\b(not\s+(?:too|overly|excessively|super|very)?\s*(?:sad|depressing|bleak|somber|heavy|downbeat)|without\s+(?:excessive\s+|too\s+much\s+)?(?:sadness|depressing|bleakness|gloom)|avoid\s+(?:excessive\s+|heavy\s+)?(?:sad|depressing|bleak|somber)|nothing\s+(?:too\s+|overly\s+)?(?:sad|depressing|bleak)|no\s+depressing)\b/i;

const HIGH_TEMPO_AVOID_RE =
  /\b(not\s+(?:too|overly)?\s*(?:fast|loud|upbeat|intense|energetic|hyper)|no\s+(?:fast|loud|high[- ]tempo|heavy\s+drums?)|without\s+(?:heavy\s+drums?|fast\s+beats?|loud\s+peaks?)|avoid\s+(?:fast|loud|intense|high[- ]tempo))\b/i;

const AGGRESSIVE_AVOID_RE =
  /\b(no\s+(?:screaming|aggressive|harsh|yelling|metal)|without\s+(?:aggressive|harsh|screaming)|not\s+(?:too\s+)?(?:aggressive|harsh|angry))\b/i;

const INSTRUMENTAL_PREF_RE =
  /\b(instrumental|no\s+vocals?|no\s+lyrics?|wordless|without\s+vocals?|without\s+singing|ambient|solo\s+piano)\b/i;

const NEGATION_SPLIT_RE =
  /(?:,\s*|\.\s+|\s+)(?:but\s+not|but\s+no|but\s+nothing|but\s+avoid|not\s+too|not\s+overly|without|avoid|except|no\s+heavy|no\s+fast|no\s+depressing|no\s+screaming|nothing\s+too)\b/i;

const NOISE_BEFORE_TITLE =
  /^(?:i(?:['’]m|\s+am)?\s+listening\s+to|listening\s+to|playing|music\s+similar\s+to|more\s+songs?\s+like|songs?\s+like|tracks?\s+like|something\s+like|similar\s+to|like|play|find\s+(?:me\s+)?(?:more\s+)?songs?\s+like|hear)\s+/i;

const KNOWN_COLOR_WORDS = /\b(?:long blue light|blue light)\b/i;

export function extractReferenceSong(text: string): {
  referenceSong: { title: string; artist: string | null } | null;
  referenceArtists: string[];
} {
  const clauses = text.split(/[.;\n,]/).map((c) => c.trim()).filter(Boolean);
  const firstSentence = clauses[0] ?? '';

  // Pattern 1: "Title by Artist" across clauses (handles "..., like Loveless by My Bloody Valentine").
  for (const clause of clauses) {
    const cleanedClause = clause.replace(NOISE_BEFORE_TITLE, '').trim();
    const byMatch = cleanedClause.match(
      /^[“"]?([^“”"–—-]{2,80}?)[”"]?\s+\bby\b\s+[“"]?([A-Za-zÀ-ÖØ-öø-ÿ0-9&'’.\s-]{2,60}?)[”"]?$/i
    );
    if (byMatch) {
      const rawTitle = byMatch[1].replace(NOISE_BEFORE_TITLE, '').replace(/^[,:\s]+|[,:\s]+$/g, '').trim();
      const rawArtist = byMatch[2].replace(/\s+(?:on|from|that|which|with|in|because|—|-).*$/i, '').replace(/[,:\s]+$/g, '').trim();
      if (rawTitle.length >= 2 && rawTitle.split(/\s+/).length <= 10 && rawArtist.length >= 2) {
        return {
          referenceSong: { title: rawTitle, artist: rawArtist },
          referenceArtists: [rawArtist],
        };
      }
    }
  }

  // Pattern 2: "Title - Artist" or "Title — Artist"
  const dashMatch = firstSentence.match(/^["'“”]?([^"'“”—–-]{2,60}?)["'“”]?\s+[–—-]\s+([A-Za-zÀ-ÖØ-öø-ÿ0-9&'’.\s]{2,50})$/);
  if (dashMatch) {
    const rawTitle = dashMatch[1].replace(NOISE_BEFORE_TITLE, '').trim();
    const rawArtist = dashMatch[2].trim();
    const looksLikeMood = /\b(nostalg|dreamy|calm|warm|sad|melanchol|peace|tender|acoustic|vibe|mood|tempo|not\s+too)\b/i.test(rawArtist);
    if (!looksLikeMood && rawTitle.length >= 2 && rawArtist.length >= 2) {
      return {
        referenceSong: { title: rawTitle, artist: rawArtist },
        referenceArtists: [rawArtist],
      };
    }
  }

  // Pattern 3: quoted title
  const quoteMatch = text.match(/["“]([^"”]{2,60})["”]/);
  if (quoteMatch) {
    const title = quoteMatch[1].trim();
    if (title.split(/\s+/).length <= 8) {
      return { referenceSong: { title, artist: null }, referenceArtists: [] };
    }
  }

  // Pattern 4: explicit "songs like X" / "similar to X"
  const likeMatch = firstSentence.match(/(?:music\s+similar\s+to|songs?\s+like|tracks?\s+like|something\s+like|listening\s+to)\s+([A-Z][\w'’]+(?:\s+[A-Z0-9][\w'’]*){0,5})/);
  if (likeMatch) {
    const title = likeMatch[1].trim();
    return { referenceSong: { title, artist: null }, referenceArtists: [] };
  }

  return { referenceSong: null, referenceArtists: [] };
}

export function splitPositiveAndNegativeClauses(text: string): {
  positiveText: string;
  negativeText: string;
} {
  const parts: string[] = [];
  const negParts: string[] = [];
  const sentences = text.split(/(?<=[.!?])\s+|\n+/);

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    const match = trimmed.match(NEGATION_SPLIT_RE);
    if (match && typeof match.index === 'number') {
      const pos = trimmed.slice(0, match.index).trim();
      const neg = trimmed.slice(match.index).trim();
      if (pos) parts.push(pos);
      if (neg) negParts.push(neg);
    } else if (/^\s*(?:avoid|no\s+|without\s+|nothing\s+|never\s+)/i.test(trimmed)) {
      negParts.push(trimmed);
    } else {
      parts.push(trimmed);
    }
  }

  return {
    positiveText: parts.join(' ').trim() || text.trim(),
    negativeText: negParts.join(' ').trim(),
  };
}

export function parseMusicText(rawInput: string): ParsedClauses {
  const cleanText = rawInput.trim().slice(0, MAX_PROMPT_LENGTH);
  const { referenceSong, referenceArtists } = extractReferenceSong(cleanText);
  const { positiveText, negativeText } = splitPositiveAndNegativeClauses(cleanText);

  const avoidExcessiveSadness = EXCESSIVE_SAD_AVOID_RE.test(cleanText);
  const avoidHighTempoPeaks = HIGH_TEMPO_AVOID_RE.test(cleanText);
  const avoidAggressiveVocals = AGGRESSIVE_AVOID_RE.test(cleanText);
  const instrumentalFriendly = INSTRUMENTAL_PREF_RE.test(positiveText);

  // Strip "Long Blue Light" when scanning mood keywords so "blue" doesn't falsely spike sadness.
  const keywordSurface = positiveText.replace(KNOWN_COLOR_WORDS, ' ');

  const emotionKeywords: Record<string, number> = {};
  const desiredEmotionLabels: string[] = [];
  for (const entry of EMOTION_TERMS) {
    const hits = entry.patterns.reduce((acc, re) => acc + (re.test(keywordSurface) ? 1 : 0), 0);
    if (hits > 0) {
      emotionKeywords[entry.key] = Math.min(0.95, 0.74 + (hits - 1) * 0.1);
      if (!desiredEmotionLabels.includes(entry.label)) {
        desiredEmotionLabels.push(entry.label);
      }
    }
  }

  const avoidEmotionLabels: string[] = [];
  if (avoidExcessiveSadness) avoidEmotionLabels.push('excessively sad', 'depressing');
  if (avoidHighTempoPeaks) avoidEmotionLabels.push('frantic', 'high-tempo peaks');
  if (avoidAggressiveVocals) avoidEmotionLabels.push('aggressive');
  if (negativeText) {
    if (/\b(?:anxiou?s|tense|stress\w*)\b/i.test(negativeText)) avoidEmotionLabels.push('tense');
    if (/\b(?:happy|cheerful|cheesy|bubbly|upbeat)\b/i.test(negativeText)) avoidEmotionLabels.push('overly upbeat');
    if (/\b(?:sleepy|boring|dull)\b/i.test(negativeText)) avoidEmotionLabels.push('sleepy');
  }

  const musicalKeywords: Record<string, number> = {};
  for (const entry of MUSICAL_TERMS) {
    const hits = entry.patterns.reduce((acc, re) => acc + (re.test(positiveText) ? 1 : 0), 0);
    if (hits > 0) {
      musicalKeywords[entry.key] = Math.min(0.95, 0.78 + (hits - 1) * 0.09);
    }
  }

  // Opposite-signal acoustic suppression for metal/electronic unless explicitly requested.
  const isElectricHigh = /\b(metal|electronic|techno|house|edm|synth|hard rock|punk|workout)\b/i.test(positiveText);
  const mentionsAcoustic = /\b(acousti\w*|unplugged|folk|piano|guitar)\b/i.test(positiveText);
  if (isElectricHigh && !mentionsAcoustic) {
    musicalKeywords.acoustic = 0.06;
  }

  // Avoid false "heavy" sadness when user says "heavy metal".
  if (/\bheavy\s+metal\b/i.test(positiveText) && !/\b(sad|melanchol|depress|dark)\b/i.test(keywordSurface)) {
    delete emotionKeywords.sadness;
  }

  // Explicit genre, language, country, and era hints (non-PII structured query facets).
  const genreSet = new Set<string>();
  for (const entry of GENRE_TERM_MAP) {
    if (entry.pattern.test(positiveText)) {
      for (const g of entry.genres) genreSet.add(g);
    }
  }

  const languageSet = new Set<string>();
  const countrySet = new Set<string>();
  for (const lc of LANGUAGE_COUNTRY_MAP) {
    if (lc.pattern.test(positiveText)) {
      for (const l of lc.languages ?? []) languageSet.add(l);
      for (const c of lc.countries ?? []) countrySet.add(c);
    }
  }

  let eraDecade: number | null = null;
  const fullYearMatch = positiveText.match(/\b(19[2-9]0|20[0-2]0)s\b/);
  const shortDecadeMatch = positiveText.match(/\b([5-9]0)s\b/);
  if (fullYearMatch) {
    eraDecade = Number(fullYearMatch[1]);
  } else if (shortDecadeMatch) {
    eraDecade = 1900 + Number(shortDecadeMatch[1]);
  }

  let energyHint: 'low' | 'medium' | 'high' | null = null;
  if (
    /\b(high energy|loud|fast|intense|energetic|hype|workout|gym|metal|hard rock|punk|upbeat|electronic|techno|house|edm|party|driving|anthemic)\b/i.test(
      positiveText
    ) &&
    !avoidHighTempoPeaks
  ) {
    energyHint = 'high';
  } else if (
    /\b(low energy|quiet|soft|calm|slow|chill|sleepy|gentle|intimate|peaceful|ambient|downtempo|late[- ]night|melanchol|sad|romantic|warm)\b/i.test(
      positiveText
    )
  ) {
    energyHint = 'low';
  } else if (/\b(medium energy|moderate|steady groove|cruising|gentle momentum|mid[- ]tempo)\b/i.test(positiveText)) {
    energyHint = 'medium';
  }

  let regulationModeHint: MoodRegulationMode | null = null;
  if (/\b(lift|brighter|shift|cheer me up|out of (?:a |this )?funk|start .+ and (?:end|become|lift)|gradually)\b/i.test(positiveText)) {
    regulationModeHint = 'change';
  } else if (/\b(process|sit with|grief|cry|cathar\w*)\b/i.test(positiveText)) {
    regulationModeHint = 'process';
  } else if (/\b(songs? like|similar|more like|exact vibe|match)\b/i.test(positiveText)) {
    regulationModeHint = 'match';
  } else if (/\b(maintain|steady|consistent|stay in)\b/i.test(positiveText)) {
    regulationModeHint = 'maintain';
  }

  return {
    cleanText,
    referenceSong,
    referenceArtists,
    genreHints: [...genreSet].slice(0, 6),
    languageHints: [...languageSet].slice(0, 4),
    countryHints: [...countrySet].slice(0, 4),
    eraDecade,
    positiveText,
    negativeText,
    desiredEmotionLabels,
    avoidEmotionLabels: [...new Set(avoidEmotionLabels)],
    energyHint,
    avoidExcessiveSadness,
    avoidHighTempoPeaks,
    avoidAggressiveVocals,
    instrumentalFriendly,
    regulationModeHint,
    emotionKeywords,
    musicalKeywords,
  };
}

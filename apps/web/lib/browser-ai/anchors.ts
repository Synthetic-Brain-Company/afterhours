/**
 * Prototype texts embedded once during model initialisation.
 * Using Xenova/all-MiniLM-L6-v2 (~23 MB quantized q8, Apache-2.0), a single
 * forward pass per visitor query compares against all GEMS-9, musical, energy,
 * and mood-regulation anchors via cosine similarity.
 */
export const EMOTION_ANCHORS = {
  wonder: 'sense of wonder, awe, expansive, cinematic, magical, dreamy atmosphere',
  transcendence: 'transcendent, ethereal, floating, otherworldly, sublime, celestial',
  tenderness: 'tender, gentle, warm, affectionate, romantic, intimate, heartfelt, delicate',
  nostalgia: 'nostalgic, wistful, bittersweet, memory, longing, vintage, reflective',
  peacefulness: 'peaceful, calm, serene, tranquil, quiet, soothing, restful, ambient',
  power: 'powerful, epic, anthemic, bold, triumphant, driving, workout, heavy intense',
  joyful_activation: 'joyful, uplifting, upbeat, happy, cheerful, dancing, energetic feel-good',
  tension: 'tense, restless, anxious, suspenseful, edgy, dark, aggressive urgency',
  sadness: 'sad, melancholic, sorrowful, heartbreaking, depressing, bleak, lonely',
} as const;

export const MUSICAL_ANCHORS = {
  acoustic: 'acoustic guitar, piano, unplugged, organic, folk instruments',
  intimate_vocals: 'intimate close-mic vocals, breathy voice, whispered singer-songwriter',
  dreamy: 'dreamy reverb, hazy atmospheric pads, shimmering lush texture, shoegaze',
  instrumental: 'instrumental, no vocals, ambient soundscape, solo piano, orchestral',
  slow_tempo: 'slow tempo, unhurried, ballad, gentle downtempo, laid back',
  fast_tempo: 'fast tempo, high bpm, rapid driving drums, sprint, workout pace',
  warm_timbre: 'warm analog tape, mellow, rich low end, soft brass, gentle organ, romantic',
  sparse_arrangement: 'minimal sparse arrangement, stripped back, simple, quiet room',
  electronic: 'electronic synth, synthesizer, edm, techno, house, club beat, digital production',
  intense: 'intense heavy guitar, metal, distorted rock, loud aggressive drums, high intensity',
  danceable: 'danceable groove, rhythmic club beat, four on the floor, bouncy upbeat',
  energy: 'high energy, loud dynamic punch, powerful active momentum, intense drive',
} as const;

export const ENERGY_ANCHORS = {
  low: 'low energy, quiet, soft, slow, chill, sleepy, calm, ambient, intimate',
  medium: 'medium energy, steady groove, moderate tempo, gentle momentum, cruising',
  high: 'high energy, loud, fast, intense, upbeat, energetic, driving, metal, workout, party',
} as const;

export const REGULATION_ANCHORS = {
  match: 'match my exact mood, songs that sound just like this, same feeling',
  maintain: 'maintain steady atmosphere, stay in this calm room, keep the vibe consistent',
  change: 'gradually lift the mood, start melancholic and become brighter, uplifting shift',
  process: 'sit with deep emotion, process grief or melancholy, reflective emotional space',
} as const;

export const NEGATION_CONCEPT_ANCHORS = {
  excessive_sadness: 'depressing, bleak, miserable, crying, hopeless, overly sad',
  high_tempo_peaks: 'fast loud drums, frantic, hype, high bpm, aggressive beat, dance club',
  aggressive_vocals: 'screaming, harsh yelling, aggressive heavy metal vocals, shouting',
} as const;

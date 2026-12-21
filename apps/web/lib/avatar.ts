import { createAvatar } from '@dicebear/core';
import * as rings from '@dicebear/rings';
import * as glass from '@dicebear/glass';
import * as shapes from '@dicebear/shapes';
import * as lorelei from '@dicebear/lorelei';
import * as thumbs from '@dicebear/thumbs';

export type AvatarStyleId = 'rings' | 'glass' | 'shapes' | 'lorelei' | 'thumbs';

export interface AvatarStyleMeta {
  id: AvatarStyleId;
  label: string;
  subtitle: string;
}

export const AVATAR_STYLES: readonly AvatarStyleMeta[] = [
  { id: 'rings', label: 'Rings', subtitle: 'Concentric grooves' },
  { id: 'glass', label: 'Glass', subtitle: 'Studio haze' },
  { id: 'shapes', label: 'Shapes', subtitle: 'Sleeve geometry' },
  { id: 'lorelei', label: 'Lorelei', subtitle: 'Ink portrait' },
  { id: 'thumbs', label: 'Thumbs', subtitle: 'Warm emblem' },
] as const;

const STUDIO_BACKGROUNDS = ['101513', '121a16', '15201b', '0e1316'];
const SAGE_PALETTE = ['7fb896', '96c9ab', '558b6e', 'c4d7ca', '3a614d', '84a8b0'];

const SEED_WORDS_A = [
  'nocturne',
  'velvet',
  'sage',
  'indigo',
  'ambient',
  'vinyl',
  'mist',
  'cedar',
  'midnight',
  'echo',
  'analog',
  'hollow',
];

const SEED_WORDS_B = [
  'groove',
  'reverb',
  'drift',
  'tape',
  'chord',
  'signal',
  'harbor',
  'static',
  'prism',
  'session',
  'needle',
  'arc',
];

export function normalizeAvatarStyle(raw: unknown): AvatarStyleId {
  if (typeof raw === 'string' && AVATAR_STYLES.some((s) => s.id === raw)) {
    return raw as AvatarStyleId;
  }
  return 'rings';
}

export function normalizeAvatarSeed(raw: unknown, fallback = 'afterhours-listener'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().slice(0, 64);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Derives a clean, email-free initial avatar seed from the display name and a short ID suffix.
 */
export function buildDefaultAvatarSeed(name: string, userId?: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const suffix = userId ? userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toLowerCase() : '';
  if (base && suffix) return `${base}-${suffix}`;
  if (base) return base;
  return suffix ? `listener-${suffix}` : 'afterhours-listener';
}

/**
 * FNV-1a 32-bit hash formatted as a deterministic vinyl pressing code.
 */
export function computePressCode(seed: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
  return `AH-${hex}`;
}

export function randomRemixSeed(): string {
  const a = SEED_WORDS_A[Math.floor(Math.random() * SEED_WORDS_A.length)];
  const b = SEED_WORDS_B[Math.floor(Math.random() * SEED_WORDS_B.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${a}-${b}-${num}`;
}

export interface GeneratedAvatar {
  dataUri: string;
  svg: string;
  pressCode: string;
}

/**
 * Generates deterministic CC0 SVG avatar artwork locally using DiceBear (zero network calls).
 */
export function generateSeededAvatar(opts: {
  style: AvatarStyleId;
  seed: string;
  size?: number;
}): GeneratedAvatar {
  const seed = normalizeAvatarSeed(opts.seed);
  const size = opts.size ?? 224;
  const pressCode = computePressCode(`${opts.style}:${seed}`);

  let result;
  switch (opts.style) {
    case 'rings':
      result = createAvatar(rings, {
        seed,
        size,
        backgroundColor: STUDIO_BACKGROUNDS,
        ringColor: SAGE_PALETTE,
      });
      break;
    case 'glass':
      result = createAvatar(glass, {
        seed,
        size,
        backgroundColor: ['101614', '14211b', '111b1d', '18241e'],
      });
      break;
    case 'shapes':
      result = createAvatar(shapes, {
        seed,
        size,
        backgroundColor: STUDIO_BACKGROUNDS,
        shape1Color: ['7fb896', '558b6e', '84a8b0'],
        shape2Color: ['96c9ab', 'c4d7ca', '3a614d'],
        shape3Color: ['eef0ec', '7fb896', '2a3f34'],
      });
      break;
    case 'lorelei':
      result = createAvatar(lorelei, {
        seed,
        size,
        backgroundColor: ['141b18', '17201c', '12181a'],
        hairColor: ['1f2622', '35473d', '6b8074', 'd4dcd6'],
      });
      break;
    case 'thumbs':
      result = createAvatar(thumbs, {
        seed,
        size,
        backgroundColor: STUDIO_BACKGROUNDS,
        shapeColor: ['7fb896', '5e9676', '8eb5a8', '456e57'],
      });
      break;
  }

  return {
    dataUri: result.toDataUri(),
    svg: result.toString(),
    pressCode,
  };
}

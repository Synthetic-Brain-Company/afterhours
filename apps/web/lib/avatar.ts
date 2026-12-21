import { createAvatar } from '@dicebear/core';
import * as rings from '@dicebear/rings';

const STUDIO_BACKGROUNDS = ['101513', '121a16', '15201b', '0e1316'];
const SAGE_PALETTE = ['7fb896', '96c9ab', '558b6e', 'c4d7ca', '3a614d', '84a8b0'];

/**
 * Derives an email-free deterministic seed from the user's display name and short ID prefix.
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
 * Generates Afterhours' single default seeded Rings avatar locally as an SVG data URI.
 */
export function generateSeededAvatar(opts: { seed: string; size?: number }): {
  dataUri: string;
  svg: string;
} {
  const cleanSeed = opts.seed.trim().slice(0, 64) || 'afterhours-listener';
  const result = createAvatar(rings, {
    seed: cleanSeed,
    size: opts.size ?? 168,
    backgroundColor: STUDIO_BACKGROUNDS,
    ringColor: SAGE_PALETTE,
  });

  return {
    dataUri: result.toDataUri(),
    svg: result.toString(),
  };
}

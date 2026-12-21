import { createAvatar } from '@dicebear/core';
import * as thumbs from '@dicebear/thumbs';

const STUDIO_BACKGROUNDS = ['101513', '121a16', '15201b', '0e1316'];
const THUMBS_PALETTE = ['7fb896', '5e9676', '8eb5a8', '456e57'];

/**
 * Derives an email-free deterministic seed from the user's verified display name and ID prefix.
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
 * Generates Afterhours' single default seeded Thumbs avatar locally as an SVG data URI.
 */
export function generateSeededAvatar(opts: { seed: string; size?: number }): {
  dataUri: string;
  svg: string;
} {
  const cleanSeed = opts.seed.trim().slice(0, 64) || 'afterhours-listener';
  const result = createAvatar(thumbs, {
    seed: cleanSeed,
    size: opts.size ?? 168,
    backgroundColor: STUDIO_BACKGROUNDS,
    shapeColor: THUMBS_PALETTE,
  });

  return {
    dataUri: result.toDataUri(),
    svg: result.toString(),
  };
}

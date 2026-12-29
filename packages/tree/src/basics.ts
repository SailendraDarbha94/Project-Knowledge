/**
 * The few directions and helpers that both the tree's own layout and the
 * small trees beside it are built from.
 *
 * They live in a file of their own so that `layout.ts` can use
 * `neighbours.ts` without that file asking for `layout.ts` back while it is
 * still loading. Such a circle works, but the phone app's bundler warns about
 * it on every start ("Require cycle").
 */
import { Vector3, type CatmullRomCurve3 } from 'three';

export const UP = new Vector3(0, 1, 0);
export const TOWARD_VIEWER = new Vector3(0, 0, 1);
export const DEG = Math.PI / 180;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A repeatable random stream per name (mulberry32). */
export function randomFor(name: string): () => number {
  let state = hash(name);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Spreads `count` items across a fan, handing the middle slots to the first
 * items. `slot` numbers the positions left to right.
 */
export function fan(count: number, maxSpread: number) {
  if (count <= 1) return [{ angle: 0, slot: 0 }];
  const spread = Math.min(maxSpread, (16 * (count - 1) + 8) * DEG);
  return Array.from({ length: count }, (_, slot) => ({
    angle: -spread + (2 * spread * slot) / (count - 1),
    slot,
  })).sort((a, b) => Math.abs(a.angle) - Math.abs(b.angle) || b.angle - a.angle);
}

/** Converts a control-point parameter into an arc-length fraction. */
export function arcFraction(curve: CatmullRomCurve3, t: number): number {
  const lengths = curve.getLengths(200);
  return lengths[Math.round(t * 200)] / lengths[200];
}

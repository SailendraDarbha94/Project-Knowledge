import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat } from 'three';

/** Opacity of the halo at each distance from its centre, 0 to 1. */
const GLOW_STOPS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0.18, 0.5],
  [0.5, 0.12],
  [1, 0],
];

function glowAt(distance: number): number {
  for (let i = 1; i < GLOW_STOPS.length; i++) {
    const [from, fromAlpha] = GLOW_STOPS[i - 1];
    const [to, toAlpha] = GLOW_STOPS[i];
    if (distance <= to) {
      return fromAlpha + ((toAlpha - fromAlpha) * (distance - from)) / (to - from);
    }
  }
  return 0;
}

let glow: DataTexture | null = null;

/**
 * A soft white disc, tinted and added over the scene to give orbs their halo.
 * Its pixels are worked out here instead of painted on a canvas, so it can be
 * made where there is no browser: the mobile app draws with it too.
 */
export function glowTexture(): DataTexture {
  if (glow) return glow;
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x + 0.5 - half, y + 0.5 - half) / half;
      const index = (y * size + x) * 4;
      pixels[index] = pixels[index + 1] = pixels[index + 2] = 255;
      pixels[index + 3] = Math.round(255 * glowAt(distance));
    }
  }
  glow = new DataTexture(pixels, size, size, RGBAFormat);
  // A data texture is not smoothed unless asked; the halo is drawn at many sizes.
  glow.magFilter = LinearFilter;
  glow.minFilter = LinearMipmapLinearFilter;
  glow.generateMipmaps = true;
  glow.needsUpdate = true;
  return glow;
}

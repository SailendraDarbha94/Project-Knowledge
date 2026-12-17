import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  ShaderMaterial,
  TubeGeometry,
  Vector3,
  type Curve,
} from 'three';

/** One clock shared by every thread material; the scene advances it once per frame. */
export const threadClock = { value: 0 };

const threadVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const threadFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uSeed;
  uniform float uDirection;
  uniform float uTipFade;
  varying vec2 vUv;

  void main() {
    // vUv.x runs along the thread. Fine ripples and an occasional bright
    // pulse travel in uDirection, so energy visibly flows along it.
    float travel = uTime * uDirection;
    float ripple = 0.5 + 0.5 * sin(vUv.x * 60.0 - travel * 1.8 + uSeed);
    float pulse = smoothstep(0.96, 1.0, fract(vUv.x * 1.5 - travel * 0.08 + uSeed * 0.137));
    float body = mix(1.0, 0.15 + 0.85 * smoothstep(1.0, 0.8, vUv.x), uTipFade);
    vec3 color = uColor * (0.7 + 0.4 * ripple) + vec3(pulse);
    gl_FragColor = vec4(color * uIntensity * body, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface ThreadMaterialOptions {
  color: string;
  seed: number;
  /** 1 flows from the start of the curve to its end, -1 the other way. */
  direction: 1 | -1;
  /** Dissolve the far end, for threads that trail off into the past. */
  tipFade: boolean;
}

/** A self-lit material bright enough to bloom. Starts dark and is faded in by its owner. */
export function createThreadMaterial(options: ThreadMaterialOptions): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: threadVertex,
    fragmentShader: threadFragment,
    toneMapped: false,
    uniforms: {
      uColor: { value: new Color(options.color) },
      uTime: threadClock,
      uIntensity: { value: 0 },
      uSeed: { value: options.seed },
      uDirection: { value: options.direction },
      uTipFade: { value: options.tipFade ? 1 : 0 },
    },
  });
}

/** A tube that narrows from `radius` at the start of the curve to `radius * tipScale` at its end. */
export function taperedTube(
  curve: Curve<Vector3>,
  segments: number,
  radius: number,
  tipScale: number,
  radialSegments = 6,
): TubeGeometry {
  const geometry = new TubeGeometry(curve, segments, radius, radialSegments, false);
  const position = geometry.attributes.position;
  const center = new Vector3();
  const vertex = new Vector3();
  // TubeGeometry lays its vertices out ring by ring along the curve.
  for (let ring = 0; ring <= segments; ring++) {
    const t = ring / segments;
    curve.getPointAt(t, center);
    const scale = 1 + (tipScale - 1) * t;
    for (let j = 0; j <= radialSegments; j++) {
      const index = ring * (radialSegments + 1) + j;
      vertex
        .fromBufferAttribute(position, index)
        .sub(center)
        .multiplyScalar(scale)
        .add(center);
      position.setXYZ(index, vertex.x, vertex.y, vertex.z);
    }
  }
  return geometry;
}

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

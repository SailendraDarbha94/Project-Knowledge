import {
  CanvasTexture,
  Color,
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

let glow: CanvasTexture | null = null;

/** A soft white disc, tinted and added over the scene to give orbs their halo. */
export function glowTexture(): CanvasTexture {
  if (glow) return glow;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.18, 'rgba(255,255,255,0.5)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  glow = new CanvasTexture(canvas);
  return glow;
}

/**
 * Draws every thread of a tree at once.
 *
 * A thread is a tube a few pixels wide, and a tree has about sixty of them.
 * Drawn one by one, each costs the processor a round of preparation that has
 * nothing to do with its size, and that round is what a phone is slow at. So
 * the tubes are joined into one shape. What tells them apart travels with
 * their points (colour, seed, direction); the one thing that changes, how
 * brightly each burns, is a short list the shader looks up.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  MathUtils,
  Mesh,
  ShaderMaterial,
  Vector3,
  type Curve,
  type IUniform,
} from 'three';
import { Fade } from './fade.js';

/**
 * How many threads go into one shape. The list of brightnesses takes one slot
 * each out of the 256 that every phone is sure to have. A tree with more
 * threads, as a reader's own can have, is drawn as two shapes or three.
 */
const BATCH = 128;

/** How quickly a thread brightens or dims. */
const RATE = 4;

const THREAD_SIDES = 6;
/** The light needs an even outline rather than a sharp one, being so much wider. */
const LIGHT_SIDES = 8;

const threadVertex = /* glsl */ `
  uniform float uLevels[${BATCH}];
  attribute float along;
  attribute float thread;
  attribute vec3 tint;
  attribute vec3 flow;
  varying vec4 vTint;
  varying vec4 vFlow;
  void main() {
    vTint = vec4(tint, uLevels[int(thread + 0.5)]);
    vFlow = vec4(along, flow);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const threadFragment = /* glsl */ `
  uniform float uTime;
  varying vec4 vTint;
  varying vec4 vFlow;

  void main() {
    float along = vFlow.x;
    float seed = vFlow.y;
    float tipFade = vFlow.w;
    // Fine ripples and an occasional bright pulse travel along the thread,
    // one way or the other, so energy visibly flows through it.
    float travel = uTime * vFlow.z;
    float ripple = 0.5 + 0.5 * sin(along * 60.0 - travel * 1.8 + seed);
    float pulse = smoothstep(0.96, 1.0, fract(along * 1.5 - travel * 0.08 + seed * 0.137));
    float body = mix(1.0, 0.15 + 0.85 * (1.0 - smoothstep(0.8, 1.0, along)), tipFade);
    vec3 color = vTint.rgb * (0.7 + 0.4 * ripple) + vec3(pulse);
    gl_FragColor = vec4(color * vTint.a * body, 1.0);
    #include <colorspace_fragment>
  }
`;

const lightVertex = /* glsl */ `
  uniform float uLevels[${BATCH}];
  attribute float along;
  attribute float thread;
  attribute vec3 tint;
  attribute vec3 flow;
  varying vec3 vTint;
  varying vec2 vAlong;
  varying vec3 vNormal;
  varying vec3 vToCamera;
  void main() {
    // A dimmed thread gives off next to no light: it falls away faster than the thread does.
    float level = uLevels[int(thread + 0.5)];
    vTint = tint * 0.3 * level * min(level, 1.0);
    vAlong = vec2(along, flow.z);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalMatrix * normal;
    vToCamera = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const lightFragment = /* glsl */ `
  varying vec3 vTint;
  varying vec2 vAlong;
  varying vec3 vNormal;
  varying vec3 vToCamera;

  void main() {
    // Brightest where the tube faces the camera, fading to nothing at its
    // edges: seen from any side it reads as a soft halo around the thread.
    float facing = abs(dot(normalize(vNormal), normalize(vToCamera)));
    float halo = pow(facing, 2.6);
    float body = mix(1.0, 0.15 + 0.85 * (1.0 - smoothstep(0.8, 1.0, vAlong.x)), vAlong.y);
    gl_FragColor = vec4(vTint * halo * body, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface ThreadSpec {
  /** Names the thread. One that is also on the next tree keeps its brightness. */
  key: string;
  curve: Curve<Vector3>;
  radius: number;
  /** The radius at the far end, as a share of `radius`. */
  tipScale: number;
  color: string;
  /** The colour it has turned by its far end, when that is not the one it starts with. */
  colorEnd?: string;
  /** Sets its ripples apart from its neighbours'. */
  seed: number;
  /** 1 flows from the start of the curve to its end, -1 the other way. */
  direction: 1 | -1;
  /** Dissolve the far end, for threads that trail off into the past. */
  tipFade: boolean;
  /** How many straight pieces the curve is drawn with. */
  segments: number;
  /**
   * A wider, see-through tube of the thread's own colour around it, where no
   * pass over the whole picture makes it glow.
   */
  light?: {
    /** In thread widths. */
    width: number;
    /**
     * Where along the curve the light starts, as arc length 0–1. The threads
     * leave the trunk as one bundle; a dozen lights laid over each other there
     * would burn the trunk out to white.
     */
    from: number;
  };
}

/** A stretch of a thread as a tube, from arc length `from` to the end of its curve. */
interface Tube {
  spec: ThreadSpec;
  /** Its place in the list of brightnesses. */
  slot: number;
  from: number;
  segments: number;
  radius: number;
  tipScale: number;
}

/** A direction at right angles to `tangent`; any will do. */
function perpendicular(tangent: Vector3): Vector3 {
  const { x, y, z } = tangent;
  const side = Math.abs(x) < Math.abs(y) ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  return side.addScaledVector(tangent, -(side.x * x + side.y * y + side.z * z)).normalize();
}

/** Joins tubes into one shape. Each narrows evenly from its radius to its tip's. */
export function joinTubes(tubes: readonly Tube[], sides: number, normals: boolean): BufferGeometry {
  const rings = tubes.reduce((sum, tube) => sum + tube.segments + 1, 0);
  const count = rings * sides;
  const position = new Float32Array(count * 3);
  const normal = normals ? new Float32Array(count * 3) : null;
  const along = new Float32Array(count);
  const thread = new Float32Array(count);
  const tint = new Float32Array(count * 3);
  const flow = new Float32Array(count * 3);
  const corners = (rings - tubes.length) * sides * 6;
  const index = count > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);

  const around = Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * Math.PI * 2;
    return [Math.cos(angle), Math.sin(angle)] as const;
  });
  const before = new Vector3();
  const here = new Vector3();
  const next = new Vector3();
  const tangent = new Vector3();
  const across = new Vector3();
  const up = new Vector3();
  const color = new Color();
  const start = new Color();
  const end = new Color();
  let vertex = 0;
  let corner = 0;

  for (const { spec, slot, from, segments, radius, tipScale } of tubes) {
    color.set(spec.color);
    start.set(spec.color);
    end.set(spec.colorEnd ?? spec.color);
    spec.curve.getPointAt(from, here);
    before.copy(here);
    for (let ring = 0; ring <= segments; ring++) {
      const t = ring / segments;
      if (ring < segments) {
        spec.curve.getPointAt(MathUtils.lerp(from, 1, (ring + 1) / segments), next);
      }
      tangent.subVectors(next, before).normalize();
      // Each ring is turned the way the last one was, so the tube never twists.
      if (ring === 0) across.copy(perpendicular(tangent));
      else across.addScaledVector(tangent, -across.dot(tangent)).normalize();
      up.crossVectors(tangent, across);

      const width = radius * MathUtils.lerp(1, tipScale, t);
      if (spec.colorEnd) color.lerpColors(start, end, t);
      for (let side = 0; side < sides; side++) {
        const [cos, sin] = around[side];
        const x = across.x * cos + up.x * sin;
        const y = across.y * cos + up.y * sin;
        const z = across.z * cos + up.z * sin;
        const at = vertex * 3;
        position[at] = here.x + x * width;
        position[at + 1] = here.y + y * width;
        position[at + 2] = here.z + z * width;
        if (normal) {
          normal[at] = x;
          normal[at + 1] = y;
          normal[at + 2] = z;
        }
        along[vertex] = t;
        thread[vertex] = slot;
        tint[at] = color.r;
        tint[at + 1] = color.g;
        tint[at + 2] = color.b;
        flow[at] = spec.seed;
        flow[at + 1] = spec.direction;
        flow[at + 2] = spec.tipFade ? 1 : 0;
        if (ring < segments) {
          const a = vertex;
          const b = vertex - side + ((side + 1) % sides);
          index[corner++] = a;
          index[corner++] = b;
          index[corner++] = a + sides;
          index[corner++] = b;
          index[corner++] = b + sides;
          index[corner++] = a + sides;
        }
        vertex++;
      }
      before.copy(here);
      here.copy(next);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  if (normal) geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('along', new BufferAttribute(along, 1));
  geometry.setAttribute('thread', new BufferAttribute(thread, 1));
  geometry.setAttribute('tint', new BufferAttribute(tint, 3));
  geometry.setAttribute('flow', new BufferAttribute(flow, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}

/** One shape's worth of threads, and of the light around them. */
class Batch {
  readonly levels = new Float32Array(BATCH);
  readonly threads: Mesh<BufferGeometry, ShaderMaterial>;
  readonly light: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(clock: IUniform<number>) {
    const uLevels = { value: this.levels };
    this.threads = new Mesh(
      new BufferGeometry(),
      new ShaderMaterial({
        vertexShader: threadVertex,
        fragmentShader: threadFragment,
        toneMapped: false,
        uniforms: { uLevels, uTime: clock },
      }),
    );
    this.light = new Mesh(
      new BufferGeometry(),
      new ShaderMaterial({
        vertexShader: lightVertex,
        fragmentShader: lightFragment,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: { uLevels },
      }),
    );
    this.light.renderOrder = 1;
    for (const mesh of [this.threads, this.light]) {
      // Some of a tree is always in view, and it never moves within its group.
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
    }
  }

  fill(specs: readonly ThreadSpec[]): void {
    this.dispose();
    this.threads.geometry = joinTubes(
      specs.map((spec, slot) => ({ ...spec, spec, slot, from: 0 })),
      THREAD_SIDES,
      false,
    );
    const lit = specs.flatMap((spec, slot) =>
      spec.light
        ? {
            spec,
            slot,
            from: spec.light.from,
            // It has no sharp edge for the corners of a bend to show on.
            segments: Math.ceil(spec.segments / 2),
            radius: spec.radius * spec.light.width,
            tipScale: Math.max(spec.tipScale, 0.5),
          }
        : [],
    );
    this.light.visible = lit.length > 0;
    if (this.light.visible) this.light.geometry = joinTubes(lit, LIGHT_SIDES, true);
  }

  /** Frees what the graphics chip holds. It is sent again if the batch is drawn after this. */
  dispose(): void {
    this.threads.geometry.dispose();
    this.light.geometry.dispose();
  }
}

export class Threads {
  readonly group = new Group();
  private readonly batches: Batch[] = [];
  private keys: string[] = [];
  private fade = new Fade(0, RATE);

  constructor(private readonly clock: IUniform<number>) {}

  /** Changes which threads there are. Ones that stay keep their brightness; new ones start dark. */
  set(specs: readonly ThreadSpec[]): void {
    const held = new Map(this.keys.map((key, i) => [key, this.fade.values[i]]));
    this.keys = specs.map((spec) => spec.key);
    this.fade = new Fade(specs.length, RATE);
    this.keys.forEach((key, i) => this.fade.set(i, held.get(key) ?? 0));

    const needed = Math.ceil(specs.length / BATCH);
    while (this.batches.length < needed) {
      const batch = new Batch(this.clock);
      this.batches.push(batch);
      this.group.add(batch.threads, batch.light);
    }
    // The shaders are kept from one tree to the next: making them again would
    // hold up the first frame of each.
    this.batches.forEach((batch, i) => {
      batch.threads.visible = i < needed;
      if (i < needed) batch.fill(specs.slice(i * BATCH, (i + 1) * BATCH));
      else batch.light.visible = false;
    });
  }

  /** Sets the brightness a thread is heading for, by its place in the list last given to `set`. */
  aim(index: number, level: number): void {
    this.fade.aim(index, level);
  }

  update(delta: number): void {
    if (!this.fade.step(delta)) return;
    this.batches.forEach((batch, i) =>
      batch.levels.set(this.fade.values.subarray(i * BATCH, (i + 1) * BATCH)),
    );
  }

  dispose(): void {
    for (const batch of this.batches) {
      batch.dispose();
      batch.threads.material.dispose();
      batch.light.material.dispose();
    }
  }
}

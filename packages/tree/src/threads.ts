/**
 * Draws every thread of a tree at once.
 *
 * A thread is a tube a few pixels wide, and a tree has about sixty of them.
 * Drawn one by one, each costs the processor a round of preparation that has
 * nothing to do with its size, and that round is what a phone is slow at. So
 * the tubes are joined into one shape. What tells them apart travels with
 * their points (colour, seed, direction); the two things that change, how
 * brightly each burns and how much of it there is, are a short list the
 * shader looks up.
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
 * How many threads go into one shape. The list the shader looks up takes one
 * slot each out of the 256 that every phone is sure to have: a thread's
 * brightness and its reach travel as one pair for that reason. A tree with
 * more threads, as a reader's own can have, is drawn as two shapes or three.
 */
const BATCH = 128;

/** How quickly a thread brightens or dims. */
const RATE = 4;
/** How quickly a thread grows toward the length it should have, or draws back to it. */
const GROW_RATE = 4;
/**
 * A thread thins out to nothing over this much of its length before the point
 * it has grown to. A whole thread is told to reach this much past its end, so
 * that its last stretch is as bright as the rest.
 */
const SOFT = 0.05;

const THREAD_SIDES = 6;
/** The light needs an even outline rather than a sharp one, being so much wider. */
const LIGHT_SIDES = 8;

/** Shared by both shaders: each thread's brightness (x) and how far along its curve it reaches (y). */
const threadHead = /* glsl */ `
  uniform vec2 uThreads[${BATCH}];
  attribute float along;
  attribute float arc;
  attribute float thread;
  attribute vec3 tint;
  attribute vec3 flow;
  // How far a point lies past where its thread has grown to. Nothing is
  // drawn where that is more than nothing.
  varying float vBeyond;
`;

/** 1 along a thread, falling to 0 at the point it has grown to. */
const grown = /* glsl */ `(1.0 - smoothstep(${(-SOFT).toFixed(3)}, 0.0, vBeyond))`;

const threadVertex = /* glsl */ `
  ${threadHead}
  varying vec4 vTint;
  varying vec4 vFlow;
  void main() {
    vec2 state = uThreads[int(thread + 0.5)];
    vTint = vec4(tint, state.x);
    vFlow = vec4(along, flow);
    vBeyond = arc - state.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const threadFragment = /* glsl */ `
  uniform float uTime;
  varying vec4 vTint;
  varying vec4 vFlow;
  varying float vBeyond;

  void main() {
    // A thread is solid: what is left of it past its end would hide what lies behind.
    if (vBeyond > -0.001) discard;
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
    gl_FragColor = vec4(color * vTint.a * body * ${grown}, 1.0);
    #include <colorspace_fragment>
  }
`;

const lightVertex = /* glsl */ `
  ${threadHead}
  varying vec3 vTint;
  varying vec2 vAlong;
  varying vec3 vNormal;
  varying vec3 vToCamera;
  void main() {
    // A dimmed thread gives off next to no light: it falls away faster than the thread does.
    vec2 state = uThreads[int(thread + 0.5)];
    float level = state.x;
    vTint = tint * 0.3 * level * min(level, 1.0);
    vAlong = vec2(along, flow.z);
    vBeyond = arc - state.y;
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
  varying float vBeyond;

  void main() {
    // Brightest where the tube faces the camera, fading to nothing at its
    // edges: seen from any side it reads as a soft halo around the thread.
    float facing = abs(dot(normalize(vNormal), normalize(vToCamera)));
    float halo = pow(facing, 2.6);
    float body = mix(1.0, 0.15 + 0.85 * (1.0 - smoothstep(0.8, 1.0, vAlong.x)), vAlong.y);
    // The light is added to what is behind it, so where there is none it need not be cut away.
    gl_FragColor = vec4(vTint * halo * body * ${grown}, 1.0);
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
  const arc = new Float32Array(count);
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
        arc[vertex] = MathUtils.lerp(from, 1, t);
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
  geometry.setAttribute('arc', new BufferAttribute(arc, 1));
  geometry.setAttribute('thread', new BufferAttribute(thread, 1));
  geometry.setAttribute('tint', new BufferAttribute(tint, 3));
  geometry.setAttribute('flow', new BufferAttribute(flow, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}

/** One shape's worth of threads, and of the light around them. */
class Batch {
  /** Brightness and reach of each thread, side by side, as the shaders read them. */
  readonly state = new Float32Array(BATCH * 2);
  readonly threads: Mesh<BufferGeometry, ShaderMaterial>;
  readonly light: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(clock: IUniform<number>) {
    const uThreads = { value: this.state };
    this.threads = new Mesh(
      new BufferGeometry(),
      new ShaderMaterial({
        vertexShader: threadVertex,
        fragmentShader: threadFragment,
        toneMapped: false,
        uniforms: { uThreads, uTime: clock },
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
        uniforms: { uThreads },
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
  private reach = new Fade(0, GROW_RATE);
  /** Threads that have not been told how long to be since they were made. */
  private readonly unmeasured = new Set<number>();

  constructor(private readonly clock: IUniform<number>) {}

  /**
   * Changes which threads there are. Ones that stay keep their brightness and
   * their length. New ones start dark, at whatever length they are first told
   * to have: a tree that comes on screen brightens, it does not grow.
   */
  set(specs: readonly ThreadSpec[]): void {
    const held = new Map(
      this.keys.map((key, i) => [key, [this.fade.values[i], this.reach.values[i]] as const]),
    );
    this.keys = specs.map((spec) => spec.key);
    this.fade = new Fade(specs.length, RATE);
    this.reach = new Fade(specs.length, GROW_RATE);
    this.unmeasured.clear();
    this.keys.forEach((key, i) => {
      const was = held.get(key);
      this.fade.set(i, was?.[0] ?? 0);
      if (was) this.reach.set(i, was[1]);
      else this.unmeasured.add(i);
    });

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

  /**
   * Sets the brightness a thread is heading for, by its place in the list last
   * given to `set`, and how much of its curve it is to run along (0–1).
   */
  aim(index: number, level: number, reach = 1): void {
    this.fade.aim(index, level);
    if (this.unmeasured.delete(index)) this.reach.set(index, reach);
    this.reach.aim(index, reach);
  }

  update(delta: number): void {
    const brighter = this.fade.step(delta);
    const longer = this.reach.step(delta);
    if (!brighter && !longer) return;
    this.batches.forEach((batch, b) => {
      const count = Math.min(BATCH, this.keys.length - b * BATCH);
      for (let i = 0; i < count; i++) {
        batch.state[i * 2] = this.fade.values[b * BATCH + i];
        batch.state[i * 2 + 1] = this.reach.values[b * BATCH + i] * (1 + SOFT);
      }
    });
  }

  dispose(): void {
    for (const batch of this.batches) {
      batch.dispose();
      batch.threads.material.dispose();
      batch.light.material.dispose();
    }
  }
}

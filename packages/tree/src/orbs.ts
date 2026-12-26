/**
 * Draws every node of a tree at once: one shape for all the orbs, one for
 * their halos and one for the rings around some of them. The graphics chip is
 * handed a single orb and a list saying where each copy goes, how big it is
 * and what colour. The beat of each is worked out there too, so from one
 * frame to the next nothing is sent but the time, except while some of them
 * are brightening or dimming.
 */
import { REALMS } from '@yggdrasil/shared';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  type IUniform,
} from 'three';
import { Fade } from './fade.js';
import { glowTexture } from './halo.js';
import type { PlacedNode } from './layout.js';

/** How quickly an orb brightens or dims, and how quickly it swells. */
const BRIGHTNESS_RATE = 5;
const SWELL_RATE = 10;

/** How much bigger an orb and its halo are when singled out. */
const SWOLLEN = { orb: 1.45, halo: 1.3 };

const WHITE = new Color('#ffffff');

/** What the orbs and halos both need to know: where, how big, how bright. */
const orbHead = /* glsl */ `
  uniform float uTime;
  attribute vec3 centre;
  attribute vec3 shape;
  attribute vec3 beat;
  attribute vec3 tint;
  attribute vec2 lit;

  float pulse() {
    return 1.0 + beat.y * sin(uTime * beat.z + beat.x);
  }
`;

const orbVertex = /* glsl */ `
  ${orbHead}
  varying vec3 vColor;
  void main() {
    vec4 at = modelViewMatrix * vec4(centre, 1.0);
    // Only the half of a ball that faces the camera is ever seen, so only
    // that half is drawn, turned to look at it.
    vec3 toCamera = normalize(-at.xyz);
    vec3 right = normalize(vec3(toCamera.z, 0.0, -toCamera.x));
    vec3 up = cross(toCamera, right);
    // An orb with no light left in it is not there: it dwindles to nothing
    // instead of standing dark in front of what is behind it.
    float radius = shape.x * mix(1.0, ${SWOLLEN.orb}, lit.y) * pulse() * smoothstep(0.0, 0.12, lit.x);
    at.xyz += radius * (position.x * right + position.y * up + position.z * toCamera);
    vColor = mix(tint, vec3(1.0), 0.55) * 1.7 * lit.x;
    gl_Position = projectionMatrix * at;
  }
`;

const orbFragment = /* glsl */ `
  varying vec3 vColor;
  void main() {
    gl_FragColor = vec4(vColor, 1.0);
    #include <colorspace_fragment>
  }
`;

const haloVertex = /* glsl */ `
  ${orbHead}
  varying vec4 vColor;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vColor = vec4(tint, min(1.0, shape.z * lit.x));
    vec4 at = modelViewMatrix * vec4(centre, 1.0);
    at.xy += position.xy * shape.y * mix(1.0, ${SWOLLEN.halo}, lit.y) * pulse();
    gl_Position = projectionMatrix * at;
  }
`;

const haloFragment = /* glsl */ `
  uniform sampler2D uGlow;
  varying vec4 vColor;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(vColor.rgb, vColor.a * texture2D(uGlow, vUv).a);
    #include <colorspace_fragment>
  }
`;

const ringVertex = /* glsl */ `
  attribute vec3 centre;
  attribute vec2 radii;
  attribute vec4 tint;
  attribute float brightness;
  varying vec4 vColor;
  void main() {
    vColor = vec4(tint.rgb, tint.a * min(brightness, 1.0));
    vec4 at = modelViewMatrix * vec4(centre, 1.0);
    // z says which edge of the ring a point is on.
    at.xy += position.xy * mix(radii.x, radii.y, position.z);
    gl_Position = projectionMatrix * at;
  }
`;

const ringFragment = /* glsl */ `
  varying vec4 vColor;
  void main() {
    gl_FragColor = vColor;
    #include <colorspace_fragment>
  }
`;

/** The half of a ball of radius 1 that faces along z. */
function dome(): BufferGeometry {
  return new SphereGeometry(1, 24, 3, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
}

/** A flat ring whose two edges are placed by the shader. */
function hoop(sides = 48): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2;
    position.push(Math.cos(angle), Math.sin(angle), 0, Math.cos(angle), Math.sin(angle), 1);
    const [a, b] = [i * 2, ((i + 1) % sides) * 2];
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  return geometry;
}

/** Copies of one shape, told apart by the attributes given. */
function copies(
  shape: BufferGeometry,
  count: number,
  attributes: Record<string, InstancedBufferAttribute>,
): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(shape.index);
  geometry.setAttribute('position', shape.attributes.position);
  if (shape.attributes.uv) geometry.setAttribute('uv', shape.attributes.uv);
  for (const [name, attribute] of Object.entries(attributes)) {
    geometry.setAttribute(name, attribute);
  }
  geometry.instanceCount = count;
  return geometry;
}

const each = (values: number[], size: number) =>
  new InstancedBufferAttribute(new Float32Array(values), size);

const changing = (count: number, size: number) =>
  new InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage);

export class Orbs {
  readonly group = new Group();
  private readonly shapes = { orb: dome(), halo: new PlaneGeometry(1, 1), ring: hoop() };
  private readonly orbs: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly halos: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly rings: Mesh<BufferGeometry, ShaderMaterial>;

  private keys: string[] = [];
  private brightness = new Fade(0, BRIGHTNESS_RATE);
  private swell = new Fade(0, SWELL_RATE);
  /** Brightness and swell of each orb, side by side, as the shader reads them. */
  private lit = changing(0, 2);
  /** Which orb each ring is around, and the brightness it borrows from it. */
  private ringed: number[] = [];
  private ringLit = changing(0, 1);

  constructor(clock: IUniform<number>) {
    this.orbs = new Mesh(
      new BufferGeometry(),
      new ShaderMaterial({
        vertexShader: orbVertex,
        fragmentShader: orbFragment,
        toneMapped: false,
        uniforms: { uTime: clock },
      }),
    );
    this.halos = new Mesh(
      new BufferGeometry(),
      new ShaderMaterial({
        vertexShader: haloVertex,
        fragmentShader: haloFragment,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: { uTime: clock, uGlow: { value: glowTexture() } },
      }),
    );
    this.rings = new Mesh(
      new BufferGeometry(),
      new ShaderMaterial({
        vertexShader: ringVertex,
        fragmentShader: ringFragment,
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    // A ring lies over the light of its orb, not under it.
    this.halos.renderOrder = 1;
    this.rings.renderOrder = 2;
    for (const mesh of [this.orbs, this.halos, this.rings]) {
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }
  }

  /** Changes which nodes there are. Ones that stay keep their brightness; new ones start dark. */
  set(nodes: readonly PlacedNode[]): void {
    const held = new Map(
      this.keys.map((key, i) => [key, [this.brightness.values[i], this.swell.values[i]]]),
    );
    this.keys = nodes.map((placed) => placed.node.id);
    this.brightness = new Fade(nodes.length, BRIGHTNESS_RATE);
    this.swell = new Fade(nodes.length, SWELL_RATE);
    this.keys.forEach((key, i) => {
      const [brightness, swell] = held.get(key) ?? [0, 0];
      this.brightness.set(i, brightness);
      this.swell.set(i, swell);
    });

    const centre: number[] = [];
    const shape: number[] = [];
    const beat: number[] = [];
    const tint: number[] = [];
    const ring = { centre: [] as number[], radii: [] as number[], tint: [] as number[] };
    this.ringed = [];
    const addRing = (i: number, inner: number, outer: number, color: Color, opacity: number) => {
      this.ringed.push(i);
      ring.centre.push(...nodes[i].position.toArray());
      ring.radii.push(inner, outer);
      ring.tint.push(...color.toArray(), opacity);
    };

    nodes.forEach((placed, i) => {
      const { node, branch, position, isHead } = placed;
      const radius = isHead ? 0.06 : branch.attachToNodeId !== null ? 0.034 : 0.044;
      const color = new Color(branch.color);
      centre.push(...position.toArray());
      shape.push(radius, radius * (isHead ? 10 : 7.5), isHead ? 0.8 : 0.55);
      // The head of a branch is its live edge, so it beats harder than the past.
      const phase = [...node.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6.28;
      beat.push(phase, isHead ? 0.16 : 0.05, isHead ? 2.2 : 1.3);
      tint.push(...color.toArray());
      // A ring marks a node that another branch flows into.
      if (placed.isMerge) {
        addRing(i, radius * 2.1, radius * 2.4, color.clone().lerp(WHITE, 0.55), 0.75);
      }
      // A wider ring in another realm's colour: this node links to a
      // storyline that lives there, which this tree has no thread for.
      if (placed.crossesTo) {
        addRing(i, radius * 3.1, radius * 3.45, new Color(REALMS[placed.crossesTo].color), 0.9);
      }
    });

    this.free();
    this.lit = changing(nodes.length, 2);
    this.ringLit = changing(this.ringed.length, 1);
    const shared = {
      centre: each(centre, 3),
      shape: each(shape, 3),
      beat: each(beat, 3),
      tint: each(tint, 3),
      lit: this.lit,
    };
    this.orbs.geometry = copies(this.shapes.orb, nodes.length, shared);
    this.halos.geometry = copies(this.shapes.halo, nodes.length, shared);
    this.rings.geometry = copies(this.shapes.ring, this.ringed.length, {
      centre: each(ring.centre, 3),
      radii: each(ring.radii, 2),
      tint: each(ring.tint, 4),
      brightness: this.ringLit,
    });
    this.orbs.visible = this.halos.visible = nodes.length > 0;
    this.rings.visible = this.ringed.length > 0;
  }

  /** Sets how brightly a node is to burn and whether it is singled out, by its place in the list last given to `set`. */
  aim(index: number, level: number, emphasised: boolean): void {
    this.brightness.aim(index, Math.min(level, 1.2) * (emphasised ? 1.5 : 1));
    this.swell.aim(index, emphasised ? 1 : 0);
  }

  update(delta: number): void {
    const brighter = this.brightness.step(delta);
    const bigger = this.swell.step(delta);
    if (!brighter && !bigger) return;
    const lit = this.lit.array;
    for (let i = 0; i < this.keys.length; i++) {
      lit[i * 2] = this.brightness.values[i];
      lit[i * 2 + 1] = this.swell.values[i];
    }
    this.lit.needsUpdate = true;
    this.ringed.forEach((orb, i) => {
      this.ringLit.array[i] = this.brightness.values[orb];
    });
    this.ringLit.needsUpdate = true;
  }

  dispose(): void {
    this.free();
    for (const mesh of [this.orbs, this.halos, this.rings]) mesh.material.dispose();
  }

  /** Frees what the graphics chip holds. It is sent again if the orbs are drawn after this. */
  private free(): void {
    for (const mesh of [this.orbs, this.halos, this.rings]) mesh.geometry.dispose();
  }
}

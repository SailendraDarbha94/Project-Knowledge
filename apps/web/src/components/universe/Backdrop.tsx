'use client';

import { Stars } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef } from 'react';
import {
  BackSide,
  CubeCamera,
  HalfFloatType,
  Mesh,
  Object3D,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  WebGLCubeRenderTarget,
  type Group,
  type InstancedMesh,
} from 'three';

const nebulaVertex = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const nebulaFragment = /* glsl */ `
  varying vec3 vDirection;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
          mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
          mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }

  float fbm(vec3 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 5; i++) {
      value += amplitude * noise(p);
      p = p * 2.02 + 11.7;
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 d = normalize(vDirection);
    float wisps = fbm(d * 5.0 - 3.0);
    float density = smoothstep(0.42, 0.85, fbm(d * 2.2)) * (0.55 + 0.45 * wisps);

    vec3 indigo = vec3(0.05, 0.06, 0.2);
    vec3 violet = vec3(0.2, 0.07, 0.3);
    vec3 teal = vec3(0.02, 0.19, 0.24);
    vec3 tint = mix(indigo, violet, smoothstep(0.3, 0.8, fbm(d * 1.3 + 4.0)));
    tint = mix(tint, teal, 0.7 * smoothstep(0.55, 0.9, fbm(d * 1.7 - 7.0)));

    // A faint band of dust tilted across the sky, like a galactic plane.
    float band = exp(-pow(dot(d, normalize(vec3(0.25, 0.9, 0.35))) * 3.2, 2.0));

    vec3 color = vec3(0.004, 0.006, 0.016)
      + tint * density * 0.5
      + vec3(0.07, 0.06, 0.1) * band * (0.4 + 0.6 * wisps);
    gl_FragColor = vec4(color, 1.0);
  }
`;

/**
 * The nebula never changes, so it is rendered once into a cube map and used
 * as the scene background, instead of running its noise shader over every
 * pixel of every frame.
 */
function Nebula() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    const target = new WebGLCubeRenderTarget(512, { type: HalfFloatType });
    const sky = new Mesh(
      new SphereGeometry(10, 48, 24),
      new ShaderMaterial({
        side: BackSide,
        vertexShader: nebulaVertex,
        fragmentShader: nebulaFragment,
      }),
    );
    const bakeScene = new Scene();
    bakeScene.add(sky);
    new CubeCamera(0.1, 50, target).update(gl, bakeScene);
    sky.geometry.dispose();
    sky.material.dispose();

    const previous = scene.background;
    scene.background = target.texture;
    return () => {
      scene.background = previous;
      target.dispose();
    };
  }, [gl, scene]);

  return null;
}

/** Tumbling bits of rock, kept behind and beside the tree so they never block it. */
function Asteroids({ count = 110 }: { count?: number }) {
  const mesh = useRef<InstancedMesh>(null);
  const group = useRef<Group>(null);

  useLayoutEffect(() => {
    if (!mesh.current) return;
    const rock = new Object3D();
    for (let i = 0; i < count; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      rock.position.set(
        side * (4 + Math.random() * 24),
        -7 + Math.random() * 18,
        -30 + Math.random() * 33,
      );
      rock.rotation.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI,
      );
      const size = 0.04 + Math.random() ** 2 * 0.24;
      rock.scale.set(
        size,
        size * (0.6 + Math.random() * 0.6),
        size * (0.7 + Math.random() * 0.5),
      );
      rock.updateMatrix();
      mesh.current.setMatrixAt(i, rock.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [count]);

  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += delta * 0.004;
  });

  return (
    <group ref={group}>
      <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#5b6172" roughness={1} flatShading />
      </instancedMesh>
    </group>
  );
}

export function Backdrop() {
  return (
    <>
      <color attach="background" args={['#02030a']} />
      <Nebula />
      <Stars radius={90} depth={70} count={4500} factor={4.5} saturation={0.4} fade speed={0.7} />
      <Asteroids />
      <ambientLight intensity={0.25} />
      <directionalLight position={[-6, 8, 4]} intensity={1.6} color="#bcd4ff" />
      {/* The tree lights the rocks drifting nearest to it. */}
      <pointLight position={[0, 1.5, 0]} intensity={30} distance={22} color="#ffcf7a" />
    </>
  );
}

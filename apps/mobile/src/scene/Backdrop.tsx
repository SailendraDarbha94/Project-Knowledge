import { useThree } from '@react-three/fiber';
import { useMemo } from 'react';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { colors } from '../theme';

/** A repeatable random stream, so the sky is the same every time the app opens. */
function randomStream(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function starField(count: number, seed: number): BufferGeometry {
  const random = randomStream(seed);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // Evenly over a shell far behind everything else.
    const radius = 90 + random() * 70;
    const up = 2 * random() - 1;
    const around = random() * Math.PI * 2;
    const flat = Math.sqrt(1 - up * up);
    positions[i * 3] = radius * flat * Math.cos(around);
    positions[i * 3 + 1] = radius * up;
    positions[i * 3 + 2] = radius * flat * Math.sin(around);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return geometry;
}

/**
 * The sky behind the tree: a dark void with two layers of stars. The website
 * also has a nebula and drifting rocks; those are left for later, until the
 * tree itself has been timed on real phones.
 */
export function Backdrop() {
  // Star sizes are in screen pixels, and a phone has two or three to a point.
  const dpr = useThree((state) => state.viewport.dpr);
  const faint = useMemo(() => starField(1400, 7), []);
  const bright = useMemo(() => starField(260, 23), []);

  return (
    <>
      <color attach="background" args={[colors.void]} />
      <points geometry={faint} frustumCulled={false}>
        <pointsMaterial
          color="#aab6d6"
          size={1.1 * dpr}
          sizeAttenuation={false}
          transparent
          opacity={0.55}
          depthWrite={false}
        />
      </points>
      <points geometry={bright} frustumCulled={false}>
        <pointsMaterial
          color="#e6ecff"
          size={1.9 * dpr}
          sizeAttenuation={false}
          transparent
          opacity={0.8}
          depthWrite={false}
        />
      </points>
    </>
  );
}

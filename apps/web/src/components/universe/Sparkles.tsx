'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { BufferAttribute, BufferGeometry, Color, MathUtils, ShaderMaterial } from 'three';

const COUNT = 90;
/** The room they drift in: across, up and toward the viewer. */
const SPREAD = [9, 5.5, 7];

const vertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  void main() {
    vec4 at = modelMatrix * vec4(position, 1.0);
    at.xyz += 0.2 * vec3(cos(uTime + at.x * 100.0), sin(uTime + at.x * 100.0), cos(uTime + at.x * 100.0));
    vec4 viewPosition = viewMatrix * at;
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = 60.0 * uPixelRatio / -viewPosition.z;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    // A bright middle that falls away quickly. The limit matters: without it
    // a mote whose middle falls exactly on a pixel divides by nothing, and
    // the bloom pass spreads that one pixel over the whole picture as a
    // white flash.
    float distanceToCentre = max(distance(gl_PointCoord, vec2(0.5)), 0.05);
    gl_FragColor = vec4(uColor, max(0.05 / distanceToCentre - 0.1, 0.0) * uOpacity);
    #include <colorspace_fragment>
  }
`;

/** Motes of light drifting around the crown. Decoration: an account can switch them off. */
export function Sparkles({ opacity }: { opacity: number }) {
  const pixelRatio = useThree((state) => state.viewport.dpr);
  const geometry = useMemo(() => {
    const positions = Float32Array.from({ length: COUNT * 3 }, (_, i) =>
      MathUtils.randFloatSpread(SPREAD[i % 3]),
    );
    return new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3));
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uColor: { value: new Color('#ffe6b0') },
          uOpacity: { value: 0 },
        },
      }),
    [],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime * 0.25;
    material.uniforms.uPixelRatio.value = pixelRatio;
    material.uniforms.uOpacity.value = opacity;
  });

  return <points geometry={geometry} material={material} position={[0, 3.1, 0]} />;
}

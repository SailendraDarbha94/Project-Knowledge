import { AdditiveBlending, Color, ShaderMaterial } from 'three';

const glowVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vToCamera;
  void main() {
    vUv = uv;
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalMatrix * normal;
    vToCamera = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const glowFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTipFade;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vToCamera;

  void main() {
    // Brightest where the tube faces the camera, fading to nothing at its
    // edges: seen from any side it reads as a soft halo around the thread.
    float facing = abs(dot(normalize(vNormal), normalize(vToCamera)));
    float halo = pow(facing, 2.6);
    float body = mix(1.0, 0.15 + 0.85 * smoothstep(1.0, 0.8, vUv.x), uTipFade);
    gl_FragColor = vec4(uColor * uIntensity * halo * body, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * The light a thread gives off. On the website a bloom pass over the whole
 * picture makes it: every bright pixel bleeds into its neighbours. That pass
 * redraws the screen several times a frame, at a phone's full resolution, and
 * leans on parts of the graphics system that phones support unevenly. Here
 * each thread instead carries a wider, see-through tube of its own colour,
 * added over the scene. It costs one more draw per thread and nothing else.
 */
export function createGlowMaterial(options: { color: string; tipFade: boolean }): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: glowVertex,
    fragmentShader: glowFragment,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uColor: { value: new Color(options.color) },
      uIntensity: { value: 0 },
      uTipFade: { value: options.tipFade ? 1 : 0 },
    },
  });
}

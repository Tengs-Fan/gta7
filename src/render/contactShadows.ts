import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

/** The final stretch of the 110 m contact pass fades into fog. */
export const CONTACT_RANGE = 110;
export const CONTACT_FADE = 35;
export const CONTACT_INTENSITY = 0.95;
/** One occlusion sample for each 2×2 block. AirPass restores it at the full pixel's depth. */
export const CONTACT_SCALE = 0.5;

// Every raw texel holds occlusion, a stereographic view normal, and distance along the view. Denoising never
// reconstructs a normal from depth again. The same fixed kernel each frame keeps shadows quiet on a moving camera.
const FILTER = /* glsl */ `
uniform sampler2D tDiffuse;
uniform mat4 cameraProjectionMatrixInverse;
varying vec2 vUv;
vec3 normalAt(vec2 p) {
  float k = dot(p, p);
  return vec3(2.0 * p, 1.0 - k) / (1.0 + k);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(tDiffuse, p, 0);
  if (c.a <= 0.0) {
    gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0);
    return;
  }
  vec3 normal = normalAt(c.gb);
  vec2 scale = vec2(cameraProjectionMatrixInverse[0][0], cameraProjectionMatrixInverse[1][1]);
  vec3 ray = vec3((2.0 * vUv - 1.0) * scale, -1.0);
  ivec2 size = textureSize(tDiffuse, 0);
  vec2 stride = 2.0 * scale / vec2(size);
  float sum = 0.0;
  float weight = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    ivec2 offset = ivec2(x, y);
    vec4 s = texelFetch(tDiffuse, clamp(p + offset, ivec2(0), size - 1), 0);
    // Distance from the receiver's plane allows a receding road to blend without bleeding onto the car above it.
    vec3 delta = ray * (s.a - c.a) + vec3(vec2(offset) * stride * s.a, 0.0);
    float plane = abs(dot(delta, normal));
    float w = max(0.0, dot(normal, normalAt(s.gb)));
    w *= w;
    w *= w;
    w *= w;
    w *= max(0.0, 1.0 - plane / (0.06 + 0.01 * c.a)) * float((3 - abs(x)) * (3 - abs(y)));
    w *= step(0.001, s.a);
    sum += w * s.r;
    weight += w;
  }
  // The centre contributes 9, a full plane 81. Fade out unreliable normals on isolated
  // depth samples (windblown grass or a dissolving pole) before blending up to full size.
  float confidence = smoothstep(16.0, 44.0, weight);
  gl_FragColor = vec4(mix(1.0, sum / max(weight, 1e-5), confidence), c.a, 0.0, 1.0);
}`;

/**
 * Use the High frame's resolved depth, including its cutouts, skinning and camera fades. Three reconstructs
 * the nearest surface normal from the smoother of the two depth gradients on each axis. With external depth
 * GTAOPass draws only its two screen quads, so it can run at the same strength when driving.
 */
export class ContactShadows extends GTAOPass {
  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    super(scene, camera);
    // Keep the 2.2 m horizon kernel. A small contrast lift preserves tyre and awning shade after filtering.
    this.updateGtaoMaterial({ radius: 2.2, thickness: 0.8, distanceExponent: 1.6, distanceFallOff: 0.8, scale: 1.08, samples: 16, screenSpaceRadius: false });
    this.blendIntensity = CONTACT_INTENSITY;
    this.output = GTAOPass.OUTPUT.Off;
    this.needsSwap = false;
    this.enabled = false;
    const m = this.gtaoMaterial;
    m.uniforms.contactLimit = { value: new THREE.Vector2(CONTACT_RANGE - CONTACT_FADE, CONTACT_RANGE) };
    m.defines.FRAGMENT_OUTPUT = 'vec4(ao, viewNormal.xy / max(1.0 + viewNormal.z, 0.001), -viewPos.z)';
    m.fragmentShader = m.fragmentShader
      .replace('uniform float cameraFar;', 'uniform float cameraFar;\nuniform vec2 contactLimit;')
      .replace('texelFetch(tDepth, uv.xy, 0)', 'texelFetch(tDepth, clamp(uv, ivec2(0), textureSize(tDepth, 0) - 1), 0)')
      // Half resolution puts a sample between four texels of the scene. Anchor each normal to one full pixel.
      .replace('float depth = getDepth(vUv.xy);', `
          vec2 size = vec2(textureSize(tDepth, 0));
          vec2 center = (floor(gl_FragCoord.xy) / ${CONTACT_SCALE.toFixed(1)} + 0.5) / size;
          float depth = getDepth(center);`)
      .replace('vec3 viewPos = getViewPosition(vUv, depth);', `
          vec3 viewPos = getViewPosition(center, depth);
          if (-viewPos.z >= contactLimit.y) { gl_FragColor = vec4(1., 0., 0., 0.); return; }`)
      .replace('getViewNormal(vUv)', 'getViewNormal(center)')
      // Use the texel centre for the horizon sample too. A subpixel step can hit the receiver itself.
      .replace('float sampleSceneDepth = getDepth(sampleUv);', `
          vec2 size = vec2(textureSize(tDepth, 0));
          sampleUv = (clamp(floor(sampleUv * size), vec2(0.), size - 1.) + 0.5) / size;
          float sampleSceneDepth = getDepth(sampleUv);`)
      .replaceAll('if (abs(viewDelta.z) < thickness)', 'if (abs(viewDelta.z) < thickness && dot(viewDelta, viewDelta) > 1e-8)')
      .replaceAll('discard;', 'gl_FragColor = vec4(1., 0., 0., 0.);')
      .replace('ao = pow(ao, scale);', 'ao = mix(pow(ao, scale), 1., smoothstep(contactLimit.x, contactLimit.y, -viewPos.z));');
    this.pdMaterial.fragmentShader = FILTER;
  }

  get texture(): THREE.Texture {
    return this.pdRenderTarget.texture;
  }

  prepare(depth: THREE.DepthTexture | null): void {
    this.enabled = !!depth;
    // Air discovers the scene target on the first frame. The depth texture belongs to Air and can change on reset.
    if (depth && depth !== this.depthTexture) this.setGBuffer(depth);
  }

  override setSize(width: number, height: number): void {
    super.setSize(Math.max(1, Math.ceil(width * CONTACT_SCALE)), Math.max(1, Math.ceil(height * CONTACT_SCALE)));
  }

  override dispose(): void {
    super.dispose();
    // The bundled GTAOPass releases its targets and other materials, but omits these two.
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
  }
}

/**
 * Contact shadows under people: a soft dark blob on the ground under each standing character near the camera, multiplied
 * into the frame (no light of its own), so feet meet the ground on the shaded side of a street and on tiers without
 * shadow maps or GTAO. One instanced draw call on every tier.
 */
export const FOOT_RADIUS = 0.45;
/** Darkening at the blob's centre (0..1). */
export const FOOT_STRENGTH = 0.6;
export const FOOT_RANGE = 45;
export const FOOT_CAPACITY = 96;

const FOOT_VS = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FOOT_FS = /* glsl */ `
uniform float uStrength;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r2 = dot( c, c );
  if ( r2 >= 1.0 ) discard;
  float a = uStrength * exp( - r2 * 2.6 ) * ( 1.0 - r2 );
  #ifdef USE_FOG
    a *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  // A multiply factor: never tone-mapped (toneMapped is off). Straight into the canvas (no output pass) it is
  // sRGB-encoded like the colours it multiplies, which keeps the darkening linear there too.
  gl_FragColor = vec4( vec3( 1.0 - a ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The characters FootShadows draws under: standing or walking, not in a car, not dead, swimming or knocked down. */
export interface FootCharacter {
  id: number;
  state: string;
  pos: { x: number; y: number; z: number };
  removed?: boolean;
}

const byDistance = (a: { d2: number }, b: { d2: number }): number => a.d2 - b.d2;

export class FootShadows {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  count = 0;
  private readonly m = new THREE.Matrix4();
  private readonly feet = new THREE.Vector4();
  private readonly order: Array<{ c: FootCharacter; d2: number }> = [];
  private readonly entries: Array<{ c: FootCharacter; d2: number }> = [];

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: FOOT_VS,
      fragmentShader: FOOT_FS,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uStrength: { value: FOOT_STRENGTH } }]),
      fog: true,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    mat.name = 'foot-shadows';
    this.mesh = new THREE.InstancedMesh(geo, mat, FOOT_CAPACITY);
    this.mesh.name = 'foot-shadows';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    // Before the additive glows and halos, after the opaque scene.
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
  }

  /**
   * Lays a blob under each of the FOOT_CAPACITY nearest standing characters within FOOT_RANGE (`hiddenId`: none, a scoped
   * player): where the simulation has him, or from one of his feet to the other where `feetOf` knows them as drawn (x, z
   * of the left, then the right). Whoever steps up to somebody or is on his way through a door is not where he is simulated.
   */
  update<C extends FootCharacter>(characters: readonly C[], camera: THREE.Vector3, hiddenId = -1, feetOf?: (c: C, out: THREE.Vector4) => boolean): void {
    const order = this.order;
    order.length = 0;
    let k = 0;
    for (const c of characters) {
      if (c.removed || c.id === hiddenId || (c.state !== 'normal' && c.state !== 'entering')) continue;
      const d2 = (c.pos.x - camera.x) ** 2 + (c.pos.z - camera.z) ** 2;
      if (d2 > FOOT_RANGE * FOOT_RANGE) continue;
      // The entries are reused frame to frame.
      const e = this.entries[k] ?? (this.entries[k] = { c, d2 });
      k++;
      e.c = c;
      e.d2 = d2;
      order.push(e);
    }
    if (order.length > FOOT_CAPACITY) order.sort(byDistance);
    const n = Math.min(FOOT_CAPACITY, order.length);
    const s = FOOT_RADIUS * 2;
    for (let i = 0; i < n; i++) {
      const c = order[i]!.c;
      const p = c.pos;
      const f = this.feet;
      if (feetOf?.(c as C, f)) {
        const dx = f.z - f.x;
        const dz = f.w - f.y;
        const apart = Math.hypot(dx, dz);
        const [ux, uz] = apart > 1e-3 ? [dx / apart, dz / apart] : [1, 0];
        // (Long as the feet are apart, and no wider than round.)
        const l = s + apart * 0.6;
        this.m.set(ux * l, 0, -uz * s, (f.x + f.z) / 2, 0, 1, 0, p.y + 0.02, uz * l, 0, ux * s, (f.y + f.w) / 2, 0, 0, 0, 1);
      } else this.m.makeScale(s, 1, s).setPosition(p.x, p.y + 0.02, p.z);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.count = n;
    this.mesh.count = n;
    if (n > 0) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

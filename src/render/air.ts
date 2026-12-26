// The air of the street: haze that thickens with distance, lies low, and lights up towards the sun, with the shade of the
// buildings standing in it. The scene's own depth (resolved from the frame's multisampled target) gives each pixel's
// distance; at half the frame's size some steps along the view ray ask the city's shade map (canyonLight.ts) whether the
// sun reaches them; the result is laid over the frame at its own depth, so nothing bleeds round a silhouette.
//
// High's ambient occlusion comes in here too, not as a blend over the whole frame: it takes the light of the shade, and
// little of a surface the sun is on.

import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { WATER_Y } from '../world/constants';
import { CANYON_MIN, CANYON_SIZE } from './canyonLight';
import { SEA_HAZE_GLSL } from './haze';
import { HEADLIGHT_AIR, HEADLIGHTS, type HeadlightUniforms } from './lightSprites';
import { CONTACT_RANGE, CONTACT_SCALE } from './contactShadows';
import { FINITE } from './finite';

/** What the air is made of this frame (Environment.air): how thick it is, and what lights it. */
export interface Air {
  /** Extinction at the ground (per metre). */
  density: number;
  /** The key light: where it comes from, and its irradiance. */
  readonly dir: THREE.Vector3;
  readonly sun: THREE.Vector3;
  /** What the haze scatters whatever way one looks (radiance): the sky's light, or the lit city's. */
  readonly glow: THREE.Vector3;
}

export function newAir(): Air {
  return { density: 0, dir: new THREE.Vector3(0, 1, 0), sun: new THREE.Vector3(), glow: new THREE.Vector3() };
}

/** The haze thins to 1/e over this height (m). */
const SCALE_HEIGHT = 70;
/** How strongly the haze throws light forward (Henyey-Greenstein's g), and the share it scatters all round. */
const FORWARD = 0.72;
const ROUND = 0.3;

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 1.0, 1.0 ); }';

const PARS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uInvProj;
uniform mat4 uCamera;
vec3 viewAt( vec2 uv, float depth ) {
  vec4 p = uInvProj * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
  return p.xyz / p.w;
}
`;

const MARCH_FS = /* glsl */ `${PARS}
${SEA_HAZE_GLSL}
uniform sampler2D tShade;
uniform float uShade;
uniform float uDensity;
uniform vec3 uDir;
uniform vec3 uSun;
uniform vec3 uGlow;
${HEADLIGHT_AIR}
uniform float uMist;
// Intersect the visible ray with the bounds of each beam before integrating.
// Thin beams across the view would fall between the normal sky march's steps.
float shaft(vec3 origin, vec3 ray, float reach) {
  vec3 inv = mix(vec3(-1.0), vec3(1.0), step(vec3(0.0), ray)) / max(abs(ray), vec3(1e-5));
  vec3 a = (vec3(-3.8, -1.3, 0.0) - origin) * inv;
  vec3 b = (vec3( 3.8,  1.5, 24.0) - origin) * inv;
  vec3 lo = min(a, b), hi = max(a, b);
  float start = max(0.0, max(lo.x, max(lo.y, lo.z)));
  float end = min(reach, min(hi.x, min(hi.y, hi.z)));
  if (end <= start) return 0.0;
  float stepM = (end - start) / 16.0;
  float light = 0.0;
  for (int j = 0; j < 16; j++) {
    light += beamAt(origin + ray * (start + stepM * (float(j) + 0.5)));
  }
  // Most of the light is scattered forward towards oncoming traffic.
  float forward = max(0.0, -ray.z);
  return light * stepM * (1.0 + 2.0 * forward * forward * forward * forward) * exp(-start * uDensity);
}

float sunAt( vec3 p ) {
  vec2 uv = ( p.xz - ${f(CANYON_MIN)} ) / ${f(CANYON_SIZE)};
  vec2 e = min( uv, 1.0 - uv );
  if ( min( e.x, e.y ) <= 0.0 ) return 1.0;
  return smoothstep( - 0.8, 0.8, p.y - textureLod( tShade, uv, 0.0 ).r );
}
void main() {
  float depth = textureLod( tDepth, vUv, 0.0 ).r;
  vec3 v = viewAt( vUv, min( depth, 0.99999 ) );
  float d = length( v );
  vec3 eye = uCamera[ 3 ].xyz;
  vec3 way = normalize( ( uCamera * vec4( v, 0.0 ) ).xyz );
  // Above the horizon the dome has its own haze. Over the gap beyond the
  // sea's far clip it needs the same light and extinction as distant water.
  float sky = depth >= 1.0 ? 1.0 - gta7SeaHaze( way.y, eye.y - ${f(WATER_Y)} ) : 0.0;
  float reach = mix( min( d, 900.0 ), 420.0, sky );
  float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float cosine = dot( way, uDir );
  const float G = ${f(FORWARD)};
  float hg = ( 1.0 - G * G ) / ( 12.56637 * pow( 1.0 + G * G - 2.0 * G * min( cosine, 0.985 ), 1.5 ) );
  float phase = mix( hg, 0.0795775, ${f(ROUND)} );
  float T = 1.0;
  vec3 sum = vec3( 0.0 );
  float steps = 24.0;
  float a = 0.0;
  for ( int i = 0; i < 24; i ++ ) {
    // Steps grow with distance.
    float t = ( float( i ) + 1.0 ) / steps;
    float b = reach * t * t;
    vec3 p = eye + way * mix( a, b, n );
    float beta = uDensity * exp( - max( p.y, 0.0 ) / ${f(SCALE_HEIGHT)} );
    float seg = exp( - beta * ( b - a ) );
    float lit = uShade > 0.5 ? sunAt( p ) : 1.0;
    sum += T * ( 1.0 - seg ) * ( uSun * phase * lit + uGlow );
    T *= seg;
    a = b;
  }
  if (uMist > 0.0) {
    float beams = 0.0;
    for (int i = 0; i < ${HEADLIGHTS}; i++) {
      if (i >= uHeadCount) break;
      vec4 lamp = uHeadA[i];
      vec3 h = uHeadB[i].xyz;
      beams += lamp.w * shaft(beamFrame(eye - lamp.xyz, h), beamFrame(way, h), reach);
    }
    sum += vec3(1.0, 0.91, 0.75) * min(0.38, uMist * beams);
  }
  gl_FragColor = vec4( sum, mix( T, 1.0, 0.65 * sky ) );
}`;

const LAY_FS = /* glsl */ `${PARS}
uniform sampler2D tDiffuse;
uniform sampler2D tAir;
uniform sampler2D tAo;
uniform vec2 uAirSize;
uniform float uAo;
uniform float uExposure;
uniform float uNear;
uniform float uFar;
float metres( float d ) { return uNear * uFar / ( uFar - d * ( uFar - uNear ) ); }
// The four adjacent contact samples. Normalize only over the ones at this pixel's depth.
// A thin edge with no matching sample stays clear instead of acquiring its neighbour's shadow.
float contactAt(float here) {
  if (here >= ${CONTACT_RANGE.toFixed(1)}) return 1.0;
  vec2 at = (gl_FragCoord.xy - 0.5) * ${CONTACT_SCALE.toFixed(1)};
  ivec2 base = ivec2(at);
  vec2 fr = fract(at);
  ivec2 size = textureSize(tAo, 0);
  float total = 0.0;
  float sum = 0.0;
  for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
    vec2 sampleAo = texelFetch(tAo, min(base + ivec2(x,y), size - 1), 0).rg;
    vec2 bilinear = 1.0 - abs(vec2(x,y) - fr);
    float dz = (sampleAo.g - here) / (0.04 + 0.018 * here);
    float w = bilinear.x * bilinear.y / (1.0 + dz * dz);
    sum += w * (1.0 - sampleAo.r);
    total += w;
  }
  return 1.0 - sum / max(total, 0.12);
}
void main() {
  vec4 c = textureLod( tDiffuse, vUv, 0.0 );
  ${FINITE('c')}
  float here = metres( textureLod( tDepth, vUv, 0.0 ).r );
  if ( uAo > 0.0 ) {
    float ao = contactAt(here);
    // Sunlight is not occluded: the brighter the surface, the more of its light is the sun's.
    float bright = dot( c.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) * uExposure;
    float k = uAo * ( 1.0 - 0.7 * smoothstep( 0.1, 0.5, bright ) );
    // What a crevice of a coloured surface keeps is its own colour, bounced about.
    vec3 hue = c.rgb / max( max( c.r, max( c.g, c.b ) ), 1e-4 );
    vec3 kept = mix( vec3( ao ), pow( vec3( ao ), 1.5 - 0.75 * hue ), 0.3 );
    c.rgb *= mix( vec3( 1.0 ), kept, k );
  }
  // The sixteen texels round the pixel, which even out the steps' noise, those at its own distance first.
  vec2 at = vUv * uAirSize - 0.5;
  vec2 base = floor( at );
  vec2 fr = at - base;
  vec4 air = vec4( 0.0 );
  float total = 0.0;
  for ( int j = - 1; j <= 2; j ++ ) for ( int i = - 1; i <= 2; i ++ ) {
    vec2 uv = ( base + vec2( float( i ), float( j ) ) + 0.5 ) / uAirSize;
    vec2 off = abs( vec2( float( i ), float( j ) ) - fr );
    float w = max( 0.0, 2.0 - off.x ) * max( 0.0, 2.0 - off.y );
    float there = metres( textureLod( tDepth, uv, 0.0 ).r );
    w /= 0.02 + abs( there - here ) / here;
    air += textureLod( tAir, uv, 0.0 ) * w;
    total += w;
  }
  air /= total;
  gl_FragColor = vec4( c.rgb * air.a + air.rgb, c.a );
}`;

/** The scene target's own shape, as three's output hands it to the first effect. */
type SceneTarget = THREE.WebGLRenderTarget & { resolveDepthBuffer: boolean };

export class AirPass extends Pass {
  /** The denoised occlusion and how much of it to lay (High; null: none). */
  occlusion: { texture: THREE.Texture; strength: number } | null = null;
  private readonly march: THREE.ShaderMaterial;
  private readonly lay: THREE.ShaderMaterial;
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly quad: FullScreenQuad;
  private depth: THREE.DepthTexture | null = null;
  private scene: SceneTarget | null = null;
  private fresh = false;

  constructor(private readonly camera: THREE.PerspectiveCamera, shade: THREE.Texture | null, lights: HeadlightUniforms) {
    super();
    const view = { uInvProj: { value: camera.projectionMatrixInverse }, uCamera: { value: camera.matrixWorld } };
    const mat = (name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ name, vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    this.march = mat('air-march', MARCH_FS, {
      ...lights, uMist: { value: 0 },
      tDepth: { value: null }, ...view, tShade: { value: shade }, uShade: { value: shade ? 1 : 0 }, uDensity: { value: 0 },
      uDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() },
    });
    this.lay = mat('air-lay', LAY_FS, {
      tDepth: { value: null }, ...view, tDiffuse: { value: null }, tAir: { value: this.target.texture }, tAo: { value: null }, uAirSize: { value: new THREE.Vector2(1, 1) },
      uAo: { value: 0 }, uExposure: { value: 1 }, uNear: { value: 0.1 }, uFar: { value: 1000 },
    });
    this.quad = new FullScreenQuad(this.march);
  }

  /**
   * Before the frame is drawn: the first frame shows which target the scene is drawn into (three keeps it to itself); its
   * depth is then a texture from the next one on, so the target is made again with one.
   */
  prepare(): void {
    if (this.fresh || !this.scene) return;
    this.scene.dispose();
    this.depth = new THREE.DepthTexture(this.scene.width, this.scene.height, THREE.UnsignedIntType);
    this.scene.depthTexture = this.depth;
    this.scene.resolveDepthBuffer = true;
    this.fresh = true;
  }

  /** The resolved High frame, shared by contact shadows and the reflection pass. */
  get sceneDepth(): THREE.DepthTexture | null {
    return this.depth;
  }

  setAir(a: Readonly<Air>, exposure: number, rain: number, fog: number): void {
    const u = this.march.uniforms;
    u.uDensity!.value = a.density;
    u.uMist!.value = 0.003 + 0.032 * rain + 0.02 * fog;
    (u.uDir!.value as THREE.Vector3).copy(a.dir);
    (u.uSun!.value as THREE.Vector3).copy(a.sun);
    (u.uGlow!.value as THREE.Vector3).copy(a.glow);
    this.lay.uniforms.uExposure!.value = exposure;
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.ceil(width / 2));
    const h = Math.max(1, Math.ceil(height / 2));
    this.target.setSize(w, h);
    (this.lay.uniforms.uAirSize!.value as THREE.Vector2).set(w, h);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    if (!this.scene) this.scene = readBuffer as SceneTarget;
    const m = this.march.uniforms;
    const l = this.lay.uniforms;
    m.tDepth!.value = l.tDepth!.value = this.depth;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    if (this.depth) {
      renderer.setRenderTarget(this.target);
      this.quad.material = this.march;
      this.quad.render(renderer);
    } else {
      // The very first frame has no depth yet: clear air.
      renderer.setRenderTarget(this.target);
      const was = renderer.getClearColor(new THREE.Color());
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, false, false);
      renderer.setClearColor(was, alpha);
    }
    l.tDiffuse!.value = readBuffer.texture;
    l.uNear!.value = this.camera.near;
    l.uFar!.value = this.camera.far;
    l.tAo!.value = this.occlusion?.texture ?? null;
    l.uAo!.value = this.occlusion?.strength ?? 0;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.material = this.lay;
    this.quad.render(renderer);
    renderer.autoClear = auto;
  }

  /** After a context restore the scene's target is three's to make again, with the same depth texture. */
  override dispose(): void {
    if (this.scene && this.depth) {
      this.scene.dispose();
      this.scene.depthTexture = null;
      this.scene.resolveDepthBuffer = false;
      this.depth.dispose();
    }
    this.scene = null;
    this.depth = null;
    this.fresh = false;
    this.target.dispose();
    this.march.dispose();
    this.lay.dispose();
    this.quad.dispose();
  }
}

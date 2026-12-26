// Rain streaks: one instanced draw of thin quads in a box that wraps round the camera. Every drop's place is a hash
// of its seed folded into the box on the GPU, so the CPU only sets uniforms each frame. Streaks stretch along the
// drop's motion relative to the camera, are lit by the scene's light level (dim at night) and are not drawn under
// any roof of the cover map (rainCover.ts).

import * as THREE from 'three';
import { HEADLIGHT_AIR, HEADLIGHTS, type HeadlightUniforms } from './lightSprites';
import type { CoverMap } from './rainCover';

/** Instances allocated: High's count. Lower tiers draw a prefix of them. */
export const RAIN_CAPACITY = 6000;
/** Drops drawn by a software rasteriser, whatever the tier. */
export const SOFTWARE_RAIN_DROPS = 500;
/** The wrapping box round the camera (m): x and z centred on it, y from RAIN_BELOW under it. */
export const RAIN_BOX = { x: 48, y: 30, z: 48 } as const;
const RAIN_BELOW = 12;
/** Only the canopies within the rain box need to intercept a drop. */
const CANOPIES = 8;
/** Fall speed (m/s) and the share of the wind that slants it. */
const FALL = 9;
const WIND_SLANT = 0.6;
/** World width of a streak (m); far drops widen to a pixel and fade to match. */
const STREAK_WIDTH = 0.014;
/** Camera speeds above this (m/s) are a cut or a teleport, not motion. */
const MAX_CAM_SPEED = 60;
/** Linear colour of a streak in full daylight (times Environment.smokeLight). */
const RAIN_COLOR = new THREE.Color(0.72, 0.76, 0.82);

const RAIN_VS = /* glsl */ `
${HEADLIGHT_AIR}
varying float vLit;
attribute vec4 aSeed;
uniform vec3 uCam;
uniform vec3 uOffset;
uniform vec3 uVel;
uniform vec3 uCamVel;
uniform float uRain;
uniform float uSnow;
uniform vec4 uDrift;
uniform float uPx;
uniform sampler2D uCover;
uniform vec4 uCoverRect;
uniform vec4 uRoofs[3];
uniform float uHalf[3];
uniform vec4 uCanopy[${CANOPIES}];
uniform int uCanopyCount;
varying vec2 vUv;
varying float vAlpha;
varying float vFlake;
#include <fog_pars_vertex>
const vec3 BOX = vec3(${RAIN_BOX.x.toFixed(1)}, ${RAIN_BOX.y.toFixed(1)}, ${RAIN_BOX.z.toFixed(1)});
const vec3 LOW = vec3(${(RAIN_BOX.x / 2).toFixed(1)}, ${RAIN_BELOW.toFixed(1)}, ${(RAIN_BOX.z / 2).toFixed(1)});
void main() {
  vUv = position.xy;
  vAlpha = 0.0;
  vLit = 0.0;
  vFlake = 0.0;
  // Outside the clip volume: dropped before rasterising.
  gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  // Lighter rain draws fewer drops (and fainter ones, below).
  if ( aSeed.w >= uRain ) return;
  vec3 base = uCam - LOW;
  // Give each drop its own freezing level. Fading at the switch avoids dragging
  // a particle across the screen as a car climbs through the weather boundary.
  float melt = 1.0;
  vec3 offset = uOffset;
  vec3 fall = uVel;
  if (uSnow > 0.0) {
    float phase = fract(dot(aSeed.xyz, vec3(6.43, 13.74, 2.28)));
    float level = uSnow - (0.035 + 0.93 * phase);
    melt = smoothstep(0., 0.035, abs(level));
    if (level > 0.0) {
      vFlake = 1.0;
      // Small eddies vary with the seed. Wrap the time on whole turns.
      vec3 angle = uDrift.w * vec3(1., 2., 1.) + 6.2831853 * aSeed.zyx;
      offset = uDrift.xyz + sin(angle) * vec3(0.53, 0.19, 0.42);
      fall = vec3(0.67 * uVel.x, -1.37, 0.67 * uVel.z) + cos(angle) * vec3(0.87, 0.62, 0.69);
    }
  }
  vec3 p = base + mod( aSeed.xyz * BOX + offset - base, BOX );
  float roof = texture2D( uCover, ( p.xz - uCoverRect.xy ) * uCoverRect.zw ).r;
  if ( p.y < roof ) return;
  // None falls inside the car the camera rides in (its sections: where, and which way ahead).
  for ( int i = 0; i < 3; i ++ ) {
    vec2 o = p.xz - uRoofs[ i ].xy;
    vec2 ahead = uRoofs[ i ].zw;
    if ( abs( dot( o, ahead ) ) < uHalf[ i ] && abs( o.x * ahead.y - o.y * ahead.x ) < 1.3 ) return;
  }
  // Trace the slanting drop back to the cloth above it, before its streak is stretched by camera motion.
  for (int i = 0; i < ${CANOPIES}; i++) {
    if (i >= uCanopyCount) break;
    vec3 d = p - uCanopy[i].xyz;
    if (d.y >= 0.0 || d.y < -2.5) continue;
    vec2 drift = d.xz - fall.xz * (d.y / fall.y);
    if (dot(drift, drift) < uCanopy[i].w) return;
  }
  for (int i = 0; i < ${HEADLIGHTS}; i++) {
    if (i >= uHeadCount) break;
    vLit += uHeadA[i].w * beamAt(beamFrame(p - uHeadA[i].xyz, uHeadB[i].xyz));
  }
  vec3 rel = fall - uCamVel;
  float speed = length( rel );
  vec3 dir = rel / max( speed, 0.001 );
  float len = clamp( speed * ( 0.045 + 0.03 * fract( aSeed.w * 13.7 ) ), 0.25, 3.0 );
  float radius = ${STREAK_WIDTH};
  if (vFlake > 0.0) {
    radius = 0.013 + 0.016 * fract(aSeed.w * 14.13 + aSeed.z * 9.41);
    len = radius * 2.65 + min(speed * 0.0065, 0.26);
  }
  vec3 q = p - dir * len * position.y;
  vec3 toCam = q - uCam;
  float d = length( toCam );
  vec3 side = cross( dir, toCam );
  side /= max( length( side ), 0.0001 );
  float widthJitter = mix( 0.72, 1.28, fract( aSeed.w * 19.31 + aSeed.x * 7.17 ) );
  float w = max( radius * widthJitter, d * uPx * 0.75 );
  q += side * position.x * w;
  float hd = length( p.xz - uCam.xz );
  float top = base.y + BOX.y;
  vAlpha = melt * ( radius / w )
    * ( 1.0 - smoothstep( 15.0, ${(RAIN_BOX.x / 2 - 0.5).toFixed(1)}, hd ) )
    * smoothstep( 0.6, 2.0, d )
    * smoothstep( 0.0, 3.0, p.y - base.y ) * smoothstep( 0.0, 3.0, top - p.y )
    * ( 1.0 + 0.35 * ( 1.0 - smoothstep( 5.0, 16.0, d ) ) )
    * ( 0.55 + 0.45 * uRain )
    * mix( 0.62, 1.24, fract( aSeed.x * 13.17 + aSeed.z * 5.91 ) );
  if (vFlake > 0.) vAlpha *= 1.22 * smoothstep(0.0, 0.65, p.y - roof);
  vec4 mvPosition = viewMatrix * vec4( q, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const RAIN_FS = /* glsl */ `
uniform vec3 uColor;
varying float vLit;
varying vec2 vUv;
varying float vAlpha;
varying float vFlake;
#include <fog_pars_fragment>
void main() {
  vec2 flake = vec2(vUv.x, 2.0 * vUv.y - 1.0);
  float a = vFlake > 0.0 ? vAlpha * (1.0 - smoothstep(0.04, 1.0, dot(flake, flake))) :
      vAlpha * ( 1.0 - abs( vUv.x ) ) * sin( 3.14159265 * vUv.y ) * 0.72;
#ifdef USE_FOG
  #ifdef FOG_EXP2
    a *= exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    a *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
  #endif
#endif
  if ( a < 0.002 ) discard;
  vec3 light = uColor + vec3(2.4, 2.15, 1.8) * min(vLit, 1.0);
  gl_FragColor = vec4( light * (1.0 + 0.42 * vFlake) + vFlake * vec3(0.044, 0.057, 0.073), min(a, 1.0) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** A float texture of the cover map (nearest filtered: a roof edge stays sharp to the cell). */
export function coverTexture(map: CoverMap): THREE.DataTexture {
  const t = new THREE.DataTexture(map.data, map.width, map.height, THREE.RedFormat, THREE.FloatType);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/** (minX, minZ, 1 / width in m, 1 / depth in m): world x/z to cover-map texture coordinates. */
export function coverRect(map: CoverMap): THREE.Vector4 {
  return new THREE.Vector4(map.minX, map.minZ, 1 / (map.width * map.cell), 1 / (map.height * map.cell));
}

/** Deterministic seeds in [0, 1): xyz the place in the box, w the rain intensity from which the drop is drawn. */
function seeds(n: number): Float32Array {
  const out = new Float32Array(n * 4);
  let s = 0x2545f491;
  for (let i = 0; i < out.length; i++) {
    // mulberry32
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    out[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return out;
}

export class Rain {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly cover: THREE.DataTexture;
  readonly coverRect: THREE.Vector4;
  private count = 0;
  private readonly lastCam = new THREE.Vector3();
  private hasLast = false;
  private readonly camVel = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();

  constructor(map: CoverMap, lights?: HeadlightUniforms) {
    this.cover = coverTexture(map);
    this.coverRect = coverRect(map);
    const geo = new THREE.InstancedBufferGeometry();
    // x across the streak (-1..1), y along it (0 at the drop, 1 at the end of its trail).
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 2, 1, 3]);
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds(RAIN_CAPACITY), 4));
    geo.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      vertexShader: RAIN_VS,
      fragmentShader: RAIN_FS,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uCam: { value: new THREE.Vector3() },
          uOffset: { value: new THREE.Vector3() },
          uVel: { value: new THREE.Vector3(0, -FALL, 0) },
          uCamVel: { value: new THREE.Vector3() },
          uRain: { value: 0 },
          uSnow: { value: 0 },
          uDrift: { value: new THREE.Vector4(0, 0, 0, 0) },
          uPx: { value: 0.001 },
          uCover: { value: null },
          uCoverRect: { value: new THREE.Vector4() },
          uRoofs: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
          uHalf: { value: [0, 0, 0] },
          uCanopyCount: { value: 0 },
          uCanopy: { value: new Float32Array(4 * CANOPIES) },
          uColor: { value: RAIN_COLOR.clone() },
        },
      ]),
      fog: true,
      transparent: true,
      depthWrite: false,
    });
    // merge() clones its values: the texture and rectangle are set after it, so they stay shared.
    Object.assign(material.uniforms, lights ?? {
      uHeadA: { value: new Float32Array(HEADLIGHTS * 4) },
      uHeadB: { value: new Float32Array(HEADLIGHTS * 4) },
      uHeadCount: { value: 0 },
    });
    material.uniforms.uCover!.value = this.cover;
    material.uniforms.uCoverRect!.value = this.coverRect;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.name = 'rain';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }

  /** Drops drawn at full rain (the tier's TierSpec.rainDrops, or SOFTWARE_RAIN_DROPS). */
  setCount(n: number): void {
    this.count = Math.max(0, Math.min(RAIN_CAPACITY, Math.floor(n)));
    this.mesh.geometry.instanceCount = this.count;
  }

  get capacity(): number {
    return this.count;
  }

  /** Streak instances drawn this frame: the tier's count while it rains, else 0. */
  get drops(): number {
    return this.mesh.visible ? this.count : 0;
  }

  get uniforms(): Record<string, THREE.IUniform> {
    return this.mesh.material.uniforms;
  }

  /** The crown sits along the second column of each walker's grip. A disc through the ribs
   * approximates the open cloth. Its radius follows the same per-instance morph as the fabric. */
  shelterWalkers(umbrellas: THREE.InstancedMesh): void {
    const u = this.uniforms;
    const a = u.uCanopy!.value as Float32Array;
    const cam = u.uCam!.value as THREE.Vector3;
    const m = umbrellas.instanceMatrix.array;
    const shape = umbrellas.geometry.getAttribute('instanceShape');
    let n = 0;
    for (let i = 0; i < umbrellas.count && n < CANOPIES; i++) {
      const j = i * 16;
      const x = m[j + 12]! + 0.8 * m[j + 4]!;
      const z = m[j + 14]! + 0.8 * m[j + 6]!;
      if ((x - cam.x) ** 2 + (z - cam.z) ** 2 > (RAIN_BOX.x / 2) ** 2) continue;
      const open = shape.getX(i);
      if (open < 0.1) continue;
      a[n * 4] = x;
      a[n * 4 + 1] = m[j + 13]! + 0.8 * m[j + 5]!;
      a[n * 4 + 2] = z;
      a[n * 4 + 3] = (0.54 * open) ** 2;
      n++;
    }
    u.uCanopyCount!.value = n;
  }

  /** The sections of the streetcar the camera is inside of; none: it is outside. */
  shelter(cars: ReadonlyArray<{ pos: { x: number; z: number }; heading: number; halfL: number }>): void {
    const u = this.mesh.material.uniforms;
    const [roofs, half] = [u.uRoofs!.value as THREE.Vector4[], u.uHalf!.value as number[]];
    for (let i = 0; i < 3; i++) {
      const c = cars[i];
      // (0.4 m more at each end, for the bellows.)
      half[i] = c ? c.halfL + 0.4 : 0;
      if (c) roofs[i]!.set(c.pos.x, c.pos.z, Math.sin(c.heading), Math.cos(c.heading));
    }
  }

  /**
   * One frame: `rain` 0..1, `wind` in m/s, `light` the scene's light level (Environment.smokeLight) and `pixelAngle`
   * 2 tan(fov / 2) / drawing-buffer height, a pixel's width 1 m away.
   */
  update(dt: number, camera: THREE.Vector3, rain: number, wind: { x: number; z: number }, light: THREE.Color, pixelAngle: number, snow = 0): void {
    const u = this.mesh.material.uniforms;
    if (dt > 0) {
      if (this.hasLast && camera.distanceTo(this.lastCam) < MAX_CAM_SPEED * dt + 0.5) {
        this.target.subVectors(camera, this.lastCam).divideScalar(dt);
        if (this.target.length() > MAX_CAM_SPEED) this.target.setLength(MAX_CAM_SPEED);
      } else {
        this.target.set(0, 0, 0);
        this.camVel.set(0, 0, 0);
      }
      this.camVel.lerp(this.target, 1 - Math.exp(-dt * 10));
    }
    this.lastCam.copy(camera);
    this.hasLast = true;
    const vel = u.uVel!.value as THREE.Vector3;
    vel.set(wind.x * WIND_SLANT, -FALL, wind.z * WIND_SLANT);
    // Integrated here in double precision and wrapped to the box, so the drops never lose float precision and a change
    // of wind bends them rather than jumping.
    const o = this.offset;
    o.x = wrap(o.x + vel.x * dt, RAIN_BOX.x);
    o.y = wrap(o.y + vel.y * dt, RAIN_BOX.y);
    o.z = wrap(o.z + vel.z * dt, RAIN_BOX.z);
    (u.uOffset!.value as THREE.Vector3).copy(o);
    (u.uCam!.value as THREE.Vector3).copy(camera);
    (u.uCamVel!.value as THREE.Vector3).copy(this.camVel);
    const r = Math.max(0, Math.min(1, rain));
    u.uRain!.value = r;
    u.uSnow!.value = snow;
    if (snow > 0 && dt > 0) {
      const drift = u.uDrift!.value as THREE.Vector4;
      drift.x = wrap(drift.x + 0.67 * vel.x * dt, RAIN_BOX.x);
      drift.y = wrap(drift.y - 1.37 * dt, RAIN_BOX.y);
      drift.z = wrap(drift.z + 0.67 * vel.z * dt, RAIN_BOX.z);
      drift.w = wrap(drift.w + 1.64 * dt, Math.PI * 2);
    }
    u.uPx!.value = pixelAngle;
    (u.uColor!.value as THREE.Color).copy(RAIN_COLOR).multiply(light);
    this.mesh.visible = r > 0.002 && this.count > 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.cover.dispose();
  }
}

function wrap(v: number, m: number): number {
  const r = v % m;
  return r < 0 ? r + m : r;
}

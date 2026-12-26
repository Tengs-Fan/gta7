// Rain collects in the seams of East Elm's striped awnings and at the two corners of the
// marquee. One instance follows a bead from the hem to its own splash on the pavement.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import type { ElmFront } from '../../world/eastElm';
import { toWorld } from '../../world/frame';
import type { Overhangs } from '../overhangs';
import type { Rain } from '../rain';

const RANGE = 21;
const vertexShader = /* glsl */ `
attribute vec3 aLip;
attribute vec4 aPulse; // initial phase, period, size, threshold
attribute vec3 aLamp;
uniform vec3 uColor;
uniform vec3 uVel;
uniform float uPx;
uniform float uRain;
uniform float uTime;
varying vec2 vLocal;
varying vec4 vLight;
varying float vRing;
void main() {
  gl_Position = vec4(2., 2., 2., 1.);
  vLocal = position.xy;
  vLight = vec4(0.);
  vRing = 0.;
  float dist = length(cameraPosition - aLip);
  if (dist > ${RANGE}.0 || uRain < aPulse.w) return;
  float floorY = ${(CURB_H + 0.008).toFixed(3)};
  float height = aLip.y - floorY;
  float flight = sqrt(height / 4.905);
  float cycle = uTime / aPulse.y + aPulse.x;
  float t = fract(cycle) * aPulse.y;
  float after = t - flight;
  float kind = position.z;
  if (kind == 0. ? after >= 0. : after < 0.) return;
  float opacity = (1. - smoothstep(10., ${RANGE}.0, dist)) * smoothstep(aPulse.w, aPulse.w + 0.12, uRain);
  float size = aPulse.z;
  float seed = 6.283 * fract(floor(cycle) * 0.618 + aPulse.x);
  vec2 flick = vec2(cos(seed), sin(seed));
  vec2 drift = 0.022 * uVel.xz + 0.032 * flick;
  vec3 p = aLip;
  vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x);
  float px = uPx * dist;
  if (kind == 0.) {
    // A bead hangs from the hem, then accelerates. Its short tail follows the same arc.
    float w = max(0.010 * size, px);
    float past = max(0., t - (1. + position.y) * 0.013);
    p.xz += drift * (past * past);
    p.y -= 4.905 * past * past + 0.004 - position.y * 0.012;
    p += right * (position.x * w);
    opacity *= 0.010 * size / w;
  } else {
    p.xz += drift * (flight * flight);
    p.y = floorY;
    if (kind == 1.) {
      if (after >= 0.44) return;
      float radius = 0.026 + (0.75 - 0.72 * after) * after * size;
      p.xz += radius * position.xy;
      vRing = 1.;
      opacity *= 0.38 * (1. - smoothstep(0., 0.44, after));
    } else {
      // Two flecks kick out in opposite directions on impact.
      float v = (kind == 2. ? 1.24 : 0.86) * size;
      float rise = after * (v - 4.905 * after);
      if (rise <= 0.) return;
      p.xz += flick * (kind == 2. ? -0.91 : 0.8) * after;
      p += right * (0.009 * position.x * size);
      p.y += rise + 0.014 * position.y;
      opacity *= 0.76;
    }
  }
  vLight = vec4(uColor + aLamp * (1. - min(uColor.g, 1.)), opacity);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;

const fragmentShader = /* glsl */ `
varying vec2 vLocal;
varying vec4 vLight;
varying float vRing;
void main() {
  float d = length(vLocal);
  float a = 1. - smoothstep(0., 1., d);
  if (vRing > 0.5) {
    float w = max(fwidth(d), 0.066);
    a = (1. - smoothstep(0., w, abs(d - 0.8))) * 0.066 / w;
  }
  gl_FragColor = vec4(vLight.rgb, a * vLight.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class ElmRunoff {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly near = new THREE.Box3();
  private readonly clock = { value: 0 };

  constructor(fronts: Iterable<ElmFront>, roofs: Overhangs, rain: Rain) {
    const g = new THREE.InstancedBufferGeometry();
    const quad: number[] = [], indices: number[] = [];
    for (let part = 0; part < 4; part++) {
      const i = part * 4;
      quad.push(-1, -1, part, 1, -1, part, -1, 1, part, 1, 1, part);
      indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(quad, 3));
    g.setIndex(indices);

    const shops = new Map([...fronts].map(f => [f.frame, f]));
    const rng = new Rng(0x5ea7);
    const lips: number[] = [], pulses: number[] = [], lamps: number[] = [];
    for (const roof of roofs) {
      const f = shops.get(roof.frame);
      if (!f) continue;
      const club = f.blade === 'CLUB';
      for (const seam of club ? [0, 15] : [0, 3, 7, 11, 15]) {
        const at = roof.minX + 0.06 + (roof.maxX - roof.minX - 0.12) * seam / 15;
        const phase = rng.next();
        const period = rng.range(1.38, 2.52);
        for (let j = 0; j < 3; j++) {
          const p = toWorld(f.frame, at + rng.range(-0.041, 0.041), roof.maxZ + 0.012);
          lips.push(p.x, roof.y0, p.z);
          pulses.push(phase + (j === 1 ? 0.12 : j * 0.26) / period, period, rng.range(0.71, 1.24), 0.10 + 0.27 * j + rng.next() * 0.2);
          if (club) lamps.push(0.94, 0.33, 0.47);
          else lamps.push(0.86, 0.69, 0.41);
        }
      }
    }
    g.setAttribute('aLip', new THREE.InstancedBufferAttribute(new Float32Array(lips), 3));
    g.setAttribute('aPulse', new THREE.InstancedBufferAttribute(new Float32Array(pulses), 4));
    g.setAttribute('aLamp', new THREE.InstancedBufferAttribute(new Float32Array(lamps), 3));
    g.instanceCount = lips.length / 3;
    this.near.setFromArray(lips);
    this.near.min.y = CURB_H;
    this.near.expandByScalar(0.6);
    g.boundingSphere = this.near.getBoundingSphere(new THREE.Sphere());
    this.near.expandByScalar(RANGE);
    const u = rain.uniforms;
    const mat = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uColor: u.uColor!, uVel: u.uVel!, uPx: u.uPx!, uRain: u.uRain!, uTime: this.clock },
    });
    mat.forceSinglePass = true;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'elm-runoff';
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    rain.mesh.add(this.mesh);
  }

  update(time: number, eye: THREE.Vector3, rain: number): void {
    this.clock.value = time;
    this.mesh.visible = rain > 0.1 && this.near.containsPoint(eye);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

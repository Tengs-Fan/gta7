// The lodge's fire stays inside the firebox. Three ribbons run between the logs and
// a fourth spreads light across the flags. All four sample the weather's noise tile.
import * as THREE from 'three';
import type { V3 } from '../../core/math';
import { LODGE } from '../../world/country/kestrelRoute';
import type { Effects } from '../effects';
import { GeoBuilder } from '../geo';
import type { CountryView } from './index';
import { COUNTER_STEAM } from './kestrelCounter';
import { face } from './parts';

const VS = /* glsl */ `
attribute float aSeed;
varying float vLayer;
varying vec2 vUv;
void main() {
  vLayer = aSeed;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;

const FS = /* glsl */ `
uniform float uTime;
uniform sampler2D uNoise;
varying vec2 vUv;
varying float vLayer;
void main() {
  float t = uTime;
  vec2 p = vUv;
  vec3 light;
  if (vLayer < 0.) {
    vec2 q = p * 2. - 1.;
    float r = dot(q,q);
    float k = max(0., 1.-r);
    light = vec3(1., 0.26, 0.012) * k*k * (0.18 + 0.034 * sin(t * 9.7) * sin(t * 21.));
  } else {
    // Faster, narrower eddies break up the top of the broad tongues.
    vec2 a = vec2(p.x*0.24, p.y*0.143 - t*0.068) + vLayer * 0.36;
    float drift = texture2D(uNoise, a).r;
    a.x += (drift-0.5)*(0.024 + p.y*0.059);
    float tongues = texture2D(uNoise, a*vec2(3.24,1.57) - t*0.018).r;
    float edge = texture2D(uNoise, a*vec2(8.6,4.3) + vec2(0.,t*0.13)).r;
    float base = smoothstep(0.,0.13,p.y) * smoothstep(0.,0.15,0.5-abs(p.x-0.5));
    float arc = 0.38 - 1.1*(p.x-0.5)*(p.x-0.5);
    float heat = arc - p.y + 0.58*(drift-0.5) + 0.53*(tongues-0.5) + 0.21*(edge-0.5);
    vec3 tone = mix(vec3(1.,0.052,0.002), vec3(1.,0.48,0.029), smoothstep(0.01,0.25,heat));
    tone = mix(tone, vec3(1.,0.88,0.44), smoothstep(0.27,0.51,heat));
    light = tone * base * (smoothstep(-0.048,0.035,heat)*1.7 + 4.4*max(0.,heat));
  }
  gl_FragColor = vec4(light,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class LodgeFire {
  private readonly mat: THREE.ShaderMaterial;
  private borrowed = false;

  constructor(view: CountryView) {
    const g = new GeoBuilder(false, true);
    for (let i=0; i<3; i++) {
      const z = -7.16 + i * 0.335;
      const h = [2.4, 2.0, 1.52][i]!;
      g.seed = i;
      face(g, [-1.16,0.48,z], [1.16,0.48,z], [1.09,h,z-0.125], [-1.09,h,z-0.125], [0,0,1], [1,1,1]);
    }
    g.seed = -1;
    face(g, [-2.94,0.036,-3.11], [2.94,0.036,-3.11], [2.94,0.036,-9.06], [-2.94,0.036,-9.06], [0,1,0], [1,1,1]);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uNoise: view.city.wet.uniforms.uPuddleTex },
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: VS, fragmentShader: FS,
    });
    const { x,y,z } = LODGE;
    view.add(g.build().translate(x,y,z), this.mat, { name: 'kestrel-fire', receive: false, split: false });
  }

  sync(fx: Effects, dt: number, cam: V3, time: number, taken: boolean): void {
    const { x,y,z } = LODGE;
    const d = Math.hypot(cam.x - x, cam.y - y, cam.z - z);
    this.mat.visible = d < 129;
    if (this.mat.visible) this.mat.uniforms.uTime!.value = time;
    if (d < 245) {
      for (const side of [-1,1]) fx.vapour(x+side*0.34, y+13.04, z-7, dt, true);
      if (d < 15) for (const p of COUNTER_STEAM) fx.vapour(x+p[0], y+p[1], z+p[2], dt, false);
    }
    // The shared flash lamp belongs to explosions and thrown fire first.
    if (!taken && d < 32) {
      const k = 16 + 2.6*Math.sin(time*12.4) + 1.7*Math.sin(time*19);
      this.borrowed = fx.fireLight(x, y+1.15, z-5.91, k);
    } else if (this.borrowed) {
      if (!taken) fx.fireLight(0,0,0,0);
      this.borrowed = false;
    }
  }
}

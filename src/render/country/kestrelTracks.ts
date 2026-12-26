// The two animated soles stamp separate treads. A small grid bends each mark over
// the actual terrain triangles, including prints astride the ridge of a trail.
import * as THREE from 'three';
import type { Character } from '../../sim/entities';
import { CROWN_BOX, crownGround } from '../../world/country/crown';
import { KESTREL_BOX, kestrelGround } from '../../world/country/kestrel';
import { BootContacts, underfoot } from '../../world/country/kestrelBoots';
import { rectContains } from '../../world/layout';
import type { AvatarCrowd } from '../avatars';

const COUNT = 112;
const LIFETIME = 50;
const W = 3, H = 5;
const POINTS = W * H;
const INDICES = (W - 1) * (H - 1) * 6;

const VERTEX = /* glsl */ `
uniform float uClock;
attribute float aPlanted;
varying vec2 vSole;
varying float vStrength;
void main() {
  vec3 delta = cameraPosition - position;
  float age = uClock - aPlanted;
  vStrength = (1. - smoothstep(${LIFETIME * 0.53}, ${LIFETIME.toFixed(1)}, age))
            * (1. - smoothstep(256., 1024., dot(delta, delta)));
  vSole = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vSole;
varying float vStrength;
void main() {
  vec2 p = vSole;
  // Round toe, narrower heel and the notch under the inner arch.
  float arch = 1. - smoothstep(0.03, 0.34, abs(p.y + 0.18));
  float toe = smoothstep(-0.36, 0.29, p.y);
  vec2 q = abs(vec2((p.x + 0.10 * arch - 0.055 * toe) / (0.45 - 0.10 * arch + 0.102 * toe), p.y * 1.30));
  float d = pow(dot(q * q, q), 1. / 3.);
  float aa = clamp(fwidth(d), 0.025, 0.31);
  float mark = 1. - smoothstep(0.93 - aa, 1.04 + aa, d);
  float rim = smoothstep(0.85 - aa, 1.02, d) * (1. - smoothstep(1.04, 1.21 + aa, d));
  // Angled tread blocks around the edge and a herringbone pattern down the middle.
  float blocks = step(0.66, q.x);
  float ridge = abs(fract(6.5 * p.y + mix(-0.66 * q.x, 0.32 * q.x, blocks)) - 0.5);
  float lug = smoothstep(0.14, 0.30, ridge) * (1. - smoothstep(0.05, 0.23, aa));
  float bite = mark * (0.29 + 0.20 * lug + 0.11 * d - 0.19 * arch);
  vec3 tint = vec3(1.) - vStrength * (vec3(1., 0.86, 0.65) * bite - rim * (0.07 - 0.25 * p.y));
  gl_FragColor = vec4(tint, 1.);
  #include <colorspace_fragment>
}
`;

export class KestrelTracks {
  private readonly contacts = new BootContacts();
  private readonly feet = new THREE.Vector4();
  private readonly clock = { value: 0 };
  private readonly position = new THREE.BufferAttribute(new Float32Array(COUNT * POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly planted = new THREE.BufferAttribute(new Float32Array(COUNT * POINTS), 1).setUsage(THREE.DynamicDrawUsage);
  private readonly uv = new THREE.BufferAttribute(new Float32Array(COUNT * POINTS * 2), 2).setUsage(THREE.DynamicDrawUsage);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private count = 0;
  private next = 0;
  private last = 0;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.position);
    geo.setAttribute('aPlanted', this.planted);
    geo.setAttribute('uv', this.uv);
    const index: number[] = [];
    for (let i = 0; i < COUNT; i++) for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) {
      const k = (i * H + y) * W + x;
      index.push(k - W - 1, k - 1, k - W, k - W, k - 1, k);
    }
    geo.setIndex(index);
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uClock: this.clock },
      vertexShader: VERTEX, fragmentShader: FRAGMENT,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      transparent: true, depthWrite: false, toneMapped: false, premultipliedAlpha: true, blending: THREE.MultiplyBlending,
    }));
    this.mesh.name = 'kestrel-bootprints';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  reset(): void {
    this.mesh.visible = false;
    this.mesh.geometry.setDrawRange(0, 0);
    this.clock.value = this.last = this.next = this.count = 0;
    this.contacts.update(1, undefined, false, 0, 0);
  }

  private stamp(x: number, z: number, yaw: number, side: number): void {
    const ground = rectContains(CROWN_BOX, x, z) ? crownGround : kestrelGround;
    const y = ground(x, z);
    if (underfoot(x, y, z) !== 'snow') return;
    const sin = Math.sin(yaw + side * 0.076), cos = Math.cos(yaw + side * 0.076);
    const first = this.next * POINTS;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = first + j * W + i;
      const u = 2 * i / (W - 1) - 1, v = 2 * j / (H - 1) - 1;
      const right = u * 0.116, forward = v * 0.208 + 0.037;
      const px = x + right * cos + forward * sin, pz = z - right * sin + forward * cos;
      this.position.setXYZ(k, px, ground(px, pz) + 0.007, pz);
      this.uv.setXY(k, -u * side, v);
      this.planted.setX(k, this.clock.value);
    }
    for (const a of [this.position, this.planted, this.uv]) {
      a.addUpdateRange(first * a.itemSize, POINTS * a.itemSize);
      a.needsUpdate = true;
    }
    this.count = Math.min(this.count + 1, COUNT);
    this.next = (this.next + 1) % COUNT;
    this.last = this.clock.value;
    this.mesh.geometry.setDrawRange(0, this.count * INDICES);
  }

  sync(dt: number, camera: THREE.Vector3, player: Character, avatars: Pick<AvatarCrowd, 'feetOf' | 'stridePhaseOf'>, snowfall: number, lookout: boolean): void {
    const { x, y, z } = player.pos;
    this.clock.value += dt * (1 + 1.9 * snowfall);
    if (this.count && this.clock.value - this.last > LIFETIME) this.reset();
    const here = y >= 120 && (rectContains(KESTREL_BOX, x, z) || rectContains(CROWN_BOX, x, z));
    const walking = here && !lookout && player.state === 'normal';
    const hit = this.contacts.update(dt, walking ? avatars.stridePhaseOf(player) : undefined, player.onGround, player.speed, player.vel.y);
    if (hit && avatars.feetOf(player, this.feet)) {
      if (hit !== 'right') this.stamp(this.feet.x, this.feet.y, player.heading, 1);
      if (hit !== 'left') this.stamp(this.feet.z, this.feet.w, player.heading, -1);
    }
    this.mesh.visible = this.count > 0 && camera.y > 89 &&
      (rectContains(KESTREL_BOX, camera.x, camera.z) || rectContains(CROWN_BOX, camera.x, camera.z));
  }
}

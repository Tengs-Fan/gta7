import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import type { Character } from '../../sim/entities';
import type { WeatherState } from '../../sim/weather';
import { coverAt, type CoverMap } from '../rainCover';
import { hash, type Act, type Body } from './body';
import type { Load } from './carry';
import { gripAt, HAND } from './hands';
import { ARMS } from './rig';

const CLOTH = [0x1d3253, 0xbf3632, 0xffad2d, 0x238c85, 0x282938, 0x982951, 0x4776b1, 0x263845];
const GRIP = gripAt(1, new THREE.Vector3(), new THREE.Vector3(0.19, 0, 1), new THREE.Vector3(0, 1, 0), HAND.grip);

export function canopyColour(id: number): number {
  return CLOTH[Math.floor(hash(id, 106) * CLOTH.length)];
}

/** Stagger the moment people open up in a shower. The same walker always has the same umbrella. */
export function inTheRain(c: Character, act: Act, rain: number, roof?: CoverMap): boolean {
  return rain > 0.12 + hash(c.id, 105) * 0.5 && hash(c.id, 104) < 0.56 &&
    !c.appearance.wear && (c.act === 'none' || c.act === 'wait') &&
    act.mode === 'move' && !c.shopAct && c.speed < 3 &&
    (!roof || coverAt(roof, c.pos.x, c.pos.z) < c.pos.y + 1);
}

/** Raise one canopy when walkers meet, or walk side by side. The taller one lifts first,
 * starting a step before the hems meet. The order stays the same while stepping off a kerb. */
export function roomAbove(c: Character, people: readonly Character[], loads: WeakMap<Character, Load>): number {
  let up = 0;
  for (const other of people) {
    if (other.height > c.height || (other.height === c.height && other.id >= c.id)) continue;
    const d2 = (c.pos.x - other.pos.x) ** 2 + (c.pos.z - other.pos.z) ** 2;
    if (d2 >= 1.85 ** 2 || Math.abs(c.pos.y - other.pos.y) > 0.6) continue;
    const load = loads.get(other);
    if (!load?.canopy || load.canopy <= 0.55 || other.state !== 'normal' || other.removed) continue;
    // Shoulder height, plus any lift the other person is giving a third walker.
    const above = other.pos.y - c.pos.y + 0.78 * (other.height - c.height) + (load.raised ?? 0);
    up = Math.max(up, (above + 0.31) * smoothstep(1.85, 1.27, Math.sqrt(d2)));
  }
  return Math.min(0.51, up);
}

const shaft = new THREE.Vector3(), left = new THREE.Vector3(), forward = new THREE.Vector3();
const grip = new THREE.Vector3(), pole = new THREE.Vector3();

/** Raise the folded canopy in front of the face. Once the ribs have cleared the head, draw the grip
 * back towards the shoulder and cant the crown into the wind. The elbow hangs below the grip. */
export function holdUmbrella(b: Body, a: Act, id: number, time: number, phase: number, wind: WeatherState['wind'], out: THREE.Matrix4, raised = 0): number {
  const lift = Math.sin(Math.PI * phase);
  const k = smoothstep(0.2, 0.92, phase);
  const step = Math.sin(time * 2.6 + id);
  const sn = Math.sin(a.yaw), cs = Math.cos(a.yaw);
  const reach = 0.32 + lift * 0.125 - k * 0.052;
  const across = -0.012 * k - (1 - phase) * 0.1;
  grip.copy(b.p[ARMS[1]]!);
  grip.x += (reach * sn + across * cs) * b.k;
  grip.z += (reach * cs - across * sn) * b.k;
  grip.y += k * raised + (-0.107 + lift * 0.15 - 0.26 * (1 - phase) ** 3 + 0.009 * step) * b.k;

  const pitch = 0.48 * (1 - k) - 0.125 * k;
  const bank = (0.053 + 0.02 * step) * k;
  shaft.set(pitch * sn + bank * cs - wind.x * 0.009, 1, pitch * cs - bank * sn - wind.z * 0.009).normalize();
  forward.set(sn, 0, cs);
  left.crossVectors(shaft, forward).normalize();
  forward.crossVectors(left, shaft);
  out.makeBasis(left, shaft, forward).setPosition(grip);
  pole.set(-0.52 * cs - 0.3 * sn, -1, 0.52 * sn - 0.3 * cs);
  b.hold(1, out, GRIP, pole, smoothstep(0, 0.14, phase));
  b.carried(1, GRIP, out);
  return k;
}

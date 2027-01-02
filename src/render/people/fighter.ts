// A man in a gunfight as drawn, on top of his motion: with his back to a wall in cover, looking along it; a roll, which
// turns his whole tucked body over once; and how a round takes him by where it hit (the trunk bends from the blow itself,
// body.ts). The simulation has it all (Character.cover, rollTimer, limp): nothing here changes what can be hit.

import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { LEAN_OFF } from '../../sim/cover';
import type { Character } from '../../sim/entities';
import { ROLL_TIME } from '../../sim/playerCover';
import type { Act, Body } from './body';

const axis = new THREE.Vector3();
const turn = new THREE.Quaternion();
const pivot = new THREE.Vector3();
const at = new THREE.Vector3();
const over = new THREE.Matrix4();

/** How high (m, at unit height) the middle of a man rolled up is, about which he turns over, and how near the ground his back comes. */
const TUCKED = 0.52;
const SKIN = 0.09;
/** Limping he dips this far into every other step. */
const LIMP_DIP = 0.3;

/** What of his act comes from being in cover, rolling or limping. */
export function fightingAct(c: Character, a: Act, aim: boolean): void {
  if (c.rollTimer > 0) {
    a.mode = 'crouch';
    a.quick = true;
    a.grounded = true;
    return;
  }
  a.quick = false;
  if (c.limp > 0 && c.speed > 0.4 && a.mode === 'move') a.crouch = Math.max(a.crouch, LIMP_DIP * Math.max(0, Math.sin(c.animPhase)));
  if (c.cover === 2 && !aim && a.mode === 'move') {
    a.back = 1;
    a.wall = LEAN_OFF;
  }
}

/** In cover he looks to the side he means to lean out on. */
export function coverLook(c: Character, a: Act, aim: boolean): void {
  if (c.cover !== 2 || aim || !c.coverSide) return;
  const yaw = c.coverYaw + c.coverSide * 1.25;
  a.look.set(Math.sin(yaw), -0.02, Math.cos(yaw)).normalize();
  a.gaze = 1;
}

/** How far through his roll he is, as an angle about his shoulders. */
function rolled(c: Character): number {
  const u = 1 - c.rollTimer / ROLL_TIME;
  return Math.PI * 2 * smoothstep(0.08, 0.94, u);
}

const wasP = Array.from({ length: 64 }, () => new THREE.Vector3());
const wasQ = Array.from({ length: 64 }, () => new THREE.Quaternion());

/** How the posed body `b` of someone who rolls is turned over, head first the way he goes, close to the ground: into `out`. */
export function rolling(c: Character, b: Body, out: THREE.Matrix4): THREE.Matrix4 {
  const angle = rolled(c);
  axis.set(Math.cos(c.rollYaw), 0, -Math.sin(c.rollYaw));
  turn.setFromAxisAngle(axis, angle);
  pivot.set(c.pos.x, c.pos.y + TUCKED * c.appearance.height, c.pos.z);
  let low = Infinity;
  let stood = Infinity;
  for (const p of b.p) {
    stood = Math.min(stood, p.y);
    low = Math.min(low, at.subVectors(p, pivot).applyQuaternion(turn).y + pivot.y);
  }
  // On the ground all the way round: on his feet as far up as they were, over his back and shoulders by what flesh there is.
  const back = Math.sin(angle / 2) ** 6;
  const lift = THREE.MathUtils.lerp(stood, c.pos.y + SKIN, back) - low;
  out.makeRotationFromQuaternion(turn);
  at.copy(pivot).negate().applyQuaternion(turn).add(pivot);
  return out.setPosition(at.x, at.y + lift, at.z);
}

/** Turns the posed body of someone who rolls over (`rolling`); `done` puts it back as it was for the next frame's motion. */
export function tumble(c: Character, b: Body): (() => void) | null {
  if (c.rollTimer <= 0 || c.state !== 'normal') return null;
  rolling(c, b, over);
  const n = b.p.length;
  for (let i = 0; i < n; i++) {
    wasP[i]!.copy(b.p[i]!);
    wasQ[i]!.copy(b.q[i]!);
    b.p[i]!.applyMatrix4(over);
    b.q[i]!.premultiply(turn);
  }
  return () => {
    for (let i = 0; i < n; i++) {
      b.p[i]!.copy(wasP[i]!);
      b.q[i]!.copy(wasQ[i]!);
    }
  };
}

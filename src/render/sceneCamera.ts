// The camera of a story scene (sim/missions/people.ts): two people face to face, seen wide from the side, over the
// player's shoulder, close on whoever he is talking to, and near from the side on what they hand him, each shot creeping in a little. Every shot stays on one side
// of the line between them, the side with the more room, so nobody swaps places over a cut.
import * as THREE from 'three';
import type { Character } from '../sim/entities';
import type { Scene } from '../sim/missions/people';
import { blocksCamera, makeRayHit } from '../world/colliders';
import type { StaticWorld } from '../world/staticWorld';

export interface SceneView {
  readonly eye: THREE.Vector3;
  readonly at: THREE.Vector3;
  fov: number;
}

/** Vertical fields of view (degrees): longer lenses than the game's own, as faces want. */
const FOV = { wide: 40, over: 30, close: 24, hand: 34 } as const;
/** How far (m) the camera creeps in over a second, and at most. */
const CREEP = 0.035;
const CREEP_MAX = 0.2;
/** It keeps this far (m) off a wall. */
const SKIN = 0.3;

const hit = makeRayHit();
const from = new THREE.Vector3();
const way = new THREE.Vector3();
const mid = new THREE.Vector3();

/** How far the camera can be from (x, y, z) towards `eye` before a wall. */
function room(world: StaticWorld, x: number, y: number, z: number, eye: THREE.Vector3): number {
  way.set(eye.x - x, eye.y - y, eye.z - z);
  const len = way.length();
  way.divideScalar(len || 1);
  return world.grid.raycast(x, y, z, way.x, way.y, way.z, len + SKIN, hit, blocksCamera) ? Math.max(0.3, hit.t - SKIN) : len;
}

/** Where the scene's shot is taken from at sim time `time`, into `out`; `still` for no creep (reduced motion). */
export function sceneView(world: StaticWorld, scene: Scene, player: Character, time: number, still: boolean, out: SceneView): SceneView {
  const c = scene.contact;
  const head = (q: Character) => q.pos.y + 1.6 * q.appearance.height;
  const dx = c.pos.x - player.pos.x;
  const dz = c.pos.z - player.pos.z;
  const d = Math.hypot(dx, dz) || 1;
  const [fx, fz] = [dx / d, dz / d];
  mid.set((c.pos.x + player.pos.x) / 2, (head(c) + head(player)) / 2, (c.pos.z + player.pos.z) / 2);
  const { car } = scene;
  // The side of the line between them: away from the car, which is to be in the picture, else the one with more room.
  const wide = (side: number) => out.eye.set(mid.x + (fz * 3.5 * side) - fx * 1.7, mid.y - 0.12, mid.z - (fx * 3.5 * side) - fz * 1.7);
  let side = 1;
  if (car && !car.removed) side = (car.pos.x - mid.x) * fz - (car.pos.z - mid.z) * fx > 0 ? -1 : 1;
  const got = room(world, mid.x, mid.y, mid.z, wide(side));
  if (got < 2.4 && room(world, mid.x, mid.y, mid.z, wide(-side)) > got) side = -side;
  if (scene.shot === 'wide') {
    wide(side);
    out.at.copy(mid);
    out.at.y -= 0.28;
    if (car && !car.removed) out.at.lerp(from.set(car.pos.x, out.at.y, car.pos.z), 0.16);
    from.copy(mid);
  } else if (scene.shot === 'over') {
    out.eye.set(player.pos.x - fx * 0.95 + fz * 0.5 * side, head(player) + 0.12, player.pos.z - fz * 0.95 - fx * 0.5 * side);
    out.at.set(c.pos.x - fz * 0.12 * side, head(c) - 0.12, c.pos.z + fx * 0.12 * side);
    from.set(player.pos.x + fz * 0.45 * side, head(player), player.pos.z - fx * 0.45 * side);
  } else if (scene.shot === 'hand') {
    out.eye.set(mid.x + fz * 2.1 * side - fx * 0.75, mid.y - 0.05, mid.z - fx * 2.1 * side - fz * 0.75);
    out.at.set(mid.x + fx * 0.1, mid.y - 0.26, mid.z + fz * 0.1);
    from.copy(mid);
  } else {
    out.eye.set(c.pos.x - fx * 1.3 + fz * 0.62 * side, head(c) - 0.02, c.pos.z - fz * 1.3 - fx * 0.62 * side);
    out.at.set(c.pos.x, head(c) - 0.05, c.pos.z);
    from.copy(out.at);
  }
  out.fov = FOV[scene.shot];
  const len = from.distanceTo(out.eye);
  const free = room(world, from.x, from.y, from.z, out.eye);
  if (free < len) out.eye.lerpVectors(from, out.eye, free / len);
  if (!still) {
    way.copy(out.at).sub(out.eye).normalize();
    out.eye.addScaledVector(way, Math.min(CREEP_MAX, (time - scene.shotAt) * CREEP));
  }
  return out;
}

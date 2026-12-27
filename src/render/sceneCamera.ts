// The camera of a story scene (sim/missions/people.ts): two people face to face, seen wide from the side, over the
// player's shoulder, close on whoever he is talking to, and near from the side on what they hand him, each shot creeping in a little. Every shot stays on one side
// of the line between them, the side with the more room, so nobody swaps places over a cut.
import * as THREE from 'three';
import { smoothstep } from '../core/math';
import type { Character, Vehicle } from '../sim/entities';
import type { Opening } from '../sim/missions/opening';
import type { SceneFraming } from '../sim/missions/people';
import { blocksCamera, makeRayHit } from '../world/colliders';
import type { StaticWorld } from '../world/staticWorld';

export interface SceneView {
  readonly eye: THREE.Vector3;
  readonly at: THREE.Vector3;
  fov: number;
}

/** Vertical fields of view (degrees): longer lenses than the game's own, as faces want. */
const FOV = { wide: 40, over: 30, close: 24, hand: 34, guest: 34, long: 15, page: 13, truck: 40 } as const;
/** What lies on her palm is looked at from as near, by how high it is (m) and how wide it is to be seen (degrees). */
const PRESENTS: Readonly<Record<string, { up: number; fov: number }>> = { cake: { up: 1.24, fov: 17 }, keys: { up: 1.2, fov: 9 } };
/** The car under the sheet: from this far (m) before its nose, so far to the side they stand on, and this high. */
const TRUCK = { ahead: 3.3, across: 2.7, up: 1.5 } as const;
/** How far (m) the camera creeps in over a second, and at most. */
const CREEP = 0.035;
const CREEP_MAX = 0.2;
/** Two he watches have met when they are this near (m), and are then seen from so far beside them. */
const MET = 1.8;
const HANDS_OFF = 3.4;
/** With him in his car: this far (m) out from its flank, or, where another stands in the way there, from over his own bonnet. */
const FLANK = 1.1;
const OVER = { ahead: 2.3, across: 1.6, up: 1.45 } as const;
/** Which way along the flank each scene is seen from (1 or -1; 0 from over the bonnet), settled as it begins. */
const windows = new WeakMap<SceneFraming, number>();
/** Where the leaf is held (m): out before whoever holds it, to the right of them, and how high. */
const LEAF_AT = { out: 0.45, right: 0.09, up: 1.12 } as const;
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

/** Whether a car or a bus, other than `own`, stands in the way from `mid` to `eye`. */
function carBetween(cars: readonly Vehicle[], own: Vehicle | null, eye: THREE.Vector3): boolean {
  return cars.some((v) => {
    if (v === own || v.removed || Math.hypot(v.pos.x - mid.x, v.pos.z - mid.z) > v.halfL + HANDS_OFF + 2) return false;
    const [sin, cos] = [Math.sin(v.heading), Math.cos(v.heading)];
    for (let k = 0.25; k <= 1; k += 0.25) {
      const [dx, dz] = [mid.x + (eye.x - mid.x) * k - v.pos.x, mid.z + (eye.z - mid.z) * k - v.pos.z];
      if (Math.abs(dx * sin + dz * cos) < v.halfL + SKIN && Math.abs(dx * cos - dz * sin) < v.halfW + SKIN) return true;
    }
    return false;
  });
}

/** Where the scene's shot is taken from at sim time `time`, into `out`; `still` for no creep (reduced motion). */
export function sceneView(world: StaticWorld, cars: readonly Vehicle[], scene: SceneFraming, player: Character, time: number, still: boolean, out: SceneView): SceneView {
  const c = scene.contact;
  const head = (q: Character) => q.pos.y + 1.6 * q.appearance.height;
  const dx = c.pos.x - player.pos.x;
  const dz = c.pos.z - player.pos.z;
  const d = Math.hypot(dx, dz) || 1;
  const [fx, fz] = [dx / d, dz / d];
  mid.set((c.pos.x + player.pos.x) / 2, (head(c) + head(player)) / 2, (c.pos.z + player.pos.z) / 2);
  const { car } = scene;
  if (scene.shot === 'long') {
    // Two others, seen from where he sits: a long lens down the street, over the roofs of the cars.
    const g = scene.guests[0]!.c;
    mid.set((c.pos.x + g.pos.x) / 2, (head(c) + head(g)) / 2 - 0.35, (c.pos.z + g.pos.z) / 2);
    const [px, pz] = [player.pos.x - mid.x, player.pos.z - mid.z];
    const far = Math.hypot(px, pz) || 1;
    const [gx, gz] = [c.pos.x - g.pos.x, c.pos.z - g.pos.z];
    const apart = Math.hypot(gx, gz) || 1;
    if (apart < MET || c === player) {
      // They have met: from beside the two of them, on his side if there is room, on what goes from hand to hand.
      const own = c === player ? player.vehicle : null;
      if (own) {
        // Him in his car: along its flank, on the hand that goes in at the window, or down on it from over his bonnet.
        const beside = (side: number) => out.eye.set(mid.x + (gz * HANDS_OFF * side - gx * FLANK) / apart, mid.y + 0.15, mid.z - (gz * FLANK + gx * HANDS_OFF * side) / apart);
        let side = windows.get(scene);
        if (side === undefined) {
          side = [1, -1].find((k) => !carBetween(cars, own, beside(k)) && room(world, mid.x, mid.y, mid.z, out.eye) >= HANDS_OFF - 0.5) ?? 0;
          windows.set(scene, side);
        }
        if (side) beside(side);
        else out.eye.set(mid.x + Math.sin(own.heading) * OVER.ahead + (gx / apart) * OVER.across, mid.y + OVER.up, mid.z + Math.cos(own.heading) * OVER.ahead + (gz / apart) * OVER.across);
        out.at.copy(mid);
        out.fov = FOV.hand;
        return out;
      }
      const beside = (side: number) => out.eye.set(mid.x + (gz / apart) * HANDS_OFF * side, mid.y + 0.15, mid.z - (gx / apart) * HANDS_OFF * side);
      let side = px * gz - pz * gx > 0 ? 1 : -1;
      const got = room(world, mid.x, mid.y, mid.z, beside(side));
      if (got < HANDS_OFF && room(world, mid.x, mid.y, mid.z, beside(-side)) > got) side = -side;
      const clear = room(world, mid.x, mid.y, mid.z, beside(side));
      if (clear < HANDS_OFF) out.eye.lerpVectors(mid, out.eye, clear / HANDS_OFF);
      out.at.copy(mid);
      out.fov = FOV.hand;
      return out;
    }
    const off = Math.min(far, 15);
    out.eye.set(mid.x + (px / far) * off, mid.y + 0.55, mid.z + (pz / far) * off);
    out.at.copy(mid);
    out.fov = FOV.long;
    const free = room(world, mid.x, mid.y, mid.z, out.eye);
    if (free < off) out.eye.lerpVectors(mid, out.eye, free / off);
    return out;
  }
  if (scene.shot === 'page') {
    // Over his shoulder on the leaf in the other's hand (crowd.ts holds it there), near enough to read.
    const s = c.appearance.height;
    const present = scene.gift ? PRESENTS[scene.gift] : undefined;
    out.at.set(c.pos.x - fx * LEAF_AT.out + fz * LEAF_AT.right, c.pos.y + (present?.up ?? LEAF_AT.up) * s, c.pos.z - fz * LEAF_AT.out - fx * LEAF_AT.right);
    out.eye.set(out.at.x - fx * 1.05 + fz * 0.22, out.at.y + 1.05, out.at.z - fz * 1.05 - fx * 0.22);
    out.fov = present?.fov ?? FOV.page;
    return out;
  }
  if (scene.shot === 'truck' && scene.reveal) {
    const v = scene.reveal.car;
    const [sin, cos] = [Math.sin(v.heading), Math.cos(v.heading)];
    const side = (mid.x - v.pos.x) * cos - (mid.z - v.pos.z) * sin > 0 ? 1 : -1;
    const ahead = v.halfL + TRUCK.ahead;
    out.eye.set(v.pos.x + sin * ahead + cos * TRUCK.across * side, v.pos.y + TRUCK.up, v.pos.z + cos * ahead - sin * TRUCK.across * side);
    out.at.set(v.pos.x, v.pos.y + 0.8, v.pos.z);
    out.fov = FOV.truck;
    from.set(v.pos.x + sin * v.halfL, v.pos.y + 1.4, v.pos.z + cos * v.halfL);
    const len = from.distanceTo(out.eye);
    const free = room(world, from.x, from.y, from.z, out.eye);
    if (free < len) out.eye.lerpVectors(from, out.eye, free / len);
    return out;
  }
  // The side of the line between them: away from the car, which is to be in the picture, else the one with more room.
  const wide = (side: number) => out.eye.set(mid.x + (fz * 3.5 * side) - fx * 1.7, mid.y - 0.12, mid.z - (fx * 3.5 * side) - fz * 1.7);
  let side = 1;
  if (car && !car.removed) side = (car.pos.x - mid.x) * fz - (car.pos.z - mid.z) * fx > 0 ? -1 : 1;
  const got = room(world, mid.x, mid.y, mid.z, wide(side));
  if (got < 2.4 && room(world, mid.x, mid.y, mid.z, wide(-side)) > got) side = -side;
  if (scene.shot === 'wide' && scene.guests.length > 1) {
    // Four of them: from behind the player, him at the edge, on the three who stand before him and what is behind them.
    out.eye.set(player.pos.x - fx * 2.3 + fz * 1.05 * side, head(player) + 0.12, player.pos.z - fz * 2.3 - fx * 1.05 * side);
    out.at.set(c.pos.x + fz * 0.25 * side, head(c) - 0.3, c.pos.z - fx * 0.25 * side);
    from.set(player.pos.x + fz * 0.6 * side, head(player), player.pos.z - fx * 0.6 * side);
  } else if (scene.shot === 'wide' && scene.guests.length === 1) {
    // Three of them: past the contact's shoulder on the guest's side, on the player, the guest and the street behind.
    const g = scene.guests[0]!.c;
    const s = (g.pos.x - mid.x) * fz - (g.pos.z - mid.z) * fx > 0 ? 1 : -1;
    out.eye.set(c.pos.x + fx * 0.95 + fz * 0.55 * s, head(c) + 0.1, c.pos.z + fz * 0.95 - fx * 0.55 * s);
    out.at.set(g.pos.x * 0.62 + player.pos.x * 0.38, mid.y - 0.2, g.pos.z * 0.62 + player.pos.z * 0.38);
    from.set(c.pos.x + fz * 0.5 * s, head(c) + 0.1, c.pos.z - fx * 0.5 * s);
  } else if (scene.shot === 'wide') {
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
  } else if (scene.shot === 'guest' && scene.speaker) {
    // From between the two of them, a little to the player's side.
    const g = scene.speaker;
    const [gx, gz] = [g.pos.x - mid.x, g.pos.z - mid.z];
    out.eye.set(mid.x - gx * 0.15 - fx * 0.3, head(g) + 0.04, mid.z - gz * 0.15 - fz * 0.3);
    out.at.set(g.pos.x, head(g) - 0.02, g.pos.z);
    from.copy(out.at);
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

/**
 * A new game's opening (sim/missions/opening.ts): low on the pavement as he gets off the bus, then from behind his
 * shoulder down the street it leaves by, the lens rising a little, then his face with the phone at his ear.
 */
export function openingView(world: StaticWorld, o: Opening, time: number, still: boolean, out: SceneView): SceneView {
  const p = o.player.pos;
  const head = p.y + 1.6 * o.player.appearance.height;
  const t = still ? 0 : time - o.shotAt;
  const { dx, dz } = o;
  // Off the road, to the right of the bus's way.
  const [kx, kz] = [-dz, dx];
  if (o.shot === 'bus') {
    // Look through the open leaves from the pavement. Pull back with him
    // as he steps down, then let the bus cross behind him.
    const track = still ? 1 : smoothstep(0.03, 3.78, t);
    const across = 3.04 + track * 0.08;
    const ahead = -0.90 + 7.18 * track;
    out.eye.set(o.kerb.x + dx * ahead + kx * across, p.y + 1.09, o.kerb.z + dz * ahead + kz * across);
    const focus = 0.78 - 0.59 * smoothstep(0.22, 1.55, time - o.shotAt);
    out.at.set(p.x - kx * focus, p.y + 1.03 - 0.13 * smoothstep(0.25, 1.5, time - o.shotAt), p.z - kz * focus);
    out.fov = 47;
  } else if (o.shot === 'street') {
    const back = 2.5 + 0.12 * t;
    out.eye.set(p.x - dx * back + kx * 0.85, head + 0.05 + 0.09 * t, p.z - dz * back + kz * 0.85);
    out.at.set(p.x + dx * 14 - kx * 2.2, head + 0.35, p.z + dz * 14 - kz * 2.2);
    out.fov = 44;
  } else {
    const off = 1.55 - Math.min(0.2, 0.05 * t);
    out.eye.set(p.x + dx * off + kx * 0.75, head + 0.02, p.z + dz * off + kz * 0.75);
    out.at.set(p.x, head - 0.06, p.z);
    out.fov = 30;
  }
  from.set(p.x, head, p.z);
  const len = from.distanceTo(out.eye);
  const free = room(world, from.x, from.y, from.z, out.eye);
  if (free < len) out.eye.lerpVectors(from, out.eye, free / len);
  return out;
}

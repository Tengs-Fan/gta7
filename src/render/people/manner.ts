// How somebody carries himself, his for as long as he is in the world: nobody beside him walks in step with him, and a
// heavy man, an old one and one in a hurry are told from each other by their walk and their outline alone.
import * as THREE from 'three';
import { clamp } from '../../core/math';
import { appearanceHash as hash } from '../../sim/appearance';
import { ARMS, CHEST, CLAVICLES, LEGS, N, NECK, PELVIS, SPINE, SPINE1, type Rig } from './rig';

export interface Manner {
  /** His stride as a share of the motion's at the same pace: under 1 quick short steps, over it long ones. */
  stride: number;
  /** How far his toes point out (rad) and how much wider than the motion his feet are set (m, each). */
  splay: number;
  wide: number;
  /** His back bent on (+) or held straight (rad), and the roll of his hips over each step (rad). */
  stoop: number;
  sway: number;
  /** -1 thin .. 0 as scanned .. 1 heavy. */
  weight: number;
  /** Walks as the player does. */
  walk?: 'swagger';
}

export const PLAIN: Readonly<Manner> = { stride: 1, splay: 0, wide: 0, stoop: 0, sway: 0, weight: 0 };
/** The player: broad, upright, in no hurry. */
export const KAI: Readonly<Manner> = { stride: 1.03, splay: 0.06, wide: 0.012, stoop: -0.015, sway: 0.02, weight: 0.12, walk: 'swagger' };

/** The manner of the one of this id: `elder` for a body that is no longer young. `thin` and `heavy`: how far a body may go either way. */
export function mannerOf(id: number, woman: boolean, elder = false, thin = 1, heavy = 1): Manner {
  const u = (salt: number) => hash(id, 130 + salt);
  const w = u(0);
  // Half are about as scanned, one in eight is heavy, one in six slight.
  const weight = w < 0.16 ? -0.9 * thin * (0.4 + 0.6 * u(1)) : w < 0.62 ? (u(1) - 0.45) * 0.45 : w < 0.87 ? (0.3 + 0.3 * u(1)) * heavy : (0.65 + 0.35 * u(1)) * heavy;
  const big = Math.max(0, weight);
  return {
    weight: elder ? Math.max(weight, 0.1 * heavy) : weight,
    stride: clamp(1.08 - 0.17 * u(2) - 0.07 * big - (elder ? 0.07 : 0), 0.84, 1.08),
    splay: woman ? -0.03 + 0.1 * u(3) : 0.02 + 0.16 * u(3) + 0.08 * big,
    wide: (woman ? 0.002 : 0.008) + 0.028 * big,
    stoop: (elder ? 0.06 : -0.02) + 0.085 * u(4) ** 2 - 0.05 * big,
    sway: woman ? 0.025 + 0.045 * u(5) : 0.01 + 0.03 * u(5) + 0.03 * big,
  };
}

/** What each part of a body grows by at weight 1: across, from front to back, and how far its middle then comes ahead (m). */
const GROWS: ReadonlyArray<readonly [bone: number, across: number, deep: number]> = [
  [PELVIS, 0.17, 0.2], [SPINE, 0.24, 0.42], [SPINE1, 0.2, 0.36], [CHEST, 0.12, 0.18], [NECK, 0.1, 0.1],
];
const LIMBS: ReadonlyArray<readonly [bone: number, round: number]> = [
  ...CLAVICLES.map((b) => [b, 0.07] as const), ...ARMS.flatMap((r) => [[r, 0.2], [r + 1, 0.1]] as const), ...LEGS.flatMap((r) => [[r, 0.17], [r + 1, 0.1]] as const),
];

/**
 * The stretch of each bone's flesh at rest (columns of a symmetric 3 x 3 matrix) for someone of `weight`: round the line
 * of a limb, across and through the trunk; null for a bone that stays as it is.
 */
export function shapesOf(rig: Rig, weight: number): Array<THREE.Matrix3 | null> {
  const out = Array.from({ length: N }, (): THREE.Matrix3 | null => null);
  if (Math.abs(weight) < 0.02) return out;
  // (Thin, it is a third as much: the scans are slim already.)
  const w = weight > 0 ? weight : weight * 0.38;
  for (const [b, x, z] of GROWS) out[b] = new THREE.Matrix3().set(1 + x * w, 0, 0, 0, 1, 0, 0, 0, 1 + z * w);
  const d = new THREE.Vector3();
  for (const [b, r] of LIMBS) {
    const to = b === CLAVICLES[0] || b === CLAVICLES[1] ? b + 1 : b + 1;
    d.subVectors(rig.restP[to]!, rig.restP[b]!).normalize();
    const g = r * w;
    out[b] = new THREE.Matrix3().set(
      1 + g * (1 - d.x * d.x), -g * d.x * d.y, -g * d.x * d.z,
      -g * d.y * d.x, 1 + g * (1 - d.y * d.y), -g * d.y * d.z,
      -g * d.z * d.x, -g * d.z * d.y, 1 + g * (1 - d.z * d.z),
    );
  }
  return out;
}

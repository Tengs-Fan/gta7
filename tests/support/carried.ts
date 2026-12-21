// A gun carried lowered is drawn with the chest as the renderer draws it (CrowdView.carried): the simulation's weapon
// pose moved from the simulation's chest to the drawn one. Tests read the drawn chest off the torso instance.

import * as THREE from 'three';
import type { CrowdView } from '../../src/render/crowd';
import type { Character } from '../../src/sim/entities';
import { makeTrunk, trunkPose } from '../../src/sim/pose';

/** The move from `c`'s chest as the simulation has it to his torso as `cv` drew it last (its only torso instance). */
export function chestMove(cv: CrowdView, c: Character): THREE.Matrix4 {
  const torso = (cv as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts.torso!.mesh;
  const m = new THREE.Matrix4();
  torso.getMatrixAt(0, m);
  const x = new THREE.Vector3().setFromMatrixColumn(m, 0).normalize();
  const y = new THREE.Vector3().setFromMatrixColumn(m, 1).normalize();
  const z = new THREE.Vector3().setFromMatrixColumn(m, 2).normalize();
  const drawn = new THREE.Matrix4().makeBasis(x, y, z).setPosition(new THREE.Vector3().setFromMatrixPosition(m));
  const t = trunkPose(c, makeTrunk());
  const sim = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(t.lean, t.chestYaw, 0, 'YXZ')).setPosition(c.pos.x, c.pos.y + t.y, c.pos.z);
  return drawn.multiply(sim.invert());
}

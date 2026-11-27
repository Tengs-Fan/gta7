// Gunfights on foot as they are drawn: the kick, the gun's moving parts, the flash, casings, impacts and marks, the
// reload and the switch, melee swings and throws, and the riders who shoot from their seats.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BikeView } from '../../src/render/bikeView';
import { BoatView } from '../../src/render/boatView';
import { CrowdView } from '../../src/render/crowd';
import type { Character, Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import type { VehicleKind, WeaponId } from '../../src/sim/specs';
import { makeSim, world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

function ridden(kind: VehicleKind, seat = 0): { sim: Sim; v: Vehicle; c: Character } {
  const sim = makeSim({ world: world() });
  const b = sim.world.layout.bounds;
  const v = sim.spawnVehicle(kind, b.beachStartX + 30, (b.landMinZ + b.landMaxZ) / 2, 0.4);
  const c = sim.spawnCharacter('civilian', v.pos.x, v.pos.z);
  sim.seat(c, v, seat);
  return { sim, v, c };
}

describe('riders who shot and then took up something that is no gun', () => {
  it.each(['sportbike', 'speedboat', 'sedan', 'van'] as const)('on a %s, a bat, knife, grenade or molotov in hand with the shot timer still running draws without a gun out of the window', (kind) => {
    for (const weapon of ['bat', 'knife', 'grenade', 'molotov'] as WeaponId[]) {
      const { v, c } = ridden(kind);
      if (v.spec.class === 'bike') {
        const view = new BikeView(kind);
        view.bind(v);
        view.sync(v, 1 / 60, 0, 0);
      } else if (v.spec.class === 'boat') {
        const view = new BoatView(kind);
        view.bind(v);
        view.sync(v, 1 / 60, 0, 0);
      }
      c.inventory.give('smg', 30);
      c.inventory.give(weapon, 1);
      c.inventory.current = weapon;
      c.shotTimer = 0.05;
      const cv = new CrowdView();
      expect(() => cv.sync([c], v.pos.x + 4, v.pos.z, 1 / 60), `${kind} ${weapon}`).not.toThrow();
    }
  });
});

describe('a shooter behind dark windows', () => {
  it.each([0, 1] as const)('in a van, seat %i, reaches out of his own window with the hand on that side', (seat) => {
    const { v, c } = ridden('van', seat);
    c.inventory.give('pistol', 30);
    c.inventory.current = 'pistol';
    c.aimYaw = v.heading + (seat === 0 ? Math.PI / 2 : -Math.PI / 2);
    c.shotTimer = 0.05;
    const cv = new CrowdView();
    cv.sync([c], v.pos.x + 4, v.pos.z, 1 / 60);
    const hands = (cv as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts.hand!.mesh;
    expect(hands.count).toBe(1);
    const m = new THREE.Matrix4();
    hands.getMatrixAt(0, m);
    // The right hand is the left one mirrored: a negative determinant. The driver (seat 0) sits on the left.
    expect(Math.sign(m.determinant())).toBe(seat === 0 ? 1 : -1);
  });
});

// The boats at moorings too far off for the sim to have them there (sim/boats.ts brings each once a player is within
// MOOR_RANGE): their far bodies, still on the water, so a harbour seen across the bay is not empty. Two draws a boat.

import * as THREE from 'three';
import type { Vehicle } from '../sim/entities';
import { inBerth, MOOR_RANGE, moorings, type Mooring } from '../sim/boats';
import { WATER_Y } from '../world/constants';
import type { StaticWorld } from '../world/staticWorld';
import { boatBody } from './boatBodies';
import { boatModel } from './boatModels';
import { paintMaterial, paletteMaterial } from './shapeKit';

/** Nothing of a boat is worth drawing past this (m; a sailing boat's mast shows further). */
const REACH = 900;
const REACH_SMALL = 380;
/** How often (s) the moorings are looked at again. */
const EVERY = 0.25;

export class MooredFleet {
  readonly group = new THREE.Group();
  private readonly boats: { m: Mooring; group: THREE.Group; reach: number }[];
  private next = 0;

  constructor(world: StaticWorld) {
    this.group.name = 'mooredFleet';
    this.boats = moorings(world).map((m) => {
      const model = boatModel(m.kind);
      const body = boatBody(m.kind)?.[1] ?? { paint: model.painted, fittings: model.fittings };
      const group = new THREE.Group();
      for (const [geo, mat] of [[body.paint, paintMaterial(m.color)], [body.fittings, paletteMaterial()]] as const) group.add(new THREE.Mesh(geo, mat));
      group.position.set(m.x, WATER_Y, m.z);
      group.rotation.y = m.heading;
      group.visible = false;
      this.group.add(group);
      return { m, group, reach: model.length > 8 ? REACH : REACH_SMALL };
    });
  }

  update(time: number, camera: THREE.Vector3, vehicles: readonly Vehicle[], drawn: (id: number) => boolean): void {
    if (time < this.next && time > this.next - 2 * EVERY) return;
    this.next = time + EVERY;
    for (const { m, group, reach } of this.boats) {
      const d = Math.hypot(m.x - camera.x, m.z - camera.z);
      // (Nearer than the sim keeps a boat there, an empty berth is an empty berth: its boat is out.)
      group.visible = d < reach && d > MOOR_RANGE - 10 && !vehicles.some((v) => !v.removed && drawn(v.id) && inBerth(v, m));
    }
  }
}

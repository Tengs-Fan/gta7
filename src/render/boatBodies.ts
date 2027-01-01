// The boats built by scripts/assets/boats (veh.boat.*): two levels, near and far, of the paint, of everything in the
// palette's finishes, and of their windscreens and windows. BoatView draws the boats with them on the hulls, seats and lamps of
// boatModels.ts, whose own procedural bodies stand in when a file is not loaded.

import * as THREE from 'three';
import { assets } from './assets';
import { boatModel } from './boatModels';
import { gather } from './paletteModel';
import { paintMaterial, paletteMaterial } from './shapeKit';

export interface BoatLevel {
  paint: THREE.BufferGeometry;
  fittings: THREE.BufferGeometry;
  glass: THREE.BufferGeometry | null;
}

const built = new Map<string, [BoatLevel, BoatLevel]>();

/** A boat's near and far bodies (bow +z, the waterline at y 0), or null when its file is not loaded. */
export function boatBody(kind: string): [BoatLevel, BoatLevel] | null {
  const t = assets.model(`veh.boat.${kind}`);
  if (!t) return null;
  const key = `${kind}:${t.scene.uuid}`;
  let b = built.get(key);
  if (!b) {
    t.scene.updateMatrixWorld(true);
    const level = (l: number): BoatLevel => ({
      paint: gather(t.scene, `l${l}`, (n) => n === 'paint', { paint: true })!,
      fittings: gather(t.scene, `l${l}`, (n) => n !== 'paint' && n !== 'glass')!,
      glass: gather(t.scene, `l${l}`, (n) => n === 'glass'),
    });
    built.set(key, (b = [level(0), level(1)]));
  }
  return b;
}

/** From this far (m) the wreck is drawn from its far version. */
const WRECK_FAR = 60;

/** The cabin cruiser wrecked on Smuggler's Isle, in `color` (bow +z), two draws at either distance. */
export function wreckedCruiser(color: number): THREE.Object3D {
  const m = boatModel('cruiser');
  const b = boatBody('cruiser') ?? [{ paint: m.painted, fittings: m.fittings }];
  const lod = new THREE.LOD();
  b.forEach((level, l) => {
    const g = new THREE.Group();
    g.position.z = 1;
    for (const [geo, mat, name] of [[level.paint, paintMaterial(color), 'hull'], [level.fittings, paletteMaterial(), 'fittings']] as const) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
    lod.addLevel(g, l * WRECK_FAR, 0.05);
  });
  return lod;
}

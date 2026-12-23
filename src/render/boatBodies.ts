// The boats built by scripts/assets/boats (veh.boat.*): two levels, near and far, of the paint, of everything in the
// palette's finishes, and of the speedboat's windscreen. BoatView draws the speedboat and the dinghy with them on the
// hulls, seats and lamps of boatModels.ts, whose own procedural bodies stand in when a file is not loaded; the cabin
// cruiser's are the Marina's moored boats.

import * as THREE from 'three';
import { assets } from './assets';
import { mooredBoat, mooredPaint } from './boatModels';
import { gather } from './paletteModel';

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

/** From this far (m) a moored cruiser is drawn from its far version. */
const CRUISER_FAR = 60;

/** From the hull's frame (bow +z, centred) into the prop's (bow +x, the hull from x -5 to 7). */
const TO_PROP = new THREE.Matrix4().makeTranslation(1, 0, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));

/**
 * A moored cabin cruiser in its prop frame (bow +x, the waterline at y 0), two draws at either distance; the procedural
 * one (boatModels.ts) when its file is not loaded.
 */
export function mooredCruiser(color: number, palette: THREE.Material): THREE.Object3D {
  const b = boatBody('cruiser');
  if (!b) return mooredBoat(color, palette);
  const lod = new THREE.LOD();
  lod.name = 'mooredBoat';
  b.forEach((level, l) => {
    const g = new THREE.Group();
    for (const [geo, mat, name] of [[level.paint, mooredPaint(color), 'hull'], [level.fittings, palette, 'fittings']] as const) {
      const m = new THREE.Mesh(geo, mat);
      m.name = name;
      m.castShadow = m.receiveShadow = true;
      m.matrix.copy(TO_PROP);
      m.matrix.decompose(m.position, m.quaternion, m.scale);
      g.add(m);
    }
    lod.addLevel(g, l * CRUISER_FAR, 0.05);
  });
  return lod;
}

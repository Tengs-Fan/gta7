// Citybus, kerb side (-x). The glass, outer handles, black surrounds and body stripes are the real leaves
// cut from the model. Everything added here shares its fittings atlas and saloon light, only while open.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FINISH_UV } from './vehicleTextures';

const MID = 4.78;
const HALF = 0.43;
/** Travel along the side, out past the jamb. */
export const BUS_SLIDE = 0.075;
/** Reachable part of the grab pole, in the same half-width coordinates as the boarding pose. */
export const BUS_GRAB = [1.17, 5.14, 0.9, 1.7] as const;

class Trim {
  private readonly parts: THREE.BufferGeometry[] = [];

  private add(g: THREE.BufferGeometry, finish: string, lit: boolean): void {
    const uv = g.getAttribute('uv');
    const [u, v] = FINISH_UV[finish]!;
    const lamps = new Int8Array(uv.count * 4);
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, u, v);
      if (lit) lamps[i * 4] = -1;
    }
    g.setAttribute('lamp', new THREE.BufferAttribute(lamps, 4));
    this.parts.push(g);
  }

  box(mat: string, x: number, y: number, z: number, w: number, h: number, d: number, lit = false, tilt = 0): void {
    const g = new THREE.BoxGeometry(w, h, d);
    if (tilt) g.rotateX(tilt);
    this.add(g.translate(x, y, z), mat, lit);
  }

  pole(mat: string, x: number, y: number, z: number, r: number, h: number, lit = false): void {
    this.add(new THREE.CylinderGeometry(r, r, h, 10).translate(x, y, z), mat, lit);
  }

  /** On the canted face of the farebox, looking up and out towards someone boarding. */
  reader(mat: string, depth: number, offset: number, z: number, w: number, h: number, d: number, lit = false): void {
    const g = new THREE.BoxGeometry(w, h, d);
    this.add(g.translate(-depth, offset, z).rotateZ(-0.51).translate(0.091, 1.122, 4.94), mat, lit);
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts)!;
    g.setAttribute('aPanel', new THREE.BufferAttribute(new Uint8Array(g.getAttribute('position').count), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Inside one flap, from its rubber meeting edge to the hinge. Leave the upper pane clear. */
function leaf(way: number): THREE.BufferGeometry {
  const b = new Trim();
  const z = MID + way * HALF * 0.5;
  for (const d of [0.019, HALF - 0.021]) {
    const edge = MID + d * way;
    b.box('rubber', -1.248, 1.283, edge, 0.061, 1.938, 0.038);
    b.box('graphite', -1.215, 1.28, edge, 0.009, 1.884, 0.022);
  }
  b.box('rubber', -1.239, 2.226, z, 0.055, 0.066, HALF - 0.03);
  b.box('plastic', -1.222, 0.779, z, 0.021, 0.916, HALF - 0.047);
  b.box('engine', -1.207, 0.44, z, 0.011, 0.165, 0.343);
  b.box('alloy', -1.206, 1.046, z, 0.014, 0.028, 0.355);
  // Soft pinch edge with a broken reflective stripe, and a scuff plate at shoe height.
  const seal = MID + way * 0.009;
  b.box('rubber', -1.284, 1.28, seal, 0.055, 1.895, 0.017);
  for (let j = 0; j < 4; j++) b.box('amber', -1.268, 0.48 + j * 0.41, seal - way * 0.009, 0.056, 0.167, 0.004);
  return b.build();
}

/** Both leaves share a single opening, with no post down the middle. The front grab is at CLIMBS.bus.rail. */
function vestibule(): THREE.BufferGeometry {
  const b = new Trim();
  for (const way of [-1, 1]) {
    const jamb = MID + way * (HALF + 0.013);
    b.box('rubber', -1.207, 1.311, jamb, 0.134, 1.949, 0.046);
    b.box('casting', -1.166, 1.317, jamb - way * 0.025, 0.046, 1.722, 0.012);
    b.box('white', -1.247, 0.527, jamb - way * 0.027, 0.052, 0.076, 0.016, true);
  }
  // Pelmet, recessed light and rail with two bolted standoffs.
  b.box('plastic', -1.185, 2.273, MID, 0.192, 0.087, 0.872);
  b.box('alloy', -1.242, 2.229, MID, 0.065, 0.017, 0.569);
  b.box('white', -1.242, 2.218, MID, 0.048, 0.013, 0.511, true);
  const [across, ahead] = BUS_GRAB;
  b.pole('amber', -across, 1.30, ahead, 0.018, 1.19, true);
  for (const y of [0.73, 1.87]) {
    b.box('graphite', -across, y, 5.18, 0.043, 0.047, 0.092);
    b.pole('steel', -across, y, ahead, 0.023, 0.058);
  }
  // The saloon floor is at .44. Bridge the short gap out to the lip of its well.
  b.box('engine', -1.236, 0.368, MID, 0.101, 0.144, 0.849);
  b.box('amber', -1.269, 0.432, MID, 0.043, 0.021, 0.82, true);
  b.box('rubber', -1.039, 0.443, MID - 0.04, 0.408, 0.006, 0.575);
  for (let i = 0; i < 5; i++) b.box('engine', -1.201 + i * 0.078, 0.446, MID - 0.04, 0.009, 0.004, 0.54);
  // Behind the entrance: the high seat rests on a raised driving platform. Close the wheel
  // box below it, which can otherwise show a slice of road through the opposite side.
  b.box('dash', 1.02, 0.75, 4.047, 0.43, 0.667, 0.05);
  b.box('dash', 0.635, 0.584, 4.52, 0.827, 0.296, 1.08);
  b.box('graphite', 0.59, 0.754, 4.342, 0.365, 0.113, 0.365);
  b.box('rubber', 0.59, 0.773, 4.937, 0.488, 0.04, 0.324, false, -0.45);
  // Ticket machine and card reader across the aisle, well clear of the climb into the cab.
  b.box('engine', 0.155, 0.744, 4.918, 0.183, 0.617, 0.286);
  b.box('graphite', 0.062, 0.766, 4.918, 0.014, 0.365, 0.221);
  b.box('satin', 0.144, 1.015, 4.918, 0.205, 0.021, 0.301);
  b.reader('plastic', 0, 0, 0, 0.129, 0.21, 0.26);
  b.reader('blue', 0.064, -0.029, 0, 0.008, 0.12, 0.209);
  b.reader('white', 0.069, -0.029, 0, 0.008, 0.048, 0.079);
  b.reader('lime', 0.065, 0.069, -0.069, 0.007, 0.016, 0.034, true);
  b.reader('black', 0.065, 0.069, 0.032, 0.007, 0.024, 0.128);
  return b.build();
}

/** Low retracting step, with an alternating black / amber nosing and rubber treads. */
function step(): THREE.BufferGeometry {
  const b = new Trim();
  b.box('graphite', -1.355, 0.216, MID, 0.254, 0.059, 0.805);
  b.box('amber', -1.473, 0.22, MID, 0.034, 0.057, 0.804, true);
  for (let i = -3; i <= 3; i++) b.box('rubber', -1.49, 0.22, MID + i * 0.108, 0.005, 0.063, 0.045, false, -0.58);
  for (const x of [-1.43, -1.39, -1.35, -1.31]) b.box('rubber', x, 0.247, MID, 0.013, 0.006, 0.744);
  for (const z of [MID - 0.327, MID + 0.327]) b.box('engine', -1.244, 0.277, z, 0.044, 0.076, 0.043);
  return b.build();
}

/** Cached by doorKit. The two frame meshes let the step retract separately from the doorway. */
export function busEntrance(k: number, outX: number): { rim: THREE.BufferGeometry; frame: THREE.BufferGeometry; outX: number } {
  return { rim: leaf(k === 0 ? 1 : -1), frame: k === 0 ? vestibule() : step(), outX };
}

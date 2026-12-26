// Across Maple from the blue house, the old garage is perpendicular to the street.
// Its painted roof drum faces the bus, the parking numbers face the driver in the court.
import * as THREE from 'three';
import { backsOf } from '../../world/backs';
import { CARPORT } from '../../world/carport';
import { CURB_H } from '../../world/constants';
import { frameAt, inPlanRect, toWorld, type PlanRect } from '../../world/frame';
import type { CityLayout } from '../../world/layout';
import type { CityHalo, CityPool } from '../lightSprites';
import { GeoBuilder, type RGB } from '../geo';
import { ARROW, BADGE, enamelUV, mapleEnamel, MURAL, numberPlate, SIGN } from './mapleEnamel';
import { tube } from './parks';

const navy: RGB = [0.012, 0.057, 0.065];
const teal: RGB = [0.027, 0.225, 0.20];
const red: RGB = [0.56, 0.044, 0.022];
const cream: RGB = [0.87, 0.77, 0.54];
const metal: RGB = [0.24, 0.24, 0.23];
const black: RGB = [0.034, 0.022, 0.02];
const unit = { kind: 'unit' } as const;
const TAU = 2 * Math.PI;

/** The blank end wall across the aisle. It follows the bend in the street one lot west. */
function courtWall(layout: CityLayout, lot: PlanRect) {
  const p = toWorld(lot.frame, lot.minX - 1, (lot.minZ + lot.maxZ) / 2);
  return backsOf(layout).find(b => b.side === 'E' && b.length > 13.3 && inPlanRect(b.building.frame, b.building.rect, p.x, p.z));
}

const SHADES = [2, 6, 10] as const;

function paintCourt(layout: CityLayout, lot: PlanRect, paint: GeoBuilder, steel: GeoBuilder): void {
  const back = courtWall(layout, lot);
  if (!back) return;
  const uv = enamelUV(MURAL);
  const x = (back.length - 12) / 2, y = CURB_H + 0.43;
  paint.quad(x, y, 0.014, x + 12, y, 0.014, x + 12, y + 3, 0.014, x, y + 3, 0.014, uv);
  // The painter continued straight across the service door, leaving its frame, handle and kick plate bare.
  for (const d of back.doors) {
    if (d < x + 0.5 || d > x + 11.5) continue;
    const a = d - 0.487, b = d + 0.487, l = CURB_H + 0.51, t = CURB_H + 2.225;
    const u = (s: number) => uv[0]! + (s - x) / 12 * (uv[2]! - uv[0]!);
    const v = (h: number) => uv[1]! + (h - y) / 3 * (uv[5]! - uv[1]!);
    paint.quad(a, l, 0.105, b, l, 0.105, b, t, 0.105, a, t, 0.105, [u(a), v(l), u(b), v(l), u(b), v(t), u(a), v(t)]);
  }
  for (const s of SHADES) {
    const at = x + s, h = y + 3.75;
    tube(steel, [at, h, 0], [at, h + 0.1, 0.51], 0.033, 0.033, 6, navy);
    tube(steel, [at, h + 0.1, 0.51], [at, h - 0.01, 0.71], 0.033, 0.033, 6, navy);
    tube(steel, [at, h, 0.71], [at, h - 0.2, 0.71], 0.063, 0.26, 16, teal);
    tube(steel, [at, h - 0.2, 0.71], [at, h - 0.25, 0.71], 0.26, 0.26, 16, cream);
    tube(steel, [at, h - 0.21, 0.71], [at, h - 0.31, 0.71], 0.16, 0.006, 10, cream);
  }
  steel.stand(back.frame);
  paint.stand(back.frame);
}

export function mapleLighting(layout: CityLayout, halos: CityHalo[], pools: CityPool[]) {
  const lot = layout.sites?.garage;
  if (!lot) return;
  const back = courtWall(layout, lot);
  if (back) {
    const f = back.frame;
    for (const s of SHADES) {
      const x = (back.length - 12) / 2 + s;
      halos.push({ cls: 'lamp', ...toWorld(f, x, 0.71), y: CURB_H + 3.9, size: 0.72, seed: 0, color: [1, 0.7, 0.38] });
      pools.push({ cls: 'lamp', ...toWorld(f, x, 0.04), y: CURB_H + 0.034, nx: f.sin, nz: f.cos, w: 3.86, reach: 4.6, seed: 0, color: [0.28, 0.18, 0.087] });
    }
  }
  const f = lot.frame;
  for (const [x, color] of [[-1.42, [0.32, 0.095, 0.043]], [1.74, [0.064, 0.22, 0.20]]] as const) {
    pools.push({ cls: 'lamp', ...toWorld(f, lot.maxX - 3.6 - x, lot.minZ + 0.2), y: CURB_H + 0.03, nx: -f.sin, nz: -f.cos, w: 3.45, reach: 4.1, seed: 0, color });
  }
}

export function mapleCourt(layout: CityLayout, garage: PlanRect, lot: PlanRect) {
  const group = new THREE.Group();
  group.name = 'maple-court';
  const steel = new GeoBuilder(true);
  const enamel = new GeoBuilder(true);
  const paint = new GeoBuilder(true);
  const atlas = mapleEnamel();

  paintCourt(layout, lot, paint, steel);
  const { x, z } = toWorld(garage.frame, (garage.minX + garage.maxX) / 2, garage.minZ);
  const frame = frameAt(0, 0, x, z, garage.frame.rot + Math.PI);
  // Looking in from Maple. Positive z faces the street, positive x is toward the driveway.
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: RGB) =>
    steel.box(x - w / 2, CURB_H + y - h / 2, z - d / 2, x + w / 2, CURB_H + y + h / 2, z + d / 2, { uv: unit, color, bottom: true });
  const face = (g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, uv: number[], c?: RGB) => {
    const a = x - w / 2, b = x + w / 2, l = CURB_H + y - h / 2, t = l + h;
    g.quad(a, l, z, b, l, z, b, t, z, a, t, z, uv, c);
  };
  const width = garage.maxX - garage.minX;
  const length = garage.maxZ - garage.minZ;
  const side = width / 2;
  const root = CURB_H + 3.31;

  // Galvanised angle braces, one under the roundel and two under the enamel case.
  for (const x of [-2.33, -0.46, 2.61]) {
    box(x, 4.15, -0.33, 0.12, 1.90, 0.12, navy);
    box(x, 3.32, -1.05, 0.20, 0.09, 1.96, metal);
    tube(steel, [x, root + 1.46, -0.39], [x, root + 0.04, -1.97], 0.06, 0.06, 6, metal);
  }
  box(0.74, 4.65, -0.13, 5.42, 2.35, 0.30, navy);
  box(0.74, 4.65, 0.036, 5.37, 2.29, 0.046, cream);
  face(enamel, 0.74, 4.65, 0.061, 5.29, 2.21, enamelUV(SIGN));
  for (const y of [3.51, 5.80]) box(0.74, y, -0.14, 5.48, 0.056, 0.42, teal);

  // Layered roundel with a spun-metal edge and a printed front.
  const cx = -2.10, cy = CURB_H + 4.98, r = 1.48, axial = 0.423;
  tube(steel, [cx, cy, -0.31], [cx, cy, axial - 0.01], r, r, 56, navy);
  tube(steel, [cx, cy, axial - 0.08], [cx, cy, axial], r + 0.03, r + 0.02, 56, cream);
  const uv = enamelUV(BADGE);
  for (let i = 0; i < 56; i++) {
    const a = TAU * i / 56, b = TAU * (i + 1) / 56;
    const ax = Math.cos(a), ay = Math.sin(a), bx = Math.cos(b), by = Math.sin(b);
    const x0 = cx + r * ax, x1 = cx + r * bx, y0 = cy + r * ay, y1 = cy + r * by;
    const u = (uv[2]! + uv[0]!) / 2, v = (uv[5]! + uv[1]!) / 2;
    const du = uv[2]! - u, dv = uv[5]! - v;
    enamel.tri(cx, cy, axial, x0, y0, axial, x1, y1, axial, [u, v, u + du * ax, v + dv * ay, u + du * bx, v + dv * by], [1.4, 1.2, 1]);
    steel.tri(cx, cy, -0.31, x1, y1, -0.31, x0, y0, -0.31, [0, 0, 1, 1, 1, 0], navy);
  }
  for (const x of [1.16, 2.43]) {
    tube(steel, [x, root - 0.02, -0.36], [x, root - 0.02, 0.84], 0.032, 0.032, 7, metal);
    tube(steel, [x, root - 0.02, 0.84], [x, root + 0.16, 0.79], 0.076, 0.16, 10, navy);
  }

  // Pinstriped sides and an illuminated numbered plate at the head of each bay.
  for (const [dy, h, tint] of [[3.07, 0.08, red], [3.145, 0.05, cream], [3.225, 0.11, teal]] as const) {
    box(0, dy, 0.24, width + 0.48, h, 0.042, tint);
    box(side + 0.24, dy, -length / 2, 0.042, h, length + 0.48, tint);
  }
  for (let i = 0; i < CARPORT.slots; i++) {
    const z = -2.2 - i * CARPORT.spacing, x = -side + 0.26, y = CURB_H + 2.44;
    box(x - 0.048, 2.44, z, 0.08, 0.66, 0.75, navy);
    paint.quad(x, y - 0.29, z + 0.33, x, y - 0.29, z - 0.33, x, y + 0.29, z - 0.33, x, y + 0.29, z + 0.33, enamelUV(numberPlate(i)));
    for (const dz of [-1.38, 1.38]) box(x - 0.091, 1.38, z + dz, 0.034, 2.7, 0.042, metal);
  }
  for (const z of [0, -length]) {
    for (const x of [side, -side]) {
      box(x, 0.19, z, 0.29, 0.35, 0.26, black);
      for (let i = 0; i < 5; i++) box(x, 0.415 + 0.13 * i, z, 0.186, 0.128, 0.181, i % 2 === 0 ? cream : red);
    }
  }
  box(0, 2.89, 0.021, 4.13, 0.67, 0.086, navy);
  face(paint, 0, 2.89, 0.067, 4.06, 0.6, enamelUV(ARROW));
  for (const g of [steel, enamel, paint]) g.stand(frame);
  const body = new THREE.Mesh(steel.build(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.27, roughness: 0.57 }));
  body.castShadow = body.receiveShadow = true;
  body.name = 'maple-steel';
  const panel = new THREE.Mesh(enamel.build(), new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true }));
  panel.name = 'maple-enamel';
  const mural = new THREE.Mesh(paint.build(), new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 0.09, roughness: 0.87 }));
  mural.receiveShadow = true;
  mural.name = 'maple-paint';
  group.add(body, panel, mural);
  return { group, sign: panel.material, paint: mural.material };
}

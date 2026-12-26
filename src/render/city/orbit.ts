// Club Orbit. Geometry is in the same sign frame as the floor, tables and people.
// Two opaque draws with light painted into the colours and atlas, one for the glows.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import type { Frame } from '../../world/frame';
import { BAR, HALL, MIC, ORBIT_DOOR, ORBIT_TOP, RISER, STAGE, STOOLS, TABLES } from '../../world/orbit';
import { GeoBuilder, type RGB } from '../geo';
import type { V } from '../setPieceModels';
import type { CityView } from './index';
import { orbitAtlas } from './orbitAtlas';
import { OrbitLight } from './orbitLight';
import { tube } from './parks';

const dark: RGB = [0.014, 0.009, 0.018];
const oak: RGB = [0.155, 0.052, 0.034];
const leather: RGB = [0.26, 0.025, 0.051];
const amber: RGB = [3.7, 1.33, 0.36];
const gold: RGB = [0.55, 0.266, 0.081];
const copper: RGB = [0.24, 0.084, 0.036];
const red: RGB = [3.4, 0.19, 0.22];
const steel: RGB = [0.2, 0.16, 0.18];
const white: RGB = [1, 1, 1];
const TAU = Math.PI * 2;

function tile(x: number, y: number, w: number, h: number): number[] {
  const a = (x + 4) / 2048, b = (x + w - 4) / 2048;
  const c = 1 - (y + 4) / 2048, d = 1 - (y + h - 4) / 2048;
  return [a, d, b, d, b, c, a, c];
}

export function buildOrbit(city: CityView, frame: Frame): void {
  const rng = new Rng(1910);
  const g = new GeoBuilder(true);
  const art = new GeoBuilder(true);
  const lights = new OrbitLight();
  const { minX: left, maxX: right, minZ: back, maxZ: front } = HALL;
  const { x, half, h } = ORBIT_DOOR;
  const top = ORBIT_TOP - CURB_H;
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: RGB) =>
    g.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, { uv: { kind: 'unit' }, bottom: true, color });
  const pipe = (a: V, b: V, r: number, c: RGB, r2 = r, sides = 8) => tube(g, a, b, r, r2, sides, c);
  const stem = (x: number, y: number, z: number, r: number, ht: number, c: RGB, r2 = r, sides = 10) =>
    pipe([x, y, z], [x, y + ht, z], r, c, r2, sides);
  const disc = (x: number, y: number, z: number, r: number, ht: number, c: RGB, sides = 16) => {
    stem(x, y, z, r, ht, c, r, sides);
    stem(x, y + ht, z, r, 0.002, c, 0, sides);
  };

  box(x, top, -6.9, right - left, 0.17, front - back, dark);
  box(x, -0.115, -6.9, right - left, 0.118, front - back, oak);
  const y = 0.017;
  art.quad(left, y, front, right, y, front, right, y, back, left, y, back, tile(0, 1280, 1024, 768), white);
  box(x, h, front * 0.5, 2 * half + 0.12, 0.1, 1.04, dark);
  box(x, 0, front * 0.5, 2 * half + 0.12, 0.024, 1.04, leather);
  const bricks = tile(1024, 1536, 1024, 512);
  for (const side of [-1, 1]) {
    const wall = side < 0 ? left : right;
    const post = x + side * half;
    const bay = (post + wall) / 2;
    // Deep jambs, brass kick plates and an illuminated surround on the street.
    box(post, 0, front / 2, 0.042, h, 1.02, oak);
    box(post - side * 0.024, 0, front / 2, 0.012, 0.29, 1.02, copper);
    for (const d of [-0.8, -0.31, 0.16]) box(post, 0, d, 0.054, h, 0.038, d > 0 ? red : gold);
    box(bay, 0, front + 0.04, Math.abs(post - wall), top, 0.084, dark);
    art.quad(wall, 1, front - 0.012, post, 1, front - 0.012, post, top, front - 0.012, wall, top, front - 0.012, bricks, [0.69, 0.6, 0.65]);
    box(bay, 0, front - 0.03, Math.abs(post - wall), 1.06, 0.11, oak);
    box(bay, 1.01, front - 0.05, Math.abs(post - wall), 0.052, 0.141, gold);
    box(wall, 0, -6.87, 0.14, 1.012, 12.08, oak);
    for (const level of [0.08, 0.89, 1.012, top - 0.145]) {
      box(wall, level, -6.87, 0.2, 0.043, 12.08, level < 0.2 ? dark : copper);
    }
    for (let i = 0; i < 22; i++) box(wall, 0.1, front - i * 0.56, 0.18, 0.78, 0.044, copper);
    for (let i = 0; i < 3; i++) {
      const z = back + i * (front - back) / 3, z1 = z + (front - back) / 3;
      art.quad(wall, 1, z, wall, 1, z1, wall, top, z1, wall, top, z, bricks, white);
    }
    // The folds continue down into the wings.
    const edge = x + side * 3.95;
    art.quad(edge, 0, back, wall, 0, back, wall, top, back, edge, top, back,
      tile(1024, 768, 340, 768), [0.42, 0.32, 0.44]);
    // A line of sconces with pleated shades and framed prints over the oak panelling.
    for (let i = 0; i < 5; i++) {
      const z = -1.69 - i * 2.19;
      const xx = wall - side * 0.162;
      box(xx, 1.63, z, 0.16, 0.55, 0.1, copper);
      stem(xx, 1.87, z, 0.19, 0.34, amber, 0.13, 12);
      stem(xx, 1.85, z, 0.198, 0.03, gold);
      lights.halo([xx - side * 0.17, 2, z], 0.66, [0.26, 0.107, 0.04]);
      if (i === 4 || (side === -1 && i !== 0)) continue;
      box(wall - side * 0.048, 1.18, z - 1.09, 0.075, 1.51, 1.04, gold);
      const xp = wall - side * 0.091, z0 = z - 1.09 - side * 0.477, z1 = z - 1.09 + side * 0.477;
      art.quad(xp, 1.219, z0, xp, 1.219, z1, xp, 2.65, z1, xp, 2.65, z0, tile(512 * i, 0, 512, 768), [0.72, 0.59, 0.55]);
    }
    {
      const a = x + side * 1.67;
      box(a, 1.12, front - 0.036, 1.01, 1.47, 0.09, gold);
      art.quad(a + 0.454, 1.17, front - 0.1, a - 0.454, 1.17, front - 0.1,
        a - 0.454, 2.53, front - 0.1, a + 0.454, 2.53, front - 0.1, tile(side < 0 ? 0 : 1024, 0, 512, 768), white);
    }
  }
  box(x, h, front + 0.03, 2 * half + 0.09, top - h, 0.1, oak);
  box(x, h, 0.16, 2 * half, 0.039, 0.041, red);
  box(x, h + 0.12, front - 0.05, 1, 0.17, 0.08, dark);
  box(x, h + 0.16, front - 0.095, 0.74, 0.071, 0.02, [0.21, 2.3, 1.4]);

  // Floorboards on the low stage, folded velvet drapes with their brass rail and the neon club sign.
  const apron = STAGE.maxZ;
  box(x, 0, (back + apron) / 2, STAGE.maxX - STAGE.minX, RISER - 0.02, apron - back, oak);
  box(x, 0.14, apron, 7.94, 0.025, 0.06, copper);
  box(x, RISER - 0.073, apron + 0.014, 7.96, 0.029, 0.051, amber);
  const u = (a: number) => (a - left) * 1024 / (right - left);
  const boards = tile(u(STAGE.minX), 1280, u(STAGE.maxX) - u(STAGE.minX), (apron - back) * 768 / (front - back));
  art.quad(STAGE.minX, RISER, apron, STAGE.maxX, RISER, apron,
    STAGE.maxX, RISER, back, STAGE.minX, RISER, back, boards, white);
  box(x, RISER - 0.026, apron, 7.935, 0.026, 0.036, copper);
  for (let i = 0; i < 96; i++) {
    const a = back + 0.15 + 0.074 * Math.cos(i * TAU / 4);
    const b = back + 0.15 + 0.074 * Math.cos((i + 1) * TAU / 4);
    const x0 = STAGE.minX + i * 7.92 / 96, x1 = x0 + 7.92 / 96;
    const u0 = (1028 + i * 1016 / 96) / 2048, u1 = u0 + 1016 / 96 / 2048;
    art.quad(x0, RISER, a, x1, RISER, b, x1, top, b, x0, top, a,
      [u0, 0.251, u1, 0.251, u1, 0.623, u0, 0.623], white);
  }
  const neon = back + 0.38;
  box(x, 1.25, neon, 3.88, 1.95, 0.13, dark);
  art.quad(x - 1.88, 1.29, neon + 0.069, x + 1.88, 1.29, neon + 0.069,
    x + 1.88, 3.17, neon + 0.069, x - 1.88, 3.17, neon + 0.069, tile(0, 768, 1024, 512), [1.03, 0.74, 0.97]);
  for (const side of [-1, 1]) {
    const edge = x + side * 3.69;
    for (let i = 0; i < 6; i++) {
      const xc = edge + side * (i - 2.5) * 0.161;
      const foot = xc - side * 0.3;
      const waist = xc + side * 0.062;
      pipe([foot, RISER, back + 0.55], [waist, 1.54, back + 0.66], 0.15, i % 2 ? leather : oak, 0.093);
      pipe([waist, 1.54, back + 0.66], [foot, top, back + 0.55], 0.093, leather, 0.18);
    }
    box(edge, 1.53, back + 0.63, 1.024, 0.078, 0.332, gold);
    // Two-way speakers with recessed cones.
    const sx = x + side * 3.02;
    box(sx, RISER, -10.23, 0.62, 1.2, 0.55, dark);
    for (const [cy, r] of [[0.7, 0.251], [1.22, 0.131]]) {
      pipe([sx, cy, -9.96], [sx, cy, -9.925], r, steel, r * 0.93, 20);
      pipe([sx, cy, -9.924], [sx, cy, -9.946], r * 0.91, [0.032, 0.026, 0.04], 0.018, 20);
    }
  }
  // Spotlight rig, floor wedges at the foot of the curtains and a chrome microphone on a boom.
  pipe([left, 3.4, -8.92], [right, 3.4, -8.92], 0.053, dark);
  for (const i of [-3, -2, -1, 1, 2, 3]) {
    const sx = x + 0.93 * i;
    pipe([sx, 3.4, -8.92], [sx, 3.13, -8.92], 0.028, steel);
    pipe([sx, 3.23, -8.76], [sx, 3.0, -9.102], 0.128, dark, 0.158);
    pipe([sx, 3.0, -9.102], [sx, 2.99, -9.116], 0.115, i % 2 ? red : amber, 0);
    if (Math.abs(i) === 1) {
      lights.spot([sx, 2.99, -9.116], [MIC.x, RISER, MIC.z], [0.064, 0.04, 0.016]);
    }
    lights.halo([sx, 2.94, -9.14], 0.45, i % 2 ? [0.21, 0.018, 0.02] : [0.193, 0.088, 0.025]);
    box(sx, RISER, back + 0.48, 0.31, 0.1, 0.19, dark);
    box(sx, RISER + 0.101, back + 0.48, 0.24, 0.015, 0.117, red);
  }
  const mx = MIC.x + 0.2, mz = MIC.z + 0.49;
  disc(mx, RISER, mz, 0.19, 0.032, dark, 20);
  stem(mx, RISER, mz, 0.016, 1.36, steel);
  stem(mx, RISER + 0.95, mz, 0.026, 0.16, dark);
  pipe([mx + 0.09, RISER + 1.27, mz + 0.15], [mx - 0.16, RISER + 1.48, mz - 0.22], 0.012, dark);
  pipe([mx, 1.67, mz - 0.08], [mx - 0.2, 1.81, mz - 0.29], 0.023, dark, 0.04);
  pipe([mx - 0.165, 1.79, mz - 0.25], [mx - 0.21, 1.825, mz - 0.304], 0.051, steel, 0.038);


  // Cabaret tables, padded stools and candle lanterns, leaving the central aisle clear.
  for (const { x: a, z } of TABLES) {
    disc(a, 0.023, z, 0.26, 0.032, dark);
    stem(a, 0.035, z, 0.064, 0.66, copper, 0.039);
    disc(a, 0.669, z, 0.492, 0.05, gold, 24);
    disc(a, 0.717, z, 0.49, 0.014, oak, 24);
    disc(a, 0.736, z, 0.077, 0.021, copper);
    disc(a, 0.756, z, 0.056, 0.111, amber, 10);
    lights.halo([a, 0.82, z], 0.34, [0.58, 0.227, 0.056]);
    for (const side of [-1, 1]) {
      disc(a + 0.29 * side, 0.736, z + 0.14, 0.074, 0.006, gold, 10);
      disc(a + 0.29 * side, 0.744, z + 0.14, 0.044, 0.132, side < 0 ? leather : copper, 9);
      disc(a + 0.29 * side, 0.876, z + 0.14, 0.043, 0.008, [0.71, 0.47, 0.31], 9);
    }
  }
  for (const { x: a, z } of STOOLS) {
    disc(a, 0.023, z, 0.19, 0.031, dark);
    stem(a, 0.036, z, 0.06, 0.36, steel, 0.038);
    disc(a, 0.388, z, 0.237, 0.033, gold);
    stem(a, 0.422, z, 0.238, 0.024, [0.13, 0.013, 0.02], 0.25, 16);
    stem(a, 0.446, z, 0.25, 0.042, leather, 0.246, 16);
    stem(a, 0.488, z, 0.246, 0.031, leather, 0.215, 16);
    disc(a, 0.517, z, 0.216, 0.006, leather);
    // Brass foot ring.
    for (let j = 0; j < 16; j++) {
      const pt = (k: number): V => [a + Math.cos(TAU * k / 16) * 0.196, 0.153, z + Math.sin(TAU * k / 16) * 0.196];
      pipe(pt(j), pt(j + 1), 0.009, gold, 0.009, 5);
      if (!(j % 4)) pipe([a, 0.153, z], pt(j), 0.013, steel);
    }
  }

  // Back bar with two bottle shelves, the little mirrored strips and the brass foot rail.
  const middle = (BAR.minZ + BAR.maxZ) * 0.5;
  const length = BAR.maxZ - BAR.minZ;
  box(-1.94, 0, middle, 0.57, 1, length, oak);
  box(-1.94, 1, middle, 0.66, 0.09, length + 0.075, copper);
  box(-1.61, 0.97, middle, 0.02, 0.04, length, amber);
  for (let i = 0; i <= 18; i++) box(-1.635, 0, BAR.minZ + length * i / 18, 0.05, 0.96, 0.043, dark);
  pipe([-1.54, 0.16, BAR.minZ], [-1.54, 0.16, BAR.maxZ], 0.03, gold);
  for (const level of [1.32, 1.89]) {
    box(left + 0.115, level, middle - 0.4, 0.31, 0.086, 4.16, copper);
    box(left + 0.27, level, middle - 0.4, 0.021, 0.017, 4.08, amber);
    for (let i = 0; i < 20; i++) {
      if (i === 3 || i === 9 || i === 18) continue;
      const z = middle - 2.26 + i * 0.197, a = left + 0.16, h = rng.range(0.161, 0.24);
      const ink = rng.pick<RGB>([copper, [0.022, 0.103, 0.08], [0.268, 0.071, 0.024]]);
      stem(a, level + 0.088, z, 0.059, h, ink);
      stem(a, level + 0.088 + h, z, 0.059, 0.052, ink, 0.026);
      stem(a, level + 0.14 + h, z, 0.026, 0.082, ink);
      stem(a, level + 0.129, z, 0.06, 0.08, gold);
      disc(a, level + 0.222 + h, z, 0.029, 0.036, rng.pick([gold, leather]));
    }
  }
  // Coffer beams, little lamps down each side and strings passing over the aisle.
  for (const z of [-2.48, -5.51, -8.37, -12.01]) {
    box(x, 3.39, z, right - left, 0.23, 0.144, oak);
    if (z < -10) continue;
    for (let j = 0; j < 22; j++) {
      const point = (i: number): V => [left + (right - left) * i / 22, 3.39 - 0.54 * Math.sin(i * Math.PI / 22), z];
      const [a, b] = point(j);
      pipe(point(j), point(j + 1), 0.012, dark, 0.012, 4);
      if (!j) continue;
      stem(a, b - 0.071, z, 0.027, 0.062, gold, 0.019, 5);
      stem(a, b - 0.122, z, 0.046, 0.065, amber, 0.021, 6);
      stem(a, b - 0.16, z, 0.008, 0.038, amber, 0.046, 6);
      lights.halo([a, b - 0.116, z], 0.245, [0.62, 0.27, 0.08]);
    }
  }
  // Differentiate the faces of solid pieces in the fixed lighting of the room.
  const solid = g.build();
  const colours = solid.getAttribute('color');
  const normals = solid.getAttribute('normal');
  for (let i = 0; i < colours.count; i++) {
    if (colours.getX(i) >= 1 || colours.getY(i) >= 1) continue;
    const k = 0.56 + 0.27 * normals.getY(i) + 0.16 * normals.getX(i) + 0.13 * normals.getZ(i);
    colours.setXYZ(i, colours.getX(i) * k, colours.getY(i) * k, colours.getZ(i) * (0.7 * k + 0.35));
  }

  const ink = orbitAtlas(city.software);
  city.kitTextures.push(ink);
  const club = new THREE.Group();
  club.name = 'club-orbit';
  const add = (geo: THREE.BufferGeometry, map: THREE.Texture | null) => {
    geo.rotateY(frame.rot).translate(frame.x, CURB_H, frame.z);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, map }));
    mesh.matrixAutoUpdate = false;
    mesh.name = map ? 'orbit-prints' : 'orbit-room';
    club.add(mesh);
  };
  add(solid, null);
  add(art.build(), ink);
  const glows = lights.mesh();
  glows.geometry.rotateY(frame.rot).translate(frame.x, CURB_H, frame.z);
  glows.matrixAutoUpdate = false;
  club.add(glows);
  city.group.add(club);
  city.orbit = club;
}

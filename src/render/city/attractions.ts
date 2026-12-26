// The attractions' buildings and fittings (world/attractions.ts), drawn only: their colliders are the attractions'
// solids and the barn's garage walls. Hollister Farm: the barn over the garage it is (structures.ts draws its walls and
// roof slab) and the farmhouse's porch, in the county's farm kit (render/country/farms.ts), the barn's sign, the silo,
// the farm stand and the hay bales over the farm's kicker.
// All of it is one draw (see Atlas). Eternal Rest Cemetery is in cemetery.ts, but for its lettering.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attractionOf } from '../../world/attractions';
import { CURB_H } from '../../world/constants';
import { IDENTITY } from '../../world/frame';
import { rectCX } from '../../world/layout';
import { toPlan } from '../placed';
import { barn, farmPorch, tinBand, WHITE, type PorchSpec } from '../country/farms';
import { GeoBuilder, type RGB } from '../geo';
import { toTexture } from '../textures/misc';
import type { CityView } from './index';
import { buildCemeteryView } from './cemetery';
import { prism } from './rooftops';
import { Atlas, boxC, face, pitched, tri, type V } from '../country/parts';

// The parts live in a leaf module (country/parts.ts), which both this file and country/farms.ts import; re-exported for
// the city's other importers.
export { Atlas, boxC, face, pitched, tri, type V };

/** Hollister Farm's farmhouse porch: on the lot's kerb-high ground, its deck at the city's door sill, 1.6 m deep and one step down, so it ends 1.9 m out and its owner, 2.4 m out (FarmAnchors.porch), stands clear of it. */
export const HOLLISTER_PORCH: PorchSpec = { y0: CURB_H, depth: 1.6, deck: 0.3, high: 3.25, low: 2.95, inset: 1.2, steps: 1 };

export function buildAttractionViews(view: CityView): void {
  const L = view.world.layout;
  const g = new GeoBuilder(true);
  const atlas = new Atlas();
  const blank = atlas.band(8, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1024, 8);
  });
  const painted = new GeoBuilder(true);
  /** A board of w x h m, centred at (x, y, z) and facing (sin rot, cos rot), painted with the atlas band `v`. */
  const board = (v: [number, number], w: number, h: number, x: number, y: number, z: number, rot: number) => {
    const ax = Math.cos(rot) * (w / 2);
    const az = -Math.sin(rot) * (w / 2);
    painted.quad(x - ax, y - h / 2, z - az, x + ax, y - h / 2, z + az, x + ax, y + h / 2, z + az, x - ax, y + h / 2, z - az, [0, v[0], 1, v[0], 1, v[1], 0, v[1]], [1, 1, 1]);
  };

  // --- Hollister Farm
  const { anchors: farm, frame: farmFrame } = attractionOf(L, 'farm');
  const b = farm.barn;
  const gar = L.garages.find((q) => q.poi === 'farm_barn')!;
  // The barn as the county's are drawn (render/country/farms.ts): a gambrel roof and gables in ribbed tin over the
  // garage, white trim, the header over its doors to the lane, the loft door under its hay hood, a cupola on the ridge;
  // its name on the south wall to the gate.
  const tin = tinBand(atlas);
  barn(g, painted, tin, { barn: b, door: 'W' }, gar.height, gar.color, 0x5b5651, true);
  // The farmhouse as the county's wear theirs: corner boards, and a porch across its front at the door's sill (the city
  // draws its door and no porch of its own), shallow enough that its owner stands clear of its step.
  const house = L.buildings.find((q) => q.id === farm.house)!;
  const hr = house.rect;
  for (const x of [hr.minX, hr.maxX]) for (const z of [hr.minZ, hr.maxZ]) boxC(g, x - 0.12, CURB_H, z - 0.12, x + 0.12, house.height - 0.15, z + 0.12, WHITE);
  farmPorch(g, painted, tin, hr, 'S', HOLLISTER_PORCH, view.overhangs);
  board(atlas.board([['HOLLISTER FARM', 150, '#f3eadb']], '#6e1e16', 220), 9, 1.95, rectCX(b), 4.1, b.maxZ + 0.06, 0);
  // The silo: galvanised steel in bands, a domed cap and a ladder up its west side.
  const s = farm.silo;
  const steel: RGB = [0.66, 0.68, 0.7];
  prism(g, s.x, s.z, s.r, s.r, 0, s.height, 24, steel, false);
  for (let y = 2; y < s.height; y += 2.5) prism(g, s.x, s.z, s.r + 0.05, s.r + 0.05, y, y + 0.14, 24, [0.5, 0.52, 0.54], false);
  prism(g, s.x, s.z, s.r, s.r * 0.8, s.height, s.height + 1.1, 24, [0.72, 0.74, 0.76], false);
  prism(g, s.x, s.z, s.r * 0.8, 0, s.height + 1.1, s.height + 2.6, 24, [0.72, 0.74, 0.76], false);
  for (const dz of [-0.25, 0.25]) boxC(g, s.x - s.r - 0.15, 0, s.z + dz - 0.03, s.x - s.r - 0.09, s.height, s.z + dz + 0.03, [0.3, 0.3, 0.32]);
  for (let y = 0.4; y < s.height; y += 0.45) boxC(g, s.x - s.r - 0.15, y, s.z - 0.25, s.x - s.r - 0.11, y + 0.04, s.z + 0.25, [0.3, 0.3, 0.32]);
  // The farm stand by the gate: a plank counter, two posts and the sign.
  const st = { ...toPlan(farmFrame, farm.stand), rot: farm.stand.rot - farmFrame.rot };
  const wood: RGB = [0.48, 0.33, 0.2];
  boxC(g, st.x - 1.3, CURB_H, st.z - 0.5, st.x + 1.3, CURB_H + 1, st.z + 0.5, wood);
  for (const dx of [-1.5, 1.5]) boxC(g, st.x + dx - 0.07, CURB_H, st.z - 0.62, st.x + dx + 0.07, CURB_H + 3.3, st.z - 0.48, wood);
  board(atlas.board([['HOLLISTER FARM', 96, '#fbf3e2'], ['EST. 1952', 44, '#f2c14e'], ['NOT FOR SALE. NOT NOW. NOT EVER.', 56, '#fbf3e2']], '#3f5a2a', 280, '#fbf3e2'), 3.4, 0.95, st.x, CURB_H + 2.65, st.z - 0.46, st.rot);
  g.stand(farmFrame);
  painted.stand(farmFrame);

  // The hay-bale kicker: the ramp's slope under a skin of bales (its plate's texture), stacked bales down its sides.
  const r = L.ramps[farm.ramp]!;
  const fx = Math.sin(r.heading);
  const fz = Math.cos(r.heading);
  const sx = Math.cos(r.heading);
  const sz = -Math.sin(r.heading);
  const base = view.world.baseGround(r.x, r.z);
  const P = (along: number, side: number, h: number): V => [r.x + fx * along + sx * side, base + h, r.z + fz * along + sz * side];
  const hw = r.width / 2;
  const hl = r.length / 2;
  const [h0, h1] = atlas.hay();
  face(painted, P(-hl, -hw, 0.03), P(-hl, hw, 0.03), P(hl, hw, r.height + 0.01), P(hl, -hw, r.height + 0.01), [0, 1, 0], [1, 1, 1], [0, h0, 1, h0, 1, h1, 0, h1]);
  const straw: RGB = [0.78, 0.64, 0.33];
  tri(g, P(-hl, hw, 0), P(hl, hw, 0), P(hl, hw, r.height), [sx, 0, sz], straw);
  tri(g, P(-hl, -hw, 0), P(hl, -hw, 0), P(hl, -hw, r.height), [-sx, 0, -sz], straw);
  face(g, P(hl, -hw, 0), P(hl, hw, 0), P(hl, hw, r.height), P(hl, -hw, r.height), [fx, 0, fz], [0.72, 0.58, 0.3]);

  // --- Eternal Rest Cemetery
  g.stand(IDENTITY);
  painted.stand(IDENTITY);
  buildCemeteryView(view, (text, stone, w, h, x, y, z, rot) => {
    const px = Math.round((1024 * h) / w);
    const serif = 'Georgia, "Times New Roman", serif';
    board(stone ? atlas.board([[text, px * 0.72, '#33332f']], '#8f8f86', px, '', false, serif) : atlas.board([[text, px * 0.66, '#cfc6ad']], '#17181a', px, '', false, serif), w, h, x, y, z, rot);
  });

  painted.stand(attractionOf(L, 'cemetery').frame);

  // The buildings sample the atlas's white band; one geometry, one material, one draw (casting shadows: a few
  // pieces in two places, which cells would only split into more draws).
  const decor = g.build();
  const uv = decor.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, (blank[0] + blank[1]) / 2);
  const geo = mergeGeometries([decor, painted.build()], false)!;
  decor.dispose();
  // Repeating along u, so the barn's tin runs on along its roof; every band spans the atlas's width.
  const map = toTexture(atlas.canvas, true, false);
  map.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({
    map,
    emissiveMap: toTexture(atlas.glowCanvas, true, false),
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.4,
    vertexColors: true,
    roughness: 0.8,
  });
  view.materials.signs.push(mat);
  view.add(geo, mat, { shadow: true, split: false, name: 'attractions' });
}

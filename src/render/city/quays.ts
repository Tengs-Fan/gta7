// The market on its quay (world/quays.ts): stalls of weathered boards under striped cloths, each with goods of its own in
// crates on the counter and its prices on a slate. Three batches: the timber, what is painted or grown, and the slates.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { marketStalls } from '../../world/quays';
import { assets } from '../assets';
import { box, cyl, ModelBuilder } from '../furniture';
import { canvas, toTexture } from '../textures/misc';
import type { CityView } from './index';
import { scanned } from './houses';

const STRIPES = [0xa8323a, 0x2f5470, 0x3f7a4a, 0xc98a34, 0x7a3f6a, 0x2f7f7c];

type Heap = (b: ModelBuilder, rng: Rng, x: number, y: number, z: number) => void;

/** A crate's inside (m): along the counter, high, and out from it. */
const CRATE = { w: 0.56, h: 0.16, d: 0.4 } as const;
/** The crates stand tipped to the buyer by this much (rad). */
const TIP = 0.3;

const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry => new THREE.SphereGeometry(r, 6, 4).scale(sx, sy, sz).translate(x, y, z);

/** Round things of radius `r` heaped in a crate, two layers of them. */
const heap = (r: number, colors: readonly number[], squash = 1): Heap => (b, rng, x, y, z) => {
  const nx = Math.floor(CRATE.w / (2 * r));
  const nz = Math.floor(CRATE.d / (2 * r));
  for (const layer of [0, 1]) for (let i = 0; i < nx - layer; i++) for (let j = 0; j < nz - layer; j++) {
    if (layer && rng.next() < 0.25) continue;
    const at = (k: number, n: number, size: number) => ((k + 0.5) / (n - layer) - 0.5) * (size - layer * 2 * r) + rng.range(-0.15, 0.15) * r;
    b.add('goods', ball(r, x + at(i, nx, CRATE.w), y + CRATE.h - r * 0.7 + layer * r * 1.3, z + at(j, nz, CRATE.d), 1, squash, 1), rng.pick(colors), rng.range(0.82, 1.1));
  }
};
/** Long things laid side by side from the back of the crate to the front. */
const rows = (r: number, long: number, colors: readonly number[], flat = 1, tail = 1): Heap => (b, rng, x, y, z) => {
  const n = Math.floor(CRATE.w / (2 * r));
  for (const layer of [0, 1]) for (let i = 0; i < n - layer; i++) {
    const g = new THREE.CylinderGeometry(r * tail, r, long * rng.range(0.9, 1.05), 7).rotateX(Math.PI / 2).scale(1, flat, 1).rotateY(rng.range(-0.08, 0.08));
    b.add('goods', g.translate(x + ((i + 0.5 + layer / 2) / n - 0.5) * CRATE.w, y + CRATE.h - r * flat * 0.6 + layer * r * flat * 1.5, z), rng.pick(colors), rng.range(0.85, 1.1));
  }
};
/** Fish on ice, heads one way. */
const fish = (colors: readonly number[]): Heap => (b, rng, x, y, z) => {
  b.add('ice', box(CRATE.w, 0.06, CRATE.d, x, y + CRATE.h - 0.02, z), 0xdfeaf0);
  for (let i = 0; i < 5; i++) {
    const at = x + ((i + 0.5) / 5 - 0.5) * CRATE.w;
    const c = rng.pick(colors);
    b.add('goods', ball(0.05, at, y + CRATE.h + 0.035, z + rng.range(-0.02, 0.02), 0.8, 0.5, 3), c);
    b.add('goods', new THREE.ConeGeometry(0.045, 0.09, 4).rotateX(Math.PI / 2).scale(1, 0.3, 1).translate(at, y + CRATE.h + 0.03, z - 0.17), c, 0.8);
  }
};
const jars = (lid: number, colors: readonly number[]): Heap => (b, rng, x, y, z) => {
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
    const [px, pz] = [x + ((i + 0.5) / 5 - 0.5) * CRATE.w, z + ((j + 0.5) / 3 - 0.5) * CRATE.d];
    b.add('goods', cyl(0.042, 0.042, 0.11, 8, px, y + 0.08, pz), rng.pick(colors));
    b.add('lid', cyl(0.044, 0.044, 0.02, 8, px, y + 0.19, pz), lid);
  }
};
const flowers = (colors: readonly number[]): Heap => (b, rng, x, y, z) => {
  b.add('leaves', box(CRATE.w * 0.94, 0.1, CRATE.d * 0.9, x, y + CRATE.h, z), 0x3f6b34);
  for (let k = 0; k < 20; k++) b.add('goods', ball(rng.range(0.03, 0.05), x + rng.range(-0.26, 0.26), y + CRATE.h + rng.range(0.08, 0.2), z + rng.range(-0.18, 0.18), 1, 0.7, 1), rng.pick(colors), rng.range(0.85, 1.1));
};

/** What a stall sells: four crates' worth, and what its slate says. */
const TRADES: ReadonlyArray<{ name: string; prices: ReadonlyArray<readonly [string, string]>; goods: readonly Heap[] }> = [
  { name: 'FRUIT', prices: [['Apples', '3.50'], ['Oranges', '4.00'], ['Lemons', '.60 ea'], ['Pears', '3.80']], goods: [heap(0.042, [0xa82a22, 0xb8402a, 0x9a2420]), heap(0.045, [0xdb7a1e, 0xe08a2c]), heap(0.036, [0xe0c02e, 0xe8cc48], 0.9), heap(0.042, [0x9fae3c, 0xb0b04a], 1.15)] },
  { name: 'BREAD', prices: [['Sourdough', '6.50'], ['Baguette', '3.25'], ['Rye', '6.00'], ['Buns, six', '4.00']], goods: [heap(0.1, [0xa06a34, 0x8f5a2a], 0.6), rows(0.04, 0.44, [0xc08a48, 0xb07a3a], 0.8), rows(0.075, 0.3, [0x5e3a20, 0x6b4526], 0.8), heap(0.06, [0xc08a48, 0xca9a58], 0.65)] },
  { name: 'GREENS', prices: [['Cabbage', '2.50'], ['Carrots', '2.00'], ['Tomatoes', '4.50'], ['Corn', '.75 ea']], goods: [heap(0.09, [0x7d9a56, 0x8fae66, 0x6e8a4a], 0.85), rows(0.024, 0.3, [0xd0691c, 0xc85e18], 1, 0.4), heap(0.04, [0xb82a1c, 0xc43a22], 0.85), rows(0.034, 0.26, [0xd8b83a, 0x7f9a4a], 1, 0.6)] },
  { name: 'FISH', prices: [['Whitefish', '14.00'], ['Trout', '16.00'], ['Perch', '12.50'], ['Smoked', '19.00']], goods: [fish([0x9aa6ac, 0x8a979e]), fish([0x9c8f7c, 0xb0806c]), fish([0x8f9468, 0xa09a5a]), fish([0x9c6a34, 0x8a5a2a])] },
  { name: 'FLOWERS', prices: [['Tulips', '8.00'], ['Daisies', '6.00'], ['Asters', '7.00'], ['Mixed', '10.00']], goods: [flowers([0xc23a4a, 0xd86a7a, 0xe0b040]), flowers([0xf0ece0, 0xf4e8c0]), flowers([0x7a5aa0, 0x9a78b8]), flowers([0xd88a3a, 0xc23a4a, 0xf0ece0, 0x7a5aa0])] },
  { name: 'HONEY & JAM', prices: [['Honey', '12.00'], ['Maple', '15.00'], ['Cherry', '7.50'], ['Peach', '7.50']], goods: [jars(0xc8a24a, [0xb87a1c, 0xc98a28]), jars(0x2f3a30, [0x6e3a14, 0x7c4418]), jars(0xb03038, [0x6a1420, 0x7a1a28]), jars(0xe8e0d0, [0xd0843a, 0xd8944a])] },
];

/** The slate's size (m), and how its texture's cells lie: three across, two down. */
const SLATE = { w: 0.62, h: 0.74 } as const;

function slates(): THREE.Texture {
  const [w, h] = [340, 406];
  const [c, ctx] = canvas(w * 3, h * 2);
  TRADES.forEach(({ name, prices }, k) => {
    ctx.save();
    ctx.translate((k % 3) * w, Math.floor(k / 3) * h);
    ctx.fillStyle = '#23272a';
    ctx.fillRect(0, 0, w, h);
    // Wiped, not washed.
    const rng = new Rng(77 + k);
    for (let q = 0; q < 14; q++) {
      ctx.fillStyle = 'rgba(210,215,215,0.035)';
      ctx.fillRect(rng.range(-40, 200), rng.range(0, h), rng.range(80, 260), rng.range(8, 40));
    }
    ctx.fillStyle = '#ece8dc';
    ctx.textAlign = 'center';
    ctx.font = 'italic bold 50px Georgia, serif';
    ctx.fillText(name, w / 2, 66, w - 40);
    ctx.fillRect(40, 84, w - 80, 3);
    ctx.font = 'italic 38px Georgia, serif';
    prices.forEach(([what, price], q) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ece8dc';
      ctx.fillText(what, 26, 146 + q * 68, 175);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#f0d588';
      ctx.fillText(price, w - 26, 146 + q * 68, 110);
    });
    ctx.restore();
  });
  return toTexture(c, true, false);
}

/** A board: its grain along its longest side, from a place of its own in the scan (woodsiding009: eight boards to its height). */
function board(rng: Rng, w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = box(w, h, d);
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const size = [w, h, d];
  const long = size.indexOf(Math.max(w, h, d));
  const [u0, row] = [rng.next(), rng.int(0, 7)];
  for (let i = 0; i < p.count; i++) {
    const at = [p.getX(i), p.getY(i), p.getZ(i)];
    const out = [n.getX(i), n.getY(i), n.getZ(i)].findIndex((v) => Math.abs(v) > 0.5);
    const across = [0, 1, 2].find((a) => a !== long && a !== out)!;
    // (Within one board of the scan, whose laps would draw a line of shade along it.)
    uv.setXY(i, u0 + (out === long ? 0 : at[long]! / 1.7), (row + 0.5 + (at[across]! / size[across]!) * 0.72) / 8);
  }
  return g.translate(x, y, z);
}

/** The timber, the rest and the slate of a stall that sells TRADES[trade], its counter to +z. It is solid as world/quays.ts STALL says. */
function stallGeometry(trade: number, stripe: number, seed: number): [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry] {
  const rng = new Rng(seed);
  const wood = new ModelBuilder();
  const rest = new ModelBuilder();
  // Grey where the weather gets at it, browner under the cloth.
  const plank = (w: number, h: number, d: number, x: number, y: number, z: number, tone = 0xba9c92) => wood.add('board', board(rng, w, h, d, x, y, z), tone, rng.range(0.72, 1.08));
  const grey = 0xa6949c;
  for (const x of [-1.92, 1.92]) for (const [z, h] of [[-1.2, 2.3], [1.12, 2.62]] as const) plank(0.09, h, 0.09, x, h / 2, z, grey);
  for (const [z, y] of [[-1.2, 2.28], [1.12, 2.6]] as const) plank(4.1, 0.09, 0.07, 0, y, z, grey);
  for (let k = 0; k < 9; k++) plank(3.8, 0.215, 0.025, 0, 0.18 + k * 0.23, -1.2 + rng.range(-0.004, 0.004), grey);
  for (let k = 0; k < 5; k++) plank(0.025, 0.2, 2.2, 1.92, 0.18 + k * 0.215, -0.04, grey);
  for (let k = 0; k < 9; k++) plank(3.7, 0.03, 0.13, 0, 0.045, -1.05 + k * 0.155);
  for (let k = 0; k < 5; k++) plank(3.86, 0.035, 0.156, 0, 1.0, 0.38 + k * 0.162);
  for (let k = 0; k < 20; k++) plank(0.18, 0.95 + rng.range(0, 0.02), 0.022, -1.81 + k * 0.1905, 0.505, 1.09, grey);
  // The shelf at the back.
  plank(3.6, 0.03, 0.26, 0, 1.25, -1.05);

  /** An open crate of slats, what is in it heaped by `fill`, set down at (x, y, z) and tipped forward. */
  const crate = (x: number, y: number, z: number, tip: number, fill?: Heap) => {
    const place = new THREE.Matrix4().makeRotationX(tip).setPosition(x, y, z);
    const w = new ModelBuilder();
    const slat = (a: number, b: number, c: number, px: number, py: number, pz: number) => w.add('slat', board(rng, a, b, c, px, py, pz), 0xcaa68c, rng.range(0.8, 1.1));
    for (const s of [-1, 1]) for (const h of [0.045, 0.13]) {
      slat(CRATE.w + 0.03, 0.07, 0.012, 0, h, (s * CRATE.d) / 2);
      slat(0.012, 0.07, CRATE.d, (s * (CRATE.w + 0.02)) / 2, h, 0);
    }
    slat(CRATE.w, 0.012, CRATE.d, 0, 0.012, 0);
    wood.add('crate', w.build('crate').applyMatrix4(place), 0xcaa68c);
    if (!fill) return;
    const g = new ModelBuilder();
    fill(g, rng, 0, 0, 0);
    goods.push(g.build('goods').applyMatrix4(place));
  };
  const goods: THREE.BufferGeometry[] = [];
  const { goods: sells } = TRADES[trade]!;
  sells.forEach((fill, k) => crate(-1.42 + k * 0.7, 1.09, 0.72, TIP, fill));
  // More of the same on the ground beside the counter, and empties behind.
  const side = seed % 2 ? 1 : -1;
  crate(side * 1.5, 0.3, 1.42, TIP, sells[seed % 4]);
  crate(side * 1.5, 0.02, 1.42, 0);
  for (let k = 0; k < 3; k++) crate(1.5, 0.06 + k * 0.19, -0.85, 0);
  for (let k = 0; k < 9; k++) rest.add('paper', box(0.2, rng.range(0.08, 0.24), 0.16, -1.6 + k * 0.4, 1.36, -1.05), rng.pick([0xb99a72, 0xc9b18c, 0xe4dccb]), rng.range(0.85, 1));
  // The scale by the slate.
  rest.add('scale', box(0.26, 0.1, 0.26, 1.35, 1.07, 0.5), 0xb9bdc0);
  rest.add('pan', cyl(0.15, 0.1, 0.03, 12, 1.35, 1.14, 0.5), 0xd8dbdd);

  // The cloth, from the back beam down over the front one, and its valance.
  const [n, long] = [9, 3.02];
  for (let k = 0; k < n; k++) {
    const x = ((k + 0.5) / n - 0.5) * 4.3;
    const c = k % 2 ? 0xe9e3d4 : stripe;
    rest.add('cloth', new THREE.BoxGeometry(4.3 / n, 0.018, long).rotateX(-0.132).translate(x, 2.5, 0.12), c);
    rest.add('cloth', box(4.3 / n, 0.2, 0.014, x, 2.6, 1.615), c, 0.95);
    rest.add('cloth', new THREE.CylinderGeometry(4.3 / n / 2, 4.3 / n / 2, 0.014, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).scale(1, 0.45, 1).translate(x, 2.5, 1.615), c, 0.95);
  }

  // The slate hangs from the front beam at the counter's other end, in a frame.
  const [sx, sy, sz] = [side * -1.5, 2.08, 1.16];
  for (const s of [-1, 1]) {
    plank(SLATE.w + 0.08, 0.045, 0.035, sx, sy + (s * SLATE.h) / 2, sz);
    plank(0.045, SLATE.h, 0.035, sx + (s * (SLATE.w + 0.035)) / 2, sy, sz);
    rest.add('cord', box(0.012, 0.16, 0.012, sx + s * 0.22, sy + SLATE.h / 2 + 0.08, sz), 0x2a2622);
  }
  const slate = box(SLATE.w, SLATE.h, 0.015, sx, sy, sz).toNonIndexed();
  const uv = slate.getAttribute('uv');
  const face = slate.getAttribute('normal');
  // (Its back and edges in the plain slate between the lines.)
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = Math.abs(face.getZ(i)) > 0.5 && face.getZ(i) > 0 ? [uv.getX(i), uv.getY(i)] : [0.02, 0.5];
    uv.setXY(i, ((trade % 3) + u) / 3, (1 - Math.floor(trade / 3) + v) / 2);
  }
  const painted = rest.build('stall');
  const all = mergeGeometries([painted, ...goods], false);
  for (const g of [painted, ...goods]) g.dispose();
  return [wood.build('stall-timber'), all, slate];
}

export function buildQuays(view: CityView): void {
  const stalls = marketStalls(view.world.layout.plan);
  if (!stalls.length) return;
  const parts = stalls.map(({ x, z, rot }, k) => {
    // (They come in pairs across the lane, the six trades down either side of it.)
    const [row, side] = [k >> 1, k % 2] as const;
    const place = new THREE.Matrix4().makeRotationY(rot).setPosition(x, view.world.groundHeight(x, z), z);
    return stallGeometry((row + side * 3) % TRADES.length, STRIPES[(row * 5 + side * 2) % STRIPES.length]!, 100 + k).map((g) => g.applyMatrix4(place));
  });
  const [timber, rest, slate] = [0, 1, 2].map((q) => {
    const all = mergeGeometries(parts.map((p) => p[q]!), false);
    for (const p of parts) p[q]!.dispose();
    return all;
  }) as [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
  const plain = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const scan = !view.software && assets.has('tex.woodsiding009.albedo');
  view.add(timber, scan ? scanned('woodsiding009', 'gta7-stall-timber', view.buildingU, 0.95) : plain(), { shadow: true, name: 'market' });
  view.add(rest, plain(), { shadow: true, name: 'market-goods' });
  view.add(slate, new THREE.MeshStandardMaterial({ map: slates(), roughness: 0.9 }), { name: 'market-slates' });
}

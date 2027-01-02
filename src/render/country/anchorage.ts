// Two freighters on the hook off Southbank. One shared material and one draw per ship.
// The silhouette, watch lights and load lines survive at sea. The fine rigging and railings appear from a boat.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { WATER_Y } from '../../world/constants';
import { ANCHORAGE, CONTAINER_H, HATCH_RISE, SHIP_DRAFT, type Freighter } from '../../world/country/anchorage';
import { LodBatch } from '../city/kitLod';
import type { GeoBuilder, RGB } from '../geo';
import { block, face, strut, type V } from '../setPieceModels';
import type { CountryView } from './index';
import { shipPaint, strip, type ShipPaint } from './shipPaint';

const WHITE: RGB = [1, 1, 1], ENAMEL: RGB = [0.79, 0.78, 0.69], SHADE: RGB = [0.41, 0.46, 0.44];
const IRON: RGB = [0.036, 0.044, 0.055], GLASS: RGB = [0.022, 0.066, 0.091], SLATE: RGB = [0.094, 0.14, 0.15];
const GOLD: RGB = [0.92, 0.54, 0.145], RESCUE: RGB = [0.91, 0.129, 0.013];
const FREIGHT: RGB[] = [[0.51, 0.099, 0.042], [0.049, 0.14, 0.23], [0.5, 0.54, 0.49], [0.085, 0.28, 0.25], [0.27, 0.063, 0.037], [0.77, 0.45, 0.105]];

function drawShip(g: GeoBuilder, ship: Freighter, paint: ShipPaint, plates: ReturnType<ShipPaint['plating']>, near: boolean): void {
  const { half, side, deck, house, stations, bays, floors } = ship;
  const bulk = ship.kind === 'bulk';
  const plain = paint.light(0), rng = new Rng(half);
  const deckPaint: RGB = bulk ? [0.15, 0.077, 0.044] : [0.072, 0.16, 0.14];
  const stack: RGB = bulk ? [0.68, 0.115, 0.035] : [0.026, 0.22, 0.26];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: RGB, light = 0) =>
    block(g, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, color, light ? paint.light(light) : plain);
  const rod = (a: V, b: V, w: number, color = IRON) => strut(g, a, b, w, color, plain, false);
  const lamp = (x: number, y: number, z: number, color = 1, size = 0.45) => box(x, y, z, size, size, size, WHITE, color);

  // The knuckle below the transom gives way to nearly vertical sides midships and a raked, flaring bow.
  const end = stations[0]!, stem = stations[stations.length - 1]!;
  for (const s of [-1, 1]) {
    const towards: V = [0, 0, s];
    const u = (x: number) => (1 + s * x / half) / 2;
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1]!, b = stations[i]!;
      const pa: V = [a.top, a.y, s * a.width], pb: V = [b.top, b.y, s * b.width];
      const wa: V = [a.x, WATER_Y, s * a.w], wb: V = [b.x, WATER_Y, s * b.w];
      face(g, [a.x, WATER_Y - SHIP_DRAFT, s * a.w * 0.94], [b.x, WATER_Y - SHIP_DRAFT, s * b.w * 0.94], wb, wa, towards, bulk ? [0.27, 0.044, 0.019] : IRON, plain);
      face(g, wa, wb, pb, pa, towards, WHITE, strip(s > 0 ? plates.starboard : plates.port, u(a.top), u(b.top)));
      face(g, pa, pb, [b.top, b.y, 0], [a.top, a.y, 0], [0, 1, 0], deckPaint, plain);
      rod(pa, pb, 0.23, SLATE);
      if (!near) continue;
      rod([pa[0], a.y + 0.97, pa[2]], [pb[0], b.y + 0.97, pb[2]], 0.072, ENAMEL);
      const posts = Math.ceil((b.top - a.top) / 4);
      for (let j = 0; j < posts; j++) {
        const t = j / posts, x = a.top + t * (b.top - a.top), y = a.y + t * (b.y - a.y), z = s * (a.width + t * (b.width - a.width));
        rod([x, y, z], [x, y + 1, z], 0.065, SHADE);
      }
    }
    const p = s > 0 ? stem : end;
    face(g, [p.x, WATER_Y - SHIP_DRAFT, -p.w * 0.94], [p.x, WATER_Y - SHIP_DRAFT, p.w * 0.94], [p.x, WATER_Y, p.w], [p.x, WATER_Y, -p.w], [s, 0, 0], IRON, plain);
    face(g, [p.x, WATER_Y, -p.w], [p.x, WATER_Y, p.w], [p.top, p.y, p.width], [p.top, p.y, -p.width],
      [s, 0, 0], WHITE, s < 0 ? strip(plates.stern, 0, 1, 1) : strip(plates.starboard, 0.996, 1));
    if (near && s < 0) {
      rod([p.top, p.y + 0.97, -p.width], [p.top, p.y + 0.97, p.width], 0.072, ENAMEL);
      for (let i = -2; i <= 2; i++) rod([p.top, p.y, i * p.width / 2], [p.top, p.y + 0.97, i * p.width / 2], 0.072, SHADE);
    }
  }

  // The Salt Finch keeps her pilot ladder over the side away from town, with a lamp over it: wooden steps on two ropes.
  if (near && !bulk) {
    const [x, z] = [-39, -side - 0.16];
    for (const s of [-0.24, 0.24]) {
      rod([x + s, WATER_Y - 0.4, z], [x + s, deck + 0.2, z], 0.045, [0.42, 0.33, 0.2]);
      rod([x + s, deck + 0.2, z], [x + s, deck + 0.97, -side + 0.35], 0.045, [0.42, 0.33, 0.2]);
    }
    for (let y = WATER_Y + 0.05, i = 0; y < deck + 0.2; y += 0.34, i++) box(x, y, z, i % 7 === 4 ? 1.5 : 0.52, 0.045, 0.13, i % 7 === 4 ? RESCUE : [0.72, 0.53, 0.27]);
    lamp(x + 1.1, deck + 1.1, -side + 0.1, 1, 0.24);
  }
  // The forecastle and stern anchor lights. One hawse leads down to the chain, the other still holds its anchor.
  const fore = half * 0.86;
  box(fore, deck + 0.8, 0, 3, 1.45, 6, SLATE);
  rod([fore, deck + 2, 0], [fore, deck + 12, 0], 0.4, ENAMEL);
  rod([fore, deck + 9, -2.1], [fore, deck + 9, 2.1], 0.24, ENAMEL);
  rod([fore - 3.2, deck + 0.8, 0], [fore, deck + 8, 0], 0.25, SHADE);
  lamp(fore, deck + 12, 0, 1, 0.62);
  rod([-half + 1, deck + 0.6, 0], [-half + 1, deck + 6.4, 0], 0.23, ENAMEL);
  lamp(-half + 1, deck + 6.4, 0, 1, 0.58);
  const hawse = half * 0.904, pipeY = WATER_Y + 0.61 * (deck + 1.58 - WATER_Y);
  const chain: V = [hawse, pipeY, side * 0.47], anchor: V = [hawse + 4, WATER_Y - 2.5, side * 0.68];
  rod(chain, anchor, 0.19);
  if (near) {
    for (let j = 0; j <= 20; j++) {
      const t = j / 20;
      box(chain[0] + t * 4, pipeY + t * (anchor[1] - pipeY), chain[2] + t * (anchor[2] - chain[2]), j % 2 ? 0.33 : 0.19, 0.22, j % 2 ? 0.19 : 0.33, IRON);
    }
  }
  for (const s of [-1, 1]) {
    const z = side * 0.47 * s;
    box(hawse, pipeY - 0.36, z, 0.87, 0.72, 0.76, IRON);
    if (s < 0) {
      rod([hawse, pipeY, z], [hawse, pipeY - 2.4, z], 0.36);
      for (const d of [-1, 1]) rod([hawse + d * 1.12, pipeY - 1.52, z + d * 0.56], [hawse, pipeY - 2.4, z], 0.46);
    }
    for (const x of [-half + 4, -half + 27, -16, 18, half * 0.7]) {
      const away = (x < -half + 8 ? side * 0.7 : side * 0.92) * s;
      const y = deck + (x < -half + 8 ? 0.6 : 0);
      box(x, y, away, 0.2, 1.68, 0.2, SHADE);
      lamp(x, y + 1.68, away, 2, 0.53);
      if (near) box(x, y + 2.21, away, 0.67, 0.13, 0.67, SLATE);
      if (near) for (const dx of [1.2, 2.1]) box(x + dx, y, away, 0.46, 0.72, 0.46, IRON);
    }
  }

  function crane(x: number, raised: boolean): void {
    const y = deck + 6.6, head = y + 10.9;
    const tip = x + (raised ? 14.5 : 17.5), tipY = y + (raised ? 10.8 : 3.8);
    box(x, deck, 0, 3.1, 5.6, 3.1, SHADE);
    box(x, y - 1.4, 0, 3.9, 0.6, 3.9, IRON);
    box(x - 0.85, y - 0.8, 0, 5.25, 3.9, 3.7, GOLD);
    box(x + 1.82, y + 0.5, 0, 1.7, 2.6, 2.98, GOLD);
    box(x + 1.85, y + 1.4, 0, 1.76, 1.3, 3.06, GLASS);
    for (const s of [-1, 1]) {
      rod([x - 2.7, y + 2.8, 1.4 * s], [x - 1.5, head, 0.74 * s], 0.62, GOLD);
      rod([x + 1, y + 2.6, 1.4 * s], [x - 1.5, head, 0.74 * s], 0.54, GOLD);
      rod([x - 1.5, head, 0.72 * s], [tip, tipY, 0.42 * s], 0.124);
      if (near) {
        rod([x - 1.5, head - 0.45, 0.76 * s], [tip, tipY - 0.28, 0.42 * s], 0.067);
        rod([x + 5, y + (raised ? 3.4 : 0.85), 0.57 * s], [x, y - 0.7, 1.4 * s], 0.27, SHADE);
        for (let j = 0; j < 4; j++) box(x - 1.9, y + 0.44 + 0.25 * j, s * 1.87, 1.7, 0.125, 0.08, SLATE);
        box(x + 0.84, y + 1.76, 1.87 * s, 1.61, 1.06, 0.09, GLASS);
        box(x + 0.84, y + 2.79, 1.94 * s, 1.92, 0.15, 0.38, ENAMEL);
        lamp(x + 0.97, y + 0.13, 1.95 * s, 1, 0.36);
      }
    }
    // Box girder, narrowing to the sheave. The hoist is lashed on deck above the next hold.
    const foot: V = [x + 1.32, y, 0];
    rod(foot, [tip, tipY, 0], 1.14, GOLD);
    rod([x + 1.3, y - 0.78, 0], [tip, tipY - 0.2, 0], 0.64, GOLD);
    box(x - 1.5, head - 0.35, 0, 1.25, 0.94, 2.28, GOLD);
    box(tip, tipY - 0.72, 0, 1.12, 1.48, 1.48, IRON);
    rod([tip, tipY, 0], [tip, deck + HATCH_RISE, 0], 0.14);
    box(tip, deck + 2.2, 0, 0.75, 1.09, 0.75, GOLD);
    lamp(x - 1.5, head + 0.58, 0, 3, 0.49);
  }

  for (const [i, b] of bays.entries()) {
    const { x, length, tiers } = b;
    box(x, deck, 0, length, HATCH_RISE - 0.18, 2 * b.side, SLATE);
    box(x, deck + HATCH_RISE - 0.18, 0, length + 0.13, 0.18, 2 * b.side + 0.18, bulk ? [0.31, 0.098, 0.051] : IRON);
    if (bulk) {
      if (near) for (let j = -3; j <= 3; j++) box(x + j * 2.12, deck + HATCH_RISE, 0, 0.15, 0.09, 2 * b.side, deckPaint);
      if (i > 0) crane((x + bays[i - 1]!.x) / 2, i === 1);
      continue;
    }
    const a = x - length / 2, c = x + length / 2;
    for (let j = 0; j < tiers; j++) for (let k = 0; k < 6; k++) {
      const base = deck + HATCH_RISE + j * CONTAINER_H, top = base + CONTAINER_H;
      const z0 = (k - 3) * 2.44, z1 = z0 + 2.44;
      const color = rng.pick(FREIGHT);
      if (j === tiers - 1) face(g, [a, top, z0], [c, top, z0], [c, top, z1], [a, top, z1], [0, 1, 0], color, strip(paint.freight, 0, 0.75));
      if (k === 0 || k === 5) {
        const z = k ? z1 : z0;
        face(g, [a, base, z], [c, base, z], [c, top, z], [a, top, z], [0, 0, z], color, strip(paint.freight, 0, 0.75));
      }
      for (const s of [-1, 1]) {
        if (!near && (bays[i + s]?.tiers ?? 0) > j) continue;
        const at = s < 0 ? a : c;
        face(g, [at, base, z0], [at, base, z1], [at, top, z1], [at, top, z0], [s, 0, 0], color, strip(paint.freight, 0.75, 1));
      }
    }
  }

  // Stepped accommodation. The bridge is carried ahead of the funnel and projects out to the ship's sides.
  const bridge = deck + floors * 2.7;
  box(house - 0.5, deck, 0, 13, bridge - deck, 13.2, ENAMEL);
  for (let floor = 0; floor < floors; floor++) {
    const y = deck + 2.7 * floor;
    box(house - 0.8, y + 0.18, 0, 14.55, 0.27, 15, SHADE);
    for (const s of [-1, 1]) {
      box(house - 7, y + 0.47, 4.16 * s, 0.13, 2.02, 1.12, SHADE);
      box(house - 7.08, y + 1.41, 4.16 * s, 0.09, 0.52, 0.54, floor % 2 ? SLATE : GLASS, floor % 2 ? 2 : 0);
      box(house - 7, y + 1.23, 1.62 * s, 0.08, 0.95, 1.16, GLASS);
      // Different cabins stay dark on the two watches.
      for (let i = 0; i < 5; i++) {
        const lit = (i + floor * 2 + s + floors) % 4 === 0;
        box(house - 5 + i * 2.3, y + 1.23, s * 6.6, 1.06, 0.95, 0.09, lit ? SHADE : GLASS, lit ? 2 : 0);
        if (near) box(house - 5 + i * 2.3, y + 2.18, s * 6.68, 1.25, 0.09, 0.33, SHADE);
      }
      if (near) {
        rod([house - 8, y + 1.42, s * 7.43], [house + 6.45, y + 1.42, s * 7.43], 0.08, ENAMEL);
        for (let i = 0; i <= 5; i++) rod([house - 8 + 2.85 * i, y + 0.41, s * 7.43], [house - 8 + 2.85 * i, y + 1.42, s * 7.43], 0.075, ENAMEL);
      }
    }
    if (near) {
      rod([house - 8, y + 1.42, -7.43], [house - 8, y + 1.42, 7.43], 0.08, ENAMEL);
      for (const z of [-5, -2.5, 0, 2.5, 5]) rod([house - 8, y + 0.41, z], [house - 8, y + 1.42, z], 0.075, ENAMEL);
    }
    for (let i = -2; i <= 2; i++) box(house + 6, y + 1.1, 2.3 * i, 0.08, 1.12, 1.27, GLASS);
  }
  const wing = side - 0.32;
  box(house + 2.4, bridge, 0, 9.5, 0.42, wing * 2, ENAMEL);
  box(house + 2.4, bridge + 0.42, 0, 8.8, 1.04, 14.4, ENAMEL);
  box(house + 2.45, bridge + 1.46, 0, 8.86, 1.49, 14.44, GLASS);
  box(house + 2.55, bridge + 2.95, 0, 9.8, 0.34, 15.64, ENAMEL);
  for (let i = -4; i <= 4; i++) {
    box(house + 6.91, bridge + 1.46, 1.78 * i, 0.16, 1.49, 0.14, ENAMEL);
    if (i === 1 || i === -3) box(house + 6.89, bridge + 1.5, 1.78 * i + 0.89, 0.06, 1.4, 1.6, SLATE, 3);
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 5; j++) box(house - 1.92 + 2.15 * j, bridge + 1.46, 7.22 * s, 0.13, 1.49, 0.18, ENAMEL);
    box(house + 2.4, bridge + 0.42, s * wing, 9.48, 0.95, 0.21, ENAMEL);
    box(house + 6.99, bridge + 0.42, s * (wing + 7.2) / 2, 0.24, 0.95, wing - 7.2, ENAMEL);
    rod([house + 4, bridge - 3.3, 6.56 * s], [house + 4, bridge, (wing - 0.38) * s], 0.32, SHADE);
    lamp(house + 6.91, bridge + 1.35, s * wing, s > 0 ? 5 : 4);
    lamp(house - 2.14, bridge + 1.35, s * wing);
    box(house + 3.1, bridge - 0.22, s * (wing - 0.4), 1.61, 0.24, 0.41, WHITE, 1);

    // An orange enclosed lifeboat hung in paired davits below the bridge wing.
    const launch = s * (wing - 1.48), y = deck + 3;
    for (const d of [-1, 1]) {
      rod([house + d * 3.06, y - 2.8, s * 7.2], [house + d * 3.06, y + 2.9, launch], 0.34, ENAMEL);
      rod([house + d * 3.06, y + 2.9, launch], [house + d * 2.36, y + 1, launch], 0.1);
      rod([house + d * 3.12, y + 0.38, launch], [house + d * 2.09, y + 0.03, launch], 1.46, RESCUE);
    }
    box(house, y - 0.57, launch, 4.43, 1.4, 2.05, RESCUE);
    box(house - 0.46, y + 0.83, launch, 2.58, 0.83, 1.81, RESCUE);
    box(house - 0.46, y + 0.97, launch, 1.68, 0.49, 1.86, GLASS);
  }

  const roof = bridge + 3.29;
  // Funnel, exhausts and the flying bridge's radar tree.
  const funnel = house - 5.3;
  box(funnel, bridge - 0.85, 0, 4.8, 6.54, 5.8, stack);
  box(funnel, bridge + 3.33, 0, 4.87, 0.55, 5.87, ENAMEL);
  box(funnel - 0.32, bridge + 5.62, 0, 4.76, 1.5, 5.66, IRON);
  for (const s of [-1, 1]) {
    strut(g, [funnel - 0.4, bridge + 7, 1.23 * s], [funnel - 0.98, bridge + 8.12, 1.23 * s], 1.27, IRON, plain);
    if (near) for (let j = 0; j < 5; j++) box(funnel - 2.4, bridge + 1 + j * 0.3, 1.45 * s, 0.22, 0.17, 1.72, IRON);
  }
  const mast = house + 1.7;
  rod([mast, roof, 0], [mast, roof + 10.6, 0], 0.38, ENAMEL);
  for (const s of [-1, 1]) {
    rod([mast, roof, 2.3 * s], [mast, roof + 7.1, 0], 0.24, ENAMEL);
    rod([mast + 1.25, roof, 5.4 * s], [mast + 1.25, roof + 2.2, 5.4 * s], 0.24, SHADE);
    box(mast + 1.25, roof + 2.2, 5.4 * s, 1.37, 1.37, 1.37, ENAMEL);
    if (near) rod([mast, roof + 9.6, 0], [house + 6.7, roof, 6.1 * s], 0.064);
  }
  box(mast, roof + 4.2, 0, 0.33, 0.27, 8.1, SHADE);
  box(mast, roof + 7.2, 0, 0.27, 0.26, 5.6, ENAMEL);
  box(mast + 0.92, roof + 5.7, 0, 2.1, 0.3, 0.3, ENAMEL);
  box(mast + 1.72, roof + 5.98, 0, 0.41, 0.49, 4.2, WHITE);
  lamp(mast, roof + 10.55, 0, 4, 0.55);
}

export function buildAnchorage(view: CountryView): void {
  const paint = shipPaint(), batch = new LodBatch();
  for (const ship of ANCHORAGE) {
    const plates = paint.plating(ship);
    batch.open(0, 0);
    drawShip(batch.near, ship, paint, plates, true);
    drawShip(batch.far, ship, paint, plates, false);
    batch.stand(ship.frame);
  }
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, map: paint.atlas.texture(), emissiveMap: paint.atlas.texture(true), emissive: 0xffffff, roughness: 0.78,
  });
  view.city.materials.signs.push(material);
  view.addLod(batch, material, 'anchorage', true);
}

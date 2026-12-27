// Two generations of harbour engineering. Kiln Lane has a riveted through truss with an
// amber-lit lattice overhead. Keel Street's raked mast carries the deck on a fan of stays.
// Three opaque batches shared between spans, plus the light falling on the carriageway at night.
import * as THREE from 'three';
import { CURB_H, SEABED_Y, WATER_Y } from '../../world/constants';
import {
  KILN_PANELS, PORTAL_HEIGHT, WEST_SLAB, westRise, westSections, type WestBridge,
} from '../../world/country/westBridges';
import { KEEL_BRIDGE, KEEL_MAST, KILN_BRIDGE, WEST_BRIDGES, WEST_HALF } from '../../world/country/westCity';
import { PARAPET_H, PARAPET_T } from '../../world/layout';
import { GeoBuilder, type RGB } from '../geo';
import { block, strut, texel } from '../setPieceModels';
import { radialTexture } from '../textures/misc';
import type { CountryView } from './index';
import { Atlas, boxC, face, type V } from './parts';

const UV = texel(0, 0);
const WHITE: RGB = [1, 1, 1];
const STONE: RGB = [0.84, 0.85, 0.8];
const SHADE: RGB = [0.44, 0.48, 0.49];
const IRON: RGB = [0.046, 0.062, 0.071];
const HONEY: RGB = [0.94, 0.44, 0.053];
const OXIDE: RGB = [0.63, 0.093, 0.038];
const CLARET: RGB = [0.24, 0.036, 0.026];
const COPPER: RGB = [0.82, 0.197, 0.065];
const PORCELAIN: RGB = [0.82, 0.88, 0.84];
const INDIGO: RGB = [0.048, 0.119, 0.19];
const AQUA: RGB = [0.063, 0.399, 0.464];

function lettering(atlas: Atlas, south: boolean) {
  return atlas.band(192, c => {
    const colour = c.canvas.width === 1024;
    const field = colour ? (south ? '#124346' : '#1c394c') : '#000';
    const gold = colour ? '#ffc465' : '#ffb44e';
    c.fillStyle = field;
    c.fillRect(0, 0, 1024, 192);
    c.strokeStyle = south ? '#96d5bb' : '#98cede';
    c.lineWidth = 5;
    c.strokeRect(12, 12, 1000, 168);
    // The market's sawtooth roof against a setting sun, or the twin kiln chimneys.
    c.fillStyle = gold;
    c.beginPath();
    c.arc(101, 96, 61, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = field;
    if (south) {
      c.beginPath();
      c.moveTo(34, 110);
      for (const x of [34, 76, 118]) {
        c.lineTo(x + 42, 72);
        c.lineTo(x + 42, 110);
      }
      c.lineTo(160, 121);
      c.lineTo(34, 121);
      c.fill();
    } else {
      c.fillRect(51, 94, 100, 28);
      for (const x of [78, 111]) {
        c.fillRect(x, 57, 13, 49);
        c.fillRect(x - 3, 54, 19, 6);
      }
    }
    for (const y of [123, 134, 145]) c.fillRect(33, y, 134, 6);
    c.textAlign = 'center';
    c.fillStyle = '#fff4dc';
    c.font = 'bold 103px sans-serif';
    c.fillText(south ? 'SOUTHBANK' : 'KILN POINT', 582, 108, 743);
    c.font = 'bold 43px sans-serif';
    c.fillStyle = gold;
    c.fillText(south ? 'P U B L I C   M A R K E T' : 'C E D A R   H A R B O U R', 582, 157, 674);
    for (const x of [193, 924]) c.fillRect(x, 139, 46, 5);
  }, true);
}

function lights() {
  const atlas = new Atlas(512);
  const patch = (colour: string) => {
    const v = atlas.band(32, c => {
      c.fillStyle = colour;
      c.fillRect(0, 0, 1024, 32);
    }, true);
    return texel(0.5, (v[0] + v[1]) / 2);
  };
  return {
    atlas, geo: new GeoBuilder(), spill: new GeoBuilder(true), south: lettering(atlas, true), north: lettering(atlas, false),
    warm: patch('#ffda8f'), cool: patch('#daefff'), red: patch('#ff2910'), green: patch('#4cf9bf'),
  };
}
type Lights = ReturnType<typeof lights>;

/** Pools follow both the varying grade and the step up onto the sidewalks. Clipping them
 * at the two fascias keeps the spill out of the navigation channel when seen from a boat. */
function pool(lit: Lights, b: WestBridge, x: number, z: number, overhead = false): void {
  const radius = overhead ? 10.2 : 7.4;
  const tint: RGB = overhead ? [0.37, 0.205, 0.084] : b === KILN_BRIDGE ? [1, 0.51, 0.21] : [0.64, 0.84, 1];
  const u = (a: number) => 0.5 + (a - x) / (2 * radius);
  const v = (a: number) => 0.5 + (a - z) / (2 * radius);
  const roadL = b.x - WEST_HALF, roadR = b.x + WEST_HALF;
  westSections(b, (s, end) => {
    if (s >= z + radius || end <= z - radius) return;
    const strip = (left: number, right: number, h: number) => {
      const l = Math.max(x - radius, left), r = Math.min(x + radius, right);
      if (l >= r) return;
      const a = westRise(b, s) + h, c = westRise(b, end) + h;
      lit.spill.quad(l, a, s, l, c, end, r, c, end, r, a, s, [u(l), v(s), u(l), v(end), u(r), v(end), u(r), v(s)], tint);
    };
    strip(b.rect.minX, roadL, CURB_H + 0.009);
    strip(roadL, roadR, 0.031);
    strip(roadR, b.rect.maxX, CURB_H + 0.009);
  });
}

/** Pour marks and a dark algae band reaching a little above the waterline. */
function footing(g: GeoBuilder, a: V, b: V, out: V, color: RGB): void {
  const [x, y, z] = a, [u, h, v] = b;
  const s = (x + z) / 3, t = (u + v) / 3;
  const tide = WATER_Y + 0.28;
  face(g, [x, tide, z], [u, tide, v], b, a, out, color, [s, tide / 3, t, tide / 3, t, h / 3, s, y / 3]);
  face(g, [x, SEABED_Y, z], [u, SEABED_Y, v], [u, tide, v], [x, tide, z], out,
    [0.32, 0.38, 0.29], [s, -2, t, -2, t, tide / 3, s, tide / 3]);
}

function deck(view: CountryView, g: GeoBuilder, steel: GeoBuilder, lit: Lights, bridge: WestBridge): void {
  const kiln = bridge === KILN_BRIDGE;
  const paint = kiln ? CLARET : INDIGO;
  const trim = kiln ? COPPER : AQUA;
  const lamp = kiln ? lit.warm : lit.cool;
  const { x, rect: { minX, minZ, maxX, maxZ } } = bridge;
  // Cast the soffit, footways, fascias and kerbs at the same stations as the asphalt and collisions.
  westSections(bridge, (z, end, solid) => {
    const a = westRise(bridge, z), b = westRise(bridge, end);
    const strip = (l: number, y0: number, r: number, y1: number, out: V, color: RGB) => {
      const uv = l === r
        ? [z / 3, (a + y0) / 3, end / 3, (b + y0) / 3, end / 3, (b + y1) / 3, z / 3, (a + y1) / 3]
        : [l / 3, z / 3, l / 3, end / 3, r / 3, end / 3, r / 3, z / 3];
      face(g, [l, a + y0, z], [l, b + y0, end], [r, b + y1, end], [r, a + y1, z], out, color, uv);
    };
    if (!solid) {
      strip(minX, -WEST_SLAB, maxX, -WEST_SLAB, [0, -1, 0], SHADE);
      view.city.overhangs.add(minX, z, maxX, end, Math.min(a, b) - WEST_SLAB);
    }
    for (const side of [-1, 1]) {
      const edge = side < 0 ? minX : maxX;
      const kerb = x + side * WEST_HALF;
      strip(kerb, -0.01, kerb, CURB_H, [-side, 0, 0], STONE);
      strip(kerb, CURB_H, edge, CURB_H, [0, 1, 0], WHITE);
      if (solid) footing(g, [edge, a + CURB_H, z], [edge, b + CURB_H, end], [side, 0, 0], STONE);
      else strip(edge, -WEST_SLAB, edge, CURB_H, [side, 0, 0], STONE);
    }
  });
  for (const side of [-1, 1]) {
    // Module lengths divide the approach and channel evenly. No thin sliver at the crest.
    const edge = side < 0 ? minX : maxX;
    const rail = edge - side * PARAPET_T / 2;
    const count = Math.round((maxZ - minZ) / 3.6);
    const height = PARAPET_H + CURB_H;
    for (let k = 0; k <= count; k++) {
      const z = minZ + (maxZ - minZ) * k / count, a = westRise(bridge, z);
      boxC(steel, rail - 0.065, a + 0.14, z - 0.065, rail + 0.065, a + height, z + 0.065, paint);
      if (k === count) break;
      const end = minZ + (maxZ - minZ) * (k + 1) / count, b = westRise(bridge, end);
      const beam = (u: number, dy: number, w: number, c: RGB) => strut(steel, [u, a + dy, z], [u, b + dy, end], w, c, UV, false);
      beam(rail, 0.39, 0.074, paint);
      beam(rail, 0.74, 0.06, paint);
      beam(rail, height - 0.054, 0.108, trim);
      beam(edge, -0.42, 0.34, paint);
      if (k % 3 === 1) {
        const u = rail - side * 0.072;
        block(lit.geo, u - 0.027, a + 0.79, z - 0.06, u + 0.027, a + 1.045, z + 0.06, WHITE, lamp, 'yY');
      }
      if (k % 6 !== 3 || (kiln && z > bridge.north - 4 && z < bridge.south + 4)) continue;
      // Low shielded fixtures along the walk. The older span hangs its lamps on the truss.
      const tip = rail - side * 0.94;
      const h = a + 4.92;
      boxC(steel, rail - 0.078, a + 0.15, z - 0.078, rail + 0.078, h, z + 0.078, paint);
      strut(steel, [rail, h - 0.44, z], [tip, h, z], 0.112, trim, UV);
      boxC(steel, tip - 0.42, h - 0.11, z - 0.24, tip + 0.42, h + 0.014, z + 0.24, paint, true);
      block(lit.geo, tip - 0.35, h - 0.205, z - 0.19, tip + 0.35, h - 0.11, z + 0.19, WHITE, lamp, 'Y');
      pool(lit, bridge, tip - side * 0.94, z);
    }
  }
  for (const end of [-1, 1]) {
    const z = end < 0 ? bridge.north : bridge.south;
    const y = westRise(bridge, z) - WEST_SLAB;
    footing(g, [minX, y, z], [maxX, y, z], [0, 0, -end], SHADE);
    for (const side of [-1, 1]) {
      const u = x + side * 9.055;
      // Amber depth stripes against the concrete and red lights on the four channel ends.
      for (let i = 0; i < 6; i++) {
        const h = WATER_Y + 0.134 + i * 0.42;
        boxC(steel, u - 0.055, h, z + 1.15 * end - 0.53, u + 0.055, h + 0.42, z + 1.15 * end + 0.53, i % 2 ? IRON : HONEY);
      }
      block(lit.geo, u - 0.09, y + 0.31, z + 1.17 * end - 0.29, u + 0.09, y + 0.51, z + 1.17 * end + 0.29, WHITE, lit.red);
      const mid = (bridge.north + bridge.south) / 2;
      const p = mid + end * 1.12;
      const h = westRise(bridge, p);
      block(lit.geo, u - 0.1, h - 0.14, p - 0.42, u + 0.1, h + 0.078, p + 0.42, WHITE, lit.green);
    }
  }
}

/** At the single mast the two destinations share one backplate. */
function board(steel: GeoBuilder, lit: Lights, bridge: WestBridge, z: number, directions: number[]): void {
  const { x } = bridge;
  const y = westRise(bridge, z) + PORTAL_HEIGHT;
  const kiln = bridge === KILN_BRIDGE;
  const edge = kiln ? HONEY : AQUA;
  boxC(steel, x - 5.4, y, z - 0.31, x + 5.4, y + 2.05, z + 0.31, IRON, true);
  for (const h of [y, y + 2.03]) boxC(steel, x - 5.44, h, z - 0.35, x + 5.44, h + 0.062, z + 0.35, edge, true);
  for (const side of [-1, 1]) for (const d of [2.45, 4.85]) {
    const cx = x + side * d;
    boxC(steel, cx - 0.085, y + 2.05, z - 0.1, cx + 0.085, y + 2.91, z + 0.1, IRON);
  }
  for (const dir of directions) {
    const l = x + dir * 5.34, r = x - dir * 5.34, a = z - dir * 0.331;
    const [v, t] = dir > 0 ? lit.south : lit.north;
    lit.geo.quad(l, y + 0.068, a, r, y + 0.068, a, r, y + 2.02, a, l, y + 2.02, a, [0, v, 1, v, 1, t, 0, t]);
    if (kiln) {
      // Folded steel channels and tie bars exposed on the unlettered back of each board.
      const back = z + dir * 0.33;
      for (let i = -4; i <= 4; i++) {
        const u = x + 1.18 * i;
        boxC(steel, u - 0.06, y + 0.05, back - 0.08, u + 0.06, y + 2.04, back + 0.08, CLARET);
      }
      for (const h of [y + 0.4, y + 1.61]) boxC(steel, x - 5.39, h, back - 0.095, x + 5.39, h + 0.14, back + 0.095, OXIDE, true);
    }
  }
}

/** Pratt diagonals change direction at midspan. The deep end portals and the shallower
 * cross frames in between make a repeating rhythm on the drive through Kiln Lane. */
function kilnLane(steel: GeoBuilder, lit: Lights): void {
  const b = KILN_BRIDGE, { x, north, south } = b;
  const zAt = (i: number) => north + (south - north) * i / KILN_PANELS;
  const top = (i: number) => westRise(b, zAt(i)) + 10.1 + 1.9 * Math.sin(Math.PI * i / KILN_PANELS);
  const beam = (a: V, b: V, width: number, c: RGB) => strut(steel, a, b, width, c, UV, false);
  for (let i = 0; i <= KILN_PANELS; i++) {
    const z = zAt(i), y = westRise(b, z), h = top(i);
    const portal = i === 0 || i === KILN_PANELS;
    const w = portal ? 0.69 : 0.43;
    boxC(steel, x - 9.5, h - w, z - w / 2, x + 9.5, h, z + w / 2, OXIDE, true);
    boxC(steel, x - 9.5, h - w - 0.064, z - w / 2 - 0.075, x + 9.5, h - w, z + w / 2 + 0.075, CLARET, true);
    if (portal) board(steel, lit, b, z, [i ? -1 : 1]);
    for (const side of [-1, 1]) {
      const u = x + side * 9.3;
      const stem = portal ? 0.31 : 0.19;
      if (portal) {
        boxC(steel, u - 0.58, SEABED_Y, z - 0.58, u + 0.58, y + 0.18, z + 0.58, SHADE);
        boxC(steel, u - 0.57, y + 0.18, z - 0.57, u + 0.57, y + 0.49, z + 0.57, CLARET);
        boxC(steel, u - 0.5, y + 0.49, z - 0.5, u + 0.5, y + 0.64, z + 0.5, HONEY);
        boxC(steel, u - 0.19, h, z - 0.19, u + 0.19, h + 0.68, z + 0.19, CLARET);
        block(lit.geo, u - 0.14, h + 0.68, z - 0.14, u + 0.14, h + 1, z + 0.14, WHITE, lit.red);
      }
      // Recessed web, flange lips and end plates on both faces of the uprights.
      boxC(steel, u - stem + 0.04, y - 0.3, z - stem, u + stem - 0.04, h + 0.36, z + stem, CLARET);
      for (const dir of [-1, 1]) {
        const flange = u + dir * stem;
        boxC(steel, flange - 0.05, y - 0.34, z - stem - 0.052, flange + 0.05, h + 0.38, z + stem + 0.052, OXIDE);
        for (const plate of [y + 0.24, h - 0.25]) {
          const a = flange + dir * 0.073;
          boxC(steel, a - 0.03, plate - 0.6, z - 0.48, a + 0.03, plate + 0.6, z + 0.48, COPPER, true);
          for (const p of [-0.32, 0.32]) for (const q of [-0.41, 0.41]) {
            const sx = a + dir * 0.039, sy = plate + q, sz = z + p;
            face(steel, [sx, sy - 0.055, sz], [sx, sy, sz - 0.055], [sx, sy + 0.055, sz], [sx, sy, sz + 0.055], [dir, 0, 0], CLARET);
          }
        }
      }
      const knee = x + side * 6.43;
      beam([u, h - 3.1, z], [knee, h - 0.22, z], 0.29, OXIDE);
      beam([u, h - 2.34, z], [knee + side * 0.62, h - 0.22, z], 0.103, COPPER);
      const arm = u - side * 1.41;
      const ledge = y + 5.38;
      beam([u, ledge, z], [arm, ledge, z], 0.14, CLARET);
      beam([u, ledge - 0.93, z], [arm + side * 0.22, ledge, z], 0.1, OXIDE);
      boxC(steel, arm - 0.32, ledge - 0.14, z - 0.28, arm + 0.32, ledge + 0.09, z + 0.28, IRON, true);
      block(lit.geo, arm - 0.21, ledge - 0.38, z - 0.21, arm + 0.21, ledge - 0.14, z + 0.21, WHITE, lit.warm, 'Y');
      pool(lit, b, arm - side * 0.76, z);
      if (i === KILN_PANELS) continue;
      const z1 = zAt(i + 1), y1 = westRise(b, z1), h1 = top(i + 1);
      beam([u, h, z], [u, h1, z1], 0.69, OXIDE);
      beam([u, h + 0.37, z], [u, h1 + 0.37, z1], 0.14, COPPER);
      beam([u, y - 0.27, z], [u, y1 - 0.27, z1], 0.52, OXIDE);
      beam([u, h, z], [x - side * 9.3, h1, z1], 0.172, OXIDE);
      const forward = i < KILN_PANELS / 2;
      beam([u, forward ? h : y, z], [u, forward ? y1 : h1, z1], 0.306, OXIDE);
    }
    if (i < KILN_PANELS) {
      const next = zAt(i + 1);
      const mid = (z + next) / 2, h1 = (h + top(i + 1)) / 2;
      boxC(steel, x - 0.5, h1 - 0.14, mid - 0.32, x + 0.5, h1 + 0.16, mid + 0.32, CLARET, true);
      block(lit.geo, x - 0.38, h1 - 0.24, mid - 0.16, x + 0.38, h1 - 0.14, mid + 0.16, WHITE, lit.warm, 'Y');
      pool(lit, b, x, mid, true);
    }
  }
}

/** Twin raked blades on one bank. The long fan carries the navigation channel, the
 * shorter stays return to the solid approach. Nothing lands in the racing line. */
function keelStreet(steel: GeoBuilder, lit: Lights): void {
  const b = KEEL_BRIDGE, { x } = b;
  const z = KEEL_MAST, y = westRise(b, z);
  const mast = (side: number, h: number): V => [x + side * (9.6 - 0.094 * h), y + h, z - h * 0.221];
  for (const side of [-1, 1]) {
    const u = x + side * 9.6;
    boxC(steel, u - 0.86, SEABED_Y, z - 0.86, u + 0.86, y + 0.24, z + 0.86, SHADE);
    boxC(steel, u - 0.85, y + 0.24, z - 0.85, u + 0.85, y + 0.7, z + 0.85, INDIGO);
    boxC(steel, u - 0.79, y + 0.7, z - 0.79, u + 0.79, y + 0.88, z + 0.79, AQUA);
    const foot = mast(side, 0.68), peak = mast(side, 37);
    strut(steel, foot, peak, 1.235, PORCELAIN, UV);
    const edge = (v: V): V => [v[0] + side * 0.61, v[1], v[2]];
    strut(steel, edge(foot), edge(peak), 0.25, AQUA, UV);
    const [tx, h, tz] = peak;
    boxC(steel, tx - 0.75, h - 0.42, tz - 0.75, tx + 0.75, h + 0.29, tz + 0.75, INDIGO, true);
    block(lit.geo, tx - 0.55, h + 0.29, tz - 0.55, tx + 0.55, h + 0.54, tz + 0.55, WHITE, lit.cool);
    boxC(steel, tx - 0.14, h + 0.54, tz - 0.14, tx + 0.14, h + 1.78, tz + 0.14, INDIGO);
    block(lit.geo, tx - 0.137, h + 1.78, tz - 0.137, tx + 0.137, h + 2.14, tz + 0.137, WHITE, lit.red);
    // A fore and aft cable at every steel collar. The visible ferrules thicken the
    // last metre into the edge girder, just outside the handrail.
    for (let i = 0; i < 10; i++) {
      const pin = mast(side, 20.4 + i * 1.56);
      const [cx, cy, cz] = pin;
      boxC(steel, cx - 0.74, cy - 0.18, cz - 0.78, cx + 0.74, cy + 0.18, cz + 0.78, INDIGO, true);
      for (const dir of [-1, 1]) {
        const anchor = dir > 0 ? z + 13 + i * 9.38 : z - 15 - i * 5.15;
        const ax = x + side * 9.14, ay = westRise(b, anchor);
        const t = 1.78 / Math.hypot(cx - ax, cy - ay, cz - anchor);
        const cleat: V = [ax, ay, anchor];
        const end: V = [ax + (cx - ax) * t, ay + (cy - ay) * t, anchor + (cz - anchor) * t];
        boxC(steel, ax - 0.25, ay - 0.5, anchor - 0.42, ax + 0.25, ay + 0.23, anchor + 0.42, AQUA, true);
        strut(steel, cleat, end, 0.24, INDIGO, UV);
        strut(steel, end, pin, dir > 0 ? 0.126 : 0.15, PORCELAIN, UV, false);
      }
    }
    strut(steel, [u, y + 2.43, z], [x + side * 6.79, y + 10.1, z], 0.45, PORCELAIN, UV);
  }
  // A deep box girder between the blades, carried forwards to support the two faces of the sign.
  boxC(steel, x - 9.01, y + 9.57, z - 2.61, x + 9.01, y + 10.45, z + 0.38, PORCELAIN, true);
  boxC(steel, x - 8.8, y + 9.51, z - 2.65, x + 8.8, y + 9.78, z + 0.41, INDIGO, true);
  strut(steel, mast(-1, 35.91), mast(1, 35.91), 0.82, PORCELAIN, UV, false);
  board(steel, lit, b, z, [1, -1]);
}

export function buildWestBridges(view: CountryView): void {
  const slab = new GeoBuilder(true), steel = new GeoBuilder(true), lit = lights();
  for (const b of WEST_BRIDGES) deck(view, slab, steel, lit, b);
  kilnLane(steel, lit);
  keelStreet(steel, lit);
  const concrete = view.city.surface('concrete', 1, 3);
  concrete.vertexColors = true;
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.51, metalness: 0.19 });
  const signs = new THREE.MeshStandardMaterial({ map: lit.atlas.texture(), emissiveMap: lit.atlas.texture(true), emissive: 0xffffff });
  view.city.materials.signs.push(signs);
  view.city.kitTextures.push(signs.map!, signs.emissiveMap!);
  view.add(slab.build(), view.city.wet.patch(concrete), { name: 'southbank-decks', shadow: true, split: false });
  view.add(steel.build(), view.city.wet.patch(metal), { name: 'southbank-steel', shadow: true, split: false });
  view.add(lit.geo.build(), signs, { name: 'southbank-lights', receive: false, split: false });
  const map = radialTexture(t => (1 - t * t) ** 2.5);
  view.city.kitTextures.push(map);
  const spill = new THREE.MeshBasicMaterial({ map, transparent: true, vertexColors: true, blending: THREE.AdditiveBlending,
    depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, opacity: 0 });
  view.add(lit.spill.build(), spill, { name: 'southbank-lamp-spill', receive: false, split: false });
  view.city.detailed({
    update() {
      const night = view.city.nightU.night.value;
      spill.visible = night > 0.01;
      spill.opacity = 0.119 * night;
    },
  });
}

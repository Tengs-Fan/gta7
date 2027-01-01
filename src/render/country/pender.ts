import * as THREE from 'three';
import { CLUB_BACK, CLUB_TOP, CLUB_WALLS, COURT, COURT_ROOFS, GATE, PADDLERS, PENDER_CAFE, PENDER_SHOPS, shopTop, type Shop } from '../../world/country/pender';
import { CURB_H } from '../../world/constants';
import { frameAt, type Frame } from '../../world/frame';
import { GeoBuilder, type RGB, scaleRgb } from '../geo';
import { tube } from '../city/parks';
import { prism } from '../city/rooftops';
import { radialTexture } from '../textures/misc';
import type { CountryView } from './index';
import { boxC, face, type V } from './parts';
import { LAMP_ROWS, LAMP_SPACING } from './paddlers';
import { withGrime } from '../city/shopKit';
import { hashInts } from '../../world/layout';
import { brickOf, StreetKit, weathered } from './westFronts';
import { ARCADE_SIGN, BRICK, GATE_PANEL, PENDER_PAINT, RECEIVER_PANEL, SIDE_PANEL, banner, fascia, goods, menu, penderArt, region, sash, wallPrint } from './penderArt';

const paper: RGB = [1, 1, 1], amber: RGB = [1, 0.48, 0.08], coral: RGB = [0.91, 0.084, 0.02];
const vermilion: RGB = [0.46, 0.034, 0.015], green: RGB = [0.018, 0.119, 0.094];
const brass: RGB = [0.78, 0.42, 0.074], cream: RGB = [0.74, 0.63, 0.46], granite: RGB = [0.195, 0.17, 0.14];
const charcoal: RGB = [0.041, 0.038, 0.035], up: V = [0, 1, 0];
const coats: RGB[] = [[0.52, 0.25, 0.18], [0.75, 0.60, 0.37], [0.31, 0.13, 0.1], [0.17, 0.33, 0.29], [0.7, 0.52, 0.36]];
type Panel = ReturnType<typeof fascia>;
/** What the street kit puts in each shop's window (westFronts.ts WINDOW), by the order of PENDER_SHOPS. */
const TRADES = ['bakery', 'records', 'plants', 'coffee', 'market', 'noodles', 'books', 'vintage', 'optical', 'market', 'print', ''];
/** The top of the shop fronts and the foot of the brickwork over them (m), and how far back the kit's doorways reach. */
const FRONT_TOP = 4.72, WALL_FOOT = 4.86, DOORWAY = 1.6;

class Pender {
  readonly shell = new GeoBuilder(true, false, 'no-uv');
  readonly print = new GeoBuilder(true);
  readonly silk = new GeoBuilder(true, false, 'no-uv');
  readonly light = new GeoBuilder(true);

  constructor(private readonly kit: StreetKit | null) {}

  stand(f: Frame) {
    for (const g of [this.shell, this.print, this.silk, this.light]) g.stand(f);
    this.kit?.stand(f);
  }

  /** The brick of a shop-house on its four sides, its real shop front and its name on a painted board (with the kit). */
  house(b: Shop, r: number, d: number, h: number, paint: RGB) {
    const kit = this.kit!, id = b.index, club = b === PADDLERS, g = this.shell;
    const { kind, color } = brickOf([[1.05, 0.72, 0.6], [1.35, 1.25, 1.05], [0.7, 0.5, 0.42], [1, 0.9, 0.85], [1.3, 1.1, 0.9]][id % 5] as unknown as RGB);
    const seed = hashInts(id, 0x9e4d), top = h - 0.55;
    kit.wall(kind, [-r, -0.02], [r, -0.02], WALL_FOOT, top, seed, color, b.floors);
    if (id < 9) kit.wall(kind, [r, -d], [-r, -d], WALL_FOOT, top, seed ^ 0x51, color, b.floors);
    else kit.wall(kind, [r, -d], [-r, -d], 12.03, top, seed ^ 0x51, color);
    const [west, east] = [[0, 3, 5, 7, 9].includes(id), [2, 4, 6, 8, 11].includes(id)];
    for (const s of [-1, 1]) {
      const x = s * r;
      const [p, q]: [readonly [number, number], readonly [number, number]] = s > 0 ? [[x, -0.02], [x, -d]] : [[x, -d], [x, -0.02]];
      if (s === -b.side ? west : east) kit.wall(kind, p, q, WALL_FOOT, top, seed ^ (s + 9), color, b.floors);
      else kit.blank(kind, p, q, WALL_FOOT, top, color);
      if (!club && !this.arcade(id, s, b)) kit.blank(kind, p, q, 0, WALL_FOOT, color);
      if (this.arcade(id, s, b)) {
        // Both walls of the walk-through are shops from end to end.
        const n = 3, run = (d - 0.5) / n;
        for (let k = 0; k < n; k++) {
          const at = (t: number) => (s > 0 ? -0.25 - t : -d + 0.25 + t);
          const u = x - s * 0.16;
          kit.shop({ ax: u, az: at(run * k + 0.1), bx: u, bz: at(run * (k + 1) - 0.1), y0: CURB_H, y1: 4.1, gap: 1, seed: hashInts(seed, s, k) }, null, seed + s, k, false);
        }
        for (let k = 0; k <= n; k++) boxC(g, x - s * 0.13 - 0.15, 0, -d + 0.25 + run * k - 0.13, x - s * 0.13 + 0.15, 4.2, -d + 0.25 + run * k + 0.13, paint);
        boxC(g, x - 0.28, 4.1, -d, x + 0.06, WALL_FOOT, -0.02, paint, true);
      }
    }
    if (club) return;
    kit.shop({ ax: -r + 0.3, az: -0.16, bx: r - 0.3, bz: -0.16, y0: CURB_H, y1: FRONT_TOP, gap: 1, seed }, TRADES[id]!, seed, 0, id % 3 !== 1 && id !== 0 && id !== 3);
    for (const s of [-1, 1]) boxC(g, s * (r - 0.15) - 0.15, 0, -DOORWAY, s * (r - 0.15) + 0.15, WALL_FOOT, 0.02, paint);
    boxC(g, -r, FRONT_TOP, -0.5, r, WALL_FOOT, 0.06, paint, true);
    const half = Math.min(2.9, r - 0.45), high = (half * 2 * 112) / 512;
    boxC(g, -half - 0.06, 4.1 - high / 2 - 0.05, -0.1, half + 0.06, 4.1 + high / 2 + 0.05, 0.09, scaleRgb(paint, 0.6), true);
    this.sign(fascia(id), 0, 4.1 - high / 2, 0.1, half * 2, high);
  }

  /** Whether a shop's side (1 its own right) opens on the arcade. */
  arcade(id: number, s: number, b: Shop): boolean {
    return (s === -b.side ? [3, 7] : [2, 6]).includes(id);
  }

  // Local +z is the outward normal of the shop. Signs are readable from either side.
  sign(cell: Panel, x: number, y: number, z: number, w: number, h: number, direction = 1, tint: RGB = paper) {
    const l = x - direction * w / 2, r = x + direction * w / 2;
    face(this.print, [l, y, z], [r, y, z], [r, y + h, z], [l, y + h, z], [0, 0, direction], tint, region(cell));
  }

  pool(x: number, z: number, width: number, depth: number, c: RGB) {
    this.light.flat(x - width / 2, z - depth / 2, x + width / 2, z + depth / 2, CURB_H + 0.028, { kind: 'unit' }, c);
  }

  lantern(x: number, y: number, z: number, r: number) {
    const g = this.shell;
    const ring = [0.53, 0.84, 1, 1, 0.84, 0.53];
    for (let i = 0; i < ring.length - 1; i++) {
      const h = y + (i - 2.5) * r * 0.45;
      prism(this.silk, x, z, r * ring[i]!, r * ring[i + 1]!, h, h + r * 0.45, 10, i === 2 ? [1, 0.19, 0.035] : coral, false);
    }
    for (const d of [-1, 1]) {
      const h = y + d * r * 1.15;
      prism(g, x, z, r * 0.56, r * 0.56, h - r * 0.15, h + r * 0.15, 8, brass);
    }
    prism(this.silk, x, z, r * 0.21, r * 0.08, y - r * 2.02, y - r * 1.23, 5, amber);
  }

  // The ridge rises a little at the ends. The eaves sweep up faster and
  // overhang the ridge. Each cap tile follows the pitch of the sheet below it.
  roof(x: number, y: number, z: number, w: number, d: number) {
    const g = this.shell, n = Math.ceil(w / 0.17);
    for (const side of [-1, 1]) {
      const tile = (i: number, t: number): V => {
        const u = i * 2 / n - 1, eave = u ** 6;
        return [x + u * w * (0.81 + 0.19 * t), y + 0.72 * d * (1 - t) ** 2 + (0.22 + 0.62 * t) * eave,
          z + side * t * d * (1 + eave * 0.16)];
      };
      for (let i = 0; i < n; i++) {
        const a = tile(i, 1), b = tile(i + 1, 1);
        for (let j = 0; j < 3; j++) {
          const t = j / 3, u = t + 1 / 3;
          const p = tile(i, t), q = tile(i, u), r = tile(i + 1, u), s = tile(i + 1, t);
          face(g, p, q, r, s, up, j === 2 ? [0.04, 0.28, 0.2] : green);
          face(g, p, q, r, s, [0, -1, 0], [0.061, 0.023, 0.009]);
          tube(g, p, q, 0.068, 0.068, 5, i % 6 ? [0.068, 0.28, 0.23] : brass);
        }
        tube(g, a, b, 0.1, 0.1, 6, brass);
        if (side === 1) tube(g, tile(i, 0), tile(i + 1, 0), 0.14, 0.14, 6, brass);
      }
      if (side > 0) {
        const [tx, ty, tz] = tile(n, 0);
        prism(g, tx, tz, 0.24, 0.04, ty, ty + 0.62, 7, brass);
        prism(g, 2 * x - tx, tz, 0.24, 0.04, ty, ty + 0.62, 7, brass);
      }
    }
    boxC(g, x - w * 0.88, y - 0.21, z - d * 0.74, x + w * 0.88, y + 0.06, z + d * 0.74, vermilion, true);
  }

  gate() {
    const g = this.shell;
    for (const side of [-1, 1]) {
      for (const column of [GATE.main, GATE.wing]) {
        const at = side * column, inner = column === GATE.main;
        const r = inner ? 0.31 : 0.22, h = inner ? 8.94 : 5.92;
        prism(g, at, 0, r, r, CURB_H, h, 12, vermilion);
        prism(g, at, 0, r + 0.17, r + 0.11, CURB_H, 1.14, 8, granite);
        for (const cy of [1.15, 1.3, 3.98, h - 2.6, h - 1.28]) {
          prism(g, at, 0, r + 0.052, r + 0.052, cy, cy + 0.077, 10, brass);
        }
        // Interlocking brackets under each tier.
        for (let j = 0; j < 3; j++) {
          const t = 0.52 + j * 0.26, y = h - 1.02 + j * 0.26;
          boxC(g, at - t, y, -0.44, at + t, y + 0.126, 0.44, j === 1 ? cream : green, true);
          boxC(g, at - 0.31, y + 0.126, -t, at + 0.31, y + 0.26, t, j === 1 ? green : brass, true);
        }
        this.pool(at, 0, 6.2, 7.6, [0.26, 0.057, 0.014]);
      }
      const x = side * 8.31;
      this.roof(x, 6.15, 0, 2.74, 1.48);
      boxC(g, x - 2.05, 4.32, -0.31, x + 2.05, 5.97, 0.31, vermilion, true);
      for (const dir of [-1, 1]) {
        for (const dx of [-0.66, 0, 0.66]) {
          const u = x + dx, z = dir * 0.39;
          for (const s of [-1, 1]) {
            const mid: V = [u + s * 0.37, 5.17, z];
            tube(g, [u, 4.66, z], mid, 0.041, 0.041, 4, brass);
            tube(g, mid, [u, 5.68, z], 0.041, 0.041, 4, brass);
          }
        }
        this.lantern(side * 5.28, 7.2, 1.12 * dir, 0.48);
      }
    }
    this.roof(0, 9.23, 0, 7.8, 2.04);
    boxC(g, -6.62, GATE.clearance, -0.45, 6.62, 9.04, 0.45, green, true);
    for (const y of [6.57, 6.9, 8.8]) boxC(g, -6.76, y, -0.6, 6.76, y + 0.083, 0.6, brass, true);
    boxC(g, -3.49, 6.58, -0.82, 3.49, 8.96, 0.82, brass, true);
    for (const dir of [-1, 1]) {
      const z = dir * 0.88;
      this.sign(GATE_PANEL, 0, 6.69, z, 6.76, 2.13, dir);
      for (const x of [-5.28, 5.28]) tube(g, [x, 7.72, dir * 1.12], [x, 9.16, dir * 1.12], 0.039, 0.039, 5, brass);
      this.pool(0, dir * 2, 11, 7, [0.13, 0.052, 0.01]);
    }
    this.stand(frameAt(0, 0, GATE.x, GATE.z, -Math.PI / 2));
  }

  // The clubhouse uses the same brick, marquee and lantern batches as the
  // street. Its hand-painted rear wall is the inside of the regatta mural.
  clubhouse() {
    const g = this.shell;
    for (const wall of CLUB_WALLS) boxC(g, wall.minX, 0, wall.minZ, wall.maxX, CLUB_TOP, wall.maxZ, green);
    for (const x of [-3.02, 3.02]) {
      boxC(g, x - 0.12, 0, -0.55, x + 0.12, 3.3, 0.1, vermilion);
      for (const y of [0.29, 2.89, 3.09]) boxC(g, x - 0.138, y, -0.57, x + 0.138, y + 0.08, 0.12, brass);
      this.lantern(x * 0.83, 2.99, 0.44, 0.32);
    }
    boxC(g, -3.09, 3.25, -0.5, 3.09, 3.33, 0.06, brass, true);
    this.sign(wallPrint(-3296, -3257.8), -2.83, 1.36, CLUB_BACK + 0.038, 5.9, 1.89);
    this.sign(SIDE_PANEL, 2.67, 2.04, CLUB_BACK + 0.12, 4.98, 1.31);
    this.sign(RECEIVER_PANEL, 2.67, 1.245, -8.858, 1.42, 0.47);
    for (const z of LAMP_ROWS) {
      for (const x of LAMP_SPACING) {
        prism(g, x, z, 0.018, 0.018, 3.42, 3.62, 5, charcoal);
        this.lantern(x, 3.14, z, 0.276);
        this.pool(x, z, 4.4, 4.8, [0.136, 0.071, 0.017]);
      }
    }
    // Club colours and race pennants above the boat.
    for (let j = 0; j < 10; j++) {
      const z = -1.18 - 1.015 * j, u = -5.67;
      const tint = [amber, paper, coral][j % 3];
      face(this.print, [u, 1.85, z + 0.374], [u, 1.85, z - 0.374], [u, 2.91, z - 0.374], [u, 2.91, z + 0.374],
        [1, 0, 0], tint, region(banner(j)));
      tube(g, [u, 2.944, z - 0.45], [u, 2.944, z + 0.45], 0.027, 0.027, 5, brass);
    }
    this.pool(0, -0.9, 6, 4.1, [0.21, 0.118, 0.045]);
  }

  shop(b: Shop) {
    const g = this.shell, w = b.maxX - b.minX, d = b.maxZ - b.minZ, h = shopTop(b);
    const r = w / 2, id = b.index;
    const color = new THREE.Color(PENDER_PAINT[id]!);
    const kit = this.kit;
    const worn = (c: RGB) => (kit ? weathered(c, 0.78) : c);
    const paint = worn([color.r, color.g, color.b]);
    const stone = coats[id % coats.length]!, trim = worn(id % 3 === 1 ? green : cream);
    const windows = w < 9 ? 3 : 4;
    // Keep all ground floor openings behind the piers. Reveal the shelf backs
    // through the front, with a mullion, sill and lintel in front of the glass.
    const club = b === PADDLERS;
    if (kit) {
      // A dark core behind the brick: the sun must not shine through the rooms, and a doorway must have a back.
      const [l, e] = [-1, 1].map((s) => s * (this.arcade(id, s, b) ? r - DOORWAY : r - 0.05));
      if (!club) boxC(g, l!, 0, -d + 0.05, e!, WALL_FOOT, -DOORWAY, charcoal);
      boxC(g, -r + 0.05, club ? CLUB_TOP : 4.2, -d + 0.05, r - 0.05, h - 0.54, -0.07, charcoal, true);
      this.house(b, r, d, h, paint);
    } else {
      boxC(g, -r, club ? CLUB_TOP : 0, -d, r, h - 0.54, -0.41, scaleRgb(stone, 0.64), club);
      this.sign(BRICK, 0, 4.72, -0.065, w, h - 4.72, 1, stone);
    }
    if (club) this.clubhouse();
    for (let j = 0; j <= windows; j++) {
      if (kit && !club) break;
      if (club && j === 2) continue;
      const x = w * (j / windows - 0.5);
      boxC(g, Math.max(-r, x - 0.095), 0.1, -0.46, Math.min(r, x + 0.095), 3.48, 0, paint);
      if (j === windows || (club && j === 1)) continue;
      const u = x + w / windows / 2, span = w / windows - 0.19;
      if (j === 0) {
        boxC(g, u - span / 2, 0, -0.42, u + span / 2, 3.45, -0.15, paint);
        this.sign(goods(id), u, 0.63, -0.14, span - 0.41, 1.81, 1, [0.62, 0.65, 0.63]);
        boxC(g, u + 0.18, 0.97, -0.14, u + 0.23, 1.69, -0.056, brass, true);
      } else {
        this.sign(goods(id), u, 0.59, -0.225, span + 0.02, 2.38);
        boxC(g, u - span / 2, 0.13, -0.45, u + span / 2, 0.59, 0, paint);
        boxC(g, u - span / 2, 2.94, -0.45, u + span / 2, 3.37, -0.029, paint, true);
        boxC(g, u - span / 2, 0.56, -0.066, u + span / 2, 0.65, 0.044, brass);
      }
      boxC(this.silk, u - span / 2 + 0.13, 3.17, -0.15, u + span / 2 - 0.13, 3.26, -0.013, amber);
    }
    if (!kit || club) {
      boxC(g, -r, 3.32, -0.43, r, 4.86, 0.083, paint, true);
      this.sign(fascia(id), 0, 3.38, 0.092, Math.min(7.8, w - 0.25), 1.41);
    }
    for (let j = 0; j < b.floors; j++) {
      const y = 5.33 + 3.12 * j;
      boxC(g, -r, y - 0.39, -0.48, r, y - 0.18, 0.13, trim, true);
      for (let i = 0; i < windows && !kit; i++) {
        const x = w * ((i + 0.5) / windows - 0.5), lit = (i * 3 + j * 5 + id * 7) % 11;
        boxC(g, x - 0.72, y + 0.1, -0.12, x + 0.72, y + 2.35, 0.025, trim);
        this.sign(sash(lit % 4), x, y + 0.16, 0.035, 1.24, 2.11);
        boxC(g, x - 0.79, y + 0.033, -0.08, x + 0.79, y + 0.19, 0.17, cream, true);
      }
      // The recessed family balconies are set out in odd pairs. Use thin
      // lattice bars to leave a view through to the lit windows at night.
      if (id % 3 !== 2 && j % 2 === 0) {
        const run = w * 0.32;
        boxC(g, -run, y + 0.03, 0.05, run, y + 0.18, 1.03, trim, true);
        for (let n = -11; n <= 11; n++) {
          const x = n * run / 11;
          boxC(g, x - 0.023, y + 0.17, 0.94, x + 0.023, y + 1.19, 0.99, paint);
        }
        boxC(g, -run, y + 1.19, 0.89, run, y + 1.26, 1.04, paint, true);
      }
    }
    // The stepped crown and tank rooms vary in height along the row.
    for (const z of [0, -d + 0.32]) boxC(g, -r, h - 0.57, z - 0.53, r, h, z + 0.073, trim);
    for (const s of [-1, 1]) boxC(g, s * (r - 0.19) - 0.18, h - 0.56, -d, s * (r - 0.19) + 0.18, h, 0.01, trim);
    boxC(g, -1.95, h - 0.55, -d / 2 - 1.69, 1.95, h + 0.64, -d / 2 + 0.92, granite);
    boxC(g, -2.08, h + 0.64, -d / 2 - 1.81, 2.08, h + 0.76, -d / 2 + 1.03, charcoal);
    if (id % 2 === 0) boxC(g, -w / 5, h - 0.54, -0.36, w / 5, h + 0.6, 0.28, paint);
    if (id < 8) {
      const x = r - 0.44, bot = 5.48 + (id % 2) * 0.39;
      for (const cy of [bot + 0.32, bot + 4.03]) boxC(g, x - 0.04, cy, 0, x + 0.04, cy + 0.08, 1.35, charcoal, true);
      boxC(g, x - 0.13, bot, 0.56, x + 0.13, bot + 4.44, 1.82, paint, true);
      for (const dir of [-1, 1]) {
        const u = x + dir * 0.14;
        face(this.print, [u, bot, 1.19 + dir * 0.61], [u, bot, 1.19 - dir * 0.61],
          [u, bot + 4.44, 1.19 - dir * 0.61], [u, bot + 4.44, 1.19 + dir * 0.61],
          [dir, 0, 0], paper, region(banner(id)));
      }
    }
    // Dress the street corners and both walls of the walk-through arcade.
    for (const s of [-1, 1]) {
      const x = s * (r + 0.008);
      for (let j = 0; j < b.floors && !kit; j++) {
        const bottom = 4.95 + j * 3.12;
        for (let k = 0; k < 3; k++) {
          const a = -d * k / 3, z = -d * (k + 1) / 3;
          face(this.print, [x, bottom, a], [x, bottom, z], [x, bottom + 3.12, z], [x, bottom + 3.12, a], [s, 0, 0], stone, region(BRICK));
        }
      }
      const west = s === -b.side;
      if (!(west ? [0, 3, 5, 7, 9] : [2, 4, 6, 8, 11]).includes(id)) continue;
      const u = x + s * 0.015;
      // Side windows, sill stones and downpipes facing the lane or the water.
      for (let j = 0; j < b.floors && !kit; j++) {
        const y = 5.46 + 3.12 * j;
        for (let k = 1; k < 4; k++) {
          const z = -d * k / 4;
          face(this.print, [u, y, z + s * 0.6], [u, y, z - s * 0.6],
            [u, y + 2.05, z - s * 0.6], [u, y + 2.05, z + s * 0.6],
            [s, 0, 0], paper, region(sash((id + j + k * 2) % 4)));
          boxC(g, u - 0.085, y - 0.09, z - 0.72, u + 0.085, y + 0.055, z + 0.72, cream, true);
        }
      }
      prism(g, u, -d + 0.72, 0.074, 0.074, 0.2, h - 0.21, 6, charcoal);
      if (![2, 3, 6, 7].includes(id)) {
        boxC(g, u - 0.05, CURB_H, -d + 1.64, u + 0.05, 2.71, -d + 3.18, paint);
        boxC(g, u - 0.62, 2.69, -d + 1.51, u + 0.62, 2.86, -d + 3.31, trim, true);
        for (const k of [0.31, 0.41, 0.51, 0.61]) boxC(g, u - 0.052, 1.8, -d * k - 0.32, u + 0.052, 2.15, -d * k + 0.32, charcoal);
        continue;
      }
      if (kit) continue;
      for (let k = 0; k < 4; k++) {
        const z = -d * (k + 0.5) / 4, u = x + 0.02 * s;
        face(this.print, [u, 0.74, z + 1.51 * s], [u, 0.74, z - 1.51 * s],
          [u, 3.13, z - 1.51 * s], [u, 3.13, z + 1.51 * s], [s, 0, 0], paper, region(goods((3 * k + id) % 12)));
        boxC(g, u - 0.08, 0.47, z - 1.63, u + 0.08, 0.74, z + 1.63, cream, true);
        boxC(g, u - 0.34, 3.13, z - 1.63, u + 0.34, 3.3, z + 1.63, paint, true);
      }
    }
    if (club) {
      boxC(g, -4.91, 7.43, 0.08, 4.91, 10.15, 1.25, charcoal, true);
      this.sign(SIDE_PANEL, 0, 7.53, 1.27, 9.5, 2.52);
    }
    if (id >= 9) {
      this.sign(wallPrint(b.minX, b.maxX), 0, 0.75, -d - 0.026, w, 11.1, -1);
      boxC(g, -r, 0.14, -d - 0.12, r, 0.79, -d, granite);
      boxC(g, -r, 11.82, -d - 0.15, r, 12.03, -d + 0.12, cream, true);
      if (id === 10 && !kit) for (let j = 0; j < 4; j++) this.sign(sash(j), j * 2.5 - 3.75, 13.11, -d - 0.018, 1.26, 2.05, -1);
      for (const side of [-1, 1]) {
        const x = side * w * 0.34;
        boxC(g, x - 0.11, 11.93, -d - 0.61, x + 0.11, 12.03, -d, charcoal, true);
        boxC(this.silk, x - 0.23, 11.89, -d - 0.73, x + 0.23, 11.98, -d - 0.46, cream, true);
      }
    }
    const cx = (b.maxX + b.minX) / 2;
    this.pool(0, 1.6, w * 1.44, 9, [0.19, 0.09, 0.028]);
    this.stand(frameAt(0, 0, cx, b.side > 0 ? b.maxZ : b.minZ, b.side > 0 ? 0 : Math.PI));
  }

  cafe(index: number) {
    const { x, z, stand, canopy } = PENDER_CAFE[index]!;
    const g = this.shell, paint = index ? green : vermilion;
    boxC(g, stand.minX, CURB_H, stand.minZ, stand.maxX, 1.08, stand.maxZ, paint);
    boxC(g, stand.minX - 0.1, 1.08, stand.minZ - 0.06, stand.maxX + 0.1, 1.23, stand.maxZ + 0.06, cream, true);
    this.sign(menu(index), x, 0.31, stand.maxZ + 0.012, 2.61, 0.68);
    // A pastry tray and the stack of takeaway cups under the awning.
    for (const side of [-1, 1]) {
      boxC(g, x + side * 1.49 - 0.68, 1.23, z + 0.76, x + side * 1.49 + 0.68, 1.29, z + 1.38, charcoal);
      for (let n = -2; n <= 2; n++) for (const row of [0.92, 1.2]) {
        const u = x + side * 1.49 + n * 0.24, t = z + row;
        if (index && side === 1) {
          prism(g, u, t, 0.051, 0.074, 1.29, 1.47, 8, [0.52, 0.21, 0.084]);
          prism(g, u, t, 0.084, 0.072, 1.47, 1.49, 8, cream);
          prism(g, u, t, 0.006, 0.006, 1.49, 1.58, 4, coral);
        } else {
          prism(g, u, t, 0.077, 0.111, 1.29, 1.36, 8, [0.6, 0.24, 0.05]);
          prism(g, u, t, 0.083, index ? 0.048 : 0.08, 1.36, index ? 1.43 : 1.367, 8, amber);
        }
      }
      this.lantern(x + 2.77 * side, 2.91, canopy.maxZ - 0.21, 0.28);
    }
    for (let n = -8; n < 8; n++) {
      const l = x + n * 0.41, r = l + 0.41;
      const front = canopy.maxZ, back = canopy.minZ;
      const A: V = [l, 3.75, back], B: V = [r, 3.75, back], C: V = [r, 3.34, front], D: V = [l, 3.34, front];
      face(g, A, B, C, D, up, n % 2 ? cream : paint);
      face(g, A, B, C, D, [0, -1, 0], paint);
      boxC(g, l, 3.17, front - 0.05, r, 3.34, front, n % 2 ? cream : paint, true);
    }
    boxC(this.silk, x - 2.34, 3.23, z + 1.7, x + 2.34, 3.32, z + 1.81, cream, true);
    this.pool(x, stand.maxZ, 8.4, 7.2, [0.27, 0.143, 0.045]);
  }

  court() {
    const g = this.shell;
    for (const r of COURT_ROOFS) {
      const z = (r.minZ + r.maxZ) / 2;
      // A glazed ridge over the central passage, with big timber trusses.
      boxC(g, r.minX, 5.34, r.minZ, r.maxX, 5.42, r.maxZ, green, true);
      for (let i = -4; i <= 4; i++) {
        const x = COURT.x + i * 1.64;
        boxC(g, x - 0.1, 5.22, r.minZ, x + 0.1, 5.69, r.maxZ, vermilion, true);
        boxC(this.silk, x - 0.04, 5.18, r.minZ + 0.32, x + 0.04, 5.24, r.maxZ - 0.32, amber, true);
      }
      for (const side of [-1, 1]) {
        const t = z + side * 3.5;
        boxC(g, r.minX, 5.02, t - 0.15, r.maxX, 5.92, t + 0.15, vermilion, true);
        this.sign(ARCADE_SIGN, COURT.x, 5.04, t + side * 0.176, 5.3, 0.86, side);
      }
    }
    const span = (z: number, y: number, dz: number, r: number, count: number) => {
      const point = (t: number): V => [COURT.x + t * 14.55 - 7.3, y - 1.2 * Math.sin(t * Math.PI), z + dz * t];
      for (let j = 0; j <= count; j++) {
        const a = point(j / (count + 1)), b = point((j + 1) / (count + 1));
        tube(g, a, b, 0.025, 0.025, 4, charcoal);
        if (j) this.lantern(a[0], a[1] - r * 1.23, a[2], r);
      }
      this.pool(COURT.x, z + dz / 2, 18.9, 8.7, [0.31, 0.078, 0.017]);
    };
    span(-9.03, 5.18, 0, 0.28, 7);
    span(-1.5, 6.55, 2.9, 0.37, 6);
    span(3.7, 6.94, -0.23, 0.42, 5);
    span(8.11, 6.55, -1.32, 0.29, 8);
    span(20, 6.11, -0.47, 0.37, 6);
    for (let i = 0; i <= 18; i++) {
      const x = COURT.x + i * 0.74 - 6.66;
      for (let j = -2; j <= 2; j++) {
        const z = 5 + j * 8 + 0.74 * Math.cos((i + j * 2) / 2);
        g.flat(x - 0.36, z - 0.345, x + 0.36, z + 0.35, CURB_H + 0.017, { kind: 'unit' }, i % 3 ? green : brass);
      }
    }
  }
}

export function buildPender(view: CountryView) {
  const kit = StreetKit.of(view);
  const p = new Pender(kit);
  p.gate();
  for (const shop of PENDER_SHOPS) p.shop(shop);
  p.court();
  for (let i = 0; i < PENDER_CAFE.length; i++) p.cafe(i);
  const shell = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 });
  // Lacquer and enamel that have stood by the sea: blotched, streaked and dirty at the foot.
  if (kit) withGrime(shell, 'grime');
  view.add(p.shell.build(), shell,
    { name: 'pender', split: false, shadow: true });
  kit?.finish(view, 'pender');
  const [map, emissiveMap] = penderArt(), glow = radialTexture(r => (1 - r * r) ** 3, 64);
  view.city.kitTextures.push(map, emissiveMap, glow);
  const signs = new THREE.MeshStandardMaterial({ map, emissiveMap, vertexColors: true, emissive: 0xfff8ef, emissiveIntensity: 0 });
  const silk = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xff420d, emissiveIntensity: 0 });
  view.city.materials.facadeWalls.push(signs, silk);
  view.add(p.print.build(), signs, { name: 'pender-windows', split: false });
  view.add(p.silk.build(), silk, { name: 'pender-lanterns', receive: false, split: false });
  const light = new THREE.MeshBasicMaterial({
    map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3,
  });
  light.onBeforeRender = () => { light.opacity = view.city.nightU.night.value; };
  view.add(p.light.build(), light, { name: 'pender-light', receive: false, split: false });
}

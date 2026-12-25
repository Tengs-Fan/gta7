// The Narrows suspension bridge. The concrete, steelwork and lights each take one draw for the span.
import * as THREE from 'three';
import { CURB_H, SEABED_Y, WATER_Y } from '../../world/constants';
import { CHANNEL, narrowsRise, PYLONS, SLAB, SPAN, SPAN_STEP } from '../../world/country/narrows';
import { PARAPET_H, PARAPET_T } from '../../world/layout';
import { tube } from '../city/parks';
import { GeoBuilder, type RGB } from '../geo';
import { block, strut, texel } from '../setPieceModels';
import type { CountryView } from './index';
import { Atlas, boxC, face, type V } from './parts';

const WEST = PYLONS[0]!;
const EAST = PYLONS[1]!;
const CENTRE = (SPAN.minZ + SPAN.maxZ) / 2;
const PAINT: RGB = [0.045, 0.32, 0.24];
const FLANGE: RGB = [0.12, 0.48, 0.33];
const RECESS: RGB = [0.026, 0.15, 0.12];
const CABLE: RGB = [0.11, 0.21, 0.18];
const WHITE: RGB = [1, 1, 1];
const UV = texel(0, 0);

/** Concrete pours above a darker band of algae at the tide line. */
function abutment(g: GeoBuilder, a: V, b: V, out: V, tint: RGB, joint: boolean): void {
  const [x, y, z] = a, [u, h, v] = b;
  const tide = WATER_Y + 0.32;
  const s = (x + z) / 3, t = (u + v) / 3;
  face(g, [x, tide, z], [u, tide, v], b, a, out, tint, [s, tide / 3, t, tide / 3, t, h / 3, s, y / 3]);
  face(g, [x, SEABED_Y, z], [u, SEABED_Y, v], [u, tide, v], [x, tide, z], out,
    [tint[0] * 0.58, tint[1] * 0.68, tint[2] * 0.6], [s, SEABED_Y / 3, t, SEABED_Y / 3, t, tide / 3, s, tide / 3]);
  if (joint) {
    const p = (d: number, height: number): V => [x + out[0] * 0.012 + out[2] * d, height, z + out[2] * 0.012 + out[0] * d];
    face(g, p(-0.025, WATER_Y), p(0.025, WATER_Y), p(0.025, y - 0.2), p(-0.025, y - 0.2), out, [0.23, 0.25, 0.23]);
  }
}

/** Two raised walks, their railings, and the soffit visible from a boat between the two concrete abutments. */
function deck(view: CountryView, steel: GeoBuilder, lamps: GeoBuilder, warm: number[], red: number[]): void {
  const g = new GeoBuilder(true);
  const stone: RGB = [0.77, 0.79, 0.77];
  const shade: RGB = [0.46, 0.52, 0.54];
  const { minZ, maxZ } = SPAN;
  for (let x = SPAN.minX; x < SPAN.maxX; x += SPAN_STEP) {
    const next = x + SPAN_STEP;
    const a = narrowsRise(x), b = narrowsRise(next);
    const open = x >= CHANNEL.minX && x < CHANNEL.maxX;
    // One longitudinal face of the cross section. Vertical faces use world-height UVs.
    const strip = (z0: number, y0: number, z1: number, y1: number, out: V, color: RGB) => {
      const l = a + y0, r = b + y0;
      const uv = z0 === z1
        ? [x / 3, l / 3, next / 3, r / 3, next / 3, (b + y1) / 3, x / 3, (a + y1) / 3]
        : [x / 3, z0 / 3, next / 3, z0 / 3, next / 3, z1 / 3, x / 3, z1 / 3];
      face(g, [x, l, z0], [next, r, z0], [next, b + y1, z1], [x, a + y1, z1], out, color, uv);
    };
    if (open) {
      strip(minZ, -SLAB, maxZ, -SLAB, [0, -1, 0], shade);
      // Ease a high chase camera down before it reaches the lower ends of the span.
      view.city.overhangs.add(x, minZ, next, maxZ, Math.min(a, b) - SLAB);
    }
    for (const side of [-1, 1]) {
      const edge = side === -1 ? minZ : maxZ;
      const kerb = CENTRE + side * 5;
      strip(kerb, -0.02, kerb, CURB_H, [0, 0, -side], stone);
      strip(kerb, CURB_H, edge, CURB_H, [0, 1, 0], WHITE);
      if (open) strip(edge, -SLAB, edge, CURB_H, [0, 0, side], stone);
      else abutment(g, [x, a + CURB_H, edge], [next, b + CURB_H, edge], [0, 0, side], stone, x % 4 === 0 && x !== SPAN.minX && x !== CHANNEL.maxX);
      const z = edge - side * PARAPET_T / 2;
      const h = CURB_H + PARAPET_H;
      boxC(steel, x - 0.065, a + CURB_H, z - 0.065, x + 0.065, a + h, z + 0.065, PAINT);
      for (const off of [0.62, h - 0.05]) strut(steel, [x, a + off, z], [next, b + off, z], 0.1, PAINT, UV, false);
      // A continuous fascia beam catches the light from the water.
      strut(steel, [x, a - 0.48, edge], [next, b - 0.48, edge], 0.29, RECESS, UV, false);
    }
    if (open && x % 8 === 0) boxC(steel, x - 0.1, a - SLAB - 0.12, minZ, x + 0.1, a - SLAB, maxZ, PAINT, true);
  }
  for (const side of [-1, 1]) {
    const x = side === -1 ? CHANNEL.minX : CHANNEL.maxX;
    const y = narrowsRise(x) - SLAB;
    const pour = (maxZ - minZ) / 4;
    for (let z = minZ; z < maxZ; z += pour) abutment(g, [x, y, z], [x, y, z + pour], [-side, 0, 0], shade, z !== minZ);
    for (const edge of [-1, 1]) {
      const z = edge < 0 ? minZ - 0.1 : maxZ + 0.1;
      // High contrast clearance marks and a red light on each corner of the opening.
      const bx = x + side * 0.75;
      for (let i = 0; i < 6; i++) {
        const h = WATER_Y + 0.5 + i * 0.42;
        boxC(steel, bx - 0.67, h, z - 0.08, bx + 0.67, h + 0.42, z + 0.08, i % 2 ? [0.9, 0.45, 0.04] : RECESS);
      }
      block(lamps, bx - 0.3, y - 0.05, z - 0.12, bx + 0.3, y + 0.22, z + 0.12, WHITE, red);
      for (let t = 10; t < 56; t += 16) {
        const lx = x - side * t, ly = narrowsRise(lx) - SLAB;
        block(lamps, lx - 0.4, ly - 0.1, z - 0.08, lx + 0.4, ly + 0.06, z + 0.08, WHITE, warm);
      }
    }
  }
  const concrete = view.city.surface('concrete', 1, 3);
  concrete.vertexColors = true;
  view.add(g.build(), view.city.wet.patch(concrete), { name: 'narrows-deck', shadow: true, split: false });
}

/** A cedar on the westbound board, the ridge on the way back into Les Collines. */
function portalBoard(atlas: Atlas, westbound: boolean) {
  return atlas.band(152, (c) => {
    c.fillStyle = c.canvas.width === 1024 ? '#06493c' : '#000';
    c.fillRect(0, 0, 1024, 152);
    c.strokeStyle = '#93c8a5';
    c.lineWidth = 5;
    c.strokeRect(12, 12, 1000, 128);
    c.fillStyle = '#ffcb73';
    c.beginPath();
    if (westbound) {
      for (const y of [24, 49, 74]) {
        c.moveTo(87, y);
        c.lineTo(87 - y / 2 - 12, y + 40);
        c.lineTo(87 + y / 2 + 12, y + 40);
      }
      c.fillRect(81, 109, 12, 17);
    } else {
      c.moveTo(30, 112);
      c.lineTo(76, 34);
      c.lineTo(101, 77);
      c.lineTo(116, 55);
      c.lineTo(151, 112);
    }
    c.fill();
    c.fillStyle = '#fff3d7';
    c.font = 'bold 98px sans-serif';
    c.textAlign = 'center';
    c.fillText(westbound ? 'CEDAR HARBOUR' : 'LES COLLINES', 574, 112, 805);
  }, true);
}

export function buildNarrows(view: CountryView): void {
  const steel = new GeoBuilder(true);
  const lamps = new GeoBuilder();
  const atlas = new Atlas(432);
  const lamp = (colour: string) => {
    const [a, b] = atlas.band(64, (c) => {
      c.fillStyle = colour;
      c.fillRect(0, 0, 1024, 64);
    }, true);
    return texel(0.5, (a + b) / 2);
  };
  const warm = lamp('#ffdb99');
  const red = lamp('#ff1f0c');
  deck(view, steel, lamps, warm, red);

  for (const x of [WEST, EAST]) {
    const base = narrowsRise(x) + 1.6;
    for (const side of [-1, 1]) {
      const z = CENTRE + 7.7 * side;
      boxC(steel, x - 1, SEABED_Y, z - 0.8, x + 1, base, z + 0.8, [0.39, 0.42, 0.39]);
      boxC(steel, x - 0.84, base, z - 0.67, x + 0.84, 39, z + 0.67, PAINT);
      // Narrow ribs cast stripes down the recessed faces of the columns.
      for (const dx of [-0.86, 0.86]) {
        boxC(steel, x + dx - 0.07, base, z - 0.78, x + dx + 0.07, 39, z + 0.78, FLANGE, true);
      }
      for (const y of [base, 8.1, 16, 23.3, 30.6, 38.1]) {
        boxC(steel, x - 1, y, z - 0.8, x + 1, y + 0.29, z + 0.8, RECESS, true);
      }
      // Saddle carrying the main cable over the parapet line.
      const out = CENTRE + side * 8.9;
      boxC(steel, x - 1, 37.5, Math.min(z, out), x + 1, 38.9, Math.max(z, out), FLANGE, true);
      strut(steel, [x, 7.55, z], [x, 11.9, CENTRE + side * 3.55], 0.56, PAINT, UV);
    }

    // Twin lattices, with their diagonals in different planes.
    for (const y of [9.5, 23.5]) {
      for (const side of [-1, 1]) {
        const a = x + side * 0.3;
        strut(steel, [a, y, CENTRE - side * 7.25], [a, y + 14, CENTRE + side * 7.25], 0.52, PAINT, UV);
      }
    }
    for (const y of [9.5, 23.5, 37.5]) {
      boxC(steel, x - 0.65, y - 0.43, CENTRE - 7.2, x + 0.65, y + 0.43, CENTRE + 7.2, PAINT, true);
      for (const dy of [-0.5, 0.38]) boxC(steel, x - 0.79, y + dy, CENTRE - 7.2, x + 0.79, y + dy + 0.12, CENTRE + 7.2, FLANGE, true);
    }
    boxC(steel, x - 0.24, 38, CENTRE - 0.24, x + 0.24, 39.45, CENTRE + 0.24, RECESS);
    block(lamps, x - 0.22, 39.45, CENTRE - 0.22, x + 0.22, 40, CENTRE + 0.22, WHITE, red);

    const dir = x === EAST ? 1 : -1;
    const front = x + dir * 0.89;
    const l = CENTRE + dir * 5.4;
    const r = CENTRE - dir * 5.4;
    boxC(steel, x - 0.88, 8.35, CENTRE - 5.49, x + 0.88, 10.09, CENTRE + 5.49, RECESS, true);
    const [v, t] = portalBoard(atlas, dir === 1);
    lamps.quad(front, 8.42, l, front, 8.42, r, front, 10.02, r, front, 10.02, l, [0, v, 1, v, 1, t, 0, t]);
  }

  for (const side of [-1, 1]) {
    const z = CENTRE + side * 8.72;
    // A deck loaded evenly along its length gives the main cable a parabolic sag.
    // Each clevis hides the join of adjacent chords and carries a vertical suspender.
    const span = (x0: number, y0: number, x1: number, y1: number, sag: number, n: number) => {
      let ax = x0, ay = y0;
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t - 4 * sag * t * (1 - t);
        tube(steel, [ax, ay, z], [x, y, z], 0.21, 0.21, 8, CABLE);
        ax = x;
        ay = y;
        if (i === n) continue;
        boxC(steel, x - 0.18, y - 0.34, z - 0.24, x + 0.18, y + 0.27, z + 0.24, PAINT, true);
        const h = narrowsRise(x);
        tube(steel, [x, h + 0.04, z], [x, y - 0.3, z], 0.075, 0.075, 6, RECESS);
        block(lamps, x - 0.095, y + 0.27, z - 0.095, x + 0.095, y + 0.45, z + 0.095, WHITE, warm);
        if (i % 2 === 0) {
          boxC(steel, x - 0.27, h + 1.14, z - 0.2, x + 0.27, h + 1.46, z + 0.2, PAINT, true);
          block(lamps, x - 0.22, h + 1.46, z - 0.17, x + 0.22, h + 1.66, z + 0.17, WHITE, warm);
          boxC(steel, x - 0.28, h + 1.66, z - 0.21, x + 0.28, h + 1.73, z + 0.21, RECESS, true);
        }
      }
    };
    span(SPAN.minX + 2, 0.42, WEST, 38.3, 2, 8);
    span(WEST, 38.3, EAST, 38.3, 25, 32);
    span(EAST, 38.3, SPAN.maxX - 2, 0.42, 3, 10);
  }

  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.57, metalness: 0.28 });
  const lit = new THREE.MeshStandardMaterial({ map: atlas.texture(), emissiveMap: atlas.texture(true), emissive: 0xffffff });
  view.city.materials.signs.push(lit);
  view.city.kitTextures.push(lit.map!, lit.emissiveMap!);
  view.add(steel.build(), metal, { name: 'narrows-steel', shadow: true, split: false });
  view.add(lamps.build(), lit, { name: 'narrows-lights', receive: false, split: false });
}

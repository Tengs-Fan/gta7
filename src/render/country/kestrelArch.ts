// The Kestrel Arch: the steel over the bridge to the mountain island, and the railings along its whole deck. The deck,
// its abutments and every collider are the caller's.
//
// Two trussed ribs spring from pins outside the railings and lean together overhead. A pinned arch bends most near its
// quarter points, under traffic on one half, so the ribs are deepest there and slim at the crown and the feet: from the
// water, a pair of spread wings. The bracing between them is laid like feathers, each pair pointing at the crown, and
// starts only behind the portals, well over the road. Three draws: the painted steel, the trim and railings, the lamps.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { PARAPET_H, PARAPET_T } from '../../world/layout';
import { tube } from '../city/parks';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { block, face, strut, texel } from '../setPieceModels';
import type { CountryView } from './index';
import { tri, type V } from './parts';

/** The middle of the open water (z -589 to -413), and how far from it the arch's pins and its edge girders reach (m). */
const MID = -501;
const HALF = 93;
const GIRDER = 90;
/** Panels along a rib, and the nodes (from either end) where the portals stand and the ties begin. */
const PANELS = 30;
const PANEL = (2 * HALF) / PANELS;
const PORTAL = 3;
/** The lower chord's height at the crown; the pins' height over the road beside them. */
const CROWN_Y = 30.6;
const PIN_H = 0.75;
/** From the centre line: a rib's foot, and the edge of the deck. */
const FOOT_X = 5.94;
const EDGE_X = 5.5;
/** Half the depth of a chord. */
const CHORD = 0.31;

const OXIDE: RGB = [0.43, 0.082, 0.03];
const FLANGE: RGB = [0.6, 0.145, 0.052];
const SHADE: RGB = [0.24, 0.045, 0.02];
const CREAM: RGB = [0.8, 0.72, 0.56];
const TEAL: RGB = [0.025, 0.2, 0.2];
const BRIGHT: RGB = [0.74, 0.76, 0.75];
const WHITE: RGB = [1, 1, 1];
const UV = texel(0, 0);
const ACROSS: V = [1, 0, 0];
const ALONG: V = [0, 0, 1];

/** A section's corners, anticlockwise, each with the colour of the side that leaves it (null: that side is hidden). */
type Section = ReadonlyArray<readonly [u: number, v: number, color: RGB | null]>;

/** An I section, `w` and `h` half its breadth and depth: a web between two flanges, whose edges are `edge`. */
function iBeam(w: number, h: number, edge: RGB = FLANGE): Section {
  const [t, k] = [h * 0.25, w * 0.42];
  return [
    [-w, -h, FLANGE], [w, -h, edge], [w, t - h, SHADE], [k, t - h, OXIDE], [k, h - t, SHADE], [w, h - t, edge],
    [w, h, FLANGE], [-w, h, edge], [-w, h - t, SHADE], [-k, h - t, OXIDE], [-k, t - h, SHADE], [-w, t - h, edge],
  ];
}

/** A flat bar `w` to either side and from v0 to v1; `under` colours its lower side, `over` its upper. */
const bar = (w: number, v0: number, v1: number, c: RGB, under: RGB | null = c, over: RGB | null = c): Section => [[-w, v0, under], [w, v0, c], [w, v1, over], [-w, v1, c]];

const round = (n: number, r: number, c: RGB): Section => Array.from({ length: n }, (_, i) => {
  const a = ((i + 0.5) / n) * Math.PI * 2;
  return [Math.cos(a) * r, Math.sin(a) * r, c] as const;
});

/**
 * Draws a section along a path, mitred where it bends. The section's u lies along `side`, and its v at right angles to
 * that and the path: up, for a path that runs south with `side` ACROSS. `caps` closes the ends of a convex section;
 * `wear` fades the paint a little differently from piece to piece.
 */
function sweep(g: GeoBuilder, path: readonly V[], side: V, section: Section, caps = false, wear?: Rng): void {
  const last = path.length - 1;
  const n = section.length;
  const rings = path.map((p, i) => {
    const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(last, i + 1)]!];
    const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new THREE.Vector3(...side);
    u.addScaledVector(t, -u.dot(t)).normalize();
    const v = new THREE.Vector3().crossVectors(t, u);
    return section.map(([x, y]): V => [p[0] + u.x * x + v.x * y, p[1] + u.y * x + v.y * y, p[2] + u.z * x + v.z * y]);
  });
  for (let i = 0; i < last; i++) {
    const [r, s] = [rings[i]!, rings[i + 1]!];
    const tone = wear ? wear.range(0.88, 1.08) : 1;
    section.forEach(([, , color], j) => {
      const k = (j + 1) % n;
      if (color) g.quad(...r[j]!, ...r[k]!, ...s[k]!, ...s[j]!, UV, scaleRgb(color, tone));
    });
  }
  if (!caps) return;
  const [r, s] = [rings[0]!, rings[last]!];
  const color = section[1]![2] ?? WHITE;
  for (let j = 1; j + 1 < n; j++) {
    g.tri(...r[0]!, ...r[j + 1]!, ...r[j]!, UV.slice(0, 6), color);
    g.tri(...s[0]!, ...s[j]!, ...s[j + 1]!, UV.slice(0, 6), color);
  }
}

/** A lantern on a string: a long eight-sided drop. */
function lantern(g: GeoBuilder, [x, y, z]: V): void {
  const rim: V[] = [[x + 0.13, y, z], [x, y, z + 0.13], [x - 0.13, y, z], [x, y, z - 0.13]];
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % 4]!;
    for (const d of [-1, 1]) tri(g, a, b, [x, y + d * 0.2, z], [a[0] + b[0] - 2 * x, d * 0.1, a[2] + b[2] - 2 * z], WHITE);
  });
}

/** How far from the centre line a rib stands `h` m over the road: clear of the kerbs' airspace to 7 m, then leaning in. */
const reach = (h: number): number => FOOT_X - 0.05 * h - 0.0028 * Math.max(0, h - 7) ** 2;

/** Between the chords, `s` m from the crown: 1.9 m there, 4.6 m on the haunches, nothing at the pins. */
function depth(s: number): number {
  const t = s / HALF;
  return (1 - t ** 4) * (1.9 + 8.5 * t * t);
}

const node = (i: number): number => i * PANEL - HALF;

/** Builds the arch and both railings, and returns what lights them (`night` 0 to 1). */
export function buildKestrelArch(view: CountryView, cx: number, south: number, north: number, roadY: (z: number) => number): (night: number) => void {
  const steel = new GeoBuilder(true);
  const trim = new GeoBuilder(true);
  const lamps = new GeoBuilder();
  const wear = new Rng(176);

  const pins = [roadY(MID - HALF) + PIN_H, roadY(MID + HALF) + PIN_H] as const;
  /** A point of a rib `s` m south of the crown: on its lower chord (`up` 0), its upper (1) or between. */
  const on = (side: number, s: number, up: number): V => {
    const t = s / HALF;
    const spring = pins[0] + ((pins[1] - pins[0]) * (t + 1)) / 2;
    const y = spring + (CROWN_Y - spring) * (1 - t * t) + up * depth(s);
    return [cx + side * reach(y - roadY(MID + s)), y, MID + s];
  };
  const pin = ([x, y, z]: V, r: number) => sweep(steel, [[x - 0.4, y, z], [x + 0.4, y, z]], ALONG, round(8, r, CREAM), true);

  for (const side of [-1, 1]) {
    rib(side);
    hangers(side);
    railing(side);
  }
  bracing();

  /** One rib: its chords, the web between them, the plates and pins at its joints, its feet and its lanterns. */
  function rib(side: number): void {
    const halves = Array.from({ length: PANELS * 2 + 1 }, (_, j) => node(j / 2));
    for (const up of [0, 1]) sweep(steel, halves.map((s) => on(side, s, up)), ACROSS, iBeam(0.36, CHORD), false, wear);

    for (let i = 1; i < PANELS; i++) {
      const s = node(i);
      const [low, top] = [on(side, s, 0), on(side, s, 1)];
      sweep(steel, [low, top], ACROSS, iBeam(0.2, 0.15), false, wear);
      // Gussets: plates over the chords' webs that reach into the truss to take the other members.
      sweep(steel, [on(side, s - 0.6, 0), on(side, s + 0.6, 0)], ACROSS, bar(0.27, 0, 0.78, FLANGE), true, wear);
      sweep(steel, [on(side, s - 0.6, 1), on(side, s + 0.6, 1)], ACROSS, bar(0.27, -0.78, 0, FLANGE), true, wear);
      pin(low, 0.2);
      // A diagonal in each panel but the end ones, which are triangles already: falling towards the crown.
      if (i === PANELS - 1) continue;
      const northern = i < PANELS / 2;
      sweep(steel, [on(side, s, northern ? 1 : 0), on(side, node(i + 1), northern ? 0 : 1)], ACROSS, iBeam(0.16, 0.12), false, wear);
    }

    for (const end of [-1, 1]) {
      // Where the chords run together they are plated over, down to the pin and its bearing on the footing.
      sweep(steel, [on(side, end * (HALF - 2), 0.5), on(side, end * (HALF + 0.15), 0.5)], ACROSS, bar(0.385, -0.68, 0.68, OXIDE), true);
      pin(on(side, end * HALF, 0), 0.3);
      const [x, y, z] = [cx + side * FOOT_X, roadY(MID + end * HALF), MID + end * HALF];
      block(steel, x - 0.39, y, z - 1.6, x + 0.39, y + 0.12, z + 1.6, SHADE, UV, 'y');
      block(steel, x - 0.3, y + 0.12, z - 0.75, x + 0.3, y + 0.5, z + 0.75, OXIDE, UV, 'y');
    }

    // One string along the back of the rib for the silhouette, and one beneath it for whoever drives under.
    for (let j = 2; j <= PANELS * 2 - 2; j++) {
      const [x, y, z] = on(side, node(j / 2), 1);
      lantern(lamps, [x, y + CHORD + 0.18, z]);
    }
    for (let i = 2; i < PANELS - 2; i++) {
      const [x, y, z] = on(side, node(i + 0.5), 0);
      lantern(lamps, [x, y - CHORD - 0.18, z]);
    }
  }

  /** The girder along the deck's edge, and the pairs of rods that hang it from the rib's joints. */
  function hangers(side: number): void {
    const girder = Array.from({ length: 16 }, (_, k): V => {
      const z = MID - GIRDER + (k * 2 * GIRDER) / 15;
      return [cx + side * 5.86, roadY(z) - 0.27, z];
    });
    sweep(steel, girder, ACROSS, iBeam(0.33, CHORD), false, wear);
    for (let i = 1; i < PANELS; i++) {
      const [x, y, z] = on(side, node(i), 0);
      const [foot, road, head] = [cx + side * 5.92, roadY(z), y - CHORD + 0.03];
      for (const dz of [-0.17, 0.17]) tube(trim, [foot, road + 0.02, z + dz], [x, head, z + dz], 0.045, 0.045, 5, CREAM);
      // The clamp that ties the two rods, just over the handrail.
      const mid = foot + ((x - foot) * 1.75) / (head - road);
      block(trim, mid - 0.09, road + 1.55, z - 0.27, mid + 0.09, road + 1.95, z + 0.27, TEAL, UV);
    }
  }

  /** What joins the ribs overhead: a portal at each end, and between them ties with feathered bracing. */
  function bracing(): void {
    for (let i = PORTAL; i <= PANELS - PORTAL; i += 2) {
      const s = node(i);
      const [a, b] = [on(-1, s, 1), on(1, s, 1)];
      sweep(steel, [a, b], ALONG, iBeam(0.17, 0.21), false, wear);
      if (i === PANELS / 2) continue;
      // From both ribs to the middle of the next tie nearer the crown.
      const [, y, z] = on(1, node(i < PANELS / 2 ? i + 2 : i - 2), 1);
      for (const p of [a, b]) strut(steel, p, [cx, y, z], 0.19, FLANGE, UV, false);
    }

    for (const s of [node(PORTAL), node(PANELS - PORTAL)]) {
      const [low, top] = [on(1, s, 0), on(1, s, 1)];
      // A flat arch from joint to joint, high over both walks, that frames the mountains.
      const curve = (u: number): V => [cx + (low[0] - cx) * u, low[1] + (top[1] - 0.8 - low[1]) * (1 - u ** 4), MID + s];
      sweep(steel, Array.from({ length: 13 }, (_, k) => curve(Math.sin(((k - 6) / 12) * Math.PI))), ALONG, iBeam(0.22, 0.17, CREAM));
      for (const u of [-0.8, -0.5, -0.2, 0.2, 0.5, 0.8]) {
        const p = curve(u);
        strut(steel, p, [p[0], top[1], p[2]], 0.13, FLANGE, UV, false);
      }
      for (const u of [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]) {
        const [x, y, z] = curve(u);
        lantern(lamps, [x, y - 0.4, z]);
      }
    }
  }

  /** A railing from end to end: a steel kerb, posts, pickets raked towards the crown, and a bright handrail lit from below. */
  function railing(side: number): void {
    const x = cx + side * (EDGE_X - PARAPET_T / 2);
    const top = CURB_H + PARAPET_H;
    const bays = 2 * Math.round((south - north) / 7.9);
    const bay = (south - north) / bays;
    // The deck bends so little that a length of rail runs straight past every other post.
    const run = Array.from({ length: bays / 2 + 1 }, (_, k): V => {
      const z = north + k * 2 * bay;
      return [x, roadY(z), z];
    });
    sweep(trim, run, ACROSS, bar(PARAPET_T / 2, CURB_H, CURB_H + 0.16, OXIDE, null, FLANGE), true);
    sweep(trim, run, ACROSS, bar(0.075, top - 0.2, top - 0.12, TEAL), true);
    sweep(trim, run.map(([rx, y, z]): V => [rx, y + top - 0.06, z]), ACROSS, round(6, 0.06, BRIGHT), true);
    sweep(lamps, run, ACROSS, bar(0.02, top - 0.225, top - 0.2, WHITE, WHITE, null));

    for (let k = 0; k <= bays; k++) {
      const z = north + k * bay;
      const y = roadY(z);
      block(trim, x - 0.06, y + CURB_H + 0.16, z - 0.06, x + 0.06, y + top - 0.1, z + 0.06, TEAL, UV, 'yY');
      if (k % 2 === 0) {
        // A lens on the walk's side of the post, still within the railing's own strip.
        const lens = x - side * 0.075;
        block(lamps, lens - 0.017, y + 0.6, z - 0.04, lens + 0.017, y + 0.86, z + 0.04, WHITE, UV, side > 0 ? 'X' : 'x');
      }
      if (k === bays) break;
      for (let m = 1; m < 12; m++) {
        const foot = z + (m * bay) / 12;
        const head = foot + (foot < MID ? 0.13 : -0.13);
        const [y0, y1] = [roadY(foot) + CURB_H + 0.15, roadY(head) + top - 0.19];
        for (const d of [-1, 1]) {
          const px = x + d * 0.012;
          face(trim, [px, y0, foot - 0.03], [px, y0, foot + 0.03], [px, y1, head + 0.03], [px, y1, head - 0.03], [d, 0, 0], CREAM, UV);
        }
      }
    }
  }

  // The faint glow stands in for the lanterns' light on the paint, so that the ribs still read against a night sky.
  const paint = new THREE.MeshStandardMaterial({ name: 'kestrel-steel', vertexColors: true, roughness: 0.56, metalness: 0.22, emissive: new THREE.Color(0.42, 0.1, 0.035), emissiveIntensity: 0 });
  const metal = new THREE.MeshStandardMaterial({ name: 'kestrel-trim', vertexColors: true, roughness: 0.38, metalness: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ name: 'kestrel-lamps', color: 0xfff0d2, roughness: 0.4, emissive: 0xffb35c, emissiveIntensity: 0.12 });
  view.add(steel.build(), paint, { name: 'kestrel-steel', shadow: true, split: false });
  view.add(trim.build(), metal, { name: 'kestrel-trim', shadow: true, split: false });
  view.add(lamps.build(), glass, { name: 'kestrel-lamps', receive: false, split: false });

  return (night) => {
    paint.emissiveIntensity = night * 0.09;
    glass.emissiveIntensity = 0.12 + night * 3.2;
  };
}

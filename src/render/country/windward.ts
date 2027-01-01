// Windward Hall. Two small galleries face a covered public walk through the centre.
// Carry the white steel of the sail masts down to the deck, with cedar between.
import * as THREE from 'three';
import { WATER_Y } from '../../world/constants';
import { harbourBuildings } from '../../world/country/harbour';
import { CANOPY, CLEARANCE, COLONNADE, COLUMNS_Z, DECK_Y, DIRECTORY, HALL_X, PASSAGE_Z, PLANTERS, RAILS, ROOF_Y, WINDWARD_DECK, WINGS } from '../../world/country/windward';
import { mkRect, type Rect } from '../../world/layout';
import { tube } from '../city/parks';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { radialTexture } from '../textures/misc';
import { on, sides } from './burrardTowers';
import { GLASS, harbourFaces } from './harbourGlass';
import type { Side } from './harbourTerraces';
import { withGrime } from '../city/shopKit';
import { StreetKit } from './westFronts';
import type { CountryView } from './index';
import { boxC, face, tri, type V } from './parts';
import { GUIDE, NORTH, POSTER, SOUTH, TITLE, windwardArt } from './windwardArt';
import { buildSails } from './windwardSails';

const IVORY: RGB = [0.79, 0.79, 0.73];
const BLUE: RGB = [0.024, 0.067, 0.089];
const WOOD: RGB = [0.29, 0.165, 0.095];
const STEEL: RGB = [0.205, 0.274, 0.289];
const GLASS_TINT: RGB = [0.62, 0.72, 0.75];
const BRASS: RGB = [0.68, 0.38, 0.126];
const WARM: RGB = [1.28, 0.78, 0.36];
const WHITE: RGB = [1, 1, 1];
const y = DECK_Y;

// u is along the facade from the viewer's left. Positive depth comes out towards them.
function point(s: Side, u: number, h: number, d: number): V {
  const [x, z] = s.at(u, d);
  return [x, h, z];
}

function beam(g: GeoBuilder, s: Side, a: number, b: number, h: number, top: number, d: number, out: number, color: RGB) {
  const [x, z] = s.at(a, d), [xx, zz] = s.at(b, out);
  boxC(g, Math.min(x, xx), h, Math.min(z, zz), Math.max(x, xx), top, Math.max(z, zz), color, true);
}

function panel(g: GeoBuilder, s: Side, a: number, b: number, h: number, top: number, d: number, uv: number[], color = WHITE) {
  g.quad(...point(s, a, h, d), ...point(s, b, h, d), ...point(s, b, top, d), ...point(s, a, top, d), uv, color);
}

function slab(g: GeoBuilder, r: Rect, h: number, top: number, color: RGB) {
  boxC(g, r.minX, h, r.minZ, r.maxX, top, r.maxZ, color, true);
}

// Slatted cedar screens, deep mullions and horizontal transoms over the doors.
function facade(g: GeoBuilder, glass: GeoBuilder, s: Side, h: number, top: number, n: number, upper = false) {
  const count = Math.round(s.len / GLASS.panel);
  const a = (n % 11) / GLASS.cols, b = n % 15 / GLASS.rows;
  const u = a + count / GLASS.cols, v = b + 1 / GLASS.rows;
  panel(glass, s, 0, s.len, h, top, 0, [a, b, u, b, u, v, a, v], upper ? GLASS_TINT : [0.68, 0.78, 0.79]);
  beam(g, s, 0, s.len, h, h + 0.14, -0.04, 0.1, BLUE);
  beam(g, s, 0, s.len, top - 1.47, top - 1.39, 0, 0.14, STEEL);
  for (let i = 0; i <= count; i++) {
    const t = s.len * i / count;
    beam(g, s, t - 0.045, t + 0.045, h, top, -0.05, 0.132, i % 3 ? STEEL : IVORY);
  }
  if (!upper) {
    for (const x of [0, s.len - 2.72]) {
      beam(g, s, x, x + 2.72, h, top, 0.01, 0.14, BLUE);
      for (let j = 0; j < 11; j++) {
        const t = x + 0.25 * j;
        beam(g, s, t, t + 0.169, h + 0.15, top - 0.1, 0.14, 0.26, scaleRgb(WOOD, 1 + 0.18 * Math.sin(t * 6)));
      }
    }
  }
}

function galleries(g: GeoBuilder, glass: GeoBuilder, art: GeoBuilder, lamps: GeoBuilder) {
  for (const [n, r] of WINGS.entries()) {
    for (const [i, s] of sides(r).entries()) {
      facade(g, glass, s, y, CLEARANCE, i + n * 4);
      if (i !== 2 * n) continue;
      const mid = s.len / 2;
      // Name and the matching letter from the directory, above paired glass doors.
      beam(g, s, mid - 4, mid + 4, 3.25, 4.56, 0.04, 0.29, BLUE);
      panel(art, s, mid - 3.83, mid + 3.83, 3.36, 4.45, 0.3, on(n ? SOUTH : NORTH));
      for (const dx of [-1, 1]) {
        const u = mid + dx * 1.62;
        beam(g, s, u - 0.05, u + 0.05, y, 3.25, 0, 0.16, STEEL);
        tube(g, point(s, mid + dx * 0.2, 0.94, 0.24), point(s, mid + dx * 0.2, 2.26, 0.24), 0.036, 0.036, 7, BRASS);
        for (const h of [1.04, 2.16]) beam(g, s, mid + dx * 0.2 - 0.036, mid + dx * 0.2 + 0.036, h, h + 0.06, 0, 0.24, BRASS);
        const p = mid + dx * 7.4;
        beam(g, s, p - 1.08, p + 1.08, 0.38, 3.81, 0, 0.26, BLUE);
        panel(art, s, p - 1, p + 1, 0.48, 3.71, 0.27, on(POSTER));
      }
    }
  }
  // The soffit is a continuous strip of timber. Brass and opal pendants follow
  // its grain through the opening with room below for the chase camera.
  slab(g, CANOPY, CLEARANCE, 5.45, WOOD);
  slab(g, CANOPY, 5.45, 5.81, IVORY);
  for (let x = CANOPY.minX + 0.45; x < CANOPY.maxX; x += 0.74) {
    boxC(g, x, CLEARANCE - 0.083, CANOPY.minZ, x + 0.1, CLEARANCE, CANOPY.maxZ, scaleRgb(WOOD, 0.5), true);
  }
  for (const dx of [-12, -6, 0, 6, 12]) {
    for (const dz of [-2.7, 2.7]) {
      const x = HALL_X + dx, z = PASSAGE_Z + dz;
      prism(g, x, z, 0.23, 0.12, 4.77, CLEARANCE, 8, BRASS);
      prism(lamps, x, z, 0.12, 0.23, 4.47, 4.77, 8, WARM);
      prism(g, x, z, 0.011, 0.134, 4.416, 4.48, 8, BLUE);
    }
  }
  const upper = mkRect(HALL_X - 15, PASSAGE_Z - 27, HALL_X + 15, PASSAGE_Z + 27);
  for (const [i, s] of sides(upper).entries()) facade(g, glass, s, 5.81, 9.7, i + 8, true);
  slab(g, CANOPY, 9.67, 9.91, BLUE);
  slab(g, CANOPY, 9.91, ROOF_Y, IVORY);
  // The skylight between the rows of masts. Its ends fit under the low ends of the fabric.
  const skylight = mkRect(HALL_X - 11.5, PASSAGE_Z - 23.5, HALL_X + 11.5, PASSAGE_Z + 23.5);
  slab(g, skylight, ROOF_Y, 11.96, BLUE);
  for (const s of sides(skylight)) {
    beam(g, s, 0, s.len, 11.78, 11.96, 0, 0.2, IVORY);
    beam(lamps, s, 0, s.len, 11.66, 11.74, 0, 0.1, WARM);
    for (let u = 0.5; u < s.len; u += 2) beam(g, s, u, u + 0.09, ROOF_Y, 11.75, 0, 0.1, STEEL);
  }
  for (const [i, s] of sides(CANOPY).entries()) {
    const mid = s.len / 2;
    beam(lamps, s, 0.18, s.len - 0.18, 9.73, 9.83, 0, 0.036, WARM);
    beam(g, s, 0, s.len, 5.14, 5.4, 0, 0.075, BLUE);
    beam(lamps, s, 0.15, s.len - 0.15, 5.24, 5.32, 0.075, 0.084, WARM);
    if (i % 2 === 1) {
      beam(g, s, mid - 9.38, mid + 9.38, 4.82, 7.16, -0.08, 0.33, BLUE);
      beam(g, s, mid - 9.24, mid + 9.24, 4.81, 4.9, 0, 0.34, BRASS);
      panel(art, s, mid - 9.1, mid + 9.1, 5, 6.96, 0.341, on(TITLE));
    }
  }
  for (const x of COLONNADE) for (const z of COLUMNS_Z) {
    prism(g, x, z, 0.41, 0.41, y, y + 0.61, 12, BLUE);
    prism(g, x, z, 0.43, 0.38, y + 0.61, y + 0.71, 12, BRASS);
    prism(g, x, z, 0.32, 0.24, y + 0.71, CLEARANCE, 10, IVORY);
    for (const s of [-1, 1]) tube(g, [x, 3.25, z], [x, CLEARANCE, z + s * 1.53], 0.15, 0.124, 7, IVORY);
  }
}

// A brass line across the deck from the boardwalk to the rail. The red point
// of each compass rose faces Raven Head over the north edge of the pier.
function inlay(g: GeoBuilder, lamps: GeoBuilder) {
  const up: V = [0, 1, 0];
  const h = y + 0.009;
  for (const s of [-1, 1]) {
    const z = PASSAGE_Z + s * 2.69;
    g.flat(WINDWARD_DECK.minX + 0.5, z - 0.052, WINDWARD_DECK.maxX, z + 0.052, h, { kind: 'unit' }, BRASS);
    for (let u = WINDWARD_DECK.minX + 2; u < WINDWARD_DECK.maxX; u += 3) {
      g.flat(u - 0.22, z - 0.13, u + 0.22, z + 0.13, h + 0.003, { kind: 'unit' }, BLUE);
      lamps.flat(u - 0.15, z - 0.064, u + 0.15, z + 0.064, h + 0.005, { kind: 'unit' }, WARM);
    }
  }
  for (const x of [HALL_X - 22, HALL_X + 25]) {
    const at = (i: number, r: number): V => [x + r * Math.sin(i * Math.PI / 16), h, PASSAGE_Z - r * Math.cos(i * Math.PI / 16)];
    for (let i = 0; i < 32; i++) face(g, at(i, 2.27), at(i, 2.38), at(i + 1, 2.38), at(i + 1, 2.27), up, i % 8 ? IVORY : BRASS);
    for (let i = 0; i < 32; i += 4) {
      const tip = at(i, i % 8 ? 1.29 : 2.15);
      tri(g, tip, at(i - 2, 0.48), at(0, 0), up, i ? BRASS : [0.9, 0.064, 0.01]);
      tri(g, tip, at(i + 2, 0.48), at(0, 0), up, BLUE);
    }
  }
}

function lightWalk(view: CountryView) {
  const g = new GeoBuilder(true);
  for (const d of [-17, -12, -6, 0, 6, 12, 17]) {
    const x = HALL_X + d;
    for (const z of [PASSAGE_Z - 2.7, PASSAGE_Z + 2.7]) {
      g.flat(x - 5.7, z - 5.7, x + 5.7, z + 5.7, y + 0.018, { kind: 'unit' }, WARM);
    }
  }
  const map = radialTexture(r => (1 - r * r) ** 3);
  view.city.kitTextures.push(map);
  const mat = new THREE.MeshBasicMaterial({
    map, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  mat.onBeforeRender = () => { mat.opacity = 0.062 * view.city.nightU.night.value; };
  view.add(g.build(), mat, { name: 'windward-lanterns', split: false, receive: false });
}

// The three sea faces of the pile deck. The old seawall stays open all the
// way along the fourth, between the gardens and the pier.
function promenade(g: GeoBuilder, art: GeoBuilder, lamps: GeoBuilder) {
  const [south, , north, west] = sides(WINDWARD_DECK);
  for (const s of [south, north, west]) {
    const count = Math.ceil(s.len / 2.8);
    beam(g, s, 0, s.len, WATER_Y - 0.52, y - 0.24, -0.6, 0, STEEL);
    beam(g, s, 0, s.len, y - 0.25, y, -0.12, 0.05, IVORY);
    for (let i = 0; i < count; i++) {
      const u = 0.42 + i * (s.len - 0.42) / count;
      beam(g, s, u - 0.052, u + 0.052, y, y + 1.068, -0.35, -0.25, STEEL);
      if (i % 3) continue;
      beam(g, s, u - 0.22, u + 0.22, WATER_Y - 0.28, y - 0.032, -0.1, 0.18, BLUE);
      beam(lamps, s, u - 0.18, u + 0.18, y - 0.19, y - 0.11, 0.18, 0.2, WARM);
    }
    for (const h of [0.21, 0.48, 0.76]) beam(g, s, 0.26, s.len - 0.26, y + h, y + h + 0.032, -0.32, -0.28, STEEL);
    beam(g, s, 0.22, s.len - 0.22, y + 1.01, y + 1.1, -0.39, -0.21, WOOD);
    for (const u of [18, 46]) {
      const at = (i: number) => point(s, u + 0.34 * Math.cos(i * Math.PI / 12), y + 0.61 + 0.34 * Math.sin(i * Math.PI / 12), -0.45);
      for (let i = 0; i < 24; i++) tube(g, at(i), at(i + 1), 0.086, 0.086, 6, i % 6 < 2 ? IVORY : [0.97, 0.088, 0.006]);
    }
  }
  for (const r of RAILS) slab(g, r, y, y + 0.12, BLUE);
  for (const { rect } of PLANTERS) {
    slab(g, rect, y, y + 0.59, BLUE);
    for (const s of sides(rect)) {
      beam(g, s, 0, s.len, y + 0.1, y + 0.53, 0, 0.028, WOOD);
      beam(g, s, 0, s.len, y + 0.59, y + 0.68, -0.115, 0.065, IVORY);
    }
  }
  slab(g, DIRECTORY, y, y + 2.9, BLUE);
  const [, front, , back] = sides(DIRECTORY);
  for (const s of [front, back]) {
    panel(art, s, 0.07, s.len - 0.07, y + 0.14, y + 2.818, 0.007, on(s === front ? GUIDE : POSTER));
    beam(g, s, 0, s.len, y + 2.84, y + 2.9, 0, 0.022, BRASS);
  }
}

export function buildWindward(view: CountryView, glassMat: THREE.MeshStandardMaterial): void {
  const g = new GeoBuilder(true), glass = new GeoBuilder(true), lamps = new GeoBuilder(true), art = new GeoBuilder(false);
  buildSails(view, g, lamps);
  galleries(g, glass, art, lamps);
  promenade(g, art, lamps);
  inlay(g, lamps);
  lightWalk(view);
  const hall = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 });
  if (StreetKit.of(view)) withGrime(hall, 'grime');
  view.add(g.build(), hall, { name: 'windward-hall', split: false, shadow: true });
  view.add(harbourFaces(glass.build(), harbourBuildings), glassMat, { name: 'windward-glass', split: false, shadow: true });
  const map = windwardArt();
  const signs = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0 });
  view.city.materials.facadeWalls.push(signs);
  view.add(art.build(), signs, { name: 'windward-prints', split: false });
  const lights = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: new THREE.Color(1.26, 0.63, 0.21), emissiveIntensity: 0 });
  view.city.materials.facadeWalls.push(lights);
  view.add(lamps.build(), lights, { name: 'windward-lamps', split: false, receive: false });
}

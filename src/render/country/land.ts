// The look of Les Collines County's land between things (ground.ts draws its mesh): a map baked over the county at start-up
// of what grows where, and the grass's and the lake shore's shading from it.
// - The land map (LAND_STEP m a texel, RGBA): R rough grass, the verges of longer grass and weeds the mower leaves along
//   the roads' shoulders, the fences, the hedges' feet, the poles and round the fields; G bare dirt, where vehicles turn
//   off a road into a farm's drive and round the stock tanks; B the forest floor, needles under the pines, as thick as
//   the pines stand; A how lush the grass is: the farms' pastures and the lake's shore green, the wild ground and the
//   valley's slopes drier, tawny in the summer as a coastal range is.
// - The grass (landGrass) takes it once per fragment, with the noise: a macro patchwork of greener and drier grass, the
//   drier on higher ground, thinning to dirt where the ridge's flanks steepen and to bare rock past 26 degrees (Coyote
//   Pass's carved walls), the verges a band of taller, yellower grass in clumps, the dirt frayed into the grass, the
//   forest floor a dark litter of needles with sparse grass. LAND_DETAIL (High) adds the verges' seed heads and finer
//   clumps; Medium and Low take no more samples than the city's lawn patch the county's grass had (FS_GRASS: nine).
// - The lake's shore is the same material's, from a map of its own (shoreMap: how far each metre of land is from the water):
//   wet mud with stones in it, then trodden dirt, then grass that thins towards the water, on a line that wanders and frays
//   across the edge where the land's flat meshes meet the beach's.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assets } from '../assets';
import { PASS_STONE } from './passCut';
import { WET_DARKEN } from '../wetGround';
import { Rng } from '../../core/rng';
import { RAVEN_BOX } from '../../world/country/raven';
import { hasSoundline } from '../../world/coastalFerry';
import { VALLEY_APPROACH } from '../../world/ferryTerminals';
import { WATER_Y } from '../../world/constants';
import { boulder } from '../city/coast';
import { FENCE_RUN } from '../../world/country/farms';
import { countyPatches } from '../../world/country/patches';
import { PASS_APRON } from '../../world/energy';
import type { Rect } from '../../world/layout';
import { nearestOnLine } from '../../world/outline';
import type { CountryView } from './index';

/** Metres a texel of the land map. */
export const LAND_STEP = 2;
/** The gravel shoulders either side of a road: the width (m) of what is gravel all over, out from the asphalt's edge. Past it they fray into the grass (roads.ts), and the verge starts. */
export const SHOULDER = 1.1;
/** A verge's width (m) out from a shoulder, a fence or a field, before it fades into the mown grass over VERGE_FADE. */
const VERGE = 2.4;
const VERGE_FADE = 2;

/** The land map: its texels (RGBA, row by row from minZ, each row from minX), size and the box it covers. */
export interface LandMap {
  data: Uint8Array;
  /** The perpendicular to the passes in RG, their kind in B, 255 in A on worked ground. */
  rows: Uint8Array;
  w: number;
  h: number;
  box: Rect;
}

/** A writer of the land map: `paint` takes the strongest of what is already in a channel and `v` at every texel within `reach` of a feature. */
class Painter {
  readonly data: Uint8Array;
  readonly w: number;
  readonly h: number;
  constructor(readonly box: Rect) {
    this.w = Math.ceil((box.maxX - box.minX) / LAND_STEP);
    this.h = Math.ceil((box.maxZ - box.minZ) / LAND_STEP);
    this.data = new Uint8Array(this.w * this.h * 4);
  }

  /** Over the texels within `reach` of the box (x0, z0, x1, z1), `f` of each texel's middle: a value 0 to 1 for channel `ch`, kept if stronger. */
  each(x0: number, z0: number, x1: number, z1: number, reach: number, ch: number, f: (x: number, z: number, offset: number) => number, add = false): void {
    const b = this.box;
    const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - reach - b.minX) / LAND_STEP));
    const i1 = Math.min(this.w - 1, Math.ceil((Math.max(x0, x1) + reach - b.minX) / LAND_STEP));
    const j0 = Math.max(0, Math.floor((Math.min(z0, z1) - reach - b.minZ) / LAND_STEP));
    const j1 = Math.min(this.h - 1, Math.ceil((Math.max(z0, z1) + reach - b.minZ) / LAND_STEP));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const offset = (j * this.w + i) * 4;
        const v = f(b.minX + (i + 0.5) * LAND_STEP, b.minZ + (j + 0.5) * LAND_STEP, offset);
        if (v <= 0) continue;
        const k = offset + ch;
        const q = Math.round(Math.min(1, v) * 255);
        this.data[k] = add ? Math.min(255, this.data[k]! + q) : Math.max(this.data[k]!, q);
      }
    }
  }

  /** Channel `ch` along the segment a to b: `v` within `inner` of it, fading to nothing `fade` past that. */
  segment(ax: number, az: number, bx: number, bz: number, inner: number, fade: number, ch: number, v = 1, from = 0): void {
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = Math.max(dx * dx + dz * dz, 1e-9);
    this.each(ax, az, bx, bz, inner + fade, ch, (x, z) => {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
      if (d < from) return 0;
      return v * (1 - smooth(inner, inner + fade, d));
    });
  }
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Distance from (x, z) to the rectangle r (0 inside). */
const rectDist = (r: Rect, x: number, z: number): number => Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));

/** Bakes the county's land map from its roads, fences, hedges, fields, drives, plots and pines. */
export function landMap(view: CountryView): LandMap {
  const world = view.world;
  const c = world.layout.country;
  const hasPark = world.layout.plan.name === 'lakefront';
  const P = new Painter(hasPark ? { ...c.bounds, minX: RAVEN_BOX.minX } : c.bounds);
  const R = 0;
  const G = 1;
  const B = 2;
  const A = 3;
  // How lush: the wild ground and the valley dry, the farm plots' pastures and the town's lawns green.
  for (let k = A; k < P.data.length; k += 4) P.data[k] = 77;
  if (hasPark) {
    const r = RAVEN_BOX;
    P.each(r.minX, r.minZ, r.maxX, r.maxZ, 0, A, (x, z) => 0.81 + Math.cos(x / 17) * Math.sin(z / 19) * 0.14);
  }
  for (const plot of c.plots) {
    const lush = plot.kind === 'farm' ? 0.85 : plot.kind === 'town' ? 0.7 : plot.kind === 'venue' ? 0.55 : 0.3;
    P.each(plot.rect.minX, plot.rect.minZ, plot.rect.maxX, plot.rect.maxZ, 10, A, (x, z) => lush * (1 - smooth(0, 10, rectDist(plot.rect, x, z))));
  }
  // The strips of farmland along the roads: mown ones greener than the wild ground, stubble a little, ploughed ones bare.
  const rows = new Uint8Array(P.data.length);
  for (let k = 0; k < rows.length; k += 4) rows[k] = rows[k + 1] = 128;
  for (const { outline, kind, box: b, dx, dz } of countyPatches(world.layout)) {
    const work = [Math.round(128 - dz * 127), Math.round(128 + dx * 127), ROW_KIND[kind], 255];
    const v = kind === 'ploughed' ? 0.8 : kind === 'mown' ? 0.9 : 0.55;
    P.each(b.minX, b.minZ, b.maxX, b.maxZ, 0, kind === 'ploughed' ? G : A, (x, z, offset) => {
      if (!outline.contains(x, z)) return 0;
      rows.set(work, offset);
      let edge = Infinity;
      for (const line of outline.loops) edge = Math.min(edge, nearestOnLine(line, x, z, true).d);
      return v * smooth(0, 1.6, edge);
    });
  }
  // Green down to the lake.
  P.each(c.lake.minX, c.lake.minZ, c.lake.maxX, c.lake.maxZ, 60, A, (x, z) => 0.95 * (1 - smooth(10, 60, rectDist(c.lake, x, z))));
  // The verges: along both sides of every road past its shoulder.
  for (const { road, nodes } of world.roads.outerRoads) {
    const edge = road.width / 2 + SHOULDER;
    for (let k = 1; k < nodes.length; k++) {
      const a = world.roads.nodes[nodes[k - 1]!]!;
      const b = world.roads.nodes[nodes[k]!]!;
      P.segment(a.x, a.z, b.x, b.z, edge + VERGE, VERGE_FADE, R, 1, edge - 0.3);
      // What runs off the road stands in the ditch along it, green when the rest has dried.
      P.segment(a.x, a.z, b.x, b.z, edge + 2.6, 1.2, A, 0.92, edge + 0.9);
    }
  }
  // Along the fences, round the hedges' feet and the poles, round every field.
  const props = world.layout.props;
  for (let i = c.firstProp; i < props.length; i++) {
    const p = props[i]!;
    if (p.kind === 'fence') {
      // A run of fence lies along its local x (props.ts placed): (cos rot, -sin rot).
      const hx = (Math.cos(p.rot) * FENCE_RUN * p.scale) / 2;
      const hz = (-Math.sin(p.rot) * FENCE_RUN * p.scale) / 2;
      P.segment(p.x - hx, p.z - hz, p.x + hx, p.z + hz, 1.1, 1.4, R, 0.95);
    } else if (p.kind === 'pine') {
      // Needles under the pines, as thick as they stand.
      const r = 3.4 * p.scale;
      P.each(p.x, p.z, p.x, p.z, r + 2, B, (x, z) => 0.6 * (1 - smooth(r * 0.5, r + 2, Math.hypot(x - p.x, z - p.z))), true);
    } else if (p.kind === 'tree') {
      // Fallen leaves and bare soil under a broad crown.
      const r = 2.7 * p.scale;
      P.each(p.x, p.z, p.x, p.z, r + 1.6, B, (x, z) => 0.8 * (1 - smooth(r * 0.45, r + 1.6, Math.hypot(x - p.x, z - p.z))), true);
    } else if (p.kind === 'windpump') {
      // Trodden mud round the stock tank.
      P.each(p.x, p.z, p.x, p.z, 8, G, (x, z) => 0.8 * (1 - smooth(3, 8, Math.hypot(x - p.x, z - p.z))));
    }
  }
  for (const pole of c.oddities.poles) P.each(pole.x, pole.z, pole.x, pole.z, 2.5, R, (x, z) => 1 - smooth(0.8, 2.5, Math.hypot(x - pole.x, z - pole.z)));
  for (const h of [...c.farms.hedges, ...c.valley.hedges]) P.each(h.minX, h.minZ, h.maxX, h.maxZ, 3.5, R, (x, z) => 1 - smooth(1.5, 3.5, rectDist(h, x, z)));
  for (const f of [...c.farms.fields, ...c.valley.fields]) P.each(f.rect.minX, f.rect.minZ, f.rect.maxX, f.rect.maxZ, 5, R, (x, z) => 0.9 * (1 - smooth(2.5, 5, rectDist(f.rect, x, z))));
  // Dirt where vehicles turn off the road into a farm: a splay round the drive's mouth, and worn verges along its first metres.
  const drives: Array<readonly [number, number, number, number]> = [...c.farms.farmsteads.map((f) => f.drive), c.valley.ranch.drive];
  for (const [ax, az, bx, bz] of drives) {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1) continue;
    P.each(ax, az, ax, az, 9, G, (x, z) => 0.9 * (1 - smooth(3, 9, Math.hypot(x - ax, z - az))));
    P.segment(ax, az, ax + ((bx - ax) / len) * 14, az + ((bz - az) / len) * 14, 3.5, 1.5, G, 0.55);
  }
  // Dry Creek's ground is trodden bare round its buildings, along its boardwalks and out past its lots.
  const town = c.places.town;
  for (const [r, bare, out] of [
    ...town.stores.map((s) => [s.body, 1.1, 4.2] as const), ...town.boardwalks.map((r) => [r, 1.2, 3.6] as const), ...town.lots.map((r) => [r, 0.5, 5] as const),
    ...town.elevator.silos.map((q) => [{ minX: q.x - 3.3, minZ: q.z - 3.3, maxX: q.x + 3.3, maxZ: q.z + 3.3 }, 1.5, 7] as const),
  ]) P.each(r.minX, r.minZ, r.maxX, r.maxZ, out, G, (x, z) => 0.95 * (1 - smooth(bare, out, rectDist(r, x, z))));
  for (const [q, r] of [[town.tower, 5], [town.cob, 3]] as const) P.each(q.x, q.z, q.x, q.z, r + 4, G, (x, z) => 0.85 * (1 - smooth(r, r + 4, Math.hypot(x - q.x, z - q.z))));
  // Dust and tyre tracks round the pumps at Valley Cross.
  P.each(PASS_APRON.minX, PASS_APRON.minZ, PASS_APRON.maxX, PASS_APRON.maxZ, 6, G, (x, z) => 0.95 * (1 - smooth(1, 6, rectDist(PASS_APRON, x, z))));
  // Where boats are pulled up by the lake's dock, and the ways trodden there from the pull-out and along the water.
  const boat = c.lakeland.rowboat;
  P.each(boat.x, boat.z, boat.x, boat.z, 9, G, (x, z) => 0.95 * (1 - smooth(2.5, 9, Math.hypot(x - boat.x, z - boat.z))));
  for (const [x, z] of [[-1862, -266], [-1866, -275]] as const) P.segment(boat.x, boat.z, x, z, 0.8, 1.6, G, 0.85);
  // A path to the Soundline trestle. Break the stubble rows where
  // the foot traffic has worn them away, leaving the edges ragged.
  if (hasSoundline(world.layout)) {
    const line = VALLEY_APPROACH;
    const bare = [128, 128, 0, 0];
    P.each(line[0]!, line[1]!, line.at(-2)!, line.at(-1)!, 6, G, (x, z, offset) => {
      const { d } = nearestOnLine(line, x, z);
      if (d < 2.1) rows.set(bare, offset);
      return 1 - smooth(1.1, 3.1, d);
    });
  }
  for (const d of c.valley.drives) {
    // The valley's drives are rectangles from the loop: the end nearest the road (the loop runs along their short side).
    P.each(d.minX, d.minZ, d.maxX, d.maxZ, 4, G, (x, z) => 0.5 * (1 - smooth(1, 4, rectDist(d, x, z))));
  }
  // Use the same origin when sampling as when painting. The Lakefront
  // raster starts at Raven Head, 608 m west of the county proper.
  return { data: P.data, rows, w: P.w, h: P.h, box: P.box };
}

/** Byte values for the ground shader and the grass cards. */
export const ROW_KIND = { mown: 0, stubble: 128, ploughed: 255 } as const;

export function rowMap(map: LandMap): THREE.DataTexture {
  const t = new THREE.DataTexture(map.rows, map.w, map.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The land map as a texture, linear (it is data), mipmapped, clamped at the county's edges. */
export function landTexture(map: LandMap): THREE.DataTexture {
  const t = new THREE.DataTexture(map.data, map.w, map.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Tilts a normal by a height (m) given per pixel, as three's bump map does: furrows and crumbs that the sun lights from its side. */
export const RELIEF_GLSL = /* glsl */ `
vec3 landRelief( vec3 n, vec3 at, float h, float face ) {
  vec3 sx = dFdx( at ), sy = dFdy( at );
  vec3 r1 = cross( sy, n ), r2 = cross( n, sx );
  float det = dot( sx, r1 ) * face;
  return normalize( abs( det ) * n - sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ) );
}`;

/** The land shading's uniforms: the map, the box it covers (minX, minZ, 1 / width, 1 / depth), the noise. */
export interface LandUniforms {
  uLandMap: { value: THREE.Texture };
  uLandBox: { value: THREE.Vector4 };
  /** The farmland's rows (rowMap), over the same box. */
  uRowMap: { value: THREE.Texture };
  uGroundNoise: { value: THREE.Texture };
  /** The scans of bare ground (landScan). */
  uLandScan: { value: THREE.Texture };
  uPassWet: { value: number };
  /** The lake's shore (shoreMap) and the box it covers, as the land's. */
  uShoreMap: { value: THREE.Texture };
  uShoreBox: { value: THREE.Vector4 };
}

/** How far (m) from the water the lake's shore is mapped, and the margin round the lake's box it is mapped in. */
export const SHORE_REACH = 24;
const SHORE_MARGIN = 20;

/** The lake's shore at a metre a texel: how far each is from the nearest water, 0 on it, 1 from SHORE_REACH m. */
export function shoreMap(view: CountryView): { data: Uint8Array; w: number; h: number; box: Rect } {
  const lake = view.world.layout.country.lake;
  const box = { minX: lake.minX - SHORE_MARGIN, minZ: lake.minZ - SHORE_MARGIN, maxX: lake.maxX + SHORE_MARGIN, maxZ: lake.maxZ + SHORE_MARGIN };
  const [w, h] = [Math.round(box.maxX - box.minX), Math.round(box.maxZ - box.minZ)];
  const d = new Float32Array(w * h).fill(SHORE_REACH);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (view.world.baseGround(box.minX + i + 0.5, box.minZ + j + 0.5) < WATER_Y) d[j * w + i] = 0;
  // Two sweeps, each cell a step from its neighbours.
  const relax = (i: number, j: number, di: number, dj: number, step: number): void => {
    const [a, b] = [i + di, j + dj];
    if (a >= 0 && a < w && b >= 0 && b < h) d[j * w + i] = Math.min(d[j * w + i]!, d[b * w + a]! + step);
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (const [di, dj] of [[-1, 0], [0, -1], [-1, -1], [1, -1]] as const) relax(i, j, di, dj, Math.hypot(di, dj));
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [-1, 1]] as const) relax(i, j, di, dj, Math.hypot(di, dj));
  return { data: Uint8Array.from(d, (v) => Math.round((v / SHORE_REACH) * 255)), w, h, box };
}

const LAND_PARS = /* glsl */ `
uniform sampler2D uLandMap;
uniform vec4 uLandBox;
uniform sampler2D uRowMap;
uniform sampler2D uGroundNoise;
uniform sampler2D uLandScan;
uniform float uPassWet;
float passExposure = 0.0;
${PASS_STONE}
uniform sampler2D uShoreMap;
uniform vec4 uShoreBox;
varying vec3 vLandPos;
float landWet = 0.0;
float landFurrow = 0.0;
${RELIEF_GLSL}
float lN( vec2 p ) { return texture2D( uGroundNoise, p ).r; }`;

/**
 * The grass: the PBR set's albedo turned by the land map and the noise. On every tier 1 sample of the map, 1 of the rows, 4 of the noise
 * and 1 of the scans, on High 4 more of the noise and 1 more of the scans; by the lake 1 of its map and 1 more of the scans.
 */
const LAND_GRASS = /* glsl */ `
{
  vec2 lp = vLandPos.xz;
  vec4 land = texture2D( uLandMap, ( lp - uLandBox.xy ) * uLandBox.zw );
  float macro = lN( lp * 0.0071 + 0.13 ) * 0.6 + lN( lp * 0.023 + 0.71 ) * 0.4;
  float mid = lN( lp * 0.11 + 0.37 );
  float fray = lN( lp * 0.47 + 0.59 );
  // The slope from the screen-space normal: 0 level, 1 at about 26 degrees.
  // Its length can be nothing where a pixel's neighbours coincide: divided by at least a little, never normalised to NaN.
  vec3 lc = cross( dFdx( vLandPos ), dFdy( vLandPos ) );
  vec3 ln = lc / max( length( lc ), 1e-8 );
  float slope = clamp( ( 1.0 - abs( ln.y ) ) / 0.1, 0.0, 1.0 );
  float high = smoothstep( 4.0, 20.0, vLandPos.y );
  // Straw on the wild ground, the higher ground and the slopes, as a coastal range is in summer; green on the pastures and by
  // the water, the one going over into the other a few metres at a time.
  float broad = smoothstep( 0.3, 0.7, macro );
  float patchy = smoothstep( 0.32, 0.68, mid );
  float dry = clamp( ( 1.0 - land.a ) * 0.8 + high * 0.4 + slope * 0.25 + ( broad - 0.42 ) * 0.62 + ( patchy - 0.5 ) * 0.34, 0.0, 1.0 );
  // The scan gives the blades and the gaps between them; the season their colour.
#ifdef USE_MAP
  float blade = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / max( dot( textureLod( map, vMapUv, 9.0 ).rgb * diffuse, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-3 );
  blade = mix( blade, 1.0, 0.25 );
#else
  float blade = 1.0;
#endif
  // Lush where it keeps wet, olive where it has been grazed, straw where it has dried; weeds in darker, bluer patches.
  vec3 col = mix( vec3( 0.052, 0.078, 0.026 ), vec3( 0.125, 0.122, 0.048 ), smoothstep( 0.04, 0.4, dry ) );
  col = mix( col, vec3( 0.235, 0.18, 0.085 ), smoothstep( 0.34, 0.88, dry ) );
  float weeds = smoothstep( 0.54, 0.66, mid * 0.6 + fray * 0.4 ) * ( 1.0 - smoothstep( 0.45, 0.8, dry ) );
  col = mix( col, vec3( 0.045, 0.071, 0.033 ), weeds * 0.6 ) * blade;
  col *= mix( 0.84, 1.12, mid ) * mix( 0.9, 1.1, macro );
  // Two scans of one picture: dirt and needles as they lie, and from further off at another scale, so no tile shows.
  // Medium and Low take the second, and the clumps' noise, from the noise they have.
  vec3 scan = texture2D( uLandScan, lp / 3.4 ).rgb;
#ifdef LAND_DETAIL
  vec3 scan2 = texture2D( uLandScan, lp.yx / 13.7 ).rgb;
  float clump = lN( lp * 0.9 + 0.21 );
#else
  vec3 scan2 = vec3( mix( 0.36, 0.64, patchy ) );
  float clump = fray;
#endif
  // The verges: longer grass, yellower, in clumps darker at their feet.
  float verge = land.r * smoothstep( 0.25, 0.6, land.r + ( fray - 0.5 ) * 0.5 );
  vec3 rough = col * mix( vec3( 0.62, 0.66, 0.55 ), vec3( 1.3, 1.2, 0.95 ), smoothstep( 0.35, 0.7, clump ) );
#ifdef LAND_DETAIL
  float heads = smoothstep( 0.72, 0.86, lN( lp * 3.1 + 0.83 ) ) * ( 1.0 - smoothstep( 0.02, 0.08, length( fwidth( lp ) ) ) );
  rough = mix( rough, vec3( 0.42, 0.36, 0.2 ), heads * 0.5 );
  rough *= mix( 0.86, 1.08, lN( lp * 2.3 + 0.11 ) );
  col *= mix( 0.92, 1.05, lN( lp * 1.7 + 0.47 ) );
#endif
  col = mix( col, rough, verge );
  // Bare dirt: where vehicles turn in, round the troughs, and on the ridge's steeper flanks, frayed into the grass.
  float worn = clamp( land.g + slope * smoothstep( 0.55, 0.8, mid ) * 0.9, 0.0, 1.0 );
  vec3 soil = vec3( 0.225, 0.172, 0.118 ) * mix( 0.8, 1.2, mid ) * scan.r * 2.0 * mix( 1.0, scan2.r * 2.0, 0.5 );
  float dirt = smoothstep( 0.35, 0.65, worn + ( fray - 0.5 ) * 0.6 );
  // In the grass it is worn thin in patches, more of them where it is dry: the soil shows between the blades and nowhere has an edge.
  float thinned = smoothstep( 0.5, 0.74, fray * 0.55 + ( 1.0 - mid ) * 0.45 + ( dry - 0.5 ) * 0.12 + ( scan.r - 0.5 ) * 0.3 - ( blade - 1.0 ) * 0.14 );
  col = mix( col, soil * 0.74, thinned * 0.72 );
  col = mix( col, soil, dirt );
  // Farmland, worked in passes: furrows, stubble or the swaths of the last cut, near by, and further off the wider bands that a
  // tractor's turns leave, each until it is finer than the picture.
  vec4 rows = texture2D( uRowMap, ( lp - uLandBox.xy ) * uLandBox.zw );
  vec2 over = ( rows.xy * 255.0 - 128.0 ) / 127.0;
  float worked = smoothstep( 0.55, 0.95, length( over ) );
  if ( worked > 0.0 ) {
    over = normalize( over );
    float at = dot( lp, over ) + ( mid - 0.5 ) * 0.5;
    float px = abs( dot( dFdx( lp ), over ) ) + abs( dot( dFdy( lp ), over ) );
    // The row kind fades to zero with coverage at the headland. Recover the
    // actual kind before choosing a furrow spacing or bare soil turns gold.
    float kind = rows.z / max( rows.w, 0.001 );
    float plough = smoothstep( 0.7, 0.9, kind );
    float straw = smoothstep( 0.2, 0.4, kind ) - plough;
    float gauge = mix( 1.5, 0.92, max( plough, straw ) );
    float furrow = sin( at * 6.2832 / gauge ) * ( 1.0 - smoothstep( 0.2, 0.5, px / gauge ) );
    float swath = sin( at * 6.2832 / 6.0 );
    swath = clamp( swath * 2.5, -1.0, 1.0 ) * ( 1.0 - smoothstep( 0.25, 0.6, px / 6.0 ) );
    vec3 field = mix( col, vec3( 0.29, 0.232, 0.115 ) * mix( 0.8, 1.15, fray ) * mix( 1.0, blade, 0.6 ), straw * 0.7 );
    // Ploughed: clods on the backs of the slices, damp between them.
    float back = clamp( 0.5 + 0.55 * furrow + ( scan.r - 0.5 ) * 1.1, 0.0, 1.0 );
    field = mix( field, mix( vec3( 0.075, 0.053, 0.037 ), vec3( 0.23, 0.172, 0.118 ), back ) * mix( 0.78, 1.18, mid ) * mix( 1.0, scan2.r * 2.0, 0.5 ), plough );
    landFurrow = worked * plough * ( 0.13 * furrow + 0.06 * scan.r * ( 1.0 - smoothstep( 0.03, 0.14, px ) ) );
    field *= 1.0 + furrow * ( 0.1 + 0.12 * straw ) * ( 1.0 - plough ) + swath * ( 0.12 - 0.05 * plough );
    // The cut lies in lines to dry.
    float line = smoothstep( 0.93, 0.99, cos( at * 6.2832 / 6.0 ) + ( fray - 0.5 ) * 0.12 ) * ( 1.0 - smoothstep( 0.3, 1.2, px ) );
    field = mix( field, vec3( 0.3, 0.262, 0.13 ) * mix( 0.75, 1.2, clump ), line * ( 1.0 - plough ) * ( 1.0 - straw ) * 0.75 );
    col = mix( col, field, worked );
  }
  // The forest floor: needles, dark and russet, sparse grass coming through where the trees stand apart.
  float needles = smoothstep( 0.3, 0.75, land.b + ( fray - 0.5 ) * 0.4 ) * ( 1.0 - 0.6 * smoothstep( 0.5, 0.75, mid ) );
  col = mix( col, vec3( 0.15, 0.092, 0.05 ) * mix( 0.8, 1.2, fray ) * scan.b * 2.0 * mix( 1.0, scan2.b * 2.0, 0.5 ), needles * 0.92 );
  // Ground steeper than a lawn grows on is bare rock, in layers (Coyote Pass's carved walls, up to 48 degrees).
  float rock = 1.0 - smoothstep( 0.8, 0.9, abs( ln.y ) );
  if ( inPassCut( lp ) ) {
    // The carved bank climbs as a cosine (world/country/hills.ts). Its grade is h * k * cot(k*d/2).
    // It varies smoothly even where the coarse triangle normal changes abruptly. Fray its edges into the turf.
    float a = clamp( ( abs( lp.y - passCentre.y ) - 17.5 ) * 0.1309, 0.09, 1.57 );
    float grade = vLandPos.y * 0.2618 / tan( a );
    float wash = ( mid - 0.5 ) * 0.5 + ( fray - 0.5 ) * 0.42 + ( scan.g - 0.5 ) * 0.38;
    passExposure = smoothstep( 0.31, 0.78, grade + wash );
    if ( passExposure > 0.0 ) {
      vec3 wall = passStone( vLandPos, length( vViewPosition ) );
      col = mix( col, wall * ( 1.0 - ${WET_DARKEN} * uPassWet ), passExposure );
    }
  } else if ( rock > 0.0 ) {
    float layer = 0.5 + 0.5 * sin( vLandPos.y * 2.3 + 6.0 * macro + 1.5 * mid );
    // Laid on the wall from the side it faces.
    vec2 rp = abs( ln.x ) > abs( ln.z ) ? vLandPos.zy : vLandPos.xy;
    float face = textureLod( uLandScan, rp / 5.0, 0.5 + log2( max( length( vViewPosition ) / 9.0, 1.0 ) ) ).g * 2.0;
    float far = textureLod( uLandScan, rp.yx / 23.0, log2( max( length( vViewPosition ) / 40.0, 1.0 ) ) ).g * 2.0;
    col = mix( col, mix( vec3( 0.2, 0.145, 0.095 ), vec3( 0.27, 0.215, 0.155 ), layer ) * face * mix( 1.0, far, 0.7 ), rock );
  }
  // Round the lake.
  vec2 sq = ( lp - uShoreBox.xy ) * uShoreBox.zw;
  if ( min( sq.x, sq.y ) > 0.0 && max( sq.x, sq.y ) < 1.0 ) {
    float off = texture2D( uShoreMap, sq ).r * ${SHORE_REACH.toFixed(1)};
    float up = vLandPos.y - ( ${WATER_Y.toFixed(3)} );
    // How far up the shore, its line pushed about by some metres and then torn at its edge.
    float w = off + ( macro - 0.5 ) * 9.0 + ( mid - 0.5 ) * 5.0 + ( fray - 0.5 ) * 2.6;
    // Past 15 m the shore changes nothing, past 6.4 m there is no mud: neither is worked out there.
    if ( w < 15.0 ) {
      // Above it the grass is thin and trodden flat, with the dirt showing through.
      float thin = 1.0 - smoothstep( 6.0, 15.0, w );
      vec3 trodden = mix( col * vec3( 1.02, 0.94, 0.8 ), vec3( 0.205, 0.155, 0.1 ) * scan.r * 2.0, smoothstep( 0.4, 0.62, fray * 0.5 + blade * 0.12 + thin * 0.3 ) );
      col = mix( col, trodden, thin );
    }
    if ( w < 6.4 ) {
      float soak = 1.0 - smoothstep( 0.05, 0.3 + fray * 0.35, up );
      vec3 mud = mix( vec3( 0.17, 0.128, 0.085 ), vec3( 0.235, 0.19, 0.135 ), smoothstep( 0.2, 0.7, up ) ) * mix( 0.85, 1.12, mid ) * scan.r * 2.0 * mix( 1.0, scan2.r * 2.0, 0.6 );
      // Stones lie in it in drifts, of more colours than the mud.
      vec3 cobble = texture2D( uLandScan, lp / 1.15 ).rgb;
      float drift = smoothstep( 0.46, 0.62, clump * 0.45 + macro * 0.55 ) * smoothstep( 0.42, 0.62, cobble.g );
      mud = mix( mud, mix( vec3( 0.3, 0.27, 0.23 ), vec3( 0.4, 0.38, 0.35 ), fray ) * cobble.g * 1.7, drift * 0.8 );
      mud *= mix( 1.0, 0.46, soak );
      float bare = 1.0 - smoothstep( 3.2, 6.4, w );
      col = mix( col, mud, bare );
      landWet = soak * bare;
    }
  }
  diffuseColor.rgb = col;
}`;

/** Dirt, rock and the pines' floor, the light and dark of each in red, green and blue (0.5 its mean): the scan, or an even grey without it. */
export function landScan(): THREE.Texture {
  const scan = assets.texture('tex.land.orm');
  if (scan) {
    scan.wrapS = scan.wrapT = THREE.RepeatWrapping;
    scan.anisotropy = 4;
    return scan;
  }
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** Chains the land's shading onto the grass. On the software tier it only tints it. */
export function landPatch(mat: THREE.MeshStandardMaterial, u: LandUniforms, software: boolean): THREE.MeshStandardMaterial {
  // The software tier takes the county's deeper green as a flat tint.
  if (software) {
    mat.color.multiply(new THREE.Color(0.85, 0.75, 0.75));
    return mat;
  }
  const prior = mat.onBeforeCompile;
  const priorKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey.bind(mat) : null;
  mat.onBeforeCompile = (shader, renderer) => {
    prior.call(mat, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLandPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLandPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${LAND_PARS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${LAND_GRASS}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = landRelief( normal, - vViewPosition, landFurrow, faceDirection );
        if ( passExposure > 0.0 ) normal = normalize( mix( normal, nonPerturbedNormal - passGrain, passExposure ) );`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix( roughnessFactor, mix( 0.96, 0.6, uPassWet ), passExposure );
        roughnessFactor = mix( roughnessFactor, 0.3, landWet );`)
      // Blades and crumbs shade each other from a low sun: dry ground does not shine at a glance as a board would.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularF90 *= mix( 0.25, 1.0, max( landWet, step( material.roughness, 0.6 ) ) );`);
  };
  mat.customProgramCacheKey = () => `${priorKey ? priorKey() : ''}|gta7-land-grass`;
  // The city's wall and bounce maps end before the county. With both bound this shader
  // needs 17 fragment samplers on High, above WebGL 2's guaranteed 16.
  mat.defines = { ...(mat.defines ?? {}), GTA7_OPEN_COUNTRY: '', LAND_DETAIL: '' };
  return mat;
}

/** The land materials' detail by tier: LAND_DETAIL on High only. */
export function setLandTier(mats: readonly THREE.Material[], high: boolean): void {
  for (const m of mats) {
    if (('LAND_DETAIL' in (m.defines ?? {})) === high) continue;
    const d = { ...(m.defines ?? {}) };
    if (high) d.LAND_DETAIL = '';
    else delete d.LAND_DETAIL;
    m.defines = d;
    m.needsUpdate = true;
  }
}

/** The lake's pebbles and stones: how many, their sizes (m), the band of the beach they lie in (m over the water). */
const STONES = { count: 260, min: 0.1, max: 0.42, low: -0.12, high: 0.8 } as const;

/** The side (m) of the buckets drawnGround sorts the ground's triangles into. */
const BUCKET = 4;

/**
 * The height the ground near `box` is drawn at (the near meshes' own triangles): the lattice's chords run up to 0.22 m off
 * `groundHeight` on the lake's beach, more than a pebble's size. Null where nothing is drawn.
 */
export function drawnGround(view: CountryView, box: Rect): (x: number, z: number) => number | null {
  const cells = new Map<string, number[][]>();
  for (const o of view.group.children) {
    if (!(o instanceof THREE.Mesh) || (o.name !== 'country-shore' && o.name !== 'country-sand' && o.name !== 'country-grass')) continue;
    const p = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    const index = (o.geometry as THREE.BufferGeometry).index;
    for (let i = 0; i < (index ? index.count : p.count); i += 3) {
      const t: number[] = [];
      for (let k = 0; k < 3; k++) {
        const v = index ? index.getX(i + k) : i + k;
        t.push(p.getX(v), p.getY(v), p.getZ(v));
      }
      const x0 = Math.min(t[0]!, t[3]!, t[6]!);
      const x1 = Math.max(t[0]!, t[3]!, t[6]!);
      const z0 = Math.min(t[2]!, t[5]!, t[8]!);
      const z1 = Math.max(t[2]!, t[5]!, t[8]!);
      if (x1 < box.minX || x0 > box.maxX || z1 < box.minZ || z0 > box.maxZ) continue;
      for (let cx = Math.floor(Math.max(x0, box.minX) / BUCKET); cx <= Math.floor(Math.min(x1, box.maxX) / BUCKET); cx++) {
        for (let cz = Math.floor(Math.max(z0, box.minZ) / BUCKET); cz <= Math.floor(Math.min(z1, box.maxZ) / BUCKET); cz++) {
          const key = `${cx},${cz}`;
          let list = cells.get(key);
          if (!list) cells.set(key, (list = []));
          list.push(t);
        }
      }
    }
  }
  return (x, z) => {
    let best: number | null = null;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of cells.get(`${Math.floor(x / BUCKET)},${Math.floor(z / BUCKET)}`) ?? []) {
      const d = (bz! - cz!) * (ax! - cx!) + (cx! - bx!) * (az! - cz!);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz! - cz!) * (x - cx!) + (cx! - bx!) * (z - cz!)) / d;
      const v = ((cz! - az!) * (x - cx!) + (ax! - cx!) * (z - cz!)) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = u * ay! + v * by! + (1 - u - v) * cy!;
      if (best === null || y > best) best = y;
    }
    return best;
  };
}

/**
 * Stones on the lake's beach (High's ring only, CountryView.addFlowers): the foreshore's lumps at their coarsest (20
 * triangles), grey-brown, a few to a metre of shore in the band just over the waterline, half sunk, in clusters. Placed
 * by a seeded walk over the lake's box: the beach is where the ground stands in the band.
 */
export function shoreStones(view: CountryView): THREE.BufferGeometry {
  const world = view.world;
  const lake = world.layout.country.lake;
  const rng = new Rng(5150);
  const shapes = Array.from({ length: 4 }, (_, v) => boulder(77 + v, 0));
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const rock = new THREE.Color();
  const drawn = drawnGround(view, { minX: lake.minX - 24, minZ: lake.minZ - 24, maxX: lake.maxX + 24, maxZ: lake.maxZ + 24 });
  for (let tries = 0; parts.length < STONES.count && tries < 60000; tries++) {
    let x = rng.range(lake.minX - 14, lake.maxX + 14);
    let z = rng.range(lake.minZ - 14, lake.maxZ + 14);
    const y0 = world.groundHeight(x, z) - WATER_Y;
    if (y0 < STONES.low || y0 > STONES.high) continue;
    // A cluster of one to four round the spot.
    for (let k = 0, n = rng.int(1, 4); k < n && parts.length < STONES.count; k++) {
      x += rng.range(-0.6, 0.6);
      z += rng.range(-0.6, 0.6);
      const sim = world.groundHeight(x, z);
      if (sim - WATER_Y < STONES.low - 0.1 || sim - WATER_Y > STONES.high + 0.2) continue;
      const y = drawn(x, z);
      if (y === null) continue;
      const s = STONES.min + (STONES.max - STONES.min) * rng.next() ** 2.2;
      const g = shapes[rng.int(0, shapes.length - 1)]!.clone();
      g.applyMatrix4(m.compose(new THREE.Vector3(x, y - s * 0.2, z), q.setFromAxisAngle(up, rng.range(0, Math.PI * 2)), new THREE.Vector3(s, s * rng.range(0.7, 1), s * rng.range(0.8, 1.2))));
      const geo = g.index ? g.toNonIndexed() : g;
      geo.computeVertexNormals();
      rock.setRGB(0.27, 0.25, 0.22).multiplyScalar(rng.range(0.75, 1.15));
      const n3 = geo.getAttribute('position').count;
      const col = new Float32Array(n3 * 3);
      for (let i = 0; i < n3; i++) col.set([rock.r, rock.g, rock.b], i * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
      parts.push(geo);
    }
  }
  const out = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return out;
}

// Les Collines County's ground: grass on the land, sand on the beaches down to the seabed, and the causeway's verges, cell
// by cell, each cell twice (CountryView.addCell). Its near mesh follows the sim's ground on a 2 m lattice wherever a
// rise (country.rises) reaches the cell, the slopes' triangles within a centimetre of the sim's, and elsewhere draws
// the flat land as a few quads and the beaches on a 4 m lattice. Its far mesh, drawn past COUNTRY_NEAR, follows the
// ground on a 16 m lattice (keeping the cut's 2 m rows), with 3 m skirts hanging under its edges so no gap opens
// where it meets a neighbour's finer mesh. Both take the terrain fog (city/facadeShader.ts): on the hardware tiers the
// far meshes of the cells under a rise stay drawn past the fog's cull, Coyote Ridge's outline in the haze. The city's
// ground surfaces draw it.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CROWN_BOX } from '../../world/country/crown';
import { CAUSEWAY, countryGround } from '../../world/country';
import { mkRect, rectsMinus, rectsOverlap, type Rect } from '../../world/layout';
import { riseBounds } from '../../world/terrain';
import { withTerrainFog } from '../city/facadeShader';
import { NO_EDGE, setGroundAttribute } from '../city/surfaces';
import { GeoBuilder, type UvMode } from '../geo';
import { COUNTRY_CELL } from '../quality';
import type { CountryView, GroundCell } from './index';
import { LAND_STEP as LAND_STEP_M, landMap, landPatch, landScan, landTexture, rowMap, shoreMap } from './land';
import { passBands } from './passCut';

/** Lattices (m) of the near mesh where a rise reaches its cell and elsewhere (the beaches), and of the far mesh. */
const SLOPE_STEP = 2;
const NEAR_STEP = 4;
const FAR_STEP = 16;
/** The far lattice of a drawn coast, whose waterline lies 4 to 12 m off the land. */
const FAR_SHORE_STEP = 8;
/** How far (m) the far mesh's skirts hang under its edges: more than its chords stray from the finer meshes'. */
const SKIRT = 3;

interface Piece {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  cell: GroundCell;
}

/** A distant landscape has many small cells. Store their original triangles
 * together, keeping rises adjacent since they stay visible beyond the fog.
 * Each pass draws runs of visible cells without rewriting the index buffer. */
export class FarGround extends THREE.Mesh {
  readonly spans: Array<{ cell: GroundCell; box: THREE.Box3; sphere: THREE.Sphere; start: number; count: number }> = [];

  constructor(pieces: Piece[]) {
    pieces.sort((a, b) => Number(a.cell.silhouette) - Number(b.cell.silhouette));
    const first = pieces[0]!.mesh;
    // An array tells Three to draw the groups even though they all share one material.
    super(mergeGeometries(pieces.map((p) => p.mesh.geometry)), [first.material]);
    this.name = first.name;
    this.receiveShadow = true;
    this.matrixAutoUpdate = false;
    let start = 0;
    for (const { mesh, cell } of pieces) {
      const g = mesh.geometry;
      const count = g.index!.count;
      // GeoBuilder supplies both bounds, in world coordinates. Match useStaticBounds.
      this.spans.push({ cell, box: g.boundingBox!.expandByScalar(1.1), sphere: g.boundingSphere!, start, count });
      start += count;
    }
  }

  override intersectsFrustum(view: THREE.Frustum): boolean {
    const g = this.geometry;
    g.clearGroups();
    for (const span of this.spans) {
      if (!span.cell.distant || !view.intersectsBox(span.box) || !view.intersectsSphere(span.sphere)) continue;
      const last = g.groups[g.groups.length - 1];
      if (last && last.start + last.count === span.start) last.count += span.count;
      else g.addGroup(span.start, span.count, 0);
    }
    return g.groups.length > 0;
  }
}

/** r and the cell's overlap, or null. */
function clip(r: Rect, cell: Rect): Rect | null {
  const q = mkRect(Math.max(r.minX, cell.minX), Math.max(r.minZ, cell.minZ), Math.min(r.maxX, cell.maxX), Math.min(r.maxZ, cell.maxZ));
  return q.maxX > q.minX && q.maxZ > q.minZ ? q : null;
}

/**
 * Skirts under the sides of q that lie on the cell's edges, facing out of the cell, from the ground at each `step` m of
 * the side down SKIRT m. A neighbour's finer mesh along that edge stands within SKIRT of the far mesh's chords.
 */
function skirts(g: GeoBuilder, q: Rect, cell: Rect, step: number, h: (x: number, z: number) => number, uv: UvMode): void {
  const s = uv.kind === 'world' ? 1 / uv.scale : 0;
  const along = (a: number, b: number) => {
    const out = [a];
    for (let v = (Math.floor(a / step) + 1) * step; v < b - 1e-6; v += step) if (v > a + 1e-6) out.push(v);
    out.push(b);
    return out;
  };
  // Each side from one end to the other with the cell's outside on its left, so the quad faces out.
  const side = (pts: Array<[number, number]>) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1]!;
      const [bx, bz] = pts[i]!;
      const ay = h(ax, az);
      const by = h(bx, bz);
      g.quad(ax, ay - SKIRT, az, bx, by - SKIRT, bz, bx, by, bz, ax, ay, az, [ax * s, -az * s, bx * s, -bz * s, bx * s, -bz * s, ax * s, -az * s]);
    }
  };
  const xs = along(q.minX, q.maxX);
  const zs = along(q.minZ, q.maxZ);
  if (q.minZ === cell.minZ) side(xs.map((x): [number, number] => [x, q.minZ]).reverse());
  if (q.maxZ === cell.maxZ) side(xs.map((x): [number, number] => [x, q.maxZ]));
  if (q.minX === cell.minX) side(zs.map((z): [number, number] => [q.minX, z]));
  if (q.maxX === cell.maxX) side(zs.map((z): [number, number] => [q.maxX, z]).reverse());
}

export function buildCountryGround(view: CountryView): void {
  const world = view.world;
  const country = world.layout.country;
  const surfaces = view.city.ground;
  const grassUv = { kind: 'world', scale: surfaces.tile('grass') } as const;
  const sandUv = { kind: 'world', scale: surfaces.tile('sand') } as const;
  // The lattices sample the ground at their vertices and half a step either side of each for its normal, so a point is
  // asked for by up to three vertices: each point on the quarter-metre grid is worked out once (the county's ground loops
  // over its rises and rounds the lake's shore, about 1.1 million asks for 0.4 million points).
  const memo = new Map<number, number>();
  const ground = (x: number, z: number) => {
    // The eastern foothills have their own surface. Keep the coarse beach
    // underneath so its chords cannot cut through the pass or its paint.
    if (x < CROWN_BOX.maxX && world.layout.plan.name === 'lakefront') return countryGround(country, x, z);
    const qx = x * 4;
    const qz = z * 4;
    if (qx !== Math.round(qx) || qz !== Math.round(qz)) return world.baseGround(x, z);
    const key = (qx + 20000) * 40000 + (qz + 20000);
    let y = memo.get(key);
    if (y === undefined) memo.set(key, (y = world.baseGround(x, z)));
    return y;
  };
  const sandy = (x: number, z: number) => country.shore!.sand(x, z);
  const grassy = (x: number, z: number) => -country.shore!.sand(x, z);
  const fog = view.city.buildingU;
  // The land's own shading (land.ts) over the grass, from a map of what grows where and one of the lake's shore.
  const map = landMap(view);
  view.landMap = map;
  const shore = shoreMap(view);
  const shoreTexture = new THREE.DataTexture(shore.data, shore.w, shore.h, THREE.RedFormat, THREE.UnsignedByteType);
  shoreTexture.magFilter = shoreTexture.minFilter = THREE.LinearFilter;
  shoreTexture.unpackAlignment = 1;
  shoreTexture.needsUpdate = true;
  const u = {
    uLandMap: { value: landTexture(map) as THREE.Texture },
    uRowMap: { value: rowMap(map) as THREE.Texture },
    uLandBox: { value: new THREE.Vector4(map.box.minX, map.box.minZ, 1 / (map.w * LAND_STEP_M), 1 / (map.h * LAND_STEP_M)) },
    uGroundNoise: surfaces.uniforms.uGroundNoise,
    uLandScan: { value: landScan() },
    uPassWet: view.city.wet.uniforms.uWet,
    uShoreMap: { value: shoreTexture as THREE.Texture },
    uShoreBox: { value: new THREE.Vector4(shore.box.minX, shore.box.minZ, 1 / shore.w, 1 / shore.h) },
  };
  const grassMat = withTerrainFog(landPatch(surfaces.material('grass'), u, view.software), fog);
  const sandMat = withTerrainFog(surfaces.patch(surfaces.material('sand'), 'sand'), fog);
  view.land.push(grassMat);
  const lake = country.lake;
  const layers = new Map<string, Piece[]>();
  for (const b of country.isles ? [country.bounds, country.isles] : [country.bounds]) {
    // The beaches and the seabed round the land, short of the causeway's verges.
    const sea = rectsMinus([b], [...country.land, CAUSEWAY]);
    const c = COUNTRY_CELL;
    for (let x0 = Math.floor(b.minX / c) * c; x0 < b.maxX; x0 += c) {
      for (let z0 = Math.floor(b.minZ / c) * c; z0 < b.maxZ; z0 += c) {
        const cell = mkRect(x0, z0, x0 + c, z0 + c);
        const sloped = country.rises.some((rise) => rectsOverlap(riseBounds(rise), cell));
        const near = { grass: new GeoBuilder(false), sand: new GeoBuilder(false), shore: new GeoBuilder(false) };
        const far = { grass: new GeoBuilder(false), sand: new GeoBuilder(false), shore: new GeoBuilder(false) };
        // Where a rise reaches a piece of land it is meshed on the lattice, and the rest of it flat (a rise is 0 at its bounds).
        for (const r of country.land) {
          const q = clip(r, cell);
          if (!q) continue;
          const risen = country.rises.map((rise) => clip(riseBounds(rise), q)).filter((h) => h !== null);
          for (const h of risen) {
            near.grass.heightGrid(h.minX, h.minZ, h.maxX, h.maxZ, SLOPE_STEP, ground, grassUv);
            for (const band of passBands(h)) {
              far.grass.heightGrid(band.minX, band.minZ, band.maxX, band.maxZ, FAR_STEP, ground, grassUv);
              skirts(far.grass, band, cell, FAR_STEP, ground, grassUv);
            }
          }
          for (const f of rectsMinus([q], risen)) {
            near.grass.flat(f.minX, f.minZ, f.maxX, f.maxZ, 0, grassUv);
            far.grass.flat(f.minX, f.minZ, f.maxX, f.maxZ, 0, grassUv);
          }
        }
        for (const r of sea) {
          const q = clip(r, cell);
          if (!q) continue;
          // The lake's holes and their beaches are the land's (its shading knows the shore), the sea's the sand's.
          const k = rectsOverlap(q, lake) ? 'shore' : 'sand';
          const uv = k === 'shore' ? grassUv : sandUv;
          const risen = country.rises.map((rise) => clip(riseBounds(rise), q)).filter((h) => h !== null);
          const lay = (to: typeof near, p: Rect, step: number) => {
            if (!country.shore || k === 'shore') return to[k].heightGrid(p.minX, p.minZ, p.maxX, p.maxZ, step, ground, uv);
            // A drawn coast: grass up to where its sand begins.
            to.grass.heightGridWhere(p.minX, p.minZ, p.maxX, p.maxZ, step, ground, sandy, grassUv.scale);
            to.sand.heightGridWhere(p.minX, p.minZ, p.maxX, p.maxZ, step, ground, grassy, sandUv.scale);
          };
          for (const h of risen) lay(near, h, SLOPE_STEP);
          for (const f of rectsMinus([q], risen)) lay(near, f, NEAR_STEP);
          const farStep = country.shore && k === 'sand' ? FAR_SHORE_STEP : FAR_STEP;
          lay(far, q, farStep);
          skirts(far[k], q, cell, farStep, ground, uv);
        }
        // The causeway's verges either side of its carriageway, which the roads draw over, in the cells they cross.
        const verge = clip(CAUSEWAY, cell);
        if (verge) for (const g of [near.grass, far.grass]) g.flat(verge.minX, verge.minZ, verge.maxX, verge.maxZ, 0, grassUv);
        const mesh = (g: GeoBuilder, mat: THREE.Material, name: string) => {
          if (g.vertexCount === 0) return null;
          const m = new THREE.Mesh(setGroundAttribute(g.build(), [], NO_EDGE), mat);
          m.name = name;
          return m;
        };
        const meshes = (g: typeof near, suffix = '') => [
          mesh(g.grass, grassMat, 'country-grass' + suffix),
          mesh(g.sand, sandMat, 'country-sand' + suffix),
          mesh(g.shore, grassMat, 'country-shore' + suffix),
        ].filter((m) => m !== null);
        const close = meshes(near);
        const distant = meshes(far, '-far');
        // SoftwareMaterials collapses single-material arrays, bypassing draw groups.
        const state = view.addCell(cell, close, view.software ? distant : [], sloped);
        if (!view.software) for (const part of distant) {
          let pieces = layers.get(part.name);
          if (!pieces) layers.set(part.name, pieces = []);
          pieces.push({ mesh: part, cell: state });
        }
      }
    }
  }
  for (const pieces of layers.values()) view.group.add(new FarGround(pieces));
}

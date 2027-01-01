// The county's grass where it stands: clumps off the scan (tufts.webp) on two crossed cards, in tiles of TILE m round the
// camera (RING: a short one on Medium), and among it weeds and flowers in drifts (meadowSheet.ts). Green on the pastures and by the water, straw
// on the wild ground, as the land map has it (land.ts), on the mountains' turf too, thin under the pines and none on dirt, roads, fields and yards. A tile further off draws only the first of its clumps, sorted by
// a hash, and each shrinks into the ground before its tile drops it.

import * as THREE from 'three';
import { assets } from '../assets';
import { highlineEdge } from '../../world/country/highline';
import { PASS_APRON } from '../../world/energy';
import { RAVEN_BOX, bankEdge, trailEdge } from '../../world/country/raven';
import { COVE_CLEAR } from '../../world/country/southCove';
import { onCountyGrass } from '../../world/country';
import { CROWN_BOX } from '../../world/country/crown';
import { KESTREL_BOX } from '../../world/country/kestrel';
import { worldBounds } from '../../world/frame';
import { hashInts, insetRect, rectContains, type CityLayout, type Rect } from '../../world/layout';
import { mountainTurf } from './alpine';
import { swayOnWind } from './lake';
import { LAND_STEP, ROW_KIND, SHOULDER, type LandMap } from './land';
import { barePassRock, serviceClearing, SERVICE_BOX } from './passCut';
import { COLUMNS, FLOWERS, meadowSheet, ROWS, WEEDS } from './meadowSheet';
import { uprightSheet } from './woods';
import type { WindUniforms } from '../props';
import type { QualityTier } from '../quality';
import type { CountryView } from './index';

export const TUFTS_ID = 'tex.tufts.albedo';
const TILE = 12;
type Cover = 'wild' | 'mown' | 'windrow' | 'stubble' | 'ploughed';
type Site = readonly [verge: number, dirt: number, needles: number, lush: number, cover: Cover];
/** How far (m) the grass stands by tier; all of a tile's clumps stand within `full` m, thinning as the square of the distance from there, and it shrinks away over the last `fade`. */
const RING = { high: { reach: 58, full: 17, fade: 16 }, medium: { reach: 30, full: 7.5, fade: 12 } } as const;
/** One clump to a cell of this side (m). */
const CELL = 0.5;
const PER_TILE = (TILE / CELL) ** 2;
const POOL = 100;

/** Clear the planks and bridge walks, allowing for a clump leaning past its foot. */
export function grassDeckBounds(layout: CityLayout): Rect[] {
  return layout.decks.filter((d) => d.frame.rot === 0).map((d) => insetRect(worldBounds(d.frame, d.rect), -0.4));
}

/** Turf stands on their gentler ground (alpine.ts mountainTurf). */
const MOUNTAINS = [CROWN_BOX, KESTREL_BOX];

const unit = (a: number, b: number, c: number) => hashInts(a, b, c) / 4294967296;

/** Two crossed cards a metre wide and a metre high, their foot at the origin. */
function clumpGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], nrm: number[] = [], col: number[] = [], sway: number[] = [], idx: number[] = [];
  for (const [dx, dz] of [[0.5, 0], [0.12, 0.48]] as const) {
    const b = pos.length / 3;
    pos.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    for (let i = 0; i < 4; i++) {
      nrm.push(0, 1, 0);
      // Dark at the foot, where the clump shades itself.
      const c = i < 2 ? 0.5 : 1.12;
      col.push(c, c, c);
      sway.push(i < 2 ? 0 : 0.35);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setIndex(idx);
  return g;
}

interface Slot { mesh: THREE.InstancedMesh; tuft: THREE.InstancedBufferAttribute; key: string; count: number }

export class Meadow {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial | null;
  private readonly pool: Slot[] = [];
  private readonly at = new THREE.Vector2(Infinity, Infinity);
  private readonly off: Rect[];
  private readonly lanes: Array<readonly [number, number, number, number, number]> = [];
  private ring: { reach: number; full: number; fade: number } | null = null;
  private readonly u = { uMeadow: { value: new THREE.Vector3() } };

  constructor(private readonly view: CountryView, private readonly map: LandMap, wind: WindUniforms) {
    this.group.name = 'meadow';
    const c = view.world.layout.country;
    const L = c.lakeland;
    this.off = [
      PASS_APRON,
      ...grassDeckBounds(view.world.layout),
      ...(view.world.layout.plan.name === 'lakefront' ? COVE_CLEAR.map(r => insetRect(r, -0.35)) : []),
      ...c.farms.fields.map((f) => f.rect), ...c.valley.fields.map((f) => f.rect), ...c.farms.farmsteads.map((f) => f.yard),
      ...c.valley.drives, ...L.pads, ...c.places.town.boardwalks, ...c.places.town.lots, c.places.driveIn.lot, c.places.driveIn.drive, c.places.track.drive,
    ];
    for (const l of L.lanes) for (let i = 2; i < l.pts.length; i += 2) this.lanes.push([l.pts[i - 2]!, l.pts[i - 1]!, l.pts[i]!, l.pts[i + 1]!, l.width / 2 + 0.15]);
    for (const [ax, az, bx, bz] of [...c.farms.farmsteads.map((f) => f.drive), c.valley.ranch.drive]) this.lanes.push([ax, az, bx, bz, 3]);
    const { line, width } = c.places.track;
    for (let i = 1; i < line.length; i++) this.lanes.push([line[i - 1]!.x, line[i - 1]!.z, line[i]!.x, line[i]!.z, width / 2 + 0.5]);
    for (const { road, nodes } of view.world.roads.outerRoads) {
      for (let k = 1; k < nodes.length; k++) {
        const a = view.world.roads.nodes[nodes[k - 1]!]!;
        const b = view.world.roads.nodes[nodes[k]!]!;
        this.lanes.push([a.x, a.z, b.x, b.z, road.width / 2 + SHOULDER + 0.4]);
      }
    }
    const sheet = assets.texture(TUFTS_ID);
    if (!sheet) {
      this.material = null;
      return;
    }
    const mat = new THREE.MeshStandardMaterial({ map: meadowSheet(uprightSheet(sheet)), vertexColors: true, alphaTest: 0.38, roughness: 0.85, side: THREE.DoubleSide });
    mat.name = 'meadow';
    swayOnWind(mat, wind, 1.4);
    const prior = mat.onBeforeCompile.bind(mat);
    mat.onBeforeCompile = (shader, renderer) => {
      prior(shader, renderer);
      Object.assign(shader.uniforms, this.u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aTuft;\nuniform vec3 uMeadow;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = vec2( aTuft.x + clamp( uv.x, 0.01, 0.99 ), aTuft.y + clamp( 1.0 - uv.y, 0.01, 0.99 ) ) / vec2( ${COLUMNS.toFixed(1)}, ${ROWS.toFixed(1)} );`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
{
  float mDist = distance( cameraPosition.xz, instanceMatrix[ 3 ].xz );
  float mKeep = min( 1.0, uMeadow.x / max( mDist * mDist, 1.0 ) ) * ( 1.0 - smoothstep( uMeadow.y, uMeadow.z, mDist ) );
  float mRank = float( gl_InstanceID ) / ${PER_TILE.toFixed(1)};
  transformed *= smoothstep( mRank - 0.02, mRank + 0.12, mKeep );
}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );');
    };
    const key = mat.customProgramCacheKey.bind(mat);
    mat.customProgramCacheKey = () => `${key()}|gta7-meadow`;
    this.material = mat;
  }

  setTier(tier: QualityTier | 'software'): void {
    const r = this.ring = this.material && (tier === 'high' || tier === 'medium') ? RING[tier] : null;
    if (r) this.u.uMeadow.value.set(r.full * r.full, r.reach - r.fade, r.reach);
    if (r && !this.pool.length) {
      const geo = clumpGeometry();
      for (let i = 0; i < POOL; i++) {
        const g = geo.clone();
        const tuft = new THREE.InstancedBufferAttribute(new Float32Array(PER_TILE * 2), 2);
        g.setAttribute('aTuft', tuft);
        const mesh = new THREE.InstancedMesh(g, this.material!, PER_TILE);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PER_TILE * 3).fill(1), 3);
        mesh.name = 'meadow';
        mesh.receiveShadow = true;
        mesh.visible = false;
        mesh.matrixAutoUpdate = false;
        this.pool.push({ mesh, tuft, key: '', count: 0 });
        this.group.add(mesh);
      }
      geo.dispose();
    }
    this.group.visible = r !== null;
    if (!r) for (const s of this.pool) s.mesh.visible = false;
    this.at.set(Infinity, Infinity);
  }

  /** Sample the same worked rows as the terrain, including its six-metre swaths of cut hay. */
  private land(x: number, z: number): Site {
    const m = this.map;
    const i = Math.min(m.w - 1, Math.max(0, Math.floor((x - m.box.minX) / LAND_STEP)));
    const j = Math.min(m.h - 1, Math.max(0, Math.floor((z - m.box.minZ) / LAND_STEP)));
    const k = (j * m.w + i) * 4;
    let cover: Cover = 'wild';
    if (m.rows[k + 3]) {
      const work = m.rows[k + 2]!;
      if (work === ROW_KIND.mown) {
        // Match the shader after byte quantisation. Even a 0.2% length
        // error moves the cut hay off its row several kilometres from town.
        const a = m.rows[k]! - 128, b = m.rows[k + 1]! - 128;
        const at = (a * x + b * z) / Math.sqrt(a * a + b * b);
        cover = Math.abs(at - 6 * Math.round(at / 6)) < 0.37 ? 'windrow' : 'mown';
      } else cover = work === ROW_KIND.stubble ? 'stubble' : 'ploughed';
    }
    return [m.data[k]! / 255, m.data[k + 1]! / 255, m.data[k + 2]! / 255, m.data[k + 3]! / 255, cover];
  }

  private fill(slot: Slot, key: string, ti: number, tj: number): void {
    const world = this.view.world;
    const country = world.layout.country;
    const tile = { minX: ti * TILE, minZ: tj * TILE, maxX: (ti + 1) * TILE, maxZ: (tj + 1) * TILE };
    const touches = (r: Rect) => r.maxX > tile.minX && r.minX < tile.maxX && r.maxZ > tile.minZ && r.minZ < tile.maxZ;
    const park = world.layout.plan.name === 'lakefront' && touches(RAVEN_BOX);
    const mountain = world.layout.plan.name === 'lakefront' && MOUNTAINS.some(touches);
    const service = world.layout.plan.name === 'lakefront' && touches(SERVICE_BOX);
    const ground = park || mountain || country.land.some(touches) || (country.shore !== null && country.shore.at((ti + 0.5) * TILE, (tj + 0.5) * TILE) < TILE);
    const off = this.off.filter(touches);
    const lanes = this.lanes.filter(([ax, az, bx, bz, w]) => touches({ minX: Math.min(ax, bx) - w, minZ: Math.min(az, bz) - w, maxX: Math.max(ax, bx) + w, maxZ: Math.max(az, bz) + w }));
    const clumps: Array<{ x: number; y: number; z: number; rank: number; land: Site; i: number; j: number }> = [];
    const n = TILE / CELL;
    for (let i = ti * n; ground && i < (ti + 1) * n; i++) {
      for (let j = tj * n; j < (tj + 1) * n; j++) {
        const x = (i + unit(i, j, 21)) * CELL;
        const z = (j + unit(i, j, 22)) * CELL;
        const slope = mountain ? mountainTurf(x, z) : null;
        if (slope !== null) {
          const y = world.freeGround(x, z, 0.2);
          // Thinner as the ground steepens, and in drifts as the turf's own patches are.
          const drift = 0.5 + 0.5 * Math.sin(x * 0.21 + 1.7 * Math.sin(z * 0.17)) * Math.sin(z * 0.19 + 1.3 * Math.sin(x * 0.13));
          if (y !== null && unit(i, j, 23) > 0.08 + 0.45 * slope + 0.28 * drift) clumps.push({ x, y, z, rank: unit(i, j, 24), land: [0.15, 0, 0, 0.45 + 0.4 * drift, 'wild'], i, j });
          continue;
        }
        if (park) {
          if (!rectContains(RAVEN_BOX, x, z) || bankEdge(x, z) <= 0 || trailEdge(x, z) < 0.32 || highlineEdge(x, z) < 0.52) continue;
        } else if (!onCountyGrass(country, x, z) || barePassRock(country, x, z)) continue;
        if ((service && serviceClearing(x, z)) || off.some((r) => rectContains(r, x, z))) continue;
        const land = this.land(x, z);
        // Bare in patches, as the ground's own noise has it; sparse among the needles.
        const bare = land[4] === 'stubble' ? 0.47 : land[4] === 'mown' ? 0.64 : 0.12;
        if (land[4] === 'ploughed' || land[1] > 0.3 || unit(i, j, 23) < bare + land[2] * 1.1 - land[0] * 0.4) continue;
        const near = lanes.some(([ax, az, bx, bz, w]) => {
          const [dx, dz] = [bx - ax, bz - az];
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(dx * dx + dz * dz, 1e-6)));
          return Math.hypot(x - ax - dx * t, z - az - dz * t) < w;
        });
        if (near) continue;
        const y = world.freeGround(x, z, 0.2);
        if (y === null) continue;
        clumps.push({ x, y, z, rank: unit(i, j, 24), land, i, j });
      }
    }
    clumps.sort((a, b) => a.rank - b.rank);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const s = new THREE.Vector3();
    clumps.forEach((t, k) => {
      const u = (q: number) => unit(t.i, t.j, 30 + q);
      const wave = 0.5 + 0.25 * Math.sin(t.x * 0.13 + 1.3 * Math.sin(t.z * 0.11)) + 0.25 * Math.sin(t.z * 0.17 + 1.1 * Math.sin(t.x * 0.09));
      const cover = t.land[4];
      const dry = cover === 'wild' ? (1 - t.land[3]) * 0.95 + (wave - 0.5) * 0.6 > 0.35 + 0.35 * u(1) : cover !== 'mown';
      // A meadow-wide card cut to ankle height reads as an X from above.
      // Keep the tufts compact between the looser heaps of cut hay.
      const wide = cover === 'wild' ? 0.55 + 0.45 * u(2) + 0.25 * t.land[0]
        : cover === 'windrow' ? 0.4 + 0.24 * u(2)
        : cover === 'stubble' ? 0.17 + 0.17 * u(2)
        : 0.15 + 0.15 * u(2);
      // The verges' and the wild grass stand taller than what the stock keep down.
      const tall = cover === 'windrow' ? 0.24 + 0.12 * u(3)
        : cover === 'stubble' ? 0.14 + 0.1 * u(3)
        : cover === 'mown' ? 0.1 + 0.07 * u(3)
        : wide * (0.62 + 0.3 * u(3)) * (0.45 + 0.75 * wave + 0.5 * t.land[0]) * (1 - 0.25 * t.land[3]);
      // In drifts some metres across, one kind of weed or flower to each, among the grass.
      const [di, dj] = [Math.floor(t.x / 7 + 0.9 * Math.sin(t.z * 0.31)), Math.floor(t.z / 7 + 0.9 * Math.sin(t.x * 0.27))];
      const kind = unit(di, dj, 61);
      const other = cover === 'wild' && u(7) < (kind < 0.3 ? 0.3 : kind < 0.62 ? 0.13 : 0.02);
      const row = !other ? (dry ? 1 : 0) : (kind < 0.3) === !dry ? 2 : 3;
      const column = Math.floor((other ? (unit(di, dj, 62) * 0.8 + u(6) * 0.2) : u(6)) * COLUMNS);
      const size = row === 2 ? (WEEDS[column] === 'clover' ? 0.5 : 0.75) : row === 3 ? (FLOWERS[column] === 'oats' ? 0.9 : 0.58) : 0;
      if (size) s.set(size * (0.7 + 0.5 * u(2)), size * (0.6 + 0.4 * u(3)) * (row === 3 ? 0.95 : 0.7), size * (0.7 + 0.5 * u(2)));
      else s.set(wide, tall, wide);
      m.makeRotationY(u(4) * Math.PI * 2).scale(s).setPosition(t.x, t.y - 0.03, t.z);
      slot.mesh.setMatrixAt(k, m);
      const light = 1.25 + 0.4 * u(5);
      slot.mesh.setColorAt(k, size ? c.setRGB(light * 0.8, light * 0.8, light * 0.76) : dry ? c.setRGB(light * 1.45, light * 1.5, light * 1.35) : c.setRGB(light * 1.75, light * 1.65, light * 1.3));
      slot.tuft.setXY(k, column, row);
    });
    slot.mesh.instanceMatrix.needsUpdate = true;
    slot.mesh.instanceColor!.needsUpdate = true;
    slot.tuft.needsUpdate = true;
    slot.mesh.boundingSphere = null;
    slot.mesh.count = clumps.length;
    if (clumps.length) slot.mesh.computeBoundingSphere();
    slot.key = key;
    slot.count = clumps.length;
  }

  /** Each frame: the tiles round the camera at (x, z), at most a few new ones a frame, looked at again once it has moved a metre. */
  update(x: number, z: number): void {
    if (!this.ring || Math.hypot(x - this.at.x, z - this.at.y) < 1) return;
    const { reach: REACH, full: FULL } = this.ring;
    const { bounds, isles } = this.view.world.layout.country;
    const near = (b: Rect) => x >= b.minX - REACH && x <= b.maxX + REACH && z >= b.minZ - REACH && z <= b.maxZ + REACH;
    if (!near(bounds) && !(isles && near(isles)) && !(this.view.world.layout.plan.name === 'lakefront' && (near(RAVEN_BOX) || MOUNTAINS.some(near)))) {
      for (const s of this.pool) s.mesh.visible = false;
      this.at.set(x, z);
      return;
    }
    const want: Array<{ key: string; i: number; j: number; d: number }> = [];
    for (let i = Math.floor((x - REACH) / TILE); i <= Math.floor((x + REACH) / TILE); i++) {
      for (let j = Math.floor((z - REACH) / TILE); j <= Math.floor((z + REACH) / TILE); j++) {
        const d = Math.hypot(Math.max(i * TILE - x, 0, x - (i + 1) * TILE), Math.max(j * TILE - z, 0, z - (j + 1) * TILE));
        if (d < REACH - 2) want.push({ key: `${i},${j}`, i, j, d });
      }
    }
    want.sort((p, q) => p.d - q.d);
    const keep = new Set(want.map((w) => w.key));
    for (const s of this.pool) if (!keep.has(s.key)) s.mesh.visible = false;
    let filled = 0;
    let done = true;
    for (const w of want) {
      let slot = this.pool.find((s) => s.key === w.key);
      if (!slot) {
        if (filled >= 3) {
          done = false;
          continue;
        }
        slot = this.pool.find((s) => !keep.has(s.key));
        if (!slot) break;
        this.fill(slot, w.key, w.i, w.j);
        filled++;
      }
      const near = Math.max(w.d - 1, 1);
      slot.mesh.count = Math.min(slot.count, Math.ceil(PER_TILE * (Math.min(1, (FULL * FULL) / (near * near)) + 0.02)));
      slot.mesh.visible = slot.mesh.count > 0;
    }
    if (done) this.at.set(x, z);
  }
}

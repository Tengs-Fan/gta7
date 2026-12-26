// Grass that stands: tufts of blades on the lawns and verges round the camera (High only). The ground lies in tiles of
// TILE m; the tiles within REACH hold one instanced draw each, their tufts sorted by a hash, so a tile further off draws
// only the first of them and each tuft shrinks away in the shader before its tile drops it.

import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { CURB_H, WATER_Y } from '../../world/constants';
import { inPlanRect, planRect, worldBounds, type PlanRect } from '../../world/frame';
import { greenPaths, type GreenPath } from '../../world/greens';
import { hashInts, type CityLayout, type Rect } from '../../world/layout';
import { riseAt } from '../../world/terrain';
import { usePassRange } from '../passRange';
import { gabledPath } from './gables';
import { housePaving } from './houses';
import { offLawn } from './parkMap';
import { isPointLawn, shoreLawn } from './shoreLand';
import { onWedge, vergesOf, wedgesOf } from './verges';

const TILE = 8;
/** Tufts stand within this far (m) of the camera, all of them within FULL m. */
const REACH = 22;
const FULL = 6;
const FADE = REACH - 6;
const LEAD = 0.02;
/** One tuft to a cell of this side (m). */
const CELL = 0.125;
const PER_TILE = (TILE / CELL) ** 2;
const POOL = 45;
const BLADES = 7;
// The root offset and blade lean in tuftGeometry together reach less than 25 cm.
const EDGE = 0.25;
const tileBounds = new THREE.Box3();
const projection = new THREE.Matrix4();
const frustum = new THREE.Frustum();
// Include the full height of the tallest scaled blade as well as its lean.
const tuft = new THREE.Sphere(new THREE.Vector3(), 0.32);

/** Tile counts use the nearest corner. Trim the tail to the last tuft that
 * could actually draw, keeping the shader's rank (gl_InstanceID) intact. */
class GrassBatch extends THREE.InstancedMesh {
  private total = 0;

  selectRange(camera: THREE.Camera): boolean {
    this.total = this.count;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld));
    if (!frustum.intersectsBox(this.boundingBox!)) {
      this.count = 0;
      return false;
    }
    const eye = camera.matrixWorld.elements;
    const data = this.instanceMatrix.array;
    for (; this.count > 0; this.count--) {
      const k = this.count - 1, offset = 16 * k + 12;
      const dx = data[offset]! - eye[12], dz = data[offset + 2]! - eye[14];
      const d2 = dx * dx + dz * dz;
      // The vertex shader shrinks to zero at keep <= rank - LEAD. Leave
      // a little room for float rounding, including the first ranks beyond REACH.
      const need = (k / PER_TILE - LEAD - 0.0001) * d2;
      if (need > FULL * FULL) continue;
      if (d2 > FADE * FADE && need > FULL * FULL * (1 - smoothstep(FADE, REACH, Math.sqrt(d2)))) continue;
      tuft.center.fromArray(data, offset);
      if (frustum.intersectsSphere(tuft)) break;
    }
    return this.count > 0;
  }

  restoreRange(): void {
    this.count = this.total;
  }
}

interface Lawn {
  /** Whether a tuft may stand at (x, z), `rim` m clear of its edge. */
  on: (x: number, z: number, rim: number) => boolean;
  /** Blade height, times. */
  tall: number;
}

const unit = (a: number, b: number, c: number) => hashInts(a, b, c) / 4294967296;

/** A tuft of BLADES bent blades round the origin, about 8 cm tall, darker at the root (vertex colours, linear). */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < BLADES; k++) {
    const r = (i: number) => unit(k, i, 0x6a55);
    const a = r(1) * Math.PI * 2;
    const x = (r(2) - 0.5) * CELL * 1.3;
    const z = (r(3) - 0.5) * CELL * 1.3;
    const h = 0.045 + 0.05 * r(4);
    const lean = h * (0.25 + 0.75 * r(5));
    const w = 0.0035 + 0.002 * r(6);
    const face = a + (r(7) - 0.5) * 1.6 + Math.PI / 2;
    const [cx, cz] = [Math.cos(face) * w, Math.sin(face) * w];
    const [lx, lz] = [Math.cos(a) * lean, Math.sin(a) * lean];
    const tone = 0.8 + 0.4 * r(8);
    const dry = r(9) > 0.88 ? 1 : 0;
    const base = pos.length / 3;
    const at = (px: number, py: number, pz: number, t: number) => {
      pos.push(px, py, pz);
      nrm.push(Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25);
      const g = (0.4 + 0.6 * t) * tone;
      col.push(g * (0.085 + 0.045 * t + 0.09 * dry), g * (0.135 + 0.05 * t), g * (0.036 + 0.02 * t + 0.02 * dry));
    };
    at(x - cx, -0.005, z - cz, 0);
    at(x + cx, -0.005, z + cz, 0);
    at(x + lx * 0.35 - cx * 0.8, h * 0.6, z + lz * 0.35 - cz * 0.8, 0.6);
    at(x + lx * 0.35 + cx * 0.8, h * 0.6, z + lz * 0.35 + cz * 0.8, 0.6);
    at(x + lx, h * 0.95, z + lz, 1);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** How far (m) lawn can reach from an outer kerb. */
const SHORE_WIDE = 45;

/** A margin on all sides of the line of x, z pairs. */
function boxRound(line: Float64Array, margin: number): Rect {
  const [x, z] = [0, 1].map((o) => Array.from(line).filter((_, k) => k % 2 === o)) as [number[], number[]];
  return { minX: Math.min(...x) - margin, maxX: Math.max(...x) + margin, minZ: Math.min(...z) - margin, maxZ: Math.max(...z) + margin };
}

export class GrassBlades {
  readonly group = new THREE.Group();
  /** What stands on the lawns and is laid on them, by the tiles it touches. */
  private readonly houses = new Map<string, PlanRect[]>();
  /** The lawns that touch each tile. */
  private readonly tiles = new Map<string, Lawn[]>();
  private readonly pool: Array<{ mesh: THREE.InstancedMesh; key: string; count: number }> = [];
  private readonly at = new THREE.Vector2(Infinity, Infinity);
  private readonly ceiling: number;
  private deferred = false;
  private enabled = false;

  constructor(private readonly layout: CityLayout) {
    this.group.name = 'grass-blades';
    // riseAt adds all overlapping rises. Allow another metre above the roots.
    this.ceiling = CURB_H + 1 + layout.rises.reduce((h, r) => h + r.height + (r.cut?.bank?.height ?? 0), 0);
    const each = <T>(map: Map<string, T[]>, r: Rect, what: T) => {
      for (let i = Math.floor(r.minX / TILE); i <= Math.floor(r.maxX / TILE); i++) for (let j = Math.floor(r.minZ / TILE); j <= Math.floor(r.maxZ / TILE); j++) {
        const k = `${i},${j}`;
        (map.get(k) ?? map.set(k, []).get(k)!).push(what);
      }
    };
    for (const v of vergesOf(layout)) each(this.tiles, v.box, { on: (x, z, rim) => v.contains(x, z, -rim), tall: 1.15 });
    for (const g of layout.ground) if ((g.kind === 'grass' && !isPointLawn(layout, g)) || g.kind === 'yard') each(this.tiles, worldBounds(g.frame, g.rect), { on: (x, z, rim) => inPlanRect(g.frame, g.rect, x, z, -rim), tall: g.kind === 'grass' ? 0.75 : 0.95 });
    // By the water: everywhere the outer kerbs are near.
    const shores = new Map<string, true[]>();
    for (const k of layout.shape ? layout.kerbs : []) each(shores, boxRound(k.back, SHORE_WIDE), true);
    // Only a path close enough to touch the tile can displace a tuft. The
    // grass keeps a rim of at most 12 cm. Allow a metre around each path.
    const paths = new Map<string, GreenPath[]>();
    for (const p of greenPaths(layout)) each(paths, boxRound(p.pts, p.width / 2 + 1), p);
    const empty: GreenPath[] = [];
    for (const key of shores.keys()) {
      const near = paths.get(key) ?? empty;
      (this.tiles.get(key) ?? this.tiles.set(key, []).get(key)!).push({ on: (x, z, rim) => shoreLawn(layout, x, z, near) > rim, tall: 0.75 });
    }
    for (const w of wedgesOf(layout)) if (w.kind === 'grass' || w.kind === 'yard') each(this.tiles, w.box, { on: (x, z) => onWedge(w, x, z), tall: w.kind === 'grass' ? 0.75 : 0.95 });
    for (const b of [...layout.buildings.map((q) => planRect(q.frame, q.rect)), ...housePaving(layout), ...layout.buildings.filter((q) => q.gabled && !q.gabled.shop).map((q) => planRect(q.frame, gabledPath(q)))]) each(this.houses, worldBounds(b.frame, b), b);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on && !this.pool.length) this.build();
    this.group.visible = on;
    this.at.set(Infinity, Infinity);
  }

  private build(): void {
    const geo = tuftGeometry();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    mat.name = 'grass-blades';
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
{
  vec3 root = instanceMatrix[ 3 ].xyz;
  float dist = distance( cameraPosition.xz, root.xz );
  float keep = min( 1.0, ${(FULL * FULL).toFixed(1)} / max( dist * dist, 1.0 ) ) * ( 1.0 - smoothstep( ${FADE.toFixed(1)}, ${REACH.toFixed(1)}, dist ) );
  // The rank of the tuft in its tile (its hash, which the instances are sorted by) against the share kept at this distance.
  float rank = float( gl_InstanceID ) / ${PER_TILE.toFixed(1)};
  transformed *= smoothstep( rank - ${LEAD}, rank + 0.1, keep );
}`)
        // Both sides of a blade take the lawn's light: a blade is not a wall.
        ;
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );');
    };
    mat.customProgramCacheKey = () => 'gta7-grass-blades';
    for (let i = 0; i < POOL; i++) {
      const mesh = new GrassBatch(geo.clone(), mat, PER_TILE);
      usePassRange(mesh);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PER_TILE * 3).fill(1), 3);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.visible = false;
      mesh.matrixAutoUpdate = false;
      this.pool.push({ mesh, key: '', count: 0 });
      this.group.add(mesh);
    }
    geo.dispose();
  }

  private fill(slot: { mesh: THREE.InstancedMesh; key: string; count: number }, key: string, ti: number, tj: number): void {
    const lawns = this.tiles.get(key)!;
    const houses = this.houses.get(key) ?? [];
    const tufts: Array<{ x: number; z: number; h: number; tall: number }> = [];
    const n = TILE / CELL;
    const i0 = ti * n;
    const j0 = tj * n;
    for (let i = i0; i < i0 + n; i++) {
      for (let j = j0; j < j0 + n; j++) {
        const x = (i + unit(i, j, 1)) * CELL;
        const z = (j + unit(i, j, 2)) * CELL;
        // Clear of the lawn's rim by a hand's breadth, less some stragglers.
        const rim = 0.02 + 0.1 * unit(i, j, 3);
        const l = lawns.find((q) => q.on(x, z, rim));
        if (!l || houses.some((q) => inPlanRect(q.frame, q, x, z)) || offLawn(this.layout, x, z)) continue;
        tufts.push({ x, z, h: unit(i, j, 4), tall: l.tall });
      }
    }
    tufts.sort((a, b) => a.h - b.h);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const bounds = slot.mesh.boundingBox ??= new THREE.Box3();
    bounds.makeEmpty();
    tufts.forEach((t, k) => {
      const u = (s: number) => unit(Math.round(t.x * 977), Math.round(t.z * 977), s);
      const s = t.tall * (0.7 + 0.6 * u(1));
      const a = u(2) * Math.PI * 2;
      // Clumps a metre or so across, lusher or drier than their neighbours.
      const patch = 0.5 + 0.25 * Math.sin(t.x * 2.1 + 1.3 * Math.sin(t.z * 1.7)) + 0.25 * Math.sin(t.z * 2.6 + 1.1 * Math.sin(t.x * 1.3));
      m.makeRotationY(a).scale(new THREE.Vector3(1, s * (0.75 + 0.5 * patch), 1)).setPosition(t.x, CURB_H + 0.004 + riseAt(this.layout.rises, t.x, t.z), t.z);
      slot.mesh.setMatrixAt(k, m);
      bounds.expandByPoint(tuft.center.setFromMatrixPosition(m));
      slot.mesh.setColorAt(k, c.setRGB(1.2 - 0.35 * patch, 0.92 + 0.12 * patch, 0.95).multiplyScalar(0.85 + 0.3 * u(3)));
    });
    slot.mesh.instanceMatrix.needsUpdate = true;
    slot.mesh.instanceColor!.needsUpdate = true;
    bounds.expandByScalar(tuft.radius);
    // The same expanded bounds cover every blade. Avoid a second walk over all
    // the instance matrices to produce the renderer's broad-phase sphere.
    bounds.getBoundingSphere(slot.mesh.boundingSphere ??= new THREE.Sphere());
    slot.mesh.count = tufts.length;
    slot.key = key;
    slot.count = tufts.length;
  }

  /** Each frame: the tiles round the camera at (x, z), redone once it has moved half a metre. */
  update(x: number, z: number, camera?: THREE.Camera): void {
    if (!this.enabled) return;
    if (Math.hypot(x - this.at.x, z - this.at.y) >= 0.5) this.at.set(x, z);
    else if (!this.deferred) return;
    this.deferred = false;
    const airborne = camera && camera.position.y > this.ceiling;
    if (airborne) frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    x = this.at.x;
    z = this.at.y;
    const want: Array<{ key: string; i: number; j: number; d: number }> = [];
    for (let i = Math.floor((x - REACH) / TILE); i <= Math.floor((x + REACH) / TILE); i++) {
      for (let j = Math.floor((z - REACH) / TILE); j <= Math.floor((z + REACH) / TILE); j++) {
        const key = `${i},${j}`;
        if (!this.tiles.has(key)) continue;
        const d = Math.hypot(Math.max(i * TILE - x, 0, x - (i + 1) * TILE), Math.max(j * TILE - z, 0, z - (j + 1) * TILE));
        if (d < REACH) want.push({ key, i, j, d });
      }
    }
    want.sort((a, b) => a.d - b.d);
    const keep = new Set(want.map((w) => w.key));
    for (const s of this.pool) if (!keep.has(s.key)) s.mesh.visible = false;
    for (const w of want) {
      let slot = this.pool.find((s) => s.key === w.key);
      if (!slot) {
        // In a flyover nearby tiles can lie entirely below the view. Only the
        // main camera draws them. A tilt can bring them back without any travel.
        if (airborne) {
          tileBounds.min.set(w.i * TILE - EDGE, WATER_Y - 1, w.j * TILE - EDGE);
          tileBounds.max.set((w.i + 1) * TILE + EDGE, this.ceiling, (w.j + 1) * TILE + EDGE);
          if (!frustum.intersectsBox(tileBounds)) {
            this.deferred = true;
            continue;
          }
        }
        slot = this.pool.find((s) => !keep.has(s.key));
        if (!slot) break;
        this.fill(slot, w.key, w.i, w.j);
      }
      // The camera may come half a metre nearer before the next pass.
      const near = Math.max(w.d - 0.5, 1);
      slot.mesh.count = Math.min(slot.count, Math.ceil(PER_TILE * (Math.min(1, (FULL * FULL) / (near * near)) + LEAD)));
      slot.mesh.visible = slot.mesh.count > 0;
    }
  }

  dispose(): void {
    for (const s of this.pool) {
      s.mesh.geometry.dispose();
      s.mesh.dispose();
    }
    if (this.pool[0]) (this.pool[0].mesh.material as THREE.Material).dispose();
  }
}

// Under everything the city lays lies the sea: a slit between two pieces of ground, or a road that ends short of its kerb,
// shows dark water. Drawn from above on a lattice of 10 cm, the city's ground has no such place.

import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CityView } from '../../src/render/city';
import { promenadePlan } from '../../src/render/city/promenade';
import { beachX, shoreLand } from '../../src/render/city/shoreLand';
import { StaticWorld } from '../../src/world/staticWorld';
import { lakePlan } from '../../src/world/lakePlan';
import { streetPlan } from '../../src/world/streetPlan';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const D = 0.1;
/** Samples of open ground that count: a wedge as small as this is left on the waterline, where the straight side of a bridge meets a shore that bends. */
const WEDGE = 15;
/** A slit narrower than this (samples to either side) counts over the water too, between a bridge and its landing. */
const SLIT = 4;

/** The places without ground, as "x z area": water seen where the city is dry, or in a slit between two pieces of ground. */
function open(world: StaticWorld): string[] {
  const b = world.layout.bounds;
  const [x0, z0] = [b.landMinX + 0.03, b.landMinZ - 200.03];
  const [nx, nz] = [Math.ceil((b.beachEndX - x0) / D), Math.ceil((b.landMaxZ + 60 - z0) / D)];
  const laid = new Uint8Array(nx * nz);
  const group = new CityView(world).group;
  group.updateMatrixWorld(true);
  const [p, q, r] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    const at = o.geometry.getAttribute('position');
    const ix = o.geometry.index;
    const lawn = o.name.startsWith('ground');
    for (let k = 0; k < (ix ? ix.count : at.count); k += 3) {
      [p, q, r].forEach((v, n) => v.fromBufferAttribute(at, ix ? ix.getX(k + n) : k + n).applyMatrix4(o.matrixWorld));
      if (Math.min(p.y, q.y, r.y) < -1 || (!lawn && Math.max(p.y, q.y, r.y) > 0.4)) continue;
      const area = (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
      // Facing down it is not seen.
      if (area > -1e-6) continue;
      const j1 = Math.min(nz - 1, Math.floor((Math.max(p.z, q.z, r.z) - z0) / D));
      for (let j = Math.max(0, Math.ceil((Math.min(p.z, q.z, r.z) - z0) / D)); j <= j1; j++) {
        // The row's run inside the triangle.
        const z = z0 + j * D;
        let [lo, hi] = [Infinity, -Infinity];
        for (const [a, c] of [[p, q], [q, r], [r, p]] as const) {
          if (a.z === c.z ? a.z !== z : (a.z < z && c.z < z) || (a.z > z && c.z > z)) continue;
          for (const x of a.z === c.z ? [a.x, c.x] : [a.x + ((c.x - a.x) * (z - a.z)) / (c.z - a.z)]) [lo, hi] = [Math.min(lo, x), Math.max(hi, x)];
        }
        const from = Math.max(0, Math.ceil((lo - x0) / D - 1e-3));
        const to = Math.min(nx - 1, Math.floor((hi - x0) / D + 1e-3));
        if (from <= to) laid.fill(1, j * nx + from, j * nx + to + 1);
      }
    }
  });
  // The county's links are laid by the county (render/country/roads.ts), from the west avenue on.
  for (const m of world.roads.mouths) for (let j = Math.ceil((m.minZ - 0.03 - z0) / D); z0 + j * D <= m.maxZ + 0.03; j++) laid.fill(1, j * nx, j * nx + Math.floor((b.cityMinX - x0) / D) + 1);
  const bare = (k: number) => {
    if (laid[k]) return false;
    const [i, j] = [k % nx, Math.floor(k / nx)];
    const between = (step: number, n: number, of: number) => {
      const side = (s: 1 | -1) => { for (let t = 1; t <= SLIT; t++) if (n + s * t >= 0 && n + s * t < of && laid[k + s * t * step]) return true; return false; };
      return side(1) && side(-1);
    };
    return world.baseGround(x0 + i * D, z0 + j * D) > -0.3 || between(1, i, nx) || between(nx, j, nz);
  };
  const seen = new Uint8Array(nx * nz);
  const out: string[] = [];
  for (let k0 = 0; k0 < laid.length; k0++) {
    if (laid[k0] || seen[k0] || !bare(k0)) continue;
    let n = 0;
    const next = [k0];
    seen[k0] = 1;
    while (next.length) {
      const k = next.pop()!;
      n++;
      for (const t of [k - 1, k + 1, k - nx, k + nx]) if (t >= 0 && t < laid.length && !seen[t] && bare(t)) {
        seen[t] = 1;
        next.push(t);
      }
    }
    if (n > WEDGE) out.push(`${(x0 + (k0 % nx) * D).toFixed(1)} ${(z0 + Math.floor(k0 / nx) * D).toFixed(1)} ${(n * D * D).toFixed(2)} m2`);
  }
  return out;
}

it.each([['the grid', () => new StaticWorld()], ['the plan', () => new StaticWorld(undefined, streetPlan())], ['the Lakefront', () => new StaticWorld(undefined, lakePlan())]] as const)('no water shows through the ground of %s', (_, make) => {
  expect(open(make())).toEqual([]);
}, 60000);

it('the boardwalk of the plan stops where the sand begins', () => {
  const world = new StaticWorld(undefined, streetPlan());
  const { top } = world.layout.beach;
  const over = shoreLand(world).filter((s) => s.kind === 'boards').flatMap((s) => s.ring).filter((p) => p.x > (beachX(top, p.z) ?? Infinity) + 0.2);
  expect(over.map((p) => `${p.x.toFixed(1)} ${p.z.toFixed(1)}`)).toEqual([]);
});

it.each([['the straight grid', null], ['the plan', streetPlan()], ['the Lakefront', lakePlan()]] as const)('no wall of the shore stands up out of a road on %s', (_, plan) => {
  const world = plan ? new StaticWorld(undefined, plan) : new StaticWorld();
  const group = new CityView(world).group;
  group.updateMatrixWorld(true);
  const over = new Set<string>();
  const road = (x: number, z: number) => Math.abs(world.groundHeight(x, z)) < 0.01 && world.isOnRoad(x, z);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !['cliffs', 'quay'].includes(o.name)) return;
    const at = o.geometry.getAttribute('position');
    const ix = o.geometry.index;
    for (let k = 0; k < (ix ? ix.count : at.count); k += 3) {
      v.forEach((p, n) => p.fromBufferAttribute(at, ix ? ix.getX(k + n) : k + n).applyMatrix4(o.matrixWorld));
      for (let e = 0; e < 3; e++) for (let t = 0; t <= 1; t += 1 / 64) {
        const p = v[e]!.clone().lerp(v[(e + 1) % 3]!, t);
        if (p.y > -0.01 && [-0.3, 0.3].every((d) => road(p.x + d, p.z) && road(p.x, p.z + d))) over.add(`${Math.round(p.x)} ${Math.round(p.z)}`);
      }
    }
  });
  expect([...over]).toEqual([]);
});

it.each([['the plan', streetPlan()], ['the Lakefront', lakePlan()]] as const)('the kerb of every bed of the promenade stands round its bed on %s', (_, plan) => {
  const world = new StaticWorld(undefined, plan);
  const group = new CityView(world).group;
  group.updateMatrixWorld(true);
  const at = new Set<string>();
  const key = (x: number, z: number) => `${Math.round(x * 10)} ${Math.round(z * 10)}`;
  const p = new THREE.Vector3();
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.name !== 'promenade-things') return;
    const pos = o.geometry.getAttribute('position');
    for (let k = 0; k < pos.count; k++) {
      p.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld);
      at.add(key(p.x, p.z));
    }
  });
  const { panels } = promenadePlan(world);
  expect(panels.length).toBeGreaterThan(20);
  const lost = panels.flatMap(({ band: b }) => [b.near, b.far].map((d) => b.line.at(b.from, d))).filter((c) => ![-0.1, 0, 0.1].some((x) => [-0.1, 0, 0.1].some((z) => at.has(key(c.x + x, c.z + z)))));
  expect(lost.map((c) => `${c.x.toFixed(1)} ${c.z.toFixed(1)}`)).toEqual([]);
});

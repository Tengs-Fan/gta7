// What the city's view adds to the rows of Saint-Azur's plan stands where it was planned: the trim (cornices, the strips
// and downpipes in the slits, the back doors, the dumpsters) is all on or beside a building.

import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { loadAssetsFromDisk } from '../../src/render/assets/testing';
import { CityView } from '../../src/render/city';
import { joints } from '../../src/render/city/joints';
import { HARDWARE_CHUNK_SIZE } from '../../src/render/spatial';
import { localX, localZ, type PlanRect } from '../../src/world/frame';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';

await vi.hoisted(async () => (await import('../support/canvasStub')).installCanvasStubs());

it('draws all trim over head height on or beside a building, and each strip in its slit', async () => {
  await loadAssetsFromDisk();
  const W = new StaticWorld(undefined, streetPlan());
  const L = W.layout;
  const view = new CityView(W, HARDWARE_CHUNK_SIZE);
  // Every building and garage by the 32 m cells it reaches.
  const cells = new Map<string, PlanRect[]>();
  for (const { frame, rect } of [...L.buildings, ...L.garages]) {
    const [cx, cz] = [(rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2];
    const r = Math.hypot(rect.maxX - rect.minX, rect.maxZ - rect.minZ) / 2 + 4;
    const [x, z] = [frame.x + frame.cos * cx + frame.sin * cz, frame.z + frame.cos * cz - frame.sin * cx];
    for (let i = Math.floor((x - r) / 32); i <= Math.floor((x + r) / 32); i++) for (let k = Math.floor((z - r) / 32); k <= Math.floor((z + r) / 32); k++) (cells.get(`${i} ${k}`) ?? cells.set(`${i} ${k}`, []).get(`${i} ${k}`)!).push({ ...rect, frame });
  }
  const trim: THREE.Mesh[] = [];
  view.group.traverse((o) => { if (o instanceof THREE.Mesh && o.name.startsWith('architectural-trim')) trim.push(o); });
  const slits = joints(L).map((j) => ({ x: (j.ax + j.bx) / 2, z: (j.az + j.bz) / 2, drawn: false }));
  const lost: string[] = [];
  let n = 0;
  for (const m of trim) {
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++, n++) {
      // Low down there are the houses' letter boxes and paths too.
      if (p.getY(i) < 3) continue;
      const [x, z] = [p.getX(i), p.getZ(i)];
      const near = cells.get(`${Math.floor(x / 32)} ${Math.floor(z / 32)}`) ?? [];
      if (!near.some((r) => { const [lx, lz] = [localX(r.frame, x, z), localZ(r.frame, x, z)]; return lx > r.minX - 4 && lx < r.maxX + 4 && lz > r.minZ - 4 && lz < r.maxZ + 4; })) lost.push(`${x.toFixed(0)}, ${p.getY(i).toFixed(0)}, ${z.toFixed(0)}`);
    }
    for (const s of slits) for (let i = 0; !s.drawn && i < p.count; i++) s.drawn = Math.abs(p.getX(i) - s.x) < 0.5 && Math.abs(p.getZ(i) - s.z) < 0.5 && p.getY(i) < 0.3;
  }
  expect(n).toBeGreaterThan(100000);
  expect([...new Set(lost)].slice(0, 8)).toEqual([]);
  expect(slits.filter((s) => !s.drawn).length).toBe(0);
});

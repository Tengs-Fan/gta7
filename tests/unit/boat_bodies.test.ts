// The authored boats (render/boatBodies.ts, built by scripts/assets/boats): they stand where the simulation, the riders,
// the lamps and the foam of boatModels.ts say, near and far, and the moored cruisers inside the colliders' hull.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadAssetsFromDisk } from '../../src/render/assets/testing';
import { boatBody, mooredCruiser, type BoatLevel } from '../../src/render/boatBodies';
import { boatModel } from '../../src/render/boatModels';
import { boatKinds, BoatView } from '../../src/render/boatView';
import { finishU, paletteMaterial, triangles, type FinishName } from '../../src/render/shapeKit';
import { VEHICLE_SPECS } from '../../src/sim/specs';
import { BOAT_HULL, BOAT_ROOF } from '../../src/world/staticWorld';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.kind === 'boat' });
});

const total = (l: BoatLevel): number => triangles(l.paint) + triangles(l.fittings) + (l.glass ? triangles(l.glass) : 0);
const mesh = (l: BoatLevel): THREE.Mesh[] => [l.paint, l.fittings].map((g) => new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
const hits = (l: BoatLevel, from: THREE.Vector3, dir: THREE.Vector3): THREE.Intersection[] => {
  const r = new THREE.Raycaster(from, dir.clone().normalize());
  return r.intersectObjects(mesh(l), false).sort((a, b) => a.distance - b.distance);
};
const v = (p: { x: number; y: number; z: number }): THREE.Vector3 => new THREE.Vector3(p.x, p.y, p.z);

describe('the authored boats', () => {
  it.each([...boatKinds(), 'cruiser'])('the %s has a near and a far version, sound normals and no more triangles than its share', (kind) => {
    const [near, far] = boatBody(kind)!;
    console.log(`[boats] ${kind}: ${total(near)} / ${total(far)} triangles`);
    expect(total(near)).toBeLessThan(24_000);
    expect(total(far)).toBeLessThan(4_500);
    for (const l of [near, far]) for (const g of [l.paint, l.fittings]) {
      const n = g.getAttribute('normal');
      let bad = 0;
      for (let i = 0; i < n.count; i++) if (!(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.02)) bad++;
      expect(bad).toBe(0);
      for (const a of (g.getAttribute('uv').array as Float32Array)) expect(a).toBeGreaterThanOrEqual(0);
    }
    // Both levels fill the same space, so the change from one to the other shows no jump.
    const box = (l: BoatLevel) => new THREE.Box3().setFromBufferAttribute(l.fittings.getAttribute('position') as THREE.BufferAttribute);
    expect(box(near).min.distanceTo(box(far).min)).toBeLessThan(0.06);
    expect(box(near).max.distanceTo(box(far).max)).toBeLessThan(0.06);
  });

  it.each(boatKinds())("the %s's seats, helm and lamps are where its riders and lamps are put", (kind) => {
    const m = boatModel(kind);
    const [near] = boatBody(kind)!;
    const down = new THREE.Vector3(0, -1, 0);
    for (const s of m.seats) {
      // A cushion or thwart under the hips, 0 to 6 cm down, and the sole under each foot.
      const seat = hits(near, v(s.hip).add(new THREE.Vector3(0, 0.05, 0)), down)[0]!;
      expect(s.hip.y - seat.point.y).toBeGreaterThan(-0.03);
      expect(s.hip.y - seat.point.y).toBeLessThan(0.06);
      for (const f of s.feet) expect(Math.abs(hits(near, v(f).add(new THREE.Vector3(0, 0.1, 0)), down)[0]!.point.y - f.y)).toBeLessThan(0.02);
    }
    const p = near.fittings.getAttribute('position');
    const nearest = (at: THREE.Vector3): number => {
      let d = Infinity;
      for (let i = 0; i < p.count; i++) d = Math.min(d, Math.hypot(p.getX(i) - at.x, p.getY(i) - at.y, p.getZ(i) - at.z));
      return d;
    };
    for (const h of m.helm.points) expect(nearest(h)).toBeLessThan(0.03);
    // Each lamp stands on something of the boat's.
    for (const l of [m.bowLamp, m.sternLamp]) expect(nearest(l.at) - l.size.y / 2).toBeLessThan(0.035);
  });

  it.each(boatKinds())("the %s's hull meets the water along the outline the foam is laid by", (kind) => {
    const m = boatModel(kind);
    const [near] = boatBody(kind)!;
    let worst = 0;
    for (const w of m.waterline) {
      if (w.y < -m.length / 2 + 0.1 || w.x < 0.12) continue;
      const hit = hits(near, new THREE.Vector3(3, 0.01, w.y), new THREE.Vector3(-1, 0, 0)).find((h) => h.point.x < 1.5);
      worst = Math.max(worst, hit ? Math.abs(hit.point.x - w.x) : 9);
    }
    console.log(`[boats] ${kind}: its waterline within ${(worst * 100).toFixed(1)} cm of the foam's`);
    expect(worst).toBeLessThan(0.13);
    const box = new THREE.Box3().setFromObject(new THREE.Mesh(near.paint)).union(new THREE.Box3().setFromObject(new THREE.Mesh(near.fittings)));
    expect(box.max.x).toBeLessThan(VEHICLE_SPECS[kind].width / 2 + 0.03);
    expect(box.max.z).toBeLessThan(m.length / 2 + 0.1);
  });

  it.each([...boatKinds(), 'cruiser'])('the %s shows no back of a face, which would be a hole to the sea', (kind) => {
    for (const [level, l] of boatBody(kind)!.entries()) {
      const box = new THREE.Box3().setFromBufferAttribute(l.fittings.getAttribute('position') as THREE.BufferAttribute);
      const holes: string[] = [];
      let seen = 0;
      const eyes = [[0, 3, -8], [0, 9, -2], [5, 3, -4], [-5, 3, -4], [5, 3, 5], [-5, 3, 5], [0, 3, 9], [0.3, 1.5, -1.2]].map((e) => new THREE.Vector3(...(e as [number, number, number])));
      for (const [i, eye] of eyes.entries()) {
        for (let a = 0; a <= 24; a++) for (let c = 0; c <= 8; c++) {
          const to = new THREE.Vector3(box.min.x + ((c + 0.37) / 9) * (box.max.x - box.min.x), 0.3, box.min.z + ((a + 0.41) / 25) * (box.max.z - box.min.z));
          const dir = to.sub(eye).normalize();
          const hit = hits(l, eye, dir)[0];
          if (!hit) continue;
          seen++;
          if (hit.face!.normal.dot(dir) > 0.02) holes.push(`eye ${i}: ${hit.point.toArray().map((x) => x.toFixed(2)).join(',')}`);
        }
      }
      console.log(`[boats] ${kind} ${level}: ${holes.length} of ${seen} rays meet a back; ${holes.slice(0, 12).join(' | ')}`);
      // (Far off, a rail's few faces may be open at an end.)
      expect(holes.length / seen).toBeLessThan(level ? 0.03 : 0.006);
    }
  }, 60_000);

  it.each(boatKinds())('BoatView draws the %s with them, the far version in the same draws', (kind) => {
    const view = new BoatView(kind);
    const [near, far] = boatBody(kind)!;
    const own = () => [view.group.getObjectByName('body'), view.group.getObjectByName('fittings')].map((o) => (o as THREE.Mesh).geometry);
    expect(own()).toEqual([near.paint, near.fittings]);
    const drawn = (): number => {
      let n = 0;
      view.group.traverse((o) => o instanceof THREE.Mesh && o.layers.mask === 1 && n++);
      return n;
    };
    const before = drawn();
    view.setDistant(true);
    expect(own()[1]).toBe(far.fittings);
    expect(view.isDistant).toBe(true);
    expect(drawn()).toBe(before);
    expect(before).toBeLessThanOrEqual(4);
    view.setDistant(false);
    expect(own()[1]).toBe(near.fittings);
  });

  it("the moored cruiser lies in the colliders' hull with its hard top at the cabin roof they have, two draws near and far", () => {
    const b = mooredCruiser(0x1f4e79, paletteMaterial()) as THREE.LOD;
    expect(b.levels.map((l) => l.object.children.length)).toEqual([2, 2]);
    b.updateMatrixWorld(true);
    const hull = new THREE.Box3().setFromObject(b.levels[0]!.object.getObjectByName('hull')!);
    expect(hull.min.x).toBeGreaterThan(BOAT_HULL.x0 - 0.05);
    expect(hull.max.x).toBeLessThan(BOAT_HULL.x1 + 0.05);
    expect(hull.min.z).toBeGreaterThan(BOAT_HULL.z0 - 0.05);
    expect(hull.max.z).toBeLessThan(BOAT_HULL.z1 + 0.05);
    const roof = new THREE.Raycaster(new THREE.Vector3(-1.2, 6, 0.62), new THREE.Vector3(0, -1, 0)).intersectObject(b.levels[0]!.object, true)[0]!;
    expect(Math.abs(roof.point.y - BOAT_ROOF)).toBeLessThan(0.05);
  });

  it('the palette darkens what is shut in and leaves the finish itself where it is open', () => {
    const map = paletteMaterial().map!;
    const { data, width, height } = map.image as unknown as { data: Uint8Array; width: number; height: number };
    const at = (f: FinishName, open: number): number => data[(Math.round(open * (height - 1)) * width + Math.floor(finishU(f) * width)) * 4]!;
    expect(at('gelcoat', 1)).toBe(0xf1);
    expect(at('gelcoat', 0)).toBeLessThan(0.65 * 0xf1);
    expect(at('gelcoat', 0.5)).toBeGreaterThan(at('gelcoat', 0));
  });
});

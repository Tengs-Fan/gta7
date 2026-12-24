// AzuraLink on a canal that bends, drawn (src/render/monorail.ts): the beam along the line, each car on it, the pylons and
// the stations turned as the line runs there, in as many meshes as on the straight one.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { MonorailView } from '../../src/render/monorail';
import { inPlanRect } from '../../src/world/frame';
import { nearestOnLine } from '../../src/world/outline';
import { CAR_WIDTH, carsAt, railAt, trainAt, trainPeriod } from '../../src/world/monorail';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { world } from './helpers';

await vi.hoisted(async () => (await import('../support/canvasStub')).installCanvasStubs());

const W = new StaticWorld(undefined, streetPlan());
const m = W.layout.monorail;
const view = new MonorailView(W);
const meshes = (v: MonorailView) => { const out: THREE.Mesh[] = []; v.group.traverse((o) => { if (o instanceof THREE.Mesh) out.push(o); }); return out; };
const named = (name: string) => meshes(view).find((o) => o.name === name)!;
const off = (x: number, z: number) => nearestOnLine(m.line!, x, z).d;

describe('AzuraLink along a canal that bends', () => {
  it('is as many meshes as along the straight one', () => {
    expect(m.line).not.toBeNull();
    expect(meshes(view).map((o) => o.name).sort()).toEqual(meshes(new MonorailView(world())).map((o) => o.name).sort());
  });

  it('sweeps the beam along the line from end to end, its running surface facing up', () => {
    const g = named('monorail-beam').geometry;
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    let top = 0;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i) - m.beamY) > 0.02) continue;
      if (n.getY(i) < -0.9) throw new Error(`the top at ${p.getX(i)}, ${p.getZ(i)} faces down`);
      if (n.getY(i) > 0.9) top++;
      expect(off(p.getX(i), p.getZ(i))).toBeLessThan(0.6);
    }
    expect(top).toBeGreaterThan(800);
    for (let s = m.s0; s < m.s1; s += 20) {
      const at = railAt(m, s);
      let near = Infinity;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - m.beamY) < 0.02) near = Math.min(near, Math.hypot(p.getX(i) - at.x, p.getZ(i) - at.z));
      expect(near).toBeLessThan(3);
    }
  });

  it('keeps every car on the beam all the way, its skirts clear of it, and its doors in its sides', () => {
    const body = named('train-body') as THREE.SkinnedMesh;
    const doors = named('train-doors') as THREE.InstancedMesh;
    const [v, at] = [new THREE.Vector3(), new THREE.Matrix4()];
    const pos = body.geometry.getAttribute('position');
    const period = trainPeriod(m);
    for (let t = 0; t < period / 2; t += 3.7) {
      view.update(t, 0);
      view.group.updateMatrixWorld(true);
      const cars = carsAt(m, trainAt(m, t).s);
      for (let i = 0; i < pos.count; i += 7) {
        body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld);
        const d = off(v.x, v.z);
        expect(d).toBeLessThan(CAR_WIDTH / 2 + 0.15);
        // The skirts hang down beside the beam, whose half width is 0.45 m.
        if (v.y < m.beamY - 0.01) expect(d).toBeGreaterThan(0.45);
      }
      for (let i = 0; i < doors.count; i++) {
        doors.getMatrixAt(i, at);
        v.setFromMatrixPosition(at).applyMatrix4(doors.matrixWorld);
        const c = cars[Math.floor(i / 8)]!;
        const across = Math.cos(c.heading) * (v.x - c.x) - Math.sin(c.heading) * (v.z - c.z);
        expect(Math.abs(Math.abs(across) - CAR_WIDTH / 2 - 0.07)).toBeLessThan(0.01);
      }
    }
  });

  it('stands the platforms and towers in their stations\' plans', () => {
    const g = named('monorail-stations').geometry.getAttribute('position');
    for (let i = 0; i < g.count; i++) expect(m.stations.some((s) => [s.tower, ...s.platform].some((r) => inPlanRect(s.frame, r, g.getX(i), g.getZ(i), 0.2)))).toBe(true);
  });
});

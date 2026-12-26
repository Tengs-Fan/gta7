import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { TAU } from '../../src/core/math';
import { BighornModel, bighornStride, type BighornPose } from '../../src/render/country/life/bighorn';

const rest: BighornPose = { time: 0, phase: 0, speed: 0, pitch: 0, roll: 0, graze: 0, alert: 0, look: 0 };
const variants = [[true, false], [false, false], [false, true]] as const;
const skin = (m: BighornModel) => m.group.children.find(c => c instanceof THREE.SkinnedMesh) as
  THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

// Locate toes and muzzle from bind coordinates, then measure the animated
// vertices, including the smaller animals' scale. No reliance on joint order.
function landmarks(m: BighornModel) {
  const mesh = skin(m);
  const pos = mesh.geometry.getAttribute('position');
  const toes = m.stance.map((): number[] => []);
  const muzzle: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    if (pos.getZ(i) > 1.01) muzzle.push(i);
    if (pos.getY(i) === 0) toes[(pos.getZ(i) < 0 ? 2 : 0) + (pos.getX(i) > 0 ? 1 : 0)]!.push(i);
  }
  const point = (i: number) => mesh.getVertexPosition(i, new THREE.Vector3()).multiply(mesh.scale);
  return { toes, muzzle, point };
}

describe('Crown Range bighorns', () => {
  it('shares one coat material and each skin, keeping the three horn profiles distinct and releasing them with the flock', () => {
    const ram = new BighornModel(true), twin = new BighornModel(true);
    const ewe = new BighornModel(false), yearling = new BighornModel(false, true);
    const a = skin(ram), b = skin(twin);
    expect(a.geometry).toBe(b.geometry);
    expect(a.skeleton).not.toBe(b.skeleton);
    const disposeSkin = vi.fn(), disposeCoat = vi.fn();
    a.geometry.addEventListener('dispose', disposeSkin);
    a.material.map!.addEventListener('dispose', disposeCoat);
    const heights = [ram, ewe, yearling].map(model => {
      const mesh = skin(model);
      expect(mesh.material).toBe(a.material);
      expect(model.group.children).toHaveLength(2);
      const g = mesh.geometry;
      expect(g.index!.count / 3).toBeLessThan(16_000);
      const p = g.getAttribute('position'), n = g.getAttribute('normal');
      const normal = new THREE.Vector3();
      let height = 0, withers = 0, least = 1;
      for (const i of new Set(g.index!.array)) {
        height = Math.max(height, p.getY(i));
        if (Math.abs(p.getZ(i) - 0.31) < 0.06) withers = Math.max(withers, p.getY(i));
        least = Math.min(least, normal.fromBufferAttribute(n, i).length());
      }
      expect(least).toBeCloseTo(1, 5);
      expect(withers * mesh.scale.y).toBeCloseTo(model === ram ? 1.05 : 0.88, 1);
      return height * mesh.scale.y;
    });
    expect(heights[0]).toBeGreaterThan(heights[1]! + 0.2);
    expect(heights[1]).toBeGreaterThan(heights[2]! + 0.05);
    ram.dispose();
    expect(disposeSkin).not.toHaveBeenCalled();
    twin.pose(rest);
    twin.dispose();
    ewe.dispose();
    expect(disposeCoat).not.toHaveBeenCalled();
    yearling.dispose();
    expect(disposeSkin).toHaveBeenCalledTimes(1);
    expect(disposeCoat).toHaveBeenCalledTimes(1);
  });

  it('plants each split hoof on its own sample and orients the contact shadows with the shelf', () => {
    const pitch = -0.23, roll = 0.18;
    const floor = (x: number, z: number) => Math.tan(pitch) * z + Math.tan(roll) * x;
    for (const [ram, young] of variants) {
      const model = new BighornModel(ram, young);
      const { toes, point } = landmarks(model);
      const offsets = [0.013, -0.021, -0.015, 0.019];
      const sample = (i: number) => floor(model.stance[i]!.x, model.stance[i]!.z) + offsets[i]!;
      const feet = [sample(0), sample(1), sample(2), sample(3)] as const;
      for (const terrain of [undefined, feet]) {
        model.pose({ ...rest, pitch, roll, feet: terrain });
        for (const [i, ids] of toes.entries()) {
          const { x, z } = model.stance[i]!;
          expect(i).toBe((z < 0 ? 2 : 0) + (x > 0 ? 1 : 0));
          const left = ids.filter(j => point(j).x < x);
          expect(left.length).toBeGreaterThan(0);
          expect(left.length).toBeLessThan(ids.length);
          const error = ids.map(point).map(v => Math.abs(v.y - floor(v.x, v.z) - (terrain ? offsets[i]! : 0)));
          expect(Math.max(...error)).toBeLessThan(1e-5);
        }
        if (!terrain) {
          const shade = model.group.getObjectByName('bighorn-contact') as THREE.Mesh;
          const patch = shade.geometry.getAttribute('position');
          let gap = 0;
          for (let j = 0; j < patch.count; j++) gap = Math.max(gap, Math.abs(patch.getY(j) - floor(patch.getX(j), patch.getZ(j))));
          expect(gap).toBeLessThan(0.01);
        }
      }
      model.dispose();
    }
  });

  it('reaches grass on both slopes, raises the muzzle and turns toward a disturbance without steering the body', () => {
    for (const [ram, young] of variants) {
      const model = new BighornModel(ram, young);
      const { muzzle, point } = landmarks(model);
      model.group.position.set(-2640, 75, -173);
      model.group.rotation.y = 0.75;
      for (const pitch of [-0.31, 0, 0.31]) for (const roll of [-0.18, 0.18]) {
        model.pose({ ...rest, pitch, roll, graze: 1, look: 0.13, time: 2.4 });
        model.group.updateMatrixWorld(true);
        const height = Math.min(...muzzle.map(point).map(p => p.y - p.x * Math.tan(roll) - p.z * Math.tan(pitch)));
        expect(height).toBeGreaterThan(-0.005);
        expect(height).toBeLessThan(0.06);
      }
      for (const sign of [-1, 1]) {
        model.pose({ ...rest, look: 0.71 * sign, alert: 1 });
        const nose = new THREE.Box3().setFromPoints(muzzle.map(point)).getCenter(new THREE.Vector3());
        expect(nose.x * sign).toBeGreaterThan(0.18);
        expect(nose.y).toBeGreaterThan(0.85);
        expect(model.group.rotation.y).toBeCloseTo(0.75);
      }
      model.dispose();
    }
  });

  it('cancels forward travel during stance and clears each hoof during swing, including a fleeing lamb', () => {
    for (const [ram, young] of variants) {
      const model = new BighornModel(ram, young);
      const { toes, point } = landmarks(model);
      for (const speed of [0.88, 2.6, 5.25 / (young ? 0.72 : 1)]) {
        const stride = bighornStride(speed, ram);
        const step = (fraction: number) => {
          model.pose({ ...rest, phase: TAU * fraction, speed });
          return point(toes[0]![0]!).z + stride * fraction;
        };
        expect(step(0.15)).toBeCloseTo(step(0.03), 5);
        const heights = toes.map((): number[] => []);
        for (let i = 0; i < 32; i++) {
          step(i / 32);
          for (const [k, ids] of toes.entries()) heights[k]!.push(Math.min(...ids.map(j => point(j).y)));
        }
        for (const h of heights) {
          expect(Math.min(...h)).toBeCloseTo(0, 5);
          expect(Math.max(...h)).toBeGreaterThan(0.045);
        }
      }
      model.dispose();
    }
  });
});

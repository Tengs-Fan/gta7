import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CliffView } from '../../src/render/country/life/cliff';
import { Bighorns } from '../../src/render/country/life/herd';
import { ledgeMeadow } from '../../src/render/country/life/ledge';
import { RAM_LEDGE, crownGround } from '../../src/world/country/crown';
import { OPAL_SCOPE } from '../../src/world/country/opalScope';
import { localZ } from '../../src/world/frame';

const wind = { uWindTime: { value: 0 }, uWindAmp: { value: 0.05 }, uWindDir: { value: new THREE.Vector2(1, 0) } };
const meadow = ledgeMeadow(wind);

describe("Ram's Ledge", () => {
  it('seats the stones and roots on the surveyed hillside and leaves the middle cropped', () => {
    const g = meadow.geometry;
    const p = g.getAttribute('position'), uv = g.getAttribute('uv');
    let rooted = 0, fixed = 0, moving = 0, tallest = 0, middle = 0, lowest = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = p.getY(i) - crownGround(x, z);
      const sway = uv.getY(i);
      if (h < 0 && !sway) rooted++;
      if (h > 0.04 && !sway) fixed++;
      if (h > 0.04 && sway > 0) moving++;
      lowest = Math.min(lowest, h);
      tallest = Math.max(tallest, h);
      if (Math.abs(localZ(RAM_LEDGE, x, z)) < 3) middle = Math.max(middle, h);
    }
    expect(rooted).toBeGreaterThan(500);
    expect(fixed).toBeGreaterThan(50);
    expect(moving).toBeGreaterThan(500);
    expect(lowest).toBeGreaterThan(-0.04);
    expect(tallest).toBeLessThan(0.37);
    expect(middle).toBeLessThan(0.14);
  });

  it('keeps the chest and lower legs in view over the foreground through the grazing circuit', () => {
    const herd = new Bighorns();
    const eye = new THREE.Vector3().copy(OPAL_SCOPE.pivot);
    const ray = new THREE.Raycaster(eye);
    for (let tick = 0; tick < 60 * 30; tick++) {
      herd.update(1 / 30, []);
      if (tick % 30) continue;
      for (const animal of herd.family) for (const h of [0.09, 0.36]) {
        const d = ray.ray.direction.copy(animal.pos).sub(eye);
        d.y += h * animal.scale;
        ray.far = d.length();
        d.normalize();
        expect(ray.intersectObject(meadow).length).toBe(0);
      }
    }
  });

  it('shares the wind in a single shadow-receiving draw and leaves the view with the herd', () => {
    const cliff = new CliffView(wind);
    const patch = cliff.group.getObjectByName(meadow.name) as typeof meadow;
    expect(patch.receiveShadow).toBe(true);
    expect(patch.geometry.groups).toHaveLength(0);
    expect(patch.geometry.index!.count / 3).toBeLessThan(10_000);
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
    patch.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.uWindTime).toBe(wind.uWindTime);
    expect(shader.uniforms.uWindAmp).toBe(wind.uWindAmp);
    expect(shader.uniforms.uWindDir).toBe(wind.uWindDir);
    cliff.update(0, OPAL_SCOPE.pivot, null);
    expect(cliff.group.visible && patch.visible).toBe(true);
    cliff.update(0, { x: 0, y: 0, z: 0 }, null);
    expect(cliff.group.visible).toBe(false);
    const free = vi.fn();
    patch.geometry.addEventListener('dispose', free);
    patch.material.addEventListener('dispose', free);
    cliff.dispose();
    expect(free).toHaveBeenCalledTimes(2);
  });
});

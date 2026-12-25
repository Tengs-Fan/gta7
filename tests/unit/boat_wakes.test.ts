// Boat wakes (render/boatWakes.ts): one draw of ribbons over each boat's recent stern points, the churned trail down the
// middle and the Kelvin wake's two arms spreading at 19.5 degrees from its track, fading out over WAKE_LIFE s; a fixed
// pool of boats and points, so a crowd of boats or hours of play neither grow it nor allocate.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BoatWakes, KELVIN, WAKE_BOIL, WAKE_BOATS, WAKE_LIFE, WAKE_POINTS, WAKE_STEP } from '../../src/render/boatWakes';
import { FoamRings, SWIM_MAX, SWIM_STROKE, SWIM_TREAD, swimRipples } from '../../src/render/foamRings';
import { seaWaveUniforms } from '../../src/render/sea';
import { WAVE_UNIFORMS } from '../../src/render/waves';

const DT = 1 / 60;

/** Runs boat `id` north (+z) from z0 at `speed` m/s for `seconds`, feeding and updating every frame; returns the time. */
function run(w: BoatWakes, id: number, x: number, z0: number, speed: number, seconds: number, t0 = 0): number {
  let t = t0;
  for (let f = 0; f < seconds / DT; f++) {
    t += DT;
    w.feed(id, x, z0 + speed * (t - t0), 0, 1, speed, 1, 1.15);
    w.update(t);
  }
  return t;
}

/** The ribbon vertices of the first boat slot with any strength: position (x, z), strength and kind (0 trail, 1 arm). */
function live(w: BoatWakes): Array<{ x: number; z: number; k: number; kind: number }> {
  const pos = w.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const foam = w.mesh.geometry.getAttribute('aFoam') as THREE.BufferAttribute;
  const out: Array<{ x: number; z: number; k: number; kind: number }> = [];
  for (let i = 0; i < pos.count; i++) if (foam.getX(i) > 0) out.push({ x: pos.getX(i), z: pos.getZ(i), k: foam.getX(i), kind: foam.getZ(i) });
  return out;
}

describe('boat wakes', () => {
  it('a boat under way leaves a trail of stern points every few metres, and a stopped one leaves none', () => {
    const w = new BoatWakes();
    w.update(0);
    expect(w.mesh.visible).toBe(false);
    run(w, 7, 0, 0, 12, 2);
    expect(w.mesh.visible).toBe(true);
    // 24 m at a point per WAKE_STEP m, and the head at the stern.
    expect(w.points).toBeGreaterThanOrEqual(Math.floor(24 / WAKE_STEP));
    expect(w.points).toBeLessThanOrEqual(Math.ceil(24 / WAKE_STEP) + 2);
  });

  it('the arms spread from the track at the Kelvin angle, and the trail stays on it', () => {
    const w = new BoatWakes();
    const speed = 14;
    run(w, 1, 0, 0, speed, 3);
    const v = live(w);
    const arms = v.filter((p) => p.kind === 1);
    const trail = v.filter((p) => p.kind === 0);
    expect(arms.length).toBeGreaterThan(20);
    // Half way back along the wake the arms lie KELVIN times the distance behind the stern out from the track (give or
    // take the hull and the arm's own width), the trail within a few metres of it.
    const sternZ = speed * 3;
    for (const p of arms) {
      const behind = sternZ - p.z;
      if (behind < 10) continue;
      expect(Math.abs(p.x)).toBeGreaterThan(KELVIN * behind * 0.85);
      expect(Math.abs(p.x)).toBeLessThan(KELVIN * behind * 1.1 + 3);
    }
    for (const p of trail) expect(Math.abs(p.x)).toBeLessThan(3);
    expect(KELVIN).toBeCloseTo(Math.tan((19.47 * Math.PI) / 180), 9);
  });

  it('fades out over WAKE_LIFE once the boat stops, and a teleport starts a new trail', () => {
    const w = new BoatWakes();
    let t = run(w, 3, 0, 0, 12, 2);
    const fresh = Math.max(...live(w).map((p) => p.k));
    for (let f = 0; f < (WAKE_LIFE * 0.5) / DT; f++) w.update((t += DT));
    expect(w.points).toBeGreaterThan(0);
    expect(Math.max(...live(w).map((p) => p.k))).toBeLessThan(fresh);
    for (let f = 0; f < (WAKE_LIFE * 0.6) / DT; f++) w.update((t += DT));
    expect(w.points).toBe(0);
    expect(w.mesh.visible).toBe(false);
    // Under way again 500 m away: no ribbon spans the jump.
    t = run(w, 3, 0, 0, 12, 1, t);
    t = run(w, 3, 500, 0, 12, 1, t);
    expect(Math.min(...live(w).map((p) => p.x))).toBeGreaterThan(480);
  });

  it('more boats under way than its pool never grow its buffers or the points it draws', () => {
    const w = new BoatWakes();
    const pos = w.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const count = pos.count;
    let t = 0;
    for (let f = 0; f < 120; f++) {
      t += DT;
      for (let id = 0; id < WAKE_BOATS + 4; id++) w.feed(id, id * 30, 12 * t, 0, 1, 12, 1, 1);
      w.update(t);
    }
    expect(w.points).toBeLessThanOrEqual(WAKE_BOATS * (WAKE_POINTS + 1));
    expect(w.mesh.geometry.getAttribute('position')).toBe(pos);
    expect(pos.count).toBe(count);
    expect(pos.array.length).toBe(WAKE_BOATS * 3 * (WAKE_POINTS + 1) * 2 * 3);
    w.clear();
    w.update(t + DT);
    expect(w.points).toBe(0);
  });

  it('rides the sea\'s waves in one transparent draw that writes no depth', () => {
    const w = new BoatWakes();
    const u = seaWaveUniforms();
    u.uDisplace.value = 1;
    w.bindSea(u);
    const mat = w.mesh.material as THREE.ShaderMaterial;
    for (const k of WAVE_UNIFORMS) expect(mat.uniforms[k], k).toBe(u[k]);
    expect(mat.vertexShader).toContain('uDisplace * seaDisplace(position.xz)');
    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(w.mesh).toBeInstanceOf(THREE.Mesh);
  });

  it('the wash behind the stern boils for WAKE_BOIL s: each vertex carries the age of its water, and the clock wraps with the boil\'s cross-fade', () => {
    const w = new BoatWakes();
    const t = run(w, 2, 0, 0, 12, 4);
    const foam = w.mesh.geometry.getAttribute('aFoam') as THREE.BufferAttribute;
    expect(foam.itemSize).toBe(4);
    const ages: number[] = [];
    for (let i = 0; i < foam.count; i++) if (foam.getX(i) > 0) ages.push(foam.getW(i));
    // The head is fresh, the oldest point as old as the run (less a step), and some of the trail is still boiling.
    expect(Math.min(...ages)).toBe(0);
    expect(Math.max(...ages)).toBeGreaterThan(3);
    expect(ages.some((a) => a > 0 && a < WAKE_BOIL)).toBe(true);
    const mat = w.mesh.material as THREE.ShaderMaterial;
    expect(mat.uniforms.uTime!.value).toBeCloseTo(t % (1 / 1.3), 9);
    expect(mat.fragmentShader).toContain('fract(uTime * 1.3)');
  });
});

describe('swimmers\' ripples', () => {
  const swimmer = (id: number, x: number, vx: number) => ({ id, state: 'swimming', pos: { x, z: 0 }, vel: { x: vx, z: 0 }, heading: Math.PI / 2 });
  const fx = () => ({ foam: new FoamRings(), wakes: new BoatWakes(), swimDrops: vi.fn() });
  const waves = seaWaveUniforms();

  it('a swimmer under way rings the water each stroke and tows no foam wake; treading water, slower and wider rings', () => {
    const f = fx();
    const sea = { ...waves, uSeaNear: { value: 1 } };
    let t = 0;
    for (let k = 0; k < 2 / DT; k++) {
      swimRipples([swimmer(4, 0, 1.2)], f, sea, DT, { x: 0, z: -5 });
      f.foam.update(DT);
      f.wakes.update((t += DT));
    }
    // A ring a stroke (they last longer than a stroke, so several at once).
    expect(f.foam.active).toBeGreaterThanOrEqual(Math.floor(1.4 / SWIM_STROKE) - 1);
    expect(f.wakes.points).toBe(0);
    const drops = f.swimDrops.mock.calls;
    expect(drops.length).toBe(3);
    expect(drops.map((d) => Math.sign(d[2]))).toEqual([1, -1, 1]);
    expect(drops.every(([x]) => x > 1 && x < 1.2)).toBe(true);
    const still = fx();
    for (let k = 0; k < 2 / DT; k++) {
      swimRipples([swimmer(5, 0, 0)], still, sea, DT, { x: 0, z: -5 });
      still.foam.update(DT);
      still.wakes.update((t += DT));
    }
    expect(still.foam.active).toBe(Math.floor(2 / SWIM_TREAD));
    expect(still.wakes.points).toBe(0);
    expect(still.swimDrops).not.toHaveBeenCalled();
  });

  it('only on the tiers with the near detail, only the nearest few in range, and nothing while paused', () => {
    const many = Array.from({ length: SWIM_MAX + 3 }, (_, i) => swimmer(10 + i, i * 3, 1.2));
    const off = fx();
    for (let k = 0; k < 60; k++) swimRipples(many, off, { ...waves, uSeaNear: { value: 0 } }, DT, { x: 0, z: 0 });
    off.foam.update(DT);
    expect(off.foam.active).toBe(0);
    const on = fx();
    for (let k = 0; k < 60; k++) swimRipples(many, on, { ...waves, uSeaNear: { value: 1 } }, DT, { x: 0, z: 0 });
    for (let k = 0; k < 60; k++) swimRipples(many, on, { ...waves, uSeaNear: { value: 1 } }, 0, { x: 0, z: 0 });
    on.foam.update(DT);
    on.wakes.update(1);
    expect(on.foam.active).toBe(SWIM_MAX);
    expect(on.wakes.points).toBe(0);
    const far = fx();
    for (let k = 0; k < 60; k++) swimRipples([swimmer(30, 500, 1.2)], far, { ...waves, uSeaNear: { value: 1 } }, DT, { x: 0, z: 0 });
    far.foam.update(DT);
    expect(far.foam.active).toBe(0);
  });

  it('a swimmer never takes a boat\'s live wake: with every slot showing one, he leaves none of his own', () => {
    const f = fx();
    let t = 0;
    for (let k = 0; k < 60; k++) {
      t += DT;
      for (let id = 0; id < WAKE_BOATS; id++) f.wakes.feed(id, id * 30, 12 * t, 0, 1, 12, 1, 1);
      swimRipples([swimmer(4, 500, 1.2)], f, { ...waves, uSeaNear: { value: 1 } }, DT, { x: 500, z: 0 });
      f.wakes.update(t);
    }
    // Every boat's wake has run on unbroken (each slot holds a full second of points).
    expect(f.wakes.points).toBeGreaterThanOrEqual(WAKE_BOATS * Math.floor(12 / WAKE_STEP));
    const pos = f.wakes.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) expect(pos.getX(i)).toBeLessThan(400);
  });
});

import type { Mesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BoatView } from '../../src/render/boatView';
import { Vehicle } from '../../src/sim/entities';
import { WATER_Y } from '../../src/world/constants';
import { BoatWakes, WAKE_POINTS } from '../../src/render/boatWakes';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

/** Centre and edges of a cross-section in the shared, indexed wake mesh. */
function sample(w: BoatWakes, slot: number, ribbon: number, j: number) {
  const geo = w.mesh.geometry;
  const p = geo.getAttribute('position');
  const f = geo.getAttribute('aFoam');
  const a = ((slot * 3 + ribbon) * (WAKE_POINTS + 1) + j) * 2;
  const left = p.getX(a), right = p.getX(a + 1);
  return { left, right, x: (left + right) / 2, z: (p.getZ(a) + p.getZ(a + 1)) / 2, k: f.getX(a), age: f.getW(a) };
}

describe('wake foam', () => {
  it('keeps the bow feathered, thin at the berth and lively when under way', () => {
    const v = new Vehicle(1, 'speedboat', 0, WATER_Y, 0, 0, 0x1f4e79);
    const boat = new BoatView(v.kind);
    boat.bind(v);
    const geo = (boat.group.getObjectByName('foam') as Mesh).geometry;
    const color = geo.getAttribute('color');
    const uv = geo.getAttribute('uv');
    const p = geo.getAttribute('position');
    const peak = () => {
      let bow = 0, side = 0;
      for (let i = 0; i < color.count; i++) {
        if (p.getZ(i) > v.halfL * 0.8) bow = Math.max(bow, color.getW(i));
        if (Math.abs(p.getZ(i)) < 0.8) side = Math.max(side, color.getW(i));
      }
      return { bow, side };
    };
    boat.sync(v, 1 / 30, 0, 0);
    const idle = peak();
    expect(idle.side).toBeGreaterThan(0);
    v.forwardSpeed = v.speed = v.vel.z = 18;
    boat.sync(v, 1 / 30, 1 / 30, 0);
    const fast = peak();
    expect(fast.side).toBeGreaterThan(idle.side * 2);
    expect(fast.bow).toBeLessThan(fast.side / 2);
    const flow = uv.getY(0);
    boat.sync(v, 0, 1 / 30, 0);
    expect(uv.getY(0)).toBe(flow);
    boat.sync(v, 1 / 30, 2 / 30, 0);
    expect(uv.getY(0)).not.toBe(flow);
  });

  it('both floats leave foam right away and their crests fan out without crossing the centreline', () => {
    const w = new BoatWakes();
    const feed = (t: number) => {
      for (const side of [-1, 1]) w.feed(-7 + side, 1.36 * side, 20 * t, 0, 1, 20, 1, 0.42, side);
      w.update(t);
    };
    feed(0);
    expect(w.points).toBe(4);
    expect(w.mesh.geometry.drawRange.count).toBe(2 * 3 * WAKE_POINTS * 6);
    for (let i = 1; i <= 25; i++) feed(i / 10);
    for (const b of [0, 1]) {
      const side = b === 0 ? -1 : 1;
      const outer = 1 + b;
      const inner = 2 - b;
      const head = sample(w, b, 0, 0);
      expect(head.x).toBeCloseTo(1.36 * side);
      expect(head.k).toBe(1);
      for (let j = 1; j <= 26; j++) {
        const lip = sample(w, b, inner, j);
        expect(Math.min(lip.left * side, lip.right * side)).toBeGreaterThan(0);
        if (lip.age > 0.1) expect(lip.k).toBe(0);
      }
      const wash = sample(w, b, 0, 8);
      expect(wash.right - wash.left).toBeGreaterThan(head.right - head.left);
      expect(sample(w, b, outer, 8).x * side).toBeGreaterThan(5);
      expect(sample(w, b, outer, 8).k).toBeGreaterThan(0.5);
    }
  });

  it('sheds the inner crest on either lock before it can fold across itself', () => {
    for (const sign of [-1, 1]) {
      const w = new BoatWakes();
      const radius = 11;
      for (let i = 0; i <= 90; i++) {
        const a = 12 * i / 30 / radius;
        w.feed(1, sign * radius * (1 - Math.cos(a)), radius * Math.sin(a), sign * Math.sin(a), Math.cos(a), 12, 0.7, 1.15);
        w.update(i / 30);
      }
      const inner = sign > 0 ? 2 : 1;
      const outer = 3 - inner;
      expect(sample(w, 0, inner, 2).k).toBeGreaterThan(0.4);
      expect(sample(w, 0, inner, 16).k).toBe(0);
      expect(sample(w, 0, outer, 16).k).toBeGreaterThan(0.25);
    }
  });

  it('lets wind carry older foam while keeping the head attached, even at a crawl', () => {
    const w = new BoatWakes();
    w.setWind({ x: 10, z: -3 });
    for (let t = 0; t <= 5; t++) {
      w.feed(1, 0, 2 * t, 0, 1, 2, 0.03, 1.15);
      w.update(t);
    }
    const old = sample(w, 0, 0, 4);
    expect(old.x).toBeGreaterThan(0.2);
    expect(old.z).toBeLessThan(4);
    expect(old.k).toBeLessThan(0.03);
    expect(sample(w, 0, 0, 0)).toMatchObject({ x: 0, z: 10, age: 0 });
    w.setWind(null);
    w.update(5);
    expect(sample(w, 0, 0, 3)).toMatchObject({ x: 0, z: 4, k: old.k });
  });

  it('tapers the distance-limited tail at speed and breaks cleanly on reversal', () => {
    const w = new BoatWakes();
    for (let i = 0; i <= 50; i++) {
      w.feed(1, 0, 2 * i, 0, 1, 40, 1, 1.15);
      w.update(i / 20);
    }
    for (const ribbon of [0, 1, 2]) {
      expect(sample(w, 0, ribbon, WAKE_POINTS - 6).k).toBeGreaterThan(0.45);
      expect(sample(w, 0, ribbon, WAKE_POINTS - 1).k).toBeLessThan(0.16);
      expect(sample(w, 0, ribbon, WAKE_POINTS).k).toBe(0);
    }
    w.feed(1, 0, 107, 0, -1, 4, 0.15, 1.15);
    w.update(3);
    expect(w.points).toBe(2);
    expect(sample(w, 0, 0, 2).k).toBe(0);
  });
});

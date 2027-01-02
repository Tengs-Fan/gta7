// Smoke, fire and explosions as they read (render/fx/puffs.ts, fx/debris.ts): a damaged car's smoke is one soft column
// (a trail when it moves) that leans with the wind, grows, thins and pales; each puff its own turn and size; fires have
// upright flame tongues, embers, a light pool and dark smoke lit from below; tyre smoke and dust take the ground's colour;
// debris trails smoke; a blast flashes the street; smoke stays under the bloom threshold while a fireball's core passes
// it; and Medium and Low cost no more fill than before.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Effects } from '../../src/render/effects';
import { ThrowView } from '../../src/render/throwView';
import type { FxTier } from '../../src/render/fx/budget';
import { dustAt, fireTexel, PuffKind, PuffLayer, PuffMode, smokeTexel } from '../../src/render/fx/puffs';
import { makeSim, world } from './helpers';

const DT = 1 / 60;
const flat = { groundHeight: () => 0, waterDepth: () => -1, lineOfSight: () => true };
const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

interface Inst {
  x: number;
  y: number;
  z: number;
  size: number;
  rot: number;
  heat: number;
  alpha: number;
  tint: number;
  age: number;
  glow: number;
  mode: number;
  stretch: number;
}

/** Every instance the puff layer draws this frame. */
function drawn(fx: Effects): Inst[] {
  const g = (fx as unknown as { puffs: { mesh: THREE.Mesh } }).puffs.mesh.geometry as THREE.InstancedBufferGeometry;
  const a = (n: string) => g.getAttribute(n) as THREE.InstancedBufferAttribute;
  const [P, Q, T, L, A] = ['iPos', 'iParam', 'iTint', 'iLook', 'iAxis'].map(a) as [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute];
  const out: Inst[] = [];
  for (let i = 0; i < g.instanceCount; i++) {
    out.push({ x: P.getX(i), y: P.getY(i), z: P.getZ(i), size: P.getW(i), rot: Q.getX(i), heat: Q.getY(i), alpha: Q.getZ(i), tint: T.getX(i), age: L.getX(i), glow: L.getY(i), mode: L.getZ(i), stretch: Math.hypot(A.getX(i), A.getY(i), A.getZ(i)) });
  }
  return out;
}

const smokeOf = (fx: Effects) => drawn(fx).filter((p) => p.mode === PuffMode.Volume && p.heat < 0.02);

/** Runs a damaged car's smoke for `secs` at (x0 + vx t, 0.8, 0) in `wind`, its condition `condition`. */
function smokeRun(condition: number, secs: number, vx = 0, wind = { x: 0, z: 0 }): Effects {
  const fx = new Effects();
  fx.bindWorld(flat);
  fx.setLight(new THREE.Color(1, 1, 1), new THREE.Vector3(0.5, 0.8, 0.3), wind);
  const eye = new THREE.Vector3(0, 2, 20);
  for (let t = 0; t < secs; t += DT) {
    fx.vehicleSmoke(vx * t, 0.8, 0, condition, false, false, DT, -1, vx, 0);
    fx.update(DT, t, eye);
  }
  return fx;
}

describe('a damaged car\'s smoke', () => {
  it.each([['light', 0.35], ['heavy', 0.15]] as const)('%s: a stopped car\'s smoke is one column, its puffs overlapping all the way up, not a string of beads', (_name, condition) => {
    const fx = smokeRun(condition, 4);
    const ps = smokeOf(fx).sort((a, b) => a.y - b.y);
    expect(ps.length).toBeGreaterThan(20);
    // Below the column's thinned-out top every puff overlaps another (centres closer than their mean radius), and no
    // height up the column is left between puffs (no bead).
    const body = ps.slice(0, Math.floor(ps.length * 0.85));
    let lonely = 0;
    for (const a of body) {
      let best = Infinity;
      for (const b of body) if (b !== a) best = Math.min(best, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / (0.5 * (a.size + b.size)));
      lonely = Math.max(lonely, best);
    }
    expect(lonely, 'farthest any puff is from its nearest, in their mean radius').toBeLessThan(1);
    let gap = 0;
    for (let i = 1; i < body.length; i++) gap = Math.max(gap, (body[i]!.y - body[i - 1]!.y) / (0.5 * Math.min(body[i]!.size, body[i - 1]!.size)));
    expect(gap, 'largest height between puffs up the column, in the smaller one\'s radius').toBeLessThan(0.5);
    // A column: without wind it stays over the car.
    const spread = Math.max(...body.map((p) => Math.hypot(p.x, p.z)));
    expect(spread).toBeLessThan(2.5);
  });

  it('a moving car leaves a trail behind it, unbroken along the way it came', () => {
    const vx = 10;
    const secs = 3;
    const fx = smokeRun(0.15, secs, vx);
    const carX = vx * secs;
    const ps = smokeOf(fx).sort((a, b) => a.x - b.x);
    expect(ps.every((p) => p.x < carX + 1)).toBe(true);
    expect(carX - ps[0]!.x).toBeGreaterThan(12);
    // Unbroken: neighbours along the trail overlap.
    let worst = 0;
    for (let i = 1; i < ps.length; i++) worst = Math.max(worst, (ps[i]!.x - ps[i - 1]!.x) / (0.5 * (ps[i]!.size + ps[i - 1]!.size)));
    expect(worst, 'largest gap along the trail, in the mean radius of the puffs either side').toBeLessThan(1);
  });

  it('it leans with the wind, downwind more the higher it has risen', () => {
    for (const wx of [2, -2]) {
      const ps = smokeOf(smokeRun(0.15, 4, 0, { x: wx, z: 0 }));
      const mean = (q: Inst[]) => q.reduce((s, p) => s + p.x, 0) / q.length;
      const low = ps.filter((p) => p.y < 1.6);
      const high = ps.filter((p) => p.y > 3);
      expect(low.length).toBeGreaterThan(3);
      expect(high.length).toBeGreaterThan(3);
      expect((mean(high) - mean(low)) * Math.sign(wx)).toBeGreaterThan(1);
    }
  });

  it('puffs are born small and dense at the source, grow, thin and pale as they age', () => {
    const ps = smokeOf(smokeRun(0.15, 4));
    const young = ps.filter((p) => p.age > 0.09 && p.age < 0.2);
    const old = ps.filter((p) => p.age > 0.7);
    const mean = (q: Inst[], k: keyof Inst) => q.reduce((s, p) => s + (p[k] as number), 0) / q.length;
    expect(young.length).toBeGreaterThan(3);
    expect(old.length).toBeGreaterThan(3);
    expect(mean(young, 'size')).toBeLessThan(0.5 * mean(old, 'size'));
    expect(mean(young, 'alpha')).toBeGreaterThan(2 * mean(old, 'alpha'));
    expect(mean(old, 'tint')).toBeGreaterThan(2 * mean(young, 'tint'));
    // Heavy smoke is darker than light smoke's grey wisps, and denser.
    const light = smokeOf(smokeRun(0.35, 4));
    expect(mean(light, 'tint')).toBeGreaterThan(1.5 * mean(ps, 'tint'));
    expect(mean(light, 'size')).toBeLessThan(mean(ps, 'size'));
  });

  it('each puff has its own turn and size, from a hash of its index: the same every run', () => {
    const ps = smokeOf(smokeRun(0.35, 2));
    const rots = new Set(ps.map((p) => p.rot.toFixed(3)));
    expect(rots.size).toBeGreaterThan(ps.length * 0.9);
    expect(smokeOf(smokeRun(0.35, 2)).map((p) => p.rot)).toEqual(ps.map((p) => p.rot));
    // Same age, different sizes.
    const near = ps.filter((p) => p.age > 0.3 && p.age < 0.5).map((p) => p.size);
    const m = near.reduce((s, v) => s + v, 0) / near.length;
    const sd = Math.sqrt(near.reduce((s, v) => s + (v - m) ** 2, 0) / near.length);
    expect(sd).toBeGreaterThan(0.04 * m);
  });
});

describe('fire', () => {
  it('a burning car: upright flame tongues, embers rising, a light pool on the ground and a glow, dark smoke lit from below', () => {
    const fx = new Effects();
    fx.bindWorld(flat);
    fx.setLight(new THREE.Color(0.2, 0.22, 0.3), new THREE.Vector3(0.3, -0.5, 0.2), { x: 0, z: 0 });
    const eye = new THREE.Vector3(0, 2, 12);
    for (let t = 0; t < 3; t += DT) {
      fx.vehicleSmoke(0, 0.8, 0, 0, true, false, DT, -1);
      fx.update(DT, t, eye);
    }
    const ps = drawn(fx);
    const flames = ps.filter((p) => p.mode === PuffMode.Volume && p.heat > 0.4);
    expect(flames.length).toBeGreaterThan(3);
    expect(flames.every((p) => p.stretch > 1.4)).toBe(true);
    const embers = ps.filter((p) => p.mode === PuffMode.Glow && p.size < 0.15);
    expect(embers.length).toBeGreaterThan(2);
    expect(Math.max(...embers.map((p) => p.y))).toBeGreaterThan(2);
    const pools = ps.filter((p) => p.mode === PuffMode.Pool);
    expect(pools.length).toBe(1);
    expect(pools[0]!.y).toBeCloseTo(0.06, 3);
    expect(pools[0]!.size).toBeGreaterThan(4);
    expect(ps.some((p) => p.mode === PuffMode.Glow && p.size > 3)).toBe(true);
    // The smoke leaving the flames is lit from below; high up it is not.
    const smoke = ps.filter((p) => p.mode === PuffMode.Volume && p.heat < 0.02);
    expect(Math.max(...smoke.filter((p) => p.y < 4.5).map((p) => p.glow))).toBeGreaterThan(0.3);
    expect(Math.max(...smoke.filter((p) => p.y > 8).map((p) => p.glow))).toBeLessThan(0.05);
    // Out, its light goes with it.
    for (let t = 0; t < 0.1; t += DT) fx.update(DT, 3 + t, eye);
    expect(drawn(fx).filter((p) => p.mode === PuffMode.Pool)).toEqual([]);
  });

  // A sedan's and a bus's fire are emitted at 0.55 of their height; the pool is on the road under both, whether the
  // caller names the ground (the renderer, from the car) or the world is asked for it.
  it.each([['sedan', 1.45], ['bus', 3.2]] as const)('a burning %s lights the road under it, not under or over it', (_name, height) => {
    for (const [road, ground] of [[0, undefined], [2, 2]] as const) {
      const fx = new Effects();
      fx.bindWorld(flat);
      fx.vehicleSmoke(0, road + height * 0.55, 0, 0, true, false, DT, -1, 0, 0, ground);
      fx.update(DT, 0, new THREE.Vector3(0, road + 2, 12));
      expect(drawn(fx).find((p) => p.mode === PuffMode.Pool)!.y).toBeCloseTo(road + 0.06, 3);
    }
  });

  // The pool is one quad the vertex shader lays on the ground; wound towards the ground it is culled and never seen.
  it('a light pool\'s quad faces up, as the vertex shader lays it down', () => {
    const fx = new Effects();
    const mesh = (fx as unknown as { puffs: { mesh: THREE.Mesh } }).puffs.mesh;
    const mat = mesh.material as THREE.ShaderMaterial;
    const laid = /vec4\((iPos\.x [^,]+), (iPos\.y), (iPos\.z [^,]+), 1\.0\)/.exec(mat.vertexShader)!;
    const at = new Function('iPos', 'q', 'c', 's', `return [${laid[1]}, ${laid[2]}, ${laid[3]}];`) as (...a: unknown[]) => [number, number, number];
    const pos = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.index!;
    for (const turn of [0, 1, 4]) {
      const p = [0, 1, 2].map((k) => new THREE.Vector3(...at({ x: 0, y: 0, z: 0 }, { x: pos.getX(index.getX(k)), y: pos.getY(index.getX(k)) }, Math.cos(turn), Math.sin(turn))));
      expect(p[1]!.sub(p[0]!).cross(p[2]!.sub(p[0]!)).y).toBeGreaterThan(0);
    }
    expect(mat.side).toBe(THREE.FrontSide);
  });

  it('paused, a fire on the ground keeps its light and emits nothing new', () => {
    const fx = new Effects();
    fx.bindWorld(flat);
    fx.groundFire(0, 0, 0, 1.2, 0, 1);
    fx.update(0, 0, new THREE.Vector3(0, 2, 10));
    expect(drawn(fx).filter((p) => p.mode === PuffMode.Pool).length).toBe(1);
    expect(drawn(fx).filter((p) => p.mode === PuffMode.Volume)).toEqual([]);
  });

  it('paused, the views still hand every burning patch and person to the effects', () => {
    const lit: number[] = [];
    const fx = { groundFire: (x: number) => lit.push(x), fireLight: () => false, scorchAt: () => true };
    const area = { id: 1, x: 2, z: 0, radius: 1, burning: 1, removed: false, patches: [{ x: 2, y: 0, z: 0, r: 0.6, age: 1, life: 5 }] };
    const person = { removed: false, burnTimer: 2, state: 'idle', pos: { x: 7, y: 0, z: 0 } };
    const view = { combat: { throws: { list: [] }, fire: { areas: [area] } }, characters: [person], roadblocks: { strips: [] } };
    new ThrowView().sync(view as never, { inventory: { current: 'fists' }, aimZoom: false } as never, { x: 0, y: 0, z: 1 }, fx as never, 0, 0, new THREE.Vector3());
    expect(lit).toEqual([2, 7]);
  });

  it('however many fires are lit, a blast keeps every lobe of its fireball', () => {
    const lobes = (fires: number) => {
      const fx = new Effects();
      fx.bindWorld(flat);
      fx.explosion(0, 1, 0, 7.5);
      const eye = new THREE.Vector3(0, 2, 25);
      for (let t = 0; t < 0.2; t += DT) fx.update(DT, t, eye);
      for (let i = 0; i < fires; i++) fx.groundFire(i, 0, 5, 1, 0, 1);
      fx.update(DT, 0.2, eye);
      return fx.stats().fireballPuffs as number;
    };
    expect(lobes(0)).toBeGreaterThan(8);
    expect(lobes(200)).toBe(lobes(0));
  });

  it('a fire\'s light shows by night and hardly by day', () => {
    const pool = (light: number) => {
      const fx = new Effects();
      fx.bindWorld(flat);
      fx.setLight(new THREE.Color(light, light, light), null, null);
      fx.groundFire(0, 0, 0, 1.2, DT, 1);
      fx.update(DT, 0, new THREE.Vector3(0, 2, 10));
      return drawn(fx).find((p) => p.mode === PuffMode.Pool)!.alpha;
    };
    expect(pool(0.15)).toBeGreaterThan(2.5 * pool(1));
  });

  it('smoke stays under the bloom threshold in any light it is drawn in, a fireball\'s core passes it; everything finite', () => {
    let most = 0;
    for (const albedo of [0.03, 0.3, 0.75]) {
      for (const light of [0, 0.15, 1, 1.3]) {
        for (const sun of [0, 1]) {
          for (const d of [-1, 0, 1]) {
            for (const up of [-1, 0, 1]) {
              for (const n of [0, 1]) {
                for (const glow of [0, 1]) {
                  const c = smokeTexel(albedo, light, sun, d, up, n, glow);
                  for (const v of c) expect(Number.isFinite(v)).toBe(true);
                  most = Math.max(most, lum(c));
                }
              }
            }
          }
        }
      }
    }
    expect(most).toBeLessThan(2.6);
    expect(lum(fireTexel(1))).toBeGreaterThan(2.6);
    expect(lum(fireTexel(0.2))).toBeLessThan(1);
  });
});

describe('dust and tyre smoke', () => {
  const W = world();
  const sim = makeSim({ world: W });
  const road = (() => {
    const { lane } = sim.roads.nearestLane(0, 0);
    return { x: lane.sx + lane.dx * lane.length * 0.5, z: lane.sz + lane.dz * lane.length * 0.5 };
  })();
  const drive = W.layout.country.places.track.drive;
  const dirt = { x: (drive.minX + drive.maxX) / 2, z: (drive.minZ + drive.maxZ) / 2 };

  it('dust takes the colour of what is driven on: earth off the county\'s roads, nothing on a paved road', () => {
    const c = new THREE.Color();
    expect(W.isOnRoad(road.x, road.z)).toBe(true);
    expect(dustAt(W, road.x, road.z, c)).toBe(false);
    expect(dustAt(W, dirt.x, dirt.z, c)).toBe(true);
    expect(c.r).toBeGreaterThan(c.b * 1.5);
    expect(dustAt(null, dirt.x, dirt.z, c)).toBe(false);
  });

  it('tyre smoke is pale grey rubber smoke on the road and the ground\'s dust off it, low and wide', () => {
    const tyre = (p: { x: number; z: number }) => {
      const fx = new Effects();
      fx.bindWorld(W);
      const y = W.groundHeight(p.x, p.z);
      for (let i = 0; i < 40; i++) fx.tireSmoke(p.x, y, p.z);
      fx.update(DT, 0, new THREE.Vector3(p.x, y + 2, p.z + 10));
      const ps = drawn(fx);
      expect(ps.length).toBeGreaterThan(5);
      expect(ps.every((q) => q.y < y + 0.5 && q.stretch < 1)).toBe(true);
      const g = (fx as unknown as { puffs: { mesh: THREE.Mesh } }).puffs.mesh.geometry as THREE.InstancedBufferGeometry;
      const t = g.getAttribute('iTint') as THREE.InstancedBufferAttribute;
      return { stats: fx.stats(), r: t.getX(0), b: t.getZ(0) };
    };
    const onRoad = tyre(road);
    expect(onRoad.stats.smokePuffs).toBeGreaterThan(0);
    expect(onRoad.stats.dustPuffs).toBe(0);
    expect(Math.abs(onRoad.r - onRoad.b)).toBeLessThan(0.02);
    const offRoad = tyre(dirt);
    expect(offRoad.stats.dustPuffs).toBeGreaterThan(0);
    expect(offRoad.r).toBeGreaterThan(offRoad.b * 1.5);
  });

  it('only a combustion car emits exhaust when pulling away', () => {
    const v = makeSim({ world: W }).spawnVehicle('sedan', road.x, road.z, 0);
    v.controls.throttle = 1;
    const layer = new PuffLayer(32, 8);
    v.isElectric = true;
    layer.driving(v, W, 0.5, 1);
    expect(layer.active).toBe(0);
    v.isElectric = false;
    layer.driving(v, W, 0.5, 1);
    expect(layer.active).toBeGreaterThan(0);
  });

  it('driving on dirt throws dust up behind the rear wheels, growing with speed; on the road none', () => {
    const run = (p: { x: number; z: number }, speed: number) => {
      const s = makeSim({ world: W });
      const v = s.spawnVehicle('pickup', p.x, p.z, 0);
      v.vel.x = Math.sin(v.heading) * speed;
      v.vel.z = Math.cos(v.heading) * speed;
      const fx = new Effects();
      fx.bindWorld(W);
      for (let t = 0; t < 1; t += DT) {
        v.pos.x += v.vel.x * DT;
        v.pos.z += v.vel.z * DT;
        fx.driving(v, DT);
        fx.update(DT, t, new THREE.Vector3(p.x, 3, p.z + 15));
      }
      const fwd = { x: Math.sin(v.heading), z: Math.cos(v.heading) };
      const dust = drawn(fx).filter((q) => q.mode === PuffMode.Volume);
      return { n: fx.stats().dustPuffs as number, behind: dust.every((q) => (q.x - v.pos.x) * fwd.x + (q.z - v.pos.z) * fwd.z < 0) };
    };
    const slow = run(dirt, 6);
    const fast = run(dirt, 16);
    expect(fast.n).toBeGreaterThan(20);
    expect(fast.n).toBeGreaterThan(slow.n * 1.3);
    expect(fast.behind).toBe(true);
    expect(run(road, 16).n).toBe(0);
  });
});

describe('explosions', () => {
  it('a blast flashes the street (a pool of light and a glow) for a moment, and its debris trails smoke as it flies', () => {
    const fx = new Effects();
    fx.bindWorld(flat);
    const eye = new THREE.Vector3(0, 2, 25);
    fx.explosion(0, 1, 0, 7.5);
    fx.update(DT, 0, eye);
    const first = drawn(fx);
    expect(first.some((p) => p.mode === PuffMode.Pool && p.size > 20)).toBe(true);
    expect(first.some((p) => p.mode === PuffMode.Glow && p.size > 8)).toBe(true);
    for (let t = DT; t < 0.6; t += DT) fx.update(DT, t, eye);
    expect(drawn(fx).some((p) => p.mode === PuffMode.Pool)).toBe(false);

    const sim = makeSim();
    const v = sim.spawnVehicle('sedan', 0, 0, 0);
    const fx2 = new Effects();
    fx2.bindWorld(flat);
    fx2.vehicleExploded(v);
    for (let t = 0; t < 0.6; t += DT) fx2.update(DT, t, eye);
    const trail = smokeOf(fx2).filter((p) => Math.hypot(p.x, p.z) > 2);
    expect(trail.length).toBeGreaterThan(10);
  });
});

describe('cost', () => {
  /** Peak count and summed size^2 (m^2, the fill) of every drawn puff over the last 3 s of 8 s of ten burning wrecks. */
  function tenWrecks(tier: FxTier): { n: number; area: number } {
    const fx = new Effects();
    fx.bindWorld(flat);
    fx.setTier(tier);
    const eye = new THREE.Vector3(20, 3, 20);
    let n = 0;
    let area = 0;
    for (let t = 0; t < 8; t += DT) {
      for (let i = 0; i < 10; i++) fx.vehicleSmoke(i * 6, 0.8, 0, 0, false, true, DT, 3 + t);
      fx.update(DT, t, eye);
      if (t > 5) {
        const ps = drawn(fx);
        n = Math.max(n, ps.length);
        area = Math.max(area, ps.reduce((s, p) => s + p.size * p.size * Math.max(1, p.stretch), 0));
      }
    }
    return { n, area };
  }

  it('ten burning wrecks stay within the puff caps, and Medium and Low cost no more fill than before this round', () => {
    // Measured the same way on main at 1345d62 (the smoke and flame puffs of the same ten wrecks): High 34 405, Medium
    // 25 107, Low 13 356 m^2.
    const before = { high: 34_405, medium: 25_107, low: 13_356 };
    for (const tier of ['high', 'medium', 'low'] as const) {
      const { n, area } = tenWrecks(tier);
      expect(n, tier).toBeLessThan({ high: 1600, medium: 1100, low: 650 }[tier]);
      if (tier !== 'high') expect(area, tier).toBeLessThanOrEqual(before[tier]);
      else expect(area, tier).toBeLessThan(before.high * 1.25);
    }
  });

  it('puff kinds are counted where they belong: the fire\'s light and embers as flames, no fireball without a blast', () => {
    const fx = new Effects();
    fx.bindWorld(flat);
    for (let t = 0; t < 1; t += DT) {
      fx.vehicleSmoke(0, 0.8, 0, 0, true, false, DT, -1);
      fx.groundFire(5, 0, 0, 1, DT, 1);
      fx.update(DT, t, new THREE.Vector3(0, 2, 12));
    }
    const s = fx.stats();
    expect(s.fireballPuffs).toBe(0);
    expect(s.flamePuffs as number).toBeGreaterThan(5);
    expect(PuffKind.Fireball).toBe(3);
  });
});

describe('load', () => {
  /** Most puffs alive at once over `secs` s, stepping `frame` then the effects. */
  function peak(tier: FxTier, secs: number, frame: (fx: Effects, t: number) => void, start?: (fx: Effects) => void): number {
    const fx = new Effects();
    fx.bindWorld(flat);
    fx.setTier(tier);
    start?.(fx);
    let n = 0;
    const eye = new THREE.Vector3(0, 3, 25);
    for (let t = 0; t < secs; t += DT) {
      frame(fx, t);
      fx.update(DT, t, eye);
      n = Math.max(n, fx.stats().smokePuffs as number + (fx.stats().flamePuffs as number) + (fx.stats().dustPuffs as number));
    }
    return n;
  }

  it('a car blowing up and burning stays near what it drew before its debris trailed smoke, on Medium and Low near main', () => {
    // main at 1345d62: High 60, Medium 54, Low 37 live puffs.
    for (const [tier, most] of [['high', 220], ['medium', 70], ['low', 50]] as const) {
      const sim = makeSim();
      const v = sim.spawnVehicle('sedan', 0, 0, 0);
      const n = peak(tier, 4, (fx, t) => fx.vehicleSmoke(0, 0.8, 0, 0, false, true, DT, t), (fx) => fx.vehicleExploded(v));
      expect(n, tier).toBeLessThan(most);
    }
  });

  it('a car driven fast while it burns or smokes draws no more puffs than about what a stopped one does', () => {
    for (const tier of ['high', 'medium', 'low'] as const) {
      for (const [condition, burning] of [[0, true], [0.15, false]] as const) {
        const run = (speed: number) => peak(tier, 8, (fx, t) => fx.vehicleSmoke(speed * t, 0.8, 0, condition, burning, false, DT, -1, speed, 0));
        const still = run(0);
        for (const speed of [12, 30]) expect(run(speed), `${tier} ${condition} at ${speed} m/s`).toBeLessThan(still * 1.4);
      }
    }
  });

  it('a new puff takes a free slot wherever it is, never a live one\'s while any is free', () => {
    const layer = new PuffLayer(64, 4);
    const c = new THREE.Color(1, 1, 1);
    const emit = (life: number) => layer.emit(PuffKind.Smoke, 0, 0, 0, 0, 0, 0, life, 1, 1, 0, 0, 1, c, 0, 0, 0, 0, 0, 0);
    for (let i = 0; i < 40; i++) emit(10);
    for (let i = 0; i < 24; i++) emit(0.05);
    for (let t = 0; t < 0.2; t += DT) layer.update(DT, null);
    expect(layer.active).toBe(40);
    for (let i = 0; i < 24; i++) emit(10);
    expect(layer.active).toBe(64);
    // Full: the next takes a live one's, and the count stands.
    emit(10);
    expect(layer.active).toBe(64);
    layer.setCap(32);
    emit(10);
    expect(layer.active).toBe(32);
    layer.clear();
    emit(10);
    expect(layer.active).toBe(1);
  });
});

describe('uploads', () => {
  it('an idle puff pool and debris pool flag nothing for upload; a busy one only what is alive', () => {
    const fx = new Effects();
    fx.bindWorld(flat);
    const priv = fx as unknown as { puffs: { mesh: THREE.Mesh }; parts: { mesh: THREE.InstancedMesh } };
    const puffAttrs = ['iPos', 'iParam', 'iTint', 'iLook', 'iAxis'].map((n) => priv.puffs.mesh.geometry.getAttribute(n) as THREE.InstancedBufferAttribute);
    const parts = priv.parts.mesh;
    const debrisAttrs = [parts.instanceMatrix, parts.instanceColor!, parts.geometry.getAttribute('iShape') as THREE.InstancedBufferAttribute];
    const versions = () => [...puffAttrs, ...debrisAttrs].map((a) => a.version);
    const eye = new THREE.Vector3(0, 2, 10);
    fx.update(DT, 0, eye);
    const idle = versions();
    for (let i = 1; i < 30; i++) fx.update(DT, i * DT, eye);
    expect(versions()).toEqual(idle);
    // Busy: each attribute's range covers the live instances only.
    fx.vehicleSmoke(0, 0.8, 0, 0.15, false, false, 0.5, -1);
    fx.update(DT, 1, eye);
    const n = (priv.puffs.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount;
    expect(n).toBeGreaterThan(0);
    for (const a of puffAttrs) expect(a.updateRanges).toEqual([{ start: 0, count: n * a.itemSize }]);
    const sim = makeSim();
    fx.vehicleExploded(sim.spawnVehicle('sedan', 0, 0, 0));
    fx.update(DT, 1.1, eye);
    expect(parts.instanceMatrix.updateRanges).toEqual([{ start: 0, count: parts.count * 16 }]);
  });
});

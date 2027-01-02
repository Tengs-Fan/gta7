// What people on the pavements do besides walk (sim/streetLife.ts, and the crossings in peds.ts): they sit on the
// benches and get up again, or up and run from gunfire, a car coming at them, the bench knocked over or the rain; two
// or three stand together out of the walkers' way and part for a car, gunfire or the player shoving through; a few
// look in shop windows; and at a signalised crossing they wait at the kerb facing over it and go a moment after the
// walk signal, some late at a jog. Nobody on a mission, no cop and no gang member does any of it, and none of it starts
// while a clock runs.

import { containerDoors } from '../../src/world/containers';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BENCH_SEAT } from '../../src/render/furniture';
import { CrowdView } from '../../src/render/crowd';
import { makeBrain, type PedBrain } from '../../src/sim/brains';
import { throughAvenues } from '../../src/sim/driver';
import type { Character, Vehicle } from '../../src/sim/entities';
import { decodeMessage, encodeMessage } from '../../src/net/protocol';
import { SKELETON } from '../../src/sim/pose';
import type { Sim } from '../../src/sim/sim';
import { captureCharacter, applyCharacterUpdate } from '../../src/sim/snapshot';
import { BENCH_SIT, BUS_DOOR, SIT_DOWN } from '../../src/sim/streetLife';
import { busStops, type BusStop } from '../../src/world/busStops';
import { input, makeSim, placeInCar, step, world } from './helpers';

// The canvas and document CrowdView's textures are drawn on, as camera_wall.test.ts fakes them.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown =>
    new Proxy(
      {
        getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        measureText: () => ({ width: 100 }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
      } as Record<string | symbol, unknown>,
      {
        get: (o, k) => (k in o ? o[k] : () => {}),
        set: (o, k, v) => {
          o[k] = v;
          return true;
        },
      },
    );
  const canvas = (): Record<string, unknown> => ({ width: 300, height: 150, clientWidth: 1280, clientHeight: 720, style: {}, getContext: (k: string) => (k === '2d' ? ctx2d() : null), addEventListener: () => {}, removeEventListener: () => {} });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

const DT = 1 / 60;

interface BenchView {
  prop: number;
  x: number;
  y: number;
  z: number;
  fx: number;
  fz: number;
  ax: number;
  az: number;
  stand: number;
  edgeA: number;
  edgeB: number;
  leaveX: number;
  leaveZ: number;
  seats: Array<Character | null>;
}
interface LifeView {
  benches: BenchView[];
  benchesByEdge: Map<number, BenchView[]>;
  windows: Array<{ x: number; z: number; yaw: number }>;
  wayIn(x: number, z: number): { a: number; b: number; x: number; z: number } | null;
  want(b: BenchView): number;
  startGroup(c: Character, b: PedBrain): boolean;
  edgeKey(a: number, b: number): number;
}
const life = (sim: Sim) => sim.peds.life as unknown as LifeView;

/** The ground point under the hips on `seat` of `bench` (out 1: its stand point). */
function seatAt(b: BenchView, seat: number, out = 0): { x: number; z: number } {
  const k = out ? b.stand : BENCH_SIT.hipZ;
  const sx = BENCH_SIT.seats[seat]!;
  return { x: b.x + b.ax * sx + b.fx * k, z: b.z + b.az * sx + b.fz * k };
}

/** A sim with no streaming, the player standing `away` m from a pavement bench (not in its way), every bench wanting both seats. */
function benchScene(away = 12, ambient = false): { sim: Sim; bench: BenchView } {
  const sim = makeSim({ world: world(), ambient, police: false, startHour: 12 });
  const L = life(sim);
  L.want = () => 2;
  const bench = [...L.benchesByEdge.values()].flat().find((b) => world().districtAt(b.x, b.z) === 'midtown')!;
  const p = sim.player;
  p.pos.x = bench.x + bench.ax * away + bench.fx * 1.6;
  p.pos.z = bench.z + bench.az * away + bench.fz * 1.6;
  p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
  return { sim, bench };
}

/** Someone streamed in seated on `bench` (spawnSeated, in view allowed). */
function seated(sim: Sim, bench: BenchView, not: Character | null = null): Character {
  for (let k = 0; k < 400; k++) {
    sim.peds.life.spawnSeated(0, true);
    const c = bench.seats.find((s) => s && s.sit > 0 && s !== not);
    if (c) {
      c.brain!.modeTimer = 60;
      return c;
    }
  }
  throw new Error('nobody sat down on the bench');
}

/** `c` drawn on his own, frame by frame: the middle of his head and his hips in the world. */
function drawn(c: Character): { draw: () => void; head: () => THREE.Vector3; hips: () => THREE.Vector3 } {
  const crowd = new CrowdView();
  const parts = (crowd as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts;
  const at = (name: string, y: number) => {
    const m = new THREE.Matrix4();
    parts[name]!.mesh.getMatrixAt(0, m);
    return new THREE.Vector3(0, y, 0).applyMatrix4(m);
  };
  return { draw: () => crowd.sync([c], c.pos.x + 4, c.pos.z + 4, DT), head: () => at('head', 0.15), hips: () => at('hips', 0) };
}

/** A civilian walking down the bench's edge from its start, just out (owner 'ped'). */
function walker(sim: Sim, from: number, to: number, role: 'civilian' | 'gang' = 'civilian'): Character {
  const n = sim.world.walk.nodes[from]!;
  const c = sim.spawnCharacter(role, n.x, n.z);
  c.owner = 'ped';
  const b = makeBrain('wander');
  b.fromNode = from;
  b.toNode = to;
  b.speedMul = 1;
  c.brain = b;
  return c;
}

describe('the bench seat', () => {
  it('the simulation seats people where the drawn bench has its seat, their soles on the ground in reach', () => {
    expect(BENCH_SIT.hipZ).toBeGreaterThan(BENCH_SEAT.back);
    expect(BENCH_SIT.hipZ).toBeLessThan(BENCH_SEAT.front);
    // The hip joints a thigh's half thickness (5 to 10 cm) over the slats.
    expect(BENCH_SIT.hipY - BENCH_SEAT.top).toBeGreaterThan(0.05);
    expect(BENCH_SIT.hipY - BENCH_SEAT.top).toBeLessThan(0.1);
    // Both seats between the bench's iron sides (at +-0.78 m), with a hip's width to spare.
    for (const x of BENCH_SIT.seats) expect(Math.abs(x) + 0.2).toBeLessThan(0.78);
    // The soles ahead of the seat's front edge, and in reach of the shortest and the tallest (0.9 to 1.07).
    expect(BENCH_SIT.footZ).toBeGreaterThan(BENCH_SEAT.front + 0.15);
    for (const s of [0.9, 1.07]) {
      const reach = Math.hypot(BENCH_SIT.hipY - SKELETON.ankleY * s, BENCH_SIT.footZ - BENCH_SIT.hipZ, BENCH_SIT.footX - SKELETON.hipX);
      expect(reach).toBeLessThan((SKELETON.thigh + SKELETON.shin) * s);
    }
  });

  it('every bench people use has its stand points clear, dry and off the road, and its way in from the walk open', () => {
    const sim = makeSim({ world: world(), ambient: false, police: false });
    const L = life(sim);
    const all = world().layout.props.filter((p) => p.kind === 'bench').length;
    const far = L.benches.filter((b) => Math.hypot(seatAt(b, 0, 1).x - b.leaveX, seatAt(b, 0, 1).z - b.leaveZ) > 3).length;
    console.log(`[benches] ${L.benches.length} of ${all} benches used, ${far} of them in parks and squares, over 3 m from the walk; ${L.windows.length} shop window spots`);
    // The rest stand along the promenade over the shore road from the nearest walk, and in the county.
    expect(L.benches.length).toBeGreaterThan(all * 0.8);
    // The four round the fountain in Azur Park, which stand across the axes, among them.
    expect(L.benches.filter((b) => Math.hypot(b.x - 214, b.z - 44) < 12).length).toBe(4);
    for (const b of L.benches) {
      // Compare the indexed choice with a search over every pavement, including ties and park benches.
      const full = L.wayIn(b.x + b.fx * b.stand, b.z + b.fz * b.stand);
      expect(full, `bench ${b.prop}`).toMatchObject({ a: b.edgeA, b: b.edgeB, x: b.leaveX, z: b.leaveZ });
      for (const seat of [0, 1]) {
        const s = seatAt(b, seat, 1);
        expect(sim.world.isFree(s.x, s.z, 0.35), `bench ${b.prop}`).toBe(true);
        expect(sim.world.isOnRoad(s.x, s.z)).toBe(false);
        expect(sim.world.waterDepth(s.x, s.z)).toBeLessThan(-0.2);
      }
    }
  });
});

describe('sitting on a bench', () => {
  it('a passer-by sits down on the bench on his stretch, sits, gets up and walks on', () => {
    const { sim, bench } = benchScene();
    let c: Character | null = null;
    for (let k = 0; k < 60 && !c; k++) {
      const w = walker(sim, bench.edgeA, bench.edgeB);
      if (sim.peds.life.choose(w, w.brain!) && w.brain!.mode === 'sit') c = w;
      else sim.removeCharacter(w);
    }
    expect(c, 'nobody sat down').not.toBeNull();
    const b = c!.brain!;
    const seat = seatAt(bench, b.seat);
    let t = 0;
    for (; t < 60 && c!.sit < 1; t += DT) sim.update(DT, input());
    expect(c!.sit).toBe(1);
    // On his seat, facing out of it, his bench no obstacle to him.
    expect(Math.hypot(c!.pos.x - seat.x, c!.pos.z - seat.z)).toBeLessThan(0.02);
    expect(Math.abs(Math.atan2(Math.sin(c!.heading - Math.atan2(bench.fx, bench.fz)), Math.cos(c!.heading - Math.atan2(bench.fx, bench.fz))))).toBeLessThan(0.01);
    b.modeTimer = 3;
    step(sim, 2);
    expect(Math.hypot(c!.pos.x - seat.x, c!.pos.z - seat.z)).toBeLessThan(0.02);
    step(sim, 2.5);
    expect(c!.sit).toBe(0);
    expect(c!.seatProp).toBe(-1);
    // Up off it and on his way along the walk.
    step(sim, 4);
    expect(b.mode).toBe('wander');
    expect(c!.speed).toBeGreaterThan(1);
    expect(Math.hypot(c!.pos.x - seat.x, c!.pos.z - seat.z)).toBeGreaterThan(1.5);
  });

  it('a passer-by walks in across the grass to a bench in the middle of a park, sits and walks back out', () => {
    const sim = makeSim({ world: world(), ambient: false, police: false, startHour: 12 });
    const L = life(sim);
    L.want = () => 2;
    const bench = L.benches.find((b) => Math.hypot(seatAt(b, 0, 1).x - b.leaveX, seatAt(b, 0, 1).z - b.leaveZ) > 20)!;
    expect(bench, 'a bench far from the walk').toBeDefined();
    const p = sim.player;
    p.pos.x = bench.leaveX + 15;
    p.pos.z = bench.leaveZ + 15;
    let c: Character | null = null;
    for (let k = 0; k < 60 && !c; k++) {
      const w = walker(sim, bench.edgeA, bench.edgeB);
      if (sim.peds.life.choose(w, w.brain!) && w.brain!.mode === 'sit') c = w;
      else sim.removeCharacter(w);
    }
    expect(c).not.toBeNull();
    for (let t = 0; t < 120 && c!.sit < 1; t += DT) sim.update(DT, input());
    expect(c!.sit).toBe(1);
    c!.brain!.modeTimer = 0.5;
    for (let t = 0; t < 120 && c!.brain!.mode === 'sit'; t += DT) sim.update(DT, input());
    expect(c!.brain!.mode).toBe('wander');
    expect(Math.hypot(c!.pos.x - bench.leaveX, c!.pos.z - bench.leaveZ)).toBeLessThan(1.5);
  });

  it.each([60, 30])('on a bench set across the axes he steps in to the seat, sits down where he stands, and steps out clear of it again (%i Hz)', (hz) => {
    const { sim } = benchScene();
    const L = life(sim);
    const bench = L.benches.find((b) => Math.hypot(b.x - 219.3, b.z - 49.3) < 1)!;
    // Its collider is the upright box round it: people on their feet are kept further out than he sits down from.
    expect(bench.stand).toBeGreaterThan(1.2);
    const p = sim.player;
    p.pos.x = bench.x + 20;
    p.pos.z = bench.z + 5;
    let c: Character | null = null;
    for (let k = 0; k < 60 && !c; k++) {
      const w = walker(sim, bench.edgeA, bench.edgeB);
      if (sim.peds.life.choose(w, w.brain!) && w.brain!.mode === 'sit') c = w;
      else sim.removeCharacter(w);
    }
    let from: { x: number; z: number } | null = null;
    let most = 0;
    let was = { x: c!.pos.x, z: c!.pos.z };
    const run = (until: () => boolean) => {
      for (let t = 0; t < 120 && !until(); t += 1 / hz) {
        sim.update(1 / hz, input());
        most = Math.max(most, Math.hypot(c!.pos.x - was.x, c!.pos.z - was.z));
        was = { x: c!.pos.x, z: c!.pos.z };
        if (!from && c!.sit > 0) from = was;
      }
      expect(until()).toBe(true);
    };
    run(() => c!.sit === 1);
    expect(Math.hypot(from!.x - c!.pos.x, from!.z - c!.pos.z)).toBeLessThan(0.75);
    c!.brain!.modeTimer = 0.5;
    run(() => c!.sit < 1);
    const up = sim.time;
    run(() => c!.brain!.mode === 'wander' || c!.seatProp < 0);
    expect(sim.time - up).toBeLessThan(3);
    run(() => c!.brain!.mode === 'wander');
    expect(c!.seatProp).toBe(-1);
    run(() => c!.speed > 1);
    // Never put anywhere: no step longer than a walk's.
    expect(most * hz).toBeLessThan(3.6);
  });

  it('a second sits beside the first, never on the same seat, and someone shoving past does not move them', () => {
    const { sim, bench } = benchScene();
    const a = seated(sim, bench);
    const b = seated(sim, bench, a);
    expect(a).not.toBe(b);
    expect(a.brain!.seat).not.toBe(b.brain!.seat);
    const sa = seatAt(bench, a.brain!.seat);
    // The player walks right through where they sit.
    const p = sim.player;
    p.pos.x = sa.x + bench.fx * 0.3;
    p.pos.z = sa.z + bench.fz * 0.3;
    step(sim, 1);
    expect(Math.hypot(a.pos.x - sa.x, a.pos.z - sa.z)).toBeLessThan(0.02);
    expect(a.sit).toBe(1);
  });

  it('gets up and runs from gunfire', () => {
    const { sim, bench } = benchScene();
    const c = seated(sim, bench);
    const stand = seatAt(bench, c.brain!.seat, 1);
    sim.player.inventory.give('pistol', 50);
    sim.peds.onViolence(sim.player.pos.x, sim.player.pos.z, sim.player, 34);
    expect(c.brain!.mode).toBe('flee');
    step(sim, 0.4);
    expect(c.sit).toBe(0);
    // Up at his stand point, clear of the bench, not thrown out of its back.
    expect(Math.hypot(c.pos.x - stand.x, c.pos.z - stand.z)).toBeLessThan(0.3);
    const d0 = Math.hypot(c.pos.x - sim.player.pos.x, c.pos.z - sim.player.pos.z);
    step(sim, 2);
    expect(c.speed).toBeGreaterThan(4);
    expect(Math.hypot(c.pos.x - sim.player.pos.x, c.pos.z - sim.player.pos.z)).toBeGreaterThan(d0 + 5);
  });

  it('gets up and runs from a car coming at the bench, and is not hit', () => {
    const { sim, bench } = benchScene();
    const c = seated(sim, bench);
    const seat = seatAt(bench, c.brain!.seat);
    // A car on the pavement 30 m off, driven straight at him at 30 km/h.
    const x0 = seat.x + bench.fx * 2 - bench.ax * 30;
    const z0 = seat.z + bench.fz * 2 - bench.az * 30;
    const car = sim.spawnVehicle('sedan', x0, z0, Math.atan2(seat.x - x0, seat.z - z0));
    placeInCar(sim, car);
    const ux = (seat.x - x0) / Math.hypot(seat.x - x0, seat.z - z0);
    const uz = (seat.z - z0) / Math.hypot(seat.x - x0, seat.z - z0);
    let hit = false;
    const was = sim.onCharacterHitByVehicle.bind(sim);
    sim.onCharacterHitByVehicle = (q, v, rel, nx, nz) => {
      if (q === c) hit = true;
      return was(q, v, rel, nx, nz);
    };
    let fled = false;
    for (let t = 0; t < 4 && !fled; t += DT) {
      car.vel.x = ux * 8.3;
      car.vel.z = uz * 8.3;
      car.angVel = 0;
      sim.update(DT, input());
      fled = c.brain!.mode === 'flee';
    }
    expect(fled).toBe(true);
    // Noticed in time: still more than his notice distance's worth of a second away.
    expect(Math.hypot(car.pos.x - c.pos.x, car.pos.z - c.pos.z)).toBeGreaterThan(5);
    car.vel.x = 0;
    car.vel.z = 0;
    step(sim, 2);
    expect(hit).toBe(false);
    expect(c.sit).toBe(0);
  });

  it('gets up and runs when the bench is knocked over', () => {
    const { sim, bench } = benchScene();
    const c = seated(sim, bench);
    const col = sim.world.grid.colliders.find((q) => q.propIndex === bench.prop)!;
    col.broken = true;
    sim.events.emit('propBroken', { index: bench.prop, dirX: 1, dirZ: 0 });
    step(sim, 1);
    col.broken = false;
    expect(c.brain!.mode).toBe('flee');
    expect(c.sit).toBe(0);
  });

  it('gets up and walks on when it rains, and nobody sits down in the rain', () => {
    const { sim, bench } = benchScene();
    const c = seated(sim, bench);
    sim.weather.override('rain', 0);
    step(sim, 1.5);
    expect(c.sit).toBe(0);
    expect(sim.peds.life.spawnSeated(0, true)).toBe(false);
    const w = walker(sim, bench.edgeA, bench.edgeB);
    expect(sim.peds.life.choose(w, w.brain!) && w.brain!.mode === 'sit').toBe(false);
    step(sim, 3);
    expect(c.brain!.mode).toBe('wander');
  });

  it('is drawn seated: feet on the ground ahead of him, hands on his thighs, hips on the seat', () => {
    const { sim, bench } = benchScene();
    const c = seated(sim, bench);
    const crowd = new CrowdView();
    crowd.sync([c], c.pos.x + bench.fx * 4, c.pos.z + bench.fz * 4, DT);
    const parts = (crowd as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts;
    const m = new THREE.Matrix4();
    const at = (name: string, i: number) => {
      parts[name]!.mesh.getMatrixAt(i, m);
      const v = new THREE.Vector3().setFromMatrixPosition(m);
      const dx = v.x - c.pos.x;
      const dz = v.z - c.pos.z;
      for (const e of m.elements) expect(Number.isFinite(e)).toBe(true);
      return { fwd: dx * bench.fx + dz * bench.fz, up: v.y - c.pos.y };
    };
    expect(at('hips', 0).up).toBeCloseTo(BENCH_SIT.hipY, 3);
    for (const i of [0, 1]) {
      const shoe = at('shoe', i);
      expect(shoe.up).toBeLessThan(0.1);
      expect(shoe.fwd).toBeGreaterThan(0.3);
      const hand = at('hand', i);
      expect(hand.up).toBeGreaterThan(0.5);
      expect(hand.up).toBeLessThan(0.7);
      expect(hand.fwd).toBeGreaterThan(0.1);
    }
    // His head under the top of the volume he is hit by (combat.ts SIT_TOP: 0.83 of his height), and not far under it.
    parts.head!.mesh.getMatrixAt(0, m);
    const head = new THREE.Vector3(0, 0.15, 0).applyMatrix4(m);
    // (The crown of the head and its hair are 0.15 m of his height over the head's centre.)
    const top = head.y + 0.16 * c.appearance.height;
    expect(top - c.pos.y).toBeLessThan(0.83 * c.height);
    expect(top - c.pos.y).toBeGreaterThan(0.79 * c.height);
    // Hit where he sits: a round through his chest from the side.
    const r = sim.combat.castRay(c.pos.x + bench.ax * 5, c.pos.y + 1.05, c.pos.z + bench.az * 5, -bench.ax, 0, -bench.az, 10, null);
    expect(r.character).toBe(c);
    // A round over his head (through where a standing man's head would be) misses him.
    const over = sim.combat.castRay(c.pos.x + bench.ax * 5, c.pos.y + 0.87 * c.height, c.pos.z + bench.az * 5, -bench.ax, 0, -bench.az, 10, null);
    expect(over.character).toBeNull();
  });

  it('a multiplayer client learns how far down onto the bench he is from the snapshot', () => {
    const { sim, bench } = benchScene();
    const c = seated(sim, bench);
    c.sit = 0.5;
    const remote = sim.spawnCharacter('civilian', 0, 0);
    // Through the wire's bytes: in 255ths.
    const msg = decodeMessage(encodeMessage({
      type: 'snapshot', tick: 1, ackSeq: 0, time: 0, full: false, clock: { day: 0, hours: 12, rate: 0 },
      hud: { wanted: 0, searching: false, money: 0, clip: 0, ammo: 0, down: null, locked: false }, job: null,
      roster: null, weather: null, signalHolds: null, brokenProps: [], vehicles: [], characters: [{ ...captureCharacter(c), id: remote.id }],
      projectiles: [], helis: [], pickups: [], removed: [],
    }));
    if (msg.type !== 'snapshot') throw new Error(msg.type);
    applyCharacterUpdate(remote, msg.characters[0]!, () => null);
    expect(Math.abs(remote.sit - 0.5)).toBeLessThanOrEqual(1 / 255);
  });

  it('killed on a bench he folds over his knees where he sits, a little more each frame, and nobody takes the seats while he is there', () => {
    const { sim, bench } = benchScene();
    const c = seated(sim, bench);
    const seat = seatAt(bench, c.brain!.seat);
    const { draw, head, hips } = drawn(c);
    draw();
    const sat = head();
    c.cash = 40;
    sim.combat.kill(c, null, 'bullet', 1, 0);
    // His money on the ground past his feet, not on his back.
    const money = sim.pickups.find((q) => Math.hypot(q.pos.x - c.pos.x, q.pos.z - c.pos.z) < 3 && !!q.amount)!;
    expect((money.pos.x - bench.x) * bench.fx + (money.pos.z - bench.z) * bench.fz).toBeGreaterThan(0.8);
    let was = sat;
    let most = 0;
    for (let k = 0; k < 60; k++) {
      sim.update(DT, input());
      draw();
      const now = head();
      most = Math.max(most, was.distanceTo(now));
      was = now;
      // Never up off the seat, never through it.
      expect(hips().y - c.pos.y).toBeCloseTo(BENCH_SIT.hipY, 2);
    }
    // No frame's step of his head over a fifth of the way it goes.
    expect(sat.distanceTo(was)).toBeGreaterThan(0.4);
    expect(most).toBeLessThan(sat.distanceTo(was) / 5);
    expect(sat.y - was.y).toBeGreaterThan(0.2);
    expect(Math.hypot(c.pos.x - seat.x, c.pos.z - seat.z)).toBeLessThan(0.02);
    delete (sim.peds.life as unknown as { want?: unknown }).want;
    let wanted = 0;
    for (let t = 0; t < 40; t++) {
      sim.time += 150;
      wanted += life(sim).want(bench);
    }
    expect(wanted).toBe(0);
  });

  it('knocked down on a bench he comes off its front and falls along it, not through it', () => {
    for (const seat of [0, 1]) {
      const { sim, bench } = benchScene();
      let c = seated(sim, bench);
      if (c.brain!.seat !== seat) c = seated(sim, bench, c);
      expect(c.brain!.seat).toBe(seat);
      const { draw, head, hips } = drawn(c);
      draw();
      c.state = 'knocked';
      c.knockTimer = 3;
      let was = hips();
      for (let k = 0; k < 60; k++) {
        sim.update(DT, input());
        draw();
        const now = hips();
        // Off the seat and down over a third of a second. (The first frame takes his hips back 25 cm, to where the
        // lying pose has them half way down; flat at once would be 60 cm.)
        expect(was.distanceTo(now), `seat ${seat} frame ${k}`).toBeLessThan(k === 0 ? 0.35 : 0.15);
        was = now;
      }
      expect(c.sit).toBe(0);
      const out = (p: THREE.Vector3) => (p.x - bench.x) * bench.fx + (p.z - bench.z) * bench.fz;
      for (const p of [head(), hips()]) {
        expect(p.y - c.pos.y).toBeLessThan(0.4);
        expect(out(p), `seat ${seat}`).toBeGreaterThan(BENCH_SEAT.front + 0.25);
      }
    }
  });

  it('a blast throws him off the bench as it would anyone', () => {
    const { sim, bench } = benchScene();
    const c = seated(sim, bench);
    c.state = 'knocked';
    c.knockTimer = 2;
    c.onGround = false;
    c.vel.x = bench.fx * 8;
    c.vel.z = bench.fz * 8;
    c.vel.y = 5;
    step(sim, 0.4);
    expect(c.sit).toBe(0);
    expect(Math.hypot(c.pos.x - bench.x, c.pos.z - bench.z)).toBeGreaterThan(1.5);
  });

  it('as the streets fill round an arriving player some are already sat on the benches, the parks\' among them, as the hour and the district have them', () => {
    const sim = makeSim({ world: world(), ambient: true, police: false, startHour: 12, seed: 5 });
    const L = life(sim);
    // Round Azur Park's fountain at noon: its benches are 28 m from any walk.
    const p = sim.player;
    p.pos.x = 214;
    p.pos.z = 75;
    p.pos.y = sim.world.groundHeight(214, 75);
    sim.populate();
    const park = L.benches.filter((b) => Math.hypot(b.x - 214, b.z - 44) < 12);
    const sat = park.reduce((n, b) => n + b.seats.filter((s) => s && s.sit > 0).length, 0);
    console.log(`[park] ${sat} seated on ${park.length} benches round the fountain at noon`);
    expect(sat).toBeGreaterThan(0);
    // At three in the morning hardly anybody.
    sim.clock.hours = 3;
    let want = 0;
    for (const b of L.benches) want += L.want(b);
    expect(want).toBeLessThan(L.benches.length * 0.1);
  });
});

describe('standing together', () => {
  /** Two people met on a stretch of pavement with room off its walking line, and the group they form. */
  function pair(sim: Sim): Character[] {
    const walk = sim.world.walk;
    for (const [a, b] of walk.walkEdges) {
      const na = walk.nodes[a]!;
      const nb = walk.nodes[b]!;
      if (Math.hypot(nb.x - na.x, nb.z - na.z) < 40 || sim.world.districtAt(na.x, na.z) !== 'midtown') continue;
      const c = walker(sim, a, b);
      const o = walker(sim, a, b);
      o.pos.x += 1;
      if (life(sim).startGroup(c, c.brain!)) {
        const p = sim.player;
        p.pos.x = na.x + (nb.x - na.x) * 0.5;
        p.pos.z = na.z + (nb.z - na.z) * 0.5;
        return [c, o];
      }
      sim.removeCharacter(c);
      sim.removeCharacter(o);
    }
    throw new Error('no stretch of pavement for a group');
  }

  it('they stand facing each other off the walking line, and a walker passes them without being stopped', () => {
    const sim = makeSim({ world: world(), ambient: false, police: false, startHour: 12 });
    const [a, b] = pair(sim);
    // However long the walkers take.
    (sim.peds.life as unknown as { groups: Map<number, { until: number }> }).groups.get(a.brain!.group)!.until = Infinity;
    step(sim, 6);
    for (const c of [a, b]) {
      expect(c.brain!.mode).toBe('chat');
      expect(c.speed).toBeLessThan(0.1);
    }
    // Facing each other.
    const ab = Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
    expect(Math.abs(Math.atan2(Math.sin(a.heading - ab), Math.cos(a.heading - ab)))).toBeLessThan(0.2);
    // Off the walking line by more than the walkers' 0.6 m and their own and a walker's girth.
    const from = sim.world.walk.nodes[a.brain!.fromNode]!;
    const to = sim.world.walk.nodes[a.brain!.toNode]!;
    const off = (c: Character) => Math.abs(((c.pos.x - from.x) * (to.z - from.z) - (c.pos.z - from.z) * (to.x - from.x)) / Math.hypot(to.x - from.x, to.z - from.z));
    for (const c of [a, b]) expect(off(c)).toBeGreaterThan(1.1);
    // People walking by on either side of the line, both ways, are never held up long enough to turn back.
    for (const lateral of [-0.4, 0.6]) {
      for (const [f, t] of [[a.brain!.fromNode, a.brain!.toNode], [a.brain!.toNode, a.brain!.fromNode]] as const) {
        const w = walker(sim, f, t);
        w.brain!.lateral = lateral;
        let worst = 0;
        for (let k = 0; k < 120 * 60 && w.brain!.toNode === t; k++) {
          sim.update(DT, input());
          worst = Math.max(worst, w.brain!.stuckTimer);
        }
        expect(w.brain!.fromNode, `lateral ${lateral}`).toBe(t);
        expect(worst, `lateral ${lateral}`).toBeLessThan(0.8);
        sim.removeCharacter(w);
      }
    }
    expect(a.brain!.mode).toBe('chat');
  });

  it('they part for the player shoving through, and for gunfire', () => {
    const sim = makeSim({ world: world(), ambient: false, police: false, startHour: 12 });
    const [a, b] = pair(sim);
    step(sim, 6);
    // The player walks into one of them.
    const p = sim.player;
    p.pos.x = a.pos.x - 2;
    p.pos.z = a.pos.z;
    const dx = a.pos.x - p.pos.x;
    const dz = a.pos.z - p.pos.z;
    for (let t = 0; t < 2 && a.brain!.mode === 'chat'; t += DT) sim.update(DT, input({ moveX: 0, moveZ: 1, cameraYaw: Math.atan2(dx, dz) }));
    step(sim, 0.1);
    expect(a.brain!.mode).toBe('wander');
    expect(b.brain!.mode).toBe('wander');
    const [c, d] = pair(sim);
    step(sim, 6);
    sim.peds.onViolence(c.pos.x + 10, c.pos.z, null, 45);
    step(sim, 0.1);
    expect(c.brain!.mode).toBe('flee');
    expect(d.brain!.mode).toBe('flee');
  });
});

describe('waiting to cross', () => {
  it('at a red walk signal he waits at the kerb facing over the road, and sets off a moment after it changes', () => {
    const sim = makeSim({ world: world(), ambient: false, police: false, startHour: 12 });
    const walk = sim.world.walk;
    let from = -1;
    let to = -1;
    for (const n of walk.nodes) {
      const e = n.edges.find((q) => q.crosswalk && q.roadNode >= 0 && sim.roads.nodes[q.roadNode]!.signal && q.length > 12);
      if (e && !sim.roads.pedCanCross(e.roadNode, e.axis!, sim.time + 1)) {
        from = n.id;
        to = e.to;
        break;
      }
    }
    expect(from).toBeGreaterThanOrEqual(0);
    const e = walk.edge(from, to)!;
    const n = walk.nodes[from]!;
    const m = walk.nodes[to]!;
    // Walking up to the corner along the pavement.
    const prev = n.edges.find((q) => !q.crosswalk)!;
    const c = walker(sim, prev.to, from);
    c.pos.x = n.x + (walk.nodes[prev.to]!.x - n.x) * (3 / prev.length);
    c.pos.z = n.z + (walk.nodes[prev.to]!.z - n.z) * (3 / prev.length);
    // Make sure he takes the crossing at the corner.
    const was = sim.rng.pick.bind(sim.rng);
    sim.rng.pick = (<T,>(items: readonly T[]) => (items.includes(e as unknown as T) ? (e as unknown as T) : was(items))) as typeof sim.rng.pick;
    for (let t = 0; t < 5 && c.brain!.mode !== 'cross'; t += DT) sim.update(DT, input());
    sim.rng.pick = was;
    expect(c.brain!.mode).toBe('cross');
    step(sim, 3);
    if (c.brain!.mode === 'cross') {
      const across = Math.atan2(m.x - n.x, m.z - n.z);
      expect(Math.abs(Math.atan2(Math.sin(c.heading - across), Math.cos(c.heading - across)))).toBeLessThan(0.1);
      // At the kerb: within a metre and a half of the road, not on it.
      const ux = Math.sin(across);
      const uz = Math.cos(across);
      let kerb = 0;
      while (!sim.world.isOnRoad(c.pos.x + ux * kerb, c.pos.z + uz * kerb) && kerb < 4) kerb += 0.05;
      expect(kerb).toBeLessThan(1.5);
      expect(sim.world.isOnRoad(c.pos.x, c.pos.z)).toBe(false);
    }
    // The walk signal: off within a second of it.
    let t = 0;
    while (!sim.roads.pedCanCross(e.roadNode, e.axis!, sim.time) && t < 40) {
      sim.update(DT, input());
      t += DT;
    }
    let after = 0;
    while (c.brain!.mode === 'cross' && after < 3) {
      sim.update(DT, input());
      after += DT;
    }
    expect(after).toBeLessThan(1);
    expect(c.brain!.mode).toBe('wander');
  });

  it('of those with the same place at the kerb one has it and the others wait beside him, and do not walk on the spot till the signal', () => {
    const sim = makeSim({ world: world(), ambient: false, police: false, startHour: 12 });
    const { nodes } = sim.world.walk;
    const red = nodes.flatMap((n) => n.edges.filter((q) => q.crosswalk && q.roadNode >= 0 && sim.roads.nodes[q.roadNode]!.signal && q.length > 12 && [1, 4, 7, 10].every((t) => !sim.roads.pedCanCross(q.roadNode, q.axis!, sim.time + t))).map((e) => ({ n, e })));
    const { n, e } = red[0]!;
    // (Of three, two wait in the same row.)
    const all = [0, 1, 2].map((k) => {
      const c = walker(sim, n.id, e.to);
      c.pos.x += k * 0.8;
      c.pos.z += k * 0.8;
      c.brain!.mode = 'cross';
      c.brain!.phase = -1;
      c.brain!.lateral = 0;
      return c;
    });
    step(sim, 7);
    for (const c of all) {
      expect(c.brain!.mode).toBe('cross');
      expect(c.moveSpeed).toBe(0);
      expect(sim.world.isOnRoad(c.pos.x, c.pos.z)).toBe(false);
    }
    // Up at the kerb all the same.
    for (const c of all) expect(Math.hypot(c.pos.x - all[0]!.pos.x, c.pos.z - all[0]!.pos.z)).toBeLessThan(2);
  });

  it('someone still on a crossing as the walk signal runs out goes at a jog to be over before the traffic gets its green', () => {
    const sim = makeSim({ world: world(), ambient: false, police: false, startHour: 12 });
    const walk = sim.world.walk;
    for (const n of walk.nodes) {
      const e = n.edges.find((q) => q.crosswalk && q.roadNode >= 0 && sim.roads.nodes[q.roadNode]!.signal && q.length > 14);
      if (!e) continue;
      const left = sim.roads.signalTimeLeft(e.roadNode, e.axis!, sim.time);
      if (sim.roads.signalState(e.roadNode, e.axis!, sim.time) !== 'red' || left === null || left > 6 || left < 3) continue;
      const c = walker(sim, n.id, e.to);
      const pace = (sim.peds as unknown as { pace(c: Character, b: PedBrain): number }).pace(c, c.brain!);
      expect(pace).toBeGreaterThan(2.5);
      expect(pace).toBeLessThanOrEqual(3.4);
      return;
    }
    throw new Error('no crossing near the end of its walk');
  });
});

describe('waiting as a clock starts and stops', () => {
  it('people who came to a red crossing on the clock stay there as it stops, up to the kerb and no further, and none of them on the road', () => {
    // (Seeds with two people or more waiting as the clock stops.)
    for (const seed of [1, 2, 4, 10]) {
      const sim = makeSim({ world: world(), ambient: true, police: false, seed, startHour: 12 });
      let clock = false;
      Object.defineProperty(sim.traffic, 'onTheClock', { get: () => clock });
      step(sim, 40);
      clock = true;
      step(sim, 40);
      const waiting = new Map(sim.characters.filter((c) => !c.removed && c.brain?.mode === 'cross').map((c) => [c, { x: c.pos.x, z: c.pos.z }]));
      expect(waiting.size).toBeGreaterThan(1);
      clock = false;
      const spread: string[] = [];
      for (let t = 0; t < 15; t += DT) {
        sim.update(DT, input());
        for (const [c, at] of waiting) {
          if (c.brain?.mode !== 'cross' || c.brain.dodge !== 0) {
            waiting.delete(c);
            continue;
          }
          // From where he stopped by the corner's walking node to the kerb is 2 to 3 m.
          const d = Math.hypot(c.pos.x - at.x, c.pos.z - at.z);
          if (d > 3.5) spread.push(`seed ${seed} ped ${c.id} ${d.toFixed(1)} m`);
          if (sim.world.isOnRoad(c.pos.x, c.pos.z)) spread.push(`seed ${seed} ped ${c.id} on the road`);
        }
      }
      expect([...new Set(spread)]).toEqual([]);
    }
  });

  it('on the clock he waits where he stopped', () => {
    const sim = makeSim({ world: world(), ambient: true, police: false, seed: 5, startHour: 12 });
    Object.defineProperty(sim.traffic, 'onTheClock', { get: () => true });
    let seen = 0;
    const at = new Map<Character, { x: number; z: number }>();
    for (let t = 0; t < 60; t += DT) {
      sim.update(DT, input());
      for (const c of sim.characters) {
        if (c.removed || c.brain?.mode !== 'cross') {
          at.delete(c);
          continue;
        }
        const was = at.get(c);
        if (!was) {
          at.set(c, { x: c.pos.x, z: c.pos.z });
          seen++;
        } else expect(c.moveSpeed).toBe(0);
      }
    }
    expect(seen).toBeGreaterThan(3);
  });
});

describe('looking in shop windows', () => {
  interface Spot { x: number; z: number; yaw: number; by: Character | null }
  /** `n` people who have each chosen a window on one stretch of pavement with more than one, in the middle of the day. */
  function lookers(n: number): { sim: Sim; at: Array<{ c: Character; s: Spot }> } {
    const sim = makeSim({ world: world(), ambient: false, police: false, startHour: 12 });
    const L = sim.peds.life as unknown as { windowsByEdge: Map<number, Spot[]>; choose(c: Character, b: PedBrain): boolean };
    const N = sim.world.walk.nodes.length;
    for (const [key, spots] of L.windowsByEdge) {
      const a = Math.floor(key / N);
      const b = key % N;
      if (spots.length < n + 1 || sim.world.districtAt(spots[0]!.x, spots[0]!.z) !== 'midtown') continue;
      const p = sim.player;
      p.pos.x = spots[0]!.x + 20;
      p.pos.z = spots[0]!.z + 20;
      const at: Array<{ c: Character; s: Spot }> = [];
      for (let k = 0; k < 200 && at.length < n; k++) {
        const c = walker(sim, a, b);
        if (L.choose(c, c.brain!) && c.brain!.mode === 'browse' && c.brain!.spotAct === 'none') at.push({ c, s: spots.find((s) => s.by === c)! });
        else sim.removeCharacter(c);
      }
      if (at.length === n) return { sim, at };
      for (const { c } of at) sim.removeCharacter(c);
    }
    throw new Error('no stretch of shop windows');
  }

  it('each has a window of his own, stands at it facing in for a few seconds, and walks on', () => {
    const { sim, at } = lookers(2);
    expect(at[0]!.s).not.toBe(at[1]!.s);
    const looked = new Map(at.map(({ c }) => [c, 0]));
    const facing = new Map(at.map(({ c }) => [c, 0]));
    const onward = new Set<Character>();
    for (let t = 0; t < 80; t += DT) {
      sim.update(DT, input());
      for (const { c, s } of at) {
        const b = c.brain!;
        if (looked.get(c)! > 0 && b.mode === 'wander' && c.speed > 1) onward.add(c);
        if (b.mode !== 'browse' || b.phase !== 1 || onward.has(c)) continue;
        looked.set(c, looked.get(c)! + DT);
        expect(Math.hypot(c.pos.x - s.x, c.pos.z - s.z)).toBeLessThan(0.3);
        if (Math.abs(Math.atan2(Math.sin(c.heading - s.yaw), Math.cos(c.heading - s.yaw))) < 0.1) facing.set(c, facing.get(c)! + DT);
      }
    }
    for (const { c } of at) {
      expect(looked.get(c)!).toBeGreaterThan(4.9);
      expect(looked.get(c)!).toBeLessThan(15.1);
      // Turned to it within a second.
      expect(looked.get(c)! - facing.get(c)!).toBeLessThan(1);
      // (By now he may have stopped at a wall or a bus stop further on.)
      expect(onward.has(c)).toBe(true);
    }
  });

  it('one who cannot get to his window gives it up, and nobody looks in one on the clock', () => {
    const { sim, at } = lookers(1);
    const { c, s } = at[0]!;
    const walk = Math.hypot(s.x - c.pos.x, s.z - c.pos.z) / 1.45;
    for (let t = 0; t < walk + 13; t += DT) {
      sim.update(DT, input());
      // Held off it.
      if (c.brain!.mode === 'browse') {
        c.pos.x = s.x - Math.sin(s.yaw) * 2;
        c.pos.z = s.z - Math.cos(s.yaw) * 2;
      }
    }
    expect(c.brain!.mode).toBe('wander');
    const two = lookers(1);
    Object.defineProperty(two.sim.traffic, 'onTheClock', { get: () => true });
    step(two.sim, 0.1);
    expect(two.at[0]!.c.brain!.mode).toBe('wander');
  });
});

describe('against a wall and at the bus stops', () => {
  interface PostView { kind: 'wall' | 'bus' | 'work'; x: number; z: number; yaw: number; by: Character | null; edgeA: number; edgeB: number }
  const posts = (sim: Sim) => (sim.peds.life as unknown as { posts: PostView[] }).posts;

  /** Someone walking who has just chosen a post of `kind`. */
  function chooser(kind: 'wall' | 'bus'): { sim: Sim; c: Character; p: PostView } {
    const sim = makeSim({ world: world(), ambient: false, police: false, startHour: 12 });
    const L = sim.peds.life as unknown as { wanted(p: PostView): boolean };
    for (const p of posts(sim).filter((p) => p.kind === kind)) {
      L.wanted = (q) => q === p;
      sim.player.pos.x = p.x + 25;
      sim.player.pos.z = p.z + 25;
      for (let k = 0; k < 30; k++) {
        const c = walker(sim, p.edgeA, p.edgeB);
        if (sim.peds.life.choose(c, c.brain!) && p.by === c) return { sim, c, p };
        sim.removeCharacter(c);
      }
    }
    throw new Error('nobody stopped');
  }

  it('they are clear, off the road and the walking line, and those at a wall have it at their backs', () => {
    const sim = makeSim({ world: world(), ambient: false, police: false });
    const all = posts(sim);
    expect(all.filter((p) => p.kind === 'wall').length).toBeGreaterThan(300);
    expect(all.filter((p) => p.kind === 'bus').length).toBeGreaterThan(40);
    for (const p of all) {
      expect(sim.world.isFree(p.x, p.z, 0.36)).toBe(true);
      expect(sim.world.isOnRoad(p.x, p.z)).toBe(false);
      if (p.kind === 'wall') expect(sim.world.isFree(p.x - Math.sin(p.yaw) * 0.5, p.z - Math.cos(p.yaw) * 0.5, 0.05)).toBe(false);
      else if (p.kind === 'work') expect(sim.world.isFree(p.x + Math.sin(p.yaw) * 0.8, p.z + Math.cos(p.yaw) * 0.8, 0.1)).toBe(false);
      else expect(sim.world.isOnRoad(p.x + Math.sin(p.yaw) * 2.2, p.z + Math.cos(p.yaw) * 2.2)).toBe(true);
    }
  });

  it.each([['grid', undefined], ['bend', streetPlan()]] as const)('the dockers stand at the doors of their containers, not at a blank end (%s)', (_, plan) => {
    const sim = makeSim({ world: new StaticWorld(undefined, plan), ambient: false, police: false });
    const work = posts(sim).filter((p) => p.kind === 'work');
    expect(work.length).toBeGreaterThan(10);
    const doors = sim.world.layout.props.filter((p) => p.kind === 'container' && p.y < 1).map(containerDoors);
    for (const p of work) expect(doors.some((d) => Math.hypot(d.x - p.x, d.z - p.z) < 0.7 && d.nx * Math.sin(p.yaw) + d.nz * Math.cos(p.yaw) < -0.99)).toBe(true);
  });

  it.each(['wall', 'bus'] as const)('a passer-by stops at one (%s), stands there a while and walks on', (kind) => {
    const { sim, c, p } = chooser(kind);
    let there = 0;
    for (let t = 0; t < 260 && !(there && c.brain!.mode === 'wander'); t += DT) {
      sim.update(DT, input());
      if (c.act === 'none') continue;
      there += DT;
      expect(kind === 'bus' ? ['wait'] : ['lean', 'smoke']).toContain(c.act);
      expect(Math.hypot(c.pos.x - p.x, c.pos.z - p.z)).toBeLessThan(0.31);
      expect(Math.cos(c.heading - p.yaw)).toBeGreaterThan(0.99);
    }
    expect(there).toBeGreaterThan(30);
    step(sim, 2);
    expect(c.act).toBe('none');
    expect(c.speed).toBeGreaterThan(1);
  });

  it('every stop is beside a kerb lane buses use, the queue clear of where they get on and off', () => {
    const w = world();
    const stops = busStops(w);
    expect(stops.length).toBeGreaterThan(20);
    for (const p of stops) {
      expect(throughAvenues(w.roads).has(p.lane)).toBe(true);
      const on = { x: p.lane.sx + p.lane.dx * p.s, z: p.lane.sz + p.lane.dz * p.s };
      expect(Math.hypot(on.x - p.x, on.z - p.z)).toBeLessThan(4);
      const door = doorOf(busAt(p));
      expect(w.isFree(door.x, door.z, 0.3), `door ${p.x} ${p.z}`).toBe(true);
    }
  });

  /** Where the middle of a bus calling at `p` is: its front door 1 m short of the sign. */
  const busAt = (p: BusStop) => { const s = p.s - 1 - BUS_DOOR.z; return { x: p.lane.sx + p.lane.dx * s, z: p.lane.sz + p.lane.dz * s, heading: p.lane.heading }; };
  const doorOf = (b: { x: number; z: number; heading: number }) => {
    const [s, c] = [Math.sin(b.heading), Math.cos(b.heading)];
    return { x: b.x + BUS_DOOR.x * c + BUS_DOOR.z * s, z: b.z - BUS_DOOR.x * s + BUS_DOOR.z * c };
  };

  function called(): { sim: Sim; c: Character; bus: Vehicle; stop: number } {
    const { sim, c, p } = chooser('bus');
    for (let t = 0; t < 90 && c.act === 'none'; t += DT) sim.update(DT, input());
    expect(c.act).toBe('wait');
    c.brain!.modeTimer = 200;
    const stop = (p as unknown as { stop: number }).stop;
    const at = busAt(busStops(sim.world)[stop]!);
    const bus = sim.spawnVehicle('bus', at.x, at.z, at.heading);
    bus.persistent = true;
    return { sim, c, bus, stop };
  }

  it('a bus stands at the stop: whoever gets off is set down by its front door and walks away, whoever waits gets on', () => {
    const { sim, c, bus, stop } = called();
    const before = new Set(sim.characters);
    bus.atStop = stop;
    let off = 0;
    let onAt = -1;
    let done = -1;
    for (let t = 0; t < 20; t += DT) {
      sim.update(DT, input());
      if (t < 0.5) expect(c.act).toBe('wait');
      for (const o of sim.characters) if (!before.has(o) && o.state === 'normal') {
        before.add(o);
        off++;
        const d = doorOf({ x: bus.pos.x, z: bus.pos.z, heading: bus.heading });
        expect(Math.hypot(o.pos.x - d.x, o.pos.z - d.z)).toBeLessThan(0.3);
      }
      if (onAt < 0 && c.state === 'inVehicle') {
        onAt = t;
        expect(c.vehicle).toBe(bus);
      }
      if (done < 0 && t > 1 && !sim.peds.life.boarding(bus)) done = t;
    }
    expect(off).toBeLessThanOrEqual(2);
    expect(onAt).toBeGreaterThan(0.7);
    expect(c.removed).toBe(true);
    // (As long as a bus waits for them.)
    expect(done).toBeGreaterThan(0);
    expect(done).toBeLessThan(12);
    for (const o of before) if (o !== c && o.brain && !o.removed) expect(o.state).toBe('normal');
  });

  it('it drives off before he is at the door: he stays on the pavement', () => {
    const { sim, c, bus, stop } = called();
    bus.atStop = stop;
    for (let t = 0; t < 12 && c.brain!.phase < 10; t += DT) sim.update(DT, input());
    expect(c.brain!.phase).toBe(10);
    bus.atStop = -1;
    step(sim, 0.2);
    expect(c.state).toBe('normal');
    expect(c.brain!.mode).toBe('wander');
    expect(sim.peds.life.boarding(bus)).toBe(false);
  });

  it('gunfire takes him off the wall at once', () => {
    const { sim, c } = chooser('wall');
    for (let t = 0; t < 90 && c.act === 'none'; t += DT) sim.update(DT, input());
    expect(c.act).not.toBe('none');
    sim.peds.flee(c, c.pos.x + 5, c.pos.z, null);
    step(sim, 0.1);
    expect(c.act).toBe('none');
  });
});

describe('who does none of it', () => {
  it('mission people, gang members and the police never sit, stand together or look in windows', () => {
    const { sim, bench } = benchScene(12, false);
    for (let k = 0; k < 30; k++) {
      const m = walker(sim, bench.edgeA, bench.edgeB);
      m.owner = 'mission';
      m.persistent = true;
      const g = walker(sim, bench.edgeA, bench.edgeB, 'gang');
      const f = walker(sim, bench.edgeA, bench.edgeB);
      f.missionTag = 'fare';
      for (const c of [m, g, f]) {
        expect(sim.peds.life.choose(c, c.brain!)).toBe(false);
        expect(c.brain!.mode).toBe('wander');
      }
    }
  });

  it('nothing of it starts while a clock runs, and those at it finish and walk on as one starts', () => {
    const { sim, bench } = benchScene(12, true);
    const c = seated(sim, bench);
    Object.defineProperty(sim.traffic, 'onTheClock', { get: () => true });
    step(sim, 2);
    expect(c.sit).toBe(0);
    expect(sim.peds.life.spawnSeated(0, true)).toBe(false);
    for (let t = 0; t < 240; t += 0.5) {
      step(sim, 0.5);
      for (const q of sim.characters) {
        if (q.removed || !q.brain) continue;
        expect(['sit', 'chat', 'browse']).not.toContain(q.brain.mode);
      }
    }
  });
});

describe('determinism', () => {
  it('two runs of one seed stop the same people in the same places', () => {
    const run = () => {
      const sim = makeSim({ world: world(), ambient: true, police: false, startHour: 12, seed: 9 });
      const p = sim.player;
      p.pos.x = -47.5;
      p.pos.z = -176.9;
      sim.populate();
      step(sim, 120, input(), 1 / 30);
      return sim.characters.filter((c) => !c.removed && c.brain).map((c) => `${c.id}:${c.brain!.mode}:${c.pos.x.toFixed(4)},${c.pos.z.toFixed(4)}:${c.sit}`).join(' ');
    };
    const one = run();
    expect(run()).toBe(one);
    expect(one).toMatch(/:sit:/);
    void SIT_DOWN;
  });
});

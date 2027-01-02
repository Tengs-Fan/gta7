// How every road vehicle drives and crashes, in numbers: `npx tsx scripts/driving-bench.ts [kind,kind...] [--curves]`.
// The player's own inputs (held keys, as Input reports them) on flat empty ground, a kerb, a ramp, a hill and a wet road,
// and two cars run into each other. The drawn body (pitch, roll, heave) is the one VehicleView shows.

import { installCanvasStubs } from '../tests/support/canvasStub';

installCanvasStubs();
const { clamp, wrapAngle } = await import('../src/core/math');
const { VehicleView } = await import('../src/render/vehicleView');
const { Suspension } = await import('../src/render/suspension');
const { neutralInput } = await import('../src/sim/input');
const { Sim } = await import('../src/sim/sim');
const { VEHICLE_SPECS } = await import('../src/sim/specs');
const { StaticWorld } = await import('../src/world/staticWorld');
type Vehicle = import('../src/sim/entities').Vehicle;
type VehicleKind = import('../src/sim/specs').VehicleKind;
type Input = import('../src/sim/input').PlayerInput;

const DT = 1 / 60;
const DEG = 180 / Math.PI;
const argv = process.argv.slice(2);
const curves = argv.includes('--curves');
const picked = argv.find((a) => !a.startsWith('--'))?.split(',') as VehicleKind[] | undefined;
const CARS: VehicleKind[] = picked ?? ['compact', 'sedan', 'sports', 'muscle', 'pickup', 'van', 'police', 'ambulance', 'swat', 'firetruck', 'bus', 'tractor'];

const world = new StaticWorld();
let ground = (_x: number, _z: number): number => 0;
{
  const o = world as unknown as Record<string, unknown>;
  o.groundHeight = (x: number, z: number) => ground(x, z);
  o.baseGround = (x: number, z: number) => ground(x, z);
  o.waterDepth = () => -10;
  o.slideAt = () => null;
  o.cropAt = () => false;
  (world.grid as unknown as Record<string, unknown>).query = () => {};
  Object.assign(world.bounds, { worldMinX: -1e5, worldMaxX: 1e5, worldMinZ: -1e5, worldMaxZ: 1e5 });
}

interface Sample {
  t: number; x: number; z: number; speed: number; fwd: number; slip: number; yaw: number; steer: number; lat: number;
  pitch: number; roll: number; heave: number; y: number; turned: number; air: boolean;
}

interface Keys { left?: boolean; right?: boolean; gas?: number; brake?: number; hand?: boolean }

const views = new Map<VehicleKind, InstanceType<typeof VehicleView>>();
const slipOf = (v: Vehicle): number => (Math.hypot(v.vel.x, v.vel.z) < 1 ? 0 : wrapAngle(v.heading - Math.atan2(v.vel.x, v.vel.z)));

/** Drives the player's `kind` from `speed` m/s for `secs`, holding the keys `ctl` names. */
function drive(kind: VehicleKind, speed: number, secs: number, ctl: (t: number, v: Vehicle, s: Sample | null) => Keys, wet = false): Sample[] {
  const sim = new Sim({ world, ambient: false, police: false });
  if (wet) sim.weather.setFields({ rain: 1, wet: 1 });
  const v = sim.spawnVehicle(kind, 0, 0, 0);
  v.pos.y = ground(0, 0);
  sim.seat(sim.player, v, 0);
  v.vel.z = v.speed = v.forwardSpeed = speed;
  let view = views.get(kind);
  if (!view) views.set(kind, (view = new VehicleView(kind)));
  view.release();
  view.bind(v);
  view.suspension = new Suspension(world);
  for (let i = 0; i < 3; i++) view.sync(v, DT, 0, 0);
  const out: Sample[] = [];
  let turned = 0;
  let prev: Sample | null = null;
  for (let i = 0; i < Math.round(secs / DT); i++) {
    const k = ctl(i * DT, v, prev);
    const steer = (k.right ? 1 : 0) - (k.left ? 1 : 0);
    const input: Input = { ...neutralInput(), throttle: k.gas ?? 0, brake: k.brake ?? 0, steer, steerDigital: steer !== 0, handbrake: !!k.hand };
    const h = v.heading;
    const vx = v.vel.x;
    const vz = v.vel.z;
    sim.update(DT, input);
    view.sync(v, DT, 0, 0);
    turned += wrapAngle(v.heading - h);
    const ax = (v.vel.x - vx) / DT;
    const az = (v.vel.z - vz) / DT;
    const g = view.group;
    prev = {
      t: (i + 1) * DT, x: v.pos.x, z: v.pos.z, speed: v.speed, fwd: v.forwardSpeed, slip: slipOf(v), yaw: v.angVel, steer: v.steer,
      lat: ax * Math.cos(v.heading) - az * Math.sin(v.heading), pitch: g.rotation.x, roll: g.rotation.z, heave: g.position.y - v.pos.y, y: v.pos.y, turned, air: v.airborne,
    };
    out.push(prev);
  }
  return out;
}

const hold = (speed: number, v: Vehicle): number => clamp(0.25 + (speed - v.forwardSpeed) * 0.5, 0, 1);
const peak = (s: Sample[], f: (x: Sample) => number): number => s.reduce((m, x) => Math.max(m, Math.abs(f(x))), 0);
const when = (s: Sample[], f: (x: Sample) => boolean): number => s.find(f)?.t ?? NaN;
const d1 = (x: number): string => (Number.isFinite(x) ? x.toFixed(1) : '-');
const d2 = (x: number): string => (Number.isFinite(x) ? x.toFixed(2) : '-');
const deg = (x: number): string => d1(x * DEG);

function table(title: string, head: string[], rows: string[][]): void {
  console.log(`\n### ${title}\n\n| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|`);
  for (const r of rows) console.log(`| ${r.join(' | ')} |`);
}

function curve(title: string, s: Sample[], every = 6): void {
  if (!curves) return;
  console.log(`\n${title}\n   t  speed  slip   yaw°/s steer  lat m/s² pitch  roll  heave cm`);
  for (let i = 0; i < s.length; i += every) {
    const x = s[i]!;
    console.log([d2(x.t), d1(x.speed), deg(x.slip), deg(x.yaw), d2(x.steer), d1(x.lat), deg(x.pitch), deg(x.roll), d1(x.heave * 100)].map((c) => c.padStart(6)).join(' '));
  }
}

// --- Straight line -----------------------------------------------------------------------------------------------------
table('Straight line', ['kind', '0-100 km/h (s)', 'top after 25 s (km/h)', 'stop from 100 km/h (m)', 'same, wet (m)', 'squat °', 'dive °', 'rebound °'], CARS.map((kind) => {
  const go = drive(kind, 0, 25, () => ({ gas: 1 }));
  const v0 = Math.min(27.8, VEHICLE_SPECS[kind].maxSpeed * 0.9);
  const stop = drive(kind, v0, 4, (_t, v) => (v.forwardSpeed > 0.5 ? { brake: 1 } : {}));
  const wet = drive(kind, v0, 4, (_t, v) => (v.forwardSpeed > 0.5 ? { brake: 1 } : {}), true);
  const at = (s: Sample[]) => s.find((x) => x.fwd < 0.5) ?? s[s.length - 1]!;
  if (kind === 'sedan') curve('sedan, full stop from 100 km/h', stop, 6);
  const after = stop.filter((x) => x.t > at(stop).t);
  return [kind, d1(when(go, (x) => x.speed >= 27.8)), d1(go[go.length - 1]!.speed * 3.6), d1(at(stop).z), d1(at(wet).z), deg(-Math.min(...go.slice(0, 90).map((x) => x.pitch))), deg(Math.max(...stop.map((x) => x.pitch))), deg(-Math.min(0, ...after.slice(0, 60).map((x) => x.pitch)))];
}));

// --- A key held: how the car turns in ---------------------------------------------------------------------------------
table('A held key at 90 km/h (or 0.8 of top speed)', ['kind', 'yaw rate at 0.1 / 0.2 / 0.4 s (°/s)', 'settled yaw (°/s)', 'lateral (m/s²)', 'settled slip °', 'roll °', 'roll overshoot %', 'swing back after release °/s'], CARS.map((kind) => {
  const v0 = Math.min(25, VEHICLE_SPECS[kind].maxSpeed * 0.8);
  const s = drive(kind, v0, 3, (t, v) => ({ right: t < 1.6, gas: hold(v0, v) }));
  const at = (t: number) => s[Math.round(t / DT) - 1]!;
  if (kind === 'sedan' || kind === 'muscle') curve(`${kind}, key held for 1.6 s at 90 km/h`, s, 6);
  const settled = s.slice(75, 95).reduce((m, x) => m + Math.abs(x.roll), 0) / 20;
  const back = s.slice(96).reduce((m, x) => Math.max(m, x.yaw), 0);
  return [kind, [0.1, 0.2, 0.4].map((t) => deg(Math.abs(at(t).yaw))).join(' / '), deg(Math.abs(at(1.5).yaw)), d1(Math.abs(at(1.5).lat)), deg(at(1.5).slip), deg(settled), d1((peak(s.slice(0, 96), (x) => x.roll) / settled - 1) * 100), deg(back)];
}));

// --- Slalom -----------------------------------------------------------------------------------------------------------
table('Slalom: left and right keys, 0.7 s each, at 72 km/h', ['kind', 'swing of the path (m)', 'peak yaw (°/s)', 'peak slip °', 'peak roll °', 'speed kept %'], CARS.map((kind) => {
  const v0 = Math.min(20, VEHICLE_SPECS[kind].maxSpeed * 0.8);
  const s = drive(kind, v0, 5.6, (t, v) => ({ right: Math.floor((t + 0.35) / 0.7) % 2 === 0, left: Math.floor((t + 0.35) / 0.7) % 2 === 1, gas: hold(v0, v) }));
  const xs = s.slice(84).map((x) => x.x);
  return [kind, d1(Math.max(...xs) - Math.min(...xs)), deg(peak(s, (x) => x.yaw)), deg(peak(s, (x) => x.slip)), deg(peak(s, (x) => x.roll)), d1((s[s.length - 1]!.speed / v0) * 100)];
}));

// --- A right-angle corner ---------------------------------------------------------------------------------------------
const corner = (kind: VehicleKind, v0: number, gas: number, wet = false): Sample[] => {
  let done = false;
  return drive(kind, v0, 6, (t, _v, s) => {
    if (s && Math.abs(s.turned) > 82 / DEG) done = true;
    return { right: t > 0.1 && !done, gas };
  }, wet);
};
table('90° corner on the power (no lift), key held until 82° round', ['kind', '36 km/h: radius m / slip °', '54 km/h: radius m / slip °', '79 km/h: radius m / slip °', 'the same, wet', 'overrun past 90° at 79 km/h', 'speed kept % at 79'], CARS.map((kind) => {
  const one = (v0: number, wet = false) => {
    const s = corner(kind, v0, 0.8, wet);
    const mid = s.filter((x) => Math.abs(x.turned) > 30 / DEG && Math.abs(x.turned) < 75 / DEG);
    const r = mid.length ? mid.reduce((m, x) => m + x.speed / Math.max(1e-3, Math.abs(x.yaw)), 0) / mid.length : NaN;
    return { s, text: `${d1(r)} / ${deg(peak(s, (x) => x.slip))}` };
  };
  const fast = one(22);
  return [kind, one(10).text, one(15).text, fast.text, one(22, true).text, deg(peak(fast.s, (x) => x.turned) - Math.PI / 2), d1((fast.s.find((x) => Math.abs(x.turned) > 1.5)?.speed ?? NaN) / 0.22)];
}));

// --- Handbrake and the slide held on the throttle ------------------------------------------------------------------------
/** A player's correction: the key against the slide past `want`, into it short of it. */
const catcher = (s: Sample | null, want: number): Keys => {
  const sl = s?.slip ?? 0;
  const lead = sl + (s?.yaw ?? 0) * 0.15;
  return lead < -want - 0.06 ? { left: true } : lead > want + 0.06 ? { right: true } : {};
};
table('Handbrake turn: key + Space 0.6 s at 72 km/h, then caught with the keys', ['kind', 'turned in the 0.6 s °', 'peak slip °', 'back under 5° (s)', 'speed after %', 'turned in all °'], CARS.map((kind) => {
  const v0 = Math.min(20, VEHICLE_SPECS[kind].maxSpeed * 0.8);
  const s = drive(kind, v0, 4, (t, _v, x) => (t < 0.6 ? { right: true, hand: true } : { ...catcher(x, 0), gas: 0.5 }));
  if (kind === 'sedan') curve('sedan, handbrake turn', s, 6);
  const after = s.filter((x) => x.t > 0.6);
  let from = after.length;
  while (from > 0 && Math.abs(after[from - 1]!.slip) < 5 / DEG) from--;
  return [kind, deg(Math.abs(s[35]!.turned)), deg(peak(s, (x) => x.slip)), d2((after[from]?.t ?? NaN) - 0.6), d1((s[s.length - 1]!.speed / v0) * 100), deg(Math.abs(s[s.length - 1]!.turned))];
}));
table('A slide held on the throttle: key + Space 0.45 s at 72 km/h, then full throttle with the key kept in for 3 s', ['kind', 'seconds between 10° and 50°', 'mean slip °', 'speed at the end (km/h)', 'turned °', 'spun?'], CARS.map((kind) => {
  const v0 = Math.min(20, VEHICLE_SPECS[kind].maxSpeed * 0.8);
  const s = drive(kind, v0, 3.5, (t) => ({ right: true, hand: t < 0.45, gas: 1 }));
  if (kind === 'sedan' || kind === 'muscle') curve(`${kind}, held slide`, s, 6);
  const after = s.slice(30);
  const held = after.filter((x) => Math.abs(x.slip) > 10 / DEG && Math.abs(x.slip) < 50 / DEG);
  return [kind, d2(held.length * DT), deg(after.reduce((m, x) => m + Math.abs(x.slip), 0) / after.length), d1(s[s.length - 1]!.speed * 3.6), deg(Math.abs(s[s.length - 1]!.turned)), peak(after, (x) => x.slip) > 1.4 ? 'yes' : 'no'];
}));

// --- Kerb, bump, jump, hill ---------------------------------------------------------------------------------------------
const settle = (s: Sample[], f: (x: Sample) => number, from: number, eps: number): number => {
  const rest = f(s[s.length - 1]!);
  for (let i = s.length - 1; i >= 0; i--) if (Math.abs(f(s[i]!) - rest) > eps) return s[i]!.t - from;
  return 0;
};
table('Up a 15 cm kerb at 43 km/h, and off a 1.2 m ramp at 79 km/h', ['kind', 'kerb: pitch swing °', 'heave swing cm', 'settles in s', 'jump: m flown', 'landing: squash cm', 'pitch swing °', 'settles in s'], CARS.map((kind) => {
  const v0 = Math.min(12, VEHICLE_SPECS[kind].maxSpeed * 0.8);
  ground = (_x, z) => (z > 9 ? 0.15 : 0);
  const k = drive(kind, v0, 4, (_t, v) => ({ gas: hold(v0, v) }));
  const t0 = when(k, (x) => x.y > 0.1);
  if (kind === 'sedan') curve('sedan, up a kerb', k.slice(30, 110), 3);
  const r0 = k[10]!.heave;
  ground = (_x, z) => (z > 12 && z < 20 ? (z - 12) * 0.15 : 0);
  const v1 = Math.min(22, VEHICLE_SPECS[kind].maxSpeed * 0.9);
  const j = drive(kind, v1, 5, (_t, v) => ({ gas: hold(v1, v) }));
  const off = j.find((x) => x.air);
  const land = j.find((x) => off && x.t > off.t && !x.air);
  ground = () => 0;
  const down = land ? j.filter((x) => x.t >= land.t) : [];
  if (kind === 'sedan') curve('sedan, landing', down.slice(0, 90), 3);
  const swing = (s: Sample[], f: (x: Sample) => number) => (s.length ? Math.max(...s.map(f)) - Math.min(...s.map(f)) : NaN);
  const r1 = j[j.length - 1]!.heave;
  return [kind, deg(swing(k.filter((x) => x.t > t0 - 0.3), (x) => x.pitch)), d1(swing(k.filter((x) => x.t > t0 - 0.1), (x) => x.heave - r0) * 100), d2(settle(k, (x) => x.pitch, t0, 0.2 / DEG)),
    land ? d1(land.z - off!.z) : '-', land ? d1(-Math.min(...down.map((x) => x.heave - r1)) * 100) : '-', land ? deg(swing(down.slice(6), (x) => x.pitch)) : '-', land ? d2(settle(down, (x) => x.pitch, land.t, 0.3 / DEG)) : '-'];
}));
table('A 20% hill from a standstill, full throttle for 8 s', ['kind', 'up (km/h)', 'down (km/h)'], CARS.map((kind) => {
  ground = (_x, z) => z * 0.2;
  const up = drive(kind, 0, 8, () => ({ gas: 1 }));
  ground = (_x, z) => -z * 0.2;
  const down = drive(kind, 0, 8, () => ({ gas: 1 }));
  ground = () => 0;
  return [kind, d1(up[up.length - 1]!.speed * 3.6), d1(down[down.length - 1]!.speed * 3.6)];
}));

// --- Hits --------------------------------------------------------------------------------------------------------------
interface Hit { lost: number; given: number; spinA: number; spinB: number; turnA: number; turnB: number; slideB: number; slideA: number; blows: number; stay: number }

/** The player's `a` into a standing (or driven at `vb`) `b`: speeds along A's way, the turn each takes, how far each goes. */
function hit(a: VehicleKind, b: VehicleKind, va: number, place: (v: Vehicle, b: Vehicle) => void, vb = 0): Hit {
  const sim = new Sim({ world, ambient: false, police: false });
  const A = sim.spawnVehicle(a, 0, 0, 0);
  const B = sim.spawnVehicle(b, 0, 0, 0);
  A.health = B.health = 1e6;
  place(A, B);
  sim.seat(sim.player, A, 0);
  A.vel.x = Math.sin(A.heading) * va;
  A.vel.z = Math.cos(A.heading) * va;
  B.vel.x = Math.sin(B.heading) * vb;
  B.vel.z = Math.cos(B.heading) * vb;
  if (vb) sim.seat(sim.spawnCharacter('civilian', B.pos.x, B.pos.z), B, 0);
  let blows = 0;
  sim.events.on('impact', () => blows++);
  let first = -1;
  const r: Hit = { lost: 0, given: 0, spinA: 0, spinB: 0, turnA: 0, turnB: 0, slideB: 0, slideA: 0, blows: 0, stay: 0 };
  let at = { ax: 0, az: 0, bx: 0, bz: 0 };
  let was = va;
  for (let i = 0; i < 300; i++) {
    const ha = A.heading;
    const hb = B.heading;
    const bz = B.vel.z;
    was = A.vel.z;
    const bvz = bz;
    sim.update(DT, { ...neutralInput(), throttle: first < 0 ? 0.3 : 0 });
    if (first < 0 && (Math.abs(A.vel.z - was) > 0.8 || Math.abs(B.angVel) > 0.3)) {
      first = i;
      r.lost = was;
      at = { ax: A.pos.x, az: A.pos.z, bx: B.pos.x, bz: B.pos.z };
    }
    if (first < 0) continue;
    if (i === first + 3) {
      r.given = B.vel.z - (vb ? Math.cos(B.heading) * vb : 0);
      r.stay = A.vel.z;
    }
    r.turnA += wrapAngle(A.heading - ha);
    r.turnB += wrapAngle(B.heading - hb);
    r.spinA = Math.max(r.spinA, Math.abs(A.angVel));
    r.spinB = Math.max(r.spinB, Math.abs(B.angVel));
    void bvz;
  }
  r.blows = blows;
  r.slideA = Math.hypot(A.pos.x - at.ax, A.pos.z - at.az);
  r.slideB = Math.hypot(B.pos.x - at.bx, B.pos.z - at.bz);
  return r;
}
const hitRow = (name: string, h: Hit): string[] => [name, d1(h.lost), d1(h.stay), d1(h.given), deg(h.spinA), deg(h.spinB), deg(h.turnA), deg(h.turnB), d1(h.slideA), d1(h.slideB), String(h.blows)];
const HIT_HEAD = ['hit', 'A before (m/s)', 'A after', 'B gained', 'A spin °/s', 'B spin °/s', 'A turned °', 'B turned °', 'A went on (m)', 'B went (m)', 'blows'];
const ahead = (off: number, turn = 0) => (A: Vehicle, B: Vehicle) => {
  B.pos.z = A.halfL + B.halfL + 2;
  B.pos.x = off;
  B.heading = turn;
};
const rows: string[][] = [];
for (const v of [8, 15, 25]) rows.push(hitRow(`sedan into a parked sedan's tail, ${v} m/s`, hit('sedan', 'sedan', v, ahead(0))));
for (const v of [8, 15, 25]) rows.push(hitRow(`the same, half a car aside, ${v} m/s`, hit('sedan', 'sedan', v, ahead(0.95))));
for (const v of [10, 20]) rows.push(hitRow(`head-on with a sedan, both ${v} m/s`, hit('sedan', 'sedan', v, (A, B) => ((B.pos.z = A.halfL + B.halfL + 14), (B.heading = Math.PI)), v)));
for (const v of [10, 20]) rows.push(hitRow(`head-on, half a car aside, both ${v} m/s`, hit('sedan', 'sedan', v, (A, B) => ((B.pos.z = A.halfL + B.halfL + 14), (B.pos.x = 0.95), (B.heading = Math.PI)), v)));
const side = (along: number) => (A: Vehicle, B: Vehicle) => {
  B.heading = Math.PI / 2;
  B.pos.z = A.halfL + B.halfW + 2;
  B.pos.x = -along;
};
for (const v of [8, 15, 25]) rows.push(hitRow(`into the middle of a parked sedan's side, ${v} m/s`, hit('sedan', 'sedan', v, side(0))));
for (const v of [8, 15, 25]) rows.push(hitRow(`into its rear wheel, ${v} m/s`, hit('sedan', 'sedan', v, side(-1.5))));
rows.push(hitRow('clipping a corner (0.3 m), 20 m/s', hit('sedan', 'sedan', 20, ahead(1.6))));
rows.push(hitRow('a PIT: 20 m/s into the rear quarter of one at 18 m/s', hit('sedan', 'sedan', 20, (A, B) => ((B.pos.x = 2), (B.pos.z = 3.6), (A.heading = 0.2)), 18)));
rows.push(hitRow('bus into a parked compact\'s side, 15 m/s', hit('bus', 'compact', 15, side(0.8))));
rows.push(hitRow('compact into a parked bus\'s side, 15 m/s', hit('compact', 'bus', 15, side(2))));
rows.push(hitRow('pickup into a parked sedan\'s side, 15 m/s', hit('pickup', 'sedan', 15, side(1))));
table('Hits (A is the player\'s; the other stands on its brakes unless it is driven)', HIT_HEAD, rows);

// A long wall along x = 2, met at an angle.
const wallRows: string[][] = [];
for (const [angle, v] of [[10, 20], [20, 20], [35, 20], [60, 15], [90, 15]] as const) {
  const box = world.grid.addBox(4, -200, 6, 400, 0, 6, 'building');
  (world.grid as unknown as Record<string, unknown>).query = (x0: number, _z0: number, x1: number, _z1: number, fn: (c: typeof box) => void) => void (x1 > 4 && x0 < 6 && fn(box));
  const sim = new Sim({ world, ambient: false, police: false });
  const a = sim.spawnVehicle('sedan', -1, 0, angle / DEG);
  a.health = 1e6;
  sim.seat(sim.player, a, 0);
  a.vel.x = Math.sin(a.heading) * v;
  a.vel.z = Math.cos(a.heading) * v;
  let scrape = 0;
  let blows = 0;
  let spin = 0;
  sim.events.on('scrape', () => scrape++);
  sim.events.on('impact', () => blows++);
  for (let i = 0; i < 120; i++) {
    sim.update(DT, { ...neutralInput(), throttle: 0.3 });
    spin = Math.max(spin, Math.abs(a.angVel));
  }
  wallRows.push([`${angle}° at ${v} m/s`, d1(a.speed), deg(spin), deg(wrapAngle(a.heading)), String(blows), String(scrape), d1(4 - a.pos.x)]);
  (world.grid as unknown as Record<string, unknown>).query = () => {};
}
table('A sedan against a long wall, throttle 0.3, after 2 s', ['angle', 'speed (m/s)', 'peak spin °/s', 'heading off the wall °', 'blows', 'scrape bursts', 'm from the wall'], wallRows);

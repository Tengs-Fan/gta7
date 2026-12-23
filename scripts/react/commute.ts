// The first job's drive, headless and over many seeds: the scripted driver of scripts/playtests/motion.mjs, careful as in
// firstjob.mjs, takes a car from the safehouse to Lou's garage. How long it takes, what the car goes through, and
// where the time goes: stood behind whom, how often it got wedged.
//
//   npx tsx scripts/react/commute.ts [--seeds 1,2,3] [--off panic,crowd]

// @ts-ignore: a plain module of the playtests
import { install } from '../playtests/motion.mjs';
import { neutralInput } from '../../src/sim/input';
import { arg, DT, f1, footCam, gameSim, mean, median, nums } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6,7,8'));
const off = arg('off', '').split(',').filter(Boolean);
const LIMIT = 400;
const all: { t: number; health: number; ok: boolean }[] = [];
for (const seed of seeds) {
  const sim = gameSim(seed, 17);
  for (const k of off) if (k in sim.streetCrime) (sim.streetCrime as unknown as Record<string, boolean>)[k] = false;
  sim.populate();
  sim.missions.start('wheels');
  for (let t = 0; t < 40 && sim.missions.objective !== 'Steal a car'; t += DT) sim.update(DT, footCam(sim, 0, {}, neutralInput()));
  const to = sim.world.layout.pois.find((q) => q.id === 'lou')!;
  const p = sim.player;
  const { lane } = sim.roads.nearestLane(p.pos.x, p.pos.z);
  const v = sim.spawnVehicle('sports', lane.sx + lane.dx * lane.length * 0.4, lane.sz + lane.dz * lane.length * 0.4, lane.heading);
  sim.seat(p, v, 0);
  v.usedByPlayer = true;
  // The page the driver expects: its keys are kept here, its timer is stepped below.
  const held = new Set<string>();
  let tick = () => {};
  const g = globalThis as Record<string, unknown>;
  g.window = { dispatchEvent: (e: { type: string; code: string }) => void (e.type === 'keydown' ? held.add(e.code) : held.delete(e.code)) };
  g.KeyboardEvent = class { code: string; constructor(public type: string, o: { code: string }) { this.code = o.code; } };
  const timer = g.setInterval;
  g.setInterval = (f: () => void) => { tick = f; return 0; };
  install({ sim });
  g.setInterval = timer;
  const a = (g.window as { __auto: Record<string, any> }).__auto;
  a.sample = () => 0;
  a.sign = -1;
  a.people = true;
  a.cruise = 16;
  a.corner = 7;
  a.plan([sim.roads.nearestNode(to.x, to.z).id]);
  a.on = true;
  const why = { person: 0, traffic: 0, bus: 0, parked: 0, other: 0 };
  const blows: string[] = [];
  let last = v.health;
  let t = 0;
  let acc = 0;
  let calls = 0;
  sim.events.on('pedDodge', () => calls++);
  for (; t < LIMIT && p.vehicle === v && v.drivable && a.at < a.path.length - 3; t += DT) {
    acc += DT;
    if (acc >= 0.033) { acc -= 0.033; tick(); }
    const on = (c: string) => (held.has(c) ? 1 : 0);
    const steer = on('KeyD') - on('KeyA');
    const yaw = v.heading;
    sim.update(DT, { ...neutralInput(), cameraYaw: yaw, aimOrigin: { x: v.pos.x - Math.sin(yaw) * 6, y: v.pos.y + 2.5, z: v.pos.z - Math.cos(yaw) * 6 }, aimDir: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, throttle: on('KeyW'), brake: on('KeyS'), steer, steerDigital: steer !== 0 });
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const near = sim.vehicles.filter((o) => o !== v && !o.removed).map((o) => ({ o, d: Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) })).sort((x, y) => x.d - y.d);
    if (last - v.health > 15) {
      const n = near[0];
      const with_ = n && n.d < 8 ? `${n.o.spec.id ?? ''}/${n.o.owner}${n.o.driver ? '' : '/empty'} ${((n.o.pos.x - v.pos.x) * fx + (n.o.pos.z - v.pos.z) * fz) > 0 ? 'ahead' : 'behind'}` : `a thing (${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}${a.rounding ? ' rounding' : ''})`;
      blows.push(`${t.toFixed(0)}s -${(last - v.health).toFixed(0)} ${with_} at ${(v.speed * 3.6).toFixed(0)}`);
    }
    last = v.health;
    if (Math.hypot(v.vel.x, v.vel.z) < 1.2) {
      const block = near.find(({ o, d }) => { const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z; return d < 12 && dx * fx + dz * fz > 0 && Math.abs(dx * fz - dz * fx) < 2.4; })?.o;
      why[a.waiting ? 'person' : block ? (block.spec.id === 'bus' ? 'bus' : block.driver ? 'traffic' : 'parked') : 'other'] += DT;
    }
  }
  const ok = a.at >= a.path.length - 3;
  all.push({ t, health: Math.max(0, v.health), ok });
  console.log(`seed ${String(seed).padStart(2)} ${ok ? 'there' : 'NOT there'} ${t.toFixed(0)} s, car ${Math.max(0, v.health).toFixed(0)}, wedged ${a.jams ?? 0}, dodged ${calls}, stars ${sim.wanted.level} | stood: ${Object.entries(why).map(([k, x]) => `${k} ${x.toFixed(0)}`).join(', ')} | ${blows.slice(0, 7).join('; ')}`);
}
const there = all.filter((x) => x.ok);
console.log(`${there.length} of ${all.length} there; ${f1(median(there.map((x) => x.t)))} s median, ${f1(mean(there.map((x) => x.t)))} mean; car ${f1(median(all.map((x) => x.health)))} median, ${f1(mean(all.map((x) => x.health)))} mean`);

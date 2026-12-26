// Opt-in CPU trip. Run all three approaches at 30 and 60 Hz with
// node --import tsx scripts/playtests/fourOClock.ts
// Add --traffic for the full street simulation, or narrow a run with --approach slipped --fps 30.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { clamp, clamp01, dist2, wrapAngle, type V2, type V3 } from '../../src/core/math';
import type { Vehicle } from '../../src/sim/entities';
import { neutralInput, type PlayerInput } from '../../src/sim/input';
import { DROP, FOUR_OCLOCK, LAYBY, rescueOf, VAN } from '../../src/sim/missions/fourOClock';
import { chasing } from '../../src/sim/missions/lou';
import { LAMP_CIRCLE } from '../../src/sim/missions/patrol';
import { Sim } from '../../src/sim/sim';
import { gpsRoute } from '../../src/ui/mapRender';
import { LANE_W } from '../../src/world/constants';
import { NOODLES } from '../../src/world/country/lanternLane';
import { CUTOFF } from '../../src/world/country/passWatch';
import { lineCum, lineLength, nearestOnLine, offsetLine, pointsOn } from '../../src/world/outline';

const { values } = parseArgs({ options: {
  traffic: { type: 'boolean', default: false },
  approach: { type: 'string' },
  fps: { type: 'string' },
} });
const plans = ['dark', 'slipped', 'alert'] as const;
const rates = values.fps ? [Number(values.fps)] : [30, 60];
assert(rates.every(f => Number.isInteger(f) && f >= 10), 'Sim steps cannot exceed 0.1 s. Use --fps 10 or higher.');
assert(!values.approach || plans.some(p => p === values.approach), 'Choose --approach dark, slipped or alert.');

// Look a little way into the turn. Match a leading car's speed and leave stopping
// room. Yield to a crossing car or pedestrian if our paths are about to meet.
function trafficSpeed(sim: Sim, car: Vehicle, heading: number, speed: number): number {
  const fx = Math.sin(heading), fz = Math.cos(heading);
  function yieldTo(other: { pos: V3; vel: V2 }, halfL: number, halfW: number) {
    const x = other.pos.x - car.pos.x, z = other.pos.z - car.pos.z;
    const ahead = x * fx + z * fz, side = z * fx - x * fz;
    if (ahead < 0 || ahead > 80 || Math.abs(other.pos.y - car.pos.y) >= 2.5) return;
    const along = other.vel.x * fx + other.vel.z * fz, across = other.vel.z * fx - other.vel.x * fz;
    // A turning vehicle can clear our lane by the time our centres align
    // but still clip a bumper. Yield if our paths overlap in between.
    const gap = ahead - car.halfL - halfL, closing = Math.max(2, car.speed - along);
    const first = side + across * clamp(gap / closing, 0, 1.7);
    const last = side + across * clamp(ahead / closing, 0, 1.7);
    const clearance = car.halfW + halfW + 0.35;
    if (Math.min(first, last) > clearance || Math.max(first, last) < -clearance) return;
    const room = gap - 2.5, lead = Math.max(0, along);
    speed = Math.min(speed, Math.sqrt(Math.max(0, lead * lead + 13 * room)), Math.max(0, lead + (room - car.speed * 0.55) * 1.5));
  }
  for (const v of sim.vehicles) if (v !== car && !v.removed) yieldTo(v, v.halfL, v.halfW);
  for (const c of sim.characters) if (!c.vehicle && c.alive && !c.removed) yieldTo(c, c.radius, c.radius);
  return speed;
}

function trip(plan: typeof plans[number], fps: number) {
  const traffic = values.traffic;
  const sim = new Sim({ ambient: traffic, serviceVehicles: traffic, streetCrime: traffic, police: true, startHour: 17.3 });
  const player = sim.player;
  const distance = (p: V2) => dist2(p.x, p.z, sim.playerPos().x, sim.playerPos().z);
  const where = () => `${plan} ${fps} Hz at (${sim.playerPos().x.toFixed(1)}, ${sim.playerPos().z.toFixed(1)}) after ${sim.time.toFixed(1)} s`;
  const tick = (keys: Partial<PlayerInput> = {}) => sim.update(1 / fps, Object.assign(neutralInput(), keys));
  function wait(seconds: number, until = () => false) {
    for (let i = 0; i < Math.round(seconds * fps) && !until(); i++) tick();
  }

  // Walk the short GPS line with the radar's one-second replans or choose a spot outside the beam by eye.
  function walk(goal: V2, gps = false, reach = 0.45) {
    let path = [goal];
    const limit = sim.time + distance(goal) / 2.8 + 5;
    for (let f = 0; distance(goal) > reach; f++) {
      if (sim.time > limit || player.state !== 'normal') throw Error(`Blocked on foot, ${where()}`);
      if (gps && f % fps === 0) {
        const route = gpsRoute(sim, goal.x, goal.z, 0, true);
        assert(route.length > 1 && lineLength(route.flatMap(p => [p.x, p.z])) <= distance(goal) + 8, `Walking detour, ${where()}`);
        path = route.slice(1);
      }
      if (path.length > 1 && distance(path[0]) < 0.45) path.shift();
      const next = path[0];
      tick({ moveZ: 1, sprint: distance(next) > 1.8, cameraYaw: Math.atan2(next.x - player.pos.x, next.z - player.pos.z) });
    }
    wait(0.24);
  }

  function drive(goal: V2, escaping = () => false) {
    const car = player.vehicle;
    assert(car && car.driver === player, `Failed to board, ${where()}`);
    const route = gpsRoute(sim, goal.x, goal.z, 0, true);
    assert(route.length >= 2, `Missing road route, ${where()}`);
    // Keep right of the GPS centreline, pulling in to the actual pin at the end.
    const line = offsetLine(Float64Array.from(route.flatMap(p => [p.x, p.z])), LANE_W / 2);
    line.set([goal.x, goal.z], line.length - 2);
    const sample = pointsOn(line), cum = lineCum(line), total = cum.at(-1)!;
    const bends = Array.from(cum.slice(1, -1), at => {
      const a = sample(at - 9), b = sample(at), c = sample(at + 9);
      const angle = Math.abs(wrapAngle(Math.atan2(b.x - a.x, b.z - a.z) - Math.atan2(c.x - b.x, c.z - b.z)));
      return { at, speed: Math.max(5, Math.sqrt(28 / angle)) };
    });
    const start = sim.time;
    while (distance(goal) >= 3.5 || car.speed >= 0.95) {
      const { s, d } = nearestOnLine(line, car.pos.x, car.pos.z);
      if (!car.drivable || car.driver !== player || !sim.missions.active || d > 20 || sim.time - start > total / 6 + 35) {
        throw Error(`Drive failed, ${where()} • ${sim.missions.active?.objectiveText}`);
      }
      const next = sample(Math.min(total, s + Math.max(6, car.speed * 0.62)));
      const turn = wrapAngle(Math.atan2(next.x - car.pos.x, next.z - car.pos.z) - car.heading);
      // Brake at 5 m/s² for upcoming corners and the stop. Open up on straights while tailed.
      const limit = escaping() ? 30 : sim.roads.nearestLane(car.pos.x, car.pos.z, car.heading).lane.speedLimit;
      let speed = Math.min(limit, Math.sqrt(10 * Math.max(0, Math.max(distance(goal), total - s) - 2.3)));
      for (const bend of bends) if (bend.at >= s - 6 && bend.at < s + 110) {
        speed = Math.min(speed, Math.sqrt(bend.speed ** 2 + 10 * Math.max(0, bend.at - s - 7)));
      }
      if (Math.abs(turn) > 0.6) speed = Math.min(speed, 5);
      if (traffic) speed = trafficSpeed(sim, car, car.heading + turn * 0.8, speed);
      const delta = speed - car.forwardSpeed;
      tick({ throttle: clamp01(delta * 1.5), brake: clamp01(-delta * 0.75), steer: clamp(-turn * 2.3, -1, 1), cameraYaw: car.heading });
    }
    return Math.round(sim.time - start);
  }

  // Only setup moves the player. From the photograph onward use ordinary controls, including both doors and the switch.
  const photo = FOUR_OCLOCK.at!(sim.world);
  Object.assign(player.pos, { x: photo.x, y: sim.world.groundHeight(photo.x, photo.z), z: photo.z });
  sim.spawnVehicle('sedan', 189, -165, -Math.PI / 2 - 0.23);
  sim.populate();
  wait(0.5);
  tick({ interact: true });
  wait(18);
  const mission = sim.missions.active;
  assert(mission?.def.id === FOUR_OCLOCK.id, `Jo did not offer the rescue, ${where()}`);
  walk({ x: 188.4, z: -163.4 });
  tick({ enterExit: true });
  wait(1.2);
  const outbound = drive(LAYBY);
  tick({ enterExit: true });
  wait(1.4);
  const rescue = rescueOf(mission);
  assert(rescue?.state === 'sweeping' && mission.lamp, `No light at the pass, ${where()}`);

  if (plan === 'dark') {
    walk(CUTOFF, true);
    tick({ interact: true });
    wait(0.2);
    assert.equal(mission.lamp, null, 'Power switch did not extinguish the light');
    walk(VAN, true, 1.75);
  } else {
    if (plan === 'slipped') {
      walk({ x: VAN.x + 57, z: VAN.z - 9 });
      walk({ x: VAN.x + 3.35, z: VAN.z - 9.5 });
      // Watch from the north bank. Cross behind the spot as it sweeps east off the van.
      wait(15, () => {
        const spot = mission.lamp;
        return !!spot && spot.atX > VAN.x && spot.atX < VAN.x + LAMP_CIRCLE && spot.atZ > VAN.z + 3;
      });
      walk({ x: VAN.x + 3.35, z: VAN.z + 1.65 });
    } else {
      walk({ x: VAN.x + 22, z: VAN.z + 3.3 });
      walk({ x: VAN.x + 3, z: VAN.z + 1.7 });
      wait(15, () => rescue.state === 'alert');
    }
    walk({ x: VAN.x + 1, z: VAN.z + 1.69 });
  }
  tick({ enterExit: true });
  wait(1);
  assert(rescue.van.driver === player && rescue.van.occupants().some(c => c.contact === 'kit'), `Kit not aboard, ${where()}`);
  const tail = rescue.lookout, crew = tail?.driver ?? null;
  const pursued = () => tail?.ai?.policy === 'chase' && chasing(tail, crew);
  assert.equal(pursued(), plan === 'alert', `Unexpected chase state, ${where()}`);

  const payouts: number[] = [];
  let health = 0;
  // Check the actual payment before the outro dismisses the vehicles. The trip can earn other money.
  sim.events.on('money', ({ amount }) => {
    if (mission.settled && sim.missions.active === mission) {
      if (plan === 'alert') assert(!chasing(tail, crew), `Paid while still tailed, ${where()}`);
      assert.equal(sim.wanted.level, 0, 'Paid with a wanted level');
      payouts.push(amount);
      health = rescue.van.condition;
    }
  });
  const home = drive(DROP, pursued);
  wait(15);
  assert.equal(rescue.state, plan, `Wrong approach, ${where()}`);
  assert(!pursued() && !sim.wanted.level, `Still being followed, ${where()}`);
  assert(sim.progress.hasDone(FOUR_OCLOCK.id) && !sim.missions.active, `Mission unfinished, ${where()}`);
  assert.deepEqual(payouts, [1200 + (plan === 'alert' ? 0 : 500) + (health >= 0.8 ? 300 : 0)]);
  tick({ enterExit: true });
  wait(1.4);
  walk(NOODLES.customer, true);
  assert(player.state === 'normal' && distance(NOODLES.customer) < 1, `Market aisle obstructed, ${where()}`);
  console.log(`${plan} ${fps} Hz • ${traffic ? 'traffic' : 'quiet'} • drives ${outbound}s + ${home}s • van ${Math.round(health * 100)}% • $${payouts[0]} • reached Night Tide`);
}

for (const fps of rates) for (const plan of plans) {
  if (!values.approach || plan === values.approach) trip(plan, fps);
}

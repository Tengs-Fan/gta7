// A chase as the player has it: a getaway bot at 60 or 120 km/h through the city's streets or round its outer
// avenues, at one to five stars. How many police cars are with him, where they came from, and how long it takes
// someone who drives well (turns off every few junctions) to lose each level.
//
//   npx tsx scripts/react/chase.ts [--mode near|lose] [--seeds 1,2,...] [--levels 1,2,3,4,5] [--off] [--near x,z,r]

import type { Vehicle } from '../../src/sim/entities';
import type { Lane, Turn } from '../../src/world/roads';
import { fleeBot, liveUnits } from '../../tests/unit/r2_police_helpers';
import { placeInCar } from '../../tests/unit/helpers';
import { arg, DT, f1, f2, gameSim, mean, median, nums, startNear, stayNear } from './common';

const mode = arg('mode', 'near');
const seeds = nums(arg('seeds', '1,2,3,4,5,6'));
const levels = nums(arg('levels', '1,2,3,4,5'));
const off = process.argv.includes('--off');
const SECONDS = Number(arg('seconds', '60'));

interface Run { near: number; tail: number; beside: number; ahead: number; two: number; view: number; viewAll: number; hp: Record<string, number>; dead: number; bust: number; wedged: boolean; rose: boolean; lost: number; popIn: number; wrecks: number; blocks: number; caught: number }

function run(level: number, seed: number, kmh: number, road: 'city' | 'ring', turny: boolean, untilLost: boolean, seconds: number, mortal = false, arrests = false): Run {
  const sim = gameSim(seed);
  if (off) Object.assign(sim.streetCrime, { pursuit: false });
  sim.cheats.godMode = true;
  sim.missions.noBust = !arrests;
  const L = sim.world.layout;
  const edge = (l: Lane) => (l.line.vertical ? l.line.pos === L.vLines[0]!.pos || l.line.pos === L.vLines[L.vLines.length - 1]!.pos : l.line.pos === L.hLines[0]!.pos || l.line.pos === L.hLines[L.hLines.length - 1]!.pos);
  const lanes = sim.roads.gridLanes.filter((l) => edge(l) && l.length > 60);
  const lane = road === 'ring' ? lanes[(seed * 7919) % lanes.length]! : startNear(sim, seed);
  const car = sim.spawnVehicle('sports', lane.sx + lane.dx * 10, lane.sz + lane.dz * 10, lane.heading);
  placeInCar(sim, car);
  sim.populate();
  car.vel.x = lane.dx * 14;
  car.vel.z = lane.dz * 14;
  const bot = fleeBot(sim, car, kmh / 3.6);
  const priv = bot.ai as unknown as { chooseTurn(l: Lane): Turn | null };
  const plain = priv.chooseTurn;
  let n = seed;
  if (road === 'ring') priv.chooseTurn = (l) => l.turns.find((t) => edge(t.to) && t.kind === 'straight') ?? l.turns.find((t) => edge(t.to)) ?? plain(l);
  else if (turny)
    priv.chooseTurn = (l) => {
      n++;
      const turns = l.turns.filter((t) => t.to.line.index >= 0);
      // Off to one side at every second junction, now left, now right.
      if (n % 2 === 0) {
        const t = turns.find((u) => u.kind === (n % 4 === 0 ? 'left' : 'right')) ?? turns.find((u) => u.kind !== 'straight');
        if (t) return t;
      }
      return plain(l);
    };
  if (road !== 'ring') stayNear(bot, seed);
  bot.ai.resetPath();
  if (level > 0) sim.wanted.setLevel(level);
  const seen = new Set<Vehicle>(sim.vehicles);
  const r: Run = { near: 0, tail: 0, beside: 0, ahead: 0, two: 0, view: 0, viewAll: 0, hp: {}, dead: -1, bust: -1, wedged: false, rose: false, lost: -1, popIn: 0, wrecks: 0, blocks: 0, caught: 0 };
  sim.events.on('roadblock', () => void r.blocks++);
  sim.events.on('vehicleDestroyed', (e) => {
    if (e.vehicle.spec.police) r.wrecks++;
  });
  // What wears the player's car (and him) down, with god mode off.
  if (mortal) {
    sim.cheats.godMode = false;
    let hitBy: Vehicle | null = null;
    let shoved = -9;
    const blow = sim.onVehicleImpact.bind(sim);
    sim.onVehicleImpact = (v, other, ...rest) => {
      hitBy = other;
      if (v === car && other?.spec.police) shoved = sim.time;
      blow(v, other, ...rest);
    };
    const hurt = sim.combat.damageVehicle.bind(sim.combat);
    sim.combat.damageVehicle = (v, amount, attacker, kind) => {
      const was = v.health;
      // The bot drives into walls by itself (about 9 hit points a second with no police at all): not theirs to answer for.
      if (v === car && kind === 'impact' && !(hitBy?.spec.police || sim.time - shoved < 1.5)) return;
      hurt(v, amount, attacker, kind);
      const from = kind === 'impact' ? (hitBy ? (hitBy.spec.police ? '-police' : '-traffic') : sim.time - shoved < 1.5 ? '-wall-shoved' : '-wall-alone') : attacker ? (attacker.vehicle ? '-car' : '-foot') : '-heli';
      if (v === car) r.hp[kind + from] = (r.hp[kind + from] ?? 0) + Math.max(0, was - v.health);
    };
    sim.events.on('damage', (e) => {
      if (e.victim.isPlayer) r.hp[`him-${e.kind}`] = (r.hp[`him-${e.kind}`] ?? 0) + e.healthLoss + e.armourLoss;
    });
  }
  let busted = false;
  let spot = { x: 0, z: 0, t: 0 };
  sim.events.on('busted', () => void (busted = true));
  let stood = 0;
  let loose = 0;
  let lock = 1;
  let samples = 0;
  let wanted = 0;
  for (let i = 0, t = 0; t < seconds; i++, t = i * DT) {
    if (mortal && (car.destroyed || car.burning || !sim.player.alive)) {
      r.dead = t;
      break;
    }
    // The bot, not the police: 40 s within 8 m of one spot, however it shoves.
    if (Math.hypot(car.pos.x - spot.x, car.pos.z - spot.z) > 8) spot = { x: car.pos.x, z: car.pos.z, t };
    else if (arrests && t - spot.t > 40) {
      r.wedged = true;
      break;
    }
    if (busted) {
      r.bust = t;
      break;
    }
    if (level > 0 && sim.wanted.level === 0) {
      if (r.lost < 0) r.lost = t;
      if (untilLost) break;
    }
    if (!untilLost && i % 60 === 0 && sim.wanted.level > level) sim.wanted.setLevel(level);
    // Hemmed in, a player does not wait: back with the wheels turned, then forwards on the other lock, whatever is there.
    if (sim.wanted.level > level) r.rose = true;
    let cmd = bot(DT);
    stood = car.speed < 2 ? stood + DT : 0;
    if (stood > 1.2 && loose <= 0) {
      loose = 2.8;
      lock = -lock;
      stood = 0;
    }
    if (loose > 0) {
      loose -= DT;
      const back = loose > 1.5;
      cmd = { ...cmd, throttle: back ? 0 : 1, brake: back ? 1 : 0, steer: back ? lock : -lock, handbrake: false };
      if (loose <= 0) bot.ai.resetPath();
    }
    sim.update(DT, cmd);
    for (const v of sim.vehicles) {
      if (seen.has(v)) continue;
      seen.add(v);
      const d = Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z);
      if (v.spec.police && v.driver && d < 180 && sim.isVisible(v.pos.x, 1, v.pos.z)) r.popIn++;
    }
    if (process.argv.includes('--units') && i % 60 === 0 && t < 60) {
      const w = liveUnits(sim).filter((v) => v.driver).map((v) => `#${v.id}:${sim.police.tactics?.roleOf(v) ?? '-'} ${Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z).toFixed(0)}m a${((v.pos.x - car.pos.x) * Math.sin(car.heading) + (v.pos.z - car.pos.z) * Math.cos(car.heading)).toFixed(0)} ${v.speed.toFixed(0)}/${v.ai?.maxSpeed.toFixed(0)} ${v.ai?.manoeuvre?.kind ?? ''}${(v.ai as any)?.direct ? 'D' : 'L'} ${v.ai?.limiter}${v.stuckTime > 2 ? ` stuck ${v.stuckTime.toFixed(0)}` : ''}`);
      console.log(`  ${t.toFixed(0)} s at ${car.speed.toFixed(0)} m/s ${sim.wanted.searching ? 'SEARCH ' : ''}| ${w.join(' | ')}`);
    }
    if (i % 15 === 0 && sim.wanted.level > 0) {
      wanted++;
      // In the picture: within 35 degrees of where the camera looks, 90 m, nothing in between.
      const cam = sim.cam;
      const look = sim.camDir;
      const ll = Math.hypot(look.x, look.z) || 1;
      const seen = liveUnits(sim).some((v) => {
        const dx = v.pos.x - cam.x;
        const dz = v.pos.z - cam.z;
        const d = Math.hypot(dx, dz);
        return d < 90 && d > 2 && (dx * look.x + dz * look.z) / (d * ll) > Math.cos((35 * Math.PI) / 180) && sim.world.lineOfSight(cam.x, cam.y, cam.z, v.pos.x, v.pos.y + 1, v.pos.z);
      });
      if (seen) r.viewAll++;
      // Boxed in or crashed: counted as that, not as a chase.
      if (car.speed < 3) {
        r.caught++;
        if (process.argv.includes('--trace') && i % 60 === 0) {
          const b = (bot.ai as unknown as { blocker: { pos: { x: number; z: number }; kind?: string; owner?: string } | null; limiter: string });
          console.log(`  ${t.toFixed(0)} s stands at ${car.pos.x.toFixed(0)},${car.pos.z.toFixed(0)} ${b.limiter} ${b.blocker ? `${b.blocker.kind} ${b.blocker.owner}` : '-'} throttle ${car.controls.throttle.toFixed(2)} brake ${car.controls.brake.toFixed(2)} flat ${car.flat.filter(Boolean).length} health ${car.health.toFixed(0)}`);
        }
        continue;
      }
      samples++;
      if (seen) r.view++;
      const s = Math.max(car.speed, 1);
      const fx = car.speed > 3 ? car.vel.x / s : Math.sin(car.heading);
      const fz = car.speed > 3 ? car.vel.z / s : Math.cos(car.heading);
      let k = 0;
      let tail = false;
      let beside = false;
      let ahead = false;
      for (const v of liveUnits(sim)) {
        const dx = v.pos.x - car.pos.x;
        const dz = v.pos.z - car.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 80) continue;
        k++;
        const a = dx * fx + dz * fz;
        if (d < 45 && a < -4) tail = true;
        if (d < 14 && Math.abs(a) < 6) beside = true;
        if (a > 6 && v.speed > 2) ahead = true;
      }
      r.near += k;
      if (tail) r.tail++;
      if (beside) r.beside++;
      if (ahead) r.ahead++;
      if (k >= 2) r.two++;
    }
  }
  for (const k of ['near', 'tail', 'beside', 'ahead', 'two', 'view'] as const) r[k] /= Math.max(1, samples);
  r.viewAll /= Math.max(1, wanted);
  r.caught /= Math.max(1, wanted);
  return r;
}

if (mode === 'near') {
  console.log('stars road km/h | cars within 80 m | IN VIEW | on the tail  alongside  ahead  two or more | stars lost  pop-ins  police wrecks  road blocks  standing');
  for (const level of levels)
    for (const road of ['city', 'ring'] as const)
      for (const kmh of [60, 120]) {
        const rs = seeds.map((s) => run(level, s, kmh, road, false, false, SECONDS));
        const m = (k: keyof Run) => mean(rs.map((r) => r[k]));
        const pc = (k: keyof Run) => `${(m(k) * 100).toFixed(0)}%`.padStart(5);
        console.log(`${level}     ${road} ${String(kmh).padStart(4)} | ${f2(m('near')).padStart(6)}            | ${pc('view')}   | ${pc('tail')}       ${pc('beside')}      ${pc('ahead')}   ${pc('two')}      | ${rs.filter((r) => r.lost >= 0).length}/${rs.length}         ${f1(m('popIn'))}      ${f1(m('wrecks'))}            ${f1(m('blocks'))}          ${pc('caught')}`);
      }
} else if (mode === 'survive') {
  console.log('stars km/h | car burning or him dead after (median, quarters) | lost the stars first | what did it (car: hit points of 800, him: of 100), mean');
  for (const level of levels)
    for (const kmh of [80, 120]) {
      const rs = seeds.map((s) => run(level, s, kmh, 'city', true, true, 240, true));
      const t = rs.map((r) => (r.dead < 0 ? Infinity : r.dead)).sort((a, b) => a - b);
      const q = (p: number) => t[Math.min(t.length - 1, Math.floor(p * t.length))]!;
      const kinds = [...new Set(rs.flatMap((r) => Object.keys(r.hp)))].sort();
      console.log(`${level}     ${String(kmh).padStart(4)} | ${f1(median(t))} s (${f1(q(0.25))} to ${f1(q(0.75))}) | ${rs.filter((r) => r.lost >= 0).length}/${rs.length} after ${f1(median(rs.filter((r) => r.lost >= 0).map((r) => r.lost)))} s | ${kinds.map((k) => `${k} ${mean(rs.map((r) => r.hp[k] ?? 0)).toFixed(0)}`).join(', ')}`);
    }
} else {
  console.log('stars km/h | shaken off: how many, median time (quarters) | arrested: how many, median time | neither in 240 s | bot wedged (left out) | time standing');
  for (const level of levels)
    for (const kmh of [80, 120]) {
      const rs = seeds.map((s) => run(level, s, kmh, 'city', true, true, 240, false, true));
      const ok = rs.filter((r) => !r.wedged && !r.rose);
      console.log(`   (left out besides: ${rs.filter((r) => r.rose).length} in which he ran police down and the stars rose; of those ${rs.filter((r) => r.rose && r.lost >= 0).length} shaken off)`);
      if (process.argv.includes('--each')) rs.forEach((r, i) => console.log(`   seed ${seeds[i]}: ${r.lost >= 0 ? `off after ${r.lost.toFixed(0)}` : r.bust >= 0 ? `arrested ${r.bust.toFixed(0)}` : r.wedged ? 'bot wedged' : 'neither'}, standing ${(r.caught * 100).toFixed(0)}%`));
      const t = ok.filter((r) => r.lost >= 0).map((r) => r.lost).sort((a, b) => a - b);
      const b = ok.filter((r) => r.bust >= 0).map((r) => r.bust);
      const q = (p: number) => t[Math.min(t.length - 1, Math.floor(p * t.length))]!;
      console.log(`${level}     ${String(kmh).padStart(4)} | ${t.length}/${ok.length}, ${f1(median(t))} s (${f1(q(0.25))} to ${f1(q(0.75))}) | ${b.length}/${ok.length}, ${f1(median(b))} s | ${ok.length - t.length - b.length} | ${rs.length - ok.length} | ${(mean(ok.map((r) => r.caught)) * 100).toFixed(0)}%`);
    }
}

// Who keeps a getaway in sight: per second of a turny chase, whether they search, which police could see him and what
// sent for them. Follows `chase.ts --mode lose`.
import { fleeBot, liveUnits, shoving, startLane } from '../../tests/unit/r2_police_helpers';
import { placeInCar } from '../../tests/unit/helpers';
import type { Lane, Turn } from '../../src/world/roads';
import { arg, DT, gameSim, nums } from './common';

const level = Number(arg('level', '3'));
const kmh = Number(arg('kmh', '120'));
for (const seed of nums(arg('seeds', '1,2,3'))) {
  const sim = gameSim(seed);
  sim.cheats.godMode = true;
  const lane = startLane(sim, seed);
  const car = sim.spawnVehicle('sports', lane.sx + lane.dx * 10, lane.sz + lane.dz * 10, lane.heading);
  placeInCar(sim, car);
  sim.populate();
  const bot = fleeBot(sim, car, kmh / 3.6);
  const priv = bot.ai as unknown as { chooseTurn(l: Lane): Turn | null };
  const plain = priv.chooseTurn;
  let n = seed;
  priv.chooseTurn = (l) => {
    n++;
    const turns = l.turns.filter((t) => t.to.line.index >= 0);
    return (n % 2 === 0 && (turns.find((u) => u.kind === (n % 4 === 0 ? 'left' : 'right')) ?? turns.find((u) => u.kind !== 'straight'))) || plain(l);
  };
  bot.ai.resetPath();
  const drive = shoving(car, bot);
  const resets: string[] = [];
  let was = 0;
  let since = 0;
  const crimes: Record<string, number> = {};
  const crime = sim.wanted.crime.bind(sim.wanted);
  sim.wanted.crime = ((k: string, ...r: never[]) => {
    crimes[k] = (crimes[k] ?? 0) + 1;
    return (crime as (...a: unknown[]) => unknown)(k, ...r);
  }) as typeof sim.wanted.crime;
  sim.wanted.setLevel(level);
  const by: Record<string, number> = {};
  let clear = 0;
  let longest = 0;
  let searching = 0;
  let secs = 0;
  let from = 0;
  for (let i = 0; i < 240 * 60 && sim.wanted.level > 0 && !sim.deathKind; i++) {
    sim.update(DT, drive(DT));
    // Whatever ended a stretch of more than 3 s unseen: who, how far off, what he was there for, how long it had lasted.
    const unseen = sim.time - sim.wanted.lastSeen;
    if (unseen < was && was > 3) {
      const w = sim.vehicles.filter((v) => v.owner === 'police' && !v.removed && v.driver).map((v) => ({ v, d: Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z) })).filter((o) => o.d < 85 && sim.world.lineOfSight(o.v.pos.x, o.v.pos.y + 1.6, o.v.pos.z, car.pos.x, car.pos.y + 1.2, car.pos.z)).sort((a, b) => a.d - b.d)[0];
      const h = sim.helis.some((h) => sim.wanted.heliSees(h, car.pos.x, car.pos.z));
      resets.push(`${was.toFixed(0)} s at ${sim.time.toFixed(0)}: ${w ? `${sim.police.tactics.roleOf(w.v) ?? w.v.ai?.policy} ${w.d.toFixed(0)} m` : h ? 'helicopter' : 'foot/other'}${was < 3.2 ? '' : ''}`);
    }
    was = unseen;
    if (i % 15) continue;
    secs += 0.25;
    if (sim.wanted.searching) searching += 0.25;
    const los = (x: number, y: number, z: number) => sim.world.lineOfSight(x, y, z, car.pos.x, car.pos.y + 1, car.pos.z);
    const near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - car.pos.x, p.z - car.pos.z) < r;
    const seen: string[] = [];
    if (liveUnits(sim).some((v) => v.driver && !sim.roadblocks.isParked(v) && near(v.pos, 80) && los(v.pos.x, v.pos.y + 1.3, v.pos.z))) seen.push('cars');
    if (sim.characters.some((c) => c.isLaw && c.alive && !c.removed && c.state === 'normal' && near(c.pos, 60) && los(c.pos.x, c.pos.y + 1.6, c.pos.z))) seen.push('officers on foot');
    if (sim.helis.some((h) => !h.removed && near(h.pos, 140))) seen.push('helicopter');
    const k = seen.join(' + ') || 'nobody';
    by[k] = (by[k] ?? 0) + 0.25;
    if (seen.length === 0) {
      if (clear === 0) from = secs;
      clear += 0.25;
      longest = Math.max(longest, clear);
    } else clear = 0;
  }
  console.log(`seed ${seed}: ${sim.wanted.level === 0 ? `lost them after ${secs.toFixed(0)} s` : `still ${sim.wanted.level} stars`}, searching ${((searching / secs) * 100).toFixed(0)}% of the time, longest clear ${longest.toFixed(0)} s | could see him: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / secs) * 100).toFixed(0)}%`).join(', ')} | ended by: ${resets.join('; ')} | crimes ${Object.entries(crimes).map(([k, v]) => `${k} ${v}`).join(', ') || '-'}`);
}

// People on foot near trouble: three seconds of shots, someone knocked down dead in the street, and a burnt-out car.
// What those within sight do, how far apart in time they begin, how many ways they run, how near a fire they go.
//
//   npx tsx scripts/react/bystanders.ts [--seeds 1,2,...] [--off] [--only wreck]

import type { Character } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { arg, DT, f1, footCam, gameSim, median, nums, setOnFoot } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6'));
const SPOTS = [[-44.8, -278.2], [-226, 11]] as const;

for (const what of ['shots', 'body', 'wreck'] as const) {
  if (!arg('only', what).split(',').includes(what)) continue;
  const total = new Map<string, number>();
  const starts: number[] = [];
  const spread: number[] = [];
  const ways: number[] = [];
  let people = 0;
  let nearest: number[] = [];
  let through = 0;
  const looking: number[] = [];
  const most: number[] = [];
  const phones: number[] = [];
  for (const seed of seeds) for (const [px, pz] of SPOTS) {
    const sim = gameSim(seed);
    if (process.argv.includes('--off')) (sim.streetCrime as unknown as Record<string, boolean>).crowd = false;
    setOnFoot(sim, px, pz);
    sim.missions.noBust = true;
    sim.populate();
    const p = sim.player;
    const still = () => footCam(sim, 0, {}, neutralInput());
    for (let t = 0; t < 2; t += DT) sim.update(DT, still());
    let x = p.pos.x;
    let z = p.pos.z;
    let car = null;
    if (what === 'body') {
      const v = sim.characters.filter((c) => c.role === 'civilian' && c.state === 'normal' && c.alive && c.brain?.mode === 'wander' && Math.hypot(c.pos.x - x, c.pos.z - z) < 45).sort((a, b) => Math.hypot(a.pos.x - x, a.pos.z - z) - Math.hypot(b.pos.x - x, b.pos.z - z))[0];
      if (!v) continue;
      x = v.pos.x;
      z = v.pos.z;
      // Nobody did it that they saw: he drops.
      sim.combat.damageCharacter(v, 999, null, 'fall', 0, 0, 1);
    } else if (what === 'wreck') {
      const lane = sim.roads.nearestLane(x, z);
      x = lane.lane.sx + lane.lane.dx * lane.s;
      z = lane.lane.sz + lane.lane.dz * lane.s;
      setOnFoot(sim, px + 18, pz + 18);
      car = sim.spawnVehicle('sedan', x, z, lane.lane.heading);
      car.health = 0;
      car.destroyed = true;
      car.wreckTime = 1;
    }
    const reach = what === 'shots' ? 45 : 30;
    // For the crowd of the first moment (a wreck, a body: also whoever comes by).
    const seen = new Map<Character, { did: Set<string>; first: number; yaw: number | null }>();
    const inReach = (c: Character) => c !== p && c.role === 'civilian' && c.alive && !c.removed && c.onFoot && c.state === 'normal' && Math.hypot(c.pos.x - x, c.pos.z - z) < reach;
    const secs = what === 'shots' ? 14 : 60;
    let top = 0;
    let ring = 0;
    for (let t = 0; t < secs; t += DT) {
      if (what !== 'shots' && t > 10 && Math.floor(t) !== Math.floor(t - DT)) {
        const on = sim.characters.filter((c) => !c.removed && c.alive && c.speed < 0.3 && ['film', 'gawk', 'call', 'help'].includes(c.act) && Math.hypot(c.pos.x - x, c.pos.z - z) < 26);
        looking.push(on.length);
        top = Math.max(top, on.length);
        ring = Math.max(ring, on.filter((c) => c.act === 'film' || c.act === 'call').length);
      }
      if (what === 'shots' && Math.floor(t * 2) !== Math.floor((t - DT) * 2) && t < 3) sim.events.emit('weaponFired', { shooter: p, weapon: 'pistol', x, y: 1.4, z, dx: 0, dy: 0, dz: 1, pellets: 1 });
      sim.update(DT, still());
      p.health = 100;
      for (const c of sim.characters) {
        if (!seen.has(c) && !((what !== 'shots' || t < 2 * DT) && inReach(c))) continue;
        let s = seen.get(c);
        if (!s) seen.set(c, (s = { did: new Set(), first: -1, yaw: null }));
        if (c.removed || c.state !== 'normal') continue;
        const m = c.brain?.mode;
        const act = c.act as string;
        const did = act === 'film' || act === 'gawk' || act === 'help' || act === 'call' ? act : m === 'flee' || m === 'cower' || m === 'phone' ? m : null;
        if (did && !s.did.has(did)) {
          s.did.add(did);
          if (s.first < 0) s.first = t;
        }
        if (m === 'flee' && c.speed > 3 && s.yaw === null) s.yaw = Math.atan2(c.vel.x, c.vel.z) - Math.atan2(c.pos.x - x, c.pos.z - z);
        if (what === 'wreck') {
          const d = Math.hypot(c.pos.x - x, c.pos.z - z);
          // (Those who stood there as it happened have some seconds to get away.)
          if (d < 6 && t > 5 && !car!.removed) (s as { near?: boolean }).near = true;
        }
      }
    }
    most.push(top);
    phones.push(ring);
    const first = [...seen.values()].filter((s) => s.first >= 0).map((s) => s.first);
    if (first.length > 1) spread.push(Math.max(...first) - Math.min(...first));
    starts.push(...first);
    for (const s of seen.values()) {
      people++;
      if (s.yaw !== null) ways.push(Math.abs(Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw))) * 57.3);
      if (s.did.size === 0) total.set('walked on', (total.get('walked on') ?? 0) + 1);
      for (const d of s.did) total.set(d, (total.get(d) ?? 0) + 1);
      if ((s as { near?: boolean }).near) through++;
    }
  }
  const share = [...total].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${((n / people) * 100).toFixed(0)}%`).join(', ');
  console.log(`${what.padEnd(6)} | ${people} people: ${share} | began ${f1(median(starts))} s after (median), first to last ${f1(median(spread))} s | ran ${f1(median(ways))} degrees off straight away${what === 'wreck' ? ` | came within 6 m of it: ${through}` : ''}${what === 'shots' ? '' : ` | standing there looking, within 26 m, from 10 s on: ${f1(looking.reduce((a, b) => a + b, 0) / looking.length)} on average, at most ${most.join(' ')} (with a phone ${phones.join(' ')})`}`);
}

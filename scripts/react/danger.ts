// Traffic round a shootout: the player stands at the kerb at five stars and fires for 40 s, then the stars go and he
// waits. How many cars drive up and sit in it, how fast those in it get out, and how the street comes back.
//
//   npx tsx scripts/react/danger.ts [--seeds 1,2,3] [--level 5] [--off]

import { neutralInput } from '../../src/sim/input';
import type { Vehicle } from '../../src/sim/entities';
import { arg, civilian, DT, f1, footCam, gameSim, mean, median, nums, setOnFoot } from './common';

const only = arg('spot', '');
const SPOTS = ([
  ['opening', -44.8, -278.2],
  ['downtown', 60, 20],
  ['west', -250, 60],
] as Array<readonly [string, number, number]>).filter((s) => !only || s[0] === only);
const seeds = nums(arg('seeds', '1,2,3,4'));
const level = Number(arg('level', '5'));
const FIGHT = 40;
const trace = process.argv.includes('--trace');
const off = process.argv.includes('--off');

const rows: Record<string, number[]> = {};
const add = (k: string, v: number) => (rows[k] ??= []).push(v);
for (const seed of seeds) {
  for (const [name, x, z] of SPOTS) {
    const sim = gameSim(seed);
    if (off) Object.assign(sim.streetCrime, { panic: false });
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    const near = sim.roads.nearestLane(x, z);
    setOnFoot(sim, x, z);
    sim.populate();
    const yaw0 = near.lane.heading;
    for (let t = 0; t < 20; t += DT) sim.update(DT, footCam(sim, yaw0 + (t > 10 ? Math.PI : 0), {}, neutralInput()));
    const me = sim.player;
    me.inventory.give('rifle', 9000);
    me.inventory.current = 'rifle';
    me.inventory.infinite = true;
    sim.wanted.setLevel(level);
    const began = new Set(sim.vehicles.filter((v) => !v.driver));
    const inside = new Set<Vehicle>();
    const start = new Map<Vehicle, number>();
    const entered = new Set<Vehicle>();
    const d = (v: Vehicle) => Math.hypot(v.pos.x - me.pos.x, v.pos.z - me.pos.z);
    for (const v of sim.vehicles) if (civilian(v) && d(v) < 45) start.set(v, -1);
    for (const v of start.keys()) inside.add(v);
    const last = new Map<number, string>();
    let sit = 0;
    let carSecs = 0;
    let towards = 0;
    let hit = 0;
    let wall = 0;
    sim.events.on('impact', (e) => {
      if (e.vehicle && civilian(e.vehicle) && e.strength > 4) hit++;
    });
    for (let i = 0, t = 0; t < FIGHT; i++, t = i * DT) {
      // Fires in bursts at the nearest officer in sight, else down the street, the way he looks turning every 10 s.
      let foe = null;
      let bd = 60;
      for (const c of sim.characters) {
        if (!c.isLaw || !c.alive || c.removed) continue;
        const dd = Math.hypot(c.pos.x - me.pos.x, c.pos.z - me.pos.z);
        if (dd < bd && sim.world.lineOfSight(me.pos.x, me.pos.y + 1.5, me.pos.z, c.pos.x, c.pos.y + 1.2, c.pos.z)) {
          bd = dd;
          foe = c;
        }
      }
      const yaw = foe ? Math.atan2(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z) : yaw0 + (Math.floor(t / 10) % 2 ? Math.PI : 0);
      const fire = t % 2 < 1.1;
      sim.update(DT, footCam(sim, yaw, { aim: true, fire, firePressed: fire && i % 10 === 0 }, neutralInput()));
      for (const v of sim.vehicles) {
        if (!civilian(v)) continue;
        const dd = d(v);
        if (dd < 45 && !inside.has(v)) {
          inside.add(v);
          if (t > 3) entered.add(v);
          if (trace) console.log(`${t.toFixed(1)} #${v.id} ${v.kind} comes within 45 m at ${v.speed.toFixed(1)} m/s, keepOut ${v.ai!.keepOut?.r.toFixed(0)} ${v.ai!.policy} ${sim.panic.scares.get(v.driver!)?.move ?? ''}`);
        }
        if (t > 3 && dd < 45) {
          carSecs += DT;
          if (v.speed < 0.6) sit += DT;
          if ((v.vel.x * (me.pos.x - v.pos.x) + v.vel.z * (me.pos.z - v.pos.z)) / (dd || 1) > 2) towards += DT;
        }
      }
      if (trace) for (const [c, sc] of sim.panic.scares) {
        const key = `${sc.move}${sc.tried}`;
        if (last.get(c.id) !== key) {
          last.set(c.id, key);
          console.log(`${t.toFixed(1)} #${sc.car.id} ${sc.car.kind} ${sc.move} (${sc.tried}) at ${d(sc.car).toFixed(0)} m, ${sc.car.speed.toFixed(1)} m/s, ${sc.car.ai?.limiter}`);
        }
      }
      for (const [v, at] of start) if (at < 0 && (v.removed || !civilian(v) || d(v) > 60)) start.set(v, t);
      if (i % 30 === 0) for (const v of sim.vehicles) if (!v.removed && v.speed > 1 && v.owner === 'traffic' && !sim.world.isFree(v.pos.x, v.pos.z, 0.3)) wall++;
    }
    sim.wanted.clear();
    sim.police.dismissAll();
    me.inventory.current = 'fists';
    const count = (r: number) => sim.vehicles.filter((v) => civilian(v) && d(v) < r).length;
    const after: number[] = [];
    // Everything on the road within 160 m as the fight ends: what of it is still in the way 45 and 90 s later, nobody at
    // the wheel or going nowhere, and whether he could see it then.
    const mixed = sim.vehicles.filter((v) => !v.removed && !v.persistent && v.owner === 'traffic' && !v.spec.police && v !== me.vehicle && d(v) < 160);
    const inTheWay = (v: Vehicle) => !v.removed && (v.driver ? v.stuckTime > 25 : sim.roads.nearestLane(v.pos.x, v.pos.z).dist < 2.6);
    for (let i = 0, t = 0; t < Number(arg('after', '120')); i++, t = i * DT) {
      sim.update(DT, footCam(sim, yaw0 + (Math.floor(t / 8) % 2 ? Math.PI : 0), {}, neutralInput()));
      if (i === 600 || i === 1800 || i === 3600 || i === 7199) after.push(count(100));
      if (process.argv.includes('--jam') && i % 900 === 0) {
        console.log(`-- ${t.toFixed(0)} s after`);
        for (const v of sim.vehicles) {
          const ai = v.ai;
          if (v.removed || !v.driver || !ai || v.driver.isPlayer || d(v) > 90 || v.stuckTime < 8) continue;
          const b = ai.blocker as { id: number; kind?: string; pos: { x: number; z: number } } | null;
          console.log(`   #${v.id} ${v.kind} ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)} heading ${((v.heading * 180) / Math.PI).toFixed(0)} stuck ${v.stuckTime.toFixed(0)} ${ai.limiter} ${ai.policy} ${ai.manoeuvre?.kind ?? ''} blocker ${b ? `#${b.id} ${b.kind ?? 'person'} ${b.pos.x.toFixed(0)},${b.pos.z.toFixed(0)}` : '-'} keepOut ${!!ai.keepOut} ease ${ai.ease ? 'yes' : 'no'} speed ${v.speed.toFixed(1)} throttle ${v.controls.throttle.toFixed(1)} handbrake ${v.controls.handbrake} door ${v.doorOpen} hold ${ai.hold}`);
        }
      }
      if (process.argv.includes('--police') && i % 900 === 0)
        for (const v of sim.vehicles)
          if (!v.removed && v.owner === 'police' && !v.driver)
            console.log(`  ${t.toFixed(0)} s, ${sim.wanted.level} stars, police #${v.id} at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}, ${d(v).toFixed(0)} m off, road block ${sim.roadblocks.isParked(v)}, wreck ${v.destroyed}, his ${v.usedByPlayer}, stray ${sim.panic.strays.some((q) => q.car === v)}, seen ${sim.isVisible(v.pos.x, v.pos.y, v.pos.z)}, crew ${sim.characters.filter((c) => !c.removed && c.brain?.car === v).map((c) => `${c.state}${c.alive ? '' : ' dead'} ${c.brain?.mode} ${Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z).toFixed(0)} m from it at ${c.speed.toFixed(1)}`).join(' ') || '-'}`);
      if (process.argv.includes('--fetch') && i % 300 === 0) for (const q of sim.panic.strays) {
        const b = sim.panic.bailed.find((w) => w.car === q.car);
        const c = b?.driver ?? q.car.lastDriver;
        console.log(`  ${t.toFixed(0)} s #${q.car.id} ${d(q.car).toFixed(0)} m off, goes ${q.goes} unseen ${q.unseen.toFixed(1)} visible ${sim.isVisible(q.car.pos.x, 0, q.car.pos.z)} | ${b ? `coming (back ${b.back})` : 'nobody coming'} ${c ? `${c.state} ${c.removed ? 'removed' : ''} ${c.brain?.mode} ${Math.hypot(c.pos.x - q.car.pos.x, c.pos.z - q.car.pos.z).toFixed(0)} m from it, speed ${c.speed.toFixed(1)}, seen ${sim.isVisible(c.pos.x, c.pos.y, c.pos.z)}` : 'no owner'}`);
      }
      if (i === 2700 || i === 5400) {
        const cops = sim.vehicles.filter((v) => !v.removed && !v.destroyed && v.owner === 'police' && !v.driver && d(v) < 160 && sim.roads.nearestLane(v.pos.x, v.pos.z).dist < 2.6).length;
        add(i === 2700 ? 'cops45' : 'cops90', cops);
        const bad = mixed.filter(inTheWay);
        add(i === 2700 ? 'way45' : 'way90', bad.length);
        if (i === 5400) {
          if (process.argv.includes('--way')) for (const v of bad) console.log(`IN THE WAY seed ${seed} ${name}: #${v.id} ${v.kind} owner ${v.owner} ${v.usedByPlayer ? 'his ' : ''}${v.destroyed ? 'wreck ' : ''}${v.drivable ? '' : 'undrivable '}door ${v.doorOpen} tag '${v.missionTag}' ${d(v).toFixed(0)} m off, lane ${sim.roads.nearestLane(v.pos.x, v.pos.z).dist.toFixed(1)}, at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}, last driver ${v.lastDriver ? `${v.lastDriver.role} ${v.lastDriver.state}` : '-'}, zones ${sim.panic.zones.length}, stray ${sim.panic.strays.some((q) => q.car === v)}, there when it began ${began.has(v)}`);
          add('empty90', bad.filter((v) => !v.driver).length);
          add('seen90', bad.filter((v) => sim.isVisible(v.pos.x, v.pos.y, v.pos.z)).length);
        }
      }
    }
    const stuck = sim.vehicles.filter((v) => civilian(v) && d(v) < 160 && v.stuckTime > 20).length;
    if (trace) for (const v of sim.vehicles) if (!v.removed && v.driver && d(v) < 160 && v.stuckTime > 20) {
      const h = v.ai?.heldUpBy;
      console.log(`STUCK #${v.id} ${v.kind} ${v.owner} ${v.stuckTime.toFixed(0)} s at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)} ${v.ai?.limiter} ${v.ai?.policy} blocker ${(() => { const b = v.ai?.blocker as any; return b ? ("kind" in b ? b.kind : `${b.role} ${b.state} ${b.brain?.mode} dead ${b.deadTime?.toFixed(0)} at ${b.pos.x.toFixed(0)},${b.pos.z.toFixed(0)} d ${Math.hypot(b.pos.x - v.pos.x, b.pos.z - v.pos.z).toFixed(1)}`) : "none"; })()} ${h ? `#${h.id} ${h.kind} ${h.owner} driver ${!!h.driver} destroyed ${h.destroyed} door ${h.doorOpen} at ${h.pos.x.toFixed(0)},${h.pos.z.toFixed(0)}` : '-'}`);
    }
    const left = sim.vehicles.filter((v) => !v.removed && !v.driver && v.owner !== 'parked' && v.owner !== 'police' && !v.persistent && d(v) < 120 && sim.roads.nearestLane(v.pos.x, v.pos.z).dist < 1.8).length;
    const out = [...start.values()].map((t) => (t < 0 ? FIGHT : t));
    add('sit', sit / FIGHT);
    add('in', carSecs / FIGHT);
    add('towards', towards);
    add('entered', entered.size);
    for (const o of out) add('out', o);
    add('hits', hit);
    add('wall', wall);
    after.forEach((n, k) => add(`a${k}`, n));
    add('stuck', stuck);
    add('left', left);
    console.log(`seed ${seed} ${name.padEnd(8)} | within 45 m: ${f1(carSecs / FIGHT)} cars, ${f1(sit / FIGHT)} of them standing | drove in after 3 s: ${entered.size}, closing ${f1(towards)} car-s | first ${out.length} gone after ${f1(median(out))} s (worst ${f1(Math.max(0, ...out))}) | crashes ${hit}, in walls ${wall} | after 10/30/60/120 s: ${after.join('/')} cars, stuck ${stuck}, left in lanes ${left} | ${Object.entries(sim.panic.counts).map(([k, n]) => `${k} ${n}`).join(' ')}`);
  }
}
const sum = (k: string) => rows[k]!.reduce((a, b) => a + b, 0);
console.log(`MEAN | in ${f1(mean(rows.in!))}, standing ${f1(mean(rows.sit!))} | drove in ${f1(mean(rows.entered!))}, closing ${f1(mean(rows.towards!))} car-s | gone after median ${f1(median(rows.out ?? []))} s, still there at the end ${(rows.out ?? []).filter((t) => t >= FIGHT).length}/${(rows.out ?? []).length} | crashes ${f1(mean(rows.hits!))} walls ${f1(mean(rows.wall!))} | back ${['a0', 'a1', 'a2', 'a3'].map((k) => f1(mean(rows[k]!))).join('/')} stuck ${f1(mean(rows.stuck!))} left ${f1(mean(rows.left!))} | IN THE WAY, all runs: 45 s after ${sum('way45')}, 90 s after ${sum('way90')} (${sum('empty90')} empty, ${sum('seen90')} in his sight); empty police cars ${sum('cops45')}, ${sum('cops90')}; in ${rows.way90!.length} fights`);

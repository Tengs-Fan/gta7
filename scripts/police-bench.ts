// Measures gunfights and chases with the police, without a browser, in the city the game is played in:
//   npx tsx scripts/police-bench.ts <out.json> [scene,scene] [level,level] [place,place] [seeds]
// Scenes: stand, move and cover (on foot, a gun in hand, never firing back), duel (firing back), keys (firing back from behind
// a parked car, with the cover key and aiming out of it in turns), run (away along the pavements), drive (a getaway car
// driven flat out). Long chases and hiding are scripts/chase-bench.ts's. Every row is one run; the table printed at the end averages them by
// scene, place and stars.

import { writeFileSync } from 'node:fs';
import type { Character } from '../src/sim/entities';
import type { PlayerInput } from '../src/sim/input';
import { Sim } from '../src/sim/sim';
import { laneHeading, laneX, laneZ, type Lane } from '../src/world/roads';
import { StaticWorld } from '../src/world/staticWorld';
import { aimAt, input, placeInCar } from '../tests/unit/helpers';
import { fleeBot, shoving } from '../tests/unit/r2_police_helpers';

const PLACES: Record<string, Array<[number, number]>> = {
  city: [[120, -60], [0, -150], [-380, -420], [60, 250]],
  county: [[-900, -280], [-1300, -100], [-1900, 100], [-900, 200]],
  cedar: [[-3800, 100], [-3900, 200], [-3700, 300], [-3850, 0]],
};
const DT = 1 / 60;
const [, , out, sceneArg, levelArg, placeArg, seedArg] = process.argv;
if (!out) throw new Error('usage: tsx scripts/police-bench.ts <out.json> [scenes] [levels] [places] [seeds]');
const scenes = (sceneArg || 'stand,move,cover,duel,keys,run,drive').split(',');
const levels = (levelArg || '1,2,3,4,5').split(',').map(Number);
const places = (placeArg || 'city,county,cedar').split(',');
const seeds = Number(seedArg || 2);

const world = new StaticWorld();

interface Row {
  scene: string;
  place: string;
  level: number;
  seed: number;
  /** Seconds until the first officer sees the player, how far off he appeared first, and the most officers at once. */
  first: number;
  from: number;
  most: number;
  /** Rounds fired at the player, the share of them that hit, and the health and armour they took. */
  shots: number;
  hitRate: number;
  harm: number;
  /** Seconds to being shot dead or arrested (-1: neither). */
  dead: number;
  busted: number;
  /** Seconds to being rid of the stars (-1: not). */
  away: number;
  /** Officers the player shot dead. */
  killed: number;
  /** Shares of the officers' time on foot within 45 m and in sight: standing in the open, behind something, running on the spot. */
  open: number;
  covered: number;
  stuck: number;
  /** Share of their time with a colleague in the line of fire, and officers hit by police cars or police rounds. */
  blocked: number;
  ranDown: number;
  friendly: number;
  /** Seconds by which a player who stood still was first hit. */
  firstHit: number;
}

function laneNear(sim: Sim, x: number, z: number): { lane: Lane; s: number } {
  let best: { lane: Lane; s: number } | null = null;
  let d = Infinity;
  for (const lane of sim.roads.lanes) {
    if (lane.length < 40) continue;
    for (let s = 10; s < lane.length - 10; s += 10) {
      const q = Math.hypot(laneX(lane, s) - x, laneZ(lane, s) - z);
      if (q < d) {
        d = q;
        best = { lane, s };
      }
    }
  }
  return best!;
}

/** Something solid within 1.3 m of `c` on the line to (x, z) that hides his body but not his head (or hides him to its edge). */
function behindSomething(sim: Sim, c: Character, x: number, z: number): boolean {
  const d = Math.hypot(x - c.pos.x, z - c.pos.z) || 1;
  const ux = (x - c.pos.x) / d;
  const uz = (z - c.pos.z) / d;
  for (const a of [0, 0.45, -0.45, 0.9, -0.9]) {
    const dx = ux * Math.cos(a) - uz * Math.sin(a);
    const dz = ux * Math.sin(a) + uz * Math.cos(a);
    const tx = c.pos.x + dx * 1.4;
    const tz = c.pos.z + dz * 1.4;
    if (!sim.world.lineOfSight(c.pos.x, c.pos.y + 0.7, c.pos.z, tx, c.pos.y + 0.7, tz)) return true;
    for (const v of sim.vehicles) {
      if (v.removed || Math.hypot(v.pos.x - c.pos.x, v.pos.z - c.pos.z) > 5) continue;
      const sn = Math.sin(v.heading);
      const cs = Math.cos(v.heading);
      const rx = tx - v.pos.x;
      const rz = tz - v.pos.z;
      if (Math.abs(rx * sn + rz * cs) < v.halfL + 0.1 && Math.abs(rx * cs - rz * sn) < v.halfW + 0.1) return true;
    }
  }
  return false;
}

function run(scene: string, place: string, level: number, seed: number): Row {
  const sim = new Sim({ world, seed: 100 + seed * 17, ambient: true, police: true, startHour: 12, streetCrime: true });
  const [px, pz] = PLACES[place]![seed % PLACES[place]!.length]!;
  const { lane, s } = laneNear(sim, px, pz);
  const h = laneHeading(lane, s);
  const p = sim.player;
  // On the right-hand kerb of the lane.
  const side = 5.2;
  const at = world.findFreeSpot(laneX(lane, s) - Math.cos(h) * side, laneZ(lane, s) + Math.sin(h) * side, 0.5, 8) ?? { x: laneX(lane, s), z: laneZ(lane, s) };
  p.pos.x = at.x;
  p.pos.z = at.z;
  p.pos.y = world.groundHeight(at.x, at.z);
  p.heading = h;
  sim.populate();
  const row: Row = { scene, place, level, seed, first: -1, from: -1, most: 0, shots: 0, hitRate: 0, harm: 0, dead: -1, busted: -1, away: -1, killed: 0, open: 0, covered: 0, stuck: 0, blocked: 0, ranDown: 0, friendly: 0, firstHit: -1 };
  let t = 0;
  let hits = 0;
  sim.events.on('shot', (e) => {
    if (!e.shooter?.isLaw) return;
    row.shots++;
  });
  sim.events.on('damage', (e) => {
    if (e.victim === p && e.attacker?.isLaw) {
      hits++;
      row.harm += e.healthLoss + e.armourLoss;
      if (row.firstHit < 0) row.firstHit = t;
    }
    if (e.victim.isLaw && e.attacker?.isLaw) row.friendly++;
    if (e.victim.isLaw && e.kind === 'vehicle' && e.attacker !== p) row.ranDown++;
  });
  sim.events.on('characterKilled', (e) => {
    if (e.victim.isLaw && e.killer === p) row.killed++;
  });
  let bot: ((dt?: number) => PlayerInput) | null = null;
  if (scene === 'drive') {
    const car = sim.spawnVehicle('sports', laneX(lane, s), laneZ(lane, s), h);
    placeInCar(sim, car);
    bot = shoving(car, fleeBot(sim, car, 38, place !== 'city'));
  } else {
    p.inventory.give('rifle', 400);
    p.inventory.current = 'rifle';
  }
  if (scene === 'cover' || scene === 'keys') {
    // A parked car between him and the road: he sits behind it, low, the whole time.
    const car = sim.spawnVehicle('sedan', laneX(lane, s) - Math.cos(h) * 2.6, laneZ(lane, s) + Math.sin(h) * 2.6, h);
    car.owner = 'parked';
  }
  sim.update(DT, input());
  sim.wanted.setLevel(level);
  const limit = scene === 'drive' || scene === 'run' ? 200 : 100;
  let watched = 0;
  let open = 0;
  let covered = 0;
  let stuck = 0;
  let moving = 0;
  let blocked = 0;
  let armed = 0;
  const camYaw = h;
  const from = new Map<number, number>();
  let runTo: { x: number; z: number } | null = null;
  let burst = 0;
  while (t < limit) {
    const pos = sim.playerPos();
    const camera = { aimOrigin: { x: pos.x - Math.sin(camYaw) * 5, y: pos.y + 2.2, z: pos.z - Math.cos(camYaw) * 5 }, aimDir: { x: Math.sin(camYaw), y: -0.1, z: Math.cos(camYaw) }, cameraYaw: camYaw };
    let inp: PlayerInput;
    if (bot) inp = bot(DT);
    else if (scene === 'move') inp = input({ ...camera, moveX: Math.floor(t / 1.6) % 2 ? 1 : -1, moveZ: 0 });
    else if (scene === 'cover') inp = input({ ...camera, crouch: true });
    else if (scene === 'duel' || scene === 'keys') {
      // A fair shot: he turns on the nearest officer he can see, fires in bursts with pauses, and strafes between them.
      let foe: Character | null = null;
      let fd = 45;
      for (const c of sim.characters) {
        if (!c.isLaw || !c.alive || c.removed || c.state === 'inVehicle') continue;
        const d = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z);
        if (d < fd && world.lineOfSight(pos.x, pos.y + 1.5, pos.z, c.pos.x, c.pos.y + 1.3, c.pos.z)) {
          fd = d;
          foe = c;
        }
      }
      burst = (burst + DT) % 1.5;
      const wob = 0.35 * Math.sin(t * 5.1) + 0.2 * Math.sin(t * 11.3);
      if (scene === 'keys') {
        // Down behind it for a while, then out of it to fire; on his feet again when he has lost it.
        const out = t % 4 > 1.9;
        const yaw = foe ? Math.atan2(foe.pos.x - pos.x, foe.pos.z - pos.z) : camYaw;
        const shut = p.inventory.slot().clip === 0 || p.reloadTimer > 0;
        if (!p.cover && (!out || shut)) inp = input({ ...camera, cameraYaw: yaw, aimOrigin: { x: pos.x - Math.sin(yaw) * 5, y: pos.y + 2.2, z: pos.z - Math.cos(yaw) * 5 }, aimDir: { x: Math.sin(yaw), y: -0.1, z: Math.cos(yaw) }, cover: sim.frame % 20 === 0, reload: shut });
        else if (foe && out && !shut) inp = aimAt(sim, { x: foe.pos.x + wob, y: foe.pos.y + 1.15 + wob * 0.4, z: foe.pos.z - wob }, { aim: true, fire: t % 4 > 2.5 && burst < 0.5 });
        else inp = input({ ...camera, cameraYaw: yaw, reload: shut });
      } else inp = foe
        ? aimAt(sim, { x: foe.pos.x + wob, y: foe.pos.y + 1.15 + wob * 0.4, z: foe.pos.z - wob }, { aim: true, fire: burst < 0.5, reload: p.inventory.slot().clip === 0, moveX: Math.floor(t / 1.5) % 2 ? 0.7 : -0.7 })
        : input({ ...camera });
    } else if (scene === 'run') {
      // On foot along the pavements, away from the nearest officer.
      if (!runTo || Math.hypot(runTo.x - pos.x, runTo.z - pos.z) < 2) {
        const nodes = world.walk.nodes.filter((n) => {
          const d = Math.hypot(n.x - pos.x, n.z - pos.z);
          return d > 6 && d < 90 && world.lineOfSight(pos.x, pos.y + 0.6, pos.z, n.x, pos.y + 0.6, n.z);
        });
        const cops = sim.characters.filter((c) => c.isLaw && c.alive && Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < 120);
        const score = (n: { x: number; z: number }) => Math.min(150, ...cops.map((c) => Math.hypot(c.pos.x - n.x, c.pos.z - n.z))) + Math.hypot(n.x - pos.x, n.z - pos.z) * 0.3;
        runTo = nodes.sort((a, b) => score(b) - score(a))[0] ?? { x: pos.x + 20, z: pos.z };
      }
      const yaw = Math.atan2(runTo.x - pos.x, runTo.z - pos.z);
      inp = input({ ...camera, aimDir: { x: Math.sin(yaw), y: -0.1, z: Math.cos(yaw) }, aimOrigin: { x: pos.x - Math.sin(yaw) * 5, y: pos.y + 2.2, z: pos.z - Math.cos(yaw) * 5 }, cameraYaw: yaw, moveZ: 1, sprint: true });
    } else inp = input(camera);
    sim.update(DT, inp);
    t += DT;
    const law = sim.characters.filter((c) => c.isLaw && c.alive && !c.removed);
    for (const c of law) {
      const q = c.vehicle ? c.vehicle.pos : c.pos;
      if (!from.has(c.id)) from.set(c.id, Math.hypot(q.x - pos.x, q.z - pos.z));
    }
    if (row.first < 0) {
      for (const c of law) {
        const q = c.vehicle ? c.vehicle.pos : c.pos;
        const d = Math.hypot(q.x - pos.x, q.z - pos.z);
        if (d < 60 && world.lineOfSight(q.x, q.y + 1.5, q.z, pos.x, pos.y + 1.4, pos.z)) {
          row.first = t;
          row.from = from.get(c.id)!;
          break;
        }
      }
    }
    row.most = Math.max(row.most, law.filter((c) => Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < 90).length);
    // Six times a second is plenty for shares of time.
    if (sim.frame % 10 === 0) {
      for (const c of law) {
        if (c.state !== 'normal' || c.vehicle) continue;
        const d = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z);
        if (d > 45) continue;
        if (c.moveSpeed > 1) {
          moving++;
          if (Math.hypot(c.vel.x, c.vel.z) < 0.35) stuck++;
        }
        if (!world.lineOfSight(c.pos.x, c.pos.y + 1.6, c.pos.z, pos.x, pos.y + 1.3, pos.z) && !behindSomething(sim, c, pos.x, pos.z)) continue;
        watched++;
        if (behindSomething(sim, c, pos.x, pos.z)) covered++;
        else if (c.moveSpeed < 0.5) open++;
        if (c.inventory.current !== 'fists') {
          armed++;
          const ux = (pos.x - c.pos.x) / (d || 1);
          const uz = (pos.z - c.pos.z) / (d || 1);
          if (law.some((o) => {
            if (o === c || o.vehicle) return false;
            const rx = o.pos.x - c.pos.x;
            const rz = o.pos.z - c.pos.z;
            const along = rx * ux + rz * uz;
            return along > 0.5 && along < d && Math.abs(rx * uz - rz * ux) < 0.45;
          })) blocked++;
        }
      }
    }
    if (sim.players[0]!.deathKind === 'wasted') {
      row.dead = t;
      break;
    }
    if (sim.players[0]!.deathKind === 'busted') {
      row.busted = t;
      break;
    }
    if (sim.wanted.level === 0) {
      row.away = t;
      break;
    }
  }
  row.hitRate = row.shots ? hits / row.shots : 0;
  row.open = watched ? open / watched : 0;
  row.covered = watched ? covered / watched : 0;
  row.stuck = moving ? stuck / moving : 0;
  row.blocked = armed ? blocked / armed : 0;
  return row;
}

const rows: Row[] = [];
for (const scene of scenes) {
  for (const place of places) {
    for (const level of levels) {
      for (let seed = 0; seed < seeds; seed++) {
        const t0 = Date.now();
        const row = run(scene, place, level, seed);
        rows.push(row);
        console.error(`${scene} ${place} ${level}* #${seed} ${((Date.now() - t0) / 1000).toFixed(1)}s first ${row.first.toFixed(1)} dead ${row.dead.toFixed(1)} busted ${row.busted.toFixed(1)} away ${row.away.toFixed(1)}`);
      }
    }
  }
}
writeFileSync(out, `${JSON.stringify(rows)}\n`);

// The table: means over the seeds and, for outcomes, how many runs ended that way.
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f = (x: number, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : '-');
console.log('scene  place  *  first from most  shots  hit%  harm | dead(t)  busted(t)  away(t) | killed | open% cover% stuck% blocked% ranDown friendly');
for (const scene of scenes) {
  for (const place of places) {
    for (const level of levels) {
      const r = rows.filter((x) => x.scene === scene && x.place === place && x.level === level);
      const end = (k: 'dead' | 'busted' | 'away') => {
        const e = r.filter((x) => x[k] >= 0).map((x) => x[k]);
        return `${e.length}/${r.length} ${f(mean(e))}`.padEnd(9);
      };
      const shots = r.reduce((a, x) => a + x.shots, 0);
      console.log([
        scene.padEnd(6), place.padEnd(6), level, f(mean(r.filter((x) => x.first >= 0).map((x) => x.first)), 1).padStart(5), f(mean(r.filter((x) => x.from >= 0).map((x) => x.from))).padStart(4), f(mean(r.map((x) => x.most)), 1).padStart(4),
        f(shots / r.length).padStart(5), f((100 * r.reduce((a, x) => a + x.hitRate * x.shots, 0)) / (shots || 1), 1).padStart(5), f(mean(r.map((x) => x.harm))).padStart(5), '|', end('dead'), end('busted'), end('away'), '|', f(mean(r.map((x) => x.killed)), 1), '|',
        f(100 * mean(r.map((x) => x.open))).padStart(4), f(100 * mean(r.map((x) => x.covered))).padStart(5), f(100 * mean(r.map((x) => x.stuck))).padStart(5), f(100 * mean(r.map((x) => x.blocked))).padStart(6), f(mean(r.map((x) => x.ranDown)), 1).padStart(6), f(mean(r.map((x) => x.friendly)), 1).padStart(6),
      ].join(' '));
    }
  }
}

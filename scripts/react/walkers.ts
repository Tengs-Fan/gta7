// Whether the people on foot keep to where people walk, on the straight grid or in the bent city: a player on foot stands
// two minutes at each of five junctions; twice a second everyone of the streets' own within 90 m of him is looked at.
// On the asphalt away from a crossing, inside something solid, in the water, setting out while the road they cross has green, getting
// nowhere for ten seconds, knocked down; and what they do: walk, wait at a crossing, chat, look in windows, use doors.
//
//   npx tsx scripts/react/walkers.ts [--plan bend|grid] [--seeds 1,2,3] [--places 5] [--secs 120] [--where]

import { pointSegDist } from '../../src/core/math';
import type { Character } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { arg, DT, f2, footCam, gameSim, nums, setOnFoot } from './common';

const seeds = nums(arg('seeds', '1,2,3'));
const places = Number(arg('places', '5'));
const secs = Number(arg('secs', '120'));
const where = process.argv.includes('--where');
/** Junctions all over the city, (i, j); each seed takes the next `places` of them. */
const JUNCTIONS = [[4, 7], [5, 5], [7, 3], [2, 6], [8, 6], [3, 3], [6, 8], [1, 4], [9, 5], [5, 2], [6, 5], [3, 8], [8, 2], [2, 2], [7, 7]] as const;

const n = { looked: 0, asphalt: 0, solid: 0, stuck: 0, red: 0, crossings: 0, down: 0, out: 0, into: 0, company: 0 };
const who = { asphalt: new Set<string>(), solid: new Set<string>(), water: new Set<string>() };
const doing = new Map<string, number>();
const notes: string[] = [];
for (const [k, seed] of seeds.entries()) {
  const sim = gameSim(seed, 12, { police: false });
  const { world } = sim;
  const { walk, roads } = world;
  sim.cheats.godMode = true;
  sim.missions.noBust = true;
  const crossings = walk.nodes.flatMap((a) => a.edges.filter((e) => e.crosswalk && e.to > a.id).map((e) => ({ a, b: walk.nodes[e.to]! })));
  for (let q = 0; q < places; q++) {
    const [i, j] = JUNCTIONS[(k * places + q) % JUNCTIONS.length]!;
    const node = roads.node(i, j);
    const kerb = walk.nodes.reduce((m, o) => (Math.hypot(o.x - node.x, o.z - node.z) < Math.hypot(m.x - node.x, m.z - node.z) ? o : m));
    setOnFoot(sim, kerb.x, kerb.z);
    const at = { ...sim.player.pos };
    const near = crossings.filter((c) => Math.hypot(c.a.x - at.x, c.a.z - at.z) < 140);
    let yaw = 0;
    sim.update(DT, footCam(sim, yaw, {}, neutralInput()));
    sim.populate();
    const was = new Map<Character, { x: number; z: number; since: number; crossing: boolean; down: boolean; door: number }>();
    const note = (what: string, c: Character) => {
      if (where) notes.push(`seed ${seed} (${i}, ${j}) ${(sim.time).toFixed(0)} s: ${what} ${c.id} (${c.pos.x.toFixed(1)}, ${c.pos.z.toFixed(1)}) ${c.brain!.mode} ${c.act}`);
    };
    for (let f = 0; f < secs * 60; f++) {
      sim.player.pos.x = at.x;
      sim.player.pos.z = at.z;
      yaw += 0.15 / 60;
      sim.update(DT, footCam(sim, yaw, {}, neutralInput()));
      if (f % 30) continue;
      for (const c of sim.characters) {
        const b = c.brain;
        if (c.removed || c.vehicle || c.isPlayer || !b || c.owner !== 'ped' || c.role !== 'civilian' || Math.hypot(c.pos.x - at.x, c.pos.z - at.z) > 90) continue;
        const old = was.get(c);
        const down = c.state !== 'normal';
        if (c.state === 'knocked' && !old?.down) (n.down++, note('knocked down', c));
        if ((c.state === 'swimming' || world.waterDepth(c.pos.x, c.pos.z) > 0) && !who.water.has(`${seed}:${c.id}`)) {
          who.water.add(`${seed}:${c.id}`);
          note('falls into the water', c);
        }
        const { x, z } = c.pos;
        const moved = !old || Math.hypot(x - old.x, z - old.z) > 0.4;
        const crossing = b.mode === 'wander' && !b.mate && (old?.crossing || c.moveSpeed > 0.2) && b.fromNode >= 0 && !!walk.nodes[b.fromNode]!.edges.find((e) => e.to === b.toNode)?.crosswalk;
        const calm = !down && !['flee', 'cower', 'fight', 'chase'].includes(b.mode) && b.dodge === 0;
        if (calm) {
          n.looked++;
          if (b.mate) n.company++;
          const what = c.doorway ? 'at a door' : c.act !== 'none' ? c.act : crossing ? 'crossing' : b.mode === 'cross' ? 'waiting to cross' : b.mode;
          doing.set(what, (doing.get(what) ?? 0) + 1);
          if (world.isOnRoad(x, z) && !near.some((o) => pointSegDist(x, z, o.a.x, o.a.z, o.b.x, o.b.z) < 2.2)) {
            n.asphalt++;
            if (!who.asphalt.has(`${seed}:${c.id}`)) note('on the asphalt', c);
            who.asphalt.add(`${seed}:${c.id}`);
          }
          if (!c.doorway && c.seatProp < 0 && !world.isFree(x, z, 0.05, true, true)) {
            n.solid++;
            if (!who.solid.has(`${seed}:${c.id}`)) note('inside something', c);
            who.solid.add(`${seed}:${c.id}`);
          }
          if (crossing && !old?.crossing) {
            n.crossings++;
            const e = walk.nodes[b.fromNode]!.edges.find((o) => o.to === b.toNode)!;
            if (roads.nodes[e.roadNode]?.signal && roads.signalState(e.roadNode, e.axis!, sim.time) === 'green') (n.red++, note('off before the traffic', c));
          }
          if (!moved && b.mode === 'wander' && !b.mate && c.act === 'none' && sim.time - old!.since > 10 && sim.time - old!.since < 10.6) (n.stuck++, note('gets nowhere', c));
        }
        if (c.doorway && b.phase !== old?.door) {
          if (b.phase === 14) n.out++;
          if (b.phase === 13) n.into++;
        }
        was.set(c, { x: moved ? x : old.x, z: moved ? z : old.z, since: moved ? sim.time : old.since, crossing, down, door: c.doorway ? b.phase : -1 });
      }
    }
  }
}
for (const l of notes) console.log(l);
const minutes = (seeds.length * places * secs) / 60;
const part = (x: number) => `${((100 * x) / n.looked).toFixed(2)} %`;
console.log(`${arg('plan', 'grid')}, seeds ${seeds.join(',')}: ${(n.looked / 120).toFixed(0)} person-minutes, ${(n.looked / 2 / 60 / minutes).toFixed(1)} about within 90 m`);
console.log(`on the asphalt off a crossing ${part(n.asphalt)} (${who.asphalt.size} people); inside something ${part(n.solid)} (${who.solid.size}); fell into the water ${who.water.size}; nowhere for 10 s ${n.stuck}; knocked down ${n.down}`);
console.log(`crossings begun ${n.crossings} (${f2(n.crossings / minutes)} a minute), while that road has green ${n.red}; out of doors ${f2(n.out / minutes)} a minute, in ${f2(n.into / minutes)}; in company ${part(n.company)}`);
console.log(`doing: ${[...doing].sort((a, b) => b[1] - a[1]).map(([w, c]) => `${w} ${((100 * c) / n.looked).toFixed(1)} %`).join(', ')}`);

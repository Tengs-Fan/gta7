// People on the pavement and the player: he stands in their way, walks against them and runs through them. How near
// they pass, how many touch him, how early they begin to give way, and how many so much as look.
//
//   npx tsx scripts/react/walkers.ts [--seeds 1,2,...] [--off]

import type { Character } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { arg, DT, f1, f2, footCam, gameSim, mean, median, nums, setOnFoot } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6'));
/** Touching: middles this near (m), two bodies' width. */
const TOUCH = 0.75;
interface Pass { mode?: string; near: number; from: number; looked: boolean; ahead: number }

for (const [how, speed] of [['stands', 0], ['walks against them', 1], ['runs', 2]] as const) {
  const all: Pass[] = [];
  let secs = 0;
  let overlap = 0;
  for (const seed of seeds) {
    const sim = gameSim(seed);
    if (process.argv.includes('--off')) (sim.streetCrime as unknown as Record<string, boolean>).crowd = false;
    setOnFoot(sim, -44.8, -278.2);
    sim.populate();
    const walk = sim.world.walk;
    // Along the pavement's walking line, there and back between the ends of the edge he stands by.
    const p = sim.player;
    const near = [...walk.walkEdges].map(([a, b]) => ({ a: walk.nodes[a]!, b: walk.nodes[b]! })).filter(({ a, b }) => Math.hypot(a.x - b.x, a.z - b.z) > 40);
    const mid = (e: { a: { x: number; z: number }; b: { x: number; z: number } }) => Math.hypot((e.a.x + e.b.x) / 2 - p.pos.x, (e.a.z + e.b.z) / 2 - p.pos.z);
    near.sort((x, y) => mid(x) - mid(y));
    const e = near[0]!;
    let to = e.b;
    setOnFoot(sim, (e.a.x + e.b.x) / 2, (e.a.z + e.b.z) / 2);
    const open = new Map<Character, Pass>();
    for (let t = 0; t < 120; t += DT) {
      if (Math.hypot(to.x - p.pos.x, to.z - p.pos.z) < 4) to = to === e.a ? e.b : e.a;
      const yaw = Math.atan2(to.x - p.pos.x, to.z - p.pos.z);
      sim.update(DT, footCam(sim, yaw, speed === 0 ? {} : { moveZ: 1, sprint: speed === 2 }, neutralInput()));
      if (p.state !== 'normal') break;
      secs += DT;
      for (const c of sim.characters) {
        if (c === p || c.role !== 'civilian' || c.state !== 'normal' || !c.alive || c.removed) continue;
        const dx = p.pos.x - c.pos.x;
        const dz = p.pos.z - c.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 7) {
          const q = open.get(c);
          if (q) {
            open.delete(c);
            // Only those who had him ahead of them on their line, not people across the street or walking away.
            if (q.from < 1.2 && q.ahead > 3) all.push(q);
          }
          continue;
        }
        const v = c.speed;
        if (v < 0.4 && !open.has(c)) continue;
        let q = open.get(c);
        if (!q) {
          const ahead = (dx * c.vel.x + dz * c.vel.z) / Math.max(v, 0.01);
          open.set(c, (q = { near: d, from: Math.sqrt(Math.max(0, d * d - ahead * ahead)), looked: false, ahead }));
        }
        q.near = Math.min(q.near, d);
        if (d < TOUCH) {
          overlap += DT;
          q.mode ??= c.brain?.mode;
        }
        if ((c as unknown as { regard?: unknown }).regard === p) q.looked = true;
      }
    }
  }
  const touch = all.filter((q) => q.near < TOUCH).length;
  console.log(`${how.padEnd(19)} | ${f1((all.length / secs) * 60)} a minute had him in their way | touched him ${touch}/${all.length} (${((touch / Math.max(1, all.length)) * 100).toFixed(0)}%) | nearest pass, middle to middle: median ${f2(median(all.map((q) => q.near)))} m, mean ${f2(mean(all.map((q) => q.near)))} | touching ${f1((overlap / secs) * 60)} s a minute | looked at him ${all.filter((q) => q.looked).length} | touched while: ${all.filter((q) => q.mode).map((q) => q.mode).slice(0, 12).join(' ')}`);
}

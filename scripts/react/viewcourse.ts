// How the number of people in view goes on after arriving (scripts/react/views.ts counts the first minute only): the
// mean over the seeds in each window of time, for a player who stands, and for one who walks on down the pavements.
//
//   npx tsx scripts/react/viewcourse.ts [--seeds 1,2,3,4] [--hour 12] [--far 45] [--walk] [--without pavements] [--late]
//
// --late: the crowd is filled as after a drive there, by streaming alone: no populate() on the spot.

// @ts-ignore: a plain module of the playtests
import { standOf, VIEWS } from '../playtests/streetViews.mjs';
import { neutralInput } from '../../src/sim/input';
import { pavementCells } from '../../src/sim/pavements';
import { arg, DT, f1, footCam, gameSim, mean, nums, setOnFoot } from './common';

const seeds = nums(arg('seeds', '1,2,3,4'));
const far = Number(arg('far', '45'));
const walking = process.argv.includes('--walk');
const late = process.argv.includes('--late');
const without = arg('without', '').split(',').filter(Boolean);
const HALF = Math.atan(Math.tan((34 * Math.PI) / 180) * (16 / 9));
const WINDOWS = [[0, 1], [5, 15], [15, 30], [30, 60], [60, 120], [120, 180]] as const;

console.log(`${walking ? 'walking' : 'standing'}${late ? ', streamed' : ''} | ${WINDOWS.map(([a, b]) => `${a}-${b} s`).join(' | ')} | on foot in all, last minute`);
/** People in view after the first half minute, by the kind of pavement he is on; and the doors used in his view. */
const byKind = new Map<string, number[]>();
let [came, went, minutes] = [0, 0, 0];
for (const view of VIEWS) {
  const got: number[][] = WINDOWS.map(() => []);
  const all: number[] = [];
  for (const seed of seeds) {
    const sim = gameSim(seed, Number(arg('hour', '12')));
    for (const k of without) (sim.streetCrime as unknown as Record<string, boolean>)[k] = false;
    sim.missions.noBust = true;
    sim.cheats.godMode = true;
    const walk = sim.world.walk;
    const at = standOf(walk, view);
    setOnFoot(sim, at.x, at.z);
    let yaw = at.yaw;
    const input = () => footCam(sim, yaw, walking ? { moveZ: 0.5 } : {}, neutralInput());
    sim.update(DT, input());
    if (!late) sim.populate();
    // The node he walks to: the one furthest along where he looks, of those near him.
    const p = () => sim.player.pos;
    let to = walk.nodes.reduce((m, n) => {
      const s = (o: { x: number; z: number }) => {
        const [dx, dz] = [o.x - p().x, o.z - p().z];
        const d = Math.hypot(dx, dz);
        return d < 8 || (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d < 0.97 ? Infinity : d;
      };
      return s(n) < s(m) ? n : m;
    });
    let from = -1;
    const [out14, in13] = [new Set<unknown>(), new Set<unknown>()];
    minutes += 3;
    for (let i = 0; i <= 180 * 60; i++) {
      const t = i * DT;
      if (i) {
        if (walking) {
          if (Math.hypot(to.x - p().x, to.z - p().z) < 1.5) {
            // On, straight ahead where that goes.
            const ahead = to.edges.filter((e) => e.to !== from);
            const turn = (e: { to: number }) => {
              const n = walk.nodes[e.to]!;
              const off = Math.atan2(n.x - to.x, n.z - to.z) - yaw;
              return Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
            };
            const e = (ahead.length ? ahead : to.edges).reduce((m, o) => (turn(o) < turn(m) ? o : m));
            from = to.id;
            to = walk.nodes[e.to]!;
          }
          yaw = Math.atan2(to.x - p().x, to.z - p().z);
        }
        sim.update(DT, input());
        for (const c of sim.characters) {
          if (!c.doorway || c.removed) continue;
          if (c.brain!.phase === 14 && !out14.has(c)) (out14.add(c), came++);
          if (c.brain!.phase === 13 && !in13.has(c)) (in13.add(c), went++);
        }
      }
      if (i % 60) continue;
      const cam = { x: p().x - Math.sin(yaw) * 3.5, y: p().y + 2.1, z: p().z - Math.cos(yaw) * 3.5 };
      const out = sim.characters.filter((c) => c !== sim.player && !c.removed && c.alive && !c.vehicle);
      const n = out.filter((c) => {
        const [dx, dz] = [c.pos.x - cam.x, c.pos.z - cam.z];
        const off = Math.atan2(dx, dz) - yaw;
        return Math.hypot(dx, dz) < far && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < HALF && sim.world.lineOfSight(cam.x, cam.y, cam.z, c.pos.x, c.pos.y + 1, c.pos.z);
      }).length;
      WINDOWS.forEach(([a, b], k) => t >= a && t < b && got[k]!.push(n));
      if (t >= 120) all.push(out.length);
      if (t >= 30) {
        const cell = pavementCells(sim.world).reduce((m, c) => (Math.hypot(c.x - p().x, c.z - p().z) < Math.hypot(m.x - p().x, m.z - p().z) ? c : m));
        const kind = Math.hypot(cell.x - p().x, cell.z - p().z) > 14 ? 'elsewhere' : cell.kind === 'shops' && cell.full < 0.06 ? 'hill shops' : cell.kind;
        byKind.set(kind, [...(byKind.get(kind) ?? []), n]);
      }
    }
  }
  console.log(`${view.name.padEnd(13)} | ${got.map((g) => f1(mean(g))).join(' | ')} | ${f1(mean(all))}`);
}
console.log('settled, by the kind of pavement he is on (mean; share of seconds with nobody; seconds): ' + [...byKind].map(([k, v]) => `${k} ${f1(mean(v))} (${((100 * v.filter((n) => n === 0).length) / v.length).toFixed(0)} %, ${v.length})`).join(' | '));
console.log(`out of doors ${(came / minutes).toFixed(1)} a minute, in at doors ${(went / minutes).toFixed(1)}`);

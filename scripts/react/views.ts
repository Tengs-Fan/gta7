// How many people a player sees on the pavements: from eight fixed places (scripts/playtests/streetViews.mjs) down the
// street, within the camera's picture and SEEN m, nothing solid between. On arriving, and on average over a minute of
// standing there; the crowd in all and how much of it is in view; how many walk or stand together in twos and threes.
//
//   npx tsx scripts/react/views.ts [--seeds 1,2,3,4] [--hours 12,20,4] [--far 90] [--rain 1]

// @ts-ignore: a plain module of the playtests
import { standOf, VIEWS } from '../playtests/streetViews.mjs';
import type { Character } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { arg, DT, f1, footCam, gameSim, mean, nums, setOnFoot } from './common';

const seeds = nums(arg('seeds', '1,2,3,4'));
const far = Number(arg('far', '90'));
const rain = Number(arg('rain', '0'));
/** Half the picture's width (16:9 at the camera's 68 degrees). */
const HALF = Math.atan(Math.tan((34 * Math.PI) / 180) * (16 / 9));

for (const hour of nums(arg('hours', '12,20,4'))) {
  console.log(`${hour} h | people in view on arriving / over a minute (fewest to most) | on foot in all, share in view | in company`);
  for (const view of VIEWS) {
    const first: number[] = [];
    const over: number[] = [];
    const all: number[] = [];
    const paired: number[] = [];
    for (const seed of seeds) {
      const sim = gameSim(seed, hour);
      sim.missions.noBust = true;
      sim.cheats.godMode = true;
      if (rain) Object.defineProperty(sim.weather.state, 'rain', { get: () => rain, set: () => {} });
      const at = standOf(sim.world.walk, view);
      setOnFoot(sim, at.x, at.z);
      const look = () => footCam(sim, at.yaw, {}, neutralInput());
      sim.update(DT, look());
      sim.populate();
      const count = () => {
        const p = sim.player.pos;
        const cam = { x: p.x - Math.sin(at.yaw) * 3.5, y: p.y + 2.1, z: p.z - Math.cos(at.yaw) * 3.5 };
        const out = sim.characters.filter((c) => c !== sim.player && !c.removed && c.alive && !c.vehicle);
        const seen = (c: Character) => {
          const [dx, dz] = [c.pos.x - cam.x, c.pos.z - cam.z];
          const off = Math.atan2(dx, dz) - at.yaw;
          return Math.hypot(dx, dz) < far && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < HALF && sim.world.lineOfSight(cam.x, cam.y, cam.z, c.pos.x, c.pos.y + 1, c.pos.z);
        };
        const inView = out.filter(seen);
        all.push(out.length);
        // Near someone going the same way at the same pace, or standing with them.
        paired.push(out.filter((c) => out.some((o) => o !== c && Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z) < 1.5 && Math.hypot(o.vel.x - c.vel.x, o.vel.z - c.vel.z) < 0.3)).length);
        return inView.length;
      };
      first.push(count());
      for (let i = 1; i <= 60 * 60; i++) {
        sim.update(DT, look());
        if (i % 300 === 0) over.push(count());
      }
    }
    console.log(`${view.name.padEnd(13)} | ${f1(mean(first))} / ${f1(mean(over))} (${Math.min(...over)} to ${Math.max(...over)}) | ${f1(mean(all))}, ${((100 * mean(over)) / mean(all)).toFixed(0)} % | ${f1(mean(paired))}`);
  }
}

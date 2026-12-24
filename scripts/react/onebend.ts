// One stretch of street without a junction, the tightest bends of the bent city against straight lanes of the grid: how
// hard the ordinary drivers brake there (1) alone, (2) for a car that stands round the bend, (3) behind a car that slows
// down and stops in it, (4) with people standing on the pavements along it, where nothing is in anybody's way.
//
//   npx tsx scripts/react/onebend.ts [--plan bend|grid] [--lanes 12] [--straight]
// (--straight: its straightest lanes instead, to compare with.)

import type { Vehicle } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import { type Lane, laneAlong, laneDX, laneDZ, laneHeading, laneX, laneZ } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { GRID_PLAN } from '../../src/world/streets';
import { arg, DT, f1, mean } from './common';

const plan = arg('plan', 'bend');
const count = Number(arg('lanes', '12'));
const world = new StaticWorld(undefined, plan === 'bend' ? streetPlan() : GRID_PLAN);

/** Where in its middle part (30 m from its start, 45 m from its end) a lane turns most within 24 m, and by how much. */
function bend(l: Lane): { s: number; by: number } {
  let best = { s: l.length / 2, by: 0 };
  for (let s = 30; s < l.length - 45; s += 2) {
    const d = laneHeading(l, s + 12) - laneHeading(l, s - 12);
    const by = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    if (by > best.by) best = { s, by };
  }
  return best;
}
const lanes = world.roads.gridLanes
  .filter((l) => l.length > 95)
  .map((l) => ({ l, ...bend(l) }))
  .sort((a, b) => (process.argv.includes('--straight') ? a.by - b.by : b.by - a.by) || a.l.id - b.l.id)
  .slice(0, count);

const rows: Record<string, { worst: number[]; low: number[]; near: number[] }> = {};
for (const what of ['alone', 'a car stands round the bend', 'behind one who stops in it', 'people on the pavements'] as const) {
  const row = (rows[what] = { worst: [], low: [], near: [] });
  for (const { l, s } of lanes) {
    for (let head = 0; head < 4; head++) {
      const sim = new Sim({ world, ambient: false, police: false, streetCrime: true, seed: 1 });
      sim.cheats.godMode = true;
      world.roads.clearSignalHolds();
      const put = (at: number, driven: boolean): Vehicle => {
        const v = sim.spawnVehicle('sedan', laneX(l, at), laneZ(l, at), laneHeading(l, at));
        v.owner = 'traffic';
        v.persistent = true;
        if (driven) {
          sim.addDriver(v, 'civilian', 'traffic');
          v.ai!.setLane(l, at);
          v.vel.x = laneDX(l, at) * l.speedLimit * 0.7;
          v.vel.z = laneDZ(l, at) * l.speedLimit * 0.7;
        }
        return v;
      };
      // (A few drivers of different temperaments: the id at the wheel decides.)
      for (let i = 0; i < head * 3; i++) sim.removeCharacter(sim.spawnCharacter('civilian', 0, 0));
      const start = Math.max(6, s - 45);
      let lead: Vehicle | null = null;
      if (what === 'a car stands round the bend') {
        lead = put(s + 14, true);
        lead.vel.x = lead.vel.z = 0;
      } else if (what === 'behind one who stops in it') lead = put(Math.min(start + 16, s), true);
      if (what === 'people on the pavements') {
        for (let at = s - 20; at < s + 34; at += 4) {
          const [dx, dz] = [laneDX(l, at), laneDZ(l, at)];
          for (const side of [1, -1]) {
            // (The first ground beside the road, half a metre on.)
            for (let q = 1; q < 30; q += 0.25) {
              const [x, z] = [laneX(l, at) - dz * side * q, laneZ(l, at) + dx * side * q];
              if (world.isOnRoad(x, z)) continue;
              sim.spawnCharacter('civilian', x - dz * side * 0.5, z + dx * side * 0.5);
              break;
            }
          }
        }
      }
      const v = put(start, true);
      let [last, worst, low, near] = [v.forwardSpeed, 0, Infinity, Infinity];
      for (let f = 0; f < 60 * 14; f++) {
        // (He stands, or rolls on at 7 m/s and stops a little past the bend's middle.)
        if (lead && (what === 'a car stands round the bend' || laneAlong(l, lead.pos.x, lead.pos.z) > s - 4)) lead.ai!.maxSpeed = 0;
        else if (lead) lead.ai!.maxSpeed = 7;
        sim.update(DT, neutralInput());
        if (lead) near = Math.min(near, Math.hypot(lead.pos.x - v.pos.x, lead.pos.z - v.pos.z) - lead.halfL - v.halfL);
        const at = laneAlong(l, v.pos.x, v.pos.z);
        // (Once he stands it is over: later he backs up and goes round.)
        if (v.forwardSpeed < 0.3 || v.ai!.currentLane() !== l || at > l.length - 38) break;
        if (f % 6) continue;
        if (f > 12) worst = Math.max(worst, (last - v.forwardSpeed) / 0.1);
        if (at > s - 25 && at < s + 20) low = Math.min(low, v.forwardSpeed);
        last = v.forwardSpeed;
      }
      row.worst.push(worst);
      row.low.push(low);
      row.near.push(near);
    }
  }
}
console.log(`${plan}: ${lanes.length} lanes, turning ${lanes.map((o) => `${((o.by * 180) / Math.PI).toFixed(0)}`).join(' ')} degrees within 24 m`);
for (const [what, r] of Object.entries(rows)) console.log(`${what}: hardest braking ${f1(mean(r.worst))} m/s2 on average, at most ${f1(Math.max(...r.worst))}, over 6 in ${r.worst.filter((x) => x > 6).length} of ${r.worst.length}; slowest in the bend ${f1(mean(r.low.filter(Number.isFinite)))} m/s${r.near.some(Number.isFinite) ? `; nearest bumper to bumper ${f1(Math.min(...r.near))} m, ${f1(mean(r.near))} on average` : ''}`);

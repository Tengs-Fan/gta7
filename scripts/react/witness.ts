// Somebody who saw a crime and phones it in: how long until he has the phone out, how far from the culprit he is then,
// whether something stands between them, whether he has turned round, and when the call gets through.
//
//   npx tsx scripts/react/witness.ts [--seeds 1,2,...]

import { neutralInput } from '../../src/sim/input';
import { arg, DT, f1, footCam, gameSim, median, nums, setOnFoot } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6,7,8,9,10,11,12'));
const SPOTS = [[-44.8, -278.2], [-226, 11], [88, -218], [-14, 218]] as const;
for (const what of ['shot', 'punch'] as const) {
  const out: number[] = [];
  const far: number[] = [];
  const through: number[] = [];
  let calls = 0;
  let near = 0;
  let hidden = 0;
  let facing = 0;
  let stood = 0;
  let lost = 0;
  for (const seed of seeds) for (const [x, z] of SPOTS) {
    const sim = gameSim(seed);
    setOnFoot(sim, x, z);
    sim.populate();
    const p = sim.player;
    p.health = 1e6;
    const still = () => footCam(sim, 0, {}, neutralInput());
    for (let t = 0; t < 3; t += DT) sim.update(DT, still());
    if (what === 'shot') sim.events.emit('weaponFired', { shooter: p, weapon: 'pistol', x: p.pos.x, y: 1.4, z: p.pos.z, dx: 0, dy: 0, dz: 1, pellets: 1 });
    sim.witnesses.witnessed(what === 'shot' ? 'gunfire' : 'assault', p.pos.x, p.pos.z, sim.players[0]!);
    const call = sim.witnesses.log[0];
    if (!call) continue;
    calls++;
    const c = call.caller;
    let rang = false;
    for (let t = 0; t < 16 && call.state === 'calling'; t += DT) {
      if (!rang && c.phoneTimer > 0) {
        rang = true;
        const d = Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z);
        const behind = !sim.world.lineOfSight(c.pos.x, c.pos.y + 1.5, c.pos.z, p.pos.x, p.pos.y + 1.6, p.pos.z);
        out.push(sim.time - call.at);
        far.push(d);
        if (behind) hidden++;
        if (d < 24 && !behind) near++;
        for (let k = 0; k < 60 && call.state === 'calling'; k++) sim.update(DT, still());
        t += 1;
        if (c.speed < 0.3) stood++;
        if (Math.cos(c.heading - Math.atan2(p.pos.x - c.pos.x, p.pos.z - c.pos.z)) > 0.7) facing++;
      }
      sim.update(DT, still());
    }
    if (call.state === 'reported') through.push(call.endedAt - call.at);
    else lost++;
  }
  console.log(`${what.padEnd(5)} | ${calls} calls: phone out ${f1(median(out))} s after (${f1(Math.min(...out))} to ${f1(Math.max(...out))}), ${f1(median(far))} m off (${f1(Math.min(...far))} to ${f1(Math.max(...far))}), behind something ${hidden}, in the open nearer than 24 m ${near} | a second later stands ${stood}, faces him ${facing} | gets through ${f1(median(through))} s after (${f1(Math.min(...through))} to ${f1(Math.max(...through))}), not at all ${lost}`);
}

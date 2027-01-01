// Opt-in CPU count, run with node --import tsx scripts/playtests/cedarTraffic.ts [minutes] [hour].
// Stands at the busy corners of both cities and counts cars, people, jams and crashes.
import { Sim } from '../../src/sim/sim';
import { neutralInput } from '../../src/sim/input';

const minutes = Number(process.argv[2] ?? 3);
const hour = Number(process.argv[3] ?? 13);
const SPOTS: Array<[name: string, x: number, z: number, lookX: number, lookZ: number]> = [
  ['Saint-Azur avenue', 3, -184, 3, 0], ['Saint-Azur harbour', 61, 293, 60, 400],
  ['Promenade', -3805, -35, -3800, 60], ['Cedar St', -3515, 32, -3509, 200], ['Inlet St', -3598, 23.5, -3400, 17],
  ['Pender', -3372, -25, -3262, -24], ['Kiln Point', -3317, 399, -3400, 403], ['Southbank market', -3545, 759.6, -3440, 760],
  ['Cordage', -3535, 846.5, -3440, 850], ['Main St', -3042.5, 790, -3043, 847],
  ['Expo', -3264, 398.5, -3222, 400],
];
const only = process.argv[4];
for (const [name, x, z, lx, lz] of SPOTS) {
  if (only && !name.includes(only)) continue;
  const sim = new Sim({ startHour: hour, ambient: true, police: true, serviceVehicles: true, streetCrime: true, seed: 7 });
  sim.clock.rate = 0;
  sim.weather.override('clear', 0);
  sim.player.pos.x = x;
  sim.player.pos.z = z;
  sim.player.pos.y = sim.world.groundHeight(x, z) + 0.05;
  const yaw = Math.atan2(lx - x, lz - z);
  sim.player.heading = yaw;
  const input = { ...neutralInput(), cameraYaw: yaw };
  sim.update(1 / 30, input);
  sim.populate();
  let crashes = 0, hard = 0;
  sim.events.on('impact', (e: { strength: number; vehicle?: { driver: unknown; owner: string } }) => {
    if (e.vehicle?.owner !== 'traffic') return;
    crashes++;
    if (e.strength > 3) hard++;
  });
  const cars = [0, 0, 0], people = [0, 0, 0];
  let samples = 0, longest = 0, moving = 0;
  const stuck = new Set<number>();
  for (let i = 0; i < minutes * 60 * 30; i++) {
    sim.player.health = 100;
    sim.update(1 / 30, input);
    if (i % 30 || i < 30 * 30) continue;
    samples++;
    for (const v of sim.vehicles) {
      if (v.removed || v.owner !== 'traffic' || !v.driver) continue;
      const d = Math.hypot(v.pos.x - x, v.pos.z - z);
      [40, 80, 150].forEach((r, k) => { if (d < r) cars[k]!++; });
      if (d < 150 && Math.hypot(v.vel.x, v.vel.z) > 0.5) moving++;
      longest = Math.max(longest, v.stuckTime);
      if (v.stuckTime > 45) {
        if (!stuck.has(v.id)) console.log(`  ${v.kind} stands at ${v.pos.x.toFixed(1)}, ${v.pos.z.toFixed(1)} heading ${v.heading.toFixed(2)} after ${(i / 30).toFixed(0)} s, held by ${v.ai?.heldUpBy?.kind ?? 'nobody'}`);
        stuck.add(v.id);
      }
    }
    for (const c of sim.characters) {
      if (c.removed || c.isPlayer || c.vehicle || c.owner !== 'ped') continue;
      const d = Math.hypot(c.pos.x - x, c.pos.z - z);
      [40, 80, 150].forEach((r, k) => { if (d < r) people[k]!++; });
    }
  }
  const mean = (a: number[]) => a.map((n) => (n / samples).toFixed(1)).join(' / ');
  console.log(`${name.padEnd(19)} cars ${mean(cars)} (moving ${(moving / samples).toFixed(1)})  people ${mean(people)}  stuck>45s ${stuck.size} cars, longest ${longest.toFixed(0)} s  impacts ${crashes} (hard ${hard})`);
}

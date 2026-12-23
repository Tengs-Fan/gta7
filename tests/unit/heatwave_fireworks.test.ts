// Heatwave's vans are full of fireworks: a burnt one goes up over the city in front of the player, the last one loses
// its load out of its back at whoever chases it, nobody is hurt by any of it, and Dex explains himself on the phone.

import { describe, expect, it } from 'vitest';
import type { SimEvents } from '../../src/sim/events';
import type { Sim } from '../../src/sim/sim';
import { missionSpots } from '../../src/sim/missions/spots';
import { FX_BUDGETS } from '../../src/render/fx/budget';
import { Fireworks } from '../../src/render/fx/fireworks';
import { makeSim, step } from './helpers';
import { active, startAtMarker, stepUntil } from './story2_helpers';

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

function start(): { sim: Sim; rockets: Array<SimEvents['firework']>; said: string[] } {
  const sim = makeSim({ ambient: false, police: false });
  for (const d of ['wheels', 'delivery', 'repo', 'loose_lips']) sim.progress.markDone(d);
  sim.cheats.godMode = true;
  step(sim, 0.1);
  const rockets: Array<SimEvents['firework']> = [];
  const said: string[] = [];
  sim.events.on('firework', (e) => rockets.push(e));
  sim.events.on('subtitle', (e) => e.text && said.push(`${e.speaker}: ${e.text}`));
  startAtMarker(sim, 'heatwave');
  stepUntil(sim, () => (sim.missions.active?.objectiveText ?? '').startsWith('Destroy the vans'), 25);
  return { sim, rockets, said };
}
const vanAt = (sim: Sim, i: number) => active(sim).vehicles.find((o) => o.kind === 'van' && dist(o.pos, missionSpots(sim.world).vans[i]!) < 3)!;

describe('Heatwave: the fireworks', () => {
  it('begins as a scene with Dex, and a burnt van goes up in front of the player', () => {
    const { sim, rockets, said } = start();
    expect(said.filter((l) => l.startsWith('Dex Moreau: '))).toHaveLength(2);
    expect(rockets).toHaveLength(0);
    const v = vanAt(sim, 0);
    // From across the street.
    const p = sim.player;
    p.pos.x = v.pos.x + 25;
    p.pos.z = v.pos.z;
    const health = sim.vehicles.filter((o) => o !== v && dist(o.pos, v.pos) > 12).map((o) => o.health);
    sim.combat.damageVehicle(v, 99999, p, 'explosion');
    step(sim, 24);
    expect(rockets).toHaveLength(22);
    const high = rockets.filter((r) => r.size === 1);
    expect(high.length).toBeGreaterThan(10);
    for (const r of high) {
      expect(r.ty - r.y).toBeGreaterThan(15);
      // In the picture of a car's camera that far off.
      expect(Math.atan2(r.ty, Math.hypot(r.tx - p.pos.x, r.tz - p.pos.z))).toBeLessThan(0.42);
      // Past the van from where he stands.
      expect(r.tx).toBeLessThan(v.pos.x);
    }
    expect(sim.vehicles.filter((o) => o !== v && dist(o.pos, v.pos) > 12).map((o) => o.health)).toEqual(health);
    expect(said.filter((l) => l.startsWith('Dex Moreau (phone)')).some((l) => l.includes('fireworks'))).toBe(true);
  });

  it('the last van fires its load at whoever is behind it, and hurts nobody', () => {
    const { sim, rockets, said } = start();
    for (const i of [0, 1]) {
      sim.combat.damageVehicle(vanAt(sim, i), 99999, sim.player, 'explosion');
      step(sim, 0.2);
    }
    const last = active(sim).vehicles.find((o) => o.kind === 'van' && !o.destroyed)!;
    stepUntil(sim, () => !!last.driver, 2);
    // The first two are done with theirs.
    step(sim, 30);
    rockets.length = 0;
    sim.cheats.godMode = false;
    sim.player.health = 100;
    for (const g of sim.characters) if (g.role === 'gang') g.inventory.current = 'fists';
    for (let t = 0; t < 12; t += 0.1) {
      sim.player.pos.x = last.pos.x - Math.sin(last.heading) * 30;
      sim.player.pos.z = last.pos.z - Math.cos(last.heading) * 30;
      step(sim, 0.1);
    }
    expect(rockets.length).toBeGreaterThan(5);
    // Before his eyes: low, and nearer the van than he is.
    for (const r of rockets) {
      expect(r.ty - r.y).toBeLessThan(12);
      expect(Math.hypot(r.tx - r.x, r.tz - r.z)).toBeLessThan(20);
    }
    expect(said.some((l) => l.includes('shooting my own birthday'))).toBe(true);
    expect(sim.player.health).toBe(100);
  });

  it('a burst is a few dozen particles, fewer on a lower tier, and leaves smoke to be seen by day', () => {
    const drawn = (scale: number, size = 1) => {
      let [stars, solid, smoke, widest] = [0, 0, 0, 0];
      const f = new Fireworks({ star: (...a) => (stars++, a[10] && solid++), smoke: (...a) => (smoke++, (widest = Math.max(widest, a[8]))) });
      f.scale = scale;
      f.launch({ x: 0, y: 1, z: 0, tx: 40, ty: 40, tz: 0, flight: 1.4, color: 0xff0000, size });
      for (let t = 0; t < 3; t += 1 / 60) f.update(1 / 60);
      expect(f.count).toBe(0);
      return { stars, solid, smoke, widest };
    };
    const high = drawn(1);
    const medium = drawn(FX_BUDGETS.medium.sparks / FX_BUDGETS.high.sparks);
    console.log('[fireworks]', high, medium);
    expect(high.stars + high.smoke).toBeLessThan(400);
    expect(medium.stars + medium.smoke).toBeLessThan(high.stars + high.smoke);
    expect(high.solid).toBeGreaterThan(60);
    expect(high.smoke).toBeGreaterThan(30);
    // The small ones off the fleeing van burst before a windscreen: nothing but their thin trail to see through.
    expect(drawn(1, 0.35).widest).toBeLessThan(0.5);
  });
});

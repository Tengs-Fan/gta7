// The drives of the middle of the story (Heatwave's three vans, the way to Showroom Condition's car), driven by a bot at
// a player's pace: somebody rings or something happens before any of them is LONGEST s of nothing.
import { describe, expect, it } from 'vitest';
import { TIBURONES } from '../../src/sim/missions/helpers';
import { car, driveTo, idle, Listener, LONGEST } from './drive_listener';
import { teleport } from './helpers';
import { gameSim } from './story2_bots';

describe('the drives of the middle of the story', () => {
  it('Heatwave: from Dex to each van in turn', () => {
    for (const seed of [1, 2, 3]) {
      const sim = gameSim('heatwave', seed);
      sim.cheats.godMode = sim.cheats.neverWanted = true;
      const from = sim.world.layout.pois.find((p) => p.id === 'dex')!;
      teleport(sim, from.x, from.z);
      sim.missions.start('heatwave');
      idle(sim, () => (sim.missions.active!.objectiveText ?? '').startsWith('Destroy'), 40);
      const ear = new Listener(sim);
      sim.events.on('big', (e) => ear.lines.push(`${sim.time.toFixed(0)} CARD ${e.text} ${e.sub}`));
      const v = car(sim, sim.player.pos.x, sim.player.pos.z);
      for (let left = 3; left > 0; left--) {
        expect(sim.missions.active, ear.lines.join('\n')).not.toBeNull();
        const vans = sim.missions.active!.vehicles.filter((o) => o.kind === 'van' && o.color === TIBURONES && !o.destroyed);
        expect(vans).toHaveLength(left);
        const d = (o: { pos: { x: number; z: number } }) => Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z);
        const next = vans.reduce((a, b) => (d(b) < d(a) ? b : a));
        // (The last one runs for it, and this bot keeps to the speed limit: a stretch of the chase will do.)
        driveTo(sim, v, next.pos, 35, ear, left === 1 ? 45 : 150);
        sim.combat.damageVehicle(next, 99999, sim.player, 'explosion');
        // (The bot does not run from the police: they lose interest.)
        for (let t = 0; t < 2; t += 1 / 60) {
          sim.wanted.clear();
          sim.update(1 / 60, { ...sim.lastInput });
        }
      }
      console.log(`[middle] heatwave ${seed}: longest ${ear.longest.toFixed(0)} s, ${ear.where}\n  ${ear.lines.join('\n  ')}`);
      expect(ear.longest, ear.where).toBeLessThan(LONGEST);
    }
  }, 240_000);

  it("Showroom Condition: from Vera's to the car", () => {
    for (const seed of [1, 2, 3]) {
      const sim = gameSim('showroom', seed);
      sim.cheats.godMode = sim.cheats.neverWanted = true;
      const from = sim.world.layout.pois.find((p) => p.id === 'vera')!;
      teleport(sim, from.x, from.z);
      sim.missions.start('showroom');
      idle(sim, () => sim.missions.active!.objectiveText === 'Steal the yellow Nightjar GT', 40);
      const ear = new Listener(sim);
      const v = car(sim, sim.player.pos.x, sim.player.pos.z);
      const said: string[] = [];
      sim.events.on('subtitle', (e) => said.push(e.speaker));
      const target = sim.missions.active!.vehicles.find((o) => o.kind === 'sports')!;
      expect(driveTo(sim, v, target.pos, 25, ear)).toBe(true);
      // He is asleep until his car moves.
      expect(said).not.toContain('The Owner');
      console.log(`[middle] showroom ${seed}: longest ${ear.longest.toFixed(0)} s, ${ear.where}\n  ${ear.lines.join('\n  ')}`);
      expect(ear.longest, ear.where).toBeLessThan(LONGEST);
    }
  }, 240_000);
});

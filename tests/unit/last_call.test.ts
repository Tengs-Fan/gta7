// Last Call's two set pieces, which the player brings about at the wheel, its checkpoints past them, and how it ends.
import { describe, expect, it } from 'vitest';
import { bennySpared, setBennySpared } from '../../src/sim/missions/benny';
import { chapter2Spots } from '../../src/sim/missions/spots';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import type { Sim } from '../../src/sim/sim';
import { input, makeSim, step, teleport } from './helpers';
import { active, enterVehicle, objectiveIs, parkAt, startAtMarker, stepUntil, storySim } from './story2_helpers';

/** With the ledger in the getaway car, the alarm ringing; what is said is in `said`. */
function out(): { sim: Sim; said: string[] } {
  const sim = storySim('last_call');
  sim.missions.noBust = true;
  const said: string[] = [];
  sim.events.on('subtitle', (e) => e.text && said.push(`${e.speaker}: ${e.text}`));
  startAtMarker(sim, 'last_call');
  stepUntil(sim, objectiveIs(sim, 'Steal the evidence box from the SAPD impound lot'), 30);
  const ev = chapter2Spots(sim.world).evidence;
  teleport(sim, ev.x, ev.z);
  stepUntil(sim, objectiveIs(sim, /^Get to Vera's Thunderhoof/), 3);
  enterVehicle(sim, active(sim).vehicles.find((v) => v.kind === 'muscle')!);
  stepUntil(sim, objectiveIs(sim, /^Break out/), 3);
  sim.police.dismissAll();
  return { sim, said };
}

/** Over the causeway westbound at 25 m/s, with `behind` police cars on his tail (m behind him each). */
function cross(sim: Sim, behind: number[]) {
  const { causeway } = chapter2Spots(sim.world);
  const lane = sim.roads.nearestLane(causeway.x + 200, causeway.z - 2, -Math.PI / 2).lane;
  let x = causeway.x + 240;
  const units = behind.map(() => sim.police.spawnUnit('police', true)!);
  for (const v of units) v.heading = -Math.PI / 2;
  for (let t = 0; t < 16; t += 1 / 60) {
    x -= 25 / 60;
    parkAt(sim, x, lane.sz, -Math.PI / 2);
    sim.player.vehicle!.vel.x = -25;
    // (On his tail until the road is shut; after that they are on their own.)
    if (x > causeway.x - 20) units.forEach((v, i) => ((v.pos.x = x + behind[i]!), (v.pos.z = lane.sz), (v.vel.x = -25), (v.vel.z = 0)));
    sim.update(1 / 60, input());
  }
  return { units, causeway };
}

describe('Last Call on the road', () => {
  it('Lou pulls the bus across the causeway behind him, and whoever was after him stays there', () => {
    const { sim, said } = out();
    const { units, causeway } = cross(sim, [45, 60, 80]);
    const bus = active(sim).vehicles.find((v) => v.kind === 'bus')!;
    expect(Math.abs(Math.cos(bus.heading))).toBeGreaterThan(0.99);
    expect(Math.abs(bus.pos.x - causeway.x)).toBeLessThan(1);
    expect(bus.driver?.contact).toBe('lou');
    expect(said.some((l) => /^Mama Lou.*There you are/.test(l))).toBe(true);
    expect(said.some((l) => /^Mama Lou.*Oh no/.test(l))).toBe(true);
    expect(active(sim).checkpointReached).toBe(2);
    expect(sim.police.chasers()).toEqual([]);
    const { crate } = chapter2Spots(sim.world);
    const x = sim.player.vehicle!.pos.x;
    step(sim, 15);
    // Still wanted, nobody new, and the three of them behind the bus.
    expect(sim.wanted.level).toBeGreaterThanOrEqual(3);
    expect(sim.police.chasers()).toEqual([]);
    for (const v of units) if (!v.removed) expect(v.pos.x).toBeGreaterThan(causeway.x);
    expect(crate.x).toBeLessThan(x);
  });

  it('half the road is shut before he is there, and the half he drives on is not', () => {
    const { sim } = out();
    const { causeway } = chapter2Spots(sim.world);
    let noses = 0;
    for (let x = causeway.x + 240; x > causeway.x - 14; x -= 30 / 60) {
      parkAt(sim, x, causeway.z - 3, -Math.PI / 2);
      sim.player.vehicle!.vel.x = -30;
      sim.update(1 / 60, input());
      const bus = active(sim).vehicles.find((v) => v.kind === 'bus');
      if (!bus) continue;
      const nose = bus.pos.z + Math.cos(bus.heading) * bus.halfL;
      expect(nose).toBeGreaterThan(causeway.z - 0.9);
      if (x < causeway.x + 25) noses = nose;
    }
    expect(noses).toBeLessThan(causeway.z + 1.5);
    expect(sim.player.vehicle!.health).toBe(sim.player.vehicle!.spec.health);
  });

  it('she says so when there was nobody to stop', () => {
    const { sim, said } = out();
    sim.ambient = false;
    cross(sim, []);
    step(sim, 1);
    expect(said.some((l) => /Nobody behind you/.test(l))).toBe(true);
    expect(said.some((l) => /Oh no/.test(l))).toBe(false);
  });

  it("the helicopter, kept over Dex's crate, has had enough and none comes back", () => {
    const { sim, said } = out();
    const { overCauseway, crate } = chapter2Spots(sim.world);
    parkAt(sim, overCauseway.x, overCauseway.z, overCauseway.heading);
    sim.ambient = true;
    stepUntil(sim, () => sim.helis.length > 0, 5);
    expect(active(sim).objectiveText).toMatch(/^Slow down by Dex's crate/);
    expect(active(sim).markers[0]!.label).toBe("Dex's crate");
    let rockets = 0;
    sim.events.on('firework', () => rockets++);
    // Short of it: the helicopter comes down before him, low over the crate's side of the road.
    parkAt(sim, -1332, crate.z - 38, 0);
    stepUntil(sim, () => sim.police.heliOrder === 'gone', 20, () => {
      const [o, ground] = [sim.helis[0]!, sim.world.groundHeight(-1320, crate.z)];
      if (rockets === 1) expect(o.pos.y - ground).toBeLessThan(24);
      if (rockets === 1) expect(o.pos.z).toBeGreaterThan(crate.z - 38 + 15);
    });
    expect(rockets).toBeGreaterThan(3);
    expect(said.some((l) => /^Dex Moreau.*Happy New Year/.test(l))).toBe(true);
    const h = sim.helis[0]!;
    expect(h.destroyed).toBe(false);
    expect(h.health).toBeLessThan(700);
    expect(active(sim).objectiveText).toMatch(/^Break out/);
    stepUntil(sim, () => h.removed, 40);
    step(sim, 10);
    expect(sim.helis.filter((o) => !o.removed)).toEqual([]);
    expect(sim.wanted.level).toBeGreaterThanOrEqual(3);
    sim.missions.abandon();
    step(sim, 0.1);
    expect(sim.police.heliOrder).toBe('free');
    expect(sim.police.shutUntil).toBe(-Infinity);
  });
});

describe("Benny's fate", () => {
  it('is kept in the save, and a save without it is one in which nobody let him go', () => {
    const sim = makeSim({ ambient: false });
    expect(bennySpared(sim)).toBe(false);
    expect(serializeExt(sim) ?? {}).not.toHaveProperty('bennySpared');
    setBennySpared(sim, true);
    const kept = parseExt(JSON.parse(JSON.stringify(serializeExt(sim))));
    const next = makeSim({ ambient: false });
    applyExt(next, kept);
    expect(bennySpared(next)).toBe(true);
    applyExt(next, parseExt({ bennySpared: 'yes' }));
    expect(parseExt({ bennySpared: 'yes' })).toEqual({});
  });

  it('the three wait at the lake wherever in the valley he lost the police', () => {
    const sim = storySim('last_call');
    startAtMarker(sim, 'last_call');
    stepUntil(sim, objectiveIs(sim, 'Steal the evidence box from the SAPD impound lot'), 30);
    const s = chapter2Spots(sim.world);
    teleport(sim, s.evidence.x, s.evidence.z);
    stepUntil(sim, objectiveIs(sim, /^Get to Vera's Thunderhoof/), 3);
    enterVehicle(sim, active(sim).vehicles.find((v) => v.kind === 'muscle')!);
    stepUntil(sim, objectiveIs(sim, /^Break out/), 3);
    parkAt(sim, s.passMouth.x, s.passMouth.z, s.passMouth.heading);
    stepUntil(sim, objectiveIs(sim, 'Lose the cops in Les Collines Valley'), 2);
    sim.cheats.neverWanted = true;
    sim.police.dismissAll();
    sim.wanted.clear();
    stepUntil(sim, objectiveIs(sim, 'Drive down to the dock on Lake Collines'), 5);
    expect(sim.distToPlayer(s.lakeside.x, s.lakeside.z)).toBeGreaterThan(380);
    step(sim, 5);
    parkAt(sim, s.lake.x, s.lake.z);
    stepUntil(sim, () => !!sim.missions.scene, 5);
    expect(sim.missions.scene!.guests.length).toBe(2);
  });

  it('spared, he rings on the way to the lake, and Vera has something to say about it', () => {
    const sim = storySim('last_call');
    setBennySpared(sim, true);
    const said: string[] = [];
    sim.events.on('subtitle', (e) => e.text && said.push(`${e.speaker}: ${e.text}`));
    startAtMarker(sim, 'last_call');
    stepUntil(sim, objectiveIs(sim, 'Steal the evidence box from the SAPD impound lot'), 30);
    const s = chapter2Spots(sim.world);
    teleport(sim, s.evidence.x, s.evidence.z);
    stepUntil(sim, objectiveIs(sim, /^Get to Vera's Thunderhoof/), 3);
    enterVehicle(sim, active(sim).vehicles.find((v) => v.kind === 'muscle')!);
    stepUntil(sim, objectiveIs(sim, /^Break out/), 3);
    parkAt(sim, s.passMouth.x, s.passMouth.z, s.passMouth.heading);
    stepUntil(sim, objectiveIs(sim, 'Lose the cops in Les Collines Valley'), 2);
    sim.police.dismissAll();
    parkAt(sim, -1990, -520);
    stepUntil(sim, objectiveIs(sim, 'Drive down to the dock on Lake Collines'), 150);
    step(sim, 40);
    expect(said.filter((l) => /^Benny Two-Tone \(phone\)/.test(l)).length).toBe(2);
    parkAt(sim, s.lake.x, s.lake.z);
    stepUntil(sim, () => !sim.missions.active, 60);
    expect(said.some((l) => /you put him on a bus/.test(l))).toBe(true);
    expect(said.some((l) => /line through his name/.test(l))).toBe(false);
    // They stay where they are until he has gone.
    const there = () => sim.characters.filter((c) => !c.removed && ['vera', 'lou', 'dex'].includes(c.contact)).length;
    step(sim, 2);
    expect(there()).toBe(3);
    teleport(sim, -1500, 300);
    step(sim, 1);
    expect(there()).toBe(0);
  });
});

// Who is out on which pavement (sim/pavements.ts, PedSystem): full streets of shops, quiet hills, a promenade for
// sunny days; nobody appears before the player's eyes; and people out together walk together.

import { describe, expect, it } from 'vitest';
import type { Character } from '../../src/sim/entities';
import { atWork, MOST, pavementCells, share } from '../../src/sim/pavements';
import type { Sim } from '../../src/sim/sim';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { input, makeSim, teleport, world } from './helpers';

const DT = 1 / 60;
const SHOPS = { x: 88, z: -218 };
const HILLS = { x: -193, z: -420 };

const folk = (sim: Sim): Character[] => sim.characters.filter((c) => c.owner === 'ped' && c.alive && !c.removed);

/** On the pavement nearest (x, z), looking along it. */
function street(at: { x: number; z: number }, over: Parameters<typeof makeSim>[0] = {}): { sim: Sim; look: () => ReturnType<typeof input> } {
  const sim = makeSim({ ambient: true, police: false, streetCrime: true, startHour: 12, seed: 5, ...over });
  const w = sim.world.walk;
  const mid = ([a, b]: [number, number]) => Math.hypot((w.nodes[a]!.x + w.nodes[b]!.x) / 2 - at.x, (w.nodes[a]!.z + w.nodes[b]!.z) / 2 - at.z);
  const [a, b] = w.walkEdges.reduce((m, e) => (mid(e) < mid(m) ? e : m));
  const [p, q] = [w.nodes[a]!, w.nodes[b]!];
  const yaw = Math.atan2(q.x - p.x, q.z - p.z);
  const [x, z] = [p.x + Math.sin(yaw) * 5, p.z + Math.cos(yaw) * 5];
  teleport(sim, x, z);
  const look = () => input({ cameraYaw: yaw, aimOrigin: { x: x - Math.sin(yaw) * 3.5, y: 2.2, z: z - Math.cos(yaw) * 3.5 }, aimDir: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) } });
  sim.update(DT, look());
  sim.populate();
  return { sim, look };
}
const before = (sim: Sim) => folk(sim).filter((c) => Math.hypot(c.pos.x - sim.player.pos.x, c.pos.z - sim.player.pos.z) < 45 && sim.isVisible(c.pos.x, c.pos.y + 1, c.pos.z)).length;

describe('the pavements', () => {
  it('fill by what stands on them, the hour and the rain', () => {
    const cells = pavementCells(world());
    for (const kind of ['shops', 'offices', 'homes', 'works', 'park', 'beach', 'coast'] as const) expect(cells.some((c) => c.kind === kind), kind).toBe(true);
    const busiest = (kind: string) => Math.max(...cells.filter((c) => c.kind === kind).map((c) => c.full));
    expect(busiest('shops')).toBeGreaterThan(3 * busiest('homes'));
    expect(share('beach', 13, 0)).toBeGreaterThan(8 * share('beach', 13, 1));
    expect(share('beach', 13, 0)).toBeGreaterThan(8 * share('beach', 4, 0));
    expect(share('shops', 12, 0)).toBeGreaterThan(share('shops', 12, 1));
    expect(share('offices', 12, 0)).toBeGreaterThan(3 * share('offices', 21, 0));
  });

  it('a street of shops at noon has many times the people of one in the hills, and never more than MOST in all', () => {
    const seen = [SHOPS, HILLS].map((at) => {
      const { sim, look } = street(at);
      let sum = 0;
      let n = 0;
      for (let t = 0; t < 40; t += DT) {
        sim.update(DT, look());
        if (sim.frame % 120 === 0) {
          sum += before(sim);
          n++;
          expect(folk(sim).length).toBeLessThanOrEqual(MOST + 6);
        }
      }
      return sum / n;
    });
    expect(seen[0]!).toBeGreaterThan(5);
    expect(seen[0]!).toBeGreaterThan(2.5 * seen[1]!);
  });

  it('nobody appears or goes before his eyes once he is there', () => {
    const { sim, look } = street(SHOPS);
    let known = new Set(folk(sim));
    let came = 0;
    let went = 0;
    for (let t = 0; t < 40; t += DT) {
      sim.update(DT, look());
      const now = new Set(folk(sim));
      for (const c of now) {
        if (known.has(c)) continue;
        came++;
        expect(sim.isVisible(c.pos.x, c.pos.y + 1, c.pos.z), `${c.id} at ${sim.time.toFixed(1)}`).toBe(false);
        expect(Math.hypot(c.pos.x - sim.player.pos.x, c.pos.z - sim.player.pos.z)).toBeGreaterThan(c.doorway ? 11 : 16);
      }
      for (const c of known) {
        if (now.has(c) || !c.removed || !c.alive) continue;
        went++;
        // (In at a door is an honest way to go, before his eyes and near him too.)
        if (c.doorway) continue;
        expect(Math.hypot(c.pos.x - sim.player.pos.x, c.pos.z - sim.player.pos.z), `${c.id} went at ${sim.time.toFixed(1)}`).toBeGreaterThan(25);
        expect(sim.isVisible(c.pos.x, c.pos.y, c.pos.z), `${c.id} went at ${sim.time.toFixed(1)}`).toBe(false);
      }
      known = now;
    }
    expect(came).toBeGreaterThan(5);
    expect(went).toBeGreaterThan(3);
  });

  it('people come out of the shops and go in, through no other wall, and a fright ends it on the pavement', () => {
    const { sim, look } = street(SHOPS);
    const [out, gone] = [new Set<Character>(), new Set<Character>()];
    let inWall = 0;
    for (let t = 0; t < 90; t += DT) {
      const doing = folk(sim).filter((c) => c.doorway);
      sim.update(DT, look());
      for (const c of doing) (c.removed ? gone : out).add(c);
      // (Nobody goes in through the shut leaf before his nose.)
      for (const c of doing) if (c.removed) expect(Math.hypot(c.pos.x - sim.player.pos.x, c.pos.z - sim.player.pos.z)).toBeGreaterThan(11);
      for (const c of folk(sim)) if (!c.doorway && c.seatProp < 0 && c.state === 'normal' && !sim.world.isFree(c.pos.x, c.pos.z, 0.05, true, true)) inWall++;
    }
    console.log(`[pavements] seen in doorways ${out.size}, in at the doors ${gone.size}`);
    expect(out.size - gone.size).toBeGreaterThan(8);
    expect(gone.size).toBeGreaterThan(2);
    expect(inWall).toBe(0);
    // Frightened in the doorway.
    let c: Character | undefined;
    for (let t = 0; t < 60 && !c; t += DT) {
      sim.update(DT, look());
      c = folk(sim).find((o) => o.doorway && !sim.world.isFree(o.pos.x, o.pos.z, 0.05, true, true));
    }
    expect(c).toBeDefined();
    sim.peds.flee(c!, sim.player.pos.x, sim.player.pos.z, sim.player);
    for (let i = 0; i < 3; i++) sim.update(DT, look());
    expect(c!.doorway).toBe(false);
    expect(sim.world.isFree(c!.pos.x, c!.pos.z, 0.2, true, true)).toBe(true);
  });

  it('those out together stay side by side', () => {
    const { sim, look } = street(SHOPS);
    let pairs = 0;
    let near = 0;
    for (let t = 0; t < 30; t += DT) {
      sim.update(DT, look());
      if (sim.frame % 30 !== 0 || t < 3) continue;
      for (const c of folk(sim)) {
        const l = c.brain?.mate ? sim.characters.find((o) => o.id === c.brain!.mate) : undefined;
        if (!l || l.speed < 0.8) continue;
        pairs++;
        if (Math.hypot(l.pos.x - c.pos.x, l.pos.z - c.pos.z) < 1.6) near++;
      }
    }
    expect(pairs).toBeGreaterThan(50);
    expect(near / pairs).toBeGreaterThan(0.85);
  });

  it('at the docks there are men at work, and hardly a stroller', () => {
    const { sim, look } = street({ x: -322, z: 178 });
    let [dockers, others] = [0, 0];
    for (let t = 0; t < 60; t += DT) {
      sim.update(DT, look());
      if (sim.frame % 60 !== 0) continue;
      for (const c of folk(sim)) {
        const b = c.brain!;
        if (b.fromNode < 0 || b.toNode < 0 || c.role !== 'civilian' || !atWork(sim.world, b.fromNode, b.toNode)) continue;
        if (b.docker) dockers++;
        else others++;
      }
    }
    console.log(`[pavements] at the docks: ${dockers} dockers' seconds, ${others} of others`);
    // (Two of them at any time; each box has its doors, and so a place to work, at one end only.)
    expect(dockers).toBeGreaterThan(120);
    expect(others).toBeLessThan(dockers * 0.15);
  });

  it.each([['grid', undefined], ['bend', streetPlan()]] as const)('nobody walks past the parapet of the canal bridges into the water (%s)', (_, plan) => {
    // (By a canal bridge's corner a dozen people a minute turn onto it; before they kept to their line, some stepped off the bank.)
    const sim = makeSim({ world: new StaticWorld(undefined, plan), ambient: true, police: false, startHour: 12, streetCrime: true, seed: 2 });
    sim.cheats.godMode = true;
    const n = sim.world.roads.node(3, 3);
    const kerb = sim.world.walk.nodes.reduce((m, o) => (Math.hypot(o.x - n.x, o.z - n.z) < Math.hypot(m.x - n.x, m.z - n.z) ? o : m));
    teleport(sim, kerb.x, kerb.z);
    sim.update(DT, input());
    sim.populate();
    for (let f = 0; f < 60 * 75; f++) {
      sim.update(DT, input());
      if (f % 15) continue;
      for (const c of sim.characters) if (c.owner === 'ped' && !c.removed && !c.vehicle && c !== sim.player) expect(sim.world.waterDepth(c.pos.x, c.pos.z)).toBeLessThanOrEqual(0);
    }
  });

  it('nobody out walking stands for good, whether against a wall or waiting for each other', () => {
    // (Some made for a corner straight from a shop's door, into the house beside it; and two pairs met at a kerb, each
    // waiting for the other to pass.)
    const sim = makeSim({ world: new StaticWorld(undefined, streetPlan()), ambient: true, police: false, startHour: 12, streetCrime: true, seed: 2 });
    sim.cheats.godMode = true;
    const n = sim.world.roads.node(6, 8);
    const kerb = sim.world.walk.nodes.reduce((m, o) => (Math.hypot(o.x - n.x, o.z - n.z) < Math.hypot(m.x - n.x, m.z - n.z) ? o : m));
    teleport(sim, kerb.x, kerb.z);
    sim.update(DT, input());
    sim.populate();
    const since = new Map<number, { x: number; z: number; at: number }>();
    let longest = 0;
    for (let f = 0; f < 60 * 110; f++) {
      sim.update(DT, input());
      if (f % 15) continue;
      for (const c of folk(sim)) {
        const b = c.brain!;
        const old = since.get(c.id);
        const free = b.mode === 'wander' && b.mate === 0 && c.act === 'none' && !c.vehicle && !c.doorway;
        if (!old || !free || Math.hypot(c.pos.x - old.x, c.pos.z - old.z) > 0.4) since.set(c.id, { x: c.pos.x, z: c.pos.z, at: sim.time });
        else longest = Math.max(longest, sim.time - old.at);
      }
    }
    expect(longest).toBeLessThan(10);
  });

  it('with the plan off, the crowd is the number it was', () => {
    const { sim, look } = street(HILLS);
    expect(folk(sim).length).toBeLessThan(35);
    sim.streetCrime.pavements = false;
    for (let t = 0; t < 20; t += DT) sim.update(DT, look());
    expect(folk(sim).length).toBeGreaterThan(50);
  });
});

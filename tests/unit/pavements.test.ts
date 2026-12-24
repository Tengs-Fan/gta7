// Who is out on which pavement (sim/pavements.ts, PedSystem): full streets of shops, quiet hills, a promenade for
// sunny days; nobody appears before the player's eyes; and people out together walk together.

import { describe, expect, it } from 'vitest';
import type { Character } from '../../src/sim/entities';
import { MOST, pavementCells, share } from '../../src/sim/pavements';
import type { Sim } from '../../src/sim/sim';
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
        expect(Math.hypot(c.pos.x - sim.player.pos.x, c.pos.z - sim.player.pos.z)).toBeGreaterThan(16);
      }
      for (const c of known) {
        if (now.has(c) || !c.removed || !c.alive) continue;
        went++;
        expect(sim.isVisible(c.pos.x, c.pos.y, c.pos.z), `${c.id} went at ${sim.time.toFixed(1)}`).toBe(false);
      }
      known = now;
    }
    expect(came).toBeGreaterThan(5);
    expect(went).toBeGreaterThan(3);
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

  it('with the plan off, the crowd is the number it was', () => {
    const { sim, look } = street(HILLS);
    expect(folk(sim).length).toBeLessThan(35);
    sim.streetCrime.pavements = false;
    for (let t = 0; t < 20; t += DT) sim.update(DT, look());
    expect(folk(sim).length).toBeGreaterThan(50);
  });
});

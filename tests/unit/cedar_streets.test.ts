// Cedar Harbour's streets: traffic and a crowd of a city's size, and pavements drawn exactly where one walks.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Sim } from '../../src/sim/sim';
import { pavementCells } from '../../src/sim/pavements';
import { frameAt, localX, localZ, worldX, worldZ } from '../../src/world/frame';
import { PIECE } from '../../src/world/country/streetFurniture';
import { CURB_H } from '../../src/world/constants';
import { cityRoadDistance, onDowntown, DOWNTOWN_RIM } from '../../src/world/country/downtown';
import { inSecondCity } from '../../src/world/country/westCity';
import { downtownPavement } from '../../src/render/country/harbour';
import { input, teleport, world } from './helpers';

const w = world();

/** Means over two minutes round (x, z): the cars and the people within 80 m. */
function round(x: number, z: number, hour: number): { cars: number; people: number } {
  const sim = new Sim({ world: w, seed: 7, police: false, streetCrime: true });
  sim.weather.override('clear', 0);
  sim.clock.hours = hour;
  sim.clock.rate = 0;
  teleport(sim, x, z);
  sim.populate();
  let [cars, people, n] = [0, 0, 0];
  for (let i = 0; i < 120 * 30; i++) {
    sim.update(1 / 30, input());
    if (i < 900 || i % 30) continue;
    n++;
    for (const v of sim.vehicles) if (!v.removed && v.ai && Math.hypot(v.pos.x - x, v.pos.z - z) < 80) cars++;
    for (const c of sim.characters) if (!c.removed && !c.isPlayer && c.alive && !c.vehicle && Math.hypot(c.pos.x - x, c.pos.z - z) < 80) people++;
  }
  return { cars: cars / n, people: people / n };
}

describe('the second city', () => {
  it('has the traffic and the crowd of a main street by day, and a thinner crowd at night', () => {
    const day = round(-3500.5, 166, 13);
    expect(day.cars).toBeGreaterThan(5);
    expect(day.people).toBeGreaterThan(10);
    const night = round(-3500.5, 166, 23.5);
    expect(night.people).toBeLessThan(day.people * 0.8);
  });

  it('plans its people along the shops, at the markets and by the water', () => {
    const cells = pavementCells(w).filter((c) => inSecondCity(c.x, c.z));
    for (const kind of ['shops', 'market', 'coast'] as const) expect(cells.filter((c) => c.kind === kind).length, kind).toBeGreaterThan(10);
    const full = (kind: string) => Math.max(...cells.filter((c) => c.kind === kind).map((c) => c.full));
    expect(full('market')).toBeGreaterThan(full('shops'));
    expect(full('shops')).toBeGreaterThan(full('coast'));
  });

  it('draws downtown pavement exactly where the kerbs raise the ground, in one layer', () => {
    const { tops } = downtownPavement();
    const mesh = new THREE.Mesh(tops, new THREE.MeshBasicMaterial());
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const rim = Array.from({ length: DOWNTOWN_RIM.length / 2 }, (_, i) => [DOWNTOWN_RIM[2 * i]!, DOWNTOWN_RIM[2 * i + 1]!] as const);
    let n = 0;
    for (let x = -3836.3; x < -3196; x += 6.7) for (let z = -144.2; z < 255; z += 6.7) {
      if (!onDowntown(x, z) || Math.abs(cityRoadDistance(x, z) - 5) < 0.3 || rim.some(([a, b]) => Math.hypot(a - x, b - z) < 1)) continue;
      ray.ray.origin.set(x, 5, z);
      const hits = ray.intersectObject(mesh);
      const raised = Math.abs(w.baseGround(x, z) - CURB_H) < 1e-3;
      expect(hits.length, [x, z].join()).toBe(raised ? 1 : 0);
      n++;
    }
    expect(n).toBeGreaterThan(2000);
    tops.dispose();
  });

  it('furnishes the pavements without standing in a road, a walking line, a door, a stall or another thing', () => {
    const pieces = w.streetFurniture;
    expect(pieces.length).toBeGreaterThan(1200);
    expect(pieces.length).toBeLessThan(3500);
    const sim = new Sim({ world: w, seed: 7, police: false });
    const markers = sim.interactions.markers.filter((m) => inSecondCity(m.x, m.z));
    expect(markers.length).toBeGreaterThan(3);
    for (const p of pieces) {
      const { hx, hz } = PIECE[p.kind];
      const f = frameAt(0, 0, p.x, p.z, p.rot);
      const at = `${p.kind} ${p.x.toFixed(1)},${p.z.toFixed(1)}`;
      for (const [u, v] of [[0, 0], [hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]] as const) {
        const [x, z] = [worldX(f, u, v), worldZ(f, u, v)];
        expect(w.isOnRoad(x, z), at).toBe(false);
        expect(w.waterDepth(x, z), at).toBeLessThan(0);
        expect(w.groundHeight(x, z), at).toBeCloseTo(CURB_H, 1);
        for (const m of markers) expect(Math.hypot(m.x - x, m.z - z), at).toBeGreaterThan(1.9);
      }
    }
    // A person fits past each: nobody's line of walking runs through one.
    const hit: string[] = [];
    for (const n of w.walk.nodes) for (const e of n.edges) {
      const m = w.walk.nodes[e.to]!;
      if (e.to < n.id || !inSecondCity(n.x, n.z)) continue;
      const l = Math.hypot(m.x - n.x, m.z - n.z);
      for (let d = 0; d <= l; d += 0.5) {
        const [x, z] = [n.x + ((m.x - n.x) * d) / l, n.z + ((m.z - n.z) * d) / l];
        for (const p of pieces) {
          if (Math.abs(p.x - x) > 4 || Math.abs(p.z - z) > 4) continue;
          const g = frameAt(0, 0, p.x, p.z, p.rot);
          const { hx, hz } = PIECE[p.kind];
          if (Math.hypot(Math.max(0, Math.abs(localX(g, x, z)) - hx), Math.max(0, Math.abs(localZ(g, x, z)) - hz)) < 0.7) hit.push(`${p.kind} ${p.x},${p.z}`);
        }
      }
    }
    expect([...new Set(hit)]).toEqual([]);
  });
});

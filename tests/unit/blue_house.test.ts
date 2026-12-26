import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { blueHouse, PORCH } from '../../src/render/city/blueHouse';
import { tierWalls, wallPoint } from '../../src/render/cityArchitecture';
import { GeoBuilder } from '../../src/render/geo';
import { SIDE_WALL } from '../../src/world/shops';
import { world } from './helpers';

it('keeps the upper windows on the wall and the porch, doorway and living-room window clear', () => {
  const w = world(), home = w.places.home!;
  const house = w.layout.buildings.find(b => b.id === home.spec.building)!;
  const tier = house.tiers[0]!;
  const wall = tierWalls(tier).find(f => f.side === home.spec.side)!;
  const start = home.spec.run![0] + SIDE_WALL;
  const door = start + home.plan.door.x;
  const windows = new GeoBuilder(true, true), trim = new GeoBuilder(true);
  windows.seed = 0.785;
  blueHouse(windows, trim, house, tier, home.spec.side, door, [1, 1, 1]);
  expect(windows.seed).toBe(0.785);
  const panes = windows.build().getAttribute('position');
  expect(panes.count).toBe(3 * 4);
  for (let i = 0; i < panes.count; i++) {
    const s = (panes.getX(i) - wall.x0) * wall.ux + (panes.getZ(i) - wall.z0) * wall.uz;
    expect(s).toBeGreaterThan(0.2);
    expect(s).toBeLessThan(wall.len - 0.2);
    expect(panes.getY(i)).toBeLessThan(tier.y1);
  }
  const model = new Mesh(trim.build(), new MeshBasicMaterial({ side: DoubleSide }));
  model.updateMatrixWorld();
  const out = new Vector3(-wall.uz, 0, wall.ux);
  const through = (x: number, y: number) => {
    const eye = new Vector3(...wallPoint(wall, start + x, -0.2, tier.y0 + y));
    const ray = new Raycaster(eye, out, 0, PORCH.depth + 0.3);
    expect(ray.intersectObject(model)).toHaveLength(0);
  };
  for (const dx of [-0.4, 0, 0.4]) for (const y of [0.3, 1.1, 1.85, 2]) through(home.plan.door.x + dx, y);
  const [a, b] = home.plan.pane!;
  for (const x of [a + 0.1, (a + b) / 2, b - 0.1]) for (const y of [1.2, 1.6, 2.04]) through(x, y);
});

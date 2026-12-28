// The home ground between Pacific Way and Granite St. The ticket gates are under
// the cantilever, with a full circuit around the outside of the columns.
import type { StaticGrid } from '../colliders';
import { addProp, type CityLayout } from '../layout';

export const STRAIT = { x: -3362, z: 166, name: 'Strait Park', wall: 29.1, base: 32.25, roof: 35, bays: 24 };
export const BAY = 2 * Math.PI / STRAIT.bays;

export function parkPoint(a: number, r: number) {
  return { x: STRAIT.x + r * Math.cos(a), z: STRAIT.z + r * Math.sin(a) };
}

export function addStraitPark(grid: StaticGrid): void {
  const { x, z, wall, base, roof, bays } = STRAIT;
  grid.addCircle(x, z, wall, 0, 5.2, 'building');
  grid.addCircle(x, z, roof, 5.2, 24.5, 'building');
  for (let i = 0; i < bays; i++) {
    const a = (i - 0.5) * BAY;
    const foot = parkPoint(a, base), crown = parkPoint(a, roof + 1);
    grid.addCircle(foot.x, foot.z, 0.53, 0, 5.2, 'pillar');
    grid.addCircle(crown.x, crown.z, 0.38, 23.8, 36, 'pillar');
  }
}

export function layStraitPark(layout: CityLayout): void {
  function walk(a: { x: number; z: number }, b: { x: number; z: number }) {
    layout.country.walks.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, spawn: true });
  }
  for (let i = 0; i < STRAIT.bays; i++) {
    const a = i * BAY, p = parkPoint(a, 37);
    walk(p, parkPoint(a + BAY, 37));
    if (i % 6 === 3) {
      walk(p, { x: (i === 3 || i === 21 ? -3308 : i === 9 ? -3408 : -3426) + (Math.cos(a) > 0 ? -7.5 : 7.5),
        z: i < 12 ? 208.5 : 123.5 });
    }
    if (i % 3 === 0) continue;
    const { x, z } = parkPoint(a, 39.8);
    addProp(layout, i % 3 === 1 ? 'lamp' : 'bench', x, z, -a - Math.PI / 2, 1);
    if (i % 6 === 2 || i % 6 === 4) {
      const tree = parkPoint(a, 44.1);
      addProp(layout, 'tree', tree.x, tree.z, i, 0.9);
    }
  }
}

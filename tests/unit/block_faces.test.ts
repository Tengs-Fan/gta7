import { expect, test } from 'vitest';
import { blockFaces, diagonal, sweep } from '../../src/world/country/blockFaces';
import { Centreline } from '../../src/world/country/centreline';
import { loopArea2, reversed } from '../../src/world/outline';

const pair = [
  [0, 0, 60, 0], [60, 0, 120, 0], [0, 0, 0, 80], [60, 0, 60, 80], [120, 0, 120, 80],
  [0, 80, 60, 80], [60, 80, 120, 80],
];

test('T junctions divide a shared exterior into clockwise kerbs independent of survey direction', () => {
  for (const paths of [pair, pair.map(reversed).reverse()]) {
    const { blocks, rim, open } = blockFaces(paths);
    expect(open).toHaveLength(0);
    expect(blocks.map(loopArea2)).toEqual([50 * 70 * 2, 50 * 70 * 2]);
    expect(loopArea2(rim!)).toBe(-130 * 90 * 2);
  }
});

test('roads through the district seam leave continuous open kerbs, including across a crossroad', () => {
  const { blocks, rim, open } = blockFaces([...pair, [0, -40, 0, 0], [60, -40, 60, 0], [120, -40, 120, 0]]);
  expect(blocks).toHaveLength(2);
  expect(rim).toBe(null);
  expect(open.map(p => [p[0], p[1], ...p.slice(-2)])).toEqual([
    [-5, -40, 125, -40], [55, -40, 5, -40], [115, -40, 65, -40],
  ]);
  expect([...open[1]!].map(n => Math.round(n * 1e6) / 1e6)).toEqual([55, -40, 55, -5, 5, -5, 5, -40]);
});

test('bent roads return to heading at junctions and the kerbs follow both arcs', () => {
  const line = new Centreline(0, 0, Math.PI / 2);
  sweep(line, [0, 0], [100, -18], true);
  expect(line.pts.slice(0, 4)).toEqual([0, 0, 16, 0]);
  expect(line.pts.slice(-4)).toEqual([84, -18, 100, -18]);
  const { open } = blockFaces([line.pts], 6);
  expect(open[0]).toHaveLength(line.pts.length);
  expect([...open[0]!.slice(-2)]).toEqual([100, -12]);
  expect([...open[1]!.slice(-2)]).toEqual([0, -6]);
});

test('diagonal avenues keep a straight run between opposing turns', () => {
  for (const east of [true, false]) {
    const line = new Centreline(0, 0, east ? Math.PI / 2 : 0);
    diagonal(line, [0, 0], east ? [190, 120] : [-120, 190], east);
    expect(line.radii.filter(r => !Number.isFinite(r))).toHaveLength(3);
    const p = line.pts;
    expect(p.slice(2, 4).map(Math.abs)).toEqual(east ? [16, 0] : [0, 16]);
    expect(p.slice(-4, -2)).toEqual(east ? [174, 120] : [-120, 174]);
  }
});

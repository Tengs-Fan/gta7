import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sim } from '../../src/sim/sim';
import { paintNames } from '../../src/ui/cityMap';
import { Exploration, exploration, paintMist, paperMist } from '../../src/ui/exploration';
import { blipOf, type MapImage } from '../../src/ui/mapRender';
import { lakePlan } from '../../src/world/lakePlan';
import { StaticWorld } from '../../src/world/staticWorld';
import { makeSim, world } from './helpers';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function paper() {
  const put = vi.fn((_img: ImageData) => {});
  const fill = vi.fn();
  const draw = vi.fn();
  const ctx = new Proxy({
    createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4), width, height }),
    putImageData: put, drawImage: draw, fillText: fill, measureText: (t: string) => ({ width: t.length * 7 }),
  }, { get: (o, k) => Reflect.get(o, k) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  return { ctx, put, fill, draw };
}

describe('full map exploration', () => {
  it('moves a saved Lakefront trail once with the coast, leaving a gap for the new range', () => {
    const lake = new StaticWorld(undefined, lakePlan());
    const open = () => {
      const sim = new Sim({ world: lake, ambient: false, police: false });
      return exploration(sim, sim.players[0]!);
    };
    const v1 = 'gta7.chart.v1.lakefront', v2 = 'gta7.chart.v2.lakefront';
    const old = JSON.stringify([
      { x: 32, z: 0 }, { x: -2304, z: 128 }, { x: -2336, z: 128 },
      { x: -2688, z: -224 }, { x: -2656, z: -864 }, { x: -2816, z: 96 },
    ]);
    const values = new Map([[v1, old]]);
    vi.stubGlobal('window', { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    } });
    const trip = open();
    expect(values.get(v1)).toBe(old);
    expect(JSON.parse(values.get(v2)!)).toEqual([
      { x: 32, z: 0 }, { x: -2304, z: 128 }, { x: -3104, z: 128 },
      { x: -3456, z: -224 }, { x: -3424, z: -864 }, { x: -3584, z: 96 },
    ]);
    expect(trip.known({ x: -3456, z: -224 })).toBe(true);
    expect(trip.known({ x: -2688, z: -224 })).toBe(false);
    const range = { x: -2688, z: 128 };
    expect(trip.known(range)).toBe(false);
    trip.visit(range);
    const again = open();
    expect(again.size).toBe(7);
    expect(again.distanceToTrail(range.x, range.z)).toBe(0);
    expect(again.distanceToTrail(-3584, 96)).toBe(0);
  });

  it('gives a player from before the mist the roads he knew, and the range and the coast still to find', () => {
    const lake = new StaticWorld(undefined, lakePlan());
    const values = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v) } });
    const open = (done: string[]) => {
      const sim = new Sim({ world: lake, ambient: false, police: false });
      for (const id of done) sim.progress.markDone(id);
      return exploration(sim, sim.players[0]!);
    };
    const lou = lake.layout.pois.find((p) => p.id === 'lou')!;
    expect(open([]).size).toBe(0);
    // He has opened the game since and stood by the safehouse, so there is a chart, but without the garage of his first job.
    const home = lake.layout.pois.find((p) => p.id === 'safehouse')!;
    open([]).visit(home);
    const back = open(['wheels']);
    for (const p of lake.layout.pois.filter((q) => q.x > -2000)) expect(back.known(p), p.id).toBe(true);
    expect(back.known(lou)).toBe(true);
    expect(back.known({ x: -2455, z: 50 })).toBe(false);
    expect(back.known({ x: -3800, z: 100 })).toBe(false);
    // Kept, and not done twice; a player whose chart has the garage keeps his mist.
    expect(open([]).size).toBe(back.size);
    values.clear();
    open([]).visit(lou);
    expect(open(['wheels']).size).toBe(1);
  });

  it('prints opaque blank paper beyond the discovered trail, independent of the underlying terrain', () => {
    const terrain = vi.spyOn(world(), 'baseGround');
    const trip = new Exploration(world());
    const { ctx, put } = paper();
    trip.visit({ x: 0, z: 0 });
    for (const k of [0.18, 0.45, 1.5, 3]) {
      paintMist(ctx, trip, 0, 0, k, 1800, 81);
      const { width, data } = put.mock.calls.at(-1)![0];
      const row = Array.from({ length: width }, (_, i) => data[(width * 13 + i) * 4 + 3]!);
      const alpha = (metres: number) => row[Math.floor(width / 2 + metres * k / 3)];
      expect(alpha(0)).toBe(0);
      expect(alpha(55)).toBe(0);
      expect(row.some(a => a > 0 && a < 255)).toBe(true);
      expect(row.slice(Math.floor(width / 2 + 192 * k / 3)).every(a => a === 255)).toBe(true);
    }
    expect(terrain).not.toHaveBeenCalled();
  });

  it('keeps unvisited regions and partial names off the explored strip', () => {
    const trip = new Exploration(world());
    trip.visit({ x: 0, z: 0 });
    const { ctx, fill } = paper();
    const place = { x: 0, z: 0, size: 16, kind: 'region' as const, from: 0 };
    paintNames(ctx, { cx: 0, cz: 0, w: 700, h: 500, k: 0.4, charted: paperMist(trip, 0.4).charted }, [
      { ...place, text: 'Home' }, { ...place, x: -211, text: 'Uncharted' }, { ...place, x: 110, text: 'Partial words' },
    ], [], []);
    expect(fill.mock.calls.map(args => args[0])).toEqual(['HOME']);
  });

  it('keeps live guidance over the radar fringe and only rebuilds its mask on new ground', () => {
    const trip = new Exploration(world());
    const p = { x: 0, z: 0 };
    trip.visit(p);
    const { ctx, put, draw } = paper();
    const shade = (range: number) => trip.shadeRadar(ctx, p, range, { minX: 0, minZ: 0 } as MapImage, 1);
    shade(147);
    expect(draw).not.toHaveBeenCalled();
    shade(244);
    shade(244);
    expect(put).toHaveBeenCalledTimes(1);
    const { width, data } = put.mock.calls[0]![0];
    const ahead = () => data[(width * (width / 2) + width / 2 + 27) * 4 + 3];
    expect(ahead()).toBe(255);
    for (const id of ['contact:lou', 'objective', 'waypoint', 'truck']) expect(trip.shows(blipOf(id, 220, 0))).toBe(true);
    const shop = blipOf('deli', 220, 0);
    expect(trip.shows(shop)).toBe(false);
    trip.visit(shop);
    shade(244);
    expect(put).toHaveBeenCalledTimes(2);
    expect(ahead()).toBe(0);
    expect(trip.shows(shop)).toBe(true);
  });

  it('keeps separate revealed areas across sessions, including both sides of the county', () => {
    const { world } = makeSim({ ambient: false });
    const values = new Map<string, string>();
    const setItem = vi.fn((k: string, v: string) => values.set(k, v));
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => values.get(k), setItem } });
    const trip = new Exploration(world, 'trail');
    const city = { x: 28, z: 49 };
    const valley = { x: -1970, z: 117 };
    trip.visit(city);
    trip.visit(city);
    expect(setItem).toHaveBeenCalledOnce();
    trip.visit(valley);
    const next = new Exploration(world, 'trail');
    expect(next.size).toBe(2);
    expect(next.known(city)).toBe(true);
    expect(next.known(valley)).toBe(true);
    expect(next.known({ x: -1100, z: 0 })).toBe(false);
    expect(new Exploration(world).known(city)).toBe(false);
  });

  it('keeps tracking gameplay while browser storage is unavailable', () => {
    const { world } = makeSim({ ambient: false });
    vi.stubGlobal('window', { get localStorage() { throw new Error('blocked'); } });
    const trip = new Exploration(world, 'trail');
    trip.visit({ x: 0, z: 0 });
    expect(trip.known({ x: 145, z: 10 })).toBe(true);
    expect(trip.known({ x: 260, z: 10 })).toBe(false);
  });
});

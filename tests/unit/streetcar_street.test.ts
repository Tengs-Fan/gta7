// The streetcar's poles, wires, shelters and own stops on the Lakefront's pavements.
import { describe, expect, it } from 'vitest';
import { lakePlan } from '../../src/world/lakePlan';
import { setStreetPlan } from '../../src/world/layout';
import { busStops, streetcarStops } from '../../src/world/busStops';
import { circleVsBox } from '../../src/world/colliders';
import { makeContact } from '../../src/core/collision';
import { laneAlong, laneX, laneZ } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { bedGeometry, railGeometry, steelInWet } from '../../src/render/city/streetcar';
import { FS_LIGHTS } from '../../src/render/wetGround';
import { streetcarLine, trackAt, WIRE_Y } from '../../src/world/streetcar';

describe("the streetcar's street", () => {
  it('is on the Lakefront alone', () => {
    setStreetPlan(streetPlan());
    const w = new StaticWorld();
    expect(w.streetcar).toBeNull();
    expect(w.layout.props.some((p) => p.kind === 'wirePole' || p.kind === 'tramShelter')).toBe(false);
  });

  setStreetPlan(lakePlan());
  const w = new StaticWorld();
  const { layout, roads } = w;
  const poles = layout.props.filter((p) => p.kind === 'wirePole');
  const shelters = layout.props.filter((p) => p.kind === 'tramShelter');
  /** How far (m) the nearest asphalt is from a point of the pavement. */
  const toRoad = (x: number, z: number): number => {
    for (let r = 0.05; r < 4; r += 0.05) for (let k = 0; k < 48; k++) if (w.isOnRoad(x + Math.cos((k * Math.PI) / 24) * r, z + Math.sin((k * Math.PI) / 24) * r)) return r;
    return 4;
  };

  it('no pole stands nearer to the road than the lamp posts do', () => {
    expect(poles.length).toBeGreaterThan(10);
    const near = streetcarLine(roads)!;
    const lamps = layout.props.filter((p) => p.kind === 'lamp' && near.some((t) => t.pieces.some((q) => q.lane && Math.abs(laneAlong(q.lane, p.x, p.z) - q.lane.length / 2) < q.lane.length / 2 && Math.hypot(laneX(q.lane, laneAlong(q.lane, p.x, p.z)) - p.x, laneZ(q.lane, laneAlong(q.lane, p.x, p.z)) - p.z) < 7.5)));
    const least = Math.min(...lamps.map((p) => toRoad(p.x, p.z)));
    expect(least).toBeGreaterThan(0.7);
    for (const p of poles) expect(toRoad(p.x, p.z), `pole at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBeGreaterThanOrEqual(least - 0.051);
  });

  it("poles are the lamp posts' equals to whatever runs into them, shelters stand", () => {
    layout.props.forEach((p, i) => {
      if (p.kind !== 'wirePole' && p.kind !== 'tramShelter') return;
      const c = w.grid.colliders[w.propColliders[i]!]!;
      expect(c.propIndex).toBe(i);
      if (p.kind === 'wirePole') expect([c.tag, c.breakable, c.r]).toEqual(['lamp', true, 0.17]);
      else expect([c.tag, c.breakable]).toEqual(['bench', false]);
    });
  });

  it('leaves the crossings and the way along the pavement open', () => {
    const contact = makeContact();
    const mine = [...w.propColliders.keys()].filter((i) => ['wirePole', 'tramShelter'].includes(layout.props[i]!.kind)).map((i) => w.grid.colliders[w.propColliders[i]!]!);
    let met = 0;
    for (const [a, b] of w.walk.walkEdges) {
      const [p, q] = [w.walk.nodes[a]!, w.walk.nodes[b]!];
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      const near = mine.filter((c) => Math.hypot(c.cx - (p.x + q.x) / 2, c.cz - (p.z + q.z) / 2) < l / 2 + 4);
      if (!near.length) continue;
      met++;
      for (let s = 0; s <= l; s += 0.25) {
        const [x, z] = [p.x + ((q.x - p.x) * s) / l, p.z + ((q.z - p.z) * s) / l];
        for (const c of near) {
          const hit = c.circle ? Math.hypot(x - c.cx, z - c.cz) < c.r + 0.35 : circleVsBox(x, z, 0.35, c, contact);
          expect(hit, `walkers' way at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false);
        }
      }
    }
    expect(met).toBeGreaterThan(10);
  });

  it('keeps stop numbers and lanes independent of edits to a previous list', () => {
    const stops = busStops(w);
    const expected = stops.map((s) => ({ ...s }));
    stops[0]!.line = -1;
    stops.reverse();
    const again = busStops(w);
    expect(again).toEqual(expected);
    expect(again.every((s, i) => s.lane === expected[i]!.lane)).toBe(true);
  });

  it('has a stop at least every 500 m or so, one of its own where no bus calls, and a shelter at nearly all', () => {
    const stops = busStops(w);
    const own = stops.filter((s) => s.streetcarOnly);
    expect(own).toHaveLength(1);
    expect(stops.slice(-1)).toEqual(own);
    for (const s of own) expect(layout.props[s.prop]!.kind).toBe('wirePole');
    let calls = 0;
    streetcarStops(w, stops)!.forEach((list, k) => {
      calls += list.length;
      const { length } = streetcarLine(roads)![k]!;
      list.forEach((c, i) => expect((((list[(i + 1) % list.length]!.s - c.s) % length) + length) % length).toBeLessThan(500));
      expect(list.length).toBeGreaterThanOrEqual(7);
    });
    // (How many stops there are hangs on where the generator has room for them.)
    expect(shelters.length).toBeGreaterThanOrEqual(calls * 0.75);
  });

  it('keeps the doors clear of poles and shelters', () => {
    const stops = busStops(w);
    streetcarStops(w, stops)!.forEach((list, k) => {
      for (const c of list) for (const back of [1, 9.25, 17.2]) {
        const d = trackAt(streetcarLine(roads)![k]!, c.s - back);
        // (The sign's own post stands a metre from the first door, as at every bus stop.)
        for (const p of [...poles, ...shelters].filter((q) => q !== layout.props[stops[c.stop]!.prop])) {
          const along = (p.x - d.x) * d.dx + (p.z - d.z) * d.dz;
          const right = (p.z - d.z) * d.dx - (p.x - d.x) * d.dz;
          expect(Math.abs(along) < (p.kind === 'tramShelter' ? 2.4 : 1) && right > 0 && right < 9).toBe(false);
        }
      }
    });
  });

  it('lays its bed and rails face up', () => {
    const line = streetcarLine(roads)!;
    for (const g of [bedGeometry(line, 2), railGeometry(line)]) {
      const [at, idx] = [g.getAttribute('position'), g.getIndex()!];
      for (let i = 0; i < idx.count; i += 3) {
        const [a, b, c] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
        const up = (at.getZ(b) - at.getZ(a)) * (at.getX(c) - at.getX(a)) - (at.getX(b) - at.getX(a)) * (at.getZ(c) - at.getZ(a));
        if (up <= 0) throw new Error(`triangle ${i / 3} looks down`);
      }
    }
  });

  it('mirrors a wet night in its rails as steel, not as water', () => {
    // Each of the wet ground's five terms it takes over is still written as streetcar.ts looks for it.
    expect(steelInWet(FS_LIGHTS(true)).match(/railSteel/g)).toHaveLength(5);
  });

  it('hangs a contact wire 5.6 m over each track, held at least every 50 m', () => {
    const { spans } = w.streetcar!;
    const [a] = streetcarLine(roads)!;
    for (let s = 0; s < a.length; s += 5) {
      const m = trackAt(a, s);
      expect(Math.min(...spans.map(([, p]) => Math.hypot(p.x - m.x, p.z - m.z))), `at ${s}`).toBeLessThan(27);
    }
    for (const [p, q, r, o] of spans) {
      expect(q.y).toBeGreaterThan(WIRE_Y);
      expect(r.y).toBeGreaterThan(WIRE_Y);
      expect(Math.min(p.y, o.y)).toBeGreaterThan(q.y);
    }
  });
});

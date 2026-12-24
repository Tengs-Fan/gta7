// The Lakefront's streetcar for several players: its three sections hang together on everybody's screen, on the rails and
// when one of them drives it off, though his client draws the front one ahead of the server's word.

import { expect, it } from 'vitest';
import type { NetClient } from '../../src/net/client';
import { neutralInput } from '../../src/sim/input';
import type { Vehicle } from '../../src/sim/entities';
import { STREETCAR_DOORS } from '../../src/sim/specs';
import { MIDDLE, noseAt, TO_JOINT, type Train } from '../../src/sim/streetcars';
import { trackAt } from '../../src/world/streetcar';
import { makeClient, run, testManager, VirtualClock } from './net_client_helpers';
import '../support/lakeCity';

/** The widest gap (m) between the ends that meet at its two joints, as `c` draws them; infinite if a section is missing. */
function gap(c: NetClient, t: Train): number {
  const [a, b, d] = t.cars.map((v) => c.mirror.vehicle(v.id));
  if (!a || !b || !d) return Infinity;
  const end = (v: Vehicle, z: number) => [v.pos.x + Math.sin(v.heading) * z, v.pos.z + Math.cos(v.heading) * z] as const;
  const between = (p: readonly [number, number], q: readonly [number, number]): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
  return Math.max(between(end(a, -TO_JOINT), end(b, MIDDLE / 2)), between(end(b, -MIDDLE / 2), end(d, TO_JOINT)));
}

it('both see it whole on the rails, at its stop with open doors, and while one of them drives it off', () => {
  const clock = new VirtualClock();
  const mgr = testManager({ dev: true, sim: { ambient: false, police: false, seed: 5 } });
  const link = { latencyMs: 60, jitterMs: 10, loss: 0 };
  const clients = [makeClient(mgr, clock, { link, seed: 3 }), makeClient(mgr, clock, { link, seed: 4 })];
  run(mgr, clock, clients, 1.5);
  const sim = mgr.room('r')!.sim;
  const { line, stops } = sim.streetcars;
  const s = noseAt(stops![0][1]!);
  const beside = (i: number, at: number, right: number): void => {
    const p = trackAt(line![0], at);
    const me = sim.players[clients[i]!.mirror.slot]!.character;
    me.pos.x = p.x - p.dz * right;
    me.pos.z = p.z + p.dx * right;
    me.pos.y = sim.world.groundHeight(me.pos.x, me.pos.z);
  };
  beside(0, s - 4, 8);
  beside(1, s - 14, 9);
  const t = sim.streetcars.put(0, s - 60);
  run(mgr, clock, clients, 1);
  let worst = [0, 0];
  const look = (c: NetClient, i: number): void => {
    worst[i] = Math.max(worst[i]!, gap(c, t));
  };
  for (let k = 0; k < 40 && t.cars[0].atStop < 0; k++) run(mgr, clock, clients, 0.5, { afterFrame: look });
  run(mgr, clock, clients, 0.5, { afterFrame: look });
  expect(t.cars[0].atStop).toBeGreaterThanOrEqual(0);
  for (const c of clients) for (const v of t.cars) expect(c.mirror.vehicle(v.id)!.atStop, 'its doors').toBe(t.cars[0].atStop);
  expect(Math.max(...worst), 'on the rails').toBeLessThan(0.1);

  // The first takes the front section and drives it away, steering this way and that.
  const front = t.cars[0];
  const me = sim.players[clients[0]!.mirror.slot]!.character;
  const door = STREETCAR_DOORS[front.kind]!;
  me.pos.x = front.pos.x - Math.cos(front.heading) * 2.4 + Math.sin(front.heading) * door;
  me.pos.z = front.pos.z + Math.sin(front.heading) * 2.4 + Math.cos(front.heading) * door;
  run(mgr, clock, clients, 0.6);
  let first = true;
  run(mgr, clock, clients, 4, {
    input: (_c, i) => {
      const inp = neutralInput();
      if (i === 0 && first) [inp.enterExit, first] = [true, false];
      return inp;
    },
  });
  expect(front.driver).toBe(me);
  worst = [0, 0];
  const t0 = clock.t;
  const from = { x: front.pos.x, z: front.pos.z };
  run(mgr, clock, clients, 8, { afterFrame: look, input: (_c, i, now) => ({ ...neutralInput(), throttle: i === 0 ? 1 : 0, steer: i === 0 ? Math.sin((now - t0) / 1500) : 0 }) });
  expect(Math.hypot(front.pos.x - from.x, front.pos.z - from.z)).toBeGreaterThan(10);
  expect(worst[0], 'on his own screen').toBeLessThan(0.1);
  expect(worst[1], "on the other's").toBeLessThan(0.35);
  console.log(worst);
});

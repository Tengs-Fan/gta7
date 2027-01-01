import { describe, expect, it } from 'vitest';
import { Room } from '../../server/room';
import { clamp, wrapAngle } from '../../src/core/math';
import { Mirror } from '../../src/net/mirror';
import { decodeMessage } from '../../src/net/protocol';
import { dressingItems } from '../../src/render/dressing';
import { riderMount } from '../../src/render/riders';
import { hullDepth } from '../../src/sim/boatPhysics';
import { mooredBoats } from '../../src/sim/boats';
import { boatApproachTime, boatBoardTime, boardsFromWater } from '../../src/sim/entry';
import { Sim } from '../../src/sim/sim';
import type { ViewState } from '../../src/sim/viewState';
import { collectBlips } from '../../src/ui/mapRender';
import { WATER_Y } from '../../src/world/constants';
import { CEDAR_LANDING, CEDAR_PIER, CEDAR_PIER_HEAD } from '../../src/world/country/harbour';
import { PILOT_HEAD, PILOT_LANDING } from '../../src/world/country/pilotRock';
import { rectContains } from '../../src/world/layout';
import { installCanvasStubs } from '../support/canvasStub';
import { input, placeInCar, step, teleport, world } from './helpers';
import { behind, DT, place } from './mp_helpers';
import { makeClient, run, testManager, VirtualClock } from './net_client_helpers';
import { FakePeer } from './net_helpers';

function atPier() {
  const sim = new Sim({ world: world(), ambient: true, police: false, seed: 7 });
  teleport(sim, CEDAR_LANDING.x, CEDAR_LANDING.z);
  step(sim, 1);
  const boat = mooredBoats(sim).find((v) => v?.kind === 'speedboat')!;
  const boardOrExit = () => {
    step(sim, DT, input({ enterExit: true }));
    step(sim, 1);
  };
  return { sim, boat, boardOrExit };
}

/** The pier head's anchor on the map, once no boat but the head's own is left at its berths. */
const pins = (sim: ViewState, id = 0) => collectBlips(sim, 0, id, { map: true }).filter((b) => b.kind === 'berths' && Math.hypot(b.x - CEDAR_LANDING.x, b.z - CEDAR_LANDING.z) < 1);
const clearOthers = (sim: Sim) => {
  for (const v of sim.vehicles) if (v.spec.class === 'boat' && v.owner === 'moored' && Math.hypot(v.pos.x - CEDAR_LANDING.x, v.pos.z - CEDAR_LANDING.z) > 8) sim.removeVehicle(v);
};

describe('Cedar Harbour speedboat', () => {
  it('names the bay by the coast the swimmer or pilot is on, including the approaches to the bridge', () => {
    const w = world();
    if (w.layout.plan.name !== 'lakefront') return;
    for (const [x, z, name] of [
      [-3951, 40, CEDAR_PIER], [-3888, 10, CEDAR_PIER], [-3792, -307, 'Raven Head'],
      [-3158, 50, 'Cedar Harbour'], [-3158, 116, 'Cedar Narrows Bridge'], [-3152, 153, 'Cedar Harbour'],
      [-3127, 519, 'Kiln Point'], [-3508, 1116, 'Southbank'], [-3700, 302, 'Glass Inlet'], [676, 44, 'Saint-Azur Bay'],
    ] as const) expect(w.zoneName(x, z), [x, z].join(', ')).toBe(name);
  });

  it('boards and disembarks on dry timber, with a Places marker only while a usable boat is alongside', () => {
    const { sim, boat, boardOrExit } = atPier();
    expect(boat.owner).toBe('moored');
    expect(pins(sim)).toMatchObject([{ ...CEDAR_LANDING, category: 'places', sticky: false }]);
    expect(sim.world.zoneName(CEDAR_LANDING.x, CEDAR_LANDING.z)).toBe(CEDAR_PIER);
    boardOrExit();
    expect(sim.player.vehicle).toBe(boat);
    expect(pins(sim)).toHaveLength(0);
    boardOrExit();
    const { x, z } = sim.player.pos;
    expect(sim.player.state).toBe('normal');
    expect(rectContains(CEDAR_PIER_HEAD, x, z)).toBe(true);
    expect(sim.world.waterDepth(x, z)).toBeLessThan(0);
    expect(pins(sim)).toHaveLength(1);
    expect(sim.vehicles.filter((v) => v.kind === 'speedboat')).toHaveLength(1);
  });

  it('only refills a vacated berth out of sight, and only once', () => {
    const { sim, boat } = atPier();
    clearOthers(sim);
    expect(pins(sim)).toHaveLength(1);
    sim.removeVehicle(boat);
    expect(pins(sim)).toHaveLength(0);
    step(sim, 1, behind(sim.player, {}, -Math.PI / 2));
    expect(sim.vehicles.filter((v) => v.kind === 'speedboat' && !v.removed)).toHaveLength(0);
    teleport(sim, CEDAR_PIER_HEAD.maxX + 5, CEDAR_LANDING.z);
    step(sim, 2, behind(sim.player, {}, Math.PI / 2));
    const boats = sim.vehicles.filter((v) => v.kind === 'speedboat' && !v.removed);
    expect(boats).toHaveLength(1);
    expect(boats[0]!.id).not.toBe(boat.id);
    expect(pins(sim)).toHaveLength(1);
  });

  it('rounds Raven Head, sails through the Narrows and around Southbank, then docks back where it started', () => {
    const { sim, boat, boardOrExit } = atPier();
    boardOrExit();
    step(sim, 5, () => behind(sim.player, { throttle: 1 }));
    expect(pins(sim)).toHaveLength(0);
    const course = [
      [-3778, -330], [-3718, -438], [-3618, -476], [-3398, -476], [-3258, -397], [-3208, -278], [-3208, -86],
      [-3162, 42], [-3134, 192], [-3118, 303], [-3138, 420], [-3127, 540], [-3015, 623], [-2840, 608], [-2764, 621], [-2696, 672], [-2679, 761],
      [-2739, 976], [-2812, 1104], [-3052, 1110], [-3215, 1114], [-3536, 1118], [-3700, 1093], [-3782, 984], [-3793, 791],
      [-3760, 605], [-3768, 492], [-3810, 347], [-3914, 198], [-3939, 121],
    ] as const;
    const health = boat.health;
    for (const [x, z] of course) {
      const distance = () => Math.hypot(x - boat.pos.x, z - boat.pos.z);
      for (let n = 0; n < 24 / DT && distance() > 24; n++) {
        const turn = wrapAngle(Math.atan2(x - boat.pos.x, z - boat.pos.z) - boat.heading);
        step(sim, DT, behind(sim.player, { throttle: 1, steer: clamp(-turn * 2.3, -1, 1) }));
      }
      expect(distance(), `turn to ${x},${z} from ${boat.pos.x},${boat.pos.z}`).toBeLessThanOrEqual(24);
      expect(boat.health).toBe(health);
    }
    // At full speed it takes about 85 m to stop beside the boards.
    for (let n = 0; n < 8 / DT && boat.speed > 1.5; n++) step(sim, DT, behind(sim.player, { brake: 1 }));
    step(sim, 1);
    boardOrExit();
    expect(sim.player.state).toBe('normal');
    expect(rectContains(CEDAR_PIER_HEAD, sim.player.pos.x, sim.player.pos.z)).toBe(true);
  });

  it('leaves Cedar Pier on the Muskie and steps onto Pilot Rock in the open visitor berth', () => {
    const { sim, boat, boardOrExit } = atPier();
    boardOrExit();
    const health = boat.health;
    // Clear the end of Cedar Pier, turn across the channel and approach
    // bow first between the return dinghy and the passenger landing.
    for (const [x, z, speed, radius] of [
      [-3961, 46, 7, 4], [-3980, 36, 8, 9], [-3986, 91, 8, 7], [-3908, 134, 14, 13], [-3852, 229, 17, 14],
      [-3868, 277, 12, 6], [-3890, PILOT_LANDING.z, 8, 3], [PILOT_HEAD.maxX + 4.8, PILOT_LANDING.z, 5, 0.33],
    ] as const) {
      const gap = () => Math.hypot(x - boat.pos.x, z - boat.pos.z);
      for (let j = 0; j < 420 && gap() > radius; j++) {
        const turn = wrapAngle(Math.atan2(x - boat.pos.x, z - boat.pos.z) - boat.heading);
        const target = Math.min(speed, Math.sqrt(gap() * (radius < 1 ? 6 : 22)));
        const steer = clamp(0.58 * boat.angVel - 2.5 * turn, -1, 1);
        const throttle = clamp(0.045 + (target - boat.speed) * 0.72, 0, 1);
        const brake = clamp((boat.speed - target) * 0.9, 0, 1);
        step(sim, 1 / 30, behind(sim.player, { steer, throttle, brake }), 1 / 30);
      }
      expect(gap()).toBeLessThanOrEqual(radius);
    }
    step(sim, 1.2);
    expect(boat.health).toBe(health);
    boardOrExit();
    const { x, z } = sim.player.pos;
    expect(sim.player.state).toBe('normal');
    expect(rectContains(PILOT_HEAD, x, z)).toBe(true);
    expect(sim.world.waterDepth(x, z)).toBeLessThan(0);
  });

  it('grounds in the shallows at Raven’s west beach and can back out', () => {
    const sim = new Sim({ world: world(), ambient: false, police: false });
    const boat = sim.spawnVehicle('speedboat', -3768, -152, Math.PI / 2);
    placeInCar(sim, boat);
    step(sim, 12, input({ throttle: 1 }));
    const { x, z } = boat.pos;
    expect(boat.speed).toBeLessThan(0.5);
    expect(x).toBeGreaterThan(-3728);
    expect(hullDepth(boat, sim.world, x, z, boat.heading)).toBeGreaterThan(0);
    step(sim, 4, input({ brake: 1 }));
    expect(boat.pos.x).toBeLessThan(x - 5);
  });

  it('does not stretch the eastern Marina’s railings all the way to Cedar Pier', () => {
    const w = world();
    const floating = dressingItems(w).filter((i) => i.area === 'deck' && i.kind === 'rail' && w.waterDepth(i.x, i.z) > 0);
    expect(floating).toHaveLength(0);
  });

  it('streams a single boat to the second player and mirrors boarding and exit', () => {
    const room = new Room('cedar', 7, { realtime: false, log() {} });
    try {
      room.join(1, 'Ann', new FakePeer());
      const peer = new FakePeer();
      const member = room.join(2, 'Bea', peer);
      if (member === 'full') throw new Error('room full');
      const slot = room.sim.players[member.slot!]!;
      place(room.sim, slot, CEDAR_LANDING.x, CEDAR_LANDING.z);
      const mirror = new Mirror({ world: world() });
      const welcome = decodeMessage(room.welcome(member));
      if (welcome.type !== 'welcome') throw new Error('missing welcome');
      mirror.applyWelcome(welcome);
      let seq = 0;
      const run = (board = false) => {
        for (let i = 0; i < 60; i++) {
          room.input(member, ++seq, behind(slot.character, { enterExit: board && i === 0 }), seq);
          room.step();
        }
        for (const packet of peer.of('snapshot')) mirror.applySnapshot(packet, packet.tick * 1000 / 60);
        peer.clear();
      };
      run();
      const boat = mirror.vehicles.find((v) => v.kind === 'speedboat')!;
      expect(boat.owner).toBe('moored');
      expect(pins(mirror, slot.id)).toHaveLength(1);
      run(true);
      expect(slot.character.vehicle?.id).toBe(boat.id);
      expect(mirror.vehicles.find((v) => v.id === boat.id)?.owner).toBe('none');
      run(true);
      expect(slot.character.state).toBe('normal');
      expect(pins(mirror, slot.id)).toHaveLength(1);
    } finally {
      room.close();
    }
  });

  it('draws both sides of a networked pier step and swim climb on the visible hull through prediction handoff', async () => {
    installCanvasStubs();
    const { BoatView } = await import('../../src/render/boatView');
    const clock = new VirtualClock();
    const mgr = testManager({ dev: true });
    try {
      const link = { latencyMs: 80, jitterMs: 12, loss: 0 };
      const local = makeClient(mgr, clock, { name: 'Pilot', link });
      const clients = [local, makeClient(mgr, clock, { name: 'Observer', link })];
      const views = clients.map(() => new BoatView('speedboat'));
      run(mgr, clock, clients, 2);
      const sim = mgr.room('r')!.sim;
      const pilot = sim.players[local.mirror.slot]!.character;
      const play = (seconds: number, press = false, afterFrame?: (client: typeof local, i: number) => void) => {
        const start = clock.t;
        run(mgr, clock, clients, seconds, {
          input: (c, _, t) => behind(c.mirror.localCharacter!, { enterExit: press && c === local && t - start < DT * 1000 }),
          afterFrame,
        });
      };
      const { x, z } = CEDAR_LANDING;
      clients.forEach((c, i) => c.command('debug', JSON.stringify({ teleport: [x + 4 * i, z + 3 * i] })));
      play(1.8);
      const boat = mooredBoats(sim).find(v => v?.kind === 'speedboat' && Math.abs(v.pos.x - x) < 8)!;
      for (const wet of [false, true]) {
        if (wet) {
          // Let physics put the swimmer between two boardable hulls. The Muskie is closer.
          Object.assign(pilot.pos, { x: boat.pos.x - 2.6, y: WATER_Y, z: boat.pos.z });
          const dinghy = sim.spawnVehicle('dinghy', pilot.pos.x - 2.9, pilot.pos.z, Math.PI);
          dinghy.pos.y = WATER_Y;
          dinghy.owner = 'moored';
          play(1.8);
        }
        expect(pilot.state).toBe(wet ? 'swimming' : 'normal');
        const duration = boatBoardTime(pilot.pos.y) + boatApproachTime(pilot, boat);
        const timers = clients.map(() => 0);
        let predicted = false, handedOff = false;
        play(1.6, true, (c, i) => {
          const actor = c.mirror.character(pilot.id)!;
          if (actor.state !== 'entering') return;
          const hull = c.mirror.vehicle(boat.id)!;
          views[i]!.sync(hull, DT, c.mirror.time, 0);
          expect(actor.enterTarget).toBe(hull);
          expect(riderMount(actor.enterTarget!)).not.toBeNull();
          expect(boardsFromWater(actor.pos.y)).toBe(wet);
          expect(actor.enterTimer).toBeGreaterThanOrEqual(timers[i]!);
          expect(actor.enterTimer - timers[i]!).toBeLessThanOrEqual(2 * DT + 1e-6);
          timers[i] = actor.enterTimer;
          if (c === local && c.predictor.active) {
            const proxy = c.predictor.char.enterTarget!;
            expect(proxy.id).toBe(hull.id);
            expect(riderMount(proxy)).toBeNull();
            predicted = true;
          } else if (c === local && predicted) handedOff = true;
        });
        expect(handedOff).toBe(true);
        expect(pilot.vehicle?.id).toBe(boat.id);
        for (const [i, c] of clients.entries()) {
          expect(timers[i]).toBeGreaterThan(duration - 0.1);
          const actor = c.mirror.character(pilot.id)!;
          expect(actor.vehicle?.id).toBe(boat.id);
          expect(actor.enterTarget).toBeNull();
          expect(actor.enterTimer).toBe(0);
        }
        play(1.5, true);
      }
      // Abort a new climb in progress by removing the boat before anyone is seated.
      local.command('debug', JSON.stringify({ teleport: [x, z] }));
      play(1);
      play(0.4, true);
      expect(pilot.enterTarget).toBe(boat);
      sim.removeVehicle(boat);
      play(0.8);
      for (const c of clients) {
        const actor = c.mirror.character(pilot.id)!;
        expect(actor.state).toBe('normal');
        expect(actor.enterTarget).toBeNull();
        expect(actor.enterTimer).toBe(0);
        expect(c.mirror.vehicle(boat.id)).toBeNull();
      }
    } finally {
      mgr.closeAll();
    }
  });
});

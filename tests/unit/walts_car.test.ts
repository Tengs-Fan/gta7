// The first job's car and its man (src/sim/missions/walt.ts), the calls he makes to it, Lou's hand-over, and the truck that is the player's from then on (src/sim/ownCar.ts).
import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import { callers } from '../../src/sim/witnesses';
import { missionSpots } from '../../src/sim/missions/spots';
import { hasOwnCar, OWN_CAR_ID, ownCar, spotOf } from '../../src/sim/ownCar';
import { garageRefusal } from '../../src/sim/properties';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import { Sim } from '../../src/sim/sim';
import { laneAlong, laneDX, laneDZ, laneHeading, laneX, laneZ } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { GRID_PLAN } from '../../src/world/streets';
import { streetPlan } from '../../src/world/streetPlan';
import { input, makeSim, step, teleport } from './helpers';

const walt = (sim: Sim) => sim.characters.find((c) => c.contact === 'walt' && !c.removed) ?? null;
const mission = (sim: Sim) => sim.missions.active!;
const his = (sim: Sim): Vehicle | null => mission(sim).markers.find((m) => m.label === 'An easy one')?.vehicle ?? null;

function until(sim: Sim, pred: () => boolean, max: number, each?: () => void): void {
  let t = 0;
  for (; t < max && !pred(); t += 1 / 60) {
    each?.();
    sim.update(1 / 60, input());
  }
  expect(pred(), 'not reached in time').toBe(true);
}

/** A new game as it begins: him on the pavement by the safehouse, the camera behind him, Lou on the phone. */
function begin(ambient = false): { sim: Sim; said: string[] } {
  const sim = makeSim({ ambient });
  const p = sim.player;
  const { lane, s } = sim.roads.nearestLane(p.pos.x, p.pos.z);
  const [dx, dz] = [laneDX(lane, s), laneDZ(lane, s)];
  Object.assign(sim.players[0]!.cam, { x: p.pos.x - dx * 5, y: 2.4, z: p.pos.z - dz * 5 });
  Object.assign(sim.players[0]!.camDir, { x: dx, y: 0, z: dz });
  const said: string[] = [];
  sim.events.on('subtitle', (e) => e.text && said.push(`${e.speaker}: ${e.text}`));
  sim.missions.start('wheels');
  return { sim, said };
}

const seat = (sim: Sim, v: Vehicle) => {
  sim.seat(sim.player, v, 0);
  v.usedByPlayer = true;
};
/** A quiet lane some 150 m from her garage. */
const nearDocks = (sim: Sim) => {
  const { x, z } = missionSpots(sim.world).louBay;
  const lane = sim.roads.lanes.find((l) => l.length > 40 && Math.abs(Math.hypot(laneX(l, l.length / 2) - x, laneZ(l, l.length / 2) - z) - 150) < 30)!;
  return { lane, s: lane.length / 2 };
};
/** Beside its driver's door. */
const toDoor = (sim: Sim, v: Vehicle): void => {
  const off = v.halfW + 0.9;
  teleport(sim, v.pos.x + Math.cos(v.heading) * off, v.pos.z - Math.sin(v.heading) * off);
};
const dents = (said: string[]) => said.filter((l) => /dent/.test(l));

describe('Walt and his car', () => {
  it('pulls up at the kerb ahead of him, nose down the street, and turns his back at a door', () => {
    const { sim, said } = begin();
    until(sim, () => mission(sim).objectiveText === 'Steal a car', 30);
    until(sim, () => !!walt(sim) && !walt(sim)!.vehicle && walt(sim)!.moveSpeed === 0 && said.some((l) => /^Walt:/.test(l)), 25);
    const [v, w, p] = [his(sim)!, walt(sim)!, sim.player];
    const { lane, s } = sim.roads.nearestLane(v.pos.x, v.pos.z);
    expect(v.speed).toBeLessThan(0.1);
    expect(Math.cos(v.heading - laneHeading(lane, s))).toBeGreaterThan(0.99);
    const ahead = s - laneAlong(lane, p.pos.x, p.pos.z);
    expect(ahead).toBeGreaterThan(6);
    expect(ahead).toBeLessThan(20);
    // Room to drive off straight ahead, and he on the pavement with his back to it.
    expect(sim.roads.nearestLane(v.pos.x, v.pos.z).s).toBeLessThan(lane.length - v.halfL - 8);
    expect(Math.sin(w.heading) * (v.pos.x - w.pos.x) + Math.cos(w.heading) * (v.pos.z - w.pos.z)).toBeLessThan(-1);
    expect(sim.world.isFree(w.pos.x, w.pos.z, 0.3)).toBe(true);
  });

  it('runs after it, shouts, gives up, and calls his own car three times and nobody else', () => {
    const { sim, said } = begin();
    until(sim, () => !!his(sim) && !walt(sim)?.vehicle, 40);
    until(sim, () => mission(sim).objectiveText === 'Steal a car', 30);
    const [v, w] = [his(sim)!, walt(sim)!];
    said.length = 0;
    const from = { ...w.pos };
    seat(sim, v);
    // Off down the street, then to somewhere quiet near the Docks: no call while he stands behind the car.
    let furthest = 0;
    let phoned = 0;
    const watch = () => {
      furthest = Math.max(furthest, Math.hypot(w.pos.x - from.x, w.pos.z - from.z));
      phoned += callers(sim).length;
    };
    until(sim, () => said.length >= 1, 3, watch);
    v.vel.x = Math.sin(v.heading) * 8;
    v.vel.z = Math.cos(v.heading) * 8;
    step(sim, 1);
    until(sim, () => said.length >= 2, 9, watch);
    const road = nearDocks(sim);
    Object.assign(v.pos, { x: laneX(road.lane, road.s), z: laneZ(road.lane, road.s) });
    v.vel.x = v.vel.z = 0;
    v.health = v.spec.health;
    until(sim, () => said.some((l) => /very nicely for a thief/.test(l)), 60, watch);
    expect(said.filter((l) => /^Walt:/.test(l))).toHaveLength(2);
    const calls = said.filter((l) => /^Walt \(phone\):/.test(l));
    expect(calls).toHaveLength(3);
    for (const l of calls) expect(l.slice(l.indexOf(':')).match(/[.!?](\s|$)/g)!.length).toBeLessThanOrEqual(2);
    expect(furthest).toBeGreaterThan(5);
    expect(w.health).toBe(w.maxHealth);
    expect(phoned).toBe(0);
    expect(sim.wanted.level).toBe(0);
    expect(dents(said)).toEqual([]);
  });

  it('in any other car nothing is heard of him', () => {
    const { sim, said } = begin();
    until(sim, () => mission(sim).objectiveText === 'Steal a car' && !!his(sim), 40);
    const p = sim.player.pos;
    const near = sim.roads.nearestLane(p.x, p.z);
    seat(sim, sim.spawnVehicle('compact', laneX(near.lane, near.s - 8), laneZ(near.lane, near.s - 8), laneHeading(near.lane, near.s - 8)));
    said.length = 0;
    until(sim, () => said.length > 0, 8);
    expect(said[0]).toMatch(/^Mama Lou \(phone\): (That was quick|Finally)/);
    expect(his(sim)).toBeNull();
    step(sim, 40);
    expect(said.filter((l) => /^Walt/.test(l))).toEqual([]);
  });

  it('is not there in a multiplayer game', () => {
    const sim = new Sim({ seed: 5, multiplayer: true } as ConstructorParameters<typeof Sim>[0]);
    step(sim, 5);
    expect(walt(sim)).toBeNull();
    expect(ownCar(sim)).toBeNull();
  });
});

describe("Lou's thanks, and his own truck", () => {
  /** Walt's car in her garage, `hurt` or whole, played to the end of the scene. */
  function deliver(hurt: boolean): { sim: Sim; said: string[]; shots: string[]; held: Set<string> } {
    const { sim, said } = begin();
    until(sim, () => mission(sim).objectiveText === 'Steal a car' && !!his(sim) && !walt(sim)?.vehicle, 45);
    const v = his(sim)!;
    seat(sim, v);
    step(sim, 0.5);
    if (hurt) v.health *= 0.7;
    const bay = missionSpots(sim.world).louBay;
    Object.assign(v.pos, { x: bay.x, z: bay.z });
    v.vel.x = v.vel.z = 0;
    until(sim, () => !!sim.missions.scene, 6);
    said.length = 0;
    expect(ownCar(sim)!.cover).toBe(1);
    const shots: string[] = [];
    const held = new Set<string>();
    until(sim, () => !sim.missions.active, 40, () => {
      const s = sim.missions.scene;
      if (s && shots.at(-1) !== s.shot) shots.push(s.shot);
      const gives = s?.contact.talk?.gives;
      if (gives) held.add(gives);
    });
    return { sim, said, shots, held };
  }

  it('she holds up the cake, gives him the keys and pulls the sheet off, and it is his to drive', () => {
    const { sim, said, shots, held } = deliver(false);
    expect([...held]).toEqual(['cake', 'keys', 'cash']);
    expect(shots).toContain('truck');
    expect(said.some((l) => /Happy sixtieth, Walt.*Not a scratch/.test(l))).toBe(true);
    expect(dents(said)).toEqual([]);
    expect(hasOwnCar(sim)).toBe(true);
    const truck = ownCar(sim)!;
    expect(truck.cover).toBe(0);
    toDoor(sim, truck);
    step(sim, 0.1);
    expect(sim.playerCtl.findEnterable(sim.player)).toBe(truck);
    expect(garageRefusal(truck)).toMatch(/own place/);
  });

  it('says nothing of it when the car has had a knock', () => {
    const { said } = deliver(true);
    expect(said.some((l) => /Happy sixtieth, Walt/.test(l))).toBe(true);
    expect(said.some((l) => /scratch|dent/.test(l))).toBe(false);
  });

  it('before that nobody gets in under the sheet, and nothing gets at it', () => {
    const sim = makeSim({ ambient: false });
    const { lou } = missionSpots(sim.world);
    teleport(sim, lou.x, lou.z);
    step(sim, 0.3);
    const truck = ownCar(sim)!;
    expect(truck.id).toBe(OWN_CAR_ID);
    toDoor(sim, truck);
    step(sim, 0.1);
    expect(sim.playerCtl.findEnterable(sim.player)).toBeNull();
    sim.combat.damageVehicle(truck, 400, sim.player, 'bullet');
    truck.health -= 300;
    step(sim, 0.1);
    expect(truck.health).toBe(truck.spec.health);
  });

  it('stands by the safehouse from then on, is back there when left behind or wrecked, and keeps its paint', () => {
    const sim = makeSim({ ambient: false });
    sim.progress.markDone('wheels');
    step(sim, 0.2);
    const first = ownCar(sim)!;
    const home = { ...first.pos };
    // (He starts before the house; the drive is beside it.)
    expect(sim.distToPlayer(home.x, home.z)).toBeLessThan(15);
    first.color = 0x123456;
    // Left at the other end of town, and he is back without it.
    const { lou } = missionSpots(sim.world);
    Object.assign(first.pos, { x: lou.x, z: lou.z });
    step(sim, 0.5);
    expect(first.removed).toBe(true);
    // (He looks the other way.)
    const [fx, fz] = [Math.sin(spotOf(sim, 'home').heading), Math.cos(spotOf(sim, 'home').heading)];
    Object.assign(sim.players[0]!.camDir, { x: fx, y: 0, z: fz });
    Object.assign(sim.players[0]!.cam, { x: home.x + fx * 14, y: 2, z: home.z + fz * 14 });
    step(sim, 0.5);
    const second = ownCar(sim)!;
    expect(Math.hypot(second.pos.x - home.x, second.pos.z - home.z)).toBeLessThan(0.5);
    expect(second.color).toBe(0x123456);
    // A save and a new sim.
    const again = makeSim({ ambient: false });
    again.progress.markDone('wheels');
    applyExt(again, JSON.parse(JSON.stringify(serializeExt(sim))));
    step(again, 0.2);
    expect(ownCar(again)!.color).toBe(0x123456);
  });

  it('has room at both of its places and a clear way to the street, in the old city and in the new one', () => {
    for (const plan of [GRID_PLAN, streetPlan()]) {
      const world = new StaticWorld(undefined, plan);
      const sim = new Sim({ world, ambient: false, police: false });
      for (const id of ['yard', 'home'] as const) {
        const at = spotOf(sim, id);
        const [fx, fz] = [Math.sin(at.heading), Math.cos(at.heading)];
        const out = world.roads.nearestLane(at.x, at.z).dist;
        for (let d = -2.2; d < out; d += 0.5) {
          for (const side of [-0.6, 0.6]) {
            const [x, z] = [at.x + fx * d + fz * side, at.z + fz * d - fx * side];
            expect(world.isFree(x, z, 0.5), `${plan.name ?? 'grid'}, ${id}: ${d.toFixed(1)} m ahead`).toBe(true);
          }
        }
        // It faces the street.
        expect(world.roads.nearestLane(at.x + fx * 4, at.z + fz * 4).dist).toBeLessThan(out - 3.5);
      }
    }
  });
});

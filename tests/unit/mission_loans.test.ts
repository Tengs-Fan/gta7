// A contact's guns are on loan (MissionCtx.givePlayer, returnLoans): when the mission ends, pass or fail, what is left of
// the rounds he lent goes back (they are spent first) with a gun the player did not own, and the player keeps what he
// had before plus what he bought or found during it; armour stays. A loan survives a checkpoint and a retry, the autosave
// at the goal holds none of it, and a shop sells a lent gun whole.

import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import type { MissionCtx } from '../../src/sim/missions/runner';
import { missionSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import type { WeaponId } from '../../src/sim/specs';
import { aimAt, input, makeSim, step, teleport } from './helpers';
import { CHAPTER1 } from './story2_helpers';

function setup(done: string[]): Sim {
  const sim = makeSim({ ambient: false });
  for (const d of done) sim.progress.markDone(d);
  sim.cheats.godMode = true;
  step(sim, 0.1);
  return sim;
}

const before = (id: string) => CHAPTER1.slice(0, CHAPTER1.indexOf(id));

function startMission(sim: Sim, id: string): MissionCtx {
  const marker = sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === id);
  expect(marker, `marker for ${id}`).toBeDefined();
  teleport(sim, marker!.x, marker!.z);
  step(sim, 0.1);
  sim.update(1 / 60, input({ interact: true }));
  expect(sim.missions.active?.def.id).toBe(id);
  return sim.missions.active!;
}

function stepUntil(sim: Sim, pred: () => boolean, max: number): void {
  for (let t = 0; t < max; t += 1 / 60) {
    if (pred()) return;
    sim.update(1 / 60, input());
  }
  expect(pred(), 'condition not reached in time').toBe(true);
}

const objective = (sim: Sim) => sim.missions.active?.objectiveText ?? '';

function enterVehicle(sim: Sim, v: Vehicle): void {
  const sx = Math.cos(v.heading);
  const sz = -Math.sin(v.heading);
  teleport(sim, v.pos.x + sx * (v.halfW + 0.8), v.pos.z + sz * (v.halfW + 0.8));
  sim.update(1 / 60, input({ enterExit: true }));
  stepUntil(sim, () => sim.player.vehicle === v, 3);
}

function parkIn(sim: Sim, v: Vehicle, x: number, z: number): void {
  v.pos.x = x;
  v.pos.z = z;
  v.pos.y = sim.world.groundHeight(x, z);
  v.vel.x = 0;
  v.vel.z = 0;
}

/** Fires `n` rounds of the gun in hand, up into the air ahead (real trigger pulls), and returns how many went off. */
function shoot(sim: Sim, n: number): number {
  let fired = 0;
  const off = sim.events.on('weaponFired', (e) => {
    if (e.shooter === sim.player) fired++;
  });
  for (let i = 0; i < 600 && fired < n; i++) {
    const p = sim.player.pos;
    const target = { x: p.x + Math.sin(sim.player.heading) * 10, y: p.y + 8, z: p.z + Math.cos(sim.player.heading) * 10 };
    const pull = i % 20 === 0;
    sim.update(1 / 60, aimAt(sim, target, { aim: true, fire: pull, firePressed: pull }));
  }
  off();
  // Gunfire an officer saw is not what these tests are about.
  sim.wanted.clear();
  sim.police.dismissAll();
  return fired;
}

/** Every weapon he carries, with its rounds. */
function carried(sim: Sim): Record<string, number> {
  const inv = sim.player.inventory;
  return Object.fromEntries(inv.owned().map((id) => [id, inv.total(id)]));
}

/** Plays chapter 1 mission `id` from its marker to MISSION PASSED (as missions.test.ts does), `during` run at its goal's eve. */
function pass(sim: Sim, id: string, during: (m: MissionCtx) => void): void {
  const spots = missionSpots(sim.world);
  const m = startMission(sim, id);
  if (id === 'wheels') {
    stepUntil(sim, () => objective(sim) === 'Steal a car', 20);
    during(m);
    const lane = sim.roads.nearestLane(spots.lou.x, spots.lou.z).lane;
    const car = sim.spawnVehicle('sedan', lane.sx + lane.dx * 20, lane.sz + lane.dz * 20, lane.heading);
    enterVehicle(sim, car);
    stepUntil(sim, () => objective(sim).startsWith('Drive'), 2);
    parkIn(sim, car, spots.louBay.x, spots.louBay.z);
  } else if (id === 'delivery') {
    stepUntil(sim, () => objective(sim) === 'Collect the package', 20);
    during(m);
    teleport(sim, spots.packagePickup.x, spots.packagePickup.z);
    stepUntil(sim, () => objective(sim).startsWith('Deliver'), 2);
    teleport(sim, spots.packageDrop.x, spots.packageDrop.z);
  } else if (id === 'repo') {
    stepUntil(sim, () => objective(sim) === 'Steal the Nightjar GT', 20);
    during(m);
    const car = m.vehicles[0]!;
    enterVehicle(sim, car);
    stepUntil(sim, () => objective(sim).startsWith('Bring'), 2);
    parkIn(sim, car, spots.louBay.x, spots.louBay.z);
  } else if (id === 'loose_lips') {
    stepUntil(sim, () => objective(sim) === 'Take out Benny', 20);
    during(m);
    sim.combat.damageCharacter(m.characters[0]!, 500, sim.player, 'bullet', 0, 0, 1);
  } else if (id === 'heatwave') {
    stepUntil(sim, () => objective(sim).startsWith('Destroy the vans'), 20);
    during(m);
    for (const v of [...m.vehicles]) {
      sim.combat.damageVehicle(v, 99999, sim.player, 'explosion');
      step(sim, 0.2);
    }
    stepUntil(sim, () => objective(sim) === 'Lose the cops', 3);
    sim.police.dismissAll();
    step(sim, 12);
    const far = sim.roads.node(9, 1);
    teleport(sim, far.x + 12, far.z + 12);
    stepUntil(sim, () => sim.wanted.level === 0, 60);
  } else if (id === 'big_score') {
    sim.missions.noBust = true;
    stepUntil(sim, () => objective(sim) === 'Go to the First Azura Bank', 20);
    during(m);
    teleport(sim, spots.bank.x, spots.bank.z);
    stepUntil(sim, () => objective(sim) === 'Get in the getaway car', 40);
    const car = m.vehicles[0]!;
    enterVehicle(sim, car);
    stepUntil(sim, () => objective(sim) === 'Escape to the Marina', 2);
    parkIn(sim, car, spots.marina.x - 3, spots.marina.z);
  }
  stepUntil(sim, () => sim.missions.active === null, 40);
  expect(sim.progress.missionsDone).toContain(id);
  // Taking out Benny is a killing, always reported: the next job waits for the police to be lost.
  sim.wanted.clear();
  sim.police.dismissAll();
}

/** What each mission lends: the gun and the rounds it tops up to. */
const LENT: Record<string, [WeaponId, number] | undefined> = { repo: ['pistol', 72], heatwave: ['smg', 240], big_score: ['rifle', 180] };

describe('mission weapons are on loan', () => {
  it('after each chapter 1 mission he carries what he had before plus what he bought, whatever he fired of the loan', () => {
    const sim = setup([]);
    const inv = sim.player.inventory;
    // His own pistol, with fewer rounds than Repo Man tops up to, and money for the shop.
    inv.give('pistol', 30);
    inv.current = 'fists';
    sim.progress.addMoney(50_000);
    for (const id of CHAPTER1) {
      const was = carried(sim);
      const lent = LENT[id];
      let bought: Record<string, number> = {};
      pass(sim, id, (m) => {
        if (lent) {
          const [gun, rounds] = lent;
          expect(inv.total(gun), `${id}: handed out`).toBe(Math.max(rounds, was[gun] ?? 0));
          expect(m.onLoan(gun)).toBe(true);
          // Fire some of the loan (fewer than it lent), then buy a box of shells.
          inv.current = gun;
          step(sim, 0.6);
          expect(shoot(sim, 4), `${id}: shots`).toBe(4);
        }
        const shells = inv.total('shotgun');
        expect(sim.interactions.buy('buy:shotgun')).toBeNull();
        bought = { shotgun: inv.total('shotgun') - shells };
      });
      const want = { ...was };
      for (const [w, n] of Object.entries(bought)) want[w] = (want[w] ?? 0) + n;
      console.log(`[loans] after ${id}: ${JSON.stringify(carried(sim))} (before ${JSON.stringify(was)}, bought ${JSON.stringify(bought)})`);
      expect(carried(sim), id).toEqual(want);
    }
    // Armour stays: The Big Score's vest is his.
    expect(sim.player.armor).toBeGreaterThan(0);
  });

  it('a loan spent past its rounds leaves him what he has: the shots beyond it came out of his own', () => {
    const sim = setup(before('repo'));
    const inv = sim.player.inventory;
    inv.give('pistol', 60);
    const m = startMission(sim, 'repo');
    stepUntil(sim, () => objective(sim) === 'Steal the Nightjar GT', 20);
    // 60 his own, 12 lent (to 72): he fires 20, 12 of the loan and 8 of his own.
    expect(inv.total('pistol')).toBe(72);
    inv.current = 'pistol';
    step(sim, 0.6);
    expect(shoot(sim, 20)).toBe(20);
    m.complete();
    step(sim, 0.1);
    expect(inv.total('pistol')).toBe(52);
  });

  it('a found gun of the lent kind is his: the gun stays with the rounds he found', () => {
    const sim = setup(before('heatwave'));
    const inv = sim.player.inventory;
    const m = startMission(sim, 'heatwave');
    stepUntil(sim, () => objective(sim).startsWith('Destroy the vans'), 20);
    expect(m.lentGun('smg')).toBe(true);
    // An SMG pickup in the street (pickups.ts gives it as this does).
    inv.give('smg', 90);
    m.complete();
    step(sim, 0.1);
    expect(inv.total('smg')).toBe(90);
  });

  it('the autosave at the goal holds none of the loan', () => {
    const sim = setup(before('big_score'));
    const saved: string[][] = [];
    sim.events.on('saveRequested', () => saved.push(sim.player.inventory.owned()));
    pass(sim, 'big_score', () => {});
    expect(saved.length).toBeGreaterThan(0);
    for (const s of saved) expect(s).not.toContain('rifle');
  });

  it('a player who bought a rifle keeps it; a lent rifle bought at the shop costs a rifle and is his', () => {
    // Bought before the job: Dex tops it up, and takes back only his top-up.
    const sim = setup(before('big_score'));
    const inv = sim.player.inventory;
    sim.progress.addMoney(10_000);
    expect(sim.interactions.buy('buy:rifle')).toBeNull();
    const own = inv.total('rifle');
    pass(sim, 'big_score', () => expect(inv.total('rifle')).toBe(180));
    expect(inv.total('rifle')).toBe(own);

    // Bought during it, over Dex's: the shop does not sell it as a box of rounds.
    const sim2 = setup(before('big_score'));
    const inv2 = sim2.player.inventory;
    sim2.progress.addMoney(10_000);
    pass(sim2, 'big_score', (m) => {
      expect(m.lentGun('rifle')).toBe(true);
      const item = { id: 'buy:rifle', label: 'Assault Rifle', price: 3500, weapon: 'rifle' as const, ammo: 120 };
      expect(sim2.interactions.priceOf(item)).toBe(3500);
      const money = sim2.progress.money;
      expect(sim2.interactions.buy('buy:rifle')).toBeNull();
      expect(sim2.progress.money).toBe(money - 3500);
      expect(m.lentGun('rifle')).toBe(false);
      expect(sim2.interactions.priceOf(item)).toBe(200);
    });
    expect(inv2.total('rifle')).toBe(120);
  });

  it('survives a checkpoint, goes back at a failure, and is lent afresh by the retry from the checkpoint', () => {
    const sim = setup(before('big_score'));
    const inv = sim.player.inventory;
    inv.give('pistol', 30);
    inv.current = 'fists';
    const spots = missionSpots(sim.world);
    sim.missions.noBust = true;
    const m = startMission(sim, 'big_score');
    stepUntil(sim, () => objective(sim) === 'Go to the First Azura Bank', 20);
    teleport(sim, spots.bank.x, spots.bank.z);
    stepUntil(sim, () => m.checkpointReached === 1, 40);
    // Past the checkpoint the rifle is still Dex's, and still in hand.
    expect(m.onLoan('rifle')).toBe(true);
    expect(inv.total('rifle')).toBe(180);
    sim.cheats.godMode = false;
    sim.combat.damageCharacter(sim.player, 9999, null, 'fall', 0, -1, 0);
    step(sim, 0.3);
    expect(sim.missions.active).toBeNull();
    // Dex took it back when it failed.
    expect(inv.has('rifle')).toBe(false);
    expect(inv.total('pistol')).toBe(30);
    stepUntil(sim, () => !sim.playerDown, 20);
    sim.cheats.godMode = true;
    sim.wanted.clear();
    sim.police.dismissAll();
    step(sim, 0.5);
    expect(sim.missions.retryNow()).toBe(true);
    stepUntil(sim, () => sim.missions.active?.retrying === true, 3);
    stepUntil(sim, () => objective(sim) === 'Get in the getaway car' && sim.controlLock === 0, 10);
    const r = sim.missions.active!;
    expect(r.resume).toBe(1);
    expect(r.onLoan('rifle')).toBe(true);
    expect(inv.total('rifle')).toBe(180);
    enterVehicle(sim, r.vehicles[0]!);
    stepUntil(sim, () => objective(sim) === 'Escape to the Marina', 2);
    parkIn(sim, r.vehicles[0]!, spots.marina.x - 3, spots.marina.z);
    stepUntil(sim, () => sim.missions.active === null, 40);
    expect(sim.progress.missionsDone).toContain('big_score');
    expect(carried(sim)).toEqual({ fists: 0, pistol: 30 });
  });

  it('a retry under a loan keeps what he bought between attempts, and the pass leaves him that and his own', () => {
    const sim = setup(before('repo'));
    const inv = sim.player.inventory;
    inv.give('pistol', 30);
    inv.current = 'fists';
    const m = startMission(sim, 'repo');
    stepUntil(sim, () => objective(sim) === 'Steal the Nightjar GT', 20);
    inv.current = 'pistol';
    step(sim, 0.6);
    expect(shoot(sim, 4)).toBe(4);
    sim.combat.explodeVehicle(m.vehicles[0]!);
    step(sim, 0.5);
    expect(m.failedReason).toBe('The Nightjar was wrecked.');
    // The shots came out of Lou's 42: his own 30 are all there.
    expect(inv.total('pistol')).toBe(30);
    expect(sim.interactions.buy('buy:pistol')).toBeNull();
    expect(inv.total('pistol')).toBe(78);
    const p = sim.player.pos;
    const spot = sim.world.findFreeSpot(p.x + 20, p.z, 0.5, 10)!;
    teleport(sim, spot.x, spot.z);
    stepUntil(sim, () => sim.controlLock === 0, 2);
    sim.update(1 / 60, input({ interact: true }));
    stepUntil(sim, () => sim.missions.active?.retrying === true && objective(sim) === 'Steal the Nightjar GT' && sim.controlLock === 0, 3);
    // His 30 and the 48 he bought, topped up by 42 on loan.
    expect(inv.total('pistol')).toBe(120);
    const r = sim.missions.active!;
    const spots = missionSpots(sim.world);
    enterVehicle(sim, r.vehicles[0]!);
    stepUntil(sim, () => objective(sim).startsWith('Bring'), 2);
    parkIn(sim, r.vehicles[0]!, spots.louBay.x, spots.louBay.z);
    stepUntil(sim, () => sim.missions.active === null, 30);
    expect(inv.total('pistol')).toBe(78);
  });
});

describe('a player who never visits a shop', () => {
  it('can take out Benny in Loose Lips with his fists once he has him stopped: pulled out of his car and beaten', () => {
    const sim = setup(before('loose_lips'));
    sim.cheats.godMode = true;
    const inv = sim.player.inventory;
    expect(inv.owned()).toEqual(['fists']);
    const m = startMission(sim, 'loose_lips');
    stepUntil(sim, () => objective(sim) === 'Take out Benny', 20);
    const benny = m.characters[0]!;
    const car = benny.vehicle!;
    // Rammed to a stop against the kerb: his car stands still for the moment it takes to reach his door.
    const hold = () => {
      car.vel.x = 0;
      car.vel.z = 0;
      car.angVel = 0;
    };
    hold();
    const sx = Math.cos(car.heading);
    const sz = -Math.sin(car.heading);
    teleport(sim, car.pos.x - sx * (car.halfW + 0.7), car.pos.z - sz * (car.halfW + 0.7));
    for (let i = 0; i < 60 * 4 && benny.vehicle; i++) {
      hold();
      sim.update(1 / 60, input({ enterExit: i % 10 === 0 }));
    }
    expect(benny.vehicle, 'pulled out of his car').toBeNull();
    // (Which seat of it he is on his way into depends on the tick Benny came out.)
    stepUntil(sim, () => sim.player.state !== 'entering', 4);
    if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
    // After him on foot, fists only.
    let punches = 0;
    for (let i = 0; i < 60 * 40 && benny.alive; i++) {
      const d = Math.hypot(benny.pos.x - sim.player.pos.x, benny.pos.z - sim.player.pos.z);
      if (d > 1.2) teleport(sim, benny.pos.x - Math.sin(benny.heading) * 0.9, benny.pos.z - Math.cos(benny.heading) * 0.9);
      sim.player.heading = Math.atan2(benny.pos.x - sim.player.pos.x, benny.pos.z - sim.player.pos.z);
      const hit = i % 24 === 0;
      if (hit) punches++;
      sim.update(1 / 60, input({ fire: hit, firePressed: hit, cameraYaw: sim.player.heading }));
    }
    console.log(`[loans] Benny down after ${punches} punches`);
    expect(benny.alive).toBe(false);
    stepUntil(sim, () => sim.missions.active === null, 40);
    expect(sim.progress.missionsDone).toContain('loose_lips');
  });
});

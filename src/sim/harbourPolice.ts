// The police on the water: whoever takes to it with stars is after a few seconds met by a Patrol Launch (two from three
// stars), its blue lights going. It comes at him round the land and the piers, its second officer shoots from three stars
// as the officers in cars do, and lying alongside a boat that has stopped they arrest him. While they see him he is seen
// (WantedSystem.copWitness counts its crew). Its dice are its own. Never during a mission, which has its own patrol.

import { clamp, wrapAngle } from '../core/math';
import { Rng } from '../core/rng';
import { WATER_Y } from '../world/constants';
import type { StaticWorld } from '../world/staticWorld';
import { randomAppearance } from './appearance';
import type { Vehicle } from './entities';
import type { PlayerSlot } from './playerSlot';
import type { Sim } from './sim';
import type { SimSystem } from './systems';

/** So long (s) on the water with stars before the first launch is sent, and between two. */
const SENT_AFTER = 7;
const AGAIN_AFTER = 14;
/** From how far (m) a launch comes, farthest first. */
const FROM = [170, 130, 95];
/** A launch this far (m) from everyone, or out of sight with no one to chase, is done. */
const GONE = 330;
/** Alongside (m between the hulls) a boat slower than SLOW (m/s) for ARREST_TIME (s) they have him. */
const ALONGSIDE = 7;
const SLOW = 2;
const ARREST_TIME = 3;
/** The water a launch wants ahead of it (m deep), looked at these distances (m) on. */
const DEEP = 0.9;
const LOOK = [6, 13, 22, 34];
const WAYS = [0, 0.3, -0.3, 0.65, -0.65, 1.05, -1.05, 1.6, -1.6, 2.3, -2.3];
/** The officer's gun reaches so far (m), and hits this well from a boat on the water. */
const GUN = 42;
const ACCURACY = 0.16;

interface Launch {
  boat: Vehicle;
  slot: PlayerSlot;
  /** Seconds it has lain alongside him, stopped. */
  held: number;
}

interface State {
  launches: Launch[];
  /** By player: seconds afloat with stars, and when the next launch may come. */
  afloat: Map<number, { since: number; next: number }>;
}

const states = new WeakMap<Sim, State>();

const open = (world: StaticWorld, x: number, z: number, heading: number): boolean => LOOK.every((d) => world.waterDepth(x + Math.sin(heading) * d, z + Math.cos(heading) * d) > DEEP);

function send(sim: Sim, st: State, slot: PlayerSlot): boolean {
  const rng = new Rng(Math.imul(sim.frame + 1, 0x9e3779b1) ^ 0x51ab7);
  const p = slot.pos();
  const turn = rng.range(0, Math.PI * 2);
  for (const d of FROM) {
    for (let i = 0; i < 14; i++) {
      const a = turn + (i * Math.PI) / 7;
      const x = p.x + Math.sin(a) * d;
      const z = p.z + Math.cos(a) * d;
      const heading = wrapAngle(a + Math.PI);
      if (sim.world.waterDepth(x, z) < 2 || !open(sim.world, x, z, heading) || sim.isVisible(x, WATER_Y + 1, z, 400) || sim.vehicles.some((v) => !v.removed && Math.hypot(v.pos.x - x, v.pos.z - z) < 12)) continue;
      const boat = sim.spawnVehicle('policeboat', x, z, heading);
      boat.pos.y = WATER_Y;
      boat.owner = 'mission';
      boat.siren = true;
      const driver = sim.addDriver(boat, 'cop', 'traffic', rng);
      boat.ai = null;
      const gunner = sim.spawnCharacter('cop', x, z, randomAppearance(rng, 'cop'));
      sim.seat(gunner, boat, 1);
      for (const c of [driver, gunner]) {
        c.owner = 'mission';
        c.inventory.infinite = true;
        c.inventory.give('pistol', 999);
      }
      st.launches.push({ boat, slot, held: 0 });
      return true;
    }
  }
  return false;
}

/** Steers `boat` for (x, z), round what is in the way, at up to `pace` m/s. */
function make(sim: Sim, boat: Vehicle, x: number, z: number, pace: number): void {
  const want = Math.atan2(x - boat.pos.x, z - boat.pos.z);
  const way = WAYS.find((a) => open(sim.world, boat.pos.x, boat.pos.z, want + a));
  const c = boat.controls;
  c.handbrake = false;
  if (way === undefined) {
    // Nowhere ahead: astern, turning.
    c.throttle = 0;
    c.brake = 0.7;
    c.steer = 1;
    return;
  }
  const off = wrapAngle(want + way - boat.heading);
  c.steer = clamp(-2.2 * off, -1, 1);
  const fast = Math.abs(off) > 1 ? Math.min(pace, 6) : Math.abs(off) > 0.4 ? Math.min(pace, 14) : pace;
  c.throttle = boat.forwardSpeed < fast ? 1 : 0;
  c.brake = boat.forwardSpeed > fast + 2 ? 0.6 : 0;
}

export const HARBOUR_POLICE: SimSystem = {
  id: 'harbourPolice',
  slot: 'afterTraffic',
  update(sim, dt) {
    let st = states.get(sim);
    if (!sim.policeEnabled || !sim.ambient) return;
    if (!st) states.set(sim, (st = { launches: [], afloat: new Map() }));
    for (const slot of sim.activePlayers()) {
      const c = slot.character;
      const on = slot.wanted.level > 0 && !slot.down && c.alive && (c.state === 'swimming' || c.vehicle?.spec.class === 'boat') && !(slot.id === 0 && sim.missions.active);
      if (!on) {
        st.afloat.delete(slot.id);
        continue;
      }
      let a = st.afloat.get(slot.id);
      if (!a) st.afloat.set(slot.id, (a = { since: 0, next: SENT_AFTER }));
      a.since += dt;
      const sent = st.launches.filter((l) => l.slot === slot && l.boat.driver?.alive && l.boat.drivable).length;
      if (a.since >= a.next && sent < (slot.wanted.level >= 3 ? 2 : 1)) a.next = a.since + (send(sim, st, slot) ? AGAIN_AFTER : 2);
    }
    for (const l of st.launches) {
      const { boat, slot } = l;
      const driver = boat.driver;
      const far = sim.distToPlayer(boat.pos.x, boat.pos.z);
      const a = st.afloat.get(slot.id);
      if (boat.removed || sim.slotOf(driver)) continue;
      if (far > GONE || (!a && far > 60 && !sim.isVisible(boat.pos.x, WATER_Y + 1, boat.pos.z))) {
        sim.removeVehicle(boat);
        continue;
      }
      if (!driver?.alive || !boat.drivable) continue;
      boat.siren = slot.wanted.level > 0;
      const c = slot.character;
      const p = slot.pos();
      if (!a || slot.down) {
        // Lost him, or he is ashore: they look at the shore a while from where they are, or go home.
        boat.controls.throttle = slot.wanted.level > 0 ? 0 : 0.3;
        boat.controls.brake = boat.forwardSpeed > 5 ? 0.5 : 0;
        boat.controls.steer = 0;
        continue;
      }
      const his = c.vehicle;
      const searching = slot.wanted.searching;
      const to = searching ? slot.wanted.searchCenter : p;
      const d = Math.hypot(to.x - boat.pos.x, to.z - boat.pos.z);
      const gap = d - boat.halfW - (his ? his.halfW : 0.4);
      const speed = his ? his.speed : 1;
      // Ahead of where he is now by how long it takes to reach him.
      const lead = searching ? 0 : Math.min(2.5, d / 25);
      const vx = his ? his.vel.x * lead : 0;
      const vz = his ? his.vel.z * lead : 0;
      make(sim, boat, to.x + vx, to.z + vz, gap > 30 ? boat.spec.maxSpeed : gap > ALONGSIDE ? speed + 5 : Math.max(0, speed - 1));
      l.held = gap < ALONGSIDE && speed < SLOW && !searching ? l.held + dt : Math.max(0, l.held - dt);
      if (l.held > ARREST_TIME) {
        sim.bustPlayer(slot);
        continue;
      }
      const gunner = boat.passengers[0];
      if (gunner?.alive && slot.wanted.level >= 3 && !searching && speed > SLOW && d < GUN && c.alive) {
        const m = sim.combat.muzzle(gunner, true);
        if (sim.world.lineOfSight(m.x, m.y, m.z, p.x, p.y + 1, p.z) && !sim.combat.inLineOfFire(gunner, c, () => true) && !sim.combat.bystanderInFire(gunner, c)) sim.combat.npcFire(gunner, c, ACCURACY, true);
      }
    }
    st.launches = st.launches.filter((l) => !l.boat.removed && !sim.slotOf(l.boat.driver));
  },
  reset(sim) {
    states.delete(sim);
  },
};

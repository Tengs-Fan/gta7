// The harbour police (with sim.streetCrime.gunfights): from three stars a launch with two officers comes after a player who
// takes to the water, whether in a boat or swimming, two of them from four. It keeps to water deep enough for it, comes up
// beside him and holds there, one officer shooting from the back; he who stops and keeps his hands empty is taken aboard
// under arrest. On land he is rid of them: they wait off the shore for a while and go home. Not during a job, whose own
// boats are out. Draws from its own generator.

import { clamp, wrapAngle } from '../core/math';
import { Rng } from '../core/rng';
import type { Vehicle } from './entities';
import type { PlayerSlot } from './playerSlot';
import type { Sim } from './sim';
import { isGun } from './specs';
import { registerSystem } from './systems';

/** From this many stars, and how many launches by level. */
const LAUNCHES = [0, 0, 0, 1, 2, 2] as const;
/** He is on the water this long (s) before the first is out, and so long between two. */
const FIRST = 9;
const GAP = 16;
/** They put out so far (m) from him, out of sight. */
const OUT_MIN = 130;
const OUT_MAX = 240;
/** Water this deep (m) carries them. */
const DEEP = 1.1;
/** How far ahead (m) the helmsman looks for it, by speed (s) and at least. */
const LOOK_S = 1.9;
const LOOK_MIN = 14;
/** The headings he tries, off the one he wants. */
const TRIES = [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.5, -1.5, 2.1, -2.1, 2.8] as const;
/** The officer in the back shoots from within this (m), and this well. */
const FIRE_RANGE = 42;
const AIM = [0, 0, 0, 0.16, 0.22, 0.28] as const;
/** Alongside a boat that lies still or a swimmer, for so long (s), they have him. */
const ALONGSIDE = 6.5;
const TAKEN = 2.6;
/** They turn for home so long (s) after he has left the water, and are gone this far (m) off. */
const WAITS = 14;
const GONE = 190;
/** Aground or held up so long (s) out of his sight they give up. */
const STUCK = 7;

interface Launch {
  boat: Vehicle;
  slot: PlayerSlot;
  stuck: number;
}

interface Water {
  afloat: number;
  ashore: number;
  sentAt: number;
  beside: number;
}

class HarbourPolice {
  readonly launches: Launch[] = [];
  private readonly water = new Map<PlayerSlot, Water>();
  private readonly rng: Rng;

  constructor(private readonly sim: Sim) {
    this.rng = new Rng(((sim.seed * 2654435789) ^ 0x68617262) >>> 0);
  }

  update(dt: number): void {
    const { sim } = this;
    for (const slot of sim.players) {
      let w = this.water.get(slot);
      if (!w) this.water.set(slot, (w = { afloat: 0, ashore: Infinity, sentAt: -Infinity, beside: 0 }));
      const c = slot.character;
      const on = c.alive && (c.state === 'swimming' || c.vehicle?.spec.class === 'boat');
      w.afloat = on ? w.afloat + dt : 0;
      w.ashore = on ? 0 : w.ashore + dt;
      const level = slot.down || sim.missions.active ? 0 : slot.wanted.level;
      const mine = this.launches.filter((l) => l.slot === slot && l.boat.drivable && !!l.boat.driver?.alive).length;
      if (sim.policeEnabled && w.afloat > FIRST && mine < LAUNCHES[level]! && sim.time - w.sentAt > GAP && this.send(slot)) w.sentAt = sim.time;
      let near = false;
      for (const l of this.launches) if (l.slot === slot) near = this.sail(l, level, w, dt) || near;
      w.beside = near ? w.beside + dt : Math.max(0, w.beside - 2 * dt);
      if (w.beside > TAKEN) {
        w.beside = 0;
        sim.bustPlayer(slot);
      }
    }
    for (let i = this.launches.length - 1; i >= 0; i--) {
      const { boat, slot } = this.launches[i]!;
      // (A player who left the game takes his launches with him.)
      if (!sim.players.includes(slot)) this.recall(boat);
      if (boat.removed) this.launches.splice(i, 1);
    }
  }

  private recall(boat: Vehicle): void {
    for (const c of boat.occupants()) if (c.isLaw) this.sim.removeCharacter(c);
    this.sim.removeVehicle(boat);
  }

  private send(slot: PlayerSlot): boolean {
    const { sim, rng } = this;
    const p = slot.pos();
    for (let k = 0; k < 10; k++) {
      const a = rng.range(-Math.PI, Math.PI);
      const r = rng.range(OUT_MIN, OUT_MAX);
      const x = p.x + Math.sin(a) * r;
      const z = p.z + Math.cos(a) * r;
      if (!this.clear(x, z, wrapAngle(a + Math.PI), 30) || sim.isVisible(x, 1, z, 200)) continue;
      const boat = sim.spawnVehicle('speedboat', x, z, wrapAngle(a + Math.PI), 0x1b2c4a);
      boat.owner = 'mission';
      boat.persistent = true;
      for (let seat = 0; seat < 2; seat++) {
        const c = sim.spawnCharacter('cop', x, z);
        sim.police.equipOfficer(c, null, slot.id);
        c.persistent = true;
        sim.seat(c, boat, seat === 0 ? 0 : 2);
      }
      this.launches.push({ boat, slot, stuck: 0 });
      return true;
    }
    return false;
  }

  /** Deep water from (x, z) for `far` m along `heading`. */
  private clear(x: number, z: number, heading: number, far: number): boolean {
    const sx = Math.sin(heading);
    const sz = Math.cos(heading);
    for (let d = 0; d <= far; d += 5) if (this.sim.world.waterDepth(x + sx * d, z + sz * d) < DEEP) return false;
    return true;
  }

  /** One launch's helm and guns for a frame. True while it lies beside a man who gives himself up. */
  private sail(l: Launch, level: number, w: Water, dt: number): boolean {
    const { sim } = this;
    const { boat, slot } = l;
    if (boat.removed) return false;
    const crew = boat.occupants().filter((c) => c.alive && c.isLaw);
    const p = slot.pos();
    const dx = p.x - boat.pos.x;
    const dz = p.z - boat.pos.z;
    const d = Math.hypot(dx, dz);
    const done = LAUNCHES[level]! === 0 || w.ashore > WAITS;
    const over = !boat.drivable || !boat.driver?.alive || !crew.length;
    boat.siren = !over && !done;
    if (over || l.stuck > STUCK || (done && d > GONE)) {
      if (d > 60 && !sim.isVisible(boat.pos.x, 1, boat.pos.z, 200)) {
        this.recall(boat);
        return false;
      }
      if (over) return false;
    }
    const u = slot.character;
    const his = u.vehicle;
    const lost = slot.wanted.searching;
    // To where he will be by the time they are there; to where he was seen last, if they have lost him; or home.
    const ahead = lost ? 0 : clamp(d / 24, 0, 3);
    const v = his ?? u;
    let gx = lost ? slot.wanted.lastSeenX : p.x + v.vel.x * ahead;
    let gz = lost ? slot.wanted.lastSeenZ : p.z + v.vel.z * ahead;
    if (done) {
      gx = boat.pos.x - dx;
      gz = boat.pos.z - dz;
    }
    const gd = Math.hypot(gx - boat.pos.x, gz - boat.pos.z);
    const want = Math.atan2(gx - boat.pos.x, gz - boat.pos.z);
    const look = Math.max(LOOK_MIN, boat.speed * LOOK_S);
    // The clear way nearest the one he wants.
    let way: number | null = null;
    for (const t of TRIES) {
      if (this.clear(boat.pos.x, boat.pos.z, want + t, Math.min(look, Math.max(LOOK_MIN, gd)))) {
        way = want + t;
        break;
      }
    }
    const off = wrapAngle((way ?? want) - boat.heading);
    const hisSpeed = Math.hypot(v.vel.x, v.vel.z);
    // Beside him they go as fast as he does; a swimmer they come up to slowly.
    const close = done ? 24 : clamp(hisSpeed + (d - (hisSpeed < 2 ? 4.5 : 9)) * 0.55, 0, u.state === 'swimming' && d < 30 ? 6 : 30);
    const pace = way === null ? 0 : Math.abs(off) > 1.1 ? 5 : Math.abs(off) > 0.5 ? Math.min(close, 12) : close;
    boat.controls.steer = clamp(-2.2 * off, -1, 1);
    boat.controls.throttle = boat.speed < pace ? 1 : 0;
    boat.controls.brake = boat.speed > pace + 1 ? 0.6 : 0;
    boat.controls.handbrake = false;
    l.stuck = (boat.speed < 0.8 && pace > 3) || way === null ? l.stuck + dt : Math.max(0, l.stuck - dt);
    // Nose to the shore: back off it.
    if (l.stuck > 1.5) {
      boat.controls.throttle = 0;
      boat.controls.brake = 1;
    }

    if (done || lost || !u.alive) return false;
    const armed = !his && isGun(u.inventory.current);
    // A man who lies still with empty hands is not shot at; he is taken in.
    const yields = hisSpeed < 2.5 && !armed && sim.time - slot.wanted.lastCopAssaultAt > 8;
    if (!yields && d < FIRE_RANGE) {
      for (const c of boat.passengers) {
        if (!c?.alive || !c.isLaw) continue;
        const m = sim.combat.muzzle(c, true);
        // In bursts, with time between them to get out of the way.
        if ((sim.time + boat.id * 1.7) % 4.4 < 1.8 && sim.world.lineOfSight(m.x, m.y, m.z, p.x, p.y + 0.8, p.z) && !sim.combat.bystanderInFire(c, u)) sim.combat.npcFire(c, u, AIM[level]!, true);
      }
    }
    return yields && d < ALONGSIDE && w.ashore === 0;
  }
}

const crews = new WeakMap<Sim, HarbourPolice>();
/** The harbour police of `sim`. */
export function harbourPolice(sim: Sim): HarbourPolice {
  let h = crews.get(sim);
  if (!h) crews.set(sim, (h = new HarbourPolice(sim)));
  return h;
}

registerSystem({
  id: 'harbourPolice',
  slot: 'afterTraffic',
  update(sim, dt) {
    if (sim.streetCrime.gunfights) harbourPolice(sim).update(dt);
  },
  reset(sim) {
    crews.delete(sim);
  },
});

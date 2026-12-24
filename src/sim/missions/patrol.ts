// The harbour patrol of The Angel's Share: one boat on a fixed round, with a searchlight. It hears an engine from as far as
// that engine carries, and sees what its light falls on; an island between the two of them hides him from both.

import { WATER_Y } from '../../world/constants';
import type { StaticWorld } from '../../world/staticWorld';
import type { Objective } from '../activities';
import type { Vehicle } from '../entities';
import type { MissionCtx } from './runner';

/** How far (m) a running engine is heard; with the engine off only the light finds him. */
const HEARD: Readonly<Record<string, number>> = { speedboat: 85, dinghy: 38 };
/** The searchlight's circle (its radius, m). */
export const LAMP_CIRCLE = 8;
/** How far ahead of the boat it wanders and how fast it moves (m/s). */
const AHEAD = 44;
const SWING = 0.8;
const LAMP_SPEED = 34;
/** Over the water (m). */
const LAMP_Y = 3.4;
/** Heard for so long (s), or lit for so long, and they have him. */
const TO_HEAR = 1.6;
const TO_SEE = 0.5;
/** Then he has this long (s) to be out of their sight for HIDDEN_FOR s. */
export const TO_HIDE = 10;
const HIDDEN_FOR = 1;
/** They lose him farther off than this (m) in any case. */
const SIGHT = 170;
const CRUISE = 7.5;

export interface Patrol {
  readonly boat: Vehicle;
  /** 0..1: how near they are to noticing him. */
  notice: number;
  /** They have him in the light: seconds left to hide, or null. */
  sees: number | null;
  /** They noticed him so many times, and he got away so many. */
  noticed: number;
  slipped: number;
  /** They have given him to the police. */
  reported: boolean;
}

/** Whether there is land between the two points, a flat island being enough to hide a boat. */
export function landBetween(world: StaticWorld, ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4);
  for (let i = 1; i < n; i++) if (world.waterDepth(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n) < 0) return true;
  return false;
}

/** Within this (m) of the dock a boat is one of those that lie there. */
const AT_DOCK = 34;

/** Puts the patrol on its round, `from` 0..1 of the way round, until the job is over. */
export function harbourPatrol(m: MissionCtx, course: ReadonlyArray<readonly [number, number]>, from: number, dock: { x: number; z: number }): Patrol {
  const { sim } = m;
  let next = Math.floor(from * course.length) % course.length;
  const [x, z] = course[next]!;
  next = (next + 1) % course.length;
  const boat = m.spawnVehicle('speedboat', x, z, Math.atan2(course[next]![0] - x, course[next]![1] - z), 0xf2f4f6);
  boat.pos.y = WATER_Y;
  m.addDriver(boat, 'mission', 'traffic');
  boat.ai = null;
  // (On his map while he is on the water; on land it is nothing to him, and the GPS must not lead to it.)
  let mk: Objective | null = null;
  const st: Patrol = { boat, notice: 0, sees: null, noticed: 0, slipped: 0, reported: false };
  const at = { x, z };
  let hidden = 0;
  let t = 0;
  m.watch((dt) => {
    if (boat.removed || !boat.drivable || !boat.driver?.alive) {
      if (mk) m.unmark(mk);
      m.lamp = null;
      st.notice = 0;
      st.sees = null;
      return;
    }
    t += dt;
    // Round and round.
    let [gx, gz] = course[next]!;
    if (Math.hypot(gx - boat.pos.x, gz - boat.pos.z) < 9) {
      next = (next + 1) % course.length;
      [gx, gz] = course[next]!;
    }
    const turn = Math.atan2(gx - boat.pos.x, gz - boat.pos.z) - boat.heading;
    const off = Math.atan2(Math.sin(turn), Math.cos(turn));
    boat.controls.steer = Math.max(-1, Math.min(1, -2 * off));
    const pace = Math.abs(off) > 0.9 ? 4 : CRUISE;
    boat.controls.throttle = boat.speed < pace ? 0.6 : 0;
    boat.controls.brake = boat.speed > pace + 1.5 ? 0.4 : 0;
    boat.controls.handbrake = false;

    const p = sim.playerPos();
    const his = sim.player.vehicle?.spec.class === 'boat' ? sim.player.vehicle : null;
    const afloat = !!his || sim.player.state === 'swimming';
    if (afloat !== !!mk) {
      if (mk) m.unmark(mk);
      mk = afloat ? m.markEnemy(boat, 'Harbour patrol') : null;
    }
    const d = Math.hypot(p.x - boat.pos.x, p.z - boat.pos.z);
    const open = afloat && !st.reported && Math.hypot(p.x - dock.x, p.z - dock.z) > AT_DOCK && d < SIGHT && !landBetween(sim.world, boat.pos.x, boat.pos.z, p.x, p.z);
    const heard = open && !!his && (his.controls.throttle > 0.15 || his.controls.brake > 0.15) && d < (HEARD[his.kind] ?? 70);
    const lit = open && Math.hypot(p.x - at.x, p.z - at.z) < LAMP_CIRCLE;
    if (st.sees === null) {
      st.notice = Math.max(0, Math.min(1, st.notice + (lit ? dt / TO_SEE : heard ? dt / TO_HEAR : -dt / 3)));
      if (st.notice >= 1) {
        st.sees = TO_HIDE;
        st.noticed++;
        hidden = 0;
      }
    } else {
      hidden = open ? 0 : hidden + dt;
      if (open) st.sees -= dt;
      if (hidden > HIDDEN_FOR) {
        st.sees = null;
        st.notice = 0;
        st.slipped++;
      } else if (st.sees <= 0) {
        st.sees = null;
        st.notice = 0;
        st.reported = true;
      }
    }
    // The light: to and fro over the water ahead, or to where they hear him.
    const a = boat.heading + SWING * Math.sin(t * 0.7);
    const to = open && (st.sees !== null || st.notice > 0.35) ? p : { x: boat.pos.x + Math.sin(a) * AHEAD, z: boat.pos.z + Math.cos(a) * AHEAD };
    const far = Math.hypot(to.x - at.x, to.z - at.z);
    const k = far > 0 ? Math.min(1, (LAMP_SPEED * dt) / far) : 0;
    at.x += (to.x - at.x) * k;
    at.z += (to.z - at.z) * k;
    m.lamp = { x: boat.pos.x, y: WATER_Y + LAMP_Y, z: boat.pos.z, atX: at.x, atZ: at.z };
  });
  return st;
}

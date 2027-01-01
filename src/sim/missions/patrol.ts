// The harbour patrol of The Angel's Share: one boat on a fixed round, with a searchlight. It hears a loud engine from far
// beyond what it sees, through an island too, and comes that way along its round; but only the light finds him. An island
// between the two hides him from that, and a boat faster than theirs is soon too far off for it. Close by they see a boat's wake without the light.

import { WATER_Y } from '../../world/constants';
import type { StaticWorld } from '../../world/staticWorld';
import type { Objective } from '../activities';
import type { Vehicle } from '../entities';
import type { MissionCtx } from './runner';

/** How far (m) a running engine is heard over their own: the Puffin's is not, nor oars. */
const HEARD: Readonly<Record<string, number>> = { speedboat: 180, dinghy: 0, rowboat: 0, sloop: 60 };
const HEARD_ELSE = 120;
/** A boat under way so near (m) they make out without the light; one that lies still they do not. */
const WAKE_SEEN = 22;
/** They go on looking for what they heard for so long (s) after the last of it. */
const CURIOUS = 5;
/** The searchlight's circle (its radius, m). */
export const LAMP_CIRCLE = 8;
/** How far ahead of the boat it wanders and how fast it moves (m/s). */
const AHEAD = 40;
const SWING = 0.7;
const LAMP_SPEED = 34;
/** Where they hear him the light goes looking, so far (m) to either side of it, and only this near (m). */
const LOOKS = 16;
const LOOKS_WITHIN = 80;
/** How far the light carries (m). */
const LAMP_REACH = 105;
/** Over the water (m). */
const LAMP_Y = 2.7;
/** Lit for so long (s), and they have him. */
const TO_SEE = 0.5;
/** Then he has this long (s) to be out of their sight for HIDDEN_FOR s. */
export const TO_HIDE = 14;
const HIDDEN_FOR = 1;
/** They lose him farther off than this (m) in any case. */
const SIGHT = 110;
/** On their round, after something heard, and after him (m/s): faster than a Puffin, slower than a Muskie. */
const CRUISE = 7.5;
const CURIOUS_PACE = 9;
const CHASE = 12.5;

export interface Patrol {
  readonly boat: Vehicle;
  /** 0..1: how near they are to noticing him. */
  notice: number;
  /** They have heard his engine, and are coming to look. */
  hears: boolean;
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
  const n = course.length;
  /** Between which two points of its round the boat is: this one and the one after it; and which way it goes. */
  let leg = Math.floor(from * n) % n;
  let dir: 1 | -1 = 1;
  const [x, z] = course[leg]!;
  const next = (leg + 1) % n;
  const boat = m.spawnVehicle('policeboat', x, z, Math.atan2(course[next]![0] - x, course[next]![1] - z));
  boat.pos.y = WATER_Y;
  m.addDriver(boat, 'mission', 'traffic');
  boat.ai = null;
  // (On his map while he is on the water; on land it is nothing to him, and the GPS must not lead to it.)
  let mk: Objective | null = null;
  const st: Patrol = { boat, notice: 0, hears: false, sees: null, noticed: 0, slipped: 0, reported: false };
  const at = { x, z };
  let hidden = 0;
  let t = 0;
  /** Since they last heard him (s), and where that was. */
  let quiet = Infinity;
  const sound = { x, z };
  /** Which way round is the shorter to the point of the round nearest (gx, gz), 0 where they are there. */
  const towards = (gx: number, gz: number): 1 | -1 | 0 => {
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.hypot(course[i]![0] - gx, course[i]![1] - gz) < Math.hypot(course[best]![0] - gx, course[best]![1] - gz)) best = i;
    if (Math.hypot(course[best]![0] - boat.pos.x, course[best]![1] - boat.pos.z) < 14) return 0;
    const far = (d: 1 | -1): number => {
      let i = d > 0 ? (leg + 1) % n : leg;
      let len = Math.hypot(course[i]![0] - boat.pos.x, course[i]![1] - boat.pos.z);
      for (; i !== best; i = (i + d + n) % n) {
        const j = (i + d + n) % n;
        len += Math.hypot(course[j]![0] - course[i]![0], course[j]![1] - course[i]![1]);
      }
      // (Not to and fro for a few metres.)
      return len - (d === dir ? 25 : 0);
    };
    return far(1) <= far(-1) ? 1 : -1;
  };
  m.watch((dt) => {
    if (boat.removed || !boat.drivable || !boat.driver?.alive) {
      if (mk) m.unmark(mk);
      m.lamp = null;
      st.hears = false;
      st.notice = 0;
      st.sees = null;
      return;
    }
    t += dt;
    boat.siren = st.sees !== null;
    // Round and round; or along its round to where he is, or was heard.
    const after = st.sees !== null || st.hears;
    const way = after ? towards(sound.x, sound.z) : 1;
    if (way) dir = way;
    let [gx, gz] = course[dir > 0 ? (leg + 1) % n : leg]!;
    if (Math.hypot(gx - boat.pos.x, gz - boat.pos.z) < 9) {
      leg = (leg + dir + n) % n;
      [gx, gz] = course[dir > 0 ? (leg + 1) % n : leg]!;
    }
    const turn = Math.atan2(gx - boat.pos.x, gz - boat.pos.z) - boat.heading;
    const off = Math.atan2(Math.sin(turn), Math.cos(turn));
    boat.controls.steer = Math.max(-1, Math.min(1, -2 * off));
    const pace = after && !way ? 0 : Math.abs(off) > 0.9 ? 4 : Math.abs(off) > 0.35 ? CRUISE : st.sees !== null ? CHASE : st.hears ? CURIOUS_PACE : CRUISE;
    boat.controls.throttle = boat.speed < pace ? (pace > CRUISE ? 1 : 0.6) : 0;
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
    const away = !st.reported && Math.hypot(p.x - dock.x, p.z - dock.z) > AT_DOCK;
    quiet = away && !!his && (his.controls.throttle > 0.15 || his.controls.brake > 0.15) && d < (HEARD[his.kind] ?? HEARD_ELSE) ? 0 : quiet + dt;
    st.hears = afloat && away && quiet < CURIOUS;
    if (quiet === 0 || (st.sees !== null && open)) {
      sound.x = p.x;
      sound.z = p.z;
    }
    const wake = !!his && his.speed > 2 && d < WAKE_SEEN;
    const lit = open && (wake || Math.hypot(p.x - at.x, p.z - at.z) < LAMP_CIRCLE);
    if (st.sees === null) {
      st.notice = Math.max(0, Math.min(1, st.notice + (lit ? dt / TO_SEE : -dt / 3)));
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
    // The light: to and fro over the water ahead, or to where they hear him, if it carries so far.
    const a = boat.heading + SWING * Math.sin(t * 0.7);
    const look = Math.sin(t * 1.1) * LOOKS;
    const to = open && d < LAMP_REACH && (st.sees !== null || st.notice > 0) ? p : open && st.hears && d < LOOKS_WITHIN ? { x: sound.x + ((sound.z - boat.pos.z) / d) * look, z: sound.z - ((sound.x - boat.pos.x) / d) * look } : { x: boat.pos.x + Math.sin(a) * AHEAD, z: boat.pos.z + Math.cos(a) * AHEAD };
    const far = Math.hypot(to.x - at.x, to.z - at.z);
    const k = far > 0 ? Math.min(1, (LAMP_SPEED * dt) / far) : 0;
    at.x += (to.x - at.x) * k;
    at.z += (to.z - at.z) * k;
    m.lamp = { x: boat.pos.x, y: WATER_Y + LAMP_Y, z: boat.pos.z, atX: at.x, atZ: at.z };
  });
  return st;
}

// Isolde Finch's people on the road: white cars with a driver and somebody at the window with a gun. They come after the
// player until their car is done for or he has lost them. And Kestrel Road, which no map of streets knows: a car on it is
// driven from one point of the climb to the next.

import { clamp, wrapAngle } from '../../core/math';
import { KESTREL_LENGTH, kestrelPoint, kestrelProjection } from '../../world/country/kestrelRoute';
import type { Character, Vehicle } from '../entities';
import type { Objective } from '../activities';
import type { VehicleKind } from '../specs';
import type { MissionCtx } from './runner';
import type { LaneSpot } from './spots';
import { uniform, WHITE } from './cedar';

/** Farther off than this (m) for so long (s), and they have lost him. */
const LOST_AT = 230;
const LOST_FOR = 6;
/** They shoot from this near (m), in bursts, and hit with this share of it. */
const SHOOTS = 30;
const AIM = 0.11;

export interface Hunt {
  /** How many of them are still after him. */
  left(): number;
  /** One of them is within `r` m. */
  near(r: number): boolean;
  /** One more car: at `at`, or on a road out of his sight. */
  send(kind: VehicleKind, at?: LaneSpot): Vehicle | null;
  /** A car of the job's own, its crew in it, joins. */
  join(car: Vehicle): void;
  stop(): void;
}

/** Puts somebody with a gun in the passenger seat. */
export function gunner(m: MissionCtx, v: Vehicle): Character {
  const c = uniform(m.spawnCharacter('gang', v.pos.x, v.pos.z, 'stand', 'smg'));
  m.sim.seat(c, v, 1);
  return c;
}

/** Shots out of the window of `v`, one burst a while, at a player in sight. */
function windowFire(m: MissionCtx, v: Vehicle, dt: number, looks: Map<Vehicle, { in: number; clear: boolean }>): void {
  const { sim } = m;
  const c = v.passengers[0];
  const p = sim.player;
  if (!c?.alive || !p.alive || sim.playerDown) return;
  const d = sim.distToPlayer(v.pos.x, v.pos.z);
  if (d > SHOOTS || d < 3 || (sim.time * 0.42 + v.id * 0.37) % 1 > 0.42) return;
  let look = looks.get(v);
  if (!look) looks.set(v, (look = { in: 0, clear: false }));
  look.in -= dt;
  if (look.in <= 0) {
    const from = sim.combat.muzzle(c, true);
    const at = sim.playerPos();
    look.in = 0.25;
    look.clear = sim.world.lineOfSight(from.x, from.y, from.z, at.x, at.y + 1, at.z);
  }
  if (look.clear && !sim.combat.inLineOfFire(c, p, () => true)) sim.combat.npcFire(c, p, AIM, true);
}

export function hunt(m: MissionCtx): Hunt {
  const { sim } = m;
  interface Tail {
    v: Vehicle;
    driver: Character | null;
    mark: Objective | null;
    away: number;
  }
  const tails: Tail[] = [];
  const looks = new Map<Vehicle, { in: number; clear: boolean }>();
  const on = (t: Tail) => !!t.mark;
  const join = (v: Vehicle) => {
    if (v.ai) {
      v.ai.hold = false;
      v.ai.setPolicy('chase');
      v.ai.target = sim.player;
    }
    tails.push({ v, driver: v.driver, mark: m.markEnemy(v, "Finch's people"), away: 0 });
  };
  const id = m.watch((dt) => {
    for (const t of tails) {
      if (!t.mark) continue;
      const { v, driver } = t;
      t.away = sim.distToPlayer(v.pos.x, v.pos.z) > LOST_AT ? t.away + dt : 0;
      const out = v.removed || !v.drivable || v.driver !== driver || !driver?.alive;
      if (!out && t.away < LOST_FOR) {
        windowFire(m, v, dt, looks);
        continue;
      }
      m.unmark(t.mark);
      t.mark = null;
      // They turn round and go home.
      if (!out) v.ai?.setPolicy('traffic');
    }
  });
  return {
    left: () => tails.filter(on).length,
    near: (r) => tails.some((t) => on(t) && sim.distToPlayer(t.v.pos.x, t.v.pos.z) < r),
    send(kind, at) {
      const spot = at ?? m.laneSpotNear(90, 170);
      if (!spot) return null;
      const v = m.spawnDriver(kind, spot.lane, spot.s, 'gang', 'chase');
      v.color = WHITE;
      if (v.driver) uniform(v.driver);
      if (v.spec.seats > 1) gunner(m, v);
      join(v);
      return v;
    },
    join,
    stop() {
      m.unwatch(id);
      for (const t of tails) if (t.mark) m.unmark(t.mark);
    },
  };
}

/** The hairpins of Kestrel Road, in metres from the bridge (kestrelRoute.ts climb). */
export const HAIRPINS = [[201, 308], [693, 787], [1146, 1237]] as const;

/** Where on Kestrel Road (x, z) is: metres up from the bridge. */
export const upTheRoad = (x: number, z: number): number => clamp(kestrelProjection(x, z).s, 0, KESTREL_LENGTH);

/** Has `v` driven down Kestrel Road after the player, at its own pace where he is far ahead and on his bumper where he is not. */
export function downTheRoad(m: MissionCtx, v: Vehicle, side: number): void {
  const { sim } = m;
  const driver = v.driver;
  v.ai = null;
  let held = 0;
  let back = 0;
  m.watch((dt) => {
    const c = v.controls;
    if (v.removed || !v.drivable || v.driver !== driver || !driver?.alive) return;
    const s = upTheRoad(v.pos.x, v.pos.z);
    const at = kestrelPoint(s - 6 - v.speed * 0.55);
    // Right-hand side going down, a little apart from one another.
    const [gx, gz] = [at.x + Math.cos(at.heading) * side, at.z - Math.sin(at.heading) * side];
    const off = wrapAngle(Math.atan2(gx - v.pos.x, gz - v.pos.z) - v.heading);
    const ahead = s - upTheRoad(sim.playerPos().x, sim.playerPos().z);
    const bend = HAIRPINS.some(([a, b]) => s - v.speed * 1.5 < b + 14 && s > a - 10);
    const pace = Math.min(bend ? 9.5 : 21, ahead < 9 ? (sim.player.vehicle?.speed ?? 0) + 2 : 30);
    held = v.speed < 1 && back <= 0 ? held + dt : 0;
    if (held > 1.6) [held, back] = [0, 1.3];
    back -= dt;
    const turned = back > 0;
    c.steer = clamp(off * (turned ? 1.6 : -1.9), -1, 1);
    c.throttle = turned ? 0 : v.speed < pace ? 1 : 0;
    c.brake = turned ? 1 : v.speed > pace + 1.5 ? 0.8 : 0;
    c.handbrake = false;
  });
}

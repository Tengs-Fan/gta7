// What happens on the drives of a job: the calls its contact makes meanwhile, each about what is going on, and the
// small things met on the road (a pile-up, a patrol, a gang's car), so that no drive is a minute and a half of nothing.

import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import { lineSeconds } from '../speech';
import { registerSystem } from '../systems';
import type { Lane } from '../../world/roads';
import { TIBURONES } from './helpers';
import type { MissionCtx } from './runner';

const LOU_PHONE = 'Mama Lou (phone)';
const DEX_PHONE = 'Dex Moreau (phone)';

export type Line = readonly [speaker: string, text: string];

export interface Calls {
  /** Said once each, as soon as what it is about is so (the first listed first). */
  when?: ReadonlyArray<readonly [() => boolean, Line]>;
  /** Said in turn, each once nothing has been said for QUIET s. */
  chat?: readonly Line[];
}

/** Nothing said for this long (s) while he drives, and the contact finds something to say. */
const QUIET = 20;
/** Two calls are at least this far (s) apart. */
const GAP = 2.5;

/** Has the contact call the player while the job goes on (until unwatch). A call never holds the job up, and gives way to its lines. */
export function onTheWay(m: MissionCtx, calls: Calls): number {
  const when = [...(calls.when ?? [])];
  const chat = [...(calls.chat ?? [])];
  let quiet = 0;
  return m.watch((dt) => {
    quiet = m.speaking ? 0 : quiet + dt;
    // Every tick, a line or no: what it is about may be over before the last one is.
    const due = when.findIndex(([so]) => so());
    if (quiet < GAP || m.sim.playerDown) return;
    if (due >= 0) m.call(...when.splice(due, 1)[0]![1]);
    else if (quiet >= QUIET && chat.length > 0 && m.sim.wanted.level === 0) m.call(...chat.shift()!);
  });
}

/** So for a moment once the player has crashed the car he drives, hard enough to cost it. */
export function crashed(sim: Sim): () => boolean {
  let car: Vehicle | null = null;
  let health = 0;
  let until = -1;
  return () => {
    const v = sim.player.vehicle;
    if (v && v === car && v.health < health - v.spec.health * 0.05) until = sim.time + 4;
    car = v;
    health = v?.health ?? 0;
    return sim.time < until;
  };
}

/** So while the police are after the player. */
export const hunted = (sim: Sim) => () => sim.wanted.level > 0;

/** So within `r` m of a point, in a car or, with `onFoot`, not. */
export const near = (sim: Sim, at: { x: number; z: number }, r: number) => () => sim.distToPlayer(at.x, at.z) < r;

/** So once a car met on the road is in front of the player, within `r` m of him. */
export function met(sim: Sim, car: () => Vehicle | null, r: number): () => boolean {
  return () => {
    const v = car();
    const p = sim.player.vehicle;
    if (!v || v.removed || !p) return false;
    const [dx, dz] = [v.pos.x - p.pos.x, v.pos.z - p.pos.z];
    return Math.hypot(dx, dz) < r && dx * Math.sin(p.heading) + dz * Math.cos(p.heading) > 0;
  };
}

interface Spot {
  lane: Lane;
  s: number;
  x: number;
  z: number;
}

/** Off the junctions by this much (m) at least. */
const CLEAR_OF_NODE = 28;

/**
 * A clear spot on the player's own way to `to`, `min` to `max` m of road ahead of him and out of his sight (or as good as,
 * from UNSEEN m on): on the kerb lane of a road with `lanes` lanes his way at least, or, `oncoming`, on the one coming at him.
 */
function aheadOf(sim: Sim, to: { x: number; z: number }, min: number, max: number, lanes: number, oncoming = false): Spot | null {
  const v = sim.player.vehicle;
  if (!v) return null;
  const { roads } = sim;
  const on = roads.nearestLane(v.pos.x, v.pos.z, v.heading);
  if (on.dist > 4) return null;
  const route = [on.lane.from, ...(roads.findRoute(on.lane.to, roads.nearestNode(to.x, to.z).id) ?? [on.lane.to])];
  // How far into the leg he is; negative for how far off a later one is.
  let at = on.s;
  for (let i = 0; i + 1 < route.length && -at < max; i++) {
    const his = roads.lanesBetween(route[i]!, route[i + 1]!);
    const kerb = his.reduce<Lane | null>((k, l) => (!k || l.index > k.index ? l : k), null);
    if (!kerb) return null;
    const back = oncoming ? roads.lanesBetween(route[i + 1]!, route[i]!)[0] : kerb;
    if (back && his.length >= lanes) {
      for (let s = Math.max(CLEAR_OF_NODE, at + min); s <= Math.min(kerb.length - CLEAR_OF_NODE, at + max); s += 12) {
        const own = oncoming ? back.length - s : s;
        const x = back.sx + back.dx * own;
        const z = back.sz + back.dz * own;
        if (sim.isVisible(x, 1, z, UNSEEN) || !sim.traffic.isClear(x, z, 12)) continue;
        return { lane: back, s: own, x, z };
      }
    }
    at -= kerb.length;
  }
  return null;
}
const UNSEEN = 170;

/** Tries `make` each second from `after` s of driving on, until it has made something. */
function once<T>(m: MissionCtx, after: number, make: () => T | null): () => T | null {
  let made: T | null = null;
  let drive = 0;
  let wait = 0;
  const id = m.watch((dt) => {
    if ((m.sim.player.vehicle?.speed ?? 0) > 6) drive += dt;
    wait -= dt;
    if (drive < after || wait > 0 || m.sim.wanted.level > 0) return;
    wait = 1;
    made = make();
    if (made) m.unwatch(id);
  });
  return () => made;
}

/**
 * Two cars run into each other on the kerb lane of the player's way to `to`, the lane beside them free, and their drivers
 * argue about it on the pavement. Returns the car nearer him, once there is one.
 */
export function pileUp(m: MissionCtx, to: { x: number; z: number }, after: number): () => Vehicle | null {
  const { sim } = m;
  return once(m, after, () => {
    const at = aheadOf(sim, to, 130, 260, 2);
    if (!at) return null;
    const { dx, dz, heading } = at.lane;
    // (Kerbside: to the right of the way it runs.)
    const [kx, kz] = [-dz, dx];
    const put = (kind: 'sedan' | 'compact', along: number, side: number, turn: number) => m.spawnVehicle(kind, at.x + dx * along + kx * side, at.z + dz * along + kz * side, heading + turn);
    const behind = put('sedan', 0, 0.3, 0.22);
    const front = put('compact', 4.7, 0.7, -0.75);
    const [hx, hz] = [(behind.pos.x + front.pos.x) / 2, (behind.pos.z + front.pos.z) / 2];
    sim.onVehicleImpact(behind, front, 13, hx, hz, false, -dx, -dz);
    sim.onVehicleImpact(front, behind, 11, hx, hz, false, dx, dz);
    const drivers: Character[] = [];
    for (const k of [-0.9, 0.9]) {
      const s = sim.world.findFreeSpot(at.x + dx * (2.4 + k) + kx * 4.6, at.z + dz * (2.4 + k) + kz * 4.6, 0.4, 4);
      if (s) drivers.push(m.spawnCharacter('mission', s.x, s.z, 'stand'));
    }
    const [a, b] = drivers;
    if (a && b) {
      a.heading = Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
      b.heading = a.heading + Math.PI;
      m.watch(() => {
        const turn = Math.floor(sim.time / 2.3) % 2 === 0;
        for (const [c, o, speaks] of [[a, b, turn], [b, a, !turn]] as const) c.talk = c.brain?.mode === 'stand' && c.state === 'normal' ? { speaks, to: o, gives: null } : null;
      });
    }
    return behind;
  });
}

/** A police car on its round, on the player's way to `to`. */
export function patrol(m: MissionCtx, to: { x: number; z: number }, after: number): () => Vehicle | null {
  const { sim } = m;
  return once(m, after, () => {
    const at = aheadOf(sim, to, 90, 240, 1, true) ?? aheadOf(sim, to, 90, 240, 1);
    return at && sim.police.patrol(at.lane, at.s);
  });
}

/**
 * A car of the Tiburones coming the other way on the player's road to `to`: it drives by, and does not know him yet. It
 * makes for where he was, so as not to turn off before they meet, and is a car like any other once it is there.
 */
export function prowler(m: MissionCtx, to: { x: number; z: number }, after: number): () => Vehicle | null {
  const { sim } = m;
  return once(m, after, () => {
    const at = aheadOf(sim, to, 110, 260, 1, true);
    if (!at) return null;
    const { x, z } = sim.player.pos;
    const v = m.spawnDriver('muscle', at.lane, at.s, 'gang', 'traffic', { x, z });
    v.color = TIBURONES;
    const id = m.watch(() => {
      if (v.ai && !v.removed && Math.hypot(v.pos.x - x, v.pos.z - z) > 25) return;
      v.ai?.setPolicy('traffic');
      m.unwatch(id);
    });
    return v;
  });
}

// --- between jobs --------------------------------------------------------------

/** On the drive to a contact with a new job: who rings, once a session, with nothing said for BETWEEN s. */
const BETWEEN_JOBS: Readonly<Record<string, Line>> = {
  delivery: [LOU_PHONE, 'The other one can wait, baby, but not for long. My coffee is getting cold and so is this job.'],
  repo: [LOU_PHONE, 'Buyer called. He says you drive like the devil owes you money. Come home, I have something bigger.'],
  loose_lips: [DEX_PHONE, 'Kai, is it? Lou speaks well of you, and Lou speaks well of nobody. Do not park on my flowers.'],
};
const BETWEEN = 25;

interface Between {
  quiet: number;
  said: Set<string>;
}
const between = new WeakMap<Sim, Between>();

registerSystem({
  id: 'betweenJobs',
  slot: 'afterMissions',
  update(sim, dt) {
    if (sim.multiplayer) return;
    let b = between.get(sim);
    if (!b) {
      const fresh: Between = { quiet: 0, said: new Set() };
      sim.events.on('subtitle', () => (fresh.quiet = 0));
      between.set(sim, (b = fresh));
    }
    const v = sim.player.vehicle;
    if (sim.missions.active || sim.activities.busy || sim.playerDown || sim.wanted.level > 0 || !v) {
      b.quiet = 0;
      return;
    }
    if (v.speed > 5) b.quiet += dt;
    if (b.quiet < BETWEEN) return;
    const next = sim.missions.offers().find((d) => BETWEEN_JOBS[d.id] && !b.said.has(d.id));
    if (!next) return;
    b.said.add(next.id);
    const [speaker, text] = BETWEEN_JOBS[next.id]!;
    sim.events.emit('subtitle', { speaker, text, duration: lineSeconds(speaker, text) });
  },
});

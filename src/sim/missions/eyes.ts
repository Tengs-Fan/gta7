// Whoever keeps watch where the player has no business: guards on their rounds, a gate crew, somebody who looks back over
// her shoulder. Each sees as far ahead as there is light for and hardly at all behind; how near they all are to noticing
// him is one number, which the HUD shows. What comes of it is the job's to say.

import type { Character } from '../entities';
import type { Sim } from '../sim';
import type { Objective } from '../activities';
import type { MissionCtx } from './runner';
import { stopWalk, walkTo } from './walk';

type At = readonly [x: number, z: number];

export interface Watcher {
  c: Character;
  /** Walked to and fro, with a look about at either end. Absent: he stays where he is. */
  round?: readonly At[];
  /** Which way he looks where he stays (rad), and how far to either side of it he turns his head. */
  faces?: number;
  sweep?: number;
}

export interface EyesOpts {
  /** How far (m) they make somebody out. */
  reach: number;
  /** Seconds in plain sight at half that, and they have him. */
  takes: number;
  /** What he is doing looks right: nobody looks twice (false: he is seen as anybody is). */
  fits?: () => boolean;
  /** On the HUD while they look his way. */
  label: string;
}

export interface Eyes {
  /** 0..1. */
  notice: number;
  /** The most it has been. */
  most: number;
  /** One of them has seen him, for good. */
  seen: boolean;
  /** Whoever looks at him now. */
  by: Character | null;
  /** They no longer look out. */
  stop(): void;
}

const PACE = 1.35;
/** At either end of a round they stand this long (s). */
const PAUSE = 3.2;
/** The half angle they see in (cos). */
const AHEAD = 0.5;
/** Nearer than this (m) he is heard, whichever way they look: unless he goes softly. */
const HEARD = 3.2;
/** Crouched he is made out from this share of the distance. */
const LOW = 0.55;
const SHOT_HEARD = 70;

/** Whether `c` has the player in sight within `reach` m. */
export function inSight(sim: Sim, c: Character, reach: number): boolean {
  const p = sim.player;
  const at = sim.playerPos();
  const [dx, dz] = [at.x - c.pos.x, at.z - c.pos.z];
  const d = Math.hypot(dx, dz);
  const low = p.crouching && !p.vehicle;
  if (d > reach * (low ? LOW : 1) || Math.abs(at.y - c.pos.y) > 6) return false;
  const soft = low || (p.moveSpeed < 1.8 && !p.vehicle);
  if (!(d < HEARD && !soft) && (dx * Math.sin(c.heading) + dz * Math.cos(c.heading)) / (d || 1) < AHEAD) return false;
  return sim.world.lineOfSight(c.pos.x, c.pos.y + 1.55, c.pos.z, at.x, at.y + (low ? 0.8 : 1.3), at.z);
}

/** Sets `watchers` to their rounds and has them look out for the player until stopped. */
export function keepWatch(m: MissionCtx, watchers: readonly Watcher[], opts: EyesOpts): Eyes {
  const { sim } = m;
  const marks = new Map<Character, Objective>();
  const legs = watchers.map(() => ({ to: 1, dir: 1, rest: 0 }));
  for (const { c } of watchers) marks.set(c, m.markEnemy(c, ''));
  let t = 0;
  const id = m.watch((dt) => {
    t += dt;
    let most = 0;
    st.by = null;
    watchers.forEach(({ c, round, faces, sweep = 0.9 }, i) => {
      if (c.removed || !c.alive) {
        const mk = marks.get(c);
        if (mk) m.unmark(mk);
        marks.delete(c);
        return;
      }
      if (c.state !== 'normal' || c.vehicle) return;
      const leg = legs[i]!;
      if (round && round.length > 1) {
        const [x, z] = round[leg.to]!;
        if (leg.rest > 0) {
          leg.rest -= dt;
          c.heading += Math.sin(leg.rest * 2.1) * 0.9 * dt;
          if (leg.rest <= 0) {
            if (leg.to + leg.dir < 0 || leg.to + leg.dir >= round.length) leg.dir = -leg.dir;
            leg.to += leg.dir;
          }
        } else if (Math.hypot(x - c.pos.x, z - c.pos.z) < 0.7) {
          const end = leg.to === 0 || leg.to === round.length - 1;
          stopWalk(sim, c);
          if (end) leg.rest = PAUSE;
          else leg.to += leg.dir;
        } else walkTo(sim, c, x, z, PACE);
      } else if (faces !== undefined) c.heading = faces + Math.sin(t * 0.6 + i * 1.9) * sweep;
      if (!inSight(sim, c, opts.reach)) return;
      const d = sim.distToPlayer(c.pos.x, c.pos.z);
      const k = Math.min(2.5, 1.5 - d / opts.reach + (d < 5 ? 0.8 : 0));
      if (k > most) {
        most = k;
        st.by = c;
      }
    });
    if (most > 0 && !(opts.fits?.() ?? false)) st.notice += (most * dt) / opts.takes;
    else st.notice = Math.max(0, st.notice - dt / 4);
    if (sim.player.shotTimer > 0 && watchers.some(({ c }) => c.alive && sim.distToPlayer(c.pos.x, c.pos.z) < SHOT_HEARD)) st.notice = 1;
    st.most = Math.max(st.most, Math.min(1, st.notice));
    if (st.notice >= 1 && !st.seen) st.seen = true;
    m.counter = st.notice > 0.02 ? `${opts.label} ${Math.min(100, Math.round(st.notice * 100))}%` : null;
  });
  const st: Eyes = {
    notice: 0,
    most: 0,
    seen: false,
    by: null,
    stop() {
      m.unwatch(id);
      m.counter = null;
      for (const [c, mk] of marks) {
        m.unmark(mk);
        stopWalk(sim, c);
      }
      marks.clear();
    },
  };
  return st;
}

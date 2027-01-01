// The motion capture (src/assets/people/moves.json, from scripts/assets/people/build.mjs): each clip a turn in the world for
// every bone in every frame, whoever plays it.
import * as THREE from 'three';
import { ARMS, N } from './rig';

interface RawClip {
  frames: number;
  seconds: number;
  stride: number;
  once?: boolean;
  p: number[];
  q: string;
}
export interface RawMoves {
  hands: Record<string, number[]>;
  clips: Record<string, RawClip>;
}

export interface Clip {
  frames: number;
  seconds: number;
  /** Metres a cycle covers; 0 on the spot. */
  stride: number;
  /** Played through, not round and round. */
  once: boolean;
  p: number[];
  q: Float32Array;
}

function decode(raw: RawClip): Clip {
  const ints = new Int16Array(Uint8Array.from(atob(raw.q), (c) => c.charCodeAt(0)).buffer);
  const n = ints.length / 3;
  const q = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = ints[i * 3]! / 32767;
    const y = ints[i * 3 + 1]! / 32767;
    const z = ints[i * 3 + 2]! / 32767;
    q[i * 4] = x;
    q[i * 4 + 1] = y;
    q[i * 4 + 2] = z;
    q[i * 4 + 3] = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
  }
  return { frames: raw.frames, seconds: raw.seconds, stride: raw.stride, once: raw.once ?? false, p: raw.p, q };
}

/** How somebody talks and listens. */
export type Temper = 'calm' | 'angry' | 'nervous';

/**
 * The gestures in a sex's `talk` clips, by temper: which clip, and from when to when (s) in it. Between them the hands hang,
 * in the calm ones for up to 4 s. The largest is the first.
 */
export type Gesture = readonly [clip: number, from: number, to: number];
export const GESTURES: Readonly<Record<'m' | 'f', Readonly<Record<Temper, readonly Gesture[]>>>> = {
  m: {
    calm: [[1, 5, 8.8], [0, 11.8, 15.4], [0, 0, 3.8], [0, 6.4, 9.9], [1, 9.9, 12], [1, 1.6, 3]],
    angry: [[1, 7.6, 10.4], [0, 4.5, 6.4], [0, 10.6, 13.1], [1, 2.2, 4.8], [0, 14.4, 16], [0, 2.4, 3.8], [0, 7.2, 9.7], [1, 6.2, 7.6], [1, 12.8, 15.8]],
    nervous: [[0, 1.4, 3.9], [0, 9.9, 12], [0, 3.9, 6.4], [0, 6.4, 9]],
  },
  f: {
    calm: [[1, 10, 15.4], [0, 5.1, 9.5], [1, 4.4, 8.7], [1, 1, 3.6], [0, 11, 13.2]],
    angry: [[1, 5.1, 7.5], [0, 5.9, 8.4], [1, 7.9, 10.8], [1, 1.6, 4], [0, 14, 16], [1, 13.1, 14.4], [1, 10.8, 12.2]],
    nervous: [[0, 10.8, 13.5], [0, 0.8, 3.4], [0, 4.8, 7.8], [0, 7.8, 10.6]],
  },
};

/** ...and in the calm ones that come later (addLate, LATER), which go on from those. */
const LATER = ['gestic_talk_relaxed_02', 'gestic_talk_neutral_02', 'gestic_talk_neutral_03', 'gestic_talk_cool', 'gestic_talk_excited_01'] as const;
const LATER_GESTURES: Readonly<Record<'m' | 'f', readonly Gesture[]>> = {
  m: [[2, 7.2, 14.6], [2, 3.1, 5.4], [3, 4.7, 9], [3, 11, 13.8], [4, 5.1, 9.6], [4, 1.9, 4.4], [5, 2.3, 5.9], [5, 9.4, 14.4], [6, 1.2, 7]],
  f: [[2, 7.1, 15.6], [2, 1.9, 6.1], [3, 3.8, 12.8], [4, 1.3, 10.7], [5, 3.5, 13.2], [6, 0.3, 6]],
};

/** What the angry and the nervous do while they are talked to: smaller ones, out of the same clips and the one of listening after them. */
export const HEARS: typeof GESTURES = {
  m: {
    calm: [],
    angry: [[2, 0.6, 3.4], [0, 0.2, 2.4], [1, 12.8, 15.8], [0, 9.6, 11.4], [0, 7.2, 9.4]],
    nervous: [[1, 2.6, 4.2], [0, 1.4, 3.9], [1, 6, 9], [1, 10.6, 11.9]],
  },
  f: {
    calm: [],
    angry: [[2, 4.8, 7.2], [2, 2.6, 4], [2, 7.4, 10.4], [0, 2, 3.4], [0, 13.4, 14.8]],
    nervous: [[0, 0.8, 3.4], [1, 2.4, 4.4], [0, 3.6, 6], [0, 11.6, 13.8]],
  },
};

/** A sex's clips, by what they are for. */
export interface Moves {
  /** By how fast: a stroll, a walk, a brisk one, a run, a sprint. */
  gaits: Clip[];
  /** The walks of about the same pace, and the strolls: everybody has one of each for his own. (More come with addLate.) */
  walks: Clip[];
  strolls: Clip[];
  /** The runs of about the same pace: one for each, too. */
  runs: Clip[];
  /** The player's own walk. */
  swagger: Clip;
  panic: Clip;
  stand: Clip[];
  look: Clip;
  /** What somebody who waits does now and then: shakes a leg, puts a hand to his face. None until addLate. */
  fidgets: Clip[];
  /** A docker's: at something at his waist, looking a paper over, stretching, pulling at a door. None until addLate. */
  work: Clip[];
  /** (Those but the calm ones are empty until addLate.) */
  talk: Record<Temper, Clip[]>;
  /** GESTURES and HEARS of his or her sex. */
  gestures: Readonly<Record<Temper, readonly Gesture[]>>;
  hears: Readonly<Record<Temper, readonly Gesture[]>>;
  /** One for each, too. */
  listens: Clip[];
  /** What who listens does now and then: nods, thinks it over. And a laugh. None until addLate. */
  nods: Clip[];
  laughs: Clip[];
  phone: Clip;
  text: Clip;
  wave: Clip;
  sit: Clip[];
  sitDown: Clip;
  sitUp: Clip;
  crouch: Clip;
  crouchOut: Clip;
}

export interface MotionSet {
  m: Moves;
  f: Moves;
  hands: Record<string, number[]>;
}

/** The clips of anger and fear, more ways to walk and to wait, and work (moods.json), which come after the start. */
export function addLate(set: MotionSet, raw: Pick<RawMoves, 'clips'>): void {
  for (const sex of ['m', 'f'] as const) {
    const c = (name: string) => decode(raw.clips[`${sex}_${name}`]!);
    const M = set[sex];
    M.talk.angry = [c('gestic_talk_angry_01'), c('gestic_talk_angry_02'), c('gestic_listen_angry_01')];
    M.talk.nervous = [c('gestic_talk_nervous_01'), c('gestic_listen_nervous_01')];
    const more = (to: Clip[], ...names: string[]) => to.push(...names.filter((n) => raw.clips[`${sex}_${n}`]).map(c));
    more(M.talk.calm, ...LATER);
    M.gestures = { ...M.gestures, calm: [...M.gestures.calm, ...LATER_GESTURES[sex]] };
    more(M.walks, 'walk_neutral_03', 'walk_neutral_04', sex === 'f' ? 'walk_self-assured' : 'walk_cool_02');
    more(M.strolls, 'walk_slow_01', 'walk_slow_02', 'walk_stroll_02', ...(sex === 'f' ? ['walk_cool_02'] : []));
    more(M.runs, 'run_neutral_02', 'run_slow_01', 'run_slow_02');
    more(M.stand, 'idle_neutral_03', 'idle_neutral_04', 'idle_neutral_05', 'idle_neutral_06', 'idle_neutral_07', 'idle_neutral_08', ...(sex === 'm' ? ['idle_waiting_02'] : []));
    more(M.fidgets, 'idle_shake_leg_01', 'idle_look_around_02', 'idle_look_around_03', 'idle_scratch_head_01', 'idle_yawn_01', 'idle_roll_head_01', 'idle_shake_arms_01', 'gestic_thoughtful_01',
      ...(sex === 'm' ? ['idle_touch_face_01', 'idle_dust_01'] : ['idle_touch_hair_01']));
    more(M.listens, 'gestic_listen_neutral_02', 'gestic_listen_neutral_03');
    more(M.nods, 'gestic_listen_accept_01', 'gestic_listen_accept_01', 'gestic_thoughtful_01');
    more(M.laughs, 'gestic_laugh_low', 'gestic_laugh_loud');
    M.work.push(c('work_mid'), c('documents_check'), c('idle_stretch_arms_01'), c('try_door_outwards'));
  }
}

export function decodeMoves(raw: RawMoves): MotionSet {
  const of = (sex: 'm' | 'f'): Moves => {
    const c = (name: string) => decode(raw.clips[`${sex}_${name}`]!);
    const swagger = c('walk_cool_01');
    return {
      gaits: [c('walk_stroll_01'), c('walk_neutral_01'), c('walk_fast_01'), c('run_neutral_01'), c('run_fast_01')],
      walks: [c('walk_neutral_01'), c('walk_neutral_02'), swagger],
      swagger,
      strolls: [c('walk_stroll_01')],
      runs: [c('run_neutral_01')],
      panic: sex === 'f' ? c('run_extremefemale') : c('run_neutral_01'),
      stand: [c('idle_neutral_01'), c('idle_neutral_02'), c('idle_waiting_01')],
      look: c('idle_look_around_01'),
      fidgets: [],
      work: [],
      talk: {
        calm: [c('gestic_talk_neutral_01'), c('gestic_talk_relaxed_01')],
        angry: [],
        nervous: [],
      },
      gestures: GESTURES[sex],
      hears: HEARS[sex],
      listens: [c('gestic_listen_neutral_01')],
      nods: [],
      laughs: [],
      phone: c('cell_phone_talk_01'),
      text: c('cell_phone_textmessage'),
      wave: c('wave_01'),
      sit: [c('sit_chair_idle_neutral_01'), c('sit_chair_idle_relaxed_01')],
      sitDown: c('sit_down_chair_01'),
      sitUp: c('sit_stand_up_chair_01'),
      crouch: c('crouch_idle'),
      crouchOut: c('crouch_out'),
    };
  };
  return { m: of('m'), f: of('f'), hands: raw.hands };
}

/** A pose being added up from clips: turns not yet of unit length, and the pelvis's place. */
export class Blend {
  readonly q = Array.from({ length: N }, () => new THREE.Quaternion());
  readonly p = new THREE.Vector3();
  weight = 0;

  clear(): void {
    for (const q of this.q) q.set(0, 0, 0, 0);
    this.p.set(0, 0, 0);
    this.weight = 0;
  }

  /** Adds `w` of `clip`, `u` (0..1) of the way through it. */
  add(clip: Clip, u: number, w: number): void {
    const last = clip.frames - 1;
    const f = clip.once ? Math.min(Math.max(u, 0), 1) * last : (u - Math.floor(u)) * clip.frames;
    const a = Math.min(last, Math.floor(f));
    const b = clip.once ? Math.min(last, a + 1) : (a + 1) % clip.frames;
    const t = f - a;
    const src = clip.q;
    for (let i = 0; i < N; i++) {
      const o = (a * N + i) * 4;
      const n = (b * N + i) * 4;
      const q = this.q[i]!;
      const t1 = src[o]! * src[n]! + src[o + 1]! * src[n + 1]! + src[o + 2]! * src[n + 2]! + src[o + 3]! * src[n + 3]! < 0 ? -t : t;
      const t0 = 1 - t;
      const x = src[o]! * t0 + src[n]! * t1;
      const y = src[o + 1]! * t0 + src[n + 1]! * t1;
      const z = src[o + 2]! * t0 + src[n + 2]! * t1;
      const s = src[o + 3]! * t0 + src[n + 3]! * t1;
      const k = q.x * x + q.y * y + q.z * z + q.w * s < 0 ? -w : w;
      q.set(q.x + k * x, q.y + k * y, q.z + k * z, q.w + k * s);
    }
    const p = clip.p;
    this.p.x += w * (p[a * 3]! * (1 - t) + p[b * 3]! * t);
    this.p.y += w * (p[a * 3 + 1]! * (1 - t) + p[b * 3 + 1]! * t);
    this.p.z += w * (p[a * 3 + 2]! * (1 - t) + p[b * 3 + 2]! * t);
    this.weight += w;
  }
}

const HANG = new WeakMap<Clip, THREE.Quaternion[]>();
/** How the arms hang in `clip` on the whole of it: the upper arm, forearm and hand of the left side, then of the right. */
export function armsOf(clip: Clip): THREE.Quaternion[] {
  let out = HANG.get(clip);
  if (out) return out;
  out = ARMS.flatMap((r) => [r, r + 1, r + 2].map((b) => {
    const sum = [0, 0, 0, 0];
    for (let f = 0; f < clip.frames; f++) {
      const o = (f * N + b) * 4;
      const same = sum[0]! * clip.q[o]! + sum[1]! * clip.q[o + 1]! + sum[2]! * clip.q[o + 2]! + sum[3]! * clip.q[o + 3]! < 0 ? -1 : 1;
      for (let i = 0; i < 4; i++) sum[i]! += same * clip.q[o + i]!;
    }
    return new THREE.Quaternion(...(sum as [number, number, number, number])).normalize();
  }));
  HANG.set(clip, out);
  return out;
}

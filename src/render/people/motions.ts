// The motion capture (src/assets/people/moves.json, from scripts/assets/people/build.mjs): each clip a turn in the world for
// every bone in every frame, whoever plays it.
import * as THREE from 'three';
import { N } from './rig';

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

/**
 * When (s) the hands of each `talk` clip leave his sides for a gesture, the largest first: a turn to speak begins at one of
 * them. Between them they hang for up to 4 s, and a short line would go by without one.
 */
export const GESTURES: Readonly<Record<'m' | 'f', readonly (readonly number[])[]>> = { f: [[5.1, 11], [10, 1, 4.6]], m: [[11.8, 0, 6.4], [5, 9.9, 1.6]] };

/** A sex's clips, by what they are for. */
export interface Moves {
  /** By how fast: a stroll, a walk, a brisk one, a run, a sprint. */
  gaits: Clip[];
  /** Another walk of the same pace, for half the people. */
  saunter: Clip;
  panic: Clip;
  stand: Clip[];
  look: Clip;
  talk: Clip[];
  /** GESTURES of his or her sex. */
  gestures: readonly (readonly number[])[];
  listen: Clip;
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

export function decodeMoves(raw: RawMoves): MotionSet {
  const of = (sex: 'm' | 'f'): Moves => {
    const c = (name: string) => decode(raw.clips[`${sex}_${name}`]!);
    return {
      gaits: [c('walk_stroll_01'), c('walk_neutral_01'), c('walk_fast_01'), c('run_neutral_01'), c('run_fast_01')],
      saunter: c('walk_neutral_02'),
      panic: sex === 'f' ? c('run_extremefemale') : c('run_neutral_01'),
      stand: [c('idle_neutral_01'), c('idle_neutral_02'), c('idle_waiting_01')],
      look: c('idle_look_around_01'),
      talk: [c('gestic_talk_neutral_01'), c('gestic_talk_relaxed_01')],
      gestures: GESTURES[sex],
      listen: c('gestic_listen_neutral_01'),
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

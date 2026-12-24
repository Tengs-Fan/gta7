// The nearest streetcar's sound: the motors' hum, which climbs as it gathers way, the rumble of steel wheels on the rail
// with a knock at the joints, and the squeal of their flanges in a tight bend. Its bell is a sound of its own (strike), two
// strokes of a hammer on a bronze gong.
//
//   triangles (hum and its overtone) -> lowpass --+
//   noise -> lowpass (rumble), 2 bandpass (squeal)+-> panner -> effects bus

import { clamp, smoothstep } from '../core/math';
import type { Vehicle } from '../sim/entities';
import { STREETCAR_DOORS } from '../sim/specs';
import { dopplerFactor } from './doppler';
import type { Glider } from './mixer';
import type { Hearing } from './trainVoice';

/** Out of earshot beyond this (m). */
const RANGE = 130;
/** The hum: its pitch standing (the fans on the roof), and how it rises with speed (Hz per m/s). */
const HUM_HZ = 98;
const HUM_RISE = 31;
const RUMBLE_HZ = 210;
/** The two bands a flange squeals in, and between which bends (their radius, m) it does. */
const SQUEAL_HZ = [1830, 2970] as const;
const TIGHT = [17, 34] as const;
const GLIDE = 0.09;

export interface StreetcarLevels {
  hum: number;
  hz: number;
  rumble: number;
  squeal: number;
}

/** How loud its parts are at the source: `speed` m/s, `turn` rad/s of the section heard. */
export function streetcarLevels(speed: number, turn: number, powered: boolean): StreetcarLevels {
  const k = clamp(speed / 11, 0, 1.4);
  const radius = Math.abs(turn) > 0.004 ? speed / Math.abs(turn) : Infinity;
  return {
    hum: powered ? 0.045 + 0.1 * Math.min(1, k * 1.6) : 0,
    hz: HUM_HZ + HUM_RISE * speed,
    rumble: 0.34 * Math.pow(k, 0.8),
    squeal: speed > 0.8 ? 0.2 * (1 - smoothstep(TIGHT[0], TIGHT[1], radius)) * smoothstep(0.8, 3, speed) : 0,
  };
}

/** The partials of the gong (times the note), how loud each is and how long it rings (s). */
const GONG = [[1, 1, 1.5], [2.02, 0.55, 1.0], [2.74, 0.5, 0.7], [4.1, 0.3, 0.4], [5.43, 0.22, 0.22]] as const;
const GONG_HZ = 742;

/** Two strokes on its bell into `out`, `level` loud, from time `t`. */
export function strikeBell(ctx: BaseAudioContext, out: AudioNode, t: number, level: number, gain: () => GainNode): void {
  for (const [at, loud] of [[0, 1], [0.24, 0.85]] as const) {
    for (const [ratio, share, rings] of GONG) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = GONG_HZ * ratio;
      const g = gain();
      const s = t + at;
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(level * loud * share, s + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, s + rings);
      g.gain.linearRampToValueAtTime(0, s + rings + 0.02);
      o.connect(g);
      g.connect(out);
      o.start(s);
      o.stop(s + rings + 0.03);
    }
  }
}

export class StreetcarVoice {
  private readonly src: AudioBufferSourceNode;
  private readonly hums: readonly OscillatorNode[];
  private readonly hum: GainNode;
  private readonly rumble: GainNode;
  private readonly squeal: GainNode;
  private readonly bands: readonly BiquadFilterNode[];
  private readonly pan: StereoPannerNode | null;
  /** The levels last set, for tests. */
  readonly levels: StreetcarLevels = { hum: 0, hz: HUM_HZ, rumble: 0, squeal: 0 };

  constructor(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, private readonly glide: Glider) {
    const filter = (type: BiquadFilterType, hz: number, q: number): BiquadFilterNode => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      return f;
    };
    const gain = (v = 0): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    this.pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    const dest = this.pan ?? out;
    this.pan?.connect(out);
    this.hum = gain();
    const soft = filter('lowpass', 1100, 0.7);
    soft.connect(this.hum);
    this.hum.connect(dest);
    this.hums = [1, 3.02].map((k) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = HUM_HZ * k;
      const g = gain(k === 1 ? 1 : 0.4);
      o.connect(g);
      g.connect(soft);
      o.start();
      return o;
    });
    this.src = ctx.createBufferSource();
    this.src.buffer = noise;
    this.src.loop = true;
    this.rumble = gain();
    const low = filter('lowpass', RUMBLE_HZ, 0.8);
    this.src.connect(low);
    low.connect(this.rumble);
    this.rumble.connect(dest);
    this.squeal = gain();
    this.bands = SQUEAL_HZ.map((hz, i) => {
      const f = filter('bandpass', hz, 38);
      const g = gain(i ? 2.6 : 4);
      this.src.connect(f);
      f.connect(g);
      g.connect(this.squeal);
      return f;
    });
    this.squeal.connect(dest);
    this.src.start();
  }

  /** The streetcar section nearest `ear`, or silence; `inside`: he rides in one, and hears that. */
  update(vehicles: readonly Vehicle[], ear: Hearing, inside: Vehicle | null, now: number): void {
    let near: Vehicle | null = inside;
    let best = inside ? 16 : RANGE * RANGE;
    if (!inside) {
      for (const v of vehicles) {
        if (STREETCAR_DOORS[v.kind] === undefined || v.removed || v.destroyed) continue;
        const d = (v.pos.x - ear.x) ** 2 + (v.pos.z - ear.z) ** 2;
        if (d < best) [near, best] = [v, d];
      }
    }
    const l = this.levels;
    l.hum = l.rumble = l.squeal = 0;
    const g = this.glide;
    if (near) {
      const at = streetcarLevels(near.speed, near.angVel, true);
      const d = Math.sqrt(best);
      const loud = 1 / (1 + Math.pow(d / 11, 1.7));
      l.hum = at.hum * loud;
      l.rumble = at.rumble * loud;
      l.squeal = at.squeal / (1 + Math.pow(d / 24, 1.7));
      const f = dopplerFactor(near.pos.x, near.pos.z, near.vel.x, near.vel.z, ear.x, ear.z, ear.vx, ear.vz);
      l.hz = at.hz * f;
      g.set(this.hums[0]!.frequency, l.hz, now, GLIDE, 0.0005);
      g.set(this.hums[1]!.frequency, l.hz * 3.02, now, GLIDE, 0.0005);
      // (The squeal wanders, as the wheel sticks and slips.)
      const wander = 1 + 0.02 * Math.sin(now * 2.3) + 0.012 * Math.sin(now * 7.1);
      this.bands.forEach((b, i) => g.set(b.frequency, SQUEAL_HZ[i]! * wander * f, now, GLIDE, 0.0005));
      if (this.pan) {
        const [dx, dz] = [near.pos.x - ear.x, near.pos.z - ear.z];
        const hd = Math.hypot(dx, dz) || 1;
        g.set(this.pan.pan, inside ? 0 : clamp(((dx * -Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / hd) * 0.8 * Math.min(1, hd / 6), -1, 1), now, GLIDE);
      }
    }
    g.set(this.hum.gain, l.hum, now, GLIDE);
    g.set(this.rumble.gain, l.rumble, now, GLIDE);
    g.set(this.squeal.gain, l.squeal, now, GLIDE);
  }
}

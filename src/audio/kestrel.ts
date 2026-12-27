// The lodge, Switchback Road and the hike above them. Only the local player's
// boots use this layer. The fire itself is the crackle loop in Ambience.
import { clamp01, smoothstep } from '../core/math';
import { Rng } from '../core/rng';
import type { Character } from '../sim/entities';
import { LODGE } from '../world/country/kestrel';
import { mountainSnow } from '../world/country/mountainSnow';
import { BootContacts, underfoot, type Surface } from '../world/country/kestrelBoots';
import { PLATFORMS } from '../world/country/kestrelVenues';
import { localX, localZ } from '../world/frame';
import { Glider } from './mixer';
import type { NodeTally } from './tally';

export interface StrideSource {
  stridePhaseOf(c: Character): number | undefined;
}

export interface KestrelBed {
  outside: number;
  fire: number;
  snow: number;
  weather: number;
  wildlife: number;
}

export const HEARTH_Z = LODGE.z - 6.54;

/** Use the walker for shelter. The chase camera can be outside the open southern door. */
export function kestrelBed(x: number, y: number, z: number, rain: number, scope: boolean, out = {} as KestrelBed): KestrelBed {
  const dx = x - LODGE.x, dz = z - LODGE.z;
  const hall = (1 - smoothstep(4.5, 5, Math.abs(dx))) * (1 - smoothstep(4, 6, Math.abs(y - LODGE.y)))
    * smoothstep(-8, -7.5, dz) * (1 - smoothstep(6, 9, dz));
  let roof = 0;
  for (const { frame, y: floor } of PLATFORMS) {
    if (Math.abs(y - floor) > 7) continue;
    roof = Math.max(roof, (1 - smoothstep(5, 7, Math.abs(localX(frame, x, z)))) * (1 - smoothstep(4, 6, Math.abs(localZ(frame, x, z)))));
  }
  out.fire = hall * (1 - smoothstep(2.8, 15, Math.hypot(dx, z - HEARTH_Z)));
  out.outside = (1 - 0.87 * hall) * (scope ? 0.33 : 1) * (1 - 0.25 * roof);
  // Rain softens into blowing snow around the same altitude as the visible flakes.
  out.snow = mountainSnow(x, y, z);
  out.weather = clamp01(rain) * out.outside * (scope ? 0.4 : 1) * (1 - 0.65 * roof);
  out.wildlife = smoothstep(0.35, 0.9, out.outside) * (1 - smoothstep(0.12, 0.85, rain));
  return out;
}

const RATE = 24000;
const LENGTH = 5520;

/** A short sole impact followed by the forefoot. Loose grit scatters single
 * bright ticks. Snow compacts over a longer, softer, progressively darker scrape. */
export function bootPrint(data: Float32Array, surface: Surface, seed: number): void {
  const rng = new Rng(seed);
  const board = surface === 'boards', snow = surface === 'snow', grit = surface === 'grit';
  const roll = rng.range(0.046, 0.076);
  const pitch = rng.range(0.93, 1.08);
  const hardness = snow ? 0.08 : grit ? 0.19 : board ? 0.16 : 0.31;
  let low = 0, mid = 0, high = 0, grain = 0, wood = 0;
  for (let i = 0; i < data.length; ++i) {
    const t = i / RATE;
    const hit = Math.min(1, t * 500) * Math.exp(-t * (snow ? 39 : 78));
    const toe = t < roll ? 0 : Math.min(1, (t - roll) * 210) * Math.exp(-(t - roll) * 59);
    const w = rng.range(-1, 1);
    low += 0.039 * (w - low);
    mid += (snow ? 0.28 - t * 0.7 : 0.43) * (w - mid);
    high += 0.81 * (w - high);
    // The short chesty thump passes through the sole before the weight rolls forward.
    const thud = Math.sin(pitch * t * (930 - 3900 * t)) * Math.min(1, 380 * t) * Math.exp(-t * 42);
    let sample = (snow ? 0.07 : 0.19) * thud + (hit + 0.66 * toe) * (1.42 * low + hardness * (high - mid));
    if (board) {
      wood = 0.92 * wood + 0.08 * low;
      sample += Math.exp(-t * 26) * (wood + 0.063 * Math.sin(t * pitch * 1630) + 0.047 * Math.sin(t * pitch * 2540));
    }
    if (snow || grit) {
      if (rng.next() < (snow ? 0.010 : 0.005)) grain = rng.range(0.32, 1);
      grain *= snow ? 0.977 : 0.955;
      const slide = Math.min(1, t * 38) * (1 - smoothstep(roll, snow ? 0.225 : 0.193, t));
      sample += slide * (snow ? (0.038 + 0.58 * grain) * (mid - low) : 0.46 * grain * (high - low));
    }
    data[i] = sample * (1 - smoothstep(0.21, 0.23, t));
  }
}

/** Fine hiss and individual drops on rock and foliage. One stereo loop while
 * it's wet, with the bright taps filtered away above the snow line. */
function shower(ctx: BaseAudioContext): AudioBuffer {
  const buf = ctx.createBuffer(2, 4 * RATE, RATE);
  const rng = new Rng(420418);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let next = 0, drop = 0, decay = 0;
    for (let i = 0; i < data.length; i++) {
      if (i === next) {
        next += rng.int(8, 384);
        drop = 0.1 + 0.65 * rng.next() ** 3;
        decay = rng.range(0.964, 0.994);
      }
      data[i] = rng.range(-1, 1) * (0.21 + drop);
      drop *= decay;
    }
  }
  return buf;
}

export class KestrelSound {
  readonly bed = {} as KestrelBed;
  private readonly feet = new BootContacts();
  private readonly prints = new Map<string, AudioBuffer>();
  private readonly rng = new Rng(7741);
  private shower?: AudioBuffer;
  private wet?: { src: AudioBufferSourceNode; lp: BiquadFilterNode; gain: GainNode; glide: Glider };

  constructor(
    private readonly ctx: BaseAudioContext, private readonly sfx: AudioNode,
    private readonly amb: AudioNode, private readonly tally: NodeTally,
  ) {}

  update(t: number, dt: number, c: Character, strides: StrideSource, rain: number, scope: boolean, speaking: boolean, underRock = false): void {
    const { x, y, z } = c.pos;
    // Rain still quiets the birds outside while the rock blocks its sound.
    kestrelBed(x, y, z, rain, scope, this.bed);
    if (underRock) this.bed.weather = 0;
    const { weather, snow } = this.bed;
    if (weather > 0.002) {
      if (!this.wet) {
        const src = this.ctx.createBufferSource(), lp = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
        src.buffer = this.shower ??= shower(this.ctx);
        src.loop = true;
        gain.gain.value = 0;
        lp.type = 'lowpass';
        lp.Q.value = -4;
        lp.frequency.value = 5700 - snow * 4400;
        src.connect(lp).connect(gain).connect(this.amb);
        this.tally.track('mountainWeather', src);
        src.start(t);
        this.wet = { src, lp, gain, glide: new Glider() };
      }
      const { glide, gain, lp } = this.wet;
      glide.set(gain.gain, weather * (0.074 - 0.05 * snow), t, 0.28);
      glide.set(lp.frequency, 5700 - snow * 4400, t, 0.25);
    } else if (this.wet) this.close();

    const phase = c.state === 'normal' && !scope ? strides.stridePhaseOf(c) : undefined;
    const contact = this.feet.update(dt, phase, c.onGround, c.speed, c.vel.y);
    if (!contact) return;
    const surface = underfoot(x, y, z);
    const variant = this.rng.int(0, 2);
    const key = surface + variant;
    let buffer = this.prints.get(key);
    if (!buffer) {
      buffer = this.ctx.createBuffer(1, LENGTH, RATE);
      bootPrint(buffer.getChannelData(0), surface, 10427 + variant);
      this.prints.set(key, buffer);
    }
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(), pan = this.ctx.createStereoPanner();
    src.buffer = buffer;
    src.playbackRate.value = this.rng.range(0.94, 1.06) * (contact === 'land' ? 0.78 : 1);
    const weight = contact === 'land' ? 0.76 : (0.32 + 0.25 * clamp01(c.speed / 6)) * (1 - 0.56 * c.crouch);
    gain.gain.value = weight * (surface === 'boards' ? 0.76 : 1) * (speaking ? 0.57 : 1);
    pan.pan.value = contact === 'land' ? 0 : contact === 'left' ? -0.085 : 0.085;
    src.connect(gain).connect(pan).connect(this.sfx);
    this.tally.track('mountainStep', src);
    src.start(t);
  }

  close(): void {
    if (!this.wet) return;
    const t = this.ctx.currentTime;
    this.wet.gain.gain.setTargetAtTime(0, t, 0.036);
    this.wet.src.stop(t + 0.18);
    this.wet = undefined;
  }
}

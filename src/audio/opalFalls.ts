// The plunge pool stays at lake level. The finer sound of the falling sheet
// follows the ear up the cliff, all the way to the stream at the lip.
import { clamp01, lerp, smoothstep, TAU, type V3 } from '../core/math';
import { Rng } from '../core/rng';
import { WATER_Y } from '../world/constants';
import { GROTTO_BEND, GROTTO_MOUTH } from '../world/country/grotto';
import { valueNoise } from '../world/country/lakeland';
import { OPAL_FALLS } from '../world/country/opalFalls';
import { Glider } from './mixer';
import type { NodeTally } from './tally';

const RANGE = 150;
const HALF = OPAL_FALLS.width / 2;
const POOL_RATE = 9300, SPRAY_RATE = 22700;

/** Cheap test before building any audio nodes. The listener is the camera,
 * so swimming with the head above water still hears the falls. */
export function hearsFalls({ x, y, z }: V3): boolean {
  const dx = OPAL_FALLS.x - x;
  return Math.abs(dx) < RANGE && y > WATER_Y &&
    dx * dx + (y - WATER_Y) ** 2 + (OPAL_FALLS.impactZ - z) ** 2 < RANGE ** 2;
}

interface Layer {
  source: AudioBufferSourceNode;
  band: BiquadFilterNode;
  gain: GainNode;
  pan?: StereoPannerNode;
}

export class FallsVoice {
  private readonly pool: Layer;
  private readonly spray: Layer[];
  private readonly glide = new Glider();
  private seep?: Seep;

  constructor(private readonly ctx: BaseAudioContext, private readonly dest: AudioNode, noise: AudioBuffer, private readonly nodes: NodeTally) {
    // Three different stretches of the shared noise. Slow the samples down
    // most at the base for a dense, low roar, with no subsonic rumble.
    const layer = (rate: number, offset: number, hz: number, q: number): Layer => {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      source.playbackRate.value = rate / ctx.sampleRate;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = hz;
      band.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner?.();
      source.connect(band).connect(gain).connect(pan ?? dest);
      pan?.connect(dest);
      nodes.track('opalFalls', source);
      source.start(ctx.currentTime, offset);
      return { source, band, gain, pan };
    };
    this.pool = layer(POOL_RATE, 0, 125, 0.58);
    this.spray = [layer(SPRAY_RATE, 0.68, 1240, 0.47), layer(SPRAY_RATE, 1.29, 1240, 0.47)];
  }

  update(t: number, { x, y, z }: V3, rx: number, rz: number, outside: number, depth: number): void {
    const dx = OPAL_FALLS.x - x, dz = OPAL_FALLS.impactZ - z;
    const d = Math.hypot(dx, y - WATER_Y, dz);
    const level = outside * (1 - smoothstep(90, RANGE, d)) * smoothstep(WATER_Y, WATER_Y + 0.2, y);
    const g = this.glide;
    const surge = 2 * valueNoise(t, 0, 1.4, 47) - 1;
    const pool = this.pool;
    // Slightly different changes of speed keep the same eddies from
    // returning at regular intervals, particularly with a low sample rate.
    g.set(pool.source.playbackRate, (POOL_RATE + 710 * surge) / this.ctx.sampleRate, t, 0.28);
    g.set(pool.band.frequency, (125 + 18 * surge) * (1 - 0.2 * depth), t, 0.28);
    g.set(pool.gain.gain, level * (0.19 + 0.014 * surge) / (1 + (d / 24) ** 1.6) * (1 - 0.53 * depth), t, 0.13);
    let poolPan = 0.64 * (dx * rx + dz * rz) / Math.hypot(d, HALF);

    // A broad stereo image in the spray, narrowing with the apparent width
    // of the curtain. The high hiss falls off faster than the pool.
    const h = clamp01((y - WATER_Y) / (OPAL_FALLS.y - WATER_Y));
    const sheetZ = lerp(OPAL_FALLS.impactZ, OPAL_FALLS.z, h) - z;
    const distance = Math.hypot(dx, Math.max(0, y - OPAL_FALLS.y), sheetZ);
    const reach = Math.hypot(distance, HALF);
    let pan = 0.7 * (dx * rx + sheetZ * rz) / reach;
    if (depth > 0) {
      // The apparent source follows the bends. From the dry bank the
      // low wash comes from the passage back to the lake, through the arch.
      const ax = lerp(GROTTO_MOUTH.x, GROTTO_BEND.x, smoothstep(0.76, 1, depth)) - x;
      const az = lerp(GROTTO_MOUTH.z, GROTTO_BEND.z, smoothstep(0.35, 0.62, depth)) - z;
      const arch = 0.56 * (ax * rx + az * rz) / Math.hypot(ax, az, GROTTO_MOUTH.half);
      poolPan = lerp(poolPan, arch, depth);
      pan = lerp(pan, arch, depth);
    }
    if (pool.pan) g.set(pool.pan.pan, poolPan, t, 0.07, 0, 0.01);
    const gain = 0.065 * level / (1 + (distance / 19) ** 1.65) * (1 - 0.8 * depth) ** 2;
    const bright = 1 - smoothstep(3, 80, distance);
    for (let i = 0; i < this.spray.length; i++) {
      const side = this.spray[i]!;
      const sign = i === 0 ? -1 : 1;
      const ripple = 2 * valueNoise(t, 0, 0.38, 61 + i) - 1;
      const fleck = 2 * valueNoise(t, 0, 0.076, 83 + i) - 1;
      g.set(side.source.playbackRate, (SPRAY_RATE + 1800 * ripple) / this.ctx.sampleRate, t, 0.19);
      const hz = 440 + bright * (750 + 270 * h + 185 * ripple + 232 * fleck);
      g.set(side.band.frequency, lerp(hz, 235, depth), t, 0.074);
      g.set(side.gain.gain, gain * (1 + 0.12 * ripple + 0.09 * fleck), t, 0.076);
      if (side.pan) g.set(side.pan.pan, pan + sign * 0.66 * HALF / reach * (1 - 0.8 * depth), t, 0.07, 0, 0.01);
    }

    if (depth > 0.3) {
      this.seep ??= new Seep(this.ctx, this.dest, this.nodes, t);
      this.seep.update(t, x, z, rx, rz, level * smoothstep(0.3, 0.87, depth));
    } else if (this.seep) {
      this.seep.close();
      this.seep = undefined;
    }
  }

  close(): void {
    this.seep?.close();
    const now = this.ctx.currentTime;
    for (const { gain, source } of [this.pool, ...this.spray]) {
      gain.gain.setTargetAtTime(0, now, 0.018);
      source.stop(now + 0.13);
    }
  }
}

// A drop on the western pool, with the smaller splashes that follow it.
// The air bubble rings briefly as the cavity pinches shut. Print the
// reflections into the sample so there's no live delay or reverb graph.
function trickle(ctx: BaseAudioContext, variant: number): AudioBuffer {
  const rate = 24000;
  const clip = ctx.createBuffer(2, rate * 0.72, rate);
  const rng = new Rng(36581 + variant);
  const left = clip.getChannelData(0), right = clip.getChannelData(1);
  const drop = (start: number, pitch: number, weight: number) => {
    const offset = Math.round(rate * start);
    const decay = rng.range(118, 218);
    let low = 0, mid = 0;
    for (let i = 0; i < rate * 0.085; i++) {
      const t = i / rate;
      const splash = rng.range(-1, 1);
      low += 0.13 * (splash - low);
      mid += 0.52 * (splash - mid);
      const strike = Math.min(1, 1500 * t) * Math.exp(-202 * t);
      const spray = Math.min(1, 290 * t) * Math.exp(-78 * t);
      const u = Math.max(0, t - 0.004);
      const bubble = Math.sin(TAU * pitch * u * (1 + 8.4 * u)) * Math.min(1, 770 * u) * Math.exp(-decay * u);
      left[offset + i]! += weight * (strike * (0.042 * low + 0.016 * splash) + 0.024 * spray * mid + 0.034 * bubble);
    }
  };
  drop(0, variant === 0 ? 820 : 1380, variant === 2 ? 0.68 : 1);
  drop(0.016, rng.range(1820, 2750), 0.29);
  if (variant === 1) drop(0.163, 1010, 0.49);
  if (variant === 2) {
    for (let i = 1; i <= 8; i++) drop(0.03 * i + rng.range(0, 0.026), rng.range(880, 2870), rng.range(0.22, 0.53));
  }
  right.set(left);
  // Return paths from the close wall, arch and far wall, a little later
  // in one ear than the other. Each bounce loses more of the top end.
  for (const data of [left, right]) {
    const a = data === left ? 595 : 642, b = data === left ? 1391 : 1314, c = data === left ? 2268 : 2413;
    let wet = 0;
    for (let i = a; i < data.length; i++) {
      const echo = 0.42 * data[i - a]! - (i >= b ? 0.31 * data[i - b]! : 0) + (i >= c ? 0.27 * data[i - c]! : 0);
      wet += 0.66 * (echo - wet);
      data[i]! += wet;
    }
    for (let i = 0; i < 680; i++) data[data.length - 1 - i]! *= smoothstep(0, 680, i);
  }
  return clip;
}

class Seep {
  private readonly gain: GainNode;
  private readonly pan?: StereoPannerNode;
  private readonly glide = new Glider();
  private readonly clips: AudioBuffer[] = [];
  private readonly rng: Rng;
  private variant = 0;
  private next: number;
  private voice?: AudioBufferSourceNode;

  constructor(private readonly ctx: BaseAudioContext, dest: AudioNode, private readonly tally: NodeTally, t: number) {
    this.rng = new Rng(3529 + Math.floor(t * 1000));
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.pan = ctx.createStereoPanner?.();
    this.gain.connect(this.pan ?? dest);
    this.pan?.connect(dest);
    this.next = t + this.rng.range(0.78, 1.63);
  }

  update(t: number, x: number, z: number, rx: number, rz: number, amount: number): void {
    const dx = -2441 - x, dz = -77 - z;
    const d = Math.hypot(dx, dz, 4);
    this.glide.set(this.gain.gain, amount / (1 + (d / 14) ** 1.35), t, 0.12);
    if (this.pan) this.glide.set(this.pan.pan, 0.66 * (dx * rx + dz * rz) / d, t, 0.07, 0, 0.01);
    if (t < this.next || amount < 0.2) return;
    const v = this.voice = this.ctx.createBufferSource();
    const variant = this.variant = (this.variant + this.rng.int(1, 2)) % 3;
    v.buffer = this.clips[variant] ??= trickle(this.ctx, variant);
    v.playbackRate.value = this.rng.range(0.78, 1.25);
    v.connect(this.gain);
    this.tally.track('grotto', v);
    v.start(t);
    this.next = t + this.rng.range(1.9, 5.6);
  }

  close(): void {
    const now = this.ctx.currentTime;
    this.gain.gain.setTargetAtTime(0, now, 0.018);
    this.voice?.stop(now + 0.13);
  }
}

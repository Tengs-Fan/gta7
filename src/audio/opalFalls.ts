// The plunge pool stays at lake level. The finer sound of the falling sheet
// follows the ear up the cliff, all the way to the stream at the lip.
import { clamp01, lerp, smoothstep, type V3 } from '../core/math';
import { WATER_Y } from '../world/constants';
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

  constructor(private readonly ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer, nodes: NodeTally) {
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

  update(t: number, { x, y, z }: V3, rx: number, rz: number, outside: number): void {
    const dx = OPAL_FALLS.x - x, dz = OPAL_FALLS.impactZ - z;
    const d = Math.hypot(dx, y - WATER_Y, dz);
    const level = outside * (1 - smoothstep(90, RANGE, d)) * smoothstep(WATER_Y, WATER_Y + 0.2, y);
    const g = this.glide;
    const surge = 2 * valueNoise(t, 0, 1.4, 47) - 1;
    const pool = this.pool;
    // Slightly different changes of speed keep the same eddies from
    // returning at regular intervals, particularly with a low sample rate.
    g.set(pool.source.playbackRate, (POOL_RATE + 710 * surge) / this.ctx.sampleRate, t, 0.28);
    g.set(pool.band.frequency, 125 + 18 * surge, t, 0.28);
    g.set(pool.gain.gain, level * (0.19 + 0.014 * surge) / (1 + (d / 24) ** 1.6), t, 0.13);
    if (pool.pan) g.set(pool.pan.pan, 0.64 * (dx * rx + dz * rz) / Math.hypot(d, HALF), t, 0.07, 0, 0.01);

    // A broad stereo image in the spray, narrowing with the apparent width
    // of the curtain. The high hiss falls off faster than the pool.
    const h = clamp01((y - WATER_Y) / (OPAL_FALLS.y - WATER_Y));
    const sheetZ = lerp(OPAL_FALLS.impactZ, OPAL_FALLS.z, h) - z;
    const distance = Math.hypot(dx, Math.max(0, y - OPAL_FALLS.y), sheetZ);
    const reach = Math.hypot(distance, HALF);
    const pan = 0.7 * (dx * rx + sheetZ * rz) / reach;
    const gain = 0.065 * level / (1 + (distance / 19) ** 1.65);
    const bright = 1 - smoothstep(3, 80, distance);
    for (let i = 0; i < this.spray.length; i++) {
      const side = this.spray[i]!;
      const sign = i === 0 ? -1 : 1;
      const ripple = 2 * valueNoise(t, 0, 0.38, 61 + i) - 1;
      const fleck = 2 * valueNoise(t, 0, 0.076, 83 + i) - 1;
      g.set(side.source.playbackRate, (SPRAY_RATE + 1800 * ripple) / this.ctx.sampleRate, t, 0.19);
      g.set(side.band.frequency, 440 + bright * (750 + 270 * h + 185 * ripple + 232 * fleck), t, 0.074);
      g.set(side.gain.gain, gain * (1 + 0.12 * ripple + 0.09 * fleck), t, 0.076);
      if (side.pan) g.set(side.pan.pan, pan + sign * 0.66 * HALF / reach, t, 0.07, 0, 0.01);
    }
  }

  close(): void {
    const now = this.ctx.currentTime;
    for (const { gain, source } of [this.pool, ...this.spray]) {
      gain.gain.setTargetAtTime(0, now, 0.018);
      source.stop(now + 0.13);
    }
  }
}

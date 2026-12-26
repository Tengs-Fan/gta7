// The wiper motor in driverWindscreen owns the clock, including intermittent
// dwell and the last wipe as the car goes under cover.
import { Rng } from '../core/rng';
import { Glider } from './mixer';
import type { NodeTally } from './tally';

export interface CabinSample {
  /** Half-strokes elapsed. 0..1 up, 1..2 down, 2 or more parked. */
  stroke: number;
  /** Water on the windscreen and rain reaching the roof, independently. */
  wet: number;
  rain: number;
  /** At least one pane has broken through. */
  open?: boolean;
}

// A bed of small impacts with the occasional fat drop ringing the roof skin.
// Bake once at a fixed rate. Even a downpour needs only one stereo source.
function roofRain(ctx: BaseAudioContext): AudioBuffer {
  const rate = 16000;
  const roof = ctx.createBuffer(2, rate * 3, rate);
  const rng = new Rng(61294);
  for (let side = 0; side < 2; side++) {
    const data = roof.getChannelData(side);
    for (let i = 0; i < data.length - 64; i += rng.int(12, 174)) {
      const decay = rng.range(0.91, 0.967);
      const resonance = 2 * Math.cos(rng.range(0.15, 0.67)) * decay;
      // Independent impacts excite different patches of the curved sheet.
      let a = 0, b = rng.range(-0.34, 0.34);
      for (let j = 0; j < 64; j++) {
        const c = resonance * b - decay * decay * a;
        data[i + j]! += b - a;
        a = b;
        b = c;
      }
    }
  }
  return roof;
}

interface Layer {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: AudioParam;
  glide: Glider;
}

export class DriverCabinSound {
  private readonly output: GainNode;
  private readonly glide = new Glider();
  private readonly calibration: number;
  private roof?: AudioBuffer;
  private rain?: Layer;
  private arms?: (Layer & { pan: AudioParam })[];
  private previous?: number;

  constructor(
    private readonly ctx: BaseAudioContext, dest: AudioNode,
    private readonly noise: AudioBuffer, private readonly tally: NodeTally,
  ) {
    // The shared white noise has less energy per Hz at higher output rates.
    this.calibration = Math.sqrt(ctx.sampleRate / 48000);
    this.output = ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(dest);
  }

  private layer(buffer: AudioBuffer, rate: number, offset: number, dest: AudioNode): Layer {
    const source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), level = this.ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    level.gain.value = 0;
    source.connect(filter).connect(level).connect(dest);
    this.tally.track('cabin', source);
    source.start(this.ctx.currentTime, offset);
    return { source, filter, gain: level.gain, glide: new Glider() };
  }

  private arm(driver: boolean) {
    const pan = this.ctx.createStereoPanner();
    pan.connect(this.output);
    const arm = this.layer(this.noise, driver ? 0.55 : 0.68,
      (this.ctx.currentTime + (driver ? 0 : 0.74)) % this.noise.duration, pan);
    arm.filter.type = 'bandpass';
    arm.filter.Q.value = driver ? 2.15 : 1.4;
    return { ...arm, pan: pan.pan };
  }

  // Rubber turns over at the top. At the bottom the linkage seats with a
  // softer, lower thump. A slight pan follows the driver's blade at each end.
  private tap(park: boolean, wet: number): void {
    const ctx = this.ctx, now = ctx.currentTime;
    const src = ctx.createBufferSource(), pan = ctx.createStereoPanner();
    src.buffer = this.noise;
    pan.pan.value = park ? 0.1 : -0.24;
    pan.connect(this.output);
    const contact = (hz: number, q: number, level: number, at: number, decay: number) => {
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      filter.type = 'bandpass';
      filter.frequency.value = hz;
      filter.Q.value = q;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(level * (0.7 + 0.3 * wet) * this.calibration, now + at);
      gain.gain.setTargetAtTime(0, now + at, decay);
      src.connect(filter).connect(gain).connect(pan);
    };
    contact(park ? 186 : 307, 2.6, park ? 0.54 : 0.33, 0.009, 0.015);
    contact(park ? 1810 : 1280, 2.3, park ? 0.124 : 0.095, 0.002, 0.0045);
    this.tally.track('wiperStop', src);
    src.start(now, now % (this.noise.duration - 0.13));
    src.stop(now + 0.12);
  }

  private stop(layer: Layer): void {
    const now = this.ctx.currentTime;
    layer.gain.setTargetAtTime(0, now, 0.009);
    layer.source.stop(now + 0.06);
  }

  update({ stroke, wet, rain, open }: CabinSample, speaking: boolean): void {
    const now = this.ctx.currentTime;
    this.glide.set(this.output.gain, speaking ? 0.48 : 1, now, this.previous === undefined ? 0.02 : speaking ? 0.035 : 0.19);
    if (rain > 0.005) {
      const roof = this.rain ??= this.layer(this.roof ??= roofRain(this.ctx), 1, now % 3, this.output);
      roof.glide.set(roof.filter.frequency, open ? 4200 : 1320, now, 0.11);
      roof.glide.set(roof.source.playbackRate, 0.74 + 0.37 * rain, now, 0.22);
      roof.glide.set(roof.gain, Math.sqrt(rain) * (open ? 0.112 : 0.081), now, 0.11);
    } else if (this.rain) {
      this.stop(this.rain);
      this.rain = undefined;
    }

    const prev = this.previous;
    this.previous = stroke;
    // A torn screen resets the motor deep into the dwell, without a return.
    if (prev !== undefined && stroke < 3) {
      if (prev < 1 && stroke >= 1 && stroke < 2) this.tap(false, wet);
      // A long frame can cross the whole dwell in heavy rain.
      if (prev >= 1 && prev < 2 && (stroke >= 2 || stroke < 1)) this.tap(true, wet);
    }
    if (stroke < 2) {
      const arms = this.arms ??= [this.arm(true), this.arm(false)];
      const t = 1 - Math.abs(stroke - 1);
      const speed = 4 * t * (1 - t);
      const force = speed * (stroke < 1 ? 1 : 0.79) * (0.56 + 0.44 * wet) * this.calibration;
      // Both arms lift towards the left. The passenger's travels farther but
      // the driver hears the nearer blade more clearly through the glass.
      for (let i = 0; i < arms.length; i++) {
        const arm = arms[i]!;
        const hz = i ? 610 + 625 * speed : 270 + 246 * speed;
        arm.glide.set(arm.pan, i ? 0.67 - 0.56 * t : 0.16 - 0.58 * t, now, 0.021);
        arm.glide.set(arm.filter.frequency, hz + (stroke < 1 ? 123 : 0) + 86 * t, now, 0.019);
        arm.glide.set(arm.gain, force * (i ? 0.036 : 0.092), now, 0.016);
      }
    } else if (this.arms) {
      for (const arm of this.arms) this.stop(arm);
      this.arms = undefined;
    }
  }

  close(): void {
    if (this.previous === undefined) return;
    this.glide.set(this.output.gain, 0, this.ctx.currentTime, 0.008);
    if (this.rain) this.stop(this.rain);
    if (this.arms) for (const arm of this.arms) this.stop(arm);
    this.rain = undefined;
    this.arms = undefined;
    this.previous = undefined;
  }
}

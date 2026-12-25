// Inside Passage. This room joins the ambience bus downstream of the outside
// low-pass. Its only continuous sources are two currents in the projection.
import { smoothstep } from '../core/math';
import { CURB_H } from '../world/constants';
import { TIDEGLASS } from '../world/country/inlet';
import { GALLERY } from '../world/country/tideglass';
import { Glider } from './mixer';
import type { NodeTally } from './tally';

const DOOR_HALF = TIDEGLASS.r * Math.sin(GALLERY.doorAngle);

/** Follow the player through the open west door, not the camera swinging behind them. */
export function galleryLevel(x: number, y: number, z: number): number {
  const dx = x - TIDEGLASS.x;
  if (dx <= -TIDEGLASS.r || dx >= GALLERY.wall || y < 0 || y >= CURB_H + GALLERY.ceiling) return 0;
  const dz = Math.abs(z - TIDEGLASS.z);
  const r2 = dx * dx + dz * dz;
  if (r2 < GALLERY.screen ** 2) return 0;
  const jamb = Math.max(0, dz - DOOR_HALF);
  if (r2 >= GALLERY.wall ** 2 && !(dx < 0 && dz < DOOR_HALF && y < CURB_H + GALLERY.lintel)) return 0;
  return smoothstep(0, 5, Math.hypot(dx + TIDEGLASS.r, jamb));
}

export const CALL_RATE = 22050;
const TAU = Math.PI * 2;

/** A pulsed cry and the calf's shorter, higher reply.
 * Two filtered returns are printed into the tail, so nothing rings on outside. */
export function* orcaCall(calf: boolean): Generator<void, Float32Array<ArrayBuffer>> {
  const length = Math.round(CALL_RATE * (calf ? 0.50 : 1.10));
  const first = Math.round(0.099 * CALL_RATE), last = Math.round(0.322 * CALL_RATE);
  const data = new Float32Array(length + last);
  let phase = 0, pulse = 0, echo = 0;
  for (let i = 0; i < length; i++) {
    const t = i / (length - 1);
    const bend = smoothstep(0.35, 0.68, t);
    const lift = Math.sin(2.95 * t + 0.26 * Math.sin(5.2 * t));
    const hz = calf ? 1280 + 690 * lift - 360 * bend : 637 + 505 * lift - 226 * bend;
    pulse += TAU / CALL_RATE * (calf ? 98 + 48 * lift : 67 + 65 * t - 52 * bend);
    phase += TAU / CALL_RATE * (hz + 34 * Math.sin(29 * t + 1.7 * Math.sin(26 * t)));
    const buzz = Math.sin(pulse);
    const cry = Math.sin(phase + 0.92 * buzz) + 0.17 * Math.sin(2.02 * phase + 1.6 * buzz);
    const edge = smoothstep(0, 0.15, t) * (1 - smoothstep(0.58, 1, t));
    const flutter = 0.71 + 0.14 * Math.sin(21 * t) + 0.15 * Math.sin(41 * t);
    const sample = (calf ? 0.021 : 0.032) * edge * flutter * (0.65 + 0.35 * buzz) * cry;
    echo += 0.35 * (sample - echo);
    data[i]! += sample;
    data[i + first]! += 0.52 * echo;
    data[i + last]! += 0.30 * echo;
    if ((i + 1) % 1024 === 0) yield;
  }
  // A brief flurry of clicks on the mother's approach.
  if (!calf) for (let n = 0; n < 6; n++) {
    const start = Math.round((0.044 * n - 0.0025 * n * n) * CALL_RATE);
    for (let i = 0; i < 145; i++) {
      const click = Math.sin(1.42 * i + 0.002 * i * i) * Math.exp(-0.053 * i);
      data[start + i]! += 0.013 * click;
      data[start + first + i]! += 0.003 * click;
    }
  }
  return data;
}

export class InsidePassage {
  private readonly glide = new Glider();
  private readonly output: GainNode;
  private readonly currents: { src: AudioBufferSourceNode; band: BiquadFilterNode }[] = [];
  private readonly calls: StereoPannerNode | undefined;
  private voice: AudioBufferSourceNode | null = null;
  private readonly clips: AudioBuffer[] = [];
  private preparing = orcaCall(false);
  private next: number;
  private calf = true;

  constructor(private readonly ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer, private readonly tally: NodeTally) {
    this.output = ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(dest);
    this.calls = ctx.createStereoPanner?.();
    this.calls?.connect(this.output);
    this.next = ctx.currentTime + 2.8;

    // The shared noise loop runs at two different speeds on opposite sides.
    for (const deep of [true, false]) {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.playbackRate.value = deep ? 0.19 : 0.27;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = deep ? 113 : 338;
      band.Q.value = deep ? 0.90 : 2.56;
      const level = ctx.createGain();
      level.gain.value = deep ? 0.044 : 0.036;
      const pan = ctx.createStereoPanner?.();
      if (pan) {
        pan.pan.value = deep ? -0.47 : 0.49;
        pan.connect(this.output);
      }
      src.connect(band);
      band.connect(level);
      level.connect(pan ?? this.output);
      this.currents.push({ src, band });
      tally.track('tideglass', src);
      src.start(ctx.currentTime, deep ? 0 : 0.84);
    }
  }

  update(now: number, amount: number, pan: number): void {
    const swell = Math.sin(0.82 * now + 1.2 * Math.sin(0.38 * now));
    this.glide.set(this.output.gain, amount, now, 0.10);
    this.glide.set(this.currents[0]!.band.frequency, 113 + 32 * swell, now, 0.32);
    const ripple = Math.max(0, Math.sin(2.46 * now + 1.7 * Math.sin(1.54 * now)));
    this.glide.set(this.currents[1]!.band.frequency, 262 - 96 * swell + 81 * Math.sin(1.35 * now) + 235 * ripple ** 4, now, 0.19);
    // Prepare both clips over the first few steps through the doorway. The
    // expensive sample work is complete before the mother first calls.
    if (this.clips.length < 2) {
      const part = this.preparing.next();
      if (part.done) {
        const clip = this.ctx.createBuffer(1, part.value.length, CALL_RATE);
        clip.copyToChannel(part.value, 0);
        this.clips.push(clip);
        if (this.clips.length === 1) this.preparing = orcaCall(true);
      }
    } else if (now >= this.next && amount >= 0.64) this.call(now);
    if (this.calls) this.glide.set(this.calls.pan, 0.56 * pan + (this.calf ? 0.22 : -0.22), now, 0.11, 0, 0.02);
  }

  private call(now: number): void {
    this.calf = !this.calf;
    const voice = this.voice = this.ctx.createBufferSource();
    voice.buffer = this.clips[this.calf ? 1 : 0]!;
    voice.playbackRate.value = 0.90 + 0.18 * Math.random();
    voice.connect(this.calls ?? this.output);
    this.tally.track('orca', voice);
    voice.start(now);
    this.next = now + (this.calf ? 16 + 10 * Math.random() : 1.80 + 0.56 * Math.random());
  }

  close(): void {
    const now = this.ctx.currentTime;
    this.output.gain.setTargetAtTime(0, now, 0.009);
    for (const { src } of this.currents) src.stop(now + 0.065);
    this.voice?.stop(now + 0.065);
  }
}

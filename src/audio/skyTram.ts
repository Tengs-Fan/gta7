// Inside a Kestrel cabin. Door travel, roller contacts and the meeting of the
// cars follow the simulation, including when the player pauses or skips.
import { clamp01, smoothstep } from '../core/math';
import { DWELL, liftFraction, openDoors, TRAM_TIME, type SkyTramJob } from '../sim/activities/skyTram';
import { TRAM_LENGTH, tramHeight } from '../world/country/kestrelLift';
import { LIFT_ANGLE, PYLONS, TRACK } from '../world/country/kestrelVenues';
import { Glider } from './mixer';
import type { NodeTally } from './tally';

const speedAt = (s: number) => (liftFraction(s + 0.05) - liftFraction(s - 0.05)) * TRAM_LENGTH * 10;
const CRUISE = speedAt(TRAM_TIME / 2);
// The four roller centres in kestrelCabin.ts are at ±0.21 m and ±0.63 m.
const ROLLER_SPACING = 0.42;
const WHEELBASE = 3 * ROLLER_SPACING;

interface Cabin {
  door: number;
  speed: number;
  roll: number;
  wind: number;
  weave: number;
  passing: number;
  pan: number;
}

/** Rooftop motion, window exposure and the other cabin, in the listener's frame. */
export function cabinLevels(job: SkyTramJob, yaw: number, out = {} as Cabin): Cabin {
  const { t, elapsed, from } = job;
  const u = from ? 1 - t : t;
  // Measure the actual ramp in m/s, even on the first frame back from the map.
  const speed = t === 0 || t === 1 ? 0 : speedAt(elapsed - DWELL);
  const run = clamp01(speed / CRUISE);
  const height = tramHeight(u);
  const distance = u * TRAM_LENGTH;
  const exposed = smoothstep(0, 16, Math.min(t, 1 - t) * TRAM_LENGTH);
  const gust = 0.11 * Math.sin(distance * 0.17) + 0.07 * Math.cos(distance * 0.46);
  // The short track saddle conducts the wheel vibration into the column.
  let saddle = 0;
  for (const p of PYLONS) {
    const gap = Math.abs(u - p.t) * TRAM_LENGTH;
    if (gap < 2.5) saddle = 1 - smoothstep(0.25, 2.5, gap);
  }
  out.door = openDoors(job);
  out.speed = speed;
  out.roll = run * (0.145 + 0.018 * Math.cos(distance * 1.48) + 0.105 * saddle);
  // Slightly uneven pressure once per turn of a 15.2 cm roller.
  out.weave = run * (0.92 + 0.17 * Math.cos(distance / 0.152) + 0.08 * Math.sin(distance * 0.67) + 0.45 * saddle);
  out.wind = run * exposed * (0.056 + 0.042 * smoothstep(20, 135, height)) * (1 + gust);

  // The oncoming car is across the two tracks. It drops out of earshot
  // rapidly above or below us on the steeper stretches of the cable.
  const ahead = (1 - 2 * u) * TRAM_LENGTH;
  const across = (from ? -2 : 2) * TRACK;
  const separation = Math.hypot(ahead, across, height - tramHeight(1 - u));
  const angle = yaw - LIFT_ANGLE;
  out.passing = (1 - smoothstep(2 * TRACK, 18, separation)) ** 2;
  out.pan = 0.77 * (across * Math.cos(angle) - ahead * Math.sin(angle)) / separation;
  return out;
}

interface Band {
  frequency: AudioParam;
  level: AudioParam;
}

export class SkyTramVoice {
  private readonly sources = new Set<AudioScheduledSourceNode>();
  private readonly output: GainNode;
  private readonly calibration: number;
  private readonly glide = new Glider();
  private readonly cabin = {} as Cabin;
  private readonly roll: Band;
  private readonly rope: Band;
  private readonly bearing: Band;
  private readonly door: Band;
  private readonly wind: Band;
  private readonly slide: Band;
  private readonly passing: Band;
  private readonly wheels: Band;
  private readonly pan?: StereoPannerNode;
  private previous?: number;

  constructor(
    private readonly ctx: BaseAudioContext,
    dest: AudioNode,
    private readonly noise: AudioBuffer,
    private readonly tally: NodeTally,
  ) {
    // All sources use white noise. Its power per Hz halves when the output
    // rate doubles, while the intercom recording stays at the same level.
    this.calibration = Math.sqrt(ctx.sampleRate / 48000);
    this.output = ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(dest);
    const loop = (rate: number, offset: number) => {
      const s = ctx.createBufferSource();
      s.buffer = noise;
      s.playbackRate.value = rate;
      s.loop = true;
      this.track(s);
      s.start(ctx.currentTime, offset);
      return s;
    };
    const band = (src: AudioNode, type: BiquadFilterType, q: number, out: AudioNode = this.output): Band => {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(filter);
      filter.connect(g);
      g.connect(out);
      return { frequency: filter.frequency, level: g.gain };
    };

    // The hanger transmits low rolling vibration and a narrow rasp from the cable strands.
    const gear = loop(0.29, 0);
    this.roll = band(gear, 'bandpass', 0.98);
    this.rope = band(gear, 'bandpass', 17);
    this.bearing = band(gear, 'bandpass', 31);
    const windows = ctx.createChannelMerger(2);
    loop(0.209, 0.86).connect(windows, 0, 0);
    loop(0.183, 1.47).connect(windows, 0, 1);
    this.wind = band(windows, 'lowpass', -3.2);
    const near = loop(0.58, 0.46);
    this.slide = band(near, 'bandpass', 2.1);
    this.door = band(near, 'bandpass', 5.2);
    this.pan = ctx.createStereoPanner?.();
    this.pan?.connect(this.output);
    this.passing = band(near, 'bandpass', 1.21, this.pan);
    this.wheels = band(near, 'bandpass', 15, this.pan);
  }

  private track(s: AudioScheduledSourceNode): void {
    this.sources.add(s);
    this.tally.track('skyTram', s);
    s.addEventListener('ended', () => this.sources.delete(s), { once: true });
  }

  /** The initial contact through the shell and the short, brighter click of the hardware. */
  private knock(at: number, hz: number, force: number, metal?: number): void {
    const ctx = this.ctx;
    const tap = ctx.createBufferSource();
    tap.buffer = this.noise;
    const contact = at + (metal ? 0.0015 : 0.011);
    const mode = (frequency: number, q: number, amplitude: number, decay: number) => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = frequency;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(force * amplitude, contact);
      g.gain.setTargetAtTime(0, contact, decay);
      tap.connect(f);
      f.connect(g);
      g.connect(this.output);
    };
    mode(hz, 1.17, 7.1, 0.038);
    mode(hz * 2.63, 9, 3.2, 0.043);
    if (metal) {
      mode(metal, 1.1, 1.43, 0.01);
      mode(metal * 1.49, 64, 1.72, 0.066);
    }
    this.track(tap);
    tap.start(at, at % 1.25);
    tap.stop(at + 0.45);
  }

  update(now: number, job: SkyTramJob, yaw: number, speaking = false): void {
    const lastDoor = this.cabin.door;
    const v = cabinLevels(job, yaw, this.cabin);
    const prev = this.previous;
    this.previous = job.t;
    const g = this.glide;
    const level = this.calibration * (speaking ? 0.38 : 0.73);
    g.set(this.output.gain, level, now, prev === undefined ? 0.02 : speaking ? 0.034 : 0.26);
    const tune = (band: Band, hz: number, level: number, tau = 0.065) => {
      g.set(band.frequency, hz, now, tau);
      g.set(band.level, level, now, tau);
    };
    tune(this.roll, 58 + 15 * v.speed, v.roll);
    tune(this.rope, 53 + 57 * v.speed, v.weave * 0.15, 0.022);
    tune(this.bearing, 32 + 15.8 * v.speed, 0.86 * v.weave, 0.028);
    tune(this.wind, 185 + 36 * v.speed, v.wind, 0.15);
    const sliding = 4 * v.door * (1 - v.door);
    const travel = Math.sqrt(sliding);
    const release = job.t === 1 ? 1 - v.door : 0;
    tune(this.slide, 950 + 480 * sliding, (0.061 + release * 0.032) * travel, 0.026);
    tune(this.door, 183 + 48 * sliding, 0.55 * travel * (1 + 0.26 * Math.sin(v.door * 66)), 0.018);
    // A short rush at the window. The oncoming rollers drop in pitch as they pass.
    tune(this.passing, 188 + 191 * v.passing, 0.24 * v.passing);
    tune(this.wheels, 203 + 6 * Math.tanh((0.5 - job.t) * 120), 0.59 * v.passing);
    if (this.pan && v.passing > 0) g.set(this.pan.pan, v.pan, now, 0.04);

    // On a seek, do not replay all the hardware along the skipped stretch.
    if (prev === undefined || (job.t - prev) * TRAM_LENGTH > WHEELBASE) return;
    if (lastDoor === 1 && v.door < 1) this.knock(now, 159, 0.109, 2520);
    if (lastDoor > 0 && v.door === 0) {
      this.knock(now, 89, 0.247, 1160);
      this.knock(now + 0.077, 198, 0.10, 2890);
    }
    if (lastDoor === 0 && v.door > 0) this.knock(now, 147, 0.137, 2610);
    if (lastDoor < 1 && v.door === 1) this.knock(now, 116, 0.148, 890);

    // Project the wheelbase onto the map using the same 1.6 m chord as
    // carriagePitch. Schedule each contact within a frame to preserve spacing.
    for (const p of PYLONS) {
      const near = (job.from ? 1 - p.t : p.t) * TRAM_LENGTH;
      const d = job.t * TRAM_LENGTH - near;
      const before = prev * TRAM_LENGTH - near;
      if (d < -WHEELBASE / 2 || before > WHEELBASE / 2) continue;
      const delta = 0.8 / TRAM_LENGTH;
      const rise = tramHeight(p.t + delta) - tramHeight(p.t - delta);
      const spacing = ROLLER_SPACING / Math.hypot(1, rise / 1.6);
      for (let i = 0; i < 4; i++) {
        const offset = (i - 1.5) * spacing;
        if (before < offset && d >= offset) {
          const at = now + (offset - before) / CRUISE;
          this.knock(at, 106, i === 0 || i === 3 ? 0.152 : 0.082);
        }
      }
    }
  }

  close(): void {
    const now = this.ctx.currentTime;
    this.output.gain.setTargetAtTime(0, now, 0.009);
    for (const s of this.sources) s.stop(now + 0.065);
  }
}

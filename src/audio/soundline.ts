// Soundline's machinery is audible aboard and from the waterfront. Use the
// schedule for both, including during boarding. Nothing here advances the ship.
import { clamp01, smoothstep } from '../core/math';
import { DEFAULT_ENGINE_PROFILE } from '../sim/specs';
import { COASTAL_LEGS, FERRY_DWELL, FERRY_RAMP } from '../world/coastalFerry';
import { HOP_DWELL, HOP_LEGS } from '../world/harbourHop';
import { Glider } from './mixer';
import type { NodeTally } from './tally';
import { engineWave } from './vehicleProfiles';

type Passage = { hop?: boolean; index: number; elapsed: number; pose: { speed: number } };
type Ear = { gain: number; pan: number; cutoff: number; dist: number };

/** The engines load up before the ship accelerates. The bow wave stays
 * behind the throttle when slowing into either berth. */
export function soundlineLevels({ index, elapsed, pose, hop }: Passage) {
  const remaining = (hop ? HOP_LEGS : COASTAL_LEGS)[index]!.duration - elapsed;
  const speed = clamp01(pose.speed / (hop ? 8.9 : 16.25));
  const pull = smoothstep(FERRY_RAMP - 1, FERRY_RAMP + 1.8, elapsed) * (1 - smoothstep(FERRY_RAMP + 1.8, FERRY_RAMP + 16, elapsed));
  const revs = Math.sqrt(speed) + 0.39 * pull;
  // At a stop, the schedule changes to the next departure as soon as the
  // bow arrives. Negative elapsed times include the previous ramp lowering.
  const landing = elapsed < 0 ? elapsed + (hop ? HOP_DWELL : FERRY_DWELL) - FERRY_RAMP : FERRY_RAMP - remaining;
  const ramp = Math.max(rampAt(landing), rampAt(elapsed));
  return {
    hz: (610 + revs * 754) / (hop ? 78 : 120),
    low: hop ? 0.014 + 0.024 * revs : 0.035 + 0.038 * revs,
    wash: 0.003 + 0.092 * smoothstep(0.08, 0.98, speed),
    air: 0.024 + 0.116 * speed,
    cutoff: 184 + 304 * revs,
    ramp,
  };
}

function rampAt(t: number): number {
  return smoothstep(0.12, 0.44, t) * (1 - smoothstep(FERRY_RAMP - 0.76, FERRY_RAMP - 0.38, t));
}

export class SoundlineVoice {
  private readonly output: GainNode;
  private readonly filter: BiquadFilterNode;
  private readonly pan: StereoPannerNode;
  private readonly port: OscillatorNode;
  private readonly starboard: OscillatorNode;
  private readonly diesel: GainNode;
  private readonly exhaust: BiquadFilterNode;
  private readonly air: GainNode;
  private readonly wash: GainNode;
  private readonly winch: GainNode;
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly glide = new Glider();
  private previous: number;

  constructor(private readonly ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer,
      private readonly tally: NodeTally, passage: Passage) {
    this.previous = passage.elapsed;
    this.output = this.silent();
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = -3;
    this.pan = ctx.createStereoPanner();
    this.output.connect(this.filter).connect(this.pan).connect(dest);

    const { real, imag } = engineWave({ ...DEFAULT_ENGINE_PROFILE, cylinders: 8, idleRpm: 610,
      redlineRpm: 1410, brightness: 0.18, roughness: 0.58 }, 86, false);
    // Pump and shaft orders below the main eight-cylinder exhaust pulse.
    imag[4] += 0.36;
    real[8] += 0.19;
    const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: true });
    const pair = ctx.createChannelMerger(2);
    const start = soundlineLevels(passage);
    const engine = (side: number) => {
      const source = ctx.createOscillator();
      source.setPeriodicWave(wave);
      source.frequency.value = start.hz;
      source.detune.value = side ? 6.6 : -6.6;
      source.connect(pair, 0, side);
      this.track(source);
      source.start(ctx.currentTime);
      return source;
    };
    this.port = engine(0);
    this.starboard = engine(1);
    this.exhaust = ctx.createBiquadFilter();
    this.exhaust.type = 'lowpass';
    this.exhaust.frequency.value = start.cutoff;
    this.exhaust.Q.value = -2;
    this.diesel = this.silent();
    pair.connect(this.exhaust).connect(this.diesel).connect(this.output);

    // Independent stretches of water noise at each rail share three bands.
    const wakes = ctx.createChannelMerger(2);
    for (let i = 0; i < 2; i++) {
      const s = ctx.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      s.playbackRate.value = i ? 0.68 : 0.63;
      s.connect(wakes, 0, i);
      this.track(s);
      s.start(ctx.currentTime, i ? 1.03 : 0.37);
    }
    const band = (frequency: number, q: number) => {
      const f = ctx.createBiquadFilter(), g = this.silent();
      f.type = 'bandpass';
      f.frequency.value = frequency;
      f.Q.value = q;
      wakes.connect(f).connect(g).connect(this.output);
      return g;
    };
    this.air = band(305, 0.78);
    this.wash = band(1760, 0.95);
    this.winch = band(619, 11);
  }

  private silent(): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = 0;
    return g;
  }

  private track(src: AudioScheduledSourceNode): void {
    this.sources.push(src);
    this.tally.track('soundline', src);
  }

  private departure(t: number): void {
    // A single short pneumatic blast, heard through the deck mix. The
    // pressure builds for the first tenth and falls away on release.
    const horn = this.ctx.createOscillator(), g = this.silent();
    const wave = this.ctx.createPeriodicWave(new Float32Array(8),
      new Float32Array([0, 0.89, 0.48, 0.115, -0.09, 0.084, -0.051, 0.026]));
    horn.setPeriodicWave(wave);
    horn.frequency.setValueAtTime(132, t);
    horn.frequency.exponentialRampToValueAtTime(147, t + 0.106);
    horn.frequency.exponentialRampToValueAtTime(145, t + 0.73);
    horn.frequency.exponentialRampToValueAtTime(136, t + 1.11);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.21, t + 0.12);
    g.gain.linearRampToValueAtTime(0.174, t + 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.19);
    horn.connect(g).connect(this.output);
    this.tally.track('soundline', horn);
    horn.start(t);
    horn.stop(t + 1.2);
  }

  update(now: number, passage: Passage, ear: Ear, aboard: boolean, speech: boolean): void {
    const { elapsed } = passage;
    const p = soundlineLevels(passage);
    const vol = aboard ? 0.83 : ear.gain * (1 - (passage.hop ? smoothstep(46, 105, ear.dist) : smoothstep(104, 158, ear.dist)));
    const g = this.glide;
    g.set(this.output.gain, vol * (speech ? 0.41 : 0.79), now, 0.061);
    g.set(this.filter.frequency, aboard ? 10800 : ear.cutoff, now, 0.092);
    g.set(this.pan.pan, aboard ? 0 : ear.pan, now, 0.051);
    g.set(this.port.frequency, p.hz, now, 0.12, 0.001);
    g.set(this.starboard.frequency, p.hz, now, 0.18, 0.001);
    g.set(this.exhaust.frequency, p.cutoff, now, 0.12);
    g.set(this.diesel.gain, p.low, now, 0.086);
    g.set(this.air.gain, p.air, now, 0.114);
    g.set(this.wash.gain, p.wash, now, 0.079);
    g.set(this.winch.gain, (passage.hop ? 0.08 : 0.26) * p.ramp, now, 0.052);
    // Never replay the signal after a map pause, a skip or a switch of berth.
    const signal = FERRY_RAMP - 0.72;
    if (!passage.hop && this.previous < signal && elapsed >= signal && elapsed - this.previous < 0.55) {
      this.departure(now + (aboard ? 0 : ear.dist / 343));
    }
    this.previous = elapsed;
  }

  close(): void {
    const now = this.ctx.currentTime;
    this.output.gain.setTargetAtTime(0, now, 0.012);
    for (const source of this.sources) source.stop(now + 0.08);
  }
}

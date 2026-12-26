// Westwind's nine-cylinder radial and direct-drive, three-blade propeller.
// All four sources follow the aircraft. Nothing here owns a flight clock.
import { clamp01, smoothstep } from '../core/math';
import { DEFAULT_ENGINE_PROFILE } from '../sim/specs';
import { WATER_Y } from '../world/constants';
import { propellerRPM } from '../world/westwind';
import { Glider } from './mixer';
import type { NodeTally } from './tally';
import { engineWave } from './vehicleProfiles';

type Flight = { throttle: number; speed: number; y: number; bank: number };

/** One four-stroke cycle is two turns of the shaft, nine exhausts and six
 * blade passes. Put both pressure waves on one oscillator so even the
 * irregular cranking and the last few turns on shutdown stay in step. */
export function radialWave() {
  // The radial has no road exhaust collector. Keep its nine firing pulses above the six blade passes.
  const wave = engineWave({ ...DEFAULT_ENGINE_PROFILE, cylinders: 9, idleRpm: 690, redlineRpm: 2250, brightness: 0.23, roughness: 0.52 }, 96, false);
  wave.real[6] += 0.83;
  wave.imag[12] += 0.30;
  wave.real[18] -= 0.13;
  return wave;
}

interface Levels {
  cycleHz: number;
  wobble: number;
  engine: number;
  cutoff: number;
  air: number;
  windHz: number;
  spray: number;
}

export function flightLevels(pose: Flight, out = {} as Levels): Levels {
  const power = clamp01(pose.throttle);
  const rpm = propellerRPM(power);
  const firing = smoothstep(180, 650, rpm);
  const wind = clamp01(pose.speed / 62) ** 2;
  // The bottom of each float sits 32 cm below the waterline.
  const hull = 1 - smoothstep(0.03, 0.32, pose.y - WATER_Y);
  out.cycleHz = rpm / 120;
  out.wobble = 9 + 35 * (1 - power) ** 2; // cents, strongest while catching
  out.engine = firing * (0.021 + 0.042 * power ** 2);
  out.cutoff = 305 + 435 * power;
  out.air = 0.125 * wind + firing * (0.063 + 0.045 * power);
  out.windHz = 136 + 134 * power + 196 * wind + 82 * Math.abs(pose.bank);
  out.spray = 0.124 * hull * smoothstep(1.2, 21, pose.speed);
  return out;
}

export class WestwindVoice {
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly output: GainNode;
  private readonly engine: OscillatorNode;
  private readonly exhaust: BiquadFilterNode;
  private readonly level: GainNode;
  private readonly wobble: GainNode;
  private readonly wind: BiquadFilterNode;
  private readonly air: GainNode;
  private readonly spray: GainNode;
  private readonly glide = new Glider();
  private readonly levels = {} as Levels;

  constructor(private readonly ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer, tally: NodeTally, throttle: number) {
    this.output = ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(dest);
    const track = (source: AudioScheduledSourceNode) => {
      this.sources.push(source);
      tally.track('westwind', source);
    };

    this.engine = ctx.createOscillator();
    const { real, imag } = radialWave();
    this.engine.setPeriodicWave(ctx.createPeriodicWave(real, imag, { disableNormalization: true }));
    // Resuming from the map mid-flight must not spool the engine up from zero.
    this.engine.frequency.value = propellerRPM(throttle) / 120;
    this.exhaust = ctx.createBiquadFilter();
    this.exhaust.type = 'lowpass';
    this.exhaust.Q.value = -3;
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    this.engine.connect(this.exhaust);
    this.exhaust.connect(this.level);
    this.level.connect(this.output);
    track(this.engine);
    this.engine.start(ctx.currentTime);

    const loop = (rate: number, offset: number) => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.playbackRate.value = rate;
      track(src);
      src.start(ctx.currentTime, offset);
      return src;
    };
    this.wobble = ctx.createGain();
    loop(13 / ctx.sampleRate, 0).connect(this.wobble);
    this.wobble.connect(this.engine.detune);

    // Different stretches of the shared noise buffer pass the two windows.
    // The engine pressure also chops the air moving past the propeller.
    const sides = ctx.createChannelMerger(2);
    loop(0.23, 0.41).connect(sides, 0, 0);
    loop(0.27, 1.19).connect(sides, 0, 1);
    this.wind = ctx.createBiquadFilter();
    this.wind.type = 'lowpass';
    this.wind.Q.value = -3;
    this.air = ctx.createGain();
    this.air.gain.value = 0;
    sides.connect(this.wind);
    this.wind.connect(this.air);
    this.level.connect(this.air.gain);
    this.air.connect(this.output);

    // The floats throw a much brighter wash than the wind around the wing.
    const wash = ctx.createBiquadFilter();
    wash.type = 'bandpass';
    wash.frequency.value = 1480;
    wash.Q.value = 0.93;
    this.spray = ctx.createGain();
    this.spray.gain.value = 0;
    sides.connect(wash);
    wash.connect(this.spray);
    this.spray.connect(this.output);
  }

  update(now: number, pose: Flight, speaking = false): void {
    const v = flightLevels(pose, this.levels);
    const g = this.glide;
    // Give speech another 4.5 dB above the spray at takeoff. Let the engine
    // come back gradually after a line, but promptly when unpausing.
    const opening = g.target(this.output.gain) === undefined;
    g.set(this.output.gain, speaking ? 0.38 : 0.64, now, opening ? 0.028 : speaking ? 0.045 : 0.32);
    g.set(this.engine.frequency, v.cycleHz, now, 0.048, 0.001);
    g.set(this.wobble.gain, v.wobble, now, 0.11);
    g.set(this.exhaust.frequency, v.cutoff, now, 0.10);
    g.set(this.level.gain, v.engine, now, 0.056);
    g.set(this.air.gain, v.air, now, 0.12);
    g.set(this.wind.frequency, v.windHz, now, 0.15);
    g.set(this.spray.gain, v.spray, now, 0.074);
  }

  close(): void {
    const now = this.ctx.currentTime;
    this.output.gain.setTargetAtTime(0, now, 0.009);
    for (const source of this.sources) source.stop(now + 0.065);
  }
}

// The player's vehicle: a firing-pulse engine voice per vehicle kind, an exhaust rumble,
// road roar, tyre squeal and scrub, and wind, plus the upshift dip.
// Every node is created once, and each frame only moves AudioParams.
// The engine's PeriodicWave is built once per vehicle kind.
//
//   slow noise -> jitter -> pulse oscillator frequency
//   pulse oscillator -> low-pass x2 -> pressure -> body -------+
//   noise -> pulse modulation -> intake filters -> intake -----+-> dip -+
//   noise -> exhaust low-pass -> makeup -> exhaust gain -------+        |
//   noise -> road band-pass (170 Hz) -> roar ---------------------------+
//   noise -> tread band-pass -> surface flutter -> tread ---------------+-> focus --> out
//   noise -> high-pass -> low-pass -> wind -----------------------------+
//   noise -> two resonant band-passes -> flutter -> squeal -------------+
//   noise -> wide band-pass -> scrub -----------------------------------+
//   slow noise -> wobble -> band centres; slow noise -> flutter depth -> flutter gain
//
// The squeal is noise, not a tone: two steady tones a few hertz apart beat like a bell.
// Its bands wander and its level flutters with the noise buffer played back a few thousand times slower,
// a smooth random wave.

import { smoothstep } from '../core/math';
import type { Vehicle } from '../sim/entities';
import type { VehicleKind } from '../sim/specs';
import { Glider } from './mixer';
import { dbToGain, driveParams, ENGINE_HARMONICS, motorWave, launchSlip, squealParams, SQUEAL_OVERTONE, type DriveParams, type MotorKey, type SquealParams } from './vehicleProfiles';

/** The upshift dip: -6 dB for about 80 ms. */
export const SHIFT_DIP = { gain: 0.5, fall: 0.015, hold: 0.05, rise: 0.02 } as const;

/** Brings the narrow squeal bands (they pass a sliver of the noise) up to squealParams' levels. */
const SQUEAL_MAKEUP = 12;
/** Brings the exhaust low-pass (under 1% of the noise's power, 50 to 500 Hz of 24 kHz) up to exhaustLevel, a fraction of the pulses: +16 dB. */
export const EXHAUST_MAKEUP = 6;
/** How far the squeal bands wander around their centre, as a fraction of it. */
const SQUEAL_WOBBLE = 0.08;
/** Playback rates of the slow noise: the wobble wanders every ~140 ms, the stick-slip flutter every ~14 ms. */
const WOBBLE_RATE = 0.00015;
const FLUTTER_RATE = 0.0015;
/** A low-pass's Q is in dB: -3 dB is a Butterworth, the steepest response with no peak at its cutoff. */
const NO_PEAK_DB = -3.01;
/** The combustion jitter changes every ~2 ms, several times per cycle at any rpm. */
const JITTER_RATE = 0.01;
const DIALOGUE_GAIN = dbToGain(-4);

export class EngineVoice {
  private readonly osc: OscillatorNode;
  private readonly jitter: GainNode;
  private readonly wander: GainNode;
  private readonly lowpass: BiquadFilterNode;
  private readonly lowpass2: BiquadFilterNode;
  private readonly body: GainNode;
  private readonly pressure: GainNode;
  private readonly intake: BiquadFilterNode;
  private readonly intakeDepth: GainNode;
  private readonly intakeGain: GainNode;
  private readonly exhaust: BiquadFilterNode;
  private readonly exhaustGain: GainNode;
  /** Gear-change dip on the engine (pulses, intake and exhaust), scheduled explicitly. */
  readonly dip: GainNode;
  private readonly focus: GainNode;
  private readonly roarFilter: BiquadFilterNode;
  private readonly roarGain: GainNode;
  private readonly tread: BiquadFilterNode;
  private readonly treadGain: GainNode;
  private readonly treadDepth: GainNode;
  private readonly windFilter: BiquadFilterNode;
  private readonly windLow: BiquadFilterNode;
  private readonly windGain: GainNode;
  private readonly squealLow: BiquadFilterNode;
  private readonly squealHigh: BiquadFilterNode;
  private readonly wobbleLow: GainNode;
  private readonly wobbleHigh: GainNode;
  private readonly flutterDepth: GainNode;
  private readonly squealGain: GainNode;
  private readonly scrubGain: GainNode;
  private readonly sq = {} as SquealParams;
  private readonly glide = new Glider();
  private readonly waves = new Map<MotorKey, PeriodicWave>();
  private readonly p = {} as DriveParams;
  /** Every level stage, faded out together when the player leaves the car. */
  private readonly levelNodes: readonly GainNode[];
  private kind: VehicleKind | null = null;
  private motor?: MotorKey;
  private vehicle: Vehicle | null = null;
  private gear = 1;
  private lastDip = -Infinity;
  /** Upshift dips scheduled so far (for tests). */
  dips = 0;
  /** PeriodicWaves built so far (for tests: one per kind driven). */
  wavesBuilt = 0;

  constructor(private readonly ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer) {
    const gain = () => {
      const g = ctx.createGain();
      g.gain.value = 0;
      return g;
    };
    const filter = (type: BiquadFilterType, hz: number, q: number) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      return f;
    };
    this.osc = ctx.createOscillator();
    this.osc.frequency.value = 7;
    this.lowpass = filter('lowpass', 900, NO_PEAK_DB);
    this.lowpass2 = filter('lowpass', 900, NO_PEAK_DB);
    this.body = gain();
    this.pressure = gain();
    this.intake = filter('bandpass', 480, 0.8);
    this.intakeGain = gain();
    this.focus = ctx.createGain();
    this.exhaust = filter('lowpass', 150, NO_PEAK_DB);
    const exhaustMakeup = ctx.createGain();
    exhaustMakeup.gain.value = EXHAUST_MAKEUP;
    this.exhaustGain = gain();
    this.dip = ctx.createGain();
    this.dip.gain.value = 1;
    this.roarFilter = filter('bandpass', 170, 0.9);
    this.roarGain = gain();
    this.tread = filter('bandpass', 650, 1.3);
    this.treadGain = gain();
    this.treadDepth = gain();
    this.windFilter = filter('highpass', 150, NO_PEAK_DB);
    this.windLow = filter('lowpass', 1300, NO_PEAK_DB);
    this.windGain = gain();
    this.squealLow = filter('bandpass', 900, 12);
    this.squealHigh = filter('bandpass', 900 * SQUEAL_OVERTONE, 9);
    const squealHighGain = ctx.createGain();
    squealHighGain.gain.value = 0.45;
    const makeup = ctx.createGain();
    makeup.gain.value = SQUEAL_MAKEUP;
    const flutter = ctx.createGain();
    flutter.gain.value = 1;
    this.squealGain = gain();
    const scrub = filter('bandpass', 700, 0.7);
    this.scrubGain = gain();
    this.wobbleLow = gain();
    this.wobbleHigh = gain();
    this.flutterDepth = gain();
    const loop = (rate: number, offset: number) => {
      const s = ctx.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start(0, offset);
      return s;
    };
    const src = loop(1, 0);
    const wobble = loop(WOBBLE_RATE, 0.5);
    const chatter = loop(FLUTTER_RATE, 1.3);
    this.jitter = gain();
    loop(JITTER_RATE, 0.9).connect(this.jitter);
    this.jitter.connect(this.osc.frequency);
    this.wander = gain();
    wobble.connect(this.wander);
    chatter.connect(this.wander);
    this.wander.connect(this.osc.frequency);

    this.osc.connect(this.lowpass);
    this.lowpass.connect(this.lowpass2);
    const burn = ctx.createGain();
    this.lowpass2.connect(burn);
    chatter.connect(this.pressure);
    this.pressure.connect(burn.gain);
    burn.connect(this.body);
    this.body.connect(this.dip);
    // Turbulent airflow in the intake follows the pressure pulses. Modulation before the filter
    // gives the body a fixed resonance as the firing rate climbs through it.
    const breath = ctx.createGain();
    this.intakeDepth = gain();
    this.lowpass2.connect(this.intakeDepth);
    this.intakeDepth.connect(breath.gain);
    loop(1, 0.7).connect(breath);
    breath.connect(this.intake);
    const airLow = filter('lowpass', 1250, NO_PEAK_DB);
    this.intake.connect(airLow);
    airLow.connect(this.intakeGain);
    this.intakeGain.connect(this.dip);
    src.connect(this.exhaust);
    this.exhaust.connect(exhaustMakeup);
    exhaustMakeup.connect(this.exhaustGain);
    this.exhaustGain.connect(this.dip);
    this.dip.connect(this.focus);
    this.focus.connect(out);
    src.connect(this.roarFilter);
    this.roarFilter.connect(this.roarGain);
    this.roarGain.connect(this.focus);
    const treadFlutter = ctx.createGain();
    wobble.connect(this.treadDepth);
    chatter.connect(this.treadDepth);
    this.treadDepth.connect(treadFlutter.gain);
    src.connect(this.tread);
    this.tread.connect(treadFlutter);
    treadFlutter.connect(this.treadGain);
    this.treadGain.connect(this.focus);
    src.connect(this.windFilter);
    this.windFilter.connect(this.windLow);
    this.windLow.connect(this.windGain);
    this.windGain.connect(this.focus);
    src.connect(this.squealLow);
    src.connect(this.squealHigh);
    this.squealLow.connect(makeup);
    this.squealHigh.connect(squealHighGain);
    squealHighGain.connect(makeup);
    makeup.connect(flutter);
    flutter.connect(this.squealGain);
    this.squealGain.connect(this.focus);
    src.connect(scrub);
    scrub.connect(this.scrubGain);
    this.scrubGain.connect(this.focus);
    wobble.connect(this.wobbleLow);
    wobble.connect(this.wobbleHigh);
    this.wobbleLow.connect(this.squealLow.frequency);
    this.wobbleHigh.connect(this.squealHigh.frequency);
    chatter.connect(this.flutterDepth);
    this.flutterDepth.connect(flutter.gain);
    this.osc.start();
    this.levelNodes = [this.body, this.intakeGain, this.exhaustGain, this.roarGain, this.treadGain, this.windGain, this.squealGain, this.scrubGain];
  }

  /** The vehicle kind whose wave is loaded (null before the first car). */
  get currentKind(): VehicleKind | null {
    return this.kind;
  }

  private setMotor(kind: MotorKey, road: boolean): void {
    this.motor = kind;
    let wave = this.waves.get(kind);
    if (!wave) {
      const { real, imag } = motorWave(kind, ENGINE_HARMONICS, road);
      wave = this.ctx.createPeriodicWave(real, imag, { disableNormalization: true });
      this.waves.set(kind, wave);
      this.wavesBuilt++;
    }
    this.osc.setPeriodicWave(wave);
  }

  /**
   * Follows the player's vehicle (null when on foot, wrecked or sinking: everything fades out).
   * `soft` ground (sand, grass) roars louder.
   */
  update(v: Vehicle | null, now: number, soft: boolean, speech = false): void {
    const g = this.glide;
    if (!v) {
      this.vehicle = null;
      for (const node of this.levelNodes) g.set(node.gain, 0, now, 0.08);
      return;
    }
    const road = v.spec.class !== 'boat';
    this.kind = v.kind;
    const motor = v.isElectric ? 'electric' : v.kind;
    if (motor !== this.motor) this.setMotor(motor, road);
    if (v !== this.vehicle) {
      // A new car starts in whatever gear it is in, without a shift.
      this.vehicle = v;
      this.gear = v.gear;
    }
    const p = driveParams(v, soft, this.p);
    g.set(this.osc.frequency, p.cycleHz, now, road ? 0.063 : 0.03, 0.002);
    g.set(this.jitter.gain, p.jitterHz, now, 0.05);
    g.set(this.wander.gain, p.wanderHz, now, 0.05);
    g.set(this.lowpass.frequency, p.lowpassHz, now, 0.06);
    g.set(this.lowpass2.frequency, p.lowpassHz, now, 0.06);
    g.set(this.body.gain, p.level, now, 0.06);
    g.set(this.pressure.gain, p.pressure, now, 0.08);
    g.set(this.intake.frequency, p.intakeHz, now, 0.07);
    g.set(this.intakeDepth.gain, p.intakeDepth, now, 0.08);
    g.set(this.intakeGain.gain, p.intakeLevel, now, 0.04);
    g.set(this.exhaust.frequency, p.exhaustHz, now, 0.04);
    g.set(this.exhaustGain.gain, p.exhaustLevel, now, 0.06);
    g.set(this.roarGain.gain, p.roar, now, 0.1);
    g.set(this.tread.frequency, p.treadHz, now, 0.08);
    g.set(this.treadDepth.gain, p.treadDepth, now, 0.08);
    g.set(this.treadGain.gain, p.treadLevel, now, 0.06);
    g.set(this.windGain.gain, p.wind, now, 0.15);
    // The sim starts a 250 ms timer on a solid hit. Let its crack through, then recover as it decays.
    const hit = road ? smoothstep(0, 0.16, v.impactTimer) : 0;
    const impact = 1 - (0.32 + 0.42 * smoothstep(0, 0.18, v.loose)) * hit;
    // Dialogue lowers all the driving sounds together, preserving the pitch and throttle.
    const focus = Math.min(impact, speech && road ? DIALOGUE_GAIN : 1);
    g.set(this.focus.gain, focus, now, hit === 1 ? 0.004 : focus < 1 ? 0.045 : 0.17);
    const slip = Math.max(v.skid, launchSlip(v.controls.throttle, v.forwardSpeed, v.spec.accel, v.reversing));
    const braking = v.braking && !v.reversing;
    const sq = squealParams(slip, v.speed, v.airborne, braking, soft, this.sq);
    // More scrub, less high-pitched squeal when locking up under the brakes.
    if (road && braking) sq.hz *= 0.78;
    g.set(this.squealLow.frequency, sq.hz, now, 0.08);
    g.set(this.squealHigh.frequency, sq.hz * SQUEAL_OVERTONE, now, 0.08);
    g.set(this.wobbleLow.gain, sq.hz * SQUEAL_WOBBLE, now, 0.1);
    g.set(this.wobbleHigh.gain, sq.hz * SQUEAL_OVERTONE * SQUEAL_WOBBLE, now, 0.1);
    g.set(this.flutterDepth.gain, sq.flutter, now, 0.1);
    // Fast attack, quick release: a squeal starts with the slide and stops with it.
    g.set(this.squealGain.gain, sq.level * (road ? (braking ? 0.28 : 0.45) : 1), now, 0.025);
    g.set(this.scrubGain.gain, sq.scrub * (road ? 0.72 : 1), now, 0.04);
    const gear = v.gear;
    // Upshifts under power only; the sim's gear follows speed, so ignore flicker at a boundary.
    if (!v.isElectric && gear > this.gear && v.controls.throttle > 0.1 && !v.airborne && now - this.lastDip > 0.4) this.shiftDip(now);
    this.gear = gear;
  }

  /** The ignition cut of an upshift: about -6 dB for 80 ms on the engine. */
  private shiftDip(now: number): void {
    const g = this.dip.gain;
    const d = SHIFT_DIP;
    g.cancelScheduledValues(now);
    g.setValueAtTime(1, now);
    g.linearRampToValueAtTime(d.gain, now + d.fall);
    g.setValueAtTime(d.gain, now + d.fall + d.hold);
    g.linearRampToValueAtTime(1, now + d.fall + d.hold + d.rise);
    this.lastDip = now;
    this.dips++;
  }
}

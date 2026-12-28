// The distant traffic bed has no individual engines. In the foreground the
// two strongest vehicles get their own firing pattern, exhaust and tyre noise.
import { clamp, smoothstep } from '../core/math';
import type { Vehicle } from '../sim/entities';
import { STREETCAR_DOORS } from '../sim/specs';
import { dopplerFactor } from './doppler';
import { Glider } from './mixer';
import type { NodeTally } from './tally';
import type { Hearing } from './trainVoice';
import { driveParams, motorWave, type DriveParams, type MotorKey } from './vehicleProfiles';

const REACH = 55;

function attenuation(bus: boolean, d: number): number {
  return (1 - smoothstep(39, REACH, d)) * (bus ? 1.15 : 0.52) / (1 + (d / (bus ? 10 : 6.4)) ** 1.7);
}

// One exterior engine. Wind in the cabin, the player's gearbox and the
// steering-wheel effects stay on EngineVoice. This goes through the street mix.
class Motor {
  source: Vehicle | null = null;
  private kind?: MotorKey;
  quietAt = 0;
  private readonly wander: GainNode;
  private readonly cycle: OscillatorNode;
  private readonly exhaust: BiquadFilterNode;
  private readonly level: GainNode;
  private readonly grit: BiquadFilterNode;
  private readonly road: GainNode;
  private readonly pan: StereoPannerNode | null;
  private readonly glide = new Glider();
  private readonly drive = {} as DriveParams;

  constructor(private readonly ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, nodes: NodeTally, private readonly waves: Map<MotorKey, PeriodicWave>) {
    this.pan = ctx.createStereoPanner?.() ?? null;
    this.pan?.connect(out);
    const path = (type: BiquadFilterType): [BiquadFilterNode, GainNode] => {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.Q.value = 0.74;
      const level = ctx.createGain();
      level.gain.value = 0;
      filter.connect(level);
      level.connect(this.pan ?? out);
      return [filter, level];
    };
    [this.exhaust, this.level] = path('lowpass');
    [this.grit, this.road] = path('bandpass');
    this.cycle = ctx.createOscillator();
    this.cycle.frequency.value = 6;
    this.cycle.connect(this.exhaust);
    const bed = ctx.createBufferSource();
    bed.buffer = noise;
    bed.loop = true;
    bed.connect(this.grit);
    // Irregular firing at idle. Each crank samples its own part of the noise
    // buffer at about seven points per second, independent of frame rate.
    const hunt = ctx.createBufferSource();
    hunt.buffer = noise;
    hunt.loop = true;
    hunt.playbackRate.value = 7 / ctx.sampleRate;
    this.wander = ctx.createGain();
    this.wander.gain.value = 0;
    hunt.connect(this.wander);
    this.wander.connect(this.cycle.frequency);
    nodes.track('traffic', hunt);
    hunt.start(0, Math.random());
    nodes.track('traffic', this.cycle);
    nodes.track('traffic', bed);
    this.cycle.start();
    bed.start(0, Math.random());
  }

  fade(t: number): void {
    if (!this.source) return;
    this.source = null;
    this.glide.set(this.level.gain, 0, t, 0.028);
    this.glide.set(this.road.gain, 0, t, 0.028);
    this.quietAt = t + 0.15;
  }

  follow(v: Vehicle, ear: Hearing, t: number): void {
    const motor = v.isElectric ? 'electric' : v.kind;
    if (motor !== this.kind) {
      let wave = this.waves.get(motor);
      if (!wave) {
        const { real, imag } = motorWave(motor, 160);
        wave = this.ctx.createPeriodicWave(real, imag, { disableNormalization: true });
        this.waves.set(motor, wave);
      }
      this.cycle.setPeriodicWave(wave);
      this.kind = motor;
    }
    const bus = v.kind === 'bus';
    // Rear engine bay on the Citybus, under the bonnet on a car.
    const offset = bus ? 1.2 - v.halfL : v.halfL * 0.52;
    const x = v.pos.x + Math.sin(v.heading) * offset;
    const z = v.pos.z + Math.cos(v.heading) * offset;
    const dx = x - ear.x, dz = z - ear.z;
    const d = Math.hypot(dx, v.pos.y + 0.78 - ear.y, dz);
    const balance = (dz * Math.sin(ear.yaw) - dx * Math.cos(ear.yaw)) / Math.max(2, d);
    const drop = dopplerFactor(x, z, v.vel.x, v.vel.z, ear.x, ear.z, ear.vx, ear.vz);
    const shift = 1 + (drop - 1) * smoothstep(0.8, 4, d);
    const p = driveParams(v, false, this.drive);
    const gain = attenuation(bus, d);
    const pitch = p.cycleHz * shift;
    const g = this.glide;
    // A newly selected engine starts at its current pitch, with no climb from the last one.
    if (!this.source) {
      this.cycle.frequency.cancelScheduledValues(t);
      this.cycle.frequency.setValueAtTime(pitch, t);
    }
    this.source = v;
    g.set(this.cycle.frequency, pitch, t, 0.048, 0.001);
    g.set(this.wander.gain, p.wanderHz, t, 0.08);
    g.set(this.exhaust.frequency, p.lowpassHz * (1 - 0.52 * d / REACH), t, 0.08);
    const idle = bus ? 1 - smoothstep(0, 0.6, v.controls.throttle) : 0;
    g.set(this.level.gain, p.level * gain * (1 + 0.32 * idle), t, 0.065);
    const roll = clamp(v.speed / 22, 0, 1);
    g.set(this.grit.frequency, (bus ? 640 : 450) + 430 * roll, t, 0.08);
    g.set(this.road.gain, gain * ((0.42 + 1.55 * idle) * p.pressure * p.level + 0.17 * roll), t, 0.06);
    if (this.pan) g.set(this.pan.pan, 0.86 * balance, t, 0.044);
  }
}

export class TrafficEngines {
  private readonly waves = new Map<MotorKey, PeriodicWave>();
  private readonly motors: Motor[] = [];
  private first: Vehicle | null = null;
  private second: Vehicle | null = null;
  private high = 0;
  private low = 0;

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode, private readonly noise: AudioBuffer, private readonly nodes: NodeTally) {}

  /** Considered in the existing ambience walk. Favour a voice already audible
   * so two cars at almost the same distance don't trade places every frame. */
  consider(v: Vehicle, d: number): void {
    if (d >= REACH || !v.driver || v.inWater || v.spec.class === 'boat' || STREETCAR_DOORS[v.kind] !== undefined) return;
    if (v.isElectric && v.speed < 0.1) return;
    const held = this.motors[0]?.source === v || this.motors[1]?.source === v || this.motors[2]?.source === v;
    const score = (held ? 1.35 : 1) * attenuation(v.kind === 'bus', d) *
      (1 + 0.7 * v.controls.throttle + Math.min(v.speed, 22) / 32);
    if (score > this.high) {
      this.second = this.first;
      this.low = this.high;
      this.first = v;
      this.high = score;
    } else if (score > this.low) {
      this.second = v;
      this.low = score;
    }
  }

  private follow(v: Vehicle, ear: Hearing, t: number): void {
    let spare: Motor | undefined;
    for (const m of this.motors) {
      if (m.source === v) return m.follow(v, ear, t);
      if (!m.source && t >= m.quietAt) spare = m;
    }
    // Two foreground vehicles plus a tail. Changing a waveform while it
    // is still audible can click. Leave the old voice to finish fading.
    if (!spare && this.motors.length < 3) {
      spare = new Motor(this.ctx, this.out, this.noise, this.nodes, this.waves);
      this.motors.push(spare);
    }
    spare?.follow(v, ear, t);
  }

  mix(ear: Hearing, t: number): void {
    for (const m of this.motors) if (m.source !== this.first && m.source !== this.second) m.fade(t);
    if (this.first) this.follow(this.first, ear, t);
    if (this.second) this.follow(this.second, ear, t);
    this.first = this.second = null;
    this.high = this.low = 0;
  }

  clear(): void {
    for (const m of this.motors) m.fade(this.ctx.currentTime);
  }
}

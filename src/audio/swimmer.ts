// Surface contact from the same animated hands and heels that make the foam.
// One short source per touch, including the quieter, mostly submerged scull.
import { clamp01, smoothstep } from '../core/math';
import { Rng } from '../core/rng';
import type { Outlet, Placement } from './barks';
import type { NodeTally } from './tally';

export type Stroke = 'hand' | 'kick' | 'scull' | 'wade';
type Sound = Stroke | 'speedboat' | 'dinghy';
type Sample = Exclude<Sound, 'wade'>;
interface Touch {
  id: number;
  kind: Stroke;
  x: number;
  y: number;
  z: number;
  strength: number;
}

const RATE = 24000;
const LENGTH = { hand: 0.435, kick: 0.242, scull: 0.59, speedboat: 0.22, dinghy: 0.22 };
const SOURCE = { hand: 'swimHand', kick: 'swimKick', scull: 'swimScull', wade: 'wadeStep', speedboat: 'boatStep', dinghy: 'boatStep' };
const LEVEL = { hand: 0.36, kick: 0.16, scull: 1.48, wade: 0.37 };

/** The splash starts wide, then narrows into the pull under the surface.
 * Small air pockets ring briefly as they rise out of the turbulent water. */
function wash(d: Float32Array, kind: Stroke, rng: Rng): void {
  const kick = kind === 'kick', quiet = kind === 'scull';
  const wet = rng.range(0.82, 1.22);
  const attack = (quiet ? 0.18 : kick ? 0.055 : 0.046) * wet;
  const decay = kick ? 14 : quiet ? 5.4 : 9;
  const pull = (quiet ? 0.26 : kick ? 0.12 : 0.18) * wet;
  let low = 0, mid = 0, high = 0, scatter = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / RATE;
    const w = rng.range(-1, 1);
    low += (quiet ? 0.033 : 0.048) * (w - low);
    mid += (quiet ? 0.18 : 0.31) * (w - mid);
    high += 0.65 * (w - high);
    if (rng.next() < 0.0042) scatter = rng.range(0.26, 1);
    scatter *= 0.988;
    const rush = smoothstep(0, attack, t) * Math.exp(-t * decay / wet);
    const spray = quiet ? 0 : Math.exp(-t * 9) * (0.08 + 1.2 * scatter);
    const drag = smoothstep(attack, pull, t) * Math.exp(-Math.max(0, t - pull) * decay * 1.4);
    d[i] = rush * ((low + 0.24 * mid) * (0.49 + scatter) + (high - mid) * spray)
      + drag * (low * 0.36 + scatter * (mid - low) * 0.27);
  }
  const bubbles = kick ? 32 : quiet ? 34 : 108;
  for (let i = 0; i < bubbles; ++i) {
    const start = Math.floor(d.length * (0.09 + 0.67 * rng.next() ** 1.35));
    const life = rng.int(170, quiet ? 1770 : 990);
    const pitch = 2 * Math.PI / RATE * (240 + (quiet ? 520 : 1860) * rng.next() ** 2);
    const size = rng.range(0.028, quiet ? 0.085 : 0.151) * (1.1 - start / d.length);
    for (let j = 0; j < life && start + j < d.length; ++j) {
      const u = j / life;
      const wave = Math.sin(pitch * j * (1 + u * 0.24));
      d[start + j] = d[start + j]! + wave * size * Math.min(1, j / 16) * Math.exp(-5 * u);
    }
  }
}

/** Boot landing, then weight settling on a hard deck or an inflatable tube. */
function deck(d: Float32Array, rubber: boolean, rng: Rng): void {
  const pitch = rng.range(0.94, 1.06) * (rubber ? 640 : 970);
  const roll = rng.range(0.049, 0.068);
  let hull = 0, brush = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / RATE;
    const w = rng.range(-1, 1);
    hull += (rubber ? 0.049 : 0.087) * (w - hull);
    brush += 0.57 * (w - brush);
    const weight = Math.min(1, t * 244) * Math.exp(-t * 27);
    const sole = smoothstep(roll, roll + 0.014, t) * Math.exp(-Math.max(0, t - roll) * 41);
    const flex = 0.23 * Math.sin(pitch * t * (1 - 1.5 * t));
    d[i] = weight * (flex + hull) + (brush - hull) * (0.20 * weight + 0.24 * sole);
  }
}

export function waterSample(kind: Sample, variant: number): Float32Array {
  const d = new Float32Array(Math.round(RATE * LENGTH[kind]));
  const rng = new Rng(54881 + variant);
  if (kind === 'dinghy' || kind === 'speedboat') deck(d, kind === 'dinghy', rng);
  else wash(d, kind, rng);
  for (let j = 0; j < 480; ++j) d[d.length - 1 - j] = d[d.length - 1 - j]! * smoothstep(0, 480, j);
  return d;
}

export class SwimmerSounds {
  private readonly rng = new Rng(61947);
  private readonly samples = new Map<string, AudioBuffer>();
  private readonly touches: Touch[] = [];
  private splashX = 0;
  private splashZ = 0;
  private splashUntil = 0;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly spatial: Placement,
    private readonly outlet: Outlet,
    private readonly nodes: NodeTally,
  ) {}

  /** The renderer poses swimmers just before the listener moves. Pan against
   * that frame's final camera position when the game updates its sound. */
  touch(id: number, kind: Stroke, x: number, y: number, z: number, strength: number): void {
    this.touches.push({ id, kind, x, y, z, strength });
  }

  get pending(): boolean {
    return this.touches.length > 0;
  }

  splash(x: number, z: number, big: boolean): void {
    this.splashX = x;
    this.splashZ = z;
    this.splashUntil = this.ctx.currentTime + (big ? 0.54 : 0.32);
  }

  clear(): void {
    this.touches.length = 0;
    this.splashUntil = 0;
  }

  play(localId: number, speaking: boolean): void {
    const t = this.ctx.currentTime;
    for (const { id, kind, x, y, z, strength } of this.touches) {
      // The dive has its own much larger splash. Let its attack pass first.
      if (t < this.splashUntil && Math.hypot(x - this.splashX, z - this.splashZ) < 2.6) continue;
      const local = id === localId;
      const place = this.spatial(x, y, z, local ? 7.5 : 4, 22);
      if (!place) continue;
      const level = LEVEL[kind] * clamp01(strength);
      // Occasionally the reaching palm and the opposite heel hit together.
      const overlap = kind === 'kick' && this.touches.some(c => c.id === id && c.kind === 'hand');
      const volume = level * place.gain * (local ? 1 : 0.72) * (speaking ? 0.57 : 1) * (overlap ? 0.42 : 1);
      if (volume > 0.004) this.emit(kind, place.pan, place.cutoff, volume);
    }
    this.touches.length = 0;
  }

  board(kind: 'dinghy' | 'speedboat', x: number, y: number, z: number, entering: boolean): void {
    const place = this.spatial(x, y, z, 7, 35);
    if (place) this.emit(kind, place.pan, place.cutoff, (entering ? 0.57 : 0.38) * place.gain);
  }

  private emit(kind: Sound, pan: number, cutoff: number, level: number): void {
    const variant = this.rng.int(0, 3);
    // Boots displace more water over a longer contact than palms.
    const sampleKind = kind === 'wade' ? 'hand' : kind;
    const key = sampleKind + variant;
    let sample = this.samples.get(key);
    if (!sample) {
      const data = waterSample(sampleKind, variant);
      sample = this.ctx.createBuffer(1, data.length, RATE);
      sample.getChannelData(0).set(data);
      this.samples.set(key, sample);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = sample;
    src.playbackRate.value = this.rng.range(0.91, 1.09) * (kind === 'wade' ? 0.79 : 1);
    const gain = this.ctx.createGain();
    gain.gain.value = level * this.rng.range(0.91, 1.05);
    src.connect(gain);
    gain.connect(this.outlet(pan, cutoff));
    this.nodes.track(SOURCE[kind], src);
    src.start(this.ctx.currentTime + 0.003);
  }
}

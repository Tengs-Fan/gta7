// The full map remembers the land and water seen from play. Only the trail is saved, so the
// appearance of the mist and the size of the revealed neighbourhood can change independently.

import { highBenchmark } from '../benchmark/mode';
import { lerp, smoothstep, type V2 } from '../core/math';
import { skyNoise, SKY_NOISE_SIZE } from '../render/skyNoise';
import type { PlayerView, ViewState } from '../sim/viewState';
import { WATER_Y } from '../world/constants';
import type { StaticWorld } from '../world/staticWorld';

const STEP = 32; // metres between trail samples on the chart
const REACH = 255; // beyond the feathered edge
const PAD = Math.ceil(REACH / STEP);

export class Exploration {
  private readonly visited = new Map<string, V2>();
  private readonly x0: number;
  private readonly z0: number;
  private readonly width: number;
  private readonly height: number;
  private readonly distance: Uint8Array;
  private relief?: Uint8Array;

  constructor(private readonly world: StaticWorld, private readonly key?: string) {
    const b = world.layout.bounds;
    this.x0 = Math.floor(b.worldMinX / STEP) - PAD;
    this.z0 = Math.floor(b.worldMinZ / STEP) - PAD;
    this.width = Math.ceil(b.worldMaxX / STEP) + PAD + 1 - this.x0;
    this.height = Math.ceil(b.worldMaxZ / STEP) + PAD + 1 - this.z0;
    this.distance = new Uint8Array(this.width * this.height).fill(REACH);
    if (key) {
      try {
        for (const p of JSON.parse(window.localStorage.getItem(key) ?? '[]')) this.record(p.x, p.z);
      } catch { /* A browser with storage disabled still tracks the current trip. */ }
    }
  }

  get size(): number {
    return this.visited.size;
  }

  private record(x: number, z: number): boolean {
    const i = Math.round(x / STEP);
    const j = Math.round(z / STEP);
    const id = `${i},${j}`;
    if (this.visited.has(id)) return false;
    if (i - this.x0 < PAD || i - this.x0 >= this.width - PAD || j - this.z0 < PAD || j - this.z0 >= this.height - PAD) return false;
    this.visited.set(id, { x: i * STEP, z: j * STEP });
    // Stamp each new cell once. Nearest distances keep the same soft edge even on a road travelled often.
    for (let dz = -PAD; dz <= PAD; dz++) {
      for (let dx = -PAD; dx <= PAD; dx++) {
        const k = (j + dz - this.z0) * this.width + i + dx - this.x0;
        this.distance[k] = Math.min(this.distance[k]!, STEP * Math.hypot(dx, dz));
      }
    }
    return true;
  }

  visit(p: V2): void {
    if (!this.record(p.x, p.z) || !this.key) return;
    try {
      window.localStorage.setItem(this.key, JSON.stringify([...this.visited.values()]));
    } catch { /* Keep the session chart when storage is full. */ }
  }

  // Cooler clouds over open water, a warm bank along each shore and a brighter haze on the ridges.
  // Sample the relief on first opening, never in gameplay or per pixel.
  land(x: number, z: number): number {
    if (!this.relief) {
      const w = this.width;
      const land = new Uint8Array(this.distance.length);
      for (let j = 0; j < this.height; j++) {
        for (let i = 0; i < w; i++) {
          const y = this.world.baseGround((this.x0 + i) * STEP, (this.z0 + j) * STEP);
          land[j * w + i] = y < WATER_Y ? 0 : 155 + 100 * smoothstep(1, 30, y);
        }
      }
      // Diffuse the shore through a 3x3 tent filter once. The 32 m survey cells used to show as steps
      // all round the coast. This only colours the fog, leaving discovery distances and the real shoreline alone.
      this.relief = new Uint8Array(land.length);
      const row = (i: number) => land[i - 1]! + 2 * land[i]! + land[i + 1]!;
      for (let j = 1; j < this.height - 1; j++) {
        for (let i = j * w + 1; i < (j + 1) * w - 1; i++) this.relief[i] = (row(i - w) + 2 * row(i) + row(i + w)) / 16;
      }
    }
    return this.sample(this.relief, x, z, 0) / 255;
  }

  private sample(d: Uint8Array, x: number, z: number, outside: number): number {
    const u = x / STEP - this.x0;
    const v = z / STEP - this.z0;
    const i = Math.floor(u);
    const j = Math.floor(v);
    if (i < 0 || j < 0 || i + 1 >= this.width || j + 1 >= this.height) return outside;
    const a = i + j * this.width;
    const b = a + this.width;
    return lerp(lerp(d[a]!, d[a + 1]!, u - i), lerp(d[b]!, d[b + 1]!, u - i), v - j);
  }

  distanceToTrail(x: number, z: number): number {
    return this.sample(this.distance, x, z, REACH);
  }

  known(p: V2): boolean {
    return this.distanceToTrail(p.x, p.z) <= 192;
  }
}

const charts = new WeakMap<ViewState, Exploration>();

export function exploration(sim: ViewState, me: PlayerView): Exploration {
  let chart = charts.get(sim);
  if (!chart) {
    const { plan } = sim.world.layout;
    const key = !highBenchmark && me.slot === undefined ? `gta7.chart.v1.${plan.name}` : undefined;
    chart = new Exploration(sim.world, key);
    charts.set(sim, chart);
  }
  return chart;
}

/** Printed once with each map sheet, using the sky's existing cloud textures at two world scales.
 * The map's fine lettering stays sharp underneath this softer, lower-resolution layer. */
export function paintMist(ctx: CanvasRenderingContext2D, chart: Exploration, cx: number, cz: number, k: number, w: number, h: number): void {
  const layer = document.createElement('canvas');
  layer.width = Math.ceil(w / 3);
  layer.height = Math.ceil(h / 3);
  const { width, height } = layer;
  const c = layer.getContext('2d')!;
  const img = c.createImageData(width, height);
  const d = img.data;
  const { base, fbm, detail } = skyNoise();
  const mask = SKY_NOISE_SIZE - 1;
  const tile = (x: number, z: number) => (Math.floor(x) & mask) + (Math.floor(z) & mask) * SKY_NOISE_SIZE;
  for (let j = 0; j < height; j++) {
    const z = cz + ((j + 0.5) / height - 0.5) * h / k;
    for (let i = 0; i < width; i++) {
      const x = cx + ((i + 0.5) / width - 0.5) * w / k;
      const dist = chart.distanceToTrail(x, z);
      if (dist < 125) continue;
      const a = tile(x / 6, z / 4);
      const b = tile((x + z) / 2, (z - x) / 2);
      const wisps = tile((x - z * 0.32) / 3, (z + x * 0.28) / 1.1);
      const cloud = (base[a]! * 0.43 + fbm[a]! * 0.23 + detail[b]! * 0.16 + fbm[wisps]! * 0.18) / 255;
      const p = (i + j * width) * 4;
      // Disturb the shoreline just enough to hide the coarse relief grid in drifting banks of cloud.
      const land = chart.land(x + (fbm[a]! - 127) * 0.38, z + (base[a]! - 127) * 0.32);
      d[p] = 53 + cloud * 96 + land * 103;
      d[p + 1] = 97 + cloud * 83 + land * 66;
      d[p + 2] = 119 + cloud * 76 + land * 35;
      d[p + 3] = 255 * smoothstep(155, 225, dist + (cloud - 0.5) * 60);
    }
  }
  c.putImageData(img, 0, 0);
  ctx.drawImage(layer, 0, 0, w, h);
}

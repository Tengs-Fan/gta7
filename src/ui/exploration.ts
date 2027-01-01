// The full map remembers the land and water seen from play. Only the trail is saved, so the
// appearance of the mist and the size of the revealed neighbourhood can change independently.

import { highBenchmark } from '../benchmark/mode';
import { CROWN_EAST } from '../world/country/crownRoute';
import { clamp, lerp, smoothstep, type V2 } from '../core/math';
import { skyNoise, SKY_NOISE_SIZE } from '../render/skyNoise';
import type { PlayerView, ViewState } from '../sim/viewState';
import type { StaticWorld } from '../world/staticWorld';
import type { Blip, MapImage } from './mapRender';

const STEP = 32; // metres between trail samples on the chart
const KNOWN = 192;
const REACH = 255; // beyond the feathered edge
const PAD = Math.ceil(REACH / STEP);
const LAKEFRONT_CHART = 'gta7.chart.v2.lakefront';

export class Exploration {
  private readonly visited = new Map<string, V2>();
  private readonly x0: number;
  private readonly z0: number;
  private readonly width: number;
  private readonly height: number;
  private readonly distance: Uint8Array;
  private radar?: { image: HTMLCanvasElement; mask: ImageData; x: number; z: number; visits: number };

  constructor(world: StaticWorld, private readonly key?: string) {
    const b = world.layout.bounds;
    this.x0 = Math.floor(b.worldMinX / STEP) - PAD;
    this.z0 = Math.floor(b.worldMinZ / STEP) - PAD;
    this.width = Math.ceil(b.worldMaxX / STEP) + PAD + 1 - this.x0;
    this.height = Math.ceil(b.worldMaxZ / STEP) + PAD + 1 - this.z0;
    this.distance = new Uint8Array(this.width * this.height).fill(REACH);
    if (key) {
      try {
        const data = window.localStorage.getItem(key);
        const oldCoast = key === LAKEFRONT_CHART && data == null;
        const trail = oldCoast ? window.localStorage.getItem('gta7.chart.v1.lakefront') : data;
        // The Crown Range moved the harbour and its islands 24 cells west. Translate the
        // existing samples only, leaving the new stretch between them and the valley blank.
        for (const p of JSON.parse(trail ?? '[]')) this.record(oldCoast && p.x < -2320 ? p.x - 768 : p.x, p.z);
        if (oldCoast && this.size) this.store();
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
    if (this.record(p.x, p.z)) this.store();
  }

  /**
   * A player from before the mist knew the whole map, and his chart starts empty. Someone who has driven a car into Lou's
   * garage and has no trace of it on the chart is one: his roads are drawn in, up to the range that was built later.
   */
  recall(sim: ViewState, me: PlayerView): void {
    const lou = sim.world.layout.pois.find((p) => p.id === 'lou');
    if (!me.progress.missionsDone.includes('wheels') || !lou || this.known(lou)) return;
    for (const lane of sim.roads.lanes) {
      const pts = lane.pts ?? [lane.sx, lane.sz, lane.sx + lane.dx * lane.length, lane.sz + lane.dz * lane.length];
      for (let i = 2; i < pts.length; i += 2) {
        const [ax, az, bx, bz] = [pts[i - 2]!, pts[i - 1]!, pts[i]!, pts[i + 1]!];
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / STEP);
        for (let k = 0; k <= n; k++) {
          const x = lerp(ax, bx, k / n);
          if (x > CROWN_EAST) this.record(x, lerp(az, bz, k / n));
        }
      }
    }
    this.store();
  }

  private store(): void {
    if (!this.key) return;
    try {
      window.localStorage.setItem(this.key, JSON.stringify([...this.visited.values()]));
    } catch { /* Keep the session chart when storage is full. */ }
  }

  distanceToTrail(x: number, z: number): number {
    const u = x / STEP - this.x0;
    const v = z / STEP - this.z0;
    const i = Math.floor(u);
    const j = Math.floor(v);
    if (i < 0 || j < 0 || i + 1 >= this.width || j + 1 >= this.height) return REACH;
    const a = i + j * this.width;
    const b = a + this.width;
    const d = this.distance;
    return lerp(lerp(d[a]!, d[a + 1]!, u - i), lerp(d[b]!, d[b + 1]!, u - i), v - j);
  }

  known(p: V2): boolean {
    return this.distanceToTrail(p.x, p.z) <= KNOWN;
  }

  /** Live guidance and the player's own truck remain usable beyond the chart. */
  shows(b: Blip): boolean {
    return !b.category || b.category === 'missions' || b.kind === 'truck' || this.known(b);
  }

  /** At speed the radar can see 244m ahead. Keep a small mask underneath its GPS, rebuilt
   * only on new ground or when leaving the tile. The ordinary walking view fits inside it. */
  shadeRadar(ctx: CanvasRenderingContext2D, p: V2, radius: number, map: MapImage, scale: number): void {
    if (radius + this.distanceToTrail(p.x, p.z) < 160) return;
    const cell = 8, side = 80, half = cell * side / 2;
    if (!this.radar) {
      const image = document.createElement('canvas');
      image.width = image.height = side;
      this.radar = { image, mask: ctx.createImageData(side, side), x: 0, z: 0, visits: -1 };
    }
    const tile = this.radar;
    if (tile.visits !== this.size || Math.max(Math.abs(p.x - tile.x), Math.abs(p.z - tile.z)) + radius > half) {
      tile.visits = this.size;
      tile.x = Math.round(p.x / cell) * cell;
      tile.z = Math.round(p.z / cell) * cell;
      const d = tile.mask.data;
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
        const a = (j * side + i) * 4;
        const dist = this.distanceToTrail(tile.x - half + (i + 0.5) * cell, tile.z - half + (j + 0.5) * cell);
        d[a] = 17;
        d[a + 1] = 35;
        d[a + 2] = 47;
        d[a + 3] = 255 * smoothstep(160, KNOWN - cell * Math.SQRT2, dist);
      }
      tile.image.getContext('2d')!.putImageData(tile.mask, 0, 0);
    }
    ctx.drawImage(tile.image, (tile.x - half - map.minX) * scale, (tile.z - half - map.minZ) * scale, half * 2 * scale, half * 2 * scale);
  }
}

const charts = new WeakMap<ViewState, Exploration>();

export function exploration(sim: ViewState, me: PlayerView): Exploration {
  let chart = charts.get(sim);
  if (!chart) {
    const { plan } = sim.world.layout;
    const key = plan.name === 'lakefront' ? LAKEFRONT_CHART : `gta7.chart.v1.${plan.name}`;
    chart = new Exploration(sim.world, !highBenchmark && me.slot === undefined ? key : undefined);
    if (me.slot === undefined) chart.recall(sim, me);
    charts.set(sim, chart);
  }
  return chart;
}

// Use the same feather for the printed chart and the placement of whole words along its roads.
export function paperMist(chart: Exploration, k: number) {
  const { fbm } = skyNoise();
  const mask = SKY_NOISE_SIZE - 1;
  const grain = (x: number, z: number) => fbm[(Math.floor(x) & mask) + (Math.floor(z) & mask) * SKY_NOISE_SIZE]! - 128;
  const wave = (u: number, v: number) => {
    const x = Math.floor(u), z = Math.floor(v);
    return lerp(lerp(grain(x, z), grain(x + 1, z), u - x), lerp(grain(x, z + 1), grain(x + 1, z + 1), u - x), v - z);
  };
  // Allow for bilinear filtering when stretching a mask texel to three display pixels.
  const edge = KNOWN - Math.min(40, 4.25 / k);
  const opacity = (x: number, z: number): number => {
    const dist = chart.distanceToTrail(x, z);
    if (dist >= edge) return 1;
    if (dist < edge - 84) return 0;
    const swell = wave(x / 4 + z / 12, z / 4 - x / 12);
    const drift = clamp(swell * 0.55 + grain(x, z) * 0.13, -24, 24);
    return smoothstep(edge - 60 + drift, Math.min(edge, edge - 9 + drift * 0.6), dist);
  };
  return { grain, opacity, charted: (x: number, z: number) => opacity(x, z) < 0.34 };
}

/** Uncharted paper, printed once per sheet. The colour and grid have no access to world relief. */
export function paintMist(ctx: CanvasRenderingContext2D, chart: Exploration, cx: number, cz: number, k: number, w: number, h: number): void {
  const layer = document.createElement('canvas');
  layer.width = Math.ceil(w / 3);
  layer.height = Math.ceil(h / 3);
  const { width, height } = layer;
  const c = layer.getContext('2d')!;
  const img = c.createImageData(width, height);
  const d = img.data;
  const { opacity, grain } = paperMist(chart, k);
  for (let j = 0; j < height; j++) {
    const z = cz + ((j + 0.5) / height - 0.5) * h / k;
    for (let i = 0; i < width; i++) {
      const x = cx + ((i + 0.5) / width - 0.5) * w / k;
      const alpha = opacity(x, z);
      if (!alpha) continue;
      const p = (i + j * width) * 4;
      const tint = 70 * alpha * (1 - alpha) + grain(x * k, z * k) * 0.035;
      d[p] = 45 + tint;
      d[p + 1] = 79 + tint;
      d[p + 2] = 92 + tint;
      d[p + 3] = 255 * alpha;
    }
  }
  c.putImageData(img, 0, 0);
  // Faint survey lines give a point of reference while panning across blank paper.
  const step = [10, 20, 50, 100, 200, 500, 1000].find(n => n * k >= 90) ?? 2000;
  const pitch = step * k;
  const x0 = w / 2 - cx * k;
  const z0 = h / 2 - cz * k;
  c.scale(width / w, height / h);
  c.globalCompositeOperation = 'source-atop';
  c.strokeStyle = '#c2e8e921';
  c.beginPath();
  for (let x = x0 - Math.floor(x0 / pitch) * pitch; x < w; x += pitch) {
    c.moveTo(x, 0);
    c.lineTo(x, h);
  }
  for (let z = z0 - Math.floor(z0 / pitch) * pitch; z < h; z += pitch) {
    c.moveTo(0, z);
    c.lineTo(w, z);
  }
  c.stroke();
  ctx.drawImage(layer, 0, 0, w, h);
}

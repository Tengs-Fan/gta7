// The sky (render/sky.ts, drawn by Environment): its sun where the key light comes from and under the bloom's cap, its
// horizon the fog's colour, its moon's phase by the day, its clouds' slab by the weather and their drift with the wind,
// and one sky for one game time and weather on every client, whatever each client's own frame clock says.
// The stub header is copied from environment_glow.test.ts (vi.mock cannot be shared between files).

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Environment, skyPath, sunVisibility, SKY_STEPS } from '../../src/render/environment';
import { BLOOM_CEIL } from '../../src/render/renderer';
import { BLOOM_THRESHOLD } from '../../src/render/lightSprites';
import { SKY_SUN_HALO } from '../../src/render/sea';
import { CLOUD_DRIFT, CLOUD_TILE, HAZE_BAND, MOON_CYCLE, MOON_MAX_PHASE, SKY_SECONDS_PER_HOUR, SUN_DISC, cloudDeck, layerOffset, moonLit, moonPhaseAngle, skyHours, sunDiscPeak } from '../../src/render/sky';
import { clearWeather, type WeatherState } from '../../src/sim/weather';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => ({
    width: 300,
    height: 150,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    getContext: (kind: string) => (kind === '2d' ? ctx2d() : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeWebGLRenderer {
    readonly domElement: unknown;
    readonly info = { autoReset: true, reset: () => {}, render: { calls: 0, triangles: 0 }, programs: [] as unknown[], memory: { geometries: 0, textures: 0 } };
    readonly shadowMap = { enabled: false, type: 0 };
    readonly capabilities = { getMaxAnisotropy: () => 16 };
    readonly xr = { enabled: false };
    readonly coordinateSystem = actual.WebGLCoordinateSystem;
    autoClear = true;
    outputColorSpace = '';
    toneMapping = 0;
    toneMappingExposure = 1;
    constructor(params: { canvas?: unknown } = {}) {
      this.domElement = params.canvas ?? new EventTarget();
    }
    setPixelRatio(): void {}
    setSize(): void {}
    setRenderTarget(): void {}
    getRenderTarget(): unknown {
      return null;
    }
    compile(): void {}
    getActiveCubeFace(): number {
      return 0;
    }
    getActiveMipmapLevel(): number {
      return 0;
    }
    render(): void {}
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

function rig() {
  const renderer = new THREE.WebGLRenderer();
  const env = new Environment(new THREE.Scene(), renderer, { hdr: false });
  const cam = new THREE.PerspectiveCamera();
  const u = (env.sky.material as THREE.ShaderMaterial).uniforms;
  const fs = (env.sky.material as THREE.ShaderMaterial).fragmentShader;
  const at = (hours: number, opts: { day?: number; time?: number; x?: number; z?: number; weather?: Partial<WeatherState> } = {}) => {
    cam.position.set(opts.x ?? 0, 2, opts.z ?? 0);
    const w = { ...clearWeather(), wind: { x: 3, z: -2 }, ...opts.weather };
    env.update(hours, new THREE.Vector3(cam.position.x, 0, cam.position.z), cam, opts.time ?? 10, renderer, w, 0, opts.day ?? 1);
  };
  return { env, u, fs, at };
}

/** A uniform's value as plain numbers. */
function plain(v: unknown): unknown {
  if (typeof v === 'number') return v;
  if (v && typeof (v as { toArray?: unknown }).toArray === 'function') return (v as { toArray(): number[] }).toArray();
  return v;
}

describe('the sky', () => {
  it('draws the sun\'s disc where the key light comes from, while the sun is up', () => {
    const r = rig();
    let seen = 0;
    for (let h = 5.5; h <= 19.5; h += 0.25) {
      r.at(h);
      const sun = r.u.uSunDir!.value as THREE.Vector3;
      const disc = r.u.uSunDisc!.value as THREE.Color;
      expect(sun.equals(r.env.sunDir), `${h} h`).toBe(true);
      if (sun.y > 0.03 && !r.env.keyDir.equals(r.env.moonDir)) {
        // The key light comes from the disc's direction.
        expect(r.env.keyDir.distanceTo(sun), `${h} h`).toBeLessThan(1e-9);
        expect(disc.r, `${h} h`).toBeGreaterThan(0);
        seen++;
      }
      if (sunVisibility(sun.y) === 0) expect(disc.r + disc.g + disc.b, `${h} h`).toBe(0);
    }
    expect(seen).toBeGreaterThan(40);
    // Overcast, no disc.
    r.at(12, { weather: { cloud: 1 } });
    expect((r.u.uSunDisc!.value as THREE.Color).r).toBe(0);
  });

  it('keeps the sun under the bloom\'s cap, its glow under the bloom\'s threshold, and a low sun\'s disc out of the bloom', () => {
    const r = rig();
    for (let h = 5.5; h <= 19.5; h += 0.1) {
      r.at(h);
      const disc = r.u.uSunDisc!.value as THREE.Color;
      const colour = r.u.uSunColor!.value as THREE.Color;
      // The disc's centre plus the glow there (the dome's own halo, SKY_SUN_HALO, and the dusk's band).
      const peak = Math.max(disc.r, disc.g, disc.b) + Math.max(colour.r, colour.g, colour.b) * (SKY_SUN_HALO.tight.gain + SKY_SUN_HALO.wide.gain + 0.32);
      expect(peak, `${h.toFixed(1)} h`).toBeLessThan(BLOOM_CEIL);
      const glow = 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
      expect(glow * (SKY_SUN_HALO.tight.gain + SKY_SUN_HALO.wide.gain + 0.32), `${h.toFixed(1)} h`).toBeLessThan(BLOOM_THRESHOLD);
    }
    // On the horizon the disc is large, soft and under the threshold; high in the sky it blooms (a small glow round it).
    const sunDir = new THREE.Vector3();
    skyPath(18.95, sunDir, new THREE.Vector3());
    expect(sunDir.y).toBeLessThan(0.02);
    r.at(18.95);
    const low = r.u.uSunDisc!.value as THREE.Color;
    expect(0.2126 * low.r + 0.7152 * low.g + 0.0722 * low.b).toBeLessThan(BLOOM_THRESHOLD);
    expect(r.u.uSunSize!.value).toBeGreaterThan(SUN_DISC.radius * 1.5);
    expect(sunDiscPeak(1)).toBeGreaterThan(BLOOM_THRESHOLD);
    expect(sunDiscPeak(1)).toBeLessThan(BLOOM_CEIL);
  });

  it('meets the fog\'s colour at the horizon, at every hour and in every weather', () => {
    const r = rig();
    // The sky reads the fog's own colour object, so it is the fog's whatever sets it before the frame is drawn.
    expect(r.u.uFog!.value).toBe(r.env.fog.color);
    // The gradient blends to it at the horizon before any glow of light (the night's, the city's, the sun's) is added;
    // below the horizon it darkens from it; the far hills haze into it.
    const blend = 'col = mix(uFog, col, smoothstep(0.0, HAZE_BAND, hp));';
    expect(r.fs).toContain(blend);
    expect(r.fs).toContain('if (h < 0.0) col = mix(uFog, uFog * 0.55, clamp(-h * 4.0, 0.0, 1.0));');
    expect(r.fs.indexOf(blend)).toBeLessThan(r.fs.indexOf('col = max(col + uGlow * exp('));
    expect(r.fs.indexOf(blend)).toBeLessThan(r.fs.indexOf('col += uSunColor * ('));
    expect(r.fs).toContain('col = mix(col, mix(land, uFog, 0.74), far);');
    expect(HAZE_BAND).toBeLessThan(0.06);
    // By day nothing glows there, so the dome's horizon is the fog's colour exactly.
    for (const kind of [{}, { cloud: 0.45 }, { cloud: 1, rain: 1 }, { cloud: 1, rain: 1, storm: 1 }]) {
      r.at(12, { weather: kind });
      expect((r.u.uGlow!.value as THREE.Color).toArray()).toEqual([0, 0, 0]);
      expect((r.u.uCityGlow!.value as THREE.Color).toArray()).toEqual([0, 0, 0]);
    }
  });

  it('waxes and wanes the moon by the day: a cycle of 29.5 days, a waxing gibbous the first night, never quite new', () => {
    const first = moonPhaseAngle(skyHours(1, 21));
    expect(moonLit(first)).toBeGreaterThan(0.8);
    expect(moonLit(first)).toBeLessThan(1);
    let prev = first;
    let changed = 0;
    for (let day = 2; day <= 60; day++) {
      const a = moonPhaseAngle(skyHours(day, 21));
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(MOON_MAX_PHASE);
      // About 12 degrees a day, never a jump.
      expect(Math.abs(a - prev)).toBeLessThan((2 * Math.PI) / MOON_CYCLE + 1e-9);
      if (Math.abs(a - prev) > 0.1) changed++;
      prev = a;
    }
    expect(changed).toBeGreaterThan(45);
    expect(moonPhaseAngle(skyHours(1 + MOON_CYCLE, 21))).toBeCloseTo(first, 9);
    expect(moonLit(MOON_MAX_PHASE)).toBeGreaterThan(0.05);
    // The dome takes it from the game's day.
    const r = rig();
    r.at(22, { day: 1 });
    const a1 = r.u.uMoonPhase!.value as number;
    r.at(22, { day: 9 });
    expect(r.u.uMoonPhase!.value).not.toBeCloseTo(a1, 2);
    expect(r.u.uMoonPhase!.value).toBeCloseTo(moonPhaseAngle(skyHours(9, 22)), 12);
  });

  it('draws one sky for one game time and weather, whatever the client\'s own frame clock', () => {
    const a = rig();
    const b = rig();
    for (const [hours, day] of [[17, 1], [18.6, 3], [2, 12], [6.2, 40]] as const) {
      for (const weather of [{}, { cloud: 0.5 }, { cloud: 1, rain: 1, storm: 1 }]) {
        a.at(hours, { day, time: 3.5, weather, x: 120, z: -40 });
        b.at(hours, { day, time: 9876.25, weather, x: 120, z: -40 });
        for (const k of Object.keys(a.u)) {
          if (k === 'uSkyNoise' || k === 'uSkySlope') continue;
          expect(plain(b.u[k]!.value), `${k} at ${hours} h, day ${day}`).toEqual(plain(a.u[k]!.value));
        }
      }
    }
  });

  it('anchors the clouds to the world: two places see one cloud at one texel', () => {
    const r = rig();
    const wind = new THREE.Vector2();
    const read = (cx: number, cz: number, px: number, pz: number) => {
      r.at(15, { x: cx, z: cz });
      wind.copy(r.u.uWindDir!.value as THREE.Vector2);
      const off = r.u.uOffBase!.value as THREE.Vector2;
      // The shader's lookup for the world point (px, pz): the offset plus the point's place from the camera, in the wind's frame.
      const dx = px - cx;
      const dz = pz - cz;
      const u = off.x + (dx * wind.x + dz * wind.y) / CLOUD_TILE.base;
      const v = off.y + (-dx * wind.y + dz * wind.x) / CLOUD_TILE.base;
      return [u - Math.floor(u), v - Math.floor(v)];
    };
    const p = read(0, 0, 900, -1300);
    const q = read(2500, 800, 900, -1300);
    expect(q[0]).toBeCloseTo(p[0]!, 9);
    expect(q[1]).toBeCloseTo(p[1]!, 9);
  });

  it('drifts the clouds with the weather\'s wind, in game time', () => {
    const r = rig();
    const wind = { x: 4, z: 3 };
    r.at(15, { weather: { wind } });
    const dir = (r.u.uWindDir!.value as THREE.Vector2).clone();
    expect(dir.x).toBeCloseTo(0.8, 9);
    expect(dir.y).toBeCloseTo(0.6, 9);
    const o0 = (r.u.uOffBase!.value as THREE.Vector2).clone();
    // Six game minutes later the field has moved downwind by the drift: the camera's place in it has gone back.
    r.at(15.1, { weather: { wind } });
    const o1 = r.u.uOffBase!.value as THREE.Vector2;
    const moved = (CLOUD_DRIFT.base * 0.1 * SKY_SECONDS_PER_HOUR) / CLOUD_TILE.base;
    const du = o0.x - o1.x;
    expect(du - Math.round(du - moved)).toBeCloseTo(moved, 9);
    expect(o1.y).toBeCloseTo(o0.y, 9);
    // The offsets wrap within one tile however long the game.
    r.at(13, { day: 400, weather: { wind } });
    for (const k of ['uOffBase', 'uOffDetail', 'uOffFibre', 'uOffPatch', 'uOffScud']) {
      const o = r.u[k]!.value as THREE.Vector2;
      expect(o.x >= 0 && o.x < 1 && o.y >= 0 && o.y < 1, k).toBe(true);
    }
    // layerOffset is the camera's place in the layer's frame less the drift.
    const out = layerOffset(100, 50, new THREE.Vector2(1, 0), 30, 0, 1000, 1000, new THREE.Vector2());
    expect(out.x).toBeCloseTo(0.07, 12);
    expect(out.y).toBeCloseTo(0.05, 12);
  });

  it('lowers and flattens the deck with cloud and rain, and towers it in a storm', () => {
    const d = (c: number, r: number, s: number) => ({ ...cloudDeck(c, r, s, { base: 0, thick: 0, flat: 0 }) });
    const clear = d(0, 0, 0);
    const cloudy = d(0.45, 0, 0);
    const overcast = d(0.9, 0, 0);
    const rain = d(1, 1, 0);
    const storm = d(1, 1, 1);
    expect(clear.flat).toBe(0);
    expect(cloudy.base).toBeLessThan(clear.base);
    expect(overcast.base).toBeLessThan(cloudy.base);
    expect(overcast.flat).toBeGreaterThan(0.9);
    expect(rain.base).toBeLessThan(overcast.base);
    expect(storm.thick).toBeGreaterThan(5 * clear.thick);
    expect(storm.flat).toBeLessThan(rain.flat);
    const r = rig();
    r.at(12, { weather: { cloud: 1, rain: 1, storm: 1 } });
    expect(r.u.uStormCells!.value).toBe(1);
    expect(r.u.uScud!.value).toBeGreaterThan(0);
    expect(r.u.uRainShaft!.value).toBe(1);
    expect(r.u.uHighAmt!.value).toBe(0);
    r.at(12);
    expect(r.u.uHighAmt!.value).toBeGreaterThan(0);
    expect(r.u.uScud!.value).toBe(0);
    // Through any change of weather a pixel reads the cirrus or the scud, never both (the tiers' read budget).
    for (let k = 0; k <= 1.0001; k += 0.05) {
      for (const w of [{ cloud: k, rain: k }, { cloud: 0.9 + 0.1 * k, rain: k, storm: k }, { cloud: k, rain: k, storm: k }]) {
        r.at(15, { weather: w });
        expect((r.u.uHighAmt!.value as number) > 0 && (r.u.uScud!.value as number) > 0, JSON.stringify(w)).toBe(false);
      }
    }
    // The tiers' samples up the slab.
    expect(SKY_STEPS).toEqual({ high: 8, medium: 4, low: 1 });
  });

  it('keeps the night sky deep blue, never black, and the stars out of the day', () => {
    const r = rig();
    r.at(2);
    const floor = r.u.uNightFloor!.value as THREE.Color;
    expect(floor.b).toBeGreaterThan(floor.g);
    expect(floor.g).toBeGreaterThan(floor.r);
    expect(0.2126 * floor.r + 0.7152 * floor.g + 0.0722 * floor.b).toBeGreaterThan(0.005);
    expect(r.u.uStars!.value).toBeGreaterThan(0.5);
    r.at(12);
    expect((r.u.uNightFloor!.value as THREE.Color).toArray()).toEqual([0, 0, 0]);
    expect(r.u.uStars!.value).toBe(0);
  });
});

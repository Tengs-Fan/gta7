// The sky (render/sky.ts, drawn by Environment): its sun where the key light comes from and under the bloom's cap, its
// horizon the fog's colour, its moon's phase by the day, its clouds' slab by the weather and their drift with the wind,
// and one sky for one game time and weather on every client, whatever each client's own frame clock says.
// The stub header is copied from environment_glow.test.ts (vi.mock cannot be shared between files).

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Environment, skyPath, sunVisibility } from '../../src/render/environment';
import { BLOOM_CEIL } from '../../src/render/renderer';
import { BLOOM_THRESHOLD } from '../../src/render/lightSprites';
import { AirPass } from '../../src/render/air';
import { CameraController } from '../../src/render/camera';
import { HAZE_GLSL, HAZE_SKY, SEA_HAZE_BAND, SEA_HAZE_GLSL } from '../../src/render/haze';
import { WATER_Y } from '../../src/world/constants';
import { KESTREL_SCOPE } from '../../src/world/country/kestrelTrail';
import { SKY_SUN_HALO } from '../../src/render/sea';
import { CLOUD_MAP, cloudHold } from '../../src/render/cloudMap';
import { BOLTS, CLOUD_DRIFT, CLOUD_HEADING, CLOUD_TILE, HAZE_BAND, MOON_CYCLE, MOON_MAX_PHASE, SKY_SECONDS_PER_HOUR, SUN_DISC, boltChannels, cloudDeck, layerOffset, moonLit, moonPhaseAngle, skyHours, sunDiscPeak } from '../../src/render/sky';
import { clearWeather, type WeatherState } from '../../src/sim/weather';
import { glslang, shaderErrors } from '../support/glsl';
import { world } from './helpers';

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
  const at = (hours: number, opts: { day?: number; time?: number; x?: number; z?: number; flash?: number; weather?: Partial<WeatherState> } = {}) => {
    cam.position.set(opts.x ?? 0, 2, opts.z ?? 0);
    const w = { ...clearWeather(), wind: { x: 3, z: -2 }, ...opts.weather };
    env.update(hours, new THREE.Vector3(cam.position.x, 0, cam.position.z), cam, opts.time ?? 10, renderer, w, opts.flash ?? 0, opts.day ?? 1);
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
    // below the horizon it follows the same day-to-night darkening as the sea. The far hills haze into it.
    // (By bearing at dusk and dawn, which is the haze of all that takes the fog: gta7Air.)
    expect(r.fs).toContain('vec3 air = gta7Air(uFog, vec3(d.x, 0.0, d.z));');
    const blend = 'col = mix(fog, col, smoothstep(0.0, HAZE_BAND, hp));';
    expect(r.fs).toContain(blend);
    const fog = THREE.ShaderChunk.fog_pars_fragment;
    expect(r.u.gta7Haze!.value).toBe(HAZE_SKY);
    expect(r.fs).toContain(HAZE_GLSL);
    expect(fog).toContain(HAZE_GLSL);
    expect(fog).toContain('return gta7LowerHaze( gta7Air( fogColor, d ), d.y );');
    expect(r.fs).toContain('vec3 fog = gta7LowerHaze(air, h);');
    expect(r.fs.indexOf(blend)).toBeLessThan(r.fs.indexOf('col = max(col + uGlow * exp('));
    expect(r.fs.indexOf(blend)).toBeLessThan(r.fs.indexOf('col += uSunColor * ('));
    expect(r.fs).toContain('col = mix(col, mix(land, air, mix(0.74, 0.45, day)), far);');
    expect(HAZE_BAND).toBeLessThan(0.06);
    // By day nothing glows there, so the dome's horizon is the fog's colour exactly.
    for (const kind of [{}, { cloud: 0.45 }, { cloud: 1, rain: 1 }, { cloud: 1, rain: 1, storm: 1 }]) {
      r.at(12, { weather: kind });
      expect((r.u.uGlow!.value as THREE.Color).toArray()).toEqual([0, 0, 0]);
      expect((r.u.uCityGlow!.value as THREE.Color).toArray()).toEqual([0, 0, 0]);
    }
  });

  it('reaches fully fogged sea before the far clip, from the telescope out to the sides of the flight camera', () => {
    const { env, fs } = rig();
    const camera = new CameraController(16 / 9).camera;
    const pass = new AirPass(camera, null, {
      uHeadA: { value: new Float32Array() }, uHeadB: { value: new Float32Array() }, uHeadCount: { value: 0 },
    });
    const { march } = pass as unknown as { march: THREE.ShaderMaterial };
    if (glslang) {
      expect(shaderErrors(env.sky.material as THREE.Material)).toBe('');
      expect(shaderErrors(march)).toBe('');
      expect(shaderErrors(env.water.material as THREE.Material)).toBe('');
    }
    pass.dispose();
    // Glare and rain reach the same colour as the sea. High also matches the length and transmission of the air above it.
    expect(fs).toContain(SEA_HAZE_GLSL);
    expect(march.fragmentShader).toContain(SEA_HAZE_GLSL);
    const sea = fs.indexOf('col = mix(col, fog, gta7SeaHaze(h, uCamY))');
    expect(sea).toBeGreaterThan(fs.indexOf('float veil = uRainShaft'));
    expect(sea).toBeGreaterThan(fs.indexOf('* uFlash *'));
    expect(march.fragmentShader).toContain('depth >= 1.0 ? 1.0 - gta7SeaHaze(');
    const { min, max, metres } = SEA_HAZE_BAND;
    for (const elevation of [35, 67, KESTREL_SCOPE.pivot.y]) {
      const height = elevation - WATER_Y;
      const width = THREE.MathUtils.clamp(height / metres, min, max);
      for (const fov of [4, 8, 28, camera.fov]) {
        const halfWidth = camera.far * Math.tan(fov * Math.PI / 360) * camera.aspect;
        const edge = height / Math.hypot(camera.far, halfWidth, height);
        expect(edge).toBeGreaterThanOrEqual(width);
      }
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
          if (k === 'uSkyNoise' || k === 'uCloudA' || k === 'uCloudB') continue;
          expect(k === 'uBolt' ? 0 : plain(b.u[k]!.value), `${k} at ${hours} h, day ${day}`).toEqual(k === 'uBolt' ? 0 : plain(a.u[k]!.value));
        }
        // The clouds' maps are drawn from the same scene too.
        expect(b.env.clouds!.drawnFrom).toEqual(a.env.clouds!.drawnFrom);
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

  it('drifts the clouds on a course of their own, in game time, whatever the street\'s wind does', () => {
    const r = rig();
    r.at(15, { weather: { wind: { x: 4, z: 3 } } });
    const dir = (r.u.uWindDir!.value as THREE.Vector2).clone();
    expect(dir.x).toBeCloseTo(Math.sin(CLOUD_HEADING), 9);
    const o0 = (r.u.uOffBase!.value as THREE.Vector2).clone();
    // Six game minutes later, the wind having swung round, the field has moved downwind by the drift and has not turned.
    r.at(15.1, { weather: { wind: { x: -5, z: 1 } } });
    expect((r.u.uWindDir!.value as THREE.Vector2).toArray()).toEqual(dir.toArray());
    const o1 = r.u.uOffBase!.value as THREE.Vector2;
    const moved = (CLOUD_DRIFT.base * 0.1 * SKY_SECONDS_PER_HOUR) / CLOUD_TILE.base;
    const du = o0.x - o1.x;
    expect(du - Math.round(du - moved)).toBeCloseTo(moved, 9);
    expect(o1.y).toBeCloseTo(o0.y, 9);
    // The offsets wrap within one tile however long the game.
    r.at(13, { day: 400 });
    for (const k of ['uOffBase', 'uOffDetail', 'uOffFibre', 'uOffPatch', 'uOffScud']) {
      const o = r.u[k]!.value as THREE.Vector2;
      expect(o.x >= 0 && o.x < 1 && o.y >= 0 && o.y < 1, k).toBe(true);
    }
    // layerOffset is the camera's place in the layer's frame less the drift.
    const out = layerOffset(100, 50, new THREE.Vector2(1, 0), 30, 0, 1000, 1000, new THREE.Vector2());
    expect(out.x).toBeCloseTo(0.07, 12);
    expect(out.y).toBeCloseTo(0.05, 12);
  });

  it('lowers and flattens the deck with cloud and rain, and most in a storm', () => {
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
    expect(storm.base).toBeLessThan(rain.base);
    expect(storm.thick).toBeGreaterThan(rain.thick);
    // Never down among the towers: the city's tallest roof is under 300 m.
    expect(storm.base).toBeGreaterThan(500);
    const r = rig();
    r.at(12, { weather: { cloud: 1, rain: 1, storm: 1 } });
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

  it('keeps the northern lights continuous at midnight, hidden by cloud and in sync with the water', () => {
    const r = rig();
    r.env.setShore(world());
    expect(r.u.uAurora).toBe(r.env.sea.uAurora);
    const light = r.env.sea.uAurora.value;
    r.at(23);
    const city = light.x;
    r.at(23, { x: -3540, z: -950 });
    expect(light.x).toBeGreaterThan(city * 2);
    const clear = light.x;
    expect(clear).toBeCloseTo(1);
    r.at(23, { x: -3540, z: -950, time: 1700 });
    expect(light.x).toBe(clear);
    r.at(23, { weather: { cloud: 0.9 } });
    expect(light.x).toBe(0);
    r.at(23.99999);
    const last = light.clone();
    r.at(0, { day: 2 });
    expect(last.x).toBe(light.x);
    expect(light.y - last.y).toBeCloseTo(0.0006, 5);
    for (const hour of [3, 6, 12, 20.5, 23]) {
      r.at(hour, { day: 2 });
      expect(light.x).toBe(0);
    }
    r.at(23, { day: 4 });
    expect(light.x).toBeGreaterThan(0);
    expect(light.x).toBeLessThan(city);
  });

  it('draws no NaN: no negative number to a power opposite the sun, no infinite haze at the horizon', () => {
    // Opposite the sun dot(hz, sun) comes out a rounding error under -1, and pow of the negative remainder is NaN, which
    // the bloom spreads over a rectangle of the frame.
    const fs = rig().fs;
    expect(fs).toContain('float warm = clamp(0.5 + 0.5 * toSun, 0.0, 1.0);');
    // Nor does a layer's haze run off to infinity under the horizon (a black line along it in the rain): each layer
    // leaves before its distance is taken, and none is hazed outside its own function.
    const main = fs.slice(fs.indexOf('void main()'));
    expect(main).not.toContain('CLOUD_HAZE');
    for (const layer of ['vec3 layClouds(', 'vec3 scud(']) {
      const body = fs.slice(fs.indexOf(layer));
      expect(body.indexOf('if (d.y <= 0.012) return sky;')).toBeGreaterThan(0);
      expect(body.indexOf('if (d.y <= 0.012) return sky;')).toBeLessThan(body.indexOf('/ d.y'));
    }
  });
});

describe('the clouds\' maps', () => {
  const HOUR = 1 / SKY_SECONDS_PER_HOUR; // a real second at the default clock

  it('draws a whole sky at once at the start and after a jump, else a tile a frame, and fades each new map in', () => {
    const r = rig();
    const c = r.env.clouds!;
    const u = c.uniforms;
    r.env.setQuality('medium');
    r.at(15);
    expect(c.redraws).toBe(1);
    expect(u.uCloudA.value).toBe(u.uCloudB.value);
    expect(u.uCloudFade.value).toBe(0);
    const tiles = CLOUD_MAP.medium.cols * CLOUD_MAP.medium.rows;
    let T = 15;
    let b = u.uCloudB.value;
    let turns = 0;
    let fade = 0;
    for (let i = 0; i < tiles * 3; i++) {
      T += HOUR / 60;
      r.at(T, { x: i * 0.8 });
      if (u.uCloudB.value !== b) {
        // The map that had faded in whole is now the older of the two, so nothing changes in the frame maps change hands.
        expect(u.uCloudA.value).toBe(b);
        expect(u.uCloudFade.value).toBe(0);
        expect(fade).toBeGreaterThan(0.98);
        b = u.uCloudB.value;
        turns++;
      }
      fade = u.uCloudFade.value;
    }
    expect(turns).toBe(3);
    expect(c.redraws).toBe(1);
    // A clock set, a weather imposed at once and a trip across the county each redraw; so do a tier and a lost context.
    r.at(20);
    expect(c.redraws).toBe(2);
    r.at(20, { weather: { cloud: 1, rain: 1, storm: 1 } });
    expect(c.redraws).toBe(3);
    r.at(20, { weather: { cloud: 1, rain: 1, storm: 1 }, x: -1500 });
    expect(c.redraws).toBe(4);
    r.env.setQuality('low');
    r.at(20, { weather: { cloud: 1, rain: 1, storm: 1 }, x: -1500 });
    expect(c.redraws).toBe(5);
    c.invalidate();
    r.at(20, { weather: { cloud: 1, rain: 1, storm: 1 }, x: -1500 });
    expect(c.redraws).toBe(6);
  });

  it('does not redraw the whole sky for a weather coming on in six seconds, or for the sun handing over to the moon', () => {
    const r = rig();
    const c = r.env.clouds!;
    r.at(14);
    for (let i = 0; i <= 6 * 20; i++) {
      const k = i / (6 * 20);
      r.at(14 + (i / 20) * HOUR, { weather: { cloud: k, rain: k, storm: k } });
    }
    expect(c.redraws).toBe(1);
    r.at(18.5);
    const n = c.redraws;
    for (let h = 18.5; h < 21; h += HOUR / 30) r.at(h);
    expect(c.redraws).toBe(n);
  });

  it('holds a cloud still against the world while the camera and the wind move under a map', () => {
    const r = rig();
    r.at(15);
    const hold = cloudHold(cloudDeck(0, 0, 0, { base: 0, thick: 0, flat: 0 }));
    // A cloud at (1800, -900) when the map was drawn; 1.5 s on it has drifted, and the camera has driven 60 m.
    const s = 1.5;
    const cx = 1800 + CLOUD_DRIFT.base * s * Math.sin(CLOUD_HEADING);
    const cz = -900 + CLOUD_DRIFT.base * s * Math.cos(CLOUD_HEADING);
    r.at(15 + s * HOUR, { x: 60 });
    const off = r.env.clouds!.uniforms.uCloudOffB.value;
    // The dome's read (CLOUD_MAP_READ) along the direction the cloud is seen in now is the direction it was drawn in.
    const camY = r.u.uCamY!.value as number;
    const d = new THREE.Vector3(cx - 60, hold - camY, cz).normalize();
    const k = (hold - camY) / d.y;
    const p = new THREE.Vector3(d.x * k + off.x, hold - off.y, d.z * k + off.z).normalize();
    const then = new THREE.Vector3(1800, hold - camY, -900).normalize();
    expect(p.distanceTo(then)).toBeLessThan(1e-6);
  });
});

describe('lightning', () => {
  it('stands where the strike is, is the same for every client there, and drops a channel into the strip of sky at the end of the street looked down', () => {
    const four = () => Array.from({ length: BOLTS }, () => new THREE.Vector4());
    for (let i = 0; i < 40; i++) {
      const a = i * 0.7;
      const x = 100 + Math.sin(a) * 900;
      const z = -50 + Math.cos(a) * 900;
      const c = four();
      const facing = i * 1.3;
      boltChannels(x, z, 100, -50, facing, c);
      expect(c[0]!.x).toBeCloseTo(Math.sin(a), 6);
      expect(c[0]!.y).toBeCloseTo(Math.cos(a), 6);
      expect(c[0]!.z).toBeCloseTo(900, 6);
      const again = four();
      boltChannels(x, z, 100, -50, facing + 2, again);
      expect(again[0]).toEqual(c[0]);
      // Downtown's towers leave some ten degrees of sky open along a street.
      expect(c[1]!.x * Math.sin(facing) + c[1]!.y * Math.cos(facing)).toBeGreaterThan(Math.cos((5 * Math.PI) / 180));
      expect(c[2]!.x * Math.sin(facing) + c[2]!.y * Math.cos(facing)).toBeLessThan(0);
    }
  });

  it('glows only while a flash does', () => {
    const r = rig();
    const weather = { cloud: 1, rain: 1, storm: 1 };
    r.at(15, { weather });
    r.env.strike(300, 600, new THREE.PerspectiveCamera());
    expect(r.u.uBoltGlow!.value).toBe(0);
    r.at(15, { weather, time: 10, flash: 1 });
    expect(r.u.uBoltGlow!.value).toBe(1);
    // In the dip between the two strokes the channel still glows; after the flash, or with flashes off, nothing does.
    r.at(15, { weather, time: 10.08, flash: 0.2 });
    expect(r.u.uBoltGlow!.value).toBeGreaterThan(0.5);
    r.at(15, { weather, time: 10.6, flash: 0 });
    expect(r.u.uBoltGlow!.value).toBe(0);
  });
});

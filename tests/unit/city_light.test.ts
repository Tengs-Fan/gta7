import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CanyonFrame, CANYON_CELLS, CANYON_LEVELS, CANYON_MIN, CANYON_SIZE, CanyonLight, cityHeights, levelHeight, nightVolume, openness, sunlit, type NightSource } from '../../src/render/canyonLight';
import { eyeGain, shadeGain, shopsLit, skyPath, skyShare, sunLight } from '../../src/render/environment';
import { garageLights } from '../../src/render/garageLights';
import { nightSources } from '../../src/render/streetLighting';
import { world } from './helpers';

const lum = (c: THREE.Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

describe('the balance of sun and sky', () => {
  it('has the sun lower, weaker and redder late in the day, and well above the sky\'s light', () => {
    const noon = sunLight(0.93, new THREE.Color());
    const five = sunLight(0.343, new THREE.Color());
    expect(lum(five)).toBeLessThan(lum(noon));
    expect(five.r / five.b).toBeGreaterThan((noon.r / noon.b) * 1.4);
    // Open shade is lit by the sky alone: about three stops under the low sun, less under the high one.
    expect(lum(noon) / skyShare(0.93)).toBeGreaterThan(2);
    expect(lum(noon) / skyShare(0.93, 0)).toBeGreaterThan(4);
    expect(lum(five) / skyShare(0.343)).toBeGreaterThan(3);
  });

  it('keeps the shade readable late in the day: a clear sky gives half its noon light at 17:00 and a quarter at 18:00, and never less than a closed one', () => {
    const share = (hours: number): number => {
      const sun = new THREE.Vector3();
      skyPath(hours, sun, new THREE.Vector3());
      return skyShare(sun.y) / skyShare(0.906);
    };
    expect(share(17)).toBeGreaterThan(0.45);
    expect(share(17.7)).toBeGreaterThan(0.3);
    expect(share(18)).toBeGreaterThan(0.25);
    for (let h = 13; h < 19; h += 0.25) expect(share(h)).toBeGreaterThanOrEqual(share(h + 0.25));
    for (let y = 0; y <= 1; y += 0.1) expect(skyShare(y)).toBeGreaterThanOrEqual(skyShare(y, 0));
  });

  it('stands low in the west and a little north of it at 17:00, so it reaches the fronts that face north', () => {
    const sun = new THREE.Vector3();
    skyPath(17, sun, new THREE.Vector3());
    expect(sun.x).toBeLessThan(-0.8);
    expect(sun.z).toBeLessThan(0);
    const elev = THREE.MathUtils.radToDeg(Math.asin(sun.y));
    expect(elev).toBeGreaterThan(12);
    expect(elev).toBeLessThan(28);
    skyPath(12, sun, new THREE.Vector3());
    expect(sun.y).toBeGreaterThan(0.85);
  });

  it('opens the eye between towers by a stop at the most, and not at all in the open', () => {
    expect(eyeGain(1)).toBe(1);
    expect(eyeGain(0)).toBe(2);
    for (let o = 0; o < 1; o += 0.05) expect(eyeGain(o)).toBeGreaterThanOrEqual(eyeGain(o + 0.05));
    expect(shadeGain(1)).toBe(1);
    expect(shadeGain(0)).toBeGreaterThan(2);
  });
});

describe('the city\'s baked light', () => {
  const layout = world().layout;
  const heights = cityHeights(layout);

  it('sees the whole sky over the towers and little of it at the foot of the tallest one', () => {
    const tall = [...layout.buildings].sort((a, b) => b.height - a.height)[0]!;
    const x = (tall.rect.minX + tall.rect.maxX) / 2;
    const foot = openness(heights, x, 1.7, tall.rect.maxZ + 3);
    expect(foot).toBeLessThan(0.8);
    expect(openness(heights, x, 400, tall.rect.maxZ + 3)).toBe(1);
  });

  const cell = (x: number, z: number, level: number): number => {
    const i = Math.floor(((x - CANYON_MIN) / CANYON_SIZE) * CANYON_CELLS);
    const j = Math.floor(((z - CANYON_MIN) / CANYON_SIZE) * CANYON_CELLS);
    return (level * CANYON_CELLS * CANYON_CELLS + j * CANYON_CELLS + i) * 4;
  };

  it('has a lamp\'s light fall off with distance and stop at a wall', () => {
    const flat = new Float32Array(heights.length);
    const lamp: NightSource = { x: 2, y: 6, z: 2, dx: 0, dy: -1, dz: 0, r: 30, g: 25, b: 18 };
    const open = nightVolume(flat, [lamp]).rgb;
    const at = (d: number) => open[cell(2 + d, 2, 1)]!;
    expect(levelHeight(1)).toBeLessThan(3);
    expect(at(0)).toBeGreaterThan(at(8));
    expect(at(8)).toBeGreaterThan(at(16));
    expect(at(16)).toBeGreaterThan(0);
    expect(at(80)).toBe(0);
    // A wall 20 m high between the lamp and the point.
    const walled = flat.slice();
    const map = Math.sqrt(flat.length / 4);
    const wall = Math.floor(((8 - CANYON_MIN) * map) / CANYON_SIZE);
    for (let j = 0; j < map; j++) for (const i of [wall - 1, wall, wall + 1]) walled[(j * map + i) * 4] = 20;
    expect(nightVolume(walled, [lamp]).rgb[cell(18, 2, 1)]).toBe(0);
  });

  it('meters the sun on the ground the camera looks at, not on the ground behind it', () => {
    const map = Math.sqrt(heights.length / 4);
    const walled = new Float32Array(heights.length);
    // A wall 40 m high along x = 10..40, and a sun 45 degrees up in the east: its shade lies west of it, over x = -30..10.
    for (let j = 0; j < map; j++) for (let i = 10; i < 40; i++) walled[(j * map + i - CANYON_MIN) * 4] = 40;
    const sun = new THREE.Vector3(1, 1, 0).normalize();
    const east = new THREE.Vector3(1, 0, 0);
    const west = new THREE.Vector3(-1, 0, 0);
    expect(sunlit(walled, 0, 0, east, sun)).toBe(0);
    expect(sunlit(walled, -28, 0, east, sun)).toBeLessThan(0.3);
    expect(sunlit(walled, -28, 0, west, sun)).toBeGreaterThan(0.7);
    expect(sunlit(new Float32Array(heights.length), 0, 0, east, sun)).toBe(1);
  });

  it('carries a shop front\'s light up to the front itself, in the cells whose middle is in the building', () => {
    const map = Math.sqrt(heights.length / 4);
    const walled = new Float32Array(heights.length);
    for (let j = 0; j < map; j++) for (let i = 1; i < 30; i++) walled[(j * map + i - CANYON_MIN) * 4] = 20;
    const shop: NightSource = { x: 0.6, y: 1.7, z: 2, dx: -1, dy: 0, dz: 0, r: 20, g: 16, b: 11, shop: true };
    const rgb = nightVolume(walled, [shop]).rgb;
    expect(rgb[cell(2, 2, 1)]).toBeGreaterThan(0);
    expect(rgb[cell(18, 2, 1)]).toBe(0);
  });

  it('bakes a jump of the sun in one frame on High alone: elsewhere it is one strip a frame (and one level of the light put together), dusk and dawn included', () => {
    let draws = 0;
    const renderer = { autoClear: true, getRenderTarget: () => null, setRenderTarget: () => {}, render: () => { draws++; } } as unknown as THREE.WebGLRenderer;
    const canyon = new CanyonLight(renderer, layout, []);
    const light = new CanyonFrame();
    light.sun.set(3, 3, 3);
    const frame = (sun: THREE.Vector3): number => { draws = 0; canyon.update(sun, false, light); return draws; };
    const evening = new THREE.Vector3(-1, 0.1, 0).normalize();
    const moon = new THREE.Vector3(1, 0.4, 0).normalize();
    canyon.setQuality('medium');
    // The first bake, under the loading screen, is whole.
    expect(frame(evening)).toBeGreaterThan(30);
    expect(canyon.bakes).toBe(1);
    for (let i = 0; i < 400 && canyon.bakes < 2; i++) expect(frame(moon)).toBeLessThanOrEqual(3);
    expect(canyon.bakes).toBe(2);
    // With nothing to bake there is the level alone; when the light jumps (lightning aside, the weather or the clock set) all sixteen.
    expect(frame(moon)).toBe(2);
    light.sun.set(1, 1, 1);
    expect(frame(moon)).toBe(32);
    expect(frame(moon)).toBe(2);
    canyon.setQuality('high');
    expect(frame(evening)).toBeGreaterThan(30);
    expect(canyon.bakes).toBe(3);
  });

  it('lights the night from every street lamp and from shop fronts', () => {
    const lamps = layout.props.filter((p) => p.kind === 'lamp').length;
    const sources = nightSources(world());
    expect(lamps).toBeGreaterThan(100);
    expect(sources.length).toBeGreaterThan(lamps);
    for (const p of world().parkLamps) expect(sources.some((s) => s.x === p.x && s.z === p.z)).toBe(true);
    // The work lights in the two garages are cool. Street lamps and shop windows still glow warm.
    const work = garageLights(world());
    for (const s of sources) {
      if (work.some((p) => p.x === s.x && p.z === s.z && p.y === s.y)) expect(s.b).toBeGreaterThan(s.r);
      else expect(s.r).toBeGreaterThan(s.b);
    }
  });

  it('knows which light is the shops\', and puts most of it out by the small hours', () => {
    const flat = new Float32Array(heights.length);
    const at = { x: 2, y: 2, z: 2, dx: 0, dy: 0, dz: 0, r: 9, g: 7, b: 5 };
    expect(nightVolume(flat, [at]).rgb[cell(2, 2, 1) + 3]).toBe(0);
    expect(nightVolume(flat, [{ ...at, shop: true }]).rgb[cell(2, 2, 1) + 3]).toBeCloseTo(1, 5);
    expect(nightVolume(flat, [at, { ...at, shop: true }]).rgb[cell(2, 2, 1) + 3]).toBeCloseTo(0.5, 5);
    expect(shopsLit(20)).toBe(1);
    expect(shopsLit(3.5)).toBeCloseTo(0.2, 6);
    expect(Math.abs(shopsLit(23.999) - shopsLit(0.001))).toBeLessThan(1e-3);
    expect(shopsLit(10)).toBe(1);
  });

  it('spans the height of the towers, finest near the ground', () => {
    expect(levelHeight(CANYON_LEVELS - 1)).toBeGreaterThan(120);
    expect(levelHeight(1) - levelHeight(0)).toBeLessThan(levelHeight(CANYON_LEVELS - 1) - levelHeight(CANYON_LEVELS - 2));
  });
});

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CountryView } from '../../src/render/country';
import { buildSteamClock } from '../../src/render/country/steamClock';
import { WetGround } from '../../src/render/wetGround';
import { CURB_H } from '../../src/world/constants';
import { INLET_LAMPS, STEAM_CLOCK } from '../../src/world/country/steamClock';
import { installCanvasStubs } from '../support/canvasStub';
import { world } from './helpers';

installCanvasStubs();
const { x, z, dial, whistle } = STEAM_CLOCK;

function corner() {
  const moving = new THREE.Group();
  const nightU = { hour: { value: 0 }, time: { value: 0 }, night: { value: 0 } };
  let update!: (x: number, z: number, reach: number) => void;
  const city = {
    wet: new WetGround(), kitTextures: [], materials: { facadeWalls: [] }, nightU,
    detailed(it: { update: typeof update }) { update = it.update; },
  };
  buildSteamClock({ moving, city } as unknown as CountryView);
  const find = (name: string) => moving.getObjectByName('saltworks-' + name) as THREE.Mesh;
  function set(hour: number, time = 0) {
    nightU.hour.value = hour;
    nightU.time.value = time;
    update(x + 4, z, 100);
  }
  return { find, set, update };
}

describe('Saltworks Steam Clock', () => {
  it('stands solid on the raised pavement and keeps both through walks and road lanes open', () => {
    const w = world();
    for (const p of [STEAM_CLOCK, ...INLET_LAMPS]) {
      expect(w.groundHeight(p.x, p.z)).toBe(CURB_H);
      expect(w.isFree(p.x, p.z, 0.1)).toBe(false);
    }
    for (let u = -3558; u <= -3515.5; u += 0.5) {
      expect(w.isFree(u, 23.5, 0.45)).toBe(true);
      expect(w.isFree(u, 18.5, 1)).toBe(true);
    }
    for (let v = 23.5; v <= 54; v += 0.5) {
      expect(w.isFree(-3515.5, v, 0.45)).toBe(true);
      expect(w.isFree(-3510.5, v, 1)).toBe(true);
    }
  });

  it('gives the lamp globes unit normals even where the lower rings close to a point', () => {
    const n = corner().find('iron').geometry.getAttribute('normal');
    let error = 0;
    for (let i = 0; i < n.count; i++) {
      error = Math.max(error, Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1));
    }
    expect(error).toBeLessThan(1e-6);
  });

  it('reads the game clock clockwise on all four faces, including the hour hand between ticks', () => {
    const { find, set } = corner();
    const p = find('movement').geometry.getAttribute('position');
    for (const hour of [0, 12, 15.25, 22.5, 23.99]) {
      set(hour);
      for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
        const tips: [number, number][] = [];
        for (let i = 0; i < p.count; i++) {
          if (nx * p.getX(i) + nz * p.getZ(i) < 0.72) continue;
          const u = nz * p.getX(i) - nx * p.getZ(i), v = p.getY(i) - dial;
          if (Math.hypot(u, v) > 0.276) tips.push([u, v]);
        }
        tips.sort(([a, b], [c, d]) => Math.hypot(a, b) - Math.hypot(c, d));
        const angles = [hour / 12, hour];
        for (const [i, turns] of angles.entries()) {
          const [a, b] = tips[i === 0 ? 0 : tips.length - 1]!;
          expect(a / Math.hypot(a, b)).toBeCloseTo(Math.sin(turns * 2 * Math.PI), 4);
          expect(b / Math.hypot(a, b)).toBeCloseTo(Math.cos(turns * 2 * Math.PI), 4);
        }
      }
    }
  });

  it('vents a tall plume every quarter, then settles to wisps and stops updating out of range', () => {
    const { find, set, update } = corner();
    const p = find('steam').geometry.getAttribute('position') as THREE.BufferAttribute;
    const height = (hour: number) => {
      set(hour, 5.67);
      let top = 0;
      for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
      return top - whistle;
    };
    for (const hour of [0, 7, 12.25, 19.5, 23.75]) {
      expect(height(hour + 1.6 / 60)).toBeGreaterThan(2.5);
      expect(height(hour + 5 / 60)).toBeLessThan(1.7);
    }
    const version = p.version;
    update(0, 0, 100);
    expect(find('steam').parent!.visible).toBe(false);
    expect(p.version).toBe(version);
  });
});

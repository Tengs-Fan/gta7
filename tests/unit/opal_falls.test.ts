import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CountryView } from '../../src/render/country';
import { buildOpalFalls } from '../../src/render/country/opalFalls';
import { OPAL_RAPIDS } from '../../src/render/country/opalRock';
import { seaUniforms, waveUniformsOf } from '../../src/render/sea';
import { WATER_Y } from '../../src/world/constants';
import { crownGround } from '../../src/world/country/crown';
import { OPAL_FALLS as lip, streamX, streamY } from '../../src/world/country/opalFalls';

const sea = seaUniforms();
const nightU = { time: { value: 0 }, night: { value: 0 }, rain: { value: 0 } };
const noise = { value: new THREE.Texture() };
const layers = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial }>();
buildOpalFalls({
  city: { nightU, wet: { uniforms: { uPuddleTex: noise } } },
  add(geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, opts: { name: string }) {
    layers.set(opts.name, { geo, mat });
  },
} as unknown as CountryView, sea);

const sheet = layers.get('opal-falls')!.geo;
const p = sheet.getAttribute('position'), flow = sheet.getAttribute('aFlow'), surface = sheet.getAttribute('aSurface');

describe('the Opal melt stream and falls', () => {
  it('runs from under the ice to the lip in one continuous strip with whitewater around each real stone', () => {
    const boils = OPAL_RAPIDS.map(() => 0);
    let last = -Infinity, start = Infinity;
    for (let i = 0; i < p.count; i++) {
      if (flow.getY(i) > 0 || surface.getY(i) !== 0) continue;
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      for (const [k, stone] of OPAL_RAPIDS.entries()) {
        const dx = x - streamX(stone.z) - stone.dx;
        if (Math.hypot(dx, z - stone.z) < 1.4 * stone.r) boils[k] = Math.max(boils[k], surface.getX(i));
      }
      if (flow.getX(i) !== 0) continue;
      if (last !== -Infinity) expect(z - last).toBeGreaterThan(0);
      last = z;
      start = Math.min(start, z);
      expect(x).toBeCloseTo(streamX(z), 3);
      if (z >= lip.sourceZ) {
        expect(y).toBeGreaterThanOrEqual(streamY(z) - 0.001);
        expect(y).toBeGreaterThan(crownGround(x, z));
      }
    }
    expect(start).toBeLessThan(lip.sourceZ);
    expect(last).toBe(lip.z);
    expect(Math.min(...boils)).toBeGreaterThan(0.85);
  });

  it('accelerates from the lip over the cliff and breaks up across deep water on both sides of the impact point', () => {
    const slope = (streamY(lip.z - 0.1) - lip.y) / 0.1;
    let minClearance = Infinity, minDepth = Infinity, short = Infinity, far = -Infinity;
    let previousSpeed = 0, previousTime = 0, previousY: number = lip.y;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = flow.getY(i);
      if (t <= 0 || y < WATER_Y - 0.001) continue;
      const clearance = y - crownGround(x, z);
      minClearance = Math.min(minClearance, clearance);
      if (Math.abs(y - WATER_Y) < 0.001) {
        minDepth = Math.min(minDepth, clearance);
        short = Math.min(short, z);
        far = Math.max(far, z);
      }
      if (flow.getX(i) !== 0 || surface.getY(i) !== 0) continue;
      const speed = (previousY - y) / (t - previousTime);
      expect(speed).toBeGreaterThan(previousSpeed);
      expect(y).toBeCloseTo(lip.y - slope * (z - lip.z) - 4.905 * t * t, 1);
      if (Math.abs(y - WATER_Y) < 0.001) expect(z).toBeCloseTo(lip.impactZ);
      previousTime = t;
      previousSpeed = speed;
      previousY = y;
    }
    expect(previousY).toBeCloseTo(WATER_Y);
    expect(previousSpeed).toBeGreaterThan(29);
    expect(minClearance).toBeGreaterThan(0.1);
    expect(minDepth).toBeGreaterThan(3);
    expect(short).toBeLessThan(lip.impactZ - 1);
    expect(far).toBeGreaterThan(lip.impactZ + 1);
  });

  it('batches the three layers, shares the clock, textures and water displacement, and culls spray at full height', () => {
    expect(layers.size).toBe(3);
    for (const { mat, geo } of layers.values()) {
      expect(mat.depthWrite).toBe(false);
      expect(mat.forceSinglePass).toBe(true);
      expect(mat.uniforms.uTime).toBe(nightU.time);
      expect(mat.uniforms.uNoise).toBe(noise);
      expect(geo.index!.count).toBeGreaterThan(0);
    }
    const pool = layers.get('opal-plunge')!.mat;
    expect(pool.uniforms.uFoamTex).toBe(sea.uFoamTex);
    for (const [name, u] of Object.entries(waveUniformsOf(sea))) expect(pool.uniforms[name]).toBe(u);
    const spray = layers.get('opal-spray')!.geo;
    for (const pos of [new THREE.Vector3(lip.x, lip.y, lip.z), new THREE.Vector3(lip.x, WATER_Y, lip.impactZ)]) {
      expect(spray.boundingBox!.containsPoint(pos)).toBe(true);
      expect(spray.boundingSphere!.containsPoint(pos)).toBe(true);
    }
  });
});

// The colour of the light the day's sky gives (environment.ts skyLightTop): cool, not the drawn zenith's poster blue.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { skyLightTop } from '../../src/render/environment';

const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

describe('the sky as light', () => {
  const noon = new THREE.Color(0x2b6cd4);

  it('by day keeps the drawn sky\'s luminance and a slight cool cast (a clear sky is about three times as blue as red)', () => {
    const c = skyLightTop(noon, 0, new THREE.Color());
    expect(lum(c)).toBeCloseTo(lum(noon), 6);
    expect(noon.b / noon.r).toBeGreaterThan(20);
    expect(c.b / c.r).toBeGreaterThan(1.5);
    expect(c.b / c.r).toBeLessThan(4);
    expect(c.g).toBeGreaterThan(c.r);
  });

  it('leaves the night\'s moonlit blue as drawn, and goes there without a step', () => {
    const night = new THREE.Color(0x03060f);
    const c = skyLightTop(night, 1, new THREE.Color());
    for (const k of ['r', 'g', 'b'] as const) expect(c[k]).toBeCloseTo(night[k], 9);
    let last = skyLightTop(noon, 0, new THREE.Color()).b;
    for (let n = 0.01; n <= 1.001; n += 0.01) {
      const b = skyLightTop(noon, n, new THREE.Color()).b;
      expect(b - last).toBeGreaterThan(0);
      expect(b - last).toBeLessThan(0.005);
      last = b;
    }
  });
});

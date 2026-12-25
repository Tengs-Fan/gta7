import { describe, expect, it } from 'vitest';
import { CALL_RATE, galleryLevel, orcaCall } from '../../src/audio/tideglass';
import { CURB_H } from '../../src/world/constants';
import { TIDEGLASS } from '../../src/world/country/inlet';
import { GALLERY } from '../../src/world/country/tideglass';

const at = (dx: number, dz = 0, height = 0) => galleryLevel(TIDEGLASS.x + dx, CURB_H + height, TIDEGLASS.z + dz);

describe('Inside Passage acoustics', () => {
  it('fades smoothly through the open door and reaches full level at the screen', () => {
    const { r } = TIDEGLASS;
    const levels = Array.from({ length: 101 }, (_, i) => at(-r + 0.1 * i));
    expect(levels[0]).toBe(0);
    expect(levels[25]).toBeCloseTo(0.5);
    expect(levels.at(-1)).toBe(1);
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i]).toBeGreaterThanOrEqual(levels[i - 1]!);
      expect(levels[i]! - levels[i - 1]!).toBeLessThan(0.031);
    }
  });

  it('does not leak through the wall, jambs, roof or projected water', () => {
    for (let i = 0; i < 64; i++) {
      const a = i * Math.PI / 32;
      const radial = (r: number, height = 0) => at(r * Math.cos(a), r * Math.sin(a), height);
      expect(radial(TIDEGLASS.r + 0.1)).toBe(0);
      expect(radial(GALLERY.screen - 0.1)).toBe(0);
      expect(radial(19, GALLERY.ceiling)).toBe(0);
      expect(radial(19)).toBe(1);
    }
    expect(at(-24.8, 2)).toBeGreaterThan(0);
    expect(at(-24.8, 2.4)).toBe(0);
    expect(at(-24.8, 0, GALLERY.lintel)).toBe(0);
    expect(at(24.8)).toBe(0);
  });

  it('makes a higher, shorter response with a decaying echo and no hard cuts', () => {
    const stats = (calf: boolean) => {
      const gen = orcaCall(calf);
      let batch = gen.next(), steps = 1;
      while (!batch.done) {
        batch = gen.next();
        steps++;
      }
      const samples = batch.value;
      const tail = samples.length - Math.round(CALL_RATE * 0.30);
      let peak = 0, echo = 0, crossings = 0;
      for (let i = 0; i < samples.length; i++) {
        const value = samples[i]!;
        peak = Math.max(peak, Math.abs(value));
        if (i >= tail) echo = Math.max(echo, Math.abs(value));
        if (i && value >= 0 && samples[i - 1]! < 0) crossings++;
      }
      expect(steps).toBeGreaterThan(1);
      expect(samples[0]).toBe(0);
      expect(samples.at(-1)).toBeCloseTo(0, 6);
      expect(peak).toBeGreaterThan(0.01);
      expect(peak).toBeLessThan(0.06);
      expect(echo).toBeGreaterThan(0.001);
      expect(echo).toBeLessThan(0.25 * peak);
      const duration = samples.length / CALL_RATE;
      return { duration, rate: crossings / duration, peak };
    };
    const adult = stats(false), calf = stats(true);
    expect(calf.duration).toBeLessThan(adult.duration);
    expect(calf.peak).toBeLessThan(adult.peak);
    expect(calf.rate).toBeGreaterThan(1.35 * adult.rate);
  });
});

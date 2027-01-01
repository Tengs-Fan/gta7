import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FADE_SECONDS, TitleTour, VIEWS, SHOT_SECONDS } from '../../src/render/titleTour';
import { Sim } from '../../src/sim/sim';

describe('the title tour', () => {
  it('steps both ways, stays on the same shot between cuts and wraps', () => {
    const tour = new TitleTour();
    expect(tour.view.name).toBe('East Elm');
    tour.change(-1);
    expect(tour.index).toBe(VIEWS.length - 1);
    tour.tick(SHOT_SECONDS - 0.25);
    expect(tour.index).toBe(VIEWS.length - 1);
    tour.tick(0.25);
    expect(tour.view.name).toBe('East Elm');
    expect(tour.elapsed).toBe(0);
    tour.tick(1.6);
    tour.change(1);
    expect(tour.index).toBe(1);
    expect(tour.elapsed).toBe(0);
  });

  it('waits before the end of a shot, not yet fading, while shaders are being built', () => {
    const tour = new TitleTour();
    tour.stay = true;
    for (let i = 0; i < 60 * 30; i++) tour.tick(1 / 60);
    expect(tour.index).toBe(0);
    expect(SHOT_SECONDS - tour.elapsed).toBeGreaterThanOrEqual(FADE_SECONDS);
    tour.stay = false;
    for (let i = 0; i < 60; i++) tour.tick(1 / 60);
    expect(tour.index).toBe(1);
  });

  it('keeps each dolly clear of the ground and the first few metres of the view clear of walls', () => {
    const tour = new TitleTour();
    const lens = new THREE.PerspectiveCamera(55, 16 / 9, 0.15, 1600);
    const sim = new Sim({ ambient: false, police: false });
    const world = sim.world;
    const issues = new Set<string>();
    for (const shot of VIEWS) {
      expect(tour.prepare(sim)).toBe(true);
      expect(tour.prepare(sim)).toBe(false);
      expect(sim.clock.hours).toBeCloseTo(shot.hour);
      expect(sim.weather.overridden).toBe(shot.wet ? 'rain' : 'clear');
      if (!world.isFree(...shot.street, 0.36)) issues.add(shot.name + ' has no clear pavement');
      for (let j = 0; j <= 90; j++) {
        tour.elapsed = SHOT_SECONDS * j / 90;
        tour.frame(lens);
        const { x, y, z } = lens.position;
        if (y < world.groundHeight(x, z) + 1.7) issues.add(shot.name + ' ground');
        const dir = lens.getWorldDirection(new THREE.Vector3());
        if (!world.lineOfSight(x, y, z, x + dir.x * 4, y + dir.y * 4, z + dir.z * 4)) issues.add(shot.name + ' wall');
      }
      expect(lens.position.toArray()).toEqual(shot.to);
      tour.change(1);
    }
    expect([...issues]).toEqual([]);
  });
});

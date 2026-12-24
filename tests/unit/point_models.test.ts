// The lighthouse and the stunt ramps against what the sim knows of them.

import { describe, expect, it } from 'vitest';
import { LAMP_Y, lighthouseGeometry } from '../../src/render/city/lighthouse';
import { addRamp } from '../../src/render/city/stuntRamps';
import { GeoBuilder } from '../../src/render/geo';
import { rampHeight, StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';

const W = new StaticWorld(undefined, streetPlan());

describe('the stunt ramps', () => {
  it('have their deck on the plane that is driven on, and nothing of the frame through it', () => {
    const stunts = W.layout.ramps.filter((r) => r.stunt);
    expect(stunts.length).toBeGreaterThan(4);
    for (const r of stunts) {
      const [deck, frame] = [new GeoBuilder(), new GeoBuilder(true)];
      addRamp(deck, frame, r, 0);
      // (Read just inside its edges, past which there is no ramp.)
      const plane = (x: number, z: number) => rampHeight(r, r.x + (x - r.x) * 0.999, r.z + (z - r.z) * 0.999);
      const d = deck.build().getAttribute('position');
      for (let i = 0; i < d.count; i++) expect(Math.abs(d.getY(i) - plane(d.getX(i), d.getZ(i)))).toBeLessThan(0.03);
      const p = frame.build().getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const [x, z] = [p.getX(i), p.getZ(i)];
        // The rims stand 1.5 cm proud, just outside the deck.
        if (rampHeight(r, x, z) > 0) expect(p.getY(i)).toBeLessThan(rampHeight(r, x, z) + 0.005);
        expect(Math.hypot(x - r.x, z - r.z)).toBeLessThan(Math.hypot(r.length, r.width) / 2 + 0.05);
      }
    }
  });
});

describe('the lighthouse', () => {
  it('stands within its collider but for the door\'s step, its lens round the lamp', () => {
    const { tower } = lighthouseGeometry();
    const [p, part] = [tower.getAttribute('position'), tower.getAttribute('aSeed')];
    const p0 = W.layout.props.find((q) => q.kind === 'lighthouse')!;
    let solid = 0;
    W.grid.query(p0.x, p0.z, p0.x, p0.z, (c) => { if (c.tag === 'pillar' && c.circle) solid = c.r; });
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i));
      if (p.getY(i) < 2 && Math.abs(p.getX(i)) > 1.1) expect(r).toBeLessThan(solid);
      expect(r).toBeLessThan(solid + 0.7);
      if (part.getX(i) === 3) [lo, hi] = [Math.min(lo, p.getY(i)), Math.max(hi, p.getY(i))];
    }
    expect(Math.abs((lo + hi) / 2 - LAMP_Y)).toBeLessThan(0.1);
  });
});

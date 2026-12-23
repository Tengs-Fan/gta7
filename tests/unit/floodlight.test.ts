// The searchlight as a real light (render/floodlight.ts): on Medium its own spot light, on High the first of the street
// lamps' shadowed lights, which is a street lamp's again once it is out.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FLOOD_DARK, FLOOD_EDGE, Floodlights, SEARCHLIGHT, SEARCHLIGHT_COLOR } from '../../src/render/floodlight';
import { LAMP_SHADOWS, LampShadows } from '../../src/render/shadowCascade';

const eye = new THREE.Vector3(0, 2, 0);
const over = (x: number): [THREE.Vector3, THREE.Vector3] => [new THREE.Vector3(x + 20, 50, 0), new THREE.Vector3(x, 0, 0)];

describe('floodlights', () => {
  it('the lamp whose circle is nearest the camera shines, with its rim where the circle ends; none offered, none shines', () => {
    const f = new Floodlights();
    f.light.visible = true;
    f.begin(eye);
    f.offer(1, ...over(60), 5, SEARCHLIGHT_COLOR, SEARCHLIGHT);
    f.offer(2, ...over(8), 5, SEARCHLIGHT_COLOR, SEARCHLIGHT);
    f.offer(3, ...over(1000), 5, SEARCHLIGHT_COLOR, SEARCHLIGHT);
    f.end();
    expect(f.lit?.id).toBe(2);
    const d = Math.hypot(20, 50);
    expect(d * Math.tan(f.light.angle)).toBeCloseTo(5, 6);
    expect(f.light.penumbra).toBe(FLOOD_EDGE);
    expect(f.light.intensity / (d * d)).toBeCloseTo(SEARCHLIGHT * FLOOD_DARK, 6);
    f.begin(eye);
    f.end();
    expect(f.lit).toBeNull();
    expect(f.light.intensity).toBe(0);
  });

  it('it is strongest under a street lamp, and a knocked-down one counts for nothing', () => {
    const f = new Floodlights();
    f.light.visible = true;
    const thrown = (lampX: number, on: number): number => {
      f.lamps = () => ({ positions: [lampX, 6, over(8)[1].z], on: [on, on, on] });
      f.begin(eye);
      f.offer(1, ...over(8), 5, SEARCHLIGHT_COLOR, SEARCHLIGHT);
      f.end();
      return (f.lit?.light ?? 0) / SEARCHLIGHT;
    };
    const x = over(8)[1].x;
    expect(thrown(x + 2, 1)).toBeCloseTo(1, 6);
    expect(thrown(x + 2, 0)).toBeCloseTo(FLOOD_DARK, 6);
    expect(thrown(x + 30, 1)).toBeCloseTo(FLOOD_DARK, 6);
    expect(thrown(x + 8, 1)).toBeGreaterThan(thrown(x + 12, 1));
  });

  it('a roof keeps it off what is under it, by as much of the circle as it covers', () => {
    const f = new Floodlights();
    f.light.visible = true;
    const thrown = (edge: number): number => {
      f.roofAt = (x) => x > edge ? 4 : -Infinity;
      f.begin(eye);
      f.offer(1, ...over(8), 5, SEARCHLIGHT_COLOR, SEARCHLIGHT);
      f.end();
      return (f.lit?.light ?? 0) / (SEARCHLIGHT * FLOOD_DARK);
    };
    expect(thrown(100)).toBeCloseTo(1, 6);
    expect(thrown(9)).toBeCloseTo(0.8, 6);
    expect(thrown(-100)).toBe(0);
  });

  it('on High it borrows the first shadowed lamp: the best lamps keep the rest, and all is a street lamp again afterwards', () => {
    const lamps = Array.from({ length: 6 }, () => new THREE.SpotLight(0xffd09a, 55, 22, 1.12, 0.75, 1.5));
    const sh = new LampShadows(lamps);
    sh.setEnabled(true);
    // As StreetLighting sets them, every frame: lamp k stands 5 + 5k m off.
    const set = (): void => lamps.forEach((l, k) => { l.position.set(5 + 5 * k, 7, 0); l.target.position.set(5 + 5 * k, 0, 0); l.intensity = 55; });
    const f = new Floodlights();
    f.begin(eye);
    f.offer(7, ...over(0), 5, SEARCHLIGHT_COLOR, SEARCHLIGHT);
    for (let k = 0; k < 3; k++) {
      set();
      sh.update(eye, f.lit);
      expect(lamps[0]!.position.y).toBe(50);
      expect(lamps[0]!.castShadow).toBe(true);
      expect(lamps[0]!.shadow.intensity).toBe(1);
      expect(lamps[0]!.color.b).toBeGreaterThan(lamps[0]!.color.r);
      expect(lamps.slice(1).map((l) => l.position.x)).toEqual([5, 10, 15, 20, 25]);
      expect(lamps.filter((l) => l.castShadow)).toHaveLength(LAMP_SHADOWS);
    }
    set();
    sh.update(eye);
    expect(lamps.map((l) => l.position.x)).toEqual([5, 10, 15, 20, 25, 30]);
    for (const l of lamps) {
      expect([l.angle, l.penumbra, l.distance, l.decay]).toEqual([1.12, 0.75, 22, 1.5]);
      expect(l.color.getHex()).toBe(0xffd09a);
    }
    expect(lamps[0]!.shadow.camera.near).toBe(0.3);
  });
});

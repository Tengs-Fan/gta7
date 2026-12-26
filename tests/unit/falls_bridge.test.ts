import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CountryView } from '../../src/render/country';
import { buildFallsBridge } from '../../src/render/country/fallsBridge';
import { WetGround } from '../../src/render/wetGround';
import { crownGround } from '../../src/world/country/crown';
import { bridgeLevel, bridgeSpot, FALLS_FRAME, FALLS_HALF, FALLS_SPAN } from '../../src/world/country/fallsWalk';
import { localX, localZ } from '../../src/world/frame';
import { installCanvasStubs } from '../support/canvasStub';

installCanvasStubs();
const kitTextures: THREE.Texture[] = [];
const nightU = { night: { value: 0 }, time: { value: 0 } };
const meshes = new Map<string, THREE.Mesh>();
buildFallsBridge({
  city: { wet: new WetGround(), nightU, kitTextures } as unknown as CountryView['city'],
  add: (geo, mat, opts) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = !!opts?.shadow;
    meshes.set(opts!.name!, mesh);
  },
} as CountryView);
const cedar = meshes.get('opal-crossing-cedar')!;
const steel = meshes.get('opal-crossing-steel')!;
const wire = meshes.get('opal-crossing-wire')!;

function frame(mesh: THREE.Mesh) {
  const p = mesh.geometry.getAttribute('position');
  const s = (i: number) => localX(FALLS_FRAME, p.getX(i), p.getZ(i));
  const side = (i: number) => localZ(FALLS_FRAME, p.getX(i), p.getZ(i));
  return { p, s, side };
}

describe('Opal Crossing at walking height', () => {
  it('pitches each tread to the walkable sag, with narrow daylight slots visible right through the deck', () => {
    const { p, s, side } = frame(cedar);
    const n = cedar.geometry.getAttribute('normal');
    let top = 0,
      below = 0,
      end = 0,
      error = 0;
    const gaps: number[] = [];
    // Pick out the transverse faces of the boards. Measure gaps between
    // the full-width undersides, excluding the eased edges on the top.
    for (let i = 0; i < p.count; i += 4) {
      if (Math.abs(n.getY(i)) < 0.95 || Math.abs(side(i) - side(i + 1)) < 2.4) continue;
      const a = s(i),
        b = s(i + 2);
      const y = (p.getY(i) + p.getY(i + 2)) / 2;
      error = Math.max(error, Math.abs(Math.abs(side(i)) - FALLS_HALF));
      if (n.getY(i) > 0) {
        error = Math.max(error, Math.abs(y - bridgeLevel((a + b) / 2)));
        top++;
      } else {
        if (below++) gaps.push(a - end);
        else expect(a).toBeCloseTo(0, 3);
        end = b;
      }
    }
    expect(top).toBeGreaterThan(450);
    expect(below).toBe(top);
    expect(error).toBeLessThan(0.002);
    expect(Math.min(...gaps)).toBeGreaterThan(0.0075);
    expect(Math.max(...gaps)).toBeLessThan(0.0145);
    expect(end).toBeCloseTo(FALLS_SPAN, 3);
  });

  it('leaves the lane clear, matches both protective rails and beds all four anchors in the trail', () => {
    const ray = new THREE.Raycaster();
    for (const mesh of [cedar, steel, wire]) {
      const { p, s, side } = frame(mesh);
      let clear = Infinity;
      for (let i = 0; i < p.count; i++) {
        const h = p.getY(i) - bridgeLevel(s(i));
        if (h > 0.01 && h < 3.9) clear = Math.min(clear, Math.abs(side(i)));
      }
      expect(clear).toBeGreaterThan(1.1795);
    }
    for (const d of [-1, 1]) {
      ray.ray.direction.set(d * FALLS_FRAME.sin, 0, d * FALLS_FRAME.cos);
      for (const station of [0.4, FALLS_SPAN / 2 + 0.2, FALLS_SPAN - 0.4]) {
        const { x, y, z } = bridgeSpot(station);
        ray.ray.origin.set(x, y + 1.2, z);
        expect(ray.intersectObject(cedar)[0]!.distance).toBeCloseTo(1.18, 2);
      }
      ray.ray.direction.set(0, -1, 0);
      for (const station of [-6, FALLS_SPAN + 6]) {
        const { x, z } = bridgeSpot(station, 2.7 * d);
        const h = crownGround(x, z);
        ray.ray.origin.set(x, h + 1.5, z);
        expect(ray.intersectObject(steel)[0]!.point.y).toBeLessThanOrEqual(h + 0.95);
        const corner = bridgeSpot(station, 2.7 * d + 0.38);
        ray.ray.origin.set(corner.x, h + 1.5, corner.z);
        expect(ray.intersectObject(steel)[0]!.point.y).toBeCloseTo(h + 0.43, 3);
      }
    }
  });

  it('joins both halves of each cable at every facet without opening gaps along the curve', () => {
    const { p, s } = frame(steel);
    const seed = steel.geometry.getAttribute('aSeed');
    const rings = new Map<string, number>();
    let low = Infinity;
    for (let i = 0; i < p.count; i++) {
      if (seed.getX(i) !== -1 || s(i) < 0.1 || s(i) > FALLS_SPAN - 0.1) continue;
      const point = [p.getX(i), p.getY(i), p.getZ(i)].join('/');
      rings.set(point, (rings.get(point) ?? 0) + 1);
      low = Math.min(low, p.getY(i) - bridgeLevel(s(i)));
    }
    expect(low).toBeGreaterThan(2.2);
    expect(low).toBeLessThan(2.3);
    // Two adjacent faces on the west side of each ring and two on the east.
    expect(new Set(rings.values())).toEqual(new Set([4]));
  });

  it('shares one atlas and one transparent pass for the netting and dusk haloes', () => {
    expect(meshes.size).toBe(3);
    expect(kitTextures).toHaveLength(1);
    let triangles = 0;
    for (const mesh of meshes.values()) {
      const g = mesh.geometry;
      triangles += g.index!.count / 3;
      expect(g.groups).toHaveLength(0);
      expect(mesh.castShadow).toBe(mesh !== wire);
      expect(g.getAttribute('aSeed').count).toBe(g.getAttribute('position').count);
      if (mesh !== wire) expect(g.getAttribute('aWarm').count).toBe(g.getAttribute('position').count);
    }
    expect(triangles).toBeLessThan(40000);
    const material = wire.material as THREE.ShaderMaterial;
    expect(material.uniforms.uDusk).toBe(nightU.night);
    expect(material.transparent && material.forceSinglePass && !material.depthWrite).toBe(true);
  });
});

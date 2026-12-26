import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { STATIONS } from '../../src/audio/radio';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { ROAD_CABS } from '../../src/render/driverCamera';
import { DriverDash } from '../../src/render/driverDash';
import { Trim } from '../../src/render/driverTrim';
import { cabinLayout } from '../../src/render/vehicleView';

await vi.hoisted(async () => {
  (await import('../support/canvasStub')).installCanvasStubs();
});

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: asset => asset.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

describe('interior trim', () => {
  it('shares rounded corners without moving the bevel or changing normals, even on a thin switch', () => {
    const trim = new Trim();
    const sizes = [[0.45, 0.25, 0.19, 0.032], [0.022, 0.009, 0.014, 0.007]] as const;
    for (const [w, h, d, r] of sizes) trim.box(0, 0, 0, w, h, d, 0xffffff, r);
    const g = trim.build();
    const idx = g.index!;
    expect(g.getAttribute('position').count).toBeLessThan(idx.count / 2);
    let start = 0;
    for (const [w, h, d, r] of sizes) {
      const ref = new RoundedBoxGeometry(w, h, d, 1, r);
      for (const name of ['position', 'normal']) {
        const refPoints = ref.getAttribute(name), actual = g.getAttribute(name);
        const got = new THREE.Vector3(), want = new THREE.Vector3();
        let worst = 0;
        for (let i = 0; i < refPoints.count; i++) {
          got.fromBufferAttribute(actual, idx.getX(i + start));
          want.fromBufferAttribute(refPoints, i);
          worst = Math.max(worst, want.distanceTo(got));
        }
        expect(worst).toBeLessThan(1e-6);
      }
      start += ref.getAttribute('position').count;
    }
    expect(start).toEqual(idx.count);
  });

  it.each(ROAD_CABS)('draws the %s dash and seats as one 16-bit mesh and uploads the stereo only on tuning', kind => {
    const layout = cabinLayout(kind)!, w = layout.wheel;
    const dash = new DriverDash(kind, layout, new THREE.Vector3(w.x, w.y, w.z + 0.245));
    expect(dash.group.children).toHaveLength(1);
    const panel = dash.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(panel.geometry.index!.array).toBeInstanceOf(Uint16Array);
    expect(panel.geometry.getAttribute('position').count).toBeLessThan(40000);
    panel.geometry.computeBoundingBox();
    expect(Number.isFinite(panel.geometry.boundingBox!.min.y)).toBe(true);
    const stereo = panel.material.uniforms.stereo!.value as THREE.Texture;
    let version = stereo.version;
    for (const station of [...STATIONS.map(s => s.name), 'RADIO OFF']) {
      dash.sync(0, station, false);
      expect(stereo.version).toBe(++version);
      dash.sync(1, station, true);
      expect(stereo.version).toBe(version);
      expect(panel.material.uniforms.reverse!.value).toBe(true);
    }
    const dispose = vi.fn();
    stereo.addEventListener('dispose', dispose);
    dash.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});

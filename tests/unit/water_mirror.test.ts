// The last frame that still water and wet streets mirror (waterMirror.ts): which water it is worked out for, and when it is kept.
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { nearestWater, WaterMirrorPass, waterMirrorUniforms } from '../../src/render/waterMirror';

const CANAL = { minX: -200, minZ: 0, maxX: 200, maxZ: 20 };
const BASIN = { minX: 300, minZ: 0, maxX: 400, maxZ: 100 };

function setup(coast?: (x: number, z: number) => boolean) {
  const u = waterMirrorUniforms();
  const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 100);
  const pass = new WaterMirrorPass(camera, [CANAL, BASIN], u, coast);
  const at = (x: number, z: number) => {
    camera.position.set(x, 3, z);
    camera.updateMatrixWorld(true);
  };
  const setRenderTarget = vi.fn();
  const renderer = { setRenderTarget, render: vi.fn() } as unknown as THREE.WebGLRenderer;
  const frame = new THREE.WebGLRenderTarget(8, 8);
  return { u, camera, pass, at, setRenderTarget, draw: () => pass.render(renderer, frame, frame) };
}

describe('the water mirror', () => {
  it('finds the nearest water within reach, the one the camera is over first', () => {
    expect(nearestWater([CANAL, BASIN], 0, 10)).toBe(CANAL);
    expect(nearestWater([CANAL, BASIN], 270, 10)).toBe(BASIN);
    expect(nearestWater([CANAL, BASIN], 0, 200)).toBeNull();
    expect(nearestWater([], 0, 0)).toBeNull();
  });

  it('keeps the frame and its view by still water, and nothing in dry streets away from it', () => {
    const { u, pass, at, setRenderTarget, draw } = setup();
    at(0, 500);
    draw();
    expect(setRenderTarget).not.toHaveBeenCalled();
    expect(u.uBankOn.value).toBe(0);
    at(0, 40);
    draw();
    expect(u.uBankOn.value).toBe(1);
    const ahead = new THREE.Vector4(0, 3, 30, 1).applyMatrix4(u.uBankView.value);
    expect(ahead.x / ahead.w).toBeCloseTo(0, 6);
    expect(ahead.w).toBeCloseTo(10, 6);
    pass.dispose();
    expect(u.uBankOn.value).toBe(0);
    expect(u.uBankTex.value).toBeNull();
  });

  it('reuses resolved depth on the open coast, with no copies inland, aloft or after lowering the tier', () => {
    const { u, pass, camera, at, setRenderTarget, draw } = setup((x) => x > 900);
    at(995, 220);
    draw();
    expect(u.uBankOn.value).toBe(0);
    const depth = new THREE.DepthTexture(16, 16);
    pass.depth = depth;
    draw();
    expect(u.uBankOn.value).toBe(1);
    const texture = u.uBankTex.value!;
    expect(texture.generateMipmaps).toBe(true);
    expect(texture.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    at(855, 220); // Still in view from shore.
    draw();
    expect(setRenderTarget).toHaveBeenCalledTimes(2);
    at(500, 220);
    draw();
    expect(u.uBankOn.value).toBe(0);
    camera.position.set(1000, 100, 220);
    camera.updateMatrixWorld(true);
    draw();
    expect(setRenderTarget).toHaveBeenCalledTimes(2);
    expect(texture.generateMipmaps).toBe(true);
    pass.depth = null;
    at(955, 220);
    draw();
    expect(u.uBankOn.value).toBe(0);
    at(0, 40);
    draw();
    expect(u.uBankOn.value).toBe(1);
    expect(u.uBankTex.value!.generateMipmaps).toBe(false);
    expect(u.uBankTex.value!.minFilter).toBe(THREE.LinearFilter);
    pass.dispose();
    depth.dispose();
  });

  it('adds depth to the wet street copy on High and discards stale projections on a resize, tier change or dry road', () => {
    const { u, pass, at, draw, setRenderTarget } = setup();
    pass.wet = 1;
    at(0, 500);
    draw(); // Medium has no resolved depth.
    expect(u.uBankOn.value).toBe(1);
    expect(u.uWetDepth.value).toBe(0);
    const texture = u.uBankTex.value!;
    const depth = new THREE.DepthTexture(16, 16);
    pass.depth = depth;
    draw();
    expect(setRenderTarget).toHaveBeenCalledTimes(2); // One copy per frame, also on High.
    expect(u.uBankTex.value).toBe(texture);
    expect(texture.generateMipmaps).toBe(true);
    expect(u.uWetDepth.value).toBe(1);
    pass.setSize(1920, 1080);
    expect(u.uBankOn.value).toBe(0);
    expect(u.uWetDepth.value).toBe(0);
    draw();
    expect(u.uWetDepth.value).toBe(1);
    pass.depth = null;
    draw();
    expect(u.uWetDepth.value).toBe(0);
    expect(texture.generateMipmaps).toBe(false);
    pass.depth = depth;
    draw();
    pass.wet = 0;
    draw();
    expect(setRenderTarget).toHaveBeenCalledTimes(5);
    expect(u.uBankOn.value).toBe(0);
    expect(u.uWetDepth.value).toBe(0);
    pass.dispose();
    depth.dispose();
  });

  it('keeps the bay reflection when the streets dry by the water', () => {
    const { u, pass, at, draw } = setup();
    const depth = new THREE.DepthTexture(16, 16);
    pass.depth = depth;
    at(0, 40);
    pass.wet = 1;
    draw();
    expect(u.uWetDepth.value).toBe(1);
    pass.wet = 0;
    draw();
    expect(u.uBankOn.value).toBe(1);
    expect(u.uWetDepth.value).toBe(0);
    pass.wet = 1;
    draw();
    pass.dispose();
    expect(u.uWetDepth.value).toBe(0);
    depth.dispose();
  });
});

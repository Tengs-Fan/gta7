// The last frame that still water and wet streets mirror (waterMirror.ts): which water it is worked out for, and when it is kept.
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { nearestWater, WaterMirrorPass, waterMirrorUniforms } from '../../src/render/waterMirror';

const CANAL = { minX: -200, minZ: 0, maxX: 200, maxZ: 20 };
const BASIN = { minX: 300, minZ: 0, maxX: 400, maxZ: 100 };

function setup() {
  const u = waterMirrorUniforms();
  const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 100);
  const pass = new WaterMirrorPass(camera, [CANAL, BASIN], u);
  const at = (x: number, z: number) => {
    camera.position.set(x, 3, z);
    camera.updateMatrixWorld(true);
  };
  const setRenderTarget = vi.fn();
  const renderer = { setRenderTarget, render: vi.fn() } as unknown as THREE.WebGLRenderer;
  const frame = new THREE.WebGLRenderTarget(8, 8);
  return { u, pass, at, setRenderTarget, draw: () => pass.render(renderer, frame, frame) };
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
    expect(u.uBankRect.value.toArray()).toEqual([-200, 0, 200, 20]);
    const ahead = new THREE.Vector4(0, 3, 30, 1).applyMatrix4(u.uBankView.value);
    expect(ahead.x / ahead.w).toBeCloseTo(0, 6);
    expect(ahead.w).toBeCloseTo(10, 6);
    pass.dispose();
    expect(u.uBankOn.value).toBe(0);
    expect(u.uBankTex.value).toBeNull();
  });

  it('keeps it in wet streets anywhere, for the road but for no water', () => {
    const { u, pass, at, draw } = setup();
    pass.wet = 1;
    at(0, 500);
    draw();
    expect(u.uBankOn.value).toBe(1);
    expect(u.uBankRect.value.x).toBeGreaterThan(1e5);
    pass.dispose();
  });
});

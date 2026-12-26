import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { DriverCabin } from '../../src/render/driverCabin';
import { DriverMirror } from '../../src/render/driverMirror';
import { cabinLayout, setVehicleDetail, VehicleView } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';
import type { VehicleKind } from '../../src/sim/specs';

await vi.hoisted(async () => {
  (await import('../support/canvasStub')).installCanvasStubs();
});

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (asset) => asset.kind === 'vehicle' });
  setVehicleDetail(true);
});
afterAll(() => {
  setVehicleDetail(false);
  unloadAssets();
});

const kinds = ['compact', 'sedan', 'taxi', 'police', 'sports', 'muscle', 'pickup'] as const;

function rig(kind: VehicleKind) {
  const mirror = new DriverMirror(kind);
  const car = new Vehicle(7, kind, 0, 0, 0, 0, 0x388484);
  const view = new VehicleView(kind);
  view.bind(car);
  view.setClose(true);
  view.sync(car, 1 / 60, 0, 0);
  const w = cabinLayout(kind)!.wheel;
  const eye = new THREE.PerspectiveCamera(65, 16 / 9, 0.169, 1000);
  eye.position.set(w.x - 0.04, w.y + (kind === 'pickup' ? 0.28 : 0.235), w.z - 0.4);
  const look = (pan: number, time = 0, enabled = true) => {
    eye.rotation.set(-0.13, Math.PI + pan, 0, 'YXZ');
    eye.updateMatrixWorld();
    return mirror.prepare(view, eye, time, enabled);
  };
  const [left, right] = mirror.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
  return { mirror, car, view, eye, left: left!, right: right!, look };
}

describe('cockpit wing mirrors', () => {
  it.each(kinds)('follows the real glass on both %s doors, with the image reversed exactly once', (kind) => {
    const { mirror, view, left, right, look } = rig(kind);
    expect(look(0)).toBe(true);
    expect([left.visible, right.visible]).toEqual([true, false]);
    const { seatX, frontZ, wheel } = cabinLayout(kind)!;
    // The car directly behind stays in sight, the driver's near shoulder stays out.
    expect(mirror.rearFrustum.containsPoint(new THREE.Vector3(0, 1.1, -5))).toBe(true);
    expect(mirror.rearFrustum.containsPoint(new THREE.Vector3(seatX + 0.2, wheel.y, frontZ - 0.1))).toBe(false);
    expect(look(-1)).toBe(true);
    expect([left.visible, right.visible]).toEqual([false, true]);
    expect(look(2)).toBe(false);
    expect([left.visible, right.visible]).toEqual([false, false]);
    for (const [side, pane] of [[1, left], [-1, right]] as const) {
      const p = pane.geometry.getAttribute('position'), uv = pane.geometry.getAttribute('uv');
      expect(p.count).toBe(60);
      const bounds = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
      expect(bounds.getCenter(new THREE.Vector3()).x * side).toBeGreaterThan(0.8);
      // Left in the car is right in the rear-facing camera's image.
      for (let i = 0; i < p.count; i++) {
        expect(uv.getX(i)).toBeCloseTo((p.getX(i) - bounds.min.x) / (bounds.max.x - bounds.min.x), 5);
      }
      view.setDoors([{ k: 0, side, angle: 0.8 }]);
      look(side > 0 ? 0 : -1, 1);
      expect(pane.matrix.elements[0]).toBeCloseTo(Math.cos(0.8));
      view.setDoors([]);
      look(0, 2);
      expect(pane.matrix.equals(new THREE.Matrix4())).toBe(true);
    }
    mirror.dispose();
  });

  it('follows a collision, the next dent and a repair while keeping its own surface', () => {
    const { mirror, car, view, left, look } = rig('sedan');
    look(0);
    const p = left.geometry.getAttribute('position');
    const x = p.getX(0);
    const dent = { lx: x, ly: p.getY(0), lz: p.getZ(0), nx: -1, nz: 0, depth: 0.09 };
    const update = () => {
      car.dentVersion++;
      view.sync(car, 1 / 60, 1, 0);
      look(0, 1);
      expect(left.geometry.getAttribute('position')).toBe(p);
      return p.getX(0);
    };
    car.dents.push(dent);
    const dented = update();
    expect(dented).toBeLessThan(x - 0.05);
    dent.depth = 0.14;
    expect(update()).toBeLessThan(dented);
    car.dents.length = 0;
    expect(update()).toBeCloseTo(x, 6);
    mirror.dispose();
  });

  it('requests at most one pass per frame, 15 a second, none on Low or when looking away', () => {
    const { mirror, look, left } = rig('pickup');
    expect(look(0, 0, false)).toBe(false);
    expect(left.visible).toBe(true);
    expect(left.material.uniforms.rear!.value).toBeNull();
    for (const fps of [30, 60, 90, 144]) {
      let count = 0;
      for (let i = 0; i < fps; i++) if (look(0, i / fps)) count++;
      expect(count).toBe(15);
      expect(look(2, 1)).toBe(false);
    }
    mirror.dispose();
  });

  it('shares the selected mirror’s world-space view of riders and walkers before capture', () => {
    const { mirror, view, eye } = rig('sedan');
    const frame = view.group.matrix.makeRotationY(Math.PI / 2).setPosition(241, 8, -46);
    eye.position.applyMatrix4(frame);
    const visible = (x: number, z: number) => mirror.rearFrustum.containsPoint(new THREE.Vector3(x, 1.2, z).applyMatrix4(frame));
    for (const side of [1, -1]) {
      eye.rotation.set(-0.13, 1.5 * Math.PI + (side > 0 ? 0 : -1), 0, 'YXZ');
      eye.updateMatrixWorld();
      expect(mirror.prepare(view, eye, 1, true)).toBe(true);
      expect(visible(4.5 * side, -8)).toBe(true);
      expect(visible(-4.5 * side, -8)).toBe(false);
      expect(visible(0, 8)).toBe(false);
    }
    mirror.dispose();
  });

  it('marks opaque seat-view surfaces for reflection filtering, leaving glass and readings alone', () => {
    const cabin = new DriverCabin('sedan');
    const opaque: string[] = [];
    cabin.group.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.Material;
      const source = m instanceof THREE.ShaderMaterial ? m.fragmentShader : THREE.ShaderLib.basic.fragmentShader;
      const shader = { fragmentShader: source } as THREE.WebGLProgramParametersWithUniforms;
      m.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      if (m.transparent) expect(shader.fragmentShader).toBe(source);
      else {
        const mark = Number(/gl_FragColor\.a = ([\d.]+);/.exec(shader.fragmentShader)?.[1]);
        expect(mark, o.name).toBeGreaterThan(1);
        opaque.push(o.name);
      }
    });
    expect(opaque).toEqual(expect.arrayContaining(['driver-wheel', 'driver-instruments', 'driver-trim', 'driver-mirror-left', 'driver-mirror-right']));
    cabin.dispose();
  });

  it('captures the road behind without recursion, keeping lights and restoring renderer state', () => {
    const { mirror, view, left, look } = rig('sports');
    const scene = new THREE.Scene(), effects = new THREE.Group();
    const flash = new THREE.PointLight(), smoke = new THREE.Group();
    effects.add(flash, smoke);
    scene.add(view.group, mirror.group, effects);
    const original = new THREE.WebGLRenderTarget(1, 1);
    const setTarget = vi.fn();
    const renderer = {
      xr: { enabled: true }, shadowMap: { autoUpdate: true },
      getRenderTarget: () => original, getActiveCubeFace: () => 2, getActiveMipmapLevel: () => 1,
      setRenderTarget: setTarget, render: vi.fn(),
    };
    const traffic = vi.fn((camera: THREE.PerspectiveCamera) => {
      expect(camera.getWorldDirection(new THREE.Vector3()).z).toBeLessThan(-0.95);
      expect(camera.position.x * (left.visible ? 1 : -1)).toBeGreaterThan(0.8);
      expect(mirror.group.visible || smoke.visible).toBe(false);
      expect(view.group.visible).toBe(true);
      expect(effects.visible && flash.visible).toBe(true);
      expect(renderer.shadowMap.autoUpdate || renderer.xr.enabled || scene.matrixWorldAutoUpdate).toBe(false);
    });
    const draw = () => mirror.capture(renderer as unknown as THREE.WebGLRenderer, scene, [mirror.group, effects], traffic);
    expect(look(0)).toBe(true);
    expect(mirror.captures).toBe(0);
    draw();
    expect(mirror.captures).toBe(1);
    expect(traffic).toHaveBeenCalledOnce();
    expect(renderer.render).toHaveBeenCalledOnce();
    const target = setTarget.mock.calls[0]![0] as THREE.WebGLRenderTarget;
    expect(target.texture.type).toBe(THREE.HalfFloatType);
    expect(left.material.uniforms.rear!.value).toBe(target.texture);
    expect(left.material.uniforms.live!.value).toBe(1);
    expect(look(-1)).toBe(true);
    expect(left.material.uniforms.live!.value).toBe(0);
    renderer.render.mockImplementationOnce(() => { throw new Error('lost'); });
    expect(draw).toThrow('lost');
    expect(mirror.captures).toBe(1);
    expect(setTarget).toHaveBeenLastCalledWith(original, 2, 1);
    expect(scene.matrixWorldAutoUpdate && renderer.shadowMap.autoUpdate && renderer.xr.enabled).toBe(true);
    expect(view.group.visible && mirror.group.visible && smoke.visible).toBe(true);
    const release = vi.spyOn(target, 'dispose');
    mirror.dispose();
    expect(release).toHaveBeenCalledOnce();
    original.dispose();
  });
});

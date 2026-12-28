// The shader programs are built in slices (Firefox builds each while the page waits), in what everything wore when it
// was noted down, and with the scene's fog and render target left as they were.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ShaderQueue } from '../../src/render/shaderQueue';

function bench(parallel: boolean) {
  const seen: Array<{ material: unknown; fog: boolean; target: boolean }> = [];
  let target: unknown = null;
  let waited = 0;
  const programs: Array<{ getUniforms(): void }> = [];
  const renderer = {
    extensions: { has: () => parallel },
    info: { programs },
    getRenderTarget: () => target,
    setRenderTarget: (t: unknown) => (target = t),
    compile(o: THREE.Object3D, _camera: THREE.Camera, scene: THREE.Scene) {
      o.traverse((x) => {
        const { material } = x as THREE.Mesh;
        if (!seen.some((s) => s.material === material)) programs.push({ getUniforms: () => void waited++ });
        seen.push({ material, fog: scene.fog !== null, target: target !== null });
      });
    },
  };
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffffff);
  const queue = new ShaderQueue(renderer as unknown as THREE.WebGLRenderer, scene, new THREE.PerspectiveCamera(), true);
  return { renderer, queue, seen, scene, programs, waited: () => waited, target: () => target };
}

const mesh = (m = new THREE.MeshBasicMaterial()) => new THREE.Mesh(new THREE.BoxGeometry(), m);

describe('the shader queue', () => {
  it('compiles a few programs at a time, in order, and says how far it is', () => {
    const b = bench(true);
    const group = new THREE.Group();
    const meshes = [mesh(), mesh(), mesh(), mesh()];
    group.add(...meshes);
    b.queue.add(group);
    expect(b.queue.left).toBe(4);
    expect(b.queue.run(1000, 1)).toBe(true);
    expect(b.programs).toHaveLength(1);
    expect(b.queue.done).toBe(0.25);
    expect(b.queue.run(1000, 2)).toBe(true);
    expect(b.queue.run()).toBe(false);
    expect(b.seen.map((s) => s.material)).toEqual(meshes.map((m) => m.material));
    expect(b.waited(), 'no waiting where the browser builds them beside the page').toBe(0);
    expect(b.queue.done).toBe(1);
  });

  it('waits for each program in a slice where the browser cannot build them beside the page, so that the slice ends in time', () => {
    const b = bench(false);
    b.queue.add(new THREE.Group().add(mesh(), mesh(), mesh()));
    b.queue.run(1000, 2);
    expect(b.waited()).toBe(2);
  });

  it('lets a background program link for a frame and finishes the last one before reporting ready', () => {
    const b = bench(false);
    b.queue.add(new THREE.Group().add(mesh(), mesh(), mesh()));
    expect(b.queue.run(1000, 1)).toBe(true);
    expect(b.waited()).toBe(0);
    expect(b.queue.run(1000, 1)).toBe(true);
    expect(b.waited()).toBe(1);
    expect(b.queue.run(1000, 1)).toBe(false);
    expect(b.waited()).toBe(3);
  });

  it('does not query a retired background program or carry it into a new warm-up', () => {
    const b = bench(false);
    b.queue.add(new THREE.Group().add(mesh(), mesh(), mesh()));
    b.queue.run(1000, 1);
    b.programs.pop();
    b.queue.run(1000, 1);
    expect(b.waited()).toBe(0);
    b.queue.clear();
    b.queue.add(mesh());
    expect(b.queue.run(1000, 1)).toBe(false);
    expect(b.waited()).toBe(1);
  });

  it('compiles what a thing wore when it was noted down', () => {
    const b = bench(true);
    const burnt = new THREE.MeshBasicMaterial();
    const own = new THREE.MeshBasicMaterial();
    const car = mesh(burnt);
    b.queue.add(car);
    car.material = own;
    b.queue.run();
    expect(b.seen.map((s) => s.material)).toEqual([burnt]);
    expect(car.material).toBe(own);
  });

  it('compiles shadows without fog and all of it for the half-float target, and puts both back', () => {
    const b = bench(true);
    b.queue.add(mesh());
    b.queue.add(mesh(), true);
    b.queue.add(mesh());
    b.queue.run();
    expect(b.seen.map((s) => s.fog)).toEqual([true, false, true]);
    expect(b.seen.every((s) => s.target)).toBe(true);
    expect(b.scene.fog).not.toBeNull();
    expect(b.target()).toBeNull();
  });

  it('ends with a renderer that takes nothing from it', () => {
    const b = bench(true);
    (b.renderer as { compile: unknown }).compile = () => {};
    b.queue.add(mesh());
    expect(b.queue.run()).toBe(false);
    expect(b.queue.left).toBe(0);
  });
});

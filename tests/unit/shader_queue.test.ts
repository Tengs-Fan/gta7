// The shader programs are built a few at a time without the page waiting for any, in what everything wore when it was noted
// down, and with the scene's fog and render target left as they were. What has no program yet is not drawn, and comes first.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ShaderQueue } from '../../src/render/shaderQueue';

function bench(parallel: boolean) {
  const seen: Array<{ material: unknown; fog: boolean; target: boolean }> = [];
  const drawn: unknown[] = [];
  let target: unknown = null;
  let asked = 0;
  // What the driver has built: in order, without extension as its fences say.
  let built = 0;
  let fences = 0;
  const programs: Array<{ getUniforms(): void; isReady(): boolean }> = [];
  const gl = {
    SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3,
    fenceSync: () => ({ at: ++fences && programs.length }), deleteSync() {},
    getSyncParameter: (f: { at: number }) => (built >= f.at ? 2 : 0),
  };
  const renderer = {
    extensions: { has: () => parallel },
    info: { programs },
    getContext: () => gl,
    getRenderTarget: () => target,
    setRenderTarget: (t: unknown) => (target = t),
    render() {},
    renderBufferDirect: (...[, , , material]: unknown[]) => void drawn.push(material),
    compile(o: THREE.Object3D, _camera: THREE.Camera, scene = o as THREE.Scene) {
      o.traverse((x) => {
        const { material } = x as THREE.Mesh;
        const at = programs.length + 1;
        if (!seen.some((s) => s.material === material)) programs.push({ getUniforms: () => void asked++, isReady: () => built >= at });
        seen.push({ material, fog: !!scene.fog, target: target !== null });
      });
    },
  };
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffffff);
  const camera = new THREE.PerspectiveCamera();
  const queue = new ShaderQueue(renderer as unknown as THREE.WebGLRenderer, scene, camera, true);
  queue.install();
  const draw = (m: THREE.Mesh, into = scene) => renderer.renderBufferDirect(camera, into, m.geometry, m.material, m, null);
  return { renderer, queue, seen, drawn, draw, scene, programs, finish: (n = Infinity) => (built = Math.min(programs.length, built + n)), asked: () => asked, fences: () => fences, target: () => target };
}

const mesh = (m: THREE.Material = new THREE.MeshBasicMaterial()) => new THREE.Mesh(new THREE.BoxGeometry(), m);

describe('the shader queue', () => {
  it.each([true, false])('has a few programs built at a time, in order, and never waits for one (beside the page: %s)', (parallel) => {
    const b = bench(parallel);
    const meshes = [mesh(), mesh(), mesh(), mesh()];
    b.queue.add(new THREE.Group().add(...meshes));
    expect(b.queue.left).toBe(4);
    expect(b.queue.run(1000, 1)).toBe(true);
    expect(b.queue.run(1000, 1)).toBe(true);
    expect(b.programs, 'one at a time').toHaveLength(1);
    expect(b.asked()).toBe(0);
    b.finish();
    expect(b.queue.run(1000, 2)).toBe(true);
    expect(b.queue.left).toBe(3);
    expect(b.programs).toHaveLength(3);
    b.finish();
    b.queue.run(1000, 2);
    b.finish();
    expect(b.queue.run(1000, 2)).toBe(false);
    expect(b.seen.map((s) => s.material)).toEqual(meshes.map((m) => m.material));
    expect(b.asked(), 'each asked for its uniforms once it is there').toBe(4);
    expect(b.fences()).toBe(parallel ? 0 : 4);
  });

  it('goes through the passes over the picture without drawing, and builds their shaders for what they draw into', () => {
    const b = bench(false);
    const [thing, pass, last] = [mesh(), mesh(), mesh()];
    b.queue.add(thing);
    const half = {};
    b.renderer.render = () => {
      b.renderer.setRenderTarget(half);
      b.draw(pass, pass as never);
      b.renderer.setRenderTarget(null);
      b.draw(last, last as never);
    };
    b.queue.rehearse();
    expect(b.drawn).toEqual([]);
    b.queue.forget();
    expect(b.queue.wants, 'wherever the camera goes').toBe(2);
    while (b.queue.run(1000, 1)) b.finish();
    expect(b.seen.map((s) => [s.material, s.target])).toEqual([[pass.material, true], [last.material, false], [thing.material, true]]);
    b.draw(pass, pass as never);
    expect(b.drawn).toEqual([pass.material]);
  });

  it('leaves out of the picture what has no program yet, and builds that first', () => {
    const b = bench(false);
    const [first, second, third] = [mesh(), mesh(), mesh()];
    b.queue.add(new THREE.Group().add(first, second, third));
    b.draw(third);
    expect(b.drawn).toEqual([]);
    expect(b.queue.wants).toBe(1);
    b.queue.run(1000, 1);
    expect(b.seen.map((s) => s.material)).toEqual([third.material]);
    b.draw(third);
    expect(b.drawn).toEqual([]);
    b.finish();
    b.queue.run(1000, 1, true);
    b.draw(third);
    expect(b.drawn).toEqual([third.material]);
    expect(b.programs, 'nothing else was wanted').toHaveLength(1);
    // What was never noted down and what is drawn in a scene of its own is none of the queue's business.
    const stranger = mesh();
    b.draw(stranger);
    b.draw(first, new THREE.Scene());
    expect(b.drawn).toEqual([third.material, stranger.material, first.material]);
  });

  it('notes a material down once for each kind of object that wears it', () => {
    const b = bench(true);
    const m = new THREE.MeshBasicMaterial();
    b.queue.add(new THREE.Group().add(mesh(m), mesh(m), new THREE.InstancedMesh(new THREE.BoxGeometry(), m, 2)));
    expect(b.queue.left).toBe(2);
  });

  it('does not query a retired program or carry it into a new warm-up', () => {
    const b = bench(false);
    b.queue.add(new THREE.Group().add(mesh(), mesh(), mesh()));
    b.queue.run(1000, 1);
    b.finish();
    b.programs.pop();
    b.queue.run(1000, 1);
    expect(b.asked()).toBe(0);
    b.queue.clear();
    b.queue.contextRestored();
    b.queue.add(mesh());
    b.queue.run(1000, 1);
    b.finish();
    expect(b.queue.run(1000, 1)).toBe(false);
    expect(b.asked()).toBe(1);
  });

  it.each([true, false])('noted down anew while the driver is at it, a material waits for the program it has already (beside the page: %s)', (parallel) => {
    const b = bench(parallel);
    const m = mesh();
    b.queue.add(m);
    b.queue.run(1000, 1);
    b.queue.clear();
    b.queue.add(m);
    expect(b.queue.run(1000, 1)).toBe(true);
    b.draw(m);
    expect(b.drawn).toEqual([]);
    b.finish();
    expect(b.queue.run(1000, 1)).toBe(false);
    expect(b.programs).toHaveLength(1);
    b.draw(m);
    expect(b.drawn).toEqual([m.material]);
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

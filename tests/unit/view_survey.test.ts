// What a new place needs is found out with one plain material: what waits for its program and is in front is wanted, what
// stands behind a wall is not. What its own shader moves is asked about by its box.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ShaderQueue } from '../../src/render/shaderQueue';
import { ViewSurvey } from '../../src/render/viewSurvey';

/** A renderer that draws each mesh of the scene, and a driver that sees what reaches nearer than the nearest wall. */
function bench() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
  const drawn: Array<{ of: THREE.Object3D; material: THREE.Material; asked: boolean }> = [];
  let wall = Infinity;
  let query: { seen: boolean } | null = null;
  let ready = false;
  const gl = {
    ANY_SAMPLES_PASSED: 1, QUERY_RESULT: 2, QUERY_RESULT_AVAILABLE: 3,
    createQuery: () => ({ seen: false }), deleteQuery() {},
    beginQuery: (_: number, q: { seen: boolean }) => void (query = q), endQuery: () => void (query = null),
    getQueryParameter: (q: { seen: boolean }, what: number) => (what === 3 ? ready : q.seen),
  };
  const near = (o: THREE.Object3D) => new THREE.Box3().setFromBufferAttribute((o as THREE.Mesh).geometry.attributes.position as THREE.BufferAttribute).applyMatrix4(o.matrixWorld);
  const renderer = {
    extensions: { has: () => true }, info: { programs: [] }, shadowMap: { autoUpdate: true }, autoClear: true,
    getContext: () => gl, getRenderTarget: () => null, setRenderTarget() {},
    renderBufferDirect(_camera: THREE.Camera, _scene: THREE.Scene, _geometry: THREE.BufferGeometry, material: THREE.Material, of: THREE.Object3D) {
      drawn.push({ of, material, asked: query !== null });
      const box = near(of);
      if (material.depthWrite) wall = Math.min(wall, -box.max.z);
      if (query && -box.max.z <= wall) query.seen = true;
    },
    render(s: THREE.Scene, c: THREE.Camera) {
      s.updateMatrixWorld();
      s.traverse((o) => {
        if (o instanceof THREE.Mesh) this.renderBufferDirect(c, s, o.geometry, (s.overrideMaterial ?? o.material) as THREE.Material, o);
      });
    },
  };
  const gpu = renderer as unknown as THREE.WebGLRenderer;
  const queue = new ShaderQueue(gpu, scene, camera, false);
  const survey = new ViewSurvey(gpu, scene, camera, queue);
  queue.install();
  survey.install();
  const put = (z: number, material: THREE.Material, width = 1) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(width, 1, 1), material);
    m.position.z = z;
    scene.add(m);
    return m;
  };
  return { scene, queue, survey, put, drawn, answer: () => (ready = true) };
}

const swaying = () => {
  const m = new THREE.MeshStandardMaterial();
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += 1.0;');
  };
  return m;
};

describe('the survey of a new place', () => {
  it('wants what is in front, and leaves for later what stands behind a wall', () => {
    const b = bench();
    b.put(-10, new THREE.MeshStandardMaterial(), 40);
    b.put(-5, swaying());
    b.put(-20, new THREE.MeshStandardMaterial());
    b.put(-20, swaying());
    b.queue.add(b.scene);
    expect(b.queue.left).toBe(4);
    b.survey.start();
    expect(b.survey.done(), 'the driver has not answered').toBe(false);
    b.answer();
    expect(b.survey.done()).toBe(true);
    expect(b.queue.wants).toBe(2);
  });

  it('draws nothing of its own materials, and no swaying thing into its depth', () => {
    const b = bench();
    const still = b.put(-10, new THREE.MeshStandardMaterial());
    const leaves = b.put(-5, swaying());
    b.queue.add(b.scene);
    b.survey.start();
    expect(new Set(b.drawn.map((d) => d.material.type))).toEqual(new Set(['MeshBasicMaterial']));
    expect(b.drawn.filter((d) => !d.asked).map((d) => d.of)).toEqual([still]);
    expect(b.drawn.some((d) => d.of === leaves), 'its box stands for it').toBe(false);
    expect(b.scene.overrideMaterial).toBeNull();
  });

  it('counts as seen what cannot be asked about: a shader of its own, and a swaying thing round the camera', () => {
    const b = bench();
    b.put(-10, new THREE.MeshStandardMaterial(), 40);
    b.put(-20, new THREE.ShaderMaterial());
    b.put(0, swaying());
    b.queue.add(b.scene);
    b.survey.start();
    b.answer();
    b.survey.done();
    expect(b.queue.wants).toBe(3);
  });
});

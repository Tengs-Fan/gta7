// What a new place shows, found out before its materials have programs. Half of what stands in the camera's frustum is behind a
// wall, and on a first visit each of those materials would cost the player a wait for something he cannot see. So the
// scene is drawn twice, small and off the screen, with one plain material: once for its depth, the solid things only, and
// once more asking the driver of everything that waits for a program whether any of it is in front.
import * as THREE from 'three';
import type { Entry, ShaderQueue } from './shaderQueue';

/** How far outside its box the wind or a step may take a thing, in metres. */
const SWAY = 0.5;

/** The size of the picture asked about: what fills none of its pixels can come a moment later. */
const WIDTH = 640;

/** A vertex shader that puts a thing somewhere else than three would: the plain material would draw it in the wrong place, so its box is asked about. */
const MOVES = /\b(?:transformed|mvPosition|gl_Position)\b(?:\.\w+)?\s*[-+*/]?=(?!=)/;

const LIB = (m: THREE.Material): { vertexShader: string; fragmentShader: string } | null =>
  m instanceof THREE.MeshStandardMaterial ? THREE.ShaderLib.standard : m instanceof THREE.MeshLambertMaterial ? THREE.ShaderLib.lambert : m instanceof THREE.MeshBasicMaterial ? THREE.ShaderLib.basic : null;

export class ViewSurvey {
  private readonly plain = new THREE.MeshBasicMaterial({ colorWrite: false, fog: false });
  /** The materials whose things the plain one draws where they stand. */
  private readonly still = new WeakMap<THREE.Material, boolean>();
  private readonly box = new THREE.Mesh(new THREE.BoxGeometry(), this.plain);
  private readonly bounds = new THREE.Box3();
  private readonly eye = new THREE.Vector3();
  private readonly inverse = new THREE.Matrix4();
  private target: THREE.WebGLRenderTarget | null = null;
  private asked = new Map<Entry, WebGLQuery[]>();
  /** 'depth': the solid things are drawn. 'ask': what waits is asked about. */
  private pass: 'depth' | 'ask' | null = null;
  private draw!: THREE.WebGLRenderer['renderBufferDirect'];

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.PerspectiveCamera, private readonly queue: ShaderQueue) {}

  /** On top of the queue's own. */
  install(): void {
    const { renderer } = this;
    // While nothing is built of it yet: a patch may keep the shader it is given.
    this.queue.onNote = (material) => {
      const lib = LIB(material);
      if (!lib || this.still.has(material)) return;
      const shader = { uniforms: {}, defines: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, renderer);
      this.still.set(material, !MOVES.test(shader.vertexShader));
    };
    const next = renderer.renderBufferDirect;
    this.draw = (...args) => next.call(renderer, ...args);
    renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      if (!this.pass) next.call(renderer, camera, scene, geometry, material, object, group);
      else if (camera === this.camera) this.look(camera, scene, geometry, object, group);
    };
  }

  /** Asks what of the scene, as it stands, the camera sees. The answer comes after the page has had a turn (see done). */
  start(): void {
    const { renderer, scene, plain, queue } = this;
    queue.forget();
    this.drop();
    const size = { h: Math.round(WIDTH / this.camera.aspect) };
    this.target ??= new THREE.WebGLRenderTarget(WIDTH, size.h, { depthBuffer: true });
    this.target.setSize(WIDTH, size.h);
    const bound = renderer.getRenderTarget();
    const shadows = renderer.shadowMap.autoUpdate;
    const { overrideMaterial, background } = scene;
    const clear = renderer.autoClear;
    try {
      renderer.shadowMap.autoUpdate = false;
      scene.overrideMaterial = plain;
      scene.background = null;
      renderer.setRenderTarget(this.target);
      renderer.autoClear = true;
      plain.depthWrite = true;
      this.pass = 'depth';
      renderer.render(scene, this.camera);
      renderer.autoClear = false;
      plain.depthWrite = false;
      this.pass = 'ask';
      renderer.render(scene, this.camera);
    } finally {
      this.pass = null;
      scene.overrideMaterial = overrideMaterial;
      scene.background = background;
      renderer.autoClear = clear;
      renderer.shadowMap.autoUpdate = shadows;
      renderer.setRenderTarget(bound);
    }
  }

  /** Whether all is answered; what is in sight is then wanted of the queue. */
  done(): boolean {
    if (this.asked.size === 0) return true;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    for (const [entry, queries] of this.asked) {
      while (queries.length > 0) {
        const q = queries[0]!;
        if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return false;
        const seen = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
        gl.deleteQuery(q);
        queries.shift();
        if (seen) {
          this.queue.want(entry);
          for (const rest of queries.splice(0)) gl.deleteQuery(rest);
        }
      }
      this.asked.delete(entry);
    }
    this.target?.dispose();
    this.target = null;
    return true;
  }

  dispose(): void {
    this.drop();
    this.target?.dispose();
    this.plain.dispose();
    this.box.geometry.dispose();
  }

  private drop(): void {
    const gl = this.asked.size > 0 && (this.renderer.getContext() as WebGL2RenderingContext);
    if (gl) for (const queries of this.asked.values()) for (const q of queries) gl.deleteQuery(q);
    this.asked.clear();
  }

  private look(camera: THREE.Camera, scene: THREE.Scene, geometry: THREE.BufferGeometry, object: THREE.Object3D, group: THREE.Group | THREE.GeometryGroup | null): void {
    const worn = (object as THREE.Mesh).material;
    const material = Array.isArray(worn) ? worn[(group as THREE.GeometryGroup | null)?.materialIndex ?? 0] : worn;
    if (!material) return;
    const { plain } = this;
    const entry = this.queue.entry(object, material);
    const moves = !this.still.get(material);
    plain.side = moves ? THREE.DoubleSide : material.side;
    plain.depthTest = material.depthTest;
    if (this.pass === 'depth') {
      if (!moves && !material.transparent && material.depthWrite && !material.alphaTest && !material.alphaHash) this.draw(camera, scene, geometry, plain, object, group as never);
      return;
    }
    if (!entry || geometry.drawRange.count === 0 || (object as THREE.InstancedMesh).count === 0 || (geometry as THREE.InstancedBufferGeometry).instanceCount === 0) return;
    if (moves && !this.boxOf(object, geometry, camera)) {
      this.queue.want(entry);
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const q = gl.createQuery()!;
    gl.beginQuery(gl.ANY_SAMPLES_PASSED, q);
    if (moves) this.draw(camera, scene, this.box.geometry, plain, this.box, null as never);
    else this.draw(camera, scene, geometry, plain, object, group as never);
    gl.endQuery(gl.ANY_SAMPLES_PASSED);
    const list = this.asked.get(entry);
    if (list) list.push(q);
    else this.asked.set(entry, [q]);
  }

  /** Lays the box round `object`, if it has one that is trusted to hold it and the camera stands outside. */
  private boxOf(object: THREE.Object3D, geometry: THREE.BufferGeometry, camera: THREE.Camera): boolean {
    if (!object.frustumCulled || !(object instanceof THREE.Mesh) || object.material instanceof THREE.ShaderMaterial || geometry instanceof THREE.InstancedBufferGeometry) return false;
    const { bounds, box, eye } = this;
    if (object instanceof THREE.InstancedMesh) {
      // (Anew: its instances may have moved.)
      object.computeBoundingBox();
      bounds.copy(object.boundingBox!);
    } else {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      bounds.copy(geometry.boundingBox!);
    }
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inverse.copy(object.matrixWorld).invert());
    if (bounds.isEmpty() || bounds.expandByScalar(SWAY).containsPoint(eye)) return false;
    bounds.getCenter(box.position);
    bounds.getSize(box.scale);
    box.updateMatrix();
    box.matrixWorld.multiplyMatrices(object.matrixWorld, box.matrix);
    box.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, box.matrixWorld);
    return true;
  }
}

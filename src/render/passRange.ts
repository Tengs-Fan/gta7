import * as THREE from 'three';

const projection = new THREE.Matrix4();
const previous = new THREE.Matrix4();
let ready = false;
const frustum = new THREE.Frustum();
const instance = new THREE.Matrix4();
const sphere = new THREE.Sphere();

/** Scratch frustum in the same coordinates as the cell bounds and instance matrices. */
export function localFrustum(mesh: THREE.Mesh, camera: THREE.Camera): THREE.Frustum {
  projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  // Hundreds of batches share this transform within a pass. The camera can move between draws.
  if (ready && previous.equals(projection)) return frustum;
  ready = true;
  frustum.setFromProjectionMatrix(previous.copy(projection));
  // Washing can swing 2 * 4.2 * 0.12 m outside its still box. Leaves and reeds move much less.
  for (const p of frustum.planes) p.constant += 1.1;
  return frustum;
}

/** Frustum.intersectsSphere on packed bounds, without copying a Vector3 for each candidate. */
function intersects(view: THREE.Frustum, data: Float32Array, at: number): boolean {
  const x = data[at], y = data[at + 1], z = data[at + 2], r = data[at + 3];
  for (const plane of view.planes) {
    const n = plane.normal;
    if (n.x * x + n.y * y + n.z * z + plane.constant < -r) return false;
  }
  return true;
}

interface RangeMesh extends THREE.Mesh {
  selectRange(camera: THREE.Camera): boolean;
  restoreRange(): void;
}

function beforeRender(this: RangeMesh, _renderer: THREE.WebGLRenderer, _scene: THREE.Scene, camera: THREE.Camera): void {
  this.selectRange(camera);
}

function beforeShadow(this: RangeMesh, _renderer: THREE.WebGLRenderer, _scene: THREE.Scene, _camera: THREE.Camera, shadowCamera: THREE.Camera): void {
  this.selectRange(shadowCamera);
}

function afterDraw(this: RangeMesh): void {
  this.restoreRange();
}

/** A sun cascade, a reflection and the colour pass each see different parts of a batch. */
export function usePassRange(mesh: RangeMesh): void {
  mesh.onBeforeRender = beforeRender;
  mesh.onBeforeShadow = beforeShadow;
  mesh.onAfterRender = mesh.onAfterShadow = afterDraw;
}

/** For the contact pass, which bypasses the normal render hooks. */
export function hasPassRange(object: THREE.Object3D): object is RangeMesh {
  return object.onBeforeRender === beforeRender;
}

/**
 * WebGL can draw fewer instances but has no first-instance offset. Remove the invisible tail only,
 * preserving every prop's slot, colours and live transform without repacking or uploading anything.
 */
export class PropBatch extends THREE.InstancedMesh {
  private total = 0;
  private readonly spheres: Float32Array;
  private source: THREE.Sphere | null = null;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, count: number) {
    super(geometry, material, count);
    this.spheres = new Float32Array(4 * count);
    usePassRange(this);
  }

  override setMatrixAt(index: number, matrix: THREE.Matrix4): this {
    super.setMatrixAt(index, matrix);
    // A falling tree invalidates only its own sphere. Three also calls this from super(), before the cache exists.
    if (this.spheres) this.spheres[4 * index + 3] = -1;
    return this;
  }

  selectRange(camera: THREE.Camera): boolean {
    this.total = this.count;
    const view = localFrustum(this, camera);
    if (!this.geometry.boundingSphere) this.geometry.computeBoundingSphere();
    const bounds = this.geometry.boundingSphere!;
    const cache = this.spheres;
    if (this.source !== bounds) {
      this.source = bounds;
      cache.fill(-1);
    }
    while (this.count > 0) {
      const i = this.count - 1;
      const at = 4 * i;
      if (cache[at + 3] < 0) {
        this.getMatrixAt(i, instance);
        sphere.copy(bounds).applyMatrix4(instance);
        sphere.center.toArray(cache, at);
        cache[at + 3] = sphere.radius;
      }
      if (intersects(view, cache, at)) break;
      this.count--;
    }
    return this.count > 0;
  }

  restoreRange(): void {
    this.count = this.total;
  }
}

/**
 * Three binds programs and uploads uniforms before checking the number of instances to draw.
 * This public entry point also serves shadows, reflections and the direct contact draws, after
 * their per-camera ranges have been chosen. Leave visibility and shader warm-up untouched.
 */
export function skipEmptyDraws(renderer: THREE.WebGLRenderer): void {
  const draw = renderer.renderBufferDirect;
  renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
    const batch = object as THREE.InstancedMesh;
    if (geometry.drawRange.count === 0 || (batch.isInstancedMesh && batch.count === 0)) return;
    draw.call(renderer, camera, scene, geometry, material, object, group);
  };
}

// Both door mirrors share one view. The face that is in sight gets the live image,
// the other catches the sky until the driver turns to look at it.
import * as THREE from 'three';
import { likeOf, type VehicleKind } from '../sim/specs';
import { keepLights } from './localReflections';
import { FINISH_UV } from './vehicleTextures';
import type { VehicleView } from './vehicleView';

export const MIRROR_INTERVAL = 1 / 15;
const WIDTH = 288;

const vertexShader = `
attribute float edge;
varying vec2 at;
varying float rim, side;
void main() {
  at = uv;
  rim = edge;
  side = sign(position.x);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;

const fragmentShader = `
uniform sampler2D rear;
uniform float live, night;
varying vec2 at;
varying float rim, side;
void main() {
  vec2 q = at * 2. - 1.;
  // Slightly convex glass. Along the outside a narrow bevel catches the sky.
  vec2 ray = .5 + q * (.442 + .038 * dot(q, q));
  vec3 sky = mix(vec3(.66, .88, 1.08), vec3(.024, .057, .11), night);
  vec3 picture;
  if (live * side > .5) {
    vec3 reflected = texture2D(rear, clamp(ray, .002, .998)).rgb;
    picture = reflected * vec3(.78, .88, .92);
  } else {
    // The passive tint on Low and between views. A soft horizon, no false traffic.
    float y = ray.y + (ray.x - .5) * .085 * side;
    vec3 road = vec3(.042, .053, .066) * (1. - night * .77);
    picture = mix(road, sky * (.84 - .5 * y), smoothstep(.43, .67, y));
    picture += .062 * sky * smoothstep(.16, .35, abs(ray.x - .5));
  }
  float glint = max(0., 1. - 92. * abs(rim - .952));
  vec3 trim = sky * (.016 + glint * (.26 + .18 * q.y));
  picture += sky * (.009 + .024 * rim * rim);
  gl_FragColor = vec4(mix(picture, trim, smoothstep(.91, .948, rim)), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The fittings carry the actual glass as a triangle fan in the mirror cell of the paint atlas.
 * Copy its positions only on a geometry change or dent. The camera and glass move with the car. */
class Wing {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly centre = new THREE.Vector3();
  private indices: number[] = [];

  constructor(readonly side: number, material: THREE.ShaderMaterial) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.name = side > 0 ? 'driver-mirror-left' : 'driver-mirror-right';
    this.mesh.matrixAutoUpdate = false;
  }

  fit(source: THREE.BufferGeometry): void {
    const p = source.getAttribute('position'), uv = source.getAttribute('uv');
    const [u, v] = FINISH_UV.mirror!;
    this.indices = [];
    for (let i = 0; i < uv.count; i += 3) {
      if (uv.getX(i) === u && uv.getY(i) === v && p.getX(i) * this.side > 0) this.indices.push(i, i + 1, i + 2);
    }
    const geometry = new THREE.BufferGeometry();
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
    const count = this.indices.length;
    if (!count) return;
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.bend(p);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const mapping = new Float32Array(count * 2), edge = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const j = this.indices[i]!;
      // +x is the driver's left and the rear camera's right, mirroring exactly once.
      const x = (p.getX(j) - min.x) / (max.x - min.x);
      const y = (p.getY(j) - min.y) / (max.y - min.y);
      mapping[i * 2] = x;
      mapping[i * 2 + 1] = y;
      edge[i] = Math.hypot(x - 0.5, y - 0.5) > 0.25 ? 1 : 0;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(mapping, 2));
    geometry.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
  }

  bend(source: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): void {
    const g = this.mesh.geometry;
    const p = g.getAttribute('position');
    for (let i = 0; i < this.indices.length; i++) {
      const j = this.indices[i]!;
      p.setXYZ(i, source.getX(j), source.getY(j), source.getZ(j) - 0.001);
    }
    if (p) {
      p.needsUpdate = true;
      g.computeBoundingSphere();
    }
  }

  /** When a door swings, its index buffer selects a subset of the same corners. */
  locate(view: VehicleView, exterior: THREE.Mesh, frustum: THREE.Frustum, sphere: THREE.Sphere): boolean {
    const mesh = this.mesh;
    if (!this.indices.length) {
      mesh.visible = false;
      return false;
    }
    mesh.matrix.identity();
    if (exterior.geometry.index) {
      for (const door of view.group.children) {
        if (door.name === 'door' && door.children.some(c => c.userData.like === exterior &&
          (c as THREE.Mesh).geometry.index?.array.includes(this.indices[0]!))) mesh.matrix.copy(door.matrix);
      }
    }
    mesh.matrixWorldNeedsUpdate = true;
    sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrix).applyMatrix4(view.group.matrix);
    this.centre.copy(sphere.center);
    mesh.visible = frustum.intersectsSphere(sphere);
    return mesh.visible;
  }
}

export class DriverMirror {
  /** Completed rear-view draws for this cabin, including the first live picture. */
  captures = 0;
  readonly group = new THREE.Group();
  /** Additional crowd sightline only on frames where prepare requests a capture. */
  readonly rearFrustum = new THREE.Frustum();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader,
    uniforms: { rear: { value: null }, live: { value: 0 }, night: { value: 0 } },
  });
  private readonly wings = [new Wing(1, this.material), new Wing(-1, this.material)];
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere();
  private readonly matrix = new THREE.Matrix4();
  private readonly projected = new THREE.Vector3();
  private target?: THREE.WebGLRenderTarget;
  private uv?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  private position?: THREE.BufferAttribute;
  private version = -1;
  private next = 0;
  private side = 0;

  constructor(kind: VehicleKind) {
    const aspect = likeOf(kind) === 'pickup' ? 1.45 : 2;
    this.camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(0.6 / aspect)), aspect, 0.18, 135);
    for (const wing of this.wings) this.group.add(wing.mesh);
  }

  /** Returns true if a new picture should be taken after this frame's main draw. */
  prepare(view: VehicleView, eye: THREE.Camera, time: number, enabled: boolean, night = 0): boolean {
    const exterior = view.group.getObjectByName('exterior') as THREE.Mesh;
    const source = exterior.geometry;
    const uv = source.getAttribute('uv'), pos = source.getAttribute('position') as THREE.BufferAttribute;
    this.group.visible = exterior.visible && !!uv;
    if (!this.group.visible) return false;
    if (this.uv !== uv) {
      for (const wing of this.wings) wing.fit(source);
      this.uv = uv;
    } else if (pos !== this.position || this.version !== pos.version) {
      for (const wing of this.wings) wing.bend(pos);
    }
    this.position = pos;
    this.version = pos.version;
    this.material.uniforms.night!.value = night;
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
    let best: Wing | undefined, distance = Infinity;
    for (const wing of this.wings) {
      if (!wing.locate(view, exterior, this.frustum, this.sphere) || !enabled) continue;
      const dx = Math.abs(this.projected.copy(wing.centre).applyMatrix4(this.matrix).x);
      if (dx < distance) {
        best = wing;
        distance = dx;
      }
    }
    const side = best?.side ?? 0;
    if (side !== this.side) {
      this.side = side;
      this.material.uniforms.live!.value = 0;
      this.next = time;
    }
    if (!best || time + 1e-7 < this.next) return false;
    this.next = (time - this.next < MIRROR_INTERVAL ? this.next : time) + MIRROR_INTERVAL;
    const cam = this.camera;
    cam.position.copy(best.centre);
    this.matrix.multiplyMatrices(view.group.matrix, best.mesh.matrix);
    cam.quaternion.setFromRotationMatrix(this.matrix);
    // A small virtual offset outboard leaves the rear quarter in the inside edge
    // of the picture, clear of the driver's shoulder and the post behind it.
    cam.translateX(side * 0.34);
    cam.rotateY(-side * 0.22);
    cam.rotateX(-0.062);
    cam.updateMatrixWorld();
    this.rearFrustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    return true;
  }

  /** Called after the HDR main draw. Its shadow maps and world matrices are already current. */
  capture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, excluded: readonly THREE.Object3D[], traffic: (camera: THREE.PerspectiveCamera) => void): void {
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(WIDTH, Math.round(WIDTH / this.camera.aspect), { type: THREE.HalfFloatType });
      this.material.uniforms.rear!.value = this.target.texture;
    }
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const shadows = renderer.shadowMap.autoUpdate;
    const matrices = scene.matrixWorldAutoUpdate;
    const xr = renderer.xr.enabled;
    const hidden = keepLights(excluded).filter((o) => o.visible);
    try {
      for (const root of hidden) root.visible = false;
      scene.matrixWorldAutoUpdate = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.xr.enabled = false;
      traffic(this.camera);
      renderer.setRenderTarget(this.target);
      renderer.render(scene, this.camera);
      this.captures++;
      this.material.uniforms.live!.value = this.side;
    } finally {
      for (const root of hidden) root.visible = true;
      scene.matrixWorldAutoUpdate = matrices;
      renderer.shadowMap.autoUpdate = shadows;
      renderer.xr.enabled = xr;
      renderer.setRenderTarget(target, face, mip);
    }
  }

  dispose(): void {
    for (const wing of this.wings) wing.mesh.geometry.dispose();
    this.material.dispose();
    this.target?.dispose();
  }
}

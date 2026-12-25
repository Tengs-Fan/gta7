import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { hasPassRange } from './passRange';

/**
 * Contact shading reaches this far from the camera (m): the depth and normal pass draws nothing beyond it, and the
 * occlusion fades out over the last CONTACT_FADE metres so there is no edge where it ends. Farther away the 1.6 m
 * occlusion radius is a few pixels under fog, while the pass would draw every city chunk out to the horizon again.
 */
export const CONTACT_RANGE = 110;
export const CONTACT_FADE = 35;
/** The blend strength of the occlusion over the frame. */
export const CONTACT_INTENSITY = 0.95;
/**
 * While the camera moves faster than this (m/s, or turns faster than CONTACT_FAST_TURN rad/s) the occlusion fades out
 * over CONTACT_FADE_OUT s and the pass is skipped; it fades back in over CONTACT_FADE_IN s once the camera is below
 * CONTACT_SLOW_SPEED and CONTACT_SLOW_TURN. Driving, the contact shading under passing cars is lost in the motion. The
 * turn is a flick of the view (a half turn in under a second): at the 1.6 rad/s it was, an ordinary look round on foot
 * faded the shade out of the doorways and off the kerbs and back.
 */
export const CONTACT_FAST_SPEED = 8;
export const CONTACT_SLOW_SPEED = 6;
export const CONTACT_FAST_TURN = 3.5;
export const CONTACT_SLOW_TURN = 2.6;
export const CONTACT_FADE_OUT = 0.25;
export const CONTACT_FADE_IN = 0.3;
/**
 * Resolution of the occlusion against the frame's: its 1.6 m radius and the denoise blur are many pixels wide, so half
 * resolution keeps the look at a quarter of the fragment work.
 */
export const CONTACT_SCALE = 0.5;

/** What three keeps per draw in a render list. */
interface Item {
  object: THREE.Object3D;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  group: THREE.GeometryGroup | null;
}

const noDepth = (m: THREE.Material): boolean => !m.depthWrite || m.transparent || m.opacity < 1 || m.userData.contactShadow === false;

const sphere = new THREE.Sphere();
const box = new THREE.Box3();

/**
 * Whether a draw of the frame's opaque list goes into the depth and normal pass: not glass, smoke, lamp pools, halos,
 * points or lines, nothing that opted out (`contactShadow: false` on the object or its material: a pole dissolving
 * in front of the camera, the crowd), and nothing wholly further than `range` from `eye` (an instanced batch by the sphere
 * round all its instances). A mesh the normal material cannot draw (the people's skinning) brings one that can
 * (`contactMaterial` on the object).
 */
export function shadesContact(item: Item, eye: THREE.Vector3, range: number): boolean {
  const o = item.object as THREE.Mesh;
  if (!o.isMesh || (o as unknown as { isLine2?: boolean }).isLine2 || o.userData.contactShadow === false || (!o.userData.contactMaterial && noDepth(item.material))) return false;
  // A batch's own sphere covers all its instances; its shared geometry's covers one of them at the origin.
  const bounds = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).boundingSphere : item.geometry.boundingSphere;
  if (!o.frustumCulled || !bounds) return true;
  sphere.copy(bounds).applyMatrix4(o.matrixWorld);
  if (sphere.center.distanceToSquared(eye) > (range + sphere.radius) ** 2) return false;
  // A long, thin batch (the promenade, a strip of shop fronts) can have a sphere
  // reaching several streets past it. The static mesh's box hugs it more closely.
  const b = item.geometry.boundingBox;
  if (!b || o.matrixAutoUpdate || (o as THREE.InstancedMesh).isInstancedMesh) return true;
  return box.copy(b).applyMatrix4(o.matrixWorld).distanceToPoint(eye) <= range;
}

/**
 * Local occlusion grounds tyres, kerbs and porches even on the shaded side of a street. Its depth and normal pass does
 * not walk the scene again: it redraws the opaque draws of the frame just drawn (the renderer's own render list for the
 * scene) with the normal material, through a stand-in object whose onBeforeRender issues them inside a render call.
 */
export class ContactShadows extends GTAOPass {
  /** The camera the frame is drawn with; the pass draws depth and normals with a copy limited to CONTACT_RANGE. */
  private readonly view: THREE.Camera;
  private readonly lastPos = new THREE.Vector3(NaN, NaN, NaN);
  private readonly lastDir = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  /** Holds only the stand-in that draws the frame's opaque list (see the class comment). */
  private readonly drawScene = new THREE.Scene();
  private readonly draws: Item[] = [];
  private readonly clearWas = new THREE.Color();
  /** Whether the camera counts as moving fast (with hysteresis). */
  fast = false;
  /** 0..1: how much of the occlusion is drawn. */
  strength = 1;
  /** Draws in the last depth and normal pass. */
  drawn = 0;

  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    const near = camera instanceof THREE.PerspectiveCamera ? camera.clone() : camera;
    super(scene, near);
    this.view = camera;
    // Metres, not pixels: detail stays attached to the world when the driving camera pulls back.
    this.updateGtaoMaterial({ radius: 2.2, thickness: 0.8, distanceExponent: 1.6, distanceFallOff: 0.8, scale: 1, samples: 16, screenSpaceRadius: false });
    this.updatePdMaterial({ radius: 4, samples: 8, depthPhi: 2, normalPhi: 8 });
    this.blendIntensity = CONTACT_INTENSITY;
    // The air pass (air.ts) lays it over the frame, on what the sun is not on.
    this.output = GTAOPass.OUTPUT.Off;
    this.needsSwap = false;
    const m = this.gtaoMaterial;
    m.uniforms.contactFadeStart = { value: CONTACT_RANGE - CONTACT_FADE };
    m.fragmentShader = m.fragmentShader
      .replace('uniform float cameraFar;', 'uniform float cameraFar;\nuniform float contactFadeStart;')
      .replace('ao = pow(ao, scale);', 'ao = pow(ao, scale);\n\t\t\tao = mix(ao, 1., smoothstep(contactFadeStart, cameraFar, -viewPos.z));');
    m.needsUpdate = true;
    // The stand-in itself draws nothing (no vertices).
    const standIn = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)), this.normalMaterial);
    standIn.frustumCulled = false;
    standIn.onBeforeRender = (renderer, scene, cam) => {
      const mat = this.normalMaterial;
      const inverse = cam.matrixWorldInverse;
      for (const d of this.draws) {
        const o = d.object;
        // The direct draw bypasses the mesh hooks. Use the contact camera's own shorter frustum.
        const clipped = hasPassRange(o);
        if (clipped && !o.selectRange(cam)) {
          o.restoreRange();
          continue;
        }
        o.modelViewMatrix.multiplyMatrices(inverse, o.matrixWorld);
        o.normalMatrix.getNormalMatrix(o.modelViewMatrix);
        renderer.renderBufferDirect(cam, scene, d.geometry, (o.userData.contactMaterial as THREE.Material | undefined) ?? mat, o, d.group as THREE.GeometryGroup);
        if (clipped) o.restoreRange();
        this.drawn++;
      }
    };
    this.drawScene.add(standIn);
    this.syncCamera();
  }

  /**
   * Follows the drawn camera over a frame of `dt` seconds: whether it moves fast, how strongly the occlusion is drawn,
   * and so whether the pass runs at all this frame (`enabled`).
   */
  track(dt: number): void {
    const cam = this.view;
    cam.updateMatrixWorld();
    const pos = cam.getWorldPosition(this.pos);
    const fwd = cam.getWorldDirection(this.fwd);
    if (dt > 0 && Number.isFinite(this.lastPos.x)) {
      const speed = pos.distanceTo(this.lastPos) / dt;
      const turn = Math.acos(Math.min(1, Math.max(-1, fwd.dot(this.lastDir)))) / dt;
      // A teleport or cut is not motion to fade for.
      if (speed < 200) this.fast = this.fast ? speed > CONTACT_SLOW_SPEED || turn > CONTACT_SLOW_TURN : speed > CONTACT_FAST_SPEED || turn > CONTACT_FAST_TURN;
      const rate = dt / (this.fast ? CONTACT_FADE_OUT : CONTACT_FADE_IN);
      this.strength = this.fast ? Math.max(0, this.strength - rate) : Math.min(1, this.strength + rate);
    }
    this.lastPos.copy(pos);
    this.lastDir.copy(fwd);
    this.blendIntensity = CONTACT_INTENSITY * this.strength;
    this.enabled = this.strength > 0;
  }

  /** The denoised occlusion, 1 where nothing is occluded. */
  get texture(): THREE.Texture {
    return this.pdRenderTarget.texture;
  }

  /** The depth pass's camera: the drawn one with its far plane at CONTACT_RANGE. */
  private syncCamera(): void {
    const cam = this.camera;
    if (cam === this.view || !(cam instanceof THREE.PerspectiveCamera) || !(this.view instanceof THREE.PerspectiveCamera)) return;
    cam.copy(this.view, false);
    cam.far = Math.min(this.view.far, CONTACT_RANGE);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  }

  // GTAOPass hides points and lines by walking the scene twice a frame (untyped); shadesContact leaves them out.
  _overrideVisibility(): void {}
  _restoreVisibility(): void {}

  /** The depth and normal pass (GTAOPass's other override draws, for its debug outputs, go its own way). */
  _renderOverride(renderer: THREE.WebGLRenderer, overrideMaterial: THREE.Material, renderTarget: THREE.WebGLRenderTarget, clearColor: number, clearAlpha: number): void {
    if (overrideMaterial !== this.normalMaterial) {
      (GTAOPass.prototype as unknown as { _renderOverride: (...a: unknown[]) => void })._renderOverride.call(this, renderer, overrideMaterial, renderTarget, clearColor, clearAlpha);
      return;
    }
    const lists = (renderer as unknown as { renderLists?: { get(scene: THREE.Scene, depth: number): { opaque: Item[] } } }).renderLists;
    this.draws.length = 0;
    // The frame's own draw of the scene is the outermost render call (depth 0); this pass runs inside it.
    const eye = this.camera.getWorldPosition(this.eye);
    if (lists) for (const item of lists.get(this.scene, 0).opaque) if (shadesContact(item, eye, CONTACT_RANGE)) this.draws.push(item);
    this.drawn = 0;
    const color = renderer.getClearColor(this.clearWas);
    const alpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    renderer.setRenderTarget(renderTarget);
    renderer.autoClear = false;
    renderer.setClearColor(clearColor);
    renderer.setClearAlpha(clearAlpha || 0);
    renderer.clear();
    try {
      renderer.render(this.drawScene, this.camera);
    } finally {
      this.draws.length = 0;
      renderer.autoClear = autoClear;
      renderer.setClearColor(color);
      renderer.setClearAlpha(alpha);
    }
  }

  /** The occlusion and its depth and normals are worked out at CONTACT_SCALE of the frame and blended up into it. */
  override setSize(width: number, height: number): void {
    this.syncCamera();
    super.setSize(Math.max(1, Math.ceil(width * CONTACT_SCALE)), Math.max(1, Math.ceil(height * CONTACT_SCALE)));
  }

  override dispose(): void {
    super.dispose();
    // The bundled GTAOPass releases its targets and other materials, but omits these two.
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
    for (const o of this.drawScene.children) (o as THREE.Mesh).geometry.dispose();
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime = 0, maskActive = false): void {
    this.syncCamera();
    const shadows = renderer.shadowMap.autoUpdate;
    const override = this.scene.overrideMaterial;
    const background = this.scene.background;
    renderer.shadowMap.autoUpdate = false;
    this.scene.background = null;
    try {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    } finally {
      renderer.shadowMap.autoUpdate = shadows;
      this.scene.overrideMaterial = override;
      this.scene.background = background;
    }
  }
}

/**
 * Contact shadows under people: a soft dark blob on the ground under each standing character near the camera, multiplied
 * into the frame (no light of its own), so feet meet the ground on the shaded side of a street and on tiers without
 * shadow maps or GTAO (the crowd stays out of the GTAO depth pass). One instanced draw call on every tier.
 */
export const FOOT_RADIUS = 0.45;
/** Darkening at the blob's centre (0..1). */
export const FOOT_STRENGTH = 0.6;
export const FOOT_RANGE = 45;
export const FOOT_CAPACITY = 96;

const FOOT_VS = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FOOT_FS = /* glsl */ `
uniform float uStrength;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r2 = dot( c, c );
  if ( r2 >= 1.0 ) discard;
  float a = uStrength * exp( - r2 * 2.6 ) * ( 1.0 - r2 );
  #ifdef USE_FOG
    a *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  // A multiply factor: never tone-mapped (toneMapped is off). Straight into the canvas (no output pass) it is
  // sRGB-encoded like the colours it multiplies, which keeps the darkening linear there too.
  gl_FragColor = vec4( vec3( 1.0 - a ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The characters FootShadows draws under: standing or walking, not in a car, not dead, swimming or knocked down. */
export interface FootCharacter {
  id: number;
  state: string;
  pos: { x: number; y: number; z: number };
  removed?: boolean;
}

const byDistance = (a: { d2: number }, b: { d2: number }): number => a.d2 - b.d2;

export class FootShadows {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  count = 0;
  private readonly m = new THREE.Matrix4();
  private readonly feet = new THREE.Vector4();
  private readonly order: Array<{ c: FootCharacter; d2: number }> = [];
  private readonly entries: Array<{ c: FootCharacter; d2: number }> = [];

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: FOOT_VS,
      fragmentShader: FOOT_FS,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uStrength: { value: FOOT_STRENGTH } }]),
      fog: true,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    mat.name = 'foot-shadows';
    this.mesh = new THREE.InstancedMesh(geo, mat, FOOT_CAPACITY);
    this.mesh.name = 'foot-shadows';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    // Before the additive glows and halos, after the opaque scene.
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
  }

  /**
   * Lays a blob under each of the FOOT_CAPACITY nearest standing characters within FOOT_RANGE (`hiddenId`: none, a scoped
   * player): where the simulation has him, or from one of his feet to the other where `feetOf` knows them as drawn (x, z
   * of the left, then the right). Whoever steps up to somebody or is on his way through a door is not where he is simulated.
   */
  update<C extends FootCharacter>(characters: readonly C[], camera: THREE.Vector3, hiddenId = -1, feetOf?: (c: C, out: THREE.Vector4) => boolean): void {
    const order = this.order;
    order.length = 0;
    let k = 0;
    for (const c of characters) {
      if (c.removed || c.id === hiddenId || (c.state !== 'normal' && c.state !== 'entering')) continue;
      const d2 = (c.pos.x - camera.x) ** 2 + (c.pos.z - camera.z) ** 2;
      if (d2 > FOOT_RANGE * FOOT_RANGE) continue;
      // The entries are reused frame to frame.
      const e = this.entries[k] ?? (this.entries[k] = { c, d2 });
      k++;
      e.c = c;
      e.d2 = d2;
      order.push(e);
    }
    if (order.length > FOOT_CAPACITY) order.sort(byDistance);
    const n = Math.min(FOOT_CAPACITY, order.length);
    const s = FOOT_RADIUS * 2;
    for (let i = 0; i < n; i++) {
      const c = order[i]!.c;
      const p = c.pos;
      const f = this.feet;
      if (feetOf?.(c as C, f)) {
        const dx = f.z - f.x;
        const dz = f.w - f.y;
        const apart = Math.hypot(dx, dz);
        const [ux, uz] = apart > 1e-3 ? [dx / apart, dz / apart] : [1, 0];
        // (Long as the feet are apart, and no wider than round.)
        const l = s + apart * 0.6;
        this.m.set(ux * l, 0, -uz * s, (f.x + f.z) / 2, 0, 1, 0, p.y + 0.02, uz * l, 0, ux * s, (f.y + f.w) / 2, 0, 0, 0, 1);
      } else this.m.makeScale(s, 1, s).setPosition(p.x, p.y + 0.02, p.z);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.count = n;
    this.mesh.count = n;
    if (n > 0) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

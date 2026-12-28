// Shader programs built a few at a time. The game wants some 800 of them before play, and a browser without
// KHR_parallel_shader_compile (Firefox) builds each while the page waits: 45 ms apiece on a driver that has not seen them,
// half a minute on end the first time the game is opened. So what is to be compiled is noted down first, each object with
// the material it wore then, and worked through in slices, with the loading bar or the title drawn in between.
import * as THREE from 'three';

interface Entry {
  object: THREE.Object3D;
  /** Drawn into a shadow map: compiled without the scene's fog, as the shadow pass draws. */
  shadow: boolean;
}

export class ShaderQueue {
  private entries: Entry[] = [];
  private next = 0;
  private linking?: THREE.WebGLProgram;
  private target: THREE.WebGLRenderTarget | null = null;
  /** What compile() is given in place of a scene: it walks over the slice's entries. */
  private readonly carrier = new THREE.Object3D();

  /**
   * `hdr`: the scene is drawn into a half-float target, with tone mapping off and a linear colour space. Compiling for the
   * canvas would build the tone-mapped sRGB variants, which are never drawn, so such a target is bound while compiling.
   */
  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.Camera, private readonly hdr: boolean) {
    // The lights are the scene's own.
    this.carrier.traverseVisible = () => {};
  }

  /** Entries not looked at yet. */
  get left(): number {
    return this.entries.length - this.next;
  }

  /** How much of the work is behind it, 0 to 1. */
  get done(): number {
    return this.entries.length === 0 ? 1 : this.next / this.entries.length;
  }

  clear(): void {
    this.entries = [];
    this.next = 0;
    this.linking = undefined;
    this.target?.dispose();
    this.target = null;
  }

  /** Notes down everything drawn under `root` in the materials it wears now; what it wears later does not matter. */
  add(root: THREE.Object3D, shadow = false): void {
    root.traverse((o) => {
      const { material } = o as THREE.Mesh;
      if (!material) return;
      const worn = Array.isArray(material) ? [...material] : material;
      this.entries.push({ object: Object.create(o, { material: { value: worn } }) as THREE.Object3D, shadow });
    });
  }

  /** Brings what the camera sees now to the front of what is left, the order otherwise kept. Returns how much that is. */
  seenFirst(): number {
    this.camera.updateMatrixWorld();
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const seen = ({ object }: Entry): boolean => {
      for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
      if (!object.frustumCulled || !(object as THREE.Mesh).geometry) return true;
      object.updateWorldMatrix(true, false);
      // Match the draw pass. A posed crowd batch can be in view while its
      // untransformed geometry is still centred at the world origin.
      return object.intersectsFrustum(view) ?? true;
    };
    const front: Entry[] = [];
    const back: Entry[] = [];
    for (const e of this.entries.slice(this.next)) (e.shadow || seen(e) ? front : back).push(e);
    this.entries = [...front, ...back];
    this.next = 0;
    return front.length;
  }

  /** Works on until `ms` have passed or `programs` new ones are built. Returns whether anything is left. */
  run(ms = Infinity, programs = Infinity): boolean {
    if (this.left === 0) return false;
    const { renderer, scene } = this;
    // Without the extension the page only learns what a program costs by waiting for it; with it, it need not wait.
    const waits = ms !== Infinity && !renderer.extensions.has('KHR_parallel_shader_compile');
    const first = renderer.info.programs?.length ?? 0;
    let built = first;
    const fog = scene.fog;
    const bound = renderer.getRenderTarget();
    if (this.hdr) renderer.setRenderTarget((this.target ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })));
    try {
      // The driver had a frame to link the last background program. Its
      // material may have been retired in the meantime (e.g. a fading car).
      if (this.linking && renderer.info.programs?.includes(this.linking)) this.linking.getUniforms();
      this.linking = undefined;
      const until = performance.now() + ms;
      const over = (): boolean => performance.now() >= until || built - first >= programs;
      while (this.left > 0 && !over()) {
        const { shadow } = this.entries[this.next]!;
        if (shadow) scene.fog = null;
        this.carrier.traverse = (each) => {
          do {
            each(this.entries[this.next++]!.object);
            const now = renderer.info.programs?.length ?? 0;
            if (waits) for (let i = built; i < now; i++) {
              const program = renderer.info.programs![i]!;
              // Loading slices need the cost now. In play, where the limit
              // is one program per frame, avoid waiting immediately after
              // linkProgram. Finish the final one before declaring readiness.
              if (programs === 1 && i + 1 === now && this.left) this.linking = program;
              else program.getUniforms();
            }
            built = now;
          } while (this.left > 0 && !over() && this.entries[this.next]!.shadow === shadow);
        };
        const at = this.next;
        renderer.compile(this.carrier, this.camera, scene);
        scene.fog = fog;
        // A renderer that does not walk over them compiles nothing ahead.
        if (this.next === at) this.next = this.entries.length;
      }
    } catch {
      // Compiling ahead is an optimisation only: what is missing is built when it is first drawn.
      this.next = this.entries.length;
    } finally {
      scene.fog = fog;
      if (this.hdr) renderer.setRenderTarget(bound);
    }
    if (this.left > 0) return true;
    this.clear();
    return false;
  }
}

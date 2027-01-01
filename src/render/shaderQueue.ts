// Shader programs built ahead of their first use. The game has some 400 of them, and a browser without
// KHR_parallel_shader_compile (Firefox) builds them one after the other, the larger ones in a seventh of a second each on a
// driver that has not seen them: a minute, all told. So what is to be compiled is noted down first, each material with the
// kind of object it is worn by, and handed to the driver bit by bit while the loading bar or the title is drawn.
//
// The page never waits for a program. Where the browser cannot say that one is done, a fence behind it can: Firefox runs
// what WebGL is told in a process of its own, in order. Until a material's program is there, what wears it is left out of the
// picture (holds), so nothing that comes into view stops the game; what a new place needs is asked for first (want) and
// waited for behind the loading screen (Renderer.prepare).
import * as THREE from 'three';

export interface Entry {
  key: string;
  object: THREE.Object3D;
  /** Drawn into a shadow map: compiled without the scene's fog, as the shadow pass draws. */
  shadow: boolean;
  /** With the driver. */
  sent?: boolean;
}

interface Sent {
  entry: Entry;
  programs: THREE.WebGLProgram[];
  fence: WebGLSync | null;
}

/** What of an object three's choice of a program goes by, besides its material. */
function kindOf(o: THREE.Object3D): string {
  const mesh = o as THREE.InstancedMesh;
  const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
  const at = geometry?.attributes;
  return [
    mesh.isInstancedMesh && (mesh.instanceColor ? 2 : 1), (o as THREE.SkinnedMesh).isSkinnedMesh, at?.color?.itemSize === 4,
    at && !at.normal, at?.tangent, geometry?.morphAttributes?.position?.length,
  ].map((v) => Number(v || 0)).join('');
}

const keyOf = (material: THREE.Material, kind: string, shadow: boolean): string => `${(material as THREE.Material & { id: number }).id}:${kind}${shadow ? ':shadow' : ''}`;

export class ShaderQueue {
  /** What is not built yet, in the order it is to be built. */
  private readonly waiting = new Map<string, Entry>();
  /** What the next picture needs. */
  private readonly wanted = new Set<Entry>();
  private sent: Sent[] = [];
  private finished: THREE.WebGLProgram[] = [];
  private target: THREE.WebGLRenderTarget | null = null;
  /** What compile() is given in place of a scene: it walks over what it is to build. */
  private readonly carrier = new THREE.Object3D();
  private sole: readonly THREE.Object3D[] = [];

  /** Told of every material noted down, before it has a program. */
  onNote?: (material: THREE.Material) => void;

  /**
   * `hdr`: the scene is drawn into a half-float target, with tone mapping off and a linear colour space. Compiling for the
   * canvas would build the tone-mapped sRGB variants, which are never drawn, so such a target is bound while compiling.
   */
  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.Camera, private readonly hdr: boolean) {
    // The lights are the scene's own.
    this.carrier.traverseVisible = () => {};
    this.carrier.traverse = (each) => this.sole.forEach(each);
  }

  /** Leaves what wears a material that is not built yet out of the scene's pictures. */
  install(): void {
    const draw = this.renderer.renderBufferDirect;
    this.renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      if (scene === this.scene && this.holds(object, material)) return;
      draw.call(this.renderer, camera, scene, geometry, material, object, group);
    };
  }

  /** The browser builds several beside the page, and says when each is done. */
  get parallel(): boolean {
    return this.renderer.extensions.has('KHR_parallel_shader_compile');
  }

  /** Materials not built yet. */
  get left(): number {
    return this.waiting.size;
  }

  /** And how many of them the next picture needs. */
  get wants(): number {
    return this.wanted.size;
  }

  /** Nothing waits any more. What the driver is at stays noted: what is added next may share its programs. */
  clear(): void {
    this.waiting.clear();
    this.wanted.clear();
    this.target?.dispose();
    this.target = null;
  }

  /** What the lost context was at is gone with it. */
  contextRestored(): void {
    this.clear();
    this.sent = [];
    this.finished = [];
  }

  /** Notes down everything drawn under `root` in the materials it wears now; what it wears later does not matter. */
  add(root: THREE.Object3D, shadow = false): void {
    root.traverse((o) => {
      const { material } = o as THREE.Mesh;
      if (!material) return;
      const kind = kindOf(o);
      for (const m of Array.isArray(material) ? material : [material]) {
        const key = keyOf(m, kind, shadow);
        if (this.waiting.has(key)) continue;
        this.onNote?.(m);
        this.waiting.set(key, { key, object: Object.create(o, { material: { value: m } }) as THREE.Object3D, shadow });
      }
    });
  }

  /** What there is still to build before `object` can be drawn in `material`, if anything. */
  entry(object: THREE.Object3D, material: THREE.Material): Entry | undefined {
    return this.waiting.size === 0 ? undefined : this.waiting.get(keyOf(material, kindOf(object), false));
  }

  /** Whether `object` must wait; it is then built before what nobody has asked for. */
  private holds(object: THREE.Object3D, material: THREE.Material): boolean {
    const entry = this.entry(object, material);
    if (!entry) return false;
    this.wanted.add(entry);
    return true;
  }

  /** Has `entry` built before what nobody has asked for. */
  want(entry: Entry): void {
    if (this.waiting.has(entry.key)) this.wanted.add(entry);
  }

  /** The camera has gone elsewhere: nothing seen is asked for any more, only the few small programs of the shadow maps. */
  forget(): void {
    this.wanted.clear();
    for (const entry of this.waiting.values()) if (entry.shadow) this.wanted.add(entry);
  }

  /**
   * Takes back what the driver has finished and hands it more, for `ms` at most and `programs` at a time. Without limits
   * everything is handed over at once, and three waits for what it draws. `wanted`: only what the next picture needs.
   * Returns whether anything is left.
   */
  run(ms = Infinity, programs = Infinity, wanted = false): boolean {
    if (this.left === 0) return false;
    try {
      if (ms === Infinity) {
        const open = [...this.waiting.values()].filter((e) => !e.sent);
        // (Those that cast a shadow and those that are seen go apart.)
        for (let from = 0, to = 0; from < open.length; from = to) {
          while (to < open.length && open[to]!.shadow === open[from]!.shadow) to++;
          this.compile(open.slice(from, to));
        }
        this.clear();
        return false;
      }
      this.settle();
      const until = performance.now() + ms;
      let open = 0;
      for (const s of this.sent) open += s.programs.length;
      while (open < programs && performance.now() < until) {
        const entry = this.next(wanted);
        if (!entry) break;
        const built = this.compile([entry]);
        entry.sent = true;
        this.sent.push({ entry, programs: built, fence: built.length ? this.fence() : null });
        open += built.length;
        // What shares a program that is there already costs nothing.
        if (open === 0) this.settle();
      }
    } catch {
      // Compiling ahead is an optimisation only: what is missing is built when it is first drawn.
      this.clear();
    }
    if (this.left > 0) return true;
    this.clear();
    return false;
  }

  private next(wanted: boolean): Entry | undefined {
    for (const entry of this.wanted) if (!entry.sent) return entry;
    if (wanted) return undefined;
    for (const entry of this.waiting.values()) if (!entry.sent) return entry;
    return undefined;
  }

  /** Returns the programs three had to make for them. */
  private compile(entries: readonly Entry[]): THREE.WebGLProgram[] {
    const { renderer, scene } = this;
    const before = renderer.info.programs?.length ?? 0;
    const fog = scene.fog;
    const bound = renderer.getRenderTarget();
    if (this.hdr) renderer.setRenderTarget((this.target ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })));
    this.sole = entries.map((e) => e.object);
    try {
      if (entries[0]!.shadow) scene.fog = null;
      renderer.compile(this.carrier, this.camera, scene);
    } finally {
      scene.fog = fog;
      if (this.hdr) renderer.setRenderTarget(bound);
    }
    return renderer.info.programs?.slice(before) ?? [];
  }

  private fence(): WebGLSync | null {
    if (this.parallel) return null;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    // (No flush: what was asked goes out at the end of the task by itself, and flush() makes Firefox wait for an answer.)
    return gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  }

  private done({ programs, fence }: Sent): boolean {
    if (!fence) return programs.every((p) => (p as unknown as { isReady(): boolean }).isReady());
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    gl.deleteSync(fence);
    return true;
  }

  /** In the order they were sent: one that made no program of its own may wait for an earlier one's. */
  private settle(): void {
    while (this.sent.length > 0 && this.done(this.sent[0]!)) {
      const { entry, programs } = this.sent.shift()!;
      if (this.waiting.get(entry.key) === entry) this.waiting.delete(entry.key);
      this.wanted.delete(entry);
      this.finished.push(...programs);
    }
    // three asks a program for its uniforms before it first draws with it. While another is being built that question
    // would wait for it.
    if (this.sent.length > 0) return;
    for (const p of this.finished) if (this.renderer.info.programs?.includes(p)) p.getUniforms();
    this.finished = [];
  }
}

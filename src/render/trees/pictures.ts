// The trees as they look from afar: every individual drawn once, when the game starts, from eight sides and from two heights, its colour in
// one picture and the way its leaves face in another. A far tree is two triangles that show them (material.ts).
import * as THREE from 'three';
import { extentOf, PART } from './build';

export const AZIMUTHS = 8;
/** How far down the second row of pictures looks (rad). */
export const TILT = 0.7;
/** Room round a tree in its picture. */
const MARGIN = 1.05;

const VERTEX = /* glsl */ `
in vec3 position;
in vec3 normal;
in vec2 uv;
in vec3 color;
in float aPart;
uniform vec3 uRight, uUp, uTo, uMiddle;
uniform vec3 uHalf;
out vec2 vUv;
out vec3 vColor;
out vec3 vN;
out float vPart;
void main() {
  vec3 p = position - uMiddle;
  vUv = uv;
  vColor = color;
  vPart = aPart;
  vN = vec3( dot( normal, uRight ), dot( normal, uUp ), dot( normal, uTo ) );
  gl_Position = vec4( dot( p, uRight ) / uHalf.x, dot( p, uUp ) / uHalf.y, - dot( p, uTo ) / uHalf.z, 1.0 );
}`;
const FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uSprays, uBark;
in vec2 vUv;
in vec3 vColor;
in vec3 vN;
in float vPart;
layout( location = 0 ) out vec4 oAlbedo;
layout( location = 1 ) out vec4 oNormal;
void main() {
  vec4 t = vPart < 0.5 ? vec4( texture( uBark, vUv ).rgb, 1.0 ) : texture( uSprays, vUv );
  // The sprays' pictures are far smaller here than they are drawn: a little of a leaf counts.
  if ( t.a < 0.42 ) discard;
  oAlbedo = vec4( sqrt( t.rgb * vColor ), 1.0 );
  oNormal = vec4( normalize( vN ) * 0.5 + 0.5, 1.0 );
}`;

/** Nothing drawn yet: clear. */
const blank = (): THREE.Texture => {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  return t;
};

export class TreePictures {
  readonly albedo = { value: blank() };
  readonly normal = { value: blank() };
  /** Each individual's reach from its axis, its foot and its top: what its picture spans. */
  readonly boxes: THREE.Vector3[];
  readonly rows: number;
  private target: THREE.WebGLRenderTarget | null = null;

  /** `models`: the individuals' near models. `size`: one picture's, in px. */
  constructor(private readonly models: readonly THREE.BufferGeometry[], private readonly size: readonly [number, number], private readonly sprays: THREE.Texture, private readonly bark: THREE.Texture) {
    this.rows = models.length * 2;
    this.boxes = Array.from({ length: 4 }, (_, k) => {
      const { r, y0, y1 } = extentOf(models[Math.min(k, models.length - 1)]!);
      const spare = ((y1 - y0) / 2) * (MARGIN - 1);
      return new THREE.Vector3(r * MARGIN, y0 - spare, y1 + spare);
    });
  }

  /** The two triangles a far tree is, bounded as the largest individual. */
  quad(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 12 }, (_, i) => +(i % 3 === 1)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(8, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array<number>(12).fill(1), 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array<number>(4).fill(PART.picture), 1));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const r = Math.max(...this.boxes.map((b) => b.x));
    const y0 = Math.min(...this.boxes.map((b) => b.y)), y1 = Math.max(...this.boxes.map((b) => b.z));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-r, y0, -r), new THREE.Vector3(r, y1, r));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (y0 + y1) / 2, 0), Math.hypot(r, (y1 - y0) / 2));
    return g;
  }

  /** Draws the pictures; again after the context was lost. */
  draw(renderer: THREE.WebGLRenderer): void {
    const [w, h] = this.size;
    this.target ??= new THREE.WebGLRenderTarget(w * AZIMUTHS, h * this.rows, { count: 2, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2 });
    const target = this.target;
    const mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, blending: THREE.NoBlending,
      uniforms: { uSprays: { value: this.sprays }, uBark: { value: this.bark }, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uTo: { value: new THREE.Vector3() }, uMiddle: { value: new THREE.Vector3() }, uHalf: { value: new THREE.Vector3() } },
    });
    const u = mat.uniforms;
    const scene = new THREE.Scene();
    const camera = new THREE.Camera();
    const mesh = new THREE.Mesh(this.models[0], mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    // The renderer clears to an opaque black: behind each tree first a sheet of nothing.
    const under = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'in vec3 position;\nvoid main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: 'precision highp float;\nlayout( location = 0 ) out vec4 colour;\nlayout( location = 1 ) out vec4 normal;\nvoid main() { colour = normal = vec4( 0.0 ); }',
    }));
    under.frustumCulled = false;
    under.renderOrder = -1;
    scene.add(under);
    const was = { target: renderer.getRenderTarget(), auto: renderer.autoClear };
    const last = this.rows * AZIMUTHS - 1;
    this.models.forEach((model, k) => {
      mesh.geometry = model;
      const box = this.boxes[k]!;
      for (let i = 0; i < 2 * AZIMUTHS; i++) {
        const [az, low] = [i % AZIMUTHS, i < AZIMUTHS];
        const a = (az / AZIMUTHS) * Math.PI * 2;
        const e = low ? 0 : TILT;
        (u.uRight!.value as THREE.Vector3).set(Math.cos(a), 0, -Math.sin(a));
        (u.uUp!.value as THREE.Vector3).set(-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e));
        (u.uTo!.value as THREE.Vector3).set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
        (u.uMiddle!.value as THREE.Vector3).set(0, (box.y + box.z) / 2, 0);
        const tall = (box.z - box.y) / 2;
        (u.uHalf!.value as THREE.Vector3).set(box.x, tall * Math.cos(e) + box.x * Math.sin(e), tall + box.x);
        const row = k * 2 + (low ? 0 : 1);
        target.viewport.set(az * w, row * h, w, h);
        // Its mips once, when the last of them stands.
        const at = k * 2 * AZIMUTHS + i;
        for (const t of target.textures) t.generateMipmaps = at === last;
        renderer.setRenderTarget(target);
        renderer.autoClear = at === 0;
        renderer.render(scene, camera);
      }
    });
    renderer.setRenderTarget(was.target);
    renderer.autoClear = was.auto;
    mat.dispose();
    under.material.dispose();
    under.geometry.dispose();
    [this.albedo.value, this.normal.value] = target.textures as [THREE.Texture, THREE.Texture];
  }

  dispose(): void {
    this.target?.dispose();
  }
}

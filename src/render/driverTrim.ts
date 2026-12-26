// Build the close cabin once when the driver takes a seat. The lining, leather,
// satin trim and lit switches share a single draw. Coordinates are in metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const GRAIN = 0, SOFT = 1, STEEL = 2, VENEER = 3, CARBON = 4, LAMP = 5;
export const REVERSE = 7, DRIVE = 8;
type Point = readonly [number, number, number];
type Keep = (p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => boolean;
const corner = new THREE.Vector3(), norm = new THREE.Vector3(), transform = new THREE.Matrix3();
const tint = new THREE.Color();
const matrix = new THREE.Matrix4(), rotation = new THREE.Euler();
const face = (x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0) =>
  matrix.makeRotationFromEuler(rotation.set(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z);

// A single indexed template for the bevels. The trim takes a copy immediately,
// so boxes of different sizes can use the same scratch positions and normals.
function mould(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const sign = Int8Array.from(p.array, Math.sign);
  return (width: number, height: number, depth: number, r: number) => {
    r = Math.min(r, width / 2, height / 2, depth / 2);
    for (let i = 0; i < p.count; ++i) {
      p.setXYZ(i,
        sign[i * 3]! * (width / 2 - r) + r * n.getX(i),
        sign[i * 3 + 1]! * (height / 2 - r) + r * n.getY(i),
        sign[i * 3 + 2]! * (depth / 2 - r) + r * n.getZ(i));
    }
    return g;
  };
}

const bevel = mould(mergeVertices(new RoundedBoxGeometry(1, 1, 1, 1, 0.125).deleteAttribute('uv')));
const block = mould(new THREE.BoxGeometry());

export class Trim {
  private readonly position: number[] = [];
  private readonly normals: number[] = [];
  private readonly colour: number[] = [];
  private readonly finish: number[] = [];
  private readonly indices: number[] = [];

  // All the transforms passed here are rigid, including the vehicle's own frame.
  include(g: THREE.BufferGeometry, paint: number, material = GRAIN, m?: THREE.Matrix4, keep?: Keep): void {
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    const start = this.finish.length;
    if (m) transform.setFromMatrix4(m);
    tint.setHex(paint);
    for (let i = 0; i < p.count; i++) {
      // The scanned cabin is non-indexed. Cut entire triangles off the seat fabric.
      if (keep && i % 3 === 0 && !keep(p, i)) {
        i += 2;
        continue;
      }
      corner.fromBufferAttribute(p, i);
      norm.fromBufferAttribute(n, i);
      if (m) {
        corner.applyMatrix4(m);
        norm.applyMatrix3(transform);
      }
      this.position.push(corner.x, corner.y, corner.z);
      this.normals.push(norm.x, norm.y, norm.z);
      this.colour.push(tint.r, tint.g, tint.b);
      if (!g.index) this.indices.push(this.finish.length);
      this.finish.push(material);
    }
    if (g.index) for (const i of g.index.array) this.indices.push(start + i);
  }

  box(x: number, y: number, z: number, width: number, height: number, depth: number, paint: number, round = 0, material = GRAIN, pitch = 0, yaw = 0, roll = 0): void {
    const g = (round ? bevel : block)(width, height, depth, round);
    this.include(g, paint, material, face(x, y, z, pitch, yaw, roll));
  }

  /** Oriented padded section, local width stays level as the post rakes back. */
  beam(start: Point, end: Point, width: number, depth: number, paint: number, round: number, material = GRAIN): void {
    const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end);
    const along = b.clone().sub(a).normalize();
    const across = new THREE.Vector3(along.z, 0, -along.x).normalize();
    const top = new THREE.Vector3().crossVectors(along, across);
    const g = bevel(width, depth, a.distanceTo(b), round);
    this.include(g, paint, material, matrix.makeBasis(across, top, along).setPosition(a.lerp(b, 0.5)));
  }

  /** A shaft pointing back at the driver. `pitch` tilts its face up. */
  dial(x: number, y: number, z: number, r: number, depth: number, paint: number, material = SOFT, pitch = 0, segments = 20): void {
    this.include(new THREE.CylinderGeometry(r, r, depth, segments), paint, material, face(x, y, z, pitch - Math.PI / 2));
  }

  /** A lit face on the stereo or console. Its colour attribute stores the
   * atlas coordinates instead of a paint colour. Width runs toward -X. */
  print(x: number, y: number, z: number, width: number, height: number, row: number, cell = 0, pitch = 0): void {
    const u = row ? cell / 8 : 0, v = row ? (2 - row) * 48 / 256 : 96 / 256;
    const du = row ? 1 / 8 : 1, dv = row ? 48 / 256 : 160 / 256;
    const start = this.finish.length;
    const c = Math.cos(pitch), s = Math.sin(pitch);
    for (const i of [0, 1, 2, 3]) {
      const a = i % 2, b = i >> 1, dy = (b - 0.5) * height;
      this.position.push(x + (0.5 - a) * width, y + dy * c, z + dy * s);
      this.normals.push(0, s, -c);
      this.colour.push(u + a * du, v + b * dv, 0);
      this.finish.push(6);
    }
    this.indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }

  /** A padded rail with a rounded section and smooth bends. */
  rail(path: Point[], r: number, paint: number, material = GRAIN): void {
    const line = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)));
    this.include(new THREE.TubeGeometry(line, 3 * path.length, r, 8), paint, material);
  }

  /** A section of the dash swept across the car. The near edge bows with the windscreen. */
  wrap(x0: number, x1: number, profile: readonly (readonly [number, number])[], paint: number, material: number, bow: number): void {
    const n = 14;
    const g = new THREE.BufferGeometry();
    const points = [], index = [];
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n;
      const start = i * profile.length;
      for (const [y, z] of profile) points.push(x, y, z - bow * x * x);
      if (i) for (let j = 0; j < profile.length - 1; j++) {
        const a = start + j, b = a - profile.length;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    g.setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.computeVertexNormals();
    this.include(g, paint, material);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    g.setAttribute('finish', new THREE.Float32BufferAttribute(this.finish, 1));
    g.setIndex(this.indices);
    return g;
  }
}

// Diffuse skylight through the roof openings, a softer belt of light at
// each side window and a narrow reflection on the brushed trim.
export function trimMaterial(stereo: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: {
      night: { value: 0 },
      stereo: { value: stereo },
      reverse: { value: false },
      key: { value: new THREE.Vector3(0.6, 0.7, 0.3) },
    },
    vertexShader: `
attribute float finish;
uniform vec3 key;
varying vec3 sunKey;
varying vec3 p;
varying vec3 n;
varying vec3 eye;
varying vec3 paint;
flat varying float surface;
void main(){
  p = position;
  n = normal;
  vec4 world = modelMatrix * vec4(position, 1.);
  eye = (cameraPosition - world.xyz) * mat3(modelMatrix);
  sunKey = key * mat3(modelMatrix);
  paint = color;
  surface = finish;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: `
uniform float night;
varying vec3 sunKey;
uniform sampler2D stereo;
uniform bool reverse;
varying vec3 p;
varying vec3 n;
varying vec3 eye;
varying vec3 paint;
flat varying float surface;

float grain(vec3 xyz) {
  vec3 p3 = fract(xyz * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main(){
  vec3 N = normalize(n);
  vec3 E = normalize(eye);
  vec3 R = reflect(-E, N);
  vec3 base = paint;
  bool metal = surface == 2.;
  bool wood = surface == 3.;
  bool carbon = surface == 4.;
  float gloss = metal ? .52 : wood ? .175 : carbon ? .125 : .036;
  float power = metal ? 18. : wood || carbon ? 26. : 7.;
  vec2 st = p.xy + vec2(.3, .68) * p.z;
  float detail = clamp(1.6 - length(fwidth(p)) * 382., 0., 1.);
  float bump = grain(floor(p * 614.)) - .5;
  if (wood) {
    float line = st.y * 1470. + 2. * sin(st.y * 213. + st.x * 8.) + sin(st.x * 59. + 5. * st.y);
    base *= 1. + .145 * sin(line) + detail * (.32 * bump + .08 * sin(line * 3.41));
  } else if (carbon) {
    vec2 twill = vec2(st.x - st.y, st.x + st.y) * 245.;
    float even = mod(floor(twill.x) + floor(twill.y), 2.);
    base *= 1. + .6 * detail * (even - .5);
  } else if (surface == 0. || metal) {
    base *= 1. + (metal ? .12 : .27) * bump * detail;
  }
  float top = smoothstep(-.6, .9, N.y);
  float horizon = .36 * pow(max(0., abs(R.x) * .94 + R.y * .28), power);
  float highlight = pow(max(0., dot(R, vec3(0., .85, .52))), power) + horizon;
  float rim = pow(1. - max(0., dot(N, E)), 3.);
  float sun = max(0., dot(N, sunKey)) * (.4 + .6 * top);
  vec3 dome = mix(vec3(.95,1.,1.07), vec3(.19,.247,.386), night);
  float floorShade = .37 + .63 * smoothstep(.28, 1.03, p.y);
  vec3 colour = (base * (.58 + .67 * top) + gloss * (.08 * top + highlight) + .042 * rim) * dome;
  colour += (1. - night) * sun * vec3(1., .88, .75) * (.42 * base + .012);
  if (surface == 5.) colour += paint * (.68 + night);
  colour *= floorShade;
  if (surface == 6.) colour = texture2D(stereo, paint.xy).rgb * (1.2 - .25 * night);
  if (surface >= 7.) colour = (reverse == (surface == 7.)) ? paint * 2. : vec3(.018);
  gl_FragColor = vec4(colour, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

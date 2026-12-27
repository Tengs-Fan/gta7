// Seated in the centre aisle, looking at the stage along -Z. The auditorium
// borrows the game's GL context for the duration of a screening. Everything
// here, including the projection texture, goes away when the viewer leaves.
import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { strut } from '../setPieceModels';
import { canvas, toTexture } from '../textures/misc';
import { crownDawn } from './crownDawn';
import { lastBoat } from './lastBoat';

export const REEL_TIME = 26;
export const INTERVAL = 0.8;
export const OPENING = 1.35;
export const SECOND = OPENING + REEL_TIME + INTERVAL;
export const SHOW_TIME = SECOND + REEL_TIME + 1.4;

const velvet: RGB = [0.45, 0.021, 0.037], red: RGB = [0.68, 0.032, 0.021];
const gold: RGB = [0.95, 0.49, 0.13], honey: RGB = [1, 0.78, 0.39];
const wood: RGB = [0.118, 0.039, 0.029], teal: RGB = [0.038, 0.118, 0.113], black: RGB = [0.012, 0.01, 0.018];
const v = { kind: 'unit' } as const;
const screenY = 4.8;
const width = 14, height = 7;
const eye = 15.6;

function box(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, color: RGB, glow = 0) {
  g.seed = glow;
  g.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, { uv: v, color, bottom: true });
  g.seed = 0;
}

function seats(g: GeoBuilder) {
  // A raked floor. The banks curve back from the aisle on each side.
  for (let row = 0; row < 9; row++) {
    const z = 3.12 + row * 1.26, y = 0.14 + 0.299 * row;
    box(g, 0, -0.18, z, 22, y + 0.18, 1.26, wood);
    box(g, 0, y, z, 1.46, 0.012, 1.25, velvet);
    for (const s of [-1, 1]) {
      box(g, s * 0.74, y + 0.006, z, 0.032, 0.013, 1.25, gold, 0.6);
      box(g, s * 0.87, y + 0.025, z + 0.54, 0.165, 0.076, 0.04, honey, 2);
      for (let col = 0; col < 12; col++) {
        const x = s * (1.28 + col * 0.755);
        const dz = z - 0.005 * x * x;
        const high = y + 1.20;
        const cloth = scaleRgb(velvet, 0.39 + 0.115 * Math.sin(col * 624 + row * 99));
        // Curved backrest, piping around the crown and a brass seat plate.
        const at = (u: number, offset: number, a = 0) =>
          [x + u, high + offset - 1.72 * Math.max(0, Math.abs(u) - 0.16) ** 2, dz + 0.43 - u * u * 0.88 - a] as const;
        for (let k = -4; k < 4; k++) {
          const a = k * 0.087, b = (k + 1) * 0.087;
          g.quad(...at(a, -0.95, 0.14), ...at(b, -0.95, 0.14), ...at(b, -0.05), ...at(a, -0.05), [], cloth);
          g.quad(...at(a, -0.05), ...at(b, -0.05), ...at(b, 0, 0.016), ...at(a, 0, 0.016), [], scaleRgb(red, 0.67));
          g.quad(...at(a, 0, 0.016), ...at(b, 0, 0.016), ...at(b, -0.021, 0.129), ...at(a, -0.021, 0.129), [], cloth);
        }
        box(g, x, y + 0.36, dz - 0.01, 0.685, 0.13, 0.6, velvet);
        box(g, x - s * 0.37, y + 0.1, dz + 0.09, 0.074, 0.53, 0.49, wood);
        box(g, x - s * 0.37, y + 0.63, dz + 0.068, 0.084, 0.051, 0.57, teal);
        box(g, x, high - 0.198, dz + 0.411, 0.094, 0.044, 0.009, gold);
      }
    }
  }
}

// Silk swags and their two rows of braid hang outside the picture.
function canopy(g: GeoBuilder) {
  for (let i = -3; i <= 3; i++) {
    const edge = (t: number, v: number) => [i * 2.6 + t * 1.3, 8.82 + 0.45 * t * t + v, 0.77 + 0.009 * ((i + 0.5 * t) * 2.6) ** 2 + v * 0.16] as const;
    for (let k = -12; k < 12; k++) {
      const a = k / 12, b = (k + 1) / 12;
      for (let j = 0; j < 8; j++) {
        const v0 = j * 0.13, v1 = j === 7 ? 3.2 : (j + 1) * 0.13;
        g.quad(...edge(a, v0), ...edge(b, v0), ...edge(b, v1), ...edge(a, v1), [], scaleRgb(velvet, (j % 2 ? 0.65 : 1) * (1 + a * 0.35)));
      }
      g.seed = 0.23;
      g.quad(...edge(a, -0.049), ...edge(b, -0.049), ...edge(b, 0), ...edge(a, 0), [], gold);
      g.seed = 0;
    }
  }
}

function house() {
  const g = new GeoBuilder(true, true, 'no-uv');
  box(g, 0, -0.3, -0.88, 24, 15, 0.8, black);
  box(g, 0, 11, 7, 22, 0.4, 18, wood);
  box(g, 0, 0, 0.43, 21, 0.77, 2.9, wood);
  box(g, 0, 0.71, 1.82, 20, 0.053, 0.2, gold, 0.39);
  for (let i = -36; i <= 36; i++) box(g, i * 0.253, 0.48, 1.91, 0.083, 0.046, 0.012, honey, 1.45);
  for (const side of [-1, 1]) {
    for (const off of [0.085, 0.19]) {
      box(g, 0, screenY + side * (height / 2 + off), -0.044, width + off * 2, 0.033, 0.03, gold, 0.32);
      box(g, side * (width / 2 + off), 1.29 - off, -0.044, 0.033, height + off * 2, 0.03, gold, 0.32);
    }
    for (const [i, x] of [8.42, 8.96, 9.53, 10.1].entries()) {
      const z = 0.8 + i * 0.46;
      box(g, x * side, 0.77, z - 0.6, 0.61, 10.12, 1.16, i % 2 ? teal : wood);
      box(g, x * side, 0.78, z, 0.083, 10.17, 0.086, gold, 0.47);
      for (const y of [1.36, 1.51, 8.92, 9.06, 9.28]) box(g, x * side, y, z, 0.62, 0.076, 0.19, gold, 0.19);
    }
    const post = side * 8.865;
    box(g, post, 2.35, 1.61, 0.74, 5.05, 0.2, black);
    for (const direction of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        g.seed = 0.48;
        for (const top of [-1, 1]) {
          const point = (a: number) => [post + direction * (j + 1) * 0.13 * a, 4.92 + top * (0.32 + 1.24 * a + j * 0.23), 1.734] as const;
          strut(g, point(0), point(1), 0.045, gold, []);
        }
        g.seed = 0;
      }
    }
    box(g, post, 4.08, 1.788, 0.28, 1.68, 0.132, honey, 1.54);
    for (const y of [4.06, 4.22, 5.49, 5.67]) box(g, post, y, 1.798, 0.44, 0.081, 0.16, gold, 0.36);
    box(g, 10.94 * side, 0, 7, 1.1, 11.3, 18, teal);
    for (let i = 0; i < 6; i++) {
      const z = i * 2.43 + 1.16, x = side * 10.34, y = 5.62 + i * 0.25;
      box(g, x, 0.1, z, 0.14, 10.9, 2.27, wood);
      for (let j = -4; j <= 4; j++) {
        g.seed = 0.32;
        strut(g, [x - side * 0.142, y - 1.1, z], [x - side * 0.142, y + 1.29 - Math.abs(j) * 0.15, z + j * 0.26], 0.043, gold, []);
        g.seed = 0;
      }
      box(g, x - side * 0.2, y - 0.8, z, 0.26, 1.13, 0.45, honey, 2.8);
      for (const y0 of [-0.91, -0.65, 0.2, 0.31]) box(g, x - side * 0.2, y + y0, z, 0.34, 0.077, 0.51, gold);
    }
  }
  seats(g);
  canopy(g);
  return g.build();
}

function curtain() {
  const g = new GeoBuilder(true, true, 'no-uv');
  const p = (u: number, y: number) => [8.18 * u, y, 0.36 + 0.114 * Math.cos(u * 24 * Math.PI)] as const;
  for (let i = 0; i < 144; i++) {
    const a = i / 144, b = (i + 1) / 144;
    const cloth = scaleRgb(velvet, 0.68 + 0.32 * Math.cos(a * 24 * Math.PI));
    g.quad(...p(a, 1.02), ...p(b, 1.02), ...p(b, 9.53), ...p(a, 9.53), [], cloth);
    g.seed = 0.38;
    g.quad(...p(a, 0.959), ...p(b, 0.959), ...p(b, 1.02), ...p(a, 1.02), [], gold);
    g.seed = 0;
  }
  return g.build();
}


// A coarse mip of this frame supplies the reflected light on velvet and
// varnished wood. No pixel readback, shadow pass or light per seat.
function houseLights(reel: THREE.Texture) {
  return new THREE.ShaderMaterial({
    vertexColors: true, toneMapped: false,
    uniforms: { reel: { value: reel }, house: { value: 1 }, arc: { value: 0 } },
    vertexShader: `
      uniform sampler2D reel;
      uniform float house, arc;
      attribute float aSeed;
      varying vec3 lit;
      varying vec3 place;
      void main() {
        vec4 here = modelMatrix * vec4(position, 1.);
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vec3 beam = textureLod(reel, clamp(here.xy * vec2(.044, .072) + vec2(.5,.18), .15, .85), 8.).rgb;
        float bounce = max(0., dot(n, normalize(vec3(0.,4.8,.1) - here.xyz)));
        place = here.xyz;
        float seating = smoothstep(2.,4.,here.z) * (1. - smoothstep(3.8,4.3,here.y));
        float direct = (.31 + .24*n.y + .15*n.z) * (.13 + house * .95);
        float reflected = arc * (.29 + .72*bounce);
        float bulb = aSeed * (.14 + .64 * house);
        vec3 spill = direct * vec3(1.,.83,.71) + beam * reflected;
        lit = color * (spill * mix(1., .38 + .11*house, seating) + bulb * vec3(1.,.83,.62));
        gl_Position = projectionMatrix * viewMatrix * here;
      }
    `,
    fragmentShader: `
      varying vec3 lit;
      varying vec3 place;
      uniform float house;
      void main(){
        vec3 p = vec3(abs(place.x) - 8.865, place.y - 4.9, place.z - 1.8);
        float halo = exp(-2.92 * length(p * vec3(1.,.54,.88)));
        float falloff = .38 + .62*smoothstep(0.,2.4,place.y) * (1. - .85*smoothstep(7.4,10.,place.y));
        vec3 room = lit * falloff + halo * vec3(.64,.29,.058) * (.5 + .68*house);
        gl_FragColor = vec4(room, 1.);
        #include <colorspace_fragment>
      }
    `,
  });
}

export class Auditorium {
  private readonly stage = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 2, 0.1, 44);
  private readonly sheet = canvas(1600, 800);
  private readonly reel = toTexture(this.sheet[0], true, false);
  private readonly bulbs = houseLights(this.reel);
  private readonly hall = new THREE.Mesh(house(), this.bulbs);
  private readonly cloth = curtain();
  private readonly drapes = [-1, 1].map(() => new THREE.Mesh(this.cloth, this.bulbs));
  private readonly image = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: this.reel, toneMapped: false }));
  private frame = -1;
  private second = false;

  constructor() {
    this.stage.background = new THREE.Color(0x040409);
    this.image.position.y = screenY;
    this.stage.add(this.hall, this.image, ...this.drapes);
    this.reel.anisotropy = 1;
  }

  draw(renderer: THREE.WebGLRenderer, time: number, closeUp: boolean, still: boolean): void {
    const second = time >= SECOND - INTERVAL / 2;
    const t = time - (second ? SECOND : OPENING);
    const frame = Math.max(0, Math.min(24 * REEL_TIME - 1, Math.floor(24 * t)));
    if (frame !== this.frame || second !== this.second) {
      const c = this.sheet[1];
      c.save();
      (second ? crownDawn : lastBoat)(c, frame / 24);
      c.restore();
      this.frame = frame;
      this.second = second;
      this.reel.needsUpdate = true;
    }
    const opening = smoothstep(0.08, OPENING, time);
    const closing = smoothstep(SECOND + REEL_TIME, SHOW_TIME, time);
    const open = opening - closing;
    const light = open * smoothstep(0, INTERVAL / 2, Math.abs(time - SECOND + INTERVAL / 2));
    this.bulbs.uniforms.house!.value = 1 - open;
    this.bulbs.uniforms.arc!.value = light;
    this.image.material.color.setScalar(light);
    this.hall.visible = !closeUp;
    for (const [i, drape] of this.drapes.entries()) {
      const side = i === 0 ? -1 : 1;
      drape.position.x = side * 8.15;
      drape.scale.x = -side * (1 - 0.918 * (still ? 1 : open));
      drape.visible = !closeUp;
    }

    const { camera } = this;
    const zoom = closeUp ? 1 : still ? 0.84 : 0.647 + 0.198 * smoothstep(0.2, 4.2, time) * (1 - closing);
    camera.aspect = renderer.domElement.width / renderer.domElement.height;
    camera.position.set(0, closeUp ? screenY : 4.42, eye);
    camera.lookAt(0, closeUp ? screenY : 4.67, 0);
    camera.fov = 360 / Math.PI * Math.atan(Math.max(height, width / camera.aspect) / (2 * eye * zoom));
    camera.updateProjectionMatrix();
    renderer.render(this.stage, camera);
  }

  dispose(): void {
    this.reel.dispose();
    this.bulbs.dispose();
    this.hall.geometry.dispose();
    this.cloth.dispose();
    this.image.material.dispose();
    this.image.geometry.dispose();
  }
}

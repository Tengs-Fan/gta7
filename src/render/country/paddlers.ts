// One open boat shed. The club's fittings share a single vertex-colour
// mesh. All coordinates below are in the shop plan, looking out through +z.
import * as THREE from 'three';
import type { DialMark } from '../../audio/radio';
import { CLUB_BACK, CLUB_FRAME, CLUB_TOP, DRAGON_X, RADIO_DESK } from '../../world/country/pender';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { tube } from '../city/parks';
import { prism } from '../city/rooftops';
import { boxC, face, tri, type V } from './parts';
import type { Camera, CountryView } from './index';

const ink: RGB = [0.024, 0.021, 0.019], jade: RGB = [0.016, 0.34, 0.32];
const gold: RGB = [0.97, 0.51, 0.079], paper: RGB = [0.955, 0.85, 0.64];
const lacquer: RGB = [0.72, 0.038, 0.008], oxblood: RGB = [0.32, 0.023, 0.009];
const cedar: RGB = [0.53, 0.216, 0.082], oak: RGB = [0.29, 0.11, 0.053];
const steel: RGB = [0.54, 0.54, 0.49];
const floor = 0.169;
export const LAMP_ROWS = [-2.1, -5.72, -9.34];
export const LAMP_SPACING = [-3.87, 0.23, 4.34];
const up: V = [0, 1, 0];

function bead(g: GeoBuilder, x: number, y: number, z: number, r: number, tint: RGB) {
  prism(g, x, z, r * 0.32, r, y - r, y - r * 0.35, 10, tint, false);
  prism(g, x, z, r, r, y - r * 0.35, y + r * 0.35, 10, tint, false);
  prism(g, x, z, r, r * 0.32, y + r * 0.35, y + r, 10, tint);
}

function dragon(g: GeoBuilder) {
  const x = DRAGON_X;
  // A carved jaw, two rows of teeth, gilt antlers and swept cheek fins.
  tube(g, [x, 0.83, -3.47], [x, 1.71, -2.56], 0.21, 0.24, 10, lacquer);
  bead(g, x, 1.67, -2.54, 0.39, jade);
  tube(g, [x, 1.59, -2.47], [x, 1.71, -1.88], 0.255, 0.21, 9, lacquer);
  bead(g, x, 1.71, -1.88, 0.21, lacquer);
  tube(g, [x, 1.44, -2.51], [x, 1.31, -1.83], 0.123, 0.073, 7, gold);
  for (const s of [-1, 1]) {
    const q = (u: number, y: number, z: number): V => [x + s * u, y, z];
    const side: V = [s, 0, 0];
    face(g, q(0.18, 1.37, -2.46), q(0.205, 1.28, -1.825), q(0.197, 1.36, -1.81), q(0.21, 1.52, -2.46), side, lacquer);
    for (let i = 0; i < 6; i++) {
      const z = -1.94 - i * 0.083;
      tri(g, q(0.2, 1.61 - i * 0.02, z), q(0.21, 1.61 - i * 0.02, z - 0.075),
        q(0.2, i ? 1.44 : 1.38, z - 0.051), side, paper);
    }
    bead(g, x + 0.31 * s, 1.79, -2.3, 0.134, gold);
    bead(g, x + 0.329 * s, 1.79, -2.24, 0.097, paper);
    bead(g, x + 0.354 * s, 1.8, -2.184, 0.055, ink);
    bead(g, x + 0.11 * s, 1.83, -1.766, 0.05, ink);
    tube(g, q(0.21, 1.97, -2.65), q(0.46, 2.28, -2.99), 0.088, 0.053, 7, gold);
    tube(g, q(0.46, 2.28, -2.99), q(0.45, 2.43, -3.17), 0.056, 0.007, 7, gold);
    tube(g, q(0.41, 2.24, -2.95), q(0.55, 2.38, -2.85), 0.045, 0.006, 6, gold);
    for (let j = 0; j < 5; j++) {
      const y = 1.48 + j * 0.12;
      const a = q(0.29, y, -2.47), b = q(0.67, y + 0.21, -3.23), c = q(0.23, y + 0.16, -2.78);
      tri(g, a, b, c, side, j % 2 ? lacquer : gold);
      tri(g, a, b, c, [-s, 0, 0], oxblood);
    }
    const whisker: V[] = [q(0.14, 1.74, -1.82), q(0.38, 1.79, -1.58), q(0.54, 1.97, -1.6), q(0.65, 2.01, -1.71)];
    for (let i = 1; i < whisker.length; i++) tube(g, whisker[i - 1], whisker[i], 0.021, i === 3 ? 0.004 : 0.021, 5, gold);
  }
}

function boat(g: GeoBuilder) {
  const x = DRAGON_X;
  for (const z of [-4.12, -8.69]) {
    boxC(g, x - 0.92, floor, z - 0.15, x + 0.92, 0.29, z + 0.15, oak);
    for (const s of [-1, 1]) tube(g, [x, 0.19, z], [x + 0.84 * s, 0.77, z], 0.082, 0.082, 6, cedar);
  }
  // Rocker in the keel, a flared gunwale and overlapping scales in the paint.
  const rail = (t: number, side: number, h: number): V => {
    const a = t * 2 - 1, width = 0.87 * Math.sqrt(1.03 - a * a);
    return [x + side * width * (0.63 + 0.37 * h), 0.42 + 0.68 * h + 0.31 * a ** 4, -3.08 - 7.13 * t];
  };
  const sections = 24;
  for (let j = 0; j < sections; j++) {
    const t = j / sections, u = (j + 1) / sections, m = (t + u) / 2;
    face(g, rail(t, -1, 0.04), rail(t, 1, 0.04), rail(u, 1, 0.04), rail(u, -1, 0.04), up, oak);
    for (const s of [-1, 1]) {
      const side: V = [s, 0, 0];
      face(g, rail(t, s, 0), rail(u, s, 0), rail(u, s, 1), rail(t, s, 1), [-s, 0, 0], cedar);
      for (const [lo, hi, color] of [[0, 0.27, oxblood], [0.27, 0.34, gold], [0.34, 0.84, jade], [0.84, 1, lacquer]] as const) {
        face(g, rail(t, s, lo), rail(u, s, lo), rail(u, s, hi), rail(t, s, hi), side, color);
      }
      tri(g, rail(t, s * 1.01, 0.84), rail(u, s * 1.01, 0.84), rail(m, s * 1.016, 0.46), side, j % 2 ? gold : paper);
      tube(g, rail(t, s, 1), rail(u, s, 1), 0.04, 0.04, 5, gold);
    }
    if (j > 3 && j % 3 === 2) {
      const [right, y, z] = rail(m, 0.95, 0.83);
      boxC(g, x - (right - x), y - 0.06, z - 0.115, right, y, z + 0.115, cedar, true);
    }
  }
  // Tacked hide drum behind the head.
  prism(g, x, -3.96, 0.28, 0.34, 0.89, 1.37, 14, lacquer);
  prism(g, x, -3.96, 0.34, 0.3, 1.37, 1.46, 14, paper);
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI / 7;
    bead(g, x + Math.cos(a) * 0.332, 1.35, -3.96 + Math.sin(a) * 0.332, 0.018, gold);
  }
  for (const s of [-1, 1]) tube(g, [x - 0.31, 1.494, -3.96 + s * 0.16], [x + 0.2, 1.5, -3.96 - s * 0.13], 0.019, 0.026, 6, oak);
  dragon(g);
}

function soundDesk(g: GeoBuilder) {
  const desk = RADIO_DESK, c = (desk.minX + desk.maxX) / 2;
  boxC(g, desk.minX, 0.26, desk.minZ, desk.maxX, 1.064, desk.maxZ, oak, true);
  boxC(g, desk.minX - 0.043, 1.04, desk.minZ, desk.maxX + 0.043, 1.12, desk.maxZ + 0.04, cedar);
  boxC(g, desk.minX + 0.2, floor, desk.minZ + 0.1, desk.maxX - 0.2, 0.27, desk.maxZ - 0.1, ink);
  // Sleeves filed by colour in open wooden cubbies.
  for (let k = 0; k < 5; k++) {
    const x = desk.minX + 0.064 + 0.89 * k;
    boxC(g, x, 0.34, -8.82, x + 0.82, 0.975, -8.805, ink);
    const colours = [jade, lacquer, oxblood, paper, ink, gold, cedar];
    for (let i = 0; i < 15; i++) {
      const u = x + 0.011 + i * 0.053;
      const tint = colours[(3 * k + i * 4 + Math.floor(i / 3)) % colours.length];
      boxC(g, u, 0.34, -8.813, u + 0.044, 0.828 + Math.cos(i * 7 + k) * 0.042, -8.766, scaleRgb(tint, 0.65));
    }
  }
  // Walnut speakers, brass speaker surrounds and recessed dark paper cones.
  for (const s of [-1, 1]) {
    const x = c + 1.796 * s;
    boxC(g, x - 0.376, 1.12, -9.73, x + 0.376, 2.1, -9.15, cedar);
    boxC(g, x - 0.341, 1.16, -9.16, x + 0.341, 2.055, -9.13, ink);
    for (const [y, radius] of [[1.475, 0.275], [1.905, 0.114]]) {
      const cone = (za: number, zb: number, a: number, b: number, color: RGB) =>
        tube(g, [x, y, za], [x, y, zb], a * radius, b * radius, 20, color);
      cone(-9.13, -9.088, 1, 0.95, gold);
      cone(-9.088, -9.078, 0.95, 0.834, oak);
      cone(-9.078, -9.121, 0.834, 0.25, [0.087, 0.082, 0.07]);
      cone(-9.121, -9.062, 0.25, 0.001, ink);
    }
  }
  boxC(g, c - 0.97, 1.12, -9.65, c + 0.97, 1.78, -8.887, oak);
  boxC(g, c - 0.922, 1.164, -8.89, c + 0.922, 1.73, -8.87, gold);
  for (const x of [c - 0.813, c + 0.813]) {
    tube(g, [x, 1.46, -8.87], [x, 1.46, -8.77], 0.093, 0.093, 16, ink);
    tube(g, [x, 1.46, -8.77], [x, 1.46, -8.763], 0.083, 0.001, 16, steel);
  }
  // A record on the platter and the tonearm at its outer edge.
  prism(g, c - 0.2, -9.26, 0.34, 0.34, 1.78, 1.819, 22, steel);
  prism(g, c - 0.2, -9.26, 0.318, 0.318, 1.819, 1.841, 22, ink);
  prism(g, c - 0.2, -9.26, 0.114, 0.114, 1.841, 1.85, 16, lacquer);
  tube(g, [c + 0.52, 1.876, -9.47], [c + 0.088, 1.867, -9.18], 0.019, 0.017, 6, steel);
  prism(g, c + 0.52, -9.47, 0.076, 0.068, 1.78, 1.91, 10, ink);
}

function fitOut(g: GeoBuilder) {
  // Stagger the joins. Leave a narrow brass sill at pavement height.
  const plank = (x: number, front: number, back: number, tone: RGB) => {
    // The light and the boat's shadow vary along the length of each board.
    for (let z = front; z > back; z -= 0.45)
      g.flat(x, Math.max(back, z - 0.45), x + 0.268, z, floor, { kind: 'unit' }, tone);
  };
  for (let i = 0; i < 44; i++) {
    const x = i * 12 / 44 - 6;
    for (let j = 0; j < 4; j++) {
      const z = -2.7 * j - 0.76 * (i % 3);
      const tone = scaleRgb(cedar, 0.69 + 0.1 * Math.sin(22.8 * i + j * 3.7));
      plank(x, z - 0.009, Math.max(CLUB_BACK, z - 2.7), tone);
    }
    if (i % 3) plank(x, 0, -0.76 * (i % 3), cedar);
    else plank(x, -10.81, CLUB_BACK, oak);
  }
  boxC(g, -3.1, 0.14, -0.2, 3.1, 0.177, 0.008, gold);
  for (const z of [-0.51, -2.1, -3.91, -5.72, -7.53, -9.34, -11.08]) {
    boxC(g, -6, 3.594, z - 0.102, 6, CLUB_TOP, z + 0.102, oak, true);
    for (const x of [-5.865, 5.865]) boxC(g, x - 0.124, 0.17, z - 0.068, x + 0.124, 3.62, z + 0.068, cedar);
  }
  for (let i = 0; i < 16; i++) {
    const x = i * 0.75 - 6;
    boxC(g, x, 3.81, CLUB_BACK, x + 0.736, CLUB_TOP, 0, [0.45, 0.335, 0.21], true);
  }
  for (const x of [-5.85, 5.85]) {
    boxC(g, x - 0.14, 0.166, CLUB_BACK, x + 0.14, 0.34, -0.06, oak);
    boxC(g, x - 0.15, 1.04, CLUB_BACK, x + 0.15, 1.103, -0.06, gold);
  }
  // The paddle rack stands behind the long bench.
  boxC(g, 5.36, 0.54, -7.68, 5.97, 0.68, -2.68, cedar, true);
  for (const z of [-3, -5.18, -7.35]) boxC(g, 5.42, floor, z - 0.078, 5.9, 0.56, z + 0.078, oak);
  for (let j = 0; j < 10; j++) {
    const z = -2.35 - j * 0.635, x = 5.644;
    tube(g, [x, 1.34, z], [x, 3.03, z], 0.035, 0.027, 6, paper);
    tube(g, [x, 3.03, z - 0.097], [x, 3.03, z + 0.097], 0.036, 0.036, 6, ink);
    face(g, [x - 0.04, 1.16, z - 0.126], [x - 0.04, 1.16, z + 0.126],
      [x - 0.04, 1.92, z + 0.112], [x - 0.04, 1.92, z - 0.112], [-1, 0, 0], [gold, lacquer, jade, paper][j % 4]);
    for (const y of [1.32, 1.49]) boxC(g, x - 0.056, y, z - 0.127, x + 0.01, y + 0.056, z + 0.127, ink);
  }
  soundDesk(g);
  boat(g);
}

/** Bake the nine shades into the vertex colours. No point lights, new
 * texture maps or material variants per fixture. */
function lightRoom(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), c = geo.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let lux = 0.206 + n.getY(i) * 0.068;
    for (const u of LAMP_SPACING) for (const v of LAMP_ROWS) {
      const dx = u - x, dy = 3.14 - y, dz = v - z;
      const fall = dx * dx + dy * dy + dz * dz + 0.32;
      const cosine = (dx * n.getX(i) + dy * n.getY(i) + dz * n.getZ(i)) / Math.sqrt(fall);
      lux += (0.11 + Math.max(0, cosine)) * 2.35 / fall;
    }
    if (Math.abs(y - floor) < 0.001) {
      const hull = ((x - DRAGON_X) / 1.04) ** 2 + ((z + 6.42) / 4.38) ** 4;
      const foot = Math.hypot(Math.max(0, Math.abs(x - 2.66) - 2.18), Math.max(0, Math.abs(z + 9.34) - 0.48));
      const wall = Math.min(z - CLUB_BACK, 6 - Math.abs(x));
      lux *= (1 - 0.82 * Math.exp(-hull)) * (1 - 0.86 * Math.exp(-3 * foot)) * (1 - 0.67 * Math.exp(-2 * wall));
    }
    c.setXYZ(i, c.getX(i) * lux, c.getY(i) * lux * 0.86, c.getZ(i) * lux * 0.72);
  }
}

export function buildClubhouse(view: Pick<CountryView, 'moving' | 'clubTuning'>) {
  const g = new GeoBuilder(true, false, 'no-uv');
  fitOut(g);
  // Put the needle in the same draw as the set. A retune moves just four
  // vertices up to the FM scale or down to AM. Off parks it behind the dial.
  const needle = g.vertexCount;
  face(g, [2.7, 1.47, -8.9], [2.73, 1.47, -8.9], [2.73, 1.66, -8.9], [2.7, 1.66, -8.9],
    [0, 0, 1], [2.62, 0.23, 0.02]);
  const geo = g.build();
  lightRoom(geo);
  geo.deleteAttribute('normal');
  const positions = geo.getAttribute('position') as THREE.BufferAttribute;
  const gear = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  gear.name = 'paddlers-club';
  gear.rotation.y = CLUB_FRAME.rot;
  gear.position.set(CLUB_FRAME.x, 0, CLUB_FRAME.z);
  gear.visible = false;
  view.moving.add(gear);
  let previous: DialMark | undefined;
  return (_night: number, _time: number, _sim: unknown, camera: Camera) => {
    gear.visible = Math.abs(camera.x - CLUB_FRAME.x) < 72 && Math.abs(camera.z - CLUB_FRAME.z) < 72;
    if (!gear.visible) return;
    const mark = view.clubTuning?.();
    if (mark === previous) return;
    previous = mark;
    const x = 2.21 + (mark?.fraction ?? 0) * 1.06, y = mark?.am ? 1.25 : 1.47;
    for (let j = 0; j < 4; j++) {
      positions.setXYZ(needle + j, x + (j === 1 || j === 2 ? 0.026 : 0), y + (j > 1 ? 0.217 : 0), mark ? -8.843 : -8.9);
    }
    positions.addUpdateRange(3 * needle, 12);
    positions.needsUpdate = true;
  };
}

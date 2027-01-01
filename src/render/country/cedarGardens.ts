// Cedar Harbour. Open grass between the streets, with pockets of coastal planting round the pines.
// Three road crossings lead to Kiln Point. The service lane runs on to Glass Gap.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { PILOT_TRAILS, pilotCover, pilotGround, pilotSlope } from '../../world/country/pilotRock';
import { frameAt, worldX, worldZ } from '../../world/frame';
import { lineLength, pointsOn } from '../../world/outline';
import { PASS_ROCK_VARIANTS, type PassRock } from '../../world/country/hills';
import { Flats } from '../city/flats';
import { GeoBuilder } from '../geo';
import { canvas, radialTexture } from '../textures/misc';
import { boulders, rockMaterial } from './hills';
import type { CountryView } from './index';
import { STRAND_TURF, SHORE_TREES } from '../../world/country/sunset';
import { INLET_LAWNS } from '../../world/country/inletRow';
import { swayOnWind } from './lake';

const TAU = 2 * Math.PI;
const TURF = CURB_H + 0.005;
const BED = TURF + 0.014;
const WEST = -3636, EAST = -3620;

function turf(view: CountryView): void {
  const { ground, wet } = view.city;
  const grass = new Flats(ground.tile('grass'));
  // A strip can flare at one end. Count from its four sides for the worn edge in the lawn shader.
  function strip(left: number, right: number, top: number, bottom: number, topRight = top, bottomRight = bottom): void {
    const n = top === topRight && bottom === bottomRight ? 1 : 12;
    const side = (t: number) => {
      const x = lerp(left, right, t), turn = smoothstep(0, 1, t);
      const a = lerp(top, topRight, turn), b = lerp(bottom, bottomRight, turn);
      const corner = (z: number) => ({ x, z, a: [x - left - 0.1, right - x - 0.1, z - a - 0.1, b - z - 0.1] });
      return [corner(a), corner(b)] as const;
    };
    for (let i = 0; i < n; i++) {
      const [a, b] = side(i / n), [c, d] = side((i + 1) / n);
      grass.face([a, c, d, b], TURF);
    }
  }
  // Leave the road through to Raven Head and the approach to the inlet clear.
  for (const [minX, maxX, maxZ] of INLET_LAWNS) strip(minX, maxX, -24, maxZ);
  strip(WEST, -3619, 225, 252);
  strip(-3597, -3513, 225, 252);
  strip(-3503, -3419, 225, 252);
  strip(-3397, -3319, 225, 252);
  strip(-3297, -3271, 225, 252);
  strip(WEST, EAST, 132, 206, 132, 209);
  strip(WEST, EAST, 211, 225, 213, 225);
  for (const rows of STRAND_TURF) {
    const left = rows.at(-1)![0], right = rows[0][0];
    const chord = ([x, top, bottom]: readonly [number, number, number]) => {
      const edge = (z: number) => ({ x, z, a: [x - left, right - x, z - top, bottom - z] });
      return [edge(top), edge(bottom)] as const;
    };
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = chord(rows[i - 1]!), [c, d] = chord(rows[i]!);
      grass.face([a, b, d, c], TURF);
    }
  }
  const mat = ground.material('grass');
  // Short turf scatters a grazing sun across the blades. Keep the soil's wet response in rain.
  mat.roughnessMap = null;
  mat.normalScale.multiplyScalar(0.45);
  mat.color.multiply(new THREE.Color(0.89, 0.79, 0.86));
  view.add(grass.build(), ground.patch(wet.patch(mat, true), 'grass'), { name: 'cedar-lawn', split: false });
}

// One cutout sheet, a frond for the sword ferns, two grasses, lupines, fireweed, daisies and poppies.
const S = 256, H = 384, COLUMNS = 7;
function leaves(): THREE.CanvasTexture {
  const [sheet, c] = canvas(S * COLUMNS, H);
  const rng = new Rng(0x3ef1);
  function line(x: number, y: number, a: number, b: number, color: string, width: number): void {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(a, b);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function petal(x: number, y: number, rx: number, ry: number, tilt: number, color: string): void {
    c.beginPath();
    c.ellipse(x, y, rx, ry, tilt, 0, TAU);
    c.fillStyle = color;
    c.fill();
  }

  line(128, H, 128, 6, '#9bb036', 5);
  for (let i = 0; i < 24; i++) for (const s of [-1, 1]) {
    const base = 340 - i * 13.6 + s * 2;
    const w = s * (19 + 92 * Math.sin((i + 5) / 29 * Math.PI) ** 0.72) * rng.range(0.86, 1);
    const h = 21 + 0.24 * Math.abs(w);
    c.beginPath();
    c.moveTo(128, base);
    c.quadraticCurveTo(128 + w * 0.5, base - 3, 128 + w, base - h);
    c.quadraticCurveTo(128 + w * 0.3, base - h * 0.75, 128, base - 14);
    c.fillStyle = rng.pick(['#608453', '#47724b', '#698957', '#789453']);
    c.fill();
    line(128, base - 6, 128 + 0.9 * w, base - h + 4, '#80a54a', 1.8);
  }
  for (let k = 1; k < COLUMNS; k++) {
    c.save();
    c.translate(k * S, 0);
    const straw = k === 2;
    const green = straw ? ['#af9d71', '#afa578', '#999063'] : ['#416247', '#5a7753', '#808f5f', '#889667'];
    for (let j = 0; j < (k <= 2 ? 105 : 52); j++) {
      const x = rng.range(112, 144), t = rng.range(7, S - 7);
      const y = rng.range(k <= 2 ? 67 : 190, H - 36);
      const bend = rng.range(16, 103);
      c.beginPath();
      c.moveTo(x - 2, H);
      c.quadraticCurveTo(0.4 * x + 0.6 * t, y - bend, t, y);
      c.quadraticCurveTo(0.4 * x + 0.6 * t + 2, y - bend + 8, x + 3, H);
      c.fillStyle = rng.pick(green);
      c.fill();
    }
    for (let j = 0; j < (k === 1 ? 5 : k === 2 ? 12 : 6); j++) {
      const x = rng.range(31, S - 31), y = rng.range(23, 170);
      const foot = rng.range(112, 144);
      line(foot, H, x, y, rng.pick(green), k <= 2 ? 1.8 : 2.7);
      if (k <= 2) {
        for (let i = 0; i < 11; i++) petal(x + i * (foot - x) / 84, y + i * 3.6, 1.65, 6, i % 2 ? 0.45 : -0.45, straw ? '#dcc37a' : '#a7b067');
        continue;
      }
      for (let i = 0; i < 5; i++) {
        const t = 0.46 + i * 0.097;
        const s = i % 2 ? -1 : 1;
        petal(x + (foot - x) * t + 9 * s, y + (H - y) * t, 6, 22, s * 0.73, rng.pick(green));
      }
      if (k <= 4) {
        const colors = k === 3 ? ['#585897', '#8471bc', '#b5abec', '#6a548e'] : ['#9e4164', '#c55d7d', '#e69dab', '#ab4062'];
        for (let i = 0; i < 27; i++) {
          const side = (i % 2 ? -1 : 1) * rng.range(0.5, 1);
          const a = x + (foot - x) * i * 3.1 / (H - y) + side * (2 + i * 0.33);
          petal(a, y + i * 3.1, 2.8 + i * 0.102, 5.7, -side, rng.pick(colors));
        }
      } else {
        for (let i = 0; i < 10; i++) {
          const a = i * TAU / 10;
          petal(x + Math.sin(a) * 9, y + Math.cos(a) * 7, k === 5 ? 3.7 : 6.8, 9, -a, k === 5 ? '#fffde4' : '#ff9f20');
        }
        petal(x, y, 6.5, 5, 0, k === 5 ? '#ed951c' : '#973a0d');
      }
    }
    c.restore();
  }
  const shade = c.createLinearGradient(0, 0.25 * H, 0, H);
  shade.addColorStop(0, 'rgba(14,21,9,0)');
  shade.addColorStop(1, 'rgba(52,56,28,0.68)');
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = shade;
  c.fillRect(0, 0, sheet.width, H);
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function bark(): THREE.CanvasTexture {
  const [sheet, c] = canvas(256, 256);
  const rng = new Rng(0x673f);
  c.fillStyle = '#3d2e25';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3500; i++) {
    c.beginPath();
    c.ellipse(rng.range(0, 256), rng.range(0, 256), rng.range(1, 7), rng.range(0.6, 2), rng.range(0, Math.PI), 0, TAU);
    c.fillStyle = rng.pick(['#655040', '#46332a', '#755739', '#402d1f', '#35281d', '#2d2216']);
    c.fill();
  }
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

export function buildCedarGardens(view: CountryView): void {
  turf(view);
  if (view.software) return;
  const rng = new Rng(0x64ca);
  // The three gardens share one wind-driven leaf atlas. Keep separate cells
  // so an island plant is never submitted for a view of the city beds.
  const harbour = new GeoBuilder(true), beach = new GeoBuilder(true), island = new GeoBuilder(true), troughs = new GeoBuilder(true);
  let plants = harbour;
  const mulch = new Flats(1.8, [['color', 3]]);
  const shade = new Flats(1, [['color', 4]]);
  const rocks: PassRock[] = [];

  // Soft contact under each crown and stone. A dark centre fades out before it meets the lawn.
  function shadow(x: number, z: number, radius: number, opacity: number): void {
    const corner = (u: number, v: number) => ({
      x: x + (2 * u - 1) * radius, z: z + (1 - 2 * v) * radius,
      a: [0.007, 0.005, 0.003, opacity], uv: [u, v] as const,
    });
    shade.face([corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)], BED + 0.004);
  }

  function tuft(x: number, z: number, size: number, k: number, y = TURF, shadeRoot = true): void {
    const yaw = rng.range(0, Math.PI);
    const h = size * rng.range(0.84, 1.16);
    const tone = rng.range(0.52, 0.88);
    for (const a of [yaw, yaw + Math.PI / 2]) {
      const dx = Math.cos(a) * size * 0.61;
      const dz = Math.sin(a) * size * 0.61;
      const l = k / COLUMNS, r = (k + 1) / COLUMNS;
      // The two fans lean away from one another at the tips and narrow where they meet the soil.
      const tx = x + dz * 0.32, tz = z - dx * 0.32;
      plants.quad(x - dx * 0.72, y, z - dz * 0.72, x + dx * 0.72, y, z + dz * 0.72, tx + dx, y + 0.014 + h, tz + dz, tx - dx, y + 0.014 + h, tz - dz,
        [l, 0, r, 0, r, 1, l, 1], [tone, tone, tone]);
    }
    if (shadeRoot) shadow(x, z, size * 0.65, 0.61);
  }

  // Each frond arches away from the root in its own plane. Its tip droops over the lower ring of leaves.
  function fern(x: number, z: number, y = TURF): void {
    const phase = rng.range(0, TAU);
    const size = rng.range(0.58, 0.97);
    for (let j = 0; j < 9; j++) {
      const a = phase + j * 2.4;
      const dx = Math.cos(a), dz = Math.sin(a);
      const width = size * rng.range(0.10, 0.15);
      const span = size * rng.range(0.66, 1) * (j < 6 ? 1 : 0.62);
      const h = rng.range(0.65, 0.95) * size;
      const point = (t: number, s: number): [number, number, number] => [
        x + dx * span * t - dz * width * s,
        y + h * t * (1.65 - t * (j < 6 ? 1.25 : 0.79)),
        z + dz * span * t + dx * width * s,
      ];
      const tone = rng.range(0.38, 0.78);
      for (let i = 0; i < 3; i++) {
        const u = i / 3, v = (i + 1) / 3;
        plants.quad(...point(u, -1), ...point(u, 1), ...point(v, 1), ...point(v, -1),
          [0, u, 1 / COLUMNS, u, 1 / COLUMNS, v, 0, v], [tone, tone, tone]);
      }
    }
    if (y === TURF) shadow(x, z, size * 0.93, 0.74);
  }

  function bed(x: number, z: number, rx: number, rz: number, bloom: number, pine: boolean): void {
    const phase = rng.range(0, TAU);
    const edge = (t: number) => 1 + 0.12 * Math.sin(3 * t + phase) + 0.05 * Math.cos(5 * t - phase) + 0.03 * Math.sin(11 * t);
    const rim = (t: number) => ({ x: x + rx * edge(t) * Math.cos(t), z: z + rz * edge(t) * Math.sin(t), a: [0.82, 0.83, 0.74] });
    const center = { x, z, a: [0.35, 0.32, 0.27] };
    for (let i = 0; i < 36; i++) mulch.face([center, rim(i * TAU / 36), rim((i + 1) * TAU / 36)], BED);
    if (pine) shadow(x, z, 1.9, 0.72);
    const out = (t: number, r: number) => [x + rx * edge(t) * r * Math.cos(t), z + rz * edge(t) * r * Math.sin(t)] as const;
    let rock: PassRock | undefined;
    if (!pine || rng.chance(0.62)) {
      const [a, b] = out(phase, 0.53);
      const size = rng.range(0.60, 0.9);
      rock = { x: a, z: b, y: BED, size, yaw: phase, variant: rng.int(0, PASS_ROCK_VARIANTS - 1), tint: rng.next() };
      rocks.push(rock);
      shadow(a, b, size * 1.22, 0.83);
    }
    // Drifts of a single flower species run along the outside of the bed, with grass and ferns behind.
    const count = Math.ceil((pine ? 4.7 : 7.8) * rx * rz);
    for (let i = 0; i < count; i++) {
      const t = rng.range(0, TAU);
      const r = Math.sqrt(rng.range(0.03, 0.93));
      const [a, b] = out(t, r);
      if (rock && Math.hypot(rock.x - a, rock.z - b) < rock.size * 1.12) continue;
      const k = r > 0.55 && Math.cos(t * 2 + phase) > 0.26 ? bloom : rng.chance(0.27) ? 2 : 1;
      tuft(a, b, rng.range(0.43, 0.89) * (k === bloom ? 1.13 : 1), k);
    }
    // Short fescue feathers the bed into the turf.
    for (let i = 0; i < 28; i++) tuft(...out(rng.range(0, TAU), rng.range(0.84, 1.04)), rng.range(0.15, 0.38), 1);
    for (const turn of [2.15, 4.3]) fern(...out(phase + turn, 0.47));
  }

  for (const p of view.world.layout.props) {
    if (p.kind !== 'pine' || p.x <= WEST || p.x >= -3271 || p.z <= -24 || p.z >= 252) continue;
    const bloom = rng.int(3, 6);
    if (p.x === -3628) bed(p.x, p.z, 2.72, rng.range(3.1, 4.1), bloom, true);
    else bed(p.x, p.z, rng.range(3.4, 4.7), rng.range(2.4, 3.5), bloom, true);
  }
  SHORE_TREES.forEach(([x, z], i) => {
    if (i % 3 === 1) bed(x, z, 2.1, 2.32, 3 + i % 4, true);
  });
  // Smaller drifts, set back from the two road openings. They leave the lawns between them walkable.
  bed(-3517.8, -19.3, 3.2, 1.85, 3, false);
  bed(-3498.2, -19.8, 3.2, 2.1, 5, false);
  bed(-3324, 229, 3.1, 1.8, 4, false);
  bed(-3292, 229.7, 3.1, 1.9, 6, false);
  for (const [x, z] of [[-3596, -20], [-3458, -20], [-3406, -19.5], [-3343, -18], [-3579, 230], [-3526, 246], [-3459, 231], [-3391, 245]]) {
    bed(x, z, rng.range(3.8, 5.5), rng.range(1.4, 2.2), rng.int(3, 6), false);
  }
  // Low grass spills out of the shade in short arcs, without a continuous border along the kerb.
  for (const z of [143, 175, 197]) {
    const x = rng.pick([-3623.5, -3632.5]);
    for (let i = 0; i < 42; i++) {
      const d = rng.range(-3.5, 3.5);
      tuft(x + 0.14 * d * d + rng.range(-0.8, 0.8), z + d, rng.range(0.18, 0.49), rng.chance(0.22) ? 2 : 1);
    }
  }

  // What grows in the troughs and the raised beds on the pavements (streetFurniture.ts): fescue, with one flower to each.
  plants = troughs;
  for (const p of view.world.streetFurniture) {
    if (p.kind !== 'planter' && p.kind !== 'bed') continue;
    const [hx, hz, n, y] = p.kind === 'bed' ? [2.2, 0.66, 20, CURB_H + 0.45] : [0.92, 0.2, 7, CURB_H + 0.48];
    const f = frameAt(0, 0, p.x, p.z, p.rot);
    const bloom = 3 + Math.floor(p.hash * 4);
    for (let i = 0; i < n; i++) {
      const u = (((i + 0.5) / n) * 2 - 1) * hx, w = rng.range(-hz, hz);
      const k = i % 3 === 1 ? bloom : rng.chance(0.3) ? 2 : 1;
      tuft(worldX(f, u, w), worldZ(f, u, w), rng.range(0.34, 0.58) * (p.kind === 'bed' ? 1.25 : 1), k, y, false);
    }
  }

  plants = beach;
  // Perennial drifts at the foot of the beach palms use the same leaf sheet
  // and near-only cells. The lawn under the trees already has contact shade.
  for (const [x, z, rx, rz, bloom] of [
    [-3720, 805, 2.85, 6.6, 5], [-3720.8, 829.7, 2.58, 9.1, 4], [-3706, 960, 1.91, 5.5, 6],
    [-3718, 982, 3.8, 8.2, 4], [-3713.1, 1006, 4.8, 8.3, 3], [-3707.5, 1021.5, 2.9, 2.4, 5],
  ] as const) {
    const phase = rng.range(0, TAU);
    for (let i = 0; i < rx * rz * 6; i++) {
      const angle = rng.range(0, TAU), k = Math.sqrt(rng.next());
      const drift = Math.sin(angle * 3 + phase) + Math.cos(5 * k + phase);
      if (drift < -0.36) continue;
      tuft(x + k * rx * Math.cos(angle), z + k * rz * Math.sin(angle), rng.range(0.26, 0.64) * (1.32 - k * 0.44),
        drift > 0.63 ? bloom : rng.chance(0.31) ? 2 : 1, TURF + 0.012, false);
    }
  }
  plants = island;
  // Clumps of sword ferns along the damp island paths. Lupines catch the
  // light where the pines thin out above the eastern cove and at the light.
  for (const path of PILOT_TRAILS) {
    const at = pointsOn(path), length = lineLength(path);
    for (let s = 0; s < length; s += rng.range(0.64, 1.43)) {
      const q = at(s);
      const side = rng.chance(0.5) ? 1 : -1;
      const span = rng.range(2.12, 5.9) * side;
      const x = q.x + q.dz * span, z = q.z - q.dx * span;
      const flower = z > 385 || x > -3996;
      for (let i = 0; i < 7; i++) {
        const u = x + rng.range(-1.16, 1.16), v = z + rng.range(-1.16, 1.16);
        const y = pilotGround(u, v);
        if (y <= 0 || pilotCover(u, v).trail < 0.15 || pilotSlope(u, v).slope > 0.69) continue;
        if (i === 0 && !flower) fern(u, v, y - 0.052);
        else {
          const kind = flower && rng.chance(0.46) ? (s % 18 < 10 ? 3 : 4) : rng.chance(0.33) ? 2 : 1;
          tuft(u, v, rng.range(0.29, 0.87), kind, y - 0.058, false);
        }
      }
    }
  }

  const chips = bark();
  view.city.kitTextures.push(chips);
  view.add(mulch.build(), view.city.wet.patch(new THREE.MeshStandardMaterial({ map: chips, roughness: 1, vertexColors: true }), true),
    { name: 'cedar-bark', split: false });
  const contact = radialTexture((d) => (1 - d * d) ** 3, 64);
  view.city.kitTextures.push(contact);
  view.add(shade.build(), new THREE.MeshBasicMaterial({ map: contact, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    { name: 'cedar-roots', split: false, receive: false });
  view.add(boulders(rocks), rockMaterial(view), { name: 'cedar-stones', split: false });
  const map = leaves();
  view.city.kitTextures.push(map);
  const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4 });
  swayOnWind(mat, view.city.wind, 1.4);
  for (const [builder, name] of [[harbour, 'cedar-plants'], [beach, 'alder-plants'], [island, 'pilot-plants'], [troughs, 'street-plants']] as const) {
    const geometry = builder.build();
    const pos = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), color = geometry.getAttribute('color');
    const sway = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const nx = normal.getX(i) * 0.56, nz = normal.getZ(i) * 0.56;
      const y = 1 / Math.hypot(nx, 1, nz);
      normal.setXYZ(i, nx * y, y, nz * y);
      const floor = builder === island ? pilotGround(pos.getX(i), pos.getZ(i)) : builder === beach ? TURF + 0.012 : builder === troughs ? CURB_H + 0.46 : TURF;
      const tone = color.getX(i) * (0.74 + 0.26 * smoothstep(floor, floor + 0.35, pos.getY(i)));
      color.setXYZ(i, tone, tone, tone);
      sway[i] = Math.max(0, pos.getY(i) - floor);
    }
    geometry.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
    view.addFlowers(geometry, mat, 'tussock', name);
  }
}

// The waxed canvas bags of Not One Postcard. Waterline at zero, the two
// faces of the mail pouch to ±z, the handle and brass seal on the rolled top.
import * as THREE from 'three';
import { salvageTargets } from '../../sim/letters/salvage';
import { trackedMail } from '../../sim/letters/state';
import type { ViewState } from '../../sim/viewState';
import { WATER_Y } from '../../world/constants';
import { LAKE_CENTRE } from '../../world/country';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { strut, texel } from '../setPieceModels';
import type { Camera, CountryView } from './index';
import { boxC, face, tri, type V } from './parts';

const VERMILION: RGB = [0.87, 0.026, 0.016];
const OXBLOOD: RGB = [0.29, 0.014, 0.012];
const RUBBER: RGB = [0.028, 0.019, 0.018];
const BRASS: RGB = [0.78, 0.41, 0.084];
const TAPE: RGB = [1, 0.73, 0.24];
const PAPER: RGB = [1, 0.92, 0.72];
const UP: V = [0, 1, 0];
const TAU = Math.PI * 2;

/** Height, half length, half girth and colour of the cloth above this seam. */
const sections = [
  [-0.145, 0.474, 0.188, RUBBER], [0.026, 0.552, 0.241, OXBLOOD],
  [0.064, 0.561, 0.256, VERMILION], [0.255, 0.535, 0.247, VERMILION],
  [0.319, 0.508, 0.226, OXBLOOD], [0.343, 0.522, 0.22, VERMILION],
  [0.395, 0.473, 0.116, VERMILION], [0.425, 0.459, 0.048, OXBLOOD],
] as const;

/** Winged envelope. Fold lines, a red wax seal and three strokes on either side.
 * The paper and tape stay legible at night without lighting the water round them. */
function emblem(g: GeoBuilder, ink: GeoBuilder, side: number): void {
  const normal: V = [0, 0, side];
  const p = (x: number, y: number, d = 0): V => [x, 0.19 + y, side * (0.258 - y * 0.073 + d)];
  face(g, p(-0.15, -0.095), p(0.15, -0.095), p(0.15, 0.095), p(-0.15, 0.095), normal, OXBLOOD);
  const bottom = p(0, -0.04, 0.003);
  for (const s of [-1, 1]) {
    const x = 0.131 * s;
    tri(ink, p(x, -0.066, 0.003), p(x, 0.043, 0.003), p(x * 0.41, -0.012, 0.003), normal, PAPER);
    face(ink, p(0, -0.077, 0.003), p(x * 0.91, -0.077, 0.003), p(x * 0.34, -0.023, 0.003), bottom, normal, PAPER);
    for (let i = 0; i < 3; i++) {
      const a = 0.165 * s, b = (0.275 - i * 0.026) * s, y = 0.033 - i * 0.039;
      face(ink, p(a, y), p(b, y + 0.02), p(b + s * 0.01, y + 0.045), p(a, y + 0.024), normal, PAPER);
    }
  }
  tri(ink, p(-0.134, 0.069, 0.003), p(0.134, 0.069, 0.003), p(0, -0.027, 0.003), normal, PAPER);
  face(g, p(0, 0.013, 0.006), p(0.027, -0.013, 0.006), p(0, -0.041, 0.006), p(-0.027, -0.013, 0.006), normal, VERMILION);
}

function pouch() {
  const g = new GeoBuilder(true), ink = new GeoBuilder(true);
  // Rounded gussets, pulled in under the two straps. The reflective stripe is
  // part of the silhouette so it won't separate from the cloth at a distance.
  const cuts = [0, 0.28, 0.52, 0.61, 0.657, 0.731, 0.779, 0.896, 0.97, 0.998, 1];
  for (const side of [-1, 1]) {
    for (const s of [-1, 1]) {
      const at = (row: number, i: number): V => {
        const [y, w, r] = sections[row]!, u = cuts[i]!;
        const fold = i === 0 ? 0 : i === 3 || i === 6 ? -0.009 : 0.005 * Math.sin(i * 2 + row + s);
        return [s * w * u, y, side * (r + fold) * (1 - u ** 4) ** 0.25];
      };
      for (let i = 0; i < cuts.length - 1; i++) {
        for (let k = 0; k < sections.length - 1; k++) {
          const strap = i >= 3 && i <= 5 && k > 0;
          const bright = strap && i === 4;
          const col = bright ? TAPE : strap ? RUBBER : sections[k]![3];
          face(bright ? ink : g, at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i), [s, 0, side],
            scaleRgb(col, 0.95 + 0.05 * Math.cos(i + 3 * k)));
        }
        for (const row of [0, sections.length - 1]) {
          const a = at(row, i), b = at(row, i + 1);
          const normal: V = [0, row ? 1 : -1, 0], colour = row ? OXBLOOD : RUBBER;
          if (i === cuts.length - 2) tri(g, a, b, [a[0], a[1], 0], normal, colour);
          else face(g, a, b, [b[0], b[1], 0], [a[0], a[1], 0], normal, colour);
        }
      }
    }
    emblem(g, ink, side);
  }
  // Reinforced roll, webbing handle, metal crimps and the intact little lock.
  boxC(g, -0.466, 0.409, -0.057, 0.466, 0.463, 0.057, VERMILION, true);
  const uv = texel(0, 0);
  for (const s of [-1, 1]) {
    const x = s * 0.32;
    boxC(g, x - 0.039, 0.388, -0.079, x + 0.039, 0.48, 0.079, RUBBER, true);
    boxC(g, x - 0.029, 0.422, -0.083, x + 0.029, 0.462, 0.083, BRASS, true);
    strut(g, [x * 0.83, 0.449, 0], [s * 0.181, 0.568, 0], 0.044, RUBBER, uv);
    // Pick-up loop on the end gusset, with the two tabs riveted to the body.
    for (const z of [-0.108, 0.108]) {
      strut(g, [s * 0.51, 0.214, z], [s * 0.588, 0.192, z], 0.053, OXBLOOD, uv);
      strut(g, [s * 0.578, 0.213, z], [s * 0.61, 0.185, z], 0.029, BRASS, uv);
    }
    strut(g, [s * 0.596, 0.183, -0.121], [s * 0.596, 0.183, 0.121], 0.036, RUBBER, uv);
  }
  boxC(g, -0.196, 0.536, -0.031, 0.196, 0.59, 0.031, RUBBER, true);
  boxC(g, 0.35, 0.363, 0.046, 0.41, 0.435, 0.131, BRASS, true);
  boxC(g, 0.372, 0.381, 0.131, 0.388, 0.404, 0.136, RUBBER, true);
  return { canvas: g.build(), reflective: ink.build() };
}

/** Broken highlights along the meniscus, wide on the lee side. Lake Collines
 * is sheltered from the swell, so these can sit just above the flat water. */
function ripples() {
  const g = new GeoBuilder(true);
  const rim = (i: number, r: number): V => {
    const a = TAU * i / 32;
    const k = r * (1 + 0.03 * Math.sin(5 * a) + 0.025 * Math.cos(9 * a));
    return [Math.cos(a) * 0.61 * k, 0, Math.sin(a) * 0.34 * k];
  };
  for (let i = 0; i < 32; i++) {
    face(g, rim(i, 0.65), rim(i, 1.04), rim(i + 1, 1.04), rim(i + 1, 0.65), UP, [0.018, 0.047, 0.066]);
    if (i % 7 < 4) face(g, rim(i, 1.04), rim(i, 1.08), rim(i + 1, 1.08), rim(i + 1, 1.04), UP, [0.67, 0.79, 0.81]);
  }
  return g.build();
}

function floats(view: CountryView) {
  const { canvas, reflective } = pouch();
  const body = new THREE.InstancedMesh(canvas, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.59 }), 3);
  const tape = new THREE.InstancedMesh(reflective, new THREE.MeshBasicMaterial({ vertexColors: true }), 3);
  const ring = new THREE.InstancedMesh(ripples(), new THREE.MeshBasicMaterial({
    vertexColors: true, depthWrite: false, transparent: true, opacity: 0.38,
  }), 3);
  const group = new THREE.Group();
  group.name = 'lake-mail';
  body.name = 'mail-satchels';
  const all = [body, tape, ring];
  for (const m of all) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
  }
  view.moving.add(group);
  const m = new THREE.Matrix4(), scale = new THREE.Vector3(), angles = new THREE.Euler(0, 0, 0, 'YXZ');
  const update = (night: number, time: number, mask: number) => {
    body.material.emissive.setRGB(0.122 * night, 0.004 * night, 0.002 * night);
    tape.material.color.setScalar(0.96 - 0.38 * night);
    ring.material.opacity = 0.38 - 0.25 * night;
    let n = 0;
    for (const { x, z, id } of salvageTargets(time, mask)) {
      const a = time * 1.54 + id * 2.81;
      const yaw = Math.PI / 2 + 0.32 * Math.sin(time * 0.26 + id * 2.1);
      const lift = 0.019 * Math.sin(a) + 0.006 * Math.cos(2.17 * a);
      angles.set(0.059 * Math.cos(a), yaw, 0.039 * Math.sin(1.33 * a));
      m.makeRotationFromEuler(angles).setPosition(x, WATER_Y + lift, z);
      body.setMatrixAt(n, m);
      tape.setMatrixAt(n, m);
      m.makeRotationY(yaw).scale(scale.set(1, 1, 1.04 + 0.08 * Math.sin(a))).setPosition(x, WATER_Y + 0.009, z);
      ring.setMatrixAt(n++, m);
    }
    for (const part of all) {
      part.count = n;
      part.instanceMatrix.needsUpdate = true;
    }
  };
  return { group, update };
}

/** Lodged under the inside edge of the T-head's southern arm. Only the high
 * corner of the roof and its broken fittings come through the water, on the
 * opposite side of the pier from the ladder, the boats and all salvage routes. */
function countyVan(view: CountryView) {
  const g = new GeoBuilder(true);
  const ice: RGB = [0.48, 0.57, 0.58], trim: RGB = [0.054, 0.075, 0.079];
  const uv = texel(0, 0);
  boxC(g, -0.97, -0.21, -2.08, 0.97, -0.028, 2.08, ice);
  boxC(g, -0.91, -0.03, -2.025, 0.91, 0, 2.025, ice);
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.203;
    boxC(g, x - 0.034, 0, -1.74, x + 0.034, 0.014, 1, [0.57, 0.65, 0.65]);
  }
  for (const side of [-1, 1]) {
    const x = side * 0.81;
    boxC(g, x - 0.031, -0.01, -1.98, x + 0.031, 0.102, 1.72, trim);
    for (const z of [-1.47, 0.18]) boxC(g, x - 0.062, 0.041, z - 0.06, x + 0.062, 0.124, z + 0.06, RUBBER);
    const lamp = side * 0.53;
    boxC(g, lamp - 0.212, 0.026, -0.96, lamp + 0.212, 0.084, -0.71, RUBBER);
    boxC(g, lamp - 0.197, 0.084, -0.936, lamp + 0.197, 0.163, -0.73, [0.86, 0.236, 0.014]);
    for (const u of [-0.088, 0.088]) boxC(g, lamp + u, 0.081, -0.938, lamp + u + 0.014, 0.166, -0.728, [0.39, 0.083, 0.012]);
  }
  boxC(g, -0.73, 0.032, -0.934, 0.73, 0.081, -0.732, trim);
  boxC(g, -0.877, 0.103, -1.53, 0.877, 0.157, -1.41, trim, true);
  strut(g, [-0.84, 0.118, 0.18], [0.31, 0.031, 0.27], 0.066, trim, uv);
  strut(g, [-0.42, 0, -1.87], [-0.53, 0.36, -1.85], 0.023, trim, uv);
  strut(g, [-0.53, 0.36, -1.85], [-0.62, 0.43, -1.57], 0.017, trim, uv);
  // The loose end of one red tie-down caught around the back bar.
  boxC(g, 0.25, 0.092, -1.553, 0.37, 0.174, -1.389, VERMILION, true);
  face(g, [0.25, 0.172, -1.53], [0.37, 0.172, -1.53], [0.61, 0.03, -1.87], [0.5, 0.03, -1.9], UP, VERMILION);
  face(g, [0.5, 0.03, -1.9], [0.61, 0.03, -1.87], [0.72, 0, -2.1], [0.62, 0, -2.1], UP, OXBLOOD);
  const van = new THREE.Mesh(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38 }));
  van.position.set(-1893.58, WATER_Y - 0.104, -268.9);
  van.rotation.set(0.091, 0.043, 0.045);
  van.name = 'submerged-county-van';
  view.moving.add(van);
  return van;
}

export function buildLakeMail(view: CountryView) {
  let models: ReturnType<typeof floats> | undefined;
  let van: ReturnType<typeof countyVan> | undefined;
  return (night: number, _time: number, sim: ViewState | null, cam: Camera) => {
    const nearby = Math.abs(cam.x - LAKE_CENTRE.x) < 365 && Math.abs(cam.z - LAKE_CENTRE.z) < 290;
    const mail = sim && nearby && trackedMail(sim);
    const wreck = !!mail && (mail.stage === 'launch' || (mail.stage === 'lake' && mail.salvage !== 7));
    if (wreck) van ??= countyVan(view);
    if (van) van.visible = wreck;
    if (!sim || !mail || mail.stage !== 'lake' || mail.salvage === 7) {
      if (models) models.group.visible = false;
      return;
    }
    models ??= floats(view);
    models.group.visible = true;
    models.update(night, sim.time, mail.salvage);
  };
}

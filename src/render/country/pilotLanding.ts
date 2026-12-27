// Cedar bollards and rubber rubbing strips carry around the outside of
// the landing. The east face has one skiff berth and one open visitor berth.
import * as THREE from 'three';
import { WATER_Y } from '../../world/constants';
import { PILOT_BLUFF, PILOT_DECK, PILOT_GUIDE, PILOT_HEAD, PILOT_POSTS, pilotGround } from '../../world/country/pilotRock';
import { frameAt } from '../../world/frame';
import { prism } from '../city/rooftops';
import { GeoBuilder, type RGB } from '../geo';
import { strut } from '../setPieceModels';
import type { CountryView } from './index';
import { boxC, face, tri } from './parts';
import { COVE_BOARDS, guideUv, NORTH_PLATE, PARK_MAP, pilotGuide, type Area } from './pilotGuide';

const TAR: RGB = [0.018, 0.024, 0.025], IRON: RGB = [0.09, 0.127, 0.135];
const YELLOW: RGB = [0.98, 0.58, 0.046], SHELL: RGB = [0.83, 0.81, 0.68];
const RED: RGB = [0.81, 0.083, 0.015], GREEN: RGB = [0.023, 0.089, 0.068];
const OILED: RGB = [0.54, 0.44, 0.35], CEDAR: RGB = [1.07, 0.95, 0.76];
const TILE = { kind: 'world', scale: 3 } as const;

function picture(g: GeoBuilder, area: Area, x: number, y: number, z: number, w: number, h: number) {
  const l = x - w / 2, r = x + w / 2;
  g.quad(l, y, z, r, y, z, r, y + h, z, l, y + h, z, guideUv(area));
}

function finger(wood: GeoBuilder, trim: GeoBuilder): void {
  const y = PILOT_DECK;
  const { minX, maxX, minZ, maxZ } = PILOT_HEAD;
  for (const x of [minX, maxX]) {
    const side = x === minX ? -1 : 1;
    const a = side > 0 ? maxX : minX - 0.09;
    for (const [s, t] of side > 0 ? [[minZ, maxZ]] : [[minZ, 279], [285, maxZ]]) {
      boxC(wood, a, y - 0.42, s!, a + 0.09, y + 0.027, t!, OILED);
      for (let z = s! + 1.2; z < t!; z += 2.16) {
        const u = a + side * 0.09;
        boxC(trim, u - 0.072, WATER_Y + 0.04, z - 0.11, u + 0.11, y - 0.021, z + 0.11, TAR, true);
        boxC(trim, u - 0.081, y - 0.34, z - 0.12, u + 0.12, y - 0.27, z + 0.12, SHELL);
      }
    }
    for (const z of [minZ + 0.62, 279, 290.9, maxZ - 0.62]) {
      const u = x - side * 0.32;
      const large = z < minZ + 1 || z > maxZ - 1, h = large ? 1.53 : 0.29;
      prism(trim, u, z, 0.155, 0.134, y, y + h, 10, large ? IRON : TAR);
      prism(trim, u, z, 0.171, 0.171, y + h - 0.072, y + h, 10, large ? RED : YELLOW);
      if (large) {
        prism(trim, u, z, 0.165, 0.165, y + h, y + h + 0.18, 10, SHELL);
        prism(trim, u, z, 0.174, 0.06, y + h + 0.18, y + h + 0.27, 10, RED);
      }
    }
  }
  for (const s of [-1, 1]) {
    const z = 282 + s * 2.85;
    boxC(wood, -3950, y - 0.12, z - 0.12, minX, y + 0.1, z + 0.12, CEDAR);
    for (let n = 0; n <= 8; n++) {
      const x = -3950 + n * 3.76;
      boxC(wood, x - 0.109, y - 0.55, z - 0.105, x + 0.109, y + 1.15, z + 0.105, OILED);
      boxC(trim, x - 0.118, y + 0.96, z - 0.116, x + 0.118, y + 1.04, z + 0.116, YELLOW);
      boxC(trim, x - 0.121, y + 1.14, z - 0.118, x + 0.121, y + 1.18, z + 0.118, IRON);
    }
    for (const h of [0.36, 0.63, 0.91]) boxC(trim, -3950, y + h, z - 0.025, -3919.92, y + h + 0.044, z + 0.025, IRON, true);
    for (let x = -3951; x < minX; x += 0.65) trim.flat(x, z + (s < 0 ? 0.25 : -0.5), x + 0.36, z + (s < 0 ? 0.5 : -0.25), y + 0.012, TILE, SHELL);
  }
  // Direction arrows in yellow paint. Point to the bow of the return skiff.
  for (const z of [280, 280.69]) for (const side of [-1, 1]) {
    const x = maxX - 1.24;
    face(trim, [x, y + 0.01, z], [x, y + 0.01, z + 0.27], [x + 0.61 * side, y + 0.01, z + 0.8],
      [x + 0.61 * side, y + 0.01, z + 0.53], [0, 1, 0], YELLOW);
  }
}

function directory(wood: GeoBuilder, trim: GeoBuilder, enamel: GeoBuilder) {
  const { x, z } = PILOT_GUIDE;
  const y = PILOT_DECK;
  for (const s of [-1, 1]) {
    const u = s * 1.57;
    boxC(wood, u - 0.098, y - 0.23, -0.1, u + 0.098, y + 2.43, 0.1, OILED);
    boxC(trim, u - 0.113, y, -0.113, u + 0.113, y + 0.34, 0.113, IRON);
    for (const h of [0.93, 1.86]) boxC(trim, u - 0.108, y + h, -0.11, u + 0.108, y + h + 0.068, 0.11, IRON);
    const d = 0.73 * s;
    strut(wood, [0, y + 2.64, 0], [0, y + 2.37, d], 0.079, OILED, [0, 0, 1, 0, 1, 1, 0, 1]);
    face(trim, [-1.88, y + 2.66, 0], [1.88, y + 2.66, 0], [1.88, y + 2.39, d], [-1.88, y + 2.39, d], [0, 1, s], GREEN);
    face(wood, [-1.88, y + 2.62, 0], [1.88, y + 2.62, 0], [1.88, y + 2.35, d], [-1.88, y + 2.35, d], [0, -1, -s], CEDAR);
    boxC(wood, -1.895, y + 2.29, d - 0.045, 1.895, y + 2.4, d + 0.045, OILED);
  }
  boxC(wood, -1.5, y + 0.51, -0.087, 1.5, y + 2.36, 0.087, CEDAR);
  boxC(trim, -1.47, y + 0.52, 0.04, 1.47, y + 2.35, 0.099, GREEN);
  picture(enamel, PARK_MAP, 0, y + 0.56, 0.102, 2.86, 1.75);
  const f = frameAt(0, 0, x, z, Math.PI / 2);
  for (const g of [wood, trim, enamel]) g.stand(f);
}

function wayfinding(wood: GeoBuilder, trim: GeoBuilder, enamel: GeoBuilder) {
  for (const [i, p] of PILOT_POSTS.entries()) {
    const y = pilotGround(p.x, p.z);
    boxC(wood, -0.094, y - 0.32, -0.089, 0.094, y + 2.51, 0.089, OILED);
    boxC(trim, -0.103, y + 2.46, -0.098, 0.103, y + 2.54, 0.098, IRON);
    for (const [j, id] of (i === 0 ? [0, 1] : [0, 2]).entries()) {
      const sign = j === 0 ? (i === 1 ? 1 : -1) : (i === 1 ? -1 : 1);
      const h = y + 2.03 - j * 0.384;
      const l = sign > 0 ? -0.16 : -1.48, r = sign > 0 ? 1.48 : 0.16;
      boxC(wood, l, h, 0.09, r, h + 0.304, 0.18, CEDAR, true);
      picture(enamel, COVE_BOARDS[id]!, 0.66 * sign, h + 0.022, 0.184, 1.59, 0.262);
      tri(trim, [1.48 * sign, h, 0.179], [1.66 * sign, h + 0.152, 0.179],
        [1.48 * sign, h + 0.304, 0.179], [0, 0, 1], j === 0 ? YELLOW : SHELL);
    }
    for (const g of [wood, trim, enamel]) g.stand(frameAt(0, 0, p.x, p.z, p.angle));
  }
  const { x, y, z } = PILOT_BLUFF;
  for (let i = 0; i <= 5; i++) {
    const u = x - 5 + 1.8 * i;
    boxC(wood, u - 0.091, y - 0.94, z - 5, u + 0.091, y + 1.16, z - 4.82, OILED);
    boxC(trim, u - 0.098, y + 1.06, z - 5.01, u + 0.098, y + 1.185, z - 4.81, RED);
  }
  for (const dy of [0.36, 0.74, 1.02]) boxC(wood, x - 5.12, y + dy - 0.11, z - 4.86, x + 4.12, y + dy, z - 4.74, CEDAR, true);
  boxC(trim, x - 4.93, y + 0.52, z - 4.75, x - 4.14, y + 1.62, z - 4.65, GREEN, true);
  picture(enamel, NORTH_PLATE, x - 4.535, y + 0.555, z - 4.646, 0.73, 1.03);
}

export function buildPilotLanding(view: CountryView) {
  const wood = new GeoBuilder(true), trim = new GeoBuilder(true), enamel = new GeoBuilder();
  directory(wood, trim, enamel);
  wayfinding(wood, trim, enamel);
  finger(wood, trim);
  const map = pilotGuide();
  view.city.kitTextures.push(map);
  const painted = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.32, roughness: 0.67 });
  const timber = view.city.surface('wood');
  timber.vertexColors = true;
  view.add(wood.build(), view.city.wet.patch(timber), { name: 'pilot-landing', split: false, shadow: true });
  view.add(trim.build(), view.city.wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 })),
    { name: 'pilot-railing', split: false, shadow: true });
  view.add(enamel.build(), painted, { name: 'pilot-guide', split: false });
}

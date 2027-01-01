// The roadside fuel and charging network. One printed sheet covers the canopy,
// forecourt pylons and both faces of all the dispensers. The lamps on the same
// sheet follow the city's night lighting without adding any dynamic lights.
import * as THREE from 'three';
import { CANOPY, CANOPY_Y, ISLAND_X } from '../../world/energy';
import { stationsWithDecks } from '../../world/serviceBays';
import { frameAt } from '../../world/frame';
import { GeoBuilder, type RGB } from '../geo';
import { tube } from '../city/parks';
import { prism } from '../city/rooftops';
import { canvas, toTexture } from '../textures/misc';
import { boxC, face, type V } from './parts';
import type { Camera, CountryView } from './index';
import { serviceSpill } from './gasGrits';

const PAINT: RGB = [0.78, 0.81, 0.78];
const STEEL: RGB = [0.15, 0.19, 0.23];
const NIGHT: RGB = [0.014, 0.052, 0.066];
const TEAL: RGB = [0.016, 0.46, 0.39];
const GREEN: RGB = [0.38, 0.7, 0.18];
const TIRE: RGB = [0.01, 0.014, 0.016];
const CORAL: RGB = [0.95, 0.21, 0.048];
const HONEY: RGB = [0.97, 0.63, 0.071];
const WHITE: RGB = [1, 1, 1];
const W = 1024, H = 512;

function signs() {
  const [sheet, c] = canvas(W, H);
  const mint = '#63efce', warm = '#f8ebcb', ink = '#092833', gold = '#ffab58';
  c.fillStyle = ink;
  c.fillRect(0, 0, W, H);
  const label = (text: string, x: number, y: number, size: number, color: string, width: number) => {
    c.fillStyle = color;
    c.font = size >= 36 ? size + 'px Anton, Impact, sans-serif' : 'bold ' + size + 'px Rajdhani, sans-serif';
    c.fillText(text, x, y, width);
  };
  function peak(x: number, y: number, k: number) {
    for (const [j, color] of [mint, warm, gold].entries()) {
      c.fillStyle = color;
      const z = y + j * 18 * k;
      c.beginPath();
      c.moveTo(x, z);
      c.lineTo(x + 40 * k, z - 23 * k);
      c.lineTo(x + 80 * k, z);
      c.lineTo(x + 40 * k, z - 9 * k);
      c.closePath();
      c.fill();
    }
  }
  peak(12, 38, 1.16);
  label('RIDGELINE', 124, 86, 88, warm, 442);
  label('FUEL', 613, 81, 70, gold, 129);
  label('+', 749, 81, 68, warm, 43);
  label('CHARGE', 804, 81, 70, mint, 208);
  peak(47, 164, 1.32);
  label('RIDGELINE', 12, 263, 47, warm, 174);
  for (const [i, text] of ['GAS', 'EV'].entries()) {
    c.fillStyle = i ? mint : gold;
    c.fillRect(8, 284 + i * 82, 182, 75);
    label(text, 25, 347 + i * 82, 65, ink, 145);
  }
  label('OPEN 24 H', 24, 487, 33, warm, 150);
  for (const [i, word] of ['UNLEADED', 'FAST CHARGE'].entries()) {
    const x = 210 + 190 * i;
    c.fillStyle = i ? mint : gold;
    c.fillRect(x, 135, 176, 231);
    label(word, x + 11, 184, 40, ink, 154);
    c.fillStyle = '#1e3031';
    c.fillRect(x + 12, 207, 152, 110);
    label(i ? 'kWh' : 'LITRES', x + 23, 241, 28, mint, 92);
    label('0.00', x + 46, 302, 54, warm, 102);
    label('TAP TO PAY', x + 28, 352, 24, ink, 120);
  }
  c.fillStyle = '#fff8de';
  c.fillRect(599, 131, 60, 85);
  c.fillStyle = mint;
  c.fillRect(671, 131, 60, 85);
  for (let i = 0; i < 4; i++) {
    const x = 596 + i * 106;
    c.fillStyle = i % 2 ? mint : gold;
    c.fillRect(x, 253, 92, 97);
    label('0' + (i + 1), x + 11, 336, 78, ink, 70);
  }
  for (let i = 0; i < 24; i++) {
    c.fillStyle = i % 2 ? ink : gold;
    c.beginPath();
    const x = i * 34 + 225;
    c.moveTo(x, 506);
    c.lineTo(x + 34, 506);
    c.lineTo(x + 99, 394);
    c.lineTo(x + 65, 394);
    c.fill();
  }
  return toTexture(sheet, true, false);
}

function uv(x: number, y: number, width: number, h: number) {
  const u = x / W, v = 1 - y / H, r = (x + width) / W, b = v - h / H;
  return [u, b, r, b, r, v, u, v];
}
const BANNER = uv(1, 1, W - 2, 101), TOTEM = uv(2, 118, 195, 385);
const LAMP = uv(615, 146, 33, 56), EDGE = uv(686, 146, 33, 56);

export function buildServiceBays(view: CountryView) {
  const pools: ReturnType<typeof serviceSpill>[] = [];
  const structure = new GeoBuilder(true), road = new GeoBuilder(), art = new GeoBuilder(true);
  const padUV = { kind: 'world', scale: 4 } as const;
  for (const { ground: y, frame, station } of stationsWithDecks(view.world.layout.plan.name)) {
    const g = structure;
    const roof = y + CANOPY_Y;
    const deck = y + 0.029;
    pools.push(serviceSpill(view, { ...station, y: deck, name: 'fuel-canopy-spill' }));
    // Valley Cross stands on the county's own asphalt (roads.ts).
    if (station.id !== 'pass') road.flat(-13.4, -11.3, 13.4, 11.3, deck, padUV);

    boxC(g, CANOPY.minX, roof, CANOPY.minZ, CANOPY.maxX, roof + 0.79, CANOPY.maxZ, NIGHT, true);
    boxC(g, -11.63, roof + 0.79, -6.83, 11.63, roof + 0.94, 6.83, PAINT);
    boxC(g, -11.46, roof - 0.09, -6.6, 11.46, roof, 6.6, PAINT, true);
    // Standing seams, vent boxes and perimeter trim on the roof visible from above.
    for (let x = -11.4; x < 11.5; x += 1.14) boxC(g, x, roof + 0.94, -6.74, x + 0.029, roof + 0.98, 6.74, STEEL);
    for (const s of [-1, 1]) {
      const z = s * CANOPY.maxZ;
      const plaque = (x: number, u: number, lo: number, hi: number, at: number, map: readonly number[]) =>
        face(art, [x, lo, at], [u, lo, at], [u, hi, at], [x, hi, at], [0, 0, s], WHITE, map);
      plaque(-s * 3.78, s * 3.78, roof + 0.025, roof + 0.77, z + s * 0.022, BANNER);
      plaque(11.4 - s * 0.89, 11.4 + s * 0.89, y + 0.83, y + 4.29, -9.52 + s * 0.299, TOTEM);
      for (const d of [-1, 1]) {
        const start = d < 0 ? -11.55 : 3.91;
        const end = d < 0 ? -3.91 : 11.55;
        plaque(start, end, roof + 0.24, roof + 0.39, z + s * 0.014, EDGE);
        boxC(g, start, roof + 0.47, z - 0.029, end, roof + 0.57, z + 0.029, CORAL);
      }
      const u = s * 11.61;
      face(art, [u, roof + 0.07, s * 3.24], [u, roof + 0.07, -s * 3.24],
        [u, roof + 0.72, -s * 3.24], [u, roof + 0.72, s * 3.24], [s, 0, 0], WHITE, BANNER);
      for (const offset of [-9.2, -2.75, 2.75, 9.2]) {
        const h = roof - 0.11, p = s * 3.36;
        face(art, [offset - 0.12, h, p - 1.3], [offset + 0.12, h, p - 1.3],
          [offset + 0.12, h, p + 1.3], [offset - 0.12, h, p + 1.3], [0, -1, 0], WHITE, LAMP);
      }
    }
    boxC(g, 10.6, y, -9.72, 12.2, y + 1.16, -9.32, STEEL);
    boxC(g, 10.5, y + 0.74, -9.8, 12.3, y + 4.36, -9.24, NIGHT, true);
    boxC(g, 10.49, y + 0.66, -9.81, 12.31, y + 0.81, -9.23, TEAL);
    for (const s of [-1, 1]) {
      const x = s * ISLAND_X;
      boxC(g, x - 0.75, deck, -4.95, x + 0.75, y + 0.25, 4.95, STEEL);
      boxC(g, x - 0.79, deck + 0.052, -4.97, x + 0.79, deck + 0.13, 4.97, HONEY);
      boxC(g, x - 0.32, y + 0.25, -0.32, x + 0.32, roof, 0.32, STEEL);
      boxC(g, x - 0.38, y + 0.31, -0.38, x + 0.38, y + 0.98, 0.38, TEAL);
      boxC(g, x - 0.82, roof - 0.36, -6.02, x + 0.82, roof - 0.09, 6.02, STEEL, true);
      for (const d of [-1, 1]) {
        const z = d * 4.38;
        prism(g, x, z, 0.144, 0.144, y + 0.25, y + 1.18, 8, HONEY);
        for (const off of [0.78, 0.96]) prism(g, x, z, 0.15, 0.15, y + off, y + off + 0.086, 8, NIGHT, false);
        dispenser(g, art, x, y, d * 2.38, (s + 1) + (d + 1) / 2);
      }
      for (const u of [x - 1.5, x + 1.5, s * 11.74]) {
        g.flat(u - 0.06, -8.2, u + 0.06, 8.2, deck + 0.009, { kind: 'unit' }, PAINT);
      }
      for (const d of [-1, 1]) {
        const start = d * 5.7;
        for (let n = 0; n < 4; n++) {
          const a = start + d * n * 0.59, h = deck + 0.009;
          face(g, [x - 1.3, h, a], [x + 1.3, h, a + 0.7], [x + 1.3, h, a + 0.9], [x - 1.3, h, a + 0.2], [0, 1, 0], HONEY);
        }
      }
    }
    for (const batch of [structure, art, road]) batch.stand(frame);
  }

  // The existing garage keeps its painted spanner. The two illuminated
  // headers on the outer bays are below the red Gas & Grits fascia.
  for (const x of [-8.6, 8.6]) {
    boxC(structure, x - 2.12, 4.08, 6.72, x + 2.12, 4.8, 6.98, NIGHT, true);
    face(art, [x - 1.96, 4.11, 7], [x + 1.96, 4.11, 7], [x + 1.96, 4.76, 7], [x - 1.96, 4.76, 7],
      [0, 0, 1], WHITE, uv(598, 6, 424, 92));
  }
  structure.stand(frameAt(0, 0, -790, -290, 0));
  art.stand(frameAt(0, 0, -790, -290, 0));
  const map = signs();
  view.city.kitTextures.push(map);
  const lights = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.41 });
  view.city.materials.facadeWalls.push(lights);
  view.add(road.build(), view.city.wet.patch(view.city.surface('asphalt')), { name: 'service-aprons' });
  view.add(structure.build(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.16, roughness: 0.55 }),
    { name: 'service-bays', shadow: true });
  view.add(art.build(), lights, { name: 'service-fascia' });
  return (night: number, _time: number, _sim: unknown, cam: Camera) => {
    for (const pool of pools) pool(night, cam);
  };
}

function dispenser(g: GeoBuilder, art: GeoBuilder, x: number, y: number, z: number, index: number) {
  const electric = z > 0;
  const color = electric ? TEAL : CORAL;
  const box = (w: number, a: number, d: number, b: number, c: RGB) => boxC(g, x - w, y + a, z - d, x + w, y + b, z + d, c, true);
  box(0.44, 0.25, 0.72, 1.09, color);
  box(0.4, 1.09, 0.66, 2.28, PAINT);
  box(0.44, 1.17, 0.55, 2.15, NIGHT);
  box(0.455, 2.28, 0.69, 2.47, color);
  for (const s of [-1, 1]) {
    const wall = x + s * 0.449;
    const a = z + s * 0.38, b = z - s * 0.38;
    face(art, [wall, y + 1.23, a], [wall, y + 1.23, b], [wall, y + 2.1, b], [wall, y + 2.1, a],
      [s, 0, 0], WHITE, uv(210 + (electric ? 190 : 0), 135, 176, 231));
    const end = z + s * 0.67;
    face(art, [x - 0.26 * s, y + 1.46, end], [x + 0.26 * s, y + 1.46, end],
      [x + 0.26 * s, y + 2.01, end], [x - 0.26 * s, y + 2.01, end], [0, 0, s], WHITE, uv(596 + index * 106, 253, 92, 97));
    const p = (u: number, h: number, d: number): V => [x + s * u, y + h, z + s * d];
    const cable = [p(0.25, 2.26, 0.63), p(0.4, 2.23, 0.88), p(0.46, 2, 0.99), p(0.48, 0.84, 1),
      p(0.49, 0.64, 0.95), p(0.56, 0.55, 0.81), p(0.63, 0.64, 0.63), p(0.62, 1.31, 0.56)];
    for (let i = 1; i < cable.length; i++) tube(g, cable[i - 1]!, cable[i]!, 0.031, 0.031, 5, TIRE);
    tube(g, cable.at(-1)!, p(0.52, 1.59, 0.55), 0.07, 0.09, 6, electric ? GREEN : HONEY);
    tube(g, p(0.52, 1.59, 0.55), p(0.34, 1.67, 0.55), 0.038, 0.038, 6, STEEL);
  }
}

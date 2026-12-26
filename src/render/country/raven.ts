// A paved saltwater circuit, with gravel summit walks and a cedar shelter on the bluff.
import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import {
  bankEdge, PAVILION, RAVEN_BOX, ravenGround, RAVEN_STEP, seawallPoint, trailEdge,
} from '../../world/country/raven';
import { GeoBuilder, type RGB } from '../geo';
import { boxC } from './parts';
import type { CountryView } from './index';
import { buildRavenPavilion } from './ravenPavilion';

const { minX, minZ, maxX, maxZ } = RAVEN_BOX;
const tile = [0, 0, 1, 0, 1, 1, 0, 1];
const paint: RGB = [0.94, 0.83, 0.56];

// Distance between tracks varies going round a bend, so walk the length in metres for the stripe and the ticks.
function lining(): THREE.BufferGeometry {
  const g = new GeoBuilder(true);
  const stripe = [0.05, 0.48, 0.41] as const;
  const step = 1 / 680;
  const sample = (t: number) => {
    const p = seawallPoint(t);
    const q = seawallPoint(t + 0.0001);
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    const across = (s: number): [number, number, number] => {
      const x = p.x + s * (p.z - q.z) / d;
      const z = p.z + s * (q.x - p.x) / d;
      return [x, ravenGround(x, z) + 0.022, z];
    };
    return { x: p.x, z: p.z, across };
  };
  let length = 0;
  let a = sample(0);
  for (let i = 1; i <= 680; i++) {
    const b = sample(i * step);
    const mark = (lo: number, hi: number, color: RGB) =>
      g.quad(...a.across(lo), ...a.across(hi), ...b.across(hi), ...b.across(lo), tile, color);
    length += Math.hypot(a.x - b.x, a.z - b.z);
    if (i > 4 && i < 676) {
      mark(-3.72, -3.42, stripe);
      mark(3.42, 3.72, stripe);
      if (length % 8 < 3) mark(-0.075, 0.075, paint);
    }
    a = b;
  }
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) {
    const x = -3508.5 + j * 0.5;
    const z = -69 + i * 0.5;
    g.flat(x, z, x + 0.5, z + 0.5, CURB_H + 0.024, { kind: 'unit' }, (i + j) % 2 ? [0.94, 0.92, 0.84] : [0.02, 0.035, 0.04]);
  }
  return g.build();
}

function trailSign(view: CountryView): void {
  const timber = new GeoBuilder(true);
  const wood: RGB = [0.19, 0.083, 0.032];
  for (const z of [-51.64, -48.36]) {
    boxC(timber, -3496.11, CURB_H, z - 0.11, -3495.89, 2.98, z + 0.11, wood);
    boxC(timber, -3496.14, CURB_H, z - 0.14, -3495.86, 0.57, z + 0.14, [0.22, 0.24, 0.24]);
  }
  boxC(timber, -3496.22, 0.7, -52, -3495.78, 2.72, -48, [0.012, 0.09, 0.09]);
  boxC(timber, -3496.38, 2.72, -52.21, -3495.62, 2.87, -47.79, wood);
  view.add(timber.build(), new THREE.MeshStandardMaterial({ vertexColors: true }), { name: 'raven-trailhead', shadow: true, split: false });

  const board = document.createElement('canvas');
  board.width = 1024;
  board.height = 512;
  const c = board.getContext('2d')!;
  c.fillStyle = '#073a39';
  c.fillRect(0, 0, 1024, 512);
  c.fillStyle = '#106761';
  c.beginPath();
  c.moveTo(0, 264);
  for (const [x, z] of [[90, 145], [190, 196], [356, 110], [550, 215], [835, 50], [961, 137], [1024, 98], [1024, 340], [0, 340]]) c.lineTo(x!, z!);
  c.fill();
  c.strokeStyle = '#e2c582';
  c.lineWidth = 5;
  c.strokeRect(14, 14, 996, 484);
  c.textAlign = 'center';
  const line = (text: string, y: number, face: string, color: string) => {
    c.font = face;
    c.fillStyle = color;
    c.fillText(text, 512, y, 900);
  };
  line('CEDAR HARBOUR    /    RAVEN HEAD', 90, '700 47px Rajdhani, sans-serif', '#e2c582');
  line('SEAWALL SPRINT', 272, '146px Anton, Impact, sans-serif', '#fff5dc');
  // Leave the binding to the live on-screen prompt. It follows controller and keyboard remaps.
  line('MOTORBIKES    •    1 LAP    •    1.06 KM', 360, '700 54px Rajdhani, sans-serif', '#fcd784');
  for (let j = 0; j < 2; j++) for (let i = 0; i < 32; i++) if ((i + j) % 2) c.fillRect(112 + i * 25, 399 + j * 25, 25, 25);
  const tex = new THREE.CanvasTexture(board);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const signs = new GeoBuilder(false);
  for (const side of [-1, 1]) {
    const x = -3496 + 0.226 * side;
    const a = -50 + 1.96 * side;
    const b = -50 - 1.96 * side;
    signs.quad(x, 0.73, a, x, 0.73, b, x, 2.69, b, x, 2.69, a, tile);
  }
  view.add(signs.build(), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.24 }), { name: 'raven-seawall-sign', split: false });
}

// Each vertex carries a material and its distance to the nearest edge. Using that same distance
// with opposite signs on adjacent materials makes both cuts meet at the same point on every edge.
// Three separate distance tests cut different fractions off triangles by the water.
export function ravenSurfaces(): Record<'grass' | 'concrete' | 'sand', THREE.BufferGeometry> {
  const w = (maxX - minX) / RAVEN_STEP + 1;
  const h = (maxZ - minZ) / RAVEN_STEP + 1;
  const kinds = new Uint8Array(w * h);
  const distances = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = minX + RAVEN_STEP * i;
    const z = minZ + RAVEN_STEP * j;
    const path = trailEdge(x, z);
    const shore = bankEdge(x, z);
    const bed = ravenGround(x, z) + 5;
    const k = j * w + i;
    kinds[k] = bed < 0 ? 0 : shore < 0 ? 1 : path < 0 ? 2 : 3;
    distances[k] = Math.max(0.001, Math.min(Math.abs(path), Math.abs(shore), Math.abs(bed)));
  }
  const mesh = (kind: number, scale: number) => {
    const g = new GeoBuilder(false);
    g.heightGridWhere(minX, minZ, maxX, maxZ, RAVEN_STEP, ravenGround, (x, z) => {
      const k = ((z - minZ) * w + x - minX) / RAVEN_STEP;
      return kinds[k] === kind ? -distances[k]! : distances[k]!;
    }, scale);
    return g.build();
  };
  return { grass: mesh(3, 5), concrete: mesh(2, 4), sand: mesh(1, 4) };
}

export function buildRavenHead(view: CountryView): void {
  const ground = ravenSurfaces();
  view.add(ground.grass, view.land[0]!, { name: 'raven-grass' });
  view.add(ground.sand, view.city.ground.patch(view.city.ground.material('sand'), 'sand'), { name: 'raven-sand' });
  const concrete = view.city.surface('concrete');
  concrete.color.setHex(0xb8b7b4);
  view.add(ground.concrete, view.city.wet.patch(concrete), { name: 'raven-trail' });
  view.add(lining(), new THREE.MeshStandardMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { name: 'raven-track-markings' });
  trailSign(view);
  buildRavenPavilion(view, PAVILION.x, PAVILION.z, PAVILION.y);
}

// Open-sided timber terminals. The boarding island, belt wheel and cable slots share
// the same frame at the two ends of the line. Local -z always looks up the mountain.
import * as THREE from 'three';
import { PLATFORMS, POSTS, TRACK } from '../../world/country/kestrelVenues';
import { tube } from '../city/parks';
import { GeoBuilder, type RGB } from '../geo';
import { strut } from '../setPieceModels';
import { canvas, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { boxC, face, type V } from './parts';

const sides = [-1, 1];
const spruce: RGB = [0.028, 0.088, 0.105];
const brass: RGB = [0.71, 0.38, 0.104];
const cedar: RGB = [0.42, 0.158, 0.043];
const ochre: RGB = [0.66, 0.297, 0.09];
const cinder: RGB = [0.16, 0.18, 0.196];
const black: RGB = [0.029, 0.035, 0.046];
const tile: RGB = [0.46, 0.48, 0.44];
const red: RGB = [0.82, 0.108, 0.017];
const ivory: RGB = [0.92, 0.83, 0.61];
const glow: RGB = [1, 0.72, 0.38];
const white: RGB = [1, 1, 1];
const uv = [0, 0, 1, 0, 1, 1, 0, 1];

function boards(): THREE.CanvasTexture {
  const [map, c] = canvas(1024, 512);
  c.fillStyle = '#0c2431';
  c.fillRect(0, 0, 1024, 512);
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, ink: string) => {
    c.lineWidth = w;
    c.strokeStyle = ink;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
  };
  for (let i = 0; i < 3; i++) {
    const y = i === 0 ? 99 : i === 1 ? 268 : 425;
    c.fillStyle = i === 0 ? '#f25b23' : '#e0b259';
    c.beginPath();
    c.arc(91, y, i ? 49 : 63, 0, Math.PI * 2);
    c.fill();
    if (!i) {
      line(37, y + 13, 146, y - 26, 6, '#0c2431');
      line(99, y - 9, 99, y + 5, 6, '#0c2431');
      c.fillStyle = '#f9ecc4';
      c.fillRect(74, y + 2, 50, 34);
      c.fillStyle = '#11283a';
      for (let k = 0; k < 3; k++) c.fillRect(78 + 15*k, y + 7, 12, 17);
    } else {
      const d = i === 1 ? 1 : -1;
      line(91, y - d*25, 91, y + d*26, 10, '#0c2431');
      for (const k of sides) line(91 + k*23, y - d*2, 91 - k*3, y - d*28, 10, '#0c2431');
    }
    c.fillStyle = '#ffefd1';
    c.font = '900 ' + (i ? 75 : 92) + 'px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(['KESTREL  SKY  TRAM', 'TO KESTREL LODGE', 'TO KESTREL BASE'][i]!, 571, y + 4, 774);
    for (const s of sides) {
      line(12, y+s*(i ? 63 : 81), 1012, y+s*(i ? 63 : 81), 3, '#e7a953');
      for (let k=0; k<3; k++) line(931+17*k, y+45, 960+17*k, y+45, 5, '#e3591f');
    }
  }
  return toTexture(map, true, false);
}

// The haul rope returns around the outside of the wheel. A short forest of bolted
// spokes and the suspended brake drum are visible to a passenger through the skylight.
function gear(g: GeoBuilder, y: number, out: number): void {
  const polar = (a: number, r: number): V => [Math.cos(a) * r, y + 7, out * Math.sin(a) * r];
  const n = 48;
  for (let i=0; i<n; i++) {
    const a = i * 2 * Math.PI / n, b = (i+1) * 2 * Math.PI / n;
    strut(g, polar(a, 2.765), polar(b, 2.765), 0.256, red, uv, false);
    if (i < n/2) tube(g, polar(a, TRACK), polar(b, TRACK), 0.04, 0.04, 6, black);
    if (i % 4 === 0) {
      strut(g, polar(a, 0.45), polar(a, 2.77), 0.14, cinder, uv, false);
      strut(g, polar(a, 0.8), polar(a+0.52, 2.73), 0.08, tile, uv, false);
    }
  }
  for (const [lo, hi, r, tone] of [[6.69,7.28,0.64,spruce], [7.28,8.75,0.235,tile], [6.56,6.69,0.65,red]] as const) {
    tube(g, [0, y+lo, 0], [0, y+hi, 0], r, r, 24, tone);
  }
  for (let i=0; i<12; i++) {
    const a = i * Math.PI / 6;
    const p = (j: number): V => [0.66*Math.cos(j), y+6.56, 0.66*Math.sin(j)];
    face(g, p(a), p(a+Math.PI/12), p(a+Math.PI/6), [0,y+6.56,0], [0,-1,0], black);
  }
}

function stop(view: CountryView, g: GeoBuilder, lit: GeoBuilder, art: GeoBuilder, { frame, y, out }: typeof PLATFORMS[number]): void {
  const box = (x: number, h: number, z: number, w: number, height: number, l: number, color: RGB, dest=g) =>
    boxC(dest, x-w/2, y+h, z-l/2, x+w/2, y+h+height, z+l/2, color, h>0.18);
  const beam = (a: V, b: V, r: number, color: RGB) =>
    strut(g, [a[0], a[1]+y, a[2]], [b[0], b[1]+y, b[2]], r, color, uv);
  const sign = (d: number, w: number, h: number, z: number, side: boolean, row: number) => {
    const half = w/2, dz = z*d;
    const height = w*(row === 0 ? 0.175 : 0.139);
    const a = (x: number, v: number): V => side ? [dz, y+v, -x*d] : [x*d, y+v, dz];
    const low = 1 - [190,339,496][row]! / 512;
    const high = 1 - [8,196,354][row]! / 512;
    face(art, a(-half,h), a(half,h), a(half,h+height), a(-half,h+height), side ? [d,0,0] : [0,0,d], white,
      [0,low,1,low,1,high,0,high]);
  };
  gear(g, y, out);

  // A recessed rail bed for each cabin. Even an empty berth has a steel screen on
  // the three public sides. Both doors face the narrow, amber-edged boarding island.
  for (const d of sides) {
    const x = d*TRACK;
    box(x, 0.006, 0, 3.18, 0.018, 4.16, black);
    for (const k of sides) {
      box(x+k*1.06, 0.024, 0, 0.085, 0.062, 4.14, cinder);
      box(x, 0.01, k*2.19, 3.17, 0.023, 0.15, brass);
      for (const t of sides) {
        box(x+t*1.59, 0, k*2.08, 0.134, 1.06, 0.134, spruce);
        box(x+t*1.59, 1.06, k*2.08, 0.145, 0.045, 0.145, tile);
      }
      // Low thresholds at both ends let the floor of a departing car slide clear.
      box(x, 0.036, k*2.08, 3.15, 0.11, 0.14, red);
      for (let i=-4; i<=4; i++) box(x+i*0.336, 0.04, k*2.08, 0.138, 0.11, 0.144, ivory);
    }
    box(d*4.68, 0.14, 0, 0.15, 0.09, 4.26, spruce);
    box(d*4.68, 0.98, 0, 0.132, 0.09, 4.26, brass);
    for (let i=-8; i<=8; i++) box(d*4.68, 0.19, i*0.24, 0.043, 0.82, 0.047, cinder);
    for (const k of sides) {
      box(d*1.24, 0.013, k*2.09, 0.34, 0.012, 3.99, brass);
      for (let i=0; i<14; i++) box(d*1.24, 0.025, k*(0.16+0.288*i), 0.24, 0.01, 0.048, ivory);
    }
    for (const k of sides) {
      const px = d * POSTS.x, pz = k * POSTS.z;
      const w = POSTS.half*2;
      box(px, 0, pz, w+0.24, 0.28, w+0.24, cinder);
      box(px, 0.28, pz, w+0.1, 0.6, w+0.1, tile);
      box(px, 0.88, pz, w, 7.26, w, cedar);
      for (const j of sides) box(px + j*0.177, 1.16, pz, 0.023, 6.18, w+0.008, ochre);
      for (const h of [0.88, 1.1, 5.56, 7.6]) box(px, h, pz, w+0.063, 0.132, w+0.063, spruce);
      box(px, 1.013, pz, w+0.025, 0.086, w+0.025, brass);
      box(px, 2.34, pz, w+0.04, 0.53, w+0.04, glow, lit);
      box(px, 2.87, pz, w+0.12, 0.072, w+0.12, spruce);
      beam([px,5.68,pz], [px,7.895,pz-k*2], 0.277, ochre);
      beam([px,5.68,pz], [px-d*1.88,8.37,pz], 0.277, cedar);
    }
    box(POSTS.x*d, 7.74, 0, 0.36, 0.58, 11.6, cedar);
    box(POSTS.x*d, 7.715, 0, 0.14, 0.04, 10.03, glow, lit);
    box(d*6.34, 5.69, 0, 0.17, 1.45, 8.9, spruce);
    sign(d, 8.57, 5.79, 6.434, true, out === 1 ? 1 : 2);
    for (const k of sides) box(d*6.35, 7.04, k*3.42, 0.105, 1.0, 0.105, spruce);
  }

  // Light folded roof with wide slots on the line side for the cable and rollers.
  for (const d of sides) {
    const profile = (x: number, h: number, z: number): V => [d*x, y + 9.92 - x * 0.21 + h, z];
    const panel = (l: number, r: number, back: number) => {
      const a = back * -out, b = 6.23*out;
      const quad = (h: number, faceUp: number, tint: RGB) =>
        face(g, profile(l,h,a), profile(r,h,a), profile(r,h,b), profile(l,h,b), [0,faceUp,0], tint);
      quad(0.12, 1, spruce);
      quad(-0.056, -1, cedar);
      for (const z of [a,b]) {
        face(g, profile(l,-0.06,z), profile(r,-0.06,z), profile(r,0.12,z), profile(l,0.12,z), [0,0,Math.sign(z)], brass);
      }
      for (const x of [l,r]) {
        face(g, profile(x,-0.06,a), profile(x,-0.06,b), profile(x,0.12,b), profile(x,0.12,a), [d*(x === r ? 1 : -1),0,0], spruce);
      }
      const count = Math.ceil((r-l)/0.71);
      for (let i=1; i<=count; i++) {
        const x = l+(r-l)*i/count;
        box(d*x,10.035-x*0.21, (a+b)/2, 0.057, 0.087, Math.abs(b-a), [0.052,0.152,0.161]);
      }
    };
    panel(0, 2.05, 5.7);
    panel(2.05, 3.95, 3.46);
    panel(3.95, 7.48, 5.7);
    for (const z of [-out*2.84,0,out*2.84,out*4.74]) {
      beam([0,9.61,z], [d*7.44,8.05,z], 0.362, ochre);
      beam([0,8.51,z], [d*6,8.46,z], 0.264, cedar);
      beam([0,9.61,z], [d*2,8.52,z], 0.135, spruce);
    }
    box(d*7.48, 8.085, 0.27*out, 0.18, 0.33, 12.15, spruce);
  }
  box(0, 8.28, 0, 0.44, 0.5, 7.16, black);
  box(0, 5.16, 4.88*out, 11.79, 2.2, 0.32, spruce);
  box(0, 5.045, 4.88*out, 11.93, 0.112, 0.41, red);
  box(0, 7.36, 4.88*out, 11.93, 0.172, 0.41, brass);
  sign(out, 11.5, 5.235, 5.05, false, 0);
  sign(-out, 10.93, 5.51, -4.705, false, out === 1 ? 1 : 2);
  for (const d of sides) {
    box(0, 3.54, d*2.3, 2.03, 0.095, 0.23, spruce);
    box(0, 3.48, d*2.3, 1.97, 0.060, 0.166, glow, lit);
    for (const k of sides) box(k*0.88, 3.635, d*2.3, 0.036, 4.835, 0.036, black);
  }
  view.city.overhangs.add(-7.48,-5.7,7.48,5.7,y+7.85,frame);
  for (const builder of [g,lit,art]) builder.stand(frame);
}

export function buildKestrelStations(view: CountryView): (night: number) => void {
  const g = new GeoBuilder(true), lamps = new GeoBuilder(true), art = new GeoBuilder();
  for (const p of PLATFORMS) stop(view, g, lamps, art, p);
  const map = boards();
  view.city.kitTextures.push(map);
  const frame = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.11 });
  const signs = new THREE.MeshBasicMaterial({ map });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  view.add(g.build(), frame, { name: 'kestrel-stations', shadow: true, split: false });
  view.add(art.build(), signs, { name: 'kestrel-station-signs', receive: false, split: false });
  view.add(lamps.build(), glow, { name: 'kestrel-station-lights', receive: false, split: false });
  return night => {
    glow.color.setScalar(1.25+night*3.75);
    signs.color.setScalar(1+night*0.84);
    frame.emissive.setRGB(0.039*night, 0.022*night, 0.008*night);
  };
}

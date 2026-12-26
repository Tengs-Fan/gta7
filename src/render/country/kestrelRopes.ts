// The haul ropes are also the rails. Sample each span separately so the last roller
// meets the sheaves even on the break in grade above the lowest timberline.
import * as THREE from 'three';
import { lerp } from '../../core/math';
import { TRAM_LENGTH, tramPoint, tramHeight } from '../../world/country/kestrelLift';
import { PYLONS, TRACK } from '../../world/country/kestrelVenues';
import { tube } from '../city/parks';
import { GeoBuilder, type RGB } from '../geo';
import { strut } from '../setPieceModels';
import type { CountryView } from './index';
import { boxC, type V } from './parts';

const steel: RGB = [0.24, 0.29, 0.31];
const silver: RGB = [0.6, 0.68, 0.68];
const petrol: RGB = [0.029, 0.115, 0.138];
const rope: RGB = [0.071, 0.085, 0.094];
const orange: RGB = [0.81, 0.14, 0.016];
const uv = [0, 0, 1, 0, 1, 1, 0, 1];

function tower(g: GeoBuilder, lamp: GeoBuilder, { frame, t, y, ground }: typeof PYLONS[number]): void {
  const beam = (a: V, b: V, w: number, color = steel) => strut(g, a, b, w, color, uv, false);
  const foot = ground + 1.54;
  const neck = y + 1.8;
  boxC(g, -1.54, ground - 4.6, -1.54, 1.54, foot, 1.54, [0.37,0.38,0.34]);
  boxC(g, -1.55, foot-0.33, -1.55, 1.55, foot-0.13, 1.55, orange);

  // Four tapered lattice faces. Double the diagonals just below the head where the
  // crossarm takes the full weight of two cars.
  const bays = Math.ceil((neck - foot) / 3.75);
  const corner = (bay: number, dx: number, dz: number): V => {
    const q = bay / bays;
    const r = lerp(1.28, 0.74, q);
    return [dx * r, lerp(foot, neck, q), dz * r];
  };
  for (const d of [-1, 1]) {
    for (const k of [-1, 1]) {
      const x = d * 1.28, z = k * 1.28;
      boxC(g, x-0.24, foot, z-0.24, x+0.24, foot+0.23, z+0.24, petrol);
      beam(corner(0, d, k), corner(bays, d, k), 0.21, silver);
      for (let i = 0; i < bays; i++) {
        const a = corner(i + 1, d, k);
        const [m,n] = d === k ? [-d,k] : [d,-k];
        beam(a, corner(i + 1, m,n), 0.126, petrol);
        beam(a, corner(i, m,n), 0.1);
        if (i >= bays - 2) beam(corner(i,d,k), corner(i + 1,m,n), 0.1);
      }
    }
    // The narrow ladder up the south side and the handrail around the inspection deck.
    beam([d * 0.27, foot, 1.46], [d * 0.27, neck, 0.92], 0.052, orange);
    boxC(g, -4.57, neck+0.58, d*0.91-0.072, 4.57, neck+0.69, d*0.91+0.072, silver, true);
    for (let x = -4.4; x < 4.5; x += 1.1) beam([x,neck-0.19,d*0.91], [x,neck+0.64,d*0.91], 0.066, steel);
    boxC(g, -4.6, neck-0.82, d*0.74-0.152, 4.6, neck-0.21, d*0.74+0.152, petrol, true);
    boxC(g, -4.62, neck-0.83, d*0.74-0.167, 4.62, neck-0.72, d*0.74+0.167, orange, true);
    for (const k of [-1,1]) beam([k*0.73, y-2.65, d*0.74], [k*2.34, neck-0.39, d*0.74], 0.18, petrol);
    // Split saddles follow the local tangent. Their cheeks stay inboard of the moving hanger.
    const x = d * TRACK;
    for (const k of [-1,1]) {
      const at = (z: number) => tramHeight(t - z / TRAM_LENGTH) - 0.235;
      const z = k * 0.67;
      beam([x-d*0.65, neck-0.22, z], [x-d*0.65, at(z), z], 0.18, silver);
      beam([x-d*0.67, at(z), z], [x-d*0.37, at(z), z], 0.18, petrol);
      beam([x-d*0.36, at(0), 0], [x-d*0.36, at(k*1.54), k*1.54], 0.14, petrol);
      for (let i=0; i<3; i++) {
        const v = k * (0.24 + 0.48*i);
        const h = at(v);
        tube(g, [x-d*0.46,h,v], [x-d*0.19,h,v], 0.068, 0.068, 6, silver);
        tube(g, [x-d*0.24,h,v], [x-d*0.095,h,v], 0.21, 0.21, 10, orange);
      }
    }
    boxC(g, d*4.31-0.09, neck+0.67, -0.09, d*4.31+0.09, neck+0.93, 0.09, petrol);
    boxC(lamp, d*4.31-0.084, neck+0.93, -0.084, d*4.31+0.084, neck+1.08, 0.084, orange);
  }
  for (let h = foot + 0.3; h < neck - 0.25; h += 0.38) {
    const z = lerp(1.46, 0.92, (h-foot)/(neck-foot));
    beam([-0.27,h,z], [0.27,h,z], 0.042, silver);
  }
  boxC(g, -4.6, neck-0.24, -1, 4.6, neck-0.14, 1, steel, true);
  g.stand(frame);
  lamp.stand(frame);
}

export function buildKestrelRopes(view: CountryView): (night: number) => void {
  const g = new GeoBuilder(true), lamp = new GeoBuilder(true);
  for (const pylon of PYLONS) tower(g, lamp, pylon);
  const level = 3.6 / TRAM_LENGTH;
  const ends = [0, level, ...PYLONS.map(p => p.t), 1 - level, 1];
  for (const side of [-TRACK, TRACK]) {
    let last = tramPoint(0, side);
    for (let i=1; i<ends.length; i++) {
      const start = ends[i-1]!, end = ends[i]!;
      const count = Math.ceil(TRAM_LENGTH * (end-start) / 2);
      for (let j=1; j<=count; j++) {
        const p = tramPoint(lerp(start, end, j / count), side);
        tube(g, [last.x,last.y,last.z], [p.x,p.y,p.z], 0.04, 0.04, 6, rope);
        last = p;
      }
    }
  }
  view.add(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.32, roughness: 0.59 }), { name: 'kestrel-ropes', shadow: true, split: false });
  const lights = new THREE.MeshBasicMaterial({ vertexColors: true });
  view.add(lamp.build(), lights, { name: 'kestrel-tower-lamps', split: false, receive: false });
  return night => lights.color.setScalar(1.5 + night * 4.8);
}

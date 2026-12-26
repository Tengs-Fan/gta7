// The narrow salt-water crossing above the Beacon Run. Continuous ribbons over the same
// vertical curve as the car and the boat cameras, with thick joints only at the bearings.
import * as THREE from 'three';
import { CURB_H, SEABED_Y, WATER_Y } from '../../world/constants';
import { BRIDGE_BOX, BRIDGE_CHANNEL, BRIDGE_SLAB, bridgeHeight, KESTREL_HALF } from '../../world/country/kestrelBridge';
import { setGroundAttribute } from '../city/surfaces';
import { GeoBuilder, type RGB } from '../geo';
import type { CountryView } from './index';
import { buildKestrelArch } from './kestrelArch';
import { boxC, face, type V } from './parts';

const { minX, maxX, minZ, maxZ } = BRIDGE_BOX;
const cx = (minX + maxX) / 2;
const band: RGB = [0.38, 0.42, 0.43];
const ivory: RGB = [0.86, 0.84, 0.80];
const cream: RGB = [0.74, 0.74, 0.66];
const yellow: RGB = [0.86, 0.50, 0.057];
const tide = WATER_Y + 0.64;
const up: V = [0, 1, 0];

/** Shadow lines, tidal staining and the pale face of the masonry under the arch feet. */
function seawall(g: GeoBuilder, ax: number, az: number, bx: number, bz: number, towards: V): void {
  const a = bridgeHeight(az) - BRIDGE_SLAB, b = bridgeHeight(bz) - BRIDGE_SLAB;
  const s = (ax + az) / 3, t = (bx + bz) / 3;
  const run = (lo: number, left: number, right: number, tint: RGB) =>
    face(g, [ax, lo, az], [bx, lo, bz], [bx, right, bz], [ax, left, az], towards, tint,
      [s, lo / 3, t, lo / 3, t, right / 3, s, left / 3]);
  run(SEABED_Y, tide, tide, [0.2, 0.29, 0.24]);
  run(tide, tide + 0.4, tide + 0.4, [0.48, 0.48, 0.39]);
  run(tide + 0.4, a, b, ivory);
}

export function buildKestrelDeck(view: CountryView): (night: number) => void {
  const deck = new GeoBuilder(true), road = new GeoBuilder(false), paint = new GeoBuilder(true);
  const scale = view.city.ground.tile('road');
  const { minZ: north, maxZ: south } = BRIDGE_CHANNEL;

  for (let z = minZ; z < maxZ; z++) {
    const next = z + 1;
    const a = bridgeHeight(z), b = bridgeHeight(next);
    const strip = (g: GeoBuilder, x: number, h: number, v: number, k: number, out: V, tone: RGB, tile = 3) => {
      const l = (x === v ? a + h : x) / tile;
      const r = (x === v ? a + k : v) / tile;
      face(g, [x,a+h,z], [x,b+h,next], [v,b+k,next], [v,a+k,z], out, tone,
        [l, z/tile, l, next/tile, r, next/tile, r, z/tile]);
    };
    strip(road, cx - KESTREL_HALF, 0, cx + KESTREL_HALF, 0, up, ivory, scale);
    strip(deck, minX, -BRIDGE_SLAB, maxX, -BRIDGE_SLAB, [0,-1,0], band);
    const channel = z >= north && z < south;
    if (channel) view.city.overhangs.add(minX, z, maxX, next, Math.min(a,b) - BRIDGE_SLAB);
    for (const d of [-1,1]) {
      const x = cx + d * KESTREL_HALF;
      const end = d < 0 ? minX : maxX;
      strip(deck, x, 0, x, CURB_H, [-d, 0, 0], ivory);
      strip(deck, x, CURB_H, end, CURB_H, up, ivory);
      strip(deck, end, CURB_H, end, -BRIDGE_SLAB, [d, 0, 0], band);
      if (!channel) seawall(deck, end, z, end, next, [d,0,0]);
      if (z < maxZ - 5) {
        strip(paint, cx + d*0.075, 0.008, cx + d*0.201, 0.008, up, yellow);
        strip(paint, x - d*0.456, 0.008, x - d*0.324, 0.008, up, cream);
      }
      if (z % 6 === 0) strip(paint, x - d*0.29, 0.009, x - d*0.19, 0.009, up, band);
    }
  }
  for (const d of [-1, 1]) {
    const z = d < 0 ? south : north;
    seawall(deck, minX, z, maxX, z, [0,0,d]);
    const h = bridgeHeight(z);
    boxC(deck, minX, h - BRIDGE_SLAB - 0.31, z - 0.21, maxX, h - BRIDGE_SLAB, z + 0.21, band, true);
    boxC(paint, cx - KESTREL_HALF, h - 0.015, z - 0.08, cx + KESTREL_HALF, h + 0.013, z + 0.08, [0.042,0.051,0.057]);
    for (const x of [minX-0.85,maxX]) {
      const spring = z - d * 5;
      const top = bridgeHeight(spring);
      boxC(deck, x, SEABED_Y, spring - 3, x+0.85, tide, spring+3, [0.20,0.29,0.24]);
      boxC(deck, x, tide, spring - 3, x+0.85, top, spring+3, ivory);
    }
  }

  const concrete = view.city.surface('concrete', 1, 3);
  concrete.vertexColors = true;
  view.add(deck.build(), view.city.wet.patch(concrete), { name: 'kestrel-deck', shadow: true, split: false });
  const asphalt = view.city.wet.patch(view.city.ground.material('road'));
  const roadway = setGroundAttribute(road.build(), [{ start: 0, end: road.vertexCount, fill(x, _y, z, out) {
    out[0] = x - cx;
    out[1] = maxZ - z;
    out[2] = z - minZ;
    out[3] = KESTREL_HALF;
  } }]);
  view.add(roadway, view.city.ground.patch(asphalt, 'road'), { name: 'kestrel-bridge-road', split: false });
  const stripes = new THREE.MeshStandardMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  view.add(paint.build(), view.city.wet.patch(stripes), { name: 'kestrel-bridge-paint', split: false });
  return buildKestrelArch(view, cx, maxZ, minZ, bridgeHeight);
}

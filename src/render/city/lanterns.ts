// The lanterns of the parks, Civic Plaza and the promenade (world/parkLamps.ts): a cast iron post and a six-sided lantern under
// a hood. Their glass is one mesh, with the bulbs over the cafe tables (parks.ts). What they light: halos and pools on the
// ground with the street lamps' own (props.ts), the baked night light and High's nearest spots (streetLighting.ts).

import * as THREE from 'three';
import type { ParkLamp } from '../../world/parkLamps';
import { wallLamps, WALL_LAMP, type WallLamp } from '../../world/wallLamps';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import { dockNight } from './dockLight';
import type { CityView } from './index';
import { LodBatch } from './kitLod';
import { frame, tube } from './parks';

const IRON: RGB = [0.035, 0.05, 0.043];
const WARM: RGB = [1, 0.84, 0.6];

/** The post's outline: height and radius. */
const POST = [[0, 0.17], [0.07, 0.17], [0.12, 0.135], [0.52, 0.1], [0.56, 0.12], [0.61, 0.12], [0.66, 0.062], [2.2, 0.05], [2.23, 0.07], [2.28, 0.07], [2.31, 0.048], [3.04, 0.04], [3.12, 0.09], [3.18, 0.115]] as const;
const HOOD = [[3.62, 0.25], [3.65, 0.25], [3.74, 0.13], [3.8, 0.09], [3.84, 0.035], [3.95, 0.012]] as const;

function lantern(near: GeoBuilder, far: GeoBuilder, glass: GeoBuilder, p: ParkLamp): void {
  const at = frame(p.x, p.y, p.z, (p.x * 7 + p.z) % 1.05);
  for (const line of [POST, HOOD]) {
    for (let i = 1; i < line.length; i++) {
      const [[y0, r0], [y1, r1]] = [line[i - 1]!, line[i]!];
      // Flutes on the bell at its foot.
      tube(near, at(0, y0, 0), at(0, y1, 0), r0, r1, y0 > 3.1 ? 6 : 10, y0 === 0.12 ? scaleRgb(IRON, 0.8) : IRON);
    }
  }
  tube(near, at(0, 3.62, 0), at(0, 3.621, 0), 0.25, 0.0, 6, scaleRgb(IRON, 4));
  for (const [y0, r0, y1, r1] of [[0, 0.16, 0.6, 0.11], [0.6, 0.06, 3.1, 0.045], [3.1, 0.08, 3.2, 0.12], [3.62, 0.25, 3.92, 0.02]] as const) tube(far, at(0, y0, 0), at(0, y1, 0), r0, r1, 5, IRON);
  // The bars between the panes.
  for (let k = 0; k < 6; k++) {
    const [c, s] = [Math.cos((k / 6) * 6.2832), Math.sin((k / 6) * 6.2832)];
    tube(near, at(c * 0.118, 3.18, s * 0.118), at(c * 0.2, 3.63, s * 0.2), 0.009, 0.009, 3, IRON);
  }
  // Brightest where the lamp hangs, in the panes' upper half.
  tube(glass, at(0, 3.18, 0), at(0, 3.38, 0), 0.108, 0.144, 6, scaleRgb(WARM, 0.8));
  tube(glass, at(0, 3.38, 0), at(0, 3.62, 0), 0.144, 0.187, 6, WARM);
}

/** An enamelled shade on a bent pipe off the wall, open downwards. */
function wallLamp(near: GeoBuilder, far: GeoBuilder, glass: GeoBuilder, p: WallLamp): void {
  // `out` m from the wall, `up` m over the bulb.
  const at = (out: number, up: number): [number, number, number] => [p.x + p.dx * (out - WALL_LAMP.out), p.y + up, p.z + p.dz * (out - WALL_LAMP.out)];
  const ENAMEL: RGB = [0.03, 0.07, 0.05];
  const pipe: Array<[number, number]> = [[0, 0.16], [0.16, 0.3], [0.36, 0.42], [0.54, 0.4], [0.62, 0.28]];
  tube(near, at(0, 0.16), at(0.03, 0.16), 0.09, 0.09, 8, IRON);
  for (let i = 1; i < pipe.length; i++) tube(near, at(...pipe[i - 1]!), at(...pipe[i]!), 0.02, 0.02, 6, IRON);
  for (const g of [near, far]) {
    tube(g, at(0.62, 0.3), at(0.62, 0.14), 0.045, 0.075, 10, ENAMEL);
    tube(g, at(0.62, 0.14), at(0.62, -0.04), 0.075, 0.23, 10, ENAMEL);
  }
  tube(near, at(0.62, -0.035), at(0.62, 0.12), 0.225, 0.07, 10, [0.6, 0.58, 0.52]);
  // The bulb, and the light on the inside of the shade.
  tube(glass, at(0.62, 0.01), at(0.62, 0.011), 0.17, 0, 10, WARM);
  tube(glass, at(0.62, -0.05), at(0.62, 0.01), 0.045, 0.06, 8, WARM);
}

/** Every lantern: its post into `posts` (the promenade's railings and the parks' things share one material and its draws), its panes into `glass`. */
export function lanternPosts(view: CityView, posts: LodBatch, glass: GeoBuilder): void {
  for (const p of view.world.parkLamps) {
    posts.open(p.x, p.z);
    lantern(posts.near, posts.far, glass, p);
  }
  for (const p of wallLamps(view.world.layout)) {
    posts.open(p.x, p.z);
    wallLamp(posts.near, posts.far, glass, p);
  }
}

export class Lanterns {
  private readonly glass = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });

  /** `glass`: what else shines with them. */
  constructor(view: CityView, glass: GeoBuilder) {
    if (view.software) {
      const posts = new LodBatch('no-uv');
      lanternPosts(view, posts, glass);
      view.addLod(posts, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'lantern-posts', true);
    }
    this.glass.name = 'lantern-glass';
    view.add(glass.build(), this.glass, { name: 'lantern-glass', split: false });
  }

  /** `lamps`: how strongly the street lamps shine. */
  update(lamps: number): void {
    // By day white glass under a hood; at night as bright as the street lamps' lenses. A pane is a hundred times their size
    // to the eye and must look lit as soon as it is: at dusk (0.15) already four tenths of the way there.
    const k = Math.sqrt(lamps);
    dockNight.value = lamps;
    this.glass.color.setRGB(0.42 + k * 1.2, 0.42 + k * 1.13, 0.42 + k * 1.0);
  }
}

// Switchback Road. The stations are metres up the climb, with +1 the right shoulder
// looking uphill. The steel, its posts and the collision boxes share the same survey.
import type { StaticGrid } from '../colliders';
import { frameAt, type Frame } from '../frame';
import {
  addRoadsideColliders, guardrails, SIGN_SIZES, type Guardrail, type RoadPost, type Roadside, type RoadSign, type Side, type SignFace,
} from './mountainSafety';
import { KESTREL_HALF, TURNOUTS, kestrelGround, kestrelPoint } from './kestrel';
import { ravenGround } from './raven';

export const KESTREL_VIEWPOINTS = [
  { ...TURNOUTS[0], name: 'Orca Bluff' },
  { ...TURNOUTS[1], name: 'Sunrise Point' },
] as const;

export const RAIL_OFFSET = KESTREL_HALF + 1;

// Each outside bend protects the drop to the next shelf. The two parking aprons
// interrupt the first two hairpins. The gaps at 509 and 1301 lead into clear gullies.
const spans: readonly [side: Side, from: number, to: number][] = [
  [-1, 2, 230],
  [1, 338, 389], [1, 434, 497], [1, 521, 715], [1, 764, 786],
  [-1, 807, 879], [-1, 899, 937], [-1, 951, 1233],
  [1, 1249, 1287], [1, 1313, 1334], [1, 1389, 1407],
];

function shoulder(s: number, offset: number): RoadPost {
  const p = kestrelPoint(s);
  const x = p.x - Math.cos(p.heading) * offset;
  const z = p.z + Math.sin(p.heading) * offset;
  return { x, z, y: kestrelGround(x, z), heading: p.heading };
}

export function kestrelRails(): Guardrail[] {
  return guardrails(spans, RAIL_OFFSET, shoulder);
}

/** One flexible roadside delineator every 24 m where there is no steel or driveway. */
export function kestrelDelineators(): RoadPost[] {
  const posts: RoadPost[] = [];
  for (const side of [-1, 1] as const) for (let s = 40; s < 1400; s += 24) {
    if (spans.some(([bank, a, b]) => side === bank && s >= a - 5 && s <= b + 5)) continue;
    if (TURNOUTS.some((bay, i) => side === (i ? 1 : -1) && Math.abs(s - bay.s) < 29)) continue;
    if (side === 1 && (Math.abs(s - 509) < 14 || Math.abs(s - 1301) < 15)) continue;
    posts.push(shoulder(s, side * RAIL_OFFSET));
  }
  return posts;
}

export function kestrelSigns(): RoadSign[] {
  const signs: RoadSign[] = [];
  // At Raven Head put both advance boards on the inland verge of the Seawall Sprint.
  for (const dir of [1, -1] as const) {
    const x = -3480 - dir * 21, z = -359;
    signs.push({ face: dir > 0 ? 'ravenLeft' : 'ravenRight', frame: frameAt(0, 0, x, z, Math.atan2(-dir * 24, -9)), y: ravenGround(x, z) });
  }

  function board(s: number, dir: Side, side: Side, face: SignFace): void {
    const { width } = SIGN_SIZES[face];
    const p = shoulder(s, side * (width > 2 ? 7.1 : 5.96));
    // Face the driver on approach, even where the road is already turning.
    const approach = s - dir * 25;
    const eye = shoulder(approach, dir * 1.85);
    if (approach < 0) eye.z -= approach; // Extend the approach along the straight bridge.
    const frame = frameAt(0, 0, p.x, p.z, Math.atan2(eye.x - p.x, eye.z - p.z));
    signs.push({ face, frame, y: p.y });
  }

  board(5, 1, 1, 'uphill');
  board(57, 1, 1, 'welcome');
  board(92, 1, 1, 'limit');
  board(83, -1, -1, 'downhill');
  board(143, 1, 1, 'turnRight');
  board(349, -1, -1, 'turnLeft');
  board(189, 1, -1, 'bluffLeft');
  board(315, -1, -1, 'bluffRight');
  board(491, 1, 1, 'jumpRight');
  board(636, 1, 1, 'turnLeft');
  board(840, -1, -1, 'turnRight');
  board(675, 1, 1, 'pointRight');
  board(797, -1, 1, 'pointLeft');
  board(965, 1, 1, 'distance');
  board(1090, 1, 1, 'turnRight');
  board(1284, -1, -1, 'turnLeft');
  board(1318, -1, 1, 'jumpLeft');
  board(1367, -1, -1, 'grade');
  board(1380, 1, 1, 'lodge');

  // Face both ways on the same post. Leave the view through each turnout open.
  function bend(side: Side, stations: number[]): void {
    for (const s of stations) {
      const p = shoulder(s, side * 5.83);
      signs.push({
        face: side < 0 ? 'right' : 'left', back: side < 0 ? 'left' : 'right',
        frame: frameAt(0, 0, p.x, p.z, p.heading + Math.PI), y: p.y,
      });
    }
  }
  bend(-1, [206, 224, 284, 301]);
  bend(1, [697, 713, 767, 783]);
  bend(-1, [1150, 1165, 1180, 1195, 1210, 1225, 1237]);
  // A low field guide in the far corner of each bay, looking in towards the pull-off.
  KESTREL_VIEWPOINTS.forEach((bay, i) => {
    const side = i ? 1 : -1;
    const x = bay.x + side * 7.1, z = bay.z - side * 7;
    signs.push({ face: i ? 'sunrise' : 'orca', frame: frameAt(0, 0, x, z, -side * Math.PI / 2), y: kestrelGround(x, z) });
  });
  return signs;
}

export function kestrelBenches(): { frame: Frame; y: number }[] {
  return KESTREL_VIEWPOINTS.map((bay, i) => {
    const side = i ? 1 : -1;
    const x = bay.x + side * 7.1, z = bay.z + side * 7;
    return { frame: frameAt(0, 0, x, z, side * Math.PI / 2), y: kestrelGround(x, z) };
  });
}

/** Two low log bumpers mark the drop beyond each gravel apron, with a walk between. */
export function kestrelBumpers(): { frame: Frame; y: number }[] {
  return KESTREL_VIEWPOINTS.flatMap((bay, i) => [-3.9, 3.9].map((dz) => {
    const side = i ? 1 : -1;
    const x = bay.x + side * 6.42, z = bay.z + dz;
    return { frame: frameAt(0, 0, x, z, side * Math.PI / 2), y: kestrelGround(x, z) };
  }));
}

export function kestrelRoadside(): Roadside {
  return {
    rails: kestrelRails(), delineators: kestrelDelineators(), signs: kestrelSigns(),
    benches: kestrelBenches(), bumpers: kestrelBumpers(),
    foot: (face, x, z) => face.startsWith('raven') ? ravenGround(x, z) : kestrelGround(x, z),
  };
}

export function addKestrelSafetyColliders(grid: StaticGrid, road = kestrelRoadside()): void {
  addRoadsideColliders(grid, road);
}

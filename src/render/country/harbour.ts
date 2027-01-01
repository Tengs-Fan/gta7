// Raised pavements and quay walls on the urban stretch of the outer road network.
import * as THREE from 'three';
import { CURB_H, SEABED_Y } from '../../world/constants';
import { frameAt } from '../../world/frame';
import { harbourBuildings } from '../../world/country/harbour';
import { DOWNTOWN_PARKING, MOTOR_COURTS, DOWNTOWN_BLOCKS, DOWNTOWN_JUNCTIONS, DOWNTOWN_RIM, QUAY, margins, cityRoadDistance, onDowntown } from '../../world/country/downtown';
import { slab, wall } from './quaySlabs';
import { boxC } from './parts';
import { buildCedarStalls } from './cedarStalls';
import { rectRange, setGroundAttribute, type GroundSurfaces } from '../city/surfaces';
import { addPavement, FIRST, kerbFaces, pave } from './westPaving';
import { INLET_JUNCTIONS, INLET_KERBS, inletRoadDistance } from '../../world/country/inlet';
import { GeoBuilder } from '../geo';
import type { CountryView } from './index';
import { buildRavenHead } from './raven';
import { buildInlet } from './inlet';
import { buildWestCity } from './westCity';
import { buildRivetYard } from './rivetYard';
import { buildNarrows } from './narrows';
import { buildCedarGardens } from './cedarGardens';
import { buildCedarPier } from './cedarPier';
import { buildAnchorage } from './anchorage';
import { buildLanternLane } from './lanternLane';
import { buildHarbourWalk } from './harbourWalk';
import { buildCapstan } from './capstan';
import { buildMariner } from './mariner';
import { buildSteamClock } from './steamClock';
import { buildWestSkyline } from './westSkyline';
import { buildWindward } from './windward';
import { buildPender } from './pender';
import { buildSounding } from './sounding';
import { buildStraitPark } from './straitPark';
import { buildHarbourTowers } from './burrardTowers';

function parking(view: CountryView, paint: GeoBuilder): void {
  const tar = new GeoBuilder();
  const { ground, wet } = view.city;
  const ranges = MOTOR_COURTS.map(({ minX, minZ, maxX, maxZ }) => {
    const rect = [minX, minZ, maxX, maxZ] as const;
    const start = tar.vertexCount;
    tar.flat(...rect, CURB_H + 0.012, { kind: 'world', scale: ground.tile('lot') });
    return rectRange(start, tar.vertexCount, rect);
  });
  const asphalt = ground.patch(wet.patch(ground.material('lot')), 'lot');
  view.add(setGroundAttribute(tar.build(), ranges), asphalt, { name: 'cedar-parking', split: false });

  const y = CURB_H + 0.02, uv = { kind: 'unit' } as const;
  for (const { x, z, heading } of DOWNTOWN_PARKING) {
    // Open at the nose so drivers see the way to the street.
    paint.flat(-1.55, -2.95, -1.45, 2.95, y, uv);
    paint.flat(1.45, -2.95, 1.55, 2.95, y, uv);
    paint.flat(-1.45, -2.95, 1.45, -2.85, y, uv);
    paint.stand(frameAt(0, 0, x, z, heading));
  }
}

/** Downtown's outer pavements, each from its kerb round to the sea or to the next district. */
const MARGINS = margins.map((kerb) => ({
  kerb,
  // Walk the outer kerb until a bridge cut, then close along the sea.
  ends: kerb[1] === 111 ? DOWNTOWN_RIM.subarray(0, -2) : kerb[0] === -3303 ? [-3268, 256] : [],
}));

export function downtownPavement(ground?: GroundSurfaces) {
  return {
    tops: pave([...DOWNTOWN_BLOCKS.map((outline) => ({ outline })), ...MARGINS.map(({ kerb, ends }) => ({ outline: [...kerb, ...ends] }))], INLET_KERBS.paving, FIRST.cedar, ground?.tile('kerb')),
    kerbs: kerbFaces([
      ...DOWNTOWN_BLOCKS.map((line) => ({ line })),
      ...MARGINS.flatMap(({ kerb, ends }) => [{ line: kerb, closed: false }, ...(ends.length ? [{ line: [...kerb.slice(-2), ...ends, kerb[0]!, kerb[1]!], closed: false }] : [])]),
    ], ground?.tile('curb')),
  };
}

/** The crossings, in the roads' own worn white paint. */
export function downtownPaint(g: GeoBuilder): void {
  for (const [x, z] of DOWNTOWN_JUNCTIONS) crossings(g, x, z, cityRoadDistance);
  for (const { x, z } of INLET_JUNCTIONS) crossings(g, x, z, inletRoadDistance);
}

function crossings(g: GeoBuilder, x: number, z: number, far: (x: number, z: number) => number): void {
  const uv = { kind: 'world', scale: 4 } as const;
  for (const dir of [-1, 1]) {
    const a = dir === 1 ? 5.5 : -8.5;
    const [east, south] = [far(x + dir * 7.5, z) < 0.1, far(x, z + dir * 7.5) < 0.1];
    for (let j = -4.6; j < 4.6; j += 1) {
      if (east) g.flat(x + a, z + j, x + a + 3, z + j + 0.49, 0.024, uv);
      if (south) g.flat(x + j, z + a, x + j + 0.49, z + a + 3, 0.024, uv);
    }
  }
}

export function buildHarbour(view: CountryView): void {
  const land = new GeoBuilder(false);
  slab(land, DOWNTOWN_RIM, 0);
  wall(land, DOWNTOWN_RIM, SEABED_Y);
  view.add(land.build(), view.city.wet.patch(view.city.surface('concrete')), { name: 'cedar-seawall', split: false });
  const { tops, kerbs } = downtownPavement(view.city.ground);
  addPavement(view, 'cedar-pavements', tops, kerbs, undefined, true);

  const paint = new GeoBuilder(false);
  parking(view, paint);
  view.add(paint.build(), new THREE.MeshStandardMaterial({ color: 0xdedccc, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), {
    name: 'cedar-bays',
  });

  // The seawall walk changes to timber along the water's edge. Its opening between
  // the pines frames the view of the market when you turn in from the water.
  const planks = new GeoBuilder(false);
  planks.flat(-3838, -76, -3820, 78, CURB_H + 0.004, { kind: 'world', scale: 3 });
  planks.flat(QUAY.minX, 132, -3639, QUAY.maxZ, CURB_H + 0.004, { kind: 'world', scale: 3 });
  view.add(planks.build(), view.city.wet.patch(view.city.surface('wood')), { name: 'cedar-boardwalk', split: false });
  buildCedarGardens(view);
  buildStraitPark(view);
  buildSounding(view);
  buildPender(view);
  buildCedarStalls(view);
  const wells = new GeoBuilder(true);
  for (const p of view.world.layout.props)
    if (p.kind === 'tree' && onDowntown(p.x, p.z)) {
      boxC(wells, p.x - 0.74, CURB_H, p.z - 0.74, p.x + 0.74, CURB_H + 0.018, p.z + 0.74, [0.087, 0.057, 0.038]);
    }
  view.add(wells.build(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    name: 'cedar-tree-wells',
  });
  buildRavenHead(view);
  buildInlet(view);
  buildWestCity(view);
  buildRivetYard(view);
  buildNarrows(view);
  buildCedarPier(view);
  buildHarbourWalk(view);
  buildAnchorage(view);
  const walls = buildHarbourTowers(view, harbourBuildings);
  if (walls) {
    buildWestSkyline(view, walls);
    buildWindward(view, walls.glass);
  }
  buildLanternLane(view);
  buildSteamClock(view);
  buildCapstan(view);
  buildMariner(view);
}

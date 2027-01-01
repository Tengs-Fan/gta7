// Where the third chapter takes place: Cedar Harbour, Kiln Point, Southbank, the two mountains and the lake. The west coast
// is surveyed by hand (world/country), so its places are given in metres and not looked for.

import { toWorld, worldHeading } from '../../world/frame';
import { ANCHORAGE } from '../../world/country/anchorage';
import { capstanDoor } from '../../world/country/inletRow';
import { PILOT_LANDING } from '../../world/country/pilotRock';
import { PLATFORMS } from '../../world/country/kestrelVenues';
import { STEAM_CLOCK } from '../../world/country/steamClock';
import type { StaticWorld } from '../../world/staticWorld';
import { laneAt, type LaneSpot } from './spots';

export interface At {
  x: number;
  z: number;
  heading: number;
}
type Point = readonly [x: number, z: number];

const EAST = Math.PI / 2;
const WEST = -Math.PI / 2;

/** The weighmaster's place, under the steam clock. Nobody has one where there is no Cedar Harbour. */
const CLOCK: At = { x: STEAM_CLOCK.x - 3.6, z: STEAM_CLOCK.z + 0.3, heading: Math.PI };
export const weighmaster = (world: StaticWorld): At | undefined => (world.layout.plan.sights?.some((s) => s.id === 'tower') ? CLOCK : undefined);

// --- Light Goods ----------------------------------------------------------------

const door = capstanDoor(1.4);
/** The courier's way from the hotel to the kerb on Pacific Way, through Lantern Lane. She stops where it says so. */
const WALK: ReadonlyArray<{ x: number; z: number; stop?: boolean }> = [
  { x: door.x, z: door.z },
  { x: -3515.5, z: 8.5 },
  { x: -3515.5, z: 22.6 },
  { x: -3538, z: 23.3, stop: true },
  { x: -3560, z: 23.6 },
  { x: -3559.8, z: 40, stop: true },
  { x: -3559.8, z: 60.5 },
  { x: -3557, z: 66 },
  { x: -3557, z: 88, stop: true },
  { x: -3556.6, z: 98 },
  { x: -3560, z: 107.6 },
  { x: -3573, z: 107.8, stop: true },
  { x: -3590, z: 109.6 },
];

// --- Gross Weight ---------------------------------------------------------------

/** Kiln Point, in by the gate from Gull Bridge and up the works lane to the doors of Hull No. 6. */
const KILN = {
  papers: { x: -3536, z: 165, heading: 0 },
  gate: { x: -3624, z: 406, heading: WEST },
  gateman: { x: -3628.5, z: 412, heading: 2.4 },
  doors: { x: -3678, z: 404.6, heading: WEST },
  pallets: { x: -3680, z: 396.4, heading: 0 },
  loaded: { x: -3676, z: 405.4, heading: EAST },
  puffin: { x: -3650.5, z: 277.2, heading: -2.23 },
  quay: { x: -3650, z: 262.5, heading: -1.2 },
  landing: { x: -3710.5, z: 373, heading: EAST },
  rounds: [
    [[-3704, 399.8], [-3686, 399.8]],
    [[-3694, 411.6], [-3656, 411.6]],
    [[-3662, 399.8], [-3640, 399.8]],
  ] as ReadonlyArray<readonly Point[]>,
  posts: [{ x: -3683, z: 395.4, heading: 0 }, { x: -3643, z: 411.5, heading: WEST }] as readonly At[],
};

// --- Dead Weight ----------------------------------------------------------------

const SHIP = ANCHORAGE[0]!;
/** A point of the SALT FINCH's deck: u towards the bow, w to starboard. */
const aboard = (u: number, w: number, h = 0): At => ({ ...toWorld(SHIP.frame, u, w), heading: worldHeading(SHIP.frame, h) });
const deck = (...at: readonly Point[]): readonly Point[] => at.map(([u, w]) => {
  const p = toWorld(SHIP.frame, u, w);
  return [p.x, p.z] as const;
});
const FORWARD = EAST;
const FINCH = {
  course: [[-3862, 540], [-3868, 660], [-3912, 770], [-3990, 812], [-4084, 770], [-4112, 672], [-4074, 572], [-3960, 536]] as readonly Point[],
  /** The foot of the pilot ladder, on the water, and its head on deck. */
  ladder: aboard(-39, -13.6, FORWARD),
  head: aboard(-39, -9.1, FORWARD),
  rounds: [
    deck([-37, 9], [-4, 9]),
    deck([-28, -9], [8, -9]),
    deck([36, -9], [14, -9]),
    deck([6, 9], [40, 9]),
    deck([45.4, -7], [45.4, 7]),
  ],
  van: aboard(42.8, 0),
  slip: aboard(42.8, -3.9),
  /** Where the crew comes from once they know. */
  house: [aboard(-38, 3), aboard(-38, -4), aboard(-37, 7)],
  rail: aboard(44, 9),
  below: aboard(47, 14.5, FORWARD),
};

// --- Counterweight --------------------------------------------------------------

const TOP = {
  /** White cars before the lodge: the one to leave in, and one to get behind. */
  car: { x: -3412, z: -893.5, heading: WEST },
  cover: { x: -3399.5, z: -887.5, heading: 0.5 },
  people: [[-3407.5, -885.5], [-3404, -897], [-3408, -869], [-3398, -866], [-3416, -890], [-3394, -899]] as readonly Point[],
  /** Across the far end of the bridge, on Raven Head. */
  over: { x: -3480, z: -368, heading: 0 },
};
const base = PLATFORMS[0]!;
const ramp: At = { x: base.exit.x - 1.2, z: base.exit.z + 5.2, heading: 2.6 };
/** He takes the tram from here. */
export const tramBase = (): At => ramp;

// --- Pound for Pound ------------------------------------------------------------

const YARD = {
  arrive: { x: -3496, z: 604, heading: 0 },
  /** What stands about in the yard, and what one can get behind. */
  vans: [
    { x: -3499.2, z: 641, heading: 0.35 },
    { x: -3492.8, z: 655, heading: EAST },
    { x: -3499.5, z: 668, heading: EAST - 0.2 },
    { x: -3491.6, z: 680, heading: 0.1 },
  ] as readonly At[],
  first: [[-3498.6, 645.5], [-3492.5, 658.6], [-3500.5, 660.5], [-3490.6, 646]] as readonly Point[],
  second: [[-3499.6, 671.6], [-3493, 684.5], [-3497, 690]] as readonly Point[],
  held: { x: -3497.5, z: 703.5, heading: Math.PI },
  keeper: { x: -3495.9, z: 704.4, heading: Math.PI },
  /** The van they mean to leave in with him. */
  away: { x: -3493, z: 712, heading: 0 },
  /** Where more of them come in by the two side lanes, and as far as they come before they shoot. */
  flank: [{ x: -3546, z: 668.5, heading: EAST }, { x: -3446, z: 668.5, heading: WEST }] as readonly At[],
  car: { x: -3514, z: 735, heading: WEST },
};

// --- Thin Air -------------------------------------------------------------------

const LAKE = {
  /** West of the fishing dock's head, her float half a metre off it. */
  plane: { x: -1904.4, z: -272, heading: Math.PI },
  dock: { x: -1868, z: -275, heading: WEST },
  finch: { x: -1896.4, z: -275, heading: EAST },
  whitlock: { x: -1895.6, z: -268.6, heading: 2.2 },
  vera: { x: -1853, z: -266, heading: WEST },
};

export interface CedarSpots {
  clock: At;
  walk: typeof WALK;
  /** The man with the scooter at the end of her walk, the player's own by the same kerb, and where the man is off to. */
  rider: LaneSpot;
  ownRide: At;
  rideTo: LaneSpot;
  rideResume: At;
  kiln: typeof KILN;
  /** The weighbridge on Breaker Point. */
  scales: LaneSpot;
  ship: typeof FINCH;
  lighthouse: { x: number; z: number };
  /** The tram's platform at the foot of Mount Kestrel, and the lodge at its top. */
  board: { x: number; z: number };
  base: At;
  exit: At;
  top: typeof TOP;
  yard: typeof YARD;
  lake: typeof LAKE;
  /** Isolde Finch's car as she leaves town, the one he goes after her in, and where he takes up the chase again. */
  leaves: LaneSpot;
  hunter: At;
  overBridge: LaneSpot;
  inValley: LaneSpot;
}

const cache = new WeakMap<StaticWorld, CedarSpots>();

export function cedarSpots(world: StaticWorld): CedarSpots {
  const known = cache.get(world);
  if (known) return known;
  const spots: CedarSpots = {
    clock: CLOCK,
    walk: WALK,
    rider: laneAt(world, -3593, 113, WEST),
    ownRide: { x: -3577, z: 110.3, heading: WEST },
    rideTo: laneAt(world, -2854, 800, 0),
    rideResume: { x: -3575, z: 108.4, heading: WEST },
    kiln: KILN,
    scales: laneAt(world, -2900, 834, EAST),
    ship: FINCH,
    lighthouse: PILOT_LANDING,
    board: base.board,
    base: ramp,
    exit: { ...PLATFORMS[1]!.exit, heading: -1.32 },
    top: TOP,
    yard: YARD,
    lake: LAKE,
    leaves: laneAt(world, -3400, 118, EAST),
    hunter: { x: -3506, z: 50, heading: 0 },
    overBridge: laneAt(world, -3020, 118, EAST),
    inValley: laneAt(world, -2240, 118, EAST),
  };
  cache.set(world, spots);
  return spots;
}

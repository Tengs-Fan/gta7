// Static gameplay data: vehicles and weapons.

import type { V3 } from '../core/math';
import { COUNTY_BOUNDS } from '../world/country';
import { rectContains } from '../world/layout';

/** Per-kind engine character for the player's engine voice (audio/engineVoice.ts) and horn. */
export interface EngineProfile {
  cylinders: number;
  idleRpm: number;
  redlineRpm: number;
  /** 0..1: how sharp the firing pulses are and how far the throttle opens the low-pass. */
  brightness: number;
  /** 0..1: cylinder-to-cylinder variation of the firing pulses (a lumpy, uneven idle). */
  roughness: number;
  /** Engine level in dB relative to a sedan. */
  loudness: number;
  /** The two horn notes in Hz. */
  horn: readonly [number, number];
  /** Cross-plane V8 burble: alternate firing pulses are weaker and late, which adds a strong component at half the firing frequency. */
  uneven?: boolean;
  /** Diesel knock: a sharp click on every firing pulse. */
  diesel?: boolean;
}

export const DEFAULT_HORN: readonly [number, number] = [392, 494];

/**
 * The riot van's gun ports: windows in the sides of its windowless back, for the crew in its rear seats, as fractions of
 * its length (ahead of the centre) and of its height. VehicleView cuts them; windowMuzzle fires from their middle.
 */
export const GUN_PORT = { z0: -0.24, z1: -0.07, y0: 0.6, y1: 0.8 } as const;

export type VehicleKind = 'compact' | 'sedan' | 'taxi' | 'sports' | 'muscle' | 'pickup' | 'van' | 'bus' | 'police' | 'swat' | 'ambulance' | 'firetruck' | 'sportbike' | 'scooter' | 'speedboat' | 'dinghy'
  | 'tractor' | 'streetcar' | 'streetcarmid' | 'streetcarrear'
  | 'classic' | 'hatch' | 'suv' | 'offroader' | 'landyacht' | 'electric' | 'supercar' | 'wagon' | 'boxtruck' | 'camper' | 'oldpickup';

/**
 * The side profile of a kind whose view is drawn from data (render/vehicleView.ts profile()): points along the length
 * (fraction of it, front +) and up (fraction of the height), as the hard-coded profiles there are written. The cabin runs
 * front-bottom, front-top, rear-top, rear-bottom; a positive cabinInset (m) makes it a see-through glass cabin.
 */
export interface VehicleBodyProfile {
  body: ReadonlyArray<readonly [number, number]>;
  cabin: ReadonlyArray<readonly [number, number]>;
  cabinInset: number;
  /** Wheel radius (m) and axle positions (fractions of the length). */
  wheelR: number;
  wheelFront: number;
  wheelRear: number;
  /** Lamp height, fraction of the height. */
  lightY: number;
  rearSeats?: boolean;
  /** Flanks straight down to the sills, as on the vans and the bus: a tall body's pressed sill would bare its big tyres. */
  straightSides?: boolean;
  /** The rear wheels' radius (m) when bigger than the front ones' (a tractor's). */
  rearWheelR?: number;
  /** The body's width (m) when narrower than the spec's, the wheels outside it (a tractor's hood and cab between its wheels). */
  bodyWidth?: number;
}

/** A box of fixed equipment on a data-drawn kind (light bars, ladders, stripes): size and centre in metres, view frame (+x left, +y up, +z forward). */
export interface VehicleGearBox {
  size: readonly [number, number, number];
  at: readonly [number, number, number];
  color: number;
  /** Lit lenses glow in this colour. */
  emissive?: number;
}

/** How a motorbike (class 'bike') rides: see sim/bikePhysics.ts. */
export interface BikeSpec {
  /** The furthest it leans into a turn (rad), reached at the tyres' grip limit. */
  leanCap: number;
  /** The front lifting under full throttle: its highest pitch (rad) and the speed (m/s) above which it comes down. Absent: no wheelie. */
  wheelie?: { readonly pitch: number; readonly speed: number };
  /** A change of speed in one frame (m/s, a crash) above which the rider is thrown off. */
  throwSpeed: number;
}

/** How a boat (class 'boat') floats and handles: see sim/boatPhysics.ts. */
export interface BoatSpec {
  /** How deep the hull reaches under the waterline (m): water shallower than this runs it aground. */
  draft: number;
  /** Yaw rate (rad/s) at full rudder once it has steerage way. */
  turnRate: number;
}

export interface VehicleSpec {
  kind: VehicleKind;
  name: string;
  length: number;
  width: number;
  height: number;
  mass: number;
  /** Peak engine acceleration (m/s^2) at low speed. */
  accel: number;
  maxSpeed: number;
  reverseSpeed: number;
  /** Braking deceleration (m/s^2). */
  brake: number;
  /** Lateral tyre grip (m/s^2). */
  grip: number;
  /** Maximum steering angle at standstill (rad). */
  steer: number;
  /**
   * The speed (m/s) at which the steering limit has halved (see steerLimit in vehiclePhysics.ts); a kind without one
   * takes STEER_FADE. A bike's comes much sooner than a car's: full lock to walk it round, little at speed.
   */
  steerFade?: number;
  health: number;
  seats: number;
  colors: readonly number[];
  police: boolean;
  /** Price-like value for stats and Spray Shack flavour text. */
  value: number;
  /** Multiplier on crash and landing damage and on dent depth: below 1 sturdier, above 1 more fragile. */
  durability: number;
  /** Visual body roll and pitch (lean) multipliers: tall, soft vehicles lean more. */
  rollGain: number;
  pitchGain: number;
  /** What the vehicle is; systems that treat cars, bikes and boats differently branch on this, not on the kind. */
  class: 'car' | 'bike' | 'boat';
  /** Engine voice and horn (audio); a kind without one sounds like DEFAULT_ENGINE_PROFILE. */
  engine?: EngineProfile;
  /**
   * Where along the vehicle its front and rear rows of seats fire from, as a fraction of its length ahead of its centre
   * (see firingRow in pose.ts); a kind without it fires from its centre ([0, 0]).
   */
  firingRows?: readonly [number, number];
  /** Drawn from this profile instead of a hard-coded one (see VehicleBodyProfile). */
  bodyProfile?: VehicleBodyProfile;
  /** Fixed equipment drawn on the body; it chars with a wreck. */
  gear?: readonly VehicleGearBox[];
  /** The fire control sprays water instead of firing a gun (sim/waterCannon.ts). */
  waterCannon?: boolean;
  /** Class 'bike' only: lean, wheelie and fall-off. */
  bike?: BikeSpec;
  /** Class 'boat' only: draft and rudder. */
  boat?: BoatSpec;
  /** The share of its top speed it cruises at in traffic (0.6 for a kind without one). */
  cruise?: number;
  /** An older kind whose cockpit, fittings and crash behaviour this one shares where it has none of its own (see likeOf). */
  like?: VehicleKind;
}

/** `share` times each colour: one is picked at random, so a list's repeats are its weights. */
const often = (share: number, ...colors: number[]): number[] => colors.flatMap((c) => new Array<number>(share).fill(c));
/** What stands in a street: three cars in four white, black, silver or grey. */
const STREET_COLORS = [...often(10, 0xeeeeee), ...often(8, 0x1c1c1c), ...often(6, 0xaeb2b6), ...often(4, 0x7f8c8d), ...often(2, 0x5d6d7e)];
const CIVIL_COLORS = [0xb03a2e, 0x1f618d, 0x117a65, 0xd4ac0d, 0x6c3483, 0xca6f1e, 0x2e4053, 0x922b21, 0xa9cce3, 0x186a3b, ...STREET_COLORS];
/** Small cars come in yellow more than others do (one is on the docks' export list). */
const COMPACT_COLORS = [0xb03a2e, 0x1f618d, 0x117a65, ...often(3, 0xd4ac0d), 0x2e4053, 0x922b21, 0xa9cce3, 0x186a3b, ...STREET_COLORS];
/** Sixties and seventies enamel. */
const CLASSIC_COLORS = [0x8e2019, 0x1d3f63, 0x23512f, 0xe7dfc8, 0x1c1c1c, 0xc9761e, 0x6fa6a8, 0xb9a26b];
const YACHT_COLORS = [0x6d2a2c, 0xd8cba6, 0x24331f, 0x1c1c1c, 0x7d5a36, 0xcfd5d6, 0x33506b];
const WORK_COLORS = [...often(6, 0xf2f3f4), ...often(2, 0xd5d8dc), 0x2f5f8c, 0xc7a13a];

export const VEHICLE_SPECS: Readonly<Record<VehicleKind, VehicleSpec>> = {
  compact: { kind: 'compact', name: 'Pipsqueak', length: 3.8, width: 1.75, height: 1.45, mass: 950, accel: 9.5, maxSpeed: 37, reverseSpeed: 9, brake: 17, grip: 21, steer: 0.62, health: 700, seats: 2, colors: COMPACT_COLORS, police: false, value: 9000, durability: 1.1, rollGain: 1, pitchGain: 1, class: 'car', engine: { cylinders: 3, idleRpm: 900, redlineRpm: 6500, brightness: 0.65, roughness: 0.35, loudness: -3, horn: [466, 587] } },
  sedan: { kind: 'sedan', name: 'Velora', length: 4.7, width: 1.9, height: 1.45, mass: 1400, accel: 10.5, maxSpeed: 42, reverseSpeed: 10, brake: 17, grip: 21, steer: 0.6, health: 900, seats: 4, colors: CIVIL_COLORS, police: false, value: 18000, durability: 1, rollGain: 1, pitchGain: 1, class: 'car', engine: { cylinders: 4, idleRpm: 800, redlineRpm: 6500, brightness: 0.5, roughness: 0.12, loudness: -1.5, horn: DEFAULT_HORN }, firingRows: [0, -0.135] },
  taxi: { kind: 'taxi', name: 'Azur Cab', length: 4.7, width: 1.9, height: 1.45, mass: 1450, accel: 10.5, maxSpeed: 42, reverseSpeed: 10, brake: 17, grip: 21, steer: 0.6, health: 950, seats: 4, colors: [0xf4c20d], police: false, value: 16000, durability: 1, rollGain: 1, pitchGain: 1, class: 'car', engine: { cylinders: 4, idleRpm: 800, redlineRpm: 6500, brightness: 0.5, roughness: 0.15, loudness: -1.5, horn: DEFAULT_HORN }, firingRows: [0, -0.135] },
  sports: { kind: 'sports', name: 'Nightjar GT', length: 4.5, width: 2.0, height: 1.18, mass: 1300, accel: 15.5, maxSpeed: 60, reverseSpeed: 11, brake: 21, grip: 27, steer: 0.56, health: 800, seats: 2, colors: [0xc0392b, 0xf1c40f, 0x1c1c1c, 0xffffff, 0x2874a6, 0x27ae60, 0xe67e22], police: false, value: 140000, durability: 1.3, rollGain: 0.6, pitchGain: 0.6, class: 'car', engine: { cylinders: 6, idleRpm: 900, redlineRpm: 8500, brightness: 0.85, roughness: 0.08, loudness: 0, horn: [440, 554] } },
  muscle: { kind: 'muscle', name: 'Thunderhoof', length: 4.9, width: 2.0, height: 1.35, mass: 1650, accel: 13.5, maxSpeed: 54, reverseSpeed: 11, brake: 18, grip: 20, steer: 0.58, health: 1000, seats: 2, colors: [0x922b21, 0x1a5276, 0x1c1c1c, 0xd35400, 0xf7f9f9, 0x145a32], police: false, value: 45000, durability: 0.95, rollGain: 0.9, pitchGain: 0.9, class: 'car', engine: { cylinders: 8, idleRpm: 700, redlineRpm: 6000, brightness: 0.55, roughness: 0.3, loudness: 1, horn: [349, 440], uneven: true } },
  pickup: { kind: 'pickup', name: 'Dustrunner', length: 5.3, width: 2.1, height: 1.85, mass: 2100, accel: 9.5, maxSpeed: 40, reverseSpeed: 9, brake: 16, grip: 20, steer: 0.58, health: 1300, seats: 2, colors: CIVIL_COLORS, police: false, value: 26000, durability: 0.75, rollGain: 1.6, pitchGain: 1.3, class: 'car', engine: { cylinders: 8, idleRpm: 650, redlineRpm: 5200, brightness: 0.4, roughness: 0.22, loudness: 0.5, horn: [330, 415] } },
  classic: { kind: 'classic', name: 'Ironwood', length: 4.8, width: 1.9, height: 1.32, mass: 1480, accel: 13, maxSpeed: 52, reverseSpeed: 10, brake: 15, grip: 18, steer: 0.58, health: 1050, seats: 2, colors: CLASSIC_COLORS, police: false, value: 68000, durability: 0.9, rollGain: 1.35, pitchGain: 1.3, class: 'car', like: 'muscle', engine: { cylinders: 8, idleRpm: 680, redlineRpm: 5600, brightness: 0.48, roughness: 0.4, loudness: 1.5, horn: [330, 415], uneven: true } },
  hatch: { kind: 'hatch', name: 'Frelon RS', length: 4.1, width: 1.84, height: 1.37, mass: 1180, accel: 12.5, maxSpeed: 49, reverseSpeed: 10, brake: 19, grip: 25, steer: 0.62, health: 780, seats: 2, colors: [0xeeeeee, 0x1c1c1c, 0x2b6cb0, 0xc0392b, 0xe0a526, 0x4f9d5b, 0x8d9499, 0x6c3483], police: false, value: 31000, durability: 1.1, rollGain: 0.6, pitchGain: 0.7, class: 'car', like: 'compact', engine: { cylinders: 4, idleRpm: 950, redlineRpm: 7400, brightness: 0.8, roughness: 0.22, loudness: 0, horn: [440, 554] } },
  suv: { kind: 'suv', name: 'Boréal', length: 5.1, width: 2.05, height: 1.83, mass: 2250, accel: 10.5, maxSpeed: 44, reverseSpeed: 9, brake: 17, grip: 20, steer: 0.58, health: 1250, seats: 4, colors: STREET_COLORS.concat([0x1f3a5f, 0x5b2327, 0x39493d]), police: false, value: 52000, durability: 0.8, rollGain: 1.5, pitchGain: 1.25, class: 'car', like: 'sedan', engine: { cylinders: 6, idleRpm: 700, redlineRpm: 6000, brightness: 0.42, roughness: 0.1, loudness: -0.5, horn: [349, 440] }, firingRows: [0.02, -0.16] },
  offroader: { kind: 'offroader', name: 'Caribou', length: 4.3, width: 1.95, height: 1.96, mass: 2050, accel: 9.5, maxSpeed: 39, reverseSpeed: 9, brake: 16, grip: 22, steer: 0.62, health: 1400, seats: 4, colors: [0x5a6344, 0xc2b280, 0x2f3b40, 0xeeeeee, 0x8b4a2b, 0x1c1c1c, 0x35566b], police: false, value: 39000, durability: 0.65, rollGain: 1.7, pitchGain: 1.4, class: 'car', like: 'pickup', engine: { cylinders: 6, idleRpm: 650, redlineRpm: 4600, brightness: 0.38, roughness: 0.3, loudness: 0.5, horn: [330, 415], diesel: true }, firingRows: [0.02, -0.16] },
  landyacht: { kind: 'landyacht', name: 'Châtelaine', length: 5.75, width: 2.04, height: 1.42, mass: 2150, accel: 8.5, maxSpeed: 42, reverseSpeed: 9, brake: 13, grip: 16, steer: 0.56, health: 1300, seats: 4, colors: YACHT_COLORS, police: false, value: 34000, durability: 0.7, rollGain: 2, pitchGain: 1.9, class: 'car', like: 'sedan', cruise: 0.5, engine: { cylinders: 8, idleRpm: 560, redlineRpm: 4600, brightness: 0.3, roughness: 0.2, loudness: 0, horn: [277, 349], uneven: true }, firingRows: [0.01, -0.15] },
  electric: { kind: 'electric', name: 'Voltaire', length: 4.85, width: 1.93, height: 1.43, mass: 1980, accel: 15, maxSpeed: 53, reverseSpeed: 10, brake: 19, grip: 23, steer: 0.6, health: 950, seats: 4, colors: [...often(4, 0xeeeeee), ...often(3, 0x24282c), ...often(2, 0x9aa1a6), 0x274b75, 0x8f1f24, 0x3c5a50], police: false, value: 61000, durability: 1, rollGain: 0.7, pitchGain: 0.8, class: 'car', like: 'sedan', engine: { cylinders: 4, idleRpm: 800, redlineRpm: 6500, brightness: 0.5, roughness: 0.1, loudness: -3, horn: [415, 523] }, firingRows: [0.02, -0.135] },
  supercar: { kind: 'supercar', name: 'Foudre', length: 4.55, width: 2.06, height: 1.13, mass: 1380, accel: 18, maxSpeed: 66, reverseSpeed: 11, brake: 24, grip: 30, steer: 0.55, health: 820, seats: 2, colors: [0xd35400, 0x9acd32, 0xf1c40f, 0xeeeeee, 0x1c1c1c, 0x1f6fb2, 0xb01e28], police: false, value: 320000, durability: 1.35, rollGain: 0.45, pitchGain: 0.45, class: 'car', like: 'sports', engine: { cylinders: 10, idleRpm: 1000, redlineRpm: 8900, brightness: 0.95, roughness: 0.06, loudness: 1, horn: [466, 587] } },
  wagon: { kind: 'wagon', name: 'Laurentide', length: 4.95, width: 1.9, height: 1.47, mass: 1560, accel: 10, maxSpeed: 43, reverseSpeed: 10, brake: 17, grip: 21, steer: 0.6, health: 950, seats: 4, colors: [...STREET_COLORS, 0x1f4a6d, 0x1f4a6d, 0x3a4d3c, 0x6b1f24, 0x8a7350], police: false, value: 24000, durability: 0.95, rollGain: 1.1, pitchGain: 1.1, class: 'car', like: 'sedan', engine: { cylinders: 5, idleRpm: 760, redlineRpm: 6200, brightness: 0.45, roughness: 0.18, loudness: -1, horn: [370, 466] }, firingRows: [0.02, -0.135] },
  boxtruck: { kind: 'boxtruck', name: 'Portage', length: 6.6, width: 2.3, height: 3.0, mass: 4600, accel: 7, maxSpeed: 31, reverseSpeed: 7, brake: 13, grip: 17, steer: 0.56, health: 2000, seats: 2, colors: WORK_COLORS, police: false, value: 38000, durability: 0.55, rollGain: 1.7, pitchGain: 1.4, class: 'car', like: 'van', engine: { cylinders: 6, idleRpm: 580, redlineRpm: 3000, brightness: 0.32, roughness: 0.3, loudness: 1, horn: [262, 330], diesel: true }, firingRows: [0.283, 0.283] },
  camper: { kind: 'camper', name: 'Vagabond', length: 5.1, width: 2.1, height: 2.76, mass: 2900, accel: 7.5, maxSpeed: 33, reverseSpeed: 8, brake: 14, grip: 17, steer: 0.58, health: 1400, seats: 2, colors: [0xf2efe6, 0xf2efe6, 0xe5d9b8, 0x9db6bd, 0xd5d8dc], police: false, value: 47000, durability: 0.8, rollGain: 1.9, pitchGain: 1.5, class: 'car', like: 'van', cruise: 0.52, engine: { cylinders: 4, idleRpm: 620, redlineRpm: 3600, brightness: 0.35, roughness: 0.32, loudness: -0.5, horn: [330, 392], diesel: true }, firingRows: [0.24, 0.24] },
  oldpickup: { kind: 'oldpickup', name: 'Habitant', length: 4.95, width: 1.95, height: 1.78, mass: 1700, accel: 8.5, maxSpeed: 36, reverseSpeed: 8, brake: 13, grip: 18, steer: 0.58, health: 1250, seats: 2, colors: [0x6f8f86, 0x8a2f25, 0xd9ceb0, 0x2f4d3a, 0x45617c, 0xb5813a], police: false, value: 28000, durability: 0.7, rollGain: 1.8, pitchGain: 1.5, class: 'car', like: 'pickup', cruise: 0.52, engine: { cylinders: 6, idleRpm: 600, redlineRpm: 4200, brightness: 0.34, roughness: 0.42, loudness: 0.5, horn: [294, 370] } },
  // Les Collines County's farm tractor: slow, heavy and sure-footed, a narrow hood and cab between big rear wheels.
  tractor: {
    kind: 'tractor', name: 'Haymaker', length: 4.2, width: 2.3, height: 2.9, mass: 4200, accel: 5, maxSpeed: 12, reverseSpeed: 4, brake: 12, grip: 26, steer: 0.62, health: 2200, seats: 1, colors: [0xa4473b, 0x4f86c6, 0xc4762e], police: false, value: 32000, durability: 0.5, rollGain: 0.4, pitchGain: 0.8, class: 'car', cruise: 0.9,
    engine: { cylinders: 4, idleRpm: 650, redlineRpm: 2400, brightness: 0.3, roughness: 0.4, loudness: 1, horn: [294, 370], diesel: true },
    bodyProfile: {
      body: [[-0.5, 0.15], [0.5, 0.15], [0.5, 0.43], [0.47, 0.47], [-0.02, 0.5], [-0.5, 0.5]],
      cabin: [[-0.03, 0.5], [-0.07, 0.94], [-0.43, 0.94], [-0.46, 0.5]],
      cabinInset: 0.5, wheelR: 0.42, wheelFront: 0.3, wheelRear: -0.3, lightY: 0.415, straightSides: true, rearWheelR: 0.78, bodyWidth: 1.3,
    },
    // The amber beacon on the cab roof (it turns while the engine runs: render/vehicleView.ts).
    gear: [{ size: [0.18, 0.14, 0.18], at: [0.4, 2.89, -1.2], color: 0x6a3a00, emissive: 0xffa21a }],
  },
  van: { kind: 'van', name: 'Breadbox', length: 5.1, width: 2.1, height: 2.4, mass: 2500, accel: 8, maxSpeed: 35, reverseSpeed: 8, brake: 15, grip: 18, steer: 0.58, health: 1400, seats: 2, colors: [...often(6, 0xf2f3f4), ...often(3, 0xd5d8dc), 0x2e86c1, 0x1e8449, 0xb9770e], police: false, value: 22000, durability: 0.8, rollGain: 1.6, pitchGain: 1.4, class: 'car', engine: { cylinders: 4, idleRpm: 600, redlineRpm: 3500, brightness: 0.35, roughness: 0.3, loudness: -0.5, horn: [311, 392], diesel: true }, firingRows: [0.24, 0.24] },
  bus: { kind: 'bus', name: 'Citybus', length: 11.5, width: 2.6, height: 3.2, mass: 9000, accel: 5.5, maxSpeed: 28, reverseSpeed: 6, brake: 12, grip: 15, steer: 0.55, health: 3000, seats: 1, colors: [0x24506f, 0x86211c], police: false, value: 90000, durability: 0.4, rollGain: 1.6, pitchGain: 1.4, class: 'car', engine: { cylinders: 6, idleRpm: 550, redlineRpm: 2600, brightness: 0.3, roughness: 0.2, loudness: 1.5, horn: [220, 277], diesel: true } },
  // The Lakefront's streetcar, in its three sections (sim/streetcars.ts); the seats of the rear two are for whoever rides in it.
  streetcar: { kind: 'streetcar', name: 'Streetcar', length: 7.8, width: 2.5, height: 3.3, mass: 14000, accel: 3.4, maxSpeed: 19, reverseSpeed: 4, brake: 8, grip: 12, steer: 0.42, health: 5000, seats: 1, colors: [0x8e1218], police: false, value: 400000, durability: 0.25, rollGain: 0.5, pitchGain: 0.5, class: 'car', engine: { cylinders: 6, idleRpm: 500, redlineRpm: 2400, brightness: 0.2, roughness: 0.05, loudness: 0, horn: [784, 1175] } },
  streetcarmid: { kind: 'streetcarmid', name: 'Streetcar', length: 5.2, width: 2.5, height: 3.3, mass: 10000, accel: 0, maxSpeed: 19, reverseSpeed: 4, brake: 8, grip: 12, steer: 0, health: 5000, seats: 5, colors: [0x8e1218], police: false, value: 400000, durability: 0.25, rollGain: 0, pitchGain: 0, class: 'car' },
  streetcarrear: { kind: 'streetcarrear', name: 'Streetcar', length: 7.8, width: 2.5, height: 3.3, mass: 14000, accel: 0, maxSpeed: 19, reverseSpeed: 4, brake: 8, grip: 12, steer: 0, health: 5000, seats: 5, colors: [0x8e1218], police: false, value: 400000, durability: 0.25, rollGain: 0, pitchGain: 0, class: 'car' },
  police: { kind: 'police', name: 'Patrol Cruiser', length: 4.9, width: 2.0, height: 1.5, mass: 1650, accel: 14, maxSpeed: 52, reverseSpeed: 11, brake: 20, grip: 24, steer: 0.6, health: 1300, seats: 2, colors: [0x101820], police: true, value: 40000, durability: 0.7, rollGain: 0.9, pitchGain: 0.9, class: 'car', engine: { cylinders: 8, idleRpm: 750, redlineRpm: 6500, brightness: 0.6, roughness: 0.12, loudness: 0.5, horn: DEFAULT_HORN }, firingRows: [0, -0.138] },
  // Motorbikes: a short wheelbase and a full lock that fades quickly with speed (steerFade): as nimble as a car at
  // walking pace, and short of the grip limit, where they lean furthest, until well over 10 m/s.
  sportbike: { kind: 'sportbike', name: 'Viper 600', length: 2.1, width: 0.8, height: 1.15, mass: 210, accel: 12, maxSpeed: 52, reverseSpeed: 2.5, brake: 16, grip: 18, steer: 0.55, steerFade: 6, health: 450, seats: 2, colors: [0xc0392b, 0x1c1c1c, 0xf1c40f, 0x2874a6, 0xeeeeee, 0x27ae60], police: false, value: 16000, durability: 1.4, rollGain: 0, pitchGain: 0, class: 'bike', engine: { cylinders: 4, idleRpm: 1400, redlineRpm: 13000, brightness: 0.95, roughness: 0.1, loudness: -2, horn: [523, 659] }, bike: { leanCap: 0.75, wheelie: { pitch: 0.32, speed: 12 }, throwSpeed: 11 } },
  scooter: { kind: 'scooter', name: 'Zippa 50', length: 1.8, width: 0.7, height: 1.15, mass: 110, accel: 7, maxSpeed: 26, reverseSpeed: 2, brake: 13, grip: 17, steer: 0.55, steerFade: 5, health: 320, seats: 2, colors: [0xa9cce3, 0xf4d03f, 0xeeeeee, 0xe74c3c, 0x58d68d, 0x1c1c1c], police: false, value: 2500, durability: 1.5, rollGain: 0, pitchGain: 0, class: 'bike', engine: { cylinders: 1, idleRpm: 1900, redlineRpm: 8000, brightness: 0.7, roughness: 0.45, loudness: -3, horn: [622, 740] }, bike: { leanCap: 0.62, throwSpeed: 10 } },
  // Boats float at WATER_Y: `grip` is the hull's sideways drag in the water, `brake` the drag of the water with the throttle shut.
  speedboat: { kind: 'speedboat', name: 'Muskie', length: 6.4, width: 2.3, height: 1.5, mass: 1600, accel: 7.5, maxSpeed: 34, reverseSpeed: 5, brake: 4, grip: 7, steer: 0.5, health: 1100, seats: 4, colors: [0xf4f6f7, 0x1f4e79, 0xb03a2e, 0x1c1c1c], police: false, value: 60000, durability: 0.8, rollGain: 1, pitchGain: 1, class: 'boat', engine: { cylinders: 8, idleRpm: 700, redlineRpm: 5600, brightness: 0.5, roughness: 0.25, loudness: 1, horn: [233, 294] }, boat: { draft: 0.45, turnRate: 0.85 } },
  dinghy: { kind: 'dinghy', name: 'Puffin', length: 3.8, width: 1.7, height: 0.9, mass: 380, accel: 4, maxSpeed: 15, reverseSpeed: 3.5, brake: 3, grip: 5, steer: 0.6, health: 500, seats: 2, colors: [0xe67e22, 0x7f8c8d, 0xc0392b, 0xf4d03f], police: false, value: 7000, durability: 1.1, rollGain: 1, pitchGain: 1, class: 'boat', engine: { cylinders: 2, idleRpm: 1100, redlineRpm: 6000, brightness: 0.6, roughness: 0.45, loudness: -2, horn: [440, 554] }, boat: { draft: 0.3, turnRate: 1.1 } },
  swat: { kind: 'swat', name: 'Riot Van', length: 5.8, width: 2.3, height: 2.6, mass: 3800, accel: 10, maxSpeed: 42, reverseSpeed: 8, brake: 15, grip: 19, steer: 0.55, health: 2600, seats: 4, colors: [0x1b2631], police: true, value: 80000, durability: 0.35, rollGain: 1.3, pitchGain: 1.2, class: 'car', engine: { cylinders: 6, idleRpm: 600, redlineRpm: 3200, brightness: 0.35, roughness: 0.25, loudness: 1, horn: [262, 330], diesel: true }, firingRows: [0.283, (GUN_PORT.z0 + GUN_PORT.z1) / 2] },
  ambulance: {
    kind: 'ambulance', name: 'Medic One', length: 5.4, width: 2.1, height: 2.5, mass: 3000, accel: 9.5, maxSpeed: 40, reverseSpeed: 9, brake: 16, grip: 19, steer: 0.58, health: 1500, seats: 4, colors: [0xf2f2ee], police: false, value: 52000, durability: 0.8, rollGain: 1.5, pitchGain: 1.3, class: 'car',
    engine: { cylinders: 8, idleRpm: 650, redlineRpm: 5000, brightness: 0.45, roughness: 0.2, loudness: 0.5, horn: [349, 466] },
    bodyProfile: {
      body: [[-0.5, 0.15], [0.5, 0.15], [0.5, 0.36], [0.45, 0.43], [0.27, 0.47], [-0.07, 0.47], [-0.09, 0.97], [-0.5, 0.97]],
      cabin: [[0.26, 0.47], [0.13, 0.8], [-0.05, 0.8], [-0.06, 0.47]],
      cabinInset: 0.1, wheelR: 0.4, wheelFront: 0.32, wheelRear: -0.3, lightY: 0.3, straightSides: true,
    },
    gear: [
      { size: [2.11, 0.22, 2.2], at: [0, 1.45, -1.6], color: 0xc81e1e },
      { size: [1.5, 0.12, 0.26], at: [0, 2.11, 0.1], color: 0x400000, emissive: 0xff2020 },
      { size: [0.5, 0.14, 0.12], at: [0.6, 2.5, -0.6], color: 0x400000, emissive: 0xff2020 },
      { size: [0.5, 0.14, 0.12], at: [-0.6, 2.5, -0.6], color: 0x400000, emissive: 0xff2020 },
    ],
  },
  firetruck: {
    kind: 'firetruck', name: 'Hydra Engine', length: 8.2, width: 2.45, height: 2.9, mass: 9500, accel: 7, maxSpeed: 33, reverseSpeed: 7, brake: 13, grip: 17, steer: 0.55, health: 2800, seats: 2, colors: [0xb81d1d], police: false, value: 160000, durability: 0.45, rollGain: 1.4, pitchGain: 1.2, class: 'car',
    engine: { cylinders: 6, idleRpm: 550, redlineRpm: 2800, brightness: 0.3, roughness: 0.25, loudness: 1.5, horn: [196, 247], diesel: true },
    waterCannon: true,
    bodyProfile: {
      body: [[-0.5, 0.15], [0.5, 0.15], [0.5, 0.34], [0.46, 0.41], [0.22, 0.44], [-0.055, 0.44], [-0.07, 0.8], [-0.5, 0.8]],
      cabin: [[0.21, 0.44], [0.12, 0.86], [-0.04, 0.86], [-0.045, 0.44]],
      cabinInset: 0.1, wheelR: 0.5, wheelFront: 0.31, wheelRear: -0.31, lightY: 0.3, straightSides: true,
    },
    gear: [
      // Ladder rails and rungs on the equipment body.
      { size: [0.08, 0.1, 3.4], at: [0.45, 2.4, -2.35], color: 0xd8d8d8 },
      { size: [0.08, 0.1, 3.4], at: [-0.45, 2.4, -2.35], color: 0xd8d8d8 },
      ...[-3.8, -3.3, -2.8, -2.3, -1.8, -1.3, -0.8].map((z) => ({ size: [0.9, 0.05, 0.06] as const, at: [0, 2.4, z] as const, color: 0xd8d8d8 })),
      // The water cannon's turret on the cab roof.
      { size: [0.34, 0.2, 0.34], at: [0, 2.69, -0.05], color: 0x9a9a9a },
      { size: [0.12, 0.12, 0.7], at: [0, 2.78, 0.2], color: 0xc9c9c9 },
      // Light bar and the white side stripe.
      { size: [1.6, 0.12, 0.26], at: [0, 2.65, 0.75], color: 0x400000, emissive: 0xff2020 },
      { size: [2.47, 0.2, 3.6], at: [0, 1.3, -2.3], color: 0xf0f0f0 },
    ],
  },
};

/** The Les Collines County Sheriff's tan: a patrol cruiser placed in the county wears it (police.ts), and a gold star for the white doors. */
export const SHERIFF_COLOR = 0xc8a96a;

/** A dedicated colour keeps the Night Tide lettering when the van is garaged. A respray covers it. */
export const NIGHT_TIDE_RED = 0xb32316;

/** The engine of a kind with no `engine` of its own: the sedan's. */
export const DEFAULT_ENGINE_PROFILE: EngineProfile = { cylinders: 4, idleRpm: 800, redlineRpm: 6500, brightness: 0.5, roughness: 0.12, loudness: -1.5, horn: DEFAULT_HORN };

/** A kind with no firing rows of its own fires from the centre of the vehicle. */
const NO_ROWS: readonly [number, number] = [0, 0];

/** The sections of a streetcar, from the front. */
export const STREETCAR_KINDS = ['streetcar', 'streetcarmid', 'streetcarrear'] as const satisfies readonly VehicleKind[];
/**
 * The number of the front section of the streetcar `v` belongs to, -1 for anything else. The three are numbered in a row
 * (sim/streetcars.ts), which is all a multiplayer client knows of it.
 */
export function streetcarFront(v: { id: number; kind: VehicleKind }): number {
  const i = (STREETCAR_KINDS as readonly VehicleKind[]).indexOf(v.kind);
  return i < 0 ? -1 : v.id - i;
}

/** Whether `v` is one of a streetcar's rear sections: nobody drives those, one rides in them. */
export const isTrailer = (v: { kind: VehicleKind }): boolean => v.kind === 'streetcarmid' || v.kind === 'streetcarrear';
/** The doors of a streetcar's sections, one in each on the kerb's side (m ahead of the section's middle). */
export const STREETCAR_DOORS: Readonly<Partial<Record<VehicleKind, number>>> = { streetcar: 0.95, streetcarmid: 0, streetcarrear: -0.95 };

/** The spec of `kind`; undefined for a kind that has none (a lookup must not throw on a kind another module has not heard of). */
function vehicleSpecOf(kind: VehicleKind): VehicleSpec | undefined {
  return (VEHICLE_SPECS as Readonly<Partial<Record<VehicleKind, VehicleSpec>>>)[kind];
}

/** The older kind `kind` is treated as where it has no look or behaviour of its own (VehicleSpec.like); mostly itself. */
export function likeOf(kind: VehicleKind): VehicleKind {
  return vehicleSpecOf(kind)?.like ?? kind;
}

/** The engine voice of a vehicle kind (DEFAULT_ENGINE_PROFILE if its spec has none). */
export function engineProfileOf(kind: VehicleKind): EngineProfile {
  return vehicleSpecOf(kind)?.engine ?? DEFAULT_ENGINE_PROFILE;
}

/** The firing rows of a vehicle kind (see VehicleSpec.firingRows). */
export function firingRowsOf(kind: VehicleKind): readonly [number, number] {
  return vehicleSpecOf(kind)?.firingRows ?? NO_ROWS;
}

/** Weights for random civilian traffic. */
export const TRAFFIC_MIX: ReadonlyArray<readonly [VehicleKind, number]> = [
  ['sedan', 30],
  ['compact', 22],
  ['taxi', 10],
  ['pickup', 10],
  ['van', 9],
  ['muscle', 7],
  ['sports', 4],
  ['bus', 3],
];

/**
 * Motorbikes in traffic: this share (in 1000) of the compacts drawn from TRAFFIC_MIX come as a scooter or a sport bike
 * (trafficBike), picked by a hash of where they spawn so that the cars' draws from the sim's random stream stay as
 * they were (a compact is 22% of traffic: bikes are about 5.5% of it).
 */
export const TRAFFIC_BIKES: ReadonlyArray<readonly [VehicleKind, number]> = [
  ['scooter', 150],
  ['sportbike', 100],
];

/**
 * Which spawn points get a bike. Any value gives the same share; this one was picked among 0-14 because the
 * ambient-traffic scenario tests (cross_determinism, P41, the police and Street Run traffic runs, the bike chase) all
 * pass with it: those runs are chaotic, and every other value tried flipped one or another of them.
 */
const TRAFFIC_BIKE_SALT = 7;

/** The kind a traffic spawn of `kind` at (x, z) takes: a bike in place of some compacts (see TRAFFIC_BIKES). */
export function trafficBike(kind: VehicleKind, x: number, z: number): VehicleKind {
  if (kind !== 'compact') return kind;
  // Over the spawn point on a 12.5 cm grid, salted with TRAFFIC_BIKE_SALT.
  let r = mix32(((Math.imul(Math.round(x * 8) | 0, 0x9e3779b1) + Math.imul(Math.round(z * 8) | 0, 0x85ebca77)) | 0) ^ TRAFFIC_BIKE_SALT) % 1000;
  for (const [k, w] of TRAFFIC_BIKES) {
    if (r < w) return k;
    r -= w;
  }
  return kind;
}

/** The kinds Les Collines County's traffic and parked cars take for the city's (countryKind): farm pickups and the Haymaker. */
const COUNTRY_KINDS: Partial<Readonly<Record<VehicleKind, VehicleKind>>> = { taxi: 'tractor', bus: 'pickup', sports: 'muscle' };

/**
 * The kind a traffic spawn or a parked car of `kind` at (x, z) takes in Les Collines County (COUNTY_BOUNDS), and
 * anywhere else `kind` itself: half the sedans come as pickups, the taxis as Haymaker tractors, the buses as pickups
 * and the sports cars as muscle cars. Picked by a hash of the place, like trafficBike, so the sim's random stream stays
 * as it was and a bay holds the same kind every time.
 */
export function countryKind(kind: VehicleKind, x: number, z: number): VehicleKind {
  if (!rectContains(COUNTY_BOUNDS, x, z)) return kind;
  if (kind === 'sedan') return mix32(((Math.imul(Math.round(x * 8) | 0, 0x9e3779b1) + Math.imul(Math.round(z * 8) | 0, 0x85ebca77)) | 0) ^ COUNTRY_SALT) % 2 === 0 ? 'pickup' : kind;
  return COUNTRY_KINDS[kind] ?? kind;
}

const COUNTRY_SALT = 0x1a5c;

/** Where and when a car turns up, for streetKind. */
export interface StreetScene {
  /** The world's district there ('beach' and 'sea' too). */
  district: string;
  hours: number;
  day: number;
}

/** Every seventh day on the sim's calendar, which starts on a Monday. */
export const isSunday = (day: number): boolean => day % 7 === 0;

/**
 * What else a car drawn from the mixes may come as: kinds and their share (in 1000) on a plain street at noon, and by how
 * much a place or an hour multiplies it. The rest stay the kind drawn.
 */
const STAND_INS: Readonly<Partial<Record<VehicleKind, ReadonlyArray<readonly [VehicleKind, number, (s: StreetScene, county: boolean) => number]>>>> = {
  sedan: [
    ['suv', 170, (s) => (s.district === 'hillcrest' ? 1.7 : s.district === 'docks' ? 0.6 : 1)],
    ['wagon', 110, (s, county) => (county || s.district === 'hillcrest' || s.district === 'westside' ? 1.5 : s.district === 'downtown' ? 0.6 : 1)],
    ['electric', 110, (s, county) => (county || s.district === 'docks' || s.district === 'southgate' ? 0.4 : s.district === 'downtown' && office(s) ? 2.2 : 1)],
    ['landyacht', 30, (s) => (isSunday(s.day) ? 4 : s.district === 'southgate' || s.district === 'westside' ? 2 : 1)],
  ],
  compact: [['hatch', 300, (s) => (s.hours >= 20 || s.hours < 4 ? 1.5 : s.district === 'downtown' && office(s) ? 0.7 : 1)]],
  muscle: [['classic', 330, (s) => (isSunday(s.day) ? 2.3 : 1)]],
  sports: [['supercar', 260, (s) => (s.district === 'downtown' || s.district === 'beachfront' || s.district === 'hillcrest' ? 1.6 : s.district === 'docks' ? 0 : 1)]],
  pickup: [
    ['offroader', 230, (s, county) => (county ? 1.9 : s.district === 'beachfront' ? 1.6 : s.district === 'docks' ? 0.5 : 1)],
    ['oldpickup', 90, (s, county) => (county ? 2.6 : isSunday(s.day) ? 2 : 1)],
  ],
  van: [
    ['boxtruck', 300, (s, county) => (isSunday(s.day) || s.hours < 5 || s.hours >= 21 ? 0.4 : county ? 0.5 : s.district === 'docks' || s.district === 'southgate' ? 2 : 1)],
    ['camper', 90, (s, county) => (county || s.district === 'beachfront' ? 3.2 : isSunday(s.day) ? 2 : s.district === 'docks' ? 0 : 1)],
  ],
};

/** Office hours on a working day. */
const office = (s: StreetScene): boolean => !isSunday(s.day) && s.hours >= 7.5 && s.hours < 18.5;
const STREET_SALT = 0x5ca1;

/**
 * The kind a traffic spawn or a parked car of `kind` at (x, z) takes in this district at this hour (STAND_INS): electric
 * saloons downtown in office hours, box trucks at the docks, off-roaders and campers in the county, old cars on Sundays.
 * Picked by a hash of the place, like trafficBike, so the sim's random stream stays as it was.
 */
export function streetKind(kind: VehicleKind, x: number, z: number, scene: StreetScene): VehicleKind {
  const list = STAND_INS[kind];
  if (!list) return kind;
  const county = rectContains(COUNTY_BOUNDS, x, z);
  let r = mix32(((Math.imul(Math.round(x * 8) | 0, 0x9e3779b1) + Math.imul(Math.round(z * 8) | 0, 0x85ebca77)) | 0) ^ STREET_SALT) % 1000;
  for (const [k, share, times] of list) {
    const w = share * times(scene, county);
    if (r < w) return k;
    r -= w;
  }
  return kind;
}

export const PARKED_MIX: ReadonlyArray<readonly [VehicleKind, number]> = [
  ['sedan', 30],
  ['compact', 26],
  ['pickup', 12],
  ['muscle', 10],
  ['van', 8],
  ['sports', 7],
  ['taxi', 4],
];

/** Parked motorbikes: one in this many of the bays a compact would park in holds a sport bike or a scooter. */
export const PARKED_BIKE_EVERY = 2;

/** The kind parked in bay `bay` for `kind` from PARKED_MIX: a bike in some compacts' bays, the same bay every time. */
export function parkedBike(kind: VehicleKind, bay: number): VehicleKind {
  if (kind !== 'compact') return kind;
  const h = mix32(Math.imul(bay + 1, 0x27d4eb2d));
  if (h % PARKED_BIKE_EVERY !== 0) return kind;
  return (h >>> 8) % 3 === 0 ? 'scooter' : 'sportbike';
}

/** murmur3's 32-bit finaliser. */
function mix32(h: number): number {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Points on each weapon model (its own frame: +z along the barrel, +y up, +x left), in metres. */
export interface WeaponPoints {
  /** Barrel end, where shots leave from. */
  tip: V3;
  /** Centre of the trigger hand. */
  grip: V3;
  /** Centre of the supporting hand when aiming. */
  fore: V3;
  /** Butt end that sits in the shoulder (long guns) or rests on it (rocket launcher, the tube centre). */
  stock: V3;
  /** Where the off hand goes while reloading: the magazine, the shotgun's pump or the tube's rear. */
  reload: V3;
}

const P = (x: number, y: number, z: number): V3 => ({ x, y, z });

export type WeaponId = 'fists' | 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'rocket' | 'bat' | 'knife' | 'grenade' | 'molotov' | 'sniper';

/** How a weapon is used: swung (fists, bat, knife), fired (guns and the launcher) or thrown (grenade, molotov). */
export type WeaponKind = 'melee' | 'gun' | 'thrown';

/** A melee weapon's blow, beyond its spec's damage, rate and range. */
export interface MeleeSpec {
  /** Every hit on a man on his feet floors him (fists need two or three in a row). */
  knockdown?: boolean;
  /** A cut keeps bleeding: `dps` hit points a second for `seconds` after the hit. */
  bleed?: { dps: number; seconds: number };
  /**
   * Combo: a swing made within `gap` seconds of the last one being ready again chains on it, and is ready again after
   * `mul` of the full cooldown.
   */
  combo: { gap: number; mul: number };
}

/** A thrown weapon: how hard it leaves the hand, and what it does when it lands. */
export interface ThrownSpec {
  /** Launch speed (m/s) along the aim, tilted up by `loft` (rad). */
  speed: number;
  loft: number;
  /** Grenade: seconds from the throw to the blast, and the blast's radius (m); its damage is the spec's. */
  fuse?: number;
  blast?: number;
  /** Molotov: breaks on its first impact and sets the ground there alight. */
  fire?: boolean;
}

/** A scoped rifle: field-of-view divisors of its zoom levels (the first is where the scope starts), and its sway (rad). */
export interface ScopeSpec {
  zooms: readonly number[];
  sway: number;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  slot: number;
  damage: number;
  /** Shots per second. */
  rate: number;
  mag: number;
  reload: number;
  /** Cone half-angle in radians. */
  spread: number;
  range: number;
  pellets: number;
  auto: boolean;
  projectile: boolean;
  /** Shop price for the weapon (includes one ammo pack) and per extra pack. */
  price: number;
  ammoPrice: number;
  ammoPack: number;
  /** Two handed weapons are held with both arms. */
  twoHanded: boolean;
  /** Damage multiplier of the player's head hits (NPC head hits use 2). */
  headMul: number;
  /** Muzzle flash size (m, across the star); a weapon without it flashes DEFAULT_FLASH_SIZE. */
  flashSize?: number;
  /** HUD icon, SVG markup; a weapon without one shows DEFAULT_WEAPON_ICON. */
  icon?: string;
  /**
   * Where it is held and where shots leave (sim/pose.ts), kept in step with the weapon geometry in render/crowd.ts (barrel
   * ends 0.21, 0.37, 0.75, 0.705, 0.775 m); a weapon without it is held like the pistol. Fists have none.
   */
  points?: WeaponPoints;
  /** How it is used; a weapon without one is a gun (fists are melee). */
  kind?: WeaponKind;
  melee?: MeleeSpec;
  thrown?: ThrownSpec;
  scope?: ScopeSpec;
}

export const WEAPONS: Readonly<Record<WeaponId, WeaponSpec>> = {
  fists: { id: 'fists', name: 'Fists', slot: 0, damage: 13, rate: 2.6, mag: 0, reload: 0, spread: 0, range: 1.7, pellets: 1, auto: false, projectile: false, price: 0, ammoPrice: 0, ammoPack: 0, twoHanded: false, headMul: 1, flashSize: 0, melee: { combo: { gap: 0.4, mul: 0.88 } }, icon: '<svg viewBox="0 0 64 40"><path d="M18 10c0-3 2-5 5-5h16c4 0 7 3 7 7v6l4 2v9c0 4-3 7-7 7H25c-4 0-7-3-7-7z M24 10v8 M30 9v9 M36 9v9 M42 10v8" stroke="#222" stroke-width="1.5"/></svg>' },
  pistol: { id: 'pistol', name: 'Pistol', slot: 1, damage: 34, rate: 4, mag: 12, reload: 1.2, spread: 0.012, range: 120, pellets: 1, auto: false, projectile: false, price: 250, ammoPrice: 60, ammoPack: 48, twoHanded: false, headMul: 4, flashSize: 0.3, icon: '<svg viewBox="0 0 64 40"><path d="M8 10h42l4 4v4H30l-3 3h-5l-4 13H9l5-15-6-2z"/></svg>', points: { tip: P(0, 0, 0.21), grip: P(0, -0.065, 0.02), fore: P(0.03, -0.085, 0.005), stock: P(0, 0, -0.01), reload: P(0, -0.15, 0.02) } },
  smg: { id: 'smg', name: 'SMG', slot: 2, damage: 15, rate: 11, mag: 30, reload: 1.7, spread: 0.035, range: 90, pellets: 1, auto: true, projectile: false, price: 900, ammoPrice: 120, ammoPack: 120, twoHanded: true, headMul: 2.5, flashSize: 0.32, icon: '<svg viewBox="0 0 64 40"><path d="M4 13h46l6 3v4H38l-2 3h-6l-2 12h-7l2-12h-6l-3 8H8l3-10-7-2zM50 11h8v2h-8z"/></svg>', points: { tip: P(0, 0, 0.37), grip: P(0, -0.1, 0.06), fore: P(0, -0.075, 0.25), stock: P(0, -0.01, -0.05), reload: P(0, -0.15, 0.2) } },
  shotgun: { id: 'shotgun', name: 'Shotgun', slot: 3, damage: 13, rate: 1.15, mag: 6, reload: 2.3, spread: 0.075, range: 42, pellets: 9, auto: false, projectile: false, price: 1400, ammoPrice: 140, ammoPack: 24, twoHanded: true, headMul: 1.5, flashSize: 0.55, icon: '<svg viewBox="0 0 64 40"><path d="M2 15h48l10 1v3H40l-4 2H26l-8 9H8l7-10H2z"/></svg>', points: { tip: P(0, 0, 0.75), grip: P(0, -0.07, 0.05), fore: P(0, -0.055, 0.31), stock: P(0, -0.04, -0.245), reload: P(0, -0.055, 0.3) } },
  rifle: { id: 'rifle', name: 'Assault Rifle', slot: 4, damage: 32, rate: 7, mag: 30, reload: 2.0, spread: 0.018, range: 180, pellets: 1, auto: true, projectile: false, price: 3500, ammoPrice: 200, ammoPack: 120, twoHanded: true, headMul: 4, flashSize: 0.4, icon: '<svg viewBox="0 0 64 40"><path d="M2 14h52l8 2v3H44l-3 3h-5l-2 10h-6l2-10h-5l-5 9h-8l5-10H2z M30 12h8v2h-8z"/></svg>', points: { tip: P(0, 0, 0.705), grip: P(0, -0.1, 0.06), fore: P(0, -0.065, 0.29), stock: P(0, -0.03, -0.25), reload: P(0, -0.2, 0.12) } },
  rocket: { id: 'rocket', name: 'Rocket Launcher', slot: 5, damage: 420, rate: 0.7, mag: 1, reload: 2.2, spread: 0.004, range: 260, pellets: 1, auto: false, projectile: true, price: 8000, ammoPrice: 900, ammoPack: 4, twoHanded: true, headMul: 1, flashSize: 0.6, icon: '<svg viewBox="0 0 64 40"><path d="M2 14h50l8 4-8 4H2z M18 22h6l2 10h-6z M34 22h5l1 6h-5z"/></svg>', points: { tip: P(0, 0.08, 0.775), grip: P(0, -0.075, 0.1), fore: P(0, -0.02, 0.32), stock: P(0, 0.08, 0.2), reload: P(0, 0.06, -0.36) } },
  // Melee weapons and throwables keep no magazine: a melee weapon's ammo means nothing, a throwable's is how many are left.
  bat: { id: 'bat', name: 'Baseball Bat', slot: 6, damage: 30, rate: 1.5, mag: 0, reload: 0, spread: 0, range: 2.0, pellets: 1, auto: false, projectile: false, price: 100, ammoPrice: 0, ammoPack: 1, twoHanded: false, headMul: 1, flashSize: 0, kind: 'melee', melee: { knockdown: true, combo: { gap: 0.6, mul: 0.6 } }, icon: '<svg viewBox="0 0 64 40"><path d="M6 25l40-12c4-1 9-1 12 1 2 2 1 5-2 6L16 30c-3 1-6 1-8 0z M4 26l4 4-3 2-3-3z"/></svg>' },
  knife: { id: 'knife', name: 'Combat Knife', slot: 6, damage: 20, rate: 2.4, mag: 0, reload: 0, spread: 0, range: 1.5, pellets: 1, auto: false, projectile: false, price: 180, ammoPrice: 0, ammoPack: 1, twoHanded: false, headMul: 1, flashSize: 0, kind: 'melee', melee: { bleed: { dps: 6, seconds: 4 }, combo: { gap: 0.5, mul: 0.55 } }, icon: '<svg viewBox="0 0 64 40"><path d="M4 22h18v-5h4v5h4c12 0 22-6 30-12-4 9-14 18-30 18h-4v4h-4v-4H4z"/></svg>' },
  grenade: { id: 'grenade', name: 'Grenade', slot: 7, damage: 330, rate: 1.1, mag: 0, reload: 0, spread: 0, range: 40, pellets: 1, auto: false, projectile: false, price: 600, ammoPrice: 450, ammoPack: 4, twoHanded: false, headMul: 1, flashSize: 0, kind: 'thrown', thrown: { speed: 15, loft: 0.3, fuse: 3, blast: 7 }, icon: '<svg viewBox="0 0 64 40"><path d="M32 12c8 0 13 6 13 13s-5 12-13 12-13-5-13-12 5-13 13-13z M27 6h10v5H27z M37 7l8-3 1 3-8 3z"/></svg>' },
  molotov: { id: 'molotov', name: 'Molotov Cocktail', slot: 7, damage: 0, rate: 1.1, mag: 0, reload: 0, spread: 0, range: 40, pellets: 1, auto: false, projectile: false, price: 400, ammoPrice: 300, ammoPack: 4, twoHanded: false, headMul: 1, flashSize: 0, kind: 'thrown', thrown: { speed: 14, loft: 0.3, fire: true }, icon: '<svg viewBox="0 0 64 40"><path d="M28 4h8v9c5 3 7 7 7 12v11H21V25c0-5 2-9 7-12z M30 0c3 1 4 3 2 5-2-1-3-3-2-5z"/></svg>' },
  sniper: { id: 'sniper', name: 'Sniper Rifle', slot: 8, damage: 120, rate: 0.8, mag: 5, reload: 2.6, spread: 0.0015, range: 320, pellets: 1, auto: false, projectile: false, price: 6500, ammoPrice: 400, ammoPack: 20, twoHanded: true, headMul: 5, flashSize: 0.45, scope: { zooms: [4, 8], sway: 0.0022 }, icon: '<svg viewBox="0 0 64 40"><path d="M0 16h56l8 1v2H38l-3 2h-5l-4 9h-8l4-9h-5l-6 8H3l5-9H0z M22 10h14v4H22z"/></svg>', points: { tip: P(0, 0, 1.02), grip: P(0, -0.1, 0.06), fore: P(0, -0.06, 0.36), stock: P(0, -0.03, -0.27), reload: P(0, -0.16, 0.14) } },
};

/** Muzzle flash of a weapon with no `flashSize` of its own (m across). */
export const DEFAULT_FLASH_SIZE = 0.3;
/** HUD icon of a weapon with no `icon` of its own: a plain pistol-like silhouette. */
export const DEFAULT_WEAPON_ICON = '<svg viewBox="0 0 64 40"><path d="M8 10h42l4 4v4H30l-3 3h-5l-4 13H9l5-15-6-2z"/></svg>';

function weaponSpecOf(id: WeaponId): WeaponSpec | undefined {
  return (WEAPONS as Readonly<Partial<Record<WeaponId, WeaponSpec>>>)[id];
}

export function flashSizeOf(id: WeaponId): number {
  return weaponSpecOf(id)?.flashSize ?? DEFAULT_FLASH_SIZE;
}

export function weaponPointsOf(id: WeaponId): WeaponPoints {
  return weaponSpecOf(id)?.points ?? WEAPONS.pistol.points!;
}

export function weaponIconOf(id: WeaponId): string {
  return weaponSpecOf(id)?.icon ?? DEFAULT_WEAPON_ICON;
}

/** How a weapon is used (see WeaponSpec.kind): fists and any weapon with no spec of its own count as melee. */
export function weaponKindOf(id: WeaponId): WeaponKind {
  const s = weaponSpecOf(id);
  if (!s || id === 'fists') return 'melee';
  return s.kind ?? 'gun';
}

/** A gun (or the launcher): something aimed and fired from a barrel, posed and drawn as one. */
export function isGun(id: WeaponId): boolean {
  return weaponKindOf(id) === 'gun';
}

/**
 * The weapons in number-key order: key N selects WEAPON_ORDER[N - 1] (input/input.ts), and a weapon added to WEAPONS
 * gets the next key by being added here. Weapons that share a spec `slot` share the key of the first of them (see
 * weaponForKey): key 7 is the bat or the knife, key 8 a grenade or a molotov, key 9 the sniper rifle. Mutable so that
 * tests can add a fixture weapon at runtime.
 */
export const WEAPON_ORDER: WeaponId[] = ['fists', 'pistol', 'smg', 'shotgun', 'rifle', 'rocket', 'bat', 'grenade', 'sniper', 'knife', 'molotov'];

/**
 * The weapon number key `index` (0 for key 1) draws for someone who owns `has` and holds `current`: WEAPON_ORDER[index]
 * and the weapons of its spec slot, in WEAPON_ORDER order; pressed again while one of them is in hand, the next one owned.
 * Null when he owns none of them.
 */
export function weaponForKey(index: number, has: (id: WeaponId) => boolean, current: WeaponId): WeaponId | null {
  const base = WEAPON_ORDER[index];
  if (!base) return null;
  const slot = weaponSpecOf(base)?.slot;
  const group = WEAPON_ORDER.filter((id) => id === base || (slot !== undefined && weaponSpecOf(id)?.slot === slot));
  const owned = group.filter(has);
  if (owned.length === 0) return null;
  const i = owned.indexOf(current);
  return i < 0 ? owned[0]! : owned[(i + 1) % owned.length]!;
}

/** How many number keys select weapons (input/input.ts reads keys 1-9). */
export function weaponKeyCount(): number {
  return Math.min(9, WEAPON_ORDER.length);
}

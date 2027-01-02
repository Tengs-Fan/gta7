// Vehicle meshes built from extruded side profiles, plus per-vehicle views
// that follow the simulation (wheels, lights, sirens, damage).

import * as THREE from 'three';
import { inStreetcar } from './streetcarSeats';
import { burntMaterial } from './fx/burnt';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import type { Vehicle } from '../sim/entities';
import { canBeElectric } from '../sim/energy';
import { wheelBend } from '../sim/crash';
import { lampsLit, lampsPowered } from '../sim/lamps';
import { firingRow, GUN_PORT, SKELETON } from '../sim/pose';
import { NIGHT_TIDE_RED, SHERIFF_COLOR, streetcarFront, VEHICLE_SPECS, type VehicleBodyProfile, type VehicleKind } from '../sim/specs';
import { chaseOffset, CHASE_TARGET_Y } from './camera';
import { HEAD_COOL, HEAD_WARM, type LampGlow } from './lightSprites';
import { taxiSignTexture } from './textures';
import { addPanel, addPrism, bendNormals, DentedGeometry, DentedPoints, displace, GeoBuilder, LAMP_ID, leanRoomFor, spanAt, topAt, type DentLike, type Pt } from './vehicleGeometry';
import { asFittings, keepsPatches, ownFittings, plateText, setElectricPlate, setLamp, setLensDetail, setPlate, shareFittings } from './vehicleLamps';
import { TurnSignals } from './vehicleSignals';
import { crackedGlassTexture, exteriorTextures } from './vehicleTextures';
import { weldPositions } from './weld';
import { EndRounding, exteriorGeometry, lensGeometry, lugTireGeometry, sculptBody, tailLamp, taperCabin, tireGeometry } from './vehicleDetails';
import { carModel, LENS_UV, type CarModel, type ModelLamp, type CarParts } from './vehicleModels';
import { filmPatch } from './carRain';
import { nightTidePaint } from './kitVan';
import { cedarPaint } from './cedarBus';
import { mixedPaint } from './paintColors';
import { mirrorStreet, PAINT, paintPatch, PAINT_PROGRAM } from './streetMirror';
import { carRim, carTyre } from './carWheels';
import { electricRim, withoutExhaust } from './electricTrim';
import { breakPanes, PANE_FRAGMENT, PANE_PARS, PANE_VERTEX, panesOf } from './carGlass';
import { markDoors, markPanels, PANEL, panelInsides, shedsDoors } from './carPanels';
import { asWornPaint, carWear, dirtTints, LOOSE, setWear, wearOf, wearUniforms, type CarWear, type WearUniforms } from './carWear';
import { doorKit, dropView, viewOf, without, type DoorKit, type DoorPlace } from './carDoors';
import { BUS_SLIDE } from './busDoors';
import { DUAL_OFFSET, DUAL_REAR, gearPieces, gearReplaced, hasDetail, hasGearDetail, ownGear, paintedRim, rimGeometry, routeOf, STREETCAR_SIGN, CEDAR_SIGN, routeTexture, SWAT_BAR, serviceBody, serviceGlass, serviceKit, serviceProfile, type GearPiece, type GearRole } from './vehicleService';
import { BodyLean, type LeanLimits } from './bodyLean';
import type { Suspension } from './suspension';
import { PART_LAYER, SHADOW_LAYER, type VehiclePartBatches } from './vehicleBatches';

const BEVEL = 0.07;
/** Vertex shade of the cabin interior, window backings and wheel wells (paint is 1). */
const DARK = 0.08;
/**
 * Clearance between a tyre and its wheel arch. The arch is a tunnel through the body's width, so a wider gap would show
 * the street through the car over the tyres; a long-travel class's tyre tucks further into its dark well instead.
 */
const ARCH_GAP = 0.11;
/**
 * How far the body of a `kind` may come down onto a planted wheel as it leans (m): see leanRoomFor (vehicleGeometry),
 * for the wheels this kind is drawn with.
 */
export function leanRoom(kind: VehicleKind): number {
  return leanRoomFor(kind, profile(kind).wheelR);
}
/** Glass panels float this far above the bevelled body surface. */
const GLASS_LIFT = 0.015;
/** Bevel of a see-through cabin's glass (the glass prism bulges this far out of the cabin profile). */
const CABIN_GLASS_BEVEL = 0.05;
/** The lowest the ends of a pitching body come to the road (m). */
const NOSE_CLEAR = 0.12;
/** ... though any body may bring its ends down this far (m). */
const NOSE_DROP = 0.15;
/** Wrecks settle this much lower, tilted by WRECK_ROLL to one side. */
const WRECK_SAG = 0.12;
const WRECK_ROLL = 0.05;
/** How a wheel bent by a crash stands. */
const BENT = new THREE.Euler();
/** Lamps closer than this to a deep dent are smashed; shallower dents reach less far (see lampBreakRadius). */
const LAMP_BREAK_DIST = 0.8;
/**
 * Tail lamp emissive intensity (pure red) while braking, with running lights on, and off. Red stays pure: ACES spreads
 * any green in a lamp this bright into an orange or peach core (1, 0.08, 0.03) x 2 shows as (255, 155, 96). The glow
 * round the lamp (LightSprites) carries the brightness: its brake glow is 2.2 times the running one.
 */
const BRAKE_GLOW = 1.8;
const TAIL_RUNNING = 1.0;
/**
 * A switched-off lamp's lens at night (times the night factor): its moulded lens still glows softly, casting no light
 * and no glow sprite, so a parked car's lamps read after dark (VAL-CAR-005). By day an off lens is unlit.
 */
export const HEAD_OFF = 0.3;
/** The least a lit head lens glows (by day, with the switch on): a daytime running look; at night the lens is brighter anyway. */
const HEAD_ON_MIN = 2.4;
const TAIL_OFF = 0.62;
/** The off tail lens's glow: red with a touch of orange (dim pure red is too dark to read next to the white heads). */
const TAIL_GLIMMER = new THREE.Color(0xff3a1a);
const TAIL_LIT = new THREE.Color(0xff0000);
const HEAD_LIT = new THREE.Color(0xfff2c8);
/**
 * The red segment of a near tail lens while braking: brighter than the whole lens's BRAKE_GLOW, as the segment is a
 * part of the lens and must read in the sun.
 */
export const BRAKE_LENS = 3.2;
/** A reversing lamp's glow, and an indicator's flash (LENS_AMBER, bright enough to read by day), as the camera takes them. */
const REVERSE_GLOW = 2.6;
const INDICATOR_GLOW = 0.85;
/**
 * A far car's whole lens flashes, over the red or white it shows by day: yellower and stronger than the segment near by
 * (whose own lens is darkened), or a tail lamp's flash passes for a brake light.
 */
const FAR_AMBER = new THREE.Color(1, 0.34, 0.02);
const FAR_FLASH = 1.4;
/**
 * The camera's exposure, which those two are divided by: it is over three times noon's in a shaded street at dusk, and a
 * glow of one strength at any hour, amber enough at noon, was bleached to a white bar there.
 */
let exposure = 1;
export function setLampExposure(e: number): void {
  exposure = Math.max(0.25, e);
}

/**
 * The head lens's emissive intensity at a `night` (sim/lamps.ts lampDarkness). Parked, wrecked or switched off it only
 * glimmers after dark (HEAD_OFF); driven on `auto` it follows the night, faintly by day; lit, it glows at least HEAD_ON_MIN.
 */
export function headGlow(v: Vehicle, night: number): number {
  const glow = 0.4 + night * 5;
  if (!lampsPowered(v) || v.lights === 'off') return HEAD_OFF * night;
  return lampsLit(v, night) ? Math.max(HEAD_ON_MIN, glow) : glow;
}

type Rgb = readonly [number, number, number];

/** The kinds with halogen head lamps, a warm white; the others' are LED or xenon, a cool one. */
const HALOGEN: ReadonlySet<VehicleKind> = new Set(['taxi', 'compact', 'muscle', 'pickup', 'van', 'bus', 'ambulance', 'firetruck', 'tractor']);
/**
 * A light bar's lit red and blue lenses (linear RGB; unlit they fall to a tenth of plain red and blue). AgX tone-maps a
 * lamp far above 1 to a near-white core, so with bloom each one's luminance stays above the bloom threshold (2.6) and
 * the halo round it carries the colour. Without bloom (Low, or no half-float target) only that core is drawn, so they
 * stay where AgX keeps the hue: a red that reads red and a blue that reads blue (as props.ts WARNING does).
 */
const SIREN: Readonly<Record<'glow' | 'flat', { readonly red: Rgb; readonly blue: Rgb }>> = {
  glow: { red: [13, 0.4, 0.1], blue: [0.1, 1.6, 26] },
  flat: { red: [0.75, 0.015, 0.008], blue: [0.015, 0.075, 1.2] },
};

/**
 * How far from a dent of `depth` a lamp is smashed: nothing below 4 cm (a parking bump), growing to LAMP_BREAK_DIST at
 * 20 cm (a crash at about 18 m/s). A light knock breaks only the lamp it lands on.
 */
export function lampBreakRadius(depth: number): number {
  return LAMP_BREAK_DIST * clamp((depth - 0.04) / 0.16, 0, 1);
}

// ---------------------------------------------------------------------------
// The seat frame: where riders sit in a see-through cabin, shared by the interior built here and the riders CrowdView
// draws, so heads clear the roof and the seat backs, shoulders clear the waistline and the driver's hands hold the
// wheel that is drawn. Local frame of a vehicle view: +x left, +y up from the wheel contact point, +z forward.

/** The driver's steering wheel: rim centre (x on the driver's side), rim radius and the tilt of its top away from him. */
export interface SteeringWheel {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly tilt: number;
}

export interface CabinLayout {
  /** Top of the dark floor laid over the body under the glass: the waistline riders sit behind. */
  readonly floor: number;
  /** Hip joints of the front and the rear row, m ahead of the vehicle's centre, and how far out from its middle. */
  readonly frontZ: number;
  readonly seatX: number;
  /** Where the ankles of whoever sits there rest, over the ground. */
  readonly footwell: number;
  readonly rearZ: number | null;
  /** Recline of the seat backs, rad back from upright; riders lean back further when their heads or legs need it. */
  readonly recline: number;
  /** The lowest a rider's hip joint may sit: his thighs stay inside the body, over its floor pan. */
  readonly seatLow: number;
  readonly wheel: SteeringWheel;
  /** Side profile of the cabin glass: front-bottom, front-top, rear-top, rear-bottom. */
  readonly glass: readonly Pt[];
  /** The painted roof panel over the glass: its span along the car and its underside. */
  readonly roof: { readonly z0: number; readonly z1: number; readonly y: number };
  /**
   * How far above the glass's side outline a rider's head may reach under the sloping glass: into the procedural glass
   * prism's bevel, or (negative) clear of an imported model's thin panes.
   */
  readonly glassMargin: number;
  /** An authored model's front side windows beside the riders' eyes (null when there are none there), and its roof over them. */
  readonly window: { readonly sill: number; readonly top: number } | null;
  readonly over: { readonly z0: number; readonly y: readonly number[] } | null;
}

/** A seated rider: hip joint height above the contact point and place along the car, and the torso's recline. */
export interface RiderSeat {
  y: number;
  z: number;
  recline: number;
}

/** A rider's head stays this far under an imported model's glass (its panes are thin). */
const MODEL_GLASS_CLEAR = 0.03;
/** A rider's shoulder joints sit this far above the cabin floor, so his shoulders show over the waistline. */
export const SEAT_SHOULDER_CLEAR = 0.02;
/** Room kept between a rider's head (or cap) and the roof or glass. */
export const SEAT_HEADROOM = 0.025;
/** Height of the back of the player's head (above its lowest point) that the chase camera sees past the roof. */
const CHASE_HEAD = 0.3;
/** Front seat backs reach this far above the floor: under a rider's head, so it shows from behind. */
const SEAT_BACK_TOP = 0.1;
const MAX_RECLINE = 0.8;
/** A seated rider's thighs reach this far under his hip joints (their half thickness and a margin). */
const THIGH_LOW = 0.11;
/** The steering wheel: rim radius, tilt, height of its centre above the floor and distance ahead of the driver's hips. */
const WHEEL_RADIUS = 0.16;
const WHEEL_TILT = 0.45;
const WHEEL_LIFT = 0.1;
/** In the authored cars the wheel sits lower, its rim's top a hand over the dashboard, as in real ones. */
const MODEL_WHEEL_LIFT = -0.02;
const WHEEL_AHEAD = 0.22;
/** Recline of the seat backs (rad), and the reference rider the cabin is fitted to: the player's height. */
const SEAT_RECLINE = 0.36;
const REF_RIDER = 1.02;
/**
 * The wheel sits no further than this (m, along the car) ahead of the reference driver's shoulders: WHEEL_AHEAD ahead of
 * his hips with the seat back at SEAT_RECLINE. A driver laid back further (the sports car keeps a tall rider's legs
 * inside its low body that way) has the wheel brought back with his shoulders, so he holds it with his elbows bent
 * like everyone else instead of with his arms locked straight.
 */
const WHEEL_REACH = WHEEL_AHEAD + SKELETON.shoulderY * REF_RIDER * Math.sin(SEAT_RECLINE);

/** The lowest the roof or the glass comes over length position z of a cabin (what a rider's head must stay under). */
export function cabinCeiling(c: CabinLayout, z: number): number {
  const outline = outlineCeiling(c, z);
  // The roof as modelled rises over the windows' outline; its lining takes a couple of centimetres of that.
  return c.over && z >= c.over.z0 ? Math.max(outline, Math.min(outline + 0.08, drawnOver(c.over, z) - 0.02)) : outline;
}

/** The roof or the windscreen as modelled over length position z (roofOver). */
function drawnOver(over: NonNullable<CabinLayout['over']>, z: number): number {
  const k = clamp((z - over.z0) / OVER_STEP, 0, over.y.length - 1);
  const i = Math.min(Math.floor(k), over.y.length - 2);
  return lerp(over.y[i]!, over.y[i + 1]!, k - i);
}

const OVER_STEP = 0.05;

function outlineCeiling(c: CabinLayout, z: number): number {
  if (z >= c.roof.z0 && z <= c.roof.z1) return c.roof.y;
  // Under the sloping glass: the procedural glass's outer surface lies a bevel off the profile (most of that is
  // margin); an imported model's panes are the outline itself.
  return topAt(c.glass, z) + c.glassMargin;
}

/** Head points that reach highest or furthest (hair or cap top, front and back; the cap's peak), head-local, x height. */
const HEAD_TOPS: ReadonlyArray<readonly [number, number]> = [
  [0.34, 0.13],
  [0.34, -0.14],
  [0.28, 0.125],
];
const CAP_TOPS: ReadonlyArray<readonly [number, number]> = [
  [0.365, 0.135],
  [0.365, -0.135],
  [0.295, 0.25],
];

/** Who sits there: the figure built in code (sim/pose.ts), or a scanned man or woman (render/people), whose heads are lower on the shoulders. */
export type SeatBody = 'figure' | 'man' | 'woman';
/** How far the eyes and the top of the head (its hair with it) are over the neck's joint, x height. */
const HEADS: Readonly<Record<SeatBody, { readonly eyes: number; readonly top: number }>> = {
  figure: { eyes: 0.215, top: 0.34 },
  man: { eyes: 0.152, top: 0.295 },
  woman: { eyes: 0.078, top: 0.225 },
};
const BODIES = ['figure', 'man', 'woman'] as const;

/** How far the head of a rider seated at (y, z) with recline r pokes into the headroom (<= 0 when it fits). */
function headOver(c: CabinLayout, y: number, z: number, r: number, s: number, hat: boolean, body: SeatBody): number {
  const neckY = y + SKELETON.neckY * s * Math.cos(r);
  const neckZ = z - SKELETON.neckY * s * Math.sin(r);
  // The head is pitched forward by 0.8 of the recline (CrowdView), so it leans back by 0.2 of it.
  const ch = Math.cos(0.2 * r);
  const sh = Math.sin(0.2 * r);
  const low = HEADS[body].top - HEADS.figure.top;
  let over = -Infinity;
  for (const [top, lz] of hat ? CAP_TOPS : HEAD_TOPS) {
    const ly = top + low;
    const py = neckY + (ly * ch + lz * sh) * s;
    const pz = neckZ + (-ly * sh + lz * ch) * s;
    over = Math.max(over, py + SEAT_HEADROOM - cabinCeiling(c, pz));
  }
  return over;
}

/**
 * Seats a rider of `height` (appearance.height) in the front or rear row: shoulders just above the floor, leaning back
 * like the seat, and sitting lower when his head or cap would not fit under the roof. Leaning back raises his hips
 * under shoulders at the same height, which keeps the legs of a rider in a low car inside its body (seatLow), and helps
 * his head where the roof comes down in front of it (a raked windscreen): the least recline that does best is taken.
 */
export function riderSeat(c: CabinLayout, rear: boolean, height: number, hat: boolean, out: RiderSeat, body: SeatBody = 'figure'): RiderSeat {
  // (Worked out once per finished cabin and rider: CrowdView asks every frame for every seated rider, the same answer
  // while he sits, 21 KB of closures a frame on a street. computeLayout, which changes the cabin as it goes, asks
  // seatFor itself.)
  let byRider = seats.get(c);
  if (!byRider) seats.set(c, (byRider = new Map()));
  const key = (Math.round(height * 1e5) * 4 + (rear ? 2 : 0) + (hat ? 1 : 0)) * 3 + BODIES.indexOf(body);
  let seat = byRider.get(key);
  if (!seat) byRider.set(key, (seat = seatFor(c, rear, height, hat, { y: 0, z: 0, recline: 0 }, body)));
  out.y = seat.y;
  out.z = seat.z;
  out.recline = seat.recline;
  return out;
}

/** The seats worked out so far, per cabin layout, by rider (riderSeat). */
const seats = new WeakMap<CabinLayout, Map<number, Readonly<RiderSeat>>>();

function seatFor(c: CabinLayout, rear: boolean, height: number, hat: boolean, out: RiderSeat, body: SeatBody = 'figure'): RiderSeat {
  const s = height;
  const z = rear && c.rearZ !== null ? c.rearZ : c.frontZ;
  // In front of an authored car the eyes come first: at EYE_UP of the side window (no higher over a van's sill than a
  // person sits), so the sill never cuts a face. Everywhere else the shoulders sit just over the waistline.
  const w = rear ? null : c.window;
  const eyes = w ? w.sill + Math.min(EYE_UP * (w.top - w.sill), 0.35) : 0;
  const hipFor = (r: number): number => (w ? eyes - (SKELETON.neckY * Math.cos(r) + HEADS[body].eyes) * s : c.floor + SEAT_SHOULDER_CLEAR - SKELETON.shoulderY * s * Math.cos(r));
  // (Bounded: a head corner outside the cabin's length would see no roof at all.)
  const overAt = (r: number): number => clamp(headOver(c, hipFor(r), z, r, s, hat, body), 0, 0.5);
  let recline = c.recline;
  let over = overAt(recline);
  let fits = hipFor(recline) - over >= c.seatLow;
  if (over > 0 || !fits) {
    for (let r = c.recline + 0.04; r <= MAX_RECLINE + 1e-9; r += 0.04) {
      const o = overAt(r);
      const f = hipFor(r) - o >= c.seatLow;
      // Legs inside the car first; then shoulders as high as the head allows (5 mm better, or the lesser recline);
      // with neither possible, the highest hips.
      const better = f !== fits ? f : f ? o < over - 0.005 : hipFor(r) - o > hipFor(recline) - over;
      if (better) {
        recline = r;
        over = o;
        fits = f;
      }
    }
  }
  out.y = hipFor(recline) - over;
  out.z = z;
  out.recline = recline;
  return out;
}

/** Where the eyes of whoever sits in front are up the side window. */
const EYE_UP = 0.6;

/** What the riders of the front seats at (x, z) have beside and over them in `model`. */
function drawnRoom(model: CarModel | null, x: number, z: number): Pick<CabinLayout, 'window' | 'over'> {
  return model ? { window: sideWindow(model, z - 0.14), over: roofOver(model, x) } : { window: null, over: null };
}

/** The side window of `m` at `z`, on its left: the lowest and highest glass there. */
function sideWindow(m: CarModel, z: number): CabinLayout['window'] {
  const p = m.farGlass.getAttribute('position');
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let sill = Infinity;
  let top = -Infinity;
  for (let i = 0; i + 2 < p.count; i += 3) {
    const q = [a.fromBufferAttribute(p, i), b.fromBufferAttribute(p, i + 1), c.fromBufferAttribute(p, i + 2)];
    if (Math.min(a.x, b.x, c.x) < m.cabinHalf * 0.6 || Math.max(a.z, b.z, c.z) < z || Math.min(a.z, b.z, c.z) > z) continue;
    for (let k = 0; k < 3; k++) {
      const [u, v] = [q[k]!, q[(k + 1) % 3]!];
      if (u.z === v.z || (u.z - z) * (v.z - z) > 0) continue;
      const y = lerp(u.y, v.y, (z - u.z) / (v.z - u.z));
      sill = Math.min(sill, y);
      top = Math.max(top, y);
    }
  }
  return top - sill > 0.12 ? { sill, top } : null;
}

/** How high the roof and glass of `m` are over a head at `x`, along the whole cabin every OVER_STEP (the lowest across the top of a head). */
function roofOver(m: CarModel, x: number): NonNullable<CabinLayout['over']> {
  const zs = m.cabin.map((q) => q[0]);
  const z0 = Math.min(...zs) - 0.3;
  const n = Math.ceil((Math.max(...zs) - z0) / OVER_STEP) + 2;
  const y = Array.from({ length: n }, () => Infinity);
  for (const at of [x - 0.05, x, x + 0.05]) {
    const high = Array.from({ length: n }, () => m.beltY);
    for (const g of [m.farPaint, m.farGlass, m.farTrim]) {
      const p = g.getAttribute('position');
      for (let i = 0; i + 2 < p.count; i += 3) {
        const [ax, az, bx, bz, cx, cz] = [p.getX(i), p.getZ(i), p.getX(i + 1), p.getZ(i + 1), p.getX(i + 2), p.getZ(i + 2)];
        if (Math.min(ax, bx, cx) > at || Math.max(ax, bx, cx) < at) continue;
        const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
        if (Math.abs(area) < 1e-9) continue;
        const first = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / OVER_STEP));
        const last = Math.min(n - 1, Math.floor((Math.max(az, bz, cz) - z0) / OVER_STEP));
        for (let k = first; k <= last; k++) {
          const z = z0 + k * OVER_STEP;
          const v = ((at - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
          const w = ((bx - ax) * (z - az) - (at - ax) * (bz - az)) / area;
          if (v < 0 || w < 0 || v + w > 1) continue;
          high[k] = Math.max(high[k]!, p.getY(i) * (1 - v - w) + p.getY(i + 1) * v + p.getY(i + 2) * w);
        }
      }
    }
    for (let k = 0; k < n; k++) y[k] = Math.min(y[k]!, high[k]!);
  }
  return { z0, y };
}

const layouts = new Map<string, CabinLayout | null>();

/** Caches of a kind's drawn shapes: keyed by the kind and the imported model it is drawn with (if any). */
function shapeKey(kind: VehicleKind): string {
  return carModel(kind)?.key ?? kind;
}

/** The seat frame of a vehicle kind, or null when nobody inside can be seen (vans and buses have dark windows). */
export function cabinLayout(kind: VehicleKind): CabinLayout | null {
  const key = shapeKey(kind);
  let l = layouts.get(key);
  if (l === undefined) {
    const prof = profile(kind);
    l = prof.cabinInset < 0 ? null : computeLayout(kind, prof, carModel(kind));
    layouts.set(key, l);
  }
  return l;
}

/** How far ahead of the middle (m) the driver of an authored cab-forward vehicle sits (its seats: scripts/assets/cars, `rows`). */
const CAB_SEAT: Readonly<Partial<Record<VehicleKind, number>>> = { van: 0.72, ambulance: 0.72, swat: 1.0, bus: 4.25, streetcar: 2.42 };

/**
 * The driver's seat of the authored vehicles climbed into, high over a floor of their own (their drawn seats: scripts/assets/cars):
 * the tractor's one in the middle of its cab, the bus's and the fire engine's. `floor` is the height of the shoulders in it.
 */
const HIGH_SEATS: Readonly<Partial<Record<VehicleKind, Pick<CabinLayout, 'floor' | 'frontZ' | 'footwell' | 'recline'> & { readonly seatX?: number; readonly wheelY: number }>>> = {
  tractor: { floor: 1.75, frontZ: -0.55, seatX: 0, footwell: 1.05, recline: SEAT_RECLINE, wheelY: 1.63 },
  bus: { floor: 1.64, frontZ: 4.3, footwell: 0.53, recline: 0.12, wheelY: 1.5 },
  streetcar: { floor: 1.54, frontZ: 2.42, seatX: 0, footwell: 0.42, recline: 0.08, wheelY: 1.16 },
  firetruck: { floor: 1.82, frontZ: 2.72, footwell: 1.05, recline: 0.12, wheelY: 1.62 },
};
/** A car's footwell, over the ground its wheels stand on (m). */
const FOOTWELL = 0.38;

function computeLayout(kind: VehicleKind, prof: Profile, model: CarModel | null): CabinLayout {
  const s = VEHICLE_SPECS[kind];
  const hw = s.width / 2;
  const [, ft, rt] = prof.cabin as [Pt, Pt, Pt, Pt];
  const c0 = Math.min(...prof.cabin.map((p) => p[0]));
  const c1 = Math.max(...prof.cabin.map((p) => p[0]));
  let hi = -Infinity;
  for (let k = 0; k <= 24; k++) hi = Math.max(hi, topAt(prof.body, c0 + ((c1 - c0) * k) / 24) + BEVEL);
  // Just above the body's highest point under the cabin.
  const floor = hi + 0.03;
  const top = Math.max(ft[1], rt[1]) + CABIN_GLASS_BEVEL;
  // The steering wheel as far forward as the raked windscreen lets its rim pass under the glass, and the driver's seat
  // behind it (but no further forward than the simulation's seats, 0.15 m ahead of the centre).
  const wy = floor + (model ? MODEL_WHEEL_LIFT : WHEEL_LIFT);
  const rimTop = wy + WHEEL_RADIUS * Math.cos(WHEEL_TILT);
  const shield = spanAt(prof.cabin, rimTop + 0.03);
  const wzMax = (shield ? shield[1] : ft[0]) - 0.03 - WHEEL_RADIUS * Math.sin(WHEEL_TILT);
  // (A cab ahead of the axle, as the authored van's, riot van's and bus's, seats its driver up there.)
  const frontZ = Math.min((model && CAB_SEAT[kind]) || 0.15, wzMax - WHEEL_AHEAD);
  const wheel = { x: hw * 0.45, y: wy, z: Math.min(wzMax, frontZ + WHEEL_AHEAD), radius: WHEEL_RADIUS, tilt: WHEEL_TILT };
  // The rear row where its riders fire from their windows (sim/pose.ts), far enough forward that their heads, tall and
  // capped ones too, are under the roof, not the sloping rear window.
  const rearZ = prof.rearSeats ? firingRow(kind, s.length, true) : null;
  // Riders sit no lower than their thighs' depth over the body's bevelled floor pan.
  const seatLow = prof.body[0]![1] - BEVEL + THIGH_LOW;
  const layout = { floor, frontZ, seatX: hw * 0.45, footwell: FOOTWELL, rearZ, recline: SEAT_RECLINE, seatLow, wheel, glass: prof.cabin, roof: { z0: rt[0] - 0.03, z1: ft[0] + 0.03, y: model ? model.roofY : top - 0.015 }, glassMargin: model ? -MODEL_GLASS_CLEAR : CABIN_GLASS_BEVEL * 0.4, ...drawnRoom(model, hw * 0.45, frontZ) };
  if (layout.window) {
    // The rim below the driver's eyes, so that he looks over it (and his face shows from the front): in a low car the wheel
    // is lower than its waistline says, and as much nearer.
    const drv = seatFor(layout, false, REF_RIDER, false, { y: 0, z: 0, recline: 0 }, 'man');
    const eyes = drv.y + (SKELETON.neckY * Math.cos(drv.recline) + HEADS.man.eyes) * REF_RIDER;
    const down = Math.max(0, rimTop + 0.06 - eyes);
    layout.wheel = { ...wheel, y: wheel.y - down, z: wheel.z - down };
  }
  // It stays under the glass as modelled, which bows back towards the pillars.
  while (layout.over && layout.wheel.z > frontZ + 0.3 && drawnOver(layout.over, layout.wheel.z + WHEEL_RADIUS * Math.sin(WHEEL_TILT)) < layout.wheel.y + rimTop - wheel.y + 0.04) layout.wheel = { ...layout.wheel, z: layout.wheel.z - 0.02 };
  // An imported body's roof is its own (it is not cut back for the chase camera): the riders sit under it.
  const high = model && HIGH_SEATS[kind];
  if (high) {
    const { wheelY, ...seat } = high;
    const at = { ...layout, ...seat, window: null, over: roofOver(model, high.seatX ?? hw * 0.45) };
    return { ...at, wheel: { ...wheel, x: at.seatX, y: wheelY, z: at.frontZ + WHEEL_AHEAD } };
  }
  if (model) return layout;
  // The player's head must show through the rear window from the chase camera (camera.ts chaseOffset), which looks
  // steeply down past the roof's rear edge, most steeply at rest (at speed it drops and pulls back, zoomed out it stands
  // further off). Where the roof runs too far back for CHASE_HEAD of the back of his head to show under it, its painted
  // panel stops short and the glass under it carries on as a glass roof: 0.2-0.5 m of it on the cars, 1 m on the
  // compact hatchback, none on the pickup.
  const ref = seatFor(layout, false, REF_RIDER, false, { y: 0, z: 0, recline: 0 });
  const neckY = ref.y + SKELETON.neckY * REF_RIDER * Math.cos(ref.recline);
  const neckZ = ref.z - SKELETON.neckY * REF_RIDER * Math.sin(ref.recline);
  const zt = neckZ - 0.12 * REF_RIDER;
  const yt = neckY + (0.02 + CHASE_HEAD) * REF_RIDER;
  const cam = chaseOffset(s, 0, false);
  const camBack = cam.back;
  const camY = s.height * CHASE_TARGET_Y + cam.up;
  const edge = zt - ((layout.roof.y - yt) * (zt + camBack)) / (camY - yt);
  // A light bar or taxi sign keeps the roof under it.
  const gear = s.police ? -0.1 * s.length - 0.25 : kind === 'taxi' ? -0.08 * s.length - 0.25 : Infinity;
  layout.roof.z0 = Math.min(layout.roof.z1 - 0.6, gear, Math.max(layout.roof.z0, edge));
  // The wheel within WHEEL_REACH of the reference driver's shoulders, seated under the finished roof.
  const drv = seatFor(layout, false, REF_RIDER, false, { y: 0, z: 0, recline: 0 });
  if (drv.recline > SEAT_RECLINE + 1e-9) layout.wheel = { ...wheel, z: Math.min(wheel.z, drv.z - SKELETON.shoulderY * REF_RIDER * Math.sin(drv.recline) + WHEEL_REACH) };
  return layout;
}

/** A window on a flat segment of the body profile (a -> b, in profile order), across x0..x1. */
interface Pane {
  a: Pt;
  b: Pt;
  x0: number;
  x1: number;
}

interface Profile {
  body: Pt[];
  cabin: Pt[];
  /** Positive: cabin narrower than the body. Negative: glass panels stick out slightly. */
  cabinInset: number;
  wheelR: number;
  wheelFront: number;
  wheelRear: number;
  lightY: number;
  /** Windshield and rear windows of box-shaped vehicles, whose cabin is part of the body. */
  panes: Pane[];
  /** More side windows of box-shaped vehicles, cut and glazed like the cab's (the riot van's gun ports). */
  ports: Pt[][];
  /** A rear bench behind the front seats. */
  rearSeats: boolean;
  /** How far the fitted body was brought down from its profile data (fitProfile), m. */
  drop: number;
  /** The rear wheels' radius when bigger than the front ones' (VehicleBodyProfile.rearWheelR). */
  rearR?: number;
  /** The body's width when narrower than the spec's, the wheels standing outside it with no arches (a tractor's). */
  bodyW?: number;
}

/** The radius of a kind's front or rear wheels. */
function wheelRadius(p: Profile, front: boolean): number {
  return front ? p.wheelR : (p.rearR ?? p.wheelR);
}

/** The point at fraction k along a -> b. */
function lerpPt(a: Pt, b: Pt, k: number): Pt {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

/** Drawn wheel centres: the physics' axles (wheelbase = 0.6 x length, vehiclePhysics.ts), as fractions of the length. */
export const AXLE = 0.3;
/** How far the painted roof's top stands over the cabin profile's top: the glass bevel, the panel and its bevel. */
const ROOF_STACK = CABIN_GLASS_BEVEL + 0.035 + 0.012;
/** The highest a glass cabin's roof may stand, as a share of the spec height. */
const ROOF_FIT = 1.025;

const profiles = new Map<string, Profile>();

/**
 * The drawn profile of a kind, fitted to its spec: shortened by the body's bevel at both ends so the body is as long
 * as the simulation's hitbox, a glass cabin's roof brought down to the spec height, and the wheels on the axles. For
 * a kind drawn with an imported model, the model's outline (modelProfile).
 */
function profile(kind: VehicleKind): Profile {
  const key = shapeKey(kind);
  let p = profiles.get(key);
  if (!p) {
    const model = carModel(kind);
    p = model ? modelProfile(kind, model) : fitProfile(kind, baseProfile(kind));
    profiles.set(key, p);
  }
  return p;
}

/**
 * An imported body as the seat frame and interior read it: its windows' side outline as the cabin, a body whose top
 * under the cabin is the beltline (less the bevel the procedural profile adds), its ground clearance, its wheels.
 */
function modelProfile(kind: VehicleKind, m: CarModel): Profile {
  const s = VEHICLE_SPECS[kind];
  const half = s.length / 2;
  const top = m.beltY - BEVEL;
  const body: Pt[] = [[-half, m.bottom], [half, m.bottom], [half, top], [-half, top]];
  const base = baseProfile(kind);
  return { body, cabin: m.cabin.map((p) => [p[0], p[1]] as Pt), cabinInset: Math.max(0, s.width / 2 - m.cabinHalf), wheelR: m.wheelR, rearR: m.rearR, wheelFront: AXLE, wheelRear: -AXLE, lightY: base.lightY, panes: [], ports: [], rearSeats: base.rearSeats, drop: 0 };
}

function fitProfile(kind: VehicleKind, p: Profile): Profile {
  const s = VEHICLE_SPECS[kind];
  const k = (s.length - 2 * BEVEL) / s.length;
  const zk = (q: Pt): Pt => [q[0] * k, q[1]];
  let cabin = p.cabin.map(zk);
  let body = p.body.map(zk);
  let drop = 0;
  if (p.cabinInset >= 0) {
    // A roof over the spec height brings the whole body down on its wheels (a little less ground clearance), so the
    // cabin keeps the headroom and floor pan its riders are seated by.
    // The low sports car keeps a little more of its height: lower still and a hard corner rolls a tyre into its wheel
    // arch, or a tall rider's shoulders under the waistline.
    drop = Math.max(0, Math.max(...cabin.map((q) => q[1])) + ROOF_STACK - s.height * (kind === 'sports' ? 1.028 : ROOF_FIT));
    cabin = cabin.map(([z, y]) => [z, y - drop]);
    body = body.map(([z, y]) => [z, y - drop]);
  }
  return { ...p, body, cabin, drop, lightY: p.lightY - drop / s.height, panes: p.panes.map((w) => ({ ...w, a: zk(w.a), b: zk(w.b) })), wheelFront: AXLE, wheelRear: -AXLE };
}

/**
 * The fire engine as drawn (the spec's profile reshaped, sim-neutral): a tall, square nose over a short bonnet instead
 * of a long low one, an upright windscreen, and the cab's waistline raised to the nose; the equipment body behind it
 * stays at the spec's height under the ladder (gear), and the crew still sits round the sim's seats.
 */
const FIRE_ENGINE: VehicleBodyProfile = {
  body: [[-0.5, 0.15], [0.5, 0.15], [0.5, 0.44], [0.48, 0.5], [0.3, 0.515], [0.2, 0.52], [-0.055, 0.52], [-0.07, 0.8], [-0.5, 0.8]],
  cabin: [[0.19, 0.52], [0.15, 0.86], [-0.04, 0.86], [-0.045, 0.52]],
  cabinInset: 0.1,
  wheelR: 0.5,
  wheelFront: 0.31,
  wheelRear: -0.31,
  lightY: 0.3,
  straightSides: true,
};

/** The drawn profile of a kind's near detail: its own (vehicleService.serviceProfile) where that reshapes the body. */
const detailProfiles = new Map<VehicleKind, Profile>();
function detailProfile(kind: VehicleKind): Profile {
  const over = serviceProfile(kind);
  if (!over) return profile(kind);
  let p = detailProfiles.get(kind);
  if (!p) {
    p = fitProfile(kind, baseProfile(kind, over));
    detailProfiles.set(kind, p);
  }
  return p;
}

function baseProfile(kind: VehicleKind, over?: VehicleBodyProfile): Profile {
  const s = VEHICLE_SPECS[kind];
  const L = s.length;
  const H = s.height;
  const hw = s.width / 2;
  const P = (pts: Array<[number, number]>): Pt[] => pts.map(([x, y]) => [x * L, y * H]);
  const base = { panes: [] as Pane[], ports: [] as Pt[][], rearSeats: false, drop: 0 };
  const data = over ?? (kind === 'firetruck' ? FIRE_ENGINE : s.bodyProfile);
  if (data) return { ...base, rearSeats: !!data.rearSeats, body: P(data.body.map(([x, y]) => [x, y])), cabin: P(data.cabin.map(([x, y]) => [x, y])), cabinInset: data.cabinInset, wheelR: data.wheelR, wheelFront: data.wheelFront, wheelRear: data.wheelRear, lightY: data.lightY, rearR: data.rearWheelR, bodyW: data.bodyWidth };
  switch (kind) {
    case 'compact':
      return { ...base, body: P([[-0.5, 0.22], [0.49, 0.22], [0.5, 0.4], [0.47, 0.56], [0.24, 0.62], [-0.46, 0.63], [-0.5, 0.5]]), cabin: P([[0.25, 0.61], [0.07, 0.98], [-0.39, 0.98], [-0.47, 0.62]]), cabinInset: 0.1, wheelR: 0.31, wheelFront: 0.33, wheelRear: -0.32, lightY: 0.45 };
    case 'sports':
      // A wedge: a low, pointed nose rising to the front wheels, a cab-forward glasshouse and a high ducktail.
      return { ...base, body: P([[-0.5, 0.2], [0.5, 0.2], [0.505, 0.28], [0.47, 0.4], [0.4, 0.52], [0.33, 0.57], [0.26, 0.5455], [-0.4, 0.545], [-0.47, 0.565], [-0.505, 0.56], [-0.505, 0.38]]), cabin: P([[0.24, 0.55], [0.07, 0.955], [-0.2, 0.955], [-0.4, 0.54]]), cabinInset: 0.14, wheelR: 0.32, wheelFront: 0.32, wheelRear: -0.31, lightY: 0.36 };
    case 'muscle':
      return { ...base, body: P([[-0.5, 0.22], [0.5, 0.22], [0.5, 0.5], [0.14, 0.62], [-0.3, 0.62], [-0.5, 0.56]]), cabin: P([[0.12, 0.61], [-0.02, 0.97], [-0.22, 0.97], [-0.34, 0.61]]), cabinInset: 0.12, wheelR: 0.36, wheelFront: 0.33, wheelRear: -0.31, lightY: 0.45 };
    case 'pickup': {
      // Cab plus an open bed: the body reaches the beltline only up to the cab's back wall, behind it the bed
      // floor's surface (the profile plus the bevel) lies at 0.42 of the height; side walls and a tailgate are boxes.
      const floor = 0.42 * H - BEVEL;
      const body = [...P([[-0.5, 0.22], [0.5, 0.22], [0.5, 0.45], [0.45, 0.55], [0.19, 0.58], [-0.16, 0.58]]), [-0.16 * L, floor] as Pt, [-0.5 * L, floor] as Pt];
      return { ...base, body, cabin: P([[0.18, 0.57], [0.07, 0.97], [-0.13, 0.97], [-0.15, 0.57]]), cabinInset: 0.08, wheelR: 0.42, wheelFront: 0.33, wheelRear: -0.3, lightY: 0.45 };
    }
    case 'van': {
      const body = P([[-0.5, 0.15], [0.5, 0.15], [0.5, 0.4], [0.43, 0.5], [0.3, 0.95], [-0.5, 0.97]]);
      const slopeA = body[3]!;
      const slopeB = body[4]!;
      const rearTop = body[5]!;
      const rearBottom = body[0]!;
      const x = hw - 0.14;
      return {
        ...base,
        body,
        // Side windows of the cab, clear of the windshield's pillar.
        cabin: P([[0.395, 0.53], [0.29, 0.9], [0.15, 0.9], [0.15, 0.53]]),
        cabinInset: -GLASS_LIFT,
        wheelR: 0.38,
        wheelFront: 0.33,
        wheelRear: -0.32,
        lightY: 0.3,
        panes: [
          { a: lerpPt(slopeA, slopeB, 0.07), b: lerpPt(slopeA, slopeB, 0.93), x0: -x, x1: x },
          // Two rear door windows.
          { a: lerpPt(rearTop, rearBottom, (0.97 - 0.86) / 0.82), b: lerpPt(rearTop, rearBottom, (0.97 - 0.56) / 0.82), x0: 0.06, x1: x },
          { a: lerpPt(rearTop, rearBottom, (0.97 - 0.86) / 0.82), b: lerpPt(rearTop, rearBottom, (0.97 - 0.56) / 0.82), x0: -x, x1: -0.06 },
        ],
      };
    }
    case 'swat': {
      const body = P([[-0.5, 0.16], [0.5, 0.16], [0.5, 0.42], [0.42, 0.52], [0.33, 0.95], [-0.5, 0.95]]);
      const slopeA = body[3]!;
      const slopeB = body[4]!;
      const rearTop = body[5]!;
      const rearBottom = body[0]!;
      const x = hw - 0.16;
      return {
        ...base,
        body,
        cabin: P([[0.39, 0.55], [0.325, 0.84], [0.22, 0.84], [0.22, 0.55]]),
        // Gun ports in the windowless back, for the crew in the rear seats (sim/pose.ts fires from them).
        ports: [P([[GUN_PORT.z1, GUN_PORT.y0], [GUN_PORT.z1, GUN_PORT.y1], [GUN_PORT.z0, GUN_PORT.y1], [GUN_PORT.z0, GUN_PORT.y0]])],
        cabinInset: -GLASS_LIFT,
        wheelR: 0.45,
        wheelFront: 0.33,
        wheelRear: -0.33,
        lightY: 0.32,
        panes: [
          { a: lerpPt(slopeA, slopeB, 0.1), b: lerpPt(slopeA, slopeB, 0.9), x0: -x, x1: x },
          // Small armoured rear windows.
          { a: lerpPt(rearTop, rearBottom, (0.95 - 0.82) / 0.79), b: lerpPt(rearTop, rearBottom, (0.95 - 0.62) / 0.79), x0: 0.16, x1: hw - 0.28 },
          { a: lerpPt(rearTop, rearBottom, (0.95 - 0.82) / 0.79), b: lerpPt(rearTop, rearBottom, (0.95 - 0.62) / 0.79), x0: -(hw - 0.28), x1: -0.16 },
        ],
      };
    }
    case 'streetcar':
    case 'streetcarmid':
    case 'streetcarrear':
    case 'bus': {
      // A city bus: an upright bumper, a tall windscreen raked back a little to the destination sign, and a roof
      // rounded down at both ends (the roof's bevelled top at the spec height).
      const roof = 1 - BEVEL / H;
      const body = P([[-0.5, 0.12], [0.5, 0.12], [0.5, 0.36], [0.488, 0.86], [0.482, 0.95], [0.468, roof], [-0.476, roof], [-0.493, 0.95], [-0.5, 0.86]]);
      const screen0 = body[2]!;
      const screen1 = body[3]!;
      const sign1 = body[4]!;
      const rt = body[8]!;
      const rb = body[0]!;
      return {
        ...base,
        body,
        cabin: P([[0.47, 0.42], [0.47, 0.86], [-0.47, 0.86], [-0.47, 0.42]]),
        cabinInset: -GLASS_LIFT,
        wheelR: 0.5,
        wheelFront: 0.36,
        wheelRear: -0.3,
        lightY: 0.22,
        panes: [
          { a: lerpPt(screen0, screen1, 0.12), b: lerpPt(screen0, screen1, 0.98), x0: -(hw - 0.12), x1: hw - 0.12 },
          // Destination sign above the windshield.
          { a: lerpPt(screen1, sign1, 0.15), b: lerpPt(screen1, sign1, 0.85), x0: -(hw - 0.3), x1: hw - 0.3 },
          { a: lerpPt(rt, rb, 0), b: lerpPt(rt, rb, (0.86 - 0.55) / 0.74), x0: -(hw - 0.3), x1: hw - 0.3 },
        ],
      };
    }
    case 'sedan':
    case 'taxi':
    case 'police':
    default:
      return { ...base, rearSeats: true, body: P([[-0.5, 0.22], [0.49, 0.22], [0.5, 0.38], [0.48, 0.56], [0.2, 0.64], [-0.32, 0.64], [-0.49, 0.58], [-0.5, 0.4]]), cabin: P([[0.21, 0.63], [0.03, 0.98], [-0.22, 0.98], [-0.36, 0.63]]), cabinInset: 0.1, wheelR: 0.34, wheelFront: 0.32, wheelRear: -0.3, lightY: 0.45 };
  }
}

/** Distance from p to the segment a -> b, and p's fraction along it. */
function segParam(p: Pt, a: Pt, b: Pt): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const k = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  return [Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k), k];
}

/** Inserts the points of every pane (on its segment) into the profile, so window edges are profile vertices. */
function withPaneVertices(body: Pt[], panes: readonly Pane[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < body.length; i++) {
    const a = body[i]!;
    const b = body[(i + 1) % body.length]!;
    out.push(a);
    const extra: Array<[number, Pt]> = [];
    for (const pane of panes) {
      for (const p of [pane.a, pane.b]) {
        const [d, k] = segParam(p, a, b);
        if (d < 1e-6 && k > 1e-6 && k < 1 - 1e-6 && !extra.some((e) => Math.abs(e[0] - k) < 1e-6)) extra.push([k, p]);
      }
    }
    extra.sort((p, q) => p[0] - q[0]);
    for (const [, p] of extra) out.push(p);
  }
  return out;
}

/**
 * Cuts a wheel arch for every wheel into the profile's bottom edge (its first segment, rear to front), so the inset
 * wheels show from the side. An arch is capped below the body's top where the body is too low to clear the tyre.
 * Returns the profile and the arch segments (shaded as dark wheel wells).
 */
function withArches(body: Pt[], prof: Profile, L: number): { pts: Pt[]; arches: Array<[Pt, Pt]> } {
  if (prof.bodyW !== undefined) return { pts: body, arches: [] };
  const r0 = body[0]!;
  const f0 = body[1]!;
  const yb = r0[1];
  const out: Pt[] = [r0];
  const arches: Array<[Pt, Pt]> = [];
  for (const zc of [prof.wheelRear * L, prof.wheelFront * L]) {
    const cy = prof.wheelR;
    const R = prof.wheelR + ARCH_GAP;
    if (Math.abs(yb - cy) >= R) continue;
    let cap = cy + R;
    for (let k = 0; k <= 20; k++) cap = Math.min(cap, topAt(body, zc - R + (2 * R * k) / 20) - 0.09);
    if (cap < yb + 0.08) continue;
    const delta = Math.asin((yb - cy) / R);
    const arc: Pt[] = [];
    const N = 12;
    for (let k = 0; k <= N; k++) {
      const phi = Math.PI - delta - ((Math.PI - 2 * delta) * k) / N;
      arc.push([zc + R * Math.cos(phi), Math.min(cy + R * Math.sin(phi), cap)]);
    }
    arc[0]![1] = yb;
    arc[N]![1] = yb;
    for (let k = 0; k < N; k++) arches.push([arc[k]!, arc[k + 1]!]);
    out.push(...arc);
  }
  out.push(f0, ...body.slice(2));
  return { pts: out, arches };
}

/** How much broader than the front tyres big rear wheels are (Profile.rearR), and a tyre's half breadth (m). */
const REAR_TYRE_BROAD = 1.4;
const TYRE_HALF = 0.13;

/** Radial width of the moulded lip round a wheel arch, and how far it stands proud of the flank (m). */
const ARCH_LIP = 0.055;
const ARCH_LIP_OUT = 0.025;
/** The working vehicles' lips are dark plastic trim (a shade of the paint's vertex colour); the cars' are painted. */
const TRIM_SHADE = 0.16;

/**
 * Moulded lips round the wheel arches on both flanks (merged into the body, so they dent with it): painted and flared
 * a little further on the sports and muscle cars, dark trim on the pickup, vans, trucks and bus.
 */
function addArchLips(b: GeoBuilder, arches: ReadonlyArray<readonly [Pt, Pt]>, kind: VehicleKind, half: number): void {
  const trim = kind === 'pickup' || kind === 'swat' || kind === 'van' || kind === 'bus' || kind === 'ambulance' || kind === 'firetruck';
  // (The body stays within 3 % of the spec width: VAL-CAR-002.)
  const out = kind === 'sports' || kind === 'muscle' ? 0.028 : ARCH_LIP_OUT;
  for (const [p, q] of arches) {
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? -(half + out) : half - 0.02;
      const x1 = side < 0 ? -(half - 0.02) : half + out;
      // Inward of the arch edge, over the panel round it (a counter-clockwise profile's outward is into the arch).
      b.bar(x0, x1, p, q, ARCH_LIP, -ARCH_LIP / 2, trim ? TRIM_SHADE : 1, 0.004);
    }
  }
}

/**
 * Dark interior inside a glass cabin, merged into the body, laid out by the seat frame (cabinLayout): a floor over the
 * painted body top, a steering wheel and a dashboard under the windshield, and low seat backs (and a rear bench) just
 * behind where riders' backs are, below their heads.
 */
function addInterior(b: GeoBuilder, prof: Profile, kind: VehicleKind, c: CabinLayout): void {
  const s = VEHICLE_SPECS[kind];
  const hw = s.width / 2;
  const cabinHalf = hw - prof.cabinInset;
  const c0 = Math.min(...prof.cabin.map((p) => p[0]));
  const c1 = Math.max(...prof.cabin.map((p) => p[0]));
  let lo = Infinity;
  for (let k = 0; k <= 24; k++) lo = Math.min(lo, topAt(prof.body, c0 + ((c1 - c0) * k) / 24) + BEVEL);
  const floor = c.floor;
  const fl = spanAt(prof.cabin, floor + 0.01);
  if (!fl) return;
  b.box(-(cabinHalf - 0.03), lo - 0.03, fl[0] + 0.03, cabinHalf - 0.03, floor, fl[1] - 0.03, DARK);
  const w = c.wheel;
  const ring = new THREE.TorusGeometry(w.radius, 0.022, 4, 12);
  b.geometry(ring, new THREE.Matrix4().makeTranslation(w.x, w.y, w.z).multiply(new THREE.Matrix4().makeRotationX(w.tilt)), DARK);
  ring.dispose();
  // The dash ahead of the wheel, low enough to leave the hands on the rim in view.
  const dashTop = floor + 0.05;
  const dash = spanAt(prof.cabin, dashTop);
  if (dash && dash[1] - 0.03 > w.z + 0.12) b.box(-(cabinHalf - 0.05), floor - 0.02, w.z + 0.06, cabinHalf - 0.05, dashTop, dash[1] - 0.03, DARK);
  // Seat backs: slabs reclined like the rider, their front face just behind the back of a rider of average size.
  const ref: RiderSeat = { y: 0, z: 0, recline: 0 };
  const back = (rear: boolean, x0: number, x1: number): void => {
    riderSeat(c, rear, 1, false, ref);
    const r = ref.recline;
    const depth = 0.125 * 1.08;
    const y0 = floor - 0.04;
    const t0 = (y0 - ref.y + depth * Math.sin(r)) / Math.cos(r);
    const zBack = ref.z - t0 * Math.sin(r) - depth * Math.cos(r) - 0.015 / Math.cos(r);
    const zc = zBack - 0.05;
    const h = (floor + SEAT_BACK_TOP - y0) / Math.cos(r);
    if (zc - 0.06 > fl[0] && zBack < fl[1]) b.box(x0, y0, zc - 0.05, x1, y0 + h, zc + 0.05, DARK, -r);
  };
  back(false, hw * 0.45 - 0.24, hw * 0.45 + 0.24);
  back(false, -hw * 0.45 - 0.24, -hw * 0.45 + 0.24);
  if (c.rearZ !== null) back(true, -(cabinHalf - 0.12), cabinHalf - 0.12);
}

/** Atlas cells of the interior's finishes (vehicleTextures): seat cloth, the dashboard's dark plastic, rubber. */
const CLOTH_UV = [0.078, 0.422] as const;
const DASH_UV = [0.422, 0.422] as const;
const RUBBER_UV = [0.25, 0.25] as const;
/** The headrests' height over the seat backs' tops and their depth (m): low, so the back of a rider's head shows over them. */
const HEADREST_H = 0.13;

/**
 * High's interior inside a glass cabin, laid out by the seat frame (cabinLayout) and drawn in the fittings' draw in the
 * fittings atlas's cloth, dark plastic and rubber: a floor; front seats (a reclined back and a headrest) and a rear
 * bench with two headrests; a dashboard with a cowl over the driver's instruments; a steering wheel on its column; door
 * cards with armrests; a centre console; and on a procedural body a rear shelf. Its vertices carry the fittings' `lamp`
 * attribute (0). About 450 triangles a kind, shared by every car of it.
 */
function cabinInterior(prof: Profile, kind: VehicleKind, c: CabinLayout, shelf: boolean, wheelOnly = false): THREE.BufferGeometry {
  const s = VEHICLE_SPECS[kind];
  const hw = s.width / 2;
  const cabinHalf = hw - prof.cabinInset;
  const pieces: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4, cell: readonly [number, number]): void => {
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    flat.applyMatrix4(m);
    for (const name of Object.keys(flat.attributes)) if (name !== 'position') flat.deleteAttribute(name);
    flat.computeVertexNormals();
    const n = flat.getAttribute('position').count;
    flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2).map((_, k) => (k % 2 ? cell[1] : cell[0])), 2));
    flat.setAttribute('lamp', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));
    pieces.push(flat);
  };
  const M = (): THREE.Matrix4 => new THREE.Matrix4();
  /** A box from (x0, y0, z0) to (x1, y1, z1), tilted about x through its bottom middle; its top drawn in by `taper`. */
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, cell: readonly [number, number], tilt = 0, taper = 0): void => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate(0, (y1 - y0) / 2, 0);
    if (taper) {
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (p.getY(i) > (y1 - y0) / 2) p.setX(i, p.getX(i) * (1 - taper));
    }
    add(g, M().makeTranslation((x0 + x1) / 2, y0, (z0 + z1) / 2).multiply(M().makeRotationX(tilt)), cell);
  };
  const c0 = Math.min(...prof.cabin.map((p) => p[0]));
  const c1 = Math.max(...prof.cabin.map((p) => p[0]));
  let lo = Infinity;
  for (let k = 0; k <= 24; k++) lo = Math.min(lo, topAt(prof.body, c0 + ((c1 - c0) * k) / 24) + BEVEL);
  const floor = c.floor;
  const fl = spanAt(prof.cabin, floor + 0.01);
  if (!fl) return new THREE.BufferGeometry();
  // A floor 25 cm under the waistline (over the floor pan, where the riders' thighs rest), under the door cards and seat
  // backs: what a look down through a side window meets.
  const deck = Math.max(floor - 0.25, c.seatLow - THIGH_LOW + 0.03);
  if (!wheelOnly) box(-(cabinHalf - 0.03), deck - 0.02, fl[0] + 0.03, cabinHalf - 0.03, deck, fl[1] - 0.03, DASH_UV);
  const w = c.wheel;
  // The dashboard ahead of the wheel (low, so the hands on the rim stay in view), and a cowl over the instruments.
  const dashTop = floor + 0.05;
  const dash = spanAt(prof.cabin, dashTop);
  const dashFront = dash ? dash[1] - 0.03 : w.z + 0.15;
  if (!wheelOnly && dashFront > w.z + 0.12) {
    box(-(cabinHalf - 0.05), deck, w.z + 0.06, cabinHalf - 0.05, dashTop, dashFront, DASH_UV);
    const cowl = spanAt(prof.cabin, dashTop + 0.06);
    if (cowl && cowl[1] - 0.04 > w.z + 0.14) box(w.x - 0.17, dashTop - 0.01, w.z + 0.09, w.x + 0.17, dashTop + 0.055, Math.min(cowl[1] - 0.04, w.z + 0.26), DASH_UV, 0, 0.15);
  }
  // The steering wheel: rim, hub and the column down into the dash.
  const tilt = M().makeTranslation(w.x, w.y, w.z).multiply(M().makeRotationX(w.tilt));
  add(new THREE.TorusGeometry(w.radius, 0.02, 4, 14), tilt, RUBBER_UV);
  add(new THREE.CylinderGeometry(0.055, 0.06, 0.04, 8).rotateX(Math.PI / 2), tilt.clone().multiply(M().makeTranslation(0, 0, 0.02)), RUBBER_UV);
  const colLen = 0.3;
  add(new THREE.CylinderGeometry(0.025, 0.032, colLen, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, colLen / 2 + 0.03), tilt, DASH_UV);
  if (wheelOnly) {
    const only = mergeGeometries(pieces)!;
    for (const piece of pieces) piece.dispose();
    return only;
  }
  // Seats: backs reclined like the rider, their front face just behind the back of a
  // rider of average size (as the plain interior's), and headrests above them.
  const ref: RiderSeat = { y: 0, z: 0, recline: 0 };
  const seat = (rear: boolean, x0: number, x1: number, rests: readonly number[]): void => {
    riderSeat(c, rear, 1, false, ref);
    const r = ref.recline;
    const depth = 0.125 * 1.08;
    const y0 = deck;
    const t0 = (y0 - ref.y + depth * Math.sin(r)) / Math.cos(r);
    const zBack = ref.z - t0 * Math.sin(r) - depth * Math.cos(r) - 0.015 / Math.cos(r);
    const zc = zBack - 0.05;
    const h = (floor + SEAT_BACK_TOP - y0) / Math.cos(r);
    if (!(zc - 0.06 > fl[0] && zBack < fl[1])) return;
    box(x0, y0, zc - 0.05, x1, y0 + h, zc + 0.05, CLOTH_UV, -r, 0.08);
    // Headrests: the back's line carried on up past its top, a little further back (a tall rider leans back further).
    for (const x of rests) {
      const top = y0 + h * Math.cos(r);
      const z = zc - h * Math.sin(r) - 0.03;
      box(x - 0.12, top + 0.03, z - 0.04, x + 0.12, top + 0.03 + HEADREST_H, z + 0.04, CLOTH_UV, -r, 0.12);
    }
  };
  const side = hw * 0.45;
  seat(false, side - 0.24, side + 0.24, [side]);
  seat(false, -side - 0.24, -side + 0.24, [-side]);
  if (c.rearZ !== null) seat(true, -(cabinHalf - 0.12), cabinHalf - 0.12, [side, -side]);
  // The centre console between the front seats.
  box(-0.09, deck, c.frontZ - 0.25, 0.09, Math.max(deck + 0.05, floor - 0.07), Math.min(w.z + 0.05, fl[1] - 0.05), DASH_UV);
  // Door cards inside each door under the window, with an armrest along them.
  for (const sd of [-1, 1]) {
    const x0 = sd * (cabinHalf - 0.06);
    const x1 = sd * (cabinHalf - 0.02);
    box(Math.min(x0, x1), deck, fl[0] + 0.05, Math.max(x0, x1), floor - 0.01, fl[1] - 0.05, CLOTH_UV);
    const a0 = sd * (cabinHalf - 0.12);
    box(Math.min(a0, x0), floor - 0.13, fl[0] + 0.15, Math.max(a0, x0), floor - 0.09, fl[1] - 0.15, DASH_UV);
  }
  // A shelf behind the rear seats under the rear window (an imported body has its own parcel shelf).
  if (shelf && c.rearZ !== null) {
    const [, , , rb] = prof.cabin as [Pt, Pt, Pt, Pt];
    riderSeat(c, true, 1, false, ref);
    const z0 = rb[0] + 0.04;
    const z1 = ref.z - 0.25;
    if (z1 - z0 > 0.1) box(-(cabinHalf - 0.06), floor - 0.03, z0, cabinHalf - 0.06, floor + 0.01, z1, DASH_UV);
  }
  const g = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  return g;
}

/**
 * Painted roof and window pillars over a glass cabin (merged into the body), so the see-through glass reads as windows
 * in a car body; a burnt-out wreck, whose glass is gone, keeps them as an empty frame. The cabin profile runs
 * front-bottom, front-top, rear-top, rear-bottom.
 */
function addRoof(b: GeoBuilder, prof: Profile, kind: VehicleKind, c: CabinLayout, coarse = false): void {
  const s = VEHICLE_SPECS[kind];
  const cabinHalf = s.width / 2 - prof.cabinInset;
  const [fb, ft, rt, rb] = prof.cabin as [Pt, Pt, Pt, Pt];
  const glassBevel = CABIN_GLASS_BEVEL;
  const top = Math.max(ft[1], rt[1]) + glassBevel;
  // The roof panel is subdivided like the body, so a roof dent bends it; behind it a glass roof may carry on (see
  // computeLayout), framed by rails from the panel to the C pillars.
  const z0 = c.roof.z0;
  const roof: Pt[] = [[z0, top - 0.015], [ft[0] + 0.03, top - 0.015], [ft[0] + 0.03, top + 0.035], [z0, top + 0.035]];
  addPrism(b, roof, { width: 2 * (cabinHalf + 0.012), bevel: 0.012, steps: coarse ? 1 : 6, maxEdge: coarse ? 2 : 0.2, steiner: 0 });
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? -(cabinHalf + 0.012) : cabinHalf - 0.06;
    const x1 = side < 0 ? -(cabinHalf - 0.06) : cabinHalf + 0.012;
    // A pillars along the windshield, C pillars along the rear window.
    b.bar(x0, x1, fb, ft, 0.07, glassBevel * 0.5, 1, 0.03);
    b.bar(x0, x1, rt, rb, 0.07, glassBevel * 0.5, 1, 0.03);
    // Rails over the glass roof's sides (profile order, so the bar sits outward, on top of the glass).
    if (z0 > rt[0] - 0.02) b.bar(x0, x1, [z0 + 0.02, rt[1]], rt, 0.07, glassBevel * 0.5, 1, 0.03);
    if (prof.rearSeats) {
      // B pillar between the front and rear side windows.
      const z = -0.42;
      b.box(side < 0 ? -(cabinHalf + 0.012) : cabinHalf - 0.04, topAt(prof.body, z) - 0.02, z - 0.045, side < 0 ? -(cabinHalf - 0.04) : cabinHalf + 0.012, top, z + 0.045, 1);
    }
  }
}

/** How much darker than the paint the van's roof ribs are drawn, so their relief reads from above. */
const RIB_SHADE = 0.84;

/** Stiffening ribs across the van's roof, which the chase camera looks down on (merged into the body, so they dent with it). */
function addVanRibs(b: GeoBuilder, prof: Profile, L: number, hw: number): void {
  const roofFront = prof.body[4]![0] - 0.25;
  for (let z = -L / 2 + 0.3; z <= roofFront; z += 0.42) {
    const top = topAt(prof.body, z) + BEVEL;
    // Split along their length like the body's panels (GeoBuilder.box is one cell), so a crushed roof bends them too.
    const rib = new THREE.BoxGeometry(2 * (hw - 0.14), 0.035, 0.07, Math.ceil((2 * (hw - 0.14)) / 0.2), 1, 1);
    b.geometry(rib, new THREE.Matrix4().makeTranslation(0, top + 0.0075, z), RIB_SHADE);
    rib.dispose();
  }
}

interface KindAssets {
  body: THREE.BufferGeometry;
  cabin: THREE.BufferGeometry;
  exterior: THREE.BufferGeometry;
  wheel: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  /** The rear wheels' tyre and rim: the front ones' but on a kind with bigger rear wheels (Profile.rearR). */
  rearWheel: THREE.BufferGeometry;
  rearRim: THREE.BufferGeometry;
  /** Width, height and depth of the head and tail lamp lenses, and of the reverse lamp's. */
  lamp: LensSize;
  reverse: LensSize;
  prof: Profile;
  /** The plan-view rounding of the nose and tail its body, glass, fittings and lamps share. */
  round: EndRounding;
  /** What the far version draws from the part batches (the same as the near version's, or an imported body unrefined). */
  farBody: THREE.BufferGeometry;
  farCabin: THREE.BufferGeometry;
  farExterior: THREE.BufferGeometry;
  /** An authored car's light wheel, drawn past WHEEL_RANGE. */
  farWheel?: { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry } | null;
  /** The imported body this kind is drawn with, or null (procedural). */
  model: CarModel | null;
}

type LensSize = readonly [number, number, number];

/** Depth of the lenses on an imported body's lamps, and how far their faces stand off the model's lamp faces (m). */
const MODEL_LENS_DEPTH = 0.02;
const MODEL_LENS_PROUD = 0.004;

/** The one lamp lens shape every vehicle shares, scaled per lamp (its instances are drawn in one batch). */
export const LAMP_LENS = lensGeometry();

/** Where a lamp lens of a car stands: its LAMP_ID, the side it is on (+1 left, -1 right, 0 middle) and its transform. */
interface LampPlace {
  readonly id: number;
  readonly role: 'head' | 'tail' | 'reverse';
  readonly side: number;
  readonly position: THREE.Vector3;
  readonly quaternion: THREE.Quaternion;
  readonly scale: THREE.Vector3;
}

/** The clear reversing segment of the tail lamp `t` (vehicleLamps: the inner 43 % of its lower third). */
function reverseOf(t: ModelLamp): ModelLamp {
  const up = new THREE.Vector3().crossVectors(t.normal, t.across);
  const inboard = -Math.sign(t.at.x * t.across.x || 1);
  return { ...t, at: t.at.clone().addScaledVector(t.across, inboard * 0.285 * t.size[0]).addScaledVector(up, -0.34 * t.size[1]), size: [0.43 * t.size[0], 0.32 * t.size[1]] };
}

/**
 * The places of a kind's lamp lenses: on a procedural body, on its nose and tail (turned square to the rounded end where
 * they sit); on an imported body, on its own lamps, square to each lamp's face and mostly sunk into it (its face stands
 * MODEL_LENS_PROUD off the model's), with the reverse lamps in its tail lamps.
 */
function lampPlaces(kind: VehicleKind, prof: Profile, round: EndRounding, lamp: LensSize, reverse: LensSize, model: CarModel | null): LampPlace[] {
  const s = VEHICLE_SPECS[kind];
  const out: LampPlace[] = [];
  const ly = prof.lightY * s.height;
  // Lenses stand just proud of the body's end faces (at +-length / 2), facing out of each end.
  const front = s.length / 2 + 0.005;
  const onEnd = (id: number, role: LampPlace['role'], side: number, x: number, y: number, rear: boolean, size: LensSize): void => {
    const yaw = rear ? Math.PI - round.yaw(x, false) : round.yaw(x, true);
    out.push({ id, role, side, position: round.apply(new THREE.Vector3(x, y, rear ? -front : front)), quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), scale: new THREE.Vector3(...size) });
  };
  const onLamp = (id: number, role: LampPlace['role'], side: number, l: ModelLamp): void => {
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(l.across, new THREE.Vector3().crossVectors(l.normal, l.across), l.normal));
    out.push({ id, role, side, position: l.at.clone().addScaledVector(l.normal, MODEL_LENS_PROUD - MODEL_LENS_DEPTH / 2), quaternion: q, scale: new THREE.Vector3(l.size[0], l.size[1], MODEL_LENS_DEPTH) });
  };
  for (const side of [-1, 1]) {
    const head = side > 0 ? LAMP_ID.headLeft : LAMP_ID.headRight;
    const tail = side > 0 ? LAMP_ID.tailLeft : LAMP_ID.tailRight;
    if (model) {
      // (The model's lamps are listed left (+x) first.)
      onLamp(head, 'head', side, model.head[side > 0 ? 0 : Math.min(1, model.head.length - 1)]!);
      onLamp(tail, 'tail', side, model.tail[side > 0 ? 0 : Math.min(1, model.tail.length - 1)]!);
    } else {
      // (On the body's ends: a tractor's are its narrow hood and cab.)
      const bodyHalf = (prof.bodyW ?? s.width) / 2;
      onEnd(head, 'head', side, side * (bodyHalf - 0.32), ly, false, lamp);
      const tl = tailLamp(kind, bodyHalf, ly);
      onEnd(tail, 'tail', side, side * tl.x, tl.y, true, [tl.w, tl.h, lamp[2]]);
    }
  }
  // (An imported body's are the clear segments of its tail lamps: inboard and low, as the lenses are drawn.)
  if (model) for (const t of model.tail) onLamp(LAMP_ID.reverse, 'reverse', 0, reverseOf(t));
  else onEnd(LAMP_ID.reverse, 'reverse', 0, 0, ly - 0.05, true, reverse);
  // (A streetcar's sections have lamps at its two ends alone: the others' lie under the road in their models. It never reverses.)
  if (inStreetcar({ kind })) return out.filter((p) => p.position.y > 0 && p.role !== 'reverse');
  return out;
}

/**
 * Lenses of the shared lens shape at `places`, as faces of a car's fittings: each vertex with its lamp's id and where
 * it lies across the lens (from its inner edge to its outer one) and up it.
 */
function lensPieces(places: readonly LampPlace[]): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const axis = new THREE.Vector3();
  for (const p of places) {
    const g = LAMP_LENS.clone();
    const local = g.getAttribute('position');
    // Outer: towards the lamp's side of the car.
    axis.set(1, 0, 0).applyQuaternion(p.quaternion);
    const outer = (Math.sign(axis.x) || 1) * (p.side || 1);
    const lamp = new Float32Array(local.count * 4);
    for (let i = 0; i < local.count; i++) lamp.set([p.id, 0.5 + local.getX(i) * outer, 0.5 + local.getY(i), p.scale.x / p.scale.y], i * 4);
    g.setAttribute('lamp', new THREE.BufferAttribute(lamp, 4));
    const [cu, cv] = LENS_UV[p.id]!;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(local.count * 2).map((_, k) => (k % 2 ? cv : cu)), 2));
    g.applyMatrix4(m.compose(p.position, p.quaternion, p.scale));
    out.push(g);
  }
  return out;
}

// These merged surfaces have flat xyz arrays, no morph targets. Reuse the box centre for
// the tight sphere instead of traversing every vertex a second time to find it.
function carBounds(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position').array;
  const box = new THREE.Box3();
  const { min, max } = box;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!;
    min.x = Math.min(min.x, x);
    min.y = Math.min(min.y, y);
    min.z = Math.min(min.z, z);
    max.x = Math.max(max.x, x);
    max.y = Math.max(max.y, y);
    max.z = Math.max(max.z, z);
  }
  const sphere = new THREE.Sphere();
  const c = box.getCenter(sphere.center);
  let r2 = 0;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]! - c.x, y = p[i + 1]! - c.y, z = p[i + 2]! - c.z;
    r2 = Math.max(r2, x * x + y * y + z * z);
  }
  sphere.radius = Math.sqrt(r2);
  g.boundingBox = box;
  g.boundingSphere = sphere;
}

/**
 * A car's near fittings with its lenses merged in (one draw): every vertex gets the `lamp` attribute (0 off the lenses).
 */
function withLenses(base: THREE.BufferGeometry, lenses: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const src = base.index ? base.toNonIndexed() : base;
  const plain = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) plain.setAttribute(name, src.getAttribute(name));
  const n = src.getAttribute('position').count;
  plain.setAttribute('lamp', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  const pieces = [plain, ...lenses.map((l) => {
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv', 'lamp'] as const) g.setAttribute(name, l.getAttribute(name));
    return g;
  })];
  const out = mergeGeometries(pieces)!;
  if (base.userData.pipes) out.userData.pipes = base.userData.pipes;
  carBounds(out);
  return out;
}

/** The side repeaters' lamp ids and the signal side each flashes with (-1 the car's left, +x). */
const REPEATER_SIDES = [[LAMP_ID.sideLeft, -1], [LAMP_ID.sideRight, 1]] as const;
/** A side repeater's size (m): long, low and thin, on each front wing behind the wheel arch. */
const REPEATER = [0.075, 0.03, 0.01] as const;

/**
 * The side repeaters' lenses (LAMP_ID sideLeft and sideRight): an amber lozenge on each front wing behind its wheel
 * arch, on the body's surface there (found by a ray at `body`), facing out.
 */
function repeaterPieces(kind: VehicleKind, body: THREE.BufferGeometry, wheelR: number): THREE.BufferGeometry[] {
  const s = VEHICLE_SPECS[kind];
  const z = AXLE * s.length - wheelR - 0.16;
  const y = 2 * wheelR + 0.1;
  const mesh = new THREE.Mesh(body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const out: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const hit = new THREE.Raycaster(new THREE.Vector3(side * (s.width / 2 + 1), y, z), new THREE.Vector3(-side, 0, 0)).intersectObject(mesh, false)[0];
    if (!hit || hit.point.x * side < s.width / 2 - 0.25) continue;
    const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1);
    g.rotateZ(Math.PI / 2);
    const flat = g.toNonIndexed();
    g.dispose();
    flat.deleteAttribute('uv');
    flat.deleteAttribute('normal');
    flat.scale(REPEATER[2], REPEATER[1], REPEATER[0]);
    flat.translate(hit.point.x + side * (REPEATER[2] / 2 + 0.002), y, z);
    flat.computeVertexNormals();
    const p = flat.getAttribute('position');
    const id = side > 0 ? LAMP_ID.sideLeft : LAMP_ID.sideRight;
    const lamp = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) lamp.set([id, 0.5 + (p.getZ(i) - z) / REPEATER[0], 0.5 + (p.getY(i) - y) / REPEATER[1], REPEATER[0] / REPEATER[1]], i * 4);
    flat.setAttribute('lamp', new THREE.BufferAttribute(lamp, 4));
    const [cu, cv] = LENS_UV[id]!;
    flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.count * 2).map((_, k) => (k % 2 ? cv : cu)), 2));
    out.push(flat);
  }
  (mesh.material as THREE.Material).dispose();
  return out;
}

/**
 * High's near fittings: the plain ones with the lenses, the side repeaters (on the common cars) and the interior, which
 * goes last: a camera inside the body (pressed against a wall) draws them without it (hideLiningInside, `linerStart`).
 */
function richFittings(base: THREE.BufferGeometry, lenses: readonly THREE.BufferGeometry[], kind: VehicleKind, body: THREE.BufferGeometry, interior: THREE.BufferGeometry | null): THREE.BufferGeometry {
  const extra = REPEATERS.has(kind) && !carModel(kind) ? repeaterPieces(kind, body, profile(kind).wheelR) : [];
  const inside = interior && interior.getAttribute('position') ? [interior] : [];
  const g = withLenses(base, [...lenses, ...extra, ...inside]);
  if (inside.length) g.userData.linerStart = g.getAttribute('position').count - inside[0]!.getAttribute('position').count;
  return g;
}

/** `glassTop` off the windscreen: no band. */
const NO_BAND = 1000;

/**
 * A glass geometry with the windscreen's shade band (High's glass material darkens it): `glassTop`, the windscreen's top
 * edge, on its triangles (those facing forward, not sideways, in the front half), and far above everything else.
 */
function withShadeBand(glass: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(glass.attributes)) g.setAttribute(name, a);
  g.setIndex(glass.index);
  const p = glass.getAttribute('position');
  const top = new Float32Array(p.count).fill(NO_BAND);
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const a = new THREE.Vector3();
  const screen: number[] = [];
  let y = -Infinity;
  // (The glass is non-indexed: three corners a triangle.)
  for (let t = 0; !glass.index && t + 2 < p.count; t += 3) {
    a.fromBufferAttribute(p, t);
    const n = ab.fromBufferAttribute(p, t + 1).sub(a).cross(ac.fromBufferAttribute(p, t + 2).sub(a));
    if (n.lengthSq() < 1e-14) continue;
    n.normalize();
    // (All the forward-facing glass of the front half: the sports car's raked screen faces as little as 0.3 forward at its
    // top, and a stricter cut left the band's top halfway up it.)
    if (n.z > 0.1 && Math.abs(n.x) < 0.5 && a.z > 0) {
      screen.push(t);
      for (let k = 0; k < 3; k++) y = Math.max(y, p.getY(t + k));
    }
  }
  for (const t of screen) top.fill(y, t, t + 3);
  g.setAttribute('glassTop', new THREE.BufferAttribute(top, 1));
  g.boundingBox = glass.boundingBox?.clone() ?? null;
  g.boundingSphere = glass.boundingSphere?.clone() ?? null;
  return g;
}

const assets = new Map<string, KindAssets>();

/** Drivetrains share the authored paint, glass, lights and interior. Only
 * the replaceable fittings and wheel faces need electric variants. */
const electrics = new WeakMap<KindAssets, KindAssets>();
function electricAssets(kind: VehicleKind, base: KindAssets): KindAssets {
  const found = electrics.get(base);
  if (found) return found;
  const radius = base.model?.wheelR ?? base.prof.wheelR;
  const rim = electricRim(base.rim, kind, radius, base.model ? 'near' : 'fallback');
  const light = base.farWheel;
  const result: KindAssets = {
    ...base, rim, rearRim: rim,
    farWheel: light && { tyre: light.tyre, rim: electricRim(light.rim, kind, radius, 'far') },
    exterior: withoutExhaust(base.exterior, kind, !!base.model),
  };
  electrics.set(base, result);
  return result;
}

/** The common cars, which High gives side repeaters. */
const REPEATERS: ReadonlySet<VehicleKind> = new Set(['sedan', 'taxi', 'police', 'compact', 'muscle', 'sports', 'pickup', 'van']);

/** Rims, shared by all of a kind's versions (one batch draw for every wheel of the kind). */
const rims = new Map<string, THREE.BufferGeometry>();
function rimFor(kind: VehicleKind, radius: number, offset = 0): THREE.BufferGeometry {
  const key = `${kind}:${radius}:${offset}`;
  let g = rims.get(key);
  if (!g) {
    g = rimGeometry(radius, kind).translate(offset, 0, 0);
    rims.set(key, g);
  }
  return g;
}

/**
 * A kind's drawn parts. `coarse`: the software tier's far version. `high`: High's near detail, which is one of two
 * things. A car gets its interior in the fittings, side repeaters and the glass's shade band. A working vehicle
 * (vehicleService.hasDetail) gets its own fittings, painted parts and glass over the base ones, and shares the base's
 * tyres, rims and far versions, so its far version draws exactly the base.
 */
function kindAssets(kind: VehicleKind, coarse = false, high = false, close = false): KindAssets {
  high &&= !coarse;
  close &&= !coarse && carModel(kind) !== null;
  const key = `${shapeKey(kind)}:${coarse}:${high}:${close}`;
  let a = assets.get(key);
  if (a) return a;
  const model = carModel(kind);
  const detailed = high && !model && hasDetail(kind);
  const rich = high && !detailed;
  if (model) {
    if (rich) {
      // Authored cars have the same body, fittings and panel cuts on every tier. High only tints the top of the glass.
      const plain = kindAssets(kind, false, false, close);
      a = { ...plain, cabin: withShadeBand(plain.cabin) };
    } else a = modelAssets(kind, model, coarse, close);
    assets.set(key, a);
    return a;
  }
  const base = detailed ? kindAssets(kind) : null;
  const s = VEHICLE_SPECS[kind];
  const prof = detailed ? detailProfile(kind) : profile(kind);
  const hw = s.width / 2;
  const { pts, arches } = withArches(withPaneVertices(prof.body, prof.panes), prof, s.length);
  const onArch = (p: Pt, q: Pt): boolean => {
    const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    return arches.some(([a0, a1]) => segParam(m, a0, a1)[0] < 1e-6);
  };
  const inPane = (p: Pt, q: Pt, x: number): boolean => {
    const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    return prof.panes.some((w) => {
      const [d, k] = segParam(m, w.a, w.b);
      return d < 1e-6 && k > 0 && k < 1 && x > w.x0 && x < w.x1;
    });
  };
  const box = prof.cabinInset < 0;
  // Vertex spacing that dents can bend; coarser on the big vehicles.
  const spacing = coarse ? 2 : s.length > 8 ? 0.45 : s.length > 5 ? 0.3 : 0.2;
  const bb = new GeoBuilder();
  addPrism(bb, pts, {
    width: prof.bodyW ?? s.width,
    bevel: BEVEL,
    bevelSegments: coarse ? 2 : 5,
    steps: coarse ? 1 : 4,
    maxEdge: spacing,
    steiner: coarse ? 0 : spacing,
    // (And the middle: the rounded nose and tail keep their centre at the spec length.)
    extraX: [0, ...prof.panes.flatMap((w) => [w.x0, w.x1])],
    // Side windows of box-shaped vehicles: dark backing behind the glass, cut into the flanks.
    holes: box ? [prof.cabin, ...prof.ports] : [],
    holeShade: DARK,
    // The bus's detailed windows are open on a saloon (its seats and rails are in the fittings).
    holeDepth: detailed && kind === 'bus' ? BUS_SALOON : 0,
    sideShade: (p, q, x) => (onArch(p, q) || inPane(p, q, x) ? DARK : 1),
  });
  if (kind === 'pickup') {
    // Bed walls and tailgate, standing on the bed floor's edge up to just under the cab's beltline.
    const floorTop = 0.42 * s.height;
    const top = 0.58 * s.height + 0.05;
    // (The fitted profile ends a bevel inside the spec length; see fitProfile.)
    const tail = -s.length / 2;
    const cabBack = -0.16 * (s.length - 2 * BEVEL) - BEVEL;
    const floorEdge = floorTop - BEVEL;
    bb.box(hw - 0.09, floorEdge, tail, hw + 0.002, top, cabBack, 1);
    bb.box(-hw - 0.002, floorEdge, tail, -hw + 0.09, top, cabBack, 1);
    bb.box(-hw + 0.09, floorTop, tail, hw - 0.09, top, tail + 0.08, 1);
    // Wheel-well humps: the rear tyres reach above the bed floor, and come up further into them as the body leans.
    const wz = prof.wheelRear * s.length;
    const hump = prof.wheelR * 2 + leanRoom(kind) + 0.02;
    const reach = prof.wheelR + 0.1;
    bb.box(hw - 0.38, floorTop - 0.02, wz - reach, hw - 0.09, hump, wz + reach, 1);
    bb.box(-hw + 0.09, floorTop - 0.02, wz - reach, -hw + 0.38, hump, wz + reach, 1);
  }
  if (kind === 'sports') {
    // A painted rear wing on two stands over the tail.
    const zc = -0.43 * s.length;
    const deck = topAt(prof.body, zc) + BEVEL;
    for (const side of [-1, 1]) bb.box(side * 0.55 - 0.035, deck - 0.03, zc - 0.06, side * 0.55 + 0.035, deck + 0.13, zc + 0.06, 1);
    bb.box(-0.84, deck + 0.13, zc - 0.17, 0.84, deck + 0.16, zc + 0.15, 1, -0.06);
    for (const side of [-1, 1]) bb.box(side * 0.84 - 0.02, deck + 0.06, zc - 0.2, side * 0.84 + 0.02, deck + 0.2, zc + 0.17, 1);
  }
  if (kind === 'van') addVanRibs(bb, prof, s.length, hw);
  // (The tractor's detailed mudguards are curved: vehicleService.serviceBody.)
  if (prof.bodyW !== undefined && !detailed) {
    // Mudguards over the big rear wheels, out from the body to the spec width: a plate over the tyre's top and one
    // down either end of it.
    const wz = prof.wheelRear * s.length;
    const r = wheelRadius(prof, false);
    const top = 2 * r + leanRoom(kind) + 0.05;
    const z0 = Math.max(-s.length / 2, wz - r - 0.08);
    const z1 = wz + r + 0.08;
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? -hw : prof.bodyW / 2 - 0.02;
      const x1 = side < 0 ? -prof.bodyW / 2 + 0.02 : hw;
      bb.box(x0, top, z0, x1, top + 0.06, z1, 1);
      bb.box(x0, r + 0.1, z0, x1, top, z0 + 0.06, 1);
      bb.box(x0, r + 0.25, z1 - 0.06, x1, top, z1, 1);
    }
  }
  if (!coarse) addArchLips(bb, arches, kind, s.width / 2);
  const layout = cabinLayout(kind);
  if (layout) {
    // A longer detailed cab (the fire engine's crew cab) is roofed back to its own rear window; the riders sit in the
    // base layout, under the same roof.
    const roofed = detailed && prof.cabin[2]![0] < layout.roof.z0 + 0.03 ? { ...layout, roof: { ...layout.roof, z0: prof.cabin[2]![0] - 0.03 } } : layout;
    if (!coarse && !rich) addInterior(bb, prof, kind, roofed);
    addRoof(bb, prof, kind, roofed, coarse);
  }
  if (detailed) serviceBody(bb, kind, { ...prof, leanRoom: leanRoom(kind), rearR: wheelRadius(prof, false) });
  const round = new EndRounding(kind, prof, ARCH_GAP);
  const body = round.geometry(coarse ? bb.build() : sculptBody(bb.build(), kind, prof));
  const gb = new GeoBuilder();
  for (const glass of [prof.cabin, ...prof.ports]) addPrism(gb, glass, { width: s.width - prof.cabinInset * 2, bevel: prof.cabinInset > 0 ? 0.05 : 0.01, steps: coarse ? 1 : 4, maxEdge: spacing, steiner: coarse ? 0 : spacing });
  for (const w of prof.panes) {
    // Glass over the window's dark backing: outward from the profile by the bevel plus a gap.
    const dx = w.b[0] - w.a[0];
    const dy = w.b[1] - w.a[1];
    const len = Math.hypot(dx, dy);
    const off = BEVEL + GLASS_LIFT;
    const o = new THREE.Vector3(w.x0, w.a[1] + (-dx / len) * off, w.a[0] + (dy / len) * off);
    const u = new THREE.Vector3(w.x1 - w.x0, 0, 0);
    const v = new THREE.Vector3(0, dy, dx);
    addPanel(gb, o, u, v, Math.max(1, Math.ceil(u.length() / spacing)), Math.max(1, Math.ceil(len / spacing)), 1);
  }
  if (detailed) serviceGlass(gb, kind, prof);
  const cabin = gb.build();
  if (!coarse) taperCabin(cabin, kind);
  round.geometry(cabin);
  const paneOut = BEVEL + GLASS_LIFT;
  const lamp: LensSize = [0.36, kind === 'sports' ? 0.085 : 0.14, 0.05];
  const reverse: LensSize = [0.18, 0.08, 0.04];
  // The near fittings carry the lenses (the far version draws them through the part batches).
  const lenses = lensPieces(lampPlaces(kind, prof, round, lamp, reverse, null));
  if (base) {
    const kit = mergeKit(exteriorGeometry(kind, { ...prof, paneOut }, DETAIL_CELL, false, DETAIL_CELL), serviceKit(kind, { ...prof, paneOut, rearR: wheelRadius(prof, false) }, DETAIL_CELL));
    a = { ...base, body, cabin: withShadeBand(cabin), exterior: withLenses(round.geometry(kit, false), lenses), prof, round };
    assets.set(key, a);
    return a;
  }
  const wheel = coarse ? new THREE.CylinderGeometry(prof.wheelR, prof.wheelR, 0.26, 6) : tireGeometry(prof.wheelR);
  if (coarse) wheel.rotateZ(Math.PI / 2);
  const rim = rimFor(kind, prof.wheelR);
  // Big rear wheels are broader too.
  const rearR = wheelRadius(prof, false);
  let rearWheel = wheel;
  let rearRim = rim;
  if (rearR !== prof.wheelR) {
    rearWheel = coarse ? new THREE.CylinderGeometry(rearR, rearR, 0.26, 8) : kind === 'tractor' ? lugTireGeometry(rearR) : tireGeometry(rearR);
    if (coarse) rearWheel.rotateZ(Math.PI / 2);
    rearWheel.scale(REAR_TYRE_BROAD, 1, 1);
    // (The rim's face out on the broad tyre's.)
    rearRim = rimFor(kind, rearR, (REAR_TYRE_BROAD - 1) * TYRE_HALF);
  }
  const trim = coarse ? new THREE.BufferGeometry() : round.geometry(exteriorGeometry(kind, { ...prof, paneOut }), false);
  // (High's fittings carry the interior too.)
  const exterior = coarse ? trim : rich ? richFittings(trim, lenses, kind, body, layout ? cabinInterior(prof, kind, layout, true) : null) : withLenses(trim, lenses);
  // Match the authored far shells. Omitting the tubes at this distance
  // lets both drivetrains use a single fittings batch even without GLBs.
  const farExterior = canBeElectric(kind) ? withoutExhaust(trim, kind, false) : trim;
  a = { body, cabin: rich ? withShadeBand(cabin) : cabin, exterior, wheel, rim, rearWheel, rearRim, lamp, reverse, prof, round, farBody: body, farCabin: cabin, farExterior, model: null };
  assets.set(key, a);
  return a;
}

/** The base fittings and a detail kit in one geometry (one draw), both in the fittings' attributes. */
function mergeKit(base: THREE.BufferGeometry, kit: THREE.BufferGeometry): THREE.BufferGeometry {
  if (kit.getAttribute('position').count === 0) return base;
  const g = mergeGeometries([base, kit])!;
  base.dispose();
  kit.dispose();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * The longest edge of a detailed kit's subdivision (m): the bus body's spacing. A dent bends a fitting by its vertices;
 * at this spacing a working vehicle's detailed fittings, body and glass have no more vertices to bend and upload than
 * its base ones on main (the bus 43,644 against 43,956).
 */
const DETAIL_CELL = 0.45;

/** How deep the bus's detailed side windows open on its saloon (m in from the flank). */
const BUS_SALOON = 0.62;

const camLocal = new THREE.Vector3();
const bodyInverse = new THREE.Matrix4();
/** How far round its box a camera counts as inside an imported body (m). */
const INSIDE_MARGIN = 0.1;

/** The streetcar's front section or bus the player looks out of from a seat (the camera's seatView). */
export const seated = { front: -1 };

/**
 * An imported body's dark lining is for looks through its windows from outside. A camera inside the body (the chase
 * camera pressed in against a wall) would see nothing but the lining, so for that draw the body is drawn without it
 * (its geometry's draw range stops at `userData.linerStart`), as the procedural bodies, whose insides are culled. From a
 * seat in there (`seated`) it is the room round him, and stays.
 */
function hideLiningInside(mesh: THREE.Mesh): void {
  mesh.onBeforeRender = (_r, _s, camera, geometry) => {
    const start = geometry.userData.linerStart as number | undefined;
    if (start === undefined || !geometry.boundingBox || seated.front >= 0) return;
    camLocal.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(bodyInverse.copy(mesh.matrixWorld).invert());
    if (geometry.boundingBox.distanceToPoint(camLocal) <= INSIDE_MARGIN) geometry.setDrawRange(0, start);
  };
  mesh.onAfterRender = (_r, _s, _c, geometry) => {
    if (geometry.drawRange.count !== Infinity) geometry.setDrawRange(0, Infinity);
  };
}

/** A copy of `g` with every vertex shaded `shade` and texture coordinates kept (for merging into a painted body). */
function shaded(g: THREE.BufferGeometry, shade: number): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const c = new THREE.BufferGeometry();
  c.setAttribute('position', src.getAttribute('position'));
  c.setAttribute('normal', src.getAttribute('normal'));
  c.setAttribute('uv', src.getAttribute('uv'));
  const n = src.getAttribute('position').count;
  const own = src.getAttribute('color');
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) col[i] = (own ? own.array[i]! : 1) * shade;
  c.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return c;
}

/** An authored car's wheel (carWheels), near or light, shared by all of a kind's versions. */
const ownWheels = new Map<string, { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry }>();
function ownWheel(kind: VehicleKind, radius: number, far: boolean): { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry } {
  const key = `${kind}:${radius}:${far}`;
  let w = ownWheels.get(key);
  if (!w) ownWheels.set(key, (w = { tyre: carTyre(radius, kind, far), rim: carRim(radius, kind, far) }));
  return w;
}

function modelAssets(kind: VehicleKind, m: CarModel, coarse: boolean, close: boolean): KindAssets {
  const near: CarParts = close ? m.fine : m;
  const prof = profile(kind);
  const layout = cabinLayout(kind);
  let body: THREE.BufferGeometry;
  if (coarse) body = mergeGeometries([shaded(m.farPaint, 1), shaded(m.farTrim, 0.12)])!;
  else {
    // The paint and the cabin's dark lining (seen through the windows), in the body's one draw.
    // The lining last: a camera inside the body (pressed against a wall) leaves it out (hideLiningInside).
    body = mergeGeometries([near.paint, near.liner])!;
    body.userData.linerStart = near.paint.getAttribute('position').count;
    carBounds(body);
    markPanels(body, m.panels, body.userData.linerStart as number);
  }
  const wheel = coarse ? new THREE.CylinderGeometry(m.wheelR, m.wheelR, 0.26, 6).rotateZ(Math.PI / 2) : ownWheel(kind, m.wheelR, false).tyre;
  const rim = m.rearR ? rimFor(kind, m.wheelR) : ownWheel(kind, m.wheelR, false).rim;
  // A tractor's big rear wheels: broad lugged tyres on deep dished rims.
  let [rearWheel, rearRim] = [wheel, rim];
  if (m.rearR) {
    rearWheel = coarse ? new THREE.CylinderGeometry(m.rearR, m.rearR, 0.26, 8).rotateZ(Math.PI / 2) : lugTireGeometry(m.rearR);
    rearWheel.scale(REAR_TYRE_BROAD, 1, 1);
    rearRim = rimFor(kind, m.rearR, (REAR_TYRE_BROAD - 1) * TYRE_HALF);
  }
  const lamp: LensSize = [0.36, 0.14, 0.05];
  const reverse: LensSize = [0.18, 0.08, 0.04];
  const round = new EndRounding(kind, prof, ARCH_GAP, true);
  // The near fittings: the trim with the lenses, and the seats, dashboard and steering wheel.
  let inside: THREE.BufferGeometry | null = null;
  if (!coarse) {
    const seats = near.interior.clone();
    const lit = new Float32Array(seats.getAttribute('position').count * 4);
    if (inStreetcar({ kind })) for (let i = 0; i < lit.length; i += 4) lit[i] = -1;
    seats.setAttribute('lamp', new THREE.Float32BufferAttribute(lit, 4));
    const list = [seats, layout && !inStreetcar({ kind }) ? cabinInterior(prof, kind, layout, false, true) : null].filter((g): g is THREE.BufferGeometry => g !== null && g.getAttribute('position').count > 0);
    inside = list.length ? mergeGeometries(list) : null;
  }
  const exterior = coarse ? new THREE.BufferGeometry() : richFittings(near.trim, [near.lens], kind, body, inside);
  if (!coarse) markPanels(exterior, m.panels, exterior.userData.linerStart as number | undefined, true);
  return {
    body,
    cabin: coarse ? m.farGlass : near.glass,
    exterior,
    wheel,
    rim,
    rearWheel,
    rearRim,
    lamp,
    reverse,
    prof,
    round,
    farWheel: !m.rearR ? ownWheel(kind, m.wheelR, true) : null,
    farBody: m.farPaint,
    farCabin: m.farGlass,
    farExterior: m.farTrim,
    model: m,
  };
}

/** The plan-view rounding of a kind's nose and tail (shared by its body, glass, fittings and lamps). */
export function endRounding(kind: VehicleKind): EndRounding {
  return kindAssets(kind).round;
}

/** The top of a glass cabin's painted roof panel (addRoof), where roof gear stands. */
function roofTop(kind: VehicleKind): number {
  const model = carModel(kind);
  if (model) return model.roofTopY;
  const c = cabinLayout(kind);
  return c ? c.roof.y + 0.05 : VEHICLE_SPECS[kind].height;
}

/** The drawn wheels' distance from the centre line: an imported body's own, kept within 4.5 cm of the physics' track. */
function wheelTrack(kind: VehicleKind, front = true): number {
  const hw = VEHICLE_SPECS[kind].width / 2;
  const model = carModel(kind);
  // Broad rear tyres (Profile.rearR) come in by their extra breadth, so they stay inside the spec's width.
  if (!model) return hw - 0.15 - (front || profile(kind).rearR === undefined ? 0 : (REAR_TYRE_BROAD - 1) * TYRE_HALF);
  // (A tractor's broad rear tyres stay inside the spec's width.)
  if (!front && model.rearR) return hw - REAR_TYRE_BROAD * TYRE_HALF - 0.01;
  return clamp(model.wheelX, TRACK_SHARE * hw - 0.045, TRACK_SHARE * hw + 0.045);
}
/** The physics' track as a share of the half width (roadblocks.ts wheelPoints). */
const TRACK_SHARE = 0.85;

/** A box of these sides, shared by every view that has one (roof gear). */
const boxes = new Map<string, THREE.BoxGeometry>();
function sharedBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = `${w}|${h}|${d}`;
  let g = boxes.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    boxes.set(key, g);
  }
  return g;
}

/** Position-only, non-indexed copy of `g` (moved by `m`), for merging into a shadow body. */
function positionsOnly(g: THREE.BufferGeometry, m?: THREE.Matrix4): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', src.getAttribute('position').clone());
  if (src !== g) src.dispose();
  if (m) out.applyMatrix4(m);
  return out;
}

const shadowBodies = new Map<string, THREE.BufferGeometry>();

/**
 * The one shadow caster of a detailed vehicle of `kind`: its body, fittings, glass and tyres at rest merged into one
 * geometry, so a car costs one draw in the shadow pass. A burnt-out wreck has lost its glass and tyres.
 * Positions only, welded and indexed (the depth pass reads nothing else): a dented car moves each corner once in its
 * own copy (DentedPoints), the first `userData.dentable` of them (its tyres, last, never dent). Unwelded, with normals,
 * re-denting it was 35 to 45 % of what a dent cost.
 */
export function shadowBody(kind: VehicleKind, burnt: boolean): THREE.BufferGeometry {
  const key = `${shapeKey(kind)}:${burnt}`;
  let g = shadowBodies.get(key);
  if (g) return g;
  const a = kindAssets(kind);
  const s = VEHICLE_SPECS[kind];
  // (A streetcar's three sections in their far shape: a shadow shows no more of them, and near they are 138 000 triangles.)
  const far = inStreetcar({ kind });
  const parts = [positionsOnly(far ? a.farBody : a.body), positionsOnly(far ? a.farExterior : a.exterior)];
  if (!burnt) parts.push(positionsOnly(far ? a.farCabin : a.cabin));
  const shell = weldPositions(mergeGeometries(parts)!, 1e-4);
  for (const p of parts) p.dispose();
  const wheels: THREE.BufferGeometry[] = [];
  if (!burnt) {
    for (const front of [true, false]) {
      const z = (front ? a.prof.wheelFront : a.prof.wheelRear) * s.length;
      for (const side of [-1, 1]) wheels.push(positionsOnly(far && a.farWheel ? a.farWheel.tyre : front ? a.wheel : a.rearWheel, new THREE.Matrix4().makeTranslation(side * wheelTrack(kind, front), wheelRadius(a.prof, front), z)));
    }
  }
  const tyres = wheels.length ? weldPositions(mergeGeometries(wheels)!, 1e-4) : null;
  for (const p of wheels) p.dispose();
  g = tyres ? mergeGeometries([shell, tyres])! : shell;
  g.userData.dentable = shell.getAttribute('position').count;
  if (tyres) {
    shell.dispose();
    tyres.dispose();
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  shadowBodies.set(key, g);
  return g;
}

// Shared materials.
/**
 * Window glass: clear with a slight green-grey tint, smooth and env-mapped (the scene's environment, or the player car's
 * local reflection probe), drawn on both faces so a look through the cabin passes two panes. What a pane shows is what it
 * mirrors, little face on and all of it at flat angles, over what it lets through; the inside is dark because it is in the
 * shade, not because the glass is. No transmission pass. A white map keeps it on the same shader as the cracked variants
 * (no hitch on first damage), whose maps carry the darker, milky look of broken glass.
 */
export const GLASS_OPACITY = 0.3;
const CRACKED_OPACITY = 0.74;
/** What the glass itself adds in the light: next to nothing, a little green. */
const CLEAR_TINT = 0x161d1a;
/** From 24 to 38 m the panes close to this: a far car has no interior behind them. */
const GLASS_FAR = 0.8;
const GLASS = { transparent: true, depthWrite: false, roughness: 0.04, metalness: 0, side: THREE.DoubleSide } as const;
const GLASS_PROGRAM = 'vehicle-glass-fresnel';

/**
 * The glass's part of the fragment shader, after `band` (its shade band's strength 0..1). It reads only varyings every lit
 * material declares, so it also works under the software tier's vertex-lit swap (which drops the per-fragment normal).
 */
const glassLight = (band: string): string => `{
  float glassFacing = abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
  float glassFresnel = pow( 1.0 - clamp( glassFacing, 0.0, 1.0 ), 4.0 );
  float glassNear = mix( glassClear, ${GLASS_FAR.toFixed(2)}, smoothstep( 24.0, 38.0, length( vViewPosition ) ) );
  glassNear = max( glassNear, ${band} );
  diffuseColor.a = min( 1.0, diffuseColor.a * mix( 1.0, 1.0 / glassNear, glassFresnel ) * glassNear / glassClear );
  // A pane has two faces, each mirroring a 4 % dielectric's share, and is mostly seen at a slant. Blending scales all of it by the opacity, so that is taken
  // out again. (The sky at half its colour: the blue of the zenith on a clear pane read as blue paint.)
  vec3 glassSky = reflectedLight.indirectSpecular;
  glassSky = mix( vec3( dot( glassSky, vec3( 0.2126, 0.7152, 0.0722 ) ) ), glassSky, 0.5 );
  outgoingLight += glassSky * mix( 2.3, 1.0, glassFresnel ) / mix( glassNear, 1.0, glassFresnel ) - reflectedLight.indirectSpecular;
}
#include <opaque_fragment>`;

/** The glass's patch: the street it mirrors, and glassLight. */
function glassFresnel(this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms): void {
  mirrorStreet(shader, this);
  shader.uniforms.glassClear = { value: this.userData.glassClear };
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float glassClear;')
    .replace('#include <opaque_fragment>', glassLight('0.0'));
}

function glassMaterial(color: number, map: THREE.Texture, opacity: number = GLASS_OPACITY): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, map, opacity, ...GLASS });
  m.name = 'vehicle-glass';
  // (The opacity of the whole pane: a fading copy lowers its own.)
  m.userData.glassClear = opacity;
  // One draw for both faces: three would otherwise draw a double-sided transparent mesh twice (back, then front).
  m.forceSinglePass = true;
  m.onBeforeCompile = glassFresnel;
  m.customProgramCacheKey = () => GLASS_PROGRAM;
  return keepsPatches(m);
}

/** High's shade band: how far below the windscreen's top it starts and is full (m), and its dark green-grey (linear). */
const BAND_FROM = 0.15;
const BAND_FULL = 0.03;
const BAND_TINT = '0.012, 0.018, 0.018';

/** High's intact glass: the glass with a darker band along the top of the windscreen (`glassTop`, withShadeBand: BAND_FROM to BAND_FULL under it). */
function richGlassMaterial(color: number, map: THREE.Texture): THREE.MeshStandardMaterial {
  const m = glassMaterial(color, map);
  m.name = 'vehicle-glass-high';
  m.onBeforeCompile = function (this: THREE.Material, shader) {
    mirrorStreet(shader, this);
    filmPatch(shader, this);
    shader.uniforms.glassClear = { value: this.userData.glassClear };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glassTop;\nvarying float vGlassBand;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlassBand = position.y - glassTop;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlassBand;\nuniform float glassClear;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float glassBand = smoothstep( -${BAND_FROM.toFixed(3)}, -${BAND_FULL.toFixed(3)}, vGlassBand );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${BAND_TINT} ), glassBand );`,
      )
      .replace('#include <opaque_fragment>', glassLight('0.75 * glassBand'));
  };
  m.customProgramCacheKey = () => `${GLASS_PROGRAM}-high`;
  return m;
}

function plainTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 4;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 4, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const glassMat = glassMaterial(CLEAR_TINT, plainTexture());
/** High's intact glass (on the rich kinds' glass, which carries the shade band's attribute). */
const richGlassMat = richGlassMaterial(CLEAR_TINT, glassMat.map!);
/**
 * A streetcar's panes, drawn from outside alone: its long sides stand one behind the other, and the far one costs as much
 * as the near one and shows next to nothing through it. From a seat inside nothing veils the street.
 */
const oneSided = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
  const c = m.clone();
  c.side = THREE.FrontSide;
  return c;
};
const saloonGlassMat = oneSided(glassMat);
const richSaloonGlassMat = oneSided(richGlassMat);
const WHOLE_GLASS: ReadonlySet<THREE.Material> = new Set([glassMat, richGlassMat, saloonGlassMat, richSaloonGlassMat]);
/** The whole glass of a `kind`. */
const wholeGlass = (kind: VehicleKind, rich: boolean): THREE.MeshStandardMaterial => (inStreetcar({ kind }) ? (rich ? richSaloonGlassMat : saloonGlassMat) : rich ? richGlassMat : glassMat);
/** Cracked (condition < 0.55) and shattered (< 0.25) glass; the tint is part of the texture. */
const crackedGlassMat = glassMaterial(0xffffff, crackedGlassTexture(false), CRACKED_OPACITY);
const shatteredGlassMat = glassMaterial(0xffffff, crackedGlassTexture(true), CRACKED_OPACITY);
/** Rubber: the tyre geometry's vertex tones give the tread, sidewall and lettering (TYRE_*). */
const tireMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, vertexColors: true });
tireMat.name = 'vehicle-tyre';
tireMat.onBeforeCompile = (shader) => {
  // The walls are smooth moulded rubber with a slight sheen; the tread is worn matt.
  shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( 0.9, 0.5, smoothstep( 0.013, 0.019, vColor.r ) );');
};
tireMat.customProgramCacheKey = () => 'vehicle-tyre';
keepsPatches(tireMat);
const rimMat = new THREE.MeshStandardMaterial({ color: 0xc4c6c8, roughness: 0.24, metalness: 0.92, vertexColors: true });
rimMat.onBeforeCompile = paintPatch;
rimMat.customProgramCacheKey = () => 'vehicle-rim';
keepsPatches(rimMat);
/** Painted steel wheels (vehicleService.paintedRim): satin paint, not polished alloy; the geometry's tones colour them. */
const steelRimMat = new THREE.MeshStandardMaterial({ color: 0xd4d6d8, roughness: 0.42, metalness: 0.35, vertexColors: true });
/** The working vehicles' gear in fixed colours (vehicleService.GearRole): an unlit clear lens, the liveries. */
const GEAR_MATS: Partial<Record<GearRole, THREE.MeshStandardMaterial>> = {
  clear: new THREE.MeshStandardMaterial({ color: 0xd6d9dc, roughness: 0.18, metalness: 0.35 }),
  stripeRed: new THREE.MeshStandardMaterial({ color: 0xc01818, roughness: 0.45, metalness: 0.1 }),
  stripeBlue: new THREE.MeshStandardMaterial({ color: 0x1b469c, roughness: 0.45, metalness: 0.1 }),
  stripeWhite: new THREE.MeshStandardMaterial({ color: 0xf2f2f0, emissive: 0x1a1a1a, emissiveIntensity: 1, roughness: 0.35, metalness: 0.2 }),
  chevronRed: new THREE.MeshStandardMaterial({ color: 0xc01818, emissive: 0x200000, emissiveIntensity: 1, roughness: 0.35, metalness: 0.15 }),
  chevronLime: new THREE.MeshStandardMaterial({ color: 0xcdee1c, emissive: 0x2a3200, emissiveIntensity: 1, roughness: 0.35, metalness: 0.15 }),
  emblemBlue: new THREE.MeshStandardMaterial({ color: 0x1b469c, roughness: 0.4, metalness: 0.1 }),
  emblemWhite: new THREE.MeshStandardMaterial({ color: 0xf6f6f4, roughness: 0.4, metalness: 0.1 }),
};
/** The bus routes' lit destination signs (vehicleService.BUS_ROUTES), one material each, made when first needed. */
const routeMats: THREE.MeshStandardMaterial[] = [];
function routeMaterial(route: number): THREE.MeshStandardMaterial {
  let m = routeMats[route];
  if (!m) {
    const t = routeTexture(route);
    m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.5 });
    m.name = 'bus-route-sign';
    routeMats[route] = m;
  }
  return m;
}
/** A warning lens flashing in a light bar or beacon: its lit glow (linear RGB) and the dim one between flashes. */
const FLASH_RED: Rgb = [13, 0.4, 0.1];
const FLASH_WHITE: Rgb = [7, 6.4, 5.6];
const FLASH_FLAT_RED: Rgb = [1, 0.02, 0.01];
const FLASH_FLAT_WHITE: Rgb = [1.2, 1.15, 1.05];
/** The bus saloon's ceiling lights after dark (times the night factor). */
const CABIN_LIGHT = 1.6;
/** What a streetcar's floor, walls and seats give back of theirs. */
const SALOON_LIGHT = 1.8;
/** ...and by day, for whoever sits in there: the lamps are on and the street's light comes in, which nothing else brings to it. */
const SALOON_DAY = 0.7;
const exteriorMaps = exteriorTextures();
/** The fittings (vehicleLamps): each car draws its own copy (its plate and lamps); this one stands for them in shared draws. */
const exteriorMat = asFittings(new THREE.MeshStandardMaterial({ map: exteriorMaps.color, roughnessMap: exteriorMaps.surface, metalnessMap: exteriorMaps.surface, roughness: 1, metalness: 1 }));
exteriorMat.name = 'vehicle-fittings';
/**
 * The fittings of a car drawn as the far version (in the part batches, or a dented one's own): pulled towards the camera
 * by a polygon offset, which keeps shut lines and sills laid a few millimetres off the paint clear of it at any
 * distance (the depth buffer's step is 2 mm at 100 m and 8 mm at 200 m), and as close to it up close as the near ones.
 */
const farFittingsMat = exteriorMat.clone();
farFittingsMat.name = 'vehicle-far-fittings';
farFittingsMat.polygonOffset = true;
farFittingsMat.polygonOffsetFactor = -1;
farFittingsMat.polygonOffsetUnits = -2;
/** A far car this near (a parked car in the drive-in's lot, drawn far however near) draws the near fittings. */
const NEAR_TRIM_RANGE = 40;
/** Past this (m) an authored car's wheels are the light ones. */
const WHEEL_RANGE = 24;
/** Soot, char and bare metal (fx/burnt.ts), shared by every wreck. */
const burntMat = burntMaterial();
/** A smashed lamp: dark, never lit. */
const brokenLampMat = new THREE.MeshStandardMaterial({ color: 0x161616, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.7 });
const barBaseMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
/** The gold star on each front door of the sheriff's cruisers (SHERIFF_COLOR). */
const starMat = new THREE.MeshStandardMaterial({ color: 0xd9a826, emissive: 0x3a2800, emissiveIntensity: 1, roughness: 0.3, metalness: 0.85 });
const stars = new Map<VehicleKind, THREE.BufferGeometry>();

/** A five-pointed star `r` m to its points on either front door of `kind`, facing out, just proud of the flank. */
function starGeometry(kind: VehicleKind): THREE.BufferGeometry {
  let g = stars.get(kind);
  if (!g) {
    const s = VEHICLE_SPECS[kind];
    const r = 0.2;
    const shape = new THREE.Shape();
    for (let k = 0; k <= 10; k++) {
      const a = (k * Math.PI) / 5;
      const l = k % 2 === 0 ? r : r * 0.42;
      if (k === 0) shape.moveTo(Math.sin(a) * l, Math.cos(a) * l);
      else shape.lineTo(Math.sin(a) * l, Math.cos(a) * l);
    }
    const sides = [1, -1].map((side) => new THREE.ShapeGeometry(shape).rotateY((side * Math.PI) / 2).translate(side * (s.width / 2 + 0.012), s.height * 0.5 - profile(kind).drop, 0.12 * s.length));
    g = mergeGeometries(sides)!;
    stars.set(kind, g);
  }
  return g;
}

/** An upright triangle `side` m on a side, facing back (-z), its centre at the origin. */
function triangleGeometry(side: number): THREE.BufferGeometry {
  const h = (side * Math.sqrt(3)) / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([side / 2, -h / 3, 0, -side / 2, -h / 3, 0, 0, (2 * h) / 3, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, -1, 0, 0, -1, 0, 0, -1], 3));
  return g;
}
/** The SLOW MOVING VEHICLE emblem: a fluorescent orange triangle in a red reflective border. */
const SMV_BORDER = triangleGeometry(0.42);
const SMV_FACE = triangleGeometry(0.3);
const smvBorderMat = new THREE.MeshStandardMaterial({ color: 0xa01010, emissive: 0x400000, emissiveIntensity: 1, roughness: 0.35 });
const smvFaceMat = new THREE.MeshStandardMaterial({ color: 0xff6a10, emissive: 0xff5a00, emissiveIntensity: 0.25, roughness: 0.5 });
/** The fittings of the motorbikes (bikeView): the cars' own material, so both draw with one program. */
export const vehicleFittings = { near: exteriorMat, far: farFittingsMat } as const;
/** Body paint of the far version's batches: white, tinted per car by the instance colour. */
export const farPaintMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, ...PAINT });
farPaintMat.name = 'vehicle-far-paint';
farPaintMat.onBeforeCompile = paintPatch;
farPaintMat.customProgramCacheKey = () => PAINT_PROGRAM;
keepsPatches(farPaintMat);
/** Far bodies cast the car's shadow, like the dented body drawn by itself. */
const FAR_BODY = { castShadow: true, receiveShadow: true } as const;
const FAR_PAINT = { ...FAR_BODY, tinted: true } as const;
const FAR_FITTINGS = { receiveShadow: true } as const;
/** A part drawn plain (one object for every frame's adds). */
const PLAIN = {} as const;
/** A wheel's parts, tinted by the dirt on them (carWear.dirtTints). */
const WHEEL = { tinted: true } as const;

/**
 * The shade under a car. The ground beneath it sees almost none of the sky, which neither the sun's shadow (none in a
 * building's shade, at dusk or at night, nor on Low) nor the contact-shadow pass (screen space: it never sees the
 * car's underside) draws, so a parked car stood on a road as bright as the open street round it. A soft dark pad on
 * the road: UNDER_SHADE dark under the middle, from UNDER_INSET inside the footprint fading out UNDER_REACH past it.
 * Every car's is one instanced unit quad (its half width and length per instance, in the instance colour), drawn first
 * among the transparent draws, so glass seen over it blends on top.
 */
export const UNDER_SHADE = 0.7;
export const UNDER_REACH = 0.45;
const UNDER_INSET = 0.25;
/** Over the road and its markings (and the street ironwork), under every tyre's contact patch. */
const UNDER_LIFT = 0.025;
export const UNDER_GEOMETRY = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const UNDER_STYLE = { tinted: true, first: true } as const;

function underShadeMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  m.name = 'vehicle-under-shade';
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vUnderAt;\nvarying vec2 vUnderHalf;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING_COLOR
vUnderHalf = instanceColor.rg;
#else
vUnderHalf = vec2( 1.0 );
#endif
vUnderAt = position.xz * ( vUnderHalf + ${UNDER_REACH.toFixed(3)} );`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vUnderAt;\nvarying vec2 vUnderHalf;')
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
{
  float underOut = length( max( abs( vUnderAt ) - ( vUnderHalf - ${UNDER_INSET.toFixed(3)} ), 0.0 ) );
  float underK = 1.0 - smoothstep( 0.0, ${(UNDER_INSET + UNDER_REACH).toFixed(3)}, underOut );
  diffuseColor.a *= ${UNDER_SHADE.toFixed(3)} * underK * underK;
}`,
      );
  };
  m.customProgramCacheKey = () => 'vehicle-under-shade';
  return m;
}

/** The under-car shade's material (one for every car; see UNDER_SHADE). */
export const underShadeMat = underShadeMaterial();

const stripes = new Map<VehicleKind, THREE.BufferGeometry>();

/** The police livery stripe of `kind`, undented (each view bends its own copy; the far version draws this one). */
function stripeGeometry(kind: VehicleKind): THREE.BufferGeometry {
  // An imported cruiser's own white panels (refined, so dents bend them).
  const livery = carModel(kind)?.livery;
  if (livery) return livery;
  let g = stripes.get(kind);
  if (!g) {
    const s = VEHICLE_SPECS[kind];
    // Subdivided so a side dent bends it with the doors under it.
    g = new THREE.BoxGeometry(s.width + 0.02, 0.3, s.length * 0.42, 1, 2, 10);
    g.translate(0, s.height * 0.45 - profile(kind).drop, 0.02 * s.length);
    stripes.set(kind, g);
  }
  return g;
}
/** The shadow body is only ever drawn into the shadow map (SHADOW_LAYER), with three's depth material. */
const shadowOnlyMat = new THREE.MeshBasicMaterial();

const bodyMats = new Map<string, THREE.MeshPhysicalMaterial>();

/** Road dust on High: how much of it some cars wear from the start (by a hash of the car's id), a film low on the flanks (carWear). */
const DUST_LEVELS = [0, 0, 0, 0, 0, 0, 0, 0, 0.2, 0.4] as const;

/** The dust level of vehicle `id` (0 for most). */
export function dustOf(id: number): number {
  return DUST_LEVELS[(Math.imul(id ^ 0x2545f491, 0x9e3779b1) >>> 24) % DUST_LEVELS.length]!;
}

/**
 * Body paint; the geometry's vertex shade darkens the interior and wheel wells within the same draw. On High (`rich`)
 * every body is drawn as a worn one (carWear: one program, clean or not); on Medium and Low only a car that is.
 */
function bodyMaterial(color: number, dust = 0, rich = false): THREE.MeshPhysicalMaterial {
  const key = `${color}:${rich ? dust : 0}:${rich}`;
  let m = bodyMats.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color: mixedPaint(color), ...PAINT });
    if (rich) {
      m.userData.dust = dust;
      asWornPaint(m, wearUniforms(dust), true);
    } else {
      m.onBeforeCompile = paintPatch;
      m.customProgramCacheKey = () => PAINT_PROGRAM;
    }
    keepsPatches(m);
    bodyMats.set(key, m);
  }
  return m;
}

/** The state of `v`'s paint, panels, glass and dirt; on High it starts with the dust its id gives it. */
export function wearFor(v: Vehicle): CarWear {
  return carWear(v, richDetail ? dustOf(v.id) : 0);
}

/** A car's own worn paint, showing `u` (its colour is set as it is worn); `rich`: High's, with the beaten metal. */
function ownPaint(rich: boolean, u: WearUniforms): THREE.MeshPhysicalMaterial {
  const m = asWornPaint(new THREE.MeshPhysicalMaterial({ ...PAINT }), u, rich);
  m.name = 'vehicle-paint-worn';
  return keepsPatches(m);
}

/** A car's own broken glass, showing `u`'s panes: its tier's glass with their cracks and holes. */
function ownGlass(rich: boolean, u: WearUniforms): THREE.MeshStandardMaterial {
  const whole = rich ? richGlassMat : glassMat;
  const m = whole.clone();
  m.name = `${whole.name}-broken`;
  setWear(m, u);
  m.onBeforeCompile = function (this: THREE.Material, shader, renderer) {
    whole.onBeforeCompile.call(this, shader, renderer);
    shader.uniforms.paneHit = wearOf(this).paneHit;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PANE_VERTEX.pars}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PANE_VERTEX.position}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PANE_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PANE_FRAGMENT}`);
  };
  m.customProgramCacheKey = () => `${whole.customProgramCacheKey()}-broken`;
  return m;
}

/** What each kind's loose panels show (panelInsides), made when the first one comes loose. */
const insides = new Map<string, THREE.BufferGeometry | null>();
function insidesOf(kind: VehicleKind): THREE.BufferGeometry | null {
  const model = carModel(kind);
  if (!model) return null;
  let g = insides.get(model.key);
  if (g === undefined) insides.set(model.key, (g = panelInsides(kindAssets(kind).body, model.panels, model)));
  return g;
}

/** Panels painted in a colour of their own, in the body's finish: a cruiser's white doors and roof, the sheriff's tan ones. */
function panelPaint(color: number): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color, ...PAINT });
  m.onBeforeCompile = paintPatch;
  m.customProgramCacheKey = () => PAINT_PROGRAM;
  keepsPatches(m);
  return m;
}
const stripeMat = panelPaint(0xd9dad8);
const sheriffDoorMat = panelPaint(SHERIFF_COLOR);

// A shared, tapered light box. Only the front and rear carry lettering. The lid and
// ends sample the plain housing strip along the top of the same texture.
const taxiBox = new THREE.BoxGeometry(0.75, 0.22, 0.32);
const taxiPosition = taxiBox.getAttribute('position');
const taxiUV = taxiBox.getAttribute('uv');
for (let i = 0; i < taxiPosition.count; i++) {
  if (taxiPosition.getY(i) > 0) {
    taxiPosition.setX(i, taxiPosition.getX(i) * 0.84);
    taxiPosition.setZ(i, taxiPosition.getZ(i) * 0.58);
  }
  if (Math.abs(taxiBox.getAttribute('normal').getZ(i)) < 0.5) taxiUV.setXY(i, 0.5, 0.96);
}
taxiBox.computeVertexNormals();
const taxiLamp = taxiSignTexture();
const taxiSignMat = new THREE.MeshStandardMaterial({ map: taxiLamp, emissiveMap: taxiLamp, emissive: 0xffffff, emissiveIntensity: 0.65 });

/** The shared window glass materials: intact, cracked and shattered. */
export const vehicleGlass = { intact: glassMat, cracked: crackedGlassMat, shattered: shatteredGlassMat, saloon: saloonGlassMat } as const;

/** Glass for a vehicle's condition (0..1). */
export function glassFor(condition: number): THREE.Material {
  return condition < 0.25 ? shatteredGlassMat : condition < 0.55 ? crackedGlassMat : glassMat;
}

/** A mesh of a fading view: its own material, the fade copy drawn instead, and its own opacity. */
interface FadeEntry {
  mesh: THREE.Mesh;
  material: THREE.Material;
  clone: THREE.Material;
  opacity: number;
}

/**
 * The fade copy of a vehicle material: hashed alpha (three's own alphaHash, so it stays opaque, sorted with the rest and
 * casts no partial shadow artefacts), or for glass, which is see-through already, the same material with its opacity
 * scaled. Either way a uniform drives it, on a program the warm-up compiled.
 */
export function fadeMaterial(m: THREE.Material): THREE.Material {
  const c = m.clone();
  c.name = `${m.name || 'vehicle'}-fade`;
  // clone() drops shader patches (the glass's Fresnel): the fade copy keeps them, on the same program family.
  c.onBeforeCompile = m.onBeforeCompile;
  c.customProgramCacheKey = m.customProgramCacheKey;
  // (A car's fittings copy keeps its plate and lamps.)
  shareFittings(m, c);
  if (!m.transparent) c.alphaHash = true;
  return c;
}

/** Whether vehicles are drawn in High's detail (setVehicleDetail). */
let richDetail = false;

/** The tier's detail: High's lenses with depth, the cars' interiors and the working vehicles' near parts, or Medium's and Low's. */
export function setVehicleDetail(high: boolean): void {
  richDetail = high;
  setLensDetail(high);
}

/** A part drawn through VehiclePartBatches: no camera draws the mesh itself. */
function markPart(m: THREE.Object3D): void {
  m.layers.set(PART_LAYER);
  m.userData.batched = true;
}

/** The view that last drew each vehicle (see drawnFrame). */
const drawing = new WeakMap<Vehicle, VehicleView>();

/** The view that draws `v` now, or null. */
export function drawnView(v: Vehicle): VehicleView | null {
  const view = drawing.get(v);
  return view && view.vehicle === v ? view : null;
}

/**
 * The transform a vehicle's body was last drawn with: its view's local frame (+x left, +y up from the wheel contact
 * point, +z forward) to the world, with heading, pitch, roll, body lean and a wreck's sag; null when no view draws it.
 * Riders drawn by CrowdView sit in this frame, so they lean with the body.
 */
export function drawnFrame(v: Vehicle): THREE.Matrix4 | null {
  const view = drawing.get(v);
  return view && view.vehicle === v ? view.group.matrix : null;
}

export class VehicleView {
  readonly group = new THREE.Group();
  private readonly body: THREE.Mesh;
  private readonly cabin: THREE.Mesh;
  /** From the driver's seat the windscreen is drawn from the inside. */
  setDriverView(inside: boolean): void {
    this.cabin.visible = !inside && !this.distant && !this.burnt;
  }
  private readonly exterior: THREE.Mesh;
  private kindAssets: KindAssets;
  private electric = false;
  /** Whether the view draws High's near assets, and High's roof gear (ensureDetail). */
  private rich = false;
  /** Whether the car is near enough for its closest level (setClose), and whether that is drawn. */
  private close = false;
  private closeDrawn = false;
  private detailed = false;
  /** Gear drawn by one version only: true, the detailed one's (High, near); false, the base one's. */
  private readonly tierOf = new Map<THREE.Object3D, boolean>();
  /** The rims' material: polished alloy and hubcaps, or painted steel. */
  private readonly rimMaterial: THREE.Material;
  /** Warning lenses that flash while the vehicle is powered (fire engine, ambulance): two red phases, a white one, the spec gear's lit boxes (base version), and the lens the glow is drawn at. */
  private flash: { a: THREE.MeshStandardMaterial; b: THREE.MeshStandardMaterial; white: THREE.MeshStandardMaterial; base: THREE.MeshStandardMaterial[]; glow: THREE.Mesh | null } | null = null;
  /** The bus saloon's ceiling lights. */
  private cabinLight: THREE.MeshStandardMaterial | null = null;
  /** The bus's destination signs (their route's material is set at bind). */
  private readonly signs: THREE.Mesh[] = [];
  /** Lenses of the detailed gear: smashed by a dent like the lamps, charred with a wreck. */
  private readonly gearLenses: Array<{ mesh: THREE.Mesh; mat: THREE.Material; base: THREE.Vector3; broken: boolean }> = [];
  /** The light bar's red and blue lenses the glow is drawn at: the base bar's and the detailed one's. */
  private sirenSets: { base: { red: THREE.Mesh; blue: THREE.Mesh } | null; detail: { red: THREE.Mesh; blue: THREE.Mesh } | null } = { base: null, detail: null };
  /** Casts the car's shadow in one draw (shadowBody); the meshes the camera sees cast none. */
  private readonly shadowCaster: THREE.Mesh;
  private distantMesh: THREE.Mesh | null = null;
  /** Drawn as the merged far version (setDistant). */
  private distant: false | 'far' | 'coarse' = false;
  /** Box-shaped parts drawn through VehiclePartBatches: light-bar base and lenses, service gear. */
  private readonly boxParts: THREE.Mesh[] = [];
  /** Parts that keep their own geometry in VehiclePartBatches, including lamp lenses and the taxi sign. */
  private readonly shapedParts: THREE.Mesh[] = [];
  private readonly partTmp = new THREE.Matrix4();
  private readonly partTmp2 = new THREE.Matrix4();
  /** The shade under the car (UNDER_SHADE): its world transform, how much of it is drawn, and its half sizes. */
  private readonly under = new THREE.Matrix4();
  private underLevel = 1;
  private readonly underHalf = new THREE.Color();
  private readonly underAt = new THREE.Vector3();
  private readonly underScale = new THREE.Vector3();
  /** The whole model between draws, and the children drawn directly by three during a draw. */
  private readonly model = this.group.children;
  private readonly direct: THREE.Object3D[] = [];
  private fadeState: { entries: FadeEntry[]; depth: THREE.MeshDepthMaterial } | null = null;
  /** How much of the view is left while it fades (setFade): its instances in the part batches carry it. */
  private fadeLeft = 1;
  /** Wheels with their pivot's place on the body: they stay planted on the road while the body leans. */
  /** `flat`: the wheel's index in Vehicle.flat (front left, front right, rear left, rear right). */
  /** `r`: its radius, which it spins by. */
  /** `inner`: the inner tyre of a dual rear wheel (High, near). */
  private readonly wheels: Array<{ pivot: THREE.Group; tire: THREE.Mesh; rim: THREE.Mesh; inner: THREE.Mesh | null; front: boolean; base: THREE.Vector3; flat: number; r: number }> = [];
  /** Head, tail and reverse lamps with their working material (smashed and burnt ones swap theirs out) and place. */
  private readonly lamps: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; broken: boolean; base: THREE.Vector3; head: boolean; role: 'head' | 'tail' | 'reverse'; id: number; side: number }> = [];
  /** Separate parts on the body (lamps, roof gear) and where they sit undamaged: dents carry them along. */
  private readonly attached: Array<{ obj: THREE.Object3D; base: THREE.Vector3 }> = [];
  /** Livery and roof gear that char with a wreck (police stripe, light bar, taxi sign), with what they wear intact. */
  private readonly livery: Array<{ mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }> = [];
  /** The police livery stripe: its own subdivided geometry, bent with the body, and its undamaged positions. */
  private stripe: { geo: THREE.BufferGeometry; base: Float32Array; baseNormal: Float32Array; mesh: THREE.Mesh } | null = null;
  /** Lenses: a pale, satin head lamp (a mirror finish flared in the sun like a lit lamp), a clear red tail lamp (a deeper red read as a dark maroon block by day). */
  private readonly headMat = new THREE.MeshStandardMaterial({ color: 0xa9b1b8, emissive: 0xfff2c8, emissiveIntensity: 0, roughness: 0.5, metalness: 0.2 });
  private readonly tailMat = new THREE.MeshStandardMaterial({ color: 0x9a0c0c, emissive: 0xff0000, emissiveIntensity: 0, roughness: 0.16, metalness: 0.2 });
  private readonly reverseMat = new THREE.MeshStandardMaterial({ color: 0xa8acae, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.14, metalness: 0.45 });
  /** What this car's own materials show of its wear (carWear), and those it wears only once it is worn or damaged. */
  private readonly wear = wearUniforms();
  /** By tier: Medium's and Low's, High's (another program: the dents differ). */
  private readonly wornPaint: [THREE.MeshPhysicalMaterial | null, THREE.MeshPhysicalMaterial | null] = [null, null];
  private kitPaint?: THREE.MeshPhysicalMaterial[];
  private readonly wornStripe: [THREE.MeshPhysicalMaterial | null, THREE.MeshPhysicalMaterial | null] = [null, null];
  private readonly brokenGlass: [THREE.MeshStandardMaterial | null, THREE.MeshStandardMaterial | null] = [null, null];
  /** What its loose panels let one see: the one draw a badly damaged car near by costs on top. */
  private inside: THREE.Mesh | null = null;
  private dentInside: DentedGeometry | null = null;
  /** The CarWear.version shown (-1: to be shown afresh), and whether a panel stands out of its place. */
  private wearShown = -1;
  private posed = false;
  /** The dirt on its wheels, and on its body far away. */
  private readonly tyreTint = new THREE.Color(1, 1, 1);
  private readonly rimTint = new THREE.Color(1, 1, 1);
  private readonly dirtTint = new THREE.Color();
  private readonly farTint = new THREE.Color();
  private farDirt = 0;
  /** This car's fittings material (vehicleLamps): its plate's characters, what its lenses show and its wear. */
  private readonly fittings = ownFittings(exteriorMat, this.wear);
  /** The lamp meshes among shapedParts (drawn in the batches only while the fittings are not drawn: far). */
  private readonly lampMeshes = new Set<THREE.Object3D>();
  /** Its turn signals and hazards. */
  readonly signals = new TurnSignals();
  private sirenRed: THREE.MeshStandardMaterial | null = null;
  private sirenBlue: THREE.MeshStandardMaterial | null = null;
  /** The light bar's lenses the glow is drawn at, of the version drawn. */
  private get sirenLenses(): { red: THREE.Mesh; blue: THREE.Mesh } | null {
    return (this.detailed ? this.sirenSets.detail : null) ?? this.sirenSets.base;
  }
  /** A tractor's amber beacon, turning while its engine runs. */
  private beacon: THREE.MeshStandardMaterial | null = null;
  /** A cruiser's gold star, worn on the sheriff's tan ones (SHERIFF_COLOR) in place of the white doors. */
  private star: THREE.Mesh | null = null;
  private sheriff = false;
  /** What sync last lit: head and running tail lamps, and which light-bar lens (null: none). */
  private lit: { lights: boolean; siren: 'red' | 'blue' | null } = { lights: false, siren: null };
  private readonly lampTmp = new THREE.Vector3();
  /** Height above the wheel contact point that the body rotates about (half the mesh height). */
  private readonly pivotY: number;
  /** How far the furthest axle sits from the body's centre, and the wheels' half track: the lean's lever arms. */
  private readonly axle: number;
  private readonly track: number;
  /** How far the body may come down onto a wheel as it leans (leanRoom). */
  private readonly room: number;
  /** The most the body may pitch (rad) before its ends come within NOSE_CLEAR of the road. */
  private readonly noseRoom: number;
  private readonly centre = new THREE.Vector3();
  /** The point the body leans about on its springs: over the centre, at the height of the tyres' tops. */
  private readonly leanAxis: THREE.Vector3;
  private readonly leanTmp = new THREE.Vector3();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly qBody = new THREE.Quaternion();
  private readonly qPlanted = new THREE.Quaternion();
  private readonly qSteer = new THREE.Quaternion();
  private readonly yAxis = new THREE.Vector3(0, 1, 0);
  /** The body on its springs under acceleration, braking, turns and blows (bodyLean.ts). */
  private readonly lean = new BodyLean();
  private readonly leanLimits: LeanLimits;
  private burnt = false;
  /** Wheel rotation, accumulated from this view's own wheel radius. */
  private spin = 0;
  /** Roll a wreck settles at (its sign is picked per vehicle). */
  private wreckRoll = WRECK_ROLL;
  /** The vehicle's dentVersion this view shows (-1: not synced since bind). */
  private dentVersion = -1;
  /** Per-view dented copies of the body and glass geometry, or null while the shared ones are shown. */
  private dentBody: DentedGeometry | null = null;
  private dentGlass: DentedGeometry | null = null;
  private dentExterior: DentedGeometry | null = null;
  /** The dented copy of the shadow body (of the shadow body it was made from), so the shadow shows the dents too. */
  private dentShadow: DentedPoints | null = null;
  /** The vehicle this view shows (null while pooled). */
  vehicle: Vehicle | null = null;
  color = -1;
  /** The body's response to the ground under its wheels (suspension.ts); none without a world to read (tests). */
  suspension: Suspension | null = null;

  constructor(readonly kind: VehicleKind) {
    const a = kindAssets(kind);
    this.kindAssets = a;
    this.rimMaterial = paintedRim(kind) ? steelRimMat : rimMat;
    const s = VEHICLE_SPECS[kind];
    this.body = new THREE.Mesh(a.body, bodyMaterial(0xffffff));
    if (a.model) hideLiningInside(this.body);
    this.cabin = new THREE.Mesh(a.cabin, wholeGlass(kind, false));
    this.exterior = new THREE.Mesh(a.exterior, this.fittings);
    this.exterior.name = 'exterior';
    // (High's interior is the last of the fittings: a camera inside the body draws them without it.)
    hideLiningInside(this.exterior);
    this.exterior.receiveShadow = true;
    this.body.name = 'body';
    this.cabin.name = 'glass';
    this.body.receiveShadow = true;
    this.shadowCaster = new THREE.Mesh(shadowBody(kind, false), shadowOnlyMat);
    this.shadowCaster.name = 'shadow';
    this.shadowCaster.castShadow = true;
    this.shadowCaster.layers.set(SHADOW_LAYER);
    this.group.add(this.body, this.cabin, this.exterior, this.shadowCaster);
    const halfW = s.width / 2;
    // (Warm-up views, never synced, draw it at the origin.)
    this.underHalf.setRGB(halfW, s.length / 2, 0);
    this.underScale.set(halfW + UNDER_REACH, 1, s.length / 2 + UNDER_REACH);
    this.under.makeScale(this.underScale.x, 1, this.underScale.z);
    for (const [front, z] of [[true, a.prof.wheelFront * s.length], [false, a.prof.wheelRear * s.length]] as const) {
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        // Inset so the tyre's outer face stays inside the body outline; the wheel arch shows it.
        pivot.position.set(side * wheelTrack(kind, front), wheelRadius(a.prof, front), z);
        const tire = new THREE.Mesh(front ? a.wheel : a.rearWheel, tireMat);
        const rim = new THREE.Mesh(front ? a.rim : a.rearRim, this.rimMaterial);
        tire.name = 'tire';
        rim.name = 'rim';
        // The alloy face is on the rim's +x side: the right-hand wheels (-x) turn theirs round to face out.
        if (side < 0) rim.rotation.y = Math.PI;
        tire.castShadow = true;
        pivot.add(tire, rim);
        markPart(tire);
        markPart(rim);
        // A heavy vehicle's rear wheels are twinned on High: a second tyre inboard of the first (the same batch draw).
        let inner: THREE.Mesh | null = null;
        if (!front && DUAL_REAR.has(kind)) {
          inner = new THREE.Mesh(a.rearWheel, tireMat);
          inner.name = 'tire-inner';
          inner.position.x = -side * DUAL_OFFSET;
          inner.visible = false;
          pivot.add(inner);
          markPart(inner);
        }
        markPart(pivot);
        this.group.add(pivot);
        // The view's +x is the car's left.
        this.wheels.push({ pivot, tire, rim, inner, front, base: pivot.position.clone(), flat: (front ? 0 : 2) + (side > 0 ? 0 : 1), r: wheelRadius(a.prof, front) });
      }
    }
    // As the body leans, the arch over the furthest axle and the outer track comes down the most.
    this.axle = Math.max(Math.abs(a.prof.wheelFront), Math.abs(a.prof.wheelRear)) * s.length;
    this.track = wheelTrack(kind);
    this.room = leanRoom(kind);
    this.noseRoom = Math.max(NOSE_DROP, a.prof.body[0]![1] - BEVEL - NOSE_CLEAR) / (s.length / 2);
    this.leanLimits = { axle: this.axle, track: this.track, room: this.room, nose: this.noseRoom };
    this.leanAxis = new THREE.Vector3(0, 2 * a.prof.wheelR, 0);
    // The lamp lenses' places (the near version draws them in its fittings; these meshes stand for them in the part
    // batches, in the light glows and in tests). Each has a material of its own: its colour, glow and finish go into the
    // lens batch per instance, and a side's indicator lights its lenses amber there.
    const lensMat = { head: this.headMat, tail: this.tailMat, reverse: this.reverseMat } as const;
    for (const place of lampPlaces(kind, a.prof, a.round, a.lamp, a.reverse, a.model)) {
      const mat = lensMat[place.role].clone();
      const m = new THREE.Mesh(LAMP_LENS, mat);
      m.position.copy(place.position);
      m.quaternion.copy(place.quaternion);
      m.scale.copy(place.scale);
      m.name = 'lamp';
      this.group.add(m);
      this.lamps.push({ mesh: m, mat, broken: false, base: m.position.clone(), head: place.role === 'head', role: place.role, id: place.id, side: place.side });
    }
    this.fittings.polygonOffsetFactor = farFittingsMat.polygonOffsetFactor;
    this.fittings.polygonOffsetUnits = farFittingsMat.polygonOffsetUnits;
    for (const l of this.lamps) {
      this.lampMeshes.add(l.mesh);
      this.attached.push({ obj: l.mesh, base: l.base });
      markPart(l.mesh);
      this.shapedParts.push(l.mesh);
    }
    if (s.police) {
      // Emissive colours set by sync() (SIREN).
      const red = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0x000000, emissiveIntensity: 1, roughness: 0.3 });
      const blue = new THREE.MeshStandardMaterial({ color: 0x000040, emissive: 0x000000, emissiveIntensity: 1, roughness: 0.3 });
      this.sirenRed = red;
      this.sirenBlue = blue;
      // The cruiser's bar stands on its painted roof panel (see addRoof).
      const armoured = kind === 'swat' ? (a.model ? SWAT_BAR : { y: 0.95 * s.height, z: 0.3 * s.length }) : null;
      const roofY = armoured ? armoured.y : roofTop(kind);
      const barZ = armoured ? armoured.z : -0.1 * s.length;
      const base = new THREE.Mesh(sharedBox(s.width * 0.7, 0.08, 0.32), barBaseMat);
      base.position.set(0, roofY + 0.04, barZ);
      const r = new THREE.Mesh(sharedBox(s.width * 0.32, 0.14, 0.28), red);
      r.position.set(s.width * 0.18, roofY + 0.14, barZ);
      const b = new THREE.Mesh(sharedBox(s.width * 0.32, 0.14, 0.28), blue);
      b.position.set(-s.width * 0.18, roofY + 0.14, barZ);
      // A dark divider between the lenses and a cap on each end, so the bar reads as one housing with two lenses in it
      // (in the base's batch).
      const frame = [new THREE.Mesh(sharedBox(0.05, 0.15, 0.3), barBaseMat), ...[-1, 1].map(() => new THREE.Mesh(sharedBox(0.035, 0.16, 0.31), barBaseMat))];
      frame[0]!.position.set(0, roofY + 0.135, barZ);
      frame[1]!.position.set(-(s.width * 0.35 - 0.0175), roofY + 0.14, barZ);
      frame[2]!.position.set(s.width * 0.35 - 0.0175, roofY + 0.14, barZ);
      this.group.add(base, r, b, ...frame);
      this.sirenSets.base = { red: r, blue: b };
      for (const m of [base, r, b, ...frame]) {
        this.attached.push({ obj: m, base: m.position.clone() });
        this.livery.push({ mesh: m, mat: m.material as THREE.Material });
        this.tierOf.set(m, false);
      }
      if (kind === 'police') {
        // White doors livery stripe.
        const geo = stripeGeometry(kind).clone();
        const stripe = new THREE.Mesh(geo, stripeMat);
        stripe.name = 'livery';
        this.group.add(stripe);
        this.stripe = { geo, base: Float32Array.from(geo.getAttribute('position').array), baseNormal: Float32Array.from(geo.getAttribute('normal').array), mesh: stripe };
        this.livery.push({ mesh: stripe, mat: stripe.material as THREE.Material });
        // (Drawn with the lamp lenses, one batch for every sheriff's car.)
        const star = new THREE.Mesh(starGeometry(kind), starMat);
        star.name = 'livery';
        star.visible = false;
        this.group.add(star);
        this.star = star;
        this.attached.push({ obj: star, base: star.position.clone() });
        this.livery.push({ mesh: star, mat: starMat });
        markPart(star);
        this.shapedParts.push(star);
      }
    }
    if (kind === 'taxi') {
      const sign = new THREE.Mesh(taxiBox, taxiSignMat);
      sign.position.set(0, roofTop(kind) + 0.11, -0.08 * s.length);
      this.group.add(sign);
      this.attached.push({ obj: sign, base: sign.position.clone() });
      this.livery.push({ mesh: sign, mat: taxiSignMat });
    }
    // The service vehicles' gear (spec data) are plain boxes too, so the loop below batches them.
    const flashBase: THREE.MeshStandardMaterial[] = [];
    // (An authored body carries its ladder, stripes and lamps itself, or in ownGear.)
    const own = a.model ? ownGear(kind) : null;
    for (const gear of s.gear ?? []) {
      if (own && gearReplaced(kind, gear)) continue;
      const mat = new THREE.MeshStandardMaterial({ color: gear.color, emissive: gear.emissive ?? 0x000000, emissiveIntensity: gear.emissive === undefined ? 0 : 1.6, roughness: 0.4, metalness: 0.3 });
      if (kind === 'tractor') this.beacon = mat;
      else if (gear.emissive !== undefined) flashBase.push(mat);
      const m = new THREE.Mesh(new THREE.BoxGeometry(...gear.size), mat);
      m.position.set(...gear.at);
      m.castShadow = true;
      this.group.add(m);
      this.attached.push({ obj: m, base: m.position.clone() });
      this.livery.push({ mesh: m, mat });
      if (gearReplaced(kind, gear)) this.tierOf.set(m, false);
    }
    if (hasGearDetail(kind)) this.addDetailGear(kind, a, flashBase, own);
    if (kind === 'tractor') {
      // The orange SLOW MOVING VEHICLE triangle in its red border, on the back of the cab under the rear window, drawn
      // with the lamp lenses (one batch per shape).
      const rb = a.prof.cabin[3]!;
      for (const [geo, mat, back] of [[SMV_BORDER, smvBorderMat, 0.02], [SMV_FACE, smvFaceMat, 0.03]] as const) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(0, rb[1] + 0.3, rb[0] - back);
        m.name = 'smv';
        this.group.add(m);
        this.attached.push({ obj: m, base: m.position.clone() });
        this.livery.push({ mesh: m, mat });
        markPart(m);
        this.shapedParts.push(m);
      }
    }
    // Every box part but the stripe (bent per car with its dents) is drawn through the part batches.
    for (const o of this.group.children) {
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.BoxGeometry && o !== this.stripe?.mesh) {
        markPart(o);
        // addBox replaces the geometry and its UVs with a unit cube.
        if (o.geometry === taxiBox) this.shapedParts.push(o);
        else this.boxParts.push(o);
      }
    }
    this.group.rotation.order = 'YXZ';
    // Never moved within the car: their local matrices stay identity.
    for (const m of [this.body, this.cabin, this.exterior, this.shadowCaster, this.stripe?.mesh]) if (m) m.matrixAutoUpdate = false;
    // Includes roof gear (light bar, taxi sign), so a car on its roof rests on it.
    this.pivotY = new THREE.Box3().setFromObject(this.group).max.y / 2;
    // three's walk of the scene recomposes no matrix of a car's own: the group is placed by sync (place), its wheels by
    // sync too (animate), and the parts dents move (lamps, roof gear) where they move them (applyDents, restoreShape);
    // the rest never move. (Of a street's 3,500 objects 2,300 did not move, about 1,300 of them parts of cars: the walk went
    // from 0.17 to 0.07 ms.)
    this.group.traverse((o) => {
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    });
    this.ensureDetail();
  }

  /** The detailed roof gear and livery of a kind (vehicleService.gearPieces), drawn near on High in place of the base gear. */
  private addDetailGear(kind: VehicleKind, a: KindAssets, flashBase: THREE.MeshStandardMaterial[], own: GearPiece[] | null): void {
    const s = VEHICLE_SPECS[kind];
    const prof = hasDetail(kind) ? detailProfile(kind) : a.prof;
    const roof = kind === 'swat' ? topAt(prof.body, 0.3 * s.length) + BEVEL - 0.01 : roofTop(kind);
    const pieces = own ?? gearPieces(kind, { ...prof, paneOut: BEVEL + GLASS_LIFT }, roof);
    // (An authored vehicle's gear is the same near and far, on every tier; a police bar has a plain version in the batches.)
    const always = own !== null && !s.police;
    if (pieces.some((p) => p.role.startsWith('flash')) || flashBase.length > 0) {
      const lens = (c: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: c, emissive: 0x000000, emissiveIntensity: 1, roughness: 0.3 });
      this.flash = { a: lens(0x400000), b: lens(0x400000), white: lens(0x9a9a9a), base: flashBase, glow: null };
    }
    if (pieces.some((p) => p.role === 'cabinLight')) this.cabinLight = new THREE.MeshStandardMaterial({ color: 0xe8e4d8, emissive: 0xfff0d0, emissiveIntensity: 0, roughness: 0.5 });
    const reds: THREE.Mesh[] = [];
    const blues: THREE.Mesh[] = [];
    for (const piece of pieces) {
      const mat = this.gearMaterial(piece.role);
      const m = new THREE.Mesh(piece.shape === 'box' ? sharedBox(...piece.size) : piece.shape === 'lens' ? LAMP_LENS : piece.shape, mat);
      if (piece.shape === 'lens') m.scale.set(...piece.size);
      m.position.set(...piece.at);
      if (piece.turn) m.rotation.set(...piece.turn);
      m.name = 'gear';
      m.visible = always;
      this.group.add(m);
      this.attached.push({ obj: m, base: m.position.clone() });
      if (!always) this.tierOf.set(m, true);
      const lens = piece.role === 'sirenRed' || piece.role === 'sirenBlue' || piece.role === 'clear' || piece.role.startsWith('flash');
      if (lens) this.gearLenses.push({ mesh: m, mat, base: m.position.clone(), broken: false });
      else this.livery.push({ mesh: m, mat });
      // (Boxes join the box parts with the rest at the end of the constructor.)
      if (piece.shape !== 'box') {
        markPart(m);
        this.shapedParts.push(m);
      }
      if (piece.role === 'sign') this.signs.push(m);
      if (piece.role === 'sirenRed') reds.push(m);
      if (piece.role === 'sirenBlue') blues.push(m);
      if (piece.role === 'flashRedA' && this.flash && !this.flash.glow) this.flash.glow = m;
    }
    if (reds.length > 0 && blues.length > 0) this.sirenSets.detail = { red: reds[reds.length >> 1]!, blue: blues[blues.length >> 1]! };
  }

  private gearMaterial(role: GearRole): THREE.Material {
    switch (role) {
      case 'housing':
        return barBaseMat;
      case 'sirenRed':
        return this.sirenRed!;
      case 'sirenBlue':
        return this.sirenBlue!;
      case 'flashRedA':
        return this.flash!.a;
      case 'flashRedB':
        return this.flash!.b;
      case 'flashWhite':
        return this.flash!.white;
      case 'cabinLight':
        return this.cabinLight!;
      case 'sign':
        return routeMaterial(0);
      default:
        return GEAR_MATS[role]!;
    }
  }

  /** Centre of the visible hubcap and the socket's direction into it.
   * Follow the steering pivot (including a puncture), before the rim spins. */
  wheelHub(index: number, hub: THREE.Vector3, inward: THREE.Vector3): boolean {
    const wheel = this.wheels.find((w) => w.flat === index);
    if (!wheel) return false;
    const side = index % 2 ? -1 : 1;
    const wide = !wheel.front && this.kindAssets.prof.rearR !== undefined;
    const offset = TYRE_HALF * (wide ? REAR_TYRE_BROAD : 1);
    hub.set(side * offset, 0, 0).applyMatrix4(wheel.pivot.matrix).applyMatrix4(this.group.matrix);
    inward.set(-side, 0, 0).transformDirection(wheel.pivot.matrix).transformDirection(this.group.matrix);
    return true;
  }

  bind(v: Vehicle): void {
    // The bus shows its route (the same for a vehicle every run).
    if (this.signs.length > 0) {
      const mat = routeMaterial(inStreetcar(v) ? STREETCAR_SIGN : v.cedarLoop ? CEDAR_SIGN : routeOf(v.id));
      for (const m of this.signs) {
        m.material = mat;
        if (this.kind === 'bus' && m.position.z < -4) {
          m.scale.setScalar(v.cedarLoop ? 1.6 : 1);
          m.updateMatrix();
        }
      }
      for (const l of this.livery) if (this.signs.includes(l.mesh)) l.mat = mat;
    }
    this.restoreShape();
    this.setBurnt(false);
    this.color = -1;
    this.lean.reset(v);
    this.suspension?.reset();
    this.susX = this.susZ = this.susUp = 0;
    this.spin = 0;
    this.wreckRoll = (Math.imul(v.id, 0x9e3779b1) >>> 16) & 1 ? WRECK_ROLL : -WRECK_ROLL;
    this.vehicle = v;
    this.lit = { lights: false, siren: null };
    this.signals.reset();
    setPlate(this.fittings, plateText(v.id));
    // (Animated whole at its first sync.)
    this.idle = null;
    this.drawnSync = this.syncs;
    this.group.visible = true;
    // Taken as it is at the first sync (not faded in).
    this.underLevel = -1;
  }

  /** Hands the view back to the pool: frees its dented geometry. */
  release(): void {
    this.restoreShape();
    this.direct.length = 0;
    // (Whole and clean for whoever draws it next.)
    this.body.material = bodyMaterial(0xffffff, 0, this.rich);
    this.cabin.material = wholeGlass(this.kind, this.rich);
    this.tyreTint.setScalar(1);
    this.rimTint.setScalar(1);
    this.farDirt = 0;
    this.vehicle = null;
    this.lead = null;
    this.doorsWanted = false;
    this.group.visible = false;
  }

  /** Head lamps that still work (0-2): smashed or burnt ones are dark. */
  get headLamps(): number {
    if (this.burnt) return 0;
    let n = 0;
    for (const l of this.lamps) if (l.head && !l.broken) n++;
    return n;
  }

  /** A streetcar's section: whether its door is to stand open, and the front section, whose lamps and signals the rear ones show. */
  doorsWanted = false;
  lead: Vehicle | null = null;

  /** Whether the head and running tail lamps were lit at the last sync. */
  get lightsOn(): boolean {
    return this.lit.lights;
  }

  /**
   * Writes the glows of the lamps lit at the last sync into `out` from index `n` (reusing its entries) and returns the
   * new count: head and tail lamps with the lights on, brake lamps while braking, reverse lamps while reversing and the
   * light bar's lit lens. Smashed lamps and wrecks have none. World positions come from the transform sync set.
   */
  lampWorldPositions(out: LampGlow[], n = 0): number {
    const v = this.vehicle;
    if (!v || v.destroyed || this.burnt) return n;
    const m = this.group.matrix;
    const e = m.elements;
    // The body's forward axis (local +z), flattened.
    const fl = Math.hypot(e[8]!, e[10]!) || 1;
    const fx = e[8]! / fl;
    const fz = e[10]! / fl;
    const add = (obj: THREE.Object3D, kind: LampGlow['kind'], dir: number): void => {
      const p = this.lampTmp.copy(obj.position).applyMatrix4(m);
      const g = out[n] ?? (out[n] = { kind, x: 0, y: 0, z: 0, fx: 0, fz: 0 });
      g.kind = kind;
      g.x = p.x;
      g.y = p.y;
      g.z = p.z;
      g.fx = fx * dir;
      g.fz = fz * dir;
      n++;
    };
    const lights = this.lit.lights;
    for (const l of this.lamps) {
      if (l.broken) continue;
      if (l.role === 'head') {
        if (lights) {
          add(l.mesh, 'head', 1);
          const g = out[n - 1]!;
          g.halfW = l.mesh.scale.x / 2;
          g.halfH = l.mesh.scale.y / 2;
          g.tint = HALOGEN.has(this.kind) ? HEAD_WARM : HEAD_COOL;
        }
      } else if (l.role === 'tail') {
        if (v.braking) add(l.mesh, 'brake', -1);
        else if (lights) add(l.mesh, 'tail', -1);
      } else if (v.reversing && v.driver) {
        add(l.mesh, 'reverse', -1);
        const g = out[n - 1]!;
        g.halfW = l.mesh.scale.x / 2;
        g.halfH = l.mesh.scale.y / 2;
      }
    }
    const lens = this.sirenLenses;
    if (lens && this.lit.siren) add(this.lit.siren === 'red' ? lens.red : lens.blue, this.lit.siren === 'red' ? 'sirenRed' : 'sirenBlue', 0);
    else if (this.flash?.glow && this.lit.siren === 'red') add(this.flash.glow, 'sirenRed', 0);
    return n;
  }

  /** Whether a far version is drawn (setDistant). */
  get isDistant(): boolean {
    return this.distant !== false;
  }

  /**
   * The far body casts the car's shadow. Its glass, fittings and livery join the wheels and lamps in the part batches, drawn from the
   * kind's undented geometry, so nothing but those small dents and the shadow's glass and tyres changes at the switch.
   * `coarse` (software GPUs) instead merges a low-poly body, dark glass and wheels into one mesh, with only the lamps and
   * roof gear batched.
   */
  setDistant(distant: boolean, coarse = false): void {
    const mode = distant ? (coarse ? 'coarse' : 'far') : false;
    if (mode === this.distant) return;
    this.shutDoors();
    if (mode === 'coarse' && !this.distantMesh && this.kindAssets.model) {
      // An imported body: its unrefined paint (with its painted stripe) and trim, dark glass and the wheels in one mesh.
      const a = kindAssets(this.kind, true);
      const s = VEHICLE_SPECS[this.kind];
      const parts = [a.body, shaded(a.cabin, 0.1)];
      for (const front of [true, false]) {
        const z = (front ? a.prof.wheelFront : a.prof.wheelRear) * s.length;
        for (const side of [-1, 1]) {
          const w = shaded(front ? a.wheel : a.rearWheel, 0.055);
          w.applyMatrix4(new THREE.Matrix4().makeTranslation(side * wheelTrack(this.kind, front), wheelRadius(a.prof, front), z));
          parts.push(w);
        }
      }
      const g = mergeGeometries(parts)!;
      g.computeBoundingBox();
      g.computeBoundingSphere();
      this.distantMesh = new THREE.Mesh(g, this.body.material);
      this.distantMesh.name = 'distant-vehicle';
      this.distantMesh.castShadow = true;
      this.distantMesh.receiveShadow = true;
      this.distantMesh.matrixAutoUpdate = false;
      this.group.add(this.distantMesh);
    }
    if (mode === 'coarse' && !this.distantMesh) {
      const a = kindAssets(this.kind, true);
      const b = new GeoBuilder();
      const m = new THREE.Matrix4();
      b.geometry(a.body, m, 1);
      b.geometry(a.cabin, m, 0.1);
      const s = VEHICLE_SPECS[this.kind];
      for (const front of [true, false]) {
        const z = (front ? a.prof.wheelFront : a.prof.wheelRear) * s.length;
        for (const side of [-1, 1]) {
          m.makeTranslation(side * wheelTrack(this.kind, front), wheelRadius(a.prof, front), z);
          b.geometry(front ? a.wheel : a.rearWheel, m, 0.055);
        }
      }
      this.distantMesh = new THREE.Mesh(b.build(), this.body.material);
      this.distantMesh.name = 'distant-vehicle';
      this.distantMesh.castShadow = true;
      this.distantMesh.receiveShadow = true;
      this.distantMesh.matrixAutoUpdate = false;
      this.group.add(this.distantMesh);
    }
    this.distant = mode;
    this.ensureDetail();
    this.applyVisibility();
  }

  /** Draws an authored car's closest level (the player's own car, and on High those a few steps away). */
  setClose(close: boolean): void {
    if (close === this.close) return;
    this.close = close;
    this.ensureDetail();
  }

  get isClose(): boolean {
    return this.close;
  }

  /** Shows the near or a far version, and what a burnt-out wreck has lost. */
  private applyVisibility(): void {
    const near = this.distant === false;
    const coarse = this.distant === 'coarse';
    // A dented far car draws its own bent body and fittings (the batches' are undented).
    const bent = this.distant === 'far' && this.dentBody !== null;
    // Route 99's wrap occupies most of the body. The generic far batch
    // carries only a tint, so keep that paint while the fittings simplify.
    this.body.visible = near || bent || (!coarse && !!this.vehicle?.cedarLoop);
    this.body.castShadow = this.distant === 'far';
    this.exterior.visible = near || bent;
    // (A fading view keeps the fade copy it wears.)
    if (!this.fadeState) {
      this.exterior.material = this.burnt ? burntMat : this.fittings;
      // (Drawn at a far car's distance, its fittings take the far ones' polygon offset.)
      this.fittings.polygonOffset = bent;
    }
    this.cabin.visible = near && !this.burnt;
    if (this.inside) this.inside.visible = near && !this.burnt;
    this.shadowCaster.visible = near;
    this.syncShadow();
    if (this.stripe) this.stripe.mesh.visible = near || bent;
    if (this.star) this.star.visible = this.sheriff;
    for (const w of this.wheels) {
      w.pivot.visible = !coarse;
      w.tire.visible = !this.burnt;
      if (w.inner) w.inner.visible = !this.burnt && this.detailed;
    }
    if (this.distantMesh) {
      this.distantMesh.visible = coarse;
      this.distantMesh.material = this.body.material;
    }
  }

  /** The shadow caster's geometry: the kind's shadow body, or while the body is dented a copy bent by the same dents. */
  private syncShadow(): void {
    const src = shadowBody(this.kind, this.burnt);
    const dents = this.dentBody ? this.vehicle?.dents : undefined;
    if (!dents || dents.length === 0) {
      this.dentShadow?.dispose();
      this.dentShadow = null;
      this.shadowCaster.geometry = src;
      return;
    }
    if (this.dentShadow?.source !== src) {
      this.dentShadow?.dispose();
      this.dentShadow = new DentedPoints(src);
    }
    this.dentShadow.update(dents, this.rich);
    this.shadowCaster.geometry = this.dentShadow.geometry;
  }

  /** The doors that stand open (carDoors.ts). */
  private open: OpenDoors | null = null;

  /**
   * Opens the doors listed (`k` 0 front, 1 rear; `side` +1 the car's left; `angle` rad) and shuts the others: the caller
   * says so each frame while any is open. Nothing opens on a car without such doors or drawn too simply for them.
   */
  setDoors(list: ReadonlyArray<{ readonly k: number; readonly side: 1 | -1; readonly angle: number }>): void {
    if (inStreetcar({ kind: this.kind })) {
      // (Its leaves are drawn with its bellows: streetcarParts.ts.)
      this.doorsWanted = list.length > 0;
      return;
    }
    if (this.vehicle && list.some((d) => d.k === 0)) {
      // A door knocked loose is pulled open as it hangs; one that is gone leaves its hole.
      const w = wearFor(this.vehicle);
      if (w.sidesOpen) {
        for (const d of list) if (d.k === 0) w.pulled[d.side > 0 ? PANEL.doorL : PANEL.doorR] = d.angle;
        list = list.filter((d) => d.k !== 0 || w.panel[d.side > 0 ? PANEL.doorL : PANEL.doorR] === LOOSE.fast);
      }
    }
    let key = '';
    for (const d of list) key += `${d.k}${d.side}`;
    if (this.open && this.open.key !== key) this.shutDoors();
    if (!list.length) return;
    if (!this.open) {
      const model = this.kindAssets.model;
      if (!model || this.distant !== false || this.burnt || this.fadeState) return;
      this.hang(key, list.map((d) => doorKit(model, d.k, d.side)));
    }
    const o = this.open!;
    for (let i = 0; i < list.length; i++) {
      const d = o.doors[i];
      if (!d) continue;
      for (const m of d.meshes) {
        m.material = m.userData.like.material;
        m.visible = m.userData.like.visible;
      }
      const { side, angle } = list[i]!;
      const { hingeX, hingeZ, turn, wide } = d.kit.place;
      let swing = angle;
      let slide = 0;
      if (this.kind === 'bus') {
        // The two leaves swing out and slide apart clear of the grab rail. The bottom tread
        // stows under the aisle as they shut, on the same pneumatic stroke.
        const stroke = smoothstep(0, wide, angle);
        swing = wide * stroke;
        slide = turn * BUS_SLIDE * stroke;
        if (turn < 0) {
          d.frame.matrix.makeTranslation(0.27 * (1 - stroke), 0.095 * (1 - stroke), 0);
          d.frame.matrixWorldNeedsUpdate = true;
        }
      }
      d.group.matrix.makeRotationY(-side * turn * swing).setPosition(side * hingeX, 0, hingeZ + slide).multiply(this.partTmp.makeTranslation(-side * hingeX, 0, -hingeZ));
      d.group.matrixWorldNeedsUpdate = true;
    }
  }

  private hang(key: string, kits: ReadonlyArray<DoorKit | null>): void {
    const dents = this.vehicle?.dents ?? [];
    const o: OpenDoors = { key, own: [], doors: [] };
    const part = (g: THREE.BufferGeometry, to: THREE.Object3D, like: THREE.Mesh): THREE.Mesh => {
      const m = new THREE.Mesh(g, like.material);
      m.name = 'door';
      m.matrixAutoUpdate = false;
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.renderOrder = like.renderOrder;
      m.userData.like = like;
      to.add(m);
      return m;
    };
    // (The pieces built for the door are bent with the skin they meet.)
    const bent = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
      if (dents.length === 0) return g;
      const c = g.clone();
      displace(g.getAttribute('position').array, c.getAttribute('position').array as Float32Array, dents, this.rich);
      return c;
    };
    const a = this.kindAssets;
    const meshes: Array<readonly [THREE.Mesh, THREE.BufferGeometry, 'skin' | 'fittings' | 'glass']> = [[this.body, a.body, 'skin'], [this.exterior, a.exterior, 'fittings'], [this.cabin, a.cabin, 'glass']];
    if (this.stripe) meshes.push([this.stripe.mesh, stripeGeometry(this.kind), 'skin']);
    const have = kits.filter((k): k is DoorKit => k !== null);
    for (const kit of kits) {
      if (!kit) {
        o.doors.push(null);
        continue;
      }
      const group = new THREE.Group();
      group.name = 'door';
      group.matrixAutoUpdate = false;
      const list: THREE.Mesh[] = [];
      for (const [mesh, source, role] of meshes) {
        const cut = kit.cut(source, role);
        const m = part(viewOf(mesh.geometry, cut.door, cut.liner), group, mesh);
        hideLiningInside(m);
        list.push(m);
      }
      // (Its panel throws its own shadow; the car's shadow body stays shut.)
      list[0]!.castShadow = true;
      const trim = this.kind === 'bus' ? this.exterior : this.body;
      const rim = part(bent(kit.rim), group, trim);
      const frame = part(bent(kit.frame), this.group, trim);
      this.group.add(group);
      list.push(rim, frame);
      o.doors.push({ kit, group, meshes: list, rim, frame });
    }
    if (have.length) {
      for (const [mesh, source, role] of meshes) {
        const rest = without(source, have.map((k) => k.cut(source, role).door));
        o.own.push({ mesh, geometry: mesh.geometry });
        mesh.geometry = viewOf(mesh.geometry, rest.index, rest.liner);
      }
    }
    this.open = o;
  }

  /** Shuts the open doors at once: the car's meshes whole again. */
  private shutDoors(): void {
    const o = this.open;
    if (!o) return;
    this.open = null;
    for (const h of o.own) {
      dropView(h.mesh.geometry);
      h.mesh.geometry = h.geometry;
    }
    for (const d of o.doors) {
      if (!d) continue;
      for (const m of d.meshes) if (m !== d.rim && m !== d.frame) dropView(m.geometry);
      if (d.rim.geometry !== d.kit.rim) d.rim.geometry.dispose();
      if (d.frame.geometry !== d.kit.frame) d.frame.geometry.dispose();
      this.group.remove(d.group, d.frame);
    }
  }

  /** Where door `k` is in the car's frame (its left one's), or null when this car has none. */
  doorPlace(k: number): DoorPlace | null {
    const model = this.kindAssets.model;
    return model ? (doorKit(model, k, this.kind === 'bus' ? -1 : 1)?.place ?? null) : null;
  }

  /**
   * Adds this car's tyres, rims, lamps, roof gear and the shade under it to the shared part batches, placed by the
   * transform the last sync set; the far version adds its glass, fittings and livery too (the coarse one has its wheels
   * merged in).
   */
  drawParts(batches: VehiclePartBatches): void {
    this.ensureDetail();
    this.catchUp();
    this.drawnSync = this.syncs;
    const m = this.group.matrix;
    const fade = this.fadeLeft;
    if (this.underLevel > 0.02) batches.add(UNDER_GEOMETRY, underShadeMat, this.under, UNDER_STYLE, this.underHalf, fade * this.underLevel);
    if (this.distant !== 'coarse') {
      const eye = batches.eye;
      const away = eye ? (m.elements[12]! - eye.x) ** 2 + (m.elements[14]! - eye.z) ** 2 : 0;
      const light = away > WHEEL_RANGE * WHEEL_RANGE ? this.kindAssets.farWheel : null;
      for (const w of this.wheels) {
        const pm = this.partTmp.multiplyMatrices(m, w.pivot.matrix);
        if (light) {
          if (w.tire.visible) batches.add(light.tyre, w.tire.material as THREE.Material, this.partTmp2.multiplyMatrices(pm, w.tire.matrix), WHEEL, this.tyreTint, fade);
          if (w.rim.visible) batches.add(light.rim, w.rim.material as THREE.Material, this.partTmp2.multiplyMatrices(pm, w.rim.matrix), WHEEL, this.rimTint, fade);
          continue;
        }
        this.addWheelPart(batches, pm, w.tire, this.tyreTint, fade);
        this.addWheelPart(batches, pm, w.rim, this.rimTint, fade);
        if (w.inner) this.addWheelPart(batches, pm, w.inner, this.rimTint, fade);
      }
    }
    if (this.distant === 'far') {
      const a = this.kindAssets;
      // An undented body joins its kind's batch (the dented one draws itself, see applyVisibility).
      if (!this.body.visible) {
        const paint = this.body.material as THREE.MeshStandardMaterial;
        if (this.burnt) batches.add(a.farBody, burntMat, m, FAR_BODY, undefined, fade);
        else batches.add(a.farBody, farPaintMat, m, FAR_PAINT, this.farDirt > 0.02 ? this.farTint.copy(paint.color).lerp(this.dirtTint, this.farDirt) : paint.color, fade);
      }
      // (High's glass wants its near geometry's shade band: far, the plain glass.)
      const glass = this.kindAssets.model ? glassMat : (this.cabin.material as THREE.Material);
      if (!this.burnt) batches.add(a.farCabin, glass, m, PLAIN, undefined, fade);
      if (!this.exterior.visible) {
        // The near fittings on a far car near the eye (the drive-in's) on High, the far ones otherwise.
        const eye = batches.eye;
        const close = richDetail && eye !== null && (m.elements[12]! - eye.x) ** 2 + (m.elements[14]! - eye.z) ** 2 < NEAR_TRIM_RANGE * NEAR_TRIM_RANGE;
        batches.add(close ? a.exterior : a.farExterior, this.burnt ? burntMat : farFittingsMat, m, FAR_FITTINGS, undefined, fade);
      }
      if (this.stripe && !this.stripe.mesh.visible) batches.add(stripeGeometry(this.kind), this.stripe.mesh.material as THREE.Material, m, PLAIN, undefined, fade);
    }
    for (const p of this.boxParts) {
      if (!p.visible) continue;
      const g = (p.geometry as THREE.BoxGeometry).parameters;
      batches.addBox(p.material as THREE.Material, this.partTmp.multiplyMatrices(m, p.matrix), g.width, g.height, g.depth, fade);
    }
    // (While the car draws its own fittings, its lenses are in them.)
    const lensesOwn = this.exterior.visible;
    for (const p of this.shapedParts) {
      if (!p.visible || (lensesOwn && this.lampMeshes.has(p))) continue;
      batches.addShaped(p.geometry, p.material as THREE.Material, this.partTmp.multiplyMatrices(m, p.matrix), fade);
    }
  }

  /** Whether the view is fading out (beginFade). */
  get fading(): boolean {
    return this.fadeState !== null;
  }

  /**
   * Starts fading the view out where it is (its vehicle was removed in view), in the version it was drawn in (near or
   * far): every mesh it draws itself takes a hashed-alpha copy of its material (glass a see-through one), and the shadow
   * body a hashed-alpha depth material, so the car and its shadow dissolve together. Its parts stay in the shared part
   * batches, fading per instance, so the fade adds no draws. setFade sets how much is left.
   */
  beginFade(): void {
    if (this.fadeState) return;
    this.shutDoors();
    const entries: FadeEntry[] = [];
    const depth = new THREE.MeshDepthMaterial({ alphaHash: true });
    this.group.traverse((o) => {
      // Hidden meshes keep their materials: the far version's batched glass and fittings are drawn with those.
      if (!(o instanceof THREE.Mesh) || !o.visible || o.userData.batched || o === this.shadowCaster || Array.isArray(o.material)) return;
      const material = o.material as THREE.Material;
      const clone = fadeMaterial(material);
      entries.push({ mesh: o, material, clone, opacity: material.opacity });
      o.material = clone;
      // A far car's own caster (a dented or coarse body) fades its shadow too.
      if (o.castShadow) o.customDepthMaterial = depth;
    });
    this.shadowCaster.customDepthMaterial = depth;
    this.fadeState = { entries, depth };
    this.fadeLeft = 1;
  }

  /** How much of a fading view is left (1 whole .. 0 gone). */
  setFade(f: number): void {
    const s = this.fadeState;
    if (!s) return;
    for (const e of s.entries) e.clone.opacity = e.clone.transparent ? e.opacity * f : f;
    s.depth.opacity = f;
    this.fadeLeft = f;
    this.group.visible = f > 0;
  }

  /** Ends a fade: the view's own materials come back. Returns the fade materials for the caller to dispose. */
  endFade(): THREE.Material[] {
    const s = this.fadeState;
    if (!s) return [];
    for (const e of s.entries) {
      e.mesh.material = e.material;
      if (e.mesh.customDepthMaterial === s.depth) e.mesh.customDepthMaterial = undefined;
    }
    this.shadowCaster.customDepthMaterial = undefined;
    this.fadeState = null;
    this.fadeLeft = 1;
    return [...s.entries.map((e) => e.clone), s.depth];
  }

  /**
   * Wheels, lamps and gear already draw through VehiclePartBatches. Leave them out of the
   * matrix, shadow and colour walks, preserving visibility, parents and order. Refill the
   * list each frame so opening doors and swapped detail meshes join immediately.
   */
  hideParts(hidden: boolean): void {
    if (hidden) {
      let n = 0;
      for (const child of this.model) if (!child.userData.batched) this.direct[n++] = child;
      this.direct.length = n;
    }
    this.group.children = hidden ? this.direct : this.model;
  }

  private addWheelPart(batches: VehiclePartBatches, pivot: THREE.Matrix4, part: THREE.Mesh, tint: THREE.Color, fade: number): void {
    if (!part.visible) return;
    batches.add(part.geometry, part.material as THREE.Material, this.partTmp2.multiplyMatrices(pivot, part.matrix), WHEEL, tint, fade);
  }

  /** Back to the kind's shared, undamaged geometry and working lamps. */
  private restoreShape(): void {
    this.shutDoors();
    if (this.dentBody) {
      this.body.geometry = this.kindAssets.body;
      this.dentBody.dispose();
      this.dentBody = null;
    }
    if (this.dentGlass) {
      this.cabin.geometry = this.kindAssets.cabin;
      this.dentGlass.dispose();
      this.dentGlass = null;
    }
    if (this.dentExterior) {
      this.exterior.geometry = this.kindAssets.exterior;
      this.dentExterior.dispose();
      this.dentExterior = null;
    }
    for (const a of this.attached) {
      a.obj.position.copy(a.base);
      a.obj.updateMatrix();
    }
    if (this.stripe && this.stripeBent) {
      const pos = this.stripe.geo.getAttribute('position') as THREE.BufferAttribute;
      (pos.array as Float32Array).set(this.stripe.base);
      pos.needsUpdate = true;
      const nor = this.stripe.geo.getAttribute('normal') as THREE.BufferAttribute;
      (nor.array as Float32Array).set(this.stripe.baseNormal);
      nor.needsUpdate = true;
      this.stripeBent = false;
    }
    for (const l of this.lamps) l.broken = false;
    for (const g of this.gearLenses) g.broken = false;
    if (this.inside) {
      this.group.remove(this.inside);
      this.inside = null;
      this.dentInside?.dispose();
      this.dentInside = null;
    }
    this.dentVersion = -1;
    this.wearShown = -1;
    this.applyLampMaterials();
    this.applyVisibility();
  }

  /** Whether the stripe's geometry is bent (restoreShape puts it back). */
  private stripeBent = false;

  /**
   * Shows the vehicle's dents: displaced per-view copies of the body and glass, the lamps, roof gear and livery carried
   * along with the metal, and the lamps a dent reaches smashed (how far one reaches grows with its depth).
   */
  private applyDents(v: Vehicle): void {
    this.shutDoors();
    if (v.dents.length === 0) {
      this.restoreShape();
      this.dentVersion = v.dentVersion;
      return;
    }
    this.dentVersion = v.dentVersion;
    const a = this.kindAssets;
    if (!this.dentBody) {
      this.dentBody = new DentedGeometry(a.body, true, true);
      this.body.geometry = this.dentBody.geometry;
    }
    this.dentBody.update(v.dents, this.rich);
    if (!this.dentExterior) {
      this.dentExterior = new DentedGeometry(a.exterior);
      this.exterior.geometry = this.dentExterior.geometry;
    }
    this.dentExterior.update(v.dents, this.rich);
    // The glass is copied only once a dent reaches it (most crashes stay below the windows).
    if (!this.dentGlass && v.dents.some((d) => reaches(d, a.cabin))) {
      this.dentGlass = new DentedGeometry(a.cabin);
      this.cabin.geometry = this.dentGlass.geometry;
    }
    this.dentGlass?.update(v.dents, this.rich);
    // Parts on the body move with the metal under them.
    const p3 = new Float32Array(3);
    for (const part of this.attached) {
      displace([part.base.x, part.base.y, part.base.z], p3, v.dents, this.rich);
      part.obj.position.set(p3[0]!, p3[1]!, p3[2]!);
      part.obj.updateMatrix();
    }
    if (this.stripe) {
      const pos = this.stripe.geo.getAttribute('position') as THREE.BufferAttribute;
      displace(this.stripe.base, pos.array as Float32Array, v.dents, this.rich);
      pos.needsUpdate = true;
      const nor = this.stripe.geo.getAttribute('normal') as THREE.BufferAttribute;
      bendNormals(this.stripe.base, this.stripe.baseNormal, nor.array as Float32Array, v.dents, this.rich);
      nor.needsUpdate = true;
      this.stripeBent = true;
    }
    for (const l of [...this.lamps, ...this.gearLenses]) {
      const p = l.base;
      l.broken = v.dents.some((d) => Math.hypot(p.x - d.lx, p.y - d.ly, p.z - d.lz) < lampBreakRadius(d.depth));
    }
    this.applyLampMaterials();
    this.applyVisibility();
  }

  /**
   * Shows the car's wear: its own worn paint and broken glass once it has any (the shared ones otherwise), and behind its
   * loose panels what they covered, bent by the same dents.
   */
  private showWear(v: Vehicle, w: CarWear): void {
    if (this.wearShown === w.version || this.burnt || this.fadeState) return;
    this.wearShown = w.version;
    w.show(this.wear, this.rich);
    const s = v.spec;
    const prof = this.kindAssets.prof;
    this.wear.wearSize.value.set(s.width / 2, s.length / 2, prof.wheelFront * s.length, prof.wheelRear * s.length);
    dirtTints(w.dust, w.mud, this.tyreTint, this.rimTint, this.dirtTint);
    this.farDirt = Math.min(0.6, 0.3 * w.dust + 0.45 * w.mud);
    const dust = this.rich ? dustOf(v.id) : 0;
    const kit = v.cedarLoop ? cedarPaint : this.kind === 'van' && v.color === NIGHT_TIDE_RED ? nightTidePaint : null;
    if (kit || w.marked(dust)) {
      const variants = kit ? (this.kitPaint ??= []) : this.wornPaint;
      const paint = (variants[this.rich ? 1 : 0] ??= kit ? kit(ownPaint(this.rich, this.wear)) : ownPaint(this.rich, this.wear));
      paint.color.set(mixedPaint(v.color));
      this.body.material = paint;
      if (this.stripe) {
        const stripe = (this.wornStripe[this.rich ? 1 : 0] ??= ownPaint(this.rich, this.wear));
        stripe.color.copy((this.sheriff ? sheriffDoorMat : stripeMat).color);
        this.stripe.mesh.material = stripe;
      }
    } else {
      this.body.material = bodyMaterial(v.color, dust, this.rich);
      if (this.stripe) this.stripe.mesh.material = this.sheriff ? sheriffDoorMat : stripeMat;
    }
    const panes = panesOf(this.kindAssets.cabin);
    const out = panes.length ? breakPanes(v, panes, this.wear.paneHit.value) : -1;
    w.lose(out);
    if (panes.length) this.cabin.material = out < 0 ? wholeGlass(this.kind, this.rich) : (this.brokenGlass[this.rich ? 1 : 0] ??= ownGlass(this.rich, this.wear));
    if (w.sidesOpen && shedsDoors(this.kindAssets.model)) {
      const model = this.kindAssets.model;
      markDoors(this.body.geometry, model, 'skin');
      markDoors(this.exterior.geometry, model, 'fittings');
      if (this.stripe) markDoors(this.stripe.geo, model, 'skin');
      // (A door that hangs open or is gone has lost its window.)
      for (const [id, side] of [[PANEL.doorL, 1], [PANEL.doorR, -1]] as const) {
        const door = w.panel[id] === LOOSE.fast ? null : this.doorPlace(0);
        if (door) panes.forEach((p, i) => !p.front && p.at.x * side > p.half.x && p.at.z < door.hingeZ + 0.2 && p.at.z > door.rearZ - 0.05 && (this.wear.paneHit.value[i + 1]!.w = 2));
      }
      if (panes.length) this.cabin.material = this.brokenGlass[this.rich ? 1 : 0] ??= ownGlass(this.rich, this.wear);
    }
    const inside = w.open ? insidesOf(this.kind) : null;
    if (inside && !this.inside) {
      this.dentInside = new DentedGeometry(inside);
      this.inside = new THREE.Mesh(this.dentInside.geometry, this.fittings);
      this.inside.name = 'inside';
      this.inside.receiveShadow = true;
      this.group.add(this.inside);
    }
    this.dentInside?.update(v.dents, this.rich);
    if (this.inside) this.inside.visible = this.distant === false;
  }

  /**
   * Panel `id` as it came off: its skin, fittings and inside as the crash bent them, about their middle, in white where the
   * paint shows; and where that middle is in the car. Null for a car too far to have its panels drawn.
   */
  shedPiece(id: number): { geometry: THREE.BufferGeometry; at: THREE.Vector3 } | null {
    if (this.distant !== false || this.burnt) return null;
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const take = (g: THREE.BufferGeometry, tone: (i: number) => number): void => {
      const ids = g.getAttribute('aPanel');
      if (!ids) return;
      const p = g.getAttribute('position').array;
      const n = g.getAttribute('normal').array;
      for (let i = 0; i < ids.count; i++) {
        if (ids.getX(i) !== id) continue;
        pos.push(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
        nor.push(n[i * 3]!, n[i * 3 + 1]!, n[i * 3 + 2]!);
        const c = tone(i);
        col.push(c, c, c);
      }
    };
    take(this.body.geometry, () => 1);
    if (this.stripe?.mesh.visible) take(this.stripe.geo, () => 1);
    const uv = this.exterior.geometry.getAttribute('uv');
    take(this.exterior.geometry, (i) => (uv.getX(i) < 0.5 && uv.getY(i) > 0.5 ? 0.7 : uv.getX(i) > 0.9 && uv.getY(i) > 0.4 ? 0.6 : 0.045));
    if (this.dentInside) take(this.dentInside.geometry, () => 0.085);
    if (pos.length < 9) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geometry.computeBoundingBox();
    const at = geometry.boundingBox!.getCenter(new THREE.Vector3());
    geometry.translate(-at.x, -at.y, -at.z);
    return { geometry, at };
  }

  /** The renderer's warm-up draws one view worn and broken (their programs); a bound view never calls this. */
  warmWear(): void {
    this.ensureDetail();
    this.body.material = this.wornPaint[this.rich ? 1 : 0] ??= ownPaint(this.rich, this.wear);
    this.cabin.material = this.brokenGlass[this.rich ? 1 : 0] ??= ownGlass(this.rich, this.wear);
  }

  private applyLampMaterials(): void {
    for (const l of [...this.lamps, ...this.gearLenses]) l.mesh.material = this.burnt ? burntMat : l.broken ? brokenLampMat : l.mat;
  }

  /** The renderer's warm-up draws each kind burnt out too (its wreck parts' programs); a bound view never calls this. */
  warmBurnt(b: boolean): void {
    if (b) this.warmBody = this.body.material;
    this.setBurnt(b);
    if (!b && this.warmBody) {
      // Back to exactly what it wore (a pooled view keeps its own paint until it is bound again).
      this.body.material = this.warmBody;
      if (this.distantMesh) this.distantMesh.material = this.warmBody;
      this.warmBody = null;
    }
  }

  private warmBody: THREE.Material | THREE.Material[] | null = null;

  private setBurnt(b: boolean): void {
    if (this.burnt === b) return;
    this.shutDoors();
    this.burnt = b;
    this.wearShown = -1;
    // The glass of a burnt-out wreck is gone, and its livery, light bar and taxi sign are charred with the rest.
    this.cabin.material = wholeGlass(this.kind, false);
    for (const w of this.wheels) w.rim.material = b ? burntMat : this.rimMaterial;
    for (const l of this.livery) l.mesh.material = b ? burntMat : l.mat;
    // Views are pooled, so the lamps must also be restored when b is false.
    this.applyLampMaterials();
    if (b) {
      this.body.material = burntMat;
      this.color = -1;
    }
    this.applyVisibility();
  }

  /**
   * Draws what the tier and the distance call for (setVehicleDetail). On High a car wears its rich assets at any
   * distance (they carry the plain far ones), a working vehicle its detailed assets only near, and the detailed roof
   * gear shows only near. A change of assets bends the new ones by the car's dents at once, so none shows unbent.
   */
  private ensureDetail(): void {
    const near = this.distant === false;
    const close = near && this.close;
    const electric = this.vehicle?.isElectric ?? false;
    const rich = richDetail && (near || !hasDetail(this.kind) || carModel(this.kind) !== null);
    const detailed = richDetail && near && hasGearDetail(this.kind);
    if (this.rich === rich && this.detailed === detailed && this.closeDrawn === close && this.electric === electric) return;
    this.detailed = detailed;
    this.electric = electric;
    setElectricPlate(this.fittings, electric);
    for (const [o, detail] of this.tierOf) o.visible = detail === detailed;
    const base = kindAssets(this.kind, false, rich, close);
    const a = electric ? electricAssets(this.kind, base) : base;
    this.closeDrawn = close;
    if (this.kindAssets === a) {
      // (The same parts, but the tiers bend them differently.)
      if (this.rich !== rich) this.dentVersion = this.wearShown = -1;
      this.rich = rich;
      this.applyVisibility();
      return;
    }
    this.restoreShape();
    this.rich = rich;
    this.kindAssets = a;
    this.body.geometry = a.body;
    this.cabin.geometry = a.cabin;
    this.exterior.geometry = a.exterior;
    for (const w of this.wheels) w.rim.geometry = w.front ? a.rim : a.rearRim;
    if (WHOLE_GLASS.has(this.cabin.material as THREE.Material)) this.cabin.material = wholeGlass(this.kind, this.rich);
    // The paint again at the next sync (High's carries the dust).
    if (!this.burnt) {
      this.body.material = bodyMaterial(this.color < 0 ? 0xffffff : this.color, this.vehicle ? dustOf(this.vehicle.id) : 0, this.rich);
      if (this.distantMesh) this.distantMesh.material = this.body.material;
    }
    if (this.vehicle) this.applyDents(this.vehicle);
  }

  /** `glow`: whether bloom draws halos round bright lights (GameRenderer: on the tiers with bloom), which picks the light bars' colours (SIREN). */
  sync(v: Vehicle, dt: number, time: number, night: number, glow = true): void {
    this.vehicle = v;
    this.ensureDetail();
    drawing.set(v, this);
    // A car that drowned is destroyed too, but not burnt out; a wreck that is already burnt stays so.
    if (v.destroyed && !v.inWater) this.setBurnt(true);
    else if (!this.burnt && this.color !== v.color) {
      this.setBurnt(false);
      this.body.material = bodyMaterial(v.color, dustOf(v.id), this.rich);
      this.color = v.color;
      this.wearShown = -1;
      if (this.stripe) {
        this.sheriff = v.color === SHERIFF_COLOR;
        this.stripe.mesh.material = this.sheriff ? sheriffDoorMat : stripeMat;
        this.applyVisibility();
      }
    }
    if (v.dentVersion !== this.dentVersion) this.applyDents(v);
    if (this.kindAssets.model) {
      const w = wearFor(v);
      w.follow();
      this.showWear(v, w);
    } else if (!this.burnt) {
      const glass = this.rich && v.condition >= 0.55 ? richGlassMat : glassFor(v.condition);
      if (this.cabin.material !== glass) this.cabin.material = glass;
    }
    if (this.distantMesh) this.distantMesh.material = this.body.material;
    // A far car the last frame did not draw (out of the view: its parts were not batched) is only placed where it is,
    // its lean, springs, wheels and lamps left as they were; the time it skipped is caught up the next time it is drawn
    // (drawParts), so it comes into view leaning and lit as if it had never stopped. Of a street's 49 cars about 9 are in
    // view. A far car out of the view casts no shadow into it (its body is in the batches only when drawn), and one that
    // draws its own dented body keeps the whole sync.
    this.syncs++;
    if (this.distant !== false && this.syncs - this.drawnSync > 1 && !this.body.visible && !this.fadeState) {
      const idle = (this.idle ??= { dt: 0, time, night, glow });
      idle.dt += dt;
      idle.time = time;
      idle.night = night;
      idle.glow = glow;
      this.place(v, null);
      return;
    }
    if (this.idle) {
      dt += this.idle.dt;
      this.idle = null;
    }
    this.animate(v, dt, time, night, glow);
  }

  /** The frames a far car out of the view skipped (sync), caught up when it is drawn again. */
  private idle: { dt: number; time: number; night: number; glow: boolean } | null = null;
  /** Syncs so far, and the sync after which the view's parts were last drawn (drawParts). */
  private syncs = 0;
  private drawnSync = -10;

  /** Catches a far car up on what it skipped out of the view (see sync), before it is drawn. */
  private catchUp(): void {
    const v = this.vehicle;
    const idle = this.idle;
    if (!v || !idle) return;
    this.idle = null;
    this.animate(v, idle.dt, idle.time, idle.night, idle.glow);
  }

  /**
   * Places the body where the vehicle is (heading, pitch, roll, a wreck's sag) with its lean on its springs as it is, and
   * the shade under it.
   */
  private place(v: Vehicle, sus: { rotX: number; rotZ: number; heave: number } | null): void {
    const onGround = !v.airborne && !v.inWater;
    const upright = this.burnt ? Math.max(0, Math.cos(v.roll)) * Math.max(0, Math.cos(v.pitch)) : 0;
    const bodyRoll = v.roll + this.wreckRoll * upright;
    this.qPlanted.setFromEuler(this.euler.set(-v.pitch, v.heading, bodyRoll, 'YXZ'));
    const flat = onGround ? Math.max(0, Math.cos(v.roll)) * Math.max(0, Math.cos(v.pitch)) : 0;
    if (this.underLevel < 0) this.underLevel = flat;
    this.under.compose(this.underAt.set(v.pos.x, v.pos.y + UNDER_LIFT, v.pos.z), this.qPlanted, this.underScale);
    const c = this.centre.set(0, this.pivotY, 0).applyQuaternion(this.qPlanted);
    const px = v.pos.x - c.x;
    const py = v.pos.y + this.pivotY - c.y - WRECK_SAG * upright;
    const pz = v.pos.z - c.z;
    const rot = this.group.rotation;
    if (sus) {
      this.susX = sus.rotX;
      this.susZ = sus.rotZ;
      this.susUp = sus.heave;
    }
    const springs = this.lean;
    rot.set(-v.pitch + springs.x + this.susX, v.heading, bodyRoll + springs.z + this.susZ);
    this.qBody.setFromEuler(rot);
    const lean = this.leanAxis;
    const a = this.centre.copy(lean).applyQuaternion(this.qPlanted);
    const b = this.leanTmp.copy(lean).applyQuaternion(this.qBody);
    // Up and down on its springs, no further down onto its tyres than what its lean leaves of their room.
    const drop = this.axle * Math.abs(springs.x) + this.track * Math.abs(springs.z);
    this.bodyUp = Math.max(springs.lift + this.susUp, drop - this.room);
    this.group.position.set(px + a.x - b.x, py + a.y - b.y + this.bodyUp, pz + a.z - b.z);
    this.group.updateMatrix();
  }
  private bodyUp = 0;
  /** How its riders are thrown about by what it does (rad, as the body's own lean): forward under the brakes, outward in a turn. */
  get throwX(): number {
    return clamp(this.lean.x * 2.2, -0.12, 0.3);
  }
  get throwZ(): number {
    return clamp(this.lean.z * 1.5, -0.2, 0.2);
  }
  /** How far the body stands over its place on level springs (m). */
  get bodyRise(): number {
    return this.bodyUp;
  }
  /** The springs' last turn of the body (suspension.ts), kept for the frames place() runs without them. */
  private susX = 0;
  private susZ = 0;
  private susUp = 0;

  /** Lean, springs, wheels and lamps: what a car in view or near shows of its motion and its lamps. */
  private animate(v: Vehicle, dt: number, time: number, night: number, glow: boolean): void {
    const s = v.spec;
    const model = this.kindAssets.model;
    if (model?.panels && (this.posed || this.inside)) {
      const w = wearFor(v);
      w.pose(this.wear, model.panels, time, v.forwardSpeed, model.bottom);
      this.posed = w.open;
    }
    this.lean.update(v, dt, this.leanLimits);
    const onGround = !v.airborne && !v.inWater;
    // The shade under the car lies on the road, square to the ground it stands on, and goes as it lifts off or rolls over.
    const flat = onGround ? Math.max(0, Math.cos(v.roll)) * Math.max(0, Math.cos(v.pitch)) : 0;
    this.underLevel = this.underLevel < 0 ? flat : damp(this.underLevel, flat, 10, dt);
    // The planted pose rotates about the body centre, not the wheel contact point at v.pos: a car on its roof (roll = PI)
    // then rests on the road instead of being mirrored underneath it (a burnt-out wreck sits low on its rims, tilted,
    // while it stands on its wheels). The body leans on its springs about the axis through its tyres' tops, so the
    // wheel arches stay over the planted tyres instead of swinging off them sideways.
    this.place(v, this.suspension?.update(v, dt) ?? NO_SPRINGS);
    const lean = this.leanAxis;
    // The wheels stay where the planted body would put them: on the road (the lean is the body on its springs).
    const undo = this.qBody.invert().multiply(this.qPlanted);

    // Front wheels follow the physics' steering limit, which shrinks with speed (steer / (1 + |v| / 15)), shown 30%
    // larger so it reads at speed and capped at 85% of full lock; they spin by this kind's own wheel radius.
    const steerAngle = -v.steer * Math.min(s.steer * 0.85, (s.steer / (1 + Math.abs(v.forwardSpeed) / 15)) * 1.3);
    this.spin += (v.forwardSpeed / this.kindAssets.prof.wheelR) * dt;
    const bent = s.class === 'car' && v.dents.length > 0 ? wheelBend(v) : 0;
    if (Math.abs(this.spin) > 1e4) this.spin %= Math.PI * 2;
    for (const w of this.wheels) {
      w.pivot.position.copy(w.base).sub(lean).applyQuaternion(undo).add(lean);
      w.pivot.position.y += Math.min(this.suspension?.wheels[w.flat] ?? 0, this.bodyUp + this.room) - this.bodyUp;
      w.pivot.quaternion.copy(undo);
      if (w.front) {
        w.pivot.quaternion.multiply(this.qSteer.setFromAxisAngle(this.yAxis, steerAngle));
        // A bent one is pushed back and leans in at the top, toed out.
        const mine = bent * (w.base.x > 0 ? 1 : -1);
        if (mine > 0) {
          w.pivot.position.z -= 0.07 * mine;
          w.pivot.quaternion.multiply(this.qSteer.setFromEuler(BENT.set(0, 0.16 * bent, 0.2 * bent)));
        }
      }
      const spin = (this.spin * this.kindAssets.prof.wheelR) / w.r;
      w.tire.rotation.x = spin;
      w.rim.rotation.x = spin;
      // A flat tyre (a spike strip): squashed down onto its rim, the wheel lower by what the tyre lost.
      const flat = v.flat[w.flat] === true;
      w.pivot.scale.set(flat ? 1.08 : 1, flat ? 0.62 : 1, 1);
      if (flat) w.pivot.position.y -= w.r * 0.38;
      w.pivot.updateMatrix();
      w.tire.updateMatrix();
      w.rim.updateMatrix();
    }
    // Parked, abandoned and wrecked cars keep their lights off (a deployed police car keeps its siren running).
    const at = this.lead ?? v;
    const powered = lampsPowered(at) && !v.destroyed;
    const lightsOn = lampsLit(at, night) && !v.destroyed;
    // Unlit lenses only glimmer after dark (none by day, so a parked car's lamps are not lit at noon).
    const head = headGlow(at, night);
    const red = v.destroyed ? 0 : v.braking ? BRAKE_GLOW : lightsOn ? TAIL_RUNNING : TAIL_OFF * night;
    const reverse = v.reversing && v.driver ? REVERSE_GLOW / exposure : 0;
    this.signals.update(at, dt, time);
    for (const l of this.lamps) {
      // A side's indicators (the signal's -1 is the car's left, +x: side 1).
      const ind = l.side !== 0 && !v.destroyed && this.signals.lit(l.side > 0 ? -1 : 1, time) ? INDICATOR_GLOW / exposure : 0;
      const m = l.mat;
      // The lens batch (the far version) lights a signalling lamp's whole lens amber.
      if (l.role === 'head') {
        m.emissive.copy(ind ? FAR_AMBER : HEAD_LIT);
        m.emissiveIntensity = ind * FAR_FLASH || head;
        setLamp(this.fittings, l.id, head, 0, ind, l.broken);
      } else if (l.role === 'tail') {
        m.emissive.copy(ind ? FAR_AMBER : v.braking || lightsOn ? TAIL_LIT : TAIL_GLIMMER);
        m.emissiveIntensity = ind * FAR_FLASH || red;
        setLamp(this.fittings, l.id, v.braking ? BRAKE_LENS : red, reverse, ind, l.broken);
      } else {
        m.emissiveIntensity = reverse;
        setLamp(this.fittings, l.id, reverse, 0, 0, l.broken);
      }
    }
    // High's side repeaters (on the front wings: no lamp mesh of their own) flash with their side.
    for (const [id, side] of REPEATER_SIDES) setLamp(this.fittings, id, 0, 0, !v.destroyed && this.signals.lit(side, time) ? INDICATOR_GLOW / exposure : 0, false);
    // A tractor's beacon turns once a second while its engine runs: a flash as its lamp sweeps past.
    if (this.beacon) this.beacon.emissiveIntensity = powered ? 0.4 + 3 * Math.max(0, Math.sin(time * Math.PI * 2)) ** 4 : 0;
    if (this.cabinLight) {
      this.cabinLight.emissiveIntensity = powered ? CABIN_LIGHT * night : 0;
      // Faint entry lighting from the street. Fill the saloon when sitting in the bus or tram.
      const bus = this.kind === 'bus';
      const riding = seated.front === (bus ? v.id : streetcarFront(v));
      const fill = riding ? Math.max(night, SALOON_DAY) : bus ? 0.08 + night * 0.42 : night;
      setLamp(this.fittings, 0, powered ? (SALOON_LIGHT * fill) / exposure : 0, 0, 0, false);
    }
    this.lit.lights = lightsOn;
    this.lit.siren = null;
    if (this.flash) {
      // The fire engine's and ambulance's warning lenses flash while it is powered (driven), in the cruisers' two
      // phases: the A reds, then the B reds with the whites.
      const f = this.flash;
      const phase = Math.floor(time * 6) % 2 === 0;
      const red = glow ? FLASH_RED : FLASH_FLAT_RED;
      const white = glow ? FLASH_WHITE : FLASH_FLAT_WHITE;
      f.a.emissive.setRGB(...(powered && phase ? red : ([0.1, 0, 0] as const)));
      f.b.emissive.setRGB(...(powered && !phase ? red : ([0.1, 0, 0] as const)));
      f.white.emissive.setRGB(...(powered && !phase ? white : ([0.04, 0.04, 0.04] as const)));
      for (const m of f.base) m.emissiveIntensity = powered ? (phase ? 1.6 : 0.4) : 0.3;
      if (powered && phase && this.detailed) this.lit.siren = 'red';
    }
    if (this.sirenRed && this.sirenBlue) {
      const on = v.siren && !v.destroyed;
      const phase = Math.floor(time * 6) % 2 === 0;
      if (on) this.lit.siren = phase ? 'red' : 'blue';
      const lit = SIREN[glow ? 'glow' : 'flat'];
      if (on && phase) this.sirenRed.emissive.setRGB(...lit.red);
      else this.sirenRed.emissive.setRGB(0.1, 0, 0);
      if (on && !phase) this.sirenBlue.emissive.setRGB(...lit.blue);
      else this.sirenBlue.emissive.setRGB(0, 0.005, 0.1);
    }
  }
}

interface OpenDoors {
  /** Which are open. */
  key: string;
  /** The car's own meshes, drawn without the doors, and the geometry each has whole. */
  own: Array<{ mesh: THREE.Mesh; geometry: THREE.BufferGeometry }>;
  /** Each door turned about its hinge (`frame` stays with the car); null for one this car does not have. */
  doors: Array<{ kit: DoorKit; group: THREE.Group; meshes: THREE.Mesh[]; rim: THREE.Mesh; frame: THREE.Mesh } | null>;
}

/** A body with no springs to turn it (tests, without a world to read). */
const NO_SPRINGS = { rotX: 0, rotZ: 0, heave: 0 } as const;

/** Whether a dent reaches into a geometry's bounding box. */
function reaches(d: DentLike, g: THREE.BufferGeometry): boolean {
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!;
  const r = 0.6 + d.depth;
  return d.lx + r > b.min.x && d.lx - r < b.max.x && d.ly + r > b.min.y && d.ly - r < b.max.y && d.lz + r > b.min.z && d.lz - r < b.max.z;
}

/** Pools vehicle views per kind so meshes are reused instead of rebuilt. */
export class VehicleViewPool {
  private readonly free = new Map<VehicleKind, VehicleView[]>();

  acquire(kind: VehicleKind): VehicleView {
    const list = this.free.get(kind);
    const v = list?.pop();
    return v ?? new VehicleView(kind);
  }

  release(view: VehicleView): void {
    view.release();
    let list = this.free.get(view.kind);
    if (!list) {
      list = [];
      this.free.set(view.kind, list);
    }
    list.push(view);
  }
}

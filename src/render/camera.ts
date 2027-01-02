// Third-person camera: over-the-shoulder on foot, chase cam in vehicles,
// orbit when wasted, slow flyover on the title screen. Collides with buildings.

import * as THREE from 'three';
import type { TitleTour } from './titleTour';
import { rayAabb3 } from '../core/collision';
import { clamp, damp, smoothstep, wrapAngle, type V3 } from '../core/math';
import type { Character, Vehicle } from '../sim/entities';
import { auroraVisible } from '../sim/clock';
import { boatBoardProgress, boardsFromWater } from '../sim/entry';
import { SWIM_FLOAT } from '../sim/characterPhysics';
import { ferryPose } from '../sim/lastSailing';
import { FERRY_SLIP } from '../world/country/southCove';
import { AimClimb } from './aimClimb';
import { LookoutCamera } from './lookout';
import { TramCamera } from './tramCamera';
import { MeridianCamera } from './meridianCamera';
import { DRIVER_DOWN, DRIVER_PAN, DRIVER_UP, DriverCamera, hasDriverView, type DriverMount } from './driverCamera';
import { FerryCamera } from './ferryCamera';
import { FlightCamera } from './flightCamera';
import { passengerEye } from './streetcarSeats';
import type { Scene } from '../sim/missions/people';
import { conversation } from '../sim/letters/conversation';
import { isGun, weaponKindOf, WEAPONS, type WeaponId } from '../sim/specs';
import { monorailRide, playerOf, type PlayerView, type ViewState } from '../sim/viewState';
import { blocksCamera, makeRayHit, type StaticCollider } from '../world/colliders';
import { CURB_H, GRAVITY, SWIM_DEPTH, WATER_Y } from '../world/constants';
import { CREEK_CREST, CREEK_HALF, CREEK_NORTH, CREEK_SOUTH, CREEK_X } from '../world/country/creekBridges';
import { CREST, SPAN } from '../world/country/narrows';
import { CAVERN_BOX } from '../world/country/cavern';
import { CROWN_BOX } from '../world/country/crown';
import { GROTTO_BOX, grottoRay } from '../world/country/grotto';
import { BRIDGE_BOX, KESTREL_BOX } from '../world/country/kestrel';
import { CAR_GAP, CAR_LENGTH, railAt, trainAt } from '../world/monorail';
import { worldBounds } from '../world/frame';
import { rectContains } from '../world/layout';
import { inOrbit, ORBIT_TOP } from '../world/orbit';
import type { StaticWorld } from '../world/staticWorld';
import { riseTop } from '../world/terrain';
import type { Overhangs } from './overhangs';
import { openingView, sceneView, type SceneView } from './sceneCamera';
import { FOLIAGE_FADE_FAR, foliageKept, foliagePoints, foliageSpheres } from './props';
import { seaHeightAt, type SeaWaveUniforms } from './sea';
import { riderMount } from './riders';
import { crouchDrop } from '../sim/pose';

export type CameraMode = 'play' | 'title';

const hit = makeRayHit();

// A cook on the other side of the counter can be hidden behind his head.
// Ease out of the two-shot when he turns away or walks off during the line.
function counterView(sim: ViewState, p: Character, yaw: number): number {
  if (p.state !== 'normal' || p.aiming || p.moveSpeed > 1.5 || weaponKindOf(p.inventory.current) !== 'melee') return 0;
  for (const c of sim.characters) {
    if (c.shopAct !== 3 || c.regard !== p || c.removed || (c.brain?.elmJob !== 'cook' && c.brain?.kestrel !== 'barista')) continue;
    const x = c.pos.x - p.pos.x, z = c.pos.z - p.pos.z;
    const ahead = x * Math.sin(yaw) + z * Math.cos(yaw);
    const side = z * Math.sin(yaw) - x * Math.cos(yaw);
    return smoothstep(0.7, 1.2, ahead) * (1 - smoothstep(2.8, 4, ahead)) * (1 - smoothstep(0.55, 1.5, Math.abs(side)));
  }
  return 0;
}

/** Shake and speed rumble are smooth noise: three sines per axis at these frequencies (Hz). */
const NOISE_HZ = [6.3, 9.7, 13.1] as const;
/** Impact kick: a damped spring (natural frequency rad/s, damping ratio) with a capped swing (m). */
const KICK_OMEGA = 18;
const KICK_ZETA = 0.5;
const KICK_MAX = 0.35;
/** Peak of the spring's first swing per m/s of kick speed (the swing peaks at a 60 degree phase). */
const KICK_PEAK = (() => {
  const wd = KICK_OMEGA * Math.sqrt(1 - KICK_ZETA * KICK_ZETA);
  const tp = Math.atan2(wd, KICK_ZETA * KICK_OMEGA) / wd;
  return (Math.exp(-KICK_ZETA * KICK_OMEGA * tp) * Math.sin(wd * tp)) / wd;
})();
/**
 * A shot's kick (addRecoil) at full strength: RECOIL_BACK m back along the view and RECOIL_UP m up at the spring's first
 * swing, for a shot that hits for RECOIL_REF in all; the push along it held to one RECOIL_MAX kick however fast the shots.
 */
const RECOIL_BACK = 0.07;
const RECOIL_UP = 0.025;
const RECOIL_REF = 117;
const RECOIL_MAX = 0.1;
/**
 * On-foot boom as update() places it at rest: distance back (m) from his head along the view, with the far zoom (V) and
 * aiming; how far out over his right shoulder (m) at rest and aiming; and the pitch after a reset. At 3.2 m on the foot
 * lens he stands 47% of the frame's height (31% from the 4.3 m on the full setting it had), the far zoom's 4.6 m on the
 * full setting keeps about that wider view (29%), and aiming's 2.4 m frames his upper body at the left.
 */
export const FOOT_BOOM = 3.2;
export const FOOT_BOOM_FAR = 4.6;
export const FOOT_BOOM_AIM = 2.4;
export const FOOT_SHOULDER = 0.42;
export const FOOT_SHOULDER_AIM = 0.62;
const RESET_PITCH = -0.12;
/** Down behind a car or a low wall, the camera comes down with him only by this much of it: it looks over what he hides behind. */
const COVER_SINK = 0.1;
/**
 * The camera stands this far (m) above the line back from his head along the view, so the crosshair passes this high
 * over his head's centre where he stands. At 0.18 on the closer boom his crown met the frame's middle and his soles came
 * within 4% of its bottom edge; level with it they stand 8% clear and his head sits just above the middle.
 */
export const FOOT_LIFT = 0;
/**
 * Aiming it stands FOOT_LIFT_AIM over that line, as it always did: level with his head the crosshair over his shoulder
 * met someone standing right beside it (0.12 to 0.2 m ahead) at head height, and the gun, turned onto the crosshair's
 * point, shot him.
 */
export const FOOT_LIFT_AIM = 0.18;
/**
 * In the water the camera stands as it did on land before: SWIM_BOOM back (SWIM_BOOM_FAR on the far zoom), SWIM_LIFT up, on
 * the full setting's lens. It
 * cannot dip under the surface to look up at a swimmer, and the glide that looks over quays and decks (liftSight) is
 * tuned to it: on the closer boom a pan round a swimmer at a deck's edge turned the view 5.7 degrees in a frame, and
 * looking up (pitch 0.3) beside one lost his head out of the frame.
 */
const SWIM_BOOM = 4.3;
const SWIM_BOOM_FAR = 6.6;
const SWIM_LIFT = 0.18;
/**
 * Into the water and out the camera goes over between the boom, lift and lens on land and the swimmer's at this rate
 * (1/s, exponentially): at once, a walk out of the surf drew the boom in 0.2 m a frame and the lens narrowed with it.
 */
const WET_EASE = 3;
/**
 * The on-foot lens (degrees) against the Field of view setting: FOOT_FOV_REST at rest (a longer lens than the setting,
 * so the street stands close round him), the full setting on the far zoom, FOOT_FOV_AIM aiming, and opening by
 * FOOT_FOV_SPRINT as he breaks from a walk (4.3 m/s) into a sprint (7.4 m/s).
 */
export const FOOT_FOV_REST = -8;
export const FOOT_FOV_FAR = 0;
export const FOOT_FOV_AIM = -16;
export const FOOT_FOV_SPRINT = 4;
export function footFov(base: number, aim: boolean, far: boolean, speed: number): number {
  if (aim) return base + FOOT_FOV_AIM;
  return base + (far ? FOOT_FOV_FAR : FOOT_FOV_REST) + FOOT_FOV_SPRINT * smoothstep(4.6, 7.2, speed);
}
/**
 * The boom stands back at least FOOT_FRAME_BELOW / tan(half the lens at rest) (m) from his head, so his soles stay in the
 * frame on a narrow Field of view setting: on the narrowest (55 degrees, a 47 degree foot lens) FOOT_BOOM left them 11%
 * of the frame below its bottom edge, and the boom stands 4.1 m back instead (3.5 m on 62). From 67 degrees up it is
 * FOOT_BOOM, which leaves them 8% of the frame clear on the default 68.
 */
const FOOT_FRAME_BELOW = 1.8;
export function footBoom(base: number, far: boolean): number {
  const lens = footFov(base, false, far, 0);
  return Math.max(far ? FOOT_BOOM_FAR : FOOT_BOOM, FOOT_FRAME_BELOW / Math.tan((lens * Math.PI) / 360));
}
/**
 * The on-foot camera has weight: it carries on at the pace he had for a moment when he changes it (starting, stopping,
 * turning) and is pulled back to its place by a critically damped spring of FOOT_SWAY_OMEGA rad/s, never more than
 * FOOT_SWAY_MAX m off it. At a steady pace it sits in place: the follow point aims ahead by the frame's easing, as the
 * chase camera's does. A walker starting from rest drops about 0.18 m back and one stopping from a sprint drifts 0.3 m
 * in. None while aiming or swimming.
 */
const FOOT_SWAY_OMEGA = 8.5;
/**
 * The weight takes in a change of his velocity no faster than SWAY_ACCEL m/s^2 (his legs change it at 30 on the ground):
 * a multiplayer server's correction can change the predicted velocity in a frame and back again (stopped for two frames,
 * it swung the camera 0.1 m; for six, 0.17 m), as no footstep does.
 */
const SWAY_ACCEL = 32;
const FOOT_SWAY_MAX = 0.32;
/** Reset framing accepts only foliage outside the entire near-camera dissolve band. */
const KEPT_UNSEEN = 1;
/**
 * On foot the boom also stops in front of tree and palm trunks, except one hugging the player's back
 * (nearer than this to the look point): pulling the camera in there would put it in his head.
 */
const TRUNK_SKIP = 1.6;
/**
 * Hysteresis round TRUNK_SKIP. Going from one side of it to the other is a cut, so a trunk keeps last
 * frame's side until it is clearly past: one that hugged his back stops the boom only once its near
 * side is beyond HUG_RELEASE, and the one holding the boom back hugs only within HOLD_RELEASE, which
 * keeps the camera (never nearer than TRUNK_SKIP - 0.3) clear of its bark. Without it a trunk near the
 * threshold flipped the camera about 3 m back and forth on a pan of a few degrees.
 */
const HUG_RELEASE = TRUNK_SKIP + 0.25;
const HOLD_RELEASE = TRUNK_SKIP - 0.15;
/**
 * The wider HUG_RELEASE holds only while the view turns, and for this long (s) after: the flips it prevents come
 * from pans. A player who walks or stands without turning the view gets the plain TRUNK_SKIP cut, once, instead of a
 * trunk left between him and the camera for as long as he stands there.
 */
const HUG_HOLD = 0.4;
/**
 * Radius (m) of the camera's lens for the trunk stop: the boom stops where a sphere this big round the
 * camera would touch a trunk, so it is also caught by trunks it would only have grazed.
 */
const LENS = 0.5;
/**
 * The on-foot boom runs from his shoulder (FOOT_SHOULDER out from his head, at its height) back along the view, so the
 * crosshair ray passes over that shoulder however short the boom is. Whatever comes between (a wall, a car, a trunk,
 * raised ground) shortens it along that line, toward the shoulder, and the view keeps the player's pitch and yaw: the
 * camera slides along a wall as the view turns. With a gun or a throwable out that is all: with his back right against a
 * wall the boom is as long as the room behind him (0.34 m from his centre 0.36 m off it) and he dissolves at the lens
 * (crowd.ts LENS_FADE_GONE .. LENS_FADE_FULL) as anyone that near it does; from 0.8 m of boom he is whole. With nothing
 * in hand that has a reticle the camera goes up over him where the boom is that short (see PERCH_RISE).
 *
 * The boom's root stops SIDE_CLEAR (m) short of a wall beside him on the shoulder's side, as far in as his head: the
 * near plane reaches 0.31 m to either side on the foot lens, so the camera may never stand nearer a wall beside it.
 */
const SIDE_CLEAR = 0.45;
/** Leave the shoulder more room to turn past a door jamb or the edge of a shelf. */
const ROOM_SIDE_CLEAR = 0.66;
/**
 * The lens stops WALL_SKIN (m) short of a wall behind it and BODY_SKIN short of a car's box (padded by VEHICLE_PAD),
 * and draws in further, by NEAR_STEP at a time, while its near plane (grown by NEAR_GROW) still cuts into a wall or a
 * car: a wall the view runs along, a doorway's jamb, a car's flank or roof beside the lens.
 */
const NEAR_GROW = 1.1;
const NEAR_STEP = 0.1;
const WALL_SKIN = 0.02;
const BODY_SKIN = 0.08;
const VEHICLE_PAD = 0.16;
/**
 * In and out: the boom (and its root, out over the shoulder) is never longer than what stops it this frame, and is drawn
 * in toward where it will be stopped a moment on: the view turned as far as it turns in BOOM_LEAD s (at most
 * BOOM_LEAD_MAX rad), him BOOM_LEAD_MOVE s further on. It moves as a critically damped spring of BOOM_IN rad/s going in
 * and BOOM_OUT going out, so it starts and stops without a jolt: a pan toward a shop's corner starts the camera in before
 * the corner reaches it, instead of cutting it in by metres in a frame, and a corner or a car brushing past does not
 * pump it. A boom that nothing held last frame follows the zoom and the aim at once.
 */
const BOOM_LEAD = 0.35;
const BOOM_LEAD_MAX = 0.6;
const BOOM_LEAD_MOVE = 0.3;
/** Falling, the moments on that the boom is led to, evenly spaced down to the landing. */
const FALL_STEPS = 4;
const BOOM_IN = 12;
const BOOM_OUT = 4;
/**
 * Getting into a car, onto a bike or into a boat the camera goes over from where it stood on foot to the chase camera
 * in ENTRY_TIME s (eased in and out), round the vehicle rather than through it: its place in the vehicle's frame
 * (turning and moving with it) goes round the vehicle's upright axis, out or in and up or down, and the point it looks
 * at slides across. (It was a cut: 3.4 m in one frame.) Getting out it goes back the same way, from the chase camera
 * to the boom behind him (where the boom used to ease in from the chase camera's distance, the camera moved 1.5 m in
 * the first frame as the boom's root went over to him beside the car, and 0.5 m a frame after).
 */
const ENTRY_TIME = 0.5;
// From across the boat the swim boom may finish on the opposite side of the rail,
// up to 13 m from the far chase camera. Travel over the open cockpit on the way out.
const BOAT_EXIT_TIME = 1.12;
/**
 * The camera's floor (the ground or the sea as drawn under it, 0.35 m down) goes up and down as a critically damped
 * spring of FLOOR_EASE rad/s toward the higher of the floor under it and the floor where it will be FLOOR_LEAD s on,
 * never under the floor under it: a pan round a swimmer at a quay took the camera 0.5 m up in one frame as it passed
 * over the edge.
 */
const FLOOR_EASE = 12;
const FLOOR_LEAD = 0.25;
/** On foot on land the floor has no spring: it rises with the ground at once and falls no faster than this (m/s). */
const FLOOR_FALL = 9;
/**
 * With little room behind him (his back to a wall, in a corner) the boom leaves the camera at his shoulder, his head at
 * the lens: dissolved, or out of the frame. So as the boom shortens from PERCH_FAR to PERCH_NEAR (m) the camera goes
 * over to a perch PERCH_RISE above his head and PERCH_BACK behind it, the view tilted down to PERCH_PITCH (rad) and the
 * lens opened by PERCH_FOV (degrees): head and shoulders in the frame, and the
 * middle of his head 0.97 m deep, so none of him is within the lens fade (LENS_FADE_FULL).
 * (Main looked down on him at up to 0.81.) It eases at PERCH_EASE (rad/s, a critically damped spring).
 *
 * As the player looks up, the view goes back to the look from PERCH_LOOK to PERCH_LOOK_GONE (rad) with the camera still
 * over him, so his head drops out of the bottom of the frame before it is near enough to dissolve; a camera that came
 * down with the look showed him dithered from 0.3 rad up for as long as it was held. The camera itself goes back to the
 * boom only from PERCH_LET_GO to PERCH_GONE: that far up the ground shortens the boom in the open too. Only with nothing in hand that has a reticle: with a
 * gun or a throwable out the view is the look's, as the shot goes where the reticle is.
 */
const PERCH_NEAR = 0.9;
const PERCH_FAR = 1.5;
/** Indoors, lift the view before his hair reaches the lens fade. Keep more of the available boom than in a tight outdoor corner. */
const PERCH_NEAR_ROOM = 0.77;
const PERCH_FAR_ROOM = 1;
const PERCH_BACK_ROOM = 0.76;
const PERCH_EASE_ROOM = 18;
/** Under a low canopy, change to eye level when any closer would put his head into the lens fade. */
const EYE_REACH = 0.89;
const PERCH_RISE = 1.05;
const PERCH_BACK = 0.3;
const PERCH_PITCH = 0.81;
const PERCH_FOV = 22;
const PERCH_EASE = 10;
const PERCH_LOOK = -0.15;
const PERCH_LOOK_GONE = 0.9;
const PERCH_LET_GO = 0.7;
const PERCH_GONE = 1.2;
/**
 * The lens's near plane (m), and what it comes in to on the perch: looking down beside the wall at his back with the
 * view turned, a 0.3 m near plane reaches into it.
 */
const NEAR = 0.3;
export const PERCH_NEAR_PLANE = 0.06;
/** From a streetcar's seat the window is 0.3 m away, and he looks a little down on the pavement (rad). */
const SEAT_NEAR = 0.12;
const SEAT_PITCH = -0.05;
/** A move of the player (or his vehicle) of more than this (m) in a frame, beyond his pace, is a cut: see update(). */
const TELEPORT = 8;
/** The look's pitch limits (rad, + up). */
const PITCH_MIN = -1.25;
const PITCH_MAX = 1.35;
/**
 * The chase camera stays out of its own vehicle: within BODY_CLEAR (m) of the body's sides or ends it rises to
 * ROOF_CLEAR over the roof (easing in from BODY_BAND further out) and looks at the car from there. Further off than
 * that no part of the body comes nearer the lens than its near plane, whichever way the frustum's edges run.
 */
const BODY_CLEAR = 0.5;
const ROOF_CLEAR = 0.45;
const BODY_BAND = 0.6;
// A long swim boom can sweep a metre across the rail in one frame.
const BOAT_BAND = 2.4;
/**
 * On foot, raised ground (a quay over the sea, a deck, a stunt ramp: StaticWorld.groundHeight, which the camera's floor
 * follows but no collider marks) must not come between the camera and the player: the line from the camera to his head
 * clears it by SIGHT_MARGIN (m), checked every SIGHT_STEP along the ground. On land, or aiming, his boom stops short of
 * where it would not, TERRAIN_GAP in front, as at a wall. In the water (a swimmer, or someone wading and not aiming) he
 * is looked down on instead, over the quay or deck he has his back to: the camera rises by up to SIGHT_RISE over its
 * floor, the boom shortening as far as that needs (down to a view from right above him), and the view tilts down with
 * it to keep him where he was in the frame.
 */
const SIGHT_MARGIN = 0.1;
const SIGHT_STEP = 0.1;
const TERRAIN_GAP = 0.3;
const SIGHT_RISE = 3;
/** The sight line ends this far over the camera target: a walker's head centre, a swimmer's face. */
const SIGHT_HEAD = 0.15;
const SIGHT_HEAD_SWIM = 0.2;
/**
 * A swimmer's camera changes shoulders when the other one would see him with at least SIDE_SWAP m less of that rise
 * (swimming along a quay, the right one looks across its edge), and changes back once the gain is under SIDE_BACK; it
 * glides across at SIDE_RATE (1/s).
 */
const SIDE_SWAP = 0.5;
const SIDE_BACK = 0.1;
const SIDE_RATE = 5;
/**
 * A few degrees of yaw beside a quay can change the height needed to keep the swimmer in view by metres.
 * Lead the turn by GLIDE_LEAD seconds (up to GLIDE_LEAD_MAX radians), gliding in and up at GLIDE_RATE m/s
 * on the usual boom. The current frame's sight line and solid stops always take priority.
 */
const GLIDE_RATE = 12;
const GLIDE_LEAD = 0.35;
const GLIDE_LEAD_MAX = 1.5;
/** Short of GLIDE_RATE, the glide closes this fraction (1/s, exponentially) of the way still to go: small changes ease in. */
const GLIDE_EASE = 9;
/**
 * The view's tilt follows the glide at TILT_EASE (1/s, exponentially), never more than TILT_LAG (rad) behind, nor so far
 * that his head leaves the middle TILT_KEEP of the frame's height: the camera passing out over a quay's edge raises the
 * floor its tilt is measured from by a metre at once.
 */
const TILT_EASE = 10;
const TILT_LAG = 0.4;
const TILT_KEEP = 0.8;

const isTrunk = (c: StaticCollider) => c.tag === 'tree' || c.tag === 'palm';

/** `p` in the frame of vehicle `v` (x across, y up from its origin, z along its heading), written to `out`. */
function toCar(v: Vehicle, p: V3, out: THREE.Vector3): THREE.Vector3 {
  const c = Math.cos(v.heading);
  const s = Math.sin(v.heading);
  const x = p.x - v.pos.x;
  const z = p.z - v.pos.z;
  return out.set(x * c - z * s, p.y - v.pos.y, x * s + z * c);
}

/** The point `q` of vehicle `v`'s frame (see toCar) in the world, written to `out`. */
function fromCar(v: Vehicle, q: V3, out: THREE.Vector3): THREE.Vector3 {
  const c = Math.cos(v.heading);
  const s = Math.sin(v.heading);
  return out.set(v.pos.x + q.x * c + q.z * s, v.pos.y + q.y, v.pos.z - q.x * s + q.z * c);
}

/**
 * One step of `dt` s of a critically damped spring of `w` rad/s from `x` (moving at `v`) toward `to`, written to `out`:
 * exact for a target that holds still, so it behaves the same at any frame rate.
 */
function spring(x: number, v: number, to: number, w: number, dt: number, out: { x: number; v: number }): void {
  const e = x - to;
  const q = (v + w * e) * dt;
  const k = Math.exp(-w * dt);
  out.x = to + (e + q) * k;
  out.v = (v - w * q) * k;
}
const ZERO: V3 = { x: 0, y: 0, z: 0 };

/** The chase camera looks at a point this far up a vehicle (x its height). */
export const CHASE_TARGET_Y = 0.75;

/**
 * Where the chase camera settles relative to its look point (CHASE_TARGET_Y up the vehicle) for a vehicle of this
 * length and height: `back` m behind it along the view's heading, `up` m above it, looking down by -`pitch`. At rest it
 * stands close and low enough that a car fills about a seventh of the frame's width. `k` sells the speed (0 at rest .. 1
 * from 48 m/s): the boom drops by a quarter and draws back a little (CHASE_PULL) as the lens widens (chaseFov), so the
 * road rushes under a car that runs away from the camera; it draws back no further than that, as the wider lens alone
 * makes the car a quarter smaller. `far` is the far zoom and `orbitPitch` the player's look up or down. VehicleView cuts
 * its roofs back from this, so the player shows in his car.
 */
/** How much further back the chase camera stands at full speed, and how much lower (both of its height at rest). */
const CHASE_PULL = 0.07;
const CHASE_DROP = 0.25;
export function chaseOffset(
  spec: { readonly length: number; readonly height: number; readonly boat?: { readonly sails?: number } },
  k: number,
  far: boolean,
  orbitPitch = 0,
  out = { back: 0, up: 0, pitch: 0 },
): { back: number; up: number; pitch: number } {
  // (Back and up from under the sails.)
  const rig = spec.boat?.sails ? 1 : 0;
  const dist = (3.7 + spec.length * 0.62 + 4 * rig) * (far ? 1.5 : 1) * (1 + CHASE_PULL * k);
  const height = (1.0 + spec.height * 0.58 + 1.6 * rig) * (far ? 1.25 : 1) * (1 - CHASE_DROP * k);
  out.pitch = -0.08 + orbitPitch;
  out.back = Math.cos(out.pitch) * dist;
  // The longer boom gives back some height through its pitch.
  out.up = height - Math.sin(out.pitch) * dist * 0.3;
  return out;
}

/**
 * The chase camera's field of view (degrees) for the player's `base` setting at `speed` m/s: CHASE_FOV_REST under the
 * setting at rest (a longer lens than on foot: the car and the street ahead are what the frame is for), opening by
 * CHASE_FOV_SPEED towards 50 m/s.
 */
export const CHASE_FOV_REST = -10;
export const CHASE_FOV_SPEED = 16;
export function chaseFov(base: number, speed: number): number {
  return base + CHASE_FOV_REST + CHASE_FOV_SPEED * smoothstep(6, 50, speed);
}
/** The chase camera looks at the road this far (m) ahead of the car at rest and this much further at full speed, so the car sits in the frame's lower third. */
const CHASE_LEAD = 9;
const CHASE_LEAD_SPEED = 7;
/**
 * The chase camera has weight: it falls CHASE_LAG m behind per m/s^2 the car gains (up to CHASE_LAG_OUT m) and closes
 * up as it brakes (up to CHASE_LAG_IN m), eased in and out at CHASE_LAG_RATE. Only a change of pace moves it: it
 * catches up with a car that keeps pulling (the acceleration it has got used to, over about CHASE_LAG_SETTLE s, counts
 * for nothing), or the car would stay small all the way up through the gears. And it leans into a turn by CHASE_ROLL
 * rad per m/s^2 of cornering, up to CHASE_ROLL_MAX (none with camera shake off).
 */
const CHASE_LAG = 0.09;
const CHASE_LAG_OUT = 0.9;
const CHASE_LAG_IN = 1.1;
const CHASE_LAG_RATE = 5;
const CHASE_LAG_SETTLE = 0.9;
/** A crash stops the car but not the camera: this much (m/s) of the speed it takes in one frame throws the camera on towards it. */
const CHASE_BLOW = 1.6;
/**
 * Up and down the camera goes after the car on a spring of its own (rad/s, critically damped), moving with the road's rise
 * as it has got used to it (CHASE_CLIMB, 1/s): the car bobs over kerbs and ruts in a steady frame, and stays in it up a hill.
 * It never falls further behind than CHASE_BOB (m).
 */
const CHASE_HEAVE = 9;
const CHASE_CLIMB = 5;
const CHASE_BOB = 0.7;
/** Unpaved ground shakes the camera by this much (m) from ROUGH_FROM, in full from ROUGH_FULL (m/s). */
const ROUGH_SHAKE = 0.03;
const ROUGH_FROM = 5;
const ROUGH_FULL = 24;
/** A blow tips the view by this much (rad) for each metre it knocks the camera aside. */
const KICK_TIP = 0.14;
const CHASE_ROLL = 0.0035;
const CHASE_ROLL_MAX = 0.045;
/**
 * The chase camera swings after the car: the car turns first, and the camera follows the way it is going on a critically
 * damped spring of SWING rad/s (it settles without a wobble), so in a corner it hangs back on the outside and the car's
 * flank shows, by about a quarter of a radian in a brisk one; in a slide, whose nose points into the turn from the way
 * the car is going, by the slide's angle more. The spring stiffens with how far behind it is (twice as stiff at SWING_FAR
 * rad, at most SWING_STIFF times), so that a hairpin or a spin never leaves the road ahead out of the frame. In the air
 * it hangs back (SWING_AIR), and with Reduced motion on it keeps close behind (SWING_CALM).
 */
const SWING = { car: 5, bike: 6, boat: 3.4 } as const;
const SWING_FAR = 0.5;
const SWING_STIFF = 2.2;
const SWING_AIR = 1.8;
const SWING_CALM = 14;
/**
 * The way a vehicle is going counts for its heading's from SWING_SLOW to SWING_FAST (m/s), up to this many radians off
 * its nose (a boat slews all the time: less); a car going backwards, or spun round past SPIN_GONE, is followed by its
 * nose alone.
 */
const SWING_SLOW = 3;
const SWING_FAST = 9;
const SLIP_MAX = { car: 0.9, bike: 0.6, boat: 0.3 } as const;
const SPIN_FULL = 1.2;
const SPIN_GONE = 2.3;
/** With the camera hung back in a turn the view looks this share of the angle into it: the road the car is turning onto opens up. */
const SWING_LOOK = 0.68;
/** ... but never further round than this (rad): in a wide slide the car would leave the frame. */
const SWING_LOOK_MAX = 0.24;
/**
 * The player's own look in a vehicle is his for LOOK_HOLD s after he last touched it, and for as long as the vehicle
 * stands; then the view swings back behind on a spring of LOOK_BACK rad/s, starting gently.
 */
const LOOK_HOLD = 2;
const LOOK_HOLD_SPEED = 2.5;
const LOOK_BACK = 2.6;
/** A kerb, a step or a pothole taken at speed (the vehicle popped up or down by KERB_MIN..KERB_MAX m between frames) knocks the camera by KERB_KICK m and a little more with speed, once in KERB_EVERY s. */
const KERB_MIN = 0.05;
const KERB_MAX = 0.4;
const KERB_KICK = 0.018;
const KERB_EVERY = 0.14;
/**
 * The chase camera's boom is a hard stop at walls (CHASE_SKIN short of them) and leads into them by CHASE_LEAD_IN s of the
 * vehicle's travel, going in at CHASE_IN and out again at CHASE_OUT (rad/s, critically damped), and goes in the same way
 * short of another vehicle tall enough to hide the car; on a boom that short it rises over the car (CHASE_RISE m with
 * none left). Under an awning (overhangs.ts) it dips to pass under it instead: CEILING_GAP under and kept that low from
 * CEILING_SIDE to its sides, but no lower than CEILING_LOW over the car's look point.
 */
const CHASE_SKIN = 0.35;
const CHASE_MIN = 0.35;
const CHASE_LEAD_IN = 0.3;
const CHASE_IN = 14;
const CHASE_OUT = 3.5;
const CHASE_RISE = 1.7;
const CEILING_GAP = 0.35;
const CEILING_SIDE = 0.9;
const CEILING_LOW = 0.3;

/** After a scene the view stands this far (rad) round from straight at whoever he talked to: they are seen past his right shoulder. */
const SCENE_ASIDE = 0.6;

/** The orbit over the dead player turns through about this much (rad) before the screen goes. */
const DEATH_ARC = 1.6;
/** Room (m) the death camera keeps to either side: the kit's shop fronts stand up to 0.4 m out of their walls. */
const DEATH_SIDE = 1;
/** How fast it comes round him (rad/s) and draws back (m/s) from over his shoulder at a wall. */
const DEATH_TURN = 1.2;
const DEATH_OUT = 4;

/** The foliage of a prop near a reset: its bounding spheres, to skip it cheaply, and points on its faces (see props.ts). */
interface Leaves {
  spheres: Array<{ x: number; y: number; z: number; r: number }>;
  points: number[];
}

/**
 * True when a camera at `cam` with this yaw and pitch, field of view and aspect sees no leaves
 * dissolving: no point of the foliage in its frame loses any of its fragments to the
 * dissolve (the camera inside a canopy fails too).
 */
function leavesClear(cam: V3, yaw: number, pitch: number, fovDeg: number, aspect: number, leaves: readonly Leaves[]): boolean {
  const f = { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) };
  const r = { x: -Math.cos(yaw), z: Math.sin(yaw) };
  // Up = right x forward (right has no y).
  const u = { x: -r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y };
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * aspect;
  for (const l of leaves) {
    let near = false;
    for (const s of l.spheres) {
      const d = Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z);
      // Inside a canopy's core (its insphere is over 0.79 of the radius): every way it looks is leaves.
      if (d < 0.79 * s.r) return false;
      if (d - s.r < FOLIAGE_FADE_FAR) near = true;
    }
    if (!near) continue;
    const p = l.points;
    for (let k = 0; k < p.length; k += 3) {
      const vx = p[k]! - cam.x;
      const vy = p[k + 1]! - cam.y;
      const vz = p[k + 2]! - cam.z;
      const z = vx * f.x + vy * f.y + vz * f.z;
      if (z <= 0 || foliageKept(Math.hypot(vx, vy, vz)) >= KEPT_UNSEEN) continue;
      if (Math.abs(vx * r.x + vz * r.z) < z * tanH && Math.abs(vx * u.x + vy * u.y + vz * u.z) < z * tanV) return false;
    }
  }
  return true;
}

/**
 * How far along the on-foot boom (from `from` along the unit vector `d`, `len` long) the lens first
 * touches a tree or palm trunk (`t`, Infinity for none; never under TRUNK_SKIP - 0.3, the old ray
 * stop's minimum) and which trunk that is. Trunks hugging his back (their near side within TRUNK_SKIP
 * along the boom) are ignored and go into `hugging`; with hysteresis (HUG_RELEASE, HOLD_RELEASE) for the
 * trunks that hugged last frame (`hugged`, while the view is `turning`: see HUG_HOLD) and the one holding
 * the boom back (`held`). Trunk colliders are vertical cylinders taller than the boom is high, so this is
 * the boom's track over the ground against each trunk's circle grown by LENS.
 */
function trunkStop(sim: ViewState, from: V3, d: V3, len: number, hugged: ReadonlySet<number>, turning: boolean, held: number, hugging: Set<number>): { t: number; id: number } {
  const stop = { t: Infinity, id: -1 };
  const h2 = d.x * d.x + d.z * d.z;
  if (h2 < 1e-6) return stop;
  const ex = from.x + d.x * len;
  const ez = from.z + d.z * len;
  const pad = 1 + LENS;
  sim.world.grid.query(Math.min(from.x, ex) - pad, Math.min(from.z, ez) - pad, Math.max(from.x, ex) + pad, Math.max(from.z, ez) + pad, (c) => {
    if (!isTrunk(c) || !c.circle) return;
    const ox = from.x - c.cx;
    const oz = from.z - c.cz;
    const r = c.r + LENS;
    // |from + d t - centre| = r over the ground: h2 t^2 + 2 b t + q = 0; the entry is the smaller root.
    const b = ox * d.x + oz * d.z;
    const q = ox * ox + oz * oz - r * r;
    const disc = b * b - h2 * q;
    if (disc < 0) return;
    const sq = Math.sqrt(disc);
    if ((-b + sq) / h2 <= 0) return;
    const t = Math.max(TRUNK_SKIP - 0.3, (-b - sq) / h2);
    if (t >= len) return;
    const y = from.y + d.y * t;
    if (y < c.y0 - LENS || y > c.y1 + LENS) return;
    // Along the boom to where it passes the trunk's centre, less the trunk's own radius.
    const skip = hugged.has(c.id) && turning ? HUG_RELEASE : c.id === held ? HOLD_RELEASE : TRUNK_SKIP;
    if (-b / h2 - c.r <= skip) hugging.add(c.id);
    else if (t < stop.t) {
      stop.t = t;
      stop.id = c.id;
    }
  });
  return stop;
}

/** Include an approaching boom at water level. The stream and trail on top stay outdoors. */
export function nearGrotto(world: StaticWorld, p: V3): boolean {
  return p.y < 21 && rectContains(GROTTO_BOX, p.x, p.z, SWIM_BOOM_FAR + FOOT_SHOULDER) && world.layout.plan.name === 'lakefront';
}

/** The crown of the passage curves down on either side. Probe its shoulders as well as the centre
 * so a turn past a sharp rib keeps the top corners of the lens clear, even with photo lens shift. */
export function grottoStop(from: V3, d: V3, length: number, gap: number): number {
  let stop = length + gap;
  const pad = 0.24 / (Math.hypot(d.x, d.z) || 1);
  for (const side of [0, pad, -pad]) {
    const t = grottoRay(from.x + side * d.z, from.y + (side ? 0.16 : 0), from.z - side * d.x, d.x, d.y, d.z, 0, stop);
    if (t >= 0) stop = t;
  }
  return Math.max(0, stop - gap);
}

/** The lowest the camera may be over (x, z): above the ground, and above the sea, whose surface is invisible from below. */
export function floorAt(world: StaticWorld, x: number, z: number, subjectY: number): number {
  return Math.max(world.groundHeight(x, z, subjectY), WATER_Y) + 0.35;
}

/** The highest the terrain reaches (curbs, rises, decks, ramps; see StaticWorld.groundHeight) over the box x0..x1, z0..z1. */
function terrainTop(world: StaticWorld, x0: number, z0: number, x1: number, z1: number): number {
  // Check the actual cliff or curved bridge under the sight line in this corner of the world.
  if (x0 <= CAVERN_BOX.maxX && x1 >= CAVERN_BOX.minX && z0 <= CAVERN_BOX.maxZ && z1 >= CAVERN_BOX.minZ && world.layout.plan.name === 'lakefront') return Infinity;
  if (x0 <= CROWN_BOX.maxX && x1 >= CROWN_BOX.minX && z0 <= CROWN_BOX.maxZ && z1 >= CROWN_BOX.minZ && world.layout.plan.name === 'lakefront') return Infinity;
  if (x0 <= KESTREL_BOX.maxX && x1 >= KESTREL_BOX.minX && z0 <= BRIDGE_BOX.maxZ && z1 >= KESTREL_BOX.minZ && world.layout.plan.name === 'lakefront') return Infinity;
  let top = CURB_H + Math.max(riseTop(world.layout.rises, x0, z0, x1, z1), riseTop(world.layout.country.rises, x0, z0, x1, z1));
  if (x0 <= SPAN.maxX && x1 >= SPAN.minX && z0 <= SPAN.maxZ && z1 >= SPAN.minZ) top = Math.max(top, CURB_H + CREST);
  if (z0 <= CREEK_SOUTH && z1 >= CREEK_NORTH) {
    for (const x of CREEK_X) if (x0 <= x + CREEK_HALF && x1 >= x - CREEK_HALF) top = Math.max(top, CURB_H + CREEK_CREST);
  }
  for (const d of world.layout.decks) {
    if (d.y <= top) continue;
    const r = d.frame.rot === 0 ? d.rect : worldBounds(d.frame, d.rect);
    if (r.minX <= x1 && r.maxX >= x0 && r.minZ <= z1 && r.maxZ >= z0) top = d.y;
  }
  for (const r of world.layout.ramps) {
    const reach = Math.hypot(r.length, r.width) / 2;
    if (CURB_H + r.height > top && r.x + reach >= x0 && r.x - reach <= x1 && r.z + reach >= z0 && r.z - reach <= z1) top = CURB_H + r.height;
  }
  return top;
}

/**
 * The lowest camera height over (cx, cz) from which the line down to the head point (tx, ty, tz) clears the terrain
 * between them (ground, decks and ramps) by SIGHT_MARGIN; -Infinity when no terrain there comes near the line (`cy`,
 * the camera's height as it stands, tells). A step in the ground is located between two samples to the centimetre,
 * so the line is never let through the corner of an edge.
 */
function sightFloor(world: StaticWorld, tx: number, ty: number, tz: number, cx: number, cy: number, cz: number): number {
  // terrainTop is at least curb height. A swimmer below it can skip that scan.
  const low = Math.min(ty, cy) - SIGHT_MARGIN;
  if (low > CURB_H && low > terrainTop(world, Math.min(tx, cx), Math.min(tz, cz), Math.max(tx, cx), Math.max(tz, cz))) return -Infinity;
  const ground = (s: number) => world.groundHeight(tx + (cx - tx) * s, tz + (cz - tz) * s, ty) + SIGHT_MARGIN;
  const n = Math.max(1, Math.ceil(Math.hypot(cx - tx, cz - tz) / SIGHT_STEP));
  let need = -Infinity;
  // A line grazing the very end of a pier can cross its corner entirely between samples. Take the
  // exact entry fraction for the flat, axis-aligned piers. Bridges can have a navigable underside.
  if (ty < CURB_H) {
    for (const d of world.layout.decks) {
      if (d.bridge || d.frame.rot !== 0 || d.y <= ty) continue;
      const r = d.rect;
      const at = rayAabb3(tx, 0, tz, cx - tx, 0, cz - tz, r.minX, -1, r.minZ, r.maxX, 1, r.maxZ, 1);
      if (at >= 0) need = Math.max(need, ty + (d.y + SIGHT_MARGIN - ty) / Math.max(1e-3, at));
    }
  }
  let s0 = 0;
  let g0 = ground(0);
  for (let i = 1; i <= n; i++) {
    const s = i / n;
    const g = ground(s);
    let at = s;
    if (g > g0 + 0.05) {
      // The ground steps up between the two samples: find where, and hold the line over the edge itself.
      let lo = s0;
      let hi = s;
      const mid = (g0 + g) / 2;
      for (let k = 0; k < 10; k++) {
        const m = (lo + hi) / 2;
        if (ground(m) > mid) hi = m;
        else lo = m;
      }
      at = Math.max(1e-3, lo);
    }
    need = Math.max(need, ty + (g - ty) / at);
    s0 = s;
    g0 = g;
  }
  return need;
}

/** AzurLink's rail camera (CameraController.railView): beside the leading car (m) and just over its roof, a little back. */
const RAIL_SIDE = 5;
const RAIL_UP = 4.2;
const RAIL_BACK = 6;
/** It looks at the beam this far (m) ahead of the leading car. */
const RAIL_AHEAD = 30;

export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  /** Horizontal view heading (same convention as entity headings). */
  yaw = 0;
  pitch = -0.12;
  sensitivity = 1;
  invertY = false;
  zoomLevel = 0;
  /** A streetcar's passenger sees it from above and behind, not from his seat (cameraKey). */
  private rideAbove = false;
  /** The last frame was seen from his seat in this section (seatView). */
  private rideIn: Vehicle | null = null;
  /** Ask for the chassis after its suspension has stepped for this frame. */
  driverMount?: (car: Vehicle, dt: number) => DriverMount | null;
  private driverChoice: Vehicle | null = null;
  private readonly driver = new DriverCamera();
  mode: CameraMode = 'title';
  /** The last update rode the train (railView): the next one off it starts again behind the player. */
  private railing = false;
  readonly ferry = new FerryCamera();
  readonly flight = new FlightCamera();
  readonly tram = new TramCamera();
  readonly meridian = new MeridianCamera();
  readonly lookout = new LookoutCamera();
  /** What his own fire does to his aim on foot. */
  private readonly climb = new AimClimb();
  private watchingFerry = false;
  private airborne: FlightCamera | TramCamera | FerryCamera | MeridianCamera = this.flight;
  private flying = false;
  /** The last frame was a story scene's (see sceneShot). */
  private filming = false;
  /** ...and whom it was with (null: nobody). */
  private filmed: Character | null = null;
  private readonly sceneAt: SceneView = { eye: new THREE.Vector3(), at: new THREE.Vector3(), fov: 40 };
  private vehYaw = 0;
  private orbitYaw = 0;
  private orbitPitch = 0;
  private lookIdle = 10;
  private readonly target = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly dir = new THREE.Vector3(0, 0, 1);
  private readonly chase = { back: 0, up: 0, pitch: 0 };
  /** The chase camera's weight (see CHASE_LAG): the car it follows, its forward speed last frame, its smoothed acceleration, how far the camera hangs back and its lean. */
  private chaseCar: Vehicle | null = null;
  private chaseSpeed = 0;
  private chaseAccel = 0;
  private chaseUsed = 0;
  private chaseLag = 0;
  /** How fast the camera swings after the car (rad/s, see SWING), and the look's way back behind it (see LOOK_BACK). */
  private vehYawVel = 0;
  private orbitYawVel = 0;
  private orbitPitchVel = 0;
  /** The player has turned the view himself since he got in or it last came back behind (see LOOK_HOLD). */
  private looked = false;
  /** A parked driver's view of the wheel being worked on at Dry Creek. */
  private serviceWheel = 0;
  private serviceClose = 0;
  /** The car's height last frame and the time since the last kerb (see KERB_MIN). */
  private chaseY = 0;
  /** The road's rise as the camera has got used to it, and its spring's speed (m/s, see CHASE_HEAVE). */
  private chaseClimb = 0;
  private chaseHeaveVel = 0;
  /** Whether the ground at a place is unpaved (see ROUGH_SHAKE). */
  unpaved?: (x: number, z: number, y: number) => boolean;
  private kerbT = 1;
  /** The chase boom's reach (m) and how far it dips under what hangs over it (m), with their springs' velocities (see CHASE_SKIN). */
  private chaseReach = Infinity;
  private chaseReachVel = 0;
  private dip = 0;
  private dipVel = 0;
  /** The share of the local player's pixels to draw as the camera comes to eye level under a low awning. */
  playerFade = 1;
  /** The awnings and canopies to keep the lens under. */
  overhangs: Overhangs | null = null;
  /** The Reduced motion setting: the chase camera keeps close behind, with no surge, lean, swing or widening lens. */
  reducedMotion = false;
  private roll = 0;
  private fov = 68;
  private dist = FOOT_BOOM;
  /** The on-foot boom the camera settles at when not aiming (m), for the zoom, the setting and the water. */
  private restBoom = FOOT_BOOM;
  /** How far (0..1) the camera has gone over to the swimmer's (see WET_EASE). */
  private wet = 0;
  /** How far (m) the on-foot camera stands over the line back from his head: FOOT_LIFT, FOOT_LIFT_AIM aiming, SWIM_LIFT in the water. */
  private lift = FOOT_LIFT;
  /**
   * The on-foot camera's weight (see FOOT_SWAY_OMEGA): its offset (m, over the ground) from where the boom puts it and
   * that offset's velocity, the velocity he had last frame, and how much of the offset is applied (none aiming).
   */
  private readonly sway = new THREE.Vector3();
  private readonly swayVel = new THREE.Vector3();
  private readonly lastVel = new THREE.Vector3();
  /** How much of the view's turn (rad) his velocity has not followed yet (in the air), see stepSway. */
  private turnOwed = 0;
  /** The view's yaw when lastVel was taken. */
  private lastVelYaw = 0;
  private swayOn = 0;
  private swayFresh = true;
  /** The weight as applied this frame (sway x swayOn), which rayFor() adds as update() does. */
  private readonly swayNow = new THREE.Vector3();
  private shakeAmt = 0;
  /** Seconds of play the shake / rumble noise has run (it stands still while paused). */
  private noiseT = 0;
  /** Random phase per axis and frequency, so the axes and every session move differently. */
  private readonly noisePhase = Array.from({ length: 18 }, () => Math.random() * Math.PI * 2);
  /** Speed rumble amplitude (m) for this frame. */
  private rumbleAmt = 0;
  /** Impact kick spring: offset (m) and its velocity (m/s). */
  private readonly kickPos = new THREE.Vector3();
  private readonly kickVel = new THREE.Vector3();
  /** Shake, rumble and kick added to the camera this frame (zero while paused). */
  private readonly offset = new THREE.Vector3();
  /** Boom length (m) the trunks behind the player allow (Infinity: none), eased in quickly and out slowly. */
  private trunkReach = Infinity;
  /** Trunks the boom ignored last frame and this one, for hugging the player's back (see trunkStop). */
  private hugging = new Set<number>();
  private huggingNow = new Set<number>();
  /** Set by reset() and on leaving a vehicle: the next on-foot frame has no earlier boom to glide from. */
  private freshBoom = true;
  /** The trunk the boom was last held back by (collider id, -1: none). */
  private heldBy = -1;
  /** The on-foot view's yaw and pitch last frame, and how long ago (s) it last turned (see HUG_HOLD). */
  private lastYaw = 0;
  private lastPitch = 0;
  private stillFor = Infinity;
  titleTour?: TitleTour;
  private titleT = 0;
  private deathT = 0;
  /** Where the orbit over him starts (clearDeathYaw). */
  private deathYaw = 0;
  /** The yaw it comes round to, and how far it has drawn back so far. */
  private deathGoal = 0;
  private deathBoom = Infinity;
  private wasInVehicle = false;
  private initialized = false;
  /** Where the player (or his vehicle) was last frame, for TELEPORT. */
  private readonly lastAt = new THREE.Vector3(Infinity, 0, 0);
  /**
   * The hand-over into or out of a vehicle (see ENTRY_TIME): how long ago (s) he got in or out, where the camera stood
   * and the point it looked at then, in the vehicle's frame (see toCar), and the vehicle he got out of.
   */
  private entryT = Infinity;
  private readonly entryPos = new THREE.Vector3();
  private readonly entryLook = new THREE.Vector3();
  private leftCar: Vehicle | null = null;
  /**
   * What rayFor() rebuilds the on-foot view from: whether the last update() framed the player on foot,
   * its shoulder offset, how much of it the boom's root stands out (a wall beside him, see SIDE_CLEAR), how far along
   * the boom the camera ended up (1 = not pulled in), how far it then rose (an edge between a swimmer and the camera)
   * and how far the view tilted down to keep him framed from up there, and the floor it was kept above.
   */
  private footView = false;
  /** While climbing in or stepping off, the boom pivots through the gunwale. Keep the lens clear like a chase camera. */
  private crossingBoat: Vehicle | null = null;
  private shoulder = FOOT_SHOULDER;
  /** How far out (m) the shoulder the boom runs from stands, eased between FOOT_SHOULDER and FOOT_SHOULDER_AIM. */
  private across = FOOT_SHOULDER;
  private atCounter = 0;
  private pivotK = 1;
  /** How fast pivotK moves (1/s, see BOOM_IN), and where it is going. */
  private pivotVel = 0;
  private pivotTo = 1;
  private boom = 1;
  private footLift = 0;
  private footTilt = 0;
  /** How far (0..1) the camera has risen over a short boom (see PERCH_RISE), and its spring's velocity. */
  private perch = 0;
  private perchVel = 0;
  /** The share of the short-boom view taken at eye level under a low shop awning. */
  private sheltered = 0;
  /** How far the perch moved the camera over the ground from its boom (m), for rayFor. */
  private readonly perchShift = { x: 0, z: 0 };
  /** Where the camera stood and looked on the perch as he died, for the death camera to glide from. */
  private readonly perchHeld = new THREE.Vector3();
  private readonly perchHeldDir = new THREE.Vector3();
  private floorY = -Infinity;
  private floorVel = 0;
  /** The sea whose drawn waves the camera stays above and follows a swimmer or a boat on (bindSea). */
  private sea: SeaWaveUniforms | null = null;
  /**
   * The drawn sea's height under the boat or the swimmer followed, eased so the camera rides the swell but not every bump
   * (a storm's chop would swing a swimmer's view up and down several times a second).
   */
  private seaLift = 0;
  /** The on-foot camera's shoulder: +1 his right, -1 his left (a swimmer's, see SIDE_SWAP), and where it is going. */
  private shoulderSide = 1;
  private sideTarget = 1;
  /** The point on the player the on-foot camera keeps in sight over raised ground (see SIGHT_HEAD), as the target moves. */
  private readonly head = new THREE.Vector3();
  /** What the last update() framed, for the pole and trunk dissolve: the head's centre on foot, else the target. */
  private readonly subject = new THREE.Vector3();
  /** Where the chase camera looks (a little ahead of and above its target). */
  private readonly chaseLook = new THREE.Vector3();
  private readonly bodyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly bodyTurn = new THREE.Quaternion();
  private readonly eyeTurn = new THREE.Euler();
  private readonly scratch = new THREE.Vector3();
  private readonly vehicleRay = new THREE.Vector3();
  /** The on-foot boom's reach (m) as it eases in and out (see BOOM_IN), how fast it moves, and its full length last frame. */
  private reachNow = Infinity;
  private reachVel = 0;
  private lenNow = 0;
  /** In a shop or the club, leave room beside the shoulder and ease into a lower perch. */
  private indoor = false;
  private grotto = false;
  /** On land (not in the water): footStop also stops the boom where its line meets the floor (see floorStop). */
  private onLand = true;
  private readonly eased = { x: 0, v: 0 };
  /** footStop's scratch: the boom a moment ahead (BOOM_LEAD), its root and the start of a corner's ray. */
  private readonly leadFrom = new THREE.Vector3();
  private readonly leadDir = new THREE.Vector3();
  private readonly corner = new THREE.Vector3();
  /** The camera's offset from the boom it stands on while liftSight shortens that (the shake and kick it carries). */
  private readonly boomOff = new THREE.Vector3();
  /** In the water (see GLIDE_RATE), the reach along the boom in metres, height added and tilt in radians. */
  private glideOn = false;
  private glideReach = Infinity;
  private glideUp = 0;
  private glideTilt = 0;
  /** How fast the on-foot view turns (rad/s, smoothed), for the glide's lead. */
  private yawRate = 0;
  /** liftSight's scratch: the boom a moment into the turn, and where the rule puts the camera now and there. */
  private readonly aheadFrom = new THREE.Vector3();
  private readonly aheadDir = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private readonly wantNow = { reach: 0, y: 0, moved: false };
  private readonly wantAhead = { reach: 0, y: 0, moved: false };
  baseFov = 68;
  /**
   * Looking through a rifle scope (the aim button with a scoped weapon on foot, see ScopeSpec): the view from the eye,
   * narrowed by the zoom level and swaying a little. The eye and the sway as of the last update().
   */
  scoped = false;
  private readonly eye = new THREE.Vector3();
  private swayYaw = 0;
  private swayPitch = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(68, aspect, NEAR, 2400);
    this.camera.position.set(0, 80, 200);
  }

  /**
   * The views that return before update() sets the camera's up vector (the title's, the train's, the scope's) stand
   * level: the chase camera's lean (see CHASE_ROLL) does not outlive it, as it did for whoever quit to the title or
   * raised a scope a moment after a corner.
   */
  private level(): void {
    this.roll = 0;
    this.camera.up.set(0, 1, 0);
  }

  /** Road cars add a driver's seat after the two chase distances. */
  cameraKey(sim: ViewState): void {
    if (this.lookout.active) this.lookout.next();
    else if (sim.activities.job?.kind === 'skyTram') this.tram.next();
    else if (sim.activities.job?.kind === 'meridian') this.meridian.next();
    else if (sim.activities.job?.kind === 'coastalFerry') this.ferry.next();
    else if (sim.activities.job?.kind === 'westwind') this.flight.next();
    else if (this.seatOf(sim)) this.rideAbove = !this.rideAbove;
    else if (this.driverChoice) this.driverChoice = null;
    else {
      const p = this.me(sim).character;
      const car = p.vehicle;
      if (this.zoomLevel === 1 && this.driverMount && p.state === 'inVehicle' && car?.driver === p && hasDriverView(car.kind)) this.driverChoice = car;
      this.zoomLevel = this.zoomLevel === 0 ? 1 : 0;
    }
  }

  /** The local player's car when seen from the driver's seat. */
  get atWheel(): Vehicle | null {
    return this.inside && this.driver.vehicle === this.inside ? this.inside : null;
  }

  get driverLens() {
    return this.atWheel ? { pan: this.orbitYaw, pitch: this.orbitPitch, lens: this.driver } : null;
  }

  /** The car or streetcar section seen from inside. */
  get inside(): Vehicle | null {
    return this.mode === 'play' && !this.filming ? this.rideIn : null;
  }

  /** The eye of the player in a streetcar's seat, in its section's frame; null: he is in none. */
  private seatOf(sim: ViewState): ReturnType<typeof passengerEye> {
    const me = this.me(sim);
    const { vehicle, seat, state } = me.character;
    return vehicle && state === 'inVehicle' && !me.down && !vehicle.destroyed ? passengerEye(vehicle.kind, seat, vehicle.cedarLoop) : null;
  }

  /** Mouse / stick look input in pixels (or equivalent). */
  look(dx: number, dy: number): void {
    if (this.watchingFerry) return;
    // Through a scope the mouse turns the view as much on screen as without it.
    const k = 0.0024 * this.sensitivity * (this.scoped ? Math.min(1, this.fov / this.baseFov) : 1);
    const ky = (this.invertY ? -1 : 1) * k;
    if (this.lookout.active) return this.lookout.pan(dx * k, dy * ky);
    if (this.flying) return this.airborne.look(dx * k, dy * ky);
    // During the crossing, turn both ends of the move with the player's look.
    // Turning just the destination held the view back and then whipped it round.
    const crossing = this.wasInVehicle ? this.chaseCar : this.leftCar;
    if (dx && crossing?.spec.class === 'boat' && this.entryT < (this.wasInVehicle ? ENTRY_TIME : BOAT_EXIT_TIME)) {
      this.entryPos.applyAxisAngle(THREE.Object3D.DEFAULT_UP, -dx * k);
      this.entryLook.applyAxisAngle(THREE.Object3D.DEFAULT_UP, -dx * k);
    }
    if (this.wasInVehicle) {
      const yaw = this.orbitYaw - dx * k, pitch = this.orbitPitch - dy * ky;
      if (this.atWheel) {
        this.orbitYaw = clamp(yaw, -DRIVER_PAN, DRIVER_PAN);
        this.orbitPitch = clamp(pitch, DRIVER_DOWN, DRIVER_UP);
      } else {
        this.orbitYaw = wrapAngle(yaw);
        this.orbitPitch = this.rideIn ? clamp(pitch, -0.9, 0.7) : clamp(pitch, -0.5, 0.6);
      }
    } else {
      this.yaw = wrapAngle(this.yaw - dx * k);
      // Steep enough to aim at the police helicopter orbiting overhead (about 1 rad up).
      this.pitch = clamp(this.pitch - dy * ky, PITCH_MIN, PITCH_MAX);
      this.climb.looked(-dy * ky);
    }
    // Any look input counts: a gentle stick pan at a high frame rate is well under a pixel per frame.
    if (dx !== 0 || dy !== 0) {
      this.lookIdle = 0;
      this.looked = true;
    }
  }

  /** The Camera shake setting: off, blasts add no shake, crashes and kerbs no kick, and speed no rumble. */
  get shakeEnabled(): boolean {
    return this.shakeOn;
  }

  set shakeEnabled(on: boolean) {
    this.shakeOn = on;
    if (on) return;
    this.shakeAmt = 0;
    this.kickPos.set(0, 0, 0);
    this.kickVel.set(0, 0, 0);
  }

  private shakeOn = true;

  /** The look-back key is held (set by the game each frame): in a vehicle the view cuts to its bonnet's side, looking out behind it. */
  lookBack = false;
  /** ...as drawn last frame. */
  private rearView = false;

  /** Shares the sea's wave uniforms: the camera stays above the drawn sea and rides it with a swimmer or a boat. */
  bindSea(u: SeaWaveUniforms): void {
    this.sea = u;
  }

  addShake(amount: number): void {
    if (!this.shakeOn) return;
    this.shakeAmt = Math.min(2, this.shakeAmt + amount);
  }

  /** How much blast shake the camera carries now (0: none). */
  get shake(): number {
    return this.shakeAmt;
  }

  /**
   * A jolt from a hit on the player's car: the camera swings towards the impact (dirX, dirZ point
   * from the car's centre to the contact) by up to min(0.35, strength / 60) m and springs back.
   * A hit with no horizontal direction (a landing) dips the camera instead.
   */
  addKick(dirX: number, dirZ: number, strength: number): void {
    if (!this.shakeOn || strength <= 0) return;
    const amp = Math.min(KICK_MAX, strength / 60);
    const len = Math.hypot(dirX, dirZ);
    const dir = len > 1e-3 ? new THREE.Vector3(dirX / len, 0, dirZ / len) : new THREE.Vector3(0, -1, 0);
    this.kickVel.addScaledVector(dir, amp / KICK_PEAK);
    // Kicks in quick succession never swing further than one full-strength kick.
    const maxVel = KICK_MAX / KICK_PEAK;
    if (this.kickVel.length() > maxVel) this.kickVel.setLength(maxVel);
  }

  /**
   * A shot of the player's own `weapon`: the camera is knocked back along the view and a little up by the kick spring and
   * springs back. A gun's strength grows with the square root of what one shot hits for (all its pellets), from about a
   * third for the SMG to the full RECOIL_BACK and RECOIL_UP for the shotgun, the sniper rifle and the launcher, times
   * `scale`. However fast it is called, the spring swings out along the recoil little further than one RECOIL_MAX kick: the
   * SMG or the rifle held down sways 2.5 to 3.5 cm back, a single shotgun blast swings 7 cm. Melee and thrown weapons, a scope's view
   * and the Camera shake setting off take none.
   */
  addRecoil(weapon: WeaponId, scale = 1, by: Character | null = null): void {
    if (by && !by.vehicle) this.climb.fired(weapon, by.aimZoom, by.crouch);
    if (!this.shakeOn || this.scoped || !isGun(weapon) || !(scale > 0)) return;
    const w = WEAPONS[weapon];
    const k = Math.min(1, Math.sqrt((w.damage * w.pellets) / RECOIL_REF)) * scale;
    const d = this.scratch.set(-this.dir.x * RECOIL_BACK, -this.dir.y * RECOIL_BACK + RECOIL_UP, -this.dir.z * RECOIL_BACK);
    const amp = d.length() * k;
    d.normalize();
    // How fast along the recoil the spring may still go, what it is already pushed out counting as speed it would swing
    // out with: from rest one RECOIL_MAX kick, from RECOIL_MAX out none.
    const pushed = this.kickPos.dot(d);
    const most = Math.sqrt(Math.max(0, RECOIL_MAX * RECOIL_MAX - pushed * pushed)) / KICK_PEAK;
    this.kickVel.addScaledVector(d, clamp(most - this.kickVel.dot(d), 0, amp / KICK_PEAK));
  }

  /** Story shots and in-car glances can face a different way from movement controls. */
  get listenerYaw(): number { return Math.atan2(this.dir.x, this.dir.z); }

  /** Ray through the centre of the screen. */
  aimRay(): { origin: V3; dir: V3 } {
    return {
      origin: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      dir: { x: this.dir.x, y: this.dir.y, z: this.dir.z },
    };
  }

  /**
   * The crosshair ray for the current yaw and pitch, without waiting for update().
   * aimRay() still points where the last frame looked, so a look and a shot in the same frame would miss.
   * On foot the view is rebuilt the way update() frames it, from the current target and distance (no smoothing step),
   * its root as far out over the shoulder, pulled in along the boom, lifted and tilted as far as the last frame's
   * collision did and kept above its floor (no new raycast).
   * In the chase view, while wasted and on the title screen it is aimRay().
   * It changes nothing.
   */
  rayFor(): { origin: V3; dir: V3 } {
    if (this.scoped) {
      const yaw = this.yaw + this.swayYaw;
      const pitch = this.pitch + this.swayPitch;
      const cp = Math.cos(pitch);
      return { origin: { x: this.eye.x, y: this.eye.y, z: this.eye.z }, dir: { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp } };
    }
    // (Handed over from a vehicle, the view drawn is not yet the boom's.)
    if (this.atWheel) {
      const o = this.camera.position;
      const d = this.driver.shot(this.scratch, this.orbitYaw, this.orbitPitch);
      return { origin: { x: o.x, y: o.y, z: o.z }, dir: { x: d.x, y: d.y, z: d.z } };
    }
    if (!this.footView || this.leftCar) return this.aimRay();
    const cy = Math.cos(this.pitch);
    const dx = Math.sin(this.yaw) * cy;
    const dy = Math.sin(this.pitch);
    const dz = Math.cos(this.yaw) * cy;
    const rx = -Math.cos(this.yaw);
    const rz = Math.sin(this.yaw);
    const t = this.target;
    const s = this.shoulder * this.pivotK;
    // The boom's root and the desired camera point of update()'s on-foot branch.
    const lx = t.x + rx * s;
    const lz = t.z + rz * s;
    const w = this.swayNow;
    const px = lx - dx * this.dist + w.x;
    const py = t.y - dy * this.dist + this.lift;
    const pz = lz - dz * this.dist + w.z;
    const k = this.boom;
    const view = this.pitch + this.footTilt;
    const cv = Math.cos(view);
    return {
      origin: { x: lx + (px - lx) * k + this.perchShift.x, y: Math.max(t.y + (py - t.y) * k + this.footLift, this.floorY), z: lz + (pz - lz) * k + this.perchShift.z },
      dir: { x: Math.sin(this.yaw) * cv, y: Math.sin(view), z: Math.cos(this.yaw) * cv },
    };
  }

  /**
   * What the interaction markers fade by (MarkerView.syncMarkers) while the last update() framed him on foot: the view's
   * heading over the ground and how deep his head stands along it from the camera as it stands this frame (m, over the
   * ground). Null otherwise (in a vehicle, through a scope, wasted): there they fade by distance from the lens. (The
   * length the boom settles at, which it used to hand over, faded a marker level with him to nothing whenever the camera
   * stood nearer him: looking down, aiming, a wall 2 m behind him, the first frame of the far zoom.)
   */
  markerView(): { dx: number; dz: number; boom: number } | null {
    if (!this.footView) return null;
    const dx = Math.sin(this.yaw);
    const dz = Math.cos(this.yaw);
    const c = this.camera.position;
    return { dx, dz, boom: (this.target.x - c.x) * dx + (this.target.z - c.z) * dz };
  }

  /** Id of the player slot the camera follows. */
  localPlayerId = 0;

  private me(sim: ViewState): PlayerView {
    return playerOf(sim, this.localPlayerId);
  }

  update(dt: number, sim: ViewState, aiming: boolean): void {
    this.lookIdle += dt;
    const wasScoped = this.scoped;
    // Behind the menu (no time passing) the scope's view holds, its lens with it: the menu's frame comes without the aim
    // button, and dropped the camera 2.6 m from his eye to the aiming boom on a 17 degree lens.
    if (dt <= 0 && wasScoped && this.mode === 'play') return;
    this.scoped = false;
    this.footView = false;
    this.crossingBoat = null;
    this.playerFade = 1;
    this.footLift = 0;
    this.footTilt = 0;
    this.perchShift.x = this.perchShift.z = 0;
    const crossing = sim.interactions.lastSailing;
    if (this.mode === 'play' && sim.interactions.watchingFerry && crossing !== undefined) {
      // Watch from just beyond the locked gate. The forward pair of pilings
      // passes below the lens, with both ends of the ferry in the frame.
      this.watchingFerry = true;
      const cam = this.camera;
      const p = ferryPose(this.reducedMotion ? 19 : crossing);
      cam.position.set(FERRY_SLIP.x, 9.1, FERRY_SLIP.z + 5);
      this.subject.set(p.x, 4.1, p.z);
      this.target.copy(this.subject);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.subject);
      cam.getWorldDirection(this.dir);
      this.yaw = Math.atan2(this.dir.x, this.dir.z);
      this.pitch = Math.asin(clamp(this.dir.y, -1, 1));
      const width = this.reducedMotion ? 50 : 26;
      cam.fov = this.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(width / (Math.min(2, cam.aspect) * 45)));
      cam.updateProjectionMatrix();
      return;
    }
    if (this.watchingFerry) this.reset(sim);
    if (this.mode === 'play' && sim.interactions.lookout) {
      this.lookout.update(this.camera, auroraVisible(sim.clock, sim.weather.state.cloud), sim.interactions.lookout, dt);
      this.camera.getWorldDirection(this.dir);
      this.yaw = this.lookout.yaw;
      this.pitch = this.lookout.pitch;
      this.fov = this.camera.fov;
      this.subject.copy(this.camera.position);
      this.target.copy(this.subject);
      return;
    }
    if (this.lookout.active) this.reset(sim);
    const job = sim.activities.job;
    if (this.mode === 'play' && (job?.kind === 'westwind' || job?.kind === 'skyTram' || job?.kind === 'meridian' || (job?.kind === 'coastalFerry' && job.elapsed >= 0))) {
      this.flying = true;
      if (job.kind === 'skyTram') {
        this.airborne = this.tram;
        this.tram.update(this.camera, job, this.reducedMotion, sim.activities.tram?.up);
      } else if (job.kind === 'meridian') {
        this.airborne = this.meridian;
        this.meridian.update(this.camera, job, this.reducedMotion);
      } else if (job.kind === 'coastalFerry') {
        this.airborne = this.ferry;
        this.ferry.update(this.camera, job, this.sea, this.reducedMotion);
      } else {
        this.airborne = this.flight;
        this.flight.update(this.camera, job, this.sea, this.reducedMotion);
      }
      this.fov = this.camera.fov;
      this.camera.getWorldDirection(this.dir);
      this.yaw = Math.atan2(this.dir.x, this.dir.z);
      this.pitch = Math.asin(clamp(this.dir.y, -1, 1));
      this.subject.copy(this.airborne.frame.position);
      this.subject.y += 2.1;
      this.target.copy(this.subject);
      return;
    }
    if (this.flying) {
      this.level();
      this.reset(sim);
    }
    // (The near plane comes in only over a short boom on foot: see perchOverShortBoom.)
    if (this.camera.near !== NEAR) {
      this.camera.near = NEAR;
      this.camera.updateProjectionMatrix();
    }
    if (this.mode === 'title') {
      this.updateTitle(dt);
      return;
    }
    const me = this.me(sim);
    if (monorailRide(sim, me)) return this.railView(sim, dt);
    // Off the train at the far station: the camera starts again behind him there.
    if (this.railing) this.reset(sim);
    const scene = me.id === 0 ? sim.missions.scene : null;
    if (scene) return this.sceneShot(scene, sceneView(sim.world, sim.vehicles, scene, me.character, sim.time, this.reducedMotion, this.sceneAt));
    const opening = me.id === 0 ? sim.missions.opening : null;
    if (opening) return this.sceneShot(null, openingView(sim.world, opening, sim.time, this.reducedMotion, this.sceneAt));
    const speaker = me.id === 0 ? conversation(sim) : undefined;
    if (speaker) {
      if (speaker.listening) {
        // On the headland beside the last row. Looking through the crop
        // from the player's position completely hides the deputy.
        const at = speaker.contact.pos, shot = this.sceneAt;
        const wide = speaker.shot === 'wide';
        shot.eye.set(at.x + (wide ? 6.7 : 3.6), at.y + 1.65, at.z - (wide ? 3.1 : 3.5));
        shot.at.set(at.x, at.y + (wide ? 1.05 : 1.44), at.z);
        shot.fov = wide ? 22 : 15;
        return this.sceneShot(speaker, shot);
      }
      return this.sceneShot(speaker, sceneView(sim.world, sim.vehicles, speaker, me.character, sim.time, this.reducedMotion, this.sceneAt));
    }
    const car = this.driverChoice;
    if (car) {
      if (car !== me.character.vehicle || car.driver !== me.character || me.character.state !== 'inVehicle' || me.down || car.destroyed) this.driverChoice = null;
      else if (!this.lookBack) {
        const mount = this.driverMount?.(car, dt);
        if (mount) return this.driveView(sim, car, mount, dt);
      }
    }
    const eye = this.rideAbove ? null : this.seatOf(sim);
    if (eye) return this.seatView(sim, me.character.vehicle!, eye, dt);
    // Off the streetcar, or out over it: a cut, the way between is through its side.
    if (this.rideIn) this.reset(sim);
    // The scene is over: behind him again, as it cut away from him, and to one side of whom he talked to, who would stand
    // hidden behind him.
    if (this.filming) {
      const met = this.filmed;
      this.reset(sim);
      this.fov = this.baseFov;
      const p = me.character;
      if (met && met !== p && !p.vehicle && Math.hypot(met.pos.x - p.pos.x, met.pos.z - p.pos.z) < 4) {
        this.yaw = this.lastYaw = wrapAngle(Math.atan2(met.pos.x - p.pos.x, met.pos.z - p.pos.z) + SCENE_ASIDE);
      }
    }
    const p = me.character;
    const v = p.vehicle;
    const cam = this.camera;
    if (!this.initialized) {
      this.initialized = true;
      this.yaw = p.heading;
      this.target.set(p.pos.x, p.pos.y + 1.55 - crouchDrop(p) * 0.85, p.pos.z);
    }
    // Moved further in a frame than he or his vehicle could go (a mission's script putting him somewhere, which does not
    // reset the camera: the follow point glided across in about 0.2 s): the camera starts again behind him there.
    const at = v ? v.pos : p.pos;
    const pace = v ? v.speed : Math.hypot(p.vel.x, p.vel.y, p.vel.z);
    if (Number.isFinite(this.lastAt.x) && Math.hypot(at.x - this.lastAt.x, at.y - this.lastAt.y, at.z - this.lastAt.z) > TELEPORT + pace * dt * 2) this.reset(sim);
    this.lastAt.set(at.x, at.y, at.z);
    if (v && !this.wasInVehicle) {
      // From where the camera stands and looks now (after a reset it starts behind the vehicle instead, see reset()).
      this.entryT = 0;
      this.leftCar = null;
      toCar(v, cam.position, this.entryPos);
      toCar(v, this.scratch.copy(cam.position).addScaledVector(this.dir, Math.max(1, cam.position.distanceTo(this.target))), this.entryLook);
      this.vehYaw = v.heading;
      this.vehYawVel = 0;
      // Boarding from the bow can leave a half turn to get behind the boat. Hold the chosen
      // view until it gets under way, as when the player turns to look around at the helm.
      this.looked = v.spec.class === 'boat';
      this.serviceClose = 0;
      this.orbitYaw = wrapAngle(this.yaw - v.heading);
      this.orbitPitch = 0;
      this.shoulderSide = 1;
      this.sideTarget = 1;
    } else if (!v && this.wasInVehicle) {
      this.yaw = wrapAngle(this.vehYaw + this.orbitYaw);
      this.pitch = RESET_PITCH;
      // The boom starts afresh behind him (the hand-over below brings the camera there), so a trunk in the way is a cut,
      // as after a reset.
      this.freshBoom = true;
      // The follow point starts at his head: eased from the car's (in its body), the boom's root began inside the car.
      this.target.set(p.pos.x, p.pos.y + 1.58 * p.appearance.height - crouchDrop(p) * 0.85, p.pos.z);
      this.dist = this.restBoom;
      const car = this.chaseCar;
      if (car && !car.removed) {
        this.leftCar = car;
        this.entryT = 0;
        if (car.spec.class === 'boat' && p.pos.y <= WATER_Y) this.target.y = WATER_Y - SWIM_FLOAT + 1.6 + this.seaLift;
        toCar(car, cam.position, this.entryPos);
        // For the short swim boom, use comparable look distances at both ends.
        // A point 16 m down the course held the tilt back until the last few frames.
        const depth = car.spec.class === 'boat' ? 3 : Math.max(1, cam.position.distanceTo(this.chaseLook));
        toCar(car, this.scratch.copy(cam.position).addScaledVector(this.dir, depth), this.entryLook);
      }
    }
    this.wasInVehicle = !!v;

    let lookFrom: THREE.Vector3;
    let fovTarget = this.baseFov;
    let swimming = false;
    // In the water and not aiming: raised ground is looked over (liftSight) rather than stopping the boom.
    let lookOver = false;
    this.rumbleAmt = 0;
    if (me.down && me.deathKind === 'wasted') {
      if (this.deathT === 0 && this.perch > 0) {
        this.perchHeld.copy(cam.position);
        cam.getWorldDirection(this.perchHeldDir);
      }
      if (this.deathT === 0) {
        this.deathGoal = this.clearDeathYaw(sim, p.pos);
        // With his back to a wall it glides round to the open side; anywhere else the cut to the body is a cut.
        this.deathYaw = this.perch > 0 ? this.yaw : this.deathGoal;
        this.deathBoom = this.perch > 0 ? cam.position.distanceTo(this.target) : Infinity;
      }
      this.deathYaw += clamp(wrapAngle(this.deathGoal - this.deathYaw), -DEATH_TURN * dt, DEATH_TURN * dt);
      this.deathT += dt;
      const tx = p.pos.x;
      const tz = p.pos.z;
      this.target.lerp(new THREE.Vector3(tx, p.pos.y + 0.5, tz), 1 - Math.exp(-6 * dt));
      const a = this.deathYaw + this.deathT * 0.35;
      const r = 6 + this.deathT * 0.6;
      this.desired.set(tx - Math.sin(a) * r, p.pos.y + 3 + this.deathT * 0.8, tz - Math.cos(a) * r);
      lookFrom = this.target.clone();
      this.dir.copy(this.target).sub(this.desired).normalize();
    } else if (v) {
      this.deathT = 0;
      const speed = v.speed;
      const cls = v.spec.class;
      const calm = this.reducedMotion;
      // The way it is going, off its nose: the camera follows that, so a slide shows its flank (see SWING).
      const slip = speed > 0.1 ? wrapAngle(Math.atan2(v.vel.x, v.vel.z) - v.heading) : 0;
      const going = smoothstep(SWING_SLOW, SWING_FAST, speed) * (1 - smoothstep(SPIN_FULL, SPIN_GONE, Math.abs(slip)));
      const behind = v.heading + clamp(slip, -SLIP_MAX[cls], SLIP_MAX[cls]) * going;
      const late = wrapAngle(this.vehYaw - behind);
      const stiff = calm ? SWING_CALM : (v.airborne ? SWING_AIR : SWING[cls]) * Math.min(SWING_STIFF, 1 + (late / SWING_FAR) ** 2);
      if (dt > 0) {
        spring(late, this.vehYawVel, 0, stiff, dt, this.eased);
        this.vehYaw = wrapAngle(behind + this.eased.x);
        this.vehYawVel = this.eased.v;
      }
      // Follow the repair on an idle chase camera. A stick/mouse look keeps its
      // normal priority until the driver pulls away. Leave the far view alone.
      const wheel = sim.interactions.serviceWheel;
      const follow = wheel !== undefined && !calm && !this.looked && !this.lookBack && this.zoomLevel === 0;
      if (follow) this.serviceWheel = wheel;
      if (follow || this.serviceClose) {
        this.serviceClose = damp(this.serviceClose, follow ? 1 : 0, follow ? 1.4 : 4.8, dt);
        if (this.serviceClose < 0.001 && !follow) this.serviceClose = 0;
      }
      const flank = this.serviceWheel % 2 ? 1 : -1;
      const front = this.serviceWheel < 2;
      if (this.lookIdle > LOOK_HOLD && (speed > LOOK_HOLD_SPEED || !this.looked)) {
        const angle = follow ? flank * (front ? 1.46 : 0.9) : 0;
        spring(this.orbitYaw, this.orbitYawVel, angle, follow ? 1.65 : LOOK_BACK, dt, this.eased);
        this.orbitYaw = this.eased.x;
        this.orbitYawVel = this.eased.v;
        spring(this.orbitPitch, this.orbitPitchVel, 0, LOOK_BACK, dt, this.eased);
        this.orbitPitch = this.eased.x;
        this.orbitPitchVel = this.eased.v;
        if (Math.abs(this.orbitYaw) < 0.02 && Math.abs(this.orbitPitch) < 0.02) this.looked = false;
      } else {
        this.orbitYawVel = this.orbitPitchVel = 0;
      }
      const rear = this.lookBack;
      if (rear !== this.rearView) {
        // A cut each way: nothing swings or eases over it.
        this.rearView = rear;
        this.chaseReach = Infinity;
        this.dip = this.dipVel = 0;
        this.floorY = -Infinity;
        this.entryT = Infinity;
      }
      const yaw = rear ? v.heading + Math.PI : this.vehYaw + this.orbitYaw;
      this.yaw = wrapAngle(yaw);
      const s = v.spec;
      // Selling the speed: from 10 m/s the camera drops and draws back as the lens widens (see chaseOffset and chaseFov),
      // by the absolute speed rather than the fraction of each car's top speed.
      const k = calm ? 0 : smoothstep(10, 48, speed);
      const boom = chaseOffset(s, k, this.zoomLevel === 1, rear ? 0 : this.orbitPitch, this.chase);
      // Its weight: behind a car pulling away, up on one braking, leaning into the turn.
      const same = this.chaseCar === v;
      const gained = dt > 0 && same && !calm ? clamp(v.forwardSpeed - this.chaseSpeed, -Math.max(25 * dt, CHASE_BLOW), 25 * dt) / dt : 0;
      this.chaseCar = v;
      this.chaseSpeed = v.forwardSpeed;
      this.chaseAccel = damp(this.chaseAccel, gained, 8, dt);
      this.chaseUsed = damp(this.chaseUsed, this.chaseAccel, 1 / CHASE_LAG_SETTLE, dt);
      this.chaseLag = damp(this.chaseLag, clamp((this.chaseAccel - this.chaseUsed) * CHASE_LAG, -CHASE_LAG_IN, CHASE_LAG_OUT), CHASE_LAG_RATE, dt);
      // Over a kerb or a step at speed: a knock.
      this.kerbT += dt;
      const popped = Math.abs(v.pos.y - this.chaseY);
      if (same && dt > 0 && cls !== 'boat' && !v.airborne && speed > 5 && popped > KERB_MIN + speed * dt * 0.25 && popped < KERB_MAX && this.kerbT > KERB_EVERY) {
        this.kerbT = 0;
        this.addKick(0, 0, 60 * (KERB_KICK + 0.0007 * Math.min(40, speed)));
      }
      const rise = same && dt > 0 && Math.abs(v.pos.y - this.chaseY) < 1 ? clamp((v.pos.y - this.chaseY) / dt, -15, 15) : 0;
      this.chaseClimb = same ? damp(this.chaseClimb, rise, CHASE_CLIMB, dt) : 0;
      this.chaseY = v.pos.y;
      const lean = this.shakeOn && !calm && !rear && !v.airborne && s.class !== 'boat' ? clamp(-v.angVel * v.forwardSpeed * CHASE_ROLL, -CHASE_ROLL_MAX, CHASE_ROLL_MAX) : 0;
      this.roll = damp(this.roll, lean, 5, dt);
      const close = rear ? 0 : this.serviceClose;
      const back = boom.back + (rear ? 0 : this.chaseLag) + (5.15 - boom.back) * close;
      // A boat afloat rides the drawn swell (the sim's sea is flat): the camera rises and falls with it.
      const afloat = s.class === 'boat' && !v.inWater && Math.abs(v.pos.y - WATER_Y) < 0.05;
      this.seaLift = damp(this.seaLift, afloat ? seaHeightAt(this.sea, v.pos.x, v.pos.z) : 0, 3, dt);
      // The follow point eases after the car, which alone would leave it a frame's travel / `ease` behind (3 m at
      // 200 km/h, a pull-back nobody asked for): it aims that far ahead of the car, and so keeps up with it at any
      // steady speed while still easing out a jolt.
      const ease = 1 - Math.exp(-18 * dt);
      const ahead = ease > 1e-6 ? (dt * (1 - ease)) / ease : 0;
      const aimY = v.pos.y + s.height * CHASE_TARGET_Y + this.seaLift;
      const bob = this.target.y + this.chaseClimb * dt - aimY;
      this.target.lerp(new THREE.Vector3(v.pos.x + v.vel.x * ahead, aimY, v.pos.z + v.vel.z * ahead), ease);
      if (same && dt > 0 && cls !== 'boat' && Math.abs(bob) < 2) {
        spring(bob, this.chaseHeaveVel, 0, CHASE_HEAVE, dt, this.eased);
        this.chaseHeaveVel = this.eased.v;
        this.target.y = aimY + clamp(this.eased.x, -CHASE_BOB, CHASE_BOB);
      } else this.chaseHeaveVel = 0;
      this.desired.set(this.target.x - Math.sin(yaw) * back, this.target.y + boom.up + (0.81 - boom.up) * close, this.target.z - Math.cos(yaw) * back);
      this.dipUnder(v, dt);
      const lead = CHASE_LEAD + CHASE_LEAD_SPEED * k;
      // Hung back in a turn, it looks some way into it (not while the player looks elsewhere).
      const into = rear ? yaw : yaw - clamp(wrapAngle(this.vehYaw - v.heading) * SWING_LOOK, -SWING_LOOK_MAX, SWING_LOOK_MAX) * Math.max(0, Math.cos(this.orbitYaw)) * (v.forwardSpeed > 0 ? smoothstep(SWING_SLOW, SWING_FAST, speed) : 0);
      // The player's look up or down moves the look point by half the angle (the boom's own rise and fall, see
      // chaseOffset, does the rest): at the upper limit the car is still in the bottom of the frame.
      this.chaseLook.set(this.target.x + Math.sin(into) * lead, this.target.y + 0.3 + Math.tan(rear ? 0 : this.orbitPitch * 0.5) * (boom.back + lead), this.target.z + Math.cos(into) * lead);
      if (close) {
        const x = -flank * (v.halfW + 0.16), z = (front ? 0.48 : -0.48) * v.halfL;
        const a = Math.sin(v.heading), b = Math.cos(v.heading);
        this.chaseLook.x += (v.pos.x + b * x + a * z - this.chaseLook.x) * close;
        this.chaseLook.z += (v.pos.z - a * x + b * z - this.chaseLook.z) * close;
        this.chaseLook.y += (v.pos.y + 0.88 - this.chaseLook.y) * close;
      }
      if (this.entryT < ENTRY_TIME) this.handOver(v, dt);
      this.dir.copy(this.chaseLook).sub(this.desired).normalize();
      lookFrom = this.target.clone();
      fovTarget = chaseFov(this.baseFov, calm ? 0 : speed) * (1 - 0.15 * close);
      this.rumbleAmt = this.shakeOn && !calm ? 0.035 * smoothstep(24, 58, speed) : 0;
      if (this.shakeOn && !calm && cls !== 'boat' && !v.airborne && speed > ROUGH_FROM && this.unpaved?.(v.pos.x, v.pos.z, v.pos.y)) {
        this.rumbleAmt += ROUGH_SHAKE * smoothstep(ROUGH_FROM, ROUGH_FULL, speed);
      }
      this.pitch = Math.asin(clamp(this.dir.y, -1, 1));
    } else {
      this.deathT = 0;
      const boat = this.crossingBoat = p.state === 'entering' && p.enterTarget?.spec.class === 'boat' ? p.enterTarget : null;
      const splash = this.leftCar?.spec.class === 'boat' && p.state === 'normal' && p.pos.y <= WATER_Y;
      swimming = p.state === 'swimming' || splash || (!!boat && boardsFromWater(p.pos.y));
      // The camera cannot dip under the sea surface, so looking up from the water would lose the swimmer;
      // swimmers cannot aim either, so they keep the wider camera.
      if (swimming && this.pitch > 0.3) this.pitch = 0.3;
      if (dt > 0) {
        this.climb.update(dt);
        this.yaw = wrapAngle(this.yaw + this.climb.step.yaw);
        this.pitch = clamp(this.pitch + this.climb.step.pitch, PITCH_MIN, PITCH_MAX);
      }
      const aim = aiming && !swimming;
      const scope = aim && p.state === 'normal' && p.alive ? WEAPONS[p.inventory.current].scope : undefined;
      if (scope) return this.scopeView(dt, p, scope.zooms[Math.min(scope.zooms.length - 1, Math.max(0, p.scopeLevel))]!, scope.sway, wasScoped);
      this.grotto = nearGrotto(sim.world, p.pos);
      lookOver = !aim && (swimming || p.pos.y < WATER_Y || !!boat);
      const lying = p.state === 'knocked' || p.state === 'dead';
      // A swimmer rides the drawn swell (CrowdView.swim), the camera eased after him as after a boat.
      this.seaLift = damp(this.seaLift, swimming ? seaHeightAt(this.sea, p.pos.x, p.pos.z) : 0, 3, dt);
      const headY = swimming ? 1.6 + this.seaLift : lying ? 0.7 : 1.58 * p.appearance.height - crouchDrop(p) * (p.cover === 1 ? COVER_SINK : 0.85);
      // The follow point eases after him (a step up a kerb, a landing), aiming as far ahead of him as that easing alone
      // would leave it behind, so at a steady pace it keeps up (it trailed a sprinter by 0.34 m, a tenth of the boom).
      const ease = 1 - Math.exp(-22 * dt);
      const ahead = ease > 1e-6 ? (dt * (1 - ease)) / ease : 0;
      // (Up and down too: falling at 20 m/s it trailed him by 0.9 m.)
      this.scratch.set(p.pos.x + p.vel.x * ahead, p.pos.y + headY + p.vel.y * ahead, p.pos.z + p.vel.z * ahead);
      // The destination of the hand-over is at the waterline. Following the falling feet
      // would send that boom through the rail and pull it abruptly back at the splash.
      if (splash) this.scratch.y = WATER_Y - SWIM_FLOAT + headY;
      // His feet stay put in the sim during the climb. Follow his rise over the rail and the step across
      // to the helm so the chase camera starts looking at the skipper, even from the end of the pier.
      const climb = boat ? boatBoardProgress(p, boat) : 0;
      let side = 1;
      if (boat) {
        const t = climb;
        // From the bow or stern he swims round to the side before pulling in.
        // A straight pan to the helm left him behind the camera on a long approach.
        const local = toCar(boat, p.pos, this.aheadFrom);
        side = local.x < -0.035 ? -1 : 1;
        local.x += (side * (boat.halfW + 0.43) - local.x) * smoothstep(0, 0.29, t);
        local.z += (-0.48 - local.z) * smoothstep(0.04, 0.34, t);
        local.multiplyScalar(1 - smoothstep(0.36, 0.94, t));
        fromCar(boat, local, this.aheadDir);
        this.scratch.x = this.aheadDir.x;
        this.scratch.z = this.aheadDir.z;
        const at = boat.pos.y + 1.18 + this.seaLift;
        this.scratch.y += (at - this.scratch.y) * smoothstep(swimming ? 0.19 : 0.05, swimming ? 0.68 : 1, t);
      }
      this.target.lerp(this.scratch, ease);
      this.stepSway(dt, p.vel, aim || swimming || lying);
      // `aiming` is the aim button (Character.aimZoom): hip fire keeps the wide view.
      // In the water (swimming, wading, or dropping into it off a boat or a quay) the boom, the lift and the lens go over
      // to the swimmer's, and back on the way out, at WET_EASE.
      this.wet = damp(this.wet, swimming || p.pos.y < WATER_Y ? 1 : 0, WET_EASE, dt);
      const wet = this.wet;
      this.lift = damp(this.lift, aim ? FOOT_LIFT_AIM : FOOT_LIFT + (SWIM_LIFT - FOOT_LIFT) * wet, 10, dt);
      const swimBoom = Math.max(this.zoomLevel === 1 ? SWIM_BOOM_FAR : SWIM_BOOM, FOOT_FRAME_BELOW / Math.tan((this.baseFov * Math.PI) / 360));
      // Through the tight turns use the shorter pair of walking distances, centred over the swimmer.
      const extend = this.grotto ? 0 : wet;
      this.restBoom = footBoom(this.baseFov, this.zoomLevel === 1) * (1 - extend) + swimBoom * extend;
      const serving = aim || this.reducedMotion || this.zoomLevel === 1 ? 0 : counterView(sim, p, this.yaw);
      this.atCounter = damp(this.atCounter, serving, 5, dt);
      this.dist = damp(this.dist, aim ? FOOT_BOOM_AIM : this.restBoom - this.atCounter, 10, dt);
      const cy = Math.cos(this.pitch);
      this.dir.set(Math.sin(this.yaw) * cy, Math.sin(this.pitch), Math.cos(this.yaw) * cy);
      const rx = -Math.cos(this.yaw);
      const rz = Math.sin(this.yaw);
      // (Eased like the framing: the sea takes a swimmer 0.4 m down in one frame as he lands in it.)
      this.head.set(this.target.x, this.target.y + (swimming ? SIGHT_HEAD_SWIM : SIGHT_HEAD), this.target.z);
      // Over his right shoulder; a swimmer's camera takes the left one where that sees him better (SIDE_SWAP).
      // Out to the aim's shoulder and back as the boom draws in and out (at 10/s, as the lift): at once, pressing aim
      // moved the camera 0.2 m sideways in a frame, and the menu's frame (the aim released, no time passing) snapped it back.
      const club = sim.world.orbit;
      const inHall = club && p.pos.y < ORBIT_TOP && inOrbit(club, p.pos.x, p.pos.z);
      const shop = sim.world.places.containing(p.pos.x, p.pos.z);
      this.indoor = !!inHall || (!!shop && p.pos.y < shop.ceiling);
      // Let the player see the comic past his own head from the middle of the aisle.
      const watching = inHall && p.pos.y < 2.6 && Math.cos(this.yaw - club.rot) < -0.75;
      const offset = aim ? FOOT_SHOULDER_AIM : swimming && this.grotto ? 0 : watching ? 0.96 : FOOT_SHOULDER + 0.64 * this.atCounter;
      this.across = this.freshBoom ? offset : damp(this.across, offset, 10, dt);
      const across = this.across;
      this.sideTarget = swimming && !this.grotto ? this.openSide(sim, across, rx, rz) : p.cover && p.coverSide < 0 ? -1 : 1;
      this.shoulderSide = damp(this.shoulderSide, this.sideTarget, SIDE_RATE, dt);
      const shoulder = across * this.shoulderSide;
      this.footView = true;
      this.shoulder = shoulder;
      // The boom's root: out over his shoulder from his head (right of the camera is (-cos yaw, sin yaw), so he stands
      // left of the crosshair), short of a wall beside him (SIDE_CLEAR), easing in and out as the boom does (BOOM_IN).
      const room = this.sideRoom(sim, this.target, this.yaw, shoulder);
      if (this.freshBoom || dt <= 0) {
        this.pivotK = Math.min(room, this.freshBoom ? room : this.pivotK);
        this.pivotVel = 0;
        this.pivotTo = this.pivotK;
      } else {
        const turn = clamp(this.yawRate * BOOM_LEAD, -BOOM_LEAD_MAX, BOOM_LEAD_MAX);
        const ahead = this.leadFrom.set(this.target.x + p.vel.x * BOOM_LEAD_MOVE, this.target.y, this.target.z + p.vel.z * BOOM_LEAD_MOVE);
        const soft = Math.min(room, this.sideRoom(sim, ahead, this.yaw + turn, shoulder), this.shopDoorSide(sim.world, this.target, shoulder, rx, rz));
        this.pivotTo = soft;
        spring(this.pivotK, this.pivotVel, soft, soft < this.pivotK ? BOOM_IN : BOOM_OUT, dt, this.eased);
        let k = Math.min(this.eased.x, room);
        // Going back out, never so far that the boom from there is shorter than the boom now: past a building's corner
        // with the wall at his right hand, the root easing back out swung the boom into the corner behind him and cut it
        // 1.9 m in a frame. It waits there until there is room.
        if (k > this.pivotK && Number.isFinite(this.reachNow) && this.reachNow > 0.05) {
          const o = shoulder * k;
          const from = this.leadFrom.set(this.target.x + rx * o, this.target.y, this.target.z + rz * o);
          const back = this.leadDir.set(-this.dir.x, -this.dir.y, -this.dir.z);
          if (this.footStop(sim, from, back, this.reachNow, undefined, false) < this.reachNow - 0.01) k = this.pivotK;
        }
        this.pivotVel = k === this.eased.x ? this.eased.v : 0;
        this.pivotK = k;
      }
      const out = shoulder * this.pivotK;
      lookFrom = new THREE.Vector3(this.target.x + rx * out, this.target.y, this.target.z + rz * out);
      const w = this.swayNow;
      this.desired.set(lookFrom.x - this.dir.x * this.dist + w.x, lookFrom.y - this.dir.y * this.dist + this.lift, lookFrom.z - this.dir.z * this.dist + w.z);
      // Hold a view along the rail until his head rises clear. A boom swinging
      // straight out over the deck can hide the whole pull-up behind the hull.
      if (boat && swimming && climb < 0.85) {
        const local = toCar(boat, this.desired, this.aheadFrom);
        const hold = smoothstep(0, 0.28, climb) * (1 - smoothstep(0.26, 0.85, climb));
        const across = side * Math.sin(this.yaw - boat.heading);
        const edge = Math.min(boat.halfW - 0.08, side * toCar(boat, this.target, this.aheadDir).x - 0.61);
        const slide = Math.max(0, edge - side * local.x) * hold;
        local.x += side * slide;
        local.z += 0.84 * slide * Math.cos(this.yaw - boat.heading) * Math.max(0, across);
        fromCar(boat, local, this.desired);
      }
      // (A swimmer on the full setting's lens: see SWIM_BOOM.)
      const speed = swimming || lying ? 0 : Math.hypot(p.vel.x, p.vel.z);
      fovTarget = footFov(this.baseFov, aim, this.zoomLevel === 1, speed) * (1 - wet) + footFov(this.baseFov, aim, true, speed) * wet;
    }

    // Shake, speed rumble and impact kick, before the collision checks below so that none of them
    // pushes the camera into a wall. None while paused (dt = 0): nothing could decay behind the menu.
    this.offset.set(0, 0, 0);
    if (dt > 0) {
      this.noiseT += dt;
      this.stepKick(dt);
      this.offset.copy(this.kickPos);
      if (this.shakeAmt > 0.001) {
        const s = this.shakeAmt * 0.12;
        this.offset.x += this.noise(0) * s;
        this.offset.y += this.noise(1) * s;
        this.offset.z += this.noise(2) * s;
        this.shakeAmt *= Math.exp(-5 * dt);
      }
      if (this.rumbleAmt > 0) {
        const r = this.rumbleAmt;
        this.offset.x += this.noise(3) * r * 0.5;
        this.offset.y += this.noise(4) * r;
        this.offset.z += this.noise(5) * r * 0.5;
      }
      this.desired.add(this.offset);
    }

    // Fit the boom under the roof before casting it. Lowering an already clear lens
    // could put it straight through the carport wall it had passed above.
    const onFoot = !v && !(me.down && me.deathKind === 'wasted');
    const freeLook = onFoot && !lookOver && !aiming && p.state === 'normal' && weaponKindOf(p.inventory.current) === 'melee';
    let roofDip = 0;
    if (freeLook && !this.indoor && this.desired.y > this.target.y) {
      const top = this.overhangs?.ceiling(this.target, this.desired, 0.36, 0.1) ?? Infinity;
      roofDip = Math.max(0, this.desired.y - top);
      this.desired.y -= roofDip;
    }

    // Keep the camera out of buildings, and on foot out of cars and in front of tree trunks (see SIDE_CLEAR, BOOM_IN). A
    // trunk (thin, and swept across by every turn of the camera) pulls the boom in over a few frames and lets it back
    // out slowly, so the camera glides instead of popping.
    const d = this.desired.clone().sub(lookFrom);
    const len = d.length();
    if (onFoot) {
      // How long the view has held still, for the trunk hysteresis (HUG_HOLD), and how fast it turns (GLIDE_LEAD; a cut,
      // such as the one leaving a car, is no turn).
      const turn = wrapAngle(this.yaw - this.lastYaw);
      const turned = Math.abs(turn) > 1e-5 || Math.abs(this.pitch - this.lastPitch) > 1e-5;
      this.stillFor = turned ? 0 : this.stillFor + dt;
      if (dt > 0) this.yawRate = Math.abs(turn) > 0.5 ? 0 : damp(this.yawRate, turn / dt, 20, dt);
      this.lastYaw = this.yaw;
      this.lastPitch = this.pitch;
    }
    let reach = len;
    const fresh = this.freshBoom;
    if (len > 0.01) {
      d.divideScalar(len);
      if (onFoot) {
        this.onLand = !lookOver;
        reach = this.footReach(sim, lookFrom, d, len, me.character, dt, fresh);
        this.huggingNow.clear();
        const stop = trunkStop(sim, lookFrom, d, len, this.hugging, this.stillFor < HUG_HOLD, this.heldBy, this.huggingNow);
        const cur = Math.min(this.trunkReach, len);
        if (stop.t < cur) {
          // In from the boom's current length; but a trunk that hugged his back last frame has the camera
          // behind it, and gliding in front of it would drag the camera through it: that is a cut, as is
          // the first frame after a reset, which has no earlier boom to glide from.
          this.trunkReach = this.hugging.has(stop.id) || this.freshBoom ? stop.t : damp(cur, stop.t, 12, dt);
          this.heldBy = stop.id;
        } else if (this.huggingNow.has(this.heldBy)) {
          // The trunk the camera stood in front of now hugs his back (he backed up to it): easing out
          // would drag the camera back through it, so it cuts out behind it.
          this.trunkReach = stop.t;
          this.heldBy = -1;
        } else {
          // Out again at 6 m/s, after which no trunk holds it back.
          this.trunkReach = Math.min(stop.t, this.trunkReach + 6 * dt);
          if (this.trunkReach >= len) this.heldBy = -1;
        }
        [this.hugging, this.huggingNow] = [this.huggingNow, this.hugging];
        this.freshBoom = false;
        reach = Math.min(reach, this.trunkReach);
      } else if (v) {
        reach = this.chaseStop(sim, v, lookFrom, d, len, dt);
      } else {
        reach = Math.min(this.deathReach(sim, lookFrom, d, len), this.deathBoom + DEATH_OUT * dt);
        if (this.deathBoom < len) this.deathBoom = reach;
      }
      if (reach < len) this.desired.copy(lookFrom).addScaledVector(d, reach);
      // Drawn in, the chase camera looks down on the car, or its roof would fill the frame.
      if (v && reach < len) {
        const rise = CHASE_RISE * (1 - reach / len);
        const top = this.overhangs?.ceiling(lookFrom, this.desired, CEILING_SIDE, CEILING_GAP) ?? Infinity;
        this.desired.y += Math.max(0, Math.min(this.headroom(sim.world, this.desired, rise), top - this.desired.y));
        this.dir.copy(this.chaseLook).sub(this.desired).normalize();
      }
    }
    this.boom = len > 0.01 ? Math.min(1, reach / len) : 1;
    this.footLift -= roofDip * this.boom;
    if (!onFoot) {
      this.swayFresh = true;
      this.swayNow.set(0, 0, 0);
      this.reachNow = Infinity;
      this.trunkReach = Infinity;
      this.hugging.clear();
      this.heldBy = -1;
    }
    let originalAngle: number | undefined;
    if (onFoot && len > 0.01) {
      if (lookOver) originalAngle = this.liftSight(sim, lookFrom, d, len, dt);
      else if (this.crossingBoat) this.clearBody(sim, this.crossingBoat, lookFrom);
    } else if (v) {
      this.clearBody(sim, v);
    }
    // Out of the water (or aiming) the camera does not glide: the next time it does, it starts where the rule puts it.
    if (originalAngle === undefined) this.glideOn = false;
    // Stay above the ground and above the sea as drawn, whose surface is invisible from below (see FLOOR_LEAD), unless
    // the camera jumped anyway.
    const floorOf = (x: number, z: number) => Math.max(floorAt(sim.world, x, z, this.target.y), WATER_Y + seaHeightAt(this.sea, x, z) + 0.35);
    const ground = floorOf(this.desired.x, this.desired.z);
    const mx = this.desired.x - cam.position.x;
    const mz = this.desired.z - cam.position.z;
    const moved = Math.hypot(mx, mz);
    let floor = ground;
    // (On foot on land the floor is only the ground, with no look-ahead: footStop keeps the boom's end above it, save
    // where the line dips through raised ground and comes out again, where the camera rides on top. Rising ahead of a camera that would not pass over it, it lifted the camera 0.9 m off its boom in a frame
    // beside a ramp's back face, and sinking slowly behind him as he dropped off a ramp's lip it held the camera 2 m
    // over its boom until the boom cut in.)
    if (moved <= 3 && dt > 0 && Number.isFinite(this.floorY) && !(onFoot && !lookOver)) {
      let ahead = onFoot && this.grotto ? ground : floorOf(this.desired.x + mx * (FLOOR_LEAD / dt), this.desired.z + mz * (FLOOR_LEAD / dt));
      // The swim boom will pull in before reaching a high cliff.
      if (onFoot && !this.crossingBoat) ahead = Math.min(ahead, this.head.y + SIGHT_RISE);
      // A boom stopped against a bridge abutment won't reach the road above it.
      // Looking ahead through that wall lifted the camera clean through the slab.
      if (ahead > ground && moved > 1e-4 && (this.crossingBoat || v?.spec.class === 'boat' || this.leftCar?.spec.class === 'boat')
        && sim.world.grid.raycast(this.desired.x, this.desired.y, this.desired.z, mx / moved, 0, mz / moved, moved * FLOOR_LEAD / dt, hit, blocksCamera)) ahead = ground;
      spring(this.floorY, this.floorVel, Math.max(ground, ahead), FLOOR_EASE, dt, this.eased);
      floor = Math.max(ground, this.eased.x);
      this.floorVel = this.eased.x < ground ? 0 : this.eased.v;
    } else {
      this.floorVel = 0;
      // (Off a ramp's lip the ground under a camera that rode its top is gone in one step: 0.7 m down in a frame at 30 Hz.)
      if (onFoot && moved <= 3 && dt > 0 && Number.isFinite(this.floorY)) {
        // Follow a fast fall. Holding at the kerb rate left the camera
        // suspended 30 metres above a diver at the bottom of Opal Falls.
        floor = Math.max(ground, this.floorY - Math.max(FLOOR_FALL, -p.vel.y) * dt);
      }
    }
    if (this.desired.y < floor) this.desired.y = floor;
    this.floorY = floor;
    if (originalAngle !== undefined) this.tiltSight(originalAngle, p.pos.y + 1.5 + this.seaLift, dt);
    let perched = 0;
    if (onFoot && !lookOver) perched = this.perchOverShortBoom(sim, reach, freeLook, fresh, dt);
    // Only the death camera captured a departure point. Entering the water
    // from a short boom must never blend towards that stale (or zero) point.
    else if (!onFoot && !v && this.perch > 0) perched = this.leavePerch(dt);
    else this.perch = this.perchVel = 0;
    // On a fast descent the rock face can take most of the boom before
    // the perch has tilted down. Follow the chest until the water catches up.
    if (freeLook && !p.onGround && p.vel.y < -FLOOR_FALL) {
      const depth = (p.pos.x - this.desired.x) * Math.sin(this.yaw) + (p.pos.z - this.desired.z) * Math.cos(this.yaw);
      const chest = Math.atan2(p.pos.y + 1.24 * p.appearance.height - this.desired.y, depth);
      const view = this.pitch + this.footTilt;
      const limit = chest + 0.24 * THREE.MathUtils.degToRad(cam.fov);
      if (view > limit) this.tiltFoot(view + (limit - view) * smoothstep(FLOOR_FALL, 17, -p.vel.y));
    }
    // Out of a vehicle: from the chase camera round it to the boom (see ENTRY_TIME).
    if (!v && this.leftCar) {
      const boat = this.leftCar.spec.class === 'boat';
      if (this.leftCar.removed || this.entryT >= (boat ? BOAT_EXIT_TIME : ENTRY_TIME) || !this.footView) this.leftCar = null;
      else {
        this.chaseLook.copy(this.desired).addScaledVector(this.dir, boat ? 2 : Math.max(1, this.desired.distanceTo(this.target)));
        if (boat) {
          // Directly over the hull. Orbiting its centre can switch sides mid-arc
          // as the swimmer falls and his boom shortens against the gunwale.
          this.crossingBoat = this.leftCar;
          this.entryT += dt;
          const t = smoothstep(0, BOAT_EXIT_TIME, this.entryT);
          this.desired.lerp(fromCar(this.leftCar, this.entryPos, this.scratch), 1 - t);
          this.chaseLook.lerp(fromCar(this.leftCar, this.entryLook, this.scratch), 1 - t);
        } else this.handOver(this.leftCar, dt);
        // Its way round the car is checked as the boom is: no wall or car between his head and the lens, nor in its near
        // plane (going round from a chase camera beside an alley's wall, it passed through the wall).
        const d = this.leadDir.copy(this.desired).sub(this.target);
        const len = d.length();
        if (len > 0.01) {
          d.divideScalar(len);
          const view = this.leadFrom.copy(this.chaseLook).sub(this.desired).normalize();
          const r = this.footStop(sim, this.target, d, len, view);
          if (r < len) this.desired.copy(this.target).addScaledVector(d, r);
        }
        if (boat) {
          const before = this.desired.y;
          this.clearBody(sim, this.leftCar);
          // Share a last correction over the rail between raising the view and tipping it down.
          this.chaseLook.y += 0.5 * (this.desired.y - before);
          this.desired.y = Math.max(this.desired.y, floorOf(this.desired.x, this.desired.z));
        }
        this.dir.copy(this.chaseLook).sub(this.desired).normalize();
      }
    }

    // Keep both faces in the frame as the shoulder moves out. The player's
    // input yaw doesn't change, and a reticle always uses its true heading.
    if (freeLook && this.atCounter > 0.001) this.dir.applyAxisAngle(THREE.Object3D.DEFAULT_UP, 0.26 * this.atCounter);
    cam.position.copy(this.desired);
    this.fov = damp(this.fov, fovTarget, 6, dt);
    const targetFov = this.fov + PERCH_FOV * perched;
    const lens = Math.abs(cam.fov - targetFov) > 0.01 ? targetFov : cam.fov;
    // The boom's end can be clear on the far side of a door while its spring carries the lens
    // past the jamb. Fit the near plane at this frame's actual position, keeping the view steady.
    // A cliff can clip a strip out of the near plane when looking almost
    // straight down a shortened swim boom. Use the same clearance as a wall.
    const tight = onFoot && this.grotto ? 1 : lookOver ? 1 - smoothstep(0.25, 0.6, this.boom) : perched;
    let near = NEAR + (PERCH_NEAR_PLANE - NEAR) * tight;
    if (onFoot && (reach < len - 1e-3 || this.indoor || roofDip > 0)) {
      const limit = this.nearLimit(sim, this.desired, ZERO, 0, this.dir, near, lens);
      if (limit < near) near = Math.max(WALL_SKIN, limit * 0.98);
    }
    if (cam.fov !== lens || cam.near !== near) {
      cam.fov = lens;
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    // The chase camera's lean (see CHASE_ROLL): its up vector tips towards the view's right, (-dir.z, 0, dir.x).
    if (!v) {
      this.roll = damp(this.roll, 0, 8, dt);
      this.chaseCar = null;
      this.rearView = false;
      this.chaseAccel = 0;
      this.chaseUsed = 0;
      this.chaseLag = 0;
      this.vehYawVel = 0;
      this.chaseReach = Infinity;
      this.chaseReachVel = 0;
      this.dip = this.dipVel = 0;
    }
    const flat = Math.hypot(this.dir.x, this.dir.z);
    // A blow from the side tips the view with the knock.
    const tip = this.roll + (v && !this.reducedMotion && flat > 1e-3 ? (KICK_TIP * (this.kickPos.z * this.dir.x - this.kickPos.x * this.dir.z)) / flat : 0);
    if (Math.abs(tip) > 1e-4 && flat > 1e-3) cam.up.set((-this.dir.z / flat) * Math.sin(tip), Math.cos(tip), (this.dir.x / flat) * Math.sin(tip));
    else cam.up.set(0, 1, 0);
    cam.lookAt(cam.position.x + this.dir.x, cam.position.y + this.dir.y, cam.position.z + this.dir.z);
    this.subject.copy(this.footView ? this.head : this.target);
  }

  /**
   * Takes the camera from a boom left `reach` m long to the perch over him (see PERCH_RISE), and returns how far over it
   * is (0..1).
   */
  private perchOverShortBoom(sim: ViewState, reach: number, freeLook: boolean, fresh: boolean, dt: number): number {
    const p = this.me(sim).character;
    const head = this.target;
    const tight = reach < PERCH_FAR || this.perch > 1e-4;
    const room = this.indoor;
    const canopy = !room && freeLook && tight && (this.overhangs?.ceiling(head, this.desired, 0.36, 0.1) ?? Infinity) < head.y + PERCH_RISE;
    let want = 0;
    if (freeLook) {
      // Start the lift just ahead of a pan or a backwards step. At a wall the boom speed
      // falls to zero even as he keeps stepping back, so take his speed into account too.
      const approach = Math.max(-this.reachVel, -p.vel.x * this.dir.x - p.vel.z * this.dir.z);
      const lead = clamp(0.08 * approach, 0, 0.35);
      // Ease all the way to the eye or the shoulder. A partial move can hold a hollow head on screen.
      if (canopy) want = reach - lead < EYE_REACH + this.sheltered * this.perch * 0.1 ? 1 : 0;
      else if (room) want = 1 - smoothstep(PERCH_NEAR_ROOM, PERCH_FAR_ROOM, reach - lead);
      else want = 1 - smoothstep(PERCH_NEAR, PERCH_FAR, reach);
    }
    const entering = fresh || this.perch < 0.02;
    if (fresh) {
      this.perch = want;
      this.perchVel = 0;
    } else if (dt > 0) {
      const ease = (room || canopy) && want > this.perch ? PERCH_EASE_ROOM : PERCH_EASE;
      spring(this.perch, this.perchVel, want, ease, dt, this.eased);
      this.perch = this.eased.x;
      this.perchVel = this.eased.v;
    }
    const k = this.perch * (1 - smoothstep(PERCH_LET_GO, PERCH_GONE, this.pitch));
    if (!(k > 1e-4)) return 0;
    // The perch: over his head, a little behind it (less where something is nearer behind him than that), and no higher
    // than an awning or a ceiling lets it.
    const bx = -Math.sin(this.yaw);
    const bz = -Math.cos(this.yaw);
    let back = room ? PERCH_BACK_ROOM : PERCH_BACK;
    if (sim.world.grid.raycast(head.x, head.y, head.z, bx, 0, bz, back + 0.1, hit, blocksCamera)) back = Math.max(0, hit.t - 0.1);
    const at = this.leadFrom.set(head.x + bx * back, head.y, head.z + bz * back);
    // In a room we can usually leave a little more camera behind him. The taller
    // perch is only needed with his back flat to the wall.
    const spare = room ? smoothstep(PERCH_BACK, PERCH_BACK_ROOM, back) : 0;
    const rise = PERCH_RISE - 0.28 * spare;
    const clear = this.headroom(sim.world, at, rise);
    // A low awning or lintel cuts through the perch. Ease into the player's eye and
    // fade the whole figure before the per-pixel lens fade would cut his head open.
    const under = canopy || clear < rise - 0.14 ? 1 : 0;
    this.sheltered = entering ? under : damp(this.sheltered, under, under ? 14 : 5, dt);
    at.y += clear;
    at.lerp(head, this.sheltered);
    const lift = (at.y - this.desired.y) * k;
    this.perchShift.x = (at.x - this.desired.x) * k;
    this.perchShift.z = (at.z - this.desired.z) * k;
    this.desired.x += this.perchShift.x;
    this.desired.z += this.perchShift.z;
    this.desired.y += lift;
    this.footLift += lift;
    const down = k * (1 - this.sheltered) * (1 - smoothstep(PERCH_LOOK, PERCH_LOOK_GONE, this.pitch));
    const steep = room ? 0.72 - 0.27 * spare : PERCH_PITCH;
    const view = this.pitch + Math.min(0, -steep - this.pitch) * down;
    this.tiltFoot(view);
    if (this.sheltered > 0.1) {
      const depth = this.leadFrom.copy(head).sub(this.desired).dot(this.dir);
      this.playerFade = smoothstep(0.75, EYE_REACH, depth);
    }
    return k;
  }

  /**
   * He died on the perch: the death camera, against the wall he had his back to, stands a metre under it, looks 30
   * degrees flatter and has a 22 degrees narrower lens, so it glides there rather than cutting.
   */
  private leavePerch(dt: number): number {
    spring(this.perch, this.perchVel, 0, PERCH_EASE, dt, this.eased);
    this.perch = this.eased.x > 1e-4 ? this.eased.x : 0;
    this.perchVel = this.perch > 0 ? this.eased.v : 0;
    this.desired.lerp(this.perchHeld, this.perch);
    this.dir.lerp(this.perchHeldDir, this.perch).normalize();
    return this.perch;
  }

  /** A scene with one of the story's contacts, shot by shot (sceneCamera.ts): the player's own view waits for its end. */
  private sceneShot(scene: Pick<Scene, 'contact'> | null, v: SceneView): void {
    this.level();
    const cam = this.camera;
    this.filming = true;
    this.filmed = scene?.contact ?? null;
    cam.position.copy(v.eye);
    cam.lookAt(v.at);
    this.dir.copy(v.at).sub(v.eye).normalize();
    this.target.copy(v.at);
    this.subject.set(v.at.x, v.at.y, v.at.z);
    // (A lens between two angles is no shot: it is there with the cut.)
    this.fov = v.fov;
    if (Math.abs(cam.fov - v.fov) > 0.01) {
      cam.fov = v.fov;
      cam.updateProjectionMatrix();
    }
  }

  /**
   * AzurLink's rail camera: beside the leading car and just over its roof, on the downtown side, looking ahead along
   * the beam. The train is where the timetable puts it at sim time, so the view glides with it.
   */
  private railView(sim: ViewState, dt: number): void {
    this.level();
    const m = sim.world.layout.monorail;
    const s = trainAt(m, sim.time);
    const at = s.s + s.dir * (CAR_LENGTH + CAR_GAP);
    const [lead, back, ahead] = [railAt(m, at), railAt(m, at - s.dir * RAIL_BACK), railAt(m, at + s.dir * RAIL_AHEAD)];
    const cam = this.camera;
    this.railing = true;
    this.desired.set(back.x + RAIL_SIDE * Math.cos(back.heading), m.beamY + RAIL_UP, back.z - RAIL_SIDE * Math.sin(back.heading));
    this.target.set(ahead.x, m.beamY + 1.6, ahead.z);
    this.dir.copy(this.target).sub(this.desired).normalize();
    this.yaw = Math.atan2(this.dir.x, this.dir.z);
    this.pitch = Math.asin(clamp(this.dir.y, -1, 1));
    cam.position.copy(this.desired);
    this.fov = damp(this.fov, this.baseFov, 6, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(this.target);
    this.subject.set(lead.x, m.beamY + 1.6, lead.z);
  }

  private driveView(sim: ViewState, car: Vehicle, mount: DriverMount, dt: number): void {
    if (this.rideIn !== car || this.filming) {
      this.reset(sim);
      this.rideIn = car;
    }
    if (car.speed > LOOK_HOLD_SPEED && this.lookIdle > LOOK_HOLD) {
      this.orbitYaw = damp(this.orbitYaw, 0, 4.7, dt);
      this.orbitPitch = damp(this.orbitPitch, 0, 4.7, dt);
    }
    this.driver.apply(this.camera, mount, car, dt, this.baseFov, this.reducedMotion || !this.shakeEnabled, this.orbitYaw, this.orbitPitch);
    this.fov = this.camera.fov;
    this.camera.getWorldDirection(this.dir);
    this.yaw = Math.atan2(this.dir.x, this.dir.z);
    this.pitch = Math.asin(clamp(this.dir.y, -1, 1));
    this.subject.copy(this.camera.position);
    this.target.copy(this.subject).add(this.dir);
  }

  /**
   * A streetcar's passenger sees the street from his seat: the camera is his head, turns with the car and by itself never
   * back to where it looked first, and keeps its place, so it goes through no pane, pole or seat however he turns it.
   */
  private seatView(sim: ViewState, v: Vehicle, eye: NonNullable<ReturnType<typeof passengerEye>>, dt: number): void {
    if (this.rideIn !== v || this.filming) {
      this.reset(sim);
      this.rideIn = v;
    }
    this.level();
    const cam = this.camera;
    const at = this.eyeTurn.set(-v.pitch, v.heading, v.roll, 'YXZ');
    this.desired.set(eye.x, eye.y, eye.z).applyEuler(at).add(this.scratch.set(v.pos.x, v.pos.y, v.pos.z));
    this.yaw = wrapAngle(v.heading + eye.yaw + this.orbitYaw + (this.lookBack ? Math.PI : 0));
    this.pitch = SEAT_PITCH + this.orbitPitch;
    const cy = Math.cos(this.pitch);
    this.dir.set(Math.sin(this.yaw) * cy, Math.sin(this.pitch), Math.cos(this.yaw) * cy);
    cam.position.copy(this.desired);
    this.target.copy(this.desired).add(this.dir);
    cam.lookAt(this.target);
    // (Nothing in the street is in the way of what he sees: its poles stay.)
    this.subject.copy(this.desired);
    this.fov = damp(this.fov, this.baseFov, 6, dt);
    cam.fov = this.fov;
    cam.near = SEAT_NEAR;
    cam.updateProjectionMatrix();
  }

  /**
   * The scope's view from the shooter's eye (just ahead of it, clear of his head): narrowed `zoom` times from the base
   * field of view, swaying by up to about `sway` rad. The field of view snaps in on raising the scope and between zoom
   * levels eases quickly.
   */
  private scopeView(dt: number, p: Character, zoom: number, sway: number, was: boolean): void {
    this.level();
    const cam = this.camera;
    this.scoped = true;
    this.noiseT += dt;
    const t = this.noiseT;
    this.swayYaw = sway * (Math.sin(t * 1.3) + 0.5 * Math.sin(t * 2.9 + 1.1));
    this.swayPitch = sway * 0.8 * (Math.sin(t * 1.7 + 0.4) + 0.5 * Math.sin(t * 3.4 + 2));
    const yaw = this.yaw + this.swayYaw;
    const pitch = this.pitch + this.swayPitch;
    const cp = Math.cos(pitch);
    this.dir.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
    this.eye.set(p.pos.x + Math.sin(this.yaw) * 0.15, p.pos.y + 1.62 * p.appearance.height - crouchDrop(p), p.pos.z + Math.cos(this.yaw) * 0.15);
    this.target.set(p.pos.x, p.pos.y + 1.58 * p.appearance.height - crouchDrop(p) * 0.85, p.pos.z);
    this.head.copy(this.target);
    this.desired.copy(this.eye);
    cam.position.copy(this.eye);
    const want = this.baseFov / Math.max(1, zoom);
    this.fov = was ? damp(this.fov, want, 18, dt) : want;
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(cam.position.x + this.dir.x, cam.position.y + this.dir.y, cam.position.z + this.dir.z);
    this.subject.copy(this.eye);
    // Back out of the scope the boom starts afresh (no glide from the eye), and without weight, and no hand-over from a
    // vehicle left a moment before resumes.
    this.freshBoom = true;
    this.leftCar = null;
    this.swayFresh = true;
    this.swayNow.set(0, 0, 0);
    this.dist = FOOT_BOOM_AIM;
    this.lift = FOOT_LIFT_AIM;
  }

  /**
   * The point the camera keeps in sight (the player's head centre on foot, the car's look point when driving, the body
   * when wasted), as of the last update(); null on the title flyover. Poles and trunks between it and the lens dissolve
   * (PropsView.setOccluderView). Poles are not solid for the boom: the dissolve is what keeps them out of the way.
   */
  occlusionSubject(): V3 | null {
    return this.mode === 'title' || !this.initialized ? null : this.subject;
  }

  /**
   * Steps the on-foot camera's weight (see FOOT_SWAY_OMEGA) over `dt` s for his velocity `vel`, easing it out while it is
   * `off` (aiming, swimming, down). A change of his pace is a change of the camera's own pace against his, which the
   * spring then takes out; a jump in his speed (the first frame on foot) is not. His pace is taken in the view's frame:
   * walking on as the view turns he turns with it, and that is not his change of pace but the player's look (taken in
   * the world, a pan at a sprint swung the camera wide by its whole 0.32 m).
   */
  private stepSway(dt: number, vel: V3, off: boolean): void {
    const s = this.sway;
    const v = this.swayVel;
    // The velocity the weight has taken in (see SWAY_ACCEL): his own, unless it changed faster than that.
    const fed = this.scratch.set(vel.x, 0, vel.z);
    if (this.swayFresh) {
      s.set(0, 0, 0);
      v.set(0, 0, 0);
      this.swayOn = off ? 0 : 1;
      this.swayFresh = false;
      this.turnOwed = 0;
    } else if (dt > 0) {
      // Last frame's velocity turned with the view since, as far as his own velocity turned that way, then or later: on
      // the ground it follows the view, in the air it does not until he lands (turned by the view's whole turn, a
      // quarter-turn flick in a sprint's jump swung the camera 0.18 m sideways in the air and 0.22 m on landing).
      const turn = wrapAngle(this.yaw - this.lastVelYaw);
      const was = Math.hypot(this.lastVel.x, this.lastVel.z);
      const now = Math.hypot(vel.x, vel.z);
      const own = was > 0.5 && now > 0.5 ? wrapAngle(Math.atan2(vel.x, vel.z) - Math.atan2(this.lastVel.x, this.lastVel.z)) : turn;
      if (own === turn) this.turnOwed = 0;
      let a = own * turn > 0 ? Math.sign(turn) * Math.min(Math.abs(turn), Math.abs(own)) : 0;
      this.turnOwed = clamp(this.turnOwed + turn - a, -Math.PI, Math.PI);
      const rest = own - a;
      if (rest * this.turnOwed > 0) {
        const caught = Math.sign(rest) * Math.min(Math.abs(rest), Math.abs(this.turnOwed));
        a += caught;
        this.turnOwed -= caught;
      }
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const lx = this.lastVel.x * ca + this.lastVel.z * sa;
      const lz = -this.lastVel.x * sa + this.lastVel.z * ca;
      // No faster a change than his legs make (SWAY_ACCEL): the rest is taken in over the next frames.
      let gx = vel.x - lx;
      let gz = vel.z - lz;
      const gain = Math.hypot(gx, gz);
      const most = SWAY_ACCEL * dt;
      if (gain > most) {
        gx *= most / gain;
        gz *= most / gain;
      }
      v.x -= gx;
      v.z -= gz;
      fed.set(lx + gx, 0, lz + gz);
      // Sub-steps, as for the kick spring: at 10 fps one step of the spring would overshoot.
      const n = Math.ceil(dt * 240);
      const h = dt / n;
      const w = FOOT_SWAY_OMEGA;
      for (let i = 0; i < n; i++) {
        v.x += (-w * w * s.x - 2 * w * v.x) * h;
        v.z += (-w * w * s.z - 2 * w * v.z) * h;
        s.x += v.x * h;
        s.z += v.z * h;
      }
      const len = Math.hypot(s.x, s.z);
      if (len > FOOT_SWAY_MAX) {
        s.multiplyScalar(FOOT_SWAY_MAX / len);
        // Held at the limit: no further out.
        const out = (v.x * s.x + v.z * s.z) / (FOOT_SWAY_MAX * FOOT_SWAY_MAX);
        if (out > 0) v.addScaledVector(s, -out);
      }
      this.swayOn = damp(this.swayOn, off ? 0 : 1, 12, dt);
    }
    this.lastVel.copy(fed);
    this.lastVelYaw = this.yaw;
    this.swayNow.copy(s).multiplyScalar(this.swayOn);
  }

  /**
   * The longest boom, up to `reach` m from `from` along the unit vector `d` (and `off` beside it), whose camera point,
   * kept above its floor, needs at most `rise` m more height to see the player's head (this.head) over raised ground
   * (see sightFloor); 0 when not even the boom's root does. With no rise, the floor may not lift the camera above his
   * head either (onto a ramp's lip or a deck he stands below): it would look out over him.
   */
  private sightReach(world: StaticWorld, from: V3, d: V3, reach: number, rise: number, off: V3): number {
    const h = this.head;
    const q = this.scratch;
    const fits = (len: number): boolean => {
      q.set(from.x + d.x * len + off.x, from.y + d.y * len + off.y, from.z + d.z * len + off.z);
      const floor = floorAt(world, q.x, q.z, h.y);
      if (floor > h.y + rise && (rise === 0 || floor > q.y)) return false;
      // A boom passing over a corner can end over water on the other side. Allow it the
      // same rise over a quay there, or its reach collapses right where it clears the lip.
      const base = rise > 0 ? Math.max(q.y, floor, CURB_H + 0.35) : Math.max(q.y, floor);
      return sightFloor(world, h.x, h.y, h.z, q.x, base, q.z) - base <= rise;
    };
    if (fits(reach)) return reach;
    let lo = 0;
    let hi = reach;
    for (let k = 0; k < 12; k++) {
      const m = (lo + hi) / 2;
      if (fits(m)) lo = m;
      else hi = m;
    }
    return lo;
  }

  /**
   * Keeps the player in the water in view over raised ground (see SIGHT_RISE): the camera (this.desired, at this.boom of
   * the boom from `lookFrom` along the unit vector `d`, `len` long in full, plus the shake and kick it carries) rises as far as the
   * line down to his head needs, on a shorter boom where the one it has would need more than SIGHT_RISE, gliding there
   * (GLIDE_RATE) over the `dt` s of this frame, and the view tilts down with it, keeping him where he was in the frame.
   */
  private liftSight(sim: ViewState, lookFrom: THREE.Vector3, d: THREE.Vector3, len: number, dt: number): number {
    // A quay can be looked over. Here the same scan can see the mountaintop through
    // a rib and lift the camera 58 m in a frame. Rise just over his head at a tight turn.
    if (this.grotto) {
      const close = 1 - smoothstep(0.4, 2.4, this.boom * len);
      this.glideReach = Infinity;
      this.glideUp = Math.max(0, WATER_Y + 0.5 + 0.68 * close - this.desired.y);
      this.desired.y += this.glideUp;
      this.footLift += this.glideUp;
      return Math.min(0, this.pitch);
    }
    const world = sim.world;
    const h = this.head;
    const p = this.desired;
    const gliding = this.glideOn;
    const y0 = Math.max(p.y, floorAt(world, p.x, p.z, h.y));
    const h0 = Math.hypot(p.x - h.x, p.z - h.z);
    // The shake and kick stay with the camera as the boom shortens.
    const reach = this.boom * len;
    const off = this.boomOff.copy(p).sub(this.scratch.copy(lookFrom).addScaledVector(d, reach));
    const now = this.sightTarget(world, lookFrom, d, reach, off, this.wantNow);
    let wantReach = now.reach;
    let wantY = now.y;
    // Start climbing while a moored hull still shortens the boom, unless the camera is right
    // beside his head. In a fast pan the far probe can already be past the corner of a pier.
    const lead = clamp(this.yawRate * GLIDE_LEAD, -GLIDE_LEAD_MAX, GLIDE_LEAD_MAX);
    const probes = reach < PERCH_FAR || Math.abs(lead) < 0.01 ? 0 : Math.abs(lead) > BOOM_LEAD_MAX ? 2 : 1;
    for (let i = 0; i < probes; i++) {
      const yaw = this.yaw + (i === 0 ? lead : lead / 3);
      const cp = Math.cos(this.pitch);
      const rx = -Math.cos(yaw);
      const rz = Math.sin(yaw);
      const t = this.target;
      const s = this.shoulder * this.pivotK;
      const from = this.aheadFrom.set(t.x + rx * s, t.y, t.z + rz * s);
      const dir = this.aheadDir.set(t.x - Math.sin(yaw) * cp * this.dist + rx * s, t.y - Math.sin(this.pitch) * this.dist + this.lift, t.z - Math.cos(yaw) * cp * this.dist + rz * s).sub(from);
      const ahead = dir.length();
      if (ahead > 0.01) {
        // (Only where the rule moves it: the free boom there ends higher than one a wall holds in here.)
        const there = this.sightTarget(world, from, dir.divideScalar(ahead), ahead, ZERO, this.wantAhead);
        if (there.moved) {
          wantReach = Math.min(wantReach, (there.reach / ahead) * len);
          wantY = Math.max(wantY, there.y);
        }
      }
    }
    // Ease from the actual reach. Subtracting last frame's pull-in from a boom that a crane
    // or a zoom change has already shortened pulls the camera in twice. At full reach it
    // follows the boom's own easing, including V in open water.
    const ease = 1 - Math.exp(-GLIDE_EASE * dt);
    const most = GLIDE_RATE * Math.max(1, reach / SWIM_BOOM) * dt;
    const step = (from: number, to: number) => (dt <= 0 ? from : Math.abs(to - from) < 1e-4 ? to : from + clamp((to - from) * ease, -most, most));
    const at = gliding ? Math.min(now.reach, step(Math.min(this.glideReach, reach), wantReach)) : now.reach;
    this.glideReach = at === reach ? Infinity : at;
    p.copy(lookFrom).addScaledVector(d, at).add(off);
    this.boom = at / len;
    // If the hull is at our back, rise to see over the rail while still swimming.
    // Waiting until F lifted the lens 1.5 m in one frame right beside his head.
    let rail = 0;
    for (const v of sim.vehicles) {
      if (v.removed || v.spec.class !== 'boat') continue;
      const radius = v.halfL + v.halfW + BODY_CLEAR + BOAT_BAND;
      if (Math.abs(p.x - v.pos.x) <= radius && Math.abs(p.z - v.pos.z) <= radius) rail = Math.max(rail, this.bodyLift(v));
    }
    const rise = Math.max(rail, wantY - p.y);
    // Looking up, the free boom ends underwater. Start a climb at the waterline and
    // come down at half speed while the boom swings back out and down underneath it.
    const low = Math.min(rise, WATER_Y + 0.35 - p.y);
    this.glideUp = gliding ? Math.max(this.glideUp - most * 0.5, step(Math.max(this.glideUp, low), rise)) : Math.max(rail, now.y - p.y);
    // Never lower than the line down to his head needs from there.
    const need = sightFloor(world, h.x, h.y, h.z, p.x, Math.max(p.y + this.glideUp, floorAt(world, p.x, p.z, h.y)), p.z);
    const lift = Math.max(this.glideUp, need - p.y, this.crossingBoat ? rail : 0);
    this.glideUp = lift > 0 ? this.headroom(world, p, lift) : 0;
    this.footLift += this.glideUp;
    p.y += this.glideUp;
    // Keep the usual framing, easing towards the centre at a gunwale or
    // when the original boom would have ended high on a rock face.
    const usual = Math.atan2(h.y - y0, h0);
    const centre = Math.max(smoothstep(0, 0.5, rail), smoothstep(1.6, SIGHT_RISE, y0 - h.y));
    return usual + (this.pitch - usual) * centre;
  }

  // Tilt from the final lens height. The floor spring can still be several
  // metres up as the swimmer drops under the surface after a cliff dive.
  private tiltSight(originalAngle: number, swimmerY: number, dt: number): void {
    const p = this.desired, h = this.head, gliding = this.glideOn;
    // Only depth along the view counts on a boom shorter than the shoulder offset.
    const depth = (h.x - p.x) * Math.sin(this.yaw) + (h.z - p.z) * Math.cos(this.yaw);
    const below = Math.atan2((this.crossingBoat ? h.y : Math.min(h.y, swimmerY)) - p.y, depth);
    let tilt = this.crossingBoat ? Math.atan2(this.target.y - p.y, depth) - this.pitch : below - originalAngle;
    // Hand the pitch back as he walks up the shallows, before the first dry frame.
    if (this.grotto) tilt *= smoothstep(0, SWIM_DEPTH, WATER_Y + 1.5 - swimmerY);
    const last = this.glideTilt;
    this.glideTilt = gliding ? clamp(damp(last, tilt, this.crossingBoat ? 24 : TILT_EASE, dt), tilt - TILT_LAG, tilt + TILT_LAG) : tilt;
    if (this.crossingBoat && gliding) this.glideTilt = clamp(this.glideTilt, last - 2.5 * dt, last + 2.5 * dt);
    // (Never easing him out of the frame: where the rule's own view keeps him in it.)
    const keep = (TILT_KEEP * THREE.MathUtils.degToRad(this.camera.fov)) / 2;
    const exact = this.pitch + tilt;
    // Nor the rule's view either, where his head would sit within 5% of the frame's edge (looking up from beside a deck,
    // it sank out of the frame's bottom for 13 frames of a turn).
    const edge = (0.9 * THREE.MathUtils.degToRad(this.camera.fov)) / 2;
    this.glideTilt = clamp(this.pitch + this.glideTilt, Math.max(below - edge, Math.min(exact, below - keep)), Math.min(below + edge, Math.max(exact, below + keep))) - this.pitch;
    this.glideOn = true;
    this.tiltFoot(this.pitch + this.glideTilt);
  }

  private tiltFoot(angle: number): void {
    const view = clamp(angle, -1.45, 1.4);
    this.footTilt = view - this.pitch;
    const cv = Math.cos(view);
    this.dir.set(Math.sin(this.yaw) * cv, Math.sin(view), Math.cos(this.yaw) * cv);
  }

  /**
   * Where liftSight's rule puts the camera for the boom from `from` along the unit vector `d`, `reach` long, plus `off`
   * beside it, written to `out`: the boom it shortens to (m, see sightReach), the height it rises to (m, before the
   * floor), which is the boom's own height where he is in sight from there as it stands, and whether it moved it at all.
   */
  private sightTarget(world: StaticWorld, from: V3, d: V3, reach: number, off: V3, out: { reach: number; y: number; moved: boolean }): { reach: number; y: number; moved: boolean } {
    const h = this.head;
    const q = this.spot.set(from.x + d.x * reach + off.x, from.y + d.y * reach + off.y, from.z + d.z * reach + off.z);
    out.reach = reach;
    out.y = q.y;
    out.moved = false;
    const y0 = Math.max(q.y, floorAt(world, q.x, q.z, h.y));
    // Look over a quay, not a cliff. A high floor under the far end
    // would otherwise count as a clear shot from its summit.
    if ((y0 <= h.y + SIGHT_RISE || y0 === q.y) && sightFloor(world, h.x, h.y, h.z, q.x, y0, q.z) <= y0) return out;
    let fit = this.sightReach(world, from, d, reach, SIGHT_RISE, off);
    // Leave horizontal clearance too. A 35 cm vertical gap at a nearly
    // vertical wall still puts the bottom of the lens through the rock.
    if (y0 > h.y + SIGHT_RISE && fit < reach) fit = Math.max(0, fit - TERRAIN_GAP);
    if (fit < reach) {
      q.set(from.x + d.x * fit + off.x, from.y + d.y * fit + off.y, from.z + d.z * fit + off.z);
      out.reach = fit;
      out.y = q.y;
      out.moved = true;
    }
    const base = Math.max(q.y, floorAt(world, q.x, q.z, h.y));
    const need = sightFloor(world, h.x, h.y, h.z, q.x, base, q.z);
    if (need > base) {
      out.y = q.y + this.headroom(world, q, need - q.y);
      out.moved = true;
    }
    return out;
  }

  /** How far (m, up to `lift`) the camera at `p` may rise before anything solid overhead (an eave, an upper storey reaching out) comes within 0.3 m of it. */
  private headroom(world: StaticWorld, p: V3, lift: number): number {
    return world.grid.raycast(p.x, p.y, p.z, 0, 1, 0, lift + 0.3, hit, blocksCamera) ? Math.max(0, hit.t - 0.3) : lift;
  }

  /**
   * The shoulder (+1 right, -1 left) a swimmer's camera should go over, `across` m out from his head beside its boom
   * (whose right is (rx, rz)): the right one, unless raised ground beside him hides him from it so much more than from
   * the left one that the view from there needs less of the rise (SIDE_SWAP, SIDE_BACK).
   */
  private openSide(sim: ViewState, across: number, rx: number, rz: number): number {
    const w = sim.world;
    const h = this.head;
    const t = this.target;
    const extra = (side: number): number => {
      const x = t.x - this.dir.x * this.dist + rx * across * side;
      const y = t.y - this.dir.y * this.dist + this.lift;
      const z = t.z - this.dir.z * this.dist + rz * across * side;
      const base = Math.max(y, floorAt(w, x, z, h.y));
      return Math.max(0, sightFloor(w, h.x, h.y, h.z, x, base, z) - base);
    };
    const gain = extra(1) - extra(-1);
    if (this.sideTarget > 0) return gain > SIDE_SWAP ? -1 : 1;
    return gain < SIDE_BACK ? 1 : -1;
  }

  /**
   * The hand-over into or out of vehicle `v` (see ENTRY_TIME), `dt` s on: the camera's place (this.desired) and look
   * point (this.chaseLook) as this frame frames him moved back toward where the camera stood and looked as he got in or
   * out, by what is left of the ease. The place goes round the vehicle (its angle about the upright axis, its distance
   * from that axis and its height each eased), so the camera never cuts across the body; getting in, clearBody then
   * keeps it clear of the roof.
   */
  private handOver(v: Vehicle, dt: number): void {
    this.entryT += dt;
    const k = smoothstep(0, ENTRY_TIME, this.entryT);
    const to = toCar(v, this.desired, this.scratch);
    const r0 = Math.hypot(this.entryPos.x, this.entryPos.z);
    const r1 = Math.hypot(to.x, to.z);
    const a0 = Math.atan2(this.entryPos.x, this.entryPos.z);
    const a = a0 + wrapAngle(Math.atan2(to.x, to.z) - a0) * k;
    const r = r0 + (r1 - r0) * k;
    const y = this.entryPos.y + (to.y - this.entryPos.y) * k;
    fromCar(v, to.set(Math.sin(a) * r, y, Math.cos(a) * r), this.desired);
    const look = toCar(v, this.chaseLook, this.scratch);
    look.lerp(this.entryLook, 1 - k);
    fromCar(v, look, this.chaseLook);
  }

  /** Lowers the chase camera (this.desired, on its boom from this.target) under what hangs over it or will in a moment (see CEILING_GAP). */
  private dipUnder(v: Vehicle, dt: number): void {
    const o = this.overhangs;
    if (!o) return;
    const t = this.target;
    const p = this.desired;
    const low = t.y + CEILING_LOW;
    let top = o.ceiling(t, p, CEILING_SIDE, CEILING_GAP);
    const now = Math.max(low, top);
    if (dt > 0) {
      const mx = v.vel.x * CHASE_LEAD_IN;
      const mz = v.vel.z * CHASE_LEAD_IN;
      top = Math.min(top, o.ceiling(this.leadFrom.set(t.x + mx, t.y, t.z + mz), this.leadDir.set(p.x + mx, p.y, p.z + mz), CEILING_SIDE, CEILING_GAP));
    }
    const want = Math.max(0, p.y - Math.max(low, top));
    const was = this.dip;
    if (dt > 0) {
      spring(this.dip, this.dipVel, want, want > this.dip ? CHASE_IN : CHASE_OUT, dt, this.eased);
      this.dip = this.eased.x;
      this.dipVel = this.eased.v;
    }
    // What the spring has yet to take is made up at three times its pace: hidden for a few frames at the most.
    const owed = p.y - now - this.dip;
    if (dt > 0 && owed > 0) {
      this.dip += owed * (1 - Math.exp(-3 * CHASE_IN * dt));
    }
    if (this.dip > Math.max(want, was)) {
      this.dip = Math.max(want, was);
      this.dipVel = 0;
    }
    p.y -= Math.max(0, this.dip);
  }

  /**
   * How long (m) the chase boom from `from` along the unit vector `d` (`len` long in full) may be this frame (see
   * CHASE_SKIN): never through a wall, short of one it will meet in a moment, and short of another vehicle that stands
   * between the car and the lens.
   */
  private chaseStop(sim: ViewState, v: Vehicle, from: V3, d: V3, len: number, dt: number): number {
    const grid = sim.world.grid;
    const wall = (o: V3): number => (grid.raycast(o.x, o.y, o.z, d.x, d.y, d.z, len + CHASE_SKIN, hit, blocksCamera) ? Math.max(CHASE_MIN, Math.min(len, hit.t - CHASE_SKIN)) : len);
    const hard = wall(from);
    let soft = hard;
    if (v.speed > 1) {
      // (Its root carried on no further than the next wall.)
      let k = CHASE_LEAD_IN;
      if (grid.raycast(from.x, from.y, from.z, v.vel.x / v.speed, 0, v.vel.z / v.speed, v.speed * k + 1, hit, blocksCamera)) k = Math.max(0, hit.t - 1) / v.speed;
      soft = Math.min(soft, wall(this.leadFrom.set(from.x + v.vel.x * k, from.y, from.z + v.vel.z * k)));
    }
    const other = this.vehicleHit(sim, from, d, len, 0.1, v);
    if (other < len) soft = Math.min(soft, Math.max(v.halfL, other - CHASE_SKIN));
    let r = hard;
    if (this.chaseReach === Infinity) {
      r = soft;
      this.chaseReachVel = 0;
    } else if (dt > 0) {
      const at = Math.min(this.chaseReach, len);
      if (at >= len - 1e-3 && soft >= len - 1e-3) {
        r = len;
        this.chaseReachVel = 0;
      } else {
        spring(at, this.chaseReachVel, soft, soft < at ? CHASE_IN : CHASE_OUT, dt, this.eased);
        r = this.eased.x;
        this.chaseReachVel = this.eased.v;
      }
    } else {
      r = Math.min(this.chaseReach, len);
    }
    if (r > hard) {
      r = hard;
      this.chaseReachVel = 0;
    }
    // (Held as Infinity-free length: a boom at its full length follows the zoom and the speed at once.)
    this.chaseReach = r >= len - 1e-3 ? len + 1e3 : r;
    return r;
  }

  /**
   * Keeps the chase camera out of its own vehicle `v`: near its body (see BODY_CLEAR) the camera rises over the roof,
   * as far as a ceiling lets it, and looks at the car from there. The body frame is the vehicle's as drawn: turned,
   * pitched and rolled about the middle of its height.
   */
  private bodyLift(v: Vehicle): number {
    const p = this.desired;
    const h = v.spec.height;
    const turn = this.bodyTurn.setFromEuler(this.bodyEuler.set(-v.pitch, v.heading, v.roll, 'YXZ')).invert();
    // A world rise lifts the camera this much in the body frame: no help on a car tipped far over (it is upright again
    // or he is out of it within moments).
    const up = this.scratch.set(0, 1, 0).applyQuaternion(turn).y;
    if (!(up > 0.5)) return 0;
    const local = this.scratch.set(p.x - v.pos.x, p.y - v.pos.y - h / 2, p.z - v.pos.z).applyQuaternion(turn);
    const out = Math.hypot(Math.max(0, Math.abs(local.x) - v.halfW), Math.max(0, Math.abs(local.z) - v.halfL));
    const boat = v.spec.class === 'boat';
    const near = 1 - smoothstep(BODY_CLEAR, BODY_CLEAR + (boat ? BOAT_BAND : BODY_BAND), out);
    if (!near) return 0;
    let rise = Math.max(0, h / 2 + ROOF_CLEAR - local.y) / up;
    // The sim keeps a boat level. Measure clearance above the pitching deck
    // at the lens as well, using the hull's drawn up axis (column 1).
    const drawn = boat && riderMount(v)?.frame.matrixWorld.elements;
    if (drawn && drawn[5]! > 0.5) {
      const y = (p.x - drawn[12]!) * drawn[4]! + (p.y - drawn[13]!) * drawn[5]! + (p.z - drawn[14]!) * drawn[6]!;
      rise = Math.max(rise, (h + ROOF_CLEAR - y) / drawn[5]!);
    }
    if (!boat) return near * rise;
    // The swim boom and the final exit path both check the rail. Ease the required
    // height above the waterline so the second check cannot lift the lens twice.
    const above = Math.max(0, p.y - v.pos.y);
    return Math.max(0, near * (rise + above) - above);
  }

  private clearBody(sim: ViewState, v: Vehicle, look = this.chaseLook): void {
    const p = this.desired;
    let lift = this.bodyLift(v);
    if (!(lift > 1e-4)) return;
    if (sim.world.grid.raycast(p.x, p.y, p.z, 0, 1, 0, lift + 0.3, hit, blocksCamera)) lift = Math.max(0, hit.t - 0.3);
    p.y += lift;
    this.dir.copy(look).sub(p).normalize();
    if (!this.crossingBoat) this.pitch = Math.asin(clamp(this.dir.y, -1, 1));
  }

  /**
   * How far (m) along the unit vector `dir` from `from`, up to `length`, the first vehicle's body is met (its box turned,
   * pitched and rolled as drawn, padded by `pad`: tilted wrecks too); Infinity for none. The one he is getting into or
   * out of counts as any other, unless it is `skip` (the chase camera's own car).
   */
  vehicleHit(sim: ViewState, from: V3, dir: V3, length: number, pad = VEHICLE_PAD, skip: Vehicle | null = null): number {
    let reach = length;
    let met = Infinity;
    for (const v of sim.vehicles) {
      if (v.removed || v === skip) continue;
      const h = v.spec.height / 2;
      const dx = from.x - v.pos.x;
      const dy = from.y - v.pos.y - h;
      const dz = from.z - v.pos.z;
      const limit = reach + Math.sqrt(v.halfW * v.halfW + v.halfL * v.halfL + h * h) + pad;
      if (dx * dx + dy * dy + dz * dz > limit * limit) continue;
      const turn = this.bodyTurn.setFromEuler(this.bodyEuler.set(-v.pitch, v.heading, v.roll, 'YXZ')).invert();
      const local = this.scratch.set(dx, dy, dz).applyQuaternion(turn);
      const ray = this.vehicleRay.set(dir.x, dir.y, dir.z).applyQuaternion(turn);
      const t = rayAabb3(local.x, local.y, local.z, ray.x, ray.y, ray.z,
        -v.halfW - pad, -h - pad, -v.halfL - pad, v.halfW + pad, h + pad, v.halfL + pad, reach);
      if (t >= 0) {
        reach = t;
        met = t;
      }
    }
    return met;
  }

  /**
   * How much (0..1) of the `shoulder` offset (m, + his right) out from his head at `head` the boom's root has room for
   * with the view at `yaw`: SIDE_CLEAR short of a wall or a car's body beside him, at his head's height and at the near
   * plane's top and bottom edges (a car's roof is about as high as his head).
   */
  private sideRoom(sim: ViewState, head: V3, yaw: number, shoulder: number): number {
    const across = Math.abs(shoulder);
    if (across < 1e-3) return 1;
    const sgn = shoulder < 0 ? -1 : 1;
    const side = { x: -Math.cos(yaw) * sgn, y: 0, z: Math.sin(yaw) * sgn };
    const edge = NEAR * Math.tan(THREE.MathUtils.degToRad(this.fov) / 2) * NEAR_GROW;
    const gap = this.indoor ? ROOM_SIDE_CLEAR : SIDE_CLEAR;
    let wall = across + gap;
    for (const dy of [-edge, 0, edge]) {
      const from = { x: head.x, y: head.y + dy, z: head.z };
      if (sim.world.grid.raycast(from.x, from.y, from.z, side.x, 0, side.z, wall, hit, blocksCamera)) wall = hit.t;
      wall = Math.min(wall, this.vehicleHit(sim, from, side, wall, 0, this.crossingBoat));
    }
    // Raised ground (a quay or a deck beside a swimmer, a step up beside him) counts as a wall where it reaches the near
    // plane's bottom edge.
    const w = sim.world;
    for (let t = SIGHT_STEP; t < wall; t += SIGHT_STEP) {
      if (w.groundHeight(head.x + side.x * t, head.z + side.z * t, head.y) > head.y - edge) {
        wall = t;
        break;
      }
    }
    return clamp((wall - gap) / across, 0, 1);
  }

  /**
   * The longest the on-foot boom from `from` along the unit vector `d` (up to `len`) may be with nothing solid between
   * the root and the lens (WALL_SKIN short of a wall, BODY_SKIN short of a car's padded box) and nothing in its near
   * plane (see nearLimit): from there it is drawn in by NEAR_STEP until the near plane is clear, then to the centimetre.
   * The view is taken to look back along `d`, or along `view` (a unit vector) where given.
   */
  private footStop(sim: ViewState, from: V3, d: V3, len: number, view?: V3, sight = true): number {
    let stop = len;
    if (sim.world.grid.raycast(from.x, from.y, from.z, d.x, d.y, d.z, len, hit, blocksCamera)) stop = Math.max(0, hit.t - WALL_SKIN);
    stop = Math.min(stop, Math.max(0, this.vehicleHit(sim, from, d, len, VEHICLE_PAD, this.crossingBoat) - BODY_SKIN), this.shopDoorStop(sim.world, from, d, len));
    if (this.grotto) stop = grottoStop(from, d, stop, 0.14);
    if (this.onLand) {
      stop = Math.min(stop, this.floorStop(sim.world, from, d, stop));
      // Raised ground (a ramp, a deck, a quay) between his head and the lens: the boom is drawn in short of it (in the
      // water: liftSight), short of it by TERRAIN_GAP, or by less where that leaves under 0.3 m (a face of it right
      // behind him is a wall). It hides him rather than cutting the camera open, so footReach eases in to it rather than
      // taking it as a hard stop (`sight` false): taken after the easing, a ramp's crest cut the boom 3.2 to 1.5 m in a
      // frame, and its back face to nothing; taken as a hard stop, falling off a ramp's lip cut it 0.7 m in a frame.
      if (sight) {
        const seen = this.sightReach(sim.world, from, d, stop, 0, ZERO);
        if (seen < stop) stop = Math.max(Math.min(seen, 0.3), seen - TERRAIN_GAP);
      }
    }
    // In a room, ease in for the full near plane but allow a smaller one on the way in.
    // A pan by a shelf otherwise pulls the camera in by over a metre in a single frame.
    const near = !sight && this.indoor ? PERCH_NEAR_PLANE : NEAR;
    if (this.nearLimit(sim, from, d, stop, view, near) >= near) return stop;
    let r = stop;
    while (r > 0 && this.nearLimit(sim, from, d, (r = Math.max(0, r - NEAR_STEP)), view, near) < near);
    if (r <= 0) return 0;
    let lo = r;
    let hi = Math.min(stop, r + NEAR_STEP);
    for (let k = 0; k < 4; k++) {
      const m = (lo + hi) / 2;
      if (this.nearLimit(sim, from, d, m, view, near) >= near) lo = m;
      else hi = m;
    }
    return lo;
  }

  /**
   * sideRoom at the jambs of the shop door he is walking up to: they are too thin for the point ahead to meet, and the
   * root came in 0.3 m in the one frame he passed them. (rx, rz): the view's right.
   */
  private shopDoorSide(world: StaticWorld, at: V3, shoulder: number, rx: number, rz: number): number {
    const place = Math.abs(shoulder) < 1e-3 ? null : world.places.containing(at.x, at.z, 1);
    if (!place || at.y > place.ceiling) return 1;
    const { door } = place.plan;
    const l = place.local(at.x, at.z);
    const to = (rx * place.ux + rz * place.uz) * Math.sign(shoulder);
    if (l.d > 0.3 || Math.abs(l.x - door.x) > door.half || Math.abs(to) < 0.3) return 1;
    return clamp(((door.half - (l.x - door.x) * Math.sign(to)) / Math.abs(to) - ROOM_SIDE_CLEAR) / Math.abs(shoulder), 0, 1);
  }

  /**
   * The longest boom (m) back out of the door of the shop he is in (world/shops.ts), which has no collider while it is open:
   * as he goes in from the door it comes in after him, all of it by the time the door has shut behind him.
   */
  private shopDoorStop(world: StaticWorld, from: V3, d: V3, len: number): number {
    const room = world.places.containing(from.x, from.z);
    if (!room || from.y > room.ceiling) return len;
    const deep = room.local(from.x, from.z).d;
    const back = deep - room.local(from.x + d.x, from.z + d.z).d;
    if (back <= 1e-3) return len;
    return Math.max(0, (deep - 0.2) / back) + len * (1 - smoothstep(0.2, 1.6, deep));
  }

  /**
   * The longest boom (m, up to `len`) from `from` along the unit vector `d` whose camera point is above the camera's floor
   * (the ground 0.35 m up, see floorAt): looking up, the boom goes down behind him, and the floor's clamp lifting the
   * camera straight up from under the ground put it inside a wall 0.6 to 2.6 m behind him (64 of 600 cases, up to 0.53 m
   * in), and in a car beside him. Ground the line only passes through (a ramp's lip as he drops off it) hides him and is
   * left to the eased stop (see footStop's `sight`). A root already under its floor (a swimmer's) does not stop it.
   */
  private floorStop(world: StaticWorld, from: V3, d: V3, len: number): number {
    const ex = from.x + d.x * len;
    const ez = from.z + d.z * len;
    if (Math.min(from.y, from.y + d.y * len) > terrainTop(world, Math.min(from.x, ex), Math.min(from.z, ez), Math.max(from.x, ex), Math.max(from.z, ez)) + 0.35) return len;
    const under = (t: number) => from.y + d.y * t < floorAt(world, from.x + d.x * t, from.z + d.z * t, from.y);
    if (under(0) || !under(len)) return len;
    const n = Math.ceil(len / SIGHT_STEP);
    for (let i = n - 1; i >= 0; i--) {
      const t = (len * i) / n;
      if (under(t)) continue;
      let lo = t;
      let hi = (len * (i + 1)) / n;
      for (let k = 0; k < 10; k++) {
        const m = (lo + hi) / 2;
        if (under(m)) hi = m;
        else lo = m;
      }
      return lo;
    }
    return 0;
  }

  /**
   * How far (up to `n` m) the near plane may stand from the lens without the lines to its four corners crossing a
   * wall or vehicle. The lens is `r` m from `from` along `d`, looking back along it or along `view`.
   */
  private nearLimit(sim: ViewState, from: V3, d: V3, r: number, view: V3 | undefined, n: number, fov?: number): number {
    const cam = this.camera;
    // Anticipate with a wider rectangle, then test the exact corners for the final lens.
    const hy = n * Math.tan(THREE.MathUtils.degToRad(fov ?? this.fov) / 2) * (fov === undefined ? NEAR_GROW : 1);
    const hx = hy * cam.aspect;
    // The view f (-d), its right (-f.z, 0, f.x) and up (right x f).
    const fx = view ? view.x : -d.x;
    const fy = view ? view.y : -d.y;
    const fz = view ? view.z : -d.z;
    const flat = Math.hypot(fx, fz);
    if (flat < 1e-3) return n;
    const rx = -fz / flat;
    const rz = fx / flat;
    const ux = -rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy;
    const px = from.x + d.x * r;
    const py = from.y + d.y * r;
    const pz = from.z + d.z * r;
    const c = this.corner;
    const len = Math.hypot(n, hx, hy);
    let clear = len;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        c.set((fx * n + rx * hx * sx + ux * hy * sy) / len, (fy * n + uy * hy * sy) / len, (fz * n + rz * hx * sx + uz * hy * sy) / len);
        if (sim.world.grid.raycast(px, py, pz, c.x, c.y, c.z, clear, hit, blocksCamera)) clear = hit.t;
        clear = Math.min(clear, this.vehicleHit(sim, { x: px, y: py, z: pz }, c, clear, 0, this.crossingBoat));
      }
    }
    return n * (clear / len);
  }

  /**
   * The on-foot boom's reach (m) this frame from `from` along the unit vector `d` (`len` long in full) for him moving at
   * `who.vel`: never longer than footStop allows now, easing in toward where it will stop BOOM_LEAD s on and back out once
   * there is room (see BOOM_IN). A `fresh` boom (after a reset, a scope, a car) starts where it stops.
   */
  private footReach(sim: ViewState, from: V3, d: V3, len: number, who: { pos: V3; vel: V3 }, dt: number, fresh: boolean): number {
    const vel = who.vel;
    const hard = this.footStop(sim, from, d, len, undefined, false);
    let soft = this.onLand ? Math.min(hard, this.footStop(sim, from, d, hard)) : hard;
    // A tall shelf just to either side can be clear at both ends of the boom. Anticipate
    // its edge so the first few degrees of a pan by it don't cut the camera in by metres.
    if (this.indoor && soft > PERCH_FAR_ROOM) {
      const side = this.corner.set(d.z, 0, -d.x).normalize().multiplyScalar(0.36);
      for (const sign of [-1, 1]) {
        if (sim.world.grid.raycast(from.x + sign * side.x, from.y, from.z + sign * side.z, d.x, d.y, d.z, soft, hit, blocksCamera) && hit.collider?.tag === 'fitting') {
          soft = Math.min(soft, hit.t + NEAR);
        }
      }
    }
    // The longer swim boom reaches a moored hull earlier in the turn.
    const maxTurn = this.onLand ? BOOM_LEAD_MAX : 1;
    const turn = clamp(this.yawRate * BOOM_LEAD, -maxTurn, maxTurn);
    const speed = Math.hypot(vel.x, vel.z);
    if (!fresh && (Math.abs(turn) > 0.01 || speed > 0.3 || Math.abs(vel.y) > 0.3 || this.pivotTo > this.pivotK + 0.01)) {
      // The boom a moment on: its root carried with him (as far as nothing stops him) and out over his shoulder as far
      // as it is going (past a building's corner with the wall at his right hand, the root easing back out swung the
      // boom into the corner behind him and cut it 1.9 m in a frame), turned with the view.
      // Falling on land, the moments on are the way down to where he lands, the root carried to the ground or sea there
      // and no lower: off a ramp's lip the stop steps from the full boom to the ramp's face in one frame as he drops,
      // so the boom is led to the nearest stop on the way down (led below the ground, which stops no boom, it was not).
      let ahead = BOOM_LEAD_MOVE;
      let drop = 0;
      let steps = 1;
      if (this.onLand && vel.y < 0) {
        const under = sim.world.groundHeight(who.pos.x + vel.x * BOOM_LEAD, who.pos.z + vel.z * BOOM_LEAD, who.pos.y);
        drop = Math.max(0, who.pos.y - Math.max(under, WATER_Y));
        ahead = (vel.y + Math.sqrt(vel.y * vel.y + 2 * GRAVITY * drop)) / GRAVITY;
        steps = FALL_STEPS;
      }
      const ca = Math.cos(turn);
      const sa = Math.sin(turn);
      // `d` turned by `turn` as yaw turns: x' = x cos a + z sin a, z' = z cos a - x sin a; the root on the view's right then.
      const t = this.target;
      const out = this.shoulder * Math.max(this.pivotK, this.pivotTo);
      const ld = this.leadDir.set(d.x * ca + d.z * sa, d.y, d.z * ca - d.x * sa);
      for (let i = 1; i <= steps; i++) {
        const at = (ahead * i) / steps;
        let go = speed * at;
        if (go > 0.01 && sim.world.grid.raycast(from.x, from.y, from.z, vel.x / speed, 0, vel.z / speed, go + SIDE_CLEAR, hit, blocksCamera)) go = Math.max(0, hit.t - SIDE_CLEAR);
        const k = speed > 0 ? go / speed : 0;
        const rise = this.onLand && vel.y < 0 ? Math.max(-drop, vel.y * at - (GRAVITY * at * at) / 2) : vel.y * BOOM_LEAD;
        const lf = this.leadFrom.set(t.x - Math.cos(this.yaw + turn) * out + vel.x * k, from.y + rise, t.z + Math.sin(this.yaw + turn) * out + vel.z * k);
        soft = Math.min(soft, this.footStop(sim, lf, ld, len));
      }
    }
    let r: number;
    if (fresh || !Number.isFinite(this.reachNow)) {
      // On a reset indoors start on this side of a shelf, with room for the full lens.
      r = this.indoor ? soft : hard;
      this.reachVel = 0;
    } else if (this.reachNow >= this.lenNow - 1e-3 && soft >= this.reachNow) {
      r = soft;
      this.reachVel = 0;
    } else if (dt > 0) {
      // With the shoulder already tight to a shelf, its edge crosses the boom quickly in a turn.
      const pull = this.grotto ? 2 * BOOM_IN : this.indoor ? BOOM_IN + 3 * (1 - this.pivotK) : BOOM_IN;
      spring(this.reachNow, this.reachVel, soft, soft < this.reachNow ? pull : BOOM_OUT, dt, this.eased);
      r = this.eased.x;
      this.reachVel = this.eased.v;
    } else {
      r = this.reachNow;
    }
    if (r > hard) {
      r = hard;
      this.reachVel = 0;
    } else if (r < hard - 1e-3 && this.nearLimit(sim, from, d, r, undefined, PERCH_NEAR_PLANE) < PERCH_NEAR_PLANE) {
      // Even the short near plane would cross the jamb at this intermediate length.
      r = this.footStop(sim, from, d, r, undefined, false);
      this.reachVel = 0;
    }
    this.reachNow = r;
    this.lenNow = len;
    return r;
  }

  /** Sets the camera where the title's flyover begins, before there is a frame of it. */
  toTitle(): void {
    this.updateTitle(0);
  }

  private updateTitle(dt: number): void {
    this.level();
    if (this.titleTour) {
      this.titleTour.frame(this.camera);
      this.camera.getWorldDirection(this.dir);
      return;
    }
    // The test plans have no East Elm or western shoreline.
    this.titleT += dt;
    const a = this.titleT * 0.045 + 0.6;
    const r = 260;
    const cam = this.camera;
    cam.position.set(Math.cos(a) * r, 95 + Math.sin(this.titleT * 0.1) * 12, Math.sin(a) * r);
    const look = new THREE.Vector3(0, 30, 0);
    this.dir.copy(look).sub(cam.position).normalize();
    cam.lookAt(look);
    if (cam.fov !== 55) {
      cam.fov = 55;
      cam.updateProjectionMatrix();
    }
  }

  /** Smooth noise in [-1, 1] for one axis: three sines with that axis's random phases. */
  private noise(axis: number): number {
    const t = this.noiseT * Math.PI * 2;
    let n = 0;
    for (let i = 0; i < 3; i++) n += Math.sin(t * NOISE_HZ[i]! + this.noisePhase[axis * 3 + i]!);
    return n / 3;
  }

  /** Advances the kick spring by dt, in short sub-steps: the stiff spring would blow up at 10 fps. */
  private stepKick(dt: number): void {
    const p = this.kickPos;
    const v = this.kickVel;
    if (p.lengthSq() < 1e-10 && v.lengthSq() < 1e-8) {
      p.set(0, 0, 0);
      v.set(0, 0, 0);
      return;
    }
    const n = Math.ceil(dt * 240);
    const h = dt / n;
    const w2 = KICK_OMEGA * KICK_OMEGA;
    const c = 2 * KICK_ZETA * KICK_OMEGA;
    for (let i = 0; i < n; i++) {
      v.x += (-w2 * p.x - c * v.x) * h;
      v.y += (-w2 * p.y - c * v.y) * h;
      v.z += (-w2 * p.z - c * v.z) * h;
      p.addScaledVector(v, h);
    }
  }

  /**
   * How far along d (len at most) the death camera may stand from the body: its orbit runs along walls, and one ray down the
   * middle let it slide into a shop's front, so two more go to either side of where the lens would be.
   */
  private deathReach(sim: ViewState, from: V3, d: V3, len: number): number {
    const flat = Math.hypot(d.x, d.z) || 1;
    let share = 1;
    for (const side of [0, DEATH_SIDE, -DEATH_SIDE]) {
      const x = d.x * len - (d.z / flat) * side;
      const y = d.y * len;
      const z = d.z * len + (d.x / flat) * side;
      const l = Math.hypot(x, y, z);
      if (sim.world.grid.raycast(from.x, from.y, from.z, x / l, y / l, z / l, l, hit, blocksCamera)) share = Math.min(share, (hit.t - 0.5) / l);
    }
    return Math.max(0.35, share * len);
  }

  /**
   * Where the orbit over a dead player at `at` starts: the yaw nearest the view's own from which the camera, over its
   * first DEATH_ARC rad, keeps the most trees out of its way to him.
   */
  private clearDeathYaw(sim: ViewState, at: V3): number {
    const from = { x: at.x, y: at.y + 0.5, z: at.z };
    const ray = new THREE.Vector3();
    const trees = sim.world.layout.props.filter((q) => (q.kind === 'tree' || q.kind === 'palm' || q.kind === 'pine') && Math.hypot(q.x - at.x, q.z - at.z) < 12);
    let best = this.yaw;
    let least = Infinity;
    for (let k = 0; k < 24 && least > 0; k++) {
      const yaw = this.yaw + (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
      let met = 0;
      for (let s = 0; s <= DEATH_ARC; s += 0.2) {
        const r = 6 + (s / 0.35) * 0.6;
        const [dx, dz] = [-Math.sin(yaw + s), -Math.cos(yaw + s)];
        // A wall close behind the lens pulls it down onto the body: worse the closer it is.
        ray.set(dx * r, 2.5 + (s / 0.35) * 0.8, dz * r);
        const len = ray.length();
        met += Math.max(0, 0.8 - this.deathReach(sim, from, ray.divideScalar(len), len) / len);
        for (const q of trees) {
          const along = Math.min(r, Math.max(0, (q.x - at.x) * dx + (q.z - at.z) * dz));
          // Its canopy hangs over the last of the way; by the body only the trunk is in it.
          const reach = along > 2.5 ? 2.4 * q.scale : 0.8;
          if (Math.hypot(at.x + dx * along - q.x, at.z + dz * along - q.z) < reach) met++;
        }
      }
      if (met < least) [least, best] = [met, yaw];
    }
    return best;
  }

  /**
   * Yaw for an on-foot reset: the player's heading, or the nearest yaw to it (in 5 degree steps, up to
   * a half turn) whose camera point keeps 2.6 x scale m from every street tree and palm trunk, so the
   * camera does not start inside a canopy (the first New Game frame was a third leaves), and shows no
   * leaves dissolving (see leavesClear). Where no yaw does both, the nearest one clear of the trunks;
   * then the heading.
   */
  private clearYaw(sim: ViewState): number {
    const p = this.me(sim).character;
    const boom = footBoom(this.baseFov, this.zoomLevel === 1);
    const props = sim.world.layout.props.filter((q) => (q.kind === 'tree' || q.kind === 'palm' || q.kind === 'bush' || q.kind === 'pine') && Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < boom + 8);
    if (props.length === 0) return p.heading;
    const trunks = props.filter((q) => q.kind !== 'bush');
    const leaves = props.filter((q) => q.kind !== 'palm').map((q) => ({ spheres: foliageSpheres(q), points: foliagePoints(q) }));
    // The camera point update() settles at: behind the head and up the pitched boom, over the right shoulder.
    const back = boom * Math.cos(RESET_PITCH);
    const cam = { x: 0, y: p.pos.y + 1.58 * p.appearance.height - Math.sin(RESET_PITCH) * boom + FOOT_LIFT, z: 0 };
    let trunksOnly: number | null = null;
    for (let k = 0; k <= 72; k++) {
      // 0, +5, -5, +10, ... degrees, ending with the half turn.
      const yaw = p.heading + (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 36);
      cam.x = p.pos.x - Math.sin(yaw) * back - Math.cos(yaw) * FOOT_SHOULDER;
      cam.z = p.pos.z - Math.cos(yaw) * back + Math.sin(yaw) * FOOT_SHOULDER;
      if (!trunks.every((q) => Math.hypot(q.x - cam.x, q.z - cam.z) >= 2.6 * q.scale)) continue;
      // The view eases to the foot lens from wherever it was (wider after a fast drive).
      if (leavesClear(cam, yaw, RESET_PITCH, Math.max(footFov(this.baseFov, false, this.zoomLevel === 1, 0), this.fov), this.camera.aspect, leaves)) return wrapAngle(yaw);
      trunksOnly ??= wrapAngle(yaw);
    }
    return trunksOnly ?? p.heading;
  }

  /** Snap behind the player (after respawn / teleport). */
  reset(sim: ViewState): void {
    const p = this.me(sim).character;
    const at = p.vehicle ? p.vehicle.pos : p.pos;
    this.lastAt.set(at.x, at.y, at.z);
    this.yaw = p.vehicle ? p.vehicle.heading : this.clearYaw(sim);
    this.vehYaw = this.yaw;
    this.vehYawVel = 0;
    this.looked = false;
    this.serviceClose = 0;
    this.chaseCar = null;
    this.chaseReach = Infinity;
    this.chaseReachVel = 0;
    this.dip = this.dipVel = 0;
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.pitch = RESET_PITCH;
    this.climb.reset();
    this.shakeAmt = 0;
    this.rumbleAmt = 0;
    this.kickPos.set(0, 0, 0);
    this.kickVel.set(0, 0, 0);
    this.offset.set(0, 0, 0);
    this.trunkReach = Infinity;
    this.hugging.clear();
    this.heldBy = -1;
    this.freshBoom = true;
    this.lastYaw = this.yaw;
    this.lastPitch = this.pitch;
    this.stillFor = Infinity;
    this.floorY = -Infinity;
    this.perch = this.perchVel = this.sheltered = 0;
    this.playerFade = 1;
    this.reachNow = Infinity;
    this.reachVel = 0;
    this.entryT = Infinity;
    this.leftCar = null;
    this.pivotK = 1;
    this.pivotVel = 0;
    this.shoulderSide = 1;
    this.sideTarget = 1;
    this.glideOn = false;
    this.yawRate = 0;
    this.swayFresh = true;
    this.swayNow.set(0, 0, 0);
    this.atCounter = 0;
    this.wet = p.state === 'swimming' || p.pos.y < WATER_Y ? 1 : 0;
    this.lift = FOOT_LIFT + (SWIM_LIFT - FOOT_LIFT) * this.wet;
    const pos = this.me(sim).pos();
    this.target.set(pos.x, pos.y + 1.5, pos.z);
    this.subject.copy(this.target);
    this.wasInVehicle = !!p.vehicle;
    this.initialized = true;
    this.railing = this.flying = false;
    this.ferry.reset();
    this.flight.reset();
    this.tram.reset();
    this.meridian.reset();
    if (this.lookout.active || this.watchingFerry) this.fov = this.baseFov;
    this.watchingFerry = false;
    this.lookout.reset();
    if (this.driver.vehicle) {
      this.level();
      this.driver.vehicle = null;
    }
    this.rideIn = null;
    this.filming = false;
  }
}

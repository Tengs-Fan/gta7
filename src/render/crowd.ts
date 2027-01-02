// All characters drawn with one InstancedMesh per body part on a jointed rig: upper arms, forearms,
// thighs and shins hinge at the elbows and knees, feet are planted by the gait (render/gait.ts), and the
// trunk and the weapon in hand come from sim/pose.ts, the pose the simulation shoots from. Drivers and
// passengers are drawn in their seats.

import * as THREE from 'three';
import type { WeatherState } from '../sim/weather';
import type { CoverMap } from './rainCover';
import { PropBatch } from './passRange';
import { umbrellaGeometry } from './rainUmbrella';
import { rainOnClothes } from './people/wetClothes';
import { CUP_GRIP, elmAtWork, ElmHands } from './people/elmHands';
import { coverLook, fightingAct, rolling } from './people/fighter';
import { HandleMotion } from './people/handleMotion';
import { BusExit } from './people/busExit';
import { canopyColour, holdUmbrella, inTheRain, roomAbove } from './people/umbrella';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp, moveTowards, wrapAngle, smoothstep } from '../core/math';
import type { Character, Vehicle } from '../sim/entities';
import { isWoman } from '../sim/appearance';
import { marketCustomer } from '../sim/cedarMarket';
import { REPAIR_TIME, wrenchTurns } from '../sim/gasGrits';
import { SWIM_FLOAT } from '../sim/characterPhysics';
import { CURB_H, SWIM_DEPTH, WATER_Y } from '../world/constants';
import { CEDAR_SEAT } from '../world/cedarLoop';
import { fistsUp, SHOVE } from '../sim/combat';
import { speaksAs } from '../sim/missions/contacts';
import { cowerHandsUp } from '../sim/peds';
import {
  aimed, aimFrame, anchor, cycleFraction, hipSpread, makeFootTarget, makeTrunk, makeWeaponPose, reloading, SKELETON, stanceFoot, trunkPose,
  weaponPoint, weaponPoseInto,
  SWIM_HIP, SWIM_TREAD_LEAN, WEAPON_POINTS, seatSide, windowMuzzle, type FootTarget, type Trunk, type WeaponPose,
} from '../sim/pose';
import { isGun, WEAPONS, type VehicleKind, type WeaponId } from '../sim/specs';
import { AvatarCrowd } from './avatars';
import { MIRROR_INTERVAL } from './driverMirror';
import { browsingGeometry, READING } from './people/browsing';
import { onCall, phoneGeometry } from './people/phone';
import { diveTime, strokeArm, strokePeriod } from './people/swim';
import { SwimContacts } from './people/swimContacts';
import { hash, makeAct, type Act, type Body, type Mien } from './people/body';
import { moodOf, quietMood, sentenceAt } from './people/moods';
import { ANKLE, footDown, makeRidePose, ridePose, STILL, stepsUp, swingAt, swungFoot, waist, type RidePose, type Swing } from './people/riding';
import { BAR_GRIP, CIGARETTE, CIGARETTE_LONG, GRASP, gripAt, gunGrips, HAND, LAP_GRIP, WAIST_GRIP, WHEEL_GRIP, type Grip } from './people/hands';
import { ARMS, CHEST, HEAD, LEGS, PELVIS, UP } from './people/rig';
import { carriedGeometry, CUP, KIND, RATCHET, loadOf, onlyItsKind, PACK_LOW, PACK_MIDDLE, SHOPPING_LOW, SHOPPING_MIDDLE, STRAP_HELD, STRAPS_FLAT, wornAt, type Kind, type Load } from './people/carry';
import type { Solid } from './people/ragdoll';
import type { QualityTier } from './quality';
import { BARE_ARM, BARE_LEG, characterGeometries, DRAWN_SHOULDER, PACK_IN, SKIRT, FAR_BONE, FAR_BONES, FAR_SLOT, FAR_SLOTS, farFigure, WOMAN, type CharacterPartName } from './characterGeometry';
import { PAINT, paintShader } from './characterPaint';
import {
  carry, clearance, copyFoot, drawn, gait, holdFoot, overGround, settle, makeFoothold, makeGaitOut, makeTwoBone, onHold, pivot, plant, restep, seedStride, soleLow, solveLeg, solveTwoBone, stride,
  swingAnkle, unplant, type Foothold, type GaitStyle, type Ground, type HipFrame,
} from './gait';
import { onDrawn, riderMount, type RiderMount } from './riders';
import { BENCH_SIT, boardingBus, LEAN_OUT, makeSitPose, sitPose, SLUMP_FROM, type SitPose } from '../sim/streetLife';
import { seaHeightAt, type SeaWaveUniforms } from './sea';
import type { HarbourHopView } from './harbourHop';
import { inStreetcar, seatOf, STREETCAR_FLOOR, STREETCAR_SIT } from './streetcarSeats';
import { BoatBoarding, type BoatExit } from './people/boatBoarding';
import { Boarding, BUS_ALIGHT, busAisle, climbed, CLIMBS, doorHand, seatX, type Passage } from './people/boarding';
import { cabinLayout, type CabinLayout, drawnFrame, drawnView, riderSeat, VehicleView, type RiderSeat, type SeatBody } from './vehicleView';
import { actionAt, BOLT_TIMES, KNOB, plateau, PUMP, RECOIL_TRUNK_TIME, recoilEnvelope, recoilOf, shudder, SLIDE, type Action } from './fx/gunMotion';
import { gunPartMask, gunPartsShader, MAG_GRAB } from './fx/gunParts';
import { uploadLive } from './fx/upload';
import { LEAF, NOTE, leafGeometry, leafTexture } from './ledgerPage';
import { cakeGeometry, cakeTexture, keysGeometry, MONEY, moneyGeometry, moneyTexture } from './presents';
import { GUN_IDS, gunGeometry, heldModel, HELD_IDS, type GunId } from './weaponModels';

const MAX = 240;
// The compact, feet-first pose held across the waterline, for both rigs.
const DIVE_END = {
  close: 0.09, pitch: 0.015, head: 0.2, arm: 0.07, out: 0.12, elbow: 0.2, bend: -0.19,
  thigh: -0.03, spread: -0.022, knee: 0.06, ankle: -0.64,
};
/**
 * The flinch of someone hit: how long the sim keeps him hurt (CombatSystem.damageCharacter sets Character.hurtTimer to
 * this), and how far his trunk snaps back (rad), twists to one side (rad) and sinks (m, at a height of 1) at the hit.
 */
const HURT_TIME = 0.35;
/** Someone standing idle: how far his chest leans with a breath and turns as he shifts (rad), and how far he looks round. */
const IDLE_BREATH = 0.012;
const IDLE_SWAY = 0.025;
const IDLE_GLANCE = 0.3;
/** How fast that comes and goes as he stops and sets off (1/s). */
const IDLE_EASE = 5;
/**
 * The highest a foot is lifted stepping into or out of his stance (m, height 1), and the rate the gait comes or goes
 * (1/s) below which the step is over.
 */
const STEP_LIFT = 0.08;
const STEP_SETTLED = 0.05;
/**
 * Footholds (gait.ts): a foot the gait or the stance has within GROUND_EPS (m) of the ground stands on it. Standing, a
 * planted foot steps (one at a time, STEP_TIME s, lifted on an arc a quarter of the way it goes) once its stance place
 * is STEP_SLACK (m, height 1) or STEP_TURN (rad) away from it; at any pace, once the leg cannot reach it even on its
 * toes. Turned further than HOLD_TURN from the hips, a planted foot pivots with them. A foot left further than HOLD_FAR
 * (m) from him has not been stepped away from: he was moved (a teleport, a correction from the server), and his feet
 * are set again where the gait has them.
 */
const GROUND_EPS = 0.003;
const STEP_TIME = 0.22;
const STEP_SLACK = 0.07;
const STEP_TURN = 0.45;
const HOLD_TURN = 0.9;
const HOLD_FAR = 1.5;
/**
 * He has not walked there but been put there: moved this much (m) further than his speed takes him in a frame, or his
 * gait phase set back by more than PHASE_BACK (rad). A client's snapshot corrects the phase by hundredths of a radian.
 */
const HOLD_JUMP = 0.5;
const PHASE_BACK = 0.3;
/** On his feet again after more than this many frames (lying, swimming, walking on out of sight), his feet are set again. */
const HOLD_GAP = 3;
/** Feet stand on the ground under them (a kerb, a slope) within this distance of the camera (m). */
const FEET_NEAR = 40;
/** How fast the stance and the lean into turns come back after he puts a gun away (1/s). */
const LOOSE_EASE = 10;
/**
 * Turning, he leads with his head and chest and leans into the turn: per rad/s of the turn, the head's and the chest's
 * lead (rad) and the lean (rad, per m/s of his speed), and the most of each. A heading slews at 9 to 16 rad/s, so a
 * walker rounding a corner looks 0.36 rad into it before his hips come round, and a sprinter cutting one leans 8
 * degrees.
 */
const TURN_HEAD = 0.04;
const TURN_HEAD_MAX = 0.45;
const TURN_CHEST = 0.02;
const TURN_CHEST_MAX = 0.2;
const TURN_BANK = 0.004;
const TURN_BANK_MAX = 0.14;
/** How fast the drawn turn follows the heading's rate (1/s): smooth over a frame's jitter, quick enough to lead. */
const TURN_EASE = 14;
const FLINCH_LEAN = 0.34;
const FLINCH_TWIST = 0.24;
const FLINCH_DROP = 0.06;
/** Killed on a bench: how far he folds forward over his knees (rad), his head's nod past that, and where his hands hang. */
const SLUMP_LEAN = -1.05;
const SLUMP_NOD = 0.45;
const SLUMP_HAND = { y: 0.2, z: 0.42 };
/** Seated drivers and passengers are drawn within this distance of the camera. */
export const OCCUPANT_RANGE = 60;
/**
 * The driver's hands turn this far round the wheel at full lock (rad, clockwise for a right turn), which keeps the lower
 * hand above the cabin floor (the wheel's centre sits 0.1 m above it).
 */
export const WHEEL_LOCK = 0.5;
// Over the normal 0..1 fade range. Keep the arms of the driver holding the wheel opaque at 20 cm.
const AT_WHEEL = 2;

type Gun = Exclude<WeaponId, 'fists'>;
/**
 * What CombatSystem sets a shooter's shotTimer to on each shot (s): a character first seen with the timer running is
 * taken to have fired that long ago.
 */
const SHOT_TIMER = 0.07;
/**
 * A gun drawn from the hip comes up to where the simulation holds it over RAISE_TIME (s): within the 0.25 s a weapon
 * change keeps it from firing (CombatSystem's SWAP_TIME), so a shot never leaves a gun still on its way up. A change of
 * hold (lowered, raised, reloading) eases over HOLD_EASE. A shot ends either at once: the frame it leaves shows the gun
 * where the simulation fired it.
 */
const RAISE_TIME = 0.22;
const HOLD_EASE = 0.12;
/**
 * A swing of the bat or knife and a throw are drawn over the punch timer CombatSystem sets on the press (s), and a throw
 * keeps the hand at its release point for this much of it (two frames at 60 fps).
 */
const SWING_TIME = 0.32;
const THROW_RELEASE = 0.08;

/**
 * Per character drawn with a gun state: his shot timer last frame and the value it had on the frame of his latest shot,
 * the frame he was last seen and the frame of another player's latest shot event (kickOf); the time since his latest
 * shot and how many he has fired (the kick, the action and the shudder: fx/gunMotion.ts); the gun and hold he had last
 * frame, the pose an ease runs from (his hip frame) and how long it has run (eased); a reload begun on an empty gun (a
 * pistol's slide stays back until it is racked); and the gun as drawn this frame (Effects reads its muzzle and port).
 */
interface GunState {
  last: number;
  fired: number;
  frame: number;
  event?: number;
  age: number;
  n: number;
  weapon: WeaponId;
  raise: boolean;
  mode: string;
  from: THREE.Matrix4;
  ease: number;
  easeTime: number;
  held: THREE.Matrix4;
  hasHeld: boolean;
  /** How far he has got up from the one seat of a cab to shoot out of its window (0..1). */
  up: number;
  /** How far the barrel is swung down out of a wall's way (0..1). */
  tuck: number;
  /** How far it is drawn in to his body there (m). */
  drawnIn: number;
  reloading: boolean;
  empty: boolean;
  gun: THREE.Matrix4;
  muzzle: THREE.Vector3;
  drawn: number;
}

/** Where along a gun carried low (0 grip, 1 muzzle: from, to) a wall is looked for, how closely (m: a door is 0.1 thick), how fast (1/s) it swings down out of one, and how far short (rad) of straight down. */
const TUCK_AT = [0.3, 1.08] as const;
const TUCK_STEP = 0.1;
const TUCK_RATE = 5;
const TUCK_LEFT = 0.06;
/** Where the wall is so near that his hands are in it, he draws it in: to this near the middle of him (m), how fast (m/s), and this clear of the wall. */
const TUCK_NEAR = 0.17;
const TUCK_IN = 1.4;
const TUCK_CLEAR = 0.06;

function makeGunState(): GunState {
  return {
    last: 0, fired: NaN, frame: 0, age: Infinity, n: 0, weapon: 'fists', raise: false, mode: '', from: new THREE.Matrix4(), ease: Infinity, easeTime: 1,
    held: new THREE.Matrix4(), hasHeld: false, up: 0, tuck: 0, drawnIn: 0, reloading: false, empty: false, gun: new THREE.Matrix4(), muzzle: new THREE.Vector3(), drawn: -1,
  };
}

/**
 * Characters dissolve right in front of the camera, by depth along the view (m): nothing nearer than LENS_FADE_GONE is
 * drawn, and they are whole again from LENS_FADE_FULL. The near plane (0.3 m) then never cuts one open into a hollow
 * shell, whether a wall has pulled the camera in to the player's head or a passer-by brushes the lens. The dissolve is
 * 20 cm deep: over 45 cm (to 0.9 m) a passer-by beside the lens was a screen-door ghost of a head for a stride, and at
 * night, a dark figure's pattern on a lit street behind it, the plainest thing on the screen.
 */
export const LENS_FADE_GONE = 0.42;
export const LENS_FADE_FULL = 0.62;
/**
 * Before that a passer-by is gone as a whole: his middle nearer the lens than LENS_NEAR (m) he fades out over
 * LENS_NEAR_FADE seconds, a few frames, and he is back from LENS_CLEAR on. By depth alone half a face was a screen door
 * and the other half the flat faces of its mesh. (Not the player, whom the camera sees to, nor who speaks to him.)
 */
export const LENS_NEAR = 1.0;
export const LENS_CLEAR = 1.2;
export const LENS_NEAR_FADE = 0.13;
/**
 * How far the shoulder's frame turns from the arm's towards the chest's (heldToParent), and the heights on the upper
 * arm (m, from the shoulder joint down) between which its vertices go from the arm's frame to the shoulder's. Wholly the
 * chest's, the top of an arm raised over the head would fold through itself (two frames half a turn apart blend to
 * nothing); six tenths keeps them at most 108 degrees apart, and a hanging or swinging arm's top all but still.
 */
export const SHOULDER_FOLLOW = 0.6;
export const SHOULDER_BLEND = [-0.11, 0.02] as const;
/** The heights on a forearm or a shin (m, from the elbow or the knee down) over which it bends from the limb above's frame to its own. */
export const JOINT_BLEND = [-0.12, 0] as const;
/** The most a forearm's or a shin's top is turned to the limb above (rad): a hundred degrees of an elbow's or a knee's bend. */
const JOINT_FOLD = (100 * Math.PI) / 180;
/** The share of the light reaching a figure at night that comes back to him from below and from the camera's side (nightBounce). */
const NIGHT_BOUNCE = 0.3;
const NIGHT_FACING = 0.25;
/**
 * The pavement, walls and shop fronts within a few metres of a figure send light back that the city's volume, in cells of
 * 4 m, spreads out: this much more of the light round him on the sides seen, and half of it all over. Without it a dark
 * face or jacket in the shade was a black shape.
 */
const NEAR_FILL = 1.9;
/** A story scene's own light goes on past a figure's edge to the lit side by this much, soft as a big lamp's, and fades out past the pair (m). */
const KEY_WRAP = 0.45;
const KEY_REACH = [4.5, 7] as const;
/** How much lighter cloth and skin are drawn at a grazing angle (fadeNearLens). */
const NAP = 0.14;

/**
 * Makes a character material dissolve near the lens (LENS_FADE_GONE .. LENS_FADE_FULL of depth) through a 4x4 Bayer
 * dither, like the foliage near the camera (props.ts) but by depth, the near plane's own measure. Opaque, so no sorting
 * and no extra draws; shadows come from the default depth material, so a faded player keeps his.
 */
function fadeNearLens(shader: THREE.WebGLProgramParametersWithUniforms): void {
  fadeByInstance(shader);
  // Cloth and skin are a little lighter where they turn away from the eye, as a nap catches the light: a dark jacket
  // keeps its form against a dark street instead of reading as a cut-out. Lit like the rest of it, so it does not glow.
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>
{
  float nap = pow( 1.0 - saturate( dot( normalize( vViewPosition ), normal ) ), 2.5 );
  diffuseColor.rgb += nap * ${NAP.toFixed(2)} * ( vec3( 0.3 ) + diffuseColor.rgb );
}`,
  );
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <clipping_planes_fragment>',
    `#include <clipping_planes_fragment>
if ( vViewPosition.z < ${LENS_FADE_FULL.toFixed(2)} && vInstanceFade < ${(AT_WHEEL - 0.5).toFixed(1)} && lensBayer4( gl_FragCoord.xy ) >= smoothstep( ${LENS_FADE_GONE.toFixed(2)}, ${LENS_FADE_FULL.toFixed(2)}, vViewPosition.z ) ) discard;`,
  );
}

/** One character light. Scale multiplies distance, making a counter lamp smaller than a dialogue light. */
export interface SceneKey {
  readonly at: { readonly value: THREE.Vector3 };
  readonly light: { readonly value: THREE.Color };
  readonly scale: { value: number };
}

/**
 * Light bounced up off the street and the walls round a figure at night: each lamp's, a car's lamps' and the moon's
 * light where the figure stands (as it reaches him, whichever way he faces) comes back off the ground and the walls
 * NIGHT_BOUNCE of it from below and NIGHT_FACING from the side the camera sees, by `night` (0 by day, when the sky's light
 * stands in for it, to 1). Under a lamp a jacket's seams, a belt and a pair of jeans read on a figure's back, as they
 * do in a lit street; in a street no lamp reaches there is only the moon's, and he stays dark. (The back of the player
 * at night, lit from above and from his front, was an unlit slab.) Standard materials only: the software tier lights in
 * the vertices without it.
 */
function nightBounce(shader: THREE.WebGLProgramParametersWithUniforms, night: { value: number }, key: SceneKey): void {
  shader.uniforms.crowdNight = night;
  shader.uniforms.crowdKeyAt = key.at;
  shader.uniforms.crowdKeyLight = key.light;
  shader.uniforms.crowdKeyScale = key.scale;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
uniform float crowdNight;
uniform vec3 crowdKeyAt;
uniform vec3 crowdKeyLight;
uniform float crowdKeyScale;
// The city's light at a figure (canyonLight.ts), with what the things near him send back.
#define GTA7_NEAR_FILL ( 1.0 + ${NEAR_FILL.toFixed(2)} * ( 0.5 + 0.5 * saturate( dot( geometryNormal, geometryViewDir ) ) ) )`)
    // Every light three adds up passes through RE_Direct: it also adds up what reaches the figure.
    .replace(
      '#include <lights_physical_pars_fragment>',
      `#include <lights_physical_pars_fragment>
#define GTA7_ALL_SIDES
#undef RE_Direct
#define RE_Direct( light, position, normal, viewDir, clearcoatNormal, material, reflected ) { RE_Direct_Physical( light, position, normal, viewDir, clearcoatNormal, material, reflected ); crowdLight += light.color; }`,
    )
    .replace('#include <lights_fragment_begin>', 'vec3 crowdLight = vec3( 0.0 );\n#include <lights_fragment_begin>')
    .replace(
      '#include <lights_fragment_maps>',
      `#include <lights_fragment_maps>
if ( crowdKeyLight.r > 0.0 ) {
  // Warm light on people within reach of a conversation or a fixture (Renderer.syncSceneKey).
  vec3 crowdTo = ( viewMatrix * vec4( crowdKeyAt, 1.0 ) ).xyz - geometryPosition;
  float crowdAway = length( crowdTo );
  float crowdLit = saturate( ( dot( geometryNormal, crowdTo / crowdAway ) + ${KEY_WRAP.toFixed(2)} ) / ${(1 + KEY_WRAP).toFixed(2)} );
  float crowdFalloff = 1.0 - smoothstep( ${KEY_REACH[0].toFixed(1)}, ${KEY_REACH[1].toFixed(1)}, crowdAway * crowdKeyScale );
  reflectedLight.directDiffuse += crowdKeyLight * ( crowdLit * crowdFalloff ) * BRDF_Lambert( diffuseColor.rgb );
}
if ( crowdNight > 0.0 ) {
  float crowdBelow = 0.5 - 0.5 * dot( geometryNormal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) );
  float crowdFacing = saturate( dot( geometryNormal, geometryViewDir ) );
  reflectedLight.indirectDiffuse += crowdNight * crowdLight * ( ${NIGHT_BOUNCE.toFixed(2)} * crowdBelow + ${NIGHT_FACING.toFixed(2)} * crowdFacing ) * BRDF_Lambert( diffuseColor.rgb );
}`,
    );
}

/**
 * A character fading in (just come into view) or out (just removed): each instance's `instanceFade` (0..1) keeps that
 * share of its pixels through the same 4x4 Bayer dither, so a fade needs no transparency, sorting or extra draw, and
 * every tier draws it with the program it already has.
 */
function fadeByInstance(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float instanceFade;\nvarying float vInstanceFade;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceFade = instanceFade;');
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying float vInstanceFade;
float lensBayer4( vec2 frag ) {
  const float m[ 16 ] = float[ 16 ]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  ivec2 p = ivec2( mod( floor( frag ), 4.0 ) );
  return ( m[ p.x + p.y * 4 ] + 0.5 ) / 16.0;
}`,
    )
    .replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
if ( vInstanceFade < 1.0 && lensBayer4( gl_FragCoord.xy ) >= vInstanceFade ) discard;`,
    );
}

/**
 * A part with two shapes (the torso and the hips: characterGeometry's `positionB`, `normalB`): each instance is drawn
 * `instanceShape` of the way from the first to the second, so a man and a woman come out of the same batch.
 */
function shapeByInstance(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float instanceShape;\nattribute vec3 positionB;\nattribute vec3 normalB;')
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mix( objectNormal, normalB, instanceShape );')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = mix( transformed, positionB, instanceShape );');
}

/**
 * The top of a limb held to the frame it hangs from: each instance carries a second frame, `instanceParent` (three rows
 * of an affine matrix), and its vertices are drawn in a blend of the two, wholly in the second at the top of the limb
 * and wholly in its own from `range[0]` down, as skin is drawn over two bones.
 *
 * An upper arm's (or a short sleeve's) second frame is its shoulder's: at its joint, turned SHOULDER_FOLLOW of the way
 * from the arm's to the chest's, so its ball stays sunk in the shoulder however the arm swings or is raised and the
 * sleeve starts below the shoulder line in every pose. (Its rounded end turned with the arm stood out over the shoulder
 * line like a robot's joint; a cap over it on the chest's frame read as two square pads from behind.) A forearm's and a
 * shin's is the upper arm's or the thigh's at the elbow or the knee: their tops meet the limb above ring for ring and
 * bend over JOINT_BLEND below it, so a bent elbow or knee is one surface lit as one, not two balls in one place, one
 * facing up and one down, with a seam between their shades.
 */
function heldToParent(shader: THREE.WebGLProgramParametersWithUniforms, range: readonly [number, number]): void {
  const swap = (chunk: string) => chunk.replaceAll('instanceMatrix', 'crowdArm');
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
attribute vec4 instanceParent0;
attribute vec4 instanceParent1;
attribute vec4 instanceParent2;
mat4 crowdHeld() {
  float w = smoothstep( ${range[0].toFixed(3)}, ${range[1].toFixed(3)}, position.y );
  mat4 p = mat4(
    instanceParent0.x, instanceParent1.x, instanceParent2.x, 0.0,
    instanceParent0.y, instanceParent1.y, instanceParent2.y, 0.0,
    instanceParent0.z, instanceParent1.z, instanceParent2.z, 0.0,
    instanceParent0.w, instanceParent1.w, instanceParent2.w, 1.0 );
  return instanceMatrix + ( p - instanceMatrix ) * w;
}`,
    )
    .replace('void main() {', 'void main() {\n\tmat4 crowdArm = crowdHeld();')
    .replace('#include <defaultnormal_vertex>', swap(THREE.ShaderChunk.defaultnormal_vertex)
      // (A blend of two frames is no rotation: keep its columns from dividing by nothing.)
      .replace('transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );', 'transformedNormal /= max( vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) ), vec3( 1e-6 ) );'))
    .replace('#include <project_vertex>', swap(THREE.ShaderChunk.project_vertex))
    .replace('#include <worldpos_vertex>', swap(THREE.ShaderChunk.worldpos_vertex));
}

/**
 * The hands, one geometry for both: the right one is drawn mirrored (a negative scale across), which turns its faces
 * inside out to the rasteriser. Drawn from both sides, a mirrored instance's faces count as its front, its normals
 * the right way out (three's instanced normal transform mirrors them with the hand).
 */
function mirroredHand(shader: THREE.WebGLProgramParametersWithUniforms): void {
  // The software tier lights in the vertices, and a double-sided surface there takes the sun on either face; the
  // hands' normals are the right way out on both (three's instanced normal mirrors them with the hand), so they take
  // it on the face towards the sun only, not lit through from behind.
  shader.vertexShader = shader.vertexShader.replace('softSun = abs(softSun);', '');
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vMirror;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMirror = sign( determinant( mat3( instanceMatrix ) ) );');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vMirror;')
    .replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = ( gl_FrontFacing ? 1.0 : - 1.0 ) * vMirror;'),
    );
}

/**
 * The characters' shadow: three's depth material with the same per-instance fade (dithered in the shadow map), and no
 * lens fade, so a player dissolved by the camera keeps his shadow. `shaped`: for a part with two shapes.
 */
function characterDepthMaterial(shaped = false, held: readonly [number, number] | null = null, kinds = false): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (shader) => {
    fadeByInstance(shader);
    if (shaped) shapeByInstance(shader);
    if (held) heldToParent(shader, held);
    if (kinds) onlyItsKind(shader);
  };
  m.customProgramCacheKey = () => `crowd-depth:${shaped}:${held}:${kinds}`;
  return m;
}

/**
 * The far figure (characterGeometry's farFigure): someone less than FAR_PIXELS tall on screen is drawn as it, 888
 * triangles in one batch for the whole crowd and its shadow, in place of his 3,400 or more in twenty-odd. At 60 pixels
 * a pixel is three centimetres of him, finer than any seam, button or face the near figure has: on High at 1600 x 900
 * (a 900-pixel drawing buffer, the foot camera's 68-degree lens) that is 20 m off, where a busy street has nine in ten
 * of its people. Medium and Low bring it in sooner, at 78 and 90 pixels (13 m on Medium's 765-pixel buffer, 9 m on
 * Low's 603), which takes two thirds of a busy street's crowd's triangles on Medium from either camera; further off
 * through a narrower lens (aiming, a scope) and nearer through a wider one (a fast car's).
 * Height is measured as he stands (FIGURE_TALL, times his own), by depth along the view; someone off to the side or
 * behind the camera by his distance times the cosine of the frame's corner, so turning the camera never shows a far
 * figure large. He goes far under FAR_PIXELS and comes back over FAR_PIXELS x FAR_BACK, and changes over FAR_FADE
 * seconds through the fade's dither, the far figure taking the pixels the near one leaves.
 */
export const FAR_PIXELS: Readonly<Record<QualityTier, number>> = { high: 60, medium: 78, low: 90 };
export const FAR_BACK = 1.15;
export const FAR_FADE = 0.3;
const FIGURE_TALL = 1.85;
/**
 * Someone is posed only if he or his shadow could show (CrowdView.inSight): within this many metres (times his height)
 * of the camera's view, his arms and what he holds included, and his shadow out to this far from his feet (a low sun's
 * shadow of a man 1.85 m tall reaches 20 m at 5 degrees up).
 */
const POSE_MARGIN = 1.3;
const SHADOW_REACH = 25;
/** A beard's share of the far figure's jaw in the hair's colour, by the beard (characterPaint's FACE: none, stubble, a moustache, a short beard, a goatee). */
const BEARD_SHARE = [0, 0.33, 0.15, 0.85, 0.45];
/** Texels a far person takes in the bones' texture: three rows a bone, a colour a slot, and one of flags (66). */
const FAR_COLOURS = FAR_BONES * 3;
const FAR_FLAGS = FAR_COLOURS + FAR_SLOTS;
const FAR_TEXELS = FAR_FLAGS + 1;
/**
 * The texture's rows hold FAR_PER_ROW people each (1,056 texels wide), so the people drawn go up in a few rows of
 * texels a frame (three's texture update ranges are a row each) rather than all 240 people's.
 */
const FAR_PER_ROW = 16;
const FAR_WIDTH = FAR_TEXELS * FAR_PER_ROW;

/**
 * The far figure's own shader: each vertex in its bone's frame for the person (`farBones`, a texture of a row of
 * FAR_TEXELS per instance: three rows of an affine matrix a bone, a colour a slot, flags), the woman's shape blended in
 * by `instanceShape`, coloured by its slot, and long hair collapsed on whoever wears none. It is drawn through the fade's
 * dither from `instanceNear` to `instanceFade`: the share of the person's pixels the near figure does not draw.
 */
function farShader(shader: THREE.WebGLProgramParametersWithUniforms, bones: THREE.DataTexture): void {
  shader.uniforms.farBones = { value: bones };
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
uniform highp sampler2D farBones;
attribute float farBone;
attribute float farSlot;
attribute float farShow;
attribute vec3 positionB;
attribute vec3 normalB;
attribute float instanceShape;
attribute float instanceNear;
varying float vFarNear;
vec4 farTexel( int i ) {
  int t = gl_InstanceID * ${FAR_TEXELS} + i;
  return texelFetch( farBones, ivec2( t % ${FAR_WIDTH}, t / ${FAR_WIDTH} ), 0 );
}`,
    )
    .replace(
      'void main() {',
      `void main() {
	int farB = int( farBone + 0.5 ) * 3;
	vec4 farR0 = farTexel( farB );
	vec4 farR1 = farTexel( farB + 1 );
	vec4 farR2 = farTexel( farB + 2 );
	mat3 farM = mat3( farR0.x, farR1.x, farR2.x, farR0.y, farR1.y, farR2.y, farR0.z, farR1.z, farR2.z );
	bool farShown = farShow < 0.5 || farTexel( ${FAR_FLAGS} )[ int( farShow - 0.5 ) ] > 0.5;
	vFarNear = instanceNear;`,
    )
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
objectNormal = mix( objectNormal, normalB, instanceShape );
{
  // (A bone nobody's part was put in is all zeros: its pieces are collapsed and lit straight up, never divided by nothing.)
  vec3 s = vec3( dot( farM[ 0 ], farM[ 0 ] ), dot( farM[ 1 ], farM[ 1 ] ), dot( farM[ 2 ], farM[ 2 ] ) );
  objectNormal = s.x * s.y * s.z > 1e-12 ? farM * ( objectNormal / s ) : vec3( 0.0, 1.0, 0.0 );
}`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
transformed = mix( transformed, positionB, instanceShape );
{
  vec4 p = vec4( transformed, 1.0 );
  transformed = farShown ? vec3( dot( farR0, p ), dot( farR1, p ), dot( farR2, p ) ) : vec3( 0.0 );
}`,
    )
    .replace('#include <color_vertex>', `#include <color_vertex>
vColor.rgb *= farTexel( ${FAR_COLOURS} + int( farSlot + 0.5 ) ).rgb;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vFarNear;')
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( lensBayer4( gl_FragCoord.xy ) < vFarNear ) discard;');
}

/** The far figures' per-instance attributes. */
const FAR_ATTRIBUTES = ['instanceFade', 'instanceNear', 'instanceShape'] as const;

/** The crowd's far figures (farShader): their batch, how many are drawn, and per instance its texture row, fades and shape. */
interface FarFigures {
  mesh: THREE.Mesh;
  geometry: THREE.InstancedBufferGeometry;
  n: number;
  bones: THREE.DataTexture;
  data: Float32Array;
  fade: Float32Array;
  near: Float32Array;
  shape: Float32Array;
}

/** A character coming into view fades in over this long (s); one removed in view fades out over PED_FADE_OUT. */
export const PED_FADE_IN = 0.5;
export const PED_FADE_OUT = 0.6;

const FIRST_DRAWN_LOG = 400;

/** Per character drawn: its fade (0..1), whether it is fading out after removal, and the frame it was last drawn. */
interface Fade {
  f: number;
  out: boolean;
  frame: number;
  /** Last drawn on foot (a rider removed with his car does not linger). */
  foot: boolean;
  /** How far he is drawn as the far figure (0 near, 1 far: FAR_PIXELS), and whether that has been worked out yet. */
  far: number;
  farKnown: boolean;
  /** How much of him is left with the lens right before him (1 all: LENS_NEAR; -1 not worked out yet), and whether he is going. */
  lens: number;
  touches: boolean;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

interface Part {
  mesh: THREE.InstancedMesh;
  n: number;
  /** For a part with two shapes: each instance's share of the second (see shapeByInstance). */
  shape?: Float32Array;
  /** For a painted part (characterPaint): each instance's second colour (linear rgb) and style. */
  trim?: Float32Array;
  style?: Float32Array;
  /** The near figure's part it is, for a body part (the far figure's bones and colours are filled by name). */
  name?: PartName;
  /** For a part held to the frame above it (heldToParent): each instance's second frame, three rows of four. */
  parent?: [Float32Array, Float32Array, Float32Array];
}

type PartName = CharacterPartName;

/** The parts whose tops are held to the frame above them (heldToParent), and over what heights. */
const PARENTED: Partial<Record<PartName, readonly [number, number]>> = { upperArm: SHOULDER_BLEND, sleeve: SHOULDER_BLEND, forearm: JOINT_BLEND, shin: JOINT_BLEND };

/** Per-character smoothing between poses. */
interface Anim {
  /** Water stroke phase in pairs of arm entries and the blend from upright sculling to prone crawl. */
  stroke: number;
  crawl: number;
  /** Seconds since the hips crossed the surface and downward speed at the end of a cliff dive. */
  plunge?: { t: number; speed: number };
  water?: SwimContacts;
  /** 0 upright .. 1 lying (knocked down or dead). */
  lie: number;
  /** 0 standing .. 1 stepping with the gait. */
  walk: number;
  /** 0 on the ground .. 1 airborne (knees tucked). */
  air: number;
  /** 0 .. 1: how far he has settled into standing about (the breath, the sway and the glance come and go with it). */
  ease: number;
  /** Frame the character was last drawn. */
  frame: number;
  /** His heading as last drawn, and the rate it turns at (rad/s, smoothed). */
  yaw: number;
  turn: number;
  /** How fast `walk` is changing (1/s): setting off or stopping, not a steady crawl. */
  shift: number;
  /** The foot stepping into or out of his stance (0 left, 1 right), -1 between steps. */
  stepper: number;
  /**
   * 0 .. 1: how far what the renderer adds to his trunk (the stance, the lean into a turn, his carriage) is drawn. Off at
   * once when he takes a gun in hand (it is held where the simulation has his chest), back over a few frames after.
   */
  loose: number;
  /** Each foot's hold on the ground (gait.ts), left first. */
  feet: [Foothold, Foothold];
  /**
   * The gait phase he was last drawn at as he has it (a client's snapshots set it back into 0 .. 2 pi, and correct it),
   * and as his feet count it, never wrapped; where he was then (x, z) and how fast he was going; and the frame he was
   * last drawn standing on his feet (-1: not yet).
   */
  raw: number;
  phase: number;
  px: number;
  pz: number;
  speed: number;
  held: number;
  /** His feet were going to where he stands (the simulation had him standing still), not where the gait has them. */
  still: boolean;
  /** 0 .. 1: how far someone killed on a bench has slumped over his knees (onBench). */
  slump: number;
  /** Until when his fists stay up after a blow (`time`). */
  guard: number;
  /** How far forward (m) someone helping has gone down to whoever lies before him: the simulation stands him out of arm's reach. */
  kneel: number;
  /** Ease the cook out of stirring and the diners out of eating while they talk. */
  mealPause?: number;
}

type P3 = { readonly x: number; readonly y: number; readonly z: number };

// Scratch objects: one character is posed at a time, and each object has one job.
const V = () => new THREE.Vector3();
/** Working values of CrowdView.onBike. */
const B = {
  base: new THREE.Matrix4(), lean: new THREE.Matrix4(), leanQ: new THREE.Quaternion(), ahead: new THREE.Matrix4(),
  pose: makeRidePose(), hip: V(), rot: new THREE.Quaternion(), foot: V(), down: V(), key: V(),
  swing: {} as Swing,
};
const S = {
  mouth: { open: 0, wide: 0 },
  /** Instance matrix being written. */
  inst: new THREE.Matrix4(),
  /** Body frame rotation of the character being posed (chest, lying or seat frame). */
  body: new THREE.Matrix4(),
  /** Vehicle body frame and its rotation (seated characters). */
  frame: new THREE.Matrix4(),
  vrot: new THREE.Matrix4(),
  kick: { thigh: 0, knee: 0, spread: 0, ankle: 0 },
  /** Temporary rotations inside helpers. */
  rot: new THREE.Matrix4(),
  rot2: new THREE.Matrix4(),
  /** Drawn weapon matrix. */
  weapon: new THREE.Matrix4(),
  /** The move from the simulation's chest to the drawn one (carried). */
  carry: new THREE.Matrix4(),
  carry2: new THREE.Matrix4(),
  q: new THREE.Quaternion(),
  handNow: V(),
  ahead: V(),
  worn: new THREE.Matrix4(),
  setQ: new THREE.Quaternion(),
  cigThere: new THREE.Quaternion(),
  cigNow: new THREE.Quaternion(),
  cigAt: new THREE.Matrix4(),
  e: new THREE.Euler(0, 0, 0, 'YXZ'),
  sc: V(),
  // Joints of the character being posed.
  pelvis: V(),
  neck: V(),
  hipL: V(),
  hipR: V(),
  shL: V(),
  shR: V(),
  knee: V(),
  ankle: V(),
  elbow: V(),
  hand: V(),
  wrist: V(),
  // Axes: body frame, hips, vehicle.
  left: V(),
  up: V(),
  fwd: V(),
  hipLeft: V(),
  vleft: V(),
  vup: V(),
  vfwd: V(),
  // Arm targets and IK pole.
  targetL: V(),
  targetR: V(),
  pole: V(),
  // Limb directions and bone basis.
  d1: V(),
  d2: V(),
  bx: V(),
  by: V(),
  bz: V(),
  // Grips worked out on the way (poseAvatar).
  gripL: { q: new THREE.Quaternion(), wrist: V(), pose: HAND.grip } as Grip,
  gripR: { q: new THREE.Quaternion(), wrist: V(), pose: HAND.grip } as Grip,
  holdEnd2: V(),
  // The right hand and elbow as last posed, for a bat, knife or throwable held in it.
  heldHand: V(),
  heldElbow: V(),
  // The camera's view, its matrix and a figure and the end of his shadow being tested against it (CrowdView.inSight).
  sight: new THREE.Frustum(),
  sightM: new THREE.Matrix4(),
  sightA: V(),
  sightB: V(),
  // A skirt's frame, the knees and the hips it hangs from (CrowdView.putSkirt).
  skirt: new THREE.Matrix4(),
  skirtL: V(),
  skirtR: V(),
  skirtMid: V(),
  skirtAt: V(),
  // A far figure's right hand, unmirrored (CrowdView.toFar).
  farHand: new THREE.Matrix4(),
  // The shoulder frame an upper arm's top is held in (CrowdView.shoulderFrame).
  held: new THREE.Matrix4(),
  heldAt: V(),
  heldScale: V(),
  heldTurn: new THREE.Quaternion(),
  heldOwn: new THREE.Quaternion(),
  // Guns: his hip frame, the ease's poses, the off hand's target and the magazine's offset in the weapon frame, the
  // hip pouch, the action and the shudder, and the keys of a reload's path.
  hip: new THREE.Matrix4(),
  inv: new THREE.Matrix4(),
  qa: new THREE.Quaternion(),
  qb: new THREE.Quaternion(),
  pa: V(),
  pc: V(),
  pd: V(),
  d3: V(),
  pb: V(),
  one: V(),
  off: V(),
  mag: V(),
  pouch: V(),
  act: { back: 0, up: 0 } as Action,
  shake: { yaw: 0, roll: 0 },
  keys: Array.from({ length: 10 }, V),
  // Held things: the hand's target and the thing's direction, the chest, a spare point.
  hold: V(),
  holdDir: V(),
  holdEnd: V(),
  hold2: V(),
  chest: V(),
};

const ik = makeTwoBone();
/** The legs being posed: the hip frame, each planted foot drawn on its hold, and per foot (left first) how far its swing
 * went this frame, the shoe's yaw the gait gives it, whether the gait has it on the ground and how much it wants a step. */
const HF: HipFrame = { x: 0, y: 0, z: 0, c: 1, s: 0 };
/** Two shoes' soles as rectangles on the ground (hip frame x, z of each corner in turn), for passBy. */
const SOLE_A = new Float64Array(8);
const SOLE_B = new Float64Array(8);

/** Length of (x, z) (Math.hypot boxes its arguments in the slower tiers). */
function flat(x: number, z: number): number {
  return Math.sqrt(x * x + z * z);
}

/** The sole of a shoe with its ankle over (x, z) (hip frame), turned `yaw` from the hips, as a rectangle's corners. */
function sole(x: number, z: number, yaw: number, s: number, out: Float64Array): void {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const back = -SKELETON.heel * s;
  const front = SKELETON.toe * s;
  for (let k = 0; k < 4; k++) {
    const along = k < 2 ? back : front;
    const across = k === 0 || k === 3 ? -SHOE_HALF : SHOE_HALF;
    out[2 * k] = x + fx * along + fz * across;
    out[2 * k + 1] = z + fz * along - fx * across;
  }
}

/** How deep two rectangles (sole) overlap (m) along the axis that parts them most easily; 0 apart. */
function overlap(a: Float64Array, b: Float64Array): number {
  let least = Infinity;
  for (let n = 0; n < 2; n++) {
    const poly = n === 0 ? a : b;
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      let nx = -(poly[2 * j + 1]! - poly[2 * k + 1]!);
      let nz = poly[2 * j]! - poly[2 * k]!;
      const l = Math.sqrt(nx * nx + nz * nz);
      nx /= l;
      nz /= l;
      let a0 = Infinity;
      let a1 = -Infinity;
      let b0 = Infinity;
      let b1 = -Infinity;
      for (let m = 0; m < 4; m++) {
        const pa = a[2 * m]! * nx + a[2 * m + 1]! * nz;
        const pb = b[2 * m]! * nx + b[2 * m + 1]! * nz;
        a0 = Math.min(a0, pa);
        a1 = Math.max(a1, pa);
        b0 = Math.min(b0, pb);
        b1 = Math.max(b1, pb);
      }
      const o = Math.min(a1, b1) - Math.max(a0, b0);
      if (o <= 0) return 0;
      least = Math.min(least, o);
    }
  }
  return least;
}
const HELD = [makeFootTarget(), makeFootTarget()] as const;
const SWUNG = new Float64Array(2);
const GAIT_YAW = new Float64Array(2);
const GROUNDED = [false, false];
const WANT = new Float64Array(2);
/** Per foot: set over the ground under it this frame (overGround). */
const LAID = [false, false];
/** Per foot: the gait lifted it this frame, and where the gait (and the stance) had it as it left the ground. */
const LIFTED = [false, false];
const LIFT_OFF = [makeFootTarget(), makeFootTarget()] as const;

/** Packed colours converted to the working colour space once (setHex does it with three pow calls). */
const colors = new Map<number, THREE.Color>();
function colorOf(hex: number): THREE.Color {
  let c = colors.get(hex);
  if (!c) {
    c = new THREE.Color(hex);
    colors.set(hex, c);
  }
  return c;
}

/** Deterministic per-character variation in 0..1. */
function seeded(id: number, salt: number): number {
  const x = Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * What someone wears, beyond the colours the simulation gives him: sleeves to the wrist or to above the elbow, trousers
 * or shorts. By his id, so it is his for as long as he is in the world, and it draws nothing from the simulation's
 * random stream. The law and the player are always covered; it is a warm town, and half of the rest are not.
 */
/** Whether `c` is drawn as a woman: as the simulation has it (isWoman), which the voice of a shout follows too. */
function woman(c: Character, local: boolean): boolean {
  return !local && isWoman(c);
}

/**
 * How someone stands and walks, by his id (GaitStyle, and his stance): which leg he rests his weight on (1 left, -1
 * right), how far apart his feet stand (m, beyond his hips) and how far he puts the free one forward (m), how far his
 * toes turn out standing (rad), his elbows' bend hanging (rad), and how far he leans (rad, unarmed). A woman steps
 * nearer the line under her hips; nobody's feet come so near it that the shoes would touch passing (0.08 m either side).
 */
interface Style extends GaitStyle {
  support: number;
  apart: number;
  free: number;
  toe: number;
  hang: number;
  slouch: number;
}

function styleOf(c: Character, local: boolean, out: Style): Style {
  const id = c.id;
  const s = c.appearance.height;
  const she = woman(c, local);
  out.swing = (she ? 0.85 : 0.9) + 0.35 * seeded(id, 43);
  out.elbow = 0.25 * (seeded(id, 44) - 0.4);
  const hx = hipSpread(c.appearance.build);
  out.width = Math.max(STEP_CLEAR / hx, (she ? 0.7 : 0.8) + 0.15 * seeded(id, 47));
  out.support = seeded(id, 40) < 0.5 ? 1 : -1;
  out.apart = (she ? 0.005 : 0.015) + 0.025 * seeded(id, 47);
  // The free foot forward, but no further than keeps its toe inside his collision circle (Character.radius, 0.35 m)
  // for the broadest of builds: the shoe is SHOE_HALF wide either side whatever his height, and its toe reaches
  // SKELETON.toe x height ahead of the ankle.
  const side = hx + out.apart + SHOE_HALF;
  const room = Math.sqrt(Math.max(0, FOOT_REACH * FOOT_REACH - side * side)) - SKELETON.toe * s;
  out.free = Math.min((0.035 + 0.045 * seeded(id, 41)) * s, room);
  out.toe = (she ? 0.06 : 0.1) + 0.12 * seeded(id, 42);
  out.hang = 0.15 + 0.3 * seeded(id, 44);
  out.slouch = 0.07 * (seeded(id, 45) - 0.5);
  return out;
}

/**
 * Standing on one leg: the other hip joint sits this far lower (m, height 1), so that knee bends 15 to 20 degrees with
 * its foot set forward, while the leg he stands on stays straight under him (standing, a hip joint is within a
 * millimetre of the leg's reach: a foot set forward without it would leave the ground). The joint sinks into the hips
 * as drawn; only someone at rest with nothing in his hands also moves them, this far over the leg he stands on and
 * half the drop down.
 */
const STAND_SHIFT = 0.045;
const STAND_DROP = 0.02;
/**
 * The shoe's half-width (m, characterGeometry's sole: it does not scale with height); a walking foot's centre keeps
 * STEP_CLEAR from the line under his hips so two shoes never touch passing; a standing foot's toe stays within
 * FOOT_REACH of his centre (inside the 0.35 m collision circle, with room for the toe's turn out).
 */
const SHOE_HALF = 0.075;
const STEP_CLEAR = SHOE_HALF + 0.005;
const FOOT_REACH = 0.34;

function shortSleeved(c: Character, local: boolean): boolean {
  if (local || c.role === 'player' || c.role === 'swat' || c.appearance.wear === 'suit') return false;
  return seeded(c.id, 31) < (c.role === 'cop' ? 0.4 : 0.55);
}

function inShorts(c: Character, local: boolean): boolean {
  if (local || c.role === 'player' || c.isLaw || c.appearance.wear) return false;
  return seeded(c.id, 32) < 0.24;
}

/**
 * What someone wears beyond the simulation's colours (characterPaint's styles), by his id: the top (0 a tee, 1 a V neck,
 * 2 a shirt, 3 a uniform shirt, 4 a jacket open over a shirt) and its second colour (the skin in a V, the shirt under a
 * jacket), a jacket zipped or buttoned, a top worn over the belt or tucked in, a shirt's or jacket's collar, a belt
 * (its colour, or 0 for none), jeans, and shoes and their soles. The player wears his zipped jacket over a pale shirt,
 * jeans and a belt; the law its uniform, a black belt and boots.
 */
interface Dress {
  top: number;
  inner: number;
  zip: boolean;
  untucked: boolean;
  collar: boolean;
  belt: number;
  jeans: boolean;
  shoe: number;
  sole: number;
  /** A suit's tie under a jacket: 0 none, else which (characterPaint's TOP). */
  tie: number;
  /** A skirt (1, in the trousers' colour) or a dress (2, the top's), over bare legs; 0 trousers or shorts. */
  skirt: number;
  /** What is carried: 0 nothing, 1 a backpack, 2 a bag on the left hip from the right shoulder; and its colour. */
  carry: number;
  bag: number;
}

/** Ties: red, navy, charcoal, mustard (characterPaint's TOP draws them by number). Bags: black, navy, olive, tan, red. */
const TIES = 4;
const BAGS = [0x18191b, 0x1d2a44, 0x4a4f2c, 0x8a6a42, 0x7d2520];
/** A suit's shirt, under its jacket. */
const SUIT_SHIRT = 0xe8e6df;

/** Belts: dark brown, black, tan. */
const BELTS = [0x2e1f15, 0x141414, 0x6e4c2c];
/** Shoes and their soles: white trainers, dark trainers with white soles, black and brown leather, canvas in red. */
const SHOES: ReadonlyArray<readonly [number, number, number]> = [
  [0.3, 0xe6e6e1, 0xf0f0ec], [0.25, 0x272d34, 0xe4e4e2], [0.22, 0x19191b, 0x2b2622], [0.15, 0x5b3b23, 0x2b2622], [0.08, 0x9c2b25, 0xeeeeea],
];
/** Pants colours drawn as denim, which takes the stitching of jeans on some (sim/appearance.ts PANTS). */
const DENIM = new Set([0x2c3e50, 0x34495e, 0x2e4053, 0x154360]);

/**
 * Who wears glasses, by seeded(id, 24): over GLASSES_FROM a pair with clear lenses (about 18 in a hundred), between it and
 * SUNGLASSES_FROM sunglasses, by day only (about 11 more); and their frames' colours: black, tortoiseshell, steel and navy
 * (sunglasses' black or steel).
 */
const GLASSES_FROM = 0.79;
const SUNGLASSES_FROM = 0.72;
const FRAMES = [0x1c1c1e, 0x4a2f1d, 0x8b8e92, 0x23283d];

/** The player's jacket hem: its lower edge 10 cm over the hip joints, above the belt, and 0.55 of a hem's height. */
const PLAYER_HEM = { y: 0.1, k: 0.55 } as const;

/**
 * A man's beard, by his id (characterPaint's FACE, vStyle.x): none for most, stubble, a moustache, a short beard or
 * a goatee. The player has stubble.
 */
function beardOf(c: Character): number {
  if (c.role === 'player') return 1;
  const id = c.id;
  const b = seeded(id, 59);
  return b < 0.55 ? 0 : b < 0.7 ? 1 : b < 0.8 ? 2 : b < 0.92 ? 3 : 4;
}

function dressOf(c: Character, out: Dress): Dress {
  const id = c.id;
  if (c.role === 'player') {
    Object.assign(out, { top: 4, inner: 0xc8c7bc, zip: true, untucked: true, collar: true, belt: BELTS[0]!, jeans: true, shoe: 0x272d34, sole: 0xe4e4e2, tie: 0, skirt: 0, carry: 0, bag: 0 });
    return out;
  }
  if (c.isLaw || c.appearance.wear === 'guard') {
    Object.assign(out, { top: 3, inner: 0, zip: false, untucked: false, collar: true, belt: BELTS[1]!, jeans: false, shoe: 0x141518, sole: 0x141518, tie: 0, skirt: 0, carry: 0, bag: 0 });
    return out;
  }
  const { wear } = c.appearance;
  if (wear) {
    // At work in the bank: a jacket buttoned over a shirt and a tie, or a shirt tucked in.
    const suit = wear === 'suit';
    Object.assign(out, { top: suit ? 4 : 2, inner: suit ? SUIT_SHIRT : 0x283b48, zip: false, untucked: suit, collar: true, belt: BELTS[1]!, jeans: false, shoe: 0x19191b, sole: 0x2b2622, tie: suit ? 1 + Math.floor(seeded(id, 65) * TIES) : 0, skirt: 0, carry: 0, bag: 0 });
    return out;
  }
  const short = shortSleeved(c, false);
  const t = seeded(id, 50);
  out.top = !short && seeded(id, 21) > 0.55 ? 4 : t < 0.5 ? 0 : t < 0.75 ? 1 : 2;
  // A hoodie on some in long sleeves; a suit (a jacket buttoned over a pale shirt and a tie) on a third of the jackets.
  if (!short && out.top !== 4 && seeded(id, 64) < 0.3) out.top = 5;
  out.tie = out.top === 4 && seeded(id, 61) < 0.35 ? 1 + Math.floor(seeded(id, 65) * TIES) : 0;
  out.inner = out.tie ? SUIT_SHIRT : out.top === 1 ? c.appearance.skin : seeded(id, 22) > 0.5 ? 0xe1ddd0 : 0x283b48;
  out.zip = !out.tie && seeded(id, 51) < 0.5;
  out.untucked = out.top === 4 || out.top === 5 || seeded(id, 52) < (out.top === 2 ? 0.35 : 0.65);
  out.collar = out.top === 2 || out.top === 4;
  out.belt = seeded(id, 53) < 0.7 ? BELTS[Math.floor(seeded(id, 54) * BELTS.length)]! : 0;
  // A skirt or a dress on some women, over bare legs: a dress is the top's colour down to the hem, and no belt.
  const k62 = seeded(id, 62);
  out.skirt = isWoman(c) && c.role === 'civilian' && !inShorts(c, false) ? (k62 < 0.2 ? 1 : k62 < 0.3 ? 2 : 0) : 0;
  if (out.skirt) {
    out.untucked = false;
    if (out.skirt === 2) {
      out.top = out.top === 1 ? 1 : 0;
      out.collar = false;
      out.belt = 0;
    }
  }
  // A backpack or a bag on some.
  const k63 = seeded(id, 63);
  out.carry = c.role === 'civilian' ? (k63 < 0.12 ? 1 : k63 < 0.22 ? 2 : 0) : 0;
  out.bag = BAGS[Math.floor(seeded(id, 66) * BAGS.length)]!;
  out.jeans = DENIM.has(c.appearance.pants) && seeded(id, 55) < 0.75;
  let k = seeded(id, 56);
  let shoe = SHOES[SHOES.length - 1]!;
  for (const s of SHOES) {
    if (k < s[0]) {
      shoe = s;
      break;
    }
    k -= s[0];
  }
  out.shoe = shoe[1];
  out.sole = shoe[2];
  return out;
}

/**
 * Whether `c`'s right (or left) hand is drawn closed round something: the wheel or the bars he rides with, a gun (the
 * left hand too on one held in both), a bat, a knife, a phone, a punch or a guard, a door's handle. Open otherwise:
 * hanging, swinging, up in surrender or for a cab, in a passenger's lap. The same cases the poses reach for them in
 * (CrowdView.upright, seated, riding, swim); `w` is the weapon pose upright() has just made.
 */
function gripping(c: Character, right: boolean, w: WeaponPose, phone: boolean): boolean {
  const weapon = c.inventory.current;
  const gun = isGun(weapon);
  if (c.state === 'inVehicle') {
    const v = c.vehicle;
    if (!v) return false;
    // A shooter's hand on his side holds the gun out of his window.
    const shooting = weapon !== 'fists' && c.shotTimer > 0 && (seatSide(c.seat) > 0) !== right;
    if (v.spec.class !== 'car') return true;
    return c.seat === 0 || shooting;
  }
  if (c.state === 'swimming') return right && gun && (c.aiming || c.shotTimer > 0);
  if (c.state === 'dead' || c.state === 'knocked') return false;
  const cower = c.brain?.mode === 'cower' && c.state === 'normal' && !(c.staggerTimer > 0);
  if (cower) return false;
  if (c.state === 'entering') return right;
  if (gun) return right || w.twoHands;
  if (c.punchTimer > 0 || aimed(c)) return true;
  return right && (weapon !== 'fists' || phone);
}

/** Whether `c` wears a skirt or a dress (dressOf): the same cases, read without the rest of what he wears. */
function skirtOf(c: Character): boolean {
  return c.role === 'civilian' && isWoman(c) && !inShorts(c, false) && seeded(c.id, 62) < 0.3;
}

/** Smoothstep of t over 0..1. */
const ease01 = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

/**
 * Moves `out` along the path through `ps` at fractions `fs` (ascending, from 0 to 1), eased between keys, to where
 * it is at `f`.
 */
function along(f: number, fs: readonly number[], ps: readonly THREE.Vector3[], out: THREE.Vector3): THREE.Vector3 {
  // (`ps` may be longer than `fs`: only its first fs.length keys are the path.)
  for (let i = 1; i < fs.length; i++) {
    if (f <= fs[i]! || i === fs.length - 1) return out.copy(ps[i - 1]!).lerp(ps[i]!, ease01((f - fs[i - 1]!) / Math.max(1e-6, fs[i]! - fs[i - 1]!)));
  }
  return out.copy(ps[fs.length - 1]!);
}

/** A magazine-fed gun's reload (smg, rifle, sniper): to the magazine, out, to the pouch, back, in, the cocking handle, home. */
const MAG_RELOAD = [0, 0.12, 0.24, 0.42, 0.52, 0.7, 0.8, 0.88, 0.94, 1] as const;
/** A pistol's: under the grip as the magazine drops, to the pouch, back and up into the grip, over the slide and rack it. */
const PISTOL_RELOAD = [0, 0.15, 0.35, 0.45, 0.65, 0.76, 0.84, 1] as const;
/** The launcher's: to the pouch for a rocket, behind the tube, push it in, back to the foregrip. */
const ROCKET_RELOAD = [0, 0.25, 0.35, 0.6, 0.8, 1] as const;

/** A knocked-down scanned body starts to get up this long (s) before the simulation has him on his feet. */
const UP_BEFORE = 0.7;
/** The eye over the barrel's line, looking along the sights of a shouldered gun (m). */
const SIGHT_UP = 0.075;
/** Faces turn to what they look at for those at least this tall on screen (pixels), and to the player within this far (m). */
const LOOK_PIXELS = 90;
const LOOK_NEAR = 6;
const STARE_NEAR = 13;
/** A punch lasts this long (s; Character.punchTimer). */
const PUNCH_TIME = 0.32;
/** His fists stay up this long after a blow (s). */
const GUARD_FOR = 1.1;
/** Fists come down as he runs, but not as a shove sends him back just as fast. */
export const runsOff = (c: Character): boolean => c.vel.x * Math.sin(c.heading) + c.vel.z * Math.cos(c.heading) >= 2.5;
/** A player hit with a fist has them up this long (s). */
const BOXED_FOR = 3;
/** A rod in the right fist, along its +y; a phone at the ear, and one being read (the phone's length its y, its face its z). */
const AT0 = new THREE.Vector3();
const ROD = gripAt(1, AT0, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), HAND.grip);
const PHONE_READ = gripAt(1, new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(0.5, 0.86, 0), new THREE.Vector3(-0.86, 0.5, 0), HAND.text, undefined, 0.1, 0.03);

/** How long (s) somebody on his way has his eyes on one thing, or on nothing. */
const GLANCE = 2.6;
/** What a docker does by turns, and for how long (s): the places are those of Moves.work. */
const TASK = { crate: 0, paper: 1, stretch: 2, bar: 3 } as const;
const WORK: ReadonlyArray<readonly [number, number]> = [[TASK.bar, 6.2], [TASK.crate, 11], [TASK.bar, 6.2], [TASK.stretch, 6.6], [TASK.paper, 14], [TASK.crate, 11]];
/** A sheet of paper by its lower corner in the left hand. */
const SHEET_GRIP = gripAt(0, new THREE.Vector3(-0.03, -0.09, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), HAND.leaf);
/** How long (s) it takes to set a bag down beside one's feet, or to have it on again. */
const SET_DOWN = 0.8;
/** The pack a job's load goes in (Character.pack): canvas. */
const CASK_PACK = 0x6a5c48;
/** The wall behind who leans on it, from where he stands (m; streetLife.ts LEAN_OUT). */
const WALL_AT = -LEAN_OUT;
const UPRIGHT = new THREE.Vector3(0, 1, 0);
/** What people carry is drawn on whoever is this tall on the screen (pixels). */
const CARRY_PIXELS = 26;
/** How the left hand has the cords of a shopping bag, and the right a cup. */
const BAG_GRIP = gripAt(0, new THREE.Vector3(), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), HAND.grip);
const RATCHET_GRIP = gripAt(1, new THREE.Vector3(), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), HAND.grip);
/** Whoever has a cup drinks from it once in this long (s). */
const SIP_EVERY = 13;
/** At a bar he drinks from his glass once in this long (s); between, his hand is round it on the counter, this high and this far before the stool and to his right (m). */
const DRINK_EVERY = 11;
const COUNTER = { y: 1.1, ahead: 0.52, right: 0.13 } as const;
/** The two glasses: how tall, the middle of the hand over the foot, the foot's and the rim's radius, and how high it is filled (m). */
const GLASSES = {
  pint: { kind: 0, tall: 0.145, held: 0.078, foot: 0.03, rim: 0.042, full: 0.112 },
  whiskey: { kind: 1, tall: 0.09, held: 0.045, foot: 0.036, rim: 0.04, full: 0.034 },
} as const;
/** Things let fall: how many lie about at most, and for how long (s). */
const FALLEN_MOST = 12;
const FALLEN_FOR = 40;
interface Fallen {
  kind: Kind;
  colour: number;
  m: THREE.Matrix4;
  v: THREE.Vector3;
  /** How far it has tipped over (rad). */
  tip: number;
  /** When. */
  at: number;
}

/** An envelope with money in it (m). */
const ENVELOPE = { w: 0.115, h: 0.215 } as const;
/** Paper held out: how far its face is turned up (rad), and from the middle of the palm to the paper and to the edge under the thumb (m). */
const PAPER = { up: 1.08, off: 0.024, thumb: 0.06 } as const;
/** What lies on an open palm is this far (m) above its middle. */
const PALM_UP = 0.022;
/** Someone helping goes down this much nearer whoever lies there than he stands (m). */
const KNEELS_IN = 0.3;
/** Someone smoking draws on his cigarette once in this long (s). */
const SMOKE_EVERY = 8.5;

/** A driver ducks behind the dashboard in this long (s), and comes up again; one who ran from his car keeps down for this long. */
const DUCK_DOWN = 0.28;
const DUCK_UP = 0.6;
const RUNS_LOW = 3.2;

/** The `combo` of a shove with both hands (Character.meleeCombo SHOVE), beside the three blows. */
const PUSH = 3;

/** How far blow `u` (0..1, -1 for none) of a combo is out, which hand throws it (0 left), and the chest's turn (rad, + left) and lean with it. */
const guardOut = { out: 0, side: 1 as 0 | 1, turn: 0, lean: 0 };
function guardAt(u: number, combo: number): typeof guardOut {
  const g = guardOut;
  // Side on, the left ahead.
  g.turn = -0.35;
  g.lean = 0;
  g.out = 0;
  g.side = combo === 1 ? 0 : 1;
  if (u < 0) return g;
  if (combo === PUSH) {
    // Both hands: square on to him, and his weight behind them.
    g.out = u < 0.3 ? ease01(u / 0.3) : u < 0.55 ? 1 : 1 - ease01((u - 0.55) / 0.45);
    g.turn *= 1 - g.out;
    g.lean = 0.2 * g.out;
    return g;
  }
  // The simulation lands it as it is pressed: out in a couple of frames, back over the rest.
  g.out = u < 0.22 ? ease01(u / 0.22) : u < 0.4 ? 1 : 1 - ease01((u - 0.4) / 0.6);
  g.turn += (combo === 1 ? -0.4 : combo === 2 ? 1.05 : 0.85) * g.out;
  g.lean = (combo === 1 ? 0.06 : 0.14) * g.out;
  return g;
}

/** A shotgun's: shells fed one by one into the loading port between these fractions, then the pump is worked. */
const SHELLS = 4;
const SHELLS_FROM = 0.06;
const SHELLS_TO = 0.84;

/** From the shoulder to the middle of a closed hand with the arm straight, for someone of the height all is measured in (m). */
const ARM_REACH = SKELETON.upperArm + SKELETON.forearm + GRASP.along;

/** Who `c` stands or sits with: a group on the pavement (above 0), those on one bench (below 0), or 0 for nobody. */
function groupOf(c: Character): number {
  const b = c.brain;
  return !b ? 0 : b.mode === 'chat' ? b.group : b.mode === 'sit' && c.sit >= 0.999 ? -1 - b.bench : 0;
}

/** The mouth of someone talking with no recorded line: syllables, some four a second, with a breath now and then. */
function babble(time: number, id: number, out: Mien): void {
  const t = time * 4.3 + hash(id, 5) * 9;
  const n = Math.floor(t);
  const [a, w] = [hash(id, n), hash(id, n + 500)];
  out.speaks = 1;
  out.open = hash(id, Math.floor(n / 7) * 3 + n % 7) < 0.12 ? 0 : (0.25 + 0.6 * a) * Math.sin(Math.PI * (t - n)) ** 0.7;
  out.wide = (w - 0.45) * 1.6;
}

/** GLASSES held by their middle, upright: what is in them, then the glass round it (drawn in this order, so that it shows through). */
function glassesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const { kind, tall, held, foot, rim, full } of Object.values(GLASSES)) {
    const wide = (y: number): number => foot + ((rim - foot) * y) / tall;
    const add = (y0: number, y1: number, inset: number, open: boolean, colour: number, alpha: number): void => {
      const g = new THREE.CylinderGeometry(wide(y1) - inset, wide(y0) - inset, y1 - y0, 20, 1, open).toNonIndexed();
      g.translate(0, (y0 + y1) / 2 - held, 0);
      const n = g.getAttribute('position').count;
      const c = new THREE.Color(colour);
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b, alpha]).flat(), 4));
      g.setAttribute('aKind', new THREE.Float32BufferAttribute(new Array<number>(n).fill(kind), 1));
      g.deleteAttribute('uv');
      parts.push(g);
    };
    if (kind === 0) {
      add(0.012, full, 0.0025, false, 0xa04a04, 1);
      add(full, full + 0.016, 0.003, false, 0xeee2c4, 1);
    } else add(0.012, full, 0.003, false, 0x8a3d0a, 0.9);
    add(0, 0.012, 0, false, 0xc4ccca, 0.4);
    add(0.012, tall, 0, true, 0xdfe8e6, 0.07);
    add(tall - 0.004, tall, -0.0004, true, 0xf2f6f5, 0.3);
  }
  return mergeGeometries(parts);
}

/** A cigarette along +y, a little thicker than one is, its filter the lower third, a glow at the end. */
function cigaretteGeometry(): THREE.BufferGeometry {
  const parts = ([[0, 0.03, 0xc98a4b], [0.03, CIGARETTE_LONG - 0.006, 0xf4f1ea], [CIGARETTE_LONG - 0.006, CIGARETTE_LONG, 0xff5a1c]] as const).map(([y0, y1, color]) => {
    const g = new THREE.CylinderGeometry(0.0052, 0.0052, y1 - y0, 6).toNonIndexed();
    g.translate(0, (y0 + y1) / 2, 0);
    const c = new THREE.Color(color);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3));
    g.deleteAttribute('uv');
    return g;
  });
  return mergeGeometries(parts);
}

/** Where somebody in or by a vehicle is drawn on his feet, or on a seat he walks to, in its frame. */
type Walk = Pick<Passage, 'v' | 'x' | 'z' | 'vx' | 'vz' | 'y' | 'yaw'> & { readonly sits?: boolean };

export class CrowdView {
  readonly group = new THREE.Group();
  private readonly parts: Record<PartName, Part>;
  /** The same, as a list (sync walks it twice a frame). */
  private readonly partList: Part[];
  private readonly weapons = new Map<WeaponId, Part>();
  /** Backpacks, handbags, shopping bags and cups (people/carry.ts), what each is out with, and those let fall. */
  private readonly things: Part;
  private readonly umbrellas: Part;
  get canopies(): THREE.InstancedMesh {
    return this.umbrellas.mesh;
  }
  weather?: Pick<WeatherState, 'rain' | 'wind'>;
  rainCover?: CoverMap;
  private readonly loads = new WeakMap<Character, Load>();
  /** Everybody there is, and whom each on his way has last looked at as they met (glance). */
  private everyone: readonly Character[] = [];
  private readonly meets = new WeakMap<Character, { n: number; who: Character | null }>();
  private readonly fallen: Fallen[] = [];
  /** A witness's phone held to his ear (Character.phoneTimer). */
  private readonly phone: Part;
  private readonly envelope: Part;
  private readonly leaf: Part;
  private readonly note: Part;
  private readonly cake: Part;
  private readonly keys: Part;
  private readonly money: Part;
  private readonly browsing: Part;
  private readonly cigarette: Part;
  private readonly glasses: Part;
  /** One puff of someone smoking: off the lit end, which glows by `draw` (0..1), or the breath from his lips going `way` (Effects). */
  smoke: ((what: 'glow' | 'tip' | 'breath', at: THREE.Vector3, way: THREE.Vector3, draw: number) => void) | null = null;
  private puffs = 0;
  private dt = 0;
  /** Per-character pose smoothing: the lying angle, and the gait and airborne weights. */
  private readonly lie = new Map<number, Anim>();
  /** How dark it is, 0 by day to 1 at night (the renderer's: Environment.night): sunglasses come off after dark. */
  night = 0;
  /**
   * The camera the crowd is drawn for, its drawing buffer's height in pixels and the tier (view()); no camera in a test
   * without one.
   */
  private readonly lens = { camera: null as THREE.PerspectiveCamera | null, height: 0, tier: 'high' as QualityTier, light: null as THREE.Vector3 | null };
  /** This frame's lens, worked out once (sync): the camera's place and way, pixels per metre at a metre, the frame's corner's cosine. */
  private readonly lensNow = { at: new THREE.Vector3(), way: new THREE.Vector3(), focal: 0, corner: 1, shadow: new THREE.Vector3() };
  /** Light on people alone, black outside a dialogue or a lit venue. */
  readonly sceneKey: SceneKey = { at: { value: new THREE.Vector3() }, light: { value: new THREE.Color(0, 0, 0) }, scale: { value: 1 } };
  /** The scanned bodies that stand in for the figures here once they are loaded (avatars.ts). */
  readonly avatars = new AvatarCrowd((s) => {
    fadeNearLens(s);
    // The driver's mouth can be ahead of the near plane in a low seat. Drop only the
    // head in the colour pass. The cloth coordinates are the mesh's rest position.
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if ( vInstanceFade > ${(AT_WHEEL - 0.5).toFixed(1)} && abs(vCloth.x - .5) < .44 && vCloth.y > 1.0 ) discard;`);
    nightBounce(s, this.nightLight, this.sceneKey);
  }, fadeByInstance);
  /** The height on screen (pixels) of the person being posed. */
  private tall = Infinity;
  /** The scanned body being posed (poseAvatar), for the arms CrowdView brings to things; null for the figures here and riders. */
  private live: Body | null = null;
  private readonly act = makeAct();
  /** The far figures (farShader). */
  private readonly far: FarFigures;
  /**
   * The person being posed: his far figure's instance (-1 for none), and the share of his pixels the near figure draws;
   * how many of each paired part he has put, the far parts he wears that only colour others, and their colours.
   */
  private farAt = -1;
  private nearShare = 1;
  private readonly farPaired = new Map<PartName, number>();
  private readonly farWorn = new Set<PartName>();
  private readonly farColour = new THREE.Color();
  /** The person being posed wears a skirt (putSkirt): the thighs' count before his, and its colour; -1 for none. */
  private skirtAt = -1;
  private skirtColour = 0;
  /** The night's bounced light's share in the crowd's shaders (nightBounce): `night`. */
  private readonly nightLight = { value: 0 };
  /** Hide this character id (e.g. the player in first-person-ish shots). */
  hiddenId = -1;
  /** The ground's height at (x, z) for feet to stand on (bindGround); none, and feet stand at the height of the ground under him. */
  private ground: Ground | null = null;
  private camX = 0;
  private camZ = 0;
  /** Also hidden: the player looking through a rifle scope from his own eye. */
  scopeHiddenId = -1;
  driverSeat: Vehicle | null = null;
  /** Set only on frames where the driver’s visible wing mirror refreshes. */
  rear: THREE.Frustum | null = null;
  private frame = 0;
  private time = 0;
  /** The character this screen's player controls: dressed as the player, and the one a gun-pointed ped reacts to. */
  private player: Character | null = null;
  private readonly trunk: Trunk = makeTrunk();
  private readonly gaitOut = makeGaitOut();
  private readonly style: Style = { swing: 1, elbow: 0, width: 1, support: 1, apart: 0, free: 0, toe: 0, hang: 0, slouch: 0 };
  private readonly wp: WeaponPose = makeWeaponPose();
  /** The sea whose drawn waves swimmers ride (bindSea). */
  private sea: SeaWaveUniforms | null = null;
  /** Per character drawn: his gun's state (GunState), and spare states. */
  private readonly guns = new Map<number, GunState>();
  private readonly spareGuns: GunState[] = [];
  /** Per gun kind's part: each instance's action (back, up) and magazine offset (fx/gunParts.ts). */
  private readonly gunParts = new Map<Part, { action: Float32Array; mag: Float32Array }>();
  /** Height each vehicle kind's view rotates about (see VehicleView). */
  private readonly pivots = new Map<VehicleKind, number>();
  private readonly seat: RiderSeat = { y: 0, z: 0, recline: 0 };
  /** Someone on a bench is drawn as a rider on the seat the simulation's sitPose gives, in his own frame (onBench). */
  private readonly bench: RiderMount & { frame: THREE.Object3D } = { frame: new THREE.Object3D(), seats: [makeSitPose()] };
  private readonly muzzle = { x: 0, y: 0, z: 0 };
  /** Fades by character (object identity: ids start again in a new session). */
  private readonly fades = new Map<Character, Fade>();
  /** The fade every instance put now is drawn with. */
  private drawFade = 1;
  /** And, for a part with two shapes, its share of the second (a woman's torso and hips: 1). */
  private drawShape = 0;
  /** And, for a painted part, its second colour and style (characterPaint). */
  private drawTrim = 0;
  private readonly drawStyle = [0, 0, 0, 0];
  /** What the character being posed wears (dressOf, in torso(), which every pose draws first). */
  /** The character being posed, and the chest's turn at the shoulders of the one shoulders() last drew. */
  private posing: Character | null = null;
  /** Those getting into cars and out of them, and the doors. */
  readonly boarding = new Boarding();
  private readonly overRail = new BoatBoarding();
  private readonly elmHands = new ElmHands();
  readonly handles = new HandleMotion();
  readonly busExit = new BusExit();
  private frameDt = 0;
  /** How far down a ducking driver is (Character.act), and when someone ran from a car he left standing open (`time`). */
  private readonly ducks = new WeakMap<Character, number>();
  /** What the mouth of `c` does as a recorded line of his plays, into `out`; false when none does (AudioEngine.mouthOf). */
  voice: ((c: Character, out: { open: number; wide: number }) => boolean) | null = null;
  /** Those who stand and talk near the camera, by their group, and whether the player is worth a look (striking) this frame. */
  private readonly groups = new Map<number, Character[]>();
  private stared = false;
  /** Players someone stands up to with his fists this frame. */
  private readonly boxed = new Set<Character>();
  /** Those with both hands out in a shove. */
  private readonly shoving = new WeakSet<Character>();
  private readonly ranFrom = new WeakMap<Character, number>();
  private readonly chestTurn = new THREE.Quaternion();
  private chestOf: Character | null = null;
  /** The player's shortened jacket hem (torso()). */
  private readonly hemMatrix = new THREE.Matrix4();
  private readonly dress: Dress = { top: 0, inner: 0, zip: false, untucked: false, collar: false, belt: 0, jeans: false, shoe: 0, sole: 0, tie: 0, skirt: 0, carry: 0, bag: 0 };
  /**
   * The latest characters drawn for the first time (on foot): id, place, and the fade of that first frame. For checks
   * in the browser (`__gta7.game.renderer.crowd.firstDrawn`); holds the last FIRST_DRAWN_LOG.
   */
  readonly firstDrawn: Array<{ id: number; x: number; z: number; fade: number; frame: number }> = [];

  constructor() {
    this.group.name = 'crowd';
    // Instance matrices and posed bones already carry world coordinates.
    this.group.matrixAutoUpdate = false;
    this.group.add(this.avatars.group);
    const mat = (vertexColors: boolean, shaped: boolean, paint?: { name: string; glsl: string; masked: boolean }, held: readonly [number, number] | null = null, kinds = false) => {
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.83, metalness: 0, vertexColors });
      m.onBeforeCompile = (shader) => {
        fadeNearLens(shader);
        nightBounce(shader, this.nightLight, this.sceneKey);
        if (shaped) shapeByInstance(shader);
        if (paint) paintShader(shader, paint.glsl, paint.masked);
        if (held) heldToParent(shader, held);
        if (kinds) onlyItsKind(shader);
      };
      // Three keys a program on the text of onBeforeCompile, which is one closure for every part.
      m.customProgramCacheKey = () => `crowd:${paint?.name ?? ''}:${shaped}:${held}:${kinds}`;
      if (paint?.name === 'hand') {
        m.side = THREE.DoubleSide;
        const base = m.onBeforeCompile;
        m.onBeforeCompile = (shader, renderer) => {
          base.call(m, shader, renderer);
          mirroredHand(shader);
        };
      }
      return m;
    };
    const depth = characterDepthMaterial();
    const depthShaped = characterDepthMaterial(true);
    const depthKinds = characterDepthMaterial(false, null, true);
    const depthHeld = new Map<readonly [number, number], THREE.MeshDepthMaterial>([SHOULDER_BLEND, JOINT_BLEND].map((r) => [r, characterDepthMaterial(false, r)]));
    const make = (geo: THREE.BufferGeometry, count: number, name?: PartName): Part => {
      geo.setAttribute('instanceFade', new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1).setUsage(THREE.DynamicDrawUsage));
      const shaped = geo.hasAttribute('positionB');
      const kinds = geo.hasAttribute('aKind');
      const shape = shaped || kinds ? new Float32Array(count) : undefined;
      if (shape) geo.setAttribute(kinds ? 'instanceKind' : 'instanceShape', new THREE.InstancedBufferAttribute(shape, 1).setUsage(THREE.DynamicDrawUsage));
      const glsl = name ? PAINT[name] : undefined;
      const trim = glsl ? new Float32Array(count * 3) : undefined;
      const style = glsl ? new Float32Array(count * 4) : undefined;
      if (trim && style) {
        geo.setAttribute('instanceTrim', new THREE.InstancedBufferAttribute(trim, 3).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('instanceStyle', new THREE.InstancedBufferAttribute(style, 4).setUsage(THREE.DynamicDrawUsage));
      }
      const paint = name && glsl ? { name, glsl, masked: geo.hasAttribute('trimMask') } : undefined;
      const held = (name && PARENTED[name]) || null;
      const parent = held ? ([0, 1, 2].map(() => new Float32Array(count * 4)) as [Float32Array, Float32Array, Float32Array]) : undefined;
      parent?.forEach((rows, k) => geo.setAttribute(`instanceParent${k}`, new THREE.InstancedBufferAttribute(rows, 4).setUsage(THREE.DynamicDrawUsage)));
      // A lamp, sun cascade or rear view often misses a whole row of held props.
      // The umbrella's bounds include both shapes. Keep the shader-posed limbs
      // and guns out of this test: their geometry can move beyond its bounds.
      const Batch = name || geo.hasAttribute('aPart') ? THREE.InstancedMesh : PropBatch;
      const mesh = new Batch(geo, mat(geo.hasAttribute('color'), shaped, paint, held, kinds), count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.customDepthMaterial = kinds ? depthKinds : shaped ? depthShaped : held ? depthHeld.get(held)! : depth;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.count = 0;
      // Allocate the colour buffer up front.
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      this.group.add(mesh);
      return { mesh, n: 0, shape, trim, style, parent };
    };
    const geometry = characterGeometries();
    const pairs = new Set<PartName>(['upperArm', 'forearm', 'hand', 'thigh', 'shin', 'shoe', 'sleeve', 'shortLeg']);
    this.parts = Object.fromEntries(Object.entries(geometry).map(([name, geo]) => {
      const p = make(geo, MAX * (pairs.has(name as PartName) ? 2 : 1), name as PartName);
      p.mesh.name = 'character-' + name;
      p.name = name as PartName;
      return [name, p];
    })) as Record<PartName, Part>;
    this.partList = Object.values(this.parts);
    this.far = this.makeFar();
    // Modelled guns (weaponModels.ts): muzzle, grip and stock on the WEAPON_POINTS of sim/pose.ts.
    const weaponGeo = Object.fromEntries(GUN_IDS.map((g) => [g, gunGeometry(g)])) as Partial<Record<Gun, THREE.BufferGeometry>>;
    this.phone = make(phoneGeometry(), MAX);
    this.phone.mesh.name = 'held-phone';
    this.envelope = make(box(ENVELOPE.w, ENVELOPE.h, 0.007, 0, 0, 0), 4);
    this.envelope.mesh.name = 'held-envelope';
    this.leaf = make(leafGeometry(), 1);
    this.leaf.mesh.name = 'held-page';
    (this.leaf.mesh.material as THREE.MeshStandardMaterial).map = leafTexture();
    this.note = make(leafGeometry(NOTE), 1);
    this.note.mesh.name = 'held-note';
    (this.note.mesh.material as THREE.MeshStandardMaterial).map = leafTexture(true);
    this.cake = make(cakeGeometry(), 1);
    this.cake.mesh.name = 'held-cake';
    (this.cake.mesh.material as THREE.MeshStandardMaterial).map = cakeTexture();
    this.keys = make(keysGeometry(), 1);
    this.keys.mesh.name = 'held-keys';
    this.money = make(moneyGeometry(), 2);
    this.money.mesh.name = 'held-money';
    (this.money.mesh.material as THREE.MeshStandardMaterial).map = moneyTexture();
    this.browsing = make(browsingGeometry(), 2);
    this.browsing.mesh.name = 'held-reading';
    this.cigarette = make(cigaretteGeometry(), 24);
    this.cigarette.mesh.name = 'held-cigarette';
    this.glasses = make(glassesGeometry(), 12);
    this.glasses.mesh.name = 'held-glass';
    this.glasses.mesh.castShadow = false;
    Object.assign(this.glasses.mesh.material, { transparent: true, roughness: 0.08 });
    this.things = make(carriedGeometry(), MAX);
    this.things.mesh.name = 'carried';
    this.umbrellas = make(umbrellaGeometry(), MAX);
    this.umbrellas.mesh.name = 'held-umbrella';
    (this.umbrellas.mesh.material as THREE.MeshStandardMaterial).roughness = 0.42;
    // Melee weapons and throwables (weaponModels.ts heldModel): along +y out of the fist, coloured by their vertices.
    for (const id of HELD_IDS) {
      const p = make(heldModel(id).clone(), MAX);
      p.mesh.name = 'held-' + id;
      this.weapons.set(id, p);
    }
    for (const [id, geo] of Object.entries(weaponGeo) as Array<[Gun, THREE.BufferGeometry]>) {
      // The action and the magazine move on their own (fx/gunParts.ts), per instance.
      geo.setAttribute('aPart', new THREE.BufferAttribute(gunPartMask(id as GunId, geo), 1));
      const action = new Float32Array(MAX * 2);
      const mag = new Float32Array(MAX * 3);
      geo.setAttribute('instanceAction', new THREE.InstancedBufferAttribute(action, 2).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('instanceMag', new THREE.InstancedBufferAttribute(mag, 3).setUsage(THREE.DynamicDrawUsage));
      const p = make(geo, MAX);
      // The model's vertex colours carry its finish (steel, polymer, wood); the material only shades it.
      p.mesh.name = 'gun-' + id;
      const m = p.mesh.material as THREE.MeshStandardMaterial;
      m.metalness = 0.45;
      m.roughness = 0.5;
      const base = m.onBeforeCompile;
      m.onBeforeCompile = (shader, renderer) => {
        base.call(m, shader, renderer);
        gunPartsShader(shader);
      };
      m.customProgramCacheKey = () => 'crowd-gun';
      this.weapons.set(id, p);
      this.gunParts.set(p, { action, mag });
    }
  }

  /** Warm the three shadow variants even on an empty street, including the folding canopy. */
  addHeldShadowProbes(group: THREE.Group): void {
    for (const { mesh } of [this.phone, this.things, this.umbrellas]) {
      const depth = characterDepthMaterial(mesh.geometry.hasAttribute('positionB'), null, mesh.geometry.hasAttribute('aKind'));
      depth.side = THREE.BackSide;
      const probe = new THREE.InstancedMesh(mesh.geometry, depth, 1);
      probe.instanceColor = mesh.instanceColor;
      group.add(probe);
    }
  }

  /** Where every head drawn last frame turns (the neck pivot, the head's origin), near and far, for tests and browser checks. */
  drawnHeads(): THREE.Vector3[] {
    const out = this.avatars.drawnHeads();
    const head = this.parts.head.mesh;
    const m = new THREE.Matrix4();
    if (head.visible) {
      for (let i = 0; i < head.count; i++) {
        head.getMatrixAt(i, m);
        out.push(new THREE.Vector3().setFromMatrixPosition(m));
      }
    }
    const d = this.far.data;
    for (let i = 0; i < this.far.n; i++) {
      const o = (i * FAR_TEXELS + FAR_BONE.head * 3) * 4;
      out.push(new THREE.Vector3(d[o + 3], d[o + 7], d[o + 11]));
    }
    return out;
  }

  /** The far figures: a batch drawing one per instance, its bones and colours in a texture a row of FAR_TEXELS each. */
  private makeFar(): FarFigures {
    const geometry = new THREE.InstancedBufferGeometry().copy(farFigure() as THREE.InstancedBufferGeometry);
    geometry.instanceCount = 0;
    const fade = new Float32Array(MAX);
    const near = new Float32Array(MAX);
    const shape = new Float32Array(MAX);
    geometry.setAttribute('instanceFade', new THREE.InstancedBufferAttribute(fade, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('instanceNear', new THREE.InstancedBufferAttribute(near, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('instanceShape', new THREE.InstancedBufferAttribute(shape, 1).setUsage(THREE.DynamicDrawUsage));
    const rows = Math.ceil(MAX / FAR_PER_ROW);
    const data = new Float32Array(FAR_WIDTH * rows * 4);
    const bones = new THREE.DataTexture(data, FAR_WIDTH, rows, THREE.RGBAFormat, THREE.FloatType);
    bones.minFilter = bones.magFilter = THREE.NearestFilter;
    bones.generateMipmaps = false;
    bones.needsUpdate = true;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.83, metalness: 0, vertexColors: true });
    m.onBeforeCompile = (shader) => {
      fadeNearLens(shader);
      nightBounce(shader, this.nightLight, this.sceneKey);
      farShader(shader, bones);
    };
    m.customProgramCacheKey = () => 'crowd-far';
    const depth = new THREE.MeshDepthMaterial();
    depth.onBeforeCompile = (shader) => {
      fadeByInstance(shader);
      farShader(shader, bones);
    };
    depth.customProgramCacheKey = () => 'crowd-far-depth';
    const mesh = new THREE.Mesh(geometry, m);
    mesh.name = 'character-far';
    mesh.matrixAutoUpdate = false;
    mesh.customDepthMaterial = depth;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return { mesh, geometry, n: 0, bones, data, fade, near, shape };
  }

  /** The drawn gun of `gun`; a weapon with no model of its own is drawn as the pistol. */
  private weaponPart(gun: Gun): Part {
    return this.weapons.get(gun) ?? this.weapons.get('pistol')!;
  }

  /**
   * Notes `c`'s gun for this frame: a shot timer that went up since the last frame is a shot fired on this one (its
   * age 0); otherwise the time since his last shot runs on by dt. A gun come into his hand since the last frame is
   * raised from his hip (eased); a reload noted as it starts, on an empty gun or not.
   */
  private trackShot(c: Character, dt: number): void {
    const t = c.shotTimer;
    let s = this.guns.get(c.id);
    if (!s) {
      // First seen: nothing to compare with, so not taken for a shot frame (a timer already running is a shot that
      // long ago), and the gun is where the simulation holds it.
      s = this.spareGuns.pop() ?? makeGunState();
      this.guns.set(c.id, s);
      s.last = t;
      s.fired = NaN;
      s.event = undefined;
      s.age = t > 0 ? Math.max(0, SHOT_TIMER - t) : Infinity;
      s.n = 0;
      s.weapon = c.inventory.current;
      s.raise = false;
      s.mode = '';
      s.ease = Infinity;
      s.hasHeld = false;
      s.up = s.tuck = s.drawnIn = 0;
      s.reloading = reloading(c);
      s.empty = false;
      s.drawn = -1;
      s.frame = this.frame;
      return;
    }
    if (s.frame === this.frame) return;
    s.up = clamp(s.up + (t > 0 && c.state === 'inVehicle' ? dt / 0.07 : -dt / 0.35), 0, 1);
    if (t > s.last) {
      s.fired = t;
      s.age = 0;
      s.n++;
    } else s.age += dt;
    s.last = t;
    s.frame = this.frame;
    s.ease += dt;
    const w = c.inventory.current;
    if (w !== s.weapon) {
      s.weapon = w;
      s.raise = isGun(w);
    }
    const r = reloading(c);
    if (r && !s.reloading) s.empty = c.inventory.slot().clip === 0;
    s.reloading = r;
  }

  /**
   * How much of the kick is on `c`'s gun this frame (0..1, fx/gunMotion.ts recoilEnvelope): none on the frame he fires
   * (also while paused there), so the flash and the tracer start at the barrel end as drawn, full on the next, home
   * within its time.
   */
  private kickOf(c: Character): number {
    const s = this.guns.get(c.id);
    if (!s) return 0;
    // Another player's shot timer comes in his snapshots, which can run ahead of the shot itself: his gun kicks
    // only once the frame that draws his tracer is past, so that tracer too leaves the barrel end as drawn.
    if (this.player && c.role === 'player' && c !== this.player && (s.event === undefined || this.frame <= s.event + 1)) return 0;
    return recoilEnvelope(recoilOf(c.inventory.current), s.age);
  }

  private readonly muzzlePose = makeWeaponPose();
  private readonly muzzleOut = new THREE.Vector3();

  /**
   * Where `c`'s drawn gun has its muzzle this frame: as drawn, when he was drawn with it this frame; otherwise the
   * sim's barrel end moved by the kick. Null without a gun, in a vehicle or swimming. Effects keeps a muzzle flash on
   * it while the gun kicks.
   */
  muzzleOf(c: Character): THREE.Vector3 | null {
    const gun = c.inventory.current;
    if (!isGun(gun) || c.removed || c.state === 'inVehicle' || c.state === 'swimming') return null;
    const s = this.guns.get(c.id);
    if (s && s.drawn === this.frame) return this.muzzleOut.copy(s.muzzle);
    const w = weaponPoseInto(c, this.muzzlePose);
    const g = gun as Gun;
    const pts = WEAPON_POINTS[g];
    const m = this.kicked(this.gunBasis(w, S.weapon), g, c, this.kickOf(c), s?.n ?? 0);
    return this.muzzleOut.set(pts.tip.x, pts.tip.y, pts.tip.z).applyMatrix4(m);
  }

  /**
   * The weapon frame of `c`'s gun as drawn this frame (x to the gun's left, y up, z along the barrel), on foot, in the
   * water or out of a window; null when he was not drawn with a gun. Effects ejects his cases from it.
   */
  gunFrameOf(c: Character): THREE.Matrix4 | null {
    const s = this.guns.get(c.id);
    return s && s.drawn === this.frame && isGun(c.inventory.current) ? s.gun : null;
  }

  /** A shot by character `id` is drawn from the next frame (the renderer's shot events): see kickOf. */
  noteShot(id: number): void {
    const s = this.guns.get(id);
    if (!s) return;
    s.event = this.frame;
    // Another player's gun may still be coming up or changing hold as his shot arrives: it is drawn where it fired.
    s.ease = Infinity;
    s.raise = false;
  }

  private put(part: Part, m: THREE.Matrix4, color: number): void {
    if (part.n >= part.mesh.instanceMatrix.count) return;
    // Shoes are put by every pose: they are the wearer's, with their soles.
    if (part === this.parts.shoe) {
      color = this.dress.shoe;
      this.paint(this.dress.sole, 0);
    }
    // A body part of someone drawn far fills his far figure, and is drawn near only for the share of him the near
    // figure still draws (FAR_FADE); what he holds is drawn as it is.
    if (part.name) {
      if (this.avatars.posing) return this.avatars.part(part.name, m);
      if (this.farAt >= 0) this.toFar(part.name, m, color);
      if (this.nearShare <= 0) return;
    }
    part.mesh.setMatrixAt(part.n, m);
    part.mesh.setColorAt(part.n, colorOf(color));
    (part.mesh.geometry.getAttribute('instanceFade').array as Float32Array)[part.n] = this.drawFade * (part.name ? this.nearShare : 1);
    // A hand is a fist round what it holds (its second shape), else open; the right one is the mirrored one.
    if (part === this.parts.hand) part.shape![part.n] = this.posing && gripping(this.posing, m.determinant() < 0, this.wp, this.onPhone(this.posing)) ? 1 : 0;
    else if (part.shape) part.shape[part.n] = this.drawShape;
    if (part.trim && part.style) {
      const t = colorOf(this.drawTrim);
      const k = part.n * 3;
      part.trim[k] = t.r;
      part.trim[k + 1] = t.g;
      part.trim[k + 2] = t.b;
      const j = part.n * 4;
      for (let i = 0; i < 4; i++) part.style[j + i] = this.drawStyle[i]!;
    }
    if (part.parent) this.parentFrame(part, m);
    part.n++;
  }

  /**
   * The frame the top of a limb put at `m` is held in (heldToParent), written as `part`'s next instance's: an upper
   * arm's (or its sleeve's) at its shoulder joint, its girth and length, turned SHOULDER_FOLLOW of the way from the arm's
   * to the chest's; a forearm's or a shin's, the upper arm's or the thigh's moved to its end. An arm put from no
   * shoulder of the chest's (a shooter's arm reaching out of a van's dark window), and a limb that does not hang from the
   * one put before it, is its own.
   */
  private parentFrame(part: Part, m: THREE.Matrix4): void {
    const f = S.held;
    f.copy(m);
    if (part === this.parts.upperArm || part === this.parts.sleeve) {
      const at = S.heldAt.setFromMatrixPosition(m);
      const side = at.distanceToSquared(S.shL) < 1e-12 || at.distanceToSquared(S.shR) < 1e-12;
      if (side && this.chestOf === this.posing) {
        m.decompose(S.heldAt, S.heldTurn, S.heldScale);
        S.heldTurn.slerp(this.chestTurn, SHOULDER_FOLLOW);
        f.compose(S.heldAt, S.heldTurn, S.heldScale);
      }
    } else {
      // The forearm or the shin put just after its upper arm or thigh (arm() and leg() put a limb from the top down).
      const above = part === this.parts.forearm ? this.parts.upperArm : this.parts.thigh;
      const length = part === this.parts.forearm ? SKELETON.upperArm : SKELETON.thigh;
      if (above.n > 0) {
        above.mesh.getMatrixAt(above.n - 1, f);
        f.multiply(S.rot2.makeTranslation(0, -length, 0));
        // Only where it does hang from it: its joint is the other's end.
        if (S.heldAt.setFromMatrixPosition(f).distanceToSquared(S.heldScale.setFromMatrixPosition(m)) > 1e-4) f.copy(m);
        else {
          // Folded further than JOINT_FOLD (hands clasped on the head, a crouch), the frame turns that far only: two
          // frames half a turn apart blend to nothing, and a normal divided by nothing shades as NaN.
          f.decompose(S.heldAt, S.heldTurn, S.heldScale);
          m.decompose(S.heldAt, S.heldOwn, S.heldScale);
          if (S.heldOwn.angleTo(S.heldTurn) > JOINT_FOLD) f.compose(S.heldAt, S.heldOwn.rotateTowards(S.heldTurn, JOINT_FOLD), S.heldScale);
        }
      }
    }
    const rows = part.parent!;
    const e = f.elements;
    const o = part.n * 4;
    for (let r = 0; r < 3; r++) {
      rows[r]![o] = e[r]!;
      rows[r]![o + 1] = e[4 + r]!;
      rows[r]![o + 2] = e[8 + r]!;
      rows[r]![o + 3] = e[12 + r]!;
    }
  }

  /**
   * How far `c` is drawn as the far figure this frame (0 near, 1 far), moving towards whichever he is by his height on
   * screen (FAR_PIXELS) over FAR_FADE seconds; at once the first time he is drawn. Near with no lens (sync without
   * view(), as in a test), and always for the local player.
   */
  private farShare(c: Character, fade: Fade, dt: number): number {
    const L = this.lensNow;
    this.tall = Infinity;
    if (!L.focal || c === this.player) {
      fade.far = 0;
      fade.farKnown = true;
      return 0;
    }
    const s = c.appearance.height;
    const dx = c.pos.x - L.at.x;
    const dy = c.pos.y + 0.9 * s - L.at.y;
    const dz = c.pos.z - L.at.z;
    const depth = Math.max(dx * L.way.x + dy * L.way.y + dz * L.way.z, Math.hypot(dx, dy, dz) * L.corner);
    const tall = (L.focal * FIGURE_TALL * s) / Math.max(depth, 1e-3);
    this.tall = tall;
    const want = tall < FAR_PIXELS[this.lens.tier] * (fade.far >= 0.5 ? FAR_BACK : 1) ? 1 : 0;
    if (!fade.farKnown) fade.far = want;
    else fade.far = clamp(fade.far + (want ? dt : -dt) / FAR_FADE, 0, 1);
    fade.farKnown = true;
    return fade.far;
  }

  /** How much of `c` is drawn for the lens being so near him (LENS_NEAR): his middle is an upright line from his feet to his crown. */
  private offTheLens(c: Character, fade: Fade, dt: number): number {
    const L = this.lensNow;
    if (!L.focal) return 1;
    const up = L.at.y - c.pos.y;
    const d = Math.hypot(c.pos.x - L.at.x, up - clamp(up, 0, FIGURE_TALL * c.appearance.height), c.pos.z - L.at.z);
    fade.touches = d < (fade.touches ? LENS_CLEAR : LENS_NEAR);
    // (First seen so near, he is not there to begin with.)
    if (fade.lens < 0) fade.lens = fade.touches ? 0 : 1;
    fade.lens = clamp(fade.lens + (fade.touches ? -dt : dt) / LENS_NEAR_FADE, 0, 1);
    return fade.lens;
  }

  /** Starts the far figure of the person about to be posed, drawn `far` of the way (farShare). */
  private beginFar(far: number, view: 'main' | 'rear'): void {
    this.nearShare = 1 - far;
    this.farAt = -1;
    const f = this.far;
    // A 15 Hz capture can arrive nearly one interval late. After a missed capture, restart as for anyone out of view.
    const hold = view === 'rear' ? 2 * MIRROR_INTERVAL : 0;
    const body = this.posing && this.avatars.start(this.posing, this.posing === this.player, hold);
    if (body) this.feel(this.posing!);
    if (body || far <= 0 || f.n >= MAX) {
      this.nearShare = 1;
      return;
    }
    const i = f.n++;
    this.farAt = i;
    f.data.fill(0, i * FAR_TEXELS * 4, (i + 1) * FAR_TEXELS * 4);
    f.fade[i] = this.drawFade;
    f.near[i] = this.drawFade * this.nearShare;
    f.shape[i] = 0;
    this.farPaired.clear();
    this.farWorn.clear();
  }

  /** Finishes the far figure begun by beginFar: what he does not wear takes the colour of what it would cover. */
  private endFar(): void {
    if (this.avatars.posing) {
      this.skirtAt = -1;
      const c = this.posing!;
      const rain = this.weather?.rain ?? 0;
      const shower = rain > 0 ? rainOnClothes(c, rain, this.rainCover, this.loads.get(c)?.canopy) : 0;
      this.avatars.finish(c, this.tall, this.drawFade, shower);
      return;
    }
    if (this.skirtAt >= 0) {
      this.putSkirt();
      // A skirt or a dress: the far figure's own, in its colour.
      if (this.farAt >= 0) this.toFar('skirt', S.inst, this.skirtColour);
      this.skirtAt = -1;
    }
    const i = this.farAt;
    this.farAt = -1;
    this.nearShare = 1;
    if (i < 0) return;
    const d = this.far.data;
    const at = (i * FAR_TEXELS + FAR_COLOURS) * 4;
    if (!this.farWorn.has('sleeve')) d.copyWithin(at + FAR_SLOT.sleeve * 4, at + FAR_SLOT.arm * 4, at + FAR_SLOT.arm * 4 + 4);
    if (!this.farWorn.has('shortLeg')) d.copyWithin(at + FAR_SLOT.shorts * 4, at + FAR_SLOT.thigh * 4, at + FAR_SLOT.thigh * 4 + 4);
    const waist = this.farWorn.has('hem') ? FAR_SLOT.top : FAR_SLOT.pants;
    d.copyWithin(at + FAR_SLOT.waist * 4, at + waist * 4, at + waist * 4 + 4);
    if (waist === FAR_SLOT.top) d.copyWithin(at + FAR_SLOT.belt * 4, at + waist * 4, at + waist * 4 + 4);
  }

  /**
   * A skirt or a dress's skirt, put after the legs it covers: on the hips, its axis from between the hip joints to
   * between the knees and as deep as the knees are apart, so a stride swings it and a seat lays it along the thighs,
   * and no thigh comes through it.
   */
  private putSkirt(): void {
    const t = this.parts.thigh;
    const h = this.parts.hips;
    if (t.n - this.skirtAt !== 2 || !h.n) return;
    const m = S.skirt;
    const kl = S.skirtL;
    const kr = S.skirtR;
    t.mesh.getMatrixAt(t.n - 2, m);
    const mid = S.skirtMid.setFromMatrixPosition(m);
    kl.set(0, -SKELETON.thigh, 0).applyMatrix4(m);
    t.mesh.getMatrixAt(t.n - 1, m);
    mid.add(S.skirtAt.setFromMatrixPosition(m)).multiplyScalar(0.5);
    kr.set(0, -SKELETON.thigh, 0).applyMatrix4(m);
    h.mesh.getMatrixAt(h.n - 1, m);
    const sx = S.skirtAt.setFromMatrixColumn(m, 0).length();
    const sy = S.skirtAt.setFromMatrixColumn(m, 1).length();
    const sz = S.skirtAt.setFromMatrixColumn(m, 2).length();
    const X = S.bx.setFromMatrixColumn(m, 0).normalize();
    const Y = S.by.copy(mid).sub(S.skirtAt.copy(kl).add(kr).multiplyScalar(0.5)).normalize();
    X.addScaledVector(Y, -X.dot(Y)).normalize();
    const Z = S.bz.crossVectors(X, Y);
    const spread = Math.abs(S.skirtAt.subVectors(kl, kr).dot(Z)) / 2 / sz;
    const deep = Math.max(1, (spread + SKIRT.thigh) / SKIRT.hem);
    S.skirtAt.setFromMatrixPosition(m);
    m.makeBasis(X.multiplyScalar(sx), Y.multiplyScalar(sy), Z.multiplyScalar(sz * deep)).setPosition(S.skirtAt);
    const shape = this.drawShape;
    this.drawShape = 0;
    this.put(this.parts.skirt, m, this.skirtColour);
    this.drawShape = shape;
  }

  /** One of the far person's parts, put at `m` in `color` (and the paint's second colour and style): his far figure's bone and colours. */
  private toFar(name: PartName, m: THREE.Matrix4, color: number): void {
    const i = this.farAt;
    const col = colorOf(color);
    const trim = colorOf(this.drawTrim);
    const style = this.drawStyle[0]!;
    const F = this.farColour;
    switch (name) {
      case 'torso':
        this.farBone(FAR_BONE.torso, m);
        this.farSlot(FAR_SLOT.top, col);
        // The opening of a V neck (the skin) or of a jacket (the shirt under it).
        this.farSlot(FAR_SLOT.inner, style === 1 || style === 4 ? trim : col);
        this.far.shape[i] = this.drawShape;
        break;
      case 'hips':
        this.farBone(FAR_BONE.hips, m);
        this.farSlot(FAR_SLOT.pants, col);
        this.farSlot(FAR_SLOT.belt, style === 1 ? trim : F.copy(col).multiplyScalar(0.84));
        break;
      case 'head':
        this.farBone(FAR_BONE.head, m);
        this.farSlot(FAR_SLOT.skin, col);
        // A beard's share of the jaw (characterPaint's FACE: stubble, a moustache, a short beard, a goatee).
        this.farSlot(FAR_SLOT.jaw, F.copy(col).lerp(trim, BEARD_SHARE[Math.round(style)] ?? 0));
        // The sockets, eyes and brows, a shade across the face at their height.
        this.farSlot(FAR_SLOT.eyes, F.copy(col).lerp(trim, 0.5).multiplyScalar(0.55));
        break;
      case 'hat':
        this.farWorn.add('hat');
        this.farSlot(FAR_SLOT.crown, col);
        break;
      case 'hair':
      case 'hairLong':
      case 'hairFull':
        this.farSlot(FAR_SLOT.hair, col);
        if (!this.farWorn.has('hat')) this.farSlot(FAR_SLOT.crown, col);
        if (name !== 'hair') this.farFlag(0);
        break;
      case 'hem':
        this.farWorn.add(name);
        break;
      case 'sleeve':
        this.farWorn.add(name);
        this.farSlot(FAR_SLOT.sleeve, col);
        break;
      case 'shortLeg':
        this.farWorn.add(name);
        this.farSlot(FAR_SLOT.shorts, col);
        break;
      case 'skirt':
        this.farWorn.add('shortLeg');
        this.farSlot(FAR_SLOT.shorts, col);
        this.farFlag(3);
        break;
      case 'bag':
        // A backpack (the bag's first shape) or a bag at the hip (its second).
        this.farSlot(FAR_SLOT.bag, col);
        this.farFlag(this.drawShape > 0.5 ? 2 : 1);
        break;
      case 'upperArm':
        if (this.farPair(name, FAR_BONE.upperArm, m)) this.farSlot(FAR_SLOT.arm, col);
        break;
      case 'forearm':
        if (this.farPair(name, FAR_BONE.forearm, m)) this.farSlot(FAR_SLOT.forearm, col);
        break;
      case 'hand': {
        // The right hand is the left mirrored; the far one is the same either way round, so it is drawn unmirrored.
        const h = S.farHand.copy(m);
        if (h.determinant() < 0) for (let e = 0; e < 3; e++) h.elements[e] = -h.elements[e]!;
        if (this.farPair(name, FAR_BONE.hand, h)) this.farSlot(FAR_SLOT.hand, col);
        break;
      }
      case 'thigh':
        if (this.farPair(name, FAR_BONE.thigh, m)) this.farSlot(FAR_SLOT.thigh, col);
        break;
      case 'shin':
        if (this.farPair(name, FAR_BONE.shin, m)) this.farSlot(FAR_SLOT.shin, col);
        break;
      case 'shoe':
        if (this.farPair(name, FAR_BONE.shoe, m)) {
          this.farSlot(FAR_SLOT.shoe, col);
          this.farSlot(FAR_SLOT.sole, trim);
        }
        break;
      default:
        // The face, the neck (the trunk's own), a collar, a hood, a badge, glasses: too small to show.
        break;
    }
  }

  /** The far person's bone `b` (three rows of an affine matrix) from `m`. */
  private farBone(b: number, m: THREE.Matrix4): void {
    const d = this.far.data;
    const e = m.elements;
    const o = this.farAt * FAR_TEXELS * 4 + b * 12;
    for (let r = 0; r < 3; r++) {
      d[o + r * 4] = e[r]!;
      d[o + r * 4 + 1] = e[4 + r]!;
      d[o + r * 4 + 2] = e[8 + r]!;
      d[o + r * 4 + 3] = e[12 + r]!;
    }
  }

  /** The far person's colour `k`. */
  private farSlot(k: number, c: THREE.Color): void {
    const d = this.far.data;
    const o = (this.farAt * FAR_TEXELS + FAR_COLOURS + k) * 4;
    d[o] = c.r;
    d[o + 1] = c.g;
    d[o + 2] = c.b;
    d[o + 3] = 1;
  }

  /** Shows the far person's piece of FAR_SHOW `k + 1` (characterGeometry). */
  private farFlag(k: number): void {
    this.far.data[(this.farAt * FAR_TEXELS + FAR_FLAGS) * 4 + k] = 1;
  }

  /** The next of a pair of the far person's bones from `first` (the second of a pair after the first); false past two. */
  private farPair(name: PartName, first: number, m: THREE.Matrix4): boolean {
    const k = this.farPaired.get(name) ?? 0;
    if (k > 1) return false;
    this.farPaired.set(name, k + 1);
    this.farBone(first + k, m);
    return true;
  }

  /** The second colour and style the next painted parts are put with (characterPaint). */
  private paint(trim: number, x: number, y = 0, z = 0, w = 0): void {
    this.drawTrim = trim;
    this.drawStyle[0] = x;
    this.drawStyle[1] = y;
    this.drawStyle[2] = z;
    this.drawStyle[3] = w;
  }

  /** The fade (0..1) `c` was last drawn with, or undefined when it was not drawn. */
  fadeOf(c: Character): number | undefined {
    return this.fades.get(c)?.f;
  }

  /** Clears every fade (a new session: none of the old characters fade out over the new one). */
  reset(): void {
    this.boarding.reset();
    this.avatars.reset();
    this.fades.clear();
    this.firstDrawn.length = 0;
    this.said.until = -1;
  }

  /**
   * What the next sync draws for: the camera, its drawing buffer's height in pixels, and how dark it is (0 by day to 1).
   * The renderer calls it every frame before sync.
   */
  view(camera: THREE.PerspectiveCamera, bufferHeight: number, night: number, tier: QualityTier = 'high', light: THREE.Vector3 | null = null): void {
    this.lens.camera = camera;
    this.lens.height = bufferHeight;
    this.lens.tier = tier;
    this.lens.light = light;
    this.night = night;
  }

  /**
   * Whether someone of height `s` standing at (x, y, z) could show this frame: he, or his shadow on the ground away from
   * the key light (up to SHADOW_REACH m), is within POSE_MARGIN of the camera's view. Nobody else is posed (the pose is
   * most of the crowd's time: in a street a third of the 60-odd people within 200 m are in view). Everyone is posed
   * without a lens (sync without view()).
   */
  private inSight(x: number, y: number, z: number, s: number): 'main' | 'rear' | null {
    const L = this.lensNow;
    if (!L.focal) return 'main';
    const r = POSE_MARGIN * s;
    const a = S.sightA.set(x, y + 0.9 * s, z);
    const b = S.sightB.set(x + L.shadow.x * s, y, z + L.shadow.z * s);
    for (const plane of S.sight.planes) {
      if (plane.distanceToPoint(a) >= -r || plane.distanceToPoint(b) >= -r) continue;
      if (!this.rear) return null;
      for (const side of this.rear.planes) if (side.distanceToPoint(a) < -r) return null;
      return 'rear';
    }
    return 'main';
  }

  /**
   * `localCharacterId` is the id of the character the local player controls. Other players' characters are drawn as
   * ordinary characters in their own appearance.
   */
  sync(chars: readonly Character[], camX: number, camZ: number, dt: number, localCharacterId = -1, localFade = 1): void {
    this.dt = dt;
    this.everyone = chars;
    this.nightLight.value = this.night;
    const cam = this.lens.camera;
    const L = this.lensNow;
    L.focal = 0;
    if (cam && this.lens.height > 0) {
      cam.getWorldPosition(L.at);
      cam.getWorldDirection(L.way);
      const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / cam.zoom;
      L.focal = this.lens.height / (2 * tan);
      L.corner = 1 / Math.sqrt(1 + tan * tan * (1 + cam.aspect * cam.aspect));
      S.sight.setFromProjectionMatrix(S.sightM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      // Where the top of a figure 1 m tall throws its shadow on the ground, from his feet.
      const k = this.lens.light;
      L.shadow.set(0, 0, 0);
      if (k && k.y > 1e-3) L.shadow.set(-k.x, 0, -k.z).multiplyScalar(FIGURE_TALL / k.y).clampLength(0, SHADOW_REACH);
    }
    this.far.n = 0;
    this.avatars.begin(dt);
    for (const p of this.partList) p.n = 0;
    this.camX = camX;
    this.camZ = camZ;
    for (const p of this.weapons.values()) p.n = 0;
    this.phone.n = this.envelope.n = this.leaf.n = this.note.n = this.cake.n = this.keys.n = this.money.n = 0;
    this.browsing.n = this.cigarette.n = this.glasses.n = this.things.n = this.umbrellas.n = 0;
    this.frame++;
    this.time += dt;
    this.player = null;
    for (const c of chars) {
      if (c.id === localCharacterId && !c.removed) {
        this.player = c;
        break;
      }
    }
    this.boarding.begin(dt);
    this.frameDt = dt;
    this.stared = !!this.player && this.striking(this.player);
    this.groups.clear();
    for (const c of chars) {
      const key = groupOf(c);
      if (key === 0 || c.removed || c.speed > 0.3 || (c.pos.x - camX) ** 2 + (c.pos.z - camZ) ** 2 > 2500) continue;
      const g = this.groups.get(key);
      if (g) g.push(c);
      else this.groups.set(key, [c]);
    }
    // Not everyone who sits down beside someone talks to him.
    for (const [key, g] of this.groups) if (g.length < 2 || (key < 0 && hash(g[0]!.id + g[1]!.id, 83) < 0.3)) this.groups.delete(key);
    for (const c of chars) {
      // A shove hurts nobody, so no damage event tells of it: whoever stands before him takes it in the chest.
      const shoves = c.meleeCombo === SHOVE && c.punchTimer > 0;
      if (shoves && !this.shoving.has(c)) {
        const [x, z] = [Math.sin(c.heading), Math.cos(c.heading)];
        for (const o of chars) {
          const d = o === c || !o.alive || o.vehicle ? Infinity : Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z);
          if (d < 1.9 && (o.pos.x - c.pos.x) * x + (o.pos.z - c.pos.z) * z > 0.75 * d) this.noteHit(o, x, z, 12, 'torso', 'melee');
        }
      }
      if (shoves) this.shoving.add(c);
      else this.shoving.delete(c);
    }
    this.boxed.clear();
    for (const c of chars) if (c.brain?.target?.isPlayer && fistsUp(c)) this.boxed.add(c.brain.target);
    for (const c of chars) {
      if (c.removed) continue;
      const passage = this.boarding.follow(c, camX, camZ);
      if (passage && passage.dir < 0 && passage.v.doorOpen) this.ranFrom.set(c, this.time);
      if (c.id === this.hiddenId || c.id === this.scopeHiddenId) continue;
      if (c.state === 'inVehicle') {
        // Riders come and go with their car, which does not fade: whole, and whole when they get out.
        this.fadeFor(c, true, dt).foot = false;
        const v = c.vehicle;
        // A burning car still shows who is in it (until he gets out or it blows up).
        if (!v || v.removed || v.destroyed) continue;
        if ((v.pos.x - camX) ** 2 + (v.pos.z - camZ) ** 2 > OCCUPANT_RANGE * OCCUPANT_RANGE) continue;
        // A bike's or boat's riders fade with it (riders.ts RiderMount.level).
        this.drawFade = v === this.driverSeat && c === this.player ? AT_WHEEL : v.spec.class === 'car' ? 1 : (riderMount(v)?.level ?? 1);
        const share = this.farShare(c, this.fades.get(c)!, dt);
        this.trackShot(c, dt);
        let x = v.pos.x, z = v.pos.z;
        if (v.kind === 'bus') {
          // From the kerb the whole doorway can be in shot with the bus's centre off screen.
          // Test the cab, or the path from kerb to aisle for someone getting on.
          const across = passage?.walking ? passage.x : passage || c.seat === 1 ? -0.85 : 0.58;
          const ahead = passage?.walking ? passage.z : 4.3;
          const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
          x += across * cos + ahead * sin;
          z += ahead * cos - across * sin;
        }
        const view = c === this.player ? 'main' : this.inSight(x, v.pos.y, z, c.appearance.height);
        if (!view) continue;
        this.posing = c;
        this.beginFar(share, view);
        if (passage && this.avatars.posing) this.passing(c, passage);
        else this.seated(c, v);
        this.endFar();
        continue;
      }
      if ((c.pos.x - camX) ** 2 + (c.pos.z - camZ) ** 2 > 200 * 200) continue;
      // Player characters (the local one and the other players' in multiplayer) are whole at once; pedestrians fade in.
      const whole = c === this.player || c.role === 'player' || !!c.talk || this.saysNow(c) || !!this.aboard?.has(c);
      const fade = this.fadeFor(c, whole, dt);
      fade.foot = true;
      // In the move to eye level under a low awning, fade this screen's player as one figure.
      this.drawFade = c === this.player ? localFade : fade.f * (whole ? 1 : this.offTheLens(c, fade, dt));
      const share = this.farShare(c, fade, dt);
      this.trackShot(c, dt);
      const view = c === this.player ? 'main' : this.inSight(c.pos.x, c.pos.y, c.pos.z, c.appearance.height);
      if (!view) {
        this.poseUnseen(c, dt);
        continue;
      }
      this.posing = c;
      this.beginFar(share, view);
      if (passage && this.avatars.posing) this.passing(c, passage);
      else this.poseOnFoot(c, dt);
      this.endFar();
    }
    this.boarding.end(camX, camZ);
    // Characters removed while drawn on foot (a body or a despawned ped) fade out where they were; the rest are gone.
    for (const [c, s] of this.fades) {
      if (s.frame === this.frame) continue;
      if (!s.out && c.removed && s.f > 0 && s.foot) s.out = true;
      if (s.out) s.f -= dt / PED_FADE_OUT;
      if (!s.out || s.f <= 0) {
        this.fades.delete(c);
        continue;
      }
      s.frame = this.frame;
      // (The gun in his hand is posed from its state, which goes on until he is gone.)
      this.trackShot(c, dt);
      const view = this.inSight(c.pos.x, c.pos.y, c.pos.z, c.appearance.height);
      if (!view) {
        this.poseUnseen(c, dt);
        continue;
      }
      this.drawFade = s.f;
      this.posing = c;
      this.beginFar(s.far, view);
      this.poseOnFoot(c, dt);
      this.endFar();
    }
    this.drawFade = 1;
    this.avatars.end(chars);
    for (const [id, a] of this.lie) if (a.frame !== this.frame) this.lie.delete(id);
    for (const [id, s] of this.guns) {
      if (s.frame === this.frame) continue;
      this.guns.delete(id);
      this.spareGuns.push(s);
    }
    const finish = (p: Part) => {
      p.mesh.count = p.n;
      // Most fallback parts are empty once the scanned bodies have loaded.
      // Keep them out of the render list and every light's shadow pass.
      p.mesh.visible = p.n > 0;
      if (!p.n) return;
      const geo = p.mesh.geometry;
      uploadLive(p.mesh.instanceMatrix, p.n);
      if (p.mesh.instanceColor) uploadLive(p.mesh.instanceColor, p.n);
      uploadLive(geo.getAttribute('instanceFade') as THREE.BufferAttribute, p.n);
      if (p.shape) uploadLive((geo.getAttribute('instanceShape') ?? geo.getAttribute('instanceKind')) as THREE.BufferAttribute, p.n);
      if (p.trim) {
        uploadLive(geo.getAttribute('instanceTrim') as THREE.BufferAttribute, p.n);
        uploadLive(geo.getAttribute('instanceStyle') as THREE.BufferAttribute, p.n);
      }
      if (p.parent) for (let k = 0; k < 3; k++) uploadLive(geo.getAttribute(`instanceParent${k}`) as THREE.BufferAttribute, p.n);
    };
    for (const p of this.partList) finish(p);
    for (const p of this.weapons.values()) finish(p);
    // The guns' action and magazine offsets: the instances drawn, nothing for a gun nobody holds.
    for (const p of this.gunParts.keys()) {
      uploadLive(p.mesh.geometry.getAttribute('instanceAction') as THREE.BufferAttribute, p.n);
      uploadLive(p.mesh.geometry.getAttribute('instanceMag') as THREE.BufferAttribute, p.n);
    }
    finish(this.phone);
    finish(this.envelope);
    finish(this.leaf);
    finish(this.note);
    finish(this.cake);
    finish(this.keys);
    finish(this.money);
    finish(this.browsing);
    finish(this.cigarette);
    finish(this.glasses);
    this.drops(dt);
    finish(this.things);
    finish(this.umbrellas);
    const far = this.far;
    far.geometry.instanceCount = far.n;
    far.mesh.visible = far.n > 0;
    if (far.n) {
      for (const name of FAR_ATTRIBUTES) uploadLive(far.geometry.getAttribute(name) as THREE.BufferAttribute, far.n);
      // The rows of the texture the people drawn are in, and of the last only as much as they take.
      const end = far.n * FAR_TEXELS * 4;
      far.bones.clearUpdateRanges();
      for (let at = 0; at < end; at += FAR_WIDTH * 4) far.bones.addUpdateRange(at, Math.min(FAR_WIDTH * 4, end - at));
      far.bones.needsUpdate = true;
    }
  }

  /**
   * The fade `c` is drawn with this frame: 0 the first time (the player, riders and a scene's cast whole at once), then up by
   * dt / PED_FADE_IN a frame.
   */
  private fadeFor(c: Character, whole: boolean, dt: number): Fade {
    let s = this.fades.get(c);
    if (!s) {
      s = { f: whole ? 1 : 0, out: false, frame: this.frame, foot: false, far: 0, farKnown: false, lens: -1, touches: false };
      this.fades.set(c, s);
      if (!whole) {
        this.firstDrawn.push({ id: c.id, x: c.pos.x, z: c.pos.z, fade: 0, frame: this.frame });
        if (this.firstDrawn.length > FIRST_DRAWN_LOG) this.firstDrawn.shift();
      }
    } else {
      s.f = whole ? 1 : Math.min(1, s.f + dt / PED_FADE_IN);
      s.out = false;
    }
    s.frame = this.frame;
    return s;
  }

  /** Those in the streetcars' seats (people/streetcarRiders.ts): never faded in. */
  aboard: ReadonlySet<Character> | null = null;
  ferryDeck?: Act['steps'];
  launch?: HarbourHopView;

  private poseOnFoot(c: Character, dt: number): void {
    let anim = this.lie.get(c.id);
    if (!anim) {
      anim = { stroke: 0, crawl: 0, lie: c.state === 'dead' || c.state === 'knocked' ? 1 : 0, walk: c.speed > 0.3 ? 1 : 0, air: c.onGround ? 0 : 1, ease: 0, frame: 0, yaw: c.heading, turn: 0, shift: 0, stepper: -1, loose: 1, feet: [makeFoothold(), makeFoothold()], raw: c.animPhase, phase: c.animPhase, px: c.pos.x, pz: c.pos.z, speed: c.speed, held: -1, still: false, slump: c.state === 'dead' ? 1 : 0, guard: -1, kneel: 0 };
      this.lie.set(c.id, anim);
    }
    anim.frame = this.frame;
    const flight = diveTime(c, this.ground);
    if (anim.plunge && flight < 0 && c.state !== 'swimming') anim.plunge = undefined;
    const exit = this.boarding.boatExit(c);
    if (exit) {
      const mount = riderMount(exit.v);
      if (mount) {
        anim.crawl = 0;
        return this.riding(c, exit.v, mount, 0, anim, exit);
      }
    }
    if (c.state === 'entering' && c.enterTarget?.spec.class === 'boat') {
      const mount = riderMount(c.enterTarget);
      if (mount) {
        this.turnAndFall(c, anim, dt);
        return this.riding(c, c.enterTarget, mount, 0, anim);
      }
      if (anim.water) return this.swim(c, anim, dt);
    }
    if (flight >= 0) {
      this.turnAndFall(c, anim, dt);
      if (flight <= DIVE_END.close) {
        const plunge = anim.plunge ??= { t: 0, speed: 0 };
        plunge.speed = -c.vel.y;
        plunge.t = (WATER_Y - c.pos.y - SKELETON.hipY * c.appearance.height) / plunge.speed;
      }
      return this.dive(c, flight);
    }
    if (this.avatars.posing && c.state !== 'swimming' && !(c.state === 'dead' && c.sit > SLUMP_FROM)) {
      this.turnAndFall(c, anim, dt);
      return this.poseAvatar(c);
    }
    if (c.sit > 0 && (c.state === 'normal' || (c.state === 'dead' && c.sit > SLUMP_FROM))) return this.onBench(c, anim, dt);
    this.pose(c, anim, dt);
  }

  // ---------------------------------------------------------------------------
  // Matrices

  /**
   * A limb hanging from joint a to joint b (its local -y runs from a towards b), its local x turned
   * towards `side`, its length scaled by `sy`. Leaves the unit basis in S.bx/by/bz.
   */
  private bone(part: Part, a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3, sy: number, color: number, girth = 1): void {
    const Y = S.by.subVectors(a, b);
    const l = Y.length();
    if (l > 1e-9) Y.divideScalar(l);
    else Y.set(0, 1, 0);
    const X = S.bx.copy(side).addScaledVector(Y, -side.dot(Y));
    if (X.lengthSq() < 1e-10) {
      // `side` runs along the bone: take the twist from the world axis least aligned with it.
      if (Math.abs(Y.y) < 0.9) X.set(0, 1, 0).addScaledVector(Y, -Y.y);
      else X.set(1, 0, 0).addScaledVector(Y, -Y.x);
    }
    X.normalize();
    const Z = S.bz.crossVectors(X, Y);
    S.inst.makeBasis(X, Y, Z).scale(S.sc.set(girth, sy, girth)).setPosition(a);
    this.put(part, S.inst, color);
  }

  /** Upper arm, forearm and hand from the shoulder to the elbow to the centre of the hand. */
  private arm(shoulder: THREE.Vector3, elbow: THREE.Vector3, hand: THREE.Vector3, side: THREE.Vector3, c: Character): void {
    const s = c.appearance.height;
    const a = c.appearance;
    const wrist = S.wrist.copy(elbow).lerp(hand, SKELETON.forearm / (SKELETON.forearm + SKELETON.hand));
    const local = c === this.player;
    const g = woman(c, local) ? WOMAN.arm : 1;
    // Which way the upper arm's outside faces in its own frame (its x is `side` for both arms), for a patch on it.
    const out = shoulder === S.shR ? -1 : 1;
    if (shortSleeved(c, local)) {
      // A bare arm, slimmer than a sleeve, with the sleeve over its top.
      this.bone(this.parts.sleeve, shoulder, elbow, side, s, a.shirt, g);
      this.paint(0, 0);
      this.bone(this.parts.upperArm, shoulder, elbow, side, s, a.skin, BARE_ARM * g);
      this.bone(this.parts.forearm, elbow, wrist, side, s, a.skin, BARE_ARM * g);
    } else {
      // An officer's sleeve carries the force's patch: navy with a gold edge.
      this.paint(0x1b2550, 1, out, c.isLaw ? 1 : 0);
      this.bone(this.parts.upperArm, shoulder, elbow, side, s, a.shirt, g);
      this.bone(this.parts.forearm, elbow, wrist, side, s, a.shirt, g);
    }
    // The right hand is the left one mirrored (mirroredHand), its palm to the body as the left's is.
    S.inst.makeBasis(S.bx, S.by, S.bz).scale(S.sc.set(out * s * g, s, s * g)).setPosition(hand);
    this.put(this.parts.hand, S.inst, a.skin);
  }

  /** Thigh and shin from the hip to the knee to the ankle: trouser legs, or shorts over bare ones. */
  private leg(hip: THREE.Vector3, knee: THREE.Vector3, ankle: THREE.Vector3 | null, side: THREE.Vector3, c: Character): void {
    const s = c.appearance.height;
    const a = c.appearance;
    const local = c === this.player;
    const g = woman(c, local) ? WOMAN.leg : 1;
    const shorts = inShorts(c, local);
    // (Bare legs under shorts, or under a skirt or a dress: CrowdView.skirt.)
    if (shorts || skirtOf(c)) {
      if (shorts) this.bone(this.parts.shortLeg, hip, knee, side, s, a.pants, g);
      this.bone(this.parts.thigh, hip, knee, side, s, a.skin, BARE_LEG * g);
      if (ankle) this.bone(this.parts.shin, knee, ankle, side, s, a.skin, BARE_LEG * g);
    } else {
      this.bone(this.parts.thigh, hip, knee, side, s, a.pants, g);
      if (ankle) this.bone(this.parts.shin, knee, ankle, side, s, a.pants, g);
    }
  }

  /** Arm by two-bone IK from the shoulder to a hand target, the elbow bending towards `pole`. Returns the hand. */
  private armTo(shoulder: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, side: THREE.Vector3, c: Character): THREE.Vector3 {
    const s = c.appearance.height;
    if (this.live) return this.reachFor(this.live, shoulder === S.shR ? 1 : 0, target, pole);
    solveTwoBone(shoulder.x, shoulder.y, shoulder.z, target.x, target.y, target.z, SKELETON.upperArm * s, (SKELETON.forearm + SKELETON.hand) * s, pole.x, pole.y, pole.z, ik);
    S.elbow.set(ik.mx, ik.my, ik.mz);
    S.hand.set(ik.ex, ik.ey, ik.ez);
    this.arm(shoulder, S.elbow, S.hand, side, c);
    return S.hand;
  }

  /** Limb direction in the body frame: pitched (- forward) after spreading `spread` away from the body on side `sign`. */
  private limbDir(pitch: number, spread: number, sign: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(Math.sin(sign * spread), -Math.cos(spread) * Math.cos(pitch), -Math.cos(spread) * Math.sin(pitch)).transformDirection(S.body);
  }

  /** Arm by angles in the body frame: shoulder pitch, abduction, elbow flex forward and elbow bend outward. */
  private armFK(shoulder: THREE.Vector3, sign: number, pitch: number, abduct: number, elbowFwd: number, elbowOut: number, c: Character): void {
    const s = c.appearance.height;
    S.elbow.copy(shoulder).addScaledVector(this.limbDir(pitch, abduct, sign, S.d1), SKELETON.upperArm * s);
    S.hand.copy(S.elbow).addScaledVector(this.limbDir(pitch - elbowFwd, abduct + elbowOut, sign, S.d2), (SKELETON.forearm + SKELETON.hand) * s);
    this.arm(shoulder, S.elbow, S.hand, S.left, c);
  }

  /**
   * Leg by angles in the body frame: hip pitch (- forward), spread, knee flex; the foot at right angles to
   * the shin, its toes turned towards the knee by `ankle` (negative points them).
   */
  private legFK(hip: THREE.Vector3, sign: number, pitch: number, spread: number, knee: number, ankle: number, c: Character): void {
    const s = c.appearance.height;
    S.knee.copy(hip).addScaledVector(this.limbDir(pitch, spread, sign, S.d1), SKELETON.thigh * s);
    S.ankle.copy(S.knee).addScaledVector(this.limbDir(pitch + knee, spread, sign, S.d2), SKELETON.shin * s);
    this.leg(hip, S.knee, S.ankle, S.left, c);
    S.e.set(pitch + knee - ankle, 0, sign * spread, 'YXZ');
    S.inst.copy(S.body).multiply(S.rot.makeRotationFromEuler(S.e)).scale(S.sc.set(1, s, s)).setPosition(S.ankle);
    this.put(this.parts.shoe, S.inst, 0xffffff);
  }

  /** Shoe at the ankle, facing `yaw`, pitched (+ toe up). */
  private shoe(ankle: THREE.Vector3, yaw: number, pitch: number, s: number): void {
    S.e.set(-pitch, yaw, 0, 'YXZ');
    S.q.setFromEuler(S.e);
    S.inst.compose(ankle, S.q, S.sc.set(1, s, s));
    this.put(this.parts.shoe, S.inst, 0xffffff);
  }

  /** Torso, neck, head and hair or hat on the body frame S.body at the pelvis, the head turned and pitched (- up). Sets S.neck. */
  private torso(c: Character, pelvis: THREE.Vector3, headPitch: number, headYaw = 0): void {
    const a = c.appearance;
    const s = a.height;
    // Everyone in a player's character (his own and the other players' in a room) is dressed as the player, so a room
    // sees each player as he sees himself.
    const player = c.role === 'player';
    const she = woman(c, c === this.player);
    const d = dressOf(c, this.dress);
    S.inst.copy(S.body).scale(S.sc.set(a.build, s, a.build)).setPosition(pelvis);
    this.drawShape = she ? 1 : 0;
    this.paint(d.inner, d.top, d.zip ? 1 : 0, d.tie, d.carry);
    this.put(this.parts.torso, S.inst, a.shirt);
    // A hoodie's hood lies down behind the neck; a backpack on the back or a bag at the left hip (the bag's second shape).
    if (d.top === 5) this.put(this.parts.hood, S.inst, a.shirt);
    if (d.carry) {
      const shape = this.drawShape;
      this.drawShape = d.carry === 2 ? 1 : 0;
      const near = she && d.carry === 1 ? S.rot2.copy(S.inst).multiply(S.rot.makeTranslation(0, 0, PACK_IN)) : S.inst;
      this.put(this.parts.bag, near, d.bag);
      this.drawShape = shape;
    }
    if (d.untucked && player) {
      // The player's jacket ends at a ribbed band over his belt, which shows under it from the camera behind him.
      this.hemMatrix.copy(S.inst).multiply(S.rot.makeTranslation(0, PLAYER_HEM.y - 0.035 * PLAYER_HEM.k, 0)).multiply(S.rot2.makeScale(1, PLAYER_HEM.k, 1));
      this.put(this.parts.hem, this.hemMatrix, a.shirt);
    } else if (d.untucked) this.put(this.parts.hem, S.inst, a.shirt);
    if (d.collar) this.put(this.parts.collar, S.inst, a.shirt);
    this.paint(d.belt, d.belt ? 1 : 0, d.jeans ? 1 : 0);
    this.put(this.parts.hips, S.inst, d.skirt === 2 ? a.shirt : a.pants);
    this.skirtAt = d.skirt ? this.parts.thigh.n : -1;
    this.skirtColour = d.skirt === 2 ? a.shirt : a.pants;
    this.drawShape = 0;
    this.put(this.parts.neck, S.inst, a.skin);
    if (c.isLaw) {
      // Cut to the man's torso: on hers it is drawn in a little, so the badge lies on her chest and the belt on her hips.
      if (she) S.inst.copy(S.body).scale(S.sc.set(a.build * WOMAN.badge.x, s, a.build * WOMAN.badge.z)).setPosition(pelvis);
      this.put(this.parts.badge, S.inst, 0xffffff);
    }
    S.neck.set(0, 1, 0).transformDirection(S.body).multiplyScalar(SKELETON.neckY * s).add(pelvis);
    S.e.set(headPitch, headYaw, 0, 'YXZ');
    // Faces of their own width, a woman's a little narrower; everything worn on the head goes with it.
    const wide = (she ? 0.95 : 1) * (0.95 + 0.1 * seeded(c.id, 57));
    S.inst.copy(S.body).multiply(S.rot.makeRotationFromEuler(S.e)).scale(S.sc.set(s * wide, s, s)).setPosition(S.neck);
    // Brows in the hair's colour, heavier or lighter by his id, and a beard on some men (characterPaint's FACE).
    this.drawShape = she ? 1 : 0;
    this.paint(a.hair, she ? 0 : beardOf(c), she ? 1 : 0, seeded(c.id, 58));
    this.put(this.parts.head, S.inst, a.skin);
    this.drawShape = 0;
    this.put(this.parts.face, S.inst, 0xffffff);
    // How the hair is worn, by his or her id: cropped (the cap alone), swept, long, tied back or full; the cap shows
    // under a hat at the sides and the nape.
    const h = seeded(c.id, 23);
    this.paint(a.skin, 0);
    if (a.hat) {
      this.put(this.parts.hat, S.inst, a.hat);
      // Long hair shows under a cap; or the cap of hair does.
      this.put(she && h < 0.7 ? this.parts.hairLong : this.parts.hair, S.inst, a.hair);
    } else {
      this.put(this.parts.hair, S.inst, a.hair);
      if (player) {
        // The player's is cropped.
      } else if (she) {
        if (h < 0.45) this.put(this.parts.hairLong, S.inst, a.hair);
        else if (h < 0.75) this.put(this.parts.hairTail, S.inst, a.hair);
        else if (h < 0.88) this.put(this.parts.hairFull, S.inst, a.hair);
        else this.put(this.parts.hairSweep, S.inst, a.hair);
      } else if (h > 0.86) this.put(this.parts.hairFull, S.inst, a.hair);
      else if (h > 0.45) this.put(this.parts.hairSweep, S.inst, a.hair);
    }
    // Glasses on some (clear lenses in a frame of their own colour), and sunglasses on a few more, by day.
    const specs = player ? 0 : seeded(c.id, 24);
    if (specs > GLASSES_FROM || (specs > SUNGLASSES_FROM && this.night < 0.5)) {
      const sun = specs <= GLASSES_FROM;
      this.paint(0, sun ? 1 : 0);
      this.put(this.parts.glasses, S.inst, sun ? FRAMES[Math.floor(seeded(c.id, 60) * 2) * 2]! : FRAMES[Math.floor(seeded(c.id, 60) * FRAMES.length)]!);
    }
  }

  /** Body frame axes into S.left/up/fwd and the shoulder joints into S.shL/shR. */
  private shoulders(c: Character, pelvis: THREE.Vector3): void {
    const s = c.appearance.height;
    S.left.set(1, 0, 0).transformDirection(S.body);
    S.up.set(0, 1, 0).transformDirection(S.body);
    S.fwd.set(0, 0, 1).transformDirection(S.body);
    // Drawn nearer the spine and lower than the simulation's joints (DRAWN_SHOULDER): hands go where it puts them.
    const sx = (DRAWN_SHOULDER.x * c.appearance.build + DRAWN_SHOULDER.pad) * (woman(c, c === this.player) ? WOMAN.shoulders : 1);
    const shY = (SKELETON.shoulderY - DRAWN_SHOULDER.drop) * s;
    S.shL.copy(pelvis).addScaledVector(S.up, shY).addScaledVector(S.left, sx);
    S.shR.copy(pelvis).addScaledVector(S.up, shY).addScaledVector(S.left, -sx);
    // The tops of the arms are held to the chest's turn here (shoulderFrame).
    this.chestTurn.setFromRotationMatrix(S.body);
    this.chestOf = c;
  }

  /** The weapon pose's frame as a matrix (into `out`): x its left, y up, z along the barrel, at its origin. */
  private gunBasis(w: WeaponPose, out: THREE.Matrix4): THREE.Matrix4 {
    S.bx.set(w.left.x, w.left.y, w.left.z);
    S.by.set(w.up.x, w.up.y, w.up.z);
    S.bz.set(w.dir.x, w.dir.y, w.dir.z);
    return out.makeBasis(S.bx, S.by, S.bz).setPosition(w.origin.x, w.origin.y, w.origin.z);
  }

  /**
   * `m` kicked by `e` (0..1) of `gun`'s recoil (fx/gunMotion.ts): about its pivot the muzzle thrown up, turned aside
   * and rolled by the shudder of shot `n`, and pushed back along the barrel.
   */
  private kicked(m: THREE.Matrix4, gun: Gun, c: Character, e: number, n: number): THREE.Matrix4 {
    if (!(e > 0)) return m;
    const r = recoilOf(gun);
    const pts = WEAPON_POINTS[gun as GunId] ?? WEAPON_POINTS.pistol;
    const pv: P3 = r.pivot === 'grip' ? pts.grip : pts.stock;
    shudder(c.id, n, S.shake);
    S.e.set(-r.pitch * e, r.yaw * S.shake.yaw * e, r.roll * S.shake.roll * e, 'YXZ');
    m.multiply(S.rot.makeTranslation(pv.x, pv.y, pv.z - r.back * e))
      .multiply(S.rot2.makeRotationFromEuler(S.e))
      .multiply(S.rot.makeTranslation(-pv.x, -pv.y, -pv.z));
    return m;
  }

  /**
   * Eases `c`'s gun (`m`, the base pose, in place) out of where it was: on a change of hold, from the pose drawn last
   * frame, over HOLD_EASE; from his hip over RAISE_TIME when a gun has just come into his hand. Both run in his hip
   * frame (they move with him), and a shot ends them at once. Keeps this frame's pose for the next change.
   */
  private eased(m: THREE.Matrix4, c: Character, t: Trunk, st: GunState, gun: Gun, mode: string): void {
    const H = S.hip.makeRotationY(t.hipYaw).setPosition(c.pos.x, c.pos.y, c.pos.z);
    if (st.raise) {
      this.holster(gun, c, st.from);
      st.ease = 0;
      st.easeTime = RAISE_TIME;
      st.raise = false;
    } else if (st.hasHeld && mode !== st.mode) {
      st.from.copy(st.held);
      st.ease = 0;
      st.easeTime = HOLD_EASE;
    }
    st.mode = mode;
    if (st.age === 0 && c.shotTimer > 0) st.ease = Infinity;
    if (st.ease < st.easeTime) {
      const u = ease01(st.ease / st.easeTime);
      S.inv.multiplyMatrices(H, st.from).decompose(S.pa, S.qa, S.one);
      m.decompose(S.pb, S.qb, S.one);
      m.compose(S.pa.lerp(S.pb, u), S.qa.slerp(S.qb, u), S.one.set(1, 1, 1));
    }
    st.held.multiplyMatrices(S.inv.copy(H).invert(), m);
    st.hasHeld = true;
  }

  /**
   * Where a gun comes up from (`out`, in his hip frame: x left, y up, z ahead): a pistol out of the holster at his
   * right hip pointing at the ground, a long gun low at the right hip pointing down and ahead across him.
   */
  private holster(gun: Gun, c: Character, out: THREE.Matrix4): void {
    const s = c.appearance.height;
    const x = -(hipSpread(c.appearance.build) + 0.09);
    const pistol = gun === 'pistol';
    const dir = S.bz.set(pistol ? 0 : 0.3, pistol ? -0.97 : -0.6, pistol ? 0.25 : 0.74).normalize();
    const left = S.bx.set(1, 0, 0).addScaledVector(dir, -dir.x).normalize();
    const up = S.by.crossVectors(dir, left);
    out.makeBasis(left, up, dir);
    const g = (WEAPON_POINTS[gun as GunId] ?? WEAPON_POINTS.pistol).grip;
    const gx = x + (pistol ? 0 : 0.03);
    const gy = (pistol ? 0.86 : 0.9) * s;
    const gz = (pistol ? 0.03 : 0.16) * s;
    out.setPosition(gx - (left.x * g.x + up.x * g.y + dir.x * g.z), gy - (left.y * g.x + up.y * g.y + dir.y * g.z), gz - (left.z * g.x + up.z * g.y + dir.z * g.z));
  }

  /**
   * Puts gun `gun` at `m` with its action `act` (back, up) and its magazine moved by `mag` (weapon frame), and keeps
   * it as drawn for `st` (muzzleOf, gunFrameOf).
   */
  private putGun(gun: Gun, m: THREE.Matrix4, act: Action | null, mag: THREE.Vector3 | null, st: GunState | undefined): void {
    const part = this.weaponPart(gun);
    const a = this.gunParts.get(part);
    const i = part.n;
    if (a && i < part.mesh.instanceMatrix.count) {
      a.action[i * 2] = act?.back ?? 0;
      a.action[i * 2 + 1] = act?.up ?? 0;
      a.mag[i * 3] = mag?.x ?? 0;
      a.mag[i * 3 + 1] = mag?.y ?? 0;
      a.mag[i * 3 + 2] = mag?.z ?? 0;
    }
    this.put(part, m, 0xffffff);
    if (st) {
      const tip = (WEAPON_POINTS[gun as GunId] ?? WEAPON_POINTS.pistol).tip;
      st.gun.copy(m);
      st.muzzle.set(tip.x, tip.y, tip.z).applyMatrix4(m);
      st.drawn = this.frame;
    }
  }

  // ---------------------------------------------------------------------------
  // Poses

  private pose(c: Character, anim: Anim, dt: number): void {
    this.turnAndFall(c, anim, dt);
    if (c.state === 'swimming') this.swim(c, anim, dt);
    else if (anim.lie > 0.001) this.lying(c, anim.lie);
    else this.upright(c, anim, dt);
  }

  // ---------------------------------------------------------------------------
  // Scanned bodies

  /**
   * Someone on foot with a scanned body (avatars.ts): what he is doing goes to his Body, which moves him by motion
   * capture, and his hands are brought to what he holds. A raised gun is where the simulation has it (shots leave from its
   * barrel); a lowered one goes with the body that carries it.
   */
  private poseAvatar(c: Character, walk: Walk | null = null): void {
    const a = this.act;
    const s = c.appearance.height;
    const t = trunkPose(c, this.trunk);
    const local = c === this.player;
    const down = c.state === 'dead' || (c.state === 'knocked' && c.knockTimer > UP_BEFORE);
    const entering = c.state === 'entering';
    const mode = c.brain?.mode;
    const cower = mode === 'cower' && c.state === 'normal' && !(c.staggerTimer > 0);
    const handsUp = cower && cowerHandsUp(c, this.player);
    const weapon = c.inventory.current;
    const up = c.state === 'normal' && !cower;
    const armed = isGun(weapon) && up;
    const aim = aimed(c) && up;
    const punching = weapon === 'fists' && up && c.punchTimer > 0;
    // Once he has struck, his fists stay up a moment.
    const anim = this.lie.get(c.id);
    if (anim && c.isPlayer && c.talk) anim.guard = 0;
    else if (anim && (punching || this.boxed.has(c))) anim.guard = Math.max(anim.guard, this.time + GUARD_FOR);
    const fists = weapon === 'fists' && up && (punching || aim || fistsUp(c) || (!!anim && this.time < anim.guard && !runsOff(c)));
    const held = !isGun(weapon) && weapon !== 'fists' && up ? weapon : null;
    const swingAt = held && c.punchTimer > 0 ? clamp(1 - c.punchTimer / SWING_TIME, 0, 1) : -1;
    const blow = punching ? clamp(1 - c.punchTimer / PUNCH_TIME, 0, 1) : -1;
    const combo = c.meleeCombo === SHOVE ? PUSH : (((c.meleeCombo + 2) % 3) + 3) % 3;
    const calm = up && !armed && !held && !fists;
    const reaching = local && !walk && (calm || (armed && weapon === 'pistol' && !aim && !reloading(c) && c.shotTimer <= 0))
      && this.handles.begin(c, armed);
    const texting = calm && c.speed < 0.3 && c.sit <= 0 && c.role === 'civilian' && c.hailTimer <= 0 && (mode === 'idle' || mode === 'cross') && hash(c.id, 41) < 0.4;
    // Someone out on his own may be on the phone as he goes; at a wall, a stop or on a bench one in a few reads his.
    const idles = calm && (c.act === 'lean' || c.act === 'smoke' || c.act === 'wait') && c.speed < 0.3;
    // What he does about something that has happened (sim/crowd.ts); stepping back from it too.
    const helps = calm && c.act === 'help' && c.speed < 0.3;
    const watches = calm && (c.act === 'film' || c.act === 'gawk') && c.speed < 1.2 ? c.act : null;
    // A seller puts the phone down to greet whoever steps up to this stall.
    const customer = idles && !c.talk && c.phoneTimer <= 0 ? marketCustomer(c, this.player) : null;
    const alone = calm && !customer && c.role === 'civilian' && !c.isPlayer && c.owner === 'ped' && c.hailTimer <= 0 && !c.talk && !this.speakerOf(c);
    const habit = hash(c.id, 81);
    const ordering = c.brain?.elm === 'coffee';
    const elm = idles && c.act === 'wait' && c.brain?.mode === 'browse' && c.brain.phase === 1 && c.phoneTimer <= 0 && !c.talk ? c.brain.elm : undefined;
    const job = calm && elmAtWork(c) ? c.brain!.elmJob : undefined;
    const paper = elm === 'reader' || elm === 'vinyl' ? elm : null;
    const phone = !reaching && calm && !ordering && !elm && !job && (this.onPhone(c) || c.act === 'call' || (alone && c.sit <= 0 && c.act !== 'smoke' && c.speed < 2.2 && (!mode || mode === 'wander' || mode === 'cross' || idles) && habit < (idles ? 0.2 : 0.07)));
    const smokes = idles && c.act === 'smoke';
    const drinks = calm && c.sit >= 0.999 && (c.act === 'pint' || c.act === 'whiskey') ? GLASSES[c.act] : null;
    const reads = alone && !elm && !job && !phone && !drinks && (idles ? !smokes && habit < 0.62 : c.sit >= 0.999 && habit < 0.45);

    a.x = c.pos.x;
    a.y = c.pos.y;
    a.z = c.pos.z;
    a.yaw = t.hipYaw;
    a.vx = entering ? Math.sin(c.heading) * 1.8 : c.vel.x;
    a.vz = entering ? Math.cos(c.heading) * 1.8 : c.vel.z;
    a.grounded = c.onGround || entering;
    a.ashore = anim?.water?.frame === this.frame - 1 && c.state === 'normal' && c.onGround && c.pos.y < WATER_Y;
    // The first wading tick can still carry the deeper float height. The
    // shallows start at SWIM_DEPTH, even under a bridge or a rock arch.
    if (a.ashore) a.y = Math.max(a.y, WATER_Y - SWIM_DEPTH);
    if (walk) {
      // Walking up to a car's door: where he is drawn, not where the simulation has him already.
      const { v } = walk;
      const [sin, cos] = [Math.sin(v.heading), Math.cos(v.heading)];
      a.x = v.pos.x + walk.x * cos + walk.z * sin;
      a.z = v.pos.z - walk.x * sin + walk.z * cos;
      a.y = (c.state === 'entering' ? c.pos.y : v.pos.y) + walk.y;
      a.yaw = v.heading + walk.yaw;
      a.vx = walk.vx * cos + walk.vz * sin;
      a.vz = -walk.vx * sin + walk.vz * cos;
      // Inside the bus the animation is on its floor. The terrain IK would plant both
      // shoes on the road below it.
      a.grounded = v.kind !== 'bus' || walk.y === 0;
    }
    if (anim) {
      anim.kneel = moveTowards(anim.kneel, helps ? KNEELS_IN * s : 0, this.dt * 0.7);
      a.x += Math.sin(c.heading) * anim.kneel;
      a.z += Math.cos(c.heading) * anim.kneel;
    }
    a.panic = mode === 'flee';
    a.sit = walk?.sits ? 1 : c.state === 'normal' ? c.sit : 0;
    a.seatY = walk?.sits ? STREETCAR_SIT : BENCH_SIT.hipY + c.seatLift;
    a.phone = phone ? 1 : 0;
    if (phone && local) {
      // Kai listens to the caller. Keep his mouth still between voiced replies instead of
      // borrowing the babble of a passerby on their own call.
      const face = this.avatars.mien;
      face.speaks = 1;
      const elapsed = this.said.lasts - (this.said.until - this.time);
      face.brow = 0.45 * smoothstep(0.08, 0.36, elapsed) * (1 - smoothstep(0.4, 0.9, elapsed));
    }
    a.reads = reads && c.sit > 0 ? 1 : 0;
    a.back = idles && (c.act === 'lean' || smokes) ? 1 : 0;
    a.wall = LEAN_OUT;
    const works = calm && c.act === 'work' && c.speed < 0.3 && !this.speakerOf(c) ? this.taskOf(c) : null;
    if (works) [a.task, a.taskFor] = [works.is, works.at];
    a.pleads = handsUp && c.sit <= 0 && c.speed < 0.3 && this.saysNow(c);
    a.mode = down ? 'fall' : (cower && !handsUp) || helps ? 'crouch' : handsUp && c.sit <= 0 && c.speed < 0.3 ? (a.pleads ? 'talk' : 'listen') : watches ? 'move' : works ? 'work' : a.sit > 0 ? 'sit' : phone || !calm ? 'move' : c.shopAct === 3 ? 'talk' : c.shopAct === 2 ? 'text' : c.hailTimer > 0 && !local ? 'wave' : texting || (reads && c.sit <= 0) ? 'text' : c.talk && c.speed < 0.3 ? (c.talk.speaks ? 'talk' : 'listen') : mode === 'chat' && c.speed < 0.3 ? (this.speaking(c) ? 'talk' : 'listen') : 'move';

    if (customer && a.mode === 'move') a.mode = 'talk';
    const greeting = a.mode === 'wave' && (c.brain?.kestrel === 'host' || c.brain?.kestrel === 'friend');
    if (greeting) a.mode = 'move';

    // The chest a gun, a guard or a swing turns, rocked back by a shot.
    let kick = 0;
    if (armed) {
      weaponPoseInto(c, this.wp, t);
      kick = this.kickOf(c);
    }
    const w = this.wp;
    const long = armed && weapon !== 'pistol' && weapon !== 'rocket';
    const raised = armed && w.mode === 'raised';
    let lean = t.lean;
    let yaw = t.chestYaw;
    if (held) yaw += this.heldTwist(held, swingAt, aim, combo);
    if (fists) {
      const g = guardAt(blow, combo);
      yaw += g.turn;
      lean += 0.1 + g.lean;
    }
    if (kick > 0) {
      const r = recoilOf(w.weapon);
      lean -= r.lean * kick;
      yaw -= r.twist * kick;
    }
    a.lunge = fists ? 0.26 * guardOut.out : 0;
    // Run from his car under fire, he keeps down with his hands over his head for the first of the way.
    const ran = up && !armed && !fists && !held && !walk && c.speed > 2 ? 1 - smoothstep(RUNS_LOW - 0.6, RUNS_LOW, this.time - (this.ranFrom.get(c) ?? -Infinity)) : 0;
    a.crouch = Math.max(c.crouch, 0.42 * ran);
    a.aim = aim || fists || swingAt >= 0 ? 1 : 0;
    if (c.ovation && a.mode === 'sit') {
      // Roll back in the chair, then catch a breath. Keep the pelvis on the stool.
      const t = c.ovation.age;
      const end = c.ovation.finale ? 2.95 : 1.5;
      a.aim = smoothstep(0, 0.25, t) * (1 - smoothstep(end - 0.44, end, t));
      lean = (c.ovation.finale ? -0.065 : -0.13) + 0.065 * Math.sin(t * 21) - 0.09 * Math.sin(t * 5);
      yaw = c.heading + 0.054 * Math.sin(t * 6);
    }
    a.chest.setFromEuler(S.e.set(lean, yaw, 0, 'YXZ'));
    a.stance = aim || fists ? 1 : 0;
    a.brace = raised && long ? 1 : raised && weapon === 'pistol' ? 0.4 : 0;
    a.shoulder.set(w.shoulder.x, w.shoulder.y, w.shoulder.z);
    a.cheek = raised && long ? 1 : 0;
    if (raised && long) {
      const p = WEAPON_POINTS[w.weapon as GunId];
      a.sight.set(0, SIGHT_UP, p.stock.z + 0.13).applyMatrix4(this.gunBasis(w, S.weapon));
    }
    this.lookFor(c, local, aim);
    coverLook(c, a, aim);
    fightingAct(c, a, aim);
    if (job === 'tech' || (job === 'cook' && !c.regard && !c.shopAct)) {
      const fixing = job === 'tech';
      const heading = c.heading + (fixing ? 0.14 : 0.53);
      const down = fixing ? -1.03 + 1.22 * smoothstep(0.61, 0.87, Math.sin(this.time * 1.3)) : -0.5;
      a.look.set(Math.sin(heading), down, Math.cos(heading)).normalize();
      a.gaze = 1;
      if (fixing) {
        a.crouch = 0.13;
        a.lunge = 0.089;
      }
    }
    if (customer && a.mode === 'talk') this.lookAt(c, customer, 1.4);
    if (c.brain?.coffee) this.elmHands.prepareCoffee(c, a, c.brain.coffee);
    if (paper && !c.regard && !this.stared) {
      // Trace a line and glance back to the other page, looking up for a passer-by now and then.
      const scan = c.heading + 0.13 * Math.sin(this.time * 2.3);
      const look = 0.5 + 0.5 * Math.cos(this.time * 0.65 + c.id);
      if (look < 0.94) {
        a.look.set(Math.sin(scan), -1.04, Math.cos(scan)).normalize();
        a.gaze = 1;
      }
    }
    if (reaching) this.handles.posture(a);
    a.steps = local ? this.ferryDeck : this.launch?.feet.get(c);
    if (a.steps) {
      // The moving deck, not the shoreline or seabed, supports both feet.
      const [port, starboard] = a.steps.soles;
      a.x = (port.x + starboard.x) / 2;
      a.y = (port.y + starboard.y) / 2;
      a.z = (port.z + starboard.z) / 2;
      a.grounded = false;
    }
    const leavingBus = local && this.busExit.pose(a);
    const b = this.live = this.avatars.pose(a, this.tall);

    // The frames the arms are placed by, off the body as posed.
    b.chestTurn(S.q);
    S.body.makeRotationFromQuaternion(S.q);
    const left = S.left.set(1, 0, 0).applyQuaternion(S.q);
    const high = S.up.set(0, 1, 0).applyQuaternion(S.q);
    const fwd = S.fwd.set(0, 0, 1).applyQuaternion(S.q);
    S.shL.copy(b.p[ARMS[0]]!);
    S.shR.copy(b.p[ARMS[1]]!);
    S.neck.copy(b.p[HEAD]!);
    S.pelvis.copy(b.p[PELVIS]!);
    const pole = S.pole;
    let free = 3;
    if (c === this.launch?.pilot) {
      for (const side of [0, 1] as const) {
        pole.copy(left).multiplyScalar(side ? -0.56 : 0.56).addScaledVector(high, -1);
        this.fist(b, side, this.launch.helm[side], S.d1.copy(high).addScaledVector(fwd, 0.56).normalize(), pole);
      }
      free = 0;
    } else if (helps) {
      const work = c.brain?.mechanic;
      if (work?.target) this.tighten(b, work.target.car, work.target.index, work.elapsed);
      else this.helping(c, b, s, a.yaw);
      free = 0;
    } else if (watches) {
      free = watches === 'film' ? this.filming(c, b, s) : this.gawking(c, b, s);
    } else if (works) {
      free = this.working(c, b, s, works);
    } else if (down || a.mode === 'crouch' || ran > 0.5) {
      if (c.rollTimer > 0) {
        if (armed) this.rollingGun(c, b, weapon as Gun);
        free = 0;
      }
      else if (!down) {
        // Hands clasped over the back of the head.
        const turn = b.headTurn(S.q);
        for (const side of [0, 1] as const) {
          const sg = side ? -1 : 1;
          S.pa.set(sg * 0.075, 0.16, -0.045).multiplyScalar(s).applyQuaternion(turn).add(S.neck);
          pole.copy(fwd).multiplyScalar(0.6).addScaledVector(left, sg);
          this.palmOn(b, side, S.pa, S.pb.set(-sg * 0.75, 0.5, -0.45).applyQuaternion(turn), S.d1.set(-sg * 0.2, -0.35, 1).applyQuaternion(turn), pole);
        }
        free = 0;
      }
    } else if (armed) {
      free = this.gunInHands(c, b, t, w, kick, aim) ? 0 : 1;
    } else if (held && (held === 'bat' || held === 'knife' || swingAt >= 0 || aim)) {
      free = this.heldArms(c, held, swingAt, combo) ? 0 : 1;
    } else if (held) {
      // At his side, in the hand as it swings.
      const part = this.weapons.get(held);
      if (part) this.put(part, b.carried(1, ROD, S.inst), 0xffffff);
      b.fingers(1, HAND.grip);
      free = 1;
    } else if (fists) {
      this.guard(b, s, blow, combo, a.yaw);
      free = 0;
    } else if (handsUp) {
      // Never quite still; and pushed out at whoever has him so on the words he stresses, now the one hand first, now the other.
      const own = c.id * 1.7;
      if (c.shopAct !== 2) b.pressing = -1;
      else if (b.pressing < 0) b.pressing = this.time;
      const down = b.pressing < 0 ? 0 : smoothstep(0.1, 1.5, this.time - b.pressing);
      for (const side of [0, 1] as const) {
        const sg = side ? -1 : 1;
        const first = side ? b.lead * (1 - down) : 1 - b.lead;
        const plea = Math.min(0.55, b.stress) * (0.25 + 0.75 * first);
        const drift = (side ? 1 - down : 1) * 0.025 * Math.sin(this.time * 1.6 + own + side * 1.3) + (side ? 1 - down : 1) * 0.004 * Math.sin(this.time * 47 + side);
        S.pa.copy(side ? S.shR : S.shL).addScaledVector(high, (0.27 + drift + 0.07 * first - 0.42 * plea) * s).addScaledVector(left, sg * (0.17 - drift * 0.6) * s).addScaledVector(fwd, (0.1 + 0.05 * first + 0.8 * plea) * s);
        pole.copy(left).multiplyScalar(sg).addScaledVector(high, -0.7).addScaledVector(fwd, -0.2);
        S.pb.copy(high).addScaledVector(left, sg * 0.12);
        S.d1.copy(fwd);
        if (side && down > 0) {
          // The bank's teller (sim/bank.ts): the right hand sinks to the button on the counter, palm down.
          S.pa.addScaledVector(high, -0.62 * s * down).addScaledVector(fwd, 0.46 * s * down);
          S.pb.lerp(fwd, down).normalize();
          S.d1.lerp(high, -down).normalize();
        }
        this.palmOn(b, side, S.pa, S.pb, S.d1, pole, 0);
      }
      free = 0;
    } else if (entering && !walk) {
      // Reaching for the door handle.
      S.pa.copy(S.shR).addScaledVector(fwd, 0.45 * s).addScaledVector(high, -0.28 * s).addScaledVector(left, 0.05);
      pole.copy(high).negate().addScaledVector(left, -0.5).addScaledVector(fwd, -0.3);
      this.palmOn(b, 1, S.pa, S.pb.copy(fwd).addScaledVector(left, 0.3), S.d1.copy(left).addScaledVector(high, -0.4), pole);
      free = 1;
    } else if (c.talk?.gives && calm) {
      // Held out to whoever they talk to, on an open palm: a gun, a fold of notes, an envelope, or a page out of a book.
      S.pa.copy(S.shR).addScaledVector(fwd, 0.46 * s).addScaledVector(high, -0.24 * s).addScaledVector(left, 0.1);
      pole.copy(high).negate().addScaledVector(left, -0.4).addScaledVector(fwd, -0.3);
      if (c.talk.gives === 'page' || c.talk.gives === 'note' || c.talk.gives === 'envelope') {
        // Paper is held by its head, the fingers under it and the thumb over its edge, and reaches on to whoever is to take
        // or read it, its face up and a little to them.
        const [part, { w, h }] = c.talk.gives === 'page' ? ([this.leaf, LEAF] as const) : c.talk.gives === 'note' ? ([this.note, NOTE] as const) : ([this.envelope, ENVELOPE] as const);
        const face = S.pb.copy(high).multiplyScalar(Math.sin(PAPER.up)).addScaledVector(fwd, Math.cos(PAPER.up)).normalize();
        const foot = S.d1.copy(fwd).multiplyScalar(Math.sin(PAPER.up)).addScaledVector(high, -Math.cos(PAPER.up)).normalize();
        S.pa.addScaledVector(fwd, -0.08 * s).addScaledVector(high, 0.064 * s);
        this.palmOn(b, 1, S.pa, foot, face, pole);
        b.fingers(1, HAND.leaf);
        S.pa.addScaledVector(face, PAPER.off * s).addScaledVector(foot, (h / 2 + 0.005) * s).addScaledVector(left, (w / 2 - PAPER.thumb) * s);
        const head = foot.negate();
        S.inst.makeBasis(S.hold2.crossVectors(head, face), head, face).setPosition(S.pa);
        this.put(part, S.inst, part === this.envelope ? 0xe8dcbc : 0xffffff);
      } else {
        this.palmOn(b, 1, S.pa, S.pb.copy(fwd).addScaledVector(left, 0.25), S.d1.copy(high), pole);
        const gun = c.talk.gives === 'gun' ? this.weapons.get('pistol') : undefined;
        if (c.talk.gives === 'cake' || c.talk.gives === 'keys') {
          const part = c.talk.gives === 'cake' ? this.cake : this.keys;
          S.inst.makeBasis(left, high, fwd).setPosition(S.pa.addScaledVector(high, PALM_UP));
          this.put(part, S.inst, 0xffffff);
        } else if (gun) {
          // Flat on the palm, the grip to whoever takes it, the muzzle aside and a little back at himself.
          const y = S.pb.copy(fwd).multiplyScalar(-0.94).addScaledVector(left, -0.34).normalize();
          const x = S.d1.copy(high).negate();
          const z = S.d2.crossVectors(x, y).normalize();
          const { grip } = WEAPON_POINTS.pistol;
          S.inst.makeBasis(x.crossVectors(y, z), y, z).setPosition(S.pa.addScaledVector(high, 0.03));
          S.inst.multiply(S.weapon.makeTranslation(-grip.x, -grip.y - 0.02, -grip.z - 0.05));
          this.put(gun, S.inst, 0xffffff);
        } else {
          S.inst.makeBasis(left, high, fwd).setPosition(S.pa.addScaledVector(high, PALM_UP + MONEY.h / 2).addScaledVector(fwd, 0.02 * s));
          this.put(this.money, S.inst, 0xffffff);
        }
      }
      free = 1;
    } else if (paper && this.tall > CARRY_PIXELS) {
      this.reading(b, s, paper);
      free = 0;
    } else if (smokes) {
      this.smoking(c, b, s);
      free = 1;
    } else if (drinks) {
      this.drinking(c, b, s, drinks);
      free = 1;
    } else if (phone || (!reaching && local && calm && b.phone > 0.15 && !c.talk && c.hailTimer <= 0)) {
      // After the last words, keep it in his hand until his arm is down.
      this.put(this.phone, onCall(b, S.inst), 0xffffff);
      free = 1;
    } else if (texting || reads) {
      this.put(this.phone, b.carried(1, PHONE_READ, S.inst), 0xffffff);
      b.fingers(1, HAND.text);
      free = 1;
    }
    if (leavingBus) {
      this.busExit.hold(b);
      free &= ~1;
    }
    if (reaching && (free & (1 << this.handles.side))) {
      this.handles.take(b);
      free &= ~(1 << this.handles.side);
    }
    if (job && free === 3 && this.tall > CARRY_PIXELS) {
      const order = c.brain!.coffee;
      const speaking = a.mode === 'talk' || order ? 1 : 0;
      if (anim) anim.mealPause = moveTowards(anim.mealPause ?? speaking, speaking, this.dt * 2.5);
      const pause = anim?.mealPause ?? speaking;
      if (job === 'cook' && c.shopAct === 3) {
        const t = c.brain!.waitTimer;
        const weight = smoothstep(0, 0.68, t) * (1 - smoothstep(1.46, 2.1, t));
        const at = S.pa.copy(S.shL).addScaledVector(fwd, 0.45 * s).addScaledVector(left, 0.12 * s).addScaledVector(high, -0.12 * s);
        this.palmOn(b, 0, at, fwd, high, pole.copy(high).negate(), 0.019, weight);
      }
      if (job === 'tech' || job === 'cook') {
        this.elmHands.work(c, b, this.time, pause);
        this.drawShape = job === 'tech' ? KIND.driver : KIND.ladle;
        this.put(this.things, this.elmHands.right, 0xffffff);
        free = job === 'cook' && !speaking ? 1 : 0;
        if (order) {
          this.elmHands.coffee(c, b, order);
          if (!order.guest.brain!.takeaway) {
            this.drawShape = KIND.cup;
            this.put(this.things, this.elmHands.left, 0xffffff);
          }
        }
      } else {
        this.elmHands.eat(c, b, this.time, pause);
        this.drawShape = KIND.bowl;
        this.put(this.things, this.elmHands.left, 0xffffff);
        this.drawShape = KIND.spoon;
        this.put(this.things, this.elmHands.right, 0xffffff);
        free = 0;
      }
      this.drawShape = 0;
    }
    if (c.brain?.kestrel === 'barista' && a.mode === 'talk' && c.shopAct === 3 && c.brain.waitTimer > 0) {
      // Palm up at the tray, or an open hand towards the hearth and the trail beyond it.
      const t = c.brain.waitTimer;
      const weight = smoothstep(0.2, 0.94, t) * (1 - smoothstep(1.47, 2.1, t));
      const tip = c.brain.phase === 1;
      const at = tip
        ? S.pa.copy(S.shL).addScaledVector(left, 0.43 * s).addScaledVector(fwd, 0.22 * s).addScaledVector(high, 0.075 * s)
        : S.pa.copy(S.shR).addScaledVector(fwd, 0.56 * s).addScaledVector(high, -0.12 * s);
      const along = tip ? S.pb.copy(left).addScaledVector(high, 0.43) : S.pb.copy(fwd).addScaledVector(left, 0.25);
      this.palmOn(b, tip ? 0 : 1, at, along, tip ? fwd : high, pole.copy(high).negate(), 0.02, weight);
      free &= tip ? ~1 : ~2;
    }
    if ((local || greeting) && calm && c.hailTimer > 0) {
      // A short, vertical show of hands. On the mountain wave the palm twice facing the guest or camera.
      const weight = smoothstep(0, 0.33, c.hailTimer) * (1 - smoothstep(1.22, 1.65, c.hailTimer));
      const sway = greeting ? Math.sin(c.hailTimer * 10) * 0.083 : 0;
      const at = S.pa.copy(S.shR).addScaledVector(high, (greeting ? 0.35 : 0.49) * b.k).addScaledVector(fwd, 0.16 * b.k).addScaledVector(left, (greeting ? -0.2 + sway : -0.08) * b.k);
      const along = S.pb.copy(high).addScaledVector(left, sway * 3.6).normalize();
      this.palmOn(b, 1, at, along, fwd, pole.copy(left).negate().addScaledVector(high, -0.7), 0.022, weight);
      free &= ~2;
    }
    if (a.mode === 'sit' && this.tall > LOOK_PIXELS) {
      this.handsOnLap(b, reads ? 1 : 2);
      if (c.ovation?.finale && c.ovation.age > 0) {
        this.applaud(c, b, c.ovation.age);
        free = 0;
      }
    }
    // Someone leaving the bus is already on the pavement in the simulation. No umbrella
    // opens in the aisle and the hands stay free for the grab pole.
    if (walk?.v.kind !== 'bus') free &= ~this.carrying(c, b, s, free);
    if (free & 1) b.fingers(0, HAND.relaxed);
    if (free & 2) b.fingers(1, HAND.relaxed);
    this.live = null;
  }

  /** What `c` is out with, on him; `free` are the hands that have nothing else to do. Returns those it takes. */
  private carrying(c: Character, b: Body, s: number, free: number): number {
    if (c.brain?.elmJob || c.brain?.mechanic) return 0;
    if ((!c.pack && (c.role !== 'civilian' || c.isPlayer)) || c.contact || (c.talk && !c.pack) || c.state === 'inVehicle' || !(this.tall > CARRY_PIXELS)) return 0;
    let load = this.loads.get(c);
    if (!load) this.loads.set(c, (load = c.pack ? { worn: KIND.backpack, held: null, wornColour: CASK_PACK, heldColour: 0xffffff } : loadOf(c.id, isWoman(c), c.appearance.wear, c.act === 'work', c.brain?.kestrel)));
    const order = c.brain?.coffee;
    if (c.brain?.takeaway) load.takeaway ??= this.time + 3.7;
    const cup = load.takeaway !== undefined || (load.held === KIND.cup && c.brain?.elm !== 'coffee');
    const { left, up, fwd, pole } = S;
    const a = this.act;
    // Sitting, or with his back to a wall, he has his bag beside his feet.
    const rests = a.sit > 0.5 || a.back > 0;
    load.down = moveTowards(load.down ?? (rests ? 1 : 0), rests ? 1 : 0, this.dt / SET_DOWN);
    const put = (kind: number, m: THREE.Matrix4, colour: number) => {
      this.drawShape = kind;
      this.put(this.things, m, colour);
      this.drawShape = 0;
    };
    let took = 0;
    const trunk = this.avatars.trunk;
    if (load.worn !== null) {
      const m = wornAt(b.rig, trunk, b.p[CHEST]!, b.chestTurn(S.q), b.k, S.worn);
      const down = load.worn === KIND.backpack ? load.down : 0;
      if (down > 0) this.setDown(b, m, PACK_MIDDLE, PACK_LOW, 0, down);
      // (The straps of a pack that stands lie against it: onlyItsKind.)
      put(load.worn + down * STRAPS_FLAT, m, load.wornColour);
      if (load.worn === KIND.handbag && free & 1 && a.mode !== 'fall' && a.mode !== 'crouch') {
        // Her hand on the strap, the elbow over the bag.
        S.pa.set(...STRAP_HELD).applyMatrix4(m);
        pole.copy(left).addScaledVector(S.up, -0.8).addScaledVector(S.fwd, -0.35);
        this.fist(b, 0, S.pa, S.pb.copy(S.up).addScaledVector(S.fwd, -0.12).normalize(), pole);
        took |= 1;
      }
    }
    // A bag can hang from the left hand. A drink, a call or a gesture needs the right one.
    if (this.weather && (free & 2) && !cup && !c.pack && !c.brain?.kestrel && c.state === 'normal' && !a.panic && !this.aboard?.has(c)) {
      const want = !order && !boardingBus(c) && inTheRain(c, a, this.weather.rain, this.rainCover) ? 1 : 0;
      load.canopy = moveTowards(load.canopy ?? want, want, this.dt / 0.9);
      if (load.canopy > 0) {
        const clear = roomAbove(c, this.everyone, this.loads);
        load.raised = moveTowards(load.raised ?? clear, clear, this.dt * 1.6);
        this.drawShape = holdUmbrella(b, a, c.id, this.time, load.canopy, this.weather.wind, S.inst, load.raised);
        const fade = this.drawFade;
        this.drawFade *= smoothstep(0.14, 0.23, load.canopy) * smoothstep(CARRY_PIXELS, 36, this.tall);
        this.put(this.umbrellas, S.inst, canopyColour(c.id));
        this.drawFade = fade;
        this.drawShape = 0;
        took |= 2;
      }
    }
    if (!cup && load.held !== KIND.shopping && !order) return took;
    // Running from something, on the ground or with his hands up he lets it go; a hand that is busy only for a moment has it all the same.
    if (a.panic || a.mode === 'fall' || a.mode === 'crouch' || c.state === 'dead') {
      const drop = (side: 0 | 1, kind: Kind, colour: number) => {
        b.carried(side, side ? CUP_GRIP : BAG_GRIP, S.worn);
        this.fallen.push({ kind, colour, m: S.worn.clone(), v: new THREE.Vector3(c.vel.x * 0.6, 0.6, c.vel.z * 0.6), tip: 0, at: this.time });
        if (this.fallen.length > FALLEN_MOST) this.fallen.shift();
      };
      if (load.held === KIND.shopping) drop(0, KIND.shopping, load.heldColour);
      if (cup) drop(1, KIND.cup, load.takeaway ? 0xffffff : load.heldColour);
      load.held = null;
      load.takeaway = undefined;
      return took;
    }
    if (load.held === KIND.shopping && load.down === 1) {
      put(load.held, this.setDown(b, S.worn.identity(), SHOPPING_MIDDLE, SHOPPING_LOW, 1, 1), load.heldColour);
    } else if (load.held === KIND.shopping && (free & 1)) {
      const [sin, cos] = [Math.sin(a.yaw), Math.cos(a.yaw)];
      // Down his side by its weight: the arm swings a third as far as an empty one.
      const wrist = b.p[ARMS[0] + 2]!;
      const swing = clamp((wrist.x - S.shL.x) * sin + (wrist.z - S.shL.z) * cos, -0.3 * s, 0.3 * s) * 0.33;
      S.pa.copy(S.shL).addScaledVector(up, -0.6 * s).addScaledVector(left, 0.075 * s);
      S.pa.x += sin * swing;
      S.pa.z += cos * swing;
      pole.set(-sin, 0, -cos).addScaledVector(left, 0.3);
      this.fist(b, 0, S.pa, S.pb.set(sin, 0, cos), pole);
      // (It hangs from his fist, a little behind its swing.)
      const at = S.d1.setFromMatrixPosition(b.carried(0, BAG_GRIP, S.inst));
      S.worn.makeRotationFromEuler(S.e.set(clamp(-swing * 1.4, -0.2, 0.2), a.yaw, 0, 'YXZ')).setPosition(at);
      if (load.down > 0) this.setDown(b, S.worn, SHOPPING_MIDDLE, SHOPPING_LOW, 1, load.down);
      put(load.held, S.worn, load.heldColour);
      took |= 1;
    }
    if (!(free & 2) || (!cup && !order)) return took;
    if (order && !cup) {
      this.elmHands.coffee(c, b, order);
      return took | 2;
    }
    // A cup before him, the forearm level, and up to his lips for a mouthful now and then.
    const t = (load.takeaway === undefined ? this.time + hash(c.id, 95) * SIP_EVERY : Math.max(0, this.time - load.takeaway)) % SIP_EVERY;
    const k = a.mode === 'talk' || order ? 0 : smoothstep(0, 0.9, t) * (1 - smoothstep(2, 3, t));
    const lips = b.lips(S.pc);
    const face = S.d3.set(0, 0, 1).applyQuaternion(b.headTurn(S.q));
    const tip = 0.95 * smoothstep(0.55, 1, k);
    // (Its foot up, its rim to his mouth.)
    const axis = S.pb.set(0, Math.cos(tip), 0).addScaledVector(face, -Math.sin(tip)).normalize();
    S.pa.copy(S.shR).addScaledVector(fwd, 0.27 * s).addScaledVector(up, (-0.27 + 0.006 * Math.sin(this.time * 7)) * s).addScaledVector(left, 0.05 * s);
    S.d1.copy(lips).addScaledVector(face, 0.03).addScaledVector(axis, -(CUP.tall - CUP.held));
    S.pa.lerp(S.d1, k).addScaledVector(fwd, 0.06 * s * Math.sin(Math.PI * k));
    pole.copy(up).negate().addScaledVector(left, -0.45).addScaledVector(fwd, -0.3);
    S.wrist.copy(axis);
    this.fist(b, 1, S.pa, S.wrist, pole);
    b.fingers(1, HAND.cup);
    if (order) this.elmHands.coffee(c, b, order);
    const at = S.d1.setFromMatrixPosition(b.carried(1, CUP_GRIP, S.inst));
    S.worn.makeRotationFromQuaternion(S.q.setFromUnitVectors(UP, S.wrist)).setPosition(at);
    put(KIND.cup, S.worn, load.takeaway ? 0xffffff : load.heldColour);
    return took | 2;
  }

  /** Both hands support the weight of a book or a record sleeve, moving with the same tilt as the cover. */
  private reading(b: Body, s: number, what: keyof typeof READING): void {
    const { left, up, fwd, pole } = S;
    const book = what === 'reader';
    const lift = 0.5 + 0.5 * Math.sin(this.time * (book ? 1.14 : 1.76));
    const tilt = book ? 0.57 + 0.13 * lift : 0.84 + 0.34 * lift;
    const centre = S.pc.copy(S.neck).addScaledVector(up, (-0.33 + 0.052 * lift) * s).addScaledVector(fwd, 0.37 * s);
    const normal = S.d3.copy(up).multiplyScalar(Math.cos(tilt)).addScaledVector(fwd, -Math.sin(tilt));
    const top = S.pd.copy(fwd).multiplyScalar(Math.cos(tilt)).addScaledVector(up, Math.sin(tilt));
    this.drawShape = READING[what];
    this.put(this.browsing, S.inst.makeBasis(left, normal, top).setPosition(centre), 0xffffff);
    this.drawShape = 0;
    for (const side of [0, 1] as const) {
      const sign = side ? -1 : 1;
      S.pa.copy(centre).addScaledVector(left, sign * 0.114).addScaledVector(top, book ? -0.045 : -0.082).addScaledVector(normal, book ? 0.026 : -0.007);
      pole.copy(up).negate().addScaledVector(left, sign * 0.45).addScaledVector(fwd, -0.3);
      this.palmOn(b, side, S.pa, S.pb.copy(top).addScaledVector(left, -sign * 0.18), S.d1.copy(normal).addScaledVector(left, -sign * (book ? 0.26 : 0)), pole);
    }
  }

  /** His glass on the bar with his hand round it, and up to his lips for a mouthful now and then. */
  private drinking(c: Character, b: Body, s: number, glass: (typeof GLASSES)[keyof typeof GLASSES]): void {
    const { left, up, fwd, pole } = S;
    // (The player sits for a few seconds only: he takes one mouthful after the other.)
    const every = c.isPlayer ? 3.6 : DRINK_EVERY;
    const t = (this.time + hash(c.id, 97) * every) % every;
    const k = smoothstep(0, 1, t) * (1 - smoothstep(2.2, 3.3, t));
    const lips = b.lips(S.pc);
    const face = S.d3.set(0, 0, 1).applyQuaternion(b.headTurn(S.q));
    const tip = 1.05 * smoothstep(0.55, 1, k);
    const axis = S.pb.set(0, Math.cos(tip), 0).addScaledVector(face, -Math.sin(tip)).normalize();
    // (The counter is as high as it is, whatever his size.)
    const [sin, cos] = [Math.sin(c.heading), Math.cos(c.heading)];
    S.pa.set(c.pos.x + sin * COUNTER.ahead - cos * COUNTER.right, c.pos.y + COUNTER.y + glass.held, c.pos.z + cos * COUNTER.ahead + sin * COUNTER.right);
    S.d1.copy(lips).addScaledVector(face, 0.03).addScaledVector(axis, -(glass.tall - glass.held));
    S.pa.lerp(S.d1, k).addScaledVector(fwd, 0.05 * s * Math.sin(Math.PI * k));
    pole.copy(up).negate().addScaledVector(left, -0.6).addScaledVector(fwd, -0.2);
    S.wrist.copy(axis);
    this.fist(b, 1, S.pa, S.wrist, pole);
    b.fingers(1, HAND.cup);
    const at = S.d1.setFromMatrixPosition(b.carried(1, CUP_GRIP, S.inst));
    this.drawShape = glass.kind;
    this.put(this.glasses, S.worn.makeRotationFromQuaternion(S.q.setFromUnitVectors(UP, S.wrist)).setPosition(at), 0xffffff);
    this.drawShape = 0;
  }

  /** What a docker at a container's doors is about now (one of WORK, motions.ts Moves.work), how long, and for how long in all (s). */
  private taskOf(c: Character): { is: number; at: number; of: number } {
    let t = (this.time + hash(c.id, 96) * 60) % WORK.reduce((sum, [, of]) => sum + of, 0);
    for (const [is, of] of WORK) {
      if (t < of) return { is, at: t, of };
      t -= of;
    }
    return { is: 0, at: 0, of: 1 };
  }

  /** His arms at it: on the locking bar, which he throws his weight back on, or about the paper he looks over. Returns the hands left free. */
  private working(c: Character, b: Body, s: number, task: { is: number; at: number; of: number }): number {
    const { left, up, pole } = S;
    const on = smoothstep(0, 0.7, task.at) * (1 - smoothstep(task.of - 0.7, task.of, task.at));
    if (task.is === TASK.bar && on > 0.02) {
      // The bar beside the doors' seam stands upright just over half a metre before him (streetLife.ts), a little to his left.
      const [sin, cos] = [Math.sin(c.heading), Math.cos(c.heading)];
      for (const side of [0, 1] as const) {
        const at = S.pa.set(c.pos.x + sin * 0.53 + cos * 0.2, c.pos.y + (side ? 1.34 : 1.0) * s, c.pos.z + cos * 0.53 - sin * 0.2);
        gripAt(side, S.holdEnd2.set(0, 0, 0), S.d2.subVectors(at, b.p[ARMS[side] + 1]!), up, HAND.grip, S.gripR);
        pole.copy(up).negate().addScaledVector(left, side ? -0.7 : 0.7);
        b.hold(side, S.inst.makeTranslation(at.x, at.y, at.z), S.gripR, pole, on);
      }
      return 0;
    }
    if (task.is === TASK.paper && on > 0.5) {
      this.put(this.envelope, b.carried(0, SHEET_GRIP, S.inst), 0xe9e7df);
      b.fingers(0, HAND.leaf);
      return 2;
    }
    return 3;
  }

  /**
   * Moves what is at `m` `down` of the way (0..1) to the ground beside his foot of `side` (0 left), upright; `middle` and
   * `low` are its middle and how far its underside is below that, in its own frame. Returns `m`.
   */
  private setDown(b: Body, m: THREE.Matrix4, middle: THREE.Vector3, low: number, side: 0 | 1, down: number): THREE.Matrix4 {
    const a = this.act;
    const [sin, cos] = [Math.sin(a.yaw), Math.cos(a.yaw)];
    const sg = side ? -1 : 1;
    const foot = b.p[LEGS[side] + 2]!;
    m.decompose(S.d1, S.q, S.d2);
    const from = S.d3.copy(middle).multiply(S.d2).applyQuaternion(S.q).add(S.d1);
    const leans = a.back > 0;
    // (Its narrow side to his leg on a bench; against a wall beside him, its back to it.)
    const across = sg * (leans ? 0.36 : 0.2) * b.k;
    const ahead = leans ? WALL_AT + 0.13 : 0;
    const to = S.pa.set((leans ? a.x : foot.x) + cos * across + sin * ahead, Math.min(b.p[LEGS[0] + 2]!.y, b.p[LEGS[1] + 2]!.y) - b.rig.ankle * b.k + low * S.d2.y, (leans ? a.z : foot.z) - sin * across + cos * ahead);
    const k = smoothstep(0, 1, down);
    // Round his side, not through him.
    const round = sg * 0.38 * Math.sin(Math.PI * k);
    from.lerp(to, k);
    from.x += cos * round;
    from.z -= sin * round;
    S.q.slerp(S.setQ.setFromAxisAngle(UPRIGHT, a.yaw + (leans ? Math.PI : sg * -Math.PI / 2)), k);
    S.d1.copy(middle).multiply(S.d2).applyQuaternion(S.q);
    return m.compose(from.sub(S.d1), S.q, S.d2);
  }

  /** What was let go of: it falls, tips over and lies there a while. */
  private drops(dt: number): void {
    const height = this.avatars.solid?.height;
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const f = this.fallen[i]!;
      const old = this.time - f.at - FALLEN_FOR;
      if (old > 1) {
        this.fallen.splice(i, 1);
        continue;
      }
      const at = S.pa.setFromMatrixPosition(f.m);
      // (Its middle comes down to half its own thickness over the ground.)
      const low = (height ? height(at.x, at.z) : 0) + (f.kind === KIND.cup ? 0.04 : 0.065);
      if (at.y > low || f.v.y > 0) {
        f.v.y -= 9.8 * dt;
        at.addScaledVector(f.v, dt);
        at.y = Math.max(low, at.y);
        const turn = Math.min(Math.PI / 2 - f.tip, dt * 4);
        f.tip += turn;
        f.m.setPosition(0, 0, 0).multiply(S.worn.makeRotationZ(turn)).setPosition(at);
      } else if (f.tip < Math.PI / 2) {
        const turn = Math.min(Math.PI / 2 - f.tip, dt * 7);
        f.tip += turn;
        f.m.setPosition(0, 0, 0).multiply(S.worn.makeRotationZ(turn)).setPosition(at);
      }
      this.drawShape = f.kind;
      this.drawFade = 1 - Math.max(0, old);
      this.put(this.things, f.m, f.colour);
    }
    this.drawShape = 0;
    this.drawFade = 1;
  }

  /** Whose turn it is to talk in the group `c` stands or sits with (a few seconds each), or null when he is not in one. */
  private speakerOf(c: Character): Character | null {
    const key = groupOf(c);
    const g = key === 0 ? undefined : this.groups.get(key);
    return g ? g[Math.floor(this.time / 4.5 + hash(key, 2) * 5) % g.length]! : null;
  }

  private speaking(c: Character): boolean {
    return this.speakerOf(c) === c;
  }

  /** The face of the character about to be posed (Mien), if he is near enough to have one: what he says, and what he feels. */
  private feel(c: Character): void {
    const m = this.avatars.mien;
    // (In a talk of the story what he feels is in his hands too, seen from further off than a face.)
    const near = this.avatars.hasFace(this.tall);
    this.act.beat = 0;
    if (!near && !c.talk) return;
    if (near && this.voice && c.alive && this.voice(c, S.mouth)) {
      m.speaks = 1;
      m.open = S.mouth.open;
      m.wide = S.mouth.wide;
    }
    if (!c.alive) return;
    if (c.ovation) {
      const t = c.ovation.age, end = c.ovation.finale ? 3 : 1.5;
      m.smile = smoothstep(0, 0.19, t) * (1 - smoothstep(end - 0.46, end, t));
      m.open = m.smile * (0.54 + 0.22 * Math.sin(t * 21));
      m.wide = 0.72 * m.smile;
      return;
    }
    const mode = c.brain?.mode;
    const talks = c.shopAct === 3 && (c.brain?.kestrel === 'barista' || c.brain?.elmJob === 'cook') ? c : this.speakerOf(c);
    if (talks === c && m.speaks === 0) babble(this.time, c.id, m);
    // One of the story's people, as he says his line or hears another's.
    const story = c.contact || c.talk ? this.storyName(c) : null;
    if (story && this.saysNow(c)) {
      const u = 1 - (this.said.until - this.time) / this.said.lasts;
      this.act.beat = sentenceAt(this.said.text, u);
      if (moodOf(story, this.said.text, u, m)) return;
    }
    const ran = this.time - (this.ranFrom.get(c) ?? -Infinity) < RUNS_LOW;
    if (mode === 'flee' || mode === 'cower' || c.act === 'duck' || ran) m.fear = 1;
    else if (c.punchTimer > 0 || mode === 'fight' || fistsUp(c) || this.boxed.has(c)) m.anger = 1;
    else if (aimed(c)) m.anger = 0.55;
    else if (c.act === 'gawk') m.fear = 0.35;
    else if (talks) m.smile = 0.25 + 0.75 * Math.max(0, Math.sin(this.time * 0.7 + hash(c.id, 71) * 7));
    else if (c.hailTimer > 0) m.smile = 0.5;
    else if (story) quietMood(story, m);
  }

  /** The name `c`'s lines in the story go by: his own, or that of whoever says this one to the player's face. */
  private storyName(c: Character): string | null {
    return speaksAs(c) ?? (c.talk?.speaks && c.talk.to.isPlayer ? this.said.speaker : null);
  }

  /** Whether the line of the story there is now is `c`'s. */
  private saysNow(c: Character): boolean {
    return this.time < this.said.until && (!!c.contact || !!c.talk) && this.said.speaker === this.storyName(c);
  }

  /** A line of the story begins ('' ends the one there is), for the face of whoever says it. */
  noteSaid(speaker: string, text: string, lasts: number): void {
    Object.assign(this.said, { speaker, text, lasts: Math.max(lasts, 0.1), until: this.time + lasts });
  }
  private readonly said = { speaker: '', text: '', lasts: 1, until: -1 };

  /** The opening shot ends while Lou is still talking. Follow that line and later calls
   * on foot without setting the simulation flag for witnesses calling the police. */
  private onPhone(c: Character): boolean {
    return c.phoneTimer > 0 || (c === this.player && this.time < this.said.until && this.said.speaker.endsWith('(phone)')
      && c.state === 'normal' && !c.talk && c.hailTimer <= 0 && c.speed < 2.2);
  }

  /** The vehicle the player drawn as himself is in. */
  get localVehicle(): Vehicle | null {
    return this.player?.vehicle ?? null;
  }

  /** Whether the player does something anyone about would look at: runs, has a gun up, fires, or comes by fast in a car. */
  private striking(p: Character): boolean {
    const v = p.vehicle;
    if (v) return Math.hypot(v.vel.x, v.vel.z) > 7;
    return p.speed > 4.6 || p.shotTimer > 0 || (aimed(p) && isGun(p.inventory.current)) || p.punchTimer > 0;
  }

  /** What `c` looks at, into the act: along his aim, at who threatens him or talks to him, the player along his camera. */
  private lookFor(c: Character, local: boolean, aim: boolean): void {
    const a = this.act;
    a.gaze = 0;
    if (aim) {
      const cp = Math.cos(c.aimPitch);
      a.look.set(Math.sin(c.aimYaw) * cp, Math.sin(c.aimPitch), Math.cos(c.aimYaw) * cp);
      a.gaze = 1;
      return;
    }
    if (!(this.tall > LOOK_PIXELS) || a.mode === 'fall' || a.mode === 'text' || (a.mode === 'crouch' && c.act !== 'help')) return;
    // Somebody in his way, running at him or who has bumped into him (sim/crowd.ts), before all else.
    if (c.regard && !c.regard.removed && !local && a.mode !== 'crouch' && this.lookAt(c, c.regard, 1.5)) return;
    if (c.act === 'film' || c.act === 'gawk' || c.act === 'help') {
      // At what has happened, on the ground before him.
      const down = c.act === 'help' ? -0.9 : c.act === 'gawk' ? -0.12 : -0.05;
      a.look.set(Math.sin(c.heading), down, Math.cos(c.heading)).normalize();
      a.gaze = 0.9;
      return;
    }
    if (local && !c.talk) {
      // The way the camera looks, as far round as a neck goes.
      const L = this.lensNow;
      if (!L.focal || Math.abs(wrapAngle(Math.atan2(L.way.x, L.way.z) - c.heading)) > 1.9) return;
      a.look.copy(L.way);
      a.look.y *= 0.6;
      a.gaze = 0.75;
      return;
    }
    if (c.act === 'smoke' && a.back && this.draws(c) < 4.2) {
      // Ahead of him while he draws on it.
      a.look.set(Math.sin(c.heading + 0.2), -0.08, Math.cos(c.heading + 0.2));
      a.gaze = 0.9;
      return;
    }
    const b = c.brain;
    const p = this.player;
    let at: Character | null = c.talk ? c.talk.to : b && b.mode !== 'flee' && b.threat && !b.threat.removed ? b.threat : (b?.target ?? null);
    const speaker = b && !at ? this.speakerOf(c) : null;
    if (speaker) {
      // At who talks, and he at one of the others; side by side on a bench they look ahead of them half the time.
      const g = this.groups.get(groupOf(c))!;
      at = speaker !== c ? speaker : g[(g.indexOf(c) + 1) % g.length]!;
      if (c.sit > 0 && hash(c.id, Math.floor(this.time / 2.6 + hash(c.id, 85) * 4)) < 0.4) at = null;
    }
    if (p && (!at || speaker)) {
      const d = Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z);
      // Most look up at who runs, drives or points a gun past them; about half at anyone close by.
      if (d < STARE_NEAR && this.stared && hash(c.id, 47) < 0.85) at = p;
      else if (!at && d < LOOK_NEAR && p.state === 'normal' && hash(c.id, 43) < 0.55) at = p;
    }
    if (!at && !b?.elm && c.act === 'wait' && a.mode === 'move' && a.phone === 0 && hash(c.id, Math.floor(this.time / 3.4 + hash(c.id, 87) * 5)) < 0.45) {
      // Is it coming? Up the road, where the near side's traffic comes from.
      a.look.set(Math.sin(c.heading + 1.15), -0.03, Math.cos(c.heading + 1.15));
      a.gaze = 0.9;
      return;
    }
    if (!at && b && (b.mode === 'wander' || b.mode === 'cross') && a.phone === 0 && c.speed < 2.2) return this.glance(c, b.mode === 'cross' && c.speed < 0.3);
    if (!at || at === c) return;
    // Nobody looks over his shoulder at a passer-by.
    this.lookAt(c, at, speaker ? 1.75 : 1.4);
  }

  /**
   * Where the eyes of someone on his way go when nothing is up, a few seconds each: to the face of whoever comes towards
   * him, into a window or over the street, to the ground before his feet, and half the time just ahead; `kerb`: up and down
   * the road he is about to cross.
   */
  private glance(c: Character, kerb: boolean): void {
    const a = this.act;
    const t = this.time / GLANCE + hash(c.id, 101) * 7;
    const n = Math.floor(t);
    const r = hash(c.id, n + 200);
    const aside = (yaw: number, pitch: number, gaze: number) => {
      a.look.set(Math.sin(c.heading + yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(c.heading + yaw) * Math.cos(pitch));
      a.gaze = gaze;
    };
    if (kerb) return r < 0.65 ? aside(n % 2 ? 1.15 : -1.15, -0.05, 0.85) : undefined;
    // (Each look over before the next: he does not stare from the one to the other.)
    if (t - n > 0.35 + 0.6 * hash(c.id, n + 300)) return;
    if (r < 0.4) {
      let met = this.meets.get(c);
      if (!met || met.n !== n) this.meets.set(c, (met = { n, who: this.oncoming(c) }));
      const { who } = met;
      if (who && !who.removed && this.lookAt(c, who, 0.9)) return;
    }
    if (r < 0.62) aside((hash(c.id, n + 400) < 0.5 ? -1 : 1) * (0.55 + 0.6 * hash(c.id, n + 500)), -0.06, 0.7);
    else if (r < 0.74) aside(0.1, -0.42, 0.6);
  }

  /** The nearest who comes towards `c` within a few metres. */
  private oncoming(c: Character): Character | null {
    const [sin, cos] = [Math.sin(c.heading), Math.cos(c.heading)];
    let who: Character | null = null;
    let near = 9;
    for (const o of this.everyone) {
      const dx = o.pos.x - c.pos.x;
      const dz = o.pos.z - c.pos.z;
      const ahead = dx * sin + dz * cos;
      if (o === c || ahead < 2 || ahead > near || Math.abs(dx * cos - dz * sin) > 0.6 * ahead || o.state !== 'normal' || Math.cos(o.heading - c.heading) > 0.2) continue;
      who = o;
      near = ahead;
    }
    return who;
  }

  /** `c` looks `at` someone in the face, if his neck goes round that far (rad). */
  private lookAt(c: Character, at: Character, far: number): boolean {
    const a = this.act;
    a.look.set(at.pos.x - c.pos.x, at.pos.y + 1.6 * at.appearance.height - c.pos.y - 1.6 * c.appearance.height, at.pos.z - c.pos.z);
    if (Math.abs(wrapAngle(Math.atan2(a.look.x, a.look.z) - c.heading)) > far) return false;
    a.look.normalize();
    a.gaze = 0.85;
    return true;
  }

  /** `m`, a long gun carried across the body, its barrel swung down about the grip where it would stand in a wall or a door's frame, and drawn in to him off a wall at his hands. */
  private tucked(c: Character, m: THREE.Matrix4, st: GunState, gun: Gun, low: boolean): void {
    const { grip, tip } = WEAPON_POINTS[gun];
    const hold = S.pa.set(grip.x, grip.y, grip.z).applyMatrix4(m);
    // How far his hands may come out from the middle of him: they may be through a door already, so from him outwards.
    const off = Math.hypot(c.pos.x - hold.x, c.pos.z - hold.z);
    const [ix, iz] = [(c.pos.x - hold.x) / (off || 1), (c.pos.z - hold.z) / (off || 1)];
    // (Hanging down, the barrel is as much farther out than the grip as it lies above it.)
    const clear = TUCK_CLEAR + tip.y - grip.y;
    let out = low ? Math.min(TUCK_NEAR, off) : off;
    while (out < off && !this.boarding.blocked?.(c.pos.x - ix * (out + clear), hold.y, c.pos.z - iz * (out + clear))) out = Math.min(off, out + 0.03);
    const want = off - out;
    let into = want > 0;
    const step = TUCK_STEP / Math.hypot(tip.x - grip.x, tip.y - grip.y, tip.z - grip.z);
    for (let k = TUCK_AT[1]; low && !into && k > TUCK_AT[0]; k -= step) {
      const at = S.pb.set(lerp(grip.x, tip.x, k), lerp(grip.y, tip.y, k), lerp(grip.z, tip.z, k)).applyMatrix4(m);
      if (this.boarding.blocked?.(at.x, at.y, at.z)) into = true;
    }
    st.tuck = moveTowards(st.tuck, into ? 1 : 0, this.dt * TUCK_RATE);
    if (!(st.tuck > 0)) {
      st.drawnIn = 0;
      return;
    }
    const dir = S.pb.setFromMatrixColumn(m, 2).normalize();
    const turn = Math.max(0, Math.acos(clamp(-dir.y, -1, 1)) - TUCK_LEFT) * smoothstep(0, 1, st.tuck);
    // (Straight in to the middle of him.)
    st.drawnIn = moveTowards(st.drawnIn, want, this.dt * TUCK_IN);
    // (About the level axis across the barrel, from the way it points towards the floor.)
    S.qa.setFromAxisAngle(dir.set(dir.z, 0, -dir.x).normalize(), turn);
    S.carry.makeRotationFromQuaternion(S.qa).setPosition(hold.x + ix * st.drawnIn, hold.y, hold.z + iz * st.drawnIn).multiply(S.carry2.makeTranslation(-hold.x, -hold.y, -hold.z));
    m.premultiply(S.carry);
  }

  /** A gun in a scanned body's hands, drawn; whether both are on it. */
  private gunInHands(c: Character, b: Body, t: Trunk, w: WeaponPose, kick: number, aim: boolean): boolean {
    const { left, up, fwd, pole } = S;
    const gun = w.weapon;
    const st = this.guns.get(c.id)!;
    const pts = WEAPON_POINTS[gun];
    const grips = gunGrips(gun);
    const m = S.weapon;
    const low = !aim && w.mode === 'lowered' && !(c.shotTimer > 0) && !(st.age < RECOIL_TRUNK_TIME);
    // (In cover it is held up before him, ready: pose.ts.)
    const hangs = low && gun === 'pistol' && !c.cover;
    if (hangs) b.carried(1, grips.right, m);
    else {
      this.gunBasis(w, m);
      if (low) {
        // Across the chest as it moves, a little nearer than the simulation's broader one has it.
        S.e.set(t.lean, t.chestYaw, 0, 'YXZ');
        S.carry2.makeRotationFromEuler(S.e).setPosition(c.pos.x, c.pos.y + t.y, c.pos.z).invert();
        S.carry.copy(S.body).setPosition(S.pelvis).multiply(S.carry2);
        m.premultiply(S.carry);
      }
    }
    this.eased(m, c, t, st, gun, low ? 'lowered' : w.mode);
    this.tucked(c, m, st, gun, low && gun !== 'pistol');
    this.kicked(m, gun, c, kick, st.n);
    const act = actionAt(gun, st.age, S.act);
    const mag = S.mag.set(0, 0, 0);
    const off = S.off.set(w.offLocal.x, w.offLocal.y, w.offLocal.z);
    if (gun === 'shotgun') off.z -= act.back;
    if (w.mode === 'reload') this.reloadHands(c, gun, m, st, off, mag, act);
    this.putGun(gun, m, act, mag, st);
    const right = S.gripR;
    right.q.copy(grips.right.q);
    right.wrist.copy(grips.right.wrist);
    right.pose = grips.right.pose;
    if (gun === 'sniper') {
      const k = plateau(st.age, BOLT_TIMES[0] - 0.12, BOLT_TIMES[0], BOLT_TIMES[2], BOLT_TIMES[2] + 0.12);
      if (k > 0) right.wrist.add(S.pa.set(-0.05 - pts.grip.x, -0.006 + act.up - pts.grip.y, 0.02 - act.back - pts.grip.z).multiplyScalar(k));
    }
    if (!hangs || st.ease < st.easeTime) {
      pole.copy(up).negate().addScaledVector(left, low ? -0.5 : -0.75).addScaledVector(fwd, low ? -0.7 : -0.15);
      b.hold(1, m, right, pole);
    } else b.fingers(1, right.pose);
    if (!w.twoHands) return false;
    const l = S.gripL;
    l.q.copy(grips.left.q);
    l.wrist.copy(grips.left.wrist).add(S.pa.set(off.x - pts.fore.x, off.y - pts.fore.y, off.z - pts.fore.z));
    l.pose = grips.left.pose;
    pole.copy(up).negate().addScaledVector(left, 0.55).addScaledVector(fwd, -0.1);
    b.hold(0, m, l, pole);
    return true;
  }

  /** A gun held to the chest in a roll, both hands on it, and turned over with the body that hugs it. */
  private rollingGun(c: Character, b: Body, gun: Gun): void {
    const { left, up, fwd, pole } = S;
    const s = c.appearance.height;
    const grips = gunGrips(gun);
    const { grip } = WEAPON_POINTS[gun as GunId];
    const long = gun !== 'pistol';
    // Across him, the muzzle past his left shoulder; a pistol upright under his chin.
    const z = S.bz.copy(up).multiplyScalar(long ? 0.72 : 0.9).addScaledVector(left, long ? 0.66 : 0.3).addScaledVector(fwd, long ? 0.12 : 0.28).normalize();
    const x = S.bx.copy(fwd).multiplyScalar(long ? 0.75 : 0.2).addScaledVector(left, long ? -0.3 : 1).addScaledVector(z, -0.1);
    const y = S.by.crossVectors(z, x).normalize();
    x.crossVectors(y, z).normalize();
    const at = S.pa.copy(S.shL).add(S.shR).multiplyScalar(0.5).addScaledVector(fwd, (long ? 0.2 : 0.25) * s).addScaledVector(up, (long ? -0.3 : -0.16) * s).addScaledVector(left, (long ? -0.13 : -0.02) * s);
    at.addScaledVector(x, -grip.x).addScaledVector(y, -grip.y).addScaledVector(z, -grip.z);
    const m = S.weapon.makeBasis(x, y, z).setPosition(at);
    pole.copy(up).negate().addScaledVector(left, -0.6);
    b.hold(1, m, grips.right, pole);
    pole.copy(up).negate().addScaledVector(left, 0.6);
    b.hold(0, m, grips.left, pole);
    this.putGun(gun, m.premultiply(rolling(c, b, S.carry)), null, null, this.guns.get(c.id));
  }

  /** Fists up before the chin, and the blow `u` (0..1, -1 for none) of a combo: a right cross, a left jab, a right hook. */
  private guard(b: Body, s: number, u: number, combo: number, yaw: number): void {
    const { left, up, fwd, pole } = S;
    const g = guardAt(u, combo);
    for (const side of [1, 0] as const) {
      const sg = side ? -1 : 1;
      const at = S.pa.copy(S.chest.copy(S.shL).add(S.shR).multiplyScalar(0.5)).addScaledVector(fwd, (side ? 0.23 : 0.33) * s).addScaledVector(up, (side ? 0.17 : 0.15) * s).addScaledVector(left, sg * 0.1 * s);
      const along = S.pb.copy(fwd).multiplyScalar(0.55).addScaledVector(up, 0.8).addScaledVector(left, -sg * 0.25);
      // Thumbs to the face: the palms towards each other, a little to him.
      const thumb = S.d1.copy(fwd).multiplyScalar(-0.8).addScaledVector(up, 0.55).addScaledVector(left, sg * 0.1);
      pole.copy(up).negate().addScaledVector(left, sg * 0.35).addScaledVector(fwd, 0.05);
      if (combo === PUSH && u >= 0) {
        // Open hands at his chest, the fingers up.
        S.d2.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(0.54 * s).add(side ? S.shR : S.shL).addScaledVector(left, -sg * 0.05 * s).setY(S.chest.y - 0.02 * s);
        this.palmOn(b, side, at.lerp(S.d2, g.out), along.set(0, 1, 0).addScaledVector(fwd, 0.35).addScaledVector(left, -sg * 0.2), fwd, pole);
        continue;
      }
      if (g.side === side && g.out > 0) {
        if (combo === 2) {
          // Round from the side at chin height, the elbow up behind it.
          S.d2.copy(S.chest).addScaledVector(fwd, 0.44 * s).addScaledVector(up, 0.1 * s).addScaledVector(left, (0.1 - 0.34 * (1 - g.out)) * s);
          at.lerp(S.d2, Math.min(1, g.out * 2));
          along.lerp(S.d2.copy(fwd).addScaledVector(left, 1.2), g.out);
          thumb.lerp(up, g.out);
          pole.lerp(S.d2.copy(left).multiplyScalar(-1).addScaledVector(up, 0.1), g.out);
        } else {
          // At the face of who stands before him, the arm all but straight.
          const from = side ? S.shR : S.shL;
          S.d2.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(0.72 * s).add(S.chest).setY(S.chest.y + 0.15 * s).sub(from).normalize();
          along.lerp(S.d2, g.out);
          S.d2.multiplyScalar(0.66 * s).add(from);
          at.lerp(S.d2, g.out);
          // The fist turns over on the way: the knuckles up as it lands.
          thumb.lerp(S.d2.copy(left).multiplyScalar(-sg), g.out);
        }
      }
      gripAt(side, S.d2.set(0, 0, 0), along, thumb, HAND.fist, S.gripR, GRASP.along, 0);
      b.hold(side, S.inst.makeTranslation(at.x, at.y, at.z), S.gripR, pole);
    }
  }

  /** The hand `side` of a scanned body laid with its palm's middle at `at`, its fingers `along`, its palm to `face`, `deep` from the bone to what it lies on. */
  private palmOn(b: Body, side: 0 | 1, at: THREE.Vector3, along: THREE.Vector3, face: THREE.Vector3, pole: THREE.Vector3, deep = 0.015, weight = 1): void {
    // (palm = along x thumb for the left hand, so thumb = palm x along.)
    const thumb = S.hold2.crossVectors(face, along).multiplyScalar(side ? -1 : 1);
    gripAt(side, S.holdEnd.set(0, 0, 0), along, thumb, HAND.open, S.gripR, GRASP.along, deep);
    b.hold(side, S.inst.makeTranslation(at.x, at.y, at.z), S.gripR, pole, weight);
  }

  /** The fist `side` of a scanned body closed round a rod at `at` along `dir` (its thumb's way). */
  private fist(b: Body, side: 0 | 1, at: THREE.Vector3, dir: THREE.Vector3, pole: THREE.Vector3): void {
    const along = S.d2.subVectors(at, b.p[ARMS[side] + 1]!);
    gripAt(side, S.holdEnd2.set(0, 0, 0), along, dir, HAND.grip, S.gripR);
    b.hold(side, S.inst.makeTranslation(at.x, at.y, at.z), S.gripR, pole);
  }

  /** Bring two open palms together below the chin. The elbow poles stay out to the sides. */
  private applaud(c: Character, b: Body, t: number): void {
    const weight = smoothstep(0, 0.29, t) * (1 - smoothstep(2.23, 2.89, t));
    const period = 0.25 + hash(c.id, 9) * 0.09;
    const gap = 0.122 * Math.abs(Math.sin((t - 0.33) * Math.PI / period));
    const centre = S.pa.addVectors(S.shL, S.shR).multiplyScalar(0.5)
      .addScaledVector(S.fwd, 0.39 * b.k).addScaledVector(S.up, (-0.105 + 0.023 * Math.cos(t * 8)) * b.k);
    for (const side of [0, 1] as const) {
      const sign = side ? -1 : 1;
      const along = S.d1.copy(S.fwd).addScaledVector(S.up, 0.84 + sign * 0.26);
      const thumb = S.d2.copy(S.up).addScaledVector(S.fwd, -0.8);
      const at = S.pb.copy(centre).addScaledVector(S.left, sign * gap * b.k);
      const pole = S.pole.copy(S.up).negate().addScaledVector(S.left, sign * 0.62);
      gripAt(side, S.holdEnd.set(0, 0, 0), along, thumb, HAND.open, S.gripR, GRASP.along, 0.017);
      b.hold(side, S.inst.makeTranslation(at.x, at.y, at.z), S.gripR, pole, weight);
    }
  }

  /** The first `n` hands of someone seated, off the inside of his thighs and onto them. */
  private handsOnLap(b: Body, n: number): void {
    for (const side of [0, 1] as const) {
      if (side >= n) return;
      const wrist = b.p[ARMS[side] + 2]!;
      const hip = b.p[LEGS[side]]!;
      const thigh = S.d1.subVectors(b.p[LEGS[side] + 1]!, hip);
      const long = thigh.length();
      // The middle of his palm, how far along the thigh it is and how far off its line.
      const palm = S.pa.subVectors(wrist, b.p[ARMS[side] + 1]!).normalize().multiplyScalar(GRASP.along * b.k).add(wrist).sub(hip);
      const at = clamp(palm.dot(thigh) / (long * long), 0, 1);
      const off = palm.addScaledVector(thigh, -at);
      const flat = Math.hypot(off.x, off.z);
      const thick = lerp(0.105, 0.075, at) * b.k;
      if (flat > thick) continue;
      const up = Math.sqrt(thick * thick - flat * flat) - off.y;
      if (up <= 0.003 || at <= 0.02) continue;
      b.raise(side, Math.min(up, 0.16));
    }
  }

  /** Hand `side` of a scanned body `k` (0..1) of the way from where the pose has it to `at`, its fingers `along` and its palm to `face` there. */
  private handTo(b: Body, side: 0 | 1, k: number, at: THREE.Vector3, along: THREE.Vector3, face: THREE.Vector3, pole: THREE.Vector3, deep?: number): void {
    if (k <= 0.001) return;
    if (k < 0.999) {
      const wrist = b.p[ARMS[side] + 2]!;
      const now = S.handNow.subVectors(wrist, b.p[ARMS[side] + 1]!).normalize();
      at.sub(wrist).addScaledVector(now, -GRASP.along * b.k).multiplyScalar(k).add(wrist).addScaledVector(now, GRASP.along * b.k);
      face.multiplyScalar(k).addScaledVector(S.left, (1 - k) * (side ? 1 : -1));
      along.multiplyScalar(k).addScaledVector(now, 1 - k).normalize();
    }
    face.addScaledVector(along, -face.dot(along)).normalize();
    this.palmOn(b, side, at, along, face, pole, deep);
  }

  /** Brace the tyre with the left hand. The socket stays on the hub as the right arm turns. */
  private tighten(b: Body, car: Vehicle, wheel: number, t: number): void {
    const { pa: hub, ahead, pole } = S;
    if (!drawnView(car)?.wheelHub(wheel, hub, ahead)) return;
    const reach = smoothstep(0.04, 0.52, t) * smoothstep(0, 0.38, REPAIR_TIME - t);
    // Swivel extension. At full steering lock the socket is still on the lug,
    // while the handle works across the mechanic's body.
    const pivot = S.d1.copy(hub).sub(S.pelvis).setY(0).normalize();
    ahead.lerp(pivot, 0.88).normalize();
    const left = S.d3.set(ahead.z, 0, -ahead.x).normalize();
    const up = S.d2.crossVectors(ahead, left);
    // Keep the arc high enough to reach the last lug on a collapsed tyre.
    hub.y += 0.042;
    const angle = 0.34 - 0.51 * Math.cos(wrenchTurns(t) * 2 * Math.PI);
    const arm = S.pb.copy(up).multiplyScalar(Math.cos(angle)).addScaledVector(left, -Math.sin(angle));
    const grip = S.d1.copy(hub).addScaledVector(ahead, -RATCHET.socket).addScaledVector(arm, RATCHET.arm);
    const frame = S.worn.makeBasis(S.sc.crossVectors(arm, ahead), arm, ahead).setPosition(grip);
    pole.copy(left).negate().addScaledVector(ahead, -0.48).setY(-0.52);
    b.hold(1, frame, RATCHET_GRIP, pole, reach);
    this.drawShape = KIND.ratchet;
    this.put(this.things, b.carried(1, RATCHET_GRIP, S.inst), 0xffffff);
    this.drawShape = 0;
    pole.copy(left).addScaledVector(ahead, -0.3).setY(-0.25);
    hub.addScaledVector(left, 0.165).addScaledVector(up, 0.11).addScaledVector(ahead, -0.023);
    this.handTo(b, 0, reach, hub, S.pb.copy(up).addScaledVector(left, -0.45).normalize(), S.d1.copy(ahead), pole);
  }

  /** Down by someone lying on the ground, both hands on him: some press on his chest, some only hold him. */
  private helping(c: Character, b: Body, s: number, yaw: number): void {
    const { left, pole } = S;
    const ahead = S.ahead.set(Math.sin(yaw), 0, Math.cos(yaw));
    const press = hash(c.id, 91) < 0.5 ? 0.035 * Math.max(0, Math.sin(this.time * 11)) : 0;
    for (const side of [0, 1] as const) {
      const sg = side ? -1 : 1;
      const apart = press > 0 || hash(c.id, 91) < 0.5 ? 0.02 : 0.13;
      S.pa.set(c.pos.x, c.pos.y + 0.3 - press, c.pos.z).addScaledVector(ahead, 0.76 * s).addScaledVector(left, sg * apart);
      pole.copy(left).multiplyScalar(sg).addScaledVector(ahead, -0.4).setY(-0.1);
      this.handTo(b, side, 1, S.pa, S.pb.copy(ahead).addScaledVector(left, -sg * 0.35).setY(-0.25), S.d1.set(0, -1, 0), pole);
    }
  }

  /** A phone held up at what he looks at: upright in his right hand, or across in both. The hands he has free. */
  private filming(c: Character, b: Body, s: number): number {
    const { left, up, pole } = S;
    const way = S.ahead.set(Math.sin(c.heading), -0.06, Math.cos(c.heading)).normalize();
    const vista = c.brain?.kestrel === 'photographer' && c.brain.mode === 'browse' ? c.brain : null;
    const both = vista ? vista.spotYaw < 0 : hash(c.id, 93) < 0.5;
    const sway = Math.sin(this.time * 0.9 + c.id) * 0.012;
    const high = S.d3.crossVectors(way, S.d2.crossVectors(up, way).normalize()).normalize();
    const at = S.pc.copy(b.p[HEAD]!).addScaledVector(high, 0.06 * s + sway).addScaledVector(way, (both ? 0.4 : 0.46) * s).addScaledVector(S.d2, both ? 0 : -0.05);
    if (vista) {
      const down = 1 - smoothstep(0, 1, vista.phase);
      at.addScaledVector(high, -0.43 * s * down).addScaledVector(way, -0.19 * s * down);
    }
    const m = S.cigAt;
    if (!both) {
      m.makeBasis(S.d2, high, way).setPosition(at);
      pole.copy(up).negate().addScaledVector(left, -0.35);
      b.hold(1, m, PHONE_READ, pole);
      this.put(this.phone, b.carried(1, PHONE_READ, S.inst), 0xffffff);
      return 1;
    }
    // (Its middle is 3 cm up its own length.)
    const across = S.handNow.copy(S.d2).multiplyScalar(-1);
    m.makeBasis(high, S.d2, S.d1.crossVectors(high, S.d2)).setPosition(S.pa.copy(at).addScaledVector(S.d2, -0.03));
    this.put(this.phone, m, 0xffffff);
    for (const side of [0, 1] as const) {
      const sg = side ? 1 : -1;
      S.pa.copy(at).addScaledVector(across, sg * 0.075).addScaledVector(high, -0.02).addScaledVector(way, -0.02);
      pole.copy(up).negate().addScaledVector(across, sg * 0.5);
      this.palmOn(b, side, S.pa, S.pb.copy(high).multiplyScalar(0.5).addScaledVector(way, 0.8).addScaledVector(across, -sg * 0.15), S.d1.copy(across).multiplyScalar(-sg), pole, 0.02);
    }
    return 0;
  }

  /** Staring at it: for a few seconds at a time a hand goes to his mouth, or both to his head, or he points; mostly he stands. The hands he has free. */
  private gawking(c: Character, b: Body, s: number): number {
    const { left, up, fwd, pole } = S;
    const T = 5.5;
    const now = this.time / T + hash(c.id, 95);
    const turn = Math.floor(now);
    const t = (now - turn) * T;
    const does = hash(c.id, 97 + (turn % 64));
    const k = smoothstep(0.2, 0.75, t) * (1 - smoothstep(T - 0.9, T - 0.2, t));
    if (does > 0.62 || k <= 0.001) return 3;
    const head = b.headTurn(S.q);
    if (does < 0.3) {
      const at = S.pa.set(-0.012, -0.045, 0.045).multiplyScalar(s).applyQuaternion(head).add(b.lips(S.pc));
      pole.copy(up).negate().addScaledVector(left, -0.35).addScaledVector(fwd, 0.15);
      this.handTo(b, 1, k, at, S.pb.set(0.5, 0.86, 0).applyQuaternion(head), S.d1.set(0.1, 0, -1).applyQuaternion(head), pole);
      return 1;
    }
    if (does < 0.46) {
      const way = S.ahead.set(Math.sin(c.heading), -0.1, Math.cos(c.heading)).normalize();
      const at = S.pa.copy(S.shR).addScaledVector(way, 0.6 * s).addScaledVector(up, -0.04 * s);
      pole.copy(up).negate().addScaledVector(left, -0.5);
      this.handTo(b, 1, k, at, S.pb.copy(way), S.d1.copy(left).addScaledVector(up, -0.6), pole);
      if (k > 0.5) b.fingers(1, HAND.point);
      return 1;
    }
    for (const side of [0, 1] as const) {
      const sg = side ? -1 : 1;
      const at = S.pa.set(sg * 0.085, 0.15, 0.02).multiplyScalar(s).applyQuaternion(head).add(b.p[HEAD]!);
      pole.copy(left).multiplyScalar(sg).addScaledVector(up, 0.1).addScaledVector(fwd, 0.35);
      this.handTo(b, side, k, at, S.pb.set(-sg * 0.45, 0.75, -0.45).applyQuaternion(head), S.d1.set(-sg, -0.25, 0).applyQuaternion(head), pole);
    }
    return 0;
  }

  /** How far (s) into his round of SMOKE_EVERY s `c` is: the hand up, a draw, down again, and the smoke out. */
  private draws(c: Character): number {
    return (this.time + hash(c.id, 89) * SMOKE_EVERY) % SMOKE_EVERY;
  }

  /** A cigarette in his right hand, brought to his lips every few seconds, the smoke breathed out after; a thread of it off the lit end. */
  private smoking(c: Character, b: Body, s: number): void {
    const { left, up, fwd, pole } = S;
    const t = this.draws(c);
    const k = smoothstep(0, 0.9, t) * (1 - smoothstep(2.3, 3.3, t));
    const turn = b.headTurn(S.q);
    const lips = b.lips(S.pc);
    b.fingers(1, HAND.smoke);
    const cig = b.carried(1, CIGARETTE, S.inst);
    if (k > 0.001) {
      // From where the arm hangs, out round his chest, until the filter is between his lips: ahead and to his left, so
      // that the hand, its palm to his face, does not hide it.
      const at = S.pa.setFromMatrixPosition(cig).lerp(S.pb.copy(lips).addScaledVector(fwd, 0.004), k).addScaledVector(fwd, 0.2 * s * Math.sin(Math.PI * k));
      const lit = S.d1.set(0.55, -0.12, 0.83).normalize();
      const along = S.d2.set(0.5, 0.82, 0).addScaledVector(lit, -(0.5 * lit.x + 0.82 * lit.y)).normalize();
      const there = S.cigThere.setFromRotationMatrix(S.cigAt.makeBasis(along, lit, S.d3.crossVectors(along, lit))).premultiply(turn);
      const q = S.cigNow.setFromRotationMatrix(cig).slerp(there, k);
      pole.copy(up).negate().addScaledVector(left, -0.5).addScaledVector(fwd, 0.25);
      b.hold(1, S.cigAt.makeRotationFromQuaternion(q).setPosition(at), CIGARETTE, pole);
      b.carried(1, CIGARETTE, cig);
    }
    if (!(this.tall > LOOK_PIXELS)) return;
    this.put(this.cigarette, cig, 0xffffff);
    if (!this.smoke || !(this.dt > 0)) return;
    const tip = S.pa.set(0, CIGARETTE_LONG, 0).applyMatrix4(cig);
    const draw = smoothstep(0.9, 1.3, t) * (1 - smoothstep(2, 2.4, t));
    this.puffs += this.dt * 18;
    const out = t > 3 && t < 4.5;
    const way = S.d1.set(0, 0.02, 1).applyQuaternion(turn);
    this.smoke('glow', tip, up, draw);
    for (; this.puffs > 1; this.puffs--) {
      if (draw < 0.5) this.smoke('tip', tip, up, draw);
      if (out) this.smoke('breath', S.pb.copy(lips).addScaledVector(way, 0.02), way, 1);
    }
  }

  /** A scanned body's hand `side` out to `target` with nothing said of how it is turned: the middle of its palm there. */
  private reachFor(b: Body, side: 0 | 1, target: THREE.Vector3, pole: THREE.Vector3): THREE.Vector3 {
    const from = b.p[ARMS[side] + 1]!;
    S.d2.subVectors(target, from).normalize();
    S.wrist.copy(target).addScaledVector(S.d2, -GRASP.along * b.k);
    b.reach(side, S.wrist, pole, null);
    b.fingers(side, HAND.relaxed);
    S.elbow.copy(b.p[ARMS[side] + 1]!);
    return S.hand.copy(target);
  }

  /**
   * Someone out of sight (inSight) is not posed, but what his pose keeps from frame to frame goes on, so the frame he
   * comes into view he is as he would have been: his turn and his fall, the pace his stride eases to, how far he has
   * settled into standing, his feet where they stand if he has not moved (upright() sets them again if he has), and
   * his gun up and in its present hold (trackShot counts his shots and reload in sight or out of it).
   */
  private poseUnseen(c: Character, dt: number): void {
    const gun = this.guns.get(c.id);
    if (gun) gun.raise = gun.hasHeld = false;
    const anim = this.lie.get(c.id);
    if (!anim) return;
    anim.frame = this.frame;
    this.turnAndFall(c, anim, dt);
    const moving = c.speed > 0.3;
    if (c.state !== 'swimming' && anim.lie <= 0.001) {
      anim.walk = damp(anim.walk, moving ? 1 : 0, 10, dt);
      anim.air = damp(anim.air, c.onGround ? 0 : 1, 14, dt);
      if (moving) anim.ease = damp(anim.ease, 0, IDLE_EASE, dt);
      if (anim.held >= 0 && anim.still && !moving && c.pos.x === anim.px && c.pos.z === anim.pz) anim.held = this.frame;
    }
  }

  /** How fast he turns, how far he is down, and no stride while he lies or swims. */
  private turnAndFall(c: Character, anim: Anim, dt: number): void {
    // The rate his heading turns at, kept in every pose (a heading set while lying, swimming or paused is no turn).
    const upright = c.state !== 'swimming' && anim.lie <= 0.001 && c.state !== 'dead' && c.state !== 'knocked';
    if (dt > 0 && upright) anim.turn = damp(anim.turn, clamp(wrapAngle(c.heading - anim.yaw) / dt, -20, 20), TURN_EASE, dt);
    else if (!upright) anim.turn = 0;
    anim.yaw = c.heading;
    const lying = c.state === 'dead' || c.state === 'knocked';
    anim.lie += clamp((lying ? 1 : 0) - anim.lie, -dt * 3, dt * (c.onGround ? 5 : 2.2));
    if (c.state === 'swimming' || anim.lie > 0.001) {
      // Lying or swimming he has no stride: up again, he stands and sets off from his feet.
      anim.walk = 0;
      anim.shift = 0;
      anim.stepper = -1;
    }
    if (c.state === 'swimming') anim.lie = 0;
    else anim.stroke = anim.crawl = 0;
  }

  /** Standing, walking, running, jumping, aiming, punching, cowering and climbing into a car. */
  private upright(c: Character, anim: Anim, dt: number): void {
    const a = c.appearance;
    const s = a.height;
    const bw = a.build;
    const t = trunkPose(c, this.trunk);
    const entering = c.state === 'entering';
    const grounded = c.onGround || entering;
    const was = anim.walk;
    anim.walk = damp(anim.walk, entering ? 1 : t.move, 10, dt);
    if (dt > 0) anim.shift = Math.abs(anim.walk - was) / dt;
    anim.air = damp(anim.air, grounded ? 0 : 1, 14, dt);
    // Standing still, the gait has no weight and is not worked out; otherwise it uses the trunk's gait
    // cycle when it has one (the same speed and direction).
    const idle = anim.walk < 1e-4 && !entering;
    const st = styleOf(c, c === this.player, this.style);
    const g = idle ? this.gaitOut : gait(c.animPhase, entering ? 1.8 : Math.max(0, c.speed), Math.atan2(t.mx, t.mz), this.gaitOut, s, bw, t.move > 0 && !entering ? t.cycle : null, st);
    const walk = idle ? 0 : anim.walk * (1 - anim.air);
    // Drawn hip height: the trunk's gait curve, eased in and out of standing and landings. The simulation
    // uses the curve unsmoothed: once a character walks or stands steadily the two agree to the millimetre
    // and the drawn barrel is the muzzle; for the fraction of a second it takes to fall into or out of a
    // stride they differ by at most the hip bob, a few centimetres, rather than the body popping.
    t.y = lerp(SKELETON.hipY * s, g.hipY, walk);

    const cower = c.brain?.mode === 'cower' && c.state === 'normal' && !(c.staggerTimer > 0);
    const handsUp = cower && cowerHandsUp(c, this.player);
    const crouch = cower && !handsUp;
    const weapon = c.inventory.current;
    const armed = isGun(weapon) && !cower && !entering;
    const fists = weapon === 'fists' && !cower && !entering && (c.punchTimer > 0 || aimed(c));
    const held = !isGun(weapon) && weapon !== 'fists' && !cower && !entering ? weapon : null;
    // A swing of the bat or knife, or a throw, from the press (0) to ready again (1); -1 between.
    const swingAt = held && c.punchTimer > 0 ? clamp(1 - c.punchTimer / SWING_TIME, 0, 1) : -1;
    const punch = fists && c.punchTimer > 0 ? Math.sin(Math.PI * clamp(1 - c.punchTimer / 0.32, 0, 1)) : 0;
    // Place of the punch in the combo: CombatSystem.melee counts meleeCombo on before the punch is thrown.
    const combo = c.meleeCombo === SHOVE ? PUSH : (((c.meleeCombo + 2) % 3) + 3) % 3;

    // Weapon pose from the trunk before any drawn-only offsets, and its recoil.
    let kick = 0;
    if (armed) {
      weaponPoseInto(c, this.wp, t);
      kick = this.kickOf(c);
    }

    // Drawn-only trunk offsets: crouching, punch step and twist, recoil.
    let lean = t.lean;
    let chestYaw = t.chestYaw;
    let drop = 0;
    let step = 0;
    if (crouch) {
      drop = 0.35 * s;
      lean = 0.85;
    }
    if (held) chestYaw += this.heldTwist(held, swingAt, aimed(c), combo);
    if (punch > 0) {
      if (combo === 2) {
        // The hook turns the shoulders through and steps the lead (left) foot in.
        chestYaw += 0.5 * punch;
        lean += 0.12 * punch;
        step = 0.1 * punch;
      } else chestYaw += (combo === 0 ? 0.18 : -0.14) * punch;
    }
    if (kick > 0) {
      // The shot rocks his chest back and turns his gun shoulder back with it (fx/gunMotion.ts Recoil.lean, twist).
      const r = recoilOf(this.wp.weapon);
      lean -= r.lean * kick;
      chestYaw -= r.twist * kick;
    }
    // Hit: the trunk snaps back and to one side (by his id: a row of people does not flinch as one) and sinks a little,
    // and comes up again over the HURT_TIME the sim keeps him hurt; under a burst he stays rocked back. A bullet that
    // drew only a puff of red left him standing like a signpost.
    const hurt = c.alive && !crouch ? clamp(c.hurtTimer / HURT_TIME, 0, 1) : 0;
    if (hurt > 0) {
      const k = hurt * (2 - hurt);
      lean -= FLINCH_LEAN * k;
      chestYaw += (c.id % 2 ? FLINCH_TWIST : -FLINCH_TWIST) * k;
      drop += FLINCH_DROP * s * k;
    }

    // Standing about with nothing in hand he is no post: he breathes, his shoulders ease from side to side and he
    // looks up and down the street, each to his own time.
    // (Eased in and out over half a second or so: he does not snap his head round as he sets off, and one with a
    // phone at his ear or an arm up for a cab keeps his head where it is.)
    const easy = idle && !armed && !fists && !held && !cower && c.alive && hurt === 0 && !this.onPhone(c) && c.hailTimer <= 0;
    anim.ease = damp(anim.ease, easy ? 1 : 0, IDLE_EASE, dt);
    let glance = 0;
    if (anim.ease > 1e-3) {
      const ph = this.time + c.id * 1.7;
      // (The breath and the sway are too small to see stop, and stop at once: a chest under a raised gun is where
      // the simulation has it. The glance is what eases.)
      if (easy) {
        lean += anim.ease * IDLE_BREATH * Math.sin(ph * 1.5);
        chestYaw += anim.ease * IDLE_SWAY * Math.sin(ph * 0.37);
      }
      glance = anim.ease * IDLE_GLANCE * Math.sin(ph * 0.23) * Math.min(1, Math.abs(Math.sin(ph * 0.11)) * 1.6);
    }

    // Turning (anim.turn, see pose), the head goes first, then the chest, and someone moving leans into the turn; the
    // hips follow the heading. Nothing added here moves the trunk of someone with a gun up or just fired: it is where
    // the simulation has it from the frame he aims (an aim pressed mid-turn drops the lean at once; it is back over a
    // fifth of a second when he lowers the gun or puts it away). A lowered gun never fires (a shot raises it first:
    // sim/player.ts and CombatSystem.raiseGun set aiming), so a gun drawn and carried lowered keeps the drawn trunk and
    // goes with it (see `carried` below): drawn mid-turn at 9 rad/s, the chest used to tip back 7 degrees in a frame.
    const pinned = armed && (aimed(c) || c.shotTimer > 0 || (this.guns.get(c.id)?.age ?? Infinity) < RECOIL_TRUNK_TIME);
    anim.loose = pinned ? 0 : damp(anim.loose, 1, LOOSE_EASE, dt);
    const aim = aimed(c);
    const loose = anim.loose;
    chestYaw += loose * clamp(TURN_CHEST * anim.turn, -TURN_CHEST_MAX, TURN_CHEST_MAX);
    const bank = loose * clamp(-TURN_BANK * anim.turn * c.speed * walk, -TURN_BANK_MAX, TURN_BANK_MAX);
    // His own carriage: some walk tall, some a little stooped (not crouching: the simulation ducks him that far).
    if (!crouch) lean += loose * st.slouch;
    // At rest on one leg (anim.ease, as the glance): the hips over it and down a little.
    const rest = loose * anim.ease * (1 - walk);
    const shift = st.support * STAND_SHIFT * s * rest;
    const sag = STAND_DROP * s * (1 - walk);

    const hipYaw = t.hipYaw;
    const hc = Math.cos(hipYaw);
    const hs = Math.sin(hipYaw);
    const P = S.pelvis.set(c.pos.x + hc * shift, c.pos.y + t.y - drop - (sag / 2) * rest, c.pos.z - hs * shift);
    S.e.set(lean, chestYaw, bank, 'YXZ');
    S.body.makeRotationFromEuler(S.e);
    const headPitch = crouch ? 0.35 : aim ? -c.aimPitch * 0.6 - lean * 0.5 : -lean * 0.6;
    // Looking down the barrel of a shouldered gun, over the turned chest; otherwise into the turn.
    const lead = clamp(TURN_HEAD * anim.turn, -TURN_HEAD_MAX, TURN_HEAD_MAX);
    this.torso(c, P, headPitch, aim ? wrapAngle(t.armYaw - chestYaw) : glance + lead);
    this.shoulders(c, P);

    // Legs: planted gait feet, blended with standing feet, the crouch and the airborne tuck, each planted foot held
    // where it came down (gait.ts Foothold).
    const hipLeft = S.hipLeft.set(hc, 0, -hs);
    const hx = hipSpread(bw);
    const hipY = t.y - drop;
    const blend = walk < 0.999 || anim.air > 0.001 || drop > 0 || step > 0;
    const feet = anim.feet;
    // Set again where the gait has them: first drawn, up again, posed again after he went unposed for a while (off
    // screen, he walked on meanwhile), put back in his stride (a correction from the server), or moved further than he
    // could go (a teleport, a correction of more than a step).
    const turned = wrapAngle(c.animPhase - anim.raw);
    const gap = this.frame - anim.held;
    const mx = c.pos.x - anim.px;
    const mz = c.pos.z - anim.pz;
    const moved = Math.sqrt(mx * mx + mz * mz) - Math.max(c.speed, anim.speed) * dt * gap;
    const fresh = anim.held < 0 || gap > HOLD_GAP || turned < -PHASE_BACK || moved > HOLD_JUMP;
    const phase = fresh ? c.animPhase : anim.phase + turned;
    anim.raw = c.animPhase;
    anim.px = c.pos.x;
    anim.pz = c.pos.z;
    anim.speed = c.speed;
    // Each foot's own stride: off the ground when the gait lifts it, down at the gait's next touch-down.
    const u = cycleFraction(phase);
    const uWas = cycleFraction(anim.phase);
    for (let i = 0; i < 2; i++) {
      const hold = feet[i]!;
      const ui = i === 0 ? u : (u + 0.5) % 1;
      SWUNG[i] = 0;
      const was = hold.swing;
      if (idle) {
        hold.swing = false;
        g.legs[i]!.planted = true;
      } else if (fresh || entering) seedStride(hold, g.cycle, phase, ui);
      else SWUNG[i] = stride(hold, g.cycle, phase, ui, i === 0 ? uWas : (uWas + 0.5) % 1, dt, s, (i === 0 ? 1 : -1) * hx * st.width, g.legs[i]!);
      LIFTED[i] = hold.swing && (!was || SWUNG[i]! > hold.s + 1e-9);
      // Where the gait's planted foot is now, carried on with the ground past its lift-off (which a frame catches up to a
      // frame late): a held foot differs from it by what the swing has to carry.
      if (LIFTED[i]) stanceFoot(g.cycle, 1 + (ui - hold.u0) / g.cycle.duty, s, LIFT_OFF[i]!).x += (i === 0 ? 1 : -1) * hx * st.width;
    }
    anim.phase = phase;
    // Toes turned out standing, less so walking.
    const toe = lerp(st.toe, 0.06, walk);
    // Standing: feet a little apart, the free one forward (x to the left, z ahead of the point under each hip).
    const standLx = crouch ? hx + 0.08 : hx + st.apart;
    const standLz = crouch ? 0.05 * s : st.support < 0 ? st.free : 0;
    const standRz = crouch ? 0.05 * s : st.support > 0 ? st.free : 0;
    // Setting off or stopping, one foot steps between the stride and its standing place, lifted on an arc as high as a
    // fifth of the way it goes (at most STEP_LIFT), while the other stays on the ground: the foot in the air when he
    // starts, or with both down the one with further to go, chosen once for the step. (By the rate the gait comes and
    // goes: a steady crawl, part walking and part standing, keeps its feet down.)
    const fl = g.legs[0]!.foot;
    const fr = g.legs[1]!.foot;
    const wayL = blend ? flat(fl.x - standLx, fl.z - standLz) : 0;
    const wayR = blend ? flat(fr.x + standLx, fr.z - standRz) : 0;
    const arc = clamp(anim.shift / 10, 0, 1) * 4 * walk * (1 - walk);
    if (!blend || anim.shift < STEP_SETTLED) anim.stepper = -1;
    else if (anim.stepper < 0) {
      const pl = g.legs[0]!.planted;
      const pr = g.legs[1]!.planted;
      anim.stepper = pl !== pr ? (pl ? 1 : 0) : wayL >= wayR ? 0 : 1;
    }
    // Where the gait and the stance put each foot (hip frame), and the way its shoe faces. Once the simulation has him
    // standing still his feet go to where he stands, each in a step of its own: eased there along the stride, a foot in
    // the air came down onto its place creeping the last few millimetres over the ground.
    const still = t.move === 0 && grounded && !entering;
    const feetWalk = still ? 0 : walk;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      const leg = g.legs[i]!;
      const slack = side !== st.support;
      if (blend) {
        const way = i === 0 ? wayL : wayR;
        const lift = i === anim.stepper && !still ? Math.min(STEP_LIFT * s, 0.2 * way) * arc : 0;
        this.blendLeg(leg.foot, side, side * hx + shift, hipY - (slack ? sag : 0), s, feetWalk, anim.air, step, side * standLx, i === 0 ? standLz : standRz, lift);
        if (LIFTED[i]) this.blendLeg(LIFT_OFF[i]!, side, side * hx + shift, hipY - (slack ? sag : 0), s, feetWalk, anim.air, step, side * standLx, i === 0 ? standLz : standRz, lift);
      }
      GAIT_YAW[i] = hipYaw + side * toe * (slack ? 0.6 : 1);
      GROUNDED[i] = soleLow(leg.foot.y, leg.foot.pitch, s) <= GROUND_EPS;
    }
    // The feet's holds: a planted foot stays put while the gait or the stance has it on the ground, steps when it must
    // and lifts with the gait; a foot in the air comes down where the gait has it. Near the camera each stands on the
    // ground under it (a kerb, a slope); further off on the ground under him.
    // (In the air his height is not the ground's: measured from there, the ground pulled the tucked legs straight down.)
    const ground = this.ground && c.onGround && (c.pos.x - this.camX) ** 2 + (c.pos.z - this.camZ) ** 2 < FEET_NEAR * FEET_NEAR ? this.ground : null;
    HF.x = c.pos.x;
    HF.y = c.pos.y;
    HF.z = c.pos.z;
    HF.c = hc;
    HF.s = hs;
    let reset = fresh || entering;
    for (let i = 0; i < 2 && !reset; i++) {
      const hold = feet[i]!;
      if (hold.down && (hold.x - c.pos.x) ** 2 + (hold.z - c.pos.z) ** 2 > HOLD_FAR * HOLD_FAR) reset = true;
    }
    if (reset) {
      for (let i = 0; i < 2; i++) {
        const hold = feet[i]!;
        hold.yaw = GAIT_YAW[i]!;
        if (GROUNDED[i]) {
          plant(hold, HF, g.legs[i]!.foot, GAIT_YAW[i]!, s, HF.y, 0);
          if (ground) settle(hold, ground, s);
        } else {
          unplant(hold, HF, g.legs[i]!.foot, g.legs[i]!.foot, false, 0);
          hold.done = 1;
        }
      }
    }
    if (still !== anim.still && !reset) {
      for (let i = 0; i < 2; i++) {
        const hold = feet[i]!;
        if (!hold.down) {
          const to = g.legs[i]!.foot;
          const dx = hold.ax - HF.x - (HF.c * to.x + HF.s * to.z);
          const dz = hold.az - HF.z - (-HF.s * to.x + HF.c * to.z);
          restep(hold, this.stepArc(flat(dx, dz), s));
        }
      }
    }
    anim.still = still;
    // Climbing into a car he is walked to the door faster than his stride: his feet are drawn where the gait has them.
    anim.held = entering ? -1 : this.frame;
    const standing = still;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      const leg = g.legs[i]!;
      const hold = feet[i]!;
      const hipX = side * hx + shift;
      const legY = hipY - (side !== st.support ? sag : 0);
      WANT[i] = 0;
      LAID[i] = false;
      if (!hold.down) {
        hold.done = Math.min(1, hold.done + Math.max(dt / STEP_TIME, SWUNG[i]!));
        continue;
      }
      // A planted foot turned too far from the hips pivots with them, on its ball. With no ground to stand it on it is at
      // the height of the ground under him, as all of him is.
      const turn = wrapAngle(hold.yaw - GAIT_YAW[i]!);
      if (Math.abs(turn) > HOLD_TURN) {
        pivot(hold, GAIT_YAW[i]! + Math.sign(turn) * HOLD_TURN, s);
        if (ground) settle(hold, ground, s);
      }
      if (!ground || hold.flat) {
        hold.y = ground ? Math.max(HF.y, hold.under) : HF.y;
        hold.slope = 0;
      }
      const reached = holdFoot(hold, HF, (LIFTED[i] ? LIFT_OFF[i]! : leg.foot).pitch, hipX, legY, s, HELD[i]!);
      const lifts = LIFTED[i] || !GROUNDED[i] || entering || !reached;
      if (lifts) {
        // Off the ground it goes over the ground under where the gait has it.
        const gy = this.layOn(hold, leg.foot, GAIT_YAW[i]!, s, dt, true, ground);
        if (LIFTED[i]) {
          LIFT_OFF[i]!.y += gy;
          LIFT_OFF[i]!.pitch += hold.gs;
        }
        LAID[i] = true;
      }
      // Lifted by the gait it swings from where it stood; lifted otherwise (setting off, a jump) it steps.
      if (LIFTED[i]) {
        // (Where it stands against where the gait's foot stands: not what the leg reaching it later would make of it.)
        onHold(hold, HF, LIFT_OFF[i]!.pitch - hold.slope, s, HELD[i]!);
        // (A swing carrying a difference of its own lifts its sole by a quarter of it: the swing's own lift starts slowly,
        // and its toe dragged over the ground while a change of direction's 0.4 m was blended out.)
        const off = flat(HELD[i]!.x - LIFT_OFF[i]!.x, HELD[i]!.z - LIFT_OFF[i]!.z);
        unplant(hold, HF, HELD[i]!, LIFT_OFF[i]!, false, Math.min(0.25 * off, STEP_LIFT * s));
      } else if (!GROUNDED[i] || entering || !reached) unplant(hold, HF, HELD[i]!, leg.foot, c.onGround, this.stepArc(flat(leg.foot.x - HELD[i]!.x, leg.foot.z - HELD[i]!.z), s));
      else if (standing) {
        const off = flat(HELD[i]!.x - leg.foot.x, HELD[i]!.z - leg.foot.z);
        const turned = Math.abs(wrapAngle(hold.yaw - GAIT_YAW[i]!));
        if (off > STEP_SLACK * s || turned > STEP_TURN) WANT[i] = off + 0.2 * turned;
      }
    }
    // Standing, one foot steps at a time: the one further from its place, once the other is down.
    for (let i = 0; i < 2; i++) {
      const hold = feet[i]!;
      const other = feet[1 - i]!;
      if (WANT[i]! > 0 && hold.down && other.down && WANT[i]! >= WANT[1 - i]!) {
        this.layOn(hold, g.legs[i]!.foot, GAIT_YAW[i]!, s, dt, true, ground);
        LAID[i] = true;
        unplant(hold, HF, HELD[i]!, g.legs[i]!.foot, true, this.stepArc(flat(g.legs[i]!.foot.x - HELD[i]!.x, g.legs[i]!.foot.z - HELD[i]!.z), s));
        break;
      }
    }
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      const leg = g.legs[i]!;
      const hold = feet[i]!;
      const hipX = side * hx + shift;
      const legY = hipY - (side !== st.support ? sag : 0);
      let yaw = hold.yaw;
      if (hold.down) copyFoot(leg.foot, HELD[i]!);
      else {
        const gy = LAID[i] ? hold.gy - HF.y : this.layOn(hold, leg.foot, GAIT_YAW[i]!, s, dt, reset, ground);
        yaw = carry(hold, HF, leg.foot, GAIT_YAW[i]!, s, gy, ground ? hold.gs : 0, ground !== null);
        this.passBy(leg.foot, yaw, feet[1 - i]!, side, hipYaw, s);
        // Down where the gait has it, once the difference it left the ground with is gone (the last few millimetres at once).
        if (hold.done >= 1 && GROUNDED[i] && !entering) {
          const pitch = leg.foot.pitch - (ground ? hold.gs : 0);
          this.land(hold, leg.foot, yaw, s, gy, ground);
          if (!holdFoot(hold, HF, pitch, hipX, legY, s, leg.foot) && ground) {
            hold.flat = true;
            hold.under = hold.y;
            hold.y = Math.max(HF.y, hold.under);
            hold.slope = 0;
            holdFoot(hold, HF, pitch, hipX, legY, s, leg.foot);
          }
        }
      }
      solveLeg(hipX, legY, s, leg);
      if (!hold.down) {
        const gy = ground ? hold.gy - HF.y : 0;
        swingAnkle(leg, s, clearance(hold) + gy);
        // A foot the gait has down that touches the ground stands there (landing from a jump, its toe turned down onto it).
        if (!hold.swing && hold.done >= 1 && !entering && soleLow(leg.ankle.y - gy, leg.foot.pitch - (ground ? hold.gs : 0), s) <= GROUND_EPS) {
          leg.foot.x = leg.ankle.x;
          leg.foot.y = leg.ankle.y;
          leg.foot.z = leg.ankle.z;
          this.land(hold, leg.foot, yaw, s, gy, ground);
        }
      }
      drawn(hold, HF, leg.ankle, leg.foot.pitch, yaw);
      // Hip frame (yaw only, origin on the ground under the hips) to world.
      const hip = (i === 0 ? S.hipL : S.hipR).set(c.pos.x + hc * hipX, c.pos.y + legY, c.pos.z - hs * hipX);
      const k = leg.knee;
      const f = leg.ankle;
      S.knee.set(c.pos.x + hc * k.x + hs * k.z, c.pos.y + k.y, c.pos.z - hs * k.x + hc * k.z);
      S.ankle.set(c.pos.x + hc * f.x + hs * f.z, c.pos.y + f.y, c.pos.z - hs * f.x + hc * f.z);
      this.leg(hip, S.knee, S.ankle, hipLeft, c);
      this.shoe(S.ankle, yaw, leg.foot.pitch, s);
    }

    // Arms.
    const left = S.left;
    const up = S.up;
    const fwd = S.fwd;
    const pole = S.pole;
    const reach = (SKELETON.upperArm + SKELETON.forearm + SKELETON.hand) * s;
    let leftDone = false;
    let rightDone = false;
    if (armed) {
      const w = this.wp;
      const gun = w.weapon;
      const st = this.guns.get(c.id)!;
      const pts = WEAPON_POINTS[gun];
      // The simulation's pose (carried with the drawn chest while lowered), eased out of the last hold or up from the
      // hip, then kicked about the grip (pistol) or the shoulder (long guns, launcher).
      const m = this.gunBasis(w, S.weapon);
      if (!pinned) this.carried(m, c, t, P);
      this.eased(m, c, t, st, gun, w.mode);
      this.kicked(m, gun, c, kick, st.n);
      // The action after the shot, and the off hand's work: on the pump as it is worked, through a reload's moves.
      const act = actionAt(gun, st.age, S.act);
      const mag = S.mag.set(0, 0, 0);
      const off = S.off.set(w.offLocal.x, w.offLocal.y, w.offLocal.z);
      if (gun === 'shotgun') off.z -= act.back;
      if (w.mode === 'reload') this.reloadHands(c, gun, m, st, off, mag, act);
      this.putGun(gun, m, act, mag, st);
      // The right hand on the grip, or on a sniper rifle's bolt while it is worked.
      const grip = S.targetR.set(pts.grip.x, pts.grip.y, pts.grip.z);
      if (gun === 'sniper') {
        const k = plateau(st.age, BOLT_TIMES[0] - 0.12, BOLT_TIMES[0], BOLT_TIMES[2], BOLT_TIMES[2] + 0.12);
        if (k > 0) grip.lerp(S.pa.set(-0.05, -0.006 + act.up, 0.02 - act.back), k);
      }
      grip.applyMatrix4(m);
      pole.copy(up).negate().addScaledVector(left, w.mode === 'lowered' ? -0.4 : -0.8).addScaledVector(fwd, w.mode === 'lowered' ? -0.6 : -0.2);
      this.armTo(S.shR, grip, pole, left, c);
      rightDone = true;
      if (w.twoHands) {
        off.applyMatrix4(m);
        pole.copy(up).negate().addScaledVector(left, 0.7).addScaledVector(fwd, -0.2);
        this.armTo(S.shL, S.targetL.copy(off), pole, left, c);
        leftDone = true;
      }
    } else if (held && (held === 'bat' || held === 'knife' || swingAt >= 0 || aimed(c))) {
      leftDone = this.heldArms(c, held, swingAt, combo);
      rightDone = true;
    } else if (fists) {
      // Guard up; punches alternate by combo: right jab, left jab, right hook with a twist and a step.
      for (const side of [1, -1]) {
        const sh = side > 0 ? S.shL : S.shR;
        const target = (side > 0 ? S.targetL : S.targetR).copy(sh).addScaledVector(fwd, (side > 0 ? 0.3 : 0.24) * s).addScaledVector(up, 0.1 * s).addScaledVector(left, -side * 0.13);
        const striking = punch > 0 && (combo === 1 ? side > 0 : side < 0);
        if (striking) {
          if (combo === 2) {
            // Hook: swings out wide, then across to the chin line with the elbow bent.
            S.d1.copy(sh).addScaledVector(fwd, 0.42 * s).addScaledVector(left, 0.12).addScaledVector(up, 0.05 * s);
            target.lerp(S.d1, punch).addScaledVector(left, -side * 0.22 * Math.sin(Math.PI * punch));
          } else {
            S.d1.copy(sh).addScaledVector(fwd, reach * 0.96).addScaledVector(left, -side * 0.06).addScaledVector(up, 0.02);
            target.lerp(S.d1, punch);
          }
        }
        pole.copy(up).negate().addScaledVector(left, side * 0.9).addScaledVector(fwd, -0.2);
        this.armTo(sh, target, pole, left, c);
        if (side < 0) {
          S.heldHand.copy(S.hand);
          S.heldElbow.copy(S.elbow);
        }
      }
      leftDone = rightDone = true;
    } else if (cower) {
      for (const side of [1, -1]) {
        const sh = side > 0 ? S.shL : S.shR;
        const target = side > 0 ? S.targetL : S.targetR;
        if (handsUp) {
          target.copy(sh).addScaledVector(up, 0.42 * s).addScaledVector(left, side * 0.14).addScaledVector(fwd, 0.08);
          pole.copy(left).multiplyScalar(side).addScaledVector(up, -0.4);
        } else {
          // Hands clasped over the back of the head.
          target.copy(S.neck).addScaledVector(up, 0.27 * s).addScaledVector(left, side * 0.08).addScaledVector(fwd, -0.02);
          pole.copy(fwd).addScaledVector(left, side * 0.8);
        }
        this.armTo(sh, target, pole, left, c);
      }
      leftDone = rightDone = true;
    } else if (entering) {
      // Reaching for the door handle.
      S.targetR.copy(S.shR).addScaledVector(fwd, 0.5 * s).addScaledVector(up, -0.15 * s).addScaledVector(left, 0.05);
      pole.copy(up).negate().addScaledVector(left, -0.4).addScaledVector(fwd, -0.3);
      this.armTo(S.shR, S.targetR, pole, left, c);
      rightDone = true;
    } else if (c === this.player && !held && this.handles.begin(c)) {
      const right = this.handles.side === 1;
      const sh = right ? S.shR : S.shL;
      const target = (right ? S.targetR : S.targetL).copy(sh).addScaledVector(up, -0.59 * s)
        .addScaledVector(fwd, 0.11 * s).lerp(this.handles.target, this.handles.weight);
      this.armTo(sh, target, this.handles.pole, left, c);
      rightDone = right;
      leftDone = !right;
    } else if (this.onPhone(c) && !held) {
      // On a call: the right hand up at the ear, the phone in it.
      S.targetR.copy(S.neck).addScaledVector(up, 0.17 * s).addScaledVector(left, -0.11).addScaledVector(fwd, 0.03);
      pole.copy(up).negate().addScaledVector(left, -0.9).addScaledVector(fwd, 0.2);
      this.armTo(S.shR, S.targetR, pole, left, c);
      rightDone = true;
      S.inst.makeBasis(S.bx.copy(fwd), S.by.copy(up), S.bz.copy(left).negate()).setPosition(S.hand.x + left.x * 0.03, S.hand.y, S.hand.z + left.z * 0.03);
      this.put(this.phone, S.inst, 0xffffff);
    } else if (c.hailTimer > 0 && !held) {
      // Waving down a taxi (Character.hailTimer): the right arm up high, the hand waving from side to side.
      S.targetR.copy(S.shR).addScaledVector(up, 0.42 * s).addScaledVector(fwd, 0.16 * s).addScaledVector(left, -0.1 + 0.06 * Math.sin(this.time * 7 + c.id));
      pole.copy(left).negate().addScaledVector(up, -0.4);
      this.armTo(S.shR, S.targetR, pole, left, c);
      rightDone = true;
    }
    // Free arms swing with the gait, and go out for balance in the air. Standing they hang plumb (against his lean)
    // with the elbows a little bent, the hands a touch forward of the thighs.
    const air = anim.air;
    for (let i = 0; i < 2; i++) {
      if (i === 0 ? leftDone : rightDone) continue;
      const sw = g.arms[i]!;
      const pitch = lerp(lerp(-0.03 - lean, sw.pitch, walk), -0.8, air);
      const abduct = lerp(lerp(0.1, sw.abduct, walk), 0.55, air);
      const elbow = lerp(lerp(st.hang, sw.elbow, walk), 0.8, air);
      this.armFK(i === 0 ? S.shL : S.shR, i === 0 ? 1 : -1, pitch, abduct, elbow, lerp(0, sw.out, walk), c);
      if (i === 1) {
        S.heldHand.copy(S.hand);
        S.heldElbow.copy(S.elbow);
      }
    }
    if (held && !rightDone) this.heldItem(held, punch, S.heldHand, S.heldElbow, up, fwd);
  }

  /**
   * The off hand through `c`'s reload of `gun` (at `m`), by how far through it he is: its target `off` and the
   * magazine's offset `mag` in the weapon frame, and the action `act` where the hand works it. A magazine is taken out,
   * carried to the pouch on his left hip and back, and pushed home, then the action is worked; a shotgun is fed shell by
   * shell from the pouch through its loading port and pumped; the launcher is loaded from behind.
   */
  private reloadHands(c: Character, gun: Gun, m: THREE.Matrix4, st: GunState, off: THREE.Vector3, mag: THREE.Vector3, act: Action): void {
    const spec = WEAPONS[gun];
    const f = clamp(1 - c.reloadTimer / Math.max(1e-3, spec.reload), 0, 1);
    const pts = WEAPON_POINTS[gun];
    const s = c.appearance.height;
    // The pouch on his left hip, in the weapon frame.
    const P = S.pouch.copy(S.pelvis).addScaledVector(S.left, (hipSpread(c.appearance.build) + 0.05) * c.appearance.build).addScaledVector(S.fwd, 0.08 * s).addScaledVector(S.up, -0.02 * s);
    P.applyMatrix4(S.inv.copy(m).invert());
    const k = S.keys;
    const F = k[0]!.set(pts.fore.x, pts.fore.y, pts.fore.z);
    const grab = MAG_GRAB[gun as GunId];
    if (gun === 'pistol') {
      // Under the grip, the pouch, up into the grip, over the slide's rear and racked back.
      k[1]!.set(0, -0.125, -0.005);
      k[2]!.copy(P);
      k[3]!.copy(P).add(S.pa.set(0, 0.03, 0));
      k[4]!.copy(k[1]!);
      const R0 = k[5]!.set(0, 0.026, 0.012);
      k[6]!.set(0, 0.026, 0.012 - SLIDE);
      k[7]!.copy(F);
      along(f, PISTOL_RELOAD, k, off);
      // Empty, the slide stays back until it is racked; racked, it goes with the hand and runs home.
      const rack = f > PISTOL_RELOAD[5] && f < PISTOL_RELOAD[6] ? clamp(R0.z - off.z, 0, SLIDE) : 0;
      act.back = Math.max(act.back, st.empty && f < PISTOL_RELOAD[6] ? SLIDE : rack);
    } else if (grab) {
      const G = k[1]!.set(grab[0], grab[1], grab[2]);
      k[2]!.copy(G).add(S.pa.set(0, -0.12, 0));
      k[3]!.copy(P);
      k[4]!.copy(P).add(S.pa.set(0, 0.03, 0));
      k[5]!.copy(G).add(S.pa.set(0, -0.09, 0));
      k[6]!.copy(G);
      // The cocking handle: the SMG's knob on its left, the rifle's at the back of its receiver; the sniper's bolt is
      // the right hand's.
      const C = k[7]!;
      if (gun === 'smg') C.set(0.034, 0.016, 0.205);
      else if (gun === 'rifle') C.set(0, 0.03, -0.02);
      else C.copy(F);
      k[8]!.copy(C).add(S.pa.set(0, 0, gun === 'sniper' ? 0 : -0.05));
      k[9]!.copy(F);
      along(f, MAG_RELOAD, k, off);
      if (f > MAG_RELOAD[1] && f < MAG_RELOAD[6]) mag.copy(off).sub(G);
      if (gun === 'smg' && f > MAG_RELOAD[7] && f < MAG_RELOAD[9]) act.back = Math.max(act.back, clamp(C.z - off.z, 0, KNOB));
    } else if (gun === 'shotgun') {
      const L = k[1]!.set(0, -0.05, 0.06);
      const Q = k[2]!.copy(P);
      if (f < SHELLS_FROM) off.copy(F).lerp(L, ease01(f / SHELLS_FROM));
      else if (f < SHELLS_TO) {
        // Each shell: to the pouch, a moment there, back to the port, and pushed in.
        const u = (((f - SHELLS_FROM) / (SHELLS_TO - SHELLS_FROM)) * SHELLS) % 1;
        off.copy(L).lerp(Q, u < 0.4 ? ease01(u / 0.4) : u < 0.5 ? 1 : 1 - ease01((u - 0.5) / 0.4));
      } else if (f < 0.9) off.copy(L).lerp(F, ease01((f - SHELLS_TO) / (0.9 - SHELLS_TO)));
      else {
        // The pump worked to chamber the first.
        act.back = PUMP * plateau(f, 0.9, 0.95, 0.95, 1);
        off.copy(F);
        off.z -= act.back;
      }
    } else {
      // The launcher: a rocket from the pouch, behind the tube, pushed in.
      k[1]!.copy(P);
      k[2]!.copy(P).add(S.pa.set(0, 0.03, 0));
      k[4]!.set(pts.reload.x, pts.reload.y, pts.reload.z);
      k[3]!.copy(k[4]!).add(S.pa.set(0, 0, -0.3));
      k[5]!.copy(F);
      along(f, ROCKET_RELOAD, k, off);
    }
  }

  /**
   * Moves a gun carried lowered (`m`, placed by the simulation's trunk `t`) with the chest as drawn (S.body at the
   * pelvis `P`): what the renderer adds to the trunk of someone not aiming (the lean into a turn, his carriage, his
   * stance) carries the gun and the arms holding it, which would otherwise hang where the simulation has the chest.
   */
  private carried(m: THREE.Matrix4, c: Character, t: Trunk, P: THREE.Vector3): void {
    S.e.set(t.lean, t.chestYaw, 0, 'YXZ');
    const sim = S.carry2.makeRotationFromEuler(S.e).setPosition(c.pos.x, c.pos.y + t.y, c.pos.z).invert();
    S.carry.copy(S.body).setPosition(P).multiply(sim);
    m.premultiply(S.carry);
  }

  /**
   * How far a swing or a throw turns the chest (rad, + to his left): a bat cocked over his right shoulder turns him
   * right, comes round through the strike and follows through to his left; a slash of the knife sweeps him right to
   * left and a stab turns his right shoulder in; a throw is wound up side-on (held aimed) and unwinds through the
   * release. `u` is the swing's progress (swingAt), -1 between.
   */
  private heldTwist(id: WeaponId, u: number, aim: boolean, combo: number): number {
    const rest = aim ? (id === 'bat' ? -0.3 : id === 'grenade' || id === 'molotov' ? -0.45 : 0) : 0;
    if (u < 0) return rest;
    if (id === 'bat') return u < 0.1 ? lerp(-0.3, 0.1, ease01(u / 0.1)) : u < 0.45 ? lerp(0.1, 0.55, ease01((u - 0.1) / 0.35)) : lerp(0.55, rest, ease01((u - 0.45) / 0.55));
    if (id === 'knife') {
      if (combo === 2) return u < 0.12 ? lerp(0, -0.3, u / 0.12) : u < 0.45 ? lerp(-0.3, 0.45, ease01((u - 0.12) / 0.33)) : lerp(0.45, 0, ease01((u - 0.45) / 0.55));
      return 0.25 * Math.sin(Math.PI * Math.min(1, u / 0.6));
    }
    return u < THROW_RELEASE ? -0.1 : u < 0.5 ? lerp(-0.1, 0.4, ease01((u - THROW_RELEASE) / (0.5 - THROW_RELEASE))) : lerp(0.4, rest, ease01((u - 0.5) / 0.5));
  }

  /**
   * The arms and what they hold for a bat, a knife or a throw (the chest already turned by heldTwist). The bat is held
   * in both fists on its handle: carried over the right shoulder, cocked up behind it when aimed, swung flat round in
   * front of him (the strike within a frame or two of the press, when the simulation lands it) and followed through to
   * his left, then brought back up. The knife is held low ahead along the forearm's line, thrust forward or slashed
   * across. A grenade or a bottle is drawn back behind his head while he aims, its free arm pointing ahead; the throw's
   * hand is at the point it leaves from (sim/throwables.ts throwLaunch) on the frame it is thrown, then follows through
   * across him, empty until the next one is in hand. Returns whether the left arm was posed.
   */
  private heldArms(c: Character, id: WeaponId, u: number, combo: number): boolean {
    const s = c.appearance.height;
    const left = S.left;
    const up = S.up;
    const fwd = S.fwd;
    const pole = S.pole;
    const aim = aimed(c);
    const H = S.hold.set(0, 0, 0);
    const D = S.holdDir.set(0, 1, 0);
    // The middle of his chest at shoulder height.
    const C = S.chest.copy(S.pelvis).addScaledVector(up, SKELETON.shoulderY * 0.85 * s);
    if (id === 'bat') {
      if (u < 0) this.batReady(aim, s, H, D);
      else if (u < 0.1) {
        const k = ease01(u / 0.1);
        this.batReady(aim, s, H, D);
        this.batArc(s, lerp(-1.3, 0, k), 0, S.pa, S.pb);
        H.lerp(S.pa, k);
        D.lerp(S.pb, k).normalize();
      } else if (u < 0.45) {
        const k = ease01((u - 0.1) / 0.35);
        this.batArc(s, lerp(0, 1.5, k), 0.3 * k, H, D);
      } else {
        const k = ease01((u - 0.45) / 0.55);
        this.batArc(s, 1.5, 0.3, H, D);
        this.batReady(aim, s, S.pa, S.pb);
        H.lerp(S.pa, k);
        // Brought back up over the top (from pointing to his left to up behind his shoulder, never back along his arm).
        D.lerp(S.pb, k).addScaledVector(up, Math.sin(Math.PI * k)).normalize();
      }
      pole.copy(up).negate().addScaledVector(left, -0.6).addScaledVector(fwd, -0.2);
      this.armTo(S.shR, H, pole, left, c);
      const hand = S.heldHand.copy(S.hand);
      // In both hands on the handle when aimed or swinging; carried on the shoulder in the right alone.
      const both = aim || u >= 0;
      if (both) {
        S.targetL.copy(hand).addScaledVector(D, -0.085);
        pole.copy(up).negate().addScaledVector(left, 0.6).addScaledVector(fwd, -0.2);
        this.armTo(S.shL, S.targetL, pole, left, c);
        if (this.live) this.fist(this.live, 0, S.targetL, D, pole);
        pole.copy(up).negate().addScaledVector(left, -0.6).addScaledVector(fwd, -0.2);
      }
      this.heldAlong(id, hand, D, fwd);
      return both;
    }
    if (id === 'knife') {
      // Low ahead, the blade along the forearm's line.
      const ready = S.pa.copy(S.shR).addScaledVector(fwd, 0.3 * s).addScaledVector(up, -0.33 * s).addScaledVector(left, 0.03);
      H.copy(ready);
      D.copy(fwd).multiplyScalar(0.9).addScaledVector(up, -0.25).normalize();
      if (u >= 0 && combo === 2) {
        // A slash from his right across to his left, the blade flat along it.
        const from = S.pb.copy(S.shR).addScaledVector(fwd, 0.35 * s).addScaledVector(left, -0.12).addScaledVector(up, 0.04 * s);
        const to = S.chest.addScaledVector(fwd, 0.35 * s).addScaledVector(left, 0.35 * s).addScaledVector(up, -0.06 * s);
        if (u < 0.12) H.lerp(from, ease01(u / 0.12));
        else if (u < 0.45) H.copy(from).lerp(to, ease01((u - 0.12) / 0.33));
        else H.copy(to).lerp(ready, ease01((u - 0.45) / 0.55));
        if (u >= 0.12 && u < 0.45) D.copy(left).multiplyScalar(0.8).addScaledVector(fwd, 0.6).normalize();
      } else if (u >= 0) {
        // A thrust straight ahead from the hip.
        const k = u < 0.15 ? ease01(u / 0.15) : u < 0.3 ? 1 : 1 - ease01((u - 0.3) / 0.7);
        H.lerp(S.pb.copy(S.shR).addScaledVector(fwd, 0.55 * s).addScaledVector(up, -0.12 * s).addScaledVector(left, 0.12), k);
        D.lerp(fwd, k).normalize();
      }
      pole.copy(up).negate().addScaledVector(left, -0.7).addScaledVector(fwd, -0.3);
      this.armTo(S.shR, H, pole, left, c);
      this.heldAlong(id, S.hand, D, fwd);
      return false;
    }
    // A grenade or a bottle, thrown along his aim (the player's follows the camera, aiming or not: sim/player.ts).
    const yaw = c.aimYaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const release = S.pb.set(c.pos.x + fx * 0.25 - fz * 0.22, c.pos.y + c.height * 0.92, c.pos.z + fz * 0.25 + fx * 0.22);
    // Drawn back and up off his right shoulder, clear of his head (the elbow out to the side, as an overarm throw is).
    const cocked = S.pa.copy(S.shR).addScaledVector(up, 0.12 * s).addScaledVector(fwd, -0.28 * s).addScaledVector(left, -0.2 * s);
    const across = S.hold2.copy(C).addScaledVector(left, 0.2 * s).addScaledVector(fwd, 0.3 * s).addScaledVector(up, -0.35 * s);
    const hang = S.holdEnd.copy(S.shR).addScaledVector(fwd, 0.12 * s).addScaledVector(up, -0.5 * s);
    if (u < 0) H.copy(cocked);
    else if (u < THROW_RELEASE) H.copy(release);
    else if (u < 0.5) H.copy(release).lerp(across, ease01((u - THROW_RELEASE) / (0.5 - THROW_RELEASE)));
    else H.copy(across).lerp(aim ? cocked : hang, ease01((u - 0.5) / 0.5));
    pole.copy(up).negate().addScaledVector(left, -0.8).addScaledVector(fwd, u < 0 ? -0.6 : 0.2);
    this.armTo(S.shR, H, pole, left, c);
    // The free arm points the way while he aims, and is pulled in through the throw.
    let leftArm = false;
    if (aim || (u >= 0 && u < 0.5)) {
      S.targetL.copy(S.shL).addScaledVector(fwd, 0.5 * s).addScaledVector(up, 0.08 * s);
      if (u >= 0) S.targetL.lerp(S.pa.copy(C).addScaledVector(left, 0.25 * s).addScaledVector(up, -0.3 * s).addScaledVector(fwd, 0.05 * s), ease01(u / 0.5));
      pole.copy(up).negate().addScaledVector(left, 0.8);
      this.armTo(S.shL, S.targetL, pole, left, c);
      leftArm = true;
    }
    // In hand until it is thrown, and again once the next is (the throw's last quarter).
    if (u < 0 || u > 0.75) this.heldAlong(id, S.hand, D.copy(up).multiplyScalar(0.7).addScaledVector(fwd, 0.4).normalize(), fwd);
    return leftArm;
  }

  /**
   * A bat ready (`h` the hands, `d` along it, from the drawn chest S.chest and shoulders): cocked up behind his right
   * shoulder when aimed, carried on it otherwise.
   */
  private batReady(aim: boolean, s: number, h: THREE.Vector3, d: THREE.Vector3): void {
    const { left, up, fwd } = S;
    if (aim) {
      h.copy(S.chest).addScaledVector(left, -0.17).addScaledVector(fwd, 0.2 * s).addScaledVector(up, 0.02 * s);
      d.copy(up).multiplyScalar(0.9).addScaledVector(fwd, -0.3).addScaledVector(left, -0.3).normalize();
    } else {
      h.copy(S.shR).addScaledVector(fwd, 0.2 * s).addScaledVector(up, -0.28 * s).addScaledVector(left, 0.06);
      d.copy(up).multiplyScalar(0.8).addScaledVector(fwd, -0.5).addScaledVector(left, -0.12).normalize();
    }
  }

  /** A bat round in front of him at `phi` (rad, + to his left): the hands on an arc at chest height, the bat flat and leading them. */
  private batArc(s: number, phi: number, drop: number, h: THREE.Vector3, d: THREE.Vector3): void {
    const { left, up, fwd } = S;
    h.copy(S.chest).addScaledVector(fwd, Math.cos(phi) * 0.36 * s).addScaledVector(left, Math.sin(phi) * 0.36 * s).addScaledVector(up, -0.08 * s);
    const psi = phi * 1.1 + 0.15;
    d.copy(fwd).multiplyScalar(Math.cos(psi)).addScaledVector(left, Math.sin(psi)).addScaledVector(up, -0.1 - drop).normalize();
  }

  /** Puts held item `id` in the fist at `hand`, along the unit `dir` (its +y), turned square to `fwd`. */
  private heldAlong(id: WeaponId, hand: THREE.Vector3, dir: THREE.Vector3, fwd: THREE.Vector3): void {
    const part = this.weapons.get(id);
    if (!part) return;
    if (this.live) this.fist(this.live, 1, hand, dir, S.pole);
    const Y = S.by.copy(dir);
    const X = S.bx.copy(fwd).cross(Y);
    if (X.lengthSq() < 1e-8) X.set(1, 0, 0).cross(Y);
    X.normalize();
    const Z = S.bz.crossVectors(X, Y);
    S.inst.makeBasis(X, Y, Z).setPosition(hand);
    this.put(part, S.inst, 0xffffff);
  }

  /**
   * A bat, knife, grenade or molotov in the right hand: out of the fist along the forearm, a bat held up over the
   * shoulder that comes round forward with the swing (`swing` 0..1), a knife's blade forward.
   */
  private heldItem(id: WeaponId, swing: number, hand: THREE.Vector3, elbow: THREE.Vector3, up: THREE.Vector3, fwd: THREE.Vector3): void {
    const part = this.weapons.get(id);
    if (!part) return;
    const Y = S.by.subVectors(hand, elbow);
    if (Y.lengthSq() < 1e-10) Y.copy(up);
    Y.normalize();
    if (id === 'bat') Y.multiplyScalar(0.35).addScaledVector(up, 1 - swing).addScaledVector(fwd, 0.3 + 1.2 * swing).normalize();
    else if (id === 'knife') Y.addScaledVector(fwd, 0.9).normalize();
    else Y.addScaledVector(up, 0.6).normalize();
    const X = S.bx.copy(fwd).cross(Y);
    if (X.lengthSq() < 1e-8) X.set(1, 0, 0).cross(Y);
    X.normalize();
    const Z = S.bz.crossVectors(X, Y);
    S.inst.makeBasis(X, Y, Z).setPosition(hand);
    this.put(part, S.inst, 0xffffff);
  }

  /**
   * Blends a gait foot towards a standing foot at (sx, sz) (hip frame), the airborne tuck (towards the hip joint at
   * (hipX, hipY)) and the hook's step.
   */
  private blendLeg(f: FootTarget, side: number, hipX: number, hipY: number, s: number, walk: number, air: number, step: number, sx: number, sz: number, lift: number): void {
    f.x = lerp(sx, f.x, walk);
    f.y = lerp(SKELETON.ankleY * s, f.y, walk);
    f.z = lerp(sz, f.z, walk) + (side > 0 ? step : 0);
    f.pitch = lerp(0, f.pitch, walk);
    f.y += lift;
    if (air > 0) {
      // Knees drawn up under the body.
      f.x = lerp(f.x, hipX, air);
      f.y = lerp(f.y, hipY - 0.5 * s, air);
      f.z = lerp(f.z, -0.08 * s, air);
      f.pitch = lerp(f.pitch, -0.45, air);
    }
    // Easing a foot rolled up on its toes or heel towards a flat one can tip that edge under the ground: lift it back.
    const low = soleLow(f.y, f.pitch, s);
    if (low < 0) f.y -= low;
  }

  /**
   * Sets a foot in the air over the ground under where the gait has it (`foot`, hip frame, flat ground under him),
   * eased or (`snap`) at once, and returns that ground's height above his.
   */
  private layOn(hold: Foothold, foot: FootTarget, yaw: number, s: number, dt: number, snap: boolean, ground: Ground | null): number {
    if (!ground) return 0;
    overGround(hold, HF, foot, yaw, ground, s, dt, snap);
    const gy = hold.gy - HF.y;
    foot.y += gy;
    foot.pitch += hold.gs;
    return gy;
  }

  /** Plants a foot in the air where it is drawn (`foot`, hip frame, `gy` over his ground), on the ground under it. */
  private land(hold: Foothold, foot: FootTarget, yaw: number, s: number, gy: number, ground: Ground | null): void {
    plant(hold, HF, foot, yaw, s, HF.y + gy, ground ? hold.gs : 0);
    if (ground) settle(hold, ground, s);
  }

  /**
   * Keeps a foot in the air (`foot`, hip frame, its shoe facing `yaw`, on side `side`) clear of the other foot as last
   * drawn: their soles (as rectangles on the ground) a centimetre apart, the one in the air moved out to its own side.
   * A planted foot stays where it is as the hips turn over it, and a step's straight way back to its place crossed it:
   * turning on the spot the soles overlapped by up to 15 cm.
   */
  private passBy(foot: FootTarget, yaw: number, other: Foothold, side: number, hipYaw: number, s: number): void {
    const wx = other.ax - HF.x;
    const wz = other.az - HF.z;
    const ox = HF.c * wx - HF.s * wz;
    const oz = HF.s * wx + HF.c * wz;
    if ((foot.x - ox) ** 2 + (foot.z - oz) ** 2 > 0.4 * 0.4 * s * s) return;
    sole(ox, oz, other.ayaw - hipYaw, s, SOLE_B);
    for (let k = 0; k < 6; k++) {
      sole(foot.x, foot.z, yaw - hipYaw, s, SOLE_A);
      const deep = overlap(SOLE_A, SOLE_B);
      if (deep <= 0) return;
      foot.x += side * (deep + 0.01);
    }
  }

  /** The arc a foot is lifted on stepping `way` (m): a quarter of the way, 2 to STEP_LIFT cm. */
  private stepArc(way: number, s: number): number {
    return clamp(0.25 * way, 0.02 * s, STEP_LIFT * s);
  }

  /** Knocked down, dead, or getting back up: on the back, limbs posed by angle. */
  private lying(c: Character, lie: number): void {
    const s = c.appearance.height;
    const bw = c.appearance.build;
    const dead = c.state === 'dead';
    const knocked = c.state === 'knocked';
    const ph = c.animPhase;
    // The hips tip over backwards onto the back as `lie` goes 0 -> 1.
    S.rot.makeRotationY(c.heading);
    const P = S.pelvis.set(0, SKELETON.hipY * s * (1 - lie) + 0.16 * lie, -0.5 * lie).applyMatrix4(S.rot).add(c.pos);
    S.body.copy(S.rot).multiply(S.rot2.makeRotationX((-Math.PI / 2) * lie));
    this.torso(c, P, dead ? 0.3 * (seeded(c.id, 1) - 0.5) : -0.25);
    this.shoulders(c, P);
    const hx = hipSpread(bw);
    for (const side of [1, -1]) {
      const sh = side > 0 ? S.shL : S.shR;
      const hip = (side > 0 ? S.hipL : S.hipR).copy(P).addScaledVector(S.left, side * hx);
      if (dead) {
        // Relaxed: arms a little out from the body, elbows slightly bent, legs together with a knee bend.
        const out = 0.25 + 0.5 * seeded(c.id, side > 0 ? 2 : 3);
        this.armFK(sh, side, 0.18, out, 0, -0.15 - 0.35 * seeded(c.id, side > 0 ? 4 : 5), c);
        const k = 0.25 + 0.45 * seeded(c.id, side > 0 ? 6 : 7);
        this.legFK(hip, side, -k * 0.55, 0.03 + 0.06 * seeded(c.id, side > 0 ? 8 : 9), k, -0.35, c);
      } else if (knocked) {
        // Bracing against the ground and kicking.
        this.armFK(sh, side, 0.35, 0.95 + 0.15 * Math.sin(ph * 2 + side), 0, 1.4, c);
        const kick = Math.sin(ph * 2 + side * 1.3) * 0.25;
        this.legFK(hip, side, -0.75 + kick, 0.08, 1.15 - kick, -0.1, c);
      } else {
        // Getting up: legs drawn in and arms pushing off, straightening as the body comes upright.
        this.armFK(sh, side, -0.6 * lie, lerp(0.09, 0.35, lie), lerp(0.18, 0.6, lie), 0, c);
        this.legFK(hip, side, -1.3 * lie, lerp(0.02, 0.12, lie), 1.9 * lie, 0, c);
      }
    }
  }

  /** The ground people's feet stand on: a kerb's step, a slope (StaticWorld.groundHeight). */
  bindGround(ground: Ground, push: Solid['push'] = () => undefined): void {
    this.ground = ground;
    this.avatars.solid = { height: ground, push };
    const at = new THREE.Vector3();
    this.boarding.blocked = (x, y, z) => {
      push(at.set(x, y, z), 0.03);
      return Math.abs(at.x - x) + Math.abs(at.z - z) > 1e-6;
    };
  }

  /** Someone hit (the simulation's damage event), pushed the way (x, z) points: his body gives way to it. */
  noteHit(c: Character, x: number, z: number, loss: number, zone: string, kind: string): void {
    const l = Math.hypot(x, z);
    // (A fist's 9 to 13 rocks him, a bat's 40 and more throws him about.)
    if (l > 1e-3) this.avatars.struck(c, x / l, z / l, kind === 'melee' ? clamp(0.5 + loss / 70, 0.5, 1) : clamp(loss / 60, 0.3, 1), zone, kind);
    // His hands come up, and stay up while he is being hit.
    const anim = this.lie.get(c.id);
    if (anim && kind === 'melee' && c.isPlayer) anim.guard = this.time + BOXED_FOR;
  }

  /** Shares the sea's wave uniforms, so swimmers ride the waves the sea draws. */
  bindSea(u: SeaWaveUniforms): void {
    this.sea = u;
  }

  swimContacts(id: number): SwimContacts | undefined {
    const water = this.lie.get(id)?.water;
    return water?.frame === this.frame ? water : undefined;
  }

  // On the scanned rig these are IK targets. Its shoulders drop with a full
  // reach and the palms extend beyond the wrists. Give the targets the extra
  // reach so the elbows tuck in and the fingertips skim the thighs.
  private lowerArmTargets(c: Character, weight: number): void {
    if (!this.avatars.posing) return;
    const drop = -0.09 * c.appearance.height * weight;
    S.shL.addScaledVector(S.up, drop);
    S.shR.addScaledVector(S.up, drop);
  }

  // Leave the high ledge with one knee up, open the arms at the crest,
  // then sweep them down and bring the feet together before impact.
  private dive(c: Character, time: number): void {
    const rise = smoothstep(-9, 6, c.vel.y);
    const open = smoothstep(DIVE_END.close, 0.72, time);
    // Balance first on the leading side, then counter the turn. Leave a
    // split between the knees until the arms sweep back to the thighs.
    const balance = open * (1 - rise) * Math.sin(0.12 * c.vel.y + 0.29);
    const h = c.appearance.height;
    const P = S.pelvis.set(c.pos.x, c.pos.y + (SKELETON.hipY - 0.09 * rise) * h, c.pos.z);
    S.body.makeRotationY(c.heading + 0.21 * balance)
      .multiply(S.rot.makeRotationX(DIVE_END.pitch + open * (0.27 + 0.11 * rise)))
      .multiply(S.rot2.makeRotationZ(0.13 * balance));
    this.torso(c, P, DIVE_END.head + 0.17 * open);
    this.shoulders(c, P);
    this.lowerArmTargets(c, 1 - open);
    const spread = hipSpread(c.appearance.build);
    for (const side of [1, -1]) {
      const sh = side > 0 ? S.shL : S.shR;
      const hip = (side > 0 ? S.hipL : S.hipR).copy(P).addScaledVector(S.left, side * spread);
      const shift = balance * side;
      this.armFK(sh, side, DIVE_END.arm + open * (0.54 - side * 0.61 * rise) - 0.32 * shift,
        DIVE_END.out + open * (1.1 - 0.33 * rise) + 0.24 * shift,
        DIVE_END.elbow + 0.53 * rise + 0.2 * (open - shift), DIVE_END.bend - 0.17 * shift, c);
      const knee = DIVE_END.knee + open * (0.37 + 0.93 * rise) + 0.26 * shift;
      this.legFK(hip, side, DIVE_END.thigh + open * (-0.29 + (side * 0.55 - 0.39) * rise) - 0.2 * shift,
        DIVE_END.spread + 0.13 * open, knee, DIVE_END.ankle + 0.29 * rise, c);
    }
  }

  /**
   * Swimming face down: crawl strokes and a flutter kick, or treading water when still, riding the drawn sea's swell
   * (the sim's swimmer floats at the flat sea's level). A swimmer with a gun up treads water holding it out of the water
   * in his right hand, as sim/pose.ts places it (shots leave from its barrel, lifted with him by the renderer).
   */
  private swim(c: Character, anim: Anim, dt: number): void {
    const bw = c.appearance.build;
    const weapon = c.inventory.current;
    const shooting = isGun(weapon) && (c.aiming || c.shotTimer > 0);
    // The simulation sets the swimmer directly at float height. Let the hips
    // carry on down against drag, then unfold the limbs on the way back up.
    let tuck = 0;
    if (anim.plunge) {
      anim.plunge.t += dt;
      if (!shooting) tuck = 1 - smoothstep(0.015, 0.34, anim.plunge.t);
      if (!tuck) anim.plunge = undefined;
    }
    // Count hand entries like swimRipples. The walking phase wraps at each stride on network clients.
    const speed = shooting ? 0 : c.speed;
    const step = dt / (2 * strokePeriod(speed));
    const cycle = anim.stroke = (anim.stroke + step) % 1;
    const ph = cycle * 2 * Math.PI;
    const crawl = anim.crawl = shooting ? 0 : damp(anim.crawl, (1 - tuck) * smoothstep(0.3, 1.15, speed), 8, dt);
    const water = anim.water ??= new SwimContacts();
    water.sample(this.frame, cycle, shooting ? 0 : step, crawl);
    // The recovering shoulder rises while the reaching one sinks. Look down the course between breaths, then
    // turn the head with the right shoulder, lifting the cheek just clear of the surface.
    const roll = shooting ? 0 : lerp(0.08 * Math.sin(2 * ph), -0.47 * Math.sin(ph), crawl);
    const breath = smoothstep(0.02, 0.95, Math.sin(ph + 0.24)) * crawl;
    const pitch = shooting ? SWIM_TREAD_LEAN : lerp(SWIM_TREAD_LEAN + 0.04 * Math.cos(ph * 2), 1.34, crawl) - 0.06 * breath;
    const lift = seaHeightAt(this.sea, c.pos.x, c.pos.z);
    // Drop the chest into the water. Keep the simulation's exact shoulder height while holding a gun.
    const depth = lerp(0.47, 0.135, crawl) * c.appearance.height;
    const y = shooting ? SWIM_HIP : SWIM_FLOAT - depth + 0.025 * Math.sin(2 * ph - 0.35);
    const P = S.pelvis.set(c.pos.x, c.pos.y + y + lift, c.pos.z);
    if (anim.plunge && this.ground) {
      const limit = clamp(WATER_Y - this.ground(c.pos.x, c.pos.z) - SKELETON.hipY * c.appearance.height, 0.12, 1.08);
      const fall = anim.plunge.speed * anim.plunge.t;
      const sink = fall < 0 ? fall : limit * (1 - Math.exp(-fall / limit));
      P.y = lerp(P.y, WATER_Y - sink, tuck);
    }
    const head = lerp(-0.31, -0.57, crawl) - 0.13 * breath;
    S.body.makeRotationY(c.heading).multiply(S.rot.makeRotationX(lerp(pitch, DIVE_END.pitch, tuck))).multiply(S.rot2.makeRotationY(roll * (1 - tuck)));
    this.torso(c, P, lerp(head, DIVE_END.head, tuck), (-roll - 1.18 * breath) * (1 - tuck));
    this.shoulders(c, P);
    if (tuck) this.lowerArmTargets(c, tuck);
    if (shooting) {
      const w = weaponPoseInto(c, this.wp);
      const gun = w.weapon;
      const st = this.guns.get(c.id);
      if (st) st.hasHeld = false;
      const m = this.kicked(this.gunBasis(w, S.weapon), gun, c, this.kickOf(c), st?.n ?? 0);
      m.elements[13]! += lift;
      this.putGun(gun, m, null, null, st);
      const g = WEAPON_POINTS[gun].grip;
      S.pole.copy(S.up).negate().addScaledVector(S.left, -0.6);
      this.armTo(S.shR, S.targetR.set(g.x, g.y, g.z).applyMatrix4(m), S.pole, S.left, c);
      this.avatars.hold(1, m, gunGrips(gun).right, S.pole);
    }
    const hx = hipSpread(bw);
    for (const side of [1, -1]) {
      const sh = side > 0 ? S.shL : S.shR;
      const hip = (side > 0 ? S.hipL : S.hipR).copy(P).addScaledVector(S.left, side * hx);
      if (!shooting || side > 0) {
        strokeArm(cycle, crawl, side, S.d1, S.d2);
        const h = c.appearance.height;
        S.d1.transformDirection(S.body);
        S.d2.transformDirection(S.body);
        if (tuck) {
          S.d1.lerp(this.limbDir(DIVE_END.arm, DIVE_END.out, side, S.pole), tuck).normalize();
          S.d2.lerp(this.limbDir(DIVE_END.arm - DIVE_END.elbow, DIVE_END.out + DIVE_END.bend, side, S.pole), tuck).normalize();
        }
        S.elbow.copy(sh).addScaledVector(S.d1, SKELETON.upperArm * h);
        S.hand.copy(S.elbow).addScaledVector(S.d2, (SKELETON.forearm + SKELETON.hand) * h);
        if (water.handSide === side || water.scullSide === side) water.hand.copy(S.hand);
        this.arm(sh, S.elbow, S.hand, S.left, c);
      }
      const k = this.swimKick(side, ph, crawl);
      this.legFK(hip, side, lerp(k.thigh, DIVE_END.thigh, tuck), lerp(k.spread, DIVE_END.spread, tuck),
        lerp(k.knee, DIVE_END.knee, tuck), lerp(k.ankle, DIVE_END.ankle, tuck), c);
      if (water.kickSide === side) water.heel.copy(S.ankle);
    }
  }

  /** The same kick through the last strokes to the rail. The knee bends on the up-kick, toes trailing the heel. */
  private swimKick(side: number, ph: number, crawl: number) {
    const t = ph * 2 + side * Math.PI / 2;
    const k = S.kick;
    k.thigh = lerp(-0.78 + 0.25 * Math.sin(t), -0.09 + 0.19 * side * Math.sin(ph * 3), crawl);
    k.knee = lerp(1.05 + 0.34 * Math.sin(t - 0.9), 0.2 + 0.14 * side * Math.sin(ph * 3 + 1.1), crawl);
    k.spread = lerp(0.34 + 0.17 * Math.cos(t), 0.04, crawl);
    k.ankle = lerp(-0.45, -1.05, crawl);
    return k;
  }

  /** Height a vehicle kind's view is rotated about: half the model's height, measured as VehicleView does. */
  private pivotY(kind: VehicleKind): number {
    let p = this.pivots.get(kind);
    if (p === undefined) {
      p = new THREE.Box3().setFromObject(new VehicleView(kind).group).max.y / 2;
      this.pivots.set(kind, p);
    }
    return p;
  }

  /**
   * `v`'s body frame as drawn (VehicleView: heading, pitch, roll, the body's lean, a wreck's sag), into S.frame; for a
   * vehicle no view draws, the same frame without the lean, from the simulation (YXZ about the body centre).
   */
  private vehicleFrame(v: Vehicle): THREE.Matrix4 {
    const drawn = drawnFrame(v);
    if (drawn) return S.frame.copy(drawn);
    const pivot = this.pivotY(v.kind);
    S.e.set(-v.pitch, v.heading, v.roll, 'YXZ');
    S.frame.makeRotationFromEuler(S.e);
    const c = S.d1.set(0, pivot, 0).applyMatrix4(S.frame);
    return S.frame.setPosition(v.pos.x - c.x, v.pos.y + pivot - c.y, v.pos.z - c.z);
  }

  /**
   * A driver or passenger in his seat (see cabinLayout and riderSeat: shoulders over the waistline, head under the roof
   * and in front of the low seat back), carried by the car body as drawn; the driver's hands on the wheel the car draws.
   */
  private seated(c: Character, v: Vehicle): void {
    const was = this.ducks.get(c) ?? 0;
    const low = moveTowards(was, c.act === 'duck' ? 1 : 0, this.frameDt / (c.act === 'duck' ? DUCK_DOWN : DUCK_UP));
    if (low > 0) this.ducks.set(c, low);
    else if (was > 0) this.ducks.delete(c);
    if (v.spec.class !== 'car') {
      this.riding(c, v);
      return;
    }
    const onLoop = v.cedarLoop && v.passengers[0] === c;
    if ((onLoop || inStreetcar(v)) && c !== v.driver) {
      const at = onLoop ? CEDAR_SEAT : seatOf(v.kind, c.seat);
      if (at && this.avatars.posing) this.poseAvatar(c, { v, x: at.x, z: at.z, vx: 0, vz: 0, y: onLoop ? CEDAR_SEAT.floor : STREETCAR_FLOOR, yaw: at.way > 0 ? 0 : Math.PI, sits: true });
      return;
    }
    if (v.kind === 'bus' && c.seat === 1) {
      if (this.avatars.posing) this.poseAvatar(c, busAisle(v));
      return;
    }
    const layout = cabinLayout(v.kind);
    const weapon = c.inventory.current;
    const shooting = isGun(weapon) && c.shotTimer > 0;
    const side = seatSide(c.seat);
    if (!layout) {
      // Nobody shows through the dark windows of a van, a riot van or a bus: only a gun held out of one, and the arm
      // holding it.
      if (shooting) this.windowGun(c, v, weapon as Gun, null, side);
      return;
    }
    const a = c.appearance;
    const s = a.height;
    const bw = a.build;
    const seat = riderSeat(layout, c.seat >= 2, s, a.hat !== 0, this.seat, this.seatBody(c));
    const frame = this.vehicleFrame(v);
    const vrot = S.vrot.extractRotation(frame);
    // (From the one seat in the middle of a cab he gets half up and leans over to the high window to shoot.)
    const up = layout.seatX === 0 ? smoothstep(0, 1, this.guns.get(c.id)?.up ?? 0) : 0;
    const P = S.pelvis.set(side * (layout.seatX + 0.3 * up), seat.y + 0.3 * up, seat.z + 0.3 * up).applyMatrix4(frame);
    S.vleft.set(1, 0, 0).transformDirection(vrot);
    S.vup.set(0, 1, 0).transformDirection(vrot);
    S.vfwd.set(0, 0, 1).transformDirection(vrot);
    // Leaning back against the seat, head tipped forward to look ahead.
    // (Ducking he goes down beside the wheel, over towards the seat next to him, his chin on his chest.)
    const duck = smoothstep(0, 1, low) * (1 - up);
    // (Thrown forward into his belt as it brakes or hits, and outward in a turn.)
    const drawn = drawnView(v);
    const thrown = (1 - up) * (1 - duck);
    S.body.copy(vrot).multiply(S.rot2.makeRotationZ(side * (0.8 * duck * (layout.seatX === 0 ? 0 : 1) - 0.35 * up) + (drawn?.throwZ ?? 0) * thrown)).multiply(S.rot2.makeRotationX(lerp(-seat.recline * (1 - up), 0.85, duck) + (drawn?.throwX ?? 0) * thrown));
    this.torso(c, P, lerp(seat.recline * 0.8 * (1 - up), 0.45, duck));
    this.shoulders(c, P);
    // Thighs along the seat, under the waistline; shins and shoes are down in the footwell, out of sight.
    const hx = hipSpread(bw);
    for (const sd of [1, -1]) {
      const hip = (sd > 0 ? S.hipL : S.hipR).copy(P).addScaledVector(S.vleft, sd * hx);
      S.knee.copy(hip).addScaledVector(S.vfwd, SKELETON.thigh * s).addScaledVector(S.vup, 0.04 * s).addScaledVector(S.vleft, sd * 0.03);
      if (this.avatars.posing) {
        // A scanned body's legs go on into the footwell, the knees up as they are in a low seat.
        S.knee.copy(hip).addScaledVector(S.vfwd, SKELETON.thigh * 0.82 * s).addScaledVector(S.vup, SKELETON.thigh * 0.57 * s).addScaledVector(S.vleft, sd * 0.05);
        const drop = clamp(seat.y + 0.3 * up + SKELETON.thigh * 0.57 * s - layout.footwell, 0, SKELETON.shin * 0.9 * s);
        S.ankle.copy(S.knee).addScaledVector(S.vfwd, Math.sqrt((SKELETON.shin * s) ** 2 - drop * drop)).addScaledVector(S.vup, -drop);
        if (up > 0) {
          // Half up, on his feet under him.
          S.ankle.lerp(S.d1.set(sd * (hx + 0.04) + side * 0.12, layout.footwell, seat.z + 0.32).applyMatrix4(frame), up);
          solveTwoBone(hip.x, hip.y, hip.z, S.ankle.x, S.ankle.y, S.ankle.z, SKELETON.thigh * s, SKELETON.shin * s, S.vfwd.x, S.vfwd.y, S.vfwd.z, ik);
          S.knee.set(ik.mx, ik.my, ik.mz);
          S.ankle.set(ik.ex, ik.ey, ik.ez);
        }
        this.leg(hip, S.knee, S.ankle, S.vleft, c);
        this.put(this.parts.shoe, S.inst.copy(vrot).multiply(S.rot.makeRotationX(-0.5 * (1 - up))).setPosition(S.ankle), 0xffffff);
      } else this.leg(hip, S.knee, null, S.vleft, c);
    }
    const pole = S.pole;
    let busy = 0;
    if (shooting) {
      // Drive-by: the gun held out of the shooter's own window.
      busy = side;
      this.windowGun(c, v, weapon as Gun, side > 0 ? S.shL : S.shR, side);
    }
    for (const sd of [1, -1]) {
      if (sd === busy) continue;
      const target = sd > 0 ? S.targetL : S.targetR;
      this.seatHand(c, v, layout, sd, frame, vrot, P, target, pole);
      if (duck > 0.15) {
        // Off the wheel and clasped over the back of his head.
        const hand = sd > 0 ? 0 : 1;
        target.lerp(S.d1.copy(S.neck).addScaledVector(S.up, 0.17 * s).addScaledVector(S.fwd, -0.075 * s).addScaledVector(S.left, sd * 0.06 * s), smoothstep(0.15, 0.8, duck));
        pole.copy(S.fwd).multiplyScalar(0.7).addScaledVector(S.left, sd);
        const along = S.holdEnd.copy(S.left).multiplyScalar(-sd * 0.8).addScaledVector(S.up, 0.45);
        const thumb = S.hold.crossVectors(S.fwd, along).multiplyScalar(sd);
        gripAt(hand, S.hold2.set(0, 0, 0), along, thumb, HAND.open, S.gripR, GRASP.along, 0.015);
        this.avatars.hold(hand, S.inst.makeTranslation(target.x, target.y, target.z), S.gripR, pole);
      } else this.avatars.hold(sd > 0 ? 0 : 1, S.inst, (c.seat === 0 ? WHEEL_GRIP : LAP_GRIP)[sd > 0 ? 0 : 1], pole);
      this.armTo(sd > 0 ? S.shL : S.shR, target, pole, S.left, c);
    }
  }

  private seatBody(c: Character): SeatBody {
    return !this.avatars.posing ? 'figure' : woman(c, c === this.player) ? 'woman' : 'man';
  }

  /** Where hand `sd` (+1 the left) of someone sitting at `P` rests: on the wheel, or in his lap. What it holds goes into S.inst. */
  private seatHand(c: Character, v: Vehicle, layout: CabinLayout, sd: number, frame: THREE.Matrix4, vrot: THREE.Matrix4, P: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3): void {
    if (c.seat === 0) {
      // Hands on the rim at a quarter to three, turned with the steering (clockwise for a right turn): the rim's
      // across axis is the car's x, its up axis is tilted forward by the wheel's tilt.
      const w = layout.wheel;
      const turn = clamp(v.steer, -1, 1) * WHEEL_LOCK;
      const across = sd * w.radius * Math.cos(turn);
      const up = sd * w.radius * Math.sin(turn);
      target.set(w.x + across, w.y + up * Math.cos(w.tilt), w.z + up * Math.sin(w.tilt)).applyMatrix4(frame);
      pole.copy(S.vup).negate().addScaledVector(S.vleft, sd * 0.6);
      // (The rim's own frame there: out from the hub, up along it, down the column.)
      S.inst.makeRotationX(w.tilt).multiply(S.rot.makeRotationZ(turn)).premultiply(vrot).setPosition(target);
      return;
    }
    // Hands resting in the lap.
    const s = c.appearance.height;
    target.set(sd * 0.11, 0.1 * s, 0.26 * s).applyMatrix4(vrot).add(P);
    pole.copy(S.vfwd).multiplyScalar(-0.4).addScaledVector(S.vleft, sd * 0.4).sub(S.vup);
    S.inst.copy(vrot).setPosition(target);
  }

  /**
   * Someone getting into a car or out of it (people/boarding.ts): on his feet up to the door, then his hips on a curve
   * from where he stands past the door's edge to the seat, his head ducked under the roof, a foot at a time over the sill,
   * and the hand by the door on it all the while.
   */
  private passing(c: Character, p: Passage): void {
    if (p.walking) {
      this.poseAvatar(c, p);
      return;
    }
    if (p.v.spec.class === 'bike') {
      const mount = riderMount(p.v);
      if (mount?.bike) this.onBike(c, p.v, mount, mount.bike, p);
      return;
    }
    const high = climbed(p.v) ? cabinLayout(p.v.kind) : null;
    if (high) {
      this.climbing(c, p, high);
      return;
    }
    const { v, side, place } = p;
    const s = c.appearance.height;
    const layout = cabinLayout(v.kind);
    const frame = this.vehicleFrame(v);
    const vrot = S.vrot.extractRotation(frame);
    S.vleft.set(1, 0, 0).transformDirection(vrot);
    S.vup.set(0, 1, 0).transformDirection(vrot);
    S.vfwd.set(0, 0, 1).transformDirection(vrot);
    const seat = this.seat;
    if (layout) riderSeat(layout, p.seat >= 2, s, c.appearance.hat !== 0, seat, this.seatBody(c));
    else Object.assign(seat, { y: place.beltY - 0.42, z: place.rearZ + 0.2, recline: 0.2 });
    const e = p.hips;
    const ground = c.state === 'inVehicle' ? 0 : c.pos.y - v.pos.y;
    const stand = Boarding.stand(p);
    // (Getting out he ends where the simulation has him, behind the door's edge while that swings shut.)
    const [ax, az] = p.dir > 0 ? stand : [p.x, Math.abs(p.x) < place.outX + 1.1 && p.t < 1.1 ? Math.min(p.z, place.rearZ + 0.12) : p.z];
    const out = place.outX;
    const [mx, mz] = [side * (out + 0.16), Math.max(place.rearZ + 0.3, seat.z + 0.1)];
    const [bx, bz] = [seatX(p), seat.z];
    const [k0, k1, k2] = [(1 - e) * (1 - e), 2 * e * (1 - e), e * e];
    const tall = ground + SKELETON.hipY * s * 0.985;
    const P = S.pelvis.set(ax * k0 + mx * k1 + bx * k2, lerp(tall, seat.y, smoothstep(0.2, 0.95, e)) , az * k0 + mz * k1 + bz * k2).applyMatrix4(frame);
    const from = p.dir > 0 ? -side * (Math.PI / 2 - 0.25) : clamp(p.yaw, -1.5, 1.5);
    const yaw = lerp(from, 0, smoothstep(0, 0.5, e)) + side * 0.5 * Math.sin(Math.PI * smoothstep(0.2, 1, e));
    const bow = Math.sin(Math.PI * smoothstep(0.1, 0.98, e));
    // (He bends to the handle, and leans out of the seat for the pull.)
    const bump = (a: number, b: number, c1: number, d: number): number => p.dir > 0 ? smoothstep(a, b, p.t) * (1 - smoothstep(c1, d, p.t)) : 0;
    const pitch = lerp(0.06, -seat.recline, smoothstep(0.65, 1, e)) + 0.5 * bow + 0.24 * bump(0, 0.13, 0.26, 0.42);
    S.body.copy(vrot).multiply(S.rot2.makeRotationFromEuler(S.e.set(pitch, yaw, -side * (0.24 * bow + 0.26 * bump(0.94, 1.08, 1.18, 1.36)), 'YXZ')));
    this.torso(c, P, -pitch * 0.55, -yaw * 0.3 * e);
    this.shoulders(c, P);

    // His feet: on the ground, the outer one up by the sill as he turns, then over it one after the other.
    const hx = hipSpread(c.appearance.build);
    const step = smoothstep(0, 0.3, e);
    for (const sd of [1, -1]) {
      const outer = sd === side;
      const w = outer ? p.outer : p.inner;
      const hip = (sd > 0 ? S.hipL : S.hipR).copy(P).addScaledVector(S.left, sd * hx);
      const [fs, fc] = [Math.sin(from), Math.cos(from)];
      const gx = lerp(ax + sd * hx * fc * 1.15, side * (out + (outer ? 0.24 : 0.12)), step);
      const gz = lerp(az - sd * hx * fs * 1.15, Math.min(seat.z + (outer ? 0.34 : 0.2), place.frontZ - (outer ? 0.16 : 0.24)), step);
      const gy = ground + 0.085 * s + 0.07 * Math.sin(Math.PI * clamp(e / 0.3, 0, 1));
      // Where seated() has them.
      const kneeY = seat.y + SKELETON.thigh * 0.57 * s;
      const drop = clamp(kneeY - (layout?.footwell ?? 0.38), 0, SKELETON.shin * 0.9 * s);
      const [fx, fy, fz] = [bx + sd * (hx + 0.05), kneeY - drop, seat.z + SKELETON.thigh * 0.82 * s + Math.sqrt((SKELETON.shin * s) ** 2 - drop * drop)];
      const y = lerp(gy, fy, w);
      const over = Math.max(0, place.sillY + 0.2 - (gy + fy) / 2);
      S.ankle.set(lerp(gx, fx, w), y + over * 4 * w * (1 - w), lerp(gz, fz, smoothstep(0.1, 1, w))).applyMatrix4(frame);
      const pole = S.pole.copy(S.vup).multiplyScalar(0.25 + 0.55 * w).addScaledVector(S.fwd, 0.8).addScaledVector(S.vleft, sd * 0.12);
      solveTwoBone(hip.x, hip.y, hip.z, S.ankle.x, S.ankle.y, S.ankle.z, SKELETON.thigh * s, SKELETON.shin * s, pole.x, pole.y, pole.z, ik);
      S.knee.set(ik.mx, ik.my, ik.mz);
      S.ankle.set(ik.ex, ik.ey, ik.ez);
      this.leg(hip, S.knee, S.ankle, S.left, c);
      const turn = lerp(from, yaw, step) * (1 - w);
      this.put(this.parts.shoe, S.inst.copy(vrot).multiply(S.rot.makeRotationFromEuler(S.e.set(-0.5 * w, turn, 0, 'YXZ'))).setPosition(S.ankle), 0xffffff);
    }

    // The door's points a hand is on, swung with it: the outer handle, its top and the pull inside.
    const near = doorHand(p);
    const t = p.t;
    const swing = -side * p.open;
    const onDoor = (x: number, y: number, z: number, into: THREE.Vector3): THREE.Vector3 => {
      const [dx, dz] = [side * (x - place.hingeX), z - place.hingeZ];
      const [sn, cs] = [Math.sin(swing), Math.cos(swing)];
      return into.set(side * place.hingeX + dx * cs + dz * sn, y, place.hingeZ - dx * sn + dz * cs).applyMatrix4(frame);
    };
    for (const hand of [0, 1] as const) {
      const sd = hand ? -1 : 1;
      const sh = hand ? S.shR : S.shL;
      const target = hand ? S.targetR : S.targetL;
      const pole = S.pole;
      // At his side; and where it will rest.
      const free = S.pa.copy(sh).addScaledVector(S.vup, -0.5 * s).addScaledVector(S.fwd, 0.1 * s).addScaledVector(S.left, sd * 0.05);
      const rest = S.pb.copy(free);
      if (layout) this.seatHand(c, v, layout, sd, frame, vrot, P, rest, pole);
      let held = 0;
      if (hand === near) {
        // The outer handle; its free edge, for someone on his feet; and the pull inside, for someone in the seat: each held
        // while his arm reaches it, and let go of as the door swings out of reach.
        const grasp = (x: number, y: number, z: number, into: THREE.Vector3): THREE.Vector3 => {
          onDoor(x, y, z, into);
          return into.lerp(free, smoothstep(0.92, 1.12, sh.distanceTo(into) / ARM_REACH / s));
        };
        const handle = grasp(out + 0.03, place.handleY, place.rearZ + 0.1, S.hold);
        const edge = grasp(out - 0.05, place.beltY - 0.07, place.rearZ + 0.015, S.hold2);
        const pull = grasp(out - 0.21, place.beltY - 0.13, lerp(place.hingeZ, place.rearZ, 0.56), S.holdEnd);
        if (p.dir > 0) {
          target.lerpVectors(free, handle, smoothstep(0, 0.13, t)).lerp(edge, smoothstep(0.3, 0.44, t)).lerp(pull, smoothstep(0.84, 1.02, t));
          held = smoothstep(1.16, 1.4, t);
          target.lerp(rest, held);
        } else if (p.pulled) target.copy(free).addScaledVector(S.vup, 0.35 * s).addScaledVector(S.fwd, 0.25 * s);
        else target.lerpVectors(rest, pull, smoothstep(0, 0.1, t)).lerp(edge, smoothstep(0.42, 0.62, t)).lerp(free, smoothstep(1.1, 1.26, t));
      } else if (p.dir > 0) {
        held = smoothstep(0.5, 0.9, t);
        target.lerpVectors(free, rest, held);
        if (p.pull >= 0 && p.pull < 0.6) {
          // Hold of whoever sits there, and out with him.
          const at = S.holdEnd.set(side * (out - 0.12), seat.y + 0.42 * s, seat.z + 0.05).applyMatrix4(frame);
          const off = S.hold2.set(side * (out + 0.75), seat.y + 0.5 * s, place.rearZ + 0.5).applyMatrix4(frame);
          at.lerp(off, smoothstep(0, 0.22, p.pull));
          target.lerp(at, smoothstep(0.16, 0.36, t) * (1 - smoothstep(0.3, 0.6, p.pull)));
        }
      } else {
        held = 1 - smoothstep(0.3, 0.72, t);
        target.lerpVectors(free, rest, held);
      }
      if (held > 0.97 && layout) this.avatars.hold(hand, S.inst, (p.seat === 0 ? WHEEL_GRIP : LAP_GRIP)[hand], pole);
      else {
        pole.copy(S.vup).multiplyScalar(-0.8).addScaledVector(S.left, sd * 0.5).addScaledVector(S.fwd, -0.3);
        if (hand === near && !p.pulled) {
          // Closed on it from his own side: over the bar of the handle, else round what stands up, the thumb uppermost.
          const upright = p.dir > 0 ? smoothstep(0.28, 0.42, t) : 1;
          const thumb = S.hold.set(Math.sin(swing) * (upright - 1), upright, Math.cos(swing) * (upright - 1)).transformDirection(vrot);
          const on = target.distanceTo(free) > 0.2 * s;
          gripAt(hand, S.hold2.set(0, 0, 0), S.holdEnd.subVectors(target, sh), thumb, on ? HAND.grip : HAND.relaxed, S.gripR);
          this.avatars.hold(hand, S.inst.makeTranslation(target.x, target.y, target.z), S.gripR, pole);
        }
      }
      this.armTo(sh, target, pole, S.left, c);
    }
  }

  /** Up the steps of a bus or a tractor and to the driver's seat, or down them (CLIMBS): a foot at a time, a hand on the rail. */
  private climbing(c: Character, p: Passage, layout: CabinLayout): void {
    const { v, side } = p;
    const passenger = v.kind === 'bus' && p.seat === 1;
    const aisle = passenger && busAisle(v, p);
    if (aisle) {
      this.poseAvatar(c, aisle);
      return;
    }
    // Passengers come down facing out, so the other hand takes the pole on the way down.
    const alighting = passenger && p.dir < 0;
    const lead = alighting ? -side : side;
    const s = c.appearance.height;
    const way = alighting ? BUS_ALIGHT : CLIMBS[v.kind === 'bus' ? 'bus' : 'tractor'];
    const frame = this.vehicleFrame(v);
    const vrot = S.vrot.extractRotation(frame);
    S.vleft.set(1, 0, 0).transformDirection(vrot);
    S.vup.set(0, 1, 0).transformDirection(vrot);
    S.vfwd.set(0, 0, 1).transformDirection(vrot);
    const seat = this.seat;
    riderSeat(layout, false, s, c.appearance.hat !== 0, seat, this.seatBody(c));
    const sx = side * seatX(p);
    const u = p.hips;
    // The sim has already moved a boarding passenger into the bus. At a
    // Cedar stop the trailing foot is still on the raised pavement.
    const kerb = passenger && v.cedarLoop && v.atStop >= 0 ? CURB_H : 0;
    const ground = c.state === 'inVehicle' ? kerb : c.pos.y - v.pos.y;
    const tall = SKELETON.hipY * s * 0.985;
    // (Getting out he ends where the simulation has him.)
    const [x0, z0] = p.dir > 0 ? [way.hips[0]![1], way.hips[0]![3]] : [p.x * side, p.z];
    // The hips along their points, on a curve through them.
    const n = way.hips.length;
    const at = (i: number, a: number): number => {
      if (i >= n) return [1, sx, seat.y, seat.z][a]!;
      if (i <= 0) return [0, x0, ground + tall, z0][a]!;
      return a === 2 ? Math.max(kerb, way.hips[i]![2]) + tall : way.hips[i]![a]!;
    };
    let i = 0;
    while (i < n - 1 && u > at(i + 1, 0)) i++;
    const f = clamp((u - at(i, 0)) / (at(i + 1, 0) - at(i, 0)), 0, 1);
    const curve = (a: number): number => {
      const [p0, p1, p2, p3] = [at(Math.max(0, i - 1), a), at(i, a), at(i + 1, a), at(Math.min(n, i + 2), a)];
      return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
    };
    const P = S.pelvis.set(side * curve(1), curve(2), curve(3)).applyMatrix4(frame);
    const facing = -lead * (Math.PI / 2);
    // Drivers back down the steps and turn as they stand.
    const yaw = facing * (1 - smoothstep(0.68, 0.96, u)) + (p.dir < 0 ? wrapAngle(p.yaw - facing) * (1 - smoothstep(0, 0.12, u)) : 0);
    const lean = Math.sin(Math.PI * smoothstep(0.04, 0.86, u));
    const pitch = lerp(0.05, -seat.recline, smoothstep(0.8, 1, u)) + (v.kind === 'bus' ? 0.2 : 0.3) * lean;
    S.body.copy(vrot).multiply(S.rot2.makeRotationFromEuler(S.e.set(pitch, yaw, 0, 'YXZ')));
    this.torso(c, P, -pitch * 0.6);
    this.shoulders(c, P);

    const hx = hipSpread(c.appearance.build);
    const kneeY = seat.y + SKELETON.thigh * 0.57 * s;
    const drop = clamp(kneeY - layout.footwell, 0, SKELETON.shin * 0.9 * s);
    for (const sd of [1, -1]) {
      const keys = sd === lead ? way.ahead : way.behind;
      const hip = (sd > 0 ? S.hipL : S.hipR).copy(P).addScaledVector(S.left, sd * hx);
      // Set down at each of its places in turn, over a fifth of the way up.
      const end = keys.length;
      const down = (j: number): readonly [number, number, number, number] => {
        if (j >= end) return [sd === side ? 1 : 0.97, sx + side * sd * (hx + 0.05), kneeY - drop, seat.z + SKELETON.thigh * 0.82 * s + Math.sqrt((SKELETON.shin * s) ** 2 - drop * drop)];
        const k = keys[j]!;
        if (j === 0) return [0, x0, ground + 0.085 * s, z0 + (k[3] - way.hips[0]![3])];
        return [k[0], k[1], k[2] + 0.085 * s, k[3]];
      };
      let j = 0;
      while (j < end && u > down(j + 1)[0]) j++;
      const a = down(Math.min(j, end));
      const b = down(Math.min(j + 1, end));
      const w = smoothstep(b[0] - 0.2, b[0], u);
      const rise = b[1 + 1]! > a[1 + 1]! ? smoothstep(0, 0.65, w) : smoothstep(0.35, 1, w);
      S.ankle.set(side * lerp(a[1], b[1], w), lerp(a[2], b[2], rise) + 0.08 * Math.sin(Math.PI * w), lerp(a[3], b[3], w)).applyMatrix4(frame);
      const sat = j + 1 >= end ? w : 0;
      const pole = S.pole.copy(S.vup).multiplyScalar(0.3 + 0.5 * sat).addScaledVector(S.fwd, 0.85);
      solveTwoBone(hip.x, hip.y, hip.z, S.ankle.x, S.ankle.y, S.ankle.z, SKELETON.thigh * s, SKELETON.shin * s, pole.x, pole.y, pole.z, ik);
      S.knee.set(ik.mx, ik.my, ik.mz);
      S.ankle.set(ik.ex, ik.ey, ik.ez);
      this.leg(hip, S.knee, S.ankle, S.left, c);
      this.put(this.parts.shoe, S.inst.copy(vrot).multiply(S.rot.makeRotationFromEuler(S.e.set(-0.5 * sat, yaw * (1 - sat), 0, 'YXZ'))).setPosition(S.ankle), 0xffffff);
    }

    for (const hand of [0, 1] as const) {
      const sd = hand ? -1 : 1;
      const sh = hand ? S.shR : S.shL;
      const target = hand ? S.targetR : S.targetL;
      const pole = S.pole;
      const free = S.pa.copy(sh).addScaledVector(S.vup, -0.53 * s).addScaledVector(S.fwd, 0.1 * s).addScaledVector(S.left, sd * 0.05);
      const rest = S.pb.copy(free);
      this.seatHand(c, v, layout, sd, frame, vrot, P, rest, pole);
      const held = smoothstep(0.84, 0.99, u);
      target.lerpVectors(free, rest, held);
      let on = 0;
      if (sd === lead) {
        const [rx, rz, low, high] = way.rail;
        S.hold.set(side * rx, clamp(curve(2) + 0.36 * s, low, high), rz).applyMatrix4(frame);
        const released = passenger ? smoothstep(0.4, 0.55, u) : smoothstep(0.66, 0.82, u);
        on = smoothstep(0.02, 0.14, u) * (1 - released) * (1 - smoothstep(0.95, 1.12, sh.distanceTo(S.hold) / ARM_REACH / s));
        target.lerp(S.hold, on);
      }
      if (held > 0.97) this.avatars.hold(hand, S.inst, (p.seat === 0 ? WHEEL_GRIP : LAP_GRIP)[hand], pole);
      else {
        pole.copy(S.fwd).multiplyScalar(-0.9).addScaledVector(S.vup, -0.2 - on).addScaledVector(S.left, sd * 0.2);
        if (on > 0.02) {
          gripAt(hand, S.hold2.set(0, 0, 0), S.holdEnd.subVectors(target, sh), S.vup, on > 0.6 ? HAND.grip : HAND.relaxed, S.gripR);
          this.avatars.hold(hand, S.inst.makeTranslation(target.x, target.y, target.z), S.gripR, pole);
        }
      }
      this.armTo(sh, target, pole, S.left, c);
    }
  }

  /**
   * A rider on a bike or a boat, on the seat its view publishes (riders.ts): hips on the seat, the torso tilted as the
   * seat says, the hands on the bars, wheel or tiller and the soles on the pegs or the deck, all carried by the body as
   * drawn (a bike's lean and wheelie). A shooter holds his gun out to his side instead of the grip on that side.
   */
  private riding(c: Character, v: Vehicle | null, mount = v ? riderMount(v) : null, nod = 0, boarding?: Anim, exit?: BoatExit): void {
    if (!mount || mount.seats.length === 0) return;
    if (v && mount.bike && this.avatars.posing) return this.onBike(c, v, mount, mount.bike, null);
    const seat = mount.seats[Math.min(exit?.seat ?? (boarding ? 0 : c.seat), mount.seats.length - 1)]!;
    const a = c.appearance;
    const s = a.height;
    const frame = S.frame.copy(mount.frame.matrixWorld);
    const vrot = S.vrot.extractRotation(frame);
    S.vleft.set(1, 0, 0).transformDirection(vrot);
    S.vup.set(0, 1, 0).transformDirection(vrot);
    S.vfwd.set(0, 0, 1).transformDirection(vrot);
    let climb: BoatBoarding | null = null;
    if (boarding && v) {
      climb = this.overRail;
      const swell = seaHeightAt(this.sea, c.pos.x, c.pos.z);
      if (exit) climb.leave(c, exit, frame, seat, swell);
      else climb.sample(c, v, frame, seat, swell, boarding.crawl);
      if (climb.stroke > 0) boarding.stroke = (boarding.stroke + this.dt / (2 * strokePeriod(1.8))) % 1;
      vrot.multiply(S.rot.makeRotationY(climb.yaw));
      S.vleft.setFromMatrixColumn(vrot, 0);
      S.vfwd.setFromMatrixColumn(vrot, 2);
    }
    const rider = climb ?? seat;
    const P = S.pelvis.copy(rider.hip).applyMatrix4(frame);
    S.body.copy(vrot).multiply(S.rot2.makeRotationX(climb?.pitch ?? -seat.recline));
    // Leaning forward over the bars he lifts his head to look ahead; leaning back he tips it forward.
    this.torso(c, P, climb?.head ?? seat.recline * 0.85 + nod);
    this.shoulders(c, P);
    const hx = hipSpread(a.build);
    for (const sd of [1, -1] as const) {
      const hip = (sd > 0 ? S.hipL : S.hipR).copy(P).addScaledVector(S.vleft, sd * hx);
      const f = rider.feet[sd > 0 ? 0 : 1];
      const foot = S.ankle.set(f.x, f.y + SKELETON.ankleY * s, f.z).applyMatrix4(frame);
      S.pole.copy(S.vfwd).addScaledVector(S.vleft, sd * 0.35);
      if (boarding && climb?.stroke) {
        const k = this.swimKick(sd, boarding.stroke * 2 * Math.PI, boarding.crawl);
        const kick = S.knee.copy(hip).addScaledVector(this.limbDir(k.thigh, k.spread, sd, S.d1), SKELETON.thigh * s);
        kick.addScaledVector(this.limbDir(k.thigh + k.knee, k.spread, sd, S.d2), SKELETON.shin * s);
        foot.lerp(kick, climb.stroke);
        S.pole.lerp(S.d1, climb.stroke);
      }
      solveTwoBone(hip.x, hip.y, hip.z, foot.x, foot.y, foot.z, SKELETON.thigh * s, SKELETON.shin * s, S.pole.x, S.pole.y, S.pole.z, ik);
      S.knee.set(ik.mx, ik.my, ik.mz);
      const ankle = S.wrist.set(ik.ex, ik.ey, ik.ez);
      this.leg(hip, S.knee, ankle, S.vleft, c);
      S.inst.copy(vrot);
      if (climb) S.inst.multiply(S.rot.makeRotationY(climb.yawFeet[sd > 0 ? 0 : 1]! - climb.yaw));
      S.inst.scale(S.sc.set(1, s, s)).setPosition(ankle);
      this.put(this.parts.shoe, S.inst, 0xffffff);
    }
    const weapon = c.inventory.current;
    const side = seatSide(c.seat);
    let busy = 0;
    // Only a gun is held out (a bat or a grenade switched to just after a shot has no barrel to hold out).
    if (!climb && v && isGun(weapon) && c.shotTimer > 0) {
      busy = side;
      this.windowGun(c, v, weapon as Gun, side > 0 ? S.shL : S.shR, side);
    }
    for (const sd of [1, -1] as const) {
      if (sd === busy) continue;
      const h = rider.hands[sd > 0 ? 0 : 1];
      const target = (sd > 0 ? S.targetL : S.targetR).set(h.x, h.y, h.z).applyMatrix4(frame);
      S.pole.copy(S.vup).negate().addScaledVector(S.vleft, sd * 0.6).addScaledVector(S.vfwd, -0.3);
      if (boarding && climb?.stroke) {
        strokeArm(boarding.stroke, boarding.crawl, sd, S.d1, S.d2);
        const hand = S.hand.copy(sd > 0 ? S.shL : S.shR).addScaledVector(S.d1.transformDirection(S.body), SKELETON.upperArm * s);
        hand.addScaledVector(S.d2.transformDirection(S.body), (SKELETON.forearm + SKELETON.hand) * s);
        target.lerp(hand, climb.stroke);
        S.pole.lerp(S.d1, climb.stroke);
      }
      if (!climb || climb.wheel) this.avatars.hold(sd > 0 ? 0 : 1, S.inst.copy(vrot).setPosition(target), (v ? BAR_GRIP : LAP_GRIP)[sd > 0 ? 0 : 1], S.pole);
      this.armTo(sd > 0 ? S.shL : S.shR, target, S.pole, S.left, c);
    }
  }

  /**
   * The trunk of `c` riding a bike (people/riding.ts), into `rot` and `hip`, all in the bike's upright frame: his lean on
   * the seat, more upright than the bike where it leans on his foot. `lean` is the bike's own turn in that frame.
   */
  private bikeTrunk(c: Character, seat: number, v: Vehicle, bike: NonNullable<RiderMount['bike']>, lean: THREE.Matrix4, pose: RidePose, hip: THREE.Vector3, rot: THREE.Quaternion): void {
    ridePose(bike.model, seat, c.appearance.height, bike.still, v.speed, pose);
    hip.copy(pose.hip).applyMatrix4(lean);
    rot.identity().slerp(B.leanQ, 1 - 0.55 * bike.still);
  }

  /**
   * Someone on a motorbike, or getting on it or off (`p`): people/riding.ts says how he sits; his hands are closed on the
   * grips as the bars are turned, or at the waist of whoever he sits behind, and a foot is down where the bike stands.
   */
  private onBike(c: Character, v: Vehicle, mount: RiderMount, bike: NonNullable<RiderMount['bike']>, p: Passage | null): void {
    const { appearance } = c;
    const s = appearance.height;
    const pillion = c.seat > 0 || (p !== null && p.seat > 0);
    const place = pillion ? 1 : 0;
    // The bike's frame without its lean, on the ground under it; and what its lean is in that.
    const base = B.base.makeRotationFromEuler(S.e.set(-v.pitch, v.heading, 0, 'YXZ')).setPosition(v.pos.x, v.pos.y, v.pos.z);
    const lean = B.lean.copy(base).invert().multiply(mount.frame.matrixWorld);
    B.leanQ.setFromRotationMatrix(lean);
    const vrot = S.vrot.extractRotation(base);
    S.vleft.set(1, 0, 0).transformDirection(vrot);
    S.vup.set(0, 1, 0).transformDirection(vrot);
    S.vfwd.set(0, 0, 1).transformDirection(vrot);

    // Whoever sits ahead of him.
    const front = pillion && v.driver && v.driver !== c && v.driver.state === 'inVehicle' ? v.driver : null;
    if (front) {
      this.bikeTrunk(front, 0, v, bike, lean, B.pose, B.hip, B.rot);
      B.ahead.makeRotationFromQuaternion(B.rot.multiply(S.q.setFromEuler(S.e.set(B.pose.lean - B.pose.curl * 0.6, 0, 0)))).setPosition(B.hip).premultiply(base);
    }

    this.bikeTrunk(c, place, v, bike, lean, B.pose, B.hip, B.rot);
    const { pose, hip } = B;
    const u = p ? p.hips : 1;
    const side = p ? p.side : 1;
    const step = stepsUp(bike.model, place);
    const w = swingAt(u, step, B.swing);
    const hx = hipSpread(appearance.build);
    // On his feet beside it: where he walked up to, or where the simulation has set him down.
    const near = p ? Boarding.stand(p) : null;
    const [x1, z1] = p && p.dir < 0 ? [p.x, p.z] : (near ?? [0, 0]);
    // (Off again he comes down close by the bike, and steps away from it to there.)
    const away = 1 - smoothstep(0, 0.3, u);
    const [x0, z0] = near ? [lerp(near[0], x1, away), lerp(near[1], z1, away)] : [x1, z1];
    const ground = p && c.state !== 'inVehicle' ? c.pos.y - v.pos.y : 0;
    if (p) hip.set(lerp(x0, hip.x, w.over), lerp(ground + SKELETON.hipY * s * 0.985, hip.y, w.over) + w.lift, lerp(z0, hip.z, w.over));
    const from = !p ? 0 : p.dir > 0 ? -side * 0.5 : clamp(p.yaw, -1.4, 1.4);
    // Shooting he turns to it, and drops that shoulder to reach out beside the bike.
    const out = seatSide(c.seat);
    const gun = p ? 0 : smoothstep(0, 1, this.guns.get(c.id)?.up ?? 0);
    const aim = gun * clamp(wrapAngle(c.aimYaw - v.heading), -1.5, 1.5);
    const yaw = from * (1 - w.turned) + clamp(aim, -0.45, 0.45);
    const pitch = p ? lerp(0.05, pose.lean, w.over) + 0.34 * w.bow : pose.lean;
    const curl = pose.curl * w.over;
    S.q.identity().slerp(B.rot, w.over);
    S.body.copy(vrot).multiply(S.rot2.makeRotationFromQuaternion(S.q)).multiply(S.rot2.makeRotationFromEuler(S.e.set(pitch, yaw, p ? side * 0.16 * w.bow : -out * 0.2 * gun, 'YXZ')));
    const P = S.pelvis.copy(hip).applyMatrix4(base);
    this.avatars.bend(curl);
    // He looks where he goes, over the screen.
    this.torso(c, P, -pitch * 0.86, clamp(aim, -1.3, 1.3) - clamp(aim, -0.45, 0.45));
    this.shoulders(c, P);

    for (const k of [0, 1] as const) {
      const sd = k ? -1 : 1;
      const hipAt = (k ? S.hipR : S.hipL).copy(P).addScaledVector(S.left, sd * hx);
      const foot = B.foot.copy(pose.feet[k]).applyMatrix4(lean);
      let toes = pose.toes;
      if (!pillion && k === 0 && bike.still > 0) {
        // Down on the ground by his hip, on the ball of it where the seat is high.
        const d = smoothstep(0, 1, bike.still);
        foot.lerp(footDown(bike.model, pose, s, hx, B.down), d);
        foot.y += 0.05 * Math.sin(Math.PI * d);
        toes = lerp(toes, STILL[bike.model.style].toes, d);
      }
      let turn = 0;
      if (p) {
        const step1 = sd === side && !step ? 1 - smoothstep(0, 0.2, u) : 1;
        const stood = B.down.set(lerp(near![0], x1, step1) + sd * hx * Math.cos(from) * 1.1, ground + ANKLE * s + (p.dir < 0 ? 0.07 * Math.sin(Math.PI * step1) : 0), lerp(near![1], z1, step1) - sd * hx * Math.sin(from) * 1.1);
        if (sd === side) {
          // He stands on this one: up on the peg first where the seat is high, or to it last.
          const f = w.stance;
          const peg = B.key.copy(step ? pose.feet[k] : foot);
          if (step) peg.applyMatrix4(lean).lerp(foot, smoothstep(0.78, 1, u));
          foot.lerpVectors(stood, peg, f);
          foot.y += 0.09 * Math.sin(Math.PI * f);
          // (His heel comes up as his hips go over.)
          if (!step) foot.y += 0.05 * w.over * (1 - f);
          toes = lerp(step ? 0 : 0.4 * w.over, toes, f);
          turn = from * (1 - f);
        } else {
          swungFoot(u, side, hip.z, bike.model.seatTop[1], stood, B.key.copy(foot), foot);
          toes = lerp(toes * smoothstep(0.7, 0.94, u), 0.75, smoothstep(0.26, 0.42, u) * (1 - smoothstep(0.6, 0.86, u)));
          turn = from * (1 - smoothstep(0.26, 0.4, u));
        }
      }
      const at = S.ankle.copy(foot).applyMatrix4(base);
      S.pole.copy(S.vfwd).multiplyScalar(0.9).addScaledVector(S.vup, 0.25).addScaledVector(S.vleft, sd * (pose.knees + (sd !== side ? 0.8 * w.lift / 0.13 : 0)));
      solveTwoBone(hipAt.x, hipAt.y, hipAt.z, at.x, at.y, at.z, SKELETON.thigh * s, SKELETON.shin * s, S.pole.x, S.pole.y, S.pole.z, ik);
      S.knee.set(ik.mx, ik.my, ik.mz);
      const ankle = S.wrist.set(ik.ex, ik.ey, ik.ez);
      this.leg(hipAt, S.knee, ankle, S.left, c);
      this.put(this.parts.shoe, S.inst.copy(vrot).multiply(S.rot.makeRotationFromEuler(S.e.set(toes, turn, 0, 'YXZ'))).scale(S.sc.set(1, s, s)).setPosition(ankle), 0xffffff);
    }

    const weapon = c.inventory.current;
    let busy = 0;
    if (!p && isGun(weapon) && c.shotTimer > 0) {
      busy = out;
      this.windowGun(c, v, weapon as Gun, out > 0 ? S.shL : S.shR, out);
    }
    for (const k of [0, 1] as const) {
      const sd = k ? -1 : 1;
      if (sd === busy) continue;
      const sh = k ? S.shR : S.shL;
      const m = S.inst;
      let grip = BAR_GRIP[k];
      if (!pillion) m.multiplyMatrices(mount.frame.matrixWorld, bike.grips[k]);
      else if (front) {
        m.copy(B.ahead).multiply(S.rot.makeTranslation(waist(sd, front.appearance.height, front.appearance.build, B.key)));
        grip = WAIST_GRIP[k];
      } else {
        const h = mount.seats[1]!.hands[k];
        m.copy(vrot).setPosition(B.key.set(h.x, h.y, h.z).applyMatrix4(mount.frame.matrixWorld));
        grip = LAP_GRIP[k];
      }
      const pole = S.pole.copy(S.vup).multiplyScalar(-1).addScaledVector(S.vleft, sd * (bike.model.style === 'sport' && !pillion ? 0.75 : 0.45)).addScaledVector(S.vfwd, -0.35);
      const on = p ? (sd === side ? w.near : w.far) : 1;
      if (on < 1) {
        // From his side, or by the shoulder of whoever sits ahead, to where it holds on.
        const free = S.pa.copy(sh).addScaledVector(S.vup, -0.52 * s).addScaledVector(S.fwd, 0.12 * s).addScaledVector(S.left, sd * 0.06);
        const to = S.targetL.setFromMatrixPosition(m);
        free.lerp(to, on);
        gripAt(k, S.hold2.set(0, 0, 0), S.holdEnd.subVectors(free, sh), S.hold.copy(S.fwd).multiplyScalar(1 - on).addScaledVector(S.vleft, -sd * on).addScaledVector(S.vup, 0.4 * on), on > 0.7 && !pillion ? HAND.grip : HAND.relaxed, S.gripR);
        this.avatars.hold(k, m.makeTranslation(free.x, free.y, free.z), S.gripR, pole);
      } else this.avatars.hold(k, m, grip, pole);
    }
  }

  /**
   * Sitting on a bench, sitting down onto it or getting up (Character.sit): his feet on the ground, his hands on his
   * thighs. Killed there, he folds over his knees with his head and arms hanging.
   */
  private onBench(c: Character, anim: Anim, dt: number): void {
    const f = this.bench.frame;
    f.position.set(c.pos.x, c.pos.y, c.pos.z);
    f.rotation.set(0, c.heading, 0);
    f.updateMatrixWorld();
    const seat = sitPose(c.sit, c.appearance.height, this.bench.seats[0] as SitPose);
    anim.slump = clamp(anim.slump + (c.state === 'dead' ? 3 : -3) * dt, 0, 1);
    const k = anim.slump * anim.slump * (3 - 2 * anim.slump);
    seat.recline = lerp(seat.recline, SLUMP_LEAN, k);
    for (const h of seat.hands) {
      h.x *= 1 + 0.6 * k;
      h.y = lerp(h.y, SLUMP_HAND.y, k);
      h.z = lerp(h.z, SLUMP_HAND.z, k);
    }
    // Knocked off it he falls from about the height he sits at (the lying pose has its hips there half way down).
    anim.lie = 0.5 * c.sit;
    this.riding(c, null, this.bench, SLUMP_NOD * k);
  }

  /**
   * A seated shooter's gun out of his own window, pointing along his aim (which CombatSystem.npcFire publishes for NPCs),
   * its barrel end on the point his shots leave from (sim/pose.ts windowMuzzle: his seat's window, as
   * CombatSystem.muzzle(c, true) fires), moved with a boat's hull as it is drawn on the swell (riders.ts onDrawn): the gun
   * stays there and the hand reaches for its grip as far as the arm goes.
   * With no shoulder (nobody is drawn behind dark windows), his arm reaches out to the grip from inside the window.
   */
  private windowGun(c: Character, v: Vehicle, gun: Gun, shoulder: THREE.Vector3 | null, side: number): void {
    const w = this.wp;
    const pts = WEAPON_POINTS[gun];
    w.weapon = gun;
    aimFrame(w, c.aimYaw, clamp(c.aimPitch, -1.2, 1.2), 0);
    // On a boat the sim's window floats on a flat sea: the gun goes with the hull as drawn on the swell, in his hand.
    const m = onDrawn(v, windowMuzzle(v, c.seat, this.muzzle));
    anchor(w, pts.tip, m.x, m.y, m.z);
    const grip = weaponPoint(w, pts.grip, S.targetL);
    if (shoulder) {
      S.pole.copy(S.up).negate().addScaledVector(S.left, side * 0.5);
      this.armTo(shoulder, S.d1.set(grip.x, grip.y, grip.z), S.pole, S.left, c);
    } else {
      // A shoulder inside the body, in from the grip across the car and a little lower: the upper arm stays behind the
      // dark window, the forearm and the hand show where they reach out of it.
      const s = c.appearance.height;
      const lx = Math.cos(v.heading);
      const lz = -Math.sin(v.heading);
      S.vleft.set(lx, 0, lz);
      // The arm on the window's side: the left hand out of a left window (arm() draws the hand by its shoulder).
      const sh = side > 0 ? S.shL : S.shR;
      sh.set(grip.x - lx * side * 0.42 * s, grip.y - 0.15 * s, grip.z - lz * side * 0.42 * s);
      S.pole.set(0, -1, 0).addScaledVector(S.vleft, side * 0.3);
      this.armTo(sh, S.d1.set(grip.x, grip.y, grip.z), S.pole, S.vleft, c);
    }
    const st = this.guns.get(c.id);
    if (st) st.hasHeld = false;
    const at = this.kicked(this.gunBasis(w, S.weapon), gun, c, this.kickOf(c), st?.n ?? 0);
    this.putGun(gun, at, null, null, st);
    if (shoulder) this.avatars.hold(side > 0 ? 0 : 1, at, side > 0 ? gunGrips(gun).port : gunGrips(gun).right, S.pole);
  }
}

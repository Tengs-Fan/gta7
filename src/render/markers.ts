// Interaction markers, objective beams/arrows, pickups and helicopters.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Objective } from '../sim/activities';
import type { Helicopter, Pickup, PickupKind } from '../sim/entities';
import { LAMP_CIRCLE } from '../sim/missions/patrol';
import type { MissionCtx } from '../sim/missions/runner';
import type { WeaponId } from '../sim/specs';
import type { Marker } from '../sim/interactions';
import { pickupIconColor } from '../sim/pickups';
import { SPOT_RADIUS, SPOTLIGHT_DARK } from '../sim/wanted';
import { WATER_Y } from '../world/constants';
import { beamTexture } from './textures';
import { SEARCHLIGHT, SEARCHLIGHT_COLOR, type Floodlights } from './floodlight';
import { helicopterModel, poseHelicopter } from './helicopter';
import { pickupRingMaterial } from './pickupRing';
import { pickupModel } from './weaponModels';

import { interactionSign, interactionBeam } from './textures/interactionSign';
import { objectivePin } from './textures/misc';

const beamTex = beamTexture();
const locationLight = interactionBeam();
const carPin = objectivePin(true);
const personPin = objectivePin(false);

/** Helicopter spotlight: beam opacity at the lamp, the camera distance from the beam's axis inside which it vanishes, and the fade-in width. */
const SPOT_ALPHA = 0.1;
/** ...and how much stronger it stands in air full of rain, the only air it is seen in. */
const BEAM_AIR = 2.6;
const SPOT_CLEAR = 6;
const SPOT_FADE = 4;
/**
 * The pool of light on the ground (see buildHeli): the opacity of the whole pool, and of its middle relative to that,
 * from where it falls away to nothing at the rim (poolTexture). Bright enough to show where the crew is looking (at
 * night it makes out what is within twice the pool's radius of its centre, wanted.ts SPOT_SEE, besides what is close
 * below the helicopter), dim enough that an unlit player in it is no black silhouette.
 */
const SPOT_POOL = 0.18;
const SPOT_CORE = 0.6;
/** The patrol boat's lamp among the floodlights, and the haze over the water at night (as `air` of syncHelis) its beam always shows in. */
const PATROL_LAMP = 1e6;
/** Its light: warmer than the helicopter's, whose blue turned the shallows to the turquoise of a swimming pool. */
const BOAT_LAMP = new THREE.Color(1, 0.92, 0.8);
const LAMP_AIR = 0.6;
/** Points on the pool's rim where syncHelis samples the ground. */
const POOL_RIM: ReadonlyArray<readonly [number, number]> = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4) * SPOT_RADIUS * 0.9, Math.sin((k * Math.PI) / 4) * SPOT_RADIUS * 0.9] as const);

/**
 * How visible the spotlight beam is from a camera at `cam`, for a beam from `a` (the lamp) to `b`: 0
 * within SPOT_CLEAR m of its axis (the camera is in the light, where a glowing cone would only wash out
 * the screen), fully visible SPOT_FADE m further out.
 */
export function beamFade(cam: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  const t = l2 > 1e-9 ? THREE.MathUtils.clamp(((cam.x - a.x) * abx + (cam.y - a.y) * aby + (cam.z - a.z) * abz) / l2, 0, 1) : 0;
  const d = Math.hypot(cam.x - (a.x + abx * t), cam.y - (a.y + aby * t), cam.z - (a.z + abz * t));
  return THREE.MathUtils.clamp((d - SPOT_CLEAR) / SPOT_FADE, 0, 1);
}

/** A helicopter of plain shapes, for when the model's file is not loaded. */
function plainHelicopter(): THREE.Group {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2a44, roughness: 0.4, metalness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.4, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x112233, roughness: 0.05, metalness: 0.9 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 10).scale(1, 0.85, 1.7), dark);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8).scale(1, 0.8, 1).translate(0, 0.1, 1.5), glass);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.35, 2.4), white);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, 5.5).translate(0, 0.3, -4.2), dark);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.8).translate(0, 0.9, -6.7), dark);
  const skids = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.4).translate(0.9, -1.35, 0), dark);
  const skids2 = skids.clone();
  skids2.position.x = -1.8;
  const rotor = new THREE.Group();
  rotor.name = 'rotor';
  rotor.position.y = 1.45;
  rotor.add(new THREE.Mesh(new THREE.BoxGeometry(11, 0.06, 0.32), dark), new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 11), dark));
  const tailRotor = new THREE.Group();
  tailRotor.name = 'tailRotor';
  tailRotor.position.set(0.25, 0.9, -6.7);
  tailRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.8, 0.18), dark));
  g.add(body, nose, stripe, tail, fin, skids, skids2, rotor, tailRotor);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  g.rotation.order = 'YXZ';
  return g;
}

/** The beam: additive, front faces only, unfogged, brightest at the lamp, thinner towards the ground, and soft at its sides, where the eye looks through less of it. */
function spotlightMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xeef4ff) }, uAlpha: { value: SPOT_ALPHA }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vSide;
      varying vec3 vEye;
      void main() {
        vSide = normalMatrix * normal;
        vEye = -(modelViewMatrix * vec4(position, 1.0)).xyz;
        // The cone runs from the lamp (y = 0) to the ground (y = -1) before scaling.
        vAlong = clamp(-position.y, 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      uniform float uFade;
      varying float vAlong;
      varying vec3 vSide;
      varying vec3 vEye;
      void main() {
        // (1 - v)^1.5, kept off pow(): interpolation can push v a hair past 1, and pow() of a negative
        // number is NaN, which the bloom pass would smear over the whole frame.
        float k = clamp(1.0 - vAlong, 0.0, 1.0);
        float through = clamp(abs(dot(normalize(vSide), normalize(vEye))) * 1.15, 0.0, 1.0);
        float body = 0.75 * k * sqrt(k) + 0.25 * smoothstep(0.0, 0.06, k);
        gl_FragColor = vec4(uColor, uAlpha * body * through * through * uFade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    depthWrite: false,
    fog: false,
  });
}

const fadeCam = new THREE.Vector3();
const fadeA = new THREE.Vector3();
const fadeB = new THREE.Vector3();

/** Before each draw of a beam (per camera, so reflections get their own), fades it by that camera's distance from its axis. */
function fadeBeam(cone: THREE.Mesh, camera: THREE.Camera): void {
  fadeCam.setFromMatrixPosition(camera.matrixWorld);
  fadeA.set(0, 0, 0).applyMatrix4(cone.matrixWorld);
  fadeB.set(0, -1, 0).applyMatrix4(cone.matrixWorld);
  const m = cone.material as THREE.ShaderMaterial;
  m.uniforms.uFade!.value = beamFade(fadeCam, fadeA, fadeB) * ((cone.userData.air as number | undefined) ?? 1);
  m.uniformsNeedUpdate = true;
}

const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Alpha of the spotlight's pool: light that is fullest in the middle and falls away to nothing at the rim, as a lamp's
 * pool does, at SPOT_CORE of the texture's white in the middle. (It was a dim disc inside a bright ring, which read as
 * a ring drawn on the road.)
 */
export function poolTexture(ground = false): THREE.DataTexture {
  const S = 64;
  const data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const r = Math.hypot(((i + 0.5) / S) * 2 - 1, ((j + 0.5) / S) * 2 - 1);
      const k = (j * S + i) * 4;
      data[k] = data[k + 1] = data[k + 2] = 255;
      // On the road the rim is also the boundary of the lookout's field of view.
      const strength = ground ? (0.62 + 0.38 * (1 - r)) * (1 - smooth(0.78, 1, r)) : 1 - smooth(0.1, 1, r);
      data[k + 3] = Math.round(255 * SPOT_CORE * strength);
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/**
 * An interaction marker nearer the lens than the player fades out (unless he stands in it): there its beam (a column 2.2 m
 * across) and its sign fill the frame or are cut by its edge, as the safehouse save marker beside the New Game spawn
 * did in the game's first frame. It is measured against the camera's boom (`MarkerFrame.boom`, how far back from him the
 * settled camera stands, whatever the zoom, the Field of view setting or the water make that): drawn in full while its
 * axis is within MARKER_FADE_FAR of as deep along the view as he is, gone once it is MARKER_FADE_NEAR nearer the lens than
 * that. Against bare distance from the lens (3.2 and 4.2 m, set for a 4.3 m boom) the 3.2 m boom left a marker a step
 * from him half faded, and one beside him at his own distance from the lens drawn in full, cut by the frame's edge.
 */
export const MARKER_FADE_NEAR = 1.1;
export const MARKER_FADE_FAR = 0.1;
/** With no view given (a test, the title) the depth is the distance from the lens, against a boom of this length (m). */
export const MARKER_BOOM = 4.3;
/**
 * A fade under this is none: the New Game's save marker stood 6 mm on the drawn side of the fade's zero, drawn at 1e-4
 * of itself and cut by the frame's edge.
 */
export const MARKER_FADE_ZERO = 1e-3;
/** What syncMarkers needs of the view beyond the camera's position: its heading over the ground (a unit vector) and its boom (m). */
export interface MarkerFrame {
  dx: number;
  dz: number;
  boom: number;
}
/**
 * The marker the player stands in is drawn in full whatever the camera does, and stepping off it he takes it along for a
 * little: from 0.3 m inside its radius to MARKER_LEAVE m outside it, it fades by his distance. Walking through one with
 * the camera behind him, the camera is past the fade band before he is out of the marker; this way it fades out over a
 * metre of his walk instead of vanishing in one frame.
 */
export const MARKER_LEAVE = 1;
/**
 * Past its edge, the marker he is stepping off is not kept right in front of the lens: there it is drawn only as far as
 * the camera is from its axis, none of it within MARKER_LENS_NEAR (m), all of it from MARKER_LENS_FAR, coming in over his
 * last 0.3 m inside the marker. Aiming (a 2.4 m boom) with his back to one he just stepped off puts the camera within a
 * metre of its axis, its sign filling a corner of the frame. Walking straight out of one with the camera a 3.2 m boom
 * behind him, the camera reaches its beam (1.1 m round the axis) as he is 2.1 m out: between his last 0.3 m in it and
 * then, 0.8 m of his walk, the lens's share comes down linearly in the distance and the lesser of it and his own fade is
 * drawn. Multiplied, with smoothsteps, they took 0.066 of the beam's opacity in one frame at a sprint, where 0.05 shows
 * no pop.
 */
export const MARKER_LENS_NEAR = 1.2;
export const MARKER_LENS_FAR = 2;
/**
 * The beam's opacity, the column's and the ring's alike: a brighter ring changed it by 0.071 in a frame stepping off a
 * marker at a sprint, where 0.05 shows no pop.
 */
export const MARKER_ALPHA = 0.28;
/**
 * Aiming in a marker swings the short aiming boom round its axis, its floating sign hanging in front of the lens: while
 * the aim button is held there the sign fades out (by how far in the marker he is, the band MARKER_LEAVE uses), at
 * MARKER_AIM_RATE (1/s, a fifth of a second for the whole fade), shrinking by up to MARKER_AIM_SHRINK as it goes, and
 * comes back as fast once he lets go or steps out.
 * The beam stays: it is a faint, see-through column, and it is what shows him he is in the marker.
 */
export const MARKER_AIM_RATE = 5;
export const MARKER_AIM_SHRINK = 0.25;

/** The column of light over an interaction marker: its radius, its height and how far over the ground its foot stands (m). */
export const BEAM_RADIUS = 1.1;
export const BEAM_HEIGHT = 1.3;
const BEAM_FOOT = 0.15;
/**
 * A marker reads as a marker from across a street and is no wash over the scene at arm's length. How much of the frame
 * it takes is markerCover: its walls' area on screen (near wall and far wall both, as the see-through, additive beam
 * draws both) for its distance and the lens, wherever on screen it stands. Its column stands whole while, whole, it would
 * take at most MARKER_COVER_FULL, and as that grows to MARKER_COVER_RING it sinks into a ring on the ground
 * MARKER_RING_HEIGHT tall (the same open cylinder, so no new mesh or draw). On the 60 degree foot lens at 16:9 that is
 * whole from 9.8 m and a ring within 6.1 m; from the 3.2 m boom with him standing in it the column took 25%, and the New
 * Game's save marker beside him was a translucent quarter of the first frame. The same rule holds on the far zoom,
 * aiming, through a scope and from the chase camera. (Kept on the view's own scale, a marker toward the frame's corners
 * is drawn up to half again as large as the rule counts it, as everything there is: so the ring comes in from this far.)
 * It costs a few multiplications a marker, so it is worked out for every marker every frame: there is nothing to skip.
 */
export const MARKER_COVER_FULL = 0.025;
export const MARKER_COVER_RING = 0.065;
export const MARKER_RING_HEIGHT = 0.12;
/**
 * What is drawn fades out as its own walls, seen along the sight line's slope, take from MARKER_COVER_DIM to
 * MARKER_COVER_GONE: a ring that would still fill the frame (through a scope a few metres off) is not drawn. Standing in
 * one, his ring takes about 1.5% from the foot camera and 3% aiming over his shoulder.
 */
export const MARKER_COVER_DIM = 0.035;
export const MARKER_COVER_GONE = 0.08;
/**
 * The floating sign is at most this share of the frame's height (0.64 m tall, it is that from 11.1 m on the foot
 * lens): beside the New Game spawn it was a fifth of the frame's height.
 */
export const MARKER_DIAMOND_MAX = 0.05;
/**
 * Far off it is at least this share of the frame's height, growing to at most MARKER_DIAMOND_GROW times its size: on
 * the foot lens 0.64 m is 1.6% of the frame from 30 m, a dozen pixels of 900, which by day over a sunlit street was
 * all there was to find of a marker (its column fades at the top and is pale over the asphalt).
 */
export const MARKER_DIAMOND_MIN = 0.025;
export const MARKER_DIAMOND_GROW = 2.5;
/** The sign's height (m) at scale 1. */
const DIAMOND_SIZE = 0.64;
/** How high (m over the column's foot) the sign floats in a column, and over a ring (clear of his head standing in it). */
const DIAMOND_Y = 1.7;
const DIAMOND_Y_RING = 2.35;

/**
 * The share of `camera`'s frame (0-1) that the walls of a marker's column at (x, z), its foot at `foot`, `height` m tall,
 * take: both walls' area across the line of sight (2 R H each) over the square of the distance to its middle, times the
 * lens's scale (the projection's x and y scales over the frame's 2 by 2). It does not depend on where on screen the
 * marker stands, so it does not change as the view pans (the clipped area on screen grew and shrank the column by up to
 * 0.26 m a degree of pan); within a radius of its middle it counts as a radius away. Seen from above it counts as from
 * the side (a camera passing over one sees the far wall's inside through its open top), unless `tilted` asks for the
 * walls as seen along the sight line's slope.
 */
export function markerCover(camera: THREE.PerspectiveCamera, x: number, foot: number, z: number, height = BEAM_HEIGHT, tilted = false): number {
  const c = camera.position;
  const across = (x - c.x) ** 2 + (z - c.z) ** 2;
  const up = (foot + height / 2 - c.y) ** 2;
  const d2 = Math.max(BEAM_RADIUS * BEAM_RADIUS, across + up);
  const e = camera.projectionMatrix.elements;
  // `tilted`: the walls' height as seen along the sight line's slope (a low ring seen from over it is a thin band).
  const slope = tilted ? Math.sqrt(across / Math.max(1e-12, across + up)) : 1;
  return Math.min(1, (BEAM_RADIUS * height * slope * e[0]! * e[5]!) / d2);
}

/**
 * The scale of a sign at (x, y, z) for `camera`: 1, but no more than MARKER_DIAMOND_MAX of the frame's height near
 * the lens, and no less than MARKER_DIAMOND_MIN of it far off (up to MARKER_DIAMOND_GROW). The frame's height is taken
 * at the sign's distance from the lens, so it keeps its size as the view pans.
 */
export function diamondScale(camera: THREE.PerspectiveCamera, x: number, y: number, z: number): number {
  const c = camera.position;
  // The scale at which the sign is all of the frame's height.
  const frame = (2 * Math.hypot(x - c.x, y - c.y, z - c.z)) / (camera.projectionMatrix.elements[5]! * DIAMOND_SIZE);
  return Math.min(MARKER_DIAMOND_MAX * frame, THREE.MathUtils.clamp(MARKER_DIAMOND_MIN * frame, 1, MARKER_DIAMOND_GROW));
}

/** How far over its foot (m) a marker's beam and sign reach. */
const MARKER_TOP = 2.15;

/** The distance from a camera at `cam` to the axis of a marker at (x, z) from its foot at `foot` to MARKER_TOP over it. */
function axisDist(cam: { x: number; y: number; z: number }, x: number, z: number, foot: number): number {
  return Math.hypot(cam.x - x, Math.max(0, foot - cam.y, cam.y - foot - MARKER_TOP), cam.z - z);
}

/**
 * How much of an interaction marker at (x, z), its foot at `foot`, is drawn for a camera at `cam` looking along `view`
 * (see MARKER_FADE_NEAR): by how deep its axis lies along the view, or with no view by its distance from the lens; a
 * camera above its top or below its foot counts that height too (high over it, it is far from it). Under
 * MARKER_FADE_ZERO it is none.
 */
export function markerFade(cam: { x: number; y: number; z: number }, x: number, z: number, view?: MarkerFrame, foot = BEAM_FOOT): number {
  const boom = view?.boom ?? MARKER_BOOM;
  const deep = view ? Math.max((x - cam.x) * view.dx + (z - cam.z) * view.dz, cam.y - foot - MARKER_TOP, foot - cam.y) : axisDist(cam, x, z, foot);
  const f = smooth(boom - MARKER_FADE_NEAR, boom - MARKER_FADE_FAR, deep);
  return f < MARKER_FADE_ZERO ? 0 : f;
}

function beamMaterial(color: number, opacity: number): THREE.MeshBasicMaterial {
  // The faces add light without writing depth, so the front and back can draw together.
  const material = new THREE.MeshBasicMaterial({ map: beamTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  material.forceSinglePass = true;
  return material;
}

function iconGeometry(kind: PickupKind): THREE.BufferGeometry {
  const m = (gs: THREE.BufferGeometry[]) => {
    const r = mergeGeometries(gs.map((g) => g.toNonIndexed()), false);
    if (!r) throw new Error('merge failed');
    return r;
  };
  switch (kind) {
    case 'health':
      return m([new THREE.BoxGeometry(0.62, 0.2, 0.2), new THREE.BoxGeometry(0.2, 0.62, 0.2)]);
    case 'armor':
      return new THREE.OctahedronGeometry(0.36, 0);
    case 'weapon':
      return m([new THREE.BoxGeometry(0.12, 0.16, 0.7).translate(0, 0.05, 0), new THREE.BoxGeometry(0.1, 0.28, 0.12).translate(0, -0.12, -0.12)]);
    case 'money':
      return m([new THREE.BoxGeometry(0.5, 0.22, 0.3), new THREE.BoxGeometry(0.52, 0.06, 0.1).translate(0, 0.12, 0)]);
    case 'package':
      return m([new THREE.BoxGeometry(0.45, 0.45, 0.45), new THREE.BoxGeometry(0.47, 0.1, 0.47)]);
    case 'rampage':
      return m([new THREE.SphereGeometry(0.3, 10, 8), new THREE.BoxGeometry(0.34, 0.2, 0.3).translate(0, -0.25, 0.02)]);
    case 'parcel':
      // A taped cardboard box.
      return m([
        new THREE.BoxGeometry(0.62, 0.42, 0.46),
        new THREE.BoxGeometry(0.64, 0.05, 0.12).translate(0, 0.2, 0),
        new THREE.BoxGeometry(0.1, 0.44, 0.48).translate(0.18, 0, 0),
        new THREE.BoxGeometry(0.1, 0.44, 0.48).translate(-0.18, 0, 0),
      ]);
    default:
      // A kind with no shape of its own shows a plain octahedron.
      return new THREE.OctahedronGeometry(0.36, 0);
  }
}

/**
 * A pickup near the lens (one he cannot take, walked over with the camera following, or one between the camera and him)
 * is drawn so that the longest of them (PICKUP_LONGEST) would be at most PICKUP_MODEL_MAX of the frame's height: every
 * kind by the one factor, so near the lens a pistol is still smaller than a rifle (capped each by its own length, the
 * shotgun, the rifle, the sniper rifle and the launcher were all drawn one length). On the foot lens a rifle keeps its
 * size until it is nearer the lens than he stands.
 */
export const PICKUP_MODEL_MAX = 0.2;
/**
 * Far off it is drawn at least PICKUP_MIN of the frame's height (growing to at most PICKUP_GROW times its size), so a
 * pistol is still found from 30 m, where its 0.42 m are 1.2% of the foot camera's frame.
 */
export const PICKUP_MIN = 0.02;
export const PICKUP_GROW = 2.5;
/** How high (m) a pickup's model turns over the ground. */
const PICKUP_Y = 0.8;
/**
 * A weapon's pickup is its model at this length (m), so size tells a pistol from a rifle: every gun drawn 0.7 m long (or
 * longer: the sniper rifle 1.29 m) made the pistol, the SMG and the knife one size, and the long guns turned through a
 * player standing on one he could not take. Readable at a distance by PICKUP_MIN and the ring.
 */
export const PICKUP_LENGTHS: Readonly<Record<WeaponId, number>> = {
  fists: 0.4,
  pistol: 0.42,
  knife: 0.42,
  grenade: 0.32,
  molotov: 0.4,
  smg: 0.55,
  bat: 0.8,
  shotgun: 0.85,
  rifle: 0.88,
  sniper: 0.95,
  rocket: 0.95,
};
/** The longest pickup (m): the near-lens factor is taken from it. */
const PICKUP_LONGEST = 0.95;
/**
 * Within PICKUP_SETTLE_NEAR of him (m) a pickup has settled to the ground at his feet; from PICKUP_SETTLE_FAR it turns
 * in the air. Half the longest (0.48 m) and his own radius (0.35 m) clear of him: settling from 0.6 m, the long guns'
 * tips swept 3 to 8 cm into his shins.
 */
export const PICKUP_SETTLE_NEAR = 0.95;
export const PICKUP_SETTLE_FAR = 1.7;
/**
 * A pickup's ring on the ground, in its colour: its width is the model's size and this margin (m). It replaced a soft
 * white sphere of light 1.6 m across round the model, which looked larger than the gun and, additive over it, made the
 * gun's far half look translucent.
 */
const PICKUP_RING_MARGIN = 0.45;
/** A pickup's model and how it is laid out: its scale, its size (longest side, m, at that scale) and half its height. */
interface PickupShape {
  geo: THREE.BufferGeometry;
  scale: number;
  size: number;
  half: number;
}

export class MarkerView {
  readonly group = new THREE.Group();
  private readonly markerViews = new Map<string, THREE.Group>();
  /** The `time` of the last syncMarkers, for easing the signs' aim fade. */
  private markerTime = 0;
  private readonly objectivePool: THREE.Group[] = [];
  private readonly arrowPool: THREE.Sprite[] = [];
  private readonly pickupViews = new Map<number, THREE.Group>();
  private readonly heliViews = new Map<number, { g: THREE.Group; rotor: THREE.Object3D; tail: THREE.Object3D; cone: THREE.Mesh; pool: THREE.Mesh }>();
  // Views come and go as things stream in and out of range; their geometry and materials are
  // shared so a returning view uploads nothing new (and nothing has to be disposed).
  private readonly beamGeo = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, 0.5, 0);
  // Open perimeter markers preserve the view through the objective at driving height.
  // All objectives share geometry; only their colour and horizontal radius differ.
  private readonly objectiveGeo = this.objectiveGeometry(false);
  private readonly objectiveGlowGeo = this.objectiveGeometry(true);
  private readonly markerIconGeo = new THREE.PlaneGeometry(DIAMOND_SIZE, DIAMOND_SIZE);
  private readonly markerMats = new Map<string, { beam: THREE.MeshBasicMaterial; icon: THREE.MeshBasicMaterial }>();
  /** By pickup kind, and a weapon pickup by its weapon (`weapon:<id>`): it shows that weapon's own model. */
  private readonly iconGeos = new Map<string, PickupShape>();
  private readonly iconMats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly ringMats = new Map<number, THREE.MeshBasicMaterial>();
  /** A flat square on the ground (1 m across before scaling), for a pickup's ring. */
  private readonly pickupRingGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.03, 0);
  /** The `time` of the last syncPickups, for their turning. */
  private pickupTime = 0;
  /** Helicopter built once; each view is a clone sharing its geometry and materials. */
  private heliTemplate: { g: THREE.Group; cone: THREE.Mesh; pool: THREE.Mesh } | null = null;

  /**
   * Mirrors the interaction markers. Given the camera (and its `view`), each fades out near it (see markerFade), except
   * one the player (at `player`) stands in or has just stepped off (MARKER_LEAVE, MARKER_LENS_NEAR), and one farther than
   * `reach` m from it, fully fogged, is not drawn; what is drawn of it takes the form its share of the frame allows (a
   * column, sinking to a ring as it nears: MARKER_COVER_FULL) with its sign no larger than MARKER_DIAMOND_MAX. Each
   * stands on the ground `groundAt` gives under it (a pier's deck, a quay), or on the sidewalk's height without it.
   */
  syncMarkers(markers: readonly Marker[], time: number, camera?: THREE.PerspectiveCamera, player?: { x: number; z: number }, aiming = false, reach = Infinity, view?: MarkerFrame, groundAt?: (x: number, z: number) => number): void {
    const cam = camera?.position;
    const seen = new Set<string>();
    const dt = Math.min(0.1, Math.max(0, time - this.markerTime));
    this.markerTime = time;
    for (const m of markers) {
      // The text on a stone and the lodge's open hearth need to stay visible at eye level.
      if (m.kind === 'epitaph' || m.kind === 'lodge' || m.kind === 'lookout') continue;
      seen.add(m.id);
      let g = this.markerViews.get(m.id);
      if (!g) {
        g = new THREE.Group();
        // Several places share a colour (garage and arcade, for instance).
        const key = m.kind + '/' + m.color;
        let mats = this.markerMats.get(key);
        if (!mats) {
          const beam = beamMaterial(m.color, MARKER_ALPHA);
          beam.map = locationLight;
          const icon = new THREE.MeshBasicMaterial({ map: interactionSign(m), transparent: true, alphaTest: 0.015 });
          mats = { beam, icon };
          this.markerMats.set(key, mats);
        }
        // Its own beam and icon materials (clones share the cached one's program): each marker fades on its own.
        const beam = new THREE.Mesh(this.beamGeo, mats.beam.clone());
        beam.scale.set(BEAM_RADIUS, BEAM_HEIGHT, BEAM_RADIUS);
        beam.name = 'beam';
        const icon = new THREE.Mesh(this.markerIconGeo, mats.icon.clone());
        icon.position.y = DIAMOND_Y;
        icon.name = 'icon';
        g.add(beam, icon);
        this.markerViews.set(m.id, g);
        this.group.add(g);
      }
      const foot = groundAt ? groundAt(m.x, m.z) : BEAM_FOOT;
      g.position.set(m.x, foot, m.z);
      let fade = 1;
      if (cam) {
        const d = axisDist(cam, m.x, m.z, foot);
        // In the marker or stepping off it (none of this without a player)...
        const away = player === undefined ? Infinity : Math.hypot(player.x - m.x, player.z - m.z);
        const kept = 1 - smooth(m.radius - 0.3, m.radius + MARKER_LEAVE, away);
        // ...but not right in front of the lens once he is past its edge: the lesser of the two, and the lens's share linear
        // in the distance (see MARKER_LENS_NEAR).
        const lens = Math.max(1 - smooth(m.radius - 0.3, m.radius, away), THREE.MathUtils.clamp((d - MARKER_LENS_NEAR) / (MARKER_LENS_FAR - MARKER_LENS_NEAR), 0, 1));
        fade = Math.max(markerFade(cam, m.x, m.z, view, foot), Math.min(kept, lens));
        if (fade < MARKER_FADE_ZERO || Math.hypot(cam.x - m.x, cam.z - m.z) > reach) fade = 0;
      }
      g.visible = fade > 0;
      // The column sinks to a ring as its share of the frame grows (also while it is not drawn, so it comes back in the form
      // it would have had); with no camera (the title, a test) it stands whole. A form still filling the frame fades
      // (MARKER_COVER_DIM).
      const ring = camera ? smooth(MARKER_COVER_FULL, MARKER_COVER_RING, markerCover(camera, m.x, foot, m.z)) : 0;
      const height = THREE.MathUtils.lerp(BEAM_HEIGHT, MARKER_RING_HEIGHT, ring);
      const dim = camera ? 1 - smooth(MARKER_COVER_DIM, MARKER_COVER_GONE, markerCover(camera, m.x, foot, m.z, height, true)) : 1;
      const beam = g.getObjectByName('beam') as THREE.Mesh;
      beam.scale.y = height;
      (beam.material as THREE.MeshBasicMaterial).opacity = MARKER_ALPHA * fade * dim;
      g.userData.fade = fade;
      g.userData.ring = ring;
      g.userData.dim = dim;
      const inIt = player === undefined ? 0 : 1 - smooth(m.radius - 0.3, m.radius + MARKER_LEAVE, Math.hypot(player.x - m.x, player.z - m.z));
      const aimWant = aiming ? inIt : 0;
      let aimK = (g.userData.aimK as number | undefined) ?? 0;
      aimK = aimWant > aimK ? Math.min(aimWant, aimK + MARKER_AIM_RATE * dt) : Math.max(aimWant, aimK - MARKER_AIM_RATE * dt);
      g.userData.aimK = aimK;
      const icon = g.getObjectByName('icon') as THREE.Mesh | undefined;
      if (icon) {
        // The East Elm stalls have hanging signs of their own above the ring.
        const k = smooth(0, 1, m.kind === 'books' || m.kind === 'kitchen' ? Math.max(aimK, ring) : aimK);
        const mat = icon.material as THREE.MeshBasicMaterial;
        if (camera) icon.quaternion.copy(camera.quaternion);
        // Over a ring it floats over his head: at the column's 1.7 m it hid his head when he stood in it.
        icon.position.y = THREE.MathUtils.lerp(DIAMOND_Y, DIAMOND_Y_RING, ring) + Math.sin(time * 3) * 0.12;
        const cap = camera ? diamondScale(camera, m.x, foot + icon.position.y, m.z) : 1;
        icon.scale.setScalar(fade * cap * (1 - MARKER_AIM_SHRINK * k));
        mat.opacity = 1 - k;
        // Solid, it writes depth as an opaque sign would; fading, it must not hide the beam or what is behind it.
        mat.depthWrite = k === 0;
        icon.visible = k < 1;
      }
    }
    for (const [id, g] of this.markerViews) {
      if (!seen.has(id)) {
        this.group.remove(g);
        ((g.getObjectByName('beam') as THREE.Mesh).material as THREE.Material).dispose();
        ((g.getObjectByName('icon') as THREE.Mesh).material as THREE.Material).dispose();
        this.markerViews.delete(id);
      }
    }
  }

  syncObjectives(objs: readonly Objective[], groundAt: (x: number, z: number) => number, time: number): void {
    let beams = 0;
    let arrows = 0;
    for (const o of objs) {
      if (o.worldMarker === false) continue;
      const target = o.vehicle ?? o.character ?? null;
      if (target && !target.removed) {
        const arrow = this.arrowPool[arrows] ?? this.newArrow();
        arrows++;
        const h = 'spec' in target ? target.spec.height + 1.6 : target.height + 0.9;
        arrow.position.set(target.pos.x, target.pos.y + h + Math.sin(time * 4) * 0.2, target.pos.z);
        arrow.material.map = o.vehicle ? carPin : personPin;
        arrow.material.color.setHex(o.color);
        arrow.visible = true;
      } else if (!target) {
        const g = this.objectivePool[beams] ?? this.newBeam();
        beams++;
        g.position.set(o.x, groundAt(o.x, o.z), o.z);
        g.scale.set(Math.max(1.2, o.radius), 1, Math.max(1.2, o.radius));
        for (const child of g.children) {
          const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
          mat.color.setHex(o.color);
          mat.opacity = child.name === 'halo' ? 0.2 + Math.sin(time * 3) * 0.035 : 0.88;
        }
        g.visible = true;
      }
    }
    for (let i = beams; i < this.objectivePool.length; i++) this.objectivePool[i]!.visible = false;
    for (let i = arrows; i < this.arrowPool.length; i++) this.arrowPool[i]!.visible = false;
  }

  private objectiveGeometry(halo: boolean): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      const x = Math.cos(a);
      const z = Math.sin(a);
      // Each corner light sits on the accepted radius. The empty centre lets
      // cars, pedestrians and the road remain readable even inside the gate.
      parts.push(new THREE.CylinderGeometry(halo ? 0.04 : 0.012, halo ? 0.04 : 0.012, 4.2, 8, 1, halo).translate(x, 2.1, z));
      if (!halo) {
        parts.push(new THREE.RingGeometry(0.97, 1, 18, 1, i * Math.PI / 2 + 0.08, Math.PI / 2 - 0.16).rotateX(-Math.PI / 2).translate(0, 0.12, 0));
      }
    }
    const nonIndexed = parts.map((part) => part.toNonIndexed());
    const merged = mergeGeometries(nonIndexed, false)!;
    for (const part of [...parts, ...nonIndexed]) part.dispose();
    return merged;
  }

  private newBeam(): THREE.Group {
    const g = new THREE.Group();
    const outline = new THREE.Mesh(this.objectiveGeo, new THREE.MeshBasicMaterial({
      color: 0xffd23d, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
    }));
    outline.name = 'outline';
    const halo = new THREE.Mesh(this.objectiveGlowGeo, beamMaterial(0xffd23d, 0.2));
    halo.name = 'halo';
    (halo.material as THREE.MeshBasicMaterial).fog = false;
    g.add(outline, halo);
    this.objectivePool.push(g);
    this.group.add(g);
    return g;
  }

  /** Keep a hidden pin in the pool so the first caller or mission target uses a precompiled sprite. */
  warmArrow(): void {
    if (!this.arrowPool.length) this.newArrow().visible = false;
  }

  private newArrow(): THREE.Sprite {
    const a = new THREE.Sprite(new THREE.SpriteMaterial({ map: carPin, depthWrite: false, toneMapped: false }));
    a.scale.setScalar(1.05);
    this.arrowPool.push(a);
    this.group.add(a);
    return a;
  }

  /**
   * Mirrors the pickups within 160 m of the camera at (camX, camZ): each is its model (a weapon its own, at its kind's
   * length: PICKUP_LENGTHS) turning over a ring of its colour on the ground. Given the `camera`, one is drawn no larger
   * than PICKUP_MODEL_MAX of the frame near the lens and no smaller than PICKUP_MIN far off; one the `player` stands at
   * (one he cannot take) settles to the ground at his feet instead of turning through him.
   */
  syncPickups(pickups: readonly Pickup[], time: number, camX: number, camZ: number, camera?: THREE.PerspectiveCamera, player?: { x: number; z: number }): void {
    const seen = new Set<number>();
    const dt = Math.min(0.1, Math.max(0, time - this.pickupTime));
    this.pickupTime = time;
    for (const p of pickups) {
      if (p.removed || !p.active) continue;
      if ((p.pos.x - camX) ** 2 + (p.pos.z - camZ) ** 2 > 160 * 160) continue;
      seen.add(p.id);
      let g = this.pickupViews.get(p.id);
      if (!g) {
        g = new THREE.Group();
        // A weapon lying in the world is its own model (weaponModels.ts), coloured by its vertices and lifted a little
        // so a dark gun still reads against the asphalt.
        const model = p.kind === 'weapon' && p.weapon ? `weapon:${p.weapon}` : null;
        const key = model ?? p.kind;
        let shape = this.iconGeos.get(key);
        if (!shape) {
          const geo = (model && pickupModel(p.weapon!)) || iconGeometry(p.kind);
          geo.computeBoundingBox();
          const size = geo.boundingBox!.getSize(new THREE.Vector3());
          const longest = Math.max(size.x, size.y, size.z);
          const scale = model ? PICKUP_LENGTHS[p.weapon!] / longest : 1;
          shape = { geo, scale, size: longest * scale, half: (size.y / 2) * scale };
          this.iconGeos.set(key, shape);
        }
        let mat = this.iconMats.get(model ? 'weapon:model' : p.kind);
        if (!mat) {
          const c = pickupIconColor(p.kind);
          mat = model
            ? new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x2a2a2a, roughness: 0.45, metalness: 0.4 })
            : new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: p.kind === 'weapon' ? 0.4 : 0.9, roughness: 0.35, metalness: p.kind === 'weapon' ? 0.7 : 0.1 });
          this.iconMats.set(model ? 'weapon:model' : p.kind, mat);
        }
        const icon = new THREE.Mesh(shape.geo, mat);
        icon.name = 'icon';
        icon.castShadow = true;
        icon.userData.shape = shape;
        icon.userData.spin = p.bob;
        // A mission parcel stands inside its objective beam: drawn after the beam, it keeps its cardboard brown.
        if (p.kind === 'parcel') {
          mat.transparent = true;
          icon.renderOrder = 1;
        }
        const ring = new THREE.Mesh(this.pickupRingGeo, this.pickupRingMaterial(pickupIconColor(p.kind)));
        ring.name = 'ring';
        g.add(icon, ring);
        this.pickupViews.set(p.id, g);
        this.group.add(g);
      }
      g.position.set(p.pos.x, p.pos.y, p.pos.z);
      const icon = g.children[0]!;
      const ring = g.children[1]!;
      const shape = icon.userData.shape as PickupShape;
      // Standing at it he would have it turning through him: it settles to the ground and stops.
      const settle = player ? 1 - smooth(PICKUP_SETTLE_NEAR, PICKUP_SETTLE_FAR, Math.hypot(player.x - p.pos.x, player.z - p.pos.z)) : 0;
      icon.userData.spin = (icon.userData.spin as number) + 1.8 * dt * (1 - settle);
      icon.rotation.y = icon.userData.spin as number;
      let k = 1;
      if (camera) {
        // The frame's height (m) at the model's distance from the lens (so it keeps its size as the view pans), and the
        // model's scale against it: near, the one factor for every kind; far, at least its own PICKUP_MIN.
        const c = camera.position;
        const frame = (2 * Math.hypot(p.pos.x - c.x, p.pos.y + PICKUP_Y - c.y, p.pos.z - c.z)) / camera.projectionMatrix.elements[5]!;
        k = Math.min((PICKUP_MODEL_MAX * frame) / PICKUP_LONGEST, THREE.MathUtils.clamp((PICKUP_MIN * frame) / shape.size, 1, PICKUP_GROW));
      }
      icon.scale.setScalar(shape.scale * k);
      icon.position.y = THREE.MathUtils.lerp(PICKUP_Y + Math.sin(time * 2.5 + p.bob) * 0.12, shape.half * k + 0.02, settle);
      ring.scale.setScalar((shape.size + PICKUP_RING_MARGIN) * k);
      g.visible = true;
    }
    for (const [id, g] of this.pickupViews) {
      if (!seen.has(id)) {
        this.group.remove(g);
        this.pickupViews.delete(id);
      }
    }
  }

  /** The additive ring under a pickup, one material per colour. */
  private pickupRingMaterial(color: number): THREE.MeshBasicMaterial {
    let mat = this.ringMats.get(color);
    if (!mat) {
      mat = pickupRingMaterial(color);
      this.ringMats.set(color, mat);
    }
    return mat;
  }

  /**
   * `floods` (the tiers with spot lights): what throws the searchlights' light; without it, or for a second helicopter, a
   * pool is painted on the ground. `air` 0..1: how much rain or haze there is for the beam to show in (unsaid: the beam as it is drawn).
   */
  syncHelis(helis: readonly Helicopter[], night: number, groundAt: (x: number, z: number) => number, floods: Floodlights | null = null, air = 1 / BEAM_AIR): void {
    const seen = new Set<number>();
    for (const h of helis) {
      if (h.removed) continue;
      seen.add(h.id);
      let v = this.heliViews.get(h.id);
      if (!v) v = this.newHeli(h.id);
      v.g.position.set(h.pos.x, h.pos.y, h.pos.z);
      poseHelicopter(v.g, h);
      v.rotor.rotation.y = h.rotor;
      v.tail.rotation.x = h.rotor * 1.6;
      // From the darkness at which the crew sees only by it (see WantedSystem.heliSees).
      const showLight = night > SPOTLIGHT_DARK && !h.destroyed;
      v.cone.visible = showLight && air > 0.02;
      v.cone.userData.air = air * BEAM_AIR;
      v.pool.visible = showLight;
      if (showLight) {
        // The pool lies flat at the highest ground under it (its centre and rim), so where it straddles a
        // curb the rim does not sink under the sidewalk.
        let gy = groundAt(h.spotlight.x, h.spotlight.z);
        for (const [ox, oz] of POOL_RIM) gy = Math.max(gy, groundAt(h.spotlight.x + ox, h.spotlight.z + oz));
        const dx = h.spotlight.x - h.pos.x;
        const dy = gy - (h.pos.y - 1);
        const dz = h.spotlight.z - h.pos.z;
        const len = Math.hypot(dx, dy, dz);
        v.cone.position.set(h.pos.x, h.pos.y - 1, h.pos.z);
        v.cone.scale.set(1, len, 1);
        v.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
        v.pool.position.set(h.spotlight.x, gy + 0.08, h.spotlight.z);
        floods?.offer(h.id, v.cone.position, v.pool.position, SPOT_RADIUS, SEARCHLIGHT_COLOR, SEARCHLIGHT * smooth(SPOTLIGHT_DARK, SPOTLIGHT_DARK + 0.25, night));
      }
    }
    const thrown = floods?.lit?.id ?? -1;
    for (const [id, v] of this.heliViews) {
      if (id === thrown) v.pool.visible = false;
      if (!seen.has(id)) {
        this.group.remove(v.g, v.cone, v.pool);
        (v.cone.material as THREE.Material).dispose();
        this.heliViews.delete(id);
      }
    }
  }

  private boatLamp: { cone: THREE.Mesh; pool: THREE.Mesh; road: THREE.MeshBasicMaterial } | null = null;

  /**
   * The patrol boat, the harbour police's launch and Coyote Pass share one searchlight. The warm pool in the cut
   * shows exactly how far the sweep reaches, including in daylight and on Low.
   */
  syncLamp(lamp: MissionCtx['lamp'], night: number, floods: Floodlights | null, air: number): void {
    const shows = !!lamp && (lamp.atY !== undefined || night > SPOTLIGHT_DARK);
    if (this.boatLamp) this.boatLamp.cone.visible = this.boatLamp.pool.visible = shows;
    if (!shows) return;
    let v = this.boatLamp;
    if (!v) {
      const t = (this.heliTemplate ??= this.buildHeli());
      const cone = t.cone.clone();
      cone.material = (t.cone.material as THREE.ShaderMaterial).clone();
      cone.onBeforeRender = (_r, _s, camera) => fadeBeam(cone, camera);
      const road = (t.pool.material as THREE.MeshBasicMaterial).clone();
      road.map = poolTexture(true);
      road.color.set(0xffdb88);
      this.boatLamp = v = { cone, pool: t.pool.clone(), road };
      this.group.add(cone, v.pool);
    }
    const { cone, pool, road } = v;
    const ground = lamp.atY !== undefined;
    pool.material = ground ? road : this.heliTemplate!.pool.material;
    road.opacity = 0.53 - night * 0.28;
    const uniforms = (cone.material as THREE.ShaderMaterial).uniforms;
    uniforms.uColor!.value.set(ground ? 0xffedbe : 0xeef4ff);
    uniforms.uAlpha!.value = ground ? 0.14 : SPOT_ALPHA;
    pool.position.set(lamp.atX, lamp.atY ?? WATER_Y + 0.35, lamp.atZ);
    cone.position.set(lamp.x, lamp.y, lamp.z);
    const to = pool.position.clone().sub(cone.position);
    const len = Math.max(1, to.length());
    const wide = LAMP_CIRCLE / SPOT_RADIUS;
    pool.scale.set(wide, 1, wide);
    cone.scale.set(wide, len, wide);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.divideScalar(len));
    cone.userData.air = Math.max(LAMP_AIR, air) * BEAM_AIR;
    floods?.offer(PATROL_LAMP, cone.position, pool.position, LAMP_CIRCLE, BOAT_LAMP, SEARCHLIGHT * 0.6 * smooth(SPOTLIGHT_DARK, SPOTLIGHT_DARK + 0.25, night));
  }

  /** A helicopter to compile its shaders with before the first one comes. */
  helicopterProbe(): THREE.Object3D {
    return (this.heliTemplate ??= this.buildHeli()).g.clone();
  }

  private newHeli(id: number) {
    const t = (this.heliTemplate ??= this.buildHeli());
    // clone() shares geometry and materials; transforms and visibility stay per view. The beam has
    // its own material (same shader program) because its fade depends on where it is.
    const g = t.g.clone();
    const cone = t.cone.clone();
    cone.material = (t.cone.material as THREE.ShaderMaterial).clone();
    cone.onBeforeRender = (_r, _s, camera) => fadeBeam(cone, camera);
    const pool = t.pool.clone();
    this.group.add(g, cone, pool);
    const v = { g, rotor: g.getObjectByName('rotor')!, tail: g.getObjectByName('tailRotor')!, cone, pool };
    this.heliViews.set(id, v);
    return v;
  }

  private buildHeli(): { g: THREE.Group; cone: THREE.Mesh; pool: THREE.Mesh } {
    const g = helicopterModel() ?? plainHelicopter();
    // The beam lands on the pool: both SPOT_RADIUS wide on the ground.
    const coneGeo = new THREE.ConeGeometry(SPOT_RADIUS, 1, 20, 1, true).translate(0, -0.5, 0);
    const cone = new THREE.Mesh(coneGeo, spotlightMaterial());
    // The pool marks where the light points and where it ends. Lighting the whole disc up brightly on a
    // dark night street makes an unlit player a black silhouette (a 3.5 m glow at 0.35 put the frame at
    // 1.46x the luminance without it), so only the rim is bright.
    const pool = new THREE.Mesh(new THREE.CircleGeometry(SPOT_RADIUS, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTexture(), color: 0xeef4ff, transparent: true, opacity: SPOT_POOL, blending: THREE.AdditiveBlending, depthWrite: false }));
    return { g, cone, pool };
  }
}

// Procedural gait for the character rig: planted feet, two-bone leg IK and arms swinging against the legs.
//
// Pure math without three.js. The hip height and the planted feet come from the gait cycle in sim/pose.ts
// (the simulation needs the hip height for the shoulders and the muzzle), so the legs drawn here always
// reach the ground under the hips the simulation assumes.

import { clamp, damp, lerp, smoothstep, TAU, wrapAngle } from '../core/math';
import {
  ankleOnGround, counterTwist, cycleFraction, gaitCycle, gaitHipY, gaitLean, hipSpread, makeFootTarget, makeGaitCycle, SKELETON,
  stanceFoot, type FootTarget, type GaitCycle,
} from '../sim/pose';

export interface TwoBone {
  /** Middle joint (knee, elbow). */
  mx: number;
  my: number;
  mz: number;
  /** End of the chain: the target when it is in reach, else the nearest reachable point towards it. */
  ex: number;
  ey: number;
  ez: number;
  /** The end reached the target. */
  reached: boolean;
}

export function makeTwoBone(): TwoBone {
  return { mx: 0, my: 0, mz: 0, ex: 0, ey: 0, ez: 0, reached: true };
}

/**
 * Two-bone IK: a chain of lengths a (root to middle) and b (middle to end) from the root towards the
 * target, bending its middle joint towards the pole direction. Out-of-reach targets clamp (straight or
 * fully folded chain pointing at the target); degenerate input (target on the root, pole along the chain)
 * still gives finite joints.
 */
export function solveTwoBone(
  rx: number, ry: number, rz: number,
  tx: number, ty: number, tz: number,
  a: number, b: number,
  px: number, py: number, pz: number,
  out: TwoBone,
): TwoBone {
  let dx = tx - rx;
  let dy = ty - ry;
  let dz = tz - rz;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  let ux: number;
  let uy: number;
  let uz: number;
  if (d > 1e-9) {
    ux = dx / d;
    uy = dy / d;
    uz = dz / d;
  } else {
    ux = 0;
    uy = -1;
    uz = 0;
  }
  const lo = Math.abs(a - b) + 1e-5;
  const hi = Math.max(lo, a + b - 1e-5);
  const dc = clamp(d, lo, hi);
  out.reached = d >= lo - 1e-9 && d <= hi + 1e-9;
  const cosA = clamp((a * a + dc * dc - b * b) / (2 * a * dc), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  // Bend direction: the pole with its component along the chain removed.
  const pd = px * ux + py * uy + pz * uz;
  let wx = px - pd * ux;
  let wy = py - pd * uy;
  let wz = pz - pd * uz;
  let wl = Math.sqrt(wx * wx + wy * wy + wz * wz);
  if (wl < 1e-6) {
    // Pole along the chain: any perpendicular will do.
    if (Math.abs(ux) < 0.9) {
      wx = 0;
      wy = uz;
      wz = -uy;
    } else {
      wx = -uz;
      wy = 0;
      wz = ux;
    }
    wl = Math.sqrt(wx * wx + wy * wy + wz * wz);
  }
  wx /= wl;
  wy /= wl;
  wz /= wl;
  out.mx = rx + a * (cosA * ux + sinA * wx);
  out.my = ry + a * (cosA * uy + sinA * wy);
  out.mz = rz + a * (cosA * uz + sinA * wz);
  out.ex = rx + ux * dc;
  out.ey = ry + uy * dc;
  out.ez = rz + uz * dc;
  return out;
}

/** Lowest point of a shoe's sole (relative to the ground) for an ankle at height y pitched by `pitch` (+ toe up). */
export function soleLow(y: number, pitch: number, scale: number): number {
  const s = Math.sin(pitch);
  const c = Math.cos(pitch);
  const down = -SKELETON.ankleY * scale * c;
  return y + Math.min(down - SKELETON.heel * scale * s, down + SKELETON.toe * scale * s);
}

/**
 * A swinging foot at swing progress t (0 lift-off .. 1 touch-down), relative to the point under its hip.
 * The path leaves and meets the ground at the planted foot's speed under the body, so the foot keeps
 * sweeping back briefly after toe-off (the heel kick of a runner) and is pulled back before it lands
 * instead of slapping down while still moving forward.
 */
export function swingFoot(g: GaitCycle, t: number, scale: number, out: FootTarget): FootTarget {
  const tt = clamp(t, 0, 1);
  // Hermite curve from -half to +half; both end slopes equal the stance sweep (-2 half per stance, in swing time).
  const slope = (-2 * (1 - g.duty)) / Math.max(0.05, g.duty);
  const t2 = tt * tt;
  const t3 = t2 * tt;
  const d = g.half * (-1 + (6 * t2 - 4 * t3) + slope * (2 * t3 - 3 * t2 + tt));
  ankleOnGround(g.mx * d, g.mz * d - g.back, lerp(g.pitchOut, g.pitchIn, smoothstep(0, 1, tt)), scale, out);
  out.y += g.lift * Math.sin(Math.PI * Math.pow(tt, 1 - 0.35 * g.kick));
  // Sideways steps cross in front of the planted foot instead of through it.
  out.z += Math.abs(g.mx) * 0.12 * scale * Math.sin(Math.PI * tt);
  const low = soleLow(out.y, out.pitch, scale);
  if (low < 0) out.y -= low;
  return out;
}

/**
 * Copies a gait cycle field by field (CrowdView poses a hundred people a frame: Object.assign copied through the generic
 * property path and boxed every number it stored, 15 KB a frame).
 */
export function copyCycle(out: GaitCycle, g: Readonly<GaitCycle>): GaitCycle {
  out.speed = g.speed;
  out.duty = g.duty;
  out.half = g.half;
  out.mx = g.mx;
  out.mz = g.mz;
  out.back = g.back;
  out.pitchIn = g.pitchIn;
  out.pitchMid = g.pitchMid;
  out.pitchOut = g.pitchOut;
  out.rockIn = g.rockIn;
  out.rockOut = g.rockOut;
  out.lift = g.lift;
  out.kick = g.kick;
  out.walkTop = g.walkTop;
  out.walkDip = g.walkDip;
  out.walkLow = g.walkLow;
  out.runTop = g.runTop;
  out.runDip = g.runDip;
  out.run = g.run;
  return out;
}

/** Copies a foot target, or a point's x, y and z (its pitch kept). */
export function copyFoot(out: FootTarget, f: Readonly<FootTarget>): void {
  out.x = f.x;
  out.y = f.y;
  out.z = f.z;
  out.pitch = f.pitch;
}

export interface LegPose {
  /** Ankle target and foot pitch (hip frame: x left, y up from the ground, z forward). */
  foot: FootTarget;
  planted: boolean;
  /** Solved leg (hip frame): knee and ankle. */
  knee: { x: number; y: number; z: number };
  ankle: { x: number; y: number; z: number };
  /** Hip pitch (- forward), hip roll (+ towards the character's left) and knee flex (0 straight). */
  hipPitch: number;
  hipRoll: number;
  kneeFlex: number;
}

export interface ArmSwing {
  /** Shoulder pitch (- forward), abduction away from the body and elbow flex, in radians. */
  pitch: number;
  abduct: number;
  elbow: number;
  /** Forearm turned out from the upper arm (negative: the hand comes in across the body). */
  out: number;
}

/**
 * How one person walks, beyond what the simulation sets (the stride, the pace of the cycle and the hip height, which
 * the planted feet depend on): how far the arms swing (x), how much more the elbows bend (rad), and how far his feet
 * fall from the line under his hips (x the hip spread).
 */
export interface GaitStyle {
  swing: number;
  elbow: number;
  width: number;
}

export const PLAIN_GAIT: Readonly<GaitStyle> = { swing: 1, elbow: 0, width: 1 };

export interface GaitOut {
  /** Hip joint height above the ground (the pelvis drop and bob included). */
  hipY: number;
  /** Chest counter-rotation against the legs, relative to the hips, and the forward lean. */
  chestYaw: number;
  lean: number;
  /** 0 = left, 1 = right. */
  legs: [LegPose, LegPose];
  arms: [ArmSwing, ArmSwing];
  readonly cycle: GaitCycle;
}

function makeLeg(): LegPose {
  return { foot: makeFootTarget(), planted: true, knee: { x: 0, y: 0, z: 0 }, ankle: { x: 0, y: 0, z: 0 }, hipPitch: 0, hipRoll: 0, kneeFlex: 0 };
}

export function makeGaitOut(): GaitOut {
  return {
    hipY: SKELETON.hipY,
    chestYaw: 0,
    lean: 0,
    legs: [makeLeg(), makeLeg()],
    arms: [{ pitch: 0, abduct: 0, elbow: 0, out: 0 }, { pitch: 0, abduct: 0, elbow: 0, out: 0 }],
    cycle: makeGaitCycle(),
  };
}

const ik = makeTwoBone();

/**
 * Solves a leg from its hip joint (hx, hy, 0) to the ankle target, the knee bending forward, and fills the
 * joint positions and angles. Shared by the gait and the blended poses in CrowdView.
 */
export function solveLeg(hx: number, hy: number, scale: number, leg: LegPose): LegPose {
  const a = SKELETON.thigh * scale;
  const b = SKELETON.shin * scale;
  const f = leg.foot;
  solveTwoBone(hx, hy, 0, f.x, f.y, f.z, a, b, 0, 0, 1, ik);
  leg.knee.x = ik.mx;
  leg.knee.y = ik.my;
  leg.knee.z = ik.mz;
  leg.ankle.x = ik.ex;
  leg.ankle.y = ik.ey;
  leg.ankle.z = ik.ez;
  const tx = ik.mx - hx;
  const ty = ik.my - hy;
  const tz = ik.mz;
  leg.hipRoll = Math.atan2(tx, -ty);
  leg.hipPitch = Math.atan2(-tz, Math.sqrt(tx * tx + ty * ty));
  const sx = ik.ex - ik.mx;
  const sy = ik.ey - ik.my;
  const sz = ik.ez - ik.mz;
  const dot = (tx * sx + ty * sy + tz * sz) / (a * b);
  leg.kneeFlex = Math.acos(clamp(dot, -1, 1));
  return leg;
}

/**
 * How far a swinging foot may be bent up towards the shin from square to it (rad, 20 degrees), about what a running
 * ankle reaches. A foot carried level through the swing was bent up 60 to 70 degrees as the heel kicked up behind a
 * jogger or a sprinter, the shin near level, the sole showing to the front.
 */
const SWING_DORSI = 0.35;
const TOE_REACH = Math.hypot(SKELETON.toe, SKELETON.ankleY);
const TOE_ANGLE = Math.atan2(SKELETON.ankleY, SKELETON.toe);

/**
 * Turns a swinging foot's toe down as far as the ankle needs (SWING_DORSI), all through the swing. The stance hands the
 * foot over inside that bound (bent up 7 to 15 degrees at lift-off, toe up from it -28 to 5 degrees at touch-down, from a
 * walk to a sprint), so the bound starts and ends without a turn of the foot; eased in over the first and last 30% of
 * the swing instead, it let the foot bend up 23 to 25 degrees at a jog and 31 to 35 at a sprint as the heel kicked up.
 * Never through the ground: a low ankle keeps the toe above it, by `clear` (m) for a step lifting its sole on an arc.
 */
export function swingAnkle(leg: LegPose, scale: number, clear = 0): void {
  const f = leg.foot;
  // The shin's lean (+ the knee ahead of the ankle): a foot square to it is pitched toe down by as much.
  const shin = Math.atan2(leg.knee.z - leg.ankle.z, leg.knee.y - leg.ankle.y);
  let pitch = SWING_DORSI - shin;
  if (f.pitch <= pitch) return;
  const y = (leg.ankle.y - clear) / (TOE_REACH * scale);
  if (y < 1) pitch = Math.max(pitch, TOE_ANGLE - Math.asin(Math.max(-1, y)));
  f.pitch = Math.min(f.pitch, pitch);
}

/**
 * Gait pose at `phase` (radians, one cycle per stride; 0 = left foot touch-down) for moving at `speed`
 * in direction `strafe` relative to the hips (0 forward, +PI/2 to the character's left, PI backwards),
 * for a character of height `scale` and build `build`. `cycle` may pass the gait cycle already set up
 * for exactly these (sim/pose.ts trunkPose computes it). `style`: the person's own way of walking.
 */
export function gait(phase: number, speed: number, strafe: number, out: GaitOut, scale = 1, build = 1, cycle: GaitCycle | null = null, style: Readonly<GaitStyle> = PLAIN_GAIT): GaitOut {
  const g = cycle ? copyCycle(out.cycle, cycle) : gaitCycle(speed, Math.sin(strafe), Math.cos(strafe), scale, out.cycle);
  const u = cycleFraction(phase);
  const ph = u * Math.PI * 2;
  const v = g.speed;
  out.hipY = gaitHipY(g, u);
  out.chestYaw = counterTwist(v, g.mz, ph);
  out.lean = gaitLean(v, g.mz);
  const hx = hipSpread(build);
  for (let i = 0; i < 2; i++) {
    const leg = out.legs[i]!;
    const side = i === 0 ? 1 : -1;
    const ui = i === 0 ? u : (u + 0.5) % 1;
    leg.planted = ui < g.duty;
    const t = (ui - g.duty) / (1 - g.duty);
    if (leg.planted) stanceFoot(g, ui / g.duty, scale, leg.foot);
    else swingFoot(g, t, scale, leg.foot);
    leg.foot.x += side * hx * style.width;
    solveLeg(side * hx, out.hipY, scale, leg);
    if (!leg.planted) swingAnkle(leg, scale);
  }
  // Arms swing against the legs, the right arm forward with the left leg, about a point relative to the chest (+ forward,
  // rad): a walker's a little forward of hanging, so with his lean they swing 20 degrees either side of plumb; a jogger's
  // a little behind it, so the hand passes back beyond the hip (a swing about a point ahead of the shoulder kept both
  // hands in front of the belly through the whole stride, 0.01 to 0.45 m ahead of the shoulder at 4.3 m/s); a sprinter's
  // forward again, the hands driving up to the chin. The elbow bends more as the arm comes forward: 13 to 35 degrees
  // walking, 57 to 100 jogging, and the forward hand comes in across the body.
  const run = smoothstep(1.9, 4.3, v);
  const sprint = smoothstep(4.3, 7.4, v);
  const amp = (lerp(0.33, 0.61, run) + 0.22 * sprint) * (0.4 + 0.6 * Math.abs(g.mz)) * smoothstep(0.3, 1.2, v) * style.swing;
  const mid = lerp(0.04, -0.02, run) + 0.19 * sprint;
  const elbow = lerp(0.22, 1.0, run) + 0.15 * sprint + style.elbow;
  const bend = lerp(0.38, 0.75, run);
  for (let i = 0; i < 2; i++) {
    const arm = out.arms[i]!;
    const forward = (i === 0 ? -1 : 1) * Math.cos(ph) * Math.sign(g.mz || 1);
    const ahead = (forward + 1) / 2;
    arm.pitch = -(amp * forward + mid);
    arm.abduct = 0.1 + 0.05 * run;
    arm.elbow = elbow + bend * ahead;
    arm.out = -0.4 * run * ahead * ahead;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Footholds

/**
 * One foot's hold on the ground, kept from frame to frame (CrowdView's Anim). The gait cycle places a planted foot by
 * the stance progress of the moment, and a change of pace moves that: from 3.3 to 2.8 m/s, which a person at 30 m/s²
 * crosses in a frame, the duty factor rises from 0.36 to 0.55, the planted foot's stance runs backwards and its heel
 * jumps 16.5 cm forward on the ground; standing still, the stance is fixed to the hips and goes with them. Held, a
 * planted foot stays where it came down, rolling on its own edges, until the gait lifts it or the leg can no longer
 * reach it; in the air it carries the difference between where it left the ground and where the gait has it, and
 * blends it out by the time it lands.
 */
export interface Foothold {
  down: boolean;
  /** Planted: the flat-footed ankle's point on the ground (world) and the way the shoe faces (world yaw). */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /**
   * In the air: what it is to blend out and how far that has gone (`done`, 0 .. 1). Stepping (`step`): the point it left
   * the ground from (world ankle x, y and z) and the pitch and yaw it had there, which it leaves at no speed of its own
   * whatever the body does; swinging with the gait: how far it was from where the gait had its planted foot (world x,
   * y and z, pitch and yaw), carried along the swing. `lift`: the height a step lifts its sole on an arc (m).
   */
  step: boolean;
  ox: number;
  oy: number;
  oz: number;
  op: number;
  oyaw: number;
  done: number;
  lift: number;
  /**
   * Its own stride: swinging since the gait phase `from` (rad), its cycle fraction then `u0`, progress `s` (0 lift-off ..
   * 1 the gait's next touch-down). The swing ends where the gait's next stance begins whatever the duty factor does in
   * between, so neither a swinging foot drops to the ground mid-swing nor a planted one is snatched up.
   */
  swing: boolean;
  from: number;
  u0: number;
  s: number;
  /**
   * The gait cycle its swing follows: the gait's at lift-off, eased towards the gait's as that changes (SWING_EASE). A
   * pace crossing 2.8 to 3.3 m/s within a frame stretches the gait's swing at once: a foot about to land was thrown
   * 10 cm forward in the frame before it touched down.
   */
  readonly g: GaitCycle;
  /**
   * The ground's slope along the shoe where it is planted (rad, + rising ahead of it), and in the air the height and
   * slope of the ground under where the gait has it, eased (a foot passing over a kerb's edge does not jump with it).
   */
  slope: number;
  gy: number;
  gs: number;
  /**
   * Planted where the ground is out of the leg's reach (below a kerb's edge, down a slope): at the height of his, never
   * below the ground under it (`under`).
   */
  flat: boolean;
  under: number;
  /** Stepping: the height of the ground it left (world), which it stays above until it is over its place. */
  sy: number;
  /** The ankle as last drawn (world), and the foot's pitch and yaw. */
  ax: number;
  ay: number;
  az: number;
  ap: number;
  ayaw: number;
}

export function makeFoothold(): Foothold {
  return {
    down: false, x: 0, y: 0, z: 0, yaw: 0, step: false, ox: 0, oy: 0, oz: 0, op: 0, oyaw: 0, done: 1, lift: 0,
    swing: false, from: 0, u0: 0, s: 0, g: makeGaitCycle(), slope: 0, gy: 0, gs: 0, flat: false, under: 0, sy: 0, ax: 0, ay: 0, az: 0, ap: 0, ayaw: 0,
  };
}

/** Keeps the foot as drawn: its solved ankle `ankle` (hip frame), pitch and yaw. */
export function drawn(hold: Foothold, f: HipFrame, ankle: { x: number; y: number; z: number }, pitch: number, yaw: number): void {
  hold.ax = f.x + f.c * ankle.x + f.s * ankle.z;
  hold.ay = f.y + ankle.y;
  hold.az = f.z - f.s * ankle.x + f.c * ankle.z;
  hold.ap = pitch;
  hold.ayaw = yaw;
}

/**
 * Turns a foot in the air into a step from where it was last drawn, its sole lifted on an arc `arc` high: where it is
 * going has changed (he stopped, or set off again) and a swing carried on towards the old place would slide it there.
 */
export function restep(hold: Foothold, arc: number): void {
  hold.step = true;
  hold.ox = hold.ax;
  hold.oy = hold.ay;
  hold.oz = hold.az;
  hold.op = hold.ap;
  hold.oyaw = hold.ayaw;
  hold.sy = hold.gy;
  hold.done = 0;
  hold.lift = arc;
}

/** How fast a swing's own gait cycle follows the gait's (1/s): most of the way in a tenth of a second. */
const SWING_EASE = 25;

/** Eases a swing's own cycle towards the gait's: the parts swingFoot draws it by. */
function ease(own: GaitCycle, g: GaitCycle, dt: number): void {
  own.duty = damp(own.duty, g.duty, SWING_EASE, dt);
  own.half = damp(own.half, g.half, SWING_EASE, dt);
  own.back = damp(own.back, g.back, SWING_EASE, dt);
  own.pitchIn = damp(own.pitchIn, g.pitchIn, SWING_EASE, dt);
  own.pitchOut = damp(own.pitchOut, g.pitchOut, SWING_EASE, dt);
  own.lift = damp(own.lift, g.lift, SWING_EASE, dt);
  own.kick = damp(own.kick, g.kick, SWING_EASE, dt);
  const mx = damp(own.mx, g.mx, SWING_EASE, dt);
  const mz = damp(own.mz, g.mz, SWING_EASE, dt);
  const m = Math.sqrt(mx * mx + mz * mz);
  if (m > 1e-6) {
    own.mx = mx / m;
    own.mz = mz / m;
  } else {
    own.mx = g.mx;
    own.mz = g.mz;
  }
}

/** The character's hip frame this frame: its origin on the ground under the hips (world), and the hips' yaw. */
export interface HipFrame {
  x: number;
  y: number;
  z: number;
  /** cos and sin of the hips' yaw. */
  c: number;
  s: number;
}

/**
 * Starts a foot's own stride from the gait at cycle fraction `ui` (a character first drawn, or up again): swinging if
 * the gait has the foot in the air.
 */
export function seedStride(hold: Foothold, g: GaitCycle, phase: number, ui: number): void {
  copyCycle(hold.g, g);
  hold.swing = ui >= g.duty;
  hold.u0 = g.duty;
  hold.from = phase - (ui - g.duty) * TAU;
  hold.s = hold.swing ? (ui - g.duty) / (1 - g.duty) : 0;
}

/**
 * Moves a foot's own stride on to gait phase `phase` (its cycle fraction `ui` now, `was` last frame) and, swinging, sets
 * leg.foot to the swing at its own progress. Returns how far the swing went this frame (0 planted).
 */
export function stride(hold: Foothold, g: GaitCycle, phase: number, ui: number, was: number, dt: number, scale: number, x: number, leg: LegPose): number {
  const s0 = hold.swing ? hold.s : 0;
  let landed = false;
  // A long frame (0.1 s, a sprinter's whole stance) can end one swing and begin the next.
  for (let k = 0; k < 2; k++) {
    if (hold.swing) {
      const s = (phase - hold.from) / (TAU * (1 - hold.u0));
      if (s < 1) break;
      hold.swing = false;
      landed = true;
    }
    if (ui < g.duty) break;
    // Off the ground: at the duty factor if the foot came to it since last frame, at once if a change of pace has moved
    // the lift-off back past where the foot is.
    hold.u0 = landed || was > ui || was < g.duty ? g.duty : ui;
    hold.from = phase - (ui - hold.u0) * TAU;
    hold.swing = true;
    copyCycle(hold.g, g);
  }
  leg.planted = !hold.swing;
  if (!hold.swing) {
    if (!landed) return 0;
    // Down where its own swing brings it, which the gait's stance may have moved on from.
    stanceFoot(hold.g, ui / hold.g.duty, scale, leg.foot);
    leg.foot.x += x;
    return 1 - s0;
  }
  hold.s = clamp((phase - hold.from) / (TAU * (1 - hold.u0)), 0, 1);
  ease(hold.g, g, dt);
  swingFoot(hold.g, hold.s, scale, leg.foot);
  leg.foot.x += x;
  return landed ? 1 - s0 + hold.s : hold.s - s0;
}

/**
 * Steepest a planted foot rises onto its toes (rad) for the leg to reach it, as a runner's does pushing off; needing more
 * than TOE_STEP, it is time it stepped (lifted while the leg still reaches it, it leaves the ground from where it is).
 */
const TOE_RISE = -0.9;
const TOE_STEP = -0.7;
const rolled = makeFootTarget();

/** The ankle of a foot rolled to `pitch` (+ toe up) on ground sloping by `slope` along it: (along, up) from its point. */
function rolledOn(pitch: number, slope: number, scale: number): void {
  ankleOnGround(0, 0, pitch, scale, rolled);
  const c = Math.cos(slope);
  const s = Math.sin(slope);
  const z = rolled.z;
  rolled.z = z * c - rolled.y * s;
  rolled.y = z * s + rolled.y * c;
}

/**
 * Sets `out` (hip frame) to a held foot's ankle rolled to `pitch` (from the ground it stands on) on the edge it stands
 * on; out.pitch is the shoe's, the ground's slope added.
 */
export function onHold(hold: Foothold, f: HipFrame, pitch: number, scale: number, out: FootTarget): void {
  rolledOn(pitch, hold.slope, scale);
  const wx = hold.x + Math.sin(hold.yaw) * rolled.z - f.x;
  const wz = hold.z + Math.cos(hold.yaw) * rolled.z - f.z;
  out.x = f.c * wx - f.s * wz;
  out.z = f.s * wx + f.c * wz;
  out.y = hold.y - f.y + rolled.y;
  out.pitch = pitch + hold.slope;
}

function within(out: FootTarget, hx: number, hy: number, reach: number): boolean {
  return (out.x - hx) ** 2 + (out.y - hy) ** 2 + out.z ** 2 <= reach * reach;
}

/**
 * Sets `out` (hip frame) to a planted foot on its hold at `pitch`, risen onto its toes as far as it must (at most
 * TOE_RISE) for the leg from the hip joint at (hx, hy) to reach it. False when it must rise past TOE_STEP.
 */
export function holdFoot(hold: Foothold, f: HipFrame, pitch: number, hx: number, hy: number, scale: number, out: FootTarget): boolean {
  const reach = (SKELETON.thigh + SKELETON.shin) * scale * 0.999;
  onHold(hold, f, pitch, scale, out);
  if (within(out, hx, hy, reach)) return true;
  onHold(hold, f, TOE_RISE, scale, out);
  if (!within(out, hx, hy, reach)) return false;
  let lo = Math.min(pitch, 0);
  let hi = TOE_RISE;
  for (let k = 0; k < 8; k++) {
    const mid = (lo + hi) / 2;
    onHold(hold, f, mid, scale, out);
    if (within(out, hx, hy, reach)) hi = mid;
    else lo = mid;
  }
  onHold(hold, f, hi, scale, out);
  return hi >= TOE_STEP;
}

/**
 * Plants a foot where `foot` (hip frame) has it, its shoe facing `yaw`, on ground at height `y` sloping by `slope` along
 * the shoe (what the foot came down on as it was drawn: the ground under it is set after, with ground()).
 */
export function plant(hold: Foothold, f: HipFrame, foot: FootTarget, yaw: number, scale: number, y: number, slope: number): void {
  rolledOn(foot.pitch - slope, slope, scale);
  hold.x = f.x + f.c * foot.x + f.s * foot.z - Math.sin(yaw) * rolled.z;
  hold.z = f.z - f.s * foot.x + f.c * foot.z - Math.cos(yaw) * rolled.z;
  hold.y = y;
  hold.slope = slope;
  hold.flat = false;
  hold.yaw = yaw;
  hold.down = true;
  hold.step = false;
  hold.ox = hold.oy = hold.oz = hold.op = hold.oyaw = 0;
  hold.done = 1;
  hold.lift = 0;
}

/**
 * Lifts a planted foot drawn at `held` (hip frame) off its hold. Swinging with the gait (`step` false), `foot` is where
 * the gait has its planted foot, and the difference is carried along the swing; stepping, `foot` is unused and the step
 * leaves from `held`, its sole lifted on an arc `arc` high.
 */
export function unplant(hold: Foothold, f: HipFrame, held: FootTarget, foot: FootTarget, step: boolean, arc: number): void {
  hold.down = false;
  hold.step = step;
  hold.done = 0;
  hold.lift = arc;
  if (step) {
    hold.ox = f.x + f.c * held.x + f.s * held.z;
    hold.oy = f.y + held.y;
    hold.oz = f.z - f.s * held.x + f.c * held.z;
    hold.op = held.pitch;
    hold.oyaw = hold.yaw;
    hold.sy = hold.y;
  } else {
    const dx = held.x - foot.x;
    const dz = held.z - foot.z;
    hold.ox = f.c * dx + f.s * dz;
    hold.oy = held.y - foot.y;
    hold.oz = -f.s * dx + f.c * dz;
    hold.op = held.pitch - foot.pitch;
    hold.oyaw = 0;
  }
}

/**
 * A foot in the air: the gait's foot `foot` (hip frame) eased in over `done` (no speed added as it leaves the ground or
 * as it lands) from where the step left the ground, or plus what is left of the difference the swing carries; the sole
 * lifted on a step's arc above the ground under it (`gy` above his, sloping by `gs`). Returns the shoe's yaw for the
 * gait's `yaw`.
 */
export function carry(hold: Foothold, f: HipFrame, foot: FootTarget, yaw: number, scale: number, gy = 0, gs = 0, uneven = false): number {
  const w = 1 - smoothstep(0, 1, hold.done);
  let turn = hold.oyaw;
  if (hold.step) {
    const wx = hold.ox - f.x;
    const wz = hold.oz - f.z;
    foot.x += (f.c * wx - f.s * wz - foot.x) * w;
    foot.y += (hold.oy - f.y - foot.y) * w;
    foot.z += (f.s * wx + f.c * wz - foot.z) * w;
    foot.pitch += (hold.op - foot.pitch) * w;
    turn = wrapAngle(hold.oyaw - yaw);
  } else {
    foot.x += (f.c * hold.ox - f.s * hold.oz) * w;
    foot.y += hold.oy * w;
    foot.z += (f.s * hold.ox + f.c * hold.oz) * w;
    foot.pitch += hold.op * w;
  }
  // The arc lifts the whole sole: a toe still pointed down from the stance would drag along the ground.
  // A step down a slope keeps above the ground it crosses, which is higher than where it is going.
  const floor = uneven && hold.step ? Math.max(gy, lerp(hold.sy - f.y, gy, 1 - w)) : gy;
  const low = soleLow(foot.y - floor, foot.pitch - gs, scale) - clearance(hold);
  if (low < 0) foot.y -= low;
  return yaw + turn * w;
}

/** How high a foot in the air keeps its sole off the ground on a step's arc (m). */
export function clearance(hold: Foothold): number {
  return hold.lift * Math.sin(Math.PI * hold.done);
}

/** The ball of the foot, which a planted foot pivots on, this far ahead of the ankle (m, height 1). */
const BALL = 0.11;

/** Turns a planted foot on its ball to face `yaw`. */
export function pivot(hold: Foothold, yaw: number, scale: number): void {
  const b = BALL * scale;
  hold.x += (Math.sin(hold.yaw) - Math.sin(yaw)) * b;
  hold.z += (Math.cos(hold.yaw) - Math.cos(yaw)) * b;
  hold.yaw = yaw;
}

/** The ground's height and slope under a planted foot (world height at (x, z), the slope along `yaw`, rad). */
export interface Ground {
  (x: number, z: number): number;
}

/**
 * Ground further than this above or below him (m, the most the simulation lets him step) is not what his foot stands on:
 * the face of a ramp or a ledge he cannot climb, the seabed beside a pier. A foot swung ahead over a 2 m ramp's face was
 * lifted onto its top, further than the leg reaches, and one beside the edge of a pier reached for the bottom.
 */
const GROUND_REACH = 0.55;
const near = (ground: Ground, x: number, z: number, y: number): number => {
  const g = ground(x, z);
  return Math.abs(g - y) > GROUND_REACH ? y : g;
};

/** Sets a planted foot's height and slope from the ground under its heel and toe. */
export function settle(hold: Foothold, ground: Ground, scale: number): void {
  const fx = Math.sin(hold.yaw);
  const fz = Math.cos(hold.yaw);
  const heel = SKELETON.heel * scale;
  const toe = SKELETON.toe * scale;
  const back = near(ground, hold.x - fx * heel, hold.z - fz * heel, hold.y);
  const front = near(ground, hold.x + fx * toe, hold.z + fz * toe, hold.y);
  if (Math.abs(front - back) > EDGE) {
    hold.slope = 0;
    hold.y = Math.max(back, front);
    return;
  }
  hold.slope = Math.atan2(front - back, heel + toe);
  hold.y = back + ((front - back) * heel) / (heel + toe);
}

/**
 * Ground rising or falling more than this (m) over a shoe's length is a step (a kerb), not a slope: a foot over it is
 * level at the height of its higher side. Taken for a slope, a foot swinging over a kerb's edge was tilted 30 degrees
 * and its toe went 8 cm into the kerb.
 */
const EDGE = 0.08;

/** How fast a foot in the air follows the ground under where the gait has it (1/s). */
const GROUND_EASE = 20;

/**
 * Eases the height and slope of the ground under the gait's foot `foot` (hip frame, shoe facing `yaw`) for a foot in the
 * air; `snap` sets them at once.
 */
export function overGround(hold: Foothold, f: HipFrame, foot: FootTarget, yaw: number, ground: Ground, scale: number, dt: number, snap: boolean): void {
  const wx = f.x + f.c * foot.x + f.s * foot.z;
  const wz = f.z - f.s * foot.x + f.c * foot.z;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const heel = SKELETON.heel * scale;
  const toe = SKELETON.toe * scale;
  const back = near(ground, wx - fx * heel, wz - fz * heel, f.y);
  const front = near(ground, wx + fx * toe, wz + fz * toe, f.y);
  const edge = Math.abs(front - back) > EDGE;
  const y = edge ? Math.max(back, front) : back + ((front - back) * heel) / (heel + toe);
  const slope = edge ? 0 : Math.atan2(front - back, heel + toe);
  // (Never into ground that rises under it: up onto a kerb it is lifted at once, and only eased down off one.)
  hold.gy = snap ? y : Math.max(y, damp(hold.gy, y, GROUND_EASE, dt));
  hold.gs = snap ? slope : damp(hold.gs, slope, GROUND_EASE, dt);
}

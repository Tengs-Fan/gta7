// An open pot, a bench and the bowl in a diner's palm. The targets are expressed in the same
// coordinates as the shop furniture, then solved on the actual shoulders of each scanned body.
import { Matrix4, Vector3 } from 'three';
import { smoothstep } from '../../core/math';
import type { PedBrain } from '../../sim/brains';
import type { Character } from '../../sim/entities';
import { NOODLES } from '../../world/country/lanternLane';
import { CUP_RACK, ELM_COFFEE, ELM_COOK, ELM_POT, ELM_RADIO, ELM_TECH } from '../../world/eastElm';
import type { Act, Body } from './body';
import { CUP, LADLE } from './carry';
import { GRASP, gripAt, HAND } from './hands';
import { ARMS } from './rig';

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
export const CUP_GRIP = gripAt(1, new Vector3(), Z, Y, HAND.cup);
const TOOL = gripAt(1, new Vector3(), Z, Y, HAND.grip);
const BOWL = gripAt(0, new Vector3(0, -0.049, -0.025), Z, X, HAND.open, undefined, GRASP.along, 0.017);
export const CUP_BASE = gripAt(0, new Vector3(0, -CUP.held, -0.012), Z, X, HAND.open, undefined, GRASP.along, 0.013);
const STEADY = gripAt(0, new Vector3(), Z, new Vector3(-1, 0, 0), HAND.open, undefined, GRASP.along, 0.015);

export function elmAtWork(c: Character): boolean {
  const b = c.brain;
  return !!b?.elmJob && b.phase === 1 && (b.mode === 'browse' || b.mode === 'chat') && c.state === 'normal' && c.staggerTimer <= 0;
}

export class ElmHands {
  readonly right = new Matrix4();
  readonly left = new Matrix4();
  private readonly frame = new Matrix4();
  private readonly place = new Vector3();
  private readonly pole = new Vector3();
  private readonly axis = new Vector3();
  private readonly tip = new Vector3();
  private readonly side = new Vector3();
  private readonly ahead = new Vector3();
  private readonly lips = new Vector3();
  private readonly toolX = new Vector3();
  private readonly toolZ = new Vector3();

  /** Jo stirs in a circle, lifting a little at the far side. The technician checks the set between turns of the driver. */
  work(c: Character, body: Body, time: number, pause: number): void {
    const b = c.brain!;
    const cook = b.elmJob === 'cook';
    const spot = cook ? ELM_COOK : ELM_TECH;
    const object = cook ? ELM_POT : ELM_RADIO;
    const yaw = b.windowCook ? Math.PI : b.spotYaw - spot.yaw;
    const { tip, place, pole, axis, side, ahead, frame } = this;
    side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    ahead.set(Math.sin(yaw), 0, Math.cos(yaw));
    if (b.windowCook) tip.set(NOODLES.kettle.x, NOODLES.top + NOODLES.kettle.broth, NOODLES.kettle.z);
    else tip.set(b.spotX, c.pos.y + object.y, b.spotZ).addScaledVector(side, object.x - spot.x).addScaledVector(ahead, object.z - spot.z);
    const turn = time * (cook ? 2.7 : 7.4);
    const glance = smoothstep(0.61, 0.87, Math.sin(time * 1.3));
    if (cook) {
      // Leave the ladle leaning against the rim when Jo turns to a customer.
      const stir = 1 - smoothstep(0, 0.6, pause);
      tip.addScaledVector(side, (0.085 * Math.cos(turn) - 0.05) * stir).addScaledVector(ahead, 0.09 * Math.sin(turn) * stir);
      tip.y -= 0.147 - (0.101 + 0.026 * Math.cos(turn)) * stir;
      axis.copy(side).multiplyScalar(-0.815).addScaledVector(ahead, b.windowCook ? -0.42 : 0.25).addScaledVector(Y, 0.605).normalize();
    } else {
      tip.addScaledVector(ahead, 0.062 * glance);
      tip.y += 0.11 * glance;
      axis.copy(ahead).multiplyScalar(0.53).addScaledVector(side, 0.18).addScaledVector(Y, 0.96).normalize();
    }
    const length = cook ? LADLE : 0.177;
    place.copy(tip).addScaledVector(axis, length);
    // Orient the grip about the shaft, keeping the fingers forward as he twists it.
    const angle = b.spotYaw + (cook ? 0 : 0.58 * Math.sin(turn) * (1 - glance));
    this.toolAngle(angle);
    pole.set(-Math.cos(c.heading), -1.2, Math.sin(c.heading));
    const weight = cook ? 1 - smoothstep(0.38, 1, pause) : 1;
    frame.setPosition(place);
    if (weight > 0) body.hold(1, frame, TOOL, pole, weight);
    if (weight < 1) this.right.copy(frame);
    else body.carried(1, TOOL, this.right);
    if (!cook) {
      // Steady the far edge on the green mat.
      place.copy(tip).addScaledVector(side, -0.17).addScaledVector(ahead, 0.115);
      place.y = c.pos.y + 0.9;
      pole.set(Math.cos(c.heading), -1.2, -Math.sin(c.heading));
      body.hold(0, frame.makeRotationY(c.heading).setPosition(place), STEADY, pole);
    }
  }

  /** Look down for the handoff. The cook shifts her weight towards the rail with both feet planted. */
  prepareCoffee(c: Character, act: Act, order: NonNullable<PedBrain['coffee']>): void {
    const t = order.elapsed;
    const receive = smoothstep(0.1, 0.64, t) * (1 - smoothstep(1.94, 2.52, t));
    act.look.y -= 0.62 * receive;
    act.look.normalize();
    act.gaze = 1;
    if (c === order.cook) {
      const reach = smoothstep(0.16, 0.71, t) * (1 - smoothstep(1.16, ELM_COFFEE.take, t));
      act.lunge = reach * 0.109;
      act.crouch = reach * 0.083;
    }
  }

  /** One upright cup, supported from below until the guest closes their right hand around it. */
  coffee(c: Character, body: Body, order: NonNullable<PedBrain['coffee']>): void {
    const { frame, place, pole, ahead, side } = this;
    const { cook, guest, elapsed: t } = order;
    const station = cook.brain!;
    const angle = station.spotYaw - ELM_COOK.yaw;
    const jo = c === cook;
    side.set(Math.cos(angle), 0, -Math.sin(angle));
    ahead.set(Math.sin(angle), 0, Math.cos(angle));
    // Slide clear of the rails before lifting. The top of the cup stays level.
    const slide = smoothstep(0.74, 1.08, t);
    const lift = smoothstep(1, 1.55, t);
    const x = CUP_RACK.x - ELM_COOK.x, z = CUP_RACK.z - ELM_COOK.z;
    place.set(station.spotX, cook.pos.y + CUP_RACK.y + CUP.held + 0.102 * lift + 0.032 * Math.sin(Math.PI * lift), station.spotZ)
      .addScaledVector(side, x + (0.211 - x) * lift).addScaledVector(ahead, z + 0.106 * slide + (0.33 - z) * lift);
    frame.makeRotationY(jo ? angle + 0.95 - 0.82 * lift : guest.heading).setPosition(place);
    pole.copy(side).addScaledVector(Y, -1.24);
    if (jo) {
      const holding = smoothstep(0.23, 0.72, t) * (1 - smoothstep(ELM_COFFEE.take, 2.62, t));
      body.hold(0, frame, CUP_BASE, pole, holding);
      this.left.copy(frame);
    } else {
      const reaching = smoothstep(0.96, 1.71, t) * (1 - smoothstep(2.01, ELM_COFFEE.finish, t));
      body.hold(1, frame, CUP_GRIP, pole, reaching);
    }
  }

  /** Left palm under the bowl. Between lines, the right hand dips and raises a spoonful to the lips. */
  eat(c: Character, body: Body, time: number, pause: number): void {
    const { pole, frame, place, side, ahead, axis, tip } = this;
    const s = c.appearance.height;
    const t = (time + c.id * 1.49) % 5.9;
    const bite = (1 - pause) * smoothstep(0.38, 1.25, t) * (1 - smoothstep(1.75, 2.67, t));
    const dip = smoothstep(0, 0.26, t) * (1 - smoothstep(0.36, 0.63, t));
    side.set(Math.cos(c.heading), 0, -Math.sin(c.heading));
    ahead.set(Math.sin(c.heading), 0, Math.cos(c.heading));
    place.copy(body.p[ARMS[0]]!).addScaledVector(side, -0.137 * s).addScaledVector(ahead, 0.348 * s);
    place.y += (-0.293 + 0.065 * bite) * s;
    pole.copy(side).addScaledVector(Y, -1.1);
    body.hold(0, frame.makeRotationY(c.heading).setPosition(place), BOWL, pole);
    body.carried(0, BOWL, this.left);
    tip.setFromMatrixPosition(this.left).addScaledVector(side, -0.052).addScaledVector(Y, 0.069 - dip * 0.032);
    body.lips(this.lips).addScaledVector(ahead, 0.058);
    tip.lerp(this.lips, bite).addScaledVector(ahead, 0.086 * Math.sin(Math.PI * bite));
    axis.copy(side).multiplyScalar(-0.87).addScaledVector(Y, 0.72 - 0.81 * bite).addScaledVector(ahead, -0.12 + 0.67 * bite).normalize();
    place.copy(tip).addScaledVector(axis, 0.122);
    this.toolAngle(c.heading);
    pole.copy(side).negate().addScaledVector(Y, -1.3);
    body.hold(1, frame.setPosition(place), TOOL, pole);
    body.carried(1, TOOL, this.right);
  }

  private toolAngle(angle: number): void {
    this.toolZ.set(Math.sin(angle), 0, Math.cos(angle));
    this.toolX.crossVectors(this.axis, this.toolZ).normalize();
    this.toolZ.crossVectors(this.toolX, this.axis);
    this.frame.makeBasis(this.toolX, this.axis, this.toolZ);
  }
}

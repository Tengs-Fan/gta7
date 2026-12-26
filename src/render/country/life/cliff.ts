import * as THREE from 'three';
import { TAU, type V3 } from '../../../core/math';
import type { ViewState } from '../../../sim/viewState';
import { crownGround, RAM_LEDGE } from '../../../world/country/crown';
import type { WindUniforms } from '../../props';
import { ledgeMeadow } from './ledge';
import { bighornStride, BighornModel } from './bighorn';
import { Bighorns, type Sheep, type Visitor } from './herd';

class GrazingSheep {
  readonly model: BighornModel;
  private readonly feet: [number, number, number, number] = [0, 0, 0, 0];
  private phase = 0;

  constructor(private readonly sheep: Sheep, private readonly ram: boolean) {
    this.model = new BighornModel(ram, sheep.scale < 1);
    this.model.group.scale.setScalar(sheep.scale);
  }

  draw(dt: number, time: number): void {
    const { pos, yaw, scale, graze, look, alert } = this.sheep;
    const speed = this.sheep.speed / scale;
    const { group, stance } = this.model;
    group.position.copy(pos);
    group.rotation.y = yaw;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const feet = this.feet;
    // The model expects the slope and the four contacts in its own space.
    for (let i = 0; i < 4; i++) {
      const f = stance[i]!;
      const x = pos.x + scale * (f.x * cos + f.z * sin);
      const z = pos.z + scale * (f.z * cos - f.x * sin);
      feet[i] = (crownGround(x, z) - pos.y) / scale;
    }
    const pitch = Math.atan2(feet[0] + feet[1] - feet[2] - feet[3], 2 * (stance[0]!.z - stance[2]!.z));
    const roll = Math.atan2(feet[1] + feet[3] - feet[0] - feet[2], 2 * (stance[1]!.x + stance[3]!.x));
    this.phase = (this.phase + TAU * dt * speed / bighornStride(speed, this.ram)) % TAU;
    this.model.pose({ time, phase: this.phase, speed, pitch, roll, feet, graze, look, alert });
  }
}

/** The lookout follows the ram's body, independent of the position of his head while feeding. */
export class CliffView {
  readonly group = new THREE.Group();
  readonly herd = new Bighorns();
  private readonly actors = this.herd.family.map((sheep, i) => new GrazingSheep(sheep, i === 0));
  private readonly visitors: Visitor[] = [];
  private readonly meadow: ReturnType<typeof ledgeMeadow>;
  private time = 0;

  constructor(wind: WindUniforms) {
    this.group.name = 'opal-bighorns';
    this.meadow = ledgeMeadow(wind);
    this.group.add(this.meadow);
    for (const actor of this.actors) {
      this.group.add(actor.model.group);
      actor.draw(0, 0);
    }
  }

  update(dt: number, camera: V3, sim: ViewState | null): void {
    // No animation work from town. The telescope and a camera over the ledge
    // can both be well away from the player, so use the eye here.
    const near = Math.abs(camera.x - RAM_LEDGE.x) < 270 && Math.abs(camera.z - RAM_LEDGE.z) < 270;
    this.group.visible = near || sim?.interactions.lookout === 'opal';
    if (!this.group.visible) return;

    let n = 0;
    if (sim) for (const visitor of sim.players) {
      const c = visitor.character, p = visitor.pos();
      const v = this.visitors[n] ??= { x: 0, y: 0, z: 0, shot: false, horn: false };
      v.x = p.x;
      v.y = p.y;
      v.z = p.z;
      v.shot = c.shotTimer > 0;
      v.horn = !!c.vehicle?.horn;
      n++;
    }
    this.visitors.length = n;
    this.herd.update(dt, this.visitors);
    this.time += dt;
    for (const [i, actor] of this.actors.entries()) actor.draw(dt, this.time + 4.1 * i);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.meadow.geometry.dispose();
    this.meadow.material.dispose();
    for (const actor of this.actors) actor.model.dispose();
  }
}

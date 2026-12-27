// Kingfisher and her stops share the same pose as the passenger camera and
// the hull in the simulation. Approaching on foot, the blade names the next port.
import * as THREE from 'three';
import { smoothstep } from '../core/math';
import { Rng } from '../core/rng';
import type { CoastalFerryJob } from '../sim/activities/coastalFerry';
import { randomAppearance } from '../sim/appearance';
import { Character } from '../sim/entities';
import { FERRY_RAMP } from '../world/coastalFerry';
import { HOP_DECK, HOP_DWELL, HOP_HALF_LENGTH, HOP_HALF_WIDTH, HOP_LEGS, HOP_STOPS, hopAt } from '../world/harbourHop';
import type { StaticWorld } from '../world/staticWorld';
import { prism } from './city/rooftops';
import { boxC } from './country/parts';
import type { Effects } from './effects';
import { ferryFrame, type FerryCamera } from './ferryCamera';
import { GeoBuilder, type RGB } from './geo';
import { makeKingfisher } from './kingfisher';
import { hopSigns } from './kingfisherArt';
import { seaHeightAt, type SeaWaveUniforms } from './sea';

const navy: RGB = [0.013, 0.046, 0.076], gold: RGB = [1, 0.59, 0.047], teal: RGB = [0.009, 0.28, 0.29];

function stopBlade(i: number, structure: THREE.Material, letters: THREE.Material, ground: number) {
  const { x, z, frame } = HOP_STOPS[i]!;
  const g = new GeoBuilder(true);
  const paint = new GeoBuilder();
  prism(g, -1.24, -3.85, 0.17, 0.15, 0, 0.2, 8, navy);
  prism(g, -1.24, -3.85, 0.077, 0.077, 0.2, 2.8, 8, teal);
  for (const h of [0.24, 0.44, 1.1, 2.8]) prism(g, -1.24, -3.85, 0.09, 0.09, h, h + 0.08, 8, gold);
  boxC(g, -1.72, 1.22, -3.92, -0.76, 2.76, -3.78, navy, true);
  for (const s of [-1, 1]) {
    const u = -1.24 - s * 0.46, v = -1.24 + s * 0.46, a = -3.85 + s * 0.075;
    const l = (i + 0.007) / 3, r = (i + 0.993) / 3;
    paint.quad(u, 1.25, a, v, 1.25, a, v, 2.73, a, u, 2.73, a, [l, 0.005, r, 0.005, r, 0.995, l, 0.995]);
  }
  // A non-slip strip and two rubber rubbing pads either side of the door.
  for (const s of [-1, 1]) {
    const a = 0.55 + s * 1.67;
    boxC(g, a - 0.148, -1.18, -2.55, a + 0.148, -0.08, -2.35, navy);
    boxC(g, a - 0.15, -0.29, -2.56, a + 0.15, -0.22, -2.344, gold);
  }
  g.flat(-0.6, -3.03, 1.7, -2.56, 0.013, { kind: 'unit' }, gold);
  for (let u = -0.51; u < 1.61; u += 0.231) g.flat(u, -3, u + 0.088, -2.59, 0.016, { kind: 'unit' }, navy);
  const root = new THREE.Group();
  root.name = 'Hop gate ' + i;
  root.position.set(x, ground, z);
  root.rotation.y = frame.rot;
  const metal = new THREE.Mesh(g.build(), structure);
  metal.castShadow = metal.receiveShadow = true;
  root.add(metal, new THREE.Mesh(paint.build(), letters));
  return root;
}

// Render-only travellers, as on a streetcar. The right-hand steering position
// leaves an open centre aisle and a clear route between the sliding doors.
function riders() {
  const rng = new Rng(0x4f56);
  return [[-0.82, 1.88, 0], [0.94, 0.65, 1.1], [-0.94, -1.66, -1.71], [0.98, -1.5, 1.88]].map(([x, z, yaw], i) => {
    const a = randomAppearance(rng, 'civilian');
    if (!i) Object.assign(a, { shirt: 0x126571, pants: 0x162431, hat: 0x0a3b4f, height: 1.02, wear: 'shirt' });
    const c = new Character(0x3fffffe0 + i, 'civilian', 0, 0, 0, a);
    c.owner = 'ped';
    const steps = { soles: [new THREE.Vector3(), new THREE.Vector3()] as const, weight: 1 };
    return { c, x: x!, z: z!, yaw: yaw!, steps };
  });
}

export class HarbourHopView {
  readonly group = new THREE.Group();
  private readonly boat = makeKingfisher();
  private readonly sheet = hopSigns();
  private readonly letters = new THREE.MeshStandardMaterial({ map: this.sheet, emissiveMap: this.sheet, emissive: 0xffdfbd });
  private readonly structure = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.69 });
  private readonly stops: THREE.Group[];
  private readonly plank: THREE.Mesh;
  private readonly float = { id: -17, pos: new THREE.Vector3(), vel: { x: 0, z: 0 }, halfW: HOP_HALF_WIDTH, halfL: HOP_HALF_LENGTH, heading: 0 };
  private readonly people: Character[] = [];
  private readonly crew = riders();
  readonly feet = new Map(this.crew.map(({ c, steps }) => [c, steps]));
  readonly pilot = this.crew[0]!.c;
  readonly helm = [new THREE.Vector3(), new THREE.Vector3()] as const;

  constructor(world: StaticWorld) {
    this.group.name = 'Harbour Hop';
    this.stops = HOP_STOPS.map(({ board }, i) => stopBlade(i, this.structure, this.letters, world.groundHeight(board.x, board.z)));
    this.group.add(...this.stops, this.boat.group);
    const g = new GeoBuilder(true);
    boxC(g, -0.96, -0.055, -0.52, 0, 0, 0.52, [0.37, 0.4, 0.41], true);
    for (const s of [-0.51, 0.444]) g.flat(-0.96, s, 0, s + 0.06, 0.005, { kind: 'unit' }, gold);
    this.plank = new THREE.Mesh(g.build(), this.structure);
    this.plank.position.set(-1.91, HOP_DECK + 0.018, -0.55);
    this.boat.group.add(this.plank);
    this.group.visible = false;
  }

  sync(time: number, epoch: number | undefined, job: CoastalFerryJob | null, ctl: FerryCamera, eye: THREE.Vector3,
    night: number, sea: SeaWaveUniforms, fx: Effects, spray: boolean, dt: number): void {
    const ship = this.boat.group;
    // A single broad check before any timetable or wave sampling.
    this.group.visible = eye.x < -2970 && eye.z > -500 && eye.z < 1300;
    if (!this.group.visible) return;
    for (const stop of this.stops) stop.visible = stop.position.distanceToSquared(eye) < 200 ** 2;
    this.letters.emissiveIntensity = 0.08 + 0.63 * night;
    ship.visible = false;
    if (epoch === undefined) return;
    const { pose, index, elapsed } = job ?? hopAt(time - epoch);
    const { x, z, y, speed, heading } = pose;
    ship.visible = (eye.x - x) ** 2 + (eye.z - z) ** 2 < 620 ** 2;
    if (!ship.visible) return;
    if (job) {
      ship.position.copy(ctl.frame.position);
      ship.quaternion.copy(ctl.frame.quaternion);
    } else ferryFrame(ship, pose, false, sea, true);
    this.boat.lights(night);
    const { from, to, duration } = HOP_LEGS[index]!;
    const opening = elapsed < 0 ? HOP_DWELL - FERRY_RAMP + elapsed : FERRY_RAMP - Math.min(elapsed, duration - elapsed);
    const extension = smoothstep(0.18, 2.45, opening);
    this.plank.visible = extension > 0;
    if (this.plank.visible) {
      const gate = this.stops[elapsed < FERRY_RAMP ? from : to]!;
      this.plank.scale.x = extension;
      this.plank.rotation.z = Math.atan((ship.position.y + HOP_DECK - gate.position.y) / 0.96);
    }
    if (speed < 0.5) return;
    const f = this.float;
    f.heading = heading;
    f.vel.x = Math.sin(heading) * speed;
    f.vel.z = Math.cos(heading) * speed;
    f.pos.copy(ship.position);
    const near = spray && ship.position.distanceToSquared(eye) < 125 ** 2;
    fx.boatWake(f, near ? y + seaHeightAt(sea, x, z) : y, near ? dt : 0);
  }

  passengers(crowd: readonly Character[], eye: THREE.Vector3): readonly Character[] {
    const ship = this.boat.group;
    if (!this.group.visible || !ship.visible || ship.position.distanceToSquared(eye) > 82 ** 2) return crowd;
    this.people.length = 0;
    this.people.push(...crowd);
    for (const { c, x, z, yaw, steps } of this.crew) {
      for (const i of [0, 1] as const) {
        const s = i === 0 ? 1 : -1;
        steps.soles[i].set(x + s * 0.125 * Math.cos(yaw), HOP_DECK + 0.004, z - s * 0.125 * Math.sin(yaw))
          .applyQuaternion(ship.quaternion).add(ship.position);
      }
      const [a, b] = steps.soles;
      c.pos.x = (a.x + b.x) / 2;
      c.pos.y = (a.y + b.y) / 2;
      c.pos.z = (a.z + b.z) / 2;
      c.heading = ship.rotation.y + yaw;
      this.people.push(c);
    }
    for (const i of [0, 1] as const) {
      this.helm[i].set(-0.82 + (i ? -0.214 : 0.214), 2.33, 2.29).applyQuaternion(ship.quaternion).add(ship.position);
    }
    return this.people;
  }

  dispose(): void {
    const materials = new Set<THREE.MeshStandardMaterial>();
    this.group.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        materials.add(obj.material);
      }
    });
    for (const m of materials) {
      m.map?.dispose();
      m.dispose();
    }
  }
}

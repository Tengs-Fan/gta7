// Both timetable and ticket use the same vessel. Only the terminals stay
// in the scene in multiplayer. All four models share one painted sheet.
import * as THREE from 'three';
import { smoothstep } from '../core/math';
import type { CoastalFerryJob } from '../sim/activities/coastalFerry';
import { COASTAL_LEGS, COASTAL_STOPS, FERRY_DECK, FERRY_DWELL, FERRY_RAMP, soundlineAt } from '../world/coastalFerry';
import { FERRY_SIGN, GATE_POST, VALLEY_APPROACH, VALLEY_PIER, WHARF_EDGE, ferryRails, landing } from '../world/ferryTerminals';
import { bar } from './city/promenade';
import { prism } from './city/rooftops';
import type { Effects } from './effects';
import { ferryFrame, type FerryCamera } from './ferryCamera';
import { GeoBuilder } from './geo';
import {
  AQUA, DARK, GLOW, GOLD, NAVY, PONTOON, TIMBER, WHITE, Yard, box, buildKittiwake, rail,
} from './kittiwake';
import { seaHeightAt, type SeaWaveUniforms } from './sea';
import { DESTINATIONS, panel, soundlinePaint } from './soundlinePaint';

const SIDES = [-1, 1] as const;

function ticketPost({ steel: g, light, paint }: Yard, gate: number, from: number, to: number): void {
  const { x, z } = GATE_POST;
  for (const s of SIDES) {
    const u = gate + x * s;
    box(g, u, 1.64, z, 0.199, 3.26, 0.23, NAVY);
    box(g, u, 0.11, z, 0.36, 0.22, 0.42, DARK);
    box(g, u, 0.4, z, 0.214, 0.062, 0.248, GOLD);
    box(g, u, 1.94, z, 0.212, 0.94, 0.243, AQUA);
    for (const end of SIDES) {
      bar(g, [u, 2.16, z], [u, 2.88, z + end * 0.86], 0.078, NAVY);
      box(g, u, 2.85, z + end * 0.45, 0.144, 0.103, 1, WHITE);
    }
  }
  const reader = gate + x;
  box(g, reader, 1.09, z, 0.584, 0.8, 0.42, NAVY);
  box(g, reader, 1.49, z, 0.61, 0.05, 0.45, GOLD);
  panel(paint, 'ticket', reader, 1.19, z - 0.218, 0, -1, 0.53, 0.424);
  box(light, reader, 0.89, z - 0.218, 0.194, 0.038, 0.025, [0.14, 1.86, 1.48]);
  box(g, gate, 2.968, z, 5.92, 0.17, 2.07, WHITE);
  box(g, gate, 3.075, z, 6.06, 0.076, 2.13, AQUA);
  box(light, gate, 2.879, z, 3.45, 0.019, 0.175, GLOW);
  for (const d of SIDES) {
    // The way in names the destination, the way off names the wharf.
    box(g, gate, 3.241, z + d * 1.01, 5.93, 0.715, 0.14, NAVY);
    box(g, gate, 3.616, z + d * 1.01, 5.98, 0.043, 0.19, GOLD);
    panel(paint, DESTINATIONS[d < 0 ? to : from]!, gate, 3.24, z + d * 1.088, 0, d, 5.77, 0.68);
  }
  // Painted passenger lanes and a dotted safety strip.
  for (const s of SIDES) box(g, gate + s * 1.82, 0.014, z, 0.073, 0.02, 3.88, WHITE);
  for (let i = -9; i <= 9; i++) box(g, gate + i * 0.248, 0.018, -5.31, 0.184, 0.022, 0.23, GOLD);
}

/** The trestle has paired piles, cross braces and downlights inset in
 * the inside faces of the posts. Leave the walking line through it clear. */
function trestle({ steel: g, paint, light }: Yard): void {
  const pier = VALLEY_PIER, w = pier.half - 0.11;
  for (const s of SIDES) {
    const x = w * s;
    box(g, x, -0.33, -30, 0.18, 0.24, 28, TIMBER);
    box(g, x - s * 0.15, 0.019, -30, 0.087, 0.021, 27.97, WHITE);
    for (let i = 0; i < 5; i++) {
      const z = pier.tail + 1 + 6.42 * i;
      prism(g, x, z, 0.193, 0.171, -7, 1.23, 8, TIMBER);
      prism(g, x, z, 0.185, 0.182, 1.16, 1.29, 8, NAVY);
      prism(light, x, z, 0.105, 0.097, 1.29, 1.4, 8, GLOW);
      prism(g, x, z, 0.178, 0.082, 1.4, 1.48, 8, NAVY);
      if (i) bar(g, [x, -0.44, z], [x, -2.5, z - 6.42], 0.11, TIMBER);
    }
  }
  const { x, z } = FERRY_SIGN;
  box(g, x, 1.19, z, 0.17, 2.79, 0.18, TIMBER);
  for (const s of SIDES) {
    box(g, x, 2.2, z + s * 0.13, 2.62, 0.934, 0.145, NAVY);
    panel(paint, 'way', x, 2.21, z + s * 0.213, 0, s, 2.54, 0.872);
  }
  box(g, x, 2.686, z, 2.698, 0.065, 0.48, GOLD);

  // Low reflective trail stakes leave the way visible after sunset.
  const wharf = COASTAL_STOPS[1];
  for (let i = 2; i < VALLEY_APPROACH.length - 2; i += 2) {
    const u = VALLEY_APPROACH[i]! - wharf.x - 2.73, v = VALLEY_APPROACH[i + 1]! - wharf.z;
    box(g, u, 0.14, v, 0.148, 0.77, 0.15, TIMBER);
    box(g, u, 0.46, v, 0.183, 0.184, 0.175, NAVY);
    box(light, u, 0.487, v, 0.189, 0.058, 0.179, GLOW);
    box(g, u, 0.56, v, 0.194, 0.04, 0.19, GOLD);
  }
}

function terminal(i: number): Yard {
  const yard = new Yard();
  const { steel: g, light } = yard;
  const { half } = landing(i);
  ferryRails(i, (x0, z0, x1, z1) => rail(g, x0, z0, x1, z1, 0, true));
  for (const { from, to, gate } of COASTAL_LEGS) if (from === i) ticketPost(yard, gate, from, to);
  if (i === 1) trestle(yard);
  for (const side of SIDES) {
    const x = side * (half - 0.32);
    // Striped rubbing piles with a cap above a steel loop and an inset light.
    prism(g, x, WHARF_EDGE, 0.197, 0.197, -7, 1.42, 10, DARK);
    for (const y of [0.47, 0.84, 1.24]) prism(g, x, WHARF_EDGE, 0.204, 0.204, y, y + 0.13, 10, GOLD);
    prism(light, x, WHARF_EDGE, 0.167, 0.122, 1.42, 1.61, 8, GLOW);
    prism(g, x, WHARF_EDGE, 0.192, 0.15, 1.61, 1.68, 8, NAVY);
    box(g, x, 0.15, -5.1, 0.325, 0.3, 0.265, DARK);
    box(g, x, 0.34, -5.1, 0.527, 0.12, 0.299, GOLD);
  }
  return yard;
}

function boardingPlate(): GeoBuilder {
  const g = new GeoBuilder(true);
  box(g, 0.55, 0, 0, 1.1, 0.062, 2.14, DARK);
  for (const s of SIDES) box(g, 0.55, 0.035, s * 1.012, 1.1, 0.066, 0.1, GOLD);
  for (let i = 0; i < 8; i++) box(g, 0.08 + i * 0.133, 0.033, 0, 0.029, 0.019, 1.92, WHITE);
  return g;
}

export class CoastalFerryView {
  readonly group = new THREE.Group();
  private readonly sheet = soundlinePaint();
  private readonly steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.09 });
  private readonly paint = new THREE.MeshStandardMaterial({
    map: this.sheet, vertexColors: true, roughness: 0.5, emissiveMap: this.sheet, emissive: 0xffe5bf,
  });
  private readonly light = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly ship = this.model(buildKittiwake(), 'MV Kittiwake');
  private readonly lamps = this.ship.getObjectByName('MV Kittiwake-light')!;
  private readonly ramp = new THREE.Mesh(boardingPlate().build(), this.steel);
  private readonly stops = COASTAL_STOPS.map(({ name, frame }, i) => {
    const stop = this.model(terminal(i), name);
    stop.position.set(frame.x, landing(i).y, frame.z);
    stop.rotation.y = frame.rot;
    return stop;
  });
  private readonly float = { id: -11, pos: new THREE.Vector3(), vel: { x: 0, z: 0 }, halfW: 1.09, halfL: 11.91, heading: 0 };

  constructor() {
    this.group.name = 'soundline';
    this.ship.add(this.ramp);
    this.group.add(this.ship, ...this.stops);
    this.ship.visible = false;
  }

  private model(yard: Yard, name: string): THREE.Group {
    const root = new THREE.Group();
    root.name = name;
    for (const k of ['steel', 'paint', 'light'] as const) {
      const mesh = new THREE.Mesh(yard[k].build(), this[k]);
      mesh.name = name + '-' + k;
      mesh.castShadow = k === 'steel';
      mesh.receiveShadow = k !== 'light';
      root.add(mesh);
    }
    return root;
  }

  sync(time: number, epoch: number | undefined, job: CoastalFerryJob | null, ctl: FerryCamera, eye: THREE.Vector3,
    night: number, sea: SeaWaveUniforms, fx: Effects, spray: boolean, dt: number): void {
    this.paint.emissiveIntensity = 0.075 + 0.77 * night;
    this.light.color.setScalar(0.72 + 0.83 * night);
    for (const stop of this.stops) stop.visible = stop.position.distanceToSquared(eye) < 450 * 450;
    const { ship, ramp } = this;
    ship.visible = epoch !== undefined;
    if (epoch === undefined) return;
    const { pose, index, elapsed } = job ?? soundlineAt(time - epoch);
    const { x, y, z, heading, speed } = pose;
    ship.visible = (eye.x - x) ** 2 + (eye.z - z) ** 2 < 640 * 640;
    if (!ship.visible) return;
    const { from, to, duration } = COASTAL_LEGS[index]!;
    // The lamp fittings are symmetric. Swap red and green when the
    // double-ender reverses so the red lights stay on the port side.
    this.lamps.rotation.y = from > to ? Math.PI : 0;
    if (job) {
      ship.position.copy(ctl.frame.position);
      ship.quaternion.copy(ctl.frame.quaternion);
    } else ferryFrame(ship, pose, from > to, sea);

    // Slide the centre transfer plate to the appropriate shore. On an idle
    // sailing a negative elapsed time is the dwell before the next ticket.
    const opening = elapsed < 0 ? FERRY_DWELL - FERRY_RAMP + elapsed : FERRY_RAMP - Math.min(elapsed, duration - elapsed);
    const extension = smoothstep(0.2, 2.45, opening);
    ramp.visible = extension > 0;
    if (ramp.visible) {
      const side = (elapsed < FERRY_RAMP ? from : to) === 2 ? 1 : -1;
      ramp.position.set(3.74 * side, FERRY_DECK - 0.02, 0);
      ramp.rotation.set(0, side > 0 ? 0 : Math.PI, -0.155, 'YXZ');
      ramp.scale.x = extension;
    }
    if (speed < 0.5) return;
    const dx = Math.sin(heading), dz = Math.cos(heading);
    const f = this.float;
    f.heading = heading;
    f.vel.x = dx * speed;
    f.vel.z = dz * speed;
    const near = spray && ship.position.distanceToSquared(eye) < 145 * 145;
    for (const s of SIDES) {
      f.id = -12 + s;
      f.pos.set(x + dz * PONTOON * s, y, z - dx * PONTOON * s);
      const height = near ? y + seaHeightAt(sea, f.pos.x, f.pos.z) : y;
      fx.boatWake(f, height, near ? dt : 0);
    }
  }

  dispose(): void {
    this.group.traverse(part => { if (part instanceof THREE.Mesh) part.geometry.dispose(); });
    this.sheet.dispose();
    this.steel.dispose();
    this.paint.dispose();
    this.light.dispose();
  }
}

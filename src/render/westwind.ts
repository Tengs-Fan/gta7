// A single aircraft serves both coasts. Only the two stop signs stay behind.
import * as THREE from 'three';
import type { WestwindJob } from '../sim/activities/westwind';
import type { MissionCtx } from '../sim/missions/runner';
import { WATER_Y } from '../world/constants';
import { GANGWAY, WESTWIND, flightAt } from '../world/westwind';
import type { Effects } from './effects';
import { airframe, type FlightCamera } from './flightCamera';
import { buildFloatplane } from './floatplane';
import { GeoBuilder, type RGB } from './geo';
import { seaHeightAt, type SeaWaveUniforms } from './sea';
import { drawWestwindPoster } from './westwindArt';

const unit = { kind: 'unit' } as const;
const enamel: RGB = [0.011, 0.072, 0.084];
const orange: RGB = [0.91, 0.105, 0.015];
const brass: RGB = [0.58, 0.29, 0.064];
const ivory: RGB = [0.9, 0.78, 0.53];

/** The lightbox hangs outboard. The walking line under the wing stays clear. */
function boardingGate(i: number) {
  const p = WESTWIND[i]!;
  const gate = new THREE.Group();
  gate.position.set(p.x, p.deck, p.z + GANGWAY.apron);
  gate.name = 'Westwind Air • ' + p.name;
  const frame = new GeoBuilder(true);
  const paper = new GeoBuilder();
  const box = (color: RGB, x: number, y: number, z: number, w: number, h: number, d: number) =>
    frame.box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, { uv: unit, color, bottom: true });
  const x = i ? 9.35 : -14.7;
  box(enamel, x, -0.185, 0, 0.52, 0.34, 0.48);
  box(brass, x, 0.066, 0, 0.27, 0.13, 0.28);
  box(enamel, x, 0.41, 0, 0.14, 0.66, 0.14);
  box(brass, x, 0.605, 0, 0.185, 0.09, 0.185);
  box(enamel, x, 1.8, -0.39, 0.18, 2.27, 1.75);
  box(orange, x, 2.95, -0.39, 0.32, 0.068, 1.83);
  box(brass, x, 2.998, -0.39, 0.18, 0.03, 1.7);
  for (const sign of [-1, 1]) {
    paper.wall(x + sign * 0.095, -0.39 + sign * 0.81, x + sign * 0.095, -0.39 - sign * 0.81, 0.72, 2.88, unit);
    box(enamel, x, 1.8, -0.39 + sign * 0.85, 0.21, 2.25, 0.035);
    // Iron cleats at the mooring, with a line painted up to each one.
    const end = GANGWAY.x + sign * 2.68;
    box(enamel, end, 0.034, 0.18, 0.48, 0.068, 0.22);
    box(brass, end, 0.1, 0.18, 0.18, 0.09, 0.1);
    box(enamel, end, 0.166, 0.18, 0.53, 0.074, 0.106);
    box(ivory, end, 0.012, 0.82, 0.095, 0.012, 0.9);
    box(ivory, end - sign * 0.38, 0.012, 1.27, 0.85, 0.012, 0.095);
    // White walking lines down both sides of the timber spur, with red tips at the floats.
    const edge = GANGWAY.x + sign * (GANGWAY.halfWidth - 0.08);
    box(ivory, edge, 0.012, -2.8, 0.07, 0.012, 5.6);
    box(orange, edge, 0.012, -5.8, 0.07, 0.012, 0.4);
    for (let n = 0; n < 6; n++) box(n % 2 ? orange : ivory, GANGWAY.x + sign * (0.86 + n * 0.29), 0.012, 0.16, 0.29, 0.012, 0.22);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 1024;
  drawWestwindPoster(canvas.getContext('2d')!, i === 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const print = new THREE.MeshStandardMaterial({ map, roughness: 0.78, emissiveMap: map, emissive: 0xfff0df });
  const hardware = new THREE.Mesh(frame.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46 }));
  hardware.castShadow = hardware.receiveShadow = true;
  const poster = new THREE.Mesh(paper.build(), print);
  poster.receiveShadow = true;
  gate.add(hardware, poster);
  return {
    gate,
    print,
    dispose() {
      map.dispose();
      print.dispose();
      hardware.material.dispose();
      hardware.geometry.dispose();
      poster.geometry.dispose();
    },
  };
}

export class WestwindView {
  readonly group = new THREE.Group();
  private readonly model = buildFloatplane();
  private readonly gates = WESTWIND.map((_, i) => boardingGate(i));
  private readonly berths = WESTWIND.map((_, i) => flightAt(i, 0));
  private readonly float = { id: -7, pos: new THREE.Vector3(), vel: { x: 0, z: 0 }, halfW: 0.42, halfL: 3.35, heading: 0 };
  private aloft = false;

  constructor() {
    for (const { gate } of this.gates) this.group.add(gate);
    this.group.add(this.model.group);
    this.group.visible = false;
  }

  /** `lent`: where a job of the story has the plane, away from its berths. */
  sync(job: WestwindJob | null, lent: MissionCtx['plane'], ctl: FlightCamera, camera: THREE.Vector3, night: number, sea: SeaWaveUniforms, fx: Effects, spray: boolean, dt: number): void {
    if (!this.group.visible) return;
    let nearest = 0;
    let range = Infinity;
    this.gates.forEach(({ gate, print }, i) => {
      const d2 = gate.position.distanceToSquared(camera);
      gate.visible = d2 < 360 * 360;
      if (gate.visible) print.emissiveIntensity = 0.095 + night * 0.78;
      if (d2 < range) { nearest = i; range = d2; }
    });
    const plane = this.model.group;
    if (!job) {
      this.aloft = false;
      const berth = this.berths[nearest]!;
      plane.visible = range < 700 * 700 || (!!lent && Math.hypot(lent.x - camera.x, lent.z - camera.z) < 700);
      if (!plane.visible) return;
      airframe(plane, lent ? { ...berth, ...lent } : berth, sea);
      this.model.update(0, 0, night);
      return;
    }
    plane.visible = true;
    plane.position.copy(ctl.frame.position);
    plane.quaternion.copy(ctl.frame.quaternion);
    this.model.update(job.elapsed, job.pose.throttle, night, job.pose);
    const { x, y, z, speed, heading } = job.pose;
    const landed = y < WATER_Y + 0.26;
    if (spray && landed && speed > 2) {
      const dx = Math.sin(heading), dz = Math.cos(heading);
      const f = this.float;
      f.heading = heading;
      f.vel.x = dx * speed;
      f.vel.z = dz * speed;
      for (const s of [-1, 1]) {
        f.id = -7 + s;
        f.pos.set(x + dz * 1.36 * s, y, z - dx * 1.36 * s);
        const surface = WATER_Y + seaHeightAt(sea, f.pos.x, f.pos.z);
        fx.boatWake(f, surface, dt, s);
        if (this.aloft && dt > 0) fx.splash(f.pos.x, surface, f.pos.z, 'big');
      }
    }
    this.aloft = !landed;
  }

  dispose(): void {
    this.model.dispose();
    for (const g of this.gates) g.dispose();
  }
}

import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { CROSSING_SEC, ferryPose } from '../../sim/lastSailing';
import { WATER_Y } from '../../world/constants';
import type { BoatWakes } from '../boatWakes';
import { seaHeightAt, type SeaWaveUniforms } from '../sea';
import { buildJuniper, streamPennant } from './juniper';
import { JUNIPER_STERN_Z, juniperWash } from './juniperWash';

/** Only a memory of the last crossing. She fades away if you swim out to board her. */
export class JuniperView {
  readonly ship = buildJuniper();
  private readonly hull = (this.ship.getObjectByName('juniper-body') as THREE.Mesh).geometry;
  private readonly materials: THREE.Material[] = [];
  private readonly paint = new Set<THREE.Texture>();
  private readonly wash = juniperWash();

  constructor() {
    this.ship.name = 'mv-juniper';
    this.ship.visible = false;
    this.ship.add(this.wash.mesh);
    for (const part of this.ship.children) {
      if (!(part instanceof THREE.Mesh)) continue;
      const m = part.material;
      m.transparent = true;
      this.materials.push(m);
      if (m.map) this.paint.add(m.map);
    }
  }

  sync(t: number | undefined, eye: THREE.Vector3, sea: SeaWaveUniforms, wakes: BoatWakes): void {
    const { ship } = this;
    if (t === undefined) {
      ship.visible = false;
      return;
    }

    const { x, z, yaw, speed } = ferryPose(t);
    ship.position.set(x, WATER_Y, z);
    const opacity = smoothstep(0.25, 5, t) * (1 - smoothstep(CROSSING_SEC - 6, CROSSING_SEC, t))
      * smoothstep(24, 42, eye.distanceTo(ship.position));
    ship.visible = opacity > 0.001;
    if (!ship.visible) return;
    for (const m of this.materials) m.opacity = opacity;

    // Average the swell along the keel and across the beam. Local bow is +Z.
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const fore = seaHeightAt(sea, x + dx * 15, z + dz * 15);
    const aft = seaHeightAt(sea, x - dx * 15, z - dz * 15);
    const port = seaHeightAt(sea, x + dz * 5, z - dx * 5);
    const starboard = seaHeightAt(sea, x - dz * 5, z + dx * 5);
    // A slight heel to the outside of the turn, even on the sheltered
    // water here. The run of the bow wave lifts and settles the forefoot.
    const rate = (yaw - ferryPose(t - 0.25).yaw) * 4;
    const heel = 0.31 * speed * rate / 9.81;
    const rise = 0.044 * Math.sin(t * 1.85) + 0.019 * Math.sin(t * 3.63);
    ship.position.y += (fore + aft + port + starboard) * 0.25 + 0.5 * rise;
    ship.rotation.set((aft - fore - rise) / 30, yaw, (port - starboard) / 10 + heel, 'YXZ');
    streamPennant(this.hull, t, speed);
    this.wash.update(t, speed, sea, wakes.light);
    wakes.feed(-9, x + dx * JUNIPER_STERN_Z, z + dz * JUNIPER_STERN_Z, dx, dz, speed, 0.95 * opacity, 4.7);
  }

  dispose(): void {
    for (const m of this.materials) m.dispose();
    for (const map of this.paint) map.dispose();
    for (const part of this.ship.children) {
      if (part instanceof THREE.Mesh) part.geometry.dispose();
    }
  }
}

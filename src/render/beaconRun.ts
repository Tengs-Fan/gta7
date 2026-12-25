// Paired channel lights for the Cedar Pier night shift. One instanced draw for
// their steel floats and one for their lights.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BEACONS, BERTH, type BeaconJob } from '../sim/activities/beaconRun';
import { WATER_Y } from '../world/constants';
import { CEDAR_LANDING } from '../world/country/harbour';
import { seaHeightAt, type SeaUniforms } from './sea';

const spots = BEACONS.flatMap((g, index) => {
  const a = BEACONS[index - 1] ?? CEDAR_LANDING;
  const b = BEACONS[index + 1] ?? g;
  const n = Math.hypot(b.x - a.x, b.z - a.z);
  // The last pair marks the two ends of a little berth parallel to the slip.
  const dx = index === BERTH ? 0 : (b.z - a.z) * g.radius / n;
  const dz = index === BERTH ? 5 : (a.x - b.x) * g.radius / n;
  return [{ x: g.x - dx, z: g.z - dz }, { x: g.x + dx, z: g.z + dz }];
});

function floatBody(): THREE.BufferGeometry {
  const iron = 0x273945, orange = 0xe75419, white = 0xffefcc;
  const profile = [
    [0.6, -0.6, iron], [0.94, 0.12, iron], [0.92, 0.24, iron],
    [0.84, 0.29, orange], [0.82, 0.62, orange], [0.61, 0.8, orange],
    [0.44, 0.81, iron], [0.35, 1.13, iron], [0.35, 1.14, white],
    [0.29, 1.55, white], [0.29, 1.56, orange], [0.21, 1.97, orange],
    [0.42, 2, iron], [0.42, 2.13, iron], [0.24, 2.15, iron],
    [0.24, 2.77, iron], [0.4, 2.8, iron], [0.42, 2.9, iron], [0.06, 3.11, orange], [0, 3.12, iron],
  ] as const;
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 12);
  const colors = new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3), 3);
  const c = new THREE.Color();
  for (let i = 0; i < colors.count; i++) {
    c.setHex(profile[i % profile.length]![2]);
    colors.setXYZ(i, c.r, c.g, c.b);
  }
  geo.setAttribute('color', colors);
  return geo;
}

/** An emissive lens, soft corona and a pool of reflected colour at its foot.
 * The falloff is baked into the vertices. No texture or extra scene lights. */
function lamp(): THREE.BufferGeometry {
  const lens = new THREE.CylinderGeometry(0.34, 0.34, 0.61, 12).translate(0, 2.46, 0);
  lens.setAttribute('color', new THREE.BufferAttribute(new Float32Array(lens.getAttribute('position').count * 3).fill(2.4), 3));
  const glow = (gain: number) => {
    const g = new THREE.RingGeometry(0, 1, 20, 8);
    const p = g.getAttribute('position');
    const c = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) {
      const value = gain * (1 - Math.hypot(p.getX(i), p.getY(i))) ** 3;
      c.setXYZ(i, value, value, value);
    }
    g.setAttribute('color', c);
    return g;
  };
  const halo = glow(0.38).scale(3.2, 3.2, 1).translate(0, 2.46, 0.35);
  const pool = glow(0.14).rotateX(-Math.PI / 2).scale(2.7, 1, 6).translate(0, 0.1, 1.1);
  return mergeGeometries([lens, halo, pool], false)!;
}

export class BeaconLights {
  readonly body = new THREE.InstancedMesh(floatBody(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 }), 6);
  private readonly lights = new THREE.InstancedMesh(lamp(), new THREE.MeshBasicMaterial({
    vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  }), 6);
  private readonly pose = new THREE.Object3D();
  private readonly tint = new THREE.Color();

  constructor() {
    this.body.name = 'beaconFloats';
    this.lights.name = 'beaconLights';
    this.lights.material.forceSinglePass = true;
    this.body.frustumCulled = this.lights.frustumCulled = false;
    this.body.visible = false;
    this.lights.setColorAt(0, this.tint);
    this.body.add(this.lights);
  }

  sync(job: BeaconJob, time: number, sea: SeaUniforms | null): void {
    const { pos } = job.boat;
    // Keep the pair just checked until the next one, so the lights go green as the bow
    // crosses the threshold and remain visible while the boat sails between them.
    const from = Math.max(0, job.gate - 1);
    this.lights.count = this.body.count = 2 * (Math.min(BERTH, job.gate + 1) - from + 1);
    for (let i = 0; i < this.body.count; i++) {
      const { x, z } = spots[from * 2 + i]!;
      const gate = from + (i >> 1);
      const wave = time * 1.45 + x * 0.3;
      const p = this.pose;
      p.position.set(x, WATER_Y + seaHeightAt(sea, x, z), z);
      p.rotation.set(Math.sin(wave) * 0.045, Math.atan2(pos.x - x, pos.z - z), 0.04 * Math.cos(wave), 'YXZ');
      p.scale.setScalar(gate === BERTH ? 0.84 : 1.2);
      p.updateMatrix();
      this.body.setMatrixAt(i, p.matrix);
      this.lights.setMatrixAt(i, p.matrix);
      // Pulse the active pair together. The following pair holds a steady blue light.
      if (gate === job.gate) this.tint.setRGB(1, 0.44, 0.065).multiplyScalar(1.3 + 1.4 * (1 + Math.sin(time * 5)));
      else if (gate < job.gate) this.tint.setRGB(0.06, 1.5, 0.45);
      else this.tint.setRGB(0.07, 0.64, 1);
      this.lights.setColorAt(i, this.tint);
    }
    this.lights.instanceColor!.needsUpdate = true;
    this.body.instanceMatrix.needsUpdate = this.lights.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const part of [this.body, this.lights]) {
      part.geometry.dispose();
      part.material.dispose();
      part.dispose();
    }
  }
}

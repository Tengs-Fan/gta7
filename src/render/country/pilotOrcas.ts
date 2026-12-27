// The originals of the two animals in the Tideglass projection. A slow
// circuit of the shelf, with several breaths between the longer dives.
import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import type { ViewState } from '../../sim/viewState';
import { WATER_Y } from '../../world/constants';
import { HOP_HALF_LENGTH, hopAt } from '../../world/harbourHop';
import { seaHeightAt, type SeaUniforms } from '../sea';
import type { Camera, CountryView } from './index';
import { pilotSwimmer } from './pilotOrcaWater';

const LAP = 224;
const APPROACH = 2.1;
const RANGE = 325;
const course = new THREE.CatmullRomCurve3([
  [-3953, 481], [-3926, 451], [-3913, 407], [-3906, 371], [-3903, 337], [-3893, 316], [-3864, 318], [-3850, 355],
  [-3861, 407], [-3886, 460], [-3926, 507], [-3984, 541], [-4041, 552], [-4071, 535], [-4066, 511], [-4038, 510], [-3993, 500],
].map(([x, z]) => new THREE.Vector3(x, 0, z)), true);
course.arcLengthDivisions = 400;

// She draws level with the light, then turns north for the landing.
// The calf usually follows a beat behind but needs air more often.
const ADULT = [0, 10.4, 21, 46.7, 56.2, 66.5, 80.2, 108.3, 121.2, 133.7, 145, 171, 180.8, 192.7, 212];
const YOUNG = [0.68, 11.1, 20.3, 32.1, 47.4, 56.94, 65.7, 81.3, 95, 109.25, 120.5, 134.39, 145.6, 158, 170.4, 181.5, 193.9, 202, 212.7];

// Keep the last footprint until it disperses. Switching to the nearest
// breath halfway through a short dive would cut off the trailing foam.
function breathAge(t: number, breaths: number[]) {
  let age = Infinity;
  for (const b of breaths) age = Math.min(age, (t - b + LAP + APPROACH) % LAP - APPROACH);
  return age;
}

function sample(t: number, point: THREE.Vector3) {
  course.getPointAt((t + LAP) % LAP / LAP, point);
}

// A fast launch gives a much earlier warning than a swimmer. Leave the
// physics alone and pass beneath it, even when the boat stops on the track.
function clearance(sim: ViewState, x: number, z: number) {
  let safe = 1;
  if (sim.activities?.hopEpoch !== undefined) {
    const { pose: p } = hopAt(sim.time - sim.activities.hopEpoch);
    safe = smoothstep(6, 16 + 1.25 * p.speed, Math.hypot(x - p.x, z - p.z) - HOP_HALF_LENGTH);
  }
  for (const v of sim.vehicles) {
    if (v.spec.class !== 'boat' || v.removed) continue;
    safe = Math.min(safe, smoothstep(6, 16 + 1.25 * v.speed, Math.hypot(x - v.pos.x, z - v.pos.z) - v.halfL));
  }
  for (const player of sim.players) {
    const p = player.pos();
    if (p.y < WATER_Y + 4) safe = Math.min(safe, smoothstep(6, 14, Math.hypot(x - p.x, z - p.z)));
  }
  return safe;
}

function swimmer(group: THREE.Group, sea: SeaUniforms, calf: boolean) {
  const { body, wake, plume, size, swim, roll, blow, strength, wind, water, arch } = pilotSwimmer(sea, calf);
  group.add(body, wake, plume);
  const first = new THREE.Vector3(), last = new THREE.Vector3();
  const speed = course.getLength() / LAP;
  const cruise = calf ? 3.17 : 4.03;
  // Sample in metres, not spline segments. The heading and the signed
  // curvature also steer the flukes and curve the trail around the turn.
  function place(obj: THREE.Object3D, time: number) {
    const t = calf ? time - 1.34 - 0.39 * Math.cos(0.144 * time) : time;
    const p = obj.position;
    sample(t - 1, first);
    sample(t, p);
    sample(t + 1, last);
    const yaw = Math.atan2(last.x - first.x, last.z - first.z);
    obj.rotation.y = yaw;
    const x = Math.cos(yaw), z = -Math.sin(yaw);
    const curvature = ((first.x + last.x - 2 * p.x) * x + (first.z + last.z - 2 * p.z) * z) / (speed * speed);
    if (calf) {
      const side = 2.93 + 0.39 * Math.sin(0.28 * time);
      p.x -= side * x;
      p.z -= side * z;
    }
    return curvature;
  }

  return (sim: ViewState, cam: Camera) => {
    const t = sim.time;
    const a = breathAge(t, calf ? YOUNG : ADULT);
    body.visible = plume.visible = wake.visible = false;
    const k = place(body, t);
    const { x, z } = body.position;
    body.position.y = WATER_Y - cruise;
    if (a > 7.7) return;
    const far = Math.hypot(x - cam.x, z - cam.z);
    if (far > RANGE) return;
    const safe = clearance(sim, x, z) * (1 - smoothstep(260, RANGE, far));
    if (safe === 0) return;

    // The spine follows a smooth arc. Pitch along the tangent so the
    // blowhole clears the surface first, followed by the back and dorsal.
    const q = calf ? 0.21 : 0.16;
    const arc = safe * Math.exp(-q * a * a);
    const rise = (cruise - size * (0.12 - 0.08 * Math.cos(0.23 * t))) * arc;
    const surface = WATER_Y + seaHeightAt(sea, x, z);
    body.position.y = surface - cruise + rise;
    const pitch = Math.atan2(1.07 * q * a * rise, speed);
    const bank = 0.13 * Math.cos(0.44 * t + (calf ? 0.71 : 0)) - 1.07 * k;
    body.rotation.set(pitch, body.rotation.y, bank, 'YXZ');
    const phase = calf ? 3.29 * t + 0.62 * Math.sin(t * 0.6) : 2.5 * t + 0.45 * Math.cos(t * 0.57);
    arch.value = arc;
    water.value = surface;
    swim.set(t, phase, 0.84 - 0.53 * arc, Math.abs(k) < 0.0005 ? 0.0005 : k * size);
    const fin = (calf ? 1.47 : 1.70) * Math.cos(bank) * Math.cos(pitch) + 0.31 * Math.sin(pitch);
    body.visible = body.position.y + size * fin > surface;

    // Anchor the disturbance at this breath's crest so the foam stays
    // behind on the sea, even after both fins have gone under.
    const bend = place(wake, t - a);
    wake.position.y = WATER_Y + 0.038;
    roll.set(a, speed, bend, size);
    strength.value = smoothstep(0.74, 0.99, safe) * smoothstep(-APPROACH, -1.0, a);
    wake.visible = strength.value > 0;
    const age = a + (calf ? 0.61 : 0.78);
    plume.visible = Math.abs(a) < 1.48 && strength.value > 0;
    if (plume.visible) {
      plume.position.set(0, 0.7 * size, 2 * size).applyQuaternion(body.quaternion).add(body.position);
      plume.position.y = Math.max(plume.position.y, surface + 0.24 * size);
      blow.set(age, size, speed, body.rotation.y);
      wind.set(sim.weather.state.wind.x, sim.weather.state.wind.z);
    }
  };
}

export function buildPilotOrcas(view: Pick<CountryView, 'moving'>, sea: SeaUniforms) {
  const group = new THREE.Group();
  group.name = 'pilot-orcas';
  view.moving.add(group);
  const adult = swimmer(group, sea, false), young = swimmer(group, sea, true);
  return (_night: number, _time: number, sim: ViewState | null, cam: Camera) => {
    group.visible = !!sim && Math.abs(cam.x + 3960) < RANGE + 120 && Math.abs(cam.z - 434) < RANGE + 130;
    if (!group.visible || !sim) return;
    adult(sim, cam);
    young(sim, cam);
  };
}

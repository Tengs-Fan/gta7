import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { driveParams } from '../../src/audio/vehicleProfiles';
import { DriverGauges } from '../../src/render/driverGauges';
import { TurnSignals } from '../../src/render/vehicleSignals';
import { playerAppearance } from '../../src/sim/appearance';
import { Character, Vehicle } from '../../src/sim/entities';
import type { VehicleKind } from '../../src/sim/specs';
import { installCanvasStubs } from '../support/canvasStub';

installCanvasStubs();

function dashboard(kind: VehicleKind) {
  const v = new Vehicle(1, kind, 0, 0, 0, 0, 0x112233);
  v.isElectric = false;
  v.driver = new Character(2, 'player', 0, 0, 0, playerAppearance(0, 'Test'));
  const cluster = new DriverGauges(kind);
  type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  const face = cluster.group.getObjectByName('driver-instruments') as Mesh;
  const live = cluster.group.getObjectByName('driver-readings') as Mesh;
  const map = face.material.map!;
  const attr = (name: string) => live.geometry.getAttribute(name) as THREE.BufferAttribute;
  const uv = attr('uv');
  const pos = attr('position');
  // Inspect the actual quads the driver sees. A needle's long edge points
  // clockwise from twelve o'clock, with positive X to the driver's left.
  const angle = (i: number) => {
    const p = i * 4;
    return THREE.MathUtils.radToDeg(Math.atan2(pos.getX(p) - pos.getX(p + 3), pos.getY(p + 3) - pos.getY(p)));
  };
  const lcd = () => [2, 3, 4, 5].map(i => Math.round(uv.getX(i * 4) * (map.image as HTMLCanvasElement).width / 48));
  const lens = (i: number) => new THREE.Color().fromBufferAttribute(attr('color'), (6 + i) * 4);
  return { cluster, v, face, live, map, uv, pos, angle, lcd, lens };
}

describe('In-car instruments', () => {
  it('shows D, reverse and electric range without repainting the instrument atlas', () => {
    const { v, cluster, lcd, map, uv } = dashboard('sedan');
    v.isElectric = true;
    v.energy = 0.5;
    const version = map.version;
    const range = () => [12, 13, 14].map(i => Math.round(uv.getX(i * 4) * 512 / 24));
    cluster.sync(v, 0, 0);
    expect(lcd()).toEqual([0, 0, 0, 11]);
    expect(range()).toEqual([0, 4, 8]);
    v.reversing = true;
    v.energy = 1;
    cluster.sync(v, 0, 1);
    expect(lcd()).toEqual([0, 0, 0, 10]);
    expect(range()).toEqual([0, 9, 6]);
    expect(map.version).toBe(version);
    cluster.dispose();
  });

  it('puts the speed and audible engine RPM on the correct scales, including reverse and overrun', () => {
    const { v, cluster, angle, lcd, uv } = dashboard('sports');
    v.speed = v.forwardSpeed = 120 / 3.6;
    v.gear = 3;
    v.controls.throttle = 0.8;
    v.rpm = 0.62;
    cluster.sync(v, 0, 10);
    expect(lcd()).toEqual([1, 2, 0, 3]);
    expect(angle(1)).toBeCloseTo(0, 3);
    const tach = () => (2 * driveParams(v, false).rpm / 9000 - 1) * 141;
    expect(angle(0)).toBeCloseTo(tach(), 3);
    const version = uv.version;
    v.controls.throttle = 0;
    cluster.sync(v, 0, 11);
    expect(angle(0)).toBeCloseTo(tach(), 3);
    expect(uv.version).toBe(version);
    v.speed = 5;
    v.forwardSpeed = -5;
    cluster.sync(v, 0, 12);
    expect(angle(0)).toBeCloseTo(tach(), 3);
    expect(angle(1)).toBeCloseTo((2 * 18 / 240 - 1) * 141, 3);
    expect(lcd()).toEqual([0, 1, 8, 10]); // R
    v.reversing = true;
    v.forwardSpeed = v.speed = 0;
    cluster.sync(v, 0, 13);
    expect(lcd()).toEqual([0, 0, 0, 10]);
    cluster.dispose();
  });

  it('tracks both flashes of the exterior indicators, headlight switch, tyre, parking brake and engine trouble', () => {
    const { v, cluster, lens } = dashboard('sedan');
    const signals = new TurnSignals();
    v.steer = -1;
    signals.update(v, 0.32, 1);
    cluster.sync(v, 0, 1, signals);
    const dim = lens(1);
    expect(lens(0).g).toBeGreaterThan(dim.g);
    expect(lens(2)).toEqual(dim);
    cluster.sync(v, 1, 1.46, signals);
    expect(lens(0)).toEqual(dim);
    expect(lens(2).g).toBeGreaterThan(dim.g);
    v.lights = 'off';
    v.steer = 1;
    v.flat[2] = true;
    v.controls.handbrake = true;
    v.health *= 0.2;
    signals.update(v, 0.34, 2);
    cluster.sync(v, 1, 2, signals);
    expect(lens(1).g).toBeGreaterThan(dim.g);
    expect(lens(2)).toEqual(dim);
    for (const i of [3, 4, 5]) expect(lens(i).r).toBeGreaterThan(dim.r);
    v.repair();
    v.controls.handbrake = false;
    cluster.sync(v, 1, 3, signals);
    for (const i of [3, 4, 5]) expect(lens(i)).toEqual(dim);
    cluster.dispose();
  });

  it('reserves the top strip for shift lamps on the GT and alternating beacons in a cruiser', () => {
    const gt = dashboard('sports');
    gt.v.airborne = true;
    gt.v.rpm = 1;
    gt.cluster.sync(gt.v, 0, 0);
    expect(gt.lens(6).g).toBeGreaterThan(0.8);
    expect(gt.lens(11).r).toBeGreaterThan(0.8);
    gt.cluster.dispose();
    const car = dashboard('police');
    car.v.siren = true;
    car.cluster.sync(car.v, 0, 0);
    expect(car.lens(6).r).toBeGreaterThan(car.lens(11).r);
    car.cluster.sync(car.v, 0, 0.2);
    expect(car.lens(11).b).toBeGreaterThan(car.lens(6).b);
    car.v.siren = false;
    car.cluster.sync(car.v, 0, 0.4);
    expect(car.lens(6)).toEqual(car.lens(11));
    car.cluster.dispose();
  });

  it.each(['compact', 'sedan', 'taxi', 'sports', 'muscle', 'police', 'pickup'] as const)(
    'fits the %s cowl throughout the sweep with two draws and no atlas uploads after entry',
    kind => {
      const { v, cluster, map, face, live } = dashboard(kind);
      expect(cluster.group.children).toHaveLength(2);
      expect(live.material.map).toBe(map);
      expect(map.image).toMatchObject({ width: 1024, height: 512 });
      expect((face.geometry.index!.count + live.geometry.index!.count) / 3).toBeLessThan(1000);
      const version = map.version;
      v.airborne = true;
      const bounds = new THREE.Box3();
      for (let i = 0; i <= 20; i++) {
        v.rpm = i / 20;
        v.speed = v.forwardSpeed = v.spec.maxSpeed * v.rpm;
        cluster.sync(v, v.rpm, i);
        bounds.expandByObject(cluster.group, true);
      }
      expect(bounds.min.z).toBeGreaterThanOrEqual(-0.022);
      expect(Math.max(-bounds.min.x, bounds.max.x)).toBeLessThanOrEqual(0.215);
      expect(Math.max(-bounds.min.y, bounds.max.y)).toBeLessThanOrEqual(0.079);
      expect(map.version).toBe(version);
      let released = 0;
      const count = () => released++;
      for (const mesh of [face, live]) {
        mesh.geometry.addEventListener('dispose', count);
        mesh.material.addEventListener('dispose', count);
      }
      map.addEventListener('dispose', count);
      cluster.dispose();
      expect(released).toBe(5);
    });
});

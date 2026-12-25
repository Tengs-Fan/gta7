import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildFloatplane } from '../../src/render/floatplane';
import { PANEL } from '../../src/render/floatplanePaint';
import { WATER_Y } from '../../src/world/constants';
import { flightAt, FLIGHT_TIME, propellerRPM } from '../../src/world/westwind';
import { installCanvasStubs } from '../support/canvasStub';

installCanvasStubs();

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('Westwind Air floatplane', () => {
  let plane: ReturnType<typeof buildFloatplane>;
  const part = (name: string) => plane.group.getObjectByName(name) as Part;

  beforeEach(() => { plane = buildFloatplane(); });
  afterEach(() => plane.dispose());

  it('fits the berth and rests on two float keels below the waterline', () => {
    const box = new THREE.Box3().setFromObject(plane.group, true);
    expect(box.max.z).toBeGreaterThan(5);
    expect(box.min.z).toBeLessThan(-5);
    expect(box.max.z - box.min.z).toBeLessThanOrEqual(12);
    expect(box.max.x - box.min.x).toBeGreaterThan(15);
    expect(box.max.x - box.min.x).toBeLessThan(16);
    expect(box.min.y).toBeCloseTo(-0.324);
    for (const s of [-1, 1]) {
      const ray = new THREE.Raycaster(V(s * 1.36, -1, 0.4), V(0, 1, 0));
      const keel = ray.intersectObject(part('Airframe'))[0]!;
      expect(keel.point.y).toBeLessThan(-0.28);
    }
  });

  it('keeps a finite, indexed model within the moving aircraft budget', () => {
    plane.update(12, 0.7, 0.5);
    const parts = plane.group.children as Part[];
    let triangles = 0;
    for (const { geometry, material } of parts) {
      triangles += geometry.index!.count / 3;
      expect(geometry.index!.array.every((i) => i < geometry.getAttribute('position').count)).toBe(true);
      for (const attr of Object.values(geometry.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
      if (material.transparent && material.side === THREE.DoubleSide) expect(material.forceSinglePass).toBe(true);
    }
    expect(parts.length).toBeLessThanOrEqual(9);
    expect(triangles).toBeLessThan(45000);
  });

  it('leaves the horizon and both side sightlines clear from the passenger seats', () => {
    plane.group.updateMatrixWorld();
    const solid = ['Airframe', 'Hardware', 'Passenger cabin'].map(part);
    const open = (eye: THREE.Vector3, direction: THREE.Vector3) => {
      const ray = new THREE.Raycaster(eye, direction.normalize(), 0.025, 12);
      expect(ray.intersectObjects(solid).length).toBe(0);
    };
    for (const s of [-1, 1]) {
      for (const dz of [-0.37, -0.115, 0.095]) open(V(s * 0.666, 2.835, -0.832), V(s, -0.225, dz));
    }
    for (const dx of [-0.16, 0, 0.16]) open(V(-0.374, 2.968, 2.086), V(dx, 0, 1));
  });

  it('synchronizes the blades and tachometer with the engine, then stops without jumping', () => {
    const blade = part('Three-blade propeller'), blur = part('Propeller blur');
    const dial = part('Passenger cabin').geometry.getAttribute('position');
    const parked = blade.rotation.z, resting = dial.getX(0);
    plane.update(2, 0, 1);
    expect(blade.rotation.z).toBe(parked);
    expect(blur.visible).toBe(false);
    plane.update(2.01, 0.8, 0);
    expect(blade.rotation.z).toBeCloseTo(parked - propellerRPM(0.8) * Math.PI * 2 / 6000);
    expect(blur.visible).toBe(true);
    expect(blade.material.opacity).toBeLessThan(0.1);
    expect(dial.getX(0)).not.toBe(resting);
    const moving = blade.rotation.z;
    plane.update(2.01, 0.8, 1);
    plane.update(6, 0, 1);
    expect(blade.rotation.z).toBe(moving);
    expect(blur.visible).toBe(false);
    expect(blade.material.opacity).toBe(1);
    expect(dial.getX(0)).toBe(resting);
  });

  it('reports knots, feet above the water and a compass bearing on both routes', () => {
    const { geometry, material } = part('Passenger cabin');
    const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    const version = material.map!.version;
    // Read the actual moving faces, including the small three-digit drums,
    // in the same local panel coordinates as the painted scales.
    const vertexAt = (x: number, y: number) => {
      for (let i = 0; i < position.count; i++) {
        if (Math.abs((0.699 - position.getX(i)) * 1024 / 1.398 - x) < 0.01 &&
            Math.abs((2.705 - position.getY(i)) * 184 / 0.235 - y) < 0.01) return i;
      }
      throw new Error('No instrument at ' + x + ', ' + y);
    };
    const gauge = (x: number) => {
      const first = vertexAt(x - 16.5, PANEL.axis + 8);
      const drum = [first, first + 4, first + 8];
      return () => drum.reduce((n, i) => 10 * n + Math.floor((uv.getX(i) * 1024 - PANEL.digitX) / 36), 0);
    };
    const knots = gauge(PANEL.speed), feet = gauge(PANEL.altitude), bearing = gauge(PANEL.heading);
    const gyro = vertexAt(PANEL.attitude, PANEL.axis), edge = vertexAt(PANEL.attitude + 51, PANEL.axis);
    const forward = vertexAt(PANEL.heading, PANEL.axis - 55);
    for (const from of [0, 1]) {
      for (const t of [0, 8, 26, 44, 65, 86, 104, FLIGHT_TIME]) {
        const pose = flightAt(from, t);
        plane.update(t, pose.throttle, from, pose);
        expect(knots()).toBe(Math.round(pose.speed * 3600 / 1852));
        expect(feet()).toBe(Math.round((pose.y - WATER_Y) / 0.3048));
        expect(bearing()).toBe(Math.round(180 - pose.heading * 180 / Math.PI) % 360);
        expect(uv.getX(forward) * 1024).toBeCloseTo(PANEL.compass + 55 * Math.sin(pose.heading), 3);
        expect((1 - uv.getY(gyro)) * 384).toBeCloseTo(PANEL.cardY - pose.pitch * 1.6 * 180 / Math.PI, 3);
        expect((uv.getY(edge) - uv.getY(gyro)) * 384).toBeCloseTo(51 * Math.sin(pose.bank), 3);
      }
    }
    for (const [heading, degrees] of [[-Math.PI, 0], [Math.PI, 0], [Math.PI / 2, 90], [0, 180], [-Math.PI / 2, 270]] as const) {
      plane.update(0, 0, 0, { ...flightAt(0, 0), heading });
      expect(bearing()).toBe(degrees);
    }
    const peak = flightAt(0, 65);
    plane.update(65, peak.throttle, 1, peak);
    plane.update(0, 0, 0);
    expect([knots(), feet(), bearing()]).toEqual([0, 0, 270]);
    expect(material.map!.version).toBe(version);
  });

  it('carries red to port, green to starboard and lights the beacon only under power', () => {
    const lights = part('Position lights'), beacon = part('Anti-collision beacon');
    const p = lights.geometry.getAttribute('position'), c = lights.geometry.getAttribute('color');
    const tip = (s: number) => {
      for (let i = 0; i < p.count; i++) if (p.getX(i) * s > 7.70) return c.getX(i) - c.getY(i);
      return 0;
    };
    expect(tip(1)).toBeGreaterThan(0.35);
    expect(tip(-1)).toBeLessThan(-0.35);
    expect(beacon.visible).toBe(false);
    const daytime = lights.material.color.r;
    plane.update(0, 0.32, 1);
    expect(lights.material.color.r).toBeGreaterThan(daytime);
    expect(beacon.visible).toBe(true);
    const pulse = beacon.material.color.r;
    plane.update(0.67, 0.32, 1);
    expect(beacon.material.color.r).toBeLessThan(pulse * 0.1);
  });
});

it('disposes both textures and every part of a retired floatplane', () => {
  const plane = buildFloatplane();
  let retired = 0;
  const onDispose = () => retired++;
  for (const { geometry, material } of plane.group.children as Part[]) {
    geometry.addEventListener('dispose', onDispose);
    material.addEventListener('dispose', onDispose);
    material.map?.addEventListener('dispose', onDispose);
  }
  plane.dispose();
  expect(retired).toBe(2 * plane.group.children.length + 2);
});

// What a crash does to a car beyond its dents' shape: bent wheels, real panels on the road, the rumble.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rumble } from '../../src/input/rumble';
import { Debris } from '../../src/render/fx/debris';
import { dentDepth, wheelBend } from '../../src/sim/crash';
import { Vehicle } from '../../src/sim/entities';
import { Emitter } from '../../src/core/emitter';
import type { SimEvents } from '../../src/sim/events';

let id = 1;
const car = (): Vehicle => new Vehicle(id++, 'sedan', 0, 0, 0, 0, 0x2c5f94);
const dent = (v: Vehicle, lx: number, lz: number, nx: number, nz: number, depth: number): void => {
  v.dents.push({ lx, ly: 0.6, lz, nx, nz, depth });
  v.dentVersion++;
};

describe('dents', () => {
  it('a knock leaves a mark, a crash at 60 km/h crumples the corner', () => {
    expect(dentDepth(1, 1)).toBe(0);
    expect(dentDepth(4, 1)).toBeLessThan(0.08);
    expect(dentDepth(16, 1)).toBeGreaterThan(0.25);
    expect(dentDepth(60, 1)).toBe(0.4);
  });
  it('a crushed front corner bends its wheel, a dented tail and a light knock do not', () => {
    const v = car();
    dent(v, v.halfW * 0.8, v.halfL, 0, -1, 0.1);
    dent(v, v.halfW * 0.8, -v.halfL, 0, 1, 0.4);
    expect(wheelBend(v)).toBe(0);
    dent(v, v.halfW * 0.8, v.halfL, 0, -1, 0.35);
    expect(wheelBend(v)).toBeGreaterThan(0.7);
    dent(v, -v.halfW * 0.8, v.halfL, 0, -1, 0.35);
    expect(Math.abs(wheelBend(v))).toBeLessThan(0.1);
  });
});

describe('a real panel on the road', () => {
  it('comes to rest, is thrown up by a car that runs over it, and is disposed of', () => {
    const d = new Debris(8);
    const g = new THREE.BoxGeometry(1, 0.05, 1).toNonIndexed();
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3));
    let gone = 0;
    g.addEventListener('dispose', () => gone++);
    d.throwOwn(g, new THREE.Quaternion(), 0, 1, 0, 1, 1, 0, new THREE.Vector3(1, 0, 0), new THREE.Color(1, 0, 0), true, 60, 2, () => 0);
    for (let i = 0; i < 400; i++) d.update(1 / 60);
    expect(d.mesh.children).toHaveLength(1);
    const at = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray((d.mesh.children[0] as THREE.InstancedMesh).instanceMatrix.array));
    expect(at.y).toBeLessThan(0.15);
    let knocks = 0;
    d.onKnock = () => knocks++;
    d.rollOver([{ pos: { x: at.x + 0.7, y: 0, z: at.z }, vel: { x: 0, z: 15 }, heading: 0, halfW: 0.9, halfL: 2.3, speed: 15, airborne: false }]);
    expect(knocks).toBe(1);
    for (let i = 0; i < 6; i++) d.update(1 / 60);
    expect((d.mesh.children[0] as THREE.InstancedMesh).instanceMatrix.array[13]).toBeGreaterThan(at.y + 0.05);
    for (let i = 0; i < 64; i++) d.update(1);
    expect(d.mesh.children).toHaveLength(0);
    expect(gone).toBe(1);
  });
});

describe('rumble', () => {
  it('follows the player\'s own crash, dies away, and is silent for others and when off', () => {
    const v = car();
    const events = new Emitter<SimEvents>();
    const character = { vehicle: v, pos: v.pos };
    const sim = { events, players: [{ id: 0, character }], player: character };
    const r = new Rumble();
    r.attach(sim as never, 0);
    events.emit('impact', { x: 0, y: 0, z: 0, strength: 12, vehicle: car() });
    expect(r.feel(0.016).strong).toBe(0);
    events.emit('impact', { x: 0, y: 0, z: 0, strength: 12, vehicle: v });
    const calls: number[] = [];
    const pad = { vibrationActuator: { playEffect: (_: string, o: { strongMagnitude: number }) => (calls.push(o.strongMagnitude), Promise.resolve()), reset: () => Promise.resolve() } };
    r.enabled = false;
    r.update(0, pad as never);
    expect(calls).toHaveLength(0);
    r.enabled = true;
    for (let i = 0; i < 120; i++) r.update(1 / 60, pad as never);
    expect(calls[0]).toBeGreaterThan(0.6);
    expect(calls[calls.length - 1]).toBeLessThan(0.05);
  });
});

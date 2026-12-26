import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FoamRings, swimRipples } from '../../src/render/foamRings';
import { seaHeightAt, seaSurface, seaUniforms, seaWaveUniforms, updateSea } from '../../src/render/sea';
import { waveDisplacement } from '../../src/render/waves';
import { NPC_SWIM_SPEED, SWIM_FLOAT, SWIM_SPEED } from '../../src/sim/characterPhysics';
import { WATER_Y } from '../../src/world/constants';
import { installCanvasStubs } from '../support/canvasStub';
import { makeSim } from './helpers';

installCanvasStubs();
const { CrowdView } = await import('../../src/render/crowd');
const { Effects } = await import('../../src/render/effects');

describe('swimmer water contact', () => {
  it.each([30, 60])('follows each reaching hand and each of the six kicks per cycle at %i fps', (fps) => {
    const view = new CrowdView();
    const c = makeSim().player;
    c.state = 'swimming';
    c.pos.x = c.pos.z = 0;
    c.pos.y = WATER_Y - SWIM_FLOAT;
    c.heading = Math.PI / 2;
    const dt = 1 / fps;
    const sea = { ...seaWaveUniforms(), uSeaNear: { value: 1 } };
    const foam = new FoamRings();
    const impact = vi.spyOn(foam, 'add');
    const churn = vi.spyOn(foam, 'churn');
    const drops: number[] = [];
    const fx = {
      foam,
      swimDrops(x: number, y: number, z: number) {
        const hand = view.swimContacts(c.id)!.hand;
        expect(x).toBe(hand.x);
        expect(z).toBe(hand.z);
        expect(y).toBe(WATER_Y);
        expect(Math.abs(hand.y - y)).toBeLessThan(0.06);
        expect(x - c.pos.x).toBeGreaterThan(1);
        drops.push(Math.sign(z - c.pos.z));
      },
    };
    const advance = (speed: number, seconds: number) => {
      for (let i = 0; i < Math.round(seconds * fps); i++) {
        c.speed = c.vel.x = speed;
        c.pos.x += speed * dt;
        view.sync([c], c.pos.x - 4, 0, dt, c.id);
        swimRipples([c], fx, sea, dt, c.pos, view);
        foam.update(dt);
      }
    };
    advance(SWIM_SPEED, 1.1);
    drops.length = 0;
    churn.mockClear();
    advance(SWIM_SPEED, 2.2);
    expect(drops).toEqual([1, -1, 1, -1]);
    expect(churn).toHaveBeenCalledTimes(12 + 4 + 4); // kicks, hand entries, hand recoveries
    expect(impact).not.toHaveBeenCalled();
    const wash = foam.mesh.geometry.getAttribute('iWash');
    const rings = foam.mesh.geometry.getAttribute('iRing');
    for (let i = 0; i < foam.active; i++) {
      expect(wash.getW(i)).toBeGreaterThan(0);
      expect(Math.abs(wash.getY(i))).toBeLessThan(0.4);
      expect(Math.abs(rings.getY(i))).toBeLessThan(0.45);
    }
    advance(0, 2);
    expect(foam.active).toBe(0);
    expect(drops).toHaveLength(4);
    c.inventory.give('pistol', 40);
    c.inventory.current = 'pistol';
    c.aiming = true;
    advance(1.2, 2);
    expect(foam.active).toBe(0);
    expect(drops).toHaveLength(4);
    foam.dispose();
  });

  it.each([0, 1])('sounds only the contacts of nearby limbs on the drawn surface, with sea detail %i', (detail) => {
    const view = new CrowdView();
    const c = makeSim().player;
    c.state = 'swimming';
    c.pos.x = c.pos.z = 0;
    c.pos.y = WATER_Y - SWIM_FLOAT;
    c.heading = 0;
    const sea = { ...seaWaveUniforms(), uSeaNear: { value: detail } };
    view.bindSea(sea);
    const fx = { foam: new FoamRings(), swimDrops: vi.fn() };
    const sounds: string[] = [];
    const advance = (speed: number, seconds: number, distance = 3) => {
      sounds.length = 0;
      for (let n = 0; n < Math.round(seconds * 60); n++) {
        c.speed = c.vel.z = speed;
        c.pos.z += speed / 60;
        const cam = { x: 0, z: c.pos.z - distance };
        view.sync([c], cam.x, cam.z, 1 / 60, c.id);
        swimRipples([c], fx, sea, 1 / 60, cam, view, (id, kind, x, y, z, strength) => {
          expect(id).toBe(c.id);
          expect(y).toBeCloseTo(WATER_Y + seaHeightAt(sea, x, z), 6);
          expect(strength).toBeGreaterThan(0);
          expect(strength).toBeLessThanOrEqual(1);
          sounds.push(kind);
        });
        fx.foam.update(1 / 60);
      }
    };
    advance(SWIM_SPEED, 1.1);
    advance(SWIM_SPEED, 2.2);
    expect(sounds.filter(s => s === 'hand')).toHaveLength(4);
    expect(sounds.filter(s => s === 'kick')).toHaveLength(12);
    expect(sounds).not.toContain('scull');
    advance(0, 3.6);
    expect(sounds.filter(s => s === 'scull').length).toBeGreaterThan(1);
    advance(SWIM_SPEED, 2.2, 25);
    expect(sounds).toHaveLength(0);
    if (!detail) {
      expect(fx.swimDrops).not.toHaveBeenCalled();
      expect(fx.foam.active).toBe(0);
    }
    fx.foam.dispose();
  });

  it('places a nearby pedestrian’s hand splash on the drawn swell', () => {
    const sim = makeSim();
    const c = sim.spawnCharacter('civilian', 7, 0);
    c.state = 'swimming';
    c.pos.y = WATER_Y - SWIM_FLOAT;
    c.heading = 0;
    c.speed = c.vel.z = NPC_SWIM_SPEED;
    const sea = { ...seaWaveUniforms(), uSeaNear: { value: 1 } };
    sea.uDisplace.value = 1;
    const view = new CrowdView();
    view.bindSea(sea);
    const fx = { foam: new FoamRings(), swimDrops: vi.fn() };
    for (let i = 0; i < 90; i++) {
      c.pos.z += c.speed / 30;
      view.sync([c], 7, -4, 1 / 30, sim.player.id);
      swimRipples([c], fx, sea, 1 / 30, c.pos, view);
      fx.foam.update(1 / 30);
    }
    expect(fx.swimDrops.mock.calls.length).toBeGreaterThan(2);
    for (const [x, y, z] of fx.swimDrops.mock.calls) expect(y).toBeCloseTo(WATER_Y + seaHeightAt(sea, x, z), 6);
    fx.foam.dispose();
  });

  it('centres impact foam on the spray, then lets the swell carry it', () => {
    const sea = seaUniforms();
    const foam = new FoamRings(1);
    foam.bindSea(sea);
    const material = foam.mesh.material as THREE.ShaderMaterial;
    expect(material.uniforms.uFoamTex!.value).toBe(sea.uFoamTex.value);
    const x = 721.05, z = -160;
    // A speedboat exit in open water. This wave moves the surface over a metre sideways.
    sea.uDisplace.value = 1;
    updateSea(sea, 20.5, 1, x, z);
    foam.add(x, z, 2.4, 1.8);
    foam.update(1 / 30);
    const ring = foam.mesh.geometry.getAttribute('iRing');
    const px = ring.getX(0), pz = ring.getY(0);
    expect(Math.hypot(px - x, pz - z)).toBeGreaterThan(1);
    const [dx, dy, dz] = waveDisplacement(seaSurface(sea), px, pz);
    expect(Math.hypot(px + dx - x, pz + dz - z)).toBeLessThan(0.02);
    expect(dy).toBeCloseTo(seaHeightAt(sea, x, z), 3);
    updateSea(sea, 21.1, 1, x, z);
    foam.update(0.6);
    expect([ring.getX(0), ring.getY(0)]).toEqual([px, pz]);
    sea.uDisplace.value = 0;
    foam.add(x, z, 2.4, 1.8);
    foam.update(1 / 30);
    expect(ring.getX(0)).toBeCloseTo(x, 3);
    expect(ring.getY(0)).toBeCloseTo(z, 3);
    foam.dispose();
  });

  it('clears a swimmer’s spray before the foam dissipates, while a car still throws up mist', () => {
    const fx = new Effects();
    for (const big of [false, true]) {
      fx.reset();
      fx.splash(12, WATER_Y, 5, big);
      fx.update(1 / 30, 1 / 30);
      expect(fx.particleCount).toBeGreaterThan(12);
      for (let i = 2; i <= 36; i++) fx.update(1 / 30, i / 30);
      expect(fx.foam.active).toBe(1);
      if (big) expect(fx.particleCount).toBeGreaterThan(0);
      else expect(fx.particleCount).toBe(0);
    }
  });

  it('shares one draw with ordinary impacts and leaves their slots and lifetimes intact', () => {
    const foam = new FoamRings(1);
    foam.add(1, 2, 3, 2);
    for (let i = 0; i < 16; i++) foam.churn(10, i, 0, 1, 0.2, 0.5, 1, 0.7);
    foam.update(0.5);
    const geometry = foam.mesh.geometry as THREE.InstancedBufferGeometry;
    expect(geometry.instanceCount).toBe(17);
    expect(geometry.getAttribute('iWash').getW(0)).toBe(0);
    expect(geometry.getAttribute('iWash').getX(0)).toBeCloseTo(0.25);
    foam.update(0.6);
    expect(geometry.instanceCount).toBe(1);
    expect(geometry.getAttribute('iRing').getX(0)).toBe(1);
    foam.clear();
    expect(geometry.instanceCount).toBe(0);
    foam.dispose();
  });
});

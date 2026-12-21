// Gunfights on foot as they are drawn: the kick, the gun's moving parts, the flash, casings, impacts and marks, the
// reload and the switch, melee swings and throws, and the riders who shoot from their seats.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BikeView } from '../../src/render/bikeView';
import { BoatView } from '../../src/render/boatView';
import { CrowdView } from '../../src/render/crowd';
import { Effects } from '../../src/render/effects';
import { CASE_LIFE } from '../../src/render/fx/casings';
import { FLASH_LIFE } from '../../src/render/fx/flash';
import { BOLT_TIMES, PUMP_TIMES, RECOIL, RECOIL_TRUNK_TIME, recoilEnvelope } from '../../src/render/fx/gunMotion';
import { gunPartMask, PART_ACTION, PART_MAG } from '../../src/render/fx/gunParts';
import { surfaceAt } from '../../src/render/fx/surfaces';
import { GUN_IDS, gunGeometry, type GunId } from '../../src/render/weaponModels';
import { Character, type Appearance, type Vehicle } from '../../src/sim/entities';
import { makeTrunk, trunkPose, weaponPose, WEAPON_POINTS } from '../../src/sim/pose';
import type { Sim } from '../../src/sim/sim';
import { throwLaunch } from '../../src/sim/throwables';
import { WEAPONS, type VehicleKind, type WeaponId } from '../../src/sim/specs';
import { makeSim, world } from './helpers';

const DT = 1 / 60;
const LOOK: Appearance = { skin: 0xc68642, shirt: 0x2a2c33, pants: 0x34557f, hair: 0x15110e, hat: 0, height: 1, build: 1 };
type Part = { mesh: THREE.InstancedMesh };
const parts = (cv: CrowdView): Record<string, Part> => (cv as unknown as { parts: Record<string, Part> }).parts;
const weapons = (cv: CrowdView): Map<WeaponId, Part> => (cv as unknown as { weapons: Map<WeaponId, Part> }).weapons;
const matrixAt = (p: Part, i = 0): THREE.Matrix4 => {
  const m = new THREE.Matrix4();
  p.mesh.getMatrixAt(i, m);
  return m;
};
const origin = (m: THREE.Matrix4): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(m);
const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);

/** A man standing at the origin with `gun` up, drawn for half a second. */
function aimer(gun: WeaponId, id = 1): { c: Character; cv: CrowdView } {
  const c = new Character(id, 'civilian', 0, 0, 0, { ...LOOK });
  c.inventory.give(gun, 300);
  c.inventory.current = gun;
  c.aiming = true;
  const cv = new CrowdView();
  for (let i = 0; i < 30; i++) cv.sync([c], 0, 0, DT);
  return { c, cv };
}

/** The drawn barrel end of the only gun drawn. */
function drawnTip(cv: CrowdView, gun: GunId): THREE.Vector3 {
  return v3(WEAPON_POINTS[gun].tip).applyMatrix4(matrixAt(weapons(cv).get(gun)!));
}

/** Fires: the shot timer goes up as CombatSystem sets it, then runs down frame by frame as the sim's timers do. */
function shoot(c: Character): void {
  c.shotTimer = 0.07;
}
function frame(cv: CrowdView, c: Character, dt = DT): void {
  cv.sync([c], 0, 0, dt);
  c.shotTimer = Math.max(0, c.shotTimer - dt);
}

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

function ridden(kind: VehicleKind, seat = 0): { sim: Sim; v: Vehicle; c: Character } {
  const sim = makeSim({ world: world() });
  const b = sim.world.layout.bounds;
  const v = sim.spawnVehicle(kind, b.beachStartX + 30, (b.landMinZ + b.landMaxZ) / 2, 0.4);
  const c = sim.spawnCharacter('civilian', v.pos.x, v.pos.z);
  sim.seat(c, v, seat);
  return { sim, v, c };
}

describe('riders who shot and then took up something that is no gun', () => {
  it.each(['sportbike', 'speedboat', 'sedan', 'van'] as const)('on a %s, a bat, knife, grenade or molotov in hand with the shot timer still running draws without a gun out of the window', (kind) => {
    for (const weapon of ['bat', 'knife', 'grenade', 'molotov'] as WeaponId[]) {
      const { v, c } = ridden(kind);
      if (v.spec.class === 'bike') {
        const view = new BikeView(kind);
        view.bind(v);
        view.sync(v, 1 / 60, 0, 0);
      } else if (v.spec.class === 'boat') {
        const view = new BoatView(kind);
        view.bind(v);
        view.sync(v, 1 / 60, 0, 0);
      }
      c.inventory.give('smg', 30);
      c.inventory.give(weapon, 1);
      c.inventory.current = weapon;
      c.shotTimer = 0.05;
      const cv = new CrowdView();
      expect(() => cv.sync([c], v.pos.x + 4, v.pos.z, 1 / 60), `${kind} ${weapon}`).not.toThrow();
    }
  });
});

describe('a shooter behind dark windows', () => {
  it.each([0, 1] as const)('in a van, seat %i, reaches out of his own window with the hand on that side', (seat) => {
    const { v, c } = ridden('van', seat);
    c.inventory.give('pistol', 30);
    c.inventory.current = 'pistol';
    c.aimYaw = v.heading + (seat === 0 ? Math.PI / 2 : -Math.PI / 2);
    c.shotTimer = 0.05;
    const cv = new CrowdView();
    cv.sync([c], v.pos.x + 4, v.pos.z, 1 / 60);
    const hands = (cv as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts.hand!.mesh;
    expect(hands.count).toBe(1);
    const m = new THREE.Matrix4();
    hands.getMatrixAt(0, m);
    // The right hand is the left one mirrored: a negative determinant. The driver (seat 0) sits on the left.
    expect(Math.sign(m.determinant())).toBe(seat === 0 ? 1 : -1);
  });
});

describe('the shot itself', () => {
  it.each(GUN_IDS)('a %s shot is drawn where it left on its frame, kicks on the next, and is home by its kick time', (gun) => {
    const { c, cv } = aimer(gun);
    const still = drawnTip(cv, gun);
    shoot(c);
    frame(cv, c);
    // The frame the shot leaves: the barrel the simulation fired from.
    expect(drawnTip(cv, gun).distanceTo(v3(weaponPose(c).tip))).toBeLessThan(1e-4);
    frame(cv, c);
    expect(drawnTip(cv, gun).distanceTo(still), 'kicked').toBeGreaterThan(0.02);
    for (let t = 2 * DT; t < RECOIL[gun].time + DT; t += DT) frame(cv, c);
    expect(drawnTip(cv, gun).distanceTo(still), 'home').toBeLessThan(1e-4);
  });

  it('each gun kicks its own way: the shotgun hardest, the pistol snapping about the wrists, the automatics quick enough to be home before their next round', () => {
    expect(RECOIL.shotgun.pitch).toBeGreaterThan(RECOIL.pistol.pitch);
    expect(RECOIL.pistol.pitch).toBeGreaterThan(RECOIL.smg.pitch);
    expect(RECOIL.pistol.pivot).toBe('grip');
    for (const g of ['smg', 'rifle'] as const) expect(RECOIL[g].time, g).toBeLessThan(1 / WEAPONS[g].rate);
    for (const g of GUN_IDS) {
      expect(recoilEnvelope(RECOIL[g], 0), g).toBe(0);
      expect(recoilEnvelope(RECOIL[g], DT), g).toBeGreaterThan(0.5);
      expect(RECOIL[g].time, g).toBeLessThanOrEqual(RECOIL_TRUNK_TIME);
    }
  });

  it.each(GUN_IDS)('the %s: the armed trunk is the simulation’s on the shot frame and from a quarter second after it, rocked back only between', (gun) => {
    const { c, cv } = aimer(gun);
    const torso = () => matrixAt(parts(cv).torso!);
    const trunk = (): THREE.Vector3 => {
      const t = trunkPose(c, makeTrunk());
      return new THREE.Vector3(c.pos.x, c.pos.y + t.y, c.pos.z);
    };
    const tilt = () => new THREE.Vector3().setFromMatrixColumn(torso(), 1).normalize();
    const rest = tilt();
    shoot(c);
    frame(cv, c);
    expect(origin(torso()).distanceTo(trunk())).toBeLessThan(1e-6);
    expect(tilt().angleTo(rest)).toBeLessThan(1e-6);
    let rocked = 0;
    for (let t = DT; t < 0.6; t += DT) {
      frame(cv, c);
      const off = tilt().angleTo(rest);
      if (t < RECOIL_TRUNK_TIME - 1e-9) rocked = Math.max(rocked, off);
      else expect(off, `${t.toFixed(3)} s after`).toBeLessThan(1e-6);
      expect(origin(torso()).distanceTo(trunk())).toBeLessThan(1e-6);
    }
    expect(rocked).toBeGreaterThan(0.005);
  });

  it('an automatic shudders: successive kicks turn it aside by their own amounts', () => {
    const { c, cv } = aimer('smg');
    const yaws: number[] = [];
    for (let n = 0; n < 6; n++) {
      shoot(c);
      frame(cv, c);
      frame(cv, c);
      const d = new THREE.Vector3().setFromMatrixColumn(matrixAt(weapons(cv).get('smg')!), 2);
      yaws.push(Math.atan2(d.x, d.z));
      for (let i = 0; i < 4; i++) frame(cv, c);
    }
    expect(new Set(yaws.map((y) => y.toFixed(4))).size).toBeGreaterThan(4);
  });
});

describe("the gun's moving parts", () => {
  it('each gun has the parts it works picked out of its model: slide, knob, pump, bolt and the magazines', () => {
    const count = (id: GunId, part: number) => {
      const g = gunGeometry(id);
      const m = gunPartMask(id, g);
      let n = 0;
      for (let i = 0; i < m.length; i += 3) if (m[i] === part) n++;
      return { n, of: m.length / 3 };
    };
    // The slide is most of a pistol over its frame, but none of the frame, grip or crown.
    const slide = count('pistol', PART_ACTION);
    expect(slide.n).toBeGreaterThan(60);
    expect(slide.n).toBeLessThan(slide.of * 0.6);
    expect(count('smg', PART_ACTION).n).toBe(12);
    expect(count('shotgun', PART_ACTION).n).toBeGreaterThan(20);
    expect(count('sniper', PART_ACTION).n).toBe(24);
    expect(count('sniper', PART_MAG).n).toBe(12);
    expect(count('smg', PART_MAG).n).toBeGreaterThan(12);
    expect(count('rifle', PART_MAG).n).toBeGreaterThan(12);
    expect(count('rocket', PART_ACTION).n).toBe(0);
  });

  const action = (cv: CrowdView, gun: GunId) => {
    const a = (weapons(cv).get(gun)!.mesh.geometry.getAttribute('instanceAction') as THREE.InstancedBufferAttribute).array;
    return { back: a[0]!, up: a[1]! };
  };

  it("a pistol's slide slams back on the frame after the shot and is home within a tenth of a second", () => {
    const { c, cv } = aimer('pistol');
    shoot(c);
    frame(cv, c);
    expect(action(cv, 'pistol').back).toBe(0);
    frame(cv, c);
    expect(action(cv, 'pistol').back).toBeGreaterThan(0.02);
    for (let i = 0; i < 6; i++) frame(cv, c);
    expect(action(cv, 'pistol').back).toBe(0);
  });

  it("a shotgun's pump is worked once the kick is over, the off hand riding it back and forward", () => {
    const { c, cv } = aimer('shotgun');
    const handL = () => {
      const hands = parts(cv).hand!;
      // The left hand is the one with a positive determinant (the right is drawn mirrored).
      for (let i = 0; i < hands.mesh.count; i++) if (matrixAt(hands, i).determinant() > 0) return origin(matrixAt(hands, i));
      throw new Error('no left hand');
    };
    shoot(c);
    frame(cv, c);
    const before = handL();
    let most = 0;
    let travel = 0;
    for (let t = DT; t < 0.7; t += DT) {
      frame(cv, c);
      most = Math.max(most, action(cv, 'shotgun').back);
      if (Math.abs(t - PUMP_TIMES[1]) < DT) travel = handL().distanceTo(before);
    }
    expect(most).toBeGreaterThan(0.06);
    expect(travel).toBeGreaterThan(0.04);
    expect(action(cv, 'shotgun').back).toBe(0);
  });

  it("a sniper rifle's bolt is lifted, drawn back and run home after the shot, the right hand on it", () => {
    const { c, cv } = aimer('sniper');
    shoot(c);
    let back = 0;
    let up = 0;
    for (let t = 0; t < 1.1; t += DT) {
      frame(cv, c);
      const a = action(cv, 'sniper');
      back = Math.max(back, a.back);
      up = Math.max(up, a.up);
      if (t > BOLT_TIMES[2] + 0.05) expect(a.back).toBe(0);
    }
    expect(back).toBeGreaterThan(0.05);
    expect(up).toBeGreaterThan(0.01);
  });

  it("through an SMG's reload the magazine leaves the gun in the off hand and goes back in", () => {
    const { c, cv } = aimer('smg');
    c.reloadTimer = WEAPONS.smg.reload;
    c.reloadWeapon = 'smg';
    let out = 0;
    const mag = () => {
      const a = (weapons(cv).get('smg')!.mesh.geometry.getAttribute('instanceMag') as THREE.InstancedBufferAttribute).array;
      return Math.hypot(a[0]!, a[1]!, a[2]!);
    };
    while (c.reloadTimer > 0) {
      cv.sync([c], 0, 0, DT);
      out = Math.max(out, mag());
      c.reloadTimer -= DT;
    }
    expect(out).toBeGreaterThan(0.15);
    cv.sync([c], 0, 0, DT);
    expect(mag()).toBe(0);
  });
});

describe('a gun taken in hand', () => {
  it('comes up from the hip over the swap time and is where the simulation holds it by then; a shot ends the raise at once', () => {
    const { c, cv } = aimer('pistol');
    c.inventory.give('rifle', 100);
    c.inventory.current = 'rifle';
    frame(cv, c);
    const first = drawnTip(cv, 'rifle').distanceTo(v3(weaponPose(c).tip));
    expect(first).toBeGreaterThan(0.2);
    for (let t = DT; t < 0.25; t += DT) frame(cv, c);
    expect(drawnTip(cv, 'rifle').distanceTo(v3(weaponPose(c).tip))).toBeLessThan(1e-4);
    // Switched and fired at once (no swap time, as a mission's gunman may be set up): drawn where the shot left.
    c.inventory.current = 'pistol';
    frame(cv, c);
    shoot(c);
    frame(cv, c);
    expect(drawnTip(cv, 'pistol').distanceTo(v3(weaponPose(c).tip))).toBeLessThan(1e-4);
  });
});

describe('melee and throws', () => {
  const handR = (cv: CrowdView): THREE.Vector3 => {
    const hands = parts(cv).hand!;
    for (let i = 0; i < hands.mesh.count; i++) if (matrixAt(hands, i).determinant() < 0) return origin(matrixAt(hands, i));
    throw new Error('no right hand');
  };

  it.each([
    ['grenade', true],
    ['molotov', true],
    ['grenade', false],
  ] as const)('a %s leaves the hand (aimed %s): on the frame it is thrown the right hand is at the point it leaves from', (id, aim) => {
    const sim = makeSim({ world: world() });
    const c = sim.player;
    c.inventory.give(id, 5);
    c.inventory.current = id;
    c.aiming = aim;
    // From the hip he throws along the camera, which need not be the way he faces (sim/player.ts sets aimYaw from it).
    c.aimYaw = c.heading + (aim ? 0 : 0.6);
    const cv = new CrowdView();
    for (let i = 0; i < 30; i++) cv.sync([c], c.pos.x, c.pos.z, DT, c.id);
    const l = throwLaunch(sim.world, c, { x: Math.sin(c.aimYaw), y: 0, z: Math.cos(c.aimYaw) }, WEAPONS[id].thrown!);
    // CombatSystem.throwNow: the throw leaves and the punch timer starts on the press.
    c.punchTimer = 0.32;
    cv.sync([c], c.pos.x, c.pos.z, DT, c.id);
    expect(handR(cv).distanceTo(v3(l.pos))).toBeLessThan(0.06);
    // Nothing in the hand as it follows through.
    expect(weapons(cv).get(id)!.mesh.count).toBe(0);
  });

  it('the bat swings round in front of him: cocked behind his shoulder, flat ahead within two frames of the press, followed through to his left', () => {
    const c = new Character(1, 'civilian', 0, 0, 0, { ...LOOK });
    c.inventory.give('bat', 1);
    c.inventory.current = 'bat';
    c.aiming = true;
    const cv = new CrowdView();
    for (let i = 0; i < 30; i++) cv.sync([c], 0, 0, DT);
    const dir = () => new THREE.Vector3().setFromMatrixColumn(matrixAt(weapons(cv).get('bat')!), 1).normalize();
    // Cocked: pointing up.
    expect(dir().y).toBeGreaterThan(0.6);
    c.punchTimer = 0.32;
    let ahead = -1;
    let left = -1;
    for (let i = 0; i < 20; i++) {
      cv.sync([c], 0, 0, DT);
      c.punchTimer = Math.max(0, c.punchTimer - DT);
      const d = dir();
      // Heading 0: ahead is +z, his left +x.
      if (ahead < 0 && d.z > 0.8) ahead = i;
      if (left < 0 && d.x > 0.8) left = i;
    }
    expect(ahead).toBeGreaterThanOrEqual(0);
    expect(ahead).toBeLessThanOrEqual(2);
    expect(left).toBeGreaterThan(ahead);
  });

  it.each(['bat', 'knife'] as const)('the %s stays out of the arm holding it, carried and swung', (id) => {
    const c = new Character(1, 'civilian', 0, 0, 0, { ...LOOK });
    c.inventory.give(id, 1);
    c.inventory.current = id;
    const cv = new CrowdView();
    for (const aim of [false, true]) {
      c.aiming = aim;
      for (let i = 0; i < 30; i++) cv.sync([c], 0, 0, DT);
      for (let k = 0; k < 22; k++) {
        if (k === 1) c.punchTimer = 0.32;
        cv.sync([c], 0, 0, DT);
        c.punchTimer = Math.max(0, c.punchTimer - DT);
        // The held thing's axis from the fist, against the right forearm (the mirrored instance).
        const m = matrixAt(weapons(cv).get(id)!);
        const hand = origin(m);
        const y = new THREE.Vector3().setFromMatrixColumn(m, 1).normalize();
        const fore = parts(cv).forearm!;
        for (let i = 0; i < fore.mesh.count; i++) {
          const fm = matrixAt(fore, i);
          const elbow = origin(fm);
          if (elbow.distanceTo(hand) > 0.4) continue;
          const toElbow = elbow.clone().sub(hand).normalize();
          // Never back up along a forearm: at least 30 degrees off it (a bat 0.4 m out then clears it by 0.2 m).
          expect(THREE.MathUtils.radToDeg(y.angleTo(toElbow)), `${id} aim ${aim} frame ${k}`).toBeGreaterThan(30);
        }
      }
    }
  });
});

describe('where the round lands', () => {
  it('reads the surface off the world: a brick face, a shop window, a road, a car body and its glass', () => {
    const w = world();
    const brick = w.layout.buildings.find((b) => b.style === 'brick' && b.ground === 'none')!;
    const r = brick.rect;
    const gy = w.groundHeight(r.maxX + 1, (r.minZ + r.maxZ) / 2);
    expect(surfaceAt(w, r.maxX, gy + 5, (r.minZ + r.maxZ) / 2, 1, 0, 0, false)).toBe('brick');
    // A shop front on its east side: glass in the ground floor's band on that side, the facade above it.
    const shop = w.layout.buildings.find((b) => b.ground === 'shops' && b.groundSides.includes('E'))!;
    const sz = (shop.rect.minZ + shop.rect.maxZ) / 2;
    const sy = w.groundHeight(shop.rect.maxX + 1, sz);
    expect(surfaceAt(w, shop.rect.maxX, sy + 1.5, sz, 1, 0, 0, false)).toBe('glass');
    expect(surfaceAt(w, shop.rect.maxX, sy + shop.groundH + 2, sz, 1, 0, 0, false)).not.toBe('glass');
    const lane = makeSim({ world: w }).roads.lanes[0]!;
    const lx = lane.sx + lane.dx * 5;
    const lz = lane.sz + lane.dz * 5;
    expect(surfaceAt(w, lx, w.groundHeight(lx, lz), lz, 0, 1, 0, false)).toBe('asphalt');
    expect(surfaceAt(w, lx, w.groundHeight(lx, lz) + 0.6, lz, 1, 0, 0, true)).toBe('metal');
    expect(surfaceAt(w, lx, w.groundHeight(lx, lz) + 1.2, lz, 1, 0, 0, true)).toBe('glass');
  });

  const flat = { groundHeight: () => 0, waterDepth: () => -1 };

  it('on High a round leaves a mark on the wall it struck (capped), none on a car; on Medium and Low none', () => {
    const fx = new Effects();
    fx.bindWorld(flat);
    for (let i = 0; i < 100; i++) fx.impact(i * 0.1, 1, 0, 0, 0, 1, 'world');
    fx.impact(0, 0.6, 0, 0, 0, 1, 'vehicle');
    fx.update(DT, 1);
    expect(fx.stats().marks).toBe(64);
    expect(fx.stats().marksPlaced).toBe(100);
    for (const tier of ['medium', 'low'] as const) {
      const f2 = new Effects();
      f2.bindWorld(flat);
      f2.setTier(tier);
      f2.impact(0, 1, 0, 0, 0, 1, 'world');
      f2.update(DT, 1);
      expect(f2.stats().marks, tier).toBe(0);
    }
  });

  it('metal rings on High: a round off a car strikes a brief ring as well as sparks', () => {
    const fx = new Effects();
    fx.bindWorld(flat);
    fx.impact(0, 0.6, 0, 0, 0, 1, 'vehicle');
    fx.update(DT, 0);
    expect(fx.stats().flashes).toBe(1);
    for (let t = 0; t < FLASH_LIFE + DT; t += DT) fx.update(DT, t);
    expect(fx.stats().flashes).toBe(0);
  });
});

/** Puts `gun` in his hand. */
function hold(c: Character, gun: WeaponId): void {
  c.inventory.give(gun, 30);
  c.inventory.current = gun;
}

describe('casings', () => {
  const flat = { groundHeight: () => 0, waterDepth: () => -1 };
  /** A gun frame for a shooter at the origin aiming along +z, the gun 1.4 m up. */
  const gunAt = new THREE.Matrix4().makeTranslation(0, 1.4, 0);

  it.each(['pistol', 'rifle'] as const)('a %s case leaves to the shooter’s right, bounces, lies still on the ground a few seconds and is gone', (gun) => {
    const fx = new Effects();
    fx.bindWorld(flat);
    const c = new Character(1, 'civilian', 0, 0, 0, { ...LOOK });
    fx.trackGuns(() => gunAt);
    hold(c, gun);
    fx.muzzleFlash(0, 1.4, 0.5, 0.3, { dx: 0, dy: 0, dz: 1, shooter: c, weapon: gun });
    fx.update(DT, 0);
    fx.update(DT, DT);
    let p = fx.casings.probe();
    expect(p.length).toBe(1);
    let lowest = Infinity;
    for (let t = 0; t < 2; t += DT) {
      fx.update(DT, t);
      lowest = Math.min(lowest, fx.casings.probe()[0]!.y);
    }
    p = fx.casings.probe();
    // His right is -x when he faces +z.
    expect(p[0]!.x).toBeLessThan(-0.4);
    expect(p[0]!.resting).toBe(true);
    expect(p[0]!.y).toBeLessThan(0.02);
    expect(lowest).toBeGreaterThanOrEqual(0);
    for (let t = 2; t < CASE_LIFE + 1; t += DT) fx.update(DT, t);
    expect(fx.casings.probe().length).toBe(0);
  });

  it("a shotgun's hull leaves when the pump is back, not with the shot; Medium and Low throw none", () => {
    const fx = new Effects();
    fx.bindWorld(flat);
    const c = new Character(1, 'civilian', 0, 0, 0, { ...LOOK });
    fx.trackGuns(() => gunAt);
    hold(c, 'shotgun');
    fx.muzzleFlash(0, 1.4, 0.5, 0.5, { dx: 0, dy: 0, dz: 1, shooter: c, weapon: 'shotgun' });
    let at = -1;
    for (let t = 0; t < 0.6; t += DT) {
      fx.update(DT, t);
      if (at < 0 && fx.casings.probe().length) at = t;
    }
    expect(at).toBeGreaterThan(PUMP_TIMES[1] - 2 * DT);
    expect(fx.casings.probe()[0]!.hull).toBe(true);
    const f2 = new Effects();
    f2.bindWorld(flat);
    f2.setTier('medium');
    f2.trackGuns(() => gunAt);
    hold(c, 'pistol');
    f2.muzzleFlash(0, 1.4, 0.5, 0.3, { dx: 0, dy: 0, dz: 1, shooter: c, weapon: 'pistol' });
    for (let t = 0; t < 0.5; t += DT) f2.update(DT, t);
    expect(f2.casings.probe().length).toBe(0);
  });

  it('a shot more than 30 m from the camera throws no case', () => {
    const fx = new Effects();
    fx.bindWorld(flat);
    const c = new Character(1, 'civilian', 0, 0, 0, { ...LOOK });
    fx.trackGuns(() => gunAt);
    hold(c, 'pistol');
    fx.update(DT, 0, new THREE.Vector3(0, 2, 40));
    fx.muzzleFlash(0, 1.4, 0.5, 0.3, { dx: 0, dy: 0, dz: 1, shooter: c, weapon: 'pistol' });
    for (let t = 0; t < 0.3; t += DT) fx.update(DT, t, new THREE.Vector3(0, 2, 40));
    expect(fx.casings.probe().length).toBe(0);
    fx.update(DT, 0.4, new THREE.Vector3(0, 2, 5));
    fx.muzzleFlash(0, 1.4, 0.5, 0.3, { dx: 0, dy: 0, dz: 1, shooter: c, weapon: 'pistol' });
    for (let t = 0; t < 0.3; t += DT) fx.update(DT, t, new THREE.Vector3(0, 2, 5));
    expect(fx.casings.probe().length).toBe(1);
  });

  it('a case is a sound mesh: every normal of unit length', () => {
    const fx = new Effects();
    const n = fx.casings.mesh.geometry.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1)).toBeLessThan(1e-4);
  });

  it('a hull still to come is not thrown out of a gun taken up since, nor on a tier that draws none', () => {
    for (const change of ['switch', 'tier'] as const) {
      const fx = new Effects();
      fx.bindWorld(flat);
      const c = new Character(1, 'civilian', 0, 0, 0, { ...LOOK });
      hold(c, 'shotgun');
      fx.trackGuns(() => gunAt);
      fx.muzzleFlash(0, 1.4, 0.5, 0.5, { dx: 0, dy: 0, dz: 1, shooter: c, weapon: 'shotgun' });
      fx.update(DT, 0);
      if (change === 'switch') hold(c, 'pistol');
      else fx.setTier('medium');
      for (let t = 0; t < 0.6; t += DT) fx.update(DT, t);
      expect(fx.casings.probe().length, change).toBe(0);
    }
  });
});

describe('the flash', () => {
  it("its petal's width has no pow of a negative, no equal edges and no NaN let through at the discard", () => {
    const src = (new Effects() as unknown as { flashes: { mesh: { material: THREE.ShaderMaterial } } }).flashes.mesh.material.fragmentShader;
    expect(src).toContain('pow(max(sin(');
    expect(src).toContain('w = max(w, 1e-3);');
    expect(src).toContain('if (!(a >= 0.003)) discard;');
  });


  it('on High a shot is a shaped flash for a frame or two that rides the kicking gun; Medium and Low draw the glow sprites', () => {
    const fx = new Effects();
    const c = new Character(1, 'civilian', 0, 0, 0, { ...LOOK });
    const drawn = new THREE.Vector3(0, 1.4, 0.5);
    fx.trackMuzzles(() => drawn);
    fx.muzzleFlash(0, 1.4, 0.5, 0.3, { dx: 0, dy: 0, dz: 1, shooter: c, weapon: 'pistol' });
    fx.update(DT, 0);
    expect(fx.stats().flashes).toBe(1);
    expect(fx.glowCount).toBe(0);
    drawn.set(0, 1.44, 0.48);
    fx.update(DT, DT);
    const f = (fx as unknown as { flashes: { at(i: number): THREE.Vector3 | null } }).flashes.at(0);
    expect(f?.distanceTo(drawn) ?? 0).toBeLessThan(1e-6);
    fx.update(DT, 2 * DT);
    expect(fx.stats().flashes).toBe(0);
    const f2 = new Effects();
    f2.setTier('low');
    f2.muzzleFlash(0, 1.4, 0.5, 0.3, { dx: 0, dy: 0, dz: 1, shooter: c, weapon: 'pistol' });
    f2.update(DT, 0);
    expect(f2.stats().flashes).toBe(0);
    expect(f2.glowCount).toBe(2);
  });
});

describe('the effects send the GPU only what is alive', () => {
  type Attr = THREE.BufferAttribute;
  /** Every per-instance buffer of the effects' particle layers, tracers, flashes and cases. */
  const buffers = (fx: Effects): Attr[] => {
    const f = fx as unknown as Record<string, { mesh: THREE.Mesh }>;
    const out: Attr[] = [];
    for (const k of ['glow', 'smoke', 'tracers', 'flashes', 'casings']) {
      const g = f[k]!.mesh.geometry;
      for (const [name, a] of Object.entries(g.attributes)) if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute || name === 'instanceMatrix') out.push(a as Attr);
    }
    out.push((f.casings!.mesh as THREE.InstancedMesh).instanceMatrix);
    return out;
  };

  it('an idle pool costs nothing a frame; a live one sends its live part only', () => {
    const fx = new Effects();
    const flat = { groundHeight: () => 0, waterDepth: () => -1 };
    fx.bindWorld(flat);
    const all = buffers(fx);
    for (let i = 0; i < 3; i++) fx.update(DT, i * DT);
    const v0 = all.map((a) => a.version);
    for (let i = 0; i < 5; i++) fx.update(DT, (3 + i) * DT);
    expect(all.map((a) => a.version)).toEqual(v0);
    // Some sparks and a tracer: their layers send as many items as are alive, out of thousands of slots.
    fx.impact(0, 0.6, 0, 0, 0, 1, 'vehicle');
    fx.tracer(0, 1, 0, 0, 1, 30);
    fx.update(DT, 1);
    const glow = (fx as unknown as { glow: { mesh: THREE.Mesh } }).glow.mesh.geometry.getAttribute('iPos') as Attr;
    expect(glow.updateRanges).toEqual([{ start: 0, count: fx.glowCount * 3 }]);
    expect(fx.glowCount).toBeLessThan(50);
  });

  it("the crowd's guns send their action and magazine for the guns drawn, nothing for a gun nobody holds", () => {
    const { c, cv } = aimer('pistol');
    const attr = (g: GunId) => weapons(cv).get(g)!.mesh.geometry.getAttribute('instanceAction') as Attr;
    const v = attr('rifle').version;
    frame(cv, c);
    expect(attr('rifle').version).toBe(v);
    expect(attr('pistol').updateRanges).toEqual([{ start: 0, count: 2 }]);
  });
});

describe('someone with a gun taken out of the world while he is drawn', () => {
  it.each([true, false])('fades out over the frames after (aiming: %s)', (aiming) => {
    for (const gun of GUN_IDS) {
      const { c, cv } = aimer(gun);
      c.aiming = aiming;
      frame(cv, c);
      c.removed = true;
      let drawn = 0;
      for (let i = 0; i < 60; i++) {
        cv.sync([], 0, 0, DT);
        if (weapons(cv).get(gun)!.mesh.count > 0) drawn++;
      }
      expect(drawn, gun).toBeGreaterThan(3);
      expect(weapons(cv).get(gun)!.mesh.count, gun).toBe(0);
    }
  });
});

describe('someone the camera looks away from', () => {
  /** A camera 6 m in front of him that looks at him, or away. */
  function watched(gun: WeaponId): { c: Character; cv: CrowdView; look: (at: boolean) => void } {
    const c = new Character(1, 'civilian', 0, 0, 0, { ...LOOK });
    c.inventory.give(gun, 300);
    c.inventory.current = gun;
    const cv = new CrowdView();
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 500);
    const look = (at: boolean): void => {
      cam.position.set(0, 1.6, 6);
      cam.lookAt(0, 1.6, at ? 0 : 12);
      cam.updateMatrixWorld(true);
      cv.view(cam, 900, 0);
    };
    look(true);
    return { c, cv, look };
  }
  const body = (cv: CrowdView): number => parts(cv).torso!.mesh.count;

  it('goes on with his reload: back in view the gun and its slide are where they would have been', () => {
    const kept = watched('pistol');
    const always = watched('pistol');
    for (const w of [kept, always]) {
      w.c.inventory.slot().clip = 0;
      for (let i = 0; i < 20; i++) w.cv.sync([w.c], 0, 6, DT);
      w.c.reloadTimer = WEAPONS.pistol.reload;
      w.c.reloadWeapon = 'pistol';
    }
    for (let i = 0; i < 40; i++) {
      for (const w of [kept, always]) {
        w.look(w === always || i < 10 || i >= 30);
        w.cv.sync([w.c], 0, 6, DT);
        w.c.reloadTimer = Math.max(0, w.c.reloadTimer - DT);
      }
      expect(body(kept.cv), `frame ${i}`).toBe(i < 10 || i >= 30 ? 1 : 0);
    }
    const a = matrixAt(weapons(kept.cv).get('pistol')!).elements;
    const b = matrixAt(weapons(always.cv).get('pistol')!).elements;
    for (let k = 0; k < 16; k++) expect(a[k]).toBeCloseTo(b[k]!, 3);
    // Begun on an empty gun, the slide stays back until it is racked.
    const slide = (cv: CrowdView): number => weapons(cv).get('pistol')!.mesh.geometry.getAttribute('instanceAction').getX(0);
    expect(Math.abs(slide(always.cv))).toBeGreaterThan(0);
    expect(slide(kept.cv)).toBeCloseTo(slide(always.cv), 4);
  });

  it('is as he was, standing about, when it looks back: feet where they stood, the chest where it would be', () => {
    const kept = watched('fists');
    const always = watched('fists');
    for (let i = 0; i < 200; i++) for (const w of [kept, always]) {
      w.look(w === always || i < 120 || i >= 180);
      w.cv.sync([w.c], 0, 6, DT);
    }
    for (const name of ['torso', 'head', 'shoe']) for (let n = 0; n < (name === 'shoe' ? 2 : 1); n++) {
      const a = matrixAt(parts(kept.cv)[name]!, n).elements;
      const b = matrixAt(parts(always.cv)[name]!, n).elements;
      for (let k = 0; k < 16; k++) expect(a[k], `${name} ${n}`).toBeCloseTo(b[k]!, 4);
    }
  });

  it('knocked down out of sight, he is lying when it looks back', () => {
    const { c, cv, look } = watched('fists');
    for (let i = 0; i < 20; i++) cv.sync([c], 0, 6, DT);
    look(false);
    c.state = 'knocked';
    for (let i = 0; i < 60; i++) cv.sync([c], 0, 6, DT);
    look(true);
    cv.sync([c], 0, 6, DT);
    expect(origin(matrixAt(parts(cv).head!)).y).toBeLessThan(0.6);
  });
});

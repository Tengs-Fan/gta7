// The crouch (Character.crouch): slower and lower, less of him to hit, a steadier gun that points where it is drawn; gunmen use it.
import { describe, expect, it } from 'vitest';
import { neutralInput, type PlayerInput } from '../../src/sim/input';
import { CROUCH_SPEED } from '../../src/sim/player';
import { crouchDrop, weaponPose } from '../../src/sim/pose';
import { applyCharacterUpdate, captureCharacter } from '../../src/sim/snapshot';
import { aimAt, makeSim, roadPoint, teleport } from './helpers';

const DT = 1 / 60;
function scene() {
  const sim = makeSim({ ambient: false, police: false });
  const r = roadPoint(sim);
  teleport(sim, r.x, r.z);
  const step = (over: Partial<PlayerInput> = {}, n = 1) => {
    for (let i = 0; i < n; i++) sim.update(DT, { ...neutralInput(), aimDir: { x: 0, y: 0, z: 1 }, ...over });
  };
  return { sim, p: sim.player, step };
}

describe('the crouch', () => {
  it('goes down in a fifth of a second, moves slowly, and sprinting or jumping gets him up', () => {
    const { p, step } = scene();
    step({ crouch: true }, 14);
    expect(p.crouch).toBe(1);
    expect(crouchDrop(p)).toBeGreaterThan(0.35);
    step({ crouch: true, moveZ: 1 }, 60);
    expect(p.speed).toBeCloseTo(CROUCH_SPEED, 1);
    step({ crouch: true, moveZ: 1, sprint: true }, 60);
    expect(p.crouch).toBe(0);
    expect(p.speed).toBeGreaterThan(5);
    step({ crouch: true }, 40);
    expect(p.crouch).toBe(1);
    step({}, 14);
    expect(p.crouch).toBe(0);
  });

  it('a round at the height of a standing man’s head and shoulders passes over him, one at his chest does not', () => {
    const { sim, p } = scene();
    const c = sim.spawnCharacter('civilian', p.pos.x, p.pos.z + 8);
    c.brain = null;
    const ray = (h: number) => sim.combat.castRay(p.pos.x, c.pos.y + h, p.pos.z, 0, 0, 1, 20, p).character;
    expect(ray(1.55)).toBe(c);
    c.crouching = true;
    c.crouch = 1;
    expect(ray(1.55)).toBeNull();
    expect(ray(0.8)).toBe(c);
  });

  it('the gun is raised at the target from down there: the barrel’s line and the shot are one', () => {
    const { sim, p, step } = scene();
    p.inventory.give('pistol', 60);
    p.inventory.current = 'pistol';
    const c = sim.spawnCharacter('civilian', p.pos.x, p.pos.z + 10);
    c.brain = null;
    step({ crouch: true, aim: true }, 40);
    const up = weaponPose(p).tip.y - p.pos.y;
    expect(up).toBeLessThan(1.2);
    let from = -1;
    sim.events.on('shot', (e) => (from = e.fy - p.pos.y));
    sim.update(DT, aimAt(sim, { x: c.pos.x, y: c.pos.y + 1, z: c.pos.z }, { crouch: true, aim: true, fire: true, firePressed: true }));
    expect(from).toBeLessThan(1.25);
    expect(from).toBeGreaterThan(0.8);
    expect(c.health).toBeLessThan(c.maxHealth);
  });

  it('gunmen shooting it out get down and up again, and the snapshot carries it', () => {
    const { sim, p, step } = scene();
    p.maxHealth = p.health = 1e6;
    const lows = new Set<number>();
    const gunmen = [0, 1, 2, 3].map((i) => {
      const c = sim.spawnCharacter('gang', p.pos.x + i * 1.5 - 2, p.pos.z + 14);
      c.inventory.infinite = true;
      c.inventory.give('pistol', 999);
      c.brain = sim.peds.makeGangBrain(c.pos.x, c.pos.z);
      sim.peds.fight(c, p);
      return c;
    });
    let up = 0;
    for (let i = 0; i < 6 * 60; i++) {
      step();
      for (const c of gunmen) if (c.crouch === 1) lows.add(c.id); else if (c.crouch === 0) up++;
    }
    expect(lows.size).toBeGreaterThanOrEqual(2);
    expect(up).toBeGreaterThan(60);
    gunmen[0]!.crouch = 1;
    const twin = sim.spawnCharacter('gang', 0, 0);
    applyCharacterUpdate(twin, captureCharacter(gunmen[0]!), () => null as never);
    expect(twin.crouch).toBe(1);
  });
});

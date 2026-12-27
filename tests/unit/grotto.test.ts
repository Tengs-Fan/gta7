import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { cutFallsMouth, distantMountain, mountainMesh } from '../../src/render/country/alpine';
import { grottoSkin } from '../../src/render/country/grotto';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { SWIM_FLOAT, collideCharacterStatic, stepCharacter } from '../../src/sim/characterPhysics';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { stillhouse } from '../../src/sim/stillhouse';
import { WATER_Y } from '../../src/world/constants';
import { CROWN_STEP, crownGround } from '../../src/world/country/crown';
import { GROTTO_BOX, GROTTO_MOUTH, grottoBed, grottoCeiling, grottoDepth, grottoGround, grottoRay } from '../../src/world/country/grotto';
import { LANTERNS, STILL } from '../../src/world/country/stillhouse';
import { mkRect } from '../../src/world/layout';
import { input, makeSim, step, world } from './helpers';

describe('the water passage through the headwall', () => {
  it('has one entrance at lake level, with the original stream and solid mountain above', () => {
    const w = world();
    const { minX, minZ, maxX, maxZ } = GROTTO_BOX;
    for (let z = minZ; z <= maxZ; z++)
      for (let x = minX; x <= maxX; x++) {
        const upper = crownGround(x, z);
        if (z <= GROTTO_MOUTH.z || Math.abs(x - GROTTO_MOUTH.x) >= GROTTO_MOUTH.half) {
          expect(w.groundHeight(x, z)).toBeCloseTo(upper, 5);
          expect(grottoDepth(x, upper + 0.2, z)).toBe(0);
        }
        if (x === minX || x === maxX || z === minZ) expect(grottoCeiling(x, z)).toBe(Infinity);
      }
    expect(grottoDepth(-2430, 1.4, -87)).toBe(1);
    expect(grottoDepth(-2450, 0, -44)).toBe(0);
    const cover = buildCoverMap(w);
    for (const [x, z] of [
      [-2450, -56],
      [-2438, -61],
      [-2430, -82],
      [-2427, -86],
    ] as const) {
      const roof = grottoCeiling(x, z);
      expect(coverAt(cover, x, z)).toBeGreaterThan(roof);
      expect(coverAt(cover, x, z)).toBeLessThan(crownGround(x, z));
      expect(w.groundHeight(x, z, 1)).toBeCloseTo(grottoBed(x, z), 5);
      expect(w.riseRay(x, 1, z, 0, 1, 0, 0, 100)).toBeCloseTo(roof - 1, 5);
      expect(w.riseRay(x, 100, z, 0, -1, 0, 0, 120)).toBeCloseTo(100 - crownGround(x, z), 5);
    }
  });

  it('puts real rock between the whole mouth and the inner lights, even with no waterfall rendered', () => {
    for (let x = -2454; x <= -2446; x += 0.25)
      for (let y = -1; y <= 4; y += 0.25) {
        for (const [u, h, v] of [...LANTERNS, [-2432, 1, -73], [-2436, 4, -78], [-2422, 1, -75]] as const) {
          const hit = grottoRay(x, y, -49, u - x, h - y, v + 49, 0, 1);
          if (!(hit >= 0 && hit < 1)) throw new Error('Visibility from ' + [x, y] + ' to ' + [u, h, v]);
        }
      }
    expect(grottoRay(-2450, 0, -40, 0, 0, -1, 0, 16)).toBe(-1);
    expect(grottoRay(-2450, 0, -56, 0, 0, 1, 0, 16)).toBe(-1);
    expect(grottoRay(-2450, 0, -56, 1, 0, 0, 0, 10)).toBeGreaterThan(1);
  });

  it('stops swimmers and jumps under low rock without ejecting anyone onto the stream', () => {
    const sim = makeSim({ world: world(), police: false });
    const p = sim.player;
    let clearance = Infinity,
      high = -Infinity;
    // Swim diagonally across the entrance and try to jump ashore. Also press
    // up into the sloped ceiling on the east side of the dry floor.
    for (const [x, z] of [
      [-2450, -54],
      [-2430, -84],
    ]) {
      for (let i = 0; i < 64; i++) {
        const dx = Math.sin((i * Math.PI) / 32),
          dz = Math.cos((i * Math.PI) / 32);
        const wet = z === -54;
        p.state = wet ? 'swimming' : 'normal';
        Object.assign(p.pos, { x, y: wet ? WATER_Y - SWIM_FLOAT : STILL.plinth, z });
        Object.assign(p.vel, { x: 0, y: 0, z: 0 });
        p.onGround = true;
        p.speed = 0;
        p.moveSpeed = 5;
        for (let j = 0; j < 180; j++) {
          p.moveX = dx;
          p.moveZ = dz;
          p.wantJump = j % 33 === 0;
          stepCharacter(p, 1 / 30, sim);
          collideCharacterStatic(p, sim.world);
          clearance = Math.min(clearance, grottoCeiling(p.pos.x, p.pos.z) - p.pos.y - p.height);
          high = Math.max(high, p.pos.y);
        }
      }
    }
    expect(high).toBeLessThan(5);
    expect(clearance).toBeGreaterThan(0.05);
  });

  it('the near cut keeps the exact upper planes and the distant survey stays closed', () => {
    const bounds = mkRect(-2464, -64, -2416, -40);
    const skin = mountainMesh(CROWN_STEP, 8, bounds);
    const far = distantMountain(skin, world().layout, bounds);
    const size = skin.index!.count;
    cutFallsMouth(skin);
    expect(skin.index!.count).toBe(size + 4 * 3);
    const mat = new MeshBasicMaterial({ side: DoubleSide });
    const bank = new Mesh(skin, mat);
    const d = new Raycaster(new Vector3(-2450, 0, -42), new Vector3(0, 0, -1));
    expect(d.intersectObject(bank)).toHaveLength(0);
    expect(d.intersectObject(new Mesh(far, mat)).length).toBeGreaterThan(0);
    for (let x = -2454.5; x < -2445.5; x += 0.17) {
      for (let z = -50.04; z < -49; z += 0.15) {
        d.set(new Vector3(x, 18, z), new Vector3(0, -1, 0));
        expect(d.intersectObject(bank)[0]!.point.y).toBeCloseTo(crownGround(x, z), 4);
      }
    }
  });

  it('matches the rendered floor, pillars, soffit and roof with first-hit rays', () => {
    const mesh = new Mesh(grottoSkin(), new MeshBasicMaterial({ side: DoubleSide }));
    const eye = new Vector3(),
      dir = new Vector3();
    const ray = new Raycaster();
    for (const [x, z] of [
      [-2450, -51],
      [-2449.5, -59],
      [-2438, -61],
      [-2431, -72],
      [-2442, -78],
      [-2430, -87],
    ] as const) {
      const y = Math.max(0, grottoGround(x, z, WATER_Y) + 1.5);
      eye.set(x, y, z);
      for (let j = 0; j < 45; j++) {
        const t = j * 2.39996,
          q = j / 22 - 1;
        dir.set(Math.cos(t) * Math.sqrt(1 - q * q), q, Math.sin(t) * Math.sqrt(1 - q * q));
        ray.set(eye, dir);
        const face = ray.intersectObject(mesh)[0];
        const at = grottoRay(x, y, z, dir.x, dir.y, dir.z, 0, 55);
        if (face) expect(at, [x, z, j].join()).toBeCloseTo(face.distance, 4);
        else expect(at).toBe(-1);
      }
    }
  });
});

describe('a secret on the dry shelf', () => {
  it('keeps the interactions underground, lights the room and pays the cash once through a save/load', () => {
    const sim = makeSim({ world: world(), police: false });
    const { valve, till } = STILL;
    const go = (at: typeof valve | typeof till, upper = false) => {
      const x = at.x,
        z = at.z + 0.86;
      Object.assign(sim.player.pos, { x, y: sim.world.groundHeight(x, z, upper ? Infinity : 1), z });
      step(sim, 0.12);
    };
    const money = sim.progress.money;
    let gears = 0;
    sim.events.on('stillhousePower', () => gears++);
    go(valve, true);
    expect(sim.interactions.prompt() ?? '').not.toMatch(/wheel|till/i);
    sim.interactions.interact();
    expect(stillhouse(sim)).toBeUndefined();
    go(till);
    expect(sim.interactions.prompt()).toContain('locked');
    sim.interactions.interact();
    expect(sim.progress.money).toBe(money);
    go(valve);
    expect(sim.interactions.prompt()).toContain('red wheel');
    sim.interactions.interact();
    expect(serializeExt(sim)?.stillhouse).toBe('lit');
    go(till);
    expect(sim.interactions.prompt()).toContain('lift');
    sim.interactions.interact();
    expect(sim.progress.money).toBe(money + 640);
    expect(sim.interactions.prompt()).toContain('note');
    for (let i = 0; i < 4; i++) sim.interactions.interact();
    expect(sim.progress.money).toBe(money + 640);
    expect(gears).toBe(1);
    const next = makeSim({ world: world(), police: false });
    applyExt(next, parseExt(serializeExt(sim)));
    expect(stillhouse(next)?.stage).toBe('open');
    Object.assign(next.player.pos, sim.player.pos);
    step(next, 0.12, input());
    const cash = next.progress.money;
    expect(next.interactions.prompt()).toContain('note');
    next.interactions.interact();
    expect(next.progress.money).toBe(cash);
  });
});

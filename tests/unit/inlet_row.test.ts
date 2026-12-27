import { describe, expect, it } from 'vitest';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { boardingPoint } from '../../src/sim/activities/westwind';
import { CAPSTAN_DESK, WEST_END } from '../../src/sim/westEnd';
import { collectBlips } from '../../src/ui/mapRender';
import { CURB_H } from '../../src/world/constants';
import { GUIDES, HARBOUR_WALK, PIER_WALK } from '../../src/world/country/harbourWalk';
import { BOX_OFFICE, CAPSTAN, capstanDoor, INLET_SHOPS, MARINER } from '../../src/world/country/inletRow';
import { STEAM_CLOCK } from '../../src/world/country/steamClock';
import { input, makeSim, step, teleport, world } from './helpers';

describe('the north side of Inlet Street', () => {
  const w = world();

  it('keeps the Raven Head road and both cuts open, with the trees beyond the service walk', () => {
    for (const x of [-3560.5, -3436]) {
      for (let z = -15; z <= 10; z += 0.5) {
        expect(w.groundHeight(x, z)).toBe(CURB_H);
        expect(w.isFree(x, z, 0.6)).toBe(true);
      }
    }
    for (let z = -24; z <= 16; z++) {
      // The park approach shares the height of Raven Head's paved trail.
      expect(w.groundHeight(-3508, z)).toBe(z <= 11 ? CURB_H : 0);
      expect(w.isFree(-3508, z, 2.5)).toBe(true);
    }
    for (let x = -3598; x < -3415; x++) {
      expect(w.isFree(x, 8.5, 0.4)).toBe(true);
      expect(w.isFree(x, -14.25, 0.4)).toBe(true);
    }
  });

  it('gives the corner its curve and covers every roof without blocking the clock or the pavement', () => {
    const rain = buildCoverMap(w);
    for (const b of [...INLET_SHOPS, MARINER, CAPSTAN]) {
      const x = (b.minX + b.maxX) / 2;
      expect(w.isFree(x, b.maxZ - 0.9, 0.1)).toBe(false);
      expect(w.isFree(x, b.maxZ + 1, 0.4)).toBe(true);
      expect(coverAt(rain, x, -4)).toBeCloseTo(b.h);
    }
    for (let a = 0; a <= 1.56; a += 0.075) {
      const { x, z, radius } = CAPSTAN;
      const free = (r: number) => w.isFree(x + r * Math.cos(a), z + r * Math.sin(a), 0.2);
      expect(free(radius - 0.1)).toBe(false);
      expect(free(radius + 0.6)).toBe(true);
    }
    expect(w.isFree(STEAM_CLOCK.x, STEAM_CLOCK.z - 2, 0.45)).toBe(true);
  });

  it('walks from the plane around the printed route without jumping, swimming or cutting a corner', () => {
    const sim = makeSim({ police: false });
    const start = boardingPoint(0);
    teleport(sim, start.x, start.z);
    step(sim, 0.1);
    step(sim, 1 / 60, input({ interact: true }));
    step(sim, 1 / 60, input({ enterExit: true }));
    step(sim, 0.5);
    const p = sim.player.pos;
    expect(p.x).toBeCloseTo(boardingPoint(1).x);
    for (const { x, z } of GUIDES) {
      expect(w.isFree(x, z, 0.3)).toBe(false);
      expect(w.isFree(x - 2.5, z, 0.45)).toBe(true);
    }
    let low = p.y;
    for (const [x, z] of [...PIER_WALK, ...HARBOUR_WALK]) {
      let d = Math.hypot(x - p.x, z - p.z);
      const limit = Math.ceil(60 + d * 24);
      for (let i = 0; i < limit && d > 0.32; i++) {
        step(sim, 1 / 60, input({ moveZ: 1, sprint: d > 2, cameraYaw: Math.atan2(x - p.x, z - p.z) }));
        low = Math.min(p.y, low);
        d = Math.hypot(x - p.x, z - p.z);
      }
      expect(d, 'turn at ' + x + ', ' + z).toBeLessThan(0.33);
    }
    expect(low).toBeGreaterThanOrEqual(0);
    expect(sim.player.state).toBe('normal');
  });

  it('sells one double bill, with no charge while wanted or short of cash and no booth online', () => {
    const sim = makeSim({ police: false });
    const { x, z, price } = BOX_OFFICE;
    teleport(sim, x, z);
    step(sim, 0.1);
    const screens: string[] = [], payments: number[] = [];
    sim.events.on('screenOpen', event => screens.push(event.screen));
    sim.events.on('money', event => payments.push(event.amount));
    const funds = sim.progress.money;
    sim.wanted.setLevel(1);
    expect(sim.interactions.prompt()).toContain('police');
    sim.interactions.interact();
    expect(sim.progress.money).toBe(funds);
    sim.wanted.setLevel(0);
    sim.progress.money = price - 1;
    expect(sim.interactions.prompt()).toContain('need $7');
    sim.interactions.interact();
    expect(sim.progress.money).toBe(price - 1);
    expect(screens).toEqual([]);
    sim.progress.money = price;
    expect(sim.interactions.prompt()).toContain('double feature');
    sim.interactions.interact();
    expect(sim.progress.money).toBe(0);
    expect(payments).toEqual([-price]);
    expect(screens).toEqual(['mariner']);
    const online = makeSim({ multiplayer: true });
    teleport(online, x, z);
    expect(online.interactions.current()).toBeNull();
  });

  it('checks in at the brass doors, restores outside and leaves other western returns at West End', () => {
    const sim = makeSim();
    const { x, z, id } = CAPSTAN_DESK;
    teleport(sim, x, z);
    step(sim, 0.1);
    expect(sim.interactions.prompt()).toContain('Capstan Hotel');
    expect(collectBlips(sim, 0).find(b => b.x === x && b.kind === 'safehouse')?.detail).toBe('Capstan Hotel');
    const saves: string[] = [];
    sim.events.on('saveRequested', e => saves.push(e.poi));
    sim.interactions.interact();
    expect(saves).toEqual([id]);
    const saved = serializeExt(sim);
    expect(saved?.lodging).toBe(id);
    teleport(sim, -3508, 116);
    expect(serializeExt(sim)?.lodging).toBe(WEST_END.id);
    const fresh = makeSim();
    applyExt(fresh, parseExt(saved));
    const p = fresh.player.pos;
    expect(p).toMatchObject({ ...capstanDoor(3.35), y: CURB_H });
    expect(w.isFree(p.x, p.z, 0.5)).toBe(true);
    expect(collectBlips(makeSim({ multiplayer: true }), 0).some(b => b.x === x && b.kind === 'safehouse')).toBe(false);
  });
});

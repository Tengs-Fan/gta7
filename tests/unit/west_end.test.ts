import { describe, expect, it } from 'vitest';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { WEST_END } from '../../src/sim/westEnd';
import { collectBlips } from '../../src/ui/mapRender';
import { MARKET, PRODUCE_STANDS } from '../../src/world/country/harbour';
import { PAVILION } from '../../src/world/country/raven';
import { makeSim, step, teleport, world } from './helpers';

describe('Pacific Way', () => {
  const w = world();
  it('keeps the public market staffed during the day as you drive in, leaving the pavement open', () => {
    const sim = makeSim({ ambient: true, streetCrime: true, startHour: 13 });
    teleport(sim, -2660, 116);
    step(sim, 1);
    expect(sim.peds.life.sellers).toBe(0);
    teleport(sim, -2730, 116);
    step(sim, 1);
    const selling = () => sim.characters.filter(c => c.owner === 'ped' && !c.removed && c.act === 'wait' && PRODUCE_STANDS.includes(c.pos.x));
    expect(selling().length).toBeGreaterThanOrEqual(2);
    for (const c of selling()) {
      expect(w.isFree(c.pos.x, c.pos.z, 0.36)).toBe(true);
      expect(c.pos.z).toBeLessThan(105);
      expect(c.heading).toBe(0);
    }
    sim.clock.set(22);
    teleport(sim, -2630, 116);
    step(sim, 2);
    teleport(sim, MARKET.x, MARKET.z + 9);
    sim.populate();
    expect(selling().length).toBe(0);
  });

  it('lets the player save at the hotel and resume on its sidewalk after a western autosave', () => {
    const sim = makeSim();
    expect(serializeExt(sim)?.lodging).toBeUndefined();
    teleport(sim, WEST_END.x, WEST_END.z);
    expect(w.isFree(WEST_END.x, WEST_END.z, 0.5)).toBe(true);
    expect(sim.interactions.prompt()).toContain('West End Hotel');
    expect(collectBlips(sim, 0).find(b => b.kind === 'safehouse' && b.x < -2500)?.detail).toBe('West End Hotel');
    const saves: string[] = [];
    sim.events.on('saveRequested', e => saves.push(e.poi));
    sim.player.health = 23;
    sim.interactions.interact();
    expect(saves).toEqual([WEST_END.id]);
    expect(sim.player.health).toBe(sim.player.maxHealth);
    expect(serializeExt(sim)?.lodging).toBe(WEST_END.id);
    teleport(sim, PAVILION.x, PAVILION.z);
    const saved = parseExt(serializeExt(sim));
    const loaded = makeSim({ ambient: true });
    applyExt(loaded, saved);
    loaded.populate();
    step(loaded, 0.3);
    const { x, y, z } = loaded.player.pos;
    expect(Math.hypot(x - WEST_END.x, z - WEST_END.z)).toBeCloseTo(2);
    expect(w.isFree(x, z, 0.5)).toBe(true);
    expect(y).toBeCloseTo(w.groundHeight(x, z));
    expect(w.isOnRoad(x, z)).toBe(false);
    teleport(loaded, 90, 90);
    expect(serializeExt(loaded)?.lodging).toBeUndefined();
    expect(parseExt({ lodging: 'anywhere' })?.lodging).toBeUndefined();
  });

  it('does not advertise a hotel save in multiplayer', () => {
    const sim = makeSim({ multiplayer: true });
    expect(sim.interactions.markers.find(m => m.id === WEST_END.id)).toBeUndefined();
  });
});

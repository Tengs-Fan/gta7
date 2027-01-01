// A market transaction, a walk across the block, and clothes to take home.
import { describe, expect, it } from 'vitest';
import { multiplayerInteractions } from '../../src/net/mpPlaces';
import { BLUE_HOUR_OUTFIT, nextOutfit, outfitOf, ownedOutfits } from '../../src/sim/outfits';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { GOODS, MP_NO_OUTFITS } from '../../src/sim/shops';
import { blockedWalk } from '../../src/sim/shortWalk';
import { Sim } from '../../src/sim/sim';
import { WEST_END } from '../../src/sim/westEnd';
import { collectBlips, gpsRoute, waypointReach } from '../../src/ui/mapRender';
import { WEST_BUILDINGS } from '../../src/world/country/westBlocks';
import { MARKET, SUNWARD } from '../../src/world/country/westPlaza';
import { BLUE_HOUR, HARBOUR_POLICE, SOUTH_CLINIC } from '../../src/world/country/westServices';
import { input, step, teleport, world } from './helpers';
import { behind, DT, stepSlots } from './mp_helpers';

const w = world();
const game = (multiplayer = false) => new Sim({ world: w, ambient: false, police: false, multiplayer });
const buy = (sim: Sim) => step(sim, DT, input({ interact: true }));

describe('Southbank services', () => {
  it('maps one icon per business and civic door, at its actual accessible frontage', () => {
    const sim = game();
    for (const at of [SOUTH_CLINIC, HARBOUR_POLICE, BLUE_HOUR]) {
      const lot = WEST_BUILDINGS[at.building]!;
      expect(lot.front).toBe('W');
      expect(lot.minX - at.x).toBeCloseTo(1.3);
      expect(at.z).toBeCloseTo((lot.minZ + lot.maxZ) / 2);
      expect(w.isFree(at.x, at.z, 0.5)).toBe(true);
    }
    for (const map of [false, true]) {
      const pins = collectBlips(sim, 0, 0, { map });
      for (const [at, kind, detail] of [[SUNWARD, 'deli', 'Sunward'], [BLUE_HOUR, 'clothes', BLUE_HOUR.name],
        [HARBOUR_POLICE, 'police', HARBOUR_POLICE.name], [SOUTH_CLINIC, 'hospital', SOUTH_CLINIC.name]] as const) {
        const near = pins.filter(p => p.kind === kind && Math.hypot(at.x - p.x, at.z - p.z) < 6);
        expect(near).toHaveLength(1);
        expect(near[0]).toMatchObject({ x: at.x, z: at.z, detail: expect.stringContaining(detail) });
      }
    }
    teleport(sim, MARKET.job.x, MARKET.job.z);
    expect(sim.interactions.current()?.kind).not.toBe('goods');
  });

  it('takes payment at the honour box even after hours, capped at full health', () => {
    const sim = game();
    sim.clock.set(23);
    teleport(sim, SUNWARD.x, SUNWARD.z);
    sim.player.health = 69;
    sim.progress.money = SUNWARD.price * 2;
    const receipts: number[] = [];
    sim.events.on('money', e => receipts.push(e.amount));
    expect(sim.interactions.prompt()).toContain(`$${SUNWARD.price}, +${GOODS.snack.health} health`);
    buy(sim);
    expect(sim.player.health).toBe(89);
    buy(sim);
    expect(sim.player.health).toBe(sim.player.maxHealth);
    sim.player.health = 69;
    buy(sim);
    expect(sim.player.health).toBe(69);
    expect(sim.progress.money).toBe(0);
    expect(receipts).toEqual([-4, -4]);
    sim.player.pos.y = 6;
    expect(sim.interactions.current()).toBeNull();
  });

  it('sells the local denim wash only here and remembers the wardrobe and the same door after a reload', () => {
    const sim = game();
    teleport(sim, BLUE_HOUR.x, BLUE_HOUR.z);
    const id = sim.interactions.current()!.id;
    const special = BLUE_HOUR_OUTFIT;
    expect(sim.interactions.prompt()).toContain(`${special.name} ($${special.price})`);
    sim.progress.money = special.price - 1;
    buy(sim);
    expect(sim.controlLock).toBe(0);
    expect(ownedOutfits(sim).has(special.id)).toBe(false);
    sim.progress.money = special.price;
    buy(sim);
    expect(sim.progress.money).toBe(0);
    expect(sim.controlLock).toBeGreaterThan(0);
    expect(outfitOf(sim.player.appearance)?.id).toBe('own');
    step(sim, 1.2);
    expect(outfitOf(sim.player.appearance)).toBe(special);
    const loaded = game();
    applyExt(loaded, parseExt(JSON.parse(JSON.stringify(serializeExt(sim)))));
    expect(loaded.player.pos.z).toBeCloseTo(WEST_END.z);
    expect(outfitOf(loaded.player.appearance)).toBe(special);
    teleport(loaded, BLUE_HOUR.x, BLUE_HOUR.z);
    expect(loaded.interactions.current()?.id).toBe(id);
    expect(loaded.interactions.prompt()).not.toContain('$');
    loaded.progress.money = 0;
    buy(loaded);
    step(loaded, 1.2);
    expect(outfitOf(loaded.player.appearance)?.id).toBe('own');
    expect(nextOutfit(loaded, 0)).toBe(special);
    for (const [dz, expected] of [[-2.92, 'black'], [2.92, 'cream']] as const) {
      teleport(loaded, BLUE_HOUR.x, BLUE_HOUR.z + dz);
      loaded.progress.money = 300;
      buy(loaded);
      step(loaded, 1.2);
      const worn = outfitOf(loaded.player.appearance)!;
      expect(worn.id).toBe(expected);
      expect(loaded.progress.money).toBe(300 - worn.price);
    }
  });

  it('allows a window buyer to change back at the door without buying the house jacket', () => {
    const sim = game();
    teleport(sim, BLUE_HOUR.x, BLUE_HOUR.z - 2.92);
    sim.progress.money = nextOutfit(sim, 1)!.price;
    buy(sim);
    step(sim, 1.2);
    expect(sim.progress.money).toBe(0);
    teleport(sim, BLUE_HOUR.x, BLUE_HOUR.z);
    expect(sim.interactions.prompt()).toContain('blue denim');
    buy(sim);
    step(sim, 1.2);
    expect(outfitOf(sim.player.appearance)?.id).toBe('own');
    expect(ownedOutfits(sim).has(BLUE_HOUR_OUTFIT.id)).toBe(false);
  });

  it('leads through clear aisles from the bridges, each door and the job, including a short errand within the hall', () => {
    const sim = game();
    expect(waypointReach(SUNWARD.x, SUNWARD.z)).toBeLessThan(5);
    for (const start of [WEST_END, { x: -3564, z: 756 }, { x: -3428, z: 776 }, MARKET.job,
      SOUTH_CLINIC, HARBOUR_POLICE, BLUE_HOUR, SUNWARD]) {
      teleport(sim, start.x, start.z);
      for (const goal of [SUNWARD, BLUE_HOUR, MARKET.job]) {
        if (start === goal) continue;
        const route = gpsRoute(sim, goal.x, goal.z, 0, true);
        expect(route.at(-1)).toMatchObject({ x: goal.x, z: goal.z });
        let length = 0;
        for (let i = 1; i < route.length; i++) {
          const a = route[i - 1]!, b = route[i]!;
          expect(blockedWalk(w, a, b), JSON.stringify([a, b])).toBeNull();
          length += Math.hypot(a.x - b.x, a.z - b.z);
        }
        if (start === MARKET.job && goal === SUNWARD) expect(length).toBeLessThan(40);
        if (start === BLUE_HOUR && goal === SUNWARD) expect(length).toBeLessThan(136);
      }
    }
  });

  it('can turn out of the aisle even with the player pressed up against the honour box', () => {
    const sim = game();
    teleport(sim, SUNWARD.x, SUNWARD.z - 0.59);
    expect(sim.interactions.current()?.id).toBe('sunward');
    const route = gpsRoute(sim, BLUE_HOUR.x, BLUE_HOUR.z, 0, true);
    expect(route[1]!.z).toBeGreaterThan(sim.player.pos.z);
    for (let i = 1; i < route.length; i++) expect(blockedWalk(w, route[i - 1]!, route[i]!)).toBeNull();
  });

  it('discharges locally with the usual bill and keeps a simultaneous respawn clear of the first player', () => {
    const sim = game(true);
    const guest = sim.addPlayer(MARKET.x, MARKET.z);
    teleport(sim, BLUE_HOUR.x, BLUE_HOUR.z);
    for (const slot of sim.players) {
      slot.progress.money = 500;
      sim.playerDied(slot);
      sim.finishRespawn(slot);
      expect(slot.progress.money).toBe(400);
      const { x, z } = slot.character.pos;
      expect(Math.hypot(x - SOUTH_CLINIC.x, z - SOUTH_CLINIC.z)).toBeLessThan(3);
      expect(w.isFree(x, z, 0.5)).toBe(true);
    }
    const { x, z } = guest.character.pos;
    expect(Math.hypot(x - sim.player.pos.x, z - sim.player.pos.z)).toBeGreaterThan(1.4);
    sim.bustPlayer();
    sim.finishRespawn();
    expect(sim.player.pos).toMatchObject({ x: HARBOUR_POLICE.x, z: HARBOUR_POLICE.z });
    expect(sim.progress.money).toBe(300);
  });

  it.each([['Cedar Pier', -3900, 53], ['the lodge', -3388, -881], ['Tideglass', -3260, 298], ['Opal Lookout', -2455, 120]])(
    'takes a player down at %s to the coast\'s own clinic and police', (_, x, z) => {
      const sim = game();
      for (const [busted, at] of [[false, SOUTH_CLINIC], [true, HARBOUR_POLICE]] as const) {
        teleport(sim, x, z);
        if (busted) sim.bustPlayer();
        else sim.playerDied(sim.players[0]!);
        sim.finishRespawn();
        expect(Math.hypot(sim.player.pos.x - at.x, sim.player.pos.z - at.z)).toBeLessThan(3);
      }
    });

  it('predicts the same offers in multiplayer, charging only the customer and keeping team colours', () => {
    const sim = game(true);
    const guest = sim.addPlayer(SUNWARD.x, SUNWARD.z);
    const client = multiplayerInteractions(w, () => null);
    const act = () => stepSlots(sim, DT, s => behind(s.character, { interact: s === guest }));
    const balance = sim.progress.money;
    guest.character.health = 67;
    guest.progress.money = 200;
    expect(client.prompt(guest)).toBe(sim.interactions.prompt(guest));
    act();
    expect(guest.progress.money).toBe(196);
    expect(guest.character.health).toBe(87);
    expect(sim.progress.money).toBe(balance);
    const shirt = guest.character.appearance.shirt;
    Object.assign(guest.character.pos, { x: BLUE_HOUR.x, z: BLUE_HOUR.z });
    expect(client.prompt(guest)).toBe(MP_NO_OUTFITS);
    expect(sim.interactions.prompt(guest)).toBe(MP_NO_OUTFITS);
    act();
    expect(guest.progress.money).toBe(196);
    expect(guest.character.appearance.shirt).toBe(shirt);
    guest.character.pos.y = 12;
    expect(client.current(guest)).toBeNull();
    expect(sim.interactions.current(guest)).toBeNull();
  });
});

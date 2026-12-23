// The shops with a room to walk into (world/shops.ts, sim/shops.ts): in and out by the door and nowhere else, the way round
// what stands in the room, the clerk and the customers, E at the shelves, the hold-up from hands up to the shut shop, and
// what a save keeps of it.

import { describe, expect, it } from 'vitest';
import { shopsOf, ALARM, BAGGING, GOODS, HANDS_UP, SHUT, WARY, type Shop } from '../../src/sim/shops';
import type { Sim } from '../../src/sim/sim';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { storefrontPlan } from '../../src/render/city/storefronts';
import { SHOPS } from '../../src/render/textures';
import type { Place } from '../../src/world/shops';
import { input, makeSim, step, teleport } from './helpers';

const FRONT_NAME: Record<string, string> = { deli: 'DELI' };

function atPlace(k = 0, opts: { police?: boolean; ambient?: boolean } = {}): { sim: Sim; place: Place; shop: Shop } {
  const sim = makeSim({ police: false, ...opts });
  const place = sim.world.places.list[k]!;
  teleport(sim, place.outside.x, place.outside.z);
  step(sim, 1 / 60);
  return { sim, place, shop: shopsOf(sim)[k]! };
}

/** Walks the player straight towards a spot for `s` seconds; how near he came. */
function walk(sim: Sim, x: number, z: number, s: number): number {
  const p = sim.player;
  let best = Infinity;
  for (let t = 0; t < s; t += 1 / 60) {
    step(sim, 1 / 60, input({ moveZ: 1, cameraYaw: Math.atan2(x - p.pos.x, z - p.pos.z) }));
    best = Math.min(best, Math.hypot(p.pos.x - x, p.pos.z - z));
    if (best < 0.25) break;
  }
  return best;
}

/** The player at the counter with his pistol up, aimed at the clerk. */
function holdUp(sim: Sim, shop: Shop, seconds: number, aim = true): void {
  const p = sim.player;
  const c = shop.clerk!;
  const yaw = Math.atan2(c.pos.x - p.pos.x, c.pos.z - p.pos.z);
  const dir = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
  step(sim, seconds, input({ aim, cameraYaw: yaw, aimDir: dir, aimOrigin: { x: p.pos.x - dir.x * 2, y: p.pos.y + 1.5, z: p.pos.z - dir.z * 2 } }));
}

/** A shop whose clerk does as he is told, with the player armed at the counter. */
function robbed(ambient = false): { sim: Sim; place: Place; shop: Shop } {
  const s = atPlace(0, { police: true, ambient });
  s.shop.rng.chance = () => false;
  teleport(s.sim, s.place.pay.x, s.place.pay.z);
  s.sim.player.inventory.give('pistol', 60);
  s.sim.player.inventory.current = 'pistol';
  return s;
}

describe('a room behind the front', () => {
  it('stands behind a front of its own kind, inside its building', () => {
    const sim = makeSim();
    const plan = storefrontPlan(sim.world.layout);
    for (const p of sim.world.places.list) {
      const f = plan.find((o) => o.building === p.spec.building && o.side === p.spec.side && o.index === p.spec.quad)!;
      expect(SHOPS[f.shop]!.name).toBe(FRONT_NAME[p.spec.kind]);
      expect(Math.hypot(f.x - p.at(p.plan.w / 2, 0).x, f.z - p.at(p.plan.w / 2, 0).z)).toBeLessThan(0.01);
      const t = sim.world.layout.buildings.find((b) => b.id === p.spec.building)!.tiers[0]!;
      expect(p.rect.minX).toBeGreaterThan(t.minX);
      expect(p.rect.maxX).toBeLessThan(t.maxX);
      expect(p.rect.minZ).toBeGreaterThan(t.minZ);
      expect(p.rect.maxZ).toBeLessThan(t.maxZ);
    }
  });

  it('is walked into by the door, and only there', () => {
    const { sim, place } = atPlace();
    expect(walk(sim, place.inside.x, place.inside.z, 3)).toBeLessThan(0.3);
    expect(place.contains(sim.player.pos.x, sim.player.pos.z)).toBe(true);
    expect(walk(sim, place.outside.x, place.outside.z, 3)).toBeLessThan(0.3);
    for (const x of [0.5, 2, 3.5]) {
      const out = place.at(x, -1.2);
      const into = place.at(x, 1.5);
      teleport(sim, out.x, out.z);
      expect(walk(sim, into.x, into.z, 1.5)).toBeGreaterThan(1);
      expect(place.contains(sim.player.pos.x, sim.player.pos.z)).toBe(false);
    }
  });

  it('keeps the player off its walls, its counter and its shelves', () => {
    const { sim, place } = atPlace();
    const { w, d } = place.plan;
    for (const [x, z] of [[w + 2, d / 2], [w / 2, d + 2], [-2, d / 2], [w + 2, d + 2]] as const) {
      teleport(sim, place.inside.x, place.inside.z);
      const to = place.at(x, z);
      walk(sim, to.x, to.z, 3);
      const at = place.local(sim.player.pos.x, sim.player.pos.z);
      expect(at.x).toBeGreaterThan(0.2);
      expect(at.x).toBeLessThan(w - 0.2);
      expect(at.d).toBeLessThan(d - 0.2);
      for (const s of place.plan.solids) expect(at.x > s.x0 && at.x < s.x1 && at.d > s.d0 && at.d < s.d1).toBe(false);
    }
  });

  it('shows through its window, which stops the camera', () => {
    const { sim, place } = atPlace();
    const out = place.at(2.6, -3);
    const till = place.till;
    expect(sim.world.lineOfSight(out.x, 1.7, out.z, till.x, till.y + 0.4, till.z)).toBe(true);
    const side = place.at(-2, 2);
    expect(sim.world.lineOfSight(side.x, 1.7, side.z, till.x, till.y + 0.4, till.z)).toBe(false);
  });

  it('is no free ground for what is put down in the street', () => {
    const { sim, place } = atPlace();
    const mid = place.pay;
    expect(sim.world.isFree(mid.x, mid.z, 0.4)).toBe(false);
    expect(sim.world.isFree(mid.x, mid.z, 0.4, false, true)).toBe(true);
    const near = sim.world.findFreeSpot(place.at(-1, 3).x, place.at(-1, 3).z, 0.4)!;
    expect(sim.world.places.containing(near.x, near.z)).toBeNull();
  });

  it('is found in and out from anywhere in it', () => {
    const { sim, place } = atPlace();
    const c = shopsOf(sim)[0]!.customers[0]!.c;
    shopsOf(sim)[0]!.customers.length = 0;
    for (const from of [...place.goods, place.clerk]) {
      c.brain!.mode = 'shop';
      c.pos.x = from.x;
      c.pos.z = from.z;
      const go = (x: number, z: number): number => {
        let d = 9;
        for (let t = 0; t < 14 && d > 0.3; t += 1 / 60) {
          d = sim.peds.steerTo(c, x, z, 1.4, 1 / 60);
          step(sim, 1 / 60);
        }
        c.moveSpeed = 0;
        return d;
      };
      expect(go(place.outside.x, place.outside.z)).toBeLessThan(0.35);
      expect(go(from.x, from.z)).toBeLessThan(0.35);
    }
  });
});

describe('the people in it', () => {
  it('stand there while a player is about, and only then', () => {
    const { sim, shop, place } = atPlace();
    expect(shop.clerk?.alive).toBe(true);
    expect(shop.customers.length).toBeGreaterThan(0);
    const clerk = shop.clerk!;
    teleport(sim, place.door.x + 300, place.door.z);
    step(sim, 0.1);
    expect(shop.staffed).toBe(false);
    expect(sim.characters.includes(clerk)).toBe(false);
  });

  it('shop, pay and leave, and others come in from the pavement', () => {
    const { sim, shop, place } = atPlace();
    const first = shop.customers.map((o) => o.c);
    let paid = false;
    for (let t = 0; t < 180; t++) {
      step(sim, 1);
      paid ||= shop.customers.some((o) => o.state === 'pay');
    }
    expect(paid).toBe(true);
    for (const c of first) expect(shop.customers.some((o) => o.c === c)).toBe(false);
    for (const c of first) if (!c.removed) expect(place.contains(c.pos.x, c.pos.z)).toBe(false);
  });

  it('greets whoever comes in', () => {
    const { sim, place } = atPlace();
    const said: string[] = [];
    sim.events.on('subtitle', (e) => said.push(e.speaker));
    teleport(sim, place.pay.x, place.pay.z);
    step(sim, 0.1);
    expect(said.length).toBe(1);
  });
});

describe('E at a shelf', () => {
  it('sells a drink or a snack that heals', () => {
    const { sim, place } = atPlace();
    const g = place.goods[0]!;
    teleport(sim, g.x, g.z);
    sim.player.health = 40;
    sim.progress.money = 10;
    expect(sim.interactions.prompt()).toContain(GOODS[g.item].name);
    step(sim, 1 / 60, input({ interact: true }));
    expect(sim.progress.money).toBe(10 - GOODS[g.item].price);
    expect(sim.player.health).toBeGreaterThanOrEqual(40 + GOODS[g.item].health);
    sim.progress.money = 1;
    step(sim, 1 / 60, input({ interact: true }));
    expect(sim.progress.money).toBe(1);
  });
});

describe('a hold-up', () => {
  it('fills a bag while the robber minds the door, and the alarm brings the police', () => {
    const { sim, shop, place } = robbed();
    const back = place.at(2.6, 3.4);
    teleport(sim, back.x, back.z);
    let alarms = 0;
    sim.events.on('shopAlarm', () => alarms++);
    holdUp(sim, shop, 0.2);
    expect(shop.robbery?.state).toBe('handsUp');
    expect(shop.clerk!.act).toBe(1);
    expect(shop.customers.every((o) => o.state === 'cower' || o.state === 'run')).toBe(true);
    // He looks away; the clerk goes on.
    step(sim, HANDS_UP + 0.5);
    expect(shop.robbery?.state).toBe('bagging');
    step(sim, BAGGING);
    expect(shop.robbery?.state).toBe('bagged');
    expect(sim.wanted.level).toBe(0);
    const before = sim.progress.money;
    walk(sim, place.pay.x, place.pay.z, 4);
    step(sim, 0.1);
    expect(sim.progress.money).toBeGreaterThan(before + 100);
    expect(alarms).toBe(1);
    expect(sim.wanted.level).toBe(2);
  });

  it('comes to nothing when he puts his gun away, but the alarm', () => {
    const { sim, shop } = robbed();
    holdUp(sim, shop, 0.2);
    sim.player.inventory.current = 'fists';
    const before = sim.progress.money;
    step(sim, 4);
    expect(shop.robbery).toBeNull();
    expect(sim.progress.money).toBe(before);
    expect(sim.wanted.level).toBe(2);
  });

  it('may end with the clerk pulling a gun', () => {
    const { sim, shop } = robbed();
    shop.rng.chance = () => true;
    holdUp(sim, shop, 0.2);
    expect(shop.clerk!.brain!.mode).toBe('fight');
    expect(shop.clerk!.inventory.current).toBe('pistol');
    step(sim, 4);
    expect(sim.player.health).toBeLessThan(100);
  });

  it('shuts the shop, which stays wary after, and both are saved', () => {
    const { sim, shop, place } = robbed();
    holdUp(sim, shop, HANDS_UP + BAGGING + 1);
    step(sim, 0.2);
    expect(shop.closing).toBe(true);
    sim.wanted.clear();
    const out = place.at(5.7, -14);
    teleport(sim, out.x, out.z);
    step(sim, ALARM + 20);
    expect(shop.shut).toBeGreaterThan(SHUT - 30);
    expect(shop.clerk).toBeNull();
    teleport(sim, place.outside.x, place.outside.z);
    expect(walk(sim, place.inside.x, place.inside.z, 1.5)).toBeGreaterThan(0.8);

    const again = makeSim();
    applyExt(again, parseExt(JSON.parse(JSON.stringify(serializeExt(sim)))));
    expect(shopsOf(again)[0]!.shut).toBeGreaterThan(SHUT - 40);

    shop.shut = 0.01;
    step(sim, 0.1);
    expect(shop.wary).toBeGreaterThan(WARY - 1);
    expect(walk(sim, place.inside.x, place.inside.z, 3)).toBeLessThan(0.3);
  });

  it('is followed in by the police', () => {
    const { sim, shop, place } = robbed(true);
    holdUp(sim, shop, HANDS_UP + BAGGING + 1);
    sim.player.inventory.current = 'fists';
    const deep = place.at(2.4, 7);
    teleport(sim, deep.x, deep.z);
    let came = false;
    for (let t = 0; t < 90 && !came; t++) {
      sim.player.health = 100;
      step(sim, 1);
      came = sim.playerDown || sim.characters.some((c) => c.isLaw && c.alive && place.contains(c.pos.x, c.pos.z));
    }
    expect(came).toBe(true);
  });
});

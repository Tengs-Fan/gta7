// The shops with a room to walk into (world/shops.ts, sim/shops.ts): in and out by the door and nowhere else, the way round
// what stands in the room, the clerk and the customers, E at the shelves, the hold-up from hands up to the shut shop, and
// what a save keeps of it.

import { describe, expect, it } from 'vitest';
import { shopsOf, ALARM, BAGGING, GOODS, HANDS_UP, SHUT, WARY, type Shop } from '../../src/sim/shops';
import type { Sim } from '../../src/sim/sim';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { storefrontPlan } from '../../src/render/city/storefronts';
import { DOOR_U, SHOPS } from '../../src/render/textures';
import { frontageSplit } from '../../src/render/city';
import { OUTFITS, outfitOf } from '../../src/sim/outfits';
import { DINNER_BASE, DINNERS, type DinnerJob, type TipJob } from '../../src/sim/activities/placeJobs';
import { activityRecords } from '../../src/sim/activities/records';
import type { Place, Places } from '../../src/world/shops';
import { input, makeSim, step, teleport } from './helpers';

const FRONT_NAME: Record<string, string> = { deli: 'DELI', liquor: 'LIQUOR', diner: 'DINER', clothes: 'SURF SHOP', bar: 'BAR' };

function atPlace(k = 0, opts: { police?: boolean; ambient?: boolean } = {}): { sim: Sim; place: Place; shop: Shop } {
  const sim = makeSim({ police: false, shopPeople: true, ...opts });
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
    const plan = storefrontPlan(sim.world.layout, sim.world.places);
    for (const p of sim.world.places.list) {
      const b = sim.world.layout.buildings.find((o) => o.id === p.spec.building)!;
      const t = b.tiers[0]!;
      if (p.spec.kind === 'guns') {
        // The front a gun shop's wall is split into round its door (render/city/buildings.ts), the door where its POI stands.
        const poi = sim.world.layout.pois.find((o) => o.id === p.spec.poi)!;
        const at = (poi.x - p.ax) * p.ux + (poi.z - p.az) * p.uz;
        const len = p.spec.side === 'N' ? t.maxX - t.minX : t.maxZ - t.minZ;
        const split = frontageSplit(len, { at, u: DOOR_U[SHOPS.findIndex((o) => o.name === 'GUNS')]!, pull: 2 });
        expect(b.special).toBe('gunshop');
        expect(split.door).toBe(p.spec.quad);
        expect([split.edges[split.door], split.edges[split.door + 1]]).toEqual(p.spec.run);
        expect(Math.hypot(p.door.x - poi.x, p.door.z - poi.z)).toBeLessThan(3.2);
      } else {
        const f = plan.find((o) => o.building === p.spec.building && o.side === p.spec.side && o.index === p.spec.quad)!;
        expect(SHOPS[f.shop]!.name, p.spec.id).toBe(FRONT_NAME[p.spec.kind]);
        expect(Math.hypot(f.x - p.at(p.plan.w / 2, 0).x, f.z - p.at(p.plan.w / 2, 0).z)).toBeLessThan(0.01);
      }
      expect(p.rect.minX).toBeGreaterThan(t.minX);
      expect(p.rect.maxX).toBeLessThan(t.maxX);
      expect(p.rect.minZ).toBeGreaterThan(t.minZ);
      expect(p.rect.maxZ).toBeLessThan(t.maxZ);
    }
  });

  it('puts its own sign over its front, where the city would have hung another', () => {
    const { layout, places } = makeSim().world;
    // (The grid's rooms were put behind fronts of their kind; a plan that bends finds them others, and changes the signs.)
    if (!layout.shape) expect(storefrontPlan(layout, places)).toEqual(storefrontPlan(layout));
    const pawn = storefrontPlan(layout).find((f) => SHOPS[f.shop]!.name === 'PAWN')!;
    const behind = (key: string) => (key === `${pawn.building}:${pawn.side}:${pawn.index}` ? places.list.find((p) => p.spec.kind === 'bar') : undefined);
    const moved = storefrontPlan(layout, { behind } as Places).find((f) => f.building === pawn.building && f.side === pawn.side && f.index === pawn.index)!;
    expect(SHOPS[moved.shop]!.name).toBe('BAR');
  });

  it('is walked into from the pavement and up to its counter, every one of them', () => {
    const sim = makeSim({ police: false });
    for (const p of sim.world.places.list) {
      teleport(sim, p.outside.x, p.outside.z);
      expect(walk(sim, p.inside.x, p.inside.z, 3), p.spec.id).toBeLessThan(0.3);
      for (let k = 0; k < 20; k++) {
        const w = p.walk(sim.player.pos.x, sim.player.pos.z, p.pay.x, p.pay.z);
        walk(sim, w.x, w.z, 2);
      }
      expect(Math.hypot(sim.player.pos.x - p.pay.x, sim.player.pos.z - p.pay.z), p.spec.id).toBeLessThan(0.6);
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
    expect(sim.interactions.prompt()).toContain(GOODS[g.item!].name);
    step(sim, 1 / 60, input({ interact: true }));
    expect(sim.progress.money).toBe(10 - GOODS[g.item!].price);
    expect(sim.player.health).toBeGreaterThanOrEqual(40 + GOODS[g.item!].health);
    sim.progress.money = 1;
    step(sim, 1 / 60, input({ interact: true }));
    expect(sim.progress.money).toBe(1);
  });
});

describe('the other kinds', () => {
  const at = (kind: string): { sim: Sim; place: Place; shop: Shop } => atPlace(makeSim().world.places.list.findIndex((p) => p.spec.kind === kind));

  it('a diner seats the player at its counter, where he eats, and gets up again', () => {
    const { sim, place, shop } = at('diner');
    for (const o of shop.customers) o.c.removed = true;
    step(sim, 0.1);
    const g = place.goods[2]!;
    teleport(sim, g.x, g.z);
    sim.player.health = 20;
    sim.progress.money = 50;
    expect(sim.interactions.prompt()).toContain(GOODS.meal.name);
    step(sim, 1 / 60, input({ interact: true }));
    expect(sim.progress.money).toBe(50 - GOODS.meal.price);
    step(sim, 3);
    expect(sim.player.sit).toBe(1);
    expect(Math.hypot(sim.player.pos.x - g.seat!.x, sim.player.pos.z - g.seat!.z)).toBeLessThan(0.05);
    expect(sim.player.pos.y).toBeCloseTo(place.floor, 1);
    step(sim, 5);
    expect(sim.player.sit).toBe(0);
    expect(sim.player.health).toBeGreaterThan(75);
    expect(sim.player.health).toBeLessThan(85);
    expect(walk(sim, place.at(3.8, 4).x, place.at(3.8, 4).z, 3)).toBeLessThan(0.3);
  });

  it('a bar pours him a pint or a whiskey on a stool, each good for its own health', () => {
    for (const [i, item] of [[0, 'pint'], [1, 'whiskey']] as const) {
      const { sim, place, shop } = at('bar');
      for (const o of shop.customers) o.c.removed = true;
      step(sim, 0.1);
      const g = place.goods[i]!;
      teleport(sim, g.x, g.z);
      sim.player.health = 20;
      sim.progress.money = 50;
      expect(sim.interactions.prompt()).toContain(GOODS[item].name);
      step(sim, 1 / 60, input({ interact: true }));
      expect(sim.progress.money).toBe(50 - GOODS[item].price);
      step(sim, 3);
      expect(sim.player.sit).toBe(1);
      expect(sim.player.act).toBe(item);
      step(sim, 5);
      expect(sim.player.sit).toBe(0);
      expect(sim.player.act).toBe('none');
      expect(Math.abs(sim.player.health - 20 - GOODS[item].health)).toBeLessThan(3);
    }
  });

  it('a clothes shop dresses him, for money once, and the save keeps it', () => {
    const { sim, place } = at('clothes');
    teleport(sim, place.goods[1]!.x, place.goods[1]!.z);
    sim.progress.money = 500;
    const o = OUTFITS[1]!;
    expect(sim.interactions.prompt()).toContain(o.name);
    step(sim, 1 / 60, input({ interact: true }));
    step(sim, 1.5);
    expect(outfitOf(sim.player.appearance)).toBe(o);
    expect(sim.progress.money).toBe(500 - o.price);
    // The fitting room: back into his own, for nothing.
    teleport(sim, place.goods[0]!.x, place.goods[0]!.z);
    step(sim, 1 / 60, input({ interact: true }));
    step(sim, 1.5);
    expect(outfitOf(sim.player.appearance)).toBe(OUTFITS[0]);
    step(sim, 1 / 60, input({ interact: true }));
    step(sim, 1.5);
    expect(sim.progress.money).toBe(500 - o.price);
    const again = makeSim();
    applyExt(again, parseExt(JSON.parse(JSON.stringify(serializeExt(sim)))));
    expect(outfitOf(again.player.appearance)).toBe(o);
  });

  it('a gun shop opens its list at the counter, not to a robber', () => {
    const { sim, place, shop } = at('guns');
    let opened = 0;
    sim.events.on('shopOpen', (e) => (e.poi === place.spec.poi ? opened++ : 0));
    teleport(sim, place.pay.x, place.pay.z);
    expect(sim.interactions.prompt()).toContain('Bang Bang Guns');
    step(sim, 1 / 60, input({ interact: true }));
    expect(opened).toBe(1);
    shop.rng.chance = () => false;
    sim.player.inventory.give('pistol', 60);
    sim.player.inventory.current = 'pistol';
    holdUp(sim, shop, 0.2);
    expect(shop.robbery?.state).toBe('handsUp');
    step(sim, 1 / 60, input({ interact: true }));
    expect(opened).toBe(1);
  });

  it('says nothing to someone on the roof', () => {
    const { sim, place } = at('deli');
    teleport(sim, place.goods[0]!.x, place.goods[0]!.z);
    sim.player.pos.y = 8;
    expect(sim.interactions.current()).toBeNull();
  });
});

describe('work to be had in them', () => {
  const at = (kind: string): { sim: Sim; place: Place; shop: Shop } => atPlace(makeSim().world.places.list.findIndex((p) => p.spec.kind === kind));

  it('a diner hands out three plates, paid the better the hotter', () => {
    const { sim, place } = at('diner');
    teleport(sim, place.pay.x, place.pay.z);
    expect(sim.interactions.prompt()).toContain('dinner orders');
    step(sim, 1 / 60, input({ interact: true }));
    const money = sim.progress.money;
    const paid: number[] = [];
    for (let k = 0; k < DINNERS; k++) {
      const j = sim.activities.job as DinnerJob;
      expect(j.kind).toBe('dinner');
      expect(sim.activities.objectives()).toHaveLength(1);
      const who = j.who!;
      if (k === 1) j.timer = 0;
      const before = sim.progress.money;
      teleport(sim, who.pos.x + 1, who.pos.z);
      step(sim, 0.1);
      paid.push(sim.progress.money - before);
      expect(who.missionTag).toBe('');
    }
    expect(paid[1]).toBe(DINNER_BASE);
    expect(paid[0]).toBeGreaterThan(paid[1]! + 60);
    expect(sim.activities.job).toBeNull();
    expect(sim.progress.money - money).toBe(paid.reduce((a, b) => a + b, 0));
    expect(activityRecords(sim.progress).dinnersServed).toBe(3);
  });

  it('a gun seller names a full till, and pays its worth again once the police are lost', () => {
    const { sim, place: guns } = atPlace(makeSim().world.places.list.findIndex((p) => p.spec.kind === 'guns'), { police: true });
    teleport(sim, guns.goods[3]!.x, guns.goods[3]!.z);
    expect(sim.interactions.prompt()).toContain('work');
    step(sim, 1 / 60, input({ interact: true }));
    const j = sim.activities.job as TipJob;
    expect(j.kind).toBe('tip');
    expect(j.shop.spec.kind).not.toBe('guns');
    teleport(sim, j.shop.inside.x, j.shop.inside.z);
    step(sim, 0.2);
    const shop = shopsOf(sim)[j.shop.index]!;
    shop.rng.chance = () => false;
    teleport(sim, j.shop.pay.x, j.shop.pay.z);
    sim.player.inventory.give('pistol', 60);
    sim.player.inventory.current = 'pistol';
    holdUp(sim, shop, HANDS_UP + BAGGING + 1);
    const w = j.shop.till;
    for (let k = 0; k < 40 && !j.take; k++) walk(sim, w.x, w.z, 0.1);
    expect(j.take).toBeGreaterThan(100);
    step(sim, 0.1);
    expect(sim.wanted.level).toBeGreaterThan(0);
    teleport(sim, guns.inside.x, guns.inside.z);
    step(sim, 0.2);
    // Not with the police about.
    expect(sim.activities.job).toBe(j);
    sim.wanted.clear();
    const money = sim.progress.money;
    step(sim, 0.2);
    expect(sim.activities.job).toBeNull();
    expect(sim.progress.money - money).toBe(j.take);
    expect(activityRecords(sim.progress).tipsTaken).toBe(1);
  });

  it('a tip is off when the time is up, and when the till is out of reach', () => {
    for (const how of ['late', 'shut'] as const) {
      const { sim, place } = at('guns');
      teleport(sim, place.goods[3]!.x, place.goods[3]!.z);
      step(sim, 1 / 60, input({ interact: true }));
      const j = sim.activities.job as TipJob;
      if (how === 'late') j.timer = 0.01;
      else shopsOf(sim)[j.shop.index]!.shut = 100;
      step(sim, 0.1);
      expect(sim.activities.job, how).toBeNull();
    }
  });
});

describe('a hold-up', () => {
  it('fills a bag while the robber minds the door, and the alarm brings the police', () => {
    const { sim, shop, place } = robbed();
    const back = place.at(2.6, 5.2);
    teleport(sim, back.x, back.z);
    let alarms = 0;
    sim.events.on('shopAlarm', () => alarms++);
    holdUp(sim, shop, 0.2);
    expect(shop.robbery?.state).toBe('handsUp');
    expect(shop.clerk!.shopAct).toBe(1);
    expect(shop.customers.every((o) => o.state === 'cower' || o.state === 'run')).toBe(true);
    // He looks away; the clerk goes on.
    step(sim, HANDS_UP + 0.5);
    expect(shop.robbery?.state).toBe('bagging');
    step(sim, BAGGING);
    expect(shop.robbery?.state).toBe('bagged');
    // It stands there to be seen; from here it is out of reach.
    step(sim, 2);
    expect(shop.bag).toBeGreaterThan(100);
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
    holdUp(sim, shop, HANDS_UP + BAGGING + 2);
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
    // Staying in is no way to lose them.
    expect(sim.wanted.evasions).toBe(0);
  });
});

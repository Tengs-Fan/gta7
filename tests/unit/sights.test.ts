// The landmarks on the Lakefront (world/sights.ts): each stands on its own block, clear of the houses and the streets, is solid where its
// model is, and the city hall's stair takes one up to its podium. The plans without landmarks have none.
import { describe, expect, it } from 'vitest';
import { CURB_H } from '../../src/world/constants';
import { localX, localZ, rectCentre, toWorld } from '../../src/world/frame';
import { streetPlan } from '../../src/world/streetPlan';
import { lakePlan } from '../../src/world/lakePlan';
import { SIGHTS, TOWER_H } from '../../src/world/sights';
import { StaticWorld } from '../../src/world/staticWorld';
import { collideCharacterStatic, stepCharacter, type CharacterPhysicsHost } from '../../src/sim/characterPhysics';
import { Character, type Appearance } from '../../src/sim/entities';

const LOOK: Appearance = { skin: 0xc68642, shirt: 0x2a2c33, pants: 0x34557f, hair: 0x15110e, hat: 0, height: 1, build: 1 };
const world = new StaticWorld(undefined, lakePlan());
const { layout } = world;
const host: CharacterPhysicsHost = { world, onCharacterHitByVehicle: () => {}, onCharacterLanded: () => {}, onCharacterSplash: () => {} };

/** Walks from `from` straight to each of `by` for as long as that takes at a walk (and once more half as long), and says where one is then. */
function walk(from: { x: number; z: number }, by: ReadonlyArray<{ x: number; z: number }>): Character['pos'] {
  const c = new Character(1, 'player', from.x, world.groundHeight(from.x, from.z), from.z, { ...LOOK });
  c.onGround = true;
  c.moveSpeed = 3;
  for (const to of by) {
    for (let i = Math.ceil((Math.hypot(to.x - c.pos.x, to.z - c.pos.z) / 3) * 90); i > 0; i--) {
      const d = Math.hypot(to.x - c.pos.x, to.z - c.pos.z);
      c.moveX = d < 0.1 ? 0 : (to.x - c.pos.x) / d;
      c.moveZ = d < 0.1 ? 0 : (to.z - c.pos.z) / d;
      stepCharacter(c, 1 / 60, host);
      collideCharacterStatic(c, world);
    }
  }
  return c.pos;
}

const of = (id: string) => layout.sights.find((s) => s.id === id)!;

describe('landmarks', () => {
  it('stand on the Lakefront only', () => {
    expect(layout.sights.map((s) => s.id).sort()).toEqual(['hall', 'tower']);
    expect(new StaticWorld(undefined, streetPlan()).layout.sights).toEqual([]);
  });

  it('stand on their own ground, clear of houses, garages, props and streets', () => {
    for (const s of layout.sights) {
      const { wide, deep } = SIGHTS[s.id];
      const own = (x: number, z: number, by = 0) => Math.abs(localX(s.frame, x, z)) < wide / 2 - by && Math.abs(localZ(s.frame, x, z)) < deep / 2 - by;
      for (let lx = -wide / 2 + 0.5; lx < wide / 2; lx += 1) for (let lz = -deep / 2 + 0.5; lz < deep / 2; lz += 1) {
        const p = toWorld(s.frame, lx, lz);
        expect(world.roads.isOnRoad(p.x, p.z)).toBe(false);
      }
      for (const b of [...layout.buildings, ...layout.garages]) {
        const c = rectCentre(b.frame, b.rect);
        expect(own(c.x, c.z)).toBe(false);
        for (const [x, z] of [[b.rect.minX, b.rect.minZ], [b.rect.maxX, b.rect.minZ], [b.rect.minX, b.rect.maxZ], [b.rect.maxX, b.rect.maxZ]] as const) {
          const p = toWorld(b.frame, x, z);
          expect(own(p.x, p.z, 0.05)).toBe(false);
        }
      }
      const inside = layout.props.filter((p) => own(p.x, p.z, 0.3));
      expect(inside.length).toBe([...SIGHTS[s.id].trees, ...SIGHTS[s.id].lamps].filter(([, z]) => z < deep / 2).length);
      // What stands before its ground is off the pavement, too, and clear of the street.
      for (const [x, z] of [...SIGHTS[s.id].trees, ...SIGHTS[s.id].lamps]) {
        const p = toWorld(s.frame, x, z);
        for (let a = 0; a < 8; a++) expect(world.roads.isOnRoad(p.x + 3 * Math.cos(a), p.z + 3 * Math.sin(a))).toBe(false);
      }
      // Nothing solid of it reaches off its ground.
      for (const q of s.solids) for (const [x, z] of [[q.rect.minX, q.rect.minZ], [q.rect.maxX, q.rect.minZ], [q.rect.minX, q.rect.maxZ], [q.rect.maxX, q.rect.maxZ]] as const) {
        if (q.round) continue;
        const p = toWorld(q.frame, x, z);
        expect(own(p.x, p.z, -0.1)).toBe(true);
      }
    }
  });

  it('are solid as high as they are', () => {
    const t = of('tower');
    expect(Math.max(...t.solids.map((s) => s.y1))).toBeCloseTo(TOWER_H + CURB_H);
    for (const [y, r] of [[3, 15.2], [120, 4.8], [206, 14.9], [300, 1.7]] as const) {
      const from = toWorld(t.frame, 5, 60);
      const to = toWorld(t.frame, 5, -60);
      const at = toWorld(t.frame, 0, 60);
      const back = toWorld(t.frame, 0, -60);
      expect(world.grid.lineOfSight(at.x, y, at.z, back.x, y, back.z, world.scratchHit)).toBe(false);
      if (r < 5) expect(world.grid.lineOfSight(from.x, y, from.z, to.x, y, to.z, world.scratchHit)).toBe(y > 200);
    }
  });

  it('leave the open spots of their square free', () => {
    const h = of('hall');
    for (const [x, z] of SIGHTS.hall.spots) {
      const p = toWorld(h.frame, x, z);
      expect(layout.openSpots.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.01)).toBe(true);
      let hit = false;
      world.grid.query(p.x - 0.5, p.z - 0.5, p.x + 0.5, p.z + 0.5, (c) => void (hit ||= !!c.circle && Math.hypot(c.cx - p.x, c.cz - p.z) < c.r + 0.5));
      expect(hit).toBe(false);
    }
  });

  it('are climbed by the stair, and by nothing else', () => {
    const h = of('hall');
    // Up the stair, over the roof between the towers to the chamber's stem, and round it.
    const up = walk(toWorld(h.frame, -17.5, 19), [toWorld(h.frame, -17.5, -1), toWorld(h.frame, -7, -10), toWorld(h.frame, 0, -13)]);
    expect(up.y).toBeCloseTo(CURB_H + 7.6, 2);
    // Along the parapet: no way down.
    const rail = walk(toWorld(h.frame, -17.5, 19), [toWorld(h.frame, -17.5, -1), toWorld(h.frame, 0, 0), toWorld(h.frame, 0, 6)]);
    expect(rail.y).toBeCloseTo(CURB_H + 7.6, 2);
    // Against the glass, from the side of the stair and into the tower: one stays on the pavement.
    for (const [x, z] of [[0, -10], [-17.5, 5]] as const) expect(walk(toWorld(h.frame, 0, 12), [toWorld(h.frame, x, z)]).y).toBeCloseTo(CURB_H, 2);
    const t = of('tower');
    const at = walk(toWorld(t.frame, 0, 20), [toWorld(t.frame, 0, 0)]);
    expect(localZ(t.frame, at.x, at.z)).toBeGreaterThan(15.4);
  });
});

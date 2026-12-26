import type { Rng } from '../core/rng';
import type { Appearance, CharacterRole } from './entities';

const SKINS = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a1e, 0xffdbac, 0xd8a47f];
const SHIRTS = [0xc0392b, 0x2980b9, 0x27ae60, 0xf39c12, 0x8e44ad, 0xecf0f1, 0x2c3e50, 0xe84393, 0x16a085, 0xd35400, 0x7f8c8d, 0xf1c40f, 0x1abc9c];
const PANTS = [0x2c3e50, 0x34495e, 0x1a1a1a, 0x5d4037, 0x2e4053, 0x7b7d7d, 0x154360, 0xa0826d];
const HAIR = [0x1a1a1a, 0x3b2a1a, 0x6b4423, 0xb5651d, 0xd9c36a, 0x8a8a8a, 0x5a2d0c];

/**
 * Whether someone is a woman: by role and id, so it is theirs for as long as they are in the world and draws nothing
 * from the simulation's random stream. Half the people out walking, a quarter of the police and of a gang; the player,
 * a riot squad and a mission's people (the buyer, a guard, a farmer: "he" in every line about them) are men, and so
 * is anyone a mission names as one (Character.man: Benny, the Requins' driver); of the story's contacts Mama Lou and
 * Vera Salgado are women (Character.woman).
 * The figure drawn (render/crowd.ts), the voice a shout is in (audio/barks.ts) and the fare someone is in a cab
 * (activities/fares.ts) all follow it.
 */
export function isWoman(c: { role: CharacterRole; id: number; man?: boolean; woman?: boolean }): boolean {
  if (c.man) return false;
  if (c.woman) return true;
  const share = c.role === 'civilian' ? 0.5 : c.role === 'cop' || c.role === 'gang' ? 0.25 : 0;
  // Knuth's multiplicative hash of the id: neighbours in id are not neighbours in it.
  return (Math.imul(c.id, 2654435761) >>> 0) / 4294967296 < share;
}

/** Stable visual variations shared with the character renderer. */
export function appearanceHash(id: number, salt: number): number {
  let h = Math.imul(id ^ (salt * 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** What a pedestrian already has with them when deciding whether to stop for a drink. */
export function streetLoad(id: number, woman: boolean) {
  const a = appearanceHash(id, 91);
  const b = appearanceHash(id, 92);
  const worn = woman ? (a < 0.24 ? 'handbag' : a < 0.32 ? 'backpack' : null) : a < 0.17 ? 'backpack' : null;
  const held = b < 0.13 && worn !== 'handbag' ? 'shopping' : b < 0.21 ? 'cup' : null;
  return { worn, held } as const;
}

export function randomAppearance(rng: Rng, role: CharacterRole): Appearance {
  const skin = rng.pick(SKINS);
  switch (role) {
    case 'cop':
      return { skin, shirt: 0x1f3a93, pants: 0x101a3a, hair: rng.pick(HAIR), hat: 0x0d1b4c, height: rng.range(0.98, 1.06), build: rng.range(1.0, 1.12) };
    case 'swat':
      return { skin, shirt: 0x1c2833, pants: 0x17202a, hair: 0x111111, hat: 0x111111, height: rng.range(1.0, 1.06), build: 1.18 };
    case 'gang':
      return { skin, shirt: rng.pick([0x0e7c7b, 0x117864, 0x0b5345]), pants: 0x1b1b1b, hair: rng.pick(HAIR), hat: rng.chance(0.6) ? 0x0e7c7b : 0, height: rng.range(0.96, 1.05), build: rng.range(1.0, 1.15) };
    case 'player':
      return { skin: 0xc68642, shirt: 0x86a8c8, pants: 0x3f5070, hair: 0x15110e, hat: 0, height: 1.02, build: 1.06 };
    case 'mission':
    case 'civilian':
    default:
      return {
        skin,
        shirt: rng.pick(SHIRTS),
        pants: rng.pick(PANTS),
        hair: rng.pick(HAIR),
        hat: rng.chance(0.15) ? rng.pick(SHIRTS) : 0,
        height: rng.range(0.9, 1.07),
        build: rng.range(0.88, 1.15),
      };
  }
}

/** `a` dressed for work at the docks: a bright or a plain work shirt, dark trousers, and mostly a helmet. */
export function workwear(rng: Rng, a: Appearance): Appearance {
  return { ...a, shirt: rng.pick([0xe8731a, 0xd6cf2a, 0x24324a, 0x5a6068]), pants: rng.pick([0x1f2a3c, 0x3a342c, 0x2b2d30]), hat: rng.chance(0.75) ? rng.pick([0xf2c230, 0xf0f0ea, 0xe8731a]) : 0 };
}

/**
 * Multiplayer players' colours, one per PlayerSlot id (mod 8): their shirt, and the name tag, radar blip and race car
 * that go with them. Far apart in hue, and none the police blue or the contacts' pink.
 */
export const PLAYER_COLORS: readonly number[] = [0xff7a1a, 0x22b8ff, 0x7cdc3c, 0xffd21f, 0xb36bff, 0xff4d5e, 0x2fe0c0, 0xf5f5f5];

export function playerColor(slotId: number): number {
  return PLAYER_COLORS[((slotId % PLAYER_COLORS.length) + PLAYER_COLORS.length) % PLAYER_COLORS.length]!;
}

/** FNV-1a of a string: a stable seed from a player's name (no sim randomness is used). */
function nameHash(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * A multiplayer player's look: the slot's colour for the shirt (so two players in a room never wear the same one), skin,
 * hair, trousers and cap picked from the name. Height stays the hero's: Character.height is fixed when it is built.
 */
export function playerAppearance(slotId: number, name: string): Appearance {
  const h = nameHash(name.trim().toLowerCase());
  const pick = <T>(list: readonly T[], shift: number): T => list[(h >>> shift) % list.length]!;
  return {
    skin: pick(SKINS, 0),
    shirt: playerColor(slotId),
    pants: pick(PANTS, 5),
    hair: pick(HAIR, 10),
    hat: (h >>> 15) % 3 === 0 ? pick(SHIRTS, 17) : 0,
    height: 1.02,
    build: 0.98 + ((h >>> 22) % 9) * 0.02,
  };
}

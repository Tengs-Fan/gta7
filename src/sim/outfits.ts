// What the clothes shop sells the player: his own jacket and jeans in other colours (render/people/cloth.ts dyes them), which
// his Appearance carries. What he has bought and what he wears are saved.

import type { Appearance } from './entities';
import type { Sim } from './sim';
import { registerSaveCodec } from './saveExt';

export interface Outfit {
  id: string;
  /** As the prompt says it: "put on the ...". */
  name: string;
  price: number;
  shirt: number;
  pants: number;
}

/** A wash unique to the door at Blue Hour, wearable at any fitting room once bought. */
export const BLUE_HOUR_OUTFIT: Outfit = {
  id: 'cobalt', name: 'Blue Hour jacket and stonewash jeans', price: 135, shirt: 0x354691, pants: 0x90a7bd,
};

/** The first is what he came to Vista Azur in (appearance.ts); the others hang on the rail, then lie on the shelves. */
export const OUTFITS: readonly Outfit[] = [
  { id: 'own', name: 'blue denim you came in', price: 0, shirt: 0x86a8c8, pants: 0x3f5070 },
  { id: 'black', name: 'black jacket and jeans', price: 120, shirt: 0x1d1e22, pants: 0x2a2b30 },
  { id: 'tan', name: 'tan jacket and blue jeans', price: 140, shirt: 0x9a7a50, pants: 0x3f5071 },
  { id: 'olive', name: 'olive jacket and khakis', price: 110, shirt: 0x4d5236, pants: 0x8d8060 },
  { id: 'oxblood', name: 'oxblood jacket and black jeans', price: 160, shirt: 0x5c1f22, pants: 0x24252a },
  { id: 'cream', name: 'cream jacket and indigo jeans', price: 180, shirt: 0xc9bfa6, pants: 0x2c3a55 },
  { id: 'mustard', name: 'mustard jacket and brown jeans', price: 130, shirt: 0xb0862c, pants: 0x3a3632 },
  { id: 'teal', name: 'teal jacket and stone jeans', price: 150, shirt: 0x1f5f66, pants: 0xb8b2a4 },
  BLUE_HOUR_OUTFIT,
];
/** Which of them hang on the rail; the rest are on the shelves. */
const ON_RAIL = [1, 2, 3, 4];

/** The outfit an appearance is, or null (another player's colours). */
export function outfitOf(a: Appearance): Outfit | null {
  return OUTFITS.find((o) => o.shirt === a.shirt && o.pants === a.pants) ?? null;
}

const owned = new WeakMap<Sim, Set<string>>();
export function ownedOutfits(sim: Sim): Set<string> {
  let s = owned.get(sim);
  if (!s) owned.set(sim, (s = new Set(['own'])));
  return s;
}

/** Puts the player in an outfit. */
export function wear(sim: Sim, o: Outfit): void {
  ownedOutfits(sim).add(o.id);
  Object.assign(sim.player.appearance, { shirt: o.shirt, pants: o.pants });
}

/** What the clothes shop's `spot` (0 the fitting room, 1 the rail, 2 the shelves) offers next to what he wears; null if that is all he has. */
export function nextOutfit(sim: Sim, spot: number): Outfit | null {
  const list = OUTFITS.filter((o, i) => spot === 0 ? ownedOutfits(sim).has(o.id)
    : i > 0 && o !== BLUE_HOUR_OUTFIT && ON_RAIL.includes(i) === (spot === 1));
  const at = list.findIndex((o) => o === outfitOf(sim.player.appearance));
  const next = list[(at + 1) % list.length]!;
  return at >= 0 && list.length === 1 ? null : next;
}

interface OutfitSave {
  wears: string;
  owned: string[];
}

registerSaveCodec<OutfitSave>({
  key: 'outfit',
  serialize: (sim) => {
    const has = [...ownedOutfits(sim)];
    return has.length > 1 ? { wears: outfitOf(sim.player.appearance)?.id ?? 'own', owned: has } : undefined;
  },
  parse: (raw) => {
    const o = raw as Partial<OutfitSave> | null;
    if (!o || typeof o !== 'object' || !Array.isArray(o.owned)) return undefined;
    const known = (id: unknown): id is string => OUTFITS.some((q) => q.id === id);
    const has = o.owned.filter(known);
    return { wears: known(o.wears) && has.includes(o.wears) ? o.wears : 'own', owned: has };
  },
  apply: (sim, data) => {
    owned.set(sim, new Set(['own', ...data.owned]));
    wear(sim, OUTFITS.find((o) => o.id === data.wears)!);
  },
});

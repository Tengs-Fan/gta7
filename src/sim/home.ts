// The player's flat behind the safehouse's door (world/shops.ts Places.home): the bed, which passes the night and offers to
// save, the wardrobe with the clothes he owns, the radio, Lou's note on the fridge, and what each job of the story brings home.

import type { Place, RoomKind } from '../world/shops';
import type { StaticWorld } from '../world/staticWorld';
import type { Marker } from './interactions';
import { mailEnding } from './letters/state';
import { nextOutfit, wear, type Outfit } from './outfits';
import type { Progress } from './progress';
import { MP_NO_OUTFITS } from './shops';
import type { Sim } from './sim';
import { registerSystem } from './systems';
import type { PlayerView } from './viewState';

/** Hours he sleeps, and the seconds of black before and after them. */
export const SLEEP_HOURS = 6;
const DARK = 0.9;
const DRESS = 0.5;

/** The jobs that leave something in the flat, in the order of the pieces in its model (scripts/assets/places/flat_room.py keepsakes). */
export const KEEPSAKES = ['delivery', 'repo', 'heatwave', 'big_score', 'room_service', 'showroom', 'rush_hour', 'last_call'] as const;

/** Which of them are there, a bit each. */
export function keepsakes(p: Pick<Progress, 'missionsDone'>): number {
  return KEEPSAKES.reduce((n, id, i) => (p.missionsDone.includes(id) ? n | (1 << i) : n), 0);
}

export type HomeSpot = 'bed' | 'wardrobe' | 'radio' | 'note';
/** In the order of the plan's `goods`. */
const SPOTS: ReadonlyArray<readonly [HomeSpot, label: string]> = [
  ['bed', 'Press E to sleep and save your game'],
  ['wardrobe', 'Press E to change clothes'],
  ['radio', 'Press E to tune the radio'],
  ['note', "Press E to read Lou's note"],
];

/** The flat's markers; in a multiplayer room the bed (`noSave` says why it does not) and the wardrobe, which only say so. */
export function homeMarkers(world: StaticWorld, noSave?: string): Marker[] {
  const p = world.places.home;
  if (!p) return [];
  return SPOTS.slice(0, noSave ? 2 : SPOTS.length).map(([ref, label], i) => ({
    id: `home:${ref}`, kind: 'home', x: p.goods[i]!.x, z: p.goods[i]!.z, radius: 0.9, label: noSave ? (ref === 'bed' ? noSave : MP_NO_OUTFITS) : label, color: 0x55ccff, ref, indoors: true,
  }));
}

/** What the flat shows of the game `p` tells of: null at any other place. */
export function homeSeen(p: Pick<Progress, 'missionsDone'>, place: Place<RoomKind>): { shut: boolean; bag: number; keepsakes: number } | null {
  return place.spec.kind === 'flat' ? { shut: false, bag: 0, keepsakes: keepsakes(p) } : null;
}

const MOVED = 'Kai, moved the tires. Most of them. The milk is old. So are you. Eat something. Lou';
const POSTSCRIPTS: ReadonlyArray<readonly [mission: string, text: string]> = [
  ['thin_air', 'P.S. You smell of pine trees and aeroplane. Wash the jacket.'],
  ['last_call', 'P.S. The whole street has read that paper. Do not let it go to your head.'],
  ['big_score', 'P.S. That bag is not furniture. Put it somewhere.'],
  ['repo', 'P.S. The plate on the wall is a present, not evidence.'],
];

/** Lou's note, with a line added since the last big job. */
export function louNote(p: Pick<Progress, 'missionsDone'>): string {
  const ending = mailEnding(p);
  if (ending === 'sent') return 'Kai, your truck drawing is staying up here. I put a magnet over the bit where the ink ran. I’ll bring the coffee on Sunday. – Lou';
  if (ending === 'kept') return 'Kai, there’s a thermos on the counter. We’re going up to get that last postcard on Sunday. I call shotgun. – Lou';
  const ps = POSTSCRIPTS.find(([id]) => p.missionsDone.includes(id));
  return ps ? `${MOVED}. ${ps[1]}` : MOVED;
}

interface Home {
  /** Until he is asleep, then until he is up again. */
  bed: { timer: number; asleep: boolean } | null;
  dressing: { outfit: Outfit; timer: number } | null;
}
const homes = new WeakMap<Sim, Home>();
const homeOf = (sim: Sim): Home => homes.get(sim) ?? homes.set(sim, { bed: null, dressing: null }).get(sim)!;

/** What a spot in the flat says; the bed's refusals are the door's (interactions.ts). */
export function homePrompt(sim: Sim, m: Marker): string | null {
  const h = homeOf(sim);
  if (h.bed || h.dressing) return null;
  if (m.ref !== 'wardrobe' || sim.multiplayer) return m.label;
  const o = nextOutfit(sim, 0);
  return o ? `Press E to put on the ${o.name}` : 'Nothing else to wear. Wipeout, by the beach, sells clothes.';
}

/** `slot` presses E at a spot in the flat (the bed once interactions.ts has let him). */
export function useHome(sim: Sim, slot: PlayerView, ref: HomeSpot): void {
  const h = homeOf(sim);
  if (slot.id !== 0 || h.bed || h.dressing) return;
  const dark = (seconds: number): void => {
    sim.players[0]!.controlLock = 2 * seconds;
    sim.events.emit('fade', { duration: 2 * seconds, ...slot.tag });
  };
  if (ref === 'bed') {
    h.bed = { timer: DARK, asleep: false };
    dark(DARK);
  } else if (ref === 'wardrobe') {
    const outfit = nextOutfit(sim, 0);
    if (!outfit) return;
    h.dressing = { outfit, timer: DRESS };
    dark(DRESS);
  } else if (ref === 'radio') sim.events.emit('homeRadio', { ...slot.tag });
  else sim.events.emit('message', { text: louNote(sim.progress), duration: 8, ...slot.tag });
}

registerSystem({
  id: 'home',
  slot: 'afterInteractions',
  update(sim, dt) {
    const h = homes.get(sim);
    if (!h) return;
    if (h.dressing && (h.dressing.timer -= dt) <= 0) {
      wear(sim, h.dressing.outfit);
      h.dressing = null;
    }
    if (!h.bed || (h.bed.timer -= dt) > 0) return;
    const me = sim.players[0]!;
    if (me.down) h.bed = null;
    else if (!h.bed.asleep) {
      h.bed = { timer: DARK, asleep: true };
      sim.clock.advance(SLEEP_HOURS);
      sim.events.emit('slept', { ...me.tag });
      me.character.health = me.character.maxHealth;
    } else {
      h.bed = null;
      sim.events.emit('saveRequested', { poi: 'safehouse', ...me.tag });
    }
  },
  reset(sim) {
    homes.delete(sim);
  },
});

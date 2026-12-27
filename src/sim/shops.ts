// The shops a player walks into (world/shops.ts): the clerk behind the counter and the customers at the shelves, what E
// buys there, and the hold-up. People stand in a shop only while a player is about (NEAR m); customers come in from the
// pavement and go back to it. A gun pointed at the clerk puts his hands up, then he empties the till into a bag over some
// seconds while the player minds the door; now and then he pulls a gun instead. Who takes the bag (or shoots, or breaks
// it off) sets the alarm off, which brings the police. A robbed shop is shut for SHUT s once everyone is out, and wary for
// WARY s after that: its clerk greets nobody and is quicker to his gun. Both are saved.
//
// The shops draw from a generator of their own and number their people apart from everyone else (FIRST_ID), so the street
// outside goes on as it would without them.

import { SUNWARD } from '../world/country/westPlaza';
import { BLUE_HOUR, SUNWARD_REACH } from '../world/country/westServices';
import { localX, localZ, worldHeading } from '../world/frame';
import { hashInts } from '../world/layout';
import { Rng } from '../core/rng';
import { moveAngleTowards } from '../core/math';
import type { GoodsKind, Place, PlaceKind, RoomKind, Spot } from '../world/shops';
import { isWoman, randomAppearance } from './appearance';
import { BLUE_HOUR_OUTFIT, nextOutfit, outfitOf, ownedOutfits, wear, type Outfit } from './outfits';
import { makeBrain } from './brains';
import { Character } from './entities';
import type { Marker } from './interactions';
import type { PlayerSlot } from './playerSlot';
import type { Sim } from './sim';
import { registerSaveCodec } from './saveExt';
import { isGun } from './specs';
import { lineSeconds } from './speech';
import { registerSystem } from './systems';
import type { PlayerView } from './viewState';

/** People are put into a shop when a player comes this near its door (m), and taken out this far from every player. */
const NEAR = 70;
const FAR = 95;
/** Seconds a robbed shop stays shut, then wary. */
export const SHUT = 240;
export const WARY = 600;
/** How long the clerk stands with his hands up before he turns to the till, and how long he takes to empty it (s). */
export const HANDS_UP = 1.6;
export const BAGGING = 8;
/** The alarm rings this long (s). */
export const ALARM = 25;
/** How near (m) a player takes the bag from the counter, and how long it stands there first (s), so that it is seen. */
const TAKE = 2.3;
const STANDS = 1;
/** A gun held on the clerk from this near (m) is a hold-up. */
const AIM_RANGE = 9;
/** The robber out of the room, or his gun put away, for this long (s) and the clerk goes for the alarm. */
const NERVE = 3;
/** The shops' people are numbered from here, a thousand to a shop. */
const FIRST_ID = 800_000;

/** What E buys at the shelves: its price ($) and the health it gives. */
export const GOODS: Readonly<Record<GoodsKind, { name: string; price: number; health: number }>> = {
  drink: { name: 'a cold drink', price: 3, health: 15 },
  snack: { name: 'a snack', price: 4, health: 20 },
  coffee: { name: 'a coffee', price: 2, health: 10 },
  beer: { name: 'a cold beer', price: 4, health: 10 },
  bottle: { name: 'a bottle of something strong', price: 18, health: 35 },
  meal: { name: 'the plate of the day', price: 9, health: 60 },
  pint: { name: 'a pint of lager', price: 6, health: 30 },
  whiskey: { name: 'a whiskey, neat', price: 11, health: 40 },
  // Priced by what hangs there (outfits.ts).
  outfit: { name: 'new clothes', price: 0, health: 0 },
};
/** A meal or a drink on a stool (s): sitting down, at it till, and up again by. */
const SAT = 0.9;
const EATEN = 6;
const UP = 6.8;
/** How much higher than a bench a stool at a counter is (m). */
const STOOL = 0.27;
/** The screen is dark this long after the player reaches for new clothes (s). */
const DRESS = 0.5;
/** What the till holds ($), from and to, by kind of shop, and how many customers it draws at most. */
const TILL: Readonly<Record<PlaceKind, { from: number; to: number; customers: number }>> = {
  deli: { from: 240, to: 520, customers: 2 },
  liquor: { from: 380, to: 760, customers: 1 },
  diner: { from: 180, to: 420, customers: 2 },
  clothes: { from: 320, to: 680, customers: 2 },
  bar: { from: 280, to: 640, customers: 3 },
  guns: { from: 620, to: 1250, customers: 1 },
};
/** How likely the clerk pulls a gun, and in a wary shop; who sells them is likelier to. */
const DRAW = 0.12;
const DRAW_WARY = 0.45;
const DRAW_GUNS = 0.6;

/** Who speaks for the shop, by the clerk's sex (each a voice of their own: scripts/assets/speech). */
export const CLERK = 'Clerk';
export const CASHIER = 'Cashier';
export type ClerkLine = 'greet' | 'greetLiquor' | 'greetDiner' | 'greetClothes' | 'greetGuns' | 'greetBar' | 'thanks' | 'wary' | 'hands' | 'bag' | 'done' | 'draw' | 'shut' | 'orders' | 'tip' | 'tipPaid';
export const CLERK_LINES: Readonly<Record<ClerkLine, readonly string[]>> = {
  greet: ['Hey there. Coffee is fresh, more or less.', 'Afternoon, evening, whatever it is. Come on in.', 'Hi. Cold drinks are at the back.'],
  greetLiquor: ['Evening. Red is on the left, regret is on the right.', 'If you are driving, buy chips.'],
  greetDiner: ['Sit anywhere. The stools are friendlier than the coffee.', 'Kitchen is open. So are the eggs.'],
  greetClothes: ['Welcome in. Fitting room is at the back.', 'That jacket has seen things. Let us fix that.'],
  greetGuns: ['Welcome to Bang Bang. Look with your eyes first.', 'Help you find something loud?'],
  greetBar: ['Evening, whatever the clock says. What are you having?', 'Sit down. The jukebox only knows four songs.'],
  thanks: ['Thanks. Have a good one.', 'There you go. Mind the step.'],
  wary: ['You again? Keep your hands where I can see them.'],
  hands: ['Whoa, whoa! Okay! Do not shoot!', 'Easy! Take whatever you want!'],
  bag: ['The till, okay, the till. I am doing it.'],
  done: ['That is all of it. Take the bag and go!'],
  draw: ['Not today, pal!'],
  shut: ['We are closed. Out, please.'],
  // The two jobs taken up in a shop (activities/placeJobs.ts).
  orders: ['Orders up. Keep them flat and keep them hot.', 'Three plates, three hungry people. Do not eat any.'],
  tip: ['There is a till in town that is too full to close. I never told you that.', 'Somebody has not been to the bank all week. Go and help them.'],
  tipPaid: ['Look at that. A pleasure not knowing you.'],
};

/** How each kind of shop greets who comes in. */
const GREET: Readonly<Record<PlaceKind, ClerkLine>> = { deli: 'greet', liquor: 'greetLiquor', diner: 'greetDiner', clothes: 'greetClothes', guns: 'greetGuns', bar: 'greetBar' };

type CustomerState = 'toShelf' | 'browse' | 'toPay' | 'pay' | 'leave' | 'cower' | 'run';

interface Customer {
  c: Character;
  state: CustomerState;
  timer: number;
  /** Index in Place.goods of the shelf he is at, and how many more he means to look at. */
  shelf: number;
  left: number;
}

type HoldUp = 'handsUp' | 'bagging' | 'bagged';

export interface Shop {
  place: Place;
  rng: Rng;
  clerk: Character | null;
  customers: Customer[];
  staffed: boolean;
  /** Seconds the shop stays shut, and wary after it. */
  shut: number;
  wary: number;
  /** Robbed: it shuts once the room is empty of players. */
  closing: boolean;
  robbery: { by: number; state: HoldUp; timer: number; lost: number; amount: number } | null;
  /** Dollars in the bag on the counter, 0 with none there. */
  bag: number;
  alarm: number;
  /** The till was emptied this visit. */
  emptied: boolean;
  nextCustomer: number;
  /** Ids of the last few who were in: they do not turn round and come back. */
  served: number[];
  talk: number;
  /** Players in the room at the last step (slot ids). */
  within: Set<number>;
  nextId: number;
  /** Players on the stools (slot ids), at which, and since when (s). */
  meals: Array<{ slot: number; at: number; time: number }>;
  /** A stool a job keeps (its goods spot), and who of the job's is on it. */
  kept: { at: number; by: Character | null } | null;
}

const shops = new WeakMap<Sim, Shop[]>();
/** The same brief change of clothes at indoor racks and street windows, single player only. */
const dressing = new WeakMap<Sim, { outfit: Outfit; timer: number }>();

/** The sim's shops, in the order of world.places.list. */
export function shopsOf(sim: Sim): Shop[] {
  let list = shops.get(sim);
  if (!list) {
    list = sim.world.places.list.map((place) => ({
      place,
      rng: new Rng(hashInts(sim.world.layout.seed, place.index, 0x5409)),
      clerk: null,
      customers: [],
      staffed: false,
      shut: 0,
      wary: 0,
      closing: false,
      robbery: null,
      bag: 0,
      alarm: 0,
      emptied: false,
      nextCustomer: 0,
      served: [],
      talk: 0,
      within: new Set<number>(),
      nextId: FIRST_ID + place.index * 1000,
      meals: [],
      kept: null,
    }));
    shops.set(sim, list);
  }
  return list;
}

/** What a shop's room shows of its state; null where the shops are not simulated here (a multiplayer client's mirror). */
export function shopSeen(view: object, place: Place<RoomKind>): { shut: boolean; bag: number } | null {
  const s = shops.get(view as Sim)?.[place.index];
  return s ? { shut: s.shut > 0, bag: s.bag } : null;
}

export const goodsLabel = (item: GoodsKind): string => `Press E to buy ${GOODS[item].name} ($${GOODS[item].price})`;
/** What the clothes shop's racks say in a multiplayer room, where a player's colours tell who he is. */
export const MP_NO_OUTFITS = 'New clothes are for sale in single player only.';

/** The markers of a shop's shelves; the first carries the shop's icon on the map (a gun shop has its own). */
export function placeMarkers(place: Place): Marker[] {
  const out: Marker[] = [];
  place.goods.forEach((g, i) => {
    if (!g.item) return;
    out.push({ id: `${place.spec.id}:${i}`, kind: 'goods', x: g.x, z: g.z, radius: 0.85, label: g.item === 'outfit' ? MP_NO_OUTFITS : goodsLabel(g.item), color: 0xf2c94c, ref: `${place.index}:${i}`, indoors: true, ...(out.length ? {} : { blip: place.spec.kind }) });
  });
  return out;
}

/** Whether somebody has the stool at the shop's `i`-th goods spot. */
const taken = (s: Shop, i: number): boolean => s.kept?.at === i || s.meals.some((m) => m.at === i) || s.customers.some((o) => o.shelf === i && o.state === 'browse' && !!s.place.goods[i]!.seat);

/** The honour box and the two windows flanking Blue Hour's fitting door. As in a shop,
 * the counter and window signs remain visible without a column over each display. */
export function southbankMarkers(multiplayer: boolean): Marker[] {
  const fruit: Marker = {
    id: 'sunward', kind: 'goods', x: SUNWARD.x, z: SUNWARD.z, radius: SUNWARD_REACH, ref: 'sunward',
    color: 0xf2c94c, indoors: true, blip: 'deli',
    label: `Press E for Sunward fruit ($${SUNWARD.price}, +${GOODS.snack.health} health)`,
  };
  const clothes = [0, -2.92, 2.92].map((dz, i): Marker => ({
    id: `blue_hour:${i}`, kind: 'goods', x: BLUE_HOUR.x, z: BLUE_HOUR.z + dz, radius: 1.75,
    label: multiplayer ? MP_NO_OUTFITS : 'Shop both windows', color: 0x7fd0ff, ref: `blue_hour:${i}`, indoors: true, ...(i === 0 ? { blip: 'clothes' } : {}),
  }));
  return [fruit, ...clothes];
}

/** A sale at a shelf or from an open frontage. Only a room has a clerk and can be held up. */
function shelfOf(sim: Sim, m: Marker) {
  if (m.ref === 'sunward') return { item: 'snack', at: 0, shop: null } as const;
  const [place, spot] = m.ref.split(':');
  const at = Number(spot);
  if (place === 'blue_hour') return { item: 'outfit', at, shop: null } as const;
  const shop = shopsOf(sim)[Number(place)]!;
  return { item: shop.place.goods[at]!.item, at, shop };
}

/** The door displays the house outfit to a player in his starting denim.
 * Someone already wearing a purchase can still change back for free. */
function fitting(sim: Sim, shop: Shop | null, at: number): Outfit | null {
  if (!shop && at === 0 && outfitOf(sim.player.appearance)?.id === 'own' && !ownedOutfits(sim).has(BLUE_HOUR_OUTFIT.id)) return BLUE_HOUR_OUTFIT;
  return nextOutfit(sim, at);
}

/** What the marker of a shelf says to the player: null while the shop has other things on its mind. */
export function goodsPrompt(sim: Sim, m: Marker): string | null {
  const { item, at, shop: s } = shelfOf(sim, m);
  if (!item || dressing.has(sim) || (s && (s.robbery || taken(s, at)))) return null;
  if (item === 'outfit') {
    if (sim.multiplayer) return MP_NO_OUTFITS;
    const o = fitting(sim, s, at);
    if (!o || (s && !s.clerk?.alive)) return null;
    const windows = !s && at === 0 ? ' · More in both windows' : '';
    return `Press E to put on the ${o.name}${ownedOutfits(sim).has(o.id) ? '' : ` ($${o.price})`}${windows}`;
  }
  if (!s) return m.label;
  if (s.place.goods[at]!.seat && !s.clerk?.alive) return null;
  return s.clerk?.alive ? goodsLabel(item) : `Press E to take ${GOODS[item].name}`;
}

/** `slot` presses E at a shelf: he pays for a drink or a snack and has it there and then; at a diner's stool he sits down to eat. */
export function buyGoods(sim: Sim, slot: PlayerView, m: Marker): void {
  const { item, at, shop: s } = shelfOf(sim, m);
  if (!item || goodsPrompt(sim, m) === null || (item === 'outfit' && sim.multiplayer)) return;
  const outfit = item === 'outfit' ? fitting(sim, s, at)! : null;
  const g = GOODS[item];
  const price = outfit ? (ownedOutfits(sim).has(outfit.id) ? 0 : outfit.price) : s ? g.price : SUNWARD.price;
  const p = slot.character;
  const sold = (!s || !!s.clerk?.alive) && price > 0;
  if (sold && !slot.progress.spend(price)) {
    sim.events.emit('message', { text: `You can't afford ${outfit ? `the ${outfit.name}` : g.name} ($${price}).`, duration: 2.5, ...slot.tag });
    return;
  }
  if (sold) sim.events.emit('money', { amount: -price, ...slot.tag });
  if (outfit) {
    dressing.set(sim, { outfit, timer: DRESS });
    sim.players[0]!.controlLock = 2 * DRESS;
    sim.events.emit('fade', { duration: 2 * DRESS, ...slot.tag });
  } else if (s?.place.goods[at]!.seat && !sim.multiplayer) s.meals.push({ slot: slot.id, at, time: 0 });
  else {
    p.health = Math.min(p.maxHealth, p.health + g.health);
    sim.events.emit('pickup', { kind: 'health', x: p.pos.x, y: p.pos.y + 1, z: p.pos.z });
  }
  if (sold && s && s.talk <= 0 && s.rng.chance(0.5)) say(sim, s, 'thanks', slot.tag);
}

/** Puts `c` on the stool of the `i`-th goods spot, `sit` of the way down (0: on his feet before it). */
function perch(p: Place, c: Character, i: number, sit: number): void {
  const at = p.goods[i]!;
  const { seat } = at;
  if (!seat) return;
  const k = sit * sit * (3 - 2 * sit);
  c.pos.x = at.x + (seat.x - at.x) * k;
  c.pos.z = at.z + (seat.z - at.z) * k;
  c.vel.x = c.vel.z = 0;
  c.moveSpeed = 0;
  c.heading = seat.heading;
  c.sit = sit;
  c.seatLift = STOOL * k;
  // His glass is before him while he sits.
  c.act = sit >= 0.999 && (at.item === 'pint' || at.item === 'whiskey') ? at.item : drinking(c) ? 'none' : c.act;
}

const drinking = (c: Character): boolean => c.act === 'pint' || c.act === 'whiskey';

/** `c` is off his stool at once. */
function unseat(c: Character): void {
  c.sit = c.seatLift = 0;
  if (drinking(c)) c.act = 'none';
}

/** Keeps a stool for somebody of a job's: `sit` puts them on it, `up` has them on their feet again and gives it back. */
export function reserveSeat(sim: Sim, place: Place, at: number): { sit(c: Character): void; up(c: Character): void } {
  const s = shopsOf(sim)[place.index]!;
  const kept: Shop['kept'] = (s.kept = { at, by: null });
  // Whoever sits there already has had his meal.
  for (const o of s.customers) if (o.shelf === at) {
    unseat(o.c);
    o.shelf = -1;
    o.state = 'leave';
  }
  return {
    sit: (c) => (kept.by = c),
    up: (c) => {
      if (s.kept === kept) s.kept = null;
      if (c.sit > 0) perch(place, c, at, 0);
    },
  };
}

/** The players at their meals. */
function updateMeals(sim: Sim, s: Shop, dt: number): void {
  s.meals = s.meals.filter((m) => {
    const slot = sim.players.find((o) => o.id === m.slot);
    if (!slot) return false;
    const c = slot.character;
    if (slot.down || c.state !== 'normal') {
      unseat(c);
      return false;
    }
    m.time += dt;
    slot.controlLock = Math.max(slot.controlLock, 0.1);
    perch(s.place, c, m.at, m.time < SAT ? m.time / SAT : m.time < EATEN ? 1 : Math.max(0, 1 - (m.time - EATEN) / (UP - EATEN)));
    if (m.time > SAT && m.time <= EATEN) c.health = Math.min(c.maxHealth, c.health + (GOODS[s.place.goods[m.at]!.item!].health * dt) / (EATEN - SAT));
    return m.time < UP;
  });
}

/** The clerk says a line of `kind` to one player. */
function say(sim: Sim, s: Shop, kind: ClerkLine, tag: { playerId?: number }): void {
  if (!s.clerk?.alive) return;
  const speaker = isWoman(s.clerk) ? CASHIER : CLERK;
  const text = s.rng.pick(CLERK_LINES[kind]);
  const duration = lineSeconds(speaker, text);
  s.talk = duration;
  sim.events.emit('subtitle', { speaker, text, duration, ...tag });
}

/** One of a room's own people (a shop's, the bank's) at `at`, numbered after its others. */
export function person(sim: Sim, s: { nextId: number; rng: Rng; place: { floor: number } }, at: Spot, heading: number): Character {
  const c = new Character(s.nextId++, 'civilian', at.x, s.place.floor, at.z, randomAppearance(s.rng, 'civilian'));
  c.heading = heading;
  c.persistent = true;
  c.brain = makeBrain('shop');
  c.brain.indoors = true;
  sim.characters.push(c);
  return c;
}

/** Faces the shelf from its goods spot: away from the aisle's middle, at what is nearest. */
function shelfHeading(p: Place, i: number): number {
  const g = { x: localX(p.frame, p.goods[i]!.x, p.goods[i]!.z), z: localZ(p.frame, p.goods[i]!.x, p.goods[i]!.z) };
  let best = Infinity;
  let at = 0;
  for (const s of p.solids) {
    const x = Math.min(s.maxX, Math.max(s.minX, g.x));
    const z = Math.min(s.maxZ, Math.max(s.minZ, g.z));
    const d = Math.hypot(x - g.x, z - g.z);
    if (d < best) {
      best = d;
      at = Math.atan2(x - g.x, z - g.z);
    }
  }
  return worldHeading(p.frame, at);
}

function freeShelf(s: Shop): number {
  for (let k = 0; k < 8; k++) {
    const i = s.rng.int(0, s.place.goods.length - 1);
    if (s.kept?.at !== i && !s.customers.some((o) => o.shelf === i) && !s.meals.some((m) => m.at === i)) return i;
  }
  return 0;
}

/** The clerk and a customer or two, as a player comes near. */
function staff(sim: Sim, s: Shop): void {
  s.staffed = true;
  s.emptied = false;
  const p = s.place;
  s.nextId = FIRST_ID + p.index * 1000 + (s.nextId % 1000) % 900;
  s.clerk = person(sim, s, p.clerk, p.clerk.heading);
  s.clerk.health = s.clerk.maxHealth = 110;
  const n = s.rng.int(1, TILL[p.spec.kind].customers);
  for (let k = 0; k < n; k++) {
    const shelf = freeShelf(s);
    s.customers.push({ c: person(sim, s, p.goods[shelf]!, shelfHeading(p, shelf)), state: 'browse', timer: p.goods[shelf]!.seat ? s.rng.range(15, 50) : s.rng.range(5, 18), shelf, left: s.rng.int(0, 2) });
  }
  s.nextCustomer = s.rng.range(15, 40);
}

/** Nobody near any more, or it shuts: its own people go with the shop. */
function clear(s: Shop): void {
  if (s.clerk && s.clerk.alive) s.clerk.removed = true;
  else if (s.clerk) release(s.clerk);
  for (const o of s.customers) {
    if (o.c.alive) o.c.removed = true;
    else release(o.c);
  }
  s.clerk = null;
  s.customers = [];
  s.meals = [];
  s.staffed = false;
  s.robbery = null;
  s.bag = 0;
}

/** One of the shop's people becomes one of the street's, whom PedSystem moves, counts and clears away. */
export function release(c: Character): void {
  c.persistent = false;
  c.owner = 'ped';
  c.shopAct = 0;
  unseat(c);
  if (c.brain) c.brain.indoors = false;
}

/** Walks `c` to a spot inside or outside the shop; true once he is there. */
export function walkTo(sim: Sim, c: Character, to: Spot, speed: number, dt: number, near = 0.3): boolean {
  const d = Math.hypot(to.x - c.pos.x, to.z - c.pos.z);
  if (d < near) {
    c.moveSpeed = 0;
    return true;
  }
  sim.peds.steerTo(c, to.x, to.z, Math.min(speed, 0.6 + d * 2), dt);
  return false;
}

/** On their feet and still the shop's to move: not knocked down, running for their life or fighting (PedSystem's then). */
export const ours = (c: Character): boolean => c.alive && c.state === 'normal' && c.brain?.mode !== 'flee' && c.brain?.mode !== 'fight';

export function stand(c: Character, heading: number, dt: number): void {
  c.moveSpeed = 0;
  c.heading = moveAngleTowards(c.heading, heading, 5 * dt);
}

export const armed = (slot: PlayerSlot): boolean => isGun(slot.character.inventory.current) && slot.character.state === 'normal';

/** Whether `slot`'s gun is on `c`, who sees it, within `range` m. */
export function aimsAt(sim: Sim, slot: PlayerSlot, c: Character, range = AIM_RANGE): boolean {
  const p = slot.character;
  if (!p.aiming || !armed(slot)) return false;
  const [dx, dz] = [c.pos.x - p.pos.x, c.pos.z - p.pos.z];
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  const off = Math.atan2(dx, dz) - p.aimYaw;
  if (d > 0.8 && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > Math.max(0.12, Math.atan2(0.45, d))) return false;
  return sim.world.lineOfSight(p.pos.x, p.pos.y + 1.5, p.pos.z, c.pos.x, c.pos.y + 1.4, c.pos.z);
}

/** The alarm goes off: the police are told, and the shop shuts when it is empty. */
function raise(sim: Sim, s: Shop, slot: PlayerSlot | undefined): void {
  s.closing = true;
  if (s.alarm > 0) return;
  s.alarm = ALARM;
  const at = s.place.till;
  sim.events.emit('shopAlarm', { x: at.x, y: at.y + 1.8, z: at.z, seconds: ALARM });
  slot?.wanted.crime('robbery', at.x, at.z, slot);
}

function scatter(s: Shop, slot: PlayerSlot): void {
  for (const o of s.customers) {
    if (!ours(o.c) || o.state === 'cower' || o.state === 'run') continue;
    // Whoever has the gunman between himself and the door gets down; of the rest, half make a run for it.
    const door = s.place.inside;
    const p = slot.character.pos;
    const barred = Math.hypot(p.x - door.x, p.z - door.z) < Math.hypot(o.c.pos.x - door.x, o.c.pos.z - door.z);
    o.state = barred || s.rng.chance(0.5) ? 'cower' : 'run';
    o.timer = s.rng.range(0.2, 0.9);
    if (o.c.sit > 0) perch(s.place, o.c, o.shelf, 0);
    o.c.brain!.threat = slot.character;
  }
}

function updateHoldUp(sim: Sim, s: Shop, dt: number): void {
  const clerk = s.clerk;
  if (!clerk) return;
  const b = clerk.brain!;
  let r = s.robbery;
  const inRoom = sim.players.filter((slot) => !slot.down && s.within.has(slot.id));
  if (!clerk.alive || b.mode === 'flee' || b.mode === 'fight') {
    // Killed, run off or fighting: whoever did it has set the alarm off.
    clerk.shopAct = 0;
    if (clerk.alive && !s.place.contains(clerk.pos.x, clerk.pos.z)) {
      release(clerk);
      s.clerk = null;
    }
    if (r || s.staffed) {
      const by = r ? sim.players.find((o) => o.id === r!.by) : clerk.lastAttacker ? (sim.slotOf(clerk.lastAttacker) ?? undefined) : undefined;
      if (by && !s.closing) raise(sim, s, by);
    }
    s.robbery = null;
    return;
  }
  if (!r) {
    if (s.closing || clerk.state !== 'normal') return;
    const by = inRoom.find((slot) => aimsAt(sim, slot, clerk) || (armed(slot) && slot.character.shotTimer > 0));
    if (!by) return;
    scatter(s, by);
    // (The shop a gun seller's tip names has a clerk who gives in: bad luck would end the job before it began.)
    const job = sim.activities.job as { kind: string; shop?: Place } | null;
    if (!(job?.kind === 'tip' && job.shop === s.place && by.id === 0) && s.rng.chance(s.place.spec.kind === 'guns' ? DRAW_GUNS : s.wary > 0 ? DRAW_WARY : DRAW)) {
      say(sim, s, 'draw', by.tag);
      clerk.inventory.give('pistol', 36);
      b.accuracy = 0.4;
      b.brave = true;
      sim.peds.fight(clerk, by.character);
      raise(sim, s, by);
      return;
    }
    r = s.robbery = { by: by.id, state: 'handsUp', timer: HANDS_UP, lost: 0, amount: s.rng.int(TILL[s.place.spec.kind].from, TILL[s.place.spec.kind].to) };
    b.threat = by.character;
    say(sim, s, 'hands', by.tag);
  }
  const robber = sim.players.find((o) => o.id === r!.by);
  const there = !!robber && !robber.down && s.within.has(robber.id) && armed(robber);
  if (r.state === 'bagged') {
    // The bag is on the counter: he keeps his hands up until it is taken.
    b.mode = 'cower';
    b.modeTimer = 1;
    clerk.shopAct = 1;
    r.timer -= dt;
    const taker = inRoom.find((o) => o.character.state === 'normal' && r.timer <= 0 && Math.hypot(o.character.pos.x - s.place.bag.x, o.character.pos.z - s.place.bag.z) < TAKE);
    if (taker) {
      taker.progress.addMoney(s.bag);
      sim.events.emit('money', { amount: s.bag, ...taker.tag });
      sim.events.emit('pickup', { kind: 'money', x: s.place.bag.x, y: s.place.till.y, z: s.place.bag.z });
      sim.events.emit('message', { text: `$${s.bag} from the till. The alarm is ringing: get out of here.`, duration: 4, ...taker.tag });
      sim.events.emit('tillTaken', { shop: s.place.index, amount: s.bag, ...taker.tag });
      s.bag = 0;
    }
    r.lost = there ? 0 : r.lost + dt;
    if (taker || r.lost > NERVE) {
      raise(sim, s, taker ?? robber);
      s.robbery = null;
      s.bag = 0;
    }
    return;
  }
  r.lost = there ? 0 : r.lost + dt;
  if (r.lost > NERVE) {
    // He put the gun away or left: the clerk hits the button.
    raise(sim, s, robber);
    s.robbery = null;
    return;
  }
  r.timer -= dt * (robber && robber.character.shotTimer > 0 ? 3 : 1);
  if (r.state === 'handsUp') {
    b.mode = 'cower';
    b.modeTimer = 1;
    clerk.shopAct = 1;
    if (robber) stand(clerk, Math.atan2(robber.character.pos.x - clerk.pos.x, robber.character.pos.z - clerk.pos.z), dt);
    if (r.timer <= 0) {
      r.state = 'bagging';
      r.timer = BAGGING;
      sim.events.emit('shopSound', { x: s.place.till.x, y: s.place.till.y, z: s.place.till.z, kind: 'till' });
      if (robber) say(sim, s, 'bag', robber.tag);
    }
    return;
  }
  b.mode = 'shop';
  clerk.shopAct = 2;
  stand(clerk, Math.atan2(s.place.till.x - clerk.pos.x, s.place.till.z - clerk.pos.z), dt);
  if (r.timer <= 0) {
    r.state = 'bagged';
    r.timer = STANDS;
    s.bag = r.amount;
    s.emptied = true;
    if (robber) say(sim, s, 'done', robber.tag);
  }
}

function updateClerk(sim: Sim, s: Shop, dt: number): void {
  const c = s.clerk;
  if (!c || !ours(c) || s.robbery) return;
  const b = c.brain!;
  const p = s.place;
  if (s.closing) {
    // Down behind the counter until the robber is gone.
    b.mode = 'cower';
    b.modeTimer = 1;
    b.threat = null;
    c.shopAct = 0;
    c.moveSpeed = 0;
    return;
  }
  b.mode = 'shop';
  c.shopAct = s.talk > 0 ? 3 : 0;
  if (!walkTo(sim, c, p.clerk, 1.3, dt, 0.25)) return;
  // He looks at whoever is paying, else at the player if one is in, else at the shop.
  const paying = s.customers.find((o) => o.state === 'pay' && o.c.alive);
  const player = sim.players.find((o) => s.within.has(o.id));
  const at = paying?.c.pos ?? (player && Math.hypot(player.character.pos.x - c.pos.x, player.character.pos.z - c.pos.z) < 6 ? player.character.pos : null);
  stand(c, at ? Math.atan2(at.x - c.pos.x, at.z - c.pos.z) : p.clerk.heading, dt);
  if (paying) c.shopAct = c.shopAct || 2;
}

function updateCustomer(sim: Sim, s: Shop, o: Customer, dt: number): void {
  const { c } = o;
  const p = s.place;
  const b = c.brain!;
  o.timer -= dt;
  switch (o.state) {
    case 'toShelf':
      if (walkTo(sim, c, p.goods[o.shelf]!, 1.25 * b.speedMul, dt)) {
        // (The player took the stool on his way there.)
        if (s.meals.some((m) => m.at === o.shelf)) o.shelf = freeShelf(s);
        else {
          o.state = 'browse';
          o.timer = p.goods[o.shelf]!.seat ? s.rng.range(25, 60) : s.rng.range(5, 14);
        }
      }
      break;
    case 'browse':
      if (p.goods[o.shelf]!.seat) {
        perch(p, c, o.shelf, Math.min(1, Math.max(0, c.sit + (o.timer > 0 ? dt / SAT : -dt / (UP - EATEN)))));
        if (o.timer <= 0 && c.sit > 0) break;
      } else stand(c, shelfHeading(p, o.shelf), dt);
      if (o.timer > 0) break;
      if (s.closing) o.state = 'leave';
      else if (o.left > 0) {
        o.left--;
        o.shelf = freeShelf(s);
        o.state = 'toShelf';
      } else if (!s.clerk?.alive) o.state = 'leave';
      else if (!s.customers.some((q) => q !== o && (q.state === 'toPay' || q.state === 'pay'))) {
        o.shelf = -1;
        o.state = 'toPay';
      } else o.timer = 2;
      break;
    case 'toPay':
      if (walkTo(sim, c, p.pay, 1.25 * b.speedMul, dt)) {
        o.state = 'pay';
        o.timer = s.rng.range(3.5, 6);
      }
      break;
    case 'pay':
      stand(c, Math.atan2(p.clerk.x - c.pos.x, p.clerk.z - c.pos.z), dt);
      if (o.timer <= 0) o.state = 'leave';
      break;
    case 'cower':
      b.mode = 'cower';
      b.modeTimer = 1;
      c.shopAct = 0;
      c.moveSpeed = 0;
      if (!s.robbery && s.alarm <= 0 && s.within.size === 0) {
        b.mode = 'shop';
        o.state = 'leave';
      }
      break;
    case 'run':
      if (o.timer > 0) {
        c.moveSpeed = 0;
        break;
      }
      sim.peds.steerTo(c, p.outside.x, p.outside.z, 5.6 * b.speedMul, dt);
      if (!p.contains(c.pos.x, c.pos.z)) sim.peds.flee(c, p.inside.x, p.inside.z, b.threat);
      break;
    case 'leave':
      if (walkTo(sim, c, p.outside, 1.3 * b.speedMul, dt, 0.5)) {
        const walk = sim.world.walk;
        b.mode = 'wander';
        b.toNode = walk.nearestNode(c.pos.x, c.pos.z);
        b.fromNode = b.toNode;
        s.served = [...s.served.slice(-7), c.id];
      }
      break;
  }
}

/** A walker passing the door turns in. */
function invite(sim: Sim, s: Shop): void {
  const p = s.place;
  if (s.customers.length >= TILL[p.spec.kind].customers) return;
  for (const c of sim.characters) {
    if (c.removed || c.owner !== 'ped' || c.role !== 'civilian' || c.persistent || !c.alive || c.state !== 'normal' || c.brain?.mode !== 'wander' || c.sit > 0 || c.phoneTimer > 0 || c.hailTimer > 0 || s.served.includes(c.id)) continue;
    if (Math.hypot(c.pos.x - p.outside.x, c.pos.z - p.outside.z) > 7 || sim.world.isOnRoad(c.pos.x, c.pos.z)) continue;
    c.owner = 'none';
    c.persistent = true;
    c.brain!.mode = 'shop';
    c.brain!.indoors = true;
    s.customers.push({ c, state: 'toShelf', timer: 0, shelf: freeShelf(s), left: s.rng.int(0, 1) });
    return;
  }
}

/** Whether a shop (or the gun shop at the layout's `poi`, one without a room always) serves now: not while it is held up, or its clerk is gone. */
export function serving(sim: Sim, at: string | Place): boolean {
  const s = shopsOf(sim).find((o) => (typeof at === 'string' ? o.place.spec.poi === at : o.place === at));
  return !s || (!s.robbery && !s.closing && s.shut <= 0 && (!s.staffed || !!s.clerk?.alive));
}

/** Whether a shop's till is there to be robbed; `now`: or is being robbed this moment. */
export function robbable(sim: Sim, place: Place, now = false): boolean {
  const s = shopsOf(sim)[place.index]!;
  return (now && !!s.robbery) || (serving(sim, place) && !s.emptied);
}

/** The clerk of `place` says a line of `kind` to one player. */
export function speakFor(sim: Sim, place: Place, kind: ClerkLine, tag: { playerId?: number }): void {
  say(sim, shopsOf(sim)[place.index]!, kind, tag);
}

/** The bell over the door. */
function bell(sim: Sim, s: Shop): void {
  sim.events.emit('shopSound', { x: s.place.door.x, y: s.place.floor + 2.2, z: s.place.door.z, kind: 'bell' });
}

/** The players who came in and went out since the last step. */
function updateVisits(sim: Sim, s: Shop): void {
  for (const slot of sim.players) {
    const c = slot.character;
    const inside = !c.vehicle && c.pos.y < s.place.ceiling && s.place.contains(c.pos.x, c.pos.z, s.within.has(slot.id) ? 0.3 : -0.3);
    if (inside === s.within.has(slot.id)) continue;
    if (!inside) {
      s.within.delete(slot.id);
      continue;
    }
    s.within.add(slot.id);
    bell(sim, s);
    if (s.clerk && ours(s.clerk) && !s.robbery && !s.closing && s.talk <= 0) say(sim, s, s.wary > 0 ? 'wary' : GREET[s.place.spec.kind], slot.tag);
  }
  if (s.within.size > sim.players.length) for (const id of [...s.within]) if (!sim.players.some((o) => o.id === id)) s.within.delete(id);
}

function updateShop(sim: Sim, s: Shop, dt: number): void {
  let near = Infinity;
  for (const slot of sim.players) {
    const pp = slot.pos();
    near = Math.min(near, Math.hypot(pp.x - s.place.door.x, pp.z - s.place.door.z));
  }
  // Whoever stays in a shop that has rung its alarm is not lost to the police: they come in for him.
  if (s.closing) for (const slot of sim.players) if (s.within.has(slot.id)) slot.wanted.told();
  s.talk = Math.max(0, s.talk - dt);
  s.alarm = Math.max(0, s.alarm - dt);
  if (s.shut > 0) {
    s.shut = Math.max(0, s.shut - dt);
    if (s.shut === 0) s.wary = WARY;
  } else s.wary = Math.max(0, s.wary - dt);
  sim.world.places.setShut(s.place, s.shut > 0 && !sim.multiplayer);
  if (near > FAR || (s.shut > 0 && !s.staffed)) {
    if (s.staffed) clear(s);
    if (s.closing) {
      s.closing = false;
      s.shut = SHUT;
    }
    return;
  }
  if (!s.staffed) {
    if (near > NEAR) return;
    if (sim.shopPeople) staff(sim, s);
  }
  updateVisits(sim, s);
  updateMeals(sim, s, dt);
  if (s.kept?.by?.state === 'normal') perch(s.place, s.kept.by, s.kept.at, 1);
  if (!s.staffed) return;
  updateHoldUp(sim, s, dt);
  updateClerk(sim, s, dt);
  s.customers = s.customers.filter((o) => {
    if (o.c.removed) return false;
    if (o.c.alive && ours(o.c) && o.c.brain!.mode !== 'wander') return true;
    if (o.c.state === 'knocked') return true;
    release(o.c);
    return false;
  });
  for (const o of s.customers) {
    if (ours(o.c)) updateCustomer(sim, s, o, dt);
    // Knocked off his stool, or up from it in a hurry.
    else unseat(o.c);
  }
  if (s.closing) {
    if (s.within.size === 0 && s.alarm <= 0 && !s.customers.some((o) => s.place.contains(o.c.pos.x, o.c.pos.z)) && !(near < 12 && sim.isVisible(s.place.till.x, s.place.floor, s.place.till.z))) {
      clear(s);
      s.closing = false;
      s.shut = SHUT;
    }
    return;
  }
  s.nextCustomer -= dt;
  if (s.nextCustomer <= 0 && !s.robbery) {
    s.nextCustomer = s.rng.range(6, 14);
    invite(sim, s);
  }
}

registerSystem({
  id: 'shops',
  slot: 'afterInteractions',
  update(sim, dt) {
    for (const s of shopsOf(sim)) updateShop(sim, s, dt);
    const change = dressing.get(sim);
    if (change && (change.timer -= dt) <= 0) {
      wear(sim, change.outfit);
      dressing.delete(sim);
    }
  },
  reset(sim) {
    dressing.delete(sim);
    const list = shops.get(sim);
    if (!list) return;
    for (const s of list) {
      clear(s);
      sim.world.places.setShut(s.place, false);
    }
    shops.delete(sim);
  },
});

/** Seconds each robbed shop stays shut and wary, by the shop's id. */
type ShopsSave = Record<string, [number, number]>;

registerSaveCodec<ShopsSave>({
  key: 'shops',
  serialize: (sim) => {
    const out: ShopsSave = {};
    // Saved with the alarm still ringing or the robber about: it is shut all the same.
    for (const s of shops.get(sim) ?? []) if (s.shut > 0 || s.wary > 0 || s.closing) out[s.place.spec.id] = [Math.round(s.closing ? SHUT : s.shut), Math.round(s.wary)];
    return Object.keys(out).length ? out : undefined;
  },
  parse: (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const out: ShopsSave = {};
    for (const [id, v] of Object.entries(raw)) {
      if (!Array.isArray(v) || v.length !== 2 || !v.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) continue;
      out[id] = [Math.min(SHUT, v[0]), Math.min(WARY, v[1])];
    }
    return out;
  },
  apply: (sim, saved) => {
    for (const s of shopsOf(sim)) [s.shut, s.wary] = saved[s.place.spec.id] ?? [0, 0];
  },
});

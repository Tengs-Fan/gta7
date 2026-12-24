// First Azura Bank downtown (world/shops.ts Places.bank): its people, and the robbery one can read from the room. A gun drawn
// in the hall puts everybody down; the guard goes for his own unless he is looked in the eye first. A while later one of the
// tellers reaches for the alarm, which a gun on her stops and any shot sets off. The tills give little and at once; the vault
// has a time lock, shorter if the manager is made to open it, and in it lie LOADS loads of money at LOAD_TIME s each: the
// longer one stays the more one carries out, and the more police stand outside. Out by the front into them, or by the back
// door to the loading bay, where a car may have been left; from the fourth star the police close the alley's north end, never
// the south. After it the bank stays shut for SHUT s, which is saved.
//
// A mission can take the room over (takeBank): none of the above happens until it gives it back.
//
// In a multiplayer room the hall and its people are as here and stand open day and night, but nothing in it can be robbed (what
// its doors, its tills and its vault do is not sent): the markers say so.

import { Rng } from '../core/rng';
import { localX, localZ, toWorld, worldHeading, type Frame } from '../world/frame';
import { crossing, insetLoop, lineLength, nearestOnLine, pointAt } from '../world/outline';
import { hashInts } from '../world/layout';
import type { StaticWorld } from '../world/staticWorld';
import { BANK_OPEN, type Place, type RoomKind, type Spot } from '../world/shops';
import { isWoman } from './appearance';
import type { Appearance, Character, Vehicle } from './entities';
import type { Marker } from './interactions';
import type { PlayerSlot } from './playerSlot';
import { registerSaveCodec } from './saveExt';
import { aimsAt, armed, CASHIER, CLERK, ours, person, release, stand, walkTo } from './shops';
import type { Sim } from './sim';
import { lineSeconds } from './speech';
import { registerSystem } from './systems';
import type { PlayerView } from './viewState';

/** People are put into the bank when a player comes this near its door (m), and taken out this far from every player. */
const NEAR = 75;
const FAR = 100;
/** Seconds the bank stays shut after a robbery: three of the game's days. */
export const SHUT = 4320;
/** The guard draws this long after a gun is out (s), unless it is on him by then. */
export const GUARD_DRAWS = 1.2;
/** A teller goes for the alarm this long after the gun is out, or after the last try (s, from and to), and is at it for REACH s. */
export const NERVE: readonly [number, number] = [4, 8];
export const REACH = 2.2;
/** What a till holds ($) and how long it takes to empty (s). */
export const TILL: readonly [number, number] = [300, 500];
export const TILL_TIME = 2.5;
/** The vault's time lock (s), and with the manager's key. */
export const TIME_LOCK = 60;
export const KEY_LOCK = 30;
/** The loads of money in the vault, what each is worth ($) and how long it takes (s); after the HOT-th comes the fourth star. */
export const LOADS = 10;
export const LOAD = 1000;
export const LOAD_TIME = 3;
export const HOT = 5;
/** The alley's north end is closed this long (s) after the fourth star: who leaves with HOT loads at once drives out by it. */
export const CLOSES = 14;
/** The alarm rings this long (s). */
export const ALARM = 90;
/** The robbery is over once the bank has been without a player for this long (s). */
const GONE = 45;
/** How fast (a second) the gate slides and the vault's door turns. */
const GATE_SPEED = 0.8;
const VAULT_SPEED = 0.34;
/** A gun is seen from this far in the hall (m). */
const AIM_RANGE = 18;
/** Whoever fills his bag stays within this of where he began (m). */
const STAY = 0.9;
const CUSTOMERS = 5;
/** The bank's people are numbered from here, after the shops' (shops.ts). */
const FIRST_ID = 830_000;

export const GUARD = 'Guard';
export const MANAGER = 'Bank manager';
/** Who talks to the robber from the street. */
export const HAILER = 'Police loudhailer';
const PLEAS = ['Please! I only started on Monday!', 'Take it, just take it!'];
export type BankLine = 'greet' | 'gun' | 'yield' | 'draw' | 'please' | 'key' | 'lock' | 'shut' | 'hail' | 'again';
export const BANK_LINES: Readonly<Record<string, Readonly<Partial<Record<BankLine, readonly string[]>>>>> = {
  [GUARD]: {
    greet: ['Welcome to First Azura. Tellers are straight ahead.', 'Take a number. We do not have numbers. Take a place, then.'],
    gun: ['Hey. Put that away, right now.'],
    yield: ['Okay! Okay. It is on the floor. Nobody pays me enough.'],
    draw: ['Drop it! Drop the gun!'],
    shut: ['We are closing up. This way out, please.'],
  },
  // The tellers', in the shops' clerks' voices.
  [CLERK]: { please: PLEAS },
  [CASHIER]: { please: PLEAS },
  [MANAGER]: {
    key: ['All right! I have the key. Do not hurt anyone.'],
    lock: ['It still takes thirty seconds. I did not build the thing.'],
  },
  [HAILER]: {
    hail: ['This is the San Azura Police! The bank is surrounded. Come out with your hands up!'],
    again: ['You in the bank! Put the gun down and let those people go!', 'There is one door, and we are all looking at it. Walk out slowly!', 'Nobody has to get hurt over this! Think about your mother!'],
  },
};
/** Said once, the first time anyone stands before the open vault. */
export const VAULT_HINT = 'Ten loads, $1,000 each. The longer you fill, the more police wait outside. EXIT leads to the alley.';
export const MP_NO_BANK = 'The bank can only be robbed in single player.';

type State = 'stay' | 'go' | 'leave' | 'down' | 'run';

interface Customer {
  c: Character;
  state: State;
  timer: number;
  /** Index in SPOTS of where he is or goes. */
  spot: number;
}

/** Where the bank's customers stand, in its plan: in the queue, at the tellers' windows, at the desk and the machines. */
const SPOTS: ReadonlyArray<{ kind: 'queue' | 'window' | 'desk' | 'machine'; x: number; d: number; face: number }> = [
  { kind: 'window', x: 7.7, d: 11.5, face: 0 },
  { kind: 'window', x: 10.1, d: 11.5, face: 0 },
  { kind: 'window', x: 12.5, d: 11.5, face: 0 },
  { kind: 'window', x: 14.9, d: 11.5, face: 0 },
  { kind: 'queue', x: 9.7, d: 10.05, face: -Math.PI / 2 },
  { kind: 'queue', x: 11, d: 10.05, face: -Math.PI / 2 },
  { kind: 'queue', x: 12.3, d: 10.05, face: -Math.PI / 2 },
  { kind: 'desk', x: 13.1, d: 7.05, face: Math.PI },
  { kind: 'machine', x: 26.15, d: 7.2, face: Math.PI / 2 },
  { kind: 'machine', x: 26.15, d: 8.4, face: Math.PI / 2 },
];

interface Heist {
  /** The slot whose gun came out first. */
  by: number;
  time: number;
  /** What the guard does: about to draw, has given in, or has made up his mind. */
  guard: 'watch' | 'yield' | 'done';
  /** Who reaches for the alarm (a teller's index) and for how long yet, or when the next one does. */
  reach: { teller: number; timer: number } | null;
  nerve: number;
  /** Dollars in each till. */
  tills: number[];
  /** Seconds left on the vault's lock, null while nobody has started it; and whether the manager has. */
  lock: number | null;
  manager: 'held' | 'walks' | 'opens';
  held: number;
  grab: { slot: number; kind: 'till' | 'load'; i: number; timer: number; x: number; z: number } | null;
  /** Seconds the bank has been without a player. */
  empty: number;
  /** Seconds since the fourth star, and whether the alley's north end is closed. */
  hot: number;
  closed: boolean;
  /** Where the officers outside stand, by their ids, and which place (CARS) each of their cars has, by its id. */
  posts: Map<number, Post>;
  cars: Map<number, number>;
  /** Seconds until the loudhailer speaks again, and whether it has yet. */
  hail: number;
  hailed: boolean;
  /** The officer at the door, whether he stands there yet, and for how long he has (or has been on his way); or when the next one tries it. */
  tries: { id: number; there: boolean; time: number } | null;
  nextTry: number;
}

/** An officer's place before the bank; `car`: behind the door of his own, on its left (1) or right (-1). */
interface Post extends Spot {
  car?: Vehicle;
  side?: 1 | -1;
}

export interface Bank {
  place: Place<'bank'>;
  rng: Rng;
  nextId: number;
  staffed: boolean;
  guard: Character | null;
  manager: Character | null;
  tellers: Array<Character | null>;
  customers: Customer[];
  nextCustomer: number;
  served: number[];
  within: Set<number>;
  talk: number;
  shut: number;
  closing: boolean;
  alarm: number;
  heist: Heist | null;
  /** How far the gate and the vault's door stand open (0 to 1), and which way they go. */
  gate: number;
  vault: number;
  open: boolean;
  loads: number;
  /** The hint at the vault has been given (saved). */
  told: boolean;
  hold: Hold | null;
}

export type BankZone = 'hall' | 'counter' | 'vault' | 'back';

/** The bank in a mission's hands (takeBank): its people stand where they are put and do nothing of themselves. */
export interface BankHold {
  /** The guard by the door, the tellers behind their windows, the customers and the manager, those there are. */
  readonly guard: Character | null;
  readonly tellers: Character[];
  readonly customers: Character[];
  readonly manager: Character | null;
  /** Where the money lies in the vault, and a spot in the corridor just inside the back door. */
  readonly bags: Spot;
  readonly backDoor: Spot;
  /** The vault's door, 0 shut to 1 open, and the gate before it with it. */
  setVault(k: number): void;
  /** The loads of money to be seen in the vault, 0 to LOADS. */
  setLoads(n: number): void;
  setAlarm(on: boolean): void;
  zone(x: number, z: number): BankZone | null;
  /** Hands the bank back: its people stay as the mission left them until nobody sees them go. */
  give(): void;
}

interface Hold {
  view: BankHold;
  vault: number;
  alarm: boolean;
}

const banks = new WeakMap<Sim, Bank>();

/** The sim's bank, null where the city has none with a room. */
export function bankOf(sim: Sim): Bank | null {
  const { bank: place } = sim.world.places;
  if (!place) return null;
  let b = banks.get(sim);
  if (!b) {
    b = {
      place,
      rng: new Rng(hashInts(sim.world.layout.seed, 0xba4c, 0x5409)),
      nextId: FIRST_ID,
      staffed: false,
      guard: null,
      manager: null,
      tellers: [],
      customers: [],
      nextCustomer: 0,
      served: [],
      within: new Set(),
      talk: 0,
      shut: 0,
      closing: false,
      alarm: 0,
      heist: null,
      gate: 0,
      vault: 0,
      open: false,
      loads: LOADS,
      told: false,
      hold: null,
    };
    banks.set(sim, b);
  }
  return b;
}

/** What the bank's room shows of its state; null where it is not simulated here (a multiplayer client's mirror). */
export function bankSeen(view: object, place: Place<RoomKind>): { shut: boolean; bag: number; bank: { gate: number; vault: number; loads: number; tape: boolean; back: boolean } } | null {
  const b = banks.get(view as Sim);
  if (!b || b.place !== place) return null;
  const { hours } = (view as Sim).clock;
  return { shut: !b.hold && b.within.size === 0 && !b.heist && !b.closing && (b.shut > 0 || !openNow(hours)), bag: 0, bank: { gate: b.gate, vault: b.vault, loads: b.loads, tape: b.shut > 0 && !b.hold, back: backOpen(b) } };
}

/** The back door is locked until the gate before the vault opens, which the corridor lies behind too. */
const backOpen = (b: Bank): boolean => !!b.hold || b.gate >= 0.9;

const openNow = (hours: number): boolean => hours >= BANK_OPEN.open && hours < BANK_OPEN.close;

/** Whether the money in the bank is a robber's to take: in free roam, by its own rules. */
const free = (sim: Sim, b: Bank): boolean => !sim.multiplayer && !b.hold && !sim.missions.active;

// ---------------------------------------------------------------------------
// What E does

const TILL_REF = 'till:';

/** The markers of the bank: a till behind each window, the vault's lock and its money. `label`: what a multiplayer client's say. */
export function bankMarkers(world: StaticWorld, label = ''): Marker[] {
  const p = world.places.bank;
  if (!p) return [];
  const mark = (ref: string, at: Spot, radius: number): Marker => ({ id: `bank:${ref}`, kind: 'bank', x: at.x, z: at.z, radius, label, color: 0xf2c94c, ref, indoors: true });
  const { tellers, vault } = p.plan;
  return [...tellers.map((t, i) => mark(`${TILL_REF}${i}`, p.at(t.x, 13.05), 0.9)), mark('lock', p.at(vault.panel.x, vault.panel.d - 0.5), 1.1), mark('vault', bagsAt(p), 1.1)];
}

/** Before the trolley on the right in the vault: out of the line from the street through the doors, the gate and the vault's own. */
const bagsAt = (p: Place<'bank'>): Spot => p.at(22.6, 20.8);

/** What the bank's marker says to the player, null while there is nothing to do there. */
export function bankPrompt(sim: Sim, m: Marker): string | null {
  if (sim.multiplayer) return MP_NO_BANK;
  const b = bankOf(sim);
  const h = b?.heist;
  if (!b || !h || !free(sim, b)) return null;
  if (m.ref.startsWith(TILL_REF)) return h.grab || !h.tills[Number(m.ref.slice(TILL_REF.length))] ? null : 'Press E to empty the till';
  if (m.ref === 'lock') {
    return h.lock === null ? `Press E to start the vault's time lock (${TIME_LOCK} s)` : null;
  }
  return !h.grab && b.vault >= 1 && b.loads > 0 ? `Press E to fill the bag ($${LOAD.toLocaleString('en-US')} a load)` : null;
}

export function useBank(sim: Sim, slot: PlayerView, m: Marker): void {
  const b = bankOf(sim);
  const h = b?.heist;
  if (!b || !h || sim.multiplayer || bankPrompt(sim, m) === null) return;
  const { x, z } = slot.character.pos;
  if (m.ref === 'lock') {
    h.lock = TIME_LOCK;
    sim.events.emit('shopSound', { x: m.x, y: b.place.floor + 1.3, z: m.z, kind: 'till' });
  } else if (m.ref === 'vault') h.grab = { slot: slot.id, kind: 'load', i: 0, timer: LOAD_TIME, x, z };
  else h.grab = { slot: slot.id, kind: 'till', i: Number(m.ref.slice(TILL_REF.length)), timer: TILL_TIME, x, z };
}

/** The line under the money while the bank is being robbed: what the vault is waiting for. */
export function bankStatus(view: object): string | null {
  const b = banks.get(view as Sim);
  const h = b?.heist;
  if (!b || !h || !b.within.has(0)) return null;
  if (b.vault >= 1) return b.loads > 0 ? `Vault: ${b.loads} load${b.loads === 1 ? '' : 's'} left` : 'The vault is empty';
  if (h.lock !== null) return `Vault opens in ${Math.ceil(h.lock)} s`;
  if (h.manager === 'walks') return 'The manager is on the way to the vault';
  return 'Vault: start the time lock, or put a gun on the manager';
}

// ---------------------------------------------------------------------------
// Its people

function say(sim: Sim, b: Bank, who: Character | null, speaker: string, kind: BankLine, tag: { playerId?: number }): void {
  if (!who?.alive) return;
  const text = b.rng.pick(BANK_LINES[speaker]![kind]!);
  const duration = lineSeconds(speaker, text);
  b.talk = duration;
  sim.events.emit('subtitle', { speaker, text, duration, ...tag });
}

function put(sim: Sim, b: Bank, x: number, d: number, face: number, wear?: Partial<Appearance>): Character {
  const c = person(sim, b, b.place.at(x, d), b.place.heading(face));
  // The guard and the manager are men, as their voices are.
  if (wear) c.man = wear.wear !== 'shirt';
  Object.assign(c.appearance, wear);
  return c;
}

/** What the bank's people wear: the guard's grey uniform and black cap, the manager's dark suit, the tellers' shirts (every other one a man). */
const GUARD_WEAR: Partial<Appearance> = { wear: 'guard', shirt: 0x8d99a3, pants: 0x16181c, hat: 0x15171b, build: 1.14 };
const MANAGER_WEAR: Partial<Appearance> = { wear: 'suit', shirt: 0x232a38, pants: 0x1c212c, hat: 0 };
const TELLER_SHIRTS = [0xdfe3e6, 0x3a4a66, 0x8fa8c4, 0x5e2a34];

const staffOf = (b: Bank): Character[] => [b.guard, b.manager, ...b.tellers].filter((c): c is Character => !!c);

/** The guard by the door, the manager in his office, a teller behind each window, and customers. */
function staff(sim: Sim, b: Bank, guard = true, tellers = 4, customers = b.rng.int(3, CUSTOMERS), manager = true): void {
  const { plan } = b.place;
  b.staffed = true;
  b.nextId = FIRST_ID + ((b.nextId - FIRST_ID) % 1000);
  b.guard = guard ? put(sim, b, plan.guard.x, plan.guard.d, plan.guard.face, GUARD_WEAR) : null;
  if (b.guard) b.guard.health = b.guard.maxHealth = 130;
  b.manager = manager ? put(sim, b, plan.clerk.x, plan.clerk.d, plan.clerk.face, MANAGER_WEAR) : null;
  b.tellers = plan.tellers.slice(0, tellers).map((t, i) => {
    const c = put(sim, b, t.x, t.d, t.face, { wear: 'shirt', shirt: TELLER_SHIRTS[i]!, pants: 0x20242c, hat: 0 });
    c.man = i % 2 === 0;
    c.woman = !c.man;
    return c;
  });
  const spots = b.rng.shuffle(SPOTS.map((_, i) => i));
  for (const spot of spots.slice(0, customers)) {
    const s = SPOTS[spot]!;
    b.customers.push({ c: put(sim, b, s.x, s.d, s.face), state: 'stay', timer: b.rng.range(6, 25), spot });
  }
  b.nextCustomer = b.rng.range(8, 20);
}

/** Its people go, the dead left to the street's clearing up. */
function clear(b: Bank): void {
  for (const c of [...staffOf(b), ...b.customers.map((o) => o.c)]) {
    if (c.alive) c.removed = true;
    else release(c);
  }
  b.guard = b.manager = null;
  b.tellers = [];
  b.customers = [];
  b.staffed = false;
}

function cower(c: Character, by: Character | null, hands: boolean): void {
  const brain = c.brain!;
  brain.mode = 'cower';
  brain.modeTimer = 1;
  brain.threat = by;
  c.shopAct = hands ? 1 : 0;
  c.moveSpeed = 0;
}

const freeSpot = (b: Bank, kind: (typeof SPOTS)[number]['kind']): number => SPOTS.findIndex((s, i) => s.kind === kind && !b.customers.some((o) => o.spot === i));

/** The customers going about their business: in the queue, to a window, home. */
function updateCustomer(sim: Sim, b: Bank, o: Customer, dt: number): void {
  const { c } = o;
  const p = b.place;
  const brain = c.brain!;
  o.timer -= dt;
  switch (o.state) {
    case 'go':
    case 'stay': {
      const s = SPOTS[o.spot]!;
      if (!walkTo(sim, c, p.at(s.x, s.d), 1.2 * brain.speedMul, dt)) break;
      if (o.state === 'go') {
        o.state = 'stay';
        o.timer = s.kind === 'queue' ? b.rng.range(3, 6) : b.rng.range(12, 30);
      }
      stand(c, p.heading(s.face), dt);
      c.shopAct = s.kind === 'desk' || s.kind === 'machine' ? 2 : 0;
      if (o.timer > 0) break;
      const next = b.closing ? -1 : s.kind === 'queue' ? freeSpot(b, 'window') : s.kind === 'desk' ? freeSpot(b, 'queue') : -1;
      if (next >= 0) {
        o.spot = next;
        o.state = 'go';
      } else if (s.kind === 'queue' || s.kind === 'desk') o.timer = 3;
      else o.state = 'leave';
      break;
    }
    case 'down':
      cower(c, brain.threat, false);
      if (!b.heist && b.alarm <= 0 && b.within.size === 0) {
        brain.mode = 'shop';
        o.state = 'leave';
      }
      break;
    case 'run':
      if (o.timer > 0) {
        c.moveSpeed = 0;
        break;
      }
      sim.peds.steerTo(c, p.outside.x, p.outside.z, 5.4 * brain.speedMul, dt);
      if (!p.contains(c.pos.x, c.pos.z)) sim.peds.flee(c, p.inside.x, p.inside.z, brain.threat);
      break;
    case 'leave':
      c.shopAct = 0;
      if (walkTo(sim, c, p.outside, 1.25 * brain.speedMul, dt, 0.5)) {
        brain.mode = 'wander';
        brain.toNode = brain.fromNode = sim.world.walk.nearestNode(c.pos.x, c.pos.z);
        b.served = [...b.served.slice(-9), c.id];
      }
      break;
  }
}

/** Somebody walking past goes in, to the queue. */
function invite(sim: Sim, b: Bank): void {
  const p = b.place;
  const spot = b.rng.chance(0.3) ? freeSpot(b, 'machine') : freeSpot(b, 'queue');
  if (b.customers.length >= CUSTOMERS || spot < 0) return;
  for (const c of sim.characters) {
    if (c.removed || c.owner !== 'ped' || c.role !== 'civilian' || c.persistent || !c.alive || c.state !== 'normal' || c.brain?.mode !== 'wander' || c.sit > 0 || c.phoneTimer > 0 || c.hailTimer > 0 || b.served.includes(c.id)) continue;
    if (Math.hypot(c.pos.x - p.outside.x, c.pos.z - p.outside.z) > 8 || sim.world.isOnRoad(c.pos.x, c.pos.z)) continue;
    c.owner = 'none';
    c.persistent = true;
    c.brain!.mode = 'shop';
    c.brain!.indoors = true;
    b.customers.push({ c, state: 'go', timer: 0, spot });
    return;
  }
}

/** The staff at their work. */
function updateStaff(sim: Sim, b: Bank, dt: number): void {
  const { plan } = b.place;
  const near = sim.players.find((s) => b.within.has(s.id));
  const posts: Array<[Character | null | undefined, { x: number; d: number; face: number }]> = [[b.guard, plan.guard], [b.manager, plan.clerk], ...plan.tellers.map((t, i): [Character | null | undefined, typeof t] => [b.tellers[i], t])];
  for (const [c, at] of posts) {
    if (!c || !ours(c)) continue;
    c.brain!.mode = 'shop';
    if (!walkTo(sim, c, b.place.at(at.x, at.d), 1.3, dt, 0.25)) continue;
    const guard = c === b.guard;
    // The guard looks at whoever comes in.
    const look = guard && near && Math.hypot(near.pos().x - c.pos.x, near.pos().z - c.pos.z) < 7 ? near.pos() : null;
    stand(c, look ? Math.atan2(look.x - c.pos.x, look.z - c.pos.z) : b.place.heading(at.face), dt);
    c.shopAct = guard ? (b.talk > 0 ? 3 : 0) : b.customers.some((o) => o.state === 'stay' && SPOTS[o.spot]!.kind === 'window' && Math.abs(SPOTS[o.spot]!.x - at.x) < 0.5) ? 2 : 0;
  }
}

// ---------------------------------------------------------------------------
// The robbery

function raise(sim: Sim, b: Bank, slot: PlayerSlot | undefined): void {
  if (b.alarm > 0) return;
  b.alarm = ALARM;
  b.closing = true;
  ring(sim, b, ALARM);
  const { x, z } = b.place.door;
  slot?.wanted.crime('robbery', x, z, slot);
}

function ring(sim: Sim, b: Bank, seconds: number): void {
  const at = b.place.at(b.place.plan.w / 2, 8);
  sim.events.emit('shopAlarm', { x: at.x, y: b.place.floor + 4, z: at.z, seconds });
}

/** Everybody down, or out by the door if the gunman does not stand before it. */
function scatter(b: Bank, by: Character): void {
  const door = b.place.inside;
  for (const o of b.customers) {
    if (!ours(o.c) || o.state === 'down' || o.state === 'run') continue;
    const barred = Math.hypot(by.pos.x - door.x, by.pos.z - door.z) < Math.hypot(o.c.pos.x - door.x, o.c.pos.z - door.z);
    o.state = !barred && b.rng.chance(0.4) ? 'run' : 'down';
    o.timer = b.rng.range(0.2, 0.8);
    o.c.shopAct = 0;
    o.c.brain!.threat = by;
  }
}

function start(sim: Sim, b: Bank, by: PlayerSlot): void {
  b.heist = {
    by: by.id,
    time: 0,
    guard: 'watch',
    reach: null,
    nerve: b.rng.range(...NERVE),
    tills: b.tellers.map(() => b.rng.int(...TILL)),
    lock: null,
    manager: 'held',
    held: 0,
    grab: null,
    empty: 0,
    hot: 0,
    closed: false,
    posts: new Map(),
    cars: new Map(),
    hail: 0,
    hailed: false,
    tries: null,
    nextTry: b.rng.range(...TRY_AFTER),
  };
  scatter(b, by.character);
  const teller = b.tellers.find((c) => c && ours(c)) ?? null;
  if (b.guard && ours(b.guard)) say(sim, b, b.guard, GUARD, 'gun', by.tag);
  else if (teller) say(sim, b, teller, isWoman(teller) ? CASHIER : CLERK, 'please', by.tag);
}

function updateGuard(sim: Sim, b: Bank, h: Heist, by: PlayerSlot): void {
  const g = b.guard;
  if (!g || !ours(g)) return;
  if (h.guard === 'yield') {
    cower(g, by.character, true);
    return;
  }
  if (h.guard === 'done') {
    // He does not walk off because the robber is out of his sight for a while.
    if (g.brain!.mode === 'wander') sim.peds.fight(g, by.character);
    return;
  }
  g.shopAct = 0;
  g.moveSpeed = 0;
  g.heading = Math.atan2(by.pos().x - g.pos.x, by.pos().z - g.pos.z);
  if (sim.players.some((s) => b.within.has(s.id) && aimsAt(sim, s, g, AIM_RANGE))) {
    h.guard = 'yield';
    say(sim, b, g, GUARD, 'yield', by.tag);
  } else if (h.time >= GUARD_DRAWS) {
    h.guard = 'done';
    say(sim, b, g, GUARD, 'draw', by.tag);
    g.inventory.give('pistol', 36);
    g.brain!.accuracy = 0.45;
    g.brain!.brave = true;
    sim.peds.fight(g, by.character);
  }
}

/** The tellers with their hands up, one of them now and then with a hand under the counter. */
function updateTellers(sim: Sim, b: Bank, h: Heist, by: PlayerSlot, dt: number): void {
  const held = (c: Character) => sim.players.some((s) => b.within.has(s.id) && aimsAt(sim, s, c, AIM_RANGE));
  b.tellers.forEach((c, i) => {
    if (c && ours(c) && h.reach?.teller !== i) cower(c, by.character, true);
  });
  // (Nor when the police stand outside already.)
  if (b.alarm > 0 || h.hailed) {
    h.reach = null;
    return;
  }
  if (h.reach) {
    const c = b.tellers[h.reach.teller];
    if (!c || !ours(c) || held(c)) {
      h.reach = null;
      h.nerve = b.rng.range(...NERVE) + 2;
      return;
    }
    stand(c, b.place.heading(Math.PI), dt);
    // One hand still up, the other on its way down (peds.ts cowerHandsUp).
    cower(c, by.character, true);
    c.shopAct = 2;
    h.reach.timer -= dt;
    if (h.reach.timer <= 0) raise(sim, b, by);
    return;
  }
  h.nerve -= dt;
  if (h.nerve > 0) return;
  // The one the gunman looks at least.
  const able = b.tellers.flatMap((c, i) => (c && ours(c) && !held(c) ? [i] : []));
  if (able.length === 0) return;
  h.reach = { teller: b.rng.pick(able), timer: REACH };
  if (!b.told) sim.events.emit('message', { text: `A teller is reaching for the alarm. Aim at ${isWoman(b.tellers[h.reach.teller]!) ? 'her' : 'him'} to stop it.`, duration: REACH + 1, ...by.tag });
}

function updateManager(sim: Sim, b: Bank, h: Heist, by: PlayerSlot, dt: number): void {
  const m = b.manager;
  if (!m || !ours(m)) return;
  const { panel } = b.place.plan.vault;
  if (h.manager === 'held') {
    cower(m, by.character, true);
    const on = sim.players.some((s) => b.within.has(s.id) && aimsAt(sim, s, m, AIM_RANGE));
    h.held = on ? h.held + dt : 0;
    if (h.held < 0.7 || b.open || (h.lock !== null && h.lock <= KEY_LOCK)) return;
    h.manager = 'walks';
    say(sim, b, m, MANAGER, 'key', by.tag);
  }
  m.brain!.mode = 'shop';
  m.shopAct = 0;
  if (!walkTo(sim, m, b.place.at(panel.x - 0.35, panel.d - 0.5), 2.6, dt, 0.3)) return;
  stand(m, b.place.heading(0), dt);
  if (h.manager === 'opens') {
    if (b.open) cower(m, by.character, true);
    else m.shopAct = 2;
    return;
  }
  h.manager = 'opens';
  h.lock = Math.min(h.lock ?? KEY_LOCK, KEY_LOCK);
  say(sim, b, m, MANAGER, 'lock', by.tag);
}

/** The bag being filled: a till, or load after load for as long as he stands there. */
function updateGrab(sim: Sim, b: Bank, h: Heist, dt: number): void {
  const g = h.grab;
  if (!g) return;
  const slot = sim.players.find((s) => s.id === g.slot);
  const c = slot?.character;
  if (!slot || !c || slot.down || c.state !== 'normal' || c.aiming || Math.hypot(c.pos.x - g.x, c.pos.z - g.z) > STAY) {
    if (c) c.shopAct = 0;
    h.grab = null;
    return;
  }
  c.shopAct = 2;
  g.timer -= dt;
  if (g.timer > 0) return;
  const amount = g.kind === 'till' ? h.tills[g.i]! : LOAD;
  slot.progress.addMoney(amount);
  sim.events.emit('money', { amount, ...slot.tag });
  sim.events.emit('pickup', { kind: 'money', x: c.pos.x, y: b.place.floor + 0.9, z: c.pos.z });
  if (g.kind === 'load') {
    b.loads--;
    if (LOADS - b.loads === HOT) slot.wanted.atLeast(4);
    if (b.loads > 0) {
      g.timer = LOAD_TIME;
      return;
    }
  } else h.tills[g.i] = 0;
  c.shopAct = 0;
  h.grab = null;
}

function updateHeist(sim: Sim, b: Bank, dt: number): void {
  const h = b.heist;
  if (!h) {
    if (!b.staffed || b.closing) return;
    const by = sim.players.find((s) => b.within.has(s.id) && !s.down && armed(s) && (s.character.aiming || s.character.shotTimer > 0));
    if (!by) return;
    if (free(sim, b)) start(sim, b, by);
    else scatter(b, by.character);
    return;
  }
  h.time += dt;
  const by = sim.players.find((s) => s.id === h.by) ?? sim.players[0]!;
  // Any shot is as good as the button.
  if (b.alarm <= 0 && (b.guard?.shotTimer ?? 0) > 0) raise(sim, b, by);
  for (const s of sim.players) if (b.within.has(s.id) && armed(s) && s.character.shotTimer > 0) raise(sim, b, s);
  updateGuard(sim, b, h, by);
  updateTellers(sim, b, h, by, dt);
  updateManager(sim, b, h, by, dt);
  if (h.lock !== null && !b.open) {
    h.lock = Math.max(0, h.lock - dt);
    if (h.lock === 0) {
      b.open = true;
      raise(sim, b, by);
      by.wanted.atLeast(3);
    }
  }
  if (b.vault >= 1 && !b.told && b.within.has(by.id) && b.place.local(by.pos().x, by.pos().z).d > 14) {
    b.told = true;
    sim.events.emit('message', { text: VAULT_HINT, duration: 7, ...by.tag });
  }
  updateGrab(sim, b, h, dt);
  updateSiege(sim, b, h, by, dt);
  if (!h.closed && LOADS - b.loads >= HOT && by.wanted.level >= 4 && (h.hot += dt) >= CLOSES) h.closed = closeAlley(sim, b, by);
  h.empty = b.within.size > 0 ? 0 : h.empty + dt;
  const pp = by.pos();
  if (by.down || h.empty > GONE || (h.empty > 0 && Math.hypot(pp.x - b.place.door.x, pp.z - b.place.door.z) > 60)) {
    // Whatever he took, somebody has seen his gun.
    if (!by.down) raise(sim, b, by);
    b.closing = true;
    b.heist = null;
    for (const c of staffOf(b)) if (ours(c)) cower(c, null, false);
  }
}

/** A cruiser across the alley's north mouth, the way a car in the loading bay gets out by; the south end stays open. */
function closeAlley(sim: Sim, b: Bank, by: PlayerSlot): boolean {
  const { bay } = b.place;
  if (!bay) return true;
  const { frame: f, tiers } = sim.world.layout.buildings.find((o) => o.id === b.place.spec.building)!;
  const t = tiers[0]!;
  const x = t.maxX + 1.3;
  return sim.roadblocks.post({ ...toWorld(f, x, t.minZ - 1.6), heading: worldHeading(f, Math.PI / 2) }, [toWorld(f, x - 1.6, t.minZ - 3.9), toWorld(f, x + 1.6, t.minZ - 3.9)], { x: f.sin, z: f.cos }, by, 19);
}

/** How many places there are round the front for officers, how far apart (rad) and how far from the door (m). */
const POSTS = 9;
const POST_STEP = 0.31;
/**
 * Where the units pull up while the bank is robbed, in its plan (d out into the street), the first to come at the first:
 * before the windows and across from the doors, the last of them (at four stars and more) further along.
 */
type Spot2 = Readonly<{ x: number; d: number }>;
const CARS: readonly Spot2[] = [{ x: 15.6, d: -8.4 }, { x: 25.6, d: -8.8 }, { x: 20.4, d: -12.6 }, { x: 33, d: -9 }, { x: 8.4, d: -12.4 }, { x: 32, d: -13 }, { x: 41, d: -9.6 }, { x: 1, d: -9 }];
/** Units still on their way go on to the front for this long (s) after he has left the bank. */
const HEARD = 12;
/** They swing in from this far before their places, out in the second lane (m). */
const SWING_IN = 11;
const SWING_LANE = -11.4;
/** The loudhailer speaks once this many stand before the bank, and again after so long (s, from and to). */
const HAIL_AT = 2;
const HAIL_AGAIN: readonly [number, number] = [22, 32];
/** One of them tries the door this long after the last (s, from and to), and stands in it for so long (s). */
const TRY_AFTER: readonly [number, number] = [16, 26];
const TRY_FOR = 2.6;
/** He never gets there: another one's turn. */
const TRY_GIVES_UP = 14;

/** The robbery `slot`'s player is at in the bank's hall, while the police wait for him outside: up to three stars. Null otherwise. */
function besieged(sim: Sim, slot: PlayerSlot): { b: Bank; h: Heist } | null {
  const b = banks.get(sim);
  const h = b?.heist;
  return b && h && slot.id === h.by && slot.wanted.level < 4 && b.within.has(slot.id) ? { b, h } : null;
}

/**
 * Where unit `v` pulls up while `slot`'s player robs the bank, and by way of where, and whether it has come as far as that street; null when it is to go after him, or all
 * places are taken. At any level, and for as long after he has slipped out as it takes them to hear of it: one that came
 * round the back instead would shut the alley's other end.
 */
export function siegeCar(sim: Sim, v: Vehicle, slot: PlayerSlot): { at: Spot; via: Spot; street: boolean } | null {
  const b = banks.get(sim);
  const h = b?.heist;
  if (!b || !h || slot.id !== h.by || (!b.within.has(slot.id) && h.empty > HEARD)) return null;
  const { cars } = h;
  let k = cars.get(v.id);
  if (k === undefined) {
    const kept = new Set(sim.vehicles.filter((o) => !o.removed && cars.has(o.id)).map((o) => cars.get(o.id)));
    k = CARS.findIndex((_, i) => !kept.has(i));
    if (k < 0) return null;
    cars.set(v.id, k);
  }
  const { place } = b;
  const c = CARS[k]!;
  // From whichever end of the street it comes.
  const now = place.local(v.pos.x, v.pos.z);
  const end = now.x > c.x ? 1 : -1;
  return { street: now.d < 0 && now.d > -24, at: place.at(c.x, c.d), via: place.at(c.x + end * SWING_IN, Math.min(SWING_LANE, c.d - 2)) };
}

/** Whether `v` stands before the bank, out of its crew's hands, for them to stand behind. */
const parked = (b: Bank, v: Vehicle | null | undefined): v is Vehicle => !!v && !v.removed && !v.driver && v.owner === 'police' && v.speed < 1.5 && Math.hypot(v.pos.x - b.place.door.x, v.pos.z - b.place.door.z) < 24;

/** Where one stands behind the open front door of `car`, on its left (1) or right (-1). */
function behindDoor(car: Vehicle, side: 1 | -1): Spot {
  const out = (car.halfW + 0.5) * side;
  const back = -0.15;
  const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
  return { x: car.pos.x + cos * out + sin * back, z: car.pos.z - sin * out + cos * back };
}

/** Behind a front door of his own car, else round the front between the cars. */
function takePost(sim: Sim, b: Bank, h: Heist, c: Character): Post {
  const { door } = b.place;
  const car = c.brain?.car;
  if (parked(b, car)) {
    const own = (c.pos.x - car.pos.x) * Math.cos(car.heading) - (c.pos.z - car.pos.z) * Math.sin(car.heading) >= 0 ? 1 : -1;
    for (const side of [own, -own] as Array<1 | -1>) {
      if ([...h.posts.values()].some((o) => o.car === car && o.side === side)) continue;
      const at = behindDoor(car, side);
      if (sim.world.isFree(at.x, at.z, 0.35)) return { ...at, car, side };
    }
  }
  // From the middle outwards, to either side in turn, the farther ones behind the nearer.
  const n = [...h.posts.values()].filter((o) => !o.car).length;
  const k = n % POSTS;
  const angle = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * POST_STEP + (n >= POSTS ? POST_STEP / 2 : 0);
  const out = Math.atan2(b.place.outside.x - door.x, b.place.outside.z - door.z);
  for (let r = 9 + (k % 3) * 1.3; ; r += 1.1) {
    const at = { x: door.x + Math.sin(out + angle) * r, z: door.z + Math.cos(out + angle) * r };
    // (Not in a car that stands there, but behind it.)
    if (r < 18 && sim.vehicles.some((v) => !v.removed && v.speed < 1 && Math.hypot(v.pos.x - at.x, v.pos.z - at.z) < v.halfL + 0.2)) continue;
    return sim.world.findFreeSpot(at.x, at.z, 0.4, 3) ?? at;
  }
}

/**
 * Where officer `c` stands while `slot`'s player robs the bank, and the door he watches: they surround its front and wait
 * for him, up to three stars, behind the doors of the cars that got there. Null when he is to go after him: outside, or from
 * the fourth star. `at`: he is the one who tries the bank's door just now.
 */
export function siegePost(sim: Sim, c: Character, slot: PlayerSlot): (Post & { door: Spot; tries: boolean }) | null {
  const s = besieged(sim, slot);
  if (!s || s.b.place.contains(c.pos.x, c.pos.z)) return null;
  const { b, h } = s;
  const { door, plan } = b.place;
  if (h.tries?.id === c.id) {
    // Up the steps and to the leaf, to look in.
    return { ...b.place.at(plan.door.x + 0.35, -0.3), door: b.place.at(plan.door.x, 9), tries: true };
  }
  let post = h.posts.get(c.id);
  if (post?.car && !parked(b, post.car)) post = undefined;
  if (!post) h.posts.set(c.id, (post = takePost(sim, b, h, c)));
  // (His car may still have rolled a little, or been shoved.)
  return { ...post, ...(post.car && behindDoor(post.car, post.side!)), door, tries: false };
}

/** The loudhailer, and one of those outside at the door every so often. */
function updateSiege(sim: Sim, b: Bank, h: Heist, by: PlayerSlot, dt: number): void {
  if (!besieged(sim, by)) {
    h.tries = null;
    return;
  }
  const there = sim.characters.filter((c) => {
    const at = h.posts.get(c.id);
    return at && c.alive && !c.removed && c.state === 'normal' && Math.hypot(c.pos.x - at.x, c.pos.z - at.z) < 1.2;
  });
  h.hail -= dt;
  if (h.hail <= 0 && there.length >= HAIL_AT && b.talk <= 0) {
    say(sim, b, there[0]!, HAILER, h.hailed ? 'again' : 'hail', by.tag);
    h.hailed = true;
    h.hail = b.rng.range(...HAIL_AGAIN);
  }
  const t = h.tries;
  if (t) {
    const c = sim.characters.find((o) => o.id === t.id && o.alive && !o.removed);
    const door = b.place.at(b.place.plan.door.x, -0.3);
    t.time += dt;
    if (c && !t.there && Math.hypot(c.pos.x - door.x, c.pos.z - door.z) < 1) [t.there, t.time] = [true, 0];
    // With a gun on him he thinks better of it.
    if (c && (t.there ? t.time < TRY_FOR && !(t.time > 0.6 && aimsAt(sim, by, c, AIM_RANGE)) : t.time < TRY_GIVES_UP)) return;
    h.tries = null;
    h.nextTry = b.rng.range(...TRY_AFTER);
    return;
  }
  // Never the last two outside.
  if (there.length <= 2 || (h.nextTry -= dt) > 0) return;
  h.tries = { id: b.rng.pick(there).id, there: false, time: 0 };
}

/**
 * Where officer `c`, on his way to the bank's front at (tx, tz) while it is robbed, heads for first: round the block by its
 * pavements, so that nobody comes through the alley behind it, the robber's way out. Null when the way is straight.
 */
export function roundBlock(sim: Sim, c: Character, tx: number, tz: number): Spot | null {
  const b = banks.get(sim);
  if (!b?.heist || b.within.size === 0) return null;
  const { place } = b;
  const to = place.local(tx, tz);
  const at = place.local(c.pos.x, c.pos.z);
  // (Behind the bank and not in it; bound for its room, or for the street before it.)
  if (at.d < 0.5 || place.contains(c.pos.x, c.pos.z) || (to.d > 0.5 && !place.contains(tx, tz))) return null;
  const block = sim.world.blockNear(place.door.x, place.door.z);
  if (sim.world.layout.shape) return alongKerb(block.outline, place.frame, c.pos, place.door);
  const { rect: r, frame: f } = block;
  const edge = 7;
  const kerb = 2;
  // In the block's plan, which is the bank's own.
  const x = localX(f, c.pos.x, c.pos.z);
  const z = localZ(f, c.pos.x, c.pos.z);
  const north = z < (r.minZ + r.maxZ) / 2;
  const row = north ? r.minZ + kerb : r.maxZ - kerb;
  if (z < r.minZ + edge || z > r.maxZ - edge) return toWorld(f, r.minX + kerb, row);
  if (x > r.maxX - edge) return toWorld(f, r.maxX - kerb, row);
  // Between the houses: out the way he came.
  const alley = sim.world.places.bank!.bay!.maxX;
  return x > alley + 9 ? toWorld(f, r.maxX - kerb, z) : toWorld(f, x, row);
}

/** The next spot on the shorter way along a bent block's pavement from `from` to `to`; from between the houses, out by the nearer end of the alley. */
function alongKerb(outline: Float64Array, bank: Frame, from: Spot, to: Spot): Spot {
  const p = insetLoop(outline, 2);
  const walk = Float64Array.from([...p, p[0]!, p[1]!]);
  const at = nearestOnLine(walk, from.x, from.z);
  if (at.d > 5) {
    const ends = [-1, 1].flatMap((way) => {
      const [x, z] = [from.x + bank.sin * 150 * way, from.z + bank.cos * 150 * way];
      const hit = crossing([from.x, from.z, x, z], walk);
      return hit ? [{ x: hit.x, z: hit.z, s: hit.sa }] : [];
    });
    return ends.reduce((a, b) => (b.s < a.s ? b : a));
  }
  const all = lineLength(walk);
  const gap = (((nearestOnLine(walk, to.x, to.z).s - at.s) % all) + all) % all;
  const s = gap < all / 2 ? at.s + Math.min(gap, 6) : at.s - Math.min(all - gap, 6);
  return pointAt(walk, (s + all) % all);
}

// ---------------------------------------------------------------------------

function updateVisits(sim: Sim, b: Bank): void {
  const p = b.place;
  for (const slot of sim.players) {
    const c = slot.character;
    const inside = !c.vehicle && c.pos.y < p.ceiling && p.contains(c.pos.x, c.pos.z, b.within.has(slot.id) ? 0.3 : -0.3);
    if (inside === b.within.has(slot.id)) continue;
    if (!inside) {
      b.within.delete(slot.id);
      c.shopAct = 0;
      continue;
    }
    b.within.add(slot.id);
    if (!b.hold && b.guard && ours(b.guard) && !b.heist && !b.closing && b.talk <= 0) say(sim, b, b.guard, GUARD, openNow(sim.clock.hours) || sim.multiplayer ? 'greet' : 'shut', slot.tag);
  }
  if (b.within.size > sim.players.length) for (const id of [...b.within]) if (!sim.players.some((o) => o.id === id)) b.within.delete(id);
}

/** The doors as they stand: the street's shut out of hours and after a robbery, the gate and the vault as far as they have come. */
function updateDoors(sim: Sim, b: Bank, dt: number): void {
  const want = b.hold ? b.hold.vault : b.open ? 1 : 0;
  const to = (v: number, w: number, speed: number) => v + Math.max(-speed * dt, Math.min(speed * dt, w - v));
  b.gate = to(b.gate, want > 0 ? 1 : 0, GATE_SPEED);
  if (b.gate >= 1 || want === 0) b.vault = to(b.vault, want, VAULT_SPEED);
  const { bankLocks: l, places } = sim.world;
  if (!l || sim.multiplayer) return;
  l.gate.broken = b.gate >= 0.9;
  l.vault.broken = b.vault >= 0.9;
  l.leaf.broken = !l.vault.broken;
  const open = !!b.hold || !!b.heist || b.closing || b.within.size > 0 || (b.shut <= 0 && openNow(sim.clock.hours));
  places.setShut(b.place, !open);
  l.back.broken = backOpen(b);
}

function update(sim: Sim, dt: number): void {
  const b = bankOf(sim);
  if (!b) return;
  if (b.hold && !sim.missions.active) b.hold.view.give();
  let near = Infinity;
  for (const slot of sim.players) near = Math.min(near, Math.hypot(slot.pos().x - b.place.door.x, slot.pos().z - b.place.door.z));
  if (b.shut > 0) b.shut = Math.max(0, b.shut - dt);
  if (near > FAR && !b.hold && !b.staffed && !b.closing && b.vault === 0 && !b.heist) {
    updateDoors(sim, b, dt);
    return;
  }
  b.talk = Math.max(0, b.talk - dt);
  updateVisits(sim, b);
  if (b.hold) {
    // It rings for as long as the mission has it on.
    if (b.hold.alarm && (b.alarm -= dt) <= 0) ring(sim, b, (b.alarm = ALARM));
    updateDoors(sim, b, dt);
    return;
  }
  b.alarm = Math.max(0, b.alarm - dt);
  if (b.closing || b.heist) for (const s of sim.players) if (b.within.has(s.id) && b.closing) s.wanted.told();
  const day = sim.multiplayer || openNow(sim.clock.hours);
  if (!b.staffed && !b.closing && b.shut <= 0 && day && near < NEAR && sim.shopPeople) staff(sim, b);
  updateHeist(sim, b, dt);
  if (b.staffed) {
    b.customers = b.customers.filter((o) => {
      if (o.c.removed) return false;
      if ((o.c.alive && ours(o.c) && o.c.brain!.mode !== 'wander') || o.c.state === 'knocked') return true;
      release(o.c);
      return false;
    });
    for (const o of b.customers) if (ours(o.c)) updateCustomer(sim, b, o, dt);
    if (!b.heist && !b.closing) updateStaff(sim, b, dt);
    else if (!b.heist) for (const c of staffOf(b)) if (ours(c)) cower(c, null, false);
    if (!b.closing && !b.heist && day) {
      b.nextCustomer -= dt;
      if (b.nextCustomer <= 0) {
        b.nextCustomer = b.rng.range(8, 18);
        invite(sim, b);
      }
    }
  }
  updateDoors(sim, b, dt);
  if (b.heist || b.within.size > 0) return;
  // Shut once nobody sees its people go: after a robbery, at the end of the day, and with nobody about.
  const hall = b.place.at(b.place.plan.door.x, 6);
  const seen = near < 40 && sim.isVisible(hall.x, b.place.floor + 1, hall.z);
  if (b.closing ? near > FAR || (b.alarm <= 0 && (!seen || near > 25)) : near > FAR || (!day && !seen)) {
    if (b.staffed) clear(b);
    if (!b.closing) return;
    b.closing = false;
    b.shut = afterMission.delete(b) ? 0 : SHUT;
    b.open = false;
    b.gate = b.vault = 0;
    b.loads = LOADS;
    updateDoors(sim, b, dt);
  }
}

registerSystem({
  id: 'bank',
  slot: 'afterInteractions',
  update,
  reset(sim) {
    const b = banks.get(sim);
    if (!b) return;
    clear(b);
    banks.delete(sim);
    const l = sim.world.bankLocks;
    sim.world.places.setShut(b.place, false);
    if (l) {
      l.gate.broken = l.vault.broken = l.back.broken = false;
      l.leaf.broken = true;
    }
  },
});

// ---------------------------------------------------------------------------
// A mission's

/**
 * Hands the bank to the mission that runs: whoever was in it goes, and `guard`, so many `tellers` and `customers` take their
 * places for the mission to do with as it likes. Its doors stand open at any hour, and nothing in it is robbed, rung or
 * raised by itself, until `give()`, or until the mission ends however it ends. Null where there is no bank with a room.
 */
export function takeBank(sim: Sim, opts: { guard?: boolean; tellers?: number; customers?: number; manager?: boolean; vaultOpen?: boolean } = {}): BankHold | null {
  const b = bankOf(sim);
  if (!b) return null;
  b.hold?.view.give();
  clear(b);
  b.heist = null;
  b.closing = false;
  b.alarm = 0;
  b.loads = LOADS;
  staff(sim, b, opts.guard ?? true, opts.tellers ?? 4, Math.min(opts.customers ?? CUSTOMERS, SPOTS.length), opts.manager ?? true);
  const { place: p } = b;
  const hold: Hold = {
    vault: opts.vaultOpen ? 1 : 0,
    alarm: false,
    view: {
      guard: b.guard,
      manager: b.manager,
      tellers: b.tellers.filter((c): c is Character => !!c),
      customers: b.customers.map((o) => o.c),
      bags: bagsAt(p),
      backDoor: p.doors[1]!.inside,
      setVault(k) {
        hold.vault = Math.max(0, Math.min(1, k));
      },
      setLoads(n) {
        b.loads = Math.max(0, Math.min(LOADS, Math.round(n)));
      },
      setAlarm(on) {
        if (hold.alarm === on) return;
        hold.alarm = on;
        b.alarm = 0;
        if (!on) ring(sim, b, 0);
      },
      zone: (x, z) => zoneAt(p, x, z),
      give() {
        if (b.hold !== hold) return;
        if (hold.alarm) ring(sim, b, 0);
        b.hold = null;
        b.alarm = 0;
        b.open = false;
        // As after a robbery: it empties once nobody looks, but opens again the next day it can.
        b.closing = b.staffed;
        afterMission.add(b);
      },
    },
  };
  b.hold = hold;
  if (hold.vault > 0) b.gate = b.vault = 1;
  else b.gate = b.vault = 0;
  updateDoors(sim, b, 0);
  return hold.view;
}

/** Banks a mission has handed back and which have not emptied yet: they do not stay shut for it. */
const afterMission = new WeakSet<Bank>();

/** Which part of the bank (x, z) is in: the hall with its office, behind the counter, the vault, or the way to the back door. */
export function zoneAt(p: Place<'bank'>, x: number, z: number): BankZone | null {
  if (!p.contains(x, z)) return null;
  const at = p.local(x, z);
  if (at.d > p.plan.vault.d && at.x > 17) return 'vault';
  if (at.d > 15.4) return 'back';
  return at.d > 12.3 && at.x < 17.4 ? 'counter' : 'hall';
}

// ---------------------------------------------------------------------------

/** Seconds the bank stays shut, and whether the hint at the vault has been given. */
type BankSave = [number, number];

registerSaveCodec<BankSave>({
  key: 'bank',
  serialize: (sim) => {
    const b = banks.get(sim);
    if (!b) return undefined;
    const shut = b.heist || (b.closing && !afterMission.has(b)) ? SHUT : Math.round(b.shut);
    return shut > 0 || b.told ? [shut, b.told ? 1 : 0] : undefined;
  },
  parse: (raw) => {
    if (!Array.isArray(raw) || raw.length !== 2 || !raw.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) return undefined;
    return [Math.min(SHUT, raw[0] as number), raw[1] ? 1 : 0];
  },
  apply: (sim, [shut, told]) => {
    const b = bankOf(sim);
    if (b) [b.shut, b.told] = [shut, told > 0];
  },
});

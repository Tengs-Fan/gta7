// Markers the player can use on foot (gun shops, safehouse, mission starts)
// and drive-in garages (Spray Shack).

import { KESTREL_SCOPE } from '../world/country/kestrelTrail';
import { servicePrompt, serviceVehicle } from './energy';
import { OPAL_LOOKOUT } from '../world/country/crownRoute';
import { OPAL_SCOPE } from '../world/country/opalScope';
import { FIREPLACE, HALL, PLATFORMS } from '../world/country/kestrelVenues';
import { TRAM_INK, tramPrompt } from './activities/skyTram';
import { MERIDIAN_MARKER, meridianPrompt } from './activities/meridian';
import { BOX_OFFICE } from '../world/country/inletRow';
import { atMeridianDoor } from '../world/country/meridian';
import { FERRY_INK, ferryPrompt, HOP_INK } from './activities/coastalFerry';
import { COASTAL_LEGS, hasSoundline } from '../world/coastalFerry';
import { HOP_STOPS } from '../world/harbourHop';
import { GANGWAY, WESTWIND } from '../world/westwind';
import { MARKET } from '../world/country/harbour';
import { CAPSTAN_DESK, WEST_END } from './westEnd';
import { inPlanRect, rectCentre, toWorld } from '../world/frame';
import type { Poi } from '../world/layout';
import type { StaticWorld } from '../world/staticWorld';
import { getActivity } from './activities';
import { cabTakesEnter } from './activities/cab';
import { AIR_INK, airportOpen, boardingPoint, flightPrompt } from './activities/westwind';
import { monorailPrompt, rideMonorail } from './activities/monorail';
import { jobMarkers, MP_NO_PLACE_JOB, placeJobOpen } from './activities/placeJobs';
import { places } from './activities/places';
import { bankMarkers, bankPrompt, useBank } from './bank';
import { BOOK_CLUES, readBookClue } from './bookClues';
import { mailOffer, trackMail } from './letters/journey';
import { mailState } from './letters/state';
import { stillhouseOffer } from './stillhouse';
import { LastSailing } from './lastSailing';
import { CedarMarket } from './cedarMarket';
import { ElmKitchen } from './elmKitchen';
import { rescueOffer } from './missions/fourOClock';
import { LodgeService } from './kestrelLodge';
import { auroraVisible } from './clock';
import { Orbit } from './orbit';
import { canTakeVehicle, enterPromptFor } from './entry';
import { epitaphMarkers, readEpitaph } from './epitaphs';
import { cowMarkers, cowPrompt, tipCow } from './farms';
import { homeMarkers, homePrompt, useHome, type HomeSpot } from './home';
import { answerPayphone } from './payphone';
import { buyGoods, goodsPrompt, placeMarkers, serving, southbankMarkers } from './shops';
import { formatMoney } from '../core/math';
import { BUSINESS_DAILY, BUSINESS_NAME, BUSINESS_PRICE, buyProperty, GARAGE_PRICE, GARAGE_SLOTS, propertyState, storedCars } from './properties';
import { Inventory } from './entities';
import type { PlayerSlot } from './playerSlot';
import type { Sim } from './sim';
import type { PlayerView } from './viewState';
import { WEAPON_ORDER, WEAPONS, weaponKindOf, type WeaponId } from './specs';
import { HELI_SIGHT } from './wanted';

export type MarkerKind = 'mission' | 'gunshop' | 'save' | 'exportBoard' | 'courier' | 'garage' | 'business' | 'customs' | 'streetRun' | 'epitaph' | 'regatta' | 'monorail'
  | 'westwind' | 'coastalFerry' | 'harbourHop' | 'skyTram' | 'meridian' | 'mariner' | 'lodge' | 'lookout'
  | 'kitchen'
  | 'books'
  | 'hillClimb'
  | 'cow'
  // The payphone at the end of Hollister Lane, while it rings (sim/payphone.ts).
  | 'payphone'
  // A shelf, shop window or market stall (sim/shops.ts).
  | 'goods'
  // Work to be had in one (activities/placeJobs.ts).
  | 'placeJob'
  // A till, the vault's lock or its money at the bank (sim/bank.ts).
  | 'bank'
  // The bed, the wardrobe, the radio or the note in the player's flat (sim/home.ts).
  | 'home';

export interface Marker {
  id: string;
  kind: MarkerKind;
  x: number;
  z: number;
  radius: number;
  label: string;
  color: number;
  /** Mission markers carry the mission id. */
  ref: string;
  /** The kind of the place's radar and map icon (KINDS in ui/mapRender.ts), or none. */
  blip?: string;
  /** Inside a shop: no beam over it, and not from its roof. */
  indoors?: boolean;
}

/** AzurLink's teal. */
export const MONORAIL_COLOR = 0x0aa5ad;

/** The marker at the foot of AzurLink station `i`'s stairs, saying `label` (a multiplayer client's says why not). */
export function monorailMarker(at: { x: number; z: number }, i: number, label: string): Marker {
  return { id: `monorail_${i}`, kind: 'monorail', x: at.x, z: at.z, radius: 1.5, label, color: MONORAIL_COLOR, ref: String(i), blip: 'monorail' };
}

export interface ShopItem {
  id: string;
  label: string;
  price: number;
  weapon: WeaponId | null;
  ammo: number;
}

export const SPRAY_COST = 100;
/** Why the safehouse does not save in a multiplayer sim. */
export const MP_NO_SAVE = 'Saving is off in multiplayer.';
/** Why properties and Lou's export list do nothing in a multiplayer sim. */
export const MP_NO_PROPERTY = 'Properties are single-player only.';
export const MP_NO_EXPORT = "Lou's export list is single-player only.";

/** Whether `ammo` more rounds of `weapon` would add any (Inventory.give caps a gun's reserve): a full gun takes no more. */
function roomFor(inv: Inventory, weapon: WeaponId, ammo: number): boolean {
  const s = inv.slots.get(weapon);
  if (!s) return true;
  const probe = new Inventory();
  probe.slots.set(weapon, { ...s });
  probe.give(weapon, ammo);
  return probe.total(weapon) > inv.total(weapon);
}

export function shopItems(): ShopItem[] {
  const items: ShopItem[] = [];
  // Every weapon with a price: the first guns in key order, then the newer weapons from the cheapest up.
  const sold = WEAPON_ORDER.filter((id) => WEAPONS[id].price > 0);
  const first = sold.slice(0, 5);
  const rest = sold.slice(5).sort((a, b) => WEAPONS[a].price - WEAPONS[b].price);
  for (const id of [...first, ...rest]) {
    const w = WEAPONS[id];
    items.push({ id: `buy:${id}`, label: w.name, price: w.price, weapon: id, ammo: w.ammoPack });
  }
  items.push({ id: 'armor', label: 'Body Armor', price: 300, weapon: null, ammo: 0 });
  items.push({ id: 'health', label: 'First Aid', price: 80, weapon: null, ammo: 0 });
  return items;
}

/** The marker at a gun shop: at its counter where it is a room, else on the pavement before it. */
export function gunCounter(world: StaticWorld, poi: { id: string; x: number; z: number }, label: string): Marker {
  const room = world.places.ofPoi(poi.id);
  return { id: poi.id, kind: 'gunshop', x: room?.pay.x ?? poi.x, z: room?.pay.z ?? poi.z, radius: 1.5, label, color: 0xff8a1f, ref: poi.id, ...(room ? { indoors: true } : {}) };
}

export class Interactions {
  readonly markers: Marker[] = [];
  /** Only the local player can occupy the eyepiece. */
  lookout?: 'kestrel' | 'opal' | false;
  private readonly lodge?: LodgeService;
  private readonly market?: CedarMarket;
  private readonly ferry?: LastSailing;
  get lastSailing(): number | undefined { return this.ferry?.elapsed; }
  get watchingFerry(): boolean { return !!this.ferry?.watching; }
  get serviceWheel(): number | undefined { return this.sim.peds.gasGrits?.serviceWheel; }
  private readonly orbit?: Orbit;
  private readonly readingUntil = new WeakMap<PlayerView, number>();
  private readonly kitchen?: ElmKitchen;
  /** The spray bay each slot's car is in and has been served at. */
  private readonly sprayBusy = new Map<number, string | null>();

  constructor(private readonly sim: Sim) {
    if (sim.world.orbit && sim.shopPeople && !sim.multiplayer) this.orbit = new Orbit(sim, sim.world.orbit);
    for (const poi of sim.world.layout.pois) {
      if (poi.kind === 'gunshop') this.markers.push(gunCounter(sim.world, poi, 'Press E to shop at Bang Bang Guns'));
      if (poi.kind === 'safehouse') this.markers.push({ id: poi.id, kind: 'save', x: poi.x, z: poi.z, radius: 1.5, label: 'Press E to save your game', color: 0x55ccff, ref: poi.id });
    }
    for (const { frame, stands } of sim.world.eastElm.values()) {
      for (const [kind, x] of stands) if (kind === 'kitchen') {
        this.kitchen = new ElmKitchen(sim);
        this.markers.push({ id: 'east_elm', kind, ...toWorld(frame, x, 1.45), radius: 1.25, label: 'Press E for a free hot meal (+40 health)', color: 0x51d6ac, ref: 'east_elm' });
      } else if (kind === 'books' && !sim.multiplayer) {
        this.markers.push({ id: 'east_elm_books', kind, ...toWorld(frame, x, 1.48), radius: 1.3, label: 'Press E for a hidden package clue', color: 0xffcc57, ref: 'east_elm_books' });
      }
    }
    const at = places(sim.world);
    this.markers.push({ id: 'export_board', kind: 'exportBoard', x: at.exportBoard.x, z: at.exportBoard.z, radius: 1.5, label: "Press E to take Lou's export list", color: 0xffa020, ref: 'carExport' });
    // On the sidewalk by the courier office's stop, which a car or bike pulls up at (Activities' job prompt).
    this.markers.push({ id: 'garage', kind: 'garage', x: at.garageMarker.x, z: at.garageMarker.z, radius: 1.5, label: '', color: 0x3fd96b, ref: 'garage', blip: 'garage' });
    this.markers.push({ id: 'pier_arcade', kind: 'business', x: at.arcade.x, z: at.arcade.z, radius: 1.5, label: '', color: 0x3fd96b, ref: 'business', blip: 'business' });
    // The drive-in bay: a beam over it, never a prompt on foot (radius 0).
    const bay = at.customsBay;
    this.markers.push({ id: 'azura_customs', kind: 'customs', ...rectCentre(bay.frame, bay), radius: 0, label: '', color: 0xb36bff, ref: 'customs', blip: 'customs' });
    this.markers.push({ id: 'courier_office', kind: 'courier', x: at.courier.x + 3.6, z: at.courier.z, radius: 1.5, label: 'Azur Express: stop a car or bike here and press T for a courier run', color: 0xffd23d, ref: 'courier' });
    if (sim.world.layout.plan.name === 'lakefront') {
      if (!sim.multiplayer) {
        this.markers.push(WEST_END, CAPSTAN_DESK);
        this.markers.push(MERIDIAN_MARKER);
        this.markers.push({
          id: 'mariner', kind: 'mariner', ref: 'mariner', x: BOX_OFFICE.x, z: BOX_OFFICE.z,
          label: 'Press E for the Mariner double feature • $' + BOX_OFFICE.price,
          radius: 1.52, indoors: true, color: 0xf5ae65,
        });
        if (airportOpen(sim)) WESTWIND.forEach((_, i) => {
          const { x, z } = boardingPoint(i);
          this.markers.push({ id: 'westwind_' + i, kind: 'westwind', x, z, radius: 1.65, label: '', color: AIR_INK, ref: String(i), blip: 'westwind' });
        });
        if (hasSoundline(sim.world.layout)) COASTAL_LEGS.forEach(({ board }, i) => {
          // One chart symbol at the two-gate Les Collines landing.
          this.markers.push({ id: 'coastalFerry_' + i, kind: 'coastalFerry', ...board, radius: 1.65, label: '', color: FERRY_INK, ref: String(i), blip: i === 3 ? undefined : 'coastalFerry' });
        });
        if (hasSoundline(sim.world.layout)) HOP_STOPS.forEach(({ board }, i) => {
          this.markers.push({ id: 'harbourHop_' + i, kind: 'harbourHop', ...board, radius: 1.7, label: '', color: HOP_INK, ref: String(i), blip: 'harbourHop' });
        });
        PLATFORMS.forEach(({ board }, i) => {
          this.markers.push({ id: 'skyTram_' + i, kind: 'skyTram', ...board, radius: 1.63, label: '', color: TRAM_INK, ref: String(i), blip: 'skyTram' });
        });
        this.markers.push({ id: 'kestrel_lodge', kind: 'lodge', ...FIREPLACE, radius: 2, label: '', color: 0xf5ae32, ref: 'cocoa', blip: 'lodge' });
        this.markers.push({ id: 'kestrel_counter', kind: 'lodge', ...toWorld(HALL, -1.56, 0), radius: 1.52, label: '', color: 0xf5ae32, ref: 'counter' });
        this.markers.push({ id: 'kestrel_lookout', kind: 'lookout', x: KESTREL_SCOPE.x, z: KESTREL_SCOPE.z, radius: 1.75, label: 'Press E to use the summit telescope', color: 0x64e4e5, ref: 'kestrel' });
        this.markers.push({ id: 'opal_lookout', kind: 'lookout', x: OPAL_SCOPE.x, z: OPAL_SCOPE.z, radius: 1.65, label: 'Press E to watch the bighorns through the telescope', color: 0xffaf55, ref: 'opal' });
        this.lodge = new LodgeService(sim);
        this.market = new CedarMarket(sim);
        this.ferry = new LastSailing(sim);
      }
      this.markers.push(...southbankMarkers(sim.multiplayer));
      this.markers.push({ id: 'cedar_market', kind: 'courier', ...MARKET, radius: 2, label: 'Market run • Stop a car or bike here and press T', color: 0xffd23d, ref: 'courier', blip: 'activity:courier' });
    }
    // In front of each of Eternal Rest Cemetery's twelve epitaph stones.
    this.markers.push(...epitaphMarkers(sim.world));
    // AzurLink: the foot of each station's stairs (activities/monorail.ts says what it offers).
    sim.world.layout.monorail.stations.forEach((s, i) => this.markers.push(monorailMarker(s.foot, i, '')));
    // Beside each of Les Collines County's cows, to tip her at night: in single player only, as the scarecrows count.
    if (!sim.multiplayer) this.markers.push(...cowMarkers(sim.world));
    // At the shelves, counters and stools of the shops one walks into (shops.ts).
    for (const p of sim.world.places.list) this.markers.push(...placeMarkers(p));
    this.markers.push(...bankMarkers(sim.world));
    this.markers.push(...homeMarkers(sim.world, sim.multiplayer ? MP_NO_SAVE : undefined));
    this.markers.push(...jobMarkers(sim.world, sim.multiplayer ? MP_NO_PLACE_JOB : undefined));
  }

  /** The marker under the player (on foot), if any. `slot` is slot 0 by default. */
  current(slot: PlayerView = this.sim.players[0]!): Marker | null {
    const p = slot.character;
    if (p.state !== 'normal' || slot.down) return null;
    let shelf: Marker | null = null;
    let near = Infinity;
    for (const m of this.markers) {
      const d = Math.hypot(m.x - p.pos.x, m.z - p.pos.z);
      // Keep E available along the boarding spur after walking through the gate.
      if (m.kind === 'westwind' && Math.abs(m.x - p.pos.x) <= GANGWAY.halfWidth && p.pos.z <= m.z && p.pos.z >= WESTWIND[Number(m.ref)]!.z + GANGWAY.end) return m;
      // (Not from the roof over a shop.)
      if (d > m.radius) continue;
      if (m.kind === 'meridian') return atMeridianDoor(p.pos) ? m : null;
      if (m.indoors && p.pos.y > 2) continue;
      // The ledge below the deck is also inside the instrument's horizontal reach.
      if (m.ref === 'opal' && (!inPlanRect(OPAL_LOOKOUT.frame, OPAL_LOOKOUT.rect, p.pos.x, p.pos.z) || Math.abs(p.pos.y - OPAL_LOOKOUT.y) > 0.4)) continue;
      if (!m.indoors && m.kind !== 'goods') return m;
      // What a shop's room has stands close together: the nearest.
      if (d < near) {
        near = d;
        shelf = m;
      }
    }
    return shelf;
  }

  /** The safehouse can restore health and save now; an exited vehicle job can be ended by saving. */
  canSave(slot: PlayerView = this.sim.players[0]!): boolean {
    const sim = this.sim;
    return !sim.multiplayer && !slot.down && slot.wanted.level === 0 && !sim.missions.active && this.jobKind(slot) !== 'rampage';
  }

  /** The kind of the job `slot`'s player runs, if any. */
  private jobKind(slot: PlayerView): string | undefined {
    return this.sim.activities.jobOf(slot.id)?.kind;
  }

  private boxOfficeClosed(slot: PlayerView): string | null {
    if (slot.wanted.level) return 'Lose the police before buying a ticket.';
    if (this.sim.missions.active || this.jobKind(slot)) return 'Finish your job before the show.';
    if (slot.progress.money < BOX_OFFICE.price) return 'Mariner • You need $' + BOX_OFFICE.price + ' for a ticket.';
    return null;
  }

  private streetPrompt(slot: PlayerView): string | null {
    return this.vehiclePrompt(slot) ?? this.retryPrompt(slot) ?? this.sim.peds.gasGrits?.prompt(slot) ?? this.enterPrompt(slot) ?? this.retryNotice(slot);
  }

  /**
   * HUD prompt for the marker under the player, else for retrying a failed mission, else for the vehicle he can take on
   * foot, else for why a retry waits (the police to lose, a rampage to finish).
   */
  prompt(slot: PlayerView = this.sim.players[0]!): string | null {
    const sim = this.sim;
    const v = slot.character.vehicle;
    if (v?.cedarLoop && v.passengers[0] === slot.character && !slot.down) return sim.buses.cedar.status(sim, v);
    if (slot.character.vehicle && !sim.missions.lineSkippable) {
      const fuel = servicePrompt(sim.world, slot);
      if (fuel) {
        const repair = sim.peds.gasGrits?.prompt(slot);
        return repair ? fuel + ' • ' + repair : fuel;
      }
    }
    const own = slot.id === 0 ? sim.missions.active?.offered(slot.character.pos.x, slot.character.pos.z) : null;
    if (own) return own.label;
    const m = this.current(slot);
    if (!m) return mailOffer(sim, slot)?.label ?? stillhouseOffer(sim, slot)?.label ?? rescueOffer(sim, slot)?.label ?? this.ferry?.offer(slot)?.label ?? sim.buses.cedar.offer(sim, slot)?.label ?? this.streetPrompt(slot)
      ?? this.orbit?.offer(slot)?.label ?? this.market?.offer(slot)?.label ?? sim.buses.cedar.waitHint(slot);
    if (m.kind === 'mission') {
      if (sim.missions.active) return null;
      return this.startBlock(slot, false) ?? m.label;
    }
    if (m.kind === 'garage' || m.kind === 'business') return this.propertyPrompt(m.kind);
    if (m.kind === 'coastalFerry' || m.kind === 'harbourHop') return ferryPrompt(sim, slot, Number(m.ref), m.kind === 'harbourHop');
    if (m.kind === 'skyTram') return tramPrompt(sim, slot, Number(m.ref));
    if (m.kind === 'meridian') return meridianPrompt(sim, slot);
    if (m.kind === 'mariner') return this.boxOfficeClosed(slot) ?? m.label;
    if (m.kind === 'lookout') {
      if (this.lookout) return 'Press E to leave the telescope';
      if (m.ref === 'opal' && mailState(sim)?.stage === 'scope') return 'Press E to compare the windmills with your postcard';
      return m.ref === 'kestrel' && auroraVisible(sim.clock, sim.weather.state.cloud) ? 'Press E to see the northern lights through the summit telescope' : m.label;
    }
    if (m.kind === 'lodge') return this.lodge?.prompt(m.ref === 'counter') ?? null;
    if (m.kind === 'westwind') return flightPrompt(sim, slot, Number(m.ref));
    if (m.kind === 'monorail') return monorailPrompt(sim, slot, Number(m.ref));
    if (m.kind === 'books') {
      if (slot.progress.packages.length >= BOOK_CLUES.length) return '7th Hand Books • All packages found.';
      const until = this.readingUntil.get(slot);
      if (!until) return m.label;
      if (sim.time < until) return null;
      return slot.progress.packages.length + 1 === BOOK_CLUES.length ? 'Press E to read the last clue again' : 'Press E for another package clue';
    }
    if (m.kind === 'kitchen') return this.kitchen!.prompt(slot, m.label);
    if (m.kind === 'goods') return goodsPrompt(sim, m);
    if (m.kind === 'bank') return bankPrompt(sim, m);
    if (m.kind === 'home' && m.ref !== 'bed') return homePrompt(sim, m);
    if (m.kind === 'placeJob' && !sim.multiplayer) return slot.id === 0 && placeJobOpen(sim, sim.world.places.list[Number(m.ref)]!) ? m.label : null;
    if (m.kind === 'gunshop' && !serving(sim, m.ref)) return null;
    if (m.kind === 'cow') return cowPrompt(sim, Number(m.ref));
    if (m.kind === 'exportBoard') return sim.activities.job?.kind === 'carExport' ? "Press E to read Lou's export list" : m.label;
    if (m.kind === 'save' || m.kind === 'home') {
      // As interact() would answer, before E is pressed.
      if (sim.multiplayer) return MP_NO_SAVE;
      if (slot.wanted.level > 0) return 'Lose the cops before saving.';
      if (sim.missions.active) return "You can't save during a mission.";
      if (this.jobKind(slot) === 'rampage') return "You can't save during a rampage.";
      if (m.kind === 'home') return homePrompt(sim, m);
    }
    return m.label;
  }

  /**
   * Why a mission cannot be started (or `retry`, retried) right now, as the prompt says it; null if it can. On a
   * rampage: starting a mission would call it off.
   */
  private startBlock(slot: PlayerView, retry: boolean): string | null {
    const sim = this.sim;
    if (slot.wanted.level > 0) return retry ? 'Lose the cops before retrying.' : 'Lose the cops before starting a mission.';
    if (sim.activities.jobOf(slot.id)?.kind === 'rampage') return 'Finish the rampage first.';
    return null;
  }

  /**
   * In a vehicle over a contact's marker, which only works on foot: E is the horn there (see Input), so the
   * prompt says to get out. The car's body may cover the marker without its centre being on it.
   */
  private vehiclePrompt(slot: PlayerView): string | null {
    const sim = this.sim;
    const p = slot.character;
    const v = p.vehicle;
    if (!v || p.state !== 'inVehicle' || slot.down || sim.missions.active) return null;
    for (const m of this.markers) {
      if (m.kind !== 'mission' || Math.hypot(m.x - v.pos.x, m.z - v.pos.z) > m.radius + v.halfW + 0.5) continue;
      const def = sim.missions.defs.find((d) => d.id === m.ref);
      return this.startBlock(slot, false) ?? `Get out of the vehicle to start "${def?.title ?? ''}"`;
    }
    return null;
  }

  /**
   * On foot or swimming beside the vehicle F would enter (the cab the player called, which the cab system takes the key
   * for and seats him in as its passenger, else the controller's own choice, so the prompt cannot name a vehicle F then
   * passes over): what F does there (enterPromptFor). Markers and the retry offer come first, a notice of why the retry
   * waits after.
   */
  private enterPrompt(slot: PlayerView): string | null {
    const p = slot.character;
    // The controller ignores every key while control is locked (a ride on AzurLink, a countdown).
    if (!canTakeVehicle(slot)) return null;
    const cab = cabTakesEnter(this.sim, slot);
    if (cab) return `Press F to get in the ${cab.spec.name}`;
    const v = this.sim.resolveSlot(slot.id)!.ctl.findEnterable(p, p.state === 'swimming');
    return v ? enterPromptFor(v) : null;
  }

  /** Offers the retry of a mission that just failed, while its few seconds last (markers under the player come first). */
  private retryPrompt(slot: PlayerView): string | null {
    const def = this.sim.missions.retryOffer();
    if (!def || this.startBlock(slot, true)) return null;
    const p = slot.character;
    // In a vehicle the key is the horn (see Input), so the retry is taken on foot.
    if (p.state === 'inVehicle') return `Get out of the vehicle to retry "${def.title}"`;
    if (!p.onFoot) return null;
    return `Press E to retry "${def.title}"`;
  }

  /**
   * Why a failed mission cannot be retried yet, for as long as the chase or rampage lasts: it names no key, so the
   * vehicle prompt goes ahead of it.
   */
  private retryNotice(slot: PlayerView): string | null {
    const sim = this.sim;
    // Failed with the police on him: the offer opens once they are lost.
    if (!sim.missions.retryOffer()) return sim.missions.retryAfterCops() ? 'Lose the cops before retrying.' : null;
    return this.startBlock(slot, true);
  }

  /**
   * The player in `slot` (slot 0 by default) presses E. Story missions belong to slot 0 only, so a marker that starts
   * one does nothing for another slot.
   */
  interact(slot: PlayerView = this.sim.players[0]!): void {
    const sim = this.sim;
    if (slot.character.vehicle && (sim.missions.lineSkippable || serviceVehicle(sim, slot))) return;
    const own = slot.id === 0 ? sim.missions.active?.offered(slot.character.pos.x, slot.character.pos.z) : null;
    if (own) return own.accept();
    const m = this.current(slot);
    if (!m) {
      if (slot.id !== 0) return;
      // A car beside Jo's photo, the cutoff or the old ferry bell takes F.
      const local = mailOffer(sim, slot) ?? stillhouseOffer(sim, slot) ?? rescueOffer(sim, slot) ?? this.ferry?.offer(slot) ?? sim.buses.cedar.offer(sim, slot);
      if (local) {
        local.accept?.();
        return;
      }
      const offer = this.orbit?.offer(slot) ?? this.market?.offer(slot);
      if (offer && !this.streetPrompt(slot)) {
        offer.accept?.();
        return;
      }
      // E commits the player's exit. A taxi/vigilante job may still be waiting for FIXMYRIDE's
      // opening F to be undone, but it must not silently block the retry advertised on screen.
      if (sim.missions.retryOffer() && !this.startBlock(slot, true) && slot.character.onFoot) this.finishExitedJob();
      sim.missions.retryNow();
      return;
    }
    switch (m.kind) {
      case 'books': {
        if (sim.time < (this.readingUntil.get(slot) ?? 0)) return;
        const text = readBookClue(slot.progress);
        if (!text) return;
        const duration = 7;
        this.readingUntil.set(slot, sim.time + duration);
        sim.events.emit('message', { text, duration, ...slot.tag });
        break;
      }
      case 'kitchen':
        this.kitchen!.visit(slot);
        break;
      case 'gunshop':
        if (!serving(sim, m.ref)) return;
        sim.events.emit('shopOpen', { poi: m.ref, ...slot.tag });
        break;
      case 'home':
      case 'save':
        if (m.kind === 'home' && m.ref !== 'bed' && !sim.multiplayer) {
          useHome(sim, slot, m.ref as HomeSpot);
          return;
        }
        if (sim.multiplayer) {
          sim.events.emit('message', { text: m.kind === 'home' ? m.label : MP_NO_SAVE, duration: 3, ...slot.tag });
          return;
        }
        if (slot.wanted.level > 0) {
          sim.events.emit('message', { text: "You can't save while the cops are after you.", duration: 3, ...slot.tag });
          return;
        }
        if (sim.missions.active) {
          sim.events.emit('message', { text: "You can't save during a mission.", duration: 3, ...slot.tag });
          return;
        }
        // A rampage continues on foot: the heal is no free top-up mid-fight.
        if (this.jobKind(slot) === 'rampage') {
          sim.events.emit('message', { text: "You can't save during a rampage.", duration: 3, ...slot.tag });
          return;
        }
        if (slot.id === 0) this.finishExitedJob();
        if (m.kind === 'home') {
          useHome(sim, slot, 'bed');
          return;
        }
        slot.character.health = slot.character.maxHealth;
        sim.events.emit('saveRequested', { poi: m.ref, ...slot.tag });
        break;
      case 'mission':
        if (slot.id !== 0 || sim.missions.active || this.startBlock(slot, false)) return;
        sim.missions.start(m.ref);
        break;
      case 'exportBoard':
        if (sim.multiplayer) {
          sim.events.emit('message', { text: MP_NO_EXPORT, duration: 3, ...slot.tag });
          return;
        }
        // The list belongs to slot 0's job, as the other jobs do.
        if (slot.id !== 0) return;
        if (sim.activities.job?.kind !== 'carExport') {
          if (sim.missions.active) sim.events.emit('message', { text: 'Finish the mission first.', duration: 3 });
          else if (sim.activities.busy) sim.events.emit('message', { text: 'Finish what you are doing first.', duration: 3 });
          else sim.activities.startExport();
        }
        sim.events.emit('screenOpen', { screen: 'exportBoard', ...slot.tag });
        break;
      case 'courier':
      case 'customs':
      case 'streetRun':
      case 'regatta':
      case 'hillClimb':
        break;
      case 'epitaph':
        readEpitaph(sim, slot, Number(m.ref));
        break;
      case 'coastalFerry':
      case 'harbourHop':
        sim.activities.boardFerry(m.kind === 'harbourHop' ? 'hop:' + m.ref : m.ref);
        break;
      case 'skyTram':
        sim.activities.boardTram(m.ref);
        break;
      case 'meridian':
        sim.activities.boardMeridian();
        break;
      case 'mariner':
        if (this.boxOfficeClosed(slot)) break;
        slot.progress.spend(BOX_OFFICE.price);
        sim.events.emit('money', { amount: -BOX_OFFICE.price, ...slot.tag });
        sim.events.emit('screenOpen', { screen: 'mariner', ...slot.tag });
        break;
      case 'lookout':
        this.lookout = this.lookout ? false : m.ref === 'opal' ? 'opal' : 'kestrel';
        if (this.lookout === 'opal' && mailState(sim)?.stage === 'scope') trackMail(sim, true);
        break;
      case 'lodge':
        this.lodge?.visit(m.ref === 'counter');
        break;
      case 'westwind':
        sim.activities.boardFlight(m.ref);
        break;
      case 'monorail':
        rideMonorail(sim, slot, Number(m.ref));
        break;
      case 'cow':
        tipCow(sim, slot, Number(m.ref));
        break;
      case 'goods':
        buyGoods(sim, slot, m);
        break;
      case 'bank':
        useBank(sim, slot, m);
        break;
      case 'placeJob':
        if (sim.multiplayer) sim.events.emit('message', { text: MP_NO_PLACE_JOB, duration: 3, ...slot.tag });
        else if (slot.id === 0 && placeJobOpen(sim, sim.world.places.list[Number(m.ref)]!)) sim.activities.startAt(sim.world.places.list[Number(m.ref)]!);
        break;
      case 'payphone':
        answerPayphone(sim, slot);
        break;
      case 'garage':
      case 'business': {
        if (sim.multiplayer) {
          sim.events.emit('message', { text: MP_NO_PROPERTY, duration: 3, ...slot.tag });
          return;
        }
        if (slot.id !== 0) return;
        const err = propertyState(sim.progress)[m.kind === 'garage' ? 'garage' : 'business'] ? null : buyProperty(sim, m.kind);
        if (err) sim.events.emit('message', { text: err, duration: 3 });
        break;
      }
    }
  }

  /** What a property's marker says: its price while for sale, what it does once owned. */
  private propertyPrompt(kind: 'garage' | 'business'): string {
    const sim = this.sim;
    const s = propertyState(sim.progress);
    if (kind === 'garage') {
      return s.garage
        ? `Your garage: ${storedCars(sim).length}/${GARAGE_SLOTS} cars stored. Park a car in a bay and get out to store it.`
        : `Press E to buy the garage for ${formatMoney(GARAGE_PRICE)} (stores ${GARAGE_SLOTS} cars)`;
    }
    return s.business
      ? `${BUSINESS_NAME}: yours. ${formatMoney(BUSINESS_DAILY)} a day, collected at the safehouse (${formatMoney(s.uncollected)} waiting).`
      : `Press E to buy the ${BUSINESS_NAME} for ${formatMoney(BUSINESS_PRICE)} (${formatMoney(BUSINESS_DAILY)} a day)`;
  }

  /** An on-foot interaction confirms the exit instead of keeping its vehicle job alive for a possible cheat. */
  private finishExitedJob(): void {
    const sim = this.sim;
    const job = sim.activities.job;
    if (sim.player.onFoot && job && job.kind !== 'rampage' && !getActivity(job.kind)?.onFoot) {
      sim.activities.exitUndoable = false;
      sim.activities.toggleJob();
    }
  }

  /** Gun shop purchase. Returns an error message or null on success. */
  buy(itemId: string, slot: PlayerView = this.sim.players[0]!): string | null {
    const sim = this.sim;
    const item = shopItems().find((i) => i.id === itemId);
    if (!item) return 'Unknown item.';
    const p = slot.character;
    // A gun held only on a contact's loan is not his: it sells whole, and is his from then on.
    const lent = !!item.weapon && slot.id === 0 && !!sim.missions.active?.lentGun(item.weapon);
    let price = item.price;
    if (item.weapon && p.inventory.has(item.weapon) && !lent) price = WEAPONS[item.weapon].ammoPrice;
    if (item.id === 'armor' && p.armor >= 100) return 'You are already wearing armor.';
    if (item.id === 'health' && p.health >= p.maxHealth) return 'You are already healthy.';
    // A bat or a knife is bought once: there is no ammo to top up.
    if (item.weapon && p.inventory.has(item.weapon) && weaponKindOf(item.weapon) === 'melee') return `You already have the ${WEAPONS[item.weapon].name}.`;
    if (item.weapon && !roomFor(p.inventory, item.weapon, item.ammo)) return "You can't carry any more.";
    if (!slot.progress.spend(price)) return "You can't afford that.";
    if (item.weapon) {
      const had = p.inventory.has(item.weapon);
      p.inventory.give(item.weapon, item.ammo);
      if (!had) p.inventory.current = item.weapon;
      if (lent) sim.missions.active!.bought(item.weapon);
    } else if (item.id === 'armor') {
      p.armor = 100;
    } else if (item.id === 'health') {
      p.health = p.maxHealth;
    }
    sim.events.emit('money', { amount: -price, ...slot.tag });
    return null;
  }

  /** Price the shop shows for an item right now (ammo refill if already owned). */
  priceOf(item: ShopItem, slot: PlayerView = this.sim.players[0]!): number {
    if (item.weapon && slot.character.inventory.has(item.weapon) && !(slot.id === 0 && this.sim.missions.active?.lentGun(item.weapon))) return WEAPONS[item.weapon].ammoPrice;
    return item.price;
  }

  update(dt: number): void {
    if (this.lookout && this.current()?.ref !== this.lookout) this.lookout = false;
    this.orbit?.update(dt);
    this.kitchen?.update();
    this.market?.update();
    this.ferry?.update();
    this.sim.peds.gasGrits?.update();
    for (const slot of this.sim.players) this.updateSpray(slot);
    const s = propertyState(this.sim.progress);
    for (const m of this.markers) {
      // The properties' icons turn from for sale to owned.
      if (m.kind === 'garage') m.blip = s.garage ? 'garageOwned' : 'garage';
      if (m.kind === 'business') m.blip = s.business ? 'businessOwned' : 'business';
    }
  }

  private updateSpray(slot: PlayerSlot): void {
    const sim = this.sim;
    const v = slot.character.vehicle;
    if (!v || slot.down) {
      this.sprayBusy.set(slot.id, null);
      return;
    }
    let inside: Poi | null = null;
    for (const poi of sim.world.layout.pois) {
      if (poi.kind === 'spray' && poi.bay && inPlanRect(poi.frame, poi.bay, v.pos.x, v.pos.z)) inside = poi;
    }
    if (!inside) {
      this.sprayBusy.set(slot.id, null);
      return;
    }
    if (this.sprayBusy.get(slot.id) === inside.id || v.speed > 4) return;
    this.sprayBusy.set(slot.id, inside.id);
    const wantedSys = slot.wanted;
    // A mission has pinned a minimum wanted level (The Big Score): a respray would wipe it.
    if (wantedSys.floor > 0) {
      sim.events.emit('message', { text: "Spray Shack: not with the whole city watching. Nobody's touching this car.", duration: 3.5, ...slot.tag });
      return;
    }
    const level = wantedSys.level;
    const wanted = level > 0;
    const damaged = v.health < v.spec.health * 0.98 || v.burning || v.flat.includes(true);
    if (!wanted && !damaged) {
      sim.events.emit('message', { text: "Spray Shack: your ride's already clean. Come back with some heat.", duration: 3.5, ...slot.tag });
      return;
    }
    if (!v.drivable) return;
    // New plates are no use to a car the police watched drive in: lose them first (stars flashing).
    // The roof hides the bay from above, so a helicopter that has him counts within its sight range.
    const { x: bx, z: bz } = rectCentre(inside.frame, inside.bay!);
    const heli = sim.helis.some((h) => !h.removed && !h.destroyed && Math.hypot(h.pos.x - bx, h.pos.z - bz) <= HELI_SIGHT);
    if (wanted && !wantedSys.searching && (heli || wantedSys.copWitness(bx, bz, 40))) {
      sim.events.emit('message', { text: 'Spray Shack: They saw you drive in!', duration: 3.5, ...slot.tag });
      return;
    }
    // A repair costs the base price; a respray costs it once per star.
    const price = SPRAY_COST * Math.max(1, level);
    if (!slot.progress.spend(price)) {
      sim.events.emit('message', { text: `No money, no spray! ($${price})`, duration: 3, ...slot.tag });
      return;
    }
    slot.controlLock = 2.2;
    sim.events.emit('fade', { duration: 2.2, ...slot.tag });
    v.repair();
    const colors = v.spec.colors.filter((c) => c !== v.color);
    if (colors.length > 0) v.color = sim.rng.pick(colors);
    wantedSys.clear();
    sim.events.emit('sprayed', { cost: price, ...slot.tag });
    sim.events.emit('money', { amount: -price, ...slot.tag });
    sim.events.emit('message', { text: `${wanted ? 'New paint, new plates. The cops have lost you.' : 'Good as new.'} ($${price})`, duration: 3.5, ...slot.tag });
  }
}

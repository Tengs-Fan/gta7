// The radar's picture of the map (cityMap.ts draws it) and the icons on it, shared by the radar and the full-screen map.

import { formatMoney, pointSegDist, type V2, type V3 } from '../core/math';
import { activityKinds, getActivity, type Objective } from '../sim/activities';
import { BEACONS } from '../sim/activities/beaconRun';
import { REGATTA_GATE_R, REGATTA_GATES, REGATTA_START } from '../sim/activities/regatta';
import { tramTo } from '../sim/activities/skyTram';
import { onDowntown } from '../world/country/downtown';
import { blockedWalk, walkAround } from '../sim/shortWalk';
import { BOARD_REACH } from '../sim/entry';
import type { Pickup } from '../sim/entities';
import { letterDirections } from '../sim/letters/directions';
import { mailPin, MAIL_COLOR, MAIL_TITLE } from '../sim/letters/trail';
import { trackedMail } from '../sim/letters/state';
import { salvageTargets } from '../sim/letters/salvage';
import { GANGS } from '../sim/gangs';
import { MP_NO_PROPERTY, type Marker } from '../sim/interactions';
import { CONTACTS, contactById, findContact, giverPlace } from '../sim/missions/contacts';
import { energyStationAt, energyStations, ISLAND_X, nearestEnergy, type EnergyStation } from '../world/energy';
import { gritsClosed, LOW_ENERGY, usesEnergy } from '../sim/energy';
import { playerOf, type PlayerView, type ViewState } from '../sim/viewState';
import { playerColor } from '../sim/appearance';
import { packageIndex } from '../sim/pickups';
import { isOwnCar } from '../sim/ownCar';
import { BUSINESS_DAILY, BUSINESS_NAME, BUSINESS_PRICE, GARAGE_PRICE, GARAGE_SLOTS } from '../sim/properties';
import { HELI_SIGHT } from '../sim/wanted';
import { CALLER_COLOR, callers } from '../sim/witnesses';
import { AIR_FARE } from '../sim/activities/westwind';
import { FERRY_FARE } from '../sim/activities/coastalFerry';
import { COASTAL_LEGS, COASTAL_STOPS } from '../world/coastalFerry';
import { HOP_LEGS, HOP_STOPS } from '../world/harbourHop';
import { WESTWIND } from '../world/westwind';
import { WATER_Y } from '../world/constants';
import { cavernCeiling } from '../world/country/cavern';
import { CEDAR_LANDING } from '../world/country/harbour';
import { mailDirections, mailDrop } from '../world/country/mailRound';
import { MARKET, MARKET_WALKS, SUNWARD } from '../world/country/westPlaza';
import { BLUE_HOUR, HARBOUR_POLICE, SOUTH_CLINIC, SUNWARD_REACH } from '../world/country/westServices';
import { onPilotRock, PILOT_DINGHY, PILOT_LANDING } from '../world/country/pilotRock';
import { isKestrel } from '../world/country/kestrel';
import { rectContains, standingPlan } from '../world/layout';
import { laneAlong, laneX, laneZ, type Lane, type RoadNetwork } from '../world/roads';
import type { StaticWorld } from '../world/staticWorld';
import { BLIP_ICONS } from './blipIcons';
import { paintMap, paintTurf, RADAR, turfBlocks } from './cityMap';
import { highlineStation, kestrelDirections } from './kestrelDirections';
import { pilotDirections, pilotTrail } from './pilotDirections';
import { ferryHead, pierDirections, pierHead } from './pierDirections';
import { isTrailRace, TRAIL_RACES, trailGateRadius } from './trailRaces';

export const MAP_SCALE = 1; // pixels per metre in the pre-rendered image
const PACKAGE_COLOR = '#f5cd80';
const RAMPAGE_COLOR = '#e8402c';
export const RADAR_SEA = RADAR.sea;

/** One cached night chart of the whole world with gang turf on a separate layer. */
export class MapImage {
  readonly canvas: HTMLCanvasElement;
  /** The gang turf's tint over its blocks (only the city has any), drawn over `canvas` at (turfX, turfZ) px. */
  readonly turf: HTMLCanvasElement;
  readonly turfX: number;
  readonly turfZ: number;
  readonly minX: number;
  readonly minZ: number;

  constructor(world: StaticWorld) {
    const b = world.layout.bounds;
    this.minX = b.worldMinX;
    this.minZ = b.worldMinZ;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.ceil((b.worldMaxX - b.worldMinX) * MAP_SCALE);
    this.canvas.height = Math.ceil((b.worldMaxZ - b.worldMinZ) * MAP_SCALE);
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(MAP_SCALE, 0, 0, MAP_SCALE, -this.minX * MAP_SCALE, -this.minZ * MAP_SCALE);
    paintMap(ctx, world, MAP_SCALE, 'radar');
    // The turf's picture is no larger than its blocks and their edges.
    const xs: number[] = [];
    const zs: number[] = [];
    for (const { block } of turfBlocks(world.layout)) block.outline.forEach((v, k) => (k % 2 ? zs : xs).push(v));
    this.turfX = Math.floor((Math.min(...xs) - 4 - this.minX) * MAP_SCALE);
    this.turfZ = Math.floor((Math.min(...zs) - 4 - this.minZ) * MAP_SCALE);
    this.turf = document.createElement('canvas');
    this.turf.width = Math.ceil((Math.max(...xs) + 4 - this.minX) * MAP_SCALE) - this.turfX;
    this.turf.height = Math.ceil((Math.max(...zs) + 4 - this.minZ) * MAP_SCALE) - this.turfZ;
    const t = this.turf.getContext('2d')!;
    t.setTransform(MAP_SCALE, 0, 0, MAP_SCALE, -this.minX * MAP_SCALE - this.turfX, -this.minZ * MAP_SCALE - this.turfZ);
    paintTurf(t, world.layout, MAP_SCALE);
  }
}

/**
 * 'pip': a small dot (officers on foot); 'ring': a hollow circle (a collectible already found); 'player': another player;
 * 'arrow': you; 'zone' and 'area': gang turf and the police search area, drawn as areas on the map and so only in the legend.
 */
export type BlipShape = 'circle' | 'square' | 'dot' | 'pip' | 'ring' | 'player' | 'arrow' | 'zone' | 'area';

export interface Blip {
  x: number;
  z: number;
  /** Its kind (blipKind), which the legend and a hover name. */
  kind: string;
  color: string;
  label: string;
  /** Keep on the radar rim when out of range. */
  sticky: boolean;
  shape: BlipShape;
  /** The map legend category that can hide it (see MAP_CATEGORIES); absent: always shown. */
  category?: string;
  /** What a hover on the full map says after its kind's name: the place's own name, a price, the job on offer. */
  detail?: string;
  /** An arrow's heading on the screen, clockwise from up (radians). */
  angle?: number;
}

/**
 * A kind of icon on the map and the radar: how it is drawn and what its legend row and a hover call it. Every blip has
 * one, so nothing appears on the map that the legend cannot name, and no two kinds look alike (unit-tested).
 */
export interface BlipKind {
  /** Only present on this world plan, like the activity sites. */
  plan?: string;
  name: string;
  color: string;
  /** A letter, or one of BLIP_ICONS' names, drawn on it; '' for none. */
  label: string;
  shape: BlipShape;
  /** The legend category that can hide it (MAP_CATEGORIES); absent: a live marker, always shown. */
  category?: string;
}

/** Property icons: grey while for sale, green once owned. */
const FOR_SALE = '#9aa3ad';
const OWNED = '#3fd96b';

/**
 * The kinds with an icon of their own: the layout's POIs by their kind (the bank, the Marina and the contacts' places
 * have none), interaction markers' icons (Marker.blip), the collectibles and the live markers. Contacts, activity sites
 * and gang turf are kinds through their own tables (blipKind). Systems that add more register theirs (registerBlipKind).
 */
const KINDS: Record<string, BlipKind> = {
  safehouse: { name: 'Safehouse (save)', color: '#4aa8ff', label: 'house', shape: 'circle', category: 'places' },
  hospital: { name: 'Hospital', color: '#ff4a4a', label: '+', shape: 'circle', category: 'places' },
  police: { name: 'Police station', color: '#3a6bff', label: 'P', shape: 'circle', category: 'places' },
  meridian: { name: 'Meridian Lookout', label: 'lookoutTower', color: '#f6b45c', shape: 'circle', category: 'places', plan: 'lakefront' },
  skyTram: { name: 'Kestrel Sky Tram', label: 'cable', color: '#e35621', shape: 'circle', category: 'places', plan: 'lakefront' },
  lodge: { name: 'Kestrel Lodge', label: 'cup', color: '#f5ae32', shape: 'circle', category: 'places', plan: 'lakefront' },
  harbourHop: { name: 'Harbour Hop', label: 'ferry', color: '#f18c47', shape: 'circle', category: 'places', plan: 'lakefront' },
  coastalFerry: { name: 'Soundline Ferry', label: 'ferry', color: '#41c5d2', shape: 'circle', category: 'places', plan: 'lakefront' },
  westwind: { name: 'Westwind Air', label: 'plane', color: '#ed6b40', shape: 'circle', category: 'places', plan: 'lakefront' },
  pilotLaunch: { name: 'Pilot Rock dinghy', label: 'anchor', color: '#138bb4', shape: 'circle', category: 'places', plan: 'lakefront' },
  cedarLaunch: { name: 'Speedboat', label: 'anchor', color: '#138bb4', shape: 'circle', category: 'places', plan: 'lakefront' },
  monorail: { name: 'AzurLink station', color: '#0aa5ad', label: 'M', shape: 'circle', category: 'places' },
  energy: { name: 'Fuel & charging', color: '#13b8a5', label: 'pump', shape: 'circle', category: 'shops' },
  gunshop: { name: 'Gun shop', color: '#ff8a1f', label: 'G', shape: 'circle', category: 'shops' },
  deli: { name: 'Corner shop', color: '#f2c94c', label: 'cup', shape: 'circle', category: 'shops' },
  liquor: { name: 'Liquor store', color: '#d86a7a', label: 'bottle', shape: 'circle', category: 'shops' },
  diner: { name: 'Diner', color: '#ff9d6b', label: 'fork', shape: 'circle', category: 'shops' },
  bar: { name: 'Bar', color: '#e8a13c', label: 'pint', shape: 'circle', category: 'shops' },
  clothes: { name: 'Clothes shop', color: '#7fd0ff', label: 'shirt', shape: 'circle', category: 'shops' },
  spray: { name: 'Spray Shack', color: '#3fd96b', label: 'S', shape: 'circle', category: 'shops' },
  customs: { name: 'Azur Customs', color: '#b36bff', label: 'wrench', shape: 'circle', category: 'shops' },
  garage: { name: 'Safehouse garage (for sale)', color: FOR_SALE, label: 'garage', shape: 'circle', category: 'properties' },
  garageOwned: { name: 'Safehouse garage (owned)', color: OWNED, label: 'garage', shape: 'circle', category: 'properties' },
  letters: { name: MAIL_TITLE, color: MAIL_COLOR, label: 'letter', shape: 'circle', category: 'missions', plan: 'lakefront' },
  truck: { name: 'Your truck', color: '#8fc7c0', label: 'truck', shape: 'circle', category: 'properties' },
  business: { name: `${BUSINESS_NAME} (for sale)`, color: FOR_SALE, label: '$', shape: 'circle', category: 'properties' },
  businessOwned: { name: `${BUSINESS_NAME} (owned)`, color: OWNED, label: '$', shape: 'circle', category: 'properties' },
  package: { name: 'Hidden package clues', color: PACKAGE_COLOR, label: 'parcel', shape: 'square', category: 'collectibles' },
  packageFound: { name: 'Hidden package (found)', color: PACKAGE_COLOR, label: '', shape: 'ring', category: 'collectibles' },
  rampage: { name: 'Rampage', color: RAMPAGE_COLOR, label: 'R', shape: 'circle', category: 'collectibles' },
  rampageDone: { name: 'Rampage (done)', color: RAMPAGE_COLOR, label: '', shape: 'ring', category: 'collectibles' },
  you: { name: 'You', color: '#ffffff', label: '', shape: 'arrow' },
  waypoint: { name: 'Waypoint', color: '#c04fff', label: 'W', shape: 'circle' },
  // Objectives come in their own colours; the legend shows the commonest.
  objective: { name: 'Objective', color: '#ffd23d', label: '', shape: 'circle' },
  target: { name: 'Objective (person or vehicle)', color: '#ffd23d', label: '', shape: 'square' },
  fare: { name: 'Hailing your taxi', color: '#3dd9ff', label: '', shape: 'pip' },
  witness: { name: 'Witness calling the police', color: `#${CALLER_COLOR.toString(16)}`, label: '!', shape: 'circle' },
  player: { name: 'Another player', color: '#ffffff', label: '', shape: 'player' },
  // The police flash red and blue.
  policeUnit: { name: 'Police unit', color: '#ff3030', label: '', shape: 'dot' },
  officer: { name: 'Police officer on foot', color: '#ff3030', label: '', shape: 'pip' },
  heli: { name: 'Police helicopter', color: '#3060ff', label: '', shape: 'square' },
  searchArea: { name: 'Police search area', color: '#ff3030', label: '', shape: 'area' },
};

export function registerBlipKind(id: string, kind: BlipKind): void {
  KINDS[id] = kind;
}

// Not the objective yellow: the legend's fixed rows already use that for mission and job markers.
const ACTIVITY_COLOR = '#00e5ff';

/** Kind `id`'s look and name: KINDS', a contact's ('contact:lou'), an activity site's ('activity:regatta') or a gang's turf ('turf:halcones'). */
export function blipKind(id: string): BlipKind {
  const [table, key = ''] = id.split(':');
  const c = table === 'contact' ? findContact(key) : undefined;
  const site = table === 'activity' ? getActivity(key)?.site : undefined;
  const gang = table === 'turf' ? GANGS[key as keyof typeof GANGS] : undefined;
  const k = c
    ? { name: `${c.name} (missions)`, color: c.color, label: c.mapLabel, shape: 'circle' as const, category: 'missions' }
    : site
      ? { name: site.name, color: ACTIVITY_COLOR, label: site.label, shape: 'circle' as const, category: 'activities' }
      : gang
        ? { name: `${gang.name} turf`, color: gang.mapColor, label: '', shape: 'zone' as const, category: 'turf' }
        : KINDS[id];
  if (!k) throw new Error(`Unknown blip kind "${id}"`);
  return k;
}

/** The current plan's kinds in legend order. A legend already holding blips uses their own plan. */
export function blipKindIds(plan: string | null = standingPlan().name): string[] {
  return [
    ...CONTACTS.map((c) => `contact:${c.id}`),
    ...Object.keys(KINDS).filter((k) => !plan || !KINDS[k]!.plan || KINDS[k]!.plan === plan),
    ...Object.keys(GANGS).map((g) => `turf:${g}`),
    ...activityKinds().filter((k) => {
      const site = getActivity(k)?.site;
      return site && (!plan || !site.plan || site.plan === plan);
    }).map((k) => `activity:${k}`),
  ];
}

/** A blip of kind `kind` at (x, z), as the kind draws it unless `over` says otherwise (the police's flash, a player's colour). */
export function blipOf(kind: string, x: number, z: number, over: Partial<Blip> = {}): Blip {
  const k = blipKind(kind);
  return { x, z, kind, color: k.color, label: k.label, shape: k.shape, category: k.category, sticky: false, ...over };
}

/** A map legend category the player can switch off and on: its header and its icons' rows. */
export interface MapCategory {
  id: string;
  label: string;
  /** More blips of its own (collectibles, activity sites); POIs and markers come in by their kinds. */
  blips?(sim: ViewState, localPlayerId: number): Blip[];
  /** Legend rows without point markers, such as turf or package search areas. */
  areas?(): string[];
}

/** The legend's categories in order. Systems add theirs (turf) with registerMapCategory. */
export const MAP_CATEGORIES: MapCategory[] = [];

export function registerMapCategory(c: MapCategory): void {
  if (MAP_CATEGORIES.some((x) => x.id === c.id)) throw new Error(`Map category "${c.id}" is already registered`);
  MAP_CATEGORIES.push(c);
}

export function unregisterMapCategory(id: string): boolean {
  const i = MAP_CATEGORIES.findIndex((c) => c.id === id);
  if (i < 0) return false;
  MAP_CATEGORIES.splice(i, 1);
  return true;
}

// Shared pickups have one state in the room. An inactive package has been found by somebody there.
function claimed(me: PlayerView, p: Pickup): boolean {
  return me.slot !== undefined ? !p.active : me.progress.packages.includes(packageIndex(p.tag));
}

registerMapCategory({ id: 'missions', label: 'Missions' });
registerMapCategory({ id: 'shops', label: 'Shops' });
registerMapCategory({ id: 'places', label: 'Places' });
registerMapCategory({ id: 'properties', label: 'Properties' });
registerMapCategory({ id: 'turf', label: 'Gang turf', areas: () => Object.keys(GANGS).map((g) => `turf:${g}`) });
registerMapCategory({
  id: 'collectibles',
  label: 'Collectibles',
  areas: () => ['package'],
  blips: (sim, localPlayerId) => {
    const me = playerOf(sim, localPlayerId);
    const out: Blip[] = [];
    for (const p of sim.pickups) {
      if (p.removed) continue;
      if (p.kind === 'package' && claimed(me, p)) out.push(blipOf('packageFound', p.pos.x, p.pos.z));
      else if (p.kind === 'rampage') out.push(blipOf(me.progress.rampages.includes(p.tag) ? 'rampageDone' : 'rampage', p.pos.x, p.pos.z));
    }
    return out;
  },
});
registerMapCategory({
  id: 'activities',
  label: 'Activities',
  blips: (sim, localPlayerId) => {
    const me = playerOf(sim, localPlayerId);
    return activityKinds().flatMap((kind) => {
      // Vehicles remain available online. Only show sites where a job can actually start.
      if (me.tag.playerId !== undefined && ['tramRun', 'seawall', 'highline', 'scramble', 'regatta', 'hillClimb', 'carExport'].includes(kind)) return [];
      // The active start marker takes the place of its flag.
      if (kind === 'highline' && sim.activities.job?.kind === kind) return [];
      const def = getActivity(kind)!;
      if (!def.site || (def.site.plan && def.site.plan !== sim.world.layout.plan.name)) return [];
      const at = def.site.at(sim.world);
      // What the player has done of it, as the checklist counts it, and his best time.
      const row = def.completion?.(sim, me);
      const best = def.site.best?.(me);
      const detail = [row ? `${row.label}: ${row.done} / ${row.total}` : '', best ? `best ${best}` : ''].filter(Boolean).join(' · ');
      return [blipOf(`activity:${kind}`, at.x, at.z, { detail: detail || undefined })];
    });
  },
});

/**
 * The legend's rows: under each category, the kinds among `blips` (the map's, its hidden categories' included) and its
 * areas; then the live markers among them and `live` (those always listed); each in blipKindIds order.
 */
export function legendRows(blips: readonly Blip[], live: readonly string[]): Array<{ category: MapCategory | null; kinds: string[] }> {
  const shown = new Set([...blips.map((b) => b.kind), ...live, ...MAP_CATEGORIES.flatMap((c) => c.areas?.() ?? [])]);
  const ids = blipKindIds(null).filter((id) => shown.has(id));
  return [
    ...MAP_CATEGORIES.map((c) => ({ category: c, kinds: ids.filter((id) => blipKind(id).category === c.id) })),
    { category: null, kinds: ids.filter((id) => !blipKind(id).category) },
  ];
}

/** How many packages remain in each neighbourhood. Online the room streams only nearby pickups. */
export function packageClues(sim: ViewState, localPlayerId: number): Map<string, number> {
  const me = playerOf(sim, localPlayerId);
  const areas = new Map<string, number>();
  for (const p of sim.pickups) {
    if (p.removed || p.kind !== 'package' || claimed(me, p)) continue;
    const area = sim.world.zoneName(p.pos.x, p.pos.z);
    areas.set(area, (areas.get(area) ?? 0) + 1);
  }
  return areas;
}

/** What a hover on an interaction marker's icon says after its name. */
function markerDetail(sim: ViewState, m: Marker): string | undefined {
  // A multiplayer client's properties, which cannot be bought there, say so instead of their price.
  if (m.label === MP_NO_PROPERTY) return m.label;
  if (m.id === 'sunward') return `Sunward · Bag of fruit · $${SUNWARD.price}`;
  if (m.id === 'blue_hour:0') return `${BLUE_HOUR.name} · ${m.label}`;
  if (m.id === 'west_end') return 'West End Hotel';
  if (m.id === 'capstan') return 'Capstan Hotel';
  if (m.blip === 'garage') return `${formatMoney(GARAGE_PRICE)} · stores ${GARAGE_SLOTS} cars`;
  if (m.blip === 'business') return `${formatMoney(BUSINESS_PRICE)} · pays ${formatMoney(BUSINESS_DAILY)} a day`;
  if (m.kind === 'meridian') return 'Meridian Lookout · Free glass elevator';
  if (m.kind === 'skyTram') return `Sky Tram to ${tramTo(Number(m.ref))} · Free`;
  if (m.kind === 'lodge') return 'Hot chocolate by the fire · Free health refill';
  if (m.kind === 'harbourHop') return `Free boat to ${HOP_STOPS[HOP_LEGS[Number(m.ref)]!.to]!.name}`;
  if (m.kind === 'coastalFerry') {
    const { from, to } = COASTAL_LEGS[Number(m.ref)]!;
    const destination = from === 1 ? `${COASTAL_STOPS[0].name} or ${COASTAL_STOPS[2].name}` : COASTAL_STOPS[to]!.name;
    return `Ferry to ${destination} · $${FERRY_FARE}`;
  }
  if (m.kind === 'westwind') return `Flight to ${WESTWIND[1 - Number(m.ref)]!.name} · $${AIR_FARE}`;
  if (m.kind === 'monorail') return `${sim.world.layout.monorail.stations[Number(m.ref)]!.name} station`;
  return undefined;
}

export interface BlipOptions {
  /** The full-screen map: collectibles and the categories' own blips too. */
  map?: boolean;
}

export function collectBlips(sim: ViewState, time: number, localPlayerId = 0, opts: BlipOptions = {}): Blip[] {
  const out: Blip[] = [];
  // Under the places and the contacts' offers, so that a package or a job beside one never hides it (a package on Azur
  // Customs, Lou's export board).
  if (opts.map) for (const c of MAP_CATEGORIES) if (c.blips) out.push(...c.blips(sim, localPlayerId));
  for (const p of sim.world.layout.pois) {
    // A POI kind with an icon is a kind of its own (KINDS); the hover names the place.
    if (!(p.kind in KINDS)) continue;
    out.push(blipOf(p.kind, p.x, p.z, { detail: blipKind(p.kind).name.startsWith(p.name) ? undefined : p.name }));
  }
  if (sim.world.layout.plan.name === 'lakefront') {
    out.push(blipOf('hospital', SOUTH_CLINIC.x, SOUTH_CLINIC.z, { detail: SOUTH_CLINIC.name }));
    out.push(blipOf('police', HARBOUR_POLICE.x, HARBOUR_POLICE.z, { detail: HARBOUR_POLICE.name }));
  }
  // Places a marker carries an icon for (the properties, Azur Customs, AzurLink).
  for (const m of sim.interactions.markers) if (m.blip) out.push(blipOf(m.blip, m.x, m.z, { detail: markerDetail(sim, m) }));
  if (!sim.missions.active) {
    for (const d of sim.missions.offers()) {
      const contact = contactById(d.giver);
      const poi = giverPlace(sim.world, d);
      out.push(blipOf(`contact:${contact.id}`, poi.x, poi.z, { sticky: true, detail: `Mission: ${d.title}` }));
    }
  }
  const lead = mailPin(sim);
  if (lead) {
    const mail = trackedMail(sim);
    if (mail && lead.bag !== undefined) {
      for (const bag of salvageTargets(sim.time, mail.salvage)) out.push(blipOf('letters', bag.x, bag.z, { sticky: bag.id === lead.bag, detail: 'Red dry bag' }));
    } else {
      out.push(blipOf('letters', lead.x, lead.z, { sticky: !!mail, detail: lead.label }));
    }
  }
  const objectives: Objective[] = [...(sim.missions.active?.markers ?? []), ...sim.activities.objectives()];
  for (const o of objectives) {
    const t = o.vehicle ?? o.character;
    const x = t ? t.pos.x : o.x;
    const z = t ? t.pos.z : o.z;
    out.push(blipOf(t ? 'target' : 'objective', x, z, { color: '#' + o.color.toString(16).padStart(6, '0'), sticky: true, detail: o.label || undefined }));
  }
  const me = playerOf(sim, localPlayerId).character;
  const car = me.vehicle;
  if (opts.map || (car && usesEnergy(car.kind))) {
    const plan = sim.world.layout.plan.name, closed = gritsClosed(sim.world);
    const low = car && car.energy <= LOW_ENERGY && usesEnergy(car.kind);
    const next = low ? nearestEnergy(car.pos.x, car.pos.z, plan, closed) : null;
    for (const station of energyStations(plan)) {
      if (closed && station.id === 'grits') continue;
      out.push(blipOf('energy', station.x, station.z, { detail: station.name, sticky: station === next && !opts.map }));
    }
  }
  // His own truck, wherever he left it.
  const truck = sim.vehicles.find((v) => isOwnCar(v) && !v.removed && v.cover === 0);
  if (truck && me.vehicle !== truck) out.push(blipOf('truck', truck.pos.x, truck.pos.z));
  // Only advertise a boat one can board from the pier. A refill behind a departing driver is for other players.
  if (sim.world.layout.plan.name === 'lakefront' && me.vehicle?.spec.class !== 'boat') {
    const boat = sim.vehicles.find((v) => v.kind === 'speedboat' && !v.removed && !v.driver && v.drivable && v.speed <= 3 &&
      Math.hypot(v.pos.x - CEDAR_LANDING.x, v.pos.z - CEDAR_LANDING.z) <= BOARD_REACH + v.halfW);
    if (boat) out.push(blipOf('cedarLaunch', CEDAR_LANDING.x, CEDAR_LANDING.z, { detail: `${boat.spec.name} · Cedar Harbour west pier` }));
  }
  if (me.vehicle?.spec.class !== 'boat' && onPilotRock(me.pos.x, me.pos.z)) {
    const boat = sim.vehicles.find(v => v.kind === 'dinghy' && !v.removed && !v.driver && v.drivable && v.speed <= 3 &&
      Math.hypot(v.pos.x - PILOT_DINGHY.x, v.pos.z - PILOT_DINGHY.z) <= BOARD_REACH + v.halfW);
    if (boat) out.push(blipOf('pilotLaunch', PILOT_DINGHY.x, PILOT_DINGHY.z, { detail: boat.spec.name + ' · East dock' }));
  }
  // Pedestrians waving down the taxi you drive, small.
  if (me.vehicle?.kind === 'taxi' && me.vehicle.driver === me) {
    for (const c of sim.characters) if (c.hailTimer > 0 && c.owner === 'ped' && c.alive && !c.removed) out.push(blipOf('fare', c.pos.x, c.pos.z));
  }
  for (const c of callers(sim)) out.push(blipOf('witness', c.pos.x, c.pos.z, { sticky: true }));
  out.push(...otherPlayerBlips(sim, localPlayerId));
  if (playerOf(sim, localPlayerId).wanted.level > 0) {
    const blink = Math.floor(time * 4) % 2 === 0;
    for (const v of sim.vehicles) if ((v.owner === 'police' || (v.siren && v.spec.class === 'boat')) && !v.removed && !v.destroyed) out.push(blipOf('policeUnit', v.pos.x, v.pos.z, { color: blink ? '#ff3030' : '#3060ff' }));
    // Every officer on foot too, smaller.
    for (const c of sim.characters) if (c.isLaw && c.alive && !c.removed && c.state !== 'inVehicle') out.push(blipOf('officer', c.pos.x, c.pos.z, { color: blink ? '#ff3030' : '#3060ff' }));
    for (const h of sim.helis) if (!h.removed) out.push(blipOf('heli', h.pos.x, h.pos.z, { color: blink ? '#3060ff' : '#ff3030' }));
  }
  return out;
}

/** The blips the full map draws: those of the categories the legend has on (`layers`, the settings' mapLayers). */
export function visibleBlips(blips: readonly Blip[], layers: Readonly<Record<string, boolean>>): Blip[] {
  return blips.filter((b) => !b.category || layers[b.category] !== false);
}

/**
 * Multiplayer: every other player as a diamond in his colour with his initial, kept on the radar's rim when out of
 * range. Single player has only the local player, so none.
 */
export function otherPlayerBlips(sim: ViewState, localPlayerId: number): Blip[] {
  const out: Blip[] = [];
  for (const pl of sim.players) {
    if (pl.id === localPlayerId || pl.slot === undefined || pl.slot < 0) continue;
    const c = pl.character;
    if (c.removed || c.id === 0) continue;
    const at = pl.pos();
    const color = '#' + playerColor(pl.slot).toString(16).padStart(6, '0');
    out.push(blipOf('player', at.x, at.z, { color, label: (pl.name ?? '').trim().charAt(0).toUpperCase(), sticky: true, detail: pl.name || undefined }));
  }
  return out;
}

/** The police search area while the stars flash (null while they see the player, or he is not wanted). */
export function searchArea(sim: ViewState, localPlayerId = 0): { x: number; z: number; r: number } | null {
  const w = playerOf(sim, localPlayerId).wanted;
  if (w.level === 0 || !w.searching) return null;
  return { x: w.lastSeenX, z: w.lastSeenZ, r: w.searchRadius() };
}

/** Helicopter sighting range shown on the radar and map from 3 stars (see WantedSystem.heliSees). */
export const HELI_SIGHT_RANGE = HELI_SIGHT;

/**
 * Police overlay drawn in map-image space (a context transformed so one unit is one pixel of the map
 * image): the search area pulsing red with a red/blue outline, and from 3 stars a faint ring around each
 * helicopter. `pxPerUnit` is the screen size of one map pixel, so outlines keep their screen width.
 */
export function drawPoliceOverlay(ctx: CanvasRenderingContext2D, sim: ViewState, map: { minX: number; minZ: number }, time: number, pxPerUnit: number, localPlayerId = 0): void {
  const area = searchArea(sim, localPlayerId);
  if (area) {
    ctx.beginPath();
    ctx.arc((area.x - map.minX) * MAP_SCALE, (area.z - map.minZ) * MAP_SCALE, area.r * MAP_SCALE, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 48, 48, ${(0.18 + 0.06 * Math.sin(time * Math.PI * 2 * 1.5)).toFixed(3)})`;
    ctx.fill();
    ctx.lineWidth = 2.5 / pxPerUnit;
    ctx.strokeStyle = Math.floor(time * 4) % 2 === 0 ? '#ff3030' : '#3060ff';
    ctx.stroke();
  }
  if (playerOf(sim, localPlayerId).wanted.level >= 3) {
    ctx.lineWidth = 1.5 / pxPerUnit;
    ctx.strokeStyle = 'rgba(150, 190, 255, 0.4)';
    for (const h of sim.helis) {
      if (h.removed || h.destroyed) continue;
      ctx.beginPath();
      ctx.arc((h.pos.x - map.minX) * MAP_SCALE, (h.pos.z - map.minZ) * MAP_SCALE, HELI_SIGHT_RANGE * MAP_SCALE, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

/**
 * Water and trail courses have no road nodes. Show the remaining gates ringed on the map and radar,
 * joined by the sailing line or by the actual path around the headland.
 */
export function drawRegattaCourse(ctx: CanvasRenderingContext2D, sim: ViewState, map: { minX: number; minZ: number }, pxPerUnit: number): void {
  const j = sim.activities.job;
  const sprint = isTrailRace(j);
  if (!sprint && j?.kind !== 'regatta' && j?.kind !== 'beaconRun') return;
  const course = sprint ? TRAIL_RACES[j.kind] : null;
  const beacons = j.kind === 'beaconRun';
  const gates = sprint ? j.gates : beacons ? BEACONS : REGATTA_GATES;
  const path = course?.path ?? gates;
  const first = course ? (j.gate + 1) * course.steps : j.gate;
  const start = !beacons && j.stage !== 'racing' ? (sprint ? j.start : REGATTA_START) : null;
  // Reveal the next turn on the coast or the foot race. The rest of
  // the route stays in the mist until the player gets there.
  const plunge = j.kind === 'opalPlunge';
  const end = beacons || plunge ? Math.min(gates.length, j.gate + 2) : gates.length;
  const pathEnd = plunge ? end * TRAIL_RACES.opalPlunge.steps + 1 : beacons ? end : path.length;
  const X = (x: number) => (x - map.minX) * MAP_SCALE;
  const Z = (z: number) => (z - map.minZ) * MAP_SCALE;
  ctx.save();
  ctx.strokeStyle = 'rgba(80, 241, 209, 0.9)';
  ctx.lineWidth = 2.5 / pxPerUnit;
  ctx.setLineDash([9 / pxPerUnit, 7 / pxPerUnit]);
  ctx.beginPath();
  const from = sprint && start ? 0 : first;
  const origin = start ?? path[from];
  ctx.moveTo(X(origin.x), Z(origin.z));
  for (let i = from; i < pathEnd; i++) ctx.lineTo(X(path[i].x), Z(path[i].z));
  ctx.stroke();
  ctx.setLineDash([]);
  // At region scale the Highline gates sit closer than the 8 px rings plus
  // their stroke. Keep the continuous line and the next spaced-out rings.
  const gap = plunge || j.kind === 'highline' ? 12 / (pxPerUnit * MAP_SCALE) : 0;
  let last: V2 | null = start;
  for (let i = start && !sprint ? -1 : j.gate; i < end; i++) {
    const g = i === -1 ? start! : gates[i];
    if (gap && last && (g.x - last.x) ** 2 + (g.z - last.z) ** 2 < gap * gap) continue;
    last = g;
    const radius = sprint ? trailGateRadius(j, i) : beacons ? BEACONS[i]!.radius : REGATTA_GATE_R;
    if (beacons && i === j.gate) ctx.strokeStyle = '#ffbc42';
    ctx.beginPath();
    ctx.arc(X(g.x), Z(g.z), Math.max(radius * MAP_SCALE, 4 / pxPerUnit), 0, Math.PI * 2);
    ctx.stroke();
    if (beacons) ctx.strokeStyle = '#62deff';
  }
  ctx.restore();
}

/** The full map's blip size (px): its icons, and the legend's drawn as it draws them. */
export const MAP_BLIP = 18;

/** How far from its centre (px) a blip drawn at `size` reaches: the full map's hover finds it within this. */
export function blipReach(shape: BlipShape, size: number): number {
  if (shape === 'player') return size * 0.72;
  if (shape === 'dot' || shape === 'ring') return size * 0.42;
  if (shape === 'pip') return size * 0.17;
  if (shape === 'square') return size * 0.55;
  return size * 0.62;
}

export function drawBlip(ctx: CanvasRenderingContext2D, b: Blip, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  if (b.shape === 'ring') {
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (b.shape === 'dot' || b.shape === 'pip') {
    ctx.fillStyle = b.color;
    ctx.beginPath();
    // Callers size pips like full blips (14 px on the radar, 18 on the map): about 2.5 and 3 px.
    ctx.arc(0, 0, size * (b.shape === 'pip' ? 0.17 : 0.42), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = b.shape === 'pip' ? 1 : 1.5;
    ctx.stroke();
  } else if (b.shape === 'player') {
    const r = size * 0.72;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r, 0);
    ctx.closePath();
    ctx.fillStyle = b.color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (b.label) {
      ctx.fillStyle = '#101010';
      ctx.font = `700 ${Math.round(size * 0.8)}px Rajdhani, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, 0, size * 0.05);
    }
  } else if (b.shape === 'arrow') {
    // You: the arrow the map has always drawn (24 px long at 18), pointing your way.
    const u = size / 18;
    ctx.rotate(b.angle ?? 0);
    ctx.fillStyle = b.color;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -12 * u);
    ctx.lineTo(8 * u, 9 * u);
    ctx.lineTo(0, 4 * u);
    ctx.lineTo(-8 * u, 9 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (b.shape === 'zone' || b.shape === 'area') {
    // A patch of turf (tinted, its dashed edge as on the map) or the search area (a red disc).
    ctx.beginPath();
    if (b.shape === 'zone') ctx.rect(-size * 0.55, -size * 0.45, size * 1.1, size * 0.9);
    else ctx.arc(0, 0, size * 0.6, 0, Math.PI * 2);
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * 0.3;
    ctx.fillStyle = b.color;
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 2;
    if (b.shape === 'zone') ctx.setLineDash([4, 3]);
    ctx.stroke();
  } else if (b.shape === 'square') {
    ctx.fillStyle = b.color;
    ctx.fillRect(-size * 0.5, -size * 0.5, size, size);
    BLIP_ICONS[b.label]?.(ctx, size, b.color);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.strokeRect(-size * 0.5, -size * 0.5, size, size);
  } else {
    ctx.fillStyle = b.color;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const icon = BLIP_ICONS[b.label];
    if (icon) icon(ctx, size, b.color);
    else if (b.label) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(size * 0.95)}px Rajdhani, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeText(b.label, 0, size * 0.05);
      ctx.fillText(b.label, 0, size * 0.05);
    }
  }
  ctx.restore();
}

/** A legend row's icon (CSS px): wide and tall enough for every shape at MAP_BLIP. */
export const LEGEND_ICON = { w: 30, h: 28 };

/** Draws kind `id`'s icon on a legend row's canvas as the full map draws it, backed at `dpr` pixels per CSS px. */
export function drawLegendIcon(canvas: HTMLCanvasElement, id: string, dpr: number): void {
  canvas.width = Math.round(LEGEND_ICON.w * dpr);
  canvas.height = Math.round(LEGEND_ICON.h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // The arrow points up, as it does going north.
  drawBlip(ctx, blipOf(id, 0, 0), LEGEND_ICON.w / 2, LEGEND_ICON.h / 2, MAP_BLIP);
}

/** Within this distance (m) of the lane he drives on, a car is on that road: its GPS route leads on along it. */
const ROUTE_ON_ROAD = 12;
/** Default distance at which the HUD clears a waypoint. */
export const ROUTE_NEAR = 20;
/** Keep the last turn visible at the lodge, tram stations, trail and pier gangways. */
export function waypointReach(x: number, z: number): number {
  if (energyStationAt(x, z)) return 4;
  if (mailDrop(x, z) >= 0 || HOP_STOPS.some(s => Math.hypot(s.board.x - x, s.board.z - z) < 1.7)) return 1.8;
  if (rectContains(MARKET.rect, x, z) || (Math.abs(x - BLUE_HOUR.x) <= 2 && Math.abs(z - BLUE_HOUR.z) <= 4)) return 3;
  return onPilotRock(x, z) || isKestrel(x, z) || pierHead(x, z) || highlineStation(x, z) !== null ? 6 : ROUTE_NEAR;
}

function underVault(p: V3): boolean {
  const ceiling = cavernCeiling(p.x, p.z);
  return Number.isFinite(ceiling) && p.y < ceiling;
}

export type Waypoint = V2 & { levelY?: number };

/** A chart click on Highline can also be in the channel beneath it. Choose the
 * surface when the player pins it, before they change vehicles or levels. */
export function highlinePinY(world: StaticWorld, me: PlayerView, pin: V2): number | null {
  if (world.layout.plan.name !== 'lakefront' || highlineStation(pin.x, pin.z) === null) return null;
  const c = me.character;
  const onWater = c.vehicle?.spec.class === 'boat' || c.state === 'swimming' || underVault(me.pos());
  if (onWater && world.waterDepth(pin.x, pin.z, WATER_Y) > 0) return WATER_Y;
  return world.groundHeight(pin.x, pin.z);
}

/** Allow for the trail grade within the arrival radius, but not a different floor. */
export function waypointLevel(pin: Waypoint | null, p: V3): string | null {
  if (pin?.levelY === undefined || Math.abs(pin.levelY - p.y) < 6 || Math.hypot(pin.x - p.x, pin.z - p.z) >= 6) return null;
  return pin.levelY > p.y ? 'ABOVE' : 'BELOW';
}

/** What turning round costs (m) on top of the drive back: the GPS has a car turn back only when that is clearly shorter. */
const ROUTE_TURN_BACK = 40;
/** By the junction at `by`, a way there may be this much longer (m) than the shortest. */
const ROUTE_BY = 100;
/** A short walk across open ground can skip the traffic graph for roughly one city block. */
const WALK_RANGE = 150;

/**
 * Road-following GPS route (list of world points) from the player to a target. A car on a road is led on to the
 * junction ahead and on from there without turning straight back (as DriverAI plans), unless turning back to the
 * junction behind is clearly shorter (the target is behind him). A pedestrian can walk the last block across
 * open ground, take either end of a Lakefront street or stop at a destination partway along it.
 * Its points are the junctions; with `bends` also those of the streets between them that bend.
 */
export function gpsRoute(sim: ViewState, tx: number, tz: number, localPlayerId = 0, bends = false, by?: { x: number; z: number }): Array<{ x: number; z: number }> {
  const me = playerOf(sim, localPlayerId);
  const pp = me.pos();
  const v = me.character.vehicle;
  // Follow the survey through each bend without backtracking to a road between gates.
  const j = sim.activities.job;
  if (isTrailRace(j)) {
    const goal = j.stage === 'racing' ? j.gates[j.gate] : j.start;
    if (goal.x === tx && goal.z === tz) {
      const here = { x: pp.x, z: pp.z };
      if (j.stage !== 'racing') return [here, { x: tx, z: tz }];
      const { path, steps } = TRAIL_RACES[j.kind];
      const end = (j.gate + 1) * steps;
      let closest = end;
      let distance = Infinity;
      for (let i = end - steps; i < end; i++) {
        const p = path[i];
        const d = Math.hypot(pp.x - p.x, pp.z - p.z);
        if (d < distance) {
          distance = d;
          closest = i;
        }
      }
      return [here, ...path.slice(closest + 1, end + 1)];
    }
  }
  const from = { x: pp.x, z: pp.z }, target = { x: tx, z: tz };
  const distance = Math.hypot(pp.x - tx, pp.z - tz);
  const near = distance < waypointReach(tx, tz);
  const lake = sim.world.layout.plan.name === 'lakefront';
  const walking = lake && !v && !by && distance <= WALK_RANGE;
  if (v?.spec.class === 'boat') {
    if (lake && onPilotRock(tx, tz) && pp.x > PILOT_LANDING.x) return [from, ...pilotTrail(PILOT_LANDING, target)];
    return [from, target];
  }
  if (near && !walking) return [from, target];
  const service = v && !by && energyStationAt(tx, tz, sim.world.layout.plan.name);
  if (service && tx === service.x && tz === service.z) {
    // Keep the last turn square to the forecourt. The nearest intersection
    // alone can send the final leg diagonally through the dispenser.
    const entry = forecourtExit(service, 23);
    if (distance < 24) return [from, target];
    return [...streetRoute(sim.roads, from, entry, v.heading, bends), target];
  }
  if (lake) {
    // A swimmer underneath the ridge cannot enter the trail overhead.
    if (underVault(pp) || (me.character.state === 'swimming' && highlinePinY(sim.world, me, target) === WATER_Y)) return [from, target];
    // Even a nearby pin can be on the far side of a wall or canal. Beyond that radius the
    // surveyed pier and trail approaches have priority over a walk across open ground.
    if (near || (walking && (ferryHead(tx, tz) || ferryHead(pp.x, pp.z)))) {
      const path = shortWalk(sim, me, from, target);
      if (path) return path;
    }
    const connect = (a: V2, b: V2, heading?: number) => {
      const market = by ? null : marketDirections(sim.world, a, b, (p, q) =>
        (walking ? shortWalk(sim, me, p, q) : null) ?? streetRoute(sim.roads, p, q, p === a ? heading : undefined, bends));
      return market ?? streetRoute(sim.roads, a, b, heading, bends, by);
    };
    const streets = (a: V2, b: V2, heading?: number) =>
      (by ? null : mailDirections(a, b, (p, q) => connect(p, q, p === a ? heading : undefined))) ?? connect(a, b, heading);
    const land = (start: V2, end: V2) => {
      const yaw = start === from ? v?.heading : undefined;
      return kestrelDirections(start, end, streets, yaw)
        ?? (walking && !near && start === from && end === target ? shortWalk(sim, me, from, target) : null)
        ?? streets(start, end, yaw);
    };
    const letter = !by && localPlayerId === 0 ? letterDirections(sim, from, target, (p, q) => shortWalk(sim, me, p, q), land) : null;
    const mainland = (a: V2, b: V2) => pierDirections(sim.world.layout, a, b, land) ?? land(a, b);
    const ferry = !v && !by && sim.activities.hopEpoch !== undefined && !sim.activities.busy && !sim.missions.active && !me.wanted.level;
    const path = letter ?? pilotDirections(from, target, mainland, ferry, j?.kind === 'coastalFerry' ? j : undefined) ?? mainland(from, target);
    // In a wide crossing (Maple over Cartier Canal), the nearest junction can be behind
    // a pedestrian who's already on the outgoing street, beyond either traffic lane.
    if (!v && !by && bends && path.length > 2 && passedJunction(sim.world, from, path[1]!, path[2]!)) path.splice(1, 1);
    return path;
  }
  return streetRoute(sim.roads, from, target, v?.heading, bends, by);
}

/** The market is a double block with stalls across the diagonal to the nearest
 * junction. Keep the last turn in a surveyed aisle and join the road at its mouth. */
function marketDirections(world: StaticWorld, a: V2, b: V2, connect: (p: V2, q: V2) => V2[]): V2[] | null {
  const from = rectContains(MARKET.rect, a.x, a.z, 3);
  const to = rectContains(MARKET.rect, b.x, b.z, 3);
  if (!from && !to) return null;
  const here = from ? a : b, q = from ? b : a;
  // A shopper facing the honour box can get closer to the counter than the
  // GPS walking clearance. Take one step back before turning along its face.
  const p = here.z < SUNWARD.z && Math.hypot(here.x - SUNWARD.x, here.z - SUNWARD.z) <= SUNWARD_REACH
    ? { x: here.x, z: SUNWARD.z } : here;
  const inside = from && to;
  const northSouth = q.z < MARKET.rect.minZ || q.z > MARKET.rect.maxZ;
  let best = Infinity, turn: V2 | undefined, end: V2 | undefined;
  for (const { ax, az, bx, bz } of MARKET_WALKS) {
    const vertical = ax === bx;
    if (!inside && vertical !== northSouth) continue;
    const project = (v: V2) => vertical ? { x: ax, z: v.z } : { x: v.x, z: az };
    const start = project(p);
    const reverse = vertical ? q.z < MARKET.z : q.x < MARKET.x;
    const finish = inside ? project(q) : reverse ? { x: ax, z: az } : { x: bx, z: bz };
    const cost = Math.hypot(start.x - p.x, start.z - p.z) + Math.hypot(finish.x - start.x, finish.z - start.z)
      + Math.hypot(q.x - finish.x, q.z - finish.z);
    if (cost >= best || blockedWalk(world, p, start) || (inside && blockedWalk(world, q, finish))) continue;
    best = cost;
    turn = start;
    end = finish;
  }
  if (!turn || !end) return null;
  const leg = here === p ? [here, turn] : [here, p, turn];
  if (inside) return [...leg, end, q];
  const { lane, s } = world.roads.nearestLane(end.x, end.z);
  const gate = { x: laneX(lane, s), z: laneZ(lane, s) };
  return from ? [...leg, ...connect(gate, q)] : [...connect(q, gate), ...leg.reverse()];
}

function shortWalk(sim: ViewState, me: PlayerView, a: V2, b: V2): V2[] | null {
  // The driver's door can face away from the destination. Check the car we just left once per plan.
  const parked = sim.vehicles.find(v => v.lastDriver === me.character && !v.driver && !v.removed && v.speed < 0.5 &&
    Math.hypot(a.x - v.pos.x, a.z - v.pos.z) < v.halfL + 2 && Math.hypot(b.x - v.pos.x, b.z - v.pos.z) > v.halfL + 1);
  return walkAround(sim.world, a, b, parked);
}

/** Drop only a near reversal along this same straight stretch. Keep the corner when crossing from a side street. */
function passedJunction(world: StaticWorld, p: V2, a: V2, b: V2): boolean {
  const back = Math.hypot(p.x - a.x, p.z - a.z);
  if (!back || back >= Math.hypot(b.x - a.x, b.z - a.z)) return false;
  if (pointSegDist(p.x, p.z, a.x, a.z, b.x, b.z) > Math.min(2, back / 4)) return false;
  return world.roads.isOnRoad(p.x, p.z) && !blockedWalk(world, p, b);
}

/** Add only the bend points between the two positions, in travel order. */
function laneSpan(out: V2[], lane: Lane, start: number, end: number): void {
  if (!lane.pts || !lane.cum) return;
  const dir = end > start ? 1 : -1;
  for (let i = dir > 0 ? 0 : lane.cum.length - 1; i >= 0 && i < lane.cum.length; i += dir) {
    const s = lane.cum[i]!;
    if ((s - start) * dir > 0 && (end - s) * dir > 0) out.push({ x: lane.pts[i * 2]!, z: lane.pts[i * 2 + 1]! });
  }
}

/** The outer two pump aisles merge across the apron before the kerb.
 * The centreline meets the street 23 m out at all six stations. */
function forecourtExit(s: EnergyStation, metres: number, aisle = 0): V2 {
  const dx = Math.sin(s.yaw), dz = Math.cos(s.yaw);
  return { x: s.x - dx * metres + dz * aisle, z: s.z - dz * metres - dx * aisle };
}

function streetRoute(roads: RoadNetwork, pp: V2, target: V2, heading: number | undefined, bends: boolean, by?: V2): V2[] {
  const lake = roads.layout.plan.name === 'lakefront';
  const pts = [{ x: pp.x, z: pp.z }];
  const pump = heading !== undefined && energyStationAt(pp.x, pp.z, roads.layout.plan.name);
  if (pump) {
    const side = (pp.x - pump.x) * Math.cos(pump.yaw) - (pp.z - pump.z) * Math.sin(pump.yaw);
    if (Math.abs(side) > ISLAND_X) pts.push(forecourtExit(pump, 7, Math.sign(side) * 8.75), forecourtExit(pump, 14));
    pp = forecourtExit(pump, 23);
    pts.push(pp);
    // The car's current bearing is across the street. Both exits are open.
    heading = undefined;
  }
  const b = roads.nearestNode(target.x, target.z);
  // Around Marine Parade a bend in Pacific Way is the nearest road node
  // to the hotel door, but walking toward it cuts through the hotel. Join
  // via the facing lane, just as we do when arriving at a sidewalk pin.
  const sidewalk = lake && heading === undefined && onDowntown(pp.x, pp.z) && !roads.isOnRoad(pp.x, pp.z);
  const start = heading !== undefined || (lake && (sidewalk || roads.isOnRoad(pp.x, pp.z)))
    ? roads.nearestLane(pp.x, pp.z, heading) : null;
  const on = start && start.dist <= ROUTE_ON_ROAD ? start.lane : null;
  const near = lake && !by ? roads.nearestLane(target.x, target.z) : null;
  const end = near && near.dist <= ROUTE_ON_ROAD && near.s > 0 && near.s < near.lane.length ? near : null;
  if (bends && sidewalk && start && on) pts.push({ x: laneX(on, start.s), z: laneZ(on, start.s) });
  const finish = () => {
    // Turn towards a sidewalk pin once abreast of it. An early diagonal crosses trees on the kerb.
    if (bends && end && end.dist > 2) pts.push({ x: laneX(end.lane, end.s), z: laneZ(end.lane, end.s) });
    pts.push(target);
    return pts;
  };
  if (on && end && ((on.from === end.lane.from && on.to === end.lane.to) || (on.from === end.lane.to && on.to === end.lane.from))) {
    if (bends) laneSpan(pts, on, laneAlong(on, pp.x, pp.z), laneAlong(on, target.x, target.z));
    return finish();
  }
  const len = (r: number[]) => {
    let l = Math.hypot(roads.nodes[r[0]!]!.x - pp.x, roads.nodes[r[0]!]!.z - pp.z);
    for (let i = 1; i < r.length; i++) l += Math.hypot(roads.nodes[r[i]!]!.x - roads.nodes[r[i - 1]!]!.x, roads.nodes[r[i]!]!.z - roads.nodes[r[i - 1]!]!.z);
    return l;
  };
  const to = (goal: number): number[] | null => {
    if (!on) return roads.findRoute(roads.nearestNode(pp.x, pp.z).id, goal);
    const ahead = roads.findRoute(on.to, goal, heading === undefined ? -1 : on.from) ?? roads.findRoute(on.to, goal);
    const back = roads.findRoute(on.from, goal);
    const turn = heading === undefined ? 0 : ROUTE_TURN_BACK;
    return ahead && (!back || len(ahead) <= len(back) + turn) ? ahead : back;
  };
  let route: number[] | null;
  if (end) {
    // A pin on Maple Causeway or Coyote Pass may be hundreds of metres from either junction.
    const first = to(end.lane.from), last = to(end.lane.to);
    route = first && (!last || len(first) + end.s <= len(last) + end.lane.length - end.s) ? first : last;
  } else route = to(b.id);
  if (by && route) {
    const { id } = roads.nearestNode(by.x, by.z);
    const [first, rest] = [to(id), roads.findRoute(id, b.id)];
    const whole = first && rest ? [...first, ...rest.slice(1)] : null;
    if (whole && len(whole) < len(route) + ROUTE_BY) route = whole;
  }
  if (!route) return [];
  if (bends && on) laneSpan(pts, on, laneAlong(on, pp.x, pp.z), route[0] === on.to ? Infinity : -Infinity);
  route.forEach((id, i) => {
    const p = bends && i > 0 ? roads.lanes.find((l) => l.from === route[i - 1] && l.to === id)?.pts : null;
    if (p) for (let k = 0; k < p.length; k += 2) pts.push({ x: p[k]!, z: p[k + 1]! });
    pts.push({ x: roads.nodes[id]!.x, z: roads.nodes[id]!.z });
  });
  if (bends && end) laneSpan(pts, end.lane, route.at(-1) === end.lane.to ? Infinity : -Infinity, end.s);
  return finish();
}

export function insideLand(sim: ViewState, x: number, z: number): boolean {
  const b = sim.world.layout.bounds;
  return rectContains({ minX: b.landMinX, minZ: b.landMinZ, maxX: b.beachEndX, maxZ: b.landMaxZ }, x, z);
}

// Immutable city data plus the queries the simulation needs: colliders,
// ground height, water, zones and free-space searches.

import { makeContact } from '../core/collision';
import { attractionOf, type AttractionSolid } from './attractions';
import { addOrbit, inOrbit, ORBIT_BUILDING, ORBIT_TOP, RISER, STAGE } from './orbit';
import { EAST_ELM, elmFronts, FOOTPRINT, onEastElm } from './eastElm';
import { addCarport } from './carport';
import { CITY_SEED, CURB_H, SAND_DROP, SEABED_Y, SWIM_DEPTH, WATER_Y } from './constants';
import { circleVsBox, StaticGrid, makeRayHit, type StaticCollider, type ColliderTag } from './colliders';
import { addWestSignals, BRIDGE_ARCH, COUNTY_NAME, countryFloor, countryGround, inValley, plotAt, VALLEY_NAME } from './country';
import { COW_H, COW_R, HEDGE_H, inFarmCover, inTallCrop, PROPANE, STOCK_TANK } from './country/farms';
import { addKilnColliders, FREIGHT, GANTRY, INLET_PARKING, inletPavement, onInlet, SILOS, WORKSHOPS } from './country/inlet';
import { addLanternColliders } from './country/lanternLane';
import { addPilotRail, PILOT_BOX, pilotGround, pilotRay, pilotSlide, plantPilotRock } from './country/pilotRock';
import { addPilotStation } from './country/pilotStation';
import { addAlderColliders, addAlderProps, alderGround, BEACH_NORTH, BEACH_SOUTH } from './country/alderBeach';
import { addPender } from './country/pender';
import { addSounding, addSunsetProps } from './country/sunset';
import { addStraitPark } from './country/straitPark';
import { addHarbourGuides } from './country/harbourWalk';
import { addInletRow } from './country/inletRow';
import { addSteamClock } from './country/steamClock';
import { addMeridianColliders, MERIDIAN, onMeridianDeck } from './country/meridian';
import { addPassWatch } from './country/passWatch';
import { hasSoundline } from './coastalFerry';
import { HOP_STOPS } from './harbourHop';
import { addFerryColliders } from './ferryTerminals';
import { addStillhouse } from './country/stillhouse';
import { addSouthCove } from './country/southCove';
import { addTideglassColliders } from './country/tideglass';
import { PAVILION, RAVEN_BOX, ravenGround } from './country/raven';
import { addWayfindingColliders } from './country/wayfinding';
import { addEnergyColliders } from './serviceBays';
import { cityRoadDistance, DOWNTOWN_PARKING, onDowntown } from './country/downtown';
import { harbourBuildings, harbourWater, harbourZone, PRODUCE_STANDS } from './country/harbour';
import { onWestCity, onWestStreet } from './country/westCity';
import { streetFurniture, type Piece } from './country/streetFurniture';
import { addWestBuildings, addWestProps } from './country/westBlocks';
import { addMailColliders } from './country/mailRound';
import { addAnchorage, ANCHORAGE_BOX, shipDeck } from './country/anchorage';
import { addSeawallProps, addSeawallRails } from './country/westSeawall';
import { addWindwardColliders, addWindwardProps } from './country/windward';
import { addRivetYard } from './country/rivetYard';
import { addNarrowsColliders, CHANNEL, NARROWS, narrowsRise, SLAB, SPAN as NARROWS_SPAN } from './country/narrows';
import { addCavernColliders, CAVERN_BOX, cavernGround, cavernRay, cavernSlide } from './country/cavern';
import { GROTTO_BOX, grottoGround, grottoRay, grottoSlide } from './country/grotto';
import { CROWN, CROWN_BOX, crownGround, crownSlide, OPAL_BASIN } from './country/crown';
import { CROWN_EAST, CROWN_HALF, crownProjection } from './country/crownRoute';
import { FALLS_BRIDGE, fallsFloor } from './country/fallsWalk';
import { CROWN_WEST } from './country/crownSeam';
import { KESTREL_BOX, kestrelGround, kestrelRay, kestrelRoadEdge, kestrelSlide } from './country/kestrel';
import { addCreekColliders, CREEK_BRIDGE, CREEK_CHANNEL, CREEK_SLAB, creekHeight } from './country/creekBridges';
import { addKestrelBridgeColliders, BRIDGE_BOX, BRIDGE_CHANNEL, BRIDGE_SLAB, bridgeHeight, KESTREL_BRIDGE, KESTREL_HALF } from './country/kestrelBridge';
import { addKestrelVenueColliders } from './country/kestrelVenues';
import { highlineColliders } from './country/highlineSigns';
import { addCrownSafetyColliders } from './country/crownSafety';
import { addKestrelSafetyColliders } from './country/kestrelSafety';
import { roadPosts, type RoadPosts } from './country/roadPosts';
import { countyCores, LOOKOUT } from './country/hills';
import { ROADSIDE } from './country/oddities';
import { marketStalls, STALL } from './quays';
import { inPlanRect, rectCentre, toWorld, worldBounds, worldX, worldZ, frameAt, IDENTITY, type Frame } from './frame';
import { addProp, cellBlock, generateCity, headlandAt, insetRect, OPEN_SEA, PARAPET_H, rectContains, sandHeight, standingPlan, waterAt, type Block, type Building, type CityLayout, type District, type Garage, type Prop, type PropKind, type Ramp, type Rect, mkRect } from './layout';
import { PLATFORM_SLAB, TOWER_H } from './monorail';
import { TURBINE_BASE } from './offshore';
import { cemeteryWall, type WallPiece } from './cemeteryWall';
import { PARK_LAMP, parkLamps, type ParkLamp } from './parkLamps';
import { RoadNetwork } from './roads';
import { SidewalkGraph } from './sidewalks';
import type { StreetPlan } from './streets';
import { addBank, addPlace, carve, Places, type Place, type BankLocks } from './shops';
import { hillSignLetters, lookoutRails, riseAt, riseRay, slideAt, terrainCores } from './terrain';
import { bluffsOf } from './bluffs';
import { dumpsters } from './backs';
import { SHELTER, streetcarStreet, WIRE_POLE_H, type StreetcarWires } from './streetcarStreet';
import { wedgeSolids } from './wedges';
import { BARREL, BOLLARD, CHIMNEY } from './distillery';
import { sightFloor } from './sights';

/**
 * The roof slab over a garage's walls, as render/city/structures.ts draws it: from the top of the walls up this
 * thick (m), overhanging the garage's rectangle by GARAGE_EAVE on every side.
 */
export const GARAGE_ROOF = 0.4;
export const GARAGE_EAVE = 0.3;

/**
 * A moored boat as render/props.ts buildBoat draws it, in its own frame (x along the hull, bow at +x;
 * the boat is turned rot + PI/2 about Y): the hull's and the cabin's footprints, and the deck and cabin
 * roof heights above the prop's y.
 */
export const BOAT_HULL = { x0: -5, x1: 7, z0: -1.3, z1: 1.3 };
export const BOAT_CABIN = { x0: -2.2, x1: 1.2, z0: -1, z1: 1 };
export const BOAT_DECK = 1.2;
export const BOAT_ROOF = 2.5;
/** How far under the surface a body floats in deep water: its feet (sim/characterPhysics SWIM_FLOAT). */
export const FLOAT_FEET = 1.3;
/**
 * The Ferris wheel as render/props.ts buildFerris draws it, in its own frame (turned by rot about Y; the wheel turns about
 * its local z axis): its hub stands FERRIS_HUB above the prop's y, high enough that the gondolas, hung 2.6 m under a rim of
 * radius 22, pass 3.9 m over the deck (a bus is 3.2 m tall). Two A-frames at z = +-FERRIS_LEG_Z hold it, each leg straight
 * from the hub through x = +-FERRIS_LEG_X at the prop's y, beside the deck, and on down into the sea.
 */
export const FERRIS_HUB = 28.5;
export const FERRIS_LEG_X = 12.1;
export const FERRIS_LEG_Z = 3.2;

/** From a room's doorstep to its marker on the pavement (m), as in the old city. */
const DOOR_TO_MARKER = 2;

const cities = new WeakMap<StreetPlan, CityLayout>();
/** The streetcar's street of a layout whose first world has set its poles and shelters out among the layout's props. */
const streetcars = new WeakMap<CityLayout, StreetcarWires | null>();
const firstWestProp = new WeakMap<CityLayout, number>();

/**
 * The game's own city on `plan`, laid out once: that takes seconds on a plan that bends, and nothing changes a layout
 * after its first world stands (locks, broken props and the like belong to the world). Another seed's is made anew.
 */
function cityOf(seed: number, plan: StreetPlan = standingPlan()): CityLayout {
  if (seed !== CITY_SEED) return generateCity(seed, plan);
  let city = cities.get(plan);
  if (!city) cities.set(plan, (city = generateCity(seed, plan)));
  return city;
}

export class StaticWorld {
  readonly layout: CityLayout;
  readonly roads: RoadNetwork;
  readonly walk: SidewalkGraph;
  readonly grid: StaticGrid;
  /** The racks, benches, planters and cafe tables of the second city's pavements, solid and drawn (render/country/streetPieces.ts). */
  readonly streetFurniture: readonly Piece[];
  /** The shops with a room to walk into (world/shops.ts). */
  readonly places: Places;
  /** The bank's doors that shut (world/shops.ts), where there is a bank with a room. */
  bankLocks: BankLocks | null = null;
  /** Collider id for each prop index (or -1). */
  readonly propColliders: number[] = [];
  readonly roadPosts?: RoadPosts;
  /** A glancing strike on the panel brings down the support too, and vice versa. */
  private readonly signFaces = new Map<number, StaticCollider>();
  /** The cemetery's epitaph stones (prop indices): headstones that stand whatever hits them. */
  private readonly epitaphStones: ReadonlySet<number>;
  private readonly contact = makeContact();
  /** Decks and ramps by grid cell, for groundHeight. */
  /** The lanterns of the parks and the promenade: solid, but no props. */
  readonly parkLamps: readonly ParkLamp[];
  /** The wall round the cemetery and its gate's piers, solid after the lanterns. */
  readonly cemeteryWall: readonly WallPiece[];
  readonly carport: ReturnType<typeof addCarport>;
  readonly eastElm: ReturnType<typeof elmFronts>;
  readonly orbit: Frame | undefined;
  /** What holds the streetcar's wires up, on a plan with a line. */
  readonly streetcar: StreetcarWires | null;
  private readonly surfaces: SurfaceGrid;
  readonly scratchHit = makeRayHit();
  /** The ground Les Collines County's rises stand on (countryFloor), for riseRay. */
  private readonly countyFloor = (x: number, z: number) => countryFloor(this.layout.country, x, z);

  constructor(seed: number = CITY_SEED, plan?: StreetPlan) {
    this.layout = cityOf(seed, plan);
    this.epitaphStones = new Set(attractionOf(this.layout, 'cemetery').anchors.epitaphs.map((e) => e.prop));
    this.roads = new RoadNetwork(this.layout);
    this.walk = new SidewalkGraph(this.layout, this.roads);
    const b = this.layout.bounds;
    this.grid = new StaticGrid(b.worldMinX, b.worldMinZ, b.worldMaxX, b.worldMaxZ, 12);
    this.places = new Places(this.layout);
    // On a plan that bends a room lies where its building's front has space for it: the marker moves from the middle of the front to its door.
    if (this.layout.shape) {
      for (const { spec, outside: o, inside: i } of this.places.rooms) {
        const poi = this.layout.pois.find((p) => p.id === spec.poi);
        if (!poi) continue;
        const d = Math.hypot(o.x - i.x, o.z - i.z);
        poi.x = o.x + ((o.x - i.x) / d) * DOOR_TO_MARKER;
        poi.z = o.z + ((o.z - i.z) / d) * DOOR_TO_MARKER;
      }
    }
    this.eastElm = elmFronts(this.layout, this.places);
    this.orbit = [...this.eastElm.values()].find(f => f.blade === 'CLUB')?.frame;
    this.buildColliders();
    this.surfaces = buildSurfaceGrid(this.layout.decks.map((d) => worldBounds(d.frame, d.rect)), this.layout.ramps.map(rampBounds));
    // After every other collider, so each keeps its id.
    this.parkLamps = parkLamps(this);
    for (const p of this.parkLamps) this.grid.addCircle(p.x, p.z, PARK_LAMP.radius, p.y, p.y + PARK_LAMP.top, 'lamp');
    this.cemeteryWall = cemeteryWall(this.layout);
    const { frame } = attractionOf(this.layout, 'cemetery');
    for (const { rect, top } of this.cemeteryWall) this.grid.addPlanBox(frame, rect, CURB_H, top, 'wall');
    const props = this.layout.props;
    const oldEnd = firstWestProp.get(this.layout) ?? props.length;
    for (let i = this.layout.firstDockFence; i < oldEnd; i++) this.propColliders[i] = this.addPropCollider(props[i]!, i);
    // The streetcar's poles and shelters, last of all: where they may stand hangs on everything older. The layout's first
    // world sets them out; a later one has found them among the props.
    let street = streetcars.get(this.layout);
    if (street === undefined) {
      street = streetcarStreet(this, (kind, x, z, rot, color) => {
        const p = addProp(this.layout, kind, x, z, rot, 1);
        p.color = color;
        this.propColliders[props.length - 1] = this.addPropCollider(p, props.length - 1);
      });
      streetcars.set(this.layout, street);
    }
    this.streetcar = street;
    if (this.layout.plan.name === 'lakefront') {
      for (const x of [PAVILION.x - 8, PAVILION.x + 8]) {
        for (const z of [PAVILION.z - 5, PAVILION.z + 5]) this.grid.addBox(x - 0.36, z - 0.36, x + 0.36, z + 0.36, PAVILION.y, PAVILION.y + 6.4, 'pillar');
      }
      this.grid.addBox(-3496.24, -52, -3495.76, -48, CURB_H, CURB_H + 2.6, 'wall');
      for (const b of harbourBuildings) this.grid.addPlanBox(b.frame ?? IDENTITY, b, 0, b.h, 'building');
      for (const x of PRODUCE_STANDS) this.grid.addBox(x - 1.9, 105, x + 1.9, 106.3, CURB_H, 1.22, 'wall');
      addLanternColliders(this.grid);
      addTideglassColliders(this.grid);
      for (let k = 0; k < SILOS.count; k++) {
        this.grid.addCircle(SILOS.x + (2 * k + 1 - SILOS.count) * SILOS.r, SILOS.z, SILOS.r, 0, 32, 'building');
      }
      for (const b of WORKSHOPS) this.grid.addBox(b.minX, b.minZ, b.maxX, b.maxZ, 0, b.height + 2, 'building');
      for (const b of FREIGHT) this.grid.addBox(b.minX, b.minZ, b.maxX, b.maxZ, CURB_H, CURB_H + b.height, 'wall');
      const { x, z, half, post, clearance, top } = GANTRY;
      for (const a of [x - half, x + half]) this.grid.addBox(a - post, z - post, a + post, z + post, CURB_H, top, 'pillar');
      this.grid.addBox(x - half, z - post, x + half, z + post, clearance, top, 'wall');
      addNarrowsColliders(this.grid);
      addCreekColliders(this.grid);
      addKilnColliders(this.grid);
      addCavernColliders(this.grid);
      addPassWatch(this);
      addWayfindingColliders(this);
      addKestrelBridgeColliders(this.grid);
      this.roadPosts = roadPosts(this);
      const from = this.grid.colliders.length;
      addKestrelSafetyColliders(this.grid, this.roadPosts.kestrel);
      addCrownSafetyColliders(this.grid, this.roadPosts.crown);
      for (let i = from; i < this.grid.colliders.length; i++) {
        const c = this.grid.colliders[i]!;
        if (c.propIndex < 0) continue;
        if (c.circle) this.propColliders[c.propIndex] = i;
        else this.signFaces.set(c.propIndex, c);
      }
      highlineColliders(this, this.grid);
      addKestrelVenueColliders(this.grid);
    }
    if (this.orbit) {
      const r = this.layout.buildings.find(b => b.id === ORBIT_BUILDING)!.tiers[0]!;
      addOrbit(this.grid, this.orbit, r.maxX - r.minX, r.maxZ - r.minZ);
    }
    for (const { frame, stands } of this.eastElm.values()) {
      for (const [kind, x] of stands) {
        const [width, depth, height] = FOOTPRINT[kind];
        this.grid.addPlanBox(frame, mkRect(x - width / 2, 0.13, x + width / 2, 0.13 + depth), CURB_H, CURB_H + height, 'wall');
      }
    }
    this.carport = addCarport(this.layout, this.grid);
    // Keep all prior prop and collider IDs intact.
    if (this.layout.plan.name === 'lakefront') {
      addSouthCove(this.grid);
      addStillhouse(this.grid);
      if (hasSoundline(this.layout)) {
        addFerryColliders(this.grid);
        for (const { post } of HOP_STOPS) this.grid.addCircle(post.x, post.z, 0.19, 0, 3.1, 'pillar');
      }
    }
    if (this.roadPosts) for (let i = this.roadPosts.firstPost; i < this.roadPosts.end; i++) {
      const p = props[i]!;
      this.propColliders[i] = this.grid.addCircle(p.x, p.z, 0.062, p.y - 0.07, p.y + p.h, 'delineator', i, true).id;
    }
    if (this.layout.plan.name === 'lakefront') {
      // A cached layout already has this district's props. Append their colliders in the same order on every world.
      let start = firstWestProp.get(this.layout);
      if (start === undefined) {
        start = props.length;
        firstWestProp.set(this.layout, start);
        addWestSignals(this.layout);
        addWestProps(this.layout);
        this.layout.parking.push(...INLET_PARKING, ...DOWNTOWN_PARKING);
        addSeawallProps(this.layout);
        addWindwardProps(this.layout);
        addSunsetProps(this.layout);
        addAlderProps(this.layout);
        plantPilotRock(this.layout);
      }
      for (let i = start; i < props.length; i++) this.propColliders[i] = this.addPropCollider(props[i]!, i);
      addRivetYard(this.grid);
      addWestBuildings(this.grid);
      addSeawallRails(this.grid);
      addMailColliders(this.grid);
      addWindwardColliders(this.grid);
      addAnchorage(this.grid);
      addSteamClock(this.grid);
      addInletRow(this.grid);
      addHarbourGuides(this.grid);
      addStraitPark(this.grid);
      addSounding(this.grid);
      addPender(this.grid);
      addAlderColliders(this.grid);
      addPilotStation(this.grid);
      addPilotRail(this.grid);
      addMeridianColliders(this.grid);
    }
    addEnergyColliders(this.grid, this.layout.plan.name);
    this.streetFurniture = this.layout.plan.name === 'lakefront' ? streetFurniture(this) : [];
  }

  private buildColliders(): void {
    const g = this.grid;
    const country = this.layout.country;
    // (The dome over the bowl has its own solids.)
    const dome = this.layout.sights.some((s) => s.id === 'dome');
    for (const b of this.layout.buildings.slice(0, country.firstBuilding)) if (!dome || b.special !== 'stadium') this.addBuilding(b);
    for (const gar of this.layout.garages.slice(0, country.firstGarage)) this.addGarage(gar);
    const parapets = this.layout.parapets;
    const props = this.layout.props;
    for (const r of parapets.slice(0, country.firstParapet)) g.addPlanBox(r.frame, r, CURB_H, CURB_H + PARAPET_H, 'wall');
    for (let i = 0; i < country.firstProp; i++) this.propColliders[i] = this.addPropCollider(props[i]!, i);
    // The rises' sight cores, buried out of reach of anything on the ground (world/terrain.ts), the letters of the hill
    // sign and the parapet of the lookout at Azur Point.
    for (const c of terrainCores(this.layout.rises)) g.addBox(c.minX, c.minZ, c.maxX, c.maxZ, -1, c.y1, 'terrain');
    for (const l of hillSignLetters(this.layout.rises)) for (const b of l.solids) g.addBox(b.minX, b.minZ, b.maxX, b.maxZ, b.y0, b.y1, 'wall');
    for (const rail of lookoutRails(this.layout)) g.addBox(rail.minX, rail.minZ, rail.maxX, rail.maxZ, rail.y, rail.y + PARAPET_H, 'wall');
    for (const a of this.layout.attractions) {
      for (const s of a.solids) {
        const r = s.rect;
        const c = rectCentre(a.frame, r);
        if (s.round) g.addCircle(c.x, c.z, (r.maxX - r.minX) / 2, s.y0, s.y1, s.tag);
        else g.addPlanBox(a.frame, r, s.y0, s.y1, s.tag);
      }
    }
    // After every prop, so each older collider keeps its id.
    for (const s of this.layout.offshore.solids) g.addBox(s.minX, s.minZ, s.maxX, s.maxZ, s.y0, s.y1, 'wall');
    // AzurLink: its pylons from below the swimmers' band up to the beam, and its stations. The beam is drawn only, and
    // the pylons stop boats and swimmers but not sight, shots or the camera (like the fountain's basin), so the line leaves
    // what the police and the helicopter see, and where traffic streams in out of sight, as they were.
    const m = this.layout.monorail;
    for (const p of m.pylons) g.addCircle(p.x, p.z, 0.9, WATER_Y - 1.5, m.beamY, 'rock');
    for (const s of m.stations) {
      g.addPlanBox(s.frame, s.tower, 0, TOWER_H, 'building');
      for (const r of s.platform) g.addPlanBox(s.frame, r, m.beamY - PLATFORM_SLAB, m.beamY, 'building');
    }
    // Les Collines County's (world/country), after every older collider so each keeps its id: the bridge's parapets and its
    // arch's portal posts, and the county's props.
    for (const r of parapets.slice(country.firstParapet)) g.addPlanBox(r.frame, r, CURB_H, CURB_H + PARAPET_H, 'wall');
    for (const a of [BRIDGE_ARCH, ...this.layout.arches]) for (const x of [a.x0, a.x1]) for (const z of a.ribs) g.addCircle(worldX(a.frame, x, z), worldZ(a.frame, x, z), a.post, WATER_Y - 1.5, a.postTop, 'pillar');
    for (let i = country.firstProp; i < this.layout.firstQuaySignal; i++) this.propColliders[i] = this.addPropCollider(props[i]!, i);
    // Its rises' sight cores, and Lookout Point's parapet and fire lookout tower on Coyote Ridge (world/country/hills.ts).
    for (const c of countyCores(country)) g.addBox(c.minX, c.minZ, c.maxX, c.maxZ, -1, c.y1, 'terrain');
    const top = countryGround(country, LOOKOUT.tower.x, LOOKOUT.tower.z);
    const q = LOOKOUT.parapet;
    g.addBox(q.minX, q.minZ, q.maxX, q.maxZ, top, top + PARAPET_H, 'wall');
    const t = LOOKOUT.tower;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.addCircle(t.x + sx * t.half, t.z + sz * t.half, t.post, top, top + t.cab, 'pillar');
    g.addBox(t.x - t.half - 0.3, t.z - t.half - 0.3, t.x + t.half + 0.3, t.z + t.half + 0.3, top + t.cab, top + t.top, 'wall');
    // Its buildings, the farms' farmhouses then Dry Creek's stores, the farms' barns and hedgerows (world/country/farms.ts),
    // and the places' and the oddities' solids (world/country/places.ts, oddities.ts).
    for (const b of this.layout.buildings.slice(country.firstBuilding)) this.addBuilding(b);
    for (const gar of this.layout.garages.slice(country.firstGarage)) this.addGarage(gar);
    for (const h of country.farms.hedges) g.addBox(h.minX, h.minZ, h.maxX, h.maxZ, 0, HEDGE_H, 'hedge');
    // The places', then Lake Collines's and Pinewood's (world/country/lakeland.ts), the valley's farms' (their hedgerows, then their
    // barrels, bales and ruin: valley.ts) and the oddities' (oddities.ts), each in the order its pass ran.
    const solid = (s: AttractionSolid): void => {
      const r = s.rect;
      if (s.round) g.addCircle((r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2, (r.maxX - r.minX) / 2, s.y0, s.y1, s.tag);
      else g.addBox(r.minX, r.minZ, r.maxX, r.maxZ, s.y0, s.y1, s.tag);
    };
    for (const s of [...country.places.solids, ...country.lakeland.solids]) solid(s);
    for (const h of country.valley.hedges) g.addBox(h.minX, h.minZ, h.maxX, h.maxZ, 0, HEDGE_H, 'hedge');
    for (const s of [...country.valley.solids, ...country.oddities.solids, ...country.shoreThings.solids]) solid(s);
    for (const s of marketStalls(this.layout.plan)) for (const [r, h] of STALL) g.addPlanBox(frameAt(0, 0, s.x, s.z, s.rot), r, 0, h, 'wall');
    // The signals on the drowned cells' corners (layout.ts drown), after every older collider.
    for (let i = this.layout.firstQuaySignal; i < this.layout.firstDockFence; i++) this.propColliders[i] = this.addPropCollider(props[i]!, i);
    // The shops' rooms (shops.ts), after every older collider: the ground floor of their buildings round them, and what is in them.
    for (const [id, rooms] of this.placesByBuilding()) {
      const b = this.layout.buildings.find((o) => o.id === id)!;
      for (const r of carve(b.tiers[0]!, rooms)) g.addPlanBox(b.frame, r, 0, Math.max(...rooms.map((p) => p.ceiling)), 'building');
    }
    for (const p of this.places.list) addPlace(g, p);
    // The bank's, after the shops'.
    const { bank } = this.places;
    if (bank) {
      const b = this.layout.buildings.find((o) => o.id === bank.spec.building)!;
      for (const r of carve(b.tiers[0]!, [bank])) g.addPlanBox(b.frame, r, 0, bank.ceiling, 'building');
      this.bankLocks = addBank(g, bank);
    }
    // The player's flat, after the bank.
    const { home } = this.places;
    if (home) {
      const b = this.layout.buildings.find((o) => o.id === home.spec.building)!;
      for (const r of carve(b.tiers[0]!, [home])) g.addPlanBox(b.frame, r, 0, home.ceiling, 'building');
      addPlace(g, home);
    }
    // The beds and hedges on the blocks' wedges (wedges.ts), on a plan that bends.
    for (const s of wedgeSolids(this.layout)) g.addPlanBox(s.rect.frame, s.rect, CURB_H, s.y1, s.tag);
    // The dumpsters in the yards of a bent block's rows (backs.ts).
    for (const d of dumpsters(this.layout)) g.addPlanBox(d.rect.frame, d.rect, CURB_H, d.y1, 'rock');
    // The distillery's chimney, bollards and barrels.
    const old = this.layout.distillery;
    if (old) {
      const post = (x: number, z: number, r: number, h: number, tag: ColliderTag) => {
        const p = toWorld(old.frame, x, z);
        g.addCircle(p.x, p.z, r, CURB_H, CURB_H + h, tag);
      };
      post(old.chimney.x, old.chimney.z, CHIMNEY.r + 0.15, CHIMNEY.high, 'building');
      for (const [x, z] of old.bollards) post(x, z, BOLLARD.r, BOLLARD.h, 'rock');
      for (const [x, z] of old.barrels) post(x, z, BARREL.r, BARREL.h, 'rock');
    }
    // The landmarks (sights.ts).
    for (const { solids } of this.layout.sights) {
      for (const { frame, rect: r, round, y0, y1, tag } of solids) {
        if (round) g.addCircle(frame.x, frame.z, r.maxX, y0, y1, tag);
        else g.addPlanBox(frame, r, y0, y1, tag);
      }
    }
    // The boulders under Azur Point's bluffs.
    for (const b of bluffsOf(this.layout)?.boulders() ?? []) g.addCircle(b.x, b.z, b.r, WATER_Y - 0.5, WATER_Y + b.r * 1.2, 'rock');
  }

  private placesByBuilding(): Map<number, Place[]> {
    const out = new Map<number, Place[]>();
    for (const p of this.places.list) out.set(p.spec.building, [...(out.get(p.spec.building) ?? []), p]);
    return out;
  }

  /** A box for each tier; that of the ground floor starts over the ceiling of the shops' rooms in it. */
  private addBuilding(b: Building): void {
    const rooms = this.places.rooms.filter((p) => p.spec.building === b.id);
    const ceiling = this.orbit && b.id === ORBIT_BUILDING ? ORBIT_TOP : Math.max(0, ...rooms.map(p => p.ceiling));
    b.tiers.forEach((t, i) => this.grid.addPlanBox(b.frame, t, i > 0 ? t.y0 : ceiling, t.y1, 'building'));
  }

  private addGarage(gar: Garage): void {
    const g = this.grid;
    for (const w of gar.walls) g.addPlanBox(gar.frame, w, 0, gar.height, 'wall');
    // The roof hides the bay from the helicopter and stops shots and the camera from above. It is no
    // obstacle on the way in: cars and people collide only with what overlaps their own height.
    const r = gar.rect;
    g.addPlanBox(gar.frame, insetRect(r, -GARAGE_EAVE), gar.height, gar.height + GARAGE_ROOF, 'wall');
  }

  /**
   * A prop's box, `hw` by `hd` m either side of its middle once it is turned to the nearest quarter turn; on a plan that
   * bends, turned by the rest of its turn too.
   */
  private addPropBox(p: Prop, hw: number, hd: number, y1: number, tag: ColliderTag, i = -1, breakable = false): number {
    const rest = this.layout.shape ? p.rot - Math.round(p.rot / (Math.PI / 2)) * (Math.PI / 2) : 0;
    const f = Math.abs(rest) < 1e-6 ? IDENTITY : frameAt(p.x, p.z, p.x, p.z, rest);
    return this.grid.addPlanBox(f, mkRect(p.x - hw, p.z - hd, p.x + hw, p.z + hd), p.y, y1, tag, i, breakable).id;
  }

  private addPropCollider(p: Prop, i: number): number {
    const g = this.grid;
    const s = p.scale;
    switch (p.kind) {
      case 'lamp':
        return g.addCircle(p.x, p.z, 0.17, p.y, p.y + 6.5, 'lamp', i, true).id;
      // (As a lamp post, but as tall as it is.)
      case 'wirePole':
        return g.addCircle(p.x, p.z, 0.17, p.y, p.y + WIRE_POLE_H, 'lamp', i, true).id;
      // Its back pane: the roof hangs on that, open to the road and at both ends.
      case 'tramShelter': {
        const along = Math.abs(Math.sin(p.rot)) > Math.SQRT1_2;
        return this.addPropBox(p, along ? 0.06 : SHELTER.half, along ? SHELTER.half : 0.06, p.y + SHELTER.h, 'bench', i);
      }
      case 'signal':
        return g.addCircle(p.x, p.z, 0.2, p.y, p.y + 5.5, 'signal', i, true).id;
      case 'tree':
        return g.addCircle(p.x, p.z, 0.32 * s, p.y, p.y + 7 * s, 'tree', i, true).id;
      case 'palm':
        return g.addCircle(p.x, p.z, 0.3 * s, p.y, p.y + 9 * s, 'palm', i, true).id;
      case 'hydrant':
        return g.addCircle(p.x, p.z, 0.22, p.y, p.y + 0.8, 'hydrant', i, true).id;
      case 'bin':
        return g.addCircle(p.x, p.z, 0.32, p.y, p.y + 1.1, 'bin', i, true).id;
      case 'bench': {
        const along = Math.abs(Math.sin(p.rot)) > 0.7; // facing E/W => bench extends along Z
        const hw = along ? 0.35 : 0.95;
        const hd = along ? 0.95 : 0.35;
        return this.addPropBox(p, hw, hd, p.y + 0.9, 'bench', i, true);
      }
      case 'fountain':
        return g.addCircle(p.x, p.z, 3.3, p.y, p.y + 1.3, 'rock').id;
      case 'container':
        return this.addPropBox(p, p.w / 2, p.d / 2, p.y + p.h, 'container');
      case 'lighthouse':
        return g.addCircle(p.x, p.z, 3.6, p.y, p.y + 26, 'pillar').id;
      case 'turbine':
        // The tower from below the swimmers' band (on land, from its foundation) up past the nacelle: boats, shots, the
        // camera and sight stop at it.
        return g.addCircle(p.x, p.z, TURBINE_BASE, p.y > WATER_Y ? p.y - 1 : WATER_Y - 1.5, p.y + 72, 'pillar').id;
      case 'crane': {
        // Four legs of a gantry crane spanning 12 m x 10 m.
        for (const [lx, lz] of [[-6, -5], [6, -5], [-6, 5], [6, 5]] as const) g.addPlanBox(frameAt(p.x, p.z, p.x, p.z, p.rot), mkRect(p.x + lx - 0.6, p.z + lz - 0.6, p.x + lx + 0.6, p.z + lz + 0.6), 0, 30, 'pillar');
        return -1;
      }
      case 'ferris': {
        // Nothing of the wheel comes near the deck: the gondolas pass 3.9 m over it, and the legs stand in the sea on either
        // side. A post round each leg where it meets the water, from below the swimmers' collision band up to the deck.
        const out = FERRIS_LEG_X * (1 + (p.y - WATER_Y) / FERRIS_HUB);
        const cos = Math.cos(p.rot);
        const sin = Math.sin(p.rot);
        let id = -1;
        for (const lx of [-out, out]) {
          for (const lz of [-FERRIS_LEG_Z, FERRIS_LEG_Z]) id = g.addCircle(p.x + lx * cos + lz * sin, p.z - lx * sin + lz * cos, 0.45, WATER_Y - 1.5, p.y, 'pillar').id;
        }
        return id;
      }
      case 'billboard': {
        // Posts under the rendered legs (render/props.ts buildBillboard, local x = +-4.5).
        const along = Math.abs(Math.sin(p.rot)) > 0.7;
        const ox = this.layout.shape ? 4.5 * Math.cos(p.rot) : along ? 0 : 4.5;
        const oz = this.layout.shape ? -4.5 * Math.sin(p.rot) : along ? 4.5 : 0;
        g.addCircle(p.x - ox, p.z - oz, 0.35, p.y, p.y + 9, 'pillar');
        return g.addCircle(p.x + ox, p.z + oz, 0.35, p.y, p.y + 9, 'pillar').id;
      }
      case 'boat': {
        // The hull up to its deck, from below the swimmers' collision band, and the cabin on top: two
        // boxes rather than one up to the cabin roof, which would stand an invisible wall over the low
        // deck. Both are solid for sight, so shots, the camera and line of sight stop at a moored boat.
        this.addBoatBox(p, BOAT_HULL, WATER_Y - 1.5, p.y + BOAT_DECK);
        return this.addBoatBox(p, BOAT_CABIN, p.y + BOAT_DECK, p.y + BOAT_ROOF).id;
      }
      case 'corn':
        // Not solid for sight (isSolidForSight): the police lose a target in the rows by the cover rule (coverAt).
        return this.addPropBox(p, p.w / 2, p.d / 2, p.y + p.h, 'crop', i, true);
      case 'pumpkin':
        return g.addCircle(p.x, p.z, 0.45 * s, p.y, p.y + 0.6 * s, 'bin', i, true).id;
      case 'headstone':
        return this.addPropBox(p, p.w / 2, p.d / 2, p.y + p.h, 'bench', i, !this.epitaphStones.has(i));
      case 'cypress':
        return g.addCircle(p.x, p.z, 0.3 * s, p.y, p.y + 9 * s, 'tree', i, true).id;
      case 'pine':
        return g.addCircle(p.x, p.z, 0.3 * s, p.y, p.y + 12 * s, 'tree', i, true).id;
      case 'silo':
      case 'grainbin':
        return g.addCircle(p.x, p.z, p.w / 2, p.y, p.y + p.h, 'pillar').id;
      case 'windpump':
        // The tower's legs, and the stock tank beside it (low, so no hiding place).
        g.addCircle(p.x + STOCK_TANK.dx, p.z, STOCK_TANK.r, p.y, p.y + STOCK_TANK.h, 'rock');
        return g.addCircle(p.x, p.z, p.w / 2, p.y, p.y + p.h, 'pillar').id;
      case 'fence':
      case 'chainlink': {
        // A run of post-and-rail or of chain link: it gives way like a bench, and hides nothing.
        const along = Math.abs(Math.sin(p.rot)) > Math.SQRT1_2;
        const hw = along ? p.d / 2 : p.w / 2;
        const hd = along ? p.w / 2 : p.d / 2;
        return this.addPropBox(p, hw, hd, p.y + p.h, 'bench', i, true);
      }
      case 'bale':
        return this.addPropBox(p, p.w / 2, p.d / 2, p.y + p.h, 'container');
      case 'orchardTree':
        return g.addCircle(p.x, p.z, 0.22 * s, p.y, p.y + 4 * s, 'tree', i, true).id;
      case 'propane': {
        const along = Math.abs(Math.sin(p.rot)) > 0.7;
        const hl = PROPANE.len / 2;
        const hr = PROPANE.r;
        return this.addPropBox(p, along ? hr : hl, along ? hl : hr, p.y + p.h, 'container', i, true);
      }
      case 'cow':
        return g.addCircle(p.x, p.z, COW_R * s, p.y, p.y + COW_H * s, 'livestock', i, true).id;
      case 'scarecrow':
        return g.addCircle(p.x, p.z, 0.3, p.y, p.y + 2.2 * s, 'bin', i, true).id;
      case 'stopSign':
        return g.addCircle(p.x, p.z, 0.06, p.y, p.y + 2.6, 'lamp', i, true).id;
      case 'pump':
        return g.addBox(p.x - 0.4, p.z - 0.4, p.x + 0.4, p.z + 0.4, p.y, p.y + 1.9, 'bin', i, true).id;
      case 'speaker':
        return g.addCircle(p.x, p.z, 0.1, p.y, p.y + 1.5, 'lamp', i, true).id;
      case 'roadside':
        return g.addCircle(p.x, p.z, ROADSIDE[p.color]!.w / 2, p.y, p.y + ROADSIDE[p.color]!.h, 'lamp', i, true).id;
      case 'bush':
      default:
        return -1;
    }
  }

  /**
   * A box of a moored boat (`r` in the boat's own frame, as render/props.ts buildBoat draws it) between
   * heights y0 and y1: turned by rot + PI/2 about Y; on the grid, where every boat lies along Z, the world-axis
   * box that makes.
   */
  private addBoatBox(p: Prop, r: { x0: number; x1: number; z0: number; z1: number }, y0: number, y1: number): StaticCollider {
    const a = p.rot + Math.PI / 2;
    if (this.layout.shape) return this.grid.addPlanBox(frameAt(0, 0, p.x, p.z, a), mkRect(r.x0, r.z0, r.x1, r.z1), y0, y1, 'boat');
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const lx of [r.x0, r.x1]) {
      for (const lz of [r.z0, r.z1]) {
        const x = p.x + lx * cos + lz * sin;
        const z = p.z - lx * sin + lz * cos;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      }
    }
    return this.grid.addBox(minX, minZ, maxX, maxZ, y0, y1, 'boat');
  }

  get bounds() {
    return this.layout.bounds;
  }

  /**
   * Terrain height ignoring ramps and decks: the rises (world/terrain.ts) stand on lawns and the headland only. Off the
   * land, a headland's height (the causeway's is the road's), else Les Collines County's ground or the seabed.
   */
  baseGround(x: number, z: number, levelY = -Infinity): number {
    const b = this.layout.bounds;
    const shape = this.layout.shape;
    if (shape && x >= b.landMinX) {
      if (!shape.isLand(x, z)) return headlandAt(this.layout, x, z)?.y ?? countryGround(this.layout.country, x, z);
      const sand = shape.sandAt(x, z);
      if (sand >= 0) return CURB_H - Math.min(1, sand) * SAND_DROP;
      if (this.roads.isOnRoad(x, z)) return 0;
      return CURB_H + riseAt(this.layout.rises, x, z);
    }
    if (x < b.landMinX || z < b.landMinZ || z > b.landMaxZ || x > b.beachEndX) {
      // The cavern grid includes submerged cells behind the northern quay.
      // The built streets and walks stand on top of that sea floor.
      if (this.layout.plan.name === 'lakefront' && onDowntown(x, z)) return cityRoadDistance(x, z) < 5 ? 0 : CURB_H;
      if (rectContains(CAVERN_BOX, x, z) && this.layout.plan.name === 'lakefront') return cavernGround(x, z, levelY);
      if (rectContains(CROWN_BOX, x, z) && this.layout.plan.name === 'lakefront') {
        if (rectContains(GROTTO_BOX, x, z)) return grottoGround(x, z, levelY);
        const y = crownGround(x, z);
        return x < this.layout.country.bounds.minX ? y : Math.max(y, countryGround(this.layout.country, x, z));
      }
      if (x <= KESTREL_BOX.maxX && z <= KESTREL_BOX.maxZ && this.layout.plan.name === 'lakefront') return kestrelGround(x, z);
      if (x <= RAVEN_BOX.maxX && z < RAVEN_BOX.maxZ && this.layout.plan.name === 'lakefront') return ravenGround(x, z);
      if (rectContains(PILOT_BOX, x, z) && this.layout.plan.name === 'lakefront') return pilotGround(x, z);
      if (onWestCity(x, z) && this.layout.plan.name === 'lakefront') return onWestStreet(x, z) ? 0 : CURB_H;
      if (x < -3710 && z > BEACH_NORTH && z < BEACH_SOUTH && this.layout.plan.name === 'lakefront') return alderGround(x, z);
      const h = headlandAt(this.layout, x, z);
      if (onInlet(x, z) && this.layout.plan.name === 'lakefront') return inletPavement(x, z) ? CURB_H : 0;
      return h ? h.y + riseAt(this.layout.rises, x, z) : countryGround(this.layout.country, x, z);
    }
    if (waterAt(this.layout, x, z)) return SEABED_Y;
    if (x >= b.beachStartX) return sandHeight(b, x);
    if (this.roads.isOnRoad(x, z)) return 0;
    return CURB_H + riseAt(this.layout.rises, x, z);
  }

  /** Highest surface at (x, z). Below a high bridge's slab, follow the channel underneath. */
  groundHeight(x: number, z: number, levelY = Infinity): number {
    if (onMeridianDeck(x, z, levelY) && this.layout.plan.name === 'lakefront') return MERIDIAN.y;
    if (rectContains(ANCHORAGE_BOX, x, z) && this.layout.plan.name === 'lakefront') {
      const deck = shipDeck(x, z);
      if (deck !== undefined) return deck;
    }
    const base = this.baseGround(x, z, levelY);
    const s = this.surfaces;
    const cx = Math.floor((x - s.minX) / SURFACE_CELL);
    const cz = Math.floor((z - s.minZ) / SURFACE_CELL);
    // Also false for NaN.
    if (!(cx >= 0 && cx < s.nx && cz >= 0 && cz < s.nz)) return base;
    const c = cz * s.nx + cx;
    let h = base;
    const decks = this.layout.decks;
    for (let i = s.deckStart[c]!, end = s.deckStart[c + 1]!; i < end; i++) {
      const d = decks[s.deckIndex[i]!]!;
      if (d.name === NARROWS) {
        if (!rectContains(d.rect, x, z)) continue;
        const rise = narrowsRise(x);
        if (x > CHANNEL.minX && x < CHANNEL.maxX && levelY < rise - SLAB) continue;
        h = Math.max(h, d.y + rise);
      } else if (d.name === CREEK_BRIDGE) {
        if (!rectContains(d.rect, x, z)) continue;
        const road = creekHeight(z);
        if (z > CREEK_CHANNEL.minZ && z < CREEK_CHANNEL.maxZ && levelY < road - CREEK_SLAB) continue;
        h = Math.max(h, d.y + road);
      } else if (d.name === KESTREL_BRIDGE) {
        if (!rectContains(d.rect, x, z)) continue;
        const road = bridgeHeight(z);
        if (z > BRIDGE_CHANNEL.minZ && z < BRIDGE_CHANNEL.maxZ && levelY < road - BRIDGE_SLAB) continue;
        h = Math.max(h, d.y + road);
      } else if (d.name === FALLS_BRIDGE) {
        h = Math.max(h, fallsFloor(x, z, levelY));
      } else if (d.y > h && inPlanRect(d.frame, d.rect, x, z)) h = d.y;
    }
    const ramps = this.layout.ramps;
    for (let i = s.rampStart[c]!, end = s.rampStart[c + 1]!; i < end; i++) {
      const rh = rampHeight(ramps[s.rampIndex[i]!]!, x, z);
      if (rh > 0) {
        const top = base + rh;
        if (top > h) h = top;
      }
    }
    for (const s of this.layout.sights) h = Math.max(h, sightFloor(s, x, z));
    if (this.orbit && Math.abs(x - this.orbit.x) < 14 && inPlanRect(this.orbit, STAGE, x, z)) h = CURB_H + RISER;
    return Math.max(h, this.places.floorAt(x, z));
  }

  /** The way down and the slope where the ground at (x, z) is too steep to stand on (a bluff's face, world/bluffs.ts); null everywhere else. */
  slideAt(x: number, z: number, levelY = Infinity): { x: number; z: number; slope: number } | null {
    if (rectContains(PILOT_BOX, x, z) && this.layout.plan.name === 'lakefront') return pilotSlide(x, z);
    if (x <= KESTREL_BOX.maxX && z <= KESTREL_BOX.maxZ && this.layout.plan.name === 'lakefront') return kestrelSlide(x, z);
    if (rectContains(CAVERN_BOX, x, z) && this.layout.plan.name === 'lakefront') return cavernSlide(x, z, levelY);
    if (rectContains(GROTTO_BOX, x, z) && levelY < 21 && this.layout.plan.name === 'lakefront') return grottoSlide(x, z, levelY);
    if (rectContains(CROWN_BOX, x, z) && this.layout.plan.name === 'lakefront' && crownGround(x, z) >= 0) {
      // The east approach crosses a steep bank just under the road. Sample
      // the slope of the surface we stand on, as on the falls footbridge.
      if (rectContains(NARROWS_SPAN, x, z) || fallsFloor(x, z, levelY) > -Infinity) return null;
      return crownSlide(x, z);
    }
    return this.layout.plan.bluffs ? slideAt(this.layout.rises, x, z) : null;
  }

  /** Positive when the point is under water by that many metres. */
  waterDepth(x: number, z: number, levelY?: number): number {
    return WATER_Y - this.groundHeight(x, z, levelY);
  }

  isOnRoad(x: number, z: number): boolean {
    if (x >= CROWN_WEST && x <= CROWN_EAST && z <= CROWN_BOX.maxZ && this.layout.plan.name === 'lakefront') return crownProjection(x, z).d <= CROWN_HALF;
    if (x <= KESTREL_BOX.maxX && z <= BRIDGE_BOX.maxZ && this.layout.plan.name === 'lakefront') {
      if (rectContains(BRIDGE_BOX, x, z)) return Math.abs(x + 3480) <= KESTREL_HALF;
      if (rectContains(KESTREL_BOX, x, z)) return kestrelRoadEdge(x, z) <= 0;
    }
    return this.roads.isOnRoad(x, z);
  }

  /**
   * Whether (x, z) is in cover, where the police see a target only up close (wanted.ts): an attraction's (the corn maze,
   * the barn), or the county farms' tall crops and barns, and the ranch's barn.
   */
  coverAt(x: number, z: number): boolean {
    for (const a of this.layout.attractions) for (const r of a.cover) if (inPlanRect(a.frame, r, x, z)) return true;
    return inFarmCover(this.layout.country.farms, x, z) || this.layout.country.valley.cover.some((r) => rectContains(r, x, z));
  }

  /** Whether (x, z) is in a field of tall crops (corn, sunflowers), which drags at a car (vehiclePhysics.ts). */
  cropAt(x: number, z: number): boolean {
    return inTallCrop(this.layout.country.farms, x, z);
  }

  zoneName(x: number, z: number): string {
    const l = this.layout;
    for (const d of l.decks) if (inPlanRect(d.frame, d.rect, x, z)) return d.name;
    if (onEastElm(l, x, z) || this.orbit && inOrbit(this.orbit, x, z)) return EAST_ELM;
    if (rectContains(CAVERN_BOX, x, z) && l.plan.name === 'lakefront' && cavernGround(x, z) > Math.max(WATER_Y, ravenGround(x, z))) return CROWN;
    if (rectContains(CROWN_BOX, x, z) && l.plan.name === 'lakefront' && (x < -2300 || crownGround(x, z) > 0)) {
      if (this.baseGround(x, z) > WATER_Y || rectContains(OPAL_BASIN, x, z)) return CROWN;
    }
    const west = harbourZone(l, x, z);
    if (west) return west;
    const b = l.bounds;
    if (l.shape && x >= b.landMinX) {
      const head = headlandAt(l, x, z);
      if (head) return head.name;
      if (!l.shape.isLand(x, z)) return waterAt(l, x, z)?.name ?? this.countyZone(x, z);
      return l.shape.isEast(x, z) ? 'Sable Beach' : this.blockNear(x, z).zone;
    }
    if (x < b.landMinX || z < b.landMinZ || z > b.landMaxZ || x > b.beachEndX) return headlandAt(l, x, z)?.name ?? this.countyZone(x, z);
    const water = waterAt(l, x, z);
    if (water) return water.name;
    if (x > b.cityMaxX) return 'Sable Beach';
    return this.blockNear(x, z).zone;
  }

  /**
   * Off the land and its headlands: a plot of Les Collines County, the valley west of Coyote Ridge (Les Collines Valley) or the
   * county on its land and beaches, Lake Collines over the lake's water, else the bay.
   */
  private countyZone(x: number, z: number): string {
    const country = this.layout.country;
    // The dispatcher, the newsdesk and the fares speak every zone's name: the islands off the harbour are the bay's until theirs are recorded.
    if (country.isles && rectContains(country.isles, x, z)) return OPEN_SEA.name;
    const plot = plotAt(country, x, z);
    if (countryGround(country, x, z) > WATER_Y) return plot?.name ?? (inValley(x, z) ? VALLEY_NAME : COUNTY_NAME);
    if (plot?.id === 'lake') return plot.name;
    if (this.layout.plan.name === 'lakefront') return harbourWater(x, z) ?? OPEN_SEA.name;
    return OPEN_SEA.name;
  }

  /** The block on the cell under (x, z), or by a sea cell the nearest block. */
  blockNear(x: number, z: number): Block {
    const l = this.layout;
    const at = l.shape?.cellNear(x, z);
    const block = at !== undefined ? l.cells[at]! : cellBlock(l, lineSegment(l.vLines, x), lineSegment(l.hLines, z));
    if (block) return block;
    let best = l.blocks[0]!;
    let bd = Infinity;
    for (const b of l.blocks) {
      const d = Math.hypot(Math.max(b.rect.minX - x, x - b.rect.maxX, 0), Math.max(b.rect.minZ - z, z - b.rect.maxZ, 0));
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  }

  /**
   * True when a circle at ground level overlaps no solid static collider and is not deep water (or, with
   * allowWater, a body floating there in deep water overlaps none: a moored boat's hull blocks it). A shop's room is
   * free only to those already in one (`indoors`): nothing is put there for want of room in the street.
   */
  isFree(x: number, z: number, r: number, allowWater = false, indoors = false): boolean {
    return this.freeGround(x, z, r, allowWater, indoors) !== null;
  }

  /** The ground sampled by isFree, or null for a blocked spot. Pass levelY to stay on the same side of an overhead deck. */
  freeGround(x: number, z: number, r: number, allowWater = false, indoors = false, levelY = allowWater ? WATER_Y : Infinity): number | null {
    // NaN fails every bounds test below and would come out free.
    if (!Number.isFinite(x + z + r)) return null;
    if (!indoors && this.places.containing(x, z, r)) return null;
    const b = this.layout.bounds;
    if (x < b.worldMinX + 1 || x > b.worldMaxX - 1 || z < b.worldMinZ + 1 || z > b.worldMaxZ - 1) return null;
    const ground = this.groundHeight(x, z, levelY);
    const depth = WATER_Y - ground;
    if (!allowWater && depth > 0.3) return null;
    const y = depth > SWIM_DEPTH ? WATER_Y - FLOAT_FEET : ground;
    let free = true;
    this.grid.query(x - r, z - r, x + r, z + r, (c) => {
      if (!free) return;
      if (c.y0 > y + 1.8 || c.y1 < y + 0.2) return;
      if (c.circle) {
        if ((c.cx - x) ** 2 + (c.cz - z) ** 2 < (c.r + r) ** 2) free = false;
      } else if (circleVsBox(x, z, r, c, this.contact)) {
        free = false;
      }
    });
    return free ? ground : null;
  }

  /** Searches outward in rings for a free spot near (x, z). */
  findFreeSpot(x: number, z: number, r: number, maxRadius = 30, allowWater = false): { x: number; z: number } | null {
    if (!Number.isFinite(x + z)) return null;
    const indoors = !!this.places.containing(x, z);
    if (this.isFree(x, z, r, allowWater, indoors)) return { x, z };
    for (let ring = 1; ring * 1.5 <= maxRadius; ring++) {
      const rad = ring * 1.5;
      const steps = Math.max(8, Math.round(rad * 4));
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2;
        const px = x + Math.cos(a) * rad;
        const pz = z + Math.sin(a) * rad;
        if (this.isFree(px, pz, r, allowWater, indoors)) return { x: px, z: pz };
      }
    }
    return null;
  }

  /** Marks a breakable prop as broken. Returns the prop index or -1. */
  breakCollider(c: StaticCollider): number {
    if (!c.breakable || c.broken) return -1;
    c.broken = true;
    const face = this.signFaces.get(c.propIndex);
    if (face) {
      face.broken = true;
      this.grid.colliders[this.propColliders[c.propIndex]!]!.broken = true;
    }
    return c.propIndex;
  }

  /** Stands prop `i` up again: undoes its breakCollider. */
  mendProp(i: number): void {
    for (const c of [this.grid.colliders[this.propColliders[i]!], this.signFaces.get(i)]) if (c) c.broken = false;
  }

  /** Restores every broken prop, and opens the shops (new game). */
  resetBroken(): void {
    for (const c of this.grid.colliders) c.broken = c.tag === 'door';
  }

  /** Stands every broken prop of `kind` up again (the cows at dawn, sim/farms.ts); their indices, ascending. */
  restoreProps(kind: PropKind): number[] {
    const out: number[] = [];
    for (const c of this.grid.colliders) {
      if (!c.broken || c.propIndex < 0 || this.layout.props[c.propIndex]!.kind !== kind) continue;
      c.broken = false;
      if (this.propColliders[c.propIndex] === c.id) out.push(c.propIndex);
    }
    return out.sort((a, b) => a - b);
  }

  /**
   * True when no sight-blocking collider stands between the two points and no rise (world/terrain.ts), the city's or Las
   * Collines County's, comes between them.
   */
  lineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    return this.grid.lineOfSight(ax, ay, az, bx, by, bz, this.scratchHit) && this.riseRay(ax, ay, az, bx - ax, by - ay, bz - az, 0, 1) < 0;
  }

  /**
   * Where the ray o + t d, for t from t0 to t1, first runs under the ground of a rise, the city's (on the curb) or Las
   * Collines County's (on the county's own ground, the beach's where the ridge runs out over it); -1 when it stays over them.
   */
  riseRay(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t0: number, t1: number): number {
    const city = riseRay(this.layout.rises, ox, oy, oz, dx, dy, dz, t0, t1);
    const county = riseRay(this.layout.country.rises, ox, oy, oz, dx, dy, dz, t0, city >= 0 ? city : t1, this.countyFloor);
    const mainland = county >= 0 ? county : city;
    if (this.layout.plan.name !== 'lakefront') return mainland;
    const island = pilotRay(ox, oy, oz, dx, dy, dz, t0, mainland >= 0 ? mainland : t1);
    const hit = island >= 0 ? island : mainland;
    const peak = kestrelRay(ox, oy, oz, dx, dy, dz, t0, hit >= 0 ? hit : t1);
    const first = peak >= 0 ? peak : hit;
    const range = grottoRay(ox, oy, oz, dx, dy, dz, t0, first >= 0 ? first : t1, true);
    const last = range >= 0 ? range : first;
    const vault = cavernRay(ox, oy, oz, dx, dy, dz, t0, last >= 0 ? last : t1);
    return vault >= 0 ? vault : last;
  }

  /**
   * The district at (x, z): a city block's district (roads and the promenades take the nearest block's),
   * 'beach' east of the city down to the waterline, 'country' west of the city's land (the causeway and Les Collines
   * County) and 'sea' over water (decks included).
   */
  districtAt(x: number, z: number, levelY = -Infinity): District | 'beach' | 'sea' {
    if (!Number.isFinite(x) || !Number.isFinite(z) || this.baseGround(x, z, levelY) < WATER_Y) return 'sea';
    const l = this.layout;
    if (l.shape ? l.shape.isEast(x, z) : x > l.bounds.cityMaxX) return 'beach';
    if (x < l.bounds.landMinX) return 'country';
    return this.blockNear(x, z).district;
  }
}

/** Side of a groundHeight grid cell (m). */
const SURFACE_CELL = 16;
/** Bounds are widened by this much (m) so float rounding at an edge can never leave a deck or ramp out of a cell. */
const SURFACE_PAD = 0.05;

/**
 * Decks and ramps listed per cell of a uniform grid over their joint bounds (compressed rows: the indices of cell c are
 * index[start[c] .. start[c + 1]]), in their layout order.
 */
interface SurfaceGrid {
  minX: number;
  minZ: number;
  nx: number;
  nz: number;
  deckStart: Int32Array;
  deckIndex: Int32Array;
  rampStart: Int32Array;
  rampIndex: Int32Array;
}

/** The world-axis box round a ramp's footprint. */
function rampBounds(r: Ramp): Rect {
  const ex = (Math.abs(Math.sin(r.heading)) * r.length + Math.abs(Math.cos(r.heading)) * r.width) / 2;
  const ez = (Math.abs(Math.cos(r.heading)) * r.length + Math.abs(Math.sin(r.heading)) * r.width) / 2;
  return { minX: r.x - ex, maxX: r.x + ex, minZ: r.z - ez, maxZ: r.z + ez };
}

function buildSurfaceGrid(decks: readonly Rect[], ramps: readonly Rect[]): SurfaceGrid {
  const all = [...decks, ...ramps];
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const r of all) {
    minX = Math.min(minX, r.minX - SURFACE_PAD);
    minZ = Math.min(minZ, r.minZ - SURFACE_PAD);
    maxX = Math.max(maxX, r.maxX + SURFACE_PAD);
    maxZ = Math.max(maxZ, r.maxZ + SURFACE_PAD);
  }
  if (!all.length) {
    minX = minZ = 0;
    maxX = maxZ = 0;
  }
  const nx = Math.max(1, Math.ceil((maxX - minX) / SURFACE_CELL));
  const nz = Math.max(1, Math.ceil((maxZ - minZ) / SURFACE_CELL));
  const bucket = (rects: readonly Rect[]): { start: Int32Array; index: Int32Array } => {
    const cells: number[][] = Array.from({ length: nx * nz }, () => []);
    rects.forEach((r, i) => {
      const x0 = Math.max(0, Math.floor((r.minX - SURFACE_PAD - minX) / SURFACE_CELL));
      const x1 = Math.min(nx - 1, Math.floor((r.maxX + SURFACE_PAD - minX) / SURFACE_CELL));
      const z0 = Math.max(0, Math.floor((r.minZ - SURFACE_PAD - minZ) / SURFACE_CELL));
      const z1 = Math.min(nz - 1, Math.floor((r.maxZ + SURFACE_PAD - minZ) / SURFACE_CELL));
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) cells[cz * nx + cx]!.push(i);
    });
    const start = new Int32Array(nx * nz + 1);
    for (let c = 0; c < cells.length; c++) start[c + 1] = start[c]! + cells[c]!.length;
    return { start, index: Int32Array.from(cells.flat()) };
  };
  const d = bucket(decks);
  const r = bucket(ramps);
  return { minX, minZ, nx, nz, deckStart: d.start, deckIndex: d.index, rampStart: r.start, rampIndex: r.index };
}

/** Height of a ramp surface above its base at (x, z), or 0 when outside. */
export function rampHeight(r: Ramp, x: number, z: number): number {
  const fx = Math.sin(r.heading);
  const fz = Math.cos(r.heading);
  const dx = x - r.x;
  const dz = z - r.z;
  const along = dx * fx + dz * fz;
  const side = dx * fz - dz * fx;
  if (Math.abs(along) > r.length / 2 || Math.abs(side) > r.width / 2) return 0;
  return (r.height * (along + r.length / 2)) / r.length;
}

/** Index i of the cell between lines i and i + 1 holding v (clamped). */
function lineSegment(lines: readonly { pos: number }[], v: number): number {
  for (let i = 0; i < lines.length - 1; i++) if (v < lines[i + 1]!.pos) return i;
  return lines.length - 2;
}

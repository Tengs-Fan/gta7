// Buildings: facades, storefront frontages, roofs, signs and the night-window shaders.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from '../../core/math';
import { Rng } from '../../core/rng';
import { attractionOf } from '../../world/attractions';
import { backsOf, partyOf, partyWalls } from '../../world/backs';
import { BACK_STEPS, DOOR_H, SIDE_WALL, type Place } from '../../world/shops';
import { CURB_H, SIDEWALK_W } from '../../world/constants';
import { IDENTITY, worldX, worldZ, type Frame } from '../../world/frame';
import {
  SPECIALS, blockOf, hashInts, rectD, rectW,
  type Block, type Building, type FacadeStyle, type Side, type Tier,
} from '../../world/layout';
import { GeoBuilder, hexToRgb, scaleRgb, type RGB, type UvMode } from '../geo';
import { standSpots, toPlan } from '../placed';
import { spatialGeometry, useStaticBounds } from '../spatial';
import { SHADOW_LAYER } from '../vehicleBatches';
import { type WallGap, balconies, facadeRelief, fireEscape, houseShutters, officePiers, trimColors, windowUnits } from '../cityArchitecture';
import { addEastElmLighting } from './eastElm';
import { blueHouse, PORCH } from './blueHouse';
import { mapleLighting } from './mapleCourt';
import { drawLandmark, landmarkTowers } from './landmarks';
import { drawCrown, drawShaft, drawTop, roofOver, towerColors, towerLooks, type TowerDraw, type TowerLook } from './towers';
import { blockLooks, drawBlockTier, drawBlockTop, drawRoofLife, itemsOver, roofSign, type BlockDraw, type BlockLook, type Taken } from './blocks';
import { BEACON_ROOF, COPING_H, PARAPET_H, beaconLamp, billboardFace, drawRooftopItem, parapetThickness, roofBeacons, rooftopItems } from './rooftops';
import { CityLights, type CityHalo, type CityLightClass, type CityPool } from '../lightSprites';
import { frontageSplit } from '../../world/shopFronts';
import { createStorefrontMaterial, frontKey, hasStep, lobbySeed, shopDressing, shopHours, STEP_TOP, storefrontPlan, type AwningStyle } from './storefronts';
import { ALWAYS_OPEN, BANK_HOURS, packHours } from './openHours';
import { PlaceViews } from './placeView';
import { BANK_ATTIC, BANK_FACE, ShopKit, shopGlassMaterial, shopSignMaterial, shopTrimMaterial, withGrime } from './shopKit';
import { lotsOf, type HouseLot } from './houseLots';
import { drawBack } from './backs';
import { joints } from './joints';
import { bar } from './promenade';
import { BLANK_V, blankUv, cornerBoards, houseBuilders, houseFront, houseRoof, masonryMaterial, shingleMaterial } from './houses';
import { GARDEN } from '../../world/gables';
import { LINES } from '../../world/courts';
import { wedgesOf } from '../../world/wedges';
import { drawCourts } from './courts';
import { swingWashing } from './washing';
import { drawDistillery, drawShed, settMaterial } from './distillery';
import { ghostSigns, openEnds } from './ghostSigns';
import { drawGabled, gabledColor, gabledFront, GABLED_SILL, shopLid } from './gables';
import { STREET_TINTS, STREET_WALLS, createStreetFacade, sidingPaint, streetKitReady, streetWallOf } from './streetFacade';
import { DECOR_PROGRAM, NIGHT_HASH, PEAK_OCCUPANCY, createFacadeMaterial, facadeTexturesOf, lampGlow, withBuildingFog, withTrimGlow } from './facadeShader';
import {
  CELLS, CELL_DESIGN, DOOR_OPENING, DOOR_U, FACADE_LOOK, facadeWindowAt, LOBBY_GLASS, FACADE_CELL, FACADE_COLS, FACADE_ROWS, HOUSE_SILL, SHOP_AWNING_TOP, SHOP_FASCIA_FRAC, SHOPS, SWATCHES,
  BANK_STEP_TOP, SIGN_ASPECT, facadeSeed, printAdUv, printsTexture, signUv, letterTexture, roofNameUv, roofNamesTexture, signsTexture, storefrontAtlas, storefrontUv, swatchUv, type DoorOpening,
} from '../textures';
import type { BuildingSign, PlanterSpot } from './shared';
import type { CityView } from './index';

const STYLES: FacadeStyle[] = ['glassBlue', 'glassTeal', 'office', 'brick', 'stucco', 'house', 'warehouse', 'hotel'];

/** Pastel / neutral tints per style (multiplied with the texture). */
const STYLE_TINTS: Record<FacadeStyle, number[]> = {
  glassBlue: [0xffffff, 0xe8f0ff, 0xdfe8f5],
  glassTeal: [0xffffff, 0xe6fff8],
  office: [0xffffff, 0xf3ead8, 0xe6e0d0, 0xd9d4c8],
  brick: [0xffffff, 0xe8d0c0, 0xd6c4b8],
  stucco: [0xffffff, 0xffe9d2, 0xe9f4ff, 0xfff4c9, 0xf5dce8, 0xdff5e1],
  house: [0xfff1dc, 0xffd9c4, 0xd9ecff, 0xfff6b8, 0xe7d2ff, 0xd2f5dc, 0xffffff, 0xf2c9b0],
  warehouse: [0xffffff, 0xd8e2ea, 0xe8e0d0],
  hotel: [0xffffff, 0xfff5e6, 0xeaf6ff],
};

/**
 * Share of windows lit at a time of day: dark by day, busiest in the evening, a few night owls
 * after midnight and early risers before dawn. Piecewise linear over the hours (any value).
 */
export function occupancy(hours: number): number {
  let h = ((hours % 24) + 24) % 24;
  if (h < OCCUPANCY_KEYS[0]![0]) h += 24;
  for (let i = 1; i < OCCUPANCY_KEYS.length; i++) {
    const [h1, v1] = OCCUPANCY_KEYS[i]!;
    if (h <= h1) {
      const [h0, v0] = OCCUPANCY_KEYS[i - 1]!;
      const t = (h - h0) / (h1 - h0);
      // This form is exact at both keys.
      return v0 * (1 - t) + v1 * t;
    }
  }
  return 0;
}

/** [hour, share] keys from 07:30 to 07:30 the next day (hours past midnight run on from 24). */
const OCCUPANCY_KEYS: ReadonlyArray<readonly [number, number]> = [
  [7.5, 0],
  [17, 0],
  [18, PEAK_OCCUPANCY],
  [20, PEAK_OCCUPANCY],
  [27, 0.15],
  [29.5, 0.15],
  [30.5, 0.3],
  [31.5, 0],
];

/** Storefront classes, stored in the integer part of a frontage's aSeed (the fraction is its random seed). */
const FRONT_SHOP = 0;
const FRONT_LOBBY = 1;
const FRONT_HOME = 2;
const FRONT_LAMP = 3;

/**
 * Lobbies stay lit but dim after the evening; houses' windows follow their occupants; loading-bay lamps (and the gun shop)
 * never go out. A shop, and the bank, is lit by its own hours instead (the storefront shader's vSOpen, city/openHours.ts).
 */
const FRONT_FRAG_MAIN = /* glsl */ `
{
  float cls = floor(vSeed);
  float sd = fract(vSeed);
  float on = 1.0;
  // Lobbies are big lit rooms: a little dimmer per square metre than a shop window.
  if (cls < 1.5) on = 0.75 * lobbyDim(uOccupancy);
  else if (cls < 2.5) on = step(sd, uOccupancy * 1.3);
  totalEmissiveRadiance *= on;
}`;

/**
 * The city's fixed night lights as the buildings are laid: lamp lenses go in the trim (`relief`, lit by its glow), their
 * halos and the light they and the lit frontages lay on the ground go to CityLights (High).
 */
export interface NightLights {
  relief: GeoBuilder;
  halos: CityHalo[];
  pools: CityPool[];
}

/** Light on the ground before a lit frontage of each class, at its wall (linear, added). */
const POOL_COLOR: Readonly<Record<Exclude<CityLightClass, 'beacon'>, readonly [number, number, number]>> = {
  shop: [0.3, 0.2, 0.11],
  lobby: [0.2, 0.19, 0.16],
  home: [0.13, 0.085, 0.045],
  lamp: [0.26, 0.17, 0.08],
  porch: [0.28, 0.18, 0.09],
};
/** A beacon's halo: red, 3 m across, pulsing with its lamp. */
const BEACON_HALO = { size: 3, color: [1.9, 0.07, 0.03] as const };

/**
 * A lamp's lens in the trim: one face `w` by `h` m centred at (x, y, z), `out` m out from a wall whose outward normal is
 * (nx, nz) and facing out of it, lit after dark as `glow` says (two triangles: there are about two thousand).
 */
function lampLens(lights: NightLights, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, out: number, glow = lampGlow('lamp')): void {
  const g = lights.relief;
  g.seed = glow;
  // Right as seen from in front of the wall.
  const rx = (nz * w) / 2;
  const rz = (-nx * w) / 2;
  const cx = x + nx * out;
  const cz = z + nz * out;
  g.quad(cx - rx, y - h / 2, cz - rz, cx + rx, y - h / 2, cz + rz, cx + rx, y + h / 2, cz + rz, cx - rx, y + h / 2, cz - rz, [0, 0, 1, 0, 1, 1, 0, 1], [0.9, 0.85, 0.7]);
  g.seed = 0;
}

/** One wall of a ground tier, walked like GeoBuilder.box so the facade UVs stay continuous round the corners. */
interface TierWall {
  side: Side;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Facade u offset of the wall's start (metres round the footprint). */
  u: number;
  /** Distance from the wall to its lot edge. */
  gap: number;
}

const SIDE_INDEX: Record<Side, number> = { N: 0, E: 1, S: 2, W: 3 };
const GUNS = SHOPS.findIndex((s) => s.name === 'GUNS');
const WHITE: RGB = [1, 1, 1];

function linearRgb(hex: number | string): RGB {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

/** A sign over an entrance keeps this far (m) from the ends of its wall. */
const SIGN_MARGIN = 0.4;

/** The SPECIALS entry a special building stands for (none for the stadium and ordinary buildings). */
function specialDef(b: Building, block: Block): (typeof SPECIALS)[number] | undefined {
  const special = b.special;
  return special ? SPECIALS.find((s) => s.kind === special && s.bi === block.bi && s.bj === block.bj) : undefined;
}

/** The door cell of a building's entrance wall, or -1 when its ground floor has no single door (a row of shops, loading bays). */
function entranceCell(b: Building, sideIx: number): number {
  const r = hashInts(b.id, sideIx, 0xd00, 0xf00d) / 4294967296;
  switch (b.ground) {
    case 'lobby':
      return b.special === 'bank' ? CELLS.bank : r < 0.5 ? CELLS.lobbyRevolving : CELLS.lobbyDoors;
    case 'house':
      return r < 0.5 ? CELLS.houseDoorA : CELLS.houseDoorB;
    case 'shops':
      // Every gun shop quad is a barred gun-shop front with its door; the entrance one is placed.
      return b.special === 'gunshop' ? GUNS : -1;
    default:
      return -1;
  }
}

/** The same atlas rectangle with u running the other way. */
function mirrored(uv: readonly [number, number, number, number]): [number, number, number, number] {
  return [uv[2], uv[1], uv[0], uv[3]];
}

/**
 * The buildings' walls laid down as depth alone, before anything is shaded: a few thousand triangles in one draw. The city is
 * drawn in cells far larger than a building, which no order sorts nearest first, so what stands behind a wall would be
 * shaded in full and painted over. Pushed a hair back, so that the walls themselves and what hangs on them still pass.
 */
export function depthFirst(geo: THREE.BufferGeometry): THREE.Mesh {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }));
  m.name = 'walls-depth';
  m.renderOrder = -1;
  m.matrixAutoUpdate = false;
  return m;
}

/** Every texture the building materials sample (facade walls, glass and night masks, the storefront atlases). */
export function buildingTextures(view: CityView): THREE.Texture[] {
  const out = new Set<THREE.Texture>();
  for (const m of [...view.materials.facades.values(), ...view.materials.facadeWalls]) for (const t of facadeTexturesOf(m)) out.add(t);
  const front = view.materials.storefront;
  if (front) for (const t of [front.map, front.emissiveMap, front.userData.interior as THREE.Texture | undefined]) if (t) out.add(t);
  for (const t of view.kitTextures) out.add(t);
  return [...out];
}

/** How many buildings are drawn before the page may draw itself. */
const BUILDINGS_AT_ONCE = 120;

/** Yields now and then: the whole takes a second or two. */
export function* buildBuildings(view: CityView): Generator<void> {
  const layout = view.world.layout;
  const builders = new Map<FacadeStyle, GeoBuilder>();
  for (const s of STYLES) builders.set(s, new GeoBuilder(true, true));
  // The street kit gives a style several walls, each its own batch: the first in `builders`, the rest here.
  const kit = !view.software && streetKitReady();
  const shops = kit ? new ShopKit() : null;
  const walls = new Map<string, GeoBuilder>();
  const builderOf = (b: Building, style: FacadeStyle): GeoBuilder => {
    const k = kit ? streetWallOf(b, style) : 0;
    if (k === 0) return builders.get(style)!;
    const key = `${style}/${k}`;
    if (!walls.has(key)) walls.set(key, new GeoBuilder(true, true));
    return walls.get(key)!;
  };
  const allTints: Record<FacadeStyle, readonly number[]> = kit ? STREET_TINTS : STYLE_TINTS;
  const roofs = new GeoBuilder(true);
  const front = new GeoBuilder(true, true);
  const decor = new GeoBuilder(true);
  // Railings, gratings and glass balustrades (ironwork.ts), with the kit.
  const iron = kit ? new GeoBuilder(true, true) : null;
  // Seeded: the trim's own light after dark (TRIM_GLOW), 0 where it has none.
  const relief = new GeoBuilder(true, true);
  const houses = iron ? houseBuilders(relief, iron) : null;
  const lots = new Map(lotsOf(layout).map((l) => [l.building.id, l]));
  // The rooftop billboards' ads: one draw.
  const prints = new GeoBuilder();
  let ads = 0;
  const rng = new Rng(4242);
  const farmhouses = new Set(layout.country.farms.farmsteads.map((f) => f.house));
  const landmarks = new Map(landmarkTowers(layout).map((l) => [l.id, l]));
  const looks = kit ? towerLooks(layout, new Set(landmarks.keys())) : new Map<number, TowerLook>();
  // The mid-rise blocks' (blocks.ts); a helipad's roof stays as the layout has it.
  const faces = kit ? blockLooks(layout, new Set([...landmarks.keys(), ...layout.buildings.filter((b) => b.roof === 'helipad').map((b) => b.id)]), looks) : new Map<number, BlockLook>();
  const names = new GeoBuilder();
  const atlas = storefrontAtlas();
  const lights: NightLights = { relief, halos: [], pools: [] };
  view.storefronts.clear();
  view.planters.length = 0;
  for (const f of storefrontPlan(layout, view.world.places)) {
    const key = frontKey(f.building, f.side, f.index);
    if (!view.world.eastElm.has(key)) view.storefronts.set(key, f);
  }

  // The low tier's painted facades have no blank wall.
  const party = kit ? partyWalls(layout) : new Map<number, ReadonlySet<Side>>();
  const ends = openEnds(layout, party);
  /** Each building's wall as trim shows it. */
  const tones = new Map<number, RGB>();
  // Everything of a building is laid out in its plan and stood in the world when it is done.
  const standing = (f: Frame, from: { halos: number; pools: number; planters: number }): void => {
    for (const g of [...builders.values(), ...walls.values(), roofs, front, decor, relief, prints, names]) g.stand(f);
    iron?.stand(f);
    houses?.shingles.stand(f);
    houses?.masonry.stand(f);
    shops?.stand(f);
    standSpots(lights.halos, from.halos, f);
    standSpots(lights.pools, from.pools, f);
    standSpots(view.planters, from.planters, f);
  };

  let drawn = 0;
  for (const b of layout.buildings) {
    if (++drawn % BUILDINGS_AT_ONCE === 0) yield;
    // The county's other buildings are drawn by its own code (Dry Creek's stores: town.ts; the valley's winery and ranch house: valley.ts).
    if (b.district === 'country' && !farmhouses.has(b.id)) continue;
    // The Azur Bowl is drawn as a stadium, its name on its cornice (setPieces.ts), over the box the sim makes of it.
    if (b.special === 'stadium') continue;
    const from = { halos: lights.halos.length, pools: lights.pools.length, planters: view.planters.length };
    const gb = builderOf(b, b.style);
    // Per-building seed (k / 1000) for the night windows, so neighbours of one style never match; each tier's walls carry
    // it under their roof's height (facadeSeed).
    const night = (hashInts(b.id, 0x5eed) % 1000) / 1000;
    if (b.gabled && houses && shops) {
      const color = gabledColor(b);
      const brick = blockWall(b);
      tones.set(b.id, [brick[0]! * color[0], brick[1]! * color[1], brick[2]! * color[2]]);
      const t = b.tiers[0]!;
      if (b.gabled.shop) {
        const cell = FACADE_CELL.brick;
        gb.seed = facadeSeed(b.height, night);
        groundTier(view, gb, front, decor, relief, b, blockOf(layout, b)!, t, new Set(b.groundSides), { kind: 'facade', w: cell.w * FACADE_COLS, h: cell.h * FACADE_ROWS, offU: 0, offV: BLANK_V, baseY: t.y0 }, color, b.style, lights, shops, null, new Set());
        shopLid(houses, roofs, b, color);
      } else {
        const { wl, door } = gabledFront(b);
        const [ax, az, bx, bz] = [wl.x0, wl.z0, wl.x0 + wl.ux * wl.len, wl.z0 + wl.uz * wl.len];
        shops.houseDoor({ ax, az, bx, bz, y0: t.y0, y1: t.y1, gap: GARDEN, seed: hashInts(b.id, 0xd0) }, door, GABLED_SILL);
        porch(decor, ax, az, wl.ux, wl.uz, door, t.y0, b, lights, FRONT_HOME + night, true, GABLED_SILL);
      }
      drawGabled(houses, gb, b, color, night, ends.get(b.id));
      standing(b.frame, from);
      continue;
    }
    if (b.shed && houses) {
      tones.set(b.id, blockWall(b));
      drawShed(houses, gb, b);
      standing(b.frame, from);
      continue;
    }
    const cell = FACADE_CELL[b.style];
    const tints = allTints[b.style];
    const tint = hexToRgb(tints[Math.floor(b.tint * tints.length) % tints.length]!);
    const shade = 0.88 + rng.next() * 0.14;
    const paint = kit ? sidingPaint(b) : null;
    const face = faces.get(b.id);
    const plainColor = paint ? scaleRgb(paint, shade) : scaleRgb(tint, shade);
    const color: RGB = face ? [plainColor[0] * face.paint[0], plainColor[1] * face.paint[1], plainColor[2] * face.paint[2]] : plainColor;
    // A downtown glass tower's podium (the lowest of its three tiers, 10-16 m) is in stone with a pier between every
    // bay, so the shaft above reads as a tower standing on a base.
    const podium = (b.style === 'glassBlue' || b.style === 'glassTeal') && b.tiers.length >= 3;
    const podiumTints = allTints[PODIUM_STYLE];
    const podiumColor = scaleRgb(hexToRgb(podiumTints[Math.floor(b.tint * podiumTints.length) % podiumTints.length]!), shade);
    const stuff = kit ? blockWall(b) : null;
    tones.set(b.id, stuff ? [stuff[0]! * color[0], stuff[1]! * color[1], stuff[2]! * color[2]] : wallTone(b, color));
    const offU = Math.floor(rng.next() * FACADE_COLS) / FACADE_COLS;
    const offV = Math.floor(rng.next() * FACADE_ROWS) / FACADE_ROWS;
    // The layout decided which sides get a ground floor (Building.groundSides).
    const block = b.ground !== 'none' ? blockOf(layout, b) : null;
    const street = new Set<Side>(block ? b.groundSides : []);
    // With a ground floor the window grid starts on top of it, on every wall so the rows meet at the corners.
    const baseY = CURB_H + (street.size > 0 ? b.groundH : 0);
    // Hotels run a balcony along every floor of their street walls; a little under half the apartment blocks have one at
    // every other window. Of the special buildings only the Hotel Salgado has them (the hospital, stucco, had them by its
    // hash).
    const balconyEvery = balconyStep(b);
    const escape = hasFireEscape(b);
    const look = looks.get(b.id);
    const blind = partyOf(party, b);
    const tips: Array<readonly [number, number, number]> = [];
    const drawIn = (t: Tier, facade: GeoBuilder): TowerDraw => {
      const glass = b.style === 'glassBlue' || b.style === 'glassTeal';
      const w = kit ? blockWall(b) : [1, 1, 1];
      const tone: RGB = kit ? [w[0]! * color[0], w[1]! * color[1], w[2]! * color[2]] : wallTone(b, color);
      facade.seed = facadeSeed(t.y1, night);
      return {
        facade, trim: relief, roofs, wall: color, cell, night, uv: { kind: 'facade', w: cell.w * FACADE_COLS, h: cell.h * FACADE_ROWS, offU, offV, baseY },
        ...(glass || b.style === 'office' ? towerColors(b.style as 'office', streetWallOf(b)) : { stone: tone, metal: scaleRgb(tone, 0.6), cap: scaleRgb(tone, 1.12) }),
        piers: officePiers(night, Math.round(offU * FACADE_COLS)), roof: roofTone(b),
      };
    };
    let taken: Taken | null = null;
    if (face) shops!.fine.open((b.rect.minX + b.rect.maxX) / 2, (b.rect.minZ + b.rect.maxZ) / 2);
    const drawFace = (t: Tier): BlockDraw => {
      const d = drawIn(t, gb);
      return { ...d, iron: iron!, fine: shops!.fine.near, cap: face!.accent, accent: face!.accent };
    };
    for (const t of b.tiers) {
      if (face) {
        // The same draws as an ordinary block takes, so that the buildings after it keep theirs.
        rng.next();
        const d = drawFace(t);
        const streets = new Set<Side>(b.groundSides);
        const plains = new Set<Side>(plainStreetSides(b));
        if (t === b.tiers[0] && block && street.size > 0) groundTier(view, gb, front, decor, relief, b, block, t, street, d.uv, color, b.style, lights, shops, null, blind, false);
        const outline = drawBlockTier(d, b, t, face, streets, plains, blind);
        if (face.escape && t === b.tiers[0]) fireEscape(decor, b, t, baseY, plainStreetSides(b), iron);
        const crowned = look && look.crown !== 'flat';
        if (crowned && t === b.tiers[b.tiers.length - 1]) roofOver(d, outline, t.y1);
        else taken = drawBlockTop(d, b, t, face, outline, b.sign?.side ?? b.groundSides[0] ?? 'S') ?? taken;
        continue;
      }
      if (look && b.tiers.length >= 3 && t !== b.tiers[0]) {
        rng.next();
        const d = drawIn(t, gb);
        if (t === b.tiers[1]) drawShaft(d, b, t, look, b.tiers[2]!);
        else drawTop(d, b, t, look);
        continue;
      }
      const stone = podium && t === b.tiers[0];
      const style = stone ? PODIUM_STYLE : b.style;
      const tg = builderOf(b, style);
      const tc = stone ? podiumColor : color;
      const tcell = FACADE_CELL[style];
      tg.seed = facadeSeed(t.y1, stone ? everyBay(night) : night);
      const uv = { kind: 'facade' as const, w: tcell.w * FACADE_COLS, h: tcell.h * FACADE_ROWS, offU, offV, baseY };
      if (t === b.tiers[0] && block && street.size > 0) groundTier(view, tg, front, decor, relief, b, block, t, street, uv, tc, style, lights, shops, look && b.tiers.length >= 3 ? baseColors(b) : null, blind);
      else tg.box(t.minX, t.y0, t.minZ, t.maxX, t.y1, t.maxZ, { uv, color: tc, top: false });
      facadeRelief(relief, b, t, baseY, tc, style, officePiers(stone ? everyBay(night) : night, Math.round(offU * FACADE_COLS)), !houses, homeDoor(view, b, !!shops));
      if (houses && b.style === 'house' && t === b.tiers[0]) {
        if (paint) cornerBoards(houses, t, b, homeDoor(view, b, !!shops));
        const lot = lots.get(b.id);
        const door = view.entrances.get(b.id);
        if (lot && door && door.side === lot.front && b.id !== attractionOf(layout, 'farm').anchors.house) houseFront(houses, lot, door, t.y0 + b.groundH);
      }
      const plainSides = plainStreetSides(b);
      if (balconyEvery > 0 && !landmarks.has(b.id)) balconies(decor, b, t, baseY, plainSides, wallTone(b, color), balconyEvery, iron);
      if (escape && t === b.tiers[0]) fireEscape(decor, b, t, baseY, plainSides, iron);
      // Air conditioners in some windows, not on the walls with balconies or a fire escape.
      if (b.district !== 'country' && !landmarks.has(b.id)) windowUnits(decor, b, t, baseY, balconyEvery > 0 || escape ? [...plainSides, ...blind] : [...blind]);
      if (!kit && b.style === 'house' && b.district !== 'country') houseShutters(relief, t, baseY, b.groundSides, offU * FACADE_COLS, offV * FACADE_ROWS);
      if (houses && b.style === 'house' && b.roof === 'gable' && t === b.tiers[b.tiers.length - 1]) houseRoof(houses, tg, t, b, color, night, lots.get(b.id)?.front ?? b.groundSides[0] ?? null);
      else if (b.roof === 'gable' && t === b.tiers[b.tiers.length - 1]) gable(roofs, relief, decor, t, b, color);
      else {
        const plain = scaleRgb([0.55, 0.54, 0.52], 0.85 + rng.next() * 0.3);
        const rc = kit ? roofTone(b) : plain;
        roofs.flat(t.minX, t.minZ, t.maxX, t.maxZ, t.y1, { kind: 'world', scale: 6 }, rc);
        // Parapet round every flat roof, flush with the walls below.
        const lip = PARAPET_H;
        const th = parapetThickness(t);
        const lc: RGB = [color[0] * 0.8, color[1] * 0.8, color[2] * 0.8];
        const pu = { kind: 'world' as const, scale: 4 };
        roofs.box(t.minX, t.y1, t.minZ, t.maxX, t.y1 + lip, t.minZ + th, { uv: pu, color: lc });
        roofs.box(t.minX, t.y1, t.maxZ - th, t.maxX, t.y1 + lip, t.maxZ, { uv: pu, color: lc });
        roofs.box(t.minX, t.y1, t.minZ + th, t.minX + th, t.y1 + lip, t.maxZ - th, { uv: pu, color: lc });
        roofs.box(t.maxX - th, t.y1, t.minZ + th, t.maxX, t.y1 + lip, t.maxZ - th, { uv: pu, color: lc });
        // A coping along the parapet's top in the trim's stone, standing a little proud of both faces: the roofline's
        // crisp edge against the sky, where it is seen from the street (on towers' upper roofs it is under a pixel).
        if (t.y1 <= COPING_MAX_Y) {
          const cp = trimColors(b, color).cap;
          const y = t.y1 + lip;
          const o = 0.06;
          const i = th + 0.03;
          relief.box(t.minX - o, y, t.minZ - o, t.maxX + o, y + COPING_H, t.minZ + i, { uv: TRIM_UV, color: cp });
          relief.box(t.minX - o, y, t.maxZ - i, t.maxX + o, y + COPING_H, t.maxZ + o, { uv: TRIM_UV, color: cp });
          relief.box(t.minX - o, y, t.minZ + i, t.minX + i, y + COPING_H, t.maxZ - i, { uv: TRIM_UV, color: cp });
          relief.box(t.maxX - i, y, t.minZ + i, t.maxX + o, y + COPING_H, t.maxZ - i, { uv: TRIM_UV, color: cp });
        }
        // Three brick and apartment blocks in five raise the middle of their street parapet in two steps, a name panel
        // that breaks the flat roofline seen along the street.
        if (t === b.tiers[b.tiers.length - 1] && t.y1 <= COPING_MAX_Y && (b.style === 'brick' || b.style === 'stucco') && b.groundSides.length > 0 && hashInts(b.id, 0x9a4a) / 4294967296 < 0.6) {
          raisedParapet(roofs, relief, t, b.sign?.side ?? b.groundSides[0]!, th, lc, trimColors(b, color).cap, hashInts(b.id, 0x9a4b) / 4294967296);
        }
      }
    }
    const lm = landmarks.get(b.id);
    const beacons = lm ? drawLandmark(gb, relief, b, lm, { kind: 'facade', w: cell.w * FACADE_COLS, h: cell.h * FACADE_ROWS, offU, offV, baseY }, color, night) : look && look.crown !== 'flat' ? [] : roofBeacons(relief, b);
    if (look && look.crown !== 'flat') {
      const t = b.tiers[b.tiers.length - 1]!;
      tips.push(...drawCrown(drawIn(t, gb), b, t, look));
      for (const [i, [x, y, z]] of tips.entries()) {
        if (y < BEACON_ROOF) continue;
        const phase = (hashInts(b.id, i, 0xbeac) % 1000) / 1000;
        beaconLamp(relief, x, y + 0.3, z, phase, 0.3);
        beacons.push([x, y + 0.3, z, phase]);
      }
    } else if (!lm) for (const it of itemsOver(rooftopItems(b), taken)) {
      const tip = drawRooftopItem(relief, it);
      if (tip) beacons.push(tip);
      if (it.kind === 'billboard') billboardFace(prints, it, printAdUv(ads++));
    }
    for (const [x, y, z, phase] of beacons) lights.halos.push({ cls: 'beacon', x, y: y - 0.3, z, size: BEACON_HALO.size, seed: phase, color: BEACON_HALO.color });
    if (face && !(look && look.crown !== 'flat')) {
      const t = b.tiers[b.tiers.length - 1]!;
      drawRoofLife(drawFace(t), b, t, itemsOver(rooftopItems(b), taken), taken);
      if (face.name) {
        const side = b.groundSides.includes('E') ? 'E' : b.groundSides[0]!;
        const at = roofSign(drawFace(t), t, side);
        const [ux, uz] = { S: [1, 0], N: [-1, 0], E: [0, -1], W: [0, 1] }[side] as [number, number];
        const h = at.w / 8;
        quadUv(names, at.x - (ux * at.w) / 2, at.z - (uz * at.w) / 2, at.x + (ux * at.w) / 2, at.z + (uz * at.w) / 2, at.y, at.y + h, roofNameUv(face.name), WHITE);
      }
    }
    if (b.sign) addSign(view, b, b.sign.text, b.sign.color, b.sign.side, false, shops !== null && b.special === 'bank');
    else identitySign(view, b);
    standing(b.frame, from);
  }

  if (houses) drawCourts(houses, wedgesOf(layout).courts);
  const adverts = houses && shops ? ghostSigns(layout, ends, view.buildingU) : null;
  if (adverts) view.add(adverts.geometry, adverts.material, { name: 'ghost-signs' });
  // The chimney, barrels and bollards have solid colliders even if the
  // paving scan did not load. Draw their trim in the regular city batch.
  if (layout.distillery) {
    const from = { halos: lights.halos.length, pools: lights.pools.length, planters: view.planters.length };
    const setts = new GeoBuilder(true);
    const dark = layout.buildings.find((b) => b.shed?.wall === 1)!;
    drawDistillery({ trim: relief, iron: iron ?? relief }, builderOf(dark, 'brick'), setts, lights, layout.distillery);
    setts.stand(layout.distillery.frame);
    standing(layout.distillery.frame, from);
    view.add(setts.build(), settMaterial(view.buildingU), { name: 'setts' });
  }
  if (kit) for (const b of backsOf(layout)) {
    drawBack(relief, b, b.building.tiers[0]!.y1);
    relief.stand(b.frame);
  }
  // The slits between neighbours that are turned against each other, closed, with a downpipe.
  for (const j of joints(layout)) {
    const tone = scaleRgb(tones.get(j.building.id)!, 0.8);
    relief.wall(j.bx, j.bz, j.ax, j.az, CURB_H, j.y1, { kind: 'world', scale: 1 }, tone);
    const [x, z] = [(j.ax + j.bx) / 2 + j.nx * 0.07, (j.az + j.bz) / 2 + j.nz * 0.07];
    if (Math.hypot(j.bx - j.ax, j.bz - j.az) > 0.16) bar(relief, [x, CURB_H + 0.1, z], [x, j.y1 - 0.1, z], 0.05, [0.12, 0.12, 0.12], 6);
  }
  // Those are in the world already: what is stood next leaves them alone.
  relief.stand(IDENTITY);

  // A lamp over each garage's door (the header's face, 4.65 m up), lit all night, its light on the apron.
  // The county's barns are garages too, with open doorways and no marker: none for them.
  for (const g of layout.garages) {
    if (!layout.pois.some((p) => p.id === g.poi)) continue;
    const r = g.rect;
    const from = { halos: lights.halos.length, pools: lights.pools.length, planters: view.planters.length };
    const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[g.side] as [number, number];
    const x = g.side === 'E' ? r.maxX : g.side === 'W' ? r.minX : (r.minX + r.maxX) / 2;
    const z = g.side === 'S' ? r.maxZ : g.side === 'N' ? r.minZ : (r.minZ + r.maxZ) / 2;
    const w = g.side === 'N' || g.side === 'S' ? r.maxX - r.minX : r.maxZ - r.minZ;
    lampLens(lights, x, 4.65, z, n[0], n[1], 0.5, 0.2, 0.14);
    lights.halos.push({ cls: 'lamp', x: x + n[0] * 0.3, y: 4.62, z: z + n[1] * 0.3, size: 1.2, seed: 0, color: [0.85, 0.88, 0.95] });
    lights.pools.push({ cls: 'lamp', x, y: view.world.groundHeight(worldX(g.frame, x + n[0] * 2, z + n[1] * 2), worldZ(g.frame, x + n[0] * 2, z + n[1] * 2)) + 0.03, z, nx: n[0], nz: n[1], w: w + 2, reach: 6, seed: 0, color: [0.22, 0.23, 0.25] });
    standing(g.frame, from);
  }
  yield;
  const nu = view.nightU;
  const bu = view.buildingU;
  addEastElmLighting(view, lights.halos, lights.pools);
  mapleLighting(view.world.layout, lights.halos, lights.pools);
  const cityLights = new CityLights(lights.halos, lights.pools, nu);
  view.cityLights = cityLights;
  view.group.add(cityLights.group);
  // The stepped landmark's setbacks are the only walls whose roof stands over every tier's roof in the city: those are floodlit.
  const flood = Math.max(...layout.buildings.flatMap((b) => b.tiers.map((t) => t.y1))) + 0.3;
  const solid: THREE.BufferGeometry[] = [];
  const outline = (geo: THREE.BufferGeometry): void => {
    if (view.software || geo.getAttribute('position').count === 0) return;
    const g = new THREE.BufferGeometry().setIndex(geo.index!.clone());
    g.setAttribute('position', geo.getAttribute('position').clone());
    solid.push(g);
  };
  if (layout.plan.quarters) bu.blotch.value = 6;
  // The depth prepass already rejects walls behind other blocks. Draw the colour
  // once per material and keep the finer spatial splits for each shadow cascade.
  const batchShadows = kit && Number.isFinite(view.chunkSize);
  STYLES.forEach((style, i) => {
    const mat = kit ? createStreetFacade(style, 0, nu, bu, flood) : createFacadeMaterial(style, 100 + i, nu, bu, flood);
    view.materials.facades.set(style, mat);
    const geo = builders.get(style)!.build();
    outline(geo);
    if (geo.getAttribute('position').count > 0) view.add(geo, mat, { shadow: !batchShadows, name: `facade-${style}` });
    for (let k = 1; kit && k < STREET_WALLS[style].length; k++) {
      const more = walls.get(`${style}/${k}`);
      if (!more) continue;
      const m = createStreetFacade(style, k, nu, bu, flood);
      view.materials.facadeWalls.push(m);
      const wall = more.build();
      outline(wall);
      view.add(wall, m, { shadow: !batchShadows, name: `facade-${style}` });
    }
  });
  // Shop backs added below are only for the depth prepass.
  const wallCount = solid.length;
  // Two-sided: from the street a pitched roof's eaves, rakes and the attic gap above the walls are seen
  // from below. The shadow pass keeps drawing back faces only, as a one-sided material does.
  const roofMat = view.surface('roof');
  roofMat.vertexColors = true;
  roofMat.side = THREE.DoubleSide;
  roofMat.shadowSide = THREE.BackSide;
  withBuildingFog(roofMat, 'gta7-roof', bu);
  view.add(roofs.build(), roofMat, { shadow: true, name: 'roofs' });

  const frontMat = createStorefrontMaterial(atlas, { uOccupancy: nu.occupancy, uHour: nu.hour, uRain: nu.rain }, FRONT_FRAG_MAIN, NIGHT_HASH, bu);
  view.materials.storefront = frontMat;
  view.add(front.build(), frontMat, { shadow: true, name: 'storefronts' });
  const decorMat = withBuildingFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05, side: THREE.DoubleSide }), DECOR_PROGRAM, bu);
  view.materials.decor = decorMat;
  view.add(decor.build(), decorMat, { shadow: true, name: 'ground-decor' });
  if (iron) view.addIronwork(iron.build(), 'ironwork');
  if (houses) {
    view.add(houses.shingles.build(), shingleMaterial(bu), { shadow: true, name: 'house-roofs' });
    view.add(houses.masonry.build(), masonryMaterial(bu), { shadow: true, name: 'house-brick' });
  }
  if (shops) {
    const trimMat = shopTrimMaterial(bu);
    const glassMat = shopGlassMaterial(bu, nu);
    const signMat = shopSignMaterial(bu, nu);
    view.shopMaterials = { trim: trimMat, glass: glassMat };
    view.addLod(shops.trim, trimMat, 'shop-kit');
    const fineMat = shopTrimMaterial(bu);
    outline(shops.backs.build());
    view.addLod(shops.fine, fineMat, 'shop-fine');
    view.highDetail.push(fineMat);
    view.addLod(shops.covers, trimMat, 'shop-awnings', true);
    view.add(shops.glass.build(), glassMat, { split: true, name: 'shop-glass' });
    view.add(shops.signs.build(), signMat, { split: true, name: 'shop-signs' });
    if (view.world.places.bank) shops.bankBack(view.world.places.bank);
    view.rooms = new PlaceViews(view, shops.places, glassMat);
    view.kitTextures.push(...(glassMat.userData.textures as THREE.Texture[]), signMat.map!);
    withGrime(decorMat, 'grime');
  }
  if (solid.length) {
    const depth = depthFirst(mergeGeometries(solid)!);
    view.group.add(depth);
    // Each cascade sees a small fraction of the city. Cull the opaque wall faces
    // in half-size cells shared across all styles.
    if (batchShadows && wallCount) {
      const walls = mergeGeometries(solid.slice(0, wallCount))!;
      const parts = spatialGeometry(walls, view.chunkSize / 2);
      for (const part of parts) {
        const shadow = new THREE.Mesh(part, depth.material);
        shadow.name = 'walls-shadow';
        shadow.layers.set(SHADOW_LAYER);
        shadow.castShadow = true;
        shadow.matrixAutoUpdate = false;
        view.group.add(shadow);
        useStaticBounds(shadow);
      }
      if (parts[0] !== walls) walls.dispose();
    }
    for (const g of solid) g.dispose();
  }
  const reliefMat = view.surface('concrete');
  // A neutral albedo retains the per-building finish; concrete supplies microrelief.
  reliefMat.map = null;
  reliefMat.vertexColors = true;
  reliefMat.roughness = 0.78;
  withTrimGlow(withBuildingFog(reliefMat, 'gta7-building-trim', bu), nu);
  if (kit) withGrime(reliefMat, 'grime');
  const lines = houses ? wedgesOf(layout).courts.filter((c) => c.use === 'lines') : [];
  // A callback made here can keep this entire build's geometry arrays alive with the shader.
  if (lines.length) swingWashing(reliefMat, view, true);
  const trim = view.addTrim(relief, reliefMat, 'architectural-trim');
  // Where washing hangs, its shadow swings with it.
  const swung = swingWashing(new THREE.MeshDepthMaterial(), view);
  for (const m of trim) {
    const s = m.geometry.boundingSphere!;
    if (lines.some((c) => Math.hypot(c.frame.x - s.center.x, c.frame.z - s.center.z) < s.radius + LINES.w)) m.customDepthMaterial = swung;
  }
  if (kit) {
    const map = roofNamesTexture();
    const mat = withBuildingFog(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.4, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5 }), 'gta7-roof-names', bu);
    view.materials.signs.push(mat);
    view.kitTextures.push(map);
    view.add(names.build(), mat, { name: 'roof-names' });
  }
  const printTex = printsTexture();
  const printMat = new THREE.MeshStandardMaterial({ map: printTex, emissiveMap: printTex, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.6 });
  view.materials.prints = printMat;
  view.add(prints.build(), withBuildingFog(printMat, 'gta7-prints', bu), { name: 'prints' });
}

/** A flat roof's covering: grey gravel, white membrane, tar gone brown, pale paving. */
const ROOF_TONES: readonly RGB[] = [[0.55, 0.54, 0.52], [0.86, 0.87, 0.88], [0.27, 0.25, 0.24], [0.62, 0.57, 0.49], [0.42, 0.43, 0.45]];
function roofTone(b: Building): RGB {
  return scaleRgb(ROOF_TONES[hashInts(b.id, 0x200f) % ROOF_TONES.length]!, 0.88 + 0.24 * (hashInts(b.id, 0x2010) / 4294967296));
}

/** What a mid-rise block's scanned wall comes to, for the trim drawn in the same stuff: by its style's walls (STREET_WALLS). */
const BLOCK_WALLS: Readonly<Partial<Record<FacadeStyle, readonly RGB[]>>> = {
  brick: [[0.21, 0.112, 0.082], [0.15, 0.088, 0.068], [0.36, 0.3, 0.225]],
  stucco: [[0.5, 0.49, 0.46], [0.36, 0.3, 0.225], [0.46, 0.41, 0.33]],
  hotel: [[0.5, 0.49, 0.46]],
};
function blockWall(b: Building): RGB {
  const k = streetWallOf(b);
  return BLOCK_WALLS[b.style]?.[k] ?? towerColors('office', k).stone;
}

/** The names on the signs of a few ordinary downtown blocks, three to a kind of block, and their colours. */
const BLOCK_NAMES = {
  hotel: [['MARINA', '#39d9e8'], ['VELA', '#f4bd54'], ['NOVA', '#ff6f9d']],
  brick: [['CINDER', '#f0b64c'], ['UNION', '#e36d45'], ['MOTIF', '#8ed1c2']],
  other: [['AZUR', '#39d9e8'], ['NORTH', '#f4bd54'], ['LUMA', '#ff6f9d']],
} as const;

/** A small share of ordinary downtown blocks carry a tenant sign, so the avenue has recognizable places between landmarks. */
function identitySign(view: CityView, b: Building): void {
  if (b.district !== 'downtown' || b.groundSides.length === 0 || b.height < 12) return;
  if (!['office', 'brick', 'hotel', 'stucco'].includes(b.style)) return;
  const seed = hashInts(b.id, 0x51a9) / 4294967296;
  if (seed > 0.62) return;
  const [text, color] = BLOCK_NAMES[b.style === 'hotel' || b.style === 'brick' ? b.style : 'other'][hashInts(b.id, 0x51aa) % 3]!;
  // The taller blocks carry it halfway up, where it is read down the avenue.
  addSign(view, b, text, color, b.groundSides[hashInts(b.id, 0x51ab) % b.groundSides.length]!, b.height > 28 && seed > 0.34);
}

/**
 * The ground tier of a building with street-facing walls: those walls stop at the top of the
 * ground floor and the band below becomes shop, lobby, house or loading-bay frontage; the other
 * walls stay full height. Not `upper`: what stands over the band is drawn elsewhere.
 */
function groundTier(view: CityView, gb: GeoBuilder, front: GeoBuilder, decor: GeoBuilder, relief: GeoBuilder, b: Building, block: Block, t: Tier, street: Set<Side>, uv: UvMode, color: RGB, style: FacadeStyle, lights: NightLights, shops: ShopKit | null, tower: ReturnType<typeof towerColors> | null, party: ReadonlySet<Side>, upper = true): void {
  const w = t.maxX - t.minX;
  const d = t.maxZ - t.minZ;
  const lot = b.parcel?.rect ?? block.lot;
  const walls: TierWall[] = [
    { side: 'S', x0: t.minX, z0: t.maxZ, x1: t.maxX, z1: t.maxZ, u: 0, gap: lot.maxZ - t.maxZ },
    { side: 'E', x0: t.maxX, z0: t.maxZ, x1: t.maxX, z1: t.minZ, u: w, gap: lot.maxX - t.maxX },
    { side: 'N', x0: t.maxX, z0: t.minZ, x1: t.minX, z1: t.minZ, u: w + d, gap: t.minZ - lot.minZ },
    { side: 'W', x0: t.minX, z0: t.minZ, x1: t.minX, z1: t.maxZ, u: 2 * w + d, gap: t.minX - lot.minX },
  ];
  const entrance = entranceSide(b, block, walls.filter((wl) => street.has(wl.side)));
  // The sim and the missions put a special's entrance at its POI marker on the sidewalk.
  const def = specialDef(b, block);
  const marker = def ? view.world.layout.pois.find((p) => p.id === def.id) : undefined;
  const poi = marker && toPlan(b.frame, marker);
  const top = t.y0 + b.groundH;
  const piers = b.ground !== 'house';
  const { trim } = trimColors(b, color, style);
  for (const wl of walls) {
    if (!street.has(wl.side)) {
      const bay = shops && b.special === 'bank' && wl.side === 'E' ? view.world.places.bank : null;
      if (bay?.bay) backWall(gb, relief, b.frame, bay, wl, t.y0, upper ? t.y1 : top, uv, color);
      else if (shops && b.parcel && !b.special) {
        // On a yard: no windows at the ground, but for what backs.ts puts there.
        gb.wall(wl.x0, wl.z0, wl.x1, wl.z1, t.y0, top, blankUv(uv), color, wl.u);
        if (upper) gb.wall(wl.x0, wl.z0, wl.x1, wl.z1, top, t.y1, party.has(wl.side) ? blankUv(uv) : uv, color, wl.u);
      } else gb.wall(wl.x0, wl.z0, wl.x1, wl.z1, t.y0, upper ? t.y1 : top, uv, color, wl.u);
      continue;
    }
    const home = upper && shops && b.special === 'safehouse' && homeBehind(view, b, wl.side);
    if (upper) gb.wall(wl.x0, wl.z0, wl.x1, wl.z1, top, t.y1, home ? blankUv(uv) : uv, color, wl.u);
    if (home) {
      const at = home.spec.run![0] + SIDE_WALL + home.plan.door.x;
      blueHouse(gb, decor, b, t, wl.side, at, color);
      const len = Math.hypot(wl.x1 - wl.x0, wl.z1 - wl.z0);
      view.overhangs.addOnWall(wl.x0, wl.z0, (wl.x1 - wl.x0) / len, (wl.z1 - wl.z0) / len, at - PORCH.half, at + PORCH.half, PORCH.depth, t.y0 + PORCH.underside, b.frame);
    }
    const plainWall: BandWall | null = shops && uv.kind === 'facade' ? { gb, uv, u: wl.u } : null;
    const main = wl.side === entrance;
    const edges = frontage(view, front, decor, b, wl, t.y0, top, color, main, main && poi ? poi : null, lights, shops, plainWall, tower !== null);
    if (shops && b.special === 'bank') {
      const door = view.entrances.get(b.id);
      const len = Math.hypot(wl.x1 - wl.x0, wl.z1 - wl.z0);
      // The frieze is centred where the name hangs (addSign).
      const half = signWidth(b, wl.side) / 2;
      const reach = half + SIGN_MARGIN;
      const at = main && door ? clamp(Math.hypot(door.x - wl.x0, door.z - wl.z0), Math.min(len / 2, reach), Math.max(len / 2, len - reach)) : null;
      shops.bankAttic({ ax: wl.x0, az: wl.z0, bx: wl.x1, bz: wl.z1, y0: top, y1: top + BANK_ATTIC, gap: wl.gap, seed: b.id }, at === null ? null : { at, half });
    } else if (shops && tower) {
      const door = main ? view.entrances.get(b.id) : undefined;
      const at = door ? Math.hypot(door.x - wl.x0, door.z - wl.z0) : 0;
      const bay = door ? edges.findIndex((e, i) => i + 1 < edges.length && at >= e - 1e-6 && at <= edges[i + 1]! + 1e-6) : -1;
      const over = shops.towerBase({ ax: wl.x0, az: wl.z0, bx: wl.x1, bz: wl.z1, y0: t.y0, y1: t.y1, gap: wl.gap, seed: hashInts(b.id, SIDE_INDEX[wl.side]) }, edges, bay >= 0 ? { bay, at } : null, { ...tower, kind: hashInts(b.id, 0xba5e) % 4, band: b.groundH });
      if (over) {
        const len = Math.hypot(wl.x1 - wl.x0, wl.z1 - wl.z0);
        view.overhangs.addOnWall(wl.x0, wl.z0, (wl.x1 - wl.x0) / len, (wl.z1 - wl.z0) / len, over.s0, over.s1, over.depth, t.y0 + over.y, b.frame);
      }
    } else if (piers) for (const e of edges.slice(1, -1)) pilaster(relief, wl, e, t.y0, top, trim);
  }
  // A pier on every corner of the band that turns onto a street wall, clasping the corner as the piers above do.
  if (piers && !tower) {
    for (const [x, z, sx, sz, a, c] of [
      [t.minX, t.maxZ, -1, 1, 'W', 'S'],
      [t.maxX, t.maxZ, 1, 1, 'S', 'E'],
      [t.maxX, t.minZ, 1, -1, 'E', 'N'],
      [t.minX, t.minZ, -1, -1, 'N', 'W'],
    ] as const) {
      if (!street.has(a) && !street.has(c)) continue;
      const xs = [x + sx * PIER_OUT, x - sx * (PIER_W - PIER_OUT)];
      const zs = [z + sz * PIER_OUT, z - sz * (PIER_W - PIER_OUT)];
      relief.box(Math.min(...xs), t.y0 - 0.02, Math.min(...zs), Math.max(...xs), top - 0.07, Math.max(...zs), { uv: TRIM_UV, color: trim, top: false });
    }
  }
}

/** The bank's wall on the alley with its loading bay in it: the bay's walls, its ceiling, the steps to the back door, a yellow edge. */
function backWall(gb: GeoBuilder, relief: GeoBuilder, f: Frame, p: Place<'bank'>, wl: TierWall, y0: number, y1: number, uv: UvMode, color: RGB): void {
  const r = p.bay!;
  const { back, bay } = p.plan;
  const head = CURB_H + bay.h;
  const x = wl.x0;
  // The wall runs from its south end north.
  gb.wall(x, wl.z0, x, r.maxZ, y0, y1, uv, color, wl.u);
  gb.wall(x, r.maxZ, x, r.minZ, head, y1, uv, color, wl.u + wl.z0 - r.maxZ);
  gb.wall(x, r.minZ, x, wl.z1, y0, y1, uv, color, wl.u + wl.z0 - r.minZ);
  const paint: RGB = [0.36, 0.35, 0.33];
  const dado: RGB = [0.13, 0.14, 0.15];
  // (A finger's breadth before the end of the room's corridor, whose edges would show in it.)
  const inner = r.minX + 0.02;
  const [d0, d1] = [toPlan(f, p.at(back.x - back.half, 0)).z, toPlan(f, p.at(back.x + back.half, 0)).z].sort((a, b) => a - b) as [number, number];
  for (const [lo, hi, c] of [[y0 - 0.1, CURB_H + 1.1, dado], [CURB_H + 1.1, head, paint]] as const) {
    relief.wall(inner, r.maxZ, inner, d1, lo, hi, TRIM_UV, c);
    relief.wall(inner, d0, inner, r.minZ, lo, hi, TRIM_UV, c);
    relief.wall(x, r.maxZ, r.minX, r.maxZ, lo, hi, TRIM_UV, c);
    relief.wall(r.minX, r.minZ, x, r.minZ, lo, hi, TRIM_UV, c);
  }
  relief.wall(inner, d1, inner, d0, p.floor + back.h, head, TRIM_UV, paint);
  relief.quad(r.minX, head, r.minZ, x, head, r.minZ, x, head, r.maxZ, r.minX, head, r.maxZ, [0, 0, 1, 0, 1, 1, 0, 1], paint);
  // The door's steel frame, two steps, and a lintel striped for whoever backs a van in.
  const steel: RGB = [0.16, 0.17, 0.18];
  for (const [a, b] of [[d0 - 0.07, d0], [d1, d1 + 0.07]] as const) relief.box(r.minX - 0.12, p.floor, a, r.minX + 0.03, p.floor + back.h + 0.07, b, { uv: TRIM_UV, color: steel });
  relief.box(r.minX - 0.12, p.floor + back.h, d0, r.minX + 0.03, p.floor + back.h + 0.07, d1, { uv: TRIM_UV, color: steel, bottom: true });
  const mid = (d0 + d1) / 2;
  for (let i = 0; i < 2; i++) relief.box(r.minX - 0.12, CURB_H - 0.05, mid - BACK_STEPS.half, r.minX + (BACK_STEPS.deep * (2 - i)) / 2, CURB_H + (p.plan.rise * (i + 1)) / 2 - 0.01, mid + BACK_STEPS.half, { uv: TRIM_UV, color: [0.3, 0.3, 0.29] });
  const n = 23;
  for (let i = 0; i < n; i++) relief.box(x - 0.02, head - 0.02, r.minZ + ((r.maxZ - r.minZ) * i) / n, x + 0.03, head + 0.2, r.minZ + ((r.maxZ - r.minZ) * (i + 1)) / n, { uv: TRIM_UV, color: i % 2 ? [0.5, 0.33, 0.03] : [0.04, 0.04, 0.04], bottom: true });
}

/** Every how many window columns a building has a balcony on its street walls' storeys (0: none). */
export function balconyStep(b: Building): number {
  if (b.groundSides.length === 0 || (b.special && b.special !== 'contactVera')) return 0;
  if (b.style === 'hotel') return 1;
  return b.style === 'stucco' && hashInts(b.id, 0xba1c) / 4294967296 < 0.45 ? 2 : 0;
}

/** Whether a brick block has a fire escape down a street wall: two in three, no special building. */
export function hasFireEscape(b: Building): boolean {
  return b.groundSides.length > 0 && b.style === 'brick' && !b.special && hashInts(b.id, 0xe5c) / 4294967296 < 0.65;
}

/** The street walls a balcony or fire escape may take: not the one carrying a sign, which stands over the first storey. */
export function plainStreetSides(b: Building): Side[] {
  return b.groundSides.filter((s) => s !== b.sign?.side);
}

/** The facade of a glass tower's podium. */
const PODIUM_STYLE: FacadeStyle = 'office';

/**
 * A night seed (whole thousandths) near `night` that the facade shader reads as an office with a pier between every
 * bay (it takes the thousandths modulo 3: 0 a ribbon, 1 every other bay, 2 every bay).
 */
export function everyBay(night: number): number {
  const k = Math.round(night * 1000);
  const e = k - (k % 3) + 2;
  return (e > 999 ? e - 3 : e) / 1000;
}

/** Roofs (m) up to which parapets carry a coping. */
const COPING_MAX_Y = 45;

/**
 * A raised middle to the parapet over wall `side` of a flat roof: a panel 0.9 m over the coping, between shoulders half
 * as high, 30-45% of the wall long (`r` picks where in that), each stepped part capped in the trim's stone.
 */
function raisedParapet(roofs: GeoBuilder, relief: GeoBuilder, t: Tier, side: Side, th: number, wall: RGB, cap: RGB, r: number): void {
  const ns = side === 'N' || side === 'S';
  const len = ns ? t.maxX - t.minX : t.maxZ - t.minZ;
  const mid = len * (0.3 + 0.15 * r);
  if (mid < 3) return;
  const y = t.y1 + PARAPET_H + COPING_H;
  const c = ns ? (t.minX + t.maxX) / 2 : (t.minZ + t.maxZ) / 2;
  const [n0, n1] = side === 'S' ? [t.maxZ - th, t.maxZ] : side === 'N' ? [t.minZ, t.minZ + th] : side === 'E' ? [t.maxX - th, t.maxX] : [t.minX, t.minX + th];
  const pu = { kind: 'world' as const, scale: 4 };
  // The middle stands on the shoulders' coping, which runs on under it as a course.
  for (const [half, base, rise] of [[mid / 2 + 0.8, 0, 0.45], [mid / 2, 0.52, 0.9]] as const) {
    const [x0, x1, z0, z1] = ns ? [c - half, c + half, n0, n1] : [n0, n1, c - half, c + half];
    roofs.box(x0, y + base, z0, x1, y + rise, z1, { uv: pu, color: wall, top: false });
    relief.box(x0 - 0.04, y + rise, z0 - 0.04, x1 + 0.04, y + rise + COPING_H, z1 + 0.04, { uv: TRIM_UV, color: cap, bottom: true });
  }
}

/** Width (m) of the piers between the bays of a ground floor, and how far they stand out from the wall. */
export const PIER_W = 0.32;
export const PIER_OUT = 0.1;
const TRIM_UV = { kind: 'world', scale: 3 } as const;

/** A pier `along` metres down a street wall's band, from the pavement to under the band's cornice. */
function pilaster(g: GeoBuilder, wl: TierWall, along: number, y0: number, y1: number, color: RGB): void {
  const len = Math.hypot(wl.x1 - wl.x0, wl.z1 - wl.z0);
  const ux = (wl.x1 - wl.x0) / len;
  const uz = (wl.z1 - wl.z0) / len;
  const nx = -uz;
  const nz = ux;
  const cx = wl.x0 + ux * along;
  const cz = wl.z0 + uz * along;
  const xs = [cx - ux * (PIER_W / 2) - nx * 0.05, cx + ux * (PIER_W / 2) + nx * PIER_OUT];
  const zs = [cz - uz * (PIER_W / 2) - nz * 0.05, cz + uz * (PIER_W / 2) + nz * PIER_OUT];
  g.box(Math.min(...xs), y0 - 0.02, Math.min(...zs), Math.max(...xs), y1 - 0.07, Math.max(...zs), { uv: TRIM_UV, color, top: false });
}

/** The colours of a tower's street piers: those of its base's stone, but limestone on brick. */
function baseColors(b: Building): ReturnType<typeof towerColors> {
  const k = streetWallOf(b, 'office');
  const c = towerColors('office', k === 4 ? 0 : k);
  return { ...c, metal: hashInts(b.id, 0xba5f) % 2 ? [0.075, 0.077, 0.08] : [0.14, 0.105, 0.065] };
}

/** What rents a bay of a tower's ground floor. */
const TOWER_SHOPS = ['CAFE', 'DELI', 'PHARMACY', 'BAR', 'PHONES'].map((n) => SHOPS.findIndex((s) => s.name === n));

/** The side that gets the main door: a special's entrance side, else the street side nearest its lot edge (then the longest). */
function entranceSide(b: Building, block: Block, walls: TierWall[]): Side {
  const sides = new Set(walls.map((wl) => wl.side));
  if (b.special) {
    const def = specialDef(b, block);
    if (def && sides.has(def.side)) return def.side;
    if (b.sign && sides.has(b.sign.side)) return b.sign.side;
  }
  const len = (wl: TierWall) => Math.abs(wl.x1 - wl.x0) + Math.abs(wl.z1 - wl.z0);
  return walls.reduce((best, wl) => (wl.gap < best.gap - 0.01 || (Math.abs(wl.gap - best.gap) <= 0.01 && len(wl) > len(best)) ? wl : best)).side;
}

/** Whether a room behind another wall of the building lies where a front's door would be set back (a corner shop's side wall). */
function besideRoom(view: CityView, b: Building, side: Side, ax: number, az: number, bx: number, bz: number): boolean {
  return view.world.places.rooms.some(({ spec, rect: r }) => spec.building === b.id && spec.side !== side && r.minX < Math.max(ax, bx) + 1 && r.maxX > Math.min(ax, bx) - 1 && r.minZ < Math.max(az, bz) + 1 && r.maxZ > Math.min(az, bz) - 1);
}

/** The player's flat behind a building's wall on `side`, where the kit draws its front. */
function homeBehind(view: CityView, b: Building, side: Side): Place<'flat'> | null {
  const { home } = view.world.places;
  return home && home.spec.building === b.id && home.spec.side === side ? home : null;
}

/** Where the flat's doorway is in its building's wall. */
function homeDoor(view: CityView, b: Building, kit: boolean): WallGap | null {
  const { home } = view.world.places;
  if (!kit || home?.spec.building !== b.id) return null;
  const s = home.spec.run![0] + SIDE_WALL + home.plan.door.x;
  return { side: home.spec.side, s0: s - home.plan.door.half - 0.14, s1: s + home.plan.door.half + 0.14 };
}

/** The facade batch and grid a street wall's band is drawn in where its ground floor is plain wall (houses, loading bays). */
interface BandWall { gb: GeoBuilder; uv: Extract<UvMode, { kind: 'facade' }>; u: number }

/**
 * Frontage quads (about 6.5 m each, see frontageSplit) for the band of one street-facing wall, plus
 * their awnings, canopies and porches; returns the quads' edges along the wall. The entrance wall's
 * door stands in front of `marker` (a special's POI) or in the middle of the wall.
 */
function frontage(view: CityView, front: GeoBuilder, decor: GeoBuilder, b: Building, wl: TierWall, y0: number, y1: number, wallColor: RGB, entrance: boolean, marker: { x: number; z: number } | null, lights: NightLights, shops: ShopKit | null, plain: BandWall | null, tower = false): number[] {
  const len = Math.hypot(wl.x1 - wl.x0, wl.z1 - wl.z0);
  const ux = (wl.x1 - wl.x0) / len;
  const uz = (wl.z1 - wl.z0) / len;
  const special = b.special;
  const sideIx = SIDE_INDEX[wl.side];
  const doorCell = entrance ? entranceCell(b, sideIx) : -1;
  const doorU = doorCell >= 0 ? DOOR_U[doorCell]! : 0.5;
  // A marker's spot is where the sim puts the entrance; mid-wall is only tidier.
  const spot = marker ? { at: clamp((marker.x - wl.x0) * ux + (marker.z - wl.z0) * uz, 0, len), u: doorU, pull: 2 } : { at: len / 2, u: doorU, pull: 0.3 };
  const split = frontageSplit(len, doorCell >= 0 ? spot : null);
  // The player's flat has its door where its room does.
  const home = shops && plain && b.ground === 'house' ? homeBehind(view, b, wl.side) : null;
  const homeAt = home ? home.spec.run![0] + SIDE_WALL + home.plan.door.x : -1;
  if (plain && b.ground === 'house') {
    // The wall comes down to the ground with its windows: its grid is laid out from the front door (or the middle of the
    // wall), which stands in a cell without one.
    const at = homeAt >= 0 ? homeAt : split.door >= 0 ? split.edges[split.door]! + (split.edges[split.door + 1]! - split.edges[split.door]!) * (split.mirror ? 1 - doorU : doorU) : len / 2;
    const { w, h } = FACADE_CELL.house;
    const row = Math.floor((y1 - 0.01 - plain.uv.baseY) / h + plain.uv.offV * FACADE_ROWS + 1e-3);
    let col = 0;
    while (facadeWindowAt('house', col, FACADE_ROWS - 1 - (((row % FACADE_ROWS) + FACADE_ROWS) % FACADE_ROWS))) col++;
    const uv = { ...plain.uv, offU: 0 };
    const u = (col + FACADE_COLS + 0.5) * w - at;
    const piece = (s0: number, s1: number, h0: number, h1: number, blank: boolean): void => {
      if (s1 - s0 > 1e-3) plain.gb.wall(wl.x0 + ux * s0, wl.z0 + uz * s0, wl.x0 + ux * s1, wl.z0 + uz * s1, h0, h1, blank ? blankUv(uv) : uv, wallColor, u + s0);
    };
    if (home) {
      // The flat's window stands where the wall's grid has one beside the door; both are holes in it.
      const { door, pane, front: f } = home.plan;
      const [w0, w1] = pane!.map((x) => homeAt - door.x + x) as [number, number];
      const [d0, d1] = [homeAt - door.half, homeAt + door.half];
      const [a, b1] = [Math.max(0, homeAt - 1.5 * w), Math.min(len, homeAt + 0.5 * w)];
      piece(0, a, y0, y1, false);
      piece(a, w0, y0, y1, true);
      // (A hair over their neighbours: at a corner that meets only an edge the lit room shows through.)
      const e = 0.004;
      piece(w0 - e, w1 + e, y0, y0 + f.bulk, true);
      piece(w0 - e, w1 + e, y0 + f.top, y1, true);
      piece(w1, d0, y0, y1, true);
      piece(d0 - e, d1 + e, y0 + DOOR_H, y1, true);
      piece(d1, b1, y0, y1, true);
      piece(b1, len, y0, y1, false);
    } else piece(0, len, y0, y1, false);
  } else if (plain && b.ground === 'loading') {
    // One windowless storey from the pavement up.
    const cell = FACADE_CELL[b.style];
    const uv = { ...plain.uv, h: cell.h * FACADE_ROWS, offV: (FACADE_ROWS - 2) / FACADE_ROWS, baseY: y0 };
    plain.gb.wall(wl.x0, wl.z0, wl.x1, wl.z1, y0, y1, uv, wallColor, plain.u);
  }
  for (let i = 0; i + 1 < split.edges.length; i++) {
    const s0 = split.edges[i]!;
    const seg = split.edges[i + 1]! - s0;
    const ax = wl.x0 + ux * s0;
    const az = wl.z0 + uz * s0;
    const bx = ax + ux * seg;
    const bz = az + uz * seg;
    const door = i === split.door;
    // Where the door quad's door stands along it (mirroring moves it across).
    const doorAlong = home ? homeAt - s0 : seg * (split.mirror ? 1 - doorU : doorU);
    if (door) view.entrances.set(b.id, { side: wl.side, x: ax + ux * doorAlong, z: az + uz * doorAlong });
    const h = hashInts(b.id, sideIx, i, 0xf00d);
    const rnd = (k: number) => hashInts(h, k) / 4294967296;
    /** Frontage seed: class in the integer part, a whole number of thousandths as the fraction. */
    const seed = (cls: number) => cls + (hashInts(h, 99) % 1000) / 1000;
    let cell: number;
    let cls: number;
    let tint: RGB = WHITE;
    switch (b.ground) {
      case 'shops': {
        if (special === 'gunshop' && shops) {
          const gunDoor = shops.shop({ ax, az, bx, bz, y0, y1, gap: wl.gap, seed: h }, { shop: GUNS, awning: 'none', color: -1, building: b.id, side: wl.side, index: i, seed: 0 }, door && split.mirror, view.world.places.behind(frontKey(b.id, wl.side, i)));
          frontLight(lights, 'lamp', POOL_COLOR.shop, ax, az, bx, bz, y0, ux, uz, wl.gap, 0, gunDoor);
          continue;
        }
        if (special === 'gunshop') {
          // Bang Bang Guns: a barred display under the big sign, on a plain dark fascia.
          const fascia = y0 + (y1 - y0) * (1 - SHOP_FASCIA_FRAC);
          const display = storefrontUv(GUNS, SHOP_FASCIA_FRAC, 1);
          front.seed = seed(FRONT_LAMP);
          const flip = door && split.mirror;
          const gunDoor = frontQuad(front, ax, az, bx, bz, y0, fascia, flip ? mirrored(display) : display, flip, WHITE, DOOR_OPENING[GUNS], { w: CELL_DESIGN.shop.w, h: CELL_DESIGN.shop.h * (1 - SHOP_FASCIA_FRAC) });
          quadUv(front, ax, az, bx, bz, fascia, y1, swatchUv(SWATCHES.gunFascia), WHITE);
          frontLight(lights, 'lamp', POOL_COLOR.shop, ax, az, bx, bz, y0, ux, uz, wl.gap, 0, gunDoor);
          continue;
        }
        const key = frontKey(b.id, wl.side, i);
        if (view.world.eastElm.has(key)) continue;
        const plan = view.storefronts.get(key);
        cell = plan?.shop ?? 0;
        cls = FRONT_SHOP;
        // (The chase camera keeps under it: 2.1 m down from the band's top reaches the lowest valance of either kit.)
        if (plan && plan.awning !== 'none') view.overhangs.addOnWall(ax, az, ux, uz, 0.2, seg - 0.2, awningDepth(wl.gap), y1 - 2.1, b.frame);
        if (shops && plan) {
          const place = view.world.places.behind(frontKey(b.id, wl.side, i));
          const kitDoor = shops.shop({ ax, az, bx, bz, y0, y1, gap: wl.gap, seed: h }, plan, door && split.mirror, place, besideRoom(view, b, wl.side, ax, az, bx, bz));
          frontLight(lights, 'shop', POOL_COLOR.shop, ax, az, bx, bz, y0, ux, uz, wl.gap, packHours(place ? ALWAYS_OPEN : shopHours(plan.shop, plan.seed)), kitDoor);
          continue;
        }
        if (plan && plan.awning !== 'none') awning(decor, ax, az, bx, bz, ux, uz, y0, y1, wl.gap, linearRgb(plan.color), plan.awning);
        else if (rnd(6) < 0.5) planter(decor, view.planters, ax + ux * seg * 0.5, az + uz * seg * 0.5, ux, uz, y0, Math.min(1.6, seg * 0.3), rnd(7));
        break;
      }
      case 'lobby': {
        // A tower lets some of the bays away from its door to shops.
        if (tower && shops && !door && !special && Math.abs(i - split.door) > 1 && rnd(21) < 0.45) {
          const shop = TOWER_SHOPS[hashInts(b.id, sideIx, i, 0x5b0b) % TOWER_SHOPS.length]!;
          const sd = hashInts(h, 98) % 1000;
          const kitDoor = shops.shop({ ax, az, bx, bz, y0, y1, gap: wl.gap, seed: h }, { shop, awning: rnd(22) < 0.5 ? 'none' : 'box', color: -1, building: b.id, side: wl.side, index: i, seed: sd });
          frontLight(lights, 'shop', POOL_COLOR.shop, ax, az, bx, bz, y0, ux, uz, wl.gap, packHours(shopHours(shop, sd)), kitDoor);
          continue;
        }
        // The plain lobby glass takes its three designs in turn, so neighbours never match.
        cell = door ? doorCell : LOBBY_GLASS[(i + (hashInts(b.id, sideIx, 0x10bb) % 3)) % 3]!;
        cls = FRONT_LOBBY;
        if (!door && i % 2 === 0) planter(decor, view.planters, ax + ux * seg * 0.5, az + uz * seg * 0.5, ux, uz, y0, Math.min(2.2, seg * 0.36), rnd(7));
        if (door && special === 'bank') steps(decor, ax, az, bx, bz, ux, uz, y0);
        else if (door && !(tower && shops)) {
          canopy(decor, ax, az, bx, bz, ux, uz, y0, y1, wl.gap, special);
          const w = Math.min(seg * 0.8, 4.6);
          view.overhangs.addOnWall(ax, az, ux, uz, (seg - w) / 2, (seg + w) / 2, Math.min(2.4, Math.max(1.4, wl.gap + 0.8)), y0 + Math.min(4.3, (y1 - y0) * 0.62), b.frame);
        }
        if (shops) {
          const frame = { ax, az, bx, bz, y0, y1, gap: wl.gap, seed: h };
          const hall = special === 'bank' ? view.world.places.bank : null;
          const kitDoor = special === 'bank' ? shops.bank(frame, door ? doorAlong : null, wl.side === hall?.spec.side && s0 >= hall.spec.run![0] - 0.01 ? hall : undefined) : shops.lobby(frame, door ? doorAlong : null, 0, b.id, tower && !special);
          const lobby = lobbySeed(b);
          if (special === 'bank') frontLight(lights, 'shop', POOL_COLOR.lobby, ax, az, bx, bz, y0, ux, uz, wl.gap, packHours(BANK_HOURS), kitDoor);
          else frontLight(lights, 'lobby', POOL_COLOR.lobby, ax, az, bx, bz, y0, ux, uz, wl.gap, lobby - Math.floor(lobby), kitDoor);
          continue;
        }
        break;
      }
      case 'house': {
        cell = door ? doorCell : CELLS.houseWindows;
        cls = FRONT_HOME;
        tint = wallColor;
        // Hollister Farm's farmhouse wears a farmhouse porch across its front instead (render/city/attractions.ts).
        if (door && b.id !== attractionOf(view.world.layout, 'farm').anchors.house) porch(decor, ax, az, ux, uz, doorAlong, y0, b, lights, seed(FRONT_HOME), !!shops && lotOf(view, b)?.front === wl.side, home ? 0.02 : HOUSE_SILL);
        if (shops && plain) {
          if (home) {
            if (door) shops.home({ ax: wl.x0, az: wl.z0, bx: wl.x1, bz: wl.z1, y0, y1, gap: wl.gap, seed: h }, home);
          } else if (door) shops.houseDoor({ ax, az, bx, bz, y0, y1, gap: wl.gap, seed: h }, doorAlong, HOUSE_SILL);
          const sd = seed(FRONT_HOME);
          frontLight(lights, 'home', POOL_COLOR.home, ax, az, bx, bz, y0, ux, uz, wl.gap, sd - Math.floor(sd), null);
          continue;
        }
        break;
      }
      case 'loading':
      default:
        cell = CELLS.rollup;
        cls = FRONT_LAMP;
        hood(decor, ax, az, bx, bz, ux, uz, y0, y1, lights);
        if (shops && plain) {
          const k = seg / CELL_DESIGN.rollup.w;
          shops.rollerDoor({ ax, az, bx, bz, y0, y1, gap: wl.gap, seed: h }, 0.5 * k, 4.9 * k, (y1 - y0) * (1 - 0.98 / CELL_DESIGN.rollup.h));
          frontLight(lights, 'lamp', POOL_COLOR.lamp, ax, az, bx, bz, y0, ux, uz, wl.gap, 0, null);
          continue;
        }
        break;
    }
    front.seed = cls === FRONT_LOBBY ? lobbySeed(b) : seed(cls);
    // Plain glass and window cells are mirrored on every other quad to break up the repeat; a door
    // quad is mirrored when that brings its door to its spot.
    const flip = door ? split.mirror : ((LOBBY_GLASS as readonly number[]).includes(cell) || cell === CELLS.houseWindows) && i % 2 === 1;
    const uv = storefrontUv(cell);
    const shopFront = cls === FRONT_SHOP ? view.storefronts.get(frontKey(b.id, wl.side, i)) : undefined;
    // Behind a door step the doorway's floor is at the step's height.
    const opening = shopFront && hasStep(shopFront) ? { ...DOOR_OPENING[cell]!, floor: STEP_TOP } : DOOR_OPENING[cell];
    const doorway = frontQuad(front, ax, az, bx, bz, y0, y1, flip ? mirrored(uv) : uv, flip, tint, opening, cellDesign(cell));
    const kind: CityLightClass = cls === FRONT_SHOP ? 'shop' : cls === FRONT_LOBBY ? 'lobby' : cls === FRONT_HOME ? 'home' : 'lamp';
    // The bank's hall keeps hours as a shop does. A house's door has its porch lamp instead of one in the doorway; a loading
    // bay its lamp under the hood (hood).
    const hours = shopFront ? shopHours(shopFront.shop, shopFront.seed) : cell === CELLS.bank ? BANK_HOURS : null;
    frontLight(lights, hours ? 'shop' : kind, POOL_COLOR[kind], ax, az, bx, bz, y0, ux, uz, wl.gap, hours ? packHours(hours) : front.seed - Math.floor(front.seed), cls === FRONT_HOME || cls === FRONT_LAMP ? null : doorway);
    if (b.ground === 'shops') shopDressing(front, decor, view.storefronts.get(frontKey(b.id, wl.side, i)), ax, az, bx, bz, y0, y1, wl.gap);
  }
  return split.edges;
}

/** A doorway as frontQuad drew it: the middle of its opening on the wall's plane, its width, the soffit's height and depth. */
interface Doorway {
  x: number;
  z: number;
  w: number;
  top: number;
  depth: number;
}

/**
 * The light of a lit frontage quad from (ax, az) to (bx, bz) on the ground before it (fading over 3 m, or 2 m before a
 * house's windows, short of the kerb), and in its doorway a lamp in the soffit with its halo and a pool on the threshold
 * and the pavement. All go off with the frontage's own glass (`frontLit`: `sd` is a shop's packed hours, else the
 * frontage's seed).
 */
function frontLight(lights: NightLights, cls: Exclude<CityLightClass, 'beacon' | 'porch'>, color: readonly [number, number, number], ax: number, az: number, bx: number, bz: number, y0: number, ux: number, uz: number, gap: number, sd: number, doorway: Doorway | null): void {
  const nx = -uz;
  const nz = ux;
  const seg = Math.hypot(bx - ax, bz - az);
  const reach = Math.min(cls === 'home' ? 2 : 3, gap + SIDEWALK_W - 0.4);
  lights.pools.push({ cls, x: (ax + bx) / 2, y: y0 + 0.03, z: (az + bz) / 2, nx, nz, w: seg - 0.3, reach, seed: sd, color });
  if (!doorway) return;
  lights.relief.seed = lampGlow(cls, sd);
  const lx = doorway.x - nx * doorway.depth * 0.5;
  const lz = doorway.z - nz * doorway.depth * 0.5;
  // A downlight in the soffit, within the recess, facing down.
  const r = Math.min(0.12, doorway.depth * 0.4);
  const y = doorway.top - 0.01;
  lights.relief.quad(lx - r, y, lz - r, lx + r, y, lz - r, lx + r, y, lz + r, lx - r, y, lz + r, [0, 0, 1, 0, 1, 1, 0, 1], [0.9, 0.85, 0.7]);
  lights.relief.seed = 0;
  lights.halos.push({ cls, x: lx, y: doorway.top - 0.12, z: lz, size: 0.55, seed: sd, color: [0.75, 0.55, 0.3] });
  lights.pools.push({ cls, x: doorway.x - nx * doorway.depth, y: y0 + 0.035, z: doorway.z - nz * doorway.depth, nx, nz, w: doorway.w + 0.3, reach: doorway.depth + 1.6, seed: sd, color: [0.2, 0.14, 0.07] });
}

/** The frontage (width, height in metres) an atlas cell is drawn for. */
function cellDesign(cell: number): { w: number; h: number } {
  if (cell < CELLS.lobbyRevolving) return CELL_DESIGN.shop;
  if (cell === CELLS.rollup) return CELL_DESIGN.rollup;
  if (cell === CELLS.houseDoorA || cell === CELLS.houseDoorB || cell === CELLS.houseWindows) return CELL_DESIGN.house;
  return CELL_DESIGN.lobby;
}

/**
 * A frontage quad (as quadUv), its doorway set back by the opening's depth behind the wall, with reveals either side,
 * a soffit over it and a threshold under it, each taking the cell's colour just outside the doorway. `design` is the
 * part of the cell the quad shows, in metres as drawn; `mirror` says the quad's uv run the other way.
 */
function frontQuad(g: GeoBuilder, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, uv: readonly [number, number, number, number], mirror: boolean, color: RGB, opening: DoorOpening | undefined, design: { w: number; h: number }): Doorway | null {
  if (!opening) {
    quadUv(g, ax, az, bx, bz, y0, y1, uv, color);
    return null;
  }
  const seg = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / seg;
  const uz = (bz - az) / seg;
  // Outward normal of the wall; the doorway is set back along -n.
  const nx = -uz;
  const nz = ux;
  const band = y1 - y0;
  const [u0, v0, u1, v1] = uv;
  const U = (s: number) => u0 + ((u1 - u0) * clamp(s, 0, seg)) / seg;
  const V = (h: number) => v0 + ((v1 - v0) * clamp(h, 0, band)) / band;
  const sx = seg / design.w;
  const sy = band / design.h;
  const s0 = mirror ? seg - opening.x1 * sx : opening.x0 * sx;
  const s1 = mirror ? seg - opening.x0 * sx : opening.x1 * sx;
  const h0 = opening.floor ?? opening.y0 * sy;
  const h1 = opening.y1 * sy;
  const d = opening.depth;
  const P = (s: number, h: number, o: number): [number, number, number] => [ax + ux * s - nx * o, y0 + h, az + uz * s - nz * o];
  const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], e: [number, number, number], uvs: number[]) => g.quad(...a, ...b, ...c, ...e, uvs, color);
  const piece = (sa: number, sb: number, ha: number, hb: number, o: number) => {
    if (sb - sa < 1e-4 || hb - ha < 1e-4) return;
    quad(P(sa, ha, o), P(sb, ha, o), P(sb, hb, o), P(sa, hb, o), [U(sa), V(ha), U(sb), V(ha), U(sb), V(hb), U(sa), V(hb)]);
  };
  // The wall round the doorway, then the door set back.
  piece(0, s0, 0, band, 0);
  piece(s1, seg, 0, band, 0);
  piece(s0, s1, h1, band, 0);
  piece(s0, s1, 0, h0, 0);
  piece(s0, s1, h0, h1, d);
  const out = 0.03;
  // Reveals, facing into the doorway.
  const ul = U(s0 - out);
  const ur = U(s1 + out);
  quad(P(s0, h0, 0), P(s0, h0, d), P(s0, h1, d), P(s0, h1, 0), [ul, V(h0), ul, V(h0), ul, V(h1), ul, V(h1)]);
  quad(P(s1, h0, d), P(s1, h0, 0), P(s1, h1, 0), P(s1, h1, d), [ur, V(h0), ur, V(h0), ur, V(h1), ur, V(h1)]);
  // Soffit (facing down) and threshold (facing up, just clear of the ground under the building).
  const vs = V(h1 + out);
  quad(P(s0, h1, d), P(s1, h1, d), P(s1, h1, 0), P(s0, h1, 0), [U(s0), vs, U(s1), vs, U(s1), vs, U(s0), vs]);
  const vt = V(h0 > 0 ? h0 - out : 0.01);
  const lift = h0 > 0 ? 0 : 0.006;
  quad(P(s0, h0 + lift, 0), P(s1, h0 + lift, 0), P(s1, h0 + lift, d), P(s0, h0 + lift, d), [U(s0), vt, U(s1), vt, U(s1), vt, U(s0), vt]);
  const [mx, , mz] = P((s0 + s1) / 2, 0, 0);
  return { x: mx, z: mz, w: s1 - s0, top: y0 + h1, depth: d };
}

/** Awning depth (m) out from the wall over a frontage whose wall stands `gap` m from its lot edge. */
export function awningDepth(gap: number): number {
  return Math.min(1.5, Math.max(0.8, gap + 0.3));
}

/**
 * A fabric awning over a shop window: sloped (plain or striped, with a valance and side cheeks), a rounded dome, or
 * a flat box canopy. All are double-sided geometry, so their undersides show from the street.
 */
function awning(g: GeoBuilder, ax: number, az: number, bx: number, bz: number, ux: number, uz: number, y0: number, y1: number, gap: number, color: RGB, style: AwningStyle): void {
  const nx = -uz;
  const nz = ux;
  const depth = awningDepth(gap);
  const top = y0 + (y1 - y0) * (1 - SHOP_AWNING_TOP / CELL_DESIGN.shop.h);
  const m = 0.22;
  const sx = ax + ux * m;
  const sz = az + uz * m;
  const len = Math.hypot(bx - ax, bz - az) - 2 * m;
  const cream: RGB = [0.92, 0.89, 0.82];
  const uv4 = [0, 0, 1, 0, 1, 1, 0, 1];
  if (style === 'box') {
    const mx = sx + (ux * len) / 2;
    const mz = sz + (uz * len) / 2;
    boxAround(g, mx + nx * (depth / 2), mz + nz * (depth / 2), Math.abs(ux) * len + Math.abs(nx) * depth, Math.abs(uz) * len + Math.abs(nz) * depth, top - 0.3, top - 0.08, color);
    boxAround(g, mx + nx * (depth - 0.02), mz + nz * (depth - 0.02), Math.abs(ux) * len + Math.abs(nx) * 0.04, Math.abs(uz) * len + Math.abs(nz) * 0.04, top - 0.42, top - 0.08, scaleRgb(color, 0.7));
    return;
  }
  if (style === 'dome') {
    // A quarter-round profile from the wall out and down, in strips along the window.
    const seg = 5;
    const rise = 0.75;
    const prof = Array.from({ length: seg + 1 }, (_, k) => {
      const a = (k / seg) * (Math.PI / 2);
      return [Math.sin(a) * depth, top - (1 - Math.cos(a)) * rise] as const;
    });
    for (let k = 0; k < seg; k++) {
      const [o0, h0] = prof[k]!;
      const [o1, h1] = prof[k + 1]!;
      const c = scaleRgb(color, 0.9 + 0.1 * (k % 2));
      g.quad(sx + nx * o1, h1, sz + nz * o1, sx + ux * len + nx * o1, h1, sz + uz * len + nz * o1, sx + ux * len + nx * o0, h0, sz + uz * len + nz * o0, sx + nx * o0, h0, sz + nz * o0, uv4, c);
      g.tri(sx, h1, sz, sx + nx * o1, h1, sz + nz * o1, sx + nx * o0, h0, sz + nz * o0, [0, 0, 1, 0, 1, 1], color);
      g.tri(sx + ux * len + nx * o0, h0, sz + uz * len + nz * o0, sx + ux * len + nx * o1, h1, sz + uz * len + nz * o1, sx + ux * len, h1, sz + uz * len, [0, 0, 1, 0, 1, 1], color);
    }
    return;
  }
  const striped = style === 'striped';
  const low = top - 0.45;
  const val = 0.28;
  const stripes = striped ? Math.max(2, Math.round(len / 0.45)) : 1;
  for (let k = 0; k < stripes; k++) {
    const c = striped && k % 2 === 1 ? cream : color;
    const p0x = sx + ux * ((len * k) / stripes);
    const p0z = sz + uz * ((len * k) / stripes);
    const p1x = sx + ux * ((len * (k + 1)) / stripes);
    const p1z = sz + uz * ((len * (k + 1)) / stripes);
    // Sloped top, from the wall out and down.
    g.quad(p0x + nx * depth, low, p0z + nz * depth, p1x + nx * depth, low, p1z + nz * depth, p1x, top, p1z, p0x, top, p0z, uv4, c);
    // Valance hanging from the front edge.
    g.quad(p0x + nx * depth, low - val, p0z + nz * depth, p1x + nx * depth, low - val, p1z + nz * depth, p1x + nx * depth, low, p1z + nz * depth, p0x + nx * depth, low, p0z + nz * depth, uv4, c);
  }
  const ex = sx + ux * len;
  const ez = sz + uz * len;
  g.tri(sx, top, sz, sx + nx * depth, low, sz + nz * depth, sx + nx * depth, low - val, sz + nz * depth, [0, 0, 1, 0, 1, 1], color);
  g.tri(ex + nx * depth, low - val, ez + nz * depth, ex + nx * depth, low, ez + nz * depth, ex, top, ez, [0, 0, 1, 0, 1, 1], color);
}

/** Depth (m) of a planter standing against a wall. */
export const PLANTER_DEPTH = 0.55;

/**
 * A planter box, `w` m long, its back against the wall at (cx, cz): a darker plinth, the body, a lighter rim and the soil
 * under the shrubs, which PropsView draws as leaf cards (`spots`: where each stands).
 */
function planter(g: GeoBuilder, spots: PlanterSpot[], cx: number, cz: number, ux: number, uz: number, y0: number, w: number, r: number): void {
  const nx = -uz;
  const nz = ux;
  const d = PLANTER_DEPTH;
  const body = r < 0.5 ? ([0.56, 0.36, 0.26] as RGB) : ([0.6, 0.6, 0.58] as RGB);
  const px = cx + nx * (0.03 + d / 2);
  const pz = cz + nz * (0.03 + d / 2);
  const span = (a: number, b: number): [number, number] => [Math.abs(ux) * a + Math.abs(nx) * b, Math.abs(uz) * a + Math.abs(nz) * b];
  let [sx, sz] = span(w + 0.04, d + 0.04);
  boxAround(g, px, pz, sx, sz, y0 - 0.02, y0 + 0.12, scaleRgb(body, 0.72));
  [sx, sz] = span(w, d);
  boxAround(g, px, pz, sx, sz, y0 + 0.12, y0 + 0.44, body);
  [sx, sz] = span(w + 0.08, d + 0.06);
  boxAround(g, px + nx * 0.02, pz + nz * 0.02, sx, sz, y0 + 0.44, y0 + 0.52, scaleRgb(body, 1.18));
  [sx, sz] = span(w - 0.1, d - 0.1);
  boxAround(g, px, pz, sx, sz, y0 + 0.52, y0 + 0.545, [0.17, 0.12, 0.08]);
  // One shrub to a metre of box, a little forward of the soil's middle so its leaves stop short of the wall behind.
  const n = Math.max(1, Math.round(w / 1.1));
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n - 0.5;
    spots.push({ x: px + ux * t * w + nx * 0.06, y: y0 + 0.545, z: pz + uz * t * w + nz * 0.06, ux, uz, hash: (r * 7.3 + k * 0.371) % 1 });
  }
}

/** A cantilevered slab over a lobby entrance. */
function canopy(g: GeoBuilder, ax: number, az: number, bx: number, bz: number, ux: number, uz: number, y0: number, y1: number, gap: number, special: Building['special']): void {
  const nx = -uz;
  const nz = ux;
  const len = Math.hypot(bx - ax, bz - az);
  const width = Math.min(len * 0.8, 4.6);
  const depth = Math.min(2.4, Math.max(1.4, gap + 0.8));
  const y = y0 + Math.min(4.3, (y1 - y0) * 0.62);
  const mx = (ax + bx) / 2;
  const mz = (az + bz) / 2;
  const col: RGB = special === 'police' ? [0.05, 0.12, 0.45] : special === 'hospital' ? [0.62, 0.06, 0.06] : [0.12, 0.13, 0.15];
  boxAround(g, mx + nx * (depth / 2), mz + nz * (depth / 2), Math.abs(ux) * width + Math.abs(nx) * depth, Math.abs(uz) * width + Math.abs(nz) * depth, y, y + 0.24, col);
  // A light trim along the front edge.
  boxAround(g, mx + nx * (depth - 0.03), mz + nz * (depth - 0.03), Math.abs(ux) * width + Math.abs(nx) * 0.06, Math.abs(uz) * width + Math.abs(nz) * 0.06, y + 0.24, y + 0.3, [0.75, 0.76, 0.78]);
}

/** Three broad stone steps up to the bank's doors, the top one level with its doorway's floor (BANK_STEP_TOP). */
function steps(g: GeoBuilder, ax: number, az: number, bx: number, bz: number, ux: number, uz: number, y0: number): void {
  const nx = -uz;
  const nz = ux;
  const len = Math.hypot(bx - ax, bz - az);
  const mx = (ax + bx) / 2;
  const mz = (az + bz) / 2;
  const stone: RGB = [0.42, 0.38, 0.31];
  for (let k = 0; k < 3; k++) {
    const depth = 1.05 - k * 0.35;
    const width = len * 0.9 - k * 0.3;
    boxAround(g, mx + nx * (depth / 2), mz + nz * (depth / 2), Math.abs(ux) * width + Math.abs(nx) * depth, Math.abs(uz) * width + Math.abs(nz) * depth, y0 - 0.02, y0 + (BANK_STEP_TOP / 3) * (k + 1), scaleRgb(stone, 1 - k * 0.04));
  }
}

/** The lot a house stands in, if its front is the houses kit's (houses.ts). */
function lotOf(view: CityView, b: Building): HouseLot | undefined {
  return lotsOf(view.world.layout).find((l) => l.building === b);
}

/** Porch deck, a step, two posts and a small roof in front of a house door `along` metres from (ax, az). */
function porch(g: GeoBuilder, ax: number, az: number, ux: number, uz: number, along: number, y0: number, b: Building, lights: NightLights, seed: number, lampOnly = false, sill = HOUSE_SILL): void {
  const nx = -uz;
  const nz = ux;
  const cx = ax + ux * along;
  const cz = az + uz * along;
  const deckW = 2.5;
  const deckD = 1.6;
  const span = (w: number, dpt: number): [number, number] => [Math.abs(ux) * w + Math.abs(nx) * dpt, Math.abs(uz) * w + Math.abs(nz) * dpt];
  const wood: RGB = [0.42, 0.3, 0.21];
  const white: RGB = [0.9, 0.9, 0.87];
  const roofCol: RGB = b.tint > 0.5 ? [0.55, 0.22, 0.18] : [0.32, 0.33, 0.36];
  if (!lampOnly) {
    // Local coordinates along the frontage and out from the door. Keep the approach open on all three sides.
    const part = (s: number, d: number, w: number, depth: number, base: number, top: number, color: RGB) => {
      const [sx, sz] = span(w, depth);
      boxAround(g, cx + ux * s + nx * d, cz + uz * s + nz * d, sx, sz, y0 + base, y0 + top, color);
    };
    const metal = scaleRgb(roofCol, 0.38);
    const roof = 2.75;
    const post = deckW / 2 - 0.12;
    const front = deckD - 0.12;
    part(0, deckD / 2, deckW, deckD, -0.02, sill - 0.012, scaleRgb(wood, 0.5));
    for (let i = 0; i < 10; i++) {
      part(0, (i + 0.5) * 0.16, deckW, 0.155, sill - 0.012, sill, scaleRgb(wood, 0.76 + 0.3 * hashInts(b.id, i) / 4294967296));
    }
    if (sill > 0.1) part(0, deckD + 0.2, 1.4, 0.4, -0.02, sill / 2, [0.6, 0.6, 0.58]);
    for (const side of [-1, 1]) {
      const s = side * post;
      part(s, front, 0.135, 0.135, sill, roof, white);
      part(s, front, 0.235, 0.235, sill, sill + 0.44, scaleRgb(white, 0.74));
      part(s, front, 0.27, 0.27, sill + 0.44, sill + 0.49, white);
      part(s, front, 0.19, 0.19, roof - 0.32, roof - 0.26, white);
      part(s, front, 0.26, 0.26, roof - 0.26, roof - 0.17, white);
      part(s, front / 2, 0.17, front, roof - 0.17, roof, white);
    }
    part(0, front, deckW + 0.06, 0.175, roof - 0.17, roof, white);
    part(0, 0.89, 2.8, 1.78, roof, roof + 0.07, scaleRgb(white, 0.8));
    part(0, 0.925, 2.9, 1.85, roof + 0.07, roof + 0.16, roofCol);
    part(0, 0.94, 2.94, 1.88, roof + 0.16, roof + 0.2, metal);
    // The player's flat has a striped doormat and a letter box opposite the lantern.
    if (sill < 0.1) {
      part(0, 0.55, 1.02, 0.6, sill, sill + 0.012, [0.08, 0.055, 0.034]);
      part(0, 0.55, 0.95, 0.53, sill + 0.012, sill + 0.014, wood);
      for (const d of [0.34, 0.76]) part(0, d, 0.95, 0.026, sill + 0.014, sill + 0.016, metal);
      const mail = hashInts(b.id, 0x9071) % 2 === 0 ? 0.91 : -0.91;
      part(mail, 0.095, 0.37, 0.19, 1.01, 1.32, metal);
      part(mail, 0.112, 0.41, 0.224, 1.32, 1.37, roofCol);
      part(mail, 0.193, 0.23, 0.01, 1.21, 1.24, [0.015, 0.012, 0.01]);
      part(mail, 0.195, 0.13, 0.012, 1.1, 1.16, white);
    }
  }
  // A lamp on the wall beside the door, lit after dark in most houses (fewer after midnight), its light on the deck and
  // the path. (By the player's flat its glow is no wider than it stands off the room behind.)
  const side = hashInts(b.id, 0x9071) % 2 === 0 ? -1 : 1;
  const lx = cx + ux * side * 0.85;
  const lz = cz + uz * side * 0.85;
  const sd = seed - Math.floor(seed);
  // Give the luminous pane a wall-mounted body. The sides are visible coming down Maple on foot.
  const iron: RGB = [0.042, 0.054, 0.051];
  const sconce = (w: number, reach: number, y: number, h: number, tint: RGB) => {
    const [sx, sz] = span(w, reach);
    boxAround(g, lx + nx * reach / 2, lz + nz * reach / 2, sx, sz, y0 + y, y0 + y + h, tint);
  };
  sconce(0.193, 0.128, 2.064, 0.27, iron);
  sconce(0.228, 0.17, 2.331, 0.04, iron);
  if (sill < 0.1) {
    sconce(0.209, 0.153, 2.032, 0.039, iron);
    sconce(0.145, 0.119, 2.367, 0.035, [0.47, 0.28, 0.115]);
    sconce(0.096, 0.082, 2.4, 0.045, iron);
    sconce(0.202, 0.149, 2.254, 0.012, iron);
  }
  lampLens(lights, lx, y0 + 2.2, lz, nx, nz, 0.16, 0.26, 0.14, lampGlow('porch', sd));
  lights.halos.push({ cls: 'porch', x: lx + nx * 0.2, y: y0 + 2.2, z: lz + nz * 0.2, size: sill < 0.1 ? 0.42 : 1.1, seed: sd, color: [0.9, 0.6, 0.3] });
  // On the ground: the deck hides it under itself, and it lies on the step, the path and the lawn beyond (laid on the
  // deck's top it hung in the air past the deck's edge).
  lights.pools.push({ cls: 'porch', x: cx, y: y0 + 0.03, z: cz, nx, nz, w: 3.6, reach: deckD + 2.6, seed: sd, color: POOL_COLOR.porch });
}

/** A sheet-metal hood over a loading-bay door. */
function hood(g: GeoBuilder, ax: number, az: number, bx: number, bz: number, ux: number, uz: number, y0: number, y1: number, lights: NightLights): void {
  const nx = -uz;
  const nz = ux;
  const len = Math.hypot(bx - ax, bz - az);
  // Over the door's housing (0.35-5.05 m across the 6.5 m cell), 0.45 m below the top of the 5 m band.
  const c0 = (0.35 / CELL_DESIGN.rollup.w) * len;
  const c1 = (5.05 / CELL_DESIGN.rollup.w) * len;
  const mx = ax + ux * ((c0 + c1) / 2);
  const mz = az + uz * ((c0 + c1) / 2);
  const y = y0 + (y1 - y0) * (1 - 0.45 / CELL_DESIGN.rollup.h);
  const w = c1 - c0;
  boxAround(g, mx + nx * 0.3, mz + nz * 0.3, Math.abs(ux) * w + Math.abs(nx) * 0.6, Math.abs(uz) * w + Math.abs(nz) * 0.6, y, y + 0.12, [0.3, 0.32, 0.34]);
  // Its lamp on the wall under it, lit all night.
  lampLens(lights, mx, y - 0.2, mz, nx, nz, 0.4, 0.18, 0.12);
  lights.halos.push({ cls: 'lamp', x: mx + nx * 0.25, y: y - 0.2, z: mz + nz * 0.25, size: 1.0, seed: 0, color: [0.95, 0.62, 0.25] });
}

/** Lap boards (m) of a house's gable end, and how far the foot of each stands out over the board below. */
const SIDING_COURSE = 0.2;
const SIDING_LAP = 0.03;
/** Eaves and rake overhang (m) of a pitched roof. */
const EAVES = 0.4;
const ROOF_TRIM: RGB = [0.82, 0.8, 0.74];

/** The colour a facade paints its wall in: the building's tint times its style's base, as the facade shader has it. */
function wallTone(b: Building, color: RGB): RGB {
  const base = linearRgb(FACADE_LOOK[b.style].base);
  return [color[0] * base[0], color[1] * base[1], color[2] * base[2]];
}

/**
 * A quad a, b, c, d whose winding is turned, if need be, so it faces `want` (a direction). c and d may be one point (a
 * triangle): GeoBuilder takes the normal from the first three corners, so the turned quad starts b, a, d.
 */
function facing(g: GeoBuilder, p: ReadonlyArray<readonly [number, number, number]>, want: readonly [number, number, number], color: RGB): void {
  const [a, b, c, d] = p as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const q = n[0]! * want[0] + n[1]! * want[1] + n[2]! * want[2] >= 0 ? [a, b, c, d] : [b, a, d, c];
  g.quad(...q[0]!, ...q[1]!, ...q[2]!, ...q[3]!, [0, 0, 1, 0, 1, 1, 0, 1], color);
}

/**
 * Pitched roof along the longer side, with its trim: the gable ends in the wall's colour (a house's in lap boards round
 * an attic vent), fascia boards along the eaves, barge boards up the rakes and a ridge cap; a house gets a chimney and
 * downpipes at two corners. The county's farmhouses keep their plain roofs.
 */
function gable(roofs: GeoBuilder, relief: GeoBuilder, decor: GeoBuilder, t: Tier, b: Building, wallColor: RGB): void {
  const w = t.maxX - t.minX;
  const d = t.maxZ - t.minZ;
  const h = Math.min(w, d) * 0.35;
  const y = t.y1;
  const roofCol: RGB = b.tint > 0.5 ? [0.55, 0.22, 0.18] : [0.32, 0.33, 0.36];
  const o = EAVES;
  // Local frame: p runs along the ridge, q across it.
  const alongX = w >= d;
  const P = (p: number, q: number, yy: number): [number, number, number] => (alongX ? [p, yy, q] : [q, yy, p]);
  const dirP = (sgn: number): [number, number, number] => (alongX ? [sgn, 0, 0] : [0, 0, sgn]);
  const dirQ = (sgn: number): [number, number, number] => (alongX ? [0, 0, sgn] : [sgn, 0, 0]);
  const p0 = alongX ? t.minX : t.minZ;
  const p1 = alongX ? t.maxX : t.maxZ;
  const q0 = alongX ? t.minZ : t.minX;
  const q1 = alongX ? t.maxZ : t.maxX;
  const qm = (q0 + q1) / 2;
  const half = (q1 - q0) / 2;
  // The two roof slopes.
  for (const s of [-1, 1]) {
    const qe = qm + s * (half + o);
    facing(roofs, [P(p0 - o, qe, y - 0.1), P(p1 + o, qe, y - 0.1), P(p1 + o, qm, y + h), P(p0 - o, qm, y + h)], [dirQ(s)[0], 1, dirQ(s)[2]], roofCol);
  }
  if (b.district === 'country') {
    // The county's farmhouses keep their plain gable ends, in the wall's tint on the roof's material.
    for (const s of [-1, 1]) {
      const pe = s < 0 ? p0 : p1;
      facing(roofs, [P(pe, q0, y), P(pe, q1, y), P(pe, qm, y + h), P(pe, qm, y + h)], dirP(s), wallColor);
    }
    return;
  }
  const house = b.style === 'house';
  const gableCol = wallTone(b, wallColor);
  for (const s of [-1, 1]) {
    const pe = s < 0 ? p0 : p1;
    const out = dirP(s);
    if (house) {
      // Lap boards, each course's foot standing out over the one below.
      const halfAt = (yy: number) => half * Math.max(0, 1 - (yy - y) / h);
      for (let ya = y; ya < y + h - 1e-3; ya += SIDING_COURSE) {
        const yb = Math.min(ya + SIDING_COURSE, y + h);
        const a = pe + s * SIDING_LAP;
        const c = pe + s * 0.004;
        facing(relief, [P(a, qm - halfAt(ya), ya), P(a, qm + halfAt(ya), ya), P(c, qm + halfAt(yb), yb), P(c, qm - halfAt(yb), yb)], out, gableCol);
      }
      // A louvred vent under the apex.
      const vy = y + h * 0.42;
      const vw = Math.min(0.6, half * 0.4);
      const vb = alongX ? { x0: pe - 0.02, x1: pe + s * 0.07, z0: qm - vw / 2, z1: qm + vw / 2 } : { x0: qm - vw / 2, x1: qm + vw / 2, z0: pe - 0.02, z1: pe + s * 0.07 };
      relief.box(Math.min(vb.x0, vb.x1), vy, Math.min(vb.z0, vb.z1), Math.max(vb.x0, vb.x1), vy + vw * 0.75, Math.max(vb.z0, vb.z1), { uv: TRIM_UV, color: ROOF_TRIM });
      const f = pe + s * 0.072;
      const i = 0.06;
      facing(relief, [P(f, qm - vw / 2 + i, vy + i), P(f, qm + vw / 2 - i, vy + i), P(f, qm + vw / 2 - i, vy + vw * 0.75 - i), P(f, qm - vw / 2 + i, vy + vw * 0.75 - i)], out, [0.06, 0.06, 0.07]);
    } else {
      facing(relief, [P(pe, q0, y), P(pe, q1, y), P(pe, qm, y + h), P(pe, qm, y + h)], out, gableCol);
    }
    // Barge boards up both rakes, 0.18 m deep under the roof's edge, just proud of the gable.
    const pb = pe + s * (o + 0.005);
    for (const r of [-1, 1]) {
      const qe = qm + r * (half + o);
      facing(decor, [P(pb, qe, y - 0.1 - 0.18), P(pb, qm, y + h - 0.18), P(pb, qm, y + h + 0.02), P(pb, qe, y - 0.08)], out, ROOF_TRIM);
    }
  }
  // Fascia boards along the eaves, and the ridge cap.
  for (const s of [-1, 1]) {
    const qe = qm + s * (half + o);
    const [ax, , az] = P(p0 - o - 0.02, qe - 0.03, 0);
    const [bx, , bz] = P(p1 + o + 0.02, qe + 0.03, 0);
    relief.box(Math.min(ax, bx), y - 0.28, Math.min(az, bz), Math.max(ax, bx), y - 0.07, Math.max(az, bz), { uv: TRIM_UV, color: ROOF_TRIM, bottom: true });
  }
  {
    const [ax, , az] = P(p0 - o, qm - 0.09, 0);
    const [bx, , bz] = P(p1 + o, qm + 0.09, 0);
    roofs.box(Math.min(ax, bx), y + h - 0.05, Math.min(az, bz), Math.max(ax, bx), y + h + 0.06, Math.max(az, bz), { uv: { kind: 'world', scale: 6 }, color: scaleRgb(roofCol, 0.75) });
  }
  if (!house) return;
  const r = (k: number) => hashInts(b.id, k, 0xc41) / 4294967296;
  // A chimney through one slope near a gable end, in brick or in the wall's render.
  if (r(1) < 0.75) {
    const pc = p0 + (p1 - p0) * (r(2) < 0.5 ? 0.2 : 0.8);
    const qc = qm + (r(3) < 0.5 ? -1 : 1) * Math.min(0.9, half * 0.35);
    const col: RGB = r(4) < 0.55 ? [0.36, 0.15, 0.1] : gableCol;
    const [ax, , az] = P(pc - 0.33, qc - 0.3, 0);
    const [bx, , bz] = P(pc + 0.33, qc + 0.3, 0);
    relief.box(Math.min(ax, bx), y, Math.min(az, bz), Math.max(ax, bx), y + h + 0.9, Math.max(az, bz), { uv: TRIM_UV, color: col, top: false });
    relief.box(Math.min(ax, bx) - 0.06, y + h + 0.9, Math.min(az, bz) - 0.06, Math.max(ax, bx) + 0.06, y + h + 0.98, Math.max(az, bz) + 0.06, { uv: TRIM_UV, color: [0.5, 0.49, 0.46], bottom: true });
  }
  // Downpipes from the eaves at two opposite corners.
  if (b.tiers.length === 1) {
    for (const [pp, s] of [[p0 + 0.16, 1], [p1 - 0.16, -1]] as const) {
      const qe = qm + s * (half + 0.07);
      const [ax, , az] = P(pp - 0.045, qe - 0.045, 0);
      const [bx, , bz] = P(pp + 0.045, qe + 0.045, 0);
      relief.box(Math.min(ax, bx), t.y0, Math.min(az, bz), Math.max(ax, bx), y - 0.2, Math.max(az, bz), { uv: TRIM_UV, color: ROOF_TRIM });
    }
  }
}

/** The width (m) of a building's sign on wall `side`. */
function signWidth(b: Building, side: Side): number {
  return Math.min((side === 'N' || side === 'S' ? rectW(b.rect) : rectD(b.rect)) * 0.8, 16);
}

/**
 * Hangs a sign on wall `side`, 8 cm out: above the ground floor (lobby, shops) when there is one, else from 6 m up;
 * halfway up the wall when `elevated`. All are drawn together (buildSigns).
 */
export function addSign(view: CityView, b: Building, text: string, color: string, side: Side, elevated = false, letters = false): void {
  const r = b.rect;
  const ns = side === 'N' || side === 'S';
  const along = ns ? rectW(r) : rectD(r);
  const w = signWidth(b, side);
  // Centre along the side, from its west (N, S) or north (E, W) end: over the main door when it is
  // in this wall, as near as the sign can get while it stays on the wall; else mid-wall.
  let c = along / 2;
  const door = view.entrances.get(b.id);
  if (door && door.side === side) c = clamp(ns ? door.x - r.minX : door.z - r.minZ, Math.min(along / 2, w / 2 + SIGN_MARGIN), Math.max(along / 2, along - w / 2 - SIGN_MARGIN));
  const h = w * SIGN_ASPECT;
  const bottom = elevated ? Math.min(b.height * 0.56, b.height - h - 1.2) : b.ground !== 'none' ? CURB_H + b.groundH + 0.3 : 6;
  const y = Math.min(b.height - h / 2 - 0.3, bottom + h / 2);
  const off = letters ? BANK_FACE - 0.045 : 0.08;
  const x = ns ? r.minX + c : side === 'E' ? r.maxX + off : r.minX - off;
  const z = ns ? (side === 'S' ? r.maxZ + off : r.minZ - off) : r.minZ + c;
  view.signs.push({ frame: b.frame, building: b.id, text, color, side, x, y, z, w, h, ...(letters && { letters }) });
}

/** Every sign hung on the city's buildings and garages, in one draw. */
export function buildSigns(view: CityView): void {
  const names: Array<{ text: string; color: string }> = [];
  const g = new GeoBuilder();
  for (const s of view.signs) {
    if (s.letters) {
      bronzeLetters(view, s);
      continue;
    }
    let i = names.findIndex((n) => n.text === s.text && n.color === s.color);
    if (i < 0) i = names.push({ text: s.text, color: s.color }) - 1;
    const [ux, uz] = { S: [1, 0], N: [-1, 0], E: [0, -1], W: [0, 1] }[s.side] as [number, number];
    const k = s.w / 2;
    quadUv(g, s.x - ux * k, s.z - uz * k, s.x + ux * k, s.z + uz * k, s.y - s.h / 2, s.y + s.h / 2, signUv(i), WHITE);
    g.stand(s.frame);
  }
  const tex = signsTexture(names);
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.6 });
  view.materials.signs.push(mat);
  view.add(g.build(), mat, { name: 'signs' });
}

/** A name in raised bronze letters on stone: the same cut-out stood off the wall in layers, the sides dark, the face bright. */
function bronzeLetters(view: CityView, s: BuildingSign): void {
  const [ux, uz] = { S: [1, 0], N: [-1, 0], E: [0, -1], W: [0, 1] }[s.side] as [number, number];
  const map = letterTexture(s.text);
  const g = new GeoBuilder(true);
  const layers = 7;
  const k = s.w / 2;
  for (let i = 0; i < layers; i++) {
    const o = (0.09 * i) / (layers - 1);
    const x = s.x - uz * o;
    const z = s.z + ux * o;
    quadUv(g, x - ux * k, z - uz * k, x + ux * k, z + uz * k, s.y - s.h / 2, s.y + s.h / 2, [0, 0, 1, 1], i === layers - 1 ? [0.5, 0.34, 0.14] : [0.09, 0.06, 0.03]);
  }
  g.stand(s.frame);
  const mat = withBuildingFog(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.5, roughness: 0.42, metalness: 0.45 }), 'gta7-bronze-letters', view.buildingU);
  view.kitTextures.push(map);
  view.add(g.build(), mat, { name: 'bank-letters' });
}

/** Vertical quad from (ax, az) to (bx, bz) between heights y0 and y1, facing right of the direction, mapped to an atlas rectangle. */
function quadUv(g: GeoBuilder, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, uv: readonly [number, number, number, number], color: RGB): void {
  const [u0, v0, u1, v1] = uv;
  g.quad(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, [u0, v0, u1, v0, u1, v1, u0, v1], color);
}

/** Axis-aligned box centred on (cx, cz) with the given footprint, between heights y0 and y1 (top and bottom included). */
function boxAround(g: GeoBuilder, cx: number, cz: number, sx: number, sz: number, y0: number, y1: number, color: RGB): void {
  g.box(cx - sx / 2, y0, cz - sz / 2, cx + sx / 2, y1, cz + sz / 2, { uv: { kind: 'unit' }, color, bottom: true });
}

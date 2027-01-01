// Round 2 city look: street-level ground floors, living night windows, the sky and a stable
// environment map. The render modules run headless: the stub header below is copied from
// fix_render.test.ts (a tiny canvas/document stub and a fake WebGLRenderer), with the few extra
// renderer methods that three's CubeCamera and PMREMGenerator call so the real environment bake runs.

// Recorded again for Saint-Azur's names and the longer letters on the hill: against the old tree the hashed rows differ only in names' strings, the
// letters' colliders and nine of the park's trees and bushes by the letters.
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CameraController, FOOT_BOOM, FOOT_BOOM_FAR } from '../../src/render/camera';
import { CityView, frontageSplit, occupancy } from '../../src/render/city';
import { FOLIAGE_FADE_FAR, PropsView, foliagePoints, foliageSpheres } from '../../src/render/props';
import { DOOR_U, storefrontUv } from '../../src/render/textures';
import { FIELD_SWAY, skyNoise } from '../../src/render/skyNoise';
import { CLOUD_MAP } from '../../src/render/cloudMap';
import { Environment, cloudCover, cloudThreshold, starIntensity } from '../../src/render/environment';
import { MARKER_ALPHA, MARKER_BOOM, MARKER_FADE_FAR, MARKER_FADE_NEAR, MarkerView, markerFade } from '../../src/render/markers';
import { GameRenderer } from '../../src/render/renderer';
import { Sim } from '../../src/sim/sim';
import { isSolidForSight, makeRayHit } from '../../src/world/colliders';
import { Helicopter } from '../../src/sim/entities';
import { CURB_H } from '../../src/world/constants';
import { SPECIALS, blockOf, frontages, generateCity, insetRect, mkRect, rectContains, sideHeading, type Building, type Garage, type Prop, type Side } from '../../src/world/layout';
import { GARAGE_EAVE, GARAGE_ROOF, type StaticWorld } from '../../src/world/staticWorld';
import { input, lensAt, makeSim, placeInCar, step, teleport, world } from './helpers';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    // Every other 2D call is a no-op; property writes are kept.
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => ({
    width: 300,
    height: 150,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    getContext: (kind: string) => (kind === '2d' ? ctx2d() : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeWebGLRenderer {
    readonly domElement: unknown;
    readonly info = { autoReset: true, reset: () => {}, render: { calls: 0, triangles: 0 }, programs: [] as unknown[], memory: { geometries: 0, textures: 0 } };
    readonly shadowMap = { enabled: false, type: 0 };
    readonly capabilities = { getMaxAnisotropy: () => 16 };
    // What CubeCamera.update and PMREMGenerator.fromCubemap touch (rendering itself is a no-op).
    readonly xr = { enabled: false };
    readonly coordinateSystem = actual.WebGLCoordinateSystem;
    autoClear = true;
    outputColorSpace = '';
    toneMapping = 0;
    toneMappingExposure = 1;
    private target: unknown = null;
    constructor(params: { canvas?: unknown } = {}) {
      this.domElement = params.canvas ?? new EventTarget();
    }
    setPixelRatio(): void {}
    setSize(): void {}
    getDrawingBufferSize(v: InstanceType<typeof actual.Vector2>): InstanceType<typeof actual.Vector2> {
      return v.set(1280, 720);
    }
    getRenderTarget(): unknown {
      return this.target;
    }
    setRenderTarget(t: unknown): void {
      this.target = t;
    }
    getActiveCubeFace(): number {
      return 0;
    }
    getActiveMipmapLevel(): number {
      return 0;
    }
    setOpaqueSort(): void {}
    setEffects(): void {}
    compile(): void {}
    render(): void {}
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

/** The plan's street-facing distance: a first-tier wall this close to its lot edge faces the street. */
const STREET_FACING_DIST = 10;

/**
 * SHA-256 of the generated layout without the fields this round added to Building; `older`, also without the drowned
 * corners' signals (the props from firstQuaySignal on) and that field, as the layout stood before they stood again.
 */
function layoutHash(older = false): string {
  // Without what the straight grid's street plan adds to it (docs/map-shape.md): its streets, kerbs and coast, and below every frame and outline;
  // and without the docks' fences (world/dockFence.ts), which follow every other prop.
  const { streets: _s, plan: _p, shape: _h, kerbs: _k, coast: _c, beach: _b, firstDockFence, arches, sights, ...rest } = generateCity();
  // The Lakefront's arches and landmarks: none here.
  expect([arches, sights]).toEqual([[], []]);
  // The county's drawn coast (world/country/coast.ts) is another plan's, and so are the islands: here these fields are empty.
  const { coast, shore, isles, ...country } = rest.country;
  expect([coast, shore, isles]).toEqual([[], null, null]);
  // AzurLink's line has a bent plan's names since 682d2ab3 (metres along it, headings, frames): on the grid those metres are z.
  const { line, x, beamY, s0, s1, pylons, stations } = rest.monorail;
  expect(line).toBeNull();
  const monorail = { x, beamY, z0: s0, z1: s1, pylons: pylons.map((q) => ({ x: q.x, z: q.z })), stations: stations.map(({ s: _along, x: _x, frame: _frame, ...st }) => st) };
  const full = { ...rest, monorail, country, props: rest.props.slice(0, firstDockFence) };
  const { firstQuaySignal, ...before } = full;
  const L = older ? { ...before, props: full.props.slice(0, firstQuaySignal) } : full;
  const buildings = L.buildings.map((b) => {
    const r: Record<string, unknown> = { ...b };
    delete r.special;
    delete r.ground;
    delete r.groundH;
    delete r.groundSides;
    return r;
  });
  // Fix pass 3 turned the pier's railing lamps (the lamps on a deck) to face the deck: undo that half turn.
  // The containers along x had a quarter turn that nothing read, their width and depth being swapped already.
  const props = L.props.map((p) => (p.kind === 'lamp' && p.y === 0.45 ? { ...p, rot: p.rot === 0 ? Math.PI : 0 } : p.kind === 'container' && p.w > p.d ? { ...p, rot: Math.PI / 2 } : p));
  return createHash('sha256').update(JSON.stringify({ ...L, buildings, props }, (k, v) => (k === 'outline' || (k === 'frame' && 'rot' in v) ? undefined : v))).digest('hex');
}

interface Wall {
  b: Building;
  side: Side;
  /** 'x' for walls in a plane of constant x (E/W), 'z' for N/S. */
  axis: 'x' | 'z';
  coord: number;
  /** +1 when the outward normal points along +axis. */
  sign: 1 | -1;
  lo: number;
  hi: number;
}

function wallOf(b: Building, side: Side): Wall {
  const t = b.tiers[0]!;
  switch (side) {
    case 'N':
      return { b, side, axis: 'z', coord: t.minZ, sign: -1, lo: t.minX, hi: t.maxX };
    case 'S':
      return { b, side, axis: 'z', coord: t.maxZ, sign: 1, lo: t.minX, hi: t.maxX };
    case 'W':
      return { b, side, axis: 'x', coord: t.minX, sign: -1, lo: t.minZ, hi: t.maxZ };
    case 'E':
      return { b, side, axis: 'x', coord: t.maxX, sign: 1, lo: t.minZ, hi: t.maxZ };
  }
}

/** Every first-tier wall within STREET_FACING_DIST of its lot edge, computed here from scratch. */
function streetWalls(W: StaticWorld): Wall[] {
  const out: Wall[] = [];
  // The city's buildings: Les Collines County's farmhouses and Dry Creek's stores stand on no block.
  for (const b of W.layout.buildings.slice(0, W.layout.country.firstBuilding)) {
    const t = b.tiers[0]!;
    const lot = W.layout.blocks.find((bl) => bl.lot.minX <= t.minX && bl.lot.maxX >= t.maxX && bl.lot.minZ <= t.minZ && bl.lot.maxZ >= t.maxZ)!.lot;
    if (t.minZ - lot.minZ <= STREET_FACING_DIST) out.push(wallOf(b, 'N'));
    if (lot.maxZ - t.maxZ <= STREET_FACING_DIST) out.push(wallOf(b, 'S'));
    if (t.minX - lot.minX <= STREET_FACING_DIST) out.push(wallOf(b, 'W'));
    if (lot.maxX - t.maxX <= STREET_FACING_DIST) out.push(wallOf(b, 'E'));
  }
  return out;
}

interface Tri {
  axis: 'x' | 'z' | null;
  coord: number;
  sign: number;
  lo: number;
  hi: number;
  minY: number;
  maxY: number;
}

/** Triangles of a mesh that stand in a plane of constant x or z, with their extent. */
function verticalTris(mesh: THREE.Mesh): Tri[] {
  const g = mesh.geometry;
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const idx = g.getIndex()!;
  const out: Tri[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const v = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    const xs = v.map((k) => pos.getX(k));
    const ys = v.map((k) => pos.getY(k));
    const zs = v.map((k) => pos.getZ(k));
    const nx = nrm.getX(v[0]!);
    const nz = nrm.getZ(v[0]!);
    let axis: 'x' | 'z' | null = null;
    if (Math.abs(nx) > 0.99) axis = 'x';
    else if (Math.abs(nz) > 0.99) axis = 'z';
    if (!axis) continue;
    const along = axis === 'x' ? zs : xs;
    out.push({
      axis,
      coord: axis === 'x' ? xs[0]! : zs[0]!,
      sign: Math.sign(axis === 'x' ? nx : nz),
      lo: Math.min(...along),
      hi: Math.max(...along),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    });
  }
  return out;
}

/** Triangles lying on a wall's plane, facing out with it, and overlapping its span. */
function onWall(tris: Tri[], w: Wall, eps = 1e-3): Tri[] {
  return tris.filter((t) => t.axis === w.axis && t.sign === w.sign && Math.abs(t.coord - w.coord) < eps && t.hi > w.lo + eps && t.lo < w.hi - eps);
}

/**
 * The doors drawn on a wall, read back from the storefront mesh: for every triangle in the wall's
 * plane mapped inside an atlas cell with a door, the coordinate along the wall (x for N/S walls,
 * z for E/W ones) where that cell's door centre (DOOR_U) lands, whichever way the quad is mapped.
 */
function drawnDoors(mesh: THREE.Mesh, w: Wall): number[] {
  const g = mesh.geometry;
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const idx = g.getIndex()!;
  const cells = Object.entries(DOOR_U).map(([c, u]) => ({ rect: storefrontUv(Number(c)), u }));
  const out: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const v = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    const n = w.axis === 'x' ? nrm.getX(v[0]!) : nrm.getZ(v[0]!);
    const coord = w.axis === 'x' ? pos.getX(v[0]!) : pos.getZ(v[0]!);
    if (Math.abs(n - w.sign) > 1e-3 || Math.abs(coord - w.coord) > 1e-3) continue;
    const along = v.map((k) => (w.axis === 'x' ? pos.getZ(k) : pos.getX(k)));
    if (Math.max(...along) <= w.lo + 1e-3 || Math.min(...along) >= w.hi - 1e-3) continue;
    const us = v.map((k) => uv.getX(k));
    const vs = v.map((k) => uv.getY(k));
    for (const c of cells) {
      const [u0, v0, u1, v1] = c.rect;
      if (Math.min(...us) < u0 - 1e-6 || Math.max(...us) > u1 + 1e-6 || Math.min(...vs) < v0 - 1e-6 || Math.max(...vs) > v1 + 1e-6) continue;
      // Two corners with different u: the door's u lies between them, linearly along the wall.
      const [a, b] = Math.abs(us[0]! - us[1]!) > 1e-9 ? [0, 1] : Math.abs(us[0]! - us[2]!) > 1e-9 ? [0, 2] : [1, 2];
      const ud = u0 + (u1 - u0) * c.u;
      const s = along[a]! + ((ud - us[a]!) * (along[b]! - along[a]!)) / (us[b]! - us[a]!);
      // Each quad is two triangles: keep one copy of its door.
      if (!out.some((o) => Math.abs(o - s) < 1e-3)) out.push(s);
    }
  }
  return out;
}

/** The sign CityView hung on a building. */
function signOf(city: CityView, b: Building): CityView['signs'][number] | undefined {
  return city.signs.find((s) => s.building === b.id);
}

/** A special building's POI and the side its marker faces. */
function specialPoi(W: StaticWorld, b: Building): { side: Side; x: number; z: number } | null {
  const block = blockOf(W.layout, b);
  const def = block ? SPECIALS.find((s) => s.kind === b.special && s.bi === block.bi && s.bj === block.bj) : undefined;
  const poi = def ? W.layout.pois.find((p) => p.id === def.id) : undefined;
  return def && poi ? { side: def.side, x: poi.x, z: poi.z } : null;
}

describe('round 2 city: layout', () => {
  it('ground floors leave the generated layout bit-identical to the base commit', () => {
    // Captured on 8788242 (round 2 base) with the same canonical JSON, re-captured when Hotel Salgado (Vera's
    // SPECIALS row) was added, when the map was broken up and when the ring road was bridged across the bays (docs/map.md),
    // when Hillcrest Green rose into a hill under the SAINT-AZUR letters (the rises, the props lifted onto them)
    // and Azur Point climbed to a bluff (its rise, the lighthouse and the point's props on it), when two cells
    // were rebuilt as Hollister Farm and Eternal Rest Cemetery (the attractions pass), when Turbine Row and
    // Smuggler's Isle were added offshore, when AzurLink's line joined the layout, and on the merged round-2 head, where
    // all four stand together and the trees in front of the letters are bushes; and when Les Collines County joined it
    // (the world's bounds out past it, its land, roads and plots, the causeway's headland, the bridge's deck and
    // parapets, the four props moved out of the links' mouths, its signal heads and lamps), and on the integrated county
    // head, where its traffic made the Hollister T's and the Creek T's heads a stop sign and two lamps each, its
    // landscape rose (Coyote Ridge and the foothills in its rises, the ridge's turbines, the tree belts along its foot
    // and the scrub), its farms were appended (their fields, farmhouses, barns, hedgerows, props and farmyard bays, and
    // the dairy's farmer's spot) and its places theirs (Dry Creek's stores, props, POIs, footpaths and bays, the Moonbeam
    // Drive-In's posts and bays, Gravel Gulch's ramps and decks and its gates at its turns' apexes), and every ramp gained
    // its stunt flag; and when the roadside oddities were appended (the county's `oddities`: its telephone poles and wires,
    // statics, payphone and crop circle, and nine mailboxes and signs in the props), with the county's `approaches` (the drives,
    // signs and turn-offs of the farms, the places and the fire road that the poles keep off); and when Halfmoon Acres'
    // wheat was fenced round, which put 156 fence props between the Acres' bales and its scarecrows, shifting every later
    // prop by 156; and when Les Collines Valley joined it (the world's bounds out to x -2400, the land west of Coyote Ridge
    // with Lake Collines and its coves, the Pass Road and the Valley Loop with the Coyote T's and Valley Cross's stop signs and
    // lamps, five plots, the ridge's pass cut and the moved fire road, trees, scrub (none on the pass's rock walls) and sixth
    // turbine); and when the valley was reshaped (the Valley Loop's nine curves and straights and its plots, Lake Collines's ten
    // holes in the land and the shelf's land with the lake filled in, the pass's bank on its south wall, and seven hills, with
    // their scrub, in the valley); and when the valley's farms were appended after the places (the vineyard's rows' rise and
    // winery, the ranch's house, barn, paddocks and pasture, hay fields, a pumpkin patch, a ruin on the Willow Knoll, and oaks
    // and bushes over the open land, with their props, buildings, garage, bays and fields); and when the valley's farms'
    // review landed (the ranch's two shelters with their walls as solids, and no windpump index, gate or mailbox rotation,
    // vineyard row count, or the one vine run in the winery yard's corner).
    // and Lake Collines and Pinewood (the dock's two piers on the lake, four cabins, some 2,700 pines and a few hundred oaks and bushes in the
    // wood and the valley's north, and the lake's review: a fire break of pines west of the lookout tower's pad, its boulders, the hills' old
    // scrub set aside); all re-recorded once on the merged head, where the passes run places, lakeland, valley's farms, oddities, so
    // the lakeland's props, buildings and decks come before the farms' and the roadside oddities' last; and when the 18
    // signals that drowning the four bays had taken off their corners stood again, appended after every other prop (and
    // `firstQuaySignal` with them); and when the county's shore became bays of sand between headlands of rock, bank and reeds, with
    // its boulders as solids (both cities stand in that county).
    expect(layoutHash()).toBe('b3744bda8fa38f7a533f0ae10d440e09ed14d7ceed89194efa994266ed2facce');
    // And everything older than those 18 as at 28dfbee, before they stood again.
    expect(layoutHash(true)).toBe('6e42d4807be95ad79ae01f2c098589fb8d280dd555e38ced7e8ba71aed4f3d8d');
  });

  it('assigns a ground floor to every building with street frontage, by district and kind', () => {
    const L = generateCity();
    const front = frontages(L);
    const kinds = new Set<string>();
    // The city's buildings: Les Collines County's farmhouses and Dry Creek's stores stand on no block and have no ground
    // floor.
    for (const b of L.buildings.slice(0, L.country.firstBuilding)) {
      const f = front.get(b)!;
      expect(f, `building ${b.id} has a block`).toBeTruthy();
      expect(b.groundSides).toEqual(f.sides);
      if (f.sides.length === 0) {
        expect(b.ground).toBe('none');
        expect(b.groundH).toBe(0);
        continue;
      }
      expect(b.ground).not.toBe('none');
      expect(b.groundH).toBeGreaterThan(2.5);
      expect(b.groundH).toBeLessThanOrEqual(7);
      // Always a real storey above the band.
      expect(b.tiers[0]!.y1 - CURB_H - b.groundH).toBeGreaterThan(2);
      kinds.add(b.ground);
      if (b.style === 'house') expect(b.ground).toBe('house');
      if (b.district === 'downtown') expect(b.ground).toBe('lobby');
      if (b.district === 'docks') expect(b.ground).toBe('loading');
      if (b.district === 'midtown' || b.district === 'southgate' || b.district === 'beachfront') expect(['shops', 'lobby']).toContain(b.ground);
    }
    expect([...kinds].sort()).toEqual(['house', 'loading', 'lobby', 'shops']);
    const sign = (t: string) => L.buildings.find((b) => b.sign?.text === t)!;
    expect(sign('FIRST AZUR BANK').ground).toBe('lobby');
    expect(sign('FIRST AZUR BANK').special).toBe('bank');
    expect(sign('POLICE').ground).toBe('lobby');
    expect(sign('HOSPITAL').ground).toBe('lobby');
    expect(sign('MOREAU').ground).toBe('lobby');
    expect(sign('AZUR BOWL').special).toBe('stadium');
    for (const g of L.buildings.filter((b) => b.sign?.text === 'BANG BANG GUNS')) {
      expect(g.ground).toBe('shops');
      expect(g.special).toBe('gunshop');
    }
    // The safehouse: the house right behind its marker on the sidewalk.
    const safe = L.pois.find((p) => p.id === 'safehouse')!;
    const home = L.buildings
      .filter((b) => b.style === 'house' && b.rect.maxZ < safe.z && safe.x > b.rect.minX && safe.x < b.rect.maxX)
      .sort((a, b) => b.rect.maxZ - a.rect.maxZ)[0]!;
    expect(safe.z - home.rect.maxZ).toBeLessThan(4);
    expect(home.special).toBe('safehouse');
    expect(home.ground).toBe('house');
    expect(home.groundSides).toContain('S');
  });

  it('every wall within 10 m of its lot edge counts as street frontage', () => {
    for (const w of streetWalls(world())) expect(w.b.groundSides, `building ${w.b.id} ${w.side}`).toContain(w.side);
  });
});

describe('round 2 city: ground-floor geometry', () => {
  let W: StaticWorld;
  let city: CityView;
  let front: THREE.Mesh;
  let decor: THREE.Mesh;
  let facades: THREE.Mesh[];

  beforeAll(() => {
    W = world();
    city = new CityView(W);
    front = city.group.getObjectByName('storefronts') as THREE.Mesh;
    decor = city.group.getObjectByName('ground-decor') as THREE.Mesh;
    facades = city.group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.name.startsWith('facade-'));
  });

  it('adds two shadow-casting meshes: storefronts and awnings/canopies/porches', () => {
    expect(front).toBeInstanceOf(THREE.Mesh);
    expect(decor).toBeInstanceOf(THREE.Mesh);
    expect(front.castShadow && decor.castShadow).toBe(true);
    expect(front.material).toBe(city.materials.storefront);
    expect(decor.material).toBe(city.materials.decor);
    expect(front.geometry.getAttribute('aSeed').count).toBe(front.geometry.getAttribute('position').count);
    expect(decor.geometry.getAttribute('position').count).toBeGreaterThan(10_000);
    expect(facades.length).toBe(8);
  });

  it('covers the band of every street-facing wall with frontage quads, and no facade window sits in it', () => {
    const fr = verticalTris(front);
    const fa = facades.flatMap(verticalTris);
    // The Azur Bowl is drawn as a stadium (render/city/setPieces.ts), its podium clad as a concourse.
    const walls = W.layout.buildings.filter((b) => b.special !== 'stadium').flatMap((b) => b.groundSides.map((s) => wallOf(b, s)));
    // Every 10 m wall is among them (plus walls that look across open ground to the street).
    expect(walls.length).toBeGreaterThanOrEqual(streetWalls(W).length);
    let checked = 0;
    for (const w of walls) {
      const top = CURB_H + w.b.groundH;
      const label = `building ${w.b.id} (${w.b.ground}) ${w.side}`;
      const quads = onWall(fr, w);
      expect(quads.length, label).toBeGreaterThan(0);
      // The quads tile the wall from end to end and from the curb to the top of the band: the union of their spans along
      // it (a doorway splits its quad into the wall round it, so spans overlap) is the wall's length.
      const spans = quads.map((q) => [q.lo, q.hi] as const).sort((a, b) => a[0] - b[0]);
      let length = 0;
      let end = -Infinity;
      for (const [lo, hi] of spans) {
        if (hi <= end) continue;
        length += hi - Math.max(lo, end);
        end = hi;
      }
      expect(length, label).toBeCloseTo(w.hi - w.lo, 2);
      expect(Math.min(...quads.map((q) => q.minY)), label).toBeCloseTo(CURB_H, 3);
      expect(Math.max(...quads.map((q) => q.maxY)), label).toBeCloseTo(top, 3);
      // The facade (its window grid) on this wall starts at the top of the band.
      const upper = onWall(fa, w);
      expect(upper.length, label).toBeGreaterThan(0);
      for (const t of upper) expect(t.minY, label).toBeGreaterThanOrEqual(top - 1e-3);
      checked++;
    }
    // 85 blocks and 876 street-facing walls since four bays were drowned (91 blocks and 961 walls before them; docs/map.md),
    // 847 of them with fronts now the stadium's four are its concourse.
    expect(checked).toBeGreaterThan(845);
  });

  it('hangs the big signs above the ground floor', () => {
    let checked = 0;
    for (const b of W.layout.buildings) {
      // The Azur Bowl is drawn as a stadium (render/city/setPieces.ts), not as a block with fronts, signs and parapets.
      if (b.special === 'stadium') continue;
      if (!b.sign || b.ground === 'none') continue;
      const sign = signOf(city, b)!;
      expect(sign, `sign of ${b.sign.text}`).toBeTruthy();
      expect(sign.y - sign.h / 2, b.sign.text).toBeGreaterThanOrEqual(CURB_H + b.groundH);
      expect(sign.y + sign.h / 2, b.sign.text).toBeLessThan(b.height);
      checked++;
    }
    // Seven: the stadium's name is on its cornice, drawn with it (render/city/setPieces.ts).
    expect(checked).toBe(7);
  });

  it('keeps every atlas cell inside its own slot, clear of its neighbours', () => {
    const rects = Array.from({ length: 24 }, (_, c) => storefrontUv(c));
    for (const [i, a] of rects.entries()) {
      expect(a[0]).toBeLessThan(a[2]);
      expect(a[1]).toBeLessThan(a[3]);
      for (const [j, o] of rects.entries()) {
        if (i === j) continue;
        const apart = a[2] <= o[0] || o[2] <= a[0] || a[3] <= o[1] || o[3] <= a[1];
        expect(apart, `cells ${i} and ${j}`).toBe(true);
      }
    }
    // A shop cell without its fascia is the lower part of the same rectangle.
    const full = storefrontUv(1);
    const lower = storefrontUv(1, 0.25, 1);
    expect(lower[1]).toBeCloseTo(full[1], 9);
    expect(lower[3]).toBeLessThan(full[3]);
  });

  it('gives every building with a ground floor at least one frontage quad', () => {
    const fr = verticalTris(front);
    for (const b of W.layout.buildings) {
      // The Azur Bowl is drawn as a stadium (render/city/setPieces.ts), not as a block with fronts, signs and parapets.
      if (b.special === 'stadium') continue;
      if (b.ground === 'none') continue;
      const sides = (['N', 'E', 'S', 'W'] as const).map((s) => wallOf(b, s));
      expect(sides.some((w) => onWall(fr, w).length > 0), `building ${b.id}`).toBe(true);
    }
  });

  it('writes one night seed per building on its facade, different between neighbours', () => {
    const seeds = new Map<number, Set<number>>();
    for (const m of facades) {
      const pos = m.geometry.getAttribute('position');
      const seed = m.geometry.getAttribute('aSeed');
      expect(seed.count).toBe(pos.count);
      for (let i = 0; i < seed.count; i += 4) {
        // The whole part is the tier's roof in decimetres (facadeSeed); the fraction, read back from the float32 as the
        // shader reads it, is whole thousandths to well within the half a thousandth its rounding allows.
        const v = seed.getX(i);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(4096);
        const f = v - Math.floor(v);
        expect(Math.abs(f * 1000 - Math.round(f * 1000))).toBeLessThan(0.3);
        const k = Math.round(f * 1000);
        if (!seeds.has(k)) seeds.set(k, new Set());
      }
    }
    // Plenty of distinct seeds across the 684 buildings.
    expect(seeds.size).toBeGreaterThan(400);
  });
});

describe('round 2 fix: entrances where the sim puts them', () => {
  let W: StaticWorld;
  let city: CityView;
  let front: THREE.Mesh;

  beforeAll(() => {
    W = world();
    city = new CityView(W);
    front = city.group.getObjectByName('storefronts') as THREE.Mesh;
  });

  /** Coordinate of a point along a wall: x for N/S walls, z for E/W ones. */
  const alongOf = (w: Wall, x: number, z: number): number => (w.axis === 'x' ? z : x);

  it("draws every special's door within 2 m along its entrance wall of its POI marker", () => {
    const specials = W.layout.buildings.filter((b) => specialPoi(W, b));
    expect(specials.map((b) => b.special).sort()).toEqual(['bank', 'contactDex', 'contactVera', 'gunshop', 'gunshop', 'hospital', 'police', 'safehouse']);
    for (const b of specials) {
      const poi = specialPoi(W, b)!;
      const w = wallOf(b, poi.side);
      const at = alongOf(w, poi.x, poi.z);
      const label = `${b.special} at (${poi.x}, ${poi.z})`;
      // Gun shops draw a door in every bay; one of them must be at the marker.
      const doors = drawnDoors(front, w);
      expect(doors.length, label).toBeGreaterThan(0);
      expect(Math.min(...doors.map((d) => Math.abs(d - at))), label).toBeLessThanOrEqual(2);
      // CityView.entrances, which the sign follows, is that drawn door.
      const e = city.entrances.get(b.id)!;
      expect(e.side, label).toBe(poi.side);
      expect(Math.min(...doors.map((d) => Math.abs(d - alongOf(w, e.x, e.z)))), label).toBeLessThan(1e-3);
      expect(Math.abs(alongOf(w, e.x, e.z) - at), label).toBeLessThanOrEqual(2);
    }
  });

  it('the drawn bank doors in The Big Score let him in', () => {
    const sim: Sim = makeSim({ ambient: false, police: false });
    for (const id of ['wheels', 'delivery', 'repo', 'loose_lips', 'heatwave']) sim.progress.markDone(id);
    sim.cheats.godMode = true;
    step(sim, 0.1);
    const until = (pred: () => boolean, max: number): void => {
      for (let t = 0; t < max && !pred(); t += 1 / 60) sim.update(1 / 60, input());
      expect(pred()).toBe(true);
    };
    const giver = sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === 'big_score')!;
    teleport(sim, giver.x, giver.z);
    step(sim, 0.1);
    sim.update(1 / 60, input({ interact: true }));
    const m = sim.missions.active!;
    expect(m.def.id).toBe('big_score');
    until(() => m.objectiveText === 'Go to the First Azur Bank', 30);
    // Stand on the steps of the doors drawn in the bank's west wall, 1.2 m out from it.
    const bank = W.layout.buildings.find((b) => b.special === 'bank')!;
    const w = wallOf(bank, 'W');
    const doors = drawnDoors(front, w);
    expect(doors.length).toBe(1);
    teleport(sim, w.coord - 1.2, doors[0]!);
    for (let t = 0; t < 4 && m.objectiveText === 'Go to the First Azur Bank'; t += 1 / 60) sim.update(1 / 60, input({ moveZ: 1, cameraYaw: Math.PI / 2 }));
    expect(m.objectiveText).toBe('Draw a gun and point it at somebody');
  });

  it("hangs each sign over its building's door, centred on it unless that runs it off the wall", () => {
    let checked = 0;
    for (const b of W.layout.buildings) {
      // The Azur Bowl is drawn as a stadium (render/city/setPieces.ts), not as a block with fronts, signs and parapets.
      if (b.special === 'stadium') continue;
      if (!b.sign || b.ground === 'none') continue;
      const sign = signOf(city, b)!;
      const w = wallOf(b, b.sign.side);
      // The main door drawn in the sign's wall: the one in front of the marker (gun shops draw one per bay).
      const poi = specialPoi(W, b);
      const doors = drawnDoors(front, w);
      expect(doors.length, b.sign.text).toBeGreaterThan(0);
      const d = poi ? doors.reduce((p, q) => (Math.abs(q - alongOf(w, poi.x, poi.z)) < Math.abs(p - alongOf(w, poi.x, poi.z)) ? q : p)) : doors[0]!;
      const half = sign.w / 2;
      const c = alongOf(w, sign.x, sign.z);
      // The door is under the sign...
      expect(Math.abs(c - d), b.sign.text).toBeLessThan(half);
      // ...centred on it, or as near as it gets with one end of the sign at the end of the wall.
      const atEnd = Math.min(c - half - w.lo, w.hi - c - half) < 0.5;
      expect(Math.abs(c - d) < 0.05 || atEnd, `${b.sign.text}: sign ${c.toFixed(2)}, door ${d.toFixed(2)}`).toBe(true);
      checked++;
    }
    // The bank, SAPD, the hospital, Moreau Tower, Hotel Salgado and both gun shops (the stadium's name is on its cornice).
    expect(checked).toBe(7);
  });

  it('centres the door of every ordinary lobby on its wall', () => {
    let checked = 0;
    for (const b of W.layout.buildings) {
      if (b.special || b.ground !== 'lobby') continue;
      const doors = b.groundSides.flatMap((side) => drawnDoors(front, wallOf(b, side)).map((d) => ({ d, w: wallOf(b, side) })));
      expect(doors.length, `building ${b.id}`).toBe(1);
      const { d, w } = doors[0]!;
      expect(Math.abs(d - (w.lo + w.hi) / 2), `building ${b.id}`).toBeLessThan(0.05);
      checked++;
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('frontageSplit tiles the wall with regular quads and brings the door to its spot', () => {
    for (let len = 3; len <= 60; len += 0.37) {
      for (const u of [0.3, 0.5, 0.85]) {
        for (const f of [0, 0.07, 0.25, 0.5, 0.71, 0.93, 1]) {
          for (const pull of [2, 0.3]) {
            const at = len * f;
            const s = frontageSplit(len, { at, u, pull });
            const label = `len ${len.toFixed(2)}, u ${u}, spot ${at.toFixed(2)}, pull ${pull}`;
            const e = s.edges;
            expect(e[0], label).toBe(0);
            expect(e[e.length - 1], label).toBe(len);
            const widths = e.slice(1).map((x, i) => x - e[i]!);
            expect(s.door, label).toBeGreaterThanOrEqual(0);
            expect(s.door, label).toBeLessThan(widths.length);
            if (widths.length === 1) continue;
            // No sliver beside the door, and a door quad drawn at most a quarter narrower or wider than its cell.
            for (const x of widths) expect(x, label).toBeGreaterThanOrEqual(4 - 1e-9);
            expect(widths[s.door], label).toBeGreaterThanOrEqual(5 - 1e-9);
            expect(widths[s.door], label).toBeLessThanOrEqual(8 + 1e-9);
            const door = e[s.door]! + widths[s.door]! * (s.mirror ? 1 - u : u);
            if (pull === 2) {
              // Wherever the wall leaves room the door is at the spot; at a wall's end, about half a door quad away.
              expect(Math.abs(door - at), label).toBeLessThanOrEqual(2.6);
              // A 5 m door quad fits round the spot with 4 m to spare on either side.
              const reach = 4 + 5 * Math.max(u, 1 - u);
              if (at >= reach && at <= len - reach) expect(Math.abs(door - at), label).toBeLessThan(0.03);
            } else if (u === 0.5 && f === 0.5 && len >= 13) {
              expect(Math.abs(door - at), label).toBeLessThan(0.03);
            }
          }
        }
      }
    }
    expect(frontageSplit(20, null)).toEqual({ edges: [0, 20 / 3, 40 / 3, 20], door: -1, mirror: false });
  });
});

describe('round 2 city: night and sky helpers', () => {
  it('window occupancy: dark by day, busy in the evening, a few night owls', () => {
    expect(occupancy(12)).toBe(0);
    expect(occupancy(8)).toBe(0);
    expect(occupancy(16.9)).toBe(0);
    expect(occupancy(19)).toBeCloseTo(0.6, 5);
    expect(occupancy(21)).toBeGreaterThanOrEqual(0.5);
    expect(occupancy(4)).toBeLessThanOrEqual(0.2);
    expect(occupancy(6.5)).toBeCloseTo(0.3, 5);
    // Non-increasing from 21:00 to 04:00.
    let prev = occupancy(21);
    for (let h = 21; h <= 28; h += 0.05) {
      const v = occupancy(h % 24);
      expect(v).toBeLessThanOrEqual(prev + 1e-9);
      prev = v;
    }
    for (let h = -24; h < 48; h += 0.37) {
      const v = occupancy(h);
      expect(Number.isFinite(v) && v >= 0 && v <= 0.6 + 1e-9).toBe(true);
    }
  });

  it('clouds always cover part of the sky; stars only shine at night', () => {
    expect(cloudCover(12)).toBeGreaterThan(0);
    expect(cloudCover(12)).toBeCloseTo(0.27, 2);
    expect(cloudCover(2)).toBeGreaterThan(0.15);
    expect(cloudCover(2)).toBeLessThan(0.32);
    expect(starIntensity(12)).toBe(0);
    expect(starIntensity(2)).toBeGreaterThan(0.5);
    expect(starIntensity(23)).toBeGreaterThan(0.5);
    // More cover means a lower threshold on the cumulus noise.
    expect(cloudThreshold(0.35)).toBeGreaterThan(cloudThreshold(0.5));
    expect(cloudThreshold(0.25)).toBeGreaterThan(cloudThreshold(0.35));
    expect(cloudThreshold(0.9)).toBeLessThan(cloudThreshold(0.5));
  });

  it('the cloud threshold really covers the asked share of the sky with the sky noise', () => {
    const { base, fbm } = skyNoise();
    // The field as the maps draw it: the clouds' plan, swayed by the broad noise read on its own turned and longer tile.
    const field = (i: number): number => {
      const k = (i * 7919) % base.length;
      const m = (i * 104729 + 31) % fbm.length;
      return base[k]! / 255 + FIELD_SWAY * (fbm[m]! / 255 - 0.5);
    };
    const N = 200000;
    for (const cover of [0.1, 0.25, 0.35, 0.5, 0.75, 0.95]) {
      const t = cloudThreshold(cover);
      let n = 0;
      for (let i = 0; i < N; i++) if (field(i) > t) n++;
      expect(Math.abs(n / N - cover), `cover ${cover}`).toBeLessThan(0.03);
    }
  });
});

describe('round 2 city: sky and environment map', () => {
  let R: GameRenderer;

  beforeAll(() => {
    R = new GameRenderer(document.createElement('canvas') as unknown as HTMLCanvasElement, world(), { quality: 'high', fov: 68 });
  });

  it('draws the sky after the opaque scene, depth-tested at the far plane', () => {
    const sky = R.env.sky;
    const m = sky.material as THREE.ShaderMaterial;
    expect(sky.renderOrder).toBe(1000);
    expect(m.depthTest).toBe(true);
    expect(m.depthFunc).toBe(THREE.LessEqualDepth);
    expect(m.depthWrite).toBe(false);
    expect(m.transparent).toBe(false);
    expect(m.vertexShader).toContain('gl_Position.z = gl_Position.w');
  });

  it('keeps one environment-map target across re-bakes', () => {
    // An environment map is baked only on a GPU with half-float targets (R probes none here).
    const scene = new THREE.Scene();
    const env = new Environment(scene, R.renderer, { hdr: true });
    const pmrem = (env as unknown as { pmrem: THREE.PMREMGenerator }).pmrem;
    const allocations: THREE.WebGLRenderTarget[] = [];
    const orig = pmrem.fromCubemap.bind(pmrem);
    pmrem.fromCubemap = (tex, target) => {
      const out = orig(tex, target);
      if (!allocations.includes(out)) allocations.push(out);
      return out;
    };
    const cam = R.cameraCtl.camera;
    const focus = new THREE.Vector3();
    env.update(10, focus, cam, 0, R.renderer);
    const first = scene.environment;
    expect(first).toBeTruthy();
    const uuid = first!.uuid;
    // Ten forced re-bakes: clock jumps of more than a quarter hour each.
    for (let i = 1; i <= 10; i++) env.update((10 + i * 1.7) % 24, focus, cam, i, R.renderer);
    expect(scene.environment).toBe(first);
    expect(scene.environment!.uuid).toBe(uuid);
    expect(allocations.length).toBe(1);
    pmrem.fromCubemap = orig;
  });

  it('sets the sky detail per graphics quality', () => {
    const u = (R.env.sky.material as THREE.ShaderMaterial).uniforms;
    const width = (): number => (R.env.clouds!.uniforms.uCloudB.value!.image as { width: number }).width;
    for (const q of ['low', 'medium', 'high'] as const) {
      R.setQuality(q);
      R.render(1 / 60, false);
      expect(u.uFine!.value).toBe(q === 'low' ? 0 : 1);
      expect(width()).toBe(CLOUD_MAP[q].width);
    }
    // A frame's share of a map is no more texels than a small picture: 24576, 8192 and 4608.
    for (const m of Object.values(CLOUD_MAP)) expect((m.width * m.height) / (m.cols * m.rows)).toBeLessThanOrEqual(24576);
  });

  it('lights windows and shops at night and fills unlit walls', () => {
    const city = R.city;
    const facade = city.materials.facades.get('office')!;
    city.update(1, 21.5, 3);
    expect(facade.emissiveIntensity).toBeGreaterThan(1);
    expect(city.materials.storefront!.emissiveIntensity).toBeGreaterThan(1);
    city.update(0, 12, 3);
    expect(facade.emissiveIntensity).toBe(0);
    const env = new Environment(new THREE.Scene(), R.renderer);
    env.update(2, new THREE.Vector3(), R.cameraCtl.camera, 0, R.renderer);
    expect(env.hemi.intensity).toBeGreaterThanOrEqual(0.4 - 1e-9);
    // Sodium-lit streets bounce warm light up.
    expect(env.hemi.groundColor.r).toBeGreaterThan(env.hemi.groundColor.b);
    // The sky adds a warm glow at the horizon, and the fog blends from the plain navy horizon towards it.
    const sky = (env.sky.material as THREE.ShaderMaterial).uniforms;
    const glow = sky.uGlow!.value as THREE.Color;
    const navy = sky.uHorizon!.value as THREE.Color;
    expect(glow.r).toBeGreaterThan(glow.b);
    expect(glow.r).toBeGreaterThan(0.03);
    expect(env.fog.color.r / env.fog.color.b).toBeGreaterThan((navy.r / navy.b) * 3);
    expect(env.fog.color.r).toBeGreaterThan(navy.r * 3);
  });
});

// ---------------------------------------------------------------------------
// Round 2 fix: the camera and street trees (P21 follow-up)

const DT = 1 / 60;
const sightHit = makeRayHit();

/** A foliage material: fadeNearCamera's shader (its varying), or a program that wraps it: the leaves', with each tree's own boughs, and the pines'. */
const fades = (mat: THREE.Material): boolean => mat.onBeforeCompile.toString().includes('vFadeWorld') || /^gta7-foliage/.test(mat.customProgramCacheKey());

/** Share of a frame's pixels (rays through a grid) whose nearest visible leaf is inside the dissolve band. */
function dissolving(props: PropsView, sim: Sim, cam: THREE.PerspectiveCamera, cols: number, rows: number): number {
  const foliage: THREE.Object3D[] = [];
  props.group.traverse((o) => {
    if (o instanceof THREE.InstancedMesh && fades(o.material as THREE.Material)) foliage.push(o);
  });
  // The trees by the models round the camera.
  props.forest.update(cam.position, 1);
  for (const { mesh } of props.forest.stands.flatMap((s) => s.pools)) {
    if (mesh.count === 0) continue;
    mesh.computeBoundingSphere();
    foliage.push(mesh);
  }
  const rc = new THREE.Raycaster();
  cam.updateMatrixWorld(true);
  let n = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      rc.setFromCamera(new THREE.Vector2(((i + 0.5) / cols) * 2 - 1, ((j + 0.5) / rows) * 2 - 1), cam);
      const h = rc.intersectObjects(foliage, false)[0];
      if (!h || h.distance >= FOLIAGE_FADE_FAR) continue;
      const o = rc.ray.origin;
      const d = rc.ray.direction;
      if (!sim.world.grid.raycast(o.x, o.y, o.z, d.x, d.y, d.z, h.distance, sightHit, isSolidForSight)) n++;
    }
  }
  return n / (cols * rows);
}

/** The widest share of one pixel row (rays through a grid) that any one tree or palm trunk covers, buildings in front counted. */
function trunkWidth(sim: Sim, cam: THREE.PerspectiveCamera, trunks: readonly Prop[]): number {
  const cols = 48;
  const rows = 27;
  cam.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  let widest = 0;
  for (let j = 0; j < rows; j++) {
    const covered = new Map<Prop, number>();
    for (let i = 0; i < cols; i++) {
      rc.setFromCamera(new THREE.Vector2(((i + 0.5) / cols) * 2 - 1, ((j + 0.5) / rows) * 2 - 1), cam);
      const o = rc.ray.origin;
      const d = rc.ray.direction;
      let best = Infinity;
      let nearest: Prop | null = null;
      for (const q of trunks) {
        // The drawn trunk: a cylinder of its mean radius up to where the canopy starts.
        const r = (q.kind === 'palm' ? 0.19 : 0.21) * q.scale;
        const top = q.y + (q.kind === 'palm' ? 8.5 : 3.0) * q.scale;
        const ox = o.x - q.x;
        const oz = o.z - q.z;
        const a = d.x * d.x + d.z * d.z;
        const b = ox * d.x + oz * d.z;
        const disc = b * b - a * (ox * ox + oz * oz - r * r);
        if (disc < 0 || a < 1e-9) continue;
        const t = (-b - Math.sqrt(disc)) / a;
        const y = o.y + d.y * t;
        if (t > cam.near && t < best && y > q.y && y < top) {
          best = t;
          nearest = q;
        }
      }
      if (nearest && !sim.world.grid.raycast(o.x, o.y, o.z, d.x, d.y, d.z, best, sightHit, isSolidForSight)) covered.set(nearest, (covered.get(nearest) ?? 0) + 1);
    }
    for (const n of covered.values()) widest = Math.max(widest, n / cols);
  }
  return widest;
}

describe('round 2 fix: the camera and street trees', () => {
  it('the first frame of a new game shows no leaves dissolving, landscape and portrait', () => {
    const props = new PropsView(world());
    for (const [w, h] of [[1280, 720], [390, 844]] as const) {
      const sim = new Sim({ world: world(), ambient: false, police: false, startHour: 15.5 });
      const cam = new CameraController(w / h);
      cam.mode = 'play';
      cam.reset(sim);
      cam.update(DT, sim, false);
      expect(dissolving(props, sim, cam.camera, Math.round(w / 20), Math.round(h / 20)), `${w}x${h}`).toBe(0);
    }
  });

  it("describes the foliage with the drawn geometry's own corners", () => {
    const props = new PropsView(world());
    const meshes: THREE.InstancedMesh[] = [];
    props.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh && fades(o.material as THREE.Material)) meshes.push(o);
    });
    let checked = 0;
    // (The trees': trees.test.ts.)
    for (const kind of ['bush'] as const) {
      const instances = meshes.flatMap((mesh) => ((mesh.userData.propIndices as number[] | undefined) ?? []).map((pi, k) => ({ mesh, k, q: world().layout.props[pi]! }))).filter(({ q }) => q.kind === kind);
      const m = new THREE.Matrix4();
      const v = new THREE.Vector3();
      for (const sample of [0, 7, Math.floor(instances.length / 2), instances.length - 1]) {
        const { mesh, k, q } = instances[sample]!;
        const pos = mesh.geometry.getAttribute('position');
        mesh.getMatrixAt(k, m);
        const spheres = foliageSpheres(q);
        const points = foliagePoints(q);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m);
          // Inside a bounding sphere, and one of the sampled surface points (to what an instance matrix's floats hold: 0.25 mm
          // past 2048 m out, where the valley's scrub stands).
          expect(spheres.some((sp) => Math.hypot(v.x - sp.x, v.y - sp.y, v.z - sp.z) <= sp.r + 3e-4), `${kind} ${k}`).toBe(true);
          let found = false;
          for (let j = 0; j < points.length && !found; j += 3) found = Math.hypot(v.x - points[j]!, v.y - points[j + 1]!, v.z - points[j + 2]!) < 3e-4;
          expect(found, `${kind} ${k}`).toBe(true);
        }
        checked++;
      }
    }
    expect(checked).toBe(4);
  });

  it('the boom stops in front of a trunk it would only have grazed', () => {
    const sim = new Sim({ world: world(), ambient: false, police: false, startHour: 12 });
    const p = sim.player;
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    // A street tree 3 m behind the player, the camera's boom running 0.45 m beside its trunk.
    for (const q of sim.world.layout.props) {
      if (q.kind !== 'tree') continue;
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        const rx = -Math.cos(yaw);
        const rz = Math.sin(yaw);
        // The boom leaves 0.21 m right of the head and ends 0.42 m right: the trunk 0.45 m right of where it passes.
        const side = 0.32 + 0.45;
        p.pos.x = q.x + fx * 3 - rx * side;
        p.pos.z = q.z + fz * 3 - rz * side;
        p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
        if (!sim.world.isFree(p.pos.x, p.pos.z, 0.5) || sim.world.grid.raycast(p.pos.x, p.pos.y + 1.6, p.pos.z, -fx, 0, -fz, 6, sightHit, isSolidForSight)) continue;
        if (sim.world.layout.props.some((o) => o !== q && (o.kind === 'tree' || o.kind === 'palm') && Math.hypot(o.x - p.pos.x, o.z - p.pos.z) < 8)) continue;
        cam.reset(sim);
        cam.yaw = yaw;
        for (let i = 0; i < 60; i++) cam.update(DT, sim, false);
        const c = cam.camera.position;
        const back = (p.pos.x - c.x) * fx + (p.pos.z - c.z) * fz;
        // In front of the trunk (3 m back), with the bark well clear of the lens.
        expect(back).toBeLessThan(3 - 0.3);
        expect(Math.hypot(c.x - q.x, c.z - q.z) - 0.26 * q.scale).toBeGreaterThan(0.35);
        return;
      }
    }
    throw new Error('no open street tree found');
  });

  it('after a reset with a trunk between the camera and the player, the first frame is already in front of it', () => {
    const sim = new Sim({ world: world(), ambient: false, police: false, startHour: 12 });
    const p = sim.player;
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    for (const q of sim.world.layout.props) {
      if (q.kind !== 'tree') continue;
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        // 2.5 m in front of the trunk, the boom running back through it.
        p.pos.x = q.x + fx * 2.5 + Math.cos(yaw) * 0.3;
        p.pos.z = q.z + fz * 2.5 - Math.sin(yaw) * 0.3;
        p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
        if (!sim.world.isFree(p.pos.x, p.pos.z, 0.5) || sim.world.grid.raycast(p.pos.x, p.pos.y + 1.6, p.pos.z, -fx, 0, -fz, 6, sightHit, isSolidForSight)) continue;
        cam.reset(sim);
        // A teleport that keeps facing this way (reset() picks its own yaw; the debug API sets it back).
        cam.yaw = yaw;
        cam.update(DT, sim, false);
        const c = cam.camera.position;
        expect((p.pos.x - c.x) * fx + (p.pos.z - c.z) * fz).toBeLessThan(2.5 - 0.26 * q.scale);
        return;
      }
    }
    throw new Error('no open street tree found');
  });

  it('getting out of a car with a trunk behind him, the first frame on foot is already in front of it', () => {
    const sim = new Sim({ world: world(), ambient: false, police: false, startHour: 12 });
    const p = sim.player;
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    for (const q of sim.world.layout.props) {
      if (q.kind !== 'tree') continue;
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        const x = q.x + fx * 2.5 + Math.cos(yaw) * 0.3;
        const z = q.z + fz * 2.5 - Math.sin(yaw) * 0.3;
        if (!sim.world.isFree(x, z, 1.2) || sim.world.grid.raycast(x, sim.world.groundHeight(x, z) + 1.6, z, -fx, 0, -fz, 6, sightHit, isSolidForSight)) continue;
        // On foot somewhere open, into a car facing away from the trunk, then out of it where he sat.
        cam.reset(sim);
        cam.update(DT, sim, false);
        const v = sim.spawnVehicle('sedan', x, z, yaw);
        sim.seat(p, v, 0);
        for (let i = 0; i < 30; i++) cam.update(DT, sim, false);
        sim.unseat(p);
        p.pos.x = x;
        p.pos.z = z;
        p.pos.y = sim.world.groundHeight(x, z);
        sim.removeVehicle(v);
        cam.update(DT, sim, false);
        const c = cam.camera.position;
        expect((p.pos.x - c.x) * fx + (p.pos.z - c.z) * fz).toBeLessThan(2.5 - 0.26 * q.scale);
        return;
      }
    }
    throw new Error('no open street tree found');
  });

  it('backing up to a trunk behind him, the camera cuts behind it instead of easing back through it', () => {
    const sim = new Sim({ world: world(), ambient: false, police: false, startHour: 12 });
    const p = sim.player;
    for (const q of sim.world.layout.props) {
      if (q.kind !== 'tree') continue;
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        // 4 m in front of the trunk, the boom running back over it, nothing else near.
        p.pos.x = q.x + fx * 4 + Math.cos(yaw) * 0.3;
        p.pos.z = q.z + fz * 4 - Math.sin(yaw) * 0.3;
        p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
        p.heading = yaw;
        if (!sim.world.isFree(p.pos.x, p.pos.z, 0.5) || sim.world.grid.raycast(p.pos.x, p.pos.y + 1.6, p.pos.z, -fx, 0, -fz, 7, sightHit, isSolidForSight)) continue;
        if (sim.world.layout.props.some((o) => o !== q && (o.kind === 'tree' || o.kind === 'palm') && Math.hypot(o.x - p.pos.x, o.z - p.pos.z) < 9)) continue;
        const cam = new CameraController(16 / 9);
        cam.mode = 'play';
        cam.reset(sim);
        cam.yaw = yaw;
        cam.pitch = -0.12;
        for (let f = 0; f < 30; f++) {
          sim.update(DT, input({ cameraYaw: cam.yaw }));
          cam.update(DT, sim, false);
        }
        let closest = Infinity;
        let widest = 0;
        // Two seconds walking backwards, into the trunk and round it.
        for (let f = 0; f < 120; f++) {
          sim.update(DT, input({ moveZ: -1, cameraYaw: cam.yaw }));
          cam.update(DT, sim, false);
          const c = cam.camera.position;
          closest = Math.min(closest, Math.hypot(c.x - q.x, c.z - q.z) - 0.26 * q.scale);
          widest = Math.max(widest, trunkWidth(sim, cam.camera, [q]));
        }
        // Never inside the trunk (easing out drags the camera back through it), never a third of the frame.
        expect(closest).toBeGreaterThan(0.1);
        expect(widest).toBeLessThan(1 / 3);
        return;
      }
    }
    throw new Error('no open street tree found');
  });

  it('walking past rows of street trees, no trunk spans a third of the frame or comes within 0.3 m of the lens', () => {
    const W = world();
    const trees = W.layout.props.filter((q) => q.kind === 'tree');
    const rows: Array<{ a: Prop; heading: number }> = [];
    for (const a of trees) {
      if (rows.length >= 8) break;
      // A tree with the next one of its row 6-16 m further along x or z.
      if (trees.some((q) => q !== a && Math.abs(q.x - a.x) < 0.05 && q.z > a.z + 6 && q.z < a.z + 16)) rows.push({ a, heading: 0 });
      else if (trees.some((q) => q !== a && Math.abs(q.z - a.z) < 0.05 && q.x > a.x + 6 && q.x < a.x + 16)) rows.push({ a, heading: Math.PI / 2 });
    }
    expect(rows.length).toBe(8);
    let walks = 0;
    let widest = 0;
    let closest = Infinity;
    // Sideways offsets from the row: negative is with the trees on his right, the camera's side.
    for (const lat of [-1.2, -0.8, -0.4, 0.4]) {
      for (const { a, heading } of rows) {
        const sim = new Sim({ world: W, ambient: false, police: false, startHour: 12 });
        const p = sim.player;
        const fx = Math.sin(heading);
        const fz = Math.cos(heading);
        const rx = -Math.cos(heading);
        const rz = Math.sin(heading);
        // 3 m short of the tree, the camera settled, then 3 s of walking past it.
        p.pos.x = a.x - fx * 3 + rx * lat;
        p.pos.z = a.z - fz * 3 + rz * lat;
        if (!W.isFree(p.pos.x, p.pos.z, 0.4)) continue;
        p.pos.y = W.groundHeight(p.pos.x, p.pos.z);
        p.heading = heading;
        const cam = new CameraController(16 / 9);
        cam.mode = 'play';
        cam.reset(sim);
        cam.yaw = heading;
        cam.pitch = -0.12;
        const near = W.layout.props.filter((q) => (q.kind === 'tree' || q.kind === 'palm') && Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < 25);
        for (let f = 0; f < 60; f++) {
          sim.update(DT, input({ cameraYaw: cam.yaw }));
          cam.update(DT, sim, false);
        }
        walks++;
        for (let f = 0; f < 180; f++) {
          sim.update(DT, input({ moveZ: 1, cameraYaw: cam.yaw }));
          cam.update(DT, sim, false);
          widest = Math.max(widest, trunkWidth(sim, cam.camera, near));
          const c = cam.camera.position;
          for (const q of near) closest = Math.min(closest, Math.hypot(c.x - q.x, c.z - q.z) - 0.26 * q.scale);
        }
      }
    }
    expect(walks).toBeGreaterThanOrEqual(24);
    expect(widest).toBeLessThan(1 / 3);
    expect(closest).toBeGreaterThan(0.3);
  });
});

// ---------------------------------------------------------------------------
// Round 2 fix 2: garage roofs in the sight grid

/** Removes every police car and officer, leaving the helicopters: what they see is all the police see. */
function helisOnly(sim: Sim): void {
  for (const v of sim.vehicles) if (v.owner === 'police' && v.driver !== sim.player) sim.removeVehicle(v);
  for (const c of sim.characters) if (c.isLaw) sim.removeCharacter(c);
}

/**
 * A garage's bay, its centre, and the way out of it (the side its opening faces): inside the walls, short of the first
 * 1.5 m at the opening, as layout.ts gives a place's POI (Hollister Farm's barn has no POI, but the same bay).
 */
function bayOf(g: Garage): { bay: { minX: number; minZ: number; maxX: number; maxZ: number }; heading: number; cx: number; cz: number; fx: number; fz: number; depth: number } {
  const r = g.rect;
  const i = insetRect(r, 1.1);
  const b = g.side === 'N' ? mkRect(i.minX, r.minZ + 1.5, i.maxX, i.maxZ) : g.side === 'S' ? mkRect(i.minX, i.minZ, i.maxX, r.maxZ - 1.5) : g.side === 'E' ? mkRect(i.minX, i.minZ, r.maxX - 1.5, i.maxZ) : mkRect(r.minX + 1.5, i.minZ, i.maxX, i.maxZ);
  const heading = sideHeading(g.side);
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  // Half the bay's extent along the way out.
  const depth = (Math.abs(fx) * (b.maxX - b.minX) + Math.abs(fz) * (b.maxZ - b.minZ)) / 2;
  return { bay: b, heading, cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, fx, fz, depth };
}

describe('round 2 fix 2: garages hide the bay from above', () => {
  it('draws each garage roof where its collider is', () => {
    const W = world();
    const mesh = new CityView(W).group.getObjectByName('garages') as THREE.Mesh;
    const pos = mesh.geometry.getAttribute('position');
    const nrm = mesh.geometry.getAttribute('normal');
    // Lou's, three spray shacks and Hollister Farm's barn, the barns of Les Collines County's four farms and the Lazy Q Ranch's.
    expect(W.layout.garages.length).toBe(10);
    for (const g of W.layout.garages) {
      const poi = W.layout.pois.find((p) => p.id === g.poi);
      if (poi) expect(bayOf(g).bay, g.poi).toEqual(poi.bay);
      // The roof slab's top face: the upward faces at the top of the slab over this garage.
      const top = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        if (nrm.getY(i) < 0.99 || Math.abs(pos.getY(i) - (g.height + GARAGE_ROOF)) > 1e-3) continue;
        if (x < g.rect.minX - 2 || x > g.rect.maxX + 2 || z < g.rect.minZ - 2 || z > g.rect.maxZ + 2) continue;
        top.minX = Math.min(top.minX, x);
        top.minZ = Math.min(top.minZ, z);
        top.maxX = Math.max(top.maxX, x);
        top.maxZ = Math.max(top.maxZ, z);
      }
      const roofs = W.grid.colliders.filter((c) => !c.circle && Math.abs(c.y0 - g.height) < 1e-9 && Math.abs(c.y1 - g.height - GARAGE_ROOF) < 1e-9 && rectContains(g.rect, c.cx, c.cz));
      expect(roofs.length, g.poi).toBe(1);
      const c = roofs[0]!;
      expect(c.tag, g.poi).toBe('wall');
      for (const k of ['minX', 'minZ', 'maxX', 'maxZ'] as const) expect(Math.abs(c[k] - top[k]), `${g.poi} ${k}`).toBeLessThan(1e-3);
      expect(c.maxX - c.minX - (g.rect.maxX - g.rect.minX)).toBeCloseTo(2 * GARAGE_EAVE, 9);
    }
  });

  it('no helicopter round the orbit or overhead sees into a garage bay, though it sees the street in front', () => {
    const sim = makeSim({ startHour: 12 });
    for (const g of sim.world.layout.garages) {
      const { cx, cz, fx, fz, depth } = bayOf(g);
      // The road 6 m beyond the sidewalk in front of the opening.
      const sx = cx + fx * (depth + 1.5 + 10);
      const sz = cz + fz * (depth + 1.5 + 10);
      const gy = sim.world.groundHeight(cx, cz);
      let n = 0;
      let bay = 0;
      let street = 0;
      // The orbit's radii (24, 16 and 8 m) and beyond, all the way round, low and high.
      for (const r of [0, 8, 16, 24, 32, 40]) {
        for (let a = 0; a < 360; a += 10) {
          for (const up of [30, 36, 42]) {
            const h = new Helicopter(sim.newId(), cx + Math.cos((a * Math.PI) / 180) * r, gy + up, cz + Math.sin((a * Math.PI) / 180) * r);
            n++;
            if (sim.wanted.heliSees(h, cx, cz)) bay++;
            if (sim.wanted.heliSees(h, sx, sz)) street++;
          }
        }
      }
      expect(bay, g.poi).toBe(0);
      expect(street / n, g.poi).toBeGreaterThan(0.9);
    }
  });

  it('a car hidden in a garage bay loses the helicopter: the stars flash, then clear', () => {
    for (const g of world().layout.garages) {
      const sim = makeSim({ startHour: 12 });
      sim.clock.rate = 0;
      const { cx, cz, heading } = bayOf(g);
      placeInCar(sim, sim.spawnVehicle('sedan', cx, cz, heading + Math.PI));
      sim.wanted.setLevel(3);
      sim.helis.push(new Helicopter(sim.newId(), cx + 20, sim.world.groundHeight(cx, cz) + 36, cz));
      let flashed = -1;
      let cleared = -1;
      for (let i = 0; i < 1000 && cleared < 0; i++) {
        helisOnly(sim);
        sim.update(0.1, input());
        if (flashed < 0 && sim.wanted.searching) flashed = sim.time;
        if (sim.wanted.level === 0) cleared = sim.time;
      }
      expect(sim.helis.some((h) => !h.removed && Math.hypot(h.pos.x - cx, h.pos.z - cz) < 60), g.poi).toBe(true);
      // Once the police are no longer told where he is (13 s at 3 stars), the stars flash 2.5 s later...
      expect(flashed, g.poi).toBeGreaterThan(0);
      expect(flashed, g.poi).toBeLessThan(16.5);
      // ...and hiding clears them (2.6 x 28 s unseen).
      expect(cleared, g.poi).toBeGreaterThan(0);
      expect(cleared, g.poi).toBeLessThan(95);
    }
  });

  it('a helicopter that watched the car drive in still turns the respray down, and the roof lets even a bus in', () => {
    for (const [id, kind] of [['spray_hill', 'sedan'], ['spray_docks', 'bus'], ['spray_south', 'van']] as const) {
      const sim = makeSim({ startHour: 12 });
      sim.clock.rate = 0;
      sim.cheats.godMode = true;
      sim.missions.noBust = true;
      sim.progress.addMoney(5000);
      const poi = sim.world.layout.pois.find((p) => p.id === id)!;
      const { cx, cz, fx, fz, depth } = bayOf(sim.world.layout.garages.find((g) => g.poi === id)!);
      // On the road 14 m out from the bay, facing in, with a helicopter over him.
      const sx = cx + fx * (depth + 14);
      const sz = cz + fz * (depth + 14);
      const car = sim.spawnVehicle(kind, sx, sz, poi.heading + Math.PI);
      placeInCar(sim, car);
      const texts: string[] = [];
      sim.events.on('message', (e) => texts.push(e.text));
      sim.wanted.setLevel(3);
      sim.helis.push(new Helicopter(sim.newId(), sx, sim.world.groundHeight(sx, sz) + 36, sz));
      const money = sim.progress.money;
      // Past the 13 s response phase, the helicopter watching him...
      step(sim, 14, () => {
        helisOnly(sim);
        return input();
      });
      expect(sim.wanted.searching, id).toBe(false);
      // ...he drives in slowly and stops in the middle of the bay.
      step(sim, 8, () => {
        helisOnly(sim);
        const ahead = (car.pos.x - cx) * fx + (car.pos.z - cz) * fz;
        return ahead > 0.5 ? input({ throttle: car.speed > 6 ? 0 : 0.6 }) : input({ brake: 1 });
      });
      expect(rectContains(poi.bay!, car.pos.x, car.pos.z), `${id} ${kind}`).toBe(true);
      expect(texts, id).toContain('Spray Shack: They saw you drive in!');
      expect(sim.wanted.level, id).toBe(3);
      expect(sim.progress.money, id).toBe(money);
    }
  });
});

// ---------------------------------------------------------------------------
// Round 2 fix 2: the on-foot camera next to a trunk

describe('round 2 fix 2: trunk cuts with hysteresis', () => {
  /**
   * An idle player in front of open street trees, 1.4-2.4 m from the trunk and up to 1.2 m to either
   * side, the camera settled looking away from it, then two seconds of a slow look round: the yaw
   * swept `amp` degrees either way at 1 Hz. Counts frames where the camera jumps over 0.8 m.
   */
  function panSweep(aiming: boolean, amp: number): { cases: number; cuts: number; maxJump: number } {
    const W = world();
    const sim = new Sim({ world: W, ambient: false, police: false, startHour: 12 });
    const p = sim.player;
    const trees = W.layout.props.filter((q) => q.kind === 'tree');
    let cases = 0;
    let cuts = 0;
    let maxJump = 0;
    let tested = 0;
    for (const q of trees) {
      if (tested >= 6) break;
      if (W.layout.props.some((o) => o !== q && (o.kind === 'tree' || o.kind === 'palm') && Math.hypot(o.x - q.x, o.z - q.z) < 9)) continue;
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);
        const rx = -Math.cos(yaw);
        const rz = Math.sin(yaw);
        // Open ground in front of the trunk and nothing solid behind it for 7 m.
        const ox = q.x + fx * 2;
        const oz = q.z + fz * 2;
        if (!W.isFree(ox, oz, 0.6) || W.grid.raycast(ox, W.groundHeight(ox, oz) + 1.6, oz, -fx, 0, -fz, 7, sightHit, isSolidForSight)) continue;
        tested++;
        for (let D = 1.4; D <= 2.401; D += 0.05) {
          for (let lat = -0.75; lat <= 1.201; lat += 0.15) {
            p.pos.x = q.x + fx * D - rx * lat;
            p.pos.z = q.z + fz * D - rz * lat;
            if (!W.isFree(p.pos.x, p.pos.z, 0.35)) continue;
            p.pos.y = W.groundHeight(p.pos.x, p.pos.z);
            p.heading = yaw;
            const cam = new CameraController(16 / 9);
            cam.mode = 'play';
            cam.reset(sim);
            cam.yaw = yaw;
            cam.pitch = -0.12;
            for (let i = 0; i < 90; i++) cam.update(DT, sim, aiming);
            const prev = cam.camera.position.clone();
            for (let i = 0; i < 120; i++) {
              cam.yaw = yaw + ((amp * Math.PI) / 180) * Math.sin(2 * Math.PI * i * DT);
              cam.update(DT, sim, aiming);
              const jump = cam.camera.position.distanceTo(prev);
              maxJump = Math.max(maxJump, jump);
              if (jump > 0.8) cuts++;
              prev.copy(cam.camera.position);
            }
            cases++;
          }
        }
        break;
      }
    }
    expect(tested).toBe(6);
    return { cases, cuts, maxJump };
  }

  it('a few degrees of look round beside a street tree never cuts the camera back and forth, on foot or aiming', () => {
    for (const [aiming, amp] of [[false, 3], [true, 3], [false, 8]] as const) {
      const r = panSweep(aiming, amp);
      const label = `${aiming ? 'aiming' : 'on foot'}, +-${amp} degrees: ${JSON.stringify(r)}`;
      expect(r.cases, label).toBeGreaterThan(1000);
      expect(r.cuts, label).toBe(0);
      expect(r.maxJump, label).toBeLessThan(0.8);
    }
  });
});

// ---------------------------------------------------------------------------
// Round 2 fix 2: markers next to the camera

describe('round 2 fix 2: markers fade out next to the camera', () => {
  /**
   * The drawn markers that the frame's edge cuts within 6 m of the camera: of the vertices of their visible beam and icon
   * (any opacity above none) within 6 m, some are in the frame and some out of it (or behind the camera).
   */
  function cutMarkers(view: MarkerView, cam: THREE.PerspectiveCamera): THREE.Object3D[] {
    cam.updateMatrixWorld(true);
    view.group.updateMatrixWorld(true);
    const out: THREE.Object3D[] = [];
    const v = new THREE.Vector3();
    for (const g of view.group.children) {
      if (!g.visible) continue;
      let inside = 0;
      let outside = 0;
      for (const o of g.children) {
        if (!(o instanceof THREE.Mesh) || !o.visible || o.scale.x <= 0 || (o.material as THREE.Material).opacity <= 0) continue;
        const pos = o.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          if (v.distanceTo(cam.position) > 6) continue;
          const s = v.clone().project(cam);
          if (s.z > -1 && s.z < 1 && Math.abs(s.x) <= 1 && Math.abs(s.y) <= 1) inside++;
          else outside++;
        }
      }
      if (inside > 0 && outside > 0) out.push(g);
    }
    return out;
  }

  it('the first frame of a new game, turned up to 5 degrees either way, cuts no column by the frame near the camera: a ring on the ground at most', () => {
    let cut = 0;
    for (const [w, h] of [[1280, 720], [1600, 900], [800, 600], [390, 844]] as const) {
      for (let deg = -5; deg <= 5; deg += 0.5) {
        const sim = new Sim({ world: world(), ambient: false, police: false, startHour: 15.5 });
        const cam = new CameraController(w / h);
        cam.mode = 'play';
        cam.reset(sim);
        cam.yaw += (deg * Math.PI) / 180;
        cam.update(DT, sim, false);
        const view = new MarkerView();
        view.syncMarkers(sim.interactions.markers, 0, cam.camera, sim.playerPos(), false, Infinity, cam.markerView() ?? undefined, (x, z) => sim.world.groundHeight(x, z));
        // The safehouse save marker is 3.2 m from the spawn: drawn whole there, it filled the right edge of a landscape frame.
        expect(sim.interactions.markers.some((m) => m.kind === 'save' && Math.hypot(m.x - sim.player.pos.x, m.z - sim.player.pos.z) < 4)).toBe(true);
        for (const g of cutMarkers(view, cam.camera)) {
          const beam = g.getObjectByName('beam')!;
          const label = `${w}x${h}, ${deg} degrees: fade ${g.userData.fade}, ring ${g.userData.ring}`;
          // Drawn at all, it is drawn: no sliver of a fade.
          expect(g.userData.fade as number, label).toBeGreaterThanOrEqual(1e-3);
          // A ring on the ground, its wall no taller than the ring's.
          expect(beam.scale.y, label).toBeLessThan(0.2);
          cut++;
        }
      }
    }
    // (Turned a few degrees toward it, the save marker's ring is cut by the frame's edge: it is in the frame at some of these.)
    expect(cut).toBeGreaterThan(0);
  });

  it('a marker fades out only once the camera is about to pass through it', () => {
    const view = new MarkerView();
    const m = { id: 'save:t', kind: 'save' as const, x: 10, z: 20, radius: 1.5, label: '', color: 0x55ccff, ref: '' };
    // The camera `back` m from it looking at it along +x, on the foot boom (the frame CameraController.markerView gives).
    // `fade` is how much of it is drawn, of the form its share of the frame gives it (marker_cover.test.ts).
    const drawn = (back: number): { visible: boolean; fade: number } => {
      view.syncMarkers([m], 0, lensAt(m.x - back, 2.0, m.z, 1, 0, 0), undefined, false, Infinity, { dx: 1, dz: 0, boom: FOOT_BOOM });
      const g = view.group.children[0]!;
      return { visible: g.visible, fade: g.visible ? (g.userData.fade as number) : 0 };
    };
    // The fade draws that share of the form: the camera held where it is, his depth (the view's boom) moved so the marker
    // stands at the fade's middle, the beam's opacity and the diamond's size are half of what they are drawn in full.
    const at = (boom: number) => {
      view.syncMarkers([m], 0, lensAt(m.x - FOOT_BOOM, 2.0, m.z, 1, 0, 0), undefined, false, Infinity, { dx: 1, dz: 0, boom });
      const g = view.group.children[0]!;
      return { alpha: ((g.getObjectByName('beam') as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity, icon: g.getObjectByName('icon')!.scale.x };
    };
    const whole = at(FOOT_BOOM + MARKER_FADE_FAR);
    const halfWay = at(FOOT_BOOM + (MARKER_FADE_NEAR + MARKER_FADE_FAR) / 2);
    expect(whole.alpha).toBeGreaterThan(0.1);
    expect(halfWay.alpha / whole.alpha).toBeCloseTo(0.5, 6);
    expect(halfWay.icon / whole.icon).toBeCloseTo(0.5, 6);
    // As deep in the view as he would be standing in it, the camera a boom behind him: drawn in full, as it is a little nearer.
    expect(drawn(FOOT_BOOM)).toEqual({ visible: true, fade: 1 });
    expect(drawn(FOOT_BOOM - MARKER_FADE_FAR)).toEqual({ visible: true, fade: 1 });
    // Fading on the way in...
    const half = drawn(FOOT_BOOM - (MARKER_FADE_NEAR + MARKER_FADE_FAR) / 2);
    expect(half.visible).toBe(true);
    expect(half.fade).toBeCloseTo(0.5, 6);
    // ...and gone MARKER_FADE_NEAR nearer the lens than he is, as in the New Game frame (the safehouse marker 1.7 m deep).
    expect(drawn(FOOT_BOOM - MARKER_FADE_NEAR).visible).toBe(false);
    expect(drawn(1.7).visible).toBe(false);
    expect(drawn(0.5).visible).toBe(false);
    // On the far zoom's longer boom the same marker fades further out; with no view (the chase camera, the scope) by its
    // distance from the lens against MARKER_BOOM.
    view.syncMarkers([m], 0, lensAt(m.x - FOOT_BOOM, 2.0, m.z, 1, 0, 0), undefined, false, Infinity, { dx: 1, dz: 0, boom: FOOT_BOOM_FAR });
    expect(view.group.children[0]!.visible).toBe(false);
    view.syncMarkers([m], 0, lensAt(m.x - MARKER_BOOM, 2.0, m.z, 1, 0, 0));
    expect(view.group.children[0]!.userData.fade).toBe(1);
    // Without a camera (title screen, tests) every marker is drawn in full, a whole column...
    view.syncMarkers([m], 0);
    expect(view.group.children[0]!.visible).toBe(true);
    expect((((view.group.children[0]!.getObjectByName('beam') as THREE.Mesh).material) as THREE.MeshBasicMaterial).opacity).toBe(MARKER_ALPHA);
    // ...and so is the one he stands in, the camera pulled in close by a wall or an aim.
    view.syncMarkers([m], 0, lensAt(m.x - 2.4, 2.3, m.z, 1, 0, 0), { x: m.x - 0.6, z: m.z });
    expect(view.group.children[0]!.visible).toBe(true);
    expect(view.group.children[0]!.userData.fade).toBe(1);
    // Stepping off it, it fades out over the next metre of his walk (r2_fix3_actors), not in one frame.
    view.syncMarkers([m], 0, lensAt(m.x - 2.4, 2.3, m.z, 1, 0, 0), { x: m.x - 2.6, z: m.z });
    expect(view.group.children[0]!.visible).toBe(false);
    // High above it, as close over the ground: far from the marker itself.
    expect(markerFade({ x: m.x, y: 30, z: m.z }, m.x, m.z)).toBe(1);
    // Every material a marker view had goes with it.
    const beam = view.group.children[0]!.getObjectByName('beam') as THREE.Mesh;
    let disposed = false;
    (beam.material as THREE.Material).addEventListener('dispose', () => (disposed = true));
    view.syncMarkers([], 1);
    expect(view.group.children.length).toBe(0);
    expect(disposed).toBe(true);
  });
});

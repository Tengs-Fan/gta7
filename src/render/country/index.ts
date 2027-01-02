// Les Collines County's static geometry (world/country): its ground and beaches, the causeway's verges, the roads with
// their markings and reflector posts and the links' mouths, and the Southgate Bridge's arch. The county is drawn in 256 m
// cells, each hidden on every tier once the camera is COUNTRY_FOG_MARGIN past the fog's far end from it, where it has long
// faded into the sky; the city's own buildings never come here, so CityView keeps its skyline. The ground's cells are
// drawn finer near the camera and coarser beyond COUNTRY_NEAR, and those under Coyote Ridge and the foothills keep their
// outline in the haze past the cull (ground.ts). The content passes (the landscape, the farms, the places) add their
// meshes through add() too; the farms' crops near the camera and the windpump's wheel, and the places' neon and the
// drive-in's screen, move in update(). The countryside's life (life/index.ts: crows, the dairy's dog, the crop-duster, the
// combine, the balloon) is a pass of its own, driven by the renderer.

import * as THREE from 'three';
import type { ViewState } from '../../sim/viewState';
import type { Rect } from '../../world/layout';
import type { StaticWorld } from '../../world/staticWorld';
import type { CityView } from '../city';
import { facadeTexturesOf } from '../city/facadeShader';
import type { WindUniforms } from '../props';
import { COUNTRY_CELL, COUNTRY_FOG_MARGIN, COUNTRY_NEAR, CROP_RING, FLOWER_RING, type FlowerRing, type QualityTier } from '../quality';
import { spatialGeometry, StaticVisibility, useStaticBounds } from '../spatial';
import { buildSkyTram } from './skyTram';
import { buildPilotRock } from './pilotRock';
import { buildPilotLight } from './pilotLight';
import { buildPilotOrcas } from './pilotOrcas';
import { buildAlpine, buildCrown } from './alpine';
import type { SeaUniforms } from '../sea';
import type { FallingPosts } from './fallingPosts';
import { buildFallsSigns } from './fallsSigns';
import { buildFallsBridge } from './fallsBridge';
import { buildOpalFalls } from './opalFalls';
import { buildOpalRock } from './opalRock';
import { buildGrotto } from './grotto';
import { buildCavern } from './cavern';
import { buildHighline } from './highline';
import { buildKestrelTrail } from './kestrelTrail';
import { buildMountainSafety } from './mountainSafety';
import { POSTER_FRAME } from '../../world/country/kestrelVenues';
import { TRAM_STOPS } from '../../world/country/kestrelLift';
import { buildKestrelPoster } from './kestrelPoster';
import { buildKestrelDeck } from './kestrelDeck';
import { KestrelTracks } from './kestrelTracks';
import { LodgeFire } from './kestrelFire';
import { buildKestrelCounter } from './kestrelCounter';
import { buildKestrelLodge } from './kestrelLodge';
import { LODGE } from '../../world/country/kestrelRoute';
import { buildBridge } from './bridge';
import { buildWestPlaza } from './westPlaza';
import { buildServiceBays } from './serviceBays';
import { buildHarbour } from './harbour';
import { buildStreetPieces } from './streetPieces';
import { buildClubhouse } from './paddlers';
import type { DialMark } from '../../audio/radio';
import { buildMeridian } from './meridian';
import { buildHall } from './tideglassHall';
import { Campfire } from './campfire';
import { buildDriveIn } from './driveIn';
import { FarmsView } from './farms';
import { FieldsView } from './fields';
import { buildCountryGround } from './ground';
import { buildShoreThings } from './shoreThings';
import type { LodBatch } from '../city/kitLod';
import { buildHills, rockMaterial } from './hills';
import { buildPassWatch } from './passWatch';
import { buildSouthCove, hangJuniperBell } from './southCove';
import { setLandTier, shoreStones, type LandMap } from './land';
import { CountryLife } from './life';
import { CliffView } from './life/cliff';
import { PlacesKit } from './kit';
import { buildMailRound } from './mailRound';
import type { GroveWindow } from './groveHouse';
import { buildCountryLetters } from './letterProps';
import { buildLakeMail } from './lakeMail';
import { buildLake } from './lake';
import { buildOddities } from './oddities';
import { buildPoles } from './poles';
import { RanchView } from './ranch';
import { Reflectors } from './reflectors';
import { buildCountryRoads } from './roads';
import { buildTown } from './town';
import { buildClutter } from './clutter';
import { buildTrack } from './track';
import { ValleyView } from './valley';
import { buildWayfinding } from './wayfinding';
import { CRAG_RING } from './crags';
import { vergeGeometry, VERGE_RING } from './verges';
import { buildWoods } from './woods';
import { Meadow } from './meadow';

/** The kinds of tufts drawn within a ring of the camera. */
export type FlowerKind = 'patch' | 'tussock' | 'verge';

/** Where the camera is, as the frame's updates see it. */
export interface Camera {
  x: number;
  y: number;
  z: number;
}

export interface GroundCell {
  bounds: Rect;
  near: THREE.Mesh[];
  far: THREE.Mesh[];
  silhouette: boolean;
  distant: boolean;
  /**
   * Rock sheets (crags.ts): their near meshes are drawn within the tier's CRAG_RING, not COUNTRY_NEAR, and made by this the
   * first time, one cell a frame.
   */
  crags?: (() => void) | 'made';
}

export class CountryView {
  readonly group = new THREE.Group();
  /** What moves or follows the camera (the crops round it, the windpump's wheel): no cells. */
  readonly moving = new THREE.Group();
  clubTuning?: () => DialMark | undefined;
  /** The reflector posts along the roads, whose glows the renderer asks for each frame. */
  reflectors!: Reflectors;
  private readonly visibility = new StaticVisibility();
  /** The ground's cells, each drawn by its near or its far meshes (addCell). */
  private readonly cells: GroundCell[] = [];
  /** The wildflower and tussock cells, hidden past the tier's FLOWER_RING (setTier, cull). */
  private readonly flowerCells: Array<{ mesh: THREE.Mesh; bounds: THREE.Box3; kind: FlowerKind }> = [];
  private flowerRing: FlowerRing = FLOWER_RING.high;
  private vergeRing: number = VERGE_RING.high;
  private cragRing: number = CRAG_RING.high;
  private tier: QualityTier = 'high';
  farms!: FarmsView;
  fields!: FieldsView;
  /** The crows, the dairy's dog, the crop-duster, the combine and the balloon: the renderer drives it each frame (life/index.ts). */
  life!: CountryLife;
  /** Sunset Vineyard, the Lazy Q Ranch and the ruin on the Willow Knoll (valley.ts). */
  valley!: ValleyView;
  /** The ranch's horses and sheep (ranch.ts). */
  ranch!: RanchView;
  /** The wildflowers' material, which the verges' tufts share, and whether High's own layers are built (setTier). */
  private flowers!: THREE.Material;
  private highBuilt = false;
  private vergesBuilt = false;
  /**
   * The lake's stones' material, made with the county though the stones are not: the renderer hands the county's wet
   * materials to the headlights before it chooses a tier.
   */
  private stone!: THREE.Material;
  /** The land's materials (land.ts: the grass and the lake's shore), their detail compiled by tier. */
  readonly land: THREE.Material[] = [];
  /** What grows where (land.ts), from the ground's building. */
  landMap!: LandMap;
  /** The standing grass round the camera, High only. */
  private meadow!: Meadow;
  /** The large sheets that first appear together on the western approach. */
  private readonly harbourMaps: THREE.Texture[] = [];
  private harbourIndex = 0;
  private harbourTime = 0;
  /** Where the camera is, for the animators (update). */
  private readonly cam: Camera = { x: 0, y: 0, z: 0 };
  /** What the places animate each frame: Moo-Moo's neon cow, the drive-in's screen, the saucer's beacon. */
  private readonly animated: Array<(night: number, time: number, sim: ViewState | null, cam: Camera) => void> = [];
  /** The campground's fire: the renderer lends it the effects (Campfire.sync). */
  camp!: Campfire;
  lodgeFire?: LodgeFire;
  tracks?: KestrelTracks;
  grove?: GroveWindow;
  cliff?: CliffView;
  /** The drive-in's cars flash their lights at a horn (driveInShush). */
  shush!: (time: number) => void;
  /** As for CityView, the renderer can paint progress between the largest batches. */
  readonly building: Generator<number, void>;

  constructor(
    readonly world: StaticWorld,
    /** The city's view: the county shares its ground surfaces and wet patch, so it builds no program of its own. */
    readonly city: CityView,
    /** The props' wind (PropsView): the county's corn sways on it, as Hollister Farm's does. */
    wind: WindUniforms,
    /** A software renderer's: no plants round the camera, so the tall crops' blocks are drawn from inside too. */
    readonly software = false,
    sea?: SeaUniforms,
    readonly roadside?: FallingPosts,
    inSteps = false,
  ) {
    this.group.name = 'country';
    this.moving.name = 'country-moving';
    this.group.add(this.moving);
    buildCountryGround(this);
    buildCountryRoads(this);
    buildBridge(this);
    this.building = this.finish(wind, sea);
    if (!inSteps) while (!this.building.next().done);
  }

  private *finish(wind: WindUniforms, sea?: SeaUniforms): Generator<number, void> {
    const { world, city } = this;
    yield 0.12;
    if (world.layout.plan.name === 'lakefront') {
      const wall = city.materials.facadeWalls.length, sheet = city.kitTextures.length;
      buildHarbour(this);
      if (!this.software) {
        const pieces = buildStreetPieces(this, world.streetFurniture);
        this.animated.push((_night, _time, _sim, cam) => pieces(cam.x, cam.z, this.tier));
      }
      this.animated.push(buildClubhouse(this));
      yield 0.43;
      this.animated.push(buildMeridian(this));
      this.animated.push(buildWestPlaza(this), buildLakeMail(this), buildMailRound(this), buildCountryLetters(this));
      buildPilotRock(this);
      this.animated.push(buildPilotLight(this));
      if (sea) this.animated.push(buildPilotOrcas(this, sea));
      buildAlpine(this);
      buildCrown(this);
      buildOpalRock(this);
      this.animated.push(buildGrotto(this));
      buildFallsBridge(this);
      this.animated.push(buildFallsSigns(this));
      if (sea) buildOpalFalls(this, sea);
      buildCavern(this);
      this.animated.push(buildHighline(this), buildKestrelTrail(this), buildKestrelDeck(this), buildMountainSafety(this), buildKestrelLodge(this, LODGE.x, LODGE.z, LODGE.y));
      this.lodgeFire = new LodgeFire(this);
      this.cliff = new CliffView(wind);
      this.moving.add(this.cliff.group);
      this.tracks = new KestrelTracks();
      this.moving.add(this.tracks.mesh);
      this.animated.push(buildKestrelCounter(this), buildSkyTram(this), buildKestrelPoster(this, POSTER_FRAME, TRAM_STOPS[0].y), buildHall(this));
      this.animated.push(buildPassWatch(this));
      const maps = city.materials.facadeWalls.slice(wall).flatMap(facadeTexturesOf);
      // Some sheets are both the colour and night map, or shared with a second batch.
      for (const t of new Set([...maps, ...city.kitTextures.slice(sheet)])) {
        if ((t instanceof THREE.CanvasTexture || t instanceof THREE.DataTexture) && t.image.width * t.image.height >= 512 * 1024) this.harbourMaps.push(t);
      }
    }
    buildHills(this);
    yield 0.69;
    this.stone = rockMaterial(this);
    this.reflectors = new Reflectors(this);
    buildPoles(this);
    this.farms = new FarmsView(this);
    this.fields = new FieldsView(this, wind);
    this.life = new CountryLife(this);
    this.valley = new ValleyView(this, wind);
    this.ranch = new RanchView(this);
    this.valley.lit.push(this.farms.material);
    // Hollister Farm's farmhouse porch, in the city's attractions mesh (render/city/attractions.ts), takes the headlights
    // as the county's porches do: its deck and step are ground a car comes up to.
    const attractions = city.group.getObjectByName('attractions') as THREE.Mesh;
    this.valley.lit.push(attractions.material as THREE.MeshStandardMaterial);
    const kit = new PlacesKit();
    this.animated.push(buildTown(this, kit));
    this.animated.push(buildServiceBays(this));
    const driveIn = buildDriveIn(this, kit);
    this.animated.push(driveIn.update);
    this.shush = driveIn.shush;
    buildTrack(this, kit);
    this.animated.push(buildOddities(this, kit));
    buildClutter(this, kit);
    kit.finish(this);
    // Lake Collines and Pinewood: a kit of their own (their signs and windows need their own atlas), as the farms have.
    const lakeKit = new PlacesKit();
    this.animated.push(buildLake(this, lakeKit, wind));
    // The verges' tufts share the wildflowers' cards; upright and pale by the roads, they take the headlights by the
    // crops' rule, wildflowers and all (lightSprites.ts lightGround).
    this.flowers = buildWoods(this, lakeKit, wind);
    this.fields.crops.push(this.flowers as THREE.MeshStandardMaterial);
    if (world.layout.plan.name === 'lakefront') {
      buildWayfinding(this, lakeKit);
      buildSouthCove(this, lakeKit);
    }
    // (The dock, the decks and the landing's boards are ground too, for the headlights.)
    const lakeMaterial = lakeKit.finish(this);
    this.valley.lit.push(lakeMaterial);
    if (world.layout.plan.name === 'lakefront') this.animated.push(hangJuniperBell(this, lakeKit, lakeMaterial));
    buildShoreThings(this, wind);
    this.camp = new Campfire(this);
    this.meadow = new Meadow(this, this.landMap, wind);
    this.moving.add(this.meadow.group);
    if (this.meadow.material) this.fields.crops.push(this.meadow.material);
  }

  /**
   * The harbour first enters the fog range near x = -1525 on Coyote Pass. Uploading its walls and windows
   * together there costs a whole frame. Start just west of Hollister Lane and space them out on the approach.
   */
  nextHarbourMap(x: number, time: number): THREE.Texture | undefined {
    if (x > -1104 || this.software || this.harbourIndex >= this.harbourMaps.length || time < this.harbourTime) return;
    this.harbourTime = time + 0.12;
    return this.harbourMaps[this.harbourIndex++];
  }

  /** The graphics context, or the tier's texture anisotropy, has changed. */
  resetHarbourMaps(): void {
    this.harbourIndex = 0;
    this.harbourTime = 0;
  }

  /** The tier's crops near the camera (quality.ts CROP_RING). */
  setTier(tier: QualityTier | 'software'): void {
    this.resetHarbourMaps();
    // The verges' tufts are built the first time a tier shows them (about 35 ms), and the lake's stones the first time High does.
    if (VERGE_RING[tier] > 0 && !this.vergesBuilt) {
      this.vergesBuilt = true;
      this.addFlowers(vergeGeometry(this), this.flowers, 'verge');
    }
    if (tier === 'high' && !this.highBuilt) {
      this.highBuilt = true;
      this.addFlowers(shoreStones(this), this.stone, 'verge', 'shore-stones', true);
    }
    this.fields.setTier(CROP_RING[tier], tier);
    // Below High a hedge has half its leaves, over the same dark core.
    for (const m of this.group.children) if (m.name === 'hedge-leaves') {
      const g = (m as THREE.Mesh).geometry;
      g.setDrawRange(0, tier === 'high' ? Infinity : Math.ceil(g.index!.count / 6) * 3);
    }
    setLandTier(this.land, tier === 'high');
    this.life.setTier(tier);
    this.meadow.setTier(tier);
    this.tier = tier === 'software' ? 'low' : tier;
    this.flowerRing = FLOWER_RING[tier];
    this.vergeRing = VERGE_RING[tier];
    this.cragRing = CRAG_RING[tier];
  }

  /**
   * Each frame, with the camera at (x, y, z): the crops round it, the windpump's wheel, the campfire by the `hours`,
   * and the places' neon and the drive-in's screen (`night`, and the sim's clock and cars).
   */
  update(x: number, y: number, z: number, night: number, time: number, hours: number, wind: { readonly x: number; readonly z: number }, sim: ViewState | null): void {
    this.fields.update(x, y, z, sim?.players);
    this.meadow.update(x, z);
    this.farms.update(time, Math.hypot(wind.x, wind.z));
    this.valley.update(night);
    this.ranch.update(time, x, z, sim);
    const cam = this.cam;
    cam.x = x;
    cam.y = y;
    cam.z = z;
    for (const f of this.animated) f(night, time, sim, cam);
    this.camp.update(hours, time, cam);
  }

  /** What is drawn whole near the camera and simpler beyond, hidden past the fog as the county's layers are. */
  addLod(batch: LodBatch, mat: THREE.Material, name: string, shadow = false): void {
    for (const m of this.city.addLod(batch, mat, name, shadow, COUNTRY_CELL)) this.visibility.add(m);
  }

  /** A static layer of the county, cut into COUNTRY_CELL cells (unless `split` is false: a few pieces across it). */
  add(geo: THREE.BufferGeometry, mat: THREE.Material, opts: { shadow?: boolean; receive?: boolean; name?: string; split?: boolean; originZ?: number } = {}): void {
    const parts = spatialGeometry(geo, opts.split === false ? Infinity : COUNTRY_CELL, opts.originZ);
    for (const part of parts) {
      const m = new THREE.Mesh(part, mat);
      m.castShadow = opts.shadow ?? false;
      m.receiveShadow = opts.receive ?? true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      if (opts.name) m.name = opts.name;
      this.group.add(m);
      this.visibility.add(m);
      if (!this.software) useStaticBounds(m);
    }
    if (parts[0] !== geo) geo.dispose();
  }

  /**
   * The wildflowers, the tussocks or the verges' tufts (`kind`; the lake's pebbles are drawn as the verges are) as `add`
   * cuts them, each cell drawn only within the tier's ring of the camera (FLOWER_RING; the verges' VERGE_RING).
   */
  addFlowers(geo: THREE.BufferGeometry, mat: THREE.Material, kind: FlowerKind, name = kind === 'patch' ? 'wildflowers' : kind === 'tussock' ? 'tussocks' : 'verge-grass', shadow = false): void {
    const before = this.group.children.length;
    this.add(geo, mat, { name, receive: shadow, shadow });
    for (const mesh of this.group.children.slice(before) as THREE.Mesh[]) {
      this.flowerCells.push({ mesh, bounds: new THREE.Box3().setFromObject(mesh), kind });
    }
  }

  /**
   * A cell of the ground, drawn by its near meshes while the camera is within COUNTRY_NEAR of it and by its far ones
   * beyond. Only silhouettes stay past the fog on hardware. FarGround reads the same decision from the returned
   * cell when several cells share a mesh.
   */
  addCell(bounds: Rect, near: THREE.Mesh[], far: THREE.Mesh[], silhouette: boolean): GroundCell {
    for (const m of [...near, ...far]) {
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      this.group.add(m);
      if (!this.software) useStaticBounds(m);
    }
    const cell: GroundCell = { bounds, near, far, silhouette, distant: true };
    this.cells.push(cell);
    return cell;
  }

  /** Each frame: hides the cells farther from the camera than the fog's far end and the margin, and picks each ground cell's meshes. */
  cull(x: number, z: number, fogFar: number): void {
    const reach = fogFar + COUNTRY_FOG_MARGIN;
    this.visibility.update(x, z, reach);
    this.farms.cull(x, z, reach);
    this.valley.cull(x, z, reach);
    for (const { mesh, bounds, kind } of this.flowerCells) {
      const ring = kind === 'verge' ? this.vergeRing : this.flowerRing[kind];
      const d = Math.hypot(Math.max(bounds.min.x - x, 0, x - bounds.max.x), Math.max(bounds.min.z - z, 0, z - bounds.max.z));
      mesh.visible = mesh.visible && ring > 0 && d <= ring;
    }
    const outline = this.city.buildingU.skyline.value > 0.5;
    let made = false;
    for (const c of this.cells) {
      const b = c.bounds;
      const d = Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
      let near = d < (c.crags ? this.cragRing : COUNTRY_NEAR);
      if (near && typeof c.crags === 'function') {
        if (made) near = false;
        else {
          c.crags();
          c.crags = 'made';
          made = true;
        }
      }
      c.distant = !near && (d <= reach || (c.silhouette && outline));
      for (const m of c.near) m.visible = near && d <= reach;
      for (const m of c.far) m.visible = c.distant;
    }
  }

  dispose(): void {
    this.cliff?.dispose();
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o instanceof THREE.InstancedMesh) o.dispose();
      geos.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  }
}

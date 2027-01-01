// Static city geometry: terrain, roads, markings, sidewalks, buildings, roofs,
// coast, piers, ramps, garages, signs and the hill sign. Spatial batches retain material sharing and culling.

import * as THREE from 'three';
import { AVENUE_W, BOARDWALK_W } from '../../world/constants';
import { laneW } from '../../world/roads';
import type { StaticWorld } from '../../world/staticWorld';
import { cityCells, CulledStaticMesh, StaticVisibility, useStaticBounds } from '../spatial';
import { seaShore } from '../seaShore';
import { WetGround } from '../wetGround';
import { groundSurface, type GroundTex } from '../textures';
import { Overhangs } from '../overhangs';
import { buildBuildings, buildSigns, buildingTextures, occupancy } from './buildings';
import type { PlaceViews } from './placeView';
import { LOD_REACH, thinned, type LodBatch, type LodMesh } from './kitLod';
import type { BuildingUniforms } from './facadeShader';
import { setStorefrontDetail, STORE_NIGHT, type ShopFrontage } from './storefronts';
import type { WindUniforms } from '../props';
import type { QualityTier } from '../quality';
import type { CityLights } from '../lightSprites';
import { ironDepth, ironMaterial } from './ironwork';
import { buildEastElm } from './eastElm';
import type { ElmWindows } from './elmWindows';
import { FourPhotos } from './fourPhotos';
import { buildGround } from './ground';
import type { ShorePiece } from './shoreLand';
import { GeoBuilder } from '../geo';
import { Lanterns } from './lanterns';
import { buildParks } from './parks';
import { buildRoads } from './roads';
import { buildRails, buildWires } from './streetcar';
import { buildCoast } from './coast';
import { buildQuays } from './quays';
import { buildStructures } from './structures';
import { HillSign } from './hillSign';
import { SightViews } from './sightView';
import { buildAttractionViews } from './attractions';
import type { BuildingSign, CityMaterials, Entrance, NightUniforms, PlanterSpot } from './shared';
import { GroundSurfaces, registerGroundDebug, type AnisoTier } from './surfaces';

export { occupancy } from './buildings';
export { frontageSplit } from '../../world/shopFronts';
export type { FrontageSplit } from '../../world/shopFronts';
export type { CityMaterials, Entrance } from './shared';

export class CityView {
  readonly group = new THREE.Group();
  orbit?: THREE.Group;
  elmWindows?: ElmWindows;
  readonly fourPhotos?: FourPhotos;
  readonly materials: CityMaterials = { facades: new Map(), facadeWalls: [], signs: [], prints: null, storefront: null, decor: null };
  /** The drawn main door of every building with one, by building id (a special's stands in front of its POI marker). */
  readonly entrances = new Map<number, Entrance>();
  /** The signs on the buildings and garages. */
  readonly signs: BuildingSign[] = [];
  /** The design of every shop frontage, by frontKey(building, side, quad). */
  readonly storefronts = new Map<string, ShopFrontage>();
  readonly nightU: NightUniforms = { night: { value: 0 }, occupancy: { value: 0 }, hour: { value: 12 }, time: { value: 0 }, rain: { value: 0 } };
  /** Tier switches of the building shading (uniforms: no program changes). */
  readonly buildingU: BuildingUniforms = { parallax: { value: 1 }, skyline: { value: 1 }, blotch: { value: 3 } };
  readonly visibility = new StaticVisibility();
  /** The materials of detail drawn on the High tier only (the set pieces': the stadium's gates, the bridges' piers); setQuality shows them. */
  readonly highDetail: THREE.Material[] = [];
  /** The shrubs of the street planters against the shop and lobby fronts, for PropsView to plant (the boxes are drawn here). */
  readonly planters: PlanterSpot[] = [];
  /** The awnings and canopies over the pavement, for the chase camera to keep under. */
  readonly overhangs = new Overhangs();
  /** The wet-ground patch on the paved surfaces (roads, markings, pavements, plazas, car parks, boardwalk, piers). */
  readonly wet = new WetGround();
  /** The ground's PBR materials, detail patches and anisotropy (roads, sidewalks, lawns, sand). */
  readonly ground: GroundSurfaces;
  /** The SAINT-AZUR letters and the viewpoints' dressing. */
  hillSign!: HillSign;
  private lanterns!: Lanterns;
  /** Where the parks' playgrounds, picnic and cafe tables stand (parks.ts). */
  readonly parkThings: ReturnType<typeof buildParks> = [];
  /** The fixed night lights' halos and pools (buildings.ts), drawn on High only. */
  cityLights: CityLights | null = null;
  private readonly softwareMeshes: CulledStaticMesh[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();

  /** The renderer can finish the city a layer at a time, painting the loading screen between layers. */
  readonly building: Generator<number, void>;

  constructor(readonly world: StaticWorld, readonly chunkSize = Infinity, readonly software = false, readonly textureUnits = 16, inSteps = false, shore?: ShorePiece[]) {
    this.group.name = 'city';
    this.ground = new GroundSurfaces(software, laneW({ width: AVENUE_W, lanes: 2 }, world.layout.plan.kerbside));
    if (software) this.buildingU.skyline.value = 0;
    buildBuildings(this);
    buildEastElm(this);
    const kitchen = world.eastElm.get('358:N:1');
    if (kitchen) {
      this.fourPhotos = new FourPhotos(kitchen.frame);
      this.kitTextures.push(this.fourPhotos.map);
      this.group.add(this.fourPhotos.board, this.fourPhotos.photo);
    }
    this.building = this.finish(shore);
    if (!inSteps) while (!this.building.next().done);
  }

  private *finish(shore?: ShorePiece[]): Generator<number, void> {
    const { world, software } = this;
    yield 0.45;
    buildGround(this, shore);
    yield 0.77;
    buildRoads(this);
    buildRails(this);
    buildWires(this);
    buildCoast(this);
    buildQuays(this);
    buildStructures(this);
    buildSigns(this);
    this.hillSign = new HillSign(this);
    buildAttractionViews(this);
    const glass = new GeoBuilder(true);
    if (!software) this.parkThings.push(...buildParks(this, glass));
    this.lanterns = new Lanterns(this, glass);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && !(o instanceof CulledStaticMesh)) this.visibility.add(o);
    });
    registerGroundDebug(this);
    // (Not among what goes out of sight with the distance.)
    this.sights = new SightViews(world.layout.sights, this.buildingU, this.nightU, software);
    this.group.add(this.sights.group);
    this.detailed(this.sights);
  }

  /** Anisotropic filtering of the ground textures for a tier (the software tier gets none). */
  setAnisotropy(tier: AnisoTier, maxAnisotropy: number): number {
    return this.ground.setAnisotropy(tier, maxAnisotropy);
  }

  cull(camera: THREE.Camera, distance: number): void {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.visibility.update(camera.position.x, camera.position.z, distance);
    for (const mesh of this.softwareMeshes) mesh.prepare(this.frustum, camera.position.x, camera.position.z, distance);
  }

  /** The kit's ground floors' textures (shop rooms, signboards), for the tier's filtering. */
  readonly kitTextures: THREE.Texture[] = [];

  /** `split: false` keeps a shadow caster in one mesh: for a few pieces across the city, cells would only add draws; `split: true` gives a big batch that casts none its cells all the same. `fine` halves the cells' sides, for a batch of so many triangles that culling them is worth the draws. */
  add(geo: THREE.BufferGeometry, mat: THREE.Material, opts: { shadow?: boolean; receive?: boolean; name?: string; split?: boolean } = {}): void {
    if (this.software) {
      const mesh = new CulledStaticMesh(geo, mat, this.chunkSize);
      mesh.name = opts.name ?? '';
      this.group.add(mesh);
      this.softwareMeshes.push(mesh);
      return;
    }
    // Layers that cast no shadow are thin ground surfaces: a few triangles a cell, so culling them saves nothing but draws.
    const parts = (opts.split ?? opts.shadow) ? cityCells(geo, this.chunkSize) : [geo];
    for (const part of parts) {
      const m = new THREE.Mesh(part, mat);
      m.castShadow = opts.shadow ?? false;
      m.receiveShadow = opts.receive ?? true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      if (opts.name) m.name = opts.name;
      this.group.add(m);
      useStaticBounds(m);
    }
    if (parts[0] !== geo) geo.dispose();
  }

  private iron: { mat: THREE.Material; depth: THREE.Material } | null = null;
  /** A batch of railings, gratings and glass (ironwork.ts), all in one material. */
  addIronwork(geo: THREE.BufferGeometry, name: string): void {
    this.iron ??= { mat: ironMaterial(this.buildingU), depth: ironDepth() };
    const from = this.group.children.length;
    this.add(geo, this.iron.mat, { shadow: true, name });
    for (const m of this.group.children.slice(from)) m.customDepthMaterial = this.iron.depth;
  }

  /** The shops one can walk into (city/placeView.ts; hardware tiers only). */
  rooms: PlaceViews | null = null;
  private readonly lods: Array<Pick<LodMesh, 'update'>> = [];
  private sights!: SightViews;
  private lodReach: number = LOD_REACH.high;

  /** The shop fronts' joinery and glass, which Dry Creek's stores share (country/town.ts); none without the street kit. */
  shopMaterials: { trim: THREE.Material; glass: THREE.Material } | null = null;

  /** The kit's fronts, drawn whole near the camera and coarse beyond (city/kitLod.ts; hardware tiers only). */
  addLod(batch: LodBatch, mat: THREE.Material, name: string, shadow = false, size = this.chunkSize): THREE.Mesh[] {
    return this.addLodMeshes(batch.meshes(mat, size), name, shadow);
  }

  /** The buildings' trim: far off without its thinnest faces, and in cells of half the side, for it has more triangles than all else. */
  addTrim(builder: GeoBuilder, mat: THREE.Material, name: string): THREE.Mesh[] {
    if (this.software) {
      this.add(builder.build(), mat, { shadow: true, name });
      return [];
    }
    const geo = builder.buffers();
    const meshes = this.addLodMeshes(thinned(geo, mat, this.chunkSize / 2), name, true);
    geo.dispose();
    return meshes;
  }

  /** The wind that moves the foliage (PropsView's, once that stands), for the washing. */
  wind: WindUniforms = { uWindTime: { value: 0 }, uWindAmp: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) } };

  private addLodMeshes(meshes: LodMesh[], name: string, shadow: boolean): THREE.Mesh[] {
    for (const m of meshes) {
      m.name = name;
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      this.lods.push(m);
      this.group.add(m);
    }
    return meshes;
  }

  /** What else changes with the camera's distance as the fronts do. */
  detailed(it: Pick<LodMesh, 'update'>): void {
    this.lods.push(it);
  }

  /** What stands on the ground and has flat tops enough to be ground to the headlights: solid things, and leaves and flowers. */
  readonly lit: { things: THREE.Material[]; leaves: THREE.Material[] } = { things: [], leaves: [] };

  /** The shore's rocks by cell, in fewer facets past 60 m (city/coast.ts). */
  readonly rocks: Array<{ mesh: THREE.InstancedMesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry }> = [];

  /** Which fronts are whole for a camera at (x, z), `zoom` times closer than its field of view at rest. */
  detail(x: number, z: number, zoom = 1): void {
    if (this.orbit) {
      const door = this.world.orbit!;
      const range = 62 * Math.max(zoom, 1);
      this.orbit.visible = Math.abs(x - door.x) < range && Math.abs(z - door.z) < range;
    }
    for (const m of this.lods) m.update(x, z, this.lodReach * Math.max(zoom, 1));
    for (const r of this.rocks) {
      const s = r.mesh.boundingSphere!;
      r.mesh.geometry = Math.hypot(s.center.x - x, s.center.z - z) - s.radius < 60 * Math.max(zoom, 1) ? r.near : r.far;
    }
  }

  /** Albedo, grain/joints and roughness share one UV scale on each ground surface. */
  surface(kind: GroundTex, roughness = 1, seed = 1): THREE.MeshStandardMaterial {
    const surface = groundSurface(kind, seed);
    return new THREE.MeshStandardMaterial({
      map: surface.map,
      roughnessMap: surface.rough,
      normalMap: surface.normal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness,
      metalness: kind === 'metal' ? 0.35 : 0,
    });
  }

  /**
   * Per-tier building detail: texture anisotropy (High min(8, the GPU's maximum), Medium 4, Low 2, software 1) and
   * the recessed windows and interiors (High and Medium; Low and software draw them flat). Only uniforms and texture
   * parameters change, so no geometry is rebuilt and no program is compiled.
   */
  setQuality(tier: QualityTier, maxAnisotropy: number, software = this.software): void {
    const aniso = software ? 1 : Math.max(1, Math.min(tier === 'high' ? 8 : tier === 'medium' ? 4 : 2, maxAnisotropy));
    for (const t of buildingTextures(this)) {
      if (t.anisotropy === aniso) continue;
      t.anisotropy = aniso;
      t.needsUpdate = true;
    }
    this.buildingU.parallax.value = !software && tier !== 'low' ? 1 : 0;
    if (this.materials.storefront) setStorefrontDetail(this.materials.storefront, !software && tier === 'high');
    this.buildingU.skyline.value = software ? 0 : 1;
    if (this.cityLights) this.cityLights.group.visible = !software && tier === 'high';
    this.lodReach = LOD_REACH[tier === 'high' || tier === 'medium' ? tier : 'low'];
    this.sights.setQuality(tier);
    for (const m of this.highDetail) m.visible = !software && tier === 'high';
  }

  /** Night factor 0..1, the time of day in hours (lit windows and shops) and the render time in seconds (TV flicker). */
  /** `lamps`: how strongly the street lamps shine, which are lit before the night is. */
  update(night: number, hours: number, time: number, rain = 0, lamps = night): void {
    this.nightU.night.value = night;
    this.nightU.occupancy.value = occupancy(hours);
    this.nightU.hour.value = ((hours % 24) + 24) % 24;
    // Wrapped daily: float precision stays fine for the flicker, and it jumps once a day at most.
    this.nightU.time.value = time % 86400;
    this.nightU.rain.value = Math.max(0, Math.min(1, rain));
    this.ground.update(time, seaShore(this.world.layout).beachX);
    for (const m of [...this.materials.facades.values(), ...this.materials.facadeWalls]) m.emissiveIntensity = night * 1.4;
    if (this.materials.storefront) this.materials.storefront.emissiveIntensity = night * STORE_NIGHT;
    if (this.materials.prints) this.materials.prints.emissiveIntensity = 0.12 + night * 1.1;
    this.materials.signs.forEach((m, i) => {
      const pulse = 0.92 + 0.08 * Math.sin(time * (2.1 + (i % 5) * 0.17) + i * 1.73);
      m.emissiveIntensity = 0.35 + night * 3.8 * pulse;
    });
    this.elmWindows?.update(hours, night, time);
    this.hillSign.update(night);
    this.lanterns.update(lamps);
  }
}

export { BOARDWALK_W };

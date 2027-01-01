// Owns the three.js renderer and scene; mirrors the simulation every frame.

import { DriverCabin } from './driverCabin';
import { hasDriverView } from './driverCamera';
import { StreetcarJoints } from './streetcarParts';
import { streetcarLine } from '../world/streetcar';
import { StreetcarRiders } from './people/streetcarRiders';
import { ActivityFxView } from './activityFx';
import { SiteView } from './siteView';
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Beacon } from './city/placeView';
import { monorailRide, playerOf, type PlayerView, type ViewState } from '../sim/viewState';
import type { Character, Vehicle } from '../sim/entities';
import { lampDarkness, lampsLit } from '../sim/lamps';
import { streetcarFront, VEHICLE_SPECS, WEAPONS, type VehicleKind } from '../sim/specs';
import { conversation } from '../sim/letters/conversation';
import { mailMarks } from '../sim/letters/trail';
import { callerMarks } from '../sim/witnesses';
import { bankSeen } from '../sim/bank';
import { homeSeen } from '../sim/home';
import { shopSeen } from '../sim/shops';
import { WATER_Y } from '../world/constants';
import { mountainSnow } from '../world/country/mountainSnow';
import { worldX, worldZ } from '../world/frame';
import { MIC } from '../world/orbit';
import { setTideglassKey } from './country/tideglassLight';
import { setCounterKey } from './people/counterLight';
import { hasWestwind } from '../world/westwind';
import { rectContains } from '../world/layout';
import type { StaticWorld } from '../world/staticWorld';
import { CameraController } from './camera';
import { subjects, inFrame } from './postcards';
import { PhotoCamera, type PhotoSession } from './photo';
import { ContactShadows, FootShadows } from './contactShadows';
import { FAR_AHEAD, FAR_BIAS_M, FAR_NORMAL_BIAS, installCascadeShadows, LampShadows, NEAR_AHEAD, NEAR_SIZE, NearCascade, SHADOW_DEPTH } from './shadowCascade';
import { AirPass } from './air';
import { CanyonLight } from './canyonLight';
import { nightSources } from './streetLighting';
import { nearestFirst } from './drawOrder';
import { skipEmptyDraws } from './passRange';
import { shadePavement } from './streetShade';
import { installInteriorLight, interiorsOf, wallFieldOf, wallFieldTexture, type WallField } from './interiorLight';
import { helicopterGlows } from './helicopter';
import { shopOpenAt } from './city/storefronts';
import { LightSprites, BLOOM_THRESHOLD, STREAK_RANGE, WET_LIGHTS, type LampGlow } from './lightSprites';
import { LocalReflections } from './localReflections';
import { StreetLighting } from './streetLighting';
import { damp } from '../core/math';
import type { Scene } from '../sim/missions/people';
import { CityView } from './city';
import { parkMapData } from './city/parkMap';
import { shoreLand, type ShorePiece } from './city/shoreLand';
import { skyNoise, billowCube } from './skyNoise';
import { ShaderQueue } from './shaderQueue';
import { TitleTour } from './titleTour';
import { ViewSurvey } from './viewSurvey';
import { CrowdView } from './crowd';
import { pushOut } from './people/solid';
import { Effects, flashSize, TYRE_SPRAY_SPEED, WADE_MIN } from './effects';
import { swimRipples, type SwimContact } from './foamRings';
import { ThrowView } from './throwView';
import { Environment, waterMaps } from './environment';
import { FinishPass, rushAt } from './finishPass';
import { Floodlights } from './floodlight';
import { WaterMirrorPass } from './waterMirror';
import { STREET_READS } from './wetGround';
import { gradeAt, type Grade, installAgxLook } from './grade';
import { installHaze } from './haze';
import { MarkerView } from './markers';
import { MonorailView } from './monorail';
import { CoastalFerryView } from './coastalFerry';
import { HarbourHopView } from './harbourHop';
import { WestwindView } from './westwind';
import { JuniperView } from './country/lastSailing';
import { OffshoreView } from './offshore';
import { CountryView } from './country';
import type { DialMark } from '../audio/radio';
import { PropsView } from './props';
import { Rain, SOFTWARE_RAIN_DROPS } from './rain';
import { RegattaView } from './regatta';
import { CarSheet } from './carSheet';
import { isOwnCar } from '../sim/ownCar';
import { onDrawn } from './riders';
import { seaHeightAt, setPilings } from './sea';
import { ElmRunoff } from './city/elmRunoff';
import { buildCoverMap, coverAt, COVER_CELL, type CoverMap } from './rainCover';
import { COUNTRY_FOG_MARGIN, FEW_POINT_LIGHTS, gpuClass, pixelRatioFor, probeGpu, QUALITY, softwarePixelRatioFor, type GpuProbe, type QualityTier, type TierSpec } from './quality';
import { HARDWARE_CHUNK_SIZE, STATIC_CHUNK_SIZE } from './spatial';
import { SoftwareMaterials } from './softwareMaterials';
import { TurbineView } from './turbines';
import { ClassViewPool, type AnyVehicleView } from './classViews';
import { BikeView } from './bikeView';
import { BoatView, SLAM_SPEED } from './boatView';
import { SHADOW_LAYER, VehiclePartBatches } from './vehicleBatches';
import { PANEL } from './carPanels';
import { carModel } from './vehicleModels';
import { fadeMaterial, seated, setLampExposure, setVehicleDetail, VehicleView, wearFor } from './vehicleView';
import { assets } from './assets';
import { FINITE } from './finite';

export type Quality = QualityTier;

/** What FinishPass is doing: `aa` is the anti-aliasing actually in effect. */
export interface PostState {
  aa: 'msaa' | 'fxaa' | 'none';
  grade: boolean;
  vignette: number;
}

export interface EarlyLand {
  water?: ReturnType<typeof waterMaps>;
  shore?: ShorePiece[];
}

/** The downloader can stop after any yield. Park, cloud and car data use
 * their existing caches. Pass the two shoreline surveys directly to the views. */
export function* prepareLand(world: StaticWorld, early: EarlyLand): Generator<void> {
  skyNoise();
  billowCube();
  yield;
  parkMapData(world.layout);
  yield;
  early.water = waterMaps(world);
  yield;
  early.shore = shoreLand(world);
  yield;
  for (const kind of Object.keys(VEHICLE_SPECS) as VehicleKind[]) {
    if (carModel(kind)) yield;
  }
}

export interface RenderSettings {
  early?: EarlyLand;
  quality: Quality;
  fov: number;
  /** The boot-time GPU probe (taken here when absent). */
  gpu?: GpuProbe;
  /**
   * The renderer is built by its owner, step by step (`building`), and compiles the rarer shaders while the game runs.
   * Without it the constructor does everything before it returns.
   */
  inSteps?: boolean;
}

/** Vehicles below this condition smoke (as in vehicleEffects). */
/** How far the eye opens in a shop's room by day: its lamps are well under the sun outside (city/placeView.ts). */
const ROOM_EYE = 3;
/**
 * Compiling ahead: how long the loading bar stands still at a time and how many programs the driver is given to work at
 * meanwhile, a few, so that it is never idle and nothing else asked of it waits long (more while the page is busy with
 * the country for a second at a time); and how long a frame of the running game may take over it.
 */
const SHADER_SLICE_MS = 30;
const SHADERS_AHEAD = { parallel: 32, serial: 4, building: 12 };
const SHADERS_IN_PLAY = { parallel: 4, serial: 1 };
const SHADER_FRAME_MS = 2;
/** How long (s) he stands still in play for each shader that nothing in view needs, where they are built one after the other. */
const SHADER_REST_S = 0.6;
const SMOKE_CONDITION = 0.45;
/** A helicopter (1600 HP whole) trails smoke below this health. */
const HELI_SMOKES = 700;
/**
 * The siren's light: intensity by day plus at night, and a short reach with inverse-square falloff, so it washes the
 * street around the car red and blue but leaves the facades a few metres away their own colour (P27).
 */
/** A story scene's key light (syncSceneKey): how far out from between the two, how far to the contact's end and how high (m), its colour, and its light on a face once exposed. */
const KEY_OUT = 2.5;
const KEY_ALONG = 1.7;
const KEY_HIGH = 2.5;
const KEY_COLOR = [1, 0.8, 0.58] as const;
const KEY_STRENGTH = 2.3;
/** Full-beam intensity of the player's headlight at night (both lamps intact). */
export const HEADLIGHT_INTENSITY = 160;
const SIREN_DAY = 25;
const SIREN_NIGHT = 25;
const SIREN_RANGE = 12;
const SIREN_DECAY = 2;
/** Tyre spray needs a road at least this wet, and a car within this range (m) of the camera. */
const TYRE_SPRAY_WET = 0.3;
const TYRE_SPRAY_RANGE = 60;
/** A boat's wake is drawn within this range (m) of the camera. */
const BOAT_WAKE_RANGE = 150;
const NO_WIND = { x: 0, z: 0 } as const;
/** The near cascade's camera stands this far from its target towards the light (m), as the sun map's does. */
const NEAR_REACH = 220;
/**
 * Medium's sun-map bias (6 cm of its 499 m depth range) and normal offset (8 cm, about half its 14.6 cm texel). Environment's
 * 0.2 m let the light through under shoes and sills; at 6 cm with this offset the 17:00 sun draws no acne on people
 * or pavements (tried against 0.2 m, 12 cm and a 4 cm offset).
 */
const MEDIUM_SHADOW_BIAS = -0.06 / SHADOW_DEPTH;
const MEDIUM_NORMAL_BIAS = 0.08;
/** A street lamp's wet-road streak against its halo's colour: the lamp's own light pool already brightens the road. */
const LAMP_STREAK = 0.3;
/** A lit shop front in the wet ground: its colour (linear), how wide its glow is (m) and how far off it still shows (m). */
const SHOP_STREAK = [0.4, 0.33, 0.24] as const;
const SHOP_STREAK_SIZE = 1.5;
const SHOP_STREAK_RANGE = 45;

/**
 * Brightness 0..1 of a lightning flash `t` seconds after the strike: a bright stroke, a dip, a second stroke fading
 * out. Back to nothing within half a second.
 */
export function lightningFlash(t: number): number {
  if (!(t >= 0) || t > 0.6) return 0;
  if (t < 0.07) return 1;
  if (t < 0.12) return 0.2;
  return 0.75 * Math.exp(-(t - 0.12) / 0.08);
}

/** Every create / delete pair of WebGL 2 objects. */
const GL_PAIRS: ReadonlyArray<readonly [create: string, del: string]> = [
  ...['Buffer', 'Framebuffer', 'Program', 'Query', 'Renderbuffer', 'Sampler', 'Shader', 'Texture', 'TransformFeedback', 'VertexArray'].map((k) => [`create${k}`, `delete${k}`] as const),
  ['fenceSync', 'deleteSync'],
];
const GL_GENERATION = Symbol('glGeneration');

/**
 * After a context restore three still holds 'dispose' handlers bound to the lost context, so
 * disposing anything made before the loss (a render target resized later, for one) asks WebGL to
 * delete an object of the old context, which it reports as INVALID_OPERATION. This wraps the
 * context's create / delete calls: new objects are tagged with the context generation, and deletes
 * of objects from an earlier generation are skipped (their GPU memory died with that context).
 * Call it when the context is first lost (everything made before is stale from then on); it returns
 * the function to call at each later loss.
 */
export function guardStaleDeletes(gl: object): () => void {
  let generation = 1;
  const ctx = gl as Record<string, unknown>;
  for (const [createName, deleteName] of GL_PAIRS) {
    const create = ctx[createName];
    const del = ctx[deleteName];
    if (typeof create !== 'function' || typeof del !== 'function') continue;
    ctx[createName] = (...args: unknown[]) => {
      const o = (create as (...a: unknown[]) => unknown).apply(gl, args);
      if (o && typeof o === 'object') (o as Record<symbol, number>)[GL_GENERATION] = generation;
      return o;
    };
    ctx[deleteName] = (o: unknown) => {
      // Untagged objects predate the first loss; null and undefined pass through (no-ops).
      if (o && typeof o === 'object' && (o as Record<symbol, number | undefined>)[GL_GENERATION] !== generation) return;
      (del as (o: unknown) => void).call(gl, o);
    };
  }
  return () => {
    generation++;
  };
}

/**
 * Cars other than the player's beyond this distance from the camera (m) are drawn as their merged far version; a band
 * of FAR_LOD_BAND either side keeps one that hovers at the distance from switching back and forth. Software GPUs keep
 * their own, nearer switch without the band.
 */
export const FAR_LOD_DISTANCE = 40;
const FAR_LOD_BAND = 2;
/** High draws the closest level of the cars within this distance (m) of the eye; every tier that of the player's own. */
const CLOSE_LOD_DISTANCE = 15;
const SOFTWARE_FAR_DISTANCE = 32;
/** A vehicle removed within this distance (m) of the camera and in view fades out over VEHICLE_FADE_OUT s. */
export const VEHICLE_FADE_RANGE = 150;
export const VEHICLE_FADE_OUT = 0.6;
/** A bike or boat fades in over this long (s) where it appears (cars appear whole). */
export const VEHICLE_FADE_IN = 0.5;

/** A blast this close to the sea's surface over water is drawn as a water plume (Effects.explosion). */
const WATER_BLAST_BAND = 0.3;

/** Where a segment from above the sea passes down through its surface over water, or null. */
export function seaCrossing(world: StaticWorld, fx: number, fy: number, fz: number, tx: number, ty: number, tz: number): { x: number; z: number } | null {
  if (!(fy > WATER_Y) || !(ty < WATER_Y)) return null;
  const k = (fy - WATER_Y) / (fy - ty);
  const x = fx + (tx - fx) * k;
  const z = fz + (tz - fz) * k;
  return world.waterDepth(x, z) > 0 ? { x, z } : null;
}

/**
 * What reaches the bloom is capped at BLOOM_CEIL (scene-linear, hue kept): the sun's highlight on a car's clearcoat is a
 * few pixels dozens of times brighter than anything else in the frame, and uncapped it bloomed into a white blob that
 * hid the car. Patches UnrealBloomPass's high-pass shader, and throws if three's shader no longer has the line.
 */
export const BLOOM_CEIL = 6;
/** By day the threshold stands as much higher as the sun is stronger than any lamp, or its glint on a boot lid hid the car. */
export const DAY_BLOOM_THRESHOLD = 5.6;
/**
 * What passes the threshold is only the light above it, eased in over BLOOM_KNEE either side (a quadratic knee), so a
 * surface just over BLOOM_THRESHOLD glows a little and a lamp's lens a lot. three's high pass sends the whole colour of
 * anything over the threshold and nothing under it: a shop window at 2.7 sent all of its 2.7 into the blur and came
 * out a white haze, one at 2.5 none. BLOOM_STRENGTH is raised to keep a lamp's halo (about 10, which now sends 7.4)
 * close to what it was.
 */
export const BLOOM_KNEE = 1;
export const BLOOM_STRENGTH = 0.75;
/** The share of a colour of luminance `v` the bloom's high pass keeps (the shader's maths, for tests). */
export function bloomShare(v: number, threshold = BLOOM_THRESHOLD, knee = BLOOM_KNEE): number {
  const soft = Math.min(Math.max(v - threshold + knee, 0), 2 * knee);
  return Math.max((soft * soft) / (4 * knee), v - threshold) / Math.max(v, 1e-4);
}
const BLOOM_TEXEL = 'vec4 texel = texture2D( tDiffuse, vUv );';
const BLOOM_MIX = 'gl_FragColor = mix( outputColor, texel, alpha );';
function capBloom(bloom: UnrealBloomPass): void {
  const m = (bloom as unknown as { materialHighPassFilter: THREE.ShaderMaterial }).materialHighPassFilter;
  if (!m.fragmentShader.includes(BLOOM_TEXEL) || !m.fragmentShader.includes(BLOOM_MIX)) throw new Error("GameRenderer: the bloom cap no longer applies; check three's LuminosityHighPassShader");
  const knee = BLOOM_KNEE.toFixed(3);
  m.fragmentShader = m.fragmentShader
    .replace(BLOOM_TEXEL, `${BLOOM_TEXEL}\n\t\t\t${FINITE('texel')}\n\t\t\ttexel.rgb *= min( 1.0, ${BLOOM_CEIL.toFixed(1)} / max( max( texel.r, max( texel.g, texel.b ) ), 1e-4 ) );`)
    .replace(
      BLOOM_MIX,
      `float soft = clamp( v - luminosityThreshold + ${knee}, 0.0, ${(2 * BLOOM_KNEE).toFixed(3)} );\n\t\t\tfloat share = max( soft * soft / ${(4 * BLOOM_KNEE).toFixed(3)}, v - luminosityThreshold ) / max( v, 1e-4 );\n\t\t\tgl_FragColor = vec4( texel.rgb * share, texel.a );`,
    );
  m.needsUpdate = true;
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cameraCtl: CameraController;
  private photo: PhotoCamera | null = null;
  readonly env: Environment;
  city!: CityView;
  props!: PropsView;
  onSwimContact?: SwimContact;
  radioStation?: () => string;
  clubTuning?: () => DialMark | undefined;
  onTreeLanding?: (x: number, y: number, z: number, scale: number) => void;
  streetLighting!: StreetLighting;
  readonly crowd = new CrowdView();
  readonly effects = new Effects();
  readonly markers = new MarkerView();
  readonly lightSprites: LightSprites;
  /** Contact shadows under the people near the camera (every tier). */
  readonly footShadows = new FootShadows();
  /** The wall-occlusion field's texture (hardware tiers; null on software renderers, whose stand-ins skip it). */
  private wallField: THREE.DataTexture | null = null;
  /** The wave-1 jobs' bins and water jet, and the signs and structures of their places. */
  readonly activityFx = new ActivityFxView();
  sites!: SiteView;
  /** Turbine Row out at sea, and Smuggler's Isle's ruins, guns, wreck and signs. */
  turbines!: TurbineView;
  offshore!: OffshoreView;
  /** Les Collines County: its ground, roads and the Southgate Bridge's arch, in cells hidden past the fog. */
  country!: CountryView;
  /** The Gull Regatta's buoys while one runs. */
  readonly regatta = new RegattaView();
  private readonly carSheet = new CarSheet();
  /** AzurLink: the beam, the stations and the train. */
  monorail!: MonorailView;
  westwind: WestwindView | null = null;
  private coastalFerry?: CoastalFerryView;
  private harbourHop?: HarbourHopView;
  private juniper?: JuniperView;
  /** Grenades and molotovs in flight, the throw's aiming arc and molotov fires. */
  readonly throwView = new ThrowView();
  rain!: Rain;
  private runoff?: ElmRunoff;
  /** Roof heights over the world (rain and dry ground under cover, no tyre spray in a garage). */
  cover!: CoverMap;
  /** Ground wetness 0..1 drawn this frame (the sim's weather.wet). */
  private wet = 0;
  /** Rain falling on it this frame, 0..1. */
  private raining = 0;
  private hazy = 0;
  /** How dark the weather makes the day (0 clear .. 1), from the sim each frame: vehicles light up at lampDarkness (the night, or this if it is darker). */
  weatherDim = 0;
  /** The lightning flash on sky and light (Settings: Lightning flashes). Off, a strike changes nothing drawn. */
  lightningFlashes = true;
  /** Seconds since the last strike that flashed. */
  private flashAge = Infinity;
  private readonly lampGlows: LampGlow[] = [];
  private readonly bufferSize = new THREE.Vector2();
  private readonly vehicleViews = new Map<number, AnyVehicleView>();
  private driverCabin?: DriverCabin;
  private driverProbe?: DriverCabin;
  private drivingView?: VehicleView;
  private preparedCar?: Vehicle;
  /** Views by the vehicle's class (cars, bikes, boats): see classViews.ts. */
  private readonly pool = new ClassViewPool();
  /** Tyres, rims, lamps and roof gear of every detailed car, drawn instanced. */
  readonly vehicleParts = new VehiclePartBatches();
  private readonly frustum = new THREE.Frustum();
  private readonly viewProjection = new THREE.Matrix4();
  private readonly partSphere = new THREE.Sphere();
  /** Views of vehicles removed in view, fading out (t: seconds since the fade began). */
  private readonly fadingViews: Array<{ view: AnyVehicleView; t: number }> = [];
  /** Bikes and boats fading in where they appeared (VEHICLE_FADE_IN). */
  private readonly fadingIn: Array<{ view: BikeView | BoatView; t: number }> = [];
  /** Fade copies compiled by the warm-up and kept, so their programs stay alive for the fades of the session. */
  private fadeKeepers: THREE.Material[] = [];
  private headlight!: THREE.SpotLight;
  /** The police helicopter's searchlight. */
  readonly floods = new Floodlights();
  /** High's near shadow cascade round the player (see shadowCascade.ts). */
  readonly nearCascade = new NearCascade();
  private readonly shadowFocus = new THREE.Vector3();
  /** The street lamps' shadows on High at night (see shadowCascade.ts). */
  lampShadows!: LampShadows;
  private readonly nearFocus = new THREE.Vector3();
  private siren!: THREE.PointLight;
  private bloom: UnrealBloomPass | null = null;
  private contactShadows: ContactShadows | null = null;
  /** Scratch: a shot's muzzle and a vehicle's smoke, moved to where they are drawn (drawnShot, onDrawn). */
  private readonly shotFrom = new THREE.Vector3();
  private readonly smokeFrom = new THREE.Vector3();
  private finish: FinishPass | null = null;
  /** Keeps the last frame for still water to mirror (High and Medium). */
  private waterMirror: WaterMirrorPass | null = null;
  /** The story scene its key light was placed for. */
  private keyScene: Pick<Scene, 'contact' | 'key'> | null = null;
  private readonly gradeNow: Grade = gradeAt(17.5);
  private localReflections: LocalReflections | null = null;
  private readonly reflectionPosition = new THREE.Vector3();
  private readonly hdr: boolean;
  readonly software: boolean;
  private readonly softwareMaterials: SoftwareMaterials | null;
  /** Whether the scene was created with MSAA, fixed for the page's life (see QUALITY). */
  readonly msaa: boolean;
  /** The dynamic point lights (siren, muzzle flash, explosion flash) as their owners drive them. */
  private pointSources: THREE.PointLight[] = [];
  /** On 'few', the lights actually drawn: the most visible sources are copied into them each frame. */
  private readonly lightPool: THREE.PointLight[] = [];
  /** Ambient vehicle views hidden beyond the tier's vehicle draw distance. */
  private readonly farHidden = new Set<AnyVehicleView>();
  private readonly tmpV = new THREE.Vector3();
  private contextLost = false;
  /** The shadow map hookShadowMap last wrapped. */
  private hookedShadowMap: THREE.WebGLShadowMap | null = null;
  /** Set up on the first context loss (see guardStaleDeletes). */
  private newGlGeneration: (() => void) | null = null;
  private ratio = 0;
  private sim: ViewState | null = null;
  /** Id of the player slot this screen belongs to: its car, camera target and reflections. */
  private localPlayerId = 0;
  private unsub: Array<() => void> = [];
  private smokeTimer = 0;
  /** Rounds of the player's current automatic burst (every second one draws a tracer), and the sim time of the last. */
  private autoRounds = 0;
  private lastAutoRound = -Infinity;
  private quality: Quality = 'high';
  private readonly canyon: CanyonLight | null;
  /** The street's haze (High). */
  private air: AirPass | null = null;
  private warmedUp = false;
  /** Everything the game draws, to be compiled ahead of its first use. */
  private readonly shaders: ShaderQueue;
  /** Finds out which of them a new place needs. */
  private readonly survey: ViewSurvey;
  /**
   * 'due': the next render() shows somewhere else, and asks what that takes before it draws. 'asked': the answer is on its
   * way. 'building': it is known, and not all there yet.
   */
  private sight: 'due' | 'asked' | 'building' | 'there' = 'there';
  /** How many shaders the place needed when that was found out. */
  private needed = 0;
  /** The passes over the picture are to be gone through as well: after a warm-up they may all be new. */
  private passesDue = false;
  private readonly lastEye = new THREE.Vector3();
  private readonly lastLook = new THREE.Quaternion();
  private stillFor = 0;
  private readonly inSteps: boolean;
  /** The rest of the constructor's work with `inSteps`: run it to its end before anything else. Yields how much is done, 0 to 1. */
  readonly building: Generator<number, void>;
  /** The streetcars' joints and doors, and the people in them. */
  private readonly streetcars = new StreetcarJoints();
  private readonly riders = new StreetcarRiders();
  private shadowStandInGroup: THREE.Group | null = null;
  time = 0;

  constructor(canvas: HTMLCanvasElement, private readonly world: StaticWorld, settings: RenderSettings) {
    const gpu = settings.gpu ?? probeGpu();
    this.software = gpuClass(gpu.renderer) === 'software';
    this.softwareMaterials = this.software ? new SoftwareMaterials() : null;
    this.hdr = gpu.halfFloat && !this.software;
    this.lightSprites = new LightSprites(this.software);
    // Garage interiors and the occlusion at the foot of walls: patched into three's lighting chunks before the first program is built.
    const field = this.software ? null : wallFieldOf(world.layout);
    this.wallField = field ? wallFieldTexture(field) : null;
    this.msaa = QUALITY[settings.quality].msaa && !this.software;
    const powerPreference = 'high-performance';
    // Three uses the renderer options below for the HDR scene's depth and MSAA. Only its final
    // fullscreen triangle reaches the canvas, so that surface needs neither. LDR draws straight to it.
    // Prime the canvas so Three gets the same context from getContext(). Passing it as "context"
    // would change Three's default clear alpha from 1 to 0 both here and on context restoration.
    if (this.hdr) canvas.getContext('webgl2', { powerPreference, alpha: true, depth: false, antialias: false });
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.msaa,
      powerPreference,
      outputBufferType: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    });
    const canyon = this.canyon = this.hdr ? new CanyonLight(this.renderer, world.layout, nightSources(world)) : null;
    installInteriorLight(interiorsOf(world.layout.garages, (x, z) => world.groundHeight(x, z)), field && this.wallField ? { texture: this.wallField, field } : null, canyon?.texture ?? null);
    installCascadeShadows();
    installAgxLook();
    installHaze();
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    skipEmptyDraws(this.renderer);
    this.renderer.setOpaqueSort(nearestFirst as Parameters<THREE.WebGLRenderer['setOpaqueSort']>[0]);
    this.hookShadowMap();
    // The HDR output pass would otherwise reset the counters; reset them per frame instead.
    this.renderer.info.autoReset = false;
    this.cameraCtl = new CameraController(canvas.clientWidth / Math.max(1, canvas.clientHeight));
    this.cameraCtl.baseFov = settings.fov;
    this.cameraCtl.driverMount = (v, dt) => this.prepareDriver(v, dt);

    // Without half-float targets there is no environment map (three's PMREM needs them).
    this.env = new Environment(this.scene, this.renderer, { hdr: this.hdr, software: this.software });
    if (canyon) this.env.setCanyon(canyon);
    const chunk = this.software ? STATIC_CHUNK_SIZE : HARDWARE_CHUNK_SIZE;
    this.shaders = new ShaderQueue(this.renderer, this.scene, this.cameraCtl.camera, this.hdr);
    this.survey = new ViewSurvey(this.renderer, this.scene, this.cameraCtl.camera, this.shaders);
    this.shaders.install();
    this.survey.install();
    this.crowd.avatars.onBody = (mesh) => this.shaders.add(mesh);
    this.inSteps = settings.inSteps ?? false;
    this.building = this.build(canvas, world, settings, chunk, field);
    if (!this.inSteps) while (!this.building.next().done);
  }

  /** The long part of the constructor. Its owner may draw the loading bar between two steps. */
  private *build(canvas: HTMLCanvasElement, world: StaticWorld, settings: RenderSettings, chunk: number, field: WallField | null): Generator<number, void> {
    yield 0;
    this.env.setShore(world, settings.early?.water);
    setPilings(this.env.sea, world.layout.decks.filter((d) => !d.bridge && !d.dirt));
    this.effects.foam.bindSea(this.env.sea);
    this.effects.wakes.bindSea(this.env.sea);
    this.pool.bindSea(this.env.sea);
    this.cameraCtl.bindSea(this.env.sea);
    this.crowd.bindSea(this.env.sea);
    this.crowd.bindGround((x, z) => world.groundHeight(x, z), pushOut(world));
    this.pool.bindGround(world);
    yield 0;
    this.city = new CityView(world, chunk, this.software, this.renderer.capabilities.maxTextures, true, settings.early?.shore);
    for (const done of this.city.building) yield 0.15 * done;
    if (this.canyon) this.city.buildingU.streetMap = { value: this.canyon.map };
    yield 0.15;
    this.cameraCtl.overhangs = this.city.overhangs;
    this.props = new PropsView(world, chunk, this.city.planters);
    this.props.onTreeContact = (tree, crown, dx, dz, landed) => {
      this.effects.treeContact(tree, crown, dx, dz, landed);
      if (landed) this.onTreeLanding?.(crown.x, crown.y, crown.z, tree.scale);
    };
    this.city.wind = this.props.windUniforms;
    yield 0.152;
    this.streetLighting = new StreetLighting(world);
    this.lampShadows = new LampShadows(this.streetLighting.group.children.filter((o): o is THREE.SpotLight => o instanceof THREE.SpotLight));
    this.sites = new SiteView(world, this.city.overhangs);
    if (this.wallField && field) shadePavement(this.wallField, field, this.city.overhangs, world.eastElm.values());
    yield 0.154;
    this.turbines = new TurbineView(world);
    this.turbines.foam.bindSea(this.env.sea);
    this.offshore = new OffshoreView(world);
    this.regatta.bindSea(this.env.sea);
    this.monorail = new MonorailView(world);
    if (hasWestwind(world.layout)) {
      this.westwind = new WestwindView();
      this.scene.add(this.westwind.group);
      this.softwareMaterials?.apply(this.westwind.group);
      this.coastalFerry = new CoastalFerryView();
      this.scene.add(this.coastalFerry.group);
      this.softwareMaterials?.apply(this.coastalFerry.group);
      this.harbourHop = new HarbourHopView(world);
      this.scene.add(this.harbourHop.group);
      this.softwareMaterials?.apply(this.harbourHop.group);
      this.crowd.launch = this.harbourHop;
      this.juniper = new JuniperView();
      this.scene.add(this.juniper.ship);
      this.softwareMaterials?.apply(this.juniper.ship);
    }
    yield 0.156;
    // Auto-updating an identity root forces every static child to multiply its world
    // matrix again on every draw. Moving children still update their own matrices.
    for (const root of [this.scene, this.city.group, this.props.group]) root.matrixAutoUpdate = false;
    this.scene.add(this.activityFx.group, this.sites.group, this.turbines.group, this.turbines.foam.mesh, this.offshore.group, this.regatta.mesh, this.monorail.group, this.carSheet.mesh);
    // The headlights light the ground in its own shading: every road, pavement, lawn, beach and track, and the crop fields and their plants held under a limit (the software tier paints them).
    // The shop, lobby and house fronts take them too, for their doorways' floors, which were dark rectangles in a pool on the pavement.
    const fronts = this.city.materials.storefront;
    const paved = new Set([...this.city.wet.materials, ...this.city.ground.materials, ...(fronts ? [fronts] : []), ...this.city.lit.things]);
    const leaves = [...this.city.lit.leaves];
    if (!this.software) {
      this.lightSprites.lightGround(paved);
      this.lightSprites.lightGround(leaves, true);
    }
    this.softwareMaterials?.apply(this.monorail.group);
    this.softwareMaterials?.apply(this.sites.group);
    this.softwareMaterials?.apply(this.turbines.group);
    this.softwareMaterials?.apply(this.offshore.group);
    this.softwareMaterials?.apply(this.regatta.mesh);
    this.softwareMaterials?.apply(this.activityFx.group);
    this.scene.add(this.streetLighting.group, this.footShadows.mesh);
    this.crowd.smoke = (what, at, way, draw) => (what === 'glow' ? this.effects.ember(at.x, at.y, at.z, draw) : what === 'tip' ? this.effects.puff(at.x, at.y, at.z, 0, 0.16, 0, 1.2, 0.008, 0.07, 0xe4e6e9, 0xc4c8ce, 0.05, -0.12, 0.6) : this.effects.puff(at.x, at.y, at.z, way.x * 1.5, way.y * 1.5, way.z * 1.5, 1.3, 0.03, 0.3, 0xe4e6e9, 0xc4c8ce, 0.035, -0.3, 2));
    this.scene.add(this.city.group, this.props.group, this.crowd.group, this.effects.group, this.markers.group, this.lightSprites.group, this.vehicleParts.group, this.throwView.group, this.streetcars.group);
    this.lightSprites.haze.attach(this.props.group.getObjectByName('lampHalos'));
    this.softwareMaterials?.apply(this.city.group);
    this.softwareMaterials?.apply(this.props.group);
    this.softwareMaterials?.apply(this.crowd.group);
    this.softwareMaterials?.apply(this.throwView.group);
    // (Before any of its programs is built: they take these uniforms over.)
    this.city.wet.mirror(this.lightSprites.wetLights, this.env.sea);

    // After the sun (added by Environment), so three orders the cascade second among the shadowed directional lights.
    this.scene.add(this.nearCascade.light, this.nearCascade.light.target);
    this.headlight = new THREE.SpotLight(0xfff4dc, 0, 70, 0.55, 0.55, 2);
    this.scene.add(this.headlight, this.headlight.target);
    this.scene.add(this.floods.light, this.floods.light.target);
    this.floods.roofAt = (x, z) => coverAt(this.cover, x, z);
    this.floods.lamps = () => this.props.lampLights;
    this.siren = new THREE.PointLight(0xff2020, 0, SIREN_RANGE, SIREN_DECAY);
    this.scene.add(this.siren);
    for (let i = 0; i < FEW_POINT_LIGHTS; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 30, 1.6);
      l.visible = false;
      this.lightPool.push(l);
      this.scene.add(l);
    }
    // three registers its own handlers first (it calls preventDefault so the browser may restore).
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    yield 0.157;
    this.setQuality(settings.quality);
    this.resize();
    yield 0.158;
    // Bake the environment map first, so the warm-up compiles the env-mapped variants that are drawn.
    this.env.update(17.5, new THREE.Vector3(), this.cameraCtl.camera, 0, this.renderer);
    yield 0.159;
    this.surveyTitle();
    yield 0.16;
    this.country = new CountryView(world, this.city, this.props.windUniforms, this.software, this.env.sea, this.props.roadside, true);
    this.country.clubTuning = () => this.clubTuning?.();
    for (const done of this.country.building) {
      if (this.survey.done()) this.shaders.run(SHADER_SLICE_MS, SHADERS_AHEAD.building, true);
      yield 0.16 + 0.14 * done;
    }
    this.cameraCtl.lookout.head = this.country.moving.getObjectByName('kestrel-scope-head');
    this.cameraCtl.lookout.opalHead = this.country.moving.getObjectByName('opal-scope-head');
    this.cameraCtl.lookout.ram = this.country.cliff?.herd.target;
    this.country.group.matrixAutoUpdate = false;
    this.scene.add(this.country.group);
    if (!this.software) {
      const { wet, ground, lit } = this.city;
      this.lightSprites.lightGround(new Set([...wet.materials, ...ground.materials, ...lit.things].filter((m) => !paved.has(m))));
      this.lightSprites.lightGround([...this.country.fields.ground, ...this.country.fields.crops, ...[...lit.leaves].filter((m) => !leaves.includes(m))], true);
      this.lightSprites.lightGround(this.country.valley.lit);
    }
    this.softwareMaterials?.apply(this.country.group);
    this.cover = buildCoverMap(world, COVER_CELL, this.city.overhangs);
    this.crowd.rainCover = this.cover;
    this.rain = new Rain(this.cover, this.lightSprites.headlights);
    if (world.eastElm.size) this.runoff = new ElmRunoff(world.eastElm.values(), this.city.overhangs, this.rain);
    this.scene.add(this.rain.mesh);
    this.city.wet.setCover(this.rain.cover, this.rain.coverRect);

    // Once more, for what the country brought.
    this.setQuality(settings.quality);
    // The warm-up takes one of every vehicle: their shapes are made here, between paints.
    for (const kind of Object.keys(VEHICLE_SPECS) as VehicleKind[]) {
      yield 0.31;
      this.pool.release(this.pool.acquire(kind));
    }
    yield 0.32;
    this.cameraCtl.toTitle();
    this.warmup();
    this.warmedUp = true;
  }

  /**
   * The city stands and the country is still to be built, which takes seconds: meanwhile the driver can build what the title
   * shows of the city. It is asked for again, with its people and cars, before the title is drawn (prepare).
   */
  private surveyTitle(): void {
    if (!this.inSteps || this.world.layout.plan.name !== 'lakefront') return;
    for (const o of this.scene.children) this.shaders.add(o);
    new TitleTour().frame(this.cameraCtl.camera);
    this.cameraCtl.camera.updateMatrixWorld();
    this.scene.updateMatrixWorld();
    this.shaders.rehearse();
    this.survey.start();
  }

  /** How much of what the next picture needs is there, 0 to 1. Below 1 (a new place, a change of quality) nothing is drawn: see prepare. */
  get prepared(): number {
    return this.sight === 'there' ? 1 : this.sight === 'building' ? 1 - this.shaders.wants / (this.needed + 1) : 0;
  }

  /** Shaders are still being built behind the running game. */
  get warming(): boolean {
    return this.shaders.left > 0;
  }

  /** The next render() does not draw: it only finds out what its picture needs. */
  get surveyDue(): boolean {
    return this.sight === 'due';
  }

  /** Builds more of what the next picture needs, in a slice short enough for the page to stay alive. Returns `prepared`. */
  prepare(): number {
    if (this.sight === 'asked' && this.survey.done()) {
      this.sight = 'building';
      this.needed = this.shaders.wants;
    }
    if (this.sight === 'building') {
      this.shaders.run(SHADER_SLICE_MS, SHADERS_AHEAD[this.shaders.parallel ? 'parallel' : 'serial'], true);
      if (this.shaders.wants === 0) this.sight = 'there';
    }
    return this.prepared;
  }

  /**
   * The shadow pass tests objects against the main camera's layers: only there may it see the shadow-only casters.
   * three builds a new shadow map when the WebGL context is restored (copying only its flags), so this runs again
   * then; it wraps each shadow map once.
   */
  private hookShadowMap(): void {
    const shadowMap = this.renderer.shadowMap;
    if (shadowMap === this.hookedShadowMap) return;
    this.hookedShadowMap = shadowMap;
    const renderShadows = shadowMap.render;
    shadowMap.render = (lights, scene, camera) => {
      const had = camera.layers.isEnabled(SHADOW_LAYER);
      camera.layers.enable(SHADOW_LAYER);
      try {
        const lamps = lights.filter((l) => l instanceof THREE.SpotLight);
        if (lamps.length === 0) renderShadows.call(shadowMap, lights, scene, camera);
        else {
          renderShadows.call(shadowMap, lights.filter((l) => !(l instanceof THREE.SpotLight)), scene, camera);
          this.withoutStatics(() => renderShadows.call(shadowMap, lamps, scene, camera));
        }
      } finally {
        if (!had) camera.layers.disable(SHADOW_LAYER);
      }
    };
  }

  /**
   * Draws the street lamps' shadow maps, which hold people and vehicles only. A lamp lights 22 m round it, but the city
   * and the props are drawn in cells of up to 256 m, whole: with them the two lamps' maps drew two to four million
   * triangles a frame at night, about as many as everything else, for shadows of kerbside things the occlusion grounds.
   */
  private withoutStatics(draw: () => void): void {
    const statics = [this.city.group, this.props.group, this.sites.group, this.turbines.group, this.offshore.group, this.monorail.group, ...(this.country ? [this.country.group] : [])];
    const shown = statics.map((g) => g.visible);
    for (const g of statics) g.visible = false;
    try {
      draw();
    } finally {
      statics.forEach((g, i) => { g.visible = shown[i]!; });
    }
  }

  /** Builds one view per vehicle kind and compiles every shader up front to avoid hitches later. */
  private warmup(): void {
    // The previous warm-up's fade copies go first, so the part-batch buckets drawn with them retire at the begin() below,
    // before this compile: retired after it, a bucket's program (new for a new tier) was deleted while still linking,
    // and Chrome logged GL_INVALID_VALUE for it.
    this.softwareMaterials?.forget(this.fadeKeepers);
    for (const m of this.fadeKeepers) m.dispose();
    this.fadeKeepers = [];
    const tmp: AnyVehicleView[] = [];
    // A second view of each kind stays whole while the first fades (below), so the one compile covers a vehicle's own
    // materials (its paint and fittings, drawn whole) as well as their fade copies.
    const whole: AnyVehicleView[] = [];
    // And a third wears the player car's reflective finishes (High), see below.
    const reflections = this.hdr && !this.software && this.quality === 'high';
    const shiny: AnyVehicleView[] = [];
    for (const kind of Object.keys(VEHICLE_SPECS) as VehicleKind[]) {
      for (const list of reflections ? [tmp, whole, shiny] : [tmp, whole]) {
        const v = this.pool.acquire(kind);
        v.group.position.set(0, -50, 0);
        this.scene.add(v.group);
        this.softwareMaterials?.apply(v.group);
        list.push(v);
      }
    }
    // The part batches' instanced variants are compiled too.
    this.vehicleParts.begin();
    for (const v of tmp) {
      v.group.updateMatrix();
      v.drawParts(this.vehicleParts);
      // And the far version's (with the software tier's own instead).
      v.setDistant(true, this.software);
      v.drawParts(this.vehicleParts);
      v.setDistant(false);
    }
    // And a burnt-out wreck of each car kind, near and far (the burnt material on its own meshes and in the part batches).
    const burnt: VehicleView[] = [];
    for (const kind of Object.keys(VEHICLE_SPECS) as VehicleKind[]) {
      const v = this.pool.acquire(kind);
      if (!(v instanceof VehicleView)) {
        this.pool.release(v);
        continue;
      }
      v.group.position.set(0, -50, 0);
      this.scene.add(v.group);
      burnt.push(v);
    }
    for (const v of burnt) {
      v.warmBurnt(true);
      this.softwareMaterials?.apply(v.group);
      v.group.updateMatrix();
      v.drawParts(this.vehicleParts);
      v.setDistant(true, this.software);
      v.drawParts(this.vehicleParts);
      v.setDistant(false);
    }
    // One worn and broken (carWear), its fade copies too.
    for (const list of reflections ? [tmp, whole, shiny] : [tmp, whole]) {
      const v = this.pool.acquire('sedan') as VehicleView;
      v.group.position.set(0, -50, 0);
      v.warmWear();
      this.scene.add(v.group);
      this.softwareMaterials?.apply(v.group);
      list.push(v);
    }
    // The player car's reflective finishes and the cube filter, so the first drive compiles neither; the finished rims
    // join the part batches too, whose copies of them have a program of their own.
    if (reflections) {
      this.localReflections ??= new LocalReflections(this.renderer, this.scene);
      this.localReflections.warm(shiny.map((v) => v.group));
      for (const v of shiny) {
        v.group.updateMatrix();
        v.drawParts(this.vehicleParts);
      }
    }
    this.vehicleParts.end();
    if (this.vehicleParts.takeChanged()) this.softwareMaterials?.apply(this.vehicleParts.group);
    // And the fade copies of a car fading out (hashed alpha), with the hashed-alpha depth of its shadow.
    for (const v of tmp) {
      v.beginFade();
      v.setFade(0.5);
      this.softwareMaterials?.apply(v.group);
    }
    const depthProbe = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshDepthMaterial({ alphaHash: true }));
    depthProbe.position.set(0, -50, 0);
    this.scene.add(depthProbe);
    // Loaded asset models are in the scene only while compiling, so their programs exist before the first use.
    const assetProbe = assets.warmGroup();
    this.softwareMaterials?.apply(assetProbe);
    this.scene.add(assetProbe);
    this.markers.warmArrow();
    const heliProbe = this.markers.helicopterProbe();
    this.softwareMaterials?.apply(heliProbe);
    this.scene.add(heliProbe);
    const railProbe = streetcarLine(this.world.roads) ? StreetcarJoints.probe() : new THREE.Group();
    this.softwareMaterials?.apply(railProbe);
    this.scene.add(railProbe);
    // The effects' shadow material and the burnt-wreck variants (plain, instanced, fade copy).
    const fxProbe = this.effects.warmupProbes(fadeMaterial);
    // The probes are kept across warm-ups: their software stand-ins are swapped in once.
    const fxFresh = !fxProbe.userData.warmed;
    fxProbe.userData.warmed = true;
    // And the shadow programs of instanced batches with their own depth material (debris, far vehicle bodies).
    const shadowScene = new THREE.Scene();
    shadowScene.add(this.effects.shadowProbes([this.vehicleParts.shadowDepthMaterial]), this.shadowStandIns());
    if (fxFresh) this.softwareMaterials?.apply(fxProbe);
    this.scene.add(fxProbe);
    // Noted down now, in what everything wears at this moment; compiled below or while the game runs.
    // The rain and the lamp haze are among it though they are hidden: the first shower or night costs no program build.
    const { shaders } = this;
    shaders.clear();
    const probes = new Set<THREE.Object3D>([assetProbe, heliProbe, railProbe, fxProbe, depthProbe, ...[...tmp, ...shiny, ...burnt].map((v) => v.group)]);
    // Every trim uses the same programs. Keep the sedan for the next drive
    // so replacing an interior never drops their last compiled material.
    this.driverProbe ??= new DriverCabin('sedan');
    if (!this.driverProbe.group.parent) this.driverProbe.group.visible = false;
    probes.add(this.driverProbe.group);
    // First the city and every vehicle as it drives, then what is seen seldom. What the camera sees comes before either (see prepare).
    for (const o of this.scene.children) if (!probes.has(o)) shaders.add(o);
    if (this.renderer.shadowMap.enabled) {
      shaders.add(shadowScene, true);
      shaders.addShadows(this.scene);
    }
    for (const o of probes) shaders.add(o);
    this.scene.remove(assetProbe, heliProbe, railProbe);
    this.scene.remove(fxProbe);
    this.scene.remove(depthProbe);
    depthProbe.geometry.dispose();
    // Kept, undisposed, so the programs they compiled stay for the session's fades (a program goes with its last user).
    const kept = [depthProbe.material, ...tmp.flatMap((v) => v.endFade()), ...(reflections ? this.localReflections?.endWarm() ?? [] : [])];
    this.fadeKeepers = kept;
    for (const v of burnt) v.warmBurnt(false);
    // The shader queue already has the probes. Three walks even invisible cars
    // and all their parts each frame to update world matrices.
    for (const v of [...tmp, ...whole, ...shiny, ...burnt]) {
      this.scene.remove(v.group);
      this.pool.release(v);
    }
    this.vehicleParts.begin();
    this.vehicleParts.end();
    if (!this.inSteps) shaders.run();
    this.newSight();
    this.passesDue = this.surveyDue;
  }

  /** The next picture is of somewhere else: what it needs is to be there before it is drawn. */
  private newSight(): void {
    this.sight = this.shaders.left > 0 ? 'due' : 'there';
  }

  /**
   * Keep the shadow programs for people, the things they carry, fading vehicles and textured casters.
   * People cast from the front of their hair cards. The other casters use the backs of their faces.
   */
  private shadowStandIns(): THREE.Group {
    if (this.shadowStandInGroup) return this.shadowStandInGroup;
    const g = new THREE.Group();
    this.crowd.addHeldShadowProbes(g);
    const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    map.needsUpdate = true;
    g.add(new THREE.Mesh(geo, this.crowd.avatars.depthMaterial(map)));
    // (three builds another program for a shape without normals, as a car's shadow body is: every car that faded out built it anew.)
    const bare = geo.clone().deleteAttribute('normal');
    for (const [m, shape] of [[new THREE.MeshDepthMaterial({ alphaHash: true }), geo], [new THREE.MeshDepthMaterial({ alphaHash: true }), bare], [new THREE.MeshDepthMaterial({ map }), geo]] as const) {
      m.side = THREE.BackSide;
      const o = new THREE.Mesh(shape, m);
      o.position.set(0, -60, 0);
      o.frustumCulled = false;
      g.add(o);
    }
    this.shadowStandInGroup = g;
    return g;
  }

  /** Applies a tier from the QUALITY table live (MSAA excepted, see the constructor). */
  setQuality(q: Quality): void {
    this.quality = q;
    const t = QUALITY[this.software ? 'low' : q];
    this.renderer.shadowMap.enabled = t.shadows;
    this.env.setShadows(t.shadows);
    // The size and samples of the sky's cloud maps follow the tier.
    this.env.setQuality(q);
    const shadow = this.env.sun.shadow;
    if (!t.shadows || shadow.mapSize.x !== t.shadowSize) {
      // Freed on Low; rebuilt at the new size on the next shadow pass otherwise.
      shadow.map?.dispose();
      (shadow as { map: THREE.WebGLRenderTarget | null }).map = null;
      shadow.mapSize.set(t.shadowSize, t.shadowSize);
    }
    // High: the near cascade round the player, and the sun map's bias in metres for its 7.3 cm texel; Medium's for its
    // 14.6 cm texel and three's five-tap kernel.
    const cascade = !this.software && q === 'high' && t.shadows;
    this.nearCascade.setEnabled(cascade);
    this.env.setCityShade(cascade ? -1 : t.shadows ? 58 : 0);
    shadow.bias = cascade ? -FAR_BIAS_M / SHADOW_DEPTH : MEDIUM_SHADOW_BIAS;
    shadow.normalBias = cascade ? FAR_NORMAL_BIAS : MEDIUM_NORMAL_BIAS;
    this.setPost(t);
    this.effects.setTier(this.software ? 'software' : q);
    // Without a bloom halo the coloured lamps (traffic lights) must carry their hue in the lamp itself.
    this.props.setGlow(this.bloom !== null);
    this.props.setWindEnabled(!this.software && q !== 'low');
    this.props.setDetail(!this.software && q === 'high');
    setVehicleDetail(!this.software && q === 'high');
    this.country?.setTier(this.software ? 'software' : q);
    // Dynamic lights: on 'few' the sources stay hidden and feed the pool (see syncLightPool).
    // The number of visible lights only changes here, so shaders are not rebuilt during play.
    this.collectPointSources();
    for (const l of this.pointSources) l.visible = t.pointLights === 'all';
    for (const l of this.lightPool) {
      l.visible = t.pointLights === 'few';
      l.intensity = 0;
    }
    this.headlight.visible = t.headlight;
    this.floods.light.visible = !this.software && t.pointLights === 'few';
    this.monorail.setGlow(t.railGlow);
    this.rain?.setCount(this.software ? SOFTWARE_RAIN_DROPS : t.rainDrops);
    this.city.wet.setMode(t.wetGround);
    this.lightSprites.wetLimit = t.pointLights === 'all' ? WET_LIGHTS : t.pointLights === 'few' ? 10 : 8;
    this.city.wet.uniforms.uWetReads.value = t.pointLights === 'all' ? STREET_READS : 2;
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.city.setAnisotropy(this.software ? 'software' : q, maxAnisotropy);
    this.city.setQuality(q, maxAnisotropy, this.software);
    this.env.setWaterGrid(!this.software && t.waterGrid, t.waterRings);
    this.streetLighting.group.visible = !this.software && q === 'high';
    this.lampShadows.setEnabled(cascade);
    if (q !== 'high') this.clearLocalReflections();
    this.resize();
    // Compile the new light / shadow variants now rather than when each object first shows up.
    if (this.warmedUp) this.warmup();
  }

  /**
   * The effects chain: High [ContactShadows, Bloom, Finish], Medium [Bloom, Finish], Low [Finish].
   * Without half-float output (software, hdr=false) three allows no effects at all.
   */
  private setPost(t: Readonly<TierSpec>): void {
    if (!this.hdr) return;
    // High adds local contact shading; all tiers retain their existing native render scale.
    if (t.bloom && this.quality === 'high') {
      this.contactShadows ??= new ContactShadows(this.scene, this.cameraCtl.camera);
    } else {
      this.contactShadows?.dispose();
      this.contactShadows = null;
    }
    if (t.bloom) {
      if (!this.bloom) {
        const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
        // Threshold sits above sun-lit albedo so only emissive lights, the sun and explosions bloom.
        this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), BLOOM_STRENGTH, 0.5, BLOOM_THRESHOLD);
        capBloom(this.bloom);
      }
    } else {
      // Off on Low: free its render targets too (a fresh pass is made if it comes back).
      this.bloom?.dispose();
      this.bloom = null;
    }
    // High's alone: resolving the multisampled depth it needs costs an integrated GPU some 3.5 ms a frame.
    const marched = this.env.marchedAir = this.quality === 'high' && this.canyon !== null;
    if (marched) {
      this.air ??= new AirPass(this.cameraCtl.camera, this.canyon!.shadeMap, this.lightSprites.headlights);
    } else {
      this.air?.dispose();
      this.air = null;
    }
    // A page started on Low keeps its single-sample scene target. Keep FXAA until a reload enables MSAA.
    const fxaa = t.aa === 'fxaa' || (t.aa === 'msaa' && !this.msaa);
    if (fxaa || t.grade) {
      // Kept across tier switches: they only change its uniforms, so its program is never rebuilt.
      this.finish ??= new FinishPass();
      this.finish.fxaa = fxaa;
      this.finish.rushTaps = this.quality === 'high' ? 10 : 5;
      this.finish.grade = t.grade;
      this.finish.vignetteOverride = null;
    } else {
      this.finish?.dispose();
      this.finish = null;
    }
    if (this.hdr && this.quality !== 'low') {
      this.waterMirror ??= new WaterMirrorPass(
        this.cameraCtl.camera, this.world.layout.water.flatMap(w => w.rects.length ? w.rects : [w.bounds]),
        this.env.sea, (x, z) => this.world.waterDepth(x, z) > 0,
      );
    } else {
      this.waterMirror?.dispose();
      this.waterMirror = null;
    }
    this.renderer.setEffects(this.worldPasses());
  }

  private worldPasses() {
    return [this.contactShadows, this.air, this.waterMirror, this.bloom, this.finish].filter(p => p !== null);
  }

  /** The house plays the print at its own exposure. Keep the HDR depth
   * buffer but leave the street camera's air, reflections and grade out. */
  drawScreen(draw: (renderer: THREE.WebGLRenderer) => void): void {
    const r = this.renderer;
    const active = this.worldPasses().filter(p => p.enabled);
    const toneMapping = r.toneMapping, exposure = r.toneMappingExposure;
    for (const pass of active) pass.enabled = false;
    r.toneMapping = THREE.LinearToneMapping;
    r.toneMappingExposure = 1;
    r.info.reset();
    try {
      draw(r);
    } finally {
      r.toneMapping = toneMapping;
      r.toneMappingExposure = exposure;
      for (const pass of active) pass.enabled = true;
    }
  }

  /** Debug override of FinishPass until the next setQuality. A vignette of null returns it to the time of day. */
  overridePost(o: { aa?: 'none' | 'fxaa'; grade?: boolean; vignette?: number | null }): PostState {
    const f = this.finish;
    if (f) {
      if (o.aa !== undefined) f.fxaa = o.aa === 'fxaa';
      if (o.grade !== undefined) f.grade = o.grade;
      if (o.vignette !== undefined) f.vignetteOverride = o.vignette;
      f.setGrade(this.gradeNow);
    }
    return this.post;
  }

  /** Whether this renderer can run post-processing at all (FinishPass, Low's FXAA): it needs half-float output. */
  get postProcessing(): boolean {
    return this.hdr;
  }

  get post(): PostState {
    const f = this.finish;
    return {
      aa: f?.fxaa ? 'fxaa' : this.msaa ? 'msaa' : 'none',
      grade: f?.grade ?? false,
      vignette: f ? f.vignetteOverride ?? this.gradeNow.vignette : 0,
    };
  }

  /** Every point light in the scene except the pool's own: the siren, the effects' flashes, and any added later. */
  private collectPointSources(): void {
    const pool = new Set<THREE.Object3D>(this.lightPool);
    const found: THREE.PointLight[] = [];
    this.scene.traverse((o) => {
      if (o instanceof THREE.PointLight && !pool.has(o)) found.push(o);
    });
    this.pointSources = found;
  }

  /** On 'few': copies the most visible lit sources into the pool lights, the rest go dark for the frame. */
  private syncLightPool(): void {
    if (QUALITY[this.quality].pointLights !== 'few') return;
    const cam = this.cameraCtl.camera.position;
    const pool = this.lightPool;
    const picked: Array<{ l: THREE.PointLight; score: number }> = [];
    for (const l of this.pointSources) {
      if (l.intensity <= 0) continue;
      const p = l.parent ? l.parent.localToWorld(this.tmpV.copy(l.position)) : this.tmpV.copy(l.position);
      const range = l.distance > 0 ? l.distance : 50;
      // Brighter and closer to the camera first: a flash 200 m away lights nothing on screen.
      const score = l.intensity / (1 + (p.distanceTo(cam) / range) ** 2);
      let i = picked.length;
      while (i > 0 && picked[i - 1]!.score < score) i--;
      if (i < pool.length) picked.splice(i, 0, { l, score });
      if (picked.length > pool.length) picked.pop();
    }
    pool.forEach((dst, i) => {
      const src = picked[i]?.l;
      if (!src) {
        dst.intensity = 0;
        return;
      }
      if (src.parent) src.parent.localToWorld(dst.position.copy(src.position));
      else dst.position.copy(src.position);
      dst.color.copy(src.color);
      dst.intensity = src.intensity;
      dst.distance = src.distance;
      dst.decay = src.decay;
    });
  }

  get currentQuality(): Quality {
    return this.quality;
  }

  /** The pixel ratio handed to three: dprCap x renderScale of the tier on a display at or above the cap. */
  get pixelRatio(): number {
    return this.ratio;
  }

  setFov(fov: number): void {
    this.cameraCtl.baseFov = fov;
  }

  /** The player's Resolution scale (0.5-1): multiplies the tier's pixel ratio (and its software pixel budget). */
  get resolutionScale(): number {
    return this.userScale;
  }

  set resolutionScale(v: number) {
    const s = Math.max(0.5, Math.min(1, v));
    if (s === this.userScale) return;
    this.userScale = s;
    this.resize();
  }

  private userScale = 1;

  resize(): void {
    const canvas = this.renderer.domElement;
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    // Re-read on every resize: zooming or moving to another monitor changes devicePixelRatio.
    const ratio =
      (this.software
        ? softwarePixelRatioFor(this.quality, w, h, window.devicePixelRatio || 1)
        : pixelRatioFor(this.quality, window.devicePixelRatio || 1, w, h)) * this.userScale;
    if (ratio !== this.ratio) {
      this.ratio = ratio;
      this.renderer.setPixelRatio(ratio);
    }
    this.renderer.setSize(w, h, false);
    const cam = this.cameraCtl.camera;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }

  cut(): void {
    this.newSight();
    this.env.resetExposure();
    this.waterMirror?.invalidate();
  }

  attach(sim: ViewState, localPlayerId = 0): void {
    this.cut();
    // Released, not disposed: the warm-up's cube filter stays compiled for the new session's first drive.
    this.localReflections?.release();
    this.drivingView?.setDriverView(false);
    this.drivingView = this.preparedCar = undefined;
    this.releaseCabin();
    this.localPlayerId = localPlayerId;
    this.cameraCtl.localPlayerId = localPlayerId;
    for (const u of this.unsub) u();
    this.unsub = [];
    for (const v of this.vehicleViews.values()) {
      this.scene.remove(v.group);
      this.pool.release(v);
    }
    this.vehicleViews.clear();
    this.endFades();
    this.farHidden.clear();
    this.effects.reset();
    this.activityFx.clear();
    this.crowd.reset();
    this.riders.reset();
    this.throwView.reset();
    this.country.camp.reset();
    this.country.tracks?.reset();
    this.flashAge = Infinity;
    // A new session's clock starts again from 0.
    this.autoRounds = 0;
    this.lastAutoRound = -Infinity;
    this.sim = sim;
    this.props.localBuses = sim.buses?.localService ?? false;
    if (this.westwind) this.westwind.group.visible = sim.interactions.markers.some(m => m.kind === 'westwind');
    const fx = this.effects;
    const ev = sim.events;
    fx.bindWorld(sim.world);
    fx.trackMuzzles((c) => this.crowd.muzzleOf(c));
    fx.trackGuns((c) => this.crowd.gunFrameOf(c));
    this.unsub.push(
      ev.on('vehicleDestroyed', (e) => {
        if (!e.vehicle.inWater) fx.vehicleExploded(e.vehicle);
      }),
      // One flash per trigger pull (a shotgun blast is one flash, not nine).
      ev.on('weaponFired', (e) => {
        const p = this.drawnShot(e.shooter, this.shotFrom.set(e.x, e.y, e.z));
        fx.muzzleFlash(p.x, p.y, p.z, flashSize(e.weapon), e);
        if (e.weapon === 'rocket') fx.rocketLaunched(p.x, p.y, p.z);
        if (e.shooter && e.shooter === this.me(sim).character) this.cameraCtl.addRecoil(e.weapon);
      }),
      ev.on('subtitle', (e) => this.crowd.noteSaid(e.speaker, e.text, e.duration)),
      ev.on('damage', (e) => this.crowd.noteHit(e.victim, e.dirX, e.dirZ, e.healthLoss + e.armourLoss, e.zone, e.kind)),
      // Every bullet or pellet: its tracer and its impact.
      ev.on('shot', (e) => {
        if (e.shooter) this.crowd.noteShot(e.shooter.id);
        // Helicopter rounds have no weaponFired of their own.
        if (!e.shooter) fx.muzzleFlash(e.fx, e.fy, e.fz, flashSize(e.weapon));
        else if (e.hit !== 'none') fx.shotLanded(e.fx, e.fy, e.fz, e.tx, e.ty, e.tz, e.nx, e.ny, e.nz);
        if (e.weapon === 'rocket' || e.weapon === 'fists') return;
        // The player's automatic fire traces every second round of a burst (its first one always).
        // Everyone else's traces every round.
        let traced = true;
        if (e.shooter && e.shooter === this.me(sim).character && WEAPONS[e.weapon].auto) {
          if (sim.time - this.lastAutoRound > 0.25) this.autoRounds = 0;
          this.lastAutoRound = sim.time;
          traced = this.autoRounds++ % 2 === 0;
        }
        // A round into the sea ends at its surface in a splash: the sim lets it run on to the seabed.
        const f = this.drawnShot(e.shooter, this.shotFrom.set(e.fx, e.fy, e.fz));
        const sea = seaCrossing(this.world, e.fx, e.fy, e.fz, e.tx, e.ty, e.tz);
        if (sea) {
          const y = WATER_Y + seaHeightAt(this.env.sea, sea.x, sea.z);
          if (traced) fx.tracer(f.x, f.y, f.z, sea.x, y, sea.z);
          fx.splash(sea.x, y, sea.z, 'small');
          return;
        }
        if (traced) fx.tracer(f.x, f.y, f.z, e.tx, e.ty, e.tz);
        // Flesh hits bleed through 'blood', except helicopter rounds, which come without one.
        if (e.hit === 'world' || e.hit === 'vehicle' || (e.hit === 'flesh' && !e.shooter)) fx.impact(e.tx, e.ty, e.tz, e.nx, e.ny, e.nz, e.hit, e.fx, e.fy, e.fz);
      }),
      ev.on('explosion', (e) => {
        // A blast at the sim's flat sea goes off on the drawn one.
        const water = Math.abs(e.y - WATER_Y) < WATER_BLAST_BAND && this.world.waterDepth(e.x, e.z) > 0;
        fx.explosion(e.x, water ? WATER_Y + seaHeightAt(this.env.sea, e.x, e.z) : e.y, e.z, e.radius, water);
        const c = this.cameraCtl.camera.position;
        const d = Math.hypot(c.x - e.x, c.y - e.y, c.z - e.z);
        // The only blast shake: grows with the radius and fades out by about 70 m.
        this.cameraCtl.addShake((e.radius / 7.5) * Math.max(0, 2.4 - d / 30));
      }),
      ev.on('firework', (e) => fx.firework(e)),
      ev.on('cash', (e) => fx.cash(e.x, e.y, e.z, e.notes)),
      ev.on('impact', (e) => {
        if (e.strength > 7) fx.debris(e.x, e.y, e.z);
        if (e.vehicle && e.vehicle.driver === this.me(sim).character) {
          this.cameraCtl.addKick(e.x - e.vehicle.pos.x, e.z - e.vehicle.pos.z, e.strength);
          // A real crash rattles on after the jolt.
          if (e.strength > 6) this.cameraCtl.addShake(Math.min(1.4, (e.strength - 6) * 0.11));
        }
      }),
      ev.on('propsRestored', (e) => this.props.restoreProps(e.indices)),
      ev.on('propBroken', (e) => {
        this.props.breakProp(e.index, e.dirX, e.dirZ, sim.vehicles);
        const p = this.world.layout.props[e.index];
        if (p.kind === 'hydrant') fx.hydrantSpray(p.x, p.y, p.z);
        if (p.kind === 'lamp') fx.debris(p.x, p.y + 0.6, p.z);
        if (p.kind === 'pumpkin') fx.debris(p.x, p.y, p.z, 0xff7a12, 0xc24a08);
      }),
      ev.on('splash', (e) => fx.splash(e.x, e.y + seaHeightAt(this.env.sea, e.x, e.z), e.z, e.big)),
      ev.on('driveInShush', () => this.country.shush(this.time)),
      ev.on('lightning', (e) => {
        if (this.lightningFlashes) this.flashAge = 0;
        this.env.strike(e.x, e.z, this.cameraCtl.camera);
      }),
      ev.on('blood', (e) => fx.impact(e.x, e.y, e.z, -e.dx, -e.dy, -e.dz, 'flesh')),
    );
    // Crash feedback: sparks where a vehicle grinds along something, glass and body parts flying off hard hits.
    const ground = (x: number, z: number): number => sim.world.groundHeight(x, z);
    // God mode keeps the player's car whole, so nothing comes off it.
    const kept = (v: Vehicle): boolean => v.driver !== null && sim.players.some((p) => p.cheats.godMode && p.character === v.driver);
    this.unsub.push(
      ev.on('scrape', (e) => {
        fx.scrapeSparks(e.vehicle, e.x, e.y, e.z, e.speed);
        for (const v of [e.vehicle, e.other]) if (v && !v.destroyed && v.spec.class === 'car' && !kept(v)) wearFor(v).scrape(e.x, e.z, e.speed);
      }),
      ev.on('impact', (e) => {
        const v = e.vehicle;
        if (v && kept(v)) return;
        // (A burnt-out wreck has no glass left.)
        if (e.strength > 15 && !v?.destroyed) fx.glassShards(e.x, e.y, e.z);
        if (e.strength > 20 && v) fx.shedParts(v, e.x, e.y, e.z, e.strength, ground, !carModel(v.kind)?.panels);
      }),
    );
  }

  private me(sim: ViewState): PlayerView {
    return playerOf(sim, this.localPlayerId);
  }

  /**
   * Where a shot `c` fires from the sim's muzzle `p` is drawn, in place: a swimmer rides the drawn swell (CrowdView.swim),
   * and a rider's window moves with his boat's hull as drawn (riders.ts onDrawn), the gun in his hand and its flash and
   * tracers with it; otherwise where the sim has it.
   */
  private drawnShot(c: Character | null, p: THREE.Vector3): THREE.Vector3 {
    if (c?.state === 'swimming') p.y += seaHeightAt(this.env.sea, c.pos.x, c.pos.z);
    else if (c?.vehicle) onDrawn(c.vehicle, p);
    return p;
  }

  private releaseCabin(): void {
    if (this.driverCabin === this.driverProbe) this.driverCabin?.group.removeFromParent();
    else this.driverCabin?.dispose();
    this.driverCabin = undefined;
  }

  private cabinFor(kind: VehicleKind): DriverCabin {
    if (this.driverCabin?.kind !== kind) {
      this.releaseCabin();
      this.driverCabin = kind === 'sedan' && this.driverProbe ? this.driverProbe : new DriverCabin(kind);
      this.driverCabin.group.visible = false;
      this.scene.add(this.driverCabin.group);
    }
    return this.driverCabin;
  }

  /** A low resolution scale can leave only a handful of pixels for a digit. */
  get dashboardVisible(): boolean {
    return !!this.driverCabin?.group.visible && this.renderer.domElement.height >= 660 &&
      this.driverCabin.canReadDials(this.cameraCtl.camera);
  }

  get driverMirrorCaptures(): number {
    return this.driverCabin?.group.visible ? this.driverCabin.mirror.captures : 0;
  }

  /** Audio follows the actual return stroke, including under an overpass. */
  get cabinSound() {
    return this.driverCabin?.group.visible && !this.photo ? this.driverCabin.sound : null;
  }

  /** Step the driver's suspension before placing the lens. All other cars still step in syncVehicles. */
  private prepareDriver(v: Vehicle, dt: number): DriverCabin | null {
    const view = this.vehicleViews.get(v.id);
    const sim = this.sim;
    if (!(view instanceof VehicleView) || !sim) return null;
    const cabin = this.cabinFor(v.kind);
    const night = lampDarkness(sim.clock.hours, sim.weather.state.dim);
    setLampExposure(this.renderer.toneMappingExposure);
    view.sync(v, dt, this.time, night, this.bloom !== null);
    this.preparedCar = v;
    cabin.frame.copy(view.group.matrix);
    return cabin;
  }

  private syncVehicles(sim: ViewState, dt: number, night: number): void {
    setLampExposure(this.renderer.toneMappingExposure);
    const seen = new Set<number>();
    for (const v of sim.vehicles) {
      if (v.removed) continue;
      seen.add(v.id);
      let view = this.vehicleViews.get(v.id);
      if (!view) {
        view = this.pool.acquire(v.kind);
        view.bind(v);
        this.scene.add(view.group);
        this.vehicleViews.set(v.id, view);
        if (!(view instanceof VehicleView)) {
          view.beginFade();
          view.setFade(0);
          this.fadingIn.push({ view, t: 0 });
        }
      }
      if (view instanceof VehicleView) view.lead = StreetcarJoints.lead(sim.vehicles, v);
      // Without a bloom halo the light bars, like the traffic lights, must carry their hue in the lamp itself.
      if (v !== this.preparedCar) view.sync(v, dt, this.time, night, this.bloom !== null);
      this.chooseDetail(view, v, sim);
      this.softwareMaterials?.apply(view.group);
      this.cullFar(view, v);
    }
    this.updateFrustum();
    for (const [id, view] of this.vehicleViews) {
      if (!seen.has(id)) {
        this.farHidden.delete(view);
        this.vehicleViews.delete(id);
        this.effects.skids.break(`${id}:l`);
        this.effects.skids.break(`${id}:r`);
        // A bike or boat still fading in fades out from where it got to.
        const k = this.fadingIn.findIndex((e) => e.view === view);
        const left = k >= 0 ? this.fadingIn[k]!.view.fadeLevel : 1;
        if (k >= 0) this.fadingIn.splice(k, 1);
        // Removed in view (a cleared wreck, a mission car): it fades out where it was instead of vanishing.
        if (view.group.visible && this.inView(view, VEHICLE_FADE_RANGE)) {
          view.beginFade();
          this.softwareMaterials?.apply(view.group);
          this.fadingViews.push({ view, t: (1 - left) * VEHICLE_FADE_OUT });
        } else if (view.fading) this.endFade(view);
        else {
          this.scene.remove(view.group);
          this.pool.release(view);
        }
      }
    }
    for (let i = this.fadingIn.length - 1; i >= 0; i--) {
      const e = this.fadingIn[i]!;
      e.t += dt;
      if (e.t < VEHICLE_FADE_IN) e.view.setFade(e.t / VEHICLE_FADE_IN);
      else {
        this.disposeFade(e.view.endFade());
        this.fadingIn.splice(i, 1);
      }
    }
    for (let i = this.fadingViews.length - 1; i >= 0; i--) {
      const e = this.fadingViews[i]!;
      e.t += dt;
      const f = 1 - e.t / VEHICLE_FADE_OUT;
      if (f > 0) e.view.setFade(f);
      else {
        this.endFade(e.view);
        this.fadingViews.splice(i, 1);
      }
    }
    this.streetcars.sync(sim.vehicles, (id) => this.vehicleViews.get(id) as VehicleView | undefined, dt, night);
    this.softwareMaterials?.apply(this.streetcars.group);
    this.drawVehicleParts();
  }

  /** Whether a view's vehicle is within `range` m of the camera and its bounds in the view (updateFrustum). */
  private inView(view: AnyVehicleView, range: number): boolean {
    const v = view.vehicle;
    if (!v) return false;
    const cam = this.cameraCtl.camera.position;
    if ((v.pos.x - cam.x) ** 2 + (v.pos.z - cam.z) ** 2 > range * range) return false;
    const s = v.spec;
    this.partSphere.center.set(v.pos.x, v.pos.y + s.height / 2, v.pos.z);
    this.partSphere.radius = Math.hypot(s.length, s.width, s.height) / 2 + 0.5;
    return this.frustum.intersectsSphere(this.partSphere);
  }

  private endFade(view: AnyVehicleView): void {
    this.disposeFade(view.endFade());
    this.scene.remove(view.group);
    this.pool.release(view);
  }

  private disposeFade(used: THREE.Material[]): void {
    this.softwareMaterials?.forget(used);
    for (const m of used) m.dispose();
  }

  /** Ends every fade at once (a new session). */
  private endFades(): void {
    for (const e of this.fadingViews) this.endFade(e.view);
    this.fadingViews.length = 0;
    for (const e of this.fadingIn) this.disposeFade(e.view.endFade());
    this.fadingIn.length = 0;
  }

  private updateFrustum(cam = this.cameraCtl.camera): void {
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  }

  /**
   * The merged far version for every car but the player's beyond FAR_LOD_DISTANCE (software: its own distance), and on
   * the hardware tiers for the cars parked in the Moonbeam Drive-In's lot however near: its forty bays fill for the
   * show, and from a bay a parked car's far version looks as its near one does (setDistant: only small dents and its
   * shadow differ).
   */
  private chooseDetail(view: AnyVehicleView, v: Vehicle, sim: ViewState): void {
    const cam = this.cameraCtl.camera.position;
    const d2 = (v.pos.x - cam.x) ** 2 + (v.pos.z - cam.z) ** 2;
    const mine = v.driver === this.me(sim).character;
    if (this.software) {
      view.setDistant(!mine && d2 > SOFTWARE_FAR_DISTANCE * SOFTWARE_FAR_DISTANCE, true);
      return;
    }
    const d = FAR_LOD_DISTANCE + (view.isDistant ? -FAR_LOD_BAND : FAR_LOD_BAND);
    view.setDistant(!mine && (d2 > d * d || (v.owner === 'parked' && rectContains(this.world.layout.country.places.driveIn.lot, v.pos.x, v.pos.z))));
    if (view instanceof VehicleView) {
      const c = CLOSE_LOD_DISTANCE + (view.isClose ? 1 : -1);
      view.setClose(mine || (this.quality === 'high' && d2 < c * c));
    } else if (view instanceof BikeView) {
      // (A bike's middle level holds up a chase camera's length away: below High the player's own is drawn with it too.)
      const c = CLOSE_LOD_DISTANCE + (view.isClose ? 1 : -1);
      view.setClose(this.quality === 'high' && (mine || d2 < c * c));
    }
  }

  /** Refills the part batches with the cars drawn this frame (fading ones included) whose bounds are in the camera's view. */
  private drawVehicleParts(camera = this.cameraCtl.camera): void {
    if (camera !== this.cameraCtl.camera) this.updateFrustum(camera);
    const parts = this.vehicleParts;
    parts.begin(camera.position);
    for (const view of this.vehicleViews.values()) this.drawPartsInView(view);
    for (const e of this.fadingViews) this.drawPartsInView(e.view);
    parts.end();
    if (parts.takeChanged()) this.softwareMaterials?.apply(parts.group);
    const retired = parts.takeRetired();
    if (retired.length) this.softwareMaterials?.forget(retired);
  }

  private drawPartsInView(view: AnyVehicleView): void {
    const v = view.vehicle;
    if (!v || !view.group.visible) return;
    const s = v.spec;
    const sphere = this.partSphere;
    sphere.center.set(v.pos.x, v.pos.y + s.height / 2, v.pos.z);
    sphere.radius = Math.hypot(s.length, s.width, s.height) / 2 + 0.5;
    if (this.frustum.intersectsSphere(sphere)) view.drawParts(this.vehicleParts);
  }

  /**
   * Skips ambient cars beyond the tier's vehicle draw distance (on Low, 150 m: a few pixels tall, and
   * about 15 draw calls each). Mission and police vehicles are always drawn, and so are wrecks and
   * burning or smoking cars, whose fire and smoke would otherwise hang in the air. The title flyover
   * draws every car: it circles 260 m out and 95 m up, where all of them are far yet clearly seen,
   * and the title sim has only a few dozen.
   */
  private cullFar(view: AnyVehicleView, v: Vehicle): void {
    const far = this.cameraCtl.mode === 'title' ? Infinity : QUALITY[this.software ? 'low' : this.quality].vehicleDistance;
    const cam = this.cameraCtl.camera.position;
    const plain = (v.owner === 'traffic' || v.owner === 'parked') && !v.destroyed && !v.burning && v.condition >= SMOKE_CONDITION;
    // (Nor is there anything to see under a sheet, carSheet.ts.)
    const hide = v.cover >= 1 || (plain && (v.pos.x - cam.x) ** 2 + (v.pos.z - cam.z) ** 2 > far * far);
    if (hide === this.farHidden.has(view)) return;
    view.group.visible = !hide;
    if (hide) this.farHidden.add(view);
    else this.farHidden.delete(view);
  }

  private vehicleEffects(sim: ViewState, dt: number): void {
    const fx = this.effects;
    const wake = QUALITY[this.software ? 'low' : this.quality].tyreSpray;
    const spray = this.wet > TYRE_SPRAY_WET && wake;
    this.smokeTimer += dt;
    const tireSmoke = this.smokeTimer > 0.05;
    if (tireSmoke) this.smokeTimer = 0;
    const cam = this.cameraCtl.camera.position;
    const own = this.me(sim).character.vehicle;
    for (const v of sim.vehicles) {
      if (v.removed) continue;
      const d2 = (v.pos.x - cam.x) ** 2 + (v.pos.z - cam.z) ** 2;
      if (d2 > 220 * 220) continue;
      // Not drawn on this tier (see cullFar): no skid marks or tyre smoke under an invisible car.
      const view = this.vehicleViews.get(v.id);
      if (view && this.farHidden.has(view)) continue;
      const fxh = Math.sin(v.heading);
      const fzh = Math.cos(v.heading);
      const hx = v.pos.x + fxh * v.halfL * 0.62;
      const hz = v.pos.z + fzh * v.halfL * 0.62;
      // Nothing smokes or burns in the sea (cars that drown are marked destroyed, with no health left).
      if (!v.inWater && (v.burning || (v.destroyed && v.wreckTime < 25) || v.condition < 0.45)) {
        // A boat's smoke rises from its hull as drawn on the swell.
        const s = onDrawn(v, this.smokeFrom.set(v.destroyed ? v.pos.x : hx, v.pos.y + v.spec.height * 0.55, v.destroyed ? v.pos.z : hz));
        fx.vehicleSmoke(s.x, s.y, s.z, v.condition, v.burning, v.destroyed && v.wreckTime < 25, dt, v.destroyed ? v.wreckTime : -1, v.vel.x, v.vel.z, s.y - v.spec.height * 0.55, v === own);
      }
      if (d2 < 120 * 120) fx.driving(v, dt, this.wet > TYRE_SPRAY_WET);
      if (v.spec.class === 'car' && d2 < 120 * 120) this.wearDown(v, dt);
      if (v.spec.class === 'boat') {
        // Foam and spray on the tiers that draw tyre spray; a boat in its own view rides the drawn swell.
        const sea = WATER_Y + seaHeightAt(this.env.sea, v.pos.x, v.pos.z);
        if (wake && !v.destroyed && d2 < BOAT_WAKE_RANGE * BOAT_WAKE_RANGE && Math.abs(v.pos.y - WATER_Y) < 0.5) fx.boatWake(v, sea, dt);
        // A hull slamming down off a crest throws the sea up round its bow (and shakes the camera riding it).
        if (view instanceof BoatView && view.slam > 0) {
          if (view.slam > SLAM_SPEED && d2 < BOAT_WAKE_RANGE * BOAT_WAKE_RANGE) {
            fx.splash(v.pos.x + fxh * v.halfL * 0.6, sea, v.pos.z + fzh * v.halfL * 0.6, view.slam > 2 * SLAM_SPEED ? 'big' : 'body');
            if (v === this.me(sim).character.vehicle) this.cameraCtl.addShake(Math.min(0.5, 0.06 * view.slam));
          }
          view.slam = 0;
        }
        continue;
      }
      // Wading (its wheels on the sand under the sea; deeper than the sim's flooding depth it is inWater): spray and a wake.
      const depth = WATER_Y - v.pos.y;
      if (depth >= WADE_MIN && !v.airborne && !v.inWater && d2 < 120 * 120) fx.wade(v, WATER_Y + seaHeightAt(this.env.sea, v.pos.x, v.pos.z), depth, dt);
      else if (spray && d2 < TYRE_SPRAY_RANGE * TYRE_SPRAY_RANGE && !v.airborne && !v.inWater && v.speed > TYRE_SPRAY_SPEED && coverAt(this.cover, v.pos.x, v.pos.z) < v.pos.y + 0.3) {
        fx.tyreSpray(v, this.wet, dt);
      }
      if (v.skid > 0.25 && !v.airborne && !v.inWater && v.speed > 2) {
        const sx = Math.cos(v.heading);
        const sz = -Math.sin(v.heading);
        const earth = fx.bareGround(v.pos.x, v.pos.z, v.pos.y);
        const rx = v.pos.x - fxh * v.halfL * 0.62;
        const rz = v.pos.z - fzh * v.halfL * 0.62;
        for (const [side, key] of [[1, 'l'], [-1, 'r']] as const) {
          const wx = rx + sx * side * (v.halfW - 0.18);
          const wz = rz + sz * side * (v.halfW - 0.18);
          fx.skids.add(`${v.id}:${key}`, wx, v.pos.y, wz, this.time, 0.3 + 0.45 * Math.min(1, v.skid), earth);
          if (tireSmoke && v.skid > 0.55 && d2 < 90 * 90) fx.tireSmoke(wx, v.pos.y, wz);
        }
      } else if (v.airborne) {
        fx.skids.break(`${v.id}:l`);
        fx.skids.break(`${v.id}:r`);
      }
    }
  }

  /** Dirt on and rain off a car, and what came off it since the last frame: a panel left on the road, a pane's crumbs. */
  private wearDown(v: Vehicle, dt: number): void {
    const fx = this.effects;
    const w = wearFor(v);
    const rain = coverAt(this.cover, v.pos.x, v.pos.z) < v.pos.y + 0.3 ? this.raining : 0;
    w.water.advance(dt, rain, v.speed);
    if (!v.airborne && (v.speed > 2 || rain > 0 || v.inWater)) w.soil(dt, v.speed, v.speed > 2 && fx.bareGround(v.pos.x, v.pos.z, v.pos.y), this.wet, rain, v.inWater);
    const ground = (x: number, z: number): number => this.world.groundHeight(x, z);
    for (const id of w.takeShed()) {
      const lines = carModel(v.kind)?.panels;
      const lid = id === PANEL.bonnet ? lines?.bonnet : id === PANEL.boot ? lines?.boot : null;
      const size = lid ? ([2 * Math.max(...lid.side.map((p) => p[0])), Math.abs(lid.side[0]![1] - lid.hinge[1])] as const) : null;
      fx.shedPanel(v, size, id === PANEL.bonnet || id === PANEL.front ? 1 : -1, ground);
    }
    for (let n = Math.min(3, w.takeFallen()); n > 0; n--) fx.glassShards(v.pos.x, v.pos.y + v.spec.height * 0.7, v.pos.z);
  }

  /** Lamp glows of every drawn vehicle, and the headlights of the lit ones for the ground (LightSprites keeps the nearest). */
  private syncLightSprites(sim: ViewState, lights: number): void {
    const ls = this.lightSprites;
    const cam = this.cameraCtl.camera;
    this.renderer.getDrawingBufferSize(this.bufferSize);
    ls.begin(cam.position, this.bufferSize.y / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)));
    const playerCar = this.me(sim).character.vehicle;
    const strength = THREE.MathUtils.smoothstep(lights, 0.35, 0.6);
    const glows = this.lampGlows;
    for (const view of this.vehicleViews.values()) {
      const v = view.vehicle;
      if (!v || v.removed || !view.group.visible) continue;
      const n = view.lampWorldPositions(glows);
      for (let i = 0; i < n; i++) ls.addGlow(glows[i]!);
      const lamps = view.headLamps;
      if (view.lightsOn && lamps > 0) ls.offerPool(v.pos.x + Math.sin(v.heading) * v.halfL, v.pos.z + Math.cos(v.heading) * v.halfL, v.heading, strength * (lamps / 2), v === playerCar);
    }
    for (const h of sim.helis) helicopterGlows(h, this.time, strength > 0.5, (g) => ls.addGlow(g));
    const lamp = sim.missions.active?.lamp;
    if (lamp && strength > 0) ls.addGlow({ kind: 'searchlight', x: lamp.x, y: lamp.y, z: lamp.z, fx: 0, fz: 0 });
    // Les Collines County's reflector posts shine back at the player's own lit car.
    this.country.reflectors.glow(ls, playerCar && this.vehicleViews.get(playerCar.id)?.lightsOn ? playerCar : null, strength);
    if (this.wet > 0.01) {
      this.offerLampStreaks();
      // By day the sky-lit road outshines a signal's reflection (streaks scale with the dark too).
      if (lights > 0.05) this.streetLighting.offerSignalStreaks(ls, cam.position, sim.time);
      if (lights > 0.05) this.offerShopStreaks(sim.clock.hours);
      const e = cam.matrixWorld.elements;
      ls.look.set(-e[8]!, -e[10]!).normalize();
      this.city.wet.offerFixtures(ls, cam.position);
    }
    ls.finish((x, z) => sim.world.groundHeight(x, z));
  }

  /** Shop fronts that are lit, for the wet ground's wide faint glows. */
  private offerShopStreaks(hours: number): void {
    const cam = this.cameraCtl.camera.position;
    for (const f of this.city.storefronts.values()) {
      const dx = f.x - cam.x;
      const dz = f.z - cam.z;
      if (dx * dx + dz * dz > SHOP_STREAK_RANGE * SHOP_STREAK_RANGE || !shopOpenAt(f.shop, f.seed, hours)) continue;
      this.lightSprites.offerStreakLight(f.x, 2, f.z, SHOP_STREAK[0], SHOP_STREAK[1], SHOP_STREAK[2], SHOP_STREAK_SIZE);
    }
  }

  /** Street lamps that are lit and standing, for wet-road streaks (LightSprites keeps the nearest). */
  private offerLampStreaks(): void {
    const lamps = this.props.lampLights;
    if (!lamps) return;
    const c = lamps.color;
    if (c.r + c.g + c.b < 0.02) return;
    const cam = this.cameraCtl.camera.position;
    const { positions: p, on } = lamps;
    for (let i = 0; i < p.length; i += 3) {
      if (on[i]! <= 0) continue;
      const dx = p[i]! - cam.x;
      const dz = p[i + 2]! - cam.z;
      if (dx * dx + dz * dz > STREAK_RANGE * STREAK_RANGE) continue;
      this.lightSprites.offerStreakLight(p[i]!, p[i + 1]!, p[i + 2]!, c.r * LAMP_STREAK, c.g * LAMP_STREAK, c.b * LAMP_STREAK);
    }
  }

  /**
   * After dark a story scene has a key light of its own, as a film would: warm, from over the camera's side of the two
   * who talk, on them alone (crowd.ts), so their faces read wherever the scene is played: from the contact's end, so that it
   * falls full on the player's face, the darker of the two. One place for all its shots.
   */
  private syncSceneKey(sim: ViewState, dark: number): void {
    const key = this.crowd.sceneKey;
    const { at, light } = key;
    key.scale.value = 1;
    const scene = sim.missions.scene ?? conversation(sim);
    if (!scene && setCounterKey(this.cameraCtl.camera.position, sim.world, key, this.renderer.toneMappingExposure, this.env.night)) {
      this.keyScene = null;
      return;
    }
    if (!scene && setTideglassKey(this.me(sim).character.pos, at.value, light.value, this.renderer.toneMappingExposure, this.env.night)) {
      this.keyScene = null;
      return;
    }
    if (!scene && this.city.orbit?.visible && sim.world.orbit) {
      // Reuse the dialogue key for the pool of light under the club's centre rig.
      const f = sim.world.orbit;
      at.value.set(worldX(f, MIC.x - 0.64, -7.22), 3.16, worldZ(f, MIC.x - 0.64, -7.22));
      const k = 2.85 / Math.max(this.renderer.toneMappingExposure, 0.1);
      light.value.setRGB(k, k * 0.64, k * 0.41);
      this.keyScene = null;
      return;
    }
    if (!scene || dark <= 0) {
      this.keyScene = null;
      light.value.setRGB(0, 0, 0);
      return;
    }
    if (this.keyScene !== scene) {
      this.keyScene = scene;
      const [c, p, eye] = [scene.contact.pos, this.me(sim).character.pos, this.cameraCtl.camera.position];
      const [x, z] = [(c.x + p.x) / 2, (c.z + p.z) / 2];
      const d = Math.hypot(c.x - p.x, c.z - p.z) || 1;
      const [ax, az] = [(c.z - p.z) / d, (p.x - c.x) / d];
      const side = (eye.x - x) * ax + (eye.z - z) * az < 0 ? -1 : 1;
      const [fx, fz] = [(c.x - p.x) / d, (c.z - p.z) / d];
      at.value.set(x + ax * side * KEY_OUT + fx * KEY_ALONG, Math.max(c.y, p.y) + KEY_HIGH, z + az * side * KEY_OUT + fz * KEY_ALONG);
    }
    // What a face needs on the screen, whatever the exposure; less of it while the evening still lights him.
    const k = (KEY_STRENGTH * THREE.MathUtils.smoothstep(dark, 0, 0.35) * THREE.MathUtils.lerp(0.35, 1, this.env.night) * scene.key) / Math.max(this.renderer.toneMappingExposure, 0.1);
    light.value.setRGB(KEY_COLOR[0] * k, KEY_COLOR[1] * k, KEY_COLOR[2] * k);
  }

  private syncLights(sim: ViewState, night: number): void {
    const v = this.me(sim).character.vehicle;
    if (v && lampsLit(v, night)) {
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      this.headlight.position.set(v.pos.x + fx * v.halfL, v.pos.y + 0.8, v.pos.z + fz * v.halfL);
      this.headlight.target.position.set(v.pos.x + fx * (v.halfL + 25), v.pos.y - 0.5, v.pos.z + fz * (v.halfL + 25));
      this.headlight.target.updateMatrixWorld();
      // Each smashed head lamp takes its half of the beam with it.
      const lamps = this.vehicleViews.get(v.id)?.headLamps ?? 2;
      this.headlight.intensity = HEADLIGHT_INTENSITY * night * (lamps / 2);
    } else {
      this.headlight.intensity = 0;
    }
    // Siren glow from the closest police car with the siren on.
    const cam = this.cameraCtl.camera.position;
    let best: Vehicle | null = null;
    let bd = 70;
    for (const u of sim.vehicles) {
      if (!u.siren || u.removed || u.destroyed) continue;
      const d = Math.hypot(u.pos.x - cam.x, u.pos.z - cam.z);
      if (d < bd) {
        bd = d;
        best = u;
      }
    }
    if (best) {
      const red = Math.floor(this.time * 6) % 2 === 0;
      this.siren.color.setHex(red ? 0xff2020 : 0x2050ff);
      this.siren.position.set(best.pos.x, best.pos.y + best.spec.height + 0.6, best.pos.z);
      this.siren.intensity = SIREN_DAY + SIREN_NIGHT * night;
    } else {
      this.siren.intensity = 0;
    }
  }

  /** The light bars that flash about the camera, in the colour they show now (as vehicleView.ts has them). */
  private lightBars(sim: ViewState): Beacon[] {
    const cam = this.cameraCtl.camera.position;
    const red = Math.floor(this.time * 6) % 2 === 0;
    return sim.vehicles.filter((v) => v.siren && !v.removed && !v.destroyed && Math.hypot(v.pos.x - cam.x, v.pos.z - cam.z) < 70).map((v) => ({ x: v.pos.x, y: v.pos.y + v.spec.height + 0.1, z: v.pos.z, red }));
  }

  /** The photo screen owns this lens for as long as the game is paused under it. */
  beginPhoto(): PhotoSession {
    const sim = this.sim!;
    const lens = new PhotoCamera(this.cameraCtl, sim, this.me(sim).character);
    this.photo = lens;
    const { moving, cliff } = this.country;
    const views = subjects(sim.world, moving.getObjectByName('tideglass-hall'), {
      ram: cliff?.group.visible ? cliff.herd.target : undefined,
      cabins: moving.getObjectsByProperty('name', 'kestrel-cabin'),
      pod: moving.getObjectByName('pilot-orcas'),
      launch: this.harbourHop?.group.getObjectByName('Kingfisher'),
      northernLights: this.env.sea.uAurora.value.x > 0.32,
    });
    const rush = this.finish?.rush ?? 0;
    if (this.finish) this.finish.rush = 0;
    return {
      lens,
      framedPostcard: views.length ? () => inFrame(this.cameraCtl.camera, sim.world, views) : undefined,
      canvas: this.renderer.domElement,
      draw: () => this.render(0, false),
      close: () => {
        this.photo = null;
        lens.restore();
        if (this.finish) this.finish.rush = rush;
      },
    };
  }

  /** Mirrors the sim (if any) and renders one frame. */
  render(dt: number, aiming: boolean): void {
    if (this.contextLost || (this.prepared < 1 && !this.surveyDue)) return;
    this.hookShadowMap();
    const map = this.crowd.avatars.nextSkin() ?? this.country.nextHarbourMap(this.cameraCtl.camera.position.x, this.time);
    if (map) this.renderer.initTexture(map);
    this.time += dt;
    const sim = this.sim;
    const cam = this.cameraCtl.camera;
    const photo = this.photo;
    this.preparedCar = undefined;
    this.country.cliff?.update(photo ? 0 : dt, cam.position, sim);
    if (photo) photo.apply();
    else if (sim) this.cameraCtl.update(dt, sim, aiming);
    const hours = sim ? sim.clock.hours : 17.5;
    // Hide the passenger in a window seat. A driver keeps his hands and body in the cabin.
    const inside = sim && (!photo || (photo.forward && this.cameraCtl.atWheel)) ? this.cameraCtl.inside : null;
    const atWheel = inside && this.cameraCtl.atWheel;
    const driving = atWheel ? this.vehicleViews.get(atWheel.id) as VehicleView : undefined;
    if (this.drivingView !== driving) this.drivingView?.setDriverView(false);
    this.drivingView = driving;
    if (this.driverCabin) this.driverCabin.group.visible = !!driving;
    seated.front = inside && !atWheel ? (inside.cedarLoop ? inside.id : streetcarFront(inside)) : -1;
    const flight = sim?.activities.job?.kind === 'westwind' ? sim.activities.job : null;
    const cabin = flight && this.cameraCtl.flight.cabin && (!photo || photo.forward);
    const ferry = sim?.activities.job?.kind === 'coastalFerry' && sim.activities.job.elapsed >= 0 ? sim.activities.job : null;
    const tram = sim?.activities.job?.kind === 'skyTram';
    const lift = sim?.activities.job?.kind === 'meridian';
    const windowSeat = (lift || (tram && this.cameraCtl.tram.cabin)) && (!photo || photo.forward);
    this.rain.shelter(cabin ? [{ pos: flight.pose, heading: flight.pose.heading, halfL: 2.9 }]
      : windowSeat ? [{ pos: this.me(sim!).pos(), heading: this.me(sim!).character.heading, halfL: 2.12 }]
      : atWheel ? [atWheel] : inside?.cedarLoop ? [inside] : inside ? sim!.vehicles.filter((v) => streetcarFront(v) === streetcarFront(inside)) : []);
    const riding = sim ? monorailRide(sim, this.me(sim)) : null;
    // Riding AzurLink he waits out of sight at the far station: the shadows follow the train the camera rides beside.
    const subject = sim && this.cameraCtl.mode === 'play' ? (riding ? this.cameraCtl.occlusionSubject()! : this.me(sim).pos()) : null;
    // The sun map is centred FAR_AHEAD m ahead of the camera along the view, at the player's height; the near cascade
    // NEAR_AHEAD m ahead. On the tour, cast shadows around each subject.
    const focus = this.shadowFocus;
    const fwd = cam.getWorldDirection(this.tmpV);
    const flat = Math.hypot(fwd.x, fwd.z);
    const fx = flat > 0.1 ? fwd.x / flat : 0;
    const fz = flat > 0.1 ? fwd.z / flat : 0;
    if (subject) {
      focus.set(cam.position.x + fx * FAR_AHEAD, subject.y, cam.position.z + fz * FAR_AHEAD);
      this.nearFocus.set(cam.position.x + fx * NEAR_AHEAD, subject.y, cam.position.z + fz * NEAR_AHEAD);
    } else {
      const shot = this.cameraCtl.mode === 'title' && this.cameraCtl.titleTour?.view;
      if (shot) focus.set(...shot.at);
      else focus.set(cam.position.x * 0.3, 0, cam.position.z * 0.3);
      this.nearFocus.copy(focus);
    }
    const weather = sim?.weather.state;
    this.weatherDim = weather?.dim ?? 0;
    this.flashAge += dt;
    if (!this.lightningFlashes) this.flashAge = Infinity;
    this.env.update(hours, focus, cam, this.time, this.renderer, weather, lightningFlash(this.flashAge), sim ? sim.clock.day : 1);
    if (this.nearCascade.light.visible) this.nearCascade.place(this.nearFocus, this.env.keyDir, this.env.sun.shadow.intensity, NEAR_REACH, cam.position);
    this.effects.setLight(this.env.smokeLight, this.env.sunDir, weather?.wind ?? NO_WIND);
    this.wet = weather?.wet ?? 0;
    const rain = weather?.rain ?? 0;
    const snow = rain > 0 && this.world.layout.plan.name === 'lakefront' ? mountainSnow(cam.position.x, cam.position.y, cam.position.z) : 0;
    this.raining = rain * (1 - snow);
    this.runoff?.update(this.time, cam.position, this.raining);
    this.hazy = weather?.fog ?? 0;
    this.city.wet.update(this.wet, this.raining, this.time);
    this.lightSprites.wet = this.wet;
    this.props.wet = this.wet;
    this.floods.wet = this.wet;
    this.renderer.getDrawingBufferSize(this.bufferSize);
    this.rain.update(dt, cam.position, rain, weather?.wind ?? NO_WIND, this.env.smokeLight,
      (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / Math.max(1, this.bufferSize.y), snow);
    const night = this.env.night;
    // From the telescope Cedar Harbour is over a kilometre away. Lift the far haze
    // in clear daylight. The weather and sunset keep their lower visibility.
    if (this.cameraCtl.lookout.active && !this.software) {
      const clear = (1 - night) * (1 - this.hazy) * (1 - rain);
      // Opal is down in the pass, below the layer where Kestrel gets its
      // height bonus. Give both telescopes a clear view of Coyote Ridge.
      const gain = sim?.interactions.lookout === 'opal' ? 0.76 : 0.23;
      this.env.fog.far *= 1 + gain * clear;
    }
    if (this.cameraCtl.lookout.active) {
      this.cameraCtl.lookout.visibility = this.hazy > 0.5 ? this.env.fog.far : Infinity;
    }
    this.city.wet.uniforms.uWetNight.value = night;
    this.lightSprites.haze.update(night, rain, this.bufferSize.y / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)));
    this.streetLighting.update(cam.position, this.env.lamps, dt);
    this.lampShadows.update(subject ? this.tmpV.set(subject.x, subject.y + 1, subject.z) : cam.position, this.floods.lit);
    this.city.update(night, hours, this.time, rain, this.env.lamps);
    this.city.detail(cam.position.x, cam.position.z, this.cameraCtl.baseFov / cam.fov);
    // Off the city's land (Les Collines County and the links to it), a prop, an activity site's sign or an interaction
    // marker past the fog's far end and the county's margin is fully fogged: it is not drawn, as the county's own cells
    // are not (the software tier culls props nearer, below). On the land only the county's own props are culled so; the
    // objective beams, unfogged, are always drawn. Before the props' own update, which shows the lighthouse's beam only
    // at night.
    const reach = this.env.fogReach + COUNTRY_FOG_MARGIN;
    const cityReach = cam.position.x < this.world.bounds.landMinX ? reach : Infinity;
    if (!this.software) this.props.cull(cam.position.x, cam.position.z, cityReach, reach, this.cameraCtl.baseFov / cam.fov, cam);
    this.sites.cull(cam.position.x, cam.position.z, cityReach, night);
    // Signals run on the sim clock, the one drivers and pedestrians obey.
    this.props.update(this.time, night, sim ? sim.time : this.time, this.env.lamps);
    this.props.setWind(weather?.wind ?? NO_WIND);
    this.turbines.update(dt, this.time, night, weather?.wind ?? NO_WIND, this.env.smokeLight);
    const subjectInView = photo?.subject ?? (sim ? this.cameraCtl.occlusionSubject() : null);
    this.props.setOccluderView(cam.position, subjectInView);
    this.effects.seeThrough(sim && this.cameraCtl.mode === 'play' && !riding && this.me(sim).character.vehicle ? this.me(sim).character.vehicle!.pos : null);
    this.country.farms.sight(cam.position, subjectInView, dt);
    const mirror = driving && this.driverCabin?.mirror;
    let rear = false;
    if (sim) {
      const lights = lampDarkness(hours, this.weatherDim);
      this.syncVehicles(sim, dt, lights);
      if (atWheel && driving && this.driverCabin) {
        driving.setDriverView(true);
        const wet = coverAt(this.cover, atWheel.pos.x, atWheel.pos.z) < atWheel.pos.y + 0.3 ? this.raining : 0;
        this.driverCabin.sync(atWheel, driving, dt, wet, lights, this.time, this.radioStation?.(), this.env.keyDir);
        rear = this.driverCabin.mirror.prepare(driving, cam, this.time, this.hdr && this.quality !== 'low', night);
      }
      this.carSheet.sync(sim.vehicles.find(isOwnCar) ?? null, cam.position);
      this.lightSprites.dark = lights;
      this.syncSceneKey(sim, lights);
      this.syncLightSprites(sim, lights);
      this.effects.syncRockets(sim.projectiles);
      this.throwView.sync(sim, this.me(sim).character, this.cameraCtl.aimRay().dir, this.effects, dt, this.time, cam.position, !photo);
      this.city.elmWindows?.simmer(this.effects, dt, cam.position);
      this.city.fourPhotos?.update(this.me(sim).progress, hours, night, cam.position);
      // The campground's fire burns after dark: flames and smoke, and the shared fire light unless a molotov's fire has it.
      this.country.camp.sync(this.effects, dt, cam.position, this.time, this.throwView.fireLit);
      this.country.lodgeFire?.sync(this.effects, dt, cam.position, this.time, this.throwView.fireLit);
      this.vehicleEffects(sim, dt);
      this.juniper?.sync(sim.interactions.lastSailing, cam.position, this.env.sea, this.effects.wakes);
      this.harbourHop?.sync(sim.time, sim.activities.hopEpoch, ferry?.hop ? ferry : null, this.cameraCtl.ferry, cam.position, lights, this.env.sea,
        this.effects, QUALITY[this.software ? 'low' : this.quality].tyreSpray, dt);
      this.coastalFerry?.sync(sim.time, sim.activities.ferryEpoch, ferry?.hop ? null : ferry, this.cameraCtl.ferry, cam.position, lights, this.env.sea,
        this.effects, QUALITY[this.software ? 'low' : this.quality].tyreSpray, dt);
      this.westwind?.sync(flight, this.cameraCtl.flight, cam.position, lights, this.env.sea, this.effects, QUALITY[this.software ? 'low' : this.quality].tyreSpray, dt);
      this.activityFx.sync(sim, dt, this.effects, this.time);
      this.monorail.update(sim.time, lights);
      // Scoped, in a streetcar's seat, or riding AzurLink (he waits out of sight at the far station), the player is not drawn.
      const hidePlayer = flight || windowSeat || (photo ? photo.hidePlayer : (ferry && this.cameraCtl.ferry.onDeck) || this.cameraCtl.scoped || this.cameraCtl.lookout.active || riding || (inside && !atWheel));
      this.crowd.driverSeat = atWheel;
      this.crowd.rear = rear ? mirror!.rearFrustum : null;
      this.crowd.scopeHiddenId = hidePlayer ? this.me(sim).character.id : -1;
      this.crowd.view(cam, this.bufferSize.y, this.env.night, this.software ? 'low' : this.quality, this.env.keyDir);
      this.crowd.weather = weather;
      this.crowd.boarding.cars = sim.vehicles;
      this.crowd.aboard = this.riders.people;
      this.crowd.ferryDeck = ferry ? this.cameraCtl.ferry.deck : undefined;
      const people = this.riders.update(sim.characters, sim.vehicles, cam.position.x, cam.position.z, dt, this.software ? 'low' : this.quality);
      this.crowd.handles.sync(sim);
      this.crowd.busExit.sync(sim);
      const neighborhood = this.country.grove?.residents(people, sim, cam.position) ?? people;
      this.crowd.sync(this.harbourHop?.passengers(neighborhood, cam.position) ?? neighborhood, cam.position.x, cam.position.z, dt, this.me(sim).character.id, photo ? 1 : this.cameraCtl.playerFade);
      this.country.tracks?.sync(dt, cam.position, this.me(sim).character, this.crowd.avatars, rain * snow, this.cameraCtl.lookout.active);
      if (this.rain.drops) this.rain.shelterWalkers(this.crowd.canopies);
      swimRipples(sim.characters, this.effects, this.env.sea, dt, cam.position, this.crowd, this.onSwimContact);
      this.effects.foam.wade(this.me(sim).character, this.crowd.avatars, this.world, this.env.sea, dt, this.onSwimContact);
      this.effects.runoff(this.me(sim).character, this.crowd.avatars, this.env.sea, dt);
      const title = this.cameraCtl.mode === 'title';
      this.footShadows.update(sim.characters, cam.position, title ? this.crowd.hiddenId : this.crowd.scopeHiddenId, (c, out) => this.crowd.avatars.feetOf(c, out));
      // A cow's marker only takes the E beside her, a shelf's before it: they have no beam.
      const busy = !!sim.missions.active || this.me(sim).wanted.level > 0;
      // (Nor does any mark float in a story scene's shots.)
      const filmed = title || !!photo || !!flight || !!ferry || tram || lift || this.cameraCtl.lookout.active || !!sim.missions.scene || !!sim.missions.opening || !!conversation(sim);
      // A new player's first job has one mark to go to: the safehouse's rings come after it.
      const firstJob = sim.missions.active?.def.id === 'wheels';
      this.markers.syncMarkers(filmed ? [] : sim.interactions.markers.filter((m) => m.kind !== 'cow' && !m.indoors && !(firstJob && (m.kind === 'save' || m.kind === 'garage')) && !(busy && m.kind === 'mission')), this.time, cam, this.me(sim).pos(), aiming, cityReach, this.cameraCtl.markerView() ?? undefined, (x, z) => sim.world.groundHeight(x, z));
      const objectives = filmed ? [] : [...(sim.missions.active?.markers ?? []), ...sim.activities.objectives(), ...mailMarks(sim), ...callerMarks(sim)];
      // One out on the sea (a regatta gate) stands on its surface, not the seabed.
      this.markers.syncObjectives(objectives, (x, z) => Math.max(WATER_Y + seaHeightAt(this.env.sea, x, z), sim.world.groundHeight(x, z)), this.time);
      this.regatta.sync(sim, this.time);
      this.markers.syncPickups(photo || title ? [] : sim.pickups, this.time, cam.position.x, cam.position.z, cam, this.me(sim).pos());
      const floods = !this.software && this.quality !== 'low' ? this.floods : null;
      floods?.begin(cam.position);
      this.markers.syncHelis(sim.helis, night, (x, z) => sim.world.groundHeight(x, z), floods, Math.min(1, this.raining + this.hazy));
      this.markers.syncLamp(sim.missions.active?.lamp ?? null, night, floods, Math.min(1, this.raining + this.hazy));
      floods?.end();
      // Paused (dt 0), nothing new is emitted.
      if (dt > 0) for (const h of sim.helis) {
        if (h.removed) continue;
        if (h.crashing) this.effects.heliCrash(h.pos.x, h.pos.y, h.pos.z, dt);
        // Hit badly, it trails smoke, as a car does.
        else if (h.health < HELI_SMOKES) this.effects.vehicleSmoke(h.pos.x, h.pos.y + 0.6, h.pos.z, 0.12, false, false, dt, -1, h.vel.x, h.vel.z, h.pos.y - 3);
      }
      this.syncLights(sim, lights);
    }
    this.effects.update(dt, this.time, this.cameraCtl.camera.position);
    const rooms = this.city.rooms;
    if (rooms) {
      const afoot = sim ? sim.characters.filter((c) => !c.vehicle && Math.abs(c.pos.x - cam.position.x) < 60 && Math.abs(c.pos.z - cam.position.z) < 60).map((c) => c.pos) : [];
      rooms.update(dt, cam, this.canyon ? this.env.frame : null, this.renderer, afoot, (p) => (sim ? (homeSeen(this.me(sim).progress, p) ?? shopSeen(sim, p) ?? bankSeen(sim, p)) : null), sim ? this.lightBars(sim) : []);
      this.env.roomEye = rooms.inside ? ROOM_EYE : 0;
    }
    this.syncLightPool();
    this.country.cull(cam.position.x, cam.position.z, this.env.fogReach);
    this.country.update(cam.position.x, cam.position.y, cam.position.z, night, this.time, hours, weather?.wind ?? NO_WIND, sim);
    this.country.life.update(dt, cam.position, reach, sim, sim ? this.me(sim).character : null, hours, this.time, weather?.wind ?? NO_WIND, this.effects);
    if (this.software) {
      // Culling ends at the fog horizon, where geometry has already faded into the sky.
      this.city.cull(cam, 230);
      this.props.cull(cam.position.x, cam.position.z, 110, 110, this.cameraCtl.baseFov / cam.fov);
      this.softwareMaterials?.clouds(weather?.cloud ?? 0, this.time, weather?.wind ?? NO_WIND);
      this.softwareMaterials?.grade(gradeAt(hours, weather, this.gradeNow));
      this.softwareMaterials?.lighting(this.env.sun, this.env.hemi, this.env.envFill, cam);
      this.softwareMaterials?.sync();
    }
    this.renderer.info.reset();
    const car = sim ? this.me(sim).character.vehicle : null;
    const view = car ? this.vehicleViews.get(car.id) : null;
    // In the driver's seat the small rear view replaces the exterior paint cube.
    const reflect = !driving && this.hdr && this.quality === 'high' && this.cameraCtl.mode === 'play' && car && view && !car.destroyed;
    if (reflect) {
      this.localReflections ??= new LocalReflections(this.renderer, this.scene);
      if (car.spec.class === 'car') this.localReflections.film.copy(wearFor(car).water);
      else this.localReflections.film.set(0, 0, 0, 0);
      this.localReflections.applyCurrent(view.group);
    } else this.localReflections?.release();
    if (this.finish) {
      this.finish.setGrade(gradeAt(hours, weather, this.gradeNow));
      // The rush of speed in the player's car (not on Low, whose finish pass stays one tap, nor with camera shake off or Reduced motion on).
      const rush = car && !inside && this.quality !== 'low' && this.cameraCtl.mode === 'play' && this.cameraCtl.shakeEnabled && !this.cameraCtl.reducedMotion ? rushAt(car.speed) : 0;
      this.finish.rush = dt > 0 ? damp(this.finish.rush, rush, 4, dt) : this.finish.rush;
    }
    // The first time shows the passes what they draw into; once they have its depth there are more of them.
    if (this.passesDue) this.shaders.rehearse();
    if (this.air) {
      this.air.prepare();
      const ao = this.contactShadows;
      ao?.prepare(this.air.sceneDepth);
      this.air.occlusion = ao?.enabled ? { texture: ao.texture, strength: ao.blendIntensity } : null;
      this.air.setAir(this.env.air, this.renderer.toneMappingExposure, rain, this.hazy);
    }
    if (this.waterMirror) {
      this.waterMirror.wet = this.wet;
      this.waterMirror.depth = this.air?.sceneDepth ?? null;
    }
    // The halo keeps its strength on the screen, however far the eye has opened.
    if (this.bloom) {
      this.bloom.strength = BLOOM_STRENGTH / Math.max(1, this.renderer.toneMappingExposure);
      if (this.canyon) this.bloom.threshold = DAY_BLOOM_THRESHOLD + (BLOOM_THRESHOLD - DAY_BLOOM_THRESHOLD) * this.env.frame.lamps.x;
    }
    // The batches draw the vehicles' part meshes: no pass need walk them or update their matrices.
    for (const view of this.vehicleViews.values()) view.hideParts(true);
    for (const e of this.fadingViews) e.view.hideParts(true);
    try {
      if (this.surveyDue) {
        if (this.passesDue) this.shaders.rehearse();
        this.passesDue = false;
        // (In play he looks about: what is behind him is built with the rest, and not as he turns round.)
        this.survey.start(this.cameraCtl.mode === 'play');
        this.sight = 'asked';
        return;
      }
      this.renderer.render(this.scene, cam);
      // The main frustum's batches omit most of the cars behind the driver.
      // Refill them after the last use of the forward view this frame.
      if (rear && mirror) mirror.capture(this.renderer, this.scene,
        [this.driverCabin!.group, this.effects.group, this.markers.group, this.props.group, this.lightSprites.glows],
        camera => this.drawVehicleParts(camera));
    } finally {
      for (const view of this.vehicleViews.values()) view.hideParts(false);
      for (const e of this.fadingViews) e.view.hideParts(false);
    }
    if (reflect && this.localReflections) {
      // Draw the main scene first: quality changes and context recovery rebuild shadow maps here.
      // Capturing with shadow updates disabled before that draw would sample an uninitialised map.
      this.reflectionPosition.set(car.pos.x, car.pos.y + car.spec.height * 0.7, car.pos.z);
      // The frame's draw has just updated every world matrix; a cube face need not walk the scene for them again.
      const matrices = this.scene.matrixWorldAutoUpdate;
      this.scene.matrixWorldAutoUpdate = false;
      try {
        // Street furniture is left out with the moving things: in a 128-pixel cube it is a few texels, but it was
        // about half the draws of every face, and a face is drawn on most frames while driving. So are the lamp glows:
        // sized for the player's camera, the car's own brake and warning glows filled a face and washed it red.
        this.localReflections.update(view.group, this.reflectionPosition, hours, this.time,
          [this.crowd.group, this.effects.group, this.markers.group, this.props.group, this.vehicleParts.group, this.lightSprites.glows, ...Array.from(this.vehicleViews.values(), (v) => v.group)], this.weatherDim);
      } finally {
        this.scene.matrixWorldAutoUpdate = matrices;
      }
    }
    // Far chase precedes the seat on V. Form the trim there, so the seat cut
    // doesn't have to build the cabin and upload its textures on the same frame.
    if (car && this.cameraCtl.zoomLevel === 1 && this.cameraCtl.mode === 'play' && !photo && hasDriverView(car.kind)) this.cabinFor(car.kind);
    // What is not built yet, a little at a time.
    if (this.warming) {
      // Built one after the other, each holds the picture up for a tenth of a second: in play only what comes into view is
      // worth it. The rest waits for the title, a menu, or for him to stand still, and then comes at intervals.
      this.survey.done();
      const { parallel } = this.shaders;
      const plays = !parallel && dt > 0 && this.cameraCtl.mode === 'play';
      const still = !this.cameraCtl.filming && this.lastEye.equals(cam.position) && this.lastLook.equals(cam.quaternion);
      this.lastEye.copy(cam.position);
      this.lastLook.copy(cam.quaternion);
      this.stillFor = still ? this.stillFor + dt : 0;
      const more = !plays || this.stillFor > SHADER_REST_S;
      if (more) this.stillFor = 0;
      this.shaders.run(SHADER_FRAME_MS, SHADERS_IN_PLAY[parallel ? 'parallel' : 'serial'], !more);
    }
  }

  private clearLocalReflections(): void {
    this.localReflections?.dispose();
    this.localReflections = null;
  }

  stats(): { calls: number; triangles: number; programs: number; shadersLeft: number; particles: number; effects: Record<string, number | string>; vehicles: number; localReflections: boolean; glows: number; pools: number; streaks: number; rainDrops: number; wet: number; waterGrid: boolean; wakeBoats: number; wakeSprites: number; footShadows: number; lampHaze: number; shadowMaps: { sun: number; near: number } } {
    const info = this.renderer.info;
    const shadows = this.renderer.shadowMap.enabled && this.env.sun.castShadow;
    const shadowMaps = { sun: shadows ? this.env.sun.shadow.mapSize.x : 0, near: shadows && this.nearCascade.light.castShadow ? NEAR_SIZE : 0 };
    return { calls: info.render.calls, triangles: info.render.triangles, programs: info.programs?.length ?? 0, shadersLeft: this.shaders.left, particles: this.effects.particleCount, effects: this.effects.stats(), wakeBoats: this.effects.wakeBoats, wakeSprites: this.effects.wakeSprites, vehicles: this.vehicleViews.size, localReflections: this.localReflections?.ready ?? false, ...this.lightSprites.counts, rainDrops: this.rain.drops, wet: this.wet, waterGrid: this.env.waterGrid, footShadows: this.footShadows.count, lampHaze: this.lightSprites.haze.points?.visible ? this.lightSprites.haze.gain : 0, shadowMaps };
  }

  /** True between 'webglcontextlost' and 'webglcontextrestored'; nothing can be drawn meanwhile. */
  get isContextLost(): boolean {
    return this.contextLost;
  }

  private readonly onContextLost = (): void => {
    this.contextLost = true;
    const gl = typeof this.renderer.getContext === 'function' ? this.renderer.getContext() : null;
    if (gl) {
      if (this.newGlGeneration) this.newGlGeneration();
      else this.newGlGeneration = guardStaleDeletes(gl);
    }
  };

  /**
   * three has already rebuilt its GL state (its handler runs first): it re-uploads buffers and
   * textures and rebuilds render targets on first use. What only ever lived on the GPU is gone,
   * though: the environment map is re-baked on the next frame (shadow and bloom targets are redrawn
   * every frame anyway), and every shader is compiled again before play resumes.
   */
  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    this.shaders.contextRestored();
    this.hookShadowMap();
    this.clearLocalReflections();
    this.env.contextRestored();
    this.crowd.avatars.reupload();
    this.country.resetHarbourMaps();
    this.warmup();
  };

  dispose(): void {
    this.survey.dispose();
    this.releaseCabin();
    this.driverProbe?.dispose();
    this.clearLocalReflections();
    for (const u of this.unsub) u();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.bloom?.dispose();
    this.air?.dispose();
    this.contactShadows?.dispose();
    this.finish?.dispose();
    this.waterMirror?.dispose();
    this.lightSprites.dispose();
    this.footShadows.dispose();
    this.wallField?.dispose();
    this.throwView.dispose();
    this.turbines.dispose();
    this.offshore.dispose();
    this.coastalFerry?.dispose();
    this.harbourHop?.dispose();
    this.westwind?.dispose();
    this.juniper?.dispose();
    this.country.dispose();
    this.regatta.dispose();
    this.runoff?.dispose();
    this.rain.dispose();
    this.city.wet.dispose();
    this.env.dispose();
    this.softwareMaterials?.dispose();
    this.vehicleParts.dispose();
    this.renderer.dispose();
  }
}

// Top-level game: owns the world, the current simulation, the renderer, input,
// HUD, menus and audio, and runs the frame loop.

import { CLUB_RECEIVER } from './world/country/pender';
import { TitleTour } from './render/titleTour';
import { beginOpening, openingRings } from './sim/missions/opening';
import { AudioEngine } from './audio/audio';
import { registerDebug } from './debug';
import type { TypedCheat } from './input/cheats';
import { Input, type FrameInput } from './input/input';
import { Rumble } from './input/rumble';
import type { NetClient, NetFailure, NetState } from './net/client';
import type { Mirror } from './net/mirror';
import type { NetSession } from './net/session';
import type { NetJoinOptions } from './net/url';
import { pickTier, probeGpu, QUALITY, type QualitySetting, type QualityTier } from './render/quality';
import { GameRenderer, prepareLand, type EarlyLand } from './render/renderer';
import { anySave, currentSlot, deleteGame, deleteSlot, firstEmptySlot, loadGame, loadSettings, MAX_HINTS_SEEN, saveSettings, setCurrentSlot, slotInfos, storeGame, storeSlot, SUBTITLE_SIZES, type Settings } from './settings';
import type { Vehicle } from './sim/entities';
import { neutralInput, type PlayerInput } from './sim/input';
import { applySave, serialize, type SaveData } from './sim/progress';
import { applyExt, serializeExt } from './sim/saveExt';
import { Sim } from './sim/sim';
import { lineSeconds } from './sim/speech';
import { cabState, callCab, setCabDestination } from './sim/activities/cab';
import { applySimCheat, cheatRefusal } from './sim/cheats';
import { BUSY_LINE, contactById, offerLine } from './sim/missions/contacts';
import type { WeaponId } from './sim/specs';
import { playerOf, type ViewState } from './sim/viewState';
import type { WeatherMode } from './sim/weather';
import { HintSystem } from './ui/hints';
import { Hud } from './ui/hud';
import { FrameMonitor } from './ui/widgets/frameMonitor';
import { MailScope } from './ui/mailScope';
import { leaveShot } from './sim/letters/conversation';
import { mailOffer, matchMail, trackMail } from './sim/letters/journey';
import { serviceStation } from './sim/energy';
import { LookoutOverlay } from './ui/widgets/lookout';
import { ScopeOverlay } from './ui/widgets/scope';
import { MapImage } from './ui/mapRender';
import { Menus, type MenuHost } from './ui/menus';
import { ExportListWidget } from './ui/widgets/exportList';
import { PhoneCalls, phoneContacts, PhoneLog, PhoneWidget, type PhoneHost } from './ui/widgets/phone';
import { NetStatus } from './ui/widgets/netStatus';
import { MpOverlay, RACE_COMMAND } from './ui/widgets/mpOverlay';
import { rememberedFields } from './ui/screens/multiplayer';
import type { MultiplayerMenuHost } from './ui/screens/shared';
import type { RaceCommand } from './net/lobby';
import { playerColor } from './sim/appearance';
import { allStreetRunCourses } from './sim/streetRuns';
import { MP_NO_CHEATS } from './sim/cheats';
import { StaticWorld } from './world/staticWorld';
import { loadingMarkup, setLoadingProgress } from './loadingScreen';

export { CHEAT_CODES as CHEATS } from './input/cheats';

/** Seconds into a fresh game before Mama Lou calls with the first mission. */
export const INTRO_DELAY = 2.5;
/** ...or this long after the opening was skipped. */
const AFTER_OPENING = 0.8;
/**
 * Seconds the world stays muted after QUIT TO TITLE: the in-game voices (siren, engine, horn, radio) still hold the
 * frozen game's levels, and only fade (time constants up to 0.2 s) once the title's audio updates take them down, or
 * those of a game started meanwhile. Four time constants of the slowest leave under 2% of them.
 */
const TITLE_UNMUTE_DELAY = 0.8;
/** An FPS-capped frame may come this much (ms) before it is due: a 60 Hz display's frames jitter around 16.7 ms. */
const FRAME_SLACK_MS = 1;
/**
 * Getting out at BAIL_SPEED (m/s) or faster is a bail that costs BAIL_DAMAGE health, armour or not
 * (PlayerController.driving and exitVehicle). The exit is decided before the frame's physics step, at the speed the
 * last frame ended with, which is the speed Game reads for Input.exitAtStake: no margin is needed, and none is wanted,
 * as an F held back at 10 m/s would no longer brake the car to a safe stop.
 */
const BAIL_SPEED = 11;
const BAIL_DAMAGE = 6;
/**
 * The first words of a game that starts without Lou's call; the next-step line says where she is. With the call she
 * says it herself. Keys are named by their QWERTY binding: the HUD draws them for the player's layout or pad.
 */
const WELCOME = 'Welcome to Saint-Azur. Steal a ride with <kbd>F</kbd>.';

/** Whether the page URL turns the opening call off (?intro=0, used by tests and playtests). */
function introOffByUrl(): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('intro') === '0';
}

/** Single player plays slot 0. */
const LOCAL_PLAYER_ID = 0;

/** An event about the local player; one without a playerId is about slot 0. */
function isLocal(e: { playerId?: number }): boolean {
  return (e.playerId ?? 0) === LOCAL_PLAYER_ID;
}

/**
 * A new game starts at five in the afternoon: the first minutes play through the golden hour (an hour is a minute of
 * play), the first job ends about sunset and the lights come on over the drive home. It started at 15:30, in two and
 * a half minutes of the day's flattest light.
 */
export const NEW_GAME_HOUR = 17;

/** Parts that can be built before the last model arrives. */
export interface EarlyWorld extends EarlyLand {
  world: StaticWorld;
  mapImage?: MapImage;
}

export function* prepareWorld(early: EarlyWorld): Generator<void> {
  early.mapImage = new MapImage(early.world);
  yield;
  yield* prepareLand(early.world, early);
}

/** See Game.makeParts. */
export interface GameParts {
  settings: Settings;
  world: StaticWorld;
  mapImage: MapImage;
  autoTier: QualityTier;
  renderer: GameRenderer;
}

/** The parts made in one go, for those who show no loading bar. */
function allParts(canvas: HTMLCanvasElement): GameParts {
  const making = Game.makeParts(canvas);
  for (;;) {
    const step = making.next();
    if (step.done) return step.value;
  }
}

export class Game {
  readonly world: StaticWorld;
  readonly renderer: GameRenderer;
  readonly input: Input;
  readonly hud: Hud;
  readonly scope: ScopeOverlay;
  readonly lookout: LookoutOverlay;
  readonly mailScope: MailScope;
  readonly menus: Menus;
  readonly audio = new AudioEngine();
  private readonly rumble = new Rumble();
  readonly mapImage: MapImage;
  private readonly exportList: ExportListWidget;
  sim: Sim;
  mode: 'title' | 'game' = 'title';
  settings: Settings;
  fps = 60;
  frames = 0;
  private last = 0;
  private running = false;
  private driver?: () => FrameInput;
  private fpsTime = 0;
  private fpsFrames = 0;
  private frameMonitor: FrameMonitor | null = null;
  private crashed = false;
  private unsub: Array<() => void> = [];
  private wasDown = false;
  /** The screen (map or pause menu) gameplay last opened by its key, and that key press: a cheat code's first letters can do that. */
  private keyScreen: { screen: Menus['top']; press: number } | null = null;
  /**
   * The screen (a map, or the pause menu) that its key (P, M) last closed, whether it was a map, the screen it went back
   * to (the pause menu under it, or none: play) and that key press: a cheat code's letter can do that too.
   */
  private keyClosed: { map: boolean; under: Menus['top']; press: number } | null = null;
  /** The player's last exit from a vehicle and the key press that asked for it, for FIXMYRIDE, whose F gets him out. */
  private lastExit: { vehicle: Vehicle; press: number; bailed: boolean } | null = null;
  /** The last sim events of the session and page errors, oldest first, for the crash report. */
  private readonly recent: Array<{ t: number; type: string; text: string }> = [];
  /** The tier 'auto' stands for: picked once at boot from the GPU, never changed at run time. */
  readonly autoTier: QualityTier;
  /** The lost-context flow is on (the renderer keeps its own GL-side flag): nothing steps, the overlay is up. */
  private gfxLost = false;
  /** The lost-context overlay says the graphics could not be restored (RELOAD shown). */
  private gfxFailed = false;
  private gfxOverlay: HTMLElement | null = null;
  /** Seconds until the world is un-muted after QUIT TO TITLE (see TITLE_UNMUTE_DELAY); not positive when none is due. */
  private titleUnmute = 0;
  private gfxTimer: ReturnType<typeof setTimeout> | null = null;
  /** A weather mode the tests impose over the setting (see debug.ts forceWeather), or null. */
  private forcedWeather: WeatherMode | null = null;
  /** Total real time spent in frames (for tests). */
  readonly perf = { frameMs: 0, simMs: 0, renderMs: 0, frameIntervalMs: 0 };
  /** The player this screen shows: slot 0 in single player, the server's player id in multiplayer. */
  private localPlayerId = LOCAL_PLAYER_ID;
  /** The multiplayer session while one is on (connecting, playing or lost), else null. */
  /** The loading screen over a game that waits for shaders (see prepareGraphics). */
  private preparing: HTMLElement | null = null;
  private net: NetSession | null = null;
  /** The mirror the renderer, HUD and audio show in multiplayer (kept through a lost connection until a reconnect). */
  private netView: Mirror | null = null;
  private readonly netStatus: NetStatus;
  /** Multiplayer name tags, kill feed and race panels. */
  private readonly mpOverlay: MpOverlay;
  /** The session was joined from the MULTIPLAYER screen: a failure goes back to it, fields kept. */
  private netFromMenu = false;
  /** ?intro=0 in the URL, read once. */
  private readonly introOff = introOffByUrl();
  /** Seconds until Lou's opening call on a fresh game; not positive when no call is pending. */
  private introTimer = -1;
  /** Completed achievements waiting for the end of the simulation frame (and any pending respawn bill). */
  private pendingAutosave = false;
  /** The window lost focus: pause at the end of the next frame. */
  private blurPause = false;
  /** When the next frame is due under an FPS cap (performance.now() ms). */
  private nextFrameAt = 0;
  /** The radio's song count the HUD last showed. */
  private songSerial = 0;
  private dialSerial = 0;
  /** The phone's text log, its incoming calls and the HUD card that shows one ringing. */
  readonly phoneLog = new PhoneLog();
  readonly calls = new PhoneCalls();
  private phoneCard!: PhoneWidget;
  /** First-time tutorial hints, remembered in the settings. */
  readonly hints = new HintSystem({
    enabled: () => this.settings.hints,
    seen: () => this.settings.hintsSeen,
    markSeen: (id) => this.markHintSeen(id),
    show: (html, duration, opts) => this.hud.help(html, duration, 'hint', opts),
    pending: (id) => this.hud.hintPending(id),
  });

  /**
   * What takes long to make: the city and its pictures. Yields how much of it is done, 0 to 1, whenever the page may
   * draw; made in one go it kept Firefox from answering for up to a minute.
   */
  static *makeParts(canvas: HTMLCanvasElement, early?: EarlyWorld): Generator<number, GameParts> {
    const settings = loadSettings();
    yield 0;
    const world = early?.world ?? new StaticWorld();
    yield 0.05;
    const mapImage = early?.mapImage ?? new MapImage(world);
    const gpu = probeGpu();
    const autoTier = pickTier({ renderer: gpu.renderer, ...displayInfo() });
    const quality = settings.quality === 'auto' ? autoTier : settings.quality;
    const renderer = new GameRenderer(canvas, world, { quality, fov: settings.fov, gpu, inSteps: true, early });
    // The map and graphics setup have completed by the renderer's first yield.
    for (const done of renderer.building) yield 0.1 + 0.9 * done;
    return { settings, world, mapImage, autoTier, renderer };
  }

  constructor(private readonly canvas: HTMLCanvasElement, private readonly ui: HTMLElement, parts = allParts(canvas)) {
    this.settings = parts.settings;
    this.world = parts.world;
    this.mapImage = parts.mapImage;
    this.autoTier = parts.autoTier;
    this.renderer = parts.renderer;
    this.renderer.radioStation = () => this.audio.radio.stationName;
    this.renderer.clubTuning = () => this.audio.radio.clubTuning;
    this.renderer.crowd.boarding.onBusDoor = (v, cue) => this.audio.busEntrance(v, cue);
    this.renderer.crowd.busExit.onStep = (v, cue) => this.audio.busEntrance(v, cue);
    this.renderer.onTreeLanding = (x, y, z, scale) => this.audio.treeLanding(x, y, z, scale);
    this.renderer.onSwimContact = (id, kind, x, y, z, strength) => this.audio.swimContact(id, kind, x, y, z, strength);
    this.renderer.crowd.voice = (c, out) => this.audio.mouthOf(c, this.renderer.crowd.localVehicle, out);
    this.input = new Input(canvas);
    this.input.attach();
    this.input.wantsPointerLock = () => this.mode === 'game' && !this.menus.open && !this.crashed;
    // The mouse's back button must not leave a game, least of all from a menu (the pointer is free there).
    this.input.guardNavigation = () => this.mode === 'game' && !this.crashed;
    this.hud = new Hud(ui, this.mapImage, this.input.labels);
    this.hud.setVisible(false);
    this.phoneCard = new PhoneWidget(this.hud.messageColumn);
    this.scope = new ScopeOverlay(ui);
    this.lookout = new LookoutOverlay(ui, this.input.labels);
    this.mailScope = new MailScope(this.lookout.el, this.input.labels, matchMail);
    this.menus = new Menus(ui, this.menuHost(), this.mapImage, this.input.labels);
    this.exportList = new ExportListWidget(ui);
    registerDebug('phone', {
      log: () => this.phoneLog.entries,
      ringing: () => this.calls.ringing?.contact.id ?? null,
      contacts: () => phoneContacts(this.sim, this.sim.players[this.localPlayerId]!).map((c) => c.id),
      cab: () => {
        const j = cabState(this.sim);
        return j && { stage: j.stage, x: j.cab.pos.x, z: j.cab.pos.z, stopX: j.stopX, stopZ: j.stopZ, dest: j.dest, elapsed: j.elapsed, odometer: j.odometer, id: j.cab.id };
      },
      routeContact: () => this.hud.routeContact,
    });
    this.netStatus = new NetStatus(ui);
    this.mpOverlay = new MpOverlay(ui);
    this.applySettings(this.settings, false);
    this.sim = this.makeTitleSim();
    this.renderer.onPartKnock = (x, y, z, speed, sheet) => this.audio.partKnock(x, y, z, speed, sheet);
    this.renderer.attach(this.sim, this.localPlayerId);
    this.renderer.cameraCtl.mode = 'title';
    this.menus.showTitle();

    window.addEventListener('resize', () => this.renderer.resize());
    // Any press on the page unlocks audio: the title's menus are in #ui, not on the canvas. pointerdown is a user
    // activation (pointerup for touch) and comes before the click, so a button's own chime finds the context running.
    for (const type of ['pointerdown', 'pointerup']) document.addEventListener(type, () => this.audio.unlock(), { capture: true });
    window.addEventListener('keydown', () => this.audio.unlock(), { once: false });
    document.addEventListener('pointerlockchange', () => {
      if (!this.input.pointerLocked && this.mode === 'game' && !this.menus.open && !this.sim.playerDown && this.running) this.pause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'game' && !this.menus.open) this.pause();
    });
    // Switching to another window pauses too, with the mouse free as much as captured, and on the WASTED / BUSTED
    // screen (its countdown waits under the pause menu). Coming back does not resume: RESUME does.
    // The pause waits for the end of the next frame: a key the blur lets go of (Input's held F) still acts first.
    window.addEventListener('blur', () => {
      if (this.mode === 'game' && this.running) this.blurPause = true;
    });
    // Leaving the page leaves the room at once (a navigation may close the socket only seconds later).
    window.addEventListener('pagehide', () => this.net?.close());
    canvas.addEventListener('webglcontextlost', (e) => this.onContextLost(e));
    canvas.addEventListener('webglcontextrestored', () => this.onContextRestored());
  }

  private makeTitleSim(): Sim {
    const sim = new Sim({ world: this.world, ambient: true, police: false, startHour: 18.6, streetCrime: true });
    const p = sim.player;
    const node = sim.roads.node(5, 5);
    p.pos.x = node.x + node.halfX + 2.2;
    p.pos.z = node.z + node.halfZ + 2.2;
    const { shape } = this.world.layout;
    if (shape) {
      // The same corner where the streets bend: in from the kerb.
      const c = shape.cornerSpot(node.id, 2);
      p.pos.x = c.x + c.nx * 2.2;
      p.pos.z = c.z + c.nz * 2.2;
    }
    p.pos.y = this.world.groundHeight(p.pos.x, p.pos.z);
    sim.cheats.godMode = true;
    sim.clock.rate = 0;
    this.applyDensity(sim);
    this.renderer.crowd.hiddenId = p.id;
    const cam = this.renderer.cameraCtl;
    if (this.world.layout.plan.name === 'lakefront') {
      cam.titleTour = new TitleTour();
      cam.titleTour.prepare(sim);
      cam.toTitle();
    }
    return sim;
  }

  /**
   * Menu actions that switch state run from DOM handlers, outside the frame loop's catch: one that throws
   * shows the error screen instead of leaving the game half switched.
   */
  private guard<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
    return (...args) => {
      try {
        fn(...args);
      } catch (err) {
        this.crash(err);
      }
    };
  }

  private menuHost(): MenuHost {
    return {
      hasSave: () => anySave(),
      titleTour: () => this.renderer.cameraCtl.titleTour,
      newGame: this.guard(() => this.newGame()),
      startStreetRun: this.guard((id?: string) => this.startStreetRun(id)),
      streetRunCourses: () => {
        const records = loadGame()?.streetRuns;
        return this.sim.activities.streetRunCourses().map((course) => ({
          id: course.id, title: course.name, description: course.description,
          best: records?.[course.id]?.bestTime,
          medals: { gold: course.gold, silver: course.silver, bronze: course.bronze },
          distance: course.distance, reward: course.reward, bonus: course.bonus,
          outline: course.nodes.map(id => this.world.roads.nodes[id]!), gates: course.checkpoints.length,
        }));
      },
      continueGame: this.guard((slot?: number) => this.continueGame(slot)),
      slots: () => slotInfos(),
      saveToSlot: this.guard((slot: number) => this.save(false, slot)),
      deleteSlot: (slot: number) => {
        deleteSlot(slot);
        // The game saving there carries on, into the now empty slot.
      },
      newGameNote: () => {
        const free = firstEmptySlot();
        return free > 0
          ? `Start a new game? It will autosave into empty slot ${free}; your other saves stay as they are.`
          : 'Start a new game? All three slots hold a save: this game will not autosave until you save it at the safehouse and choose a slot.';
      },
      resume: this.guard(() => this.resume()),
      carRadio: () => this.audio.radio.inVehicle || this.audio.radio.inClub ? this.audio.radio : undefined,
      photo: () => {
        const session = this.renderer.beginPhoto();
        const visible = this.hud.visible;
        this.hud.setVisible(false);
        return { ...session, close: () => {
          session.close();
          this.hud.setVisible(visible);
        } };
      },
      quitToTitle: this.guard(() => this.quitToTitle()),
      abandonMission: this.guard(() => {
        this.sim.missions.abandon();
        this.resume();
      }),
      retryMission: this.guard(() => {
        if (this.sim.missions.retryNow(true)) this.resume();
      }),
      settings: () => this.settings,
      applySettings: this.guard((s: Settings) => this.applySettings(s, true)),
      deleteSave: () => deleteGame(),
      sim: () => (this.mode === 'game' ? this.view : null),
      localPlayerId: () => this.localPlayerId,
      setWaypoint: this.guard((p: { x: number; z: number } | null) => {
        this.hud.waypoint = p;
      }),
      waypoint: () => this.hud.waypoint,
      click: () => this.audio.chime('ui'),
      quality: () => ({ auto: this.autoTier, msaa: this.renderer.msaa, software: this.renderer.software, post: this.renderer.postProcessing }),
      captureKey: (cb: (code: string) => void) => this.input.captureKey(this.guard(cb)),
      cancelCapture: () => this.input.cancelCapture(),
      joinMultiplayer: this.guard((o: NetJoinOptions) => void this.joinMultiplayer(o, true)),
      multiplayerFields: () => rememberedFields(),
      multiplayer: () => (this.netView && this.mode === 'game' ? this.multiplayerMenuHost() : null),
    };
  }

  applySettings(s: Settings, persist: boolean): void {
    const tier = this.tierOf(s.quality);
    const qualityChanged = tier !== this.renderer.currentQuality;
    this.settings = { ...s };
    if (qualityChanged) this.renderer.setQuality(tier);
    // Not yet during construction, which applies the settings before the first sim exists.
    if (this.sim) this.applyDensity(this.sim);
    this.renderer.setFov(s.fov);
    this.renderer.lightningFlashes = s.lightningFlashes;
    // The tour sets the weather for each shot. Only a running game follows this setting.
    if (this.sim && this.mode === 'game') this.sim.weather.mode = this.weatherMode;
    this.renderer.cameraCtl.sensitivity = s.sensitivity;
    this.renderer.cameraCtl.invertY = s.invertY;
    this.renderer.cameraCtl.shakeEnabled = s.cameraShake;
    this.renderer.cameraCtl.reducedMotion = s.reducedMotion;
    this.rumble.enabled = s.rumble && !s.reducedMotion;
    this.renderer.resolutionScale = s.resolutionScale;
    this.input.keymap.set(s.bindings);
    this.hud.mapMist = s.mapLayers.mist !== false;
    if (s.frameMonitor) this.frameMonitor ??= new FrameMonitor(this.hud.root);
    else if (this.frameMonitor) {
      this.frameMonitor.el.remove();
      this.frameMonitor = null;
    }
    for (const size of SUBTITLE_SIZES) this.hud.root.classList.toggle(`sub-${size}`, s.subtitleSize === size);
    this.audio.setVolumes(s.master, s.music, s.sfx);
    if (!s.hints) this.hud.clearHints();
    if (persist) saveSettings(this.settings);
  }

  /** The weather mode of gameplay sims: the setting, unless a test has forced one. */
  get weatherMode(): WeatherMode {
    return this.forcedWeather ?? this.settings.weather;
  }

  /** Test hook: imposes a weather mode over the setting (null: the setting again), now and for later games. */
  forceWeather(mode: WeatherMode | null): void {
    this.forcedWeather = mode;
    if (this.mode === 'game') this.sim.weather.mode = this.weatherMode;
  }

  /** The concrete tier a quality setting stands for. */
  tierOf(q: QualitySetting): QualityTier {
    return q === 'auto' ? this.autoTier : q;
  }

  /** Ambient traffic and pedestrian numbers follow the graphics tier (fewer to simulate and draw on Low). */
  private applyDensity(sim: Sim): void {
    const t = QUALITY[this.tierOf(this.settings.quality)];
    sim.traffic.density = t.trafficDensity;
    sim.peds.density = t.pedDensity;
  }

  /** Remembers a read hint for good (saved with the settings). */
  private markHintSeen(id: string): void {
    const seen = this.settings.hintsSeen;
    if (seen.includes(id)) return;
    // A full list (only a bad settings file gets there) drops its oldest id rather than this one,
    // which would otherwise come round again every frame.
    this.settings = { ...this.settings, hintsSeen: [...seen, id].slice(-MAX_HINTS_SEEN) };
    saveSettings(this.settings);
  }

  // ---------------------------------------------------------------------------
  // Game lifecycle

  private startSim(save: SaveData | null, intro = false): void {
    for (const u of this.unsub) u();
    this.unsub = [];
    this.pendingAutosave = false;
    this.world.resetBroken();
    this.renderer.props.restoreAll();
    const sim = new Sim({ world: this.world, ambient: true, police: true, startHour: save ? save.hours : NEW_GAME_HOUR, weather: this.weatherMode, serviceVehicles: true, streetCrime: true });
    this.applyDensity(sim);
    sim.resetSystems();
    if (save) {
      applySave(sim.progress, save);
      sim.clock.day = save.day;
      for (const w of save.weapons) sim.player.inventory.give(w.id, w.ammo);
      sim.player.armor = save.armor;
      sim.pickupSys.syncCollected();
      applyExt(sim, save.ext);
    }
    // The city is already going about its day when he steps into it.
    sim.populate();
    this.sim = sim;
    this.renderer.crowd.hiddenId = -1;
    this.renderer.attach(sim, this.localPlayerId);
    this.hud.bind(sim, this.localPlayerId);
    this.audio.attach(sim, this.localPlayerId);
    this.rumble.attach(sim, this.localPlayerId);
    const ev = sim.events;
    this.unsub.push(
      ev.on('shopOpen', (e) => {
        if (!isLocal(e)) return;
        this.suspendPlay();
        this.menus.showShop(this.guard(() => this.resume()));
      }),
      ev.on('screenOpen', (e) => {
        if (!isLocal(e)) return;
        this.suspendPlay();
        if (!this.menus.showScreen(e.screen, this.guard(() => this.resume()))) this.resume();
      }),
      ...this.bindSaves(sim),
      ev.on('respawn', (e) => isLocal(e) && this.renderer.cameraCtl.reset(sim)),
      ev.on('missionStarted', (e) => {
        if (isLocal(e)) this.hud.waypoint = null;
      }),
    );
    this.phoneLog.bind(sim, this.localPlayerId);
    this.calls.reset(sim);
    this.unsub.push(() => {
      this.phoneLog.unbind();
      this.calls.answer();
      this.phoneCard.update(null, 'kb', this.input.labels, false);
    });
    this.noteEvent('session', save ? 'continued' : 'new game');
    this.unsub.push(...this.recordEvents(sim));
    this.lastExit = null;
    this.keyClosed = null;
    // Set from each frame of play: none of the last session's (an F held back in its car) carries over.
    this.input.inVehicle = false;
    this.input.exitAtStake = false;
    this.input.skipLine = false;
    this.unsub.push(
      ev.on('vehicleExit', (e) => {
        // The exit may come a moment after its key press (braking first). A bail at speed (knocked down) cost him 6 health, unless he is invulnerable.
        if (e.character === sim.player) this.lastExit = { vehicle: e.vehicle, press: this.input.exitKeyPress, bailed: e.character.state === 'knocked' && !sim.cheats.godMode };
      }),
    );
    this.unsub.push(ev.on('respawn', (e) => isLocal(e) && this.showNextStep()));
    this.hints.bind(this.localPlayerId);
    this.mode = 'game';
    this.renderer.cameraCtl.mode = 'play';
    this.renderer.cameraCtl.reset(sim);
    this.menus.closeAll();
    this.hud.setVisible(true);
    this.audio.unlock();
    // Started straight from QUIT TO TITLE, the old game's voices are still fading out: the wait goes on in this one.
    this.openAudio();
    if (!this.driver) this.input.requestPointerLock();
    // A fresh game gets Lou's call a moment in; the radar's pink route leads to her without it.
    this.introTimer = !save && intro ? INTRO_DELAY : -1;
    // It opens on the bus that brings him; the call comes with its last shot.
    if (this.introTimer > 0) beginOpening(sim);
    if (!save || sim.progress.missionsDone.length === 0) {
      if (this.introTimer <= 0) this.showWelcome();
    } else {
      this.hud.help('Welcome back. Your game was loaded.', 4);
    }
    this.showNextStep();
  }

  /** Starts a fresh game; Lou's opening call is on unless opts.intro is false or the URL has intro=0. */
  newGame(opts: { intro?: boolean } = {}): void {
    // Its autosaves go to the first empty slot; with none, nowhere until it is saved at the safehouse.
    setCurrentSlot(firstEmptySlot());
    this.startSim(null, opts.intro !== false && !this.introOff);
    if (currentSlot() === 0) this.hud.toast('All save slots are full: save at the safehouse to choose one');
  }

  /** A quick route into driving; keep the player's saved story, money and equipment. */
  startStreetRun(courseId?: string): void {
    this.startSim(loadGame(), false);
    const sim = this.sim;
    const courses = sim.activities.streetRunCourses();
    const course = courses.find((c) => c.id === courseId) ?? courses[0]!;
    const { x, z, heading } = course.start;
    const car = sim.spawnVehicle('sports', x, z, heading, 0xf36c49);
    car.energy = 1;
    sim.seat(sim.player, car, 0);
    car.usedByPlayer = true;
    sim.player.heading = heading;
    sim.clock.set(course.id === 'harbour' ? 19.25 : 18.1);
    this.renderer.cameraCtl.reset(sim);
    this.hud.waypoint = null;
    this.hud.help('Street Runs: follow the glowing checkpoints. <kbd>W</kbd> accelerates, <kbd>S</kbd> brakes, <kbd>Space</kbd> handbrakes. Beat the clock and build your best time.', 8);
    sim.activities.startStreetRun(course.id);
    this.noteEvent('session', `street run: ${course.id}`);
  }

  /** A new player's next-step line (see Hud.showNextStep), unless Lou's call is about to tell him anyway. */
  private showNextStep(): void {
    if (this.mode === 'game' && this.introTimer <= 0 && !this.netView) this.hud.showNextStep(this.sim);
  }

  /** The on-foot welcome yields to driving controls as soon as the player has a ride. */
  private showWelcome(): void {
    const onFoot = () => !this.sim.player.vehicle;
    if (onFoot()) this.hud.help(WELCOME, 9, 'message', { id: 'welcome', valid: onFoot });
  }

  /** Counts down to Lou's call; menus and the wasted / busted screens hold the clock. */
  private updateIntro(dt: number): void {
    const sim = this.sim;
    if (this.introTimer <= 0 || sim.playerDown) return;
    if (sim.missions.opening) {
      if (!openingRings(sim)) {
        // Skipped, the call comes soon after.
        this.introTimer = AFTER_OPENING;
        return;
      }
      this.introTimer = dt;
    }
    this.introTimer -= dt;
    if (this.introTimer > 0) return;
    // Once only: a running mission or job, a wanted level or a finished Wheels call it off.
    if (!sim.missions.active && !sim.activities.busy && sim.wanted.level === 0) sim.missions.start('wheels');
    // Called off: the welcome he would have had without the call (on foot), and the next-step line points him to Lou.
    if (!sim.missions.active) {
      this.showWelcome();
      this.showNextStep();
    }
  }

  /** Loads slot `slot` (absent: the current slot), which this game then saves to. */
  continueGame(slot?: number): void {
    if (slot !== undefined) setCurrentSlot(slot);
    const save = loadGame();
    if (!save) {
      // The save went away after the title was built (deleted in another tab, site data
      // cleared, unreadable): say so rather than silently starting over.
      this.menus.showTitle('No saved game found.');
      return;
    }
    this.startSim(save);
  }

  /** The safehouse: which slot to save in (the game holds still under it). */
  private openSavePicker(): void {
    if (this.mode !== 'game' || this.menus.open) return;
    this.suspendPlay();
    this.menus.showSlots('save', this.guard(() => this.resume()));
  }

  /** Saves to the current slot, or to `slot`, which becomes the current slot only once the save is stored there. */
  private save(auto: boolean, slot?: number): void {
    const sim = this.sim;
    const weapons = sim.player.inventory.owned().filter((w): w is Exclude<WeaponId, 'fists'> => w !== 'fists').map((id) => ({ id, ammo: sim.player.inventory.total(id) }));
    const data = serialize(sim.progress, weapons, sim.player.armor, sim.clock.hours, sim.clock.day, serializeExt(sim));
    const failed = slot === undefined ? storeGame(data) : storeSlot(slot, data);
    if (failed === null && slot !== undefined) setCurrentSlot(slot);
    this.hud.toast(failed ?? (auto ? 'Autosaved' : 'Game saved'));
  }

  /** Achievements queue one write after all simulation systems have committed this frame's results. */
  private bindSaves(sim: Sim): Array<() => void> {
    const queue = () => { this.pendingAutosave = true; };
    return [
      sim.events.on('saveRequested', (e) => isLocal(e) && (e.poi === 'auto' ? queue() : this.openSavePicker())),
      sim.events.on('homeRadio', () => this.tuneHomeRadio()),
      sim.events.on('streetRunFinished', queue),
      sim.events.on('activityMilestone', queue),
      sim.events.on('pickup', (e) => { if (e.kind === 'package') queue(); }),
      sim.events.on('stunt', queue),
    ];
  }

  private flushAutosave(): void {
    // A stunt landing can earn its bonus before the same frame's collision kills the player.
    // Save only after the hospital/bail transaction, including confiscated guns and armour.
    if (!this.pendingAutosave || this.sim.playerDown) return;
    this.pendingAutosave = false;
    this.save(true);
  }

  pause(): void {
    if (this.mode !== 'game' || this.menus.open || this.crashed) return;
    this.suspendPlay();
    this.menus.showPause();
  }

  /** Frees the mouse and mutes the frozen world while an in-game screen covers it; resume() undoes it. */
  private suspendPlay(): void {
    this.frameMonitor?.reset();
    this.input.exitPointerLock();
    this.audio.setPaused(true);
    // The scope's opaque mask sits above the screens; the next gameplay frame shows it again if still aiming.
    this.scope.update(false);
    this.lookout.hide();
    this.mailScope.hide();
  }

  resume(): void {
    this.menus.closeAll();
    this.openAudio();
    if (this.mode === 'game') this.input.requestPointerLock();
  }

  /** Opens the world's sound stage, unless the wait after QUIT TO TITLE (see TITLE_UNMUTE_DELAY) is still on. */
  private openAudio(): void {
    if (this.titleUnmute <= 0) this.audio.setPaused(false);
  }

  /**
   * Counts down the wait after QUIT TO TITLE, on the title or in a game started meanwhile; called after a frame's audio
   * update, which fades the old game's voices under the shut stage, and never while a menu holds the stage shut.
   */
  private countUnmute(dt: number): void {
    if (this.titleUnmute <= 0) return;
    this.titleUnmute -= dt;
    if (this.titleUnmute <= 0) this.audio.setPaused(false);
  }

  private quitToTitle(): void {
    if (this.net || this.netView) this.leaveNet();
    // A passed mission may be waiting for the hospital/bail bill before its final autosave.
    // Resolve that transaction while the save listener is still attached.
    this.sim.missions.settleOnQuit();
    if (this.pendingAutosave) {
      this.sim.finishRespawn();
      this.flushAutosave();
    }
    for (const u of this.unsub) u();
    this.unsub = [];
    this.mode = 'title';
    this.introTimer = -1;
    this.hud.setVisible(false);
    this.exportList.update(null, this.localPlayerId, false);
    // Still paused (by the pause menu): the title's audio updates fade the frozen game's voices out under the closed
    // stage first, then step() opens it.
    this.audio.setPaused(true);
    this.titleUnmute = TITLE_UNMUTE_DELAY;
    this.sim = this.makeTitleSim();
    this.renderer.attach(this.sim, this.localPlayerId);
    this.audio.attach(this.sim, this.localPlayerId);
    this.renderer.cameraCtl.mode = 'title';
    this.canvas.classList.remove('wasted', 'busted');
    this.menus.showTitle();
  }

  private openMap(): void {
    this.suspendPlay();
    this.menus.showMap(this.guard(() => this.resume()));
  }

  // ---------------------------------------------------------------------------
  // Phone

  /**
   * The phone key in play: it answers a ringing call, else opens the phone. The phone is used on foot: in a vehicle the
   * key only answers (calls are hands-free there), and it does nothing while down, in a cutscene or climbing in.
   * Returns true when the phone opened (the frame stops there, as for the map).
   */
  private phoneKey(): boolean {
    const sim = this.sim;
    if (sim.playerDown) return false;
    if (this.calls.ringing) {
      this.answerCall();
      return false;
    }
    const p = sim.player;
    if (p.vehicle || (p.state !== 'normal' && p.state !== 'swimming') || sim.controlLock > 0) return false;
    this.suspendPlay();
    this.menus.showPhone(this.phoneHost(), this.guard(() => this.resume()));
    return true;
  }

  private phoneHost(): PhoneHost {
    return {
      view: () => this.sim,
      me: () => this.sim.players[this.localPlayerId]!,
      texts: () => this.phoneLog.entries,
      callContact: this.guard((id: string) => {
        this.takeCall(id);
        this.menus.closeAll();
      }),
      callCab: this.guard(() => {
        const r = callCab(this.sim);
        this.sim.events.emit('message', { text: r.text, duration: 4 });
        this.menus.closeAll();
      }),
      openMap: this.guard(() => this.menus.showMap()),
      pause: this.guard(() => this.menus.showPause()),
      click: () => this.audio.chime('ui'),
    };
  }

  /** A call with a contact (answered or made): their offer line as a subtitle, and the GPS to them if they have work. */
  private contactCall(id: string): void {
    const sim = this.sim;
    const c = contactById(id);
    const offer = sim.missions.offers().find((d) => d.giver === id);
    const busy = !!sim.missions.active;
    const text = busy ? BUSY_LINE : offerLine(c, offer);
    sim.events.emit('subtitle', { speaker: c.phoneName, text, duration: lineSeconds(c.phoneName, text) });
    this.phoneLog.text(sim, c.name, text, c.color);
    if (offer && !busy) {
      this.hud.routeContact = id;
      this.hud.waypoint = null;
    }
  }

  /** Taken hands-free at the wheel, a call only says what there is: the route stays on the postcards he follows. */
  private answerCall(handsFree = false): void {
    const r = this.calls.answer();
    if (!r) return;
    if (handsFree) this.contactCall(r.contact.id);
    else this.takeCall(r.contact.id);
  }

  /** He picked up, or rang them: work on offer puts the postcards on hold, as the route can only lead to one of them. */
  private takeCall(id: string): void {
    if (!this.sim.missions.active && this.sim.missions.offers().some((m) => m.giver === id)) trackMail(this.sim, false);
    this.contactCall(id);
  }

  /** Incoming calls ring, end unanswered or are taken hands-free; the card on the HUD follows. */
  private updateCalls(dt: number, device: 'kb' | 'pad'): void {
    const sim = this.sim;
    const me = sim.players[this.localPlayerId]!;
    const inVehicle = !!me.character.vehicle;
    const ringing = this.calls.ringing;
    const ended = this.calls.update(dt, sim, me, { talking: this.hud.talking, inVehicle });
    if (ended === 'answer') this.answerCall(true);
    else if (ended === 'missed' && ringing) this.phoneLog.text(sim, ringing.contact.name, `Missed call. ${offerLine(ringing.contact, ringing.mission)}`, ringing.contact.color, 'call');
    this.phoneCard.update(this.calls.ringing, device, this.input.labels, inVehicle);
  }

  // ---------------------------------------------------------------------------
  // Frame loop

  start(driver?: () => FrameInput): void {
    if (this.running) return;
    this.driver = driver;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  /** The benchmark leaves a still frame under its report. */
  stop(): void {
    this.running = false;
    this.audio.setPaused(true);
  }

  private visiblePlay(): boolean {
    return this.mode === 'game' && this.hud.visible && !this.menus.open && !this.netStatus.open && !this.preparing &&
      !this.gfxLost && !document.hidden && !this.hud.root.classList.contains('scene');
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    // FPS cap: a display frame that comes before the next capped frame is due is skipped (its time counts in the next).
    const cap = this.settings.fpsCap;
    if (cap > 0) {
      const interval = 1000 / cap;
      if (now < this.nextFrameAt - FRAME_SLACK_MS) return;
      this.nextFrameAt = Math.max(this.nextFrameAt + interval, now + interval * 0.5);
    }
    const elapsed = Math.max(0, (now - this.last) / 1000);
    const dt = Math.min(0.1, elapsed);
    this.last = now;
    if (dt <= 0) return;
    const t0 = performance.now();
    try {
      // Reading the input can fail too (a gamepad API that throws): that shows the error screen, not a frozen black one.
      const fi = this.driver ? this.driver() : this.input.poll(dt);
      const inPlay = this.frameMonitor && this.visiblePlay();
      this.step(dt, fi);
      if (this.blurPause) {
        this.blurPause = false;
        this.pause();
      }
      this.input.menuOpen = this.menus.open;
      this.input.endFrame();
      // A menu can open or close in step(). Only time frames entirely in play, after the cap, on the unclamped clock.
      if (this.frameMonitor) {
        if (inPlay && this.visiblePlay()) this.frameMonitor.frame(now);
        else this.frameMonitor.reset();
      }
    } catch (err) {
      this.crash(err);
    }
    this.frames++;
    // Simulation clamps long frames for stable physics; performance must measure real elapsed time.
    this.fpsTime += elapsed;
    this.fpsFrames++;
    if (this.fpsTime >= 1) {
      this.fps = this.fpsFrames / this.fpsTime;
      this.fpsTime = 0;
      this.fpsFrames = 0;
    }
    this.perf.frameMs = performance.now() - t0;
    this.perf.frameIntervalMs = elapsed * 1000;
  };

  /**
   * R and Q change the station; the HUD shows it, and each new song on the radio with its station. A station tuned has no
   * song until the radio next runs (later in the frame), so its song's line follows with the next frame's songSerial.
   */
  private radioKeys(ui: FrameInput['ui']): void {
    const radio = this.audio.radio;
    if (radio.inVehicle && ui.radioNext) this.hud.showRadio(radio.next());
    if (radio.inVehicle && ui.radioPrev) this.hud.showRadio(radio.prev());
    const entering = this.dialSerial !== radio.dialSerial;
    this.dialSerial = radio.dialSerial;
    if (radio.songSerial === this.songSerial && !entering) return;
    this.songSerial = radio.songSerial;
    const showDial = entering && (radio.inVehicle || radio.inClub);
    if (radio.playing || (showDial && radio.tuned))
      this.hud.showRadio(radio.stationName, radio.nowPlaying, showDial);
  }

  // Listening is local to this player, even in a shared room.
  private atClubReceiver(): boolean {
    if (!this.audio.radio.inClub) return false;
    const me = playerOf(this.view, this.localPlayerId);
    const { x, z } = me.character.pos;
    return me.character.state === 'normal' && !me.down && !me.controlLock &&
      Math.hypot(x - CLUB_RECEIVER.x, z - CLUB_RECEIVER.z) < 2.6;
  }

  private radioDialPressed(fi: FrameInput): boolean {
    return (!!fi.ui.radioDial && this.audio.radio.inVehicle) || (fi.player.interact && this.atClubReceiver());
  }

  /** The knob of the radio in the player's flat: on, then from station to station, then off. */
  private tuneHomeRadio(): void {
    const { radio } = this.audio;
    radio.listenAt('home');
    this.hud.showRadio(radio.next());
  }

  /** Builds a slice of the shaders the next picture needs, behind the loading screen. Returns whether any are still missing. */
  private prepareGraphics(): boolean {
    const missing = this.renderer.prepared < 1 && this.renderer.prepare() < 1;
    if (missing) {
      if (!this.preparing) {
        this.preparing = document.createElement('div');
        this.preparing.innerHTML = loadingMarkup('PREPARING THE GRAPHICS');
        this.ui.appendChild(this.preparing);
      }
      setLoadingProgress(this.preparing, this.renderer.prepared);
    } else if (this.preparing) {
      this.preparing.remove();
      this.preparing = null;
    }
    return missing;
  }

  /** One frame of game logic + rendering (also driven directly by tests). */
  step(dt: number, fi: FrameInput): void {
    if (this.crashed) return;
    if (this.gfxLost) {
      // Keys are ignored while the context is lost: a cheat code typed meanwhile is dropped, not applied after the restore.
      this.input.takeCheats();
      // Once restoring failed, confirm (Enter, Space, pad A) presses its RELOAD.
      if (this.gfxFailed && fi.ui.confirm) location.reload();
      return;
    }
    // After a change of quality the game stands still until what the camera sees has its shaders; a shared one runs on, undrawn.
    if (this.prepareGraphics() && !this.net) return;
    // Every frame, also while a screen is open: a code's first letters can open the map or the pause menu.
    // Cheats are single player only.
    for (const typed of this.input.takeCheats()) {
      if (this.mode !== 'game' || this.menus.top?.el.classList.contains('photo-screen')) continue;
      if (this.netView) this.refuseCheat(typed);
      else this.applyCheat(typed);
    }
    const cam = this.renderer.cameraCtl;
    if (this.netView && this.mode === 'game') {
      this.stepNet(dt, fi);
      return;
    }
    if (this.mode === 'title') {
      if (this.netStatus.open) this.netStatus.input(fi.ui);
      else this.menus.input(fi.ui, dt, fi.device);
      this.net?.client.frame(dt, null);
      // A menu selection may have started a game. Never move the new player.
      if (this.mode === 'title' && cam.titleTour?.prepare(this.sim)) this.renderer.cut();
      const inp = neutralInput();
      inp.aimOrigin = { x: cam.camera.position.x, y: cam.camera.position.y, z: cam.camera.position.z };
      const d = cam.aimRay().dir;
      inp.aimDir = { x: d.x, y: d.y, z: d.z };
      this.sim.update(dt, inp);
      this.renderer.render(dt, false);
      this.scope.update(false);
      this.lookout.hide();
      this.mailScope.hide();
      this.audio.setListener(cam.camera.position.x, cam.camera.position.y, cam.camera.position.z, cam.listenerYaw);
      this.audio.update(dt, this.sim, false);
      this.countUnmute(dt);
      return;
    }
    if (this.menus.open) {
      this.exportList.update(this.sim, this.localPlayerId, false);
      const shown = this.menus.top;
      this.menus.input(fi.ui, dt, fi.device);
      // Its key (P, M) closed the pause menu or a map, back to play or to the pause menu under it: a cheat code's letter
      // can do that (MONEYTREE's M), and applyCheat puts the screen back.
      if (shown && this.menus.top !== shown && (fi.ui.pause || fi.ui.map) && this.input.screenKeyPress >= 0) {
        this.keyClosed = { map: !!shown.isMap, under: this.menus.top, press: this.input.screenKeyPress };
      }
      const screen = this.menus.top;
      if (screen?.draw) this.renderer.drawScreen(screen.draw);
      else this.renderer.render(0, false);
      this.scope.update(false);
      this.lookout.hide();
      this.mailScope.hide();
      return;
    }
    if (fi.ui.pause) {
      this.pause();
      this.keyScreen = { screen: this.menus.top, press: this.input.screenKeyPress };
      return;
    }
    if (fi.ui.map) {
      this.openMap();
      this.keyScreen = { screen: this.menus.top, press: this.input.screenKeyPress };
      return;
    }
    if (this.radioDialPressed(fi)) {
      this.suspendPlay();
      this.menus.showDial();
      return;
    }
    if (fi.ui.phone && this.phoneKey()) return;
    if (fi.ui.camera) cam.cameraKey(this.sim);
    this.radioKeys(fi.ui);

    const sim = this.sim;
    if (fi.lookBack || Math.abs(fi.lookX) + Math.abs(fi.lookY) > 0.01) leaveShot(sim);
    cam.look(fi.lookX, fi.lookY);
    cam.lookBack = !!fi.lookBack;
    // This frame's look, not the last frame's view: aimRay() only catches up in render().
    const aim = cam.rayFor();
    const inp = sim.interactions.lookout ? neutralInput() : fi.player;
    if (sim.interactions.lookout) {
      // Steer the eyepiece without walking off the cliff or cycling the player's weapon.
      inp.interact = fi.player.interact || fi.player.enterExit;
      const closer = fi.ui.zoomIn || (fi.device === 'kb' && fi.player.prevWeapon);
      const farther = fi.ui.zoomOut || (fi.device === 'kb' && fi.player.nextWeapon);
      if (closer || farther) cam.lookout.zoom(closer ? 1 : -1);
      cam.lookout.pan((fi.ui.panX ?? 0) * dt * 2.4, (fi.ui.panY ?? 0) * dt * 1.6);
    }
    inp.aimOrigin = aim.origin;
    inp.aimDir = aim.dir;
    inp.cameraYaw = cam.yaw;
    // An F held back for FIXMYRIDE (Input.exitHeld) brakes the car below the bail speed, as the stop before getting out
    // would have: the wait must not let it speed up into a bail (the exit is decided at the speed it has by then).
    const pv = sim.player.vehicle;
    if (pv && this.input.exitHeld && pv.speed < BAIL_SPEED) {
      inp.throttle = 0;
      inp.brake = pv.forwardSpeed > 0.5 ? 1 : 0;
      inp.handbrake = pv.forwardSpeed <= 0.5;
    }
    // An F let act at once (see exitAtStake) may still be FIXMYRIDE's, which puts the player back in his seat: a side
    // job waits for that while the code is typed, instead of ending as he gets out. The press behind
    // an exit made this frame is the latest exit key press, as the vehicleExit handler records it; out already, the one
    // it recorded, unless he has asked to get in somewhere since (Enter or F again): that exit stands.
    const exitPress = this.input.exitKeyPress;
    sim.activities.exitUndoable = this.input.typingCode(exitPress) && (pv !== null || this.lastExit?.press === exitPress);
    const ts = performance.now();
    setCabDestination(sim, this.hud.waypoint);
    sim.update(dt, inp);
    this.phoneLog.flush(sim);
    this.flushAutosave();
    this.perf.simMs = performance.now() - ts;
    this.input.inVehicle = !!sim.player.vehicle;
    // A fresh E / D-pad up press handles a pump or letter slot. A held
    // horn never posts a letter or spends the driver's cash.
    this.input.skipLine = sim.missions.lineSkippable || !!serviceStation(sim.world, sim.players[0]!) || (sim.player.vehicle?.spec.class === 'bike' &&
      !!mailOffer(sim, sim.players[0]!)?.accept);
    this.input.exitAtStake = exitAtStake(sim);
    // The sim decides whether the player can aim (not while swimming, knocked down or climbing in).
    // Only the aim button zooms the view and steadies the reticle; hip fire keeps both wide.
    const aiming = sim.player.aimZoom && !sim.player.vehicle;
    const tr = performance.now();
    this.renderer.render(dt, aiming);
    this.scope.update(cam.scoped);
    this.lookout.update(cam.lookout, fi.device);
    this.mailScope.update(dt, sim, cam.lookout, fi.device);
    this.perf.renderMs = performance.now() - tr;
    const cp = cam.camera.position;
    this.audio.setListener(cp.x, cp.y, cp.z, cam.listenerYaw);
    this.audio.updateCabin(this.renderer.cabinSound);
    this.audio.update(dt, sim, true, this.renderer.crowd.avatars);
    this.rumble.update(dt, fi.device === 'pad' ? this.input.standardPad() : null);
    this.countUnmute(dt);
    this.updateIntro(dt);
    this.hints.update(dt, sim, { device: fi.device, mouseFree: !this.input.pointerLocked && this.input.lockAvailable });
    // What stands where he is, and apart from it the job key's offer in his vehicle, which ranks below everything.
    const me = sim.players[this.localPlayerId]!;
    this.hud.device = fi.device;
    this.hud.dashboard = this.renderer.dashboardVisible;
    this.hud.update(dt, sim, cam.yaw, aiming, this.atClubReceiver() ? 'Press E to tune the clubhouse radio' : sim.interactions.prompt(me), this.renderer.time, sim.activities.jobPrompt(me));
    this.exportList.update(sim, this.localPlayerId);
    this.updateCalls(dt, fi.device);
    const down = sim.deathKind;
    this.canvas.classList.toggle('wasted', down === 'wasted');
    this.canvas.classList.toggle('busted', down === 'busted');
    if (this.wasDown && !down) cam.reset(sim);
    this.wasDown = !!down;
  }

  // ---------------------------------------------------------------------------
  // Multiplayer (optional: only a ?mp=1 URL or the MULTIPLAYER menu starts it; the client code loads on demand)

  /** What the screens show: the multiplayer mirror while one is attached, else the single-player (or title) Sim. */
  get view(): ViewState {
    return this.netView ?? this.sim;
  }

  /** The player this screen belongs to (the server's player id in multiplayer). */
  get localPlayer(): number {
    return this.localPlayerId;
  }

  /** The multiplayer session, if one is on. */
  get netSession(): NetSession | null {
    return this.net;
  }

  /** Joins a multiplayer room: "connecting" over the title until the first snapshot, then the game from the mirror. */
  async joinMultiplayer(opts: NetJoinOptions, fromMenu = false): Promise<void> {
    if (this.mode === 'game') this.quitToTitle();
    this.leaveNet();
    this.netFromMenu = fromMenu;
    const where = `room "${opts.room}" on ${opts.server}`;
    this.netStatus.show('connecting', 'CONNECTING', `Joining ${where}`, '', [{ id: 'net-cancel', label: 'CANCEL', run: this.guard(() => this.leaveNet()) }]);
    const { NetSession } = await import('./net/session');
    // Cancelled while the client code loaded.
    if (this.netStatus.kind !== 'connecting' || this.net) return;
    const session = new NetSession(opts, { world: this.world });
    this.net = session;
    registerDebug('net', this.netDebugApi(), { topLevel: true });
    this.noteEvent('session', `multiplayer: ${where}`);
    this.bindNetClient(session.client);
  }

  private bindNetClient(c: NetClient): void {
    c.onReady = this.guard(() => this.enterNet());
    c.onState = this.guard((s: NetState, f: NetFailure | null) => this.onNetState(c, s, f));
    if (c.state === 'failed' || c.state === 'lost') this.onNetState(c, c.state, c.failure);
  }

  private onNetState(c: NetClient, s: NetState, f: NetFailure | null): void {
    const net = this.net;
    if (!net || net.client !== c) return;
    const detail = `Server ${c.url}, room "${net.opts.room}", name "${net.opts.name}"`;
    if (s === 'failed') {
      // From the MULTIPLAYER screen, BACK returns to it with what was typed, to edit and join again.
      this.netStatus.show('failed', 'COULD NOT JOIN', f?.text ?? 'The server could not be reached.', detail, [
        { id: 'net-retry', label: 'TRY AGAIN', run: this.guard(() => this.reconnectNet()) },
        this.netFromMenu && this.mode === 'title'
          ? { id: 'net-back', label: 'BACK', run: this.guard(() => this.leaveNet()) }
          : { id: 'net-title', label: 'BACK TO TITLE', run: this.guard(() => this.netToTitle()) },
      ]);
    } else if (s === 'lost') {
      this.input.exitPointerLock();
      this.netStatus.setBanner(null);
      this.netStatus.show('lost', 'CONNECTION LOST', f?.text ?? 'Connection to the server was lost.', detail, [
        { id: 'net-reconnect', label: 'RECONNECT', run: this.guard(() => this.reconnectNet()) },
        { id: 'net-title', label: 'RETURN TO TITLE', run: this.guard(() => this.netToTitle()) },
      ]);
    }
  }

  private reconnectNet(): void {
    const net = this.net;
    if (!net) return;
    this.netStatus.show('connecting', 'RECONNECTING', `Joining room "${net.opts.room}" on ${net.opts.server}`, '', [
      { id: 'net-title', label: 'BACK TO TITLE', run: this.guard(() => this.netToTitle()) },
    ]);
    this.bindNetClient(net.reconnect());
  }

  private netToTitle(): void {
    if (this.mode === 'game') this.quitToTitle();
    else this.leaveNet();
  }

  /** Ends the multiplayer session (if any) and gives the world back to single player; the caller shows the title. */
  private leaveNet(): void {
    const had = this.net !== null || this.netView !== null;
    this.net?.close();
    this.net = null;
    this.netStatus.hide();
    this.netStatus.setBanner(null);
    if (!had) return;
    this.mpOverlay.unbind();
    if (this.netView) {
      this.netView = null;
      this.world.resetBroken();
      this.renderer.props.restoreAll();
      this.world.roads.clearSignalHolds();
    }
    this.localPlayerId = LOCAL_PLAYER_ID;
  }

  /** The first snapshot is in: the screens show the mirror. */
  private enterNet(): void {
    const net = this.net;
    if (!net) return;
    const m = net.client.mirror;
    for (const u of this.unsub) u();
    this.unsub = [];
    this.introTimer = -1;
    this.pendingAutosave = false;
    this.world.resetBroken();
    this.renderer.props.restoreAll();
    this.netView = m;
    this.localPlayerId = m.playerId;
    const id = m.playerId;
    this.renderer.crowd.hiddenId = -1;
    this.renderer.attach(m, id);
    this.hud.bind(m, id);
    this.audio.attach(m, id);
    this.rumble.attach(m, id);
    this.mpOverlay.bind(m, id);
    m.replayBroken();
    this.unsub.push(m.events.on('respawn', (e) => e.playerId === id && this.renderer.cameraCtl.reset(m)));
    this.input.inVehicle = false;
    this.input.exitAtStake = false;
    this.input.skipLine = false;
    this.mode = 'game';
    this.renderer.cameraCtl.mode = 'play';
    this.renderer.cameraCtl.reset(m);
    this.menus.closeAll();
    this.netStatus.hide();
    this.hud.setVisible(true);
    this.audio.unlock();
    this.openAudio();
    this.input.requestPointerLock();
    this.hud.help(`Multiplayer: room <b>${escapeHtml(m.roomId)}</b> as <b>${escapeHtml(net.opts.name)}</b>. <kbd>Tab</kbd> lists the players; the pause menu has head-to-head STREET RUNS. Story missions, cheats and saving are off.`, 7);
  }

  /** Neutral input aimed where the camera looks (a menu or a connection screen has the keys). */
  private idleInput(): PlayerInput {
    const cam = this.renderer.cameraCtl;
    const inp = neutralInput();
    const aim = cam.rayFor();
    inp.aimOrigin = aim.origin;
    inp.aimDir = aim.dir;
    inp.cameraYaw = cam.yaw;
    return inp;
  }

  /** One multiplayer frame: the local player's input to the client, the mirror through the usual renderer, HUD and audio. */
  private stepNet(dt: number, fi: FrameInput): void {
    const m = this.netView!;
    const client = this.net?.client ?? null;
    const cam = this.renderer.cameraCtl;
    const me = playerOf(m, this.localPlayerId);
    const live = client !== null && client.mirror === m && client.state === 'connected';
    let inp: PlayerInput | null = null;
    if (this.netStatus.open) {
      this.netStatus.input(fi.ui);
    } else if (this.menus.open) {
      this.menus.input(fi.ui, dt, fi.device);
    } else if (fi.ui.pause) {
      this.pause();
      this.keyScreen = { screen: this.menus.top, press: this.input.screenKeyPress };
    } else if (fi.ui.map) {
      this.openMap();
      this.keyScreen = { screen: this.menus.top, press: this.input.screenKeyPress };
    } else if (this.radioDialPressed(fi)) {
      this.suspendPlay();
      this.menus.showDial();
    } else if (fi.ui.phone) {
      // No phone in multiplayer: its key lists the room's players (the screen says the phone is single-player only).
      this.suspendPlay();
      if (!this.menus.showPlayers(this.guard(() => this.resume()))) this.resume();
    } else {
      if (fi.ui.camera) cam.cameraKey(m);
      this.radioKeys(fi.ui);
      cam.look(fi.lookX, fi.lookY);
      cam.lookBack = !!fi.lookBack;
      const aim = cam.rayFor();
      inp = fi.player;
      inp.aimOrigin = aim.origin;
      inp.aimDir = aim.dir;
      inp.cameraYaw = cam.yaw;
      // A race countdown holds everyone on the grid until GO: no throttle sent, so nothing to predict and correct.
      if (this.mpOverlay.locked) inp = this.idleInput();
    }
    const ts = performance.now();
    client?.frame(dt, live ? inp ?? this.idleInput() : null);
    if (client && !live) m.update(dt, performance.now());
    this.perf.simMs = performance.now() - ts;
    const p = me.character;
    this.input.inVehicle = !!p.vehicle;
    this.input.exitAtStake = false;
    this.input.skipLine = !this.mpOverlay.inRace && !!serviceStation(m.world, me);
    const aiming = p.aimZoom && !p.vehicle;
    const tr = performance.now();
    this.renderer.render(dt, aiming && inp !== null);
    this.perf.renderMs = performance.now() - tr;
    const cp = cam.camera.position;
    this.audio.setListener(cp.x, cp.y, cp.z, cam.listenerYaw);
    this.audio.updateCabin(this.renderer.cabinSound);
    this.audio.update(dt, m, true);
    this.rumble.update(dt, fi.device === 'pad' ? this.input.standardPad() : null);
    this.countUnmute(dt);
    this.hud.device = fi.device;
    this.hud.dashboard = this.renderer.dashboardVisible;
    this.hud.menuOpen = this.menus.open || this.netStatus.open;
    this.hud.update(dt, m, cam.yaw, aiming, this.mpOverlay.inRace ? null : this.atClubReceiver() ? 'Press E to tune the clubhouse radio' : m.interactions.prompt(me), this.renderer.time);
    this.mpOverlay.update(dt, m, cam.camera, m.tick, this.menus.open || this.netStatus.open);
    const watching = m.slot < 0 && live;
    const followed = watching ? m.players.find((x) => x.slot === 0) : undefined;
    this.netStatus.setBanner(watching ? `Watching ${followed?.name ?? 'the room'}: the room's player slot is taken.` : null);
    const down = me.deathKind;
    this.canvas.classList.toggle('wasted', down === 'wasted');
    this.canvas.classList.toggle('busted', down === 'busted');
    if (this.wasDown && !down) cam.reset(m);
    this.wasDown = !!down;
  }

  /** window.__gta7.net: the multiplayer client's state for tests and the console. */
  private netDebugApi(): Record<string, unknown> {
    const mirror = () => this.netView ?? this.net?.client.mirror ?? null;
    const pos = (e: { pos: { x: number; y: number; z: number }; heading: number } | null | undefined) => (e ? { x: e.pos.x, y: e.pos.y, z: e.pos.z, heading: e.heading } : null);
    return {
      state: () => this.net?.debug() ?? { state: 'off' },
      /** The local player as drawn this frame: his character and the vehicle he sits in. */
      local: () => {
        const m = mirror();
        if (!m) return null;
        const me = playerOf(m, this.localPlayerId);
        const c = me.character;
        return { id: c.id, state: c.state, character: pos(c), vehicle: c.vehicle ? { id: c.vehicle.id, kind: c.vehicle.kind, ...pos(c.vehicle) } : null, wanted: me.wanted.level, money: me.progress.money, deathKind: me.deathKind };
      },
      /** An entity as drawn this frame (interpolated, or predicted for the local player). */
      entity: (id: number) => {
        const e = mirror()?.entity(id);
        return e && 'heading' in e ? { id, ...pos(e as { pos: { x: number; y: number; z: number }; heading: number }) } : e ? { id, x: e.pos.x, y: e.pos.y, z: e.pos.z } : null;
      },
      players: () => mirror()?.players.map((p) => ({ playerId: p.id, name: p.name, slot: p.slot, characterId: p.character.id, wanted: p.id === this.localPlayerId ? p.wanted.level : this.mpOverlay.state?.players.find((x) => x.playerId === p.id)?.wanted ?? 0, ...pos(p.character.vehicle ?? p.character) })) ?? [],
      /** The police this client is sent: cars, officers on foot and helicopters, as drawn. */
      police: () => {
        const m = mirror();
        if (!m) return null;
        const at = (e: { id: number; pos: { x: number; z: number } }) => ({ id: e.id, x: e.pos.x, z: e.pos.z });
        return {
          cars: m.vehicles.filter((v) => v.owner === 'police' && !v.removed).map(at),
          officers: m.characters.filter((c) => c.isLaw && c.alive && !c.vehicle && !c.removed).map(at),
          helis: m.helis.filter((h) => !h.removed && !h.destroyed).map(at),
        };
      },
      roster: () => mirror()?.roster ?? [],
      /** Recent world events the mirror re-emitted (ids for entities), newest last. */
      events: (n = 100) => this.net?.log.slice(-n) ?? [],
      /** Sends a command ('debug' needs a server started with --dev). */
      command: (name: string, arg: unknown = '') => this.net?.client.command(name, typeof arg === 'string' ? arg : JSON.stringify(arg)),
      join: (opts: NetJoinOptions) => this.joinMultiplayer(opts),
      reconnect: () => this.reconnectNet(),
      leave: () => this.netToTitle(),
      overlay: () => (this.netStatus.open ? { kind: this.netStatus.kind, text: this.ui.querySelector('.net-status')?.textContent ?? '' } : null),
      /** The room state the server last sent (players' kills and deaths, the race), the kill feed, name tags, GO time. */
      room: () => this.mpOverlay.debug(),
      race: (cmd: RaceCommand) => this.net?.client.command(RACE_COMMAND, JSON.stringify(cmd)),
    };
  }

  /** What the multiplayer screens (PLAYERS, STREET RUNS, the pause menu) read of the room. */
  private multiplayerMenuHost(): MultiplayerMenuHost {
    const mirror = () => this.netView;
    return {
      roomId: () => mirror()?.roomId ?? '',
      players: () => {
        const m = mirror();
        if (!m) return [];
        const stats = this.mpOverlay.state?.players ?? [];
        return m.roster.map((r) => {
          const s = stats.find((x) => x.playerId === r.playerId);
          return { playerId: r.playerId, name: r.name, color: '#' + playerColor(Math.max(0, r.slot)).toString(16).padStart(6, '0'), you: r.playerId === this.localPlayerId, watching: r.slot < 0, kills: s?.kills ?? 0, deaths: s?.deaths ?? 0, wanted: r.playerId === this.localPlayerId ? m.me.wanted.level : s?.wanted ?? 0 };
        });
      },
      race: () => this.mpOverlay.race,
      raceJoinLeft: () => this.mpOverlay.joinLeft(mirror()?.tick ?? 0),
      courses: () => allStreetRunCourses(this.world.roads).map((c) => ({ id: c.id, name: c.name, description: c.description, distance: c.distance })),
      raceCommand: (cmd) => this.net?.client.command(RACE_COMMAND, JSON.stringify(cmd)),
    };
  }

  /**
   * A cheat code typed in multiplayer does nothing but say so; a screen one of its letters opened (the M of MONEYTREE
   * opens the map) closes again, as in single player.
   */
  private refuseCheat(typed: TypedCheat): void {
    const ks = this.keyScreen;
    if (ks?.screen && this.menus.top === ks.screen && typed.presses.includes(ks.press)) this.resume();
    this.hud.toast(MP_NO_CHEATS);
  }

  private applyCheat(typed: TypedCheat): void {
    const sim = this.sim;
    const p = sim.player;
    const code = typed.code;
    // Undo the code's first letters: the M of MONEYTREE or IMMORTAL opens the map, the P of SPAWNSPORTS pauses.
    // Only a screen one of its own letters opened, and only while it is still on top.
    const ks = this.keyScreen;
    if (ks?.screen && this.menus.top === ks.screen && typed.presses.includes(ks.press)) this.resume();
    // Typed on a map or the pause menu, a letter (MONEYTREE's M) closes it instead: back it comes, if nothing else has
    // been opened since. (SPAWNSPORTS's P waits in Input for the next key there, and never closes the pause menu.)
    const kc = this.keyClosed;
    if (kc && typed.presses.includes(kc.press)) {
      this.keyClosed = null;
      if (kc.under === null && !this.menus.open) {
        if (kc.map) this.openMap();
        else this.pause();
      } else if (kc.under !== null && kc.map && this.menus.top === kc.under) this.menus.showMap();
    }
    const refused = cheatRefusal(sim);
    if (refused) {
      this.hud.toast(refused);
      return;
    }
    switch (code) {
      case 'FIXMYRIDE': {
        // Its F gets the player out of the car (bailing out at speed): put him back in his seat, refunding the fall.
        // Only an exit the code's own F asked for: one he made himself before typing it stands. Where that exit could
        // not be undone (a bail could kill), Input held the F back and dropped it; out of a taxi or vigilante job's car
        // it acted at once, and the job waited for this (Activities.exitUndoable).
        const ex = this.lastExit;
        this.lastExit = null;
        if (ex && typed.presses.includes(ex.press) && !p.vehicle && p.alive && !sim.playerDown && p.state !== 'entering' && canReseat(ex.vehicle)) {
          if (ex.bailed) p.health = Math.min(p.maxHealth, p.health + 6);
          p.state = 'normal';
          p.knockTimer = 0;
          sim.seat(p, ex.vehicle, 0);
        } else if (p.vehicle && typed.presses.includes(this.input.exitKeyPress)) {
          // Between 3.5 and 11 m/s its F only braked for an exit still to come (typed fast): call it off.
          sim.playerCtl.cancelExit();
        }
        // Otherwise fix the car he last drove nearby.
        const v = p.vehicle ?? recentRide(sim);
        if (v) {
          v.repair();
          // A car on its roof is undrivable: put it back on its wheels.
          v.flipped = false;
          v.roll = 0;
          v.pitch = 0;
          v.rollVel = 0;
          v.pitchVel = 0;
        }
        break;
      }
      case 'RAINDANCE':
        applySimCheat(sim, code);
        this.hud.toast(`Weather: ${sim.weather.overridden ?? 'forecast'}`);
        return;
      default:
        applySimCheat(sim, code);
    }
    this.hud.toast(code === 'IMMORTAL' ? `Cheat: god mode ${sim.cheats.godMode ? 'on' : 'off'}` : 'Cheat activated');
  }

  private crash(err: unknown): void {
    if (this.crashed) return;
    this.crashed = true;
    console.error('GTA7 crashed', err);
    // Stopping the loop also keeps the pointerlockchange handler from pausing under the overlay.
    this.running = false;
    try {
      this.showCrash(err);
    } catch {
      // Best effort when the DOM is what broke: the loop is stopped either way.
    }
    try {
      // Free the cursor for RELOAD, give the keyboard back to the page (Tab, Space and Enter reach the buttons once
      // Input stops cancelling them) and silence the frozen engine / siren voices.
      this.input.exitPointerLock();
      this.input.detach();
      this.audio.setPaused(true);
    } catch {
      // Best effort: the error screen is already up even if input or audio is what broke.
    }
    this.padReloads();
  }

  /**
   * On the error screen a fresh A press on a gamepad reloads: the frame loop that reads the pad has stopped. (No pad
   * button copies the report: a pad press is no user activation, so the clipboard would refuse it.)
   */
  private padReloads(): void {
    const a = () => !!this.input.standardPad()?.buttons[0]?.pressed;
    // A held through the crash is not a press.
    let was = a();
    const tick = () => {
      const now = a();
      if (now && !was) {
        location.reload();
        return;
      }
      was = now;
      requestAnimationFrame(tick);
    };
    try {
      requestAnimationFrame(tick);
    } catch {
      // No frames to poll in: keyboard and mouse still reach the buttons.
    }
  }

  /** Focuses a screen's main button for the keyboard, ringed like a menu's selected button while it has focus. */
  private focusButton(...buttons: HTMLElement[]): void {
    for (const b of buttons) {
      b.addEventListener('focus', () => b.classList.add('sel'));
      b.addEventListener('blur', () => b.classList.remove('sel'));
    }
    buttons[0]?.focus?.();
  }

  /** The error screen: what broke, RELOAD, and COPY DETAILS for a bug report. */
  private showCrash(err: unknown): void {
    const el = document.createElement('div');
    el.className = 'error';
    const box = document.createElement('div');
    box.innerHTML = `<h2 style="font-family:Anton,Impact,sans-serif;font-size:42px;margin:0 0 10px">SOMETHING BROKE</h2><p>The game hit an unexpected error and stopped to protect your save.</p><pre style="white-space:pre-wrap;opacity:.7;max-width:80vw">${String(err instanceof Error ? err.stack ?? err.message : err).slice(0, 800).replace(/</g, '&lt;')}</pre>`;
    const reload = document.createElement('button');
    reload.className = 'btn primary';
    reload.textContent = 'RELOAD';
    reload.addEventListener('click', () => location.reload());
    const copy = document.createElement('button');
    copy.className = 'btn';
    copy.textContent = 'COPY DETAILS';
    copy.dataset.id = 'copy-report';
    const text = document.createElement('textarea');
    text.readOnly = true;
    text.hidden = true;
    // Styled like the menu panels (style.css), centred as an inline block by the overlay's text-align.
    text.className = 'crash-report';
    copy.addEventListener('click', () => {
      const report = this.crashReport(err);
      // Where the clipboard is refused (an insecure origin, a denied permission), show it selected to copy by hand.
      const byHand = () => {
        text.value = report;
        text.hidden = false;
        text.focus();
        text.select();
        // Selecting scrolls to the end: the error is at the top.
        text.scrollTop = 0;
      };
      try {
        if (!navigator.clipboard?.writeText) byHand();
        else
          navigator.clipboard.writeText(report).then(() => {
            copy.textContent = 'COPIED';
          }, byHand);
      } catch {
        byHand();
      }
    });
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:center';
    row.append(reload, copy);
    box.append(row, text);
    el.appendChild(box);
    this.ui.appendChild(el);
    // The rest of the page goes inert: with Tab given back to the page, the menu buttons hidden under the overlay (and the
    // canvas, a Tab stop) would take the focus, and Enter would run them in the dead game (RESUME un-mutes the frozen
    // voices). The overlay's own buttons and report stay the only Tab stops.
    this.canvas.inert = true;
    for (const c of Array.from(this.ui.children)) if (c !== el) (c as HTMLElement).inert = true;
    // Enter or Space reloads at once; Tab goes on to COPY DETAILS.
    this.focusButton(reload, copy);
  }

  /** Plain text for a bug report: the error, the state of the session and its last events. */
  crashReport(err: unknown): string {
    const lines = [`GTA 7 crash report, ${new Date().toISOString()}`, `error: ${err instanceof Error ? err.stack ?? err.message : String(err)}`];
    // Each line on its own: whatever broke the game may break reading it too.
    const add = (label: string, value: () => string) => {
      try {
        lines.push(`${label}: ${value()}`);
      } catch (e) {
        lines.push(`${label}: unavailable (${String(e)})`);
      }
    };
    const sim = this.sim;
    add('mode', () => this.mode);
    add('sim time', () => `${sim.time.toFixed(2)} s (frame ${sim.frame}, ${sim.clock.label()}, day ${sim.clock.day})`);
    add('mission', () => sim.missions.active?.def.id ?? 'none');
    add('zone', () => {
      const q = sim.playerPos();
      return `${sim.world.zoneName(q.x, q.z)} at ${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)}`;
    });
    add('player', () => {
      const p = sim.player;
      return `${p.state}, health ${Math.round(p.health)}, armor ${Math.round(p.armor)}, ${p.inventory.current}, vehicle ${p.vehicle?.kind ?? 'none'}, wanted ${sim.wanted.level}`;
    });
    add('quality', () => `${this.settings.quality} (rendering ${this.renderer.currentQuality})`);
    add('browser', () => String(navigator.userAgent));
    lines.push(`last ${this.recent.length} events (sim time, oldest first):`);
    for (const e of this.recent) lines.push(`  ${e.t.toFixed(2)} ${e.type}${e.text ? ` ${e.text}` : ''}`);
    return lines.join('\n');
  }

  /** Adds an entry to the crash report's recent events: the session's sim events, and page errors (main.ts). */
  noteEvent(type: string, text: string): void {
    this.recent.push({ t: this.sim?.time ?? 0, type, text: text.slice(0, 200) });
    if (this.recent.length > 30) this.recent.shift();
  }

  /** Subscribes the crash report to a session's notable sim events. */
  private recordEvents(sim: Sim): Array<() => void> {
    const ev = sim.events;
    const note = (type: string, text: string) => this.noteEvent(type, text);
    return [
      ev.on('message', (e) => note('message', e.text)),
      ev.on('subtitle', (e) => note('subtitle', `${e.speaker}: ${e.text}`)),
      ev.on('big', (e) => note('big', e.sub ? `${e.text} (${e.sub})` : e.text)),
      ev.on('wanted', (e) => note('wanted', `${e.previous} -> ${e.level}`)),
      ev.on('missionStarted', (e) => note('missionStarted', e.id)),
      ev.on('missionEnded', (e) => note('missionEnded', `${e.id} ${e.passed ? 'passed' : 'failed'}`)),
      ev.on('streetRunFinished', (e) => note('streetRunFinished', `${e.id} ${e.medal} ${e.time.toFixed(1)}s`)),
      ev.on('vehicleEnter', (e) => note('vehicleEnter', `${e.character.role} into ${e.vehicle.kind}${e.jacked ? ', jacked' : ''}`)),
      ev.on('vehicleExit', (e) => note('vehicleExit', `${e.character.role} out of ${e.vehicle.kind}`)),
      ev.on('characterKilled', (e) => note('characterKilled', `${e.victim.role} by ${e.killer?.role ?? 'nobody'}`)),
      ev.on('wasted', () => note('wasted', '')),
      ev.on('busted', () => note('busted', '')),
      ev.on('respawn', (e) => note('respawn', e.where)),
      ev.on('explosion', (e) => note('explosion', `at ${e.x.toFixed(0)}, ${e.z.toFixed(0)}, radius ${e.radius}`)),
    ];
  }

  get isCrashed(): boolean {
    return this.crashed;
  }

  // ---------------------------------------------------------------------------
  // WebGL context loss (driver reset, GPU switch, a background tab under memory pressure)

  /** True while the WebGL context is lost and the game waits for it to come back. */
  get contextLost(): boolean {
    return this.gfxLost;
  }

  private onContextLost(e: Event): void {
    // three already asks the browser to restore the context; asking twice is harmless.
    e.preventDefault();
    if (this.gfxLost || this.crashed) return;
    this.gfxLost = true;
    // Frees the mouse, mutes the world and leaves the pause menu under the overlay (step() is idle meanwhile).
    if (this.mode === 'game') this.pause();
    this.input.exitPointerLock();
    this.audio.setPaused(true);
    this.showGfxOverlay(false);
    if (this.gfxTimer !== null) clearTimeout(this.gfxTimer);
    this.gfxTimer = setTimeout(() => {
      this.gfxTimer = null;
      if (this.gfxLost) this.showGfxOverlay(true);
    }, GFX_RESTORE_TIMEOUT_MS);
  }

  private onContextRestored(): void {
    if (!this.gfxLost) return;
    this.gfxLost = false;
    if (this.gfxTimer !== null) clearTimeout(this.gfxTimer);
    this.gfxTimer = null;
    this.gfxOverlay?.remove();
    this.gfxOverlay = null;
    this.gfxFailed = false;
    if (this.crashed) return;
    // Back to a rendered, paused game (the renderer rebuilt its GPU state in its own handler).
    if (this.mode === 'game') {
      if (!this.menus.open) {
        this.suspendPlay();
        this.menus.showPause();
      }
    } else {
      // Just after QUIT TO TITLE the countdown in step() opens the stage instead, once the frozen voices have faded.
      this.openAudio();
    }
  }

  private showGfxOverlay(failed: boolean): void {
    this.gfxOverlay?.remove();
    this.gfxFailed = failed;
    const el = document.createElement('div');
    el.className = 'gfx-lost';
    const box = document.createElement('div');
    const text = document.createElement('p');
    text.textContent = failed ? 'Graphics could not be restored. Reload the page.' : 'Graphics reset - restoring...';
    box.append(text);
    let reload: HTMLElement | null = null;
    if (failed) {
      reload = document.createElement('button');
      reload.className = 'btn primary';
      reload.textContent = 'RELOAD';
      reload.addEventListener('click', () => location.reload());
      box.append(reload);
    }
    el.append(box);
    this.ui.appendChild(el);
    this.gfxOverlay = el;
    // Input stays attached (the context may yet come back): step() also reloads on confirm.
    if (reload) this.focusButton(reload);
  }
}

/** How long a lost WebGL context may take to come back before the player is told to reload. */
export const GFX_RESTORE_TIMEOUT_MS = 10_000;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Display facts for the Auto tier pick (CSS screen size, so a window opened small still counts the full screen). */
function displayInfo(): { devicePixelRatio: number; screenWidth: number; screenHeight: number } {
  const w = typeof window === 'undefined' ? undefined : (window as Partial<Window>);
  return {
    devicePixelRatio: w?.devicePixelRatio || 1,
    screenWidth: w?.screen?.width || w?.innerWidth || 0,
    screenHeight: w?.screen?.height || w?.innerHeight || 0,
  };
}

/**
 * Whether getting out of the vehicle now is for good, so that FIXMYRIDE, whose F gets the player out, could not put
 * things back: a bail at speed would kill him. Input then holds an F press back until the next key shows whether it
 * starts the code. A wrecked or sinking vehicle never holds it. Any other F acts at once, also in a taxi or vigilante
 * job's car, burning or not: the job waits for the code instead, the player out meanwhile (Activities.exitUndoable).
 */
function exitAtStake(sim: Sim): boolean {
  const p = sim.player;
  const v = p.vehicle;
  if (!v || sim.playerDown || !v.drivable || v.inWater) return false;
  return !sim.cheats.godMode && v.speed >= BAIL_SPEED && p.health <= BAIL_DAMAGE;
}

/** The player can be put back in a vehicle he just got out of: it still drives and its seat is free. */
function canReseat(v: Vehicle): boolean {
  return !v.removed && !v.destroyed && !v.inWater && v.driver === null;
}

/** The nearest intact car within 30 m that the player was the last to drive. */
function recentRide(sim: Sim): Vehicle | null {
  const p = sim.playerPos();
  let best: Vehicle | null = null;
  let bestD = 30;
  for (const v of sim.vehicles) {
    if (v.lastDriver !== sim.player || v.removed || v.destroyed) continue;
    const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
    if (d < bestD) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

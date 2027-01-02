// In-game heads-up display: status cluster, radar, messages and prompts.

import { STATIONS } from '../audio/radio';
import { dist2, formatMoney, formatTime, wrapAngle, type V2 } from '../core/math';
import { KeyLabels } from '../input/input';
import { getActivity } from '../sim/activities';
import { tramStatus } from '../sim/activities/skyTram';
import { ferryStatus } from '../sim/activities/coastalFerry';
import { flightStatus } from '../sim/activities/westwind';
import { BEACON_FAST, BEACONS, BERTH, FAST_BONUS } from '../sim/activities/beaconRun';
import type { DamageKind } from '../sim/combat';
import { COUNTY_ZONES } from '../sim/dispatch';
import { CEDAR_PIER, HARBOUR, NARROWS } from '../world/country/harbour';
import { GLASS_INLET, KILN_POINT, SLIPWAY } from '../world/country/inlet';
import { PILOT_ROCK } from '../world/country/pilotRock';
import { SOUTHBANK } from '../world/country/westCity';
import { FALLS_BRIDGE } from '../world/country/fallsWalk';
import { CROWN } from '../world/country/crown';
import { KESTREL, KESTREL_BRIDGE } from '../world/country/kestrel';
import { RAVEN } from '../world/country/raven';
import type { Character, LampSwitch, Vehicle } from '../sim/entities';
import { energyPercent, gritsClosed, LOW_ENERGY, rangeLabel, serviceStation, usesEnergy } from '../sim/energy';
import { nearestEnergy } from '../world/energy';
import './energy.css';
import type { BigStyle, SimEvents } from '../sim/events';
import { bankStatus } from '../sim/bank';
import { findEnterable } from '../sim/entry';
import { conversation } from '../sim/letters/conversation';
import { MAIL_COLOR, mailRoute } from '../sim/letters/trail';
import { trackedMail } from '../sim/letters/state';
import { EXPRESS } from '../sim/letters/journey';
import { lampDarkness, lampsLit } from '../sim/lamps';
import { CONTACTS, contactById, giverPlace } from '../sim/missions/contacts';
import type { MissionDef } from '../sim/missions/runner';
import { monorailRide, playerOf, type PlayerView, type ViewState } from '../sim/viewState';
import { isGun, WEAPONS, weaponIconOf, weaponKindOf, type WeaponId } from '../sim/specs';
import { formatRunTime } from '../sim/streetRuns';
import { exploration } from './exploration';
import { formatKeys, padGlyph, type InputDevice } from './glyphs';
import { blipOf, collectBlips, drawBlip, drawPoliceOverlay, drawRegattaCourse, gpsRoute, highlinePinY, MAP_SCALE, RADAR_SEA, waypointLevel, waypointReach, type Blip, type MapImage, type Waypoint } from './mapRender';
import { isTrailRace, TRAIL_RACES, trailGateRadius } from './trailRaces';
import { PLUNGE_NAME } from '../sim/activities/opalPlunge';

const WEST_COAST = new Set([HARBOUR, CEDAR_PIER, NARROWS, RAVEN, CROWN, FALLS_BRIDGE, KESTREL, KESTREL_BRIDGE, GLASS_INLET, KILN_POINT, SLIPWAY, SOUTHBANK, PILOT_ROCK]);

export function regionName(zone: string): string {
  return WEST_COAST.has(zone) ? 'WEST COAST' : COUNTY_ZONES.has(zone) ? 'PRAIRIES' : 'SAINT-AZUR';
}

const NAV_PATHS = {
  bearing: 'm12 3 8 17-8-5-8 5z',
  straight: 'M12 2 3 11h6v11h6V11h6z',
  left: 'M2 9 10 1v5h4a7 7 0 0 1 7 7v9h-6v-9a1 1 0 0 0-1-1h-4v5z',
  right: 'M22 9 14 1v5h-4a7 7 0 0 0-7 7v9h6v-9a1 1 0 0 1 1-1h4v5z',
  finish: 'M4 2h2v21H4zm3 1h5v5H7zm5 5h5v5h-5zm5-5h5v5h-5zM7 13h5v5H7zm10 0h5v5h-5z',
} as const;
const navIcon = (kind: keyof typeof NAV_PATHS) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + NAV_PATHS[kind] + '"/></svg>';

const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.2L12 18l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z"/></svg>';

// The five-speed gearbox exposes normalized revs, so the sweep shows a fraction of redline.
const REV_PATH = 'M5 66 Q23 9 77 9 H181';
const REV_SWEEP = `
  <svg class="rev-sweep" viewBox="0 0 184 70" aria-hidden="true" fill="none" stroke-width="8">
    <path d="${REV_PATH}" stroke="#0b161f" stroke-width="11"/>
    <path d="${REV_PATH}" pathLength="100" stroke="#697984" stroke-dasharray="2.6 0.9"/>
    <path d="M155 9 H181" stroke="#f25748" stroke-dasharray="5 2"/>
    <path d="${REV_PATH}" pathLength="100" stroke="currentColor" stroke-dasharray="100" data-el="revs"/>
  </svg>`;

interface BigMsg {
  text: string;
  sub: string;
  style: BigStyle;
  duration: number;
}

/*
 * What yields to what when several things want the screen, highest first. Each has its own place, so most of them
 * share the screen; where they meet, the lower one waits (and comes back) rather than being dropped:
 * 1. A mission's objective and its dialogue: the objective line keeps the bottom centre, a line of dialogue stands on top
 *    of it (restack), and a hint waits while a line is up. A title card (MISSION PASSED, WASTED) stands
 *    above them; where it meets the top-left column and fits nowhere else, the column waits under it (fitTitle).
 * 2. What the player can act on now: the prompt slot at the top left (a marker's prompt, the vehicle in reach, an offer
 *    card, else the job key's offer: "Press T to start a taxi job"), shown as soon as it applies, under the help box;
 *    and a message, which takes the help box at once. The job key's offer alone waits for a title card.
 * 3. A rule's one-time hint: queued (MAX_QUEUED_HINTS; a rule whose hint is refused asks again next frame) and shown in
 *    the help box when no message, hint or line of dialogue is up; dropped only once what it explains is over.
 * 4. Ambient text: the district's name, the vehicle's and the radio station's flash in their own corners and fade;
 *    the keys line fades once read.
 */

/** A message (sim or game news) shows at once; a hint (tutorial) waits for a quiet moment. */
export type HelpKind = 'message' | 'hint';

/** A tutorial hint or time-sensitive message (see Hud.help). */
export interface HintOptions {
  /** Names the hint while it waits or shows (see hintPending). */
  id: string;
  /** Called once it has been on screen for half its time: from then on it counts as read. */
  onRead?: () => void;
  /** Asked when its turn comes: a hint that no longer applies is dropped unread. */
  valid?: () => boolean;
}

interface HelpEntry {
  text: string;
  duration: number;
  kind: HelpKind;
  /** Whether the player was in a vehicle when it was raised (R and Space mean other things there). */
  inVehicle: boolean;
  hint?: HintOptions;
}

/** Hints waiting for the help box; more are refused. */
const MAX_QUEUED_HINTS = 3;
/** Seconds the help box stays empty before a queued hint takes it, so a new box reads as new. */
const HINT_GAP = 0.5;
/** How long the next-step line stays up. */
const NEXT_STEP_SECONDS = 8;
/** How long the district's name stays up at the top left once the player enters it (or the game starts). */
const DISTRICT_SECONDS = 5;
/** Fade edges use simulation time, so a pause also freezes the actual opacity. */
const FADE_EDGE_SECONDS = 0.5;
/** GPS route colours: the player's own waypoint, a mission or job objective. */
const ROUTE_WAYPOINT = '#c04fff';
const ROUTE_OBJECTIVE = '#ffd23d';

// What the DOM shows initially; bind() returns to these for every new session.
const initialShown = () => ({ money: -1, health: -1, armor: -1, weapon: '', ammo: '', clock: '', stars: -1, flash: false, status: '', zone: '' });
const initialTimers = () => ({ help: 0, subtitle: 0, zone: 0, radio: 0, delta: 0, hurt: 0, objective: 0, gate: 0, controls: 0, district: 0 });
/** How long the controls line stays up after getting in or out of a vehicle (or a new device or binding) before it fades. */
const CONTROLS_SECONDS = 8;
/** Elements shown with the 'show' class for a while. */
const TIMED = ['help', 'subtitle', 'objective', 'zone', 'radio', 'delta', 'big', 'place'];
/**
 * Pop-up messages ("Waypoint reached", "Autosaved"): at most MAX_TOASTS at once, stacked under the status cluster in the
 * same column (oldest on top, so the oldest leaves first and the rest move up), each up for TOAST_SECONDS and then
 * fading out over TOAST_FADE before it gives up its place. A fourth pushes the oldest out at once.
 */
const MAX_TOASTS = 3;
const TOAST_SECONDS = 2.5;
const TOAST_FADE = 0.25;
/** The gap (px) kept between the top-right column (the cluster and its toasts) and a title card or what stands below it. */
const COLUMN_GAP = 8;
/** A title card stays centred in the window while the band beside the column on both sides is at least this wide (px). */
const TITLE_MIN_BAND = 560;
/** Where a title card's slot starts, as a share of the window's height (style.css .big::before: 24vh). */
const TITLE_SLOT = 0.24;
/** The gap (px) under a title card, above a subtitle (style.css .big bottom). */
const TITLE_STACK_GAP = 12;

/** Where the GPS leads, in which colour, and by which junction if that is hardly longer (Objective.by). */
interface RouteGoal {
  x: number;
  z: number;
  color: string;
  letter?: string;
  by?: { x: number; z: number };
}

/**
 * The radar's GPS route as drawn this frame: from the player's position (x, z) on along `route`, without the points he
 * has already passed. The route is planned once a second from where he was then; at 30 m/s its start would trail 30 m
 * behind him. Its segment nearest to him (within the first ROUTE_TRIM_REACH m) is where he is: the line starts at him
 * and runs on from that segment's end.
 */
export function trimRoute(route: ReadonlyArray<{ x: number; z: number }>, x: number, z: number): Array<{ x: number; z: number }> {
  if (route.length < 2) return route.slice();
  let best = 0;
  let bestD = Infinity;
  let along = 0;
  for (let i = 0; i < route.length - 1 && along < ROUTE_TRIM_REACH; i++) {
    const a = route[i]!;
    const b = route[i + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
    const d = Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
    if (d < bestD - 1e-6) {
      bestD = d;
      best = i;
    }
    along += Math.sqrt(l2);
  }
  return [{ x, z }, ...route.slice(best + 1)];
}

/** The paper map and the radar measure the same road, including bends. */
export function routeMetres(route: readonly V2[]): number {
  let total = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!, b = route[i]!;
    total += dist2(a.x, a.z, b.x, b.z);
  }
  return total;
}

/** How far along the planned route (m) trimRoute looks for the player: well past a second's drive at top speed. */
const ROUTE_TRIM_REACH = 150;
/** Damage kinds that show the hitmarker when the player deals them. */
const WEAPON_HIT: Readonly<Record<DamageKind, boolean>> = { bullet: true, melee: true, explosion: true, vehicle: false, fall: false, fire: false, impact: false, drown: false };
/** Hitmarker display time (s) for a hit and for a kill; the kill colour keeps its own time, whatever hits follow. */
const HIT_TIME = 0.12;
const KILL_TIME = 0.25;
/** The subtitle's fade-out (style.css .subtitle transition, s): the title card stays above it until it is gone. */
const SUBTITLE_FADE = 0.25;
/** A line of dialogue stands this far (px) over the objective line, which keeps its place under it. */
const LINE_GAP = 8;
/** Seconds a showing hint may no longer apply (out of the car, health back, wasted) before it is taken off: passing states (getting in) keep it. */
const HINT_STALE = 0.4;
/** The radar's drawing size (px): its backing store follows its CSS size and the device pixel ratio, scaled from this. */
const RADAR_SIZE = 220;
/** Damage-direction arcs: how many at once, how long one fades (s), and within what angle a new hit refreshes an arc already up. */
const ARCS = 4;
const ARC_TIME = 1;
const ARC_MERGE = 0.35;

export class Hud {
  readonly root: HTMLDivElement;
  mapMist = true;
  private readonly el: Record<string, HTMLElement> = {};
  private readonly radar: HTMLCanvasElement;
  private readonly radarCtx: CanvasRenderingContext2D;
  private shown = initialShown();
  private timers = initialTimers();
  private bigQueue: BigMsg[] = [];
  private bigCur: BigMsg | null = null;
  private bigInVehicle = false;
  private bigTimer = 0;
  private moneyDelta = 0;
  private unsub: Array<() => void> = [];
  private route: Array<{ x: number; z: number }> = [];
  /** The route as the radar drew it last (trimRoute). */
  private routeShown: Array<{ x: number; z: number }> = [];
  private routeTimer = 0;
  /** The toasts up (oldest first) and the seconds each has left; under 0 it is fading out (TOAST_FADE). */
  private toasts: Array<{ text: string; t: number }> = [];
  /**
   * The vehicle the player is in (id, -1: none) and where its headlight switch stood at the last frame: a toast when that
   * moves, not on getting into another, whose name flashes instead.
   */
  private switchCar = -1;
  private energyUntil = 0;
  private lastEnergy = 0;
  private energyWarning?: string;
  private switchState: LampSwitch = 'auto';
  /** The title card's side padding as last written ('left right', '' for none) and its top ('' for its own; see fitTitle). */
  private titleClear = '';
  private titleTop = '';
  private lastHealth = 100;
  private fade: { startedAt: number; duration: number } | null = null;
  /** Hitmarker: seconds it stays up, seconds the kill colour has left, and the sim frame of the hits it shows (a shotgun's pellets are one hit). */
  private hitTimer = 0;
  private killTimer = 0;
  private hitFrame = -1;
  /** Seconds a subtitle that went has left to fade out. */
  private subtitleFade = 0;
  /** The objective line as last seen on screen ('' when it is not): the line of dialogue stands over it. */
  private objectiveSeen = '';
  /**
   * The subtitle at the bottom centre changed, and the window size it was last measured at, for the title card to stay
   * above it (see restack); stackTop is its top edge above the bottom of the window as measured (px, 0: none up).
   */
  private stackDirty = true;
  private stackW = 0;
  private stackH = 0;
  private stackTop = 0;
  /** Damage-direction arcs: seconds left and the world bearing (heading) of where the hit came from. */
  private readonly arcs: Array<{ el: HTMLElement; t: number; bearing: number }> = [];
  /** Police: seconds the dispatch line stays up, and the evade bar as last written ('' = hidden). */
  private scannerTimer = 0;
  private shownEvade = '';
  private pin: Waypoint | null = null;

  get waypoint(): Waypoint | null {
    return this.pin;
  }

  set waypoint(p: V2 | null) {
    const levelY = p && this.sim ? highlinePinY(this.sim.world, this.me(this.sim), p) : null;
    this.pin = p && levelY !== null ? { ...p, levelY } : p;
  }

  /**
   * A menu covers the game. Only multiplayer updates the HUD under one (its world goes on); the controls line's time
   * holds there, as it does in single player, so keys rebound in the menu are still up to read on getting back.
   */
  menuOpen = false;
  /** The contact a phone call routed the GPS to (their offer comes first while they have one); null: the first offer. */
  routeContact: string | null = null;
  visible = true;
  /** Device of the last input (Game writes it every frame); keys in HUD text are drawn for it. */
  device: InputDevice = 'kb';
  /** The driver's own gauges are in frame and large enough to read. */
  dashboard = false;
  private sim: ViewState | null = null;
  /** Id of the player slot this HUD shows; player-scoped events about others are ignored. */
  private localPlayerId = 0;
  private chartTimer = 0;
  /**
   * What the help box shows, for how long it has, and (for a hint) whether it counts as read yet and for how long it
   * has no longer applied.
   */
  private helpCur: (HelpEntry & { shown: number; read: boolean; stale: number }) | null = null;
  /** Device and keymap version the help box and the big message's sub-line were drawn for (see labelsFor). */
  private helpLabels = '';
  private bigLabels = '';
  private hintQueue: HelpEntry[] = [];
  private hintGap = 0;
  /** showNextStep() was called; the line appears once no big title card is up. */
  private nextPending = false;
  /** Markup last written to the prompt (rewritten only when it changes). */
  private promptHtml = '';
  /** Colour and waypoint the GPS route was planned for; a change re-plans it at once. */
  private routeColor = '';
  private routeWaypoint: { x: number; z: number } | null = null;
  /** A side job (taxi, vigilante, rampage) was running last frame: one starting clears the waypoint, as a mission does. */
  private jobRunning = false;
  /** Window size and pixel ratio the radar's backing store was sized for, and its scale from RADAR_SIZE. */
  private radarFit = '';
  private radarScale = 1;
  /** Side-job objectives keep their last announced step visible until the job ends. */
  private activityObjective = '';
  private controlMode = '';
  /** The controls line as last written: its mode (controlMode) and whether he was swimming. */
  private controlLine = '';
  private navigationText = '';

  constructor(parent: HTMLElement, private readonly map: MapImage, private readonly keys = new KeyLabels()) {
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="letterbox"><i></i><i></i></div>
      <div class="vignette" data-el="vignette"></div>
      <div class="district" data-el="place"><span data-el="region"></span><b data-el="district"></b></div>
      <div class="hud-right" data-el="column">
      <div class="hud-tr">
        <div class="hud-row">
          <div class="weapon" data-el="weapon"><span data-el="wicon"></span><span class="ammo" data-el="ammo"></span></div>
          <div class="wallet"><div class="clock" data-el="clock">00:00</div><div class="money" data-el="money">$0</div></div>
        </div>
        <div class="bars"><div class="bar health" data-el="hbar"><i data-el="health"></i></div><div class="bar armor" data-el="abar"><i data-el="armor"></i></div></div>
        <div class="money-delta" data-el="delta"></div>
        <div class="stars hidden" data-el="stars">${STAR.repeat(5)}</div>
        <div class="status hidden" data-el="status"></div>
        <div class="evade hidden" data-el="evade"><i data-el="evadeFill"></i></div>
      </div>
      <div class="scanner" data-el="scanner"><span>DISPATCH</span><b data-el="scannerText"></b></div>
      <div class="toasts"><div class="toast-prev" data-el="toast2"></div><div class="toast-prev" data-el="toast1"></div><div class="toast" data-el="toast"></div></div>
      </div>
      <div class="radar"><canvas width="220" height="220" data-el="radar"></canvas></div>
      <div class="navigation hidden" data-el="navigation">
        <span class="nav-arrow" data-el="navArrow">${navIcon('bearing')}</span>
        <div class="nav-copy"><span data-el="navLabel">NEXT STOP</span><b data-el="navName"></b><small class="nav-detail hidden" data-el="navDetail"></small></div>
        <strong data-el="navDistance"></strong>
      </div>
      <div class="drive-panel hidden" data-el="drive">
        ${REV_SWEEP}
        <div class="drive-speed">
          <strong data-el="speed">000</strong>
          <div class="transmission"><b data-el="gear"></b><span>KM/H</span></div>
        </div>
        <div class="drive-energy" data-el="energy" role="meter" aria-valuemin="0" aria-valuemax="100">
          <div class="energy-readout">
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <path class="pump" d="M2 18h11M4 18V4q0-2 2-2h5q1 0 1 1v15M4 9h8m0 2h1q2 0 2 2v2a1.5 1.5 0 0 0 3 0V7l-3-3m3 5h-2V6"/>
              <path class="battery" d="M9 2H3v16h6m4-15L8 11h4l-2 6 7-10h-5z"/>
            </svg>
            <b data-el="energyPercent"></b><small data-el="energyRange"></small>
          </div>
          <div class="energy-track"><i data-el="energyFill"></i></div>
        </div>
        <div class="drive-condition">
          <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M12 2a5 5 0 0 0-3 6l-7 7 3 3 7-7a5 5 0 0 0 6-6l-3 3-3-3 3-3z"/></svg>
          <span data-el="conditionLabel">CONDITION</span><b data-el="condition"></b>
        </div>
        <div class="drive-meter"><i data-el="conditionFill"></i></div>
      </div>
      <div class="quick-controls" data-el="quickControls"></div>
      <div class="hud-left" data-el="left"><div class="help" data-el="help"></div><div class="prompt hidden" data-el="prompt"></div></div>
      <div class="radio" data-el="radio"></div>
      <div class="subtitle" data-el="subtitle"></div>
      <div class="objective" data-el="objective"></div>
      <div class="big" data-el="big"><div class="t" data-el="bigT"></div><div class="s" data-el="bigS"></div></div>
      <div class="zone" data-el="zone"></div>
      <div class="crosshair" data-el="cross"><i></i></div>
      <div class="hitmarker" data-el="hitmarker"><b></b><b></b><b></b><b></b></div>
      <div class="dmg-dirs">${Array.from({ length: ARCS }, (_, i) => `<div class="dmg-dir" data-el="dmg${i}"></div>`).join('')}</div>
      <div class="fade" data-el="fade"></div>
    `;
    parent.appendChild(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-el]').forEach((e) => {
      this.el[e.dataset.el!] = e;
    });
    for (let i = 0; i < ARCS; i++) this.arcs.push({ el: this.el[`dmg${i}`]!, t: 0, bearing: 0 });
    this.radar = this.el.radar as HTMLCanvasElement;
    this.radarCtx = this.radar.getContext('2d')!;
  }

  private me(sim: ViewState): PlayerView {
    return playerOf(sim, this.localPlayerId);
  }

  /** An event about the local player; one without a playerId is about slot 0. */
  private mine(e: { playerId?: number }): boolean {
    return (e.playerId ?? 0) === this.localPlayerId;
  }

  /** The local player's character, once the HUD is bound. */
  private localCharacter(): Character | null {
    return this.sim ? this.me(this.sim).character : null;
  }

  bind(sim: ViewState, localPlayerId = 0): void {
    for (const u of this.unsub) u();
    this.unsub = [];
    this.sim = sim;
    this.localPlayerId = localPlayerId;
    this.chartTimer = 0;
    this.reset(sim);
    const ev = sim.events;
    // A finished mission's or rampage's last objective must not linger next to its PASSED / FAILED.
    const clearObjective = () => {
      this.activityObjective = '';
      this.timers.objective = 0;
      this.el.objective!.classList.remove('show');
    };
    this.unsub.push(
      ev.on('message', (e) => {
        if (!this.mine(e)) return;
        const job = sim.activities.job;
        // Checkpoint sound + the gate pulse confirm progress; the navigation
        // card already names the next turn, so don't repeat it in the help box.
        if (job?.kind === 'streetRun' && job.stage === 'racing' && /^CHECKPOINT \d+\//.test(e.text)) return;
        // A message is text, and the help box takes HTML (the hints' keycaps): a multiplayer server's "X killed you."
        // carries a name its player chose, which must not be read as markup.
        this.help(escapeHtml(e.text), e.duration);
      }),
      ev.on('subtitle', (e) => {
        if (!this.mine(e)) return;
        const sub = this.el.subtitle!;
        // An empty line (a skipped one, or one a failure cut short) only takes the last line off: it fades out as it was.
        if (!e.text) {
          this.timers.subtitle = 0;
          sub.classList.remove('show');
          return;
        }
        sub.innerHTML = `<b>${escapeHtml(e.speaker)}:</b> ${escapeHtml(e.text)}`;
        sub.classList.add('show');
        this.timers.subtitle = e.duration;
        this.subtitleFade = SUBTITLE_FADE;
        this.stackDirty = true;
        // Dialogue takes the stage: a hint not read yet steps back and returns after it.
        if (this.helpCur?.kind === 'hint' && !this.helpCur.read) this.interruptHint();
      }),
      ev.on('objective', (e) => {
        if (!this.mine(e)) return;
        this.activityObjective = e.text;
        this.el.objective!.classList.remove('next');
        const job = sim.activities.job;
        if ((job?.kind === 'streetRun' || isTrailRace(job)) && job.stage === 'racing') {
          this.timers.objective = 0;
          this.el.objective!.classList.remove('show');
          return;
        }
        // An empty objective (one just reached) leaves at once instead of lingering under the dialogue.
        if (!e.text) {
          clearObjective();
          return;
        }
        this.el.objective!.textContent = e.text;
        this.el.objective!.classList.add('show');
        this.timers.objective = 7;
      }),
      ev.on('big', (e) => {
        if (!this.mine(e)) return;
        // Wasted / busted replace everything immediately.
        if (e.style === 'wasted' || e.style === 'busted') {
          this.bigQueue = [];
          this.showBig(e);
        } else this.bigQueue.push(e);
      }),
      // Countdown beats are tied to simulation time. They replace a title immediately;
      // queuing them behind that title would say GO after the car was already released.
      ev.on('streetRunCountdown', (e) => {
        if (!this.mine(e)) return;
        const j = sim.activities.job;
        this.bigQueue = [];
        const sub = j?.kind === 'opalPlunge' ? PLUNGE_NAME.toUpperCase() : j?.kind === 'streetRun' ? j.course.name : (j && getActivity(j.kind)?.site?.name.toUpperCase()) ?? 'STREET RUN';
        this.showBig({ text: e.count === 0 ? 'GO' : String(e.count), sub, style: 'info', duration: e.count === 0 ? 1.1 : 1.2 });
        this.el.big!.classList.add('countdown');
      }),
      ev.on('streetRunCheckpoint', (e) => {
        if (this.mine(e) && e.index < e.total) {
          this.timers.gate = 0.65;
          this.routeTimer = 0;
        }
      }),
      ev.on('streetRunFinished', (e) => {
        if (!this.mine(e)) return;
        const text = `${e.medal.toUpperCase()} FINISH`;
        const course = sim.activities.streetRunCourses().find((c) => c.id === e.id);
        this.bigQueue = this.bigQueue.filter((m) => m.text !== text);
        this.showBig({ text, sub: '', style: 'passed', duration: 6 });
        this.el.big!.classList.add('run-result', e.medal);
        // A medal already paid for earns nothing again: the line then names no prize rather than $0.
        const meta = [escapeHtml(course?.name ?? 'Street run'), ...(e.reward > 0 ? [formatMoney(e.reward)] : []), ...(e.personalBest ? ['NEW PERSONAL BEST'] : [])].join(' · ');
        this.el.bigS!.innerHTML = `<strong class="result-clock">${formatRunTime(e.time)}</strong><span class="result-meta">${meta}</span>`;
      }),
      // A mission starting (a retry above all) makes any MISSION FAILED still up or waiting old news.
      ev.on('missionStarted', (e) => {
        if (!this.mine(e)) return;
        this.routeContact = null;
        this.bigQueue = this.bigQueue.filter((m) => m.style !== 'failed');
        if (this.bigCur?.style === 'failed') {
          this.bigCur = null;
          this.bigTimer = 0;
          this.el.big!.classList.remove('show');
        }
      }),
      ev.on('money', (e) => {
        if (!this.mine(e)) return;
        this.moneyDelta += e.amount;
        this.timers.delta = 2.5;
      }),
      ev.on('fade', (e) => {
        if (!this.mine(e)) return;
        this.fade = { startedAt: sim.time, duration: Math.max(FADE_EDGE_SECONDS * 2, e.duration) };
        this.el.fade!.style.opacity = '0';
        this.el.fade!.classList.add('on');
      }),
      ev.on('respawn', (e) => {
        if (!this.mine(e)) return;
        this.lastHealth = this.me(sim).character.health;
        // On his feet again at the hospital or the station: the keys come up again.
        this.controlMode = '';
        this.controlLine = '';
      }),
      ev.on('missionEnded', (e) => this.mine(e) && clearObjective()),
      ev.on('activityEnded', (e) => {
        if (!this.mine(e)) return;
        clearObjective();
        if (this.bigCur && this.el.big!.classList.contains('countdown')) {
          this.bigCur = null;
          this.el.big!.classList.remove('show', 'countdown');
        }
      }),
      ev.on('damage', (e) => this.onDamage(e)),
    );
    // Police radio on its own line: the subtitle belongs to the story.
    this.unsub.push(ev.on('dispatch', (e) => this.mine(e) && this.showScanner(e.text)));
  }

  private showScanner(text: string): void {
    this.el.scannerText!.textContent = text;
    this.el.scanner!.classList.add('show');
    this.scannerTimer = 4.5;
  }

  /**
   * The dispatch line's timer, and the evade bar: how close the player is to losing the stars, while they
   * flash (not while a mission pins them, as nothing can lose those).
   */
  private updatePolice(dt: number, sim: ViewState): void {
    if (this.scannerTimer > 0) {
      this.scannerTimer -= dt;
      if (this.scannerTimer <= 0) this.el.scanner!.classList.remove('show');
    }
    const w = this.me(sim).wanted;
    const evade = w.level > 0 && w.searching && w.floor === 0 ? `${(w.evadeProgress() * 100).toFixed(1)}%` : '';
    if (evade !== this.shownEvade) {
      this.el.evade!.classList.toggle('hidden', !evade);
      if (evade) this.el.evadeFill!.style.width = evade;
      this.shownEvade = evade;
    }
  }

  /** Hitmarkers for the player's hits; a damage-direction arc for hits on him that came from somewhere. */
  private onDamage(e: SimEvents['damage']): void {
    const local = this.localCharacter();
    if (e.attacker && e.attacker === local && !e.victim.isPlayer) {
      // Weapon feedback: bullets, fists and explosions, not people run over.
      if (!WEAPON_HIT[e.kind]) return;
      const el = this.el.hitmarker!;
      const frame = this.sim?.frame ?? -1;
      if (frame !== this.hitFrame || this.hitTimer <= 0) {
        // A new hit: the marker pops again (so the hits of a burst can be told apart), in that hit's colour.
        this.hitFrame = frame;
        el.classList.remove('show', 'head');
        void el.offsetWidth;
        el.classList.add('show');
      }
      // The hits of one frame (a shotgun's pellets) show the strongest of them: gold if one was a headshot.
      if (e.zone === 'head') el.classList.add('head');
      // A kill shows red for its own time, whatever hits follow.
      if (e.killed) {
        this.killTimer = KILL_TIME;
        el.classList.add('kill');
      }
      this.hitTimer = Math.max(this.hitTimer, e.killed ? KILL_TIME : HIT_TIME);
    } else if (e.victim === local && (e.dirX !== 0 || e.dirZ !== 0)) {
      // The hit travels along (dirX, dirZ): it came from the opposite way.
      const bearing = Math.atan2(-e.dirX, -e.dirZ);
      let arc = this.arcs.find((a) => a.t > 0 && Math.abs(wrapAngle(a.bearing - bearing)) < ARC_MERGE);
      if (!arc) arc = this.arcs.reduce((a, b) => (b.t < a.t ? b : a));
      arc.t = ARC_TIME;
      arc.bearing = bearing;
      arc.el.classList.add('show');
    }
  }

  /** Fades the hitmarker and the damage arcs; an arc points where its hit came from as the camera turns. */
  private updateHitFeedback(dt: number, camYaw: number): void {
    if (this.killTimer > 0) {
      this.killTimer -= dt;
      if (this.killTimer <= 0) this.el.hitmarker!.classList.remove('kill');
    }
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      if (this.hitTimer <= 0) this.el.hitmarker!.classList.remove('show', 'kill', 'head');
    }
    for (const a of this.arcs) {
      if (a.t <= 0) continue;
      a.t -= dt;
      if (a.t <= 0) {
        a.el.classList.remove('show');
        a.el.style.opacity = '0';
        continue;
      }
      // The bearing relative to the view is positive to the left (headings turn anticlockwise),
      // and CSS rotates clockwise from the top of the screen.
      const deg = (((-wrapAngle(a.bearing - camYaw) * 180) / Math.PI) % 360 + 360) % 360;
      a.el.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      a.el.style.opacity = (a.t / ARC_TIME).toFixed(3);
    }
  }

  /** Clears everything the previous session left on screen (the HUD is reused across games). */
  private reset(sim: ViewState): void {
    this.shown = initialShown();
    this.timers = initialTimers();
    this.bigQueue = [];
    this.bigCur = null;
    this.bigTimer = 0;
    this.moneyDelta = 0;
    this.route = [];
    this.routeShown = [];
    this.routeTimer = 0;
    this.toasts = [];
    this.renderToasts(false);
    this.switchCar = -1;
    this.energyWarning = undefined;
    this.energyUntil = 0;
    this.lastEnergy = 0;
    this.setTitleClear('');
    this.lastHealth = this.me(sim).character.health;
    this.waypoint = null;
    this.routeContact = null;
    this.helpCur = null;
    this.hintQueue = [];
    this.hintGap = 0;
    this.nextPending = false;
    this.promptHtml = '';
    this.routeColor = '';
    this.routeWaypoint = null;
    this.jobRunning = sim.activities.busy;
    this.menuOpen = false;
    this.activityObjective = '';
    this.controlMode = '';
    this.controlLine = '';
    this.navigationText = '';
    this.el.drive!.classList.add('hidden');
    this.el.navigation!.classList.add('hidden');
    this.el.help!.classList.remove('hint');
    this.el.objective!.classList.remove('next');
    this.el.prompt!.classList.remove('card', ...CONTACTS.map((c) => c.cssClass));
    this.fade = null;
    const el = this.el;
    for (const k of TIMED) el[k]!.classList.remove('show');
    el.fade!.classList.remove('on');
    el.fade!.style.opacity = '0';
    el.money!.classList.remove('pop');
    // update() only writes these when they change, and '' is also a valid new-session value.
    el.ammo!.textContent = '';
    el.status!.textContent = '';
    el.status!.classList.add('hidden');
    this.hitTimer = 0;
    this.killTimer = 0;
    this.hitFrame = -1;
    el.hitmarker!.classList.remove('show', 'kill', 'head');
    this.subtitleFade = 0;
    this.stackDirty = true;
    this.setTitleTop('', false);
    for (const a of this.arcs) {
      a.t = 0;
      a.el.classList.remove('show');
      a.el.style.opacity = '0';
    }
    this.scannerTimer = 0;
    this.shownEvade = '';
    el.scanner!.classList.remove('show');
    el.evade!.classList.add('hidden');
  }

  /**
   * Shows text in the help box. Keys are named by their QWERTY binding ('Press E', <kbd>E</kbd>)
   * and drawn for the active device. A message shows at once and cuts a hint short; a hint never
   * covers a message and does not appear while a subtitle is up: it waits in a queue of at most
   * MAX_QUEUED_HINTS. Returns false when a hint was refused because that queue is full.
   */
  help(text: string, duration = 4, kind: HelpKind = 'message', hint?: HintOptions): boolean {
    const entry: HelpEntry = { text, duration, kind, inVehicle: !!this.localCharacter()?.vehicle, hint };
    if (kind === 'hint') {
      if (this.helpCur || this.hintGap > 0 || this.timers.subtitle > 0 || this.hintQueue.length > 0) {
        if (this.hintQueue.length >= MAX_QUEUED_HINTS) return false;
        this.hintQueue.push(entry);
        return true;
      }
    } else this.interruptHint();
    this.showHelp(entry);
    return true;
  }

  /** Whether the hint with this id waits in the queue or is on screen. */
  hintPending(id: string): boolean {
    return this.helpCur?.hint?.id === id || this.hintQueue.some((e) => e.hint?.id === id);
  }

  /** Drops the queued hints and takes a showing one off (tutorial hints were switched off). */
  clearHints(): void {
    this.hintQueue = [];
    if (this.helpCur?.kind !== 'hint') return;
    this.helpCur = null;
    this.timers.help = 0;
    this.el.help!.classList.remove('show');
  }

  /** Takes a showing hint off the screen; one not read yet goes back to the front of the queue. */
  private interruptHint(): void {
    const cur = this.helpCur;
    if (cur?.kind !== 'hint') return;
    if (!cur.read && this.hintQueue.length < MAX_QUEUED_HINTS) this.hintQueue.unshift({ text: cur.text, duration: cur.duration, kind: 'hint', inVehicle: cur.inVehicle, hint: cur.hint });
    this.helpCur = null;
    this.timers.help = 0;
    this.el.help!.classList.remove('show');
    this.hintGap = HINT_GAP;
  }

  private showHelp(e: HelpEntry): void {
    this.helpCur = { ...e, shown: 0, read: false, stale: 0 };
    this.timers.help = e.duration;
    this.hintGap = 0;
    this.el.help!.classList.toggle('hint', e.kind === 'hint');
    this.renderHelp();
    this.el.help!.classList.add('show');
  }

  private renderHelp(): void {
    const cur = this.helpCur;
    if (!cur) return;
    this.helpLabels = this.labelsFor();
    this.el.help!.innerHTML = formatKeys(cur.text, this.device, { labels: this.keys, inVehicle: cur.inVehicle });
  }

  /** What key glyphs drawn now depend on: the device and the bindings. Text drawn for another value is stale. */
  private labelsFor(): string {
    return `${this.device}:${this.keys.keymap.version}`;
  }

  /** Expires the help box, redraws it for a new device and lets the next queued hint in. */
  private updateHelp(dt: number): void {
    const cur = this.helpCur;
    if (cur && this.timers.help > 0) {
      // Not while the column has stepped aside: a hint nobody sees is not read.
      if (!this.el.left!.classList.contains('yield')) cur.shown += dt;
      // A hint whose situation is over (out of the car, the health back, wasted) goes, and unless it was read already it
      // can come back when it applies again.
      if (cur.hint?.valid) {
        cur.stale = cur.hint.valid() ? 0 : cur.stale + dt;
        if (cur.stale >= HINT_STALE) {
          this.helpCur = null;
          this.timers.help = 0;
          this.el.help!.classList.remove('show');
          this.hintGap = HINT_GAP;
          return;
        }
      }
      // Never while it no longer applies: a hint taken off in that grace (the situation over just before half its time,
      // the low-health hint under WASTED) goes unread, and its rule can raise it again in the right situation.
      if (cur.kind === 'hint' && !cur.read && cur.stale === 0 && cur.shown >= cur.duration / 2) this.markRead(cur);
      if (this.helpLabels !== this.labelsFor()) this.renderHelp();
      return;
    }
    if (cur) {
      if (cur.kind === 'hint' && !cur.read && cur.stale === 0) this.markRead(cur);
      this.helpCur = null;
      this.el.help!.classList.remove('show');
      this.hintGap = HINT_GAP;
    }
    if (this.hintGap > 0) {
      this.hintGap -= dt;
      return;
    }
    if (this.timers.subtitle > 0) return;
    while (this.hintQueue.length > 0) {
      const next = this.hintQueue.shift()!;
      // Waited too long: what it explains is over (the stars are gone, the health is back).
      if (next.hint?.valid && !next.hint.valid()) continue;
      this.showHelp(next);
      return;
    }
  }

  private markRead(cur: { read: boolean; hint?: HintOptions }): void {
    cur.read = true;
    cur.hint?.onRead?.();
  }

  /**
   * Takes the subtitle off when its time is up.
   */
  private updateSubtitle(dt: number): void {
    if (this.timers.subtitle > 0) return;
    this.el.subtitle!.classList.remove('show');
    if (this.subtitleFade <= 0) return;
    this.subtitleFade -= dt;
    if (this.subtitleFade <= 0) this.stackDirty = true;
  }

  /** The objective line is on screen. */
  private objectiveShown(): boolean {
    return this.el.objective!.classList.contains('show');
  }

  /**
   * Keeps a subtitle at the bottom centre (up or fading out) above the objective line (--line-rise), where the two would
   * meet, and the title card above the subtitle, whose top edge a long line, a narrow column or a short window raise. style.css places the card by --stack-top, that edge above the bottom of the window.
   * Measured only when a line changes, or the window does.
   */
  private restack(): void {
    this.stackDirty = false;
    if (typeof window === 'undefined') return;
    const h = window.innerHeight;
    this.stackW = window.innerWidth;
    this.stackH = h;
    let top = 0;
    let rise = 0;
    if (this.timers.subtitle > 0 || this.subtitleFade > 0) {
      this.root.style.setProperty('--line-rise', '0px');
      const box = this.el.subtitle!.getBoundingClientRect();
      if (h > 0 && box.height > 0) {
        if (this.objectiveSeen && !this.root.classList.contains('scene')) {
          const o = this.el.objective!.getBoundingClientRect();
          if (o.height > 0 && box.top < o.top + o.height && box.top + box.height > o.top - LINE_GAP) rise = Math.ceil(box.top + box.height - o.top) + LINE_GAP;
        }
        top = Math.max(0, Math.round(h - box.top) + rise);
      }
    }
    this.root.style.setProperty('--line-rise', `${rise}px`);
    this.stackTop = top;
    this.root.style.setProperty('--stack-top', `${top}px`);
  }

  /** Raises a pop-up message under the status cluster (see MAX_TOASTS); the same one again just stays up longer. */
  toast(text: string): void {
    const last = this.toasts[this.toasts.length - 1];
    if (last && last.text === text) {
      last.t = TOAST_SECONDS;
      this.renderToasts(false);
      return;
    }
    this.toasts.push({ text, t: TOAST_SECONDS });
    while (this.toasts.length > MAX_TOASTS) this.toasts.shift();
    this.renderToasts(true);
  }

  /**
   * Writes the toasts into their three slots, the newest in the bottom one (data-el toast), the others above it in
   * order; an empty slot is not laid out, so the stack closes up. `fresh`: the newest just arrived (it pops in).
   */
  private renderToasts(fresh: boolean): void {
    const slots = [this.el.toast2!, this.el.toast1!, this.el.toast!];
    const n = this.toasts.length;
    slots.forEach((e, k) => {
      const item = this.toasts[n - slots.length + k];
      if (!item) {
        e.classList.remove('show', 'leaving');
        return;
      }
      if (e.textContent !== item.text) e.textContent = item.text;
      e.classList.add('show');
      e.classList.toggle('leaving', item.t <= 0);
    });
    if (fresh) {
      const e = this.el.toast!;
      e.classList.remove('enter');
      void e.offsetWidth;
      e.classList.add('enter');
    }
  }

  /** Counts the toasts down, takes off those faded out, and keeps the stack clear of what stands below it. */
  private updateToasts(dt: number): void {
    if (this.toasts.length === 0) return;
    let changed = false;
    for (const t of this.toasts) {
      const was = t.t > 0;
      t.t -= dt;
      if (was && t.t <= 0) changed = true;
    }
    while (this.toasts.length > 0 && this.toasts[0]!.t <= -TOAST_FADE) {
      this.toasts.shift();
      changed = true;
    }
    if (changed) this.renderToasts(false);
    this.fitToasts();
  }

  /**
   * In a short window the column can reach down to what stands at the bottom right (the vehicle panel, the zone or
   * vehicle name, the controls line): the oldest toasts then go early, so the stack never runs into them.
   */
  private fitToasts(): void {
    if (this.toasts.length < 2) return;
    const col = this.el.column!.getBoundingClientRect();
    if (!(col.height > 0)) return;
    const below = [this.el.drive!, this.el.zone!, this.el.quickControls!];
    let limit = Infinity;
    for (const e of below) {
      // Not shown: the zone or vehicle name between flashes, the controls line faded out.
      if (e.classList.contains('hidden') || (e === this.el.zone && !e.classList.contains('show')) || (e === this.el.quickControls && e.classList.contains('faded'))) continue;
      const r = e.getBoundingClientRect();
      // Only what lies under the column, side by side with it.
      if (!(r.height > 0) || r.top <= col.top || r.left >= col.left + col.width || r.left + r.width <= col.left) continue;
      limit = Math.min(limit, r.top - COLUMN_GAP);
    }
    while (this.toasts.length > 1 && col.top + this.el.column!.getBoundingClientRect().height > limit) {
      this.toasts.shift();
      this.renderToasts(false);
    }
  }

  /**
   * A title card stands centred across the window in the slot style.css gives it (.big::before: 24% down, above the
   * player's head, which is at about 43% at either camera distance), unless one of the two columns at the top reaches
   * down beside it:
   * - the top-right column (the cluster, the dispatch line, which may reach further left than the cluster, and the
   *   toasts): the card keeps to the band clear of it, centred still while the band either side is wide enough
   *   (TITLE_MIN_BAND), otherwise in the part of the window left of it;
   * - the top-left column (a message, the prompt or an offer card): the card keeps to a band clear of both columns,
   *   centred if the title fits in it, else in the band between them; if the title does not fit beside the column it
   *   goes below it (--title-top) where it still fits above a subtitle, and if not even there the column steps aside
   *   ('yield') while the card is up.
   * Every choice is made against the slot the card has without them and the title's width on one line, so none of them
   * undoes itself the next frame. style.css pads the card by --title-left and --title-clear.
   */
  private fitTitle(): void {
    // A card fading out keeps its place: the next one is measured on its first frame. The column it hid comes back.
    if (!this.bigCur) {
      this.setTitleTop('', false);
      return;
    }
    // In the corner (a scene's title, .aside) it needs no band: the column stands under it (style.css).
    if (this.el.big!.classList.contains('aside')) {
      this.setTitleClear('');
      this.setTitleTop('', false);
      return;
    }
    let col = this.el.column!.getBoundingClientRect();
    if (this.el.scanner!.classList.contains('show')) {
      const sc = this.el.scanner!.getBoundingClientRect();
      if (sc.height > 0 && sc.left < col.left) col = { left: sc.left, top: col.top, width: col.left + col.width - sc.left, height: col.height } as DOMRect;
    }
    const t = this.el.bigT!.getBoundingClientRect();
    const s = this.el.bigS!.getBoundingClientRect();
    const left = this.el.left!.getBoundingClientRect();
    const root = this.root.getBoundingClientRect();
    const w = root.width;
    const h = root.height;
    if (!(t.height > 0 && w > 0 && h > 0)) return;
    const block = (s.height > 0 ? s.top + s.height : t.top + t.height) - t.top;
    const floor = h - this.stackTop - TITLE_STACK_GAP;
    const slot = Math.max(64, Math.min(TITLE_SLOT * h, h - 290, floor - block));
    const right = col.height > 0 && col.top + col.height + COLUMN_GAP > slot ? Math.max(0, Math.ceil(root.left + w - col.left + COLUMN_GAP)) : 0;
    const below = left.top + left.height + COLUMN_GAP;
    const leftPad = left.height > 0 && below > slot ? Math.max(0, Math.ceil(left.left + left.width + COLUMN_GAP - root.left)) : 0;
    const besideRight = !right ? '' : w - 2 * right >= TITLE_MIN_BAND ? `${right}px ${right}px` : `0px ${right}px`;
    let clear = besideRight;
    let top = '';
    let step = false;
    if (leftPad) {
      const both = Math.max(leftPad, right);
      if (w - 2 * both >= Math.max(t.width, TITLE_MIN_BAND)) clear = `${both}px ${both}px`;
      else if (w - leftPad - right >= t.width) clear = `${leftPad}px ${right}px`;
      else if (below + block <= floor) top = `${Math.ceil(below)}px`;
      else step = true;
    }
    this.setTitleClear(clear);
    this.setTitleTop(top, step);
  }

  private setTitleTop(top: string, step: boolean): void {
    if (top !== this.titleTop) {
      this.titleTop = top;
      this.el.big!.style.setProperty('--title-top', top || '0px');
    }
    if (step !== this.el.left!.classList.contains('yield')) this.el.left!.classList.toggle('yield', step);
  }

  private setTitleClear(clear: string): void {
    if (clear === this.titleClear) return;
    this.titleClear = clear;
    const [left, right] = clear ? clear.split(' ') : ['0px', '0px'];
    this.el.big!.style.setProperty('--title-left', left!);
    this.el.big!.style.setProperty('--title-clear', right!);
  }

  /**
   * The tuned station's name, with its tag line under it ('RADIO OFF' has none) and the song on air under that, marked
   * with the station's language: English, or 月光電台's zh-Hant, so its Han characters take their Traditional forms.
   */
  showRadio(name: string, track?: { artist: string; title: string } | null, offerDial = false): void {
    const def = STATIONS.find((s) => s.name === name);
    const song = track ? `<small class="track">${escapeHtml(track.artist)} - ${escapeHtml(track.title)}</small>` : '';
    this.el.radio!.innerHTML = `${escapeHtml(name)}${def?.tag ? `<small>${escapeHtml(def.tag)}</small>` : ''}${song}`;
    if (offerDial) {
      const shortcut = this.device === 'pad' ? 'Pause · Car radio' : escapeHtml(this.keys.label('KeyJ')) + ' · Stations';
      this.el.radio!.innerHTML += '<small class="dial-key">' + shortcut + '</small>';
    }
    this.el.radio!.lang = def?.lang ?? 'en';
    this.el.radio!.classList.add('show');
    this.timers.radio = 2.5;
  }

  private flashZone(name: string, sub: string): void {
    this.el.zone!.innerHTML = `${escapeHtml(name)}${sub ? `<small>${escapeHtml(sub)}</small>` : ''}`;
    this.el.zone!.classList.add('show');
    this.timers.zone = 3;
  }

  private showBig(m: BigMsg): void {
    this.bigCur = m;
    this.bigTimer = m.duration;
    const big = this.el.big!;
    big.className = `big show ${m.style}${this.root.classList.contains('scene') ? ' aside' : ''}`;
    this.el.bigT!.textContent = m.text;
    this.bigInVehicle = !!this.localCharacter()?.vehicle;
    this.renderBigSub(m);
  }

  private renderBigSub(m: BigMsg): void {
    this.bigLabels = this.labelsFor();
    // The sub-line is plain sim text, but it may name a key ('MISSION FAILED ... Press E to retry').
    this.el.bigS!.innerHTML = formatKeys(escapeHtml(m.sub), this.device, { labels: this.keys, inVehicle: this.bigInVehicle });
  }

  /**
   * The column at the top left, under the district's name: the help box, the prompt slot under it, and what a widget
   * adds after them (the incoming call). It stands clear of the player and his vehicle at either camera distance.
   */
  get messageColumn(): HTMLElement {
    return this.el.left!;
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.root.classList.toggle('hidden', !v);
  }

  /**
   * One frame. `prompt` is what stands where he is (a marker, a vehicle in reach); `jobPrompt` the job key's offer in his
   * vehicle ("Press T to start a street run"), which shows only while no message, hint, prompt or title card is up.
   */
  update(dt: number, sim: ViewState, camYaw: number, aiming: boolean, prompt: string | null, time: number, jobPrompt: string | null = null): void {
    if (!this.visible) return;
    const p = this.me(sim).character;
    const prog = this.me(sim).progress;
    const el = this.el;

    // Fade and teleport share the same clock. CSS transitions and wall-clock timers keep
    // running under pause/context-loss overlays, exposing the move when play resumes.
    if (this.fade) {
      const elapsed = Math.max(0, sim.time - this.fade.startedAt);
      const opacity = Math.max(0, Math.min(1, elapsed / FADE_EDGE_SECONDS, (this.fade.duration - elapsed) / FADE_EDGE_SECONDS));
      el.fade!.style.opacity = String(opacity);
      if (elapsed >= this.fade.duration) {
        this.fade = null;
        el.fade!.classList.remove('on');
      }
    }

    // Timed elements. The controls line's time runs only while the player can read it: no menu over the game, and
    // nothing else talking (a line of dialogue, the help box, the next-step line), as at the start of a game.
    const nextLine = el.objective!.classList.contains('next') && this.timers.objective > 0;
    const reading = !this.menuOpen && this.timers.subtitle <= 0 && !this.helpCur && !nextLine;
    // A column that stepped aside for a title card (fitTitle) is not being read either: its message keeps its time.
    const hidden = el.left!.classList.contains('yield');
    for (const k of Object.keys(this.timers) as Array<keyof typeof this.timers>) if (this.timers[k] > 0 && (k !== 'controls' || reading) && (k !== 'help' || !hidden)) this.timers[k] -= dt;
    this.updateHelp(dt);
    this.updateSubtitle(dt);
    if (this.timers.zone <= 0) el.zone!.classList.remove('show');
    if (this.timers.district <= 0) el.place!.classList.remove('show');
    if (this.timers.radio <= 0) el.radio!.classList.remove('show');
    if (this.timers.delta <= 0) this.moneyDelta = 0;
    const racing = (sim.activities.job?.kind === 'streetRun' || isTrailRace(sim.activities.job)) && sim.activities.job.stage === 'racing';
    const objText = sim.missions.active?.objectiveText ?? (sim.activities.busy ? this.activityObjective : '');
    // Race guidance lives beside the radar. Keep approach/countdown instructions,
    // but don't repeat every gate across the centre of the driving view.
    if (racing) {
      this.timers.objective = 0;
      el.objective!.classList.remove('show');
    } else if (objText && this.timers.objective <= 0) {
      el.objective!.textContent = objText;
      el.objective!.classList.add('show');
    } else if (!objText && this.timers.objective <= 0) el.objective!.classList.remove('show');

    if (this.bigCur) {
      this.bigTimer -= dt;
      if (this.bigTimer <= 0) {
        this.bigCur = null;
        el.big!.classList.remove('show');
      } else if (this.bigLabels !== this.labelsFor()) this.renderBigSub(this.bigCur);
    } else if (this.bigQueue.length > 0) {
      this.showBig(this.bigQueue.shift()!);
    }
    this.updateNextStep(sim);
    // The objective line coming, going or changing under a line of dialogue: the line is placed over it again.
    const seen = this.objectiveShown() ? `${this.root.classList.contains('scene')}${el.objective!.textContent}` : '';
    if (seen !== this.objectiveSeen) {
      this.objectiveSeen = seen;
      this.stackDirty = true;
    }

    // Status cluster.
    const clock = sim.clock.label();
    if (clock !== this.shown.clock) {
      this.shown.clock = clock;
      el.clock!.textContent = clock;
    }
    if (prog.money !== this.shown.money) {
      if (this.shown.money >= 0) {
        el.money!.classList.remove('pop');
        void el.money!.offsetWidth;
        el.money!.classList.add('pop');
      }
      this.shown.money = prog.money;
      el.money!.textContent = formatMoney(prog.money);
    }
    // Hidden when the window expired and also when gains and losses inside it cancel out.
    if (this.moneyDelta !== 0) {
      el.delta!.textContent = `${this.moneyDelta > 0 ? '+' : '-'}${formatMoney(Math.abs(this.moneyDelta))}`;
      el.delta!.style.color = this.moneyDelta > 0 ? 'var(--money)' : '#ff6a5a';
      el.delta!.classList.add('show');
    } else el.delta!.classList.remove('show');
    const hp = Math.max(0, p.health) / p.maxHealth;
    if (Math.abs(hp - this.shown.health) > 0.001) {
      this.shown.health = hp;
      el.health!.style.transform = `scaleX(${hp})`;
      el.hbar!.classList.toggle('ok', hp > 0.5);
      el.hbar!.classList.toggle('low', hp < 0.25 && p.alive);
    }
    const ar = p.armor / 100;
    if (Math.abs(ar - this.shown.armor) > 0.001) {
      this.shown.armor = ar;
      el.armor!.style.transform = `scaleX(${ar})`;
      el.abar!.classList.toggle('hidden', ar <= 0);
    }
    if (p.health < this.lastHealth - 0.5) {
      this.timers.hurt = 0.35;
    }
    this.lastHealth = p.health;
    el.vignette!.style.opacity = String(Math.max(0, this.timers.hurt / 0.35) * 0.8 + (hp < 0.25 && p.alive ? 0.35 + Math.sin(time * 6) * 0.1 : 0));

    const w = p.inventory.current;
    if (w !== this.shown.weapon) {
      this.shown.weapon = w;
      el.wicon!.innerHTML = weaponIconOf(w);
    }
    const slot = p.inventory.slot();
    const kind = weaponKindOf(w);
    // Melee weapons carry no ammo; throwables count what is left.
    const ammo = kind === 'melee' ? '' : kind === 'thrown' ? String(slot.ammo + slot.clip) : p.reloadTimer > 0 ? 'RELOAD' : `${slot.clip}/${slot.ammo}`;
    if (ammo !== this.shown.ammo) {
      this.shown.ammo = ammo;
      el.ammo!.textContent = ammo;
    }
    const stars = this.me(sim).wanted.level;
    const flash = this.me(sim).wanted.searching;
    if (stars !== this.shown.stars || flash !== this.shown.flash) {
      this.shown.stars = stars;
      this.shown.flash = flash;
      el.stars!.querySelectorAll('svg').forEach((s, i) => s.classList.toggle('on', i < stars));
      el.stars!.classList.toggle('flash', flash);
      // Five empty stars say nothing: the row appears with the first star.
      el.stars!.classList.toggle('hidden', stars === 0);
    }
    const status = this.statusText(sim);
    if (status !== this.shown.status) {
      this.shown.status = status;
      // Too long for the cluster, it breaks between its parts only: 'GOLD' above '3:45.0' reads as two things.
      const parts = status.split(/\s*·\s*/);
      if (parts.length > 1) el.status!.innerHTML = parts.map((s) => `<span>${escapeHtml(s)}</span>`).join(' ');
      else el.status!.textContent = status;
      el.status!.classList.toggle('hidden', !status);
      // A mission's clock is what the player is racing: it reads as large as the money.
      el.status!.classList.toggle('timer', !!sim.missions.active?.timer);
    }
    this.updatePolice(dt, sim);
    this.updateToasts(dt);

    // The district's name comes up at the top left as he enters it, and on the first frame of a game. On an AzurLink
    // ride he waits at the far station: its district comes up as he gets there, not as the ride starts.
    const pos = this.me(sim).pos();
    this.chartTimer -= dt;
    if (this.chartTimer <= 0) {
      exploration(sim, this.me(sim)).visit(pos);
      this.chartTimer = 0.35;
    }
    const zone = sim.world.zoneName(pos.x, pos.z);
    if (zone !== this.shown.zone && !monorailRide(sim, this.me(sim))) {
      this.shown.zone = zone;
      el.region!.textContent = regionName(zone);
      el.district!.textContent = zone;
      el.place!.classList.add('show');
      this.timers.district = DISTRICT_SECONDS;
    }

    // The prompt slot, under the help box at the top left: what stands where he is, else the job key's offer, which
    // waits for a title card (the card may need the column's room) but not for the help box above it.
    // A contact's next offer waits out the card that the last job was passed with: one thing at a time.
    const ended = (this.bigCur?.style === 'passed' || this.bigQueue.some((b) => b.style === 'passed')) && !sim.missions.active && sim.interactions.current(this.me(sim))?.kind === 'mission';
    const shownPrompt = (ended ? null : prompt) ?? (jobPrompt && !this.bigCur && this.bigQueue.length === 0 ? jobPrompt : null);
    if (shownPrompt) {
      this.renderPrompt(sim, shownPrompt);
      el.prompt!.classList.remove('hidden');
    } else el.prompt!.classList.add('hidden');
    if (this.stackDirty || (typeof window !== 'undefined' && (window.innerWidth !== this.stackW || window.innerHeight !== this.stackH))) this.restack();
    // A reticle whenever a gun is out on foot: small and faint for hip fire, full while aiming (`aiming` is the aim button),
    // red while the muzzle is inside a wall (the shot would only hit that wall).
    const showCross = p.state === 'normal' && p.alive && !this.me(sim).down && (isGun(p.inventory.current) || kind === 'thrown');
    el.cross!.classList.toggle('show', showCross);
    el.cross!.classList.toggle('hip', showCross && !aiming);
    el.cross!.classList.toggle('blocked', showCross && sim.combat.muzzleBlocked(p));
    this.updateHitFeedback(dt, camYaw);

    this.updateWaypoint(sim);
    this.drawRadar(sim, camYaw, time, dt); // Refresh routeShown before reading the remaining distance.
    this.updateNavigation(sim, camYaw);
    this.updateDriving(sim);
    this.fitTitle();
  }

  /** A bearing and a real distance to the same destination used by the radar's route. */
  private updateNavigation(sim: ViewState, camYaw: number): void {
    const target = this.routeGoal(sim);
    const el = this.el;
    el.navigation!.classList.toggle('hidden', !target || this.me(sim).down);
    if (!target) return;
    const active = sim.missions.active;
    const job = sim.activities.job;
    const race = !this.waypoint && job?.kind === 'streetRun' && job.stage === 'racing' ? job : null;
    const sprint = !this.waypoint && isTrailRace(job) && job.stage === 'racing' ? job : null;
    const shift = !this.waypoint && job?.kind === 'beaconRun' ? job : null;
    const docking = shift?.gate === BERTH;
    const racing = !!race || !!sprint || !!shift;
    el.navigation!.classList.toggle('race', racing);
    el.navigation!.classList.toggle('gate-hit', racing && this.timers.gate > 0);
    const gate = race?.course.checkpoints[race.checkpoint];
    const objective = [...(active?.markers ?? []), ...sim.activities.objectives()][0];
    const offer = !active && !sim.activities.busy ? this.routedOffer(sim) : undefined;
    const instruction = gate?.label.split(' · ')[0];
    const turn: keyof typeof NAV_PATHS = sprint && sprint.gate === sprint.gates.length - 1 ? 'finish' : !gate ? 'bearing' : instruction === 'Finish' ? 'finish' : instruction === 'Left' || instruction === 'Hairpin left' ? 'left' : instruction === 'Right' ? 'right' : 'straight';
    const name = sprint ? TRAIL_RACES[sprint.kind].section(sprint.gate)
      : gate ? turn === 'finish' ? 'Finish line' : instruction === 'Hairpin left' ? 'Left hairpin' : turn === 'left' ? 'Turn left' : turn === 'right' ? 'Turn right' : 'Straight ahead'
      : this.waypoint ? 'Your waypoint' : target.letter || objective?.label || (offer ? contactById(offer.giver).name : active?.def.title || 'Objective');
    const checkpoint = sprint?.gate ?? race?.checkpoint ?? 0;
    const total = sprint?.gates.length ?? race?.course.checkpoints.length;
    const label = shift ? docking ? 'DOCK' : `LIGHT ${shift.gate + 1} / ${BERTH}`
      : racing ? turn === 'finish' ? 'FINAL GATE' : `GATE ${checkpoint + 1} / ${total}` : this.waypoint ? 'WAYPOINT' : active ? 'MISSION ROUTE' : sim.activities.busy ? 'ACTIVITY ROUTE' : target.letter ? 'NOT ONE POSTCARD' : 'NEXT CONTACT';
    // The contact who has work is a standing suggestion, not a task: the card says it quietly, and not at all while
    // a new player's next-step line says it across the screen, or while he stands on the contact's marker, whose offer
    // card says it.
    const contact = label === 'NEXT CONTACT';
    const o = el.objective!;
    el.navigation!.classList.toggle('quiet', contact);
    const offerCard = el.prompt!.classList.contains('card') && !el.prompt!.classList.contains('hidden');
    if (contact && ((o.classList.contains('next') && this.objectiveShown()) || offerCard)) el.navigation!.classList.add('hidden');
    // On a mission or a job, a line at the bottom that names the place already ("Drive it into Lou's garage") leaves the
    // card only the way and the distance; one that does not ("Lose the tail", the Buyer) leaves the card the name.
    const step = !racing && !this.waypoint && (!!active || sim.activities.busy) && this.objectiveShown() && !o.classList.contains('next');
    el.navigation!.classList.toggle('unnamed', step && !!objective?.label && (o.textContent ?? '').toLowerCase().includes(objective.label.toLowerCase()));
    let detail = gate ? gate.label.split(' · ').slice(1).join(' · ') || race!.course.name : '';
    if (sprint) {
      const { times } = TRAIL_RACES[sprint.kind];
      const target = sprint.elapsed <= times.gold ? 'gold' : sprint.elapsed <= times.silver ? 'silver' : 'bronze';
      detail = sprint.kind === 'tramRun' && target === 'gold'
        ? `Tram arrives in ${Math.ceil(times.gold - sprint.elapsed)}s`
        : `${target.toUpperCase()} ${formatRunTime(times[target])}`;
    }
    if (shift) {
      if (docking) detail = 'Stop at the first slip';
      else if (BEACONS[shift.gate]!.bend) detail = 'Ease off for the bend';
      else if (shift.elapsed <= BEACON_FAST) detail = `+${formatMoney(FAST_BONUS)} under ${formatTime(BEACON_FAST)}`;
    }
    if (target.letter) {
      const mail = trackedMail(sim);
      if (mail?.stage === 'round') detail = mail.seconds < EXPRESS ? `Tip · ${formatTime(EXPRESS - mail.seconds)}` : 'Deliver at your pace';
    }
    const text = `${label}:${name}:${detail}`;
    if (text !== this.navigationText) {
      this.navigationText = text;
      el.navName!.textContent = name;
      el.navLabel!.textContent = label;
      el.navDetail!.textContent = detail;
      el.navDetail!.classList.toggle('hidden', !detail);
      el.navArrow!.innerHTML = navIcon(turn);
    }
    const p = this.me(sim).pos();
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const distance = Math.hypot(dx, dz);
    const liningUp = !this.waypoint && (isTrailRace(job) || job?.kind === 'scramble') && job.stage === 'approach';
    const cue = sprint?.kind === 'opalPlunge' ? 2 : 8;
    const near = docking ? distance <= objective.radius : racing ? distance < (gate?.radius ?? objective.radius) + cue : distance < (liningUp ? objective.radius : waypointReach(target.x, target.z));
    const metres = this.waypoint && this.routeShown.length > 1 && sim.world.layout.plan.name === 'lakefront'
      ? routeMetres(this.routeShown) : distance;
    const distanceText = near ? docking ? 'STOP' : racing ? 'NOW' : waypointLevel(this.waypoint, p) ?? 'HERE'
      : metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`;
    if (el.navDistance!.textContent !== distanceText) el.navDistance!.textContent = distanceText;
    el.navArrow!.style.transform = turn !== 'bearing' ? 'rotate(0deg)' : `rotate(${(-wrapAngle(Math.atan2(dx, dz) - camYaw) * 180 / Math.PI).toFixed(1)}deg)`;
    el.navArrow!.style.color = shift ? '#ffbc42' : racing ? '#50f1d1' : target.color;
  }

  /**
   * A toast when the switch of the car the player is in moves (from his own press, or in multiplayer the server's word of
   * it), saying whether the lamps are lit now: the lamps coming on by themselves at dusk move no switch.
   */
  private watchSwitch(sim: ViewState, v: Vehicle | null): void {
    // In another vehicle (got in, seated on a street run's grid or a reseat): its name flashes over the drive panel.
    if (v && v.id !== this.switchCar) this.flashZone(v.spec.name, v.isElectric ? 'ELECTRIC' : '');
    if (v && v.id === this.switchCar && v.lights !== this.switchState) this.toast(lampsLit(v, lampDarkness(sim.clock.hours, sim.weather.state.dim)) ? 'Headlights on' : 'Headlights off');
    this.switchCar = v ? v.id : -1;
    this.switchState = v ? v.lights : 'auto';
  }

  /** Briefly on entry and after a top-up. At a pump or down to the last
   * 15%, keep the gauge in view beside the mechanical condition. */
  private updateEnergy(sim: ViewState, v: Vehicle | null): void {
    const el = this.el;
    const me = this.me(sim);
    const atPump = !!serviceStation(sim.world, me);
    // Once at a working pump, the local price replaces the low-range prompt.
    if (this.energyWarning && (atPump || !v || v.id !== this.switchCar || energyPercent(v.energy) > this.lastEnergy)) {
      this.toasts = this.toasts.filter(t => t.text !== this.energyWarning);
      this.energyWarning = undefined;
      this.renderToasts(false);
    }
    if (!v || v.driver !== me.character || !usesEnergy(v.kind) || !v.drivable) {
      el.drive!.classList.remove('has-energy');
      return;
    }
    const fresh = v.id !== this.switchCar;
    const pct = energyPercent(v.energy);
    const low = pct <= LOW_ENERGY * 100;
    if (fresh || pct > this.lastEnergy) this.energyUntil = sim.time + 6;
    if (low && !atPump && (fresh || this.lastEnergy > LOW_ENERGY * 100 || (!pct && this.lastEnergy > 0))) {
      const station = nearestEnergy(v.pos.x, v.pos.z, sim.world.layout.plan.name, gritsClosed(sim.world));
      const warning = !pct ? 'Reserve power' : v.isElectric ? 'Low battery' : 'Low fuel';
      this.energyWarning = warning + ' • ' + station.name;
      this.toast(this.energyWarning);
    }
    this.lastEnergy = pct;
    const visible = low || sim.time < this.energyUntil || atPump;
    el.drive!.classList.toggle('has-energy', visible);
    if (!visible) return;
    const text = rangeLabel(v);
    el.energy!.classList.toggle('electric', v.isElectric);
    el.energy!.classList.toggle('low', low);
    if (fresh || el.energyPercent!.textContent !== pct + '%') {
      el.energyPercent!.textContent = pct + '%';
      el.energy!.ariaLabel = v.isElectric ? 'Battery' : 'Fuel';
      el.energy!.ariaValueNow = String(pct);
      el.energyFill!.style.transform = `scaleX(${pct / 100})`;
    }
    if (el.energyRange!.textContent !== text) el.energyRange!.textContent = text;
  }

  /** Speed, mechanical condition and a short-lived reminder of the controls for the current device. */
  private updateDriving(sim: ViewState): void {
    const v = this.me(sim).character.vehicle;
    const el = this.el;
    const inVehicle = !!v;
    this.updateEnergy(sim, v);
    this.watchSwitch(sim, v);
    this.root.classList.toggle('in-vehicle', inVehicle);
    this.root.classList.toggle('dashboard', inVehicle && this.dashboard);
    // The station's name goes with the car: on foot he stands where it is shown in a small window.
    if (!inVehicle) this.el.radio!.classList.remove('show');
    el.drive!.classList.toggle('hidden', !v || this.me(sim).down);
    if (v) {
      const speed = String(Math.round(v.speed * 3.6)).padStart(3, '0');
      if (el.speed!.textContent !== speed) el.speed!.textContent = speed;
      const gear = v.reversing || v.forwardSpeed < -0.5 ? 'R' : v.isElectric ? 'D' : String(v.gear);
      if (el.gear!.textContent !== gear) el.gear!.textContent = gear;
      const revs = Math.round(v.rpm * 100);
      el.revs!.style.strokeDashoffset = String(100 - revs);
      el.drive!.classList.toggle('redline', revs >= 86);
      const condition = Math.max(0, Math.min(1, v.condition));
      const conditionText = `${Math.round(condition * 100)}%`;
      if (el.condition!.textContent !== conditionText) el.condition!.textContent = conditionText;
      el.conditionFill!.style.transform = `scaleX(${condition})`;
      el.drive!.classList.toggle('damaged', condition < 0.3);
      el.drive!.classList.toggle('intact', condition >= 1);
      const label = condition < 0.3 ? 'CRITICAL' : 'CONDITION';
      if (el.conditionLabel!.textContent !== label) el.conditionLabel!.textContent = label;
    }
    // A boat has no handbrake. A passenger (a cab's fare) can only get out. On AzurLink his control is locked: F only
    // skips the ride. A swimmer cannot sprint or get into a car (a boat beside him has its own prompt).
    const boat = v?.spec.class === 'boat';
    const driving = !!v && v.driver === this.me(sim).character;
    const busRide = v?.cedarLoop && !driving;
    const flying = sim.activities.job?.kind === 'westwind';
    const lift = sim.activities.job?.kind === 'skyTram' || sim.activities.job?.kind === 'meridian';
    const ferry = sim.activities.job?.kind === 'coastalFerry';
    const riding = ferry || flying || lift || !!monorailRide(sim, this.me(sim));
    const swimming = this.me(sim).character.state === 'swimming';
    const opening = !!sim.missions.opening;
    const speaker = conversation(sim);
    const scene = !!sim.missions.scene || opening || !!speaker;
    this.root.classList.toggle('scene', scene);
    // A card up in a scene stands in its corner, and stays there if the scene ends before it does.
    if (scene && this.bigCur) el.big!.classList.add('aside');
    // The line is a reminder for the moment the controls change: it fades once read, except on a train ride, where F is the one thing to do.
    el.quickControls!.classList.toggle('faded', this.timers.controls <= 0 && !riding && !scene);
    const mode = `${this.device}:${inVehicle}:${driving}:${busRide}:${boat}:${riding}:${flying}:${lift}:${ferry}:${scene}:${opening}:${speaker?.listening}:${this.keys.keymap.version}`;
    // Indoors there is no car to get into, but for one in reach through a doorway.
    const me = this.me(sim).character;
    const indoors = me.onFoot && !!sim.world.places.containing(me.pos.x, me.pos.z) && !findEnterable(sim, me);
    const shownLine = `${mode}:${swimming}:${indoors}`;
    if (shownLine === this.controlLine) return;
    this.controlLine = shownLine;
    // Going into the water or a shop, or out of it, changes what the line offers, not what there is to read again: it keeps its time.
    if (mode !== this.controlMode) {
      this.controlMode = mode;
      this.timers.controls = CONTROLS_SECONDS;
      el.quickControls!.classList.remove('faded');
    }
    const line = speaker
      ? speaker.listening ? '<span>Stay in cover and listen</span>' : '<span><kbd>E</kbd> Next line</span><span>Move to look away</span>'
      : scene
      ? `${opening ? '' : '<span><kbd>E</kbd> Next line</span>'}<span><kbd>Space</kbd> Skip scene</span>`
      : ferry || flying || lift
      ? `<span><kbd>V</kbd> Change view</span><span><kbd>F</kbd> Skip ${ferry ? 'crossing' : lift ? 'ride' : 'flight'}</span>`
      : riding
      ? '<span><kbd>F</kbd> Skip ride</span>'
      : driving
      ? `<span>${this.device === 'pad' ? `${padGlyph('rt')} / ${padGlyph('lt')}` : '<kbd>W</kbd><kbd>S</kbd>'} Drive</span>${boat ? '' : '<span><kbd>Space</kbd> Handbrake</span>'}<span class="view-key"><kbd>V</kbd> View</span><span><kbd>F</kbd> Exit</span>`
      : busRide
      ? '<span><kbd>V</kbd> Change view</span>' // The live Route 99 prompt already names the current F action.
      : inVehicle
      ? '<span><kbd>F</kbd> Exit</span>'
      : swimming
      ? ''
      : `<span><kbd>Shift</kbd> Sprint</span>${indoors ? '' : '<span><kbd>F</kbd> Enter car</span>'}`;
    el.quickControls!.innerHTML = formatKeys(`${line}${scene ? '' : '<span><kbd>M</kbd> Map</span>'}`, this.device, { labels: this.keys, inVehicle });
  }

  /**
   * The player's own waypoint is done once he gets within reach of it (where its route stops anyway): it goes,
   * and the GPS leads to the objective or the contact again. A side job starting clears it as a mission does (game.ts);
   * one set during the job stays until reached.
   */
  private updateWaypoint(sim: ViewState): void {
    // A passenger can change boats or step off the lift and keep walking to the same pin.
    const ride = sim.activities.job?.kind;
    const busy = sim.activities.busy && ride !== 'cab' && ride !== 'coastalFerry' && ride !== 'meridian';
    if (busy && !this.jobRunning) this.waypoint = null;
    this.jobRunning = busy;
    const w = this.waypoint;
    if (!w) return;
    const p = this.me(sim).pos();
    if (Math.hypot(w.x - p.x, w.z - p.z) >= waypointReach(w.x, w.z) || waypointLevel(w, p)) return;
    this.waypoint = null;
    this.toast('Waypoint reached');
  }

  /**
   * Sizes the radar's backing store to its CSS box times the device pixel ratio (both change with the window, the
   * browser zoom and the monitor), so it is drawn sharp instead of stretched; measured only when those change. Returns
   * the scale from RADAR_SIZE drawing units to backing-store pixels.
   */
  private fitRadar(): number {
    const win = typeof window === 'undefined' ? undefined : (window as Partial<Window>);
    const dpr = Math.min(3, win?.devicePixelRatio && win.devicePixelRatio > 0 ? win.devicePixelRatio : 1);
    const key = `${win?.innerWidth ?? 0}x${win?.innerHeight ?? 0}@${dpr}`;
    if (key === this.radarFit) return this.radarScale;
    const css = this.radar.clientWidth;
    // Not laid out (the HUD hidden): measured again next time.
    if (css > 0) this.radarFit = key;
    const px = Math.max(1, Math.round((css > 0 ? css : RADAR_SIZE) * dpr));
    if (this.radar.width !== px) this.radar.width = px;
    if (this.radar.height !== px) this.radar.height = px;
    this.radarScale = px / RADAR_SIZE;
    return this.radarScale;
  }

  /** The prompt slot: an offer card at a contact's marker, else the prompt with its key glyphs. */
  private renderPrompt(sim: ViewState, prompt: string): void {
    const m = sim.interactions.current(this.me(sim));
    const def = m?.kind === 'mission' && !sim.missions.active ? sim.missions.defs.find((d) => d.id === m.ref) : undefined;
    // The card names the mission already, so its start line drops the quoted title.
    const line = def ? prompt.replace(/\s*"[^"]*"\s*$/, '') : prompt;
    const start = formatKeys(line, this.device, { labels: this.keys, inVehicle: !!this.me(sim).character.vehicle });
    const el = this.el.prompt!;
    el.classList.toggle('card', !!def);
    const cardClass = offerCardClass(def);
    for (const c of CONTACTS) el.classList.toggle(c.cssClass, c.cssClass === cardClass);
    const html = def ? missionCard(def, start) : start;
    if (html !== this.promptHtml) {
      this.promptHtml = html;
      el.innerHTML = html;
    }
  }

  /**
   * Tells a new player, who has passed no mission yet, where the story starts ('Mama Lou has work: find the L on your
   * radar') for a few seconds, once no title card is up. A mission or a side job running by then (a street run started
   * from the title) keeps it waiting until it ends; it is dropped if he has passed a mission by then or stands on that
   * contact's marker. A player who has passed one knows the way: the card over the radar names the contact on its own,
   * and a contact with new work calls. The line does not mention the route: within ROUTE_NEAR of the marker none is drawn.
   */
  showNextStep(sim: ViewState): void {
    if (sim.missions.defs.some((d) => this.me(sim).progress.hasDone(d.id))) return;
    if (!sim.missions.active && !sim.activities.busy && sim.missions.offers().length > 0) this.nextPending = true;
  }

  private updateNextStep(sim: ViewState): void {
    const o = this.el.objective!;
    const busy = !!sim.missions.active || sim.activities.busy || !!this.fade || !!trackedMail(sim);
    const retry = this.retryOffered(sim);
    const retained = sim.missions.retryMenuOffer();
    // A mission or job taking over removes the line at once, and so does stepping onto the marker it
    // points to, whose offer card says the same.
    if (o.classList.contains('next') && (busy || retry || this.waypoint || this.onNextMarker(sim))) {
      o.classList.remove('next', 'show');
      this.timers.objective = 0;
    }
    // After the quick key expires, the checkpoint still belongs to this session.
    // Keep its pause-menu recovery discoverable instead of sending the player back
    // to the contact as if starting over were the only option.
    if (retained) {
      if (!busy && !retry && !this.me(sim).down && !this.waypoint && !this.onNextMarker(sim) && !this.bigCur && this.bigQueue.length === 0) {
        o.textContent = `Retry "${retained.title}" from the pause menu`;
        o.classList.add('show', 'next');
        this.timers.objective = 0;
      }
      return;
    }
    // A respawn may ask for the line during the retry window: it waits until the immediate retry (or its lose-the-cops
    // instruction) is no longer offered, and through a mission or a job.
    if (!this.nextPending || busy || retry || this.bigCur || this.bigQueue.length > 0) return;
    this.nextPending = false;
    if (sim.missions.defs.some((d) => this.me(sim).progress.hasDone(d.id))) return;
    // The contact the card and the route lead to.
    const d = this.routedOffer(sim);
    // Already on that marker (Wheels hands over at Lou's): the card says it.
    if (!d || this.onNextMarker(sim)) return;
    const c = contactById(d.giver);
    o.textContent = `${c.name} has work: find the ${c.mapLabel} on your radar`;
    o.classList.add('show', 'next');
    this.timers.objective = NEXT_STEP_SECONDS;
  }

  /** A failed mission can be retried here, or as soon as the police are lost. */
  private retryOffered(sim: ViewState): boolean {
    return !!(sim.missions.retryOffer() || sim.missions.retryAfterCops());
  }

  /** The player stands on the marker of the mission the next-step line names (and the card and the route lead to). */
  private onNextMarker(sim: ViewState): boolean {
    const here = sim.interactions.current(this.me(sim));
    return here?.kind === 'mission' && here.ref === this.routedOffer(sim)?.id;
  }

  private statusText(sim: ViewState): string {
    const m = sim.missions.active;
    if (m) {
      if (m.timer) return `${m.timer.label} ${formatTime(m.timer.endsAt - sim.time)}`;
      if (m.counter) return m.counter;
    }
    if (sim.activities.job?.kind === 'coastalFerry') return ferryStatus(sim.activities.job);
    if (sim.activities.job?.kind === 'skyTram') return tramStatus(sim.activities.job);
    if (sim.activities.job?.kind === 'westwind') return flightStatus(sim.activities.job);
    return sim.activities.status() ?? bankStatus(sim) ?? '';
  }

  private drawRadar(sim: ViewState, camYaw: number, time: number, dt: number): void {
    const ctx = this.radarCtx;
    // Drawn in RADAR_SIZE units whatever the backing store's size (resizing it also resets the transform).
    const k = this.fitRadar();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const W = RADAR_SIZE;
    const H = RADAR_SIZE;
    const cx = W / 2;
    const cy = H / 2;
    const p = this.me(sim).pos();
    const v = this.me(sim).character.vehicle;
    const ride = sim.activities.job;
    const speed = ride?.kind === 'westwind' || ride?.kind === 'coastalFerry' ? ride.pose.speed : v ? v.speed : 0;
    const zoom = 0.75 - Math.min(0.3, speed / 120); // px per metre; zooms out at speed
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.beginPath();
    ctx.arc(cx, cy, W / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = RADAR_SEA;
    ctx.fillRect(0, 0, W, H);
    // Rotate so that the camera's forward direction points up.
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI + camYaw);
    ctx.scale(zoom / MAP_SCALE, zoom / MAP_SCALE);
    ctx.translate(-(p.x - this.map.minX) * MAP_SCALE, -(p.z - this.map.minZ) * MAP_SCALE);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.map.canvas, 0, 0);
    ctx.drawImage(this.map.turf, this.map.turfX, this.map.turfZ);
    const chart = this.mapMist ? exploration(sim, this.me(sim)) : null;
    chart?.shadeRadar(ctx, p, W / (2 * zoom), this.map, MAP_SCALE);
    drawPoliceOverlay(ctx, sim, this.map, time, zoom / MAP_SCALE, this.localPlayerId);
    drawRegattaCourse(ctx, sim, this.map, zoom / MAP_SCALE);
    // GPS route to the waypoint or first objective.
    this.routeTimer -= dt;
    const target = this.routeTarget(sim);
    // A different kind of target (a waypoint set, a mission started) is planned at once.
    if (target && (target.color !== this.routeColor || this.waypoint !== this.routeWaypoint)) this.routeTimer = 0;
    if (target && this.routeTimer <= 0) {
      this.routeTimer = 1;
      this.routeColor = target.color;
      this.routeWaypoint = this.waypoint;
      this.route = gpsRoute(sim, target.x, target.z, this.localPlayerId, true, target.by);
    }
    if (!target) {
      this.route = [];
      this.routeColor = '';
    }
    // Planned once a second, drawn from where he is now.
    this.routeShown = trimRoute(this.route, p.x, p.z);
    if (this.routeShown.length > 1) {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      this.routeShown.forEach((pt, i) => {
        const x = (pt.x - this.map.minX) * MAP_SCALE;
        const y = (pt.z - this.map.minZ) * MAP_SCALE;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#09131dcc';
      ctx.lineWidth = 9 / zoom;
      ctx.stroke();
      ctx.strokeStyle = this.routeColor;
      ctx.lineWidth = 5 / zoom;
      ctx.stroke();
    }
    ctx.restore();

    // Camera view ahead of the player arrow, even when looking backwards.
    const cone = ctx.createRadialGradient(cx, cy, 5, cx, cy, 74);
    cone.addColorStop(0, '#a5fcff70');
    cone.addColorStop(1, '#a5fcff00');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 74, -2.23, -0.91);
    ctx.fill();

    // Blips in screen space.
    const range = W / 2 - 10;
    const toScreen = (x: number, z: number) => {
      const dx = (x - p.x) * zoom;
      const dz = (z - p.z) * zoom;
      const a = Math.PI + camYaw;
      const c = Math.cos(a);
      const s = Math.sin(a);
      return { x: cx + dx * c - dz * s, y: cy + dx * s + dz * c };
    };
    // The waypoint goes first, under the rest: a contact's L / D on the same spot stays on top.
    const blips: Blip[] = this.waypoint ? [blipOf('waypoint', this.waypoint.x, this.waypoint.z, { sticky: true })] : [];
    blips.push(...collectBlips(sim, time, this.localPlayerId));
    for (const b of blips) {
      let s = toScreen(b.x, b.z);
      const dx = s.x - cx;
      const dy = s.y - cy;
      const d = Math.hypot(dx, dy);
      if (d > range) {
        if (!b.sticky) continue;
        s = { x: cx + (dx / d) * range, y: cy + (dy / d) * range };
      }
      if (chart && !chart.shows(b)) continue;
      drawBlip(ctx, b, s.x, s.y, b.shape === 'dot' ? 9 : 14);
    }
    // North marker.
    const n = toScreen(p.x, p.z - 10000);
    const nd = Math.hypot(n.x - cx, n.y - cy) || 1;
    const nx = cx + ((n.x - cx) / nd) * (W / 2 - 12);
    const ny = cy + ((n.y - cy) / nd) * (W / 2 - 12);
    ctx.fillStyle = '#0d1c29';
    ctx.beginPath();
    ctx.arc(nx, ny, 10, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 16px Rajdhani, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 1);
    // Player arrow (relative to the camera).
    const meChar = this.me(sim).character;
    const ph = meChar.vehicle ? meChar.vehicle.heading : meChar.heading;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-(ph - camYaw));
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#061522';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(9, 9);
    ctx.lineTo(0, 5);
    ctx.lineTo(-9, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Where the GPS route leads, in its colour: the player's own waypoint, else the first mission or
   * job objective, else (with neither going on) the contact who has work next. Null with none of
   * them, or once the player is within reach of it.
   */
  private routeTarget(sim: ViewState): RouteGoal | null {
    const t = this.routeGoal(sim);
    if (!t) return null;
    const p = this.me(sim).pos();
    const job = this.waypoint ? null : sim.activities.job;
    const near = t.letter ? 1.9 : job?.kind === 'beaconRun' ? BEACONS[job.gate]!.radius : isTrailRace(job) ? trailGateRadius(job) : waypointReach(t.x, t.z);
    return Math.hypot(t.x - p.x, t.z - p.z) < near ? null : t;
  }

  /** The offer the GPS leads to: that of the contact a call routed it to while they have one, else the first. */
  private routedOffer(sim: ViewState): MissionDef | undefined {
    const offers = sim.missions.offers();
    return offers.find((d) => d.giver === this.routeContact) ?? offers[0];
  }

  /** A line of dialogue or a title card is up (an incoming call waits for them). */
  get talking(): boolean {
    return this.timers.subtitle > 0 || this.bigCur !== null || this.bigQueue.length > 0;
  }

  private routeGoal(sim: ViewState): RouteGoal | null {
    if (this.waypoint) return { x: this.waypoint.x, z: this.waypoint.z, color: ROUTE_WAYPOINT };
    const objs = [...(sim.missions.active?.markers ?? []), ...sim.activities.objectives()];
    const o = objs[0];
    if (o) {
      const t = o.vehicle ?? o.character;
      return t ? { x: t.pos.x, z: t.pos.z, color: ROUTE_OBJECTIVE } : { x: o.x, z: o.z, color: ROUTE_OBJECTIVE, by: o.by };
    }
    // The local retry prompt is the next action after a failure. Sending the player
    // back across town at the same time would imply that trip is required to retry.
    if (sim.missions.active || sim.activities.busy || this.fade) return null;
    const letter = mailRoute(sim);
    if (letter) return { x: letter.x, z: letter.z, color: MAIL_COLOR, letter: letter.label };
    if (sim.missions.retryMenuOffer()) return null;
    const d = this.routedOffer(sim);
    if (!d) return null;
    const contact = contactById(d.giver);
    const { x, z } = giverPlace(sim.world, d);
    return { x, z, color: contact.color };
  }
}

/** The class the offer card of `def` wears for the contact who offers it (none off a marker). */
export function offerCardClass(def: MissionDef | undefined): string | null {
  return def ? contactById(def.giver).cssClass : null;
}

/** The prompt at a contact's marker: who offers what for how much, and how to start it. */
export function missionCard(def: MissionDef, start: string): string {
  const c = contactById(def.giver);
  return (
    `<div class="card-head"><span class="card-giver">${c.name}</span><span class="card-reward">${formatMoney(def.reward)}</span></div>` +
    `<div class="card-title">${escapeHtml(def.title)}</div><div class="card-blurb">${escapeHtml(def.blurb)}</div><div class="card-start">${start}</div>`
  );
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function weaponName(id: WeaponId): string {
  return WEAPONS[id].name;
}

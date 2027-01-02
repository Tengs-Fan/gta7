// First-time tutorial hints. Each hint is read once ever: once it has been
// on screen for half its time its id goes into Settings.hintsSeen, which is saved with the
// settings. A hint still waiting in the HUD's queue is not seen yet, so quitting, reloading or
// switching hints off before its turn brings it back next time. Game owns the system and updates
// it after Sim.update; the HUD's help queue decides when a hint appears (never over a message,
// never while a subtitle is up).

import { BOOK_CLUES } from '../sim/bookClues';
import { onEastElm } from '../world/eastElm';
import { hasPerk } from '../sim/activities/records';
import { HAIL_STARS } from '../sim/activities/taxiHail';
import { GARAGE_PRICE, GARAGE_SLOTS, propertyState } from '../sim/properties';
import { isGun, WEAPONS } from '../sim/specs';
import { OPAL_FALLS } from '../world/country/opalFalls';
import { diveSpot } from '../world/terrain';
import { playerOf, type PlayerView, type ViewState } from '../sim/viewState';
import { callers, WITNESS_RANGE } from '../sim/witnesses';
import type { InputDevice } from './glyphs';
import type { HintOptions } from './hud';

export interface HintHost {
  /** Tutorial hints are switched on in the settings. */
  enabled(): boolean;
  /** Ids of the hints already read (Settings.hintsSeen). */
  seen(): readonly string[];
  /** Records a read hint for good. */
  markSeen(id: string): void;
  /** Queues a hint on the HUD; false when the queue is full (the rule then tries again later). */
  show(html: string, duration: number, opts: HintOptions): boolean;
  /** Whether the HUD holds this hint, queued or on screen. */
  pending(id: string): boolean;
}

export interface HintFrame {
  /** Device of the last input. */
  device: InputDevice;
  /** The mouse is free in play although pointer lock is available, so the camera ignores it. */
  mouseFree: boolean;
}

interface Rule {
  id: string;
  /** HUD text; keys are named by their QWERTY binding and drawn for the active device. */
  text: string;
  duration: number;
  when(sim: ViewState, me: PlayerView, hints: HintSystem): boolean;
}

/** Hit a moment ago, on his feet with a gun in his hand. */
const underFire = (me: PlayerView): boolean => me.character.state === 'normal' && me.character.hurtTimer > 0 && isGun(me.character.inventory.current) && !me.down;

const RULES: readonly Rule[] = [
  // The rules that bite, each told once when it first matters (and, like the others, never over dialogue), none on a clock.
  {
    id: 'witness',
    text: "A witness is phoning the police: the orange <b>!</b> on your radar. Knock him down before he gets through, or you're wanted. Running off won't stop the call.",
    duration: 7,
    when: (sim, me) => calm(sim, me) && callers(sim).some((c) => near(me, c.pos.x, c.pos.z, WITNESS_RANGE * 2)),
  },
  {
    id: 'drive',
    text: 'Hold <kbd>Space</kbd> for the handbrake. <kbd>R</kbd> changes the radio station.',
    duration: 7,
    when: (_sim, me) => me.character.vehicle?.driver === me.character && !me.down,
  },
  {
    id: 'taxi',
    text: 'People at the curb wave down cabs: pull up beside one to take the fare. Or stop and press <kbd>T</kbd> for a taxi job.',
    duration: 8,
    when: (sim, me) => me.character.vehicle?.kind === 'taxi' && me.character.vehicle.driver === me.character && !me.down && me.wanted.level <= HAIL_STARS && !sim.activities.busy && !sim.missions.active,
  },
  {
    id: 'taxi:shift',
    text: 'Quicker trips pay more, and every fifth fare pays a $500 bonus. <kbd>T</kbd> ends the taxi job.',
    duration: 8,
    when: (sim, me) => sim.activities.job?.kind === 'taxi' && !me.down,
  },
  {
    id: 'star:phoned',
    text: 'A witness phoned that in. Knock a caller down before he gets through and his call is lost.',
    duration: 7,
    when: (sim, me) => calm(sim, me) && me.wanted.starCause === 'phoned',
  },
  {
    id: 'star:seen',
    text: 'An officer saw that. Carjacking, fights and gunfire count only when the police see them or a witness phones them in.',
    duration: 8,
    when: (sim, me) => calm(sim, me) && me.wanted.starCause === 'seen',
  },
  {
    id: 'star:always',
    text: 'Killing anyone but a gang member is always reported, seen or not, and so are attacks on the police and explosions.',
    duration: 8,
    when: (sim, me) => calm(sim, me) && me.wanted.starCause === 'always',
  },
  {
    id: 'lookBack',
    text: 'Hold <kbd>C</kbd> to see who is behind you.',
    duration: 6,
    when: (_sim, me) => me.wanted.level > 0 && !me.down && me.character.vehicle?.driver === me.character && me.character.vehicle.speed > 6,
  },
  {
    id: 'wanted',
    text: 'Break line of sight and leave the search area, or drive into a Spray Shack (S on the radar).',
    duration: 8,
    // Not while a mission pins the stars (WantedSystem.floor): neither way loses them then.
    when: (_sim, me) => me.wanted.level > 0 && me.wanted.floor === 0 && !me.down,
  },
  {
    id: 'stars2',
    text: "From two stars on officers shoot on sight, and if you're BUSTED from here they keep your guns as well as the bail.",
    duration: 8,
    // (Nor in a job whose stars are part of it: what they mean there is the job's to say.)
    when: (sim, me) => calm(sim, me) && me.wanted.level >= 2 && !STARS_OF_ITS_OWN.has(sim.missions.active?.def.id ?? '') && !hasPerk(me.progress, 'keepGuns'),
  },
  {
    id: 'spray',
    text: "A Spray Shack, the S on your radar: drive in where the police can't see you and a respray loses the stars, $100 a star.",
    duration: 8,
    when: (sim, me) => calm(sim, me) && me.wanted.level > 0 && me.wanted.floor === 0 && me.character.vehicle?.driver === me.character && sim.world.layout.pois.some((p) => p.kind === 'spray' && near(me, p.x, p.z, 70)),
  },
  {
    id: 'weapon',
    text: 'Right-click to aim, left-click to shoot. <kbd>R</kbd> reloads.',
    duration: 7,
    when: (_sim, me) => me.character.state === 'normal' && isGun(me.character.inventory.current) && !me.down,
  },
  {
    id: 'cover',
    text: 'Under fire, press <kbd>X</kbd> by a wall or a parked car to take cover. Right-click leans out to aim, left-click alone fires blind.',
    duration: 8,
    when: (_sim, me) => underFire(me) && !me.character.cover,
  },
  {
    id: 'roll',
    text: 'Move and press <kbd>Space</kbd> while aiming to roll: it throws off their aim.',
    duration: 7,
    when: (_sim, me) => underFire(me) && me.character.aimZoom,
  },
  {
    id: 'loan',
    text: "A contact's guns are a loan: what's left of them goes back when the job ends, pass or fail. Guns you buy are yours to keep.",
    duration: 8,
    when: (sim, me) => calm(sim, me) && me.id === 0 && !!sim.missions.active?.onLoan(me.character.inventory.current),
  },
  {
    id: 'gunshop',
    text: 'Bang Bang Guns, the G on your radar: guns, body armor and first aid. Whatever you buy is yours to keep.',
    duration: 7,
    when: (sim, me) => calm(sim, me) && me.id === 0 && me.wanted.level === 0 && me.progress.money >= WEAPONS.pistol.price && sim.interactions.markers.some((m) => m.kind === 'gunshop' && near(me, m.x, m.z, 35)),
  },
  {
    id: 'eastElmBooks',
    text: '7th Hand Books on East Elm has clues to hidden packages. Read them again in the map checklist.',
    duration: 7,
    when: (sim, me) => {
      const p = me.character;
      return !p.vehicle && onEastElm(sim.world.layout, p.pos.x, p.pos.z) &&
        me.wanted.level === 0 && !sim.missions.active && calm(sim, me) && me.progress.packages.length < BOOK_CLUES.length &&
        sim.interactions.markers.some(m => m.kind === 'books' && near(me, m.x, m.z, 32));
    },
  },
  {
    id: 'garage',
    text: `The safehouse garage is for sale: it keeps ${GARAGE_SLOTS} of your cars for good, with their paint and mods. Walk up to its door to buy it.`,
    duration: 8,
    when: (sim, me) => calm(sim, me) && me.id === 0 && me.wanted.level === 0 && !propertyState(me.progress).garage && me.progress.money >= GARAGE_PRICE && sim.interactions.markers.some((m) => m.kind === 'garage' && near(me, m.x, m.z, 35)),
  },
  {
    id: 'jobVehicle',
    text: 'This vehicle has a side job: stop and press <kbd>T</kbd> to start it. Pay rises with each level up to level 5, which also earns you a lasting perk.',
    duration: 8,
    when: (sim, me) => {
      const v = me.character.vehicle;
      return calm(sim, me) && !sim.missions.active && me.wanted.level === 0 && v?.driver === me.character && (v.spec.police || v.kind === 'ambulance' || v.kind === 'firetruck');
    },
  },
  {
    id: 'storyDone',
    text: 'Nobody has work for you any more: the story is over. Pause (<kbd>Esc</kbd>) > STATS lists what is left to find and do.',
    duration: 9,
    when: (sim, me) => calm(sim, me) && !sim.missions.active && sim.missions.defs.length > 0 && sim.missions.defs.every((d) => me.progress.hasDone(d.id)),
  },
  {
    id: 'cliffDive',
    text: 'Run towards deep water and jump with <kbd>Space</kbd>. A dive of more than 8 m pays $100 once per game day.',
    duration: 7,
    when: (sim, me) => {
      const at = diveSpot(sim.world.layout);
      const f = OPAL_FALLS;
      const aboveLake = sim.world.layout.plan.name === 'lakefront' && me.character.pos.y > f.y - 1
        && near(me, f.x, f.z, 12);
      return calm(sim, me) && me.wanted.level === 0 && !me.character.vehicle
        && (aboveLake || (at !== null && near(me, at.x, at.z, 14)));
    },
  },
  {
    id: 'health',
    text: 'Health is low: buy First Aid at Bang Bang Guns or save at the safehouse.',
    duration: 7,
    when: (sim, me) => lowHealth(me) && sim.interactions.canSave(me),
  },
  {
    id: 'health:restricted',
    text: 'Health is low: grab a health pickup or buy First Aid at Bang Bang Guns.',
    duration: 7,
    // Saving is unavailable during a mission, a rampage or a police chase. Keep this separate
    // from the safehouse lesson so reading it does not consume advice that only helps later.
    when: (sim, me) => lowHealth(me) && !sim.interactions.canSave(me),
  },
  {
    id: 'mouse',
    text: 'Click the game to control the camera.',
    duration: 5,
    when: (_sim, _me, hints) => hints.mouseFreeFor > 1,
  },
];

/** The jobs that bring their own stars, whatever he does. */
const STARS_OF_ITS_OWN: ReadonlySet<string> = new Set(['big_score', 'last_call']);

/** Not down, and on no clock: a mission's timer or a side job (whose own hints say what it needs). */
function calm(sim: ViewState, me: PlayerView): boolean {
  return !me.down && !sim.missions.active?.timer && !sim.activities.busy;
}

function near(me: PlayerView, x: number, z: number, r: number): boolean {
  const p = me.pos();
  return Math.hypot(p.x - x, p.z - z) < r;
}

function lowHealth(me: PlayerView): boolean {
  const p = me.character;
  return p.alive && !me.down && p.health < p.maxHealth * 0.35;
}

export class HintSystem {
  /** Seconds the mouse has been free in play on a keyboard (see HintFrame.mouseFree). */
  mouseFreeFor = 0;

  /** Id of the player slot the hints are for. */
  localPlayerId = 0;

  constructor(private readonly host: HintHost) {}

  /** Starts the system for the player in slot `localPlayerId` of a new game. */
  bind(localPlayerId = 0): void {
    this.mouseFreeFor = 0;
    this.localPlayerId = localPlayerId;
  }

  /** Call once per frame of play, after Sim.update. */
  update(dt: number, sim: ViewState, frame: HintFrame): void {
    // A pad player has no use for the mouse.
    this.mouseFreeFor = frame.mouseFree && frame.device === 'kb' ? this.mouseFreeFor + dt : 0;
    if (!this.host.enabled()) return;
    const me = playerOf(sim, this.localPlayerId);
    for (const r of RULES) {
      if (this.host.seen().includes(r.id) || this.host.pending(r.id) || !r.when(sim, me, this)) continue;
      this.host.show(r.text, r.duration, { id: r.id, valid: () => r.when(sim, playerOf(sim, this.localPlayerId), this), onRead: () => this.host.markSeen(r.id) });
    }
  }
}

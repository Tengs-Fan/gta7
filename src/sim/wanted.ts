// Wanted level: crimes generate heat, heat maps to stars, and breaking line of
// sight with the police for long enough clears it.

import { WATER_Y } from '../world/constants';
import { clamp, formatMoney } from '../core/math';
import { darkness } from './clock';
import { CALM_SIGHT, calmly, Description, DOUBT_RANGE_CAR } from './description';
import type { Character, Helicopter } from './entities';
import type { PlayerSlot } from './playerSlot';
import type { Sim } from './sim';

export type CrimeType =
  | 'carjack'
  | 'stealPoliceCar'
  /** Somebody's own boat, taken from its mooring. */
  | 'boatTheft'
  | 'hitPed'
  | 'assault'
  | 'assaultCop'
  | 'murder'
  | 'killGang'
  | 'killCop'
  | 'gunfire'
  | 'explosion'
  | 'destroyVehicle'
  | 'destroyPolice'
  | 'hitPolice'
  /** A shop's alarm (shops.ts). */
  | 'robbery';

interface CrimeDef {
  heat: number;
  /** 'cop': only counts when the police witness it. 'none': always reported. */
  witness: 'cop' | 'none';
  minLevel: number;
}

export const CRIMES: Readonly<Record<CrimeType, CrimeDef>> = {
  carjack: { heat: 70, witness: 'cop', minLevel: 1 },
  stealPoliceCar: { heat: 300, witness: 'none', minLevel: 2 },
  boatTheft: { heat: 50, witness: 'cop', minLevel: 1 },
  hitPed: { heat: 50, witness: 'cop', minLevel: 1 },
  assault: { heat: 40, witness: 'cop', minLevel: 1 },
  assaultCop: { heat: 70, witness: 'none', minLevel: 1 },
  murder: { heat: 140, witness: 'none', minLevel: 1 },
  killGang: { heat: 60, witness: 'cop', minLevel: 1 },
  killCop: { heat: 300, witness: 'none', minLevel: 2 },
  gunfire: { heat: 25, witness: 'cop', minLevel: 1 },
  explosion: { heat: 90, witness: 'none', minLevel: 1 },
  destroyVehicle: { heat: 60, witness: 'cop', minLevel: 1 },
  destroyPolice: { heat: 520, witness: 'none', minLevel: 2 },
  hitPolice: { heat: 40, witness: 'none', minLevel: 1 },
  robbery: { heat: 200, witness: 'none', minLevel: 2 },
};

/** Crimes against the police themselves: officers shoot back at any level for a while (see PoliceSystem). */
const COP_ASSAULTS: ReadonlySet<CrimeType> = new Set<CrimeType>(['assaultCop', 'killCop', 'hitPolice']);

/** Heat needed for each star (index = stars). */
export const STAR_HEAT = [0, 1, 260, 720, 1500, 3000] as const;
export const MAX_STARS = 5;
/** Crimes raise the level at once up to this many stars; above it, by one star per RISE_GAP seconds since the last rise. */
export const RISE_CAP_ABOVE = 2;
export const RISE_GAP = 8;
/** After every rise the units called in know where the player is for RESPONSE_BASE + RESPONSE_PER_STAR * stars seconds. */
export const RESPONSE_BASE = 4;
export const RESPONSE_PER_STAR = 3;
/**
 * At one and two stars the police are this much as hard on the player as they would be: what their bullets and rams do to
 * him and his car, how soon the next car joins the chase and how long they know where he is and look for him.
 */
export const LOW_STARS_FORCE = 0.77;
export const policeForce = (level: number): number => (level === 1 || level === 2 ? LOW_STARS_FORCE : 1);
/** Hiding inside the search area clears the stars too, after this many times the evade time. */
const HIDE_FACTOR = 2.6;
/** How far (m) officers see the player, in a car or on foot, given a clear line of sight. */
export const COP_SIGHT = 80;
/** ...and once they have lost him and look for him, among everybody else about, no further than this (m). */
export const SEARCH_SIGHT = 55;
/**
 * How far (m, along the ground) the helicopter crew sees (see heliSees): a car that outruns the helicopter
 * gets away from it. At night they make out only what is close below (HELI_NIGHT_SIGHT, straight-line) or in
 * the spotlight (within SPOT_SEE of its centre).
 */
export const HELI_SIGHT = 60;
export const HELI_NIGHT_SIGHT = 60;
/**
 * In cover (StaticWorld.coverAt: the corn maze, the barn) officers make out a target only within COVER_COP_SIGHT and the
 * helicopter crew only within COVER_HELI_SIGHT along the ground, whatever the line of sight: the rows hide him.
 */
export const COVER_COP_SIGHT = 10;
export const COVER_HELI_SIGHT = 15;
/** Radius (m) of the spotlight's pool of light on the ground (markers.ts draws it this size). */
export const SPOT_RADIUS = 5;
/**
 * The darkness (sim/clock.ts darkness) from which the helicopter shines its spotlight (markers.ts draws the beam from
 * then on) and its crew sees as at night (see heliSees): from about 18:53 to 06:02.
 */
export const SPOTLIGHT_DARK = 0.25;
/**
 * At night the crew makes out anything within this distance (m) of the spotlight's centre: the pool and its
 * glare. Close below the helicopter they see without it too (HELI_NIGHT_SIGHT).
 */
export const SPOT_SEE = 2 * SPOT_RADIUS;
/**
 * Seconds unseen outside the search area that lose the stars, per level (index = stars). The P10 fallback table:
 * 9 + 5 per star left 1-star escapes sticky (a flee-bot median of 29-30 s over 21 seeds, at the 30 s bound).
 */
const EVADE_TIME = [0, 10, 16, 20, 32, 46] as const;
/** At two stars another crew can find the player again, so ease the search timer a little further. */
const EVADE_EASE = [1, LOW_STARS_FORCE, 0.6, 1, 1, 1] as const;
/**
 * A getaway from GETAWAY_MIN_STARS or more pays GETAWAY_PER_STAR a star when the stars clear (see WantedSystem.update).
 * The flee bot, earning three stars by murders and running in a sports car with arrests on, loses them in 23 of 42 runs
 * (a median 62 s, 12 s more to earn them) and is busted or wasted in the rest: about $500 a minute after the bail and the
 * bills, between a taxi's $180 and the story's $1,300 to $1,700.
 */
export const GETAWAY_PER_STAR = 500;
export const GETAWAY_MIN_STARS = 3;

export class WantedSystem {
  level = 0;
  heat = 0;
  lastSeen = -999;
  lastSeenX = 0;
  lastSeenZ = 0;
  /** True while the police have lost sight of the player (stars flash). */
  searching = false;
  private sightTimer = 0;
  /** How he moved when they last had him in sight (m/s): a search goes on that way. */
  lastVX = 0;
  lastVZ = 0;
  /** What they look for (with streetCrime.gunfights). */
  readonly description = new Description();
  /** They look for him and he no longer looks as they have him. */
  private unlike = false;
  /** Missions can pin a minimum wanted level (e.g. during a heist). */
  floor = 0;
  /** Seconds spent unseen outside the search area. */
  private evadeClock = 0;
  /** Sim time until which the police know where the player is: the response phase after the level rises. */
  responseUntil = -Infinity;
  /** Sim time of the player's last attack on the police (assaultCop, killCop, hitPolice). */
  lastCopAssaultAt = -Infinity;
  /** The most serious crime reported in the latest frame that had one, this chase (the dispatcher names it). */
  lastCrime: CrimeType | null = null;
  private lastCrimeFrame = -1;
  /** Sim time of the last rise of the level, whatever raised it. */
  private lastRiseAt = -Infinity;
  /** How many times the player has shaken the police off. */
  evasions = 0;
  /**
   * This chase's getaway pays nothing: its stars were not all earned by crimes in free roam (something set the level: a
   * mission, a cheat such as COPMAGNET, the debug tools; a mission pinned a floor under it, or ran while it lasted), or
   * the player took to the sea during it, where no police unit follows (a Muskie from the Marina loses three stars in
   * 53 s with no risk at all: $1,400 a minute). Cleared as a new chase starts from no stars.
   */
  private unearned = false;
  /**
   * Why this chase's first star came (what the first-star hint explains): an officer saw the crime, a witness phoned it
   * in, or it is one always reported (CRIMES' witness 'none'). Null at 0 stars, and for stars a mission or a cheat set.
   */
  starCause: 'seen' | 'phoned' | 'always' | null = null;

  constructor(private readonly sim: Sim, readonly slot: PlayerSlot) {}

  evadeTime(level = this.level): number {
    const l = Math.max(0, Math.min(MAX_STARS, Math.round(level)));
    return EVADE_TIME[l]! * EVADE_EASE[l]!;
  }

  /**
   * Reports a crime at (x, z) by the player `by` (a slot, its id, or its character); the record of that slot changes,
   * whichever slot's system is called. Left out, the culprit is the slot this system belongs to (slot 0 for sim.wanted).
   */
  crime(type: CrimeType, x: number, z: number, by?: PlayerSlot | Character | number | null): void {
    const sim = this.sim;
    const culprit = by === undefined || by === null ? this.slot : sim.resolveSlot(by);
    if (culprit && culprit !== this.slot) {
      culprit.wanted.crime(type, x, z);
      return;
    }
    if (!sim.policeEnabled || this.slot.cheats.neverWanted || this.slot.down) return;
    const def = CRIMES[type];
    if (def.witness === 'cop' && !this.copWitness(x, z)) {
      // No officer saw it: a civilian who did may phone it in (witnesses.ts).
      if (sim.streetCrime.witnesses) sim.witnesses.witnessed(type, x, z, this.slot);
      return;
    }
    this.commit(type, x, z, def.witness === 'none' ? 'always' : 'seen');
  }

  /** A crime a witness phoned in (see WitnessSystem): it counts as if the police had seen it, where it happened. */
  reported(type: CrimeType, x: number, z: number): void {
    if (!this.sim.policeEnabled || this.slot.cheats.neverWanted || this.slot.down) return;
    this.commit(type, x, z, 'phoned');
  }

  private commit(type: CrimeType, x: number, z: number, cause: 'seen' | 'phoned' | 'always'): void {
    const sim = this.sim;
    const def = CRIMES[type];
    if (this.level === 0) this.starCause = cause;
    if (this.lastCrime === null || this.lastCrimeFrame !== sim.frame || def.heat >= CRIMES[this.lastCrime].heat) {
      this.lastCrime = type;
      this.lastCrimeFrame = sim.frame;
    }
    if (COP_ASSAULTS.has(type)) this.lastCopAssaultAt = sim.time;
    this.heat = Math.max(this.heat + def.heat, STAR_HEAT[Math.max(def.minLevel, this.level)]);
    this.see(x, z);
    this.rise(Math.max(this.heatLevel(), def.minLevel));
  }

  /** Sets the level directly (missions, cheats, tests): no step-by-step rise. */
  setLevel(level: number): void {
    const lvl = Math.max(0, Math.min(MAX_STARS, Math.round(level)));
    this.heat = STAR_HEAT[lvl];
    const pp = this.slot.pos();
    this.see(pp.x, pp.z);
    this.apply(lvl, true);
    if (lvl > 0) this.unearned = true;
  }

  /** What the player has begun goes on (the bank's vault, bank.ts): his heat is worth `level` stars from now, which rise one at a time as any crime's do. */
  atLeast(level: number): void {
    if (!this.sim.policeEnabled || this.slot.cheats.neverWanted || this.slot.down) return;
    this.heat = Math.max(this.heat, STAR_HEAT[level]!);
    this.told();
    this.rise(level);
  }

  /** Drops the wanted level, but never below a mission's floor (missions reset the floor themselves). */
  clear(): void {
    this.heat = STAR_HEAT[this.floor];
    this.apply(this.floor, true);
  }

  /** Stars the heat is worth. */
  private heatLevel(): number {
    for (let s = MAX_STARS; s >= 1; s--) if (this.heat >= STAR_HEAT[s]) return s;
    return 0;
  }

  /**
   * Raises the level towards `want`: up to RISE_CAP_ABOVE stars at once, above that one star at a time,
   * at least RISE_GAP seconds after the last rise (update() applies the rest of the heat later).
   */
  private rise(want: number): void {
    const target = Math.min(MAX_STARS, want);
    if (target <= this.level) return;
    if (target <= RISE_CAP_ABOVE) this.apply(target);
    else if (this.level < RISE_CAP_ABOVE) this.apply(RISE_CAP_ABOVE);
    else if (this.sim.time - this.lastRiseAt >= RISE_GAP) this.apply(this.level + 1);
  }

  private apply(level: number, force = false): void {
    if (level === this.level) return;
    if (!force && level < this.level) return;
    const prev = this.level;
    const sim = this.sim;
    this.level = level;
    this.searching = false;
    if (prev === 0) this.unearned = false;
    if (level > prev) {
      this.lastRiseAt = sim.time;
      this.responseUntil = sim.time + (RESPONSE_BASE + RESPONSE_PER_STAR * level) * policeForce(level);
    } else if (level === 0) {
      this.description.forget();
      this.responseUntil = -Infinity;
      this.lastCrime = null;
      this.starCause = null;
    }
    if (level > this.slot.progress.stats.maxWanted) this.slot.progress.stats.maxWanted = level;
    sim.events.emit('wanted', { level, previous: prev, ...this.slot.tag });
  }

  /** The police know where he is without seeing him: the robber still in the shop whose alarm rings (shops.ts). */
  told(): void {
    const p = this.slot.pos();
    if (this.level > 0) this.see(p.x, p.z);
  }

  private see(x: number, z: number): void {
    this.lastSeen = this.sim.time;
    this.lastSeenX = x;
    this.lastSeenZ = z;
    this.searching = false;
    this.evadeClock = 0;
    if (!this.sim.streetCrime.gunfights) return;
    const c = this.slot.character;
    const v = c.vehicle ?? c;
    this.lastVX = v.vel.x;
    this.lastVZ = v.vel.z;
    this.description.seen(c);
    this.unlike = false;
  }

  /**
   * He no longer looks as they have him (sim/description.ts): the officer nearest to him with a clear view looks twice, and
   * is sure after a while. The helicopter's crew see a figure or a car that is not the one they look for.
   */
  private lookTwice(c: Character, x: number, z: number, dt: number): boolean {
    const { world, characters } = this.sim;
    const gy = world.groundHeight(x, z) + 1.2;
    let best: Character | null = null;
    let near = Infinity;
    for (const o of characters) {
      if (o.removed || !o.isLaw || !o.alive) continue;
      const p = o.vehicle ? o.vehicle.pos : o.pos;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < near && d < DOUBT_RANGE_CAR && world.lineOfSight(p.x, p.y + 1.6, p.z, x, gy, z)) {
        near = d;
        best = o;
      }
    }
    const before = this.description.doubt;
    const sure = this.description.look(c, near, dt);
    if (best && !best.vehicle && before < 0.3 && this.description.doubt >= 0.3) this.sim.events.emit('callOut', { speaker: best, line: 'doubt' });
    return sure;
  }

  /** Radius of the police search area around the last sighting. */
  searchRadius(level = this.level): number {
    return 60 + level * 25;
  }

  /** Centre of the search area: the last sighting. */
  get searchCenter(): { x: number; z: number } {
    return { x: this.lastSeenX, z: this.lastSeenZ };
  }

  /** The player is beyond the search area around his last sighting. */
  get outside(): boolean {
    const pp = this.slot.pos();
    return Math.hypot(pp.x - this.lastSeenX, pp.z - this.lastSeenZ) > this.searchRadius();
  }

  /** The response phase after a rise: the police know where the player is, so he cannot slip away yet. */
  get inResponse(): boolean {
    return this.level > 0 && this.sim.time < this.responseUntil;
  }

  /**
   * How far the player is towards losing the stars, 0..1: unseen outside the search area for the evade
   * time, or unseen anywhere for HIDE_FACTOR times as long. 0 right after a sighting, during the response
   * phase and while a mission pins the level; the stars clear the moment it reaches 1.
   */
  evadeProgress(): number {
    if (this.level === 0 || this.floor > 0 || this.inResponse) return 0;
    return clamp(this.evadeRatio(), 0, 1);
  }

  private evadeRatio(): number {
    const t = this.evadeTime();
    return Math.max(this.evadeClock / t, (this.sim.time - this.lastSeen) / (HIDE_FACTOR * t));
  }

  /**
   * Any police officer, patrol car or helicopter that can see (x, z)? Officers within `range` (in cover within
   * COVER_COP_SIGHT), the helicopter as heliSees. Officers within `near` notice what happens there through a wall too
   * (they hear a crime that close). `y`: how high what they look for stands, where that is not the ground (on a roof, under
   * a bridge).
   */
  copWitness(x: number, z: number, range = 48, near = 8, y?: number): boolean {
    const sim = this.sim;
    const gy = Math.max(y ?? sim.world.groundHeight(x, z), WATER_Y) + 1.2;
    if (sim.world.coverAt(x, z)) range = Math.min(range, COVER_COP_SIGHT);
    for (const c of sim.characters) {
      if (c.removed || !c.isLaw || !c.alive) continue;
      const p = c.vehicle ? c.vehicle.pos : c.pos;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > range) continue;
      if (d < near || sim.world.lineOfSight(p.x, p.y + 1.6, p.z, x, gy, z)) return true;
    }
    for (const h of sim.helis) if (this.heliSees(h, x, z, y)) return true;
    return false;
  }

  /**
   * Can the crew of helicopter `h` make out (x, z)? Within HELI_SIGHT along the ground, with a clear line of
   * sight; at night (from SPOTLIGHT_DARK, while the beam is drawn) only in the spotlight (within SPOT_SEE of its
   * centre) or close below (HELI_NIGHT_SIGHT). In cover only within COVER_HELI_SIGHT.
   */
  heliSees(h: Helicopter, x: number, z: number, y?: number): boolean {
    const sim = this.sim;
    const ground = Math.hypot(h.pos.x - x, h.pos.z - z);
    if (h.removed || h.destroyed || ground > HELI_SIGHT || (ground > COVER_HELI_SIGHT && sim.world.coverAt(x, z))) return false;
    const gy = (y ?? sim.world.groundHeight(x, z)) + 1.2;
    if (darkness(sim.clock.hours) > SPOTLIGHT_DARK && Math.hypot(h.spotlight.x - x, h.spotlight.z - z) > SPOT_SEE && Math.hypot(h.pos.x - x, h.pos.y - gy, h.pos.z - z) > HELI_NIGHT_SIGHT) return false;
    return sim.world.lineOfSight(h.pos.x, h.pos.y - 1.5, h.pos.z, x, gy, z);
  }

  /**
   * What losing the stars now pays: GETAWAY_PER_STAR a star from GETAWAY_MIN_STARS, for stars all earned by crimes in
   * free roam and lost on land. Nothing otherwise, and nothing for a respray, a bust, a death or CHILLOUT, which clear
   * the stars another way. Waiting three stars out hidden pays too: it is no safer than driving (in Hollister Farm's
   * barn the police bust the player in 6 of 12 runs, in its corn maze 6 of 12 end busted or wasted and 3 never clear,
   * in the open all 12 are busted).
   */
  private getawayPay(): number {
    if (this.level < GETAWAY_MIN_STARS || this.unearned) return 0;
    return GETAWAY_PER_STAR * this.level;
  }

  update(dt: number): void {
    const sim = this.sim;
    if (this.floor > this.level && !this.slot.down) this.setLevel(this.floor);
    if (this.level === 0 || this.slot.down) return;
    const c = this.slot.character;
    if (this.floor > 0 || (this.slot.id === 0 && sim.missions.active) || c.state === 'swimming' || c.vehicle?.spec.class === 'boat') this.unearned = true;
    const pp = this.slot.pos();
    if (sim.time < this.responseUntil) {
      // The units just called in are told where he is.
      this.see(pp.x, pp.z);
    } else {
      this.sightTimer -= dt;
      if (this.sightTimer <= 0) {
        this.sightTimer = 0.3;
        // Only in sight: an officer on the far side of a wall, however near, does not see where the player hides (one
        // holding off from an armed player there kept the stars up for ever, never flashing, see PoliceSystem STANDOFF).
        const fights = sim.streetCrime.gunfights;
        const changed = fights && this.searching && this.description.changed(c);
        if (changed && !this.unlike && this.floor === 0) sim.events.emit('message', { text: `They are still looking for ${this.description.text}. Stay calm and keep your distance.`, duration: 5, ...this.slot.tag });
        this.unlike = changed;
        const sight = this.searching ? SEARCH_SIGHT * (fights && !c.vehicle && calmly(c) ? CALM_SIGHT : 1) : COP_SIGHT;
        if (changed ? this.lookTwice(c, pp.x, pp.z, 0.3) : this.copWitness(pp.x, pp.z, sight, 0, fights ? pp.y : undefined)) this.see(pp.x, pp.z);
      }
    }
    this.searching = sim.time - this.lastSeen > 2.5;
    // Heat that came in faster than the stars may rise: the next star once the police have him in sight.
    if (!this.searching && this.level >= RISE_CAP_ABOVE && this.heatLevel() > this.level && sim.time - this.lastRiseAt >= RISE_GAP) this.apply(this.level + 1);
    // The evasion clock only counts once the player has left the search area
    // around their last known position (or after a long time hiding).
    // Looking like somebody else he need not leave it.
    if (this.outside || this.unlike) this.evadeClock += dt;
    if (this.evadeRatio() >= 1 && this.floor === 0) {
      const pay = this.getawayPay();
      this.heat = 0;
      this.evasions++;
      this.apply(0, true);
      if (pay > 0) {
        this.slot.progress.addMoney(pay);
        sim.events.emit('money', { amount: pay, ...this.slot.tag });
      }
      sim.events.emit('message', { text: pay > 0 ? `You lost the cops. Getaway: ${formatMoney(pay)}.` : 'You lost the cops.', duration: 3, ...this.slot.tag });
    }
  }
}

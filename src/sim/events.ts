import type { DamageKind, HitPart, HitZone } from './combat';
import type { Character, PickupKind, Vehicle } from './entities';
import type { CallOut } from './gunfight';
import type { WeaponId } from './specs';
import type { GangId } from '../world/layout';
import type { StreetRunId, StreetRunMedal } from './streetRuns';

export type BigStyle = 'title' | 'passed' | 'failed' | 'wasted' | 'busted' | 'stunt' | 'info';
export type HitKind = 'none' | 'world' | 'flesh' | 'vehicle';

/**
 * Event types about one player (his HUD, money, wanted level, respawn, activities) rather than the world: their payload's
 * `playerId` names the slot (absent: slot 0), and a server sends them to that player only.
 */
export const PLAYER_SCOPED_EVENTS: ReadonlySet<string> = new Set([
  'money', 'wanted', 'dispatch', 'wasted', 'busted', 'respawn', 'message', 'subtitle', 'big', 'objective', 'stunt',
  'shopOpen', 'screenOpen', 'saveRequested', 'sprayed', 'fade', 'missionStarted', 'missionEnded', 'activityEnded',
  'activityMilestone', 'streetRunCountdown', 'streetRunCheckpoint', 'streetRunFinished', 'slept', 'homeRadio',
]);

/** The player an event is about; absent means player slot 0, the single-player seat. */
export interface PlayerScoped {
  playerId?: number;
}

/** A multiplayer client's events name an entity it has no object for (outside its interest set) by id: `attackerId` beside a null `attacker`. */
export interface UnresolvedIds {
  attackerId?: number;
  killerId?: number;
}

/** Everything the presentation layer (renderer, audio, HUD) reacts to. Events about one player carry `playerId`. */
export interface SimEvents {
  /** One bullet, pellet or rocket launch; `pellet` is its 0-based index within the trigger pull (0 for single-shot weapons and helicopter rounds). */
  shot: { shooter: Character | null; weapon: WeaponId; fx: number; fy: number; fz: number; tx: number; ty: number; tz: number; hit: HitKind; nx: number; ny: number; nz: number; pellet: number } & PlayerScoped;
  /** Exactly one per trigger pull of a gun (player, NPC, rocket launch) from the muzzle along the aim before spread. Not for melee or helicopter rounds. */
  weaponFired: { shooter: Character | null; weapon: WeaponId; x: number; y: number; z: number; dx: number; dy: number; dz: number; pellets: number } & PlayerScoped;
  /** Every hit CombatSystem.damageCharacter applies, also one the armour absorbed completely; (dirX, dirZ) is the normalised hit direction, 0 when it has none. */
  damage: { victim: Character; attacker: Character | null; healthLoss: number; armourLoss: number; kind: DamageKind; zone: HitZone; part?: HitPart; killed: boolean; dirX: number; dirZ: number } & PlayerScoped & UnresolvedIds;
  explosion: { x: number; y: number; z: number; radius: number };
  /** A firework leaves (x, y, z) and bursts at (tx, ty, tz) `flight` s later; `size` 1 is a big one. For show only (missions/fireworks.ts). */
  firework: { x: number; y: number; z: number; tx: number; ty: number; tz: number; flight: number; color: number; size: number };
  /** `notes` banknotes fly up out of (x, y, z). For show only: none can be picked up. */
  cash: { x: number; y: number; z: number; notes: number };
  impact: { x: number; y: number; z: number; strength: number; vehicle: Vehicle | null };
  blood: { x: number; y: number; z: number; dx: number; dy: number; dz: number };
  melee: { x: number; y: number; z: number; hit: boolean };
  propBroken: { index: number; dirX: number; dirZ: number };
  /** Knocked-over props stood up again (the county's cows at dawn, sim/farms.ts), by prop index. */
  propsRestored: { indices: number[] };
  /** A vehicle grinding along a wall or another vehicle (at most 15 per second per vehicle); a grinding pair is reported once, for the faster car, with the slower as `other`. */
  scrape: { x: number; y: number; z: number; speed: number; vehicle: Vehicle; other?: Vehicle | null };
  splash: { x: number; y: number; z: number; big: boolean };
  /** A lightning strike in a storm, `dist` metres from the player (for the flash and the thunder's delay). */
  lightning: { x: number; z: number; dist: number };
  horn: { vehicle: Vehicle };
  /** A player's horn at the Moonbeam Drive-In during a reel (sim/driveIn.ts): the cars round him flash him and shush. */
  driveInShush: { x: number; z: number };
  /** The payphone at the end of Hollister Lane rings once, at (x, y, z) (sim/payphone.ts): every few seconds while it rings. */
  payphoneRing: { x: number; y: number; z: number };
  ferrySignal: { kind: 'bell' | 'horn'; x: number; y: number; z: number };
  stillhousePower: { wheel: { x: number; z: number }; latch: { x: number; z: number }; y: number };
  generatorCut: { x: number; y: number; z: number };
  ratchet: { x: number; y: number; z: number };
  /** A quiet exchange at the pickup rail, spatial like other bystanders. */
  coffee: { speaker: Character; line: 'coffee' | 'thanks' };
  /** `victim`: the driver pulled out of it, when it was jacked. */
  vehicleEnter: { vehicle: Vehicle; character: Character; jacked: boolean; victim: Character | null };
  vehicleExit: { vehicle: Vehicle; character: Character };
  vehicleDestroyed: { vehicle: Vehicle };
  /** `playerId`: the killer's slot, when a player made the kill (world events of a player's doing carry it too: shot, weaponFired, damage). */
  characterKilled: { victim: Character; killer: Character | null } & PlayerScoped & UnresolvedIds;
  pickup: { kind: PickupKind; x: number; y: number; z: number };
  money: { amount: number } & PlayerScoped;
  wanted: { level: number; previous: number } & PlayerScoped;
  /** A police radio line for the HUD's dispatch scanner (never a subtitle). */
  dispatch: { text: string } & PlayerScoped;
  wasted: PlayerScoped;
  busted: PlayerScoped;
  respawn: { where: 'hospital' | 'police' } & PlayerScoped;
  message: { text: string; duration: number } & PlayerScoped;
  subtitle: { speaker: string; text: string; duration: number } & PlayerScoped;
  big: { text: string; sub: string; style: BigStyle; duration: number } & PlayerScoped;
  objective: { text: string } & PlayerScoped;
  stunt: { airTime: number; distance: number; bonus: number; unique: boolean } & PlayerScoped;
  shopOpen: { poi: string } & PlayerScoped;
  /** A sim-side marker asks the game to open one of its screens (ui/screens registry), e.g. 'exportBoard' or 'customs'. */
  screenOpen: { screen: string } & PlayerScoped;
  saveRequested: { poi: string } & PlayerScoped;
  /** The clock has just gone on by a night in the flat's bed (sim/home.ts). */
  slept: PlayerScoped;
  /** The player turns the knob of the radio in his flat. */
  homeRadio: PlayerScoped;
  sprayed: { cost: number } & PlayerScoped;
  scream: { x: number; y: number; z: number };
  /** Someone has just dashed out of the way of a car a player is driving at him (PedSystem.dodge): where his head is, and his id. */
  pedDodge: { x: number; y: number; z: number; who: number };
  /** Someone (`who`, a character's id) a player on foot has walked into. */
  pedBumped: { x: number; y: number; z: number; who: number };
  missionStarted: { id: string; title: string } & PlayerScoped;
  missionEnded: { id: string; passed: boolean; news?: string } & PlayerScoped;
  /** A side activity is over, whatever the outcome. */
  activityEnded: { kind: string } & PlayerScoped;
  /** A paid side-activity milestone, after all of its cash, bonuses and progress have been committed. */
  activityMilestone: { kind: string; reward: number } & PlayerScoped;
  streetRunCountdown: { count: 0 | 1 | 2 | 3 } & PlayerScoped;
  streetRunCheckpoint: { index: number; total: number; elapsed: number } & PlayerScoped;
  /** Emitted after cash and records are committed, so autosave sees the result. */
  streetRunFinished: { id: StreetRunId; time: number; medal: StreetRunMedal; personalBest: boolean; reward: number } & PlayerScoped;
  reload: { character: Character };
  /** One of a crew in a gunfight shouts to the others (gunfight.ts). */
  callOut: { speaker: Character; line: CallOut };
  /** A grenade or molotov leaves the hand of `by` at (x, y, z). */
  thrown: { by: Character; weapon: WeaponId; x: number; y: number; z: number };
  /** A molotov's bottle breaks. */
  glassBreak: { x: number; y: number; z: number };
  /** A ground fire (a molotov's) starts at (x, y, z). */
  fireStarted: { x: number; y: number; z: number };
  /** A war between two street gangs starts (or ends) at the border of their turfs near (x, z). */
  gangWar: { a: GangId; b: GangId; x: number; z: number; started: boolean };
  /** A police spike strip bursts a tyre (wheel 0-3: front left, front right, rear left, rear right). */
  tyreBurst: { vehicle: Vehicle; wheel: number; x: number; y: number; z: number };
  /** Police set up a roadblock across the road at (x, z). */
  roadblock: { x: number; z: number; strip: boolean };
  /** A comic takes the mic, lands a joke or closes a set at Club Orbit. */
  orbitCrowd: { kind: 'prepare' | 'chuckle' | 'laugh' };
  /** A shop's door bell as someone comes in, or its till's drawer (shops.ts). */
  shopSound: { x: number; y: number; z: number; kind: 'bell' | 'till' };
  /** A player takes the till's bag ($ `amount`) from the counter of the shop at `shop` in world.places.list (shops.ts). */
  tillTaken: { shop: number; amount: number; playerId?: number };
  /** A robbed shop's alarm goes off at (x, y, z) and rings for `seconds` (shops.ts). */
  shopAlarm: { x: number; y: number; z: number; seconds: number };
  /** A witness starts (or ends: through, or stopped) a call to the police about a crime at (x, z). */
  witnessCall: { caller: Character; x: number; z: number; started: boolean };
  /**
   * A pedestrian starts waving down the taxi a player drives (or a waiting fare sees his cab coming), or gives up on
   * it: missed when the cab left him standing.
   */
  taxiHail: { caller: Character; x: number; y: number; z: number; started: boolean; missed: boolean };
  /** The player's car hit `vehicle` hard enough to jolt it by deltaV (m/s). */
  vehicleRammed: { vehicle: Vehicle; by: Character; deltaV: number };
  /** `by`, a player, is pushing `vehicle` along with his car: its driver has something to say (sim/shoved.ts). */
  driverShoved: { vehicle: Vehicle; by: Character };
  fade: { duration: number } & PlayerScoped;
}

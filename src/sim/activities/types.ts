import type { Character, Vehicle } from '../entities';
import type { PlayerSlot } from '../playerSlot';
import type { Sim } from '../sim';
import type { PlayerView, ViewState } from '../viewState';
import type { StaticWorld } from '../../world/staticWorld';
import type { RampageJob } from './rampage';
import type { StreetRunJob } from './streetRun';
import type { TaxiJob } from './taxi';
import type { VigilanteJob } from './vigilante';
import type { AmbulanceJob } from './ambulance';
import type { CourierJob } from './courier';
import type { ExportJob } from './carExport';
import type { FireJob } from './firefighter';

export interface Objective {
  x: number;
  z: number;
  label: string;
  /** Blip / marker colour. */
  color: number;
  radius: number;
  /** The location has its own visible marker. Keep its navigation target without the generic ring. */
  worldMarker?: false;
  /** The GPS leads there by the junction at this point, while that is hardly longer than the shortest way. */
  by?: { x: number; z: number };
  /** Follow an entity instead of a fixed point. */
  vehicle?: Vehicle | null;
  character?: Character | null;
}

/** The running activity's state; `kind` names the ActivityDef that owns it. */
export interface ActivityJob {
  kind: string;
}

/**
 * Job state by kind. An activity that adds a `declare module './types'` entry here is part of the `Activities.job`
 * union, so callers narrow on `job.kind` as they do for the built-in four.
 */
export interface JobKinds {
  taxi: TaxiJob;
  vigilante: VigilanteJob;
  rampage: RampageJob;
  streetRun: StreetRunJob;
  ambulance: AmbulanceJob;
  firefighter: FireJob;
  courier: CourierJob;
  carExport: ExportJob;
}

export type Job = JobKinds[keyof JobKinds];

/** The player's seat in the sim; today the player's Character. */
export type ActivitySlot = Character;

export type CancelReason = 'wasted' | 'busted' | 'mission';

/** What a def sees of the facade. Defs are shared by every Sim, so all per-run state lives in the job or the sim. */
export interface ActivityHost {
  /** The sim as this host's player sees it (see slotSim): sim.player, sim.progress and the like are his. */
  readonly sim: Sim;
  /** The player slot whose job this host runs. */
  readonly slot: PlayerSlot;
  /** The host of another slot's job (listeners attached once, by slot 0's host, look up the job a kill counts for). */
  hostOf(slot: PlayerSlot): ActivityHost;
  /** The running job; a def's `start` sets it. */
  job: ActivityJob | null;
  say(text: string, duration?: number): void;
  /** Ends the running job: its def's `end` runs, then `activityEnded` and the text. */
  end(text: string): void;
  /**
   * The job holds still for the player, out of its car by a way out that may yet be undone (exitUndoable), as long as
   * that car can take him back: it still drives, nobody else sits at its wheel, and he is in no other vehicle.
   */
  waitsForPlayer(car: Vehicle): boolean;
}

export interface ActivityDef<J extends ActivityJob = ActivityJob> {
  readonly kind: J['kind'];
  /** Said when the job key ends the running job. Absent: the key leaves it running. */
  readonly toggleEndText?: string;
  /**
   * Which def the job key tries first: higher goes first, equals in registration order. Default 0; the street run is
   * -1 so that it stays the fallback for any vehicle nobody else claims.
   */
  readonly priority?: number;
  /** The job carries on on foot: E at a marker does not end it (as it does a vehicle job the player got out of). */
  readonly onFoot?: boolean;
  /** Whether the job key starts this activity for a player in `vehicle`. The first registered def to say yes is the one. */
  canStart(host: ActivityHost, slot: ActivitySlot, vehicle?: Vehicle | null): boolean;
  /** The prompt offered while `canStart` holds, or null when the activity is not on offer right now. */
  prompt(host: ActivityHost, slot: ActivitySlot, vehicle?: Vehicle | null): string | null;
  /** Begins the activity (setting `host.job`); false when it refuses. `arg` is the activity's own parameter. */
  start(host: ActivityHost, slot: ActivitySlot, vehicle?: Vehicle | null, arg?: string): boolean;
  /** Once per sim update while the job runs. */
  update(host: ActivityHost, job: J, dt: number): void;
  /** Cleans up after the job; the job is already cleared and `activityEnded` follows. */
  end(host: ActivityHost, job: J, reason: string): void;
  objectives(job: J): Objective[];
  status(job: J): string | null;
  /** The text that closes the job when the game ends it (death, arrest, a mission starting). Absent: '' for a mission, 'Job over.' otherwise. */
  abortText?(reason: CancelReason): string;
  /**
   * Whether `passenger` keeps his seat when the job's player takes the wheel of `vehicle` (getting back into the job's
   * car). Absent or false: he gets out, as every passenger does when the player takes a wheel.
   */
  keepsAboard?(job: J, passenger: Character, vehicle: Vehicle): boolean;
  /** Called once as each Activities facade is built (with slot 0's host), for listeners the activity keeps on the sim. */
  attach?(host: ActivityHost): void;
  /**
   * Where the activity is taken up, for its icon on the map: its letter or icon (BLIP_ICONS in ui/mapRender.ts), the name
   * its legend row and a hover give it, and the player's best time, which a hover shows too (none yet: undefined).
   * Absent: no icon. A site with a plan is only shown on that street plan.
   */
  readonly site?: { label: string; name: string; best?(me: PlayerView): string | undefined; plan?: string; at(world: StaticWorld): { x: number; z: number } };
  /** Its row in the completion checklist (map screen, STATS): what counts as done of how much. Absent: no row. */
  completion?(view: ViewState, me: PlayerView): { label: string; done: number; total: number } | null;
}

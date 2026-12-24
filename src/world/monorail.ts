// AzurLink: a three-car monorail on a beam 10 m over Cartier Canal, from a station on the north promenade to one on the
// south, over every street bridge. The line is pure data, and the train runs to a timetable: where it is is a function
// of sim time alone, so every sim and every multiplayer client puts it in the same place without a snapshot.

import { CANAL_RUN } from './constants';
import { frameAt, IDENTITY, inPlanRect, toWorld, worldHeading, type Frame } from './frame';
import type { CityLayout, Rect } from './layout';
import { lineLength, pointAt } from './outline';

/** The train's three cars, nose to tail along the beam (m). */
export const CAR_LENGTH = 10.4;
export const CAR_GAP = 0.6;
export const TRAIN_LENGTH = 3 * CAR_LENGTH + 2 * CAR_GAP;
/** The cars' width and their body's height above the floor (m). */
export const CAR_WIDTH = 3;
export const CAR_HEIGHT = 3.1;
/** Cruising speed (m/s), seconds at each station, and the metres it eases in and out of them over. */
export const TRAIN_SPEED = 15;
export const TRAIN_DWELL = 20;
export const TRAIN_EASE = 30;
/** The beam runs on this far (m) past the train's end at each station. */
export const BEAM_OVERRUN = 1.5;
/** Pylons stand this far (m) clear of every deck over the canal. */
const PYLON_CLEAR = 3;
/** The longest span (m) between two pylons in one stretch of open water. */
const PYLON_SPAN = 40;
/** A station's stair tower: its footprint (m) on the bank and its height. */
const TOWER_W = 7;
const TOWER_D = 8;
export const TOWER_H = 13.6;
/** The platform's and the walkway's slab under their floor (m). */
export const PLATFORM_SLAB = 0.45;
/** The platform's width beside the train (m), and the walkway's over to the tower. */
const PLATFORM_W = 4;
const WALKWAY_W = 4;
/**
 * The train stops with its middle this far (m) in from the land's end, standing over the ring road's bridge with its
 * platform reaching out over the promenade: the footbridges and the south stunt ramp's run-out lane stay clear of it.
 */
const STOP_IN = 37;
/** A station's tower stands this far (m) from the stop along the canal, on the promenade's bank. */
const TOWER_OFF = 13;
/** The foot of its stairs is this far (m) out from its door, on the side away from the canal. */
const FOOT_OUT = 2.4;

export interface MonorailStation {
  name: string;
  /** Where the middle of the train stops: metres along the line, and in the world. */
  s: number;
  x: number;
  z: number;
  /** Its plan, turned as the line runs there: `tower` and `platform` are in it. */
  frame: Frame;
  /** The side of the beam its platform is on: 1 east, -1 west. */
  side: 1 | -1;
  /** The stair tower on the bank, from the ground up to TOWER_H. */
  tower: Rect;
  /** The platform beside the train and the walkway over the water to the tower, their floor at beamY. */
  platform: Rect[];
  /** The foot of the stairs, out from the tower's door on the side away from the canal: where the ride is taken and where it leaves you, facing away from the tower. */
  foot: { x: number; z: number; heading: number };
}

export interface Monorail {
  /** The beam's line down the canal on a plan that bends, x, z pairs from north to south. On the grid it is null: the beam runs straight at `x`, and metres along it are the world's z. */
  line: Float64Array | null;
  x: number;
  /** The top of the beam: the cars' floor and the platforms'. */
  beamY: number;
  /** Where the middle of the train stops at the north and the south station: metres along the line. */
  s0: number;
  s1: number;
  /** `s` metres along the line, turned as it runs there. */
  pylons: Array<{ s: number; x: number; z: number; heading: number }>;
  /** North first. */
  stations: MonorailStation[];
}

/** The line before buildMonorail lays it (the layout's first draft). */
export function noMonorail(): Monorail {
  return { line: null, x: 0, beamY: 0, s0: 0, s1: 0, pylons: [], stations: [] };
}

/** The place `s` metres along the line, and the way south there. */
export function railAt(m: Pick<Monorail, 'line' | 'x'>, s: number): { x: number; z: number; heading: number } {
  if (!m.line) return { x: m.x, z: s, heading: 0 };
  const p = pointAt(m.line, s);
  return { x: p.x, z: p.z, heading: Math.atan2(p.dx, p.dz) };
}

/** The train's three cars with its middle `s` metres along the line, the northern one first: each lies on the beam by its two ends. */
export function carsAt(m: Monorail, s: number): Array<{ s: number; x: number; z: number; heading: number }> {
  return [-1, 0, 1].map((k) => {
    const at = s + k * (CAR_LENGTH + CAR_GAP);
    if (!m.line) return { s: at, x: m.x, z: at, heading: 0 };
    const [a, b] = [railAt(m, at - CAR_LENGTH / 2), railAt(m, at + CAR_LENGTH / 2)];
    return { s: at, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, heading: Math.atan2(b.x - a.x, b.z - a.z) };
  });
}

/** The decks over the canal (bridges, footways, the footbridges) as merged z ranges, north to south. */
function deckSpans(layout: CityLayout, x0: number, x1: number): Array<[number, number]> {
  const spans = layout.decks
    .filter((d) => d.rect.minX < x1 && d.rect.maxX > x0)
    .map((d): [number, number] => [d.rect.minZ, d.rect.maxZ])
    .sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else out.push([s[0], s[1]]);
  }
  return out;
}

/** What the beam crosses on a plan that bends, as stretches of the line from `s0` to `s1`: the decks and any dry land. */
function crossings(layout: CityLayout, line: Float64Array, s0: number, s1: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let from = NaN;
  for (let s = s0; s <= s1 + 0.25; s += 0.25) {
    const p = pointAt(line, s);
    // (PYLON_CLEAR is kept along the line; across it a bridge at a slant comes nearer.)
    const over = s <= s1 && (layout.shape!.isLand(p.x, p.z) || layout.decks.some((d) => inPlanRect(d.frame, d.rect, p.x, p.z, 1)));
    if (over && Number.isNaN(from)) from = s;
    if (!over && !Number.isNaN(from)) {
      out.push([from, s]);
      from = NaN;
    }
  }
  return out;
}

/** AzurLink along Cartier Canal: the beam on its middle line, a pylon pair round every bridge, a station on each promenade. */
export function buildMonorail(layout: CityLayout): void {
  const canal = layout.water.find((w) => w.name === 'Cartier Canal')!.bounds;
  const x = (canal.minX + canal.maxX) / 2;
  const b = layout.bounds;
  const { shape } = layout;
  const line = shape?.canal ?? null;
  let s0 = b.landMinZ + STOP_IN;
  let s1 = b.landMaxZ - STOP_IN;
  if (line) {
    // As far beyond the ring road's middle as on the grid, where the canal's line has its first and its last junction.
    s0 += CANAL_RUN - layout.hLines[0]!.pos;
    s1 += lineLength(line) - CANAL_RUN - layout.hLines[layout.n]!.pos;
  }
  const end = TRAIN_LENGTH / 2 + BEAM_OVERRUN;
  // Pylons in each stretch of open water under the beam: one at either end, PYLON_CLEAR off the decks, and more between
  // them at most PYLON_SPAN apart.
  const pylons: Monorail['pylons'] = [];
  const stand = (s: number) => pylons.push({ s, ...railAt({ line, x }, s) });
  const spans = line ? crossings(layout, line, s0 - end, s1 + end) : deckSpans(layout, canal.minX, canal.maxX);
  let from = s0 - end;
  for (const [d0, d1] of [...spans, [s1 + end, s1 + end] as [number, number]]) {
    const a = Math.max(from, s0 - end) + PYLON_CLEAR;
    const c = Math.min(d0, s1 + end) - PYLON_CLEAR;
    from = Math.max(from, d1);
    if (c < a) continue;
    // A short stretch takes one pylon in its middle.
    if (c - a < 10) {
      stand((a + c) / 2);
      continue;
    }
    const n = Math.ceil((c - a) / PYLON_SPAN) + 1;
    for (let k = 0; k < n; k++) stand(a + ((c - a) * k) / (n - 1));
  }
  // A platform runs the train's length and on to the pylons just past either end of it, whose heads hold it up.
  const span = (s: number): [number, number] => {
    let from = s - TRAIN_LENGTH / 2 - 0.5;
    let to = s + TRAIN_LENGTH / 2 + 0.5;
    for (const p of pylons) {
      if (p.s > from - 5 && p.s < from) from = p.s - 0.8;
      if (p.s < to + 5 && p.s > to) to = p.s + 0.8;
    }
    return [from - s, to - s];
  };
  const half = shape ? shape.canalHalf : (canal.maxX - canal.minX) / 2;
  const station = (name: string, s: number, side: 1 | -1, landward: 1 | -1, back: number, off: number): MonorailStation => {
    const { x, z, heading } = railAt({ line, x: layout.monorail.x }, s);
    const frame = line ? frameAt(x, z, x, z, heading) : IDENTITY;
    // The tower stands on the bank, `back` m from the quay; the walkway meets it halfway along.
    const tx0 = x + side * (half + back);
    const tx1 = tx0 + side * TOWER_W;
    const tz = z - landward * off;
    const tower = { minX: Math.min(tx0, tx1), minZ: tz - TOWER_D / 2, maxX: Math.max(tx0, tx1), maxZ: tz + TOWER_D / 2 };
    const edge = x + side * (CAR_WIDTH / 2 + 0.2);
    const outer = edge + side * PLATFORM_W;
    const [p0, p1] = span(s);
    const platform = [
      { minX: Math.min(edge, outer), minZ: z + p0, maxX: Math.max(edge, outer), maxZ: z + p1 },
      { minX: Math.min(outer, tx0), minZ: tz - WALKWAY_W / 2, maxX: Math.max(outer, tx0), maxZ: tz + WALKWAY_W / 2 },
    ];
    const foot = { ...toWorld(frame, tx1 + side * FOOT_OUT, tz), heading: worldHeading(frame, (side * Math.PI) / 2) };
    return { name, s, x, z, frame, side, tower, platform, foot };
  };
  /** On a plan that bends: the nearest to where the grid has it that the tower and the foot of its stairs stand clear, and short of the platform's end. */
  const placed = (name: string, s: number, side: 1 | -1, landward: 1 | -1, back: number): MonorailStation => {
    if (!line) return station(name, s, side, landward, back, TOWER_OFF);
    const tries = [0, 1, -1, 2, -2, 3, -3].flatMap((o) => Array.from({ length: 16 }, (_, k) => station(name, s, side, landward, 2 + k, TOWER_OFF + o)));
    const at = tries.find((t) => clear(layout, t));
    if (!at) throw new Error(`No room for ${name} station`);
    return at;
  };
  layout.monorail = { line, x, beamY: 9.6, s0, s1, pylons, stations: [] };
  // Seaview's tower steps back off the line of the promenade's tree beside it.
  layout.monorail.stations.push(placed('Northshore', s0, 1, 1, 2), placed('Seaview', s1, -1, -1, 10));
}

/** Whether a station's tower and the foot of its stairs stand on land, off the streets and the decks, and clear of every prop. */
function clear(layout: CityLayout, { frame: f, tower: t, foot }: MonorailStation): boolean {
  const shape = layout.shape!;
  const dry = (x: number, z: number) => shape.isLand(x, z) && !shape.isRoad(x, z) && !layout.decks.some((d) => inPlanRect(d.frame, d.rect, x, z, 0.5));
  for (let i = 0; i <= 4; i++) for (let k = 0; k <= 4; k++) {
    const p = toWorld(f, t.minX - 0.5 + ((t.maxX - t.minX + 1) * i) / 4, t.minZ - 0.5 + ((t.maxZ - t.minZ + 1) * k) / 4);
    if (!dry(p.x, p.z)) return false;
  }
  return dry(foot.x, foot.z) && !layout.props.some((p) => inPlanRect(f, t, p.x, p.z, 1.6) || Math.hypot(p.x - foot.x, p.z - foot.z) < 2.2);
}

/** Seconds the train takes to ease up to TRAIN_SPEED over TRAIN_EASE m (and down again). */
const EASE_TIME = (2 * TRAIN_EASE) / TRAIN_SPEED;
const ACCEL = (TRAIN_SPEED * TRAIN_SPEED) / (2 * TRAIN_EASE);

/** Seconds from one station to the other. */
export function runTime(m: Monorail): number {
  return 2 * EASE_TIME + (m.s1 - m.s0 - 2 * TRAIN_EASE) / TRAIN_SPEED;
}

/** Seconds of the timetable's round: a dwell at the north station, the run south, a dwell at the south one, the run back. */
export function trainPeriod(m: Monorail): number {
  return 2 * (TRAIN_DWELL + runTime(m));
}

export interface TrainState {
  /** The middle of the train: metres along the line (railAt, carsAt). */
  s: number;
  /** The way it runs, or runs next from a station: 1 south, -1 north. */
  dir: 1 | -1;
  speed: number;
  /** Seconds left at the station it stands at, doors open; 0 between stations. */
  dwell: number;
  /** The station it stands at (0 north, 1 south), or -1 between them. */
  station: number;
}

/** Where the train is at sim time `t`. */
export function trainAt(m: Monorail, t: number): TrainState {
  const run = runTime(m);
  const period = trainPeriod(m);
  const at = ((t % period) + period) % period;
  const half = TRAIN_DWELL + run;
  const back = at >= half;
  const u = back ? at - half : at;
  const dir = back ? -1 : 1;
  if (u < TRAIN_DWELL) return { s: back ? m.s1 : m.s0, dir, speed: 0, dwell: TRAIN_DWELL - u, station: back ? 1 : 0 };
  const tau = u - TRAIN_DWELL;
  let along: number;
  let speed: number;
  if (tau < EASE_TIME) {
    along = 0.5 * ACCEL * tau * tau;
    speed = ACCEL * tau;
  } else if (tau > run - EASE_TIME) {
    const left = run - tau;
    along = m.s1 - m.s0 - 0.5 * ACCEL * left * left;
    speed = ACCEL * left;
  } else {
    along = TRAIN_EASE + TRAIN_SPEED * (tau - EASE_TIME);
    speed = TRAIN_SPEED;
  }
  return { s: back ? m.s1 - along : m.s0 + along, dir, speed, dwell: 0, station: -1 };
}

/** Seconds from sim time `t` until the train next leaves `station` (0 north, 1 south). */
export function nextDeparture(m: Monorail, station: number, t: number): number {
  const period = trainPeriod(m);
  const leaves = station === 0 ? TRAIN_DWELL : 2 * TRAIN_DWELL + runTime(m);
  return (((leaves - t) % period) + period) % period;
}

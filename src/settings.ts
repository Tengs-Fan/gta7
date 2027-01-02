// User settings and save-game persistence (localStorage, defensively guarded).

import { highBenchmark } from './benchmark/mode';
import { DEFAULT_BINDINGS, parseBindings, type KeyBindings } from './input/bindings';
import type { QualitySetting } from './render/quality';
import { parseSave, type SaveData } from './sim/progress';
import type { WeatherMode } from './sim/weather';

export interface Settings {
  /** 'auto' follows the tier picked from the GPU at boot. */
  quality: QualitySetting;
  master: number;
  music: number;
  sfx: number;
  sensitivity: number;
  invertY: boolean;
  fov: number;
  /** Contextual first-time tutorial hints. */
  hints: boolean;
  /** Hints already shown once (ids from src/ui/hints.ts). Replaced, never changed in place. */
  hintsSeen: readonly string[];
  /** 'dynamic' follows the forecast; 'clear' keeps clear skies. */
  weather: WeatherMode;
  /** The sky and light flash of lightning (off for photosensitivity; the storm and its thunder go on). */
  lightningFlashes: boolean;
  /** The keyboard actions' keys (see input/bindings.ts). */
  bindings: KeyBindings;
  /** Resolution scale, 0.5-1 in RESOLUTION_STEP steps: multiplies the quality tier's own pixel ratio. */
  resolutionScale: number;
  /** Frames per second at most: 30, 60, or 0 for no cap (the display's refresh rate). */
  fpsCap: FpsCap;
  /** Show the recent frame rate and 95th percentile frame interval during play. */
  frameMonitor: boolean;
  subtitleSize: SubtitleSize;
  /** Blast shake and crash kicks of the camera. */
  cameraShake: boolean;
  /** The chase camera keeps close behind (no swing, surge, lean or widening lens) and scenes hold still. Starts as the system's own setting says. */
  reducedMotion: boolean;
  /** The gamepad rumbles (never under reducedMotion). */
  rumble: boolean;
  /** Map legend categories switched off or on by the player (absent: on). */
  mapLayers: Readonly<Record<string, boolean>>;
}

export type FpsCap = 0 | 30 | 60;
export const FPS_CAPS: readonly FpsCap[] = [30, 60, 0];
export type SubtitleSize = 'small' | 'normal' | 'large';
export const SUBTITLE_SIZES: readonly SubtitleSize[] = ['small', 'normal', 'large'];
export const RESOLUTION_STEP = 0.05;

export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto',
  master: 0.8,
  music: 0.6,
  sfx: 0.85,
  sensitivity: 1,
  invertY: false,
  fov: 68,
  hints: true,
  hintsSeen: [],
  weather: 'dynamic',
  lightningFlashes: true,
  bindings: DEFAULT_BINDINGS,
  resolutionScale: 1,
  fpsCap: 0,
  frameMonitor: false,
  subtitleSize: 'normal',
  cameraShake: true,
  reducedMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  rumble: true,
  mapLayers: {},
};

/** A stored resolution scale: 0.5-1 on a RESOLUTION_STEP step, else the default (a typo, 10%, is not clamped into range). */
function resolutionScale(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0.5 - 1e-9 || v > 1 + 1e-9) return DEFAULT_SETTINGS.resolutionScale;
  return Math.round(v / RESOLUTION_STEP) * RESOLUTION_STEP;
}

/** At most this many map legend toggles are kept. */
const MAX_MAP_LAYERS = 32;

function mapLayers(v: unknown): Record<string, boolean> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, boolean> = {};
  for (const [k, on] of Object.entries(v as Record<string, unknown>).slice(0, MAX_MAP_LAYERS)) if (/^[a-z][a-zA-Z0-9_-]{0,31}$/.test(k) && typeof on === 'boolean') out[k] = on;
  return out;
}

/** At most this many hint ids are kept: a corrupt or hand-edited file can't grow without bound. */
export const MAX_HINTS_SEEN = 50;

/** The distinct, plausible hint ids of a saved list, capped at MAX_HINTS_SEEN. */
function hintIds(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const ok = v.filter((x): x is string => typeof x === 'string' && /^[a-z][a-z0-9:_-]{0,31}$/i.test(x));
  return [...new Set(ok)].slice(0, MAX_HINTS_SEEN);
}

const SETTINGS_KEY = 'gta7.settings.v1';
const SAVE_KEY = 'gta7.save.v1';

/**
 * The page's localStorage, or null where there is none. Reading the property throws a SecurityError
 * where site data is blocked. Nothing is written to test it: a full origin (several games on one
 * itch.io or github.io origin) refuses only writes that grow it, while reads, same-size rewrites and
 * removals still work, so a test write would hide a save that is still there.
 */
function storage(): Storage | null {
  if (highBenchmark) return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Whether a failed write means the origin's storage quota is used up (names and codes differ by browser). */
function quotaExceeded(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { name, code } = err as { name?: unknown; code?: unknown };
  return (typeof name === 'string' && /quota/i.test(name)) || code === 22 || code === 1014;
}

function clampNum(v: unknown, lo: number, hi: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
}

export function loadSettings(): Settings {
  if (highBenchmark) return { ...DEFAULT_SETTINGS, quality: 'high', weather: 'clear', hints: false, music: 0 };
  try {
    const raw = JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
    const q = raw.quality;
    return {
      quality: q === 'auto' || q === 'low' || q === 'medium' || q === 'high' ? q : DEFAULT_SETTINGS.quality,
      master: clampNum(raw.master, 0, 1, DEFAULT_SETTINGS.master),
      music: clampNum(raw.music, 0, 1, DEFAULT_SETTINGS.music),
      sfx: clampNum(raw.sfx, 0, 1, DEFAULT_SETTINGS.sfx),
      sensitivity: clampNum(raw.sensitivity, 0.2, 3, DEFAULT_SETTINGS.sensitivity),
      invertY: raw.invertY === true,
      fov: clampNum(raw.fov, 55, 90, DEFAULT_SETTINGS.fov),
      // Files from before hints existed lack both fields: hints on, nothing seen yet.
      hints: typeof raw.hints === 'boolean' ? raw.hints : DEFAULT_SETTINGS.hints,
      hintsSeen: hintIds(raw.hintsSeen),
      weather: raw.weather === 'clear' || raw.weather === 'dynamic' ? raw.weather : DEFAULT_SETTINGS.weather,
      lightningFlashes: typeof raw.lightningFlashes === 'boolean' ? raw.lightningFlashes : DEFAULT_SETTINGS.lightningFlashes,
      // Files from before wave 1 lack these: defaults.
      bindings: parseBindings(raw.bindings),
      resolutionScale: resolutionScale(raw.resolutionScale),
      fpsCap: FPS_CAPS.includes(raw.fpsCap as FpsCap) ? (raw.fpsCap as FpsCap) : DEFAULT_SETTINGS.fpsCap,
      frameMonitor: raw.frameMonitor === true,
      subtitleSize: SUBTITLE_SIZES.includes(raw.subtitleSize as SubtitleSize) ? (raw.subtitleSize as SubtitleSize) : DEFAULT_SETTINGS.subtitleSize,
      cameraShake: typeof raw.cameraShake === 'boolean' ? raw.cameraShake : DEFAULT_SETTINGS.cameraShake,
      reducedMotion: typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
      rumble: typeof raw.rumble === 'boolean' ? raw.rumble : DEFAULT_SETTINGS.rumble,
      mapLayers: mapLayers(raw.mapLayers),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage full or blocked: settings simply won't persist.
  }
}

// ---------------------------------------------------------------------------
// Save slots. Three slots, each its own key holding one save as the single save used to (version 1, ext and all).
// The single save of earlier versions (SAVE_KEY) moves into slot 1, or the first empty slot, the first time any slot
// is read: it is copied byte for byte and removed only once the copy is written (with every slot full it stays). While
// the copy cannot be written (storage full) it is read from its old key as that slot's save.
// The game saves to the current slot: the one it was loaded from or last saved to; a new game's is the first empty
// slot (none when all are full: then it autosaves only once saved at the safehouse into a slot).

export const SLOT_COUNT = 3;
const SLOT_KEY_PREFIX = 'gta7.save.slot';
/** Which slot was used last ({ last: n }): CONTINUE's and the title Street Run's slot after a reload. */
const SLOTS_META_KEY = 'gta7.saves.v1';

export function slotKey(slot: number): string {
  return `${SLOT_KEY_PREFIX}${slot}`;
}

export type SlotState = 'empty' | 'ok' | 'corrupt';

export interface SlotInfo {
  slot: number;
  state: SlotState;
  /** The save in it ('ok' only). */
  data: SaveData | null;
}

function validSlot(slot: number): boolean {
  return Number.isInteger(slot) && slot >= 1 && slot <= SLOT_COUNT;
}

function lastSlot(s: Storage): number | null {
  try {
    const m = JSON.parse(s.getItem(SLOTS_META_KEY) ?? 'null') as { last?: unknown } | null;
    return typeof m?.last === 'number' && validSlot(m.last) ? m.last : null;
  } catch {
    return null;
  }
}

function setLastSlot(s: Storage, slot: number): void {
  try {
    s.setItem(SLOTS_META_KEY, JSON.stringify({ last: slot }));
  } catch {
    // Storage full: CONTINUE then offers every slot as it is, which is all this was for.
  }
}

/**
 * The slot the save of earlier versions belongs in while it is still under its old key (0: none, or every slot full):
 * the first empty one. Until the copy is written (a full storage refuses it) the save shows and loads from there.
 */
function legacySlot(s: Storage): number {
  if (s.getItem(SAVE_KEY) === null) return 0;
  for (let i = 1; i <= SLOT_COUNT; i++) if (s.getItem(slotKey(i)) === null) return i;
  return 0;
}

/** Moves the save of earlier versions into a slot (see above). */
function migrateLegacy(s: Storage): void {
  try {
    const target = legacySlot(s);
    if (target === 0) return;
    const legacy = s.getItem(SAVE_KEY)!;
    s.setItem(slotKey(target), legacy);
    if (s.getItem(slotKey(target)) !== legacy) return;
    if (lastSlot(s) === null) setLastSlot(s, target);
    s.removeItem(SAVE_KEY);
  } catch {
    // Full or blocked: the old save stays where it is and is tried again next time.
  }
}

function slotStorage(): Storage | null {
  const s = storage();
  if (s) migrateLegacy(s);
  return s;
}

/** What slot `slot` holds: nothing, a save, or something that is not one (corrupt JSON, a hand edit). */
export function slotInfo(slot: number): SlotInfo {
  const s = slotStorage();
  let raw: string | null = null;
  try {
    raw = validSlot(slot) && s ? (s.getItem(slotKey(slot)) ?? (legacySlot(s) === slot ? s.getItem(SAVE_KEY) : null)) : null;
  } catch {
    raw = null;
  }
  if (raw === null) return { slot, state: 'empty', data: null };
  try {
    const data = parseSave(JSON.parse(raw));
    return data ? { slot, state: 'ok', data } : { slot, state: 'corrupt', data: null };
  } catch {
    return { slot, state: 'corrupt', data: null };
  }
}

export function slotInfos(): SlotInfo[] {
  return Array.from({ length: SLOT_COUNT }, (_, i) => slotInfo(i + 1));
}

export function loadSlot(slot: number): SaveData | null {
  return slotInfo(slot).data;
}

/** Writes slot `slot` (null once stored, else why not, as storeGame) and makes it the last used. */
export function storeSlot(slot: number, data: SaveData): string | null {
  const s = slotStorage();
  if (!s) return 'Could not save: browser storage is unavailable';
  if (!validSlot(slot)) return 'Could not save: no such save slot';
  let replacesLegacy = false;
  try {
    replacesLegacy = legacySlot(s) === slot;
    s.setItem(slotKey(slot), JSON.stringify(data));
  } catch (err) {
    return quotaExceeded(err) ? 'Could not save: browser storage is full' : 'Could not save: browser storage is unavailable';
  }
  // The old save shown in this slot is what was just saved over: it must not move into the next empty one.
  if (replacesLegacy) removeLegacy(s);
  setLastSlot(s, slot);
  return null;
}

function removeLegacy(s: Storage): void {
  try {
    s.removeItem(SAVE_KEY);
  } catch {
    // Only blocked storage throws on a removal.
  }
}

/** Empties slot `slot` and no other (the old save showing in it, see legacySlot, included). */
export function deleteSlot(slot: number): void {
  try {
    const s = validSlot(slot) ? slotStorage() : null;
    if (!s) return;
    if (legacySlot(s) === slot) s.removeItem(SAVE_KEY);
    s.removeItem(slotKey(slot));
  } catch {
    // Removing needs no quota: only blocked storage throws here, and no slot can be read there either.
  }
}

/** The first slot with nothing in it, or 0 when all three are used. */
export function firstEmptySlot(): number {
  return slotInfos().find((i) => i.state === 'empty')?.slot ?? 0;
}

/** Whether some slot holds a save CONTINUE can load. */
export function anySave(): boolean {
  return slotInfos().some((i) => i.state === 'ok');
}

/** The slot the running game saves to (0: none, see above); null until the game picks one: the last used. */
let current: number | null = null;
/** The storage `current` was chosen in: another one (a test's fresh store) has its own last slot. */
let currentIn: Storage | null = null;

export function currentSlot(): number {
  const s = slotStorage();
  if (current !== null && currentIn === s) return current;
  current = null;
  return (s && lastSlot(s)) ?? 1;
}

export function setCurrentSlot(slot: number): void {
  current = validSlot(slot) ? slot : 0;
  currentIn = storage();
}

/** The save in the current slot. */
export function loadGame(): SaveData | null {
  const slot = currentSlot();
  return slot > 0 ? loadSlot(slot) : null;
}

/**
 * Writes the save game to the current slot. Returns null once it is stored, else a line for the player saying why
 * it was not: the origin's storage is full (the save that was there stays as it was), there is none, or this game
 * has no slot yet.
 */
export function storeGame(data: SaveData): string | null {
  const slot = currentSlot();
  if (slot === 0) return 'Not saved: all three slots are full. Save at the safehouse to choose one.';
  return storeSlot(slot, data);
}

/** Writes the save game; false when it could not be stored (see storeGame for why). */
export function writeGame(data: SaveData): boolean {
  return storeGame(data) === null;
}

/** Empties the current slot. */
export function deleteGame(): void {
  const slot = currentSlot();
  if (slot > 0) deleteSlot(slot);
}

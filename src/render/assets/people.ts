// Fetches the scanned people (scripts/assets/people) for the crowd. The loading screen waits for the player's body and a
// first dozen others and the motions they move by (fetchFirstPeople); the rest arrive behind the title screen. Someone whose body is not here yet is
// drawn as CrowdView's own figure until it is.
import type { AvatarCrowd } from '../avatars';
import { createGltfLoader, parseGlb } from './gltf';
import MOODS_URL from '../../assets/people/moods.json?url';
import MOVES_URL from '../../assets/people/moves.json?url';
import type { RawMoves } from '../people/motions';

const URLS = import.meta.glob('../../assets/people/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const nameOf = (path: string) => path.replace(/^.*\/(.*)\.glb$/, '$1');
/** The player, the police, and enough of a crowd for the opening street. */
const FIRST = [
  'male_adult_12', 'security_male_01', 'security_female_01', 'male_adult_01', 'male_adult_03', 'male_adult_07', 'male_adult_11', 'male_adult_14',
  'female_adult_01', 'female_adult_03', 'female_adult_07', 'female_adult_11', 'female_adult_14',
];
const PATHS = Object.keys(URLS).sort((a, b) => rank(a) - rank(b));
const AT_ONCE = 6;
/** The loading screen waits this long for the first people at most (ms). */
const FIRST_TIMEOUT_MS = 12_000;
/** And the title this long for them to be put together. */
const FIRST_BODIES_MS = 3000;

function rank(path: string): number {
  const i = FIRST.indexOf(nameOf(path));
  return i < 0 ? FIRST.length : i;
}

let moves: Promise<RawMoves | null> | null = null;
/** Whether anybody can be drawn: without the motions nobody is. */
let first: Promise<boolean> | null = null;

function fetchMoves(): Promise<RawMoves | null> {
  return (moves ??= fetch(MOVES_URL).then((r) => (r.ok ? (r.json() as Promise<RawMoves>) : null)).catch(() => null));
}

const fetching = new Map<string, Promise<ArrayBuffer | null>>();

function fetchOne(path: string): Promise<ArrayBuffer | null> {
  let p = fetching.get(path);
  if (!p) {
    // Extra crowd bodies can arrive during play. Leave the first connections
    // for the player, the landmarks and the traffic models fixed at boot.
    const priority = rank(path) === 0 ? 'auto' : 'low';
    p = fetch(URLS[path]!, { priority }).then((r) => (r.ok ? r.arrayBuffer() : null), () => null);
    fetching.set(path, p);
  }
  return p;
}

async function each(paths: readonly string[], run: (path: string) => Promise<unknown>): Promise<void> {
  const left = [...paths];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let p = left.shift(); p; p = left.shift()) await run(p);
  }));
}

/** Downloads the first people; resolves when they are here or the time is up. Never rejects. */
export async function fetchFirstPeople(): Promise<void> {
  // Firefox can open its entire connection pool before the manifest arrives.
  // Leave room for the first cars before asking for a dozen extra bodies.
  const player = Promise.all([fetchMoves(), fetchOne(PATHS[0]!)]);
  const ready = player.then(() => each(PATHS.slice(1, FIRST.length), fetchOne));
  await Promise.race([ready, new Promise((r) => setTimeout(r, FIRST_TIMEOUT_MS))]);
}

async function addPeople(crowd: AvatarCrowd, paths: readonly string[]): Promise<void> {
  const loader = createGltfLoader();
  await each(paths, async (path) => {
    try {
      const data = await fetchOne(path);
      if (data) crowd.add(nameOf(path), (await parseGlb(loader, data.slice(0))).scene);
    } catch (e) {
      console.warn(`person ${path} not loaded`, e);
    }
  });
}

/**
 * Puts the bodies the loading screen fetched into `crowd`, so that the title's first picture has them: CrowdView's own
 * figure takes a dozen shader programs that are then not needed. Gives up waiting after FIRST_BODIES_MS. Never rejects.
 */
export async function loadFirstPeople(crowd: AvatarCrowd): Promise<void> {
  first = fetchMoves().then(async (motions) => {
    if (!motions) {
      console.warn('motions not loaded');
      return false;
    }
    crowd.setMotions(motions);
    await addPeople(crowd, PATHS.slice(0, FIRST.length));
    return true;
  });
  await Promise.race([first, new Promise((r) => setTimeout(r, FIRST_BODIES_MS))]);
}

/** And the others, behind the title. Never rejects: a body that fails is not used. */
export async function loadOtherPeople(crowd: AvatarCrowd): Promise<void> {
  if (!(await first)) return;
  await addPeople(crowd, PATHS.slice(FIRST.length));
  // Last, how they talk in anger and in fear: till then they do it calmly.
  try {
    const r = await fetch(MOODS_URL);
    if (r.ok) crowd.setMoods((await r.json()) as Pick<RawMoves, 'clips'>);
  } catch (e) {
    console.warn('moods not loaded', e);
  }
}

// Fetches the scanned people (scripts/assets/people) for the crowd. The player's own body comes first; they all
// arrive behind the title screen, after the motions they move by, and someone whose body is not here yet is drawn as CrowdView's own figure until it is.
import type { AvatarCrowd } from '../avatars';
import { createGltfLoader, parseGlb } from './gltf';
import MOVES_URL from '../../assets/people/moves.json?url';
import type { RawMoves } from '../people/motions';

const URLS = import.meta.glob('../../assets/people/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const FIRST = ['male_adult_12'];
const AT_ONCE = 6;

let moves: RawMoves | null = null;
let files: Map<string, ArrayBuffer> | null = null;

const nameOf = (path: string) => path.replace(/^.*\/(.*)\.glb$/, '$1');

/** Loads every body into `crowd`; resolves once the first ones are in. Never rejects: a body that fails is not used. */
export async function loadPeople(crowd: AvatarCrowd): Promise<void> {
  try {
    if (!moves) {
      const res = await fetch(MOVES_URL);
      if (!res.ok) return;
      moves = (await res.json()) as RawMoves;
    }
    crowd.setMotions(moves);
  } catch (e) {
    console.warn('motions not loaded', e);
    return;
  }
  const loader = createGltfLoader();
  files ??= new Map();
  const cache = files;
  const one = async (path: string) => {
    try {
      const name = nameOf(path);
      let data = cache.get(name);
      if (!data) {
        const res = await fetch(URLS[path]!);
        if (!res.ok) return;
        data = await res.arrayBuffer();
        cache.set(name, data);
      }
      crowd.add(name, (await parseGlb(loader, data.slice(0))).scene);
    } catch (e) {
      console.warn(`person ${path} not loaded`, e);
    }
  };
  const paths = Object.keys(URLS);
  await Promise.all(paths.filter((p) => FIRST.includes(nameOf(p))).map(one));
  const rest = paths.filter((p) => !FIRST.includes(nameOf(p)));
  void Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let p = rest.shift(); p; p = rest.shift()) await one(p);
  }));
}

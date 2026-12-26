import type { Progress } from './progress';
import { registerSaveCodec } from './saveExt';

// Notes tucked into second-hand books, starting a block north of the shop.
// IDs refer to the default Lakefront package layout. East Elm only exists on that plan and seed.
export const BOOK_CLUES: ReadonlyArray<readonly [number, string]> = [
  [14, 'Hillcrest • Cross Maple north of the hospital. Check the lawn just east of Delorme.'],
  [7, 'Hillcrest Green • Take a seat by Northshore. Look under the trees north of the château.'],
  [3, 'Sable Beach • Where Northshore bends into Shore Drive, look for the garden on the inland side.'],
  [10, 'Sable Beach • A blue court inland from Shore Drive, just north of Union. Look past the hoop.'],
  [17, 'Sable Beach • Park between Frost and Shore, one block north of Central. Walk the narrow lot.'],
  [12, 'Sable Beach • Follow Shore south from Market. Slip into the courtyard before Canal.'],
  [1, 'Sable Beach • Follow Seaview east past Frost. Where flowers line the walk, check the lawn.'],
  [15, 'Southgate • Just north of Dock, the roofs hide a little yard on the west side of Sunset.'],
  [5, 'Southgate • South of Dock, between Azur and Cedar. Find the lot between two brick walls.'],
  [16, 'Southgate • Walk south from the gun shop. Squeeze into the alley between the brick walls.'],
  [8, 'Southgate • South of Canal, west of Marten. Look for tyre tracks in a narrow back lane.'],
  [11, 'Port Azur • Head straight south from Mama Lou. The trail ends where containers meet Seaview.'],
  [2, 'Port Azur • South of the highway bridge, just off Harbor. Find a lone lamp in a big empty lot.'],
  [19, 'Westside • Near the south edge of the neighbourhood, look for garden plots west of Bellevue.'],
  [6, 'Westside • Head east from the gun shop. Follow the flowers into the middle of the circle.'],
  [13, 'Hillcrest • Follow Harbor to its north end. Check the grass between the houses east of the bend.'],
  [0, 'Hillcrest • Follow Northshore east from Bellevue. Check the back lawns before the river.'],
  [18, 'Hillcrest • Just southwest of Azur and Hillcrest Road, look behind the green roof.'],
  [9, 'Midtown • Follow Elm west past Marten. Look for a bench by the flowers and a blue court.'],
  [4, 'Downtown • North of Central and Delorme, find the car park with flowers between the bays.'],
];

// The slips in the player's map. Newest first. Save only package IDs, so an edited clue also updates old saves.
const notes = new WeakMap<Progress, number[]>();
const byId = new Map(BOOK_CLUES);

export function readBookClue(progress: Progress): string | undefined {
  const ids = notes.get(progress) ?? [];
  const last = BOOK_CLUES.findIndex(([id]) => id === ids[0]);
  for (let n = 1; n <= BOOK_CLUES.length; n++) {
    const [id, text] = BOOK_CLUES[(last + n) % BOOK_CLUES.length]!;
    if (progress.packages.includes(id)) continue;
    notes.set(progress, [id, ...ids.filter(p => p !== id)]);
    return text;
  }
  return undefined;
}

/** Nothing here until a player has actually opened a book. Retire a slip as soon as the package is found. */
export function pocketClues(progress: Progress): string[] {
  return (notes.get(progress) ?? []).filter(id => !progress.packages.includes(id)).map(id => byId.get(id)!);
}

registerSaveCodec<number[]>({
  key: 'eastElmBooks',
  serialize: sim => notes.get(sim.progress),
  parse: raw => Array.isArray(raw) ? [...new Set<number>(raw.filter(id => byId.has(id)))] : undefined,
  apply(sim, ids) {
    if (sim.world.eastElm.size) notes.set(sim.progress, ids);
  },
});

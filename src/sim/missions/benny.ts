// Whether Kai let Benny Two-Tone go (Loose Lips), kept in the save: Last Call comes back to it. A save without a word on
// it is one in which he did not: until this was kept, nobody could.

import type { Sim } from '../sim';
import { registerSaveCodec } from '../saveExt';

const spared = new WeakSet<Sim>();

export const bennySpared = (sim: Sim) => spared.has(sim);

export function setBennySpared(sim: Sim, yes: boolean): void {
  if (yes) spared.add(sim);
  else spared.delete(sim);
}

registerSaveCodec<true>({
  key: 'bennySpared',
  serialize: (sim) => (spared.has(sim) ? true : undefined),
  parse: (raw) => (raw === true ? true : undefined),
  apply: (sim) => setBennySpared(sim, true),
});

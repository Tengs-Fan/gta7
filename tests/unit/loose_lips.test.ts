// Loose Lips can be played: a bot that drives (with a stick's steering), rams and shoots catches Benny in most runs, from
// the slowest common car up.

import { describe, expect, it } from 'vitest';
import type { VehicleKind } from '../../src/sim/specs';
import { looseRun } from './loose_lips_bot';

const SEEDS = 8;

describe('Loose Lips', () => {
  it(`an honest driver catches Benny in most of ${SEEDS} seeds from each of three cars`, () => {
    const rows: string[] = [];
    let passed = 0;
    for (const kind of ['compact', 'sedan', 'muscle'] satisfies VehicleKind[]) {
      const runs = Array.from({ length: SEEDS }, (_, k) => looseRun(k + 1, kind));
      const won = runs.filter((r) => r.outcome === 'passed').length;
      passed += won;
      rows.push(`${kind}: ${won}/${SEEDS} (${runs.map((r) => `${r.outcome} ${r.seconds.toFixed(0)} s`).join(', ')})`);
      expect(won, rows.join('\n')).toBeGreaterThanOrEqual(5);
    }
    console.log(rows.join('\n'));
    // (All 24 since his car gives up before it burns; 121, 115 and 106 of 144 while he had to be killed in it.)
    expect(passed).toBeGreaterThanOrEqual(18);
  }, 240_000);

  it('starts when the car kept in reserve for Benny is gone from traffic by the time it is needed', () => {
    // Seed 100: every car found starts too near the station, and the farthest is recycled during the search.
    expect(() => looseRun(100, 'sedan', 60)).not.toThrow();
  }, 60_000);
});

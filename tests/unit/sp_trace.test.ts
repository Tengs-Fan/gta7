// Single-player same-seed results stay identical to the trace recorded at 72d0b98, before the PlayerSlot refactor.
// Regenerate the fixture only at 72d0b98 (see scripts/record-sp-trace.ts); a diff here is a behaviour change.
// Exceptions, all intentional wave-1 changes; the fixture was re-recorded once after merging them (army/integrate-w1):
// - Track C (vehicles): motorbikes join traffic (~5% of spawns, TRAFFIC_BIKE_SALT) and the parked bays, so from the first
//   bike spawn on vehicle kinds, positions and the characters riding them differ; no car is spawned to wait at a red
//   light across a wanted player's road (traffic.ts aheadCross); the handbrake above 8 m/s drifts; people in a sinking
//   car swim out or drown instead of vanishing. Seeds 11 and 29 still end wasted / busted after a Street Run start.
// - Story chapter 2: Hotel Salgado's entrance (Vera's SPECIALS row) displaced one street lamp, so propBroken indices
//   past it are one lower; against the trace track C recorded on its own branch that is the only difference.
// - The map broken up (docs/map.md): superblocks, the cove, the basin, the canal and Azur Point change the roads, the
//   lanes traffic spawns on and the props, so the fixture was re-recorded with them.
// The economy, ui, audio and render tracks and the multiplayer server change nothing in it.
// Re-recorded once more when the per-frame NaN scrub (Sim.sanitize) went: it floored health at -1000, so seed 11's
// wasted player reads -1900 for the four frames before his respawn; nothing else in the trace moved.
// Re-recorded when the attractions pass rebuilt two cells as Hollister Farm and Eternal Rest Cemetery (docs/map.md): the
// props past them renumber, and Old Man Hollister stands on his porch while the player is near the farm.
// And again when Smuggler's Isle's stash pickups took the next two entity ids: every id after them is two higher.
// And on the merged round-2 head, where both stand together: it differs from each branch's recording exactly where the
// other branch's differs from 72d0b98's (the renumbered props, the ids two higher), and nowhere else.
// And for round 8's fuller streets: the lone player at peace and off the clock gets more traffic and a bigger crowd, cars
// start on the road ahead of him from 170 m out, the crowd streams ahead of him when he drives, and the streets fill at
// once as he comes out of the hospital or the station (Sim.populate), so who is where differs from the first spawn on.
// With the police after him or on a Street Run the traffic's numbers are the old ones. Both seeds still end as they did.
// (Recorded again once the fill let go of the traffic and the crowd left where he died, which had filled the count and
// left the hospital's street empty.)
// And for round 10's street life (sim/streetLife.ts and the crossings in peds.ts). It moves from the first people who wait
// at a red walk signal: they step up to the kerb (seed 11 at frame 60, seed 29 at frame 240), and set off a moment after
// the signal. From there on people off the clock sit down on benches, stand together, look in shop windows and jog over
// late; the streets that fill as he comes out of the hospital or the station hold people already seated, who take entity
// ids and places walkers' draws had filled; and a sitter who runs draws twice from the stream (PedSystem.flee) where a
// walker who jumped clear of a car drew nothing. The cars, which brake for people, follow from frame 660 and 720, the
// player from 1500. Both seeds still end as they did, wasted and busted at three stars, and a race started on the clock
// replays main's to the frame.
// And for the player's own driving: his car slips a few degrees off its nose in a corner before its tyres are at their
// limit, and a hard crash breaks the tyres of what it hits loose for a moment (vehiclePhysics.ts SLIP_*, JOLT_*). The
// trace moves from frame 840, his first drive. Seed 29's player was then shot dead on foot before the Street Run began,
// so seed 30 stands in for it: all of the script's scenes again, busted at the end.
// And for the deli with a room to walk into at (185, -110): at seed 11's frame 3300 the player comes near enough for its three
// people (ids 811000 to 811002) to stand in it. With ids from 811000 up left out, all 120 frames are the old ones.
// And for the player's flat behind the safehouse's door: the house's one solid box is several round the room, and who brushes
// along its walls is pushed off them a hair's breadth differently (seed 11 from frame 1868, walker 234 on the west side; seed 30
// from frame 1719, walker 266 along the front). Without the flat all 120 frames are the old ones.
// And for Saint-Azur's names: ten mission texts of the Street Run name a course or a street; nothing else moved.
// Both cars now break the tree at (83, -277) during the drive. Both seeds first change in sample 2820.
// Making trunks unbreakable again restores every frame in the previous recording (b04d1bad...).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { recordSpTrace, TRACE_FRAMES, type SpTrace } from '../support/spTrace';

const FIXTURE = join(__dirname, 'fixtures', 'sp_trace_72d0b98.json');

describe('single-player trace against the 72d0b98 baseline', () => {
  const baseline = readFileSync(FIXTURE, 'utf8');
  const parsed = JSON.parse(baseline) as SpTrace;

  it('the baseline covers walking, driving, shooting, 3 stars, a Street Run and a death or bust', () => {
    expect(parsed.seeds.length).toBeGreaterThanOrEqual(2);
    expect(parsed.frameCount).toBeGreaterThanOrEqual(3000);
    for (const s of parsed.seeds) {
      expect(s.frames.length).toBe(TRACE_FRAMES / 60);
      const types = new Set(s.frames.flatMap((f) => f.events.map(([t]) => t)));
      expect(Math.max(...s.frames.map((f) => f.wanted))).toBeGreaterThanOrEqual(3);
      expect(s.frames.some((f) => f.player.vehicle !== null)).toBe(true);
      expect(types.has('weaponFired')).toBe(true);
      expect(s.frames.find((f) => f.frame === 2820)!.events.some(([type]) => type === 'propBroken')).toBe(true);
      expect(types.has('streetRunCountdown')).toBe(true);
      expect(types.has(s.end)).toBe(true);
      expect(types.has('respawn')).toBe(true);
    }
  });

  it('replaying the script reproduces the baseline byte for byte', () => {
    const now = `${JSON.stringify(recordSpTrace())}\n`;
    if (now === baseline) return;
    const got = JSON.parse(now) as SpTrace;
    for (let s = 0; s < parsed.seeds.length; s++) {
      for (let i = 0; i < parsed.seeds[s]!.frames.length; i++) {
        expect(got.seeds[s]!.frames[i], `seed ${parsed.seeds[s]!.seed} frame ${parsed.seeds[s]!.frames[i]!.frame}`).toEqual(parsed.seeds[s]!.frames[i]);
      }
    }
    expect(now === baseline).toBe(true);
  });
});

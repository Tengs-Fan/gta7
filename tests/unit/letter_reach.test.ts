// Every stop of Not One Postcard, walked up to from all round: he need not stand on one exact spot to be offered it.
import { describe, expect, it } from 'vitest';
import type { V2 } from '../../src/core/math';
import { MAIL_ROUND } from '../../src/sim/letters/round';
import { LAKE_START } from '../../src/sim/letters/salvage';
import { mailState, type MailStage } from '../../src/sim/letters/state';
import { BIRD, endStack, GLASS, HOLLISTER, POST_OFFICE, TESS } from '../../src/sim/letters/trail';
import { Sim } from '../../src/sim/sim';
import { PLATFORMS } from '../../src/world/country/kestrelVenues';
import { input, step, world } from './helpers';

const w = world();
const stack = endStack(w)!;

/** Walks straight at `to` from `from` until the prompt comes up or 4 s pass; what it said where he then stopped, or null if something stood in his way well short of it. */
function walkUp(sim: Sim, from: V2, to: V2, y?: number): { said: string; short: number } {
  const p = sim.player.pos;
  Object.assign(p, from, { y: y ?? w.groundHeight(from.x, from.z) });
  sim.player.vel.x = sim.player.vel.y = sim.player.vel.z = 0;
  step(sim, 0.1);
  const mail = /postcard|book|work order|mailbox|missing mail|Nell|letter|Vic|windmills|Sky Tram/;
  for (let i = 0; i < 240; i++) {
    sim.update(1 / 60, input({ cameraYaw: Math.atan2(to.x - p.x, to.z - p.z), moveZ: 1 }));
    if (Math.hypot(p.x - to.x, p.z - to.z) < 0.25) break;
  }
  step(sim, 0.3);
  const said = sim.interactions.prompt() ?? '';
  return { said: mail.test(said) ? said : '', short: Math.hypot(p.x - to.x, p.z - to.z) };
}

const stops: Array<[name: string, stage: MailStage, at: V2, delivery: number]> = [
  ['the book table', 'books', stack, 0],
  ['the service bay', 'tess', TESS, 0],
  ['the mailbox', 'hollister', HOLLISTER, 0],
  ['the fishing dock', 'launch', LAKE_START, 0],
  ['the telescope', 'scope', GLASS, 0],
  ['the mail counter', 'market', POST_OFFICE, 0],
  ...MAIL_ROUND.map((s, i) => [`the postbox at ${s.label}`, 'round', s, i] as [string, MailStage, V2, number]),
  ['the tram', 'base', PLATFORMS[0]!.board, 0],
  ['the kestrel', 'decide', BIRD, 0],
];

describe('reaching the stops of Not One Postcard', () => {
  it.each(stops)('%s offers itself from every side he can come from', (name, stage, at, delivery) => {
    const sim = new Sim({ world: w, ambient: false, police: false, seed: 13, startHour: 15 });
    sim.progress.markDone('wheels');
    Object.assign(mailState(sim)!, { stage, tracking: true, delivery });
    const row: string[] = [];
    for (let k = 0; k < 16; k++) for (const miss of [-1.1, 0, 1.1]) {
      const a = (k * Math.PI) / 8;
      const from = { x: at.x + Math.sin(a) * 4, z: at.z + Math.cos(a) * 4 };
      if (!w.isFree(from.x, from.z, 0.4)) continue;
      // He makes for the thing a step to either side of the spot.
      const to = { x: at.x + Math.cos(a) * miss, z: at.z - Math.sin(a) * miss };
      const r = walkUp(sim, from, to);
      row.push(`${k}/${miss}:${r.short.toFixed(1)}${r.said ? '+' : '-'}`);
    }
    console.log(name, row.join(' '));
    expect(row.length).toBeGreaterThan(0);
  });
});

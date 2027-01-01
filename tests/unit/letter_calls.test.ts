// The postcards start by themselves after Lou's first job. The contacts must go on phoning while he follows them: with the
// trail counted as a conversation nobody rang again, and the story stood still.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Game } from '../../src/game';
import { inviteMail } from '../../src/sim/letters/journey';
import { mailState } from '../../src/sim/letters/state';
import { CALL_DELAY, CALL_RING } from '../../src/ui/widgets/phone';
import { FakeElement, installPage } from './fake_dom';

vi.mock('../../src/render/renderer', async () => {
  const { CameraController: Cam } = await import('../../src/render/camera');
  class GameRenderer {
    readonly building = [];
    readonly cameraCtl = new Cam(16 / 9);
    currentQuality = 'high';
    msaa = false;
    readonly crowd = { hiddenId: -1, boarding: {}, busExit: {} };
    readonly props = { restoreAll: () => undefined };
    time = 0;
    setQuality(): void {}
    setFov(): void {}
    attach(): void {}
    render(): void {}
    resize(): void {}
  }
  return { GameRenderer };
});

beforeEach(() => void installPage());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A game with the first job done and the postcards followed, run until somebody rings. */
function ringing() {
  const game = new Game(new FakeElement('canvas') as unknown as HTMLCanvasElement, new FakeElement('div') as unknown as HTMLElement);
  const g = game as unknown as { running: boolean; last: number; frame: (now: number) => void; takeCall(id: string): void; answerCall(handsFree?: boolean): void };
  let now = 1000;
  g.running = true;
  g.last = now;
  game.newGame({ intro: false });
  for (const id of ['wheels', 'delivery', 'repo']) game.sim.progress.markDone(id);
  game.sim.cheats.godMode = true;
  inviteMail(game.sim);
  for (let i = 0; i < 60 * (CALL_DELAY + CALL_RING + 20) && !game.calls.ringing; i++) g.frame((now += 1000 / 60));
  return { game, g, mail: mailState(game.sim)! };
}

it('a contact rings although he follows the postcards, and picking up puts them on hold for the job', () => {
  const { game, g, mail } = ringing();
  expect(mail.tracking).toBe(true);
  expect(game.calls.ringing).toBeTruthy();
  const { id } = game.calls.ringing!.contact;
  g.answerCall();
  expect(mail.tracking).toBe(false);
  expect(game.hud.routeContact).toBe(id);
});

it('a call taken hands-free at the wheel leaves the route on the postcards', () => {
  const { game, g, mail } = ringing();
  expect(game.calls.ringing).toBeTruthy();
  g.answerCall(true);
  expect(game.calls.ringing).toBeNull();
  expect(mail.tracking).toBe(true);
});

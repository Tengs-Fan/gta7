// Not One Postcard runs alongside Lou's jobs. It can be left at any
// stop, so only the paper trail travels with the player between sessions.
import type { Progress } from '../progress';
import { registerSaveCodec } from '../saveExt';
import type { ViewState } from '../viewState';

export const MAIL_STAGES = ['books', 'tess', 'hollister', 'corn', 'launch', 'lake', 'scope', 'market', 'round', 'base', 'summit', 'decide', 'sent', 'kept'] as const;
export type MailStage = typeof MAIL_STAGES[number];
export interface MailState {
  stage: MailStage;
  tracking: boolean;
  /** One bit per satchel lifted out of Lake Collines. */
  salvage: number;
  /** Index of the next address on the market round. */
  delivery: number;
  /** Elapsed seconds on the optional express run. */
  seconds: number;
  /** Remaining play before Lou calls back. Negative after the call. */
  callback: number;
}
const trails = new WeakMap<Pick<Progress, 'missionsDone'>, MailState>();
export function forgetMail(progress: Progress): void {
  trails.delete(progress);
}
const fresh = (): MailState => ({ stage: 'books', tracking: false, salvage: 0, delivery: 0, seconds: 0, callback: -1 });

export function mailEnding(p: Pick<Progress, 'missionsDone'>) {
  const stage = trails.get(p)?.stage;
  return stage === 'sent' || stage === 'kept' ? stage : undefined;
}

/** The offer also exists on saves from before the expansion. A remote
 * player's mirror, an old grid or a room never acquires this story. */
export function mailState(sim: ViewState): MailState | undefined {
  if (!('multiplayer' in sim) || sim.multiplayer || !sim.world.eastElm.size) return;
  const p = sim.players[0]!.progress;
  if (!p.missionsDone.includes('wheels')) return;
  let state = trails.get(p);
  if (!state) trails.set(p, state = fresh());
  return state;
}

/** The main job and any ride take precedence, then the trail resumes. */
export function trackedMail(sim: ViewState): MailState | undefined {
  const state = mailState(sim);
  if (!state?.tracking || sim.missions.active || sim.activities.busy || sim.players[0]!.down) return;
  return state;
}

registerSaveCodec<MailState>({
  key: 'letters',
  serialize(sim) {
    const state = trails.get(sim.progress);
    return state && (state.tracking || state.stage !== 'books') ? { ...state } : undefined;
  },
  parse(raw) {
    if (!raw || typeof raw !== 'object') return;
    const m = raw as Partial<MailState>;
    if (!m.stage || !MAIL_STAGES.includes(m.stage)) return;
    const state = fresh();
    state.stage = m.stage;
    state.tracking = m.tracking === true && m.stage !== 'sent' && m.stage !== 'kept';
    if ((m.stage === 'sent' || m.stage === 'kept') && Number.isFinite(m.callback) && m.callback! >= 0) state.callback = m.callback!;
    if (m.stage === 'lake' && Number.isInteger(m.salvage) && m.salvage! >= 0 && m.salvage! < 7) state.salvage = m.salvage!;
    if (m.stage === 'round') {
      if (m.delivery === 1 || m.delivery === 2) state.delivery = m.delivery;
      if (Number.isFinite(m.seconds) && m.seconds! > 0) state.seconds = m.seconds!;
    }
    return state;
  },
  apply(sim, state) {
    if (mailState(sim)) trails.set(sim.progress, { ...state });
  },
});

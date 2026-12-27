import { STILL } from '../world/country/stillhouse';
import { registerSaveCodec } from './saveExt';
import type { Sim } from './sim';
import type { PlayerView, ViewState } from './viewState';

const CASH = 640;
type Stage = 'lit' | 'open';
interface Workshop {
  stage: Stage;
  poweredAt: number;
  openedAt: number;
}

const visits = new WeakMap<ViewState, Workshop>();

export function stillhouse(view: ViewState) {
  return visits.get(view);
}

registerSaveCodec<Stage>({
  key: 'stillhouse',
  serialize: sim => visits.get(sim)?.stage,
  parse: value => (value === 'lit' || value === 'open' ? value : undefined),
  apply: (sim, stage) => visits.set(sim, { stage, poweredAt: -Infinity, openedAt: stage === 'open' ? -Infinity : Infinity }),
});

// No marker. Even directly overhead on the stream bank there is no prompt.
export function stillhouseOffer(sim: Sim, slot: PlayerView) {
  const p = slot.character;
  if (
    p.pos.x > -2422 ||
    p.pos.x < -2437 ||
    p.pos.z > -82 ||
    p.pos.z < -88 ||
    p.pos.y > 1.5 ||
    p.state !== 'normal' ||
    slot.down ||
    slot.controlLock ||
    sim.multiplayer ||
    sim.missions.active ||
    sim.activities.busy ||
    sim.world.layout.plan.name !== 'lakefront'
  )
    return;
  const near = (spot: { x: number; z: number }) => Math.hypot(spot.x - p.pos.x, spot.z - p.pos.z) < 1.7;
  const state = visits.get(sim);
  if (near(STILL.valve) && !state) {
    return {
      label: 'Press E to turn the red wheel',
      accept() {
        visits.set(sim, { stage: 'lit', poweredAt: sim.time, openedAt: Infinity });
        sim.events.emit('stillhousePower', { wheel: STILL.valve, latch: STILL.till, y: STILL.plinth + 1 });
        sim.events.emit('message', { text: 'The Stillhouse  •  A lock clicks open across the room.', duration: 5 });
      },
    };
  }
  if (!near(STILL.till)) return;
  if (!state) return { label: 'The till is locked. A wire runs to the red wheel.', accept: undefined };
  if (state.stage === 'open') {
    return {
      label: 'Press E to read the note again',
      accept() {
        readNote(sim);
      },
    };
  }
  return {
    label: 'Press E to lift the lid',
    accept() {
      state.stage = 'open';
      state.openedAt = sim.time;
      sim.progress.addMoney(CASH);
      sim.events.emit('money', { amount: CASH });
      sim.events.emit('activityMilestone', { kind: 'stillhouse', reward: CASH });
      readNote(sim);
    },
  };
}

function readNote(sim: Sim): void {
  sim.events.emit('message', {
    text: '“Lou, I got the lights working. Bring two glasses this time. I’m tired of drinking out of the measuring cup.”',
    duration: 8,
  });
}

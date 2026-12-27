import type { Character } from '../entities';
import type { SceneFraming, Shot } from '../missions/people';
import type { Sim } from '../sim';
import type { ViewState } from '../viewState';
import type { MailScene } from './lines';

type Framing = SceneFraming & { listening: boolean };
const cuts: Partial<Record<MailScene, readonly Shot[]>> = {
  garage: ['over', 'close', 'close', 'over'],
  ditch: ['wide', 'over', 'over'],
  counter: ['over', 'close', 'over', 'over'],
  bird: ['wide', 'over', 'over', 'close', 'close', 'over', 'close', 'hand'],
};

const conversations = new WeakMap<ViewState, Framing>();
export const conversation = (view: ViewState) => conversations.get(view);

export function leaveShot(sim: Sim): void {
  const shot = conversation(sim);
  if (!shot) return;
  if (sim.player.talk?.to === shot.contact) sim.player.talk = null;
  conversations.delete(sim);
}

/** Face the speaker without freezing the player's feet or starting a mission.
 * Movement or free look gives the player the camera back for the rest of the exchange. */
export function frameSpeaker(sim: Sim, scene: MailScene, at: number, who: Character | undefined): void {
  const shot = cuts[scene]?.[at];
  if (!who || !shot) return;
  const current = conversation(sim);
  if (current) {
    if (shot !== current.shot) current.shotAt = sim.time;
    current.shot = shot;
  } else if (at === 0) {
    const listening = scene === 'ditch';
    const p = sim.player;
    if (p.aiming || p.vehicle || !p.onGround) return;
    p.heading = Math.atan2(who.pos.x - p.pos.x, who.pos.z - p.pos.z);
    if (!listening) p.talk = { speaks: false, to: who, gives: null };
    conversations.set(sim, {
      contact: who, shot, shotAt: sim.time, guests: [], car: null, gift: null,
      key: listening ? 0.53 : scene === 'bird' ? 1 : 0.63, listening,
    });
  }
}

export function freeLook(sim: Sim): void {
  if (!conversations.has(sim)) return;
  const i = sim.lastInput;
  if (i.aim || i.fire || i.jump || i.enterExit || Math.hypot(i.moveX, i.moveZ) > 0.15) leaveShot(sim);
}

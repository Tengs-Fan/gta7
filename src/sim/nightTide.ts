// Night Tide's evening window. A customer can learn about East Elm here before
// ever finding the photograph. The sisters remember the rescue across saves.
import { FOUR_OCLOCK_ID, NOODLES, noodlesOpen } from '../world/country/lanternLane';
import type { Appearance } from './entities';
import type { Sim } from './sim';
import { lineSeconds } from './speech';
import type { PlayerView } from './viewState';

export const KIT_LOOK: Appearance = { skin: 0xca916e, shirt: 0x186258, pants: 0x283136, hair: 0x211511, hat: 0, height: 0.94, build: 0.94 };
export const WINDOW_LINES = {
  Bao: {
    meal: 'The broth takes all day. Those noodles take fifty seconds. Try them now.',
    chat: [
      "The fish on the shutter? That's Kit's. Her sister runs a kitchen on East Elm, beside the TV shop.",
      "Kit brings them whatever we have left. If you're headed east, see if she made it. Jo puts the notices up outside.",
      "I left my bowl out on the fishing pier once. A gull picked out every single mushroom.",
    ],
  },
  Kit: {
    meal: "Extra egg. And if Jo asks, tell her I'm still charging you.",
    chat: [
      "Last time we took a picture together, we had to get the fish in. Now Jo says the van needs its own frame.",
      "I was counting the seconds between those sweeps. I can still get the noodles out in seven.",
      "When we were kids we'd watch the lights on the green bridge. You can see them from the end of the pier.",
    ],
  },
} as const;
export type WindowCook = keyof typeof WINDOW_LINES;

export class NightTide {
  private readonly next = { Kit: 0, Bao: 0 };
  private until = 0;

  private talking = false;

  constructor(private readonly sim: Sim) {
    sim.events.on('subtitle', ({ text, duration }) => {
      this.until = text ? sim.time + duration : 0;
      this.talking = false;
    });
  }

  update(): void {
    if (!this.talking) return;
    const sim = this.sim;
    if (sim.time >= this.until) this.talking = false;
    else if (!sim.peds.elm?.nightCook || sim.distToPlayer(NOODLES.cook.x, NOODLES.cook.z) > 14) {
      sim.events.emit('subtitle', { speaker: '', text: '', duration: 0 });
    }
  }

  offer(slot: PlayerView): { label: string; accept?: () => void } | null {
    const { sim } = this;
    const p = slot.character;
    if (p.state !== 'normal' || slot.down || slot.controlLock || p.pos.y > 1 ||
        Math.abs(p.pos.z - NOODLES.customer.z) > 1.38 || Math.abs(p.pos.x - NOODLES.customer.x) > 0.94) return null;
    if (sim.missions.active || slot.wanted.level || sim.time < this.until || p.aiming || sim.lastInput.fire || sim.lastInput.aim) return null;
    if (!noodlesOpen(sim.clock.hours)) return { label: 'Night Tide Noodles • Open 7 PM to 3 AM' };
    const staff = sim.peds.elm;
    const speaker = staff?.nightCook?.brain?.windowCook;
    if (!speaker) return { label: staff?.kitComing ? 'Kit is on her way to the counter' : 'Night Tide Noodles • Back soon' };
    const price = slot.progress.hasDone(FOUR_OCLOCK_ID) ? 0 : NOODLES.price;
    const cost = price ? '$' + price : 'On the house';
    const gain = Math.min(40, p.maxHealth - p.health);
    if (gain > 0 && slot.progress.money < price) return { label: 'Noodle soup • You need $' + price };
    const label = gain > 0 ? `Press E for noodle soup • ${cost} (+${Math.ceil(gain)} health)` : `Press E to talk to ${speaker} • ${cost}`;
    return { label, accept: () => {
      if (gain > 0) {
        if (price && !slot.progress.spend(price)) return;
        p.health += gain;
        if (price) sim.events.emit('money', { amount: -price, ...slot.tag });
        sim.events.emit('pickup', { kind: 'health', x: p.pos.x, y: p.pos.y + 1, z: p.pos.z });
      }
      const lines = WINDOW_LINES[speaker];
      const text = gain > 0 ? lines.meal : lines.chat[this.next[speaker]++ % lines.chat.length]!;
      const duration = lineSeconds(speaker, text);
      staff.serve(duration, staff.nightCook);
      sim.events.emit('subtitle', { speaker, text, duration });
      this.talking = true;
    } };
  }
}

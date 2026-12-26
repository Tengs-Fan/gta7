// The four pavement stalls in render/country/cedarStalls.ts, west to east. These
// share the pavement with the Market Run, which keeps its own central marker.
import { PRODUCE_STANDS } from '../world/country/harbour';
import type { Character } from './entities';
import { NightTide } from './nightTide';
import type { Sim } from './sim';
import type { PlayerView } from './viewState';

export const TRADER_Z = 104.5;

function counterAt(p: Character): number {
  if (p.state !== 'normal' || p.pos.y > 1 || p.pos.z < 106.3 || p.pos.z > 108.3) return -1;
  return PRODUCE_STANDS.findIndex((x) => Math.abs(p.pos.x - x) <= 1.9);
}

/** Only the seller directly across the counter greets the player. */
export function marketCustomer(trader: Character, player: Character | null): Character | null {
  const b = trader.brain;
  if (!player || trader.act !== 'wait' || b?.mode !== 'browse' || b.phase !== 1 || b.spotZ !== TRADER_Z) return null;
  return PRODUCE_STANDS[counterAt(player)] === b.spotX ? player : null;
}

const FOOD = [
  null, // Marigold Row
  { name: '3 oysters', price: 6, health: 24 },
  { name: 'fresh plums', price: 4, health: 16 },
  { name: 'a maple waffle', price: 5, health: 20 },
] as const;

const TIPS = [
  'See that pier across Seawall Drive? There’s a speedboat tied up at the far end.',
  'Take Cedar Street north to Raven Head. Hop on the motorbike by the sign and press T for the Seawall Sprint.',
  'Taking the boat through the Narrows? Go between the two towers. The water stops short of the ramps.',
  'I lost my first Seawall lap at Driftwood Cove. Ease off before the bend, then give it some on the climb.',
];

interface Offer {
  label: string;
  accept?: () => void;
}

export class CedarMarket {
  private nextTip = 0;
  private talkingUntil = 0;

  private readonly night: NightTide;

  constructor(private readonly sim: Sim) {
    this.night = new NightTide(sim);
  }

  update(): void { this.night.update(); }

  /** The walk-up side only. Resolve again on E in case the trader has fled. */
  offer(slot: PlayerView): Offer | null {
    const p = slot.character;
    const i = counterAt(p);
    if (i < 0) return this.night.offer(slot);
    if (slot.down) return null;
    const sim = this.sim;
    switch (sim.peds.life.marketService(PRODUCE_STANDS[i]!)) {
      case 'closed': return { label: 'Cedar Public Market • Open 8 AM to 7 PM in dry weather.' };
      case 'off': return { label: 'Day off • Back tomorrow from 8 AM, weather permitting.' };
      case 'away': return { label: 'The trader has stepped away.' };
    }
    const food = FOOD[i];
    if (!food) {
      if (sim.time < this.talkingUntil) return null;
      return {
        label: 'Press E to ask the florist for a local tip',
        accept: () => {
          const duration = 7;
          this.talkingUntil = sim.time + duration;
          sim.events.emit('message', { text: 'Florist • ' + TIPS[this.nextTip], duration, ...slot.tag });
          this.nextTip = (this.nextTip + 1) % TIPS.length;
        },
      };
    }
    if (p.health >= p.maxHealth) return { label: `$${food.price} for ${food.name} • You’re at full health.` };
    if (slot.progress.money < food.price) return { label: `You need $${food.price} for ${food.name}.` };
    const gain = Math.min(food.health, p.maxHealth - p.health);
    return {
      label: `Press E for ${food.name} • $${food.price} (+${Math.ceil(gain)} health)`,
      accept: () => {
        if (!slot.progress.spend(food.price)) return;
        p.health += gain;
        sim.events.emit('money', { amount: -food.price, ...slot.tag });
        sim.events.emit('pickup', { kind: 'health', x: p.pos.x, y: p.pos.y + 1, z: p.pos.z });
      },
    };
  }
}

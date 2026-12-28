// Cedar, Kiln Point and the two Pender windows use the same market hours
// and prices per point of health. Kiln Point serves from the north.
import { PENDER_CAFE } from '../world/country/pender';
import { PRODUCE_STANDS } from '../world/country/harbour';
import { KILN_COUNTERS } from '../world/country/inlet';
import type { Character } from './entities';
import { NightTide } from './nightTide';
import type { Sim } from './sim';
import type { PlayerView } from './viewState';

export const TRADER_Z = 104.5;

const COUNTERS = [
  ...PRODUCE_STANDS.map(x => ({ x, z: TRADER_Z, min: 106.3, max: 108.3, half: 1.9 })),
  ...KILN_COUNTERS.map(({ x, z, front }) => ({ x, z, min: front - 2, max: front, half: 3.4 })),
  ...PENDER_CAFE.map(({ x, z, stand }) => ({ x, z, min: stand.maxZ, max: stand.maxZ + 2, half: 2.52 })),
];

function counterAt(p: Character): number {
  if (p.state !== 'normal' || p.pos.y > 1) return -1;
  const { x, z } = p.pos;
  return COUNTERS.findIndex(q => z >= q.min && z <= q.max && Math.abs(x - q.x) <= q.half);
}

/** Only the seller directly across the counter greets the player. */
export function marketCustomer(trader: Character, player: Character | null): Character | null {
  const b = trader.brain;
  if (!player || trader.act !== 'wait' || b?.mode !== 'browse' || b.phase !== 1) return null;
  const q = COUNTERS[counterAt(player)];
  return q && q.x === b.spotX && q.z === b.spotZ ? player : null;
}

const FOOD = [
  null, // Marigold Row
  { name: '3 oysters', price: 6, health: 24 },
  { name: 'fresh plums', price: 4, health: 16 },
  { name: 'a maple waffle', price: 5, health: 20 },
  { name: 'smoked sockeye', price: 7, health: 28 },
  { name: 'a Pippin Hollow apple', price: 3, health: 12 },
  { name: 'a Marble & Rye bun', price: 5, health: 20 },
  null, // Cut Stems
  { name: 'Lazy Q wild berries', price: 4, health: 16 },
  { name: 'two egg tarts', price: 4, health: 16 },
  { name: 'milk tea and a pineapple bun', price: 6, health: 24 },
] as const;

const TIPS = [
  'Follow Pacific Way west to the boardwalk. There’s a speedboat tied up at the end of Cedar Pier.',
  'Take Cedar Street north to Raven Head. Hop on the motorbike by the sign and press T for the Seawall Sprint.',
  'Taking the boat through the Narrows? Go between the two towers. The water stops short of the ramps.',
  'I lost my first Seawall lap at Driftwood Cove. Ease off before the bend, then give it some on the climb.',
];

const KILN_TIPS = [
  'See the lighthouse at the end of the lane? That’s Pilot Rock. The Harbour Hop stops there.',
  'See the bike lane behind me? Follow it east past the shipwright to the Southbank seawall.',
  'The shipyard crew call it the Glass Gap. Come down Cedar Street fast and aim between the studios.',
  'Head east past the painted silos. The Soundline ferry is just beyond the globe at Tideglass.',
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
    const { x, z } = COUNTERS[i]!;
    const kiln = i >= PRODUCE_STANDS.length;
    const cafe = PENDER_CAFE[i - PRODUCE_STANDS.length - KILN_COUNTERS.length];
    switch (sim.peds.life.marketService(x, z)) {
      case 'closed': return { label: `${cafe?.name ?? (kiln ? 'Kiln Point Market' : 'Cedar Public Market')} • Open 8 AM to 7 PM in dry weather.` };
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
          const tips = kiln ? KILN_TIPS : TIPS;
          sim.events.emit('message', { text: 'Florist • ' + tips[this.nextTip], duration, ...slot.tag });
          this.nextTip = (this.nextTip + 1) % tips.length;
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

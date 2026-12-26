import { auroraVisible, nightOf } from './clock';
import { lineSeconds } from './speech';
import type { Sim } from './sim';

// A round of hot chocolate at the Windhover. The first answer always gives directions.
export const BARISTA = 'June';
export const LIGHTS_TIP = "Hey, the northern lights are back. Follow the red posts behind the chimney. You'll get the whole sky up there.";
export const COCOA = [
  "There you go. Both hands on that mug, it's cold out.",
  "Extra marshmallows. You look like you had a long climb.",
] as const;
export const TRAIL_TIPS = [
  'Go out back, past the chimney. Follow the red posts to the telescope.',
  "Give the bronze bird a wave for me. My sister cast it right here in the valley.",
  "That telescope can see the whole harbour. Try it at sunset, when the towers turn pink.",
  "Mira still owes me a cocoa. She thinks a cable car can outrun a motorbike.",
  'Try the bend they call Sunrise Point. On a clear day you can see the whole inlet.',
] as const;

export class LodgeService {
  private nextTip = 0;
  private lastSighting = -1;
  private nextCup = 0;
  private speakingUntil = 0;

  constructor(private readonly sim: Sim) {}

  prompt(counter: boolean): string | null {
    const { player, peds, time } = this.sim;
    const hurt = player.health < player.maxHealth;
    if (counter && peds.kestrel?.barista) {
      if (!hurt && time < this.speakingUntil) return null;
      return hurt ? 'Press E to order hot chocolate • Free health refill' : 'Press E to ask June about the trail';
    }
    return hurt ? 'Press E for hot chocolate • Free health refill' : 'Press E for a trail tip at Kestrel Lodge';
  }

  visit(counter: boolean): void {
    const { sim } = this;
    const p = sim.player;
    const hurt = p.health < p.maxHealth;
    const staff = sim.peds.kestrel;
    if (hurt) {
      p.health = p.maxHealth;
      sim.events.emit('pickup', { kind: 'health', x: p.pos.x, y: p.pos.y + 1, z: p.pos.z });
      sim.events.emit('message', { text: 'Kestrel Lodge • Hot chocolate on the house. Health restored.', duration: 3 });
    }
    // A flask and trail notes by the hearth work even when June takes cover.
    if (!counter || !staff?.barista || sim.missions.active) {
      if (!hurt) sim.events.emit('message', { text: 'Kestrel Lodge • Cross behind the chimney. Follow the red posts west to the summit telescope.', duration: 6 });
      return;
    }
    if (sim.time < this.speakingUntil) return;
    const { day, hours } = sim.clock;
    const evening = nightOf(day, hours);
    let text: string;
    if (hurt) text = COCOA[this.nextCup++ % COCOA.length]!;
    else if (evening !== this.lastSighting && auroraVisible(sim.clock, sim.weather.state.cloud)) {
      this.lastSighting = evening;
      text = LIGHTS_TIP;
    } else text = TRAIL_TIPS[this.nextTip++ % TRAIL_TIPS.length]!;
    const duration = lineSeconds(BARISTA, text);
    staff.serve(duration, !hurt);
    this.speakingUntil = sim.time + duration;
    sim.events.emit('subtitle', { speaker: BARISTA, text, duration });
  }
}

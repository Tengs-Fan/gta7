import { dist3 } from '../core/math';
import { FOUR_OCLOCK_ID } from '../world/country/lanternLane';
import { elmDinner } from '../world/eastElm';
import { BOOK_CLUES } from './bookClues';
import type { Sim } from './sim';
import { lineSeconds } from './speech';
import type { PlayerView } from './viewState';

export const COOK = 'Jo';
export const REUNION = "Kit called. First thing she asked was if I remembered to soak the beans. That's my little sister. Thank you.";
export const SOUP = [
  'Here you go. Take the big piece of bread. I cut it crooked on purpose.',
  "Mind the bowl, it's hot. I saved you the end of the loaf for dipping.",
] as const;
export const SHIFT = {
  morning: "I put the coffee on at six. The night shift can smell it from the hospital across the street.",
  dinner: 'Supper by the TV shop, six to eight thirty. Nine sets and nobody can agree on a channel.',
  late: 'I go home at eleven. The soup stays out all night. That pot works longer hours than I do.',
  rain: "Come under the awning. If it rains in your bowl, I'll have to season it twice.",
} as const;
export const BLOCK = [
  'Free package clues at 7th Hand Books, just past the hotel. Lost the slip? Your map keeps a copy.',
  'The TV guy next door fixed my egg timer for a bowl of soup. It rings at lunchtime now.',
  'Club Orbit does stand-up at eight. When they ask for a show of hands, put yours up.',
  "Got a bike or a car? Cedar Market out west pays for deliveries. Last stop's my kitchen.",
  "If you're after records, Elm Exchange is just past Club Orbit. Look for the crates.",
] as const;

export class ElmKitchen {
  private readonly mealDay = new WeakMap<PlayerView, number>();
  private thanked = false;
  private nextBowl = 0;
  private nextStory = 0;
  private shift?: keyof typeof SHIFT;
  private raining = false;
  private heardUntil = 0;
  private speaking = false;

  constructor(private readonly sim: Sim) {
    if (!sim.multiplayer) sim.events.on('subtitle', ({ speaker, text, duration }) => {
      this.heardUntil = text ? sim.time + duration : 0;
      // The rescue can also have Jo talking. The mission owns that line even after the player leaves.
      const jo = speaker === COOK && !!text;
      this.speaking = jo && !sim.missions.active;
      if (jo && sim.missions.active) sim.peds.elm?.serve(duration);
    });
  }

  private canTalk(slot: PlayerView): boolean {
    const sim = this.sim;
    if (sim.multiplayer || slot.id !== 0 || slot.down || slot.controlLock || slot.wanted.level) return false;
    const cook = sim.peds.elm?.cook;
    const p = slot.character;
    // Dialogue plays at full volume. Let people step back to the curb, but don't follow them down the block.
    if (!cook || dist3(cook.pos, p.pos) > 14) return false;
    // The controller processes E before it sets the fresh aiming pose.
    if (p.state !== 'normal' || p.aiming || p.punchTimer > 0 || sim.lastInput.aim || sim.lastInput.fire) return false;
    return !sim.missions.active && !sim.missions.scene && !sim.missions.opening && !sim.missions.retryOffer() && !sim.activities.job;
  }

  prompt(slot: PlayerView, meal: string): string | null {
    const eaten = this.mealDay.get(slot) === this.sim.clock.day;
    if (!eaten && slot.character.health < slot.character.maxHealth) return meal;
    if (this.sim.time >= this.heardUntil && this.canTalk(slot)) {
      return (eaten ? 'Come back tomorrow for soup • ' : '') + 'Press E to ask Jo about the block';
    }
    if (eaten) return this.speaking ? 'Come back tomorrow for soup.' : 'East Elm Kitchen • Come back tomorrow.';
    return this.speaking ? null : 'East Elm Kitchen • You’re at full health.';
  }

  private about(slot: PlayerView): string {
    // Mention the rain once. A long shower shouldn't crowd out a change of shift.
    const rain = this.sim.weather.state.rain > 0.25;
    const shower = rain && !this.raining;
    this.raining = rain;
    if (shower) return SHIFT.rain;
    const h = this.sim.clock.hours;
    const shift = elmDinner(h) ? 'dinner' : h < 10 ? 'morning' : h > 20 ? 'late' : undefined;
    const changed = this.shift !== shift;
    this.shift = shift;
    if (changed && shift) return SHIFT[shift];
    if (this.nextStory === 0 && slot.progress.packages.length >= BOOK_CLUES.length) this.nextStory++;
    const text = BLOCK[this.nextStory]!;
    this.nextStory = (this.nextStory + 1) % BLOCK.length;
    return text;
  }

  visit(slot: PlayerView): void {
    const { sim } = this;
    const p = slot.character;
    // The covered pot stays out all night. Each player gets their own serving, even if Jo is busy or away.
    const meal = p.health < p.maxHealth && this.mealDay.get(slot) !== sim.clock.day;
    if (meal) {
      this.mealDay.set(slot, sim.clock.day);
      p.health = Math.min(p.maxHealth, p.health + 40);
      sim.events.emit('message', { text: 'East Elm Kitchen • Soup and fresh bread.', duration: 3, ...slot.tag });
    }
    if (sim.time < this.heardUntil || !this.canTalk(slot)) return;
    const home = !this.thanked && slot.progress.hasDone(FOUR_OCLOCK_ID);
    const text = home ? REUNION : meal ? SOUP[this.nextBowl++ % SOUP.length]! : this.about(slot);
    if (home) this.thanked = true;
    const duration = lineSeconds(COOK, text);
    sim.peds.elm!.serve(duration);
    sim.events.emit('subtitle', { speaker: COOK, text, duration });
  }

  update(): void {
    if (!this.speaking) return;
    if (this.sim.time >= this.heardUntil) this.speaking = false;
    else if (!this.canTalk(this.sim.players[0]!)) this.sim.events.emit('subtitle', { speaker: '', text: '', duration: 0 });
  }
}

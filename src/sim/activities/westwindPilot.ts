// Lookouts are timed against flightAt, in seconds from casting off. A view
// passes quickly, so a busy intercom costs a remark rather than queuing it.
import type { Emitter } from '../../core/emitter';
import type { SimEvents } from '../events';
import { lineSeconds } from '../speech';

export const PILOT = 'Pilot';
export const PILOT_LINES = [
  // To Cedar Pier, with the left wing towards town.
  [
    { at: 17, text: "Hear that spray? It'll go quiet when we lift off." },
    { at: 38, text: 'Wrenfield Castle, off the left wing. Quite a front lawn.' },
    { at: 54, text: 'Those circles in the wheat? The farmer says he was asleep.' },
    { at: 88, text: "Raven Head on the left. We'll land just past the point." },
    { at: 118, text: 'Here we are, Cedar Pier. Mind your step on the floats.' },
  ],
  // To Azur Pier. Leave time to turn back inland before pointing out the skyline.
  [
    { at: 12, text: "We'll turn inland past the point. Best view's on your right." },
    { at: 37, text: "See that globe on your right? That's Tideglass. Try the door underneath." },
    { at: 67, text: "There's the city. I always look for the cranes first." },
    { at: 88, text: "Ferris wheel off the right wing. That's where we're headed." },
    { at: 119, text: "Easy does it. I'll bring the left float alongside the pier." },
  ],
] as const;

export class WestwindPilot {
  private readonly off: () => void;
  private elapsed = 0;
  private busyUntil = 0;
  private speaking = false;
  private next = 0;

  constructor(private readonly events: Emitter<SimEvents>, private readonly from: number) {
    this.off = events.on('subtitle', ({ speaker, text, duration }) => {
      this.speaking = speaker === PILOT;
      this.busyUntil = text ? this.elapsed + duration + 0.5 : 0;
    });
  }

  update(elapsed: number): void {
    this.elapsed = elapsed;
    const cues = PILOT_LINES[this.from]!;
    while (this.next < cues.length && elapsed >= cues[this.next]!.at) {
      const { at, text } = cues[this.next++]!;
      if (elapsed - at < 0.5 && elapsed >= this.busyUntil) {
        this.events.emit('subtitle', { speaker: PILOT, text, duration: lineSeconds(PILOT, text) });
      }
    }
  }

  end(): void {
    this.off();
    // The normal skip signal also cancels a recording still being decoded.
    if (this.speaking) this.events.emit('subtitle', { speaker: '', text: '', duration: 0 });
  }
}

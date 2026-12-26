// Lookouts are timed against flightAt, in seconds from casting off. A view
// passes quickly, so a busy intercom costs a remark rather than queuing it.
import type { Emitter } from '../../core/emitter';
import type { SimEvents } from '../events';
import { RideGuide } from './rideGuide';

export const PILOT = 'Pilot';
export const PILOT_LINES = [
  // To Cedar Pier, with the left wing towards town.
  [
    { at: 17, text: "Hear that spray? It'll go quiet when we lift off." },
    { at: 38.5, text: 'Wrenfield Castle, off the left wing. Quite a front lawn.' },
    { at: 56, text: 'Those circles in the wheat? The farmer says he was asleep.' },
    { at: 85.5, text: "Look left. That's the Crown. Snow all year." },
    { at: 98, text: "Raven Head on the left. We'll land just past the point." },
    { at: 131, text: 'Here we are, Cedar Pier. Mind your step on the floats.' },
  ],
  // To Azur Pier. Leave time to turn back inland before pointing out the skyline.
  [
    { at: 12, text: "We'll turn inland past the point. Best view's on your right." },
    { at: 40, text: "See that globe on your right? That's Tideglass. Try the door underneath." },
    { at: 50.5, text: 'On the right, the Crown. My favourite turn.' },
    { at: 85, text: "There's the city. I always look for the cranes first." },
    { at: 99, text: "Ferris wheel off the right wing. That's where we're headed." },
    { at: 132, text: "Easy does it. I'll bring the left float alongside the pier." },
  ],
] as const;

export class WestwindPilot extends RideGuide {
  constructor(events: Emitter<SimEvents>, from: number) {
    super(events, PILOT, PILOT_LINES[from]!);
  }
}

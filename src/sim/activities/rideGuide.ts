import type { Emitter } from '../../core/emitter';
import type { SimEvents } from '../events';
import { lineSeconds } from '../speech';

type Cue = { at: number; text: string };

export class RideGuide {
  private readonly off: () => void;
  private elapsed = 0;
  private busyUntil = 0;
  private speaking = false;
  private next = 0;

  constructor(private readonly events: Emitter<SimEvents>, private readonly speaker: string, private readonly cues: readonly Cue[]) {
    this.off = events.on('subtitle', ({ speaker, text, duration }) => {
      this.speaking = speaker === this.speaker;
      this.busyUntil = text ? this.elapsed + duration + 0.5 : 0;
    });
  }

  update(elapsed: number): void {
    this.elapsed = elapsed;
    const { cues, speaker } = this;
    while (this.next < cues.length && elapsed >= cues[this.next]!.at) {
      const { at, text } = cues[this.next++]!;
      if (elapsed - at < 0.5 && elapsed >= this.busyUntil) {
        this.events.emit('subtitle', { speaker, text, duration: lineSeconds(speaker, text) });
      }
    }
  }

  end(): void {
    this.off();
    // The normal skip signal also cancels a recording still being decoded.
    if (this.speaking) this.events.emit('subtitle', { speaker: '', text: '', duration: 0 });
  }
}

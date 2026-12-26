import { Vector3 } from 'three';

/** Which side crossed the next beat this frame, including the wrap at the end of a stroke pair. */
function sideAt(cycle: number, step: number, first: number, beats: number): number {
  const phase = ((cycle + 1 - first) % 1) * beats;
  const beat = Math.floor(phase);
  return phase - beat < step * beats ? (beat % 2 ? -1 : 1) : 0;
}

/** The posed hand and heel at the surface, sampled only on their contact frames. */
export class SwimContacts {
  readonly hand = new Vector3();
  readonly heel = new Vector3();
  handSide = 0;
  scullSide = 0;
  lifting = false;
  kickSide = 0;
  frame = 0;
  crawl = 0;

  sample(frame: number, cycle: number, step: number, crawl: number): void {
    this.frame = frame;
    this.crawl = crawl;
    // The palms fan out just under the water while treading. They can be heard,
    // but never make the foam or drops of breaking the surface.
    this.scullSide = crawl < 0.18 ? sideAt(cycle, step, 0.10, 2) : 0;
    if (crawl < 0.65) step = 0;
    // The fingers skim in just before full extension. The hand at the hip lifts into recovery.
    const entry = sideAt(cycle, step, 0.94, 2);
    const exit = sideAt(cycle, step, 0.66, 2);
    this.handSide = entry || exit;
    this.lifting = exit !== 0;
    // Each heel crests shortly before its thigh does.
    this.kickSide = sideAt(cycle, step, 0.06, 6);
  }
}

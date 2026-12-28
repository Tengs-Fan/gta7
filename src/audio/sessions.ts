// These two stations play live recordings from end to end without DJ links.
// The URLs are resolved at build time. Nothing here preloads or decodes an album.
export interface RecordCut {
  artist: string;
  title: string;
  seconds: number;
  src: string;
}

export const BREAKWATER: readonly RecordCut[] = [
  { artist: 'Trestle', title: 'Through the Switchbacks', seconds: 102, src: new URL('../assets/sessions/switchbacks.mp3', import.meta.url).href },
  { artist: 'Spare Parts', title: 'Last Ferry Out', seconds: 84, src: new URL('../assets/sessions/last-ferry.mp3', import.meta.url).href },
  { artist: 'Low Clearance', title: 'Change for the Meter', seconds: 109, src: new URL('../assets/sessions/the-meter.mp3', import.meta.url).href },
  { artist: 'Kid Fern', title: 'Sixty Feet of Rain', seconds: 93, src: new URL('../assets/sessions/sixty-feet.mp3', import.meta.url).href },
];
export const NACRE: readonly RecordCut[] = [
  { artist: 'Jean Noel', title: 'Reflets sur le quai', seconds: 100, src: new URL('../assets/sessions/jetty.mp3', import.meta.url).href },
  { artist: 'Banks and Chan', title: 'Late Transfer', seconds: 114, src: new URL('../assets/sessions/late-transfer.mp3', import.meta.url).href },
  { artist: 'June Wong Quartet', title: 'After the Last Tram', seconds: 105, src: new URL('../assets/sessions/last-tram.mp3', import.meta.url).href },
  { artist: 'Duarte Sextet', title: 'Driftwood in June', seconds: 98, src: new URL('../assets/sessions/driftwood.mp3', import.meta.url).href },
];

/** Both stations keep broadcasting when the player gets out or changes the dial. */
export function recordAt(cuts: readonly RecordCut[], time: number) {
  let offset = time % cuts.reduce((total, cut) => total + cut.seconds, 0);
  for (const cut of cuts) {
    if (offset < cut.seconds) return { cut, offset };
    offset -= cut.seconds;
  }
  throw new Error('Empty radio rotation');
}

/** One streaming decoder feeds the same mix bus as the procedural instruments.
 * Large stereo tracks would otherwise cost about 40 MB apiece as AudioBuffers. */
export class RecordPlayer {
  private readonly media = new Audio();
  private current: RecordCut | null = null;

  constructor(ctx: AudioContext, music: GainNode) {
    ctx.createMediaElementSource(this.media).connect(music);
  }

  play(cut: RecordCut, offset: number) {
    if (this.current !== cut) {
      this.media.src = cut.src;
      this.current = cut;
    }
    this.media.currentTime = offset;
    // A fast switch or exit cancels play() before the network has responded.
    void this.media.play().catch(e => {
      if (e.name !== 'AbortError') console.warn('Car radio', e.message);
    });
  }

  pause() {
    this.media.pause();
  }

  stop() {
    if (!this.current) return;
    this.current = null;
    this.media.pause();
    this.media.removeAttribute('src');
    this.media.load();
  }
}

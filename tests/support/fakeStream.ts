// A previous owner's tuner can select an album in any of the driving tests.
// The browser suite covers decoding and actual levels on the music bus.
export class FakeStream {
  paused = true;
  currentTime = 0;
  src = '';
  async play() { this.paused = false; }
  pause() { this.paused = true; }
  removeAttribute(key: string) { if (key === 'src') this.src = ''; }
  load() { this.currentTime = 0; }
}

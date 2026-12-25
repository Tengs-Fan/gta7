// Delivered gameplay frames only. Keep the timestamps here in the HUD, never in settings or the save.
import './frameMonitor.css';

const WINDOW_MS = 2000;
const REFRESH_MS = 500;
const GAP_MS = 1000;

export class FrameMonitor {
  readonly el = document.createElement('div');
  private readonly fps = document.createElement('b');
  private readonly p95 = document.createElement('b');
  private readonly times: number[] = [];
  private readonly intervals: number[] = [];
  private nextReadout = 0;

  constructor(parent: HTMLElement) {
    this.el.className = 'frame-monitor hidden';
    this.el.dataset.el = 'frameMonitor';
    const unit = (text: string) => {
      const label = document.createElement('span');
      label.textContent = text;
      return label;
    };
    this.el.append(this.fps, unit(' FPS'), unit(' P95 '), this.p95, unit(' ms'));
    parent.appendChild(this.el);
  }

  reset(): void {
    if (!this.times.length) return;
    this.times.length = this.intervals.length = 0;
    this.el.classList.add('hidden');
  }

  /** Accepted requestAnimationFrame time, in ms. The first frame after a break establishes the new baseline. */
  frame(now: number): void {
    const times = this.times;
    const last = times.at(-1);
    if (last !== undefined && (now <= last || now - last > GAP_MS)) this.reset();
    if (!times.length) this.nextReadout = now + WINDOW_MS;
    times.push(now);
    if (now < this.nextReadout) return;
    this.nextReadout = now + REFRESH_MS;

    // Keep the frame straddling the start of the window. A single slow frame counts at its full duration.
    let start = 0;
    while (times[start + 1] <= now - WINDOW_MS) start++;
    if (start) times.splice(0, start);
    const ms = this.intervals;
    const n = times.length - 1;
    ms.length = n;
    for (let i = 0; i < n; i++) ms[i] = times[i + 1] - times[i];
    ms.sort((a, b) => a - b);
    this.fps.textContent = (1000 * n / (now - times[0])).toFixed(1);
    this.p95.textContent = ms[Math.ceil(n * 0.95) - 1].toFixed(1);
    this.el.classList.remove('hidden');
  }
}

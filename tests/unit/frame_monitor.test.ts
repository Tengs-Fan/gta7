import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameMonitor } from '../../src/ui/widgets/frameMonitor';
import { installPage } from './fake_dom';

beforeEach(() => { installPage(); });
afterEach(() => vi.unstubAllGlobals());

describe('FPS monitor', () => {
  it('uses elapsed wall time and nearest-rank p95, dropping old frames after two seconds', () => {
    const m = new FrameMonitor(document.createElement('div'));
    // 18 × 80 ms, then 200 ms and 360 ms. The hitch contributes all its time to the average.
    for (let t = 0; t <= 1440; t += 80) m.frame(t);
    m.frame(1640);
    expect(m.el.classList.contains('hidden')).toBe(true);
    m.frame(2000);
    expect(m.el.classList.contains('hidden')).toBe(false);
    expect(m.el.textContent).toBe('10.0 FPS P95 200.0 ms');
    for (let t = 2025; t < 2500; t += 25) m.frame(t);
    expect(m.el.textContent).toBe('10.0 FPS P95 200.0 ms');
    for (let t = 2500; t <= 4000; t += 25) m.frame(t);
    expect(m.el.textContent).toBe('40.0 FPS P95 25.0 ms');
  });

  it('waits for fresh samples after a long gap or an explicit reset', () => {
    const m = new FrameMonitor(document.createElement('div'));
    for (let t = 0; t <= 2000; t += 25) m.frame(t);
    expect(m.el.classList.contains('hidden')).toBe(false);
    m.frame(3500);
    expect(m.el.classList.contains('hidden')).toBe(true);
    for (let t = 3550; t <= 5500; t += 50) m.frame(t);
    expect(m.el.textContent).toBe('20.0 FPS P95 50.0 ms');
    m.reset();
    m.frame(5600);
    expect(m.el.classList.contains('hidden')).toBe(true);
    for (let t = 5610; t <= 7600; t += 10) m.frame(t);
    expect(m.el.textContent).toBe('100.0 FPS P95 10.0 ms');
  });
});

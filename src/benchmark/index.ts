import { COUNT, PACIFIC_COUNT, device, Driver, driveRoute, type Api, type Segment } from './route';
import { pacificBenchmark } from './mode';
import { FRAME_BUDGET } from './stats';
import './style.css';

const play = '<a href="./">Play the game</a>';
const replay = '<button data-again>Run again</button>';

const scenes = pacificBenchmark ? PACIFIC_COUNT : COUNT;
const duration = pacificBenchmark ? '1 minute' : '4 minutes';

/** Opt-in via ?benchmark=high or ?benchmark=pacific. The game still owns the animation loop, scene, input frames and HUD. */
export function showBenchmark(g: Api): void {
  const { game } = g;
  const driver = new Driver();
  const panel = document.createElement('main');
  panel.className = 'benchmark';
  panel.setAttribute('aria-label', 'Graphics benchmark');
  document.body.append(panel);
  game.menus.closeAll();
  game.input.detach();
  game.start(driver.read);

  const display = (state: string, content: string) => {
    panel.dataset.state = state;
    panel.innerHTML = content;
    panel.querySelector('[data-again]')?.addEventListener('click', () => location.reload());
    panel.scrollTop = 0;
  };
  display('preparing', `
    <section class="bench-card">
      <div class="bench-tag">Grand Turbo Anarchy &nbsp; / &nbsp; High</div>
      <h1>Graphics test</h1>
      <p class="bench-lead">${pacificBenchmark ? 'Cedar Harbour to Pilot Rock' : 'Saint-Azur to Mount Kestrel'}</p>
      <p>Ride through ${scenes} scenes in about ${duration}. ${pacificBenchmark
        ? 'Drive down Pacific Way, ride the glass lift, cross the harbour on Kingfisher and finish on the Southbank seawall after dark.'
        : 'Drive through rainy East Elm and Cedar Narrows, tour Southbank, climb the Crown Range and watch the peaks from a Westwind flight.'}</p>
      <p>The goal is 30 FPS or better on High. Keep this tab open and the window at the same size. Your saves, map and settings stay untouched. Press Esc to stop.</p>
      <div class="bench-machine"></div>
      <nav><button data-go disabled>Preparing shaders…</button>${play}</nav>
    </section>`);
  const go = panel.querySelector<HTMLButtonElement>('[data-go]')!;
  const machine = panel.querySelector<HTMLElement>('.bench-machine')!;
  const showDevice = () => {
    const d = device(g);
    const { loaded, total } = d.assets;
    const detail = total && loaded === total ? `${total} assets loaded` :
      total ? `Reduced detail · ${loaded} of ${total} assets loaded` : 'Reduced detail · no asset library';
    machine.textContent = [d.buffer.join(' × '), d.gpu, detail].join('  ·  ');
  };
  showDevice();
  window.addEventListener('resize', showDevice);
  const ready = () => {
    if (game.frames <= 20 || game.renderer.stats().shadersLeft > 0) {
      requestAnimationFrame(ready);
      return;
    }
    if (game.renderer.software || game.renderer.currentQuality !== 'high') {
      game.stop();
      panel.dataset.state = 'unsupported';
      go.textContent = 'Hardware rendering required';
      machine.textContent += ' · Enable hardware acceleration to test High.';
      return;
    }
    panel.dataset.state = 'ready';
    go.disabled = false;
    go.textContent = 'Start test';
    go.focus();
  };
  requestAnimationFrame(ready);

  go.addEventListener('click', async () => {
    window.removeEventListener('resize', showDevice);
    const hardware = device(g);
    const segments: Segment[] = [];
    display('running', `
      <section class="bench-ticker">
        <div><span></span><strong></strong><output></output><button class="bench-cancel" aria-label="Stop test (Escape)">Stop <kbd>Esc</kbd></button></div>
        <progress max="${scenes}" value="0" aria-label="Scenes measured"></progress>
      </section>`);
    const count = panel.querySelector('span')!;
    const place = panel.querySelector('strong')!;
    const rate = panel.querySelector('output')!;
    const progress = panel.querySelector('progress')!;
    const update = (name: string, fraction: number, fps?: number) => {
      count.textContent = (segments.length + 1) + ' / ' + scenes;
      place.textContent = name;
      rate.value = fps ? fps.toFixed(1) + ' FPS' : 'Warming up';
      progress.value = segments.length + Math.min(fraction, 1);
    };
    const stop = new AbortController();
    const options = { signal: stop.signal };
    const cancel = () => stop.abort(new Error(`No scores were saved. A full run takes about ${duration}.`));
    const changed = () => stop.abort(new Error('Keep the game in front and the window at the same size during the test.'));
    window.addEventListener('keydown', e => { if (e.key === 'Escape') cancel(); }, options);
    window.addEventListener('blur', changed, options);
    window.addEventListener('resize', changed, options);
    document.addEventListener('visibilitychange', changed, options);
    panel.querySelector('button')!.addEventListener('click', cancel, options);
    try {
      g.newGame({ intro: false });
      await driveRoute(g, driver, update, segment => segments.push(segment), stop.signal, pacificBenchmark);
      const report = {
        device: hardware, route: pacificBenchmark ? 'pacific' : 'high', targetFps: 30, date: new Date().toISOString(),
        build: document.querySelector<HTMLScriptElement>('script[type=module]')?.src.split('/').pop(),
        segments,
      };
      display('complete', results(segments));
      panel.querySelector('.bench-machine')!.textContent = machine.textContent;
      const download = panel.querySelector<HTMLAnchorElement>('[download]')!;
      download.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    } catch (error) {
      display('stopped', `<section class="bench-card"><h1>Test stopped</h1><p></p><nav>${replay}${play}</nav></section>`);
      panel.querySelector('p')!.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      stop.abort();
      game.stop();
      game.hud.setVisible(false);
      game.menus.closeAll();
      panel.querySelector<HTMLElement>('nav > :first-child')?.focus({ preventScroll: true });
    }
  }, { once: true });
}

function results(segments: Segment[]): string {
  const complete = segments.filter(s => s.valid);
  const lowest = complete.reduce((a, b) => a.avgFps < b.avgFps ? a : b);
  const ok = complete.filter(s => s.avgFps >= 30).length;
  const missed = segments.filter(s => !s.valid);
  const slow = complete.reduce((n, s) => n + s.overBudget, 0);
  const total = complete.reduce((n, s) => n + s.frames, 0);
  const top = Math.max(60, ...complete.map(s => s.avgFps));
  const rows = segments.map(s => `
    <tr${s.valid ? '' : ' class="bench-missed"'}>
      <th scope="row">${s.name}</th>
      <td class="bench-plot"><div style="--target:${3000 / top}%;--average:${100 * s.avgFps / top}%"></div></td>
      <td class="${s.avgFps >= 30 ? 'bench-good' : 'bench-low'}">${s.valid ? s.avgFps.toFixed(1) : 'Stopped'}</td>
      <td class="${s.p95ms > FRAME_BUDGET ? 'bench-low' : ''}">${s.p95ms.toFixed(1)} ms</td>
      <td>${s.cpuP95ms.toFixed(1)} ms</td>
      <td>${s.overBudget} / ${s.frames}</td>
    </tr>`).join('');
  return `<section class="bench-results">
    <div class="bench-tag">Graphics test &nbsp; / &nbsp; High</div>
    <h1>${ok} of ${scenes} at 30+ FPS</h1>
    <p>Lowest average &nbsp; <b>${lowest.name} · ${lowest.avgFps.toFixed(1)} FPS</b><br>${slow} of ${total} measured frames took over ${FRAME_BUDGET} ms.</p>
    ${missed.map(s => `<p class="bench-low">${s.name} · ${s.problem ?? 'Traffic or a blocked route cut the scene short.'}</p>`).join('')}
    <div class="bench-machine"></div>
    <nav><a download="gta7-${pacificBenchmark ? 'pacific' : 'high'}.json">Download JSON</a>${replay}${play}</nav>
    <p class="bench-info">At 30 FPS each frame has about 33 ms. P95 is the time 95% of frames stayed within. CPU time covers the game’s work in JavaScript.</p>
    <table>
      <thead><tr><th scope="col">Scene</th><th class="bench-plot" scope="col">Target &nbsp; 30 FPS</th><th>Avg FPS</th><th>P95</th><th>CPU P95</th><th>Over ${FRAME_BUDGET} ms</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </section>`;
}

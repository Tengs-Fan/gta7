import '@fontsource/anton/latin-400.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import { highBenchmark } from './benchmark/mode';
import { Game, prepareWorld, type EarlyWorld } from './game';
import { installCombatDebug } from './combatDebug';
import { installDebugApi, registerDebug } from './debug';
import { netOptionsFromUrl } from './net/url';
import { runBoot } from './boot';
import { setLoadingNote, setLoadingProgress } from './loadingScreen';
import { assets, PRELOAD_TIMEOUT_MS, type AssetKind } from './render/assets';
import { browserBackend, playAsset } from './render/assets/browser';
import { fetchFirstPeople, loadFirstPeople, loadOtherPeople } from './render/assets/people';
import { fetchSights } from './render/city/sightView';
import { setStreetPlan, standingPlan } from './world/layout';
import { planByName } from './world/plans';
import { layOut, StaticWorld } from './world/staticWorld';

function webgl2Available(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    const ok = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

function showError(ui: HTMLElement, title: string, text: string): void {
  ui.innerHTML = `<div class="error"><div><h2 style="font-family:Anton,Impact,sans-serif;font-size:44px;margin:0 0 12px">${title}</h2><p>${text}</p></div></div>`;
}

async function boot(): Promise<void> {
  const ui = document.getElementById('ui')!;
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  let early: EarlyWorld | undefined;
  // ?assets=0 skips the asset preload: every view then builds its procedural model.
  const useAssets = new URLSearchParams(location.search).get('assets') !== '0';
  // The browser tests that name the old straight grid's coordinates stand their page on it (tests/e2e/helpers.ts).
  const asked = (window as unknown as { __gta7Test?: { plan?: string } }).__gta7Test?.plan;
  if (asked) setStreetPlan(planByName(asked));
  // ?plan=grid stands the dev build's city on the old straight grid, ?plan=lake on the Lakefront, ?plan=bent on the tests' bent plan.
  if (import.meta.env.DEV) {
    const plan = new URLSearchParams(location.search).get('plan');
    if (plan) setStreetPlan(plan === 'bent' ? (await import('../tests/support/bentPlan')).BENT_PLAN : planByName(plan));
  }
  try {
    await runBoot({
      showLoading() {
        if (webgl2Available()) return true;
        showError(ui, 'WEBGL 2 REQUIRED', 'Your browser or graphics driver does not support WebGL 2. Try a recent Chrome, Edge or Firefox with hardware acceleration enabled.');
        return false;
      },
      // Fonts are used for canvas-drawn signs; wait briefly so they render with the right typeface.
      async fonts() {
        try {
          await Promise.race([
            Promise.all([document.fonts.load('400 40px Anton'), document.fonts.load('700 40px Rajdhani'), document.fonts.load('600 40px Rajdhani'), document.fonts.load('700 40px "Noto Sans TC Subset"', '杉港華埠')]),
            new Promise((r) => setTimeout(r, 2500)),
          ]);
        } catch {
          // Fall back to system fonts.
        }
      },
      // Never rejects: assets that fail or stall fall back to the procedural models.
      assets: async (onProgress) => {
        if (!useAssets) return;
        const skip = new AbortController();
        const quick = ui.querySelector<HTMLButtonElement>('[data-quick-start]')!;
        quick.onclick = () => {
          quick.hidden = true;
          skip.abort();
        };
        // Most players only see the photo, bar and transfer count. On slow links
        // let the player decide whether to wait for the rest of the artwork.
        const offer = setTimeout(() => { quick.hidden = false; }, PRELOAD_TIMEOUT_MS);
        const start = performance.now();
        setLoadingNote(ui, 'Loading models and textures…');
        const models = assets.preload((f, info) => {
          onProgress(f);
          if (info && performance.now() - start > 5000) {
            setLoadingNote(ui, `Models and textures · ${(info.loadedBytes / 1e6).toFixed(1)} / ${(info.totalBytes / 1e6).toFixed(1)} MB`);
          }
        }, { backend: browserBackend, filter: playAsset, skip: skip.signal });
        const people = fetchFirstPeople();
        const sights = fetchSights(standingPlan().sights ?? []);
        // Let a cached load finish first. If files are still coming in after
        // a second, use the download time to prepare the parts of the world
        // that don't need the remaining artwork. Yield for decoding and input.
        await Promise.race([models, new Promise((r) => setTimeout(r, 1000))]);
        if (!assets.ready) {
          layOut();
          await paint();
          early = { world: new StaticWorld() };
          const work = prepareWorld(early);
          await paint();
          while (!assets.ready && !work.next().done) await paint();
        }
        const report = await models;
        clearTimeout(offer);
        quick.remove();
        if (report.skipped) setLoadingNote(ui, 'Starting with reduced detail…');
        else if (report.manifestFailed || report.failed.length) setLoadingNote(ui, 'Some files were unavailable. Using simpler graphics.');
        else setLoadingNote(ui, 'Preparing the graphics…');
        await Promise.all([people, sights]);
      },
      onProgress: (f) => setLoadingProgress(ui, f),
      paint,
      startGame: (onProgress) => startGame(ui, canvas, useAssets, onProgress, early),
    });
  } catch (err) {
    console.error(err);
    showError(ui, 'COULD NOT START', `The game failed to initialise: ${String(err instanceof Error ? err.message : err).replace(/</g, '&lt;')}`);
  }
}

/** Resolves once the page has drawn. In a hidden tab, which draws nothing, soon after. */
const paint = (): Promise<void> => new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0))));

/** How long the loading bar may stand still while the game is built, where its steps allow it. */
const PAINT_EVERY_MS = 100;

/** Building the game for longer than this, the loading screen says why. */
const SLOW_BUILD_MS = 9000;
/** A driver that has not seen the shaders takes its time over them, and Firefox builds them one after the other. */
const SLOW_NOTE = 'Preparing the graphics. This takes longest on the first visit.';
/** How much of the building is done once the game stands; the rest is the shaders of its first picture. */
const BUILT = 0.4;

async function startGame(ui: HTMLElement, canvas: HTMLCanvasElement, useAssets: boolean, onProgress: (fraction: number) => void, early?: EarlyWorld): Promise<void> {
  // Unseen till there is a picture: to paint the page with the canvas in it, Firefox waits for all the driver was given.
  canvas.style.visibility = 'hidden';
  const making = Game.makeParts(canvas, early);
  const since = performance.now();
  let made = making.next();
  let painted = since;
  while (!made.done) {
    // (Many steps are short: a picture after each would cost more than the steps.)
    if (performance.now() - painted < PAINT_EVERY_MS) {
      made = making.next();
      continue;
    }
    onProgress(made.value);
    if (performance.now() - since > SLOW_BUILD_MS) setLoadingNote(ui, SLOW_NOTE);
    await paint();
    painted = performance.now();
    made = making.next();
  }
  const loading = ui.querySelector('.loading');
  const { renderer } = made.value;
  if (useAssets && !renderer.software) await loadFirstPeople(renderer.crowd.avatars);
  const game = new Game(canvas, ui, made.value);
  if (useAssets && !renderer.software) void loadOtherPeople(renderer.crowd.avatars);
  const api = installDebugApi(game);
  installCombatDebug(game);
  // Errors outside the frame loop (DOM handlers, promises) never stop the game: they are logged, and the
  // crash report lists them should the game break later.
  window.addEventListener('error', (e) => {
    console.error('GTA7 uncaught error', e.error ?? e.message);
    game.noteEvent('error', String(e.message || e.error));
  });
  window.addEventListener('unhandledrejection', (e) => {
    console.error('GTA7 unhandled rejection', e.reason);
    game.noteEvent('rejection', String(e.reason instanceof Error ? e.reason.message : e.reason));
  });
  if (highBenchmark) {
    const { showBenchmark } = await import('./benchmark');
    showBenchmark(api);
  } else game.start();
  // The loading screen stays until the first picture has its shaders and is drawn under it.
  void (async () => {
    for (let done = 0; done < 1; done = game.renderer.prepared) {
      onProgress(BUILT + (1 - BUILT) * done);
      if (performance.now() - since > SLOW_BUILD_MS) setLoadingNote(ui, SLOW_NOTE);
      await paint();
    }
    canvas.style.visibility = '';
    await paint();
    await paint();
    loading?.remove();
  })();
  // ?mp=1 joins a multiplayer room straight away (no WebSocket is opened otherwise).
  if (highBenchmark) return;
  const mp = netOptionsFromUrl(location.search, location, !!document.querySelector('meta[name="gta7-server"]'));
  if (mp) void game.joinMultiplayer(mp);
}

// window.__gta7.ext.assets: what the preload loaded, for the tests and the console.
registerDebug('assets', {
  report: () => ({ ...assets.report, ready: assets.ready, loadedIds: assets.ids().length }),
  ids: (kind?: AssetKind) => assets.ids(kind),
  entry: (id: string) => assets.entry(id),
  warmGroup: () => assets.warmGroup(),
  list: () => (assets.manifest?.entries ?? []).map((e) => ({ id: e.id, kind: e.kind, bytes: e.bytes, loaded: assets.has(e.id) })),
});

void boot();

#!/usr/bin/env node
// Scripted playtests against a running build of the game (npm run build && npm run preview).
//
//   node scripts/playtest.mjs --scenario tour --out /tmp/shots
//   node scripts/playtest.mjs --script my-steps.mjs --out /tmp/shots --url http://localhost:4173/
//
// A scenario or script drives the real game through window.__gta7 and real keyboard/mouse input,
// saves screenshots to --out and writes --out/report.json (console errors, state snapshots and
// per-segment performance). Built-in scenarios: tour, drive, chase, night, rainnight, perf. A custom --script
// is an ES module exporting `default async function (t)`, where `t` is the helper object below.
//
// Pointer lock is refused (headless Chromium that grants it stops delivering frames); --pointer-lock
// allows it, adding lock=1 to the URL, which the game needs under automation. The game is opened with
// intro=0 (no automatic first mission) unless --intro is passed.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { bundledExecutables, currentBrowserLaunch } from './browserFlags.mjs';

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def;
};
const flag = (name) => argv.includes(`--${name}`);

const url = (() => {
  const u = new URL(opt('url', `http://localhost:${opt('port', '4173')}/`));
  if (!flag('intro')) u.searchParams.set('intro', '0');
  if (flag('pointer-lock')) u.searchParams.set('lock', '1');
  return u.toString();
})();
const out = resolve(opt('out', '/tmp/gta7-playtest'));
const scenario = opt('scenario', opt('script') ? null : 'tour');
const scriptPath = opt('script', null);
const [vw, vh] = opt('size', '1600x900').split('x').map(Number);
const headless = !flag('headed');

mkdirSync(out, { recursive: true });

const launch = currentBrowserLaunch(chromium, { headless, software: flag('swiftshader'), swiftshaderEnv: 'one' });
const browser = await chromium.launch({ headless, ...launch });
// --video records the whole session to <out>/video.webm (Playwright's screencast, 25 fps).
const page = await browser.newPage({ viewport: { width: vw, height: vh }, ...(flag('video') ? { recordVideo: { dir: out, size: { width: vw, height: vh } } } : {}) });
// Headless Chromium that grants pointer lock can stop delivering frames and grow without bound,
// so automated runs refuse the lock (clicks then shoot unlocked); --pointer-lock opts back in.
if (!flag('pointer-lock')) {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.requestPointerLock = function () {
      throw new DOMException('pointer lock disabled under automation', 'NotSupportedError');
    };
  });
}
// The queueSerial line is ANGLE's Vulkan back end ending a render pass early; every version of the game draws it now and then.
const IGNORED = [/GPU stall due to ReadPixels/i, /requestPointerLock/i, /pointer lock/i, /Running out of reserved outsideRenderPass queueSerial/];
const report = { url, scenario: scenario ?? scriptPath, browser: { executablePath: launch.executablePath ?? bundledExecutables(chromium)[headless ? 'headlessShell' : 'chromium'], args: launch.args }, errors: [], shots: [], snapshots: [], segments: [], notes: [] };
page.on('console', (m) => {
  if ((m.type() === 'error' || m.type() === 'warning') && !IGNORED.some((r) => r.test(m.text()))) report.errors.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => report.errors.push(`[pageerror] ${e.message}\n${e.stack ?? ''}`));

/** Helpers handed to scenarios and custom scripts. */
const t = {
  report,
  page,
  out,
  /** Runs fn(g) in the page, where g = window.__gta7; extra args are passed after g. */
  game: (fn, ...args) => page.evaluate(([src, a]) => new Function('g', 'args', `return (${src})(g, ...args)`)(window.__gta7, a), [fn.toString(), args]),
  wait: (ms) => page.waitForTimeout(ms),
  state: () => page.evaluate(() => window.__gta7.state()),
  async shot(name) {
    const path = `${out}/${String(report.shots.length).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path });
    report.shots.push(path);
    return path;
  },
  async snap(label) {
    const s = await t.state();
    report.snapshots.push({ label, ...s });
    return s;
  },
  note: (text) => report.notes.push(text),
  async hold(key, ms) {
    await page.keyboard.down(key);
    await page.waitForTimeout(ms);
    await page.keyboard.up(key);
  },
  press: (key) => page.keyboard.press(key),
  /** Measures fps and frame cost over `ms` of real play. */
  async measure(label, ms = 4000) {
    const before = await page.evaluate(() => ({ f: window.__gta7.state().frames, t: performance.now() }));
    await page.waitForTimeout(ms);
    const after = await page.evaluate(() => {
      const s = window.__gta7.state();
      const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
      return { f: s.frames, t: performance.now(), render: s.render, perf: s.perf, heapMB: mem, vehicles: s.vehicles, characters: s.characters };
    });
    const seg = { label, fps: Math.round(((after.f - before.f) * 1000) / (after.t - before.t)), ...after, rssMB: await t.rss() };
    delete seg.f;
    delete seg.t;
    report.segments.push(seg);
    return seg;
  },
  async boot(params = {}, timeout = 90_000) {
    const address = new URL(url);
    for (const [key, value] of Object.entries(params)) address.searchParams.set(key, value);
    report.url = address.href;
    await page.goto(address.href, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__gta7 && window.__gta7.state().frames > 20 && !window.__gta7.state().render.shadersLeft, null, { timeout });
  },
  async newGame() {
    await page.click('button[data-id="new"]');
    // With a save on the profile the game asks before replacing it (the dialog opens on NO): say YES.
    await page.waitForFunction(() => window.__gta7.state().mode === 'game' || document.querySelector('button[data-id="yes"]') !== null);
    if ((await t.state()).mode !== 'game') await page.click('button[data-id="yes"]');
    await page.waitForFunction(() => window.__gta7.state().mode === 'game');
    // Fail fast on a frame stall (a granted pointer lock in headless Chromium) rather than measure one.
    const f0 = (await t.state()).frames;
    await page.waitForTimeout(2000);
    const f1 = (await t.state()).frames;
    if (f1 - f0 < 10) throw new Error('fps < 5 after New Game (pointer lock stall?)');
  },
  /** Resident memory (MB) of the browser's processes (browser, renderer, GPU, network), or null where unavailable. */
  async rss() {
    try {
      const cdp = await browser.newBrowserCDPSession();
      try {
        const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
        const pids = processInfo.map((p) => p.id).filter((id) => Number.isInteger(id) && id > 0);
        let kb = 0;
        if (process.platform === 'darwin') {
          if (pids.length === 0) return null;
          let out = '';
          try {
            out = execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')], { encoding: 'utf8' });
          } catch (e) {
            // ps exits with 1 when one of the processes just exited, but still prints the others.
            out = e.stdout ?? '';
          }
          for (const line of out.split('\n')) kb += Number(line.trim()) || 0;
        } else {
          for (const id of pids) {
            try {
              const m = /VmRSS:\s+(\d+) kB/.exec(readFileSync(`/proc/${id}/status`, 'utf8'));
              if (m) kb += Number(m[1]);
            } catch {
              // The process just exited.
            }
          }
        }
        return kb > 0 ? Math.round(kb / 1024) : null;
      } finally {
        await cdp.detach();
      }
    } catch {
      // No CDP (another browser) or no /proc or ps: measuring memory is optional.
      return null;
    }
  },
};

const SCENARIOS = {
  /** A fixed photo tour: title, streets, peds, traffic, a car, the beach at sunset, night, map, pause. */
  async tour() {
    await t.boot();
    await t.shot('title');
    await t.newGame();
    await t.game((g) => g.godMode(true));
    await t.shot('start');
    await t.snap('start');
    await t.game((g) => {
      g.setTime(11);
      const n = g.sim.roads.node(4, 4);
      g.teleport(n.x + n.halfX + 2.2, n.z + n.halfZ + 9);
      g.setCamera(0, -0.15);
    });
    await t.wait(3500);
    await t.shot('downtown-noon');
    await t.game((g) => {
      g.setTime(12.5);
      const n = g.sim.roads.node(7, 3);
      g.teleport(n.x + n.halfX + 2.2, n.z + n.halfZ + 14);
      g.setCamera(Math.PI, -0.2);
    });
    await t.wait(4000);
    await t.shot('midtown-sidewalk');
    await t.game((g) => g.setCamera(-Math.PI / 2, -0.12));
    await t.wait(1500);
    await t.shot('midtown-traffic');
    await t.game((g) => {
      g.spawnVehicle('sports', true);
      g.game.renderer.cameraCtl.look(-650, 0);
    });
    await t.wait(1200);
    await t.shot('car-side');
    await t.game((g) => {
      g.setTime(18.6);
      const b = g.sim.world.layout.bounds;
      if (g.sim.player.vehicle) g.sim.playerCtl.ejectPlayer(true);
      g.teleport(b.beachStartX + 12, 20);
      g.setCamera(Math.PI / 2, 0.02);
    });
    await t.wait(2500);
    await t.shot('beach-sunset');
    await t.game((g) => {
      g.setTime(22.5);
      const n = g.sim.roads.node(5, 5);
      g.teleport(n.x + n.halfX + 2.2, n.z + n.halfZ + 9);
      g.setCamera(0.4, -0.1);
    });
    await t.wait(3000);
    await t.shot('downtown-night');
    await t.press('KeyM');
    await t.wait(600);
    await t.shot('map');
    await t.press('KeyM');
    await t.wait(300);
    await t.press('Escape');
    await t.wait(400);
    await t.shot('pause');
    await t.press('Escape');
    await t.snap('end');
  },
  /** Steal a car and drive with real keys, steering through a few turns. */
  async drive() {
    await t.boot();
    await t.newGame();
    await t.game((g) => {
      g.godMode(true);
      g.setTime(10);
      g.spawnVehicle('sedan', true);
    });
    await t.wait(500);
    await t.page.keyboard.down('KeyW');
    for (let i = 0; i < 6; i++) {
      await t.wait(1500);
      await t.shot(`drive-${i}`);
      await t.hold(i % 2 ? 'KeyA' : 'KeyD', 500);
    }
    await t.page.keyboard.up('KeyW');
    await t.measure('drive', 3000);
    await t.snap('end');
  },
  /** Three stars in a fast car: police pursuit, roadblocks and the helicopter. */
  async chase() {
    await t.boot();
    await t.newGame();
    await t.game((g) => {
      g.godMode(true);
      g.setTime(20.3);
      g.spawnVehicle('sports', true);
      g.setWanted(3);
    });
    await t.page.keyboard.down('KeyW');
    for (let i = 0; i < 5; i++) {
      await t.wait(2000);
      await t.shot(`chase-${i}`);
      await t.hold(i % 2 ? 'KeyA' : 'KeyD', 400);
    }
    await t.page.keyboard.up('KeyW');
    await t.measure('chase', 4000);
    await t.snap('end');
  },
  /** Night walk and drive for lighting. */
  async night() {
    await t.boot();
    await t.newGame();
    for (const [i, h] of [21, 23.5, 2, 5.6].entries()) {
      await t.game((g, hours, k) => {
        g.godMode(true);
        g.setTime(hours);
        const n = g.sim.roads.node(2 + k * 2, 3 + k);
        g.teleport(n.x + n.halfX + 2.2, n.z + n.halfZ + 9);
        g.setCamera(k * 1.3, -0.08);
      }, h, i);
      await t.wait(2500);
      await t.shot(`night-${h}`);
    }
    await t.snap('end');
  },
  /**
   * Rain at 23:00 on High through the perf scenario's places: the new-game street, downtown, a four-star pursuit and the
   * beach; each segment records the weather and the hour. Prints a table.
   */
  async rainnight() {
    await t.boot();
    await t.newGame();
    const measure = async (label, ms) => {
      const seg = await t.measure(label, ms);
      const w = await t.game((g) => ({ weather: g.weather(), hours: g.sim.clock.hours }));
      seg.weather = { kind: w.weather.kind, rain: w.weather.rain, wet: w.weather.wet, dim: w.weather.dim };
      seg.hours = w.hours;
      return seg;
    };
    await t.game((g) => {
      g.godMode(true);
      g.game.applySettings({ ...g.game.settings, quality: 'high' }, false);
      g.setClockRate(0);
      g.setTime(23);
      g.setWeather('rain', { instant: true });
    });
    await t.wait(1500);
    await t.shot('rain-night-start');
    await measure('rain-night-start', 4000);
    await t.game((g) => {
      const n = g.sim.roads.node(4, 4);
      g.teleport(n.x + n.halfX + 2.2, n.z + n.halfZ + 9);
      g.setCamera(0, -0.1);
    });
    await t.wait(1500);
    await t.shot('rain-night-downtown');
    await measure('rain-night-downtown', 5000);
    await t.game((g) => {
      g.spawnVehicle('sports', true);
      g.setWanted(4);
    });
    await t.page.keyboard.down('KeyW');
    await t.wait(1500);
    await t.shot('rain-night-pursuit');
    await measure('rain-night-pursuit', 6000);
    await t.page.keyboard.up('KeyW');
    await t.game((g) => {
      g.setWanted(0);
      const b = g.sim.world.layout.bounds;
      if (g.sim.player.vehicle) g.sim.playerCtl.ejectPlayer(true);
      g.teleport(b.beachStartX + 12, 20);
      g.setCamera(Math.PI / 2, -0.05);
    });
    await t.wait(1500);
    await t.shot('rain-night-beach');
    await measure('rain-night-beach', 4000);
    await t.snap('end');
    console.table(
      report.segments.map((s) => ({
        label: s.label,
        fps: s.fps,
        kind: s.weather?.kind,
        rain: s.weather?.rain,
        hours: s.hours,
        rainDrops: s.render?.rainDrops,
        glows: s.render?.glows,
        pools: s.render?.pools,
        streaks: s.render?.streaks,
        calls: s.render?.calls,
      })),
    );
  },
  /**
   * Frame rate in a few demanding places (the start, downtown, a pursuit, the beach, Hillcrest Green's summit, and Les Collines
   * County's ridge, lookout, promenade view, Dry Creek, the valley from the ridge top, Lake Collines, a drive through Coyote
   * Pass and a pursuit); prints a table.
   */
  async perf() {
    await t.boot();
    await t.newGame();
    await t.game((g) => g.godMode(true));
    await t.measure('start', 4000);
    await t.game((g) => {
      const n = g.sim.roads.node(4, 4);
      g.teleport(n.x + n.halfX + 2.2, n.z + n.halfZ + 9);
    });
    await t.wait(1500);
    await t.measure('downtown', 5000);
    await t.game((g) => {
      g.spawnVehicle('sports', true);
      g.setWanted(4);
    });
    await t.page.keyboard.down('KeyW');
    await t.measure('pursuit-4-stars', 6000);
    await t.page.keyboard.up('KeyW');
    await t.game((g) => {
      g.setTime(19);
      const b = g.sim.world.layout.bounds;
      g.teleport(b.beachStartX + 12, 20);
    });
    await t.wait(1500);
    await t.measure('beach-dusk', 4000);
    // Hillcrest Green's summit at 18:30, looking south over the SAINT-AZUR letters to downtown.
    await t.game((g) => {
      g.setTime(18.5);
      const hill = g.sim.world.layout.rises.find((r) => r.name === 'Hillcrest Green');
      g.teleport(hill.cx + 2, hill.cz + 11);
      g.setCamera(0, -0.06);
    });
    await t.wait(1500);
    await t.measure('hill', 4000);
    // Les Collines County: on Coyote Ridge's crest at dusk and at Lookout Point at night, both facing the skyline across the
    // sound, the county from the west promenade at night, and a four-star pursuit north up the Collines Highway's west leg.
    const stand = (x, z, yaw, hours) => t.game((g, x, z, yaw, hours) => {
      if (g.sim.player.vehicle) g.sim.playerCtl.ejectPlayer(true);
      g.setWanted(0);
      g.setTime(hours);
      g.teleport(x, z);
      g.setCamera(yaw, -0.03);
    }, x, z, yaw, hours);
    // Les Collines Valley's scenes too: Dry Creek facing the ridge that hides the valley, the valley from the ridge top above
    // Coyote Pass, Lake Collines from its east shore at dusk, Sunset Vineyard from the loop at dusk, the Lazy Q Ranch from
    // the loop at noon, the south valley from the ridge's crest, Pinewood from the loop and the campground's fire at night.
    for (const [label, x, z, yaw, hours] of [
      ['ridge-dusk', -1468, -300, Math.PI / 2, 18.67],
      ['lookout-night', -1467.5, -100, Math.PI / 2, 23],
      ['promenade-west-night', -505, -240, -Math.PI / 2, 23],
      ['dry-creek-noon', -840, -300, -Math.PI / 2, 12],
      ['valley-from-ridge-noon', -1471.5, 20, -Math.PI / 2, 12],
      ['lake-dusk', -1858, -250, -Math.PI / 2, 18.67],
      ['vineyard-dusk', -1850, 127, -Math.PI / 2, 18.67],
      ['ranch-noon', -1845, 262, Math.PI / 2, 12],
      ['south-valley-ridge-noon', -1471.5, 20, -Math.PI / 4, 12],
      // Pinewood from the loop's east side, and the campground's fire at night.
      ['pinewood-noon', -1830, -330, Math.PI / 2, 12],
      ['campfire-night', -1906, -188, -Math.PI / 2 - 0.12, 23],
    ]) {
      await stand(x, z, yaw, hours);
      await t.wait(1500);
      await t.measure(label, 4000);
    }
    // A sports car through Coyote Pass, from the Coyote T into the valley at noon.
    await t.game((g) => {
      g.setTime(12);
      g.setWanted(0);
      g.spawnVehicle('sports', true);
      const v = g.sim.player.vehicle;
      v.pos.x = -1345;
      v.pos.z = 82;
      v.pos.y = g.sim.world.groundHeight(v.pos.x, v.pos.z);
      v.heading = -Math.PI / 2;
      g.game.renderer.cameraCtl.reset(g.sim);
    });
    await t.page.keyboard.down('KeyW');
    await t.wait(1000);
    await t.measure('valley-pass-drive', 6000);
    await t.page.keyboard.up('KeyW');
    await t.game((g) => {
      g.setTime(16);
      g.spawnVehicle('sports', true);
      const v = g.sim.player.vehicle;
      v.pos.x = -1330;
      v.pos.z = 110;
      v.pos.y = g.sim.world.groundHeight(v.pos.x, v.pos.z);
      v.heading = Math.PI;
      g.game.renderer.cameraCtl.reset(g.sim);
      g.setWanted(4);
    });
    await t.page.keyboard.down('KeyW');
    await t.wait(1500);
    await t.measure('county-pursuit-4-stars', 6000);
    await t.page.keyboard.up('KeyW');
    console.table(report.segments.map((s) => ({ label: s.label, fps: s.fps, calls: s.render?.calls, tris: s.render?.triangles, heapMB: s.heapMB })));
  },
};

let failed = false;
try {
  if (scriptPath) {
    const mod = await import(pathToFileURL(resolve(scriptPath)).href);
    await mod.default(t);
  } else {
    if (!SCENARIOS[scenario]) throw new Error(`unknown scenario "${scenario}" (have: ${Object.keys(SCENARIOS).join(', ')})`);
    await SCENARIOS[scenario]();
  }
} catch (e) {
  failed = true;
  report.errors.push(`[playtest] ${e?.stack ?? e}`);
  try {
    await t.shot('failure');
  } catch {
    // The page may be gone.
  }
}
const video = page.video();
if (video) {
  await page.close();
  report.video = `${out}/video.webm`;
  renameSync(await video.path(), report.video);
}
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
await browser.close();
console.log(`${report.shots.length} screenshots, ${report.errors.length} console errors -> ${out}/report.json`);
if (report.errors.length) console.log(report.errors.slice(0, 20).join('\n'));
process.exit(failed ? 1 : 0);

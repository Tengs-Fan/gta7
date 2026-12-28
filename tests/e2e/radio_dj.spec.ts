import { expect, test, type Page } from '@playwright/test';

import { boot, newGame, type Api } from './helpers';

// The music stations' hits and DJs in the running game: the HUD names the song on air, a cued song changes it, and the
// station's music dips under a DJ's link while it plays; 月光電台's Traditional Chinese is drawn in the HUD's own font.

/** In a fresh sedan with the police and the city's people out of the way. */
async function quietCar(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = (window as Api).__gta7;
    g.godMode(true);
    g.sim.policeEnabled = false;
    g.spawnVehicle('sedan', true);
  });
  await page.waitForFunction(() => (window as Api).__gta7.game.audio.radio.inVehicle, null, { timeout: 5000 });
  await page.evaluate(() => (window as Api).__gta7.game.audio.radio.tune('RADIO OFF'));
  await page.keyboard.press('KeyR');
  await expect(page.locator('.radio')).toHaveText(/^NEON DRIVE 88\.7/);
}

/**
 * An AnalyserNode on the radio's music (the kit, its echo and reverb, before the DJ's voice joins them), as
 * w1_audio.spec.ts taps the buses. `__dj.record(ms)` samples its level (dBFS over the newest 2048 samples) and the music
 * gain every 50 ms, timed from the call.
 */
async function tapMusic(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as Api;
    const audio = w.__gta7.game.audio;
    const ctx = audio.ctx as AudioContext;
    const music = (audio.radio as unknown as { music: GainNode }).music;
    const an = ctx.createAnalyser();
    an.fftSize = 2048;
    an.smoothingTimeConstant = 0;
    music.connect(an);
    const td = new Float32Array(2048);
    w.__dj = {
      async record(ms: number) {
        const out: Array<{ t: number; db: number; gain: number }> = [];
        const t0 = ctx.currentTime;
        while (ctx.currentTime - t0 < ms / 1000) {
          an.getFloatTimeDomainData(td);
          let s = 0;
          for (const v of td) s += v * v;
          out.push({ t: ctx.currentTime - t0, db: 10 * Math.log10(s / td.length + 1e-15), gain: music.gain.value });
          await new Promise((r) => setTimeout(r, 50));
        }
        return out;
      },
    };
  });
}

type Sample = { t: number; db: number; gain: number };
const meanDb = (s: Sample[]) => 10 * Math.log10(s.reduce((p, x) => p + Math.pow(10, x.db / 10), 0) / Math.max(1, s.length) + 1e-15);

/**
 * The hit of `seed` on the tuned station twice, first with nothing over its intro, then with a `link` (the same music
 * both times): the link's clip, the span the music was ducked over (s into the song) and the music's level there against
 * the same span without the link (dB).
 */
async function duck(page: Page, seed: number, link: string): Promise<{ clip: string | null; from: number; to: number; dip: number; plain: Sample[]; linked: Sample[] }> {
  const run = (link: string | null) =>
    page.evaluate(
      async ({ seed, link }) => {
        const w = window as Api;
        const item = await w.__gta7.game.audio.radio.cueSong(seed, link ?? undefined);
        return { clip: (item?.clip ?? null) as string | null, samples: (await w.__dj.record(11000)) as Sample[] };
      },
      { seed, link },
    );
  const plain = await run(null);
  const linked = await run(link);
  expect(plain.clip).toBeNull();
  const ducked = linked.samples.filter((s) => s.gain < 0.5);
  const from = ducked[0]!.t;
  const to = ducked.at(-1)!.t;
  const span = (s: Sample[]) => s.filter((x) => x.t >= from + 0.2 && x.t <= to - 0.2);
  return { clip: linked.clip, from, to, dip: meanDb(span(linked.samples)) - meanDb(span(plain.samples)), plain: plain.samples, linked: linked.samples };
}

test.describe('GTA 7 radio DJs', () => {
  test('after R the HUD names the song on air under the station, and a cued hit changes it', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await quietCar(page);
    await page.keyboard.press('KeyR');
    await expect(page.locator('.radio')).toHaveText(/^VELVET 89\.9/);
    const track = page.locator('.radio small.track');
    await expect(track).toHaveText(/^.+ - .+$/);
    const now = await page.evaluate(() => (window as Api).__gta7.game.audio.radio.nowPlaying);
    await expect(track).toHaveText(`${now.artist} - ${now.title}`);
    // VELVET's first hit, cued by its seed: the line follows the new song.
    await page.evaluate(() => (window as Api).__gta7.game.audio.radio.cueSong(2000));
    await expect(track).toHaveText('The Hold Music Quartet - Your Call Is Important to Us');
    await expect(page.locator('.radio small:not(.track)')).toHaveText('Lounge, music to wait to');
    expect(errors).toEqual([]);
  });

  test("the station's music dips about 7 dB under a DJ's link and comes back after it", async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await quietCar(page);
    await tapMusic(page);
    expect(await page.evaluate(() => (window as Api).__gta7.game.audio.radio.stationName)).toBe('NEON DRIVE 88.7');
    // Lazer Lacey's banter over Midnight Refund's intro.
    const { clip, from, to, dip, plain, linked } = await duck(page, 1000, 'banter');
    expect(clip).toMatch(/^dj-neon-drive-88-7-banter-/);
    console.log(`[dj] ${clip}: ducked ${from.toFixed(2)}-${to.toFixed(2)} s into the song, music ${dip.toFixed(1)} dB against the same song without it`);
    expect(to - from).toBeGreaterThan(2);
    expect(dip).toBeLessThan(-4);
    expect(dip).toBeGreaterThan(-10);
    // Back up after the link, as the A section comes in.
    expect(linked.at(-1)!.gain).toBeGreaterThan(0.95);
    expect(Math.min(...plain.map((s) => s.gain))).toBeGreaterThan(0.95);
    expect(errors).toEqual([]);
  });

  test('月光電台: tuned with R, its name, tag and song are drawn in the HUD\'s Chinese font; a cued hit changes the song, and the music dips under 小月', async ({ page }) => {
    const errors = await boot(page);
    await newGame(page);
    await quietCar(page);
    await tapMusic(page);
    const radio = page.locator('.radio');
    await expect(radio).toHaveText(/^NEON DRIVE 88\.7/);
    for (const station of [/^VELVET 89\.9/, /^DOCKSIDE DUB 92\.3/, /^BREAKWATER 93\.7/, /^月光電台 95\.3/]) {
      await page.keyboard.press('KeyR');
      await expect(radio).toHaveText(station);
    }
    await expect(radio).toHaveAttribute('lang', 'zh-Hant');
    await expect(page.locator('.radio small:not(.track)')).toHaveText('城市流行，陪你到天亮');
    const track = page.locator('.radio small.track');
    await expect(track).toHaveText(/^.+ - .+$/);
    // 高架橋兄弟, cued by its seed: the line follows the new song.
    await page.evaluate(() => (window as Api).__gta7.game.audio.radio.cueSong(10004));
    await expect(track).toHaveText('高架橋兄弟 - 凌晨三點的加油站');
    // Every glyph of the three lines comes from the page's own fonts (Anton, Rajdhani and the Noto Sans TC subset):
    // none from a font of the machine's (this one has Noto Sans CJK), and no box for a missing glyph.
    await page.evaluate(() => document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    for (const sel of ['.radio', '.radio small:not(.track)', '.radio small.track']) {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      console.log(`[dj] ${sel}: ${fonts.map((f) => `${f.familyName}${f.isCustomFont ? '' : ' (system)'} x${f.glyphCount}`).join(', ')}`);
      expect(fonts.filter((f) => !f.isCustomFont), sel).toEqual([]);
      expect(fonts.find((f) => f.familyName === 'Noto Sans CJK TC')?.glyphCount, sel).toBeGreaterThan(3);
    }
    await page.screenshot({ path: test.info().outputPath('hud-moonlight.png') });
    // 小月's banter over 高架橋兄弟's intro.
    const { clip, from, to, dip, linked } = await duck(page, 10004, 'banter');
    expect(clip).toMatch(/^dj-moonlight-95-3-banter-/);
    console.log(`[dj] ${clip}: ducked ${from.toFixed(2)}-${to.toFixed(2)} s into the song, music ${dip.toFixed(1)} dB against the same song without it`);
    expect(to - from).toBeGreaterThan(2);
    expect(dip).toBeLessThan(-4);
    expect(dip).toBeGreaterThan(-10);
    expect(linked.at(-1)!.gain).toBeGreaterThan(0.95);
    expect(errors).toEqual([]);
  });
});

test('the dial previews station details, tunes both new DJs, and lets a driver choose silence', async ({ page }) => {
  const errors = await boot(page);
  await newGame(page);
  await quietCar(page);
  const tuner = page.locator('.tuner');
  const selected = () => page.evaluate(() => (window as Api).__gta7.game.audio.radio.stationName);
  await page.keyboard.press('KeyJ');
  await expect(tuner).toBeVisible();
  await expect(tuner.locator('.tuner-bank button')).toHaveCount(19);
  // Browse immediately. The opening guard only applies to accepting or leaving.
  await page.keyboard.press('ArrowDown');
  await expect(tuner.locator('.tuner-sign')).toHaveText('VELVET');
  expect(await selected()).toBe('NEON DRIVE 88.7');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await expect(tuner).toBeHidden();
  expect(await selected()).toBe('NEON DRIVE 88.7');
  for (const [name, language, seed, title, clip] of [
    ['RIVAGE 98.9', 'fr-CA', 11009, 'La voie de droite', 'dj-rivage-front-0'],
    ['海風電台 100.7', 'yue-Hant', 12009, '搭錯尾班車', 'dj-sea-front-0'],
  ] as const) {
    await page.keyboard.press('KeyJ');
    const station = tuner.locator('[data-station="' + name + '"]');
    await expect(station).toHaveAttribute('lang', language);
    await station.click();
    await expect(tuner).toBeHidden();
    await expect.poll(selected).toBe(name);
    await page.waitForFunction(() => (window as Api).__gta7.game.audio.radio.nowPlaying !== null);
    const item = await page.evaluate(seed => (window as Api).__gta7.game.audio.radio.cueSong(seed, 'front'), seed);
    expect(item.clip).toBe(clip);
    await expect(page.locator('.radio')).toHaveAttribute('lang', language);
    await expect(page.locator('.radio .track')).toContainText(title);
    await page.waitForFunction(() => (window as Api).__gta7.game.audio.radio.ident !== null);
  }
  await page.keyboard.press('Escape');
  await page.locator('[data-id="radio"]').click();
  await tuner.locator('[data-station="RADIO OFF"]').click();
  await expect(tuner).toBeHidden();
  await expect.poll(selected).toBe('RADIO OFF');
  expect(errors).toEqual([]);
});

test('recorded stations stream only while audible and share the music slider and pause menu', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', r => {
    if (r.resourceType() === 'media' && r.url().endsWith('.mp3')) requests.push(r.url());
  });
  const errors = await boot(page);
  await newGame(page);
  expect(requests).toHaveLength(0);
  await quietCar(page);
  await tapMusic(page);
  const setMusic = (level: number) => page.evaluate(n => (window as Api).__gta7.game.audio.setVolumes(0.8, n, 0.85), level);
  const record = (ms: number) => page.evaluate(t => (window as Api).__dj.record(t), ms) as Promise<Sample[]>;
  const tune = (name: string) => page.evaluate(n => (window as Api).__gta7.game.audio.radio.tune(n), name);
  await setMusic(0);
  const pre = requests.length;
  await tune('BREAKWATER 93.7');
  await page.waitForTimeout(950);
  expect(requests).toHaveLength(pre);
  await setMusic(0.6);
  for (const station of ['BREAKWATER 93.7', 'NACRE 101.9']) {
    await tune(station);
    await page.waitForFunction(() => {
      const media = (window as Api).__gta7.game.audio.radio.records?.media;
      return media && media.readyState >= 3 && !media.paused;
    }, null, { timeout: 12_000 });
    await expect(page.locator('.radio')).toContainText(station);
    const { title, src } = await page.evaluate(() => {
      const r = (window as Api).__gta7.game.audio.radio;
      return { title: r.nowPlaying.title, src: r.records.media.currentSrc };
    });
    expect(requests).toContain(src);
    await expect(page.locator('.radio small.track')).toContainText(title);
    await expect.poll(async () => meanDb(await record(700)), { timeout: 9000 }).toBeGreaterThan(-40);
    await page.keyboard.press('KeyJ');
    await expect(page.locator('.tuner')).toBeVisible();
    // The first quarter-second of a menu ignores the key that opened it.
    await page.waitForFunction(() => {
      const game = (window as Api).__gta7.game;
      return game.audio.radio.records.media.paused && game.menus.age >= 0.25;
    }, null, { timeout: 6000 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !(window as Api).__gta7.game.audio.radio.records.media.paused, null, { timeout: 6000 });
  }
  await tune('RADIO OFF');
  expect(await page.evaluate(() => (window as Api).__gta7.game.audio.radio.records.media.hasAttribute('src'))).toBe(false);
  expect(errors).toEqual([]);
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIONS, DEFAULT_BINDINGS, Keymap, parseBindings, rebind } from '../../src/input/bindings';
import { Input } from '../../src/input/input';
import { CameraController } from '../../src/render/camera';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../src/settings';
import { registerActivity, unregisterActivity, type ActivityDef } from '../../src/sim/activities';
import { completionPercent, completionRows, registerCompletion, unregisterCompletion } from '../../src/sim/completion';
import { registerContact, unregisterContact } from '../../src/sim/missions/contacts';
import { registerContactMissions, unregisterContactMissions } from '../../src/sim/missions/index';
import type { MissionDef } from '../../src/sim/missions/runner';
import { PACKAGE_COUNT } from '../../src/sim/pickups';
import { formatKeys } from '../../src/ui/glyphs';
import { blipKind, collectBlips, legendRows, MAP_CATEGORIES, visibleBlips } from '../../src/ui/mapRender';
import { makeSim } from './helpers';

function ev(type: string, props: Record<string, unknown> = {}): Event {
  const e = new Event(type, { cancelable: true });
  for (const [k, v] of Object.entries(props)) Object.defineProperty(e, k, { value: v });
  if (type.startsWith('key') && !('getModifierState' in props)) Object.defineProperty(e, 'getModifierState', { value: () => false });
  return e;
}

/** A page for Input and the settings: window and document as event targets, a localStorage. */
function page() {
  const items = new Map<string, string>();
  const localStorage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) };
  const win = Object.assign(new EventTarget(), { localStorage, innerWidth: 1280, innerHeight: 720 });
  const doc = Object.assign(new EventTarget(), { pointerLockElement: null, exitPointerLock: () => undefined });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { getGamepads: () => [] });
  return { win, items };
}

afterEach(() => vi.unstubAllGlobals());

describe('key bindings', () => {
  it('a stored binding round-trips; unknown codes, reserved keys and duplicates fall back to defaults', () => {
    const b = { ...DEFAULT_BINDINGS, forward: 'KeyI', phone: 'KeyB' };
    expect(parseBindings(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(parseBindings({ ...b, forward: 'NotAKey', jump: 'ArrowUp', bogus: 'KeyZ' })).toEqual({ ...DEFAULT_BINDINGS, phone: 'KeyB' });
    expect(parseBindings({ ...DEFAULT_BINDINGS, map: 'KeyE' })).toEqual(DEFAULT_BINDINGS);
    expect(parseBindings('x')).toEqual(DEFAULT_BINDINGS);
    console.log('round trip ok; NotAKey, ArrowUp (reserved) and a duplicate fall back to defaults');
  });

  it('a file saved before an action existed keeps every stored key, and the new action takes the first free letter if its default is taken', () => {
    const ijkl = { forward: 'KeyI', back: 'KeyK', left: 'KeyJ', right: 'KeyL' };
    // A file from before Headlights and the tuner. The driver already uses L and J.
    const { lights: _, radioDial: _dial, ...older } = { ...DEFAULT_BINDINGS, ...ijkl };
    const parsed = parseBindings(older);
    expect(parsed).toEqual({ ...DEFAULT_BINDINGS, ...ijkl, lights: 'KeyA', radioDial: 'KeyB' });
    expect(new Set(Object.values(parsed)).size).toBe(ACTIONS.length);
    const keys = new Keymap();
    keys.set(parsed);
    expect([keys.virtual('KeyA'), keys.virtual('KeyL')]).toEqual(['KeyL', 'KeyD']);
    // The first letter nothing has: with A taken too, B.
    expect(parseBindings({ ...older, phone: 'KeyA' }).lights).toBe('KeyB');
    // With L free the action keeps its default key, and a file that has the entry is read as written.
    const { lights: __, ...stock } = DEFAULT_BINDINGS;
    expect(parseBindings(stock)).toEqual(DEFAULT_BINDINGS);
    expect(parseBindings({ ...older, lights: 'KeyG' })).toEqual({ ...DEFAULT_BINDINGS, ...ijkl, lights: 'KeyG', radioDial: 'KeyA' });
    // A real duplicate among the stored keys still resets every binding, and a typo is not an absent action.
    expect(parseBindings({ ...older, map: 'KeyI' })).toEqual(DEFAULT_BINDINGS);
    expect(parseBindings({ ...older, lights: 'NotAKey' })).toEqual(DEFAULT_BINDINGS);
  });

  it('a key another action has is refused naming it (the one rule); a reserved key too; reset restores every default', () => {
    const cases = [
      ['job', 'KeyR'],
      ['map', 'KeyE'],
      ['forward', 'Escape'],
      ['jump', 'Digit3'],
      ['phone', 'KeyB'],
    ] as const;
    let b = { ...DEFAULT_BINDINGS };
    const out: string[] = [];
    for (const [a, code] of cases) {
      const r = rebind(b, a, code);
      out.push(`${a} -> ${code}: ${r.ok ? 'bound' : r.taken ? `refused, used by ${r.taken}` : `refused, reserved for ${r.reserved}`}`);
      if (r.ok) b = r.bindings;
    }
    console.log(out.join('\n'));
    expect(out).toEqual([
      'job -> KeyR: refused, used by reload',
      'map -> KeyE: refused, used by interact',
      'forward -> Escape: refused, reserved for pause and back',
      'jump -> Digit3: refused, reserved for weapon slots',
      'phone -> KeyB: bound',
    ]);
    expect(new Set(Object.values(b)).size).toBe(ACTIONS.length);
    const km = new Keymap();
    km.set(b);
    expect(km.isDefault).toBe(false);
    km.set({ ...DEFAULT_BINDINGS });
    expect(km.isDefault).toBe(true);
  });

  describe('in play', () => {
    let inp: Input;
    beforeEach(() => {
      page();
      const canvas = Object.assign(new EventTarget(), { requestPointerLock: () => undefined });
      inp = new Input(canvas as unknown as HTMLCanvasElement);
      inp.attach();
    });
    afterEach(() => inp.detach());
    const press = (code: string, key = code.replace(/^Key/, '').toLowerCase()) => {
      window.dispatchEvent(ev('keydown', { code, key, repeat: false }));
      const fi = inp.poll(1 / 60);
      inp.endFrame();
      window.dispatchEvent(ev('keyup', { code, key }));
      inp.poll(1 / 60);
      inp.endFrame();
      return fi;
    };

    it('the new key does the action and the old one no longer does; labels follow', () => {
      inp.keymap.set({ ...DEFAULT_BINDINGS, forward: 'KeyI', job: 'KeyG', interact: 'KeyC', phone: 'KeyB', sprint: 'ControlLeft' });
      expect(press('KeyI').player.moveZ).toBe(1);
      expect(press('KeyW').player.moveZ).toBe(0);
      expect(press('KeyG').player.job).toBe(true);
      expect(press('KeyT').player.job).toBe(false);
      expect(press('KeyB').ui.phone).toBe(true);
      expect(press('Tab', 'Tab').ui.phone).toBe(false);
      // Menus follow the movement keys too (and the arrows always).
      expect(press('KeyI').ui.up).toBe(true);
      expect(press('ArrowUp', 'ArrowUp').ui.up).toBe(true);
      expect(inp.labels.label('KeyW')).toBe('I');
      expect(inp.labels.label('ShiftLeft')).toBe('Ctrl');
      const ctx = { labels: inp.labels };
      // Without the spans that keep a keycap on a line with its words.
      const keys = (s: string) => formatKeys(s, 'kb', ctx).replace(/<span class="kw">([\s\S]*?)<\/span>/g, '$1');
      const lines = [keys('Press T to start a taxi job'), keys('Press E to shop'), keys('<kbd>Tab</kbd> phone'), keys('<kbd>Shift</kbd> Sprint')];
      console.log(lines.join('\n'));
      expect(lines).toEqual(['Press <kbd>G</kbd> to start a taxi job', 'Press <kbd>C</kbd> to shop', '<kbd>B</kbd> phone', '<kbd>Ctrl</kbd> Sprint']);
      inp.keymap.set(DEFAULT_BINDINGS);
      expect(keys('Press T to start a taxi job')).toBe('Press <kbd>T</kbd> to start a taxi job');
      expect(press('KeyW').player.moveZ).toBe(1);
    });

    it('cheat codes still work when typed, with their letters rebound', () => {
      inp.keymap.set({ ...DEFAULT_BINDINGS, job: 'KeyC', interact: 'KeyL', lights: 'KeyK' });
      for (const ch of 'CHILLOUT') press(`Key${ch}`, ch.toLowerCase());
      expect(inp.takeCheats().map((t) => t.code)).toContain('CHILLOUT');
    });

    it('a pending rebind takes the next key and nothing else sees it', () => {
      const got: string[] = [];
      inp.captureKey((c) => got.push(c));
      const fi = press('KeyT');
      expect(got).toEqual(['KeyT']);
      expect(fi.player.job).toBe(false);
      expect(press('KeyT').player.job).toBe(true);
    });
  });
});

describe('new settings', () => {
  it('an old settings object keeps its values and gets the new ones at their defaults', () => {
    const { items } = page();
    const old = { quality: 'low', master: 0.3, music: 0.2, sfx: 0.4, sensitivity: 2, invertY: true, fov: 80, hints: false, hintsSeen: ['drive'], weather: 'clear', lightningFlashes: false };
    items.set('gta7.settings.v1', JSON.stringify(old));
    const s = loadSettings();
    expect(s).toEqual({ ...old, bindings: DEFAULT_BINDINGS, resolutionScale: 1, fpsCap: 0, frameMonitor: false, subtitleSize: 'normal', cameraShake: true, reducedMotion: false, rumble: true, mapLayers: {} });
  });

  it('each bad new value falls back to its default without touching the others', () => {
    const { items } = page();
    const bad = { ...DEFAULT_SETTINGS, master: 0.3, resolutionScale: 0.1, fpsCap: 45, frameMonitor: 'yes', subtitleSize: 'huge', cameraShake: 'yes', reducedMotion: 3, rumble: 1, bindings: { forward: 'Keyboard' }, mapLayers: { missions: false, 'Bad Key': false, shops: 'no' } };
    items.set('gta7.settings.v1', JSON.stringify(bad));
    const s = loadSettings();
    const out = { master: s.master, resolutionScale: s.resolutionScale, fpsCap: s.fpsCap, frameMonitor: s.frameMonitor, subtitleSize: s.subtitleSize, cameraShake: s.cameraShake, reducedMotion: s.reducedMotion, rumble: s.rumble, bindings: s.bindings === DEFAULT_BINDINGS || JSON.stringify(s.bindings) === JSON.stringify(DEFAULT_BINDINGS), mapLayers: s.mapLayers };
    console.log(JSON.stringify(out));
    expect(out).toEqual({ master: 0.3, resolutionScale: 1, fpsCap: 0, frameMonitor: false, subtitleSize: 'normal', cameraShake: true, reducedMotion: false, rumble: true, bindings: true, mapLayers: { missions: false } });
    // A good set survives a save and a load.
    saveSettings({ ...s, resolutionScale: 0.75, fpsCap: 30, frameMonitor: true, subtitleSize: 'large', cameraShake: false, bindings: { ...DEFAULT_BINDINGS, phone: 'KeyB' } });
    expect(loadSettings()).toMatchObject({ resolutionScale: 0.75, fpsCap: 30, frameMonitor: true, subtitleSize: 'large', cameraShake: false, bindings: { phone: 'KeyB' } });
  });
});

describe('camera shake setting', () => {
  it('off, blasts and crashes add no shake; on, as before', () => {
    const cam = new CameraController(16 / 9);
    cam.addShake(1.2);
    expect(cam.shake).toBeCloseTo(1.2);
    cam.shakeEnabled = false;
    expect(cam.shake).toBe(0);
    cam.addShake(1.2);
    cam.addKick(1, 0, 30);
    expect(cam.shake).toBe(0);
    cam.shakeEnabled = true;
    cam.addShake(0.5);
    expect(cam.shake).toBeCloseTo(0.5);
  });
});

describe('map legend', () => {
  it('lists missions, shops, properties and collectibles; switching one off hides exactly its icons', () => {
    const sim = makeSim({ ambient: false });
    expect(MAP_CATEGORIES.map((c) => c.id)).toEqual(expect.arrayContaining(['missions', 'shops', 'properties', 'collectibles']));
    const all = collectBlips(sim, 0, 0, { map: true });
    const key = (b: { x: number; z: number; label: string; category?: string }) => `${b.category ?? '-'}:${b.label}:${b.x.toFixed(1)},${b.z.toFixed(1)}`;
    const rows: string[] = [];
    for (const c of MAP_CATEGORIES) {
      const shown = visibleBlips(all, { [c.id]: false }).map(key);
      const expected = all.filter((b) => b.category !== c.id).map(key);
      expect(shown).toEqual(expected);
      rows.push(`${c.id} off: ${all.length - shown.length} of ${all.length} icons hidden`);
    }
    console.log(rows.join('\n'));
    expect(all.filter((b) => b.category === 'collectibles').map((b) => b.kind)).toEqual(['rampage', 'rampage', 'rampage']);
    // The radar shows no collectibles.
    expect(collectBlips(sim, 0, 0).some((b) => b.category === 'collectibles')).toBe(false);
  });

  it('tells found collectibles from those still to find', () => {
    const sim = makeSim({ ambient: false });
    sim.progress.packages.push(0);
    sim.progress.rampages.push('rampage:1');
    const c = collectBlips(sim, 0, 0, { map: true }).filter((b) => b.category === 'collectibles');
    expect(c.filter((b) => b.shape === 'ring')).toHaveLength(2);
    expect(c.filter((b) => b.shape !== 'ring').map((b) => b.kind)).toEqual(['rampage', 'rampage']);
  });

  it("files the garage and Pier Arcade under properties and Azur Customs under shops, by the economy's marker kinds", () => {
    const sim = makeSim({ ambient: false });
    const icons = (off: string[]) => visibleBlips(collectBlips(sim, 0, 0, { map: true }), Object.fromEntries(off.map((id) => [id, false]))).map((b) => `${b.category ?? '-'}:${b.kind}`);
    const all = icons([]);
    expect(all).toEqual(expect.arrayContaining(['properties:garage', 'properties:business', 'shops:customs']));
    expect(icons(['properties'])).not.toEqual(expect.arrayContaining(['properties:garage']));
    expect(icons(['shops'])).not.toContain('shops:customs');
    const props = legendRows(collectBlips(sim, 0, 0, { map: true }), []).find((r) => r.category?.id === 'properties')!;
    expect(props.kinds.map((k) => blipKind(k).name)).toEqual(['Safehouse garage (for sale)', 'Pier Arcade (for sale)']);
  });
});

describe('completion checklist', () => {
  const extraContact = { id: 'chk_test', name: 'Check Test', phoneName: 'Check Test (phone)', color: '#123456', cssClass: 'chk_test', poiId: 'lou', mapLabel: 'C' };
  const extraMission: MissionDef = { id: 'chk_m', title: 'Check M', giver: 'chk_test', reward: 1, requires: [], blurb: 'x', *run() {} };
  afterEach(() => {
    unregisterCompletion('test_entry');
    unregisterActivity('chk_activity');
    unregisterContactMissions([extraMission]);
    unregisterContact(extraContact.id);
  });

  const table = (sim: ReturnType<typeof makeSim>) => completionRows(sim, sim.players[0]!).map((r) => `${r.group}/${r.label}: ${r.done}/${r.total}`);

  it('counts story per contact, packages, stunts, rampages, activities and properties by their shares', () => {
    const fresh = makeSim({ ambient: false });
    const played = makeSim({ ambient: false });
    const p = played.progress;
    for (const id of ['wheels', 'delivery', 'repo', 'loose_lips']) p.markDone(id);
    p.packages.push(1, 2, 3);
    p.stunts.push(0, 1);
    p.rampages.push('rampage:0');
    p.stats.taxiFares = 4;
    for (const sim of [fresh, played]) console.log(table(sim).join('\n'), `\n${completionPercent(sim, sim.players[0]!)}%`);
    expect(table(played)).toEqual(expect.arrayContaining(['story/Mama Lou: 3/3', 'story/Dex Moreau: 1/3', 'collectibles/Hidden packages: 3/20', 'collectibles/Rampages: 1/3', 'activities/Taxi fares (to 10): 4/10']));
    const old = (sim: ReturnType<typeof makeSim>) => {
      const q = sim.progress;
      const done = sim.missions.defs.filter((d) => q.hasDone(d.id)).length;
      // The taxi row is a third of the jobs' 5%; nothing else of the activities or properties is done here.
      return Math.round(((done / sim.missions.defs.length) * 0.4 + (q.packages.length / PACKAGE_COUNT) * 0.15 + (q.stunts.length / sim.world.layout.ramps.filter((r) => r.stunt).length) * 0.1 + (q.rampages.length / 3) * 0.1 + (Math.min(1, q.stats.taxiFares / 10) / 3) * 0.05) * 100);
    };
    expect(completionPercent(played, played.players[0]!)).toBe(old(played));
    expect(completionPercent(fresh, fresh.players[0]!)).toBe(0);
  });

  it('a test entry in the contact, activity or completion registry appears without other code changes', () => {
    registerContact(extraContact);
    registerContactMissions(extraContact.id, [extraMission]);
    registerActivity({ kind: 'chk_activity', canStart: () => false, prompt: () => null, start: () => false, update: () => undefined, end: () => undefined, objectives: () => [], status: () => null, completion: () => ({ label: 'Check activity', done: 1, total: 2 }) } as ActivityDef);
    registerCompletion({ id: 'test_entry', group: 'properties', rows: () => [{ id: 'garage_test', group: 'properties', label: 'Test garage', done: 0, total: 1 }] });
    const sim = makeSim({ ambient: false });
    const rows = table(sim);
    console.log(rows.join('\n'));
    expect(rows).toEqual(expect.arrayContaining(['story/Check Test: 0/1', 'activities/Check activity: 1/2', 'properties/Test garage: 0/1']));
  });
});

import { DIAL, STATIONS, RADIO_OFF } from '../../audio/radio';
import { padGlyph } from '../glyphs';
import { h, type Directions, type MenuCtx } from './shared';
import './dial.css';

const GENRE: Record<string, string> = {
  boombap: 'Boom bap', citypop: 'Mandarin city pop', dnb: 'Drum & bass', chiptune: 'Chiptune',
  synthwave: 'Synthwave', dub: 'Dub', country: 'Country', house: 'House', surf: 'Surf rock',
  indie: 'Indie rock', jazz: 'Jazz', lounge: 'Lounge', rivage: 'French electro', cantopop: 'Cantonese pop',
};

/** The needle follows the cursor. Only a confirmation retunes the receiver. */
export function showDial(ctx: MenuCtx, shortcut = false): void {
  const radio = ctx.host.carRadio?.();
  if (!radio) return;
  const receiver = radio.inClub ? 'Club radio' : 'Car radio';
  const quiet = radio.inClub ? 'Silence the speakers' : 'Keep this car quiet';
  const off = STATIONS.length;
  const music = STATIONS.filter(s => !s.talk).length;
  const rows = Math.ceil(music / 2);
  const all = [...STATIONS.map(s => s.name), RADIO_OFF];
  const tuned = all.indexOf(radio.stationName);
  const current = radio.nowPlaying;
  const el = h('div', 'screen dim');
  const panel = h('section', 'tuner');
  panel.setAttribute('aria-label', 'Car radio');
  const header = h('div', 'tuner-screen');
  const band = h('div', 'tuner-band');
  const title = h('div', 'tuner-sign');
  const copy = h('div', 'tuner-copy');
  const freq = h('div', 'tuner-number');
  const scale = h('div', 'tuner-scale');
  const marker = h('span', 'tuner-needle');
  const buttons: HTMLButtonElement[] = [];
  const grid = h('div', 'tuner-grid');
  const headerText = h('div');
  headerText.append(band, title, copy);
  header.append(headerText, freq);
  scale.append(marker);
  const strip = h('div', 'tuner-strip');
  const status = h('div');
  const close = h('button');
  close.type = 'button';
  const exit = () => shortcut ? ctx.host.resume() : ctx.pop();
  close.onclick = () => { ctx.host.click(); exit(); };
  const muted = ctx.host.settings().music === 0 || ctx.host.settings().master === 0;
  let sel = tuned;

  function focus(i: number): void {
    buttons[sel]?.classList.remove('sel');
    sel = i;
    buttons[i]!.classList.add('sel');
    const s = STATIONS[i];
    title.lang = copy.lang = s?.lang ?? 'en';
    const mark = DIAL[i];
    title.textContent = s ? s.name.replace(/ [\d.]+( AM)?$/, '') : RADIO_OFF;
    band.textContent = muted ? 'Music muted in settings' : !s ? receiver : (mark.am ? 'AM' : 'FM') + '   /   ' + (s.talk ? 'Talk' : 'Music');
    const track = i === tuned && current;
    copy.textContent = !s ? quiet : track ? track.artist + '  /  ' + track.title : s.tag;
    freq.textContent = mark ? String(mark.value) : '—';
    if (mark) marker.style.left = mark.fraction * 100 + '%';
    marker.hidden = !s;
  }

  const commit = (i: number) => {
    ctx.host.click();
    radio.tune(all[i]!);
    ctx.host.resume();
  };
  for (const [col, label] of ['MUSIC   /   88–97 FM', 'MUSIC   /   98–103 FM', 'TALK   /   FM + AM'].entries()) {
    const group = h('div', 'tuner-bank');
    group.append(h('div', 'tuner-legend', label));
    for (let i = col * rows; i < Math.min(col === 2 ? off + 1 : (col + 1) * rows, off + 1); i++) {
      const s = STATIONS[i];
      const b = h('button');
      b.type = 'button';
      b.lang = s?.lang ?? 'en';
      b.dataset.station = all[i]!;
      b.setAttribute('aria-pressed', String(i === tuned));
      const main = h('span');
      main.textContent = all[i]!;
      const detail = h('small');
      detail.textContent = s ? GENRE[s.genre] ?? s.tag : 'Switch off';
      b.append(main, detail);
      b.addEventListener('focus', () => focus(i));
      b.addEventListener('mousemove', () => { if (sel !== i) focus(i); });
      b.onclick = () => commit(i);
      group.append(b);
      buttons[i] = b;
    }
    grid.append(group);
  }
  const hints = () => {
    const pad = ctx.device === 'pad';
    close.innerHTML = (pad ? padGlyph('b') : '<kbd>Esc</kbd>') + ' Back';
    status.innerHTML = (pad ? 'Left stick' : 'Arrow keys') + ' to browse　' + (pad ? padGlyph('a') : '<kbd>Enter</kbd>') + ' Tune';
  };
  strip.append(status, close);
  panel.append(header, scale, grid, strip);
  el.append(panel);
  focus(tuned);
  hints();
  const browse = (ui: Directions) => {
    const col = Math.floor(sel / rows), row = sel % rows;
    const count = Math.min(rows, off - col * rows + 1);
    if (ui.left || ui.right) focus(Math.min(off, ((col + (ui.left ? 2 : 1)) % 3) * rows + row));
    else if (ui.up || ui.down) focus(col * rows + (row + (ui.up ? -1 : 1) + count) % count);
  };
  let device = ctx.device;
  ctx.push({
    el,
    browse,
    input(ui) {
      if (device !== ctx.device) { device = ctx.device; hints(); }
      if (ui.back || ui.pause || ui.radioDial) return exit();
      if (ui.confirm) return commit(sel);
      browse(ui);
    },
  });
}

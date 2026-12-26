import type { PhotoSession } from '../../render/photo';
import { POSTCARDS } from '../../render/postcards';
import { padGlyph, type PadButton } from '../glyphs';
import { escapeHtml } from '../hud';
import { album, develop, expose, saveSheet, type Print } from './album';
import { contactSheet, drawCard } from './postcardArt';
import { h, showConfirm, type MenuCtx } from './shared';
import './postcards.css';

/** Open directly on the shot lined up in the viewfinder. Nothing is saved until the player chooses Keep. */
export function showPostcards(ctx: MenuCtx, session: PhotoSession, match: number | null, time: string, first = 0): void {
  const shot = match === null ? null : expose(session.canvas);
  const photos = new Map<number, { image: ImageBitmap; time: string }>();
  const el = h('div', 'screen album-screen');
  const book = h('div', 'album');
  const side = h('div', 'album-index');
  const count = h('strong');
  const title = h('div', 'album-title', 'POSTCARDS');
  title.append(count);
  const page = h('div', 'album-page');
  const note = h('div', 'album-note');
  note.setAttribute('role', 'status');
  const card = h('canvas');
  const actions = h('div', 'album-actions');
  let current = match ?? first;
  let busy = true;
  let preview = true;
  let closed = false;
  let device = ctx.device;
  let message = 'Opening album…';

  function button(text: string, action: () => void): HTMLButtonElement {
    const b = h('button', '', text);
    b.tabIndex = -1;
    b.onpointerdown = e => e.preventDefault();
    b.onclick = () => { ctx.host.click(); action(); };
    return b;
  }
  const rows = POSTCARDS.map(({ name }, i) => {
    const item = button(`<span>0${i + 1}</span>${name}<i></i>`, () => select(i));
    item.ariaLabel = name;
    return item;
  });
  side.append(title, ...rows);
  page.append(card, note, actions);
  book.append(side, page);
  el.append(book);

  function key(code: string, pad: PadButton): string {
    if (device === 'pad') return padGlyph(pad);
    const label = code === 'Escape' ? 'Esc' : code === 'Enter' ? 'Enter' : ctx.keys.label(code);
    return '<kbd>' + escapeHtml(label) + '</kbd>';
  }

  function refresh(): void {
    device = ctx.device;
    const saved = photos.get(current);
    const live = match === current && preview && shot;
    const place = POSTCARDS[current];
    count.textContent = photos.size + ' / ' + POSTCARDS.length;
    rows.forEach((b, i) => {
      b.classList.toggle('selected', current === i);
      b.setAttribute('aria-pressed', String(current === i));
      b.querySelector('i')!.textContent = photos.has(i) ? '✓' : match === i ? '●' : '';
    });
    drawCard(card, current, live || saved?.image, live ? time : saved?.time);
    card.ariaLabel = live || saved ? place.name + ' · ' + place.title : place.hint;
    const open = device === 'pad' ? 'Back' : ctx.keys.label('KeyM');
    note.textContent = message || (live ? 'In frame · ' + place.name + ' · ' + time
      : saved ? 'In this browser · ' + place.name + ' · ' + saved.time
      : 'Frame the subject in Photo Mode, then press ' + open + ' for Postcards.');
    actions.replaceChildren(button(key('Escape', 'b') + 'Camera', ctx.pop));
    if (busy) return;
    if (saved && match === current) {
      actions.append(button(key('Tab', 'x') + (live ? 'Saved shot' : 'New shot'), compare));
    }
    if (live) {
      const keep = button(key('Enter', 'a') + (saved ? 'Replace' : 'Keep shot'), store);
      keep.className = 'album-keep';
      actions.append(keep);
    } else if (saved) {
      actions.append(button(key('KeyV', 'r3') + 'Save PNG', save), button(key('KeyF', 'l3') + 'Remove', remove));
    }
    if (photos.size === POSTCARDS.length) actions.append(button(key('KeyC', 'y') + 'Save set', poster));
  }

  function select(i: number): void {
    current = (i + POSTCARDS.length) % POSTCARDS.length;
    if (!busy) message = '';
    refresh();
  }

  function compare(): void {
    if (busy || match !== current || !photos.has(current)) return;
    preview = !preview;
    select(current);
  }

  async function load(p: Print): Promise<void> {
    const image = await createImageBitmap(p.photo);
    if (closed) return image.close();
    photos.get(p.id)?.image.close();
    photos.set(p.id, { image, time: p.time });
  }

  async function change(id: number, keep: boolean): Promise<void> {
    busy = true;
    message = keep ? 'Printing…' : 'Removing…';
    refresh();
    try {
      const print = keep ? await develop(shot!, id, time) : undefined;
      await album(print ?? id);
      if (print) {
        await load(print);
        preview = false;
        message = photos.size === POSTCARDS.length ? 'All eight collected · Your poster is ready' : 'Kept in this browser · ' + POSTCARDS[id].name;
      } else {
        photos.get(id)?.image.close();
        photos.delete(id);
        if (match === id) preview = true;
        message = 'Removed · ' + POSTCARDS[id].name;
      }
    } catch {
      message = 'Cannot change this album. Check browser storage.';
    }
    busy = false;
    if (!closed) refresh();
  }

  function store(): void {
    if (busy || current !== match || !preview) return;
    const id = current;
    if (!photos.has(id)) void change(id, true);
    else showConfirm(ctx, 'Replace your ' + POSTCARDS[id].name + ' photo in this browser?', () => void change(id, true));
  }
  function remove(): void {
    if (busy || !photos.has(current) || (match === current && preview)) return;
    const id = current;
    showConfirm(ctx, 'Remove the ' + POSTCARDS[id].name + ' photo from this browser?', () => void change(id, false));
  }
  function save(): void {
    if (!busy && photos.has(current) && !(match === current && preview)) saveSheet(card, current);
  }
  function poster(): void {
    if (!busy && photos.size === POSTCARDS.length) saveSheet(contactSheet(photos));
  }

  ctx.push({
    el, refresh,
    tick() { if (ctx.device !== device) refresh(); },
    input(ui) {
      if (ui.back || ui.pause || ui.map) return ctx.pop();
      if (ui.up || ui.left) select(current - 1);
      else if (ui.down || ui.right) select(current + 1);
      else if (ui.digit && ui.digit <= rows.length) select(ui.digit - 1);
      else if (ui.tab || ui.padX) compare();
      else if (ui.confirm) store();
      else if (ui.camera) save();
      else if (ui.mapFocus) remove();
      else if (ui.mapChecklist || ui.padY) poster();
    },
    close() {
      closed = true;
      for (const p of photos.values()) p.image.close();
    },
  });
  refresh();
  album().then(list => Promise.all(list.map(load))).then(() => {
    message = '';
  }, () => {
    message = 'Cannot open this album. Check browser storage.';
  }).finally(() => {
    busy = false;
    if (!closed) refresh();
  });
}

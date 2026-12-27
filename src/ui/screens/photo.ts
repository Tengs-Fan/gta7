// A paused still. Guides, controls and status live in the menu, outside the WebGL canvas.
import type { ViewState } from '../../sim/viewState';
import { POSTCARDS } from '../../render/postcards';
import { CAVERN, cavernCeiling } from '../../world/country/cavern';
import { GROTTO, grottoDepth } from '../../world/country/grotto';
import { TIDEGLASS } from '../../world/country/inlet';
import { mapPlaces } from '../cityMap';
import { padGlyph, type PadButton } from '../glyphs';
import { escapeHtml } from '../hud';
import { h, localPlayer, type MenuCtx } from './shared';
import { showPostcards } from './postcards';
import './photo.css';

/** Credit a nearby named landmark in the viewfinder and filename. The Tideglass
 * label sits well south of the globe on the map, under its much larger footprint. */
function location(sim: ViewState, x: number, y: number, z: number): string {
  if (sim.activities.job?.kind === 'coastalFerry') return sim.activities.job.hop ? 'Kingfisher' : 'MV Kittiwake';
  if (sim.activities.job?.kind === 'skyTram') return 'Kestrel Sky Tram';
  if (sim.world.layout.plan.name === 'lakefront') {
    if (grottoDepth(x, y, z) > 0.86) return GROTTO;
    const ceiling = cavernCeiling(x, z);
    if (Number.isFinite(ceiling) && y < ceiling) return CAVERN;
  }
  if (sim.world.layout.plan.name === 'lakefront' && Math.hypot(x - TIDEGLASS.x, z - TIDEGLASS.z) < 85) return 'Tideglass';
  let name = sim.world.zoneName(x, z);
  let nearest = 55;
  for (const place of mapPlaces(sim.world)) {
    if (place.kind !== 'place') continue;
    const distance = Math.hypot(x - place.x, z - place.z);
    if (distance < nearest) {
      name = place.text;
      nearest = distance;
    }
  }
  return name;
}

export function showPhoto(ctx: MenuCtx, postcard?: number): void {
  const sim = ctx.host.sim();
  const here = localPlayer(ctx.host)?.pos();
  if (!sim || !here || !ctx.host.photo) return;
  const session = ctx.host.photo();
  const { lens, canvas } = session;
  const place = location(sim, here.x, here.y, here.z);
  const viewName = sim.interactions.lookout ? 'Telescope' : sim.activities.job?.kind === 'coastalFerry' ? 'Ferry view' : sim.activities.job?.kind === 'westwind' ? 'Flight view' : sim.activities.job?.kind === 'skyTram' ? 'Tram view' : lens.driver ? 'Driver’s seat' : 'Forward view';
  const time = sim.clock.label();
  const el = h('div', 'screen photo-screen');
  const info = h('div', 'photo-info', `
    <svg viewBox="0 0 32 26" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M2 5h7l3-4h8l3 4h7v19H2z"/><circle cx="16" cy="14" r="6"/><path d="M24 9h3"/>
    </svg>
    <div><b>PHOTO MODE</b><div>${escapeHtml(place)} · ${time}</div></div>`);
  const optics = h('div', 'photo-optics');
  const display = h('div', 'photo-display');
  const dock = h('div', 'photo-dock');
  const tip = h('div', 'photo-tip');
  const tools = h('div', 'photo-tools');
  const status = h('div', 'photo-status');
  status.setAttribute('role', 'status');
  dock.append(tip, tools);
  el.append(h('div', 'photo-grid'), info, optics, dock, status);

  let shift = false;
  let saving = false;
  let statusTime = 0;
  let device = ctx.device;
  function key(code: string, pad: PadButton): string {
    return device === 'pad' ? padGlyph(pad) : `<kbd>${escapeHtml(ctx.keys.label(code))}</kbd>`;
  }
  function button(label: string, glyph: string, action: () => void): HTMLButtonElement {
    const b = h('button', '', glyph + label);
    b.ariaLabel = label;
    b.tabIndex = -1;
    b.onpointerdown = (e) => e.preventDefault();
    b.onclick = () => {
      ctx.host.click();
      action();
    };
    return b;
  }

  function album(first?: number): void {
    if (!session.framedPostcard) return;
    drag = null;
    session.draw();
    showPostcards(ctx, session, session.framedPostcard(), time, first);
  }
  const book = button('', '', album);
  book.ariaLabel = 'Postcards';
  book.className = 'photo-book';
  if (session.framedPostcard) el.appendChild(book);
  let lastCard: number | null | undefined;
  function subject(): void {
    if (!session.framedPostcard) return;
    const id = session.framedPostcard();
    if (lastCard === id) return;
    lastCard = id;
    book.classList.toggle('in-frame', id !== null);
    book.innerHTML = key('KeyM', 'back') + (id === null ? 'Postcards' : 'Postcard · ' + POSTCARDS[id].name);
  }

  function refresh(): void {
    device = ctx.device;
    const pad = device === 'pad';
    lastCard = undefined;
    subject();
    const verb = shift ? 'shift the frame' : lens.forward ? 'look around' : 'orbit';
    tip.textContent = pad ? `Left stick to ${verb}` : `Drag or use arrow keys to ${verb} · Scroll to zoom`;
    tools.replaceChildren(
      button('Back', pad ? padGlyph('b') : '<kbd>Esc</kbd>', ctx.pop),
      button(lens.forward ? 'Orbit view' : viewName, key('KeyV', 'r3'), toggleView),
      button(shift ? 'Rotate' : 'Shift frame', key('KeyC', 'y'), toggleShift),
      button('Reset', key('KeyF', 'l3'), reset),
      button('Hide UI', key('Tab', 'x'), hide),
      button('Save PNG', pad ? padGlyph('a') : '<kbd>Enter</kbd>', save),
    );
    const zoomButton = (step: number, padKey: PadButton) => {
      const b = button('', pad ? padGlyph(padKey) : step > 0 ? '+' : '−', () => lens.magnify(step));
      b.ariaLabel = step > 0 ? 'Zoom in' : 'Zoom out';
      return b;
    };
    optics.replaceChildren(zoomButton(-1, 'lb'), display, zoomButton(1, 'rb'));
  }

  function reset(): void {
    lens.reset();
    shift = false;
    refresh();
  }
  function toggleView(): void {
    lens.toggleView();
    refresh();
  }
  function toggleShift(): void {
    shift = !shift;
    refresh();
  }
  function hide(): void {
    el.classList.toggle('photo-clean');
  }
  function message(text: string): void {
    status.textContent = text;
    statusTime = 2;
  }
  function save(): void {
    if (saving) return;
    saving = true;
    message('Saving…');
    // The WebGL drawing buffer is discarded after presentation. Draw and read
    // in one turn so regular play never needs a preserved buffer or a copy.
    session.draw();
    canvas.toBlob((blob) => {
      saving = false;
      if (!blob) return message('Could not save this photo');
      const url = URL.createObjectURL(blob);
      const link = h('a');
      link.href = url;
      link.download = `Saint-Azur - ${place} - ${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      message('PNG ready');
    }, 'image/png');
  }

  let drag: { x: number; y: number; moved: boolean } | null = null;
  el.onpointerdown = (e) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    el.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, moved: false };
  };
  el.onpointermove = (e) => {
    if (!drag || !el.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!dx && !dy) return;
    lens.move(dx / el.clientWidth, dy / el.clientHeight, shift);
    drag = { x: e.clientX, y: e.clientY, moved: true };
  };
  el.onpointerup = () => {
    if (drag && !drag.moved) el.classList.remove('photo-clean');
    drag = null;
  };
  el.onpointercancel = () => { drag = null; };
  el.onwheel = (e) => {
    e.preventDefault();
    const scale = e.deltaMode === 0 ? 100 : 3;
    lens.magnify(Math.max(-2, Math.min(2, -e.deltaY / scale)));
  };

  refresh();
  ctx.push({
    el, pans: true,
    tick(dt) {
      if (device !== ctx.device) refresh();
      subject();
      const readings = `${lens.zoom.toFixed(2)}× · ${canvas.width} × ${canvas.height}`;
      if (display.textContent !== readings) display.textContent = readings;
      if (statusTime > 0 && (statusTime -= dt) <= 0) status.textContent = '';
    },
    input(ui, dt) {
      if (ui.back || ui.pause) return ctx.pop();
      if (ui.map) return album();
      if (ui.camera) toggleView();
      if (ui.padY || ui.mapChecklist) toggleShift();
      if (ui.mapFocus) reset();
      if (ui.padX || ui.tab) hide();
      if (ui.zoomIn) lens.magnify(1);
      if (ui.zoomOut) lens.magnify(-1);
      const rate = Math.min(dt, 0.07) * (shift ? 0.42 : 0.65);
      lens.move((ui.panX ?? 0) * rate, (ui.panY ?? 0) * rate, shift);
      if (ui.confirm) save();
    },
    close: session.close,
  });
  if (postcard !== undefined) album(postcard);
}

// Full-screen map.

import { COASTAL_LEGS, crossingAt } from '../../world/coastalFerry';
import { HOP_LEGS, HOP_STOPS, hopCrossing } from '../../world/harbourHop';
import { MAIL_COLOR, mailRoute } from '../../sim/letters/trail';
import { pocketClues } from '../../sim/bookClues';
import { CROWN } from '../../world/country/crown';
import { PILOT_BOX, PILOT_ROCK } from '../../world/country/pilotRock';
import { BRIDGE_BOX, KESTREL, KESTREL_BOX, KESTREL_BRIDGE } from '../../world/country/kestrel';
import { INLET_BOX } from '../../world/country/inlet';
import { RIVET_Z, SOUTHBANK, WEST_BOX } from '../../world/country/westCity';
import { RAVEN_BOX } from '../../world/country/raven';
import { HARBOUR_FRONT } from '../../world/country/downtown';
import { QUAY } from '../../world/country/harbour';
import { clamp } from '../../core/math';
import { WHEEL_GESTURE_GAP, WHEEL_STEP } from '../../input/input';
import { padGlyph, type InputDevice } from '../glyphs';
import { exploration, paintMist, paperMist } from '../exploration';
import { escapeHtml, routeMetres } from '../hud';
import { COMPLETION_GROUP_NAMES, COMPLETION_GROUPS, completionPercent, completionRows } from '../../sim/completion';
import {
  blipKind,
  blipOf,
  blipReach,
  collectBlips,
  drawBlip,
  drawLegendIcon,
  drawPoliceOverlay,
  drawRegattaCourse,
  gpsRoute,
  legendRows,
  MAP_BLIP,
  MAP_CATEGORIES,
  MAP_SCALE,
  packageClues,
  searchArea,
  visibleBlips,
  waypointLevel,
  type Blip,
  type MapCategory,
} from '../mapRender';
import { mapPlaces, paintMap, paintNames, paintTurf, streetRuns, turfNames } from '../cityMap';
import { h, localPlayer, type MenuCtx } from './shared';

/** The map zooms out to this many 1.5x steps (negative) from fitting the city, to show the county and the valley beyond it whole. */
const MIN_ZOOM = -2;
const STREET_ZOOM = 4;
// Leave three half-steps above Find Me for alleys, docks and individual doors.
const MAX_ZOOM = STREET_ZOOM + 1.5;
/** How much more of the map than the screen shows is painted on each side of it (a share of the screen), for a pan to slide over. */
const SHEET_SPARE = 0.25;

// Follow the hull around the points and through the Narrows. A thin
// two-colour dash distinguishes a sailing from a drivable GPS route.
function sailing(ctx: CanvasRenderingContext2D, k: number, leg: number, local: boolean) {
  const legs = local ? HOP_LEGS : COASTAL_LEGS;
  const crossing = local ? hopCrossing : crossingAt;
  ctx.save();
  ctx.beginPath();
  ctx.lineCap = 'round';
  for (const i of local ? [0, 1, 2] : [0, 1]) {
    if (leg >= 0 && leg !== i) continue;
    const start = crossing(i, 0);
    ctx.moveTo(start.x, start.z);
    for (let t = 1; t <= legs[i]!.duration; t++) {
      const { x, z } = crossing(i, t);
      ctx.lineTo(x, z);
    }
  }
  ctx.lineWidth = 3.3 / k;
  ctx.strokeStyle = local ? '#83452d' : '#15526a';
  ctx.stroke();
  ctx.lineWidth = 1.8 / k;
  ctx.setLineDash([4 / k, 5 / k]);
  ctx.strokeStyle = local ? '#ffe9bb' : '#c1fff8';
  ctx.stroke();
  ctx.restore();
}

/** Full-screen map; `onClose` runs when it closes (opened from gameplay: resume the game). */
export function showMap(menus: MenuCtx, onClose?: () => void): void {
  const sim = menus.host.sim();
  const me = localPlayer(menus.host);
  if (!sim || !me) return;
  const localId = me.id;
  const chart = exploration(sim, me);
  const start = { ...me.pos() };
  chart.visit(start);
  const b = sim.world.layout.bounds;
  const west = sim.world.layout.plan.name === 'lakefront';
  const inland = west && start.x < b.landMinX;
  const district = inland ? sim.world.zoneName(start.x, start.z) : 'Saint-Azur';
  const title = district.toUpperCase();
  const el = h('div', 'map-screen');
  const canvas = h('canvas');
  el.appendChild(canvas);
  // The cross in the middle, where the keyboard and a pad set the waypoint: the view centre (cx, cz) is
  // drawn at the middle of the canvas, which fills the screen, so CSS puts it there at any pixel ratio.
  el.appendChild(h('div', 'map-cross'));
  const mapTitle = el.appendChild(h('div', 'map-title', escapeHtml(title)));
  const button = (parent: HTMLElement, cls: string, action: () => void) => {
    const btn = parent.appendChild(h('button', cls));
    // Keep keyboard focus in the game. Enter always drops a pin, even after clicking a control.
    btn.tabIndex = -1;
    btn.addEventListener('pointerdown', (e) => e.preventDefault());
    btn.addEventListener('click', action);
    return btn;
  };
  // The legend: under a header per category the player can switch off (number keys, a pad's Y to pick and X to switch,
  // a click), a row for each kind of icon on the map now, drawn as the map draws it; then the live markers. Hovering a
  // row, or picking it with Tab (a pad's Y picks the headers), lights its icons up on the map. Off states are kept in
  // the settings (mapLayers).
  const legend = h('div', 'map-legend folded');
  const header = legend.appendChild(h('div', 'legend-head'));
  const legendToggle = button(header, 'map-legend-toggle', () => expandLegend(!legendOpen));
  const mist = button(header, 'map-mist', () => toggleMist());
  mist.title = 'Hide unexplored areas until you visit them';
  const legendBody = legend.appendChild(h('div', 'legend-body'));
  let legendOpen = false;
  let checklistOpen = false;
  const legendCue = legend.appendChild(h('div', 'scroll-cue hidden'));
  const layerOn = (id: string) => menus.host.settings().mapLayers[id] !== false;
  /** The legend's rows top to bottom, headers ('#' and the category) and icons (their kind), and the kinds each lights up. */
  let rows: Array<{ id: string; el: HTMLElement; category: MapCategory | null; kinds: string[]; state?: HTMLElement }> = [];
  let pick = -1;
  let hover: (typeof rows)[number] | null = null;
  let legendKey = '';
  // A row rebuilt under a resting pointer may never hear it leave, so leaving the legend itself lets go too.
  legend.addEventListener('pointerleave', () => (hover = null));
  const drawMist = () => {
    const key = menus.device === 'pad' ? padGlyph('r3') : `<kbd>${escapeHtml(menus.keys.label('KeyV'))}</kbd>`;
    mist.innerHTML = `${key} MIST · ${layerOn('mist') ? 'ON' : 'OFF'}`;
    mist.ariaPressed = String(layerOn('mist'));
  };
  const drawLegend = () => {
    rows.forEach((r, i) => {
      const on = !r.category || layerOn(r.category.id);
      r.el.classList.toggle('off', !on);
      r.el.classList.toggle('sel', i === pick);
      if (r.state) r.state.textContent = on ? 'ON' : 'OFF';
    });
  };
  const toggleLayer = (c: MapCategory | null | undefined) => {
    if (!c) return;
    const s = menus.host.settings();
    menus.host.applySettings({ ...s, mapLayers: { ...s.mapLayers, [c.id]: !layerOn(c.id) } });
    menus.host.click();
    drawLegend();
    drawMist();
  };
  const toggleMist = () => {
    toggleLayer({ id: 'mist', label: 'Mist' });
    if (west && !navigated) initialView();
  };
  /** Rebuilds the rows when the kinds of icon on the map change (a mission marker, the police, a property bought). */
  const buildLegend = (blips: readonly Blip[]) => {
    const groups = legendRows(blips, ['you', 'waypoint', ...(searchArea(sim, localId) ? ['searchArea'] : [])]);
    const key = groups.map((g) => g.kinds.join(',')).join('|');
    if (key === legendKey) return;
    legendKey = key;
    // The rows picked and under the pointer stay so by id (the game runs on under the map in multiplayer).
    const picked = rows[pick]?.id;
    const hovered = hover?.id;
    const dpr = Math.min(2, window.devicePixelRatio > 0 ? window.devicePixelRatio : 1);
    legendBody.innerHTML = '';
    rows = [];
    const add = (r: (typeof rows)[number]) => {
      r.el.addEventListener('pointerenter', () => (hover = r));
      r.el.addEventListener('pointerleave', () => {
        if (hover === r) hover = null;
      });
      legendBody.appendChild(r.el);
      rows.push(r);
    };
    groups.forEach((g, i) => {
      const c = g.category;
      const head = h('div', c ? 'legend-cat' : 'legend-cat fixed', `<span class="legend-key">${c && i < 9 ? i + 1 : ''}</span><span class="legend-name">${escapeHtml(c?.label ?? 'Live markers')}</span>`);
      const state = c ? head.appendChild(h('span', 'legend-state')) : undefined;
      if (c) head.addEventListener('click', () => toggleLayer(c));
      add({ id: `#${c?.id ?? 'live'}`, el: head, category: c, kinds: g.kinds, state });
      for (const id of g.kinds) {
        const row = h('div', 'legend-row');
        row.dataset.kind = id;
        drawLegendIcon(row.appendChild(h('canvas')), id, dpr);
        row.appendChild(h('span', 'legend-name', escapeHtml(blipKind(id).name)));
        add({ id, el: row, category: c, kinds: [id] });
      }
    });
    pick = rows.findIndex((r) => r.id === picked);
    hover = rows.find((r) => r.id === hovered) ?? null;
    drawLegend();
  };
  /** Picks row `i` (-1: none) and scrolls it into view. */
  const select = (i: number) => {
    pick = i;
    drawLegend();
    rows[pick]?.el.scrollIntoView?.({ block: 'nearest' });
  };
  const expandLegend = (open: boolean) => {
    legendOpen = open;
    legend.classList.toggle('folded', !open);
    legendToggle.ariaExpanded = String(open);
    legend.scrollTop = 0;
    if (!open) {
      hover = null;
      select(-1);
    }
    showHint();
  };
  /** Tab (1) and Shift+Tab (-1): the next or the previous row, with none after the last and before the first. */
  const stepPick = (dir: number) => select(((pick + 1 + dir + rows.length + 1) % (rows.length + 1)) - 1);
  /** A pad's Y: the next category's header, and after the last none (the pad names the icons at the cross instead). */
  const stepCategory = () => select(rows.findIndex((r, i) => i > pick && r.id === `#${r.category?.id}`));
  el.appendChild(legend);
  // The completion checklist: the same rows as STATS (the completion registry).
  const panel = el.appendChild(h('div', 'map-checklist folded'));
  const checklistToggle = button(panel, 'map-checklist-toggle', () => expandChecklist(!checklistOpen));
  // Single-player pauses under the map. Only notes the player read and hasn't solved go into the pocket.
  const notes = pocketClues(me.progress);
  let page = 0;
  const slip = h('div', 'map-book-note');
  const noteText = h('p');
  noteText.ariaLive = 'polite';
  const count = h('b');
  const turn = (dir: number) => {
    page = (page + dir + notes.length) % notes.length;
    noteText.textContent = notes[page]!;
    count.textContent = `${page + 1} / ${notes.length}`;
    if (dir) {
      panel.scrollTop = 0;
      menus.host.click();
    }
  };
  const keys = h('div', 'map-book-keys');
  const prev = button(keys, '', () => turn(-1));
  const next = button(keys, '', () => turn(1));
  prev.ariaLabel = 'Previous clue';
  next.ariaLabel = 'Next clue';
  if (notes.length) {
    const store = h('div', 'map-book-head', '7th Hand Books');
    store.append(count);
    slip.append(store, noteText);
    if (notes.length > 1) slip.append(keys);
    panel.append(slip);
    turn(0);
  }
  const list = panel.appendChild(h('div', 'check-body'));
  const expandChecklist = (open: boolean) => {
    checklistOpen = open;
    panel.classList.toggle('folded', !open && clueCount < 0);
    checklistToggle.ariaExpanded = String(open);
  };
  const drawChecklist = () => {
    const rows = completionRows(sim, me);
    const groups = [...new Set([...COMPLETION_GROUPS, ...rows.map((r) => r.group)])];
    list.innerHTML = groups
      .map((g) => {
        const rs = rows.filter((r) => r.group === g);
        const body = rs.length
          ? rs.map((r) => `<div class="check-row${r.done >= r.total && r.total > 0 ? ' done' : ''}"><span>${escapeHtml(r.label)}</span><b>${r.done} / ${r.total}</b></div>`).join('')
          : '<div class="check-row none"><span>None yet</span><b>—</b></div>';
        return `<div class="check-group">${escapeHtml(COMPLETION_GROUP_NAMES[g] ?? g)}</div>${body}`;
      })
      .join('');
  };
  // Use the checklist's space for neighbourhood totals when the legend points to the package hunt.
  // A pad can only pick a header, so the Collectibles header opens the clues too.
  let clueCount = -1;
  let nearby = '';
  const online = me.slot !== undefined;
  const showClues = (active: boolean) => {
    const count = active ? me.progress.packages.length : -1;
    if (count === clueCount && !(active && online)) return;
    // Another player can take a package, or the character can move, with this map open.
    const areas = active ? [...packageClues(sim, localId)].sort(([a], [b]) => a.localeCompare(b)) : [];
    const stream = online ? JSON.stringify(areas) : '';
    if (count === clueCount && stream === nearby) return;
    nearby = stream;
    clueCount = count;
    panel.classList.toggle('clues', active);
    panel.classList.toggle('folded', !active && !checklistOpen);
    list.scrollTop = 0;
    if (!active) return drawChecklist();
    const title = online ? 'NEARBY PACKAGES' : `PACKAGES · ${count} FOUND`;
    const empty = online ? 'No unclaimed packages nearby' : 'All packages found';
    list.innerHTML = `<div class="legend-head">${title}</div>` +
      `<div class="check-group">${areas.length ? 'Left to find by area' : empty}</div>` +
      areas.map(([area, left]) => `<div class="check-row"><span>${escapeHtml(area)}</span><b>${left}</b></div>`).join('') +
      `<div class="check-row none">Gold rings mark ${online ? 'nearby finds in this room' : 'past finds'}.</div>`;
  };
  drawChecklist();
  const focus = button(el, 'map-focus', () => toggleFocus());
  const ruler = el.appendChild(h('div', 'map-ruler'));
  const routeInfo = button(el, 'map-route hidden', () => {
    menus.host.setWaypoint(null);
    menus.host.click();
  });
  routeInfo.title = 'Clear waypoint';
  // What to press, for the device in use: the keyboard and a pad set the waypoint at the cross in the middle.
  const hint = h('div', 'map-hint');
  el.appendChild(hint);
  let hintDevice: InputDevice | null = null;
  const showHint = () => {
    hintDevice = menus.device;
    drawMist();
    const pad = menus.device === 'pad';
    const key = (code: string) => `<kbd>${escapeHtml(menus.keys.label(code))}</kbd>`;
    const tab = key('Tab');
    legendToggle.innerHTML = `${pad ? padGlyph('y') : tab} LEGEND`;
    legendToggle.ariaExpanded = String(legendOpen);
    checklistToggle.innerHTML = `${pad ? padGlyph('x') : key('KeyC')} CHECKLIST · ${completionPercent(sim, me)}%`;
    if (notes.length) {
      checklistToggle.innerHTML += ` <span class="map-book-count">${notes.length} ${notes.length === 1 ? 'CLUE' : 'CLUES'}</span>`;
      prev.innerHTML = (pad ? padGlyph('lt') : key('KeyQ')) + ' Prev';
      next.innerHTML = 'Next ' + (pad ? padGlyph('rt') : key('KeyE'));
    }
    checklistToggle.ariaExpanded = String(checklistOpen);
    focus.innerHTML = `${pad ? padGlyph('l3') : key('KeyF')} ${focused ? 'REGION' : 'FIND ME'}`;
    const layers = !legendOpen ? '' : pad ? `${padGlyph('y')} category · ${padGlyph('x')} switch layer · ` :
      `<kbd>1</kbd>–<kbd>${MAP_CATEGORIES.length}</kbd> layers · <kbd>Shift</kbd>+${tab} previous · `;
    hint.innerHTML = pad
      ? `${padGlyph('a')} waypoint · Left stick to pan · ${padGlyph('lb')} ${padGlyph('rb')} to zoom · ${layers}${padGlyph('b')} to close`
      : `Click or <kbd>Enter</kbd> at the cross to pin · Arrows to pan · <kbd>+</kbd> <kbd>-</kbd> to zoom · ${layers}${key('KeyM')}/<kbd>Esc</kbd> to close`;
  };
  const ctx = canvas.getContext('2d')!;
  // The printed map under the icons, and what is lettered on it.
  const sheet = document.createElement('canvas');
  let sheetView = '';
  let sheetX = 0;
  let sheetZ = 0;
  const places = mapPlaces(sim.world);
  const runs = streetRuns(sim.world);
  const gangs = turfNames(sim.world.layout);
  // Start close to the explored streets. With mist off, fit the city or the player's western district.
  const cx0 = (b.landMinX + b.beachEndX) / 2;
  const cz0 = (b.landMinZ + b.landMaxZ) / 2;
  const atHarbour = west && district !== CROWN && (start.x <= INLET_BOX.maxX || district === SOUTHBANK);
  const atSouthbank = district === SOUTHBANK;
  const atPilot = district === PILOT_ROCK;
  const aboard = sim.activities.job?.kind === 'coastalFerry' && sim.activities.job.hop;
  const atPier = atHarbour && !atPilot && !atSouthbank && start.x < HARBOUR_FRONT && start.z >= 0 && start.z <= QUAY.maxZ;
  // The northern edge of Raven Head lies at the same latitude as the bridge landing.
  const atKestrel = district === KESTREL || district === KESTREL_BRIDGE;
  // Show the whole climb and bridge with room below the approach for the controls.
  const homeX = aboard || atPier ? (PILOT_BOX.minX + QUAY.maxX) / 2 : atPilot ? (PILOT_BOX.minX + PILOT_BOX.maxX) / 2 : atKestrel ? (KESTREL_BOX.minX + KESTREL_BOX.maxX) / 2
    : atSouthbank ? (WEST_BOX.minX + WEST_BOX.maxX) / 2
    : atHarbour ? (HARBOUR_FRONT + QUAY.maxX) / 2 : inland ? start.x : cx0;
  const homeZ = aboard ? (HOP_STOPS[2].z + HOP_STOPS[0].z) / 2 : atPier ? 212 : atPilot ? (PILOT_BOX.minZ + PILOT_BOX.maxZ) / 2 : atKestrel ? (KESTREL_BOX.minZ + BRIDGE_BOX.maxZ + 70) / 2
    : atSouthbank ? (WEST_BOX.minZ + WEST_BOX.maxZ + 70) / 2
    : atHarbour ? (RAVEN_BOX.minZ + RIVET_Z + 70) / 2 : inland ? start.z : cz0;
  const fitW = 2 * (b.worldMaxX - cx0);
  const fitH = 2 * (b.worldMaxZ - cz0);
  const county = sim.world.layout.country.bounds;
  const regionX = west ? (PILOT_BOX.minX + b.beachEndX) / 2 : (county.minX + county.maxX) / 2;
  const regionZ = (county.minZ + county.maxZ) / 2;
  const regionZoom = () => {
    const base = Math.min(vw / fitW, vh / fitH);
    // Leave room either side for the western pier and eastern islets, even on squarer displays.
    const fit = (vw - 80) / (b.beachEndX - PILOT_BOX.minX + 360);
    return clamp(Math.log(fit / base) / Math.log(1.5), MIN_ZOOM, -0.5);
  };
  let cx = homeX;
  let cz = homeZ;
  let zoom = 0;
  let focused = false;
  let navigated = false;
  const initialView = () => {
    focused = west && layerOn('mist');
    zoom = focused ? STREET_ZOOM : aboard ? 1.58 : atPilot ? 3.3 : atKestrel ? 2.55 : atSouthbank ? 2.4 : atHarbour ? 1.58 : inland ? 1 : 0;
    cx = focused ? start.x : homeX;
    cz = focused ? start.z : homeZ;
    showHint();
  };
  initialView();
  const manual = () => {
    navigated = true;
    if (focused) {
      focused = false;
      showHint();
    }
  };
  const toggleFocus = () => {
    navigated = true;
    focused = !focused;
    const pos = me.pos();
    cx = focused ? pos.x : regionX;
    cz = focused ? pos.z : regionZ;
    zoom = focused ? STREET_ZOOM : west ? regionZoom() : MIN_ZOOM;
    menus.host.click();
    showHint();
  };
  const setZoom = (next: number) => {
    const to = clamp(next, MIN_ZOOM, MAX_ZOOM);
    if (to === zoom) return;
    // A closer view still has the player under the cross. Keep their exact pin and Region shortcut.
    if (focused && to >= STREET_ZOOM) navigated = true;
    else manual();
    const out = (z: number) => clamp(west ? z / regionZoom() : -z, 0, 1);
    cx += (regionX - homeX) * (out(to) - out(zoom));
    cz += (regionZ - homeZ) * (out(to) - out(zoom));
    zoom = to;
  };
  let dragging = false;
  let moved = 0;
  let lx = 0;
  let ly = 0;
  // A direction held since before the map opened (W while driving, the left stick while steering) must not pan it by
  // itself: each axis pans only once it has been seen at rest since the map opened. tick() watches from the first
  // frame on, the input guard included, so a key pressed right after the map opened still pans. Presses still step.
  let freeX = false;
  let freeY = false;
  // The map's size on the page (CSS px), measured at each draw: the view, clicks, the waypoint's 16 px and the pan
  // speed are all in it, whatever the canvas's backing store (see draw).
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  const scale = () => {
    const base = Math.min(vw / fitW, vh / fitH);
    return base * Math.pow(1.5, zoom);
  };
  const toWorld = (sx: number, sy: number) => {
    const k = scale();
    return { x: cx + (sx - vw / 2) / k, z: cz + (sy - vh / 2) / k };
  };
  // Lead back to the selected destination from street zoom. The arrow jumps the camera to the real pin.
  // Clicking on the edge of the screen should never set a waypoint at that false position.
  let guide: Blip | null = null;
  const bearing = button(el, 'map-bearing hidden', () => {
    if (!guide) return;
    manual();
    cx = guide.x;
    cz = guide.z;
    menus.host.click();
  });
  const arrow = bearing.appendChild(h('span', 'bearing-arrow'));
  const destination = bearing.appendChild(h('span'));
  const drawBearing = () => {
    const target = drawn.find((d) => d.b.kind === 'waypoint')
      ?? drawn.find((d) => d.b.kind === 'objective' || d.b.kind === 'target')
      ?? drawn.find((d) => d.b.kind === 'letters' && d.b.sticky)
      ?? drawn.find((d) => d.b.category === 'missions');
    guide = target?.b ?? null;
    if (!guide || !target || legendOpen || checklistOpen ||
        (target.x >= 12 && target.x <= vw - 12 && target.y >= 12 && target.y <= vh - 12)) {
      bearing.classList.add('hidden');
      return;
    }
    const dx = target.x - vw / 2;
    const dz = target.y - vh / 2;
    const scale = Math.min((vw / 2 - 108) / Math.abs(dx), (vh / 2 - 99) / Math.abs(dz));
    const pos = me.pos();
    const metres = Math.hypot(guide.x - pos.x, guide.z - pos.z);
    // Keep the off-screen pin and the route badge in agreement on either side of a switchback.
    const distance = guide.kind === 'waypoint' && routeDistance ? routeDistance
      : metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`;
    const name = guide.kind === 'letters' && guide.detail ? guide.detail : blipKind(guide.kind).name.split(' (')[0]!;
    const text = `${name} · ${distance}`;
    if (destination.textContent !== text) destination.textContent = text;
    bearing.style.left = `${Math.round(vw / 2 + dx * scale)}px`;
    bearing.style.top = `${Math.round(vh / 2 + dz * scale)}px`;
    arrow.style.transform = `rotate(${Math.atan2(dz, dx)}rad)`;
    arrow.style.backgroundColor = guide.color;
    bearing.classList.remove('hidden');
  };
  // The tip that names the icons under the pointer or, once the keys or a pad move the map, under the cross.
  const tip = h('div', 'map-tip hidden');
  el.appendChild(tip);
  let tipKey = '';
  let aim: 'pointer' | 'cross' = menus.device === 'pad' ? 'cross' : 'pointer';
  let pointerAt: { x: number; y: number } | null = null;
  /** This frame's icons and where they are drawn (CSS px), the topmost last. */
  let drawn: Array<{ b: Blip; x: number; y: number }> = [];
  const hitRadius = (b: Blip) => Math.max(6, blipReach(b.shape, MAP_BLIP) + 2);
  const showTip = () => {
    const at = aim === 'cross' ? { x: vw / 2, y: vh / 2 } : pointerAt;
    // Within the icon as drawn (at least 6 px for the small ones), topmost first, each kind and place once.
    const hits = new Map<string, Blip>();
    if (at) for (const d of [...drawn].reverse()) if (Math.hypot(d.x - at.x, d.y - at.y) <= hitRadius(d.b)) hits.set(`${d.b.kind}|${d.b.detail ?? ''}`, d.b);
    const key = [...hits.keys()].join('\n');
    if (key !== tipKey) {
      tipKey = key;
      tip.innerHTML = [...hits.values()].map((b) => `<div><b>${escapeHtml(blipKind(b.kind).name)}</b>${b.detail ? `<span>${escapeHtml(b.detail)}</span>` : ''}</div>`).join('');
      tip.classList.toggle('hidden', hits.size === 0);
    }
    if (!at || hits.size === 0) return false;
    // Below right of the point, flipped to the left or above it near the right or bottom edge.
    const w = tip.offsetWidth;
    const th = tip.offsetHeight;
    tip.style.left = `${at.x + 16 + w > vw ? at.x - 16 - w : at.x + 16}px`;
    tip.style.top = `${at.y + 16 + th > vh ? at.y - 16 - th : at.y + 16}px`;
    return [...hits.values()].find(b => b.kind === 'coastalFerry' || b.kind === 'harbourHop')?.kind;
  };
  // The world keeps moving under an online map. Replan when the player has moved down the street.
  let route: Array<{ x: number; z: number }> = [];
  let routeDistance = '';
  let lastPin = '';
  let rulerScale = 0;
  const draw = (time: number) => {
    vw = Math.max(1, el.clientWidth || window.innerWidth);
    vh = Math.max(1, el.clientHeight || window.innerHeight);
    // Backed at the device pixel ratio (at most 2; read every frame, as browser zoom and another monitor change it),
    // so lines and labels are sharp on HiDPI screens. Everything below is drawn in CSS px through the transform,
    // which resizing the canvas resets.
    const dpr = Math.min(2, window.devicePixelRatio > 0 ? window.devicePixelRatio : 1);
    const bw = Math.max(1, Math.round(vw * dpr));
    const bh = Math.max(1, Math.round(vh * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    ctx.setTransform(bw / vw, 0, 0, bh / vh, 0, 0);
    const k = scale();
    // The waypoint goes first, under the rest: a contact's L / D on the same spot stays on top; you go on top of all.
    const wp = menus.host.waypoint();
    const p = me.pos();
    if (rulerScale !== k) {
      rulerScale = k;
      const metres = [1000, 500, 250, 100, 50, 25, 10].find((m) => m * k <= 138) ?? 10;
      ruler.style.width = `${metres * k}px`;
      ruler.textContent = metres >= 1000 ? `${metres / 1000} km` : `${metres} m`;
    }
    const level = waypointLevel(wp, p);
    const lead = !wp && layerOn('missions') ? mailRoute(sim) : null;
    const dest = wp ?? lead;
    const pin = dest ? `${dest.x},${dest.z},${level ?? ''},${!!wp}` : '';
    const origin = route[0];
    if (pin !== lastPin || (origin && Math.hypot(p.x - origin.x, p.z - origin.z) > 20)) {
      lastPin = pin;
      route = !dest ? [] : gpsRoute(sim, dest.x, dest.z, localId, true);
      const metres = routeMetres(route);
      routeDistance = level ?? (!route.length ? '' : metres < 0.5 ? 'Here' : metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`);
      routeInfo.textContent = `WAYPOINT${routeDistance ? ' · ' + routeDistance : ''}   ×`;
      routeInfo.classList.toggle('hidden', !wp);
      sheetView = '';
    }
    const ph = me.character.vehicle ? me.character.vehicle.heading : me.character.heading;
    const blips: Blip[] = [
      ...(wp ? [blipOf('waypoint', wp.x, wp.z, { sticky: true })] : []),
      ...collectBlips(sim, time, localId, { map: true }),
      blipOf('you', p.x, p.z, { angle: Math.PI - ph }),
    ];
    // The legend lists the hidden categories' icons too.
    buildLegend(blips);
    const r = hover ?? rows[pick];
    const hunt = (r?.kinds.includes('package') || r?.id === 'packageFound') && layerOn('collectibles');
    showClues(hunt);
    // Even with a full collection, gold rings only appear while checking package progress.
    const fog = layerOn('mist');
    // A regional overview groups the city under one name. Open the legend to see its individual services.
    const regional = west && zoom < 0;
    const overview = regional && !legendOpen;
    drawn = [];
    for (const b of visibleBlips(blips, menus.host.settings().mapLayers)) {
      if (b.kind === 'packageFound' && !hunt) continue;
      if (overview && b.kind === 'safehouse' && b.x < sim.world.layout.bounds.landMinX) continue; // keep the market visible next door
      if (overview && b.category && b.category !== 'missions' && b.category !== 'activities' && b.kind !== 'truck' && b.kind !== 'safehouse' && b.kind !== 'hospital') continue;
      if (fog && !chart.shows(b)) continue;
      drawn.push({ b, x: vw / 2 + (b.x - cx) * k, y: vh / 2 + (b.z - cz) * k });
    }
    // The paper is drawn at the view's own scale, so it stays sharp at any zoom, and with SHEET_SPARE of it
    // over on every side, so a pan only slides it.
    const turf = !overview && layerOn('turf');
    const ferryTip = showTip();
    const job = sim.activities.job;
    const highlight = ferryTip || (layerOn('places') && r?.kinds.find(kind => kind === 'coastalFerry' || kind === 'harbourHop'));
    const local = highlight ? highlight === 'harbourHop' : job?.kind === 'coastalFerry' && job.hop;
    const service = highlight ? -1 : job?.kind === 'coastalFerry' ? (local ? job.index : Math.min(job.from, job.to)) : null;
    const view = [k, bw, bh, overview, service, local, fog ? chart.size : 0, JSON.stringify(menus.host.settings().mapLayers), document.fonts?.status].join();
    if (view !== sheetView || Math.abs(cx - sheetX) * k > SHEET_SPARE * vw || Math.abs(cz - sheetZ) * k > SHEET_SPARE * vh) {
      sheetView = view;
      sheetX = cx;
      sheetZ = cz;
      sheet.width = Math.ceil(bw * (1 + 2 * SHEET_SPARE));
      sheet.height = Math.ceil(bh * (1 + 2 * SHEET_SPARE));
      const s = sheet.getContext('2d')!;
      const [w, h] = [(sheet.width * vw) / bw, (sheet.height * vh) / bh];
      const kx = (k * bw) / vw;
      const kz = (k * bh) / vh;
      s.setTransform(kx, 0, 0, kz, sheet.width / 2 - cx * kx, sheet.height / 2 - cz * kz);
      paintMap(s, sim.world, kx);
      if (turf) paintTurf(s, sim.world.layout, kx);
      if (service !== null) sailing(s, k, service, local);
      s.setTransform(bw / vw, 0, 0, bh / vh, 0, 0);
      // Reserve the player's initial position as well as the printed icons. Panning never reflows the labels.
      const marks = drawn.filter(({ b }) => b.kind === 'you' || b.kind === 'waypoint' || (b.kind !== 'packageFound' && blipKind(b.kind).category))
        .map((d) => ({ x: d.x + (w - vw) / 2, y: d.y + (h - vh) / 2, r: blipReach(d.b.shape, MAP_BLIP) + 2 }));
      if (regional) marks.push({ x: w / 2 + (regionX - cx) * k, y: h / 2 + (regionZ - cz) * k, r: 14 });
      const names = regional
        ? [...places.filter((p) => p.kind === 'region').map((p) => ({ ...p, until: Infinity })), { text: 'Saint-Azur', x: cx0, z: cz0, size: 17, kind: 'region' as const, from: 0 }]
        : turf ? [...places, ...gangs] : places;
      const charted = fog ? paperMist(chart, k).charted : undefined;
      paintNames(s, { cx, cz, k, w, h, charted }, names, runs, marks);
      if (route.length > 1) {
        s.lineJoin = 'round';
        s.lineCap = 'round';
        s.beginPath();
        for (const pt of route) s.lineTo(w / 2 + (pt.x - cx) * k, h / 2 + (pt.z - cz) * k);
        const width = clamp(3.4 * k, 2.5, 6);
        s.strokeStyle = '#31174ac0';
        s.lineWidth = width + 2.5;
        s.stroke();
        s.strokeStyle = lead ? MAIL_COLOR : blipKind('waypoint').color;
        s.lineWidth = width;
        s.stroke();
      }
      // Keep turns through unexplored streets behind the mist. The destination pin stays visible.
      if (fog) paintMist(s, chart, cx, cz, k, w, h);
    }
    // Laid on whole pixels of the screen, or a pan would blur it.
    const onPixel = (v: number, scale: number) => Math.round(v * scale) / scale;
    const [sw, sh] = [(sheet.width * vw) / bw, (sheet.height * vh) / bh];
    ctx.drawImage(sheet, onPixel((vw - sw) / 2 + (sheetX - cx) * k, bw / vw), onPixel((vh - sh) / 2 + (sheetZ - cz) * k, bh / vh), sw, sh);
    ctx.save();
    ctx.translate(vw / 2, vh / 2);
    ctx.scale(k / MAP_SCALE, k / MAP_SCALE);
    ctx.translate(-(cx - menus.map.minX) * MAP_SCALE, -(cz - menus.map.minZ) * MAP_SCALE);
    drawPoliceOverlay(ctx, sim, menus.map, time, k / MAP_SCALE, localId);
    drawRegattaCourse(ctx, sim, menus.map, k / MAP_SCALE);
    ctx.restore();
    // A legend row hovered or picked: the other icons fade, and its own pulse on top of them. Not for a row with none
    // drawn (turf, an area, a switched-off category, no waypoint): the map stays as it is.
    const lit = r && drawn.some((d) => r.kinds.includes(d.b.kind)) ? new Set(r.kinds) : null;
    if (lit) {
      // The paper steps back too: it is as pale as many of the icons.
      ctx.fillStyle = 'rgba(18, 26, 32, 0.5)';
      ctx.fillRect(0, 0, vw, vh);
    }
    for (const d of drawn) {
      if (lit?.has(d.b.kind)) continue;
      ctx.globalAlpha = lit ? 0.25 : 1;
      drawBlip(ctx, d.b, d.x, d.y, MAP_BLIP);
    }
    ctx.globalAlpha = 1;
    const pulse = 0.5 + 0.5 * Math.sin(time * Math.PI * 3);
    for (const d of drawn) {
      if (!lit?.has(d.b.kind)) continue;
      ctx.beginPath();
      ctx.arc(d.x, d.y, blipReach(d.b.shape, MAP_BLIP) + 4 + 5 * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - 0.6 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      drawBlip(ctx, d.b, d.x, d.y, MAP_BLIP);
    }
    drawBearing();
  };
  /** The cross and clicks use the same visible places as the tooltip. A few pixels at a pier can land in water. */
  const toggleWaypointAt = (x: number, y: number) => {
    // Pointer capture can release over a control. Check the hit and the icon centre, only on confirmation.
    const { left, top } = canvas.getBoundingClientRect();
    const controls = [mapTitle, panel, legend, hint, focus, ruler, routeInfo, bearing].map(e => e.getBoundingClientRect());
    const visible = (x: number, y: number) => x >= 0 && x < vw && y >= 0 && y < vh &&
      !controls.some(r => x + left >= r.left && x + left < r.right && y + top >= r.top && y + top < r.bottom);
    if (!visible(x, y)) return;
    let nearest: Blip | undefined;
    let best = Infinity;
    for (const d of drawn) {
      // Find Me puts the cross exactly on You, even when a nearby doorway overlaps it.
      // Otherwise skip live markers and prefer the nearest static icon, topmost on a tie.
      const onPlayer = focused && d.b.kind === 'you' && d.x === x && d.y === y;
      if (!onPlayer && (!d.b.category || d.b.kind === 'truck')) continue;
      const distance = Math.hypot(d.x - x, d.y - y);
      if (distance > best || distance > hitRadius(d.b) || !visible(d.x, d.y)) continue;
      nearest = d.b;
      best = distance;
    }
    const w = nearest ? { x: nearest.x, z: nearest.z } : toWorld(x, y);
    const cur = menus.host.waypoint();
    // Adjacent icons can be less than 16 px apart. Selecting the other one should move the pin there.
    if (cur && (nearest ? cur.x === w.x && cur.z === w.z : Math.hypot(cur.x - w.x, cur.z - w.z) * scale() < 16)) menus.host.setWaypoint(null);
    else menus.host.setWaypoint(w);
    menus.host.click();
  };
  let t = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    // Capture, so the move and the release reach the canvas even over the legend / hint or
    // outside the window and the drag always ends with the button.
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Pointer already gone: the buttons check below still ends the drag.
    }
    dragging = true;
    moved = 0;
    lx = e.clientX;
    ly = e.clientY;
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    pointerAt = { x: e.clientX - r.left, y: e.clientY - r.top };
    aim = 'pointer';
    if (!dragging) return;
    if ((e.buttons & 1) === 0) {
      dragging = false; // the release happened where we couldn't see it
      return;
    }
    const k = scale();
    manual();
    cx -= (e.clientX - lx) / k;
    cz -= (e.clientY - ly) / k;
    moved += Math.abs(e.clientX - lx) + Math.abs(e.clientY - ly);
    lx = e.clientX;
    ly = e.clientY;
  });
  const endDrag = () => {
    dragging = false;
  };
  canvas.addEventListener('pointerleave', () => (pointerAt = null));
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', endDrag);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerup', (e) => {
    if (!dragging || e.button !== 0) return;
    dragging = false;
    if (moved > 6) return;
    const r = canvas.getBoundingClientRect();
    toggleWaypointAt(e.clientX - r.left, e.clientY - r.top);
  });
  // Steps like the weapon wheel: the first event of a gesture (see WHEEL_GESTURE_GAP) is one
  // 0.5 step whatever its size, so a notch is a step on every platform (4 px on macOS, 53 on
  // Linux, 100 on Windows, a page). The rest of a gesture, such as a touchpad's dozens of tiny
  // events per swipe, zooms by distance: a step per WHEEL_STEP px, at most one per event.
  let wheelT = -Infinity;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1;
    const dy = e.deltaY * unit;
    // Ignored events still continue the gesture: a stray vertical event in a sideways touchpad
    // swipe is not a whole step. Unlike for weapons, ctrl+wheel (a touchpad pinch) zooms too.
    const newGesture = e.timeStamp - wheelT > WHEEL_GESTURE_GAP;
    wheelT = e.timeStamp;
    if (dy === 0 || Math.abs(e.deltaX * unit) > Math.abs(dy)) return;
    const steps = newGesture ? 1 : Math.min(Math.abs(dy) / WHEEL_STEP, 1);
    setZoom(zoom - Math.sign(dy) * 0.5 * steps);
  }, { passive: false });
  menus.push({
    el,
    input: (ui, dt) => {
      // Esc (Backspace, a pad's B) first lets go of a row picked with Tab or Y, then closes the map; M and P close it.
      if (ui.back && pick >= 0) {
        expandLegend(false);
        return;
      }
      if (ui.back || ui.map || ui.pause) {
        menus.pop();
        return;
      }
      if (ui.confirm) toggleWaypointAt(vw / 2, vh / 2);
      if (ui.camera) toggleMist();
      if (ui.mapChecklist || (ui.padX && pick < 0)) expandChecklist(!checklistOpen);
      if (ui.mapFocus) toggleFocus();
      if (ui.mapClue && notes.length > 1 && (checklistOpen || clueCount >= 0)) turn(ui.mapClue);
      if ((ui.tab || ui.padY || (ui.digit && MAP_CATEGORIES[ui.digit - 1])) && !legendOpen) expandLegend(true);
      if (ui.digit) toggleLayer(MAP_CATEGORIES[ui.digit - 1]);
      if (ui.tab) stepPick(ui.tab);
      if (ui.padY) stepCategory();
      if (ui.padX) toggleLayer(rows[pick]?.category);
      if (ui.zoomIn) setZoom(zoom + 0.5);
      if (ui.zoomOut) setZoom(zoom - 0.5);
      // Each press (arrows / WASD, the D-pad) steps the view 60 px, also a tap whose key is up again before
      // Input polls and so is never seen held. Held, they and the left stick pan it on, by up to 0.8 of its
      // height a second (its size on the page, as the pointer handlers measure it), once let go since it opened. The
      // frame of a press only steps: at 20 frames a second a tap would go on by half a step more.
      const k = scale();
      cx += (((ui.right ? 1 : 0) - (ui.left ? 1 : 0)) * 60) / k;
      cz += (((ui.down ? 1 : 0) - (ui.up ? 1 : 0)) * 60) / k;
      const speed = (0.8 * Math.min(vw, vh)) / k;
      if (freeX && !ui.left && !ui.right) cx += (ui.panX ?? 0) * speed * dt;
      if (freeY && !ui.up && !ui.down) cz += (ui.panY ?? 0) * speed * dt;
      // Moved by the keys or a pad, the tip names what is under the cross.
      const panned = ui.up || ui.down || ui.left || ui.right || (freeX && ui.panX) || (freeY && ui.panY);
      if (panned) manual();
      if (ui.confirm || ui.zoomIn || ui.zoomOut || panned) aim = 'cross';
    },
    tick: (dt, ui) => {
      if (!ui.panX) freeX = true;
      if (!ui.panY) freeY = true;
      t += dt;
      if (hintDevice !== menus.device) showHint();
      draw(t);
      legendCue.classList.toggle('hidden', !(legend.scrollHeight - legend.clientHeight - legend.scrollTop > 2));
    },
    close: onClose,
    isMap: true,
    pans: true,
  });
}

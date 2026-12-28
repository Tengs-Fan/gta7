// Street Run course picker.

import { formatMoney } from '../../core/math';
import { formatRunTime, type StreetRunMedal } from '../../sim/streetRuns';
import { padGlyph } from '../glyphs';
import { escapeHtml } from '../hud';
import { ButtonList, h, type MenuCtx } from './shared';
import maple from './courses/magnolia.webp';
import coast from './courses/coastline.webp';
import docks from './courses/dockside.webp';
import county from './courses/laslomas.webp';
import harbour from './courses/harbour.webp';
import './streetRuns.css';

const MEDAL_ORDER: readonly StreetRunMedal[] = ['gold', 'silver', 'bronze'];
// The imports are URLs. Only the selected course loads its in-game photo.
const PREVIEWS: Record<string, [string, string]> = {
  magnolia: ['Hillcrest', maple],
  coastline: ['Sable Beach', coast],
  dockside: ['Port Azur Docks', docks],
  laslomas: ['Les Collines County', county],
  harbour: ['Cedar Harbour', harbour],
};

/** Plot just the lap, so the preview cannot give away the undiscovered map. */
function lapTrace(points: readonly { x: number; z: number }[]): string {
  const xs = points.map(p => p.x), zs = points.map(p => p.z);
  const x = Math.min(...xs), z = Math.min(...zs);
  const w = Math.max(...xs) - x, h = Math.max(...zs) - z;
  const scale = Math.min(142 / w, 110 / h);
  const trace = points.map(p => [83 + (p.x - x - w / 2) * scale, 68 + (p.z - z - h / 2) * scale].map(v => v.toFixed(1)));
  const [sx, sy] = trace[0]!;
  const line = trace.map(p => p.join(',')).join(' ');
  return `<svg viewBox="0 0 166 136" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="${line}" stroke="#0b1215" stroke-width="7"/>
    <polyline points="${line}" stroke="currentColor" stroke-width="3"/>
    <polyline class="run-tracer" points="${line}" stroke="#fff3d4" stroke-width="4" pathLength="100" stroke-dasharray="4 96"/>
    <circle cx="${sx}" cy="${sy}" r="5" fill="var(--accent)" stroke="#fff3d4" stroke-width="1.6"/>
  </svg>`;
}

export function showStreetRuns(ctx: MenuCtx): void {
  const courses = ctx.host.streetRunCourses?.() ?? [];
  if (!courses.length) {
    ctx.host.startStreetRun?.();
    return;
  }
  const el = h('div', 'screen dim');
  const panel = h('div', 'panel runs-panel');
  const head = h('div', 'runs-head', '<div class="panel-eyebrow">STREET SERIES</div><h2>PICK YOUR RUN.</h2>');
  head.appendChild(h('span', 'runs-car', 'NIGHTJAR GT'));
  panel.appendChild(head);
  const body = h('div', 'runs-body');
  const list = new ButtonList([
    ...courses.map((c) => {
      const distance = c.distance !== undefined ? `${(c.distance / 1000).toFixed(1)} KM` : '';
      const meta = [
        distance,
        c.best !== undefined ? `BEST ${formatRunTime(c.best)}` : 'NO TIME SET',
        c.reward !== undefined ? `UP TO ${formatMoney(c.reward)}` : '',
      ].filter(Boolean).join('  /  ');
      const medals = c.medals;
      const detail = h('span', 'course-medals');
      if (medals) {
        for (const m of MEDAL_ORDER) {
          if (m !== MEDAL_ORDER[0]) detail.appendChild(h('span', 'course-medal-sep', ' · '));
          const time = h('span', `course-medal ${m}`, `<b>${m.toUpperCase()}</b> ${formatRunTime(medals[m])}`);
          time.dataset.medal = m;
          detail.appendChild(time);
        }
      }
      detail.dataset.distance = distance;
      return {
        label: c.title.toUpperCase(), description: `${c.description}\n${meta}`, detail,
        action: () => ctx.host.startStreetRun?.(c.id), id: `course-${c.id}`,
      };
    }),
    { label: 'BACK', action: () => ctx.pop(), id: 'courses-back' },
  ], () => ctx.host.click());
  list.el.classList.add('course-menu');
  body.appendChild(list.el);

  const preview = h('div', 'course-preview');
  const photo = h('div', 'run-photo');
  const facts = h('div', 'run-facts');
  const start = h('button', 'run-start');
  preview.appendChild(photo);
  preview.appendChild(facts);
  preview.appendChild(start);
  body.appendChild(preview);
  panel.appendChild(body);
  el.appendChild(panel);

  let selected = -1;
  function select(i: number) {
    const c = courses[i];
    start.hidden = !c;
    if (!c || selected === i) return;
    selected = i;
    const [district, url] = PREVIEWS[c.id] ?? [c.title, ''];
    photo.style.backgroundImage = url ? `url("${url}")` : '';
    facts.innerHTML = `
      <div class="lap-map">${c.outline ? lapTrace(c.outline) : ''}</div>
      <div class="run-copy">
        <div class="run-district">${escapeHtml(district)}${c.bonus ? ' <b>BONUS</b>' : ''}</div>
        <div class="run-prize">${c.gates ? c.gates + ' GATES' : ''}${c.reward ? ' <span>' + formatMoney(c.reward) + ' GOLD</span>' : ''}</div>
        <div>${escapeHtml(c.description)}</div>
        <div class="run-best">${c.best ? 'PERSONAL BEST &nbsp; ' + formatRunTime(c.best) : 'NO TIME SET'}</div>
      </div>`;
  }
  list.onSelect = select;
  select(0);
  start.addEventListener('click', () => {
    ctx.host.click();
    ctx.host.startStreetRun?.(courses[selected]!.id);
  });
  const hint = () => {
    start.innerHTML = (ctx.device === 'pad' ? padGlyph('a') : '<kbd>Enter</kbd>') + ' START RUN';
  };
  hint();
  let device = ctx.device;
  if (ctx.host.settings().reducedMotion) panel.classList.add('still');
  ctx.push({
    el,
    browse: list.browse,
    tick() {
      if (device !== ctx.device) { device = ctx.device; hint(); }
    },
    input: ui => ui.back ? ctx.pop() : list.input(ui),
  });
}

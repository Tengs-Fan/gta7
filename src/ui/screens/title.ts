// Title screen and credits.

import { FADE_SECONDS, SHOT_SECONDS, VIEWS } from '../../render/titleTour';
import { escapeHtml } from '../hud';
import { ButtonList, h, pushScrolling, showConfirm, type MenuCtx } from './shared';
import { showControls } from './controls';
import { showSettings } from './settings';
import { showSlots } from './slots';
import { showStreetRuns } from './streetRuns';
import { showMultiplayer } from './multiplayer';

/** NEW GAME's question when there is a save: the new game's first save replaces it. */
export const NEW_GAME_WARNING = 'Start a new game? Your saved game will be replaced the next time the game saves (after a mission or at the safehouse).';

/** Title menu; `notice` is an optional one-line message under the buttons. */
export function showTitle(ctx: MenuCtx, notice?: string): void {
  ctx.closeAll();
  const el = h('div', 'screen title-screen');
  el.appendChild(h('div', 'title-shade'));
  const wrap = h('div', 'title-wrap');
  wrap.appendChild(h('div', 'title-eyebrow', '<span class="title-mark"></span> SAINT-AZUR / AN OPEN WORLD CRIME SANDBOX'));
  const intro = h('div', 'title-intro');
  intro.appendChild(h('div', 'logo', '<span class="gta">GTA</span><span class="seven">7</span><span class="sub">GRAND TURBO ANARCHY</span>'));
  intro.appendChild(h('p', 'title-copy', 'Six years since you left Saint-Azur.<br>Mama Lou still has your number.'));
  wrap.appendChild(intro);
  const list = new ButtonList(
    [
      // With save slots CONTINUE asks which one; a new game autosaves into an empty slot, never over a save.
      { label: 'CONTINUE', action: () => (ctx.host.slots ? showSlots(ctx, 'load') : ctx.host.continueGame()), disabled: !ctx.host.hasSave(), id: 'continue', description: 'Pick up where you left off' },
      {
        label: 'NEW GAME',
        action: () => (ctx.host.hasSave() ? showConfirm(ctx, ctx.host.newGameNote?.() ?? NEW_GAME_WARNING, () => ctx.host.newGame()) : ctx.host.newGame()),
        id: 'new',
        description: 'Step off the bus and take the call.',
      },
      ...(ctx.host.startStreetRun ? [{
        label: 'STREET RUN', id: 'street-run', description: 'Pick a course and race the clock.',
        action: () => showStreetRuns(ctx),
      }] : []),
      ...(ctx.host.joinMultiplayer ? [{
        label: 'MULTIPLAYER', id: 'multiplayer', description: 'Roam the city or race a friend.',
        action: () => showMultiplayer(ctx),
      }] : []),
      { label: 'CONTROLS', action: () => showControls(ctx) },
      { label: 'SETTINGS', action: () => showSettings(ctx) },
      { label: 'CREDITS', action: () => showCredits(ctx) },
    ],
    () => ctx.host.click(),
  );
  list.el.classList.add('title-menu');
  if (notice) list.el.appendChild(h('div', 'title-note', escapeHtml(notice)));
  wrap.appendChild(list.el);
  wrap.appendChild(h('div', 'title-input-note', 'KEYBOARD + MOUSE / GAMEPAD'));
  wrap.appendChild(h('div', 'title-foot', 'An original parody sandbox. All names are fictional. Not affiliated with Rockstar Games or Take-Two Interactive.'));
  el.appendChild(wrap);
  const tour = ctx.host.titleTour?.();
  const caption = h('div', 'title-world-caption');
  const location = h('span', '', 'Saint-Azur');
  const name = h('strong', '', 'Downtown');
  caption.appendChild(location);
  caption.appendChild(name);
  const strip = h('div', 'tour-strip');
  const stripBars = VIEWS.map(() => h('i', ''));
  const change = (direction: 1 | -1) => {
    tour!.change(direction);
    ctx.host.click();
    paint();
    // Keyboard input arrives after tick. Cover this frame too.
    if (!ctx.host.settings().reducedMotion) el.style.setProperty('--cut', '1');
  };
  const arrow = (direction: 1 | -1) => {
    const button = h('button', direction === 1 ? 'tour-next' : 'tour-prev');
    button.setAttribute('aria-label', direction === 1 ? 'Next view' : 'Previous view');
    // The menu owns Enter. Clicking a view button must not give it focus.
    button.tabIndex = -1;
    button.onmousedown = event => event.preventDefault();
    button.onclick = () => change(direction);
    return button;
  };
  let shown = -1;
  function paint() {
    if (!tour || shown === tour.index) return;
    shown = tour.index;
    const shot = tour.view;
    const minutes = Math.round(shot.hour * 60);
    const stamp = Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0');
    location.textContent = shot.region + '   /   ' + stamp;
    name.textContent = shot.name;
    stripBars.forEach((bar, i) => bar.classList.toggle('current', shown === i));
  }
  if (tour) {
    strip.appendChild(arrow(-1));
    for (const bar of stripBars) strip.appendChild(bar);
    strip.appendChild(arrow(1));
    caption.appendChild(strip);
    paint();
  }
  el.appendChild(caption);
  ctx.push({
    el,
    singleHorizontalStep: !!tour,
    tick: (dt) => {
      if (!tour) return;
      const still = ctx.host.settings().reducedMotion;
      if (!still) tour.tick(dt);
      paint();
      // A short fade between locations. The menu remains live through the cut.
      const edge = Math.min(SHOT_SECONDS - tour.elapsed, tour.elapsed);
      if (!still && edge < FADE_SECONDS) el.style.setProperty('--cut', String(1 - edge / FADE_SECONDS));
      else if (el.style.getPropertyValue('--cut')) el.style.removeProperty('--cut');
    },
    input: (ui) => {
      if (tour && (ui.left || ui.right)) change(ui.left ? -1 : 1);
      else list.input(ui);
    },
    // The save may have been deleted from SETTINGS meanwhile.
    refresh: () => list.setDisabled('continue', !ctx.host.hasSave()),
  });
}

export function showCredits(ctx: MenuCtx): void {
  const el = h('div', 'screen dim');
  const panel = h('div', 'panel credits-roll');
  panel.innerHTML = `<h2>CREDITS</h2>
    <p><b>GTA 7: Grand Turbo Anarchy</b><br>An original open-world sandbox built for the browser.</p>
    <p>Twelve stations make original music live. Four more broadcast talk shows. DJs speak English, French, Mandarin and Cantonese. Voices by Kokoro and Sound.</p>
    <p>Built with three.js, TypeScript and Vite. Fonts include Anton, Rajdhani and Noto Sans TC (SIL Open Font License).</p>
    <p>All characters, places, vehicles and brands are fictional. Any resemblance to real persons or businesses is coincidental. This is a fan-made parody and is not affiliated with Rockstar Games or Take-Two Interactive.</p>`;
  pushScrolling(ctx, el, panel);
}

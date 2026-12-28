// Pause menu.

import { energyPercent, rangeLabel, usesEnergy } from '../../sim/energy';
import { monorailRide } from '../../sim/viewState';
import { nearestPostcard, POSTCARDS } from '../../render/postcards';
import { escapeHtml, regionName } from '../hud';
import { padGlyph } from '../glyphs';
import { drawStamp } from './postmarks';
import { ButtonList, h, localPlayer, showConfirm, type MenuCtx } from './shared';
import { showControls } from './controls';
import { showMap } from './map';
import { showPhoto } from './photo';
import { showDial } from './dial';
import { showSettings } from './settings';
import { showStats } from './stats';
import { showPlayers, showRaces } from './mpRoom';

export function showPause(ctx: MenuCtx): void {
  const sim = ctx.host.sim();
  const m = sim?.missions.active ?? null;
  const retry = ctx.host.retryMission ? sim?.missions.retryMenuOffer() : null;
  const me = localPlayer(ctx.host);
  const here = me?.pos() ?? { x: 0, y: 0, z: 0 };
  const el = h('div', 'screen dim');
  const panel = h('div', 'panel pause-panel');
  panel.style.width = 'min(520px, 92vw)';
  const zone = sim?.world.zoneName(here.x, here.z) ?? '';
  const heading = h('div', 'pause-heading');
  const car = me?.character.vehicle;
  const status = car && car.driver === me?.character && usesEnergy(car.kind)
    ? (car.isElectric ? 'BATTERY ' : 'FUEL ') + energyPercent(car.energy) + '% · ' + rangeLabel(car)
    : 'TAKE A BREATHER';
  heading.append(h('div', 'panel-eyebrow', regionName(zone) + ' / ' + status), h('h2', '', 'PAUSED'));
  panel.append(heading);
  const items: Array<{ label: string; action: () => void; id?: string; description?: string; disabled?: boolean }> = [
    { label: 'RESUME', action: () => ctx.host.resume() },
    { label: 'MAP', action: () => showMap(ctx) },
    { label: 'STATS', action: () => showStats(ctx) },
    { label: 'CONTROLS', action: () => showControls(ctx) },
    { label: 'SETTINGS', action: () => showSettings(ctx) },
  ];
  const radio = ctx.host.carRadio?.();
  if (radio) items.push({ label: radio.inClub ? 'CLUB RADIO' : 'CAR RADIO', description: radio.stationName, id: 'radio', action: () => showDial(ctx) });
  // An abandoned mission offers no retry: it starts over from its contact. Once its goal is met (MissionCtx.won) it
  // is passed whatever happens during the closing lines, an abandon included, so there is nothing to abandon. The
  // sim stands still while this menu is open, so that cannot change under it.
  if (m && !m.won) items.push({ label: 'ABANDON MISSION', action: () => showConfirm(ctx, 'Abandon the mission? You will have to start it again from the beginning.', () => ctx.host.abandonMission()) });
  if (retry) items.push({
    label: retry.checkpoint > 0 ? 'RETRY FROM CHECKPOINT' : 'RETRY MISSION',
    id: 'retry-mission',
    description: `${retry.title} · ${retry.blocked ?? (retry.checkpoint > 0 ? 'Resume from your last checkpoint.' : 'Start this attempt again.')}`,
    disabled: !!retry.blocked,
    action: () => ctx.host.retryMission?.(),
  });
  const mp = ctx.host.multiplayer?.() ?? null;
  let postcards: ReturnType<typeof postcardButton> | undefined;
  if (!mp && ctx.host.photo && sim && me && !me.down && !sim.missions.scene && !sim.missions.opening && !monorailRide(sim, me)) {
    items.push({ label: 'PHOTO MODE', id: 'photo-mode', action: () => showPhoto(ctx) });
    const id = nearestPostcard(sim.world, here.x, here.z);
    if (id !== null) {
      postcards = postcardButton(ctx, id);
      heading.append(postcards.button);
    }
  }
  if (mp) {
    items.push({ label: 'PLAYERS', id: 'mp-players', action: () => showPlayers(ctx) });
    items.push({ label: 'STREET RUNS', id: 'mp-races', description: 'Head-to-head races for the room', action: () => showRaces(ctx) });
  }
  const quitWarning = mp ? `Leave room "${mp.roomId()}" and go back to the title screen?` : retry ? 'Quit to the title screen? This mission retry and its checkpoint will be lost. Completed missions remain saved.' : 'Quit to the title screen? Unsaved progress will be lost.';
  items.push({ label: 'QUIT TO TITLE', action: () => showConfirm(ctx, quitWarning, () => ctx.host.quitToTitle()) });
  const list = new ButtonList(items, () => ctx.host.click());
  panel.appendChild(list.el);
  if (sim) {
    // Past the goal the objective line is stale (or empty, then the blurb would read as still to do).
    const doing = m ? (m.won ? 'complete' : escapeHtml(m.objectiveText || m.def.blurb)) : '';
    const job = sim.activities.job;
    const activity = job?.kind === 'streetRun' ? `<b>${escapeHtml(job.course.name)}</b><br>${escapeHtml(sim.activities.status() ?? '')}` : escapeHtml(sim.activities.status() ?? '');
    panel.appendChild(h('p', 'pause-context', m ? `Mission: <b>${escapeHtml(m.def.title)}</b> — ${doing}` : activity || `Zone: <b>${escapeHtml(zone)}</b> · ${sim.clock.label()} · Day ${sim.clock.day}`));
  }
  el.appendChild(panel);
  ctx.push({
    el,
    tick: postcards?.tick,
    input(ui) {
      if (ui.back || ui.pause) ctx.host.resume();
      else if (ui.camera && postcards) postcards.button.click();
      else list.input(ui);
    },
  });
}

/** A local stamp uses the space beside the heading, preserving the mission and retry rows on short screens. */
function postcardButton(ctx: MenuCtx, id: number) {
  const cards = h('button', 'pause-postcards');
  let device = ctx.device;
  const key = h('span');
  function shortcut(): void {
    device = ctx.device;
    key.innerHTML = device === 'pad' ? padGlyph('r3') : '<kbd>' + escapeHtml(ctx.keys.label('KeyV')) + '</kbd>';
  }
  shortcut();
  const stamp = h('canvas');
  stamp.width = 160;
  stamp.height = 200;
  drawStamp(stamp.getContext('2d')!, id, 0, 0, stamp.width);
  const place = POSTCARDS[id].name;
  cards.append(key, h('span', '', 'POSTCARDS<b>' + place + '</b>'), stamp);
  cards.ariaLabel = 'Postcards · ' + place;
  cards.tabIndex = -1;
  cards.onpointerdown = e => e.preventDefault();
  cards.onclick = () => { ctx.host.click(); showPhoto(ctx, id); };
  return {
    button: cards,
    tick() {
      if (device !== ctx.device) shortcut();
    },
  };
}

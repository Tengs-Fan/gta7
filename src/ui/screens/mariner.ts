import { Auditorium, OPENING, SECOND, SHOW_TIME } from '../../render/mariner/auditorium';
import { padGlyph, type PadButton } from '../glyphs';
import { registerScreen } from './registry';
import { h, type MenuCtx } from './shared';
import './mariner.css';

function showMariner(ctx: MenuCtx, onClose: () => void): boolean {
  const room = new Auditorium();
  const el = h('div', 'screen mariner');
  const controls = h('div', 'mariner-controls');
  const strip = h('div', 'mariner-actions');
  const meter = h('div', 'mariner-progress');
  const line = h('i');
  const still = ctx.host.settings().reducedMotion;
  let time = 0, pause = false, closeUp = false, idle = 0;
  let device = ctx.device;
  el.setAttribute('aria-label', 'Mariner double feature');
  el.addEventListener('pointermove', () => { idle = 0; });
  el.addEventListener('click', e => { if (e.target === el) play(); });
  meter.append(line);
  controls.append(strip, meter);
  el.append(controls);

  function button(key: string, pad: PadButton, label: string, act: () => void) {
    const b = h('button', '');
    b.type = 'button';
    b.onclick = act;
    strip.append(b);
    return (title = label) => {
      const tip = device === 'pad' ? padGlyph(pad) : '<kbd>' + key + '</kbd>';
      b.innerHTML = tip + title;
    };
  }
  function play() {
    if (time >= SHOW_TIME) time = 0;
    pause = !pause;
    refresh();
  }
  function reel(second: boolean) {
    time = second ? SECOND : OPENING;
    pause = false;
    refresh();
  }
  function view() {
    if (time === SHOW_TIME) return;
    closeUp = !closeUp;
    refresh();
  }
  const first = button('←', 'left', 'Last Boat', () => reel(false));
  const next = button('→', 'right', 'The Crown', () => reel(true));
  const toggle = button('Enter', 'a', 'Pause', play);
  const lens = button('V', 'x', 'Screen only', view);
  const exit = button('Esc', 'b', 'Leave', () => ctx.pop());
  function refresh() {
    idle = 0;
    el.dataset.state = time >= SHOW_TIME ? 'ended' : pause ? 'paused' : 'playing';
    device = ctx.device;
    first();
    next();
    toggle(time >= SHOW_TIME ? 'Replay' : pause ? 'Resume' : 'Pause');
    lens(closeUp ? 'From seat' : 'Screen only');
    exit();
  }
  refresh();

  ctx.push({
    el, singleHorizontalStep: true,
    input(ui) {
      if (ui.back) ctx.pop();
      else if (ui.confirm) play();
      else if (ui.left || ui.right) reel(ui.right);
      else if (ui.camera || ui.padX) view();
    },
    tick(dt) {
      if (ctx.device !== device) refresh();
      if (!pause && !document.hidden) {
        time = Math.min(SHOW_TIME, time + dt);
        if (time === SHOW_TIME) {
          pause = true;
          closeUp = false;
          refresh();
        }
      }
      idle += dt;
      const second = time >= SECOND;
      if (el.dataset.reel !== (second ? '2' : '1')) el.dataset.reel = second ? '2' : '1';
      const hidden = !pause && idle > 2.8;
      el.classList.toggle('mariner-dark', hidden);
      if (!hidden) line.style.transform = 'scaleX(' + time / SHOW_TIME + ')';
    },
    draw(renderer) { room.draw(renderer, time, closeUp, still); },
    close() {
      room.dispose();
      onClose();
    },
  });
  return true;
}

registerScreen('mariner', showMariner);

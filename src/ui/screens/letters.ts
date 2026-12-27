import { CARDS } from '../../sim/letters/cards';
import { canChoose, chooseEnding, trackMail } from '../../sim/letters/journey';
import { mailEnding, mailState } from '../../sim/letters/state';
import { MAIL_LEADS, MAIL_TITLE, mailGoal } from '../../sim/letters/trail';
import { padGlyph } from '../glyphs';
import { paintLetter } from './letterArt';
import { registerScreen } from './registry';
import { h, type MenuCtx } from './shared';
import './letters.css';

type Decision = 'sent' | 'kept';
const word = { sent: 'Give it to Vic', kept: 'Leave it under the bird' };
const confirm = {
  sent: 'Vic will carry the last postcard down to Lou himself.',
  kept: 'Leave the last postcard here for you and Lou to come back for.',
};

const air = '<span class="mail-air">AIR MAIL &nbsp; ✈ &nbsp; PAR AVION</span>';
const address = '<span class="mail-to">Mama Lou<br>Port Azur Docks<br>Saint-Azur</span>';
const seal = `<span class="mail-seal"><b>AZUR</b><i></i><em>7¢</em></span>`;

/** The book opens at the latest card, in the phone or right where Kai found
 * it. The final handoff requires both the physical spot and a second press. */
export function showLetters(ctx: MenuCtx, onClose?: () => void): boolean {
  const sim = ctx.host.sim();
  if (!sim) return false;
  const mail = mailState(sim);
  if (!mail) return false;
  const [count, chapter, clue] = MAIL_LEADS[mail.stage];
  const decision = canChoose(sim);
  const done = mailEnding(sim.players[0]!.progress);
  const goal = mailGoal(sim, mail);
  const solved = count > 4 || mail.stage === 'market' || mail.stage === 'round';
  const el = h('div', 'screen mail-screen');
  el.role = 'dialog';
  el.ariaLabel = MAIL_TITLE;
  const sheet = h('section', 'mail-sheet');
  const gallery = h('div', 'mail-gallery');
  const card = h('button', 'mail-card');
  const face = h('canvas', 'mail-face');
  face.width = 1440;
  face.height = 864;
  const back = h('span', 'mail-back');
  const sign = h('div', 'mail-pagination');
  const rail = h('div', 'mail-rail');
  const line = h('div', 'mail-line');
  const actions = h('div', 'mail-actions');
  const foot = h('div', 'mail-footer');
  const close = h('button', 'mail-close', '×');
  close.ariaLabel = 'Close postcards';
  close.onclick = () => ctx.pop();
  card.append(face, back);
  gallery.append(card, sign);
  rail.append(h('div', 'mail-eyebrow', 'KAI NAVARRO &nbsp; / &nbsp; PERSONAL'), h('h1', '', MAIL_TITLE), line, actions);
  sheet.append(gallery, rail, foot);
  el.append(sheet, close);

  let page = count - 1, reverse = false, readLast = false;
  let pending: Decision | undefined;
  let row = 0;
  let buttons: HTMLButtonElement[] = [];

  function focus(index: number) {
    row = (index + buttons.length) % buttons.length;
    buttons.forEach((button, i) => button.classList.toggle('sel', row === i));
  }

  function action(label: string, fn: () => void) {
    const b = h('button', '', label);
    const index = buttons.length;
    b.addEventListener('click', event => {
      if (pending && event.detail > 1) return;
      ctx.host.click();
      fn();
    });
    b.addEventListener('mousemove', () => focus(index));
    b.addEventListener('focus', () => focus(index));
    buttons.push(b);
    actions.append(b);
  }

  function flip() {
    reverse = !reverse;
    card.classList.toggle('turned', reverse);
    card.ariaPressed = String(reverse);
    if (reverse && page === 5) readLast = true;
    controls();
  }

  function ask(which: Decision) {
    pending = which;
    controls();
  }

  function controls() {
    actions.replaceChildren();
    actions.dataset.choice = pending ?? '';
    buttons = [];
    const current = decision && page === 5;
    const lead = pending ? confirm[pending] : current && !readLast ? 'Turn the last card over before you decide.' : clue;
    line.replaceChildren(h('h2', '', pending ? 'Last chance' : chapter), h('p', '', lead));
    if (pending) {
      const choice = pending;
      action('Go back', () => { pending = undefined; controls(); });
      action(word[choice], () => {
        chooseEnding(sim!, choice);
        ctx.closeAll();
      });
    } else {
      if (count) action(reverse ? 'See picture' : 'Read card', flip);
      if (current && readLast) {
        action(word.sent, () => ask('sent'));
        action(word.kept, () => ask('kept'));
      } else if (decision && !current) {
        action('Go to last card', () => turn(5));
      } else if (!done && !decision) {
        const tracking = mail!.tracking && !ctx.host.waypoint();
        action(tracking ? 'Pause directions' : 'Follow the trail', () => {
          if (!tracking) ctx.host.setWaypoint(null);
          trackMail(sim!, !tracking);
          ctx.closeAll();
        });
      }
      action('Close', () => ctx.pop());
    }
    focus(0);
  }

  function turn(index: number) {
    pending = undefined;
    reverse = false;
    page = index;
    card.classList.remove('turned');
    card.ariaPressed = 'false';
    sign.replaceChildren();
    const print = CARDS[index];
    if (print) {
      card.disabled = false;
      const c = face.getContext('2d')!;
      paintLetter(c, index, solved);
      card.ariaLabel = `${print.place}. Turn postcard over. ${print.note} Signed, Kai.`;
      back.style.setProperty('--mail-ink', print.ink);
      back.innerHTML = `<span class="mail-script">Lou,<br>${print.note}<br><i>Kai</i></span>
        <span class="mail-address">${air}${seal}${address}<span class="mail-place">${print.place} &nbsp; / &nbsp; ${page + 1}</span></span>`;
      if (index === 0) back.append(h('span', 'mail-sticker', 'GAS &amp; GRITS&nbsp; / &nbsp;DRY CREEK'));
      const title = h('span', '', `${page + 1} / ${CARDS.length} &nbsp; &nbsp; ${print.place}`);
      title.role = 'status';
      sign.append(title);
      for (let i = 0; i < CARDS.length; i++) {
        const dot = h('button', 'mail-dot');
        const revealed = i < count;
        dot.disabled = !revealed;
        dot.ariaLabel = revealed ? CARDS[i]!.place : 'Undiscovered';
        dot.ariaPressed = String(i === page);
        dot.onclick = () => { if (!pending) turn(i); };
        sign.append(dot);
      }
    } else {
      card.disabled = true;
      card.ariaLabel = 'A message for Mama Lou';
      back.innerHTML = `<span class="mail-invite">${air}<b>7<small>TH</small> HAND</b><span>BOOKS ON EAST ELM</span></span><span class="mail-address">${seal}${address}</span>`;
      card.classList.add('turned', 'sealed');
      sign.append(h('span', '', 'Six missing postcards'));
    }
    controls();
  }
  card.onclick = () => {
    if (pending) return;
    ctx.host.click();
    flip();
  };

  let device = '';
  function footer() {
    if (device === ctx.device) return;
    device = ctx.device;
    const pad = device === 'pad';
    const nav = pad ? padGlyph('left') + padGlyph('right') : '<kbd>←</kbd> <kbd>→</kbd>';
    const choose = pad ? padGlyph('up') + padGlyph('down') : '<kbd>↑</kbd> <kbd>↓</kbd>';
    const select = pad ? padGlyph('a') : '<kbd>Enter</kbd>';
    const exit = pad ? padGlyph('b') : '<kbd>Esc</kbd>';
    foot.innerHTML = (count > 1 ? `<span>${nav} Browse</span>` : '') +
      `<span>${choose} Choose</span><span>${select} Select</span><span>${exit} Back</span>`;
    if (goal && !decision) foot.append(h('strong', '', goal.label));
  }
  turn(page);
  footer();
  ctx.push({
    el, close: onClose, tick: footer, singleHorizontalStep: true,
    input(ui) {
      if (ui.back || ui.pause) {
        if (pending) { pending = undefined; controls(); }
        else ctx.pop();
      } else if (count > 1 && !pending && (ui.left || ui.right)) {
        ctx.host.click();
        turn((page + (ui.left ? count - 1 : 1)) % count);
      } else if (ui.up || ui.down || ui.tab) {
        focus(row + (ui.up || ui.tab === -1 ? -1 : 1));
      } else if (ui.confirm) buttons[row]?.click();
    },
  });
  return true;
}

registerScreen('letters', showLetters);

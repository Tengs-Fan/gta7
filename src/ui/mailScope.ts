// Kai drew the middle three windmills from Opal. The paper records a
// bearing and a scale. Wind changes the blades, weather can hide the ridge.
import { wrapAngle } from '../core/math';
import type { KeyLabels } from '../input/input';
import type { LookoutCamera } from '../render/lookout';
import { trackedMail } from '../sim/letters/state';
import type { Sim } from '../sim/sim';
import { formatKeys, padGlyph, type InputDevice } from './glyphs';
import './mailScope.css';

const DEG = Math.PI / 180;
const POWER = 9;
const HOLD = 1.25;
const bearing = 76.81 * DEG, tilt = -0.08 * DEG;
type Cue = 'find' | 'closer' | 'wider' | 'left' | 'right' | 'up' | 'down' | 'steady';

/** Independent of frame rate, aspect ratio and the label on the eyepiece.
 * Cycling to Coyote Ridge frames the right view, at one stop too wide. */
export class MailFraming {
  hold = 0;
  x = 0;
  y = 0;

  reset(): void { this.hold = 0; }

  update(dt: number, lens: LookoutCamera): Cue {
    const dx = wrapAngle(bearing - (Math.PI - lens.yaw));
    const dy = lens.pitch - tilt;
    const error = Math.hypot(dx, dy);
    const aligned = error <= 1.1 * DEG;
    if (lens.power === POWER && aligned) this.hold = Math.min(1, this.hold + dt / HOLD);
    else this.reset();
    if (error > 7 * DEG) return 'find';

    // Trace the hubs in viewport heights as the view moves. The bearing
    // marks still work when the towers are lost to mist or darkness.
    const focal = 50 / Math.tan(lens.fov * DEG / 2);
    this.x = focal * Math.tan(dx);
    this.y = focal * Math.tan(dy);
    if (lens.power < POWER) return 'closer';
    if (lens.power > POWER) return 'wider';
    if (aligned) return 'steady';
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }
}

// Hub positions in thousandths of the 9× view height, relative to top
// centre. The north tower is a little farther away than the other two.
export const MILL_SKETCH = [
  [-685, 315, 0.98, 46],
  [-69, 311, 1, 71],
  [575, 307, 1.02, 54],
] as const;

function study(glass: boolean): string {
  // On the glass trace the rotor's sweep so the real blades can turn inside it.
  const rotor = glass
    ? `<path opacity=".78" d="M-234 -59 Q-213 -153 -127 -203 M-226 -111 Q-207 -150 -174 -174
        M-33 -238 C50 -255 145 -214 189 -151 M89 -225 Q148 -201 170 -173
        M235 -62 Q248 -12 237 42 M209 117 Q187 169 115 210 M195 154 L170 179
        M-52 231 Q-164 212 -213 111 M-216 124 Q-194 159 -167 179"/>`
    : [0, 120, 240].map(turn => `
      <path transform="rotate(${turn})" d="M-3 -9 Q-11 -62 -5 -100 L0 -220 Q1 -240 4 -236 Q9 -122 6 -75 L5 -18 M0 -36 L2 -109"/>`).join('');
  return MILL_SKETCH.map(([x, y, scale, angle]) => `
    <g transform="translate(${x} ${y}) scale(${scale})">
      <path d="M-18 414 L-14 285 Q-14 202 -8 95 L-7 10 M7 13 L12 197 L18 405 M-12 390 L-4 144 M-11 245 L4 237 M-17 382 L10 369 M-9 392 L13 380"/>
      <g transform="rotate(${angle})">${rotor}</g>
      <path d="M-22 10 Q-46 -4 -21 -14 Q13 -21 35 -4 Q44 20 -19 13 M-25 14 L-13 16"/>
    </g>`).join('') +
    `<path d="M-973 746 L-889 728 L-846 729 L-790 708 L-701 718 L-626 709 L-551 737 L-498 728 L-431 750
     M-534 741 L-497 738 L-383 761 L-301 747 L-247 748 L-158 721 L-92 724 L-58 716 L-29 726 L33 725 L142 751
     M-185 734 L-144 729 L-66 732 M118 750 L198 749 L229 763 L306 727 L371 719 L420 734 L480 725 L535 735 L621 727 L758 759 L841 747
     M-814 746 l64 -24 M-779 742 l52 -20 M-739 743 l49 -17 M-700 746 l41 -17 M239 766 l62 -27 M261 766 l70 -31 M290 762 l54 -21 M335 751 l38 -15"/>`;
}

function makeCard(parent: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'mail-scope';
  const drawing = study(true);
  el.innerHTML = `
    <div class="mail-glass" aria-hidden="true">
      <svg viewBox="-950 0 1900 1000" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <g stroke="#172728" stroke-width="4" opacity=".72">${drawing}</g>
        <g stroke="currentColor" stroke-width="2">${drawing}</g>
      </svg>
    </div>
    <div class="mail-slip">
      <svg viewBox="-1010 0 1930 850" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${study(false)}
        <path stroke-width="7" d="M-635 182 l83 -24 L-427 162 M-556 183 l158 -8 M225 260 l126 -20 l29 6 l122 -11 M351 263 l72 -9"/>
      </svg>
      <div>Match the three mills on Kai’s card<strong></strong><i></i></div>
    </div>`;
  parent.append(el);
  return {
    el, glass: el.querySelector('.mail-glass')!, drawing: el.querySelector('svg')!,
    hint: el.querySelector('strong')!, progress: el.querySelector('i')!,
  };
}

function instruction(cue: Cue, device: InputDevice, labels: KeyLabels): string {
  switch (cue) {
    case 'find': return formatKeys('<kbd>V</kbd> Compare the views', device, { labels });
    case 'closer': return (device === 'pad' ? padGlyph('rb') : '<kbd>+</kbd>') + ' Zoom in to 9×';
    case 'wider': return (device === 'pad' ? padGlyph('lb') : '<kbd>−</kbd>') + ' Zoom out to 9×';
    case 'steady': return 'Hold steady…';
    default: return 'Pan ' + cue + ' a little';
  }
}

export class MailScope {
  private readonly framing = new MailFraming();
  private view?: ReturnType<typeof makeCard>;
  private device?: InputDevice;
  private cue?: Cue;

  constructor(private readonly parent: HTMLElement, private readonly labels: KeyLabels, private readonly onMatch: (sim: Sim) => void) {}

  hide(): void {
    if (!this.cue) return;
    this.cue = undefined;
    this.framing.reset();
    this.view!.el.hidden = true;
  }

  update(dt: number, sim: Sim, lens: LookoutCamera, device: InputDevice): void {
    if (!lens.active || sim.interactions.lookout !== 'opal' || trackedMail(sim)?.stage !== 'scope') return this.hide();
    const view = this.view ??= makeCard(this.parent);
    const f = this.framing;
    const cue = f.update(dt, lens);
    if (this.cue !== cue || this.device !== device) {
      this.cue = cue;
      this.device = device;
      view.el.hidden = false;
      view.glass.classList.toggle('visible', cue !== 'find');
      view.glass.classList.toggle('aligned', cue === 'steady');
      view.hint.innerHTML = instruction(cue, device, this.labels);
    }
    if (cue !== 'find') view.drawing.style.transform = `translate(${f.x}vh, ${f.y}vh) scale(${lens.power / POWER})`;
    view.progress.style.transform = `scaleX(${f.hold})`;
    if (f.hold === 1) {
      this.hide();
      this.onMatch(sim);
    }
  }
}

// An eyepiece with a sliding azimuth scale. It never enters the scene or the photograph.
import type { KeyLabels } from '../../input/input';
import type { LookoutCamera } from '../../render/lookout';
import { formatKeys, padGlyph, type InputDevice } from '../glyphs';
import './lookout.css';

const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export class LookoutOverlay {
  readonly el = document.createElement('div');
  private readonly bearing = document.createElement('b');
  private readonly scale = document.createElement('div');
  private readonly labelsOnScale: HTMLElement[] = [];
  private readonly power = document.createElement('b');
  private readonly name = document.createElement('span');
  private readonly controls = document.createElement('div');
  private device?: InputDevice;
  private reacquire = false;
  private azimuth = -1;

  constructor(private readonly root: HTMLElement, private readonly labels: KeyLabels) {
    this.el.className = 'lookout-overlay hidden';
    const instrument = document.createElement('div');
    instrument.className = 'instrument';
    const dial = document.createElement('div');
    dial.className = 'azimuth';
    this.scale.className = 'degrees';
    for (let i = 0; i < 6; i++) {
      const label = document.createElement('span');
      this.labelsOnScale.push(label);
      this.scale.appendChild(label);
    }
    dial.append(this.scale);
    this.bearing.className = 'bearing';
    this.name.className = 'sight-name';
    this.power.className = 'power';
    this.controls.className = 'optics-controls';
    instrument.append(dial, this.bearing, this.name, this.power);
    this.el.append(instrument, this.controls);
    root.appendChild(this.el);
  }

  hide(): void {
    if (!this.device) return;
    this.device = undefined;
    this.root.classList.remove('at-lookout');
    this.el.classList.add('hidden');
  }

  update(lens: LookoutCamera, device: InputDevice): void {
    if (!lens.active) return this.hide();
    if (this.device !== device || this.reacquire !== lens.reacquire) {
      this.device = device;
      this.reacquire = lens.reacquire;
      this.root.classList.add('at-lookout');
      this.el.classList.remove('hidden');
      const zoom = device === 'kb' ? '<kbd>−</kbd><kbd>+</kbd>' : padGlyph('lb') + padGlyph('rb');
      const next = this.reacquire ? 'Find ram' : 'Next view';
      this.controls.innerHTML = zoom + ' Zoom ' + formatKeys('<kbd>V</kbd> ' + next + ' <kbd>E</kbd> Leave', device, { labels: this.labels });
    }
    if (this.azimuth !== lens.azimuth) {
      // One division per degree, a major tick every 15°, the compass roses every 45°.
      const sector = Math.floor(lens.azimuth / 15);
      if (sector !== Math.floor(this.azimuth / 15)) {
        this.labelsOnScale.forEach((label, i) => {
          const value = ((sector + i - 2 + 24) % 24) * 15;
          label.textContent = compass[value / 45] ?? String(value);
        });
      }
      this.azimuth = lens.azimuth;
      this.scale.style.transform = `translateX(${-(this.azimuth / 15 - sector) * 100 / 6}%)`;
      const readout = String(lens.bearing).padStart(3, '0') + '° ' + compass[Math.round(lens.bearing / 45) % 8];
      if (this.bearing.textContent !== readout) this.bearing.textContent = readout;
    }
    const power = lens.power + '×';
    if (this.power.textContent !== power) this.power.textContent = power;
    const target = lens.subject;
    const label = target ? target.name + (target.metres > lens.visibility ? '  ·  Low visibility' :
      target.metres ? '  ·  ' + target.metres + ' m' : '') + (lens.tracking ? '  ·  Tracking' : '') : '';
    if (this.name.textContent !== label) this.name.textContent = label;
  }
}

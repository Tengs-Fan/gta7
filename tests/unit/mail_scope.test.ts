import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { KeyLabels } from '../../src/input/input';
import { LookoutCamera } from '../../src/render/lookout';
import { mailState } from '../../src/sim/letters/state';
import { MailFraming, MailScope, MILL_SKETCH } from '../../src/ui/mailScope';
import { TURBINE_HUB } from '../../src/world/offshore';
import { FakeElement } from './fake_dom';
import { makeSim, world } from './helpers';

function opal(aspect = 16 / 9) {
  const camera = new THREE.PerspectiveCamera(68, aspect, 0.1, 2400);
  const lens = new LookoutCamera();
  lens.update(camera, false, 'opal');
  return { camera, lens, frame: new MailFraming() };
}

describe('Kai’s sketch at Opal Lookout', () => {
  it.each([30, 60, 120])('needs the right view, scale and a continuous hold at %i Hz, even in fog', hz => {
    const { lens, frame } = opal();
    lens.visibility = 180;
    for (let i = 0; i < 3; i++) {
      expect(frame.update(3, lens)).toBe('find');
      expect(frame.hold).toBe(0);
      lens.next();
    }
    expect(lens.subject?.name).toBe('Coyote Ridge');
    expect(frame.update(3, lens)).toBe('closer');
    lens.zoom(1);
    lens.zoom(1);
    expect(frame.update(3, lens)).toBe('wider');
    lens.zoom(-1);
    expect(lens.power).toBe(9);
    expect(frame.update(1, lens)).toBe('steady');
    expect(frame.hold).toBeLessThan(1);
    lens.zoom(-1);
    frame.update(1 / hz, lens);
    expect(frame.hold).toBe(0);
    lens.zoom(1);
    lens.pan(0.09, -0.04);
    for (let i = 0; i < hz; i++) frame.update(1 / hz, lens);
    expect(frame.hold).toBeLessThan(1);
    for (let i = 0; i < 0.3 * hz; i++) frame.update(1 / hz, lens);
    expect(frame.hold).toBe(1);
  });

  it('guides a manual pan back towards the mills and releases a broken hold', () => {
    const { lens, frame } = opal();
    lens.select(3);
    lens.zoom(1);
    for (const [dx, dy, cue] of [[0.36, 0, 'left'], [-0.36, 0, 'right'], [0, 0.35, 'up'], [0, -0.35, 'down']] as const) {
      expect(frame.update(0.7, lens)).toBe('steady');
      lens.pan(dx, dy);
      expect(frame.update(0.8, lens)).toBe(cue);
      expect(frame.hold).toBe(0);
      lens.pan(-dx, -dy);
    }
    frame.update(0.8, lens);
    frame.reset();
    expect(frame.hold).toBe(0);
  });

  it('projects the three actual hubs onto the drawing through the telescope across viewport shapes', () => {
    const w = world();
    for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
      const { camera, lens, frame } = opal(aspect);
      lens.select(3);
      for (const power of [6, 9]) {
        if (power === 9) lens.zoom(1);
        lens.update(camera, false, 'opal');
        camera.updateMatrixWorld();
        frame.update(1 / 60, lens);
        for (const [i, [x, y]] of MILL_SKETCH.entries()) {
          const p = w.layout.props.find(p => p.kind === 'turbine' && p.x === -1480 && p.z === -363 + i * 110)!;
          const hub = new THREE.Vector3(p.x, p.y + TURBINE_HUB, p.z).project(camera);
          expect(Math.abs(hub.x * aspect * 500 - x * power / 9 - frame.x * 10)).toBeLessThan(1);
          expect(Math.abs((1 - hub.y) * 500 - (500 + (y - 500) * power / 9) - frame.y * 10)).toBeLessThan(1);
        }
      }
    }
  });

  it('shows controls only for the tracked card at Opal and hands off once after an uninterrupted match', () => {
    class CardElement extends FakeElement {
      querySelector(s: string) {
        return s.startsWith('.') ? this.all().find(e => e.className === s.slice(1)) : this.querySelectorAll(s)[0];
      }
    }
    const sim = makeSim({ world: world(), police: false });
    sim.progress.markDone('wheels');
    const mail = mailState(sim)!;
    const { lens } = opal();
    const parent = new CardElement('div');
    const success = vi.fn(() => { mail.stage = 'market'; });
    const scope = new MailScope(parent as unknown as HTMLElement, new KeyLabels(), success);
    vi.stubGlobal('document', { createElement: (tag: string) => new CardElement(tag) });
    try {
      mail.stage = 'scope';
      sim.interactions.lookout = 'opal';
      scope.update(2, sim, lens, 'kb');
      mail.tracking = true;
      sim.interactions.lookout = 'kestrel';
      scope.update(2, sim, lens, 'kb');
      expect(parent.children).toHaveLength(0);
      sim.interactions.lookout = 'opal';
      scope.update(1, sim, lens, 'kb');
      const hint = parent.querySelector('strong')!;
      expect(hint.textContent).toContain('V');
      scope.update(1, sim, lens, 'pad');
      expect(hint.textContent).toContain('R3');
      lens.select(3);
      scope.update(1, sim, lens, 'pad');
      expect(hint.textContent).toContain('RB');
      lens.zoom(1);
      scope.update(0.8, sim, lens, 'kb');
      scope.hide(); // pause or leave before the trace fills
      scope.update(0.8, sim, lens, 'kb');
      expect(success).not.toHaveBeenCalled();
      scope.update(0.5, sim, lens, 'kb');
      scope.update(2, sim, lens, 'kb');
      expect(success).toHaveBeenCalledExactlyOnceWith(sim);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

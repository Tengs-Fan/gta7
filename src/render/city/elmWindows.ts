// Moving steel shutters and one test set on the repair bench. The two quads of a shutter live in the
// wall batch, the set in the same batch as the lit interiors. Neither needs another material or texture.
import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { CURB_H } from '../../world/constants';
import { ELM_POT } from '../../world/eastElm';
import { toWorld, type Frame } from '../../world/frame';
import type { Effects } from '../effects';
import type { GeoBuilder } from '../geo';

export const ELM_TILES = 768 * 2;
// The fourth row of the blade-sign column has no blade.
const STRIP = 448 * 3;
const SLATS = 237;
const SET = STRIP + SLATS + 4;
const SET_HEIGHT = 66;
const LINTEL = 3.43;
const RAIL = 0.074;

/** Rolled and closed heights of the shop, independent of frame rate or the direction the clock changes. */
export function shutterOpening(hours: number, kitchen: boolean): number {
  const from = kitchen ? 6 : 8, until = kitchen ? 23 : 18;
  return smoothstep(from - 0.075, from, hours) * (1 - smoothstep(until, until + 0.075, hours));
}

export function drawElmHardware(c: CanvasRenderingContext2D): void {
  c.save();
  c.translate(ELM_TILES, STRIP);
  c.fillStyle = '#22252a';
  c.fillRect(0, 0, 128, 448);
  // Ribbing with deep joints and thin worn aluminium on the outward lips.
  for (let y = 0; y < SLATS - 8; y += 8) {
    const h = c.createLinearGradient(0, y, 0, y + 8);
    h.addColorStop(0, '#282d32');
    h.addColorStop(0.29, '#565e63');
    h.addColorStop(0.67, '#737e81');
    h.addColorStop(0.77, '#abb0a6');
    h.addColorStop(1, '#41484b');
    c.fillStyle = h;
    c.fillRect(0, y, 128, 8);
  }
  const shadow = c.createLinearGradient(0, 0, 128, 0);
  shadow.addColorStop(0, '#0a121ccc');
  shadow.addColorStop(0.23, '#15233411');
  shadow.addColorStop(0.7, '#15233400');
  shadow.addColorStop(1, '#0a121caa');
  c.fillStyle = shadow;
  c.fillRect(0, 0, 128, SLATS - 7);
  c.fillStyle = '#cc8748';
  c.fillRect(0, SLATS - 6, 128, 3);
  // Three frames on the CRT. A live colour test, a pinched vertical hold and the dark convex screen.
  c.translate(0, SET - STRIP);
  for (const y of [0, SET_HEIGHT]) {
    const colors = ['#eee6cd', '#e7d118', '#24deeb', '#39bb40', '#e046c7', '#e23723', '#414dcc'];
    for (let i = 0; i < 7; i++) {
      c.fillStyle = colors[i]!;
      c.fillRect(i * 128 / 7, y + (y ? 20 : 1), 19, y ? 16 : 47);
      c.fillStyle = i % 2 ? '#080917' : colors[6 - i]!;
      c.fillRect(i * 128 / 7, y + (y ? 36 : 48), 19, y ? 5 : 15);
    }
    c.fillStyle = '#0000005a';
    for (let i = 0; i < SET_HEIGHT; i += 3) c.fillRect(0, y + i, 128, 1);
  }
  const glass = c.createLinearGradient(0, 132, 40, 196);
  glass.addColorStop(0, '#435459');
  glass.addColorStop(0.35, '#233033');
  glass.addColorStop(1, '#090c10');
  c.fillStyle = glass;
  c.fillRect(0, 132, 128, SET_HEIGHT);
  c.restore();
}

export interface ElmShutter { first: number; kitchen: boolean }

type RectUV = (x: number, y: number, w: number, h: number) => number[];

export function elmShutter(walls: GeoBuilder, uv: RectUV, w: number, kitchen: boolean): ElmShutter {
  const first = walls.vertexCount;
  const x = w - 0.11;
  const z = 0.147;
  walls.quad(-x, RAIL, z, x, RAIL, z, x, LINTEL, z, -x, LINTEL, z, uv(ELM_TILES, STRIP, 128, SLATS - 7));
  walls.quad(-x, 0, z + 0.02, x, 0, z + 0.02, x, RAIL, z + 0.02, -x, RAIL, z + 0.02, uv(ELM_TILES, STRIP + SLATS - 7, 128, 7));
  return { first, kitchen };
}

export function elmScreen(window: GeoBuilder, uv: RectUV, x: number): number {
  const first = window.vertexCount;
  window.quad(x - 0.18, 1.016, 0.706, x + 0.18, 1.016, 0.706, x + 0.18, 1.282, 0.706, x - 0.18, 1.282, 0.706, uv(ELM_TILES, SET, 128, SET_HEIGHT));
  return first;
}

export class ElmWindows {
  private readonly doors;
  private screen = -1;
  private readonly pot;

  constructor(walls: THREE.BufferGeometry, private readonly windows: THREE.BufferGeometry, private readonly lights: THREE.MeshStandardMaterial, private readonly signs: THREE.MeshStandardMaterial,
    shutters: ElmShutter[], private readonly set: number, private readonly height: number, kitchen?: Frame) {
    this.pot = kitchen && toWorld(kitchen, ELM_POT.x, ELM_POT.z);
    const pos = walls.getAttribute('position'), uv = walls.getAttribute('uv');
    this.doors = shutters.map(({ first, kitchen }) => {
      const low = uv.getY(first), high = uv.getY(first + 2);
      let last = -1;
      return (hours: number) => {
        const up = shutterOpening(hours, kitchen);
        if (up === last) return;
        last = up;
        // Wind the upper slats out of sight, preserving both their pitch and the thickness of the bottom rail.
        const step = (LINTEL - RAIL - 0.045) * up;
        for (const i of [0, 1]) {
          pos.setY(first + i, CURB_H + RAIL + step);
          uv.setY(first + 2 + i, high - (high - low) * step / (LINTEL - RAIL));
          pos.setY(first + 4 + i, CURB_H + step);
          pos.setY(first + 6 + i, CURB_H + RAIL + step);
        }
        pos.needsUpdate = uv.needsUpdate = true;
      };
    });
  }

  simmer(fx: Pick<Effects, 'vapour'>, dt: number, eye: THREE.Vector3): void {
    const p = this.pot;
    if (!p || (eye.x - p.x) ** 2 + (eye.z - p.z) ** 2 > 18 ** 2) return;
    fx.vapour(p.x - 0.066, CURB_H + ELM_POT.y, p.z + 0.01, dt, false);
    fx.vapour(p.x + 0.076, CURB_H + ELM_POT.y, p.z - 0.026, dt, false);
  }

  update(hours: number, night: number, time: number): void {
    this.lights.emissiveIntensity = 0.44 + 0.32 * night;
    this.signs.emissiveIntensity = 0.35 + 1.45 * night;
    for (const move of this.doors) move(hours);
    const channel = hours < 8 || hours >= 18 ? 2 : time % 5.4 < 0.48 ? 1 : 0;
    if (channel === this.screen || this.set < 0) return;
    this.screen = channel;
    const uv = this.windows.getAttribute('uv');
    const y = SET + SET_HEIGHT * channel;
    const height = this.height;
    for (const i of [0, 1]) {
      uv.setY(this.set + i, 1 - (y + SET_HEIGHT - 2) / height);
      uv.setY(this.set + 2 + i, 1 - (y + 2) / height);
    }
    uv.needsUpdate = true;
  }
}

// Moving steel shutters and one test set on the repair bench. The two quads of a shutter live in the
// wall batch, the set in the same batch as the lit interiors. Neither needs another material or texture.
import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { CURB_H } from '../../world/constants';
import { ELM_POT, elmDinner, KITCHEN_HOURS, REPAIRS } from '../../world/eastElm';
import { toWorld, type Frame } from '../../world/frame';
import type { Effects } from '../effects';
import type { BladeLights } from './elmBlades';
import type { GeoBuilder } from '../geo';
import { ROLLER_W, SUPPER_STRIP, supperTable, tramFrame, type coverBench, type RectUV } from './elmSupper';

export const ELM_TILES = 768 * 2;
// The fourth row of the blade-sign column has no blade.
const STRIP = 448 * 3;
const RAIL_HEIGHT = 10;
const SET = STRIP + RAIL_HEIGHT + 4;
const SET_HEIGHT = 66;
const LINTEL = 3.43;
const RAIL = 0.074;

/** Rolled and closed heights of the shop, independent of frame rate or the direction the clock changes. */
export function shutterOpening(hours: number, kitchen: boolean): number {
  const { from, until } = kitchen ? KITCHEN_HOURS : REPAIRS;
  return smoothstep(from - 0.075, from, hours) * (1 - smoothstep(until, until + 0.075, hours));
}

export function drawElmHardware(c: CanvasRenderingContext2D): void {
  c.save();
  c.translate(ELM_TILES, STRIP);
  c.fillStyle = '#22252a';
  c.fillRect(0, 0, 128, 448);
  c.fillStyle = '#cc8748';
  c.fillRect(0, 3, 128, 3);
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

export function elmShutter(walls: GeoBuilder, uv: RectUV, w: number, kitchen: boolean, mural: number): ElmShutter {
  const first = walls.vertexCount;
  const x = w - 0.11;
  const z = 0.147;
  walls.quad(-x, RAIL, z, x, RAIL, z, x, LINTEL, z, -x, LINTEL, z, uv(kitchen ? ROLLER_W : 0, mural, ROLLER_W, SUPPER_STRIP));
  walls.quad(-x, 0, z + 0.02, x, 0, z + 0.02, x, RAIL, z + 0.02, -x, RAIL, z + 0.02, uv(ELM_TILES, STRIP, 128, RAIL_HEIGHT));
  return { first, kitchen };
}

export function elmScreen(window: GeoBuilder, uv: RectUV, x: number): number {
  const first = window.vertexCount;
  window.quad(x - 0.18, 1.016, 0.706, x + 0.18, 1.016, 0.706, x + 0.18, 1.282, 0.706, x - 0.18, 1.282, 0.706, uv(ELM_TILES, SET, 128, SET_HEIGHT));
  return first;
}

interface Fittings {
  bulbs: BladeLights;
  lettering: THREE.BufferGeometry;
  walls: THREE.BufferGeometry;
  windows: THREE.BufferGeometry;
  lights: THREE.MeshStandardMaterial;
  signs: THREE.MeshStandardMaterial;
  shutters: ElmShutter[];
  set: number;
  mural: number;
  uv: RectUV;
  cover?: ReturnType<typeof coverBench>;
  kitchen?: Frame;
}

export class ElmWindows {
  private readonly doors;
  private readonly table;
  private readonly channels;
  private screen = -1;
  private readonly pot;

  constructor(private readonly shop: Fittings) {
    const { walls, shutters, cover, kitchen, mural } = shop;
    this.table = cover && supperTable(walls, cover);
    this.channels = [
      ...[0, 1, 2].map(i => shop.uv(ELM_TILES, SET + SET_HEIGHT * i, 128, SET_HEIGHT)),
      ...Array.from({ length: 6 }, (_, i) => shop.uv(...tramFrame(i, mural))),
    ];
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
    const { lights, signs, set, windows } = this.shop;
    lights.emissiveIntensity = 0.44 + 0.32 * night;
    signs.emissiveIntensity = 0.35 + 1.45 * night;
    this.shop.bulbs.update(this.shop.lettering.getAttribute('uv'), night, time);
    for (const move of this.doors) move(hours);
    this.table?.(hours);
    // Test bars while the shop is open. At supper the set picks up a local station.
    const channel = elmDinner(hours) ? 3 + Math.abs(Math.floor(time * 2.8) % 10 - 5) :
      hours < REPAIRS.from || hours >= REPAIRS.until ? 2 : time % 5.4 < 0.48 ? 1 : 0;
    if (channel === this.screen || set < 0) return;
    this.screen = channel;
    const uv = windows.getAttribute('uv');
    const frame = this.channels[channel]!;
    for (let i = 0; i < 4; i++) uv.setXY(set + i, frame[i * 2]!, frame[i * 2 + 1]!);
    uv.needsUpdate = true;
  }
}

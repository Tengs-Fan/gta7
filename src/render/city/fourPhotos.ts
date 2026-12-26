// Jo's notice and the photograph returned to the counter after the ride.
// All three prints and both wooden frames share one 1024 sheet, one material and at most one visible mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import type { Progress } from '../../sim/progress';
import { CURB_H } from '../../world/constants';
import { FOUR_OCLOCK_ID, NOODLES, noodlesOpen, NOTICE_X } from '../../world/country/lanternLane';
import { toWorld, type Frame } from '../../world/frame';
import { GeoBuilder, type RGB } from '../geo';
import { block, strut, texel } from '../setPieceModels';
import { bakedSheet, canvas } from '../textures/misc';
import { paintNotice, paintSisters } from './fourArt';

const SIZE = 1024, WHITE: RGB = [1, 1, 1];
function uv(x: number, y: number, w: number, h: number): number[] {
  const a = (x + 3) / SIZE, b = (x + w - 3) / SIZE, c = 1 - (y + h - 3) / SIZE, d = 1 - (y + 3) / SIZE;
  return [a, c, b, c, b, d, a, d];
}
const NOTICE = [uv(0, 0, 512, 682), uv(512, 0, 512, 682)];
const PHOTO = uv(0, 692, 432, 324), WOOD = uv(444, 694, 576, 126);
const [IRON, OAK, BRASS, CREAM, LENS] = [0, 1, 2, 3, 4].map(i => texel((504 + 113 * i) / SIZE, 1 - 916 / SIZE));

function prints(): THREE.DataTexture {
  const [sheet, c] = canvas(SIZE, SIZE);
  for (const found of [false, true]) {
    c.save();
    c.translate(found ? 512 : 0, 0);
    c.scale(2 / 3, 2 / 3);
    paintNotice(c, found);
    // The hood shades the lip, the lower corners catch less of the warm light.
    const shade = c.createRadialGradient(384, 222, 30, 384, 222, 865);
    shade.addColorStop(0, '#ffedc922');
    shade.addColorStop(0.62, '#4d2c1808');
    shade.addColorStop(1, '#4421094c');
    c.fillStyle = shade;
    c.fillRect(0, 0, 768, 1024);
    c.restore();
  }
  c.save();
  c.translate(0, 692);
  c.scale(0.5625, 0.5625);
  paintSisters(c);
  c.restore();

  const rng = new Rng(416);
  c.fillStyle = '#914d29';
  c.fillRect(444, 694, 576, 126);
  for (let i = 0; i < 478; i++) {
    c.fillStyle = i % 3 ? '#ffc06b24' : '#301d1041';
    c.fillRect(rng.range(444, 998), rng.range(694, 818), rng.range(6, 96), rng.range(0.6, 2));
  }
  ['#1b2e2b', '#502616', '#da9044', '#ffedc9', '#fff6d1'].forEach((color, i) => {
    c.fillStyle = color;
    c.fillRect(448 + 113 * i, 828, 113, 192);
  });
  return bakedSheet(sheet);
}

/** The first four vertices carry the print. The raised lip and the back stay in place. */
function frame(w: number, t: number, trim: number, image: number[]): GeoBuilder {
  const g = new GeoBuilder();
  const h = w / 2;
  g.quad(-h, 0, 0, h, 0, 0, h, t, 0, -h, t, 0, image);
  block(g, -h - trim, -trim, -trim * 1.9, h + trim, t + trim, -0.003, WHITE, WOOD);
  for (const s of [-1, 1]) {
    const x = s * (h + trim / 2);
    const y = s > 0 ? t : -trim;
    block(g, x - trim / 2, -trim, -0.008, x + trim / 2, t + trim, trim * 0.66, WHITE, OAK);
    block(g, -h, y, -0.008, h, y + trim, trim * 0.66, WHITE, WOOD);
    block(g, -h, y + trim * 0.66, trim * 0.66, h, y + trim * 0.89, trim * 0.8, WHITE, BRASS);
  }
  return g;
}

function notice(): THREE.BufferGeometry {
  const g = frame(0.95, 1.267, 0.034, NOTICE[0]!);
  // Brass reading lamp with two bent mounting arms and a deep green enamel shade.
  for (const s of [-1, 1]) {
    const x = s * 0.255;
    strut(g, [x, 1.28, -0.023], [x, 1.405, 0.11], 0.021, WHITE, BRASS);
    strut(g, [x, 1.405, 0.11], [x, 1.405, 0.245], 0.021, WHITE, BRASS);
  }
  block(g, -0.379, 1.35, 0.18, 0.379, 1.417, 0.289, WHITE, IRON);
  block(g, -0.385, 1.346, 0.283, 0.385, 1.362, 0.297, WHITE, BRASS);
  block(g, -0.36, 1.332, 0.187, 0.36, 1.35, 0.275, WHITE, LENS);
  for (const s of [-1, 1]) {
    const a = s * 0.369;
    block(g, a - 0.011, 1.337, 0.179, a + 0.011, 1.42, 0.293, WHITE, BRASS);
  }
  return g.build();
}

/** A cream mount and a folding strut, tipped back just enough to see it across the till. */
function keepsake(): THREE.BufferGeometry {
  const { x, y, z } = NOODLES.photo;
  const g = frame(0.432, 0.324, 0.019, PHOTO);
  for (const s of [-1, 1]) {
    const d = s > 0 ? 0.324 : -0.006;
    const a = s < 0 ? -0.222 : 0.216;
    block(g, -0.222, d, 0.012, 0.222, d + 0.006, 0.013, WHITE, CREAM);
    block(g, a, 0, 0.012, a + 0.006, 0.324, 0.013, WHITE, CREAM);
  }
  strut(g, [0, 0.167, -0.024], [0, 0.011, -0.138], 0.027, WHITE, OAK);
  const base = new GeoBuilder();
  block(base, -0.238, 0, -0.17, 0.238, 0.017, 0.035, WHITE, WOOD);
  const print = g.build().rotateX(-0.21).translate(0, 0.037, 0);
  const foot = base.build();
  const model = mergeGeometries([print, foot])!;
  print.dispose();
  foot.dispose();
  return model.rotateY(-Math.PI / 2).translate(x, y, z);
}

export class FourPhotos {
  readonly map = prints();
  private readonly material = new THREE.MeshStandardMaterial({
    map: this.map, emissiveMap: this.map, emissive: 0xffe7cb, emissiveIntensity: 0.15, roughness: 0.79,
  });
  readonly board: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly photo = new THREE.Mesh(keepsake(), this.material);
  private readonly at;
  private home = false;

  constructor(kitchen: Frame) {
    this.at = toWorld(kitchen, NOTICE_X, 0.244);
    const g = notice().rotateY(kitchen.rot).translate(this.at.x, CURB_H + 0.845, this.at.z);
    this.board = new THREE.Mesh(g, this.material);
    this.board.name = 'elm-kitchen-notice';
    this.photo.name = 'night-tide-photo';
    this.board.matrixAutoUpdate = this.photo.matrixAutoUpdate = false;
    this.board.visible = this.photo.visible = false;
  }

  update(progress: Progress, hours: number, night: number, cam: { x: number; z: number }): void {
    const { photo } = NOODLES;
    this.board.visible = (cam.x - this.at.x) ** 2 + (cam.z - this.at.z) ** 2 < 88 * 88;
    const atCounter = (cam.x - photo.x) ** 2 + (cam.z - photo.z) ** 2 < 36 * 36;
    this.photo.visible = false;
    if (!this.board.visible && !atCounter) return;
    const home = progress.hasDone(FOUR_OCLOCK_ID);
    this.photo.visible = home && atCounter && noodlesOpen(hours);
    this.material.emissiveIntensity = 0.29 + 0.4 * night;
    if (!this.board.visible || this.home === home) return;
    this.home = home;
    const attr = this.board.geometry.getAttribute('uv');
    const next = NOTICE[this.home ? 1 : 0]!;
    for (let i = 0; i < 4; i++) attr.setXY(i, next[2 * i]!, next[2 * i + 1]!);
    attr.needsUpdate = true;
  }
}

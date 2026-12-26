// Opal Crossing. One sheet for the trail's carved sign faces, enamel badges
// and the grain of the timber. The cedar and metal keep the ordinary wet finish.
import * as THREE from 'three';
import { lerp, TAU } from '../../core/math';
import { Rng } from '../../core/rng';
import { CROWN, CROWN_PEAK, crownGround, TALON_PEAK } from '../../world/country/crown';
import { OPAL_LOOKOUT } from '../../world/country/crownRoute';
import { BLAZE_HEIGHT, fallsSigns, POINTER, SIGN_ARROW, SIGN_DISTANCE, TRAIL_BOARD } from '../../world/country/fallsSigns';
import { bridgeLevel, FALLS_BRIDGE, FALLS_SPAN } from '../../world/country/fallsWalk';
import { GeoBuilder, type RGB } from '../geo';
import { bakedSheet, canvas } from '../textures/misc';
import type { CountryView } from './index';

type Ink = CanvasRenderingContext2D;
type Tile = readonly [x: number, y: number, w: number, h: number];
const W = 1024, H = 576;
const guide: Tile = [8, 8, 672, 304], crest: Tile = [704, 8, 304, 304];
const falls: Tile = [8, 328, 410, 124], lookout: Tile = [432, 328, 410, 124];
const mark: Tile = [858, 328, 78, 124], grain: Tile = [8, 468, 1008, 96];
const brass = '#ffc665', ivory = '#fff4d5', fir = '#103d38', pine = '#0c272b', red = '#e14723';

function shape(c: Ink, color: string, path: string): void {
  c.fillStyle = color;
  c.fill(new Path2D(path));
}

function disc(c: Ink, x: number, y: number, radius: number, color: string): void {
  c.beginPath(); c.arc(x, y, radius, 0, TAU);
  c.fillStyle = color; c.fill();
}

// West across Opal Lake. Take a section through both real summits, from
// Talon on the left to Crown on the right, and cut the snow out of it.
function badge(c: Ink): void {
  for (const [r, color] of [[152, pine], [146, brass], [139, pine], [132, '#317e88']] as const) disc(c, 152, 152, r, color);
  c.save(); c.clip();
  disc(c, 152, 105, 107, '#7fbbc0');
  disc(c, 152, 105, 78, '#ffbf5b');
  for (let i = 0; i < 24; i++) {
    c.save(); c.translate(152, 105); c.rotate(TAU * i / 24);
    shape(c, ivory, 'M-3,-48 L0,-73 L3,-48 Z'); c.restore();
  }
  disc(c, 152, 105, 42, '#fff4bd');
  const ridge = new Path2D('M0,200');
  for (let i = 0; i <= 72; i++) {
    const u = (i - 14) / 44;
    const x = lerp(TALON_PEAK.x, CROWN_PEAK.x, u), z = lerp(TALON_PEAK.z, CROWN_PEAK.z, u);
    ridge.lineTo(32 + i * (10 / 3), 183 - 0.48 * crownGround(x, z));
  }
  ridge.lineTo(304, 200);
  c.fillStyle = ivory; c.fill(ridge);
  c.save(); c.clip(ridge);
  shape(c, '#4192a6', 'M0,108 L51,140 L79,69 L78,98 L93,89 L103,117 L118,120 L145,137 L177,128 L194,125 L225,60 L222,90 L230,78 L244,116 L251,107 L304,124 V211 H0 Z');
  shape(c, '#19546a', 'M0,145 L37,140 L68,103 L63,126 L88,106 L111,143 L140,132 L174,153 L209,106 L204,126 L234,98 L272,145 L304,118 V216 H0 Z');
  c.restore();
  c.fillStyle = '#119799'; c.fillRect(8, 183, 290, 120);
  shape(c, '#95e0cd', 'M75,189 L202,186 L214,191 Z M135,232 L215,225 L175,233 Z M97,251 L140,244 L161,247 Z');
  shape(c, ivory, 'M109,221 L175,215 L189,220 Z M141,241 L194,236 L176,242 Z M138,264 L155,259 L168,261 Z');
  shape(c, pine, 'M0,130 L38,172 L73,183 L98,228 L65,233 L117,281 H0 Z M304,150 L241,188 L221,211 L242,214 L182,274 H304 Z');

  // The dipping span, its two pennants and the sun reflected below.
  const deck = new Path2D();
  for (let j = 0; j <= 16; j++) {
    const y = 195 + (bridgeLevel(0) - bridgeLevel(FALLS_SPAN * j / 16)) * 2;
    deck.lineTo(69 + j * 10.375, y);
    if (j > 0 && j < 16) {
      const top = 140 + 46 * (1 - ((j - 8) / 8) ** 2);
      c.fillStyle = pine; c.fillRect(68 + j * 10.375, top, 2.5, y - top);
    }
  }
  c.lineWidth = 6; c.strokeStyle = pine; c.stroke(deck);
  const cable = new Path2D('M32,178 L69,140 Q152,232 235,140 L272,178');
  c.lineWidth = 7; c.stroke(cable);
  c.lineWidth = 3; c.strokeStyle = brass; c.stroke(cable);
  for (const x of [69, 235]) {
    c.fillStyle = pine; c.fillRect(x - 6, 119, 12, 87);
    c.fillStyle = '#ff8d36'; c.fillRect(x - 4, 135, 6, 64);
    c.save(); c.translate(x, 106);
    shape(c, red, 'M-4,0 L29,7 L-4,15 Z'); c.restore();
  }
  c.restore();
}

// Pale cut lettering with the dark upper edge of the groove.
function label(c: Ink, text: string, x: number, y: number, size: number, w: number, color = ivory): void {
  c.save(); c.translate(x, y);
  c.font = 'bold ' + size + 'px Arial, sans-serif';
  c.scale(w / c.measureText(text).width, 1);
  c.textBaseline = 'middle';
  c.fillStyle = '#081d1c'; c.fillText(text, 1, -3);
  c.fillStyle = color; c.fillText(text, 0, 0);
  c.restore();
}

function arrow(c: Ink, x: number, y: number, angle: number, k = 1): void {
  c.save(); c.translate(x, y); c.rotate(angle); c.scale(k, k);
  shape(c, brass, 'M0,-41 L37,-5 L25,7 L9,-9 V37 H-9 V-9 L-25,7 L-37,-5 Z');
  c.restore();
}

function board(c: Ink): void {
  label(c, CROWN.toUpperCase(), 94, 40, 36, 230, brass);
  label(c, 'FOOT TRAIL', 427, 40, 36, 202, brass);
  c.fillStyle = brass; c.fillRect(347, 35, 56, 4);
  disc(c, 53, 24, 6, ivory);
  shape(c, ivory, 'M48,31 L56,31 L63,40 H73 V46 H61 L55,40 L53,47 L62,51 L66,65 H59 L56,55 L48,53 L36,67 L30,63 L41,47 Z M36,27 L45,29 L39,44 L30,42 Z M71,35 H74 L77,67 H74 Z');
  c.fillStyle = '#99ae8a'; c.fillRect(22, 74, 628, 2);
  for (const [i, text] of [FALLS_BRIDGE, 'Opal Falls'].entries()) {
    const y = 136 + i * 102;
    arrow(c, 61, y, SIGN_ARROW.board, 0.92);
    label(c, text.toUpperCase(), 116, y, 74, i ? 299 : 385);
    label(c, i ? SIGN_DISTANCE.falls : SIGN_DISTANCE.bridge, i ? 511 : 538, y + 1, 57, i ? 134 : 107);
  }
}

function pointer(c: Ink, back: boolean): void {
  label(c, back ? OPAL_LOOKOUT.name.toUpperCase() : 'OPAL FALLS', 21, 64, 53, back ? 213 : 201);
  label(c, back ? SIGN_DISTANCE.lookout : SIGN_DISTANCE.bend, back ? 244 : 249, 65, 45, back ? 78 : 68, brass);
  arrow(c, 363, 62, back ? SIGN_ARROW.lookout : SIGN_ARROW.falls, 0.78);
}

function sheet(): HTMLCanvasElement {
  const [out, c] = canvas(W, H);
  const rng = new Rng(754123);
  c.fillStyle = fir; c.fillRect(0, 0, W, H);
  const panel = ([x, y, w, h]: Tile, draw: () => void) => {
    c.save(); c.translate(x, y);
    const paint = c.createLinearGradient(0, 0, 0, h);
    paint.addColorStop(0, '#092927'); paint.addColorStop(0.28, '#185048'); paint.addColorStop(1, '#0e332e');
    c.fillStyle = paint; c.fillRect(0, 0, w, h);
    for (let i = 0; i < h; i++) {
      c.fillStyle = rng.chance(0.5) ? '#ffd6910b' : '#00000010';
      c.fillRect(rng.range(0, w * 0.88), rng.range(0, h - 1), rng.range(16, w * 0.12), 1.7);
    }
    c.strokeStyle = '#daa558'; c.lineWidth = 3; c.strokeRect(7, 7, w - 14, h - 14);
    draw(); c.restore();
  };
  panel(guide, () => board(c));
  panel(falls, () => pointer(c, false));
  panel(lookout, () => pointer(c, true));
  c.save(); c.translate(crest[0], crest[1]); badge(c); c.restore();
  c.save(); c.translate(mark[0], mark[1]);
  c.fillStyle = red; c.fillRect(-6, -6, 90, 136);
  shape(c, ivory, 'M7,67 L28,34 L40,47 L52,24 L73,67 L51,49 L42,65 L29,54 Z M10,76 H68 L39,95 Z');
  c.restore();
  c.fillStyle = '#ffffff'; c.fillRect(944, 320, 80, 136);
  // Flat sawn cedar. Reuse the long grain along the rails and up the posts.
  c.save(); c.translate(grain[0], grain[1]);
  const b = c.createLinearGradient(0, 0, 0, grain[3]);
  b.addColorStop(0, '#a55934'); b.addColorStop(0.29, '#ce8b58'); b.addColorStop(0.82, '#ae683c'); b.addColorStop(1, '#93502b');
  c.fillStyle = b; c.fillRect(-8, -8, W, 116);
  for (let i = 0; i < 315; i++) {
    const x = rng.range(-240, 988), y = rng.range(-2, 100), w = rng.range(24, 374);
    const bow = rng.range(-6, 6);
    c.strokeStyle = rng.chance(0.54) ? '#421d0c40' : '#fff2c43e';
    c.lineWidth = rng.range(0.65, 2.6);
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 0.53 * w, y + bow, x + w, y + 0.42 * bow); c.stroke();
  }
  for (const [x, y] of [[182, 64], [601, 27], [827, 76]]) for (const r of [14, 9, 5]) {
    c.strokeStyle = '#46241178'; c.lineWidth = r === 5 ? 4 : 1.6;
    c.beginPath(); c.ellipse(x, y, r * 2, r, -0.034, 0, TAU); c.stroke();
  }
  c.restore();
  return out;
}

const zinc: RGB = [0.46, 0.49, 0.47], bronze: RGB = [0.44, 0.225, 0.075];
const iron: RGB = [0.055, 0.073, 0.078], patina: RGB = [0.046, 0.162, 0.14];
const ochre: RGB = [0.69, 0.081, 0.019];

function uv([x, y, w, h]: Tile, upright = false): number[] {
  const l = x / W, r = (x + w) / W, t = 1 - y / H, b = 1 - (y + h) / H;
  return upright ? [l, t, l, b, r, b, r, t] : [l, b, r, b, r, t, l, t];
}

const along = uv(grain), post = uv(grain, true), plain = uv([964, 340, 34, 76]);

// Leave the tint unset for cedar, with its grain along the longest edge.
function block(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, tint?: RGB, cut = along): void {
  const l = x - w / 2, r = x + w / 2, a = y - h / 2, b = y + h / 2, u = z - d / 2, v = z + d / 2;
  const end = tint ? plain : cut, side = tint ? plain : post;
  const face = h > w ? side : end;
  g.quad(l,a,v, r,a,v, r,b,v, l,b,v, face, tint);
  g.quad(r,a,u, l,a,u, l,b,u, r,b,u, face, tint);
  g.quad(l,a,u, l,a,v, l,b,v, l,b,u, side, tint);
  g.quad(r,a,v, r,a,u, r,b,u, r,b,v, side, tint);
  g.quad(l,b,v, r,b,v, r,b,u, l,b,u, end, tint);
  g.quad(l,a,u, r,a,u, r,a,v, l,a,v, end, tint);
}

function plate(g: GeoBuilder, tile: Tile, x: number, y: number, z: number, w: number, h: number): void {
  const a = (z > 0 ? w : -w) / 2;
  g.quad(x-a,y-h/2,z, x+a,y-h/2,z, x+a,y+h/2,z, x-a,y+h/2,z, uv(tile));
}

// The bolted circular badge has a bevel of cast bronze standing off the planks.
function medallion(g: GeoBuilder, ink: GeoBuilder, y: number): void {
  const x = -1.015, z = 0.203, r = 0.447, u = (crest[0] + 152) / W, v = 1 - (crest[1] + 152) / H;
  for (let i = 0; i < 28; i++) {
    const a = i * TAU / 28, b = (i + 1) * TAU / 28;
    const c = Math.cos(a), s = Math.sin(a), p = Math.cos(b), q = Math.sin(b);
    ink.tri(x,y,z, x+r*c,y+r*s,z, x+r*p,y+r*q,z,
      [u,v, u+152*c/W,v+152*s/H, u+152*p/W,v+152*q/H]);
    const rim = r + 0.022;
    g.quad(x+rim*c,y+rim*s,0.139, x+rim*p,y+rim*q,0.139, x+r*p,y+r*q,z, x+r*c,y+r*s,z, plain, bronze);
  }
}

function boardStand(g: GeoBuilder, ink: GeoBuilder, y: number, kind: 'board' | 'falls' | 'lookout'): void {
  const main = kind === 'board';
  const { half, bottom, top, feet, timber: w, cap } = main ? TRAIL_BOARD : POINTER;
  const width = 2 * half, mid = y + (bottom + top) / 2, count = main ? 3 : 2;
  const pitch = (top - bottom) / count, d = main ? 0.14 : 0.1;
  for (const x of feet) {
    block(g, x, y + (top - 0.55) / 2, -w / 2, w, top + 0.55, w);
    block(g, x, y + 0.1, -w / 2, w + 0.025, 0.25, w + 0.025, iron);
    block(g, x, y + bottom - 0.17, -w / 2, w + 0.016, 0.073, w + 0.016, main ? patina : ochre);
    block(g, x, y + bottom - 0.17, 0.016, 0.042, 0.042, 0.024, zinc);
    for (const k of [bottom + 0.115, top - 0.115]) {
      block(g, x, y + k, -w / 2, w + 0.014, 0.081, w + 0.014, iron);
      block(g, x, y + k, -w - 0.02, 0.046, 0.046, 0.034, zinc);
    }
  }
  // Stagger the cuts so the same knots don't stack up on the back.
  for (let i = 0; i < count; i++) {
    const cut = uv([grain[0] + 93 * i, grain[1], grain[2] - 192, grain[3]]);
    block(g, 0, y + bottom + (i + 0.5) * pitch, d / 2, width, pitch - 0.008, d, undefined, cut);
  }
  // A folded copper rain cap, with a turned-down lip over either edge.
  const z = (cap.minZ + cap.maxZ) / 2, length = cap.maxX - cap.minX, depth = cap.maxZ - cap.minZ;
  block(g, 0, y + top + 0.035, z, length - 0.022, 0.08, depth - 0.072);
  block(g, 0, y + top + 0.082, z, length, 0.034, depth - 0.04, patina);
  for (const edge of [cap.minZ + 0.011, cap.maxZ - 0.011]) block(g, 0, y + top + 0.077, edge, length, 0.042, 0.021, bronze);
  const tx = main ? 0.47 : 0, tw = main ? 1.954 : 1.636, th = main ? 0.913 : 0.486;
  block(g, tx, mid, d + 0.013, tw + 0.042, th + 0.042, 0.034, iron);
  plate(ink, main ? guide : kind === 'falls' ? falls : lookout, tx, mid, d + 0.034, tw, th);
  for (const sign of [-1, 1]) for (const h of [-1, 1]) {
    const x = sign * (half - 0.045);
    block(g, x, mid + 0.37 * h * (top - bottom), d + 0.008, 0.05, 0.05, 0.022, bronze);
    block(g, x, mid + 0.37 * h * (top - bottom), d + 0.024, 0.027, 0.027, 0.018, zinc);
  }
  if (main) medallion(g, ink, mid);
}

function blaze(g: GeoBuilder, ink: GeoBuilder, y: number): void {
  const top = y + BLAZE_HEIGHT;
  block(g, 0, (top + y - 0.4) / 2, 0, 0.18, BLAZE_HEIGHT + 0.4, 0.18);
  block(g, 0, top - 0.025, 0, 0.204, 0.053, 0.204, patina);
  block(g, 0, top - 0.055, 0, 0.193, 0.016, 0.193, bronze);
  block(g, 0, top - 0.418, 0, 0.187, 0.085, 0.187, ochre);
  for (const sign of [-1, 1]) {
    block(g, 0, top - 0.215, sign * 0.094, 0.165, 0.254, 0.012, iron);
    plate(ink, mark, 0, top - 0.215, sign * 0.104, 0.148, 0.235);
  }
}

export function fallsSignGeometry() {
  const body = new GeoBuilder(true), faces = new GeoBuilder();
  for (const { kind, frame, y } of fallsSigns()) {
    if (kind === 'blaze') blaze(body, faces, y);
    else boardStand(body, faces, y, kind);
    body.stand(frame); faces.stand(frame);
  }
  return { body: body.build(), faces: faces.build() };
}

export function buildFallsSigns(view: CountryView): (night: number) => void {
  const { body, faces } = fallsSignGeometry();
  const map = bakedSheet(sheet());
  view.city.kitTextures.push(map);
  const timber = view.city.wet.patch(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.78 }));
  const ink = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.74 });
  view.add(body, timber, { name: 'opal-cedar', shadow: true, split: false });
  view.add(faces, ink, { name: 'opal-trail-signs', split: false });
  return night => { ink.emissiveIntensity = 0.075 + 0.32 * night; };
}

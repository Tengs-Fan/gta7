// Procedurally generated canvas textures: text signs and billboards.

import * as THREE from 'three';
import { canvas, toTexture } from './misc';

/** The buildings' name signs on one texture: slots of 1024 x 192, two to a row. */
const SIGN_SHEET = { w: 2048, h: 2048, slotW: 1024, slotH: 192 };
/** A name sign's height to its width. */
export const SIGN_ASPECT = SIGN_SHEET.slotH / SIGN_SHEET.slotW;

/** Where the sign in slot `i` is on the signs texture (u0, v0, u1, v1). */
export function signUv(i: number): [number, number, number, number] {
  const x = (i % 2) * SIGN_SHEET.slotW;
  const y = Math.floor(i / 2) * SIGN_SHEET.slotH;
  if (y + SIGN_SHEET.slotH > SIGN_SHEET.h) throw new Error(`no room for sign ${i} on the signs texture`);
  return [(x + 2) / SIGN_SHEET.w, 1 - (y + SIGN_SHEET.slotH - 2) / SIGN_SHEET.h, (x + SIGN_SHEET.slotW - 2) / SIGN_SHEET.w, 1 - (y + 2) / SIGN_SHEET.h];
}

/** A name's letters, cut out: white in their shape, clear round them (raised letters, city/buildings.ts), on a sign's proportions. */
export function letterTexture(text: string): THREE.Texture {
  const [c, ctx] = canvas(2048, 384);
  ctx.clearRect(0, 0, 2048, 384);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '22px';
  let size = 220;
  do ctx.font = `700 ${(size -= 6)}px "Times New Roman", "Liberation Serif", Tinos, serif`;
  while (ctx.measureText(text).width > 1900 && size > 60);
  ctx.fillText(text, 1024, 200);
  return toTexture(c, true, false);
}

/** The signs' texture: each name in its colour in a lit frame on a dark board (e.g. "HOSPITAL"), in slot order. */
export function signsTexture(signs: ReadonlyArray<{ text: string; color: string }>): THREE.Texture {
  const [c, ctx] = canvas(SIGN_SHEET.w, SIGN_SHEET.h);
  signs.forEach((s, i) => {
    ctx.save();
    ctx.translate((i % 2) * SIGN_SHEET.slotW, Math.floor(i / 2) * SIGN_SHEET.slotH);
    ctx.fillStyle = '#0a0a0e';
    ctx.fillRect(0, 0, 1024, 192);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 1008, 176);
    ctx.font = '700 112px Anton, Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = s.color;
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 18;
    let size = 112;
    while (ctx.measureText(s.text).width > 940 && size > 40) {
      size -= 6;
      ctx.font = `700 ${size}px Anton, Impact, "Arial Black", sans-serif`;
    }
    ctx.fillText(s.text, 512, 100);
    ctx.restore();
  });
  return toTexture(c, true, false);
}

interface Ad {
  title: string;
  tag: string;
  bg: [string, string];
  fg: string;
}

const ADS: Ad[] = [
  { title: 'FIZZ-O', tag: 'The taste of bad decisions', bg: ['#ff3d6e', '#ffb03b'], fg: '#ffffff' },
  { title: 'AZURA AIR', tag: 'Fly away from your problems', bg: ['#1b6ff2', '#62d6ff'], fg: '#ffffff' },
  { title: 'SIZZLE BURGER', tag: 'Now with 40% more grease', bg: ['#ffcc00', '#ff6a00'], fg: '#3b1d00' },
  { title: 'NEON NIGHTS', tag: 'Casino & Resort · Ocean Beach', bg: ['#2b0a4f', '#c03ad9'], fg: '#7cf6ff' },
  { title: 'VOX MOBILE', tag: 'Hear everyone. Always.', bg: ['#0f2027', '#2c5364'], fg: '#a6ffcb' },
  { title: 'TURBO LUBE', tag: 'Go faster. Legally, mostly.', bg: ['#111111', '#444444'], fg: '#ff4040' },
];

/** The big billboards' ads on one texture, 1024 x 512 each, two to a row, so every board of the map draws in one batch. */
export function adsTexture(): THREE.Texture {
  const [c, ctx] = canvas(2048, 512 * Math.ceil(ADS.length / 2));
  ADS.forEach((ad, i) => {
    ctx.save();
    ctx.translate((i % 2) * 1024, Math.floor(i / 2) * 512);
    ctx.beginPath();
    ctx.rect(0, 0, 1024, 512);
    ctx.clip();
    drawAd(ctx, ad);
    ctx.restore();
  });
  return toTexture(c, true, false);
}

/** Where ad `index` is on the ads' texture (u0, v0, u1, v1). */
export function adUv(index: number): [number, number, number, number] {
  const i = index % ADS.length;
  const h = 512 * Math.ceil(ADS.length / 2);
  const x = (i % 2) * 1024;
  const y = Math.floor(i / 2) * 512;
  return [(x + 2) / 2048, 1 - (y + 510) / h, (x + 1022) / 2048, 1 - (y + 2) / h];
}

/** Paints an ad over the 1024 x 512 units at the context's origin. */
function drawAd(ctx: CanvasRenderingContext2D, ad: Ad): void {
  const g = ctx.createLinearGradient(0, 0, 1024, 512);
  g.addColorStop(0, ad.bg[0]);
  g.addColorStop(1, ad.bg[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);
  ctx.globalAlpha = 0.12;
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(80 * i, 512 - ((i * 97) % 400), 40 + ((i * 37) % 80), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = ad.fg;
  ctx.textAlign = 'center';
  ctx.font = '700 150px Anton, Impact, "Arial Black", sans-serif';
  ctx.fillText(ad.title, 512, 260, 960);
  ctx.font = '600 52px Rajdhani, "Arial Narrow", sans-serif';
  ctx.fillText(ad.tag, 512, 360, 960);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 1012, 500);
}

/** The ads only the rooftop billboards of the city's own blocks carry (rooftops.ts), beside ADS. */
const ROOF_ADS: Ad[] = [
  { title: 'KELP & CO', tag: 'Seafood, more or less', bg: ['#0d4f4a', '#38c7a5'], fg: '#f6ffe8' },
  { title: 'MOTEL ZZZ', tag: 'You will sleep eventually', bg: ['#1d1a4b', '#6a5be0'], fg: '#ffe27a' },
  { title: 'GRAND PLANK', tag: 'Furniture. Assembly not included', bg: ['#e9dcc0', '#c79a5b'], fg: '#4a2412' },
  { title: 'RADIO 98.6', tag: 'Slightly feverish hits', bg: ['#b3202c', '#ff7b54'], fg: '#fff3d6' },
  { title: 'BRISK BANK', tag: 'Your money, briefly', bg: ['#e8eef2', '#9fb8c8'], fg: '#12324a' },
  { title: 'PALM VALET', tag: 'We will find your car', bg: ['#0a7d6c', '#f2c14e'], fg: '#fffdf2' },
];

/** The prints texture: every ad, 512 x 256, four to a row. */
const PRINTS = { w: 2048, h: 768, adW: 512, adH: 256 };
export const PRINT_ADS = ADS.length + ROOF_ADS.length;

/** Where ad `i` is on the prints texture (u0, v0, u1, v1). */
export function printAdUv(i: number): [number, number, number, number] {
  const k = i % PRINT_ADS;
  const x = (k % 4) * PRINTS.adW;
  const y = Math.floor(k / 4) * PRINTS.adH;
  return [(x + 2) / PRINTS.w, 1 - (y + PRINTS.adH - 2) / PRINTS.h, (x + PRINTS.adW - 2) / PRINTS.w, 1 - (y + 2) / PRINTS.h];
}

/** The rooftop billboards' ads on one texture, so they all draw in one batch. */
export function printsTexture(): THREE.Texture {
  const [c, ctx] = canvas(PRINTS.w, PRINTS.h);
  [...ADS, ...ROOF_ADS].forEach((ad, i) => {
    ctx.save();
    ctx.translate((i % 4) * PRINTS.adW, Math.floor(i / 4) * PRINTS.adH);
    ctx.beginPath();
    ctx.rect(0, 0, PRINTS.adW, PRINTS.adH);
    ctx.clip();
    ctx.scale(PRINTS.adW / 1024, PRINTS.adH / 512);
    drawAd(ctx, ad);
    ctx.restore();
  });
  return toTexture(c, true, false);
}

/** The names the beach front's hotels carry on their roofs, and the colour of their letters. */
export const ROOF_NAMES = ['CORALINA', 'THE SANDBAR', 'PELICAN ARMS', 'SUNDOWNER', 'EL FARO', 'BLUE HERON', 'CASA BRISA', 'SALT HOUSE', 'THE PARASOL', 'HOTEL MAREA', 'FLAMINGO COURT', 'THE LANAI'] as const;
const ROOF_INKS = ['#e8402f', '#f4f1e8', '#1f9aa6', '#f0a62a', '#f4f1e8', '#3f79d0'];

/** Where a hotel's name is on the roof names' texture. */
export function roofNameUv(name: string): [number, number, number, number] {
  const i = ROOF_NAMES.indexOf(name as (typeof ROOF_NAMES)[number]);
  return [0, 1 - (i + 1) / 16, 1, 1 - i / 16];
}

/** The hotels' roof names: letters standing alone, clear between them, each name in a slot of 1024 x 128. */
export function roofNamesTexture(): THREE.Texture {
  const [c, ctx] = canvas(1024, 2048);
  ctx.clearRect(0, 0, 1024, 2048);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ROOF_NAMES.forEach((name, i) => {
    ctx.fillStyle = ROOF_INKS[i % ROOF_INKS.length]!;
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '10px';
    let size = 122;
    do ctx.font = `700 ${(size -= 4)}px Anton, Impact, "Arial Black", sans-serif`;
    while (ctx.measureText(name).width > 1000);
    ctx.fillText(name, 512, i * 128 + 66);
  });
  return toTexture(c, true, false);
}

/** The old advertisements on the brick (city/ghostSigns.ts), a line of small, one of large and one of small letters each. */
export const GHOST_SIGNS = [
  ['CLEAN AS THE BAY', 'PALMETTO', 'LAUNDRY SOAP · 5 CENTS'],
  ['DRINK', 'AZURA TEA', 'WARMS THE LAKE WIND'],
] as const;

/** They stand over one another, white where paint is left, clear between the bricks and where the weather took it. */
export function ghostSignTexture(): THREE.Texture {
  const [w, h] = [1536, 1024];
  const [c, ctx] = canvas(w, h * GHOST_SIGNS.length);
  const fit = (text: string, y: number, most: number, wide: number) => {
    let size = most;
    do ctx.font = `700 ${(size -= 4)}px "Times New Roman", "Liberation Serif", Tinos, serif`;
    while (ctx.measureText(text).width > wide && size > 40);
    ctx.fillText(text, w / 2, y);
  };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  GHOST_SIGNS.forEach(([over, name, under], i) => {
    ctx.save();
    ctx.translate(0, i * h);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.fillRect(20, 20, w - 40, h - 40);
    ctx.strokeStyle = ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 14;
    ctx.strokeRect(48, 48, w - 96, h - 96);
    fit(over, 220, 170, w - 360);
    fit(name, 520, 380, w - 220);
    fit(under, 815, 150, w - 280);
    // Weather: runs down the wall and patches, more of them towards the foot.
    ctx.globalCompositeOperation = 'destination-out';
    let r = 0x2f6b + i * 7919;
    const next = () => (r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let k = 0; k < 2600; k++) {
      ctx.fillStyle = `rgba(0,0,0,${(0.08 + 0.3 * next()).toFixed(2)})`;
      ctx.fillRect(next() * w, h * Math.sqrt(next()) - 60, 3 + 26 * next() ** 3, 14 + 150 * next() ** 2);
    }
    // The joints between the bricks: 13 courses and 4.5 bricks to the metre.
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    for (let y = 0; y < h; y += h / 57) ctx.fillRect(0, y, w, 4);
    ctx.restore();
  });
  return toTexture(c, true, false);
}

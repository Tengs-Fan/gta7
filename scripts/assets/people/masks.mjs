// What each texel of a person's atlas is, kept in its alpha: skin, hair (in the head's cell), the top or the trousers, or
// something else (shoes, a belt, eyes, a helmet). The game dyes clothes and hair and darkens skin by it
// (src/render/people/cloth.ts, skin.ts). What is over a half is opaque; the hair's cards keep their own alpha.
import { readFileSync } from 'node:fs';

export const CODE = { skin: 255, top: 212, hair: 212, other: 170, legs: 128 };
/** The cells of the atlas (export.py), in pixels from the top left. */
const W = 2048, H = 1024;
const inBody = (x) => x < 1024;
const inHead = (x, y) => x >= 1024 && x < 1792 && y >= 256;
const lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** How far `c` is from the colour `key` whatever the light on it (the sine of the angle between them). */
export const off = (c, key) => {
  const k = (c[0] * key[0] + c[1] * key[1] + c[2] * key[2]) / (key[0] ** 2 + key[1] ** 2 + key[2] ** 2);
  return Math.hypot(c[0] - key[0] * k, c[1] - key[1] * k, c[2] - key[2] * k) / (Math.hypot(...c) + 0.03);
};
const mean = (list) => list.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]).map((v) => v / Math.max(1, list.length));
const median = (list) => { const s = [...list].sort((a, b) => lum(a) - lum(b)); return mean(s.slice(Math.floor(s.length * 0.35), Math.ceil(s.length * 0.65))); };

// The bones by what they carry (export.py, ALL).
const PART = new Uint8Array(80).fill(5);
const [TOP, LEGS, HIPS, HAND, FOOT, FACE, EYES] = [1, 2, 3, 4, 6, 5, 7];
for (const b of [1, 2, 3, 6, 7, 8, 10, 11, 12]) PART[b] = TOP;
for (const b of [14, 15, 18, 19]) PART[b] = LEGS;
PART[0] = HIPS;
for (const b of [9, 13]) PART[b] = HAND;
for (let b = 39; b < 69; b++) PART[b] = HAND;
for (const b of [16, 17, 20, 21]) PART[b] = FOOT;
PART[22] = PART[23] = EYES;

/** Blurs a mask (0..1) by a box of `r` texels, twice. */
function soften(m, r) {
  const t = new Float32Array(m.length);
  const run = (a, b, n, lines, step, next) => {
    for (let l = 0; l < lines; l++) {
      let sum = 0;
      const o = l * next;
      for (let i = -r; i <= r; i++) sum += a[o + Math.min(n - 1, Math.max(0, i)) * step];
      for (let i = 0; i < n; i++) {
        b[o + i * step] = sum / (2 * r + 1);
        sum += a[o + Math.min(n - 1, i + r + 1) * step] - a[o + Math.max(0, i - r) * step];
      }
    }
  };
  for (let n = 0; n < 2; n++) { run(m, t, W, H, 1, W); run(t, m, H, W, W, 1); }
  return m;
}

/**
 * Writes the classes of `name`'s atlas (RGBA bytes) into its alpha and returns his colours for the game: the means of skin,
 * hair, top and trousers. `how` says what of his clothes is dyed (dress.json): `top` and `legs` a colour and how far off it a texel may be, or only how far
 * off the garment's commonest, or 'all' of it (its pattern kept in tones of the new colour), or none; `bare` with 0 for
 * what is covered of him; `hair` 0 for none that shows, 'own' for hair that is never dyed; `hat` for one that is not
 * to be taken for hair; `beard` with 1 for whoever has one.
 */
export function mask(rgba, raw, n, how) {
  const f = (o, size) => raw.subarray(o * n, (o + size) * n);
  const [pos, uv, bone, weight] = [f(0, 3), f(6, 2), f(8, 4), f(12, 4)];
  const part = new Uint8Array(W * H);
  const high = new Float32Array(W * H);
  const ahead = new Float32Array(W * H);
  const aside = new Float32Array(W * H);
  const piece = new Int32Array(W * H);
  const main = (v) => { let m = 0; for (let k = 1; k < 4; k++) if (weight[v * 4 + k] > weight[v * 4 + m]) m = k; return bone[v * 4 + m]; };
  // (What the head moves of the clothes' half of the atlas is a hood or a collar.)
  const partAt = (v) => { const b = main(v); return (b === 4 || b === 5) && uv[v * 2] < 0.5 ? TOP : PART[b]; };
  const eyes = [[], []];
  // The pieces the clothes were cut into: a jacket's skirts hang on the thighs, and are the jacket's all the same.
  const near = new Map();
  const up1 = Int32Array.from({ length: n }, (_, v) => { const key = `${Math.round(uv[v * 2] * 8192)},${Math.round(uv[v * 2 + 1] * 8192)}`; const had = near.get(key); if (had === undefined) near.set(key, v); return had ?? v; });
  const root = (v) => { while (up1[v] !== v) v = up1[v] = up1[up1[v]]; return v; };
  for (let t = 0; t < n; t += 3) { up1[root(t + 1)] = root(t); up1[root(t + 2)] = root(t); }
  const pieces = new Map();
  for (let t = 0; t < n; t += 3) {
    const k = partAt(t);
    if (k !== TOP && k !== LEGS && k !== HIPS && k !== FOOT) continue;
    const u = (i) => uv[(t + i) * 2];
    const v = (i) => uv[(t + i) * 2 + 1];
    const area = Math.abs((u(1) - u(0)) * (v(2) - v(0)) - (u(2) - u(0)) * (v(1) - v(0)));
    const sum = pieces.get(root(t)) ?? pieces.set(root(t), [0, 0, 0]).get(root(t));
    if (k === TOP) sum[0] += area;
    else if (k === LEGS) sum[1] += area;
    else if (k === FOOT) sum[2] += area;
  }
  const pieceOf = (t) => { const sum = pieces.get(root(t)); return !sum || sum[2] >= sum[0] + sum[1] ? 0 : sum[0] > 0.35 * (sum[0] + sum[1]) ? TOP : LEGS; };
  for (let t = 0; t < n; t += 3) {
    const p = [0, 1, 2].map((i) => [uv[(t + i) * 2] * W, uv[(t + i) * 2 + 1] * H]);
    const parts = [0, 1, 2].map((i) => partAt(t + i));
    let kind = parts[1] === parts[2] ? parts[1] : parts[0];
    // (The foot of a trouser leg goes with the foot.)
    if (kind === TOP || kind === LEGS || kind === HIPS || kind === FOOT) kind = pieceOf(t) || kind;
    for (let i = 0; i < 3; i++) if (parts[i] === EYES) eyes[main(t + i) - 22].push(pos[(t + i) * 3 + 1]);
    const [x0, x1] = [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0]))].map(Math.floor);
    const [y0, y1] = [Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))].map(Math.floor);
    const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
    if (Math.abs(area) < 1e-6) continue;
    for (let y = Math.max(0, y0 - 1); y <= Math.min(H - 1, y1 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(W - 1, x1 + 1); x++) {
      const [cx, cy] = [x + 0.5, y + 0.5];
      const a = ((p[1][0] - cx) * (p[2][1] - cy) - (p[2][0] - cx) * (p[1][1] - cy)) / area;
      const b = ((p[2][0] - cx) * (p[0][1] - cy) - (p[0][0] - cx) * (p[2][1] - cy)) / area;
      const c = 1 - a - b;
      const edge = 1.5 / Math.sqrt(Math.abs(area));
      if (a < -edge || b < -edge || c < -edge) continue;
      const o = y * W + x;
      if (part[o] && Math.min(a, b, c) < 0) continue;
      part[o] = kind;
      high[o] = a * pos[t * 3 + 1] + b * pos[t * 3 + 4] + c * pos[t * 3 + 7];
      piece[o] = root(t) + 1;
      aside[o] = Math.abs(a * pos[t * 3] + b * pos[t * 3 + 3] + c * pos[t * 3 + 6]);
      ahead[o] = a * pos[t * 3 + 2] + b * pos[t * 3 + 5] + c * pos[t * 3 + 8];
    }
  }
  const eyeY = mean(eyes.flat().map((y) => [y, 0, 0]))[0];
  const at = (o) => [lin[rgba[o * 4]], lin[rgba[o * 4 + 1]], lin[rgba[o * 4 + 2]]];
  const some = (test, every = 7) => { const list = []; for (let o = 0; o < W * H; o += every) if (part[o] && test(o, o % W, Math.floor(o / W))) list.push(at(o)); return list; };
  // His skin: the cheeks' and nose's, and the hands' where they are like it (else gloves).
  const face = median(some((o, x, y) => inHead(x, y) && part[o] === FACE && high[o] < eyeY - 0.02 && high[o] > eyeY - 0.05 && ahead[o] > 0.06, 3));
  const hands = median(some((o, x) => inBody(x) && part[o] === HAND, 3));
  const gloved = off(hands, face) > 0.16;
  const skinOf = (c, key) => {
    const l = lum(c) / lum(key);
    return off(c, key) < 0.17 - 0.06 * Math.min(1, lum(key) * 2) && l > 0.16 && l < 2.6;
  };
  const skin = new Float32Array(W * H);
  // The face is one piece; a ponytail, a bun or a fringe are others.
  const faces = new Map();
  for (let o = 0; o < W * H; o += 5) if (piece[o] && inHead(o % W, Math.floor(o / W)) && (o % W > 1300 || o < 730 * W) && high[o] > eyeY - 0.12 && ahead[o] > 0.05) faces.set(piece[o], (faces.get(piece[o]) ?? 0) + 1);
  const facePiece = [...faces].sort((a, b) => b[1] - a[1])[0]?.[0];
  const hair = new Float32Array(W * H);
  const scalp = median(some((o, x, y) => inHead(x, y) && part[o] === FACE && high[o] > eyeY + 0.06 && ahead[o] < 0.02, 3));
  const hairy = lum(scalp) < 0.62 * lum(face) || off(scalp, face) > 0.13;
  for (let o = 0; o < W * H; o++) {
    const [x, y] = [o % W, Math.floor(o / W)];
    if (!part[o]) continue;
    const c = at(o);
    if (inHead(x, y)) {
      if (part[o] === EYES) continue;
      const up = high[o] - eyeY;
      const like = off(c, face);
      const dark = lum(c) / lum(face);
      const own = off(c, scalp) + 0.35 * Math.abs(Math.log((lum(c) + 0.01) / (lum(scalp) + 0.01)));
      const skinly = like + 0.35 * Math.abs(Math.log((lum(c) + 0.01) / (lum(face) + 0.01)));
      // Hair grows over the forehead, behind the ears, over the eyes and on a man's jaw; not on the eyes or in them.
      if (x < 1180 && y > 730) continue; // (The mouth.)
      const own0 = hairy ? 0 : up > 0.075 ? 0.4 : ahead[o] < 0.01 && up > -0.06 ? 0.16 : -0.2;
      if (how.hair === 0) { if (piece[o] === facePiece && like < 0.3) skin[o] = 1; continue; }
      if (piece[o] !== facePiece) { if (!how.hat && off(c, scalp) < 0.35) hair[o] = 1; continue; }
      const jaw = (up < 0 && ahead[o] > 0.03) || (up < -0.05 && ahead[o] > -0.04 && aside[o] < 0.05) || up < -0.15; // (Under a shaven chin is shade.)
      const grows = jaw ? how.beard && up < -0.045 : !hairy ? up > -0.06 : up > 0.045 || ahead[o] < 0.03 || (up > 0.008 && up < 0.045);
      if (grows && own - own0 < skinly && (dark < 0.85 || !hairy)) hair[o] = 1;
      else if (like < 0.3 && Math.abs(up) > 0.006) skin[o] = 1;
      else if (like < 0.14) skin[o] = 1;
    } else if (inBody(x)) {
      const key = gloved ? face : hands;
      // Cloth may be as brown or as pink as skin: where he is covered only his hands show, and the opening at his neck.
      const open = high[o] > eyeY - 0.34 && aside[o] < 0.085 && ahead[o] > 0;
      const bare = part[o] === HAND || part[o] === FOOT || (part[o] === LEGS ? how.bare?.legs : how.bare?.top) !== 0 || (part[o] === TOP && open);
      if (bare && skinOf(c, key)) skin[o] = 1;
    }
  }
  // (A bare leg is so up to where it goes under the skirt, in the shade there too.)
  const shares = new Map();
  for (let o = 0; o < W * H; o++) if (piece[o] && inBody(o % W)) { const s = shares.get(piece[o]) ?? shares.set(piece[o], [0, 0]).get(piece[o]); s[0]++; s[1] += skin[o]; }
  for (let o = 0; o < W * H; o++) if (piece[o] && inBody(o % W)) { const s = shares.get(piece[o]); if (s[1] > (part[o] === LEGS ? 0.6 : 0.85) * s[0]) skin[o] = 1; }
  soften(skin, 2);
  soften(hair, 2);
  // The clothes by what hangs on the trunk and the legs; round the hips by which of the two they are like.
  const cloth = (kind) => some((o, x) => inBody(x) && part[o] === kind && skin[o] < 0.3, 5);
  const fabric = { top: median(cloth(TOP)), legs: median(cloth(LEGS)) };
  const keyOf = (k) => (Array.isArray(how[k]) ? how[k] : typeof how[k] === 'number' ? [...fabric[k], how[k]] : null);
  for (const k of ['top', 'legs']) if (Array.isArray(how[k])) fabric[k] = how[k];
  const whole = { top: mean(cloth(TOP)), legs: mean(cloth(LEGS)) };
  const is = (k, c) => {
    const key = keyOf(k);
    if (!how[k]) return 0;
    if (!key) return 1;
    const l = lum(c) / lum(key);
    const s = key[3];
    return off(c, key) < s * 1.1 && l > 0.14 && l < 4.2 ? 1 : 0;
  };
  const top = new Float32Array(W * H);
  const legs = new Float32Array(W * H);
  for (let o = 0; o < W * H; o++) {
    const x = o % W;
    if (!part[o] || !inBody(x) || skin[o] > 0.5) continue;
    const c = at(o);
    let kind = part[o];
    if (kind === HAND) kind = TOP;
    if (kind === HIPS) kind = off(c, whole.top) + 0.2 * Math.abs(Math.log((lum(c) + 0.01) / (lum(whole.top) + 0.01))) < off(c, whole.legs) + 0.2 * Math.abs(Math.log((lum(c) + 0.01) / (lum(whole.legs) + 0.01))) ? TOP : LEGS;
    if (kind === TOP) top[o] = is('top', c);
    else if (kind === LEGS) {
      legs[o] = is('legs', c);
      // (A belt or a bow of the top's own cloth hangs on the thighs.)
      if (!legs[o] && how.top && off(c, whole.top) < 0.12 && off(c, whole.legs) > 0.25) top[o] = 1;
    }
  }
  soften(top, 1);
  soften(legs, 1);
  // Out over the cloth's edges: from afar the texels beside a piece are read with it.
  const kinds = new Uint8Array(W * H);
  for (let o = 0; o < W * H; o++) {
    const [x, y] = [o % W, Math.floor(o / W)];
    if (!part[o]) continue;
    kinds[o] = inBody(x) ? (skin[o] > 0.5 ? 1 : top[o] > 0.5 ? 2 : legs[o] > 0.5 ? 3 : 5) : inHead(x, y) ? (hair[o] > 0.45 ? 4 : skin[o] > 0.5 ? 1 : 5) : 5;
  }
  let edge = [];
  for (let o = 0; o < W * H; o++) if (kinds[o]) edge.push(o);
  for (let r = 0; r < 10; r++) {
    const next = [];
    for (const o of edge) for (const d of [1, -1, W, -W]) { const to = o + d; if (to >= 0 && to < W * H && !kinds[to] && Math.abs((to % W) - (o % W)) < 2) { kinds[to] = kinds[o]; next.push(to); } }
    edge = next;
  }
  const sums = { skin: [], hair: [], top: [], legs: [] };
  for (let o = 0; o < W * H; o++) {
    const [x, y] = [o % W, Math.floor(o / W)];
    if (x >= 1792 && y >= 768) continue;
    // (Spectacles are clear.)
    if (part[o] && x >= 1024 && rgba[o * 4 + 3] < 90) continue;
    const kind = ['', 'skin', 'top', 'legs', 'hair', ''][kinds[o]];
    const code = kind ? CODE[kind] : CODE.other;
    if (kind && part[o] && o % 11 === 0) sums[kind].push(at(o));
    rgba[o * 4 + 3] = code;
  }
  const out = {};
  for (const [k, list] of Object.entries(sums)) if (list.length > 200) out[k] = mean(list).map((v) => Math.round(v * 1e4) / 1e4);
  if (how.hair === 'own') delete out.hair;
  return out;
}

/** Gives what is cut out of the hair's cards (and a shawl's fringe) the colour of what is beside it: the texture is read between texels, and black there makes a dark edge. */
export function bleed(rgba) {
  const [X, Y, w, h] = [1792, 768, 256, 256];
  const o = (x, y) => ((Y + y) * W + X + x) * 4;
  const known = Uint8Array.from({ length: w * h }, (_, i) => (rgba[o(i % w, Math.floor(i / w)) + 3] >= 90 ? 1 : 0));
  for (let r = 0; r < 24; r++) {
    const had = known.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (had[y * w + x]) continue;
      const sum = [0, 0, 0];
      let n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const [a, b] = [x + dx, y + dy];
        if (a < 0 || b < 0 || a >= w || b >= h || !had[b * w + a]) continue;
        for (let k = 0; k < 3; k++) sum[k] += rgba[o(a, b) + k];
        n++;
      }
      if (!n) continue;
      for (let k = 0; k < 3; k++) rgba[o(x, y) + k] = sum[k] / n;
      known[y * w + x] = 1;
    }
  }
}

/** A picture of the classes over the colours, for looking them over. */
export function shown(rgba) {
  const px = Buffer.alloc(W * H * 3);
  for (let o = 0; o < W * H; o++) {
    const a = rgba[o * 4 + 3];
    const [x, y] = [o % W, Math.floor(o / W)];
    const t = x >= 1792 && y >= 768 ? [1, 1, 1] : a > 240 ? [1.5, 0.9, 0.6] : a > 190 ? [0.5, 1.5, 0.5] : a > 150 ? [1, 1, 1] : [0.5, 0.8, 2];
    for (let k = 0; k < 3; k++) px[o * 3 + k] = Math.min(255, (rgba[o * 4 + k] * 0.7 + 40) * t[k]);
  }
  return px;
}
export const SIZE = [W, H];
export const load = (file) => { const b = readFileSync(file); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

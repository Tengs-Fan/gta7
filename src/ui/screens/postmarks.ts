// The postage stamps of Saint-Azur's travel album, each a small poster cut as if from a block: flat inks, one large
// silhouette, a stepped halo round the sun or the moon, and tapering burin strokes for the light.
//
// A stamp is drawn in its own 320 by 400 units. The names are set in an alphabet drawn here, so no font has to load first.

const W = 320;
const H = 400;
/** The perforation: a hole every PITCH units along each edge, the corners included. */
const [PITCH, HOLE] = [20, 6];
/** The picture's frame. The name's bar stands below it. */
const [LEFT, TOP, WIDE, TALL] = [18, 18, 284, 312];
const FOOT = TOP + TALL;
const PAPER = '#f8eed8';
const TAU = Math.PI * 2;

type Ctx = CanvasRenderingContext2D;
type P = readonly [x: number, y: number];
/** A burin stroke: from, to, its width in the middle, and how far the middle bows to the right of its course. */
type Cut = readonly [x0: number, y0: number, x1: number, y1: number, wide: number, bow?: number];

const times = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
/** Points spread evenly over the unit square, the same every time. */
const spread = (i: number): P => [(0.5 + i * 0.7548776662) % 1, (0.5 + i * 0.569840291) % 1];

// ---------------------------------------------------------------------------
// The press

function fill(c: Ctx, ink: string, d: string): void {
  c.fillStyle = ink;
  c.fill(new Path2D(d));
}

function line(c: Ctx, ink: string, wide: number, d: string): void {
  c.strokeStyle = ink;
  c.lineWidth = wide;
  c.stroke(new Path2D(d));
}

function box(c: Ctx, ink: string, x: number, y: number, w: number, h: number): void {
  c.fillStyle = ink;
  c.fillRect(x, y, w, h);
}

function oval(c: Ctx, ink: string, x: number, y: number, rx: number, ry = rx, turn = 0): void {
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, TAU);
  c.fillStyle = ink;
  c.fill();
}

function ring(c: Ctx, ink: string, wide: number, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.strokeStyle = ink;
  c.lineWidth = wide;
  c.stroke();
}

function engrave(c: Ctx, ink: string, cuts: readonly Cut[]): void {
  c.beginPath();
  for (const [x0, y0, x1, y1, wide, bow = 0] of cuts) {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    const [nx, ny, mx, my] = [(y0 - y1) / l, (x1 - x0) / l, (x0 + x1) / 2, (y0 + y1) / 2];
    const [near, far] = [2 * bow + wide, 2 * bow - wide];
    c.moveTo(x0, y0);
    c.quadraticCurveTo(mx + nx * near, my + ny * near, x1, y1);
    c.quadraticCurveTo(mx + nx * far, my + ny * far, x0, y0);
  }
  c.fillStyle = ink;
  c.fill();
}

/** Shapes in their inks, with one key line left standing round them all. */
function keyed(c: Ctx, key: string, wide: number, parts: ReadonlyArray<readonly [ink: string, d: string]>): void {
  for (const [, d] of parts) line(c, key, wide * 2, d);
  for (const [ink, d] of parts) fill(c, ink, d);
}

function inside(c: Ctx, d: string, draw: () => void): void {
  c.save();
  c.clip(new Path2D(d));
  draw();
  c.restore();
}

function place(c: Ctx, x: number, y: number, k: number, turn: number, draw: () => void): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(k, k);
  draw();
  c.restore();
}

/** `n` strokes out from a point, between two radii and two angles. */
const fan = (x: number, y: number, r0: number, r1: number, a0: number, a1: number, n: number, wide: number): Cut[] => times(n, (i) => {
  const a = a0 + ((a1 - a0) * i) / Math.max(1, n - 1);
  const [u, v] = [Math.cos(a), Math.sin(a)];
  return [x + u * r0, y + v * r0, x + u * r1, y + v * r1, wide];
});

/** Light broken up on water: level strokes about x from y0 down to y1, their length going from w0 to w1. */
const glints = (x: number, y0: number, y1: number, w0: number, w1: number, n: number, wide: number): Cut[] => times(n, (i) => {
  const t = i / Math.max(1, n - 1);
  const [y, w] = [y0 + (y1 - y0) * t, w0 + (w1 - w0) * t];
  const mid = x + (i % 2 ? 0.16 : -0.16) * w;
  return [mid - w / 2, y, mid + w / 2, y, wide];
});

/** `n` level strokes strewn over the picture between two heights. */
const strew = (n: number, y0: number, y1: number, long: number, wide: number): Cut[] => times(n, (i) => {
  const [u, v] = spread(i + 1);
  const [x, y, l] = [LEFT - 10 + u * WIDE, y0 + v * (y1 - y0), long * (0.6 + 0.8 * ((u * 7) % 1))];
  return [x, y, x + l, y, wide];
});

/** The whole sky, and the stepped halo that every stamp has: discs from the widest in to the sun or moon itself. */
function sky(c: Ctx, ink: string, x: number, y: number, halo: ReadonlyArray<readonly [r: number, ink: string]>): void {
  box(c, ink, LEFT, TOP, WIDE, TALL);
  for (const [r, tint] of halo) oval(c, tint, x, y, r);
}

function stars(c: Ctx, ink: string, list: ReadonlyArray<readonly [x: number, y: number, r: number]>): void {
  engrave(c, ink, list.flatMap(([x, y, r]): Cut[] => [[x - r, y, x + r, y, r * 0.5], [x, y - r * 1.5, x, y + r * 1.5, r * 0.5]]));
}

/** Courses of brick or stone, scored between two heights. */
function courses(c: Ctx, ink: string, x: number, w: number, y0: number, y1: number, gap: number, long: number): void {
  c.save();
  c.setLineDash([long, 3.4]);
  for (let y = y0, row = 0; y < y1; y += gap, row++) {
    c.lineDashOffset = row % 2 ? long / 2 : 0;
    line(c, ink, 1.4, `M${x},${y} H${x + w}`);
  }
  c.restore();
}

/** An arched window, its sill's middle at (x, y). */
const arch = (x: number, y: number, w: number, h: number) =>
  `M${x - w / 2},${y} V${y - h + w / 2} A${w / 2},${w / 2} 0 0 1 ${x + w / 2},${y - h + w / 2} V${y} Z`;

function fir(x: number, top: number, base: number, half: number): string {
  const side = (d: number) => times(8, (i) => {
    const tier = Math.floor(i / 2) + 1;
    return `${x + (d * half * tier * (i % 2 ? 0.45 : 1)) / 4},${top + ((base - top) * tier) / 4.4}`;
  });
  return `M${x},${top} L${side(1).join(' L')} L${x + 2},${base} L${x - 2},${base} L${side(-1).reverse().join(' L')} Z`;
}

// ---------------------------------------------------------------------------
// 0. Azur Pier

function azurPier(c: Ctx): void {
  const [DARK, LAMP] = ['#2b1238', '#fff3cf'];
  sky(c, '#5a2963', 160, 238, [[232, '#93345f'], [188, '#cb4a55'], [144, '#ec7146'], [100, '#f9a24b'], [58, '#ffe6ad']]);
  engrave(c, '#ffc46b', fan(160, 238, 106, 138, Math.PI * 1.03, Math.PI * 1.97, 25, 3.4));
  engrave(c, '#ec7146', fan(160, 238, 150, 182, Math.PI * 1.03, Math.PI * 1.97, 37, 3.4));
  box(c, '#8a2d5c', LEFT, 250, WIDE, 80);
  box(c, '#5a2057', LEFT, 290, WIDE, 40);
  engrave(c, '#cb4a55', strew(26, 254, 326, 46, 3));
  engrave(c, '#ffc46b', glints(160, 272, 326, 116, 52, 8, 6));

  const [x, y, R] = [170, 142, 88];
  const on = (i: number, n: number, r: number): P => [x + Math.cos((i * TAU) / n) * r, y + Math.sin((i * TAU) / n) * r];
  line(c, DARK, 7.5, `M126,262 L${x},${y} L214,262`);
  line(c, DARK, 4, 'M141,221 H199');
  line(c, DARK, 2, times(16, (i) => `M${x},${y} L${on(i, 16, R)}`).join(' '));
  line(c, DARK, 1.7, `M${times(48, (i) => on(i, 48, i % 2 ? R : 75).join(',')).join(' L')} Z`);
  ring(c, DARK, 3, x, y, 75);
  ring(c, DARK, 6, x, y, R);
  ring(c, DARK, 2, x, y, 34);
  for (let i = 0; i < 12; i++) {
    const [u, v] = on(i + 0.5, 12, R);
    place(c, u, v, 1, 0, () => {
      keyed(c, DARK, 1.8, [[['#ff8a5c', LAMP, '#43b8ae'][i % 3], 'M-7,3 H7 V8 Q7,15 0,15 Q-7,15 -7,8 Z'], [DARK, 'M-8.5,3 Q0,-7 8.5,3 Z']]);
    });
  }
  for (let i = 0; i < 24; i++) oval(c, LAMP, ...on(i, 24, R), 3.5);
  oval(c, DARK, x, y, 13);
  engrave(c, LAMP, fan(x, y, 3, 12, 0, (TAU * 7) / 8, 8, 4));

  // The tea tent and the lamps on the boards.
  box(c, DARK, 246, 232, 42, 28);
  fill(c, LAMP, 'M239,238 L267,206 L295,238 Z');
  fill(c, '#e2523f', 'M239,238 L267,206 L250,238 Z M262,238 L267,206 L273,238 Z M284,238 L267,206 L295,238 Z');
  fill(c, '#ffc46b', `${arch(258, 258, 9, 15)} ${arch(276, 258, 9, 15)}`);
  line(c, DARK, 2, 'M267,207 V192');
  fill(c, '#43b8ae', 'M267,191 L282,196 L267,201 Z');
  for (const u of [40, 82]) {
    line(c, DARK, 3, `M${u},260 V218`);
    oval(c, DARK, u, 214, 7.5);
    oval(c, LAMP, u, 214, 5);
  }
  line(c, DARK, 2, `M18,247 H302 ${times(20, (i) => `M${24 + i * 14.5},247 V260`).join(' ')}`);
  for (let u = 34; u < 300; u += 42) {
    line(c, DARK, 3, `M${u},274 L${u + 42},316 M${u + 42},274 L${u},316`);
    box(c, DARK, u - 5, 266, 10, 64);
    box(c, '#d65f48', u - 5, 272, 2.8, 58);
  }
  box(c, DARK, LEFT, 258, WIDE, 13);
  box(c, '#ffb35c', LEFT, 258, WIDE, 3.4);
}

// ---------------------------------------------------------------------------
// 1. East Elm

/** A brick block from its cornice down, `cols` windows wide. */
function brick(c: Ctx, x: number, y: number, w: number, cols: number, ink: string, joint: string): void {
  box(c, ink, x, y, w, FOOT - y);
  courses(c, joint, x, w, y + 10, FOOT, 7, 9);
  box(c, joint, x - 2, y - 5, w + 4, 8);
  box(c, '#f0a56a', x - 2, y - 5, w + 4, 2.4);
  for (let row = 0; y + 40 + row * 36 < FOOT; row++) for (let i = 0; i < cols; i++) {
    const [u, v] = [x + (w * (i + 0.5)) / cols, y + 40 + row * 36];
    fill(c, joint, arch(u, v + 2, 17, 28));
    fill(c, (i * 2 + row) % 3 ? '#ffd58a' : '#5b2230', arch(u, v, 11, 22));
    line(c, joint, 1.6, `M${u},${v} V${v - 22} M${u - 6},${v - 9} H${u + 6}`);
    box(c, '#f0a56a', u - 9, v + 1, 18, 2.6);
  }
}

function eastElm(c: Ctx): void {
  const [INK, SLATE, BLUE, MIST, KEY] = ['#1b2f48', '#33546f', '#6f97ae', '#b9d0d3', '#fff3d6'];
  sky(c, '#ef9f5c', 176, 126, [[168, '#f4b26c'], [128, '#f8c783'], [92, '#fff0c6']]);
  engrave(c, '#f8c783', fan(176, 126, 134, 162, Math.PI * 0.94, Math.PI * 2.06, 33, 3.2));
  engrave(c, '#f8c783', [[112, 106, 216, 106, 4], [150, 116, 250, 116, 4], [126, 150, 236, 150, 4]]);
  brick(c, 142, 252, 78, 3, '#c85c38', '#93371f');
  brick(c, 76, 232, 70, 3, '#8f3426', '#5f1f20');
  brick(c, 216, 222, 88, 3, '#a8412b', '#722620');
  brick(c, 16, 158, 62, 2, '#ba4b30', '#842d22');
  box(c, '#722620', 284, 196, 12, 24);
  box(c, '#722620', 262, 204, 10, 16);
  for (const [ink, y, r] of [['#24453c', 328, 21], ['#17332f', 338, 19]] as const) {
    for (let i = 0; i < 9; i++) oval(c, ink, 22 + i * 35 - (r === 19 ? 14 : 0), y + (i % 2) * 7, r);
  }
  engrave(c, '#7e9a55', times(26, (i): Cut => [22 + i * 11, 320 + (i % 3) * 3, 32 + i * 11, 314 + (i % 3) * 4, 3.4]));

  // The heron: legs, far wing, neck and body, and the near wing over all of them.
  const legs = 'M104,206 L36,226 M106,212 L42,236 M36,226 L23,223 M36,226 L24,231 M42,236 L29,235 M42,236 L31,243';
  line(c, KEY, 8, legs);
  line(c, INK, 3.4, legs);
  const far = 'M176,182 C184,140 200,104 230,78 C240,66 254,57 271,52 C267,58 266,62 267,66 L287,69 C281,75 278,79 278,83 '
    + 'L295,92 C285,96 280,100 279,104 L290,119 C277,120 270,125 267,131 C260,154 236,178 206,194 Z';
  keyed(c, KEY, 3, [[SLATE, far]]);
  engrave(c, BLUE, [[232, 92, 262, 68, 4], [230, 107, 274, 86, 4], [225, 123, 274, 106, 4], [217, 141, 262, 130, 4], [207, 160, 246, 150, 4]]);

  const body = 'M194,178 C210,190 206,212 182,217 C150,223 118,219 84,216 L76,206 C108,200 150,176 194,178 Z';
  const neck = 'M186,196 C206,220 236,216 229,196 C225,184 232,177 244,178';
  const head = 'M232,177 C234,167 250,165 260,172 L262,184 C250,190 236,188 232,177 Z';
  const bill = 'M257,171 L296,184 L258,186 Z';
  line(c, KEY, 21, neck);
  keyed(c, KEY, 3, [[BLUE, body], [KEY, head], ['#f39a2b', bill]]);
  line(c, MIST, 15, neck);
  engrave(c, SLATE, [[190, 204, 214, 214, 3, -2], [212, 214, 231, 204, 3, -3], [100, 212, 176, 208, 5, 3], [110, 204, 170, 194, 4, 2]]);
  fill(c, '#fffaf0', head);
  engrave(c, INK, [[256, 170, 210, 160, 7, 2], [252, 168, 216, 170, 5, -1]]);
  oval(c, INK, 251, 175, 2.6);
  line(c, '#a94d1c', 1.6, 'M259,180 L291,184');

  const near = 'M196,186 C204,150 190,104 150,70 C138,58 122,47 102,42 C107,50 108,54 107,58 L82,57 C89,64 92,69 92,73 '
    + 'L68,80 C77,85 82,90 83,95 L62,106 C73,109 80,114 82,119 L66,135 C79,136 87,140 90,146 C92,170 106,192 130,206 C156,208 180,202 196,186 Z';
  keyed(c, KEY, 3, [[INK, near]]);
  inside(c, near, () => {
    fill(c, BLUE, 'M210,196 C208,150 194,104 150,68 L122,48 C134,82 132,116 124,146 C120,168 128,190 144,212 Z');
    fill(c, MIST, 'M210,196 C208,150 194,104 150,68 L134,54 C156,92 164,130 160,166 C160,184 166,198 176,208 Z');
    engrave(c, INK, [[142, 82, 146, 150, 4, -5], [156, 98, 166, 176, 4, -5], [172, 112, 184, 180, 3.4, -4], [134, 120, 134, 190, 4, 3]]);
  });
  engrave(c, BLUE, [[128, 74, 94, 57, 3.6], [127, 92, 79, 81, 3.6], [125, 110, 74, 106, 3.6], [122, 128, 77, 131, 3.6], [120, 148, 92, 148, 3.6], [122, 170, 100, 169, 3.6]]);
}

// ---------------------------------------------------------------------------
// 2. Hillcrest

const [STONE, STONE_SHADE, COPPER, COPPER_LIT] = ['#9aa7b8', '#5d6b88', '#2c6d74', '#62aca0'];

/** A tower of the castle, under a cone `cone` high, or battlements if that is 0. */
function tower(c: Ctx, x: number, w: number, y: number, cone: number): void {
  box(c, STONE, x, y, w, FOOT - y);
  box(c, STONE_SHADE, x, y, w * 0.4, FOOT - y);
  courses(c, '#73819b', x + 2, w - 4, y + 22, FOOT, 9, 8);
  box(c, STONE_SHADE, x - 5, y + 9, w + 10, 5);
  box(c, STONE, x - 5, y, w + 10, 10);
  if (cone) {
    const [mid, eave] = [x + w / 2, y + 3];
    line(c, COPPER_LIT, 2.4, `M${mid},${y - cone} V${y - cone - 9}`);
    fill(c, COPPER, `M${x - 9},${eave} L${mid},${y - cone} L${x + w + 9},${eave} Z`);
    fill(c, COPPER_LIT, `M${mid},${y - cone} L${x + w + 9},${eave} H${mid + w * 0.12} Z`);
  } else for (let i = 0; i < 5; i++) box(c, i < 2 ? STONE_SHADE : STONE, x - 5 + (i * (w * 0.85 + 10)) / 4, y - 9, w * 0.15, 10);
}

function hillcrest(c: Ctx): void {
  const [GOLD, NIGHT] = ['#ffcf6b', '#0a1130'];
  sky(c, '#141d46', 206, 110, [[196, '#1b2a5b'], [146, '#293f77'], [100, '#46649b'], [60, '#fbf2d2']]);
  engrave(c, '#7d9ac2', fan(206, 110, 70, 94, 0, (TAU * 47) / 48, 48, 2.8));
  engrave(c, '#e6d7a6', [[168, 84, 214, 84, 4], [176, 94, 236, 94, 4], [222, 72, 252, 72, 4], [160, 122, 184, 122, 4]]);
  stars(c, '#fbf2d2', [[86, 34, 6], [126, 44, 4], [286, 36, 6], [38, 92, 6], [148, 27, 3.5], [288, 176, 4], [56, 132, 4], [34, 170, 4], [272, 30, 3]]);

  tower(c, 46, 25, 210, 36);
  tower(c, 252, 28, 200, 42);
  box(c, STONE, 66, 214, 192, 116);
  courses(c, '#73819b', 68, 188, 226, FOOT, 9, 8);
  for (let x = 68; x < 256; x += 13) box(c, STONE, x, 206, 7, 9);
  tower(c, 214, 22, 108, 40);
  tower(c, 188, 52, 146, 0);
  // The great hall's gable, between the two high towers.
  fill(c, STONE, 'M126,330 V202 L155,160 L184,202 V330 Z');
  fill(c, STONE_SHADE, 'M126,330 V202 L155,160 V176 L137,204 V330 Z');
  line(c, COPPER, 8, 'M121,209 L155,159 L189,209');
  line(c, COPPER_LIT, 3, 'M155,157 L190,208');
  tower(c, 82, 40, 134, 72);

  fill(c, NIGHT, [arch(155, 292, 28, 46), arch(155, 232, 22, 36)].join(' '));
  fill(c, GOLD, [
    arch(155, 230, 16, 30), arch(102, 178, 10, 21), arch(102, 218, 10, 21), arch(214, 192, 10, 21), arch(204, 232, 9, 19), arch(224, 232, 9, 19),
    arch(225, 139, 7, 14), arch(266, 238, 9, 18), arch(58, 246, 8, 16), arch(102, 258, 10, 19),
  ].join(' '));
  line(c, NIGHT, 1.8, 'M155,230 V200 M147,216 H163');

  // The hill's woods, highest at both sides.
  const wood = (ink: string, n: number, low: number, high: number, half: number) => fill(c, ink, times(n, (i) => {
    const x = LEFT + (WIDE * (i + 0.2 + 0.6 * spread(i)[0])) / n;
    return fir(x, low - high * (Math.abs(x - 160) / 142) ** 1.6 - (i % 2) * 11, 340, half);
  }).join(' '));
  wood('#21476a', 17, 274, 34, 17);
  box(c, NIGHT, LEFT, 316, WIDE, 14);
  wood(NIGHT, 14, 292, 38, 19);
  engrave(c, '#3b6a8a', times(18, (i): Cut => [28 + i * 15.4, 312 + (i % 3) * 4, 34 + i * 15.4, 324 + (i % 3) * 3, 2.6]));
}

// ---------------------------------------------------------------------------
// 3. Dry Creek

/** An ear of wheat on its stalk, its tip at (x, y). */
function wheat(c: Ctx, x: number, y: number, k: number, turn: number): void {
  const RUST = '#8f4a17';
  place(c, x, y, k, turn, () => {
    line(c, RUST, 5.5, 'M0,30 Q3,80 0,140');
    line(c, '#ffd25a', 2.4, 'M0,30 Q3,80 0,140');
    engrave(c, '#ffe89a', [-0.5, -0.25, 0, 0.25, 0.5].map((a): Cut => [a * 8, 10, a * 34, -22 + Math.abs(a) * 12, 1.8]));
    oval(c, RUST, 0, 23, 12.5, 28);
    engrave(c, '#ffd25a', times(10, (i): Cut => {
      const [d, v] = [i % 2 ? 1 : -1, 15 + Math.floor(i / 2) * 8.4];
      return [d * 1.2, v + 5, d * 10, v - 9, 8.6, d * -1];
    }));
    engrave(c, '#fff0b0', [[0, 8, 0, -7, 8]]);
  });
}

function dryCreek(c: Ctx): void {
  const [RED, DEEP, DARK, CREAM] = ['#cf3a2a', '#8e221f', '#3a1a24', '#fff3cf'];
  sky(c, '#2f8fa6', 84, 212, [[246, '#52aaae'], [190, '#85c5b5'], [138, '#bfdcb5'], [92, '#f3e4a9'], [42, '#fffbe4']]);
  engrave(c, '#fffbe4', fan(84, 212, 50, 86, Math.PI, TAU, 23, 3.4));
  engrave(c, CREAM, [[64, 90, 158, 90, 11], [40, 100, 132, 100, 8], [222, 46, 312, 46, 12], [204, 57, 282, 57, 8], [234, 128, 316, 128, 9], [250, 137, 312, 137, 6]]);
  engrave(c, '#1d5d74', [[92, 128, 101, 133, 2.6, -2], [101, 133, 110, 127, 2.6, -2], [116, 142, 123, 146, 2.2, -1.6], [123, 146, 130, 141, 2.2, -1.6]]);
  box(c, '#4d8c74', LEFT, 246, WIDE, 12);
  engrave(c, '#4d8c74', [[18, 247, 96, 247, 16], [236, 247, 330, 247, 14]]);
  box(c, '#eeb03a', LEFT, 254, WIDE, 76);
  engrave(c, '#c67a1e', fan(160, 236, 24, 150, 0.1, Math.PI - 0.1, 31, 5));

  // The bin first, then the elevator with its driving shed.
  box(c, '#eee7cf', 246, 184, 34, 86);
  box(c, '#9fb7af', 265, 184, 15, 86);
  line(c, '#7f9a96', 1.7, times(7, (i) => `M246,${194 + i * 11} H280`).join(' '));
  fill(c, '#6f9a9a', 'M242,186 Q246,166 263,163 Q280,166 284,186 Z');
  engrave(c, CREAM, [[249, 181, 262, 167, 3, -2]]);
  fill(c, '#ab2c25', 'M102,272 V228 L148,208 V272 Z');
  line(c, DARK, 5, 'M97,231 L148,209');
  fill(c, DARK, 'M113,272 V240 H135 V272 Z');
  const hall = 'M146,272 V136 L170,112 V78 L190,58 L210,78 V112 L234,136 V272 Z';
  fill(c, RED, hall);
  inside(c, hall, () => {
    fill(c, DEEP, 'M190,50 L240,80 V280 H211 V136 L198,122 V78 Z');
    line(c, 'rgba(70,14,24,0.42)', 1.4, times(31, (i) => `M140,${64 + i * 7} H240`).join(' '));
    line(c, '#ef6b4a', 3, 'M148,140 V272 M172,80 V112');
  });
  line(c, DARK, 6, 'M164,84 L190,57 L216,84 M139,143 L170,112 M210,112 L241,143');
  line(c, CREAM, 2, 'M165,79 L190,53 L215,79 M139,138 L168,109 M212,109 L241,138');
  fill(c, CREAM, 'M179,86 H193 V101 H179 Z');
  line(c, DARK, 2, 'M186,86 V101 M179,93 H193');
  // The co-op's sheaf, painted on the boards.
  engrave(c, CREAM, [...fan(178, 212, 4, 56, -2.06, -1.08, 7, 5.5), ...fan(178, 200, -4, -30, -2, -1.14, 5, 5)]);
  engrave(c, '#ffc94f', fan(178, 212, 34, 58, -2.06, -1.08, 7, 7));
  box(c, DARK, 169, 200, 18, 5);

  const EARS = [[30, 226], [58, 252], [84, 242], [111, 270], [138, 280], [164, 288], [191, 284], [218, 276], [243, 262], [268, 248], [292, 232]] as const;
  EARS.forEach(([x, y], i) => wheat(c, x, y, 1 + 0.12 * (i % 2), (x - 160) * 0.0011 + (i % 2 ? 0.09 : -0.07)));
}

// ---------------------------------------------------------------------------
// 4. Narrows

/** A summit lit from the left, w wide to either side at its base. */
function peak(c: Ctx, x: number, y: number, w: number): void {
  const [SNOW, SHADE, BASE] = ['#fffaf0', '#88a5d0', 246];
  const h = BASE - y;
  const at = (u: number, t: number) => `${x + w * u},${y + h * t}`;
  fill(c, SNOW, `M${x},${y} L${at(1, 1)} L${at(-1, 1)} Z`);
  fill(c, SHADE, `M${x},${y} L${at(1, 1)} L${at(0.1, 1)} L${at(0.3, 0.76)} L${at(0.04, 0.56)} L${at(0.2, 0.36)} L${at(0.03, 0.2)} Z`);
  const score = (d: number, n: number, wide: number) => times(n, (i): Cut => {
    const [t, u] = [0.16 + (0.62 * i) / n, d * (0.3 + 0.56 * spread(i)[0])];
    return [x + w * u * t, y + h * t, x + w * u * (t + 0.17), y + h * (t + 0.17), wide];
  });
  engrave(c, SHADE, score(-1, 13, 4.6));
  engrave(c, '#4f70a8', score(1, 13, 4));
}

/** The bridge runs away from the viewer: a point on it from how far it is off the line of sight, its height over the road and its distance. */
const span = (x: number, h: number, z: number): P => [262 + x / z, 222 + (58 - h) / z];
const [NEAR, FAR, HIGH] = [1, 2.6, 214];
/** The two sides of the road. */
const SIDES = [-184, -116] as const;
const [STEEL, FLANGE] = ['#0a4d3f', '#4fae86'];

/** How high the cable hangs over the road at a distance: a parabola between the towers, straight outside them. */
function hang(z: number): number {
  if (z < NEAR) return HIGH * Math.max(0, 1 - (NEAR - z) / 0.85);
  if (z > FAR) return HIGH * Math.max(0, 1 - (z - FAR) / 1.7);
  return 14 + (HIGH - 14) * ((2 * z - NEAR - FAR) / (FAR - NEAR)) ** 2;
}

function cables(c: Ctx, z0: number, z1: number, n: number): void {
  const zs = times(n + 1, (i) => z0 + ((z1 - z0) * i) / n);
  for (const x of SIDES) for (let i = 0; i < n; i++) {
    const [a, b] = [zs[i], zs[i + 1]];
    line(c, STEEL, 1.7 / b, `M${span(x, hang(b), b)} L${span(x, 0, b)}`);
    line(c, STEEL, 5.6 / b, `M${span(x, hang(a), a)} L${span(x, hang(b), b)}`);
    if (i % 2) oval(c, '#fff3c4', ...span(x, hang(b) + 1, b), 2.6 / b);
  }
}

function roadway(c: Ctx, z0: number, z1: number): void {
  const strip = (ink: string, x0: number, h0: number, x1: number, h1: number, a = z0, b = z1) =>
    fill(c, ink, `M${span(x0, h0, a)} L${span(x1, h1, a)} L${span(x1, h1, b)} L${span(x0, h0, b)} Z`);
  strip(STEEL, SIDES[1], 0, SIDES[1], -10);
  strip(FLANGE, SIDES[1], -7.5, SIDES[1], -10);
  strip('#7cc3a0', SIDES[0], 0, SIDES[1], 0);
  strip('#35425a', -177, 0, -123, 0);
  for (let z = z1; z < z0; z *= 1.24) strip('#ffe3a0', -152, 0, -148, 0, Math.min(z0, z * 1.11), z);
  for (const x of SIDES) strip(STEEL, x, 7, x, 10);
}

function portal(c: Ctx, z: number): void {
  const [l, r] = SIDES;
  const bars = (ink: string, wide: number, d: string) => line(c, ink, wide / z, d);
  const X = (a: number, b: number) => `M${span(l, a, z)} L${span(r, b, z)} M${span(r, a, z)} L${span(l, b, z)}`;
  const across = (h: number) => `M${span(l, h, z)} L${span(r, h, z)}`;
  bars(STEEL, 6, `${X(54, 130)} ${X(130, 205)}`);
  bars(STEEL, 12, [54, 130, 205].map(across).join(' '));
  bars(FLANGE, 2.4, [58, 134, 209].map(across).join(' '));
  for (const x of SIDES) {
    bars(STEEL, 15, `M${span(x, -48, z)} L${span(x, HIGH, z)}`);
    bars(FLANGE, 3, `M${span(x - 4, -44, z)} L${span(x - 4, HIGH - 2, z)}`);
    bars('#c9d2c6', 19, `M${span(x, -50, z)} L${span(x, -38, z)}`);
    oval(c, '#ff5f45', ...span(x, HIGH + 12, z), 4.4 / z);
  }
}

function narrows(c: Ctx): void {
  sky(c, '#e27f8d', 262, 62, [[262, '#eb949a'], [200, '#f2ada3'], [140, '#f8c8af'], [84, '#fde1c0'], [27, '#fffbe9']]);
  engrave(c, '#fffbe9', fan(262, 62, 36, 78, 0, (TAU * 35) / 36, 36, 3));
  engrave(c, '#fde1c0', [[84, 44, 190, 44, 6], [120, 53, 206, 53, 4.6], [22, 112, 74, 112, 5]]);
  peak(c, 118, 142, 116);
  peak(c, 292, 126, 88);
  peak(c, 206, 84, 122);
  fill(c, '#4a8a93', times(26, (i) => fir(18 + i * 11.6, 214 - 9 * spread(i)[0] - 14 * Math.abs(i / 13 - 1), 250, 8)).join(' '));
  fill(c, '#1d5a62', times(21, (i) => fir(20 + i * 14.4, 226 - 8 * spread(i + 4)[0] - 20 * Math.max(0, i / 10 - 1), 254, 9)).join(' '));
  box(c, '#1d5a62', LEFT, 240, WIDE, 8);
  box(c, '#4d9fb4', LEFT, 246, WIDE, 84);
  box(c, '#2f7f9d', LEFT, 282, WIDE, 48);
  engrave(c, '#1f6384', strew(24, 286, 328, 56, 3.4));
  engrave(c, '#a9d8d8', strew(24, 250, 322, 44, 3));
  engrave(c, '#fffaf0', glints(226, 252, 322, 104, 44, 9, 5));

  cables(c, 4.2, FAR, 8);
  portal(c, FAR);
  roadway(c, 5.4, NEAR);
  cables(c, FAR, NEAR, 22);
  portal(c, NEAR);
  roadway(c, NEAR, 0.4);
  cables(c, NEAR, 0.4, 10);

  fill(c, '#fffaf0', 'M268,296 V262 L288,296 Z M264,296 V268 L252,296 Z');
  fill(c, '#d5493f', 'M248,300 H292 L284,309 H256 Z');
}

// ---------------------------------------------------------------------------
// 5. Cedar Market

/** A glass tower with a raked roof. */
function glass(c: Ctx, x: number, y: number, w: number, rake: number, lit: string, dark: string): void {
  const d = `M${x},${y + rake} L${x + w},${y} V172 H${x} Z`;
  fill(c, lit, d);
  inside(c, d, () => {
    box(c, dark, x + w * 0.64, y - 20, w * 0.36, 200);
    fill(c, 'rgba(255,250,226,0.5)', `M${x},${y + 64} L${x + w * 0.64},${y + 26} V${y + 44} L${x},${y + 82} Z`);
    line(c, '#c4ecd8', 1.5, times(17, (i) => `M${x},${y + rake + 6 + i * 8.4} H${x + w}`).join(' '));
    line(c, dark, 1.8, `M${x + w * 0.32},${y - 20} V180 M${x + w * 0.64},${y - 20} V180`);
  });
  line(c, '#0f4b52', 2.4, `M${x},172 V${y + rake} L${x + w},${y} V172`);
}

function cedarMarket(c: Ctx): void {
  const [DARK, RED, CREAM] = ['#0e3536', '#db3f2e', '#fff4d8'];
  sky(c, '#f0a92f', 234, 86, [[214, '#f4b840'], [162, '#f7c95c'], [114, '#fadc86'], [74, '#fdecb6'], [41, '#fffbe8']]);
  engrave(c, '#fffbe8', fan(234, 86, 48, 70, 0, (TAU * 31) / 32, 32, 3.4));
  glass(c, 24, 104, 40, 14, '#5dbbae', '#23818a');
  glass(c, 122, 92, 36, -12, '#5dbbae', '#23818a');
  glass(c, 74, 52, 44, 18, '#3f9fa3', '#17666f');
  glass(c, 154, 34, 42, 16, '#4bacaa', '#1a6d77');
  glass(c, 256, 112, 38, 10, '#3f9fa3', '#17666f');
  glass(c, 206, 128, 42, -8, '#5dbbae', '#23818a');

  box(c, DARK, LEFT, 168, WIDE, 162);
  for (const x of [30, 284]) box(c, '#d9964a', x, 210, 6, 120);
  for (const x of [70, 160, 250]) {
    oval(c, '#1f5a52', x, 246, 21, 15);
    oval(c, '#ffd976', x, 243, 5.5);
  }
  // The canopy: nine stripes, each to its own scallop.
  for (let i = 0; i < 9; i++) {
    const [a, b] = [42 + (236 * i) / 9, 42 + (236 * (i + 1)) / 9];
    const [p, q] = [20 + (280 * i) / 9, 20 + (280 * (i + 1)) / 9];
    fill(c, i % 2 ? '#e6c893' : '#a32625', `M${p},211 H${q} V217 A${(q - p) / 2},14 0 0 1 ${p},217 Z`);
    fill(c, i % 2 ? CREAM : RED, `M${a},156 H${b + 0.4} L${q + 0.4},213 H${p} Z`);
    engrave(c, i % 2 ? '#e6c893' : '#a32625', [[(a * 2 + b) / 3, 162, (p * 2 + q) / 3, 208, 2.8], [(a + b * 2) / 3, 176, (p + q * 2) / 3, 210, 2.8]]);
  }
  box(c, '#7c1f22', 38, 151, 244, 7);
  box(c, '#ffd976', 38, 151, 244, 2.4);

  // Leeks between the piles, then the fruit, back rows first.
  for (const x of [115, 205]) {
    engrave(c, '#3f8f4c', fan(x, 306, 8, 52, -2.15, -0.99, 7, 10));
    engrave(c, '#a9d36a', fan(x, 306, 10, 47, -1.98, -1.16, 5, 4));
  }
  for (const [x, ink, lit, leaf] of [[70, '#f5851d', '#ffd07a', '#3f8f4c'], [160, '#d8352c', '#ff9c80', '#7ab648'], [250, '#a3bf2e', '#ecf09a', '#7c4a22']] as const) {
    for (const [n, y] of [[2, 266], [3, 282], [4, 298]]) for (let i = 0; i < n; i++) {
      const u = x + (i - (n - 1) / 2) * 21.5;
      oval(c, DARK, u, y, 13.2);
      oval(c, ink, u, y, 11.2);
      engrave(c, lit, [[u - 7.5, y + 1, u - 0.5, y - 7.5, 4.4, -1.6]]);
      engrave(c, leaf, [[u, y - 6, u + 7, y - 11, 4]]);
    }
    box(c, DARK, x - 45, 303, 90, 27);
    box(c, '#e0a257', x - 43, 305, 86, 11);
    box(c, '#c07f3c', x - 43, 319, 86, 11);
    engrave(c, '#8a5226', [[x - 36, 309, x + 14, 309, 1.8], [x - 12, 312, x + 36, 312, 1.8], [x - 30, 324, x + 30, 324, 2]]);
    for (const d of [-37, 37]) box(c, '#8a5226', x + d - 3, 305, 6, 25);
  }
}

// ---------------------------------------------------------------------------
// 6. Tideglass

/** An orca swimming up to the left over a 260 by 190 field, about (160, 165). */
function orca(c: Ctx, white: string, rim: string): void {
  const [INK, SHEEN] = ['#061522', '#2f7288'];
  const back = 'M42,160 C46,142 70,124 104,119 C152,112 200,130 232,162 C246,176 256,192 262,210';
  const body = `${back} L250,214 C242,202 228,194 210,191 C178,191 140,193 110,187 C82,183 54,178 42,160 Z`;
  const dorsal = 'M136,122 C146,98 160,80 186,66 C181,88 184,110 198,132 Z';
  const flukes = 'M249,208 C240,220 224,236 204,246 C226,252 248,247 264,234 C280,228 292,212 297,190 C283,193 270,200 261,207 Z';
  const flipper = 'M92,178 C86,200 96,226 120,238 C138,230 140,204 126,182 Z';
  keyed(c, rim, 2.6, [[INK, flukes], [INK, dorsal], [INK, body]]);
  inside(c, body, () => {
    c.save();
    c.setLineDash([42, 5, 18, 4]);
    for (const drop of [7, 13, 20]) {
      c.save();
      c.translate(0, drop);
      line(c, SHEEN, 2, back);
      c.restore();
    }
    c.restore();
    fill(c, '#8db9c0', 'M190,122 C210,126 228,144 236,164 C222,154 210,156 202,148 C196,141 194,132 190,122 Z');
    fill(c, white, 'M34,158 C58,166 84,164 104,169 C134,178 158,172 184,158 C188,172 206,184 240,198 L212,216 L36,204 Z');
    engrave(c, '#7fb0b4', [[62, 174, 108, 183, 2.6, -1], [116, 186, 186, 186, 2.8, -2], [172, 178, 214, 189, 2.4, -2]]);
  });
  engrave(c, SHEEN, [[150, 116, 180, 76, 4, -4], [164, 118, 180, 88, 3, -3], [252, 214, 222, 240, 3.4, -2], [264, 212, 288, 198, 3.4, 1]]);
  oval(c, white, 85, 143, 16.5, 7, -0.32);
  oval(c, SHEEN, 66, 155, 3);
  keyed(c, rim, 1.8, [[INK, flipper]]);
  engrave(c, SHEEN, [[104, 190, 116, 230, 3.4, 4], [114, 190, 126, 224, 3.4, 3]]);
}

function tideglass(c: Ctx): void {
  const [FOAM, DEEP] = ['#f7ffe8', '#052438'];
  sky(c, '#083349', 196, 10, [[308, '#0b4b62'], [248, '#10687b'], [188, '#1f8d97'], [130, '#4fb9b2'], [80, '#93dcc8'], [34, FOAM]]);
  // Shafts of light from the surface.
  fill(c, 'rgba(247,255,232,0.17)', 'M150,18 L120,18 L10,250 L74,300 Z M184,18 L166,18 L120,330 L190,330 Z M214,18 L236,18 L312,300 L250,330 Z M262,18 L282,18 L320,150 V210 Z');
  engrave(c, FOAM, [[70, 26, 156, 26, 4], [110, 36, 176, 36, 4], [214, 34, 296, 34, 4], [236, 25, 300, 25, 4], [232, 46, 274, 46, 3], [128, 48, 160, 48, 3]]);
  engrave(c, '#2b8d99', strew(20, 214, 322, 40, 2.6));
  // Kelp, at both edges.
  const KELP = [[30, 196, 1, '#0a4a55'], [46, 262, -1, DEEP], [22, 236, 1, DEEP], [292, 254, -1, '#0a4a55'], [276, 292, 1, DEEP], [299, 278, -1, DEEP]] as const;
  for (const [x, top, d, ink] of KELP) {
    line(c, ink, 4, `M${x},334 Q${x + d * 9},${(top + 334) / 2} ${x},${top}`);
    engrave(c, ink, times(Math.floor((330 - top) / 9), (i): Cut => {
      const [e, y] = [i % 2 ? 1 : -1, top + 8 + i * 9];
      return [x + d * 4, y + 6, x + d * 4 + e * 19, y - 11, 8, e * 2];
    }));
  }
  fill(c, DEEP, 'M18,330 V316 Q60,306 104,319 T196,322 T302,314 V330 Z');

  place(c, 0, -8, 1, 0, () => orca(c, '#fffdf0', '#c6f3e2'));
  // A calf's patches are apricot for its first year.
  place(c, 166, 281, 0.47, 0, () => {
    c.translate(-160, -165);
    orca(c, '#ffcf98', '#a9e6d8');
  });
  for (const [x, y, r] of [[48, 128, 4.5], [38, 112, 3], [52, 100, 6], [44, 82, 3.4], [100, 254, 3.4], [92, 240, 4.6]]) ring(c, FOAM, 1.8, x, y, r);
  engrave(c, '#ffb67d', [[236, 270, 256, 266, 6], [250, 284, 270, 281, 6], [256, 256, 274, 252, 5], [262, 300, 279, 297, 5]]);
}

// ---------------------------------------------------------------------------
// 7. Kiln Point

/** One of the painted silos, with its mural drawn on it. */
function silo(c: Ctx, x: number, y: number, ink: string, mural: () => void): void {
  const d = `M${x},${y} A33,9 0 0 1 ${x + 66},${y} V290 H${x} Z`;
  keyed(c, '#241a3e', 2.4, [[ink, d]]);
  inside(c, d, () => {
    mural();
    box(c, 'rgba(36,26,62,0.34)', x + 47, y - 10, 19, 160);
    line(c, 'rgba(36,26,62,0.3)', 1.6, times(6, (i) => `M${x},${y + 14 + i * 24} Q${x + 33},${y + 22 + i * 24} ${x + 66},${y + 14 + i * 24}`).join(' '));
    engrave(c, '#fff0cc', [[x + 6, y + 4, x + 6, 284, 4]]);
  });
  oval(c, '#fff0cc', x + 33, y, 31, 7);
  oval(c, '#a9698a', x + 34, y + 1.4, 27, 5);
}

function kilnPoint(c: Ctx): void {
  const [DARK, AMBER, CREAM, CORAL] = ['#241a3e', '#ffbf38', '#fff0cc', '#ee5b3f'];
  sky(c, '#27315f', 206, 122, [[214, '#3f4479'], [164, '#6c5a92'], [116, '#b57a99'], [82, '#eda58f'], [50, '#ffe9b8']]);
  engrave(c, '#ffd0a0', fan(206, 122, 56, 78, 0, (TAU * 39) / 40, 40, 2.8));
  engrave(c, '#eda58f', [[172, 144, 248, 144, 5], [164, 154, 232, 154, 5], [226, 108, 306, 108, 5], [244, 98, 302, 98, 4]]);
  stars(c, CREAM, [[84, 36, 5], [268, 34, 5], [40, 104, 5], [156, 30, 3.4], [292, 62, 3.4], [78, 92, 3.4]]);
  // The old bottle kiln and the sheds.
  box(c, '#4b3464', 160, 262, 142, 28);
  fill(c, '#4b3464', 'M166,264 L180,250 L194,264 L208,250 L222,264 L236,250 L250,264 Z');
  fill(c, '#70304f', 'M262,290 V256 C262,236 274,226 275,196 H291 C292,226 304,236 304,256 V290 Z');
  courses(c, '#a24d5b', 266, 34, 238, 290, 7, 7);
  box(c, '#a24d5b', 272, 194, 22, 5);

  silo(c, 24, 150, '#1f9793', () => {
    for (const [r, ink] of [[42, '#176b78'], [33, CREAM], [24, CORAL], [14, AMBER]] as const) oval(c, ink, 57, 222, r);
    for (const [y, ink] of [[230, '#176b78'], [246, CREAM], [258, '#1f9793'], [272, DARK]] as const) {
      fill(c, ink, `M20,${y} Q31,${y - 12} 42,${y} T64,${y} T86,${y} T108,${y} V300 H20 Z`);
    }
  });
  silo(c, 93, 178, CORAL, () => {
    fill(c, CREAM, 'M126,190 C132,212 151,222 151,250 C151,270 140,280 126,280 C111,280 101,269 101,250 C101,236 109,228 111,214 C118,219 124,208 126,190 Z');
    fill(c, AMBER, 'M127,222 C131,236 141,242 141,257 C141,269 135,275 126,275 C117,275 111,268 111,257 C111,248 116,244 118,237 C122,239 126,232 127,222 Z');
    fill(c, CORAL, 'M126,250 C132,258 133,262 133,266 Q132,273 126,273 Q120,273 119,266 C119,261 122,258 126,250 Z');
  });

  // The crane. The boom's two chords part in the middle and meet at both its ends.
  const [[ax, ay], [bx, by]]: readonly P[] = [[222, 198], [122, 66]];
  const l = Math.hypot(bx - ax, by - ay);
  const chord = (d: number) => times(13, (i): P => {
    const half = d * 8.5 * Math.min(1, i / 2.5, (12 - i) / 5);
    return [ax + ((bx - ax) * i) / 12 - ((by - ay) / l) * half, ay + ((by - ay) * i) / 12 + ((bx - ax) / l) * half];
  });
  const [over, under] = [chord(1), chord(-1)];
  const bars: ReadonlyArray<readonly [wide: number, d: string]> = [
    [7, 'M204,290 L216,226 M268,290 L256,226'], [3.4, 'M208,270 L258,234 M264,270 L214,234'], [9, 'M208,226 H264'],
    [5, 'M224,184 L242,126 L254,184'], [2.4, 'M242,126 L276,190'], [2.2, `M242,126 L${bx},${by}`],
    [2.6, `M${over.map((p, i) => (i % 2 ? under[i] : p).join(',')).join(' L')}`], [4.6, `M${over.join(' L')}`], [4.6, `M${under.join(' L')}`],
  ];
  for (const [wide, d] of bars) line(c, DARK, wide + 4.4, d);
  for (const [wide, d] of bars) line(c, AMBER, wide, d);
  box(c, DARK, 226, 212, 20, 12);
  keyed(c, DARK, 2.4, [[CORAL, 'M260,184 H284 V212 H260 Z'], [AMBER, 'M212,212 V190 L220,180 H262 V212 Z']]);
  fill(c, '#a5e0d4', 'M217,202 V192 L223,185 H233 V202 Z');
  engrave(c, '#c97a1e', [[240, 188, 240, 208, 3], [247, 188, 247, 208, 3], [254, 188, 254, 208, 3]]);
  oval(c, DARK, bx, by, 6.5);
  oval(c, CREAM, bx, by, 3);
  line(c, DARK, 2.8, `M${bx},${by} V98 L99,116 M${bx},98 L145,116 M${bx},98 V116`);
  oval(c, DARK, bx, 97, 5);
  keyed(c, DARK, 2.6, [['#f0924c', 'M98,116 H146 V148 H98 Z']]);
  line(c, '#a84a2c', 2.6, 'M98,127 H146 M98,137 H146');
  line(c, DARK, 7, 'M103,144 L141,120');
  line(c, '#ffc887', 3.4, 'M103,144 L141,120');
  line(c, '#ffc887', 3, 'M101,119 H143 V145 H101 Z');

  // The wharf and the evening on the water.
  box(c, '#39407a', LEFT, 296, WIDE, 34);
  engrave(c, '#8a659a', strew(18, 302, 328, 44, 3));
  engrave(c, '#ffd59a', glints(206, 304, 327, 96, 60, 5, 5));
  for (let x = 34; x < 300; x += 36) {
    box(c, DARK, x - 5, 298, 10, 32);
    box(c, '#b5607a', x - 5, 301, 2.6, 29);
  }
  box(c, DARK, LEFT, 287, WIDE, 14);
  box(c, '#ffb873', LEFT, 287, WIDE, 3.4);
  for (const x of [172, 288]) fill(c, DARK, `M${x - 8},276 H${x + 8} V281 H${x + 4} V289 H${x - 4} V281 H${x - 8} Z`);
}

// ---------------------------------------------------------------------------
// 8. Ram's Ledge

function ramsLedge(c: Ctx): void {
  const [INK, SHADE, BROWN, FOX, TAN, BONE] = ['#301c29', '#592935', '#893f2d', '#c56332', '#f2a94d', '#fff0c9'];
  sky(c, '#ce6153', 82, 91, [[273, '#ef8754'], [207, '#ffab54'], [147, '#ffc365'], [75, '#ffda84'], [34, BONE]]);
  engrave(c, '#fff0b1', fan(82, 91, 40, 69, -3.4, 1.9, 24, 2.7));
  fill(c, BONE, 'M10,146 L50,118 L70,136 L101,84 L159,153 L212,146 L269,92 L322,144 V273 H10 Z');
  fill(c, '#45809a', 'M9,156 L46,130 L45,140 L52,128 L70,151 L97,103 L109,128 L106,109 L164,164 L221,151 L264,109 L280,131 L277,116 L318,153 V268 H9 Z');
  fill(c, '#145b69', 'M12,140 L43,158 L78,187 L225,195 L301,120 L308,168 V248 H10 Z');
  fill(c, '#0c4350', 'M10,171 L52,198 L68,219 L95,234 H12 Z');
  box(c, '#24b7ad', LEFT, 234, WIDE, 96);
  fill(c, '#057689', 'M12,251 L83,269 L57,274 L104,302 L90,303 L145,336 H8 Z');
  engrave(c, '#98efe0', strew(19, 241, 335, 52, 2.7));
  engrave(c, '#fffae0', glints(88, 253, 326, 99, 52, 7, 4.2));
  for (const [x, h] of [[26, 72], [43, 52], [65, 35], [264, 40], [289, 72], [301, 96]]) {
    fill(c, '#07384a', fir(x, 336 - h, 336, h * 0.22));
  }

  // The far horn and the far ear behind the brow.
  keyed(c, INK, 3, [[BROWN, 'M96,146 C80,118 93,77 127,61 C159,45 195,62 204,83 L142,144 Z']]);
  engrave(c, TAN, [[91, 120, 117, 128, 3], [94, 104, 117, 116, 4], [101, 90, 124, 107, 4], [111, 76, 130, 98, 4], [127, 66, 139, 89, 4], [145, 57, 147, 81, 4]]);
  fill(c, SHADE, 'M80,182 Q75,162 88,137 L101,164 Z');
  const body = 'M330,234 Q285,208 244,199 L176,123 L103,130 C87,147 75,164 61,182 Q48,200 33,217 Q22,230 39,240 Q44,254 63,246 L116,222 L166,294 L187,304 L201,337 H330 Z';
  keyed(c, INK, 3, [[SHADE, body]]);
  inside(c, body, () => {
    fill(c, INK, 'M110,214 L141,163 L249,189 L268,244 L184,309 Z');
    fill(c, BROWN, 'M28,233 L46,170 L131,120 L163,150 L146,189 L113,219 L53,250 Z');
    fill(c, FOX, 'M24,231 L55,165 L106,130 L121,154 L90,171 L75,196 L113,178 L74,219 Z');
    fill(c, BONE, 'M23,216 L61,192 L57,207 L83,198 L80,213 L134,194 L49,261 L21,248 Z');
    fill(c, '#dc985b', 'M44,244 L88,229 L129,202 L133,235 L70,255 Z');
    fill(c, FOX, 'M179,308 Q212,305 249,251 L238,272 L279,200 L321,208 V347 H163 Z');
    fill(c, TAN, 'M205,324 Q253,290 289,221 L330,208 L319,281 L310,250 L277,307 L282,287 L236,334 Z');
    engrave(c, '#ec9249', [[113, 182, 92, 201, 4], [136, 177, 102, 202, 5, 3], [144, 173, 124, 193, 4]]);
    engrave(c, '#70312c', [[123, 223, 165, 277, 6, -3], [142, 207, 156, 249, 7], [156, 225, 181, 277, 8, -4], [194, 243, 221, 235, 5, 2], [203, 252, 248, 221, 6, 5], [221, 259, 259, 223, 4, 4], [203, 328, 236, 288, 7, 5], [277, 329, 309, 274, 5]]);
  });
  // White lip, blunt muzzle and the gold of the iris under a pale orbital ridge.
  fill(c, INK, 'M29,226 Q34,212 46,220 Q52,225 44,233 L35,234 Z M35,231 Q49,237 71,228 L59,235 L48,237 L39,235 Z');
  oval(c, BONE, 36, 223, 2.7, 1.8);
  fill(c, INK, 'M98,172 Q116,154 136,168 Q124,194 98,172 Z');
  oval(c, '#ffb52c', 117, 172, 8, 6);
  oval(c, INK, 118, 173, 7, 2.8);
  oval(c, BONE, 114, 169, 2.3);
  engrave(c, '#ffdd94', [[96, 162, 133, 159, 6, -3], [48, 213, 77, 171, 4, -4]]);
  keyed(c, INK, 2.5, [[TAN, 'M169,151 Q188,134 222,144 Q215,179 183,172 Z']]);
  fill(c, BROWN, 'M175,154 Q192,144 214,149 L203,153 L204,156 L191,155 L199,159 L181,163 Z');

  // The coil narrows towards the ear. Score each growth ring across the curved face, leaving its leading edge in light.
  const horn = (t: number, k: number): P => {
    const a = -2.97 + t * 6.08;
    const r = 75 - 12 * t - 41 * t ** 3 + k * (27 * (1 - t ** 1.5) + 1.4);
    return [190 + Math.cos(a) * r, 159 + Math.sin(a) * r];
  };
  const stripe = (a: number, b: number) => 'M' + [
    ...times(65, i => horn(i / 64, a)), ...times(65, i => horn(1 - i / 64, b)),
  ].join(' L') + ' Z';
  const coil = stripe(-1, 1);
  keyed(c, INK, 3.2, [[BROWN, coil]]);
  fill(c, '#d17a36', stripe(-0.67, 0.94));
  fill(c, '#ffc867', stripe(-0.32, 0.8));
  fill(c, '#ffecac', stripe(0.27, 0.68));
  inside(c, coil, () => {
    const scores = (offset: number, width: number) => times(25, (i): Cut => {
      const t = (i + 0.45) / 25 + offset;
      return [...horn(t, -1), ...horn(t, 1), width * (1 - t * 0.8), 4.5 * (1 - t)];
    });
    engrave(c, '#fff5c4', scores(0.011, 3.2));
    engrave(c, '#793729', scores(0, 5.2));
  });
}

// ---------------------------------------------------------------------------
// 9. Cathedral Reach

function cathedral(c: Ctx): void {
  const [NIGHT, WALL, REEF, BLUE, LIGHT, SUN] = ['#0b1733', '#163458', '#105474', '#07859a', '#76e2dc', '#fff7cf'];
  sky(c, '#ee825e', 191, 122, [[144, '#f99760'], [106, '#ffb669'], [71, '#ffce73']]);
  engrave(c, '#fff39d', fan(191, 122, 38, 67, 0, TAU * 35 / 36, 36, 3.5));

  // Beyond the mouth, ridges and a last sliver of sea.
  fill(c, '#af6271', 'M28,126 L111,154 L127,147 L136,152 L149,145 L165,159 L171,158 L191,170 L225,139 L254,135 V214 H28 Z');
  fill(c, SUN, 'M117,152 L127,147 L136,152 L149,145 L159,154 L149,150 L145,155 L143,151 L137,155 Z');
  fill(c, '#695380', 'M69,133 L100,143 L122,163 L153,173 L191,178 L235,149 L268,145 V215 H57 Z');
  fill(c, '#315277', 'M60,153 L101,161 L119,175 L143,179 L156,188 H210 L242,159 L286,142 V215 H60 Z');
  fill(c, '#ffc664', 'M84,194 L111,186 H225 V220 H84 Z');
  box(c, '#22acb3', LEFT, 193, WIDE, 137);
  engrave(c, LIGHT, strew(25, 196, 260, 50, 2.5));

  // A shaft past a notch in the crown, falling across the launch and breaking up at its bow.
  fill(c, '#ffdc68', 'M223,64 L242,83 L157,245 L91,243 Z');
  fill(c, '#fff49a', 'M224,71 L240,82 L146,244 L104,243 Z');
  fill(c, '#fff9dd', 'M235,76 L136,239 L118,239 Z');
  oval(c, SUN, 191, 122, 32);
  engrave(c, SUN, glints(141, 195, 246, 40, 121, 9, 4));

  // The vault, from the reflected rim back to the deepest recesses.
  const mouth = 'M0,212 L105,201 L94,180 L102,158 L98,140 L111,111 L131,100 L143,83 L172,76 L198,83 L204,80 L218,98 L232,112 L229,124 L236,145 L237,159 L246,170 L229,194 L330,208 V8 H0 Z';
  line(c, '#ffd376', 5, mouth);
  fill(c, BLUE, mouth);
  fill(c, REEF, 'M7,218 L92,201 L77,174 L87,135 L81,142 L93,111 L118,96 L144,70 L119,80 L166,61 L204,71 L177,55 L222,65 L240,95 L251,143 L261,160 L241,199 L320,212 V11 H7 Z');
  fill(c, WALL, 'M0,222 L89,210 L61,178 L68,136 L60,141 L76,102 L103,84 L111,72 L165,46 L122,53 L184,28 L207,43 L234,47 L274,125 L256,71 L293,138 L248,211 L320,223 V6 H0 Z');
  fill(c, NIGHT, 'M5,221 L47,213 L31,172 L49,127 L39,134 L59,95 L94,75 L69,80 L111,50 L177,22 L138,28 L100,42 L122,13 H4 Z M183,13 L225,36 L245,40 L266,77 L248,32 L295,104 L297,154 L278,187 L281,200 L258,215 L318,232 V5 H229 Z');
  fill(c, NIGHT, 'M43,209 L38,185 L54,170 L75,194 L70,192 L91,207 Z M312,173 L274,183 L259,198 L242,204 L222,211 L311,232 Z');
  fill(c, REEF, 'M117,102 L122,122 L126,99 L129,107 L132,92 Z M220,87 L216,118 L208,88 L204,97 L202,79 Z');
  fill(c, NIGHT, 'M67,91 L76,119 L79,89 L85,132 L92,82 L97,101 L102,69 Z M231,35 L241,84 L245,66 L250,93 L254,62 Z');
  engrave(c, BLUE, [[35, 165, 70, 106, 4, -4], [102, 91, 151, 59, 4, -4], [267, 180, 290, 120, 4, -6], [220, 62, 253, 113, 3, -5]]);
  engrave(c, LIGHT, [[81, 180, 94, 134, 3, -3], [117, 103, 138, 85, 3], [235, 109, 245, 153, 3], [233, 193, 245, 166, 4]]);

  // Sea-blue shadows and the wavering reflections.
  fill(c, BLUE, 'M7,200 L112,198 L75,205 L108,210 L69,217 L100,229 L77,232 L122,241 L71,246 L130,259 L140,294 L212,261 L202,249 L253,226 L207,210 L238,191 L315,199 V343 H7 Z');
  fill(c, REEF, 'M13,195 L93,201 L65,209 L78,213 L40,219 L100,244 L71,250 L100,265 L91,271 L168,321 L242,250 L226,244 L267,232 L239,222 L270,213 L223,205 L312,187 V345 H8 Z');
  fill(c, NIGHT, 'M0,201 L77,210 L45,219 L65,230 L34,238 L75,258 L40,260 L86,289 L72,292 L138,325 L187,327 L234,295 L229,288 L276,254 L256,251 L296,229 L258,222 L318,205 V351 H0 Z');
  engrave(c, BLUE, strew(18, 229, 330, 62, 2.7));
  engrave(c, '#0e5776', strew(19, 253, 333, 48, 3.5));
  engrave(c, LIGHT, [[61, 215, 121, 215, 2.7], [169, 209, 237, 209, 3], [208, 233, 267, 233, 3], [69, 282, 139, 282, 2.8]]);
  engrave(c, '#ffe36d', glints(140, 247, 332, 112, 46, 10, 4));
  engrave(c, '#fa6c39', glints(158, 266, 294, 86, 42, 4, 5.7));
  engrave(c, SUN, [[64, 228, 116, 228, 2.6], [155, 222, 204, 222, 3.7], [99, 207, 138, 207, 3.4]]);

  // Low, swept windshield and one person steering into the light.
  fill(c, NIGHT, 'M121,243 L124,224 Q132,217 139,225 L143,231 L149,230 L148,234 L141,236 L138,242 Z');
  oval(c, NIGHT, 135, 217, 6.4);
  fill(c, NIGHT, 'M130,215 Q136,208 146,215 Z M133,217 L141,216 L143,219 L139,220 Z');
  keyed(c, NIGHT, 2.7, [
    [LIGHT, 'M140,241 L150,220 H161 L181,239 Z'],
    ['#ff6424', 'M88,235 Q144,241 219,225 Q209,250 173,257 H104 Z'],
  ]);
  fill(c, '#c72b28', 'M97,246 Q148,254 213,235 Q193,257 171,257 H104 Z');
  line(c, SUN, 4, 'M94,239 Q143,245 211,230 M159,222 L168,234');
  fill(c, SUN, 'M57,261 L19,249 L72,254 L62,244 Q91,253 125,253 L153,258 L129,261 L189,263 L222,257 L188,266 Z M77,246 L65,236 L96,250 Z M200,254 L227,239 L214,251 L249,248 Z');
  engrave(c, LIGHT, [[34, 267, 156, 270, 4], [165, 266, 237, 254, 3.7, 2], [24, 242, 79, 256, 3.4]]);
}

// ---------------------------------------------------------------------------
// 10. Sky Tram

function skyTram(c: Ctx): void {
  const [NAVY, FIR, ICE, SNOW, RED, WINE, CREAM] = ['#142140', '#254773', '#91dce3', '#fffbe9', '#e52b22', '#991734', '#ffe8b0'];
  sky(c, '#2072ad', 234, 95, [[214, '#2e96bf'], [154, '#55bbce'], [99, '#9cdbd8'], [63, '#ffd262'], [35, '#fff8c5']]);
  engrave(c, SNOW, fan(234, 95, 39, 60, 0, TAU * 31 / 32, 32, 3.4));
  engrave(c, SNOW, [[12, 90, 96, 90, 8], [39, 81, 141, 81, 6], [66, 74, 114, 74, 3.5], [249, 111, 312, 111, 5], [271, 103, 306, 103, 4]]);

  // Blue shadows laced through the snowfields.
  fill(c, SNOW, 'M7,174 L84,119 L113,132 L132,112 L170,148 L201,123 L217,126 L247,83 L321,164 V335 H7 Z');
  fill(c, '#709dce', 'M16,180 L84,119 L68,141 L79,137 L33,199 Z M84,119 L113,132 L132,112 L114,159 L99,135 Z M123,190 L201,123 L217,126 L247,83 L201,201 Z M247,83 L321,164 L310,206 L274,147 L283,168 L258,133 L250,136 Z');
  fill(c, '#42669e', 'M222,174 L247,83 L238,143 L231,149 L233,170 L230,202 Z M253,108 L263,131 L274,134 L291,163 L281,155 L296,189 L275,165 L265,161 Z M276,114 L315,160 V174 Z');
  fill(c, SNOW, 'M198,149 L226,119 L220,136 L240,107 L221,156 L219,143 L185,177 Z M248,151 L252,124 L258,151 L266,161 L277,183 L256,161 L258,178 Z');
  fill(c, '#3b628f', 'M1,167 L67,222 L131,261 L166,261 L229,229 L307,171 V271 L175,294 L14,242 Z');
  fill(c, ICE, 'M117,330 L272,226 L307,187 V244 L168,330 Z');
  fill(c, FIR, times(29, i => {
    const base = 299 - Math.abs(14 - i) * 4;
    return fir(13 + 10.5 * i, base - 20 - 36 * spread(i)[0], base + 22, 11);
  }).join(' '));
  fill(c, FIR, 'M18,238 Q89,261 163,295 Q212,282 308,232 V342 H15 Z');
  fill(c, NAVY, times(20, i => {
    const base = 329 - Math.abs(i - 9) * 4;
    return fir(15 + i * 15.7, base - 26 - 39 * spread(i + 2)[0], base + 10, 16);
  }).join(' '));
  fill(c, NAVY, 'M5,279 L179,317 L312,281 V346 H5 Z');
  fill(c, '#6394bd', 'M6,288 Q166,339 320,268 V345 H6 Z');
  fill(c, SNOW, 'M66,304 C116,322 198,299 240,291 L224,301 L242,297 L229,304 L246,303 L232,314 L209,309 L104,325 L45,319 Z');
  engrave(c, '#659ec4', [[57, 302, 152, 310, 3, 4], [158, 316, 218, 309, 2, -2]]);
  fill(c, NAVY, 'M13,236 L66,306 L76,334 V343 H14 Z M308,240 L239,302 L223,342 H312 Z');
  for (const [x, h] of [[20, 140], [42, 103], [67, 56], [239, 62], [264, 96], [299, 154]]) {
    fill(c, NAVY, fir(x, 340 - h, 340, 0.19 * h));
  }

  // The uphill cable, carriage wheels and hinged hanger.
  line(c, FIR, 2.4, 'M0,168 L320,-11');
  line(c, NAVY, 5, 'M0,159 L320,-20');
  place(c, 145, 78, 1, -0.51, () => {
    for (const x of [-25, -13, 13, 25]) {
      oval(c, NAVY, x, -4, 6.5);
      oval(c, SNOW, x, -4, 2);
    }
    line(c, NAVY, 10, 'M-29,5 H29');
    line(c, ICE, 2.5, 'M-28,4 H28');
  });
  line(c, NAVY, 14, 'M148,82 V139');
  line(c, ICE, 4.5, 'M145,85 V135');
  line(c, NAVY, 4.6, 'M99,150 L148,105 L194,135');
  oval(c, NAVY, 148, 83, 8);
  oval(c, RED, 148, 83, 4);
  box(c, RED, 139, 101, 18, 7);

  // The livery dips to a chevron between the headlamps.
  const car = 'M50,148 L169,122 Q176,120 185,122 L243,134 Q250,137 249,148 L244,232 Q243,247 234,249 L185,263 Q174,266 164,263 L60,237 Q49,234 48,224 L42,158 Q41,150 50,148 Z';
  keyed(c, SNOW, 6, [[NAVY, car]]);
  line(c, NAVY, 3.4, car);
  fill(c, RED, 'M41,151 L63,140 L168,117 Q176,115 190,118 L232,127 L247,137 L178,124 Z');
  fill(c, CREAM, 'M48,148 L68,140 L167,118 L182,118 L162,124 Z');
  fill(c, RED, 'M49,202 L146,206 L178,216 L245,206 L244,236 Q243,245 233,247 L181,259 Q177,261 168,259 L60,234 Q53,231 51,226 Z');
  fill(c, WINE, 'M178,216 L245,206 L244,236 Q243,245 233,247 L178,260 Z');
  fill(c, '#ff4927', 'M178,216 L245,206 L244,224 L211,239 L178,240 Z');
  fill(c, WINE, 'M52,220 L178,247 V260 L59,234 Z');
  fill(c, CREAM, 'M50,211 L108,225 L151,224 L177,232 L212,236 L244,220 L244,226 L212,242 L178,243 L94,229 L51,216 Z');
  line(c, NAVY, 2.5, 'M52,220 L178,247 L242,231 M82,202 L85,240 M115,204 L117,248');
  for (const [x, y] of [[193, 243], [231, 233]]) {
    oval(c, NAVY, x, y, 6.6);
    oval(c, SNOW, x, y, 4.2);
  }

  // One reflection across the panes, broken by the dividing posts.
  const glass = 'M49,169 Q49,164 54,163 L73,160 Q78,159 78,164 L80,198 L52,197 Z M84,164 Q84,159 89,158 L111,155 L113,199 L86,198 Z M117,154 L140,150 Q145,149 145,154 L146,201 L119,199 Z M151,154 Q151,148 156,147 L174,144 V210 L152,202 Z M181,144 L236,152 Q243,153 243,160 L240,195 Q240,202 234,203 L186,211 Q180,212 180,206 Z';
  fill(c, '#4189a3', glass);
  inside(c, glass, () => {
    fill(c, ICE, 'M43,157 L177,125 L249,144 V169 L218,159 L175,164 L113,171 L52,184 Z');
    fill(c, '#184471', 'M30,204 L79,186 L96,189 L116,177 L134,180 L150,169 L181,193 L213,179 L228,187 L257,165 V224 H30 Z');
    for (const [x, y] of [[67, 183], [133, 179], [198, 186]]) {
      oval(c, NAVY, x, y, 6.5, 8);
      oval(c, NAVY, x, y + 26, 13, 20);
    }
    fill(c, 'rgba(252,252,225,0.62)', 'M70,149 L86,147 L48,198 Z M141,139 L168,136 L108,209 L93,209 Z M223,134 L239,134 L183,187 L183,175 Z M236,145 L245,146 L213,175 Z');
  });
  place(c, 111, 141, 0.29, -0.19, () => letter(c, SNOW, 'KESTREL', 0, 0, 172));
  line(c, CREAM, 2.8, 'M57,157 L72,154 M148,140 L165,137 M191,135 L200,136 M225,141 L235,142');
  oval(c, NAVY, 143, 225, 11);
  ring(c, CREAM, 1.6, 143, 225, 11);
  fill(c, CREAM, 'M134,221 L141,223 L143,220 L145,223 L152,221 L146,227 L143,227 L143,231 L140,227 Z');
}

// ---------------------------------------------------------------------------
// 11. Polar Night

function polarNight(c: Ctx): void {
  const [MIDNIGHT, BLUE, LILAC, ICE, GOLD, MILK] = ['#101732', '#244374', '#6260a0', '#8ce5e7', '#ffaf47', '#fff2cd'];
  sky(c, '#111739', 80, 146, [[233, '#19204a'], [151, '#252860'], [88, '#353e83'], [53, '#4f5793'], [31, '#7389b2'], [18, MILK]]);
  oval(c, '#7389b2', 72, 139, 16);

  // The hem of the aurora in green, with fine upright cuts reaching up through the violet fringe.
  const hem = 'M-9,141 C63,133 106,39 165,64 C195,77 128,116 183,121 C243,125 271,55 335,47';
  const veil = hem + ' V-32 H-9 Z';
  inside(c, veil, () => {
    line(c, '#4c3a86', 166, hem);
    line(c, '#235184', 128, hem);
    line(c, '#087783', 98, hem);
    line(c, '#0ca583', 62, hem);
    line(c, '#3ce698', 32, hem);
    line(c, '#aff98f', 12, hem);
    engrave(c, 'rgba(193,255,182,0.34)', times(57, (i): Cut => {
      const x = 12 + 5.3 * i;
      const [u, v] = spread(i + 10);
      return [x - 17, 78 * u - 26, x + 1, 132 + v * 10, 1.5 + 4 * v];
    }));
    engrave(c, 'rgba(13,37,82,0.36)', times(31, (i): Cut => {
      const x = 16 + 9.5 * i;
      return [x - 20, 12, x, 74 + 69 * spread(i + 5)[0], 4.3];
    }));
  });
  line(c, '#d3fc93', 2.4, hem);
  fill(c, '#115f74', 'M193,147 C233,138 277,82 309,101 V80 C266,80 241,129 193,147 Z');
  fill(c, '#1db993', 'M217,135 C266,110 276,84 309,99 V92 C274,78 268,108 217,135 Z');
  stars(c, MILK, [[80, 34, 5], [39, 99, 3.1], [135, 86, 4.8], [207, 33, 4], [249, 56, 5.8], [179, 143, 4.4], [278, 128, 4.4], [44, 136, 3.7], [116, 139, 3]]);
  for (let i = 0; i < 22; i++) {
    const [u, v] = spread(i);
    oval(c, '#def3ee', 24 + u * 272, 24 + v * 133, 1 + (i % 3) * 0.27);
  }

  // Moonlit ridge and the firs below it.
  fill(c, LILAC, 'M10,166 L58,206 L102,175 L129,183 L164,163 L192,182 L216,155 L242,172 L276,150 L312,171 V300 H10 Z');
  fill(c, BLUE, 'M12,142 L68,209 L108,161 L122,167 L143,131 L166,159 L177,174 L206,187 L239,140 L278,159 L321,212 V313 H12 Z');
  fill(c, ICE, 'M87,187 L108,161 L122,167 L143,131 L166,159 L149,148 L157,167 L143,148 L131,177 L128,171 L119,179 L108,168 Z M214,176 L239,140 L278,159 L252,155 L241,148 L230,166 L234,154 Z');
  fill(c, MIDNIGHT, 'M8,162 L65,212 L117,177 L143,149 L173,185 L203,190 L261,165 L318,188 V311 H8 Z');
  engrave(c, BLUE, [[96, 203, 137, 170, 5], [154, 170, 182, 213, 9], [234, 194, 271, 173, 6], [23, 192, 70, 231, 6]]);
  fill(c, '#205274', times(28, i => fir(12 + i * 11, 187 + 40 * spread(i)[0], 264, 13)).join(' '));
  fill(c, MIDNIGHT, times(18, i => fir(11 + i * 18, 201 + 38 * spread(i)[1], 285, 18)).join(' '));
  fill(c, BLUE, 'M9,249 L155,282 L310,248 V344 H9 Z');
  fill(c, '#68a2c3', 'M82,279 Q181,268 313,283 V340 H14 V326 Z');

  // Three joined gables, the chimney and the last windows still burning.
  fill(c, '#a8dbdf', 'M226,183 C225,172 194,174 198,161 C202,148 221,158 222,147 Q225,155 211,157 C194,161 223,165 227,171 Q232,176 226,183 Z');
  box(c, MIDNIGHT, 215, 180, 21, 44);
  box(c, '#b55058', 218, 185, 11, 36);
  line(c, '#622741', 1.6, 'M218,193 H230 M218,202 H230');
  box(c, MIDNIGHT, 212, 178, 27, 9);
  box(c, MILK, 213, 178, 25, 4);
  fill(c, '#8a4354', 'M111,275 V240 L142,211 L157,216 L192,184 L226,215 L243,211 L270,240 V275 Z');
  fill(c, MIDNIGHT, 'M115,275 V242 H151 L191,196 L234,242 H267 V275 Z');
  for (const x of [114, 227]) {
    box(c, '#ef6136', x, 243, 42, 26);
    box(c, GOLD, x + 2, 244, 38, 20);
    box(c, MILK, x + 3, 246, 36, 12);
    line(c, '#612637', 3.4, `M${x + 14},243 V271 M${x + 28},243 V271 M${x},255 H${x + 42}`);
  }
  fill(c, '#be453a', 'M163,273 V236 L191,204 L220,236 V273 Z');
  fill(c, GOLD, 'M170,274 V238 L191,214 L212,238 V274 Z');
  fill(c, MILK, 'M174,270 V238 L191,219 L208,238 V270 Z');
  line(c, '#59283c', 4, 'M164,238 H219 M184,225 V272 M200,225 V272');
  const roof = 'M104,241 L137,208 L155,224 L191,184 L227,224 L244,208 L278,241';
  line(c, MIDNIGHT, 14, roof);
  line(c, ICE, 6, roof);
  line(c, MILK, 3.8, 'M105,238 L137,205 M153,222 L191,181 M228,221 L244,205');
  box(c, MIDNIGHT, 108, 270, 166, 8);
  fill(c, '#f3804c', 'M119,278 H149 L117,291 H86 Z M172,278 H209 L224,308 H114 Z M229,278 H258 L286,290 H237 Z');
  fill(c, GOLD, 'M179,278 H206 L206,290 H153 Z');
  fill(c, '#a1cadf', 'M8,308 Q155,289 314,317 V336 H8 Z');
  fill(c, BLUE, 'M9,286 Q73,299 167,312 L103,314 L127,322 H12 Z M309,278 L199,317 L253,312 L185,332 H313 Z');
  for (const [x, y, w] of [[25, 145, 42], [63, 188, 30], [87, 226, 20], [292, 196, 34], [310, 119, 26]]) {
    fill(c, MIDNIGHT, fir(x, y, 350, w));
  }
  engrave(c, MIDNIGHT, [[169, 332, 169, 323, 6], [180, 321, 181, 314, 5], [174, 312, 177, 306, 4], [186, 304, 186, 299, 3]]);
}

// ---------------------------------------------------------------------------
// The sheet they all share

const [OVER, UNDER] = ['A5.75,5.75 0 0 1', 'A5.75,5.75 0 0 0'];
/** The alphabet: every letter's width, and its strokes, 5 wide on a body 26 high. Slanted strokes run past the body, which trims them. */
const LETTERS: Readonly<Record<string, readonly [wide: number, d: string]>> = {
  ' ': [7, ''],
  "'": [6, 'M3,0 L2,9'],
  7: [14, 'M0,2.5 H10.8 L3.4,30'],
  A: [16.5, `M2.5,26 V8.25 ${OVER} 14,8.25 V26 M2.5,16.5 H14`],
  C: [16.5, `M14,8.25 ${UNDER} 2.5,8.25 V17.75 ${UNDER} 14,17.75`],
  D: [16.5, `M2.5,2.5 H8.25 ${OVER} 14,8.25 V17.75 ${OVER} 8.25,23.5 H2.5 Z`],
  E: [14, 'M14,2.5 H2.5 V23.5 H14 M2.5,13 H12'],
  G: [16.5, `M14,8.25 ${UNDER} 2.5,8.25 V17.75 ${UNDER} 14,17.75 V14.5 H8`],
  H: [16.5, 'M2.5,0 V26 M14,0 V26 M2.5,13 H14'],
  I: [5, 'M2.5,0 V26'],
  K: [17, 'M2.5,0 V26 M15.6,-3 L3.6,15 M7.4,10 L15.8,29'],
  L: [13.5, 'M2.5,0 V23.5 H13.5'],
  M: [20, 'M2.5,26 V2 L10,16 L17.5,2 V26'],
  N: [17, 'M2.5,26 V2 L14.5,24 V0'],
  O: [16.5, `M2.5,8.25 ${OVER} 14,8.25 V17.75 ${OVER} 2.5,17.75 Z`],
  P: [16.5, 'M2.5,26 V2.5 H7.75 A6.25,6.25 0 0 1 7.75,15 H2.5'],
  R: [16.5, 'M2.5,26 V2.5 H7.75 A6.25,6.25 0 0 1 7.75,15 H2.5 M7.4,14 L14.6,29'],
  S: [16.5, 'M14,7.75 A5.25,5.25 0 0 0 8.75,2.5 H7.75 A5.25,5.25 0 0 0 7.75,13 H8.75 A5.25,5.25 0 0 1 8.75,23.5 H7.75 A5.25,5.25 0 0 1 2.5,18.25'],
  T: [16, 'M0,2.5 H16 M8,2.5 V26'],
  U: [16.5, `M2.5,0 V17.75 ${UNDER} 14,17.75 V0`],
  W: [20, 'M2.5,0 V24 L10,10 L17.5,24 V0'],
  Y: [16.5, 'M1.2,-3 L8.25,14 L15.3,-3 M8.25,12 V26'],
  Z: [15.5, 'M0.5,2.5 H11.6 L3.9,23.5 H15'],
};

/** A line of lettering about x, its top at y, spaced out as far as `room` lets it be. */
function letter(c: Ctx, ink: string, text: string, x: number, y: number, room: number): void {
  const set = [...text].map((s) => LETTERS[s]);
  const bare = set.reduce((sum, [w]) => sum + w, 0);
  const gap = Math.min(9, (room - bare) / Math.max(1, set.length - 1));
  const long = bare + gap * (set.length - 1);
  c.save();
  c.lineCap = 'butt';
  c.lineJoin = 'miter';
  c.miterLimit = 10;
  c.translate(x - long / 2, y);
  c.beginPath();
  c.rect(-3, 0, long + 6, 26);
  c.clip();
  for (const [w, d] of set) {
    line(c, ink, 5, d);
    c.translate(w + gap, 0);
  }
  c.restore();
}

function perforated(): Path2D {
  const p = new Path2D();
  const corners: readonly P[] = [[0, 0], [W, 0], [W, H], [0, H]];
  corners.forEach(([x, y], side) => {
    const a = (side * Math.PI) / 2;
    const n = (side % 2 ? H : W) / PITCH;
    // The last hole of each edge is the corner's, of which the paper has only a quarter.
    for (let k = 1; k <= n; k++) {
      p.arc(x + Math.cos(a) * PITCH * k, y + Math.sin(a) * PITCH * k, HOLE, a + Math.PI, k < n ? a : a + Math.PI / 2, true);
    }
  });
  p.closePath();
  return p;
}

interface Stamp { name: string; ink: string; draw: (c: Ctx) => void }
const STAMPS: readonly Stamp[] = [
  { name: 'AZUR PIER', ink: '#4a1a4f', draw: azurPier },
  { name: 'EAST ELM', ink: '#8a3022', draw: eastElm },
  { name: 'HILLCREST', ink: '#18244f', draw: hillcrest },
  { name: 'DRY CREEK', ink: '#a92a22', draw: dryCreek },
  { name: 'NARROWS', ink: '#0a4d3f', draw: narrows },
  { name: 'CEDAR MARKET', ink: '#14585c', draw: cedarMarket },
  { name: 'TIDEGLASS', ink: '#083a50', draw: tideglass },
  { name: 'KILN POINT', ink: '#33295c', draw: kilnPoint },
  { name: "RAM'S LEDGE", ink: '#632c25', draw: ramsLedge },
  { name: 'CATHEDRAL', ink: '#0f3751', draw: cathedral },
  { name: 'SKY TRAM', ink: '#9f2435', draw: skyTram },
  { name: 'POLAR NIGHT', ink: '#18385a', draw: polarNight },
];

/**
 * Stamp `id` (0 to 11, in the order of STAMPS), its top left corner at (x, y), `width` wide and 1.25 `width` tall with its
 * perforations. Nothing is drawn outside the paper, nor for any other id.
 */
export function drawStamp(c: CanvasRenderingContext2D, id: number, x: number, y: number, width: number): void {
  const stamp = STAMPS[id];
  if (!stamp) return;
  c.save();
  c.translate(x, y);
  c.scale(width / W, width / W);
  c.setLineDash([]);
  c.lineDashOffset = 0;
  c.lineCap = c.lineJoin = 'round';
  c.shadowColor = 'transparent';

  const sheet = perforated();
  c.fillStyle = PAPER;
  c.fill(sheet);
  c.clip(sheet);
  c.strokeStyle = 'rgba(96,70,40,0.3)';
  c.lineWidth = 1.6;
  c.stroke(sheet);

  c.save();
  c.beginPath();
  c.rect(LEFT, TOP, WIDE, TALL);
  c.clip();
  stamp.draw(c);
  // Where the ink missed the paper.
  for (let i = 0; i < 70; i++) {
    const [u, v] = spread(i);
    oval(c, 'rgba(255,248,226,0.34)', LEFT + u * WIDE, TOP + v * TALL, 0.5 + ((i * 7) % 5) * 0.12);
  }
  c.restore();

  fill(c, PAPER, 'M17,17 H62 V50 Q62,66 46,66 H17 Z');
  letter(c, stamp.ink, '7', 38, 29, 20);
  box(c, stamp.ink, LEFT, 336, WIDE, 46);
  letter(c, PAPER, stamp.name, W / 2, 346, 258);
  c.restore();
}

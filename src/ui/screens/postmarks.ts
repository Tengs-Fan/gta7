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
// 12. Windward Hall

function windward(c: Ctx): void {
  const [NIGHT, PLUM, CEDAR, SUN, CLOTH, SKY] = ['#191d46', '#643663', '#d65535', '#ffcd72', '#fffae8', '#93c8dc'];
  sky(c, '#683d80', 220, 92, [[209, '#a94670'], [161, '#d9555f'], [122, '#f97750'], [86, '#ffa34e'], [47, '#ffe9a9']]);
  engrave(c, SUN, fan(220, 92, 51, 82, 0, TAU * 39 / 40, 40, 3.7));
  engrave(c, '#ffad70', [[3, 83, 58, 83, 4], [15, 75, 101, 75, 5], [70, 34, 156, 34, 5], [100, 42, 144, 42, 3], [254, 104, 309, 104, 5]]);
  fill(c, '#ab4861', 'M7,136 L30,128 L55,142 L93,122 L127,143 L175,131 L196,142 L252,123 L265,128 L310,108 V234 H7 Z');
  fill(c, PLUM, 'M6,152 L47,144 L85,159 L123,151 L172,163 L204,150 L227,157 L269,148 L308,127 V218 H6 Z');
  box(c, '#365284', LEFT, 204, WIDE, 126);
  engrave(c, '#ee7881', strew(20, 208, 330, 41, 2.6));
  engrave(c, SUN, glints(266, 216, 332, 87, 34, 15, 4.7));

  // The floatplane climbs out over the harbour.
  place(c, 191, 62, 0.91, -0.16, () => {
    line(c, NIGHT, 2.8, 'M-20,6 L-9,23 L6,6 L21,19 L31,4 M-6,5 L-3,19 M19,5 L22,20');
    fill(c, NIGHT, 'M-32,22 L17,21 L31,18 L26,24 L14,27 H-24 Z M-15,17 H30 L46,14 L42,19 L28,21 H-7 Z');
    fill(c, NIGHT, 'M-73,-24 H-63 L-47,-7 L-11,-7 L-6,-14 H14 L22,-6 H33 Q40,-6 40,3 Q36,11 5,11 L-63,1 L-83,-4 L-66,-7 Z');
    fill(c, NIGHT, 'M-7,-12 L-42,-34 H-27 L13,-15 L43,-16 L58,-12 L14,-9 Z');
    fill(c, SUN, 'M4,-11 H13 L19,-5 H4 Z M-6,-4 H1 V-11 H-3 Z M-50,-3 L22,1 L27,4 Z');
    for (const x of [-23, -17, -11]) box(c, SUN, x, -5, 3.5, 3.5);
    line(c, NIGHT, 2.6, 'M37,1 H46');
    engrave(c, NIGHT, [[46, -8, 46, 12, 3.3]]);
  });

  // The piles, the shadow under the wharf and long slivers of reflected light.
  fill(c, NIGHT, 'M8,246 L294,218 L274,227 L300,229 L280,234 L287,239 L253,245 L273,249 L230,255 L251,260 L202,274 L216,279 L152,286 L213,289 L120,304 L143,310 L36,329 L7,320 Z');
  engrave(c, PLUM, strew(15, 254, 332, 66, 4.2));
  for (let i = 0; i < 6; i++) {
    const [x, y, k] = [40 + 58 * i - 1.65 * i * i, 269 - 9 * i, 1 - i * 0.075];
    box(c, NIGHT, x - 6 * k, y - 10, 13 * k, 34 * k);
    box(c, CEDAR, x - 4 * k, y, 3 * k, 20 * k);
    engrave(c, i % 2 ? '#6fb4d1' : '#e46654', glints(x, y + 20 * k, y + 65 * k, 42 * k, 14 * k, 7, 2.8 * k));
  }
  fill(c, NIGHT, 'M0,186 L44,195 L280,170 V220 L301,219 V225 L38,275 L0,262 Z');
  fill(c, CEDAR, 'M2,243 L41,258 L281,216 L303,219 L38,268 L0,255 Z');
  line(c, SUN, 2.6, 'M4,255 L39,268 L302,219');
  line(c, SKY, 2.6, 'M6,211 L41,222 M6,230 L41,243 M17,207 V249 M29,209 V253');

  // Each bay has a curved seam between spars, with the seaward point higher than the landward one.
  for (let i = 4; i >= 0; i--) {
    const [x, y, w] = [41 + 56 * i - 1.55 * i * i, 208 - 5 * i, 54.45 - 3.1 * i];
    place(c, x, y, w / 55, 0, () => {
      c.transform(1, -5 / w, 0, 1, 0, 0);
      c.save();
      c.scale(1, (49 - 3.45 * i) * 55 / (46 * w));
      box(c, '#35648b', 0, 0, 55, 46);
      fill(c, SKY, 'M0,4 H53 V11 H32 L10,26 H0 Z');
      fill(c, NIGHT, 'M0,46 V29 L31,14 L47,14 L56,9 V46 Z');
      line(c, CLOTH, 1.7, 'M0,21 H55 M2,3 V46 M15,3 V46 M28,3 V46 M41,3 V46 M54,3 V46');
      box(c, CEDAR, 1, 23, 11, 25);
      box(c, SUN, 1, 23, 3, 25);
      box(c, SUN, 17, 26, 8, 11);
      box(c, '#fe8460', 30, 26, 9, 11);
      c.restore();
      c.scale(1, 1 - i * 0.051);
      const sail = 'M-23,-61 Q12,0 24,-115 Q31,-31 56,0 Q32,-17 0,0 Q-6,-31 -23,-61 Z';
      keyed(c, NIGHT, 2, [[CLOTH, sail]]);
      fill(c, '#6288b4', 'M-23,-61 Q12,0 24,-115 Q17,-29 0,0 Q-6,-31 -23,-61 Z');
      fill(c, SKY, 'M24,-115 Q17,-29 0,0 Q17,-14 27,-9 Z');
      engrave(c, '#5c85b1', [[24, -93, 6, -7, 2.7, -6], [25, -80, 19, -10, 2.4, -2]]);
      engrave(c, SKY, [[27, -67, 40, -11, 2.3, 2], [0, -31, -1, -12, 2]]);
      line(c, CLOTH, 2.5, 'M24,-115 L27,-3 M0,0 H55');
      oval(c, SUN, 24, -116, 2.2);
    });
  }
  keyed(c, NIGHT, 1.8, [[CLOTH, 'M-15,129 Q50,209 65,92 Q54,184 41,208 L-24,184 Z']]);
  engrave(c, SKY, [[55, 144, 23, 199, 3, -6], [58, 147, 32, 201, 3, -3]]);
  place(c, 165, 217, 0.44, -0.132, () => {
    box(c, NIGHT, -139, -9, 278, 46);
    letter(c, SUN, 'WINDWARD HALL', 0, 0, 251);
  });
}

// ---------------------------------------------------------------------------
// 13. Saltworks

function saltworks(c: Ctx): void {
  const [IRON, ENAMEL, COPPER, GOLD, CREAM, LIT] = ['#0b242a', '#145156', '#bd672d', '#ffb543', '#fff0bb', '#fffbe9'];
  sky(c, '#162441', 253, 85, [[210, '#233a57'], [148, '#285572'], [95, '#397b85'], [60, '#61a49f'], [32, CREAM]]);
  engrave(c, '#a9d2a9', fan(253, 85, 35, 57, 0, TAU * 31 / 32, 32, 2.5));
  stars(c, CREAM, [[78, 40, 4], [201, 57, 5.4], [297, 27, 4], [103, 104, 4.2], [177, 28, 3]]);
  fill(c, '#214153', 'M10,173 L80,134 L116,163 L158,151 L220,179 L241,168 L260,136 L279,151 L313,121 V274 H10 Z');
  fill(c, '#9bc8b5', 'M235,172 L260,136 L279,151 L261,144 L267,158 L257,149 L255,157 L253,151 Z');

  // Gables, chimneys, light spilling out under a striped awning.
  for (const [x, y] of [[77, 186], [278, 185], [34, 123]]) {
    const gable = `M${x - 37},${y} L${x},${y - 37} L${x + 37},${y} Z`;
    box(c, '#702931', x + 18, y - 39, 12, 41);
    brick(c, x - 37, y, 74, 3, '#a0382c', '#67242a');
    fill(c, '#a0382c', gable);
    inside(c, gable, () => courses(c, '#702931', x - 37, 74, y - 35, y, 7, 9));
    line(c, IRON, 6, `M${x - 40},${y} L${x},${y - 40} L${x + 40},${y}`);
    if (x !== 77) {
      oval(c, IRON, x, y - 13, 8);
      oval(c, GOLD, x, y - 13, 5.6);
    }
  }
  box(c, IRON, 18, 201, 56, 66);
  box(c, GOLD, 18, 218, 50, 36);
  line(c, COPPER, 4, 'M36,220 V253 M54,220 V253 M18,232 H69');
  for (let x = 9; x < 72; x += 10) fill(c, x % 20 === 9 ? CREAM : ENAMEL, `M${x},197 h10 l8,21 h-10 Z`);

  box(c, '#b34732', LEFT, 263, WIDE, 67);
  for (let i = 0; i < 6; i++) {
    const y = 267 + 5 * i + i * i;
    courses(c, '#742735', 5 + 18 * (i % 2), 312, y, y + 1, 5, 17 + 4 * i);
  }
  engrave(c, '#e9793d', glints(65, 265, 332, 87, 37, 9, 4));
  oval(c, '#602334', 174, 305, 83, 13);
  oval(c, COPPER, 174, 304, 74, 10);
  oval(c, IRON, 174, 304, 69, 8);

  // The three globes and a basket of fuchsias.
  line(c, IRON, 6, 'M70,141 V288 M40,169 Q70,197 100,169');
  line(c, GOLD, 1.7, 'M68,188 V277 M38,170 Q70,198 102,170');
  fill(c, IRON, 'M59,292 L66,236 H74 L81,292 Z');
  box(c, COPPER, 60, 278, 20, 5);
  for (const [x, y, r] of [[40, 156, 11], [100, 156, 11], [70, 129, 14]]) {
    oval(c, 'rgba(255,185,62,0.25)', x, y, r + 8);
    box(c, IRON, x - 6, y + r - 2, 12, 7);
    oval(c, GOLD, x, y, r + 1);
    oval(c, LIT, x, y - 1, r - 1);
  }
  line(c, IRON, 2, 'M93,176 L80,205 H108 Z');
  fill(c, ENAMEL, 'M78,204 Q95,236 110,204 Z');
  for (let i = 0; i < 14; i++) {
    const [u, v] = spread(i);
    oval(c, ['#ff5759', '#eab440', '#669752'][i % 3], 78 + u * 32, 198 + v * 13, 4.1);
  }

  // Scrolls of steam bending west in the breeze.
  fill(c, '#9acec7', 'M171,84 Q168,72 147,68 C114,63 137,42 116,44 Q98,46 93,31 C113,45 118,22 140,37 C154,48 130,56 164,62 Q180,67 175,84 Z');
  fill(c, LIT, 'M171,85 C168,68 136,67 148,52 C160,36 133,26 115,33 C99,39 85,29 93,18 Q96,29 111,22 C141,6 180,32 163,52 C151,67 185,63 176,85 Z');
  engrave(c, '#a1d3c8', [[168, 59, 175, 34, 4, 4], [133, 72, 119, 54, 4, -4]]);

  // Cast iron and bevelled glass around the brass wheel and pendulum.
  keyed(c, GOLD, 2.2, [[IRON, 'M139,193 H209 V272 H214 V296 H220 V304 H128 V296 H134 V272 H139 Z']]);
  box(c, ENAMEL, 146, 205, 56, 62);
  line(c, COPPER, 7, 'M142,207 V267 M206,207 V267 M135,271 H213');
  line(c, GOLD, 2.5, 'M140,207 V267 M204,207 V267 M134,269 H214 M136,293 H212');
  line(c, GOLD, 3.4, 'M170,211 L181,251');
  oval(c, COPPER, 181, 251, 10.6);
  oval(c, GOLD, 179, 249, 8.5);
  for (const [x, y, r] of [[162, 224, 12], [184, 220, 8]]) {
    ring(c, GOLD, 2.7, x, y, r);
    engrave(c, GOLD, fan(x, y, 0, r, 0, TAU * 5 / 6, 6, 2.4));
    oval(c, CREAM, x, y, 3.5);
  }
  fill(c, 'rgba(193,255,237,0.42)', 'M147,211 H164 L147,235 Z M201,214 L166,267 H155 L196,206 H201 Z');
  place(c, 174, 278, 0.34, 0, () => letter(c, GOLD, 'SALTWORKS', 0, 0, 190));

  // The dial at the quarter. Roman figures turn with the minute track.
  for (const [x, y, w] of [[174, 80, 14], [141, 94, 6], [207, 94, 6], [123, 104, 7], [225, 104, 7]]) {
    box(c, COPPER, x - w / 2, y, w, 30);
    box(c, GOLD, x - w / 3, y, w / 3, 25);
    box(c, GOLD, x - w / 2 - 1, y, w + 2, 3);
  }
  keyed(c, GOLD, 2.5, [[IRON, 'M119,115 L174,96 L229,115 V121 H224 V196 H230 V205 H118 V196 H124 V121 H119 Z']]);
  line(c, COPPER, 4, 'M129,126 V192 M219,126 V192 M121,200 H227 M120,117 H228 M151,110 L174,102 L197,110');
  oval(c, GOLD, 174, 158, 44);
  oval(c, CREAM, 174, 158, 40);
  ring(c, IRON, 1.7, 174, 158, 40);
  ring(c, COPPER, 1.4, 174, 158, 21);
  engrave(c, IRON, fan(174, 158, 35, 38, 0, TAU * 59 / 60, 60, 1.6));
  const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  const roman: Record<string, [number, string]> = {
    I: [3.4, 'M0,-32 V-25'], V: [6.4, 'M-2,-32 L0,-25 L2,-32'], X: [6.4, 'M-2,-32 L2,-25 M2,-32 L-2,-25'],
  };
  numerals.forEach((n, i) => place(c, 174, 158, 1, TAU * i / 12, () => {
    const marks = [...n].map(s => roman[s]);
    c.translate(-marks.reduce((sum, [w]) => sum + w, 0) / 2, 0);
    for (const [w, d] of marks) {
      c.translate(w / 2, 0);
      line(c, IRON, 1.85, d);
      c.translate(w / 2, 0);
    }
  }));
  fill(c, IRON, 'M172,161 L160,152 L157,145 L165,146 L177,156 L194,156 L197,158 L194,160 Z');
  oval(c, IRON, 174, 158, 5.3);
  oval(c, COPPER, 174, 158, 2.6);
}

// ---------------------------------------------------------------------------
// 14. Meridian Lookout

function meridian(c: Ctx): void {
  const [INK, BLUE, JADE, GLINT, SNOW, GOLD, RUST] = ['#102c49', '#285477', '#16868b', '#8fe2ce', '#fff9db', '#ffbe54', '#b74c31'];
  sky(c, '#d76462', 120, 119, [[198, '#f38a67'], [156, '#ffad73'], [118, '#ffd480'], [91, '#fff1b3']]);
  engrave(c, SNOW, fan(120, 119, 94, 114, 0, TAU * 55 / 56, 56, 3.4));
  engrave(c, '#ffdb98', [[222, 58, 340, 58, 8], [249, 48, 309, 48, 4.6], [201, 65, 273, 65, 4], [15, 125, 69, 125, 4]]);
  fill(c, INK, 'M214,45 Q226,43 230,49 Q236,41 249,40 Q236,43 231,55 Q226,48 214,45 Z M253,75 Q258,73 264,76 Q268,70 277,70 Q269,73 265,81 Z');

  // The split summit reflected on the east side of the glass.
  fill(c, '#636593', 'M7,154 L50,130 L106,191 L187,155 L204,163 L249,96 L261,113 L270,105 L316,167 V335 H5 Z');
  fill(c, SNOW, 'M166,201 L207,156 L218,151 L249,96 L261,113 L270,105 L309,159 L282,137 L288,154 L269,118 L256,135 L261,120 L251,110 L246,132 L238,128 L224,167 L223,151 L209,173 Z');
  fill(c, '#8c9bc2', 'M180,205 L249,96 L231,140 L235,134 L215,182 L218,158 Z M249,96 L269,131 L258,122 Z M270,105 L297,143 L275,122 L281,149 L266,125 Z');
  fill(c, BLUE, 'M6,197 L45,160 L133,216 L182,189 L209,191 L248,136 L244,148 L263,128 L302,166 V340 H0 Z');
  fill(c, SNOW, 'M215,184 L248,136 L244,148 L263,128 L277,143 L263,136 L246,168 L250,150 Z');

  // Two circular decks seen from below. The divisions of the windows follow the ellipse of each rim.
  keyed(c, INK, 1.7, [[SNOW, 'M131,72 L135,37 H137 L141,72 Z']]);
  oval(c, RUST, 136, 35, 4.6);
  oval(c, SNOW, 135, 34, 1.9);
  const drum = 'M52,92 A84,29 0 0 1 220,92 L211,126 A75,26 0 0 1 61,126 Z';
  keyed(c, INK, 3, [[JADE, drum]]);
  inside(c, drum, () => {
    fill(c, BLUE, 'M54,118 Q116,85 207,89 L221,71 V154 H63 Z M148,60 H232 V157 H148 Z');
    fill(c, GLINT, 'M48,121 L106,61 H133 L72,132 Z M100,109 L152,58 H165 L115,109 Z');
    fill(c, INK, 'M49,112 A87,27 0 0 1 223,112 V158 H48 Z');
    for (let i = 0; i <= 20; i++) {
      const a = i * Math.PI / 20;
      const [u, v] = [Math.cos(a), Math.sin(a)];
      line(c, i % 2 ? SNOW : GOLD, i % 2 ? 1.6 : 3, `M${136 + 83 * u},${92 - 29 * v} L${136 + 75 * u},${126 - 26 * v}`);
    }
    line(c, INK, 10, 'M52,95 A84,29 0 0 1 220,95 M57,112 A79,27 0 0 1 215,112');
    line(c, GOLD, 5.5, 'M52,94 A84,29 0 0 1 220,94 M57,112 A79,27 0 0 1 215,112');
    line(c, SNOW, 2.3, 'M52,93 A84,29 0 0 1 220,93 M57,111 A79,27 0 0 1 215,111');
  });
  oval(c, INK, 136, 126, 75, 26);
  line(c, GOLD, 2.3, 'M61,126 A75,26 0 0 1 211,126');
  for (let i = 0; i < 36; i++) {
    const a = TAU * i / 36;
    line(c, GOLD, 1.7, `M136,123 L${136 + 74 * Math.cos(a)},${126 + 25 * Math.sin(a)}`);
  }
  keyed(c, INK, 2.4, [[SNOW, 'M103,126 Q136,111 169,126 L160,141 L165,338 H107 L112,141 Z']]);
  fill(c, '#e8a360', 'M135,119 L169,126 L160,141 L165,338 H135 Z');
  fill(c, BLUE, 'M149,121 L169,126 L160,141 L165,338 H153 L151,142 Z');
  line(c, '#cf7648', 2.5, 'M110,124 L118,142 L113,333 M122,122 L126,141 L124,338 M144,122 V329');
  line(c, SNOW, 3, 'M138,121 V329 M150,123 L155,146 L159,333');
  engrave(c, GOLD, [[105, 129, 113, 139, 3], [117, 120, 121, 137, 2.5]]);
  stars(c, SNOW, [[83, 83, 12], [72, 81, 3]]);

  // Tiers of balconies converge towards the lookout.
  const block = (x: number, y: number, w: number, tilt: number, lit: string, shade: string) => place(c, x, y, 1, 0, () => {
    c.transform(1, -tilt / w, -tilt / 145, 1, 0, 0);
    box(c, INK, -3, -5, w + 6, 217);
    box(c, lit, 0, 0, w, 210);
    box(c, shade, w * 0.64, 0, w * 0.36, 210);
    fill(c, 'rgba(237,255,214,0.45)', `M0,32 L${w * 0.64},8 V24 L0,64 Z M0,69 L${w * 0.64},31 V39 L0,79 Z`);
    line(c, GLINT, 2.4, times(14, i => `M-1,${i * 12} h${w + 2}`).join(' '));
    for (let i = 0; i < 4; i++) box(c, INK, w * (i + 1) / 5, 1, 1.8, 208);
    box(c, SNOW, 0, -3, w, 4);
    box(c, RUST, w * 0.62, -3, 5, 210);
    box(c, GOLD, w * 0.62, -3, 2, 210);
  });
  block(165, 197, 51, -9, JADE, BLUE);
  block(27, 177, 53, 7, '#438faf', BLUE);
  block(75, 251, 42, 3, JADE, INK);
  block(4, 246, 62, 12, BLUE, INK);
  block(128, 297, 69, 6, BLUE, INK);
  block(225, 236, 82, -10, '#2f879e', BLUE);
  place(c, 191, 224, 1, -0.055, () => {
    fill(c, INK, 'M-4,130 V0 Q41,-29 88,0 V130 Z');
    fill(c, JADE, 'M1,130 V1 Q32,-16 57,-11 V130 Z');
    box(c, BLUE, 59, 3, 22, 128);
    for (let row = 0; row < 10; row++) {
      const d = `M0,${15 * row + 2} q42,-25 84,0`;
      line(c, INK, 7.7, d);
      line(c, row ? GLINT : SNOW, 2.7, d);
    }
    box(c, RUST, 52, -11, 7, 148);
    box(c, GOLD, 52, -11, 2.6, 148);
    engrave(c, GLINT, [[11, 3, 11, 107, 3.5], [18, 4, 18, 89, 2.4]]);
  });
}

// ---------------------------------------------------------------------------
// 15. Alder Beach

function alderBeach(c: Ctx): void {
  const [PLUM, WINE, RED, GOLD, SAND, WHITE, SEA] = ['#38213f', '#9b2639', '#ed3822', '#ffbd37', '#ffd587', '#fff8db', '#228192'];
  sky(c, '#b24663', 84, 144, [[209, '#e45b59'], [168, '#f57a4e'], [127, '#ff9a4b'], [94, GOLD], [53, '#fff2b4']]);
  engrave(c, WHITE, fan(84, 144, 59, 89, 0, TAU * 39 / 40, 40, 3.8));
  engrave(c, SAND, [[24, 104, 99, 104, 4], [14, 113, 67, 113, 4], [197, 58, 296, 58, 5.6], [236, 51, 312, 51, 3.4]]);
  fill(c, '#a75167', 'M4,125 L71,161 L110,157 L162,133 L220,148 L277,113 L326,135 V179 H4 Z');
  fill(c, '#644362', 'M7,151 L74,170 L131,159 L192,149 L221,157 L276,135 L312,147 V184 H6 Z');
  box(c, SEA, LEFT, 173, WIDE, 158);
  box(c, '#415177', LEFT, 173, WIDE, 30);
  engrave(c, '#55c2bc', strew(31, 177, 258, 55, 3.6));
  engrave(c, SAND, glints(83, 174, 246, 88, 38, 13, 4.6));

  // A bulk carrier at anchor against the sun, with its derricks folded.
  fill(c, PLUM, 'M28,165 H38 V143 H53 V164 H119 L130,159 L124,177 H34 Z');
  box(c, PLUM, 34, 141, 23, 6);
  box(c, PLUM, 39, 135, 5, 7);
  box(c, SAND, 38, 144, 15, 2.2);
  line(c, PLUM, 2.6, 'M49,142 V127 M44,132 H54 M70,164 V139 L89,147 M98,164 V140 L116,148 M58,161 H123');
  line(c, PLUM, 1.2, 'M69,141 L60,162 M70,145 L89,147 V160 M98,145 L116,148 V159');
  fill(c, '#d94935', 'M32,172 H126 L124,177 H34 Z');
  engrave(c, PLUM, glints(75, 179, 189, 91, 50, 3, 3));

  // The swash curves in behind the stand. Cut ends show the growth rings in the drift logs.
  const beach = 'M0,269 C49,251 42,234 110,238 C174,241 189,211 265,218 L323,209 V338 H0 Z';
  line(c, WHITE, 13, beach);
  fill(c, SAND, beach);
  engrave(c, WHITE, [[8, 249, 70, 229, 4, -4], [32, 246, 102, 226, 3.6, -6], [120, 223, 209, 199, 5.4, 7]]);
  engrave(c, '#ed9e53', strew(26, 260, 333, 36, 2.7));
  fill(c, '#d7764b', 'M98,283 L150,261 L256,254 L338,271 V288 L263,276 L183,288 Z');
  for (const [x, y, k] of [[70, 257, 0.53], [109, 310, 1.14], [314, 298, 0.86]]) {
    place(c, x, y, k, -0.18, () => {
      oval(c, '#d7764b', -30, 12, 65, 8);
      fill(c, PLUM, 'M0,14 H-96 C-111,14 -111,-14 -96,-14 H0 Z');
      fill(c, '#a64131', 'M0,7 L-101,3 L-98,-12 H0 Z');
      oval(c, PLUM, 0, 0, 13, 14);
      oval(c, '#ef9752', 0, 0, 10, 11);
      ring(c, '#a64131', 1.5, 0, 0, 6);
      engrave(c, PLUM, [[0, 1, 8, -8, 2], [-95, -2, -28, 3, 3]]);
      engrave(c, '#f8ad5c', [[-97, -9, -8, -10, 3], [-76, -5, -29, -6, 2.5]]);
    });
  }

  // The wind lifts the pennant above the corrugated canopy.
  line(c, PLUM, 3.6, 'M163,34 V144');
  keyed(c, WINE, 1.9, [[RED, 'M162,37 C138,37 126,54 96,44 Q116,60 162,70 Z']]);
  fill(c, GOLD, 'M160,43 L143,55 L160,64 Z');
  oval(c, PLUM, 163, 34, 3.7);
  const frame = 'M160,102 V187 L148,259 M255,88 V182 L266,264 M184,107 V194 L176,282 M273,96 V187 L286,272';
  line(c, PLUM, 11, frame);
  line(c, WHITE, 7.5, frame);
  line(c, WINE, 9, 'M158,199 L262,254 M149,249 L251,193');
  line(c, PLUM, 13, 'M184,206 L281,263 M181,269 L273,199');
  line(c, RED, 9, 'M184,206 L281,263 M181,269 L273,199');
  fill(c, PLUM, 'M138,92 L260,72 L294,88 L297,98 L176,118 L138,103 Z');
  fill(c, WHITE, 'M140,96 L256,78 L290,91 L177,111 Z');
  fill(c, RED, 'M137,89 L260,68 L296,85 V96 L176,115 L137,101 Z');
  fill(c, WINE, 'M138,90 L174,102 V114 L138,102 Z');
  line(c, '#ff9751', 3, 'M139,89 L176,102 L295,84');
  line(c, PLUM, 5, 'M203,145 V180 M247,140 V173');
  line(c, RED, 6, 'M199,138 L253,132 M199,148 L253,142 M199,158 L253,152');
  for (const h of [143, 159, 174]) {
    const rail = `M151,${h - 4} L181,${h + 5} L280,${h - 6}`;
    line(c, PLUM, 8, rail);
    line(c, WHITE, 5, rail);
  }
  fill(c, PLUM, 'M138,169 L170,179 L291,165 V203 L171,216 L138,202 Z');
  fill(c, WINE, 'M140,172 L171,182 V213 L140,200 Z');
  place(c, 174, 182, 1, -0.115, () => {
    box(c, RED, 0, 0, 115, 31);
    box(c, WHITE, 5, 12, 21, 7);
    box(c, WHITE, 12, 5, 7, 21);
    place(c, 54, 10, 0.42, 0, () => letter(c, WHITE, 'RESCUE', 0, 0, 109));
    place(c, 97, 5, 0.8, 0, () => letter(c, WHITE, '04', 0, 0, 36));
  });
  ring(c, PLUM, 12.5, 161, 153, 17);
  ring(c, GOLD, 8.5, 161, 153, 17);
  fill(c, WHITE, 'M157,132 h8 v8.5 h-8 Z M157,165.5 h8 v8.5 h-8 Z M140,149 h8.5 v8 h-8.5 Z M173.5,149 h8.5 v8 h-8.5 Z');
  const ladder = 'M95,284 L137,196 V165 L145,158 M134,290 L176,203 V170 L183,164';
  line(c, PLUM, 9, ladder);
  line(c, WHITE, 5, ladder);
  for (let i = 0; i < 6; i++) {
    const step = `M${136 - 7 * i},${204 + 14 * i} l36,6`;
    line(c, PLUM, 8, step);
    line(c, RED, 5, step);
  }
}

// ---------------------------------------------------------------------------
// 16. Pilot Rock

function pilotRock(c: Ctx): void {
  const [NIGHT, BLUE, SEA, ICE, WHITE, BEAM, GOLD, RED, CRIMSON] = ['#101838', '#294878', '#247da0', '#8cd5de', '#fff8dc', '#fff198', '#ffaf32', '#f43720', '#a61532'];
  sky(c, NIGHT, 184, 82, [[208, '#172855'], [156, '#1c416f'], [111, '#246386'], [74, '#398496'], [47, '#77afaa'], [30, '#d5bc73']]);
  stars(c, WHITE, [[85, 39, 5.5], [124, 64, 4], [219, 31, 3], [255, 47, 6.4], [281, 35, 3.6], [38, 85, 3.7], [108, 151, 4.8], [242, 127, 4], [280, 152, 4.2]]);
  fill(c, BLUE, 'M7,162 L61,143 L95,165 L129,160 L212,165 L239,177 L266,159 L316,173 V235 H8 Z');
  fill(c, '#142b51', 'M0,177 L89,145 L135,179 L188,195 L211,186 L270,201 L312,179 V225 H3 Z');
  box(c, SEA, LEFT, 213, WIDE, 117);
  engrave(c, BLUE, strew(28, 215, 329, 56, 3));
  engrave(c, ICE, glints(278, 216, 265, 65, 27, 11, 3.6));

  // The two beams cut the mist at a shallow angle.
  fill(c, '#dbb866', 'M182,77 L327,58 V112 L182,87 L-5,153 V101 Z');
  fill(c, BEAM, 'M182,77 L325,69 V102 L182,87 L7,137 V107 Z');
  fill(c, WHITE, 'M184,79 L310,80 V89 L184,84 L6,125 V114 Z');
  engrave(c, GOLD, [[11, 99, 157, 80, 2.6], [19, 151, 124, 110, 3.3], [213, 68, 299, 54, 2.7], [214, 95, 306, 115, 3]]);

  // A broken granite wall catches a little light above the breakers.
  fill(c, NIGHT, times(17, i => {
    const x = 2 + 8.7 * i;
    return fir(x, 117 + 0.45 * x + spread(i)[0] * 43, 232, 12);
  }).join(' '));
  fill(c, NIGHT, 'M5,151 L78,205 L149,215 L190,231 L240,245 L266,278 L290,288 L302,311 L252,318 L133,310 L42,321 L6,315 Z');
  fill(c, BLUE, 'M0,259 L38,245 L103,233 L160,246 L194,242 L228,251 L246,280 L218,262 L201,280 L179,266 L150,303 L131,292 L103,314 L84,270 L45,279 L36,310 L5,303 Z');
  fill(c, NIGHT, 'M9,292 L42,258 L78,245 L66,267 L89,256 L95,279 L112,246 L174,254 L146,266 L114,317 L76,328 L13,317 Z');
  fill(c, '#5386a4', 'M33,263 L64,243 L104,233 L92,266 L100,241 L80,251 L85,242 Z M148,302 L178,256 L158,257 L184,245 L203,243 L195,252 L205,264 L183,259 Z M205,278 L225,253 L256,285 L227,264 Z');
  engrave(c, SEA, [[132, 255, 105, 302, 4], [101, 257, 78, 300, 4], [182, 276, 158, 311, 6], [201, 296, 229, 267, 4], [29, 270, 46, 285, 3]]);
  fill(c, BLUE, 'M6,304 L46,288 L71,305 L85,295 L97,288 L109,314 L193,304 L238,275 L262,292 L289,290 L314,310 L287,331 H7 Z');
  fill(c, NIGHT, 'M4,313 L45,294 L62,303 L37,302 L61,318 L99,294 L91,305 L111,312 L139,301 L168,309 L225,295 L239,280 L237,292 L263,304 L283,297 L310,314 V337 H9 Z');
  fill(c, ICE, 'M6,305 Q57,326 122,316 L89,322 L181,315 L160,308 L200,313 L226,308 L208,316 L273,312 L250,299 Q278,311 314,294 V340 H6 Z');
  fill(c, SEA, 'M2,324 Q77,335 134,320 L114,329 L208,319 L192,328 L261,315 L245,326 L320,313 V340 H2 Z');
  fill(c, WHITE, 'M15,287 Q23,300 54,310 Q30,284 47,291 Q41,304 80,314 L52,311 L83,322 Q52,325 14,308 Z M222,315 Q254,320 280,305 Q256,300 254,287 Q268,298 285,297 Q275,292 277,283 Q289,296 303,277 V306 Q280,319 222,315 Z');
  for (const [x, y, r] of [[36, 284, 2.9], [28, 292, 2], [55, 298, 2], [270, 282, 2.4], [278, 273, 1.8], [293, 279, 3.1]]) oval(c, WHITE, x, y, r);
  engrave(c, WHITE, [[39, 313, 108, 318, 3.6, 5], [129, 324, 173, 321, 3], [228, 310, 302, 301, 4, 7]]);

  // White clapboard at the gable and a dormer on the red roof.
  box(c, CRIMSON, 104, 170, 10, 23);
  box(c, WHITE, 102, 169, 13, 3);
  fill(c, CRIMSON, 'M42,203 L88,181 L134,193 V233 L82,235 L42,226 Z');
  fill(c, WHITE, 'M42,203 L62,181 L84,204 V233 L42,226 Z');
  fill(c, RED, 'M62,181 L114,175 L140,197 L83,207 Z');
  line(c, WHITE, 3, 'M36,206 L62,179 L88,207 L139,198 M89,234 V207 M131,230 V199');
  line(c, CRIMSON, 3, 'M36,203 L62,177 L89,204');
  fill(c, WHITE, 'M94,196 V186 L101,178 L109,186 V195 Z');
  line(c, NIGHT, 2, 'M93,187 L101,178 L111,185');
  for (const [x, y, w, h] of [[50, 208, 11, 14], [66, 210, 11, 14], [98, 210, 14, 18], [117, 207, 11, 13], [98, 186, 7, 8]]) {
    box(c, NIGHT, x - 2, y - 2, w + 4, h + 4);
    box(c, BEAM, x, y, w, h);
    box(c, GOLD, x, y + h / 2, w, h / 2);
    line(c, CRIMSON, 1.5, `M${x + w / 2},${y} v${h} M${x},${y + h / 2} h${w}`);
  }

  // The flutes flare into the corbels of the gallery.
  const shaft = 'M147,122 H221 L205,144 L220,235 Q184,246 148,235 L163,144 Z';
  keyed(c, NIGHT, 3.4, [[WHITE, shaft]]);
  fill(c, ICE, 'M147,122 H184 V240 Q164,240 148,235 L163,144 Z');
  fill(c, '#5682a9', 'M149,122 L164,128 L168,144 L157,237 L148,235 L163,144 Z M173,126 H184 L182,144 L181,240 L170,239 L176,144 Z M208,123 L218,125 L205,144 L220,235 L215,237 L200,144 Z');
  fill(c, WHITE, 'M166,124 H172 L174,144 L165,238 L160,237 L171,144 Z M185,123 H203 L198,144 L210,238 L203,239 L193,144 Z');
  for (const [x, y] of [[185, 157], [168, 189], [193, 211]]) {
    box(c, NIGHT, x - 4.5, y - 8, 9, 15);
    box(c, BEAM, x - 2.5, y - 6, 5, 11);
    box(c, RED, x - 6, y + 7, 12, 2.7);
  }
  line(c, NIGHT, 2.7, 'M184,30 V57 M177,34 H191');
  fill(c, RED, 'M190,30 L201,34 L190,38 Z');
  keyed(c, NIGHT, 2.6, [
    [RED, 'M164,123 V98 H160 V92 H164 V70 H160 Q162,59 178,52 V45 H190 V52 Q206,59 208,70 H204 V92 H208 V98 H204 V123 Z'],
  ]);
  fill(c, CRIMSON, 'M165,123 V99 H177 V123 Z M160,70 Q165,57 180,52 L174,70 Z');
  line(c, GOLD, 2.6, 'M187,54 Q196,59 199,67 M182,48 H190');
  box(c, BEAM, 164, 70, 40, 22);
  line(c, NIGHT, 2.7, 'M160,70 H208 M160,93 H208 M168,70 V93 M176,70 V93 M192,70 V93 M200,70 V93');
  oval(c, GOLD, 184, 108, 4.5);
  oval(c, WHITE, 184, 82, 9);
  stars(c, WHITE, [[184, 82, 13.6]]);
  line(c, CRIMSON, 3.4, 'M149,123 V109 H219 V123 M149,116 H219');
  line(c, RED, 2.5, times(9, i => `M${149 + i * 8.75},109 v15`).join(' '));
  line(c, WHITE, 5, 'M146,124 H222');
}

// ---------------------------------------------------------------------------
// 17. The Channel

function theChannel(c: Ctx): void {
  const [INK, BLUE, PINE, JADE, MINT, MILK, SALMON] = ['#06182a', '#215575', '#0c4d54', '#298b88', '#9ed9bc', '#fff8d7', '#ffc187'];
  sky(c, '#448689', 128, 111, [[168, '#60a699'], [127, '#8ec7a8'], [97, '#cee3a8'], [68, '#ffe19b'], [45, MILK]]);
  engrave(c, MILK, fan(128, 111, 48, 65, 0, TAU * 39 / 40, 40, 3));
  engrave(c, '#dbebbf', [[26, 71, 106, 71, 5.4], [51, 79, 119, 79, 4.5], [164, 55, 246, 55, 5.6], [186, 47, 280, 47, 3], [117, 128, 250, 128, 4.6]]);

  // Forested points recede into banks of fog on the far side of the channel.
  fill(c, '#6bb19e', 'M10,107 L56,130 L98,146 L162,149 L209,107 L235,113 L310,59 V186 H10 Z');
  fill(c, '#46928b', 'M5,92 L108,165 L154,159 L190,143 L235,120 L278,129 L317,94 V190 H0 Z');
  engrave(c, MINT, [[35, 138, 138, 138, 9], [79, 146, 209, 146, 7], [133, 156, 257, 156, 6], [158, 140, 253, 140, 5]]);
  fill(c, PINE, 'M0,91 L49,121 L67,148 L104,161 L126,182 H4 Z M190,176 L237,152 L261,98 L309,71 V182 H190 Z');
  for (const side of [-1, 1]) {
    fill(c, PINE, times(13, i => {
      const [u, v] = spread(i + side + 7);
      const x = side < 0 ? 12 + i * 6.1 : 308 - i * 5;
      const base = (side < 0 ? 110 : 84) + i * 5.9;
      return fir(x, base - 15 - u * 45, base + 21, 5 + 5 * v);
    }).join(' '));
  }
  fill(c, JADE, 'M11,119 L42,129 L61,156 L107,173 H68 L47,151 L47,162 Z M228,166 L273,116 L297,99 L270,152 L277,124 Z');
  fill(c, '#193f4b', 'M8,133 L43,148 L54,169 L83,180 H5 Z M260,171 L277,144 L301,118 L320,112 V180 H219 Z');
  for (const [x, y, base, half] of [[26, 77, 148, 14], [52, 106, 165, 10], [286, 68, 143, 12], [302, 49, 134, 14]]) {
    fill(c, '#193f4b', fir(x, y, base, half));
  }
  engrave(c, MINT, [[30, 161, 143, 161, 6], [52, 171, 196, 171, 6], [205, 160, 313, 160, 9], [252, 150, 320, 150, 3.5]]);

  // A trail of sun between the two wakes.
  box(c, JADE, LEFT, 175, WIDE, 155);
  fill(c, BLUE, 'M7,198 L129,214 L154,231 L308,210 V340 H6 Z');
  fill(c, PINE, 'M10,244 L112,270 L228,250 L313,238 V339 H12 Z');
  engrave(c, MINT, strew(30, 178, 328, 47, 2.8));
  engrave(c, JADE, strew(21, 247, 331, 69, 4.5));
  engrave(c, SALMON, glints(215, 214, 327, 104, 36, 17, 4.2));
  engrave(c, INK, glints(123, 224, 250, 212, 89, 5, 5.3));
  engrave(c, INK, glints(96, 293, 332, 148, 38, 7, 5.6));

  // The mother rolls up first. The trailing edge of her fin hooks back over a grey saddle.
  const cow = 'M19,223 Q55,188 94,175 C124,165 120,114 95,84 Q91,77 99,79 C144,91 154,154 175,159 C212,163 237,171 258,187 Q274,199 281,218 L254,228 H20 Z';
  keyed(c, MILK, 2.2, [[INK, cow]]);
  fill(c, BLUE, 'M98,81 C146,103 140,153 174,164 C160,161 145,158 138,151 Q130,113 98,81 Z');
  fill(c, '#94babe', 'M51,207 C66,187 97,184 116,156 Q110,170 113,178 L123,174 C111,194 80,181 51,207 Z');
  fill(c, MILK, 'M201,183 C222,179 248,189 250,201 Q246,208 227,202 Q209,196 201,183 Z M260,220 L282,214 L278,226 H177 L188,211 Q217,222 260,220 Z');
  oval(c, BLUE, 256, 207, 3);
  oval(c, MILK, 257, 206, 1.2);
  engrave(c, BLUE, [[24, 223, 81, 191, 4, -4], [63, 209, 149, 179, 4.2, -10], [97, 204, 189, 177, 3.8, -11], [153, 168, 214, 177, 4, -4], [131, 170, 122, 128, 3, 6], [109, 95, 139, 156, 3, -7]]);
  engrave(c, MINT, [[165, 164, 206, 168, 2.6, -2], [104, 87, 137, 130, 3, -6], [219, 173, 253, 188, 2.8, -2]]);

  // Each breath is swept to the left, with the spray breaking into separate drops.
  const blow = () => {
    fill(c, '#a7dcd1', 'M0,1 Q-6,-48 -39,-61 Q-45,-71 -30,-69 Q-27,-84 -13,-76 Q5,-85 9,-70 Q25,-67 18,-53 Q6,-32 6,0 Z');
    fill(c, MILK, 'M0,1 Q-5,-40 -31,-58 C-46,-71 -20,-65 -14,-51 Q-26,-73 -14,-70 Q1,-70 1,-33 Q4,-65 11,-59 Q19,-53 11,-44 Q6,-26 5,0 Z');
    engrave(c, MILK, [[-6, -13, -37, -47, 4, 6], [12, -18, 28, -58, 4, -6], [-2, -46, -27, -83, 4, 4]]);
    for (const [x, y, r] of [[-34, -78, 2.4], [-47, -64, 3.4], [-20, -90, 2.6], [17, -71, 2.4], [-41, -39, 2.2], [-4, -80, 3.5], [28, -43, 2.5]]) oval(c, MILK, x, y, r);
  };
  place(c, 212, 164, 0.86, 0.27, blow);
  fill(c, MINT, 'M5,206 Q52,227 91,215 L78,211 L143,221 L198,217 L193,211 Q208,223 249,217 L227,210 Q267,223 308,203 V227 L270,237 L115,227 L137,235 L61,228 L15,232 Z');
  fill(c, MILK, 'M6,210 Q52,227 95,218 L124,224 L61,223 L74,227 L16,222 Z M160,219 L190,216 L171,208 Q202,224 245,220 L221,226 Z M240,220 Q271,221 269,201 Q282,206 279,212 L303,193 Q295,218 275,224 L289,224 L254,232 L267,222 Z');
  engrave(c, BLUE, [[43, 224, 138, 232, 3], [119, 227, 214, 228, 3], [221, 227, 289, 222, 2.5, 2]]);

  // The calf still has warm apricot patches.
  const calf = 'M25,289 Q52,275 74,271 Q96,265 76,238 C104,244 100,260 117,260 C151,258 177,270 192,291 Q135,303 25,289 Z';
  keyed(c, MILK, 2, [[INK, calf]]);
  fill(c, SALMON, 'M137,273 Q160,267 171,283 Q154,288 137,273 Z');
  fill(c, '#89b2b2', 'M48,287 Q60,276 79,273 L86,267 Q87,280 48,287 Z');
  engrave(c, BLUE, [[81, 243, 101, 269, 3.6, -3], [82, 283, 147, 267, 3.5, -6]]);
  place(c, 139, 261, 0.32, 0.19, blow);
  fill(c, MINT, 'M9,279 Q50,299 82,285 Q109,293 154,290 L147,286 Q177,296 209,278 L195,294 L212,290 Q174,307 118,296 L44,300 L12,293 Z');
  fill(c, MILK, 'M11,280 L48,292 L19,289 Z M60,295 Q103,286 122,296 Z M137,293 Q184,292 182,282 Q186,292 211,275 L198,291 L218,287 Q201,301 137,293 Z');
  engrave(c, JADE, [[38, 297, 110, 295, 2.5], [112, 300, 218, 296, 3.5, 3]]);
  for (const [x, y, r] of [[281, 198, 3.6], [290, 190, 2.4], [269, 196, 2], [198, 279, 2.5], [211, 267, 2], [53, 211, 2.2]]) oval(c, MILK, x, y, r);
}

// ---------------------------------------------------------------------------
// Strait Park. The cables frame a moon rising over the roof.

function straitPark(c: Ctx): void {
  const [INK, GLASS, SEA, MINT, MOON, RED] = ['#14193c', '#26528d', '#078f99', '#8de9da', '#fff5cd', '#ff644a'];
  sky(c, INK, 176, 107, [[169, '#25225c'], [134, '#3d4090'], [99, '#446ab0'], [68, '#5daac9'], [49, MINT], [36, MOON]]);
  engrave(c, MINT, fan(176, 107, 52, 65, 0, TAU * 47 / 48, 48, 1.8));
  stars(c, MOON, [[76, 62, 4], [239, 40, 3], [205, 61, 2], [109, 86, 1.9], [140, 38, 1.9], [98, 30, 1.8]]);
  fill(c, '#253d70', 'M7,128 L83,100 L104,109 L114,96 L173,138 L210,121 L252,95 L261,109 L308,68 V202 H4 Z');
  glass(c, 5, 98, 44, 12, SEA, INK);
  glass(c, 47, 122, 29, 4, GLASS, INK);
  glass(c, 268, 65, 30, 10, GLASS, INK);
  box(c, INK, LEFT, 171, WIDE, 162);

  // The broad ellipse of the roof falls away into the bank of glass.
  oval(c, INK, 160, 156, 140, 37);
  oval(c, MOON, 160, 159, 137, 36);
  oval(c, SEA, 160, 152, 77, 12);
  oval(c, INK, 160, 154, 66, 8);
  const edge = (a: number): P => [160 + Math.sin(a) * 137, 149 + Math.cos(a) * 26];
  const heading = (j: number) => j * TAU / 24;
  for (let k = -6; k < 6; k++) {
    const a = heading(k), b = heading(k + 1);
    const [x, y] = edge(a), [u, v] = edge(b);
    const tail = (t: number) => [160 + Math.sin(t) * 81, 150 + Math.cos(t) * 12];
    fill(c, k % 2 ? '#78b1cc' : '#c5eee3', `M${x},${y} Q${(x + u) / 2},${y + 18} ${u},${v} L${tail(b)} L${tail(a)} Z`);
    fill(c, k % 2 ? GLASS : SEA, `M${x},${y} Q${(x + u) / 2},${y + 18} ${u},${v} V259 H${x} Z`);
    line(c, MOON, 1.9, `M${x},${y} Q${(x + u) / 2},${y + 18} ${u},${v} L${tail(b)}`);
    for (const t of [0.26, 0.52, 0.78]) {
      const l = x + (u - x) * t;
      line(c, INK, 1.7, `M${l},${y + 12} V263`);
    }
  }
  for (let k = -6; k <= 6; k++) {
    const [x, y] = edge(heading(k)), mast = x + (x - 160) * 0.057;
    const h = y - 54 - 0.068 * Math.abs(x - 160);
    for (const d of [-1, 1]) {
      const [u, v] = edge(heading(k + d));
      line(c, INK, 3.4, `M${mast},${h} L${u},${v}`);
      line(c, MINT, 1.55, `M${mast},${h} L${u},${v}`);
    }
    line(c, INK, 6.3, `M${mast},${h} L${x},${y} V258`);
    line(c, MOON, 3.4, `M${mast},${h} L${x},${y} V208`);
    oval(c, INK, mast, h, 4.2);
    oval(c, RED, mast, h, 3);
  }
  for (const y of [177, 191, 204, 242]) line(c, MINT, 1.8, `M14,${y} Q160,${y + 42} 306,${y}`);
  const band = 'M15,190 Q160,241 305,190 V224 Q160,281 15,224 Z';
  keyed(c, INK, 3, [[INK, band]]);
  line(c, MINT, 3, 'M16,190 Q160,241 304,190 M15,225 Q160,282 305,225');
  place(c, 160, 222, 0.68, 0, () => letter(c, MOON, 'STRAIT PARK', 0, 0, 246));
  box(c, INK, LEFT, 258, WIDE, 78);
  for (let i = 0; i < 13; i++) {
    const x = 26 + 21 * i, h = Math.abs(i - 6) * 2;
    box(c, i % 3 ? MINT : RED, x, 260 - h, 13, 17 + h);
    box(c, INK, x + 5, 261 - h, 2, 16 + h);
    engrave(c, i % 3 ? SEA : RED, glints(x + 7, 282, 319, 23, 8, 7, 2.6));
  }
  engrave(c, GLASS, strew(19, 283, 329, 47, 3.1));
}

// ---------------------------------------------------------------------------
// Sounding. The bronze ribs stand against pink clouds and a low island.

function sounding(c: Ctx): void {
  const [INK, SEA, MINT, GOLD, PINK, SUN] = ['#123841', '#167b76', '#77d7c7', '#efac4f', '#e56954', '#fff2be'];
  sky(c, '#bb4355', 122, 138, [[186, '#db5153'], [151, PINK], [122, '#ff9362'], [92, '#ffb459'], [65, '#ffdb83'], [51, SUN]]);
  engrave(c, SUN, fan(122, 138, 67, 88, 0, TAU * 37 / 38, 38, 2.8));
  engrave(c, '#ffcf87', [[17, 72, 91, 72, 3], [150, 51, 258, 51, 5], [179, 60, 282, 60, 3], [240, 33, 305, 33, 4]]);
  fill(c, '#983c57', 'M10,184 L39,174 L80,200 L117,196 L156,207 L239,154 L259,162 L309,125 V233 H9 Z');
  fill(c, '#344962', 'M9,164 L29,177 L46,181 L64,202 L92,203 L150,221 L219,194 L251,185 L272,165 L311,171 V227 H9 Z');
  for (const [x, h] of [[26, 145], [42, 173], [268, 161], [291, 132], [303, 155]]) fill(c, INK, fir(x, h, 226, 16));
  box(c, SEA, LEFT, 224, WIDE, 92);
  engrave(c, MINT, strew(26, 228, 289, 42, 2.7));
  engrave(c, SUN, glints(120, 225, 284, 116, 47, 14, 4));
  fill(c, INK, 'M0,272 Q89,286 158,284 Q243,282 321,257 V350 H0 Z');
  for (const t of [0, 1, 2]) {
    oval(c, t === 1 ? GOLD : SEA, 161, 307 + 4 * t, 142 - 9 * t, 17 - t);
    oval(c, INK, 161, 305 + 4 * t, 139 - 9 * t, 16 - t);
  }
  box(c, INK, 100, 278, 120, 21);
  oval(c, GOLD, 160, 294, 61, 8);
  oval(c, INK, 160, 291, 61, 8);
  oval(c, SEA, 160, 279, 60, 8);
  oval(c, INK, 160, 280, 45, 6);

  // Copper plates stretch up from the narrow stem to the fork in the tail.
  for (const side of [1, -1]) {
    c.save();
    c.translate(160, 0);
    c.scale(side, 1);
    const tail = 'M0,145 C21,89 61,175 133,84 C123,136 107,169 71,184 C29,201 18,224 27,278 Q16,284 0,281 Z';
    keyed(c, INK, 3, [[side === 1 ? SEA : '#179693', tail]]);
    inside(c, tail, () => {
      fill(c, INK, 'M-6,205 C11,155 73,164 110,126 L146,91 V250 H39 L20,303 H0 Z');
      fill(c, MINT, 'M2,136 C37,93 74,175 136,83 Q77,158 40,139 L8,148 Z');
      for (let j = 0; j < 14; j++) {
        const x = j * 9;
        engrave(c, j % 3 === 0 ? GOLD : INK, [[x, 108, x + 14, 184, j % 3 === 0 ? 3.5 : 2.4, 3]]);
      }
      engrave(c, MINT, [[7, 277, 8, 204, 3, -3], [20, 286, 21, 213, 4, -6], [23, 254, 55, 190, 3.2, -9]]);
      engrave(c, GOLD, [[2, 153, 2, 280, 3, 9], [11, 279, 27, 179, 3.4, -7], [14, 215, 77, 173, 3.5, -7]]);
    });
    line(c, GOLD, 3.4, 'M0,145 C21,89 61,175 133,84');
    line(c, MINT, 2.4, 'M133,84 C123,136 107,169 71,184 C29,201 18,224 27,278');
    c.restore();
  }
  for (const [x, y, k] of [[84, 65, 0.62], [183, 77, 0.75], [210, 91, 0.41]]) {
    place(c, x, y, k, 0, () => fill(c, INK, 'M-26,-5 Q-7,-6 0,3 Q11,-7 24,-5 Q8,-1 0,10 Q-12,0 -26,-5 Z'));
  }
}

// ---------------------------------------------------------------------------
// The sheet they all share

const [OVER, UNDER] = ['A5.75,5.75 0 0 1', 'A5.75,5.75 0 0 0'];
/** The alphabet: every letter's width, and its strokes, 5 wide on a body 26 high. Slanted strokes run past the body, which trims them. */
const LETTERS: Readonly<Record<string, readonly [wide: number, d: string]>> = {
  ' ': [7, ''],
  "'": [6, 'M3,0 L2,9'],
  0: [16.5, `M2.5,8.25 ${OVER} 14,8.25 V17.75 ${OVER} 2.5,17.75 Z`],
  4: [17, 'M8,-2 L2.5,17 H17 M12,7 V26'],
  7: [14, 'M0,2.5 H10.8 L3.4,30'],
  A: [16.5, `M2.5,26 V8.25 ${OVER} 14,8.25 V26 M2.5,16.5 H14`],
  B: [16.5, 'M2.5,2.5 H8 A5.25,5.25 0 0 1 8,13 H2.5 H8.75 A5.25,5.25 0 0 1 8.75,23.5 H2.5 Z'],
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
  { name: 'WINDWARD', ink: '#433064', draw: windward },
  { name: 'SALTWORKS', ink: '#155051', draw: saltworks },
  { name: 'MERIDIAN', ink: '#255071', draw: meridian },
  { name: 'ALDER BEACH', ink: '#aa2b2d', draw: alderBeach },
  { name: 'PILOT ROCK', ink: '#1a375d', draw: pilotRock },
  { name: 'THE CHANNEL', ink: '#0c4d54', draw: theChannel },
  { name: 'STRAIT PARK', ink: '#222b5d', draw: straitPark },
  { name: 'SOUNDING', ink: '#17635b', draw: sounding },
];

/**
 * Draw stamp `id` in STAMPS order at (x, y), including its perforations. The sheet is `width` wide and 1.25 `width` tall.
 * Nothing is drawn outside the paper or for any other id.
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

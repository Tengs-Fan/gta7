// The Crown at Dawn • The Mariner's North Shore cartoon, in glorious colour.
// All action runs on the projection clock, including the particles and the blinks.
type Brush = CanvasRenderingContext2D;
const ink = '#12213c', blue = '#283962', ice = '#91bfd0', cream = '#fff0c8', white = '#fff9df';
const gold = '#ffbc32', vermilion = '#fc5420', wine = '#a32336', teal = '#166276';
const { PI, sin, cos } = Math;
const progress = (v: number, a: number, b: number) => Math.max(0, Math.min(1, (v - a) / (b - a)));
function ease(t: number, a: number, b: number): number {
  const u = progress(t, a, b);
  return u * u * (3 - 2 * u);
}

function place(c: Brush, x: number, y: number, s = 1, angle = 0): void {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(s, s);
}

function shape(c: Brush, colour: string, path: string): void {
  c.fillStyle = colour;
  c.fill(new Path2D(path));
}

function oval(c: Brush, colour: string, x: number, y: number, w: number, h = w): void {
  c.fillStyle = colour;
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, PI * 2);
  c.fill();
}

function box(c: Brush, colour: string, x: number, y: number, w: number, h: number): void {
  c.fillStyle = colour;
  c.fillRect(x, y, w, h);
}

function words(c: Brush, text: string, x: number, y: number, size: number, width: number, colour: string, caption = false): void {
  c.fillStyle = colour;
  c.font = caption ? '700 ' + size + 'px Rajdhani, sans-serif' : size + 'px Anton, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillText(text, x, y, width);
}

function glint(c: Brush, x: number, y: number, size: number): void {
  if (size <= 0) return;
  place(c, x, y, size);
  shape(c, white, 'M0 -1 Q.05 -.07 .73 0 Q.05 .07 0 1 Q-.05 .07 -.73 0 Q-.05 -.07 0 -1');
  c.restore();
}

function dawn(c: Brush, x: number, y: number, r: number, t: number): void {
  const sky = c.createLinearGradient(0, 0, 0, 750);
  sky.addColorStop(0, '#f57a56');
  sky.addColorStop(.52, '#ffbe58');
  sky.addColorStop(1, cream);
  c.fillStyle = sky;
  c.fillRect(0, 0, 1600, 800);
  place(c, x, y, 1, t * .018);
  for (let i = 0; i < 21; i++) {
    c.rotate(PI * 2 / 21);
    shape(c, '#ffdf7c7a', 'M0 0 L-144 1800 H144Z');
  }
  oval(c, '#ffdf8377', 0, 0, r * 1.17);
  oval(c, white, 0, 0, r);
  c.restore();
  for (let i = 0; i < 7; i++) {
    place(c, (i * 918 + 22 * t) % 2410 - 540, 86 + i * 77, .84 + .24 * sin(i * 7));
    shape(c, '#fff3beaa', 'M0 0 L164 -9 Q191 -35 232 -27 Q300 -82 360 -35 Q405 -41 419 -20 L580 -17 L391 -5 L445 0 L242 5 L342 12 L68 13 L143 4Z');
    c.restore();
  }
}

// Crystalline planes in three inks. The west face stays in cold blue shadow.
function peak(c: Brush, x: number, y: number, s: number, far = false): void {
  place(c, x, y, s);
  shape(c, far ? '#ae7581' : blue, 'M-680 700 L-418 327 L-371 314 L-251 181 L-224 202 L-132 115 L-112 112 L-24 6 L0 0 L101 110 L140 120 L240 219 L263 203 L414 365 L675 700Z');
  shape(c, far ? '#e6967c' : '#417c97', 'M0 0 L101 110 L140 120 L240 219 L220 232 L426 472 L220 343 L78 167 L135 332 L-29 198 L11 106 L-29 130Z');
  shape(c, far ? '#f8b790' : ice, 'M-376 375 L-251 181 L-224 202 L-132 115 L-112 112 L-24 6 L0 0 L-44 99 L-43 79 L-103 223 L-104 176 L-183 289 L-156 220 L-228 262 L-172 192 L-240 242 L-245 217Z');
  shape(c, cream, 'M-208 187 L-132 115 L-112 112 L-24 6 L0 0 L101 110 L140 120 L198 182 L118 141 L126 154 L54 96 L85 152 L15 84 L-4 40 L-50 145 L-42 99 L-126 188 L-92 133 L-127 150 L-113 127Z');
  shape(c, white, 'M-24 6 L0 0 L101 110 L140 120 L198 182 L129 131 L76 102 L7 39 L22 80Z');
  shape(c, far ? '#edb18f' : '#366080', 'M-423 481 L-235 290 L-260 351 L-118 265 L-163 340 L-60 276 L-244 430 L-219 382Z M264 211 L384 349 L295 288 L245 239Z');
  c.restore();
}

function fir(c: Brush, x: number, y: number, height: number, colour = ink): void {
  place(c, x, y, height / 100);
  shape(c, colour, 'M0 -102 L-6 -77 L-3 -78 L-12 -60 L-6 -62 L-18 -41 L-8 -44 L-21 -23 L-10 -24 L-24 -4 L-2 -9 L-1 4 H2 L3 -8 L22 -5 L11 -23 L21 -19 L8 -44 L17 -39 L6 -63 L12 -58 L3 -79 L6 -76Z');
  c.restore();
}

function range(c: Brush, pan: number, level: number): void {
  peak(c, 420 - pan * .38, level + 39, 1.25, true);
  peak(c, 1120 - pan * .38, level - 76, 1.4, true);
  peak(c, 1750 - pan * .38, level + 54, 1.13, true);
  peak(c, 73 - pan, level - 36, 1.83);
  peak(c, 683 - pan, level + 187, 1.35);
  peak(c, 1625 - pan, level + 12, 1.91);
  peak(c, 2210 - pan, level + 98, 1.4);
}

function snow(c: Brush, t: number, wind: number): void {
  for (let i = 0; i < 53; i++) {
    const r = 1.3 + i % 5;
    const x = (2209 + i * (581 + i * 313) + t * (100 + 23 * r) + wind * (1 + .21 * r)) % 1900 - 120;
    const y = (1421 + i * (317 + i * 71) + t * (22 + 5 * r) + 31 * sin(t * 2 + i)) % 970 - 85;
    oval(c, '#fff7dacc', x, y, r * 1.25, r * .84);
  }
}

function crown(c: Brush, x: number, y: number, s: number, angle: number, t: number): void {
  place(c, x, y, s, angle);
  shape(c, ink, 'M-44 3 L-60 -67 L-25 -43 L0 -80 L25 -43 L60 -67 L44 3 Q0 11 -44 3');
  shape(c, gold, 'M-40 0 L-54 -59 L-24 -37 L0 -73 L24 -37 L54 -59 L40 0 Q0 5 -40 0');
  shape(c, '#e17016', 'M-40 0 L-54 -59 L-24 -37 L-31 -18 L-8 -15 L0 -73 L14 -19 L44 -24 L40 0 Q0 5 -40 0');
  shape(c, '#ffed76', 'M-48 -27 L-8 -21 L46 -28 L45 -19 L-12 -13 L-45 -18Z M0 -73 L24 -37 L54 -59 L27 -27 L12 -26Z');
  shape(c, gold, 'M-44 -13 Q0 -7 44 -13 L40 -1 Q0 4 -40 -1Z');
  for (const k of [-1, 0, 1]) {
    const px = 56 * k, py = -74 + Math.abs(k) * 12;
    oval(c, ink, px, py, 8.4);
    oval(c, gold, px, py, 5.9);
    oval(c, white, px + 1, py - 2.1, 2.9);
  }
  shape(c, ink, 'M-17 -23 L0 -44 L17 -23 L0 -4Z');
  shape(c, wine, 'M-13 -23 L0 -39 L13 -23 L0 -9Z');
  shape(c, '#ff5148', 'M0 -39 L13 -23 L-13 -23Z');
  shape(c, white, 'M0 -39 L9 -28 L0 -31 L-8 -28Z');
  glint(c, 57, -64, 39 * (sin(6.5 * t) - .42));
  c.restore();
}

// The rather dignified passenger in the open end window of No. 07.
function king(c: Brush, t: number): void {
  const gust = ease(t, 6.54, 7.34), surprise = ease(t, 7.22, 7.46);
  const wind = gust * sin(24 * t);
  place(c, 194, 189, .8);
  shape(c, ink, 'M-103 50 Q-74 12 -34 15 L28 36 Q82 39 82 94 L-93 76Z');
  shape(c, '#49427b', 'M-96 48 Q-77 18 -40 19 L53 71 L-72 63Z');
  shape(c, cream, 'M-83 50 Q-103 27 -67 24 Q-54 4 -33 23 L18 45 Q69 33 67 54 Q89 66 76 74 L60 85 Q-14 84 -83 50');
  for (let i = 0; i < 5; i++) oval(c, ink, 31 * i - 72, 45 + i * 7, 3.4, 5.6);
  place(c, 0, -5 * sin(t * 2) - 6 * surprise, 1, .045 * sin(2 * t) - .27 * surprise + .24 * ease(t, 7.93, 9));
  oval(c, ink, 0, -4, 69, 68);
  oval(c, '#df7951', 1, -5, 65, 63);
  oval(c, '#ffb875', 17, -11, 50, 56);
  shape(c, cream, 'M-34 -60 C-79 -78 -83 -36 -72 -31 C-102 -32 -103 9 -73 10 Q-80 34 -55 41 Q-34 35 -38 2 L-23 -33Z');
  oval(c, '#d77950', -39, 1, 17, 19);
  oval(c, '#ffb875', -36, 2, 12, 13);
  oval(c, ink, 36, 35, 9 + surprise * 10, 3 + surprise * 14);
  oval(c, wine, 37, 38 + surprise * 6, 5 + surprise * 4, 2 + surprise * 3);
  const eye = 2 + 11 * surprise + 5 * ease(t, 5.68, 5.83) * (1 - ease(t, 6.52, 6.65));
  oval(c, white, 26, -17, 10, eye);
  oval(c, ink, 30, -17 - 2 * surprise, 5, eye * .70);
  if (eye > 5) oval(c, white, 31, -17 - eye * .46, 1.65);
  place(c, 25, -28 - 11 * surprise, 1, .17 - .55 * surprise);
  shape(c, white, 'M-24 5 Q-7 -21 19 -5 L21 3 L2 1 L-2 4 L-10 2Z');
  c.restore();
  // Both tails of the moustache catch the wind a few frames before the crown.
  place(c, 41, 12, 1, -.18 * gust + .075 * wind);
  shape(c, ink, 'M-8 -5 C13 -24 43 19 60 -7 Q64 35 4 23 Q-49 41 -79 0 Q-61 14 -34 1Z');
  shape(c, cream, 'M-8 -5 C13 -24 43 19 60 -7 Q54 28 4 19 Q-49 35 -79 0 Q-61 14 -34 1Z');
  shape(c, white, 'M-8 -5 C13 -24 43 19 60 -7 Q41 15 4 8 Q-28 25 -67 9 Q-41 12 -8 -5');
  c.restore();
  oval(c, '#e85c48', 61, -1, 24, 15);
  oval(c, '#ff925f', 65, -6, 18, 9);
  oval(c, white, 70, -9, 6, 2.4);
  c.restore();
  const u = progress(t, 7.16, 9.06);
  const a = -.11 + .08 * wind * (1 - surprise) + 4.8 * u;
  const x = 515 * u ** 1.31 - 37 * sin(a);
  const y = -63 - 5 * sin(2 * t) + u * (158 * u - 94) + 37 * (cos(a) - 1);
  crown(c, x, y, 1, a, t);
  c.restore();
}

function tram(c: Brush, t: number): void {
  place(c, 0, 0, 1, -.32);
  for (const y of [-8, 4]) box(c, ink, -5200, y, 10400, 5);
  box(c, ink, -61, -8, 122, 20);
  for (const x of [-48, -26, 26, 48]) {
    oval(c, ink, x, -9, 11);
    oval(c, ice, x, -9, 6);
  }
  c.restore();
  place(c, 0, 0, 1, .023 * sin(3.2 * t));
  shape(c, ink, 'M-16 0 H16 L31 92 L65 115 L-77 124 L-16 95Z');
  shape(c, ice, 'M9 19 H14 L26 91 L16 90Z');
  shape(c, ink, 'M-227 126 L86 81 L241 122 L230 297 L83 358 L-219 327Z');
  shape(c, wine, 'M86 96 L232 135 L223 290 L83 344Z');
  shape(c, vermilion, 'M-218 145 L86 96 L87 346 L-212 320Z');
  shape(c, ink, 'M-232 124 L85 73 L246 115 L246 135 L85 98 L-232 151Z M-216 151 L84 106 L230 145 L224 261 L85 260 L-214 248Z');
  shape(c, '#4794a0', 'M-200 164 L69 124 L69 233 L-199 229Z M105 128 L213 154 L209 238 L106 233Z');
  shape(c, '#23506a', 'M-200 222 L-103 147 L-67 141 L-145 229 L-200 229Z M-114 230 L-45 141 L23 133 L-55 232Z M105 128 L213 154 L209 180 L106 162Z');
  shape(c, '#bbe4d9', 'M-60 232 L20 131 L38 128 L-44 232Z M-35 233 L45 127 L52 126 L-25 233Z');
  shape(c, ink, 'M-131 138 H-114 L-112 234 H-128Z M-33 122 H-16 V235 H-33Z');
  shape(c, cream, 'M-221 148 L85 99 L233 136 L232 143 L85 108 L-221 156Z M-215 247 L84 251 L226 245 L226 254 L84 264 L-215 256Z');
  shape(c, '#ffac35', 'M-210 263 L82 272 L82 279 L-209 268Z');
  words(c, '07', 36, 327, 50, 66, cream);
  place(c, -108, 289, 1, .055);
  box(c, ink, -87, -16, 174, 37);
  words(c, 'K E S T R E L', 0, 12, 25, 142, cream);
  c.restore();
  king(c, t);
  c.restore();
}

function ascent(c: Brush, t: number): void {
  const push = ease(t, 2.85, 5.81);
  dawn(c, 1280 - 42 * t, 318 - 23 * t, 211 + push * 68, t);
  range(c, 33 * t + 171 * push, 491 - push * 134);
  place(c, 0, 15 + 121 * push);
  shape(c, teal, 'M0 563 L732 797 L1600 519 V900 H0Z');
  for (let i = 0; i < 56; i++) {
    const x = (1950 + i * 37 - 125 * t) % 1920 - 100;
    fir(c, x, 813 - .32 * Math.abs(x - 732), 80 + 59 * sin(i * 11), teal);
  }
  c.restore();
  const x = 320 + 191 * t - 336 * push;
  place(c, x, 781 - .332 * x - push * 402, .30 + .09 * t + .92 * push);
  tram(c, t);
  c.restore();
  for (let i = 0; i < 8; i++) {
    const x = (2430 + i * 259 - 415 * t) % 2080 - 240;
    fir(c, x, 1084 - 182 * ease(t, 1, 3.4), 245 + 99 * sin(i * 17));
  }
  if (t < 3.12) {
    place(c, 512, 264 - 12 * t, .96 + .025 * t, -.052);
    c.globalAlpha *= 1 - ease(t, 2.67, 3.12);
    for (const d of [6, 0]) {
      words(c, 'THE  CROWN', d, d - 34, 171, 848, d ? cream : ink);
      words(c, 'AT  DAWN', d, d + 163, 208, 835, d ? cream : wine);
    }
    words(c, 'A   N O R T H   S H O R E   A D V E N T U R E', 0, 231, 34, 690, ink, true);
    for (const side of [-1, 1]) box(c, ink, side * 336 - 53, 217, 106, 3);
    c.restore();
  }
}

function squall(c: Brush, t: number): void {
  const u = t - 5.25, gust = ease(t, 6.28, 8.6);
  dawn(c, 1372 - u * 27, 370 - 15 * u, 275, t);
  range(c, 212 + u * 94, 489 + u * 35);
  const scale = 3.23 - .35 * gust;
  const rise = ease(t, 7, 7.6) - ease(t, 7.78, 8.55);
  place(c, 556 - 122 * gust, 471 + 52 * rise + 16 * sin(3 * t), scale, .018 * sin(3.2 * t));
  c.translate(-194, -189);
  tram(c, t);
  c.restore();
  const breeze = progress(t, 6.41, 8.16);
  place(c, breeze * 2590 - 945, 295 - 117 * breeze, 1, -.07);
  shape(c, '#fffbe4b8', 'M-70 0 C311 -20 537 39 709 4 C559 54 300 -15 -70 0 M-314 61 Q236 24 413 71 Q285 41 -314 61 M133 -49 Q739 -58 866 -122 Q764 -55 133 -49');
  c.restore();
  snow(c, t, 2100 * gust + u * 41);
}

// The Narrows go by in three planes, with the sails at Windward Hall beyond.
function harbour(c: Brush, t: number): void {
  const u = (t - 9) / 3.5, shore = 568 - 113 * ease(u, 0, 1);
  const sky = c.createLinearGradient(0, 0, 0, shore);
  sky.addColorStop(0, teal);
  sky.addColorStop(.57, '#83c3bb');
  sky.addColorStop(1, '#ffe8ae');
  c.fillStyle = sky;
  c.fillRect(0, 0, 1600, 800);
  for (let i = 0; i < 6; i++) {
    place(c, i * 475 - 460 * u - 272, 56 + 211 * (1 + sin(i * 17)) / 2, .52 + .08 * i);
    shape(c, '#fff4cbba', 'M0 0 L166 -11 Q205 -38 256 -33 Q331 -102 422 -24 L602 -17 L440 -10 L571 0 L316 6 L370 15 L91 14 L255 2Z');
    c.restore();
  }
  place(c, 0, shore);
  peak(c, 273 - 320 * u, -294, 1.06, true);
  peak(c, 1753 - 361 * u, -358, 1.09, true);
  box(c, '#399097', 0, 0, 1600, 500);
  place(c, 775 - 786 * u, 0);
  for (let i = 0; i < 25; i++) {
    const x = i * 54, h = 132 + 44 * cos(i * 8) + 81 * sin(i * 17);
    box(c, i % 3 ? '#426580' : '#5e8690', x, -h, 63, h);
    box(c, '#f7ac6e', x, -h, i % 2 ? 11 : 6, h);
    if (i % 4 === 1) box(c, blue, x + 13, -h - 15, 29, 15);
    for (let j = 14; j < h; j += 16) box(c, '#7f9ea6', x + 17, j - h, 30, 3);
  }
  shape(c, blue, 'M275 0 L281 -292 H300 L308 0Z M241 -285 H340 L324 -251 H258Z');
  oval(c, blue, 290, -285, 51, 12);
  box(c, gold, 253, -277, 75, 6);
  box(c, blue, 287, -323, 6, 32);
  oval(c, vermilion, 290, -324, 4);
  for (let i = 0; i < 5; i++) {
    place(c, 475 + 62 * i, -14);
    shape(c, cream, 'M-35 0 Q3 -22 26 -103 L39 0Z');
    shape(c, ice, 'M26 -103 L39 0 L8 0Z');
    c.restore();
  }
  box(c, blue, -109, -20, 1585, 20);
  c.restore();
  for (let i = 0; i < 65; i++) box(c, i % 3 ? ice : cream, (125 * i + 1980 - 932 * u) % 1980 - 120, i * 113 % 442, 81 + i % 7 * 20, 4);
  place(c, 995 - 1560 * u, 52, 1.17, -.045);
  shape(c, '#0c4c57', 'M-1300 5 H1970 V34 H-1300Z M-750 6 Q-330 -22 0 -241 Q434 193 868 -241 Q1198 -22 1618 6 L1618 11 Q1198 -13 868 -230 Q434 205 0 -230 Q-330 -13 -750 11Z');
  for (let i = -10; i <= 10; i++) box(c, '#0c4c57', 434 + i * 39, 6, 4, -25 - i * i * 1.78);
  box(c, '#65af91', -1250, 10, 3200, 5);
  for (let i = 1; i < 14; i++) {
    const p = i / 16, off = 660 * p + 90 * p * p, h = 246 - 438 * p + 191 * p * p;
    for (const x of [-off, 868 + off]) box(c, '#0c4c57', x, 5, 4, -h);
  }
  for (const x of [0, 868]) {
    place(c, x, 0);
    shape(c, '#0c4c57', 'M-52 100 V67 H-40 L-33 -264 H-18 V67 H18 V-264 H33 L40 67 H52 V100Z M-32 -243 H32 V-222 H-32Z M-32 -161 H32 V-144 H-32Z M-32 -76 H32 V-59 H-32Z');
    box(c, '#65af91', -33, -264, 6, 331);
    box(c, '#65af91', 18, -264, 6, 331);
    c.restore();
  }
  c.restore();
  c.restore();
  for (let i = 0; i < 16; i++) fir(c, (4260 + i * 136 - 3070 * u) % 2130 - 210, 958, 244 + 89 * sin(i * 6.9));
  const a = 4.7 + u * 8.3, s = 1.6 + .67 * u;
  const x = 16 + 1635 * u + 105 * sin(PI * 2 * u), y = 234 + 142 * sin(PI * 2 * u - .45) + 146 * u;
  crown(c, x - s * 37 * sin(a), y + s * 37 * cos(a), s, a, t);
  snow(c, t, 710 * u);
}

function leg(c: Brush, fore: boolean, near: boolean, dip: number, stretch: number): void {
  const pelt = near ? '#8d4337' : '#4a3340';
  const angle = (fore ? -1 : 1) * stretch * (near ? 1.12 : .66);
  place(c, (fore ? 55 : -89) + (near ? 11 : -11), -135 + dip, 1, angle);
  c.scale(1, 1 - dip / 135);
  if (fore) shape(c, pelt, 'M-27 -23 L20 -12 L11 60 L7 124 L-8 122 L-10 68 L-23 43Z');
  else shape(c, pelt, 'M-27 -14 Q14 -38 28 -10 L22 44 L-3 75 L6 124 L-9 123 L-25 68 L-12 39Z');
  shape(c, cream, 'M-11 104 L6 107 L7 126 L-8 124Z');
  shape(c, ink, 'M-9 119 L7 120 L16 135 H-10Z');
  c.restore();
}

function ramHead(c: Brush, t: number): void {
  const alert = ease(t, 13.41, 13.75);
  place(c, -48, -11, 1, .27 * sin(5 * t) - .3 * alert);
  shape(c, '#6c382f', 'M0 12 Q-69 26 -82 -12 Q-44 -27 0 -15Z');
  shape(c, '#efaf77', 'M-18 3 Q-55 7 -76 -9 Q-46 -21 -18 3');
  c.restore();
  shape(c, ink, 'M-14 -53 Q40 -75 58 -32 L102 20 L94 51 L64 58 L39 56 L12 42 L-38 41 L-51 6Z');
  shape(c, '#b45832', 'M-14 -51 Q42 -71 55 -30 L97 18 L80 51 L38 50 L8 31 L-42 41Z');
  shape(c, '#ec9147', 'M-1 -39 L9 -54 Q41 -61 55 -30 L97 18 L80 45 L17 19Z');
  shape(c, cream, 'M20 -53 Q38 -54 55 -30 L97 18 L95 32 Q87 64 42 50 L20 28 L50 35 L61 21 L48 -15Z');
  shape(c, ink, 'M70 12 Q85 5 102 16 L96 31 L81 35 L67 22Z M84 27 L79 44 Q62 46 47 34 Q64 41 76 39Z');
  shape(c, '#56758c', 'M77 12 L94 14 L98 20 L87 18Z');
  const blink = Math.max(0, 1 - Math.abs(t - 13.66) * 10, 1 - Math.abs(t - 21.96) * 9, ease(t, 24.25, 24.42) - ease(t, 24.61, 24.77));
  place(c, 26, -12, 1, -.11);
  if (blink > .75) shape(c, ink, 'M-14 1 Q0 -12 14 1 Q1 -5 -14 6Z');
  c.scale(1, 1 - blink);
  oval(c, white, 0, 0, 13, 10);
  const pupil = 4 - 6 * ease(t, 23.78, 24.27);
  oval(c, ink, pupil, -3 * alert, 7.2);
  oval(c, white, pupil + 2.8, -5, 2.3);
  c.restore();
  place(c, 26, -25 - alert * 3, 1, .36 * ease(t, 21.4, 22.6));
  shape(c, ink, 'M-17 3 Q-6 -11 15 -1 Q5 -2 -12 6Z');
  c.restore();
  // A single uninterrupted spiral reads as the Opal Lake ram even across the auditorium.
  shape(c, ink, 'M5 -30 C-76 -169 -194 42 -72 55 C-31 59 -19 15 -44 -1 C-34 25 -69 38 -74 11 C-83 -29 -36 -52 -10 -9Z');
  shape(c, '#d98942', 'M1 -29 C-74 -158 -185 37 -72 51 C-41 54 -29 26 -40 10 C-43 33 -74 34 -79 12 C-89 -31 -36 -57 -11 -15Z');
  shape(c, '#ffcc74', 'M1 -29 C-64 -148 -174 16 -85 46 C-147 -5 -54 -105 -12 -21Z');
  shape(c, '#944f36', 'M-39 -70 L-48 -41 L-45 -70Z M-81 -61 L-73 -34 L-87 -56Z M-110 -28 L-85 -17 L-113 -21Z M-114 4 L-83 1 L-111 10Z M-91 38 L-78 21 L-86 41Z');
  if (t >= 18) {
    // The king was a size larger. One good toss makes the crown fit.
    const slip = ease(t, 22.07, 22.5) - ease(t, 23.07, 23.36);
    const bounce = sin(PI * progress(t, 18, 18.46)) + sin(PI * progress(t, 23.26, 23.67));
    crown(c, 11 + 14 * slip, -55 + 58 * slip - 16 * bounce, .92, .08 + .35 * slip + .18 * sin(24 * t) * bounce, t);
    const shine = sin(PI * progress(t, 18.03, 18.51)) + sin(PI * progress(t, 23.56, 24.01));
    glint(c, -39, -99, shine * 35);
    glint(c, 74, -54, shine * 21);
  }
}

function ram(c: Brush, t: number, neck: number, face: number, dip = 0, stretch = 0, stride = 0): void {
  leg(c, false, false, dip, stretch + stride);
  leg(c, true, false, dip, stretch - stride);
  place(c, 0, dip);
  shape(c, '#8d4337', 'M-137 -135 Q-123 -203 -48 -186 L56 -189 Q117 -181 95 -124 C75 -55 -46 -73 -103 -92Z');
  shape(c, '#be6335', 'M-131 -145 Q-121 -204 -48 -186 L56 -189 Q122 -167 68 -126 Q23 -111 -25 -133Z');
  shape(c, cream, 'M-124 -165 Q-146 -175 -155 -190 Q-176 -164 -134 -148 Q-151 -111 -108 -92 L-84 -108 L-97 -144 L-65 -178Z');
  shape(c, '#ec9147', 'M-54 -185 L40 -189 L-8 -171 L-89 -153 L-61 -172 L-109 -166Z');
  c.restore();
  leg(c, false, true, dip, stretch + stride);
  leg(c, true, true, dip, stretch - stride);
  place(c, 62, -138 + dip, 1, neck);
  shape(c, '#8d4337', 'M-53 -31 L24 -105 L85 -58 L47 15 L46 42 L30 35 L14 60 L-12 25Z');
  shape(c, '#b45832', 'M22 -84 L74 -46 L21 27 L18 15 L-4 41 L-6 13 L-40 23Z');
  c.translate(52, -72);
  c.rotate(face - neck);
  ramHead(c, t);
  c.restore();
}

function ledge(c: Brush, x: number, y: number, sign: number): void {
  place(c, x, y);
  c.scale(sign, 1);
  shape(c, ink, 'M-1800 0 H29 L-10 72 L9 120 L-69 284 L-11 540 H-1800Z');
  shape(c, teal, 'M-570 110 L-191 14 L-70 40 L-41 28 L-129 204 L-116 116 L-234 285 L-198 134Z');
  shape(c, ice, 'M-1800 -1 L-51 -20 L29 0 L-17 92 L-29 45 L-74 112 L-57 38 L-321 81 L-255 49 L-478 64 L-587 82 L-726 43 L-1800 103Z');
  shape(c, white, 'M-1800 0 L-451 -33 L-296 -12 L-75 -27 Q40 -34 29 7 L-226 28 L-184 13 L-561 43 L-903 20Z');
  c.restore();
}

function lookout(c: Brush, t: number): void {
  const lift = ease(t, 13.67, 14.34), up = ease(t, 13.65, 14.88);
  dawn(c, 1349 - up * 103, 329 - up * 86, 192, t);
  range(c, 48 * (t - 12.5), 135 + 185 * up);
  for (let i = 0; i < 14; i++) fir(c, 400 + 105 * i - 93 * up, 846, 182 + 107 * sin(11 * i), teal);
  ledge(c, 1588, 767 + up * 78, 1);
  place(c, 789 - up * 38, 768 + up * 78, 1.2, .055 * sin(t * 8));
  shape(c, teal, 'M0 0 Q-19 -34 -65 -39 L-22 -33 L-49 -71 L-23 -55 L-17 -94 L-9 -49 L17 -68 L-5 -31 L7 -8Z M4 0 L37 -38 L18 -60 L46 -43 L70 -84 L62 -51 L92 -65 L57 -26Z');
  for (let i = 0; i < 3; i++) oval(c, vermilion, 40 + i * 13, -44 - 14 * (i % 2), 10);
  c.restore();
  place(c, 311 + up * 61, 770 + up * 110, 2.36 + .28 * up);
  ram(c, t, 1.33 - lift * 1.42, .54 - lift * .91 + .31 * ease(t, 14.36, 15.3) + .051 * (1 - lift) * sin(17 * t));
  c.restore();
  snow(c, t, t * 130);
  const u = progress(t, 12.95, 14.81), a = .46 + u * PI * 2;
  crown(c, -320 + 2240 * u - 101 * sin(a), 255 - 21 * sin(u * PI) + 101 * cos(a), 2.73, a, t);
}

// The camera slows at the apex. The crown meets his brow at (902, 147) in the landscape on frame 432.
function leap(c: Brush, t: number): void {
  const f = progress(t, 16.25, 19.75);
  const u = f + .58 * sin(2 * PI * f) / (2 * PI), arc = 4 * u * (1 - u);
  const x = 336 + 882 * u, y = 660 - 76 * u - 210 * arc, stride = sin(2 * PI * u);
  const crouch = ease(t, 15.54, 16.07) - ease(t, 16.07, 16.25);
  const land = ease(t, 19.74, 19.89) - ease(t, 19.89, 20.33);
  const proud = ease(t, 20, 21.25);
  const pan = 106 * u;
  dawn(c, 921 - pan, 393 - 119 * u, 222 + 84 * arc, t);
  range(c, 113 + pan * 2, 409 + arc * 126);
  place(c, 800, 149 + 48 * arc, 1 + .32 * arc);
  c.translate(-800, -149);
  ledge(c, 529, 660, 1);
  ledge(c, 1008, 584, -1);
  for (let i = 0; i < 5; i++) {
    fir(c, 9 + 47 * i, 669, 504 - i * 98, ink);
    fir(c, 1403 + 49 * i, 588, 71 + i * 68, ink);
  }
  const shadow = Math.max(0, 1 - arc * 2.85);
  oval(c, ice, x - 12, u < .5 ? 663 : 587, 141 * shadow, 12 * shadow);
  place(c, x, y - 135, 1, -.19 * stride);
  c.translate(0, 135);
  ram(c, t, .33 * (land + crouch) - .13 * proud, -.28 * (1 - ease(t, 16.5, 18)) + .32 * land - .35 * proud,
    35 * (land + crouch), sin(PI * u), .19 * stride);
  c.restore();
  if (t < 18) {
    const p = progress(t, 15.5, 18);
    crown(c, 672 + 230 * p, 246 - p * 99 - 76 * sin(PI * p), .92, .08 + (1 - ease(p, 0, 1)) * 5.94, t);
  }
  for (const start of [16.25, 19.75]) {
    const p = progress(t - start, 0, .67);
    if (p === 0 || p === 1) continue;
    const left = start === 16.25;
    for (let i = 1; i <= 23; i++) {
      const px = (left ? 271 : 1212) + p * (left ? -1 : 1) * (72 + i * 12);
      const py = (left ? 658 : 580) - p * (190 + 130 * sin(i * 29) - 231 * p);
      oval(c, white, px, py, (1 - p) * (5 + i % 9));
    }
  }
  c.restore();
  snow(c, t, 184 * t);
}

function coronation(c: Brush, t: number): void {
  const u = ease(t, 21.25, 25.9);
  const nod = ease(t, 21.87, 22.38) - ease(t, 23.12, 23.36);
  const toss = ease(t, 23.1, 23.34) - ease(t, 23.34, 23.85);
  dawn(c, 1126 - 39 * u, 442 - 75 * u, 317, t);
  range(c, 202 + 100 * u, 591);
  place(c, 825 - 51 * u, 1014 - 74 * u + 37 * toss, 2.68 - .17 * u);
  ram(c, t, -.1 + .19 * nod + .038 * sin(t * 3), -.4 + .46 * nod - .16 * toss + .023 * sin(t * 4));
  c.restore();
  snow(c, t, 140 * t);
  place(c, 434, 413 - 30 * u, 1, -.078);
  c.globalAlpha *= ease(t, 23.14, 23.58);
  for (const d of [8, 0]) words(c, 'THE END', d, 52 + d, 182, 653, d ? cream : ink);
  c.restore();
}

export function crownDawn(c: CanvasRenderingContext2D, seconds: number): void {
  if (seconds < 5.25) ascent(c, seconds);
  else if (seconds < 9) squall(c, seconds);
  else if (seconds < 12.5) harbour(c, seconds);
  else if (seconds < 15.5) lookout(c, seconds);
  else if (seconds < 21.25) leap(c, seconds);
  else coronation(c, seconds);
}

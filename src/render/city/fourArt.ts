// The pictures of The Four O'Clock Van: the salmon Kit painted on the Breadbox, the sisters' photograph in Lantern Lane, and
// the notice Jo pins up outside East Elm Kitchen, before and after. Flat inks under one dark line, lit from the upper left.
//
// Each picture is painted in its own box from the origin of whatever transform the caller has set, and nothing outside it.
import { Rng } from '../../core/rng';

type Ink = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;

const TAU = Math.PI * 2;
const SIDES = [-1, 1] as const;
const LINE = '#2c1a2b', CREAM = '#fff3d6', TOMATO = '#ec4a2f', BRICK = '#ad2c29', GOLD = '#ffb938', TEAL = '#1c7f78', PINE = '#0f4f55';

function rect(c: Ink, paint: Paint, x: number, y: number, w: number, h: number): void {
  c.fillStyle = paint;
  c.fillRect(x, y, w, h);
}

function disc(c: Ink, paint: Paint, x: number, y: number, rx: number, ry = rx): void {
  c.fillStyle = paint;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

/** An SVG path: its outline first, then its fill over the inner half of that. */
function shape(c: Ink, d: string, paint: Paint | null, ink?: string, width = 8): void {
  const p = new Path2D(d);
  if (ink) {
    c.strokeStyle = ink;
    c.lineWidth = width;
    c.stroke(p);
  }
  if (!paint) return;
  c.fillStyle = paint;
  c.fill(p);
}

/** Draws only inside a path. */
function within(c: Ink, d: string, draw: () => void): void {
  c.save();
  c.clip(new Path2D(d));
  draw();
  c.restore();
}

function placed(c: Ink, x: number, y: number, turn: number, sx: number, sy: number, draw: () => void): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(sx, sy);
  draw();
  c.restore();
}

/** A picture's own box, with round pens. */
function sheet(c: Ink, w: number, h: number, draw: () => void): void {
  c.save();
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  c.lineCap = c.lineJoin = 'round';
  draw();
  c.restore();
}

/** A gradient along a line, its colours evenly spaced. */
function fade(c: Ink, x0: number, y0: number, x1: number, y1: number, ...colors: string[]): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

/** What the ink missed, and where it spattered. */
function grain(c: Ink, rng: Rng, w: number, h: number, n: number): void {
  for (let i = 0; i < n; i++) rect(c, i % 2 ? '#fff3d64d' : '#2c1a2b30', rng.range(0, w), rng.range(0, h), rng.range(1, 4), rng.range(1, 2.2));
}

// ---------------------------------------------------------------------------
// The salmon, 768 x 432, swimming to the right. Cream and gold carry it across a street; the teal is for close by.

const SALMON = 'M700 206C676 150 600 108 500 104C380 100 270 140 190 196V236C270 300 390 326 500 312C600 300 680 262 700 206Z';
const TAIL = 'M212 192C160 176 118 120 40 62C52 130 74 178 112 214C78 254 56 306 50 372C124 322 164 262 212 242Z';
const FINS = [
  'M530 122C500 60 440 26 352 22C376 52 380 88 366 134Z',
  'M264 164C246 132 226 122 200 122C212 138 214 160 210 196Z',
  'M300 282C276 328 232 350 176 346C200 322 214 292 226 258Z',
];
/** The near fin, spread like a wing over the flank. */
const WING = 'M512 240C500 330 420 392 300 408C340 370 352 312 400 258C434 230 476 226 512 240Z';
const GRIN = 'M690 212C664 234 626 240 590 222C612 262 662 260 690 212Z';

export function paintFish(c: CanvasRenderingContext2D): void {
  sheet(c, 768, 432, () => {
    const curls = 'M92 412C130 412 130 380 158 378C186 380 184 408 164 408M548 404C600 404 604 336 656 334C698 334 704 384 670 388C648 388 646 362 664 360';
    shape(c, curls, null, PINE, 25);
    shape(c, curls, null, CREAM, 13);

    shape(c, TAIL, CREAM, PINE, 18);
    shape(c, 'M178 200C140 176 104 138 74 104M178 234C140 262 106 298 80 334M150 214H128', null, TEAL);
    for (const fin of FINS) shape(c, fin, GOLD, PINE, 18);
    shape(c, 'M498 96Q458 56 402 44M446 100Q428 76 400 68M272 292Q250 318 218 332', null, '#c96b18', 7);

    shape(c, SALMON, CREAM, PINE, 18);
    within(c, SALMON, () => {
      shape(c, 'M710 206C676 140 600 98 500 94C380 90 270 130 180 196C290 164 400 142 490 142C580 142 640 162 710 206Z', '#c4ded6');
      shape(c, 'M180 230C270 312 390 338 500 324C600 312 690 272 710 206C650 258 590 282 500 286C390 294 280 274 180 230Z', '#ffd073');
    });
    for (let i = 0; i < 6; i++) disc(c, TEAL, 296 + i * 36, 154 - i * 5.5, 6.5, 5);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) shape(c, `M${254 + i * 38 + (row % 2) * 19} ${172 + row * 27}q13 11 0 22`, null, TEAL, 6);

    shape(c, 'M532 128C498 168 496 230 524 282', null, PINE, 10);
    shape(c, WING, GOLD, PINE, 18);
    shape(c, 'M478 262C458 316 414 354 362 378M440 266C424 304 402 332 376 350', null, '#c96b18', 8);

    disc(c, '#f0745a90', 564, 218, 23, 15);
    disc(c, PINE, 604, 176, 33);
    disc(c, '#fffdf2', 604, 176, 25);
    disc(c, '#10272f', 609, 177, 18);
    disc(c, '#fffdf2', 616, 169, 7);
    disc(c, '#fffdf2', 602, 185, 3.5);
    shape(c, 'M562 134Q594 112 632 132', null, PINE, 9);
    shape(c, GRIN, '#d9432f', PINE, 14);
    shape(c, 'M592 210Q578 218 580 234', null, PINE, 8);
  });
}

// ---------------------------------------------------------------------------
// The photograph, 768 x 576: Jo on the left, Kit on the right, and the van behind them.

interface Sister { skin: string; shade: string; hair: string; shine: string }
const JO: Sister = { skin: '#f0b487', shade: '#cf825f', hair: '#7b4229', shine: '#bd7541' };
const KIT: Sister = { skin: '#d99c62', shade: '#ab6741', hair: '#2f1f2c', shine: '#765068' };

function lantern(c: Ink, x: number, y: number, r: number): void {
  disc(c, '#ffdf8a50', x, y, r * 1.9);
  shape(c, `M${x} 0V${y - r}M${x} ${y + r}v${r * 0.6}`, null, LINE, 3);
  disc(c, LINE, x, y, r * 1.2 + 3, r + 3);
  disc(c, '#ff8a3d', x, y, r * 1.2, r);
  disc(c, '#ffd873', x, y, r * 0.72, r * 0.9);
  shape(c, `M${x - r} ${y - r * 0.4}h${r * 2}M${x - r} ${y + r * 0.4}h${r * 2}`, null, '#b8482b', 2);
  for (const s of SIDES) rect(c, LINE, x - r * 0.5, y + s * r - 3, r, 6);
}

function bunting(c: Ink, x0: number, y0: number, x1: number, y1: number, sag: number, n: number): void {
  shape(c, `M${x0} ${y0}Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + 2 * sag} ${x1} ${y1}`, null, LINE, 4);
  const inks = [TOMATO, CREAM, TEAL, GOLD];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    shape(c, `M${x0 + (x1 - x0) * t - 13} ${y0 + (y1 - y0) * t + 4 * sag * t * (1 - t)}h26l-13 32Z`, inks[i % inks.length]!, LINE, 5);
  }
}

function lane(c: Ink, rng: Rng): void {
  rect(c, fade(c, 0, 0, 0, 440, '#c86f40', '#eda352', '#ffd888'), 0, 0, 768, 576);
  c.beginPath();
  for (let row = 0; row < 11; row++) for (let x = (row % 2) * 7; x < 768; x += 14) {
    c.moveTo(x + 5, row * 12);
    c.arc(x, row * 12, 5 - row * 0.4, 0, TAU);
  }
  c.fillStyle = '#a84c3a48';
  c.fill();
  disc(c, '#ffdd92', 258, 200, 168);
  disc(c, '#ffecb8', 258, 200, 146);

  const city = '#b96a45';
  for (const [x, w, top] of [[96, 46, 226], [384, 48, 132], [430, 42, 98], [476, 60, 120], [548, 36, 72], [598, 64, 106], [674, 44, 86], [722, 60, 124]] as const) {
    rect(c, city, x, top, w, 450 - top);
    for (let i = 0; i < 5; i++) rect(c, '#ffdf96', x + 6 + rng.int(0, 2) * 10, top + 9 + i * 13, 5, 7);
  }
  shape(c, 'M632 108L639 26L646 108Z', city);
  disc(c, city, 639, 64, 11, 6);

  rect(c, '#9c5b40', 0, 440, 768, 136);
  for (let i = 0; i < 46; i++) shape(c, `M${rng.range(0, 760)} ${rng.range(466, 572)}h${rng.range(12, 34)}`, null, i % 3 ? '#7e4438' : '#cf8752', 4);

  // A stall with its lamps already on.
  rect(c, '#863f36', 0, 240, 104, 340);
  rect(c, '#ffd27a', 8, 284, 82, 98);
  shape(c, 'M36 284V382M64 284V382M8 330H90', null, '#863f36', 5);
  for (let i = 0; i < 5; i++) shape(c, `M${i * 23 - 6} 218h23v40q-11.5 18 -23 0Z`, i % 2 ? CREAM : TEAL, LINE, 5);
  lantern(c, 48, 152, 21);
  lantern(c, 722, 112, 16);
  bunting(c, -10, 40, 402, 16, 48, 11);
  bunting(c, 402, 16, 780, 44, 44, 10);
}

function breadbox(c: Ink): void {
  const body = 'M392 456V172Q392 142 424 142H660Q690 142 702 168L728 254L754 276Q764 286 764 304V442Q764 456 750 456Z';
  disc(c, '#2c1a2b80', 590, 492, 206, 15);
  shape(c, body, '#d13a29', LINE, 11);
  within(c, body, () => {
    rect(c, '#f57a4f', 392, 142, 380, 14);
    rect(c, '#962823', 392, 408, 380, 50);
    rect(c, CREAM, 392, 332, 380, 32);
    rect(c, '#dcc6a2', 392, 358, 380, 6);
  });
  shape(c, 'M669 164V446M676 386H690', null, LINE, 4);
  shape(c, 'M680 178H689Q695 178 698 188L717 252H680Z', '#8ccbbd', LINE, 8);
  shape(c, 'M688 240L694 200', null, '#e9fbe9', 5);
  shape(c, 'M738 430H776V448H738Z', CREAM, LINE);
  disc(c, LINE, 750, 310, 13, 19);
  disc(c, '#ffe08a', 750, 310, 9, 15);
  for (const x of [470, 704]) {
    disc(c, LINE, x, 456, 46);
    disc(c, '#4a3442', x, 460, 36);
    disc(c, LINE, x, 460, 24);
    disc(c, CREAM, x, 460, 19);
    disc(c, BRICK, x, 460, 8);
  }
  placed(c, 476, 210, 0, 0.25, 0.25, () => paintFish(c));
}

/** An arm across the other's shoulders, with its shadow on them; the neck it passes behind is painted afterwards. */
function sleeve(c: Ink, d: string, color: string, shade: string): void {
  c.save();
  c.lineCap = 'butt';
  placed(c, 0, 12, 0, 1, 1, () => shape(c, d, null, '#2c1a2b60', 54));
  shape(c, d, null, LINE, 58);
  shape(c, d, null, color, 49);
  placed(c, 4, 14, 0, 1, 1, () => shape(c, d, null, shade, 13));
  c.restore();
}

/** A hand hanging out of its cuff, the back of it to us, its thumb to the left (right, if `side` is -1). */
function hand(c: Ink, x: number, y: number, turn: number, side: 1 | -1, { skin, shade }: Sister, cuff: string): void {
  placed(c, x, y, turn, side, 1, () => {
    const palm = 'M-17 0Q-20 14 -18 26H18Q20 14 17 0Z', fingers = 'M-14 22L-15 43M-4.5 22L-5 52M5 22L6 50M14 22L16 42M-12 8Q-24 12 -27 28';
    shape(c, palm, LINE, LINE, 9);
    shape(c, fingers, null, LINE, 20);
    shape(c, palm, skin);
    shape(c, fingers, null, skin, 12);
    shape(c, 'M-9.5 27V45M0 27V50M10.5 27V46', null, shade, 2.4);
    shape(c, 'M-25 -8H25V7H-25Z', cuff, LINE);
  });
}

function neck(c: Ink, d: string, x: number, chin: number, { skin, shade }: Sister): void {
  shape(c, d, skin, LINE);
  within(c, d, () => disc(c, shade, x + 6, chin, 42, 27));
}

/** The face both sisters have, 104 wide, about a point between the eyes; hair is separate. */
function face(c: Ink, { skin, shade, hair }: Sister): void {
  const skull = 'M-51 -34C-54 4 -50 30 -36 50C-24 66 -12 74 0 74C12 74 24 66 36 50C50 30 54 4 51 -34C50 -72 28 -88 0 -88C-28 -88 -50 -72 -51 -34Z';
  for (const s of SIDES) {
    disc(c, LINE, s * 54, 5, 13, 19);
    disc(c, skin, s * 54, 5, 9, 15);
    disc(c, shade, s * 55, 6, 4, 9);
  }
  shape(c, skull, skin, LINE, 9);
  within(c, skull, () => {
    shape(c, 'M36 -60C46 -16 46 34 6 78H64V-60Z', shade);
    shape(c, 'M-60 -95H60V-4C40 -36 8 -42 -16 -62C-30 -42 -44 -32 -52 0H-60Z', shade);
    for (const s of SIDES) disc(c, '#e8503f58', s * 34, 23, 15, 10);
  });

  for (const s of SIDES) {
    placed(c, 0, 0, 0, s, 1, () => {
      const eye = 'M9 1Q14 -13 25 -13Q35 -12 39 -3Q26 9 9 1Z';
      shape(c, eye, '#fffaea');
      within(c, eye, () => {
        disc(c, '#6b3a20', 23, -4, 8.4);
        disc(c, '#1d0f16', 23, -4, 5);
      });
      shape(c, 'M8 2Q13 -14 25 -14Q35 -13 43 -7', null, LINE, 5);
      shape(c, 'M14 7Q27 12 37 3', null, shade, 2.6);
      shape(c, 'M9 -27Q22 -37 40 -27', null, hair, 7);
      shape(c, 'M34 28Q38 36 32 42', null, shade, 3.5);
    });
    disc(c, '#fffaea', s * 23 + 3, -7.5, 2.8);
  }
  shape(c, 'M4 -2Q12 14 11 21Q7 28 -6 25', null, shade, 4);
  shape(c, 'M-6 25Q-3 23 0 26M5 26Q8 24 10 24', null, LINE, 2.4);

  const smile = 'M-27 37Q0 46 27 36Q22 62 1 63Q-20 62 -27 37Z';
  shape(c, smile, '#7d2230', LINE, 6);
  within(c, smile, () => {
    disc(c, '#e2674f', 1, 64, 15, 8);
    shape(c, 'M-30 32H30V44Q16 51 0 52Q-18 51 -30 44Z', '#fffaea');
  });
}

function bodies(c: Ink): void {
  const kit = 'M276 372C300 344 320 340 334 340H372C420 346 452 354 464 392C474 440 470 520 476 584H248C256 500 262 430 262 400Z';
  shape(c, kit, TEAL, LINE, 10);
  within(c, kit, () => {
    shape(c, 'M432 392Q418 480 428 584H490V380Z', PINE);
    shape(c, 'M306 336Q318 460 314 584H376Q374 460 368 336Z', CREAM, LINE);
    shape(c, 'M362 380Q370 480 366 584H376Q374 480 368 336Z', '#dcc6a2');
    shape(c, 'M304 400Q310 490 306 584M380 400Q384 490 384 584', null, GOLD, 4);
    shape(c, 'M430 584Q434 510 424 460M398 500L416 494', null, LINE, 5);
  });
  const jo = 'M112 356C84 362 56 372 48 402C40 440 44 520 40 584H262C266 510 274 450 268 404C258 372 236 360 214 352L176 372Z';
  shape(c, jo, TOMATO, LINE, 10);
  within(c, jo, () => {
    shape(c, 'M222 400Q250 480 230 584H290V380Z', BRICK);
    shape(c, 'M30 478Q160 502 290 474', null, CREAM, 30);
    shape(c, 'M30 508Q160 532 290 504', null, GOLD, 9);
    shape(c, 'M82 584Q90 520 84 462M206 584Q216 556 212 540', null, LINE, 5);
  });
  sleeve(c, 'M290 402C258 352 212 342 172 342C122 342 74 350 78 394', TEAL, PINE);
  sleeve(c, 'M240 406C262 352 298 328 336 328C392 328 440 336 434 382', TOMATO, BRICK);
  hand(c, 78, 398, -0.09, -1, KIT, GOLD);
  hand(c, 434, 386, 0.13, 1, JO, CREAM);
}

function kitHead(c: Ink): void {
  const { hair, shine } = KIT;
  const cap = 'M-56 -10C-64 -66 -38 -100 0 -100C38 -100 64 -66 56 -10C50 -36 40 -56 14 -66C-12 -62 -42 -50 -56 -10Z';
  neck(c, 'M310 264L312 322Q312 340 296 344Q334 378 374 344Q358 340 358 322L360 264Z', 334, 300, KIT);
  for (const s of SIDES) placed(c, 335, 0, 0, s, 1, () => shape(c, 'M36 338L14 394L42 380L54 344Z', TEAL, LINE));
  placed(c, 334, 222, -0.12, 1, 1, () => {
    shape(c, 'M4 -92C10 -136 58 -146 88 -112C116 -78 104 -20 118 20C92 24 70 -4 68 -44C66 -74 48 -86 26 -84Z', hair, LINE, 7);
    shape(c, 'M34 -118C66 -126 86 -98 90 -66M46 -104C70 -96 78 -66 82 -34', null, shine, 5);
    face(c, KIT);
    shape(c, cap, hair, LINE, 7);
    shape(c, 'M-44 -50C-36 -74 -18 -86 4 -90M-26 -54C-16 -68 -4 -78 10 -86M44 -46C42 -64 34 -76 24 -86', null, shine, 4.5);
    shape(c, 'M-54 -16Q-62 6 -56 24M-20 -62Q-40 -48 -42 -30', null, hair, 5);
    shape(c, 'M2 -98Q14 -112 32 -96Q22 -82 2 -98Z', GOLD, LINE, 7);
    for (const s of SIDES) shape(c, `M${s * 56} 22a7 7 0 1 0 0.1 0`, null, GOLD, 4);
  });
}

function joHead(c: Ink): void {
  const { hair, shine } = JO, dark = '#4d2620';
  placed(c, 176, 236, 0.1, 1, 1, () => {
    shape(c, 'M-60 -50C-84 -10 -80 40 -88 92C-70 116 -40 118 -26 108H30C48 118 76 114 88 92C76 40 82 -6 58 -52C40 -104 -40 -104 -60 -50Z', dark, LINE, 9);
  });
  const throat = 'M150 278L152 336Q150 354 134 360Q176 400 220 360Q202 354 202 336L204 278Z';
  neck(c, throat, 176, 314, JO);
  shape(c, 'M134 362Q176 402 220 362', null, LINE, 19);
  shape(c, 'M134 362Q176 402 220 362', null, CREAM, 11);
  placed(c, 176, 236, 0.1, 1, 1, () => {
    face(c, JO);
    // Parted on her right, and tucked behind neither ear.
    shape(c, 'M-68 -30C-72 -78 -40 -106 0 -106C42 -106 70 -80 68 -34C70 10 74 48 86 92C68 102 54 94 50 72C54 40 55 8 48 -16C36 -40 4 -50 -16 -72C-26 -52 -44 -40 -50 -14C-55 12 -54 40 -51 72C-56 96 -70 104 -88 92C-76 50 -70 14 -68 -30Z', hair, LINE, 8);
    shape(c, 'M-16 -74Q-14 -92 -4 -102M8 -66C36 -56 56 -34 59 2C60 34 64 58 70 84M-32 -58C-54 -40 -61 -8 -62 22Q-63 56 -70 84', null, dark, 4);
    shape(c, 'M8 -94C36 -88 56 -66 60 -34M2 -82C26 -74 44 -58 52 -38M-26 -92C-46 -80 -58 -58 -60 -32M65 14Q67 44 76 74M-68 24Q-70 50 -77 74', null, shine, 5);
  });
}

export function paintSisters(c: CanvasRenderingContext2D): void {
  sheet(c, 768, 576, () => {
    const rng = new Rng(0x4c1);
    lane(c, rng);
    breadbox(c);
    bodies(c);
    kitHead(c);
    joHead(c);
    grain(c, rng, 768, 576, 420);
  });
}

// ---------------------------------------------------------------------------
// The notice, 768 x 1024.

/** Jo's brush capitals as [width, strokes], 40 tall. */
const HAND: Record<string, readonly [number, string]> = {
  ' ': [12, ''], ':': [5, 'M3 13V14M3 29V30'], 0: [20, 'M11 2Q2 4 2 21Q3 39 11 38Q19 37 19 19Q18 2 9 2'], 4: [22, 'M14 1Q8 14 2 26L22 25M16 14Q15 28 16 39'],
  A: [23, 'M1 39Q8 20 12 1Q17 20 22 39M5 27L19 26'], C: [21, 'M20 7Q14 0 8 4Q1 11 2 23Q4 39 12 38Q18 37 21 31'],
  E: [18, 'M18 2L3 3Q4 22 3 38L19 37M4 20L15 19'], H: [21, 'M3 1Q4 20 3 39M19 1Q18 20 20 39M3 21L19 19'], I: [5, 'M3 1Q2 20 3 39'],
  J: [22, 'M8 3L22 2M16 3Q17 24 14 33Q9 42 2 32'], K: [22, 'M3 1Q4 20 2 39M20 2Q12 14 4 22M8 19Q14 30 22 39'],
  N: [22, 'M3 39Q4 20 3 2L19 38Q20 20 19 1'], O: [23, 'M12 2Q2 4 2 21Q3 39 12 38Q22 37 22 19Q21 2 10 2'],
  P: [20, 'M3 2Q4 22 3 39M3 4Q19 -1 19 11Q18 22 4 22'], S: [20, 'M18 6Q12 0 6 4Q0 10 7 17Q20 22 18 31Q13 41 2 35'],
  T: [22, 'M1 3Q12 1 22 3M12 3Q11 22 12 39'], U: [22, 'M3 1Q1 26 5 34Q12 42 18 33Q21 22 19 1'], Y: [22, 'M2 1Q5 14 12 19M22 1Q17 18 9 39'],
  o: [18, 'M9 17Q2 19 2 28Q4 39 10 38Q17 36 16 26Q14 16 7 18'],
};

/** Words by hand, `h` tall from their top left. They are strokes, so they run to the same width in every browser. */
function brushed(c: Ink, words: string, x: number, y: number, h: number, color: string): void {
  placed(c, x, y, 0, h / 40, h / 40, () => {
    for (const ch of words) {
      const [width, d] = HAND[ch]!;
      shape(c, d, null, color, 6.4);
      c.translate(width + 8, 0);
    }
  });
}

/** A line of type whose ink fills the box exactly, in whichever face the browser has. */
function headline(c: Ink, words: string, x: number, y: number, w: number, h: number, color: string): void {
  c.save();
  c.font = '400 100px Anton, Impact, "Arial Black", sans-serif';
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  const m = c.measureText(words);
  c.translate(x, y);
  c.scale(w / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight), h / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent));
  c.fillStyle = color;
  c.fillText(words, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
  c.restore();
}

/** The sisters in a white border, taped up a little crooked about (384, y). */
function snapshot(c: Ink, y: number, tilt: number): void {
  placed(c, 384, y, tilt, 1, 1, () => {
    rect(c, '#2c1a2b48', -295, -227, 606, 482);
    rect(c, '#fffdf5', -302, -236, 604, 480);
    placed(c, -284, -218, 0, 0.74, 0.74, () => paintSisters(c));
    for (const s of SIDES) placed(c, s * 268, -226, s * 0.7, 1, 1, () => {
      shape(c, 'M-42 -15H42L38 -8L43 -1L38 7L42 15H-41L-44 8L-39 1L-43 -7Z', '#e6cf94e0');
      shape(c, 'M-34 -8H32M-32 6H34', null, '#fff3d670', 2);
    });
  });
}

function board(c: Ink, rng: Rng): void {
  rect(c, fade(c, 0, 0, 768, 0, '#b97d47', '#dba869', '#c08349'), 0, 0, 768, 1024);
  for (let i = 0; i < 90; i++) rect(c, i % 3 ? '#7b45203c' : '#f3cf9360', rng.range(0, 768), rng.range(-300, 1000), rng.range(1, 3), rng.range(150, 700));
  shape(c, 'M36 44L746 38L750 1004L34 1006Z', '#3a1f1870');
  shape(c, 'M28 32L739 27L743 994L25 997Z', fade(c, 0, 0, 768, 1024, '#fff6de', '#f8e7c2', '#efd7a9'));
  grain(c, rng, 768, 1024, 260);
  for (const [x, y] of [[48, 48], [719, 45], [722, 976], [46, 978]] as const) {
    disc(c, '#3a1f1870', x + 3, y + 4, 10);
    disc(c, '#9c6420', x, y, 9);
    disc(c, '#ffd67c', x - 2, y - 2, 5);
  }
}

export function paintNotice(c: CanvasRenderingContext2D, found: boolean): void {
  sheet(c, 768, 1024, () => {
    board(c, new Rng(found ? 0x401 : 0x400));
    if (found) {
      headline(c, 'SHE’S HOME!', 80, 65, 616, 144, GOLD);
      headline(c, 'SHE’S HOME!', 76, 61, 616, 144, '#0f625f');
      snapshot(c, 486, 0.025);
      brushed(c, 'THANK YOU', 106, 758, 88, LINE);
      brushed(c, 'Jo', 122, 868, 84, BRICK);
      shape(c, 'M116 974Q216 960 336 971', null, BRICK, 7);
      placed(c, 284, 914, 0.12, 1.15, 1.15, () => {
        shape(c, 'M0 28C-44 -4 -34 -36 -12 -34C-3 -33 0 -24 0 -19C2 -28 10 -36 20 -33C42 -26 36 2 0 28Z', TOMATO, LINE, 7);
        shape(c, 'M-20 -14Q-20 -23 -12 -25', null, '#ffc3a4', 5);
      });
      disc(c, TOMATO, 566, 922, 138, 63);
      placed(c, 466, 866, 0, 0.26, 0.26, () => paintFish(c));
      return;
    }
    headline(c, 'MISSING', 81, 64, 612, 176, '#f0b98f');
    headline(c, 'MISSING', 76, 59, 612, 176, '#b3211b');
    snapshot(c, 518, -0.035);
    brushed(c, 'KIT', 76, 794, 96, LINE);
    brushed(c, 'COYOTE PASS', 76, 914, 54, LINE);
    placed(c, 606, 868, -0.06, 1, 1, () => {
      brushed(c, '4:00', -70, -33, 62, LINE);
      shape(c, 'M-92 10C-98 -50 -20 -74 44 -62C112 -48 118 30 52 56C-10 78 -100 62 -100 4C-98 -34 -50 -66 20 -72', null, TOMATO, 9);
    });
  });
}

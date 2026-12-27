// One sign painter's sheet for the launch, including the close-up details seen from the deck.
import { HOP_LEGS, HOP_STOPS } from '../world/harbourHop';
import { canvas, toTexture } from './textures/misc';

const rects = {
  fleet: [8, 8, 748, 162], bird: [768, 8, 248, 248], name: [8, 182, 748, 102],
  teak: [8, 296, 488, 208], route: [508, 296, 248, 208], instruments: [768, 268, 248, 236],
} as const;
export type Print = keyof typeof rects;

export function printUV(key: Print): number[] {
  const [x, y, w, h] = rects[key], l = x / 1024, b = 1 - (y + h) / 512, r = (x + w) / 1024, t = 1 - y / 512;
  return [l, b, r, b, r, t, l, t];
}

type Brush = CanvasRenderingContext2D;
const navy = '#082f3e', ink = '#072230', teal = '#007e85', sky = '#5be9de', ivory = '#fff2cd';
const yellow = '#ffca37', orange = '#ff8227', coral = '#f34329';

function circle(c: Brush, x: number, y: number, radius: number, color: string): void {
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}

function lettering(c: Brush, word: string, x: number, y: number, height: number, width: number, color: string): void {
  c.save();
  c.font = '900 100px Arial, sans-serif';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.translate(x, y);
  c.scale(width / c.measureText(word).width, height / 72);
  c.fillText(word, 0, 0);
  c.restore();
}

/** A belted kingfisher, with its shaggy crest and long bill just breaking the edge of the sun. */
function roundel(c: Brush): void {
  const fill = (color: string, d: string) => {
    c.fillStyle = color;
    c.fill(new Path2D(d));
  };
  circle(c, 124, 124, 123, ivory);
  circle(c, 124, 124, 115, navy);
  circle(c, 124, 124, 106, yellow);
  c.clip();
  c.fillStyle = orange;
  c.fillRect(12, 104, 224, 130);
  c.fillStyle = coral;
  c.fillRect(12, 138, 224, 100);
  fill(ivory, 'M0 160H248V175H0ZM0 182H248V191H0Z');
  fill(navy, 'M10 234Q29 171 82 127L61 133L77 112L31 113L66 90L27 89L84 66L57 58L114 54Q152 50 168 93L245 110L164 119Q136 127 155 149Q188 174 174 232Z');
  fill(teal, 'M24 228Q32 172 86 149L61 175Q101 154 127 188L100 229ZM57 100L107 69L91 85Q129 53 153 88Q131 80 101 100Z');
  fill(sky, 'M83 83L118 66L104 79ZM31 210Q54 174 81 174L46 206Z');
  fill(ivory, 'M91 122Q132 127 163 110L145 136L155 150Q105 153 91 122ZM122 167Q140 172 163 160Q190 190 165 228H129Q153 189 122 167Z');
  fill(orange, 'M143 181L166 170Q172 181 170 190L142 201Z');
  circle(c, 140, 97, 11, ivory);
  circle(c, 142, 97, 8.5, ink);
  circle(c, 144, 94, 2.7, ivory);
  fill(ink, 'M154 104L252 111L166 115Z');
  fill(sky, 'M0 214Q51 190 113 210T248 196V248H0Z');
}

function chart(c: Brush): void {
  c.fillStyle = ivory;
  c.fillRect(0, 0, 248, 208);
  c.fillStyle = navy;
  c.fillRect(0, 0, 248, 52);
  lettering(c, 'Harbour Hop', 14, 27, 24, 183, ivory);
  c.fillStyle = teal;
  c.fillRect(26, 83, 7, 96);
  for (const [i, { name: stop }] of HOP_STOPS.entries()) {
    const y = 82 + i * 47;
    circle(c, 30, y, 13, navy);
    circle(c, 30, y, 8, [yellow, orange, coral][i]!);
    lettering(c, stop, 56, y + 1, 21, 150, navy);
  }
}

function binnacle(c: Brush): void {
  c.fillStyle = ink;
  c.fillRect(0, 0, 248, 236);
  for (const x of [63, 185]) {
    circle(c, x, 64, 56, '#93a6a0');
    circle(c, x, 64, 51, ink);
    c.save();
    c.translate(x, 64);
    c.rotate(-2.2);
    for (let i = 0; i <= 20; i++) {
      c.fillStyle = i > 16 ? coral : ivory;
      c.fillRect(-1.5, -45, 3, i % 5 ? 5 : 12);
      c.rotate(0.22);
    }
    c.rotate(x === 63 ? -3.1 : -2);
    c.fillStyle = orange;
    c.fillRect(-2, -37, 4, 46);
    circle(c, 0, 0, 6, ivory);
    c.restore();
  }
  for (let i = 0; i < 6; i++) {
    const x = 23 + 40 * i;
    circle(c, x, 147, 9, i === 0 ? coral : i === 5 ? yellow : sky);
    c.fillStyle = '#56747e';
    c.fillRect(x - 13, 171, 26, 46);
    c.fillStyle = ivory;
    c.fillRect(x - 10, 177 + (i % 3) * 11, 20, 12);
  }
}

export function kingfisherArt() {
  const [sheet, c] = canvas(1024, 512);
  c.fillStyle = navy;
  c.fillRect(0, 0, 1024, 512);
  const tile = (key: Print, draw: (c: Brush) => void) => {
    const [x, y] = rects[key];
    c.save();
    c.translate(x, y);
    draw(c);
    c.restore();
  };
  tile('bird', roundel);
  tile('route', chart);
  tile('instruments', binnacle);
  tile('fleet', (c) => {
    c.transform(1, 0, -0.135, 1, 11, 0);
    lettering(c, 'Harbour', 18, 78, 89, 455, teal);
    lettering(c, 'Hop', 503, 78, 89, 227, teal);
    lettering(c, 'Harbour', 15, 71, 89, 455, ivory);
    lettering(c, 'Hop', 500, 71, 89, 227, yellow);
  });
  tile('name', (c) => {
    lettering(c, 'K I N G F I S H E R', 52, 54, 58, 644, ivory);
    for (const x of [24, 724]) circle(c, x, 51, 7, yellow);
  });
  tile('teak', (c) => {
    for (let j = 0; j < 13; j++) {
      const y = j * 16;
      c.fillStyle = ['#aa693d', '#b17948', '#ac713f', '#b77b47'][j % 4]!;
      c.fillRect(0, y, 488, 15);
      c.fillStyle = '#ffe59d44';
      c.fillRect(0, y, 488, 1.2);
      c.fillStyle = '#3e221a55';
      const join = 28 + (j * 173) % 420;
      c.fillRect(join, y, 2, 15);
      for (let k = 0; k < 6; k++) c.fillRect((k * 37 + j * 93) % 312, y + 2 + 2 * k, 35 + (j + k) % 6 * 20, 0.5);
      for (const x of [join - 6, join + 8]) circle(c, x, y + 7.5, 1.6, '#4c3227');
    }
  });
  return toTexture(sheet, true, false);
}

/** One strip for the stop blades. Put the next destination first at each gate. */
export function hopSigns() {
  const [sheet, c] = canvas(960, 512);
  for (const [i, stop] of HOP_STOPS.entries()) {
    c.save();
    c.translate(i * 320, 0);
    c.fillStyle = navy;
    c.fillRect(0, 0, 320, 512);
    c.fillStyle = ivory;
    c.fillRect(8, 8, 304, 496);
    c.fillStyle = teal;
    c.fillRect(14, 14, 292, 150);
    c.save();
    c.translate(19, 27);
    c.scale(0.39, 0.39);
    roundel(c);
    c.restore();
    lettering(c, 'Harbour', 124, 56, 31, 158, ivory);
    lettering(c, 'Hop', 124, 104, 37, 99, yellow);
    for (const [j, tint] of [yellow, orange, coral].entries()) {
      c.fillStyle = tint;
      c.fillRect(14, 139 + 8 * j, 292, 8);
    }
    lettering(c, stop.name.toUpperCase(), 28, 201, 26, 264, navy);
    c.fillStyle = navy;
    c.fillRect(14, 235, 292, 161);
    lettering(c, 'NEXT  BOAT  TO', 28, 269, 17, 165, sky);
    const next = HOP_LEGS[i]!.to;
    lettering(c, HOP_STOPS[next]!.name, 28, 315, 38, 246, ivory);
    lettering(c, 'then  ' + HOP_STOPS[HOP_LEGS[next]!.to]!.name, 28, 369, 17, 155, ivory);
    circle(c, 55, 449, 28, coral);
    circle(c, 55, 449, 21, ivory);
    circle(c, 55, 449, 15, teal);
    lettering(c, 'FREE  LOOP', 99, 450, 21, 182, navy);
    c.restore();
  }
  return toTexture(sheet, true, false);
}

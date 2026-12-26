// One small sheet for Juniper. The wheelhouse, saloon glass and enamel nameboards
// use the same sheet as the weathered hull, only on the lamplit draw.
import { Rng } from '../../core/rng';
import { canvas, toTexture } from '../textures/misc';

const tiles = {
  name: [8, 6, 1008, 124],
  cabin: [7, 143, 242, 142], reading: [263, 143, 242, 142], blind: [519, 143, 242, 142], bridge: [775, 143, 242, 142],
  sky: [775, 143, 123, 91], aft: [891, 143, 127, 91],
  deck: [5, 297, 326, 108], siding: [5, 417, 326, 90],
  hull: [341, 297, 406, 108], gate: [341, 417, 320, 90], lamp: [694, 442, 32, 32],
  crest: [763, 299, 254, 206],
} as const;

export function tile(name: keyof typeof tiles): number[] {
  const [x, y, w, h] = tiles[name];
  const u = x / 1024, t = (x + w) / 1024, v = 1 - (y + h) / 512, s = 1 - y / 512;
  return [u, v, t, v, t, s, u, s];
}

// Squared-off corners like the original enamelwork at the landing. Drawn as
// outlines so even a boat built before the city typefaces load has its name.
function letters(c: CanvasRenderingContext2D): void {
  const paint = new Path2D(
    'M122 100V36H138L151 64L164 36H180V100H165V66L154 88H148L137 66V100Z ' +
    'M190 36H206L220 79L232 36H248L228 100H211Z ' +
    'M282 24H349V99L338 110H290L279 99V75H300V91H328V42H282Z ' +
    'M371 24H392V91H420V24H441V99L430 110H382L371 99Z ' +
    'M464 110V24H484L513 76V24H533V110H513L484 58V110Z ' +
    'M556 24H607V41H592V93H607V110H556V93H571V41H556Z ' +
    'M630 110V24H688L700 36V68L688 80H651V110ZM651 42H679V62H651Z ' +
    'M722 24H786V42H743V57H780V75H743V92H786V110H722Z ' +
    'M808 110V24H866L878 36V65L865 77L886 110H862L844 78H829V110ZM829 42H857V60H829Z',
  );
  c.fillStyle = '#073338';
  c.fillRect(0, 0, 1024, 136);
  c.lineWidth = 3;
  c.strokeStyle = '#dfa658';
  c.stroke(new Path2D('M12 14H1012M12 121H1012M32 68H100M906 68H993M46 53H100M906 53H979M46 83H100M906 83H979'));
  c.fillStyle = '#a66831';
  c.save();
  c.translate(2, 3);
  c.fill(paint, 'evenodd');
  c.restore();
  c.fillStyle = '#ffedb4';
  c.fill(paint, 'evenodd');
  c.fillStyle = '#ee692f';
  for (const x of [76, 937]) {
    c.save();
    c.translate(x, 68);
    c.fill(new Path2D('M0 -33L8 -8L26 0L8 8L0 33L-8 8L-26 0L-8 -8Z'));
    c.restore();
  }
}

// No figures aboard. The tables and the two rows of seats are empty, and a
// single lamp is still burning on the chart table behind the blue bridge glass.
function glazing(c: CanvasRenderingContext2D, n: number): void {
  c.save();
  c.translate(256 * n, 136);
  const bridge = n === 3;
  const g = c.createLinearGradient(0, 0, 0, 154);
  g.addColorStop(0, bridge ? '#122932' : '#ab4b1c');
  g.addColorStop(0.35, bridge ? '#22606b' : '#ffb848');
  g.addColorStop(0.72, bridge ? '#5b8689' : '#ffe7a2');
  g.addColorStop(1, bridge ? '#cc8740' : '#ae5018');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 156);
  c.fillStyle = '#663019';
  if (!bridge) {
    const height = n === 1 ? 67 : 49;
    c.fillRect(125, 0, 6, height);
    c.fillRect(116, height - 6, 24, 6);
    const pool = c.createRadialGradient(128, height, 2, 128, height, 76);
    pool.addColorStop(0, '#fffad6');
    pool.addColorStop(1, '#ffad3d00');
    c.fillStyle = pool;
    c.fillRect(36, 8, 186, 126);
    c.fillStyle = '#fff7cd';
    c.beginPath();
    c.ellipse(128, height + 3, n === 1 ? 29 : 21, 10, 0, 0, 2 * Math.PI);
    c.fill();
    c.fillStyle = '#7f3217b8';
    if (n === 1) c.fill(new Path2D('M0 4H74Q54 75 33 87L57 153H0ZM256 4H198L226 87L201 153H256Z'));
    if (n === 2) {
      c.fillRect(0, 0, 256, 72);
      for (let y = 7; y < 69; y += 8) c.fillRect(0, y, 256, 3);
    }
    c.fillStyle = '#72311ead';
    c.fill(new Path2D('M0 107H65L80 149H0ZM256 104H197L179 149H256ZM76 116H181V122H131V149H124V122H76Z'));
    if (n === 1) {
      c.fillStyle = '#5a341cca';
      c.fill(new Path2D('M96 116L93 105H106L104 116ZM120 116L139 106L159 111V116Z'));
    }
  } else {
    c.fillStyle = '#1b3336';
    c.fillRect(0, 123, 256, 33);
    c.fill(new Path2D('M25 128L37 99H118L131 128ZM169 124L174 102H188L192 124Z'));
    c.fillStyle = '#ffbe53';
    for (let x = 48; x < 114; x += 18) c.fillRect(x, 104, 10, 5);
  }
  // A darker reveal under the lintel, old glass with a sliver of the sky.
  const reveal = c.createLinearGradient(0, 0, 0, 75);
  reveal.addColorStop(0, '#201007be');
  reveal.addColorStop(0.62, '#35170618');
  reveal.addColorStop(1, '#35170600');
  c.fillStyle = reveal;
  c.fillRect(0, 0, 256, 75);
  c.fillStyle = '#fffdeb26';
  c.fill(new Path2D('M11 93L128 0H171L11 123ZM250 5L125 155H165L250 40Z'));
  c.fillStyle = bridge ? '#0b2125' : '#592c18';
  c.fillRect(0, 28, 256, 5);
  for (const x of bridge ? [] : [81, 169]) c.fillRect(x, 0, 6, 156);
  c.restore();
}

export function juniperPaint() {
  const [paper, c] = canvas(1024, 512);
  letters(c);
  for (let i = 0; i < 4; i++) glazing(c, i);

  const rng = new Rng(1948);
  for (const [y, wood, seam, glint] of [[292, '#99714c', '#34281f', '#e2a976'], [412, '#ffecc2', '#906644', '#fff4dc']] as const) {
    c.fillStyle = wood;
    c.fillRect(0, y, 336, y === 292 ? 120 : 100);
    for (let i = y; i < y + (y === 292 ? 120 : 100); i += 17) {
      c.fillStyle = seam;
      c.fillRect(0, i, 336, 2);
      c.fillStyle = glint;
      c.fillRect(0, i + 2, 336, 1);
      const joint = rng.int(8, 308);
      c.fillStyle = seam;
      c.fillRect(joint, i, 2, 17);
      for (const x of [joint - 5, joint + 5]) c.fillRect(x, i + 7, 2, 2);
      for (let k = 0; k < 96; k++) {
        c.fillStyle = rng.chance(0.5) ? '#30150015' : '#fffff02c';
        c.fillRect(rng.range(0, 308), i + rng.range(2, 16), rng.range(1, 28), 0.9);
      }
    }
  }

  // Lapped plates below the rubbing strake, salt trailing down from the rivets.
  const hull = c.createLinearGradient(0, 292, 0, 412);
  hull.addColorStop(0, '#0b353b');
  hull.addColorStop(0.6, '#106062');
  hull.addColorStop(1, '#1f4945');
  c.fillStyle = hull;
  c.fillRect(336, 292, 418, 120);
  c.fillStyle = '#0b3031';
  c.fillRect(356, 292, 4, 120);
  for (let x = 346; x < 753; x += 21) for (let y = 302; y <= 401; y += 16) {
    if (x > 368 && y > 310 && y < 396) continue;
    c.fillStyle = '#b05d2d73';
    c.fillRect(x, y, rng.range(1, 4), rng.range(2, 34));
    c.fillStyle = '#062222';
    c.fillRect(x - 2, y - 2, 5, 6);
    c.fillStyle = '#80a394';
    c.fillRect(x - 2, y - 2, 5, 2);
  }
  c.fillStyle = '#ffb338';
  c.fillRect(336, 412, 337, 100);
  c.save();
  c.beginPath();
  c.rect(336, 412, 337, 100);
  c.clip();
  c.fillStyle = '#222b29';
  for (let x = 336; x < 643; x += 60) for (let i = 0; i < 100; i++) c.fillRect(x + 0.58 * i - 30, 412 + i, 30, 1);
  c.restore();
  for (let i = 0; i < 4400; i++) {
    c.fillStyle = rng.chance(0.59) ? '#fff3c724' : '#2c180933';
    c.fillRect(rng.range(0, 750), rng.range(292, 512), rng.range(0.5, 4), rng.range(0.5, 2));
  }
  c.fillStyle = '#fff';
  c.fillRect(674, 412, 80, 100);

  // The line's house mark on the funnel. An evergreen inside the setting sun.
  c.fillStyle = '#0b3738';
  c.fillRect(754, 292, 270, 220);
  c.fillStyle = '#ffbc4e';
  c.beginPath();
  c.arc(889, 403, 89, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#e45827';
  for (let i = 0; i < 3; i++) c.fillRect(799, 406 + 12 * i, 180, 7);
  c.fillStyle = '#0b3738';
  c.fill(new Path2D('M889 331L917 380H904L938 414H918L958 452H820L861 414H841L874 380H861Z'));
  c.strokeStyle = '#ffedb9';
  c.lineWidth = 7;
  c.stroke(new Path2D('M784 451Q805 440 826 451T868 451T910 451T952 451T994 451M818 472Q836 463 854 472T890 472T926 472T962 472'));
  const map = toTexture(paper, true, false);
  map.name = 'juniper-enamel';
  return map;
}

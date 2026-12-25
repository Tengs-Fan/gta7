// The same cutouts supply the plants close to the camera and the outermost rows of the distant fields.
import { Rng } from '../../core/rng';
import { canvas } from '../textures/misc';

type Tuft = 'wheat' | 'canola';
const cards: Partial<Record<Tuft, HTMLCanvasElement>> = {};
const W = 384;
const H = 512;

export function tuftCard(crop: Tuft): HTMLCanvasElement {
  if (cards[crop]) return cards[crop];
  const [card, ctx] = canvas(W, H);
  const rng = new Rng(0x78ae);
  if (crop === 'wheat') wheat(ctx, rng);
  else canola(ctx, rng);
  // Dark inside the stand, in full light at the tips. Keep the alpha of the cutout.
  ctx.globalCompositeOperation = 'source-atop';
  const shade = ctx.createLinearGradient(0, H * 0.2, 0, H);
  shade.addColorStop(0, 'rgba(46,31,10,0)');
  shade.addColorStop(1, 'rgba(27,26,7,0.65)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  cards[crop] = card;
  return card;
}

function wheat(ctx: CanvasRenderingContext2D, rng: Rng): void {
  for (let i = 0; i < 25; i++) {
    // Stagger the stems. Draw in each one's frame so its ears and awns lean with it.
    ctx.save();
    const base = 30 + ((i * 139) % 325);
    const tip = Math.max(29, Math.min(W - 29, base + rng.range(-52, 52)));
    ctx.translate(base, H);
    ctx.rotate((tip - base) / H);
    const len = rng.range(310, 409);
    const straw = rng.pick(['#d3a452', '#bf9145', '#edc876', '#c3a45a']);
    ctx.fillStyle = straw;
    ctx.fillRect(-2, -len, 4, len + 8);
    ctx.fillStyle = '#f0cd81';
    ctx.fillRect(-2, -len, 1, len + 8);
    // Narrow curling blades with an overhanging tip.
    for (let j = 0; j < 4; j++) {
      const y = -len * (0.15 + j * 0.2);
      const dx = (j % 2 ? -1 : 1) * rng.range(35, 87);
      const dy = rng.range(42, 101);
      ctx.fillStyle = j < 2 ? '#a18743' : straw;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(dx * 0.4, y - dy * 1.5, dx, y - dy * 0.62);
      ctx.quadraticCurveTo(dx * 0.5, y - dy * 1.15, 0, y + 17);
      ctx.fill();
    }
    ctx.translate(0, -len);
    ctx.rotate(rng.range(-0.21, 0.21));
    ctx.fillStyle = straw;
    ctx.fillRect(-2, -64, 4, 65);
    for (let k = 0; k < 16; k++) {
      const side = k % 2 ? 1 : -1;
      const y = -k * 4;
      const x = side * (4 - k * 0.14);
      ctx.strokeStyle = '#f2d38a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x * 3.3, y - rng.range(20, 34));
      ctx.stroke();
      ctx.fillStyle = rng.pick(['#f4d48b', '#cda14e', '#dcad57', '#ebc573']);
      ctx.beginPath();
      ctx.ellipse(x, y - 5, 3.8, 9, side * 0.44, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function canola(ctx: CanvasRenderingContext2D, rng: Rng): void {
  for (let i = 0; i < 9; i++) {
    const x = 52 + ((i * 119) % 280);
    const y = rng.range(42, 125);
    const stem = rng.pick(['#7b953c', '#7a8a32', '#99a83e']);
    ctx.fillStyle = stem;
    ctx.fillRect(x - 3, y, 6, H - y);
    // The broad blue-green leaves sit below sprays of four-petalled flowers.
    for (let j = 0; j < 8; j++) {
      ctx.save();
      ctx.translate(x, H - 20 - 42 * j);
      const dir = j % 2 ? -1 : 1;
      ctx.scale(dir * Math.min(1, (dir > 0 ? W - x : x) / 91), 1);
      ctx.rotate(rng.range(-0.92, -0.22));
      ctx.fillStyle = rng.pick(['#577635', '#4b652f', '#779240', '#7e9339']);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(28, -1, 41, -40, 87, -9);
      ctx.bezierCurveTo(59, 26, 32, 4, 0, 3);
      ctx.fill();
      ctx.fillStyle = stem;
      ctx.fillRect(0, 0, 64, 2);
      ctx.restore();
    }
    for (const side of [-1, 1, 0]) {
      const tx = Math.max(31, Math.min(W - 31, x + side * rng.range(30, 57)));
      const ty = y + Math.abs(side) * rng.range(24, 73);
      ctx.strokeStyle = stem;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, ty + 113);
      ctx.quadraticCurveTo(tx, ty + 76, tx, ty - 19);
      ctx.stroke();
      for (let j = 0; j < 12; j++) {
        ctx.save();
        ctx.translate(tx + rng.range(-19, 19), ty + rng.range(-28, 28));
        ctx.rotate(rng.range(-0.7, 0.7));
        ctx.fillStyle = rng.pick(['#ffdb1b', '#ffea48', '#ffdf24', '#fad111', '#e9bf12']);
        for (let petal = 0; petal < 4; petal++) {
          ctx.beginPath();
          ctx.ellipse(5, 0, 5.5, 4.1, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.rotate(Math.PI / 2);
        }
        ctx.fillStyle = '#c9961a';
        ctx.fillRect(-2.5, -2.5, 5, 5);
        ctx.restore();
      }
    }
  }
}

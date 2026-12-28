// The album preview and the downloaded prints use the same artwork.
import { COAST, PACIFIC, POSTCARDS, tourOf } from '../../render/postcards';
import { drawStamp } from './postmarks';

const W = 1500, H = 800;
const INK = '#19343f', SEA = '#27736d', RED = '#bd4737', PAPER = '#fff1d5';
const number = (id: number) => String(id + 1).padStart(2, '0');
// Both original tours carried the Saint-Azur imprint.
const imprint = (id: number) => id < PACIFIC.first ? COAST.print : tourOf(id).print;

type Photo = ImageBitmap | HTMLCanvasElement;

/** A round cancellation and four rippling lines, printed partly over the stamp. */
function postmark(c: CanvasRenderingContext2D, x: number, y: number, size: number, time: string): void {
  c.save();
  c.translate(x, y);
  c.rotate(-0.16);
  c.scale(size / 200, size / 200);
  c.globalAlpha = 0.82;
  c.strokeStyle = c.fillStyle = INK;
  c.lineWidth = 4;
  for (const r of [73, 95]) {
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
  }
  for (let row = -3; row <= 3; row += 2) {
    const v = 13 * row;
    c.beginPath();
    c.moveTo(-231, v);
    c.bezierCurveTo(-166, v - 46, -149, v + 22, -96, v - 5);
    c.stroke();
  }
  c.textAlign = 'center';
  c.font = 'bold 20px Rajdhani';
  c.fillText('ST • AZUR', 0, -26);
  c.fillText('POSTES', 0, 49);
  c.font = '32px Anton';
  c.fillText(time, 0, 15);
  c.restore();
}

function paper(c: CanvasRenderingContext2D): void {
  c.fillStyle = PAPER;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 30; i++) {
    c.fillStyle = i % 2 ? RED : SEA;
    for (const y of [9, H - 21]) {
      c.beginPath();
      c.moveTo(14 + 50 * i, y);
      c.lineTo(47 + 50 * i, y);
      c.lineTo(36 + 50 * i, y + 12);
      c.lineTo(3 + 50 * i, y + 12);
      c.fill();
    }
  }
}

function clue(c: CanvasRenderingContext2D, id: number): void {
  const place = POSTCARDS[id];
  c.fillStyle = RED;
  c.font = 'bold 38px Rajdhani';
  c.fillText('Nº ' + number(id) + '     /     ' + imprint(id), 82, 126);
  c.fillStyle = INK;
  c.font = '84px Anton';
  c.fillText(place.title, 80, 284, 799);
  c.fillStyle = SEA;
  c.fillRect(83, 331, 84, 8);
  c.fillStyle = INK;
  c.font = '600 44px Rajdhani';
  let line = '', y = 424;
  for (const word of place.hint.split(' ')) {
    if (c.measureText(line + word).width > 770) {
      c.fillText(line, 82, y);
      y += 54;
      line = '';
    }
    line += word + ' ';
  }
  c.fillText(line, 82, y);
  c.fillStyle = '#b6b499';
  c.fillRect(912, 74, 2, 652);
  c.fillRect(82, 644, 754, 2);
  c.font = 'bold 40px Rajdhani';
  c.fillStyle = SEA;
  c.fillText(place.name.toUpperCase(), 82, 715);
  c.save();
  c.translate(1200, 399);
  c.rotate(0.054);
  c.shadowColor = '#433e3550';
  c.shadowBlur = 20;
  c.shadowOffsetY = 7;
  drawStamp(c, id, -201, -251, 402);
  c.restore();
}

/** Fit the entire composition, including a shifted frame or a portrait lens. */
function print(c: CanvasRenderingContext2D, id: number, photo: Photo, time: string): void {
  const place = POSTCARDS[id];
  c.fillStyle = INK;
  c.fillRect(34, 43, 1176, 661);
  const k = Math.min(1176 / photo.width, 661 / photo.height);
  const w = photo.width * k, h = photo.height * k;
  c.drawImage(photo, 622 - w / 2, 373.5 - h / 2, w, h);
  c.font = 'bold 39px Rajdhani';
  c.fillText(place.title, 34, 756);
  c.fillStyle = SEA;
  c.textAlign = 'right';
  c.fillText('Nº ' + number(id) + '    /    ' + imprint(id), 1210, 756);
  c.textAlign = 'left';
  drawStamp(c, id, 1246, 50, 216);
  postmark(c, 1383, 346, 150, time);
  c.save();
  c.translate(1324, 755);
  c.rotate(-Math.PI / 2);
  c.fillStyle = INK;
  c.font = '66px Anton';
  c.fillText(place.name.toUpperCase(), 0, 0, 332);
  c.fillStyle = RED;
  c.font = 'bold 30px Rajdhani';
  c.fillText('CARTE POSTALE', 1, 52);
  c.restore();
}

export function drawCard(canvas: HTMLCanvasElement, id: number, photo?: Photo, time = ''): void {
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  paper(c);
  if (photo) print(c, id, photo, time);
  else clue(c, id);
}

/** A tour poster unlocked when the last location has been photographed. */
export function contactSheet(photos: ReadonlyMap<number, { image: ImageBitmap; time: string }>, tour = COAST): HTMLCanvasElement {
  const sheet = document.createElement('canvas');
  sheet.width = 2 * W + 3 * 56;
  const rows = tour.count / 2;
  sheet.height = rows * H + (rows + 1) * 56 + 230;
  const c = sheet.getContext('2d')!;
  c.fillStyle = INK;
  c.fillRect(0, 0, sheet.width, sheet.height);
  c.fillStyle = PAPER;
  c.font = '142px Anton';
  c.fillText(tour.print, 56, 191);
  c.textAlign = 'right';
  c.fillStyle = '#89d8bf';
  c.font = 'bold 62px Rajdhani';
  c.fillText(tour.subtitle, sheet.width - 56, 187, sheet.width * 0.58);
  const card = document.createElement('canvas');
  for (let i = 0; i < tour.count; i++) {
    const id = tour.first + i;
    const { image, time } = photos.get(id)!;
    drawCard(card, id, image, time);
    c.drawImage(card, 56 + i % 2 * (W + 56), 286 + Math.floor(i / 2) * (H + 56));
  }
  return sheet;
}

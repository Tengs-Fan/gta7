// Five small swatches in the unused half of the strip below North Star's three CRT frames.
// The fly is neutral, coloured panel by panel on the mesh. The other swatches are printed in colour.
import { Rng } from '../../core/rng';
import { ELM_TILES } from './elmWindows';
import type { RectUV } from './elmSupper';

const TOP = 448 * 3 + 224;
const tiles = {
  fly: [0, 0, 128, 104],
  plaid: [0, 104, 64, 64],
  wool: [64, 104, 64, 64],
  fruit: [0, 168, 64, 56],
  peaks: [64, 168, 64, 56],
} as const;
export type Fabric = keyof typeof tiles;

export function clothTile(uv: RectUV, tile: Fabric) {
  const [x, y, w, h] = tiles[tile];
  const [left, bottom, right, , , top] = uv(ELM_TILES + x, TOP + y, w, h);
  return (u: number, v: number) => [left + (right - left) * u, bottom + (top - bottom) * v];
}

export function drawElmCloth(c: CanvasRenderingContext2D): void {
  const rng = new Rng(4198);
  const rect = (x: number, y: number, width: number, height: number, colour: string) => {
    c.fillStyle = colour;
    c.fillRect(x, y, width, height);
  };
  const panel = (tile: Fabric, ground: string, detail: () => void) => {
    const [x, y, w, h] = tiles[tile];
    c.save();
    c.translate(ELM_TILES + x, TOP + y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    rect(0, 0, w, h, ground);
    detail();
    c.restore();
  };
  panel('fly', '#6c6b6a', () => {
    // Tension creases from the corners, a bias weave and dirty splash marks round the hem.
    for (let i = 0; i < 34; i++) {
      const x = rng.range(-12, 140), y = i % 2 ? 104 : 0;
      const aim = x + rng.range(-35, 35), end = y + (i % 2 ? -1 : 1) * rng.range(15, 84);
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + s * 4.5, y);
        c.quadraticCurveTo(0.5 * (x + aim) + s, 0.5 * (y + end), aim, end);
        c.fillStyle = s < 0 ? '#18110d4c' : '#e4e1ca28';
        c.fill();
      }
    }
    for (let i = 0; i < 128; i += 4) {
      rect(i, 0, 1, 104, '#ecebec0c');
      rect(0, i, 128, 1, '#1f1c1c14');
    }
    const dirt = c.createLinearGradient(0, 68, 0, 103);
    dirt.addColorStop(0, '#311e0f00');
    dirt.addColorStop(1, '#251a158f');
    c.fillStyle = dirt;
    c.fillRect(0, 68, 128, 36);
    for (let i = 0; i < 115; i++) rect(rng.range(0, 128), rng.range(80, 103), rng.range(0.4, 2.1), rng.range(1, 4), '#24190a40');
    for (const x of [3, 123]) {
      rect(x, 0, 2, 104, '#191a1b55');
      for (let y = 0; y < 104; y += 4) rect(x + 1, y, 0.75, 2.5, '#ebddc495');
    }
  });
  panel('plaid', '#a93222', () => {
    for (let i = 0; i < 2; i++) {
      for (const x of [8, 36]) {
        rect(x, 0, 14, 64, '#071d2bbc');
        rect(x + 6, 0, 2, 64, '#43838378');
        rect(x + 18, 0, 1.2, 64, '#f1c673da');
        rect(x + 21, 0, 1.2, 64, '#f6dfb3a3');
      }
      c.transform(0, 1, 1, 0, 0, 0);
    }
  });
  panel('wool', '#e3c79c', () => {
    for (const y of [4, 37]) {
      rect(0, y, 64, 20, '#245361');
      rect(0, y + 3, 64, 14, '#b14d31');
      for (let x = -5; x < 70; x += 14) {
        c.save();
        c.translate(x, y + 10);
        c.rotate(Math.PI / 4);
        rect(-4.7, -4.7, 9.4, 9.4, '#ffdd91');
        rect(-2.5, -2.5, 5, 5, '#234253');
        c.restore();
      }
      rect(0, y + 23, 64, 3, '#905134');
    }
  });
  const sun = (x: number, y: number, r: number, colour: string) => {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fillStyle = colour;
    c.fill();
  };
  panel('fruit', '#caa16d', () => {
    rect(4, 5, 56, 46, '#274d43');
    rect(6, 7, 52, 42, '#eed295');
    sun(27, 25, 10, '#ad3820');
    sun(38, 26, 9, '#dd4a20');
    rect(31, 9, 3, 11, '#4d3e22');
    c.beginPath();
    c.ellipse(39, 13, 8, 3, -0.34, 0, Math.PI * 2);
    c.fillStyle = '#347349';
    c.fill();
    c.textAlign = 'center';
    c.font = 'bold 12px sans-serif';
    c.fillStyle = '#294335';
    c.fillText('VALLEY', 32, 46, 48);
  });
  panel('peaks', '#f0ddb7', () => {
    rect(5, 5, 54, 46, '#256c85');
    sun(43, 18, 10, '#fda551');
    c.fillStyle = '#153447';
    c.fill(new Path2D('M5 33L22 11L38 32L47 23L59 36V49H5Z'));
    c.fillStyle = '#efe1bc';
    c.fill(new Path2D('M12 24L22 11L32 24L23 19L20 22L19 18Z'));
    for (const y of [36, 42, 46]) rect(6, y, 52, 2, '#58a69d');
  });
}

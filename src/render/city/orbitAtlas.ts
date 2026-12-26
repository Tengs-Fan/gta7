// Posters, velvet, a neon sign, the floor and the brick behind the wainscot share
// one page. The pools of lamplight and stool shadows on the boards never move.
import { Rng } from '../../core/rng';
import { HALL, MIC, STAGE, STOOLS, TABLES } from '../../world/orbit';
import { canvas, noise, toTexture } from '../textures/misc';
import { drawOrbitPoster } from './orbitArt';

type Context = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

export function orbitAtlas(software: boolean) {
  const size = software ? 1024 : 1536;
  const [sheet, ctx] = canvas(size, size);
  ctx.scale(size / 2048, size / 2048);
  const rng = new Rng(3742);
  const tile = (x: number, y: number, w: number, h: number, paint: () => void) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    paint();
    ctx.restore();
  };
  for (let i = 0; i < 4; i++) tile(i * 512, 0, 512, 768, () => drawOrbitPoster(ctx, i));
  tile(0, 768, 1024, 512, () => marquee(ctx));
  tile(0, 1280, 1024, 768, () => floor(ctx, rng));
  tile(1024, 768, 1024, 768, () => velvet(ctx, rng));
  tile(1024, 1536, 1024, 512, () => brick(ctx, rng));
  noise(ctx, size, size, rng, 9);
  return toTexture(sheet, true, false);
}

function glow(c: Context, x: number, y: number, r: number, colour: string): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, colour);
  g.addColorStop(1, colour.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

function marquee(c: Context): void {
  c.fillStyle = '#130e20';
  c.fillRect(0, 0, 1024, 512);
  for (const x of [270, 740]) glow(c, x, 221, 321, '#a52c4c6b');
  const neon = (colour: string, draw: () => void) => {
    c.lineJoin = c.lineCap = 'round';
    for (const [width, blur, ink] of [[20, 42, colour + '55'], [10, 19, colour], [4, 6, '#fff3d3']] as const) {
      c.shadowColor = colour;
      c.shadowBlur = blur;
      c.lineWidth = width;
      c.strokeStyle = ink;
      draw();
    }
    c.shadowBlur = 0;
  };
  neon('#ff554e', () => {
    c.beginPath();
    c.ellipse(512, 233, 454, 118, -0.24, 0, TAU);
    c.stroke();
  });
  for (const [x, y, radius] of [[131, 147, 35], [808, 404, 28], [897, 308, 21], [272, 89, 16]]) {
    neon('#ffc45d', () => {
      c.beginPath();
      c.moveTo(x, y - radius);
      c.lineTo(x, y + radius);
      c.moveTo(x - radius * 0.7, y);
      c.lineTo(x + radius * 0.7, y);
      c.stroke();
    });
  }
  c.font = '207px Anton, Impact, sans-serif';
  c.textAlign = 'center';
  c.translate(506, 315);
  c.transform(1.12, -0.046, -0.14, 1, 0, 0);
  c.strokeStyle = '#160f22';
  c.lineWidth = 30;
  c.strokeText('ORBIT', 0, 0);
  c.fillStyle = '#31162a';
  c.fillText('ORBIT', 0, 0);
  neon('#ff5364', () => c.strokeText('ORBIT', 0, 0));
  c.fillStyle = '#9afffc';
  c.font = 'bold 39px Rajdhani, sans-serif';
  c.shadowColor = '#43d8db';
  c.shadowBlur = 12;
  c.fillText('E A S T    E L M     ★     L I V E', 0, 108);
}

function velvet(c: Context, rng: Rng): void {
  c.fillStyle = '#450e25';
  c.fillRect(0, 0, 1024, 768);
  // Each fold fans out towards the hem. Three bands roll from wine to scarlet in the stage lights.
  for (let i = -1; i <= 25; i++) {
    const x = i * 42, k = rng.range(-5, 4);
    const g = c.createLinearGradient(x, 0, x + 42, k * 0.062);
    for (const [s, col] of [[0, '#4d0a1e'], [0.32, '#b41b33'], [0.58, '#ea4047'], [0.88, '#640e22'], [1, '#380a1c']] as const) g.addColorStop(s, col);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - 1, 0); c.lineTo(x + 43, 0);
    c.lineTo(x + 43 + k, 768); c.lineTo(x + k - 3, 768);
    c.fill();
  }
  c.fillStyle = '#0c0718b8';
  c.fillRect(0, 0, 1024, 768);
  c.globalCompositeOperation = 'screen';
  for (const x of [215, 805]) glow(c, x, 315, 440, '#d7213865');
  glow(c, 512, 748, 450, '#ff773358');
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 120; i++) {
    const x = rng.range(0, 1024), y = rng.range(50, 705);
    c.fillStyle = '#ffd8b9';
    c.beginPath();
    c.arc(x, y, rng.range(0.6, 2.1), 0, TAU);
    c.fill();
  }
}

function brick(c: Context, rng: Rng): void {
  c.fillStyle = '#3b2532';
  c.fillRect(0, 0, 1024, 512);
  for (let row = 0; row < 16; row++) for (let j = -1; j < 10; j++) {
    const x = j * 102.4 + (row % 2) * 51, y = row * 32;
    c.fillStyle = rng.pick(['#5b2a2d', '#54232b', '#794132', '#5d302f', '#672d33']);
    c.fillRect(x, y, 100, 30);
    c.fillStyle = '#ffd39832';
    c.fillRect(x, y, 98, 1.5);
    c.fillStyle = '#0c060c68';
    c.fillRect(x, y + 27, 100, 3);
  }
  c.fillStyle = '#110e1f8e';
  c.fillRect(0, 0, 1024, 512);
  for (const x of [256, 768]) glow(c, x, 245, 255, '#fe822c63');
  for (const y of [0, 512]) {
    const shade = c.createLinearGradient(0, y, 0, 260);
    shade.addColorStop(0, '#05091ac0');
    shade.addColorStop(1, '#05091a00');
    c.fillStyle = shade;
    c.fillRect(0, Math.min(y, 260), 1024, 262);
  }
}

function floor(c: Context, rng: Rng): void {
  c.fillStyle = '#140d14';
  c.fillRect(0, 0, 1024, 768);
  for (let j = 0; j < 64; j++) {
    const x = j * 16;
    for (let y = rng.int(-158, 0); y <= 768; y += 176) {
      c.fillStyle = rng.pick(['#593424', '#492625', '#693a2a', '#62302a', '#462423']);
      c.fillRect(x + 1, y + 1, 15, 175);
      for (let i = 0; i < 14; i++) {
        c.fillStyle = i % 2 ? '#fcac6d11' : '#22121b40';
        c.fillRect(x + rng.int(1, 15), y + rng.int(1, 90), 1, rng.int(18, 87));
      }
    }
  }
  // An old red aisle runner, viewed from the door towards the stage.
  c.fillStyle = '#7b1730';
  c.fillRect(437, 0, 150, 768);
  for (const x of [442, 449, 574, 581]) {
    c.fillStyle = '#d09a51';
    c.fillRect(x, 0, 2, 768);
  }
  for (let y = 0; y < 768; y += 16) for (let x = 464; x < 570; x += 24) {
    c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
    c.fillStyle = '#951c36'; c.fillRect(-5, -5, 10, 10); c.restore();
  }
  c.fillStyle = '#08091a8d';
  c.fillRect(0, 0, 1024, 768);
  const u = (x: number) => (x - HALL.minX) * 1024 / (HALL.maxX - HALL.minX);
  const v = (z: number) => (z - HALL.minZ) * 768 / (HALL.maxZ - HALL.minZ);
  for (const { x, z } of TABLES) {
    glow(c, u(x), v(z), 147, '#ff8d3544');
    glow(c, u(x), v(z), 72, '#090412df');
  }
  for (const { x, z } of STOOLS) glow(c, u(x), v(z), 38, '#060410f9');
  glow(c, 512, 173, 300, '#fa384235');
  glow(c, 514, 815, 173, '#fac87551');

  // The raised stage reuses the otherwise hidden part of the floor map. Lay its
  // boards across the room, then paint the crossed spots and shadows into them.
  const a = u(STAGE.minX), b = u(STAGE.maxX), d = v(STAGE.maxZ);
  c.save();
  c.beginPath();
  c.rect(a - 1, 0, b - a + 2, d + 1);
  c.clip();
  c.fillStyle = '#21111c';
  c.fillRect(0, 0, 1024, d + 1);
  for (let j = 0; j < 21; j++) {
    const y = d * j / 21;
    for (let x = a + rng.int(-200, 0); x < b; x += 210) {
      c.fillStyle = rng.pick(['#65302a', '#592826', '#532524', '#5c302c', '#492224']);
      c.fillRect(x, y, 209, d / 21 - 0.9);
      for (let k = 0; k < 11; k++) {
        c.fillStyle = rng.pick(['#20101c33', '#f2b56d29', '#100b132d']);
        c.fillRect(x + rng.int(5, 85), y + rng.int(0, 8), rng.int(12, 120), 0.82);
      }
      c.fillStyle = '#180f1566';
      for (const i of [1.4, 6.6]) c.fillRect(x + 6, y + i, 1.8, 1.8);
    }
  }
  c.globalCompositeOperation = 'lighter';
  const sx = u(MIC.x), sz = v(MIC.z);
  for (const side of [-1, 1]) {
    glow(c, sx + 211 * side, sz - 34, 122, '#ea5a4333');
    c.save();
    c.translate(sx, sz);
    c.rotate(side * 0.23);
    c.scale(1.27, 0.67);
    const spot = c.createRadialGradient(0, 0, 0, 0, 0, 115);
    spot.addColorStop(0, '#ffb8726b');
    spot.addColorStop(0.65, '#ffad6b42');
    spot.addColorStop(1, '#d9533800');
    c.fillStyle = spot;
    c.fillRect(-115, -115, 230, 230);
    c.restore();
  }
  c.restore();
  // Weight at the bases, trailing away from the stage lights.
  for (const side of [-1, 1]) {
    glow(c, sx + 272 * side, sz + 24, 65, '#0e0614e8');
    glow(c, sx + 210 * side, sz - 75, 41, '#11071695');
  }
  glow(c, sx, sz - 24, 50, '#270c1582');
  glow(c, sx + 18, sz + 30, 25, '#140419d6');
  c.strokeStyle = '#200f168c';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(sx + 18, sz + 30);
  c.lineTo(sx + 58, sz - 59);
  c.stroke();
}

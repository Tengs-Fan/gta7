// Route 99. The two sides read the same way from the pavement. Leave the
// middle door and the arches between the lettering and the breaching orca.
import * as THREE from 'three';
import type { CedarStop } from '../world/cedarLoop';
import type { StopPrint } from './busStops';
import { canvas } from './textures/misc';

const SEA = '#004e57', GOLD = '#ffca46', INK = '#072c3c', WHITE = '#fff7df';

function decal(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let livery: THREE.CanvasTexture | undefined;
function artwork(): THREE.CanvasTexture {
  if (livery) return livery;
  const [c, g] = canvas(2048, 228);
  g.scale(2, 2);
  g.fillStyle = SEA;
  g.fillRect(0, 0, 1024, 82);
  const shape = (color: string, d: string) => {
    g.fillStyle = color;
    g.fill(new Path2D(d));
  };
  // The painted white rail sits between the gold pinstripe and the mountains.
  g.fillStyle = GOLD;
  g.fillRect(0, 6, 1024, 4);
  shape('#65c9bd', 'M0 68L58 50 134 59 233 26 305 47 337 19 410 44 466 18 535 48 593 30 648 56 778 24 850 50 897 23 1024 42V82H0Z');
  shape(WHITE, 'M316 37L337 19 372 31 353 30 344 33 336 28Z M447 28L466 18 491 29 476 26 470 28 464 24Z M734 35L778 24 808 35 780 32 772 35 770 31Z');
  g.fillStyle = GOLD;
  g.beginPath();
  g.arc(391, 44, 27, 0, Math.PI * 2);
  g.fill();
  shape('#168c94', 'M0 56Q145 28 283 54T551 41T835 49T1024 61V82H0Z');
  shape(INK, 'M0 75Q140 44 277 68T535 57T795 65T1024 54V82H0Z');
  // Dorsal fin, eye patch and white saddle, seen against a low sunset.
  shape(INK, 'M277 73Q310 71 326 57Q315 45 299 40Q319 37 334 47Q337 32 349 29Q346 39 344 49L367 46Q378 31 372 21Q386 26 390 43Q436 41 444 57Q429 76 384 67L365 78 359 66Q340 63 331 61Q305 75 277 73');
  shape(WHITE, 'M350 56Q374 63 396 60Q423 63 442 57Q424 70 390 65L378 66 371 62Z M408 52Q421 45 425 52Q418 56 408 52');
  shape('#89d9cd', 'M280 68Q330 58 362 73L338 70 308 75Z M390 71Q425 61 462 67L435 68 421 74Z');
  g.fillStyle = INK;
  g.beginPath();
  g.roundRect(566, 26, 178, 48, 8);
  g.fill();
  g.textAlign = 'center';
  g.fillStyle = GOLD;
  g.font = 'bold 36px sans-serif';
  g.fillText('99', 598, 63);
  g.fillStyle = WHITE;
  g.font = 'bold 22px sans-serif';
  g.fillText('CEDAR', 682, 48);
  g.font = 'bold 13px sans-serif';
  g.fillText('T R A N S I T', 682, 64);
  // Compact repeat of the logo below the rear glass, visible in chase view.
  g.fillStyle = GOLD;
  g.fillRect(0, 82, 256, 32);
  g.fillStyle = INK;
  for (const x of [0, 24, 219, 243]) g.fill(new Path2D('M' + x + ' 82h14l-14 32h-14Z'));
  g.font = 'bold 20px sans-serif';
  g.fillText('CEDAR TRANSIT', 128, 105, 165);
  return livery = decal(c);
}

// The existing wear shader supplies the metal's rest position under dents.
// Keep one body draw and preserve the clear coat, dirt and weather passes.
export function cedarPaint(paint: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  const base = paint.onBeforeCompile;
  const key = paint.customProgramCacheKey() + '-cedar-bus';
  paint.name = 'cedar-loop';
  paint.map = artwork();
  paint.customProgramCacheKey = () => key;
  paint.onBeforeCompile = function (shader, renderer) {
    base.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
bool rearPanel = vWearAt.z < -5.5 && vWearN.z < -0.8;
bool sidePanel = abs(vWearAt.x) > 1.20 && abs(vWearN.x) > 0.7;
float wrapV = rearPanel ? (vWearAt.y - 1.44) / 0.24 : (vWearAt.y - 0.29) / 0.92;
float printV = clamp(wrapV, 0.02, 0.98);
vec2 wrapAt = rearPanel ? vec2((0.5 - vWearAt.x / 2.5) * 0.25, 32.0 * printV / 114.0)
                        : vec2(0.5 - sign(vWearAt.x) * vWearAt.z / 11.5, (32.0 + 82.0 * printV) / 114.0);
vec3 wrapPaint = texture2D(map, wrapAt).rgb;
if ((sidePanel || rearPanel) && wrapV >= 0.0 && wrapV <= 1.0) diffuseColor.rgb = wrapPaint;
`);
  };
  return paint;
}

/** The two sides of a transfer board point along the same physical walkway. */
export function cedarStopPrint(stops: readonly CedarStop[]): StopPrint {
  const [c, g] = canvas(768, 580);
  g.fillStyle = '#737b80';
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  for (const way of [0, 1]) {
    const x = way * 128;
    g.fillStyle = WHITE;
    g.fillRect(x, 0, 128, 192);
    g.fillStyle = SEA;
    g.fillRect(x + 5, 5, 118, 182);
    g.fillStyle = GOLD;
    g.fillRect(x + 5, 5, 118, 9);
    g.font = 'bold 76px sans-serif';
    g.fillText('99', x + 64, 90);
    g.fillStyle = WHITE;
    g.font = 'bold 26px sans-serif';
    g.fillText('CEDAR', x + 64, 122, 111);
    g.fillText('LOOP', x + 64, 150, 111);
    g.font = 'bold 14px sans-serif';
    g.fillText(way ? 'ANTICLOCKWISE' : 'CLOCKWISE', x + 64, 174, 108);
  }
  const transfers = [
    ['Cedar Pier', 'Ferry  /  Floatplane'],
    ['Public Market', 'Market Hall'],
    ['Rivet Yard', 'Harbour Hop'],
  ];
  for (let j = 0; j < transfers.length; j++) for (const side of [0, 1]) {
    g.save();
    g.translate(256 + 256 * side, 64 * j);
    g.fillStyle = INK;
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = GOLD;
    g.fillRect(0, 0, 256, 4);
    g.font = 'bold 26px sans-serif';
    g.fillText(transfers[j]![0]!.toUpperCase(), 147, 32, 205);
    g.fillStyle = WHITE;
    g.font = 'bold 17px sans-serif';
    g.fillText(transfers[j]![1]!, 147, 53, 205);
    g.translate(24, 34);
    g.scale(side ? 1 : -1, 1);
    g.fill(new Path2D('M-16 -3H3L-4 -10 1 -15 16 0 1 15 -4 10 3 3H-16Z'));
    g.restore();
  }
  const names = [...new Set(stops.map(s => s.name))];
  const plates = stops.map(s => {
    const i = names.indexOf(s.name);
    const x = 128 * i;
    const y = 192 + s.way * 192;
    g.fillStyle = WHITE;
    g.fillRect(x, y, 128, 192);
    g.fillStyle = SEA;
    g.fillRect(x + 3, y + 3, 122, 28);
    g.fillRect(x + 13, y + 44, 3, 120);
    g.fillStyle = WHITE;
    g.font = 'bold 15px sans-serif';
    g.fillText('99  CEDAR', x + 64, y + 23);
    for (let j = 0; j < names.length; j++) {
      const name = names[(i + (s.way ? -j : j) + names.length) % names.length]!;
      g.fillStyle = j ? SEA : '#d66028';
      g.fillRect(x + 10, y + 40 + j * 24, 9, 9);
      g.font = 'bold 13px sans-serif';
      g.fillText(name, x + 73, y + 49 + j * 24, 93);
    }
    const t = transfers.findIndex(([name]) => name === s.name);
    const right = s.name === 'Public Market' || s.way === 1;
    const board = (col: number) => [col, t * 64, col + 256, t * 64 + 64] as const;
    return {
      flag: [s.way * 128, 0, (s.way + 1) * 128, 192] as const,
      map: [x, y, x + 128, y + 192] as const,
      transfer: t < 0 ? null : { front: board(right ? 512 : 256), back: board(right ? 256 : 512) },
    };
  });
  return { atlas: decal(c), plates };
}

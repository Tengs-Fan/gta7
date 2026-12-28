// The lights on both bridges and the signs round the public market share one
// small painted sheet and its quarter-size night mask.
import * as THREE from 'three';
import { KILN_STALLS } from '../../world/country/inlet';
import { GeoBuilder } from '../geo';
import { texel } from '../setPieceModels';
import type { CountryView } from './index';
import { Atlas } from './parts';
import { kilnMural } from './kilnMural';

export function creekSigns(view: CountryView) {
  const signs = new GeoBuilder();
  const atlas = new Atlas(896);
  const uv = ([a, b]: [number, number], x = 0, w = 1024) => {
    const l = (x + 3) / 1024, r = (x + w - 3) / 1024;
    return [l, a + 0.005, r, a + 0.005, r, b - 0.005, l, b - 0.005];
  };
  const lamp = atlas.band(64, c => {
    for (const [j, col] of ['#ffcd78', '#66ebe1', '#f93e26', '#3dcc94'].entries()) {
      c.fillStyle = col;
      c.fillRect(j * 256, 0, 256, 64);
    }
  }, true);
  const light = (n: number) => texel((n + 0.5) / 4, (lamp[0] + lamp[1]) / 2);

  // Spaced brass lettering over the stone arch, flanked by two stylised wings.
  const gull = uv(atlas.band(104, c => {
    c.fillStyle = c.canvas.width < 1024 ? '#000' : '#143937';
    c.fillRect(0, 0, 1024, 104);
    c.fillStyle = c.canvas.width < 1024 ? '#ad7336' : '#ecbf73';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 85px Rajdhani, sans-serif';
    c.fillText('G U L L    B R I D G E', 512, 58, 696);
    for (const s of [-1, 1]) for (let j = 0; j < 3; j++) {
      c.fillRect(512 + s * 375, 28 + j * 18, s * (111 - 24 * j), 11);
    }
  }, true));

  const orca = uv(atlas.band(104, c => {
    c.fillStyle = c.canvas.width < 1024 ? '#000' : '#122f44';
    c.fillRect(0, 0, 1024, 104);
    c.fillStyle = c.canvas.width < 1024 ? '#73bbcb' : '#f5f4ed';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 94px Rajdhani, sans-serif';
    c.fillText('ORCA BRIDGE', 555, 61);
    c.fillStyle = '#4ad3c3';
    c.beginPath();
    c.moveTo(168, 81);
    c.quadraticCurveTo(228, 47, 244, 10);
    c.quadraticCurveTo(236, 60, 266, 81);
    c.fill();
    c.fillRect(43, 77, 255, 7);
    for (let j = 0; j < 3; j++) c.fillRect(840, 29 + j * 22, 128, 6);
  }, true));

  const market = uv(atlas.band(152, c => {
    const glow = c.canvas.width < 1024;
    c.fillStyle = glow ? '#000' : '#212f34';
    c.fillRect(0, 0, 1024, 152);
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.font = '116px Anton, Impact, sans-serif';
    c.strokeStyle = glow ? '#c2220c' : '#a1220c';
    c.lineWidth = 7;
    c.strokeText('KILN POINT', 341, 84, 552);
    c.fillStyle = glow ? '#f77c30' : '#ffdf98';
    c.fillText('KILN POINT', 341, 84, 552);
    for (const row of [13, 134]) c.fillRect(16, row, 992, 5);
    c.fillRect(650, 29, 4, 97);
    c.font = '700 52px Rajdhani, sans-serif';
    c.fillText('P U B L I C', 831, 56, 295);
    c.fillText('M A R K E T', 831, 105, 295);
    for (let j = 0; j < 4; j++) c.fillRect(28, 32 + j * 25, 14, 14);
  }, true));

  const stalls = atlas.band(88, c => {
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.font = '45px Anton, Impact, sans-serif';
    for (const [j, { sign, colour }] of KILN_STALLS.entries()) {
      c.fillStyle = c.canvas.width < 1024 ? '#060402' : colour;
      c.fillRect(j * 204, 0, 204, 88);
      c.fillStyle = c.canvas.width < 1024 ? '#cb9552' : '#ffedca';
      c.fillText(sign, j * 204 + 102, 48, 174);
    }
  }, true);

  // Regional suppliers from the farms and fishing grounds. Each stall has
  // an enamel hanging sign and a little illustrated board against the back wall.
  const boards = atlas.band(160, c => {
    const glow = c.canvas.width < 1024;
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    for (const [j, { supplier, line }] of KILN_STALLS.entries()) {
      c.save();
      c.translate(j * 204 + 102, 0);
      c.fillStyle = glow ? '#000' : '#192c2c';
      c.fillRect(-102, 0, 204, 160);
      c.strokeStyle = glow ? '#30251c' : '#be9968';
      c.lineWidth = 3;
      c.strokeRect(-93, 10, 186, 140);
      c.fillStyle = glow ? '#834f25' : '#ffe5b6';
      c.font = '700 24px Rajdhani, sans-serif';
      c.fillText(supplier, 0, 32, 172);
      c.font = '700 18px Rajdhani, sans-serif';
      c.fillText(line, 0, 132, 172);
      const circle = (x: number, y: number, r: number, colour: string) => {
        c.fillStyle = glow ? '#77401b' : colour;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      };
      if (j === 0) {
        c.fillStyle = glow ? '#894525' : '#ff895c';
        c.beginPath();
        c.moveTo(-64, 83);
        c.quadraticCurveTo(-20, 40, 39, 79);
        c.lineTo(66, 60);
        c.lineTo(59, 84);
        c.lineTo(65, 105);
        c.lineTo(37, 89);
        c.quadraticCurveTo(-18, 120, -64, 83);
        c.fill();
        circle(-43, 80, 4, '#253235');
      } else if (j === 1) {
        for (const d of [-1, 1]) circle(12 * d, 88, 23, '#ef6441');
        circle(9, 57, 9, '#89b061');
      } else if (j === 2) {
        for (let n = -2; n <= 2; n++) circle(n * 22, 79 + n * n * 4, 22 - n * n * 2, n % 2 ? '#c78036' : '#efb461');
      } else if (j === 3) {
        for (let a = 0; a < 6; a++) circle(Math.sin(a * Math.PI / 3) * 20, 84 + Math.cos(a * Math.PI / 3) * 20, 12, '#ef6c55');
        circle(0, 84, 11, '#ffcd7f');
      } else {
        for (const sign of [-1, 1]) circle(sign * 17, 75, 18, '#a192c5');
        circle(0, 96, 18, '#8276b2');
      }
      c.restore();
    }
  }, true);

  const mural = uv(atlas.band(224, c => {
    kilnMural(c);
    if (c.canvas.width < 1024) {
      c.fillStyle = '#000c';
      c.fillRect(0, 0, 1024, 224);
    }
  }, true));

  function finish(): void {
    const light = new THREE.MeshStandardMaterial({ map: atlas.texture(), emissiveMap: atlas.texture(true), emissive: 0xffffff });
    view.city.materials.signs.push(light);
    view.city.kitTextures.push(light.map!, light.emissiveMap!);
    view.add(signs.build(), light, { name: 'creek-light', split: false, receive: false });
  }
  return {
    signs, gull, orca, market, mural, stall: (j: number) => uv(stalls, j * 204, 204), board: (j: number) => uv(boards, j * 204, 204),
    amber: light(0), turquoise: light(1), red: light(2), green: light(3), finish,
  };
}

export type CreekSigns = ReturnType<typeof creekSigns>;

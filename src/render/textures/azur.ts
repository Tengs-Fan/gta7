// The back patch of the denim jacket. Drawn once in thread colours, then shaded with the folds of the cloth.
import * as THREE from 'three';
import { canvas } from './misc';

export function azurPatch(): THREE.CanvasTexture {
  const [image, m] = canvas(512, 512);
  drawBadge(m);
  const map = new THREE.CanvasTexture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.name = 'azur-customs';
  return map;
}

function drawBadge(m: CanvasRenderingContext2D): void {
  const navy = '#111b29', cream = '#f8e7b9', flame = '#e74527', gold = '#ffb43f';
  m.lineJoin = 'round';
  m.lineCap = 'round';
  m.translate(256, 246);

  function panel(fill: string, border: number): void {
    m.closePath();
    m.strokeStyle = navy;
    m.lineWidth = border;
    m.stroke();
    m.fillStyle = fill;
    m.fill();
  }

  // The two wings, in three overlapping bands of satin stitch.
  for (const dir of [-1, 1]) {
    m.save();
    m.scale(dir, 1);
    for (let i = 2; i >= 0; i--) {
      m.save();
      m.translate(-25 * i, 45 * i);
      m.beginPath();
      m.moveTo(75, -44);
      m.quadraticCurveTo(161, -53, 242, -103);
      m.quadraticCurveTo(224, -39, 179, -28);
      m.lineTo(76, 7);
      panel([cream, gold, flame][i]!, 14);
      m.restore();
    }
    m.restore();
  }

  for (const [r, fill] of [[126, navy], [116, cream], [107, navy], [97, flame]] as const) {
    m.fillStyle = fill;
    m.beginPath();
    m.arc(0, 0, r, 0, Math.PI * 2);
    m.fill();
  }
  m.strokeStyle = cream;
  m.lineWidth = 2.8;
  m.setLineDash([5, 6]);
  m.beginPath();
  m.arc(0, 0, 103, 0, Math.PI * 2);
  m.stroke();
  m.setLineDash([]);
  m.beginPath();
  m.moveTo(-50, -64);
  m.lineTo(73, -64);
  m.lineTo(66, -30);
  m.quadraticCurveTo(20, 16, 7, 77);
  m.lineTo(-46, 77);
  m.quadraticCurveTo(-30, 16, 16, -23);
  m.lineTo(-62, -23);
  panel(cream, 13);
  // Curved name tape and a small, swallow-tailed club banner.
  m.beginPath();
  m.moveTo(-188, -133);
  m.quadraticCurveTo(0, -284, 188, -133);
  m.lineTo(151, -84);
  m.quadraticCurveTo(0, -201, -151, -84);
  panel(navy, 14);
  m.textAlign = 'center';
  m.textBaseline = 'middle';
  m.fillStyle = cream;
  m.font = '900 66px Arial, sans-serif';
  for (const [i, letter] of [...'AZUR'].entries()) {
    m.save();
    m.translate(0, 96);
    m.rotate((i - 1.5) * 0.252);
    m.fillText(letter, 0, -267);
    m.restore();
  }
  m.beginPath();
  m.moveTo(-149, 110);
  m.quadraticCurveTo(0, 177, 149, 110);
  m.lineTo(136, 155);
  m.lineTo(144, 182);
  m.quadraticCurveTo(0, 239, -144, 182);
  m.lineTo(-136, 155);
  panel(cream, 13);
  m.fillStyle = navy;
  m.font = '900 italic 41px Arial, sans-serif';
  for (const [i, letter] of [...'CUSTOMS'].entries()) {
    m.save();
    m.translate(0, -179);
    m.rotate((3 - i) * 0.096);
    m.fillText(letter, 0, 356);
    m.restore();
  }
  // A ridged thread catches alternating lines of light and dark only at close range.
  m.globalCompositeOperation = 'source-atop';
  m.rotate(-0.54);
  for (let i = -320; i < 320; i += 4) {
    m.fillStyle = '#30112050';
    m.fillRect(i, -320, 1, 640);
    m.fillStyle = '#fffbd52e';
    m.fillRect(i + 1, -320, 1, 640);
  }
}

// The backlit panel above the drive-in. Match the jacket even when the sign is only a few pixels high.
export function workshopSign(): THREE.CanvasTexture {
  const [c, m] = canvas(1536, 256);
  m.fillStyle = '#101621';
  m.fillRect(0, 0, 1536, 256);
  for (const [y, colour] of [[12, '#f1c99a'], [232, '#fb512d']] as const) {
    m.fillStyle = colour;
    m.fillRect(12, y, 1512, 10);
  }
  m.save();
  m.translate(22, 6);
  m.scale(0.5, 0.5);
  drawBadge(m);
  m.restore();
  m.save();
  m.translate(328, 123);
  m.transform(1, 0, -0.19, 1, 0, 0);
  m.font = '154px Anton, Impact, sans-serif';
  m.textBaseline = 'middle';
  m.fillStyle = '#fff0c7';
  m.fillText('AZUR', 0, 0, 347);
  m.fillStyle = '#ff5e32';
  m.fillText('CUSTOMS', 377, 0, 654);
  m.restore();
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      m.fillStyle = (i + j) % 2 ? '#1d2636' : '#f4e8c9';
      m.fillRect(1356 + 38 * i, 52 + 38 * j, 38, 38);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

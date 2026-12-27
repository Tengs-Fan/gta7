import type { Marker, MarkerKind } from '../../sim/interactions';
import { CONTACTS, contactColorNumber } from '../../sim/missions/contacts';
import { BLIP_ICONS } from '../../ui/blipIcons';
import { canvas, toTexture } from './misc';

const symbols: Record<MarkerKind, string> = {
  save: 'house', garage: 'garage', business: '$', customs: 'wrench', gunshop: 'G',
  courier: 'truck', exportBoard: '≡', hillClimb: 'peak', regatta: 'sail', streetRun: 'race',
  epitaph: '†', monorail: 'M', westwind: 'plane', coastalFerry: 'ferry', harbourHop: 'ferry', skyTram: 'cable', lodge: 'cup', lookout: 'peak', payphone: 'phone', mission: '!', placeJob: 'job',
  kitchen: 'cup', books: '?', home: 'house', bank: '$', goods: 'cup', cow: '!', meridian: 'lookoutTower', mariner: '▶',
};

/** A coloured rim, dark enamel face and a separate pointer over the exact spot. */
export function interactionSign(m: Marker) {
  const [c, ctx] = canvas(128, 128);
  const rim = '#' + m.color.toString(16).padStart(6, '0');
  const navy = '#0c1926';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.roundRect(14, 7, 100, 87, 23);
  ctx.fillStyle = navy;
  ctx.fill();
  ctx.moveTo(44, 107);
  ctx.lineTo(64, 120);
  ctx.lineTo(84, 107);
  ctx.lineWidth = 14;
  ctx.strokeStyle = navy;
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.strokeStyle = rim;
  ctx.stroke();
  ctx.translate(64, 50);
  const label = m.kind === 'mission' ? CONTACTS.find((c) => contactColorNumber(c) === m.color)?.mapLabel ?? '!' : symbols[m.kind];
  const draw = BLIP_ICONS[label];
  ctx.fillStyle = '#ffffff';
  if (draw) {
    draw(ctx, 65, navy);
  } else if (label === 'race') {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      if ((i + j) % 2 === 0) ctx.fillRect(-23 + 13 * i, -24 + 13 * j, 13, 13);
    }
    ctx.fillRect(-31, -26, 6, 53);
  } else if (label === 'phone') {
    ctx.beginPath();
    ctx.arc(25, -25, 46, Math.PI / 2, Math.PI);
    ctx.lineWidth = 13;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillRect(-26, -28, 20, 15);
    ctx.fillRect(13, 6, 15, 20);
  } else if (label === 'job') {
    ctx.fillRect(-30, -15, 60, 39);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 6;
    ctx.strokeRect(-12, -25, 24, 10);
    ctx.fillStyle = navy;
    ctx.fillRect(-30, 0, 60, 5);
    ctx.fillRect(-5, 0, 10, 10);
  } else {
    ctx.font = '900 72px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 4);
  }
  const t = toTexture(c, true, false);
  t.name = 'location-' + label;
  return t;
}

/** Keep the centre clear at eye level. The two bars and the ticks wrap once round the foot. */
export function interactionBeam() {
  const [c, ctx] = canvas(512, 128);
  const fade = ctx.createLinearGradient(0, 128, 0, 0);
  fade.addColorStop(0, 'rgba(255,255,255,0.68)');
  fade.addColorStop(0.18, 'rgba(255,255,255,0.26)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 123, 512, 5);
  for (let x = 0; x < 512; x += 64) {
    ctx.fillRect(x + 5, 114, 54, 3);
    ctx.fillRect(x + 30, 104, 4, 7);
  }
  return toTexture(c, true, false);
}

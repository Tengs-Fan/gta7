// Southbank's shop fascias, hanging signs and awnings. The small subhead
// on each fascia also helps distinguish two shops with the same window kit.
import * as THREE from 'three';
import type { V2 } from '../../core/math';
import { Rng } from '../../core/rng';
import { WEST_BUILDINGS } from '../../world/country/westBlocks';
import { BLUE_HOUR, HARBOUR_POLICE, SOUTH_CLINIC } from '../../world/country/westServices';
import type { RGB } from '../geo';
import { lin } from './burrardTowers';
import { SHOPS, type Region, type ShopId } from './harbourWindows';
import { Atlas } from './parts';
import { homeBand } from './westHomes';
import type { CountryView } from './index';

interface Trade {
  id: ShopId;
  name: string;
  line: string;
  board: string;
  ink: string;
  mark: string;
}

function shop(id: ShopId, name: string, line: string, board: string, ink: string, mark: string): Trade {
  return { id, name, line, board, ink, mark };
}

const cream = '#fff0ca';
const services = [
  shop('vintage', 'BLUE HOUR', 'VINTAGE   •   DENIM', '#314067', '#f6e8bb', 'B'),
  shop('optical', SOUTH_CLINIC.name, 'WALK IN   •   URGENT CARE', '#19675d', '#f6f7ee', '+'),
  shop('bank', HARBOUR_POLICE.name, 'SOUTHBANK   •   PUBLIC DESK', '#202f5c', '#f5e1b2', 'P'),
];
const merchants = [
  shop('salt', 'Troller’s', 'OYSTER BAR   •   EST. 1968', '#194957', cream, 'T'),
  shop('books', 'On the Rocks', 'BOOKSELLERS   &   RARE MAPS', '#672e29', '#eed189', 'R'),
  shop('bakery', 'Poppyseed', 'MORNING BUNS   •   HOT LOAVES', '#f5cf8b', '#593628', 'P'),
  shop('nori', 'SUSHI NAMI', 'NIGIRI   •   LATE NIGHT', '#302c38', '#ff8062', 'N'),
  shop('coffee', 'First Light', 'ROASTED ON THE SOUTH BANK', '#385143', cream, 'F'),
  shop('plants', 'FERN & CO.', 'GARDEN   •   GREENHOUSE', '#cbdbb3', '#0d3f34', 'F'),
  shop('noodles', 'GOLDEN PIER', 'DIM SUM   •   ALL DAY CONGEE', '#a92a1c', '#ffde6f', 'G'),
  shop('records', 'HI·TIDE', 'VINYL   •   TAPE   •   TRADE', '#f9b034', '#482340', 'H'),
  shop('bikes', 'FIXED', 'CYCLE WORKS   •   SINCE 1986', '#242d35', '#f5bf36', 'F'),
  shop('barber', 'Bosun', 'CUTS   •   HOT SHAVES', '#222627', '#eeeece', 'B'),
  shop('gelato', 'SORBETTO', 'SAISON   •   SMALL BATCH', '#fdc6b6', '#692535', 'S'),
  shop('paper', 'FOLIO', 'PAPER GOODS   •   CARDS', '#493456', '#d5ede4', 'F'),
  shop('optical', 'CLEARWATER', 'OPTICIANS', '#216783', '#e1f4ec', 'C'),
  shop('outfitter', 'BACKBONE', 'TRAIL   •   PADDLE   •   SNOW', '#334c37', '#ffc354', 'B'),
  shop('print', 'THE PROOF', 'LETTERPRESS   •   STUDIO', '#f0dfc6', '#b33626', 'P'),
  shop('market', 'FAIR WINDS', 'GREEN GROCER   •   OPEN LATE', '#305646', '#fff496', 'W'),
  shop('coffee', 'MATCHSTICK', 'ESPRESSO   •   COLD BREW', '#7d3020', '#fac67a', 'M'),
  shop('bakery', 'Tournesol', 'PÂTISSERIE   •   CAFÉ', '#edcc6a', '#35382f', 'T'),
  shop('noodles', 'NIGHT OWL', 'WONTON   •   NOODLE HOUSE', '#1d353b', '#faae47', 'O'),
  shop('paper', 'Chapter Two', 'FINE WRITING   •   REPAIRS', '#3e5351', '#f1d7b8', 'C'),
  shop('plants', 'Wild Rose', 'FLOWERS   •   DELIVERY', '#7d324c', '#f6daab', 'W'),
  shop('books', 'LOST & FOUND', 'BOOKS   •   FILM', '#e0d2aa', '#523b20', 'L'),
  shop('bikes', 'NORTH SPOKE', 'BIKE SERVICE   •   RENTALS', '#3a3935', '#93d5bf', 'N'),
  shop('records', 'DIALTONE', 'RECORD SHOP   •   DJ SUPPLY', '#433745', '#e6b6ce', 'D'),
  shop('optical', 'GLINT', 'OPTICAL   •   EYE EXAMS', '#183b57', '#ecf3ee', 'G'),
  shop('outfitter', 'KAYAK CLUB', 'SALES   •   STORAGE', '#cb5735', '#fff5d6', 'K'),
  shop('gelato', 'Peaches', 'SHERBET   •   SOFT SERVE', '#70c5bb', '#472131', 'P'),
  shop('nori', 'KINOKO', 'GRILL   •   IZAKAYA', '#a22a23', cream, 'K'),
  shop('salt', 'Net Shed', 'FISH   •   CHIPS   •   ALE', '#174772', '#faeace', 'N'),
  shop('barber', 'REGATTA', 'BARBER   •   EST. 1955', '#cdd4d4', '#152944', 'R'),
  shop('print', 'DARKROOM', 'CAMERAS   •   FILM LAB', '#26272b', '#ffa75b', 'D'),
];
const lobbies = WEST_BUILDINGS.filter(b => b.name).map(b =>
  shop(b.style === 'office' ? 'bank' : 'lobby', b.name!, b.style === 'office' ? 'SOUTHBANK  •  OFFICES' : 'PRIVATE RESIDENCES',
    b.style === 'office' ? '#202c31' : '#44332d', b.id % 2 ? '#f1c784' : '#ece3d0', b.name![0]!));

// The atlas has two signs per row. Keep lettering inside the central
// eighty percent to leave space for the bolts and the illuminated blade.
export type ShopFront = Trade & { boardUV: Region; flagUV: Region; clothUV: Region; frame: RGB };

// Two continuous walls, three panes each. The staff counter is separate
// geometry between here and the glass, so it moves as the player walks past.
function publicDesk(c: CanvasRenderingContext2D, glow: boolean, health: boolean) {
  const dark = health ? '#12443e' : '#122440';
  const bright = health ? '#328e87' : '#36567d';
  const warm = health ? '#d3e3df' : '#dbcbb8';
  if (glow) c.globalAlpha = 0.58;
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const text = (name: string, x: number, y: number, size: number, w: number, color: string) => {
    c.font = 'bold ' + size + 'px Arial, sans-serif';
    c.fillStyle = color;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(name, x, y, w);
  };
  const disc = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  };
  box(0, 0, 1024, 256, warm);
  box(0, 0, 1024, 22, '#707577');
  box(0, 195, 1024, 61, bright);
  box(0, 240, 1024, 16, dark);
  for (const x of [4, 315, 690, 1000]) {
    box(x, 21, 22, 221, 'rgba(25,28,33,0.29)');
    box(x, 21, 16, 221, '#ebebdf');
  }
  // Four ceiling lights, milled wall strips, two frosted doors.
  for (let i = 0; i < 4; i++) {
    const x = i * 247 + 90;
    box(x, 6, 107, 12, '#fffceb');
    const pool = c.createLinearGradient(0, 20, 0, 173);
    pool.addColorStop(0, '#fffbeaa1'); pool.addColorStop(1, '#fff3cd00');
    c.fillStyle = pool; c.fillRect(x - 61, 22, 220, 151);
  }
  for (const x of [48, 838]) {
    box(x, 51, 128, 203, dark);
    box(x + 6, 57, 116, 196, '#899795');
    box(x + 15, 76, 98, 95, '#bbc9c7');
    box(x + 23, 108, 82, 20, bright);
    text(x < 400 ? (health ? 'EXAMS' : 'RECORDS') : 'STAFF', x + 64, 118, 11.5, 75, '#ffffff');
    box(x + 97, 180, 20, 6, dark);
  }
  for (const x of [194, 725]) {
    box(x, 64, 90, 94, '#765039');
    box(x + 5, 69, 80, 84, '#ae8b66');
    for (let j = 0; j < 6; j++) {
      const a = x + 9 + (j % 3) * 25, y = 75 + Math.floor(j / 3) * 36 + (j % 2) * 4;
      box(a, y, 20, 30, j === 3 ? '#ebb86e' : '#ece6d9');
      for (let k = 0; k < 4; k++) box(a + 3, y + 4 + k * 5, 12, k === 0 ? 3 : 1, bright);
    }
  }
  box(337, 23, 353, 214, health ? '#29625d' : '#213751');
  for (let i = 0; i < 35; i++) box(340 + i * 10, 24, 2, 211, '#14171b21');
  disc(512, 74, 38, dark);
  disc(512, 74, 33, health ? '#d6e9dd' : '#dcb769');
  if (health) {
    box(490, 67, 44, 14, bright);
    box(505, 52, 14, 44, bright);
  } else {
    disc(512, 74, 29, dark);
    c.fillStyle = '#e6c16e';
    c.beginPath();
    for (let j = 0; j < 14; j++) {
      const a = j * Math.PI / 7, d = j % 2 ? 11 : 24;
      c.lineTo(512 + d * Math.sin(a), 74 - d * Math.cos(a));
    }
    c.closePath(); c.fill();
  }
  text(health ? 'RECEPTION' : 'HARBOUR POLICE', 512, 137, 28, 293, '#ffeece');
  text(health ? 'S O U T H B A N K    C L I N I C' : 'P U B L I C   E N Q U I R I E S', 512, 166, 12, 278, '#e3d4b6');
  box(398, 183, 228, 2, '#d0b37d');
}

export const tubeColor = (index: number) => ['#fc6843', '#8cfaea', '#fff5ae'][index % 3]!;

function signTubes(c: CanvasRenderingContext2D, glow: boolean) {
  const letters = ['CAFE', 'ROOMS', 'VINTAGE', 'BIKES', 'GRILL', 'VINYL', 'BOOKS', 'NOODLE'];
  c.fillStyle = glow ? '#000000' : '#24313a';
  c.fillRect(0, 0, 1024, 448);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const [i, label] of letters.entries()) {
    const x = i * 128 + 64;
    c.strokeStyle = ['#fff6cb', '#fd9f48', '#93ece2', '#ff6252'][i % 4]!;
    c.lineWidth = 3.5;
    c.strokeRect(x - 47, 12, 94, 424);
    c.font = 'bold ' + (label.length > 5 ? 48 : 62) + 'px Arial, sans-serif';
    c.lineWidth = 1.9;
    c.strokeStyle = tubeColor(i);
    for (let j = 0; j < label.length; j++) {
      const y = 28 + (392 / label.length) * (j + 0.55);
      c.strokeText(label[j]!, x, y, 72);
    }
    for (const dx of [-36, 36]) {
      c.fillStyle = '#ffe99f';
      for (const y of [23, 424]) { c.beginPath(); c.arc(x + dx, y, 3.2, 0, 2 * Math.PI); c.fill(); }
    }
  }
}


// Signs use up to 29 paired strips. Leave 144 px below for HarbourTerraces.
const HEIGHT = 4096;
export class WestTrades {
  readonly paint = new Atlas(HEIGHT);
  readonly names: ShopFront[] = [];
  readonly neon: Region;
  readonly shutter: Region;
  readonly homes: readonly Region[];
  readonly siding: Region;
  readonly reception: Region;
  readonly precinct: Region;
  readonly blades: Region;

  constructor() {
    const strip = (n: number, draw: (ctx: CanvasRenderingContext2D, glow: boolean) => void, lit = false): Region => {
      const [a, b] = this.paint.band(n, ctx => draw(ctx, ctx.canvas.width < 1024), lit);
      return [0.002, a + 1 / HEIGHT, 0.998, b - 1 / HEIGHT];
    };
    this.neon = strip(16, (c) => {
      c.fillStyle = '#fff6db';
      c.fillRect(0, 0, 1024, 16);
    }, true);
    this.homes = homeBand(this.paint, c => {
      const r = new Rng(728);
      for (let i = 0; i < 224; i += 8) {
        const y = Math.round(144 + r.range(-7, 7));
        c.fillStyle = 'rgb(' + y + ',' + (y + 4) + ',' + (y + 6) + ')';
        c.fillRect(0, i, 1024, 8);
        c.fillStyle = '#3e4043'; c.fillRect(0, i, 1024, 1.5);
        c.fillStyle = '#b6b4b2'; c.fillRect(0, i + 2, 1024, 1);
      }
      for (let j = 0; j < 500; j++) {
        c.fillStyle = 'rgba(49,34,16,0.17)';
        c.fillRect(r.next() * 1024, r.next() * 220, r.range(0.7, 6), r.range(0.9, 4));
      }
      for (let i = 0; i < 4; i++) {
        c.fillStyle = '#293641'; c.fillRect(83 + i * 234, 68, 150, 31);
        c.fillStyle = '#50636a'; c.fillRect(85 + i * 234, 73, 146, 16);
      }
    });
    const [, v, , v1] = this.homes[0]!;
    this.shutter = [2 / 1024, v, 254 / 1024, v1];
    this.siding = strip(176, c => {
      const r = new Rng(1592);
      c.fillStyle = '#613d2b'; c.fillRect(0, 0, 1024, 176);
      for (let x = 0; x < 1024; x += 16) {
        const m = r.int(131, 202);
        c.fillStyle = 'rgb(' + m + ',' + Math.round(m * 0.64) + ',' + Math.round(m * 0.4) + ')';
        c.fillRect(x, 0, 14.5, 176);
        for (let j = 0; j < 7; j++) {
          c.fillStyle = 'rgba(69,33,11,0.13)';
          c.fillRect(x + r.next() * 14, r.next() * 176, r.range(0.4, 1.7), r.range(12, 144));
        }
      }
    });
    this.reception = strip(256, (c, glow) => publicDesk(c, glow, true), true);
    this.precinct = strip(256, (c, glow) => publicDesk(c, glow, false), true);
    this.blades = strip(448, signTubes, true);
    const trades = [...merchants, ...lobbies, ...services];
    for (let i = 0; i < trades.length; i += 2) {
      const row = trades.slice(i, i + 2);
      const [, a, , b] = strip(88, (c, glow) => {
        for (const [k, trade] of row.entries()) {
          const x = k * 512;
          const pale = new THREE.Color(trade.board).getHSL({ h: 0, s: 0, l: 0 }).l > 0.49;
          c.fillStyle = glow && !pale ? '#000' : trade.board;
          c.fillRect(x, 0, 512, 88);
          c.fillStyle = glow && pale ? '#000' : trade.ink;
          c.fillRect(x + 6, 4, 404, 1.5);
          c.fillRect(x + 6, 82, 404, 1.5);
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.font = 'bold 39px ' + SHOPS[trade.id].font.replace('italic ', '');
          c.fillText(trade.name, x + 208, 34, 378);
          c.font = 'bold 13px sans-serif';
          c.fillText(trade.line, x + 208, 65, 386);
          c.beginPath(); c.arc(x + 459, 44, 33, 0, Math.PI * 2);
          c.lineWidth = 2.7;
          c.strokeStyle = c.fillStyle;
          c.stroke();
          c.font = 'bold 40px Georgia, serif';
          c.fillText(trade.mark, x + 459, 46);
          for (let j = 0; j < 12; j++) {
            c.fillStyle = glow ? '#000' : j % 2 ? trade.board : cream;
            c.fillRect(x + 498, 8 + j * 6, 14, 6);
          }
        }
      }, true);
      for (const [k, t] of row.entries()) {
        const x = k / 2;
        const uv = (l: number, r: number): Region => [x + l / 1024, a, x + r / 1024, b];
        this.names.push({ ...t, boardUV: uv(2, 414), flagUV: uv(418, 496),
          clothUV: [x + 502 / 1024, a + 8 / HEIGHT, x + 508 / 1024, b - 8 / HEIGHT],
          frame: lin(t.board) });
      }
    }
  }

  service(id: number) {
    const i = [BLUE_HOUR, SOUTH_CLINIC, HARBOUR_POLICE].findIndex(s => s.building === id);
    return i < 0 ? undefined : this.names[merchants.length + lobbies.length + i];
  }

  // Choose the fascia once when the street is built. Corner shops and their
  // neighbours across a tilted junction can otherwise show the same name.
  private readonly branches = merchants.map((): V2[] => []);

  trade(id: number, door: V2, name?: string): ShopFront {
    if (name) return this.names.find(t => t.name === name)!;
    const first = (id * 21 + 15) % merchants.length;
    let chosen = first, best = -1;
    for (let i = 0; i < merchants.length; i++) {
      const index = (first + i) % merchants.length;
      let d = 110 * 110;
      for (const p of this.branches[index]!) d = Math.min(d, (p.x - door.x) ** 2 + (p.z - door.z) ** 2);
      if (d > best) { best = d; chosen = index; }
      if (d === 110 * 110) break;
    }
    this.branches[chosen]!.push(door);
    return this.names[chosen]!;
  }

  finish(view: CountryView): THREE.MeshStandardMaterial {
    const map = this.paint.texture(), emissiveMap = this.paint.texture(true);
    const mat = new THREE.MeshStandardMaterial({ name: 'southbank-lettering', map, emissiveMap, vertexColors: true,
      emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.68 });
    view.city.kitTextures.push(map, emissiveMap);
    view.city.materials.signs.push(mat);
    return mat;
  }
}

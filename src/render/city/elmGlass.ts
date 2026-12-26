// East Elm's four hanging signs: glass tube bent by hand over dark enamel, each from its own decade.
// One face is 128 x 448 px. The street squeezes it about a seventh in height, so stacked strokes keep wide gaps.
type Ink = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
/** A tube's halo as "r,g,b", its coloured glass, and the hot line along its middle. */
type Gas = readonly [halo: string, glass: string, core: string];

const W = 128, H = 448;
/** Every letter is bent to this width, measured along the middle of the tube. */
const LETTER = 78;

const CORAL: Gas = ['255,64,70', '#ff5f61', '#ffeeda'];
const CREAM: Gas = ['255,184,92', '#f0c27c', '#fff3d0'];
const AQUA: Gas = ['0,196,232', '#12cfe8', '#eafff2'];
const PINK: Gas = ['255,28,136', '#ff3a9b', '#ffe8e2'];
const AMBER: Gas = ['255,132,20', '#ff972a', '#fff0c8'];
const LEMON: Gas = ['255,178,44', '#ffca3e', '#fffade'];
const ICE: Gas = ['84,172,255', '#8ad3ff', '#f8fdf0'];

// Streamline: soft corners and long level arms.
const HOTEL = [
  'M1 0Q-0.5 28 1 57M77 0Q78.5 28 77 57M3 30Q39 28.5 75 30',
  'M39 0C64 0 78 12 78 28.5S64 57 39 57S0 45 0 28.5S14 0 39 0Z',
  'M0 1Q39 -1 78 1M39 3Q38 30 39 57',
  'M77 0H14Q0 0 0 13V44Q0 57 14 57H78M3 28.5H63',
  'M1 0Q-0.5 22 0 44Q0 57 14 57H78',
];
// Space Age: wide sweeping bowls. The B is one unbroken bend.
const CLUB = [
  'M76 11C62 -4 1 -8 1 26S62 56 76 41',
  'M2 0Q1 20 2 39Q2 52 15 52H77',
  'M1 0V22C1 62 77 62 77 22V0',
  'M50 25C83 25 85 52 48 52H2V0H46C77 0 77 25 46 25H5',
];
// Art Nouveau: whiplash strokes, with the weight carried low.
const LOANS = [
  'M5 0C2 18 5 34 2 51C24 45 50 56 77 46',
  'M39 0C64 0 78 15 78 29S62 52 39 52S0 43 0 29S14 0 39 0Z',
  'M1 52C12 36 24 0 39 0S66 36 77 52M11 36Q39 28 67 36',
  'M1 52C5 34 1 16 4 1C28 4 50 50 74 51C77 34 73 16 77 0',
  'M73 8C58 -4 6 -5 6 13C6 30 74 20 74 39C74 57 18 56 3 43',
];
// Motor hotel: square blocks with clipped corners.
const BLOCK_O = 'M13 0H65L78 12V40L65 52H13L0 40V12Z';
const ROOMS = [
  'M0 52V0H65L77 9V19L65 28H3M41 29L77 52',
  BLOCK_O,
  BLOCK_O,
  'M0 52L1 0L39 31L77 0L78 52',
  'M77 9L67 0H11L0 8V18L11 26H67L78 34V44L67 52H11L0 43',
];

function rect(c: Ink, paint: Paint, x: number, y: number, w: number, h: number): void {
  c.fillStyle = paint;
  c.fillRect(x, y, w, h);
}

function shape(c: Ink, paint: Paint, d: string): void {
  c.fillStyle = paint;
  c.fill(new Path2D(d));
}

function trace(c: Ink, paint: Paint, width: number, d: string): void {
  c.strokeStyle = paint;
  c.lineWidth = width;
  c.stroke(new Path2D(d));
}

/** Vitreous enamel, full to the edges: brightest left of centre, and darker towards the foot. */
function enamel(c: Ink, dark: string, body: string, light: string): void {
  const across = c.createLinearGradient(0, 0, W, 0);
  [dark, body, light, body, dark].forEach((tone, i) => across.addColorStop([0, 0.14, 0.38, 0.72, 1][i]!, tone));
  rect(c, across, 0, 0, W, H);
  const down = c.createLinearGradient(0, 0, 0, H);
  down.addColorStop(0, 'rgba(255,255,255,0.09)');
  down.addColorStop(0.3, 'rgba(255,255,255,0)');
  down.addColorStop(1, 'rgba(0,0,8,0.32)');
  rect(c, down, 0, 0, W, H);
}

/** Lit glass: light spilt on the enamel, the tube's shadow, then the tube standing clear, with dark clips along it. */
function tube(c: Ink, gas: Gas, width: number, d: string): void {
  const [halo, glass, core] = gas;
  c.save();
  c.globalCompositeOperation = 'screen';
  for (const [k, a] of [[4.8, 0.06], [4, 0.07], [3.2, 0.09], [2.4, 0.13], [1.7, 0.2]] as const) trace(c, `rgba(${halo},${a})`, width * k, d);
  c.globalCompositeOperation = 'source-over';
  c.translate(width * 0.26, width * 0.38);
  trace(c, 'rgba(4,2,12,0.5)', width, d);
  c.translate(width * -0.26, width * -0.38);
  trace(c, glass, width, d);
  trace(c, 'rgba(255,244,226,0.26)', width * 0.62, d);
  c.translate(width * -0.05, width * -0.07);
  trace(c, core, width * 0.27, d);
  c.lineCap = 'butt';
  c.setLineDash([2.2, 66]);
  c.lineDashOffset = -12;
  trace(c, 'rgba(22,12,20,0.78)', width + 1, d);
  c.restore();
}

/** One letter to a line, top to bottom. A tilt rocks them alternately. */
function word(c: Ink, letters: readonly string[], gas: Gas, width: number, x: number, top: number, pitch: number, tilt = 0): void {
  letters.forEach((d, i) => {
    c.save();
    c.translate(x, top + i * pitch);
    c.rotate(i % 2 ? tilt : -tilt);
    c.translate(-LETTER / 2, 0);
    tube(c, gas, width, d);
    c.restore();
  });
}

/** 1940s: rays fall from the crown behind a stepped cream border. */
function hotel(c: Ink): void {
  enamel(c, '#360914', '#571323', '#701b30');
  const frame = 'M28 10H100V19H109V28H118V420H109V429H100V438H28V429H19V420H10V28H19V19H28Z';
  shape(c, 'rgba(150,34,54,0.22)', frame);
  for (let i = 0; i < 13; i++) {
    const [a, b] = [i * 2, i * 2 + 1].map((k) => (Math.PI * k) / 25) as [number, number];
    shape(c, 'rgba(196,62,72,0.2)', `M64 0L${64 + 470 * Math.cos(a)} ${470 * Math.sin(a)}L${64 + 470 * Math.cos(b)} ${470 * Math.sin(b)}Z`);
  }
  tube(c, CREAM, 3, frame);
  tube(c, CREAM, 3.4, 'M42 23H86M42 425H86');
  word(c, HOTEL, CORAL, 9, 64, 40, 78);
}

/** Midcentury: a ringed planet over rocking aqua letters, and an arrow swinging down to the door. */
function club(c: Ink): void {
  enamel(c, '#0b0c26', '#151638', '#25265c');
  trace(c, 'rgba(116,112,214,0.3)', 2.5, 'M-20 190C40 60 150 90 150 230S50 420 -20 330M150 20C70 130 60 330 150 440');
  for (const [x, y, r] of [[17, 22, 9], [113, 86, 8], [15, 93, 6], [112, 398, 8], [17, 424, 7]] as const) {
    shape(c, '#fff0c4', `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`);
  }
  c.save();
  c.translate(64, 48);
  c.rotate(-0.38);
  shape(c, '#5a2a72', 'M-27 0A27 27 0 0 1 27 0A27 27 0 0 1 -27 0Z');
  shape(c, '#8d3f7e', 'M-25 -9Q0 1 25 -9Q18 -26 0 -26Q-18 -26 -25 -9Z');
  tube(c, AMBER, 6, 'M-27 0A27 27 0 0 1 27 0A27 27 0 0 1 -27 0Z');
  // The far side of the ring stops short of the planet that hides it.
  tube(c, PINK, 6.5, 'M31 -11A50 14 0 1 1 -31 -11');
  c.restore();
  word(c, CLUB, AQUA, 10, 64, 101, 73, 0.035);
  tube(c, PINK, 7, 'M20 402C58 391 88 396 88 428M73 414L88 431L103 414');
}

/** Turn of the century: brass whiplash trim, lemon-gold letters and the pawnbroker's three balls. */
function loans(c: Ink): void {
  enamel(c, '#07201c', '#10382f', '#1a5145');
  for (const side of [1, -1]) {
    c.save();
    c.translate(W / 2, 0);
    c.scale(side, 1);
    trace(c, 'rgba(70,150,116,0.2)', 11, 'M-2 440C-66 350 -52 290 -24 226S-60 90 -6 20');
    // Dark edge, brass, then the light along its crest.
    for (const [paint, width] of [['#3f2a0b', 6], ['#c18d34', 4], ['#ffe3a0', 1.3]] as const) {
      trace(c, paint, width, 'M0 19C-12 19 -14 10 -28 10C-46 10 -54 20 -54 38V394C-54 424 -44 438 -30 438C-18 438 -16 424 -26 422');
    }
    c.restore();
  }
  trace(c, '#c18d34', 3, 'M46 390V380H82V390M64 380V412');
  for (const [x, y] of [[46, 398], [82, 398], [64, 419]] as const) {
    const ball = c.createRadialGradient(x - 3, y - 4, 1, x, y, 10);
    ['#fffbe2', '#ffd45c', '#d98f22', '#7a4710'].forEach((tone, i) => ball.addColorStop(i / 3, tone));
    shape(c, ball, `M${x - 10} ${y}A10 10 0 0 1 ${x + 10} ${y}A10 10 0 0 1 ${x - 10} ${y}Z`);
  }
  word(c, LOANS, LEMON, 9, 64, 34, 70);
}

/** 1950s: ice-blue blocks inside one long amber arrow, on cobalt that has stood in salt air ever since. */
function rooms(c: Ink): void {
  enamel(c, '#0d1a30', '#172744', '#21395f');
  shape(c, 'rgba(62,104,168,0.24)', 'M23 25H119V376H23Z');
  // Rust runs from two old bolts, and the enamel has chipped mostly along its edges.
  for (const [x, y, fall] of [[118, 384, 46], [27, 402, 32]] as const) {
    const rust = c.createLinearGradient(0, y, 0, y + fall);
    rust.addColorStop(0, 'rgba(150,74,34,0.75)');
    rust.addColorStop(1, 'rgba(150,74,34,0)');
    rect(c, rust, x - 2, y, 4, fall);
    shape(c, '#7f8792', `M${x - 3} ${y}A3 3 0 0 1 ${x + 3} ${y}A3 3 0 0 1 ${x - 3} ${y}Z`);
  }
  for (let i = 0; i < 24; i++) {
    const near = 3 + ((i * 7) % 5) * (i % 3 ? 1 : 5), x = i % 2 ? W - near : near, y = 9 + ((i * 167) % 430), r = 1.2 + (i % 4) * 0.5;
    shape(c, 'rgba(140,168,204,0.45)', `M${x - r - 0.8} ${y}L${x} ${y - r - 0.8}L${x + r + 0.8} ${y}L${x} ${y + r + 0.8}Z`);
    shape(c, i % 3 ? '#0b1222' : '#5c3424', `M${x - r} ${y}L${x} ${y - r}L${x + r} ${y}L${x} ${y + r}Z`);
  }
  tube(c, AMBER, 6.5, 'M109 14H25Q13 14 13 26V376Q13 388 25 388H58Q70 388 70 400V430M53 415L70 433L87 415');
  word(c, ROOMS, ICE, 9, 70, 33, 70);
}

/** Paints one opaque 128 x 448 px sign face at the origin of whatever transform the caller has set. */
export function drawElmBlade(c: CanvasRenderingContext2D, blade: string): void {
  c.save();
  c.beginPath();
  c.rect(0, 0, W, H);
  c.clip();
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.shadowColor = 'transparent';
  c.setLineDash([]);
  c.lineCap = c.lineJoin = 'round';
  if (blade === 'CLUB') club(c);
  else if (blade === 'LOANS') loans(c);
  else if (blade === 'ROOMS') rooms(c);
  else hotel(c);
  c.restore();
}

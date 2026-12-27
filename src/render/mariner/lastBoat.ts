// Last Boat to Pilot Rock · a Mariner mystery in miniature.
// Everything, including the positions of the wave crests, is a function of reel time.
type Brush = CanvasRenderingContext2D;
type Colour = string | CanvasGradient;
const ink = '#091a2c', navy = '#10354a', tide = '#216278', jade = '#289993';
const red = '#fa462b', rust = '#9f2224', gold = '#ffc062', ivory = '#fff1c5', mint = '#a5e1ca';
const { sin, cos, PI } = Math;

function ease(t: number, a: number, b: number): number {
  const s = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return s * s * (3 - 2 * s);
}

function brushes(c: Brush) {
  function place(x: number, y: number, k = 1, angle = 0) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(k, k);
  }
  function wash(y: number, a: string, end: number, b: string) {
    const g = c.createLinearGradient(0, y, 0, end);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  }
  function rect(colour: Colour, x: number, y: number, w: number, h: number) {
    c.fillStyle = colour;
    c.fillRect(x, y, w, h);
  }
  function oval(colour: Colour, x: number, y: number, r: number, ry = r) {
    c.beginPath();
    c.ellipse(x, y, r, ry, 0, 0, 2 * PI);
    c.fillStyle = colour;
    c.fill();
  }
  function shape(colour: Colour, path: string) {
    c.fillStyle = colour;
    c.fill(new Path2D(path));
  }
  function line(colour: Colour, width: number, path: string) {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.stroke(new Path2D(path));
  }
  function type(words: string, x: number, y: number, h: number, width: number, colour: Colour, font = 'Anton, Impact, sans-serif') {
    place(x, y);
    c.font = h + 'px ' + font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = colour;
    c.scale(width / c.measureText(words).width, 1);
    c.fillText(words, 0, 0);
    c.restore();
  }
  return { c, place, wash, rect, oval, shape, line, type };
}
type Art = ReturnType<typeof brushes>;

// The same cut paper peaks recur at three different scales, the last inside the glass.
function inlet(a: Art, t: number, x: number, y: number, r: number, night: boolean, drift = 0, drop = 0) {
  const { c, place, rect, wash, oval, shape } = a;
  rect(wash(0, night ? '#0a2a42' : '#087584', 485 + drop, night ? '#399298' : '#ffd48f'), 0, 0, 1600, 800);
  oval(wash(y - r, '#ff8540', y + r, '#f53221'), x, y, r);
  for (let i = 0; i < 9; i++) {
    const u = ((i * 389 + 2340 - t * (15 + i * 2)) % 2310) - 480;
    const v = 60 + ((i * 149) % 335);
    shape(night ? '#a3eada20' : '#fff1c570', `M${u} ${v}l188 -6 29 -7 127 -3 201 17 -336 4 32 -5Z`);
  }
  place(-drift, drop);
  shape(night ? '#21526a' : '#437587', 'M-40 512V342L110 225 152 253 206 184 321 269 352 247 490 354 622 223 664 232 719 166 762 208 799 196 947 325 1010 271 1054 279 1219 132 1263 175 1307 156 1421 271 1501 235 1910 426V512Z');
  shape(night ? '#538d96' : '#fff0c2', 'M65 260L110 225 139 247 108 241 96 254 91 245ZM150 256L206 184 266 228 215 209 232 240 202 215 177 243 182 222ZM620 225L664 232 719 166 762 208 799 196 838 230 794 210 775 230 718 192 679 254 694 215 660 241ZM1099 239L1219 132 1263 175 1307 156 1374 224 1309 180 1280 220 1291 180 1259 199 1218 157 1184 211 1186 185Z');
  shape(night ? '#143b51' : '#205268', 'M-40 512V358L58 311 117 334 282 239 352 338 401 321 583 400 716 296 818 355 887 327 1016 419 1220 275 1309 322 1449 244 1531 295 1604 277 1903 423V521Z');
  shape(night ? '#559c994a' : '#95b6aa77', 'M0 308L300 350 469 351 222 363 530 384 1243 354 1060 382 1810 330V516H0Z');
  c.restore();
}

function sea(a: Art, t: number, horizon: number, sun: number) {
  const { rect, wash } = a;
  const depth = 810 - horizon;
  rect(wash(horizon, '#2e9194', 800, '#092337'), 0, horizon, 1600, depth);
  for (let i = 0; i < 138; i++) {
    const p = ((i * 47) % 139) / 138, glow = i < 48, u = sin(i * 13 + 1.9 * t);
    const x = glow ? sun + (110 + p * 214) * sin(i * 781) : ((i * 1177) % 1824) - 119;
    const length = (glow ? 114 : 154) * (1.45 + u) * (0.3 + p);
    rect(glow ? [gold, '#ffa556', ivory, '#ec5d35'][i % 4] : [navy, '#50afb0a8', '#97dad12e'][i % 3],
      x - length / 2 + 30 * u, horizon + p * p * depth + 3 * p * cos(i + 3 * t), length, 1.5 + 5 * p);
  }
}

function fir(a: Art, x: number, y: number, h: number, colour = ink) {
  a.place(x, y, h / 100);
  a.shape(colour, 'M-2 0L-1 -12 -23 -10 -11 -23 -16 -21 -7 -39 -16 -33 -7 -54 -12 -50 -5 -69 -8 -65 0 -100 6 -73 4 -78 12 -54 6 -57 16 -39 7 -46 18 -24 12 -25 25 -8 2 -14 3 0Z');
  a.c.restore();
}

function gulls(a: Art, t: number, x: number, y: number) {
  for (let i = 0; i < 4; i++) {
    const beat = sin(6 * t + i * 4.4);
    a.place(x + 98 * i, y + 27 * cos(1.9 * i) + 13 * cos(t * 2 + i), 0.94 - 0.13 * i, -0.13 * cos(t + i));
    a.shape(ink, `M-4 1Q-19 ${-15 + 10 * beat} -49 ${-8 + 18 * beat}Q-21 ${-11 + 12 * beat} 0 8Q19 ${-14 + 12 * beat} 44 ${-10 + 18 * beat}Q22 ${-20 + 12 * beat} -4 1`);
    a.c.restore();
  }
}

function pilot(a: Art, t: number, title: boolean) {
  const { c, place, shape, rect, oval, line } = a;
  place(title ? 1244 : 1278, title ? 206 : 174, title ? 1.09 : 0.89);
  for (let i = 0; i < 28; i++) fir(a, 68 + 13 * i, 367 - 2.1 * i, 75 + 107 * (1 + sin(i * 28.7)) / 2);
  shape(ink, 'M-438 460L-366 433 -297 420 -197 353 -134 342 -115 325 -43 316 49 320 197 285 338 209 466 257 501 492 197 492 88 487 -165 498 -218 488 -379 486 -356 477 -470 472Z');
  shape(navy, 'M-417 457L-301 421 -195 355 -272 422 -167 382 -266 460ZM-143 355L-96 322 -35 325 -127 343ZM42 334L267 256 171 311Z');
  shape(ivory, 'M-181 339V294L-138 261 -98 294V339Z');
  shape(navy, 'M-98 339V294L-138 261H-72L-43 294V339ZM-145 286H-134V297H-145Z');
  rect(gold, -163, 308, 23, 19);
  rect(ink, -154, 308, 3, 19);
  shape(red, 'M-194 300L-139 254H-69L-31 297H-95L-139 266 -178 300Z');
  shape(ivory, 'M-48 58H48L34 84 57 325H-59L-34 84Z');
  shape('#78aba3', 'M-48 58H48L34 84 57 325H-7L4 85 -40 78Z');
  shape(navy, 'M20 85L49 63 34 84 57 325H37Z');
  shape(red, 'M-33 24H33V57H-33ZM-38 151H23L26 192H-42Z');
  shape(ink, 'M-29 108H-16V131H-31ZM-35 220H-18V243H-37ZM4 264H24V328H4Z');
  rect(ink, -32, -24, 64, 48);
  rect(gold, -25, -19, 50, 38);
  line(ink, 3, 'M0 -44V-87M-15 -77H17M-15 -22V20M15 -22V20M-58 55V34H58V55M-58 44H58');
  shape(rust, 'M-39 -21Q-30 -47 -6 -50V-57H6V-50Q28 -47 39 -21ZM-56 20H56V26H-56ZM-65 54H65V62H-65ZM-5 -77L-18 -84V-71Z');
  shape(red, 'M-35 -25Q-25 -47 0 -48L-13 -25Z');
  oval(gold, 0, -59, 5);
  oval(ivory, 0, 0, 17 + 2 * sin(t * 5));
  c.restore();
}

function beam(a: Art, x: number, y: number, angle: number, spread: number, power: number, flash = 0) {
  const { c, place, oval, shape } = a;
  place(x, y, 1, -angle);
  const g = c.createLinearGradient(0, 0, -1940, 0);
  g.addColorStop(0, '#fffad9');
  g.addColorStop(0.62, `rgba(255,240,182,${0.54 + flash * 0.46})`);
  g.addColorStop(1, '#ffc45750');
  c.globalAlpha *= power;
  shape(g, `M0 -7L-1940 ${-spread}V${spread}L0 7Z`);
  oval('#ffcb6a45', 0, 0, 80);
  oval(ivory, 0, 0, 23);
  if (flash > 0) {
    place(0, 0, flash, angle);
    oval('#ffc76445', 0, 0, 156);
    shape(ivory, 'M-210 0L-19 -19 0 -133 19 -19 210 0 19 19 0 133 -19 19Z');
    c.restore();
  }
  c.restore();
}

function credits(a: Art, t: number) {
  const { c, place, type, rect } = a;
  inlet(a, t, 1228, 281, 236, true, 9 * t, 152);
  sea(a, t, 618, 938);
  pilot(a, t, true);
  beam(a, 1244, 206, -0.09 + t * 0.093, 122, 0.58);
  for (let i = 0; i < 9; i++) fir(a, 1456 + i * 24 - t * 18, 838, 120 + i * 32 + 46 * cos(i * 25));
  place(540, 359, 0.96 + 0.016 * t, -0.084);
  for (const d of [12, 0]) {
    type('LAST BOAT', d, -55 + d, 209, 824, d ? ink : ivory);
    type('PILOT ROCK', 61 + d, 152 + d, 211, 744, d ? ink : '#ff6036');
  }
  c.transform(1, 0, -0.23, 1, 0, 0);
  type('to', -338, 151, 103, 87, ivory, 'Georgia, serif');
  c.restore();
  place(527, 108);
  for (const x of [-405, 288]) rect(gold, x, 0, 117, 3);
  c.font = 'bold 38px Rajdhani, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const d of [3, 0]) {
    c.fillStyle = d ? ink : gold;
    c.fillText('I R I S   S H A W      ✦      K I T   D U V A L', d, d, 514);
  }
  c.restore();
}

// The scarf stays just as bright at long range. Its two tails travel on separate waves.
function passenger(a: Art, t: number, lift: number, close: boolean) {
  const { c, place, shape, line, oval } = a;
  shape(ink, 'M-178 995L-122 469 -164 400 -158 230Q-209 170 -94 75L-163 -27 127 50 113 149Q199 242 141 341L125 471 178 995Z');
  shape(navy, 'M-197 170L-83 74 -150 -10 30 61 90 284 -53 112 -21 195 -78 162 -138 332Z');
  shape(ink, 'M69 62L204 16 148 132 188 138 106 243 83 149Z');
  shape('#4e9290', 'M68 61L196 25 133 132 175 137 106 228 129 145 98 118Z');
  for (const k of [1, 0]) {
    const edge = (i: number, side: number) => {
      const u = i / 20;
      const y = 25 + u * (k * 104 - 112) + 44 * u * sin(12 * u - 6 * t + k * 2) + 9 * sin(4 * u + 3 * t);
      return `${-u * (885 + k * 91)} ${y + side * (20 + 17 * u + 5 * sin(17 * u - 8 * t))}`;
    };
    let tail = 'M';
    for (let i = 0; i <= 20; i++) tail += edge(i, -1) + ' ';
    for (let i = 20; i >= 0; i--) tail += edge(i, 1) + ' ';
    shape(k ? rust : red, tail);
  }
  place(0, 0, 1, 0.045 - 0.216 * lift + 0.01 * sin(t * 5));
  shape(ink, 'M-185 -248Q-199 -334 -42 -346L81 -320 90 -96 -125 44 -110 11Q-159 43 -232 13Q-189 12 -194 -35Q-218 -112 -168 -180Z');
  shape(close ? '#ffbf79' : gold, 'M-75 -298L124 -304Q147 -268 137 -222Q130 -211 175 -161Q185 -152 149 -145L146 -134 157 -124 149 -115Q159 -110 148 -101Q145 -98 146 -83Q154 -42 81 -56Q46 -55 60 35L-68 28 -79 -197Z');
  if (close) {
    shape('#ba5040', 'M-63 -193L41 -65 100 -55 66 -43 43 -17 8 5 -74 4ZM47 -243L138 -232 135 -217 106 -204 81 -208 106 -201 73 -182Z');
    shape(ink, 'M-159 -168L-121 -285 113 -313Q21 -292 34 -234Q59 -178 -20 -157Q-29 -93 -59 -71Q-46 0 -111 10Z');
    shape('#285165', 'M-159 -178Q-150 -215 -93 -237Q-157 -170 -119 -118Q-87 -67 -147 -53Q-119 -79 -153 -116Z');
    const eye = 1 - ease(t, 8.13, 8.22) + ease(t, 8.22, 8.34);
    place(104, -207);
    c.scale(1, eye);
    shape(ivory, 'M-30 -5Q-4 -19 22 -13L10 4 -4 6Z');
    oval(ink, 8 + 4 * lift, -6 - 3 * lift, 9, 10);
    c.restore();
    shape(ink, 'M62 -244Q98 -267 127 -242L98 -247ZM65 -220Q95 -226 114 -223L139 -238 132 -224 143 -227 128 -215Q100 -221 88 -211Z');
    oval(ivory, 115 + 3 * lift, -215 - 3 * lift, 3.3 * eye);
    shape(rust, 'M112 -119L142 -132 155 -128 160 -122 149 -116 157 -109 142 -104ZM135 -148L151 -149 139 -143Z');
    line(ink, 3, 'M117 -119L151 -116');
    oval('#f88c55', -28, -162, 21, 32);
    oval(ivory, -30, -133, 13);
    place(-30, -133, 1, 0.19 * lift + 0.12 * sin(4.8 * t));
    line(gold, 4, 'M0 6V43');
    oval(ivory, 0, 47, 9, 14);
    c.restore();
  }
  shape(ink, 'M-209 -235L-171 -355Q-157 -397 -59 -407L41 -415Q113 -424 128 -377L160 -312Z');
  shape(navy, 'M-191 -289L-169 -358Q-155 -387 -73 -395L-123 -364 -117 -306Z');
  shape(red, 'M-194 -291Q9 -324 139 -364L155 -315 -207 -228Z');
  shape(ink, 'M-354 -192Q-211 -308 277 -348Q341 -343 267 -316Q-53 -209 -354 -192Z');
  line(gold, 4, 'M-348 -193Q-68 -209 267 -316');
  if (close) {
    const reach = 1 - ease(t, 7.02, 8.27), grip = 41 * ease(reach, 0, 0.08);
    place(230 + 174 * reach + 86 * sin(reach * PI), -300 + 626 * reach, 1, 0.51 * reach);
    shape(ink, 'M31 140L-24 377 -242 406Q-353 425 -320 523L81 581 152 523 180 392 111 142Z');
    shape(navy, 'M102 156L83 307 31 435 163 391 125 201ZM-270 433L-108 403 -31 414 -91 437 -69 442 -198 447Z');
    shape(ink, `M-19 -11Q-26 -29 -4 -31L54 -19 98 12 115 73 108 166 35 159 25 106 -12 ${69 + 0.28 * grip}Q-46 ${13 + grip} -35 ${2 + grip}L17 ${46 + 0.37 * grip} 38 41 23 17 -2 7Z`);
    shape(navy, 'M-10 -19L50 -15 88 15 111 76 102 130 92 80 76 27 48 6 3 -3Z');
    shape(tide, 'M14 -5L63 4 86 39 55 14Z');
    line(gold, 7, 'M1 -25L52 -17 89 7M30 141L116 153');
    line(gold, 4, 'M28 154L114 166');
    c.restore();
  }
  c.restore();
  shape(red, 'M-149 -58Q-21 2 82 6L98 71 56 101 -75 52 -134 64 -168 9Z');
  shape(rust, 'M-148 -37L-40 23 60 53 -95 40 -127 56 -106 9Z');
  shape('#ff984a', 'M-107 -37Q4 14 80 12L91 37Z');
}

function wake(a: Art, t: number, x: number, y: number, k: number) {
  const { c, place, shape, rect } = a;
  place(x, y, k);
  shape('#98dacc', 'M-1500 54L-656 13 -700 8 -415 -27 -350 14 -924 63 -824 43Z');
  shape(ivory, 'M-978 21L-607 -5 -469 -35 -418 -12 -506 5 -692 10 -643 16Z');
  for (let i = 0; i < 21; i++) {
    const d = (i * 143 + t * 410) % 875;
    rect(i % 2 ? ivory : jade, -412 - d, -3 + d * 0.07 + 19 * sin(i * 7.4), 31 + i * 3, 4 + 2 * sin(6 * t + i));
  }
  c.restore();
}

function kingfisher(a: Art, t: number, x: number, y: number, k: number) {
  const { c, place, rect, shape, line, oval, wash, type } = a;
  wake(a, t, x, y, k);
  place(x, y + 4 * k * sin(4 * t), k, 0.014 * sin(3.1 * t));
  for (let i = 0; i < 17; i++) rect([jade, ink, '#fa6739'][i % 3], -400 + 33 * i + 33 * sin(i + 5 * t), i * 5, 310 - 12 * i, 4);
  shape(ink, 'M-309 -121V-348H269L301 -123Z');
  shape(ivory, 'M-295 -192V-337H266L285 -191Z');
  for (let i = 0; i < 5; i++) {
    place(-288 + i * 111, -329);
    shape(wash(0, '#ff953b', 130, ivory), 'M0 118V8Q0 0 9 0H91Q102 0 102 8V118Q102 128 90 128H10Q0 128 0 118Z');
    shape('#fff5bd66', 'M3 70L42 0H77L3 124ZM50 97L94 18 66 95Z');
    c.restore();
  }
  shape(ink, 'M63 -187L89 -232 118 -247 109 -267 121 -285 138 -284 158 -264 145 -263 143 -243 130 -241 156 -188Z');
  rect(ivory, -138, -456, 6, 113);
  shape(red, `M-133 -458Q-164 ${-438 + 8 * sin(t * 9)} -242 ${-423 + 8 * sin(t * 9)}L-133 -407Z`);
  shape('#ff7826', 'M-345 -341L-306 -368H274L314 -341 306 -326H-340Z');
  rect(gold, -306, -368, 582, 6);
  rect(red, -335, -337, 645, 11);
  rect(red, -308, -139, 613, 12);
  type('K I N G F I S H E R', 60, -165, 33, 317, ivory);
  oval(ivory, -191, -170, 42);
  oval(red, -191, -170, 38);
  oval(ink, -191, -170, 22);
  line(ivory, 8, 'M-219 -198L-208 -187M-219 -142L-208 -153M-163 -198L-174 -187M-163 -142L-174 -153');
  place(361, -255, 0.14);
  passenger(a, t, ease(t, 7.7, 9), false);
  c.restore();
  line(ink, 6, 'M-309 -214H-442V-122M-380 -214V-122M-442 -170H-309M298 -185H446V-128M377 -185V-130');
  line(ivory, 5, 'M-309 -216H-444M298 -187H449');
  shape(ink, 'M-466 -130Q158 -93 477 -143L461 -92 381 -1 -412 6 -452 -65Z');
  shape(jade, 'M-456 -87Q-12 -54 450 -104L388 -25 -432 -20Z');
  line(mint, 8, 'M-463 -96Q-12 -64 458 -112');
  line(ivory, 8, 'M-464 -129Q158 -94 474 -141M-437 -26L392 -33');
  for (const u of [-303, 289]) {
    rect(ink, u - 11, -119, 27, 96);
    rect(ivory, u - 8, -105, 20, 69);
  }
  shape(mint, 'M226 35L355 4 442 -64 416 -32 477 -55 454 -21 505 -33 459 4 276 39Z');
  for (let i = 0; i < 13; i++) {
    const f = (t * 2.7 + i * 0.243) % 1;
    oval(ivory, 481 - f * (38 + 16 * (i % 5)), -22 - 180 * f * (1 - f) + i * 3, 2 + i % 5);
  }
  c.restore();
}

function leavePier(a: Art, t: number) {
  const { c, place, shape, rect, oval } = a;
  const u = t - 3;
  inlet(a, t, 1152 - 24 * u, 224, 184, false, 25 * u);
  place(215 - 174 * u, 476);
  for (let i = -5; i < 28; i++) {
    const x = 79 * i, h = 68 + ((i + 7) * 53) % 145;
    rect(i % 3 === 0 ? navy : '#114357', x, -h, 86, h);
    rect(tide, x, -h, 21, h);
    for (let j = 0; j < 5; j++) rect((i + j) % 5 ? '#457e82' : gold, x + 26, 11 * j - h + 6, 45, 4);
  }
  rect(ink, 285, -331, 34, 331);
  rect(ink, 299, -390, 5, 81);
  oval(ink, 302, -310, 88, 30);
  oval(gold, 302, -317, 87, 12);
  oval(ink, 302, -325, 84, 10);
  rect(ink, 710, -65, 713, 65);
  for (let i = 0; i < 5; i++) {
    place(721 + 138 * i, -64);
    shape(ivory, 'M0 0Q73 -48 92 -184Q97 -71 147 0Z');
    shape('#75afa9', 'M44 0Q89 -59 92 -184Q97 -71 147 0Z');
    shape(mint, 'M92 -176Q110 -64 137 -5L109 -31Z');
    rect(ivory, 0, 12, 134, 5);
    c.restore();
  }
  c.restore();
  gulls(a, t, 1451 - 200 * u, 125);
  sea(a, t, 476, 1152 - 24 * u);
  kingfisher(a, t, 381 + 139 * u, 633 + 12 * u, 0.68 + 0.08 * u);
  for (const x of [243, 1464, 2887]) {
    place(x - u * 846, 575);
    shape(ink, 'M-50 252V0Q-7 -25 47 0L55 252Z');
    oval(navy, 0, 1, 49, 10);
    for (let j = 0; j < 3; j++) rect(tide, -55, 28 + j * 13, 104 - 14 * j, 8);
    c.restore();
  }
}

function lookOut(a: Art, t: number) {
  const u = t - 7;
  inlet(a, t, 900 - u * 31, 380, 355, false, 51 * u, 258);
  sea(a, t, 732, 900 - u * 31);
  a.shape(navy, 'M0 751V681L322 711 730 675 1204 702 1600 668V750Z');
  for (let i = 0; i < 49; i++) fir(a, 53 * i - u * 218, 732, 63 + 152 * (1 + sin(i * 8.2)) / 2, navy);
  gulls(a, t, 62 - u * 145, 134);
  a.place(811 - 29 * u, 544 + 7 * sin(3 * t), 1.24 + 0.078 * u, -0.031);
  passenger(a, t, ease(t, 8.14, 9.33), true);
  a.c.restore();
}

// The keeper watches from behind the revolving Fresnel lens.
function watch(a: Art, t: number) {
  const { c, place, rect, oval, shape, line, wash } = a;
  const look = ease(t, 10.62, 11.8), glare = ease(t, 11.77, 12.65);
  rect(wash(0, ink, 740, tide), 0, 0, 1600, 800);
  place(260 - 88 * look, 386, 1 + look * 0.19);
  c.save();
  c.scale(cos((t - 12.17) * 0.29), 1);
  for (let i = 7; i > 0; i--) {
    oval(wash(-340, red, 362, gold), 0, 0, i * 72);
    oval(wash(-350, ivory, 420, '#e56226'), 0, 0, i * 72 - 22);
  }
  oval(ivory, 0, 0, 128 + 84 * glare);
  c.restore();
  rect(ink, -74, -600, 38, 1200);
  rect(ink, 377, -600, 61, 1200);
  shape('#fffadf77', `M-32 0L1570 ${-846 + 780 * look}v380Z`);
  c.restore();
  shape(ink, 'M400 800L972 448 1537 490 1600 610V800Z');
  place(1086 - look * 55, 345 + 39 * look, 1.17 + 0.18 * look, -0.154 * look);
  shape(ink, 'M-159 -128L362 -160 528 -23 359 71 290 95 254 191 424 115 521 472 -318 491 -244 324 -223 140Z');
  shape('#a9432f', 'M-147 -57L202 -152 279 14 210 117 171 245 -103 257 -145 179 -123 135 -216 111 -160 15Z');
  shape('#ffac57', 'M-133 -57L-60 -25 -113 87 -184 104 -215 108 -137 -24Z');
  shape(ink, 'M-209 110L-122 101 -79 116 -123 136 -117 112ZM-80 95L70 43 126 10 91 95 15 129Z');
  shape('#608c92', 'M-154 156L-81 172 25 138 138 21 257 11 151 195 177 178 109 273 136 268 -16 342 0 316 -143 363 -111 325 -191 350 -148 286 -200 304Z');
  shape(ink, 'M-172 179L7 146 -109 229 -185 230Z');
  shape(ivory, 'M-111 124Q-5 103 55 162L118 126 60 195 -45 172 7 198 -126 158 -183 204 -220 200Z');
  shape(mint, 'M-181 211L-75 241 -155 245 -132 267 -187 279 -165 253Z');
  shape(navy, 'M128 279L406 153 290 323 375 329 179 449 233 343 180 346 328 231Z');
  oval(ink, 235, 4, 49, 69);
  oval('#d35f37', 226, 6, 36, 52);
  shape(ink, 'M204 10Q245 -48 248 11L224 1 215 37Z');
  line(gold, 10, 'M-56 -18L224 -23');
  oval(ink, -56, 0, 102);
  oval('#e6a04b', -56, 0, 96);
  oval(navy, -56, 0, 87);
  shape(ivory, 'M-126 17Q-105 -45 4 4Q-60 47 -126 17Z');
  oval('#408986', -82 - 12 * look, 0 + 6 * look, 24);
  oval(ink, -83 - 15 * look, 3 + 9 * look, 16);
  oval(ivory, -89 - 12 * look, -5 + 9 * look, 5);
  shape(ink, 'M-137 -34Q-59 -39 20 0L-105 -22Z');
  shape(ink, 'M-390 -68Q-317 -129 -208 -153Q-251 -197 -237 -260Q-59 -340 242 -307Q546 -293 491 -168L356 -84 244 -12 23 -65Z');
  shape(navy, 'M-230 -249Q13 -349 404 -278L138 -271 324 -213 -185 -169Z');
  line(gold, 11, 'M-182 -155Q39 -86 236 -58');
  line('#d97438', 5, 'M-374 -69L26 -65');
  oval(gold, -86, -226, 48);
  oval(ink, -86, -226, 41);
  line(gold, 7, 'M-86 -249V-198M-101 -234H-71M-112 -220Q-86 -183 -60 -220');
  oval(gold, -86, -249, 7);
  c.globalAlpha = glare;
  oval(ivory, -56, 0, 90);
  shape('#ffdc7977', 'M-56 0L-920 -146V260Z');
  c.restore();
}

function vanish(a: Art, t: number) {
  const { c, oval } = a;
  const u = t - 12.75, x = 234 + 135 * u;
  inlet(a, t, 504 - 6 * u, 269, 207, true, 10 * u, 65);
  sea(a, t, 511, 504 - 6 * u);
  pilot(a, t, false);
  c.save();
  if (t < 16) {
    kingfisher(a, t, x, 674, 0.61);
  } else {
    c.globalAlpha = 1 - ease(t, 16.1, 17.92);
    wake(a, t, 680 + (t - 16) * 39, 674, 0.61);
    for (let i = 0; i < 18; i++) oval(mint, 416 + i * 32, 675 + i % 6 * 4, 47 * (18 - t), 2.3);
  }
  c.restore();
  // Pilot Light flashes in pairs, three quarters of a second apart.
  const first = ease(t, 14.85, 15.25) - ease(t, 15.25, 15.6);
  const second = ease(t, 15.61, 15.94) - ease(t, 16.08, 16.68);
  const aim = Math.atan2(385, 1278 - x) - 0.65 * (1 - ease(t, 12.76, 15.13)) + 1.55 * ease(t, 16.14, 17.86);
  beam(a, 1278, 174, aim, 122 + first * 348 + second * 962, 0.41 + first * 0.35 + second * 0.59, first * 0.52 + second);
  for (let i = 0; i < 8; i++) fir(a, 1453 + i * 36, 860, 285 + i * 47 + 87 * sin(i * 5));
}

function cork(a: Art, t: number) {
  const { c, place, rect, shape, line, oval } = a;
  const push = 450 * (1 - ease(t, 20.54, 21.95)), release = ease(t, 22.06, 22.43);
  place(1310 + push, 412);
  shape('#ac4928', 'M-101 -49L74 -61V61L-101 49Z');
  shape('#f9a74d', 'M-101 -49L74 -61V-7L-101 11Z');
  oval('#64252a', 74, 0, 16, 61);
  for (let i = 0; i < 27; i++) rect('#612833b4', (i * 43) % 148 - 87, (i * 67) % 80 - 40, i % 12 + 3, 5);
  c.restore();
  rect('#86cfbd73', 1204, 352, 65, 116);
  rect('#5bada9', 1220, 310, 49, 201);
  rect(mint, 1220, 310, 49, 24);
  rect('#d6fbe1', 1247, 310, 16, 57);
  rect('#18525f', 1220, 446, 49, 64);
  rect(jade, 1214, 473, 59, 22);
  place(1310 + push + 563 * ease(t, 22.24, 22.96), 412);
  shape('#762734', 'M80 -58L107 -138 488 -129V192L99 147 54 74 89 41Z');
  shape(ink, 'M98 -3L155 -76 228 -34 212 -13 138 -48Z');
  place(220, -35, 1, 0.32 * release);
  c.translate(-220, 35);
  shape('#bd4e32', 'M-32 -71Q-35 -141 27 -152L185 -184Q233 -183 316 -128L346 -39 223 -15 117 -84 62 -60 20 -53Q-35 -46 -32 -71Z');
  shape(gold, 'M-30 -82Q-17 -144 32 -146L185 -184 252 -154 158 -156 47 -124Z');
  line(ink, 6, 'M77 -135L81 -103 98 -93M148 -131L161 -103');
  c.restore();
  place(200, 50, 1, -0.32 * release);
  c.translate(-200, -50);
  shape('#b75235', 'M-47 87Q-36 49 21 52L98 63 169 23 286 57 231 152 144 161 106 147 8 155Q-53 143 -47 87Z');
  shape('#f49a4f', 'M-47 88Q-34 49 21 52L108 65 171 30 145 97 58 119 -41 126Z');
  shape(ivory, 'M-40 104Q-31 62 -9 66L34 71 26 106Z');
  c.restore();
  c.restore();
}

function collection(a: Art) {
  const { c, place, rect, wash, shape, oval } = a;
  rect(wash(56, ink, 585, '#b04a32'), 0, 0, 1600, 800);
  for (const x of [-94, 1412]) {
    place(x, 286);
    rect('#824035', 119, -156, 92, 57);
    shape(navy, 'M0 304V84Q0 31 67 6Q118 -22 108 -122H224Q214 -22 264 6Q330 31 330 84V304Q330 338 292 338H37Q0 338 0 304Z');
    rect(tide, 102, -119, 126, 15);
    shape(tide, 'M18 160V92Q20 34 98 9Q39 57 39 87V131Z');
    oval('#965039', 163, 167, 101);
    shape(ink, 'M5 234H334L286 277H35ZM54 224H155V52ZM171 84V225H269Z');
    rect(ink, 155, 34, 7, 219);
    c.restore();
  }
  rect('#d3703a', 0, 623, 1600, 54);
  rect(ink, 0, 679, 1600, 121);
  rect(gold, 0, 672, 1600, 5);
  shape('#89312a', 'M0 657L1304 633 1600 652 822 652 672 669Z');
  oval('#381d2b', 603, 651, 497, 18);
}

// Start the shot tight enough that every edge of the bottle is out of frame.
function souvenir(a: Art, t: number) {
  const { c, place, wash, shape, line, type, rect } = a;
  const pull = ease(t, 18.26, 21.32), knock = sin(14 * (t - 21.75)) * (ease(t, 21.75, 21.92) - ease(t, 21.92, 22.66));
  place(800, 400, 2.52 - 1.52 * pull);
  c.translate(-610 - 190 * pull, -447 + 47 * pull);
  collection(a);
  shape(wash(164, mint, 640, '#145563'), 'M157 237Q157 152 249 152H864C1079 152 999 319 1212 319H1266V501H1212C999 501 1079 658 864 658H249Q157 658 157 565Z');
  c.save();
  c.clip(new Path2D('M185 245Q185 178 256 178H861C1050 178 978 343 1212 343H1254V477H1212C978 477 1050 633 861 633H256Q185 633 185 559Z'));
  place(168, 170, 0.694);
  inlet(a, t, 831, 283, 202, true, 14 * (t - 18));
  sea(a, t, 470, 831);
  kingfisher(a, t, 609 + (t - 18) * 21, 552 - 11 * knock, 0.706);
  c.restore();
  c.restore();
  shape('#c2ffec47', 'M185 224Q196 178 287 178H855Q948 182 986 239Q925 202 807 205H267L228 259V516L185 578Z');
  shape('#dffff12b', 'M236 310L392 181H479L230 391ZM266 395L513 181H543Z');
  line(ivory, 9, 'M215 212Q229 194 270 194H479M523 194H678M1021 307Q1073 341 1179 341');
  line(mint, 6, 'M219 610Q240 628 292 628H853Q915 626 959 593');
  cork(a, t);
  c.globalAlpha = ease(t, 22.58, 23.46);
  type('THERE IS NO RETURN SAILING', 800, 735, 60, 840, gold);
  for (const x of [136, 1262]) rect(gold, x, 733, 206, 3);
  c.transform(1, 0, -0.2, 1, 15, 0);
  type('The End', 800, 77, 105, 427, ivory, 'Georgia, serif');
  c.restore();
}

export function lastBoat(c: CanvasRenderingContext2D, seconds: number): void {
  const a = brushes(c);
  if (seconds < 3) credits(a, seconds);
  else if (seconds < 7) leavePier(a, seconds);
  else if (seconds < 10.25) lookOut(a, seconds);
  else if (seconds < 12.75) watch(a, seconds);
  else if (seconds < 18) vanish(a, seconds);
  else souvenir(a, seconds);
}

// The fronts of Kai's cards. A handful of flat inks, with the same little
// pencil stroke in the foreground of each view. Painted only on turning a page.
import { Rng } from '../../core/rng';
import { CARDS } from '../../sim/letters/cards';

const PAPER = '#ffedc8', SEA = '#087c88', INK = '#123948', PINE = '#115461';
const GOLD = '#ffae49', RED = '#da4d30', BLUE = '#2184ba', MINT = '#9fd8bc';
const NIGHT = '#20324c', SNOW = '#fff6d7';
const TAU = Math.PI * 2;
type Paint = CanvasRenderingContext2D;
const fill = (c: Paint, color: string, path: string) => { c.fillStyle = color; c.fill(new Path2D(path)); };
const box = (c: Paint, color: string, x: number, y: number, w: number, h: number) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
function stroke(c: Paint, color: string, width: number, path: string) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(new Path2D(path));
}

function disc(c: Paint, color: string, x: number, y: number, r: number) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = color;
  c.fill();
}

function sky(c: Paint, top: string, horizon: string, x: number, y: number, sun: string, r: number) {
  const g = c.createLinearGradient(0, 0, 0, y + 180);
  g.addColorStop(0, top);
  g.addColorStop(1, horizon);
  c.fillStyle = g;
  c.fillRect(0, 0, 1200, 720);
  disc(c, sun, x, y, r);
}

function gulls(c: Paint, x: number, y: number, color: string) {
  c.save();
  c.translate(x, y);
  fill(c, color, 'M0 0Q16 -2 22 10Q39 1 51 8Q31 7 20 18Q16 7 0 0 M68 -22q13 1 18 8q15 -7 25 -1q-18 -1 -26 7q-5 -9 -17 -14 M52 34q8 -5 19 -2q6 -9 16 -11q-8 5 -14 16q-12 -5 -21 -3');
  c.restore();
}

function pine(c: Paint, x: number, y: number, h: number, ink: string) {
  c.save();
  c.translate(x, y);
  c.scale(h / 100, h / 100);
  fill(c, ink, 'M-2 0V-13L-18 -9L-12 -18L-22 -14L-10 -31L-17 -29L-9 -41L-14 -38L-5 -54L-10 -52L-4 -69L-7 -66L0 -100L6 -71L4 -72L10 -55L5 -59L12 -41L8 -42L17 -28L10 -31L22 -12L12 -15L17 -10L2 -13V0Z');
  c.restore();
}

function tide(c: Paint, r: Rng, y: number, color: string, light: string, x: number) {
  box(c, color, 0, y, 1200, 720 - y);
  for (let i = 0; i < 240; i++) {
    const v = r.next(), dx = r.range(-1, 1);
    const lit = i % 3 === 0;
    box(c, lit ? light : i % 4 ? '#10354b2b' : '#fff3cb5e',
      (lit ? x + dx * (42 + v * 105) : r.range(-5, 1230)) - 17, y + v * (720 - y), r.range(3, 77) * (v + 0.45), 1.9 + 3.5 * v);
  }
}

// The mirror is still on with tape. A strip of blue right across the door
// makes the truck recognisable in the valley from one little mark.
function truck(c: Paint, x: number, y: number, scale: number, tilt: number) {
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  c.scale(scale, scale);
  fill(c, INK, 'M-25 -7L107 -23L403 -18L490 -6L335 3L48 4Z');
  fill(c, '#104974', 'M0 -112H210L211 -179L303 -175L355 -114L446 -104L453 -30H6Z');
  fill(c, BLUE, 'M2 -107L207 -110V-162Q208 -178 220 -178L293 -176Q311 -176 318 -165L354 -116L437 -107Q452 -104 451 -84L448 -49L3 -54Z');
  fill(c, PAPER, 'M0 -117H202V-109H0 M208 -168Q209 -183 224 -183H302L320 -173H218L211 -158Z M333 -120L426 -112L445 -106H346Z');
  fill(c, INK, 'M221 -164H301L335 -115H221Z M0 -97H207V-58H0Z');
  fill(c, '#88cdcf', 'M230 -160H278L298 -120H230Z M288 -160H298L328 -120H308Z');
  fill(c, SEA, 'M228 -125L246 -147L254 -134L263 -141L284 -123Z');
  fill(c, BLUE, 'M6 -91H202V-60H6Z');
  stroke(c, '#62b7d1', 4, 'M1 -78L441 -78M345 -107V-54L214 -53V-106');
  box(c, PAPER, 223, -100, 26, 5);
  box(c, INK, 312, -125, 15, 18);
  box(c, SNOW, 316, -128, 13, 16);
  box(c, RED, 2, -101, 12, 24);
  box(c, SNOW, 433, -98, 18, 22);
  for (const u of [-5, 413]) box(c, PAPER, u, -49, 46, 13);
  for (const u of [91, 366]) {
    disc(c, INK, u, -40, 47);
    disc(c, NIGHT, u, -38, 40);
    disc(c, PAPER, u, -38, 26);
    disc(c, SEA, u, -38, 19);
    disc(c, '#9ec6bf', u, -38, 12);
    disc(c, SNOW, u - 4, -44, 5);
  }
  c.restore();
}

function eastElm(c: Paint, r: Rng) {
  sky(c, '#eda055', '#ffe9ab', 854, 263, SNOW, 172);
  // Fire escapes, signs and the single-point shadow beyond the bookshop.
  for (let i = 0; i < 31; i++) {
    const x = r.int(210, 1220), top = r.int(245, 433);
    box(c, i % 2 ? '#c25b3d' : '#de8058', x, top, 58, 500);
    for (let y = top + 7; y < 490; y += 17) box(c, '#ffd192', x + 7, y, i % 3 ? 34 : 6, 7);
  }
  fill(c, '#b44939', 'M0 219L567 340L680 374L870 397V560H0Z');
  fill(c, INK, 'M0 200L598 332V351L0 256Z M0 395L620 434V601H0Z M0 377L470 412V421L0 394Z');
  for (let i = 0; i < 9; i++) {
    const s = 1 - i / 15;
    const x = 31 + i * (87 - i * 2.65);
    const y = 273 + i * 10;
    box(c, PINE, x, y, 46 * s, 93 * s);
    box(c, GOLD, x + 6, y + 5, 26 * s, 49 * s);
    box(c, INK, x + 18 * s, y, 4 * s, 77 * s);
    box(c, INK, x, y + 20 * s, 41 * s, 5);
    box(c, SNOW, x - 5, y + 91 * s, 54 * s, 6);
  }
  for (let i = 0; i < 5; i++) {
    box(c, SEA, 32 + 99 * i, 444 + i * 2, 86, 91);
    for (let k = 0; k < 12; k++) box(c, r.pick([MINT, RED, GOLD, PINE]), 34 + 99 * i + k * 6.8, 522, 5.5, -r.int(6, 25));
  }
  fill(c, RED, 'M0 398L447 422L487 457L0 444Z');
  for (let x = 0; x < 444; x += 54) fill(c, PAPER, `M${x} ${398 + x * 0.054}l25 1l33 38l-30 -1Z`);
  fill(c, '#f9c074', 'M0 575L944 492H1200V720H0Z');
  fill(c, '#ac4538', 'M0 684L955 507L298 667L1200 532V720H0Z');
  fill(c, PINE, 'M1200 150L1011 275V538L1200 605Z M1006 352L955 375V527L1006 539Z');
  stroke(c, NIGHT, 5.7, 'M442 0Q702 465 1188 162M535 0Q782 302 1200 82M720 230V541M670 257L784 237M710 398L742 511');
  box(c, INK, 718, 223, 12, 313);
  box(c, INK, 533, 248, 18, 299);
  box(c, INK, 524, 236, 104, 127);
  box(c, SNOW, 532, 245, 89, 108);
  box(c, RED, 537, 251, 78, 96);
  c.font = '84px Anton, Impact, sans-serif'; c.fillStyle = PAPER;
  c.fillText('7', 559, 333);
  for (let i = 0; i < 12; i++) {
    disc(c, i % 4 ? SEA : INK, r.range(1050, 1200), r.range(170, 390), r.range(32, 74));
  }
  box(c, INK, 1100, 345, 13, 230);
  gulls(c, 833, 212, INK);
  truck(c, 262, 636, 1.41, -0.044);
}

function hollister(c: Paint, r: Rng) {
  sky(c, '#1f888a', MINT, 858, 291, PAPER, 196);
  fill(c, '#e4d29c', 'M0 375L304 323L594 343L715 329L1094 385L1200 359V550H0Z');
  fill(c, '#87a266', 'M0 416Q300 365 622 420Q902 336 1200 409V550H0Z');
  for (let x = 0; x < 1200; x += r.range(40, 101)) pine(c, x, 434, r.int(28, 92), PINE);
  // Glazed feed silo and the red gambrel roof at Hollister Bottoms.
  box(c, INK, 888, 229, 88, 209);
  box(c, '#e9be79', 899, 232, 55, 197);
  box(c, SNOW, 909, 222, 19, 201);
  fill(c, INK, 'M878 231Q933 136 984 231Z');
  fill(c, PAPER, 'M888 224Q914 181 934 194L925 224Z');
  for (let y = 245; y <= 391; y += 29) box(c, '#9e5636', 894, y, 75, 4);
  fill(c, RED, 'M567 431V352L598 287L691 236L779 287L813 352V440Z');
  fill(c, '#922f29', 'M809 441L1022 418V351L967 278L689 236L775 291L809 350Z');
  fill(c, INK, 'M541 362L591 276L691 222L965 264L1045 354L802 364L770 296L691 247L609 295L571 361Z');
  fill(c, PAPER, 'M543 354L593 277L692 223L797 279L830 354H805L777 296L691 239L606 287L566 354Z');
  box(c, INK, 632, 354, 110, 87);
  stroke(c, PAPER, 9, 'M629 440V351H742V440M629 351L741 440M630 440L741 351M689 351V441M571 329H800');
  disc(c, INK, 690, 300, 20);
  disc(c, GOLD, 690, 300, 11);
  fill(c, GOLD, 'M0 429C365 419 896 448 1200 409V720H0Z');
  fill(c, '#e67733', 'M0 452L660 430L95 486Z M0 500L607 441L0 530Z M705 441L1200 454V510Z M737 441L1200 559V596Z');
  fill(c, PINE, 'M0 496Q390 473 910 515L1200 463V510Q785 524 0 551Z');
  fill(c, PAPER, 'M0 485Q384 468 880 501L1200 452V470Q873 526 0 512Z');
  truck(c, 262, 492, 0.415, 0.015);
  for (let i = 0; i < 84; i++) {
    const x = r.int(0, 1200), y = r.int(502, 730);
    c.save(); c.translate(x, y); c.scale(r.range(0.61, 1.4), r.range(0.64, 1.45));
    const color = y < 567 ? '#788145' : i % 2 ? PINE : INK;
    fill(c, color, 'M0 93L-4 -32L4 -8L1 50Q8 7 53 -5Q10 17 6 50Q-22 -19 -39 0Q-14 23 0 93M3 53Q14 29 36 39L6 66Z');
    fill(c, y > 550 ? GOLD : PAPER, 'M-3 -12Q-16 -51 -14 -66L-1 -41L3 -72L4 -36L16 -52L7 -19L0 5Z');
    c.restore();
  }
  gulls(c, 641, 153, INK);
}


function lake(c: Paint, r: Rng) {
  sky(c, '#e97948', '#ffe3a1', 895, 281, PAPER, 147);
  fill(c, '#c37a64', 'M0 310L119 262L213 270L296 223L403 332L529 292L635 326L710 270L798 317L864 289L896 312L1102 204L1200 298V522H0Z');
  fill(c, PAPER, 'M170 283L292 222L390 320L275 255L246 281L236 266Z M949 263L1103 204L1169 272L1081 232L1038 264L1045 247Z');
  fill(c, '#497986', 'M0 346L173 336L298 284L355 317L404 294L538 351L649 331L851 385L1005 317L1071 336L1200 294V457H0Z');
  tide(c, r, 386, '#45a6a2', '#fff0b4', 883);
  for (let k = 0; k < 2; k++) {
    c.save();
    if (k) { c.translate(1200, 0); c.scale(-0.48, 1); }
    for (let i = 0; i < 135; i++) {
      const x = r.range(-10, 703), h = r.range(12, 110) * (1.55 - x / 555);
      const y = 405 - 29 * Math.sin(x / 235);
      pine(c, x, y, h, PINE);
      box(c, '#195d6b55', x, y + 6, h / 4, h * r.range(0.2, 0.62));
    }
    fill(c, PINE, 'M0 339L172 342L243 371L365 368L395 392L617 393L708 404L0 426Z');
    c.restore();
  }
  for (const [x, h] of [[30, 393], [99, 331], [168, 223], [1161, 364], [1089, 253]] as const) pine(c, x, 612, h, INK);
  gulls(c, 852, 226, PINE);
  // Red cedar landing with the two blue dinghies alongside.
  fill(c, '#80452e', 'M0 588L548 501H813L357 720H0Z');
  for (let i = 0; i < 12; i++) {
    const y = 505 + i * i * 1.9;
    fill(c, i % 3 ? GOLD : '#f7974e', `M${550 - (y - 500) * 6.1} ${y}H${810 - (y - 500) * 2.1}l${-6 - i * 7} ${2 + i * 3.8}H${537 - (y - 500) * 6.1 - i * 20}Z`);
  }
  for (const [x, y] of [[542, 505], [777, 513], [527, 633], [121, 600]] as const) {
    box(c, INK, x, y - 73, 22, 75);
    box(c, PAPER, x, y - 73, 22, 13);
    box(c, RED, x - 2, y - 60, 26, 17);
  }
  fill(c, INK, 'M658 592Q807 502 1087 504L984 590Q834 646 658 592Z');
  fill(c, SNOW, 'M664 581Q741 508 1056 497L1106 514L1000 563Q872 634 664 581Z');
  fill(c, BLUE, 'M685 579Q794 518 1035 509L1068 518Q878 614 685 579Z');
  fill(c, NIGHT, 'M743 566Q806 539 955 525L1001 531Q896 575 743 566Z');
  fill(c, PAPER, 'M809 547L828 543L874 574H847Z M913 531L929 530L956 550L940 554Z');
  stroke(c, '#753c27', 7, 'M610 535L932 560');
  fill(c, RED, 'M933 549L1018 555L1026 572L936 568Z');
  fill(c, INK, 'M0 604L169 551L197 570L271 578L298 610L353 611L421 640L572 683L610 720H0Z M882 714L963 678L993 669L1017 636L1065 607L1200 570V720Z');
  for (let i = 0; i < 24; i++) pine(c, r.range(1100, 1220), r.range(601, 745), r.range(65, 165), INK);
}

function clockStamp(c: Paint, x: number, y: number, radius: number, solved: boolean) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.23);
  c.scale(radius / 100, radius / 100);
  const ink = solved ? RED : '#86473d';
  c.globalAlpha = solved ? 0.98 : 0.56;
  for (const ring of [97, 90, 65]) {
    c.beginPath(); c.arc(0, 0, ring, 0, TAU);
    c.strokeStyle = ink; c.lineWidth = ring === 97 ? 5 : 3; c.stroke();
  }
  for (let i = 0; i < 12; i++) {
    c.rotate(TAU / 12);
    box(c, ink, -1.8, -62, 3.6, i % 3 ? 5 : 11);
  }
  disc(c, ink, 0, 0, 8);
  stroke(c, ink, 6, 'M-34 -19L0 0L39 -38' + (solved ? '' : ' M0 0L-4 56'));
  c.textAlign = 'center'; c.font = '700 17px Rajdhani,sans-serif'; c.fillStyle = ink;
  const letters = solved ? 'SOUTHBANK   •   MARKET   •   ' : '•   •   •   •   •   •   •   ';
  for (let i = 0; i < letters.length; i++) {
    c.save();
    c.rotate(i * TAU / letters.length - 0.9);
    c.fillText(letters[i]!, 0, -72);
    c.restore();
  }
  c.restore();
}

function opal(c: Paint, r: Rng, solved: boolean) {
  sky(c, '#907595', '#f9c5a6', 809, 358, '#ffc884', 122);
  fill(c, '#c87c76', 'M0 410L157 349L295 379L381 351L491 395L570 369L661 423L881 360L941 381L1100 333L1200 399V503H0Z');
  fill(c, '#766587', 'M0 431L251 385L429 458L516 407L622 458L690 439L818 458L1016 395L1220 467V542H0Z');
  // The spacing and rotation match the sketch in the brass scope.
  for (const [x, y, angle] of [[164, 306, 46], [584, 304, 71], [1027, 301, 54]] as const) {
    c.save(); c.translate(x, y);
    fill(c, SNOW, 'M-5 0L-13 246H14L5 0Z');
    fill(c, '#b8a1b0', 'M2 0L6 245H14L5 0Z');
    c.rotate(angle * Math.PI / 180);
    for (let k = 0; k < 3; k++) {
      fill(c, SNOW, 'M-2 -4Q-11 -51 -6 -71L0 -153L3 -155L7 -76L4 -4Z');
      fill(c, '#d36454', 'M-2 -130L0 -153L3 -155L5 -130Z');
      c.rotate(TAU / 3);
    }
    disc(c, PAPER, 0, 0, 15);
    disc(c, '#bd5a64', 0, 0, 7);
    c.restore();
  }
  fill(c, '#45627b', 'M0 503L162 496L286 520L470 491L664 521L852 508L999 493L1200 521V720H0Z');
  fill(c, '#496e7a', 'M0 592Q352 608 568 559Q942 506 1200 549V720H0Z');
  fill(c, GOLD, 'M158 531Q821 528 861 592Q865 626 641 662H564Q872 603 825 582Q727 543 158 531Z');
  for (let i = 0; i < 91; i++) {
    const x = r.range(-5, 1220);
    pine(c, x, 706 - 67 * Math.sin(x / 172), r.range(38, 173) * (x > 465 && x < 925 ? 0.42 : 1.3), NIGHT);
  }
  fill(c, NIGHT, 'M0 612L320 645L474 629L662 679L785 651L925 668L1200 620V720H0Z');
  clockStamp(c, 805, 264, 107, solved);
}


function harbour(c: Paint, r: Rng) {
  sky(c, '#07758a', '#ffdca0', 881, 250, '#ffb458', 189);
  fill(c, '#638688', 'M0 359L87 325L314 269L352 307L400 281L475 301L550 284L613 293L745 227L835 276L903 247L1020 307L1136 239L1200 280V530H0Z');
  fill(c, MINT, 'M407 290L611 295L746 227L813 265L738 246L700 267L707 252L610 316Z M976 336L1136 239L1200 281L1134 259L1104 292L1109 268Z');
  // Steel, cedar and copper along the inlet.
  for (let i = 0; i < 20; i++) {
    const x = i * 65 - r.range(0, 51), w = r.int(62, 96);
    const t = x < 400 ? r.int(256, 465) : x > 960 ? r.int(141, 396) : r.int(273, 451);
    const steel = i % 3 ? PINE : '#235268';
    box(c, steel, x + 10, t - 13, w - 30, 16);
    box(c, steel, x, t, w, 545 - t);
    box(c, i % 2 ? '#449ca0' : '#428397', x + w / 3, t, w * 2 / 3, 542 - t);
    for (let h = t + 6; h < 522; h += 17) {
      box(c, r.chance(0.27) ? GOLD : '#80c3bc', x + w / 3 + 3, h, w * 2 / 3 - 7, 7);
      if (r.chance(0.34)) box(c, PAPER, x + 6, h, 13, 6);
    }
    box(c, steel, x + w / 2, t, 3, 498 - t);
    box(c, '#ccf2d6', x + w * 0.93, t, 2, 498 - t);
  }
  for (let i = 0; i < 42; i++) disc(c, PINE, r.range(0, 1200), r.range(487, 546), r.range(22, 54));
  box(c, INK, 0, 524, 1200, 30);
  tide(c, r, 551, SEA, '#ed9952', 842);
  // The stepped clock and the timber market roofs.
  box(c, '#96342b', 730, 188, 151, 300);
  box(c, RED, 743, 213, 116, 226);
  for (let x = 748; x < 860; x += 23) box(c, NIGHT, x, 324, 16, 48);
  fill(c, INK, 'M703 201L806 82L911 201Z M724 309H890V322H724Z');
  fill(c, SEA, 'M705 192L807 81L851 190Z');
  stroke(c, GOLD, 5, 'M805 92V31L804 52L847 66');
  disc(c, GOLD, 805, 34, 8);
  box(c, GOLD, 715, 197, 185, 13);
  disc(c, INK, 804, 260, 52);
  disc(c, PAPER, 804, 260, 44);
  stroke(c, INK, 6, 'M785 247L804 260L828 236');
  disc(c, RED, 804, 260, 5);
  for (const [i, x] of [472, 907, 696].entries()) {
    c.save(); c.translate(x, 532);
    if (i === 2) c.scale(1.15, 1.2);
    box(c, RED, -119, -102, 237, 110);
    box(c, GOLD, -111, -102, 219, 76);
    for (let x = -105; x < 103; x += 27) box(c, i < 2 ? INK : PINE, x, -95, 15, 65);
    fill(c, INK, 'M-151 -91L0 -169L145 -91Z');
    stroke(c, i === 2 ? RED : '#f19043', 9, 'M-151 -92L0 -167L145 -92M-151 -80H145M-81 -86L0 -37L78 -86');
    fill(c, PAPER, 'M-56 -118L-19 -142L6 -130L20 -145L56 -118L20 -132L2 -119L-16 -131Z');
    c.restore();
  }
  gulls(c, 601, 160, NIGHT);
  // A little passenger launch in profile.
  fill(c, NIGHT, 'M46 578L438 566L397 640L98 644Z');
  fill(c, PAPER, 'M43 571L451 558L434 581L56 593Z M109 576V510H231V467H344L359 509H391L405 561Z');
  fill(c, RED, 'M44 590L436 575L422 591L53 606Z M220 467L215 453H349L353 464Z');
  for (let x = 118; x < 381; x += 36) box(c, PINE, x, 527, 28, 28);
  for (let x = 243; x < 337; x += 27) box(c, PINE, x, 474, 21, 28);
  stroke(c, PAPER, 5, 'M289 456V386M260 420H318M127 632L14 651H300M416 636L549 623');
  for (let i = 0; i < 14; i++) box(c, MINT, r.range(-50, 439), r.range(647, 701), r.range(20, 106), 4);
}

function summit(c: Paint, r: Rng) {
  sky(c, '#163756', '#7cbfc4', 912, 235, GOLD, 147);
  for (let i = 0; i < 48; i++) disc(c, SNOW, r.range(0, 1200), r.range(8, 289), r.range(0.5, 2.4));
  fill(c, '#46b2af', 'M-30 256Q442 173 645 125Q911 78 1136 0H930Q708 114 304 175Z');
  fill(c, '#92dbb0', 'M450 185Q943 79 1040 60L1170 0H1139Z');
  fill(c, '#5396a5', 'M0 408L121 279L223 350L415 211L541 285L671 220L779 305L963 348L1073 245L1200 357V720H0Z');
  fill(c, PAPER, 'M0 394L121 268L203 345L119 300L121 338L93 326Z M210 351L416 206L543 287L417 240L444 291L366 258L322 304L311 299Z M547 286L670 214L771 299L666 243L617 288L624 254Z M978 322L1071 233L1165 304L1067 268L1056 296L1049 282Z');
  fill(c, '#256880', 'M0 415L274 328L406 373L512 328L641 362L715 333L931 412L1120 346L1200 322V721H0Z');
  fill(c, '#134860', 'M0 485L225 418L373 476L475 451L597 466L700 415L972 486L1200 424V720H0Z');
  for (let i = 0; i < 70; i++) {
    const x = r.range(-10, 1210), h = r.int(44, 192);
    pine(c, x, 660 - 90 * Math.cos(x / 150), h, NIGHT);
  }
  // A suspended tram climbing into the last sunlight.
  stroke(c, INK, 5, 'M0 493L726 246M0 507L726 260M149 441V560M169 435V560M696 256L685 391M719 249L728 386M680 249L747 227M695 297L725 341M724 294L690 350');
  box(c, GOLD, 691, 233, 40, 15);
  c.save();
  c.translate(278, 399);
  stroke(c, GOLD, 5, 'M-25 6L31 -12M0 2L21 17L4 45');
  fill(c, INK, 'M-75 44L6 25L84 38L95 119L25 146L-62 129Z');
  fill(c, RED, 'M-70 51L18 65L26 140L-59 126Z M-70 40L10 30L85 39L13 52Z M32 106L89 89L89 117L36 140Z');
  fill(c, SNOW, 'M-61 61L10 73L14 103L-56 90Z M27 73L80 56L82 82L32 98Z');
  stroke(c, INK, 5, 'M-36 60L-30 99M-12 63L-6 105M53 59L58 101');
  c.restore();
  fill(c, NIGHT, 'M0 596L163 552L334 620L430 603L545 530L660 537L738 456L962 448L1120 513L1200 466V720H0Z');
  fill(c, '#438998', 'M527 576L672 512L758 467L824 485L796 537L665 555L616 623L671 557Z M823 532L894 504L964 480L910 507L860 568M943 632L1037 550L1089 542L1200 474L1168 540L1091 565L1068 602Z');
  fill(c, PAPER, 'M0 595L161 545L238 584L160 565L111 595L54 593Z M436 603L572 519L668 507L733 445L970 444L1041 474L945 463L857 477L828 455L733 473L667 533L576 540Z');
  // The bronze kestrel on its survey cairn.
  fill(c, '#985636', 'M802 438L819 376L890 357L1002 408L1010 444Z');
  fill(c, RED, 'M796 447L810 409L839 380L938 372L973 403L855 398L833 445Z');
  box(c, GOLD, 858, 401, 61, 31);
  fill(c, INK, 'M847 328L730 231L657 150L774 194L864 256L923 201L1107 96L1072 169L992 256L918 293L891 380L798 379L841 347Z');
  fill(c, '#c26c39', 'M846 318L751 232L684 172L777 205L863 270L933 211L1099 104L1012 215L925 267L876 333L906 328L887 355L815 369L853 325Z');
  fill(c, '#ffb852', 'M790 255L658 150L770 197L853 262L797 235L832 271Z M859 274L927 204L1100 103L1022 168L945 214L984 202L908 264Z M869 295L900 282L926 284L940 301L907 300L878 330Z');
  disc(c, INK, 913, 291, 4.5);
  stroke(c, GOLD, 3, 'M972 241L1054 169M934 263L1019 218M865 343L851 376');
}


const views = [eastElm, hollister, lake, opal, harbour, summit] as const;

function wornPaper(c: Paint, r: Rng) {
  // The flecks belong to the paper, in exactly the same places on a revisit.
  for (let i = 0; i < 11600; i++) {
    const x = r.next() * 1200, y = r.next() * 720;
    box(c, i % 4 ? '#1239481e' : '#ffedc84f', x, y, r.next() * 3.3 + 0.4, 1.5);
  }
  for (let i = 0; i < 129; i++) {
    const x = r.next() * 1200;
    box(c, PAPER, x, r.chance(0.5) ? 0 : 718, r.next() * 7, r.next() * 4);
    box(c, PAPER, r.chance(0.5) ? 0 : 1197, x * 0.6, r.next() * 5, r.next() * 9);
  }
}

/** 5:3 at any resolution, with the title in the game's bundled block type.
 * The fourth wheel turns into a postal clock once the sketch is lined up. */
export function paintLetter(c: Paint, index: number, solved: boolean): void {
  const card = CARDS[index]!;
  const r = new Rng(3901 + index * 77);
  c.save();
  c.scale(c.canvas.width / 1200, c.canvas.height / 720);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  views[index]!(c, r, solved);
  c.save();
  c.transform(1, -0.052, -0.045, 1, 50, 17);
  const dark = index === 0 || index === 2;
  const letters = dark ? INK : SNOW;
  c.fillStyle = letters;
  c.font = '700 26px Rajdhani, sans-serif';
  c.fillText(card.detail.split('').join(' '), 7, 46);
  c.font = '115px Anton, Impact, sans-serif';
  const title = card.place.toUpperCase();
  c.fillStyle = dark ? '#fbd79a' : '#143747';
  c.fillText(title, 7, 175, index === 5 ? 601 : 654);
  c.fillStyle = letters;
  c.fillText(title, 0, 168, index === 5 ? 601 : 654);
  c.restore();
  c.save();
  c.translate(1065, 649);
  c.rotate(-0.12);
  stroke(c, SNOW, 4, 'M-18 15L-2 -22M-12 5L16 -15M-6 0L6 15Q10 20 21 4Q36 -7 25 6Q10 23 31 12L37 3Q29 19 46 8L54 -1Q32 25 62 7M-35 24Q4 17 83 20');
  disc(c, SNOW, 55, -9, 3.2);
  c.restore();
  wornPaper(c, r);
  c.restore();
}

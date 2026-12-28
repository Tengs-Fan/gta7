// A six-colour screen print on the former shipwright's west wall. Pilot
// Rock and the two notches in the ridge continue the view across the strait.
export function kilnMural(c: CanvasRenderingContext2D): void {
  const navy = '#142f3e', green = '#187e7d', jade = '#54bfa8';
  const parchment = '#f2dbac', gold = '#efab48', red = '#d85438';
  const disc = (x: number, y: number, r: number, ink: string) => {
    c.fillStyle = ink;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  };
  const shape = (ink: string, path: string) => {
    c.fillStyle = ink;
    c.fill(new Path2D(path));
  };
  c.fillStyle = red;
  c.fillRect(0, 0, 1024, 224);
  for (let j = 0; j < 3; j++) disc(238, 98, [126, 107, 84][j]!, [gold, red, parchment][j]!);
  for (const [x, y, w] of [[0, 29, 152], [274, 50, 114], [310, 58, 164], [82, 66, 107], [656, 45, 204], [810, 27, 245]] as const) {
    c.fillStyle = gold;
    c.fillRect(x, y, w, 5);
  }
  shape(green, 'M0 27L47 51 73 47 92 62 119 59 185 90 236 91 296 82 360 64 390 71 465 38 496 46 557 16 579 27 603 24 673 64 720 66 779 79 851 68 920 73 1000 29 1024 38V139H0Z');
  shape(parchment, 'M495 47L556 16 589 32 565 26 559 32 539 26ZM579 28L603 24 649 51 602 34 598 39Z');
  shape(navy, 'M0 48L41 79 66 82 107 107 180 106 224 88 270 78 329 103 418 104 492 72 535 76 614 58 677 85 723 74 858 104 925 72 1024 55V151H0Z');
  for (const x of [16, 34, 60, 76, 123, 145, 170, 276, 295, 305, 320, 340, 354, 367, 378, 387, 971, 990, 1005]) {
    const y = (x < 100 ? 69 : x > 272 && x < 330 ? 85 : x > 900 ? 59 : 107) - 19 - 12 * Math.sin(x * 127);
    shape(navy, `M${x} ${y}l12 40h-6l7 13h-26l7-13h-6Z`);
  }
  // Lantern and gallery at the top of the headland.
  shape(navy, 'M215 97L224 43H246L252 88ZM218 39H252V47H218ZM221 24L235 12 249 24Z');
  shape(parchment, 'M222 47L230 47 225 82 217 88ZM235 28L155 43 156 31Z');
  for (const x of [223, 242]) {
    c.fillStyle = navy;
    c.fillRect(x, 23, 4, 16);
  }
  disc(235, 31, 4, gold);
  c.fillStyle = green;
  c.fillRect(0, 117, 1024, 107);
  for (let j = 0; j < 78; j++) {
    const x = 1024 * (0.5 + 0.5 * Math.sin(17 * j));
    c.fillStyle = x > 146 && x < 280 ? gold : jade;
    c.fillRect(x, 120 + (19 * j) % 94, 19 + j % 72, 3);
  }
  const orca = () => {
    shape(navy, 'M0 93C16 57 81 27 151 35Q184 7 211 3Q190 32 200 46C253 56 287 87 334 88Q350 62 393 76Q367 81 352 96Q366 116 384 114Q353 123 332 102C288 111 264 95 218 99Q189 105 191 132Q164 128 151 108C80 126 18 124 0 93Z');
    shape(parchment, 'M4 96Q62 87 101 93Q126 101 143 107Q44 131 4 96ZM86 64Q103 44 132 50Q115 72 86 64Z');
    shape(jade, 'M169 45Q195 43 210 56Q185 52 181 66ZM224 82Q245 73 274 92Q249 85 218 94Z');
    disc(67, 74, 2.6, parchment);
  };
  c.save();
  c.translate(407, 18);
  c.scale(1.43, 1.34);
  orca();
  c.restore();
  c.save();
  c.translate(244, 99);
  c.scale(0.82, 0.8);
  orca();
  c.restore();
  shape(jade, 'M0 166Q72 135 151 172Q222 192 286 171Q355 144 413 189Q450 210 531 191Q633 133 762 181Q802 203 915 175Q972 142 1024 151V224H0Z');
  shape(parchment, 'M0 167Q72 135 151 172Q222 192 286 171Q353 149 392 174Q340 158 287 180Q209 206 143 180Q76 154 0 179ZM589 168Q670 138 762 181Q806 205 915 175Q969 144 1024 151V166Q963 155 918 185Q805 216 754 189Q669 153 589 168Z');
  shape(navy, 'M0 199Q48 193 153 210Q198 218 314 198Q380 187 471 222Q646 158 759 210Q822 226 932 201Q993 176 1024 185V224H0Z');
  c.strokeStyle = parchment;
  c.lineWidth = 3;
  c.strokeRect(10, 10, 1004, 204);
}

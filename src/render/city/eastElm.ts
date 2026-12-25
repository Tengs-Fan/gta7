// East Elm: weathered shop shutters, hand-painted signs and the things set out along the wall.
// Three batches for both blocks. Even the blade signs share the shopfront atlas.
import * as THREE from "three";
import { Rng } from "../../core/rng";
import { CURB_H } from "../../world/constants";
import { type ElmFront } from "../../world/eastElm";
import { GeoBuilder, type RGB } from "../geo";
import { canvas, noise, toTexture } from "../textures/misc";
import type { CityView } from "./index";
import { tube } from "./parks";

const W = 768;
const H = 448;
const UV = [0, 0, 1, 0, 1, 1, 0, 1];
const rgb = (hex: number): RGB =>
  new THREE.Color(hex).toArray() as [number, number, number];
const steel = 0x555857;
const iron = 0x252728;
const colours = [
  0x327680, 0xb14f27, 0x244575, 0x546643, 0xa27536, 0x734940, 0x285466,
];

function artwork(fronts: ElmFront[]) {
  const rows = Math.ceil(fronts.length / 2);
  const [sheet, c] = canvas(W * 2 + 128, rows * H);
  const rand = new Rng(7169);
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const text = (
    t: string,
    x: number,
    y: number,
    size: number,
    width: number,
    color: string,
  ) => {
    c.fillStyle = color;
    c.font = "bold " + size + "px sans-serif";
    c.textAlign = "center";
    c.fillText(t, x, y, width);
  };
  for (const [i, f] of fronts.entries()) {
    const ink = "#" + f.ink.toString(16).padStart(6, "0");
    const kitchen = f.stands[0]![0] === "kitchen";
    c.save();
    c.translate((i % 2) * W, Math.floor(i / 2) * H);
    c.beginPath();
    c.rect(0, 0, W, H);
    c.clip();
    rect(0, 0, W, H, "#504c43");
    for (let y = 100; y < H; y += 9) {
      const shade = rand.int(84, 116);
      rect(0, y, W, 8, "rgb(" + [shade, shade + 5, shade + 3] + ")");
      rect(0, y, W, 1.6, "#333534");
      rect(0, y + 2, W, 1, "#b2a999");
    }
    if (f.blade === "HOTEL" || f.blade === "CLUB") {
      // A heron over the inlet on the hotel. A ringed planet on the club.
      const club = f.blade === "CLUB";
      rect(0, 104, W, H, club ? "#231f42" : "#32606a");
      for (let star = 0; star < 190; star++)
        rect(
          rand.int(0, W),
          rand.int(105, 315),
          rand.range(1, 5),
          3,
          "#ffe7b6",
        );
      c.fillStyle = club ? "#ce6460" : "#f4ad5f";
      c.beginPath();
      c.arc(431, 245, 118, 0, Math.PI * 2);
      c.fill();
      if (club) {
        c.strokeStyle = "#f6cf92";
        c.lineWidth = 18;
        c.beginPath();
        c.ellipse(431, 245, 245, 38, -0.33, 0, Math.PI);
        c.stroke();
      } else {
        c.fillStyle = "#19303e";
        c.fill(
          new Path2D(
            "M0 259 L151 155 242 260 294 222 394 301 550 240 592 266 740 151 768 185 V380 H0 Z",
          ),
        );
        for (let j = 0; j < 112; j++)
          rect(
            rand.int(0, W),
            rand.int(318, H),
            rand.range(10, 130),
            rand.range(2, 8),
            rand.pick(["#e7a261", "#539190", "#19303e"]),
          );
        c.fillStyle = "#f5e5c3";
        c.fill(
          new Path2D(
            "M160 304 L351 255 Q280 226 222 129 Q319 141 417 217 L542 142 462 242 Q506 239 510 212 Q525 188 555 202 L635 218 543 215 Q520 277 432 274 L366 270 Z",
          ),
        );
        c.fillStyle = "#19303e";
        c.fill(
          new Path2D(
            "M245 144 L365 208 290 182 Z M278 179 L387 229 321 211 Z M531 205 h7 v4 h-7 Z",
          ),
        );
      }
    } else if (f.stands[0]![0] === "market") {
      rect(0, 104, W, H, "#2b201b");
      for (let row = 0; row < 4; row++) {
        const y = 184 + 82 * row;
        for (let x = 22; x < 725; x += 17) {
          const h = rand.int(34, 70);
          rect(
            x,
            y - h,
            15,
            h,
            rand.pick(["#533e34", "#37484e", "#985444", "#ad9c70", "#836351"]),
          );
          rect(x + 1, y - h + 6, 13, 3, "#efcb94");
          rect(x + 1, y - 9, 13, 2, "#947759");
        }
        rect(0, y, W, 9, "#846147");
      }
      for (const x of [20, 245, 502, 732]) rect(x, 104, 16, H, "#4e3627");
      rect(283, 171, 198, 91, "#eacf9b");
      text(f.tag, 382, 234, 53, 172, "#54211d");
    } else if (f.blade === "ROOMS") {
      for (let x = 0; x < W; x += 128) {
        rect(x, 104, 124, H, rand.pick(["#997545", "#826146", "#a98a60"]));
        for (let j = 0; j < 70; j++)
          rect(
            x + rand.range(2, 120),
            rand.range(104, H),
            2,
            rand.range(10, 115),
            "#48280e37",
          );
        for (const y of [121, 391])
          for (const dx of [8, 116]) rect(x + dx, y, 5, 5, "#3d3122");
      }
      rect(271, 145, 225, 115, "#f0deae");
      text("NO ENTRY", 384, 195, 41, 204, "#982516");
      text("CITY OF SAINT-AZUR", 384, 234, 19, 209, "#2f281f");
    } else {
      // A painted throw-up follows the folds of the shutter.
      c.save();
      c.translate(W * 0.49, 360);
      c.transform(1, -0.09, -0.18, 1, 0, 0);
      c.lineJoin = "round";
      c.textAlign = "center";
      c.font = "900 176px sans-serif";
      for (const [n, colour] of [
        [33, "#bd9562"],
        [25, "#17171e"],
        [9, ink],
      ] as const) {
        c.lineWidth = n;
        c.strokeStyle = colour;
        c.strokeText(f.tag, 0, 0, 483);
      }
      c.fillStyle = ["#c8cbb8", "#e4a970", "#80bbbd"][i % 3]!;
      c.fillText(f.tag, 0, 0, 483);
      c.restore();
    }
    if (f.stands[0]![0] !== "market" && f.blade !== "ROOMS") {
      for (let y = 104; y < H; y += 9) rect(0, y, W, 2, "#1e211f68");
    }
    for (let j = rand.int(0, 6); j < 10; j++) {
      c.save();
      c.translate(
        j % 2 ? rand.int(25, 112) : rand.int(642, 722),
        rand.int(162, 365),
      );
      c.rotate(rand.range(-0.22, 0.22));
      rect(-30, -37, 60, 79, ["#e2d6b8", "#b9b4a0", "#cf704c"][j % 3]!);
      text(
        ["LIVE", "MISSING", "RENT", "EAST"][j % 4]!,
        0,
        -18,
        16,
        54,
        "#302b27",
      );
      rect(-22, -12, 44, 26, ink);
      text("555  " + rand.int(1000, 9999), 0, 29, 11, 53, "#272526");
      c.restore();
    }
    if (kitchen) {
      rect(0, 95, W, H, "#2e514c");
      rect(93, 134, 582, 217, "#36261d");
      for (let r = 0; r < 3; r++) {
        rect(100, 187 + r * 60, 568, 7, "#a77145");
        for (let a = 0; a < 20; a++) {
          const h = rand.int(18, 42);
          rect(
            115 + a * 27,
            187 + r * 60 - h,
            20,
            h,
            rand.pick(["#b36c44", "#d7c699", "#79958b"]),
          );
        }
      }
      rect(96, 136, 574, 14, "#fff2b0");
      rect(225, 191, 318, 113, "#192d28");
      text("HOT SOUP", 384, 244, 48, 275, "#ffdf90");
      text("BREAD  +  COFFEE    /    FREE", 384, 284, 22, 280, "#f3ebdf");
    }
    rect(0, 0, W, 103, ink);
    for (const y of [7, 95]) rect(10, y, W - 20, 3, "#dbbf81");
    text(f.name, W / 2, 77, 73, W - 54, "#f6dca6");
    for (let j = 0; j < 450; j++)
      rect(
        rand.int(0, W),
        rand.int(0, H),
        rand.range(0.4, 4),
        rand.range(3, 106),
        "#36201220",
      );
    for (let j = 0; j < 65; j++)
      rect(0, H - j, W, 1, "rgba(18,15,10," + (65 - j) * 0.009 + ")");
    c.restore();
    if (f.blade) {
      c.save();
      c.translate(W * 2, Math.floor(i / 2) * H);
      rect(0, 0, 128, H, ink);
      c.lineWidth = 4;
      c.strokeStyle = "#ffbf69";
      c.strokeRect(7, 6, 114, H - 12);
      const chars = [...f.blade, "↓"];
      chars.forEach((ch, j) =>
        text(ch, 64, 59 + (j * 382) / chars.length, 62, 102, "#fff2c3"),
      );
      c.restore();
    }
  }
  noise(c, sheet.width, sheet.height, rand, 40, 1);
  return toTexture(sheet, true, false);
}

export function buildEastElm(city: CityView): void {
  const fronts = [...city.world.eastElm.values()];
  if (!fronts.length) return;
  const atlas = artwork(fronts);
  const g = new GeoBuilder(true);
  const walls = new GeoBuilder();
  const light = new GeoBuilder();
  const rng = new Rng(1824);
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    hex: number,
  ) =>
    g.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, {
      uv: { kind: "unit" },
      bottom: true,
      color: rgb(hex),
    });
  const uv = (x: number, y: number, w: number, h: number) => {
    const l = (x + 2) / atlas.image.width,
      r = (x + w - 2) / atlas.image.width;
    const b = 1 - (y + h - 2) / atlas.image.height,
      t = 1 - (y + 2) / atlas.image.height;
    return [l, b, r, b, r, t, l, t];
  };

  // A bowed fly, a turned-back flap and two hoops over a dark groundsheet.
  let fabric = 0;
  function tent(x: number) {
    const col = rgb(colours[fabric++ % colours.length]!);
    const line = rgb(0xb9b196);
    const crown = rng.range(0.88, 1.12);
    const lean = rng.range(-0.2, 0.2);
    box(x, 0, 0.81, 2.22, 0.12, 1.39, iron);
    const point = (j: number, k: number): [number, number, number] => {
      const a = (j / 12) * Math.PI;
      const e = Math.sin(a);
      const end = Math.abs(k - 3) / 3;
      return [
        x - 1.08 * Math.cos(a) * (1 - end * 0.16 * e) + lean * e,
        0.105 +
          e *
            (crown -
              0.19 * end * end -
              0.06 * Math.sin((k * Math.PI) / 2) ** 2),
        0.81 + (k - 3) * 0.225 * (1 - 0.42 * e),
      ];
    };
    for (let j = 0; j < 12; j++) {
      for (let k = 0; k < 6; k++) {
        const a = point(j, k),
          b = point(j + 1, k),
          c = point(j + 1, k + 1),
          d = point(j, k + 1);
        const r = rng.range(0.86, 1.06);
        const cloth: RGB = [col[0] * r, col[1] * r, col[2] * r];
        g.tri(...a, ...d, ...b, UV, cloth);
        g.tri(...b, ...d, ...c, UV, cloth);
        if (k === 1 || k === 5) tube(g, a, b, 0.017, 0.017, 4, line);
      }
      const a = point(j, 6),
        b = point(j + 1, 6);
      g.tri(
        x,
        0.115,
        1.43,
        ...b,
        ...a,
        UV,
        j >= 5 && j < 8 ? rgb(0x14171c) : col,
      );
      tube(g, a, b, 0.014, 0.014, 4, line);
    }
    for (const j of [5, 8])
      tube(g, [x, 0.13, 1.48], point(j, 6), 0.014, 0.014, 4, line);
    box(x - 0.7, 0.12, 1.36, 0.32, 0.21, 0.3, 0xb99460);
  }
  function cart(x: number) {
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        const a = x + s * 0.36;
        tube(
          g,
          [a, 0.09, 0.44 + t * 0.26 - 0.04],
          [a, 0.09, 0.44 + t * 0.26 + 0.04],
          0.087,
          0.087,
          8,
          rgb(iron),
        );
        box(a, 0.14, 0.44 + t * 0.26, 0.035, 0.75, 0.035, steel);
      }
      for (let i = 0; i < 10; i++)
        box(
          x - 0.425 + i * 0.095,
          0.45,
          0.44 + s * 0.3,
          0.018,
          0.42,
          0.018,
          steel,
        );
    }
    for (const y of [0.19, 0.46, 0.65, 0.86]) {
      for (const s of [-1, 1]) {
        box(x, y, 0.44 + s * 0.3, 0.96, 0.022, 0.022, steel);
        box(x + s * 0.47, y, 0.44, 0.025, 0.022, 0.62, steel);
      }
    }
    box(x - 0.48, 0.9, 0.44, 0.07, 0.065, 0.67, 0x992b20);
    for (let i = 0; i < 3; i++)
      box(
        x + (i - 1) * 0.28,
        0.47,
        0.43,
        0.265,
        rng.range(0.4, 0.68),
        0.48,
        rng.pick([0x9d815b, 0x3b4844, 0x655b53]),
      );
  }
  function counter(x: number, kitchen: boolean) {
    const w = kitchen ? 3.6 : 2.65;
    box(x, 0, 0.53, w - 0.1, 0.83, 0.68, 0x473d30);
    box(x, 0.8, 0.53, w, 0.075, 0.81, 0xc1a877);
    if (kitchen) {
      for (const side of [-1, 1]) {
        tube(
          g,
          [x + side, 0.88, 0.51],
          [x + side, 1.26, 0.51],
          0.22,
          0.22,
          12,
          rgb(steel),
        );
        tube(
          g,
          [x + side, 1.26, 0.51],
          [x + side, 1.3, 0.51],
          0.237,
          0.2,
          14,
          rgb(0x909594),
        );
        box(x + side, 1.3, 0.51, 0.1, 0.045, 0.046, iron);
        for (const offset of [-0.24, 0.24])
          box(x + side + offset, 1.18, 0.51, 0.14, 0.034, 0.078, iron);
        for (let j = 0; j < 5; j++)
          box(
            x + side * 0.54,
            0.88 + j * 0.037,
            0.63,
            0.25,
            0.03,
            0.22,
            0xddd6bf,
          );
      }
    } else {
      for (let j = 0; j < 30; j++)
        box(
          x - 1.16 + j * 0.08,
          0.88,
          0.54,
          0.072,
          rng.range(0.18, 0.35),
          0.39,
          rng.pick(colours),
        );
    }
  }

  for (const [i, f] of fronts.entries()) {
    const w = f.width / 2;
    const u = (i % 2) * W,
      v = Math.floor(i / 2) * H;
    const y = 3.47;
    const fascia = 104;
    const kitchen = f.stands[0]![0] === "kitchen";
    const sheet = kitchen ? light : walls;
    sheet.quad(
      -w,
      0,
      0.045,
      w,
      0,
      0.045,
      w,
      y,
      0.045,
      -w,
      y,
      0.045,
      uv(u, v + fascia, W, H - fascia),
    );
    light.quad(
      -w,
      y,
      0.18,
      w,
      y,
      0.18,
      w,
      4.5,
      0.18,
      -w,
      4.5,
      0.18,
      uv(u, v, W, fascia),
    );
    box(0, 3.44, 0.09, f.width, 1.06, 0.16, iron);
    for (const s of [-1, 1]) {
      box(s * (w - 0.08), 0, 0.06, 0.16, y, 0.16, steel);
      box(0, 3.44 + (s + 1) * 0.51, 0.16, f.width, 0.06, 0.14, 0x998369);
    }
    if (f.blade) {
      const x = w - 0.48;
      for (const a of [4.85, 8.9]) box(x, a, 1.17, 0.14, 0.12, 2.34, iron);
      box(x, 4.7, 1.53, 0.38, 4.53, 1.53, iron);
      for (const s of [-1, 1]) {
        const a = x + s * 0.2,
          b = 1.53 + s * 0.72,
          d = 1.53 - s * 0.72;
        light.quad(
          a,
          4.8,
          b,
          a,
          4.8,
          d,
          a,
          9.14,
          d,
          a,
          9.14,
          b,
          uv(2 * W, v, 128, H),
        );
      }
    }
    if (kitchen || f.stands[0]![0] === "market") {
      const d = 1.72,
        edge = w - 0.28;
      for (let k = 0; k < 15; k++) {
        const a = edge * ((2 * k) / 15 - 1),
          b = edge * ((2 * (k + 1)) / 15 - 1);
        const col = rgb(k % 2 ? 0xd7c6a2 : f.ink);
        g.quad(a, 2.85, d, b, 2.85, d, b, 3.44, 0.11, a, 3.44, 0.11, UV, col);
        g.quad(a, 2.63, d, b, 2.63, d, b, 2.85, d, a, 2.85, d, UV, col);
      }
      city.overhangs.addOnWall(
        -edge,
        0,
        1,
        0,
        0,
        2 * edge,
        d,
        2.63 + CURB_H,
        f.frame,
      );
      for (const s of [-1, 1])
        tube(
          g,
          [s * edge, 2.55, 0.1],
          [s * edge, 2.82, d],
          0.032,
          0.032,
          5,
          rgb(steel),
        );
    }
    for (const [kind, x] of f.stands) {
      if (kind === "tent") tent(x);
      else if (kind === "cart") cart(x);
      else if (kind === "bed") {
        box(x, 0, 0.54, 1.9, 0.14, 0.72, 0x565654);
        box(x - 0.2, 0.14, 0.54, 1.41, 0.16, 0.7, 0x875744);
        box(x + 0.7, 0.14, 0.54, 0.4, 0.14, 0.59, 0xa59c83);
      } else counter(x, kind === "kitchen");
    }
    for (let k = 0; k < 14; k++) {
      const x = rng.range(-w + 0.2, w - 0.2),
        z = rng.range(0.75, 2.95);
      if (k % 4 === 0)
        tube(
          g,
          [x, 0, z],
          [x, 0.13, z],
          0.034,
          0.045,
          6,
          rgb(k % 8 ? 0x7a4634 : 0xe8decc),
        );
      else
        box(
          x,
          0.004,
          z,
          rng.range(0.08, 0.22),
          0.006,
          rng.range(0.04, 0.17),
          rng.pick([0x92897e, 0xd3c6ab, 0xa0978a]),
        );
    }
    for (const layer of [g, walls, light]) layer.stand(f.frame);
  }
  const solid = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const wall = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.92 });
  const signs = new THREE.MeshStandardMaterial({
    map: atlas,
    emissiveMap: atlas,
    emissive: 0xffffff,
    emissiveIntensity: 0.62,
    roughness: 0.65,
  });
  city.kitTextures.push(atlas);
  city.materials.signs.push(signs);
  city.add(g.build().translate(0, CURB_H, 0), solid, {
    name: "elm-pavement",
    shadow: true,
    split: false,
  });
  city.add(walls.build().translate(0, CURB_H, 0), wall, {
    name: "elm-shutters",
  });
  city.add(light.build().translate(0, CURB_H, 0), signs, { name: "elm-signs" });
}

// Shared by the printed map, radar and signs over interaction points.

/** Fills the path `trace` draws white on a black outline, as the letters are drawn. */
function whiteShape(ctx: CanvasRenderingContext2D, trace: () => void): void {
  ctx.beginPath();
  trace();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

/** Strokes the lines `trace` draws `w` px wide in white on a black outline. */
function whiteLines(ctx: CanvasRenderingContext2D, w: number, trace: () => void): void {
  ctx.beginPath();
  trace();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = w + 2.5;
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = w;
  ctx.stroke();
}

/**
 * Icons drawn on a blip in place of a letter, centred on it, for a blip drawn at `s` px in colour `color`: where a
 * letter would mean two things (H, G, C, D) or not much (B), a picture of the place.
 */
export const BLIP_ICONS: Record<string, (ctx: CanvasRenderingContext2D, s: number, color: string) => void> = {
  pump: (ctx, s) => {
    whiteLines(ctx, 0.1 * s, () => {
      ctx.moveTo(0.12 * s, 0);
      ctx.lineTo(0.26 * s, 0.02 * s);
      ctx.lineTo(0.26 * s, 0.21 * s);
      ctx.bezierCurveTo(0.26 * s, 0.39 * s, 0.46 * s, 0.38 * s, 0.46 * s, 0.2 * s);
      ctx.lineTo(0.46 * s, -0.16 * s);
      ctx.lineTo(0.31 * s, -0.34 * s);
    });
    whiteShape(ctx, () => ctx.rect(-0.36 * s, -0.4 * s, 0.51 * s, 0.82 * s));
    ctx.fillStyle = '#172428';
    ctx.fillRect(-0.285 * s, -0.31 * s, 0.36 * s, 0.22 * s);
    whiteLines(ctx, 0.08 * s, () => {
      ctx.moveTo(-0.43 * s, 0.38 * s);
      ctx.lineTo(0.19 * s, 0.38 * s);
    });
  },
  letter: (ctx, s) => {
    whiteShape(ctx, () => ctx.rect(-0.45 * s, -0.31 * s, 0.9 * s, 0.62 * s));
    ctx.strokeStyle = '#231818';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-0.43 * s, -0.29 * s);
    ctx.lineTo(0, 0.03 * s);
    ctx.lineTo(0.43 * s, -0.29 * s);
    ctx.stroke();
  },
  // The safehouse: a house with its door.
  house: (ctx, s, color) => {
    whiteShape(ctx, () => {
      ctx.moveTo(0, -0.46 * s);
      ctx.lineTo(0.44 * s, -0.04 * s);
      ctx.lineTo(0.3 * s, -0.04 * s);
      ctx.lineTo(0.3 * s, 0.36 * s);
      ctx.lineTo(-0.3 * s, 0.36 * s);
      ctx.lineTo(-0.3 * s, -0.04 * s);
      ctx.lineTo(-0.44 * s, -0.04 * s);
      ctx.closePath();
    });
    ctx.fillStyle = color;
    ctx.fillRect(-0.08 * s, 0.08 * s, 0.16 * s, 0.28 * s);
  },
  // His truck, side on: the cab, and the low bed behind it.
  truck: (ctx, s) => {
    whiteShape(ctx, () => {
      ctx.moveTo(-0.5 * s, 0.2 * s);
      ctx.lineTo(-0.5 * s, -0.04 * s);
      ctx.lineTo(-0.02 * s, -0.04 * s);
      ctx.lineTo(-0.02 * s, -0.3 * s);
      ctx.lineTo(0.2 * s, -0.3 * s);
      ctx.lineTo(0.32 * s, -0.04 * s);
      ctx.lineTo(0.5 * s, 0.0);
      ctx.lineTo(0.5 * s, 0.2 * s);
      ctx.closePath();
    });
    ctx.fillStyle = '#101010';
    for (const x of [-0.28, 0.28]) {
      ctx.beginPath();
      ctx.arc(x * s, 0.22 * s, 0.12 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  // The safehouse garage: the car it keeps, side on, plain enough to read at the radar's 14 px.
  garage: (ctx, s) => {
    whiteShape(ctx, () => {
      ctx.moveTo(-0.48 * s, 0.2 * s);
      ctx.lineTo(-0.48 * s, 0.0);
      ctx.lineTo(-0.3 * s, -0.04 * s);
      ctx.lineTo(-0.16 * s, -0.26 * s);
      ctx.lineTo(0.14 * s, -0.26 * s);
      ctx.lineTo(0.28 * s, -0.04 * s);
      ctx.lineTo(0.48 * s, 0.0);
      ctx.lineTo(0.48 * s, 0.2 * s);
      ctx.closePath();
    });
    ctx.fillStyle = '#101010';
    for (const x of [-0.26, 0.26]) {
      ctx.beginPath();
      ctx.arc(x * s, 0.22 * s, 0.12 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  // Azur Customs: a spanner, its open jaw to the top right.
  wrench: (ctx, s) => {
    whiteLines(ctx, 0.15 * s, () => {
      ctx.moveTo(-0.3 * s, 0.3 * s);
      ctx.lineTo(0.06 * s, -0.06 * s);
    });
    whiteLines(ctx, 0.13 * s, () => ctx.arc(0.15 * s, -0.15 * s, 0.17 * s, -Math.PI / 4 + 0.95, -Math.PI / 4 - 0.95 + Math.PI * 2));
  },
  // A corner shop: a drink with its straw.
  cup: (ctx, s) => {
    whiteShape(ctx, () => {
      ctx.moveTo(-0.28 * s, -0.16 * s);
      ctx.lineTo(0.28 * s, -0.16 * s);
      ctx.lineTo(0.18 * s, 0.42 * s);
      ctx.lineTo(-0.18 * s, 0.42 * s);
      ctx.closePath();
    });
    whiteLines(ctx, 0.09 * s, () => {
      ctx.moveTo(0, -0.18 * s);
      ctx.lineTo(0.12 * s, -0.46 * s);
    });
  },
  // A liquor store: a bottle.
  bottle: (ctx, s) =>
    whiteShape(ctx, () => {
      ctx.moveTo(-0.07 * s, -0.46 * s);
      ctx.lineTo(0.07 * s, -0.46 * s);
      ctx.lineTo(0.07 * s, -0.2 * s);
      ctx.lineTo(0.18 * s, -0.04 * s);
      ctx.lineTo(0.18 * s, 0.44 * s);
      ctx.lineTo(-0.18 * s, 0.44 * s);
      ctx.lineTo(-0.18 * s, -0.04 * s);
      ctx.lineTo(-0.07 * s, -0.2 * s);
      ctx.closePath();
    }),
  // A diner: a fork and a knife.
  fork: (ctx, s) =>
    whiteLines(ctx, 0.09 * s, () => {
      ctx.moveTo(-0.16 * s, 0.42 * s);
      ctx.lineTo(-0.16 * s, -0.12 * s);
      ctx.moveTo(-0.28 * s, -0.42 * s);
      ctx.lineTo(-0.28 * s, -0.12 * s);
      ctx.lineTo(-0.04 * s, -0.12 * s);
      ctx.lineTo(-0.04 * s, -0.42 * s);
      ctx.moveTo(0.2 * s, 0.42 * s);
      ctx.lineTo(0.2 * s, -0.42 * s);
    }),
  // A bar: a glass with a handle.
  pint: (ctx, s) => {
    whiteShape(ctx, () => ctx.rect(-0.3 * s, -0.38 * s, 0.42 * s, 0.78 * s));
    whiteLines(ctx, 0.09 * s, () => {
      ctx.moveTo(0.12 * s, -0.18 * s);
      ctx.lineTo(0.34 * s, -0.18 * s);
      ctx.lineTo(0.34 * s, 0.2 * s);
      ctx.lineTo(0.12 * s, 0.2 * s);
    });
  },
  // A clothes shop: a shirt.
  shirt: (ctx, s) =>
    whiteShape(ctx, () => {
      ctx.moveTo(-0.14 * s, -0.36 * s);
      ctx.lineTo(0, -0.26 * s);
      ctx.lineTo(0.14 * s, -0.36 * s);
      ctx.lineTo(0.46 * s, -0.14 * s);
      ctx.lineTo(0.34 * s, 0.06 * s);
      ctx.lineTo(0.22 * s, 0);
      ctx.lineTo(0.22 * s, 0.4 * s);
      ctx.lineTo(-0.22 * s, 0.4 * s);
      ctx.lineTo(-0.22 * s, 0);
      ctx.lineTo(-0.34 * s, 0.06 * s);
      ctx.lineTo(-0.46 * s, -0.14 * s);
      ctx.closePath();
    }),
  // The Pier Arcade: a dollar sign, its bar through the S drawn long so that it never reads as the Spray Shack's S.
  $: (ctx, s) => {
    ctx.font = `700 ${Math.round(s * 0.95)}px Rajdhani, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.strokeText('S', 0, s * 0.05);
    ctx.beginPath();
    ctx.moveTo(0, -0.5 * s);
    ctx.lineTo(0, 0.56 * s);
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText('S', 0, s * 0.05);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  },
  // The Hill Climb: two peaks.
  peak: (ctx, s) =>
    whiteShape(ctx, () => {
      ctx.moveTo(-0.46 * s, 0.3 * s);
      ctx.lineTo(-0.1 * s, -0.38 * s);
      ctx.lineTo(0.08 * s, -0.04 * s);
      ctx.lineTo(0.2 * s, -0.2 * s);
      ctx.lineTo(0.46 * s, 0.3 * s);
      ctx.closePath();
    }),
  lookoutTower: (ctx, s) => {
    whiteLines(ctx, s * 0.1, () => {
      ctx.moveTo(0, -0.5 * s);
      ctx.lineTo(0, -0.26 * s);
    });
    whiteShape(ctx, () => {
      ctx.moveTo(-0.32 * s, -0.31 * s);
      ctx.lineTo(0.32 * s, -0.31 * s);
      ctx.lineTo(0.42 * s, -0.16 * s);
      ctx.lineTo(0.12 * s, 0.01 * s);
      ctx.lineTo(0.17 * s, 0.46 * s);
      ctx.lineTo(-0.17 * s, 0.46 * s);
      ctx.lineTo(-0.12 * s, 0.01 * s);
      ctx.lineTo(-0.42 * s, -0.16 * s);
      ctx.closePath();
    });
    ctx.fillStyle = '#16242c';
    ctx.fillRect(-0.275 * s, -0.21 * s, 0.55 * s, 0.085 * s);
  },
  cable: (ctx, s) =>
    whiteShape(ctx, () => {
      ctx.moveTo(-0.42 * s, -0.18 * s);
      ctx.lineTo(0.41 * s, -0.47 * s);
      ctx.lineTo(0.41 * s, -0.38 * s);
      ctx.lineTo(0.05 * s, -0.25 * s);
      ctx.lineTo(0.05 * s, -0.14 * s);
      ctx.lineTo(0.34 * s, -0.14 * s);
      ctx.lineTo(0.34 * s, 0.26 * s);
      ctx.lineTo(0.23 * s, 0.36 * s);
      ctx.lineTo(-0.23 * s, 0.36 * s);
      ctx.lineTo(-0.34 * s, 0.26 * s);
      ctx.lineTo(-0.34 * s, -0.14 * s);
      ctx.lineTo(-0.05 * s, -0.14 * s);
      ctx.lineTo(-0.05 * s, -0.22 * s);
      ctx.lineTo(-0.42 * s, -0.09 * s);
      ctx.closePath();
      for (const x of [-0.26, 0.03]) ctx.rect(x * s, 0.13 * s, 0.23 * s, -0.19 * s);
    }),
  ferry: (ctx, s) => {
    whiteShape(ctx, () => {
      ctx.rect(-0.12 * s, -0.43 * s, 0.24 * s, 0.15 * s);
      ctx.rect(-0.32 * s, -0.29 * s, 0.64 * s, 0.36 * s);
      ctx.rect(-0.21 * s, -0.08 * s, 0.42 * s, -0.105 * s);
    });
    whiteShape(ctx, () => {
      ctx.moveTo(0, -0.035 * s);
      ctx.lineTo(0.44 * s, 0.09 * s);
      ctx.lineTo(0.27 * s, 0.37 * s);
      ctx.lineTo(0, 0.43 * s);
      ctx.lineTo(-0.27 * s, 0.37 * s);
      ctx.lineTo(-0.44 * s, 0.09 * s);
      ctx.closePath();
    });
    ctx.fillStyle = '#000';
    ctx.fillRect(-0.04 * s, 0, 0.08 * s, 0.34 * s);
  },
  plane: (ctx, s) =>
    whiteShape(ctx, () => {
      ctx.moveTo(0, -0.46 * s);
      for (const d of [1, -1]) {
        const side = [[0.082, -0.36], [0.09, -0.18], [0.44, 0], [0.44, 0.1], [0.08, 0.02], [0.055, 0.26], [0.19, 0.37], [0.19, 0.43], [0, 0.39]];
        if (d < 0) side.reverse();
        for (const [x, z] of side) ctx.lineTo(d * s * x, s * z);
      }
      ctx.closePath();
    }),
  // Cedar Harbour's speedboat berth.
  anchor: (ctx, s) =>
    whiteLines(ctx, s * 0.115, () => {
      ctx.arc(0, -0.32 * s, 0.11 * s, 0, Math.PI * 2);
      ctx.moveTo(0, -0.21 * s);
      ctx.lineTo(0, 0.37 * s);
      ctx.moveTo(-0.2 * s, -0.09 * s);
      ctx.lineTo(0.2 * s, -0.09 * s);
      ctx.moveTo(-0.36 * s, 0.08 * s);
      ctx.quadraticCurveTo(0, 0.65 * s, 0.36 * s, 0.08 * s);
    }),
  // The Gull Regatta: a sailing boat.
  sail: (ctx, s) =>
    whiteShape(ctx, () => {
      ctx.moveTo(0.02 * s, -0.46 * s);
      ctx.lineTo(0.02 * s, 0.14 * s);
      ctx.lineTo(-0.34 * s, 0.14 * s);
      ctx.closePath();
      ctx.moveTo(0.1 * s, -0.3 * s);
      ctx.lineTo(0.36 * s, 0.14 * s);
      ctx.lineTo(0.1 * s, 0.14 * s);
      ctx.closePath();
      ctx.moveTo(-0.42 * s, 0.2 * s);
      ctx.lineTo(0.42 * s, 0.2 * s);
      ctx.lineTo(0.28 * s, 0.38 * s);
      ctx.lineTo(-0.28 * s, 0.38 * s);
      ctx.closePath();
    }),
  // The Seawall Sprint: the chequered flag painted at the line.
  flag: (ctx, s) => {
    whiteLines(ctx, s * 0.09, () => {
      ctx.moveTo(-0.29 * s, 0.4 * s);
      ctx.lineTo(-0.29 * s, -0.37 * s);
    });
    const u = 0.17 * s;
    const x = -0.29 * s;
    const y = -0.38 * s;
    whiteShape(ctx, () => ctx.rect(x, y, 4 * u, 3 * u));
    ctx.fillStyle = '#000';
    for (let i = 0; i < 4; i++) for (let j = i % 2; j < 3; j += 2) ctx.fillRect(x + i * u, y + j * u, u, u);
  },
  // The Gravel Gulch scramble: a dirt bike.
  bike: (ctx, s) =>
    whiteLines(ctx, Math.max(1.4, 0.09 * s), () => {
      ctx.moveTo(-0.1 * s, 0.17 * s);
      ctx.arc(-0.26 * s, 0.17 * s, 0.16 * s, 0, Math.PI * 2);
      ctx.moveTo(0.42 * s, 0.17 * s);
      ctx.arc(0.26 * s, 0.17 * s, 0.16 * s, 0, Math.PI * 2);
      ctx.moveTo(-0.26 * s, 0.17 * s);
      ctx.lineTo(-0.04 * s, -0.08 * s);
      ctx.lineTo(0.16 * s, -0.08 * s);
      ctx.lineTo(0.26 * s, 0.17 * s);
      ctx.moveTo(0.16 * s, -0.08 * s);
      ctx.lineTo(0.12 * s, -0.32 * s);
      ctx.moveTo(-0.18 * s, -0.12 * s);
      ctx.lineTo(0.02 * s, -0.12 * s);
    }),
  // A hidden package: the square tied up with string.
  parcel: (ctx, s) => {
    ctx.strokeStyle = '#7a5418';
    ctx.lineWidth = Math.max(1.5, 0.12 * s);
    ctx.beginPath();
    ctx.moveTo(0, -0.5 * s);
    ctx.lineTo(0, 0.5 * s);
    ctx.moveTo(-0.5 * s, 0);
    ctx.lineTo(0.5 * s, 0);
    ctx.stroke();
  },
};

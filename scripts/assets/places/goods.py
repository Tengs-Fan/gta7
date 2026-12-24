# goods.py <outdir> [models dir]: draws the shops' goods: every packet, can wrap, bottle label, cover and poster, laid out on one sheet
# (goods.png) with where each lies (goods.json: name -> [x, y, w, h] in pixels). All of it is drawn here; the makers are this city's own.
import json, math, os, random, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import numpy as np

OUT = sys.argv[1]
MODELS = sys.argv[2] if len(sys.argv) > 2 else None
S = 2048
K = 2  # drawn this many times larger
sheet = Image.new('RGB', (S, S), (128, 128, 128))
cells = {}
FONTS = {}

def fc(name):
    if name not in FONTS:
        FONTS[name] = os.popen(f"fc-match -f '%{{file}}|%{{index}}' '{name}'").read().split('|')
    return FONTS[name]

def font(name, px):
    f, i = fc(name)
    return ImageFont.truetype(f, max(6, int(px)), index=int(i) if int(i) < 65536 else 0)

HEAVY = 'Open Sans:style=ExtraBold'; COND = 'Open Sans Condensed:style=ExtraBold,Condensed ExtraBold'; BOLD = 'Open Sans:bold'; TEXT = 'Open Sans'; SERIF = 'C059:bold'; SLAB = 'Linux Biolinum O:bold'; SCRIPT = 'Z003'; NARROW = 'Nimbus Sans Narrow:bold'

def hexc(h): return ((h >> 16) & 255, (h >> 8) & 255, h & 255)
def mixc(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
def shade(c, k): return tuple(max(0, min(255, int(v * k))) for v in c)

class Art:
    def __init__(self, w, h, bg):
        self.w, self.h = w * K, h * K
        self.im = Image.new('RGB', (self.w, self.h), bg)
        self.d = ImageDraw.Draw(self.im)
    def grad(self, a, b, y0=0, y1=1):
        y0, y1 = int(y0 * self.h), int(y1 * self.h)
        for y in range(y0, y1): self.d.line([(0, y), (self.w, y)], fill=mixc(a, b, (y - y0) / max(1, y1 - y0)))
    def rect(self, x0, y0, x1, y1, c, r=0):
        b = [x0 * self.w, y0 * self.h, x1 * self.w, y1 * self.h]
        self.d.rounded_rectangle(b, r * self.w, fill=c) if r else self.d.rectangle(b, fill=c)
    def ell(self, x, y, rx, ry, c, line=None, lw=0):
        self.d.ellipse([(x - rx) * self.w, (y * self.h - ry * self.w), (x + rx) * self.w, (y * self.h + ry * self.w)], fill=c, outline=line, width=int(lw * self.w))
    def text(self, s, x, y, size, c, f=HEAVY, fit=0.9, edge=None, ew=0, turn=0, anchor='mm'):
        px = size * self.h
        ft = font(f, px)
        w = self.d.textlength(s, font=ft)
        if w > fit * self.w: ft = font(f, px * fit * self.w / w)
        if turn:
            t = Image.new('L', (self.w, self.h), 0); td = ImageDraw.Draw(t); e = Image.new('L', (self.w, self.h), 0)
            td.text((x * self.w, y * self.h), s, font=ft, fill=255, anchor=anchor)
            if edge: ImageDraw.Draw(e).text((x * self.w, y * self.h), s, font=ft, fill=255, anchor=anchor, stroke_width=int(ew * self.w), stroke_fill=255)
            rot = lambda m: m.rotate(turn, center=(x * self.w, y * self.h), resample=Image.BICUBIC)
            if edge: self.im.paste(edge, mask=rot(e))
            self.im.paste(c, mask=rot(t)); return
        self.d.text((x * self.w, y * self.h), s, font=ft, fill=c, anchor=anchor, stroke_width=int(ew * self.w) if edge else 0, stroke_fill=edge)
    def small(self, x0, y0, x1, n, c, seed=1, lh=0.022):
        r = random.Random(seed)
        for k in range(n):
            y = y0 + k * lh * 1.5; x = x0
            while x < x1 - 0.02:
                w = min(r.uniform(.02, .09), x1 - x); self.rect(x, y, x + w, y + lh * .55, c); x += w + .015
    def bars(self, x, y, w, h):
        self.rect(x, y, x + w, y + h, (240, 240, 236)); r = random.Random(3); u = x + .01
        while u < x + w - .012:
            b = r.choice([.004, .008, .011]); self.rect(u, y + h * .08, u + b, y + h * .82, (20, 20, 20)); u += b + r.choice([.005, .008])
    def blob(self, x, y, r, c, seed=0, n=18, kind='chips'):
        """A heap of food in the middle of a packet."""
        g = random.Random(seed); m = Image.new('RGBA', self.im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(m)
        for k in range(n):
            a = g.uniform(0, 6.28); q = r * math.sqrt(g.random()); cx = (x + q * math.cos(a)) * self.w; cy = y * self.h + q * math.sin(a) * .72 * self.w
            if kind == 'chips':
                w = r * self.w * g.uniform(.32, .5); h = w * g.uniform(.55, .85); t = shade(c, g.uniform(.78, 1.16))
                p = Image.new('RGBA', (int(w * 2.4), int(w * 2.4)), (0, 0, 0, 0)); pd = ImageDraw.Draw(p); o = w * 1.2
                pd.ellipse([o - w, o - h + w * .1, o + w, o + h + w * .1], fill=shade(t, .55) + (255,)); pd.ellipse([o - w, o - h, o + w, o + h], fill=t + (255,)); pd.ellipse([o - w * .7, o - h * .62, o + w * .5, o + h * .3], fill=shade(t, 1.1) + (255,))
                p = p.rotate(g.uniform(0, 360), resample=Image.BICUBIC); m.alpha_composite(p, (max(0, int(cx - o)), max(0, int(cy - o))))
            elif kind == 'balls':
                w = r * self.w * g.uniform(.2, .3); t = shade(c, g.uniform(.85, 1.1))
                d.ellipse([cx - w, cy - w, cx + w, cy + w], fill=shade(t, .6) + (255,)); d.ellipse([cx - w * .95, cy - w, cx + w * .85, cy + w * .8], fill=t + (255,)); d.ellipse([cx - w * .5, cy - w * .6, cx, cy - w * .1], fill=shade(t, 1.35) + (255,))
            else:
                w = r * self.w * g.uniform(.5, .8); a2 = g.uniform(-.7, .7); t = shade(c, g.uniform(.8, 1.15))
                d.line([cx - w * math.cos(a2), cy - w * math.sin(a2), cx + w * math.cos(a2), cy + w * math.sin(a2)], fill=shade(t, .6) + (255,), width=int(r * self.w * .16)); d.line([cx - w * math.cos(a2), cy - w * math.sin(a2) - 2, cx + w * math.cos(a2), cy + w * math.sin(a2) - 2], fill=t + (255,), width=int(r * self.w * .1))
        sh = Image.new('L', self.im.size, 0); sh.paste(120, mask=m.getchannel('A')); sh = sh.filter(ImageFilter.GaussianBlur(self.w * .02))
        self.im.paste((0, 0, 0), (0, int(self.w * .015)), sh); self.im.paste(m, (0, 0), m); self.d = ImageDraw.Draw(self.im)
    def swoosh(self, y, amp, th, c, phase=0.0):
        top = [(x / 40 * self.w, (y + amp * math.sin(x / 40 * math.pi * 1.4 + phase)) * self.h) for x in range(41)]
        bot = [(x / 40 * self.w, (y + th * (1 + .5 * math.sin(x / 13)) + amp * math.sin(x / 40 * math.pi * 1.4 + phase)) * self.h) for x in range(40, -1, -1)]
        self.d.polygon(top + bot, fill=c)
    def done(self, soft=.35):
        a = np.asarray(self.im.resize((self.w // K, self.h // K), Image.LANCZOS)).astype(np.float32)
        # Print is a little grey, and no two sheets quite even.
        g = a.mean(axis=2, keepdims=True); a = g + (a - g) * .9; a = 12 + a * .92
        n = np.random.default_rng(len(cells)).normal(0, 2.2, a.shape[:2])[..., None]
        return Image.fromarray(np.clip(a + n, 0, 255).astype(np.uint8))

def place(name, im, x, y):
    sheet.paste(im, (x, y)); cells[name] = [x, y, im.width, im.height]

random.seed(5)
W, D = (250, 248, 240), (24, 24, 28)
# --- packets, 160 x 224 -------------------------------------------------------------------------------------------------
BOX = [
    ('MAYFLY', 'corn flakes', 0xf2b632, 0xb3241c, 'chips', 0xe0a040), ('GOLDEN ACRE', 'honey oats', 0xc9812a, 0x5a2c12, 'balls', 0xd8a050), ('Ringo Loops', 'fruit cereal', 0x2f62b8, 0xf0d23c, 'balls', 0xd85a5a), ('COASTLINE', 'sea salt crackers', 0x17456e, 0xe8e2d0, 'chips', 0xd9b070),
    ('Nonna Pia', 'spaghetti no. 5', 0x1f4d9a, 0xc62a22, 'sticks', 0xe6c26a), ('Nonna Pia', 'penne rigate', 0x1b6b3c, 0xc62a22, 'sticks', 0xe6c26a), ('BRIGHT', 'laundry powder', 0xe4572e, 0x1d4fa0, None, 0), ('SUDZ', 'dish tablets', 0x2aa6b8, 0xf4e04d, None, 0),
    ('HOLLISTER', 'pancake mix', 0xa5281f, 0xf3e6c4, 'chips', 0xd9a35a), ('Dr. Bramble', 'fibre bran', 0x7a5230, 0xe9dcc0, 'chips', 0xa87a4a), ('Old Pier', 'fish fingers', 0x0f5f8a, 0xf08a24, 'sticks', 0xd99a4a), ('CLOUD', 'tissues', 0xbfd8e4, 0x4a7fa5, None, 0),
    ('Minty', 'toothpaste', 0xeaf4f2, 0x1c8f7a, None, 0), ('MAGNOLIA', 'black tea', 0x203a2c, 0xc9a24a, None, 0), ('Choco Tide', 'cookies', 0x3b2015, 0xf0c05a, 'balls', 0x7a4a2a), ('SALTINES', 'original', 0xd9d2c0, 0xb3241c, 'chips', 0xe0c890),
    ('Rizo', 'long grain rice', 0xd94f1e, 0xf6e9cc, None, 0), ('MAC & CUD', 'cheese dinner', 0x1f3f9a, 0xf4a51c, 'sticks', 0xf0a83a), ('Bran Bros', 'granola bars', 0x4f7a34, 0xf2ead2, 'balls', 0xb8874a), ('PUP', 'dog biscuits', 0x8a2f2a, 0xf0d9a8, 'balls', 0xb87a42),
]
def box(i, spec):
    name, sub, a, b, kind, food = spec; a, b = hexc(a), hexc(b); art = Art(160, 224, a); r = random.Random(i); lay = i % 4
    art.grad(shade(a, 1.12), shade(a, .82))
    light = sum(a) > 420; ink = b if light else W
    if lay == 0: art.swoosh(.5, .05, .5, b, i); art.text(name, .5, .17, .17, ink, HEAVY, .88, shade(a, .45) if not light else None, .012); fy = .62
    elif lay == 1: art.rect(0, 0, 1, .3, b); art.text(name, .5, .15, .16, a if sum(b) > 380 else W, COND, .9); fy = .6
    elif lay == 2: art.ell(.5, .28, .43, .3, b); art.text(name, .5, .28, .15, W if sum(b) < 400 else a, SERIF, .74); fy = .68
    else: art.text(name, .5, .2, .17, ink, SLAB, .9, shade(a, .5) if not light else None, .01); art.rect(0, .34, 1, .37, b); fy = .63
    if kind: art.ell(.5, fy, .4, .3, shade(W, .97)); art.blob(.5, fy, .3, hexc(food), i, 26, kind)
    else:
        art.ell(.5, fy, .3, .3, shade(b, 1.05)); art.ell(.5, fy, .24, .24, shade(a, 1.2)); art.text(name[0], .5, fy, .2, W, SERIF)
    art.rect(.06, .85, .94, .935, shade(a, .55)); art.text(sub.upper(), .5, .891, .058, W, BOLD, .8)
    art.text(f'NET WT {r.choice([12, 14, 16, 18])} OZ', .5, .965, .03, ink, TEXT)
    if r.random() < .4: art.ell(.82, .42, .13, .13, (240, 208, 40)); art.text('NEW', .82, .42, .05, (170, 30, 20), HEAVY, .2, turn=12)
    return art.done()
x = y = 0
for i, s in enumerate(BOX):
    place(f'box{i}', box(i, s), x, y); x += 160
    if x + 160 > S: x = 0; y += 224
# The backs' and sides' plain print, and cartons.
CARTON = [('Cud & Sons', 'whole milk', 0xf3f3ee, 0x1c5fb0), ('Cud & Sons', 'chocolate milk', 0x5a3420, 0xf3e6c8), ('SUNNY POINT', 'orange juice', 0xf08a1c, 0xfaf3df), ('SUNNY POINT', 'apple juice', 0x7fae3a, 0xfaf3df)]
for i, (n, s, a, b) in enumerate(CARTON):
    a, b = hexc(a), hexc(b); art = Art(160, 224, a); art.grad(shade(a, 1.05), shade(a, .88)); art.swoosh(.62, .04, .6, b, i * 2); art.rect(0, 0, 1, .05, shade(b, .9))
    art.text(n, .5, .2, .13, b, SCRIPT if i < 2 else HEAVY, .9); art.text(s.upper(), .5, .36, .07, shade(b, .8), BOLD, .8); art.ell(.5, .55, .2, .2, shade(a, .9) if i > 1 else b); art.ell(.44, .51, .07, .07, W); art.text('1 QT', .5, .93, .05, a, BOLD)
    if x + 160 > S: x = 0; y += 224
    place(f'carton{i}', art.done(), x, y); x += 160
y += 224; x = 0
# --- bags, 170 x 208 ----------------------------------------------------------------------------------------------------
BAG = [("Tidewater", 'classic salted', 0xe8c23a, 0xb3241c, 0xf0d070), ("Tidewater", 'salt & vinegar', 0x2b7bbd, 0xf4f0e0, 0xf0d890), ("Tidewater", 'barbecue', 0x7a1f14, 0xf0a028, 0xd87a3a), ("Tidewater", 'sour cream', 0x2f7a48, 0xf4f0e0, 0xf0e0a0), ('EL SOL', 'corn chips', 0xd8421c, 0xf4d23c, 0xe8b040), ('EL SOL', 'chili lime', 0x4a8a24, 0xf4d23c, 0xd8a040),
       ('PUFFIN', 'cheese puffs', 0xf08a18, 0x203a7a, 0xf09a30), ('KNOTS', 'pretzels', 0x3a2f6a, 0xf0e2c0, 0xa8622a), ('NUTTER', 'peanuts', 0x15324a, 0xe8b83a, 0xc88a4a), ('Popz', 'butter popcorn', 0xc22a2a, 0xfaf4e2, 0xf4e6b0), ('GUMMI', 'sour worms', 0x6a2a8a, 0xa8e03a, 0xe05a7a), ('Bean St.', 'dark roast', 0x241812, 0xc89a5a, 0x4a2c1a)]
for i, (n, s, a, b, food) in enumerate(BAG):
    a, b = hexc(a), hexc(b); art = Art(170, 208, a); art.grad(shade(a, 1.15), shade(a, .8)); art.swoosh(.56, .04, .7, shade(a, .72), i); art.blob(.5, .73, .32, hexc(food), i + 40, 30, 'chips' if i < 7 else 'balls')
    art.text(n, .5, .27, .2, b, [SCRIPT, HEAVY, COND][i % 3] if i > 3 else SERIF, .84, shade(a, .4), .012, turn=5 if i % 2 else 0); art.rect(.12, .42, .88, .5, b, .02); art.text(s.upper(), .5, .46, .055, shade(a, .7), BOLD, .7)
    im = art.done()
    # Foil: soft folds, darker at the edges, crimped at the ends.
    p = np.asarray(im).astype(np.float32); h, w = p.shape[:2]; yy, xx = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]; g = random.Random(i); f = np.ones((h, w))
    for _ in range(9):
        cx, cy, an, wd = g.uniform(0, 1), g.uniform(0, 1), g.uniform(-.9, .9), g.uniform(.02, .06); q = (xx - cx) * math.cos(an) + (yy - cy) * math.sin(an); f += g.uniform(-.16, .2) * np.exp(-(q / wd) ** 2) * np.exp(-((yy - cy) / .35) ** 2)
    f *= .62 + .42 * np.sin(np.pi * np.clip(xx, .02, .98)) ** .5; f = np.where((yy < .055) | (yy > .945), f * (.82 + .16 * np.sin(xx * 150)), f)
    place(f'bag{i}', Image.fromarray(np.clip(p * f[..., None] + 26 * np.clip(f - 1.05, 0, 1)[..., None] * 3, 0, 255).astype(np.uint8)), x, y); x += 170
y += 208; x = 0
# --- cans' and bottles' wraps: the design twice round -------------------------------------------------------------------
CAN = [('AZURA', 'cola', 0xb01818, W), ('AZURA', 'zero', 0x1a1a1c, (214, 40, 34)), ('Lemonade', 'san azura', 0xf0d43a, (30, 100, 50)), ('ORANGE', 'fizz', 0xf07818, W), ('GRAPE', 'fizz', 0x5a2a8a, W), ('VOLT', 'energy', 0x101418, (150, 230, 40)), ('Palm Bay', 'lager', 0xe6dcc0, (24, 74, 110)), ('Red Tide', 'ale', 0x6a1a18, (236, 200, 120)),
       ('NONNA PIA', 'tomatoes', 0xb8201c, W), ('CUD & SONS', 'condensed', 0x1c4a8a, W), ('BIG BEAN', 'baked beans', 0x1d7a7a, (250, 220, 120)), ('SWEET CORN', 'golden acre', 0x2f7a30, (250, 220, 60)), ('TUNA', 'old pier', 0x1b5a9a, W), ('SOUP', 'chicken noodle', 0xc82a20, (250, 240, 220)), ('PEACHES', 'in syrup', 0xf0b070, (140, 50, 20)), ('PUP', 'beef dinner', 0x6a4a1a, (250, 230, 180))]
for i, (n, s, a, ink) in enumerate(CAN):
    a = hexc(a); art = Art(256, 136, a); art.grad(shade(a, 1.06), shade(a, .9))
    for h in (0, .5):
        if i % 3 == 0: art.d.polygon([((h + .02) * art.w, .95 * art.h), ((h + .3) * art.w, .02 * art.h), ((h + .4) * art.w, .02 * art.h), ((h + .12) * art.w, .95 * art.h)], fill=shade(a, .72))
        elif i % 3 == 1: art.rect(h, .62, h + .5, .7, ink)
        else: art.ell(h + .25, .45, .17, .17, shade(a, .75))
        art.text(n, h + .25, .42, .26, ink, [SCRIPT, COND, HEAVY][i % 3] if i < 8 else SERIF, .42, shade(a, .4) if i % 2 == 0 and sum(a) < 520 else None, .004); art.text(s, h + .25, .8, .12, ink, BOLD, .36)
    place(f'can{i}', art.done(), x, y); x += 256
    if x >= S: x = 0; y += 136
LABEL = [('CLEAR CREEK', 'spring water', 0xdfeef6, (20, 80, 150)), ('AZURA', 'cola', 0xb01818, W), ('Iced Tea', 'peach', 0xf4e2c0, (150, 70, 20)), ('SPORT', 'blue ice', 0x1a50c0, W), ('Bodega Red', 'merlot 2021', 0xf2ecdc, (110, 20, 30)), ('CASA LOMA', 'chardonnay', 0xf4f0dc, (90, 110, 40)), ('OLD PIER', 'bourbon', 0x1a1612, (214, 170, 90)), ('KRAKOW', 'vodka', 0xe8eef2, (160, 20, 30)),
         ('Captain Sal', 'spiced rum', 0xc8782a, (40, 20, 12)), ('TIBURON', 'tequila', 0x1b6b5a, (240, 210, 110)), ('Palm Bay', 'lager', 0xe6dcc0, (24, 74, 110)), ('Red Tide', 'ale', 0x6a1a18, (236, 200, 120)), ('LONDON DRY', 'gin', 0x2a6a4a, (240, 236, 214)), ('KETCHUP', 'golden acre', 0xb8201c, W), ('MUSTARD', 'golden acre', 0xf0c428, (120, 40, 20)), ('BRIGHT', 'cleaner', 0x2a9a5a, W)]
for i, (n, s, a, ink) in enumerate(LABEL):
    a = hexc(a); art = Art(256, 112, a)
    for h in (0, .5):
        art.rect(h + .015, .05, h + .485, .95, shade(a, .93)); art.rect(h + .025, .08, h + .475, .92, a); art.text(n, h + .25, .4, .3, ink, [SERIF, HEAVY, SCRIPT, SLAB][i % 4], .4); art.rect(h + .08, .6, h + .42, .62, ink); art.text(s, h + .25, .76, .16, ink, SERIF if i in (4, 5, 6) else BOLD, .34)
    place(f'label{i}', art.done(), x, y); x += 256
    if x >= S: x = 0; y += 112
# --- sweets, 160 x 56 -----------------------------------------------------------------------------------------------------
BAR = [('CRUNCHO', 0xc8201c, 0xf4d23c), ('NUTTER', 0x15324a, 0xe8b83a), ('Moo Bar', 0x5a3420, 0xf3e6c8), ('MINT', 0x1c7a5a, 0xf0f4ec), ('Tide', 0x1c5fb0, 0xf4f0e0), ('CARAMEL', 0xb87a2a, 0x3a1c0c), ('GUM', 0x8ad0c0, 0x1a4a6a), ('SOUR', 0x9ad03a, 0x5a1a7a), ('Choco Tide', 0x3b2015, 0xf0c05a), ('BERRY', 0xb02a6a, 0xf8e0ec), ('Wafer', 0xe8d8b0, 0xa02a20), ('ZING', 0xf07818, 0x20204a)]
for i, (n, a, b) in enumerate(BAR):
    a, b = hexc(a), hexc(b); art = Art(160, 56, a); art.grad(shade(a, 1.3), shade(a, .75)); art.text(n, .5, .48, .6, b, [HEAVY, SCRIPT, COND][i % 3], .8, shade(a, .4), .01); art.rect(0, 0, .035, 1, shade(a, .6)); art.rect(.965, 0, 1, 1, shade(a, .6)); place(f'bar{i}', art.done(), x, y); x += 160
y += 56; x = 0
# --- cigarettes in their rack, 512 x 256 ----------------------------------------------------------------------------------
art = Art(512, 256, (34, 34, 38)); r = random.Random(9); names = ['MARLOW', 'Kestrel', 'LUCKY 9', 'AZURA', 'Pall Bay', 'CAMEO', 'NORTH', 'Silk', 'DUNE', 'Regent']; cols = [0xc02020, 0xf0ece0, 0x1c3f7a, 0xd8b04a, 0x1c6a4a, 0xe8e8ea, 0x6a1a2a, 0x9ab8c8, 0x202022, 0xd87a28]
for j in range(4):
    art.rect(0, j * .25 + .225, 1, j * .25 + .25, (150, 152, 156))
    for i in range(16):
        k = (i // 2 + j * 3) % 10; c = hexc(cols[k]); u, v = i / 16, j * .25; art.rect(u + .004, v + .03, u + .0585, v + .222, shade(c, .92)); art.rect(u + .004, v + .03, u + .0585, v + .085, shade(c, .7) if sum(c) > 300 else (200, 170, 90)); art.text(names[k], u + .031, v + .13, .045, D if sum(c) > 420 else W, SERIF, .048); art.rect(u + .01, v + .18, u + .052, v + .2, W if sum(c) < 420 else D)
place('cigs', art.done(), x, y); x += 512
# --- magazines, newspapers 128 x 172 -------------------------------------------------------------------------------------
MAG = [('VISTA', 0x2a5a8a, 'The coast issue'), ('GEAR', 0x8a1a1a, 'Faster than ever'), ('Home & Bay', 0xc8b088, '40 small kitchens'), ('RING', 0x1a1a1e, 'Fight night'), ('POP!', 0xd83a8a, 'Who wore it?'), ('ANGLER', 0x2a6a4a, 'Big ones')]
for i, (n, a, t) in enumerate(MAG):
    a = hexc(a); art = Art(128, 172, a); art.grad(shade(a, 1.4), shade(a, .6), .15); skin = hexc(random.Random(i).choice([0xd8a47f, 0x8d5524, 0xf1c27d])); art.ell(.55, .95, .42, .5, shade(a, .45)); art.ell(.55, .52, .17, .21, skin); art.ell(.55, .4, .19, .13, (40, 26, 18)); art.text(n, .5, .13, .2, W, [SERIF, COND, SCRIPT][i % 3], .92, shade(a, .4), .012); art.text(t, .3, .72, .06, W, BOLD, .5); art.small(.06, .78, .4, 3, W, i); place(f'mag{i}', art.done(), x, y); x += 128
for i, head in enumerate(['MAYOR DENIES IT', 'HEAT WAVE HOLDS']):
    art = Art(128, 172, (228, 224, 212)); art.text('THE SAN AZURA POST' if i == 0 else 'Bay Courier', .5, .07, .09, D, SERIF, .94); art.rect(.04, .13, .96, .135, D); art.text(head, .5, .2, .11, D, COND, .92); art.rect(.05, .28, .6, .56, (110, 112, 112)); art.rect(.05, .45, .6, .56, (70, 72, 74)); art.small(.64, .28, .95, 10, (90, 88, 84), i + 5, .018); art.small(.05, .6, .47, 13, (90, 88, 84), i + 6, .018); art.small(.52, .6, .95, 13, (90, 88, 84), i + 7, .018); place(f'paper{i}', art.done(), x, y); x += 128
# The shelf edge's price tickets, 512 x 24 and lids.
art = Art(512, 24, (216, 214, 206)); r = random.Random(4)
for i in range(16): u = i / 16; c = (250, 236, 90) if r.random() < .25 else (250, 250, 246); art.rect(u + .006, .08, u + .055, .92, c); art.text(f'{r.randint(1, 9)}.{r.choice([29, 49, 79, 99])}', u + .035, .5, .7, D, BOLD, .034); art.rect(u + .009, .2, u + .02, .8, (120, 120, 120))
place('tickets', art.done(), x, y); 
art = Art(64, 64, (150, 152, 155)); art.ell(.5, .5, .47, .47, (196, 198, 200)); art.ell(.5, .5, .4, .4, (170, 172, 175)); art.ell(.5, .42, .12, .08, (210, 212, 214)); place('lid', art.done(), x, y + 28)
art = Art(64, 64, (255, 255, 255)); im = art.done(); place('plain', Image.new('RGB', (64, 64), (255, 255, 255)), x + 68, y + 28)
# Print on a packet's side.
art = Art(96, 128, (236, 232, 222)); art.small(.08, .08, .92, 16, (120, 116, 110), 3); art.rect(.08, .62, .92, .64, (90, 90, 90)); art.bars(.2, .72, .6, .2); place('side', art.done(), x + 136, y + 28)
y += 256; x = 0
# --- posters, 256 x 344 --------------------------------------------------------------------------------------------------
def poster(name, w, h, bg, lines, extra=None):
    art = Art(w, h, hexc(bg)); art.grad(shade(hexc(bg), 1.15), shade(hexc(bg), .78))
    if extra: extra(art)
    for s, px, py, size, c, f, fit in lines: art.text(s, px, py, size, hexc(c), f, fit, shade(hexc(bg), .45), .008)
    return art.done()
def cola(a): a.ell(.5, .56, .4, .4, (214, 34, 30)); a.rect(.38, .34, .62, .8, (120, 18, 16), .06); a.rect(.4, .34, .47, .8, (220, 70, 64), .03); a.rect(.36, .32, .64, .355, (200, 202, 204), .02)
def coffee(a): a.ell(.5, .76, .36, .1, (30, 20, 14)); a.d.polygon([(.28 * a.w, .45 * a.h), (.72 * a.w, .45 * a.h), (.64 * a.w, .78 * a.h), (.36 * a.w, .78 * a.h)], fill=(238, 232, 220)); a.ell(.5, .45, .22, .05, (70, 40, 22)); [a.d.arc([(.36 + k * .1) * a.w, .24 * a.h, (.46 + k * .1) * a.w, .42 * a.h], 90 if k % 2 else 270, 270 if k % 2 else 90, fill=(210, 190, 170), width=6) for k in range(3)]
def sandwich(a): [a.ell(.5, .58 + k * .045, .34, .07, c) for k, c in enumerate([(206, 150, 80), (110, 160, 60), (200, 60, 50), (240, 206, 90), (190, 120, 110), (196, 140, 74)][::-1])]; a.ell(.5, .5, .34, .12, (216, 160, 90)); a.ell(.44, .47, .16, .04, (232, 186, 120))
P = [('posterCola', 0x7a1010, [('AZURA', .5, .14, .16, 0xffffff, SCRIPT, .9), ('ICE COLD', .5, .9, .1, 0xf4e4b0, COND, .8)], cola), ('posterCoffee', 0x3a2416, [('HOT', .5, .1, .12, 0xf0d9a8, SERIF, .8), ('COFFEE', .5, .2, .14, 0xf0d9a8, SERIF, .9), ('$2', .8, .9, .13, 0xf4d23c, HEAVY, .4)], coffee),
     ('posterDeli', 0x1e4a30, [('Fresh', .5, .12, .16, 0xf4ecd8, SCRIPT, .9), ('SANDWICHES', .5, .27, .1, 0xf2c94c, COND, .9), ('made to order', .5, .9, .06, 0xf4ecd8, TEXT, .8)], sandwich)]
for n, bg, l, e in P: place(n, poster(n, 256, 344, bg, l, e), x, y); x += 256
art = Art(256, 344, (238, 236, 228)); art.text('LOTTO', .5, .12, .16, (200, 30, 30), HEAVY, .9); art.text('$14 MILLION', .5, .3, .11, (30, 60, 140), COND, .92)
for k, c in enumerate([(220, 40, 40), (240, 180, 30), (40, 110, 200), (40, 150, 80), (130, 60, 160)]): art.ell(.14 + k * .18, .5, .085, .085, c); art.ell(.14 + k * .18, .5, .05, .05, W); art.text(str(7 + k * 8), .14 + k * .18, .5, .05, D, BOLD, .1)
art.small(.1, .66, .9, 6, (120, 116, 110), 8); art.rect(.2, .87, .8, .95, (200, 30, 30), .03); art.text('PLAY HERE', .5, .91, .05, W, BOLD, .5); place('posterLotto', art.done(), x, y); x += 256
art = Art(256, 160, (28, 30, 32)); art.text('WE CARD', .5, .28, .26, (240, 200, 40), HEAVY, .86); art.text('UNDER 40? HAVE YOUR ID READY', .5, .56, .1, W, BOLD, .9); art.small(.12, .74, .88, 2, (150, 150, 150), 4, .05); place('signCard', art.done(), x, y)
art = Art(256, 160, (244, 242, 236)); art.rect(.02, .03, .98, .97, (30, 90, 60)); art.rect(.035, .055, .965, .945, (244, 242, 236)); art.text('NO REFUNDS', .5, .3, .2, (30, 90, 60), COND, .86); art.text('without a receipt', .5, .55, .12, D, SCRIPT, .8); art.text('or with one', .5, .75, .12, D, SCRIPT, .8); place('signRefund', art.done(), x, y + 164); x += 256
# The till's and the coffee machine's faces, 344 square (the till's own scan where its model is at hand).
if MODELS:
    found = [os.path.join(r, f) for r, _, fs in os.walk(os.path.join(MODELS, 'CashRegister_01')) for f in fs if 'diff' in f.lower()]
    im = Image.open(found[0]).convert('RGB').resize((340, 340), Image.LANCZOS)
    place('till', im, x, y)
x += 344
art = Art(256, 344, (44, 46, 48)); art.grad((74, 76, 78), (34, 35, 37)); art.rect(.06, .04, .94, .3, (24, 25, 26), .02); art.text('Bean St.', .5, .12, .1, (232, 200, 150), SCRIPT, .8); art.text('FRESH COFFEE', .5, .22, .045, W, BOLD, .7)
for k in range(3): u = .2 + k * .3; art.rect(u - .1, .34, u + .1, .44, (60, 62, 64), .02); art.ell(u, .39, .035, .035, [(200, 60, 40), (220, 160, 50), (70, 150, 80)][k]); art.rect(u - .03, .5, u + .03, .56, (150, 152, 154)); art.rect(u - .12, .56, u + .12, .82, (16, 16, 17))
art.rect(.05, .84, .95, .9, (120, 122, 124)); art.rect(.05, .9, .95, .97, (60, 62, 64)); place('coffee', art.done(), x, y); x += 256
# --- boards over the shelves, 512 x 64; a cash machine, a menu ------------------------------------------------------------
y += 348; x = 0
for i, (n, t, a, c, f) in enumerate([('boardDrinks', 'COLD DRINKS', 0x123a6a, W, COND), ('boardCoffee', 'Coffee & rolls', 0x3a2416, (240, 217, 168), SCRIPT), ('boardWine', 'WINE & SPIRITS', 0x4a1420, (236, 210, 150), SERIF), ('boardGuns', 'BANG BANG GUNS', 0x181818, (255, 138, 31), HEAVY)]):
    art = Art(512, 60, hexc(a)); art.grad(shade(hexc(a), 1.2), shade(hexc(a), .8)); art.rect(0, .04, 1, .09, shade(hexc(a), 1.6)); art.rect(0, .91, 1, .96, shade(hexc(a), 1.6)); art.text(t, .5, .5, .62, c, f, .8); place(n, art.done(), x if i < 2 else x - 1024, y if i < 2 else y + 60); x += 512
x = 1028
art = Art(120, 200, (58, 62, 68)); art.rect(.08, .03, .92, .16, (24, 90, 160)); art.text('CASH', .5, .095, .09, W, HEAVY, .7); art.rect(.14, .2, .86, .48, (14, 16, 18)); art.rect(.17, .215, .83, .465, (40, 90, 130)); art.text('INSERT CARD', .5, .3, .03, W, BOLD, .6); art.small(.24, .36, .76, 2, (150, 190, 220), 3); art.rect(.14, .54, .86, .56, (20, 20, 22))
for k in range(12): art.rect(.2 + (k % 3) * .14, .62 + (k // 3) * .055, .31 + (k % 3) * .14, .655 + (k // 3) * .055, (170, 172, 176))
art.rect(.2, .9, .8, .94, (14, 14, 15)); place('atm', art.done(), x, y); x += 124
art = Art(512, 200, (26, 28, 27)); art.rect(0, 0, 1, .03, (120, 84, 50)); art.rect(0, .97, 1, 1, (120, 84, 50)); art.text('MENU', .5, .13, .15, (240, 226, 190), SERIF, .4)
r = random.Random(12)
for k, (t, pr) in enumerate([('Eggs any way', '6'), ('Short stack', '7'), ('Cud burger', '9'), ('Club sandwich', '8'), ('Meat loaf', '10'), ('Catch of the day', '12'), ('Pie of the day', '4'), ('Coffee, endless', '2'), ('Milk shake', '5'), ('Soup and bread', '6')]):
    u = .06 + (k // 5) * .48; v = .3 + (k % 5) * .145; art.text(t, u, v, .095, (236, 232, 220), SCRIPT, .3, anchor='lm'); art.text('$' + pr, u + .4, v, .095, (242, 201, 76), BOLD, .06, anchor='rm'); [art.rect(u + .27 + q * .012, v + .03, u + .274 + q * .012, v + .037, (130, 130, 124)) for q in range(7)]
place('menu', art.done(), x, y); x += 516
# --- the gun shop's: cartridge boxes and a paper target, in what is left of the sheet ------------------------------------------
for i, (n, sub, a, b, f) in enumerate([('9 mm', '50 CARTRIDGES', 0x1f3a2a, 0xe8c04a, HEAVY), ('12 GAUGE', '25 SHELLS', 0x8a1c18, 0xf4ecd8, COND), ('5.56', '20 ROUNDS', 0x2a2c30, 0xff8a1f, HEAVY), ('.308 WIN', '20 ROUNDS', 0xc9a24a, 0x241c14, SLAB), ('.45 AUTO', '50 CARTRIDGES', 0x1c3f7a, 0xf4f0e4, HEAVY), ('BUCKSHOT', 'DOUBLE OUGHT', 0xd8d2c0, 0x7a1a14, COND)]):
    art = Art(120, 76, hexc(a)); art.grad(shade(hexc(a), 1.2), shade(hexc(a), .8)); art.rect(0, .74, 1, 1, hexc(b)); art.text(n, .5, .38, .36, hexc(b), f, .86); art.text(sub, .5, .87, .13, hexc(a), BOLD, .8); place(f'ammo{i}', art.done(), 1670 + (i % 3) * 124, 1814 + (i // 3) * 80)
art = Art(160, 240, (232, 224, 204)); INK = (28, 28, 30)
art.ell(.5, .2, .13, .11, INK); art.rect(.43, .28, .57, .36, INK); art.rect(.2, .34, .8, .98, INK, .12)
for k in range(5): art.ell(.5, .6, .26 - k * .05, .174 - k * .0335, [(232, 224, 204), INK][k % 2])
art.text('SECOND OPINIONS', .5, .03, .045, (150, 40, 30), BOLD, .8)
for u, v in ((.47, .57), (.55, .63), (.44, .66), (.6, .5), (.52, .19)): art.ell(u, v, .016, .011, (250, 248, 240))
place('target', art.done(), 1884, 1466)
# --- the bank's: its name, the way out, money, the doors of its safe boxes, notices and a screen, in the strips still free -----------------
GOLD = (222, 184, 104)
art = Art(1016, 72, (30, 24, 19)); art.grad((40, 32, 25), (23, 18, 14)); art.text('FIRST AZURA BANK', .5, .5, .66, GOLD, SERIF, .72); place('bankName', art.done(), 514, 1386)
for name, at in (('exit', (1922, 2)), ('exitRight', (1922, 62))):
    art = Art(124, 56, (26, 10, 9)); arrow = name != 'exit'; art.text('EXIT', .37 if arrow else .5, .5, .62, (255, 46, 30), HEAVY, .6 if arrow else .86)
    if arrow: art.d.polygon([(u * art.w, v * art.h) for u, v in ((.95, .5), (.83, .22), (.83, .41), (.71, .41), (.71, .59), (.83, .59), (.83, .78))], fill=(255, 46, 30))
    place(name, art.done(), *at)
art = Art(124, 54, (176, 192, 166)); art.rect(.02, .05, .98, .95, (92, 122, 96)); art.rect(.04, .1, .96, .9, (184, 200, 172)); art.ell(.3, .5, .11, .36, (98, 128, 102)); art.ell(.3, .46, .055, .19, (170, 186, 160)); art.text('100', .84, .26, .3, (74, 104, 80), SERIF, .18); art.text('100', .12, .76, .22, (74, 104, 80), SERIF, .12); art.rect(.48, 0, .66, 1, (226, 206, 120)); place('note', art.done(), 1922, 122)
art = Art(124, 40, (168, 184, 158)); r = random.Random(8); [art.rect(0, k / 20, 1, k / 20 + .02 + .02 * r.random(), shade((168, 184, 158), r.uniform(.62, .92))) for k in range(20)]; art.rect(.48, 0, .66, 1, (214, 194, 110)); place('noteEdge', art.done(), 1922, 180)
art = Art(124, 200, (120, 104, 72)); r = random.Random(5)
for j in range(8):
    for i in range(3):
        u, v = i / 3, j / 8; k = r.uniform(.9, 1.08); art.rect(u + .008, v + .005, u + .325, v + .12, shade((168, 146, 100), k)); art.rect(u + .02, v + .012, u + .313, v + .113, shade((150, 129, 88), k)); art.ell(u + .23, v + .062, .034, .021, (216, 198, 150)); art.ell(u + .23, v + .062, .014, .009, (52, 44, 30)); art.rect(u + .05, v + .035, u + .15, v + .06, (206, 188, 142)); art.text(str(101 + j * 3 + i), u + .1, v + .049, .017, (50, 40, 24), BOLD, .09)
place('boxes', art.done(), 1922, 224)
def notice(name, w, h, bg, ink, head, sub, at, big=.2):
    art = Art(w, h, hexc(bg)); art.grad(shade(hexc(bg), 1.12), shade(hexc(bg), .86)); art.text(head, .5, .24, big, hexc(ink), SERIF, .86); art.text(sub, .5, .5, big * .52, hexc(ink), TEXT, .86); art.small(.14, .68, .86, 3, shade(hexc(ink), .8), 3, .08); place(name, art.done(), *at)
notice('bankLoans', 250, 108, 0x173a5e, 0xf4ead0, 'Your first home', 'loans from 4.9 %', (2, 1937)); notice('bankSave', 250, 108, 0xe9e2d0, 0x5a2a1c, 'Save with us', 'since 1911', (256, 1937)); notice('bankWait', 250, 108, 0x2a2420, 0xe8d8ac, 'Please wait here', 'for the next free window', (510, 1937))
art = Art(120, 76, (18, 36, 58)); art.rect(0, 0, 1, .14, (44, 92, 140)); art.text('FIRST AZURA', .26, .07, .09, W, BOLD, .4); [art.rect(.06, .24 + k * .11, .06 + [.5, .7, .42, .62, .55, .3][k], .29 + k * .11, (120, 160, 196)) for k in range(6)]; art.rect(.8, .24, .94, .62, (90, 190, 120)); place('screen', art.done(), 764, 1940)
for i in range(5): art = Art(26, 26, (60, 46, 30)); art.text(str(i + 1), .5, .5, .8, GOLD, SERIF, .7); place(f'num{i}', art.done(), 888 + i * 27, 1940)
# --- the flat's: Lou's note, a front page, a number plate, a photograph, in the corner that was still free ---------------------
art = Art(130, 172, (244, 226, 128)); art.rect(0, 0, 1, .1, (232, 208, 98))
for k, t in enumerate(['Kai,', 'moved the tires.', 'Most of them.', 'The milk is old.', 'So are you.', 'EAT SOMETHING.']): art.text(t, .08 if k < 5 else .5, .2 + k * .115, .098, (36, 44, 92), SCRIPT if k < 5 else BOLD, .86, anchor='lm' if k < 5 else 'mm')
art.text('Lou', .72, .9, .13, (36, 44, 92), SCRIPT, .5, turn=6); place('louNote', art.done(), 1776, 1240)
art = Art(128, 172, (226, 220, 204)); art.text('THE SAN AZURA POST', .5, .07, .09, D, SERIF, .94); art.rect(.04, .13, .96, .135, D); art.text('WHO RUNS', .5, .21, .12, D, COND, .9); art.text('THIS CITY?', .5, .32, .12, D, COND, .9)
art.rect(.05, .4, .95, .7, (96, 98, 100)); art.rect(.05, .6, .95, .7, (58, 60, 62)); [art.rect(.1 + k * .14, .6 - h, .2 + k * .14, .62, (70, 72, 76)) for k, h in enumerate((.1, .15, .08, .17, .12, .06))]; art.small(.05, .75, .46, 6, (120, 116, 110), 21); art.small(.54, .75, .95, 6, (120, 116, 110), 22); place('frontPage', art.done(), 1912, 1240)
art = Art(112, 50, (236, 232, 218)); art.rect(.02, .04, .98, .96, (30, 60, 120), .02); art.rect(.035, .08, .965, .92, (238, 234, 222), .02); art.text('SAN AZURA', .5, .2, .2, (170, 40, 30), BOLD, .7); art.text('LOU 001', .5, .62, .56, (26, 44, 98), COND, .86); place('plate', art.done(), 1538, 1384)
art = Art(112, 76, (236, 232, 220)); art.rect(.05, .07, .95, .93, (150, 176, 190)); art.rect(.05, .62, .95, .93, (128, 112, 90)); art.rect(.08, .3, .5, .72, (150, 60, 44))
for u, c, sk, h in ((.42, (96, 120, 150), (92, 60, 42), .36), (.66, (160, 60, 80), (150, 104, 78), .42)): art.rect(u - .1, h + .16, u + .1, .93, c, .04); art.ell(u, h + .06, .062, .072, sk)
place('photo', art.done(), 1654, 1384)
print('used', x, y + 344)
sheet.save(os.path.join(OUT, 'goods.png')); json.dump(cells, open(os.path.join(OUT, 'goods.json'), 'w'))

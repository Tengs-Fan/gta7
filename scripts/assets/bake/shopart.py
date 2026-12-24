# shopart.py <outdir>: draws what hangs on the walls and in the windows of the shops one looks into: record sleeves, tattoo flash,
# posters, menu boards, framed pictures and neon signs, laid out on one sheet (shopart.png) with where each lies (shopart.json:
# name -> [x, y, w, h] in pixels). All of it is drawn here. shopwalls.py hangs them.
import json, math, os, random, sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

OUT = sys.argv[1]
S, K = 2048, 3
sheet = Image.new('RGBA', (S, S), (0, 0, 0, 0))
cells, at = {}, [0, 0, 0]
FONTS = {}
HEAVY = 'Open Sans:style=ExtraBold'; COND = 'Open Sans Condensed:style=ExtraBold,Condensed ExtraBold'; SERIF = 'C059:bold'; SCRIPT = 'Z003'; SLAB = 'Linux Biolinum O:bold'

def font(name, px):
    if name not in FONTS: FONTS[name] = os.popen(f"fc-match -f '%{{file}}|%{{index}}' '{name}'").read().split('|')
    f, i = FONTS[name]
    return ImageFont.truetype(f, max(6, int(px)), index=int(i) if int(i) < 65536 else 0)

def place(name, im, w, h):
    if at[0] + w > S: at[0] = 0; at[1] += at[2] + 2; at[2] = 0
    sheet.paste(im.resize((w, h), Image.LANCZOS), (at[0], at[1])); cells[name] = [at[0], at[1], w, h]
    at[0] += w + 2; at[2] = max(at[2], h)

class Art:
    """A canvas K times larger than its cell; lengths are shares of its width."""
    def __init__(s, w, h, bg): s.w, s.h = w * K, h * K; s.cw, s.ch = w, h; s.im = Image.new('RGBA', (s.w, s.h), bg); s.d = ImageDraw.Draw(s.im)
    def p(s, *v): return [(v[i] * s.w, v[i + 1] * s.w) for i in range(0, len(v), 2)]
    def rect(s, x0, y0, x1, y1, c, r=0): s.d.rounded_rectangle([x0 * s.w, y0 * s.w, x1 * s.w, y1 * s.w], r * s.w, fill=c)
    def ell(s, x, y, a, b, c=None, line=None, lw=0): s.d.ellipse([(x - a) * s.w, (y - b) * s.w, (x + a) * s.w, (y + b) * s.w], fill=c, outline=line, width=int(lw * s.w))
    def poly(s, pts, c): s.d.polygon(s.p(*pts), fill=c)
    def line(s, pts, c, lw): s.d.line(s.p(*pts), fill=c, width=max(1, int(lw * s.w)), joint='curve')
    def text(s, t, x, y, size, c, f=HEAVY, fit=.88):
        ft = font(f, size * s.w); w = s.d.textlength(t, font=ft)
        if w > fit * s.w: ft = font(f, size * s.w * fit * s.w / w)
        s.d.text((x * s.w, y * s.w), t, font=ft, fill=c, anchor='mm')
    def put(s, name): place(name, s.im, s.cw, s.ch)

R = random.Random(7)
PAL = ['#c8452f', '#e0a53a', '#2d5f73', '#1d2430', '#e8dcc2', '#7a9a6a', '#8d3f5c', '#4a7fa5', '#d9d3c7', '#30302f', '#e07a3c', '#5a4a86']
BANDS = ['THE GULLS', 'Low Tide', 'KESTREL', 'Azur Nights', 'PINE RIOT', 'Marlow', 'NO EXIT', 'The Dockers', 'SOLAR', 'Velvet Pier', 'KNOTS', 'Hillcrest', 'DUNE', 'Second Hand', 'RED LINE', 'Miss Ocean']
def sleeve(i):
    a = Art(110, 110, R.choice(PAL)); k = i % 8; c = R.sample(PAL, 4)
    if k == 0:
        for j in range(9): a.ell(.5, .55, .42 - j * .045, .42 - j * .045, c[j % 3])
    elif k == 1: a.rect(0, .5, 1, 1, c[0]); a.ell(.5, .5, .25, .25, c[1]); [a.rect(0, .56 + j * .07, 1, .58 + j * .07, c[2]) for j in range(6)]
    elif k == 2: a.ell(.5, .5, .2, .24, '#c79a78'); a.poly([.12, 1, .3, .72, .7, .72, .88, 1], c[0]); a.ell(.5, .36, .23, .16, c[3])
    elif k == 3: [a.rect(j * .125, 0, j * .125 + .07, 1, c[j % 4]) for j in range(8)]
    elif k == 4: a.poly([0, 1, .35, .35, .55, .7, .75, .45, 1, 1], c[0]); a.ell(.75, .28, .1, .1, c[1])
    elif k == 5: [a.rect(R.random() * .7, R.random() * .5 + .2, R.random() * .3 + .7, R.random() * .3 + .7, R.choice(c)) for _ in range(5)]
    elif k == 6: a.rect(.08, .2, .92, .92, c[0]); a.line([.2, .8, .4, .4, .6, .7, .85, .3], c[1], .05)
    else: [a.line([.5, .55, .5 + .7 * math.cos(j * .4), .55 + .7 * math.sin(j * .4)], c[j % 2], .06) for j in range(16)]; a.ell(.5, .55, .16, .16, c[2])
    a.text(BANDS[i % 16], .5, .11, .13, '#f3ecdc' if k != 7 else '#141414', [HEAVY, SCRIPT, COND, SERIF][i % 4]); a.put(f'sleeve{i}')
for i in range(32): sleeve(i)

INK, RED, GRN, YEL, BLU = '#1a1c22', '#b5372c', '#4b7350', '#d9a441', '#3c627f'
def motif(a, k, x, y, r):
    """One old-school design in ink and flat colour, `r` high from its middle."""
    P = lambda *v: [q for i in range(0, len(v), 2) for q in (x + v[i] * r, y + v[i + 1] * r)]
    lw = r * .09
    if k == 0:  # A rose.
        a.poly(P(-.9, .3, -.3, .1, -.5, .8), GRN); a.poly(P(.9, .3, .3, .1, .5, .8), GRN); a.ell(x, y, r * .62, r * .62, RED, INK, lw)
        for q in (.42, .24): a.d.arc([(x - r * q) * a.w, (y - r * q) * a.w, (x + r * q) * a.w, (y + r * q) * a.w], 20 + q * 300, 300 + q * 300, fill=INK, width=max(1, int(lw * a.w)))
    elif k == 1:  # A dagger.
        a.poly(P(-.14, -.2, .14, -.2, .1, .7, 0, 1, -.1, .7), '#aab3b8'); a.line(P(-.14, -.2, .14, -.2, .1, .7, 0, 1, -.1, .7, -.14, -.2), INK, lw); a.line(P(-.45, -.24, .45, -.24), YEL, lw * 2.4); a.line(P(0, -.3, 0, -.85), RED, lw * 2.6); a.ell(x, y - r * .92, r * .13, r * .13, YEL, INK, lw)
    elif k == 2:  # A skull.
        a.rect(x - r * .32, y + r * .1, x + r * .32, y + r * .75, '#e8dfc9', r * .1); a.ell(x, y - r * .2, r * .62, r * .58, '#e8dfc9', INK, lw); [a.ell(x + q * r * .25, y - r * .08, r * .17, r * .2, INK) for q in (-1, 1)]; a.poly(P(0, .12, -.1, .32, .1, .32), INK); [a.line(P(q, .45, q, .74), INK, lw * .7) for q in (-.2, 0, .2)]
    elif k == 3:  # A swallow.
        a.poly(P(-1, -.6, -.1, -.15, .35, -.35, .5, -.1, .2, .1, .9, .85, .25, .55, .1, .95, -.1, .3, -.5, .1), BLU); a.poly(P(.35, -.35, .5, -.1, .2, .1, .15, -.2), RED); a.line(P(-1, -.6, -.1, -.15, .35, -.35, .5, -.1, .2, .1, .9, .85, .25, .55, .1, .95, -.1, .3, -.5, .1, -1, -.6), INK, lw)
    elif k == 4:  # An anchor.
        a.line(P(0, -.6, 0, .8), INK, lw * 2.2); a.line(P(-.35, -.3, .35, -.3), INK, lw * 2); a.ell(x, y - r * .75, r * .16, r * .16, None, INK, lw * 1.4); a.d.arc([(x - r * .7) * a.w, (y - r * .5) * a.w, (x + r * .7) * a.w, (y + r * .85) * a.w], 10, 170, fill=INK, width=max(1, int(lw * 2 * a.w))); a.line(P(-.75, .3, .75, -.02), RED, lw * 2.6)
    elif k == 5:  # A heart with a banner.
        [a.ell(x + q * r * .3, y - r * .22, r * .36, r * .36, RED) for q in (-1, 1)]; a.poly(P(-.62, -.08, .62, -.08, 0, .8), RED); a.rect(x - r * .95, y - r * .05, x + r * .95, y + r * .28, '#efe5cc'); a.line(P(-.95, -.05, .95, -.05), INK, lw); a.line(P(-.95, .28, .95, .28), INK, lw); a.d.text((x * a.w, (y + r * .11) * a.w), 'MUM', font=font(HEAVY, r * .3 * a.w), fill=INK, anchor='mm')
    elif k == 6:  # A tiger's head, or near enough.
        a.ell(x, y, r * .7, r * .64, YEL, INK, lw); [a.poly(P(q * .65, -.35, q * .3, -.55, q * .62, -.85), YEL) for q in (-1, 1)]; [a.line(P(q * .7, j, q * .35, j + .1), INK, lw * 1.3) for q in (-1, 1) for j in (-.2, .02, .24)]; [a.ell(x + q * r * .25, y - r * .1, r * .1, r * .08, INK) for q in (-1, 1)]; a.poly(P(-.25, .22, .25, .22, 0, .55), RED)
    else:  # A snake round nothing in particular.
        pts = [v for i in range(30) for v in (math.sin(i * .42) * (.75 - i * .012), -.9 + i * .062)]; a.line(P(*pts), INK, lw * 4); a.line(P(*pts), GRN, lw * 2.6); a.ell(x, y - r * .92, r * .17, r * .13, GRN, INK, lw)
for i in range(6):
    a = Art(200, 266, '#e9dfc6'); n = [(2, 3), (1, 1), (3, 3), (2, 2), (1, 2), (2, 3)][i]; r = min(.86 / n[0], 1.2 / n[1]) * .42
    for u in range(n[0]):
        for v in range(n[1]): motif(a, (i * 3 + u * 5 + v * 7) % 8, .07 + .86 * (u + .5) / n[0], .07 + 1.19 * (v + .5) / n[1], r)
    a.put(f'flash{i}')

def poster(name, bg, draw): a = Art(200, 300, bg); draw(a); a.put(name)
def sale(a): a.rect(.05, .05, .95, 1.45, '#d8261c'); a.text('SALE', .5, .5, .42, '#fff6dc', COND); a.text('50%', .5, .92, .4, '#ffd23e', HEAVY); a.text('all week', .5, 1.25, .16, '#fff6dc', SCRIPT)
def slice_(a):
    a.poly([.16, .42, .84, .42, .5, 1.16], '#e8b04a'); a.poly([.2, .46, .8, .46, .5, 1.1], '#e9c765'); a.rect(.12, .34, .88, .46, '#b87430', .06); [a.ell(x, y, .07, .07, '#b5301f') for x, y in ((.38, .58), (.6, .62), (.5, .82))]
    a.text('FRESH', .5, .17, .22, '#fff2d2', COND); a.text('SLICE $3', .5, 1.32, .2, '#ffd23e', HEAVY)
def gig(a):
    [a.ell(.5, .62, .46 - j * .05, .46 - j * .05, ['#e0a53a', '#c8452f'][j % 2]) for j in range(8)]; a.text('LOW TIDE', .5, .16, .24, '#f3ead4', COND); a.text('LIVE  DEC 31', .5, 1.2, .15, '#f3ead4', HEAVY); a.text('the pier, 9 pm', .5, 1.37, .12, '#e0a53a', SCRIPT)
def eggs(a):
    a.ell(.5, .72, .42, .3, '#f1ede2'); a.ell(.38, .66, .15, .11, '#ffffff'); a.ell(.38, .66, .06, .05, '#efa21e'); a.ell(.58, .78, .15, .11, '#ffffff'); a.ell(.58, .78, .06, .05, '#efa21e'); [a.rect(.58, .55 + j * .055, .82, .585 + j * .055, '#8c3424', .015) for j in range(3)]
    a.text('ALL DAY', .5, .15, .2, '#fff2d2', COND); a.text('breakfast', .5, .33, .2, '#fff2d2', SCRIPT); a.text('$5.99', .5, 1.28, .3, '#ffd23e', HEAVY)
def hands(a):
    a.ell(.5, .75, .4, .5, '#e9b7b9')
    for j, (x, y) in enumerate(((.26, .62), (.38, .44), (.5, .38), (.62, .44))): a.rect(x - .045, y, x + .045, 1.0, '#d9a183', .045); a.rect(x - .035, y - .07, x + .035, y + .06, ['#b3223d', '#c94f7c', '#7c2a5e', '#d8a02e'][j], .035)
    a.rect(.22, .84, .67, 1.18, '#d9a183', .1); a.text('Manicure', .5, .16, .24, '#7c2a4e', SCRIPT); a.text('GEL  $25', .5, 1.36, .17, '#7c2a4e', HEAVY)
def walkins(a): motif(a, 2, .5, .72, .36); motif(a, 0, .22, 1.02, .15); motif(a, 0, .78, 1.02, .15); a.text('WALK-INS', .5, .17, .2, '#e9dfc6', COND); a.text('welcome', .5, 1.32, .24, '#c8452f', SCRIPT)
poster('sale', '#f4ead0', sale); poster('slice', '#24553a', slice_); poster('gig', '#1d2430', gig); poster('eggs', '#a8322a', eggs); poster('hands', '#f3dfdc', hands); poster('walkins', '#17181c', walkins)
def taco(a):  # The poster of the poutine shop (its cell keeps its old name): fries, gravy and curds in a red carton.
    [a.rect(.24 + j * .065, .5 + .04 * (j % 3), .285 + j * .065, .92, '#f2c14e') for j in range(8)]; a.ell(.5, .74, .27, .09, '#7a4a21'); [a.ell(x, y, .05, .04, '#fff3d0') for x, y in ((.36, .72), (.47, .68), (.6, .73), (.53, .78), (.42, .79))]; a.poly([.18, .76, .82, .76, .72, 1.03, .28, 1.03], '#d64534')
    a.text('POUTINE', .5, .2, .24, '#fff2d2', COND); a.text('$7', .5, 1.15, .36, '#ffd23e', HEAVY)
poster('tacos', '#b8461f', taco)
def cap(a): a.rect(.3, .55, .7, 1.05, '#f4efe4', .04); a.ell(.5, .55, .2, .06, '#5a3420'); a.d.arc([.62 * a.w, .62 * a.w, .86 * a.w, .92 * a.w], 270, 90, fill='#f4efe4', width=int(.045 * a.w)); [a.line([x, .46, x + .04, .38, x - .02, .3], '#cdbfa8', .02) for x in (.42, .52, .62)]; a.text('Bean There', .5, .16, .24, '#f0e4cc', SCRIPT); a.text('FLAT WHITE $4', .5, 1.28, .15, '#e0a53a', HEAVY)
poster('coffee', '#3a2a20', cap)
def phone(a): a.rect(.3, .3, .7, 1.08, '#14161a', .05); a.rect(.325, .34, .675, 1.04, '#3f8fd0', .03); a.ell(.5, .62, .12, .12, '#f4d35a'); a.rect(.325, .78, .675, 1.04, '#2c5a3c'); a.text('NO CONTRACT', .5, .15, .16, '#12324a', HEAVY); a.text('$29', .5, 1.29, .32, '#d8261c', HEAVY)
poster('phone', '#e8eef2', phone)
def wave(a): a.rect(0, 0, 1, 1.5, '#e9c98a'); a.ell(.68, .42, .2, .2, '#e0702e'); a.poly([0, .9, .2, .62, .45, .55, .62, .7, .5, .74, .56, .86, 1, .8, 1, 1.5, 0, 1.5], '#1f7f8c'); a.poly([0, 1.1, .4, .95, 1, 1.05, 1, 1.5, 0, 1.5], '#155a6c'); a.text('WIPEOUT', .5, 1.3, .22, '#f7ecd2', COND)
poster('wave', '#e9c98a', wave)
def pills(a): a.rect(.4, .3, .6, .95, '#2c9a5c'); a.rect(.18, .52, .82, .73, '#2c9a5c'); a.text('FLU SHOTS', .5, .15, .18, '#1c5a3a', HEAVY); a.text('today', .5, 1.12, .24, '#1c5a3a', SCRIPT); a.text('NO APPOINTMENT', .5, 1.34, .11, '#1c5a3a', HEAVY)
poster('flu', '#eef4ef', pills)

def hours(a): a.text('HOURS', .5, .2, .24, '#f4efe2', COND); [a.text(t, .5, .5 + i * .15, .13, '#f4efe2', HEAVY) for i, t in enumerate(('MON - THU 9 - 8', 'FRI - SAT 9 - 10', 'SUNDAY 10 - 6'))]; a.rect(.15, 1.02, .85, 1.03, '#f4efe2'); a.text('no pets', .5, 1.14, .17, '#ffd23e', SCRIPT); a.text('no refunds', .5, 1.32, .17, '#ffd23e', SCRIPT)
poster('hours', '#23262b', hours)
def cards_(a): [(a.rect(.08 + .44 * (i % 2), .08 + .29 * (i // 2), .48 + .44 * (i % 2), .33 + .29 * (i // 2), c, .03), a.text(t, .28 + .44 * (i % 2), .2 + .29 * (i // 2), .11, '#fff6dc', HEAVY, .34)) for i, (c, t) in enumerate((('#223a7a', 'AZUR'), ('#c8452f', 'TAP'), ('#2c8a5a', 'BAYPAY'), ('#1d1f24', 'CASH')))]; a.ell(.5, 1.05, .3, .3, '#d8261c'); a.ell(.5, 1.05, .24, .24, '#f7f3ea'); a.text('PUSH', .5, 1.05, .15, '#d8261c', HEAVY)
poster('stickers', (0, 0, 0, 0), cards_)
def lost(a): a.text('LOST CAT', .5, .16, .2, '#1a1a1a', HEAVY); a.rect(.16, .3, .84, .88, '#b9b2a4'); a.ell(.5, .64, .2, .17, '#4a3a2e'); [a.poly([.5 + q * .19, .6, .5 + q * .08, .5, .5 + q * .17, .38], '#4a3a2e') for q in (-1, 1)]; [a.ell(.5 + q * .08, .62, .03, .03, '#d8c84a') for q in (-1, 1)]; a.text('answers to Lou', .5, 1.02, .13, '#1a1a1a', SCRIPT); [a.rect(.08 + i * .143, 1.2, .2 + i * .143, 1.46, '#dcd8cc') for i in range(6) if i != 3]
poster('lost', '#f2efe6', lost)
def help_(a): a.rect(.05, .05, .95, 1.45, '#f2efe6'); a.text('HELP', .5, .42, .38, '#b5301f', HEAVY); a.text('WANTED', .5, .78, .3, '#b5301f', HEAVY); a.text('ask inside', .5, 1.15, .2, '#1a1a1a', SCRIPT)
poster('help', '#b5301f', help_)

def board(name, bg, title, rows, c, tc):
    a = Art(420, 190, bg); a.text(title, .5, .06, .07, tc, HEAVY)
    for j, (n, p) in enumerate(rows):
        x = .05 + .48 * (j % 2); y = .15 + .075 * (j // 2); ft = font(COND, .045 * a.w); a.d.text((x * a.w, y * a.w), n, font=ft, fill=c, anchor='lm'); a.d.text(((x + .41) * a.w, y * a.w), p, font=ft, fill=tc, anchor='rm')
    a.put(name)
board('menuPizza', '#f3ead6', 'WHOLE PIES', [('Margherita', '14'), ('Pepperoni', '16'), ('White pie', '16'), ('The Works', '19'), ('Mushroom', '15'), ('Garlic knots', '5'), ('Calzone', '9'), ('Cold soda', '2')], '#2a2320', '#b5301f')
board('menuTaco', '#1f4a4c', 'POUTINE  FRITES', [('Classic', '7'), ('Cheese curds', '2'), ('Smoked meat', '10'), ('Galvaude', '9'), ('Big poutine', '11'), ('Frites', '5'), ('Spruce beer', '3'), ('Cream soda', '3')], '#f3ead6', '#ffd23e')
board('menuCafe', '#1b1c1c', 'coffee', [('espresso', '3'), ('flat white', '4'), ('cortado', '4'), ('cold brew', '5'), ('tea', '3'), ('croissant', '4'), ('banana bread', '4'), ('oat milk', '+1')], '#d9d2c0', '#e6c58a')
board('washPrices', '#2f6f86', 'WASH  DRY  FOLD', [('Single load', '3.50'), ('Double load', '5.00'), ('Giant load', '8.25'), ('Dry 6 min', '0.25'), ('Soap', '1.00'), ('Lost socks', 'free')], '#f1f4f2', '#ffe08a')

for i in range(6):  # Framed photographs and prints: the bay, the bridge, a street, faces.
    a = Art(200, 150, ['#c9b48f', '#4d6b82', '#b9b2a6', '#d0a080', '#6d7f6a', '#d8d2c4'][i]); q = random.Random(i)
    if i % 3 == 0: a.rect(0, .42, 1, .75, '#3f6b7a'); a.poly([0, .42, .25, .24, .5, .38, .75, .2, 1, .42], '#6b6a72'); a.ell(.7, .16, .06, .06, '#f2dcb0'); a.rect(0, .62, 1, .75, '#c9ac7c')
    elif i % 3 == 1: a.rect(0, .5, 1, .75, '#2b3a46'); a.d.arc([.1 * a.w, .2 * a.w, .9 * a.w, .9 * a.w], 180, 360, fill='#b8583a', width=int(.03 * a.w)); a.line([0, .52, 1, .52], '#b8583a', .03); [a.line([.14 + j * .08, .52, .14 + j * .08, .52 - .3 * math.sin(math.pi * (.05 + j * .1))], '#b8583a', .008) for j in range(10)]
    else:
        for j in range(3): x = .2 + j * .3; a.ell(x, .3, .08, .1, ['#8a5a3c', '#c99a76', '#6a4630'][j]); a.poly([x - .16, .75, x - .1, .45, x + .1, .45, x + .16, .75], ['#7a2f2c', '#2f4a5c', '#c9b27a'][j])
    a.put(f'photo{i}')

def neon(name, w, h, strokes, words=()):
    """Glass tubes: a white-hot core in the colour's halo, on nothing."""
    core = Image.new('L', (w * K, h * K), 0); col = Image.new('RGB', (w * K, h * K), 0); dc, dk = ImageDraw.Draw(core), ImageDraw.Draw(col)
    for pts, c, lw in strokes: dc.line([(p[0] * w * K, p[1] * w * K) for p in pts], fill=255, width=int(lw * w * K), joint='curve'); dk.line([(p[0] * w * K, p[1] * w * K) for p in pts], fill=c, width=int(lw * 6 * w * K), joint='curve')
    for t, x, y, size, c, f in words:
        ft = font(f, size * w * K); dc.text((x * w * K, y * w * K), t, font=ft, fill=0, anchor='mm', stroke_width=int(.013 * w * K), stroke_fill=255)
        if f == SCRIPT: dc.text((x * w * K, y * w * K), t, font=ft, fill=255, anchor='mm')
        dk.text((x * w * K, y * w * K), t, font=ft, fill=c, anchor='mm', stroke_width=int(.09 * w * K), stroke_fill=c)
    halo = core.filter(ImageFilter.GaussianBlur(.035 * w * K)).point(lambda v: min(255, int(v * 1.5))); wide = core.filter(ImageFilter.GaussianBlur(.012 * w * K)).point(lambda v: min(255, int(v * 1.4)))
    im = col.convert('RGB'); im = Image.blend(im, Image.composite(Image.new('RGB', im.size, 'white'), im, core), .62); im.putalpha(ImageChops.lighter(ImageChops.lighter(halo.point(lambda v: v * 6 // 10), wide), core)); place(name, im, w, h)
def ring(x, y, a, b, n=40, s=0, e=6.2832): return [(x + a * math.cos(s + (e - s) * i / n), y + b * math.sin(s + (e - s) * i / n)) for i in range(n + 1)]
neon('nOpen', 200, 300, [(ring(.5, .75, .44, .27), '#2f6bff', .022)], [('OPEN', .5, .75, .27, '#ff3a2a', COND)])
neon('nBeer', 200, 300, [([(.3, .45), (.33, 1.1), (.62, 1.1), (.65, .45), (.3, .45)], '#ffa22a', .022), (ring(.66, .75, .14, .18, 20, -1.4, 1.4), '#ffa22a', .02), (ring(.47, .42, .2, .07), '#fff0c8', .022)], [('COLD', .48, .22, .2, '#38c8ff', COND), ('beer', .48, 1.27, .26, '#ff3a5a', SCRIPT)])
neon('nCross', 200, 300, [([(.38, .4), (.62, .4), (.62, .62), (.85, .62), (.85, .86), (.62, .86), (.62, 1.1), (.38, 1.1), (.38, .86), (.15, .86), (.15, .62), (.38, .62), (.38, .4)], '#1fe07a', .026), ([(.45, .52), (.55, .52), (.55, .7), (.76, .7), (.76, .78), (.55, .78), (.55, .98), (.45, .98), (.45, .78), (.24, .78), (.24, .7), (.45, .7), (.45, .52)], '#1fe07a', .018)])
neon('nPizza', 200, 300, [([(.18, .42), (.82, .42), (.5, 1.12), (.18, .42)], '#ffb02a', .024), (ring(.4, .58, .05, .05, 14), '#ff3a2a', .02), (ring(.6, .6, .05, .05, 14), '#ff3a2a', .02), (ring(.5, .8, .05, .05, 14), '#ff3a2a', .02)], [('PIZZA', .5, .22, .22, '#ff3a2a', COND)])
neon('nInk', 200, 300, [(ring(.5, .62, .32, .3), '#ff2a55', .02)], [('INK', .5, .62, .27, '#38c8ff', COND), ('tattoo', .5, 1.12, .26, '#ff2a55', SCRIPT)])
neon('nEat', 200, 300, [([(.5, .95), (.5, 1.25)], '#ffd23e', .024), ([(.35, 1.1), (.5, 1.27), (.65, 1.1)], '#ffd23e', .024), ([(.08, .3), (.92, .3)], '#38c8ff', .02), ([(.08, .92), (.92, .92)], '#38c8ff', .02)], [('EAT', .5, .61, .42, '#ff3a2a', COND)])

sheet.save(f'{OUT}/shopart.png'); json.dump(cells, open(f'{OUT}/shopart.json', 'w')); print('used', at[1] + at[2], 'of', S)

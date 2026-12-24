# Run by rooms.py for the kind 'flat': the room over which Kai's door shuts, behind the safehouse's front. One room, six years empty:
# bed, wardrobe, a dresser with a radio, a kitchen along the wall, a table at the window, and the tires Lou kept in it.
# What the story brings home stands in meshes of its own, one a job (src/sim/home.ts KEEPSAKES, in that order).
TROPHIES = [Mesh() for _ in range(8)]
OAK, DARK, BRASS, IRON = 0x8a6440, 0x4e3524, 0xb08a48, 0x2c2d2f

def cloth(fr, a0, a1, o0, o1, f, tint, n=18, m=22, mesh=None, gloss=.02):
    """A sheet of cloth lying over [a0, a1] by [o0, o1], as high as f(a, o)."""
    pts, nr = [], []; e = .01
    for j in range(m + 1):
        for i in range(n + 1):
            a, o = a0 + (a1 - a0) * i / n, o0 + (o1 - o0) * j / m; pts.append(fr.at(a, o, f(a, o))); nr.append(fr.dir(-(f(a + e, o) - f(a - e, o)) / (2 * e), -(f(a, o + e) - f(a, o - e)) / (2 * e), 1))
    (mesh or MG).add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(tint), GOODS, gloss, 0, [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(m) for i in range(n)])

def ring(fr, a, o, z, prof, tint, seg=16, gloss=.15, mesh=None):
    """A ring lying flat, its profile (r, z) once round its section."""
    m = mesh or MG; pts, nr, fs = [], [], []; n = len(prof); cr, cz = sum(p[0] for p in prof) / n, sum(p[1] for p in prof) / n
    for k in range(seg):
        q = 2 * math.pi * k / seg; s_, c_ = math.sin(q), math.cos(q)
        for r, zz in prof: l = math.hypot(r - cr, zz - cz); pts.append(fr.at(a + s_ * r, o + c_ * r, z + zz)); nr.append(fr.dir(s_ * (r - cr) / l, c_ * (r - cr) / l, (zz - cz) / l))
    for k in range(seg):
        for i in range(n): j = (i + 1) % n; b = (k + 1) % seg; fs.append((k * n + i, b * n + i, b * n + j, k * n + j))
    m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(tint), GOODS, gloss, 0, fs)

def tires(x, y, count, r):
    for k in range(count):
        f = Frame(x + r.uniform(-.025, .025), y + r.uniform(-.025, .025), 0, -1); z = k * .205; c = r.choice((0x1c1d1f, 0x222324, 0x191a1b))
        ring(f, 0, 0, z, [(.2, .03), (.285, .0), (.325, .035), (.33, .1), (.325, .165), (.285, .2), (.2, .17)], c)
        for q in (.05, .15): ring(f, 0, 0, z + q, [(.33, -.006), (.334, 0), (.33, .006)], 0x0e0f10, 16, .05)

def bundle(m, fr, a, o, z, n=1):
    for k in range(n):
        f = shift(fr, a + .004 * (k % 3 - 1), o, z + k * .03); box(f, 0, .165, -.075, 0, 0, .029, GOODS, 0xffffff, .1, 'tu', front='noteEdge', mesh=m, side='noteEdge'); quad(f, [(0, 0, .029), (.165, 0, .029), (.165, -.075, .029), (0, -.075, .029)], (0, 0, 1), cell='note', mesh=m)

def flat():
    s = SOL; r = random.Random(6); warm = (1, .74, .46)
    shell(floor=WOOD, ftint=0xa99a8a, wall=PLASTER, wtint=0xcac7ba, ceil=PLASTER, ctint=0xe9e6de, skirt=0xb4ae9f, header=0xcac7ba, frame=0xd6d1c3, fgloss=.22)
    left, back = Frame(0, 0, 1, 0), Frame(0, D, 0, -1); right = Frame(W, D, -1, 0)  # a: into the room; from the left; from the back to the front
    # Where pictures used to hang, the paint is what it was.
    for fr, a, z, w, h in ((left, 2.35, 1.62, .5, .66), (left, 1.62, 1.55, .34, .44), (back, 4.0, 1.7, .3, .4)): quad(fr, [(a - w / 2, .003, z - h / 2), (a + w / 2, .003, z - h / 2), (a + w / 2, .003, z + h / 2), (a - w / 2, .003, z + h / 2)], (0, 1, 0), PLASTER, 0xe0ddd2); box(fr, a - .006, a + .006, 0, .02, z + h / 2 - .03, z + h / 2 - .018, METAL, 0x6a6a68, .5, 'b')
    # The bed: an iron frame, a thin mattress, a blanket thrown back as he left it this morning.
    b = s['bed']; f = Frame(0, D, 0, -1); bw, bl = b['x1'] - .06, b['d1'] - b['d0']
    for o, h in ((.03, 1.05), (bl - .02, .74)):
        for a in (.05, bw): box(f, a - .018, a + .018, o - .018, o + .018, 0, h, METAL, IRON, .4, 'u', mesh=MG); lathe(f, a, o, h, [(.024, 0), (.03, .02), (.016, .045), (.001, .05)], BRASS, gloss=.8, seg=8, arc=math.pi)
        for z in (.42, h - .04): box(f, .05, bw, o - .012, o + .012, z - .012, z + .012, METAL, IRON, .4, mesh=MG)
        for k in range(1, 7): a = .05 + (bw - .05) * k / 7; box(f, a - .007, a + .007, o - .007, o + .007, .42, h - .04, METAL, IRON, .4, 'tu', mesh=MG)
    box(f, .06, bw - .01, .05, bl - .04, .24, .32, METAL, IRON, .3, mesh=MG)
    hump = lambda a, o: .012 * math.sin(a * 7.3 + o * 3.1) + .009 * math.sin(a * 3.1 - o * 9.7) + .006 * math.sin(a * 17 + o * 13)
    edge = lambda a, o, a0, a1, o1, q=.05: min(1, max(0, (a - a0) / q)) * min(1, max(0, (a1 - a) / q)) * min(1, max(0, (o1 - o) / q))
    soft = lambda t: t * t * (3 - 2 * t)
    cloth(f, .045, bw + .005, .04, bl - .03, lambda a, o: .31 + .165 * soft(edge(a, o, .045, bw + .005, bl - .03)) + .25 * hump(a, o), 0xcbc4b2, 16, 18)
    # (The blanket: thrown off the pillow's end, hanging over the side one gets out at.)
    low = lambda a, o: .22 + .3 * soft(edge(a, o, -.06, bw + .09, bl + .01, .1)); fold = lambda o: math.exp(-((o - .86) / .07) ** 2) * .05
    cloth(f, .03, bw + .09, .8, bl - .06, lambda a, o: low(a, o) + 1.5 * hump(a, o) + fold(o - .16 * (a / bw) ** 2), 0x43586a, 24, 26)
    for k in range(3): cloth(f, .03, bw + .092, 1.45 + k * .09, 1.48 + k * .09, lambda a, o: low(a, o) + 1.5 * hump(a, o) + .004, (0xb9ae94, 0x9a4a34, 0xb9ae94)[k], 24, 1)
    for a, t, tw in ((.4, 0xdcd6c6, .0), (1.02, 0xd2cbb8, .1)):  # two pillows, one slept on
        cloth(f, a - .32, a + .34, .07, .5, lambda x, o, a=a, tw=tw: .47 + .15 * max(0, 1 - ((x - a) / .345) ** 4) ** .6 * max(0, 1 - ((o - .285) / .225) ** 4) ** .6 - tw * math.exp(-(((x - a) / .14) ** 2 + ((o - .3) / .12) ** 2)) + .3 * hump(x * 2, o * 2), t, 12, 9)
    picture(shift(back, 0, 0), .75, 1.62, .36, .25, 'photo', .02, 0x5a4634)
    # The nightstand: a lamp, a clock that lost its hands, a bottle.
    n = s['nightstand']; f = Frame(n['x0'], D, 0, -1); w = n['x1'] - n['x0']; h = n['h']; box(f, 0, w, .02, .4, .1, h - .03, LAM, OAK, .2, 'tu'); box(f, -.015, w + .015, .0, .42, h - .03, h, LAM, OAK, .4); [box(f, a, a + .04, o, o + .04, 0, .1, LAM, DARK, .2, 'tu') for a in (0, w - .04) for o in (.02, .36)]; box(f, .03, w - .03, .4, .412, .3, .48, LAM, 0x7a5636, .3, 'b'); lathe_h(f, w / 2 - .05, w / 2 + .05, .43, .39, .008, BRASS)
    lx, ly = n['x0'] + .16, D - .2; g = Frame(lx, ly, 0, -1, h); lathe(g, 0, 0, 0, [(.065, 0), (.065, .015), (.02, .03), (.035, .1), (.02, .19), (.008, .2), (.008, .24)], 0x6a7a70, gloss=.6, seg=10, arc=math.pi); lathe(g, 0, 0, .22, [(.13, 0), (.085, .17)], 0xe6cf9c, gloss=0, seg=14, arc=math.pi); MG.m[-30:] = [(l, gl, .55) for l, gl, _ in MG.m[-30:]]; PANELS.append((lx, ly, h + .2, .12, .12, 14, warm)); PANELS.append((lx, ly, h + .42, .12, .12, 8, warm, 'up'))
    can(Frame(n['x0'] + .33, D - .3, 0, -1), 0, 0, h, 'can6', r, seg=10, arc=math.pi)
    # The wardrobe, one door off its latch, what little he owns in it.
    q = s['wardrobe']; f = Frame(q['x0'], D, 0, -1); w, dp, h = q['x1'] - q['x0'], q['d1'] - q['d0'], q['h']; m = w / 2
    box(f, m, w, 0, dp, .08, h, LAM, OAK, .25, 'u'); box(f, 0, .03, 0, dp, .08, h, LAM, OAK, .25, 'u'); box(f, .03, m, 0, dp, h - .04, h, LAM, OAK, .25, 'lr'); box(f, .03, m, 0, dp, .08, .14, LAM, OAK, .25, 'lr'); quad(f, [(.03, .02, .14), (m, .02, .14), (m, .02, h - .04), (.03, .02, h - .04)], (0, 1, 0), LAM, 0x6a4c34, .1); quad(f, [(.03, .02, .14), (.03, dp, .14), (.03, dp, h - .04), (.03, .02, h - .04)][::-1], (1, 0, 0), LAM, 0x6a4c34, .1); quad(f, [(m, .02, .14), (m, dp, .14), (m, dp, h - .04), (m, .02, h - .04)], (-1, 0, 0), LAM, 0x6a4c34, .1)
    box(f, -.03, w + .03, 0, dp + .03, h, h + .05, LAM, DARK, .3); box(f, 0, w, .02, dp - .02, 0, .08, LAM, DARK, .1, 't')
    box(f, m + .015, w - .015, dp, dp + .02, .1, h - .02, LAM, 0x946c46, .3, 'b'); [box(f, m + .08, w - .08, dp + .02, dp + .028, a, e, LAM, 0x7e5a38, .3, 'b') for a, e in ((.18, .9), (1.0, h - .1))]; lathe_h(f, m + .035, m + .06, dp + .035, 1.02, .02, BRASS)
    box(Frame(q['x0'] + .012, q['d0'], .97, -.24), -m + .03, 0, -.012, .012, .1, h - .02, LAM, 0x946c46, .3)
    lathe_h(f, .03, m, .3, 1.8, .012); [garment(shift(f, 0, .3), .1 + k * .085, 1.8, r, L=.8, wide=.44, tint=t) for k, t in enumerate((0x86a8c8, 0x3f5070, 0xd8d2c4, 0x24262b, 0x6a2a24))]; stack(f, .09, .42, .14, r, 3)
    crate = Frame(q['x0'] + .85, D - .32, .1, -.995, h + .05); box(crate, -.26, .26, -.19, .19, 0, .24, PLAIN, 0xa9814f, .02, 'u'); box(crate, -.27, .27, -.2, .2, .2, .245, PLAIN, 0x9c7546, .02); quad(crate, [(-.03, .201, .0), (.03, .201, .0), (.03, .201, .245), (-.03, .201, .245)], (0, 1, 0), PLAIN, 0xc8b48a, .2)
    # The bathroom's door, and more of Lou's tires beside it.
    door(back, 4.65, .8, 2.02, 0xb7ad92); t = s['tiresBack']; tires((t['x0'] + t['x1']) / 2, (t['d0'] + t['d1']) / 2, 3, r); t = s['tires']; tires((t['x0'] + t['x1']) / 2, (t['d0'] + t['d1']) / 2, 4, r)
    # The dresser: three drawers, the lowest sticking; the radio on it, a shelf over it.
    q = s['dresser']; f = Frame(0, q['d0'], 1, 0); w, dp, h = q['d1'] - q['d0'], q['x1'], q['h']; box(f, 0, w, 0, dp - .03, .08, h - .03, LAM, OAK, .2, 'btu'); box(f, -.02, w + .02, 0, dp, h - .03, h, LAM, 0x9c7550, .45, 'b'); box(f, .03, w - .03, .03, dp - .06, 0, .08, LAM, DARK, .1, 'tb')
    for k in range(3):
        for i in range(2): a, z, out = .03 + i * w / 2, .1 + k * .23, .06 if (k, i) == (0, 1) else 0; box(f, a, a + w / 2 - .06, dp - .03, dp - .008 + out, z, z + .21, LAM, 0x946c46, .3, 'b'); lathe_h(f, a + .22, a + w / 2 - .28, dp + .012 + out, z + .11, .009, BRASS)
    g = Frame(.24, q['d0'] + .56, .985, .17, h); box(g, -.19, .19, -.06, .06, .012, .22, PLAIN, 0x7a2e26, .45, 'u', mesh=MG); box(g, -.17, .04, .06, .064, .03, .2, PEG, 0xb9b2a0, .3, 'b'); box(g, .055, .175, .06, .064, .1, .2, PLAIN, 0xf0dca8, .4, 'b', emit=.55, mesh=MG); box(g, .1, .104, .064, .066, .11, .19, PLAIN, 0xc02018, .3, 'b', mesh=MG)
    for a in (.085, .145): lathe(Frame(*g.at(a, .064, 0)[:2], 1, 0), 0, 0, h + .045, [(.018, 0), (.018, .03)], 0xd8d2c4, gloss=.6, seg=8, arc=math.pi)
    box(g, -.15, .15, -.012, .012, .27, .285, METAL, 0xc4c8ca, .8, mesh=MG); [box(g, a - .006, a + .006, -.01, .01, .21, .275, METAL, 0xc4c8ca, .8, 'tu', mesh=MG) for a in (-.145, .145)]; p0, p1 = g.at(.17, -.04, .22), g.at(.34, -.1, .62); box(Frame(p0[0], p0[1], 1, 0), -.003, .003, -.003, .003, p0[2], p0[2] + .34, METAL, 0xd0d4d6, .9, 'u', mesh=MG)
    box(f, .1, w - .1, 0, .2, 1.42, 1.445, LAM, OAK, .3, 'b'); [box(f, a, a + .02, 0, .16, 1.3, 1.42, LAM, DARK, .2, 'bt') for a in (.25, w - .27)]; [box(f, .16 + k * .034, .19 + k * .034, .03, .16 + .01 * (k % 3), 1.445, 1.445 + .19 + .03 * (k * 7 % 4 / 3), PLAIN, c, .15, 'bu', mesh=MG) for k, c in enumerate((0x7a2f28, 0x2f4238, 0x24262b, 0xb8ae9c, 0x2a3a5a, 0x9a7a40))]
    # The table at the window and its one good chair.
    t = s['table']; f = Frame(t['x0'], t['d0'], 0, -1); w, l, h = t['x1'] - t['x0'], t['d1'] - t['d0'], t['h']; box(f, 0, w, -l, 0, h - .035, h, LAM, 0x9c7550, .4); box(f, .05, w - .05, -l + .05, -.05, h - .11, h - .035, LAM, OAK, .2, 't'); [box(f, a, a + .05, -o - .05, -o, 0, h - .035, LAM, OAK, .2, 'tu') for a in (.04, w - .09) for o in (.04, l - .09)]
    mug(t['x0'] + .78, t['d0'] + .5, h, 0x6a7a70); f = Frame(t['x0'] + .3, t['d0'] + .22, .2, .98, h); box(f, -.14, .14, -.19, .19, .0, .012, PLAIN, 0xe0dccc, .05, 'u', mesh=MG); quad(f, [(-.14, .19, .013), (.14, .19, .013), (.14, -.19, .013), (-.14, -.19, .013)], (0, 0, 1), cell='paper0', uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    c = s['chair']; model('dining_chair_02', (c['x0'] + c['x1']) / 2, (c['d0'] + c['d1']) / 2, 0, 180, .88, 700, None, 0x7a5434, .3)
    # The kitchen: painted cupboards that have been painted before, a sink, a stove, a tiled wall.
    q = s['kitchen']; f = Frame(W, q['d1'], -1, 0); L, dp, h = q['d1'] - q['d0'], .58, q['h']; green, top = 0x8f9c86, 0x5c5850; st0 = 1.75; st1 = st0 + .58  # (the stove's run)
    quad(f, [(-.02, .006, h), (L + .02, .006, h), (L + .02, .006, 1.46), (-.02, .006, 1.46)], (0, 1, 0), WTILE, 0xe2dfd2, .5)
    for a0, a1 in ((0, st0), (st1, L)): box(f, a0, a1, 0, dp - .03, .1, h - .04, LAM, green, .2, 'btu'); box(f, a0, a1, 0, dp - .08, 0, .1, PLAIN, 0x3a3833, .1, 'bt'); box(f, a0, a1, 0, dp + .02, h - .04, h, LAM, top, .45, 'b')
    for a in (0, .58, 1.17): box(f, a + .02, a + .56, dp - .03, dp - .012, .13, h - .24 if a else h - .06, LAM, 0x98a58e, .25, 'b'); box(f, a + .48, a + .5, dp - .012, dp + .012, .52, .62, METAL, 0xb8bcbe, .7, 'b'); a and box(f, a + .02, a + .56, dp - .03, dp - .012, h - .21, h - .06, LAM, 0x98a58e, .25, 'b')
    box(f, st1 + .02, L - .02, dp - .03, dp - .012, .13, h - .06, LAM, 0x98a58e, .25, 'b')
    si = .62; box(f, si, si + .56, .09, .5, h - .002, h + .006, METAL, 0xb4b8ba, .8, 'bu'); box(f, si + .04, si + .52, .13, .46, h + .006, h + .008, METAL, 0x3c4042, .6, 'fblru'); lathe(Frame(*f.at(si + .28, .1, 0)[:2], -1, 0), 0, 0, h, [(.02, 0), (.014, .02), (.012, .22)], 0xc8cccf, gloss=.9, seg=8, arc=math.pi); box(f, si + .268, si + .292, .09, .27, h + .2, h + .222, METAL, 0xc8cccf, .9, 'b', mesh=MG)
    for k in range(3): lathe(Frame(*f.at(si + .74, .27, 0)[:2], -1, 0), 0, 0, h + .02 * k, [(.07, 0), (.12, .014), (.125, .018)], 0xe6e2d6, gloss=.6, seg=12, arc=math.pi)
    disc(Frame(*f.at(si + .74, .27, 0)[:2], -1, 0), 0, 0, h + .052, .12, 'plain', 0xdedacd, 12, .6)
    box(f, st0 + .01, st1 - .01, 0, dp, .03, h - .01, PLAIN, 0xd2ccba, .55, 'bu'); box(f, st0 + .01, st1 - .01, 0, dp, h - .01, h, METAL, 0x2a2b2c, .5, 'b'); box(f, st0 + .06, st1 - .06, dp, dp + .012, .3, .66, PLAIN, 0x18191a, .85, 'b'); box(f, st0 + .06, st1 - .06, dp + .012, dp + .035, .7, .72, METAL, 0xc4c8ca, .8, 'b'); box(f, st0 + .01, st1 - .01, 0, .04, h, h + .14, PLAIN, 0xd2ccba, .5, 'bu')
    for i in range(4): u = Frame(*f.at(st0 + .16 + (i % 2) * .26, .17 + (i // 2) * .25, 0)[:2], -1, 0); ring(u, 0, 0, h, [(.05, .004), (.075, .012), (.088, .004)], 0x141414, 12); x, y, _ = f.at(st0 + .1 + i * .125, dp + .0, 0); box(Frame(x, y, -1, 0), -.018, .018, 0, .02, .78, .816, PLAIN, 0x2a2a2a, .4, 'b', mesh=MG)
    k = Frame(*f.at(st0 + .16, .42, 0)[:2], -1, 0); lathe(k, 0, 0, h + .012, [(.085, 0), (.1, .04), (.085, .11), (.04, .15), (.015, .155), (.02, .17), (.001, .18)], 0xa53a2a, gloss=.75, seg=14, arc=math.pi); box(k, -.07, .07, -.008, .008, h + .225, h + .24, PLAIN, 0x1c1c1c, .4, mesh=MG); [box(k, a - .007, a + .007, -.006, .006, h + .11, h + .23, METAL, 0xc4c8ca, .7, 'tu', mesh=MG) for a in (-.066, .066)]
    for a0, a1, sh in ((0, .9, 1), (.9, 1.72, 1), (st1 + .0, L, 0)): box(f, a0 + .005, a1 - .005, 0, .32, 1.46, 2.12, LAM, green, .2, 'b'); box(f, a0 + .02, (a0 + a1) / 2 - .005 if sh else a1 - .02, .32, .336, 1.48, 2.1, LAM, 0x98a58e, .25, 'b'); sh and box(f, (a0 + a1) / 2 + .005, a1 - .02, .32, .336, 1.48, 2.1, LAM, 0x98a58e, .25, 'b')
    box(f, st0 + .02, st1 - .02, 0, .42, 1.6, 1.72, METAL, 0xb4b6b4, .5, 'b'); box(f, st0 + .16, st1 - .16, 0, .24, 1.72, H, METAL, 0xb4b6b4, .4, 'btu')
    quad(f, [(.2, .12, 1.455), (1.4, .12, 1.455), (1.4, .2, 1.455), (.2, .2, 1.455)], (0, 0, -1), PLAIN, 0xfff0d0, 0, 1); PANELS.append((W - .16, q['d1'] - .8, 1.45, .08, 1.2, 2.6, (1, .9, .72)))
    row(shift(f, st1 + .04, .3), .0, .38, h, .2, .4, [('packet', ['box0', 'box13'], .15, .24, .06)], r, .0); bottle(shift(f, .2, .25), 0, 0, h, .27, .036, TINT.get('label13', 0xb02020), 'label13', r); mug(*f.at(.38, .3, 0)[:2], h, 0xb05a40); lathe(Frame(*f.at(.1, .4, 0)[:2], -1, 0), 0, 0, h, [(.06, 0), (.066, .2), (.055, .21)], 0xd8c8a0, gloss=.4, seg=10, arc=math.pi)
    # The fridge, older than he is, and Lou's note on it.
    q = s['fridge']; f = Frame(W, q['d1'], -1, 0); w, dp, h = q['d1'] - q['d0'], q['x1'] - q['x0'], q['h']; white = 0xd8d3c2; box(f, .01, w - .01, .02, dp - .06, .04, h - .02, PLAIN, white, .5, 'bu'); box(f, 0, w, .04, dp - .1, 0, .04, PLAIN, 0x2a2a2a, .1, 'b')
    for z0, z1 in ((.08, 1.16), (1.18, h - .01)): box(f, .005, w - .005, dp - .055, dp - .008, z0, z1, PLAIN, white, .6, 'b'); box(f, .02, w - .02, dp - .008, dp, z0 + .015, z1 - .015, PLAIN, 0xded9c8, .6, 'b')
    box(f, .05, .075, dp, dp + .04, .78, 1.1, METAL, 0xc4c8ca, .9, 'b', mesh=MG); box(f, .05, .075, dp, dp + .04, 1.24, 1.5, METAL, 0xc4c8ca, .9, 'b', mesh=MG); box(f, w / 2 - .07, w / 2 + .07, dp, dp + .006, 1.62, 1.65, METAL, 0xc4c8ca, .9, 'b', mesh=MG)
    e = .004; a, z, w2, h2, tn = .38, 1.3, .2, .264, .05; c_ = [(a + x * math.cos(tn) - y * math.sin(tn), dp + e, z + x * math.sin(tn) + y * math.cos(tn)) for x, y in ((-w2 / 2, -h2 / 2), (w2 / 2, -h2 / 2), (w2 / 2, h2 / 2), (-w2 / 2, h2 / 2))]; quad(f, c_, (0, 1, 0), cell='louNote', gloss=.05); lathe(Frame(*f.at(a - .01, dp + .012, 0)[:2], -1, 0), 0, 0, z + .1, [(.001, -.02), (.018, -.012), (.018, .012), (.001, .02)], 0xb0281c, gloss=.6, seg=8, arc=math.pi)
    quad(f, [(.36, dp + e, .82), (.6, dp + e, .84), (.59, dp + e, 1.06), (.35, dp + e, 1.04)], (0, 1, 0), cell='menu', uv=[(0, 0), (.5, 0), (.5, 1), (0, 1)], gloss=.1); box(shift(f, 0, 0), .12, .5, .1, .42, h - .02, h + .16, PLAIN, 0x9c7546, .05, 'u', mesh=MG)
    # A rug, worn through to its back in the middle; curtains that never met.
    g = Frame(3.35, 3.9, .05, -.9987); [quad(g, [(-a, -o, z), (a, -o, z), (a, o, z), (-a, o, z)][::-1], (0, 0, 1), PLAIN, c, 0) for a, o, z, c in ((1.15, .82, .006, 0x4e302a), (1.05, .72, .0075, 0x8a775a), (1.01, .68, .009, 0x5c3a32), (.7, .42, .0105, 0x75604a), (.62, .34, .012, 0x543832))]
    f = Frame(P['window'][1] + .3, .17, 0, 1); L = P['window'][1] - P['window'][0] + .6; lathe_h(f, 0, L, .0, 2.36, .012, DARK)
    for a0, a1, ph in ((.02, .46, 0), (L - .5, L - .02, 2)):
        n = 22; pts, nr = [], []
        for v in range(5):
            for k in range(n + 1): u = k / n; t = v / 4; amp = .018 + .014 * t; pts.append(f.at(a0 + (a1 - a0) * (u * (1 - .1 * math.sin(math.pi * t)) + (.05 * math.sin(math.pi * t))), amp * math.sin(u * 30 + ph + .6 * t), 2.35 - t * 1.75)); nr.append(f.dir(-math.cos(u * 30 + ph) * .8, .7, 0))
        MG.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(0x9a8a62), GOODS, .02, 0, [(v * (n + 1) + k, v * (n + 1) + k + 1, (v + 1) * (n + 1) + k + 1, (v + 1) * (n + 1) + k) for v in range(4) for k in range(n)])
    # The light: a paper shade on its cord.
    f = Frame(3.3, 3.75, 0, -1); lathe(f, 0, 0, H - .62, [(.05 + .16 * math.sin(math.pi * t / 10) ** .75, .32 * t / 10) for t in range(11)], 0xf4e8cc, gloss=0, seg=28, arc=math.pi); k = 10 * 2 * 29; MG.m[-k:] = [(l, gl, .8) for l, gl, _ in MG.m[-k:]]; box(f, -.004, .004, -.004, .004, H - .33, H, PLAIN, 0x1a1a1a, .2, 'tu', mesh=MG); glow = (1, .86, .68); PANELS.append((3.3, 3.75, H - .64, .34, .34, 17, glow)); PANELS.append((3.3, 3.75, H - .27, .3, .3, 4, glow, 'up')); PANELS.extend((3.3 - .23 * math.sin(a), 3.75 + .23 * math.cos(a), H - .46, .3, .26, 11, glow, (math.pi / 2, 0, a)) for a in (0, math.pi / 2, math.pi, -math.pi / 2))
    box(WORLD, 4.9, 5.9, -1.2, -.25, .002, .014, PLAIN, 0x3a342c, 0, 'u')
    # What six years left on the walls and the floor.
    picture(left, 5.05, 1.62, .44, .59, 'mag3', .002)
    k = s['boxes']; crates((k['x0'] + k['x1']) / 2, (k['d0'] + k['d1']) / 2, 0, 3)
    for x, y, a in ((2.12, 6.86, .2), (2.3, 6.78, .5)): f = Frame(x, y, math.sin(a), -math.cos(a)); box(f, -.045, .045, -.13, .13, 0, .035, PLAIN, 0xc8c2b4, .1, 'u', mesh=MG); box(f, -.042, .042, -.12, .05, .035, .09, PLAIN, 0x2a2c30, .1, 'u', mesh=MG)
    f = Frame(2.62, 1.95, .6, -.8); box(f, -.17, .17, -.17, .17, .002, .045, PLAIN, 0xb99a68, .05, 'u', mesh=MG); quad(f, [(-.12, .12, .046), (.12, .12, .046), (.12, -.12, .046), (-.12, -.12, .046)], (0, 0, 1), cell='plain', tint=0xa03028)
    [can(Frame(x, y, 0, -1), 0, 0, z, c, r, seg=10, arc=math.pi) for x, y, z, c in ((s['table']['x0'] + .93, s['table']['d0'] + .62, s['table']['h'], 'can6'), (2.86, 1.72, 0, 'can7'), (2.93, 1.8, 0, 'can6'))]
    keepsakes()

def keepsakes():
    """delivery, repo, heatwave, big_score, room_service, showroom, rush_hour, last_call."""
    s = SOL; T = TROPHIES; t = s['table']; h = t['h']; q = s['dresser']; hd = q['h']
    # Lou's cut: a few notes under the ashtray, the keys.
    f = Frame(t['x0'] + .62, t['d0'] + .3, .15, .99, h); m = T[0]
    for k in range(4): e = .02 * k; quad(f, [(-.08 + e, .05 + e / 2, .002 + k * .002), (.08 + e, .04 + e / 2, .002 + k * .002), (.08 + e, -.03 + e / 2, .002 + k * .002), (-.08 + e, -.02 + e / 2, .002 + k * .002)], (0, 0, 1), cell='note', mesh=m)
    bundle(m, f, .12, .0, 0, 2); ring(f, -.02, -.02, .012, [(.03, 0), (.05, 0), (.052, .022), (.046, .022), (.034, .008)], 0x5a4a3a, 12, .7, m)
    # A plate off one of Lou's trucks, screwed to the wall over the shelf; a hub cap beside it.
    m = T[1]; f = Frame(0, q['d0'], 1, 0); box(f, .42, .98, .004, .014, 1.86, 2.11, METAL, 0xc8c4b4, .5, 'b', mesh=m); quad(f, [(.425, .016, 1.865), (.975, .016, 1.865), (.975, .016, 2.105), (.425, .016, 2.105)], (0, 1, 0), cell='plate', mesh=m, gloss=.5)
    g = [(.19, .004), (.2, .03), (.16, .035), (.13, .02), (.06, .03), (.05, .055), (.001, .06)]; pts, nr, fs = [], [], []; n = 18
    for r0, o in g:
        for k in range(n): a = 2 * math.pi * k / n; pts.append(f.at(1.25 + math.sin(a) * r0, o, 1.98 + math.cos(a) * r0)); nr.append(f.dir(math.sin(a) * .5, 1, math.cos(a) * .5))
    m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(0xb8bcbe), GOODS, .95, 0, [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(g) - 1) for k in range(n)])
    # The Tiburones' own emblem, off the wall of their garage: a shark's jaw.
    m = T[2]; f = Frame(0, D, 0, -1); cx, cz = .75, 2.12; n = 20; bone = 0xe2d8bc; rim = lambda a, w: (cx + math.sin(a) * .26 * w, cz + math.cos(a) * .2 * w)
    pts, nr = [], []
    for k in range(n + 1):
        a = 2 * math.pi * k / n
        for w, o in ((1.16, .01), (1.12, .055), (1.0, .07), (.92, .03)): x, z = rim(a, w); pts.append(f.at(x, o, z)); nr.append(f.dir(math.sin(a) * (w - 1.04) * 6, 1, math.cos(a) * (w - 1.04) * 6))
    m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(bone), GOODS, .3, 0, [(k * 4 + i, (k + 1) * 4 + i, (k + 1) * 4 + i + 1, k * 4 + i + 1) for k in range(n) for i in range(3)])
    for j, (w0, w1, o) in enumerate(((.96, .66, .062), (.94, .72, .04))):
        for k in range(26):
            a = 2 * math.pi * (k + .5 * j) / 26
            if abs(math.sin(a)) > .97: continue
            p = [rim(a - .1, w0), rim(a + .1, w0), rim(a, w1)]; m.add([f.at(x, o, z) for x, z in p], [f.dir(math.sin(a) * .3 * q_, 1, math.cos(a) * .2) for q_ in (-1, 1, 0)], [cell_uv('plain', .5, .5)] * 3, lin(0xf4efe0), GOODS, .7, 0, [(0, 1, 2)])
    # The Big Score: a holdall by the bed that will not close.
    m = T[3]; f = Frame(2.02, 5.35, .3, -.95); L, w = .62, .3; n = 14; prof = [(.0, 0), (.15, 0), (.17, .1), (.15, .22), (.09, .29)]
    for sd in (-1, 1):
        pts, nr = [], []
        for k in range(n + 1):
            u = k / n; e = min(1, 4 * min(u, 1 - u) + .55); a = (u - .5) * L
            for o, z in prof: b_ = 1 + .05 * math.sin(k * 2.3 + z * 9); pts.append(f.at(a, sd * o * e * b_, z * (1 - .12 * math.sin(math.pi * u)))); nr.append(f.dir((u - .5) * 1.2, sd * (.4 if z < .25 else .2), .1 + z * 2))
        m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(0x2f3a30), GOODS, .1, 0, [(k * 5 + i, (k + 1) * 5 + i, (k + 1) * 5 + i + 1, k * 5 + i + 1) for k in range(n) for i in range(4)])
    for sd in (-1, 1): e = Frame(*f.at(sd * L / 2, 0, 0)[:2], *f.dir(sd, 0, 0)[:2]); quad(e, [(-.085, 0, 0), (.085, 0, 0), (.055, .0, .27), (-.055, .0, .27)], (0, 1, 0), GOODS, 0x2f3a30, .1, mesh=m)
    rr = random.Random(4)
    for k in range(9): bundle(m, Frame(*f.at(-.2 + (k % 4) * .125, -.045 + .05 * (k // 4 % 2), 0)[:2], rr.uniform(-.4, .4), -.95), -.08, .04, .2 + .028 * (k // 4) + rr.uniform(0, .012))
    # Hotel Salgado's robe on the wardrobe's shut door, its key on the hook with it.
    m = T[4]; q2 = s['wardrobe']; f = Frame(q2['x0'] + .98, q2['d0'] - .035, 0, -1); white = 0xe6dfcf
    def drape(c0, half, z0, z1, n, amp, turns, ph, tint, out=.0, belly=.02):
        """A hanging piece of cloth round c(z), half(t) wide: folds that open downwards."""
        pts, nr = [], []; rows = 9
        for j in range(rows + 1):
            t = j / rows; hw = half(t)
            for k in range(n + 1): u = 2 * k / n - 1; w = turns * u + ph; pts.append(f.at(c0(t) + hw * u, out + belly * math.sqrt(max(0, 1 - u * u)) * 2 + amp * (.25 + .75 * t) * math.sin(w), z0 + (z1 - z0) * t)); nr.append(f.dir(-amp * (.3 + .7 * t) * turns * math.cos(w) / hw + u * .5, 1, .1))
        m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(tint), GOODS, .02, 0, [(j * (n + 1) + k, j * (n + 1) + k + 1, (j + 1) * (n + 1) + k + 1, (j + 1) * (n + 1) + k) for j in range(rows) for k in range(n)])
    drape(lambda t: 0, lambda t: (.17 + .05 * min(1, t * 9)) * (1 - .12 * math.exp(-((t - .42) / .1) ** 2)) + .02 * t, 1.84, .72, 22, .014, 11, 0, white)
    for sd in (-1, 1): drape(lambda t, sd=sd: sd * (.2 + .055 * t), lambda t: .062 + .012 * t, 1.79, 1.17, 8, .006, 4, sd, 0xd9d1bf, .012); quad(f, [(sd * .055, .05, 1.845), (sd * .105, .044, 1.83), (sd * .03, .058, 1.4), (sd * -.01, .06, 1.4)][:: sd], (0, 1, 0), GOODS, 0xf4eee0, .02, mesh=m)
    box(f, -.19, .19, .012, .06, 1.35, 1.385, GOODS, 0xc9bfa8, .05, 'b', mesh=m); box(f, .03, .055, .058, .064, 1.08, 1.36, GOODS, 0xc9bfa8, .05, 'b', mesh=m); box(f, -.02, .02, .02, .05, 1.84, 1.88, METAL, BRASS, .8, mesh=m); quad(f, [(.085, .058, 1.56), (.15, .054, 1.56), (.15, .054, 1.62), (.085, .058, 1.62)], (0, 1, 0), GOODS, 0x7a1f3a, .1, mesh=m)
    # The yellow Nightjar GT, one to eighteen, on the dresser.
    m = T[5]; f = Frame(.27, q['d0'] + 1.08, .9, -.43, hd); box(f, -.15, .15, -.07, .07, 0, .018, LAM, DARK, .5, 'u', mesh=m); yel = 0xe8b818
    body = [(-.125, .036), (-.127, .055), (-.105, .067), (-.055, .07), (-.02, .094), (.035, .096), (.085, .074), (.12, .07), (.126, .05), (.124, .036)]; ws = [.05, .054, .055, .055, .043, .042, .053, .054, .05, .048]
    for sd in (-1, 1): m.add([f.at(a, sd * w_, z) for (a, z), w_ in zip(body, ws)], [f.dir(0, sd, .15)] * 10, [cell_uv('plain', .5, .5)] * 10, lin(yel), GOODS, .95, 0, [tuple(range(10))[:: -sd]])
    for i in range(9): (a, z), (b_, z2) = body[i], body[i + 1]; c = 0x14181c if i in (3, 5) else yel; quad(f, [(a, ws[i], z), (b_, ws[i + 1], z2), (b_, -ws[i + 1], z2), (a, -ws[i], z)], (-(z2 - z), 0, b_ - a), GOODS, c, .95, mesh=m)
    for sd in (-1, 1):
        quad(f, [(-.045, sd * .0545, .071), (.075, sd * .0545, .073), (.033, sd * .046, .091), (-.02, sd * .046, .09)][:: sd], (0, sd, .3), GOODS, 0x14181c, .95, mesh=m)
        for a in (-.078, .078): w_ = Frame(*f.at(a, sd * .05, 0)[:2], *f.dir(0, sd, 0)[:2], hd); m.add([w_.at(math.sin(x) * .024, .008, .042 + math.cos(x) * .024) for x in (2 * math.pi * k / 10 for k in range(10))], [w_.dir(0, 1, 0)] * 10, [cell_uv('plain', .5, .5)] * 10, lin(0x1a1a1b), GOODS, .3, 0, [tuple(range(10))]); m.add([w_.at(math.sin(x) * .014, .0095, .042 + math.cos(x) * .014) for x in (2 * math.pi * k / 8 for k in range(8))], [w_.dir(0, 1, 0)] * 8, [cell_uv('plain', .5, .5)] * 8, lin(0xc8ccd0), GOODS, .9, 0, [tuple(range(8))])
    # Rush Hour: what Vera pays, stacked on the table, for want of a bank that asks nothing.
    m = T[6]; f = Frame(t['x1'] - .06, t['d0'] + .14, 0, 1, h)
    for i in range(2):
        for j in range(3): bundle(m, f, i * .175, j * .083 - .02, 0, (5, 6, 4, 5, 3, 2)[i * 3 + j])
    # Last Call: the front page, framed, and what they drank to it.
    m = T[7]; f = Frame(0, 1.95, 1, 0); box(f, .1, .72, .004, .03, 1.25, 2.02, LAM, DARK, .5, 'b', mesh=m); quad(f, [(.14, .031, 1.29), (.68, .031, 1.29), (.68, .031, 1.98), (.14, .031, 1.98)], (0, 1, 0), cell='frontPage', mesh=m, gloss=.7)
    f = Frame(.2, q['d0'] + .16, 1, 0, hd); prof = [(.04, 0), (.043, .02), (.043, .15), (.016, .22), (.014, .28), (.018, .285), (.018, .31), (.001, .312)]; n = 12; pts, nr = [], []
    for rr_, z in prof:
        for k in range(n): a = 2 * math.pi * k / n; pts.append(f.at(math.sin(a) * rr_, math.cos(a) * rr_, z)); nr.append(f.dir(math.sin(a), math.cos(a), .2))
    fs = lambda i0, i1: [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(i0, i1) for k in range(n)]
    m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(0x1c3a24), GOODS, .95, 0, fs(0, 3)); m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(0xc09a3c), GOODS, .8, 0, fs(3, 7))

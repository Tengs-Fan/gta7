# surfaces.py <polyhaven dir> <out.png> <ambientcg dir>: the rooms' walls, floors and ceilings, 512 px squares one under another (rooms.py LAYERS).
import sys, random
from PIL import Image, ImageDraw, ImageFilter
import numpy as np
PH, OUT, ACG = sys.argv[1:4]
N = 512
def scan(name, gain=1.0):
    a = np.asarray(Image.open(f'{PH}/{name}/diff_1k.jpg').convert('RGB').resize((N, N), Image.LANCZOS)).astype(np.float32); return np.clip(a * gain, 0, 255)
def noise(seed, amp, blur=0):
    n = np.random.default_rng(seed).normal(0, 1, (N, N)).astype(np.float32)
    if blur:
        f = np.fft.fft2(n); k = np.fft.fftfreq(N); g = np.exp(-((k[:, None] ** 2 + k[None] ** 2) * (blur * 6) ** 2)); n = np.real(np.fft.ifft2(f * g)); n /= n.std()
    return n * amp
def grey(scan_, mean):
    """A scan's grain without its colour, about `mean`: tinted where it is used."""
    g = scan_.mean(axis=2); g = g / g.mean() * mean; return np.repeat(np.clip(g, 0, 255)[..., None], 3, 2)
plain = np.repeat((236 + noise(1, 2.5) + noise(2, 4, 8))[..., None], 3, 2)
# Vinyl tiles, a foot square, marbled, scuffed and waxed over the dirt.
v = np.zeros((N, N, 3), np.float32); g0 = np.random.default_rng(12); streak = noise(10, 1, 2.2); fine = noise(11, 1, .5)
for j in range(4):
    for i in range(4):
        col = np.array([198, 188, 166] if (i + j) % 2 else [150, 146, 136], np.float32) * g0.uniform(.95, 1.04); s = np.roll(streak, (i * 91, j * 57), (0, 1))[j * 128:j * 128 + 128, i * 128:i * 128 + 128]
        if (i + j) % 2: s = s.T
        v[j * 128:j * 128 + 128, i * 128:i * 128 + 128] = col + (s * 5)[..., None]
        v[j * 128:j * 128 + 2, i * 128:i * 128 + 128] *= .72; v[j * 128:j * 128 + 128, i * 128:i * 128 + 2] *= .72
v += (fine * 3)[..., None]; v *= (1 - .07 * np.clip(noise(13, 1, 6), 0, 2))[..., None]
im = Image.fromarray(np.clip(v, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
for _ in range(26): x, y, a = g0.uniform(0, N), g0.uniform(0, N), g0.uniform(0, 3.1); q = g0.uniform(8, 40); d.line([x, y, x + q * np.cos(a), y + q * np.sin(a)], fill=(112, 106, 96), width=1)
lino = np.asarray(im.filter(ImageFilter.GaussianBlur(.5))).astype(np.float32); tiles = scan('floor_tiles_06'); wood = scan('wood_floor')
plaster = grey(scan('painted_plaster_wall'), 225)
# Mineral-fibre ceiling, two panels each way in a white grid.
c = 226 + noise(3, 5) + noise(4, 4, 3); r = np.random.default_rng(5)
for _ in range(2600): x, y = r.integers(0, N, 2); c[y:y + r.integers(1, 3), x:x + r.integers(1, 4)] -= r.uniform(14, 46)
c = c[..., None] * np.array([1, .985, .95])
for k in (0, 256):
    for a, w, v in ((0, 8, 206), (8, 2, 120), (-2, 2, 150)): s = slice(k + a, k + a + w) if k + a >= 0 else slice(N + a, N); c[s] = v; c[:, s] = v
# Brushed metal, laminate, wall tiles, slotted shelf back.
m = np.random.default_rng(6).normal(0, 1, (N, N)); m = np.cumsum(m, axis=1); m -= np.linspace(0, 1, N)[None] * m[:, -1:]; m = m / m.std(); metal = np.repeat((205 + 5 * m + noise(7, 3))[..., None], 3, 2)
g = scan('wood_floor').mean(axis=2); row = np.asarray(Image.fromarray(g[40:92].astype(np.uint8)).resize((N, N), Image.BICUBIC)).astype(np.float32); lam = np.repeat((row / row.mean() * 200)[..., None], 3, 2)
t = np.full((N, N), 232.0) + noise(8, 1.6)
for j in range(8):
    y = j * 64
    for i in range(5): x = int((i + (j % 2) * .5) * 128) % N; t[y:y + 64, x:x + 128] += r.uniform(-7, 7); t[y:y + 64, x:x + 4] = 172
    t[y:y + 4] = 172; t[y + 4:y + 7] += 9
tile = np.repeat(t[..., None], 3, 2)
b = np.full((N, N), 214.0) + noise(9, 1.5)
yy, xx = np.mgrid[0:N, 0:N]; b[((xx % 32 - 16) ** 2 + (yy % 32 - 16) ** 2) < 16] = 70; peg = np.repeat(b[..., None], 3, 2)
# The bank's stone: cream marble slabs, polished black marble, travertine in courses; each slab cut from another part of its scan.
def stone(name, nx, ny, stagger=0, joint=.62, w=2, seed=0, gain=1.0, contrast=1.0, colour=1.0):
    a = np.asarray(Image.open(f'{ACG}/{name}/{name}_1K-JPG_Color.jpg').convert('RGB')).astype(np.float32); a = a.mean((0, 1)) + (a - a.mean((0, 1))) * contrast; a = a.mean(2, keepdims=True) + (a - a.mean(2, keepdims=True)) * colour; r = np.random.default_rng(seed); out = np.zeros((N, N, 3), np.float32); bw, bh = N // nx, N // ny
    for j in range(ny):
        for i in range(nx):
            q = a[(y := r.integers(0, 1024 - bh)):y + bh, (x := r.integers(0, 1024 - bw)):x + bw][::r.choice([-1, 1]), ::r.choice([-1, 1])] * r.uniform(.95, 1.04) * gain; q = q.copy(); q[:w] *= joint; q[:, :w] *= joint
            out[j * bh:(j + 1) * bh] = np.where(np.isin(np.arange(N), (np.arange(bw) + i * bw + (j % 2) * stagger) % N)[None, :, None], np.roll(np.tile(q, (1, nx, 1)), (j % 2) * stagger, 1), out[j * bh:(j + 1) * bh])
    return np.clip(out, 0, 255)
slab, black, courses = stone('Marble014', 2, 2, seed=1, contrast=.5, colour=.8), stone('Marble016', 1, 1, joint=.8, w=1, seed=2, gain=.9), stone('Travertine009', 2, 4, 128, .7, 2, 3, contrast=.8, colour=.55)
out = np.concatenate([plain, lino, tiles, wood, plaster, c, metal, lam, tile, peg, slab, black, courses])
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(OUT)
print([tuple(int(v) for v in l.reshape(-1, 3).mean(0)) for l in np.split(out, 13)])

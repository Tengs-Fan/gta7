# python -I ranges.py <out dir>: the mountains across the bay, worn by simulated rain, seen from the city at the middle.
# ranges_slope.png holds the ground's normal, x in its upper half and z in the lower; ranges_height.png the height over MAX_H. Both are
# grey: WebP keeps a grey picture's values, but a colour one's only at half the size, which put spikes of 300 m on the hills.
# ranges_diff.png is the colour of the ground: dry grass, scrub in the gullies and on the shaded side, bare rock and scree.
# All are polar: along the picture the bearing, up it the distance (farRange.ts has the same numbers), the first half of the
# bearings above the second.
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

N, SIZE = 2048, 19000.0
NEAR, FAR, MAX_H = 3000.0, 9000.0, 1000.0
FROM, SPAN = np.radians(32.0), np.radians(296.0)
W, H = 4096, 1024
rng = np.random.default_rng(7)
cell = SIZE / N


def noise(freq, seed):
    # Smooth value noise with `freq` cells across the map.
    r = np.random.default_rng(seed)
    k = int(np.ceil(freq)) + 4
    g = r.random((k, k)) * 2 - 1
    q = np.linspace(0, freq, N, endpoint=False) + 1
    y, x = np.meshgrid(q, q, indexing='ij')
    return ndimage.map_coordinates(g, [y, x], order=3, mode='nearest')


axis = (np.arange(N) + 0.5) * cell - SIZE / 2
X, Z = np.meshgrid(axis, axis)
R = np.hypot(X, Z)

# The crests: ridged noise over a slow warp, each octave kept to the high ground of the last.
wx, wz = noise(7, 1) * 420, noise(7, 2) * 420
def ridged(freq, seed):
    n = noise(freq, seed)
    n = ndimage.map_coordinates(n, [(np.arange(N)[:, None] + wz / cell), (np.arange(N)[None, :] + wx / cell)], order=1, mode='nearest')
    return (1 - np.abs(n) * 1.35).clip(0, 1) ** 2
h, amp, keep, freq = np.zeros((N, N)), 1.0, np.ones((N, N)), 6.5
for o in range(6):
    v = ridged(freq, 10 + o)
    h += v * amp * keep
    keep = (v * 1.9 + 0.12).clip(0, 1) * keep ** 0.3
    amp *= 0.56
    freq *= 2.07
h /= h.max()
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(((x - a) / (b - a)).clip(0, 1))
swell = 0.72 + 0.5 * noise(4, 40)
foot = smooth(3150, 4300, R + noise(14, 41) * 420)
main = smooth(4600, 7300, R + noise(9, 42) * 500)
h = (foot * (0.12 + 0.2 * h) + main * (0.12 + 0.85 * h) * swell.clip(0.35, 1.3)) * 860 * smooth(3080, 3700, R)
print('before rain', h.max())

# Rain on it: water runs down through pipes between the cells, takes ground where it runs fast and leaves it where it slows.
b = h.copy()
hard = 0.6 + 0.4 * rng.random((N, N))
water, sediment = np.zeros_like(b), np.zeros_like(b)
flux = np.zeros((4, N, N))
dt, g = 0.35, 9.8
shift = [(0, 1), (0, -1), (1, 1), (1, -1)]
total = np.zeros_like(b)
for step in range(420):
    if step < 330:
        water += dt * 0.025 * (0.5 + rng.random((N, N)))
    level = b + water
    for k, (a, s) in enumerate(shift):
        flux[k] = np.maximum(0, flux[k] * 0.97 + dt * g * 2.2 * (level - np.roll(level, -s, a)))
    out = flux.sum(0) * dt
    k = np.minimum(1, water * cell / np.maximum(out, 1e-9))
    flux *= k
    into = sum(np.roll(flux[k], s, a) for k, (a, s) in enumerate(shift))
    was = water
    water = np.maximum(0, water + dt * (into - flux.sum(0)) / cell)
    vx = (np.roll(flux[0], 1, 1) - flux[1] + flux[0] - np.roll(flux[1], -1, 1)) / 2
    vz = (np.roll(flux[2], 1, 0) - flux[3] + flux[2] - np.roll(flux[3], -1, 0)) / 2
    deep = np.maximum((was + water) / 2, 0.02)
    speed = np.minimum(np.hypot(vx, vz) / deep / cell, 9)
    gz, gx = np.gradient(b, cell)
    tilt = np.maximum(np.hypot(gx, gz) / np.sqrt(1 + gx * gx + gz * gz), 0.03)
    carry = 0.55 * tilt * speed * np.minimum(water * 3, 1)
    dig = np.where(carry > sediment, 0.35 * hard * (carry - sediment), 0.25 * (carry - sediment)) * dt * 9
    b -= dig
    sediment = np.maximum(0, sediment + dig)
    ux, uz = np.clip(vx / deep / cell, -4, 4), np.clip(vz / deep / cell, -4, 4)
    ii, jj = np.arange(N)[:, None] - uz * dt, np.arange(N)[None, :] - ux * dt
    sediment = ndimage.map_coordinates(sediment, [ii, jj], order=1, mode='nearest')
    water *= 1 - 0.02 * dt
    total += flux.sum(0)
    # What stands steeper than it can slides.
    if step % 6 == 0:
        for a, s in shift:
            d = b - np.roll(b, -s, a)
            m = np.maximum(0, d - 0.95 * cell) * 0.2
            b = b - m + np.roll(m, s, a)
print('after', b.min(), b.max(), 'moved', np.abs(b - h).mean())
run = np.log1p(total)
run = (run - run.min()) / (run.max() - run.min())

# Read round the city, the fine gullies laid on that the simulation's cells are too large for.
def polar(f, order=1):
    out = []
    for half in range(2):
        th = FROM + SPAN * (np.arange(W) + 0.5 + half * (W - 0)) / (2 * W)
        r = NEAR * (FAR / NEAR) ** ((np.arange(H // 2) + 0.5) / (H // 2))
        # Bearings from east (x) through south (z).
        x, z = r[:, None] * np.cos(th)[None], r[:, None] * np.sin(th)[None]
        out.append(ndimage.map_coordinates(f, [(z + SIZE / 2) / cell - 0.5, (x + SIZE / 2) / cell - 0.5], order=order, mode='nearest'))
    return np.concatenate(out)

b = np.maximum(b, 0)
fine = sum(noise(260 * 2 ** o, 70 + o) * 0.5 ** o for o in range(3))
fine = np.abs(fine)
gz, gx = np.gradient(ndimage.gaussian_filter(b, 0.6), cell)
steep = np.hypot(gx, gz)
c = b + fine * 9 * smooth(0.1, 0.6, steep)
gz, gx = np.gradient(c, cell)
n = np.dstack([-gx, np.ones_like(gx), -gz])
n /= np.linalg.norm(n, axis=2, keepdims=True)
hollow = ((ndimage.gaussian_filter(b, 7) - b) / 14).clip(-1, 1)

# Dry grass, scrub in the wet hollows and on the side away from the sun (north), rock where it is steep, scree under it.
grass = np.array([0.3, 0.232, 0.125]) * (1 + 0.18 * noise(60, 80))[..., None]
scrub = np.array([0.07, 0.086, 0.042])
rock = np.array([0.3, 0.245, 0.195]) * (1 + 0.2 * noise(180, 81))[..., None]
wet = smooth(0.6, 0.85, run + 0.35 * hollow + 0.18 * noise(150, 82) + 0.16 * noise(420, 83) + 0.28 * np.maximum(0, -n[..., 2]) - 0.0)
bare = smooth(0.62, 0.95, steep + 0.15 * noise(300, 84) + 0.0002 * b)
col = grass * (1 - bare[..., None]) + rock * bare[..., None]
col = col * (1 - (wet * 0.88)[..., None]) + scrub * (wet * 0.88)[..., None]
col *= (1 - 0.35 * hollow.clip(0, 1))[..., None]
print('scrub', wet[(R > 3500) & (R < 9000)].mean(), 'rock', bare[(R > 3500) & (R < 9000)].mean())

out = sys.argv[1]
enc = lambda v: (v.clip(0, 1) * 255 + 0.5).astype('uint8')
# Each half on its own: one's farthest row lies against the other's nearest.
hp = np.concatenate([ndimage.gaussian_filter(q, 1.4) for q in np.split(polar(b), 2)])
Image.fromarray(enc(hp / MAX_H).reshape(H // 2, 2, W // 2, 2).mean((1, 3)).round().astype('uint8')).save(f'{out}/ranges_height.png')
Image.fromarray(enc(np.concatenate([polar(n[..., 0]), polar(n[..., 2])]) * 0.5 + 0.5)).save(f'{out}/ranges_slope.png')
Image.fromarray(enc(np.dstack([polar(col[..., i]) for i in range(3)]) ** (1 / 2.2))).save(f'{out}/ranges_diff.png')
el = np.degrees(np.arctan2(hp.max(0), 6500)); print('height', hp.max(), 'elevation angles', np.percentile(el, [5, 50, 95]))

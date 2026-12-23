"""python tools/art/title_bg.py export [out]       (default public/assets/title)
python tools/art/title_bg.py preview <out.mp4> [music.mp3]
python tools/art/title_bg.py still <t> [out.png]

The title screen (approved by Suryansh on 22 Dec; version 2, without the Slayer).
The Wyrm's head looms out of the dark over a lava chasm, its horns framing the wordmark; embers rise,
mist drifts, a cold shaft of light falls from a crack in the ceiling. Every moving thing repeats with a
period that divides T = 12 s, so the loop has no seam (frame 360 == frame 0).

Native grid 480x270 (the game's own pixels). Lighting follows the maze art:
colour = albedo x quantise(light) with a 4x4 Bayer, then emissive on top, then a soft bloom.

export writes (see title.json and ASSETS.md):
  title_bg_loop.mp4    the background: 12 s seamless loop, no eyes, no menu, no sound; 960x540 (each game pixel is
                       a 2x2 block so the video's colour compression can't smear it), shown at 480x270
  title_bg_poster.png  frame 0 at 480x270, to show until the video can play
  title_wordmark.png   "WyrmGaze" + "RISE OF THE SLAYER" on transparent (also baked into the video)
  title_eyes.png/.json the eyes the engine draws on top: 21 look frames per eye + 3 blink overlays
  title.json           every number the title scene needs
The video needs ffmpeg on the PATH. Fonts are in tools/art/fonts/ (SIL Open Font License).
"""
import json
import math
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

W, H = 480, 270
FPS, T = 30, 12.0
NF = int(FPS * T)
FONTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts')
EYES = [(198, 106), (282, 106)]          # eye centres (the engine draws the eyes here)
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16.0
BAY = np.tile(BAYER, (H // 4 + 1, W // 4 + 1))[:H, :W]
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def C(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


def quantise(L, top=1.6, levels=7):
    return np.floor(np.clip(L, 0, top) * (levels / top) + BAY[..., None]) * (top / levels)


def smooth01(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ masks drawn at 4x, kept crisp
SS = 4


def blank():
    return Image.new('L', (W * SS, H * SS), 0)


def to_mask(im, thr=0.5):
    a = np.asarray(im, np.float32).reshape(H, SS, W, SS).mean((1, 3)) / 255
    return a >= thr


def poly(im, pts):
    ImageDraw.Draw(im).polygon([(x * SS, y * SS) for x, y in pts], fill=255)


def tube(im, pts, r0, r1, steps=80):
    """a tapered horn/tail along a quadratic or cubic Bezier"""
    d = ImageDraw.Draw(im)
    n = len(pts) - 1
    for k in range(steps + 1):
        t = k / steps
        x = sum(math.comb(n, i) * (1 - t) ** (n - i) * t ** i * pts[i][0] for i in range(n + 1))
        y = sum(math.comb(n, i) * (1 - t) ** (n - i) * t ** i * pts[i][1] for i in range(n + 1))
        r = (r0 + (r1 - r0) * t) * SS
        d.ellipse([x * SS - r, y * SS - r, x * SS + r, y * SS + r], fill=255)


def mirror(pts):
    return [(480 - x, y) for x, y in pts]


def dome(mask, R):
    d = ndi.distance_transform_edt(mask)
    return np.sqrt(np.clip(d / R, 0, 1)) * R * 0.6


def normals(h, k=1.0):
    hy, hx = np.gradient(ndi.gaussian_filter(h, 0.7))
    n = np.dstack([-hx * k, -hy * k, np.ones_like(h)])
    return n / np.linalg.norm(n, axis=2, keepdims=True)


def point_light(n, hz, src, radius, power=1.5):
    """lambert x falloff for a point light at src=(x, y, z)"""
    lx, ly, lz = src[0] - xx, src[1] - yy, src[2] - hz
    dist = np.sqrt(lx * lx + ly * ly + lz * lz) + 1e-6
    lam = np.clip((n[..., 0] * lx + n[..., 1] * ly + n[..., 2] * lz) / dist, 0, 1)
    return lam * np.clip(1 - dist / radius, 0, 1) ** power


def fbm(seed, scale, octaves=4):
    rng = np.random.default_rng(seed)
    out = np.zeros((H, W), np.float32); amp = 1.0; tot = 0
    for o in range(octaves):
        s = scale / (2 ** o)
        g = rng.random((int(H / s) + 3, int(W / s) + 3)).astype(np.float32)
        out += amp * ndi.zoom(g, s, order=3)[:H, :W]; tot += amp; amp *= 0.5
    return out / tot


# ------------------------------------------------------------------ the scene's static parts
def build_scene():
    S = {}
    rng = np.random.default_rng(7)

    # far cave wall + stalactites
    rock = fbm(3, 24)
    wall_alb = C('#2a2436') * (0.75 + 0.5 * rock)[..., None]
    cracks = fbm(5, 6) > 0.66
    wall_alb[cracks] *= 0.55
    im = blank()
    x = 0
    while x < 480:
        w = rng.integers(10, 26); L = rng.integers(14, 70) * (0.5 if 150 < x < 330 else 1)
        poly(im, [(x, -2), (x + w, -2), (x + w * rng.uniform(0.4, 0.6), L)])
        x += w * rng.uniform(0.6, 1.1)
    stal = to_mask(im)
    h_wall = rock * 6 + dome(stal, 6) * 1.5
    wall_alb[stal] = C('#221c2c') * (0.8 + 0.4 * rock[stal])[..., None]

    # foreground pillars, left and right
    im = blank()
    poly(im, [(0, 0), (52, 0), (44, 40), (58, 90), (40, 150), (56, 200), (70, 270), (0, 270)])
    poly(im, mirror([(0, 0), (48, 0), (56, 50), (40, 100), (54, 160), (42, 215), (62, 270), (0, 270)]))
    pillars = to_mask(im)

    # the wyrm: body coils in the dark at both sides
    im = blank()
    tube(im, [(30, 250), (60, 150), (150, 175), (160, 250)], 26, 20)
    tube(im, [(450, 245), (420, 160), (330, 170), (318, 248)], 26, 20)
    for (pts, rr) in (([(30, 250), (60, 150), (150, 175), (160, 250)], 26), ([(450, 245), (420, 160), (330, 170), (318, 248)], 26)):
        for k in range(1, 9):
            t = k / 9.5
            bx = sum(math.comb(3, i) * (1 - t) ** (3 - i) * t ** i * pts[i][0] for i in range(4))
            by = sum(math.comb(3, i) * (1 - t) ** (3 - i) * t ** i * pts[i][1] for i in range(4))
            r = rr + (20 - rr) * t
            poly(im, [(bx - 5, by - r + 3), (bx + 1, by - r - 9), (bx + 5, by - r + 3)])
    coils = to_mask(im) & ~pillars

    # the head, front view
    head = blank()
    face = [(240, 58), (268, 60), (300, 68), (326, 84), (346, 102), (338, 120), (316, 136), (298, 150),
            (286, 164), (278, 176), (264, 184), (240, 187)]
    poly(head, face + mirror(face[::-1]))
    # cheek fins: three spikes per side
    for (a, b, tip) in [((338, 98), (346, 110), (390, 100)), ((334, 112), (334, 124), (378, 128)),
                        ((318, 126), (310, 140), (348, 150))]:
        poly(head, [a, tip, b]); poly(head, mirror([a, tip, b]))
    headm = to_mask(head)
    brow = blank()
    for side in (1, -1):
        pts = [(244, 86), (262, 80), (300, 76), (334, 84), (330, 94), (300, 92), (262, 98), (246, 98)]
        poly(brow, pts if side == 1 else mirror(pts))
    browm = to_mask(brow)
    horn = blank()
    HORN = [(208, 74), (160, 96), (100, 92), (64, 44)]
    tube(horn, HORN, 12, 1.2)
    tube(horn, mirror(HORN), 12, 1.2)
    hornm = to_mask(horn) & ~headm
    # small spikes along the top of the head
    spk = blank()
    for x0, h0 in ((224, 10), (240, 14), (256, 10)):
        poly(spk, [(x0 - 5, 64), (x0, 64 - h0), (x0 + 5, 64)])
    spikem = to_mask(spk) & ~headm
    fang = blank()
    for x0 in (218, 262):
        s = 1 if x0 < 240 else -1
        poly(fang, [(x0 - 5, 177), (x0 + 5, 177), (x0 + 3 * s, 188), (x0 + s * 1, 198), (x0 - 2 * s, 187)])
    fangm = to_mask(fang)
    nost = blank()
    for x0 in (229, 251):
        s = -1 if x0 < 240 else 1
        poly(nost, [(x0 - 4 * s, 163), (x0 + 3 * s, 165), (x0 + 5 * s, 170), (x0 - 1 * s, 169)])
    nostm = to_mask(nost)
    sock = blank()
    for (ex, ey) in EYES:
        s = -1 if ex < 240 else 1
        poly(sock, [(ex - 20 * s, ey - 6 * 1), (ex, ey - 9), (ex + 18 * s, ey - 3), (ex + 20 * s, ey + 2),
                    (ex, ey + 9), (ex - 18 * s, ey + 6)])
    sockm = to_mask(sock)

    wyrm = headm | browm | hornm | spikem | fangm
    # height field
    h = np.zeros((H, W), np.float32)
    h_head = dome(headm, 34) * 1.2
    # the snout bulges forward toward its tip
    h_head += headm * smooth01(110, 180, yy) * 8
    # a ridge down the bridge of the nose
    h_head += headm * np.exp(-((xx - 240) / 7) ** 2) * smooth01(84, 104, yy) * (1 - smooth01(160, 176, yy)) * 7
    h_brow = dome(browm, 6) * 2 + browm * 16
    h_horn = dome(hornm, 8) * 1.5 + hornm * 4
    h_coil = dome(coils, 22) * 1.3
    h = np.maximum.reduce([h_head, h_brow, h_horn, dome(spikem, 4) + spikem * 8, dome(fangm, 3) + fangm * 14, h_coil])
    h -= ndi.gaussian_filter(sockm.astype(np.float32), 2) * 10          # the eye sockets sink in
    h -= ndi.gaussian_filter(nostm.astype(np.float32), 1) * 6

    # scales: a small offset-row pattern on the head, big on the coils
    def scales(cw, ch, strength):
        r = (yy // ch).astype(int)
        u = (xx + (r % 2) * cw / 2) % cw / cw - 0.5
        v = (yy % ch) / ch
        bump = np.clip(1 - (u * 2) ** 2 - (1 - v) ** 2 * 0.9, 0, 1)
        return bump * strength
    h += np.where(headm, scales(6, 4, 1.6), 0) + np.where(coils, scales(10, 7, 2.6), 0)

    # albedo
    alb = wall_alb.copy()
    pil = C('#18141e') * (0.8 + 0.4 * fbm(11, 10))[..., None]
    alb[pillars] = pil[pillars]
    sc = C('#7a2a2c') * (0.75 + 0.5 * fbm(13, 5))[..., None]
    edge = (h - ndi.gaussian_filter(h, 1.0)) < -0.25                     # scale seams read darker
    sc[edge] *= 0.6
    alb[coils] = sc[coils]; alb[headm] = sc[headm]; alb[browm] = sc[browm] * 0.9
    hornc = C('#a08c70')[None, None] * (0.8 + 0.4 * fbm(17, 4))[..., None]
    ring = (np.sin((xx * 0.7 + yy * 1.1) * 0.9) > 0.6)
    hornc[ring] *= 0.75
    alb[hornm] = hornc[hornm]; alb[spikem] = C('#5a4e44')
    alb[fangm] = C('#d8cdb4')
    alb[sockm] = C('#0c0608')
    alb[nostm] = C('#100608')

    # height everywhere else: the wall is far back
    hz = np.where(wyrm | coils, h + 40, np.where(pillars, dome(pillars, 20) + 60, h_wall))
    n = normals(np.where(wyrm | coils | pillars, hz, h_wall), 1.0)

    # light components (scalar maps, coloured later)
    lava_src = (240, 330, 30)
    L_lava = point_light(n, hz, lava_src, 360, 1.1) * 2.4
    L_lava = np.where(wyrm | coils | pillars, L_lava, L_lava * 0.55)
    # light rises from the chasm: the bottom of the screen is brighter
    L_lava *= (0.35 + 0.65 * smooth01(40, 270, yy))
    L_eye = np.zeros((H, W), np.float32)
    for (ex, ey) in EYES:
        L_eye += point_light(n, hz, (ex, ey + 4, hz[ey, ex] + 4), 62, 1.2) * 2.4
    L_eye *= (wyrm | coils)
    L_eye[sockm] = 0
    # a cold shaft of light from a crack in the ceiling
    shaft = smooth01(0, 1, 1 - np.abs((xx - (395 - 0.30 * yy)) / (18 + 0.12 * yy)))
    L_shaft = shaft * point_light(n, hz, (420, -200, 200), 900, 0.3) * 0.9 * (0.3 + 0.7 * smooth01(0, 60, 270 - yy))

    # rim light: silhouette edges that face the lava (below, centre) glow; edges facing up-right catch the cold shaft
    M = (wyrm | coils) & ~sockm
    dd = ndi.distance_transform_edt(M)
    band = np.where(dd <= 1.0, 1.0, np.where(dd <= 2.0, 0.55, np.where(dd <= 3.0, 0.2, 0.0))) * M
    Ms = ndi.gaussian_filter(M.astype(np.float32), 1.5)
    gy, gx = np.gradient(Ms)
    nn = np.hypot(gx, gy) + 1e-6
    ox, oy = -gx / nn, -gy / nn
    lx, ly = 240 - xx, 330 - yy
    ll = np.hypot(lx, ly)
    R_lava = band * np.clip((ox * lx + oy * ly) / ll, 0, 1) ** 1.3 * (0.4 + 0.6 * smooth01(30, 230, yy))
    R_cold = band * np.clip(ox * 0.55 - oy * 0.84, 0, 1) ** 2 * 0.5
    # horns and head are separate forms: their meeting line gets a small rim too
    hb = hornm & ndi.binary_dilation(headm | browm, np.ones((3, 3)))
    R_lava = R_lava + hb * 0.4
    S.update(R_lava=R_lava, R_cold=R_cold)
    # the fire inside: a seam between the closed jaws, and the nostrils
    S['mouth'] = headm & (np.abs(yy - (177 + 6 * ((xx - 240) / 26) ** 2)) < 0.7) & (np.abs(xx - 240) < 25) & ~fangm
    S.update(alb=alb, L_lava=L_lava, L_eye=L_eye, L_shaft=L_shaft, shaft=shaft,
             wyrm=wyrm, coils=coils, pillars=pillars, headm=headm, sockm=sockm, nostm=nostm, fangm=fangm)

    return S


# ------------------------------------------------------------------ the wordmark
def wordmark():
    ft = ImageFont.truetype(f'{FONTS}/NewRocker-Regular.ttf', 58)
    txt = 'WyrmGaze'
    bb = ft.getbbox(txt)
    im = Image.new('L', (bb[2] + 20, bb[3] + 20), 0)
    ImageDraw.Draw(im).text((10, 6), txt, font=ft, fill=255)
    m = np.asarray(im) > 110
    ys, xs = np.nonzero(m)
    m = m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    m = np.pad(m, 4)
    h, w = m.shape
    # cap-height gradient (descender of the y keeps going darker)
    ramp = [C('#fff2b8'), C('#ffd558'), C('#ffa83a'), C('#f0702a'), C('#c83a22'), C('#8a1c22')]
    rows = np.arange(h)[:, None].repeat(w, 1).astype(np.float32)
    top, base = 4, 4 + 40
    v = np.clip((rows - top) / (base - top), 0, 1.15) * (len(ramp) - 1)
    bay = np.tile(BAYER, (h // 4 + 1, w // 4 + 1))[:h, :w]
    idx = np.clip(np.floor(v + bay * 0.9 - 0.45).astype(int), 0, len(ramp) - 1)
    rgb = np.stack(ramp)[idx]
    up = m & ~np.roll(m, 1, 0)
    lf = m & ~np.roll(m, 1, 1)
    dn = m & ~np.roll(m, -1, 0)
    rgb[up | lf] = rgb[up | lf] * 0.4 + C('#fffbe8') * 0.6
    rgb[dn] *= 0.62
    o1 = ndi.binary_dilation(m, np.ones((3, 3))) & ~m
    o2 = ndi.binary_dilation(m | o1, [[0, 1, 0], [1, 1, 1], [0, 1, 0]]) & ~(m | o1)
    shadow = np.roll(np.roll(m | o1 | o2, 3, 0), 1, 1) & ~(m | o1 | o2)
    out = np.zeros((h, w, 4), np.float32)
    out[shadow] = [0.02, 0.0, 0.02, 0.85]
    out[o2] = np.r_[C('#5a1420'), 1]
    out[o1] = np.r_[C('#16060c'), 1]
    out[m, :3] = rgb[m]; out[m, 3] = 1
    return out, m


def subtitle():
    ft = ImageFont.truetype(f'{FONTS}/Cinzel-Bold.ttf', 12)
    txt = 'RISE OF THE SLAYER'
    x = 4; widths = []
    im = Image.new('L', (260, 24), 0); d = ImageDraw.Draw(im)
    for ch in txt:
        d.text((x, 4), ch, font=ft, fill=255)
        x += ft.getlength(ch) + (2 if ch != ' ' else 3)
    m = np.asarray(im) > 100
    ys, xs = np.nonzero(m); m = np.pad(m[ys.min():ys.max() + 1, xs.min():xs.max() + 1], 2)
    h, w = m.shape
    rows = np.arange(h)[:, None].repeat(w, 1)
    rgb = np.where((rows < h / 2)[..., None], C('#e8eef8'), C('#9aa6c0'))
    o1 = ndi.binary_dilation(m, np.ones((3, 3))) & ~m
    out = np.zeros((h, w, 4), np.float32)
    out[o1] = np.r_[C('#0e0a16'), 1]
    out[m, :3] = rgb[m]; out[m, 3] = 1
    return out


def paste(dst, src, x0, y0):
    h, w = src.shape[:2]
    h, w = min(h, dst.shape[0] - y0), min(w, dst.shape[1] - x0)
    src = src[:h, :w]
    a = src[..., 3:4]
    dst[y0:y0 + h, x0:x0 + w] = dst[y0:y0 + h, x0:x0 + w] * (1 - a) + src[..., :3] * a


def text_layer():
    """RGBA 480x270: the wordmark, the subtitle and its ornaments. Returns (layer, wordmark box, wordmark mask)."""
    lay = np.zeros((H, W, 4), np.float32)
    wm, wm_m = wordmark()
    h, w = wm.shape[:2]
    wx, wy = (W - w) // 2, 10
    lay[wy:wy + h, wx:wx + w] = wm
    sub = subtitle()
    sx, sy0 = (W - sub.shape[1]) // 2, wy + h + 1
    reg = lay[sy0:sy0 + sub.shape[0], sx:sx + sub.shape[1]]
    a = sub[..., 3:4]
    reg[:] = reg * (1 - a) + sub * a
    sy = sy0 + sub.shape[0] // 2
    for s in (-1, 1):
        x0 = 240 + s * (sub.shape[1] // 2 + 6)
        for k in range(24):
            lay[sy, x0 + s * k] = np.r_[C('#9aa6c0') * (1 - k / 30), 1]
        for dx, dy in ((0, -2), (-1, -1), (1, -1), (-2, 0), (2, 0), (-1, 1), (1, 1), (0, 2), (0, -1), (0, 1), (-1, 0),
                       (1, 0), (0, 0)):
            col = C('#c8402a') if (dx, dy) == (0, 0) else C('#e8eef8') if abs(dx) + abs(dy) == 2 else C('#9aa6c0')
            lay[sy + dy, x0 + s * 28 + dx] = np.r_[col, 1]
    return lay, (wx, wy, wx + w, wy + h), wm_m


# ------------------------------------------------------------------ moving things (all periodic in T)
def make_embers(n=70, seed=21):
    rng = np.random.default_rng(seed)
    E = []
    for _ in range(n):
        E.append(dict(x0=rng.uniform(60, 420), y0=rng.uniform(250, 280), rise=rng.uniform(90, 230),
                      drift=rng.uniform(-30, 30), amp=rng.uniform(2, 8), wig=rng.integers(1, 4),
                      life=T / rng.choice([2, 3, 4]), ph=rng.random(), big=rng.random() < 0.18,
                      psi=rng.random()))
    return E


def make_mist(seed, n, y0, y1, w, h, speed_px, alpha):
    rng = np.random.default_rng(seed)
    return [dict(x0=rng.uniform(-40, 520), y=rng.uniform(y0, y1), w=rng.uniform(*w), h=rng.uniform(*h),
                 life=T / rng.choice([1, 2]), ph=rng.random(), sp=speed_px * rng.uniform(0.7, 1.3),
                 a=alpha * rng.uniform(0.6, 1.0)) for _ in range(n)]


def mist_density(blobs, t):
    D = np.zeros((H, W), np.float32)
    for b in blobs:
        u = (t / b['life'] + b['ph']) % 1.0
        cx = b['x0'] + b['sp'] * (u - 0.5) * b['life']
        a = b['a'] * math.sin(math.pi * u) ** 1.5
        x0, x1 = int(max(cx - 2 * b['w'], 0)), int(min(cx + 2 * b['w'], W))
        y0, y1 = int(max(b['y'] - 2 * b['h'], 0)), int(min(b['y'] + 2 * b['h'], H))
        if x1 <= x0 or y1 <= y0: continue
        gx = np.exp(-((np.arange(x0, x1) - cx) / b['w']) ** 2)
        gy = np.exp(-((np.arange(y0, y1) - b['y']) / b['h']) ** 2)
        D[y0:y1, x0:x1] += a * gy[:, None] * gx[None, :]
    return D


def make_motes(n=26, seed=33):
    rng = np.random.default_rng(seed)
    return [dict(y0=rng.uniform(0, 270), off=rng.uniform(-0.8, 0.8), ph=rng.random(), tw=rng.integers(2, 5),
                 fall=rng.choice([-1, 1]) * rng.uniform(20, 50)) for _ in range(n)]


class Title:
    def __init__(self):
        self.S = build_scene()
        self.embers = make_embers()
        self.mist_lo = make_mist(41, 26, 196, 240, (30, 70), (5, 10), 34, 0.55)
        self.mist_hi = make_mist(43, 14, 120, 175, (40, 90), (6, 12), -22, 0.35)
        self.motes = make_motes()
        self.text, self.wm_box, self.wm_m = text_layer()
        x0, y0, x1, y1 = self.wm_box
        g = np.zeros((H, W), np.float32)
        g[y0:y1, x0:x1] = self.wm_m
        self.wm_glow = ndi.gaussian_filter(g, 6)

    def frame(self, t, eyes=None, menu=None):
        S = self.S
        tau = 2 * math.pi * t / T
        lava = 1.0 + 0.10 * math.sin(tau * 2) + 0.05 * math.sin(tau * 5 + 1.3)
        breath = 0.5 - 0.5 * math.cos(tau * 2)                 # 0..1 twice per loop

        # light
        amb = C('#2a2640') * 0.9
        Lr = (amb[None, None] + S['L_lava'][..., None] * C('#ff7a38') * lava
              + S['L_eye'][..., None] * C('#ff5a24') * (0.85 + 0.3 * breath)
              + S['L_shaft'][..., None] * C('#8aa4ff')
              + S['R_lava'][..., None] * C('#ff8a40') * 1.5 * lava
              + S['R_cold'][..., None] * C('#9ab0ff') * 0.8)
        img = S['alb'] * quantise(Lr)

        # heat haze rising from the lava chasm
        haze = smooth01(170, 270, yy) * np.exp(-((xx - 260) / 190) ** 2) * (0.85 + 0.15 * lava)
        hq = np.floor(haze * 4 + BAY) / 4
        img = img + hq[..., None] * C('#ff6a2a') * 0.22

        # mist: dithered, lit warm from below (low) and cold (high)
        for blobs, col, lit in ((self.mist_hi, C('#6a5a9a'), 0.6), (self.mist_lo, C('#c07050'), 1.0)):
            D = mist_density(blobs, t)
            q = np.floor(np.clip(D, 0, 1) * 3 + BAY) / 3 * 0.5
            img = img * (1 - q[..., None]) + col * (lit * (0.8 + 0.2 * lava)) * q[..., None]

        # the shaft itself, faint in the air
        sh = np.floor(S['shaft'] * 3 + BAY) / 3 * 0.06
        img = img + sh[..., None] * C('#9ab0ff')

        emis = np.zeros((H, W, 3), np.float32)
        # glow of the eyes' light in the sockets (the eyes themselves are the engine's)
        for (ex, ey) in EYES:
            g = np.exp(-(((xx - ex) / 16) ** 2 + ((yy - ey) / 8) ** 2))
            emis += g[..., None] * C('#ff4a1a') * 0.25 * (0.85 + 0.3 * breath)

        fire = (0.45 + 0.55 * breath) * (0.9 + 0.1 * lava)
        emis[S['nostm']] += C('#ff6a20') * 0.9 * fire
        emis[S['mouth']] += C('#ff8a30') * 0.6 * fire

        # nostril breath: twice a loop, a puff of smoke with sparks drifting down and out
        for k, nx in enumerate((226, 254)):
            s = -1 if nx < 240 else 1
            for j in range(5):
                u = ((t / (T / 2)) + j * 0.03 - 0.25) % 1.0
                if u > 0.5: continue
                v = u / 0.5
                px = nx + s * (4 + 26 * v) + 3 * math.sin(v * 7 + j)
                py = 192 + 22 * v + j * 1.5
                a = math.sin(math.pi * v) * 0.30
                g = np.exp(-(((xx - px) / (4 + 8 * v)) ** 2 + ((yy - py) / (3 + 5 * v)) ** 2))
                q = np.floor(g * a * 6 + BAY) / 6
                img = img * (1 - q[..., None] * 0.7) + q[..., None] * 0.7 * C('#7a5a5a') * (0.8 + 0.4 * lava)

        # embers
        for e in self.embers:
            u = (t / e['life'] + e['ph']) % 1.0
            x = e['x0'] + e['drift'] * u + e['amp'] * math.sin(2 * math.pi * (u * e['wig'] + e['psi']))
            y = e['y0'] - e['rise'] * u
            if not (0 <= x < W and 0 <= y < H): continue
            fade = min(1.0, u / 0.08) * (1 - u) ** 1.2
            hot = 1 - u
            col = C('#fff0a0') * hot + C('#ff5020') * (1 - hot)
            twk = 0.75 + 0.25 * math.sin(2 * math.pi * (u * 9 + e['psi']))
            ix, iy = int(x), int(y)
            emis[iy, ix] += col * fade * twk * 1.4
            if e['big']:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    if 0 <= ix + dx < W and 0 <= iy + dy < H:
                        emis[iy + dy, ix + dx] += col * fade * twk * 0.45

        # dust motes in the cold shaft
        for m in self.motes:
            u = (t / T + m['ph']) % 1.0
            y = (m['y0'] + m['fall'] * u * 1.0) % 270
            cx = 395 - 0.30 * y + m['off'] * (18 + 0.12 * y)
            x = cx + 3 * math.sin(2 * math.pi * (u * 2 + m['ph']))
            tw = 0.5 + 0.5 * math.sin(2 * math.pi * (u * m['tw'] + m['ph']))
            if 0 <= x < W:
                emis[int(y), int(x)] += C('#cfdcff') * 0.5 * tw

        # wordmark + subtitle, the wordmark's glow, and once a loop a glint sweeping across it
        emis += self.wm_glow[..., None] * C('#ff3a1a') * (0.55 + 0.15 * lava)
        a = self.text[..., 3:4]
        img = img * (1 - a) + self.text[..., :3] * a
        x0, y0, x1, y1 = self.wm_box
        g0, g1 = 1.0, 2.2
        if g0 <= t % T <= g1:
            p = (t % T - g0) / (g1 - g0)
            h, w = y1 - y0, x1 - x0
            gx = -20 + p * (w + 40)
            r = np.arange(h)[:, None]; c = np.arange(w)[None, :]
            band = (np.abs((c - gx) + (r - h / 2) * 0.5) < 3.5) & self.wm_m
            reg = img[y0:y1, x0:x1]
            reg[band] = reg[band] * 0.3 + C('#fffbe8') * 0.9

        if eyes is not None:
            draw_eyes(img, emis, *eyes)
        if menu is not None:
            draw_menu(img, *menu)

        # vignette, bloom
        vig = 1 - 0.55 * (((xx - 240) / 240) ** 2 * 0.9 + ((yy - 135) / 135) ** 2 * 0.5)
        img = img * vig[..., None]
        img = img + emis
        bright = np.clip(emis, 0, None)
        bloom = ndi.gaussian_filter(bright, (2.5, 2.5, 0)) * 0.6 + ndi.gaussian_filter(bright, (9, 9, 0)) * 0.45
        img = img + bloom
        return np.clip(img, 0, 1)


# ------------------------------------------------------------------ title eyes (drawn by the engine on top of the video)
LOOK_X, LOOK_Y = 3, 1               # pupil steps: x -3..3 and y -1..1, 2 px per step
LIDS = {'lid1': 0.35, 'lid2': 0.7, 'shut': 1.0}
SIDES = ('left', 'right')


def eye_masks():
    out = []
    for (ex, ey) in EYES:
        s = -1 if ex < 240 else 1      # s = outward direction
        im = blank()
        poly(im, [(ex - 16 * s, ey + 3), (ex - 8 * s, ey - 3), (ex + 2 * s, ey - 6), (ex + 12 * s, ey - 7),
                  (ex + 17 * s, ey - 6), (ex + 12 * s, ey + 1), (ex + 2 * s, ey + 5), (ex - 8 * s, ey + 6)])
        out.append(to_mask(im))
    return out


EYE_M = eye_masks()


def eye_box(k):
    ys, xs = np.nonzero(EYE_M[k])
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def eye_look(k, ix, iy):
    """eye k with its slit pupil at step (ix, iy): RGBA crop of the eye's box, and which pixels glow"""
    ex, ey = EYES[k]
    x0, y0, x1, y1 = eye_box(k)
    sl = (slice(y0, y1), slice(x0, x1))
    X, Y, m = xx[sl], yy[sl], EYE_M[k][sl]
    d = np.hypot((X - ex) / 14, (Y - ey) / 6)
    ramp = np.stack([C('#fff2a0'), C('#ffc040'), C('#ff8020'), C('#e83a1a'), C('#a01818')])
    col = ramp[np.clip(np.floor(d * 3.2 + BAY[sl] * 0.8).astype(int), 0, 4)]
    px, py = ex + 2 * ix, ey - 0.5 + 2 * iy
    pupil = (np.abs(X - px) < (1.6 - 1.1 * np.clip(np.abs(Y - py) / 6.5, 0, 1))) & (np.abs(Y - py) < 7) & m
    rim = (EYE_M[k] & ~ndi.binary_erosion(EYE_M[k]))[sl]
    col[rim] *= 0.55
    hl = (np.abs(X - (ex - 5)) < 1) & (np.abs(Y - (ey - 3)) < 1) & m & ~pupil
    col[hl] = C('#fffce8')
    col[pupil] = C('#140406')
    rgba = np.zeros(m.shape + (4,), np.float32)
    rgba[m, :3] = col[m]; rgba[m, 3] = 1
    return rgba, m & ~pupil


def eye_lid(k, lid):
    """RGBA overlay for a blink: the lid covers the eye from the top down (lid 0..1)"""
    x0, y0, x1, y1 = eye_box(k)
    m = EYE_M[k][y0:y1, x0:x1]
    rows = np.arange(y1 - y0)[:, None].repeat(x1 - x0, 1)
    shut = m & (rows < (y1 - y0) * lid) if lid < 1 else m
    edge = m & ~shut & np.roll(shut, 1, 0)
    rgba = np.zeros(m.shape + (4,), np.float32)
    rgba[shut] = np.r_[C('#3a1218'), 1]
    rgba[edge] = np.r_[C('#1a0608'), 1]
    return rgba


def lid_frame(lid):
    return None if lid < 0.17 else 'lid1' if lid < 0.52 else 'lid2' if lid < 0.85 else 'shut'


def draw_eyes(img, emis, look, lid):
    """the preview's eyes, from the same frames the game gets. look = (x, y) in -1..1, lid = 0 open .. 1 shut"""
    ix, iy = int(round(look[0] * LOOK_X)), int(round(look[1] * LOOK_Y))
    lf = lid_frame(lid)
    for k in range(2):
        x0, y0, x1, y1 = eye_box(k)
        rgba, glow = eye_look(k, ix, iy)
        ri, re = img[y0:y1, x0:x1], emis[y0:y1, x0:x1]
        a = rgba[..., 3] > 0
        ri[a & glow] = 0
        ri[a & ~glow] = rgba[a & ~glow, :3]
        re[glow] += rgba[glow, :3] * 0.95
        if lf:
            o = eye_lid(k, LIDS[lf])
            oa = o[..., 3] > 0
            ri[oa] = o[oa, :3]; re[oa] = 0


MENU_ITEMS = ['New Game', 'Continue Game', 'Options', 'Exit']
MENU_Y0, MENU_DY = 205, 13
_menu_cache = {}


def text_img(s, col, size=12, font='Cinzel-Bold.ttf'):
    key = (s, tuple(col), size, font)
    if key in _menu_cache: return _menu_cache[key]
    ft = ImageFont.truetype(f'{FONTS}/{font}', size)
    bb = ft.getbbox(s)
    im = Image.new('L', (bb[2] + 6, bb[3] + 6), 0)
    ImageDraw.Draw(im).text((3, 2), s, font=ft, fill=255)
    m = np.asarray(im) > 110
    o = ndi.binary_dilation(m, np.ones((3, 3))) & ~m
    out = np.zeros(m.shape + (4,), np.float32)
    out[o] = [0.03, 0.02, 0.05, 1]
    out[m, :3] = col; out[m, 3] = 1
    _menu_cache[key] = out
    return out


def draw_menu(img, sel, cursor):
    for i, s in enumerate(MENU_ITEMS):
        col = C('#ffd36e') if i == sel else C('#8a8496') if i == 1 else C('#e8e0d0')
        lab = f'>  {s}  <' if i == sel else s
        t = text_img(lab, col)
        paste(img, t, 240 - t.shape[1] // 2, MENU_Y0 + i * MENU_DY - t.shape[0] // 2)
    hint = text_img('Arrows/WASD + Enter, or click', C('#8a8496'), 10, 'PixelifySans-Regular.ttf')
    paste(img, hint, 240 - hint.shape[1] // 2, 260 - hint.shape[0] // 2)
    if cursor is not None:
        cx, cy = int(cursor[0]), int(cursor[1])
        arrow = ["X.......", "XX......", "XwX.....", "XwwX....", "XwwwX...", "XwwwwX..", "XwwwwwX.", "XwwXXXX.",
                 "XwX.....", "XX......"]
        for dy, r in enumerate(arrow):
            for dx, c in enumerate(r):
                if c != '.' and 0 <= cx + dx < W and 0 <= cy + dy < H:
                    img[cy + dy, cx + dx] = C('#120a10') if c == 'X' else C('#f0e8d8')


# ------------------------------------------------------------------ the preview's choreography
CURSOR_KEYS = [(0.0, (300, 250)), (1.5, (300, 250)), (3.0, (262, 206)), (5.5, (262, 206)), (6.5, (252, 232)),
               (9.0, (252, 232)), (10.2, (110, 60)), (12.0, (110, 60)), (13.2, (400, 90)), (15.0, (400, 90)),
               (16.4, (130, 196)), (18.5, (130, 196)), (19.8, (262, 206)), (24.0, (262, 206))]


def cursor_at(t):
    for (t0, p0), (t1, p1) in zip(CURSOR_KEYS, CURSOR_KEYS[1:]):
        if t0 <= t <= t1:
            u = (t - t0) / (t1 - t0); u = u * u * (3 - 2 * u)
            return (p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u)
    return CURSOR_KEYS[-1][1]


def look_at(c):
    mx, my = 240, 108
    dx, dy = c[0] - mx, c[1] - my
    return (float(np.clip(dx / 120, -1, 1)), float(np.clip(dy / 90, -1, 1)))


def sel_for(c):
    for i in range(4):
        if i != 1 and abs(c[1] - (MENU_Y0 + i * MENU_DY)) < 7 and abs(c[0] - 240) < 60:
            return i
    return None


def lid_at(t):
    for b in (8.3, 19.1):
        if b <= t < b + 0.35:
            u = (t - b) / 0.35
            return 1 - abs(2 * u - 1)
    return 0.0


def preview_frame(TT, t):
    c = cursor_at(t)
    s = sel_for(c)
    if s is None:
        s = preview_frame.last
    preview_frame.last = s
    show_cursor = t >= 1.5
    look = look_at(c) if show_cursor else (0.0, 0.35)
    return TT.frame(t % T, eyes=(look, lid_at(t)), menu=(s, c if show_cursor else None))


preview_frame.last = 0


def upscale(img, k):
    a = (img * 255 + 0.5).astype(np.uint8)
    return np.repeat(np.repeat(a, k, 0), k, 1)


def encode(frames_iter, n, k, out, audio=None, dur=None):
    tmp = out[:-4] + '.part.mp4'
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W * k}x{H * k}',
           '-r', str(FPS), '-i', '-']
    if audio:
        cmd += ['-i', audio, '-filter_complex', f'[1:a]atrim=0:{dur},afade=t=in:d=0.5,afade=t=out:st={dur - 2.5}:d=2.5[a]',
                '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '192k']
    cmd += ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18' if audio else '20', '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart', tmp]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i, fr in enumerate(frames_iter):
        p.stdin.write(upscale(fr, k).tobytes())
    p.stdin.close()
    if p.wait() != 0: raise SystemExit('ffmpeg failed')
    os.replace(tmp, out)


def to_png(a, path):
    if a.shape[2] == 4:
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(path, optimize=True)
    else:
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, optimize=True)


def export(out):
    """public/assets/title/: everything the title screen needs (see title.json)"""
    os.makedirs(out, exist_ok=True)
    TT = Title()
    to_png(TT.frame(0.0), f'{out}/title_bg_poster.png')
    x0, y0, x1, y1 = (int(v) for v in bbox(TT.text[..., 3] > 0))
    to_png(TT.text[y0:y1, x0:x1], f'{out}/title_wordmark.png')
    wordmark_pos = {'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0}

    # the eyes: one row per eye, 21 look frames then 3 blink overlays
    frames, rows, eyes = {}, [], []
    for k, side in enumerate(SIDES):
        bx0, by0, bx1, by1 = eye_box(k)
        w, h = bx1 - bx0, by1 - by0
        tiles = []
        for iy in range(-LOOK_Y, LOOK_Y + 1):
            for ix in range(-LOOK_X, LOOK_X + 1):
                tiles.append((f'{side}_look_{ix:+d}_{iy:+d}', eye_look(k, ix, iy)[0]))
        for name, lid in LIDS.items():
            tiles.append((f'{side}_{name}', eye_lid(k, lid)))
        rows.append((tiles, w, h))
        eyes.append({'side': side, 'x': bx0, 'y': by0, 'w': w, 'h': h, 'centre': list(EYES[k])})
    aw = max(len(t) * w for t, w, h in rows); ah = sum(h for _, _, h in rows)
    atlas = np.zeros((ah, aw, 4), np.float32)
    y = 0
    for tiles, w, h in rows:
        for i, (name, rgba) in enumerate(tiles):
            atlas[y:y + h, i * w:(i + 1) * w] = rgba
            frames[name] = {'frame': {'x': i * w, 'y': y, 'w': w, 'h': h}, 'rotated': False, 'trimmed': False,
                            'spriteSourceSize': {'x': 0, 'y': 0, 'w': w, 'h': h}, 'sourceSize': {'w': w, 'h': h}}
        y += h
    to_png(atlas, f'{out}/title_eyes.png')
    with open(f'{out}/title_eyes.json', 'w') as f:
        json.dump({'frames': frames, 'meta': {'image': 'title_eyes.png', 'size': {'w': aw, 'h': ah}, 'scale': '1'}},
                  f, indent=1)

    info = {
        'note': 'All numbers are in game pixels (480x270). See ASSETS.md, "Title screen".',
        'video': {'file': 'title_bg_loop.mp4', 'w': W * 2, 'h': H * 2, 'displayScale': 0.5, 'loopSeconds': T,
                  'fps': FPS, 'muted': True, 'poster': 'title_bg_poster.png',
                  'contains': 'the background, the wordmark and the subtitle; no eyes, no menu, no sound'},
        'wordmark': dict(file='title_wordmark.png', **wordmark_pos,
                         note='already in the video; this copy is for other screens'),
        'eyes': {'atlas': 'title_eyes.png', 'frames': 'title_eyes.json', 'eyes': eyes,
                 'look': {'from': [240, 108], 'range': [120, 90], 'stepsX': LOOK_X, 'stepsY': LOOK_Y,
                          'frame': '<side>_look_<ix>_<iy>, ix = round(clamp((cursorX - 240) / 120, -1, 1) * 3), '
                                   'iy = round(clamp((cursorY - 108) / 90, -1, 1)); signs always written (+0)',
                          'noCursor': [0, 0]},
                 'blink': {'overlays': list(LIDS), 'sequence': ['lid1', 'lid2', 'shut', 'lid2', 'lid1'],
                           'frameMs': 70, 'everySeconds': [4, 9],
                           'note': 'draw the overlay on top of the current look frame'}},
        'menu': {'centreX': 240, 'firstY': MENU_Y0, 'spacing': MENU_DY, 'hintY': 260,
                 'note': 'below the snout; the area y 196-252 is kept clear of bright detail'},
        'music': 'audio.json -> title',
    }
    with open(f'{out}/title.json', 'w') as f:
        json.dump(info, f, indent=1)
    encode((TT.frame(i / FPS) for i in range(NF)), NF, 2, f'{out}/title_bg_loop.mp4')


def bbox(m):
    ys, xs = np.nonzero(m)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'export'
    if mode == 'export':
        export(sys.argv[2] if len(sys.argv) > 2 else 'public/assets/title')
    elif mode == 'still':
        TT = Title()
        t = float(sys.argv[2])
        Image.fromarray(upscale(preview_frame(TT, t), 2)).save(sys.argv[3] if len(sys.argv) > 3 else f'title_still_{t}.png')
    elif mode == 'preview':
        TT = Title()
        dur = 24.0; n = int(dur * FPS)
        music = sys.argv[3] if len(sys.argv) > 3 else 'public/assets/audio/music/0_title.mp3'
        encode((preview_frame(TT, i / FPS) for i in range(n)), n, 4, sys.argv[2],
               audio=music if os.path.exists(music) else None, dur=dur)

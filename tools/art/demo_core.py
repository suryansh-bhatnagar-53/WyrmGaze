"""Shared rendering helpers for the WyrmGaze gameplay demo video."""
import math, random
import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import gaussian_filter
from scene import (make_maze, bfs, Canvas, paint_floor, paint_walls, paint_lava, exit_stairs, start_marker, vent,
                   compute_light, BAYER, FONT, C, T, fbm, nbr_floor)
from envs import ENVS, decorate
from sprites import S, EYE, EYE_PAL, hx

W, H = 480, 270            # native frame (x4 = 1920x1080)
HUD_H = 30
MX, MY = 8, HUD_H          # maze offset inside the frame

FONT.update({'!': ["#", "#", "#", ".", "#"], ',': [".", ".", ".", "#", "#"], '?': ["##.", "..#", ".#.", "...", ".#."],
             '(': [".#", "#.", "#.", "#.", ".#"], ')': ["#.", ".#", ".#", ".#", "#."], '"': ["#.#", "#.#", "...", "...", "..."]})

def tw(s, sc=1): return (sum(len(FONT[c][0]) + 1 for c in s) - 1) * sc

def text(arr, s, x, y, col, sc=1, shadow=(0.04, 0.02, 0.05), em=None, alpha=1.0):
    col = np.array(col, np.float32)
    passes = ([(sc, sc, np.array(shadow, np.float32))] if shadow is not None else []) + [(0, 0, col)]
    for ox, oy, c in passes:
        cx = x
        for ch in s:
            gl = FONT[ch]
            for j, row in enumerate(gl):
                for i, v in enumerate(row):
                    if v != '#': continue
                    y0, x0 = y + j * sc + oy, cx + i * sc + ox
                    if 0 <= y0 and y0 + sc <= arr.shape[0] and 0 <= x0 and x0 + sc <= arr.shape[1]:
                        arr[y0:y0 + sc, x0:x0 + sc] = arr[y0:y0 + sc, x0:x0 + sc] * (1 - alpha) + c * alpha
                        if em is not None and ox == 0: em[y0:y0 + sc, x0:x0 + sc] = c * alpha
            cx += (len(gl[0]) + 1) * sc

def ctext(arr, s, y, col, sc=1, **k): text(arr, s, arr.shape[1] // 2 - tw(s, sc) // 2, y, col, sc, **k)

# ---------------------------------------------------------------- eyes with moving pupils
_eye_cache = {}
def eyes(shift=0):
    """angry eyes (42x8) whose slit pupils look `shift` px left/right"""
    if shift in _eye_cache: return _eye_cache[shift]
    w, h = 42, 8
    rgba = np.zeros((h, w, 4), np.float32); em = np.zeros((h, w), bool)
    for side in (0, 1):
        grid = [list(r.replace('K', 'Y')) for r in EYE]
        px = 8 + (shift if side == 0 else -shift)
        for yy in (3, 4, 5):
            if grid[yy][px] not in '.o': grid[yy][px] = 'K'
        for y, row in enumerate(grid):
            for x, c in enumerate(row):
                if c == '.': continue
                xx = x if side == 0 else w - 1 - x
                rgba[y, xx, :3] = np.array(hx(EYE_PAL[c])) / 255; rgba[y, xx, 3] = 1
                em[y, xx] = c != 'o'
    _eye_cache[shift] = (rgba, em)
    return rgba, em

def blit_eyes(img, em, x, y, sc=1, shift=0, boost=1.0, alpha=1.0):
    rgba, emk = eyes(shift)
    big = rgba.repeat(sc, 0).repeat(sc, 1); bem = emk.repeat(sc, 0).repeat(sc, 1)
    h, w = big.shape[:2]
    m = big[..., 3] > 0
    reg = img[y:y + h, x:x + w]; reg[m] = reg[m] * (1 - alpha) + np.clip(big[..., :3][m] * boost, 0, 1) * alpha
    er = em[y:y + h, x:x + w]; mm = m & bem; er[mm] = np.clip(big[..., :3][mm] * boost, 0, 1) * alpha

# ---------------------------------------------------------------- maze world
class World:
    def __init__(self, env, cw=14, ch=7, seed=None):
        self.env = env
        g, self.chamber = make_maze(seed or env['seed'], cw, ch)
        self.g = g; self.Hm, self.Wm = len(g), len(g[0])
        self.S = (1, 1)

    def build(self, X, vents, chasm=()):
        env = self.env; self.X = X; self.vents = list(vents)
        rng = random.Random(env['seed']); nrng = np.random.default_rng(env['seed'])
        gl = [r[:] for r in self.g]
        for (x, y) in chasm: gl[y][x] = 'L'
        self.gl = gl
        cv = Canvas(gl, nrng); cv.solid = np.array([[c == '#' for c in r] for r in gl])
        P = env['P']
        paint_floor(cv, P, env['floor']); paint_walls(cv, P)
        if chasm: paint_lava(cv, set(chasm))
        D = bfs(gl, self.S)
        faces = [(x, y) for y in range(self.Hm) for x in range(self.Wm) if cv.face_tile(x, y) and gl[y][x] == '#']
        free = [p for p in D if p not in (self.S, X, *vents)]
        decorate(env, cv, gl, rng, faces, free, set(), set(chasm), None, X)
        start_marker(cv, *self.S); exit_stairs(cv, *X)
        for v in vents: vent(cv, *v)
        self.cv = cv
        self.base = dict(alb=cv.alb.copy(), emi=cv.emi.copy(), shade=cv.shade.copy())
        self.static_L = compute_light(cv, env['ambient'])
        self.lava_noise = fbm(cv.h * 2, cv.w, np.random.default_rng(3), (10, 5, 3))
        self.lavaL = np.zeros_like(self.static_L)
        self.lava_lit = set()
        self.walk = set(D)
        return self

    def light_one(self, x, y, col, rad, k):
        cv = self.cv; keep = cv.lights
        cv.lights = [(x, y, np.array(col, np.float32), rad, k)]
        L = compute_light(cv, (0, 0, 0)); cv.lights = keep
        return L

    def add_lava_lights(self, tiles):
        for (tx, ty) in tiles:
            if (tx, ty) in self.lava_lit: continue
            self.lava_lit.add((tx, ty))
            if (tx + ty) % 2 == 0:   # every other tile is enough
                self.lavaL += self.light_one(tx * T + 8, ty * T + 8, (1.0, 0.42, 0.12), 60, 0.55)

# ---------------------------------------------------------------- entities
def ease(a): a = min(1.0, max(0.0, a)); return a * a * (3 - 2 * a)

class Ent:
    def __init__(self, tile, dur):
        self.tile = self.prev = tile; self.t0 = -99.0; self.dur = dur; self.flip = False
    def busy(self, t): return t < self.t0 + self.dur - 1e-6
    def go(self, tile, t, dur=None):
        if dur: self.dur = dur
        self.prev, self.tile, self.t0 = self.tile, tile, t
        if tile[0] != self.prev[0]: self.flip = tile[0] < self.prev[0]
    def warp(self, tile): self.tile = self.prev = tile; self.t0 = -99.0
    def pos(self, t):
        a = ease((t - self.t0) / self.dur)
        return (self.prev[0] + (self.tile[0] - self.prev[0]) * a, self.prev[1] + (self.tile[1] - self.prev[1]) * a)
    def hop(self, t):   # 1px bob while moving
        a = (t - self.t0) / self.dur
        return -1 if 0 < a < 1 and a % 1 < 0.5 else 0

def next_step(g, a, b):
    """first step on a BFS path from a to b"""
    D = bfs(g, b)
    if a not in D: return a
    best = a
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        n = (a[0] + dx, a[1] + dy)
        if n in D and D[n] < D.get(best, 1e9): best = n
    return best

def path(g, a, b):
    out = [a]
    while out[-1] != b:
        n = next_step(g, out[-1], b)
        if n == out[-1]: break
        out.append(n)
    return out

def bfs_dist(g, a, b): return bfs(g, a).get(b, 999)

# ---------------------------------------------------------------- per-frame composite of a gameplay frame
SHADOW = np.zeros((16, 16), np.float32)
for _y in range(16):
    for _x in range(16):
        if ((_x - 7.5) / 6) ** 2 + ((_y - 14) / 2.2) ** 2 <= 1: SHADOW[_y, _x] = 0.45

def put_sprite(alb, emi, shade, minl, key, px, py, flip=False, alpha=1.0):
    sp = S[key]; rgba = sp.rgba; ems = sp.emis
    if flip: rgba = rgba[:, ::-1]; ems = ems[:, ::-1]
    x0, y0 = int(round(px)), int(round(py))
    h, w = alb.shape[:2]
    if x0 < 0 or y0 < 0 or x0 + 16 > w or y0 + 16 > h: return
    sh = shade[y0:y0 + 16, x0:x0 + 16]; np.minimum(sh, 1 - SHADOW * alpha, out=sh)
    m = rgba[..., 3] > 0
    reg = alb[y0:y0 + 16, x0:x0 + 16]
    reg[m] = reg[m] * (1 - alpha) + rgba[..., :3][m] / 255 * alpha
    e = emi[y0:y0 + 16, x0:x0 + 16]; me = m & ems; e[me] = rgba[..., :3][me] / 255 * alpha
    mi = minl[y0:y0 + 16, x0:x0 + 16]; mi[m] = 0.62

def paint_dyn_lava(world, alb, emi, tiles, t):
    n = world.lava_noise
    off = int(t * 14) % (n.shape[0] // 2)
    for (tx, ty) in tiles:
        y0, x0 = ty * T, tx * T
        v = n[y0 + off:y0 + off + T, x0:x0 + T]
        c = np.where((v > 0.68)[..., None], C('#ffe27a'), np.where((v > 0.56)[..., None], C('#ffa030'),
                     np.where((v > 0.44)[..., None], C('#f05a16'), C('#b0240e'))))
        c = c * (0.9 + 0.12 * math.sin(t * 6 + tx + ty))
        alb[y0:y0 + T, x0:x0 + T] = c; emi[y0:y0 + T, x0:x0 + T] = c
        for (dx, dy) in ((1, 0), (-1, 0), (0, 1), (0, -1)):   # crust toward non-lava floor
            nb = (tx + dx, ty + dy)
            if nb in tiles or world.gl[nb[1]][nb[0]] == '#': continue
            if dx == 1: alb[y0:y0 + T, x0 + T - 1] = C('#3a1a18'); emi[y0:y0 + T, x0 + T - 1] = 0
            if dx == -1: alb[y0:y0 + T, x0] = C('#3a1a18'); emi[y0:y0 + T, x0] = 0
            if dy == 1: alb[y0 + T - 1, x0:x0 + T] = C('#3a1a18'); emi[y0 + T - 1, x0:x0 + T] = 0
            if dy == -1: alb[y0, x0:x0 + T] = C('#3a1a18'); emi[y0, x0:x0 + T] = 0

def light_quant(L):
    by = np.tile(BAYER, (L.shape[0] // 4 + 1, L.shape[1] // 4 + 1))[:L.shape[0], :L.shape[1]][..., None]
    return np.floor(np.clip(L, 0, 1.6) * 7.0 + by) / 7.0

# ---------------------------------------------------------------- HUD
HEART = [".##.##.", "#hh####", "#h#####", ".#####.", "..###..", "...#..."]
def hud(hearts, maze_no, name, hunters, secs, eye_shift=0, eye_boost=1.0, timer_red=False, t=0.0):
    h = HUD_H; img = np.zeros((h, W, 3), np.float32); em = np.zeros_like(img)
    img[:] = C('#120c16') * (0.9 + 0.2 * np.random.default_rng(3).random((h, W, 1)))
    img[h - 3] = C('#3a2a40'); img[h - 2] = C('#5a4462'); img[h - 1] = C('#0a060c')
    for i in range(3):
        full = i < hearts
        for y, row in enumerate(HEART):
            for x, c in enumerate(row):
                if c == '.': continue
                col = (C('#ff9a9a') if c == 'h' else C('#e0303a')) if full else C('#3a2a3e')
                img[4 + y, 6 + i * 9 + x] = col
                if full: em[4 + y, 6 + i * 9 + x] = col * 0.5
    text(img, f"MAZE {maze_no}/5", 36, 5, C('#c8b8d8'))
    text(img, name.upper(), 6, 14, C('#8a7a9a'))
    ex = W // 2 - 42; blit_eyes(img, em, ex, 2, sc=2, shift=eye_shift, boost=eye_boost)
    lab = "THE WYRM WATCHES"; text(img, lab, W // 2 - tw(lab) // 2, 21, C('#b83848'))
    m, s = divmod(max(0, int(math.ceil(secs))), 60); tm = f"{m:02d}:{s:02d}"
    col = C('#ff4a3a') if timer_red and int(t * 4) % 2 == 0 else (C('#ff6a5a') if timer_red else C('#ffd27a'))
    text(img, tm, W - 6 - tw(tm, 2), 4, col, sc=2, em=em)
    lab2 = f"HUNTERS {hunters}"; text(img, lab2, W - 6 - tw(lab2), 21, C('#c8b8d8'))
    return img, em

def caption(img, em, s, y=None, col=(1, 0.93, 0.82), sc=2, alpha=1.0):
    if not s or alpha <= 0: return
    w = tw(s, sc) + 16; hgt = 5 * sc + 10
    x0 = W // 2 - w // 2; y0 = (H - hgt - 8) if y is None else y
    reg = img[y0:y0 + hgt, x0:x0 + w]; reg *= (1 - 0.78 * alpha)
    img[y0, x0:x0 + w] = img[y0, x0:x0 + w] * (1 - alpha) + C('#5a4462') * alpha
    img[y0 + hgt - 1, x0:x0 + w] = img[y0 + hgt - 1, x0:x0 + w] * (1 - alpha) + C('#5a4462') * alpha
    text(img, s, x0 + 8, y0 + 5, col, sc=sc, alpha=alpha)

# ---------------------------------------------------------------- post (glow, vignette, flash, shake) -> uint8 at 2x
YY, XX = np.mgrid[0:H * 2, 0:W * 2]
VIG = np.clip(1 - 0.35 * np.clip(((XX - W) / W) ** 2 + ((YY - H) / H) ** 2 - 0.3, 0, 2), 0.5, 1).astype(np.float32)[..., None]

def post(img, em, shake=(0, 0), flash=None, fade=0.0, vignette=True):
    sx, sy = shake
    if sx or sy:
        img = np.roll(np.roll(img, sy, 0), sx, 1); em = np.roll(np.roll(em, sy, 0), sx, 1)
    big = img.repeat(2, 0).repeat(2, 1)
    gsrc = np.maximum(em, np.clip(img - 0.85, 0, 1) * 2).repeat(2, 0).repeat(2, 1)
    g = gaussian_filter(gsrc, (2.5, 2.5, 0)) * 0.55 + gaussian_filter(gsrc[::2, ::2], (4, 4, 0)).repeat(2, 0).repeat(2, 1) * 0.6
    out = 1 - (1 - big) * (1 - np.clip(g, 0, 1))
    if vignette: out = out * VIG
    if flash is not None:
        col, a = flash; out = out * (1 - a) + np.array(col, np.float32) * a
    if fade: out = out * (1 - fade)
    return (np.clip(out, 0, 1) * 255).astype(np.uint8)

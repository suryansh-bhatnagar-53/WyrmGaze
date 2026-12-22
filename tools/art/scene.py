"""WyrmGaze maze scene renderer: 3/4 walls, textured floors, props, LOS lighting, bloom, HUD."""
import math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from sprites import S, hx, wyrm_eyes

T = 16
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0

def C(h): return np.array(hx(h), float) / 255.0

# ------------------------------------------------------------------ noise helpers
def vnoise(h, w, cell, rng):
    small = rng.random((h // cell + 3, w // cell + 3)).astype(np.float32)
    im = Image.fromarray(small, 'F').resize(((w // cell + 3) * cell, (h // cell + 3) * cell), Image.BICUBIC)
    a = np.array(im)[cell:cell + h, cell:cell + w]
    return np.clip(a, 0, 1)

def fbm(h, w, rng, cells=(24, 12, 6, 3)):
    out = np.zeros((h, w), np.float32); tot = 0
    for i, c in enumerate(cells):
        amp = 0.5 ** i; out += amp * vnoise(h, w, c, rng); tot += amp
    return out / tot

def voronoi(h, w, cell, rng, squash=1.0):
    gh, gw = h // cell + 2, w // cell + 2
    pts = rng.random((gh, gw, 2))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    yy = yy * squash
    cy, cx = (yy // cell).astype(int), (xx // cell).astype(int)
    d1 = np.full((h, w), 1e9); d2 = np.full((h, w), 1e9); idv = np.zeros((h, w), int)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            ny = np.clip(cy + dy, 0, gh - 1); nx = np.clip(cx + dx, 0, gw - 1)
            px = (nx + pts[ny, nx, 0]) * cell; py = (ny + pts[ny, nx, 1]) * cell
            d = np.hypot(xx - px, yy - py)
            ids = ny * gw + nx
            closer = d < d1
            d2 = np.where(closer, d1, np.minimum(d2, d))
            idv = np.where(closer, ids, idv); d1 = np.where(closer, d, d1)
    return idv, d1, d2

def hash01(ids, salt=0):
    x = (ids * 2654435761 + salt * 97531) % 4294967296
    return ((x ^ (x >> 13)) % 1000) / 1000.0

# ------------------------------------------------------------------ maze
def make_maze(seed, cw=10, ch=6, loops=0.10):
    r = random.Random(seed)
    W, H = 2 * cw + 1, 2 * ch + 1
    g = [['#'] * W for _ in range(H)]
    stack = [(0, 0)]; seen = {(0, 0)}; g[1][1] = '.'
    while stack:
        cx, cy = stack[-1]
        nb = [(cx + dx, cy + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
              if 0 <= cx + dx < cw and 0 <= cy + dy < ch and (cx + dx, cy + dy) not in seen]
        if not nb: stack.pop(); continue
        nx, ny = r.choice(nb); seen.add((nx, ny))
        g[cy + ny + 1][cx + nx + 1] = '.'; g[2 * ny + 1][2 * nx + 1] = '.'
        stack.append((nx, ny))
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            if g[y][x] == '#' and r.random() < loops:
                if (g[y][x - 1] == '.' == g[y][x + 1] and g[y - 1][x] == '#' == g[y + 1][x]) or \
                   (g[y - 1][x] == '.' == g[y + 1][x] and g[y][x - 1] == '#' == g[y][x + 1]):
                    g[y][x] = '.'
    cx = r.choice(range(5, W - 7, 2)); cy = r.choice(range(3, H - 5, 2))
    for y in range(cy, cy + 3):
        for x in range(cx, cx + 3): g[y][x] = '.'
    return g, (cx + 1, cy + 1)

def floor_tiles(g):
    return [(x, y) for y in range(len(g)) for x in range(len(g[0])) if g[y][x] in '.SXV']

def nbr_floor(g, x, y):
    return sum(1 for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
               if 0 <= y + dy < len(g) and 0 <= x + dx < len(g[0]) and g[y + dy][x + dx] != '#' and g[y + dy][x + dx] != 'L')

def bfs(g, s):
    from collections import deque
    H, W = len(g), len(g[0]); D = {s: 0}; q = deque([s])
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (x + dx, y + dy)
            if 0 <= n[1] < H and 0 <= n[0] < W and g[n[1]][n[0]] not in '#L' and n not in D:
                D[n] = D[(x, y)] + 1; q.append(n)
    return D

# ------------------------------------------------------------------ 3x5 pixel font
FONT = {
 'A': [".#.", "#.#", "###", "#.#", "#.#"], 'B': ["##.", "#.#", "##.", "#.#", "##."], 'C': [".##", "#..", "#..", "#..", ".##"],
 'D': ["##.", "#.#", "#.#", "#.#", "##."], 'E': ["###", "#..", "##.", "#..", "###"], 'F': ["###", "#..", "##.", "#..", "#.."],
 'G': [".##", "#..", "#.#", "#.#", ".##"], 'H': ["#.#", "#.#", "###", "#.#", "#.#"], 'I': ["###", ".#.", ".#.", ".#.", "###"],
 'J': ["..#", "..#", "..#", "#.#", ".#."], 'K': ["#.#", "#.#", "##.", "#.#", "#.#"], 'L': ["#..", "#..", "#..", "#..", "###"],
 'M': ["#...#", "##.##", "#.#.#", "#...#", "#...#"], 'N': ["##.", "#.#", "#.#", "#.#", "#.#"], 'O': [".#.", "#.#", "#.#", "#.#", ".#."],
 'P': ["##.", "#.#", "##.", "#..", "#.."], 'Q': [".#.", "#.#", "#.#", "##.", ".##"], 'R': ["##.", "#.#", "##.", "#.#", "#.#"],
 'S': [".##", "#..", ".#.", "..#", "##."], 'T': ["###", ".#.", ".#.", ".#.", ".#."], 'U': ["#.#", "#.#", "#.#", "#.#", "###"],
 'V': ["#.#", "#.#", "#.#", "#.#", ".#."], 'W': ["#...#", "#...#", "#.#.#", "##.##", "#...#"], 'X': ["#.#", "#.#", ".#.", "#.#", "#.#"],
 'Y': ["#.#", "#.#", ".#.", ".#.", ".#."], 'Z': ["###", "..#", ".#.", "#..", "###"],
 '0': ["###", "#.#", "#.#", "#.#", "###"], '1': [".#.", "##.", ".#.", ".#.", "###"], '2': ["##.", "..#", ".#.", "#..", "###"],
 '3': ["##.", "..#", ".#.", "..#", "##."], '4': ["#.#", "#.#", "###", "..#", "..#"], '5': ["###", "#..", "##.", "..#", "##."],
 '6': [".##", "#..", "###", "#.#", "###"], '7': ["###", "..#", ".#.", ".#.", ".#."], '8': ["###", "#.#", "###", "#.#", "###"],
 '9': ["###", "#.#", "###", "..#", "##."], ':': [".", "#", ".", "#", "."], '/': ["..#", "..#", ".#.", "#..", "#.."],
 "'": ["#", "#", ".", ".", "."], ' ': ["..", "..", "..", "..", ".."], '-': ["...", "...", "###", "...", "..."],
 '+': ["...", ".#.", "###", ".#.", "..."], '.': [".", ".", ".", ".", "#"], 'x': ["...", "#.#", ".#.", "#.#", "..."],
}
def text_w(s): return sum(len(FONT[c][0]) + 1 for c in s) - 1
def draw_text(arr, s, x, y, col, shadow=(0.03, 0.02, 0.04)):
    for pass_, (ox, oy, c) in enumerate(((1, 1, shadow), (0, 0, col))):
        cx = x
        for ch in s:
            gl = FONT[ch]
            for j, row in enumerate(gl):
                for i, v in enumerate(row):
                    if v == '#':
                        yy, xx = y + j + oy, cx + i + ox
                        if 0 <= yy < arr.shape[0] and 0 <= xx < arr.shape[1]: arr[yy, xx] = c
            cx += len(gl[0]) + 1

# ------------------------------------------------------------------ canvas
class Canvas:
    def __init__(self, g, rng):
        self.g = g; self.H, self.W = len(g), len(g[0]); self.rng = rng
        self.h, self.w = self.H * T, self.W * T
        self.alb = np.zeros((self.h, self.w, 3), np.float32)
        self.emi = np.zeros((self.h, self.w, 3), np.float32)
        self.shade = np.ones((self.h, self.w), np.float32)
        self.recv = np.ones((self.h, self.w), np.float32)
        self.minl = np.zeros((self.h, self.w), np.float32)
        self.lights = []   # (x, y, rgb, radius, intensity)
        self.solid = np.array([[c == '#' for c in row] for row in g])

    def px(self, x, y, col, emissive=False, a=1.0):
        x, y = int(x), int(y)
        if 0 <= x < self.w and 0 <= y < self.h:
            c = np.array(col, np.float32)
            self.alb[y, x] = self.alb[y, x] * (1 - a) + c * a
            if emissive: self.emi[y, x] = c
    def rect(self, x0, y0, x1, y1, col, emissive=False):
        for y in range(int(y0), int(y1) + 1):
            for x in range(int(x0), int(x1) + 1): self.px(x, y, col, emissive)
    def light(self, x, y, col, radius, inten=1.0): self.lights.append((x, y, np.array(col, np.float32), radius, inten))
    def shadow(self, cx, cy, rx, ry, k=0.45):
        for y in range(int(cy - ry), int(cy + ry) + 1):
            for x in range(int(cx - rx), int(cx + rx) + 1):
                if 0 <= y < self.h and 0 <= x < self.w and ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
                    self.shade[y, x] = min(self.shade[y, x], 1 - k)
    def sprite(self, key, tx, ty, dx=0, dy=0, shadow=True):
        sp = S[key]; x0, y0 = tx * T + dx, ty * T + dy
        if shadow: self.shadow(x0 + 8, y0 + 14, 6, 2.2)
        for y in range(16):
            for x in range(16):
                if sp.rgba[y, x, 3]:
                    c = sp.rgba[y, x, :3] / 255.0
                    self.px(x0 + x, y0 + y, c, emissive=bool(sp.emis[y, x]))
                    if 0 <= y0 + y < self.h and 0 <= x0 + x < self.w: self.minl[y0 + y, x0 + x] = 0.62

    def is_wall(self, x, y):
        return not (0 <= x < self.W and 0 <= y < self.H) or self.g[y][x] == '#'
    def face_tile(self, x, y):  # wall with open tile below -> visible face
        return self.is_wall(x, y) and 0 <= y + 1 < self.H and not self.is_wall(x, y + 1)

# ------------------------------------------------------------------ floors / walls
def paint_floor(cv, P, style):
    rng = cv.rng; h, w = cv.h, cv.w
    n = fbm(h, w, rng)
    base, grout = C(P['floor']), C(P['grout'])
    if style in ('cobble', 'obsidian', 'sand'):
        cell = {'cobble': 6, 'obsidian': 10, 'sand': 7}[style]
        ids, d1, d2 = voronoi(h, w, cell, rng)
        var = hash01(ids)[..., None]
        col = base * (0.84 + 0.3 * var) * (0.9 + 0.2 * n[..., None])
        if style == 'sand':
            sand = C(P['floor2']) * (0.9 + 0.2 * n[..., None])
            mask = (n > 0.55)[..., None]
            col = np.where(mask, sand, col)
        top = np.zeros((h, w), bool); top[1:] = ids[1:] != ids[:-1]
        bot = np.zeros((h, w), bool); bot[:-1] = ids[:-1] != ids[1:]
        col = np.where(top[..., None], col * 1.18, col)
        col = np.where(bot[..., None], col * 0.78, col)
        g_ = (d2 - d1) < (1.1 if style != 'obsidian' else 0.9)
        col = np.where(g_[..., None], grout * (0.9 + 0.2 * n[..., None]), col)
        if style == 'obsidian':  # glassy streaks
            streak = (np.abs(np.sin((np.arange(w)[None, :] * 0.35 + np.arange(h)[:, None] * 0.6))) > 0.993) & (var[..., 0] > 0.6)
            col = np.where(streak[..., None], C(P['sheen']), col)
    elif style == 'dirt':
        col = base * (0.8 + 0.4 * n[..., None])
        peb = rng.random((h, w)) < 0.025
        col = np.where(peb[..., None], C(P['grout']) * 1.4, col)
        peb2 = rng.random((h, w)) < 0.015
        col = np.where(peb2[..., None], base * 1.35, col)
    elif style == 'tiles':
        yy, xx = np.mgrid[0:h, 0:w]
        tx, ty = xx % 8, yy % 8
        tid = (yy // 8) * 1000 + xx // 8
        var = hash01(tid)[..., None]
        col = base * (0.86 + 0.24 * var) * (0.92 + 0.16 * n[..., None])
        diamond = (np.abs(tx - 3) + np.abs(ty - 3)) < 1.5
        inlay = (((xx // 8) + (yy // 8)) % 2 == 0)
        col = np.where((diamond & inlay)[..., None], C(P['inlay']), col)
        col = np.where((ty == 0)[..., None], col * 1.15, col)
        col = np.where((tx == 7) | (ty == 7), grout, col) if False else np.where(((tx == 7) | (ty == 7))[..., None], grout, col)
        crack = (fbm(h, w, rng, (8, 4)) > 0.78) & (rng.random((h, w)) < 0.15)
        col = np.where(crack[..., None], grout * 1.2, col)
    cv.alb[:] = np.clip(col, 0, 1)

def paint_walls(cv, P):
    rng = cv.rng; h, w = cv.h, cv.w
    n = fbm(h, w, rng)
    ids, d1, d2 = voronoi(h, w, 12, rng)
    var = hash01(ids, 3)[..., None]
    grain = rng.random((h, w))[..., None]
    cap = C(P['cap']) * (0.75 + 0.2 * var) * (0.8 + 0.25 * n[..., None]) * (0.9 + 0.2 * grain)
    cap = np.where(((d2 - d1) < 0.8)[..., None], C(P['cap']) * 0.5, cap)
    # brick field for faces (global coords so bricks continue across tiles)
    yy, xx = np.mgrid[0:h, 0:w]
    row = (yy % T - 5) // 4
    off = np.where(row % 2 == 0, 0, 4)
    bx = (xx + off) // 8
    bid = bx * 131 + (yy // T) * 17 + row * 7
    bvar = hash01(bid, 5)[..., None]
    face = C(P['face']) * (0.82 + 0.3 * bvar) * (0.9 + 0.2 * n[..., None])
    mortar = ((((yy % T) - 5) % 4) == 3) | (((xx + off) % 8) == 7)
    face = np.where(mortar[..., None], C(P['mortar']), face)
    fh = (((yy % T) - 5) % 4) == 0
    face = np.where((fh & ~mortar)[..., None], face * 1.12, face)
    rim = C(P['rim'])
    for ty in range(cv.H):
        for tx in range(cv.W):
            if not cv.is_wall(tx, ty): continue
            y0, x0 = ty * T, tx * T
            sl = (slice(y0, y0 + T), slice(x0, x0 + T))
            cv.alb[sl] = cap[sl]
            cv.recv[sl] = 0.42
            if cv.face_tile(tx, ty):
                fs = (slice(y0 + 5, y0 + T), slice(x0, x0 + T))
                grad = np.linspace(1.08, 0.7, T - 5)[:, None, None]
                cv.alb[fs] = face[fs] * grad
                cv.recv[fs] = 1.0
                cv.recv[y0 + 4, x0:x0 + T] = 1.0
                cv.alb[y0 + 4, x0:x0 + T] = rim * 1.1          # front edge of the wall top
                cv.alb[y0 + 5, x0:x0 + T] = C(P['face']) * 0.6  # shadow under lip
            # rims on cap where it meets open floor left/right/top
            e = 5 if cv.face_tile(tx, ty) else T
            if not cv.is_wall(tx - 1, ty): cv.alb[y0:y0 + e, x0] = rim; cv.recv[y0:y0 + e, x0] = 1.0
            if not cv.is_wall(tx + 1, ty): cv.alb[y0:y0 + e, x0 + T - 1] = rim * 0.85; cv.recv[y0:y0 + e, x0 + T - 1] = 1.0
            if not cv.is_wall(tx, ty - 1): cv.alb[y0, x0:x0 + T] = rim * 0.9; cv.recv[y0, x0:x0 + T] = 1.0
    # ambient occlusion on floors next to walls
    for ty in range(cv.H):
        for tx in range(cv.W):
            if cv.is_wall(tx, ty): continue
            y0, x0 = ty * T, tx * T
            if cv.is_wall(tx, ty - 1):
                for i, k in enumerate((0.45, 0.62, 0.78, 0.9)): cv.alb[y0 + i, x0:x0 + T] *= k
            if cv.is_wall(tx - 1, ty):
                for i, k in enumerate((0.6, 0.8, 0.92)): cv.alb[y0:y0 + T, x0 + i] *= k
            if cv.is_wall(tx + 1, ty):
                for i, k in enumerate((0.6, 0.8, 0.92)): cv.alb[y0:y0 + T, x0 + T - 1 - i] *= k

def paint_water(cv, tiles, P):
    rng = random.Random(7)
    for (tx, ty) in tiles:
        y0, x0 = ty * T, tx * T
        for y in range(T):
            for x in range(T):
                gy, gx = y0 + y, x0 + x
                c = C(P['water']) * (0.75 + 0.35 * (y / T))
                wave = math.sin(gx * 0.55 + gy * 1.7) + math.sin(gx * 0.21 - gy * 0.9)
                if wave > 1.55: c = C(P['water_hi'])
                elif wave > 1.2: c = C(P['water']) * 1.45
                cv.alb[gy, gx] = c
                cv.emi[gy, gx] = c * (0.75 if wave > 1.55 else 0.42)
        # foam where it meets floor
        for (dx, dy, xs, ys) in ((0, -1, range(T), [0]), (-1, 0, [0], range(T)), (1, 0, [T - 1], range(T)), (0, 1, range(T), [T - 1])):
            nx, ny = tx + dx, ty + dy
            if (nx, ny) not in tiles and not cv.is_wall(nx, ny):
                for y in ys:
                    for x in xs:
                        if rng.random() < 0.7: cv.alb[y0 + y, x0 + x] = C('#bfefff')
        for _ in range(2):  # sparkles
            sx, sy = x0 + rng.randrange(2, 14), y0 + rng.randrange(2, 14)
            cv.px(sx, sy, C('#e8fbff'), emissive=True)

def paint_lava(cv, tiles):
    rng = cv.rng
    n = fbm(cv.h, cv.w, rng, (10, 5, 3))
    for (tx, ty) in tiles:
        y0, x0 = ty * T, tx * T
        for y in range(T):
            for x in range(T):
                v = n[y0 + y, x0 + x]
                if v > 0.7: c = C('#ffe27a')
                elif v > 0.58: c = C('#ffa030')
                elif v > 0.44: c = C('#f05a16')
                else: c = C('#b0240e')
                ex = min(x, T - 1 - x); ey = min(y, T - 1 - y)
                jag = 1 + int(n[y0 + y, x0 + x] * 3.2) % 2
                corner = (ex < 3 and ey < 3 and (ex + ey) < 3)
                if ex < jag or ey < jag or corner:
                    c = C('#3a2026') if (x + y) % 3 else C('#5a3036')
                    if ex == jag or ey == jag: c = C('#7a2a1a')
                    cv.alb[y0 + y, x0 + x] = c; continue
                cv.alb[y0 + y, x0 + x] = c; cv.emi[y0 + y, x0 + x] = c
        cv.light(x0 + 8, y0 + 8, (1.0, 0.45, 0.15), 70, 0.9)

# ------------------------------------------------------------------ props (pixel drawings)
def torch_wall(cv, tx, ty, col=(1.0, 0.62, 0.28)):
    x0, y0 = tx * T, ty * T
    cv.rect(x0 + 7, y0 + 9, x0 + 8, y0 + 12, C('#4a3020'))
    cv.rect(x0 + 6, y0 + 12, x0 + 9, y0 + 12, C('#2a1a14'))
    for (x, y, c) in [(7, 8, '#ff6a2a'), (8, 8, '#ff8a2a'), (7, 7, '#ffb43a'), (8, 7, '#ffd23f'), (7, 6, '#fff4b8'),
                      (8, 6, '#ffb43a'), (8, 5, '#ff8a2a'), (6, 8, '#d24a1a'), (9, 8, '#d24a1a')]:
        cv.px(x0 + x, y0 + y, C(c), emissive=True)
    cv.light(x0 + 8, y0 + 7, col, 78, 1.0)

def mushroom(cv, x, y, cap, size=1, light=True):
    cap = C(cap)
    h = 2 + size; r = 1 + size
    cv.rect(x, y - h, x, y, C('#e8dcc0')); cv.px(x - 1, y, C('#c8b890'))
    for dx in range(-r, r + 1):
        cv.px(x + dx, y - h - 1, cap * (0.75 if abs(dx) == r else 1.0), emissive=True)
    for dx in range(-r + 1, r):
        cv.px(x + dx, y - h - 2, cap * 1.25, emissive=True)
    cv.px(x - 1, y - h - 2, C('#ffffff'), emissive=True)
    if light: cv.light(x, y - h, tuple(cap), 30 + 10 * size, 0.55)

def crystal(cv, x, y, col, hgt=6, lean=0, light=True):
    col = C(col)
    for i in range(hgt):
        w = max(0, (hgt - i) // 3)
        cx = x + round(lean * i / hgt)
        for dx in range(-w, w + 1):
            c = col * (1.25 if dx < 0 else 0.8 if dx > 0 else 1.0)
            cv.px(cx + dx, y - i, c, emissive=True)
    cv.px(x + round(lean), y - hgt, C('#ffffff'), emissive=True)
    if light: cv.light(x, y - hgt // 2, tuple(np.clip(col * 1.1, 0, 1)), 34 + hgt * 3, 0.7)

def skull(cv, x, y):
    b, d = C('#e9e3cf'), C('#2a1a1a')
    cv.rect(x, y, x + 4, y + 2, b); cv.rect(x + 1, y + 3, x + 3, y + 3, b)
    cv.px(x + 1, y + 1, d); cv.px(x + 3, y + 1, d); cv.px(x + 2, y + 3, C('#9d957f'))
    cv.px(x + 1, y, C('#fffaf0'))

def bone(cv, x, y, length=6, vertical=False):
    b = C('#ddd6c0')
    for i in range(length):
        cv.px(x + (0 if vertical else i), y + (i if vertical else 0), b)
    for (ex, ey) in ((x, y), (x + (0 if vertical else length - 1), y + (length - 1 if vertical else 0))):
        cv.px(ex - (0 if vertical else 0), ey - 1 if not vertical else ey, C('#fffaf0'))
        cv.px(ex + (1 if vertical else 0), ey + (0 if vertical else 1), C('#fffaf0'))

def candle(cv, x, y):
    cv.rect(x, y - 3, x + 1, y, C('#efe6cf'))
    cv.px(x, y - 4, C('#ffd23f'), True); cv.px(x, y - 5, C('#fff4b8'), True); cv.px(x + 1, y - 4, C('#ff8a2a'), True)
    cv.light(x, y - 4, (1.0, 0.7, 0.35), 46, 0.75)

def cobweb(cv, tx, ty, right=False):
    x0, y0 = tx * T, ty * T + 5
    for i in range(7):
        xa = x0 + (T - 1 - i if right else i)
        cv.px(xa, y0, C('#cfc8d8'), a=0.6); cv.px(x0 + (T - 1 if right else 0), y0 + i, C('#cfc8d8'), a=0.6)
        if i % 2 == 0: cv.px(x0 + (T - 1 - i if right else i), y0 + 6 - i, C('#e8e2f0'), a=0.5)

def vines(cv, tx, ty, rng, col):
    x0, y0 = tx * T, ty * T
    for vx in rng.sample(range(1, 15), 4):
        L = rng.randrange(5, 14)
        for i in range(L):
            cv.px(x0 + vx, y0 + 4 + i, C(col) * (1.0 if i % 3 else 1.3))
            if i % 3 == 1: cv.px(x0 + vx + rng.choice((-1, 1)), y0 + 4 + i, C(col) * 1.25)

def tuft(cv, x, y, col):
    c = C(col)
    for (dx, dy) in ((0, 0), (-1, -1), (1, -1), (0, -1), (-2, -2), (2, -2), (0, -2), (1, -3)):
        cv.px(x + dx, y + dy, c * (1.2 if dy < -1 else 1.0))

def lantern(cv, tx, ty):
    x0, y0 = tx * T, ty * T
    cv.px(x0 + 8, y0 + 6, C('#3a2a1a')); cv.px(x0 + 8, y0 + 7, C('#3a2a1a'))
    cv.rect(x0 + 7, y0 + 8, x0 + 9, y0 + 8, C('#4a3a2a'))
    cv.rect(x0 + 7, y0 + 9, x0 + 9, y0 + 11, C('#ffcf5a'), True); cv.px(x0 + 8, y0 + 10, C('#fff6c8'), True)
    cv.rect(x0 + 7, y0 + 12, x0 + 9, y0 + 12, C('#4a3a2a'))
    cv.rect(x0 + 6, y0 + 10, x0 + 6, y0 + 10, C('#ffe08a'), True); cv.rect(x0 + 10, y0 + 10, x0 + 10, y0 + 10, C('#ffe08a'), True)
    cv.light(x0 + 8, y0 + 10, (1.0, 0.76, 0.38), 84, 1.05)

def beams(cv, tx, ty):
    x0, y0 = tx * T, ty * T
    wd, wl = C('#5a3a20'), C('#8a5a32')
    for bx in (1, 13):
        cv.rect(x0 + bx, y0 + 5, x0 + bx + 1, y0 + 15, wd); cv.rect(x0 + bx, y0 + 5, x0 + bx, y0 + 15, wl)
    cv.rect(x0, y0 + 5, x0 + 15, y0 + 6, wd); cv.rect(x0, y0 + 5, x0 + 15, y0 + 5, wl)

def rails(cv, tx, ty, horiz):
    x0, y0 = tx * T, ty * T
    tie, rail = C('#7a5230'), C('#c8ccd8')
    if horiz:
        for i in range(0, T, 4): cv.rect(x0 + i, y0 + 5, x0 + i + 1, y0 + 11, tie)
        cv.rect(x0, y0 + 6, x0 + T - 1, y0 + 6, rail); cv.rect(x0, y0 + 10, x0 + T - 1, y0 + 10, rail)
    else:
        for i in range(0, T, 4): cv.rect(x0 + 4, y0 + i, x0 + 11, y0 + i + 1, tie)
        cv.rect(x0 + 5, y0, x0 + 5, y0 + T - 1, rail); cv.rect(x0 + 10, y0, x0 + 10, y0 + T - 1, rail)

def minecart(cv, tx, ty):
    x0, y0 = tx * T, ty * T
    cv.shadow(x0 + 8, y0 + 13, 7, 2)
    cv.rect(x0 + 2, y0 + 5, x0 + 13, y0 + 11, C('#5a5e6a')); cv.rect(x0 + 2, y0 + 5, x0 + 13, y0 + 5, C('#9a9eaa'))
    cv.rect(x0 + 3, y0 + 3, x0 + 12, y0 + 5, C('#3a2a1a'))
    for (x, y) in ((4, 3), (6, 2), (8, 3), (10, 2), (11, 4), (5, 4)):
        cv.px(x0 + x, y0 + y, C('#ffd23f'), True)
    cv.rect(x0 + 3, y0 + 12, x0 + 4, y0 + 13, C('#2a2a30')); cv.rect(x0 + 11, y0 + 12, x0 + 12, y0 + 13, C('#2a2a30'))

def crate(cv, x, y):
    cv.shadow(x + 4, y + 8, 5, 1.5)
    cv.rect(x, y, x + 7, y + 7, C('#8a5a32')); cv.rect(x, y, x + 7, y, C('#b07a44'))
    cv.rect(x, y + 7, x + 7, y + 7, C('#5a3a20')); cv.rect(x, y, x, y + 7, C('#5a3a20')); cv.rect(x + 7, y, x + 7, y + 7, C('#5a3a20'))
    for i in range(1, 7): cv.px(x + i, y + i, C('#5a3a20'))

def coins(cv, x, y, n, rng):
    for _ in range(n):
        cx, cy = x + rng.randrange(-5, 6), y + rng.randrange(-3, 4)
        cv.px(cx, cy, C('#e8a92a')); cv.px(cx + 1, cy, C('#ffd23f'))
        if rng.random() < 0.3: cv.px(cx + 1, cy - 1, C('#fff4b8'), True)

def hoard(cv, tx, ty, rng):
    x0, y0 = tx * T + 8, ty * T + 11
    for r_ in range(7, 0, -1):
        for dx in range(-r_, r_ + 1):
            yy = y0 - (7 - r_) // 1
            c = C('#c8861e') if (dx + r_) % 3 else C('#ffd23f')
            cv.px(x0 + dx, yy, c)
    for _ in range(6): cv.px(x0 + rng.randrange(-5, 6), y0 - rng.randrange(1, 6), C('#fff4b8'), True)
    cv.rect(x0 + 3, y0 - 9, x0 + 4, y0 - 7, C('#e8b030')); cv.px(x0 + 3, y0 - 10, C('#ff3b5a'), True)  # chalice gem
    cv.light(x0, y0 - 4, (1.0, 0.8, 0.3), 46, 0.6)

def banner(cv, tx, ty):
    x0, y0 = tx * T, ty * T
    cv.rect(x0 + 4, y0 + 5, x0 + 11, y0 + 5, C('#3a2a1a'))
    cv.rect(x0 + 5, y0 + 6, x0 + 10, y0 + 13, C('#8e1a2a')); cv.rect(x0 + 5, y0 + 6, x0 + 5, y0 + 13, C('#b8283a'))
    cv.px(x0 + 5, y0 + 14, C('#8e1a2a')); cv.px(x0 + 10, y0 + 14, C('#8e1a2a')); cv.px(x0 + 7, y0 + 14, C('#8e1a2a'))
    for (x, y) in ((7, 8), (8, 8), (6, 9), (9, 9), (7, 10), (8, 10), (7, 11)):
        cv.px(x0 + x, y0 + y, C('#ffcf3a'))

def brazier(cv, x, y, col=(1.0, 0.5, 0.2)):
    cv.shadow(x, y + 3, 4, 1.4)
    cv.rect(x - 3, y - 1, x + 3, y, C('#3a3040')); cv.rect(x - 1, y + 1, x + 1, y + 2, C('#2a2030'))
    for (dx, dy, c) in ((-2, -2, '#ff6a1a'), (-1, -2, '#ffb43a'), (0, -2, '#ffd23f'), (1, -2, '#ffb43a'), (2, -2, '#ff6a1a'),
                        (-1, -3, '#ffd23f'), (0, -3, '#fff4b8'), (1, -3, '#ff8a2a'), (0, -4, '#ffb43a'), (-1, -5, '#ff6a1a')):
        cv.px(x + dx, y + dy, C(c), True)
    cv.light(x, y - 3, col, 64, 0.95)

def claw(cv, x, y):
    for k in range(3):
        for i in range(7):
            cv.px(x + i + k * 3, y + i, C('#1a0a10'), a=0.8)

def shard(cv, x, y):
    for i in range(5):
        cv.px(x, y - i, C('#2a2238')); cv.px(x + 1, y - i, C('#4a3a6a') if i < 4 else C('#9a8acc'))
    cv.px(x + 1, y - 4, C('#c8b8ff'), True)

def lava_cracks(cv, tx, ty, rng):
    x, y = tx * T + rng.randrange(2, 14), ty * T + rng.randrange(2, 14)
    for _ in range(rng.randrange(6, 12)):
        c = C('#ff8a2a') if rng.random() < 0.7 else C('#ffd23f')
        cv.px(x, y, c, True)
        x += rng.choice((-1, 0, 1)); y += rng.choice((-1, 0, 1, 1))
        x = min(max(x, tx * T + 1), tx * T + 14); y = min(max(y, ty * T + 1), ty * T + 14)

def puddle(cv, x, y, rng):
    for dy in range(-1, 2):
        for dx in range(-4 + abs(dy) * 2, 5 - abs(dy) * 2):
            cv.px(x + dx, y + dy, C('#3a7a9a'), a=0.7)
    cv.px(x - 1, y - 1, C('#bfefff'), True)

def pebbles(cv, x, y, col):
    cv.px(x, y, C(col)); cv.px(x + 1, y, C(col) * 0.7); cv.px(x, y - 1, C(col) * 1.3)

def stalagmite(cv, x, y, col):
    c = C(col)
    cv.shadow(x + 1, y + 1, 3, 1)
    for i in range(6):
        w = (6 - i) // 3
        for dx in range(-w, w + 1): cv.px(x + dx, y - i, c * (1.25 if dx < 0 else 0.75 if dx > 0 else 1.0))

def exit_stairs(cv, tx, ty):
    x0, y0 = tx * T, ty * T
    for i in range(6):
        k = 1 - i / 6
        cv.rect(x0 + 2, y0 + 3 + i * 2, x0 + 13, y0 + 4 + i * 2, C('#6a5a48') * k * 0.9)
        cv.rect(x0 + 2, y0 + 3 + i * 2, x0 + 13, y0 + 3 + i * 2, C('#9a8a70') * k)
    cv.rect(x0 + 1, y0 + 2, x0 + 1, y0 + 14, C('#ffcf3a'), True); cv.rect(x0 + 14, y0 + 2, x0 + 14, y0 + 14, C('#ffcf3a'), True)
    cv.rect(x0 + 1, y0 + 2, x0 + 14, y0 + 2, C('#ffe68a'), True)
    cv.light(x0 + 8, y0 + 8, (1.0, 0.85, 0.45), 56, 0.9)

def start_marker(cv, tx, ty):
    x0, y0 = tx * T, ty * T
    for y in range(0, 10): cv.px(x0 + 4, y0 + y, C('#a8824a')); cv.px(x0 + 5, y0 + y, C('#7a5a30'))
    for y in range(1, 10, 3): cv.px(x0 + 3, y0 + y, C('#c8a060'))
    cv.light(x0 + 6, y0 + 2, (0.55, 0.65, 0.9), 44, 0.6)

def vent(cv, tx, ty):
    x0, y0 = tx * T + 3, ty * T + 4
    cv.rect(x0, y0, x0 + 9, y0 + 7, C('#1a1214'))
    for i in range(1, 9, 2): cv.rect(x0 + i, y0 + 1, x0 + i, y0 + 6, C('#ff5a1a') if i % 4 == 1 else C('#c23a14'), True)
    cv.rect(x0, y0, x0 + 9, y0, C('#4a3a3e'))
    cv.light(tx * T + 8, ty * T + 8, (1.0, 0.35, 0.12), 34, 0.6)

# ------------------------------------------------------------------ lighting
def compute_light(cv, ambient):
    H, W, h, w = cv.H, cv.W, cv.h, cv.w
    S4 = 4
    sy, sx = np.mgrid[0:h // S4, 0:w // S4].astype(np.float32)
    sy = (sy + 0.5) * S4; sx = (sx + 0.5) * S4
    tgt_ty = (sy // T).astype(int); tgt_tx = (sx // T).astype(int)
    total = np.zeros((h, w, 3), np.float32) + np.array(ambient, np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    steps = np.linspace(0.0, 1.0, 48)[:, None, None]
    for (lx, ly, col, rad, inten) in cv.lights:
        py = ly + (sy - ly) * steps; pxx = lx + (sx - lx) * steps
        ty = np.clip((py // T).astype(int), 0, H - 1); tx = np.clip((pxx // T).astype(int), 0, W - 1)
        blocked = cv.solid[ty, tx] & ~((ty == tgt_ty) & (tx == tgt_tx)) & ~((ty == int(ly // T)) & (tx == int(lx // T)))
        vis = (~blocked.any(axis=0)).astype(np.float32)
        visp = np.array(Image.fromarray(vis, 'F').resize((w, h), Image.BILINEAR))
        from scipy.ndimage import gaussian_filter
        visp = gaussian_filter(visp, 2.5)
        visp = np.clip((visp - 0.12) / 0.7, 0, 1)
        d = np.hypot(xx - lx, yy - ly) / rad
        fall = np.clip(1 - d, 0, 1) ** 1.6
        total += (visp * fall * inten)[..., None] * col
    return total

def finish(cv, ambient, hud_fn=None, particles_fn=None, scale=4, title=None):
    light = compute_light(cv, ambient) * cv.recv[..., None]
    light = np.maximum(light, cv.minl[..., None])
    by = np.tile(BAYER, (cv.h // 4 + 1, cv.w // 4 + 1))[:cv.h, :cv.w][..., None]
    steps = 7.0
    lq = np.floor(np.clip(light, 0, 1.6) * steps + by) / steps
    alb = cv.alb * cv.shade[..., None]
    img = alb * lq
    em = cv.emi.copy()
    mask = em.sum(-1) > 0
    img[mask] = np.maximum(img[mask], em[mask])
    if particles_fn: particles_fn(img, em, light)
    hud_h = 0
    if hud_fn:
        hud, hem = hud_fn(cv.w)
        hud_h = hud.shape[0]
        img = np.concatenate([hud, img], 0); em = np.concatenate([hem, em], 0)
    big = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).resize((img.shape[1] * scale, img.shape[0] * scale), Image.NEAREST)
    glow_src = np.maximum(em, np.clip(img - 0.82, 0, 1) * 2.0)
    gs = Image.fromarray((np.clip(glow_src, 0, 1) * 255).astype(np.uint8)).resize(big.size, Image.NEAREST)
    g1 = np.array(gs.filter(ImageFilter.GaussianBlur(5)), np.float32) / 255
    g2 = np.array(gs.filter(ImageFilter.GaussianBlur(16)), np.float32) / 255
    base = np.array(big, np.float32) / 255
    out = 1 - (1 - base) * (1 - np.clip(g1 * 0.55 + g2 * 0.55, 0, 1))
    Hh, Ww = out.shape[:2]
    yy, xx = np.mgrid[0:Hh, 0:Ww]
    top = hud_h * scale
    r2 = ((xx - Ww / 2) / (Ww / 2)) ** 2 + ((yy - (top + (Hh - top) / 2)) / ((Hh - top) / 2)) ** 2
    vig = np.where(yy >= top, np.clip(1 - 0.38 * np.clip(r2 - 0.25, 0, 2), 0.45, 1), 1)
    out = out * vig[..., None]
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))

# ------------------------------------------------------------------ HUD
HEART = [".##.##.", "#hh####", "#h#####", ".#####.", "..###..", "...#..."]
def make_hud(w, env_name, maze_no, hunters, timer, mood_col=None):
    h = 34
    hud = np.zeros((h, w, 3), np.float32); hem = np.zeros((h, w, 3), np.float32)
    hud[:] = C('#120c16')
    rng = np.random.default_rng(3)
    hud *= (0.85 + 0.3 * rng.random((h, w, 1)))
    hud[h - 3] = C('#3a2a40'); hud[h - 2] = C('#5a4462'); hud[h - 1] = C('#0a060c')
    # hearts
    for i in range(3):
        for y, row in enumerate(HEART):
            for x, c in enumerate(row):
                if c == '.': continue
                col = C('#ff9a9a') if c == 'h' else C('#e0303a')
                hud[5 + y, 6 + i * 9 + x] = col; hem[5 + y, 6 + i * 9 + x] = col * 0.5
    draw_text(hud, f"MAZE {maze_no}/5", 6, 15, C('#c8b8d8'))
    draw_text(hud, env_name.upper(), 6, 23, C('#8a7a9a'))
    # eyes
    eyes, eem = wyrm_eyes()
    eyes = eyes.repeat(2, 0).repeat(2, 1); eem = eem.repeat(2, 0).repeat(2, 1)
    ex = w // 2 - eyes.shape[1] // 2; ey = 3
    # dark scales behind eyes
    for y in range(h - 3):
        for x in range(ex - 14, ex + eyes.shape[1] + 14):
            d = abs(x - w / 2) / (eyes.shape[1] / 2 + 14)
            if d < 1 and (x + y * 2) % 5 == 0: hud[y, x] = C('#2a0a14') * (1 - d * 0.6)
    for y in range(eyes.shape[0]):
        for x in range(eyes.shape[1]):
            if eyes[y, x, 3]:
                c = eyes[y, x, :3] / 255.0
                hud[ey + y, ex + x] = c
                if eem[y, x]: hem[ey + y, ex + x] = c
    lab = "THE WYRM WATCHES"
    draw_text(hud, lab, w // 2 - text_w(lab) // 2, 22, C('#b83848'))
    # timer
    tx = w - 6 - text_w(timer) * 2
    big = np.zeros((7, text_w(timer) + 2, 3), np.float32)
    draw_text(big, timer, 0, 0, C('#ffd27a'))
    for y in range(big.shape[0]):
        for x in range(big.shape[1]):
            if big[y, x].sum() > 0:
                hud[4 + y * 2:6 + y * 2, tx + x * 2:tx + x * 2 + 2] = big[y, x]
                if big[y, x][0] > 0.5: hem[4 + y * 2:6 + y * 2, tx + x * 2:tx + x * 2 + 2] = big[y, x] * 0.6
    # hourglass
    hx0 = tx - 9
    for y, row in enumerate(["#####", ".#y#.", "..#..", ".#y#.", "#yyy#"]):
        for x, c in enumerate(row):
            if c != '.': hud[5 + y * 2:7 + y * 2, hx0 + x] = C('#ffd27a') if c == 'y' else C('#8a6a4a')
    lab2 = f"HUNTERS {hunters}"
    draw_text(hud, lab2, w - 6 - text_w(lab2), 23, C('#c8b8d8'))
    name = env_name.upper()
    return hud, hem

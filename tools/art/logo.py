"""SURYABIT GAMES boot logo: a pixel knight holding a flame, five styles, drawn at the game's native
480x270 and scaled to 1920x1080 with sharp pixels."""
import math
import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, binary_erosion

from chapter2_bosses import Big
from demo_core import post

W, H = 480, 270
OUT = 'logo_out'


def C(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


# ------------------------------------------------------------------ the knight (32x32, front, a flame cupped at his chest)
KPAL = {
    'a': '#12131c', 's': '#2c3146', 'm': '#4e5774', 'M': '#7f8aa8', 'L': '#bcc6dc', 'W': '#f2f6ff',   # steel
    'd': '#4a0a16', 'r': '#8a1426', 'R': '#d02a3c', 'p': '#ff6a6a',                                  # plume
    'o': '#a8683a', 'O': '#ffb070',                                                                  # flame-lit steel
    'q': '#c8241a', 'f': '#ff5a1a', 'F': '#ffa02a', 'Y': '#ffe04a', 'H': '#fff8d8',                  # fire (glow)
    'b': '#1a2e6e', 'B': '#2f56b8', 'g': '#a8761e', 'G': '#f0c040',                                  # tabard, gold
    'c': '#141a3a', 'C': '#28346e',                                                                  # cape
}
KEM = 'qfFYH'
from chapter2_bosses import compose
_CAPE = (2, 13, ["....c", "...cC", "..cCc", "..cCc", ".cCCc", ".cCCc", "cCCc.", "cCCc.", "cCc..", "cCc..",
                 "cCCc.", "cCCc.", ".cCc.", ".cCc.", "..cc.", "...c."])
_CAPE_R = (21, 17, ["ccc", "cCc", "cCc", "cCc", "cCc", "cCc", "cCc", "cc.", "c.."])
_LEGS = (10, 26, [".asmMa.asmMa", ".asmLa.asmLa", ".asmLa.asmLa", ".asmMa.asmMa", "aasmma.aasmma",
                  "aaaaa...aaaaa"])
_TORSO = (9, 13, ["..asmMMMMMmsa.", ".asmMMLLLMMOsa", "asmMMLLLLLMMOs", "asmMMMLLLMMMOs", "asmMMMMMMMMMms",
                  ".asmmMMMMMmmsa", ".asgggggggggsa", "..sbBBBBBBBbs.", "..sbBBBgGBBbs.", "..sbBBgYGgBbs.",
                  "..sbBBBgGBBbs.", "..sbBBBBBBBbs.", "..sbbBBBBBbbs."])
_PAUL_L = (5, 12, ["..asmma.", ".asmMMLa", "asmMMLLa", "asmMMMMa", ".assmma."])
_ARM_L = (5, 17, [".asma", ".asMa", ".asMa", ".aMLa", ".aLWa", "..aa."])
_PAUL_R = (19, 12, [".amms..", "aLOMMsa", "aOLMMsa", "aMMMMsa", ".ammsa."])
_ARM_R = (22, 5, [".aLWa.", "aLLLOa", "aMLMOa", ".asOa.", ".asMa.", ".asMa.", ".asMMa", "..asMa"])
_FLAME = (21, 0, ["...qf...", "..qfFq..", ".qfFYFq.", ".fFYHYf.", "qfYHHYFq", ".fFYYFf."])
_HELM = (11, 4, ["..asmmsa..", ".asmMMMMa.", "asmMMLLMOa", "asmMMLWLOa", "asaaaaaaaa", "asaFaaaFaa",
                 "asmMMaMMOa", "asmMMaMMOa", ".asmMaMOa.", "..asmmOa.."])
_PLUME = (8, 0, ["...rRRp.", ".rRRRRRp", "rRRrddRR", "Rr...dRr", "......dr"])
KNIGHT = compose([_CAPE, _CAPE_R, _LEGS, _TORSO, _PAUL_L, _ARM_L, _PAUL_R, _FLAME, _ARM_R, _HELM, _PLUME], n=32)
K32 = Big('knight', KNIGHT, KPAL, KEM, '#07070b', n=32)

KNIGHT16 = [
    "...........qf...",
    "....rR....qFYf..",
    "...rRsmma.fYHF..",
    "...rsmMLLa.fYf..",
    "....saaaFa.aLa..",
    "....smMaOa.aMa..",
    "...asmmMsa.aMa..",
    "..asmMLLMOaMa...",
    "..asmMLLLMMa....",
    ".casMgggggsa....",
    "cc.aMbBGBbsa....",
    "cc.aLbGYGbs.....",
    "c...sbBBBbs.....",
    "....asma.asm....",
    "....asMa.asM....",
    "...aasma.aasm...",
]
K16 = Big('knight16', KNIGHT16, KPAL, KEM, '#07070b', n=16)

# ------------------------------------------------------------------ a 5x7 pixel font (only the letters we need, plus a few)
F5 = {
    'S': [".###.", "#...#", "#....", ".###.", "....#", "#...#", ".###."],
    'U': ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    'R': ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    'Y': ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
    'A': [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    'B': ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
    'I': ["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"],
    'T': ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    'G': [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
    'M': ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
    'E': ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    ' ': ["...", "...", "...", "...", "...", "...", "..."],
}


def text_mask(s, scale=1, bold=False, spacing=1):
    cols = []
    for i, ch in enumerate(s):
        g = np.array([[c == '#' for c in r] for r in F5[ch]], bool)
        if bold:
            g = np.pad(g, ((0, 0), (0, 1)))
            g = g | np.roll(g, 1, axis=1)
        cols.append(g)
        if i < len(s) - 1:
            cols.append(np.zeros((7, spacing), bool))
    m = np.concatenate(cols, axis=1)
    return m.repeat(scale, 0).repeat(scale, 1)


def draw_text(img, em, s, cx, y, scale=2, bold=False, spacing=1, bands=('#ffffff',), outline=None, shadow=None,
              glow=0.0, highlight=None, x=None):
    """bands: colours top to bottom (banded gradient); outline: colour of a 1-px (x scale) ring; shadow: (dx, dy, colour)"""
    m = text_mask(s, scale, bold, spacing)
    h, w = m.shape
    x0 = cx - w // 2 if x is None else x
    pad = scale + 2
    big = np.zeros((h + 2 * pad, w + 2 * pad), bool); big[pad:pad + h, pad:pad + w] = m
    oy, ox = y - pad, x0 - pad

    def paint(mask, col, e=0.0, dx=0, dy=0):
        ys, xs = np.nonzero(mask)
        ys = ys + oy + dy; xs = xs + ox + dx
        ok = (ys >= 0) & (ys < img.shape[0]) & (xs >= 0) & (xs < img.shape[1])
        ys, xs = ys[ok], xs[ok]
        c = np.asarray(col, np.float32)
        if c.ndim == 1:
            img[ys, xs] = c
            if e: em[ys, xs] = c * e
        else:
            cc = c[ok]
            img[ys, xs] = cc
            if e: em[ys, xs] = cc * e

    if shadow:
        dx, dy, col = shadow
        sm = binary_dilation(big, iterations=max(1, scale // 2)) if outline else big
        paint(sm, C(col), 0, dx, dy)
    if outline:
        paint(binary_dilation(big, structure=np.ones((3, 3)), iterations=max(1, scale // 2)), C(outline))
    ys, xs = np.nonzero(big)
    band = np.clip(((ys - pad) * len(bands)) // h, 0, len(bands) - 1)
    cols = np.stack([C(b) for b in bands])[band]
    paint(big, cols, glow)
    if highlight:   # a light line along the top edge of each stroke
        top = big & ~np.roll(big, 1, axis=0)
        paint(top & (np.arange(big.shape[0])[:, None] < pad + h // 2), C(highlight), glow)
    return x0, w


def blit(img, em, spr, x0, y0, scale=1, glow=1.0, tint=None, flip=False):
    rgba = spr.rgba[:, ::-1] if flip else spr.rgba
    ems = spr.emis[:, ::-1] if flip else spr.emis
    rgba = rgba.repeat(scale, 0).repeat(scale, 1); ems = ems.repeat(scale, 0).repeat(scale, 1)
    a = rgba[..., 3] > 0
    ys, xs = np.nonzero(a)
    col = rgba[ys, xs, :3] / 255.0
    if tint is not None:
        col = tint(col, ems[ys, xs])
    img[ys + y0, xs + x0] = col
    e = ems[ys, xs]
    em[ys[e] + y0, xs[e] + x0] = col[e] * glow
    return a


def embers(img, em, n, seed, box, cols=('#ff5a1a', '#ffa02a', '#ffe04a')):
    r = np.random.default_rng(seed)
    x0, y0, x1, y1 = box
    for k in range(n):
        x, y = int(r.uniform(x0, x1)), int(r.uniform(y0, y1))
        c = C(cols[k % len(cols)]) * r.uniform(0.5, 1.0)
        img[y, x] = c; em[y, x] = c


def save(img, em, name, glow=True, vignette=True, scan=False):
    if glow:
        out = post(np.clip(img, 0, 1), em, vignette=vignette)
        im = Image.fromarray(out).resize((1920, 1080), Image.NEAREST)
    else:
        im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).resize((1920, 1080), Image.NEAREST)
    if scan:   # CRT scanlines: every 4th screen row darkened (one per game pixel)
        a = np.asarray(im).astype(np.float32)
        a[3::4] *= 0.55
        im = Image.fromarray(a.astype(np.uint8))
    im.save(f'{OUT}/{name}.png', optimize=True)
    return im


def canvas(top, bottom):
    yy = np.linspace(0, 1, H)[:, None, None]
    img = (C(top) * (1 - yy) + C(bottom) * yy) * np.ones((H, W, 3), np.float32)
    return img, np.zeros_like(img)


# ================================================================== the five styles
def s1_classic():
    """8-BIT CLASSIC: black screen, a 16x16 knight, flat NES-style letters"""
    img = np.zeros((H, W, 3), np.float32); em = np.zeros_like(img)
    blit(img, em, K16, W // 2 - 32, 54, scale=4)
    draw_text(img, em, 'SURYABIT', W // 2, 140, scale=4, bands=('#ffe04a', '#ff9a2a', '#d02a3c', '#d02a3c'))
    draw_text(img, em, 'GAMES', W // 2, 182, scale=3, spacing=2, bands=('#5a8cff', '#2f56b8'))
    return save(img, em, '1_8bit_classic', glow=False)


def s2_heroic():
    """16-BIT HEROIC: a 32x32 knight, glowing fire, bevelled letters with outline and shadow, embers"""
    img, em = canvas('#0a0b18', '#1a0c14')
    # warm light pooled around the flame
    yy, xx = np.mgrid[0:H, 0:W]
    d = np.hypot(xx - W / 2, (yy - 78) * 1.2)
    img += (np.clip(1 - d / 120, 0, 1) ** 2)[..., None] * C('#5a2010') * 0.8
    embers(img, em, 60, 7, (100, 10, 380, 130))
    blit(img, em, K32, W // 2 - 48, 22, scale=3)
    draw_text(img, em, 'SURYABIT', W // 2, 140, scale=4, bold=True,
              bands=('#ffe04a', '#ffb02a', '#ff7a1a', '#e8402a', '#c8203a', '#a01430'),
              outline='#1a0608', shadow=(0, 4, '#000000'), highlight='#fff6c8', glow=0.25)
    draw_text(img, em, 'GAMES', W // 2, 190, scale=3, bold=True, spacing=3,
              bands=('#a8c8ff', '#5a8cff', '#2f56b8', '#1e3a8a'), outline='#060a1a', shadow=(0, 3, '#000000'))
    return save(img, em, '2_16bit_heroic')


def s3_neon():
    """ARCADE NEON: the knight drawn as a glowing outline, neon-tube letters, CRT scanlines"""
    img = np.zeros((H, W, 3), np.float32) + C('#05040a'); em = np.zeros_like(img)
    for y in range(150, H, 10):    # a perspective floor grid
        img[y, :] = C('#1a0a2a') * (0.4 + (y - 150) / 200)
    for x in range(-400, W + 400, 40):
        for y in range(150, H):
            xx = int(W / 2 + (x - W / 2) * (1 + (y - 150) / 60))
            if 0 <= xx < W: img[y, xx] = C('#1a0a2a') * (0.4 + (y - 150) / 200)
    GROUP = {**{c: 1 for c in 'asmMLWoO'}, **{c: 2 for c in 'drRp'}, **{c: 3 for c in 'bB'},
             **{c: 4 for c in 'gG'}, **{c: 5 for c in 'cC'}, **{c: 6 for c in 'qfFYH'}}
    NEON = {1: ('#4ad8ff', '#2a9aff'), 2: ('#ff4a8a', '#ff1a5a'), 3: ('#6a7aff', '#3a4aff'),
            4: ('#ffd84a', '#ffb02a'), 5: ('#7a5aff', '#5a3aff')}
    lab = np.zeros((32, 32), np.int8)
    for y, r in enumerate(KNIGHT):
        for x, c in enumerate(r):
            if c != '.': lab[y, x] = GROUP[c]
    sc = 3
    L3 = lab.repeat(sc, 0).repeat(sc, 1)
    Lp = np.pad(L3, 1)
    diff = np.zeros(L3.shape, bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        diff |= Lp[1 + dy:1 + dy + L3.shape[0], 1 + dx:1 + dx + L3.shape[1]] != L3
    x0, y0 = W // 2 - 48, 18
    line = diff & (L3 > 0) & (L3 != 6)
    for g, (core, glow) in NEON.items():
        ys, xs = np.nonzero(line & (L3 == g))
        img[ys + y0, xs + x0] = C(core); em[ys + y0, xs + x0] = C(glow) * 0.9
    eyes = np.array([[c == 'F' and y < 12 for c in r] for y, r in enumerate(KNIGHT)]).repeat(sc, 0).repeat(sc, 1)
    ys, xs = np.nonzero(eyes)
    img[ys + y0, xs + x0] = C('#ffa02a'); em[ys + y0, xs + x0] = C('#ffa02a')
    rgba = K32.rgba.repeat(sc, 0).repeat(sc, 1); ems = K32.emis.repeat(sc, 0).repeat(sc, 1)
    ys, xs = np.nonzero(ems)
    col = rgba[ys, xs, :3] / 255.0
    img[ys + y0, xs + x0] = col; em[ys + y0, xs + x0] = col
    # neon letters: a hot core inside a coloured tube
    draw_text(img, em, 'SURYABIT', W // 2, 132, scale=4, bands=('#ff4a6a',), outline='#ff1a4a', glow=1.0)
    draw_text(img, em, 'SURYABIT', W // 2, 132, scale=4, bands=('#ffe86a', '#ffd04a', '#ffb03a'), glow=1.0)
    draw_text(img, em, 'GAMES', W // 2, 180, scale=3, spacing=3, bands=('#2a8aff',), outline='#1a5aff', glow=1.0)
    draw_text(img, em, 'GAMES', W // 2, 180, scale=3, spacing=3, bands=('#c8f0ff',), glow=1.0)
    return save(img, em, '3_arcade_neon', scan=True)


def shield_mask(w, h):
    m = np.zeros((h, w), bool)
    for y in range(h):
        t = y / h
        hw = w / 2 if t < 0.5 else w / 2 * math.sqrt(max(0.0, 1 - ((t - 0.5) / 0.5) ** 2))
        m[y, int(round(w / 2 - hw)):int(round(w / 2 + hw))] = True
    return m


def s4_crest():
    """ROYAL CREST: the knight inside a heater shield, the name on a crimson ribbon"""
    img, em = canvas('#0b0912', '#120a10')
    sw, sh = 96, 112
    sx, sy = W // 2 - sw // 2, 14
    outer = shield_mask(sw, sh)
    rim = outer & ~binary_erosion(outer, iterations=2)
    border = binary_erosion(outer, iterations=2) & ~binary_erosion(outer, iterations=7)
    field = binary_erosion(outer, iterations=7)
    reg = img[sy:sy + sh, sx:sx + sw]
    yy = np.arange(sh)[:, None] * np.ones((1, sw))
    fld = C('#1e3a8a') * (1 - 0.5 * (yy / sh))[..., None]
    chk = ((np.arange(sh)[:, None] // 6 + np.arange(sw)[None, :] // 6) % 2 == 0)
    fld = np.where(chk[..., None], fld, fld * 0.82)    # a faint diaper pattern on the field
    reg[field] = fld[field]
    reg[border] = C('#a01430'); reg[rim] = C('#f0c040')
    reg[np.roll(rim, 1, 0) & border] = C('#ffe890')
    # the knight from the waist up, standing in the shield
    top = Big('kt', KNIGHT[:22] + ['.' * 32] * 10, KPAL, KEM, '#07070b', n=32)
    blit(img, em, top, W // 2 - 32, sy + 12, scale=2)
    # ribbon
    rw, rh, ry = 230, 26, 128
    rx = W // 2 - rw // 2
    for side in (0, 1):    # tails tucked behind the ribbon ends, with a V notch
        for y in range(rh):
            for k in range(24):     # k = 0 at the outer tip
                notch = max(0.0, 9 - abs(y - (rh - 1) / 2) * 0.75)
                if k < notch: continue
                x = rx - 24 + k if side == 0 else rx + rw + 23 - k
                edge = y <= 2 or y >= rh - 3
                col = C('#a8761e') if edge else (C('#4a0816') if k > 19 else C('#7a0e22'))
                img[ry + 7 + y, x] = col
    for y in range(rh):
        for x in range(rw):
            img[ry + y, rx + x] = C('#a01430') if 2 < y < rh - 3 else C('#f0c040')
    draw_text(img, em, 'SURYABIT', W // 2, ry + 6, scale=2, bold=True, spacing=2,
              bands=('#fff0a0', '#ffd04a', '#f0a02a'), shadow=(0, 1, '#3a0610'))
    draw_text(img, em, 'GAMES', W // 2, 168, scale=3, bold=True, spacing=4, bands=('#8ab4ff', '#3a6ad8', '#2346a8'),
              shadow=(0, 2, '#000000'))
    embers(img, em, 24, 11, (150, 0, 330, 120))
    return save(img, em, '4_royal_crest')


def s5_silhouette():
    """SILHOUETTE: a black knight on a hill against a crimson horizon; only the fire has colour"""
    img, em = canvas('#06060c', '#2a0a14')
    yy = np.arange(H)[:, None]
    img += (np.clip((yy - 40) / 110, 0, 1) ** 2)[..., None] * C('#5a1420') * 0.6 * np.ones((1, W, 1))
    hill = np.zeros((H, W), bool)
    for x in range(W):
        top = 118 + 0.0016 * (x - W / 2) ** 2 + 2 * math.sin(x / 9.0)
        hill[int(top):, x] = True
    img[hill] = C('#050407')
    rgba = K32.rgba.repeat(3, 0).repeat(3, 1); ems = K32.emis.repeat(3, 0).repeat(3, 1)
    solid = rgba[..., 3] > 0
    x0, y0 = W // 2 - 48, 120 - 96 + 3
    ys, xs = np.nonzero(solid & ~ems)
    img[ys + y0, xs + x0] = C('#050407')
    rim = solid & ~ems & ~np.roll(solid, 3, axis=1)     # a thin rim of horizon light on his left edges
    rim |= solid & ~ems & ~np.roll(solid, -3, axis=1)
    ys, xs = np.nonzero(rim)
    img[ys + y0, xs + x0] = C('#5a1a26')
    ys, xs = np.nonzero(ems)
    col = rgba[ys, xs, :3] / 255.0
    img[ys + y0, xs + x0] = col; em[ys + y0, xs + x0] = col
    embers(img, em, 30, 5, (180, 10, 300, 90))
    draw_text(img, em, 'SURYABIT', W // 2, 158, scale=4, spacing=3,
              bands=('#ffe04a', '#ffa02a', '#ff5a1a', '#d02a3c'), glow=0.55)
    draw_text(img, em, 'GAMES', W // 2, 200, scale=2, spacing=8, bands=('#6a9aff', '#3a6ad8'), glow=0.3)
    return save(img, em, '5_silhouette')


STYLES = [('8-BIT CLASSIC', s1_classic), ('16-BIT HEROIC', s2_heroic), ('ARCADE NEON', s3_neon),
          ('ROYAL CREST', s4_crest), ('SILHOUETTE', s5_silhouette)]

if __name__ == '__main__':
    import os, sys
    os.makedirs(OUT, exist_ok=True)
    pick = sys.argv[1:]
    for i, (name, fn) in enumerate(STYLES, 1):
        if not pick or str(i) in pick:
            fn()
    print('done')

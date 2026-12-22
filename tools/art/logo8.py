"""python tools/art/logo8.py  ->  logo_out/ (the still at 96x54, 480x270 and 1920x1080, a 4-frame flicker strip and GIF)

SURYABIT GAMES boot logo, 8-bit classic (chosen 21 Dec): a knight raising a torch in a dark dungeon,
the torchlight lighting the brick wall in stepped bands. One pixel grid for everything: 96x54 cells,
x5 = the game's 480x270, x20 = 1920x1080."""
import numpy as np
from PIL import Image

from logo import F5, text_mask

F3 = {   # a tiny 3x5 font for the subtitle
    'G': [".##", "#..", "#.#", "#.#", ".##"],
    'A': [".#.", "#.#", "###", "#.#", "#.#"],
    'M': ["#...#", "##.##", "#.#.#", "#...#", "#...#"],
    'E': ["###", "#..", "##.", "#..", "###"],
    'S': [".##", "#..", ".#.", "..#", "##."],
}


F4 = {   # compact 4x6 letters for the title (I, T, Y are 3 wide)
    'S': [".###", "#...", "#...", ".##.", "...#", "###."],
    'U': ["#..#", "#..#", "#..#", "#..#", "#..#", ".##."],
    'R': ["###.", "#..#", "#..#", "###.", "#.#.", "#..#"],
    'Y': ["#.#", "#.#", ".#.", ".#.", ".#.", ".#."],
    'A': [".##.", "#..#", "#..#", "####", "#..#", "#..#"],
    'B': ["###.", "#..#", "###.", "#..#", "#..#", "###."],
    'I': ["###", ".#.", ".#.", ".#.", ".#.", "###"],
    'T': ["###", ".#.", ".#.", ".#.", ".#.", ".#."],
}


def mask4(s, spacing=1):
    parts = []
    for i, ch in enumerate(s):
        parts.append(np.array([[c == '#' for c in r] for r in F4[ch]], bool))
        if i < len(s) - 1:
            parts.append(np.zeros((6, spacing), bool))
    return np.concatenate(parts, axis=1)


def mask3(s, spacing=1):
    parts = []
    for i, ch in enumerate(s):
        parts.append(np.array([[c == '#' for c in r] for r in F3[ch]], bool))
        if i < len(s) - 1:
            parts.append(np.zeros((5, spacing), bool))
    return np.concatenate(parts, axis=1)

GW, GH = 96, 54
OUT = 'logo_out'


def C(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


PAL = {
    'k': '#0c0a10',                                                  # outline
    'a': '#22242e', 's': '#3c4256', 'm': '#646c88', 'M': '#98a2bc', 'L': '#d8deea',   # steel
    'r': '#a81830', 'R': '#e83848',                                  # plume
    'b': '#1c3c9c', 'B': '#3c6cdc', 'g': '#b8862a', 'G': '#f0c040',  # tabard, gold
    'c': '#182050', 'C': '#2c3c88',                                  # cape
    'w': '#5a2e14', 'W': '#a8622a',                                  # torch handle (wood)
    'q': '#c82818', 'f': '#f86018', 'F': '#f8a030', 'Y': '#f8e050', 'H': '#fffce0',   # fire
    'e': '#f8a030',                                                  # eyes catching the fire
}

# 20x26 knight; the torch rises from his right fist (viewer's right)
KNIGHT = [
    "...............F....",
    "..............FYF...",
    "......rR.....FYHYF..",
    ".....rRR.....fYHYf..",
    "....rRr......qfYfq..",
    ".....kssmk....qfq...",
    "....ksmMMMk...kmk...",
    "....ksMLLMk....W....",
    "....kkkkkkk....W....",
    "....ksekkek...kWk...",
    "....ksmMMMk..kLWMk..",
    ".....ksmmk...kMLMk..",
    "..ksmMkkkMmsk.kMk...",
    ".ksmMMLLLMMMskMk....",
    "cksMMLLLLMMMMsk.....",
    "cksMMMLLLMMMsk......",
    "ccksMggggggsk.......",
    "cckLsbBBGBBsk.......",
    "cckLksBGYGBk........",
    "c.kk.sbBGBBk........",
    "c...ksbbBbbk........",
    "....ksmkksmk........",
    "....ksMkksMk........",
    "....ksLkksLk........",
    "...kksmkksmkk.......",
    "...kkkk...kkkk......",
]
EMIS = set('qfFYHe')
FLAME_C = (16, 2)          # flame centre in knight cells

# brick wall + floor, lit in 5 stepped bands
WALL = [('#000000', '#000000', '#000000'),                  # band 0: unlit
        ('#2a160e', '#3a2014', '#120a06'),                  # (brick, brick top, mortar)
        ('#4a2818', '#5e3420', '#1e100a'),
        ('#74402a', '#8e5236', '#2e1810'),
        ('#a45c3a', '#c47448', '#46261a'),
        ('#d4864e', '#f0a466', '#62341e')]
FLOOR = [('#000000', '#000000'), ('#1e1410', '#0e0806'), ('#382620', '#180e0a'), ('#5a3c30', '#26160e'),
         ('#7e5644', '#3a2216'), ('#a8765a', '#52301e')]
RADII = [6, 11, 16, 21, 27]       # band edges in cells, brightest first


def scene(t=0):
    img = np.zeros((GH, GW, 3), np.float32)
    kx, ky = 38, 3
    fx, fy = kx + FLAME_C[0], ky + FLAME_C[1]
    floor_y = ky + 26 - 1
    jit = [0, 1, 0, -1][t % 4]
    yy, xx = np.mgrid[0:GH, 0:GW]
    d = np.hypot(xx - fx, (yy - fy) * 0.95)
    band = np.zeros((GH, GW), int)
    for i, r in enumerate(RADII):
        rr = r + jit
        inside = d < rr
        edge = (d >= rr) & (d < rr + 1.5) & ((xx + yy) % 2 == 0)   # checkerboard dither at each step
        band = np.where((inside | edge) & (band == 0), 5 - i, band)
    # wall bricks 8x4 cells (1-cell mortar), rows offset by half a brick
    for y in range(floor_y):
        for x in range(GW):
            b = band[y, x]
            if b == 0: continue
            mortar = (y % 3 == 2) or ((x + (3 if (y // 3) % 2 else 0)) % 6 == 5)
            top = (y % 3 == 0) and not mortar
            br, bt, mo = WALL[b]
            img[y, x] = C(mo if mortar else (bt if top else br))
    # floor flagstones 10x3 below his feet, fading to the front
    for y in range(floor_y, floor_y + 4):
        for x in range(GW):
            b = band[y, x]
            if b == 0: continue
            seam = (y - floor_y) % 3 == 2 or (x + (5 if ((y - floor_y) // 3) % 2 else 0)) % 10 == 9
            st, se = FLOOR[b]
            img[y, x] = C(se if seam else st)
    # the knight (flame frames flicker)
    flick = {0: {}, 1: {'Y': 'F', 'H': 'Y'}, 2: {}, 3: {'F': 'Y'}}[t % 4]
    for y, r in enumerate(KNIGHT):
        for x, c in enumerate(r):
            if c == '.': continue
            c2 = flick.get(c, c) if c in 'FYH' and y < 6 else c
            img[ky + y, kx + x] = C(PAL[c2])
    # letters: flat NES colours, no glow
    def put(s, y, bands, spacing=1, font=3):
        m = mask3(s, spacing) if font == 3 else mask4(s, spacing)
        h, w = m.shape
        x0 = GW // 2 - w // 2
        ys, xs = np.nonzero(m)
        bi = np.clip((ys * len(bands)) // h, 0, len(bands) - 1)
        img[ys + y, xs + x0] = np.stack([C(b) for b in bands])[bi]
    put('SURYABIT', 36, ('#f8e050', '#f8a030', '#e83848'), font=4)
    put('GAMES', 45, ('#7ca4ff', '#7ca4ff', '#3c6cdc'), spacing=2, font=3)
    return img


def to_image(img, scale):
    a = (np.clip(img, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(a).resize((GW * scale, GH * scale), Image.NEAREST)


if __name__ == '__main__':
    import os
    os.makedirs(OUT, exist_ok=True)
    s0 = scene(0)
    to_image(s0, 20).save(f'{OUT}/SURYABIT_logo_8bit_1920x1080.png', optimize=True)
    to_image(s0, 5).save(f'{OUT}/SURYABIT_logo_8bit_480x270.png', optimize=True)
    to_image(s0, 1).save(f'{OUT}/SURYABIT_logo_8bit_96x54.png', optimize=True)
    strip = Image.new('RGB', (GW * 5 * 4, GH * 5))
    for t in range(4):
        strip.paste(to_image(scene(t), 5), (t * GW * 5, 0))
    strip.save(f'{OUT}/SURYABIT_logo_flicker_strip_480x270.png', optimize=True)
    frames = [to_image(scene(t), 10) for t in range(4)]
    frames[0].save(f'{OUT}/SURYABIT_logo_8bit_flicker.gif', save_all=True, append_images=frames[1:],
                   duration=[140, 110, 150, 120], loop=0)
    print('done')

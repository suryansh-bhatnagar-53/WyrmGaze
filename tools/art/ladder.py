"""python tools/art/ladder.py export [out]   (default public/assets/ladder)

Between-maze transition: the hero climbs down a ladder in a torch-lit shaft.

Scene grid 240x135 cells (x2 = the game's 480x270). Assets:
  hero climb frames (back view, 16x22): climb0..3 and stand; the torch is strapped to his back, flame over his right shoulder
  a seamless, pre-lit shaft strip (240x192: stone wall, ladder, wall torches) that scrolls up while he descends
  the shaft bottom (240x56: the floor where the ladder ends)
  wall-torch flame frames (6x9, 4 frames), drawn at the torch spots listed in the json
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image

GW, GH = 240, 135


def C(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


PAL = {'h': '#a4502c', 'j': '#d9843f', 'i': '#6a2e24', 's': '#f6c9a0', 'z': '#d29070',
       'r': '#d63f3f', 'q': '#8e2238', 't': '#3f8f70', 'u': '#275d55', 'v': '#6cc08f', 'b': '#6e4428',
       'p': '#4d3d66', 'P': '#33284a', 'k': '#6a3a24', 'K': '#4a2616', 'w': '#8a5530', 'W': '#5a3418',
       'g': '#e8501a', 'f': '#ff9a2a', 'F': '#ffd24a', 'Y': '#fff4c8', 'o': '#1a1016'}
EMIS = set('gfFY')


# ------------------------------------------------------------------ the hero, back view, climbing
def line(g, a, b, ch, w=1):
    (x0, y0), (x1, y1) = a, b
    n = max(abs(x1 - x0), abs(y1 - y0), 1)
    for k in range(n + 1):
        x = round(x0 + (x1 - x0) * k / n); y = round(y0 + (y1 - y0) * k / n)
        for dx in range(w):
            if 0 <= y < len(g) and 0 <= x + dx < len(g[0]):
                g[y][x + dx] = ch


def put(g, x, y, rows):
    for dy, r in enumerate(rows):
        for dx, c in enumerate(r):
            if c != '.' and 0 <= y + dy < len(g) and 0 <= x + dx < len(g[0]):
                g[y + dy][x + dx] = c


FLAMES = [[".g.", "gfg", "fFf", "gFg", ".f."], [".g..", ".gfg", "gfFf", ".gFg", "..f."],
          ["..g.", "gfg.", "fFfg", "gFg.", ".f.."], [".g.", "gfg", "fYf", "gFg", ".f."]]


def hero(frame):
    """frame 0..3 = climb cycle, 4 = standing at the bottom"""
    g = [['.'] * 16 for _ in range(22)]
    hands = {0: ((1, 2), (14, 9)), 1: ((1, 5), (14, 6)), 2: ((1, 9), (14, 2)), 3: ((1, 6), (14, 5)),
             4: ((3, 14), (12, 14))}[frame]
    feet = {0: ((5, 21), (10, 17)), 1: ((5, 20), (10, 20)), 2: ((5, 17), (10, 21)), 3: ((5, 20), (10, 20)),
            4: ((5, 21), (10, 21))}[frame]
    # legs: hip -> knee -> boot (a raised foot bends the knee outwards)
    for (fx, fy), hip, side in ((feet[0], (5, 14), -1), (feet[1], (10, 14), 1)):
        knee = (hip[0] + (side if fy < 20 else 0), (hip[1] + fy) // 2 + (0 if fy < 20 else 1))
        line(g, hip, knee, 'p', 2); line(g, knee, (fx, fy - 1), 'p', 2)
        line(g, (hip[0] + (1 if side < 0 else 0), hip[1] + 1), (fx + (1 if side < 0 else 0), fy - 1), 'P')
        put(g, fx - (1 if side < 0 else 0), fy, ["kkK" if side < 0 else "Kkk"])
    # body
    put(g, 3, 8, ["vttttttttu",
                  "ttttttttuu",
                  "ttvttttuuu",
                  "tttttttuuu",
                  "ttttttuuuu",
                  "bbbbbbbbbb"])
    put(g, 4, 14, ["pppPpppP"])
    # torch on his back: handle across the back, flame over the right shoulder
    for (x, y) in ((12, 4), (12, 5), (11, 6), (11, 7), (10, 8), (9, 9), (8, 10), (7, 11), (6, 12)):
        g[y][x] = 'w'
        if 0 <= x + 1 < 16 and g[y][x + 1] not in '.': g[y][x + 1] = 'W'
    put(g, 11, 0, FLAMES[frame % 4])
    put(g, 11, 4, [".o."]) if False else None
    # arms: shoulder -> hand, sleeve then skin
    for (hx, hy), sh in ((hands[0], (3, 9)), (hands[1], (12, 9))):
        line(g, sh, (hx + (0 if hx < 8 else -1), hy + 1), 'u' if hx < 8 else 't', 2)
        put(g, hx - (0 if hx < 8 else 1), hy, ["ss", "zs"] if hx < 8 else ["ss", "sz"])
    # head (back of the head: all hair), scarf knot and tail
    put(g, 4, 2, ["..jjhh..",
                  ".jhhhhhh",
                  "jhhhhhhi",
                  "zhhhhhhz",
                  ".ihhhhi.",
                  "..iiii.."])
    put(g, 4, 8, [".rrrrrr.", "..qrrq.."])
    put(g, 6, 10, ["r", "rq", ".r"])
    return g


def grid_rgba(g):
    h, w = len(g), len(g[0])
    a = np.zeros((h, w, 4), np.uint8); e = np.zeros((h, w), bool)
    for y in range(h):
        for x in range(w):
            c = g[y][x]
            if c != '.':
                a[y, x, :3] = (C(PAL[c]) * 255).astype(np.uint8); a[y, x, 3] = 255; e[y, x] = c in EMIS
    # 1-px dark outline around solid, non-glowing pixels
    out = a.copy()
    for y in range(h):
        for x in range(w):
            if a[y, x, 3] == 0 and any(0 <= y + dy < h and 0 <= x + dx < w and a[y + dy, x + dx, 3] and not e[y + dy, x + dx]
                                       for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                out[y, x] = (20, 12, 22, 255)
    return out, e


# ------------------------------------------------------------------ the shaft: wall, ladder, torches (pre-lit)
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16.0
RAIL_X = (111, 127)                     # ladder rails (2 cells wide each)
RUNG = 8                                # a rung every 8 cells
HERO_X, HERO_Y = 112, 62                # where the hero stands on screen (cells)
TORCHES = [(70, 24), (170, 72), (70, 120), (170, 168)]   # wall torches in the 192-row strip (bracket top)
TORCH_FLOOR = [(70, 6)]                                 # the torch in the shaft-bottom piece
WARM = np.array([1.0, 0.62, 0.32], np.float32)


def flame_frames():
    F = [["..g...", ".gfg..", ".fFfg.", "gfYFf.", "gFYFg.", ".fFf..", "..g..."],
         ["...g..", "..gfg.", ".gfFf.", ".fFYfg", ".gFYF.", "..fFf.", "...g.."],
         ["..g...", ".gfg..", "gfFf..", "gfFYf.", ".gYFfg", ".fFf..", "..f..."],
         ["...g..", "..gf..", ".gfFg.", "gfFYf.", "gFYFg.", ".fFfg.", "..g..."]]
    out = []
    for f in F:
        a = np.zeros((7, 6, 4), np.uint8)
        for y, r in enumerate(f):
            for x, c in enumerate(r):
                if c != '.': a[y, x, :3] = (C(PAL[c]) * 255).astype(np.uint8); a[y, x, 3] = 255
        out.append(a)
    return out


def light_map(h, spots, ambient=0.10):
    yy, xx = np.mgrid[0:h, 0:GW].astype(np.float32)
    L = np.zeros((h, GW, 3), np.float32) + ambient * np.array([0.75, 0.8, 1.0], np.float32)
    for (tx, ty) in spots:
        for wrap in (-h, 0, h) if h == 192 else (0,):
            d = np.hypot(xx - tx, (yy - (ty - 3 + wrap)) * 1.05)
            L += (np.clip(1 - d / 74, 0, 1) ** 1.5 * 1.15)[..., None] * WARM
    return L


def quantise(L):
    h, w = L.shape[:2]
    by = np.tile(BAYER, (h // 4 + 1, w // 4 + 1))[:h, :w][..., None]
    return np.floor(np.clip(L, 0, 1.6) * 7.0 + by) / 7.0


def stone_wall(h, rng):
    alb = np.zeros((h, GW, 3), np.float32)
    base, top, mortar = C('#5c4c46'), C('#76625a'), C('#241c20')
    shade = rng.uniform(0.82, 1.12, (h // 8 + 1, GW // 16 + 2))
    for y in range(h):
        row = y // 8; off = 8 if row % 2 else 0
        for x in range(GW):
            col = (x + off) // 16
            if y % 8 == 7 or (x + off) % 16 == 15:
                alb[y, x] = mortar
            else:
                alb[y, x] = (top if y % 8 == 0 else base) * shade[row % len(shade), col]
    cracks = rng.random((h, GW)) < 0.025
    alb[cracks] *= 0.6
    return alb


def ladder_and_torches(alb, h, spots, rails_to=None):
    wood, wood_hi, wood_lo = C('#7a4a26'), C('#a8642a'), C('#4a2a14')
    end = h if rails_to is None else rails_to
    for rx in RAIL_X:
        alb[:end, rx] = wood_hi; alb[:end, rx + 1] = wood
        alb[:end, rx + 2] *= 0.55                                       # the rail's shadow on the wall
    for y in range(0, end):
        if y % RUNG == 6:
            alb[y, RAIL_X[0] + 2:RAIL_X[1]] = wood_hi
        elif y % RUNG == 7:
            alb[y, RAIL_X[0] + 2:RAIL_X[1]] = wood_lo
            alb[min(y + 1, h - 1), RAIL_X[0] + 2:RAIL_X[1]] *= 0.6          # rung shadow
    iron, stick = C('#2a2a32'), C('#6a3a1e')
    for (tx, ty) in spots:
        alb[ty:ty + 9, tx:tx + 2] = stick                                   # the torch handle
        alb[ty + 6:ty + 8, tx - 2:tx + 4] = iron                             # the iron bracket
        alb[ty + 8:ty + 12, tx] = iron
    return alb


def vignette(img):
    xx = np.abs(np.arange(GW) - GW / 2) / (GW / 2)
    return img * (1 - 0.55 * xx ** 2)[None, :, None]


def shaft_strip(h=192, seed=4):
    rng = np.random.default_rng(seed)
    alb = ladder_and_torches(stone_wall(h, rng), h, TORCHES)
    return vignette(alb * quantise(light_map(h, TORCHES)))


def shaft_bottom(seed=9):
    h = 112; rng = np.random.default_rng(seed)
    alb = stone_wall(h, rng)
    ground = 44
    alb = ladder_and_torches(alb, h, TORCH_FLOOR, rails_to=ground)
    # an arched doorway on the right, glowing faintly from the next cave
    yy, xx = np.mgrid[0:h, 0:GW]
    arch = ((xx - 182) ** 2 / 16 ** 2 + (yy - 22) ** 2 / 14 ** 2 <= 1) | ((np.abs(xx - 182) < 16) & (yy >= 22))
    arch &= yy < ground
    alb[arch] = C('#120c14')
    rim = arch & ~np.roll(arch, 1, 1) | arch & ~np.roll(arch, -1, 1) | arch & ~np.roll(arch, 1, 0)
    alb[rim] = C('#8a7268')
    # the floor: big flagstones, seen from the side
    for y in range(ground, h):
        deep = max(0.0, (y - ground - 12) / (h - ground - 12))            # bedrock fades into the dark
        for x in range(GW):
            if y - ground < 12:
                alb[y, x] = C('#3a302e') if (y - ground) % 6 == 5 or (x + 13 * ((y - ground) // 6)) % 24 == 23 \
                    else C('#54463e') * (1.08 if y == ground else 1.0)
            else:
                alb[y, x] = C('#2e2628') * (1 - 0.8 * deep) * (0.85 + 0.3 * rng.random())
    L = light_map(h, TORCH_FLOOR + [(182, 40)], 0.10)
    glow = np.exp(-(((xx - 182) / 20.0) ** 2 + ((yy - 34) / 12.0) ** 2))[..., None] * C('#ffb070') * 0.6
    img = alb * quantise(L) + glow * arch[..., None]
    return vignette(img), ground


def to_png(img, path):
    Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, optimize=True)


def export(out):
    """public/assets/ladder/: everything the game needs for the ladder transition (see ladder.json)"""
    os.makedirs(out, exist_ok=True)
    to_png(shaft_strip(), f'{out}/shaft_strip.png')
    bottom, ground = shaft_bottom(); to_png(bottom, f'{out}/shaft_bottom.png')
    names = ['climb0', 'climb1', 'climb2', 'climb3', 'stand']
    frames = [grid_rgba(hero(f)) for f in range(5)]
    sheet = np.concatenate([f[0] for f in frames], 1)
    glow = np.concatenate([np.where(f[1][..., None], f[0], 0) for f in frames], 1).astype(np.uint8)
    Image.fromarray(sheet, 'RGBA').save(f'{out}/hero_climb.png', optimize=True)
    Image.fromarray(glow, 'RGBA').save(f'{out}/hero_climb_emissive.png', optimize=True)
    fl = np.concatenate(flame_frames(), 1)
    Image.fromarray(fl, 'RGBA').save(f'{out}/torch_flame.png', optimize=True)

    def atlas(image, names, w, h):
        return {'frames': {n: {'frame': {'x': i * w, 'y': 0, 'w': w, 'h': h}, 'rotated': False, 'trimmed': False,
                               'spriteSourceSize': {'x': 0, 'y': 0, 'w': w, 'h': h}, 'sourceSize': {'w': w, 'h': h}}
                           for i, n in enumerate(names)},
                'meta': {'image': image, 'size': {'w': w * len(names), 'h': h}, 'scale': '1'}}
    json.dump(atlas('hero_climb.png', names, 16, 22), open(f'{out}/hero_climb.json', 'w'), indent=1)
    json.dump(atlas('torch_flame.png', [f'flame{k}' for k in range(4)], 6, 7), open(f'{out}/torch_flame.json', 'w'), indent=1)
    json.dump({
        'note': 'All numbers are in scene cells. The scene is 240x135 cells, drawn at 2x (480x270). See ASSETS.md.',
        'scale': 2,
        'strip': {'image': 'shaft_strip.png', 'w': GW, 'h': 192, 'tilesVertically': True},
        'bottom': {'image': 'shaft_bottom.png', 'w': GW, 'h': bottom.shape[0], 'groundRow': ground},
        'torchesInStrip': [{'x': x, 'y': y} for (x, y) in TORCHES],
        'torchesInBottom': [{'x': x, 'y': y} for (x, y) in TORCH_FLOOR],
        'flameOffset': {'x': -2, 'y': -7, 'fps': 8, 'note': 'each torch starts on a different frame'},
        'hero': {'x': HERO_X, 'y': HERO_Y, 'w': 16, 'h': 22, 'climbFrames': names[:4], 'landFrame': 'stand',
                 'frameSeconds': 0.15},
        'climb': {'rungSpacing': RUNG, 'secondsPerRung': 0.3, 'cellsPerSecond': round(RUNG / 0.3, 3),
                  'stepSoundOnFrames': ['climb0', 'climb2']},
        'landing': {'note': 'stack the bottom piece under the strip; stop when the hero\'s feet are on groundRow',
                    'cameraTopWhenLanded': 'bottomTop + groundRow - (hero.y + hero.h)'},
        'caption': {'lines': ['MAZE n/6', '<cave name>'], 'y': [115, 121], 'fadeInSeconds': [0.3, 0.8]},
        'sounds': {'step': ['ladder_step_1', 'ladder_step_2', 'ladder_step_3'], 'loop': 'torch_crackle_loop',
                   'land': 'ladder_land'},
    }, open(f'{out}/ladder.json', 'w'), indent=1)


if __name__ == '__main__':
    if sys.argv[1:2] == ['export']:
        export(sys.argv[2] if len(sys.argv) > 2 else 'public/assets/ladder'); sys.exit()
    os.makedirs('ladder_out', exist_ok=True)
    frames = [grid_rgba(hero(f))[0] for f in range(5)]
    strip = np.concatenate([np.pad(f, ((0, 0), (0, 2), (0, 0))) for f in frames], 1)
    bg = Image.new('RGBA', (strip.shape[1] * 10, strip.shape[0] * 10), (50, 44, 54, 255))
    bg.alpha_composite(Image.fromarray(strip, 'RGBA').resize((strip.shape[1] * 10, strip.shape[0] * 10), Image.NEAREST))
    bg.save('ladder_out/hero_frames_preview.png')
    strip = shaft_strip(); bottom, ground = shaft_bottom()
    to_png(strip, 'ladder_out/shaft_strip.png'); to_png(bottom, 'ladder_out/shaft_bottom.png')
    both = np.concatenate([strip, strip, bottom], 0)
    Image.fromarray((np.clip(both, 0, 1) * 255).astype(np.uint8)).resize((GW * 3, both.shape[0] * 3), Image.NEAREST).save('ladder_out/shaft_preview.png')

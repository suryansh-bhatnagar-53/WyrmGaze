"""The UI kit and the particle sprites (asset pack v1.8).

    python tools/art/ui_kit.py [out_dir]      (default: public/assets)

Writes (Phaser JSON-hash atlases, game pixels):
  ui/kit.png + kit.json + kit_emissive.png
      panel (24x24, nine-slice, 8 px borders): dark stone with a bronze frame and a crimson gem in each corner
      slider_track, slider_fill (64x3), slider_knob (5x7)
      toggle_off, toggle_on (13x7)
      arrow_left, arrow_right (5x7)
      cursor0, cursor1 (7x7): a small flame that marks the selected row; flicker between the two (glows)
      key_cap (12x12, nine-slice, 4 px borders)
  sprites/particles.png + particles.json + particles_emissive.png, 8x8 cells:
      ember0..3, spark0..2, dust0..1, smoke0..3            (asked for by Claude Code)
      firefly0..1, spore0..2, drip0..2, sparkle0..1, glint0..1   (so every cave keeps its own particles)
"""
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from trial_art import atlas  # noqa: E402


def hx(s, a=255):
    s = s.lstrip('#'); return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def from_rows(rows, pal):
    h, w = len(rows), max(len(r) for r in rows)
    a = np.zeros((h, w, 4), np.uint8)
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c != '.': a[y, x] = pal[c]
    return a


def pack(frames, out_png, out_json, image_name, emissive_names=()):
    """frames: list of (name, rgba). Packs left to right in one row; writes PNG, JSON hash and _emissive.png"""
    W = sum(f.shape[1] for _, f in frames) + len(frames) - 1
    H = max(f.shape[0] for _, f in frames)
    img = np.zeros((H, W, 4), np.uint8); em = np.zeros_like(img)
    fr = {}; x = 0
    for name, f in frames:
        h, w = f.shape[:2]
        img[0:h, x:x + w] = f
        if name in emissive_names: em[0:h, x:x + w] = f
        fr[name] = {'frame': {'x': x, 'y': 0, 'w': w, 'h': h}, 'rotated': False, 'trimmed': False,
                    'spriteSourceSize': {'x': 0, 'y': 0, 'w': w, 'h': h}, 'sourceSize': {'w': w, 'h': h}}
        x += w + 1
    Image.fromarray(img, 'RGBA').save(out_png, optimize=True)
    if emissive_names:
        Image.fromarray(em, 'RGBA').save(out_png.replace('.png', '_emissive.png'), optimize=True)
    json.dump({'frames': fr, 'meta': {'image': image_name, 'size': {'w': W, 'h': H}, 'scale': '1'}},
              open(out_json, 'w'), indent=1)


# ------------------------------------------------------------------ UI kit
def panel():
    n = 24
    a = np.zeros((n, n, 4), np.uint8)
    a[:] = hx('#1c1622', 238)                           # the stone: dark, a touch see-through
    yy, xx = np.mgrid[0:n, 0:n]
    d = np.minimum.reduce([xx, yy, n - 1 - xx, n - 1 - yy])
    a[d == 0] = hx('#0a0608')
    a[d == 1] = hx('#7a4e24')
    a[(d == 2) & ((xx == 2) | (yy == 2))] = hx('#d9a040')      # lit from the top left
    a[(d == 2) & ((xx == n - 3) | (yy == n - 3))] = hx('#4a2c14')
    a[d == 3] = hx('#0e0a12')
    for cx, cy in ((4, 4), (n - 5, 4), (4, n - 5), (n - 5, n - 5)):
        for dx, dy, c in ((0, -1, '#e85a6a'), (-1, 0, '#c8102a'), (1, 0, '#8a0c1e'), (0, 1, '#5a0812'), (0, 0, '#ff8a8a')):
            a[cy + dy, cx + dx] = hx(c)
    return a


def slider():
    track = np.zeros((3, 64, 4), np.uint8)
    track[0] = hx('#0a0608'); track[1] = hx('#2a2030'); track[2] = hx('#4a3c52')
    fill = np.zeros((3, 64, 4), np.uint8)
    fill[0] = hx('#ffd24a'); fill[1] = hx('#ff8a2a'); fill[2] = hx('#b8401c')
    knob = from_rows(['.###.', '#hhb#', '#hbb#', '#bbb#', '#bbd#', '#bdd#', '.###.'],
                     {'#': hx('#1a0c08'), 'h': hx('#fff0b0'), 'b': hx('#d9a040'), 'd': hx('#8a5a2a')})
    return track, fill, knob


def toggles():
    pal = {'#': hx('#1a0c08'), 't': hx('#2a2030'), 'T': hx('#4a3c52'), 'k': hx('#8a8496'), 'K': hx('#c8c2d0'),
           'f': hx('#ff8a2a'), 'F': hx('#ffd24a'), 'n': hx('#d9a040'), 'N': hx('#fff0b0')}
    off = from_rows(['.###########.', '#KKkttttttttT', '#KkktttttttT#', '#kkkttttttTT#', '#kkktttttTTT#', '#kkktttTTTTT#',
                     '.###########.'], pal)
    off = from_rows(['.###########.', '#KKk#ttttttt#', '#Kkk#ttttttt#', '#kkk#ttttttt#', '#kkk#tttTTTT#', '#kkk#TTTTTTT#',
                     '.###########.'], pal)
    on = from_rows(['.###########.', '#FFFFFFF#NNn#', '#FFFFFFF#Nnn#', '#fffffff#nnn#', '#fffffff#nnn#', '#fffffff#nnn#',
                    '.###########.'], pal)
    return off, on


def arrows():
    pal = {'#': hx('#1a0c08'), 'b': hx('#d9a040'), 'h': hx('#fff0b0')}
    right = from_rows(['##...', '#h#..', '#bh#.', '#bbb#', '#bb#.', '#b#..', '##...'], pal)
    left = right[:, ::-1].copy()
    return left, right


def cursors():
    pal = {'g': hx('#e8501a'), 'f': hx('#ff9a2a'), 'F': hx('#ffd24a'), 'Y': hx('#fff4c8')}
    c0 = from_rows(['...g...', '..gfg..', '..fFf..', '.gfYFg.', '.fFYFf.', '.gfFfg.', '..ggg..'], pal)
    c1 = from_rows(['....g..', '..gfg..', '.gfFf..', '.fFYfg.', '.gFYFf.', '.gfFfg.', '..ggg..'], pal)
    return c0, c1


def key_cap():
    n = 12
    a = np.zeros((n, n, 4), np.uint8)
    yy, xx = np.mgrid[0:n, 0:n]
    a[:] = hx('#3a3044')
    a[yy >= n - 3] = hx('#1e1826')                     # the key's front edge
    a[(yy == 1) | (xx == 1)] = hx('#5e5070')           # top-left highlight
    a[(yy == 0) | (xx == 0) | (yy == n - 1) | (xx == n - 1)] = hx('#0a0608')
    for x, y in ((0, 0), (n - 1, 0), (0, n - 1), (n - 1, n - 1)):
        a[y, x] = 0
    return a


def kit(out):
    os.makedirs(f'{out}/ui', exist_ok=True)
    track, fill, knob = slider(); off, on = toggles(); left, right = arrows(); c0, c1 = cursors()
    frames = [('panel', panel()), ('slider_track', track), ('slider_fill', fill), ('slider_knob', knob),
              ('toggle_off', off), ('toggle_on', on), ('arrow_left', left), ('arrow_right', right),
              ('cursor0', c0), ('cursor1', c1), ('key_cap', key_cap())]
    pack(frames, f'{out}/ui/kit.png', f'{out}/ui/kit.json', 'kit.png', emissive_names=('cursor0', 'cursor1'))


# ------------------------------------------------------------------ particles (8x8 cells)
def cell(points):
    """points: list of (x, y, '#rrggbb', alpha)"""
    a = np.zeros((8, 8, 4), np.uint8)
    for x, y, c, al in points:
        a[y, x] = hx(c, al)
    return a


def disc(cx, cy, r, c, al):
    pts = []
    for y in range(8):
        for x in range(8):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if d <= r: pts.append((x, y, c, int(al * (1 - 0.55 * d / max(r, 0.01)))))
    return pts


PARTICLES = {
    # embers cool as they rise: bright 2x2, then 1 px, then a dull red point
    'ember0': cell([(3, 3, '#fff4c8', 255), (4, 3, '#ffd23f', 255), (3, 4, '#ffd23f', 255), (4, 4, '#ff8a2a', 255)]),
    'ember1': cell([(3, 3, '#ffd23f', 255), (4, 3, '#ff8a2a', 220), (3, 4, '#ff8a2a', 220)]),
    'ember2': cell([(3, 3, '#ff8a2a', 255), (4, 4, '#ff5a1a', 140)]),
    'ember3': cell([(3, 3, '#c8321e', 220)]),
    # sparks: short bright streaks (draw rotated to the direction of travel)
    'spark0': cell([(3, 1, '#ff8a2a', 160), (3, 2, '#ffd23f', 230), (3, 3, '#fff4c8', 255), (3, 4, '#fff4c8', 255)]),
    'spark1': cell([(3, 2, '#ff8a2a', 180), (3, 3, '#ffd23f', 255), (3, 4, '#fff4c8', 255)]),
    'spark2': cell([(3, 3, '#ff8a2a', 220), (3, 4, '#ffd23f', 255)]),
    # dust: a mote in the light (not emissive: the game shows it only where the light is bright)
    'dust0': cell([(3, 3, '#f0e6d2', 200)]),
    'dust1': cell([(3, 3, '#d8ccb6', 120), (4, 3, '#d8ccb6', 60)]),
    # smoke: a puff that grows and fades (not emissive)
    'smoke0': cell(disc(3.5, 3.5, 1.2, '#6a5a5a', 170)),
    'smoke1': cell(disc(3.5, 3.5, 2.0, '#5e5050', 140)),
    'smoke2': cell(disc(3.5, 3.5, 2.9, '#544848', 100)),
    'smoke3': cell(disc(3.5, 3.5, 3.6, '#4a4040', 60)),
    # the caves' own particles, as in the concept art
    'firefly0': cell([(3, 3, '#f4ffb0', 255), (2, 3, '#b8e85a', 90), (4, 3, '#b8e85a', 90), (3, 2, '#b8e85a', 90), (3, 4, '#b8e85a', 90)]),
    'firefly1': cell([(3, 3, '#b8e85a', 160)]),
    'spore0': cell([(3, 3, '#7affe0', 255), (3, 4, '#3a9a88', 120)]),
    'spore1': cell([(3, 3, '#ff8ac8', 255), (3, 4, '#9a4a78', 120)]),
    'spore2': cell([(3, 3, '#c8a0ff', 255), (3, 4, '#6a5098', 120)]),
    'drip0': cell([(3, 2, '#8cd8ff', 110), (3, 3, '#aee8ff', 180), (3, 4, '#e6faff', 255)]),
    'drip1': cell([(2, 5, '#bff4ff', 220), (4, 5, '#bff4ff', 220), (3, 4, '#e6faff', 255)]),
    'drip2': cell([(1, 5, '#8cd8ff', 140), (5, 5, '#8cd8ff', 140), (2, 6, '#8cd8ff', 110), (4, 6, '#8cd8ff', 110)]),
    'sparkle0': cell([(3, 3, '#ffffff', 255), (2, 3, '#66d8ff', 220), (4, 3, '#66d8ff', 220), (3, 2, '#66d8ff', 220), (3, 4, '#66d8ff', 220)]),
    'sparkle1': cell([(3, 3, '#aee8ff', 220)]),
    'glint0': cell([(3, 3, '#ffd23f', 255), (2, 3, '#ff5a5a', 110), (4, 3, '#ff5a5a', 110)]),
    'glint1': cell([(3, 3, '#ff5a5a', 200)]),
}
EMISSIVE_PARTICLES = [n for n in PARTICLES if not n.startswith(('dust', 'smoke'))]


def particles(out):
    os.makedirs(f'{out}/sprites', exist_ok=True)
    pack(list(PARTICLES.items()), f'{out}/sprites/particles.png', f'{out}/sprites/particles.json', 'particles.png',
         emissive_names=EMISSIVE_PARTICLES)


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'public/assets'
    kit(out); particles(out)
    print('wrote ui/kit and sprites/particles to', out)

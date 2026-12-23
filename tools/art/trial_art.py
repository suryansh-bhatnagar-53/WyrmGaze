"""Art for the Wyrm's judgement and the final trials (Milestone 4, asset pack v1.6).

    python tools/art/trial_art.py [out_dir]      (default: public/assets)

Writes:
  hud/wyrm_eyes.png + .json + _emissive.png  the HUD eyes, 42x8 frames, drawn at 2x:
        look-2 ... look+2   normal (unchanged from v1.0)
        wide-2 ... wide+2   The Gaze, eyes wide open: taller opening, hotter iris, taller slit pupil
        half                the Gaze warning (and a blink): upper lids half down, pupils centred
        shut                the Gaze's shut phase (and a blink): a thin glowing slit
  sprites/trial.png + .json + _emissive.png  16x16 frames:
        rune0, rune1, rune2      three floating rune stones, each with its own cyan glyph
        exit_seal                a violet rune seal laid over the exit stairs (see-through in the middle)
        exit_unseal0 ... 3       the seal breaking: flare, gold cracks, fragments, sparks (10 fps, once)
  hud/runes.png + .json            7x7 frames: full, empty (sits beside the hearts)
  sprites/hatchling.png + .json + _emissive.png  16x16 frames for The Gaze's reverence (v1.7):
        bow0                     a drake hatchling lowering its head, eyes half shut
        bow1                     bowed low: horns forward, eyes shut, wings folded
  sprites/coin.png + .json + _emissive.png   24x24 frames, drawn at 2x:
        eye, flame               the two faces: a crimson eye sigil and an orange flame sigil, set in gold
        edge0, edge1, edge2      the coin turning towards edge-on (face-free, so they play both ways)
"""
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sprites import EYE, EYE_PAL, S as SPRITES, Sprite, hx  # noqa: E402
from demo_core import eyes as look_eyes  # noqa: E402


def atlas(image, names, w, h):
    frames = {n: {'frame': {'x': i * w, 'y': 0, 'w': w, 'h': h}, 'rotated': False, 'trimmed': False,
                  'spriteSourceSize': {'x': 0, 'y': 0, 'w': w, 'h': h}, 'sourceSize': {'w': w, 'h': h}}
              for i, n in enumerate(names)}
    return {'frames': frames, 'meta': {'image': image, 'size': {'w': w * len(names), 'h': h}, 'scale': '1'}}


def save_strip(path, frames, emis=None):
    """frames: list of HxWx4 uint8; emis: list of HxW bool (or None for no _emissive file)"""
    strip = np.concatenate(frames, 1)
    Image.fromarray(strip, 'RGBA').save(path + '.png', optimize=True)
    if emis is not None:
        g = strip.copy()
        g[~np.concatenate(emis, 1)] = 0
        Image.fromarray(g, 'RGBA').save(path + '_emissive.png', optimize=True)


def grid_rgba(rows, pal, glow=''):
    h, w = len(rows), max(len(r) for r in rows)
    rgba = np.zeros((h, w, 4), np.uint8); em = np.zeros((h, w), bool)
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c in '. ': continue
            col = pal[c]
            a = 255
            if isinstance(col, tuple): col, a = col
            rgba[y, x] = hx(col) + (a,)
            em[y, x] = c in glow
    return rgba, em


# ------------------------------------------------------------------ the HUD eyes
EYE_WIDE = ["ooooooo..........",
            "ohhhhhhoooooo....",
            "oRWhhhYYYhhRRooo.",
            "oRRhhYYYYYhhRRRoo",
            ".oRRhYYYYYhhRRRRo",
            ".oRRRhYYYhhhRRRoo",
            "..ooRRRhhhRRRooo.",
            "....ooooooooo...."]
EYE_HALF = [".................",
            ".................",
            "oooooooooo.......",
            ".oRRhhhYYhhooooo.",
            ".oRRRhYYYYhhRRRoo",
            "..ooRRhhYhhRRRoo.",
            "....oooRRRRooo...",
            "........ooo......"]
EYE_SHUT = [".................",
            ".................",
            ".................",
            ".oooooooooooo....",
            "..oRRRhhhhRRRooo.",
            "....oooooooooo...",
            ".................",
            "................."]
WIDE_PAL = dict(EYE_PAL, h='#ff6a3a', Y='#fff0a0', R='#e01c30', W='#fff4ec')
SHUT_PAL = dict(EYE_PAL, h='#e0402a', R='#8a0c1e')


def eye_frame(grid, pal, pupil_rows, shift):
    w, h = 42, 8
    rgba = np.zeros((h, w, 4), np.uint8); em = np.zeros((h, w), bool)
    for side in (0, 1):
        g = [list(r.ljust(17, '.')) for r in grid]
        px = 8 + (shift if side == 0 else -shift)
        for yy in pupil_rows:
            if g[yy][px] not in '.o': g[yy][px] = 'K'
        for y, row in enumerate(g):
            for x, c in enumerate(row):
                if c == '.': continue
                xx = x if side == 0 else w - 1 - x
                rgba[y, xx] = hx(pal[c]) + (255,)
                em[y, xx] = c != 'o'
    return rgba, em


def hud_eyes(out):
    names, frames, emis = [], [], []
    for sh in (-2, -1, 0, 1, 2):                         # unchanged: the exact v1.0 frames
        rgba, em = look_eyes(sh)
        a = (rgba * 255 + 0.5).astype(np.uint8)
        names.append(f'look{sh:+d}'); frames.append(a); emis.append(em)
    for sh in (-2, -1, 0, 1, 2):
        rgba, em = eye_frame(EYE_WIDE, WIDE_PAL, (2, 3, 4, 5), sh)
        names.append(f'wide{sh:+d}'); frames.append(rgba); emis.append(em)
    rgba, em = eye_frame(EYE_HALF, EYE_PAL, (3, 4, 5), 0)
    names.append('half'); frames.append(rgba); emis.append(em)
    rgba, em = eye_frame(EYE_SHUT, SHUT_PAL, (), 0)
    names.append('shut'); frames.append(rgba); emis.append(em)
    save_strip(f'{out}/hud/wyrm_eyes', frames, emis)
    json.dump(atlas('wyrm_eyes.png', names, 42, 8), open(f'{out}/hud/wyrm_eyes.json', 'w'), indent=1)


# ------------------------------------------------------------------ rune stones, the exit seal
GLYPHS = [["..#..", ".###.", "#.#.#", "..#..", "..#..", "..#..", "..#.."],     # an arrow
          ["..#..", ".#.#.", "#...#", ".#.#.", "..#..", ".#.#.", "#...#"],     # a chain of diamonds
          ["#.#.#", "#.#.#", ".###.", "..#..", "..#..", "..#..", "..#.."]]     # a fork
STONE = ["................",
         "......####......",
         "....##ssss##....",
         "...#slllllss#...",
         "...#llllllsss#..",
         "..#sllllllssss#.",
         "..#slllllssssd#.",
         "..#sllllssssdd#.",
         "..#slllsssssdd#.",
         "..#sslsssssddd#.",
         "...#sssssssdd#..",
         "...#ssssssddd#..",
         "....##sdddd##...",
         "......####......",
         ".....,,,,,,.....",
         "................"]
STONE_PAL = {'#': '#15111c', 'l': '#6e6890', 's': '#4a4566', 'd': '#2e2a42', ',': ('#000000', 110),
             'c': '#7af8ff', 'C': '#e4ffff', 'g': ('#3ad0f0', 120)}


def rune(k):
    g = [list(r) for r in STONE]
    gl = GLYPHS[k]
    for y, r in enumerate(gl):
        for x, c in enumerate(r):
            if c == '#':
                g[4 + y][6 + x] = 'C' if y == 2 or (k == 1 and y in (2, 5)) else 'c'
    # a soft cyan halo just outside the stone's outline
    rows = [''.join(r) for r in g]
    h = [list(r) for r in rows]
    for y in range(16):
        for x in range(16):
            if rows[y][x] == '.' and y < 14:
                nb = [rows[yy][xx] for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1))
                      if 0 <= yy < 16 and 0 <= xx < 16]
                if '#' in nb: h[y][x] = 'g'
    return grid_rgba([''.join(r) for r in h], STONE_PAL, glow='cCg')


def ring_pixels(r0, r1, cx=7.5, cy=7.5):
    yy, xx = np.mgrid[0:16, 0:16]
    d = np.hypot(xx - cx, yy - cy)
    return (d >= r0) & (d < r1), np.arctan2(yy - cy, xx - cx)


SEAL_GLYPH = ["..#..", ".#.#.", "#.#.#", ".#.#.", "..#.."]      # the lock at its heart


def seal_frame(kind):
    """kind: 'seal', 'flare', 'crack', 'burst', 'sparks'"""
    rgba = np.zeros((16, 16, 4), np.uint8); em = np.zeros((16, 16), bool)

    def put(mask, col, a=255):
        rgba[mask] = hx(col) + (a,); em[mask] = True
    ring, ang = ring_pixels(5.6, 7.4)
    inner, _ = ring_pixels(5.6, 6.3)
    ticks = np.zeros((16, 16), bool)
    for a0 in (0, np.pi / 2, np.pi, -np.pi / 2):
        ticks |= ring_pixels(3.4, 4.6)[0] & (np.abs(np.angle(np.exp(1j * (ang - a0 - np.pi / 4)))) < 0.25)
    glyph = np.zeros((16, 16), bool)
    for y, r in enumerate(SEAL_GLYPH):
        for x, c in enumerate(r):
            if c == '#': glyph[5 + y, 5 + x] = True
    if kind == 'seal':
        put(ring, '#8a4ae0'); put(inner, '#c49aff'); put(ticks, '#b27aff', 220); put(glyph, '#e8d4ff')
    elif kind == 'flare':
        big, _ = ring_pixels(5.0, 7.9)
        put(big, '#d8b8ff'); put(inner, '#ffffff'); put(ticks, '#f0e4ff'); put(glyph, '#ffffff')
    elif kind == 'crack':
        gaps = np.zeros((16, 16), bool)
        for a0 in (0.4, 1.9, 3.3, 4.9):
            gaps |= np.abs(np.angle(np.exp(1j * (ang - a0)))) < 0.22
        put(ring & ~gaps, '#ffcf5a'); put(inner & ~gaps, '#fff2b0'); put(glyph & ((np.arange(16)[:, None] + np.arange(16)) % 2 == 0), '#ffe6a0', 200)
    elif kind == 'burst':
        outer, ang2 = ring_pixels(6.8, 8.2)
        keep = (np.sin(ang2 * 6) > 0.35)
        put(outer & keep, '#ffc040'); put(ring_pixels(6.8, 7.4)[0] & keep, '#fff0b0')
        for (x, y) in ((7, 3), (11, 6), (4, 10), (9, 11)):
            put(np.pad(np.ones((1, 1), bool), ((y, 15 - y), (x, 15 - x))), '#ffe080')
    elif kind == 'sparks':
        for (x, y, c, a) in ((1, 4, '#ffd060', 200), (14, 3, '#ffe9a0', 170), (2, 12, '#ffc040', 150),
                             (13, 13, '#ffd060', 190), (8, 0, '#fff0c0', 140), (7, 15, '#ffc040', 120),
                             (0, 8, '#ffe080', 110), (15, 9, '#ffd060', 130)):
            put(np.pad(np.ones((1, 1), bool), ((y, 15 - y), (x, 15 - x))), c, a)
    return rgba, em


def trial_sprites(out):
    names, frames, emis = [], [], []
    for k in range(3):
        rgba, em = rune(k); names.append(f'rune{k}'); frames.append(rgba); emis.append(em)
    rgba, em = seal_frame('seal'); names.append('exit_seal'); frames.append(rgba); emis.append(em)
    for i, kind in enumerate(('flare', 'crack', 'burst', 'sparks')):
        rgba, em = seal_frame(kind); names.append(f'exit_unseal{i}'); frames.append(rgba); emis.append(em)
    save_strip(f'{out}/sprites/trial', frames, emis)
    json.dump(atlas('trial.png', names, 16, 16), open(f'{out}/sprites/trial.json', 'w'), indent=1)


RUNE_ICON = ["...#...", "..#c#..", ".#ccc#.", "#ccCcc#", ".#ccc#.", "..#c#..", "...#..."]


def hud_runes(out):
    full, _ = grid_rgba(RUNE_ICON, {'#': '#13708a', 'c': '#5ae8ff', 'C': '#e6ffff'})
    empty, _ = grid_rgba(RUNE_ICON, {'#': '#3a2a3e', 'c': '#241a2a', 'C': '#4e3e56'})
    save_strip(f'{out}/hud/runes', [full, empty])
    json.dump(atlas('runes.png', ['full', 'empty'], 7, 7), open(f'{out}/hud/runes.json', 'w'), indent=1)


# ------------------------------------------------------------------ the hatchlings bow (The Gaze)
DRAKE_PAL = {'h': '#f0e2bc', 'd': '#9a1f3a', 'D': '#c83a50', 'Y': '#ffcf3a', 'k': '#2a0a10', 'w': '#5a1028',
             'W': '#8a2040', 'l': '#e8b07a', 'L': '#ffd8a0', 'b': '#6a1028', 'n': '#3a0a14', 'y': '#b07818'}
BOW0 = ["........",       # the head drops one pixel, the eyes half shut, the wing tips start to fold
        "........",
        "...h....",
        "...hh...",
        "...dddd.",
        "WW.dDDDD",
        "wWWdykDD",
        "wwWddddd",
        ".wwddDDn",
        "...dbLll",
        "..ddbLll",
        "..dd.ldd",
        "..ddd..."]
BOW1 = ["........",       # bowed low: we see the top of the head, horns pointing at us, eyes shut, wings folded in
        "........",
        "........",
        "........",
        "...h....",
        "..hhdd..",
        ".wdDDDDD",
        ".wwdDDDD",
        ".wwdkkDD",
        "..wddddd",
        "..wddDDn",
        "..dd.ldd",
        "..ddd..."]


def hatchling(out):
    frames, emis = [], []
    for rows in (BOW0, BOW1):
        sp = Sprite('Drake Hatchling (bowing)', rows, DRAKE_PAL, emissive='Yy', mirror=True, outline='#1a0610')
        frames.append(sp.rgba); emis.append(sp.emis)
    save_strip(f'{out}/sprites/hatchling', frames, emis)
    json.dump(atlas('hatchling.png', ['bow0', 'bow1'], 16, 16), open(f'{out}/sprites/hatchling.json', 'w'), indent=1)


# ------------------------------------------------------------------ the coin
GOLD = {'rim': '#6e3e0c', 'dark': '#9a6216', 'mid': '#d29a2e', 'light': '#f4cc5c', 'hi': '#fff2bc'}
EYE_SIGIL = ["...#######...",
             ".##rrrrrrr##.",
             "#rrrYYKYYrrr#",
             "#rrYYYKYYYrr#",
             "#rYYYYKYYYYr#",
             "#rrYYYKYYYrr#",
             "#rrrYYKYYrrr#",
             ".##rrrrrrr##.",
             "...#######..."]
FLAME_SIGIL = [".....#....",
               "....#f#...",
               "....#ff#..",
               "...#ffF#..",
               "..#ffFf#..",
               "..#fFYFf#.",
               ".#ffFYYf#.",
               ".#fFYYYFf#",
               "#ffFYWYFf#",
               "#ffFYYYFf#",
               ".#ffFFFf#.",
               "..##fff##.",
               "....###..."]
SIGIL_PAL = {'#': '#5a2a08', 'r': '#c8102a', 'Y': '#ff7a3a', 'K': '#140406',
             'f': '#e8501a', 'F': '#ff9a2a', 'W': '#fff4c8'}
SIGIL_PAL_FLAME = dict(SIGIL_PAL, Y='#ffd24a')


def coin_disc(rx, face=None):
    """a 24x24 coin seen at horizontal radius rx (11 = face on). face: None, 'eye' or 'flame'"""
    S = 24; cx = cy = 11.5; ry = 11.0
    yy, xx = np.mgrid[0:S, 0:S].astype(float)
    rgba = np.zeros((S, S, 4), np.uint8); em = np.zeros((S, S), bool)
    rxe = max(rx, 0.9)
    u = (xx - cx) / rxe; v = (yy - cy) / ry
    d = np.sqrt(u * u + v * v)
    disc = d <= 1.0
    thick = 1.6 * (1 - rx / 11.0)                               # the coin's edge shows as it turns
    edge_band = (np.sqrt(((xx - cx - thick) / rxe) ** 2 + v * v) <= 1.0) & ~disc & (rx < 10.5)
    shade = (-(u * 0.6) - v * 0.8)                              # light from the top left
    cols = np.where(shade[..., None] > 0.45, hx(GOLD['light']), np.where(shade[..., None] > -0.2, hx(GOLD['mid']), hx(GOLD['dark'])))
    rgba[disc, :3] = cols[disc]; rgba[disc, 3] = 255
    rim = disc & (d > 0.84)
    rgba[rim, :3] = np.where(shade[rim][:, None] > 0.2, hx(GOLD['light']), hx(GOLD['dark']))
    outline = disc & (d > 0.97 - 0.06 * (rx < 6))
    rgba[outline, :3] = hx(GOLD['rim'])
    rgba[edge_band, :3] = hx(GOLD['dark']); rgba[edge_band, 3] = 255
    ridges = edge_band & (yy.astype(int) % 2 == 0)
    rgba[ridges, :3] = hx(GOLD['rim'])
    # a highlight glint on the top-left of the rim
    glint = disc & (np.abs(d - 0.9) < 0.07) & (u < -0.3) & (v < -0.3)
    rgba[glint, :3] = hx(GOLD['hi'])
    if face:
        sig = EYE_SIGIL if face == 'eye' else FLAME_SIGIL
        pal = SIGIL_PAL if face == 'eye' else SIGIL_PAL_FLAME
        h, w = len(sig), len(sig[0])
        y0, x0 = int(cy - h / 2 + 0.5), int(cx - w / 2 + 0.5) + (1 if face == 'flame' else 0)
        for y, r in enumerate(sig):
            for x, c in enumerate(r):
                if c == '.': continue
                rgba[y0 + y, x0 + x] = hx(pal[c]) + (255,)
                em[y0 + y, x0 + x] = c not in '#K'
    elif rx > 2.5:
        # face-free frames: a blurred hint of relief, the same on both sides
        mid = disc & (d < 0.6) & (np.abs(u) < 0.5)
        rgba[mid, :3] = (np.array(hx(GOLD['mid'])) * 0.6 + np.array(hx(GOLD['dark'])) * 0.4).astype(np.uint8)
    return rgba, em


def coin(out):
    names = ['eye', 'flame', 'edge0', 'edge1', 'edge2']
    specs = [(11.0, 'eye'), (11.0, 'flame'), (7.8, None), (4.0, None), (1.2, None)]
    frames, emis = [], []
    for rx, face in specs:
        rgba, em = coin_disc(rx, face); frames.append(rgba); emis.append(em)
    save_strip(f'{out}/sprites/coin', frames, emis)
    json.dump(atlas('coin.png', names, 24, 24), open(f'{out}/sprites/coin.json', 'w'), indent=1)


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'public/assets'
    for d in ('sprites', 'hud'):
        os.makedirs(f'{out}/{d}', exist_ok=True)
    hud_eyes(out); trial_sprites(out); hud_runes(out); coin(out); hatchling(out)
    print('exported the HUD eyes, rune stones, exit seal, rune icons, coin and bowing hatchling to', out)

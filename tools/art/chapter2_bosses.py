"""WyrmGaze Chapter 2 mini-bosses: 24x24 hand-authored pixel grids (1.5x the 16x16 Chapter 1 enemies).
Same conventions as sprites.py: palette ramps, a dark outline around solid pixels, emissive chars glow.
Extra: a palette value may carry alpha ('#rrggbbaa') for smoke and wisps; those pixels get no outline.
half=True means each row gives the left 12 columns and is mirrored."""
import numpy as np
from PIL import Image

N = 24


def hx(s):
    s = s.lstrip('#')
    v = tuple(int(s[i:i + 2], 16) for i in range(0, len(s), 2))
    return v if len(v) == 4 else v + (255,)


class Big:
    def __init__(self, name, rows, pal, emissive='', outline='#1c1222', half=False, n=N):
        self.name, self.n = name, n
        g = [[None] * n for _ in range(n)]
        for y, r in enumerate(rows[:n]):
            if half:
                h = r.ljust(n // 2, '.')[:n // 2]
                r = h + h[::-1]
            r = r.ljust(n, '.')[:n]
            for x, c in enumerate(r):
                if c != '.':
                    g[y][x] = c
        self.grid = g
        self.rgba = np.zeros((n, n, 4), np.uint8)
        self.emis = np.zeros((n, n), bool)
        oc = hx(outline)
        solid = lambda c: c and c not in emissive and hx(pal[c])[3] == 255
        for y in range(n):
            for x in range(n):
                c = g[y][x]
                if c:
                    self.rgba[y, x] = hx(pal[c])
                    self.emis[y, x] = c in emissive
                elif any(0 <= x + a < n and 0 <= y + b < n and solid(g[y + b][x + a])
                         for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    self.rgba[y, x] = oc

    def image(self, scale=1, flip=False):
        a = self.rgba[:, ::-1] if flip else self.rgba
        im = Image.fromarray(np.ascontiguousarray(a), 'RGBA')
        return im.resize((self.n * scale, self.n * scale), Image.NEAREST) if scale > 1 else im


def edit(rows, **kw):
    """copy of rows with some replaced: edit(rows, r3='...', r4='...')"""
    out = list(rows)
    for k, v in kw.items():
        out[int(k[1:])] = v
    return out


def compose(pieces, n=N):
    """layer small hand-typed pieces: [(x, y, rows), ...]; later pieces cover earlier ones, '.' is clear"""
    g = [['.'] * n for _ in range(n)]
    for x0, y0, rows in pieces:
        for dy, r in enumerate(rows):
            for dx, c in enumerate(r):
                if c != '.' and 0 <= x0 + dx < n and 0 <= y0 + dy < n:
                    g[y0 + dy][x0 + dx] = c
    return [''.join(r) for r in g]


def shift(rows, x0, x1, y0, y1, dy=0, dx=0):
    """move the block cols x0..x1, rows y0..y1 by (dx, dy); vacated pixels become clear"""
    g = [list(r) for r in rows]
    w = len(g[0])
    src = {(x, y): g[y][x] for y in range(y0, y1 + 1) for x in range(x0, x1 + 1) if g[y][x] != '.'}
    for (x, y) in src:
        g[y][x] = '.'
    for (x, y), c in src.items():
        if 0 <= y + dy < len(g) and 0 <= x + dx < w:
            g[y + dy][x + dx] = c
    return [''.join(r) for r in g]


def swap(rows, pairs):
    """swap palette chars in every row, e.g. swap(rows, 'fF') turns f<->F (for flicker frames)"""
    t = {}
    for a, b in zip(pairs[::2], pairs[1::2]):
        t[a], t[b] = b, a
    return [''.join(t.get(c, c) for c in r) for r in rows]


B = {}   # key -> {frame: Big}
INFO = {}

# =====================================================================================================
# EVA - the Crimson Owl, the little sister. Bird form only. Hovers; her talons never touch the ground.
# Flame-feather horns, a gold circlet holding the family gem (azure), fierce almond eyes under a V brow,
# a pale barred breast, ember-tipped wings with a gold leading edge, and a phoenix tail of fire.
EVA_PAL = {
    'd': '#5a0a1e', 'r': '#9a1430', 'R': '#d02a3c', 'p': '#ff6a6a',          # crimson ramp
    'g': '#a8761e', 'G': '#f0c040', 'k': '#2a0610',                          # gold, brow
    'c': '#f6dcc4', 'C': '#d8a890',                                          # pale breast
    'E': '#ffe24a', 'H': '#fff6c8',                                          # eyes (glow)
    'f': '#ff6a1a', 'F': '#ffc83a',                                          # embers (glow)
    'W': '#4ab8ff', 'w': '#e0f6ff',                                          # family gem: azure (glow)
    'x': '#ff6a1a80', 'X': '#ffc83a50',                                      # flame haze
}
EVA_EM = 'EHfFWwxX'
EVA = [
    "....F.......",   # 0  flame horns
    "....fF......",   # 1
    ".....Rf.....",   # 2
    ".....dRf....",   # 3
    "......dRRRrr",   # 4  crown
    ".G....rRgGGW",   # 5  wing tip; gold circlet, family gem
    ".rG..rRRRrrw",   # 6
    ".drG.rkkpRpp",   # 7  brow (outer, high)
    ".dRrGrpEEkkp",   # 8  eye + brow (inner, low)
    ".drRrGpHEEkG",   # 9  eye, beak
    ".pdrRrrpppGG",   # 10
    ".fpdrRrRpcgg",   # 11
    ".FfpdrRrrccc",   # 12 breast
    "..FfpdrRrrcc",   # 13 chevrons
    "...FfpdrRcCc",   # 14
    "....FfpdrrcR",   # 15
    ".....FfdRcCc",   # 16
    "......F.drcR",   # 17
    "........GgFf",   # 18 talons, tail of fire
    ".......G.fFH",   # 19
    "........f.Ff",   # 20
    ".......x..fF",   # 21
    "..........xf",   # 22
    "...........X",   # 23
]
EVA_UP = shift(EVA, 0, 5, 5, 17, dy=-2)          # wings lifted
EVA_UP = edit(EVA_UP, r21="..........fF", r22=".......x..Xf", r23="..........x.")   # tail flame licks
EVA_UP = swap(EVA_UP, 'fF')
B['eva'] = {'idle0': Big('Eva', EVA, EVA_PAL, EVA_EM, '#1e0610', half=True),
            'idle1': Big('Eva', EVA_UP, EVA_PAL, EVA_EM, '#1e0610', half=True)}
INFO['eva'] = ('EVA', 'THE CRIMSON OWL', (255, 120, 110))

# =====================================================================================================
# LYNX - the Orange Fox, a brother. Humanoid form: a kitsune mystic in an indigo robe with gold trim,
# the gold band and family gem (jade), red markings, foxfire eyes, a fan of six white-tipped tails,
# and a foxfire flame cupped in his paws. Fox form: a six-tailed fox, same band, gem and eyes.
LYNX_PAL = {
    'n': '#5a2210', 'b': '#a8461a', 'o': '#e8701a', 'O': '#ffa040',          # orange fur ramp
    'W': '#c8b4a4', 'w': '#fbf0e0', 'k': '#20141a',                          # white fur, black tips
    'v': '#262250', 'V': '#3e3c86', 'u': '#5a5ab8',                          # indigo robe
    'g': '#b8862a', 'G': '#ffd860', 'r': '#c8283a',                          # gold trim, red marking
    'h': '#14a89a', 'f': '#3affd8', 'F': '#d8fff6', 'x': '#3affd860',        # foxfire (glow)
    'j': '#18b878', 'q': '#e0fff0',                                          # family gem: jade (glow)
}
LYNX_EM = 'hfFxjq'
LYNX = [
    "......k.....",   # 0  ear tip
    "......kO....",   # 1
    "......onO...",   # 2
    "......onwO..",   # 3
    "......oOOOOj",   # 4  family gem
    ".....brOgGGq",   # 5  gold band, red marking
    ".ww..bOOkfOO",   # 6  tail tip 1; foxfire eye
    "wwWo.bOOOkOO",   # 7
    "WOOo.wwwOOOO",   # 8
    ".bOOo.wwwwOw",   # 9
    "ww.bon.wwwwk",   # 10 tail tip 2; nose
    "WOOobvVgwwww",   # 11
    ".bOOovVgVv.x",   # 12 flame tip
    "..bOvVVgvv.f",   # 13
    "ww.bvVvgvvfF",   # 14 tail tip 3
    "WOOobvuvOfFq",   # 15 paws cup the flame
    ".bOObvvuOOhF",   # 16
    "..bbnvvVvgGh",   # 17
    "....vVvVugGv",   # 18
    "....vVvuvVgV",   # 19
    "....GgGgGgGG",   # 20 hem
    "......bon...",   # 21 legs
    "......bo....",   # 22
    ".....kkk....",   # 23 feet
]
LYNX_1 = shift(LYNX, 0, 3, 6, 17, dy=-1)        # tails sway up
LYNX_1 = edit(LYNX_1, r11=LYNX_1[11][:10] + '.x', r12=LYNX_1[12][:10] + '.f', r13=LYNX_1[13][:10] + 'fF')
LYNX_1 = swap(LYNX_1, 'fF')

# fox form, facing right (left = mirrored)
_TA = ["..ww....", ".wwww...", ".wwWWo..", "bWWOOo..", "bOOOOoo.", ".bOOOoo.", "..bOOoo.",
       "...bOoo.", "....bOo.", ".....bOo"]
_TB = ["www.....", "wwWOo...", "WWOOoo..", ".bOOOOoo", "..bbOOoo"]
_TC = ["....bOoo", "..bOOOob", "WWOOOob.", "wwWbb...", "ww......"]
_FB = ["..bbOOOOOoo..", ".bOOOOOOOOOoo", "bOOOOOOOOOOOw", "bOOOOOOOOOOww", "boooOOOOOOoww",
       ".nbooooooooww", "..nbowwwwwbbw", "..nbo....nbo.", "...bo....nbo.", "...bo.....bo.",
       "...no.....bo.", "..kk......kk."]
_FH = ["..k..k....", ".kn.kO....", ".onoonO...", "boOOOjOO..", "bOgGGOOO..", "bOOkfOOOO.",
       "bOwwOOOOOO", "nwwwwwwwwk", "nwwwwww...", ".nwww....."]
_WISP0 = ["..x", ".fx", "fFf", ".h."]
_WISP1 = [".x.", "xf.", "fFf", ".h."]
LYNX_FOX0 = compose([(1, 1, _TA), (0, 8, _TB), (0, 13, _TC), (6, 11, _FB), (14, 3, _FH), (8, 0, _WISP0)])
LYNX_FOX1 = compose([(1, 0, _TA), (0, 7, _TB), (0, 13, _TC), (6, 11, _FB), (14, 3, _FH), (8, 0, _WISP1)])
B['lynx'] = {'idle0': Big('Lynx', LYNX, LYNX_PAL, LYNX_EM, '#1a0e10', half=True),
             'idle1': Big('Lynx', LYNX_1, LYNX_PAL, LYNX_EM, '#1a0e10', half=True)}
B['lynx_fox'] = {'idle0': Big('Lynx (fox form)', LYNX_FOX0, LYNX_PAL, LYNX_EM, '#1a0e10'),
                 'idle1': Big('Lynx (fox form)', LYNX_FOX1, LYNX_PAL, LYNX_EM, '#1a0e10')}
INFO['lynx'] = ('LYNX', 'THE ORANGE FOX', (255, 170, 80))
INFO['lynx_fox'] = ('LYNX', 'FOX FORM', (255, 170, 80))

# =====================================================================================================
# FANG - the Shadow Wolf, a brother. Humanoid form: a wolf-knight in silver-rimmed black iron, the gold
# band and family gem (violet), violet eyes, fangs, a mane, a violet rune in the breastplate, a purple
# cloak fraying into smoke. Wolf form: a great shadow wolf, same band, gem, eyes and a rune on the shoulder.
FANG_PAL = {
    'a': '#14101e', 'm': '#2a2640', 'M': '#4a4668', 'l': '#8a88b0', 'L': '#cfd0e6',   # fur ramp
    's': '#262a3a', 'S': '#454c66', 'z': '#9aa4c4',                          # black iron, silver rim
    'g': '#a8761e', 'G': '#f0c040', 't': '#ffffff',                          # gold band, fangs/claws
    'E': '#f0b8ff', 'P': '#a050ff', 'q': '#5a1aa8',                          # violet: eyes, gem, rune
    'c': '#1c1430', 'C': '#3a2860',                                          # cloak
    'x': '#24183ab0', 'y': '#3a2a5a70',                                      # smoke (alpha)
}
FANG_EM = 'EP'
FANG = [
    "......a.....",   # 0  ear tips
    "......ma....",   # 1
    "......mMa...",   # 2
    ".....amlMa..",   # 3
    ".....amlMMaP",   # 4  family gem
    "......mgGGGE",   # 5  gold band
    "......maaMMm",   # 6  brow
    ".....amEPaMM",   # 7  eyes
    "....a.mmmMlL",   # 8  muzzle
    ".z.ama.mmalL",   # 9  cheek tufts, pauldron spike
    ".zz.mMa.amlL",   # 10
    "zzzzSmMa.tla",   # 11 pauldron rim; nose, fangs
    "zSSSsmlMat..",   # 12 mane
    "sSSSsmLlMmma",   # 13
    "lsss.CMmzSSz",   # 14 breastplate
    "lMa.cCmzSSqP",   # 15 rune
    "lMa.cCmsSsPE",   # 16
    "MMa.cCmsSSSq",   # 17
    "aMm.cCCmaaaa",   # 18 belt
    "tLt.cCxmSzSa",   # 19 claws, greaves
    "t.t.xcCymSsa",   # 20 smoke
    "....y.xyaSsa",   # 21
    ".....y..aSza",   # 22
    ".......aaaa.",   # 23
]
FANG_1 = edit(swap(FANG, 'EP'), r20="t.t.ycCxmSsa", r21="...x.yx.aSsa", r22="....y...aSza")
FANG_1 = edit(FANG_1, r4=".....amlMMaE", r5="......mgGGGP")   # gem pulses with the eyes
_WT = ["..lMa", ".lMMa", "lMMMa", "lMMma", ".lMma", ".xmma", "x.xa.", ".y.x.", "..y.."]
_WT1 = ["..lMa", ".lMMa", ".lMMMa", ".lMMma", "..lMma", "..xmma", ".x.xa.", "..y.x.", ".y...."]
_WL = [(7, 16, ["am", "am", ".am", ".am", "am.", "am.", "aam"]),
       (11, 16, ["am", "am", "am", "am", "am", "am", "aam"])]
_WL2 = [(3, 16, [".lMMa", "lMMa", "lMa", "lMa", ".lMa", ".lMa", ".aLLa", "x.y.."]),
        (13, 16, ["lMa", "lMa", "lMa", "lMa", "lMa", "lMa", "aLLa", ".x.y"])]
_WB = ["........llll..", "...lllllMMMMa.", ".alMMMMMMMMMMa", "amMMMMMMMMMMMa", "amMMMMMMMMPMMa",
       "amMMMMmmmPEPMa", ".amMMma..mPmLa", ".amMa.....mmLa", "..aa.......aL."]
_WM = ["...l.l..", "..lMlMl.", ".lMMMMMl", "lMMMMMMM", ".lMMMMMM", "lMMMMMMM", ".lMMMMMl", "..lMMMl.",
       "...lMl.."]
_WH = ["...l......", ".l.lM.....", ".lmlMa....", ".aMMMMa...", "aMMMMPa...", "aMgGGMMa..",
       "aMMaEPMMMl", "amMMMMMMMa", ".amLLtLt..", "..aamaa..."]
_SMOKE0 = [(5, 5, ["..y.", ".x..", "..x."]), (2, 22, ["y..."])]
_SMOKE1 = [(4, 4, [".y..", "..x.", ".x.."]), (1, 22, [".y.."])]
FANG_WOLF0 = compose([(0, 10, _WT)] + _WL + [(3, 8, _WB)] + _WL2 + [(10, 5, _WM), (14, 2, _WH)] + _SMOKE0)
FANG_WOLF1 = compose([(0, 10, _WT1)] + _WL + [(3, 8, _WB)] + _WL2 + [(10, 5, _WM), (14, 2, swap(_WH, 'EP'))]
                     + _SMOKE1)
B['fang'] = {'idle0': Big('Fang', FANG, FANG_PAL, FANG_EM, '#08060c', half=True),
             'idle1': Big('Fang', FANG_1, FANG_PAL, FANG_EM, '#08060c', half=True)}
B['fang_wolf'] = {'idle0': Big('Fang (wolf form)', FANG_WOLF0, FANG_PAL, FANG_EM, '#08060c'),
                  'idle1': Big('Fang (wolf form)', FANG_WOLF1, FANG_PAL, FANG_EM, '#08060c')}
INFO['fang'] = ('FANG', 'THE SHADOW WOLF', (190, 140, 255))
INFO['fang_wolf'] = ('FANG', 'WOLF FORM', (190, 140, 255))


if __name__ == '__main__':
    # python bosses.py  ->  Chapter2_minibosses_sheet_1x.png (game-ready) + _8x.png (preview)
    # rows: Eva, Lynx, Lynx fox form, Fang, Fang wolf form; columns: idle0, idle1 (+ mirrored for the animal forms)
    order = ['eva', 'lynx', 'lynx_fox', 'fang', 'fang_wolf']
    sheet = Image.new('RGBA', (N * 4, N * len(order)), (0, 0, 0, 0))
    for r, k in enumerate(order):
        fr = [B[k]['idle0'].image(), B[k]['idle1'].image()]
        if k.endswith(('_fox', '_wolf')):
            fr += [B[k]['idle0'].image(flip=True), B[k]['idle1'].image(flip=True)]
        for c, im in enumerate(fr):
            sheet.alpha_composite(im, (c * N, r * N))
    sheet.save('Chapter2_minibosses_sheet_1x.png')
    big = sheet.resize((sheet.width * 8, sheet.height * 8), Image.NEAREST)
    bg = Image.new('RGBA', big.size, (34, 28, 40, 255))
    bg.alpha_composite(big)
    bg.save('Chapter2_minibosses_sheet_8x.png')
    print('saved Chapter2_minibosses_sheet_1x.png and _8x.png')

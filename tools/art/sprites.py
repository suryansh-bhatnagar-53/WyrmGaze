"""WyrmGaze sprites: 16x16, hand-authored pixel grids with shading ramps.
Each sprite: rows (16 strings), palette {char: hex}, emissive chars, outline colour.
mirror=True means rows give the left 8 columns and are mirrored."""
import numpy as np
from PIL import Image

def hx(s):
    s = s.lstrip('#'); return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))

class Sprite:
    def __init__(self, name, rows, pal, emissive='', outline='#1c1222', mirror=False, post=None):
        self.name = name
        g = [[None] * 16 for _ in range(16)]
        for y, r in enumerate(rows[:16]):
            if mirror:
                h = r.ljust(8, '.')[:8]; r = h + h[::-1]
            r = r.ljust(16, '.')[:16]
            for x, c in enumerate(r):
                if c != '.':
                    g[y][x] = c
        if post: post(g)
        self.rgba = np.zeros((16, 16, 4), np.uint8)
        self.emis = np.zeros((16, 16), bool)
        oc = hx(outline)
        for y in range(16):
            for x in range(16):
                c = g[y][x]
                if c:
                    self.rgba[y, x] = hx(pal[c]) + (255,)
                    self.emis[y, x] = c in emissive
                elif any(0 <= x + a < 16 and 0 <= y + b < 16 and g[y + b][x + a] and g[y + b][x + a] not in emissive
                         for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    self.rgba[y, x] = oc + (255,)

    def image(self, scale=1):
        im = Image.fromarray(self.rgba, 'RGBA')
        return im.resize((16 * scale, 16 * scale), Image.NEAREST) if scale > 1 else im

S = {}

S['hero'] = Sprite('The Adventurer', [
    "............g...",
    ".....jjhh..gfg..",
    "....jhhhhh.fFf..",
    "...ihhhhhhigFg..",
    "...ihsssshi.f...",
    "...isessezi.w...",
    "....zssssz..w...",
    "....rrrrrq..w...",
    "...vtqtttuuzz...",
    "...ubbybbbu.....",
    "....vtttuu......",
    "....pP..pP......",
    "....pP..pP......",
    "...kkk..kkk.....",
], {'h': '#a4502c', 'i': '#6a2e24', 'j': '#d9843f', 's': '#f6c9a0', 'z': '#d29070', 'e': '#2b1b2e',
    'r': '#d63f3f', 'q': '#8e2238', 't': '#3f8f70', 'u': '#275d55', 'v': '#6cc08f', 'b': '#6e4428',
    'y': '#f2c14e', 'p': '#4d3d66', 'P': '#33284a', 'k': '#6a3a24', 'w': '#8a5530',
    'f': '#ffb43a', 'F': '#fff4b8', 'g': '#ff6a2a'}, emissive='fFg')

S['bat'] = Sprite('Cave Bat', [
    "........",
    "........",
    "........",
    "M.....p.",
    "Mm....pP",
    "mMm..ppp",
    "amMm.pRp",
    "aamMmppP",
    "aaamMppp",
    "a.aamMpt",
    "...a.a..",
], {'a': '#24183e', 'm': '#4a3080', 'M': '#7e5cc0', 'p': '#5e4194', 'P': '#9a7ad4', 'R': '#ff3b4b',
    't': '#f4eefc'}, emissive='R', mirror=True)

S['spore'] = Sprite('Spore Crawler', [
    "........",
    "........",
    ".....CCC",
    "...CCcCC",
    "..CcGcCC",
    ".CccccGc",
    ".dcGcccc",
    ".dddcccc",
    "..wwWWWW",
    "...wsEsw",
    "...wwwww",
    "..l.l.l.",
    ".l.l..l.",
], {'C': '#ff7a9a', 'c': '#d6456e', 'd': '#8e2a52', 'G': '#7dffe0', 'w': '#c9b48a', 'W': '#efe0bc',
    's': '#c9b48a', 'E': '#2b1b2e', 'l': '#5a3a3a'}, emissive='G', mirror=True)

S['rat'] = Sprite('Skeleton Rat', [
    "................",
    "................",
    "................",
    "................",
    "................",
    "...........BB...",
    ".........bBBBb..",
    "....s.s.sbBoRBb.",
    "..sbsbsbsbBBBBBn",
    ".t.r.r.r.bgggt..",
    "t..r.r.r..g.....",
    "t...b.b..b.b....",
    ".t..g.g..g.g....",
], {'b': '#e9e3cf', 'B': '#fffaf0', 'g': '#9d957f', 's': '#d8d0b8', 'r': '#c9c1a8', 'o': '#2a1a1a',
    'R': '#ff3b3b', 'n': '#5a4a40', 't': '#c9c1a8'}, emissive='R', outline='#241a1a')

S['golem'] = Sprite('Shard Golem', [
    "......C.",
    ".....Cc.",
    "..C..Cc.",
    ".Cc.gggg",
    ".CcgGGgg",
    "..cgggYY",
    "..gggggg",
    ".Ggggcgg",
    "GGgddCcg",
    "Gggdgggg",
    "gg.dgggg",
    "....ggdd",
    "...GGGd.",
], {'C': '#b8fbff', 'c': '#4fd8f0', 'g': '#6a6f8c', 'G': '#8e94b2', 'd': '#45486a', 'Y': '#9ff6ff'},
    emissive='CcY', mirror=True, outline='#141626')

S['eel'] = Sprite('Cave Eel', [
    "................",
    "..........LLY...",
    "........eeL.....",
    ".......eHHee....",
    ".......eHYeee...",
    ".......eHeeltt..",
    "......eHell.....",
    ".....eHel.......",
    ".....eHel.......",
    "......eHel......",
    ".......eHel.....",
    "..wWw.eeHelwWw..",
    ".wWWWwwWWWwwWWw.",
    "..wwwwwwwwwwww..",
], {'e': '#23806f', 'H': '#6fe0c0', 'l': '#c8f0a8', 'Y': '#ffe14a', 'L': '#4a7a5a', 't': '#f4f4e8',
    'w': '#2a6a8a', 'W': '#8fd8ff'}, emissive='YW', outline='#0a1e22')

def _pick(g):
    for y in range(5, 13):
        g[y][13] = 'W'
    for x in range(11, 16):
        g[5][x] = 'I'
    g[6][11] = 'I'; g[6][15] = 'i'; g[4][12] = 'I'

S['kobold'] = Sprite('Kobold Miner', [
    "........",
    ".......f",
    ".......F",
    ".......w",
    "....hHHH",
    "...hhHHH",
    "...dkkKk",
    "..kkkRkk",
    "...kkkkk",
    "....kKKk",
    "...vvVVV",
    "..kvvvvv",
    "...vvvvv",
    "....kk..",
    "...kkk..",
], {'f': '#ffb43a', 'F': '#fff4b8', 'w': '#f4f0e0', 'h': '#b88320', 'H': '#f2c14e', 'k': '#d0603a',
    'K': '#f08a5a', 'd': '#8e3a24', 'R': '#1a1028', 'v': '#6b4a2e', 'V': '#8e6a44', 'W': '#8a5a2a',
    'I': '#c8ccd8', 'i': '#7a7e8e'}, emissive='fF', mirror=True, post=_pick)

S['imp'] = Sprite('Fire Imp', [
    ".......f",
    "....f.fF",
    "...fFfFF",
    "..h.ffFF",
    "..hhrrrr",
    "...rRRRR",
    "m..rYrRR",
    "mm.rrrkk",
    "mmmrrrrr",
    ".mmrrRRr",
    "...rrrrr",
    "....rr..",
    "...rr...",
], {'f': '#ff6a1a', 'F': '#ffd23f', 'h': '#3a1a1a', 'r': '#c8321e', 'R': '#f0602a', 'Y': '#fff27a',
    'm': '#6e1820', 'k': '#3a1010'}, emissive='fFY', mirror=True, outline='#200a0a')

S['drake'] = Sprite('Drake Hatchling', [
    "........",
    "...h....",
    "...hh...",
    "W..dddd.",
    "WW.dDDDD",
    "wWWdYkDD",
    "wwWddddd",
    ".wwddDDn",
    "..wdLlll",
    "...dbLll",
    "..ddbLll",
    "..dd.ldd",
    "..ddd...",
], {'h': '#f0e2bc', 'd': '#9a1f3a', 'D': '#c83a50', 'Y': '#ffcf3a', 'k': '#2a0a10', 'w': '#5a1028',
    'W': '#8a2040', 'l': '#e8b07a', 'L': '#ffd8a0', 'b': '#6a1028', 'n': '#3a0a14'},
    emissive='Y', mirror=True, outline='#1a0610')

CAST = ['hero', 'bat', 'spore', 'rat', 'golem', 'eel', 'kobold', 'imp', 'drake']

EYE = ["oooo.............",
       "ohhhooooo........",
       "oRWhhhhhRooooo...",
       ".oRRhhhYKhhRRRoo.",
       ".oRRRhYYKYhhRRRoo",
       "..ooRRhhKhhRRRoo.",
       "....oooRRRRooo...",
       "........ooo......"]
EYE_PAL = {'o': '#3a000c', 'h': '#ff4a32', 'R': '#c8102a', 'W': '#ffe8d8', 'Y': '#ffd27a', 'K': '#0a0004'}

def wyrm_eyes(gap=8):
    """The Wyrm's angry slit eyes. Returns (rgba array, emissive bool array)."""
    w = 17 * 2 + gap; h = len(EYE)
    rgba = np.zeros((h, w, 4), np.uint8); em = np.zeros((h, w), bool)
    for y, row in enumerate(EYE):
        for x, c in enumerate(row):
            if c == '.': continue
            for xx in (x, w - 1 - x):
                rgba[y, xx] = hx(EYE_PAL[c]) + (255,)
                em[y, xx] = c != 'o'
    return rgba, em

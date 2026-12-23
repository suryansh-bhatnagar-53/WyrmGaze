"""Bitmap fonts for the game's text (asset pack v1.8).

    python tools/art/fonts_ui.py [out_dir]      (default: public/assets/fonts)

Writes, each as BMFont text (.fnt), the same data as BMFont XML (.xml, what Phaser's loader reads) and a PNG
(white glyphs on transparent, no anti-aliasing, so the game can tint them):
  ui          "Wyrm 6": an original pixel font drawn for WyrmGaze (cap height 6, x-height 4, descenders 2,
              line height 9, most letters 4 px wide + 1 px spacing). Text, HUD, cards, Options.
  ui_outline  the same glyphs with a 1 px #1a0c08 outline, for text drawn over the maze. Same advances as `ui`,
              so a line measures the same in both.
  heading     Cinzel Bold 16 px with a 1 px dark outline, for screen titles.
  menu        Cinzel Bold 12 px with a 1 px dark outline, as in the approved title preview.
Characters: ASCII 32-126 plus · – … × — ’ “ ”.

Why not Pixelify Sans for `ui`: at the size the game needs (a 9 px line), its outlines don't land on whole
pixels, and rasterised without smoothing its 5 reads as S and its E as ε. "Wyrm 6" is drawn pixel by pixel instead
(© Suryansh Bhatnagar with the rest of the art). Cinzel is under the SIL Open Font License: ship OFL-Cinzel.txt.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
EXTRA = '·–…×—’“”'
CHARS = [chr(c) for c in range(32, 127)] + list(EXTRA)
OUTLINE = (0x1a, 0x0c, 0x08)

# ------------------------------------------------------------------ "Wyrm 6"
# Each glyph: (top row, rows). The line box is 8 rows: 0-5 above the baseline (cap/ascender height 6),
# 6-7 below it (descenders). Lower case sits on rows 2-5 (x-height 4).
G = {}


def g(ch, top, *rows):
    G[ch] = (top, list(rows))


# upper case
g('A', 0, '.##.', '#..#', '#..#', '####', '#..#', '#..#')
g('B', 0, '###.', '#..#', '###.', '#..#', '#..#', '###.')
g('C', 0, '.##.', '#..#', '#...', '#...', '#..#', '.##.')
g('D', 0, '###.', '#..#', '#..#', '#..#', '#..#', '###.')
g('E', 0, '####', '#...', '###.', '#...', '#...', '####')
g('F', 0, '####', '#...', '###.', '#...', '#...', '#...')
g('G', 0, '.##.', '#..#', '#...', '#.##', '#..#', '.###')
g('H', 0, '#..#', '#..#', '####', '#..#', '#..#', '#..#')
g('I', 0, '###', '.#.', '.#.', '.#.', '.#.', '###')
g('J', 0, '..##', '...#', '...#', '...#', '#..#', '.##.')
g('K', 0, '#..#', '#.#.', '##..', '#.#.', '#..#', '#..#')
g('L', 0, '#...', '#...', '#...', '#...', '#...', '####')
g('M', 0, '#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#')
g('N', 0, '#..#', '##.#', '#.##', '#..#', '#..#', '#..#')
g('O', 0, '.##.', '#..#', '#..#', '#..#', '#..#', '.##.')
g('P', 0, '###.', '#..#', '#..#', '###.', '#...', '#...')
g('Q', 0, '.##.', '#..#', '#..#', '#..#', '#.#.', '.#.#')
g('R', 0, '###.', '#..#', '#..#', '###.', '#.#.', '#..#')
g('S', 0, '.###', '#...', '.##.', '...#', '...#', '###.')
g('T', 0, '#####', '..#..', '..#..', '..#..', '..#..', '..#..')
g('U', 0, '#..#', '#..#', '#..#', '#..#', '#..#', '.##.')
g('V', 0, '#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..')
g('W', 0, '#...#', '#...#', '#...#', '#.#.#', '##.##', '#...#')
g('X', 0, '#..#', '#..#', '.##.', '.##.', '#..#', '#..#')
g('Y', 0, '#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..')
g('Z', 0, '####', '...#', '..#.', '.#..', '#...', '####')
# lower case
g('a', 2, '.###', '#..#', '#..#', '.###')
g('b', 0, '#...', '#...', '###.', '#..#', '#..#', '###.')
g('c', 2, '.###', '#...', '#...', '.###')
g('d', 0, '...#', '...#', '.###', '#..#', '#..#', '.###')
g('e', 2, '.##.', '####', '#...', '.###')
g('f', 0, '.##', '#..', '###', '#..', '#..', '#..')
g('g', 2, '.###', '#..#', '#..#', '.###', '...#', '.##.')
g('h', 0, '#...', '#...', '###.', '#..#', '#..#', '#..#')
g('i', 0, '#', '.', '#', '#', '#', '#')
g('j', 0, '.#', '..', '.#', '.#', '.#', '.#', '.#', '#.')
g('k', 0, '#...', '#...', '#.#.', '##..', '#.#.', '#..#')
g('l', 0, '#.', '#.', '#.', '#.', '#.', '.#')
g('m', 2, '##.#.', '#.#.#', '#.#.#', '#.#.#')
g('n', 2, '###.', '#..#', '#..#', '#..#')
g('o', 2, '.##.', '#..#', '#..#', '.##.')
g('p', 2, '###.', '#..#', '#..#', '###.', '#...', '#...')
g('q', 2, '.###', '#..#', '#..#', '.###', '...#', '...#')
g('r', 2, '#.##', '##..', '#...', '#...')
g('s', 2, '.###', '##..', '..##', '###.')
g('t', 0, '.#.', '.#.', '###', '.#.', '.#.', '..#')
g('u', 2, '#..#', '#..#', '#..#', '.###')
g('v', 2, '#...#', '#...#', '.#.#.', '..#..')
g('w', 2, '#...#', '#.#.#', '#.#.#', '.#.#.')
g('x', 2, '#..#', '.##.', '.##.', '#..#')
g('y', 2, '#..#', '#..#', '#..#', '.###', '...#', '.##.')
g('z', 2, '####', '..#.', '.#..', '####')
# digits (one width, so timers don't jiggle)
g('0', 0, '.##.', '#..#', '#.##', '##.#', '#..#', '.##.')
g('1', 0, '.#..', '##..', '.#..', '.#..', '.#..', '###.')
g('2', 0, '.##.', '#..#', '...#', '..#.', '.#..', '####')
g('3', 0, '###.', '...#', '.##.', '...#', '...#', '###.')
g('4', 0, '#..#', '#..#', '#..#', '####', '...#', '...#')
g('5', 0, '####', '#...', '###.', '...#', '...#', '###.')
g('6', 0, '.##.', '#...', '###.', '#..#', '#..#', '.##.')
g('7', 0, '####', '...#', '..#.', '.#..', '.#..', '.#..')
g('8', 0, '.##.', '#..#', '.##.', '#..#', '#..#', '.##.')
g('9', 0, '.##.', '#..#', '#..#', '.###', '...#', '.##.')
# punctuation and symbols
g('!', 0, '#', '#', '#', '#', '.', '#')
g('"', 0, '#.#', '#.#')
g('#', 1, '.#.#.', '#####', '.#.#.', '#####', '.#.#.')
g('$', 0, '..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..')
g('%', 1, '##..#', '##.#.', '..#..', '.#.##', '#..##')
g('&', 0, '.#...', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#')
g("'", 0, '#', '#')
g('(', 0, '.#', '#.', '#.', '#.', '#.', '.#')
g(')', 0, '#.', '.#', '.#', '.#', '.#', '#.')
g('*', 1, '#.#', '.#.', '#.#')
g('+', 2, '.#.', '###', '.#.')
g(',', 5, '.#', '#.')
g('-', 3, '###')
g('.', 5, '#')
g('/', 0, '..#', '..#', '.#.', '.#.', '#..', '#..')
g(':', 2, '#', '.', '.', '#')
g(';', 2, '.#', '..', '..', '.#', '#.')
g('<', 1, '..#', '.#.', '#..', '.#.', '..#')
g('=', 2, '###', '...', '###')
g('>', 1, '#..', '.#.', '..#', '.#.', '#..')
g('?', 0, '.##.', '#..#', '..#.', '.#..', '....', '.#..')
g('@', 0, '.###.', '#...#', '#.###', '#.#.#', '#..##', '.##..')
g('[', 0, '##', '#.', '#.', '#.', '#.', '##')
g('\\', 0, '#..', '#..', '.#.', '.#.', '..#', '..#')
g(']', 0, '##', '.#', '.#', '.#', '.#', '##')
g('^', 0, '.#.', '#.#')
g('_', 6, '####')
g('`', 0, '#.', '.#')
g('{', 0, '.##', '.#.', '#..', '.#.', '.#.', '.##')
g('|', 0, '#', '#', '#', '#', '#', '#', '#')
g('}', 0, '##.', '.#.', '..#', '.#.', '.#.', '##.')
g('~', 2, '.#.#', '#.#.')
g('·', 3, '#')
g('–', 3, '####')
g('…', 5, '#.#.#')
g('×', 2, '#.#', '.#.', '#.#')
g('—', 3, '######')
g('’', 0, '.#', '#.')
g('“', 0, '.#.#', '#.#.')
g('”', 0, '#.#.', '.#.#')
SPACE_ADVANCE = 3
LINE, BASE = 9, 6


def wyrm6_glyphs():
    """char -> (bitmap HxW bool, xoffset, yoffset, xadvance)"""
    out = {}
    for ch in CHARS:
        if ch == ' ':
            out[ch] = (np.zeros((1, 1), bool), 0, 0, SPACE_ADVANCE)
            continue
        top, rows = G[ch]
        w = max(len(r) for r in rows)
        bm = np.array([[c == '#' for c in r.ljust(w, '.')] for r in rows], bool)
        out[ch] = (bm, 0, top, w + 1)
    return out


def ttf_glyphs(path, size):
    """rasterise a TTF without smoothing: char -> (bitmap, xoffset, yoffset, xadvance), plus line height and base"""
    ft = ImageFont.truetype(path, size)
    asc, desc = ft.getmetrics()
    out = {}
    for ch in CHARS:
        if ch == ' ':
            out[ch] = (np.zeros((1, 1), bool), 0, 0, round(ft.getlength(' ')))
            continue
        im = Image.new('L', (size * 3, asc + desc + 4), 0)
        ImageDraw.Draw(im).text((size, 2), ch, font=ft, fill=255)
        m = np.asarray(im) > 100                 # 100, not 128: keeps Cinzel's thin strokes at 12 px
        ys, xs = np.nonzero(m)
        if len(xs) == 0:
            out[ch] = (np.zeros((1, 1), bool), 0, 0, round(ft.getlength(ch)))
            continue
        out[ch] = (m[ys.min():ys.max() + 1, xs.min():xs.max() + 1], xs.min() - size, ys.min() - 2, round(ft.getlength(ch)))
    return out, asc + desc, asc


def outlined(glyphs):
    """add a 1 px outline round every glyph (8 neighbours); advances stay the same"""
    from scipy.ndimage import binary_dilation
    out = {}
    for ch, (bm, xo, yo, adv) in glyphs.items():
        if ch == ' ':
            out[ch] = (bm, xo, yo, adv, None); continue
        p = np.pad(bm, 1)
        ring = binary_dilation(p, np.ones((3, 3), bool)) & ~p
        out[ch] = (p, xo - 1, yo - 1, adv, ring)
    return out


def write_font(out, name, face, size, glyphs, line, base, ring_col=None):
    """pack the glyphs into one PNG and write .fnt (text) and .xml (the same, as XML)"""
    pad = 1
    items = [(ch,) + tuple(v) + ((None,) if len(v) == 4 else ()) for ch, v in glyphs.items()]
    W = 256
    x = y = pad; rowh = 0; placed = []
    for ch, bm, xo, yo, adv, ring in items:
        h, w = bm.shape
        if x + w + pad > W:
            x = pad; y += rowh + pad; rowh = 0
        placed.append((ch, x, y, w, h, xo, yo, adv, bm, ring))
        x += w + pad; rowh = max(rowh, h)
    H = 1
    while H < y + rowh + pad: H *= 2
    img = np.zeros((H, W, 4), np.uint8)
    for ch, px, py, w, h, xo, yo, adv, bm, ring in placed:
        if ch == ' ': continue
        reg = img[py:py + h, px:px + w]
        reg[bm] = (255, 255, 255, 255)
        if ring is not None:
            reg[ring] = OUTLINE + (255,)
    Image.fromarray(img, 'RGBA').save(f'{out}/{name}.png', optimize=True)
    head = (f'info face="{face}" size={size} bold=0 italic=0 charset="" unicode=1 stretchH=100 smooth=0 aa=1 '
            f'padding=0,0,0,0 spacing={pad},{pad} outline={1 if ring_col else 0}\n'
            f'common lineHeight={line} base={base} scaleW={W} scaleH={H} pages=1 packed=0\n'
            f'page id=0 file="{name}.png"\nchars count={len(placed)}\n')
    lines = []
    xml = [f'<?xml version="1.0"?>\n<font>\n  <info face="{face}" size="{size}" bold="0" italic="0" charset="" unicode="1" '
           f'stretchH="100" smooth="0" aa="1" padding="0,0,0,0" spacing="{pad},{pad}" outline="{1 if ring_col else 0}"/>\n'
           f'  <common lineHeight="{line}" base="{base}" scaleW="{W}" scaleH="{H}" pages="1" packed="0"/>\n'
           f'  <pages>\n    <page id="0" file="{name}.png"/>\n  </pages>\n  <chars count="{len(placed)}">\n']
    for ch, px, py, w, h, xo, yo, adv, bm, ring in placed:
        cw, chh = (0, 0) if ch == ' ' else (w, h)
        lines.append(f'char id={ord(ch)} x={px} y={py} width={cw} height={chh} xoffset={xo} yoffset={yo} '
                     f'xadvance={adv} page=0 chnl=15')
        xml.append(f'    <char id="{ord(ch)}" x="{px}" y="{py}" width="{cw}" height="{chh}" xoffset="{xo}" '
                   f'yoffset="{yo}" xadvance="{adv}" page="0" chnl="15"/>\n')
    xml.append('  </chars>\n</font>\n')
    open(f'{out}/{name}.fnt', 'w', encoding='utf-8').write(head + '\n'.join(lines) + '\n')
    open(f'{out}/{name}.xml', 'w', encoding='utf-8').write(''.join(xml))
    return placed


def build(out):
    os.makedirs(out, exist_ok=True)
    ui = wyrm6_glyphs()
    write_font(out, 'ui', 'Wyrm 6', 9, ui, LINE, BASE)
    write_font(out, 'ui_outline', 'Wyrm 6 Outline', 9, outlined(ui), LINE + 2, BASE + 1, ring_col=True)
    cz = os.path.join(HERE, 'fonts', 'Cinzel-Bold.ttf')
    hd, hl, hb = ttf_glyphs(cz, 16)
    write_font(out, 'heading', 'Cinzel Bold', 16, outlined(hd), hl + 2, hb + 1, ring_col=True)
    mn, ml, mb = ttf_glyphs(cz, 12)
    write_font(out, 'menu', 'Cinzel Bold', 12, outlined(mn), ml + 2, mb + 1, ring_col=True)
    lic = open(os.path.join(HERE, 'fonts', 'Cinzel-OFL.txt'), encoding='utf-8').read()
    open(f'{out}/OFL-Cinzel.txt', 'w', encoding='utf-8').write(lic)


def measure(text, glyphs=None):
    glyphs = glyphs or wyrm6_glyphs()
    return sum(glyphs[c][3] for c in text)


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'public/assets/fonts'
    build(out)
    print('wrote ui, ui_outline, heading, menu (+ .fnt, .xml, .png) and OFL-Cinzel.txt to', out)

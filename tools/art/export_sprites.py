"""Export the hero, the 8 enemies, the HUD pieces and the lava animation.

    python tools/art/export_sprites.py [out_dir]      (default: public/assets)

Writes:
  sprites/actors.png + actors.json         9 frames, 16x16 each (Phaser "JSON hash" atlas)
  sprites/actors_emissive.png              same layout; only the glowing pixels (eyes, torch, fire)
  hud/wyrm_eyes.png + .json + _emissive.png  the Wyrm's eyes, 5 frames 42x8 (look-2 ... look+2: pupils
                                           follow the hero's column); drawn at 2x in the HUD
  hud/hearts.png + hearts.json             full and empty heart, 7x6 each
  tiles/lava.png + lava.json               8 frames of 16x16 lava that tile seamlessly; play at ~8 fps
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import zoom

from sprites import CAST, S, hx


def hash_atlas(image, names, w, h):
    frames = {n: {'frame': {'x': i * w, 'y': 0, 'w': w, 'h': h}, 'rotated': False, 'trimmed': False,
                  'spriteSourceSize': {'x': 0, 'y': 0, 'w': w, 'h': h}, 'sourceSize': {'w': w, 'h': h}}
              for i, n in enumerate(names)}
    return {'frames': frames, 'meta': {'image': image, 'size': {'w': w * len(names), 'h': h}, 'scale': '1'}}


def actors(out):
    names = CAST                      # hero, bat, spore, rat, golem, eel, kobold, imp, drake
    sheet = np.zeros((16, 16 * len(names), 4), np.uint8)
    glow = np.zeros_like(sheet)
    for i, n in enumerate(names):
        sheet[:, i * 16:(i + 1) * 16] = S[n].rgba
        g = S[n].rgba.copy(); g[~S[n].emis] = 0
        glow[:, i * 16:(i + 1) * 16] = g
    Image.fromarray(sheet, 'RGBA').save(f'{out}/sprites/actors.png', optimize=True)
    Image.fromarray(glow, 'RGBA').save(f'{out}/sprites/actors_emissive.png', optimize=True)
    json.dump(hash_atlas('actors.png', names, 16, 16), open(f'{out}/sprites/actors.json', 'w'), indent=1)


def hud(out):
    from demo_core import eyes
    shifts = [-2, -1, 0, 1, 2]            # where the slit pupils look: far left ... far right
    sheet = np.zeros((8, 42 * 5, 4), np.uint8); glow = np.zeros_like(sheet)
    for i, sh in enumerate(shifts):
        rgba, em = eyes(sh)
        a = (rgba * 255 + 0.5).astype(np.uint8)
        sheet[:, i * 42:(i + 1) * 42] = a
        g = a.copy(); g[~em] = 0
        glow[:, i * 42:(i + 1) * 42] = g
    Image.fromarray(sheet, 'RGBA').save(f'{out}/hud/wyrm_eyes.png', optimize=True)
    Image.fromarray(glow, 'RGBA').save(f'{out}/hud/wyrm_eyes_emissive.png', optimize=True)
    json.dump(hash_atlas('wyrm_eyes.png', [f'look{sh:+d}' for sh in shifts], 42, 8),
              open(f'{out}/hud/wyrm_eyes.json', 'w'), indent=1)
    HEART = [".##.##.", "#hh####", "#h#####", ".#####.", "..###..", "...#..."]
    hearts = np.zeros((6, 14, 4), np.uint8)
    for f, full in enumerate((True, False)):
        for y, r in enumerate(HEART):
            for x, c in enumerate(r):
                if c == '.': continue
                col = ('#ff9a9a' if c == 'h' else '#e0303a') if full else '#3a2a3e'
                hearts[y, f * 7 + x] = hx(col) + (255,)
    Image.fromarray(hearts, 'RGBA').save(f'{out}/hud/hearts.png', optimize=True)
    json.dump(hash_atlas('hearts.png', ['full', 'empty'], 7, 6), open(f'{out}/hud/hearts.json', 'w'), indent=1)


def lava(out, frames=8):
    rng = np.random.default_rng(3)
    tex = np.zeros((16, 16))
    for cells, amp in ((4, 0.55), (8, 0.3), (16, 0.15)):     # periodic noise, so tiles join seamlessly
        n = rng.random((cells, cells))
        tex += zoom(n, 16 / cells, order=3, mode='grid-wrap', grid_mode=True)[:16, :16] * amp
    tex = (tex - tex.min()) / (tex.max() - tex.min())
    cols = [(0.68, '#ffe27a'), (0.56, '#ffa030'), (0.44, '#f05a16'), (-1, '#b0240e')]
    strip = np.zeros((16, 16 * frames, 4), np.uint8)
    for k in range(frames):
        t = np.roll(tex, k * 16 // frames, axis=0)            # the lava crawls downward and loops
        for y in range(16):
            for x in range(16):
                for thr, c in cols:
                    if t[y, x] > thr:
                        strip[y, k * 16 + x] = hx(c) + (255,); break
    Image.fromarray(strip, 'RGBA').save(f'{out}/tiles/lava.png', optimize=True)
    json.dump(hash_atlas('lava.png', [f'lava{k}' for k in range(frames)], 16, 16),
              open(f'{out}/tiles/lava.json', 'w'), indent=1)


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'public/assets'
    for d in ('sprites', 'hud', 'tiles'):
        os.makedirs(f'{out}/{d}', exist_ok=True)
    actors(out); hud(out); lava(out)
    print('exported sprites, hud and lava to', out)

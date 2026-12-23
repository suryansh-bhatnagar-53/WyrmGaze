"""Draw the open layout of every maze that has extraHunterOpenings (only the Obsidian Forge).

    python tools/art/render_open_layouts.py [mazes_dir] [out_dir]
    (defaults: src/data/mazes  public/assets/mazes)

For a maze <id> with openings it writes <id>-open.albedo/.light/.emissive/.receive.png (and a
preview), the same four layers render_mazes.py writes for <id>, so the game loads them the same way
(src/game/assets/manifest.ts, mazeArtId()). Run it after render_mazes.py, whenever a maze with
openings changes.

Why a script of its own: render_mazes.py comes from the asset pack, so the next pack would overwrite
an edit to it. And it picks the Forge's lava pits, and where its props go, from the grid it is given:
handed the open grid, it would move every pit and prop in the cave. So this script lets render_mazes.py
draw the open grid unchanged, but with the base grid's answers to its two random choices:
  - the lava pits: the base grid's pits, minus the openings (a cooled pit is plain floor);
  - the free floor tiles the props are drawn on: the base grid's (the openings were pits there, so
    no prop lands on them).
Pit tiles are not walls to the painter (they are drawn as lava), so the wall faces, wall tops and
contact shadows around an opening are the same either way. The result: albedo and emissive differ
only on the opened tiles, receive not at all, and the baked light only within a cooled pit's glow
(70 px) of an opening (tests/game/assets.test.ts checks it on the shipped files).

An opening has to be one of the base grid's pits: opening a plain wall would change the wall faces
around it, and with them where the torches and props go everywhere, so the script refuses it.
"""
import glob
import json
import os
import random
import sys

import numpy as np
from PIL import Image

import render_mazes as rm


def open_rows(rows, openings):
    return [''.join('.' if (x, y) in openings else c for x, c in enumerate(row)) for y, row in enumerate(rows)]


def build_open(rows, openings, env):
    """render_mazes.build() on the open grid, with the base grid's pits (minus the openings) and free tiles."""
    gl, S, _X, _vents, _water = rm.parse(rows)
    pits = rm.wall_lava(gl, random.Random(env['seed'] + 1)) if env['key'] == 'forge' else set()
    not_pits = sorted(openings - pits)
    if not_pits:
        raise ValueError(f'openings {not_pits} are not lava pits in the base art; only pits can open')
    for (x, y) in pits:
        gl[y][x] = 'L'
    base_free = rm.bfs(gl, S)

    swapped = rm.wall_lava, rm.bfs
    rm.wall_lava = lambda _grid, _rng: set(pits - openings)
    rm.bfs = lambda _grid, _start: dict(base_free)
    try:
        return rm.build(open_rows(rows, openings), env)
    finally:
        rm.wall_lava, rm.bfs = swapped


def render_open(path, out):
    d = json.load(open(path, encoding='utf-8'))
    openings = {(p['x'], p['y']) for p in d.get('extraHunterOpenings', [])}
    if not openings:
        return None
    mid = d.get('id') or os.path.splitext(os.path.basename(path))[0]
    env = rm.env_for(d.get('environmentId', '') + ' ' + mid)
    cv, albedo, light, emi, S, recv = build_open(d['grid'], openings, env)
    art = f'{mid}-open'
    rm.save(albedo, f'{out}/{art}.albedo.png')
    rm.save(np.minimum(light, 2.0) / 2.0, f'{out}/{art}.light.png')
    rm.save(emi, f'{out}/{art}.emissive.png')
    Image.fromarray((np.clip(recv, 0, 1) * 255 + 0.5).astype(np.uint8), 'L').save(f'{out}/{art}.receive.png', optimize=True)
    pv = rm.preview(cv, albedo, light, emi, S)
    Image.fromarray((np.clip(pv, 0, 1) * 255).astype(np.uint8)).resize(
        (pv.shape[1] * 3, pv.shape[0] * 3), Image.NEAREST).save(f'{out}/{art}.preview.png', optimize=True)
    return art, env['name'], len(openings), albedo.shape[1], albedo.shape[0]


if __name__ == '__main__':
    src = sys.argv[1] if len(sys.argv) > 1 else 'src/data/mazes'
    out = sys.argv[2] if len(sys.argv) > 2 else 'public/assets/mazes'
    os.makedirs(out, exist_ok=True)
    files = sorted(glob.glob(os.path.join(src, '*.json')))
    if not files:
        sys.exit(f'no maze files in {src}')
    for f in files:
        done = render_open(f, out)
        if done:
            art, cave, n, w, h = done
            print(f'{art}: {cave} art with {n} openings, {w}x{h} px -> {out}')

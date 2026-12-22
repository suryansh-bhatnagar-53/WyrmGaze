"""Draw every maze in src/data/mazes/*.json with the WyrmGaze cave art.

    python tools/art/render_mazes.py [mazes_dir] [out_dir]
    (defaults: src/data/mazes  public/assets/mazes)

For each maze <id> it writes three layers at 1 px = 1 game pixel (29x15 tiles -> 464x240):
  <id>.albedo.png    colours with no light (floors, walls, props, contact shadows)
  <id>.light.png     baked light from wall torches, glowing props, vents and the exit,
                     plus the cave's ambient light. Encoded as value / 2: a pixel of 255 means 2.0.
  <id>.emissive.png  pixels that glow by themselves (black elsewhere); they ignore light and feed the bloom.
  <id>.receive.png   how much light each pixel takes (grey, 255 = 1.0): wall tops 0.42, everything else 1.0.
                     light.png already includes it; the game multiplies its own torch and lava light by it.
and <id>.preview.png, the maze lit roughly as in game with a hero torch at the entry (for people, not the game).

How the game combines them (ASSETS.md has the full formula):
  colour = albedo x quantise(min(light + (torch + lava) x receive, 1.6)), then max(colour, emissive), bloom.
"""
import glob
import json
import os
import random
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from envs import ENVS, decorate
from scene import BAYER, T, Canvas, bfs, compute_light, exit_stairs, paint_floor, paint_lava, paint_walls, \
    paint_water, start_marker, vent

# a cave is matched by a word in its environmentId (or the maze id)
KEYWORDS = [('mossy', 'mossy'), ('fungal', 'fungal'), ('bone', 'bones'), ('crystal', 'crystal'),
            ('flood', 'flooded'), ('kobold', 'mines'), ('mine', 'mines'), ('forge', 'forge'),
            ('obsidian', 'forge'), ('ante', 'ante'), ('wyrm', 'ante')]
ENV_BY_KEY = {e['key']: e for e in ENVS}
TORCH = ((1.0, 0.68, 0.36), 96, 1.15)    # the hero's torch: colour, radius px, intensity


def env_for(name):
    n = name.lower()
    for word, key in KEYWORDS:
        if word in n:
            return ENV_BY_KEY[key]
    raise ValueError(f'no cave art matches "{name}"')


def parse(rows):
    gl, S, X, vents, water = [], None, None, [], set()
    for y, r in enumerate(rows):
        line = []
        for x, c in enumerate(r):
            line.append('#' if c == '#' else '.')
            if c == 'S': S = (x, y)
            elif c == 'X': X = (x, y)
            elif c == 'V': vents.append((x, y))
            elif c == '~': water.add((x, y))
        gl.append(line)
    if S is None or X is None:
        raise ValueError('maze needs one S and one X')
    return gl, S, X, vents, water


def wall_lava(gl, rng):
    """The Forge's look: some wall tiles between corridors are glowing lava pits. They stay walls in the game
    (the maze file is not changed); they only light the cave so the route can be read."""
    H, W = len(gl), len(gl[0])
    pits = set()
    for y in range(2, H - 2):
        for x in range(2, W - 2):
            if gl[y][x] == '#' and sum(gl[y + b][x + a] != '#' for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))) >= 2 \
                    and rng.random() < 0.22:
                pits.add((x, y))
    return pits


def build(rows, env):
    gl, S, X, vents, water = parse(rows)
    rng = random.Random(env['seed']); nrng = np.random.default_rng(env['seed'])
    pits = wall_lava(gl, random.Random(env['seed'] + 1)) if env['key'] == 'forge' else set()
    for (x, y) in pits:
        gl[y][x] = 'L'
    cv = Canvas(gl, nrng)
    cv.solid = np.array([[c == '#' for c in r] for r in gl])
    P = env['P']
    paint_floor(cv, P, env['floor'])
    paint_walls(cv, P)
    if water:
        paint_water(cv, water, P)
    if pits:
        paint_lava(cv, pits)
    D = bfs(gl, S)
    faces = [(x, y) for y in range(cv.H) for x in range(cv.W) if cv.face_tile(x, y) and gl[y][x] == '#']
    free = [p for p in D if p not in (S, X, *vents) and p not in water]
    decorate(env, cv, gl, rng, faces, free, water, pits, None, X)
    start_marker(cv, *S); exit_stairs(cv, *X)
    for v in vents:
        vent(cv, *v)
    light = compute_light(cv, env['ambient']) * cv.recv[..., None]
    albedo = cv.alb * cv.shade[..., None]
    return cv, albedo, light, cv.emi.copy(), S, cv.recv.copy()


def quantise(L):
    h, w = L.shape[:2]
    by = np.tile(BAYER, (h // 4 + 1, w // 4 + 1))[:h, :w][..., None]
    return np.floor(np.clip(L, 0, 1.6) * 7.0 + by) / 7.0


def preview(cv, albedo, light, emi, S):
    keep = cv.lights
    cv.lights = [(S[0] * T + 12, S[1] * T + 2, np.array(TORCH[0], np.float32), TORCH[1], TORCH[2])]
    torch = compute_light(cv, (0, 0, 0)) * cv.recv[..., None]
    cv.lights = keep
    img = albedo * quantise(light + torch)
    m = emi.sum(-1) > 0
    img[m] = np.maximum(img[m], emi[m])
    g = gaussian_filter(np.maximum(emi, np.clip(img - 0.85, 0, 1) * 2), (2, 2, 0)) * 0.8
    img = 1 - (1 - img) * (1 - np.clip(g, 0, 1))
    return img


def save(arr, path):
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, optimize=True)


def render_file(path, out):
    d = json.load(open(path, encoding='utf-8'))
    mid = d.get('id') or os.path.splitext(os.path.basename(path))[0]
    env = env_for(d.get('environmentId', '') + ' ' + mid)
    cv, albedo, light, emi, S, recv = build(d['grid'], env)
    save(albedo, f'{out}/{mid}.albedo.png')
    save(np.minimum(light, 2.0) / 2.0, f'{out}/{mid}.light.png')
    save(emi, f'{out}/{mid}.emissive.png')
    Image.fromarray((np.clip(recv, 0, 1) * 255 + 0.5).astype(np.uint8), 'L').save(f'{out}/{mid}.receive.png', optimize=True)
    pv = preview(cv, albedo, light, emi, S)
    Image.fromarray((np.clip(pv, 0, 1) * 255).astype(np.uint8)).resize(
        (pv.shape[1] * 3, pv.shape[0] * 3), Image.NEAREST).save(f'{out}/{mid}.preview.png', optimize=True)
    return mid, env['name'], albedo.shape[1], albedo.shape[0]


if __name__ == '__main__':
    src = sys.argv[1] if len(sys.argv) > 1 else 'src/data/mazes'
    out = sys.argv[2] if len(sys.argv) > 2 else 'public/assets/mazes'
    os.makedirs(out, exist_ok=True)
    files = sorted(glob.glob(os.path.join(src, '*.json')))
    if not files:
        sys.exit(f'no maze files in {src}')
    for f in files:
        mid, cave, w, h = render_file(f, out)
        print(f'{mid}: {cave} art, {w}x{h} px -> {out}')

import math, random
import numpy as np
from scene import *

ENVS = [
 dict(key='mossy', name='Mossy Entrance', tier='EASY', enemy='bat', seed=11, floor='cobble', timer='02:30', hunters=2,
      P=dict(floor='#7e7c68', grout='#3a3a2e', cap='#3c4030', rim='#8e9a70', face='#8a8670', mortar='#4a4838'),
      ambient=(0.24, 0.26, 0.28), particles='dust+fireflies'),
 dict(key='fungal', name='Fungal Grotto', tier='EASY', enemy='spore', seed=23, floor='cobble', timer='02:15', hunters=3,
      P=dict(floor='#6e5e86', grout='#2a2040', cap='#2c2440', rim='#7e6eaa', face='#6e5e90', mortar='#382c50'),
      ambient=(0.10, 0.08, 0.17), particles='spores'),
 dict(key='bones', name='Bone Hollow', tier='EASY', enemy='rat', seed=37, floor='sand', timer='02:20', hunters=3,
      P=dict(floor='#8a7a62', floor2='#a89470', grout='#4a3e30', cap='#3c3226', rim='#aa987a', face='#9a8a6c', mortar='#54483a'),
      ambient=(0.13, 0.11, 0.09), particles='dust'),
 dict(key='crystal', name='Crystal Veins', tier='MEDIUM', enemy='golem', seed=41, floor='cobble', timer='02:00', hunters=3,
      P=dict(floor='#5c6884', grout='#222840', cap='#232a40', rim='#7a8ab4', face='#5e6a8e', mortar='#2c3250'),
      ambient=(0.06, 0.09, 0.17), particles='sparkle'),
 dict(key='flooded', name='Flooded Tunnels', tier='MEDIUM', enemy='eel', seed=53, floor='cobble', timer='02:05', hunters=3,
      P=dict(floor='#4e7472', grout='#1c3232', cap='#1c3030', rim='#6a9e98', face='#557c7a', mortar='#243e3c',
             water='#1f6f8e', water_hi='#aef0ff'),
      ambient=(0.10, 0.17, 0.20), particles='drips'),
 dict(key='mines', name='Kobold Mines', tier='MEDIUM', enemy='kobold', seed=67, floor='dirt', timer='01:55', hunters=4,
      P=dict(floor='#7a5a3e', grout='#3e2c1e', cap='#382818', rim='#9e7a52', face='#6e5038', mortar='#3a2a1c'),
      ambient=(0.16, 0.12, 0.08), particles='dust'),
 dict(key='forge', name='Obsidian Forge', tier='HARD', enemy='imp', seed=79, floor='obsidian', timer='01:40', hunters=4,
      P=dict(floor='#3c3248', grout='#120c18', cap='#18121e', rim='#5e4a78', face='#40344c', mortar='#181020', sheen='#7a68a8'),
      ambient=(0.13, 0.05, 0.05), particles='embers'),
 dict(key='ante', name="Wyrm's Antechamber", tier='HARD', enemy='drake', seed=97, floor='tiles', timer='01:30', hunters=5,
      P=dict(floor='#5e3e52', grout='#1e0c16', cap='#241018', rim='#b0566a', face='#7a2e3e', mortar='#2a0c16', inlay='#d8a83a'),
      ambient=(0.15, 0.08, 0.10), particles='glints'),
]

def build(env, scale=4, maze_no=1, parts=False):
    rng = random.Random(env['seed']); nrng = np.random.default_rng(env['seed'])
    g, chamber = make_maze(env['seed'])
    H, W = len(g), len(g[0])
    S0 = (1, 1)
    D = bfs(g, S0)
    X = max((p for p in D if p[0] > W // 2), key=lambda p: D[p] + p[0] * 0.1)
    dead = [p for p in D if nbr_floor(g, *p) == 1 and p not in (S0, X) and D[p] > 6]
    rng.shuffle(dead); vents = dead[:2]
    water, lava = set(), set()
    if env['key'] == 'flooded':
        cx, cy = chamber
        for (x, y) in D:
            if abs(x - cx) + abs(y - cy) <= 3 and (x, y) not in (S0, X): water.add((x, y))
        for (x, y) in list(D):
            if 2 * W // 3 > x > W // 3 and y == H - 2 and rng.random() < 0.8: water.add((x, y))
    if env['key'] == 'forge':
        for y in range(2, H - 2):
            for x in range(2, W - 2):
                if g[y][x] == '#' and nbr_floor(g, x, y) >= 2 and rng.random() < 0.22: lava.add((x, y))
    gl = [row[:] for row in g]
    for (x, y) in lava: gl[y][x] = 'L'
    cv = Canvas(gl, nrng)
    cv.solid = np.array([[c == '#' for c in row] for row in gl])
    P = env['P']
    paint_floor(cv, P, env['floor'])
    paint_walls(cv, P)
    if water: paint_water(cv, water, P)
    if lava: paint_lava(cv, lava)
    D = bfs(gl, S0)
    floors = [p for p in D]
    faces = [(x, y) for y in range(H) for x in range(W) if cv.face_tile(x, y) and gl[y][x] == '#']
    taken = {S0, X, *vents}
    # entities
    hero = min((p for p in D if p not in water), key=lambda p: abs(D[p] - 4) + abs(p[1] - 3) * 0.3)
    taken.add(hero)
    cand = [p for p in D if D[p] >= 9 and p not in taken and ((p in water) if env['enemy'] == 'eel' else (p not in water))]
    if env['enemy'] == 'eel' and len(cand) < 3:
        cand += [p for p in water if p not in taken]
    rng.shuffle(cand)
    enemies = []
    for p in sorted(cand, key=lambda p: -D.get(p, 0) * rng.random()):
        if all(abs(p[0] - q[0]) + abs(p[1] - q[1]) >= 6 for q in enemies + [hero]): enemies.append(p)
        if len(enemies) == 3: break
    taken |= set(enemies)
    free_floor = [p for p in floors if p not in taken and p not in water]
    decorate(env, cv, gl, rng, faces, free_floor, water, lava, chamber, X)
    start_marker(cv, *S0); exit_stairs(cv, *X)
    for v in vents: vent(cv, *v)
    # sprites
    cv.sprite('hero', *hero)
    hx_, hy_ = hero[0] * T + 12, hero[1] * T + 2
    cv.light(hx_, hy_, (1.0, 0.68, 0.36), 96, 1.15)
    elights = {'kobold': ((8, 1), (1.0, 0.75, 0.4), 44, 0.7), 'imp': ((8, 3), (1.0, 0.5, 0.2), 44, 0.7),
               'golem': ((8, 6), (0.4, 0.9, 1.0), 34, 0.5), 'eel': ((12, 1), (1.0, 0.9, 0.4), 30, 0.55),
               'spore': ((8, 5), (0.4, 1.0, 0.85), 28, 0.4), 'bat': ((8, 6), (1.0, 0.2, 0.25), 16, 0.3),
               'rat': ((12, 7), (1.0, 0.2, 0.2), 14, 0.3), 'drake': ((8, 5), (1.0, 0.8, 0.3), 16, 0.25)}
    for (ex, ey) in enemies:
        cv.sprite(env['enemy'], ex, ey, shadow=env['enemy'] != 'eel')
        (ox, oy), col, r, k = elights[env['enemy']]
        cv.light(ex * T + ox, ey * T + oy, col, r, k)
    pf = make_particles(env, cv, water, lava, nrng)
    hud = lambda w: make_hud(w, env['name'], maze_no, env['hunters'], env['timer'])
    if parts: return cv, pf, hud, lava, enemies, hero
    return finish(cv, env['ambient'], hud_fn=hud, particles_fn=pf, scale=scale)

def corner_spot(rng, tx, ty, g):
    """pixel spot in a tile, hugging a wall if possible"""
    opts = []
    if g[ty - 1][tx] == '#': opts.append((tx * T + rng.randrange(3, 13), ty * T + rng.randrange(5, 8)))
    if g[ty][tx - 1] == '#': opts.append((tx * T + rng.randrange(2, 5), ty * T + rng.randrange(6, 14)))
    if g[ty][tx + 1] == '#': opts.append((tx * T + rng.randrange(11, 14), ty * T + rng.randrange(6, 14)))
    if g[ty + 1][tx] == '#': opts.append((tx * T + rng.randrange(3, 13), ty * T + rng.randrange(12, 15)))
    return rng.choice(opts) if opts else (tx * T + rng.randrange(3, 13), ty * T + rng.randrange(5, 14))

def spaced(rng, items, gap, frac):
    out = []
    for p in rng.sample(items, len(items)):
        if rng.random() < frac and all(abs(p[0] - q[0]) + abs(p[1] - q[1]) >= gap for q in out): out.append(p)
    return out

def decorate(env, cv, g, rng, faces, floors, water, lava, chamber, X):
    k = env['key']
    if k == 'mossy':
        n = fbm(cv.h, cv.w, cv.rng, (20, 10, 5))
        moss = np.array(hx('#5e8a34')) / 255
        for ty in range(cv.H):
            for tx in range(cv.W):
                sl = (slice(ty * T, ty * T + T), slice(tx * T, tx * T + T))
                m = (n[sl] > (0.6 if g[ty][tx] == '#' else 0.7))
                cv.alb[sl] = np.where(m[..., None], cv.alb[sl] * 0.55 + moss * (0.75 + 0.4 * n[sl][..., None]) * 0.45, cv.alb[sl])
        for f in faces:
            if rng.random() < 0.35: vines(cv, *f, rng, '#4e8a2e')
        for f in spaced(rng, faces, 4, 0.7): torch_wall(cv, *f)
        for p in floors:
            if rng.random() < 0.45: x, y = corner_spot(rng, *p, g); tuft(cv, x, y, '#6aa83a')
            if rng.random() < 0.15: x, y = corner_spot(rng, *p, g); cv.px(x, y, np.array(hx(rng.choice(['#ff8ac8', '#ffe14a', '#c8a0ff']))) / 255)
            if rng.random() < 0.3: x, y = corner_spot(rng, *p, g); pebbles(cv, x, y, '#9a9682')
    elif k == 'fungal':
        for f in spaced(rng, faces, 8, 0.5): torch_wall(cv, *f, col=(0.9, 0.6, 1.0))
        for p in floors:
            if rng.random() < 0.38:
                x, y = corner_spot(rng, *p, g)
                cap = rng.choice(['#4ff0c8', '#ff6ab0', '#a86aff', '#4ff0c8'])
                mushroom(cv, x, y, cap, rng.choice((0, 1, 1, 2)))
                if rng.random() < 0.6: mushroom(cv, x + rng.choice((-3, 3)), y + 1, cap, 0, light=False)
        for _ in range(140):
            tx, ty = rng.randrange(cv.W), rng.randrange(cv.H)
            if g[ty][tx] == '#': cv.px(tx * T + rng.randrange(16), ty * T + rng.randrange(5), np.array(hx('#3ad8b0')) / 255 * 0.8, True)
    elif k == 'bones':
        for f in spaced(rng, faces, 5, 0.6): torch_wall(cv, *f)
        for f in faces:
            if rng.random() < 0.25: cobweb(cv, *f, right=rng.random() < 0.5)
        for p in floors:
            r = rng.random()
            x, y = corner_spot(rng, *p, g)
            if r < 0.15: skull(cv, x - 2, y - 3)
            elif r < 0.35: bone(cv, x - 3, y, rng.randrange(4, 7), vertical=rng.random() < 0.3)
            elif r < 0.42: skull(cv, x - 2, y - 2); candle(cv, x + 3, y)
            if rng.random() < 0.3: x, y = corner_spot(rng, *p, g); pebbles(cv, x, y, '#b8a888')
    elif k == 'crystal':
        cols = ['#5ee0ff', '#5ee0ff', '#b48aff', '#7affe8']
        for f in faces:
            if rng.random() < 0.45:
                x = f[0] * T + rng.randrange(3, 13)
                crystal(cv, x, f[1] * T + 15, rng.choice(cols), rng.randrange(4, 9), lean=rng.choice((-2, 0, 2)))
        for p in floors:
            if rng.random() < 0.3:
                x, y = corner_spot(rng, *p, g); c = rng.choice(cols)
                crystal(cv, x, y, c, rng.randrange(3, 7), lean=rng.choice((-1, 0, 1)))
                if rng.random() < 0.6: crystal(cv, x + 2, y + 1, c, 3, lean=1, light=False)
            elif rng.random() < 0.2:
                x, y = corner_spot(rng, *p, g); stalagmite(cv, x, y, '#6a7696')
    elif k == 'flooded':
        for f in spaced(rng, faces, 4, 0.75): torch_wall(cv, *f)
        for f in faces:
            for _ in range(rng.randrange(0, 3)):
                cv.px(f[0] * T + rng.randrange(16), f[1] * T + rng.randrange(6, 16), np.array(hx('#5affd0')) / 255, True)
            if rng.random() < 0.3: vines(cv, *f, rng, '#2e6a5a')
        for p in floors:
            if rng.random() < 0.3: x, y = corner_spot(rng, *p, g); puddle(cv, x, y, rng)
            if rng.random() < 0.25: x, y = corner_spot(rng, *p, g); pebbles(cv, x, y, '#7a9a96')
    elif k == 'mines':
        for f in faces:
            if rng.random() < 0.4: beams(cv, *f)
            for _ in range(rng.randrange(0, 3)):
                cv.px(f[0] * T + rng.randrange(16), f[1] * T + rng.randrange(7, 15), np.array(hx('#ffd23f')) / 255, True)
        for f in spaced(rng, faces, 4, 0.75): lantern(cv, *f)
        fl = set(floors)
        for p in floors:
            x, y = p
            horiz = g[y][x - 1] != '#' and g[y][x + 1] != '#' and g[y - 1][x] == '#' and g[y + 1][x] == '#'
            vert = g[y - 1][x] != '#' and g[y + 1][x] != '#' and g[y][x - 1] == '#' and g[y][x + 1] == '#'
            if horiz and y % 4 == 1: rails(cv, x, y, True)
            elif vert and x % 6 == 1: rails(cv, x, y, False)
        carts = [p for p in floors if g[p[1] - 1][p[0]] == '#' and g[p[1]][p[0] - 1] == '#']
        for p in rng.sample(carts, min(2, len(carts))): minecart(cv, *p)
        for p in floors:
            if rng.random() < 0.12: x, y = corner_spot(rng, *p, g); crate(cv, x - 4, y - 7)
    elif k == 'forge':
        for f in faces:
            for _ in range(rng.randrange(0, 4)):
                x, y = f[0] * T + rng.randrange(2, 14), f[1] * T + rng.randrange(7, 15)
                cv.px(x, y, np.array(hx('#ff5a1a')) / 255, True); cv.px(x, y + 1, np.array(hx('#c22a14')) / 255, True)
        for p in floors:
            if rng.random() < 0.4: lava_cracks(cv, *p, rng)
            if rng.random() < 0.25: x, y = corner_spot(rng, *p, g); shard(cv, x, y)
        for p in spaced(rng, floors, 7, 0.5)[:5]:
            x, y = corner_spot(rng, *p, g); brazier(cv, x, y)
    elif k == 'ante':
        for f in spaced(rng, faces, 4, 0.7): banner(cv, *f)
        for f in spaced(rng, faces, 5, 0.6): torch_wall(cv, *f, col=(1.0, 0.5, 0.35))
        for p in floors:
            if rng.random() < 0.35: x, y = corner_spot(rng, *p, g); coins(cv, x, y, rng.randrange(3, 8), rng)
            if rng.random() < 0.08: claw(cv, p[0] * T + 2, p[1] * T + 4)
            if rng.random() < 0.05: x, y = corner_spot(rng, *p, g); skull(cv, x - 2, y - 3)
        near = sorted(floors, key=lambda p: abs(p[0] - X[0]) + abs(p[1] - X[1]))
        for p in near[1:3]: hoard(cv, *p, rng)
        for p in spaced(rng, floors, 6, 0.6)[:6]:
            x, y = corner_spot(rng, *p, g); brazier(cv, x, y, col=(1.0, 0.72, 0.36))

def make_particles(env, cv, water, lava, nrng):
    kind = env['particles']; h, w = cv.h, cv.w
    def P(img, em, light):
        def put(x, y, c, emissive=True):
            if 0 <= x < w and 0 <= y < h:
                img[y, x] = c
                if emissive: em[y, x] = c
        lum = light.mean(-1)
        if 'dust' in kind:
            for _ in range(260):
                x, y = nrng.integers(0, w), nrng.integers(0, h)
                if lum[y, x] > 0.45: put(x, y, np.minimum(1, light[y, x] * np.array([1.0, 0.95, 0.85])), emissive=False)
        if 'fireflies' in kind:
            for _ in range(14):
                x, y = nrng.integers(0, w), nrng.integers(0, h)
                put(x, y, np.array([0.85, 1.0, 0.45]))
        if 'spores' in kind:
            for _ in range(110):
                x, y = nrng.integers(0, w), nrng.integers(0, h)
                c = np.array(hx(['#7affe0', '#ff8ac8', '#c8a0ff'][nrng.integers(0, 3)])) / 255
                put(x, y, c)
                if nrng.random() < 0.3: put(x, y + 1, c * 0.5)
        if 'sparkle' in kind:
            for _ in range(28):
                x, y = nrng.integers(2, w - 2), nrng.integers(2, h - 2)
                put(x, y, np.array([1, 1, 1.0]))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)): put(x + dx, y + dy, np.array([0.4, 0.85, 1.0]))
        if 'drips' in kind:
            for _ in range(16):
                x, y = nrng.integers(0, w), nrng.integers(0, h - 4)
                for i in range(3): put(x, y + i, np.array([0.55, 0.85, 1.0]) * (0.5 + i * 0.25), emissive=i == 2)
            for (tx, ty) in list(water)[::3]:
                cx, cy = tx * T + nrng.integers(4, 12), ty * T + nrng.integers(5, 11)
                for (dx, dy) in ((-2, 0), (-1, 1), (0, 1), (1, 1), (2, 0)):
                    put(cx + dx, cy + dy, np.array([0.75, 0.97, 1.0]))
        if 'embers' in kind:
            lv = list(lava)
            for _ in range(170):
                if lv and nrng.random() < 0.6:
                    tx, ty = lv[nrng.integers(0, len(lv))]; x = tx * T + nrng.integers(0, 16); y = ty * T - nrng.integers(0, 40)
                else:
                    x, y = nrng.integers(0, w), nrng.integers(0, h)
                c = np.array(hx(['#ffd23f', '#ff8a2a', '#ff5a1a'][nrng.integers(0, 3)])) / 255
                put(x, y, c)
        if 'glints' in kind:
            for _ in range(60):
                x, y = nrng.integers(0, w), nrng.integers(0, h)
                c = np.array(hx(['#ffd23f', '#ff5a5a'][nrng.integers(0, 2)])) / 255
                put(x, y, c)
    return P

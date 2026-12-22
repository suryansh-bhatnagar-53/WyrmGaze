"""Sounds for the ladder transition between mazes. Run from tools/audio:  python sfx_ladder.py  (writes into ./sfx)

  ladder_step_1..3   one rung: a hollow wooden knock, a boot scuff and a small creak (play one per rung, at random)
  torch_crackle_loop the wall torches burning in the shaft: a soft fire roar with crackles (seamless, 4 s)
  ladder_land        boots hit the stone at the bottom, the torch on his back rattles
Uses the helpers in sfx.py (importing it does not regenerate the first pack)."""
from sfx import *


def wood_knock(f=190, decay=0.05, seed=0):
    n = n_(0.25); t = tt(n); r = np.random.default_rng(seed)
    body = np.sin(2 * np.pi * f * t) * np.exp(-t / decay) * 0.8
    body += np.sin(2 * np.pi * f * 2.7 * t + r.uniform(0, 6)) * np.exp(-t / (decay * 0.5)) * 0.3
    hit = bp(noise(n), 300, 1400) * np.exp(-t / 0.012) * 0.6
    return body + hit


def creak(f0=760, f1=560, dur=0.14):
    n = n_(dur); t = tt(n)
    x = chirp(f0, f1, dur, 'saw') * (0.5 + 0.5 * np.sin(2 * np.pi * 38 * t)) * env_ad(n, 0.02, dur / 2)
    return bp(x, 400, 2400) * 0.18


def ladder_step(k):
    r = np.random.default_rng(10 + k)
    n = n_(0.5); x = np.zeros(n)
    place(x, wood_knock(f=[175, 195, 160][k], decay=0.05 + 0.01 * k, seed=k), 0.0)        # boot on the rung
    place(x, bp(noise(n_(0.08)), 1500, 5000) * env_ad(n_(0.08), 0.005, 0.03) * 0.25, 0.005)   # scuff
    if k != 1:
        place(x, creak(r.uniform(700, 820), r.uniform(520, 600)), 0.03)                   # the old wood complains
    place(x, wood_knock(f=230, decay=0.03, seed=k + 5) * 0.35, 0.09)                       # hand on the rail
    return room(x, 0.7, 0.22)


def torch_crackle_loop():
    def render(nn):
        x = lp(brown(nn), 500) * 3.0                                     # the soft roar of the flames
        x += bp(noise(nn), 200, 900) * 0.04 * smooth_rand(nn, 3, 2)
        r = np.random.default_rng(7)
        t = 0.0
        while t < nn / SR - 0.05:                                         # crackles and pops
            g = r.uniform(0.1, 0.5) * (1.6 if r.random() < 0.15 else 1.0)
            place(x, hp(noise(n_(0.006)), 2200) * g, t)
            t += r.exponential(0.07)
        return np.stack([x, np.roll(x, n_(0.013))], 1) * 0.8
    return make_loop(4.0, 0.4, render)


def ladder_land():
    n = n_(0.9); x = np.zeros(n)
    for at, g in ((0.0, 1.0), (0.07, 0.8)):                              # two boots on stone
        place(x, d_kick(g, 0.4, 0.09, 110, 50) * 0.9, at)
        place(x, bp(noise(n_(0.06)), 900, 4000) * env_ad(n_(0.06), 0.002, 0.02) * 0.35 * g, at)
    place(x, metal_rattle(), 0.1)                                         # the torch on his back knocks
    return room(x, 0.8, 0.25)


def metal_rattle():
    n = n_(0.3); x = np.zeros(n)
    for k, at in enumerate((0.0, 0.05, 0.09)):
        place(x, wood_knock(f=320 + 40 * k, decay=0.02, seed=20 + k) * (0.35 - 0.08 * k), at)
    return x


if __name__ == '__main__':
    for k in range(3):
        save(f'ladder_step_{k + 1}', ladder_step(k), peak=0.6)
    save('torch_crackle_loop', torch_crackle_loop(), kind='loop', rms=0.05)
    save('ladder_land', ladder_land(), peak=0.7)

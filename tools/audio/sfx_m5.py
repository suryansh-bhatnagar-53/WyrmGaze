"""Sounds for Milestone 5 (asset pack v1.8). Run from tools/audio:  python sfx_m5.py  (writes into ./sfx)

  logo_sting       the SURYABIT GAMES logo: a match struck, a torch catching with a soft whoomp, a crackle, and a
                   low, warm D-minor swell under it (~1.5 s; plays with the logo's torch flicker)
  ui_slider_tick   a tiny dry tick for each step of an Options slider (~0.03 s)

Uses the helpers in sfx.py (importing it regenerates nothing)."""
from sfx import *


def logo_sting():
    n = n_(2.0); x = np.zeros(n); r = np.random.default_rng(91)
    strike = bp(noise(n_(0.09)), 1800, 7000) * env_ad(n_(0.09), 0.004, 0.03)       # the match is struck
    for k in range(5):
        place(strike, hp(noise(n_(0.003)), 3000) * r.uniform(0.4, 0.9), float(r.uniform(0.0, 0.07)))
    place(x, strike * 0.7, 0.0)
    whoomp = lp(noise(n_(0.5)), 900) * env_ad(n_(0.5), 0.06, 0.16)                  # the torch catches
    place(x, whoomp * 1.4, 0.12)
    place(x, whoosh(0.45, 300, 1800, q=0.7) * 0.6, 0.1)
    place(x, d_kick(0.7, 0.4, 0.25, 70, 40) * 0.5, 0.14)
    tc = 0.2                                                                          # and crackles
    while tc < 1.6:
        place(x, hp(noise(n_(0.004)), 2500) * r.uniform(0.08, 0.35) * np.exp(-(tc - 0.2) / 0.6), tc)
        tc += r.exponential(0.045)
    chord = np.zeros(n_(1.8))                                                         # a low, warm swell
    for m, g in ((50, 0.9), (57, 0.7), (62, 0.6), (65, 0.45)):                        # D3 A3 D4 F4
        place(chord, inst_pad(m, 1.5, g, a=0.35, r=0.6, cutoff=1600), 0.0)
    place(chord, inst_bell(74, 1.2, 0.35), 0.05)                                       # D5, as the flame rises
    place(x, chord * 0.55, 0.15)
    return room(x, 1.2, 0.3)


def ui_slider_tick():
    n = n_(0.06); x = np.zeros(n)                     # starts 5 ms in, so save()'s 4 ms fade-in can't soften it
    place(x, bp(noise(n_(0.012)), 1500, 4500) * env_ad(n_(0.012), 0.0005, 0.003) * 0.8, 0.005)
    place(x, sine(np.full(n_(0.015), 2100.0)) * env_ad(n_(0.015), 0.0005, 0.004) * 0.25, 0.005)
    return stereo(x, 0)


def fit(st, dur, fade=0.15):
    st = st[:n_(dur)].copy(); f = n_(fade)
    st[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
    return st


if __name__ == '__main__':
    save('logo_sting', fit(logo_sting(), 1.6, 0.35), peak=0.7)
    save('ui_slider_tick', ui_slider_tick(), peak=0.5)

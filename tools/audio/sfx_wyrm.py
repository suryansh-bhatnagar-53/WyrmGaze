"""The Wyrm's voice and the coin toss (for Milestone 4). Run from tools/audio:  python sfx_wyrm.py  (writes into ./sfx)

  wyrm_laugh       impressed: a deep, rumbling chuckle that swells into a laugh and rolls away (~2.6 s)
  wyrm_meh         bored: a low, closed-mouth "mmm" that opens into a falling, unimpressed "ehh", then a snort (~1.9 s)
  coin_flip        a thumb flick, a bright ring, the coin rising
  coin_spin_loop   the coin turning in the air: a metallic shimmer pulsing ~7 times a second (seamless, 2 s)
  coin_land        it hits the stone floor, rattles faster and faster, and settles
  heartbeat_loop   a slow, heavy heartbeat for the coin toss screen (seamless, 2 beats at 64 bpm)

The voice is a buzzing source (the Wyrm's throat) shaped by vowel formants scaled down for a huge creature,
with a growl (fast amplitude wobble), breath noise, a sub-bass rumble and a cavern reverb.
Uses the helpers in sfx.py (importing it does not regenerate the first pack)."""
from sfx import *

SCALE = 0.62          # formant scale: a throat far bigger than a person's
VOWELS = {'a': (720, 1150, 2500), 'e': (520, 1750, 2500), 'm': (260, 900, 2200), 'h': (700, 1200, 2600)}


def formants(src, vowel, bright=1.0):
    f1, f2, f3 = (f * SCALE for f in VOWELS[vowel])
    out = 0.0
    for fc, bw, g in ((f1, 140, 1.0), (f2, 220, 0.55 * bright), (f3, 400, 0.2 * bright)):
        out = out + g * bp(src, max(30, fc - bw / 2), fc + bw / 2)
    return out


def throat(f, n, growl=28, depth=0.55, seed=0):
    """buzzing source with a little pitch jitter and the dragon growl"""
    t = tt(n)
    jit = 1 + 0.015 * (smooth_rand(n, 18, seed) - 0.5)
    src = saw(f * jit) * (1 + depth * np.sin(2 * np.pi * growl * t + seed))
    return src


def syllable(dur, f0, f1, vowel='a', breath=0.35, attack=0.02, seed=0, loud=1.0):
    n = n_(dur); t = tt(n)
    f = f0 * (f1 / f0) ** (t / dur)
    voiced = formants(throat(f, n, seed=seed), vowel)
    h = formants(noise(n), 'h') * breath                       # the breathy "h" onset
    hv = np.exp(-t / 0.05)
    env = np.minimum(t / attack, 1) * np.clip((dur - t) / (dur * 0.6), 0, 1) ** 1.3
    return np.tanh((voiced * (1 - 0.6 * hv) + h * hv) * env * 2.0) * loud


def wyrm_laugh():
    n = n_(3.4); x = np.zeros(n)
    # (start s, length s, pitch from, pitch to, loudness): low chuckles swell into a big HAH, then roll away
    syl = [(0.00, 0.13, 78, 72, 0.45), (0.20, 0.13, 80, 74, 0.55), (0.40, 0.14, 84, 76, 0.65),
           (0.62, 0.42, 96, 82, 1.00),
           (1.10, 0.20, 88, 76, 0.80), (1.36, 0.19, 84, 72, 0.70), (1.60, 0.18, 80, 68, 0.60),
           (1.84, 0.18, 74, 62, 0.48), (2.08, 0.22, 68, 56, 0.36)]
    for i, (at, d, f0, f1, g) in enumerate(syl):
        place(x, syllable(d, f0, f1, 'a', breath=0.45, seed=i, loud=g), at)
    place(x, lp(brown(n), 90) * 5 * env_ad(n, 0.5, 1.0), 0)      # chest rumble
    place(x, hp(noise(n_(0.5)), 400) * env_ad(n_(0.5), 0.05, 0.2) * 0.05, 2.35)   # a hot breath out
    return room(x, 1.8, 0.38)


def wyrm_meh():
    n = n_(2.4); x = np.zeros(n)
    dur = 1.5; nn = n_(dur); t = tt(nn)
    f = 92 * np.where(t < 0.25, 1 + 0.05 * t / 0.25, 1.05 * (0.62 / 1.05) ** ((t - 0.25) / (dur - 0.25)))   # tiny rise, long fall
    src = throat(f, nn, growl=22, depth=0.35, seed=5)
    hum = formants(lp(src, 500), 'm')                          # closed mouth: "mmm"
    eh = formants(src, 'e', bright=0.8)                        # opens to "ehh"
    w = np.clip((t - 0.28) / 0.25, 0, 1)
    v = hum * (1 - w) + eh * w
    env = np.minimum(t / 0.06, 1) * np.clip((dur - t) / 0.7, 0, 1) ** 1.5
    place(x, np.tanh(v * env * 2.2), 0)
    snort = bp(noise(n_(0.35)), 300, 1400) * env_ad(n_(0.35), 0.02, 0.09) * 0.38
    place(x, snort, 1.55)                                      # a dismissive snort through the nose
    place(x, lp(brown(n), 80) * 4 * env_ad(n, 0.3, 0.8), 0)
    return room(x, 1.6, 0.35)


def metal(n, f=2350, ratios=(1.0, 2.32, 3.81, 5.43), decay=0.5, seed=1):
    t = tt(n); r = np.random.default_rng(seed)
    out = 0.0
    for k, ra in enumerate(ratios):
        out = out + np.sin(2 * np.pi * f * ra * t + r.uniform(0, 6)) * np.exp(-t / (decay / (1 + 0.6 * k))) / (1 + k)
    return out


def coin_flip():
    n = n_(2.2); x = np.zeros(n)
    place(x, hp(noise(n_(0.01)), 2500) * 0.9, 0)               # thumb flick
    place(x, metal(n_(2.0), decay=0.45) * 0.6, n_(0.004))      # the ring
    place(x, whoosh(0.5, 400, 1600, 0.6) * 0.5, 0.0)           # up it goes
    return room(x, 0.9, 0.25)


def coin_spin_loop():
    def render(nn):
        t = tt(nn)
        spin = 7.0                                            # flashes per second as the coin turns
        flash = np.abs(np.sin(np.pi * spin * t)) ** 6           # each time the coin's face catches the light
        shimmer = metal(nn, f=2350, decay=100.0, seed=3) * 0.35 * (0.08 + 0.92 * flash)
        air = bp(noise(nn), 700, 2600) * 0.12 * (0.25 + 0.75 * flash)   # the "fwip" of it turning
        mono = shimmer + air
        return np.stack([mono * (0.8 + 0.2 * np.sin(2 * np.pi * 0.5 * t)), mono * (0.8 - 0.2 * np.sin(2 * np.pi * 0.5 * t))], 1)
    return make_loop(2.0, 0.25, render)


def coin_land():
    n = n_(2.0); x = np.zeros(n)
    place(x, lp(noise(n_(0.08)), 600) * env_ad(n_(0.08), 0.001, 0.02) * 0.8, 0)   # hits the stone
    place(x, metal(n_(0.9), decay=0.35, seed=4) * 0.7, 0)
    gap, at, g = 0.16, 0.12, 0.6                              # rattles faster and faster as it settles
    while gap > 0.012 and at < 1.2:
        place(x, metal(n_(0.25), decay=0.06, seed=int(at * 100)) * g, at)
        at += gap; gap *= 0.78; g *= 0.9
    place(x, lp(noise(n_(0.05)), 400) * env_ad(n_(0.05), 0.001, 0.015) * 0.4, at)   # it stops
    return room(x, 1.0, 0.25)


def heartbeat_loop():
    beat = 60 / 64

    def render(nn):
        x = np.zeros(nn)
        for k in range(4):
            place(x, d_kick(0.9, 0.3, 0.16, 75, 38), k * beat)
            place(x, d_kick(0.6, 0.3, 0.13, 68, 36), k * beat + 0.24)
        return stereo(lp(x, 400), 0)
    return make_loop(2 * beat, 0.05, render)


if __name__ == '__main__':
    save('wyrm_laugh', wyrm_laugh(), peak=0.85)
    save('wyrm_meh', wyrm_meh(), peak=0.8)
    save('coin_flip', coin_flip(), peak=0.6)
    save('coin_spin_loop', coin_spin_loop(), kind='loop', rms=0.06)
    save('coin_land', coin_land(), peak=0.65)
    save('heartbeat_loop', heartbeat_loop(), kind='loop', rms=0.12)

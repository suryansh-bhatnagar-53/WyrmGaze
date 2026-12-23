"""Sounds for the final trials (Milestone 4, asset pack v1.6). Run from tools/audio:  python sfx_trials.py  (writes into ./sfx)

  gaze_warning     The Gaze, 1 s before the eyes open: the Wyrm draws a long breath, a hiss and a drone that
                   rise together, cut off sharp at exactly 1.0 s as the eyes open
  gaze_spotted     the hero moved under the open eyes: a short, angry snarl (~0.8 s)
  lights_out       Lights Out, as the maze appears: air rushing in, every torch snuffed with a hiss, a dull thud (~1.2 s)
  drake_step_1..3  a drake's claws on stone, heard in the dark: soft, short and dry (no reverb, ~0.15 s);
                   the game sets their volume and pan
  rune_pickup      a rune stone taken: a bright, glassy two-note chime (~0.5 s)
  gate_unseal      the last rune taken: the stone seal cracks, and a chord rises as it breaks (~1.2 s)
  beam_reveal      Lava Rush: a shaft of light lands on the exit, a shimmering, falling sparkle (~1.5 s)
  hatchlings_bow   The Gaze (v1.7): the hatchlings bow to their ancestor's open eyes, a hushed, falling chirr of
                   small voices over a soft low hum (~0.6 s, once per opening)

Uses the helpers in sfx.py and the Wyrm's voice from sfx_wyrm.py (importing them regenerates nothing)."""
from sfx import *
from sfx_wyrm import formants, throat


def fit(st, dur, fade=0.15):
    """cut a sound (and its reverb tail) to `dur` seconds with a gentle fade, so lengths match the spec"""
    st = st[:n_(dur)].copy()
    f = n_(fade)
    st[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
    return st


def gaze_warning():
    dur = 1.0; n = n_(dur); t = tt(n)
    rise = (t / dur) ** 1.6
    # the drawn breath: noise through the Wyrm's throat, opening up as it rises
    breath = formants(noise(n), 'h') * (0.15 + 1.1 * rise)
    hiss = bp(noise(n), 1800, 6500) * (0.05 + 0.5 * rise ** 2)
    # a low drone that climbs a fifth
    f = 55 * (1.5) ** rise
    drone = formants(throat(f, n, growl=18, depth=0.3, seed=11), 'm') * (0.3 + 0.9 * rise)
    x = breath + hiss + drone * 0.9
    x = np.tanh(x * 1.6) * np.minimum(t / 0.08, 1)
    x[-n_(0.004):] *= np.linspace(1, 0, n_(0.004))            # the sharp cut as the eyes open
    return stereo(x, 0)                                          # dry: the cut must be clean


def gaze_spotted():
    n = n_(1.1); x = np.zeros(n)
    dur = 0.7; nn = n_(dur); t = tt(nn)
    f = 120 * np.where(t < 0.12, (1.35) ** (t / 0.12), 1.35 * (0.7 / 1.35) ** ((t - 0.12) / (dur - 0.12)))
    src = throat(f, nn, growl=46, depth=0.85, seed=21)          # a fast, ragged growl
    voiced = formants(src, 'a', bright=1.4)
    rasp = bp(noise(nn), 900, 4200) * 0.55
    env = np.minimum(t / 0.015, 1) * np.clip((dur - t) / (dur * 0.7), 0, 1) ** 1.2
    place(x, np.tanh((voiced + rasp) * env * 2.6), 0)
    place(x, d_kick(0.8, 0.6, 0.18, 90, 40) * 0.6, 0)          # a jolt in the chest
    place(x, hp(noise(n_(0.25)), 2500) * env_ad(n_(0.25), 0.01, 0.07) * 0.12, 0.62)   # spit of breath
    return room(x, 1.4, 0.3)


def lights_out():
    n = n_(1.5); x = np.zeros(n)
    place(x, whoosh(0.4, 2600, 380, q=0.7) * 2.4, 0.0)         # the air rushes in
    r = np.random.default_rng(31)
    for k in range(6):                                           # torch after torch, snuffed
        at = 0.18 + k * 0.035 + r.uniform(0, 0.02)
        fz = n_(0.5)
        hiss = bp(noise(fz), 2500, 8000) * env_ad(fz, 0.003, 0.11) * (0.45 - 0.04 * k)
        place(x, hiss, at)
        tc = 0.0
        while tc < 0.35:                                         # the wick crackles as it dies
            place(x, hp(noise(n_(0.004)), 3000) * r.uniform(0.1, 0.35) * np.exp(-tc / 0.12), at + tc)
            tc += r.exponential(0.03)
    place(x, d_kick(0.7, 0.3, 0.22, 70, 36) * 0.8, 0.2)          # a dull thud as the dark lands
    place(x, lp(brown(n_(1.0)), 200) * 3 * env_ad(n_(1.0), 0.2, 0.4), 0.2)   # the dark, settling
    return room(x, 1.2, 0.3)


def drake_step(k):
    r = np.random.default_rng(40 + k)
    n = n_(0.16); x = np.zeros(n)
    place(x, lp(noise(n_(0.05)), 260) * env_ad(n_(0.05), 0.003, 0.018) * 0.9, 0.0)     # padded foot
    for j in range(3):                                           # three claw tips touch the stone
        at = 0.006 + j * r.uniform(0.012, 0.022)
        click = bp(noise(n_(0.012)), 2200 + 500 * j, 6500) * env_ad(n_(0.012), 0.0005, 0.003)
        place(x, click * r.uniform(0.35, 0.6), at)
    return stereo(x, 0)                                          # dry and centred: the game pans it


def rune_pickup():
    x = jingle([(0, 88, 1.0), (1, 95, 2.0), (1, 100, 2.0)], 0.075, inst='glass', gain=0.8)
    sparkle = np.zeros(n_(0.6)); r = np.random.default_rng(51)
    for k in range(10):
        at = 0.06 + k * 0.035
        place(sparkle, sine(np.full(n_(0.05), r.uniform(4200, 7200))) * env_ad(n_(0.05), 0.001, 0.015) * 0.08, at)
    return room(mix(x[:n_(0.9)], sparkle), 0.9, 0.3)


def gate_unseal():
    n = n_(1.7); x = np.zeros(n); r = np.random.default_rng(61)
    at = 0.0
    for k in range(7):                                           # the stone seal cracks, faster and faster
        crack = bp(noise(n_(0.05)), 700, 5000) * env_ad(n_(0.05), 0.0005, 0.012) * (0.5 + 0.08 * k)
        place(x, crack, at)
        place(x, pop(f=r.uniform(90, 140), dur=0.08) * 0.35, at)
        at += 0.09 * (0.8 ** k)
    place(x, d_kick(0.8, 0.5, 0.3, 80, 38) * 0.6, 0.34)          # it breaks
    chord = np.zeros(n_(1.4))
    for m, d0 in ((57, 0.0), (64, 0.05), (69, 0.1), (73, 0.15), (76, 0.2)):   # A major, rising in
        place(chord, inst_pad(m, 0.9 - d0, 0.55, a=0.25, r=0.4, cutoff=2400), d0)
    place(chord, inst_glass(88, 0.6, 0.5), 0.45)
    place(x, chord * 0.8, 0.3)
    return room(x, 1.3, 0.35)


def beam_reveal():
    n = n_(2.2); x = np.zeros(n)
    notes = [100, 98, 95, 93, 91, 88, 86, 83, 81, 79, 76]       # a falling run of light
    for k, m in enumerate(notes):
        place(x, inst_bell(m, 0.5, 0.5 - 0.025 * k), 0.04 + k * 0.085)
    air = whoosh(1.2, 7500, 1600, q=0.6) * 0.35                  # the shaft of light coming down
    place(x, air, 0.0)
    shimmer = sine(np.full(n_(1.3), 2093.0)) * (0.5 + 0.5 * np.sin(2 * np.pi * 11 * tt(n_(1.3)))) * env_ad(n_(1.3), 0.3, 0.5) * 0.07
    place(x, shimmer, 0.2)
    place(x, lp(brown(n_(1.0)), 150) * 2.0 * env_ad(n_(1.0), 0.4, 0.3), 0.7)   # it lands on the exit
    return room(x, 1.6, 0.4)


def hatchlings_bow():
    n = n_(1.0); x = np.zeros(n); r = np.random.default_rng(71)
    for k in range(4):                                           # four small voices, falling as they bow
        at = 0.02 + k * 0.045 + r.uniform(0, 0.02)
        nn = n_(0.32); t = tt(nn)
        f = r.uniform(330, 430) * (0.72 ** (t / 0.32))
        v = formants(throat(f, nn, growl=r.uniform(24, 34), depth=0.6, seed=72 + k), 'e', bright=0.8)
        place(x, v * env_ad(nn, 0.015, 0.12) * 0.35, at)
    hum_n = n_(0.6)
    hum = formants(throat(np.full(hum_n, 82.0), hum_n, growl=0, depth=0, seed=80), 'm') * env_ad(hum_n, 0.08, 0.22)
    place(x, hum * 0.5, 0.0)
    place(x, bp(noise(n_(0.5)), 400, 1600) * env_ad(n_(0.5), 0.05, 0.15) * 0.12, 0.05)    # a hush of breath
    return room(x, 0.9, 0.3)


if __name__ == '__main__':
    save('gaze_warning', gaze_warning(), peak=0.7)
    save('gaze_spotted', fit(gaze_spotted(), 0.85), peak=0.85)
    save('lights_out', fit(lights_out(), 1.25), peak=0.75)
    for k in range(3):
        save(f'drake_step_{k + 1}', drake_step(k), peak=0.6)
    save('rune_pickup', fit(rune_pickup(), 0.6, 0.2), peak=0.6)
    save('gate_unseal', fit(gate_unseal(), 1.3, 0.3), peak=0.75)
    save('beam_reveal', fit(beam_reveal(), 1.6, 0.35), peak=0.6)
    save('hatchlings_bow', fit(hatchlings_bow(), 0.65, 0.15), peak=0.55)

"""Small numpy/scipy synth: band-limited oscillators, instruments, drums, effects."""
import numpy as np
from scipy.signal import lfilter, butter, sosfilt

SR = 44100
RNG = np.random.default_rng(1234)

def hz(m): return 440.0 * 2 ** ((m - 69) / 12.0)
def n_(sec): return max(1, int(sec * SR))
def tt(n): return np.arange(n) / SR

# ------------------------------------------------------------ envelopes
def adsr(n, a=0.005, d=0.1, s=0.7, r=0.08, hold=None):
    """hold = seconds the key is held (defaults to n minus release)"""
    hold_n = n_(hold) if hold is not None else max(1, n - n_(r))
    env = np.zeros(n)
    A, D = n_(a), n_(d)
    i = np.arange(n)
    env = np.where(i < A, i / A, s + (1 - s) * np.exp(-(i - A) / max(1, D) * 3))
    rel = i >= hold_n
    if rel.any():
        lvl = env[min(hold_n, n - 1)]
        env[rel] = lvl * np.exp(-(i[rel] - hold_n) / max(1, n_(r)) * 4)
    return env

def perc(n, decay=0.2, a=0.002):
    i = np.arange(n); A = n_(a)
    return np.where(i < A, i / A, np.exp(-(i - A) / SR / decay))

# ------------------------------------------------------------ oscillators
def _phase(f):
    dt = f / SR
    ph = np.cumsum(dt) % 1.0
    return ph, dt

def _blep(t, dt):
    r = np.zeros_like(t)
    m = t < dt
    x = t[m] / dt[m]; r[m] = x + x - x * x - 1
    m = t > 1 - dt
    x = (t[m] - 1) / dt[m]; r[m] = x * x + x + x + 1
    return r

def freq_curve(f0, n, vib_rate=0, vib_depth=0, vib_delay=0.15, glide_from=None, glide_t=0.04, bend=None):
    f = np.full(n, float(f0))
    t = tt(n)
    if glide_from:
        g = np.clip(t / glide_t, 0, 1)
        f = glide_from * (f0 / glide_from) ** g
    if bend is not None:   # semitones over the note (pitch drop / rise)
        f = f * 2 ** (bend * t / max(t[-1], 1e-6) / 12)
    if vib_depth:
        ramp = np.clip((t - vib_delay) / 0.2, 0, 1)
        f = f * 2 ** (vib_depth / 12 * ramp * np.sin(2 * np.pi * vib_rate * t))
    return f

def saw(f):
    t, dt = _phase(f); return 2 * t - 1 - _blep(t, dt)

def pulse(f, duty=0.5):
    t, dt = _phase(f)
    s1 = 2 * t - 1 - _blep(t, dt)
    t2 = (t + duty) % 1.0
    s2 = 2 * t2 - 1 - _blep(t2, dt)
    out = s1 - s2
    return out - out.mean()

def tri(f, steps=0):
    t, _ = _phase(f)
    x = 2 * np.abs(2 * t - 1) - 1
    if steps: x = np.round(x * steps) / steps
    return x

def sine(f):
    t, _ = _phase(f); return np.sin(2 * np.pi * t)

def noise(n): return RNG.uniform(-1, 1, n)

# ------------------------------------------------------------ filters
def lp(x, fc, order=2):
    fc = min(fc, SR * 0.45); sos = butter(order, fc, 'low', fs=SR, output='sos'); return sosfilt(sos, x)
def hp(x, fc, order=2):
    sos = butter(order, fc, 'high', fs=SR, output='sos'); return sosfilt(sos, x)
def bp(x, lo, hi, order=2):
    sos = butter(order, [lo, min(hi, SR * 0.45)], 'band', fs=SR, output='sos'); return sosfilt(sos, x)

def sweep_lp(x, f_start, f_end, steps=24):
    """piecewise time-varying low-pass (for filter sweeps)"""
    out = np.zeros_like(x); seg = int(np.ceil(len(x) / steps))
    zi = None
    for i in range(steps):
        fc = f_start * (f_end / f_start) ** (i / max(1, steps - 1))
        sos = butter(2, min(fc, SR * 0.45), 'low', fs=SR, output='sos')
        if zi is None: zi = np.zeros((sos.shape[0], 2))
        out[i * seg:(i + 1) * seg], zi = sosfilt(sos, x[i * seg:(i + 1) * seg], zi=zi)
    return out

# ------------------------------------------------------------ instruments (mono, length n samples)
def inst_pulse(m, dur, vel=1.0, duty=0.25, a=0.004, d=0.12, s=0.6, r=0.06, vib=(5.5, 0.18), drive=0, cutoff=None, glide=None, tail=0.25):
    n = n_(dur + tail)
    f = freq_curve(hz(m), n, vib_rate=vib[0], vib_depth=vib[1], glide_from=hz(glide) if glide else None)
    x = pulse(f, duty)
    if drive: x = np.tanh(x * drive) / np.tanh(drive)
    if cutoff: x = lp(x, cutoff)
    return x * adsr(n, a, d, s, r, hold=dur) * vel

def inst_saw_lead(m, dur, vel=1.0, cutoff=3000, drive=1.5, vib=(5.5, 0.2), tail=0.25, **k):
    n = n_(dur + tail)
    f = freq_curve(hz(m), n, vib_rate=vib[0], vib_depth=vib[1])
    x = saw(f) * 0.6 + saw(f * 1.004) * 0.4
    x = np.tanh(x * drive)
    x = lp(x, cutoff)
    return x * adsr(n, 0.005, 0.15, 0.65, 0.08, hold=dur) * vel

def inst_tri(m, dur, vel=1.0, steps=7.5, s=0.9, r=0.05, tail=0.12, **k):
    n = n_(dur + tail)
    x = tri(np.full(n, hz(m)), steps)
    return x * adsr(n, 0.002, 0.08, s, r, hold=dur) * vel

def inst_sub(m, dur, vel=1.0, slide=None, tail=0.15, drive=1.2, **k):
    n = n_(dur + tail)
    f = freq_curve(hz(m), n, glide_from=hz(slide) if slide else None, glide_t=0.08)
    x = sine(f) + 0.25 * sine(f * 2) + 0.08 * sine(f * 3)
    x = np.tanh(x * drive) / np.tanh(drive)
    return x * adsr(n, 0.004, 0.2, 0.75, 0.08, hold=dur) * vel

def inst_pluck_bass(m, dur, vel=1.0, tail=0.1, **k):
    n = n_(min(dur, 0.5) + tail)
    f = np.full(n, hz(m))
    x = sine(f) + 0.5 * tri(f) + 0.2 * sine(f * 2)
    return lp(x, 900) * perc(n, 0.18) * vel

def inst_fm(m, dur, vel=1.0, ratio=3.5, index=3.0, idecay=0.4, decay=1.2, a=0.002, tail=1.5, detune=0, **k):
    n = n_(dur + tail)
    t = tt(n); fc = hz(m)
    I = index * np.exp(-t / idecay)
    mod = np.sin(2 * np.pi * fc * ratio * t) * I
    x = np.sin(2 * np.pi * fc * t + mod)
    if detune: x = 0.5 * x + 0.5 * np.sin(2 * np.pi * fc * (1 + detune) * t + mod)
    env = perc(n, decay, a)
    rel = t > dur + 0.05
    env[rel] *= np.exp(-(t[rel] - dur - 0.05) / 0.25)
    return x * env * vel

def inst_marimba(m, dur, vel=1.0, tail=0.6, **k):
    n = n_(0.6 + tail * 0)
    t = tt(n); fc = hz(m)
    x = np.sin(2 * np.pi * fc * t + 1.2 * np.exp(-t / 0.03) * np.sin(2 * np.pi * fc * 4 * t))
    x += 0.35 * np.sin(2 * np.pi * fc * 3.98 * t) * np.exp(-t / 0.05)
    click = hp(noise(n), 2000) * np.exp(-t / 0.004) * 0.3
    return (x * np.exp(-t / 0.22) + click) * vel

def ks(m, dur, vel=1.0, bright=0.5, decay=0.996, tail=0.4, **k):
    n = n_(dur + tail)
    N = max(2, int(round(SR / hz(m))))
    exc = np.zeros(n); burst = noise(N)
    burst = lp(burst, 1500 + bright * 7000)
    exc[:N] = burst
    a = np.zeros(N + 2); a[0] = 1; a[N] = -0.5 * decay; a[N + 1] = -0.5 * decay
    y = lfilter([1.0], a, exc)
    env = np.ones(n); t = tt(n)
    rel = t > dur
    env[rel] = np.exp(-(t[rel] - dur) / 0.06)
    return y * env * vel * 0.9

def inst_organ(m, dur, vel=1.0, bars=(1, 0.6, 0.35, 0.3, 0.15, 0.12), tail=0.3, **k):
    n = n_(dur + tail); t = tt(n); f0 = hz(m)
    x = np.zeros(n)
    for h, a_ in zip((1, 2, 3, 4, 6, 8), bars):
        x += a_ * np.sin(2 * np.pi * f0 * h * t)
    x *= 1 + 0.12 * np.sin(2 * np.pi * 5.8 * t)  # leslie-ish
    return x / sum(bars) * adsr(n, 0.02, 0.1, 0.9, 0.15, hold=dur) * vel

def inst_pad(m, dur, vel=1.0, cutoff=1400, a=0.4, r=0.8, voices=3, det=0.007, tail=1.2, lfo=0.0, **k):
    n = n_(dur + tail); f0 = hz(m)
    x = np.zeros(n)
    for i in range(voices):
        d = (i - (voices - 1) / 2) * det
        x += saw(np.full(n, f0 * (1 + d)))
    x /= voices
    if lfo:
        x = sweep_lp(x, cutoff * (1 - lfo), cutoff * (1 + lfo), 16)
    else:
        x = lp(x, cutoff)
    return x * adsr(n, a, 0.3, 0.85, r, hold=dur) * vel

def inst_choir(m, dur, vel=1.0, vowel='ah', tail=1.0, **k):
    n = n_(dur + tail); f = freq_curve(hz(m), n, 5.0, 0.15, 0.2)
    src = saw(f) * 0.5 + saw(f * 1.006) * 0.5
    F = {'ah': (700, 1220, 2600), 'oo': (300, 870, 2240), 'eh': (530, 1840, 2480)}[vowel]
    x = bp(src, F[0] * 0.8, F[0] * 1.25) + 0.6 * bp(src, F[1] * 0.85, F[1] * 1.15) + 0.25 * bp(src, F[2] * 0.9, F[2] * 1.1)
    return x * adsr(n, 0.35, 0.3, 0.9, 0.6, hold=dur) * vel * 1.6

def inst_bell(m, dur, vel=1.0, **k):
    return inst_fm(m, dur, vel, ratio=3.5, index=2.2, idecay=0.5, decay=1.4, tail=2.0)

def inst_glass(m, dur, vel=1.0, **k):
    return inst_fm(m, dur, vel, ratio=7.0, index=1.4, idecay=0.25, decay=1.8, tail=2.2, detune=0.003)

def inst_epiano(m, dur, vel=1.0, **k):
    return inst_fm(m, dur, vel, ratio=1.0, index=1.6, idecay=0.35, decay=0.9, tail=0.8)

# ------------------------------------------------------------ drums (mono)
def d_kick(vel=1.0, punch=1.0, decay=0.28, f0=150, f1=45):
    n = n_(decay * 2); t = tt(n)
    f = f1 + (f0 - f1) * np.exp(-t / 0.03)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / decay * 1.5)
    x += 0.4 * punch * hp(noise(n), 1500) * np.exp(-t / 0.003)
    return np.tanh(x * 1.6) * vel

def d_snare(vel=1.0, decay=0.14, tone=190, bright=6000):
    n = n_(0.4); t = tt(n)
    x = bp(noise(n), 900, bright) * np.exp(-t / decay)
    x += 0.5 * np.sin(2 * np.pi * tone * t) * np.exp(-t / 0.05)
    return x * vel * 1.2

def d_hat(vel=1.0, decay=0.035, open_=False):
    n = n_(0.5 if open_ else 0.12); t = tt(n)
    x = hp(noise(n), 7000) * np.exp(-t / (0.22 if open_ else decay))
    return x * vel * 0.7

def d_shaker(vel=1.0):
    n = n_(0.12); t = tt(n)
    env = np.minimum(t / 0.012, 1) * np.exp(-t / 0.045)
    return bp(noise(n), 4000, 12000) * env * vel * 0.8

def d_rim(vel=1.0, f=820):
    n = n_(0.08); t = tt(n)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t / 0.018) + 0.4 * hp(noise(n), 3000) * np.exp(-t / 0.004)) * vel

def d_wood(vel=1.0, f=1250):
    n = n_(0.1); t = tt(n)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t / 0.03) + 0.3 * np.sin(2 * np.pi * f * 2.7 * t) * np.exp(-t / 0.01)) * vel

def d_taiko(vel=1.0, f0=110, decay=0.5):
    n = n_(1.2); t = tt(n)
    f = 55 + (f0 - 55) * np.exp(-t / 0.06)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / decay)
    x += 0.5 * lp(noise(n), 800) * np.exp(-t / 0.05)
    return np.tanh(x * 1.4) * vel

def d_tom(vel=1.0, f0=180):
    n = n_(0.5); t = tt(n)
    f = f0 * (0.7 + 0.3 * np.exp(-t / 0.08))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.18) * vel

def d_anvil(vel=1.0, f=1180):
    n = n_(0.9); t = tt(n)
    x = np.sin(2 * np.pi * f * t + 2.0 * np.exp(-t / 0.05) * np.sin(2 * np.pi * f * 1.414 * t))
    x += 0.5 * np.sin(2 * np.pi * f * 2.756 * t) * np.exp(-t / 0.12)
    x += 0.3 * hp(noise(n), 3000) * np.exp(-t / 0.006)
    return x * np.exp(-t / 0.28) * vel * 0.7

def d_rattle(vel=1.0):
    n = n_(0.25); out = np.zeros(n)
    for i in range(5):
        o = n_(0.018 * i + RNG.uniform(0, 0.006)); k = d_wood(0.6 * (1 - i * 0.15), f=RNG.uniform(1500, 2400))
        out[o:o + len(k)] += k[:n - o]
    return out * vel

def d_crash(vel=1.0):
    n = n_(1.6); t = tt(n)
    return hp(noise(n), 4000) * np.exp(-t / 0.5) * vel * 0.5

DRUMS = {'kick': d_kick, 'snare': d_snare, 'hat': d_hat, 'ohat': lambda v=1: d_hat(v, open_=True), 'shaker': d_shaker,
         'rim': d_rim, 'wood': d_wood, 'taiko': d_taiko, 'tom': d_tom, 'anvil': d_anvil, 'rattle': d_rattle, 'crash': d_crash,
         'tomlo': lambda v=1: d_tom(v, 120), 'taikohi': lambda v=1: d_taiko(v, 170, 0.3)}

# ------------------------------------------------------------ effects (stereo arrays shape (n,2))
def comb(x, d, g, damp=0.2):
    y = np.zeros_like(x); n = len(x)
    for s_ in range(0, n, d):
        e = min(n, s_ + d)
        y[s_:e] = x[s_:e] + (g * y[s_ - d:e - d] if s_ >= d else 0)
    return lp(y, 6000 * (1 - damp) + 800, 1)

def allpass(x, d, g=0.5):
    y = np.zeros_like(x); n = len(x)
    for s_ in range(0, n, d):
        e = min(n, s_ + d)
        y[s_:e] = -g * x[s_:e] + ((x[s_ - d:e - d] + g * y[s_ - d:e - d]) if s_ >= d else 0)
    return y

def reverb(st, size=1.0, damp=0.3, mix=1.0):
    out = np.zeros_like(st)
    combs = [1116, 1188, 1277, 1356, 1422, 1491]
    for ch in range(2):
        x = st[:, ch]
        y = sum(comb(x, int((c + 23 * ch) * size), 0.82, damp) for c in combs) / len(combs)
        for d in (556, 441, 341, 225):
            y = allpass(y, int(d * size) + 7 * ch, 0.5)
        out[:, ch] = y
    return out * mix

def delay(st, sec, fb=0.4, pingpong=True, tone=3500):
    d = n_(sec); out = np.zeros_like(st); n = len(st)
    for ch in range(2):
        x = st[:, ch]; y = np.zeros(n)
        for s_ in range(d, n, d):
            e = min(n, s_ + d)
            y[s_:e] = x[s_ - d:e - d] + fb * y[s_ - d:e - d]
        out[:, ch] = lp(y, tone, 1)
    if pingpong: out = out[:, ::-1] * np.array([1.0, 0.8])
    return out

def pan2(x, p):
    """p in [-1, 1] equal-power"""
    th = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(th), x * np.sin(th)], 1)

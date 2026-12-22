"""WyrmGaze SFX + ambience generator."""
import os, subprocess, wave
import numpy as np
from scipy.signal import lfilter
from synth import *

OUT = 'sfx'; os.makedirs(OUT, exist_ok=True)
R = np.random.default_rng(42)

# ------------------------------------------------------------ helpers
def chirp(f0, f1, dur, shape='sine', curve='exp'):
    n = n_(dur)
    f = f0 * (f1 / f0) ** (np.arange(n) / n) if curve == 'exp' else np.linspace(f0, f1, n)
    return {'sine': sine, 'saw': saw, 'tri': lambda f: tri(f), 'sq': lambda f: pulse(f, 0.5)}[shape](f)

def pink(n):
    b = [0.049922035, -0.095993537, 0.050612699, -0.004408786]; a = [1, -2.494956002, 2.017265875, -0.522189400]
    return lfilter(b, a, R.uniform(-1, 1, n)) * 3.5

def brown(n):
    return lfilter([1.0], [1, -0.995], R.uniform(-1, 1, n)) * 0.08

def env_ad(n, a, d):
    t = tt(n); return np.minimum(t / max(a, 1e-4), 1) * np.exp(-np.maximum(t - a, 0) / d)

def place(buf, x, at, gain=1.0):
    s = n_(at) if isinstance(at, float) else at
    if s >= len(buf): return
    e = min(len(buf), s + len(x)); buf[s:e] += x[:e - s] * gain

def lfo(n, rate, depth=1.0, phase=0.0):
    return 1 + depth * np.sin(2 * np.pi * rate * tt(n) + phase)

def smooth_rand(n, rate, seed=None):
    """slow random modulation 0..1"""
    r = np.random.default_rng(seed)
    k = max(2, int(n / SR * rate) + 2)
    pts = r.uniform(0, 1, k)
    return np.interp(np.arange(n), np.linspace(0, n, k), pts)

def room(mono, size=0.5, wet=0.25):
    st = np.stack([mono, mono], 1)
    return st * (1 - wet * 0.5) + reverb(st, size, 0.4) * wet

def stereo(x, p=0.0): return pan2(x, p)

def save(name, st, kind='sfx', peak=0.89, rms=None):
    if st.ndim == 1: st = np.stack([st, st], 1)
    st = st - st.mean(0)
    if rms:
        st = st * (rms / max(1e-9, np.sqrt((st ** 2).mean())))
        pk = np.abs(st).max()
        if pk > 0.95: st *= 0.95 / pk
    else:
        st = st * (peak / max(1e-9, np.abs(st).max()))
    # trim trailing silence + tiny fades to avoid clicks (not for loops)
    if kind != 'loop':
        lvl = np.abs(st).max(1); idx = np.where(lvl > 10 ** (-58 / 20))[0]
        if len(idx): st = st[:min(len(st), idx[-1] + n_(0.05))]
        f = min(len(st) // 4, n_(0.004)); st[:f] *= np.linspace(0, 1, f)[:, None]
        f2 = min(len(st) // 4, n_(0.02)); st[-f2:] *= np.linspace(1, 0, f2)[:, None]
    path = f"{OUT}/{name}"
    pcm = (np.clip(st, -1, 1) * 32767).astype(np.int16)
    with wave.open(path + '.wav', 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', path + '.wav', '-c:a', 'libvorbis', '-q:a', '5', path + '.ogg'], check=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', path + '.wav', '-b:a', '160k', path + '.mp3'], check=True)
    print(name, f"{len(st) / SR:.2f}s")

def make_loop(L, X, render):
    """render(n) -> stereo buffer of n samples; returns seamless loop of L seconds (X = crossfade secs)"""
    nL, nX = n_(L), n_(X)
    A = render(nL + nX)
    out = A[:nL].copy()
    fi = np.sqrt(np.linspace(0, 1, nX))[:, None]; fo = np.sqrt(np.linspace(1, 0, nX))[:, None]
    out[:nX] = A[:nX] * fi + A[nL:nL + nX] * fo
    return out

# ------------------------------------------------------------ footsteps
def step(surface, v):
    r = np.random.default_rng(100 + v * 7 + hash(surface) % 97)
    n = n_(0.35); t = tt(n); x = np.zeros(n)
    if surface == 'stone':
        x += bp(noise(n), 350 + r.uniform(-60, 60), 3200) * env_ad(n, 0.002, 0.022)
        x += 0.8 * sine(np.full(n, 95 + r.uniform(-10, 10))) * env_ad(n, 0.002, 0.03)
        for _ in range(r.integers(3, 6)):
            place(x, hp(noise(n_(0.006)), 2500) * 0.35, float(r.uniform(0.01, 0.05)))
    elif surface == 'sand':
        g = (r.uniform(0, 1, n) < 0.25) * 1.0
        x += lp(noise(n) * (0.4 + g), 2600) * env_ad(n, 0.012, 0.055)
        x += 0.5 * sine(np.full(n, 80)) * env_ad(n, 0.003, 0.03)
    elif surface == 'dirt':
        x += lp(noise(n), 1300) * env_ad(n, 0.004, 0.045)
        x += 1.0 * sine(np.full(n, 72 + r.uniform(-8, 8))) * env_ad(n, 0.002, 0.045)
        for _ in range(r.integers(1, 4)):
            place(x, bp(noise(n_(0.008)), 1500, 5000) * 0.3, float(r.uniform(0.015, 0.07)))
    elif surface == 'water':
        x += bp(noise(n), 450, 5500) * env_ad(n, 0.006, 0.11) * 0.9
        for _ in range(r.integers(2, 4)):
            f0 = r.uniform(380, 650); b = chirp(f0, f0 * r.uniform(1.6, 2.4), 0.05) * env_ad(n_(0.05), 0.003, 0.02)
            place(x, b * 0.35, float(r.uniform(0.04, 0.16)))
        x += 0.4 * sine(np.full(n, 85)) * env_ad(n, 0.003, 0.04)
    elif surface == 'obsidian':
        x += hp(noise(n), 2800) * env_ad(n, 0.001, 0.015) * 0.8
        place(x, 0.25 * inst_fm(84 + int(r.integers(-3, 4)), 0.02, ratio=2.76, index=1.5, idecay=0.02, decay=0.06, tail=0.25), 0)
        x += 0.7 * sine(np.full(n, 90)) * env_ad(n, 0.002, 0.028)
        for _ in range(r.integers(3, 7)):
            place(x, hp(noise(n_(0.004)), 4000) * 0.4, float(r.uniform(0.005, 0.06)))
    elif surface == 'tile':
        x += bp(noise(n), 900, 4500) * env_ad(n, 0.001, 0.012)
        x += 0.35 * sine(np.full(n, 1180 + r.uniform(-60, 60))) * env_ad(n, 0.001, 0.05)
        x += 0.8 * sine(np.full(n, 110)) * env_ad(n, 0.002, 0.03)
    return room(x * r.uniform(0.85, 1.0), 0.35, 0.18)

# ------------------------------------------------------------ creature / event building blocks
def roar(dur=2.2, f0=75, f1=42, grit=1.0, bright=1.0):
    n = n_(dur); t = tt(n)
    f = f0 * (f1 / f0) ** (t / dur) * (1 + 0.04 * np.sin(2 * np.pi * 7 * t))
    src = saw(f) * (1 + 0.6 * np.sin(2 * np.pi * 28 * t))   # growl AM
    nz = noise(n)
    body = 0.0
    for fc, bw, g in ((380, 260, 1.0), (900, 400, 0.6 * bright), (2400, 900, 0.25 * bright)):
        body = body + g * bp(src * 0.6 + nz * 0.5 * grit, fc - bw / 2, fc + bw / 2)
    env = np.minimum(t / 0.12, 1) * np.clip((dur - t) / (dur * 0.55), 0, 1) ** 1.2
    return np.tanh(body * env * 2.2)

def whoosh(dur, f0, f1, q=0.5):
    n = n_(dur); out = np.zeros(n); seg = 24; L = n // seg
    src = noise(n)
    for i in range(seg):
        fc = f0 * (f1 / f0) ** (i / (seg - 1))
        out[i * L:(i + 1) * L] = bp(src[i * L:(i + 1) * L + 200], fc * (1 - q / 2), fc * (1 + q / 2))[:L] if i < seg - 1 else 0
    t = tt(n); return out * np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.5

def mix(*xs):
    n = max(len(x) for x in xs); out = np.zeros(n)
    for x in xs: out[:len(x)] += x
    return out

def pop(f=120, dur=0.12):
    n = n_(dur); t = tt(n)
    return sine(f * (1 + 1.5 * np.exp(-t / 0.01))) * env_ad(n, 0.002, dur / 3)

def jingle(notes, step, inst='pulse', gain=1.0, **kw):
    """notes: list of (beat, midi, beats)"""
    tot = max(b + d for b, m, d in notes) * step + 2.5
    out = np.zeros(n_(tot))
    f = {'pulse': inst_pulse, 'bell': inst_bell, 'saw': inst_saw_lead, 'organ': inst_organ, 'tri': inst_tri, 'glass': inst_glass}[inst]
    for b, m, d in notes:
        place(out, f(m, d * step, 1.0, **kw), b * step, gain)
    return out

# ============================================================ BUILD
if __name__ == '__main__':
    # ---------------- footsteps: 6 surfaces x 3 variations
    for s in ('stone', 'sand', 'dirt', 'water', 'obsidian', 'tile'):
        for v in range(1, 4):
            save(f"step_{s}_{v}", step(s, v), peak=0.7)

    # ---------------- wall bump
    n = n_(0.3); x = sine(np.full(n, 70)) * env_ad(n, 0.002, 0.06) + lp(noise(n), 600) * env_ad(n, 0.002, 0.03)
    save('wall_bump', room(x, 0.4, 0.2), peak=0.6)

    # ---------------- ambience loops (40 s, seamless)
    def amb_mossy(N):
        out = np.zeros((N, 2)); t = tt(N)
        for ch in range(2):
            w = lp(pink(N), 520) * (0.35 + 0.65 * smooth_rand(N, 0.15, 10 + ch))
            out[:, ch] += w * 0.5
        dr = np.zeros(N)
        for _ in range(26): place(dr, ks(R.integers(84, 96), 0.05, 0.5, bright=0.9, tail=0.3), int(R.uniform(0, N - SR)))
        out += reverb(stereo(dr, 0.2), 1.4, 0.3) * 0.9 + stereo(dr, 0.2) * 0.25
        cr = np.zeros(N)
        for k in range(14):
            at = int(R.uniform(0, N - SR)); f = R.uniform(4200, 5200)
            for j in range(R.integers(4, 9)):
                place(cr, sine(np.full(n_(0.025), f)) * env_ad(n_(0.025), 0.003, 0.008), at + j * n_(0.045))
        out += stereo(cr, R.uniform(-0.8, 0.8)) * 0.05
        return out
    def amb_fungal(N):
        out = np.zeros((N, 2)); t = tt(N)
        hum = (sine(np.full(N, 55.0)) + 0.6 * sine(np.full(N, 82.6)) + 0.3 * sine(np.full(N, 110.4))) * (0.7 + 0.3 * np.sin(2 * np.pi * 0.11 * t))
        out += stereo(hum, 0) * 0.12
        for ch in range(2): out[:, ch] += lp(pink(N), 300) * 0.25
        p = np.zeros(N)
        for _ in range(30): place(p, lp(noise(n_(0.25)), 900) * env_ad(n_(0.25), 0.03, 0.06) + 0.4 * pop(R.uniform(180, 320), 0.08)[:n_(0.25)] if False else lp(noise(n_(0.25)), 900) * env_ad(n_(0.25), 0.03, 0.06), int(R.uniform(0, N - SR)))
        out += stereo(p, -0.3) * 0.35
        bub = np.zeros(N)
        for _ in range(40): place(bub, pop(R.uniform(250, 600), 0.07), int(R.uniform(0, N - SR)))
        out += stereo(bub, 0.3) * 0.12
        ch_ = np.zeros(N)
        for _ in range(9): place(ch_, inst_glass(R.choice([88, 91, 93, 95, 96, 100]), 0.1, 0.6), int(R.uniform(0, N - 3 * SR)))
        out += reverb(stereo(ch_, 0.1), 1.5, 0.3) * 0.7
        return out
    def amb_bones(N):
        out = np.zeros((N, 2)); t = tt(N)
        for ch in range(2):
            src = pink(N); m = smooth_rand(N, 0.12, 30 + ch)
            howl = sweep_lp(bp(src, 250, 900), 400, 700, 32) * (0.25 + 0.75 * m)
            out[:, ch] += howl * 0.7
        rt = np.zeros(N)
        for _ in range(9): place(rt, d_rattle(1.0), int(R.uniform(0, N - SR)))
        out += reverb(stereo(rt, 0.4), 1.3, 0.3) * 0.6 + stereo(rt, 0.4) * 0.15
        cr = np.zeros(N)
        for _ in range(3):
            L_ = n_(1.4); f = 90 * (1 + 0.3 * smooth_rand(L_, 6, int(R.integers(0, 99))))
            place(cr, bp(saw(f), 300, 1800) * np.sin(np.pi * np.arange(L_) / L_) ** 2, int(R.uniform(0, N - 2 * SR)))
        out += stereo(cr, -0.5) * 0.12
        return out
    def amb_crystal(N):
        out = np.zeros((N, 2)); t = tt(N)
        for i, f in enumerate((220, 277.2, 329.6, 440, 554.4)):
            out += stereo(sine(np.full(N, f * (1 + 0.002 * i))) * (0.5 + 0.5 * np.sin(2 * np.pi * (0.05 + 0.03 * i) * t + i)), (i - 2) / 3) * 0.035
        tg = np.zeros(N)
        for _ in range(22): place(tg, inst_glass(int(R.choice([90, 93, 95, 97, 100, 102, 105])), 0.1, R.uniform(0.3, 0.8)), int(R.uniform(0, N - 3 * SR)))
        out += reverb(stereo(tg, 0), 1.6, 0.25) * 0.8 + stereo(tg, 0) * 0.15
        for ch in range(2): out[:, ch] += hp(noise(N), 9000) * 0.012 * smooth_rand(N, 0.2, 40 + ch)
        return out
    def amb_flooded(N):
        out = np.zeros((N, 2))
        for ch in range(2):
            src = noise(N); m = 0.6 + 0.4 * smooth_rand(N, 3.0, 50 + ch)
            out[:, ch] += bp(src, 300, 2600) * m * 0.22 + lp(pink(N), 200) * 0.2
        dr = np.zeros(N)
        for _ in range(55): place(dr, ks(int(R.integers(82, 98)), 0.04, R.uniform(0.4, 1.0), bright=0.95, tail=0.25), int(R.uniform(0, N - SR)))
        out += reverb(stereo(dr, 0), 1.6, 0.3) * 1.0 + stereo(dr, 0) * 0.2
        bu = np.zeros(N)
        for _ in range(12):
            at = int(R.uniform(0, N - SR))
            for j in range(R.integers(3, 7)):
                f0 = R.uniform(300, 700); place(bu, chirp(f0, f0 * 2, 0.04) * env_ad(n_(0.04), 0.003, 0.015), at + j * n_(R.uniform(0.04, 0.12)))
        out += stereo(bu, 0.4) * 0.12
        return out
    def amb_mines(N):
        out = np.zeros((N, 2))
        for ch in range(2): out[:, ch] += lp(pink(N), 400) * 0.3 * (0.6 + 0.4 * smooth_rand(N, 0.1, 60 + ch))
        cl = np.zeros(N)
        at = 0.5
        while at < N / SR - 2:
            for j in range(R.integers(2, 5)):
                place(cl, d_anvil(R.uniform(0.3, 0.7), f=R.uniform(1500, 2600)), at + j * 0.55)
            at += R.uniform(5, 10)
        out += reverb(stereo(lp(cl, 3000), -0.5), 1.5, 0.3) * 0.7 + stereo(lp(cl, 2000), -0.5) * 0.05
        cart = np.zeros(N); at = int(R.uniform(10, 14) * SR); L_ = n_(5)
        rum = lp(noise(L_), 180) * np.sin(np.pi * np.arange(L_) / L_) ** 2
        for k in range(14): place(rum, d_rim(0.5, 420) * 1.0, int(k * L_ / 14))
        place(cart, rum, at)
        out += stereo(cart, 0.5) * 0.5 + reverb(stereo(cart, 0.5), 1.3, 0.4) * 0.3
        cr = np.zeros(N)
        for _ in range(4):
            L_ = n_(1.0); f = 70 * (1 + 0.4 * smooth_rand(L_, 8, int(R.integers(0, 99))))
            place(cr, bp(saw(f), 250, 1500) * np.sin(np.pi * np.arange(L_) / L_) ** 2, int(R.uniform(0, N - 2 * SR)))
        out += stereo(cr, 0.3) * 0.12
        return out
    def amb_forge(N):
        out = np.zeros((N, 2))
        for ch in range(2): out[:, ch] += lp(brown(N), 120) * 2.2 + lp(pink(N), 600) * 0.12
        bub = np.zeros(N)
        for _ in range(140): place(bub, pop(R.uniform(55, 150), R.uniform(0.08, 0.2)), int(R.uniform(0, N - SR)), R.uniform(0.3, 1.0))
        out += stereo(lp(bub, 500), -0.2) * 0.55
        cr = np.zeros(N)
        for _ in range(900): place(cr, hp(noise(n_(0.003)), 2500) * R.uniform(0.1, 1), int(R.uniform(0, N - SR)))
        out += stereo(cr, 0.3) * 0.12
        hm = np.zeros(N); at = 1.0
        while at < N / SR - 2:
            place(hm, d_anvil(0.8, 980), at); place(hm, d_anvil(0.5, 980), at + 0.35); at += 4.0
        out += reverb(stereo(lp(hm, 2500), 0.6), 1.5, 0.35) * 0.5 + stereo(lp(hm, 1500), 0.6) * 0.04
        return out
    def amb_ante(N):
        out = np.zeros((N, 2))
        for ch in range(2): out[:, ch] += lp(brown(N), 90) * 2.5
        br = np.zeros(N); cyc = 7.0; at = 0.0
        while at < N / SR:
            # inhale: rising filtered noise
            Li = n_(2.6); ti = tt(Li)
            inh = sweep_lp(noise(Li), 220, 900, 20) * (ti / ti[-1]) ** 1.6
            place(br, inh * 0.5, at)
            # exhale: low growl + falling noise
            Le = n_(3.4); te = tt(Le)
            ex = sweep_lp(noise(Le), 700, 160, 20) * np.exp(-te / 1.2) * np.minimum(te / 0.15, 1)
            g = lp(saw(np.full(Le, 46.0) * (1 + 0.03 * np.sin(2 * np.pi * 0.7 * te))), 300) * (1 + 0.5 * np.sin(2 * np.pi * 22 * te)) * np.exp(-te / 1.4) * np.minimum(te / 0.2, 1)
            place(br, ex * 0.9 + g * 0.35, at + 2.7)
            at += cyc
        out += reverb(stereo(br, 0), 1.8, 0.3) * 0.6 + stereo(br, 0) * 0.7
        co = np.zeros(N)
        for _ in range(7):
            a0 = int(R.uniform(0, N - 2 * SR))
            for j in range(R.integers(2, 6)): place(co, inst_fm(int(R.integers(96, 104)), 0.02, 0.5, ratio=3.1, index=1.0, idecay=0.03, decay=0.12, tail=0.3), a0 + j * n_(R.uniform(0.04, 0.12)))
        out += reverb(stereo(co, 0.5), 1.4, 0.3) * 0.5 + stereo(co, 0.5) * 0.1
        return out
    for name, fn in (('mossy', amb_mossy), ('fungal', amb_fungal), ('bones', amb_bones), ('crystal', amb_crystal),
                     ('flooded', amb_flooded), ('mines', amb_mines), ('forge', amb_forge), ('ante', amb_ante)):
        save(f"amb_{name}_loop", make_loop(40, 2.5, fn), kind='loop', rms=0.07)

    # ---------------- time up! lava sequence
    n = n_(4.0); x = np.zeros(n)
    place(x, d_taiko(1.0, 90, 0.8), 0); place(x, d_crash(0.8), 0)
    place(x, roar(2.8, 82, 40), 0.15, 0.9)
    stab = sum(inst_saw_lead(m, 1.6, 0.5, cutoff=1400, drive=2.5) for m in (38, 44, 50))   # tritone stab
    place(x, stab, 0.05, 0.5)
    place(x, lp(brown(n), 80) * 6 * np.minimum(tt(n) / 0.5, 1), 0)
    save('time_up_wyrm_roar', room(x, 1.6, 0.35))

    n = n_(2.6); x = np.zeros(n)
    place(x, d_anvil(1.0, 420), 0); place(x, d_anvil(0.7, 560), 0.07)
    place(x, hp(noise(n), 2500) * env_ad(n, 0.05, 0.6), 0.05, 0.5)
    place(x, whoosh(1.4, 120, 700, 0.8), 0.1, 0.8)
    place(x, lp(noise(n), 160) * env_ad(n, 0.02, 0.5), 0.0, 0.8)
    save('lava_vents_open', room(x, 1.2, 0.3))

    def lava_loop(N):
        out = np.zeros((N, 2))
        for ch in range(2): out[:, ch] += lp(brown(N), 140) * 3.0
        b = np.zeros(N)
        for _ in range(120): place(b, pop(R.uniform(45, 120), R.uniform(0.1, 0.25)), int(R.uniform(0, N - SR)), R.uniform(0.4, 1))
        out += stereo(lp(b, 400), 0) * 0.8
        for ch in range(2): out[:, ch] += hp(noise(N), 3500) * 0.05 * (0.5 + 0.5 * smooth_rand(N, 1.5, 70 + ch))
        c = np.zeros(N)
        for _ in range(500): place(c, hp(noise(n_(0.003)), 2000) * R.uniform(0.1, 1), int(R.uniform(0, N - SR)))
        out += stereo(c, -0.2) * 0.18
        return out
    save('lava_flow_loop', make_loop(20, 2.0, lava_loop), kind='loop', rms=0.12)

    for v in range(1, 4):
        n = n_(0.6); x = hp(noise(n), 2200) * env_ad(n, 0.01, 0.15) * 0.6
        for _ in range(12): place(x, hp(noise(n_(0.003)), 2500), float(R.uniform(0, 0.3)), R.uniform(0.2, 0.8))
        place(x, pop(R.uniform(60, 100), 0.2), 0.0, 0.8)
        save(f"lava_spread_{v}", room(x, 0.8, 0.2), peak=0.55)

    n = n_(2.0); x = np.zeros(n)
    place(x, whoosh(0.8, 300, 2500, 0.8), 0, 0.9)
    place(x, hp(noise(n), 1800) * env_ad(n, 0.02, 0.5), 0.05, 0.8)
    place(x, d_taiko(1.0, 80, 0.5), 0.0, 0.9)
    place(x, chirp(600, 120, 0.7, 'sq') * env_ad(n_(0.7), 0.01, 0.3) * 0.25, 0.05)
    save('death_lava', room(x, 1.2, 0.3))

    # ---------------- timer warning (last 10 s): heartbeat + tick
    n = n_(1.0); x = np.zeros(n)
    place(x, d_kick(0.9, 0.3, 0.15, 90, 40), 0); place(x, d_kick(0.6, 0.3, 0.12, 80, 40), 0.22)
    place(x, d_rim(0.4, 2400), 0.5)
    save('timer_warning_tick', room(x, 0.6, 0.15), peak=0.7)

    # ---------------- hit / respawn / death
    n = n_(1.0); x = np.zeros(n)
    place(x, d_kick(1.0, 1.0, 0.12), 0); place(x, d_snare(0.9, 0.08), 0)
    place(x, jingle([(0, 76, 0.5), (0.5, 72, 0.5), (1.0, 67, 1.0)], 0.09, 'pulse', duty=0.5, vib=(0, 0), drive=2), 0.03, 0.6)
    save('heart_lost', room(x, 0.7, 0.2))

    n = n_(1.4); x = np.zeros(n)
    place(x, whoosh(0.9, 400, 3500, 0.6), 0, 0.7)
    place(x, jingle([(0, 72, 1), (1, 76, 1), (2, 79, 1), (3, 84, 2)], 0.07, 'bell'), 0.25, 0.5)
    save('respawn_at_entry', room(x, 1.0, 0.35))

    x = jingle([(0, 69, 1), (1, 65, 1), (2, 62, 1), (3, 61, 1), (4, 57, 4)], 0.32, 'pulse', duty=0.5, vib=(5, 0.25), cutoff=2500)
    x = mix(x, jingle([(0, 45, 8)], 0.32, 'organ') * 0.5)
    save('game_over', room(x, 1.4, 0.35))

    # ---------------- maze clear + chapter complete
    x = jingle([(0, 67, 1), (1, 71, 1), (2, 74, 1), (3, 79, 1), (4, 83, 1), (5, 86, 3)], 0.075, 'pulse', duty=0.25, vib=(0, 0))
    x = mix(x, jingle([(0, 79, 1), (2, 86, 1), (4, 91, 1), (5, 98, 4)], 0.075, 'bell') * 0.6)
    save('maze_clear', room(x, 1.0, 0.3))

    st = 0.15
    br = [(0, [62, 66, 69], 2), (2, [62, 66, 69], 1), (3, [64, 67, 71], 1), (4, [66, 69, 74], 4), (8, [67, 71, 74], 2), (10, [69, 73, 76], 2), (12, [62, 66, 69, 74], 10)]
    x = np.zeros(n_(5.5))
    for b, chord, d in br:
        for m in chord: place(x, inst_saw_lead(m, d * st, 0.5, cutoff=2600, drive=1.2, vib=(5, 0.12)), b * st, 0.45)
        place(x, inst_tri(chord[0] - 24, d * st, 1.0), b * st, 0.6)
    for k in range(10): place(x, d_tom(0.5 + k * 0.05, 110), 1.2 + k * 0.03, 0.4)
    place(x, d_taiko(1.0, 100, 0.9), 12 * st); place(x, d_crash(0.9), 12 * st)
    place(x, jingle([(0, 86, 1), (1, 90, 1), (2, 93, 1), (3, 98, 6)], 0.1, 'bell'), 12 * st, 0.5)
    save('chapter_complete_fanfare', room(x, 1.4, 0.3))

    # ---------------- dragon verdict between mazes
    n = n_(2.6); x = np.zeros(n)
    place(x, roar(1.8, 60, 45, grit=0.6, bright=0.5), 0, 0.5)
    place(x, inst_fm(50, 1.6, 0.8, ratio=1.41, index=3, idecay=0.8, decay=1.5, tail=1), 0, 0.5)
    place(x, chirp(300, 1600, 1.2, 'saw') * env_ad(n_(1.2), 0.6, 0.3) * 0.15, 0.3)
    save('verdict_more_hunters', room(x, 1.4, 0.35))
    x = jingle([(0, 84, 1), (1, 81, 1), (2, 76, 1), (3, 72, 3)], 0.16, 'bell')
    place(x, sweep_lp(noise(n_(1.6)), 900, 200, 16) * env_ad(n_(1.6), 0.2, 0.6) * 0.3, 0.0)
    save('verdict_fewer_hunters', room(x, 1.3, 0.35))
    x = mix(jingle([(0, 69, 4)], 0.3, 'bell'), jingle([(0, 45, 4)], 0.3, 'organ') * 0.4)
    save('verdict_no_change', room(x, 1.3, 0.35))

    # ---------------- enemy alerts ("it saw you")
    def alert(name, x, wet=0.25): save(f"alert_{name}", room(x, 0.9, wet), peak=0.8)
    x = np.zeros(n_(0.6))
    for j in range(3): place(x, chirp(5200, 3000, 0.05) * env_ad(n_(0.05), 0.003, 0.02), j * 0.08)
    alert('bat', x)
    x = np.zeros(n_(0.8)); place(x, lp(noise(n_(0.5)), 1500) * env_ad(n_(0.5), 0.01, 0.12), 0); place(x, pop(260, 0.1), 0.0, 0.6)
    alert('spore', x, 0.35)
    x = np.zeros(n_(0.8))
    sq = sine(2600 * (1 + 0.12 * np.sin(2 * np.pi * 30 * tt(n_(0.18))))) * env_ad(n_(0.18), 0.01, 0.06)
    place(x, sq, 0); place(x, sq * 0.7, 0.2); place(x, d_rattle(0.8), 0.05)
    alert('rat', x)
    x = np.zeros(n_(1.2)); place(x, lp(noise(n_(0.8)), 300) * env_ad(n_(0.8), 0.05, 0.25), 0, 1.0); place(x, d_kick(0.9, 0.2, 0.3, 80, 35), 0)
    place(x, inst_glass(96, 0.1, 0.6), 0.1)
    alert('golem', x, 0.35)
    x = np.zeros(n_(1.0)); place(x, step('water', 2)[:, 0] * 1.5, 0); place(x, hp(noise(n_(0.5)), 2000) * env_ad(n_(0.5), 0.03, 0.12), 0.1, 0.4)
    place(x, chirp(500, 1200, 0.08) * env_ad(n_(0.08), 0.003, 0.03), 0.25, 0.4)
    alert('eel', x)
    x = np.zeros(n_(0.8))
    for j, (a, b) in enumerate(((600, 1100), (700, 1300))):
        place(x, lp(chirp(a, b, 0.09, 'sq'), 3000) * env_ad(n_(0.09), 0.005, 0.05), j * 0.12, 0.5)
    place(x, d_anvil(0.6, 1900), 0.3)
    alert('kobold', x)
    x = np.zeros(n_(1.0)); place(x, whoosh(0.5, 300, 2400, 0.9), 0, 0.8)
    for j in range(5): place(x, lp(pulse(np.full(n_(0.05), 900 - j * 90), 0.5), 3000) * env_ad(n_(0.05), 0.003, 0.03), 0.35 + j * 0.06, 0.35)
    alert('imp', x)
    alert('drake', roar(0.9, 140, 95, grit=0.8, bright=1.2), 0.3)

    # ---------------- UI
    save('ui_move', jingle([(0, 84, 1)], 0.035, 'pulse', duty=0.25, vib=(0, 0)), peak=0.45)
    save('ui_select', jingle([(0, 79, 1), (1, 86, 2)], 0.05, 'pulse', duty=0.25, vib=(0, 0)), peak=0.5)
    save('ui_back', jingle([(0, 79, 1), (1, 72, 2)], 0.05, 'pulse', duty=0.25, vib=(0, 0)), peak=0.5)
    print('done')

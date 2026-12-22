"""Tiny tracker: chord-relative melody strings -> events -> stereo mix with sends, seamless loop."""
import numpy as np
from synth import *

SCALES = {'aeolian': [0, 2, 3, 5, 7, 8, 10], 'dorian': [0, 2, 3, 5, 7, 9, 10], 'phrygian': [0, 1, 3, 5, 7, 8, 10],
          'harmonic': [0, 2, 3, 5, 7, 8, 11], 'ionian': [0, 2, 4, 5, 7, 9, 11], 'lydian': [0, 2, 4, 6, 7, 9, 11],
          'mixolydian': [0, 2, 4, 5, 7, 9, 10], 'hmajor': [0, 2, 4, 5, 7, 8, 11]}
SUFFIX = {'H': 'harmonic', 'P': 'phrygian', 'D': 'dorian', 'M': 'ionian', 'L': 'lydian', 'X': 'mixolydian'}
TOK = {str(i): i for i in range(1, 10)}
TOK.update({'a': 10, 'b': 11, 'c': 12, 'd': 13, 'z': 0, 'y': -1, 'x': -2, 'w': -3})

INSTS = {'pulse': inst_pulse, 'saw': inst_saw_lead, 'tri': inst_tri, 'sub': inst_sub, 'pbass': inst_pluck_bass,
         'fm': inst_fm, 'bell': inst_bell, 'glass': inst_glass, 'epiano': inst_epiano, 'marimba': inst_marimba,
         'pluck': ks, 'organ': inst_organ, 'pad': inst_pad, 'choir': inst_choir}

def chord_of(c, default):
    if isinstance(c, int): return c, default
    s = str(c); return int(s[0]), SUFFIX.get(s[1:], default)

def resolve(key, scale, chord_deg, tok, oct_):
    root = chord_deg if chord_deg < 4 else chord_deg - 7
    n = root + (tok - 1)
    sc = SCALES[scale]
    return key + 12 * (n // 7) + sc[n % 7] + 12 * oct_

class Song:
    def __init__(self, T):
        self.T = T
        self.spb = T.get('spb', 4); self.bpb = T.get('bpb', 4)
        self.step = 60.0 / T['bpm'] / self.spb
        self.steps_bar = self.spb * self.bpb
        self.bar_s = self.step * self.steps_bar

    def bars(self):
        """yield (bar_index, section_name, bar_in_section, chord)"""
        i = 0
        for sec in self.T['form']:
            S = self.T['sections'][sec]
            for b, ch in enumerate(S['chords']):
                yield i, sec, b, ch
                i += 1

    def pattern(self, part, sec, b):
        S = self.T['sections'][sec]
        if part in S.get('parts', {}):
            p = S['parts'][part]
        else:
            p = self.T['patterns'].get(part)
        if p is None: return None
        if isinstance(p, dict): return p          # drums
        if isinstance(p, list): return p[b % len(p)]
        return p

    def t_of(self, bar, step):
        sw = self.T.get('swing', 0)
        t = bar * self.bar_s + step * self.step
        if sw and step % 2 == 1: t += sw * self.step
        return t

    def events(self, pname):
        P = self.T['parts'][pname]; kind = P.get('kind', 'mono')
        key = self.T['key']; dscale = self.T['scale']
        ev = []
        cur = None
        for bar, sec, b, ch in self.bars():
            deg, scale = chord_of(ch, dscale)
            pat = self.pattern(pname, sec, b)
            if pat is None:
                if cur: ev.append(cur); cur = None
                continue
            if kind == 'drums':
                for dname, s in pat.items():
                    if isinstance(s, list): s = s[b % len(s)]
                    for st, c in enumerate(s):
                        if c in '.-': continue
                        v = {'X': 1.0, 'x': 0.78, 'g': 0.4}.get(c, 0.78)
                        ev.append([self.t_of(bar, st), dname, 0, v])
                continue
            assert len(pat) == self.steps_bar, f"{self.T.get('title')} part {pname} section {sec} bar {b}: '{pat}' len {len(pat)}"
            for st, c in enumerate(pat):
                if c == '.':
                    if cur: cur[2] += self.step
                    continue
                if cur: ev.append(cur); cur = None
                if c == '-': continue
                if kind == 'chord':
                    notes = [resolve(key, scale, deg, v, P.get('oct', 0)) for v in P.get('voicing', (1, 3, 5))]
                    v = 1.0 if c == 'x' else 0.7
                    cur = [self.t_of(bar, st), notes, self.step, v]
                else:
                    cur = [self.t_of(bar, st), resolve(key, scale, deg, TOK[c], P.get('oct', 0)), self.step, 1.0]
        if cur: ev.append(cur)
        return ev

    def render(self, tail=4.0):
        T = self.T
        nbars = sum(len(T['sections'][s]['chords']) for s in T['form'])
        L = nbars * self.bar_s
        N = n_(L + tail)
        dry = np.zeros((N, 2)); rev = np.zeros((N, 2)); dly = np.zeros((N, 2))
        rng = np.random.default_rng(7)
        for pname, P in T['parts'].items():
            mono = np.zeros(N)
            ev = self.events(pname)
            kind = P.get('kind', 'mono')
            prev_m = None
            for (t0, m, dur, v) in ev:
                v *= P.get('vel', 1.0) * (1 + rng.uniform(-0.06, 0.06))
                if kind == 'drums':
                    x = DRUMS[m](v) * P.get('dgain', {}).get(m, 1.0)
                else:
                    f = INSTS[P['inst']]
                    kw = dict(P.get('params', {}))
                    d = dur * P.get('legato', 0.92)
                    if kind == 'chord':
                        x = sum(f(mm, d, v / len(m) ** 0.5, **kw) for mm in m)
                    else:
                        if P.get('glide') and prev_m is not None and abs(prev_m - m) <= 7:
                            kw['glide'] = prev_m
                        x = f(m, d, v, **kw)
                        prev_m = m
                s = n_(t0)
                e = min(N, s + len(x))
                mono[s:e] += x[:e - s]
            st = pan2(mono * P.get('gain', 0.5), P.get('pan', 0.0))
            dry += st
            rev += st * P.get('rev', 0.2)
            dly += st * P.get('dly', 0.0)
        out = dry
        if rev.any(): out = out + reverb(rev, T.get('room', 1.0), 0.35) * T.get('rev_level', 0.9)
        if dly.any(): out = out + delay(dly, self.step * T.get('dly_steps', 3), T.get('dly_fb', 0.38))
        out[:, 0] = hp(out[:, 0], 30); out[:, 1] = hp(out[:, 1], 30)
        # seamless loop: fold the tail back onto the start
        L_n = n_(L)
        out[:N - L_n] += out[L_n:N]
        out = out[:L_n]
        # master: gentle glue + normalise
        rms = np.sqrt((out ** 2).mean())
        out = out * (0.16 / max(rms, 1e-6))
        out = np.tanh(out * 1.15) / 1.15
        pk = np.abs(out).max()
        if pk > 0.95: out = out * 0.95 / pk
        return out

INV = {v: k for k, v in TOK.items()}
def sh(lst, k):
    """diatonic shift of melody strings by k scale steps (harmonies)"""
    f = lambda s: ''.join(INV.get(TOK[c] + k + (1 if TOK[c] + k <= 0 and TOK[c] > 0 else 0) * 0, c) if c in TOK else c for c in s)
    return [f(x) for x in lst] if isinstance(lst, list) else f(lst)

"""WyrmGaze title theme: "Rise of the Slayer". python title.py -> music/0_title.(wav|ogg|mp3) + roll png

The whole saga in one loop (D minor, 84 BPM, half-time groove):
  I   the mystery          music box plays the Wyrm's motif over a warm pad
  A   humble beginnings    soft flute melody, laid-back beat, 7th chords on electric piano
  B   the rush, the rise   lift to the relative major, brighter lead, plucked 16ths
  C   trials, war, betrayal  choir, distant taiko, a slow low horn, the Eb (Neapolitan) chord; the music box returns
  A2  the whole ride       the theme returns with everything, then loops back to the music box
Melodies are written here in plain scale degrees (D=0 E=1 F=2 G=3 A=4 Bb=5 C=6 D'=7 E'=8 F'=9 G'=10, C,=-1)
and converted to the tracker's chord-relative tokens by mel()."""
import subprocess
import sys

import numpy as np

from compose import Song
from synth import SR
import wave


def write_wav(path, st):
    pcm = (np.clip(st, -1, 1) * 32767).astype(np.int16)
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

TOKS = {**{i: str(i) for i in range(1, 10)}, 10: 'a', 11: 'b', 12: 'c', 13: 'd', 0: 'z', -1: 'y', -2: 'x', -3: 'w'}


def root_of(ch):
    d = int(str(ch)[0])
    return d if d < 4 else d - 7


def mel(chords, bars):
    """bars: one string per bar of 'degree:steps' items ('r:steps' = rest); returns tracker strings"""
    out = []
    for ch, bar in zip(chords, bars):
        s = ''
        for item in bar.split():
            deg, n = item.split(':'); n = int(n)
            if deg == 'r':
                s += '-' * n
            else:
                rel = int(deg) - root_of(ch) + 1
                assert rel in TOKS, (ch, bar, deg, rel)
                s += TOKS[rel] + '.' * (n - 1)
        assert len(s) == 16, (bar, len(s))
        out.append(s)
    return out


CH_I = [0, 5, 3, '4H']
CH_A = [0, 5, 2, 6, 0, 5, 3, '4H']                  # Dm Bb F C | Dm Bb Gm A
CH_B = [5, 2, 6, 0, 5, 2, 6, '4H']                  # Bb F C Dm | Bb F C A
CH_C = [3, 0, '1P', 0, 3, 5, '4H', '4H']            # Gm Dm Eb Dm | Gm Bb A A

MOTIF = mel(CH_I, ["7:2 4:2 2:2 4:2 8:2 7:2 4:4",   # the Wyrm's motif: a music-box arpeggio
                   "7:2 4:2 2:2 4:2 7:2 5:2 4:4",
                   "7:2 3:2 5:2 3:2 7:2 5:2 3:4",
                   "8:2 4:2 6:2 4:2 8:2 6:2 4:4"])
THEME = mel(CH_A, ["4:4 7:2 6:2 4:4 2:2 3:2",
                   "4:8 2:2 0:2 2:2 3:2",
                   "4:4 6:2 5:2 4:4 3:2 2:2",
                   "3:4 1:8 r:4",
                   "4:4 7:2 6:2 4:4 2:2 3:2",
                   "4:8 7:2 6:2 5:2 4:2",
                   "3:4 5:2 4:2 3:4 2:2 1:2",
                   "1:8 0:2 -1:6"])
RISE = mel(CH_B, ["7:6 9:2 8:2 7:2 6:2 7:2",
                  "6:8 4:2 6:2 7:2 9:2",
                  "10:4 9:2 8:2 7:4 6:2 8:2",
                  "7:12 4:2 6:2",
                  "7:6 9:2 8:2 7:2 6:2 7:2",
                  "9:4 11:2 10:2 9:4 8:2 6:2",
                  "8:4 10:4 8:2 7:2 6:4",
                  "6:8 8:8"])
DARK = mel(CH_C, ["3:8 5:4 4:4",
                  "4:8 2:4 0:4",
                  "1:8 3:4 5:4",
                  "4:12 r:4",
                  "7:8 6:4 5:4",
                  "4:8 5:4 7:4",
                  "6:8 8:8",
                  "8:4 7:4 6:4 4:4"])
MOTIF_C = mel(CH_C, ["7:2 3:2 5:2 3:2 7:2 5:2 3:4",
                     "7:2 4:2 2:2 4:2 8:2 7:2 4:4",
                     "8:2 3:2 5:2 3:2 8:2 5:2 3:4",
                     "7:2 4:2 2:2 4:2 7:2 4:2 2:4",
                     "r:16", "r:16", "r:16", "r:16"])
BOX_A = mel(CH_A, ["r:12 9:4", "r:16", "r:12 8:4", "r:16", "r:12 9:4", "r:16", "r:12 7:4", "r:16"])
THEME_LOW = mel(CH_A, ["2:4 4:2 3:2 2:4 0:2 1:2",           # a third below the theme, for the return
                       "2:8 0:2 -2:2 0:2 1:2",
                       "2:4 4:2 3:2 2:4 1:2 0:2",
                       "1:4 -1:8 r:4",
                       "2:4 4:2 3:2 2:4 0:2 1:2",
                       "2:8 4:2 4:2 3:2 2:2",
                       "1:4 3:2 2:2 1:4 0:2 -1:2",
                       "-1:8 -2:2 -3:6"])

TITLE = dict(
    title='Rise of the Slayer (Title Theme)', bpm=84, key=62, scale='aeolian', room=1.6, rev_level=1.0,
    dly_steps=3, dly_fb=0.35,
    parts=dict(
        box=dict(inst='bell', oct=1, gain=0.20, pan=0.22, rev=0.55, dly=0.22),
        flute=dict(inst='tri', params=dict(steps=0), oct=0, gain=0.34, pan=-0.05, rev=0.4, dly=0.12, legato=0.96),
        hero=dict(inst='pulse', params=dict(duty=0.25, vib=(5.2, 0.16), cutoff=3200), oct=0, gain=0.33, pan=0.06,
                  rev=0.35, dly=0.18),
        horn=dict(inst='saw', params=dict(cutoff=1500, drive=1.2, vib=(4.8, 0.12)), oct=-1, gain=0.26, pan=0.0,
                  rev=0.5, legato=0.98),
        low=dict(inst='tri', params=dict(steps=0), oct=0, gain=0.16, pan=-0.3, rev=0.45),
        keys=dict(kind='chord', inst='epiano', voicing=(1, 3, 5, 7), oct=-1, gain=0.20, pan=-0.18, rev=0.35),
        pad=dict(kind='chord', inst='pad', params=dict(cutoff=950, lfo=0.3, a=0.9), voicing=(1, 3, 5, 8), oct=-1,
                 gain=0.22, rev=0.7),
        choir=dict(kind='chord', inst='choir', voicing=(1, 3, 5), oct=0, gain=0.22, rev=0.7),
        pluck=dict(inst='pluck', params=dict(bright=0.45), oct=0, gain=0.52, pan=0.32, rev=0.3, legato=0.6),
        bass=dict(inst='pbass', oct=-2, gain=0.42),
        sub=dict(inst='sub', oct=-2, gain=0.22),
        drums=dict(kind='drums', gain=0.34, rev=0.18,
                   dgain=dict(kick=0.9, rim=0.55, snare=0.6, shaker=0.35, hat=0.3, taiko=0.8, crash=0.45)),
    ),
    patterns=dict(pad="x...............", keys="x.....x...x.....", bass="1......1..5.1...",
                  drums=dict(kick="x......x..x.....", rim="........x.......", shaker="g.g.x.g.g.g.x.g.")),
    sections=dict(
        I=dict(chords=CH_I, parts=dict(box=MOTIF, keys=None, bass=None, drums=None)),
        A=dict(chords=CH_A, parts=dict(flute=THEME, box=BOX_A,
                                       drums=dict(kick="x......x..x.....", rim="........x.......",
                                                  shaker="g.g.x.g.g.g.x.g.", crash=["x...............", "................"]))),
        B=dict(chords=CH_B, parts=dict(hero=RISE, pluck="1.5.8.5.3.5.8.5.", bass="1.......1.5.8.5.",
                                       drums=dict(kick="x......x..x.....", snare="........x.......",
                                                  hat="x.x.x.x.x.x.x.x.", crash=["x...............", "................"]))),
        C=dict(chords=CH_C, parts=dict(horn=DARK, box=MOTIF_C, choir="x.......x.......", keys=None,
                                       pad=None, bass="1...............", sub="1.......1.......",
                                       drums=dict(taiko=["x.......x.....x.", "x.......x.....x.", "x.......x.....x.",
                                                         "x.......x.....x.", "x.......x...x.x.", "x.......x...x.x.",
                                                         "x...x...x...x...", "x...x...x.x.xxxx"]))),
        A2=dict(chords=CH_A, parts=dict(flute=THEME, low=THEME_LOW, box=BOX_A, choir="x...............",
                                        pluck="1.5.8.5.3.5.8.5.",
                                        drums=dict(kick="x......x..x.....", snare="........x.......",
                                                   shaker="g.g.x.g.g.g.x.g.", hat="x.x.x.x.x.x.x.x.",
                                                   crash=["x...............", "................"]))),
    ),
    form=['I', 'A', 'B', 'C', 'A2'],
)

if __name__ == '__main__':
    s = Song(TITLE)
    out = s.render()
    base = 'music/0_title'
    write_wav(base + '.wav', out)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', base + '.wav', '-b:a', '192k', base + '.mp3'], check=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', base + '.wav', '-c:a', 'libvorbis', '-q:a', '5',
                    base + '.ogg'], check=True)
    print('title', f'{len(out) / SR:.1f}s', 'rms', round(float(np.sqrt((out ** 2).mean())), 3),
          'peak', round(float(np.abs(out).max()), 3))

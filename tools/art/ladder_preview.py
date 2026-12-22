"""Preview video of the ladder transition (for people; the game builds the scene itself).
First run tools/audio/sfx_ladder.py in some folder, then:  python tools/art/ladder_preview.py [that folder]/sfx

Preview of the ladder transition: the hero climbs down the shaft, lands, the scene fades.
python ladder_preview.py stills   -> two check frames;   python ladder_preview.py   -> ladder_out/ladder_transition_preview.mp4"""
import os
import subprocess
import sys
import wave

import numpy as np
from PIL import Image

from demo_core import C as DC, ctext, post
from ladder import (GW, GH, HERO_X, HERO_Y, TORCHES, TORCH_FLOOR, flame_frames, grid_rgba, hero, shaft_bottom,
                    shaft_strip)

FPS = 30
SOUNDS = next((a for a in sys.argv[1:] if a != 'stills'), 'sfx')
T_LAND, T_FADE, T_END = 3.6, 4.6, 5.2
SPEED = 8 / 0.3                   # one rung (8 cells) every 0.3 s while climbing (~53 px/s in the game)
K = 3                             # strips above the bottom piece

STRIP = shaft_strip(); BOTTOM, GROUND = shaft_bottom()
WORLD = np.concatenate([STRIP] * K + [BOTTOM], 0)
SPOTS = [(x, y + k * 192) for k in range(K) for (x, y) in TORCHES] + [(x, y + K * 192) for (x, y) in TORCH_FLOOR]
FLAMES = flame_frames()
HERO = [grid_rgba(hero(f)) for f in range(5)]
CAM_END = K * 192 + GROUND - (HERO_Y + 22)


def frame(t):
    cam = CAM_END - SPEED * max(0.0, T_LAND - t)
    c0 = int(round(cam))
    img = np.zeros((GH, GW, 3), np.float32); em = np.zeros_like(img)
    rows = np.arange(GH) + c0
    ok = (rows >= 0) & (rows < len(WORLD))
    img[ok] = WORLD[rows[ok]]
    for i, (tx, ty) in enumerate(SPOTS):                 # wall-torch flames, each flickering on its own beat
        fr = FLAMES[(int(t * 8) + i * 3) % 4]
        y0, x0 = ty - 7 - c0, tx - 2
        if -8 < y0 < GH:
            a = fr[..., 3] > 0
            ys, xs = np.nonzero(a)
            ok2 = (ys + y0 >= 0) & (ys + y0 < GH)
            col = fr[ys[ok2], xs[ok2], :3] / 255.0
            img[ys[ok2] + y0, xs[ok2] + x0] = col; em[ys[ok2] + y0, xs[ok2] + x0] = col
    f = 4 if t >= T_LAND else int(t / 0.15) % 4
    rgba, emis = HERO[f]
    a = rgba[..., 3] > 0
    ys, xs = np.nonzero(a)
    col = rgba[ys, xs, :3] / 255.0
    img[ys + HERO_Y, xs + HERO_X] = col
    e = emis[ys, xs]
    em[ys[e] + HERO_Y, xs[e] + HERO_X] = col[e]
    big = img.repeat(2, 0).repeat(2, 1); bem = em.repeat(2, 0).repeat(2, 1)
    # caption: the next cave, as the game would show it
    k = np.clip((t - 0.3) / 0.5, 0, 1)
    if k > 0:
        band = big[226:262]; band *= 1 - 0.55 * k
        ctext(big, 'MAZE 3/6', 230, DC('#8a7a9a') * k)
        ctext(big, 'FLOODED TUNNELS', 242, DC('#7cc8ff') * k, sc=2)
    fade = np.clip((T_END - t) / (T_END - T_FADE), 0, 1)
    out = post(np.clip(big, 0, 1), bem)
    return (out * fade).astype(np.uint8)


def audio(path):
    SR = 44100

    def load(n):
        w = wave.open(f'{SOUNDS}/{n}.wav')
        return np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, 2) / 32767
    n = int(T_END * SR); mix = np.zeros((n, 2))
    loop = load('torch_crackle_loop'); reps = n // len(loop) + 1
    mix += np.tile(loop, (reps, 1))[:n] * 0.9
    k = 0; t = 0.0
    while t < T_LAND - 0.15:                              # one rung per half cycle: frames 0 and 2
        s = load(f'ladder_step_{k % 3 + 1}'); i = int(t * SR); e = min(n, i + len(s))
        mix[i:e] += s[:e - i] * 0.9; k += 1; t += 0.3
    land = load('ladder_land'); i = int(T_LAND * SR); e = min(n, i + len(land)); mix[i:e] += land[:e - i]
    fade = np.clip((T_END - np.arange(n) / SR) / (T_END - T_FADE), 0, 1)[:, None]
    mix *= fade
    mix *= 0.9 / max(1e-6, np.abs(mix).max())
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((mix * 32767).astype(np.int16).tobytes())


if __name__ == '__main__':
    os.makedirs('ladder_out', exist_ok=True)
    if 'stills' in sys.argv[1:]:
        for t in (1.0, 3.9):
            Image.fromarray(frame(t)).save(f'ladder_out/still_{t:.1f}.png')
        sys.exit()
    tmp = 'ladder_out/video.tmp.mp4'
    p = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '960x540',
                          '-r', str(FPS), '-i', '-', '-vf', 'scale=1920:1080:flags=neighbor', '-c:v', 'libx264',
                          '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', tmp], stdin=subprocess.PIPE)
    for i in range(int(T_END * FPS)):
        p.stdin.write(frame(i / FPS).tobytes())
    p.stdin.close(); assert p.wait() == 0
    audio('ladder_out/audio.wav')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', tmp, '-i', 'ladder_out/audio.wav', '-c:v', 'copy',
                    '-c:a', 'aac', '-b:a', '160k', '-shortest', 'ladder_out/ladder_transition_preview.mp4'], check=True)
    print('done')

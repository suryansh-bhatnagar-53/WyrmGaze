import sys, subprocess, numpy as np, wave, os
from compose import Song
from tracks import TRACKS
from synth import SR
os.makedirs('music', exist_ok=True)
def write_wav(path, st):
    pcm = (np.clip(st, -1, 1) * 32767).astype(np.int16)
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
def roll(song, path):
    from PIL import Image, ImageDraw
    T = song.T; nb = sum(len(T['sections'][s]['chords']) for s in T['form'])
    W = int(nb * 64); H = 400; im = Image.new('RGB', (W, H), (16, 12, 20)); d = ImageDraw.Draw(im)
    cols = {}
    pal = [(255,120,120),(120,200,255),(150,255,150),(255,220,120),(220,150,255),(255,170,90),(120,255,220)]
    for i, p in enumerate(T['parts']):
        if T['parts'][p].get('kind') == 'drums': continue
        for (t0, m, dur, v) in song.events(p):
            for mm in (m if isinstance(m, list) else [m]):
                x0 = t0 / song.bar_s * 64; x1 = (t0 + dur) / song.bar_s * 64; y = H - (mm - 24) * 5
                d.rectangle((x0, y, max(x0 + 1, x1 - 1), y + 3), fill=pal[i % len(pal)])
    for b in range(nb): d.line((b * 64, 0, b * 64, H), fill=(50, 40, 60))
    im.save(path)
for key in (sys.argv[1:] or list(TRACKS)):
    s = Song(TRACKS[key]); out = s.render()
    base = f"music/{list(TRACKS).index(key)+1}_{key}"
    write_wav(base + '.wav', out)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', base + '.wav', '-b:a', '192k', base + '.mp3'], check=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', base + '.wav', '-c:a', 'libvorbis', '-q:a', '5', base + '.ogg'], check=True)
    roll(s, base + '_roll.png')
    print(key, f"{len(out)/SR:.1f}s", 'rms', round(float(np.sqrt((out**2).mean())), 3), 'peak', round(float(np.abs(out).max()), 3))

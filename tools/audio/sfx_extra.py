"""Effects added after the first pack. Run from tools/audio:  python sfx_extra.py   (writes into ./sfx)
Uses the helpers in sfx.py (importing it does not regenerate the first pack)."""
from sfx import *


def enemy_burn():
    """A hunter caught by the lava: a sharp sizzle, a falling squeal, a soft puff of smoke."""
    n = n_(1.0); x = np.zeros(n)
    place(x, hp(noise(n_(0.45)), 2600) * env_ad(n_(0.45), 0.005, 0.25) * 0.7, 0.0)
    for _ in range(16):
        place(x, hp(noise(n_(0.004)), 3000), float(R.uniform(0.0, 0.35)), R.uniform(0.2, 0.7))
    place(x, chirp(900, 180, 0.45, 'sq') * env_ad(n_(0.45), 0.01, 0.2) * 0.22, 0.03)
    place(x, lp(noise(n_(0.5)), 700) * env_ad(n_(0.5), 0.05, 0.3) * 0.6, 0.3)
    place(x, pop(90, 0.18), 0.32, 0.6)
    return room(x, 0.7, 0.2)


if __name__ == '__main__':
    save('enemy_burn', enemy_burn(), peak=0.7)

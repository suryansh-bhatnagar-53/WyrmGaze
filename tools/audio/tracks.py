"""WyrmGaze Chapter 1 soundtrack — 8 original tracks."""
DR = lambda **k: k
TRACKS = {}

# 1 ─────────────────────────────────────────── Mossy Entrance: hopeful, curious adventure
TRACKS['mossy'] = dict(
  title='First Steps into the Dark', bpm=108, key=62, scale='dorian', room=1.0,
  parts=dict(
    lead=dict(inst='pulse', params=dict(duty=0.25, vib=(5.2, 0.15)), oct=0, gain=0.30, pan=0.12, rev=0.22, dly=0.16),
    echo=dict(inst='bell', oct=1, gain=0.10, pan=-0.3, rev=0.5),
    bass=dict(inst='tri', oct=-2, gain=0.45, legato=0.8),
    arp=dict(inst='pulse', params=dict(duty=0.125, vib=(0, 0), s=0.3, d=0.06), oct=0, gain=0.28, pan=-0.35, rev=0.3, legato=0.5),
    pad=dict(kind='chord', inst='pad', params=dict(cutoff=1100), voicing=(1, 3, 5, 8), oct=-1, gain=0.22, rev=0.6),
    drums=dict(kind='drums', gain=0.42, rev=0.12, dgain=dict(shaker=0.5, kick=1.0, snare=0.7)),
  ),
  patterns=dict(
    bass="1...1.5.1...5.8.",
    arp="1.3.5.8.5.3.5.3.",
    pad="x...............",
    drums=dict(kick="x.......x.x.....", snare="....x.......x...", shaker="g.x.g.x.g.x.g.x."),
  ),
  sections=dict(
    I=dict(chords=[0, 0], parts=dict(drums=None, bass=None)),
    A=dict(chords=[0, 6, 3, 0, 0, 6, 3, 4], parts=dict(lead=[
        "1..3..5.8.7.5...", "6..5..3.2.......", "3..5..6.5.3.2...", "1.......----5.3.",
        "1..3..5.8.7.5...", "6..5..3.2.......", "3..5..6.5.3.2...", "5.....3.2.1....."])),
    B=dict(chords=[3, 0, 6, 4, 3, 0, 4, '4H'], parts=dict(bass="1.....1.5...1...", lead=[
        "8.7.5.3.5...3...", "2.3.5...4.3.2.1.", "3...5...6.5.3.2.", "5.......6.5.3...",
        "8.7.5.3.5...3...", "2.3.5...4.3.2.1.", "1.3.5.8.7.5.3.2.", "3.......5...7..."],
        drums=dict(kick="x.....x.x.......", snare="....x.......x..g", shaker="x.x.x.x.x.x.x.x."))),
    A3=dict(chords=[0, 6, 3, 0, 0, 6, 3, 4], parts=dict(
        lead=["1..3..5.8.7.5...", "6..5..3.2.......", "3..5..6.5.3.2...", "1.......----5.3.",
              "1..3..5.8.7.5...", "6..5..3.2.......", "3..5..6.5.3.2...", "5.....3.2.1....."],
        echo=["1..3..5.8.7.5...", "6..5..3.2.......", "3..5..6.5.3.2...", "1.......--------",
              "1..3..5.8.7.5...", "6..5..3.2.......", "3..5..6.5.3.2...", "5.....3.2.1....."])),
  ),
  form=['I', 'A', 'B', 'A3'],
)

from compose import sh

# 2 ─────────────────────────────────────────── Fungal Grotto: whimsical, glowing, swung
_fA = ["5-3-5-8---7-5---", "3-5-6-5---3-2---", "5-6-5-3-2-1-----", "1-------5-3-2-z-",
       "5-3-5-8---7-5---", "3-5-6-5---3-2---", "8-7-5-3---5-----", "5-------4-3-2-1-"]
TRACKS['fungal'] = dict(
  title='Spore Lanterns', bpm=96, key=64, scale='dorian', swing=0.22, room=1.2,
  parts=dict(
    lead=dict(inst='bell', oct=1, gain=0.34, pan=0.15, rev=0.45, dly=0.22),
    pizz=dict(inst='pluck', params=dict(bright=0.35), oct=0, gain=0.75, pan=-0.3, rev=0.3, legato=0.6),
    glass=dict(inst='glass', oct=1, gain=0.14, pan=0.4, rev=0.7),
    bass=dict(inst='pbass', oct=-2, gain=0.45),
    pad=dict(kind='chord', inst='pad', params=dict(cutoff=900, lfo=0.5, a=0.8), voicing=(1, 3, 5), oct=-1, gain=0.22, rev=0.7),
    drums=dict(kind='drums', gain=0.4, rev=0.2, dgain=dict(wood=0.5, rim=0.6, shaker=0.45)),
  ),
  patterns=dict(
    pizz="1-3-5-3-1-3-5-3-", bass="1---5-1-8---5---", pad="x...............",
    drums=dict(kick="x.....x...x.....", rim="....x.......x...", shaker="x.g.x.g.x.g.x.g.", wood="..........x....x"),
  ),
  sections=dict(
    I=dict(chords=[0, 0], parts=dict(drums=dict(shaker="x.g.x.g.x.g.x.g."), bass=None)),
    A=dict(chords=[0, 3, 6, 0, 0, 3, 2, 4], parts=dict(lead=_fA)),
    B=dict(chords=[2, 3, 1, 4, 2, 3, 4, 4], parts=dict(pizz="1---5---8---5---", lead=[
        "3...5...8...7...", "8...7...5...3...", "5...6...5...3...", "1.......--------",
        "5.6.5.3.5.6.8...", "7.8.7.5.3.2.1...", "3.......5.......", "1.......-...5-3-"])),
    A2=dict(chords=[0, 3, 6, 0, 0, 3, 2, 4], parts=dict(lead=_fA, glass=["8-------5-------", "5-------8-------"])),
  ),
  form=['I', 'A', 'B', 'A2'],
)

# 3 ─────────────────────────────────────────── Bone Hollow: danse macabre waltz (3/4)
_bA = ["1.3.5.", "8...5.", "7.5.3.", "1.....", "3.5.8.", "a.8.5.", "5.4.3.", "3.....",
       "1.3.5.", "8...5.", "7.5.3.", "1.....", "3.5.8.", "8.7.5.", "3.5.7.", "1....."]
TRACKS['bones'] = dict(
  title='Danse of the Hollow', bpm=168, key=69, scale='aeolian', spb=2, bpb=3, room=1.3,
  parts=dict(
    lead=dict(inst='marimba', oct=0, gain=0.5, pan=0.1, rev=0.3),
    ghost=dict(inst='pulse', params=dict(duty=0.5, vib=(4.5, 0.25), cutoff=1800), oct=-1, gain=0.11, pan=-0.2, rev=0.45, legato=0.7),
    bass=dict(inst='tri', oct=-2, gain=0.5, legato=0.5),
    pah=dict(kind='chord', inst='organ', voicing=(3, 5, 8), oct=-1, gain=0.3, legato=0.35, rev=0.3),
    drums=dict(kind='drums', gain=0.42, rev=0.25, dgain=dict(rattle=0.7, wood=0.5, kick=0.8, rim=0.5)),
  ),
  patterns=dict(
    bass="1-----", pah="--x-x-",
    drums=dict(kick="x-----", rim="--x-x-", rattle=["------", "----x-"]),
  ),
  sections=dict(
    I=dict(chords=[0, '4H', 0, '4H'], parts=dict(drums=dict(rattle=["x-----", "----x-"]))),
    A=dict(chords=[0, 0, '4H', '4H', 0, 0, 3, '4H', 0, 0, '4H', '4H', 0, 3, '4H', 0], parts=dict(lead=_bA, ghost=_bA)),
    B=dict(chords=[2, 2, 6, 6, 0, 0, '4H', '4H'], parts=dict(lead=[
        "5.....", "3.2.1.", "5.....", "3.2.1.", "3.4.5.", "8.7.5.", "2.3.4.", "5....."], ghost=None,
        drums=dict(kick="x-----", rim="--x-x-", wood="-x-x-x"))),
  ),
  form=['I', 'A', 'B', 'A'],
)

# 4 ─────────────────────────────────────────── Crystal Veins: shimmering, spacious
_cA = ["5.......3...2...", "3.......5.......", "5.......6...5...", "5.......--------",
       "8.......7...5...", "8.......7.......", "3...5...6...8...", "5...........----"]
TRACKS['crystal'] = dict(
  title='Glass Arteries', bpm=120, key=66, scale='aeolian', room=1.4, rev_level=1.0,
  parts=dict(
    lead=dict(inst='pulse', params=dict(duty=0.5, cutoff=2400, vib=(5.0, 0.2), a=0.02), oct=0, gain=0.26, pan=0.05, rev=0.45, dly=0.2, glide=True),
    harm=dict(inst='pulse', params=dict(duty=0.25, cutoff=2000, vib=(5.0, 0.15), a=0.03), oct=0, gain=0.1, pan=-0.3, rev=0.5),
    arp=dict(inst='glass', oct=1, gain=0.10, pan=-0.25, rev=0.55),
    ep=dict(inst='epiano', oct=0, gain=0.11, pan=0.3, rev=0.4),
    bass=dict(inst='sub', oct=-2, gain=0.4),
    pad=dict(kind='chord', inst='pad', params=dict(cutoff=2000, lfo=0.3, a=1.0, voices=4), voicing=(1, 3, 5, 8), oct=-1, gain=0.22, rev=0.8),
    drums=dict(kind='drums', gain=0.36, rev=0.3, dgain=dict(rim=0.55, hat=0.6)),
  ),
  patterns=dict(
    arp="1.3.5.8.5.3.5.8.", ep="--5---3---5---8-", bass="1.......1...5...", pad="x...............",
    drums=dict(kick="x.....x...x.....", rim="....x.......x...", hat="g.x.g.x.g.x.g.x."),
  ),
  sections=dict(
    I=dict(chords=[0, 0], parts=dict(drums=None, ep=None)),
    A=dict(chords=[0, 5, 2, 6, 0, 5, 2, 6], parts=dict(lead=_cA)),
    A2=dict(chords=[0, 5, 2, 6, 0, 5, 2, 6], parts=dict(lead=_cA, harm=sh(_cA, -2))),
    B=dict(chords=[3, 5, 2, 6, 3, 5, '4H', '4H'], parts=dict(lead=[
        "5.......4...3...", "3.......2...1...", "3...5...8...7...", "5...............",
        "5...6...8...a...", "8.......7...6...", "3...5...7...8...", "3..............."],
        drums=dict(kick="x.......x.......", rim="....x.......x...", hat="xgxgxgxgxgxgxgxg"))),
  ),
  form=['I', 'A', 'A2', 'B', 'A'],
)

# 5 ─────────────────────────────────────────── Flooded Tunnels: dub, echoes, drips
_wA = ["5.......3.2.1...", "3...............", "5...6...5...3...", "2.......--------",
       "8.......7.5.3...", "5.......3.......", "3...2...1...z...", "3..............."]
TRACKS['flooded'] = dict(
  title='Under the Drip', bpm=88, key=60, scale='aeolian', room=1.5, dly_steps=3, dly_fb=0.5,
  parts=dict(
    lead=dict(inst='pulse', params=dict(duty=0.5, cutoff=1700, vib=(4.5, 0.2), a=0.01), oct=0, gain=0.27, pan=0.0, rev=0.35, dly=0.45),
    drip=dict(inst='pluck', params=dict(bright=0.9, decay=0.993), oct=2, gain=0.6, pan=0.45, rev=0.5, dly=0.5),
    bass=dict(inst='sub', params=dict(drive=1.7), oct=-2, gain=0.4, glide=True, legato=0.95),
    pad=dict(kind='chord', inst='pad', params=dict(cutoff=850, lfo=0.6, a=1.2, r=1.5), voicing=(1, 3, 5), oct=-1, gain=0.16, rev=0.8),
    drums=dict(kind='drums', gain=0.42, rev=0.35, dly=0.25, dgain=dict(rim=0.5, hat=0.5, snare=0.8)),
  ),
  patterns=dict(
    drip=["------8-----5---", "--3---------8---", "----5-------3-8-", "--------8-------"],
    bass="1.......----1.5.", pad="x...............",
    drums=dict(kick="x.........x.....", snare="........x.......", hat="--g---g---g---g-", rim="......x.......x."),
  ),
  sections=dict(
    I=dict(chords=[0, 0], parts=dict(drums=dict(rim="......x.......x."))),
    A=dict(chords=[0, 5, 2, 6, 0, 5, 2, 6], parts=dict(lead=_wA)),
    B=dict(chords=[3, 0, 5, '4H', 3, 0, 5, '4H'], parts=dict(lead=[
        "5.......6...5...", "3...2...1.......", "5...6...8...7...", "3.......5.......",
        "8...7...6...5...", "3.......5.......", "6...5...3...1...", "1.......7......."])),
  ),
  form=['I', 'A', 'B', 'A'],
)

# 6 ─────────────────────────────────────────── Kobold Mines: pickaxe polka
_kA = ["1.1.3.5.8...5...", "6.5.3.1.2...----", "3.3.5.7.8...5...", "4.3.2.1.--------",
       "1.1.3.5.8...5...", "8.7.6.5.3...----", "3.5.7.8.7.5.3.1.", "1.......1.-.----"]
_kB = ["5...5.6.5...3...", "3...3.4.3...1...", "5...5.6.5...3...", "1.......--------",
       "5.6.5.3.5.6.8...", "8.7.5.3.2...1...", "1.3.5.7.8.7.5.3.", "1...----5...7..."]
TRACKS['mines'] = dict(
  title='Pickaxe Polka', bpm=138, key=67, scale='aeolian', room=0.9,
  parts=dict(
    lead=dict(inst='pluck', params=dict(bright=0.85, decay=0.994), oct=0, gain=1.2, pan=0.15, rev=0.15, legato=0.9),
    lead2=dict(inst='pulse', params=dict(duty=0.125, vib=(0, 0), s=0.4), oct=0, gain=0.11, pan=-0.15, legato=0.5, rev=0.1),
    accord=dict(inst='pulse', params=dict(duty=0.5, vib=(6.5, 0.22), cutoff=2200), oct=0, gain=0.12, pan=-0.35, rev=0.2),
    bass=dict(inst='tri', oct=-2, gain=0.45, legato=0.6),
    pah=dict(kind='chord', inst='pulse', params=dict(duty=0.25, vib=(0, 0)), voicing=(3, 5, 8), oct=-1, gain=0.12, legato=0.4, rev=0.1),
    drums=dict(kind='drums', gain=0.42, rev=0.12, dgain=dict(anvil=0.45, hat=0.45, snare=0.6)),
  ),
  patterns=dict(
    bass="1...----5...----", pah="----x-------x---",
    drums=dict(kick="x.......x.......", snare="....x.......x...", hat="x.g.x.g.x.g.x.g.", anvil=["--------------x-", "----------------"]),
  ),
  sections=dict(
    A=dict(chords=[0, 0, '4H', '4H', 0, 0, '4H', 0], parts=dict(lead=_kA, lead2=_kA)),
    B=dict(chords=[3, 0, '4H', 0, 5, 2, '4H', '4H'], parts=dict(lead=_kB, lead2=_kB)),
    B2=dict(chords=[3, 0, '4H', 0, 5, 2, '4H', '4H'], parts=dict(lead=_kB, lead2=_kB, accord=sh(_kB, -2),
        drums=dict(kick="x.......x.......", snare="....x.......x.x.", hat="x.g.x.g.x.g.x.g.", anvil="------x-------x-"))),
  ),
  form=['A', 'B', 'A', 'B2'],
)

# 7 ─────────────────────────────────────────── Obsidian Forge: driving, relentless
_oA = ["1-1-8---5--4-3--", "3.3.5.6.5...3...", "3.3.5.6.8...6.5.", "5.......4.3.2.1.",
       "1-1-8---5--4-3--", "5.5.6.5.3...1...", "1.2.3.5.6...5...", "3...5...7...8..."]
TRACKS['forge'] = dict(
  title='Heart of the Forge', bpm=152, key=64, scale='aeolian', room=0.9,
  parts=dict(
    lead=dict(inst='saw', params=dict(drive=2.2, cutoff=3200), oct=0, gain=0.38, pan=0.1, rev=0.2, dly=0.1),
    harm=dict(inst='pulse', params=dict(duty=0.25, drive=1.5, vib=(5.5, 0.15)), oct=0, gain=0.1, pan=-0.25, rev=0.2),
    bass=dict(inst='pulse', params=dict(duty=0.5, drive=2.0, cutoff=900, vib=(0, 0), s=0.8), oct=-2, gain=0.3, legato=0.7),
    sub=dict(inst='sub', oct=-2, gain=0.3),
    stab=dict(kind='chord', inst='saw', params=dict(drive=2.5, cutoff=2200, vib=(0, 0)), voicing=(1, 5, 8), oct=-1, gain=0.11, legato=0.3, rev=0.15),
    drums=dict(kind='drums', gain=0.36, rev=0.12, dgain=dict(hat=0.45, anvil=0.5, crash=0.6, kick=1.0)),
  ),
  patterns=dict(
    bass="1-181-181-181-58", sub="1.......1.......",
    drums=dict(kick="x...x...x...x.x.", snare="....X.......X...", hat="xgxgxgxgxgxgxgxg"),
  ),
  sections=dict(
    I=dict(chords=[0, 0], parts=dict(drums=dict(kick="x...x...x...x...", hat="xgxgxgxgxgxgxgxg"))),
    A=dict(chords=[0, 5, 6, 0, 0, 5, '1P', '4H'], parts=dict(lead=_oA,
        drums=dict(kick="x...x...x...x.x.", snare="....X.......X...", hat="xgxgxgxgxgxgxgxg", crash=["x...............", "................"]))),
    A2=dict(chords=[0, 5, 6, 0, 0, 5, '1P', '4H'], parts=dict(lead=_oA, harm=sh(_oA, 2))),
    B=dict(chords=[3, 0, 5, '4H', 3, 0, 5, '4H'], parts=dict(stab="x--x--x---x--x--", lead=[
        "8...7...5...3...", "5...4...3...1...", "1.3.5.8.7.5.3.1.", "3.......5...4...",
        "8.8.a.8.7...5...", "5.5.6.5.3...1...", "3.5.8.7.5.3.5.8.", "7.......8......."],
        drums=dict(kick="x..x..x.x..x..x.", snare="....X.......X..g", hat="xgxgxgxgxgxgxgxg", anvil="....x.......x..."))),
  ),
  form=['I', 'A', 'A2', 'B', 'A'],
)

# 8 ─────────────────────────────────────────── Wyrm's Antechamber: the climax
_dA = ["8...8.7.5...3.5.", "3...3.4.5...3.1.", "3...3.4.5...6.5.", "3...........5.7.",
       "8.a.8.7.5.3.1.3.", "5.6.5.3.1.3.5.8.", "5.4.3.2.1...3...", "3.......2......."]
TRACKS['ante'] = dict(
  title="The Wyrm's Gaze", bpm=168, key=62, scale='aeolian', room=1.5,
  parts=dict(
    lead=dict(inst='pulse', params=dict(duty=0.5, drive=1.3, cutoff=3500, vib=(6.0, 0.2)), oct=0, gain=0.24, pan=0.08, rev=0.25, dly=0.08),
    harm=dict(inst='pulse', params=dict(duty=0.25, cutoff=2600, vib=(6.0, 0.15)), oct=0, gain=0.11, pan=-0.25, rev=0.3),
    choir=dict(kind='chord', inst='choir', voicing=(1, 3, 5), oct=0, gain=0.28, rev=0.6),
    organ=dict(kind='chord', inst='organ', voicing=(1, 5, 8, 10), oct=-1, gain=0.13, rev=0.5),
    bells=dict(inst='bell', oct=1, gain=0.12, pan=0.35, rev=0.6),
    bass=dict(inst='pulse', params=dict(duty=0.5, drive=2.5, cutoff=1100, vib=(0, 0), s=0.8), oct=-2, gain=0.28, legato=0.6),
    sub=dict(inst='sub', oct=-2, gain=0.3),
    drums=dict(kind='drums', gain=0.36, rev=0.25, dgain=dict(taiko=1.0, taikohi=0.7, hat=0.4, snare=0.6, crash=0.6)),
  ),
  patterns=dict(
    choir="x...............", organ="x.......x.......", bass="1.1.1.8.1.1.5.8.", sub="1...............",
    drums=dict(taiko="x.....x...x.....", taikohi="....x.......x.x.", snare="....X.......X...", hat="x.x.x.x.x.x.x.x."),
  ),
  sections=dict(
    I=dict(chords=[0, '4H'], parts=dict(bass=None, drums=dict(taiko="x.....x...x.....", taikohi="....x.......xxxx"))),
    A=dict(chords=[0, 5, 6, '4H', 0, 5, 3, '4H'], parts=dict(lead=_dA,
        drums=dict(taiko="x.....x...x.....", taikohi="....x.......x.x.", snare="....X.......X...", hat="x.x.x.x.x.x.x.x.", crash=["x...............", "................"]))),
    A2=dict(chords=[0, 5, 6, '4H', 0, 5, 3, '4H'], parts=dict(lead=_dA, harm=sh(_dA, -2), bells=["8...............", "5..............."])),
    B=dict(chords=[3, 0, 5, '4H', 3, 0, '1P', '4H'], parts=dict(bells="8.......5.......", lead=[
        "8.......7...5...", "5.......4...3...", "3.......5...6...", "3...............",
        "8.7.8.a.8.7.5...", "5.4.5.8.5.4.3...", "1.3.5.8.7.5.3.1.", "3.....5.....7..."])),
  ),
  form=['I', 'A', 'A2', 'B', 'A'],
)

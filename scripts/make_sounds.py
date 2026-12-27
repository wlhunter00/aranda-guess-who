"""Synthesizes every game sound into public/sounds/ (needs numpy, scipy, ffmpeg).

Run: python3 scripts/make_sounds.py
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "public" / "sounds"
rng = np.random.default_rng(7)


def t(dur):
    return np.arange(int(SR * dur)) / SR


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def noise(dur, lo=None, hi=None):
    x = rng.standard_normal(int(SR * dur))
    if lo and hi:
        sos = butter(2, [lo, hi], "bandpass", fs=SR, output="sos")
    elif lo:
        sos = butter(2, lo, "highpass", fs=SR, output="sos")
    elif hi:
        sos = butter(2, hi, "lowpass", fs=SR, output="sos")
    else:
        return x
    return sosfilt(sos, x)


def fade(x, a=0.002, r=0.01):
    x = x.copy()
    na, nr = max(1, int(SR * a)), max(1, int(SR * r))
    x[:na] *= np.linspace(0, 1, na)
    x[-nr:] *= np.linspace(1, 0, nr)
    return x


def mix(dur, *parts):
    """parts: (start_seconds, samples, gain)"""
    out = np.zeros(int(SR * dur))
    for start, x, gain in parts:
        i = int(SR * start)
        x = x[: max(0, len(out) - i)]
        out[i : i + len(x)] += x * gain
    return out


def marimba(midi, dur=0.5, decay=9.0):
    f, tt = hz(midi), t(dur)
    x = np.sin(2 * np.pi * f * tt) * np.exp(-decay * tt)
    x += 0.35 * np.sin(2 * np.pi * 4 * f * tt) * np.exp(-decay * 3 * tt)
    x += 0.12 * np.sin(2 * np.pi * 9.2 * f * tt) * np.exp(-decay * 6 * tt)
    return fade(x, 0.002, 0.02)


def bell(midi, dur=1.0, decay=4.0):
    f, tt = hz(midi), t(dur)
    x = np.zeros_like(tt)
    for ratio, amp, d in ((1, 1, 1), (2, 0.5, 1.4), (3.01, 0.25, 2.2), (4.2, 0.12, 3), (5.4, 0.06, 4)):
        x += amp * np.sin(2 * np.pi * f * ratio * tt) * np.exp(-decay * d * tt)
    return fade(x, 0.003, 0.03)


def soft(midi, dur=0.6, bend=0.0):
    """Rounded, slightly hollow tone for the gentler cues."""
    tt = t(dur)
    f = hz(midi) * 2 ** (bend * (tt / dur) ** 2 / 12)
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) + 0.3 * np.sin(3 * ph) + 0.08 * np.sin(5 * ph)
    env = np.minimum(tt / 0.012, 1) * np.exp(-4.5 * tt)
    return fade(x * env, 0.002, 0.04)


def swish(dur, lo, hi, peak=0.6):
    x = noise(dur, lo, hi)
    p = np.linspace(0, 1, len(x))
    env = np.where(p < peak, (p / peak) ** 2, ((1 - p) / (1 - peak)) ** 1.5)
    return x * env


def clack(body=170, bright=1.0):
    """Plastic tile hitting its stop."""
    tt = t(0.09)
    f = body * (1 + 0.9 * np.exp(-tt * 60))
    thump = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 55)
    res = sum(a * np.sin(2 * np.pi * fr * tt) * np.exp(-tt * d) for fr, a, d in ((1150, 0.5, 90), (1930, 0.35, 120), (3100, 0.2, 160)))
    tick = noise(0.09, lo=2500) * np.exp(-tt * 220)
    return fade(thump + bright * (res + 0.6 * tick), 0.0005, 0.01)


def flip():
    return mix(0.22, (0, swish(0.1, 1500, 6500, 0.75), 0.35), (0.085, clack(), 1.0))


def unflip():
    return mix(0.2, (0, swish(0.09, 2000, 8000, 0.4), 0.4), (0.07, clack(240, 0.7), 0.7))


def deal():
    tt = t(0.05)
    pat = np.sin(2 * np.pi * 130 * tt) * np.exp(-tt * 70)
    return mix(0.16, (0, swish(0.11, 2200, 9000, 0.5), 0.6), (0.085, pat, 0.5), (0.085, noise(0.05, lo=3000) * np.exp(-tt * 150), 0.25))


def tap():
    tt = t(0.05)
    x = np.sin(2 * np.pi * 1500 * tt) * np.exp(-tt * 110) + 0.4 * noise(0.05, lo=4000) * np.exp(-tt * 300)
    return fade(x, 0.0005, 0.01)


def select():
    tt = t(0.12)
    f = 520 + 420 * np.exp(-tt * 45)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 38)
    return mix(0.14, (0, fade(x, 0.001, 0.02), 1.0), (0, tap(), 0.25))


def question():
    return mix(0.55, (0, marimba(76, 0.3), 0.8), (0.11, marimba(81, 0.42, 8), 1.0))


def yes():
    return mix(0.8, (0, bell(79, 0.5, 6), 0.7), (0.1, bell(84, 0.7, 5), 1.0))


def no():
    return mix(0.75, (0, soft(67, 0.35), 0.9), (0.15, soft(63, 0.58, bend=-0.6), 1.0))


def turn():
    return mix(0.6, (0, bell(81, 0.6, 7), 0.8), (0, bell(88, 0.5, 9), 0.25))


def tick():
    """Last seconds of a turn: one dry woodblock knock."""
    return mix(0.12, (0, marimba(91, 0.1, 42), 1.0), (0, tap(), 0.3))


def timeup():
    """The clock ran out: three quick steps down."""
    return mix(0.75, (0, marimba(79, 0.2, 14), 0.9), (0.1, marimba(74, 0.22, 13), 0.9), (0.2, marimba(67, 0.5, 7), 1.0), (0.2, soft(55, 0.45, bend=-1.5), 0.5))


def reveal():
    n = int(SR * 0.55)
    swell = noise(0.55, lo=1800) * np.linspace(0, 1, n) ** 3
    parts = [(0, fade(swell, 0.01, 0.03), 0.22)]
    for i, m in enumerate((72, 76, 79, 84)):
        parts.append((0.3 + i * 0.065, marimba(m, 0.5, 7), 0.6))
    for m, g in ((84, 0.6), (88, 0.4), (91, 0.35)):
        parts.append((0.56, bell(m, 1.0, 3.2), g))
    return mix(1.6, *parts)


def win():
    parts = []
    for i, m in enumerate((67, 72, 76, 79)):
        parts.append((i * 0.115, marimba(m, 0.4, 8), 0.8))
        parts.append((i * 0.115, bell(m + 12, 0.4, 8), 0.3))
    for m, g in ((72, 0.5), (76, 0.5), (79, 0.5), (84, 0.8)):
        parts.append((0.46, bell(m, 1.8, 2.2), g))
    for i, m in enumerate((96, 91, 100, 93, 103, 96)):
        parts.append((0.62 + i * 0.13, bell(m, 0.5, 9), 0.16))
    return mix(2.4, *parts)


def lose():
    parts = [(0, soft(69, 0.5), 0.9), (0.3, soft(65, 0.5), 0.9), (0.6, soft(62, 1.1, bend=-1.0), 1.0), (0.6, soft(50, 1.1, bend=-1.0), 0.5)]
    return mix(1.8, *parts)


def music():
    """8 bars at 92 bpm; tails wrap to the start so the loop has no seam."""
    beat = 60 / 92
    length = int(SR * beat * 32)
    buf = np.zeros(length + SR * 4)

    def put(start, x, gain):
        i = int(SR * start)
        buf[i : i + len(x)] += x * gain

    chords = [(48, (60, 64, 67)), (45, (60, 64, 69)), (41, (60, 65, 69)), (43, (59, 62, 67))] * 2
    melody = [
        (0, 79), (1.5, 76), (2, 72), (4, 76), (5.5, 72), (6, 69), (8, 77), (9.5, 72), (10, 69),
        (12, 74), (13, 71), (14, 67), (16, 79), (17.5, 84), (18, 79), (20, 76), (21.5, 81), (22, 76),
        (24, 77), (25, 76), (25.5, 72), (26, 69), (28, 71), (29, 74), (30, 79),
    ]
    for bar, (root, notes) in enumerate(chords):
        b0 = bar * 4 * beat
        tt = t(4 * beat + 1.2)
        env = np.minimum(tt / 0.9, 1) * np.minimum((tt[-1] - tt) / 1.2, 1)
        pad = sum(np.sin(2 * np.pi * hz(n) * tt) + 0.2 * np.sin(4 * np.pi * hz(n) * tt) for n in notes)
        put(b0, pad * env, 0.05)
        for b in (0, 2.5):
            put(b0 + b * beat, soft(root, 1.4), 0.4)
        arp = [notes[0], notes[1], notes[2], notes[1] + 12, notes[2], notes[1], notes[0] + 12, notes[1]]
        for i, n in enumerate(arp):
            put(b0 + i * beat / 2, marimba(n, 0.6, 7), 0.16 if i % 2 else 0.22)
    for b, n in melody:
        put(b * beat, bell(n, 1.6, 3.0), 0.2)
    out = buf[:length].copy()
    tail = buf[length:]
    out[: len(tail)] += tail
    return out


SFX = {
    "flip": flip, "unflip": unflip, "deal": deal, "click": tap, "select": select, "question": question,
    "yes": yes, "no": no, "turn": turn, "reveal": reveal, "win": win, "lose": lose,
    "tick": tick, "timeup": timeup,
}


def encode(name, x, peak, args_by_ext):
    x = x / np.max(np.abs(x)) * peak
    with tempfile.TemporaryDirectory() as tmp:
        wav = str(Path(tmp) / "sound.wav")
        wavfile.write(wav, SR, (x * 32767).astype(np.int16))
        for ext, args in args_by_ext.items():
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-ac", "1", "-map_metadata", "-1", *args, str(OUT / f"{name}.{ext}")],
                check=True,
            )


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    only = sys.argv[1:]
    for name, fn in SFX.items():
        if only and name not in only:
            continue
        encode(name, fn(), 0.8, {"mp3": ["-c:a", "libmp3lame", "-b:a", "96k"]})
    if not only:
        encode("music", music(), 0.5, {"webm": ["-c:a", "libopus", "-b:a", "48k"], "mp3": ["-c:a", "libmp3lame", "-b:a", "80k"]})
    for p in sorted(OUT.iterdir()):
        print(f"{p.name:14s} {p.stat().st_size / 1024:6.1f} KB")

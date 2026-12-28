"""Cuts, tunes and levels the guitar clips in public/audio/notes from the
University of Iowa recordings (https://theremin.music.uiowa.edu/MISguitar.html).

Usage: python scripts/build-samples.py <folder of .aif files> <output folder>
Needs numpy, scipy and ffmpeg. The folder must hold the "Guitar.mf.*" files
named in FILES, and "Guitar.ff.sulA.C3B3.aif".

Each file is one string played up the neck, one note per fret. For every note:
find where it starts, measure how far it is from equal temperament at A = 440,
shift it by that much, match its loudness to the others, and save an MP3.
"""
import os
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.signal import butter, lfilter, resample_poly, sosfiltfilt

RATE = 44100
OPEN_STRINGS = [40, 45, 50, 55, 59, 64]
FILES = {
    0: ['sulE.E2B2', 'sulE.C3B3'],
    1: ['sulA.A2B2', 'sulA.C3B3', 'sulA.C4E4'],
    2: ['sulD.D3B3', 'sulD.C4Ab4'],
    3: ['sulG.G3B3', 'sulG.C4B4', 'sulG.C5Db5'],
    4: ['sulB.B3', 'sulB.C4B4', 'sulB.C5Gb5'],
    5: ['sul_E.E4B4', 'sul_E.C5B5'],
}
# On the A string, frets 10 and 11 are nearly muted in the medium take, so they
# come from the loud one. Fret 12 dies away at once in both, so it is fret 10
# raised two semitones.
LOUD_TAKE = {(1, 10), (1, 11)}
SKIP = {(1, 12)}
ALSO_MAKES = {(1, 10): (12, 2)}
# The loud take starts on its first note, with no silence before it.
STARTS_AT_ONCE = {('sulA.C3B3', 'ff')}

SEMITONE = {'C': 0, 'Db': 1, 'D': 2, 'Eb': 3, 'E': 4, 'F': 5, 'Gb': 6, 'G': 7, 'Ab': 8, 'A': 9, 'Bb': 10, 'B': 11}
# the recordings carry room rumble below the lowest note
RUMBLE_FILTER = butter(6, 62, 'hp', fs=RATE, output='sos')


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def period_of(midi):
    return RATE / (440 * 2 ** ((midi - 69) / 12))


def mismatch(x, lag, window):
    """0 when x repeats exactly after `lag` samples, about 1 when it doesn't."""
    a, b = x[:window], x[lag:lag + window]
    return np.sum((a - b) ** 2) / (np.sum(a ** 2) + np.sum(b ** 2) + 1e-15)


def cents_off(x, midi):
    """Median distance from equal temperament over the first second, in cents."""
    period = period_of(midi)
    low, high = period * 2 ** (-0.8 / 12), period * 2 ** (0.8 / 12)
    cycles = 1 if period > 300 else 4 if period > 90 else 8  # more cycles, finer reading
    first, last = int(low * cycles), int(np.ceil(high * cycles))
    window = max(4096, int(8 * period))
    readings = []
    for t in (0.12, 0.2, 0.3, 0.45, 0.6, 0.8, 1.0):
        part = x[int(t * RATE):int(t * RATE) + window + last + 3]
        if len(part) < window + last + 3:
            continue
        d = np.array([mismatch(part, lag, window) for lag in range(first - 1, last + 2)])
        i = 1 + int(np.argmin(d[1:-1]))
        curve = d[i - 1] + d[i + 1] - 2 * d[i]
        nudge = np.clip((d[i - 1] - d[i + 1]) / (2 * curve), -1, 1) if curve > 1e-12 else 0
        readings.append(1200 * np.log2(RATE * cycles / (first - 1 + i + nudge) / 440) - 100 * (midi - 69))
    return float(np.median(readings))


def k_weighted(x):
    """The ear-weighting of ITU-R BS.1770, so clips match in loudness and not just level."""
    x = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x)
    return lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], x)


def find_starts(x):
    hop = 220
    n = len(x) // hop
    db = 20 * np.log10(np.sqrt(np.mean(x[:n * hop].reshape(n, hop) ** 2, axis=1)) + 1e-9)
    loudest = np.percentile(db, 99.7)
    starts, i = [], 0
    while i < len(db) - 20:
        peak = db[i:i + 8].max()
        before = db[max(0, i - 10):i].mean() if i else -120
        if peak > loudest - 20 and peak - before > 12:
            starts.append(max(0, i - 1) * hop)
            i += int(RATE / hop)
        else:
            i += 1
    return starts


def skip_pick_noise(x, start, midi):
    """Moves `start` on to where the string itself is sounding."""
    period = period_of(midi)
    window = int(max(1200, 3 * period))
    for at in range(start, start + int(1.2 * RATE), 220):
        part = x[at:at + window + int(period * 1.05) + 4]
        if min(mismatch(part, lag, window) for lag in range(int(period * 0.97), int(period * 1.03) + 2)) < 0.12:
            return max(start, at - 440)
    raise ValueError(f'no steady note for MIDI {midi} at {start / RATE:.2f} s')


def cut(x, start, starts):
    peak = np.abs(x[start:start + 4410]).max()
    begin = max(0, start - 200)
    first_sound = int(np.argmax(np.abs(x[begin:begin + 6000]) > peak * 0.05))
    begin = max(0, begin + first_sound - 60)
    following = [s for s in starts if s > start + RATE]
    return x[begin:min(begin + int(3.3 * RATE), following[0] - 400 if following else len(x))]


def finish(note, ratio):
    """Resamples by `ratio`, fades both ends and evens out the loudness."""
    fine = resample_poly(note, 4, 1)
    z = np.interp(np.arange(0, len(note) - 1, ratio) * 4, np.arange(len(fine)), fine)[:int(2.9 * RATE)]
    z[:60] *= np.linspace(0, 1, 60)
    fade = int(0.7 * RATE)
    z[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    z *= 0.115 / np.sqrt(np.mean(k_weighted(z)[:int(0.4 * RATE)] ** 2))
    return z * min(1, 0.89 / np.abs(z).max())


def convert(job):
    source, out, string, name, take = job
    x = sosfiltfilt(RUMBLE_FILTER, load(f'{source}/Guitar.{take}.{name}.aif'))
    notes = re.findall(r'([A-G]b?)(\d)', name.split('.')[1])
    low, high = (SEMITONE[n] + 12 * (int(octave) + 1) for n, octave in (notes[0], notes[-1]))
    starts = ([0] if (name, take) in STARTS_AT_ONCE else []) + find_starts(x)
    if len(starts) != high - low + 1:
        raise ValueError(f'{name} ({take}): found {len(starts)} notes, expected {high - low + 1}')
    report = []
    for midi, start in zip(range(low, high + 1), starts):
        spot = (string, midi - OPEN_STRINGS[string])
        if spot[1] > 12 or spot in SKIP or (spot in LOUD_TAKE) != (take == 'ff'):
            continue
        note = cut(x, skip_pick_noise(x, start, midi), starts)
        off = cents_off(note, midi)
        for fret, raised in [(spot[1], 0)] + ([ALSO_MAKES[spot]] if spot in ALSO_MAKES else []):
            path = f'{out}/{string}-{fret}.mp3'
            pcm = (finish(note, 2 ** ((100 * raised - off) / 1200)) * 32767).astype('<i2').tobytes()
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-q:a', '4', '-ac', '1', path], input=pcm, check=True)
            report.append((f'{string}-{fret}', off, cents_off(load(path), midi + raised)))
    return report


if __name__ == '__main__':
    source, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    jobs = [(source, out, s, name, 'mf') for s, names in FILES.items() for name in names] + [(source, out, 1, 'sulA.C3B3', 'ff')]
    with ProcessPoolExecutor() as pool:
        clips = [clip for report in pool.map(convert, jobs) for clip in report]
    missing = {f'{s}-{f}' for s in range(6) for f in range(13)} - {c[0] for c in clips}
    print(f'{len(clips)} clips, missing: {sorted(missing) or "none"}')
    print(f'recorded {min(c[1] for c in clips):.1f} to {max(c[1] for c in clips):.1f} cents from pitch, saved {min(c[2] for c in clips):.1f} to {max(c[2] for c in clips):.1f}')

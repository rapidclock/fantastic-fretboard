"""Cuts, tunes and levels the recordings of Jam Mode's band, in src/audio/band.

Usage: python scripts/build-band.py <folder of sources> <output folder>
Needs numpy, scipy and ffmpeg. The folder of sources must hold four folders:

drums      Virtuosity Drums by Versilian Studios and Karoryfer Lecolds, played by
           Austin McMahon, CC0 (https://versilian-studios.com/virtuosity-drums/).
           The .flac files, such as "oh_hh_closed_vl2_rr1.flac": microphone and take.
electric   "Bass Guitar YR" by FreePats, CC0 (https://freepats.zenvoid.org/ElectricGuitar/clean-electric-bass.html).
           The .flac files of samples/finger.
guitar     "Electric Guitar FSBS (clean)" by FreePats, CC0
           (https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html).
           The .flac files of samples/bridge.
upright    The double bass of the University of Iowa Electronic Music Studios, 2012,
           played by Mike White (https://theremin.music.uiowa.edu/MIS.html), free
           for any project. The "Bass.pizz.sul*.mf.*.mono.aif" files named in SCALES.

Every note and every hit is cut out, made even in tone, and faded before it has
died away by itself. The notes are also tuned to A = 440. The drums of one kit keep
their natural balance, and the notes of one instrument get the same loudness.
"""
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from scipy.signal import butter, lfilter, resample_poly, sosfilt, sosfiltfilt

RATE = 44100

# Each hit is a mix of several microphones: one near the drum, two overhead and one in the room
CYMBALS = {'oh': 1.0, 'mid': 0.45}
KICK = {'kickmic': 0.62, 'oh': 0.9, 'mid': 0.7}
SNARE = {'snaremic': 0.55, 'oh': 0.8, 'mid': 0.35}
# lane, microphones, seconds, how it is treated, and the takes from soft to hard
HITS = [
    ('kick', KICK, 0.5, lambda x: shelf(bell(bell(low_cut(x, 32), 68, 3, 1.0), 320, -5, 0.9), 2200, 7),
     [[f'kick_snon_vl{v}_rr{r}' for r in (1, 2, 3)] for v in (3, 4)]),
    ('snare', SNARE, 0.55, lambda x: shelf(bell(low_cut(x, 90), 210, 2, 1.1), 5000, 3),
     [[f'snare_center_vl{v}' for v in takes] for takes in ((10, 14), (22, 24, 26), (30, 32, 34))]),
    ('rim', SNARE, 0.4, lambda x: shelf(low_cut(x, 140), 3000, 3),
     [[f'snare_crossstick_vl{v}' for v in takes] for takes in ((8, 10), (12, 14))]),
    ('hat', CYMBALS, 0.3, lambda x: shelf(low_cut(x, 320), 7000, 2),
     [[f'hh_closed_vl{v}_rr{r}' for r in (1, 2, 3, 4)] for v in (2, 3, 4)]),
    ('foot', CYMBALS, 0.35, lambda x: low_cut(x, 380),
     [[f'hh_pedal_vl{v}_rr{r}' for r in (1, 2, 3)] for v in (2, 3)]),
    ('open', CYMBALS, 0.7, lambda x: low_cut(x, 320), [[f'hh_half_vl3_rr{r}' for r in (1, 2)]]),
    ('ride', CYMBALS, 1.7, lambda x: low_cut(x, 280),
     [[f'ride_ride_vl{v}_rr{r}' for r in takes] for v, takes in ((1, (1, 2, 3, 4)), (2, (1, 2, 3, 4)), (3, (1, 2, 3)))]),
    ('crash', CYMBALS, 2.6, lambda x: low_cut(x, 200), [[f'crash_crash_vl3_rr{r}' for r in (1, 2)]]),
]
# The lowest octave of the electric bass, as MIDI numbers
ELECTRIC = {28 + i: name for i, name in enumerate(['E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B', 'C', 'C#', 'D', 'D#'])}
# The guitar's notes: two takes played firmly, and one softly where there is one
GUITAR = {40: 'E2_s1', 41: 'F2_s1', 45: 'A2_s2', 48: 'C3_s2', 50: 'D3_s3', 52: 'E3_s3', 55: 'G3_s4', 59: 'B3_s5', 61: 'C#4_s5', 64: 'E4_s6', 67: 'G4_s6'}
# The double bass was played in scales, a string at a time: string, first and last note, and the notes that are used
SCALES = [('E', 'E1B1', range(28, 33)), ('A', 'A1B1', range(33, 36)), ('A', 'C2B2', range(36, 38)), ('D', 'D2B2', range(38, 43)), ('G', 'G2B2', range(43, 48))]
SEMITONE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def load(path, channels=1):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', str(channels), '-ar', str(RATE), '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(np.float64)
    return x if channels == 1 else x.reshape(-1, channels)


def save(x, path, kbps):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    channels = 1 if x.ndim == 1 else 2
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', str(channels), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-write_xing', '1', path],
                   input=x.astype(np.float32).tobytes(), check=True)


def low_cut(x, hertz):
    return sosfilt(butter(2, hertz, 'hp', fs=RATE, output='sos'), x, axis=0)


def bell(x, hertz, db, q):
    """Louder or softer around one frequency."""
    a, w = 10 ** (db / 40), 2 * np.pi * hertz / RATE
    alpha, c = np.sin(w) / (2 * q), np.cos(w)
    return lfilter(np.array([1 + alpha * a, -2 * c, 1 - alpha * a]) / (1 + alpha / a), [1, -2 * c / (1 + alpha / a), (1 - alpha / a) / (1 + alpha / a)], x, axis=0)


def shelf(x, hertz, db):
    """Louder or softer from one frequency up."""
    a, w = 10 ** (db / 40), 2 * np.pi * hertz / RATE
    c, r = np.cos(w), 2 * np.sqrt(a) * (np.sin(w) / 2 * np.sqrt(2))
    up = np.array([a * ((a + 1) + (a - 1) * c + r), -2 * a * ((a - 1) + (a + 1) * c), a * ((a + 1) + (a - 1) * c - r)])
    down = np.array([(a + 1) - (a - 1) * c + r, 2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - r])
    return lfilter(up / down[0], down / down[0], x, axis=0)


def loudness(x, seconds):
    """As ITU-R BS.1770 measures it, over the first moments."""
    x = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x[:int(seconds * RATE)], axis=0)
    x = lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], x, axis=0)
    return -0.691 + 10 * np.log10(np.sum((x ** 2).mean(axis=0)) + 1e-12)


def begin(x, part):
    """The first sample that reaches this part of the loudest one."""
    size = np.abs(x) if x.ndim == 1 else np.abs(x).max(axis=1)
    return int(np.argmax(size > part * size[:int(0.25 * RATE)].max()))


def ends(x, rise, seconds, fade):
    """Keeps so many seconds, comes in over `rise` samples and goes out over this part of them."""
    x = x[:int(seconds * RATE)].copy()
    size = int(min(len(x), fade * seconds * RATE))
    out, up = np.cos(np.linspace(0, np.pi / 2, size)) ** 2, np.linspace(0, 1, rise)
    x[-size:] *= out if x.ndim == 1 else out[:, None]
    x[:rise] *= up if x.ndim == 1 else up[:, None]
    return x


def ear(hertz):
    """How much of a tone the ear takes in, next to one of 1000 Hz: the A-weighting."""
    f = hertz ** 2
    return 1.2589 * 12194 ** 2 * f ** 2 / ((f + 20.6 ** 2) * np.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2))


def cents_off(x, midi, reach):
    """How sharp a note is heard in the first half second or so after the attack. The overtones of a thick
    string are further apart than they should be, and the body of a double bass pulls some of them up or
    down, so this is the middle of all, each with the weight that the ear gives it."""
    start = begin(x, 0.2) + int(0.05 * RATE)
    part = x[start:start + int(0.6 * RATE)]
    size = 2 ** 19
    loud = np.abs(np.fft.rfft(part * np.hanning(len(part)), size))
    found = []
    for hertz in 440 * 2 ** ((midi - 69) / 12) * np.arange(1, 13):
        low, high = (int(hertz * 2 ** (cents / 1200) * size / RATE) for cents in (-reach, reach))
        top = low + int(np.argmax(loud[low:high + 1]))
        if hertz < 2500 and low < top < high:
            found.append((1200 * np.log2(top * RATE / size / hertz), (loud[top] * ear(hertz)) ** 0.6))
    cents, weights = np.array(found).T
    return np.sum(cents * weights) / np.sum(weights)


def tuned(x, midi):
    fine = resample_poly(x, 4, 1)

    def lower(cents):
        return np.interp(np.arange(0, len(x) - 1, 2 ** (-cents / 1200)) * 4, np.arange(len(fine)), fine)

    off = 0
    for reach in (80, 60, 50, 50):  # the nearer it is, the better its overtones can be told apart
        off += cents_off(lower(off), midi, reach)
    return lower(off)


def drums(source, out):
    def cut(job):
        name, take, microphones, seconds, treat = job
        parts = [load(f'{source}/{microphone}_{take}.flac', 2) * gain for microphone, gain in microphones.items()]
        size = min(map(len, parts))
        x = treat(sum(part[:size] for part in parts))
        return name, ends(x[max(0, begin(x, 0.25) - int(0.002 * RATE)):], 30, seconds, 0.3)

    jobs = [(f'{lane}-{layer}-{i}', take, microphones, seconds, treat) for lane, microphones, seconds, treat, layers in HITS for layer, takes in enumerate(layers) for i, take in enumerate(takes)]
    hits = list(ThreadPoolExecutor(4).map(cut, jobs))
    loudest = max(np.abs(x).max() for _, x in hits)
    for name, x in hits:
        save(x / loudest * 0.95, f'{out}/{name}.mp3', 128)


def even(x, db, seconds, most=0.97):
    """This loud, unless it would then be too loud for the file."""
    x = x * 10 ** ((db - loudness(x, seconds)) / 20)
    return x / max(1, np.abs(x).max() / most)


def electric(source, out):
    for midi, name in ELECTRIC.items():
        x = low_cut(tuned(load(f'{source}/{name}.flac'), midi), 30)
        x = x[max(0, begin(x, 0.2) - 60):]
        x = x / np.abs(x).max()
        x = 0.5 * x + 0.5 * np.tanh(1.7 * x) / np.tanh(1.7)  # a little as from an amplifier
        x = ends(shelf(bell(x, 750, 3, 0.8), 1800, -2), 40, 2.8, 0.35)
        save(even(x, -16, 0.7), f'{out}/{midi}.mp3', 80)


def guitar(source, out):
    for midi, name in GUITAR.items():
        for end, take in (('0', '_01'), ('1', '_02'), ('s', '_soft_01')):
            path = f'{source}/{name}{take}.flac'
            if not os.path.exists(path):
                continue
            x = load(path)
            x = low_cut(tuned(x[max(0, begin(x, 0.2) - 200):], midi), 75)
            x = x[max(0, begin(x, 0.2) - 70):]
            x = even(x / np.abs(x).max(), -20, 0.5)
            save(ends(x, 40, 2.8, 0.4), f'{out}/{midi}-{end}.mp3', 64)


def starts(x, count):
    """Where each note of a scale begins, in hundredths of a second."""
    hop = RATE // 100
    n = len(x) // hop
    db = 20 * np.log10(np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9)
    for rise in range(18, 4, -1):
        found, i = [], 3
        while i < len(db) - 5:
            if db[i:i + 3].max() - np.median(db[max(0, i - 8):i]) > rise and db[i:i + 5].max() > db.max() - 22:
                found.append(i)
                i += 55
            else:
                i += 1
        if len(found) >= count:
            break
    return [i * hop for i in found]


def upright(source, out):
    for string, scale, used in SCALES:
        first, last = (SEMITONE[letter] + 12 * (int(octave) + 1) for letter, octave in re.findall(r'([A-G])(\d)', scale))
        x = load(f'{source}/Bass.pizz.sul{string}.mf.{scale}.mono.aif')
        at = starts(x, last - first + 1)
        for k, midi in enumerate(range(first, last + 1)):
            if midi not in used:
                continue
            note = tuned(x[max(0, at[k] - 2000):at[k + 1] - 900 if k + 1 < len(at) else len(x)], midi)
            note = sosfiltfilt(butter(2, 34, 'hp', fs=RATE, output='sos'), note)
            note = note[max(0, begin(note, 0.2) - 100):]
            note = bell(shelf(note / np.abs(note).max(), 1500, 4), 180, -2, 0.8)
            save(even(ends(note, 60, 2.4, 0.4), -16, 0.7), f'{out}/{midi}.mp3', 80)


if __name__ == '__main__':
    source, target = sys.argv[1:]
    for cut in (drums, electric, guitar, upright):
        cut(f'{source}/{cut.__name__}', f'{target}/{cut.__name__}')
        files = os.listdir(f'{target}/{cut.__name__}')
        print(f'{cut.__name__}: {len(files)} recordings')

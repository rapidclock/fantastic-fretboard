"""Cuts the metronome's woodblock and clave clips from the University of Iowa
recordings (https://theremin.music.uiowa.edu/MIShandpercussion.html).

Usage: python scripts/build-clicks.py <folder of .aif files> public/audio/clicks.wav
Needs numpy, scipy and ffmpeg. The folder must hold the files named in CLIPS.

All clips go into one file, one after the other, each in a slot of the same
length. It stays a .wav because .mp3 adds a little silence in front, and a click
has to start exactly when it should: every clip reaches a quarter of its height
one millisecond into its slot. src/lib/metronome/sounds.ts knows the order.
"""
import subprocess
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt

RATE = 44100
SLOT = 0.2
CLIPS = ['5.5wb.ff', '8.5wb.ff', '10wb.ff', 'clave6.ff', 'clave5.ff', 'clave1.ff']
# below the lowest of them there is only the rumble of the room
RUMBLE_FILTER = butter(4, 200, 'hp', fs=RATE, output='sos')


def cut(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-'], capture_output=True, check=True).stdout
    x = sosfiltfilt(RUMBLE_FILTER, np.frombuffer(raw, np.float32).astype(np.float64))
    size = np.abs(x)
    start = int(np.argmax(size > size.max() / 4)) - RATE // 1000
    clip = x[start:start + int(RATE * SLOT)] / size.max() * 0.9
    fade = int(RATE * 0.05)
    clip[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    clip[:20] *= np.linspace(0, 1, 20)
    return clip


if __name__ == '__main__':
    folder, target = sys.argv[1:]
    clips = np.concatenate([cut(f'{folder}/{name}.aif') for name in CLIPS])
    wavfile.write(target, RATE, np.round(clips * 32767).astype(np.int16))
    print(f'{len(clips) / RATE:.1f} s in {target}')

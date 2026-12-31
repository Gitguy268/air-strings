# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy"]
# ///
"""Make sounds/<instrument>/<midi note>.m4a and drums/<drum>.m4a from the VCSL recordings (CC0).

Usage: uv run scripts/make-sounds.py CACHE_FOLDER [--probe | --drums]
Needs ffmpeg. Downloads a few hundred MB into CACHE_FOLDER the first time.
--probe only prints what was measured and writes nothing. --drums makes only the drums.
"""
import json
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

COMMIT = "7f9e4b50cf48d03092cbcb8091c77bc67cd81409"
RAW = f"https://raw.githubusercontent.com/sgossner/VCSL/{COMMIT}/"
TREE = f"https://api.github.com/repos/sgossner/VCSL/git/trees/{COMMIT}?recursive=1"
OUT = Path(__file__).resolve().parent.parent / "sounds"
RATE = 44100
NAMES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
LOWEST, HIGHEST = 33, 93  # the notes the page can play, plus a little

# id: (files, octaves to add to the name, partials that carry the pitch, seconds to keep)
# Most of VCSL calls middle C "C3"; the harp, piano and FM piano call it "C4". Checked with --probe.
# Bars, tines and bells have overtones that are off the scale, so only one partial counts there.
# The note you hear in a tubular bell is an octave below its strongest partial.
STRING = (1, 2, 3, 4)
INSTRUMENTS = {
    "harp": (r"Concert Harp/.*mf\d", 0, STRING, 4),
    "dan-tranh": (r"Dan Tranh/Normal/.*_f_", 1, STRING, 4),
    "strumstick": (r"Strumstick/Finger/.*vl2", 1, STRING, 4),
    "psaltery": (r"Psaltery.*/Pluck/", 1, STRING, 4),
    "piano": (r"Steinway B/Sus/(?!.*_D2_).*vl3", 0, STRING, 4),  # its D2 has a flat lowest tone
    "fm-piano": (r"FM Piano/.*vl2", 0, STRING, 4),
    "vibraphone": (r"Vibraphone/Soft Mallets/.*v2", 1, (1,), 5),
    "marimba": (r"Struck Idiophones/Marimba/.*med", 1, (1,), 2.5),
    "kalimba": (r"Kalimba, Kenya/", 1, (1,), 3),
    "hand-chimes": (r"Hand Chimes/", 1, (1,), 5),
    "tubular-bells": (r"Tubular Bells 1/.*_f+_", 1, (2,), 5),
    "bowed-psaltery": (r"Psaltery.*/LongBow/", 1, STRING, 8),
    "bowed-vibraphone": (r"Vibraphone/Bowed/", 1, (1,), 10),
}

# id: (file, seconds to keep, how loud its peak is)
DRUMS = {
    "kick": ("Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v5_rr1_Sum.wav", 0.45, 0.95),
    "snare": ("Membranophones/Struck Membranophones/Snare Drum, Modern 1/Snare2_HitSN_v7_rr1_Mid.wav", 0.4, 0.8),
    "rim": ("Membranophones/Struck Membranophones/Snare Drum, Modern 1/Snare2_stick_v1_rr1_Mid.wav", 0.25, 0.6),
    "hat": ("Idiophones/Struck Idiophones/Hi-Hat Cymbal/HiHat_HitC_v3_rr1_Mid.wav", 0.25, 0.45),
    "open": ("Idiophones/Struck Idiophones/Hi-Hat Cymbal/HiHat_HitO_rr1_Mid.wav", 1.2, 0.45),
    "high": ("Membranophones/Struck Membranophones/Tom 1/Stick/TomH_HitS_v4_rr1_Mid.wav", 0.8, 0.8),
    "low": ("Membranophones/Struck Membranophones/Tom 2/Stick/TomL_HitS_v4_rr1_Mid.wav", 1, 0.85),
    "crash": ("Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_hit_stick_f1.wav", 3, 0.6),
    "shaker": ("Idiophones/Struck Idiophones/Shaker, Small/Mid_ShakerHighFaster_Down_rr1.wav", 0.25, 0.35),
}


def named_midi(path):
    name = re.findall(r"(?:^|_)([A-Ga-g])(#?)(\d)(?=_|\.)", path.rsplit("/", 1)[1])[0]
    return 12 * (int(name[2]) + 1) + NAMES[name[0].upper()] + len(name[1])


def fetch(path, cache):
    target = cache / path.replace("/", "__")
    if not target.exists():
        part = target.with_suffix(".part")
        urllib.request.urlretrieve(RAW + urllib.parse.quote(path), part)
        part.rename(target)
    return target


def load(file):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", file, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


def onset(x):
    """The first sample louder than 3% of the peak: where the finger or mallet lands."""
    return max(0, int(np.argmax(np.abs(x) > 0.03 * np.abs(x).max())) - 40)


def spectrum(x):
    part = x[int(0.08 * RATE):int(1.6 * RATE)]
    size = 1 << 19
    return np.abs(np.fft.rfft(part * np.hanning(len(part)), size)), RATE / size


def cents_off(x, freq, partials):
    """How far the tone is from `freq`: the middle one of its partials, louder ones counting more."""
    mags, step = spectrum(x)
    found = []
    for n in partials:
        lo, hi = (int(n * freq * 2 ** (c / 1200) / step) for c in (-70, 70))
        peak = lo + int(np.argmax(mags[lo:hi]))
        found.append((1200 * np.log2(peak * step / (n * freq)), mags[peak]))
    found.sort()
    weight = np.cumsum([m for _, m in found])
    return found[int(np.searchsorted(weight, weight[-1] / 2))][0]


def encode(x, target, filters="anull"):
    target.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-af", filters,
                    "-c:a", "aac", "-b:a", "64k", "-map_metadata", "-1", "-movflags", "+faststart", target],
                   input=x.astype(np.float32).tobytes(), check=True)


def drums(cache):
    for name, (path, seconds, peak) in DRUMS.items():
        x = load(fetch(path, cache))
        x = x[onset(x):][:int(seconds * RATE)].copy()
        fade = int(0.6 * len(x))
        x[-fade:] *= np.linspace(1, 0, fade) ** 2
        encode(x * peak / np.abs(x).max(), OUT.parent / "drums" / f"{name}.m4a")
    print("drums", sum(f.stat().st_size for f in (OUT.parent / "drums").glob("[!.]*.m4a")) // 1000, "KB")


def main():
    cache = Path(sys.argv[1])
    probe = "--probe" in sys.argv
    cache.mkdir(parents=True, exist_ok=True)
    if not probe:
        drums(cache)
    if "--drums" in sys.argv:
        return
    tree = [e["path"] for e in json.load(urllib.request.urlopen(TREE))["tree"] if e["type"] == "blob"]
    for name, (pattern, octaves, partials, seconds) in INSTRUMENTS.items():
        notes = {}
        for path in sorted(p for p in tree if re.search(pattern, p) and p.lower().endswith(".wav")):
            notes.setdefault(named_midi(path) + 12 * octaves, path)
        chosen, last = [], -99
        for midi in sorted(notes):
            if LOWEST <= midi <= HIGHEST and midi - last >= 4:
                chosen.append(midi)
                last = midi
        with ThreadPoolExecutor(6) as pool:
            files = list(pool.map(lambda m: fetch(notes[m], cache), chosen))
        total = 0
        for midi, file in zip(chosen, files):
            x = load(file)
            x = x[onset(x):]
            freq = 440 * 2 ** ((midi - 69) / 12)
            cents = cents_off(x, freq, partials)
            if probe:
                mags, step = spectrum(x)
                top = []
                for _ in range(5):
                    k = int(np.argmax(mags))
                    top.append(f"{k * step / freq:.2f}x")
                    mags[int(k * 0.97):int(k * 1.03) + 2] = 0
                print(f"{name:17}{midi:4} {cents:+6.1f}c  {len(x) / RATE:5.1f}s  {' '.join(top)}")
                continue
            keep = x[:int(seconds * RATE * 2 ** (cents / 1200))].copy()
            fade = min(len(keep), int(0.35 * seconds * RATE))
            keep[-fade:] *= np.linspace(1, 0, fade) ** 2
            # Same loudness for every note, measured where the ear judges it; never above full scale.
            body = keep[:int(0.6 * RATE)]
            keep *= min(0.16 / np.sqrt(np.mean(body ** 2)), 0.89 / np.abs(keep).max())
            target = OUT / name / f"{midi}.m4a"
            # Playing at another rate puts the recording exactly on its note.
            encode(keep, target, f"asetrate={RATE * 2 ** (-cents / 1200):.3f},aresample={RATE}")
            total += target.stat().st_size
        if not probe:
            print(name, chosen, f"{total / 1000:.0f} KB", flush=True)


main()

"""Pick the best take of every cry, trim it and level it for the game.

    ~/stable-audio-3/src/.venv/bin/python scripts/assets/pick_voices.py <raw folder> [out folder]

Writes public/audio/battle/<piece>_<cry>.mp3 and src/battle/battleVoices.json (their lengths).
To overrule a choice, put the take's number in CHOSEN.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import torchaudio

from make_voices import cries
from pick_sounds import HOP, RATE, ROOT, envelope, finish

# Longest file in seconds, and the shortest that still sounds like the thing.
LENGTH = {"effort": (0.5, 0.15), "hurt": (0.5, 0.12), "die": (0.9, 0.3), "laugh": (0.9, 0.4), "bless": (1.3, 0.9),
          "scold": (1.0, 0.5), "yawn": (1.3, 0.8)}
LOUDNESS = {"effort": 0.28, "hurt": 0.3, "die": 0.25, "laugh": 0.25, "bless": 0.25, "scold": 0.4, "yawn": 0.27}
# Where the middle of each voice should sit, in Hz: talking height, not shouting.
PITCH = {"p": (110, 300), "n": (80, 230), "b": (75, 230), "r": (35, 130), "q": (170, 420), "k": (65, 210)}
CHOSEN = {}


def voicing(wave):
    """Per 10 ms: how voice-like it is (0 to 1), its pitch and its loudness."""
    wave = torchaudio.functional.resample(torchaudio.functional.highpass_biquad(wave, RATE, 40), RATE, 16000).numpy()
    size, window = 800, np.hanning(800)
    taper = np.correlate(window, window, "full")[size - 1:]
    rows = []
    for at in range(0, len(wave) - size, 160):
        part = wave[at:at + size]
        spectrum = np.abs(np.fft.rfft((part - part.mean()) * window, 2048)) ** 2
        curve = np.fft.irfft(spectrum)[:size] / np.maximum(taper / taper[0], 0.05)
        curve = curve / (curve[0] + 1e-12)
        lags = curve[18:450]
        best = float(lags.max())
        # The shortest lag that is nearly as good, or a low voice is heard an octave too low.
        lag = 18 + int(np.argmax(lags > 0.92 * best))
        rows.append((best, 16000 / lag, np.sqrt((part ** 2).mean())))
    return np.array(rows).T


def stretch(wave, longest):
    """The first unbroken cry, starting with its onset, as samples."""
    env = envelope(wave)
    smooth = np.convolve(env, np.ones(6) / 6, "same")
    loud = np.flatnonzero(smooth > 0.12 * smooth.max())
    start, end, limit = loud[0], loud[0], int(longest * RATE / HOP)
    for frame in loud:
        if frame - end > 60 or frame - start > limit:  # 0.3 s of quiet: that is the next cry
            break
        end = frame
    return max(0, start - 2) * HOP, min(len(env), end + 8) * HOP


def main():
    raw = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "public/audio/battle"
    out.mkdir(parents=True, exist_ok=True)
    lengths = {}
    for name in cries():
        piece, cry = name.split("_")
        longest, shortest = LENGTH[cry]
        low, high = PITCH[piece]
        takes = []
        for path in sorted(raw.glob(f"{name}_[0-9].wav")):
            wave = torchaudio.load(str(path))[0].mean(0)
            start, end = stretch(wave.numpy(), longest)
            likeness, pitch, loud = voicing(wave[start:end]) if end - start > 0.1 * RATE else (np.zeros(1),) * 3
            on = loud > 0.15 * loud.max()
            voiced = on & (likeness > 0.55)
            middle = float(np.median(pitch[voiced])) if voiced.any() else 0
            length = (end - start) / RATE
            score = float(voiced.sum() / max(1, on.sum())) * min(1, length / shortest)
            if not low <= middle <= high:
                score *= 0.4
            if cry == "die" and voiced.sum() > 10:  # a groan of defeat goes down
                half = np.flatnonzero(voiced)
                score *= 1.15 if np.median(pitch[half[len(half) // 2:]]) < np.median(pitch[half[:len(half) // 2]]) else 0.85
            takes.append((score, int(path.stem[-1]), wave.numpy(), start, end, middle))
        if not takes:
            print(name, "has no takes yet")
            continue
        score, number, wave, start, end, middle = next(
            (take for take in takes if take[1] == CHOSEN.get(name)), max(takes, key=lambda take: take[0]))
        sound = finish(wave, start, end, LOUDNESS[cry])
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
                        "-c:a", "libmp3lame", "-q:a", "5", str(out / f"{name}.mp3")],
                       input=sound.astype("<f4").tobytes(), check=True)
        lengths[name] = round(len(sound) / RATE, 2)
        print(f"{name:9} take {number}  {lengths[name]:.2f} s  {middle:4.0f} Hz  "
              + " ".join(f"{take[1]}:{take[0]:.2f}/{take[5]:.0f}" for take in takes))
    target = ROOT / "src/battle/battleVoices.json" if len(sys.argv) < 3 else out / "battleVoices.json"
    target.write_text(json.dumps(lengths, indent=2) + "\n")


if __name__ == "__main__":
    main()

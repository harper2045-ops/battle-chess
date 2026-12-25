"""Pick a take of every music track, trim its silence, fade its ends and level it.

    ~/stable-audio-3/src/.venv/bin/python scripts/assets/pick_music.py <raw folder> [out folder]

Writes public/audio/music/<name>.mp3. To overrule the choice, change CHOSEN.
"""
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import torchaudio

ROOT = Path(__file__).resolve().parents[2]
RATE = 44100
LOUDNESS = -18  # LUFS; the game sets each scene's volume (src/game/music.js)
# name: seconds of fade in and out
FADES = {"victory": (0.01, 1.0), "defeat": (0.01, 1.5), "menu": (0.05, 3.0), "play_a": (1.0, 5.0), "play_b": (1.0, 5.0)}
CHOSEN = {"victory": 1, "defeat": 1, "menu": 1, "play_a": 2, "play_b": 1}


def finish(source, target, fade_in, fade_out):
    wave = torchaudio.load(str(source))[0].numpy()
    loud = np.nonzero(np.abs(wave).max(0) > 0.004)[0]
    wave = wave[:, max(0, loud[0] - 200):loud[-1] + 1].copy()
    a, b = int(fade_in * RATE), int(fade_out * RATE)
    wave[:, :a] *= np.linspace(0, 1, a)
    wave[:, -b:] *= np.linspace(1, 0, b)
    raw = wave.T.astype("<f4").tobytes()
    stream = ["ffmpeg", "-hide_banner", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-"]
    heard = subprocess.run([*stream, "-af", "ebur128", "-f", "null", "-"], input=raw, capture_output=True, check=True)
    level = float(re.findall(rb"I:\s+(-?[\d.]+) LUFS", heard.stderr)[-1])
    # One steady gain; the limiter only catches stray peaks.
    leveled = f"volume={LOUDNESS - level}dB,alimiter=limit=0.9:level=disabled"
    subprocess.run([*stream, "-af", leveled, "-c:a", "libmp3lame", "-q:a", "5", str(target)],
                   input=raw, capture_output=True, check=True)
    return wave.shape[1] / RATE, level


def main():
    raw = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "public/audio/music"
    out.mkdir(parents=True, exist_ok=True)
    for name, take in CHOSEN.items():
        length, level = finish(raw / f"{name}_{take}.wav", out / f"{name}.mp3", *FADES[name])
        print(f"{name:8} take {take}  {length:.1f} s  was {level:.1f} LUFS")


if __name__ == "__main__":
    main()

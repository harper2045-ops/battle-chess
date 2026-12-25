"""Pick the best take of every battle sound, trim it and level it for the game.

    ~/stable-audio-3/src/.venv/bin/python scripts/assets/pick_sounds.py <raw folder> [out folder]

Writes public/audio/battle/<name>.mp3 and src/battle/battleSounds.json, which says how far
into each file the impact comes. To overrule the choice, put the take's number in CHOSEN.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import torchaudio

ROOT = Path(__file__).resolve().parents[2]
RATE = 44100
HOP = RATE // 200  # 5 ms
# name: (longest file in s, longest run-up before the impact in s, loudness, many hits allowed)
SHAPE = {
    "spear": (0.9, 0.06, 0.8, False), "sword": (1.1, 0.12, 0.9, False), "mace": (1.0, 0.1, 0.9, False),
    "spell": (1.9, 0.6, 0.8, True), "stone": (1.1, 0.1, 1.0, False), "greatsword": (1.2, 0.15, 1.0, False),
    "fall": (1.4, 0.12, 0.7, True), "rubble": (1.8, 0.15, 0.8, True), "drop": (0.9, 0.08, 0.7, False),
    "clash": (0.6, 0.05, 0.4, False), "cut": (0.8, 0.2, 0.9, False), "tink": (0.6, 0.03, 0.4, False),
    "bonk": (1.2, 0.05, 0.9, False), "slam": (1.6, 0.1, 1.0, False), "crunch": (0.8, 0.08, 0.8, True),
    "burp": (2.2, 0, 0.8, True), "whoosh": (2.3, 0, 0.45, True), "shot": (1.6, 0.03, 1.0, False),
}
CHOSEN = {"spell": 3, "drop": 2, "whoosh": 4, "burp": 3}
SWELLS = {"spell"}  # the impact is the loudest moment, not the hardest attack
WHOLE = {"whoosh", "burp"}  # played from the start; there is no impact


def envelope(wave):
    frames = len(wave) // HOP
    return np.sqrt((wave[:frames * HOP].reshape(frames, HOP) ** 2).mean(1)) + 1e-7


def cut_out(name, wave, longest, lead, many):
    """Start and end of the best stretch, the impact inside it, and how clean it is (0 to 1)."""
    env = envelope(wave)
    attack = env[3:] - env[:-3]
    # The impact is the hardest attack that still leaves room for its own tail.
    room = max(1, len(attack) - int(0.35 * RATE / HOP))
    impact = int(np.argmax(attack[:room])) + 2
    if name in SWELLS:
        impact = int(np.argmax(np.convolve(env, np.ones(20) / 20, "same")))
    if name in WHOLE:
        impact = int(np.argmax(env > 0.1 * env.max()))
    top = env[impact:impact + 20].max()
    if name in WHOLE:
        top = env.max()
    start = impact
    while start > 0 and impact - start < lead * RATE / HOP and env[start - 1] > 0.02 * top:
        start -= 1
    end = min(len(env), start + int(longest * RATE / HOP))
    if not many:
        # Stop before a second blow.
        after = np.arange(impact + 24, min(end, len(attack)))
        second = [i for i in after if attack[i] > 0.3 * top]
        if second:
            end = second[0]
    quiet = np.nonzero(env[impact:end] > 0.01 * top)[0]
    end = impact + int(quiet[-1]) + 1
    outside = np.concatenate([env[:start], env[end:]])
    noise = np.sqrt((outside ** 2).mean()) / top if len(outside) else 0
    sharp = attack[impact - 2] / top
    length = min(1, (end - impact) * HOP / RATE / (0.4 * longest))
    return start * HOP, end * HOP, impact * HOP, float(sharp * length * (1 - min(1, noise)))


def finish(wave, start, end, loudness):
    piece = wave[start:end].copy()
    fade_in, fade_out = min(len(piece), 130), min(len(piece) // 3, int(0.12 * RATE))
    piece[:fade_in] *= np.linspace(0, 1, fade_in)
    piece[-fade_out:] *= np.linspace(1, 0, fade_out) ** 2
    env = envelope(piece)
    loud = np.sqrt(np.convolve(env ** 2, np.ones(20) / 20, "same").max())
    piece = piece * (0.28 * loudness / loud)
    # Round off peaks above the ceiling instead of clipping them.
    over = np.abs(piece) > 0.6
    piece[over] = np.sign(piece[over]) * (0.6 + 0.35 * np.tanh((np.abs(piece[over]) - 0.6) / 0.35))
    return piece


def main():
    raw = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "public/audio/battle"
    out.mkdir(parents=True, exist_ok=True)
    leads = {}
    for name, (longest, lead, loudness, many) in SHAPE.items():
        takes = []
        for path in sorted(raw.glob(f"{name}_[0-9].wav")):
            wave = torchaudio.load(str(path))[0].mean(0).numpy()
            takes.append((int(path.stem[-1]), wave, *cut_out(name, wave, longest, lead, many)))
        if not takes:
            print(name, "has no takes yet")
            continue
        number, wave, start, end, impact, _ = next(
            (take for take in takes if take[0] == CHOSEN.get(name)), max(takes, key=lambda take: take[5]))
        piece = finish(wave, start, end, loudness)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
                        "-c:a", "libmp3lame", "-q:a", "4", str(out / f"{name}.mp3")],
                       input=piece.astype("<f4").tobytes(), check=True)
        leads[name] = {"lead": round((impact - start) / RATE, 3)}
        scores = " ".join(f"{take[0]}:{take[5]:.2f}" for take in takes)
        print(f"{name:10} take {number}  {len(piece) / RATE:.2f} s  impact at {leads[name]['lead']:.2f}  ({scores})")
    target = ROOT / "src/battle/battleSounds.json" if len(sys.argv) < 3 else out / "battleSounds.json"
    target.write_text(json.dumps(leads, indent=2) + "\n")


if __name__ == "__main__":
    main()

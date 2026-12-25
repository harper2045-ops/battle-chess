"""Make the game's music with Stable Audio 3 medium, on the CPU (never the GPU).

    ~/stable-audio-3/src/.venv/bin/python scripts/assets/make_music.py <raw folder> [menu,victory]

Three takes per track; pick_music.py chooses, trims and levels them for the game.
"""
import sys
import time
from pathlib import Path

import torch
import torchaudio
from stable_audio_3 import StableAudioModel

TAKES = 3
RATE = 44100
END = ", medieval fantasy, purely instrumental, no vocals, no singing"
# name: (seconds, prompt)
TRACKS = {
    "victory": (12, "short triumphant royal fanfare, brass, timpani and bells, one proud phrase with a final resounding chord, D major"),
    "defeat": (13, "short sorrowful ending, solo cello and low strings with one slow funeral drum, a falling phrase that fades to silence, D minor"),
    "menu": (64, "noble castle theme, lute and harp opening, then warm strings, french horns and light frame drum, a memorable stately melody, 84 BPM, D minor"),
    "play_a": (110, "quiet background music for thinking, gentle solo lute and soft harp over very low sustained strings, sparse, calm, steady, no drums, no build-up, 66 BPM, D minor"),
    "play_b": (110, "quiet background music for thinking, soft wooden recorder and plucked psaltery over a low warm drone, sparse, mysterious, patient, no drums, no build-up, 60 BPM, A minor"),
}


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    names = sys.argv[2].split(",") if len(sys.argv) > 2 else list(TRACKS)
    model = StableAudioModel.from_pretrained("medium", device="cpu")
    for name in names:
        seconds, prompt = TRACKS[name]
        for take in range(1, TAKES + 1):
            path = out / f"{name}_{take}.wav"
            if path.exists():
                continue
            started = time.time()
            torch.manual_seed(2000 + take)
            audio = model.generate(prompt=prompt + END, duration=seconds)
            torchaudio.save(str(path), audio.float().cpu()[0], RATE)
            print(path.name, f"{time.time() - started:.0f} s", flush=True)
    print("ALL DONE", flush=True)


if __name__ == "__main__":
    main()

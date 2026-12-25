"""Make the fighters' cries with Stable Audio 3 medium, on the CPU (never the GPU).

No words, only grunts, chuckles, sighs and yawns. Every piece has a voice of its own, shared by
both armies. Several takes per cry; pick_voices.py picks, trims and levels them. Run with
Stable Audio's own venv:
    ~/stable-audio-3/src/.venv/bin/python scripts/assets/make_voices.py <raw folder> [hurt,yawn]
"""
import sys
import time
from pathlib import Path

TAKES = 5
RATE = 44100
END = ", single voice, close microphone, dry, no music, no words, no crowd, no other sounds"
WHO = {
    "p": "a young eager man",
    "n": "a strong gruff man",
    "b": "a pompous old man with a rich voice",
    "r": "a giant stone monster with an extremely deep gravelly voice",
    "q": "a proud woman",
    "k": "a deep-voiced old man",
}
# cry: (seconds to make, what is heard, who needs it). Kept small on purpose: the user found
# full battle cries and death screams too much.
CRIES = {
    "hurt": (2, "giving one very short quiet grunt, oof, mild surprise", "pnbrqk"),
    "die": (2, "letting out one soft short weary sigh, uhh", "pbrqk"),
    "laugh": (2, "chuckling quietly to himself, soft short heh heh", "pnbrqk"),
    "effort": (2, "giving one short low grunt of effort, hup", "n"),
}
SPECIAL = {
    "b_bless": (3, "a pompous old man humming one solemn low church chant, slow and holy"),
    "r_scold": (3, "a giant stone monster with an extremely deep gravelly voice grumbling twice in disapproval, mm mm"),
    "k_yawn": (3, "a deep-voiced old man yawning quietly, one tired bored yawn"),
}


def cries():
    everyone = {f"{piece}_{cry}": (seconds, f"{who} {what}")
                for cry, (seconds, what, pieces) in CRIES.items() for piece, who in WHO.items() if piece in pieces}
    return {**everyone, **SPECIAL}


def main():
    import torch
    import torchaudio
    from stable_audio_3 import StableAudioModel

    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    only = sys.argv[2].split(",") if len(sys.argv) > 2 else None
    torch.set_num_threads(6)
    model = StableAudioModel.from_pretrained("medium", device="cpu")
    for name, (seconds, prompt) in cries().items():
        for take in range(1, TAKES + 1):
            path = out / f"{name}_{take}.wav"
            if (only and name.split("_")[1] not in only) or path.exists():
                continue
            started = time.time()
            torch.manual_seed(2000 + take)
            audio = model.generate(prompt=prompt + END, duration=seconds, sample_size=seconds * RATE)
            torchaudio.save(str(path), audio.float().cpu()[0], RATE)
            print(path.name, f"{time.time() - started:.1f} s", flush=True)
    print("ALL DONE", flush=True)


if __name__ == "__main__":
    main()

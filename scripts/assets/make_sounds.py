"""Make the battle sounds with Stable Audio 3 medium, on the CPU (never the GPU).

Several takes per sound; pick_sounds.py measures them, keeps the best and trims it for the
game. Run with Stable Audio's own venv:
    ~/stable-audio-3/src/.venv/bin/python scripts/assets/make_sounds.py <raw folder> [clash,cut]
"""
import sys
import time
from pathlib import Path

import torch
import torchaudio
from stable_audio_3 import StableAudioModel

TAKES = 4
SECONDS = 3
RATE = 44100
END = ", single isolated sound effect, close microphone, dry, no music, no voices"
SOUNDS = {
    # The ordinary fights: one blow per attacker, one fall per kind of victim.
    "spear": "a spear thrust hitting steel plate armour, one sharp metallic punch",
    "sword": "one heavy medieval sword slash striking steel plate armour, loud metal hit",
    "mace": "one heavy iron mace blow crushing steel armour, deep metallic crunch",
    "spell": "a magic spell blast, a rising shimmer that ends in one powerful airy explosion",
    "stone": "one huge stone fist punching steel armour, heavy rock impact with a metal dent",
    "greatsword": "one massive two-handed sword cleaving into steel armour, very heavy metal chop",
    "fall": "a knight in full plate armour collapsing onto a wooden floor, heavy thud and clattering metal",
    "rubble": "a stone statue collapsing on a wooden floor, heavy rocks tumbling",
    "drop": "a person in a heavy cloak falling onto a wooden floor, one soft body thud",
    # The special fights.
    "clash": "two steel swords clashing together once, bright ringing clang",
    "cut": "one fast sword swing slicing through leather and metal, quick swish then a chop",
    "tink": "a small spear tip tapping harmlessly on a stone wall, one light clink",
    "bonk": "a heavy fist hitting an empty metal helmet, one comical hollow bong",
    "slam": "a gigantic boulder slamming onto a wooden floor, one enormous crushing impact",
    "crunch": "one big loud bite into a crunchy apple with cracking armour, monster eating",
    "burp": "one long deep monster burp",
    "whoosh": "a mace whirling fast through the air, repeated rhythmic whooshes",
    "shot": "one old flintlock pistol firing, loud bang with a short echo",
}


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    names = sys.argv[2].split(",") if len(sys.argv) > 2 else list(SOUNDS)
    model = StableAudioModel.from_pretrained("medium", device="cpu")
    for name in names:
        for take in range(1, TAKES + 1):
            path = out / f"{name}_{take}.wav"
            if path.exists():
                continue
            started = time.time()
            torch.manual_seed(1000 + take)
            audio = model.generate(prompt=SOUNDS[name] + END, duration=SECONDS, sample_size=SECONDS * RATE)
            torchaudio.save(str(path), audio.float().cpu()[0], RATE)
            print(path.name, f"{time.time() - started:.1f} s", flush=True)
    print("ALL DONE", flush=True)


if __name__ == "__main__":
    main()

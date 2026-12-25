"""Make each chess piece its own attack, hit and death with Kimodo, two takes each (take 0 white, take 1 black).

Kimodo (~/kimodo, model Kimodo-SOMA-RP-v1.2) turns each prompt into motion on the CPU only:
TEXT_ENCODER_DEVICE=cpu, and Kimodo itself only uses NVIDIA GPUs, never the Mac's. Its
foot-slide cleanup (MotionCorrection, C++) does not build on Apple Silicon, so clips are made
with --no-postprocess. Each take is packed with AssetFurnace's pack_kimodo_clip.py, and
make_fight_clips.py then joins it to MotionBricks' walk-in and recovery. Run with AssetFurnace's venv:
    ~/image-to-3dlab/.venv/bin/python scripts/assets/make_unit_attacks.py [--moves hit,death] [--only p,r]
Writes ~/image-to-3dlab/output/armies-final/attacks/<piece>_<move>_<take>.npz and attacks.json.
Attacks go into the fight clips (make_fight_clips.py); hits and deaths straight onto the
units (make_moves.py).
"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np

LAB = Path.home() / "image-to-3dlab"
sys.path.insert(0, str(LAB / "scripts"))
from pack_kimodo_clip import pack  # noqa: E402
from kimodo_retarget import SOMA_INDEX  # noqa: E402

KIMODO = Path.home() / "kimodo"
MODEL = "Kimodo-SOMA-RP-v1.2"
SEED = 1
TAKES = 2  # take 0 for white, take 1 for black
OUT = LAB / "output" / "armies-final" / "attacks"
RAW = OUT / "raw"

# piece -> (prompt, seconds). Kimodo's docs: start each prompt with "A person...".
ATTACKS = {
    "p": ("A person thrusts a spear forward twice with both hands.", 3.0),
    "n": ("A person bashes forward with a shield in the left hand, then slashes sideways "
          "with a sword in the right hand.", 3.5),
    "b": ("A person swings a mace sideways with the right hand in one heavy smash.", 3.0),
    "q": ("A person raises a staff high with both hands, then thrusts it forward to cast a spell.", 3.5),
    "k": ("A person lifts a heavy sword over the head with both hands and cleaves straight down.", 3.5),
    # The rooks are stone golems: no weapon, a two-fist slam.
    "r": ("A person raises both fists above the head and slams them down in front.", 3.0),
}


# The defender's side: a short reaction to the blow, then the fall. Each fits the piece:
# armoured footsoldier, knight, cleric, sorceress, old king, stone golem.
HITS = {
    "p": ("A person is struck in the chest and staggers backward, clutching the wound.", 2.0),
    "n": ("A person is hit on the shield arm and is knocked back a step.", 2.0),
    "b": ("A person is hit on the shoulder and reels sideways.", 2.0),
    "q": ("A person is struck and stumbles back, raising one arm to shield the face.", 2.0),
    "k": ("A person is hit hard and staggers back but keeps their footing.", 2.0),
    # Golem: doubles over (2026-11-23: "rocks back stiffly" came out 9-15 deg from the others' staggers).
    "r": ("A person is hit, doubles over forward and clutches their stomach with both arms.", 2.0),
}
# Deaths must not fall toward the attacker, who stands ~1 m away facing the defender: the
# first prompts fell forward 1-2.3 m into it (2026-11-23, all but the knight's). So every
# death falls back or to the side, each its own way; generate() reports the fall direction.
DEATHS = {
    "p": ("A person is knocked backward off their feet and lands on their back.", 3.0),
    "n": ("A person staggers backward and falls flat on their back.", 3.0),
    # "...falls onto their side" still fell forward (3 of 4 takes).
    "b": ("A person clutches their chest, stumbles backward and collapses onto their back.", 3.0),
    "q": ("A person sways, sinks to their knees and slumps backward onto the ground.", 3.0),
    "k": ("A person staggers back, drops to one knee and falls backward onto their back.", 3.0),
    "r": ("A heavy person sits down hard, then falls back flat on the ground.", 3.0),
}
# Seed per (piece, move) where seed 1 came out wrong (none at present).
SEEDS = {}
MOVES = {"attack": ATTACKS, "hit": HITS, "death": DEATHS}


def moving_from(posed_joints, lead=3):
    """First frame worth keeping: a few frames before the body starts moving (summed joint
    speed, smoothed, over 20% of its peak). A hit must react the moment the blow lands."""
    speed = np.linalg.norm(np.diff(posed_joints, axis=0), axis=-1).sum(1)
    speed = np.convolve(speed, np.ones(5) / 5, "same")
    return max(0, int(np.argmax(speed > 0.2 * speed.max())) - lead)


def fall_toward_attacker(joints):
    """Metres the head ends up ahead of where the body first faced (the attacker's side)."""
    across = joints[0, SOMA_INDEX["RightLeg"]] - joints[0, SOMA_INDEX["LeftLeg"]]
    forward = np.cross([0.0, 1.0, 0.0], [across[0], 0.0, across[2]])
    forward /= np.linalg.norm(forward)
    return float((joints[-1, SOMA_INDEX["Head"]] - joints[0, SOMA_INDEX["Hips"]]) @ forward)


def generate(piece, move="attack", repack=False):
    prompt, seconds = MOVES[move][piece]
    seed = SEEDS.get((piece, move), SEED)
    stem = RAW / f"{piece}_{move}"
    env = {**os.environ, "PYTHONPATH": str(KIMODO), "HF_HUB_OFFLINE": "1", "TEXT_ENCODER_MODE": "local",
           "TEXT_ENCODER_DEVICE": "cpu", "CUDA_VISIBLE_DEVICES": ""}
    command = [str(KIMODO / ".venv/bin/python"), "-m", "kimodo.scripts.generate", prompt, "--model", MODEL,
               "--duration", str(seconds), "--num_samples", str(TAKES), "--seed", str(seed),
               "--no-postprocess", "--output", str(stem)]
    if not repack:
        proc = subprocess.run(command, cwd=str(KIMODO), env=env, capture_output=True, text=True)
        if proc.returncode != 0:
            sys.exit(f"Kimodo failed for {piece} {move}: {proc.stderr[-800:]}")
    entries = []
    for take in range(TAKES):
        data = np.load(stem / f"{stem.name}_{take:02d}.npz")
        rots, joints = data["global_rot_mats"], data["posed_joints"]
        # Attacks are trimmed where they join the walk-in (motionbricks_fight.py); reactions here.
        start = 0 if move == "attack" else moving_from(joints)
        target = OUT / f"{piece}_{move}_{take}.npz"
        np.savez_compressed(target, **pack(rots[start:], joints[start:]))
        entries.append({"id": target.stem, "piece": piece, "move": move, "prompt": prompt, "seconds": seconds,
                        "made_with": MODEL, "seed": seed, "take": take, "postprocess": False,
                        "trimmed_frames": start})
        note = ""
        if move == "death":
            toward = fall_toward_attacker(joints)
            note = f", head ends {toward:+.2f} m toward the attacker" + (" TOO FAR" if toward > 0.4 else "")
        print(f"{target.name}: {len(joints) - start} frames (cut {start} standing){note}", flush=True)
    return entries


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--only", default=",".join(ATTACKS))
    parser.add_argument("--moves", default="attack", help="comma list of attack, hit, death")
    parser.add_argument("--repack", action="store_true", help="re-pack the last raw Kimodo output, no generation")
    args = parser.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    meta_path = OUT / "attacks.json"
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {
        "license": "Clips made with NVIDIA Kimodo (NVIDIA Open Model License). NVIDIA claims no ownership of outputs.",
        "attacks": []}
    for move in args.moves.split(","):
        for piece in args.only.split(","):
            entries = generate(piece, move, args.repack)
            meta["attacks"] = [a for a in meta["attacks"]
                               if not (a["piece"] == piece and a.get("move", "attack") == move)] + entries
    meta_path.write_text(json.dumps(meta, indent=1) + "\n")
    print("ALL DONE", flush=True)


if __name__ == "__main__":
    main()

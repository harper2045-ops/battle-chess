"""Hand-animated motions for the one-off fights of the 1988 game. First: the rook golem eats the queen.

Two clips, written as key poses on Kimodo's SOMA skeleton and put on the units with
AssetFurnace's own retarget, like every other move:
  eat       the golem spreads its arms, grabs, lifts, takes three bites, pats its belly
  struggle  the queen kicks and flails in its fists (a loop)
Key poses rather than Kimodo because the fists must close where the queen is, at a known
moment. Only the CPU is used. Run with AssetFurnace's venv:
    ~/image-to-3dlab/.venv/bin/python scripts/assets/make_signature_moves.py
Writes <unit>_eat.glb / <unit>_struggle.glb next to the other moves and the moments of the
meal to src/battle/signatureTiming.json. Then run pack_units.py for the rooks and queens.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator

LAB = Path.home() / "image-to-3dlab"
sys.path[:0] = [str(LAB / "viewer"), str(LAB / "scripts"), str(LAB)]
import autorig_api  # noqa: E402
from kimodo_retarget import SOMA77_PARENTS, SOMA_INDEX as J, soma_tpose  # noqa: E402
from pack_kimodo_clip import pack  # noqa: E402

FINAL = LAB / "output" / "armies-final"
CLIPS = FINAL / "signature-clips"
TIMING = Path(__file__).resolve().parents[2] / "src" / "battle" / "signatureTiming.json"
HANDS = json.loads((Path(__file__).parent / "hands.json").read_text())
FPS = 30
X, Y, Z = np.eye(3)  # left, up, forward

# Moments of the meal, in seconds.
GRAB, LIFTED, TIPPED, BITES, GULPED, DURATION = 1.15, 1.95, 3.35, [3.6, 4.15, 4.7], 4.95, 6.5

# time: hips drop, hips forward, body lean (deg, + forward), head pitch (deg, + down),
#       hands' middle: height, forward, half the gap between them
EAT = {
    0.0: (0.00, 0.00, 0, 0, 0.85, 0.10, 0.36),
    0.55: (0.04, -0.03, -12, -10, 1.30, 0.20, 0.62),
    GRAB: (0.14, 0.05, 24, 5, 0.98, 0.52, 0.15),
    1.35: (0.16, 0.05, 24, 8, 0.98, 0.50, 0.13),
    LIFTED: (0.02, -0.02, -10, -40, 1.86, 0.26, 0.13),
    # Shows her off: a shake left and right while she kicks (sway is added in eat()).
    2.7: (0.03, -0.03, -10, -35, 1.92, 0.26, 0.13),
    TIPPED: (0.03, -0.03, -14, -60, 1.92, 0.22, 0.13),
    BITES[0]: (0.07, -0.02, -14, -55, 1.72, 0.24, 0.13),
    3.87: (0.04, -0.02, -14, -62, 1.80, 0.24, 0.13),
    BITES[1]: (0.08, -0.02, -14, -50, 1.66, 0.26, 0.14),
    4.42: (0.04, -0.02, -14, -62, 1.76, 0.26, 0.14),
    BITES[2]: (0.09, -0.01, -12, -45, 1.58, 0.28, 0.12),
    GULPED: (0.06, 0.00, -8, -40, 1.56, 0.28, 0.12),
    5.25: (0.05, 0.02, 4, 12, 1.20, 0.26, 0.20),
    5.5: (0.04, -0.02, -10, 14, 1.04, 0.10, 0.10),
    5.7: (0.04, -0.01, -8, 10, 1.08, 0.22, 0.12),
    5.9: (0.04, -0.02, -10, 14, 1.04, 0.10, 0.10),
    DURATION: (0.00, 0.00, 0, 0, 0.85, 0.10, 0.36),
}


def turn(axis, degrees):
    a = np.radians(degrees)
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


def unit(v):
    return v / np.linalg.norm(v)


def frame(along, side):
    along = unit(along)
    side = unit(side - along * (side @ along))
    return np.stack([along, side, np.cross(along, side)], axis=1)


def limb(root, target, upper, lower, pole):
    """Two-bone reach: directions of both bones, bending towards `pole`."""
    to = target - root
    length = np.clip(np.linalg.norm(to), abs(upper - lower) + 1e-3, (upper + lower) * 0.995)
    to = unit(to)
    bend = unit(pole - to * (pole @ to))
    cos = (upper**2 + length**2 - lower**2) / (2 * upper * length)
    joint = root + upper * (cos * to + np.sqrt(max(0, 1 - cos**2)) * bend)
    return unit(joint - root), unit(root + to * length - joint)


class Body:
    """World rotations for all 77 joints, built from a few controls."""

    def __init__(self):
        data = np.load(FINAL / "attacks" / "raw" / "r_attack" / "r_attack_00.npz")
        self.rest = soma_tpose(data["global_rot_mats"], data["posed_joints"])
        # The T-pose comes with its hips at the origin; stand it on the floor.
        self.rest = self.rest - [0, self.rest[:, 1].min(), 0]

    def bone(self, a, b):
        return self.rest[J[b]] - self.rest[J[a]]

    def pose(self, hips, lean, head, hands, palms, feet, knees=(Z, Z), hip_turn=None, elbow_out=1.0):
        rot = {}
        base = np.eye(3) if hip_turn is None else hip_turn
        at = {"Hips": hips}
        spine = ["Spine1", "Spine2", "Chest"]
        rot["Hips"] = base @ turn(X, lean * 0.35)
        for i, name in enumerate(spine):
            rot[name] = base @ turn(X, lean * (0.55 + 0.225 * i))
        chest = rot["Chest"]
        rot["Neck1"] = rot["Neck2"] = chest @ turn(X, head * 0.45)
        rot["Head"] = chest @ turn(X, head)
        for name in ["Spine1", "Spine2", "Chest", "Neck1", "Neck2", "Head"]:
            parent = "Hips" if name == "Spine1" else {"Spine2": "Spine1", "Chest": "Spine2", "Neck1": "Chest",
                                                      "Neck2": "Neck1", "Head": "Neck2"}[name]
            at[name] = at[parent] + rot[parent] @ self.bone(parent, name)
        for i, (side, sign) in enumerate((("Left", 1.0), ("Right", -1.0))):
            out = X * sign
            rot[side + "Shoulder"] = chest
            shoulder = at["Chest"] + chest @ (self.rest[J[side + "Arm"]] - self.rest[J["Chest"]])
            upper, lower = (np.linalg.norm(self.bone(side + a, side + b))
                            for a, b in (("Arm", "ForeArm"), ("ForeArm", "Hand")))
            pole = base @ (out * elbow_out - Y * 0.8 - Z * 0.3)
            d1, d2 = limb(shoulder, hands[i], upper, lower, pole)
            hinge = np.cross(d1, d2)
            home = np.cross(out, Z)
            rot[side + "Arm"] = frame(d1, hinge) @ frame(out, home).T
            rot[side + "ForeArm"] = frame(d2, hinge) @ frame(out, home).T
            rot[side + "Hand"] = frame(d2 * 0.6 + chest @ Z * 0.4, palms[i]) @ frame(out, -Y).T
            hip = hips + rot["Hips"] @ self.bone("Hips", side + "Leg")
            upper, lower = (np.linalg.norm(self.bone(side + a, side + b))
                            for a, b in (("Leg", "Shin"), ("Shin", "Foot")))
            d1, d2 = limb(hip, feet[i], upper, lower, base @ knees[i])
            hinge = np.cross(d1, d2)
            rot[side + "Leg"] = frame(d1, hinge) @ frame(-Y, X).T
            rot[side + "Shin"] = frame(d2, hinge) @ frame(-Y, X).T
            rot[side + "Foot"] = base if hip_turn is None else rot[side + "Shin"]
        full = np.empty((77, 3, 3))
        joints = np.empty((77, 3))
        joints[0] = hips
        for i, name in enumerate(J):
            p = SOMA77_PARENTS[i]
            full[i] = rot.get(name, full[p] if p >= 0 else np.eye(3))
            if p >= 0:
                joints[i] = joints[p] + full[p] @ (self.rest[i] - self.rest[p])
        return full, joints


def eat(body):
    times = sorted(EAT)
    curve = PchipInterpolator(times, np.array([EAT[t] for t in times], float))
    ankles = [body.rest[J[s + "Foot"]] * [1.0, 1, 1] + [x, 0, z]
              for s, x, z in (("Left", 0.10, 0.03), ("Right", -0.10, -0.06))]
    for t in np.arange(0, DURATION + 1e-6, 1 / FPS):
        drop, forward, lean, head, high, ahead, gap = curve(t)
        hips = body.rest[0] + [0, -drop - 0.02, forward]
        shake = 0.09 * np.sin(2 * np.pi * (t - LIFTED) / 0.45) if LIFTED < t < LIFTED + 0.9 else 0.0
        hands = [np.array([gap + shake, high, ahead]), np.array([-gap + shake, high, ahead])]
        yield body.pose(hips, lean, head, hands, [-X, X], ankles)


def struggle(body):
    """One second of kicking and flailing that loops."""
    for i in range(FPS + 1):
        a = 2 * np.pi * i / FPS
        hips = body.rest[0] + [0, 0.0, 0]
        s = np.sin
        hands = [hips + [0.45 + 0.12 * s(a), 0.62 + 0.25 * s(2 * a), 0.18 + 0.2 * s(a + 1)],
                 hips + [-0.45 + 0.12 * s(a + 2), 0.62 + 0.25 * s(2 * a + 2.5), 0.18 + 0.2 * s(a + 4)]]
        feet = [hips + [0.12, -0.70 + 0.12 * s(2 * a), 0.10 + 0.34 * s(2 * a)],
                hips + [-0.12, -0.70 - 0.12 * s(2 * a), 0.10 - 0.34 * s(2 * a)]]
        yield body.pose(hips, 6 * s(a), 14 * s(2 * a + 1), hands, [Z, Z], feet, hip_turn=np.eye(3))


def main():
    CLIPS.mkdir(parents=True, exist_ok=True)
    body = Body()
    jobs = []
    for name, make, piece in (("eat", eat, "r"), ("struggle", struggle, "q")):
        rots, joints = map(np.array, zip(*make(body)))
        path = CLIPS / f"{name}.npz"
        np.savez_compressed(path, **pack(rots, joints))
        for side in "wb":
            out = FINAL / "moves" / f"{side}_{piece}_{name}.glb"
            command = autorig_api.animate_command(FINAL / f"{side}_{piece}_rigged.glb", path, out, 0.0, 1.0)
            jobs.append((out, subprocess.Popen(command, cwd=str(LAB), stdout=subprocess.PIPE,
                                               stderr=subprocess.STDOUT, text=True,
                                               env={**os.environ, "HF_HUB_OFFLINE": "1"})))
    failed = False
    for out, proc in jobs:
        log = proc.communicate()[0]
        ok = proc.returncode == 0 and out.exists()
        failed |= not ok
        print(out.name, "ok" if ok else "FAILED " + log[-600:], flush=True)
    TIMING.write_text(json.dumps({"eat": {"duration": DURATION, "grab": GRAB, "lifted": LIFTED, "tipped": TIPPED,
                                          "bites": BITES, "gulped": GULPED},
                                  "hands": {u: {s: HANDS[u][s] for s in ("left", "right")}
                                            for u in ("w_r", "b_r")}}, indent=2) + "\n")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()

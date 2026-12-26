"""Hand-animated motions for the one-off fights of the 1988 game. The rook golem eats the queen, the knight who loses his limbs, the golem smashing a pawn, the king who shoots the bishop, the bishop who knights a knight, the queen who shrinks the golem and putts him off the board, and the pawn whose shield turns the queen to stone.

The clips, written as key poses on Kimodo's SOMA skeleton and put on the units with
AssetFurnace's own retarget, like every other move:
  eat       the golem spreads its arms, grabs, lifts, takes three bites, pats its belly
  struggle  the queen kicks and flails in its fists (a loop)
  duel      the winning knight takes the other apart, one limb at a time
  limbless  the losing knight fights on with whatever he has left
  smash     the golem ignores two pokes, hammers the pawn's head in, then flattens him
  poke      the pawn pokes, looks up, and reels about with his helmet in his chest
  shoot     the king leans on his sword, sighs, draws a pistol and blows off the smoke
  flourish  the bishop twirls his mace, spins, beckons, and is shot
  dub       the bishop stops a knight, dubs him, and hammers him into the board
  kneel     the knight kneels to be knighted, and is hammered in
  putt      the queen casts twice, has a look, and swings her staff like a golf club
  shrunk    the golem grabs at her, wonders at his hands, throws a tantrum and is hit
  mirror    the pawn hides behind his shield, peeks, pokes the statue and jumps when it breaks
  petrify   the queen laughs, casts, and freezes when her own spell comes back
  hex       the winning queen of a magic duel, nearly beaten, who then inspects the frog
  hexed     the losing queen, who gloats too early
  oath      a promoted pawn turns round, kneels and bows his head (crowning.js)
duel and limbless share one clock; so do smash and poke, shoot and flourish, dub and kneel, putt and shrunk, mirror and petrify, and hex and hexed. The limbs themselves come off in the game (limbs.js).
Key poses rather than Kimodo because the fists must close where the queen is, at a known
moment. Only the CPU is used. Run with AssetFurnace's venv:
    ~/image-to-3dlab/.venv/bin/python scripts/assets/make_signature_moves.py [duel,limbless]
Writes <unit>_eat.glb / <unit>_struggle.glb next to the other moves and the moments of the
meal to src/battle/signatureTiming.json. Then run pack_units.py for the rooks, queens, knights, pawns, kings and bishops.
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

    def pose(self, hips, lean, head, hands, palms, feet, knees=(Z, Z), hip_turn=None, elbow_out=1.0,
             look=None, hand_turns=None, foot_turn=None):
        rot = {}
        base = np.eye(3) if hip_turn is None else hip_turn
        at = {"Hips": hips}
        spine = ["Spine1", "Spine2", "Chest"]
        rot["Hips"] = base @ turn(X, lean * 0.35)
        for i, name in enumerate(spine):
            rot[name] = base @ turn(X, lean * (0.55 + 0.225 * i))
        chest = rot["Chest"]
        rot["Neck1"] = rot["Neck2"] = chest @ turn(X, head * 0.45)
        rot["Head"] = chest @ turn(X, head) if look is None else chest @ turn(Y, look) @ turn(X, head)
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
            if hand_turns is not None and hand_turns[i] is not None:
                rot[side + "Hand"] = hand_turns[i]
            hip = hips + rot["Hips"] @ self.bone("Hips", side + "Leg")
            upper, lower = (np.linalg.norm(self.bone(side + a, side + b))
                            for a, b in (("Leg", "Shin"), ("Shin", "Foot")))
            d1, d2 = limb(hip, feet[i], upper, lower, base @ knees[i])
            hinge = np.cross(d1, d2)
            rot[side + "Leg"] = frame(d1, hinge) @ frame(-Y, X).T
            rot[side + "Shin"] = frame(d2, hinge) @ frame(-Y, X).T
            rot[side + "Foot"] = base if hip_turn is None else rot[side + "Shin"]
            if foot_turn is not None:
                rot[side + "Foot"] = foot_turn[i] if isinstance(foot_turn, tuple) else foot_turn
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


# --- The knight who loses his limbs -------------------------------------------------

# Moments of the duel, in seconds. The blades meet twice; the cuts take the loser's left
# arm (with the shield), right arm (with the sword), right leg and left leg.
CLASHES, CUTS, SHOVE, DUEL_END = [0.7, 2.75], [1.5, 3.4, 5.5, 7.3], 9.15, 10.0

# How sword and shield sit in a hand, in the T-pose (measured on both knights' retargeted
# clips; they agree within a few degrees).
SWORD = np.array([-0.911, -0.284, -0.255]), np.array([-0.375, 0.533, 0.748])  # blade, flat side
SHIELD = np.array([0.918, -0.265, -0.217]), np.array([0.337, 0.666, 0.641])  # point, front

# Controls and where they rest. Hands, feet and the blade are in metres and directions in
# front of the fighter: left, up, forward.
GUARD = {
    "hips": (0, -0.06, 0), "yaw": -18, "lean": 4, "tilt": 0, "nod": 4, "look": 14, "topple": 0,
    "left": (0.28, 1.06, 0.34), "shield": (-0.1, -0.9, 0.3),
    "right": (-0.32, 1.08, 0.26), "blade": (0.15, 0.75, 0.6),
    "lfoot": (0.13, 0, 0.17), "rfoot": (-0.15, 0, -0.17),
}

# Each key names only what changes; everything else holds.
DUEL = {
    0.0: {},
    0.4: {"right": (-0.15, 1.30, 0.30), "blade": (0.6, 0.75, 0.3)},
    CLASHES[0]: {"right": (-0.10, 1.28, 0.44), "blade": (0.3, 0.6, 0.75), "lean": 9},
    1.15: {"right": (-0.36, 1.68, -0.02), "blade": (-0.1, 0.6, -0.8), "yaw": -30, "lean": -6},
    CUTS[0]: {"right": (-0.27, 1.26, 0.50), "blade": (0.0, 0.05, 1), "yaw": 0, "lean": 14, "hips": (0, -0.10, 0.06)},
    1.68: {"right": (-0.24, 0.82, 0.40), "blade": (0.1, -0.5, 0.85), "lean": 18},
    2.2: GUARD,
    CLASHES[1]: {"right": (-0.10, 1.34, 0.40), "blade": (0.45, 0.7, 0.55), "lean": -4},
    3.08: {"right": (-0.34, 1.62, 0.0), "blade": (-0.6, 0.6, -0.5), "yaw": -34, "lean": 0},
    CUTS[1]: {"right": (0.08, 1.28, 0.48), "blade": (0.28, 0.0, 0.96), "yaw": 14, "lean": 12, "hips": (0, -0.10, 0.06)},
    3.58: {"right": (0.28, 1.0, 0.36), "blade": (0.85, -0.3, 0.45), "yaw": 20},
    # He thinks that is that, and lowers his sword. Then he is kicked, twice.
    4.0: {**GUARD, "right": (-0.42, 0.90, 0.10), "blade": (-0.55, -0.75, 0.35), "left": (0.32, 0.92, 0.20), "hips": (0, -0.03, 0)},
    4.12: {},
    4.28: {"hips": (0, -0.05, -0.08), "lean": 14, "nod": 24},
    4.6: {"hips": (0, -0.03, 0), "lean": 2, "nod": 10},
    4.72: {},
    4.88: {"hips": (0, -0.05, -0.08), "lean": 14, "nod": 24},
    5.2: {"right": (-0.46, 1.12, 0.02), "blade": (-0.8, 0.2, -0.5), "yaw": -40, "lean": 6, "hips": (0, -0.14, 0), "nod": 14},
    CUTS[2]: {"right": (-0.08, 0.86, 0.50), "blade": (0.3, -0.12, 0.95), "yaw": 0, "lean": 24, "hips": (0, -0.20, 0.06)},
    5.66: {"right": (0.28, 0.86, 0.38), "blade": (0.9, 0.0, 0.4), "yaw": 20},
    6.2: GUARD,
    6.55: {},
    6.68: {"hips": (0, -0.05, -0.07), "lean": -10},
    7.0: {"right": (0.30, 1.05, 0.26), "blade": (0.85, 0.15, -0.3), "yaw": 26, "lean": 8, "hips": (0, -0.14, 0)},
    CUTS[3]: {"right": (0.02, 0.86, 0.50), "blade": (-0.16, -0.12, 0.97), "yaw": 2, "lean": 24, "hips": (0, -0.20, 0.06)},
    7.46: {"right": (-0.42, 0.90, 0.34), "blade": (-0.85, 0.0, 0.5), "yaw": -26},
    # Looks down at what is left of him, and shakes his head at the offer of a draw.
    8.0: {**GUARD, "right": (-0.42, 0.90, 0.08), "blade": (-0.55, -0.75, 0.35), "left": (0.32, 0.92, 0.20),
          "hips": (0, -0.03, 0), "yaw": -8, "look": 8, "nod": 30},
    8.25: {"look": 26}, 8.45: {"look": -12}, 8.65: {"look": 22}, 8.8: {"look": 4},
    8.98: {"rfoot": (-0.07, 0.42, 0.24), "lean": -8, "hips": (0.05, -0.05, 0)},
    SHOVE: {"rfoot": (-0.04, 0.48, 0.90), "lean": -14, "hips": (0.05, -0.06, 0.10)},
    9.3: {"rfoot": (-0.06, 0.40, 0.55)},
    9.6: {"rfoot": GUARD["rfoot"], "lean": 2, "hips": (0, -0.03, 0)},
    DUEL_END: {"nod": 6, "look": 0, "yaw": 0},
}

# How far his hips sink when he has no legs left to stand on.
GROUNDED = -0.74
LIMBLESS = {
    0.0: {},
    0.4: {"right": (-0.36, 1.66, 0.0), "blade": (-0.1, 0.6, -0.8), "yaw": -30, "lean": -4},
    CLASHES[0]: {"right": (-0.12, 1.32, 0.46), "blade": (0.25, 0.5, 0.8), "yaw": 0, "lean": 12},
    1.15: GUARD,
    CUTS[0]: {},
    1.62: {"lean": -10, "tilt": 8, "yaw": 14, "nod": -8},
    # "'Tis but a scratch."
    2.0: {"lean": 0, "tilt": 0, "look": 58, "nod": 22},
    2.3: {},
    2.52: {"right": (-0.36, 1.66, 0.0), "blade": (-0.1, 0.6, -0.8), "yaw": -30, "look": 14, "nod": 4},
    CLASHES[1]: {"right": (-0.10, 1.32, 0.48), "blade": (0.25, 0.5, 0.8), "yaw": 0, "lean": 14},
    3.1: {"right": (-0.28, 1.22, 0.34), "blade": (0.0, 0.4, 0.9), "lean": 6},
    CUTS[1]: {},
    3.52: {"lean": -10, "tilt": -8, "yaw": -14, "nod": -8},
    3.75: {"lean": 0, "tilt": 0, "yaw": 0, "look": -55, "nod": 22},
    3.95: {"look": 0, "nod": 6, "rfoot": (-0.10, 0.36, 0.10), "lean": -6, "hips": (0.06, -0.05, 0)},
    4.15: {"rfoot": (-0.06, 0.55, 0.82), "lean": -18},
    4.4: {"rfoot": (-0.10, 0.34, 0.05), "lean": -4},
    4.55: {},
    4.75: {"rfoot": (-0.06, 0.55, 0.82), "lean": -18},
    5.05: {"rfoot": (-0.14, 0, 0.0), "lean": 4, "hips": (0, -0.05, 0)},
    CUTS[2]: {},
    5.66: {"hips": (0.08, -0.08, 0), "tilt": -12, "lean": 10, "lfoot": (0.10, 0, 0.0), "nod": 26},
    5.9: {"tilt": 0, "lean": 4, "nod": 4},
    6.4: {"lean": -8, "hips": (0.08, -0.05, 0.02)},
    # Butts him with his helmet.
    6.6: {"lean": 34, "nod": 24, "hips": (0.08, -0.08, 0.12), "lfoot": (0.10, 0, 0.08)},
    6.9: {"lean": 2, "nod": 0, "hips": (0.08, -0.05, 0.02), "lfoot": (0.10, 0, 0.0)},
    CUTS[3]: {},
    7.52: {"hips": (0, GROUNDED, 0), "lean": 6},
    7.62: {"hips": (0, GROUNDED + 0.07, 0), "lean": -4},
    7.74: {"hips": (0, GROUNDED, 0), "lean": 4, "nod": -14},
    8.0: {"tilt": 9, "look": 14}, 8.25: {"tilt": -9, "look": -14}, 8.5: {"tilt": 9, "look": 14},
    8.75: {"tilt": -6, "look": -8}, 8.95: {"tilt": 0, "look": 0},
    SHOVE: {},
    9.32: {"topple": 50, "hips": (0, GROUNDED + 0.02, -0.10)},
    9.5: {"topple": 84, "hips": (0, GROUNDED - 0.06, -0.20)},
    9.6: {"topple": 78},
    9.7: {"topple": 84},
    DUEL_END: {},
}


def follow(keys, rest=GUARD):
    """One smooth curve through all controls; a key repeats whatever it doesn't name."""
    now, rows = dict(rest), []
    for t in sorted(keys):
        now = {**now, **keys[t]}
        rows.append(np.concatenate([np.atleast_1d(np.array(now[name], float)) for name in rest]))
    curve = PchipInterpolator(sorted(keys), np.array(rows))
    sizes = np.cumsum([np.size(rest[name]) for name in rest])[:-1]
    return lambda t: dict(zip(rest, np.split(curve(t), sizes)))


def grip(held, along, flat):
    """Hand turn that points the thing it holds `along`, its flat side towards `flat`."""
    return frame(along, flat) @ frame(*held).T


def knight(body, keys, extra=None):
    at = follow(keys)
    for t in np.arange(0, DUEL_END + 1e-6, 1 / FPS):
        k = at(t)
        if extra:
            extra(t, k)
        base = turn(Y, k["yaw"][0]) @ turn(X, -k["topple"][0]) @ turn(Z, k["tilt"][0])
        hips = body.rest[0] + k["hips"]
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        legless = k["hips"][1] < -0.4
        if legless:  # Only the stumps are left: keep them straight under the body.
            ankles = [hips + base @ np.array([x, -0.93, 0.0]) for x in (0.10, -0.10)]
        turns = [grip(SHIELD, k["shield"], Z), grip(SWORD, k["blade"], X)]
        yield body.pose(hips, k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=base, look=k["look"][0], hand_turns=turns, foot_turn=base if legless else np.eye(3))


def duel(body):
    yield from knight(body, DUEL)


def limbless(body):
    def stumps(t, k):
        """Stumps wave about; the one-legged stretch is hopped."""
        for i, (side, sign) in enumerate((("left", 1), ("right", -1))):
            if t > CUTS[i]:
                wave = np.sin(2 * np.pi * (t - CUTS[i]) / 0.42)
                hips = body.rest[0] + k["hips"]
                k[side] = hips + [sign * 0.60, 0.22 + 0.22 * wave, 0.12]
        if CUTS[2] + 0.4 < t < 6.55 or 6.75 < t < CUTS[3]:
            hop = abs(np.sin(np.pi * (t - CUTS[2] - 0.4) / 0.32))
            k["hips"] = k["hips"] + [0, 0.10 * hop, 0]
            k["lfoot"] = k["lfoot"] + [0, 0.10 * hop, 0]
    yield from knight(body, LIMBLESS, stumps)


# --- The golem smashes the pawn's head ------------------------------------------------

POKES, BONK, SLAM, SMASH_END = [0.8, 1.4], 3.1, 5.3, 7.6

STONE = {
    "hips": (0, -0.02, 0), "yaw": 0, "lean": 0, "nod": 0, "look": 0,
    "left": (0.36, 0.85, 0.10), "right": (-0.36, 0.85, 0.10),
}
SMASH = {
    0.0: {},
    POKES[0]: {},
    # Something is tickling him.
    1.15: {"nod": 34, "lean": 6},
    1.75: {},
    2.05: {"nod": 26},
    2.3: {"right": (-0.40, 1.35, 0.10)},
    2.7: {"right": (-0.30, 1.62, 0.30), "lean": -10, "yaw": -12, "nod": 40},
    2.92: {},
    BONK: {"right": (-0.02, 1.02, 0.60), "lean": 22, "yaw": 10, "nod": 24, "hips": (0, -0.10, 0)},
    3.35: {},
    # Leans over to see what that did.
    3.8: {"right": (-0.36, 0.95, 0.14), "yaw": 0, "lean": 16, "look": 16, "nod": 28, "hips": (0, -0.04, 0)},
    4.2: {"look": -16},
    4.5: {"look": 0},
    4.95: {"left": (0.28, 1.62, 0.28), "right": (-0.28, 1.62, 0.28), "lean": -14, "nod": 44, "hips": (0, -0.03, 0)},
    5.1: {},
    SLAM: {"left": (0.13, 0.42, 0.62), "right": (-0.13, 0.42, 0.62), "lean": 44, "nod": 6, "hips": (0, -0.30, 0)},
    5.8: {},
    6.25: {"left": (0.20, 1.10, 0.36), "right": (-0.20, 1.10, 0.36), "lean": 6, "nod": 26, "hips": (0, -0.03, 0)},
    # Claps the dust off his hands.
    6.4: {"left": (0.05, 1.22, 0.40), "right": (-0.05, 1.04, 0.40)},
    6.6: {"left": (0.05, 1.04, 0.40), "right": (-0.05, 1.22, 0.40)},
    6.8: {"left": (0.05, 1.22, 0.40), "right": (-0.05, 1.04, 0.40)},
    7.0: {"left": (0.20, 1.10, 0.36), "right": (-0.20, 1.10, 0.36)},
    SMASH_END: dict(STONE),
}

# The spear's point and flat side, the round shield's front and the way his fingers go.
SPEAR = np.array([0.911, 0.306, 0.244]), np.array([-0.377, 0.539, 0.742])
ROUND_SHIELD = np.array([0.29, 0.69, 0.64]), X
MARCHER = {
    "hips": (0, -0.07, 0), "yaw": -20, "lean": 2, "tilt": 0, "nod": -12, "look": 16,
    "left": (0.24, 1.10, 0.32), "front": (0.1, 0.1, 1.0),
    "right": (-0.26, 0.98, -0.16), "point": (0.12, 0.45, 0.9),
    "lfoot": (0.13, 0, 0.14), "rfoot": (-0.15, 0, -0.18),
}
POKED = {"right": (-0.24, 1.06, 0.06), "lean": 12, "yaw": 0, "hips": (0, -0.10, 0.05)}
POKE = {
    0.0: {},
    0.55: {"right": (-0.28, 0.98, -0.26), "lean": -4},
    POKES[0]: POKED,
    1.12: {**MARCHER, "right": (-0.28, 0.98, -0.26), "lean": -4},
    POKES[1]: POKED,
    1.7: dict(MARCHER),
    # Slowly looks up, and gets behind his shield.
    2.2: {"nod": -34, "lean": -6},
    2.75: {"left": (0.12, 1.40, 0.26), "front": (0.0, 0.7, 0.7), "hips": (0, -0.14, 0), "lean": -2, "point": (0.0, 0.9, 0.3)},
    2.95: {"left": (0.24, 1.14, 0.28), "front": (0.1, 0.1, 1.0)},
    BONK - 0.02: {},
    BONK + 0.08: {"hips": (0, -0.26, 0), "nod": 0, "lean": 4, "look": 0, "yaw": 0},
    3.4: {"hips": (0, -0.07, 0), "left": (0.40, 0.95, 0.16), "right": (-0.40, 0.95, 0.10), "point": (-0.3, 0.9, 0.2)},
    # Dizzy.
    3.65: {"tilt": 12, "lean": 6}, 3.95: {"tilt": -2, "lean": -8}, 4.25: {"tilt": -12, "lean": 2},
    4.55: {"tilt": 2, "lean": 9}, 4.85: {"tilt": 10, "lean": -2}, 5.1: {"tilt": 0, "lean": 0},
    SLAM: {"hips": (0, -0.20, 0)},
    SMASH_END: {},
}


def smash(body):
    at = follow(SMASH, STONE)
    ankles = [body.rest[J[s + "Foot"]] + [x, 0, z] for s, x, z in (("Left", 0.10, 0.05), ("Right", -0.10, -0.06))]
    for t in np.arange(0, SMASH_END + 1e-6, 1 / FPS):
        k = at(t)
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]), look=k["look"][0], foot_turn=np.eye(3))


def poke(body):
    at = follow(POKE, MARCHER)
    for t in np.arange(0, SMASH_END + 1e-6, 1 / FPS):
        k = at(t)
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        turns = [grip(ROUND_SHIELD, k["front"], -Y), grip(SPEAR, k["point"], X)]
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]) @ turn(Z, k["tilt"][0]), look=k["look"][0],
                        hand_turns=turns, foot_turn=np.eye(3))


# --- The king shoots the bishop -------------------------------------------------------

DRAW, SHOT, BLOW, STOW, SHOW_END = 3.95, 4.7, 6.75, 7.3, 7.9
SPIN = 2.3, 3.0

# The empty hand: fingers and thumb. A pistol in it points the way the fingers do.
FIST = X, Z
KING = {
    "hips": (0, -0.02, 0), "yaw": -6, "lean": 0, "nod": 4, "look": 6,
    "left": (0.33, 0.88, 0.06), "aim": (0.05, -1.0, 0.12),
    "right": (-0.34, 1.02, 0.24), "blade": (0.0, -1.0, 0.15),
}
SHOOT = {
    0.0: {},
    1.2: {},
    # Looks away, looks back: is he done yet?
    1.6: {"look": 48, "nod": 10}, 2.1: {}, 2.45: {"look": 0, "nod": 6},
    3.0: {"nod": -12, "lean": -4},  # sighs
    3.4: {"nod": 8, "lean": 2},
    3.75: {"left": (0.17, 0.98, 0.10), "aim": (-0.3, -0.8, 0.4), "nod": 16},
    DRAW: {},
    4.35: {"left": (0.10, 1.40, 0.50), "aim": (0, 0, 1), "nod": 0, "lean": 0, "yaw": -16, "look": 14},
    SHOT: {},
    SHOT + 0.09: {"left": (0.12, 1.52, 0.40), "aim": (0, 0.55, 0.85), "lean": -7},
    5.1: {"left": (0.12, 1.42, 0.44), "aim": (0, 0.1, 1), "lean": 0},
    6.0: {"left": (0.13, 1.38, 0.40), "aim": (0, 0.2, 1)},
    6.45: {"left": (0.05, 1.27, 0.36), "aim": (-0.05, 0.95, -0.25), "nod": 8, "look": 8, "yaw": -6},
    BLOW: {"nod": 16, "lean": 5},
    6.95: {"nod": 6, "lean": 0},
    STOW: {"left": (0.17, 0.98, 0.10), "aim": (-0.3, -0.8, 0.4)},
    7.6: {"left": KING["left"], "aim": KING["aim"]},
    SHOW_END: dict(KING),
}

MACE = np.array([0.90, 0.38, 0.19]), np.array([-0.38, 0.52, 0.757])  # head, flat side
BISHOP = {
    "hips": (0, -0.08, 0), "yaw": -14, "lean": 2, "tilt": 0, "nod": 0, "look": 10, "topple": 0,
    "left": (0.42, 1.18, 0.20), "right": (-0.34, 1.16, 0.32), "head": (0.05, 0.9, 0.4),
    "lfoot": (0.14, 0, 0.14), "rfoot": (-0.16, 0, -0.16),
}
FLOURISH = {
    0.0: {},
    0.4: {},
    SPIN[0]: {"left": (0.55, 1.35, 0.05)},
    # A full turn on his heel, mace held wide.
    SPIN[0] + 0.12: {"right": (-0.58, 1.32, 0.12), "head": (-0.9, 0.35, 0.2)},
    SPIN[1]: {},
    3.25: {"right": (-0.30, 1.72, 0.02), "head": (-0.2, 0.7, -0.7), "left": (0.22, 1.28, 0.48), "lean": 8, "hips": (0, -0.16, 0)},
    # Come on, then!
    3.5: {"left": (0.20, 1.40, 0.36)}, 3.7: {"left": (0.22, 1.28, 0.48)},
    3.9: {"left": (0.20, 1.40, 0.36)}, 4.1: {"left": (0.22, 1.28, 0.48)},
    SHOT + 0.02: {},
    SHOT + 0.14: {"hips": (0, -0.14, -0.10), "lean": -16, "nod": 20, "yaw": 0, "look": 0,
                  "left": (0.40, 1.20, 0.30), "right": (-0.42, 1.25, 0.25)},
    # Looks down at the hole, up at the king, and over he goes.
    5.15: {"lean": 6, "nod": 34, "left": (0.05, 1.18, 0.20), "right": (-0.38, 0.95, 0.12)},
    5.55: {}, 5.8: {"nod": -6, "lean": 0},
    6.0: {"topple": 6},
    6.4: {"topple": 84, "hips": (0, -0.84, -0.42), "left": (0.60, 0.40, -0.70), "right": (-0.60, 0.40, -0.70)},
    6.5: {"topple": 79},
    6.6: {"topple": 84},
    SHOW_END: {},
}


def shoot(body):
    at = follow(SHOOT, KING)
    ankles = [body.rest[J[s + "Foot"]] + [x, 0, z] for s, x, z in (("Left", 0.06, 0.07), ("Right", -0.06, -0.05))]
    for t in np.arange(0, SHOW_END + 1e-6, 1 / FPS):
        k = at(t)
        thumb = [0, k["aim"][2], -k["aim"][1]]
        turns = [grip(FIST, k["aim"], np.array(thumb)), grip(SWORD, k["blade"], X)]
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]), look=k["look"][0], hand_turns=turns, foot_turn=np.eye(3))


def flourish(body):
    at = follow(FLOURISH, BISHOP)
    for t in np.arange(0, SHOW_END + 1e-6, 1 / FPS):
        k = at(t)
        # Figures of eight with the mace, faded in and out around the keys.
        share = np.clip(min((t - 0.4) / 0.3, (SPIN[0] + 0.05 - t) / 0.25), 0, 1)
        a = 2 * np.pi * 1.7 * (t - 0.4)
        k["right"] = k["right"] + share * np.array([0.14 * np.sin(a / 2), 0.16 * np.sin(a), 0.06])
        k["head"] = k["head"] * (1 - share) + share * np.array([0.55 * np.sin(a / 2), np.cos(a), np.sin(a)])
        spin = 360 * np.clip((t - SPIN[0]) / (SPIN[1] - SPIN[0]), 0, 1)
        round_ = turn(Y, spin)
        base = round_ @ turn(Y, k["yaw"][0]) @ turn(X, -k["topple"][0]) @ turn(Z, k["tilt"][0])
        hips = body.rest[0] + k["hips"]
        stand = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        lie = [hips + base @ np.array([x, -0.84, 0.02]) for x in (0.13, -0.13)]
        fallen = np.clip((k["topple"][0] - 6) / 40, 0, 1)
        ankles = [round_ @ (f * (1 - fallen)) + g * fallen for f, g in zip(stand, lie)]
        hands = [round_ @ k["left"], round_ @ k["right"]]
        turns = [None, round_ @ grip(MACE, k["head"], X)]
        turns[0] = round_ @ grip(FIST, k["left"] - np.array([0.17, 1.35, 0]), Y)
        yield body.pose(hips, k["lean"][0], k["nod"][0], hands, [-X, X], ankles, hip_turn=base, look=k["look"][0],
                        hand_turns=turns, foot_turn=base if fallen > 0.5 else round_)


# --- The bishop knights the knight ------------------------------------------------------

HALT, DOWN, TAPS, BLOWS, DUB_END = 0.9, 3.1, [3.75, 4.5], [6.2, 7.0, 7.8], 9.3

PRIEST = {
    "hips": (0, -0.02, 0), "yaw": -4, "lean": 0, "nod": 2, "look": 4,
    "left": (0.34, 0.90, 0.10), "fingers": (0, -1, 0.1), "thumb": (0, 0, 1),
    "right": (-0.36, 0.95, 0.16), "head": (-0.15, -0.75, 0.6),
    "lfoot": (0.12, 0, 0.12), "rfoot": (-0.13, 0, -0.12),
}
PALM = {"fingers": (0, 1, 0.1), "thumb": (-1, 0, 0)}
RAISED = {"right": (-0.16, 1.86, 0.02), "head": (-0.1, 0.55, -0.85), "left": (0.02, 1.76, 0.08), "fingers": (-0.7, 0.7, 0),
          "thumb": (0, 0.3, 1), "lean": -12, "nod": 14, "yaw": 0, "look": 0, "hips": (0, -0.02, 0)}
DUB = {
    0.0: {}, 0.5: {},
    # Stop! Now down, boy, down.
    HALT: {"left": (0.10, 1.46, 0.50), **PALM, "lean": -3, "yaw": -14, "look": 12},
    1.45: {},
    1.75: {"left": (0.12, 1.28, 0.50), "fingers": (0, 0.1, 1), "yaw": -8},
    1.95: {"left": (0.12, 1.02, 0.50), "fingers": (0, -0.3, 1), "nod": 14}, 2.15: {"left": (0.12, 1.24, 0.50)},
    2.35: {"left": (0.12, 0.98, 0.50)}, 2.6: {},
    # Blesses him, and dubs him on both shoulders.
    3.2: {"right": (-0.28, 1.36, 0.34), "head": (0.0, 0.85, 0.5), "left": (0.20, 1.44, 0.30), **PALM, "nod": 12, "look": 4},
    TAPS[0] - 0.15: {"right": (-0.24, 1.34, 0.50), "head": (0.02, 0.25, 1)},
    TAPS[0]: {"right": (-0.24, 1.12, 0.56), "head": (0.02, -0.1, 1), "lean": 8, "yaw": 0},
    TAPS[0] + 0.12: {},
    TAPS[0] + 0.4: {"right": (-0.12, 1.42, 0.46), "head": (0.1, 0.5, 0.9), "lean": 4},
    TAPS[1]: {"right": (0.0, 1.12, 0.56), "head": (0.28, -0.1, 1), "lean": 8},
    TAPS[1] + 0.12: {},
    4.9: {**PRIEST, "right": (-0.26, 1.24, 0.28), "head": (0.0, 1, 0.1)},
    # Is anyone looking?
    5.15: {"look": 62, "nod": 4}, 5.35: {}, 5.6: {"look": -58}, 5.75: {},
    BLOWS[0] - 0.12: RAISED,
    BLOWS[0]: {"right": (-0.05, 1.20, 0.58), "head": (0.08, -0.05, 1), "left": (0.09, 1.16, 0.46), "lean": 20, "hips": (0, -0.06, 0.04)},
    # Each blow follows him down.
    BLOWS[0] + 0.09: {"right": (-0.05, 0.84, 0.56), "left": (0.09, 0.80, 0.44), "lean": 34, "hips": (0, -0.12, 0.02)},
    BLOWS[0] + 0.25: {},
    BLOWS[1] - 0.14: RAISED,
    BLOWS[1]: {"right": (-0.05, 0.78, 0.80), "head": (0.08, -0.08, 1), "left": (0.09, 0.76, 0.68), "lean": 38, "hips": (0, -0.14, 0.14)},
    BLOWS[1] + 0.09: {"right": (-0.05, 0.42, 0.82), "head": (0.08, -0.24, 1), "left": (0.09, 0.39, 0.70), "lean": 54, "hips": (0, -0.28, 0.14)},
    BLOWS[1] + 0.25: {},
    BLOWS[2] - 0.14: {**RAISED, "lean": -16},
    BLOWS[2]: {"right": (-0.05, 0.40, 0.82), "head": (0.08, -0.22, 1), "left": (0.09, 0.37, 0.70), "lean": 56, "hips": (0, -0.30, 0.14)},
    BLOWS[2] + 0.09: {"right": (-0.05, 0.20, 0.80), "head": (0.08, -0.14, 1), "left": (0.09, 0.18, 0.68), "lean": 64, "hips": (0, -0.38, 0.12)},
    BLOWS[2] + 0.25: {},
    # Rest in peace.
    8.5: {**PRIEST, "left": (0.10, 1.52, 0.38), **PALM, "nod": 26}, 8.7: {"left": (0.10, 1.24, 0.42)},
    8.85: {"left": (0.24, 1.38, 0.38)}, 9.0: {"left": (-0.02, 1.38, 0.40)},
    DUB_END: dict(PRIEST),
}

SQUIRE = {**GUARD, "kneel": 0}
STUCK = {"left": (0.56, 0.98, 0.14), "right": (-0.56, 0.98, 0.14)}
KNEEL = {
    0.0: {},
    0.5: {"right": (-0.36, 1.66, 0.0), "blade": (-0.1, 0.6, -0.8), "yaw": -30, "lean": -4},
    0.78: {"right": (-0.30, 1.68, 0.12), "blade": (-0.05, 0.9, -0.4), "yaw": -16, "lean": 8, "hips": (0, -0.08, 0.06)},
    # Stops in mid-swing, puzzled.
    HALT + 0.12: {"lean": -8, "hips": (0, -0.04, -0.04), "yaw": -14, "nod": -4},
    1.35: {}, 1.6: {"tilt": 9, "look": 22}, 1.85: {},
    2.15: {"right": (-0.40, 1.00, 0.14), "blade": (-0.5, 0.75, 0.4), "tilt": 0, "look": 0, "yaw": 0, "lean": 0},
    # Who, me? Oh, my lord!
    2.3: {"nod": 16}, 2.45: {"nod": -8},
    DOWN: {"kneel": 1, "hips": (0, -0.42, -0.04), "lfoot": (0.13, 0, 0.30), "rfoot": (-0.13, 0.05, -0.42), "lean": 10, "nod": 30,
           "left": (0.36, 0.74, 0.24), "right": (-0.44, 0.66, 0.10), "blade": (-0.9, -0.15, 0.3)},
    TAPS[0]: {}, TAPS[0] + 0.08: {"tilt": -4, "hips": (0, -0.44, -0.04)}, TAPS[0] + 0.3: {"tilt": 0, "hips": (0, -0.42, -0.04)},
    TAPS[1]: {}, TAPS[1] + 0.08: {"tilt": 4, "hips": (0, -0.44, -0.04)}, TAPS[1] + 0.3: {"tilt": 0, "hips": (0, -0.42, -0.04)},
    # So proud.
    5.1: {"nod": -14, "lean": -4}, 5.4: {}, 5.75: {"nod": 30, "lean": 8},
    BLOWS[0]: {},
    BLOWS[0] + 0.1: {**STUCK, "nod": 14, "lean": 0, "blade": (-0.9, 0.3, 0.3)},
    # Looks up: another one?
    6.55: {"nod": -30}, 6.7: {"left": (0.50, 1.20, 0.14), "right": (-0.50, 1.20, 0.14), "tilt": 6}, 6.85: {**STUCK, "tilt": -6},
    BLOWS[1]: {"tilt": 0}, BLOWS[1] + 0.1: {"nod": 10, "left": (0.42, 1.12, 0.14), "right": (-0.42, 1.12, 0.14)},
    7.35: {"nod": -34}, BLOWS[2]: {}, BLOWS[2] + 0.1: {"nod": 0, "left": (0.26, 1.05, 0.14), "right": (-0.26, 1.05, 0.14)},
    DUB_END: {},
}


def dub(body):
    at = follow(DUB, PRIEST)
    for t in np.arange(0, DUB_END + 1e-6, 1 / FPS):
        k = at(t)
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        turns = [grip(FIST, k["fingers"], k["thumb"]), grip(MACE, k["head"], X)]
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]), look=k["look"][0], hand_turns=turns, foot_turn=np.eye(3))


def kneel(body):
    at = follow(KNEEL, SQUIRE)
    for t in np.arange(0, DUB_END + 1e-6, 1 / FPS):
        k = at(t)
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        turns = [grip(SHIELD, k["shield"], Z), grip(SWORD, k["blade"], X)]
        # The foot behind him stands on its toes.
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]) @ turn(Z, k["tilt"][0]), look=k["look"][0], hand_turns=turns,
                        foot_turn=(np.eye(3), turn(X, 65 * k["kneel"][0])))


# --- The queen putts the golem off the board ----------------------------------------------

CASTS, ZAPS, CHARGE, PUTT, PUTT_END = [1.7, 4.0], [1.95, 4.25], [5.5, 6.05], 7.1, 9.4

# The staff sits in her fist like the mace in the bishop's: its crystal, and a flat side.
STAFF = MACE
REGAL = {
    "hips": (0, -0.02, 0), "yaw": -6, "lean": 0, "nod": 0, "look": 6,
    "left": (0.32, 0.92, 0.12), "fingers": (0, -1, 0.15), "thumb": (0, 0, 1),
    "right": (-0.36, 1.05, 0.24), "head": (0.0, 1, 0.12),
    "lfoot": (0.12, 0, 0.06), "rfoot": (-0.13, 0, -0.06),
}
ON_HIP = {"left": (0.27, 1.00, 0.04), "fingers": (-0.6, -0.5, 0.6), "thumb": (0, 0.3, -1)}
WIND = {"right": (-0.32, 1.40, 0.16), "head": (0.0, 1, -0.15), "lean": -6, "nod": 4}
FIRE = {"right": (-0.16, 1.34, 0.52), "head": (0.05, 0.45, 0.9), "lean": 9, "yaw": 6}
# Both hands on the staff, crystal on the board. From here to the end of the swing the game
# turns the staff in her hands (QueenPutt.jsx); her wrists alone don't follow that far.
ADDRESS = {"right": (0.14, 0.92, 0.42), "head": (0.0, -1, 0.55), "left": (0.16, 1.02, 0.36), "fingers": (-1, 0, 0.2), "thumb": (0, 1, 0),
           "lean": 16, "nod": 24, "yaw": 0, "look": 0, "hips": (0, -0.06, -0.03), "lfoot": (0.18, 0, 0.02), "rfoot": (-0.18, 0, 0.0)}
PUTTING = {
    0.0: {}, 0.3: {"nod": -10},
    # He looms; she is not impressed.
    0.8: {"nod": -14, "lean": -5}, 1.15: WIND, 1.5: {},
    CASTS[0]: FIRE, 2.1: {},
    2.6: {**REGAL, **ON_HIP}, 3.3: {"nod": 8},
    # Still too big.
    3.4: {}, 3.75: {**WIND, **ON_HIP}, CASTS[1]: {**FIRE, **ON_HIP}, 4.35: {},
    # Bends down for a look, and laughs behind her hand.
    4.8: {**REGAL, "lean": 30, "nod": 26, "hips": (0, -0.05, -0.05), "left": (0.20, 0.80, 0.34)},
    5.15: {},
    5.4: {"lean": -6, "nod": 6, "hips": (0, -0.02, 0), "left": (0.05, 1.46, 0.24), "fingers": (-0.7, 0.7, 0), "thumb": (0, 0.7, 0.7)},
    5.5: {"nod": 14}, 5.6: {"nod": 4}, 5.7: {"nod": 14},
    6.0: ADDRESS,
    6.2: {"right": (0.08, 0.93, 0.42), "left": (0.10, 1.03, 0.36), "head": (-0.25, -1, 0.55)},
    6.35: ADDRESS, 6.42: {},
    6.8: {"right": (-0.44, 1.42, 0.20), "left": (-0.34, 1.46, 0.24), "head": (-0.55, 0.75, -0.35), "yaw": -44, "look": 34, "lean": 10},
    6.9: {},
    PUTT: ADDRESS,
    PUTT + 0.1: {"right": (0.30, 1.08, 0.42), "left": (0.34, 1.16, 0.34), "head": (0.9, -0.3, 0.35), "yaw": 22, "look": 10, "nod": 14},
    PUTT + 0.28: {"right": (0.36, 1.46, 0.22), "left": (0.42, 1.52, 0.14), "head": (0.45, 0.75, -0.5), "yaw": 46, "look": 34, "lean": 0, "nod": -10,
                  "hips": (0.04, -0.02, 0)},
    PUTT + 0.75: {},
    # Shades her eyes to see where he came down.
    8.2: {**REGAL, "yaw": 34, "look": 44, "nod": -4, "left": (0.26, 1.66, 0.20), "fingers": (-0.9, 0.1, 0.2), "thumb": (0, 0, -1)},
    8.95: {},
    PUTT_END: dict(REGAL),
}

ROCK = {**STONE, "lfoot": (0.16, 0, 0.05), "rfoot": (-0.16, 0, -0.06)}
FLINCH = {"left": (0.62, 1.30, 0.10), "right": (-0.62, 1.30, 0.10), "lean": -16, "nod": -12, "look": 0, "hips": (0, -0.08, -0.04)}
LOOMING = {"left": (0.58, 1.55, 0.20), "right": (-0.58, 1.55, 0.20), "lean": -8, "nod": 16}
REACHING = {"left": (0.34, 1.16, 0.56), "right": (-0.34, 1.16, 0.56), "lean": 20, "nod": 0, "hips": (0, -0.06, 0.04)}
RAGE = {"left": (0.34, 1.62, 0.18), "right": (-0.34, 1.62, 0.18), "lean": 0, "nod": -26, "look": 0, "hips": (0, -0.04, 0)}
SHRUNK = {
    0.0: {}, 0.55: LOOMING, 1.0: {}, 1.5: REACHING, ZAPS[0]: {},
    ZAPS[0] + 0.12: FLINCH,
    # What happened to my hands?
    2.55: {**STONE, "left": (0.17, 1.24, 0.38), "right": (-0.17, 1.24, 0.38), "nod": 24},
    2.75: {"look": 16}, 3.0: {"look": -16}, 3.2: {"look": 0, "nod": -20},
    3.45: LOOMING, 3.9: REACHING, ZAPS[1]: {},
    ZAPS[1] + 0.12: FLINCH,
    4.7: {**STONE, "nod": -34}, 5.1: {},
    5.35: RAGE, 6.1: {},
    PUTT: RAGE,
    PUTT + 0.1: {"left": (0.62, 1.60, 0.05), "right": (-0.62, 1.60, 0.05), "lean": -12, "nod": -10, "hips": (0, 0, 0),
                 "lfoot": (0.42, 0.12, 0.05), "rfoot": (-0.42, 0.12, 0.05)},
    PUTT_END: {},
}


def putt(body):
    at = follow(PUTTING, REGAL)
    for t in np.arange(0, PUTT_END + 1e-6, 1 / FPS):
        k = at(t)
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        turns = [grip(FIST, k["fingers"], k["thumb"]), grip(STAFF, k["head"], X)]
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]), look=k["look"][0], hand_turns=turns, foot_turn=np.eye(3))


def shrunk(body):
    at = follow(SHRUNK, ROCK)
    for t in np.arange(0, PUTT_END + 1e-6, 1 / FPS):
        k = at(t)
        if CHARGE[0] - 0.3 < t < PUTT:  # Hops with rage, all the way to her feet, shaking his fists.
            share = min(1, (t - CHARGE[0] + 0.3) / 0.15, (PUTT - t) / 0.05)
            hop = 0.26 * share * abs(np.sin(np.pi * (t - CHARGE[0]) / 0.275))
            shake = 0.17 * share * np.sin(2 * np.pi * t / 0.275)
            for name in ("hips", "lfoot", "rfoot"):
                k[name] = k[name] + hop * Y
            k["left"], k["right"] = k["left"] + (hop + shake) * Y, k["right"] + (hop - shake) * Y
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]), look=k["look"][0], foot_turn=np.eye(3))


# --- The pawn turns the queen to stone -----------------------------------------------------

CAST, BOUNCE, STRUCK, CREEP, NUDGE, CRUMBLE, MIRROR_END = 2.1, 2.4, 2.75, [4.2, 4.8], 5.2, 6.4, 8.7

COWER = {"left": (0.05, 1.18, 0.42), "front": (0.0, 0.3, 1.0), "right": (-0.36, 0.86, -0.04), "point": (-0.15, 0.9, 0.3),
         "hips": (0, -0.34, -0.04), "lean": 14, "nod": 30, "look": 0, "yaw": 0, "tilt": 0}
CHEER = {"left": (0.46, 1.50, 0.10), "front": (0.4, 0.3, 0.8), "right": (-0.34, 1.72, 0.06), "point": (0.0, 1.0, 0.1),
         "hips": (0, -0.03, 0), "lean": -6, "nod": -18, "look": 0, "yaw": 0, "tilt": 0}
MIRROR = {
    0.0: {},
    # Shakes his spear at her.
    0.3: {"right": (-0.30, 1.24, -0.06)}, 0.5: {"right": (-0.26, 1.02, -0.12)},
    0.7: {"right": (-0.30, 1.24, -0.06)}, 0.9: {"right": (-0.26, 1.02, -0.12)},
    # Sees the light gather, and gets behind his shield.
    1.35: {"nod": -30, "lean": -8, "hips": (0, -0.05, -0.02)}, 1.6: {},
    1.9: COWER, BOUNCE: {},
    BOUNCE + 0.09: {"left": (0.06, 1.12, 0.34), "hips": (0, -0.38, -0.08), "lean": 4},
    2.7: COWER, 3.3: {},
    # Is she still there? Is she all right?
    3.6: {"left": (0.36, 1.06, 0.28), "front": (0.3, 0.1, 1.0), "hips": (0, -0.16, 0), "lean": 4, "nod": -16, "tilt": 9, "look": -16},
    3.8: {}, 4.0: {"tilt": -9, "look": 16}, CREEP[0]: {},
    # Creeps up (the game moves him) for one careful poke.
    4.35: {"rfoot": (-0.15, 0.10, -0.06)}, 4.5: {"rfoot": MARCHER["rfoot"]}, 4.65: {"lfoot": (0.13, 0.10, 0.20)},
    CREEP[1]: {**MARCHER, "right": (-0.28, 1.06, -0.24), "point": (0.08, 0.2, 1.0), "lean": -4, "nod": -8},
    NUDGE: {"right": (-0.22, 1.16, 0.12), "point": (0.12, 0.2, 1.0), "lean": 12, "yaw": 0, "hips": (0, -0.10, 0.05)},
    NUDGE + 0.12: {},
    5.55: dict(MARCHER), 5.85: {"tilt": 10, "nod": -18, "lean": 6}, CRUMBLE: {},
    CRUMBLE + 0.14: {**COWER, "hips": (0, -0.24, -0.06), "lean": -8},
    CRUMBLE + 0.3: COWER, 7.05: {},
    # Oh! He did that!
    7.3: {"left": (0.36, 1.06, 0.28), "front": (0.3, 0.1, 1.0), "hips": (0, -0.12, 0), "lean": 12, "nod": 26}, 7.45: {},
    7.7: CHEER, 7.85: {"right": (-0.34, 1.42, 0.06), "hips": (0, -0.09, 0)}, 8.0: CHEER,
    8.15: {"right": (-0.34, 1.42, 0.06), "hips": (0, -0.09, 0)}, 8.3: CHEER,
    MIRROR_END: dict(MARCHER),
}

BEHIND_HAND = {"left": (0.05, 1.46, 0.24), "fingers": (-0.7, 0.7, 0), "thumb": (0, 0.7, 0.7), "lean": -6}
PETRIFY = {
    0.0: {},
    # What is that, down there? How sweet.
    0.35: {"nod": 24, "lean": 8}, 0.6: {**BEHIND_HAND, "nod": 16},
    0.7: {"nod": 4}, 0.8: {"nod": 16}, 0.9: {"nod": 4}, 1.0: {"nod": 16}, 1.15: {},
    1.5: {**WIND, **ON_HIP, "nod": 10}, 1.85: {},
    CAST: {**FIRE, **ON_HIP, "head": (0.05, 0.05, 1), "nod": 16}, STRUCK: {},
    STRUCK + 0.14: {"lean": -14, "nod": 8, "left": (0.44, 1.30, 0.30), "fingers": (0.1, 1, 0.1), "thumb": (-1, 0, 0),
                    "right": (-0.46, 1.16, 0.24), "head": (-0.1, 1, 0.1), "yaw": 0, "look": 0, "hips": (0, -0.04, -0.03)},
    # Looks at her own hand, and that is how she stays.
    STRUCK + 0.6: {"lean": -4, "nod": 14, "look": 14, "left": (0.22, 1.40, 0.36), "thumb": (1, 0, 0)},
    MIRROR_END: {},
}


def mirror(body):
    at = follow(MIRROR, MARCHER)
    for t in np.arange(0, MIRROR_END + 1e-6, 1 / FPS):
        k = at(t)
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        turns = [grip(ROUND_SHIELD, k["front"], -Y), grip(SPEAR, k["point"], X)]
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]) @ turn(Z, k["tilt"][0]), look=k["look"][0],
                        hand_turns=turns, foot_turn=np.eye(3))


def petrify(body):
    at = follow(PETRIFY, REGAL)
    for t in np.arange(0, MIRROR_END + 1e-6, 1 / FPS):
        k = at(t)
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        turns = [grip(FIST, k["fingers"], k["thumb"]), grip(STAFF, k["head"], X)]
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]), look=k["look"][0], hand_turns=turns, foot_turn=np.eye(3))


# --- Two queens duel with magic -------------------------------------------------------------

LOCK, LOSING, EVEN, TURNED_TO, STAMP, HEX_END = 1.7, 2.7, 3.3, 4.4, 7.4, 8.6

HEXING = {"right": (-0.26, 1.24, 0.36), "head": (0.05, 0.75, 0.65), "left": (0.20, 1.30, 0.50), "fingers": (0, 0.9, 0.5),
          "thumb": (-1, 0, 0), "lean": 8, "nod": 2, "yaw": 0, "look": 0, "hips": (0, -0.08, 0.02),
          "lfoot": (0.14, 0, 0.18), "rfoot": (-0.15, 0, -0.16)}
OVERPOWERED = {"right": (-0.28, 1.26, 0.18), "head": (0.0, 0.95, 0.2), "left": (0.22, 1.34, 0.32), "lean": -16, "nod": 10, "hips": (0, -0.18, -0.08)}
PRESSING = {"right": (-0.24, 1.26, 0.46), "head": (0.05, 0.65, 0.75), "left": (0.18, 1.36, 0.58), "lean": 16, "hips": (0, -0.10, 0.08)}
HEX = {
    0.0: {}, 0.35: {**ON_HIP, "nod": -12}, 0.8: {"nod": -14, "look": 12},
    1.25: {**WIND, "left": (0.30, 1.30, 0.20)}, LOCK - 0.12: {}, LOCK: HEXING,
    LOSING - 0.2: OVERPOWERED, LOSING + 0.15: {**OVERPOWERED, "hips": (0, -0.24, -0.10), "lean": -20},
    # Oh no you don't.
    EVEN: HEXING, EVEN + 0.35: {}, TURNED_TO: PRESSING, TURNED_TO + 0.35: {},
    # Where has she gone? Bends down for a look.
    5.1: {**REGAL, "nod": 6}, 5.6: {**REGAL, "lean": 30, "nod": 24, "hips": (0, -0.05, -0.05), "left": (0.20, 0.80, 0.34)}, 6.05: {},
    6.3: {**REGAL, "left": (0.05, 1.46, 0.24), "fingers": (-0.7, 0.7, 0), "thumb": (0, 0.7, 0.7), "lean": -6, "nod": 6},
    6.4: {"nod": 14}, 6.5: {"nod": 4}, 6.6: {"nod": 14}, 6.7: {"nod": 4}, 6.8: {"nod": 12},
    # Shoo!
    STAMP - 0.3: {**REGAL, "right": (-0.30, 1.42, 0.34), "lean": -4, "nod": 10}, STAMP - 0.12: {},
    STAMP: {"right": (-0.30, 1.02, 0.38), "lean": 8, "nod": 18}, STAMP + 0.35: {},
    8.0: {**REGAL, "nod": -10}, HEX_END: dict(REGAL),
}
HEXED = {
    0.0: {}, 0.5: {**ON_HIP, "nod": -10, "look": -10}, 0.95: {},
    1.25: {**WIND, "left": (0.30, 1.30, 0.20)}, LOCK - 0.12: {}, LOCK: HEXING,
    LOSING - 0.2: PRESSING, LOSING + 0.15: {**PRESSING, "lean": 20},
    EVEN: HEXING, EVEN + 0.35: {"lean": 2},
    TURNED_TO - 0.3: OVERPOWERED,
    TURNED_TO: {**OVERPOWERED, "lean": -26, "hips": (0, -0.26, -0.12), "left": (0.42, 1.50, 0.26), "right": (-0.42, 1.44, 0.14), "nod": -6},
    HEX_END: {},
}


def witch(body, keys, trembling):
    at = follow(keys, REGAL)
    for t in np.arange(0, HEX_END + 1e-6, 1 / FPS):
        k = at(t)
        if LOCK < t < trembling:  # Both strain against it.
            k["right"] = k["right"] + 0.012 * np.sin(2 * np.pi * t * 9) * Y
            k["left"] = k["left"] + 0.014 * np.sin(2 * np.pi * t * 8 + 1) * Y
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        turns = [grip(FIST, k["fingers"], k["thumb"]), grip(STAFF, k["head"], X)]
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]), look=k["look"][0], hand_turns=turns, foot_turn=np.eye(3))


def hex_(body):
    yield from witch(body, HEX, TURNED_TO + 0.3)


def hexed(body):
    yield from witch(body, HEXED, TURNED_TO)


# --- The pawn kneels to be promoted ---------------------------------------------------------

TURNED, KNELT, OATH_END = 0.7, 1.25, 2.4

OATH = {
    0.0: {"yaw": 0, "look": 0, "nod": 0},
    # The game turns him round; he steps with it.
    0.12: {"rfoot": (-0.13, 0.09, 0.0)}, 0.28: {"rfoot": (-0.14, 0, 0.06), "lfoot": (0.13, 0, 0.0)},
    0.42: {"lfoot": (0.13, 0.09, 0.0)}, 0.58: {"lfoot": (0.13, 0, 0.0)},
    TURNED: {"hips": (0, -0.05, 0), "nod": -6},
    # Down on one knee, spear planted beside him, head bowed.
    KNELT: {"hips": (0, -0.42, -0.04), "lfoot": (0.13, 0, 0.30), "rfoot": (-0.13, 0.05, -0.42), "lean": 10, "nod": 32,
            "right": (-0.42, 0.98, 0.26), "point": (0.0, 1.0, 0.05), "left": (0.26, 0.70, 0.34), "front": (0.2, 0.1, 1.0)},
    1.6: {},
    # Looks up into the light.
    2.0: {"nod": -26, "lean": 0}, OATH_END: {},
}


def oath(body):
    at = follow(OATH, MARCHER)
    for t in np.arange(0, OATH_END + 1e-6, 1 / FPS):
        k = at(t)
        ankles = [body.rest[J[s + "Foot"]] * Y + k[name] for s, name in (("Left", "lfoot"), ("Right", "rfoot"))]
        turns = [grip(ROUND_SHIELD, k["front"], -Y), grip(SPEAR, k["point"], X)]
        down = np.clip((t - TURNED) / (KNELT - TURNED), 0, 1)
        # The foot behind him stands on its toes.
        yield body.pose(body.rest[0] + k["hips"], k["lean"][0], k["nod"][0], [k["left"], k["right"]], [-X, X], ankles,
                        hip_turn=turn(Y, k["yaw"][0]), look=k["look"][0], hand_turns=turns,
                        foot_turn=(np.eye(3), turn(X, 65 * down)))


CLIPS_BY_NAME = {"eat": (eat, "r"), "struggle": (struggle, "q"), "duel": (duel, "n"), "limbless": (limbless, "n"),
                 "smash": (smash, "r"), "poke": (poke, "p"),
                 "shoot": (shoot, "k"), "flourish": (flourish, "b"), "dub": (dub, "b"), "kneel": (kneel, "n"),
                 "putt": (putt, "q"), "shrunk": (shrunk, "r"),
                 "mirror": (mirror, "p"), "petrify": (petrify, "q"),
                 "oath": (oath, "p"), "hex": (hex_, "q"), "hexed": (hexed, "q")}


def main():
    CLIPS.mkdir(parents=True, exist_ok=True)
    body = Body()
    jobs = []
    only = sys.argv[1].split(",") if len(sys.argv) > 1 else list(CLIPS_BY_NAME)
    for name in only:
        make, piece = CLIPS_BY_NAME[name]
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
                                  "duel": {"duration": DUEL_END, "clashes": CLASHES, "cuts": CUTS, "shove": SHOVE},
                                  "smash": {"duration": SMASH_END, "pokes": POKES, "bonk": BONK, "slam": SLAM},
                                  "shoot": {"duration": SHOW_END, "draw": DRAW, "shot": SHOT, "blow": BLOW, "stow": STOW},
                                  "dub": {"duration": DUB_END, "halt": HALT, "taps": TAPS, "blows": BLOWS},
                                  "putt": {"duration": PUTT_END, "casts": CASTS, "zaps": ZAPS, "charge": CHARGE, "putt": PUTT},
                                  "mirror": {"duration": MIRROR_END, "cast": CAST, "bounce": BOUNCE, "struck": STRUCK,
                                             "creep": CREEP, "nudge": NUDGE, "crumble": CRUMBLE},
                                  "hex": {"duration": HEX_END, "lock": LOCK, "losing": LOSING, "even": EVEN,
                                          "changed": TURNED_TO, "stamp": STAMP},
                                  "oath": {"duration": OATH_END, "turned": TURNED, "knelt": KNELT},
                                  "hands": {u: {s: HANDS[u][s] for s in ("left", "right")}
                                            for u in ("w_r", "b_r", "w_k", "b_k")}}, indent=2) + "\n")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()

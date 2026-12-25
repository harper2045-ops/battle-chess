"""Hand-animated fights for the ordinary captures: one short story per attacker.

  pawn    his jabs are swatted away and laughed at; he ducks, stabs a foot and trips the hopper
  knight  three clashes, a spinning slash, and he turns his back before the other one topples
  bishop  sidesteps, bonks a head, blesses the dizzy victim and pushes it over
  rook    ignores two blows, wags a finger and slaps the victim into a spin
  king    parries while yawning, kicks the victim away and straightens his crown

Each story is a clip for the attacker (`brawl`) and one for whoever loses (`vs_p`, `vs_n`...),
on one shared clock. The queen casts instead, and pairs with a fight of their own
(make_signature_moves.py) are left out. Same method and same venv as that script; only the CPU:
    ~/image-to-3dlab/.venv/bin/python scripts/assets/make_brawls.py [p,k]
Writes the moves next to the others and src/battle/brawlTiming.json. Then run pack_units.py.
"""
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from make_signature_moves import (CLIPS, FINAL, FIST, FPS, J, LAB, MACE, ROUND_SHIELD, SHIELD, SPEAR, SWORD, TIMING,
                                  Body, X, Y, Z, autorig_api, follow, grip, pack, turn)

JOBS = 6
# What each piece holds: left hand, right hand.
HOLDS = {"p": (ROUND_SHIELD, SPEAR), "n": (SHIELD, SWORD), "b": (None, MACE), "r": (None, None),
         "q": (None, SPEAR), "k": (None, SWORD)}

# Controls, as in make_signature_moves.py; `spin` turns the whole fighter on the spot and
# `topple` lays him on his back (+) or his face (-).
READY = {
    "hips": (0, -0.06, 0), "yaw": -16, "lean": 3, "tilt": 0, "nod": 2, "look": 14, "topple": 0, "spin": 0,
    "left": (0.28, 1.08, 0.32), "right": (-0.32, 1.06, 0.26), "weapon": (0.12, 0.8, 0.55),
    "lfoot": (0.13, 0, 0.16), "rfoot": (-0.15, 0, -0.16),
}
CALM = {**READY, "hips": (0, -0.02, 0), "yaw": -4, "lean": 0, "look": 4,
        "left": (0.34, 0.90, 0.10), "right": (-0.36, 0.95, 0.16), "weapon": (-0.15, -0.75, 0.6)}
DOWN = {"topple": 84, "hips": (0, -0.84, -0.42)}

# What victims do when they swing at the attacker and are stopped, or not.
WINDUP = {"right": (-0.38, 1.62, -0.02), "weapon": (-0.2, 0.6, -0.8), "yaw": -32, "lean": -5}
CHOP = {"right": (-0.08, 1.24, 0.48), "weapon": (0.2, 0.25, 0.95), "yaw": 4, "lean": 14, "hips": (0, -0.10, 0.06)}


def fall(at, back=-0.42, sharp=0.42):
    """Over backwards, landing `sharp` seconds later, with a small bounce."""
    land = at + sharp
    return {at: {"topple": 4}, land: {**DOWN, "hips": (0, -0.84, back), "lean": 0, "nod": 0, "tilt": 0},
            land + 0.1: {"topple": 78}, land + 0.2: {"topple": 84}}


# --- Pawn ---------------------------------------------------------------------------------
JAB1, JAB2, SWING, FOOT, TRIP, P_END = 0.8, 1.5, 2.75, 3.3, 4.5, 6.0
COCKED = {"right": (-0.28, 0.98, -0.24), "weapon": (0.12, 0.3, 0.95), "lean": -4, "yaw": -22, "hips": (0, -0.08, 0)}
JAB = {"right": (-0.18, 1.10, 0.36), "weapon": (0.08, 0.12, 1), "lean": 14, "yaw": 6, "hips": (0, -0.12, 0.10)}
SWATTED = {"weapon": (0.7, 0.3, 0.6), "lean": 4, "yaw": 20}
PAWN = {
    0.0: {}, 0.55: COCKED, JAB1: JAB, JAB1 + 0.12: SWATTED,
    1.2: COCKED, JAB2: JAB, JAB2 + 0.12: {**SWATTED, "weapon": (-0.7, 0.3, 0.6), "yaw": -24},
    1.95: {**READY, "lean": -6, "nod": 16}, 2.5: {},
    # Under the swing, and straight into a foot.
    SWING - 0.06: {"hips": (0, -0.40, 0.02), "lean": 26, "nod": -10, "right": (-0.30, 0.74, -0.10), "weapon": (0.05, -0.2, 1),
                   "left": (0.16, 1.10, 0.30)},
    SWING + 0.25: {},
    FOOT: {"right": (-0.14, 0.60, 0.44), "weapon": (0.02, -0.55, 0.85), "lean": 32, "hips": (0, -0.38, 0.10)},
    FOOT + 0.18: {}, 3.8: {**READY, "nod": 8}, 4.05: {},
    # The shaft sweeps the other leg away.
    4.28: {"right": (-0.42, 0.74, 0.12), "weapon": (-0.75, -0.3, 0.6), "yaw": -36, "hips": (0, -0.24, 0), "lean": 16},
    TRIP: {"right": (0.04, 0.66, 0.42), "weapon": (0.15, -0.38, 0.9), "yaw": 10, "lean": 24},
    TRIP + 0.16: {"right": (0.22, 0.72, 0.36), "weapon": (0.85, -0.25, 0.5), "yaw": 30},
    5.0: READY,
    # Hooray for the little man.
    5.25: {"right": (-0.30, 1.62, 0.10), "weapon": (0, 1, 0.1), "left": (0.34, 1.40, 0.14), "lean": -8, "nod": -16, "yaw": 0, "look": 0},
    5.42: {"right": (-0.30, 1.40, 0.12), "left": (0.34, 1.20, 0.16)},
    5.6: {"right": (-0.30, 1.64, 0.10), "left": (0.34, 1.42, 0.14)},
    P_END: CALM,
}
VS_PAWN = {
    0.0: {}, 0.6: {},
    JAB1 + 0.04: {"right": (-0.02, 1.10, 0.42), "weapon": (0.75, 0.5, 0.45), "yaw": 14},
    1.15: {},
    JAB2 + 0.04: {"right": (-0.42, 1.08, 0.36), "weapon": (-0.6, 0.55, 0.6), "yaw": -24},
    # Ha, ha, ha.
    1.8: {**CALM, "left": (0.12, 1.06, 0.22), "lean": -14, "nod": -24}, 1.94: {"lean": -8}, 2.08: {"lean": -15}, 2.22: {"lean": -8},
    2.36: {"lean": -14},
    2.58: {**READY, **WINDUP},
    SWING: {"right": (0.02, 1.34, 0.46), "weapon": (0.5, 0.15, 0.85), "yaw": 10, "lean": 10},
    SWING + 0.18: {"right": (0.30, 1.12, 0.30), "weapon": (0.95, -0.1, 0.2), "yaw": 32, "look": -10},
    FOOT: {"nod": 20},
    # Hops about holding the foot.
    FOOT + 0.2: {**READY, "yaw": 0, "look": 0, "nod": -30, "lean": -4, "lfoot": (0.10, 0.42, 0.30), "left": (0.14, 0.86, 0.36),
                 "right": (-0.48, 1.30, 0.06), "weapon": (-0.5, 0.85, 0.1), "rfoot": (-0.05, 0, 0), "hips": (-0.04, -0.06, 0)},
    3.9: {"nod": 24, "lean": 14, "tilt": 7}, 4.2: {"tilt": -7}, TRIP: {"tilt": 0},
    **fall(TRIP + 0.04), P_END: {},
}


def hopping(t, k):
    if FOOT + 0.25 < t < TRIP:
        hop = 0.12 * abs(np.sin(np.pi * (t - FOOT - 0.25) / 0.34))
        for name in ("hips", "lfoot", "rfoot", "left"):
            k[name] = k[name] + [0, hop, 0]


# --- Knight -------------------------------------------------------------------------------
CLASH1, CLASH2, LOCK, PUSH, SLASH, TOPPLE, N_END = 0.7, 1.35, 2.0, 2.65, 3.4, 4.75, 6.2
KNIGHT = {
    0.0: {}, 0.42: WINDUP,
    CLASH1: {"right": (-0.10, 1.32, 0.44), "weapon": (0.35, 0.6, 0.7), "yaw": 0, "lean": 10, "hips": (0, -0.08, 0.05)},
    1.05: {"right": (0.24, 1.10, 0.16), "weapon": (0.8, 0.1, -0.5), "yaw": 30, "lean": 2, "hips": (0, -0.12, 0)},
    CLASH2: {"right": (-0.20, 0.92, 0.46), "weapon": (-0.45, 0.15, 0.85), "yaw": -6, "lean": 12, "hips": (0, -0.16, 0.05)},
    1.68: WINDUP,
    # Blade to blade, leaning on each other.
    LOCK: {"right": (-0.06, 1.36, 0.40), "weapon": (0.3, 0.9, 0.3), "yaw": 4, "lean": 14, "hips": (0, -0.10, 0.08)},
    2.2: {"lean": 18}, 2.4: {"lean": 11, "right": (-0.06, 1.32, 0.34)},
    PUSH: {"right": (-0.06, 1.38, 0.52), "lean": 22, "hips": (0, -0.12, 0.14), "left": (0.12, 1.26, 0.46)},
    2.9: {**READY, "right": (-0.46, 1.10, 0.0), "weapon": (-0.9, 0.1, -0.3), "yaw": -40, "hips": (0, -0.16, 0), "spin": 0},
    SLASH - 0.12: {"spin": 285, "right": (-0.44, 1.16, 0.26), "weapon": (-0.85, 0.05, 0.5), "yaw": -20},
    SLASH: {"spin": 360, "right": (-0.06, 1.18, 0.50), "weapon": (0.1, 0, 1), "yaw": 6, "lean": 10},
    SLASH + 0.18: {"right": (0.32, 1.06, 0.34), "weapon": (0.95, -0.1, 0.3), "yaw": 30, "hips": (0, -0.22, 0.04)},
    3.95: {},
    # Does not even wait to see it.
    4.4: {**CALM, "spin": 540}, TOPPLE + 0.4: {}, 5.3: {"look": 60, "nod": 10}, 5.6: {}, N_END: {**CALM, "spin": 720},
}
VS_KNIGHT = {
    0.0: {}, 0.45: {"right": (-0.24, 1.20, 0.34)},
    CLASH1: {"right": (-0.12, 1.36, 0.42), "weapon": (0.45, 0.7, 0.5), "lean": -4},
    1.05: {"right": (-0.26, 1.10, 0.32), "weapon": (0.1, 0.5, 0.85)},
    CLASH2: {"right": (0.02, 0.92, 0.42), "weapon": (0.5, 0.2, 0.85), "yaw": 6, "lean": 4, "hips": (0, -0.12, -0.04)},
    1.7: {**WINDUP, "hips": (0, -0.06, -0.04)},
    LOCK: {"right": (-0.06, 1.36, 0.42), "weapon": (0.3, 0.9, 0.3), "yaw": 4, "lean": 14, "hips": (0, -0.10, 0.02)},
    2.2: {"lean": 11}, 2.4: {"lean": 17}, PUSH: {"lean": 6},
    PUSH + 0.2: {"right": (-0.44, 1.50, 0.10), "weapon": (-0.4, 0.9, -0.1), "left": (0.48, 1.25, 0.12), "lean": -18, "yaw": 0,
                 "hips": (0, -0.08, -0.14), "rfoot": (-0.15, 0, -0.34)},
    3.1: {**READY, "hips": (0, -0.08, -0.10), "rfoot": (-0.15, 0, -0.28)},
    SLASH: {}, SLASH + 0.12: {"lean": -8, "yaw": 16, "nod": -8, "right": (-0.40, 1.10, 0.20), "weapon": (-0.3, 0.7, 0.6)},
    # Still standing? He checks. Then not.
    3.85: {"lean": 0, "yaw": 0, "look": 0, "nod": 0, "left": (0.36, 0.92, 0.10), "right": (-0.38, 0.92, 0.12), "weapon": (-0.45, 0.88, 0.1),
           "hips": (0, -0.03, -0.08), "rfoot": (-0.12, 0, -0.10), "lfoot": (0.12, 0, -0.02)},
    4.15: {"nod": 34}, 4.45: {"nod": -4}, TOPPLE - 0.05: {},
    **fall(TOPPLE, -0.50, 0.55), N_END: {},
}

# --- Bishop -------------------------------------------------------------------------------
MISS, BLOCK, BONK, POKE, B_END = 0.8, 1.6, 2.6, 4.5, 5.9
BISHOP = {
    0.0: CALM, 0.6: {},
    MISS: {"hips": (0.44, -0.12, 0), "tilt": -10, "lfoot": (0.58, 0, 0.10), "rfoot": (0.26, 0, -0.10), "look": -12},
    1.05: {}, 1.35: {**READY},
    BLOCK: {"right": (-0.04, 1.52, 0.36), "weapon": (0.75, 0.6, 0.2), "left": (0.30, 1.46, 0.30), "lean": -6, "hips": (0, -0.14, 0)},
    1.85: {"hips": (0, -0.10, 0)},
    2.25: {**WINDUP, "right": (-0.30, 1.76, 0.0), "lean": -10, "hips": (0, -0.03, 0)},
    BONK: {"right": (-0.12, 1.50, 0.48), "weapon": (0.05, 0.15, 1), "yaw": 6, "lean": 12, "hips": (0, -0.05, 0.10), "left": (0.34, 1.0, 0.10)},
    BONK + 0.15: {}, 3.0: {**CALM, "nod": 8},
    # Bless you, my child: up, down, left, right.
    3.25: {"left": (0.10, 1.58, 0.36)}, 3.45: {"left": (0.10, 1.22, 0.42)}, 3.6: {"left": (0.12, 1.42, 0.40)},
    3.75: {"left": (0.30, 1.42, 0.36)}, 3.95: {"left": (-0.06, 1.42, 0.38)}, 4.2: {"left": (0.12, 1.36, 0.22), "lean": -2},
    POKE: {"left": (0.04, 1.36, 0.58), "lean": 10, "hips": (0, -0.04, 0.08)},
    4.75: {"left": (0.06, 1.32, 0.40)},
    5.1: {**CALM, "left": (0.06, 1.18, 0.28), "nod": 28}, 5.5: {}, B_END: CALM,
}
VS_BISHOP = {
    0.0: {}, 0.5: WINDUP,
    MISS: {**CHOP, "right": (-0.10, 1.05, 0.52), "weapon": (0.1, -0.2, 1), "lean": 22},
    1.0: {"lean": 26, "right": (0.0, 0.86, 0.46)},
    1.3: {**WINDUP, "right": (-0.28, 1.72, -0.02)},
    BLOCK: {"right": (-0.10, 1.46, 0.46), "weapon": (0.1, 0.4, 0.9), "yaw": 0, "lean": 12, "hips": (0, -0.05, 0.05)},
    1.76: {"right": (-0.26, 1.58, 0.24), "weapon": (-0.2, 0.9, 0.2), "lean": -8},
    2.2: {**READY, "nod": -10}, BONK: {},
    BONK + 0.08: {"hips": (0, -0.34, 0), "nod": 18, "lean": 6, "yaw": 0, "look": 0},
    2.95: {"hips": (0, -0.06, 0), "left": (0.42, 0.98, 0.12), "right": (-0.42, 0.98, 0.10), "weapon": (-0.45, 0.88, 0.1), "nod": 6},
    # Seeing stars.
    3.2: {"tilt": 11, "lean": 5}, 3.45: {"tilt": 0, "lean": -9}, 3.7: {"tilt": -11, "lean": 2}, 3.95: {"tilt": 0, "lean": 9},
    4.2: {"tilt": 9, "lean": -3}, POKE: {"tilt": 0, "lean": 0},
    **fall(POKE + 0.05, -0.45, 0.5), B_END: {},
}

# --- Rook golem ---------------------------------------------------------------------------
HIT1, HIT2, SLAP, DROP, R_END = 0.7, 1.35, 3.2, 4.85, 6.0
STANDING = {**CALM, "left": (0.36, 0.86, 0.10), "right": (-0.36, 0.86, 0.10), "yaw": 0, "look": 0}
ROOK = {
    0.0: {}, HIT1: {}, 1.1: {"nod": 32, "lean": 6}, 1.7: {},
    # Tut, tut, tut.
    1.95: {"right": (-0.24, 1.46, 0.36), "nod": 12, "lean": 0}, 2.1: {"right": (-0.38, 1.44, 0.34)}, 2.25: {"right": (-0.18, 1.46, 0.36)},
    2.4: {"right": (-0.38, 1.44, 0.34)}, 2.55: {"right": (-0.20, 1.46, 0.36)},
    2.95: {"right": (-0.62, 1.28, -0.12), "yaw": -46, "lean": -2, "hips": (0, -0.08, 0), "nod": 6}, 3.05: {},
    SLAP: {"right": (-0.06, 1.26, 0.56), "yaw": 14, "lean": 10, "hips": (0, -0.10, 0.08)},
    SLAP + 0.15: {"right": (0.36, 1.16, 0.40), "yaw": 46},
    3.8: {**STANDING, "nod": 14, "look": 10}, 4.7: {"look": 0},
    5.0: {"left": (0.05, 1.20, 0.40), "right": (-0.05, 1.02, 0.40)}, 5.2: {"left": (0.05, 1.02, 0.40), "right": (-0.05, 1.20, 0.40)},
    5.4: {"left": (0.05, 1.20, 0.40), "right": (-0.05, 1.02, 0.40)}, 5.6: {"left": (0.05, 1.02, 0.40), "right": (-0.05, 1.20, 0.40)},
    R_END: STANDING,
}
VS_ROOK = {
    0.0: {}, 0.4: WINDUP, HIT1: CHOP, HIT1 + 0.12: {"right": (-0.22, 1.42, 0.28), "weapon": (-0.1, 0.9, 0.3), "lean": 0},
    1.05: WINDUP, HIT2: CHOP, HIT2 + 0.12: {"right": (-0.22, 1.42, 0.28), "weapon": (-0.1, 0.9, 0.3), "lean": 0},
    # Looks at the weapon, then up, and up.
    1.8: {**READY, "nod": 14, "yaw": 0}, 2.2: {"nod": -26, "lean": -5}, 2.9: {"hips": (0, -0.10, -0.04), "lean": -9}, SLAP: {"spin": 0},
    SLAP + 0.12: {"spin": 130, "nod": 0, "look": 0, "lean": 0, "left": (0.56, 1.30, 0.05), "right": (-0.56, 1.30, 0.05), "weapon": (-0.95, 0.2, 0.1),
                  "lfoot": (0.05, 0, 0.03), "rfoot": (-0.05, 0, -0.03), "hips": (0, -0.03, 0)},
    3.75: {"spin": 720}, 4.35: {"spin": 1080}, 4.5: {"lfoot": (0.16, 0, 0.06), "rfoot": (-0.16, 0, -0.06), "tilt": 10, "left": (0.44, 1.05, 0.10), "right": (-0.44, 1.05, 0.10)},
    4.68: {"tilt": -10, "lean": 6}, DROP: {"tilt": 0, "lean": 0},
    **fall(DROP + 0.02), R_END: {},
}

# --- King ---------------------------------------------------------------------------------
PARRY1, PARRY2, PARRY3, KICK, LAND, K_END = 0.8, 1.6, 2.4, 3.2, 3.75, 5.4
KING = {
    0.0: CALM, 0.5: {},
    PARRY1: {"right": (-0.04, 1.24, 0.40), "weapon": (0.4, 0.85, 0.3), "look": 40},
    1.05: {}, 1.3: {"left": (0.05, 1.46, 0.22), "nod": -16, "look": 20},  # a yawn, behind his hand
    PARRY2: {"right": (-0.38, 1.18, 0.38), "weapon": (-0.4, 0.85, 0.35)},
    1.95: {}, 2.15: {**READY, "nod": 4},
    PARRY3: {"right": (-0.05, 1.54, 0.34), "weapon": (0.85, 0.5, 0.15), "left": (0.34, 1.10, 0.20), "lean": -4, "hips": (0, -0.10, 0)},
    2.62: {"right": (-0.20, 1.66, 0.40), "weapon": (0.4, 0.9, 0.2)},
    2.95: {**CALM, "rfoot": (-0.08, 0.50, 0.18), "lean": -10, "hips": (0.05, -0.04, 0)},
    KICK: {"rfoot": (-0.04, 0.66, 0.88), "lean": -20, "hips": (0.05, -0.05, 0.10)},
    KICK + 0.15: {"rfoot": (-0.06, 0.48, 0.52)},
    3.65: CALM,
    # His crown has slipped.
    4.1: {"left": (0.14, 1.72, 0.14), "nod": 6}, 4.28: {"tilt": 3}, 4.46: {"tilt": -3}, 4.64: {"tilt": 0}, 5.0: CALM, K_END: {},
}
VS_KING = {
    0.0: {}, 0.5: WINDUP,
    PARRY1: CHOP, PARRY1 + 0.14: {"right": (0.10, 1.10, 0.38), "weapon": (0.8, 0.3, 0.5), "yaw": 16},
    1.3: {**WINDUP, "right": (0.26, 1.30, 0.10), "weapon": (0.8, 0.5, -0.3), "yaw": 30},
    PARRY2: {**CHOP, "weapon": (-0.2, 0.25, 0.95)}, PARRY2 + 0.14: {"right": (-0.38, 1.10, 0.34), "weapon": (-0.8, 0.3, 0.5), "yaw": -20},
    2.1: {**WINDUP, "right": (-0.26, 1.78, -0.04), "hips": (0, -0.02, 0)},
    PARRY3: {"right": (-0.10, 1.48, 0.46), "weapon": (0.1, 0.4, 0.9), "yaw": 0, "lean": 14, "hips": (0, -0.05, 0.05)},
    2.62: {"right": (-0.40, 1.66, 0.0), "weapon": (-0.4, 0.8, -0.5), "left": (0.46, 1.36, 0.10), "lean": -12, "hips": (0, -0.04, -0.04)},
    KICK: {"lean": -6},
    # Folds up, flies, lands and slides.
    KICK + 0.1: {"lean": 30, "nod": 24, "hips": (0, 0.06, -0.24), "left": (0.30, 1.12, 0.40), "right": (-0.34, 1.12, 0.36), "topple": 6},
    KICK + 0.3: {"lean": 24, "hips": (0, 0.10, -0.50), "topple": 42},
    LAND: {"lean": 0, "nod": 0, "topple": 84, "hips": (0, -0.84, -0.90)},
    LAND + 0.12: {"topple": 76, "hips": (0, -0.78, -1.00)}, LAND + 0.26: {"topple": 84, "hips": (0, -0.84, -1.08)},
    K_END: {},
}

# attacker: keys, victim's keys, extra for the victim, end, distance in squares, sounds.
# "down" is the victim's own fall. "winner:" and "loser:" are cries, in that piece's voice.
STORIES = {
    "p": (PAWN, VS_PAWN, hopping, P_END, 0.78, [(JAB1, "clash"), (JAB2, "clash"), (FOOT, "spear"), (TRIP, "tink"), (TRIP + 0.46, "down"),
         (1.85, "loser:laugh"), (FOOT + 0.05, "loser:hurt")]),
    "n": (KNIGHT, VS_KNIGHT, None, N_END, 0.72, [(CLASH1, "clash"), (CLASH2, "clash"), (LOCK, "clash"), (SLASH, "cut"), (TOPPLE + 0.55, "down"),
         (SLASH - 0.1, "winner:effort"), (TOPPLE, "loser:die")]),
    "b": (BISHOP, VS_BISHOP, None, B_END, 0.66, [(BLOCK, "clash"), (BONK, "bonk"), (POKE + 0.55, "down"),
         (BONK + 0.08, "loser:hurt"), (3.2, "winner:bless")]),
    "r": (ROOK, VS_ROOK, None, R_END, 0.66, [(HIT1, "tink"), (HIT2, "tink"), (SLAP, "stone"), (DROP + 0.44, "down"),
         (1.9, "winner:scold"), (SLAP + 0.05, "loser:hurt")]),
    "k": (KING, VS_KING, None, K_END, 0.72, [(PARRY1, "clash"), (PARRY2, "clash"), (PARRY3, "clash"), (KICK, "mace"), (LAND, "down"),
         (1.2, "winner:yawn"), (KICK + 0.05, "loser:hurt")]),
}
# Pairs with a fight of their own in make_signature_moves.py, and kings, who never meet.
# Every other piece can beat a king: that is how checkmate is shown.
TAKEN = {"rp", "rq", "nn", "kb", "kk"}


def act(body, keys, piece, extra=None, end=None):
    at = follow(keys, READY)
    holds = HOLDS[piece]
    for t in np.arange(0, end + 1e-6, 1 / FPS):
        k = at(t)
        if extra:
            extra(t, k)
        spin = turn(Y, k["spin"][0])
        base = spin @ turn(Y, k["yaw"][0]) @ turn(X, -k["topple"][0]) @ turn(Z, k["tilt"][0])
        hips = body.rest[0] + k["hips"]
        fallen = float(np.clip((abs(k["topple"][0]) - 6) / 50, 0, 1))
        here = k["hips"] * [1, 0, 1]
        # Lying down, arms and legs go where the body goes.
        ankles, hands = [], []
        for sign, side, foot, hand in ((1, "Left", "lfoot", "left"), (-1, "Right", "rfoot", "right")):
            stand = spin @ (body.rest[J[side + "Foot"]] * Y + k[foot])
            lie = hips + base @ np.array([0.14 * sign, -0.84, 0.03])
            ankles.append(stand * (1 - fallen) + lie * fallen)
            reach = spin @ k[hand] + here * min(1, 4 * fallen)
            sprawl = hips + base @ np.array([0.50 * sign, 0.56, 0.0])
            hands.append(reach * (1 - fallen) + sprawl * fallen)
        aim = k["weapon"] * (1 - fallen) + np.array([-0.8, 0.6, 0.0]) * fallen
        left = {"p": (np.array([0.1, 0.1, 1.0]), -Y), "n": (np.array([-0.1, -0.9, 0.3]), Z)}.get(piece)
        round_ = base if fallen > 0.05 else spin
        turns = [round_ @ grip(holds[0], *left) if left else None,
                 round_ @ grip(holds[1], aim, X) if holds[1] else None]
        yield body.pose(hips, k["lean"][0], k["nod"][0], hands, [-X, X], ankles, hip_turn=base, look=k["look"][0],
                        hand_turns=turns, foot_turn=base if fallen > 0.4 else spin)


def main():
    body = Body()
    only = sys.argv[1].split(",") if len(sys.argv) > 1 else list(STORIES)
    CLIPS.mkdir(parents=True, exist_ok=True)
    jobs = []
    for name in only:
        keys, lost, extra, end, _, _ = STORIES[name]
        casts = [("brawl", name, act(body, keys, name, end=end))]
        casts += [(f"vs_{name}", victim, act(body, lost, victim, extra, end)) for victim in HOLDS if name + victim not in TAKEN]
        for clip, piece, frames in casts:
            path = CLIPS / f"{piece}_{clip}.npz"
            rots, joints = map(np.array, zip(*frames))
            np.savez_compressed(path, **pack(rots, joints))
            jobs += [(path, f"{side}_{piece}", clip) for side in "wb"]

    def make(job):
        path, unit, clip = job
        out = FINAL / "moves" / f"{unit}_{clip}.glb"
        command = autorig_api.animate_command(FINAL / f"{unit}_rigged.glb", path, out, 0.0, 1.0)
        done = subprocess.run(command, cwd=str(LAB), capture_output=True, text=True, env={**os.environ, "HF_HUB_OFFLINE": "1"})
        if done.returncode or not out.exists():
            print(out.name, "FAILED", (done.stdout + done.stderr)[-500:], flush=True)
            return False
        return True

    with ThreadPoolExecutor(JOBS) as pool:
        results = list(pool.map(make, jobs))
    print(f"{sum(results)}/{len(results)} ok", flush=True)
    TIMING.with_name("brawlTiming.json").write_text(json.dumps(
        {name: {"duration": end, "distance": distance, "cues": [[round(t, 3), sound] for t, sound in sorted(cues)]}
         for name, (_, _, _, end, distance, cues) in STORIES.items()}, indent=2) + "\n")
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()

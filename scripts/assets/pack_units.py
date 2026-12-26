"""Pack each unit's mesh, skeleton and moves into one GLB for the game.

Run with Blender:
    Blender -b -P scripts/assets/pack_units.py [-- w_p,b_r]
Loads <unit>_idle.glb (mesh + idle), takes the action from each move GLB made by make_moves.py
and make_fight_clips.py (same skeleton), names the clips idle / attack / hit / death / walk /
fight, and
exports public/models/armies/<unit>.glb for the game, web-sized: textures shrunk to
1024 px WebP and the mesh Draco-compressed (three.js's own decoder, served from
public/draco/). Props are not baked in: the game attaches them from loadout.json so
battle scenes can drop or swap them (pack_props.py packs those).
"""
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np

FINAL = Path.home() / "image-to-3dlab" / "output" / "armies-final"
GAME = Path(__file__).resolve().parents[2] / "public" / "models" / "armies"
TEXTURE = 1024
UNITS = [f"{a}_{r}" for a in "wb" for r in "pnbrqk"]
MOVES = ["attack", "hit", "death", "walk", "fight"]  # fight: make_fight_clips.py
# One-off fights (make_signature_moves.py): the rook golem eats the queen and
# smashes the pawn, the knight who loses his limbs, the king who shoots the bishop,
# the bishop who knights the knight, the queen who putts the golem off the board, and
# the pawn whose shield turns the queen to stone. hex, hexed: two queens duel with magic. oath: a pawn kneels to be promoted.
EXTRA = {"r": ["eat", "smash", "shrunk"], "p": ["poke", "mirror", "oath"], "q": ["struggle", "putt", "petrify", "hex", "hexed"], "n": ["duel", "limbless", "kneel"],
         "k": ["shoot"], "b": ["flourish", "dub"]}
# Everyday fights (make_brawls.py): the winner's side, and how each piece loses to each other.
for winner, victims in {"p": "pnbrqk", "n": "pbrqk", "b": "pnbrqk", "r": "nbrk", "k": "pnrq"}.items():
    EXTRA.setdefault(winner, []).append("brawl")
    for victim in victims:
        EXTRA.setdefault(victim, []).append(f"vs_{winner}")


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return [o for o in bpy.data.objects if o not in before]


def take_action(objs, name):
    arm = next(o for o in objs if o.type == "ARMATURE")
    action = arm.animation_data.action
    action.name = name
    action.use_fake_user = True
    return action


def walk_in_place(arm, action):
    """Take the march out of the walk clip: the game moves the piece itself, and the clip's
    own 2-3 squares on top made pieces overshoot and snap back."""
    root = next(bone for bone in arm.pose.bones if bone.parent is None)
    path = f'pose.bones["{root.name}"].location'
    curves = [c for layer in action.layers for strip in layer.strips for bag in strip.channelbags
              for c in bag.fcurves if c.data_path == path]
    assert len(curves) == 3, f"no root path in {action.name}"
    keys = np.array([[key.co[1] for key in curve.keyframe_points] for curve in curves])
    # Blender's up is Z once the bone's own axes are undone; keep only that part of the path.
    axes = np.array((arm.matrix_world @ root.bone.matrix_local).to_3x3().normalized())
    path = axes @ keys
    path[:2] = path[:2, :1]
    for curve, values in zip(curves, axes.T @ path):
        for key, value in zip(curve.keyframe_points, values):
            key.co[1] = value
        curve.update()


def shrink_images(size):
    for image in bpy.data.images:
        if image.size[0] > size or image.size[1] > size:
            image.scale(min(size, image.size[0]), min(size, image.size[1]))


def export_web(path, **extra):
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                              export_image_format="WEBP", export_image_quality=85,
                              export_draco_mesh_compression_enable=True,
                              export_draco_mesh_compression_level=6, **extra)


def cut_webs(body, arm, action):
    """Delete the faces that fuse the golem's wrists to its hips.

    The generated golems hang their arms against their sides and a few faces join the two,
    so raising the arms pulled a sheet between them. Real faces grow by a few percent of
    the body's height at most; these grow by 20-60%."""
    mesh = next(o for o in body if o.type == "MESH" and o.find_armature() == arm)
    edges = np.array([e.vertices[:] for e in mesh.data.edges])
    rest = np.array([v.co[:] for v in mesh.data.vertices])
    height = np.ptp(rest, axis=0).max()

    def lengths(points):
        return np.linalg.norm(points[edges[:, 0]] - points[edges[:, 1]], axis=1)

    before, worst = lengths(rest), np.zeros(len(edges))
    keep = arm.animation_data.action
    arm.animation_data.action = action
    if action.slots:
        arm.animation_data.action_slot = action.slots[0]
    start, end = (int(v) for v in action.frame_range)
    for f in range(start, end + 1, 6):
        bpy.context.scene.frame_set(f)
        posed = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        worst = np.maximum(worst, (lengths(np.array([v.co[:] for v in posed.vertices])) - before) / height)
    arm.animation_data.action = keep
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bm.edges.ensure_lookup_table()
    faces = {f for i in np.flatnonzero(worst > 0.08) for f in bm.edges[i].link_faces}
    bmesh.ops.delete(bm, geom=list(faces), context="FACES")
    bm.to_mesh(mesh.data)
    bm.free()
    print("WEB", len(faces), "faces cut", flush=True)


def pack(unit):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body = import_glb(FINAL / f"{unit}_idle.glb")
    arm = next(o for o in body if o.type == "ARMATURE")
    take_action(body, "idle")
    actions = {}
    for move in MOVES + EXTRA.get(unit.split("_")[1], []):
        objs = import_glb(FINAL / "moves" / f"{unit}_{move}.glb")
        actions[move] = take_action(objs, move)
        for o in objs:
            bpy.data.objects.remove(o, do_unlink=True)
    walk_in_place(arm, actions["walk"])
    if "eat" in actions:
        cut_webs(body, arm, actions["eat"])
    bpy.ops.object.select_all(action="DESELECT")
    for o in body:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    shrink_images(TEXTURE)
    out = GAME / f"{unit}.glb"
    export_web(out, export_animations=True, export_animation_mode="ACTIONS", export_force_sampling=True)
    print("PACKED", unit, out, flush=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for unit in (argv[0].split(",") if argv else UNITS):
        pack(unit)


if __name__ == "__main__":
    main()

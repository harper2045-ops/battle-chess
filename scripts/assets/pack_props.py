"""Pack the 14 weapon and shield props for the game.

Run with Blender:
    Blender -b -P scripts/assets/pack_props.py
The Hunyuan originals are gone, so the full 40,000-triangle props are taken from the armed
units (armies-final/armed). Each one is welded, decimated to about TRIS triangles, given
512 px WebP textures and Draco-compressed into public/models/armies/props/<prop>.glb.

Welding matters: the props arrive with every triangle loose, and decimating loose
triangles deletes them one by one, which left the shields and weapons full of holes.

The transform of the already packed prop is kept, so loadout.json still applies.
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pack_units import export_web, import_glb, shrink_images  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
ARMED = Path.home() / "image-to-3dlab" / "output" / "armies-final" / "armed"
GAME = REPO / "public" / "models" / "armies" / "props"
TRIS = 6000
TEXTURE = 512


def box(obj):
    points = np.array([v.co[:] for v in obj.data.vertices])
    return np.concatenate([points.min(0), points.max(0)])


def mesh_of(objs):
    return next(o for o in objs if o.type == "MESH")


def open_edges(mesh):
    uses = {}
    for poly in mesh.polygons:
        for key in poly.edge_keys:
            uses[key] = uses.get(key, 0) + 1
    return sum(1 for n in uses.values() if n == 1)


def pack(unit, prop):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    packed = mesh_of(import_glb(GAME / f"{prop}.glb"))
    want = box(packed)
    placement = packed.matrix_world.copy()
    armed = [o for o in import_glb(ARMED / f"{unit}_armed_idle.glb")
             if o.type == "MESH" and o.find_armature() is None or
             o.type == "MESH" and o.parent_type == "BONE"]
    full = min(armed, key=lambda o: np.abs(box(o) - want).max())
    error = np.abs(box(full) - want).max()
    size = (want[3:] - want[:3]).max()
    if error > 0.03 * size:
        raise SystemExit(f"{prop}: no matching full-detail mesh in {unit} (off by {error:.3f})")

    obj = bpy.data.objects.new(prop, full.data.copy())
    bpy.context.scene.collection.objects.link(obj)
    obj.matrix_world = placement
    for other in list(bpy.data.objects):
        if other != obj:
            bpy.data.objects.remove(other, do_unlink=True)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    before = len(obj.data.polygons)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-4 * float(size))
    bpy.ops.object.mode_set(mode="OBJECT")
    if obj.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.object.shade_smooth_by_angle(angle=0.7)
    mod = obj.modifiers.new("decimate", "DECIMATE")
    mod.ratio = min(1, TRIS / len(obj.data.polygons))
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    shrink_images(TEXTURE)
    export_web(GAME / f"{prop}.glb")
    print("PROP", prop, before, "->", len(obj.data.polygons), "open edges",
          open_edges(obj.data), "match", round(float(error), 4), flush=True)


def main():
    loadout = json.loads((REPO / "scripts/assets/loadout.json").read_text())
    for unit, entries in loadout.items():
        for entry in entries:
            pack(unit, entry["prop"])


if __name__ == "__main__":
    main()

"""Blender: a ship GLB with colour zones (StarBreaker, --materials colors) -> <out>/lit.png and <out>/zones.png.

  blender -b -P scripts/render_paint.py -- <in.glb> <out dir> [px]

lit.png: the ship lit in white, every material at its own shade. zones.png: which palette entry colours each panel, flat:
red = A (primary), green = B (secondary), blue = C (tertiary), black = not painted. The page multiplies the two with a
paint's colours (src/ship/paint.ts). Run by scripts/build_paints.py. Only 2D pictures leave this machine.
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
src, out, px = argv[0], argv[1], int(argv[2]) if len(argv) > 2 else 1024


def edit_glb(path, change):
    raw = Path(path).read_bytes()
    n = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20 + n])
    change(doc)
    body = json.dumps(doc, separators=(",", ":")).encode()
    body += b" " * (-len(body) % 4)
    rest = raw[20 + n:]
    Path(path).write_bytes(struct.pack("<4sII", b"glTF", 2, 20 + len(body) + len(rest)) + struct.pack("<I4s", len(body), b"JSON") + body + rest)


def drop_empty_meshes(path):
    """Blender's importer stops at a mesh without primitives, which StarBreaker writes: take those off their nodes."""
    def change(doc):
        for node in doc.get("nodes", []):
            if "mesh" in node and not doc["meshes"][node["mesh"]]["primitives"]:
                del node["mesh"]
    edit_glb(path, change)


def flatten(path):
    """Every node with a mesh becomes a root at its place in the world."""
    def local(node):
        if "matrix" in node:
            m = node["matrix"]
            return Matrix([m[i::4] for i in range(4)])
        x, y, z, w = node.get("rotation", (0, 0, 0, 1))
        return Matrix.LocRotScale(Vector(node.get("translation", (0, 0, 0))), Quaternion((w, x, y, z)), Vector(node.get("scale", (1, 1, 1))))

    def change(doc):
        nodes, out = doc["nodes"], []
        todo = [(i, Matrix.Identity(4)) for i in doc["scenes"][doc.get("scene", 0)]["nodes"]]
        while todo:
            i, above = todo.pop()
            world = above @ local(nodes[i])
            if "mesh" in nodes[i]:
                out.append({"mesh": nodes[i]["mesh"], "matrix": [world[r][c] for c in range(4) for r in range(4)]})
            todo += [(c, world) for c in nodes[i].get("children", [])]
        doc["nodes"], doc["scenes"], doc["scene"] = out, [{"nodes": list(range(len(out)))}], 0
        doc.pop("animations", None)
        doc.pop("skins", None)
    edit_glb(path, change)


Path(out).mkdir(parents=True, exist_ok=True)
drop_empty_meshes(src)
bpy.ops.wm.read_factory_settings(use_empty=True)
try:
    bpy.ops.import_scene.gltf(filepath=src)
except RuntimeError:  # some hierarchies stop the importer (Idris-M, F7C-R): take the meshes without them
    flatten(src)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
bpy.context.view_layer.update()


def num(v, d=1.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return d


def gray(c):
    r, g, b = (num(x) for x in list(c)[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


# per material: (dropped, zone 0..3, own colour in linear light)
look = {}
for m in bpy.data.materials:
    layers = [dict(x) for x in (m.get("layers") or [])]
    zone = int(m.get("palette_tint") or next((x["palette_tint"] for x in layers if x.get("palette_tint")), 0))
    trans = "KHR_materials_transmission" in m or any(n.type == "BSDF_PRINCIPLED" and n.inputs["Transmission Weight"].default_value > 0.5 for n in (m.node_tree.nodes if m.node_tree else []))
    # decals and other see-through layers lie on top of the painted panels
    drop = not trans and getattr(m, "surface_render_method", "DITHERED") == "BLENDED"
    tint = next((x["tint_color"] for x in layers if x.get("tint_color") is not None), None)
    if trans:
        col, zone = (0.012, 0.02, 0.035), 0
    elif zone:
        s = max(0.18, gray(tint)) if tint is not None else 1.0
        col = (s, s, s)
    else:
        base = tint if tint is not None else m.get("diffuse")
        col = tuple(min(0.6, max(0.015, num(x))) for x in list(base)[:3]) if base is not None else (0.09, 0.095, 0.105)
    look[m.name] = (drop, zone if 0 < zone < 4 else 0, col)

lo, hi, zones = Vector((math.inf,) * 3), Vector((-math.inf,) * 3), 0
for o in [o for o in scene.objects if o.type == "MESH"]:
    me = o.data
    slots = [look.get(s.material.name) if s.material else None for s in o.material_slots]
    if slots and all(s and s[0] for s in slots):
        o.hide_render = True
        continue
    if any(s and s[0] for s in slots):
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index < len(slots) and slots[f.material_index] and slots[f.material_index][0]], context="FACES")
        bm.to_mesh(me)
        bm.free()
    if not len(me.polygons):
        continue
    zones += any(s and s[1] for s in slots)
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        lo, hi = Vector(map(min, lo, w)), Vector(map(max, hi, w))
if not zones:
    sys.exit(f"RENDER_FAIL no painted panels in {src}")
center, radius = (lo + hi) / 2, (hi - lo).length / 2

cam_data = bpy.data.cameras.new("cam")
cam_data.type, cam_data.clip_start, cam_data.clip_end = "ORTHO", 0.1, radius * 6
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
z = Vector((-0.72, 0.62, 0.42)).normalized()  # front quarter from above; the nose points +Y in this export
x = Vector((0, 0, 1)).cross(z).normalized()
y = z.cross(x)
cam.location = center + z * radius * 3
cam.rotation_euler = Matrix((x, y, z)).transposed().to_euler()
corners = [Vector((a, b, c)) - center for a in (lo.x, hi.x) for b in (lo.y, hi.y) for c in (lo.z, hi.z)]
cam_data.ortho_scale = 2 * max(max(abs(p.dot(x)) for p in corners), max(abs(p.dot(y)) for p in corners)) * 1.02

r = scene.render
r.engine, r.film_transparent, r.resolution_x, r.resolution_y = "BLENDER_WORKBENCH", True, px, px
r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
scene.display.render_aa = "8"  # and twice the size of the picture
sh = scene.display.shading
sh.color_type = "MATERIAL"


def paint(f):
    for m in bpy.data.materials:
        m.diffuse_color = (*f(look[m.name]), 1)
        m.metallic, m.roughness = 0.0, 0.45


paint(lambda k: k[2])
scene.view_settings.view_transform = "Standard"
sh.light, sh.show_cavity, sh.cavity_type, sh.show_specular_highlight = "STUDIO", True, "BOTH", True
sh.show_shadows = True
r.filepath = f"{out}/lit.png"
bpy.ops.render.render(write_still=True)

paint(lambda k: tuple(1.0 if k[1] == i else 0.0 for i in (1, 2, 3)))
scene.view_settings.view_transform = "Raw"
sh.light, sh.show_cavity, sh.show_shadows, sh.show_specular_highlight = "FLAT", False, False, False
r.filepath = f"{out}/zones.png"
bpy.ops.render.render(write_still=True)
print(f"RENDER_OK {src} zones={sorted({k[1] for k in look.values()})} size={(hi - lo)[:]}")

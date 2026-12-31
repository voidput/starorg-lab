"""Blender: a ship GLB with colour zones (StarBreaker, --materials textures) -> <out>/paint.png and <out>/bare.png.

  blender -b -P scripts/render_paint.py -- <in.glb> <out dir> [px]

Ray traced (Cycles), the same light in both. paint.png: the light that comes off the painted panels, as if the primary
colour were pure red, the secondary green and the tertiary blue. bare.png: everything else, which is the unpainted parts
in their own colours, glass, and the reflections on the paint. Light adds up, so a paint's picture is
R x primary + G x secondary + B x tertiary + bare in linear light (paintPixels in src/ship/art.ts), right at edges too.
Uses the GPU when there is one (GPU=0: the processor, THREADS of it). Run by scripts/build_paints.py. Only 2D pictures
leave this machine.
"""
import json
import math
import os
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
r.engine, r.film_transparent, r.resolution_x, r.resolution_y = "CYCLES", True, px, px
r.threads_mode, r.threads = "FIXED", int(os.environ.get("THREADS", "8"))
r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGBA", "16"
c = scene.cycles
c.device, c.samples, c.use_denoising, c.max_bounces, c.diffuse_bounces, c.glossy_bounces = "CPU", int(os.environ.get("SPP", "48")), True, 4, 2, 2
if os.environ.get("GPU", "1") == "1":
    try:
        cp = bpy.context.preferences.addons["cycles"].preferences
        cp.compute_device_type = "OPTIX"
        cp.get_devices()
        for d in cp.devices:
            d.use = d.type == "OPTIX"
        if any(d.use for d in cp.devices):
            c.device = "GPU"
    except (KeyError, TypeError):  # no NVIDIA card
        pass
scene.view_settings.view_transform = "Standard"

w = bpy.data.worlds.new("w"); scene.world = w; w.use_nodes = True
nt = w.node_tree; bg = nt.nodes["Background"]
co, ma, se, ra = (nt.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeMapping", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB"))
nt.links.new(co.outputs["Generated"], se.inputs[0])
mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = -1
nt.links.new(se.outputs[2], mr.inputs[0]); nt.links.new(mr.outputs[0], ra.inputs[0])
e = ra.color_ramp.elements
e[0].position, e[0].color = 0.35, (0.10, 0.10, 0.11, 1)
e[1].position, e[1].color = 0.95, (0.75, 0.78, 0.84, 1)
nt.links.new(ra.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 0.6

def sun(d, power, angle):
    l = bpy.data.lights.new("s", "SUN"); l.energy, l.angle = power, angle
    o = bpy.data.objects.new("s", l); scene.collection.objects.link(o)
    o.rotation_euler = Vector(d).to_track_quat("Z", "Y").to_euler()
sun(x * -0.55 + y * 0.75 + z * 0.5, 4.4, 0.08)   # key: upper left of the picture
sun(x * 0.9 + y * 0.35 - z * 0.25, 1.6, 0.2)     # rim from behind on the right

def build(m, mode):
    drop, zone, col = look[m.name]
    m.use_nodes = True
    n = m.node_tree.nodes; L = m.node_tree.links
    p = next((q for q in n if q.type == "BSDF_PRINCIPLED"), None)
    if not p or drop: return
    st = keep.setdefault(m.name, {"base": p.inputs["Base Color"].links[0].from_socket if p.inputs["Base Color"].links else None})
    for k in ("Base Color", "Metallic", "Roughness", "Alpha", "Emission Color"):
        for l in list(p.inputs[k].links): L.remove(l)
    p.inputs["Alpha"].default_value, p.inputs["Emission Strength"].default_value = 1, 0
    p.inputs["Transmission Weight"].default_value = 0
    glass = col == (0.012, 0.02, 0.035)
    p.inputs["Roughness"].default_value = 0.08 if glass else 0.42 if zone else 0.38
    p.inputs["Metallic"].default_value = 0.0
    flat = tuple(1.0 if zone == i else 0.0 for i in (1, 2, 3))
    if mode == "paint":
        p.inputs["Specular IOR Level"].default_value = 0
        c3 = flat if zone else (0, 0, 0)
        s = 0.9
    else:
        p.inputs["Specular IOR Level"].default_value = 0.22 if zone else 0.4
        c3 = (0, 0, 0) if zone else col
        s = 1
        if not zone and not glass: p.inputs["Metallic"].default_value = 0.35
    # the texture gives light and dark only: on some materials it is a mask for blending layers, not a colour
    tex = st["base"]
    if tex is not None and any(c3) and not glass:
        b = n.new("ShaderNodeRGBToBW"); L.new(tex, b.inputs[0])
        q = n.new("ShaderNodeMath"); q.operation, q.inputs[1].default_value = "DIVIDE", max(0.05, mean(tex))
        L.new(b.outputs[0], q.inputs[0])
        cl = n.new("ShaderNodeClamp"); cl.inputs[1].default_value, cl.inputs[2].default_value = 0.45, 1.35
        L.new(q.outputs[0], cl.inputs[0])
        v = n.new("ShaderNodeVectorMath"); v.operation = "SCALE"; v.inputs[0].default_value = [k * s for k in c3]
        L.new(cl.outputs[0], v.inputs["Scale"]); L.new(v.outputs[0], p.inputs["Base Color"])
    else:
        p.inputs["Base Color"].default_value = (*[k * s for k in c3], 1)

keep, means = {}, {}
def mean(sock):
    img = getattr(sock.node, "image", None)
    if not img:
        img = next((q.image for q in sock.node.id_data.nodes if q.type == "TEX_IMAGE" and q.image), None)
    if not img: return 0.5
    if img.name not in means:
        import numpy as np
        a = np.empty(len(img.pixels), dtype=np.float32); img.pixels.foreach_get(a)
        a = a.reshape(-1, img.channels)[:, :3]
        if img.colorspace_settings.name == "sRGB": a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
        means[img.name] = float((a @ np.array([0.2126, 0.7152, 0.0722])).mean())
    return means[img.name]

for mode in ("paint", "bare"):
    for m in bpy.data.materials: build(m, mode)
    r.filepath = f"{out}/{mode}.png"
    bpy.ops.render.render(write_still=True)
print(f"RENDER_OK {src} on {c.device}")


"""Blender-Szene für Autoforge: 3D-Cartoon-Objekte (Toon-Look mit Umriss) drehen sich, kreisen oder purzeln.
Daten als JSON in BLENDER_SOLID: {shape, motion, colors[], frames, size, out}. Rendert Frames (PNG) nach out/.
Läuft mit dem pip-Paket bpy, Cycles auf der CPU, wenige Samples (kein GPU nötig)."""
import json
import math
import os
import sys

import bpy

CFG = json.loads(os.environ["BLENDER_SOLID"])
N = int(CFG.get("frames", 90)); SZ = int(CFG.get("size", 720)); OUT = CFG["out"]
COLORS = CFG.get("colors") or ["#ff5d73", "#ffb347", "#4db8ff"]


def rgb(h):
    h = h.lstrip("#"); return [(int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)] + [1]


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"; sc.cycles.samples = int(CFG.get("samples", 4)); sc.cycles.use_denoising = False
sc.render.resolution_x = sc.render.resolution_y = SZ
sc.render.film_transparent = True
sc.render.fps = 30; sc.frame_start = 1; sc.frame_end = N
sc.render.image_settings.file_format = "PNG"; sc.render.filepath = os.path.join(OUT, "f_")
sc.view_settings.view_transform = "Standard"
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = [1, 1, 1, 1]
w.node_tree.nodes["Background"].inputs[1].default_value = 0.12

# Umriss (Freestyle) = Cartoon-Linien
sc.render.use_freestyle = True; sc.render.line_thickness_mode = "ABSOLUTE"; sc.render.line_thickness = 3.0
vl = sc.view_layers[0]; vl.use_freestyle = True
ls = vl.freestyle_settings.linesets.new("ink"); ls.linestyle.color = (0.11, 0.08, 0.19); ls.linestyle.thickness = 3.0


def toon(color):
    """Cartoon-Schattierung in Cycles: Skalarprodukt aus Normale und Lichtrichtung, hart in hell/dunkel geteilt."""
    m = bpy.data.materials.new("m"); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    dot = nt.nodes.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"; dot.inputs[1].default_value = (0.42, -0.5, 0.76)
    ramp = nt.nodes.new("ShaderNodeValToRGB"); ramp.color_ramp.interpolation = "CONSTANT"
    light = [min(1, c * 1.0) for c in rgb(color)[:3]] + [1]
    dark = [c * 0.58 for c in rgb(color)[:3]] + [1]
    ramp.color_ramp.elements[0].position = 0.0; ramp.color_ramp.elements[0].color = dark
    ramp.color_ramp.elements[1].position = 0.12; ramp.color_ramp.elements[1].color = light
    emit = nt.nodes.new("ShaderNodeEmission"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(geo.outputs["Normal"], dot.inputs[0]); nt.links.new(dot.outputs["Value"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], emit.inputs[0]); nt.links.new(emit.outputs[0], out.inputs[0])
    return m


def make(shape, loc, size, color):
    if shape == "sphere": bpy.ops.mesh.primitive_uv_sphere_add(radius=size, location=loc, segments=48, ring_count=24)
    elif shape == "torus": bpy.ops.mesh.primitive_torus_add(location=loc, major_radius=size, minor_radius=size * .38, major_segments=48, minor_segments=24)
    elif shape == "cone": bpy.ops.mesh.primitive_cone_add(location=loc, radius1=size, depth=size * 2, vertices=48)
    elif shape == "cylinder": bpy.ops.mesh.primitive_cylinder_add(location=loc, radius=size * .8, depth=size * 1.8, vertices=48)
    else:
        bpy.ops.mesh.primitive_cube_add(location=loc, size=size * 1.7)
        bpy.ops.object.modifier_add(type="BEVEL"); bpy.context.object.modifiers["Bevel"].width = size * .18
        bpy.context.object.modifiers["Bevel"].segments = 4
    o = bpy.context.object
    if shape in ("sphere", "cone", "cylinder", "torus"): bpy.ops.object.shade_smooth()
    o.data.materials.append(toon(color)); return o


shape = CFG.get("shape", "cube"); motion = CFG.get("motion", "spin")
three = motion in ("orbit", "bounce")
objs = []
if three:
    for k in range(3):
        a = k * 2 * math.pi / 3
        objs.append((make(shape, (math.cos(a) * 2.2, math.sin(a) * 2.2, 0), 0.9, COLORS[k % len(COLORS)]), a))
else:
    objs.append((make(shape, (0, 0, 0), 1.5, COLORS[0]), 0))

for o, a in objs:
    for f in range(1, N + 1):
        t = (f - 1) / max(1, N - 1)
        if motion == "orbit":
            ang = a + t * 2 * math.pi
            o.location = (math.cos(ang) * 2.2, math.sin(ang) * 2.2, 0); o.rotation_euler = (t * 6.28, t * 3.14, 0)
        elif motion == "bounce":
            o.location = (math.cos(a) * 2.0, math.sin(a) * 1.2, abs(math.sin(t * math.pi * 3 + a)) * 1.6)
            o.rotation_euler = (t * 3.14, 0, t * 6.28)
        elif motion == "tumble":
            o.rotation_euler = (t * 6.28, t * 4.0, t * 2.0)
        else:
            o.rotation_euler = (0.35, 0, t * 6.28)
        o.keyframe_insert("location", frame=f); o.keyframe_insert("rotation_euler", frame=f)

bpy.ops.object.light_add(type="SUN", location=(4, -4, 6)); bpy.context.object.rotation_euler = (0.9, 0.2, 0.7); bpy.context.object.data.energy = 4.0
bpy.ops.object.camera_add(location=(0, -9.5 if not three else -11, 3.2), rotation=(math.radians(74), 0, 0))
sc.camera = bpy.context.object; sc.camera.data.lens = 50
os.makedirs(OUT, exist_ok=True)
bpy.ops.render.render(animation=True)

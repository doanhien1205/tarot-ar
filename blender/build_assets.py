"""Builds every 3D asset of Huyền Ảnh with Blender, procedurally.

    pip install bpy            # or use a full Blender install:
    python blender/build_assets.py        #   blender -b -P blender/build_assets.py

Outputs (committed, so the web build never needs Blender):
    public/models/card.glb        one tarot card: rounded, bevelled, 3 material slots
    public/models/armillary.glb   the golden armillary sphere that floats over the table
    public/env/altar.hdr          a small studio-lit environment map, rendered in Cycles,
                                  that gives the gold its reflections
"""

import math
import os
import random

import bpy  # must come first: it provides bmesh and mathutils
import bmesh
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
MODELS = os.path.join(ROOT, "public", "models")
ENV = os.path.join(ROOT, "public", "env")
TAU = math.tau
random.seed(7)


# ---- helpers ---------------------------------------------------------------

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, metallic=0.0, roughness=0.5, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    return m


def finish(bm, name, materials, smooth_angle=35.0, flat=False):
    """bmesh → object in the scene, with sharp edges where the surface really turns."""
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in materials:
        mesh.materials.append(m)
    for p in mesh.polygons:
        p.use_smooth = not flat
    if not flat:
        mesh.set_sharp_from_angle(angle=math.radians(smooth_angle))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def lathe(bm, profile, segments, mat=0):
    """Revolve a closed (radius, height) profile around the Y axis."""
    rings = []
    for s in range(segments):
        a = TAU * s / segments
        rings.append([bm.verts.new((r * math.cos(a), y, r * math.sin(a))) for r, y in profile])
    n = len(profile)
    for s in range(segments):
        a, b = rings[s], rings[(s + 1) % segments]
        for i in range(n):
            f = bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
            f.material_index = mat


def band(r_in, r_out, height, chamfer):
    """Cross-section of a flat ring with chamfered corners."""
    h, c = height / 2, chamfer
    return [
        (r_in, -h + c), (r_in + c, -h), (r_out - c, -h), (r_out, -h + c),
        (r_out, h - c), (r_out - c, h), (r_in + c, h), (r_in, h - c),
    ]


def add(bm, op, mat, matrix, **kw):
    geom = op(bm, matrix=matrix, **kw)
    for v in geom["verts"]:
        for f in v.link_faces:
            f.material_index = mat


def around_y(angle, radius, y=0.0):
    """Transform that places something on a circle around Y, facing outward."""
    return Matrix.Rotation(-angle, 4, "Y") @ Matrix.Translation((radius, y, 0))


def export(path, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=False, export_apply=True)
    print("wrote", os.path.relpath(path, ROOT), f"{os.path.getsize(path) / 1024:.0f} kB")


# ---- the card ----------------------------------------------------------------

def build_card():
    reset()
    W, H, T = 1.0, 600 / 350, 0.012  # width is the unit; real cards are ~0.3 mm, a little thicker reads better
    R, SEG, BEVEL = 0.055, 8, 0.0035
    front = material("front", (0.94, 0.9, 0.82), roughness=0.5)
    back = material("back", (0.09, 0.07, 0.22), roughness=0.45)
    edge = material("edge", (1.0, 0.77, 0.34), metallic=1.0, roughness=0.3)

    outline = []
    for cx, cy, start in ((W / 2 - R, H / 2 - R, 0), (-W / 2 + R, H / 2 - R, 1), (-W / 2 + R, -H / 2 + R, 2), (W / 2 - R, -H / 2 + R, 3)):
        for i in range(SEG + 1):
            a = (start + i / SEG) * math.pi / 2
            outline.append((cx + R * math.cos(a), cy + R * math.sin(a)))

    bm = bmesh.new()
    # Three loops per side give a soft bevel that catches the light on the rim.
    layers = [(-T / 2, BEVEL), (-T / 2 + BEVEL, 0), (T / 2 - BEVEL, 0), (T / 2, BEVEL)]
    loops = []
    for z, inset in layers:
        loop = []
        for x, y in outline:
            d = Vector((x, y)).normalized() * inset * 0  # corners are round already; inset along the outline normal below
            loop.append(bm.verts.new((x - d.x, y - d.y, z)))
        loops.append(loop)
    # inset the outermost loops toward the centre for the bevel
    for loop, (z, inset) in zip(loops, layers):
        if inset:
            for v in loop:
                sx = (abs(v.co.x) - inset) / abs(v.co.x) if abs(v.co.x) > 1e-6 else 1
                sy = (abs(v.co.y) - inset) / abs(v.co.y) if abs(v.co.y) > 1e-6 else 1
                v.co.x *= sx
                v.co.y *= sy
    n = len(outline)
    for a, b in zip(loops, loops[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])).material_index = 2
    bm.faces.new(list(reversed(loops[0]))).material_index = 1  # back, facing -Z
    bm.faces.new(loops[-1]).material_index = 0  # front, facing +Z

    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for l in f.loops:
            u = l.vert.co.x / W + 0.5
            if f.material_index == 1:
                u = 1 - u  # the back is seen from behind
            l[uv].uv = (u, l.vert.co.y / H + 0.5)

    card = finish(bm, "card", [front, back, edge], smooth_angle=50)
    export(os.path.join(MODELS, "card.glb"), [card])


# ---- the armillary sphere ------------------------------------------------------

def build_armillary():
    reset()
    gold = material("gold", (1.0, 0.77, 0.34), metallic=1.0, roughness=0.22)
    dark = material("gold_dark", (0.62, 0.42, 0.16), metallic=1.0, roughness=0.42)
    gem = material("gem", (0.45, 0.35, 1.0), metallic=0.0, roughness=0.08, emission=(0.5, 0.4, 1.0), strength=1.5)
    glow = material("glow", (1.0, 0.85, 0.55), roughness=0.4, emission=(1.0, 0.8, 0.45), strength=4.0)
    silver = material("silver", (0.86, 0.88, 0.95), metallic=1.0, roughness=0.3)
    mats = [gold, dark, gem, glow, silver]
    GOLD, DARK, GEM, GLOW, SILVER = range(5)
    objects = []

    def ring(name, radius, width, height, ticks, studs, gems=0):
        bm = bmesh.new()
        lathe(bm, band(radius - width, radius, height, height * 0.18), 96, GOLD)
        # a recessed darker channel on both faces, so the band reads as engraved
        lathe(bm, band(radius - width * 0.72, radius - width * 0.28, height * 1.04, height * 0.1), 96, DARK)
        for i in range(ticks):
            a = TAU * i / ticks
            big = i % (ticks // studs) == 0
            size = (width * 0.5, height * (1.9 if big else 1.35), width * (0.16 if big else 0.07))
            add(bm, bmesh.ops.create_cube, GOLD, around_y(a, radius - width * 0.5) @ Matrix.Diagonal((*size, 1)), size=1.0)
        for i in range(gems):
            a = TAU * (i + 0.5) / gems
            add(bm, bmesh.ops.create_icosphere, GLOW, around_y(a, radius + width * 0.12) @ Matrix.Diagonal((width * 0.3,) * 3 + (1,)), subdivisions=1, radius=1.0)
        o = finish(bm, name, mats)
        objects.append(o)
        return o

    outer = ring("ring_outer", 1.0, 0.075, 0.03, 72, 12, gems=12)
    mid = ring("ring_mid", 0.82, 0.06, 0.026, 60, 6)
    inner = ring("ring_inner", 0.64, 0.05, 0.022, 48, 4)

    # horizon band: wide, flat, carrying 12 house markers
    bm = bmesh.new()
    lathe(bm, band(1.06, 1.2, 0.012, 0.004), 128, GOLD)
    lathe(bm, band(1.09, 1.17, 0.016, 0.003), 128, DARK)
    for i in range(12):
        m = around_y(TAU * i / 12, 1.13) @ Matrix.Rotation(math.pi / 4, 4, "Y") @ Matrix.Diagonal((0.035, 0.03, 0.035, 1))
        add(bm, bmesh.ops.create_cube, GLOW, m, size=1.0)
    for i in range(48):
        if i % 4:
            add(bm, bmesh.ops.create_cube, GOLD, around_y(TAU * i / 48, 1.13) @ Matrix.Diagonal((0.05, 0.022, 0.006, 1)), size=1.0)
    objects.append(finish(bm, "ring_horizon", mats))

    # polar axis with finials
    bm = bmesh.new()
    lathe(bm, [(0.0, -1.16), (0.012, -1.16), (0.012, 1.16), (0.0, 1.16)], 12, GOLD)
    for s in (1, -1):
        add(bm, bmesh.ops.create_icosphere, GOLD, Matrix.Translation((0, s * 1.2, 0)) @ Matrix.Diagonal((0.05, 0.05, 0.05, 1)), subdivisions=2, radius=1.0)
        add(bm, bmesh.ops.create_cone, GOLD, Matrix.Translation((0, s * 1.33, 0)) @ Matrix.Rotation(-s * math.pi / 2, 4, "X") @ Matrix.Diagonal((1, 1, 1, 1)),
            cap_ends=True, segments=8, radius1=0.035, radius2=0.0, depth=0.18)
    objects.append(finish(bm, "axis", mats))

    # the crystal at the heart: a faceted double pyramid, flat shaded
    bm = bmesh.new()
    top, bottom = bm.verts.new((0, 0.46, 0)), bm.verts.new((0, -0.46, 0))
    SIDES = 6
    up = [bm.verts.new((0.2 * math.cos(TAU * i / SIDES), 0.14, 0.2 * math.sin(TAU * i / SIDES))) for i in range(SIDES)]
    dn = [bm.verts.new((0.2 * math.cos(TAU * (i + 0.5) / SIDES), -0.14, 0.2 * math.sin(TAU * (i + 0.5) / SIDES))) for i in range(SIDES)]
    for i in range(SIDES):
        j = (i + 1) % SIDES
        bm.faces.new((top, up[j], up[i]))
        bm.faces.new((bottom, dn[i], dn[j]))
        bm.faces.new((up[i], up[j], dn[i]))
        bm.faces.new((up[j], dn[j], dn[i]))
    for f in bm.faces:
        f.material_index = GEM
    objects.append(finish(bm, "crystal", mats, flat=True))

    # sun: a spiked orb riding the outer ring; moon: a silver orb on the middle ring
    bm = bmesh.new()
    add(bm, bmesh.ops.create_icosphere, GLOW, Matrix.Diagonal((0.07, 0.07, 0.07, 1)), subdivisions=2, radius=1.0)
    for i in range(12):
        a = TAU * i / 12
        long = i % 2 == 0
        m = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.07 + (0.07 if long else 0.045), 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
        add(bm, bmesh.ops.create_cone, GOLD, m, cap_ends=True, segments=4, radius1=0.022, radius2=0.0, depth=0.14 if long else 0.09)
    sun = finish(bm, "sun", mats, flat=True)
    sun.location = (1.0, 0, 0)
    sun.parent = outer
    objects.append(sun)

    bm = bmesh.new()
    add(bm, bmesh.ops.create_icosphere, SILVER, Matrix.Diagonal((0.055, 0.055, 0.055, 1)), subdivisions=3, radius=1.0)
    moon = finish(bm, "moon", mats)
    moon.location = (-0.82, 0, 0)
    moon.parent = mid
    objects.append(moon)

    # a loose shell of tiny stars
    bm = bmesh.new()
    for _ in range(46):
        d = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized() * random.uniform(1.35, 1.75)
        s = random.uniform(0.008, 0.022)
        m = Matrix.Translation(d) @ Matrix.Rotation(random.uniform(0, TAU), 4, "Y") @ Matrix.Diagonal((s, s * 1.8, s, 1))
        add(bm, bmesh.ops.create_icosphere, GLOW, m, subdivisions=1, radius=1.0)
    objects.append(finish(bm, "stars", mats, flat=True))

    # +Y is the armillary's pole here; glTF is Y-up too, so export without axis conversion.
    export(os.path.join(MODELS, "armillary.glb"), objects)


# ---- the environment map -------------------------------------------------------

def build_environment():
    reset()
    scene = bpy.context.scene
    world = bpy.data.worlds.new("night")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.012, 0.009, 0.035, 1)
    scene.world = world

    def emitter(name, color, strength, direction, distance, size):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nodes = m.node_tree.nodes
        nodes.clear()
        e = nodes.new("ShaderNodeEmission")
        e.inputs["Color"].default_value = (*color, 1)
        e.inputs["Strength"].default_value = strength
        out = nodes.new("ShaderNodeOutputMaterial")
        m.node_tree.links.new(e.outputs[0], out.inputs[0])
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
        o = finish(bm, name, [m], flat=True)
        pos = Vector(direction).normalized() * distance
        o.location = pos
        o.rotation_euler = (-pos).to_track_quat("-Z", "Y").to_euler()
        o.scale = (size[0], size[1], 1)

    # Blender is Z-up; the equirect's vertical axis becomes "up" in the web scene.
    emitter("key", (1.0, 0.8, 0.52), 14, (-0.7, -0.5, 0.75), 6, (5, 3.5))      # warm softbox, upper left front
    emitter("fill", (0.5, 0.38, 1.0), 5, (1.0, -0.2, 0.15), 6, (4, 5))         # violet fill from the right
    emitter("rim", (0.3, 0.62, 1.0), 4, (0.2, 1.0, -0.5), 6, (6, 2))           # cool rim from behind, below
    emitter("strip", (1.0, 0.96, 0.9), 40, (0.1, -0.3, 1.0), 6, (7, 0.35))     # thin overhead strip: crisp streaks on gold
    for i in range(14):                                                        # candle-like points for sparkle
        a = TAU * i / 14 + random.uniform(-0.2, 0.2)
        emitter(f"candle{i}", (1.0, 0.7, 0.35), 220, (math.cos(a), math.sin(a), random.uniform(-0.35, 0.5)), 6, (0.16, 0.16))

    cam_data = bpy.data.cameras.new("pano")
    cam_data.type = "PANO"
    for target in (cam_data, getattr(cam_data, "cycles", None)):
        if target is not None and hasattr(target, "panorama_type"):
            target.panorama_type = "EQUIRECTANGULAR"
    cam = bpy.data.objects.new("pano", cam_data)
    cam.rotation_euler = (math.pi / 2, 0, 0)  # look along +Y, Z up
    scene.collection.objects.link(cam)
    scene.camera = cam

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 512, 256
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "HDR"
    scene.render.filepath = os.path.join(ENV, "altar.hdr")
    bpy.ops.render.render(write_still=True)
    print("wrote public/env/altar.hdr", f"{os.path.getsize(scene.render.filepath) / 1024:.0f} kB")


if __name__ == "__main__":
    os.makedirs(MODELS, exist_ok=True)
    os.makedirs(ENV, exist_ok=True)
    build_card()
    build_armillary()
    build_environment()

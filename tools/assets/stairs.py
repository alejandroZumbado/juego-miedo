"""Original wooden staircase for the "Escalera" room (Poly Haven has none).
Run: blender -b --factory-startup -P stairs.py -- <textures_dir> <out.glb>
Game convention: front = glTF +Z = Blender -Y. Rises toward Blender +Y (game north, -Z).
Footprint 1.3 x 3.0 m, top step at 2.8 m (wall height), open side = Blender -X (game west).
"""
import math, os, sys
sys.path.append("C:/Users/User/.claude/skills/blender-3d-assets/scripts")
import bpy, bkit  # noqa: E402

tex_dir, out = sys.argv[sys.argv.index("--") + 1:]
bkit.reset_scene()

STEPS, WIDTH, LENGTH, TOP = 12, 1.3, 3.0, 2.8
depth, rise = LENGTH / STEPS, TOP / STEPS
t = lambda m: os.path.join(tex_dir, f"wood_floor_worn_{m}_1k.jpg")
wood = bkit.image_material("stair_wood", t("diff"), t("nor_gl"), t("arm"))
dark = bkit.material("stair_dark", (0.12, 0.07, 0.04), roughness=0.55)

parts = []
for i in range(STEPS):
    h = (i + 1) * rise
    y = -LENGTH / 2 + (i + 0.5) * depth
    # Solid block per step (floor to tread): reads as a closed staircase from the top-down camera.
    block = bkit.part("cube", (WIDTH, depth, h), (0, y, h / 2), mat=wood)
    nose = bkit.part("cube", (WIDTH + 0.04, depth + 0.03, 0.03), (0, y - 0.015, h + 0.015), mat=dark)
    for o in (block, nose):
        bkit.bevel(o, width=0.01, segments=2)
    parts += [block, nose]

# Handrail on the open side: posts every 3 steps + a sloped rail.
rail_x = -WIDTH / 2 + 0.05
for i in range(0, STEPS, 3):
    h = (i + 1) * rise
    y = -LENGTH / 2 + (i + 0.5) * depth
    post = bkit.part("cube", (0.06, 0.06, 0.9), (rail_x, y, h + 0.45), mat=dark)
    bkit.bevel(post, width=0.008, segments=2)
    parts.append(post)
slope = math.atan2(TOP, LENGTH)
length = math.hypot(TOP, LENGTH)
rail = bkit.part("cube", (0.07, length, 0.06), (rail_x, 0, TOP / 2 + 0.95), rot_deg=(math.degrees(slope), 0, 0), mat=dark)
bkit.bevel(rail, width=0.01, segments=2)
parts.append(rail)

stairs = bkit.join(parts, "stairs")
bkit.origin_bottom_center(stairs)
bkit.uv_unwrap(stairs)
for img in bpy.data.images:
    if img.size[0] > 512:
        img.scale(512, 512)
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_apply=True, export_yup=True,
                          export_image_format="JPEG", export_jpeg_quality=80)
print("[ok] saved", out)

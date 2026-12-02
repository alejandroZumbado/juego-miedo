"""Batch: Poly Haven glTF -> phone-ready GLB (joined, decimated, origin bottom-center, small JPEG textures).
Run: blender -b --factory-startup -P batch_convert.py -- <stage_dir> <out_dir> <spec.json>
spec.json: {"<asset_id>": {"tris": 3000, "tex": 512}, ...}
Prints one "[dims] id ancho fondo alto tris" line per model and "[ok]"/"FAILED".
"""
import bpy, sys, os, json, glob, traceback
from mathutils import Vector

stage, out_dir, spec_path = sys.argv[sys.argv.index("--") + 1:]
spec = json.load(open(spec_path))
os.makedirs(out_dir, exist_ok=True)
failed = []

for aid, opt in spec.items():
    try:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        files = glob.glob(os.path.join(stage, aid, "*.gltf"))
        if not files:
            raise RuntimeError("no gltf")
        bpy.ops.import_scene.gltf(filepath=files[0])
        meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        # Bake parent transforms in, then join: one object = fewer draw calls on phones.
        for o in bpy.context.scene.objects:
            o.select_set(o in meshes)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        if len(meshes) > 1:
            bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active
        for o in list(bpy.context.scene.objects):
            if o != obj:
                bpy.data.objects.remove(o, do_unlink=True)
        tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        if opt["tris"] and tris > opt["tris"]:
            m = obj.modifiers.new("dec", "DECIMATE")
            m.ratio = opt["tris"] / tris
            bpy.ops.object.modifier_apply(modifier="dec")
        tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        # Origin at bottom center (how the game places every model).
        bb = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
        mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
        mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
        offset = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
        obj.data.transform(__import__("mathutils").Matrix.Translation(-offset))
        obj.location = (0, 0, 0)
        for img in bpy.data.images:
            if img.size[0] > opt["tex"]:
                img.scale(opt["tex"], opt["tex"])
        dst = os.path.join(out_dir, aid + ".glb")
        bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_yup=True, export_apply=True,
                                  export_image_format="JPEG", export_jpeg_quality=80)
        size = mx - mn
        # Blender X = width, Y = depth (glTF -Z), Z = height.
        print(f"[dims] {aid} {size.x:.2f} {size.y:.2f} {size.z:.2f} {tris} {os.path.getsize(dst)//1024}KB")
    except Exception as e:
        failed.append(aid)
        print("[convert] FAILED", aid, repr(e))
        traceback.print_exc()

print("[ok]" if not failed else f"FAILED {failed}")
sys.exit(1 if failed else 0)

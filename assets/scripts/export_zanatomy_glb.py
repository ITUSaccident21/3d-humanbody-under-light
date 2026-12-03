"""
Z-Anatomy / BodyParts3D -> WebGL DRACO GLB Export Pipeline (Sprint 1)
Ref: [MIT09] BodyParts3D (CC BY-SA 2.1), [ROS03] FMA, [VIO04] Importance-Driven LOD.

Usage (Blender 3.6+ / 4.x headless):
  blender --background assets/raw/Z-Anatomy.blend --python assets/scripts/export_zanatomy_glb.py

Outputs DRACO-compressed .glb layers + manifest.json into app/public/assets/processed/
normalized to Right-Handed Y-Up metric scale (1.72m full-body height, pelvis ~ y=0).
"""

import json
import os
import bpy
from mathutils import Vector

TARGET_HEIGHT_M = 1.72
OUTPUT_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "app", "public", "assets", "processed")
)

# High-importance neck/thyroid structures keep higher mesh fidelity (Ref: [VIO04])
HIGH_DETAIL_KEYWORDS = (
    "thyroid", "thyroidea", "trachea", "larynx", "cricoid", "epiglott",
    "esophag", "oesophag", "parathyroid", "recurrent", "laryngeus", "carotid", "jugular",
)

LAYER_RULES = {
    "L1": {
        "file": "L1_body_shell.glb",
        "keywords": ("skin", "integument", "body", "cutis", "surface", "fascia_superficial"),
        "decimate": 0.35,
    },
    "L2": {
        "file": "L2_skeleton.glb",
        "keywords": (
            "bone", "os_", "skull", "cranium", "vertebra", "rib", "costa",
            "sternum", "pelvis", "hip", "coxae", "femur", "tibia", "fibula",
            "humerus", "radius", "ulna", "clavicl", "scapula", "sacrum", "skeleton",
        ),
        "decimate": 0.40,
    },
    "L3": {
        "file": "L3_organs_thyroid.glb",
        "keywords": (
            "thyroid", "thyroidea", "parathyroid", "trachea", "larynx",
            "esophag", "oesophag", "lung", "pulmo", "heart", "cor",
            "liver", "hepar", "stomach", "gaster", "viscera",
        ),
        "decimate": 0.50,
    },
    "L4": {
        "file": "L4_vascular_rln.glb",
        "keywords": (
            "artery", "arteria", "vein", "vena", "aorta", "cava",
            "carotid", "jugular", "pulmonary", "recurrent", "laryngeus", "vagus", "nerve", "nervus",
        ),
        "decimate": 0.55,
    },
}


def classify_object(obj) -> str | None:
    if obj.type != "MESH":
        return None
    full_name = obj.name.lower()
    col_names = " ".join(c.name.lower() for c in obj.users_collection)
    haystack = f"{full_name} {col_names}"
    for layer_id in ("L3", "L4", "L2", "L1"):
        if any(kw in haystack for kw in LAYER_RULES[layer_id]["keywords"]):
            return layer_id
    return None


def compute_scene_bounds(meshes):
    min_pt = Vector((1e9, 1e9, 1e9))
    max_pt = Vector((-1e9, -1e9, -1e9))
    for obj in meshes:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            min_pt.x = min(min_pt.x, w.x)
            min_pt.y = min(min_pt.y, w.y)
            min_pt.z = min(min_pt.z, w.z)
            max_pt.x = max(max_pt.x, w.x)
            max_pt.y = max(max_pt.y, w.y)
            max_pt.z = max(max_pt.z, w.z)
    return min_pt, max_pt


def normalize_to_metric_scale(meshes):
    min_pt, max_pt = compute_scene_bounds(meshes)
    height = max(max_pt.z - min_pt.z, 1e-4)  # Blender is Z-up; glTF exporter converts Z-up -> Y-up
    scale = TARGET_HEIGHT_M / height
    center = (min_pt + max_pt) * 0.5

    root = bpy.data.objects.new("MetricNormalizeRoot", None)
    bpy.context.scene.collection.objects.link(root)
    for obj in meshes:
        if obj.parent is None:
            obj.parent = root
            obj.matrix_parent_inverse = root.matrix_world.inverted()

    root.location = (-center.x * scale, -center.y * scale, -center.z * scale)
    root.scale = (scale, scale, scale)
    bpy.context.view_layer.update()


def apply_importance_decimate(obj, base_ratio: float):
    name_l = obj.name.lower()
    ratio = 0.90 if any(kw in name_l for kw in HIGH_DETAIL_KEYWORDS) else base_ratio
    if ratio >= 0.99 or len(obj.data.polygons) < 400:
        return
    mod = obj.modifiers.new(name="WebGL_Decimate", type="DECIMATE")
    mod.ratio = ratio


def main():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    grouped = {k: [] for k in LAYER_RULES}
    all_classified = []

    for obj in bpy.context.scene.objects:
        layer_id = classify_object(obj)
        if layer_id:
            grouped[layer_id].append(obj)
            all_classified.append(obj)

    if not all_classified:
        raise RuntimeError("No Z-Anatomy / BodyParts3D meshes matched LAYER_RULES.")

    normalize_to_metric_scale(all_classified)

    manifest = {
        "source": "Z-Anatomy / BodyParts3D (CC BY-SA)",
        "layers": {},
    }

    for layer_id, objs in grouped.items():
        if not objs:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objs:
            apply_importance_decimate(obj, LAYER_RULES[layer_id]["decimate"])
            obj.select_set(True)

        filename = LAYER_RULES[layer_id]["file"]
        out_path = os.path.join(OUTPUT_DIR, filename)
        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLB",
            use_selection=True,
            export_apply=True,
            export_yup=True,
            export_normals=True,
            export_tangents=True,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
            export_materials="EXPORT",
        )
        manifest["layers"][layer_id] = f"/assets/processed/{filename}"
        print(f"[OK] Exported {layer_id}: {len(objs)} meshes -> {out_path}")

    manifest_path = os.path.join(OUTPUT_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print(f"[OK] Wrote manifest -> {manifest_path}")


if __name__ == "__main__":
    main()

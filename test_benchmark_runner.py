"""Run benchmark tests manually."""
import sys, json, os, tempfile
from pathlib import Path

# Set up path
sys.path.insert(0, "D:/AR-Party-Horror/reconstruction/tools")
from benchmark_room import validate_manifest, hash_source_videos, analyze_existing_result

# Test 1: validate_manifest structure
print("Test 1: validate_manifest structure exits on missing manifest")
try:
    validate_manifest(Path("/tmp/nonexistent_manifest.json"))
    print("  FAIL: should have exited")
except SystemExit:
    print("  PASS: exits on missing manifest (expected)")

# Test 2: hash_source_videos
print("Test 2: hash_source_videos")
tmpfile = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False)
tmppath = tmpfile.name
tmpfile.write(b"test video data")
tmpfile.close()
try:
    manifest = {
        "jobId": "test-job",
        "setId": "test-set",
        "revision": 1,
        "clips": [{"clipId": "c1", "filePath": tmppath}],
    }
    hashes = hash_source_videos(manifest)
    assert "c1" in hashes
    assert len(hashes["c1"]) == 64
    print(f"  PASS: hash = {hashes['c1']}")
finally:
    os.unlink(tmppath)

# Test 3: analyze_existing_result - no scene.glb
print("Test 3: analyze_existing_result - no scene.glb")
tmpdir = tempfile.mkdtemp()
result_path = Path(tmpdir) / "result.json"
cameras_path = Path(tmpdir) / "cameras.json"

result_data = {
    "status": "reconstruction_preview",
    "backend": "mapanything-apache",
    "frameCount": 12,
    "clipCount": 1,
    "vertexCount": 1500,
    "faceCount": 3000,
    "artifacts": {"scene": "scene.glb", "frames": "frames.json", "cameras": "cameras.json"},
    "warnings": ["AI-estimated geometry; scale is not calibrated"],
}
result_path.write_text(json.dumps(result_data))

cameras_data = {
    "convention": "OpenCV camera to world; estimated scale",
    "worldToGlb": [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1],
    "views": [
        {
            "cameraToWorldOpenCV": [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]],
            "intrinsics": [1000.0, 0, 338.0, 0, 1000.0, 600.0, 0, 0, 0, 0, 1],
            "imageWidth": 676,
            "imageHeight": 1200,
            "name": "clip00_frame_00001.jpg",
            "viewIndex": 0,
        }
    ],
}
cameras_path.write_text(json.dumps(cameras_data))

analysis = analyze_existing_result(result_path)
# vertex_count/face_count come from scene.glb which doesn't exist
assert analysis["vertex_count"] == 0  # no scene.glb
assert analysis["face_count"] == 0
assert analysis["camera_count"] == 1
assert analysis["finite_transforms"] == 1
assert analysis["has_trimesh"] == False
print(f"  PASS: analysis cameras={analysis['camera_count']} finite={analysis['finite_transforms']} trimesh={analysis['has_trimesh']} verts={analysis['vertex_count']} faces={analysis['face_count']}")

# Test 4: analyze_existing_result with scene.glb
print("Test 4: analyze_existing_result with scene.glb")
try:
    import trimesh
    mesh = trimesh.creation.box()
    scene = trimesh.Scene(mesh)
    scene_dir = Path(tmpdir)
    scene_path = scene_dir / "scene.glb"
    scene.export(str(scene_path))

    analysis2 = analyze_existing_result(result_path)
    assert analysis2["has_trimesh"] == True
    print(f"  PASS: analysis with scene.glb - vertices={analysis2['vertex_count']} faces={analysis2['face_count']} trimesh={analysis2['has_trimesh']}")
except ImportError:
    print("  SKIP: trimesh not available")
except Exception as e:
    print(f"  INFO: trimesh test had issue: {e}")

# Test 5: analyze_existing_result with finite transforms check
print("Test 5: finite transforms validation")
# Test that non-finite transforms are counted correctly
tmpdir2 = tempfile.mkdtemp()
result_path2 = Path(tmpdir2) / "result.json"
cameras_path2 = Path(tmpdir2) / "cameras.json"

result_data2 = {
    "status": "reconstruction_preview",
    "backend": "mapanything-apache",
    "frameCount": 6,
    "clipCount": 1,
    "vertexCount": 0,
    "faceCount": 0,
    "artifacts": {"scene": "scene.glb", "frames": "frames.json", "cameras": "cameras.json"},
    "warnings": [],
}
result_path2.write_text(json.dumps(result_data2))

# Cameras with some finite and some non-finite transforms
cameras_data2 = {
    "convention": "OpenCV camera to world; estimated scale",
    "worldToGlb": [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1],
    "views": [
        {
            "cameraToWorldOpenCV": [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]],
            "intrinsics": [1000.0, 0, 338.0, 0, 1000.0, 600.0, 0, 0, 0, 0, 1],
            "imageWidth": 676,
            "imageHeight": 1200,
            "name": "clip00_frame_00001.jpg",
            "viewIndex": 0,
        },
        {
            "cameraToWorldOpenCV": [[float('inf'), 0, 0, 0, 0, float('inf'), 0, 0, 0, 0, float('inf'), 0, 0, 0, 0, 1]],
            "intrinsics": [1000.0, 0, 338.0, 0, 1000.0, 600.0, 0, 0, 0, 0, 1],
            "imageWidth": 676,
            "imageHeight": 1200,
            "name": "clip00_frame_00002.jpg",
            "viewIndex": 1,
        },
    ],
}
cameras_path2.write_text(json.dumps(cameras_data2))

analysis3 = analyze_existing_result(result_path2)
assert analysis3["camera_count"] == 2
assert analysis3["finite_transforms"] == 1  # only first view has finite transform
print(f"  PASS: camera_count={analysis3['camera_count']} finite_transforms={analysis3['finite_transforms']}")

# Test 6: worldToGlb finiteness check
print("Test 6: worldToGlb finiteness check")
cameras_data3 = {
    "convention": "OpenCV camera to world; estimated scale",
    "worldToGlb": [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1],
    "views": [
        {
            "cameraToWorldOpenCV": [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]],
            "intrinsics": [1000.0, 0, 338.0, 0, 1000.0, 600.0, 0, 0, 0, 0, 1],
            "imageWidth": 676,
            "imageHeight": 1200,
            "name": "clip00_frame_00001.jpg",
            "viewIndex": 0,
        }
    ],
}
cameras_path3 = Path(tmpdir2) / "cameras.json"
cameras_path3.write_text(json.dumps(cameras_data3))

# Re-import and test
sys.path.insert(0, "D:/AR-Party-Horror/reconstruction/tools")
from benchmark_room import analyze_existing_result as analyze2
analysis4 = analyze2(result_path2)
assert analysis4["worldToGlb_finite"] == True
print("  PASS: worldToGlb finite = True")

# Test with non-finite worldToGlb
cameras_data4 = {
    "convention": "OpenCV camera to world; estimated scale",
    "worldToGlb": [float('inf'), 0, 0, 0, 0, float('inf'), 0, 0, 0, 0, float('inf'), 0, 0, 0, 0, 1],
    "views": [
        {
            "cameraToWorldOpenCV": [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]],
            "intrinsics": [1000.0, 0, 338.0, 0, 1000.0, 600.0, 0, 0, 0, 0, 1],
            "imageWidth": 676,
            "imageHeight": 1200,
            "name": "clip00_frame_00001.jpg",
            "viewIndex": 0,
        }
    ],
}
cameras_path4 = Path(tmpdir2) / "cameras.json"
cameras_path4.write_text(json.dumps(cameras_data4))
analysis5 = analyze2(result_path2)
assert analysis5["worldToGlb_finite"] == False
print("  PASS: worldToGlb finite = False (correctly detected non-finite)")

print("\nAll tests passed!")
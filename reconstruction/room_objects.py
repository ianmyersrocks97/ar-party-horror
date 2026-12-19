"""Semantic masks and persistent room-object artifacts for a reconstructed capture."""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from PIL import Image
from room_cameras import load_source
from room_landmarks import EXCLUDED_LOCALIZATION_LABELS, FLORENCE2_LABEL_TO_KIND

COMMERCIAL_SEMANTIC_BACKEND = 'florence2-mit'
_FLORENCE2_PROMPTS = ('door', 'light fixture', 'window', 'mirror', 'table', 'vent', 'person')
_FLORENCE2_ID2LABEL = {
    0: 'background',
    1: 'door',
    2: 'light_fixture',
    3: 'window',
    4: 'mirror',
    5: 'surface',
    6: 'person',
}
_FLORENCE2_KIND2ID = {name: cid for cid, name in _FLORENCE2_ID2LABEL.items()}


def _run_florence2_local(image, prompts, checkpoint):
    import torch
    from transformers import AutoModelForCausalLM, AutoProcessor
    processor = AutoProcessor.from_pretrained(checkpoint, local_files_only=True, trust_remote_code=False)
    model = AutoModelForCausalLM.from_pretrained(checkpoint, local_files_only=True, trust_remote_code=False).eval()
    task = '<OPEN_VOCABULARY_DETECTION>'
    text = task + ' . '.join(prompts)
    inputs = processor(text=text, images=image, return_tensors='pt')
    with torch.inference_mode():
        generated = model.generate(**inputs, max_new_tokens=256)
    decoded = processor.batch_decode(generated, skip_special_tokens=False)[0]
    parsed = processor.post_process_generation(decoded, task=task, image_size=(image.width, image.height))
    ovd = parsed.get(task, {})
    boxes = ovd.get('bboxes', [])
    labels = ovd.get('bboxes_labels', [])
    return [{'label': label, 'box': box, 'score': 0.8} for label, box in zip(labels, boxes)]


def segment_images(scene_dir, backend=COMMERCIAL_SEMANTIC_BACKEND, allow_noncommercial=False, model_runner=None):
    scene_dir = Path(scene_dir)
    if backend == 'segformer-b0-ade20k':
        if not allow_noncommercial:
            raise PermissionError(
                'segformer-b0-ade20k is restricted by NVIDIA/ADE20K non-commercial terms; use florence2-mit.'
            )
        import torch
        from transformers import AutoImageProcessor, SegformerForSemanticSegmentation
        checkpoint = 'C:/Users/ianmy/.cache/haunt/segformer-b0-ade20k'
        processor = AutoImageProcessor.from_pretrained(checkpoint, local_files_only=True, use_fast=False)
        model = SegformerForSemanticSegmentation.from_pretrained(checkpoint, local_files_only=True).eval().to('cuda')
        target = scene_dir / 'semantics'
        target.mkdir(exist_ok=True)
        (target / 'labels.json').write_text(json.dumps(model.config.id2label, indent=2))
        images = sorted((scene_dir / 'images').glob('*.jpg'))
        totals = np.zeros(model.config.num_labels, dtype=np.int64)
        for index, path in enumerate(images):
            mask_path = target / (path.stem + '.png')
            feature_path = target / (path.stem + '.npz')
            if mask_path.exists() and feature_path.exists():
                mask = np.asarray(Image.open(mask_path))
            else:
                image = Image.open(path).convert('RGB')
                inputs = processor(images=image, return_tensors='pt').to('cuda')
                with torch.inference_mode():
                    result = model(**inputs, output_hidden_states=True)
                    logits = torch.nn.functional.interpolate(result.logits, size=(image.height, image.width), mode='bilinear', align_corners=False)
                    mask = logits.argmax(dim=1)[0].cpu().numpy().astype(np.uint8)
                    features = result.hidden_states[-1][0].float().cpu().numpy().astype(np.float16)
                Image.fromarray(mask).save(mask_path)
                np.savez_compressed(feature_path, features=features)
            totals += np.bincount(mask.ravel(), minlength=model.config.num_labels)
            if index % 10 == 0:
                print(json.dumps({'stage': 'semantic_segmentation', 'completed': index + 1, 'total': len(images)}), flush=True)
        summary = {model.config.id2label[i]: int(n) for i, n in enumerate(totals) if n}
        (target / 'summary.json').write_text(json.dumps({'backend': backend, 'frames': len(images), 'pixelsByLabel': summary}, indent=2))
        print(json.dumps({'stage': 'semantic_masks_ready', 'frames': len(images), 'dominantLabels': sorted(summary, key=summary.get, reverse=True)[:10]}), flush=True)
        return

    if backend != COMMERCIAL_SEMANTIC_BACKEND:
        raise ValueError(f'Unknown semantic backend: {backend!r}')

    if model_runner is None:
        checkpoint = os.environ.get('HAUNT_FLORENCE2_CHECKPOINT', '').strip()
        if not checkpoint or not Path(checkpoint).exists():
            raise RuntimeError(
                'Florence-2 (MIT) checkpoint is not configured. Set HAUNT_FLORENCE2_CHECKPOINT '
                'to a local model directory or pass model_runner= for CPU tests; weights are never auto-downloaded.'
            )
        model_runner = lambda img, prompts: _run_florence2_local(img, prompts, checkpoint)

    target = scene_dir / 'semantics'
    target.mkdir(exist_ok=True)
    (target / 'labels.json').write_text(json.dumps({str(k): v for k, v in _FLORENCE2_ID2LABEL.items()}, indent=2))
    images = sorted((scene_dir / 'images').glob('*.jpg')) + sorted((scene_dir / 'images').glob('*.png'))
    totals = np.zeros(len(_FLORENCE2_ID2LABEL), dtype=np.int64)
    for index, path in enumerate(images):
        image = Image.open(path).convert('RGB')
        detections = model_runner(image, list(_FLORENCE2_PROMPTS)) or []
        mask = np.zeros((image.height, image.width), dtype=np.uint8)
        exclusions = []
        for det in detections:
            raw_label = str(det.get('label', '')).strip().lower()
            box = det.get('box')
            if not box or len(box) != 4:
                continue
            x1 = max(0, min(image.width, int(round(box[0]))))
            y1 = max(0, min(image.height, int(round(box[1]))))
            x2 = max(0, min(image.width, int(round(box[2]))))
            y2 = max(0, min(image.height, int(round(box[3]))))
            if x2 <= x1 or y2 <= y1:
                continue
            if raw_label in EXCLUDED_LOCALIZATION_LABELS:
                exclusions.append([x1, y1, x2, y2])
            if raw_label in ('person', 'human', 'reflection'):
                mask[y1:y2, x1:x2] = _FLORENCE2_KIND2ID['person']
            else:
                kind = FLORENCE2_LABEL_TO_KIND.get(raw_label)
                if kind in _FLORENCE2_KIND2ID:
                    mask[y1:y2, x1:x2] = _FLORENCE2_KIND2ID[kind]
        Image.fromarray(mask).save(target / (path.stem + '.png'))
        (target / (path.stem + '.exclusions.json')).write_text(json.dumps({'boxes': exclusions}, indent=2))
        totals += np.bincount(mask.ravel(), minlength=len(_FLORENCE2_ID2LABEL))
        if index % 10 == 0:
            print(json.dumps({'stage': 'semantic_segmentation', 'backend': backend, 'completed': index + 1, 'total': len(images)}), flush=True)
    summary = {_FLORENCE2_ID2LABEL[i]: int(n) for i, n in enumerate(totals) if n}
    (target / 'summary.json').write_text(json.dumps({'backend': backend, 'frames': len(images), 'pixelsByLabel': summary}, indent=2))
    print(json.dumps({'stage': 'semantic_masks_ready', 'backend': backend, 'frames': len(images), 'dominantLabels': sorted(summary, key=summary.get, reverse=True)[:10]}), flush=True)


def connected_objects(xyz, classes, minimum_points):
    """Separate disconnected pieces of each semantic class in the shared 3D map."""
    from scipy.ndimage import label
    lo, hi = np.percentile(xyz, [0.5, 99.5], axis=0)
    voxel = max(float(np.linalg.norm(hi - lo)) / 100, 1e-4)
    core = np.all((xyz >= lo) & (xyz <= hi), axis=1)
    result = np.full(len(xyz), -1, np.int32)
    groups = []
    for class_id in np.unique(classes[classes >= 0]):
        indexes = np.flatnonzero(core & (classes == class_id))
        cells = np.floor((xyz[indexes] - lo) / voxel).astype(int)
        if len(cells) < minimum_points:
            continue
        shape = tuple(cells.max(0) + 1)
        occupied = np.zeros(shape, dtype=bool)
        occupied[tuple(cells.T)] = True
        regions, _ = label(occupied, structure=np.ones((3, 3, 3)))
        membership = regions[tuple(cells.T)]
        counts = np.bincount(membership)
        for region in np.flatnonzero(counts >= minimum_points):
            if region == 0:
                continue
            members = indexes[membership == region]
            result[members] = len(groups)
            groups.append({'classId': int(class_id), 'members': members})
    return result, groups


def lift_objects(scene_dir, ply_path, repos=Path('D:/Repos')):
    """Vote visible Gaussian labels across views, then retain one object ID per cluster."""
    from plyfile import PlyData, PlyElement
    sys.path.insert(0, str(repos / 'rtsm'))
    from rtsm.stores.working_memory import WorkingMemory
    from rtsm.core.association import AssocUpdate

    lift = load_source('room_semantic_lifter', repos / 'Video-to-3D-Reconstruction/semantic_lifter.py')
    anchors = load_source('room_object_anchors', repos / 'gaussian-interior-editor/scripts/ancrage.py')
    paint = load_source('room_object_paint', repos / 'splat-room-edit/scripts/recolor.py')
    target = scene_dir / 'room'
    target.mkdir(exist_ok=True)
    ply_hash = hashlib.sha256(ply_path.read_bytes()).hexdigest()
    index_path = target / 'scene-index.json'
    if index_path.exists():
        previous = json.loads(index_path.read_text())
        if previous.get('sourcePlySha256') == ply_hash:
            return previous  # Reopening/resuming retains exactly the same IDs and edits.
        if (target / 'edits.json').exists() or (target / 'spatial.json').exists():
            raise ValueError('This room has saved object or spatial changes. Build a new revision before replacing its geometry.')
    original = PlyData.read(ply_path)['vertex'].data
    xyz = np.stack([original[n] for n in ('x', 'y', 'z')], axis=1).astype(np.float64)
    if not len(xyz) or not np.isfinite(xyz).all():
        raise ValueError('The trained splat contains invalid positions.')
    transforms = json.loads((scene_dir / 'transforms.json').read_text())
    labels = {int(k): v for k, v in json.loads((scene_dir / 'semantics/labels.json').read_text()).items()}
    votes = np.zeros((len(xyz), len(labels)), dtype=np.uint8)
    visible_frames = []
    for frame in transforms['frames']:
        name = Path(frame['file_path']).stem
        mask = np.asarray(Image.open(scene_dir / 'semantics' / (name + '.png')))
        params = lift.camera_params(frame, transforms, mask.shape)
        points, x, y, depth, _ = lift.project_points(xyz, np.asarray(frame['transform_matrix']), params,
                                                   apply_distortion=False, z_buffer=True)
        classes = mask[y, x]
        votes[points, classes] += 1
        visible_frames.append((frame, points, x, y))
    supports = votes.max(1)
    seen = votes.sum(1)
    classes = votes.argmax(1).astype(np.int16)
    consensus = np.divide(supports, seen, out=np.zeros(len(xyz)), where=seen > 0)
    classes[(supports < 2) | (consensus < 0.60)] = -1
    # People, mirrors, and reflections must never become editable static furniture or localization targets.
    for class_id, name in labels.items():
        if str(name).strip().lower() in EXCLUDED_LOCALIZATION_LABELS:
            classes[classes == class_id] = -1
    membership, groups = connected_objects(xyz, classes, max(100, len(xyz) // 2000))
    if len(groups) > 100:
        raise ValueError('Segmentation produced too many small objects; inspect room coverage.')
    memory = WorkingMemory({'object': {'promote_hits': 2, 'require_view_bins': 1},
                            'ltm': {'min_period_s': 0}})
    ids = [None] * len(groups)
    centers = [np.median(xyz[g['members']], axis=0).astype(np.float32) for g in groups]
    views_by_object = [[] for _ in groups]
    up_vectors = []
    for frame, points, x, y in visible_frames:
        features = np.load(scene_dir / 'semantics' / (Path(frame['file_path']).stem + '.npz'))['features'].astype(np.float32)
        image_membership = membership[points]
        c2w = np.asarray(frame['transform_matrix']) @ np.diag([1, -1, -1, 1])
        w2c = np.linalg.inv(c2w)
        up_vectors.append(-c2w[:3, 1])
        for group_index in np.unique(image_membership[image_membership >= 0]):
            selected = image_membership == group_index
            if selected.sum() < 10:
                continue
            fx = np.minimum((x[selected] * features.shape[2] / frame['w']).astype(int), features.shape[2] - 1)
            fy = np.minimum((y[selected] * features.shape[1] / frame['h']).astype(int), features.shape[1] - 1)
            embedding = features[:, fy, fx].mean(1)
            embedding /= max(float(np.linalg.norm(embedding)), 1e-12)
            center = centers[group_index]
            p_cam = (w2c @ np.r_[center, 1])[:3].astype(np.float32)
            view = p_cam / max(float(np.linalg.norm(p_cam)), 1e-12)
            label_name = labels[groups[group_index]['classId']]
            score = float(np.median(consensus[points[selected]]))
            centroid_px = (float(np.median(x[selected])), float(np.median(y[selected])))
            if ids[group_index] is None:
                ids[group_index] = memory.create_object(center, embedding, label_topk=[(label_name, score)],
                    view_dir_cam=view, centroid_px=centroid_px, frame_id=frame['file_path'])
            else:
                state = memory.get(ids[group_index])
                cosine = float(np.dot(state.emb_mean, embedding))
                memory.update_object(ids[group_index], AssocUpdate(p_world=center, emb_vis=embedding,
                    view_dir_cam=view, centroid_px=centroid_px, depth_valid=1.0, quality=score,
                    cos_sim=cosine, dist_m=0.0, label_topk=[(label_name, score)], frame_id=frame['file_path']))
                memory.maybe_promote(ids[group_index])
            views_by_object[group_index].append(frame['file_path'])
    up = np.median(up_vectors, axis=0)
    up /= np.linalg.norm(up)
    objects, exported_membership = [], np.full(len(xyz), -1, np.int32)
    label_counts = {}
    for group_index, group in enumerate(groups):
        if ids[group_index] is None or len(views_by_object[group_index]) < 2:
            continue
        members, center = group['members'], centers[group_index]
        label_name = labels[group['classId']]
        label_counts[label_name] = label_counts.get(label_name, 0) + 1
        object_id = ids[group_index]
        data = original[members].copy()
        for axis, field in enumerate(('x', 'y', 'z')):
            data[field] -= center[axis]
        filename = 'object_' + object_id + '.ply'
        PlyData([PlyElement.describe(data, 'vertex')], text=False).write(target / filename)
        bounds = np.percentile(xyz[members], [1, 99], axis=0)
        state = memory.get(object_id)
        entry = {'id': object_id, 'label': label_name + ' ' + str(label_counts[label_name]),
                 'semanticLabel': label_name, 'ply': filename, 'center': center.tolist(),
                 'bounds': {'min': bounds[0].tolist(), 'max': bounds[1].tolist()},
                 'gaussianCount': int(len(members)), 'observedViews': len(views_by_object[group_index]),
                 'consensus': float(np.median(consensus[members])), 'confirmed': bool(state.confirmed),
                 **anchors.analyse(xyz[members], *anchors.repere(up))}
        exported_membership[members] = len(objects)
        objects.append(entry)
    background = original[exported_membership < 0]
    if len(background):
        PlyData([PlyElement.describe(background.copy(), 'vertex')], text=False).write(target / 'background.ply')
    cameras = json.loads((target / 'cameras.json').read_text())['cameras']
    home = cameras[len(cameras) // 2]
    result = {'version': 1, 'sourcePlySha256': ply_hash, 'gaussianCount': len(xyz),
              'background': 'background.ply' if len(background) else None,
              'backgroundCount': len(background), 'objects': objects, 'cameras': cameras,
              'camera': {'position': home['pos'], 'up': up.tolist(),
                         'target': (np.asarray(home['pos']) + np.asarray(home['forward'])).tolist()},
              'scaleCalibrated': False, 'labelsEstimated': True,
              'colorBasis': {'shDC': paint.C0, 'luminance': [0.2126, 0.7152, 0.0722]},
              'segmentedFraction': float((exported_membership >= 0).mean())}
    np.savez_compressed(target / 'gaussian-objects.npz', object_index=exported_membership,
                        class_id=classes, supports=supports, consensus=consensus.astype(np.float32),
                        object_ids=np.asarray([o['id'] for o in objects]))
    snapshot = memory.snapshot_for_session()
    (target / 'object-memory.json').write_text(json.dumps({'engine': 'rtsm.WorkingMemory',
        'objects': snapshot.objects, 'frameToObjects': snapshot.frame_to_objects},
        default=lambda value: value.tolist() if isinstance(value, np.ndarray) else value, indent=2))
    index_path.write_text(json.dumps(result, indent=2))
    # Also retain the source editor's interchange format, with object-local pivots.
    (target / 'config.json').write_text(json.dumps({'cameraUp': up.tolist(),
        'initialCameraPosition': result['camera']['position'], 'initialCameraLookAt': result['camera']['target']}))
    (target / 'bboxes.json').write_text(json.dumps([{'id': o['id'], 'nom': o['label'], 'fichier': o['ply'],
        'min': o['bounds']['min'], 'max': o['bounds']['max'], 'position': o['center'],
        'yaw_deg': o['yaw_deg'], 'dims': o['dims']} for o in objects], indent=2))
    (target / 'etiquettes.json').write_text(json.dumps({o['id']: o['label'] for o in objects}))
    print(json.dumps({'stage': 'room_objects_ready', 'objects': len(objects),
                      'segmentedFraction': result['segmentedFraction']}), flush=True)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--scene-dir', required=True)
    parser.add_argument('--ply', type=Path)
    args = parser.parse_args()
    if args.ply:
        lift_objects(Path(args.scene_dir), args.ply)
    else:
        segment_images(Path(args.scene_dir))


if __name__ == '__main__':
    main()

import { isRigidPose } from './location-alignment.js';

const legacyTransform = [[1,0,0,0],[0,-1,0,0],[0,0,-1,0],[0,0,0,1]];

// The frame belongs to the immutable reconstruction, independently of saved
// anchors, labels and cues. Older Gaussian rooms used their source PLY digest.
export function roomFrameId(manifest: {frameId?: unknown; sourcePlySha256?: unknown}): string | null {
  const value = manifest.frameId ?? manifest.sourcePlySha256;
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) ? value : null;
}

export function roomReconstructionToGlb(manifest: {representation?: unknown; reconstructionToGlb?: unknown}): number[][] {
  const transform = manifest.reconstructionToGlb;
  if (transform === undefined && manifest.representation !== 'mesh') return legacyTransform.map(row => [...row]);
  if (!Array.isArray(transform) || transform.length !== 4 ||
      !transform.every(row => Array.isArray(row) && row.length === 4) || !isRigidPose(transform.flat())) {
    throw Object.assign(new Error('Room coordinate transform is invalid.'), {status: 409});
  }
  return transform.map(row => [...row]);
}
